import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { allowedRoots, rootsText } from './account-folders.ts';
import { cleanDashboard } from './bot-dashboard.ts';
import { cleanConnectors } from './claude-connectors.ts';
import { config } from './config.ts';
import { t } from './i18n.ts';
import { personChat } from './people.ts';
import { rememberable } from './policy.ts';
import { readJson, readJsonCached, setTombstone, slug, writeJson } from './store.ts';
import { APPROVALS, BOT_BROWSER_TOOLS, BOT_VOICES, DOCUMENTS_ACCESS, TALK_MODEL, USER_CHROME_SITES_MAX, VOICE_CATALOG, VOICE_PROVIDERS, botIdOf, type ApprovalPolicy, type Bot, type BotBrowserTools, type BotInput, type BotPlace, type BotVoice, type EffortLevel, type Category, type CategoryInput, type DocumentsAccess, type Group, type GroupInput } from '../../shared/protocol.ts';

const POLICIES: readonly ApprovalPolicy[] = APPROVALS;

/** Session ids belong to this machine (the transcripts live under ~/.claude) and are not synced. */
function loadSessions(): Record<string, string> {
    return { ...readJsonCached<Record<string, string>>('sessions.json', {}) };
}

/** Fresh objects on every call (callers change and save them); the parsed file is cached until it changes. */
export function loadBots(): Bot[] {
    const sessions = loadSessions();
    // Fill in newer fields for older entries; an old sessionId in bots.json counts as this machine's.
    // machineOnly only tells apps before 0.2 that a bot does not move to another machine.
    return readJsonCached<Partial<Bot>[]>('bots.json', []).map((b) => ({
        role: '', approval: 'risky' as ApprovalPolicy, machine: '', updatedAt: b.createdAt ?? '',
        ...b,
        machineOnly: !!b.machine,
        conversations: b.conversations?.map((c) => ({ ...c })),
        sessionId: b.id && b.id in sessions ? sessions[b.id] || undefined : b.sessionId,
    }) as Bot);
}

/** Field of work and role for prompts, e.g. "Research, web research"; empty if neither is set. */
export function roleLine(b: Pick<Bot, 'area' | 'role'>): string {
    return [b.area, b.role].filter(Boolean).join(', ');
}

/** Saves the bots without session ids (those live in sessions.json). */
export function saveBots(bots: Bot[]): void {
    writeJson('bots.json', bots.map(({ sessionId: _s, ...rest }) => rest));
}

/** Whether `from` may give `to` a job with message_bot (the user's choice in the bot's settings). */
export function mayMessage(from: Pick<Bot, 'canMessage'>, to: Pick<Bot, 'id'>): boolean {
    return !from.canMessage || from.canMessage.includes(to.id);
}

/**
 * The bots of this machine under a name it had before (its host name, before the name stayed in the .env): they move to
 * `machine`, so they no longer sleep "on" a machine that never comes back (2026-12-15). Only bots whose folder is here;
 * the caller makes sure no other machine shares the relay. The ids of those moved.
 */
export function adoptBots(machine: string, here: (folder: string) => boolean = (f) => Boolean(f) && fs.existsSync(f)): string[] {
    const bots = loadBots();
    const moved = new Set(bots.filter((b) => b.machine && b.machine !== machine && here(b.folder)).map((b) => b.id));
    if (!moved.size) return [];
    saveBots(bots.map((b) => (moved.has(b.id) ? { ...b, machine } : b)));
    return [...moved];
}

export function findBot(id: string): Bot | undefined {
    return loadBots().find((b) => b.id === id);
}

/** A folder outside the allowed root folders; carries both, so the app can show them without reading the message. */
export class FolderNotAllowed extends Error {
    readonly folder: string;
    readonly roots: string[];

    constructor(folder: string) {
        super(t('bots.folderNotAllowed', { roots: rootsText(), folder }));
        this.folder = folder.replace(/\\/g, '/');
        this.roots = allowedRoots().map((r) => r.replace(/\\/g, '/'));
    }
}

/** The refused folder and the allowed ones for an answer to the app, when `e` is such a refusal. */
export const refusalOf = (e: unknown): { refused: { folder: string; roots: string[] } } | Record<string, never> =>
    e instanceof FolderNotAllowed ? { refused: { folder: e.folder, roots: e.roots } } : {};

/** Checks the folder: must exist and lie under an allowed root folder. */
export function checkFolder(folder: string): string {
    const abs = path.resolve(folder);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
        throw new Error(t('bots.folderMissing', { folder: abs }));
    }
    if (!underAllowedRoot(abs)) throw new FolderNotAllowed(abs);
    return abs.replace(/\\/g, '/');
}

/** Whether the current account's bots may use `abs` (the machine's allowed folders, or the account's own limits inside them). */
export function underAllowedRoot(abs: string): boolean {
    return allowedRoots().some((root) => isUnder(abs, root));
}

/**
 * Absolute path with junctions and symbolic links resolved, so a link inside an allowed folder cannot point out of
 * it. For a path that does not exist (yet), its nearest existing parent is resolved.
 */
export function realPath(p: string): string {
    const abs = path.resolve(p);
    try {
        return fs.realpathSync.native(abs);
    } catch {
        const parent = path.dirname(abs);
        return parent === abs ? abs : path.join(realPath(parent), path.basename(abs));
    }
}

export function isUnder(p: string, root: string): boolean {
    const rel = path.relative(realPath(root), realPath(p));
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * The folder of a bot that lives on another machine: only that machine can check a folder, so here it may only stay
 * as it is (apps before 0.2 move bots this way). That machine checks it again before every run.
 */
function folderElsewhere(existing: Bot | undefined, folder: string, machine: string): string {
    if (existing && existing.folder === folder.trim().replace(/\\/g, '/')) return existing.folder;
    throw new Error(t('bots.folderElsewhere', { machine: machine.toUpperCase() }));
}

/** The voices of a bot as the editor sent them, without ids the catalog does not know; none left = undefined. */
function cleanVoices(input: Bot['voices']): Bot['voices'] {
    const out: NonNullable<Bot['voices']> = {};
    for (const p of VOICE_PROVIDERS) {
        const id = input?.[p];
        if (id && VOICE_CATALOG[p].some((v) => v.id === id)) out[p] = id;
    }
    return Object.keys(out).length ? out : undefined;
}

/** `managed`: the key of the admin's setup the bot comes from (setups.ts); only that path sets it, editing keeps it. */
/**
 * Websites as typed into a bot's list for the user's Chrome: host names in lower case, without scheme, path or port,
 * a leading "*." kept; undefined for an empty list.
 */
export function cleanSites(sites: readonly string[]): string[] | undefined {
    const out = new Set<string>();
    for (const raw of sites) {
        let s = raw.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '');
        const wild = s.startsWith('*.');
        if (wild) s = s.slice(2);
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(s) && s.length <= 253) out.add(wild ? `*.${s}` : s);
    }
    return out.size ? [...out].slice(0, USER_CHROME_SITES_MAX) : undefined;
}

export function saveBot(input: BotInput, managed?: string): Bot {
    const bots = loadBots();
    const before = input.id ? bots.find((b) => b.id === input.id) : undefined;
    // A bot lives on one machine; without a choice (apps before 0.2) it stays where it is, a new one lives here
    const machine = (input.machine ?? '').trim().toLowerCase() || before?.machine || config.machine;
    const folder = machine === config.machine ? checkFolder(input.folder) : folderElsewhere(before, input.folder, machine);
    let id = input.id;
    if (!id) {
        const base = slug(input.name || folder.split('/').findLast(Boolean)!);
        id = base;
        for (let i = 2; bots.some((b) => b.id === id); i++) id = `${base}-${i}`;
    }
    const existing = bots.find((b) => b.id === id);
    const now = new Date().toISOString();
    const bot: Bot = {
        id,
        name: input.name.trim() || id,
        area: (input.area ?? '').trim() || undefined,
        role: (input.role ?? '').trim(),
        folder,
        model: input.model || 'default',
        tone: input.tone ?? '',
        avatar: input.avatar ?? '',
        approval: POLICIES.includes(input.approval) ? input.approval : 'risky',
        // '' = guess from the name; an app without the field leaves it as it is
        voice: input.voice === undefined ? existing?.voice : BOT_VOICES.includes(input.voice as BotVoice) ? input.voice as BotVoice : undefined,
        // a voice of its own per provider, only ids the catalog has; an app without the field leaves them as they are
        voices: input.voices === undefined ? existing?.voices : cleanVoices(input.voices),
        // '' = no folder; an app without the field leaves it as it is
        category: input.category === undefined ? existing?.category : knownCategory(input.category),
        // The editor can only take tools off the list; they come onto it from an approval card (allowTool)
        allowedTools: input.allowedTools === undefined ? existing?.allowedTools : toolList(input.allowedTools.filter((tool) => existing?.allowedTools?.includes(tool))),
        canMessage: input.canMessage === undefined ? existing?.canMessage
            : input.canMessage === null ? undefined : [...new Set(input.canMessage)].filter((b) => b !== id && bots.some((x) => x.id === b)),
        machine,
        machineOnly: true,
        // stored only when off; an app without the field leaves it as it is
        talkFast: input.talkFast === undefined ? existing?.talkFast : input.talkFast ? undefined : false,
        // stored only when on; an app without the field leaves it as it is
        branches: input.branches === undefined ? existing?.branches : input.branches || undefined,
        gatherAsks: input.gatherAsks === undefined ? existing?.gatherAsks : input.gatherAsks || undefined,
        ownFolderOnly: input.ownFolderOnly === undefined ? existing?.ownFolderOnly : input.ownFolderOnly || undefined,
        // '' = nothing; an app without the field leaves it as it is
        documents: input.documents === undefined ? existing?.documents : (DOCUMENTS_ACCESS as readonly string[]).includes(input.documents) ? input.documents as DocumentsAccess : undefined,
        allSkills: input.allSkills === undefined ? existing?.allSkills : input.allSkills || undefined,
        // an app without the field leaves it as it is; an empty list goes
        skillsOff: input.skillsOff === undefined ? existing?.skillsOff : input.skillsOff.length ? [...new Set(input.skillsOff)].sort() : undefined,
        // never with bot_save: only an admin switches a claude.ai connector on (setConnectors)
        connectors: existing?.connectors,
        // set by the hosting page only (one per account); an app without the field leaves it
        cloudAgent: input.cloudAgent === undefined ? existing?.cloudAgent : input.cloudAgent || undefined,
        // '' = found by itself; an app without the field leaves it as it is
        website: input.website === undefined ? existing?.website : input.website.trim() || undefined,
        // '' = none; anything but an https address counts as none; an app without the field leaves it as it is
        dashboard: input.dashboard === undefined ? existing?.dashboard : cleanDashboard(input.dashboard) || undefined,
        // '' = what the machine has; an app without the field leaves it as it is
        browserTools: input.browserTools === undefined ? existing?.browserTools : (BOT_BROWSER_TOOLS as readonly string[]).includes(input.browserTools) ? input.browserTools as BotBrowserTools : undefined,
        // the user's own Chrome (user-chrome.ts), stored only when on; an app without the fields leaves them as they are
        ownBrowser: input.ownBrowser === undefined ? existing?.ownBrowser : input.ownBrowser || undefined,
        userChrome: input.userChrome === undefined ? existing?.userChrome : input.userChrome || undefined,
        userChromeSites: input.userChromeSites === undefined ? existing?.userChromeSites : cleanSites(input.userChromeSites),
        // '' takes the contact off; an app without the field leaves it as it is
        contact: input.contact === undefined || input.contact === null ? existing?.contact : (String(input.contact).trim().toLowerCase() || undefined),
        // Written down by the bot's machine (setPlace); another folder needs a new one
        place: existing?.folder === folder ? existing.place : undefined,
        managed: managed ?? existing?.managed,
        // set by the package installer and the update check only; an app without the field leaves it
        package: input.package === undefined ? existing?.package : input.package,
        // Favorite and mute are only set by their own frames; editing leaves them as they are
        favorite: existing?.favorite || undefined,
        muted: existing?.muted || undefined,
        modelHintOff: existing?.modelHintOff,
        // plan mode and the tabs' order are set by their own frames only; editing leaves them
        plan: existing?.plan,
        effort: existing?.effort,
        thrifty: existing?.thrifty,
        tabOrder: existing?.tabOrder,
        sessionId: existing?.sessionId,
        conversations: existing?.conversations,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
    };
    // Other folder: old sessions no longer fit (including those of the conversations; the transcripts live per
    // folder). Another model continues the same session. A bot leaving this machine keeps them until they are
    // handed over (session-transfer.ts).
    if (existing && existing.folder !== bot.folder && !(existing.machine === config.machine && machine !== config.machine)) {
        bot.sessionId = undefined;
        setSessionId(id, undefined);
        for (const c of bot.conversations ?? []) setSessionId(`${id}~${c.id}`, undefined);
    }
    if (existing) bots[bots.indexOf(existing)] = bot;
    else bots.push(bot);
    saveBots(bots);
    return bot;
}

/**
 * A new bot with the profile of `from` on its machine. History, knowledge, sessions and conversations stay with the
 * original, and so do favorite, mute and the tools allowed for good: those were decisions about that bot.
 */
export function duplicateBot(from: Bot, name: string): Bot {
    return saveBot({
        id: '', name, area: from.area, role: from.role, folder: from.folder, model: from.model, tone: from.tone, avatar: from.avatar,
        voice: from.voice, voices: from.voices, category: from.category, approval: from.approval, canMessage: from.canMessage ?? null,
        contact: from.contact ?? null, machine: from.machine,
    });
}

/**
 * Writes down the place of a bot's folder (Bot.place) if the bot still has that folder; true if it changed. The
 * place travels with the bot to the other machines.
 */
export function setPlace(botId: string, folder: string, place: BotPlace | undefined): boolean {
    const bots = loadBots();
    const b = bots.find((x) => x.id === botId);
    if (!b || b.folder !== folder || JSON.stringify(b.place) === JSON.stringify(place)) return false;
    if (place) b.place = place;
    else delete b.place;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return true;
}

/** `id`: bot id (main chat) or chatId of a conversation. */
export function setSessionId(id: string, sessionId: string | undefined): void {
    const sessions = loadSessions();
    if (sessionId) sessions[id] = sessionId;
    else sessions[id] = '';
    writeJson('sessions.json', sessions);
}

/** Forgets a session id altogether (the empty session of a routine run, freshKey). */
export function forgetSessionId(id: string): void {
    const sessions = loadSessions();
    if (!(id in sessions)) return;
    delete sessions[id];
    writeJson('sessions.json', sessions);
}

/**
 * Key of the empty session a routine with `fresh` runs in: its own, so the bot's main chat and its history stay out
 * (token management, 2026-12-10). No chat has it; the run's messages go into the main chat.
 */
export const freshKey = (botId: string, routineId: string): string => `${botId}!routine-${routineId}`;
export const isFreshKey = (key: string): boolean => key.includes('!routine-');

export function readSessionId(id: string): string | undefined {
    return loadSessions()[id] || undefined;
}

/** All session ids of the bots on this machine (main chats and conversations). */
export function botSessionIds(): Set<string> {
    return new Set(Object.values(loadSessions()).filter(Boolean));
}

// ---- Conversations ----

function botOrThrow(bots: Bot[], botId: string): Bot {
    const b = bots.find((x) => x.id === botId);
    if (!b) throw new Error(t('bots.botNotFound'));
    return b;
}

/**
 * Creates another conversation and returns its chatId. `wanted` is the id the app chose to open the chat at once; it is
 * taken when it has the form of an id and is still free (a second call with it returns the same chat).
 */
export function createConversation(botId: string, wanted?: string): string {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const list = b.conversations ?? [];
    const valid = typeof wanted === 'string' && /^[0-9a-f]{8}$/.test(wanted);
    if (valid && list.some((c) => c.id === wanted)) return `${botId}~${wanted}`;
    let id: string = valid ? wanted : '';
    while (!id || list.some((c) => c.id === id)) id = randomBytes(4).toString('hex');
    const now = new Date().toISOString();
    b.conversations = [...list, { id, title: '', createdAt: now }];
    b.updatedAt = now;
    saveBots(bots);
    return `${botId}~${id}`;
}

/**
 * The bot's conversation for the voice conversation, made on first use: on TALK_MODEL, titled `title`. Its chatId;
 * the caller starts it with fresh context.
 */
export function talkConversation(botId: string, title: string): string {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const found = b.conversations?.find((c) => c.talk && !c.archived);
    if (found) return `${botId}~${found.id}`;
    const list = b.conversations ?? [];
    let id: string;
    do id = randomBytes(4).toString('hex'); while (list.some((c) => c.id === id));
    const now = new Date().toISOString();
    b.conversations = [...list, { id, title, model: TALK_MODEL, talk: true, createdAt: now }];
    b.updatedAt = now;
    saveBots(bots);
    return `${botId}~${id}`;
}

/** The bot's conversation with the user's voice assistants (remote-mcp.ts), made on first use on the bot's model. */
export function assistantConversation(botId: string, title: string): string {
    const found = openAssistantChat(botOrThrow(loadBots(), botId));
    if (found) return found;
    const chatId = createConversation(botId);
    const bots = loadBots();
    const c = botOrThrow(bots, botId).conversations?.find((x) => `${botId}~${x.id}` === chatId);
    if (c) Object.assign(c, { title, assistant: true });
    saveBots(bots);
    return chatId;
}

/** The bot's open conversation with the voice assistants, if there is one. */
export function openAssistantChat(bot: Bot): string | undefined {
    const c = bot.conversations?.find((x) => x.assistant && !x.archived);
    return c && `${bot.id}~${c.id}`;
}

/** The bot's conversation for the changes of its tasks.md (task_change), made on first use on the bot's model. */
export function tasksConversation(botId: string, title: string): string {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const found = b.conversations?.find((c) => c.tasks && !c.archived);
    if (found) return `${botId}~${found.id}`;
    const list = b.conversations ?? [];
    let id: string;
    do id = randomBytes(4).toString('hex'); while (list.some((c) => c.id === id));
    const now = new Date().toISOString();
    b.conversations = [...list, { id, title, tasks: true, createdAt: now }];
    b.updatedAt = now;
    saveBots(bots);
    return `${botId}~${id}`;
}

/** The conversation implementing a task of the tasks.md (task_work): the one there is, otherwise a new one titled `title`. */
export function taskWorkConversation(botId: string, key: string, title: string, evaluate = false): { chatId: string; made: boolean; evaluated: boolean; working?: boolean } {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const found = b.conversations?.find((c) => c.task === key && !c.archived);
    if (found) {
        // "Implement" in a chat that only evaluated it so far: from now on it implements
        const evaluated = !!found.taskEval && !evaluate;
        if (evaluated) {
            delete found.taskEval;
            b.updatedAt = new Date().toISOString();
            saveBots(bots);
        }
        // working: the chat implements the task already ("Evaluate" there asks where it stands)
        return { chatId: `${botId}~${found.id}`, made: false, evaluated, working: !found.taskEval };
    }
    const list = b.conversations ?? [];
    let id: string;
    do id = randomBytes(4).toString('hex'); while (list.some((c) => c.id === id));
    const now = new Date().toISOString();
    b.conversations = [...list, { id, title: title.slice(0, 60), task: key, ...(evaluate ? { taskEval: true } : {}), createdAt: now }];
    b.updatedAt = now;
    saveBots(bots);
    return { chatId: `${botId}~${id}`, made: true, evaluated: false };
}

/** The task a chat works on goes on in another chat of the bot, so it is not ticked off when the first one ends. */
export function passTask(from: string, to: string): void {
    const bots = loadBots();
    const b = bots.find((x) => from.startsWith(`${x.id}~`));
    const old = b?.conversations?.find((c) => `${b.id}~${c.id}` === from);
    const next = b?.conversations?.find((c) => `${b.id}~${c.id}` === to);
    if (!b || !old?.task || !next) return;
    next.task = old.task;
    if (old.taskEval) next.taskEval = true;
    delete old.task;
    delete old.taskEval;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
}

/** The chat of a routine with `ownChat`, made on its first run; a closed one is found again. `made`: it is new. */
export function routineConversation(botId: string, routineId: string, title: string): { chatId: string; made: boolean } {
    const found = botOrThrow(loadBots(), botId).conversations?.find((c) => c.routine === routineId);
    if (found) return { chatId: `${botId}~${found.id}`, made: false };
    const chatId = createConversation(botId);
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const c = b.conversations?.find((x) => `${botId}~${x.id}` === chatId);
    if (c) Object.assign(c, { title: title.slice(0, 60), routine: routineId });
    saveBots(bots);
    return { chatId, made: true };
}

/**
 * The model of a routine's own chat before a run on `model`: kept on it, or the bot's again where it stood on the
 * routine's. A model the user chose there stays.
 */
export function setRoutineChatModel(chatId: string, model: string, keep: boolean): void {
    if (keep) {
        setModel(chatId, model);
        return;
    }
    const [botId, id] = chatId.split('~');
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const c = b.conversations?.find((x) => x.id === id);
    if (!c || c.model !== model) return;
    delete c.model;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
}

/** Whether a routine may report in this chat (Routine.chat): one of the bot's own that is not there for something else. */
export function takesRoutine(bot: Bot, chatId: string): boolean {
    const c = bot.conversations?.find((x) => `${bot.id}~${x.id}` === chatId);
    return !!c && !(c.talk || c.assistant || c.tasks || c.task || c.review || c.job || c.routine);
}

/** The routine whose own chat this is (ownChat), if it is one. */
export function routineOfChat(bot: Bot, chatId: string): string | undefined {
    return bot.conversations?.find((c) => c.routine && `${bot.id}~${c.id}` === chatId)?.routine;
}

/** Whether a chat is a bot's voice conversation. */
export function isTalkConversation(chatId: string): boolean {
    const [botId, id] = chatId.split('~');
    return Boolean(id && findBot(botId)?.conversations?.some((c) => c.id === id && c.talk));
}

export function findConversation(chatId: string): { bot: Bot; title: string } | undefined {
    const [botId, id] = chatId.split('~');
    const bot = findBot(botId);
    const c = bot?.conversations?.find((x) => x.id === id);
    return bot && c ? { bot, title: c.title } : undefined;
}

export function renameConversation(chatId: string, title: string): void {
    const [botId, id] = chatId.split('~');
    const bots = loadBots();
    const b = bots.find((x) => x.id === botId);
    const c = b?.conversations?.find((x) => x.id === id);
    if (!b || !c) throw new Error(t('bots.conversationNotFound'));
    c.title = title.trim().slice(0, 60);
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
}

/** A new conversation of the bot for a second opinion on an answer in `review.chatId`: its model, its title, reading only. */
export function createReviewConversation(botId: string, model: string, title: string, review: { chatId: string; entryId: string }): string {
    const chatId = createConversation(botId);
    setModel(chatId, model);
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const c = b.conversations?.find((x) => `${botId}~${x.id}` === chatId);
    if (c) {
        c.title = title.trim().slice(0, 60);
        c.review = review;
        b.updatedAt = new Date().toISOString();
        saveBots(bots);
    }
    return chatId;
}

/** Whether a chat is the conversation of a second opinion, which only reads. */
export function isReviewConversation(chatId: string): boolean {
    const [botId, id] = chatId.split('~');
    return Boolean(id && findBot(botId)?.conversations?.find((x) => x.id === id)?.review);
}

/** Notes that the main chat was emptied at `ts` (moved into a conversation); the sync carries it to the other machines. */
export function clearMainChat(botId: string, ts: string): void {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    b.mainClearedAt = ts;
    b.updatedAt = ts;
    saveBots(bots);
}

/** The browser tools the bot gets ('' = what the machine has); the rest of the bot stays as it is. */
export function setBrowserTools(botId: string, tools: BotBrowserTools | ''): Bot {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    if (tools) b.browserTools = tools;
    else delete b.browserTools;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return b;
}

/** The claude.ai connectors a bot has (Bot.connectors), the whole list; an empty one goes. */
export function setConnectors(botId: string, names: readonly string[]): Bot {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const list = cleanConnectors(names);
    if (list.length) b.connectors = list;
    else delete b.connectors;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return b;
}

/** A skill or command off or on again for one bot (Bot.skillsOff); the list stays sorted, an empty one goes. */
export function setSkillOff(botId: string, name: string, on: boolean): Bot {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const off = new Set(b.skillsOff ?? []);
    if (on) off.delete(name);
    else off.add(name);
    if (off.size) b.skillsOff = [...off].sort();
    else delete b.skillsOff;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return b;
}

/** "Do not suggest again" a smaller model for the bot while it works on `model`. */
export function botHintOff(botId: string, model: string): Bot {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    b.modelHintOff = model;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return b;
}

/** What a model value may look like ('sonnet', 'claude-opus-5-5[1m]', 'codex:gpt-x', 'cursor:auto', and Cursor ids
 *  with parameters such as 'cursor:grok-4.7[context=256k,reasoning_effort=high]'); no spaces, quotes or shell characters. */
export const validModel = (m: string): boolean => /^[a-z0-9][a-z0-9.:/\-[\]=,_]{0,79}$/i.test(m);

/** Set the model of a chat (main chat: the bot, conversation: only that one); the sessions stay. */
export function setModel(chatId: string, model: string): Bot {
    const m = model.trim();
    if (!validModel(m)) throw new Error(t('bots.invalidModel', { model }));
    const [botId, id] = chatId.split('~');
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    if (id) {
        const c = b.conversations?.find((x) => x.id === id);
        if (!c) throw new Error(t('bots.conversationNotFound'));
        c.model = m;
    } else {
        b.model = m;
    }
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return b;
}

/** The order of a bot's further chats in its tabs (tab_order): their ids, only those it has; [] = the order they were made in. */
export function setTabOrder(botId: string, ids: string[]): Bot {
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const known = new Set((b.conversations ?? []).map((c) => c.id));
    const order = [...new Set(ids)].filter((id) => known.has(id));
    if (order.length) b.tabOrder = order;
    else delete b.tabOrder;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return b;
}

/** Plan mode of a bot's main chat or one of its conversations: on, or off (the field goes). */
export function setPlan(chatId: string, on: boolean): Bot {
    const [botId, id] = chatId.split('~');
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const target: { plan?: boolean } | undefined = id ? b.conversations?.find((x) => x.id === id) : b;
    if (!target) throw new Error(t('bots.conversationNotFound'));
    if (on) target.plan = true;
    else delete target.plan;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return b;
}

/** Thrifty mode of a chat on or off (token management, plan C1). */
export function setThrifty(chatId: string, on: boolean): Bot {
    const [botId, id] = chatId.split('~');
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const target: { thrifty?: boolean } | undefined = id ? b.conversations?.find((x) => x.id === id) : b;
    if (!target) throw new Error(t('bots.conversationNotFound'));
    if (on) target.thrifty = true;
    else delete target.thrifty;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return b;
}

/** Whether a bot's chat is in thrifty mode. */
export function thriftyOf(bot: Bot, chatId: string): boolean {
    const [, id] = chatId.split('~');
    return Boolean(id ? bot.conversations?.find((x) => x.id === id)?.thrifty : bot.thrifty);
}

/** Sets a chat's thinking effort; '' = the engine's own again. */
export function setEffort(chatId: string, effort: EffortLevel | ''): Bot {
    const [botId, id] = chatId.split('~');
    const bots = loadBots();
    const b = botOrThrow(bots, botId);
    const target: { effort?: EffortLevel } | undefined = id ? b.conversations?.find((x) => x.id === id) : b;
    if (!target) throw new Error(t('bots.conversationNotFound'));
    if (effort) target.effort = effort;
    else delete target.effort;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    return b;
}

/** A chat's thinking effort; undefined = the engine's own. */
export function effortOf(bot: Bot, chatId: string): EffortLevel | undefined {
    const [, id] = chatId.split('~');
    return id ? bot.conversations?.find((x) => x.id === id)?.effort : bot.effort;
}

/** Whether a bot's chat is in plan mode. */
export function planOf(bot: Bot, chatId: string): boolean {
    const [, id] = chatId.split('~');
    return Boolean(id ? bot.conversations?.find((x) => x.id === id)?.plan : bot.plan);
}

/** Archive or restore; the session id stays, restored it continues with the old context. */
/**
 * A conversation for a job of another bot: it takes the main chat's thrifty mode and thinking effort, so a job does not
 * run heavier there than in the main chat, and notes the job, so it is archived once the result went back.
 */
export function jobConversation(botId: string, jobId: string, keep = false): string {
    const chatId = createConversation(botId);
    const bots = loadBots();
    const b = bots.find((x) => x.id === botId);
    const c = b?.conversations?.find((x) => `${botId}~${x.id}` === chatId);
    if (!b || !c) return chatId;
    // without the job's id it is a conversation like the user's own: it stays open once the result went back (#128)
    if (!keep) c.job = jobId;
    if (b.thrifty) c.thrifty = true;
    if (b.effort) c.effort = b.effort;
    saveBots(bots);
    return chatId;
}

export function archiveConversation(chatId: string, on: boolean): void {
    const [botId, id] = chatId.split('~');
    const bots = loadBots();
    const b = bots.find((x) => x.id === botId);
    const c = b?.conversations?.find((x) => x.id === id);
    if (!b || !c) throw new Error(t('bots.conversationNotFound'));
    if (on) c.archived = new Date().toISOString();
    else if (c.archived) {
        delete c.archived;
        c.reopened = new Date().toISOString();
    }
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
}

export function removeConversation(chatId: string): void {
    const [botId, id] = chatId.split('~');
    const bots = loadBots();
    const b = bots.find((x) => x.id === botId);
    if (!b || !b.conversations?.some((c) => c.id === id)) throw new Error(t('bots.conversationNotFound'));
    b.conversations = b.conversations.filter((c) => c.id !== id);
    if (b.conversations.length === 0) b.conversations = undefined;
    b.updatedAt = new Date().toISOString();
    saveBots(bots);
    setSessionId(chatId, undefined);
    setTombstone(`chat:${chatId}`);
}

export function deleteBot(id: string): void {
    saveBots(loadBots().filter((b) => b.id !== id));
    setTombstone(`bot:${id}`);
    // remove from groups
    const now = new Date().toISOString();
    writeJson('groups.json', loadGroups().map((g) => (g.members.includes(id) ? { ...g, members: g.members.filter((m) => m !== id), updatedAt: now } : g)));
}

// ---- Groups ----

export function loadGroups(): Group[] {
    return readJson<Partial<Group>[]>('groups.json', []).map((g) => ({ updatedAt: g.createdAt ?? '', ...g }) as Group);
}

export function findGroup(id: string): Group | undefined {
    return loadGroups().find((g) => g.id === id);
}

export function saveGroup(input: GroupInput): Group {
    const groups = loadGroups();
    const bots = new Set(loadBots().map((b) => b.id));
    const members = [...new Set(input.members)].filter((m) => bots.has(m));
    if (members.length < 2) throw new Error(t('bots.groupTooSmall'));
    let id = input.id;
    if (!id) {
        const base = slug(input.name || 'group');
        id = base;
        for (let i = 2; groups.some((g) => g.id === id); i++) id = `${base}-${i}`;
    }
    const existing = groups.find((g) => g.id === id);
    const now = new Date().toISOString();
    const group: Group = {
        id,
        name: input.name.trim() || id,
        avatar: input.avatar ?? '',
        members,
        favorite: existing?.favorite || undefined,
        muted: existing?.muted || undefined,
        category: input.category === undefined ? existing?.category : knownCategory(input.category),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
    };
    if (existing) groups[groups.indexOf(existing)] = group;
    else groups.push(group);
    writeJson('groups.json', groups);
    return group;
}

/** Mark a bot or group (chatId 'g:<id>') as favorite or remove the mark. */
const toolList = (tools: string[]): string[] | undefined => {
    // a server's pattern (`mcp__server__*`) is kept like a tool's name
    const list = [...new Set(tools)].filter((tool) => rememberable(tool) && (!tool.endsWith('__*') || tool.split('__').length === 3)).sort();
    return list.length ? list : undefined;
};

/** "Always for this bot" on an approval card: the tool no longer asks for this bot, on every machine. */
export function allowTool(botId: string, tool: string): Bot {
    const bots = loadBots();
    const bot = bots.find((b) => b.id === botId);
    if (!bot) throw new Error(t('bots.botNotFound'));
    bot.allowedTools = toolList([...(bot.allowedTools ?? []), tool]);
    bot.updatedAt = new Date().toISOString();
    saveBots(bots);
    return bot;
}

export function setFavorite(chatId: string, on: boolean): void {
    setFlag(chatId, 'favorite', on);
}

/** Mute a bot or group for push (answers and routines; approvals still arrive). */
export function setMuted(chatId: string, on: boolean): void {
    setFlag(chatId, 'muted', on);
}

/** Whether answers of this chat stay without push. */
export function isMuted(chatId: string): boolean {
    if (chatId.startsWith('p:')) return Boolean(personChat(chatId.slice(2))?.muted);
    return chatId.startsWith('g:') ? Boolean(findGroup(chatId.slice(2))?.muted) : Boolean(findBot(botIdOf(chatId))?.muted);
}

function setFlag(chatId: string, field: 'favorite' | 'muted', on: boolean): void {
    const now = new Date().toISOString();
    if (chatId.startsWith('g:')) {
        const groups = loadGroups();
        const g = groups.find((x) => x.id === chatId.slice(2));
        if (!g) throw new Error(t('bots.groupNotFound'));
        g[field] = on || undefined;
        g.updatedAt = now;
        saveGroups(groups);
        return;
    }
    const bots = loadBots();
    const b = botOrThrow(bots, botIdOf(chatId));
    b[field] = on || undefined;
    b.updatedAt = now;
    saveBots(bots);
}

export function saveGroups(groups: Group[]): void {
    writeJson('groups.json', groups);
}

export function deleteGroup(id: string): void {
    writeJson('groups.json', loadGroups().filter((g) => g.id !== id));
    setTombstone(`group:${id}`);
}

// ---- Categories: the folders of the chat list ----

export function loadCategories(): Category[] {
    return readJson<Partial<Category>[]>('categories.json', []).map((c) => ({ updatedAt: c.createdAt ?? '', ...c }) as Category);
}

/** The user's own section for people, where a person chat put nowhere else belongs; found as in the web app (connection.js). */
export function peopleCategory(all: Category[]): Category | undefined {
    const named = (x: string): boolean => ['personen', 'people'].includes(x.trim().toLowerCase());
    return all.find((c) => named(c.name)) ?? all.find((c) => named(c.id));
}

export function saveCategories(categories: Category[]): void {
    writeJson('categories.json', categories);
}

/** A folder id that exists; anything else means none. */
function knownCategory(id: string | undefined): string | undefined {
    return id && loadCategories().some((c) => c.id === id) ? id : undefined;
}

/** The folder this one is part of; undefined at the top, also when the stored one is gone or closes a circle (sync). */
export function parentCategory(c: Category, all: Category[]): Category | undefined {
    const up = (x: Category): Category | undefined => (x.parent ? all.find((y) => y.id === x.parent) : undefined);
    const seen = new Set<string>();
    for (let x = up(c); x && !seen.has(x.id); x = up(x)) {
        if (x.id === c.id) return undefined;
        seen.add(x.id);
    }
    return up(c);
}

/** The folders above this one, the next first. */
export function categoriesAbove(c: Category, all: Category[]): Category[] {
    const above: Category[] = [];
    for (let x = parentCategory(c, all); x; x = parentCategory(x, all)) above.push(x);
    return above;
}

/** "Holding › HR": two units may both have an "HR". */
export function categoryPath(c: Category, all: Category[]): string {
    return [c, ...categoriesAbove(c, all)].toReversed().map((x) => x.name).join(' › ');
}

/** Creates (empty id) or renames a folder; `chatId`: a bot or group that goes into it right away. */
export function saveCategory(input: CategoryInput, chatId?: string): Category {
    const categories = loadCategories();
    let id = input.id;
    if (!id) {
        const base = slug(input.name) || 'folder';
        id = base;
        for (let i = 2; categories.some((c) => c.id === id); i++) id = `${base}-${i}`;
    }
    const existing = categories.find((c) => c.id === id);
    if (input.id && !existing) throw new Error(t('bots.categoryNotFound'));
    const now = new Date().toISOString();
    const stay = input.stay ?? existing?.stay;
    const lead = input.lead === undefined ? existing?.lead : input.lead || undefined;
    if (input.lead) botOrThrow(loadBots(), input.lead);
    const parent = input.parent === undefined ? existing?.parent : input.parent || undefined;
    if (input.parent) {
        const above = categories.find((c) => c.id === input.parent);
        if (!above) throw new Error(t('bots.categoryNotFound'));
        if ([above, ...categoriesAbove(above, categories)].some((c) => c.id === id)) throw new Error(t('bots.categoryCircle'));
    }
    const category: Category = {
        id, name: input.name.trim() || id, createdAt: existing?.createdAt ?? now, updatedAt: now, ...(existing?.order !== undefined ? { order: existing.order } : {}),
        ...(stay ? { stay: true } : {}), ...(lead ? { lead } : {}), ...(parent ? { parent } : {}),
    };
    if (existing) categories[categories.indexOf(existing)] = category;
    else categories.push(category);
    saveCategories(categories);
    if (chatId) setCategory(chatId, id);
    return category;
}

/** Puts the folders in this order; unknown ids are skipped, folders not named follow in their previous order. */
export function orderCategories(ids: string[]): void {
    const categories = loadCategories();
    const now = new Date().toISOString();
    const named = ids.map((id) => categories.find((c) => c.id === id)).filter((c): c is Category => Boolean(c));
    const rest = sortCategories(categories.filter((c) => !named.includes(c)));
    // Only folders whose place changed get a new time, so syncing does not overwrite a rename on another machine
    const placed = [...new Set([...named, ...rest])].map((c, order) => (c.order === order ? c : { ...c, order, updatedAt: now }));
    saveCategories(placed);
}

/** The folders as the list shows them: placed ones by their place, the rest by name after them. */
export function sortCategories(list: Category[]): Category[] {
    return [...list].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.name.localeCompare(b.name));
}

/**
 * Removes a folder; the bots and groups in it stay, without one (their change syncs with them), the folders in it move
 * up to where it was.
 */
export function deleteCategory(id: string): void {
    const all = loadCategories();
    const now = new Date().toISOString();
    const gone = all.find((c) => c.id === id);
    const above = gone && parentCategory(gone, all)?.id;
    saveCategories(all.filter((c) => c.id !== id).map((c) => (c.parent === id ? { ...c, parent: above, updatedAt: now } : c)));
    setTombstone(`category:${id}`);
    const bots = loadBots();
    if (bots.some((b) => b.category === id)) saveBots(bots.map((b) => (b.category === id ? { ...b, category: undefined, updatedAt: now } : b)));
    const groups = loadGroups();
    if (groups.some((g) => g.category === id)) saveGroups(groups.map((g) => (g.category === id ? { ...g, category: undefined, updatedAt: now } : g)));
}

/** Puts a bot or group (chatId 'g:<id>') into a folder; '' takes it out. */
export function setCategory(chatId: string, categoryId: string): void {
    const value = categoryId || undefined;
    if (value && !loadCategories().some((c) => c.id === value)) throw new Error(t('bots.categoryNotFound'));
    const now = new Date().toISOString();
    if (chatId.startsWith('g:')) {
        const groups = loadGroups();
        const g = groups.find((x) => x.id === chatId.slice(2));
        if (!g) throw new Error(t('bots.groupNotFound'));
        g.category = value;
        g.updatedAt = now;
        saveGroups(groups);
        return;
    }
    const bots = loadBots();
    const b = botOrThrow(bots, botIdOf(chatId));
    b.category = value;
    b.updatedAt = now;
    saveBots(bots);
}
