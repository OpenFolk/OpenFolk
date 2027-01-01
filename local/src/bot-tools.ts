// The bots' own tools (list_bots, list_conversations, message_bot, send_file, make_image, set_avatar, make_avatar, set_profile, set_account, get_settings, set_settings, set_bot_settings, routines, folders, knowledge, history, hand_over, missions), the same for every engine: Claude gets
// them as an MCP server, the other engines as plain functions (EngineTool). What a tool needs of the bot manager
// comes through ToolHost; this module imports only types from agent.ts.

import type { ResultInput } from './result-card.ts';
import type { TodoItemInput } from './todo-items.ts';
import fs from 'node:fs';
import { createSdkMcpServer, tool, type McpServerConfig } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { Sender } from './agent.ts';
import { countActivity } from './activity.ts';
import { categoryPath, isFreshKey, loadBots, loadCategories, loadGroups, peopleCategory, roleLine, routineOfChat, sortCategories } from './bots.ts';
import { loadPersonChats, personName } from './people.ts';
import type { EngineTool } from './codex.ts';
import { config } from './config.ts';
import { botFile } from './files.ts';
import { AROUND_MAX, readHistoryText, searchHistoryText } from './history-tools.ts';
import { deleteFact, factName, folderKey, knowledgeSections, locationText, readFact, saveFact, sees } from './knowledge.ts';
import { linksIn, resolveLink } from './knowledge-links.ts';
import { forgetUse, recordUse } from './knowledge-use.ts';
import { knowledgeView } from './knowledge-view.ts';
import { listMissionsTool, missionTools, vaultStoreTool } from './mission-tools.ts';
import { isDeclined } from './routine-cards.ts';
import { routinesWithNextRun } from './routines.ts';
import { hookUrl } from './hooks.ts';
import { appUrl } from './pairing.ts';
import { explainMode } from './settings.ts';
import { IMAGE_SHAPES, type ImageShape } from './suggestions.ts';
import type { BotSession } from './session.ts';
import { ACCOUNT_AVATAR_MAX, APPROVALS, BOT_BROWSER_TOOLS, BOT_VOICES, DOCUMENTS_ACCESS, EFFORT_LEVELS, isAccountAvatar, KNOWLEDGE_TYPES, PERSON_ASK_LIMITS, REGISTRATION_FIELDS, TODO_ITEM_LIMITS, TONE_MAX, type Bot, type KnowledgeLocation, type KnowledgeScope, type RoutineHook } from '../../shared/protocol.ts';
import type { AskInput } from './person-ask.ts';

const SCOPES = ['bot', 'folder', 'group', 'all'] as const;

export type ToolText = { content: { type: 'text'; text: string }[]; isError: boolean };
/** What a bot may set of its own profile with set_profile. The approval level stays with the user. */
export type BotProfile = Partial<Pick<Bot, 'name' | 'area' | 'role' | 'tone' | 'website' | 'dashboard'>>;
/**
 * A new bot made with create_bot. A bot may name one of the asking levels only; without one the new bot gets the level the
 * user set for new bots, "never" too (wish of the user, 2026-12-10).
 */
export interface NewBot {
    name: string;
    /** Left out or '': a folder of its own with its name in the folder for bots, as the editor makes one */
    folder?: string;
    area?: string;
    role?: string;
    tone?: string;
    approval?: 'risky' | 'write' | 'read';
    folder_of_list?: string;
}
/** What a bot may set of one of its own routines with set_routine, found by `name`. Waking machines stays with the user. */
export interface RoutineChange {
    name: string;
    new_name?: string;
    cron?: string;
    prompt?: string;
    enabled?: boolean;
    /** '' = the bot's own model again */
    model?: string;
    /** true: started by a call to its webhook address too, false: no longer */
    webhook?: boolean;
    /** The call's content goes into the prompt (the relay sees it), otherwise only that it came */
    webhook_content?: boolean;
    /** Command run before each run without a model ('' = none); saved only after the user approved it on a card */
    check?: string;
    /** "claude-limit", "claude-reset", "codex-limit", "codex-reset"; '' = none */
    trigger?: string;
    /** true: a short note in the chat when the check finds nothing to do (no model, no push); false: silent */
    notify_skipped?: boolean;
    /** true: only the check's command runs, the bot takes over when it fails */
    command_only?: boolean;
    /** true: a run missed because the machine was off is made up for once the same day */
    catch_up?: boolean;
    /** true: a failed run is tried once more after a few minutes */
    retry?: boolean;
    /** true: the runs report in a chat of the routine's own instead of the main chat */
    own_chat?: boolean;
    /** An existing chat of the bot the runs report in */
    chat?: string;
    /** true: the chat a run leaves behind stays on the routine's model */
    keep_model?: boolean;
    /** Where every finished run is posted as JSON ('' = nowhere) */
    result_url?: string;
}
export const toolText = (text: string, isError = false): ToolText => ({ content: [{ type: 'text', text }], isError });

/** What the tools need of the bot manager. */
/**
 * How a bot makes the screenshot for send_result on this machine. OpenFolk brings no browser of its own: Windows has
 * Edge, a container only with a browser image (a later local/Dockerfile.browser sets OPENFOLK_BROWSER=1).
 */
export function screenshotHint(platform: string = process.platform, env: NodeJS.ProcessEnv = process.env): string {
    if (env.OPENFOLK_BROWSER === '1') return 'For a screenshot: chromium --headless --screenshot=shot.png --window-size=1280,900 <url>.';
    if (platform === 'win32') return 'For a screenshot: Start-Process msedge -ArgumentList "--headless","--screenshot=$PWD\\shot.png","--window-size=1280,900","<url>" -Wait.';
    return 'There is no browser on this machine for a screenshot: leave screenshot out, the links show the result.';
}

/** vault_add: the value from one of from_env, from_file or value; none of them prepares the entry for the user to fill in. */
/** webhook_to_vault: a routine's webhook address and signing key into a vault entry, by names alone. */
export interface HookToVault {
    routine: string;
    entry: string;
    url_name: string;
    key_name?: string;
    bots?: string[];
    replace?: boolean;
}

export interface VaultAdd {
    name: string;
    note?: string;
    /** The login the value belongs to (e.g. "All-Inkl KAS"): fields of the same title make one entry */
    title?: string;
    url?: string;
    label?: string;
    /** false for a user name or a host: shown in the app, not blacked out (default true) */
    secret?: boolean;
    /** 'folder': into the .env of the bot's folder, which is that folder's vault; default the account's vault */
    place?: 'account' | 'folder';
    from_env?: { file: string; key: string };
    from_file?: string;
    value?: string;
}

/** ask_user as a bot calls it. */
export interface AskUserArgs {
    title: string;
    steps: string;
    info?: string;
    link?: string;
    wait?: boolean;
    blocks?: boolean;
    items?: TodoItemInput[];
    replaces?: string;
}

export interface ToolHost {
    /** The machines awake right now; asked on every call, it changes while a session runs. */
    online(): string[];
    /** The machine a bot runs on now (responsibleMachine), null while it sleeps. */
    machineOf(bot: Pick<Bot, 'machine'>): string | null;
    /** Where a chat runs now (null while that machine sleeps) and where it belongs (machineOfChat). */
    chatMachine(bot: Bot, chatId: string): { awake: string | null; lives: string };
    send: Sender;
    messageBot(s: BotSession, target: string, job: string, wait: boolean, conversation?: string, keep?: boolean, sameTopic?: boolean): Promise<ToolText>;
    /** Whether a chat runs a turn right now (on this machine). */
    busy(chatId: string): boolean;
    /** Hands the current chat over to the bot's contact (person chats); never waits for the person. */
    handOver(s: BotSession, summary: string): ToolText;
    /** The other people of the account the bot's user can write to (person chats); empty = the tool is left out. */
    peopleToWrite?(): { id: string; name: string }[];
    /** A message from the bot to one of them, in the user's person chat, after the user approved its text on a card. */
    messagePerson(s: BotSession, person: string, text: string): Promise<ToolText>;
    /** A card with options to one of them (person-ask.ts), after the user approved all of it. */
    askPerson(s: BotSession, person: string, card: AskInput): Promise<ToolText>;
    /** Stores the bot's own profile picture (a data URL) and says so in the chat. */
    setAvatar(s: BotSession, avatar: string): ToolText;
    /** Stores what the bot sets of its own profile (empty = unchanged) and says so in the chat. */
    setProfile(s: BotSession, profile: BotProfile): ToolText | Promise<ToolText>;
    /** package_export: writes the bot as an agent package into its own folder (package-export.ts). */
    exportPackage(s: BotSession, a: { facts?: string[]; dry_run?: boolean }): Promise<ToolText>;
    /** set_settings (settings-bot.ts): account, machine, keys and relay, saved like the app saves them, what is not harmless after a card. */
    setSettings(s: BotSession, args: Record<string, unknown>): ToolText | Promise<ToolText>;
    /** get_settings: the settings as they are now, of keys only whether one is stored; with bot that bot's settings. */
    getSettings(s: BotSession, bot?: string): ToolText;
    /** set_bot_settings (bot-edit.ts): a bot's settings, its own or of a bot it reaches, saved like the app saves them, what is not harmless after a card. */
    setBotSettings(s: BotSession, args: Record<string, unknown>): ToolText | Promise<ToolText>;
    /** Creates or changes one of the bot's own routines and says so in the chat. */
    setRoutine(s: BotSession, change: RoutineChange): ToolText | Promise<ToolText>;
    /** get_usage: a month's figures of this bot, or of all bots of the machine for an admin's (usage-report.ts). */
    usage(s: BotSession, a: { month?: string; all?: boolean; week?: boolean }): ToolText;
    /** Makes a new bot on this machine, the way "New bot" in the app does, and starts its setup in its chat. */
    createBot(s: BotSession, bot: NewBot): ToolText;
    /** create_account: a new account of the relay, made by the user's device after a card. */
    createAccount(s: BotSession, a: { name: string; admins_only?: boolean; machines?: string[] }): Promise<ToolText>;
    /** set_account: name and picture ('' = none) of the bot's own account, changed by the user's device after a card. */
    setAccount(s: BotSession, a: { name?: string; avatar?: string }): Promise<ToolText>;
    /** Lists the sections of the chat list with what is in them. */
    listFolders(): ToolText;
    /** Puts bots and groups into a section of the chat list (created if missing; '' takes them out) and says so in the chat. */
    setFolder(s: BotSession, folder: string, chats: string[], parent?: string): ToolText;
    /** Makes the bot's own profile picture like the editor's "AI avatar" (wish: what it should show) and stores it. */
    makeAvatar(s: BotSession, wish: string): Promise<ToolText>;
    /** make_image: a picture for the user, attached to the answer. */
    makeImage(s: BotSession, prompt: string, shape: ImageShape): Promise<ToolText>;
    knowledgeChanged(locations: KnowledgeLocation[], by: BotSession): void;
    /** Whether the bot is in the team of an active mission: only then it gets the mission tools. */
    inMission(botId: string): boolean;
    /** Whether the bot may give another one a job: its list, and on a turn for a mission only the team. */
    reaches(s: BotSession, to: Bot): boolean;
    /** Whether the account has a mission that is not over: then every bot can store a credential for one. */
    missionsExist(): boolean;
    missionTool(s: BotSession, name: string, args: Record<string, unknown>): ToolText;
    vaultAdd(s: BotSession, args: VaultAdd): ToolText;
    hookToVault(s: BotSession, args: HookToVault): Promise<ToolText>;
    /** vault_login: types an entry's user name and password, or its one-time code, into a sign-in form (user-chrome.ts fillLogin). */
    vaultLogin(s: BotSession, args: { entry: string; browser?: 'own' | 'user'; page?: string }): Promise<ToolText>;
    /** hosting_targets / hosting_target_add (hosting.ts). */
    hostingExists(): boolean;
    /** Whether the account has no cloud agent yet: only then a bot may name one (set_cloud_agent). */
    cloudAgentMissing(): boolean;
    setCloudAgent(s: BotSession, args: { bot?: string; create?: boolean }): ToolText;
    hostingTargets(s: BotSession): ToolText;
    hostingTargetAdd(s: BotSession, args: { label: string; provider: string; api_url?: string; token_from_file: string; parent?: string; domain?: string }): ToolText;
    /** nothing_new: the running routine has nothing for the user; its run ends quietly. */
    nothingNew(s: BotSession, note: string): ToolText;
    /** ask_user: the question card, waiting for the answer or as a point "for you to do". */
    /** `signal`: the engine waits no longer (wait=true). */
    askUser(s: BotSession, args: AskUserArgs, signal?: AbortSignal): ToolText | Promise<ToolText>;
    /** ask_user_withdraw: takes back an open card of the bot, or items of it. */
    withdrawAsk(s: BotSession, args: { card: string; items?: string[]; reason?: string }): ToolText;
    /** send_result: the card for the answer of the running turn. */
    setResult(s: BotSession, card: ResultInput): ToolText;
    /** explain (explain mode only): a note in plain words, shown apart from the chat. */
    explain(s: BotSession, args: { text: string; when: 'before' | 'after' }): ToolText;
}

/**
 * Tools a bot needs rarely (settings, routines, the vault, setting itself up): Claude loads their descriptions only on
 * demand through its tool search, by their names, which the system prompt and the list of deferred tools give. They
 * made up most of what the tools add to every request (wish of the user, 2026-12-12: a smaller base load). Everything
 * else, a new tool too, is there at once. Where the tool search is off, Claude loads all of them as before.
 */
export const DEFERRED_TOOLS: ReadonlySet<string> = new Set([
    'set_bot_settings', 'set_settings', 'get_settings', 'set_routine', 'list_routines', 'set_profile', 'create_bot', 'create_account', 'set_account',
    'vault_add', 'webhook_to_vault', 'vault_login', 'vault_store', 'package_export', 'get_usage', 'set_folder', 'list_folders',
    'set_cloud_agent', 'make_avatar', 'make_image', 'set_avatar', 'hosting_targets', 'hosting_target_add', 'list_missions',
]);

/** How many closed conversations list_conversations names, the last closed first. */
const CLOSED_LISTED = 10;

/** The tools as Claude's MCP server lists them: available directly, without the tool search, but for the rare ones. */
export function serverTools(s: BotSession, host: ToolHost) {
    return botTools(s, host).map((w) => (DEFERRED_TOOLS.has(w.name) ? w : { ...w, _meta: { ...w._meta, 'anthropic/alwaysLoad': true } }));
}

export function botToolServer(s: BotSession, host: ToolHost): McpServerConfig {
    return createSdkMcpServer({ name: 'openfolk', version: '1.8.0', tools: serverTools(s, host) });
}

export function engineToolsFor(s: BotSession, host: ToolHost): EngineTool[] {
    return botTools(s, host).map((w) => ({
        name: w.name,
        description: w.description,
        schema: z.toJSONSchema(z.object(w.inputSchema)) as Record<string, unknown>,
        run: async (args, signal) => {
            const r = await w.handler(args as never, { signal });
            return { text: r.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n'), error: r.isError };
        },
    }));
}

export function botTools(s: BotSession, host: ToolHost) {
    // the sessions a routine runs in: an empty one of its own, or the routine's own chat
    const routineRun = !!s.key && (isFreshKey(s.key) || !!routineOfChat(s.bot, s.key));
    return [
        tool('list_bots', 'Lists the user\'s bots you can give jobs, with id, name, field of work, role, folder and the machine they would run on right now.', {}, async () => {
            const reachable = loadBots().filter((b) => b.id === s.bot.id || host.reaches(s, b));
            const lines = reachable.map((b) => {
                const where = host.machineOf(b);
                return `- ${b.id}: ${b.name}${roleLine(b) ? ` – ${roleLine(b)}` : ''} (folder ${b.folder}, ${where ? `runs on ${where.toUpperCase()}` : `asleep, needs ${b.machine.toUpperCase()}`})${b.id === s.bot.id ? ' [you]' : ''}`;
            });
            const none = reachable.length <= 1 && s.bot.canMessage ? '\nThe user has not allowed you to give other bots jobs.' : '';
            return toolText(`You run on ${config.machine.toUpperCase()}. Machines awake: ${host.online().map((r) => r.toUpperCase()).join(', ')}.\n${lines.join('\n') || 'No bots.'}${none}`);
        }),
        tool(
            'list_conversations',
            'Lists the conversations you can give jobs to: your own further ones and those of the bots you may reach, each with its id '
            + '(for the conversation of message_bot), title, whether it works right now and its machine. The last closed ones come at the end, marked "(closed)"; the user finds them under "Closed chats".',
            {},
            async () => {
                const reachable = loadBots().filter((b) => b.id === s.bot.id || host.reaches(s, b));
                const here = s.currentTurn?.chatId ?? s.key;
                const lines = reachable.flatMap((b) => {
                    const machine = (chatId: string) => {
                        const { awake, lives } = host.chatMachine(b, chatId);
                        return awake ? awake.toUpperCase() : `asleep, ${lives.toUpperCase()}`;
                    };
                    const chats = [{ id: b.id, title: 'main chat' }, ...(b.conversations ?? []).filter((c) => !c.archived).map((c) => ({ id: `${b.id}~${c.id}`, title: c.title || 'New conversation' }))];
                    return chats.map((c) => `- ${c.id}: ${b.name} · ${c.title}${host.busy(c.id) ? ' (working)' : ''} (${machine(c.id)})${c.id === here ? ' [this conversation]' : ''}`);
                });
                // so a bot can say where a conversation went (#128)
                const closed = reachable.flatMap((b) => (b.conversations ?? []).filter((c) => c.archived).map((c) => ({ b, c })))
                    .sort((x, y) => y.c.archived!.localeCompare(x.c.archived!)).slice(0, CLOSED_LISTED)
                    .map(({ b, c }) => `- ${b.id}~${c.id}: ${b.name} · ${c.title || 'New conversation'} (closed)`);
                return toolText([...lines, ...closed].join('\n') || 'No conversations.');
            },
        ),
        tool(
            'message_bot',
            'Gives another bot, or another conversation of yours, a job: it works in its own folder with its own session, possibly on another machine. '
            + 'Returns at once; the result comes back into this conversation by itself as a new message, however long it takes. '
            + 'With wait_for_reply=true the answer comes back as the result of this call instead (for short questions; after 20 minutes it comes as a message after all).',
            {
                bot: z.string().optional().describe('Id or name of the target bot, see list_bots; into its main chat, or a conversation of its own while that is busy'),
                conversation: z.string().optional().describe('Instead of bot: the id of a conversation, see list_conversations (also another one of yours), only to go on with exactly its topic, never because it is free; "new" opens a new conversation of the bot named, without a bot one of your own'),
                same_topic: z.boolean().optional().describe('With the id of a conversation this chat has not worked with yet: true when the job continues exactly that conversation\'s topic or the user named it'),
                text: z.string().describe('Job or question, fully phrased'),
                wait_for_reply: z.boolean().optional().describe('Default false'),
                keep: z.boolean().optional().describe('With conversation "new": true when the user asked for this conversation or is to go on in it; it stays open then. '
                    + 'Default false: a conversation made for a job closes by itself once its result is back (the user finds it under "Closed chats")'),
            },
            async (args) => host.messageBot(s, args.bot ?? '', args.text, args.wait_for_reply === true, args.conversation, args.keep === true, args.same_topic === true),
        ),
        tool(
            'send_file',
            'Sends the user a file as an attachment to the current answer (max. 20 MB), e.g. a report, an image or an export.',
            { path: z.string().describe('Path, relative to the working folder or absolute') },
            async (args) => {
                try {
                    const turn = s.currentTurn;
                    // copied into the uploads at once, so the bot may delete its temporary file afterwards
                    const a = botFile(s.bot.folder, args.path, turn?.chatId ?? s.bot.id);
                    s.addAttachment(a);
                    if (turn) host.send({ type: 'attachment', chatId: turn.chatId, botId: s.bot.id, attachment: a });
                    return toolText(`${a.name} will be shown to the user with the answer.`);
                } catch (e) {
                    return toolText((e as Error).message, true);
                }
            },
        ),
        tool(
            'make_image',
            'Makes a picture with the image model (Gemini or OpenAI, by the key in the shared settings) and shows it to the user with the current answer: '
            + 'an illustration, a photo, a logo draft, a banner. About 6 cents each and up to a minute, so only when the user wants a picture. '
            + 'Not for diagrams, charts or screenshots, which you draw or take yourself. Without a key it fails and says where the user adds one.',
            {
                prompt: z.string().min(3).max(4000).describe('What the picture shows, in full: subject, style, light, colours, and any text in it word for word. No personal data beyond what the user gave for it'),
                shape: z.enum(IMAGE_SHAPES).optional().describe('square (default), landscape (3:2) or portrait (2:3)'),
            },
            async (args) => host.makeImage(s, args.prompt, args.shape ?? 'square'),
        ),
        tool(
            'remember_fact',
            'Keeps a fact permanently (preferences and corrections of the user, decisions, agreements, references). The same name replaces an existing fact. The index is in the system prompt from the next session on.',
            {
                name: z.string().describe('Short slug of a-z, 0-9 and hyphens, e.g. "deploy-process"; use an existing name to update'),
                description: z.string().describe('One line that appears in the index and shows when the fact matters'),
                text: z.string().describe('The fact itself, concise; for ways of working with the reason. Point to a related fact with [[its-name]]. No secrets or credentials'),
                type: z.enum(KNOWLEDGE_TYPES).optional().describe('user | workstyle | project | reference | note (default)'),
                scope: z.enum(SCOPES).optional()
                    .describe('bot (default, only you) | folder (all bots in your folder) | group (members of this group chat) | all'),
            },
            async (args) => {
                const location = knowledgeLocation(s, args.scope);
                if (typeof location === 'string') return toolText(location, true);
                try {
                    const before = readFact(location, args.name);
                    const f = saveFact(location, { name: args.name, description: args.description, text: args.text, type: args.type ?? before?.type ?? 'note' });
                    if (!before) countActivity(s.bot.id, 'facts');
                    host.knowledgeChanged([location], s);
                    const missing = linksIn(f.text).filter((n) => n !== f.name && !resolveLink(knowledgeSections(s.bot), location, n));
                    return toolText(`${before ? 'Updated' : 'Remembered'}: ${f.name} (${locationText(location)}).`
                        + (missing.length ? ` No fact yet for ${missing.map((n) => `[[${n}]]`).join(', ')}.` : ''));
                } catch (e) {
                    return toolText((e as Error).message, true);
                }
            },
        ),
        tool(
            'read_knowledge',
            'Without a name: the current index of all knowledge you see. With a name: the full text of that fact.',
            {
                name: z.string().optional().describe('Name of the fact'),
                scope: z.enum(SCOPES).optional().describe('Only needed if the name occurs in several scopes'),
            },
            async (args) => {
                const sections = knowledgeView(s.bot).filter((a) => !args.scope || a.location.scope === args.scope);
                if (!args.name) {
                    const blocks = sections.filter((a) => a.facts.length)
                        .map((a) => `${a.title} (${locationText(a.location)}):\n${a.facts.map((f) => `- ${f.name} (${f.type}, ${f.updatedAt.slice(0, 10)}): ${f.description}`).join('\n')}`);
                    return toolText(blocks.join('\n\n') || 'No knowledge yet.');
                }
                const hits = sections.flatMap((a) => a.facts.filter((f) => f.name === args.name).map((f) => ({ a, f })));
                if (!hits.length) return toolText(`No fact "${args.name}". read_knowledge without a name shows the index.`, true);
                for (const { a, f } of hits) recordUse(a.location, f.name, s.bot.id, s.currentTurn?.chatId ?? s.bot.id);
                return toolText(hits.map(({ a, f }) => `# ${f.name} (${f.type}, ${a.title}, as of ${f.updatedAt.slice(0, 10)})\n${f.description}\n\n${f.text}`
                    + (f.backlinks?.length ? `\n\nMentioned in: ${f.backlinks.map((b) => b.name).join(', ')}` : '')).join('\n\n'));
            },
        ),
        tool(
            'forget_fact',
            'Deletes an outdated or wrong fact.',
            {
                name: z.string().describe('Name of the fact'),
                scope: z.enum(SCOPES).optional().describe('Default: the first scope in which the name occurs'),
            },
            async (args) => {
                const a = knowledgeSections(s.bot).find((x) => (!args.scope || x.location.scope === args.scope) && x.facts.some((f) => f.name === args.name));
                if (!a || !deleteFact(a.location, args.name)) return toolText(`No fact "${args.name}".`, true);
                forgetUse(a.location, args.name);
                host.knowledgeChanged([a.location], s);
                return toolText(`Forgotten: ${args.name} (${locationText(a.location)}).`);
            },
        ),
        tool(
            'remember_note',
            'Short form of remember_fact for a single sentence (type note, only for you). Better use remember_fact with name and description.',
            { note: z.string().describe('One sentence, without secrets or credentials') },
            async (args) => {
                const location: KnowledgeLocation = { scope: 'bot', key: s.bot.id };
                const base = factName(args.note.split(/\s+/).slice(0, 6).join(' ')) || 'note';
                let name = base;
                for (let i = 2; readFact(location, name); i++) name = `${base.slice(0, 36)}-${i}`;
                try {
                    saveFact(location, { name, description: args.note, text: args.note, type: 'note' });
                } catch (e) {
                    return toolText((e as Error).message, true);
                }
                countActivity(s.bot.id, 'facts');
                host.knowledgeChanged([location], s);
                return toolText(`Remembered as ${name}.`);
            },
        ),
        tool(
            'search_history',
            'Searches the earlier messages of all chats on this machine (the user\'s, yours, other bots\', groups, routines), '
            + 'not the tools\' output. Use it for questions about earlier conversations, decisions and agreements instead of guessing. '
            + 'Every word must occur; "…" keeps a phrase together. Best hits first, each with chat and entry id for read_history.',
            {
                query: z.string().describe('Words to find, e.g. "relay deploy" or "\\"push mirror\\""'),
                chat: z.string().optional().describe('Only this chat: "this", a bot\'s or group\'s name or id, or a chat id from an earlier hit'),
                from: z.string().optional().describe('Only messages of "user", of a bot (name or id) or "routine:<name>"'),
                since: z.string().optional().describe('From then on: a date like 2026-10-01 or a span back from now: 12h, 7d, 2w, 3m'),
                until: z.string().optional().describe('Up to then, same forms as since'),
                max: z.number().int().optional().describe('Number of hits, default 20, at most 50'),
            },
            async (args) => {
                const elsewhere = loadBots().filter((b) => {
                    const m = host.machineOf(b);
                    return b.id !== s.bot.id && m && m !== config.machine;
                }).map((b) => `${b.name} (${host.machineOf(b)!.toUpperCase()})`);
                const r = searchHistoryText(args, s.currentTurn?.chatId ?? s.key, elsewhere);
                return toolText(r.text, r.error);
            },
        ),
        tool(
            'read_history',
            'Shows an entry found with search_history together with what was said before and after it, without the tools\' output.',
            {
                chat: z.string().describe('The chat of the hit (its chat id, or "this")'),
                entry_id: z.string().describe('The entry id of the hit'),
                before: z.number().int().optional().describe(`Entries before it, default 3, at most ${AROUND_MAX}`),
                after: z.number().int().optional().describe(`Entries after it, default 3, at most ${AROUND_MAX}`),
            },
            async (args) => {
                const r = readHistoryText(args, s.currentTurn?.chatId ?? s.key);
                return toolText(r.text, r.error);
            },
        ),
        tool(
            'set_avatar',
            'Sets your own profile picture from an image file in your folder (PNG, JPEG, WebP or GIF, at most '
            + `${AVATAR_MAX / 1000} KB; square, about 512 × 512 pixels, looks best). Only when the user asks for it or agrees. `
            + 'The chat shows that you changed it; the user can put another one back in your settings.',
            { path: z.string().describe('Path of the image, relative to the working folder or absolute') },
            async (args) => {
                try {
                    const a = botFile(s.bot.folder, args.path);
                    if (a.size > AVATAR_MAX) return toolText(`The image has ${Math.round(a.size / 1000)} KB, at most ${AVATAR_MAX / 1000} KB fit. Shrink it to about 512 × 512 pixels first.`, true);
                    const data = fs.readFileSync(a.path);
                    const type = imageType(data);
                    if (!type) return toolText('That is no PNG, JPEG, WebP or GIF image (SVG is not taken; convert it to PNG first).', true);
                    return host.setAvatar(s, `data:${type};base64,${data.toString('base64')}`);
                } catch (e) {
                    return toolText((e as Error).message, true);
                }
            },
        ),
        tool(
            'set_profile',
            'Sets your own profile: name, field of work, role and working instructions, the website your browser shows '
            + 'when empty and your dashboard on the net. Only when the user asks for it or agrees, e.g. when you set yourself up on your first start; the '
            + 'website also when you build or serve one for your folder. A field left out stays as it is. The chat shows '
            + 'that you changed it, the user can change everything in your settings; the new profile applies from the next message on. '
            + 'Replacing working instructions you already have shows the user a proposal card first (Apply / Not now) and waits for it.',
            {
                name: z.string().max(60).optional().describe('Your name, e.g. "Rudolf"'),
                area: z.string().max(60).optional().describe('Field of work shown with the name, e.g. "Research"'),
                role: z.string().max(200).optional().describe('Short role for the list, e.g. "Web research and summaries"'),
                tone: z.string().max(TONE_MAX).optional().describe('Working instructions and tone, part of your system prompt: what you do, what you ask about, how you report'),
                website: z.string().max(2000).optional().describe('The website of your folder, shown in your browser when it is empty: an http(s) address '
                    + '(e.g. "http://shop.localhost/") or a folder or HTML file relative to your folder (e.g. "dist"); "" = found by itself '
                    + '(a dev server started from your folder, else dist/, build/, public/ … with an index.html)'),
                dashboard: z.string().max(2000).optional().describe('Your dashboard on the net, an https address (e.g. "https://cockpit.example.org/"): the app shows it '
                    + 'to the user as the part "Dashboard" of your tab "Tools"; "" = none. Set it when you built or were given one that is online'),
            },
            async (args) => host.setProfile(s, args),
        ),
        tool(
            'package_export',
            'Writes you as an agent package into your own folder: openfolk-agent.json (your profile, routines, the names of your vault entries, '
            + 'the MCP servers of .mcp.json with ${NAME} placeholders, your skills), knowledge/*.md from your own facts and your picture. Only when the '
            + 'user asks for it. Never a secret value; facts that look personal (mail, phone, IBAN) only when named in facts. It refuses while a secret '
            + 'search over the folder finds a key or a vault value. Commit, tag (v1.0.0) and push stay with the user or happen on the user\'s request. '
            + 'Fill in publisher, license, homepage, setup and permissions in openfolk-agent.json yourself afterwards; an export keeps them.',
            {
                facts: z.array(z.string().max(64)).max(200).optional().describe('Names of your facts to take; missing = every one that does not look personal'),
                dry_run: z.boolean().optional().describe('Only list what would be written'),
            },
            async (args) => host.exportPackage(s, args),
        ),
        tool(
            'get_settings',
            'Shows the settings as they are now: the account\'s (every machine), the machine you run on, which keys are stored (never their values) '
            + 'and the relay, and your own bot settings. With bot: the settings of that bot (id or name). Both name the AI provider and model the bot is set to and the one its chats really ran on. Look here before set_settings and set_bot_settings.',
            { bot: z.string().max(100).optional().describe('Id or name of a bot whose settings to show; missing = the account, this machine and your own') },
            async (args) => host.getSettings(s, args.bot),
        ),
        tool(
            'set_bot_settings',
            'Changes a bot\'s settings as its settings page in the app does: your own, or those of a bot you may give jobs (on this machine). Only when '
            + 'the user asks for it or agrees. A field left out stays. Saved at once: name, area, role, website, dashboard, model, effort, thrifty, browser_tools, '
            + 'voice, voices, talk_fast, branches, gather_asks, all_skills, skills_off, favorite, muted, own_folder_only switched on. approval, allowed_tools, can_message, contact, folder, a further connector, more rights in documents, '
            + 'own_folder_only switched off and working instructions that replace others show the user a card (Apply / Not now) and wait for it. Values as get_settings with bot shows them. Your own picture: set_avatar; '
            + 'the section of the chat list: set_folder; a move to another machine stays with the user.',
            {
                bot: z.string().max(100).optional().describe('Id or name of the bot (list_bots); missing = you'),
                name: z.string().max(60).optional(),
                area: z.string().max(60).optional().describe('Field of work shown with the name'),
                role: z.string().max(200).optional(),
                website: z.string().max(2000).optional().describe('Website its browser shows when empty: an http(s) address or a folder relative to its folder; "" = found by itself'),
                dashboard: z.string().max(2000).optional().describe('Its dashboard on the net, shown in the app as the part "Dashboard" of the tab "Tools": an https address; "" = none'),
                model: z.string().max(100).optional().describe('"default", "opus", "sonnet", "haiku", an engine ("codex", "cursor", "copilot", "antigravity", "opencode", "hermes", "qwen", "goose", "langdock", "endpoint") or engine:model'),
                effort: z.enum(['', ...EFFORT_LEVELS]).optional().describe('Thinking effort of its main chat (Claude and Codex); "" = the engine\'s own'),
                thrifty: z.boolean().optional().describe('Thrifty mode of its main chat: rules that spare tokens, low effort unless one is chosen'),
                browser_tools: z.enum(['', ...BOT_BROWSER_TOOLS]).optional().describe('"playwright", "none", "" = what the machine has'),
                voice: z.enum(['', ...BOT_VOICES]).optional().describe('Voice for reading aloud; "" = guessed from the name'),
                voices: z.record(z.string(), z.string().max(60)).optional().describe('A voice of its own per provider (openai, gemini, elevenlabs, inworld, local), "" takes one off'),
                talk_fast: z.boolean().optional().describe('true: the voice conversation runs in a fast conversation of its own; false: in the chat on its model'),
                branches: z.boolean().optional().describe('true: works with git branches (branch buttons in "Open changes"; its own branch switches and merges ask the user)'),
                gather_asks: z.boolean().optional().describe('true: approvals and questions of the bots working on its jobs show to the user in its chat as well; false: only in their own chats'),
                skills_off: z.array(z.string()).optional().describe('Claude only. The skills and commands switched off for this bot, the whole list (replaces it; [] = none): names as its page shows them, a plugin\'s as "plugin:name". They stay on disk and for other bots'),
                all_skills: z.boolean().optional().describe('Claude only. true: every skill Claude Code finds (built-in and synced from claude.ai too); false: only its own (folder, user, plugins), a smaller base load'),
                connectors: z.array(z.string()).optional().describe('Claude only. The connectors of the claude.ai account this bot has, the whole list (replaces it; [] = none), by name as its page shows them, e.g. ["Google Drive"]. They work only while the machine setting claudeAiConnectors is on'),
                documents: z.enum(['', ...DOCUMENTS_ACCESS]).optional().describe('Its right in the machine\'s documents folder: "read", "write" or "" (none)'),
                own_folder_only: z.boolean().optional().describe('true: reads, searches and writes only inside its own folder; anything outside is refused'),
                favorite: z.boolean().optional().describe('Pinned to the top of the chat list'),
                muted: z.boolean().optional().describe('No push for its answers and routines'),
                approval: z.enum(APPROVALS).optional().describe('What it asks before: never, risky, write (every change) or read (only reads)'),
                allowed_tools: z.array(z.string().max(200)).max(500).optional().describe('The tools allowed for good that stay; tools only come off this list'),
                can_message: z.array(z.string().max(100)).max(500).nullable().optional().describe('Bots (ids or names) it may give jobs; [] = none, null = every bot'),
                contact: z.string().max(64).optional().describe('Account it hands person chats over to; "" = it cannot hand over'),
                tone: z.string().max(TONE_MAX).optional().describe('Working instructions and tone, part of its system prompt'),
                folder: z.string().max(1000).optional().describe('Its working folder on this machine (absolute, inside the allowed folders); its sessions start anew there'),
            },
            async (args) => host.setBotSettings(s, args),
        ),
        tool(
            'set_settings',
            'Changes the settings the user has in the app, so you can enter what you set up yourself (a relay, a key, a git push): the account\'s '
            + '(for every machine), the machine you run on, keys and the relay. Only when the user asks for it or agrees. Harmless values are saved at once; '
            + 'approval levels, push preview, git pulls, sign-ins, engines, shutdown, folders, allowed folders, keys and the relay show the user a card (Apply / Not now) '
            + 'and wait for it. Names and values as get_settings shows them. Keys never as a value: name a variable of your vault or a .env or key file '
            + 'in your folder. Settings of another machine: give a bot running there the job. People and devices stay with the user; a new account: create_account; the name and picture of this account: set_account.',
            {
                registration_profile: z.object(Object.fromEntries(REGISTRATION_FIELDS.map((k) => [k, z.string().max(500).optional()])) as Record<(typeof REGISTRATION_FIELDS)[number], z.ZodOptional<z.ZodString>>)
                    .optional().describe('Fields: company, contact, email, phone, street, postcode, city, state (federal state or region), country, vat_id, website; left out stays, "" clears one'),
                speech_terms: z.array(z.string().max(40)).max(40).optional().describe('Terms for voice messages, the full list, e.g. ["OpenFolk", "Coolify"]'),
                account: z.record(z.string(), z.unknown()).optional().describe('Account settings by name, e.g. { "language": "de", "pushPreview": "title", '
                    + '"botApproval": "risky", "explain": true }'),
                machine: z.record(z.string(), z.unknown()).optional().describe('Settings of the machine you run on by name, e.g. { "gitPushUser": "bot", '
                    + '"gitPushHost": "git.example.com", "claudeAuth": "both", "voiceModel": "small" }'),
                secrets: z.record(z.string(), z.object({
                    vault: z.string().max(64).optional().describe('Name of a variable of your vault'),
                    from_env: z.object({ file: z.string().max(500), key: z.string().max(100) }).optional().describe('A key of a .env file in your folder'),
                    from_file: z.string().max(500).optional().describe('The whole content of a file in your folder'),
                    remove: z.boolean().optional().describe('true: delete the stored key'),
                })).optional().describe('Keys by name: anthropic, git_push, codex, cursor, copilot, antigravity, langdock, endpoint (this machine), gemini, openai, '
                    + 'elevenlabs, inworld (account; pictures and voices). Exactly one source each'),
                relay: z.object({
                    action: z.enum(['claim', 'leave', 'order', 'cancel_order']).describe('claim: move this machine to a relay of its own on a server with '
                        + 'the setup code from its log; leave: back to the relay inside the backend; order: book a relay (the user pays in the checkout); '
                        + 'cancel_order: drop an unpaid booking'),
                    address: z.string().max(500).optional().describe('With claim: e.g. https://relay.example.com'),
                    code: z.string().max(200).optional().describe('With claim: the setup code'),
                }).optional(),
                allowed_folders: z.object({ add: z.array(z.string().max(1000)).max(20).optional(), remove: z.array(z.string().max(1000)).max(20).optional() }).optional()
                    .describe('The folders bots may work in on this machine (ALLOWED_ROOTS in its .env): absolute paths of existing folders to add or take off; in force at once, no restart'),
            },
            async (args) => host.setSettings(s, args),
        ),
        tool(
            'get_usage',
            'Your token usage as the engines reported it (never estimated): a month’s turns, input (new, from the cache, '
            + 'into the cache), output and cost, by what started the turns, per routine and chat, your costliest turns, '
            + 'your base load and the Claude subscription’s windows. Figures and names only, no chat content; this '
            + 'machine’s turns. With all: every bot of the machine, only when your user is an admin. With week: what '
            + 'stood out in the last 7 days against the 4 weeks before. Use it to suggest savings: a smaller model, an empty '
            + 'session for a routine, browser tools off, thrifty mode, a check before a routine, compacting a chat.',
            {
                month: z.string().regex(/^\d{4}-\d{2}$/).optional().describe('YYYY-MM; default the current month'),
                all: z.boolean().optional().describe('true: every bot of this machine (admins only)'),
                week: z.boolean().optional().describe('true: add what stood out in the last 7 days'),
            },
            async (args) => host.usage(s, args),
        ),
        tool(
            'list_routines',
            'Lists your own routines (jobs the app gives you on a schedule or when their webhook is called): name, schedule, '
            + 'webhook address and signing key, active or paused, next run, the last runs and the instruction.',
            {},
            async () => toolText(routinesText(s.bot.id)),
        ),
        tool(
            'set_routine',
            'Creates or changes one of your own routines. Only when the user asks for it or agrees. The routine is found by '
            + 'its name (see list_routines); a field left out stays as it is, a new routine needs a prompt and cron, webhook or trigger. '
            + 'With webhook it gets an address that starts it when called from outside (GitHub, Forgejo, a script: POST); '
            + 'the answer names the address and the signing key for the "Secret" of a GitHub or Forgejo webhook. The chat '
            + 'shows the change, the user sees the routine on your page and can change it there. A new routine runs in an empty '
            + 'session of its own without your chat history, so its prompt must name everything the run needs.',
            {
                name: z.string().min(1).max(60).describe('Name of the routine to change, or of the new one'),
                new_name: z.string().max(60).optional().describe('A new name for it'),
                cron: z.string().max(100).optional()
                    .describe('When it runs: cron with 5 fields (minute hour day month weekday), local time of the machine, e.g. "0 8 * * 1-5" weekdays at 8:00, "0 */2 * * *" every 2 hours; "" = no schedule, only with webhook'),
                prompt: z.string().max(20000).optional().describe('The instruction you get at every run, fully phrased'),
                enabled: z.boolean().optional().describe('false pauses it, true resumes it'),
                model: z.string().max(80).optional()
                    .describe('A model for this routine only, of your own engine (e.g. "sonnet" or "haiku" when you run on Claude), where a smaller one does the job; "" = your own model again'),
                webhook: z.boolean().optional().describe('true: a call to its webhook address starts it too; false: no webhook'),
                webhook_content: z.boolean().optional()
                    .describe('true: you get what the call sent (e.g. the GitHub event), which the relay then sees; false: only that it came, you fetch details yourself'),
                trigger: z.enum(['', 'claude-limit', 'claude-reset', 'codex-limit', 'codex-reset']).optional()
                    .describe('Also start it when the Claude or Codex subscription of this machine reaches its limit (…-limit) or when that limit is reset again (…-reset), e.g. to go on with work the limit stopped; a routine on the engine at its limit cannot run then. "" removes it'),
                check: z.string().max(1000).optional()
                    .describe('A command run in your folder before each run, without a model (no tokens): exit 0 = the run happens and the output of the command is added to your instruction, exit 1 = nothing to do, the run is skipped, else an error. For routines that mostly find nothing (a version check, new mails). The user approves the command on a card before it is saved, whatever your approval level; "" removes it'),
                notify_skipped: z.boolean().optional()
                    .describe('true: when the check finds nothing to do (exit 1), a short note goes into your chat, "<routine>: <what the check printed>", without a model (no tokens) and without a push; let the check print one line for it. false (the default): such runs stay silent'),
                command_only: z.boolean().optional()
                    .describe('true: only the command of `check` runs, no model at all (backups, syncs, reports a script makes): exit 0 = done; when it fails (any other exit code), you get a run with the prompt and what the command printed, to find out why; without a prompt the run only fails. With notify_skipped a successful run leaves a note in your chat'),
                catch_up: z.boolean().optional()
                    .describe('true: a run missed because the machine was off or asleep runs once when it is back, the same day. For reports and checks that are still useful later; never for a routine tied to its hour (shutting the machine down, a reminder). false (the default): the run is only listed as missed'),
                retry: z.boolean().optional()
                    .describe('true: a failed run is tried once more after 5 minutes, told what went wrong. Only where doing part of the work twice does no harm. false (the default)'),
                own_chat: z.boolean().optional()
                    .describe('true: the runs report in a chat of the routine\'s own, where the user can reply to the last one; false (the default): in your main chat'),
                chat: z.string().max(200).optional()
                    .describe('Instead of own_chat: the id of an existing conversation of yours (list_conversations) the runs report in. Each run still works in an empty session; that conversation keeps its own and gets the last report with the user\'s next message. own_chat alone sets it back'),
                keep_model: z.boolean().optional()
                    .describe('Only with a model of its own: true: the chat a run leaves behind (after a question to the user, or with own_chat) stays on the routine\'s model; false (the default): it goes on with your own model after the run'),
                result_url: z.string().max(2000).optional()
                    .describe('An https address every finished run is posted to as JSON (routine, status ok/error/skipped, start, end, text = your answer or the command\'s output), signed with the webhook\'s key if it has one; for n8n or a script that uses the routine as a step. A webhook call may name its own address of the same origin with ?callback=…. "" removes it'),
            },
            async (args) => host.setRoutine(s, args),
        ),
        tool(
            'create_bot',
            'Creates a new bot for the user on this machine, like "New bot" in the app: a name, '
            + 'optionally a working folder, field of work, role, working instructions and approval level. Only when the user asks for it. '
            + 'The new bot starts its setup in its own chat (asks the user a few questions there); never write bots.json '
            + 'or other files of the backend yourself to make a bot. Working for a mission, the bot joins its team instead, '
            + 'as with mission_add_member.',
            {
                name: z.string().min(1).max(60).describe('The bot\'s name, e.g. "Hugo"'),
                folder: z.string().max(1000).optional().describe('Its working folder on this machine (absolute path, must exist, inside the allowed folders). '
                    + 'Leave it out for a bot without a project of its own (coordination, conversation): it gets a new folder with its name in the folder for bots'),
                area: z.string().max(60).optional().describe('Field of work shown with the name, e.g. "Hub"'),
                role: z.string().max(200).optional().describe('Short role for the list'),
                tone: z.string().max(TONE_MAX).optional().describe('Working instructions and tone, part of its system prompt'),
                approval: z.enum(['risky', 'write', 'read']).optional().describe('What it asks before: risky, write (every change) or read (only reads); default: the level the user set for new bots'),
                folder_of_list: z.string().max(40).optional().describe('Section of the chat list to put it into (created if missing); not its working folder'),
            },
            async (args) => host.createBot(s, args),
        ),
        tool(
            'create_account',
            'Creates a further OpenFolk account on the user\'s relay (a person, or an area kept apart: its own bots, chats and knowledge). Only when the user asks '
            + 'for it. Shows a card and waits; the user\'s device creates it when they apply it. Never an admin. Afterwards the user signs a device in with the invitation '
            + 'from its row under Setup, Accounts.',
            {
                name: z.string().min(1).max(60).describe('The account\'s name, e.g. "Workshop"'),
                admins_only: z.boolean().optional().describe('true: it reaches only the admins in person chats, not the other accounts (e.g. a customer)'),
                machines: z.array(z.string().max(32)).max(50).optional().describe('Machines its bots run on; missing = all, new ones too'),
            },
            async (args) => host.createAccount(s, args),
        ),
        tool(
            'set_account',
            'Changes the name or the profile picture of the OpenFolk account you work in: how other people see the user in their chats, on this relay and on others. '
            + 'Not your own (set_profile, set_avatar), never another account\'s, and not the user name, which is part of the address. Only when the user asks for it '
            + 'or approved a card asking for it. Shows the user a card with the new name and picture (Apply / Not now) and waits; their device changes it when they apply it.',
            {
                name: z.string().max(60).optional().describe('The new name, e.g. "Rudolf Meyer"; missing = stays'),
                picture: z.string().max(4000).optional().describe('Path of the image, relative to your folder or absolute: PNG, JPEG or WebP, at most '
                    + `${Math.floor(ACCOUNT_PICTURE_MAX / 1000)} KB, square, best 256 × 256 pixels; "" removes the picture; missing = stays`),
            },
            async (args) => {
                let avatar: string | undefined;
                if (args.picture !== undefined) {
                    avatar = '';
                    if (args.picture.trim()) {
                        try {
                            const a = botFile(s.bot.folder, args.picture.trim());
                            if (a.size > ACCOUNT_PICTURE_MAX) return toolText(`The image has ${Math.round(a.size / 1000)} KB, at most ${Math.floor(ACCOUNT_PICTURE_MAX / 1000)} KB fit. Shrink it to 256 × 256 pixels first.`, true);
                            const data = fs.readFileSync(a.path);
                            avatar = `data:${imageType(data)};base64,${data.toString('base64')}`;
                            if (!isAccountAvatar(avatar)) return toolText('That is no PNG, JPEG or WebP image; convert it first.', true);
                        } catch (e) {
                            return toolText((e as Error).message, true);
                        }
                    }
                }
                return host.setAccount(s, { name: args.name, avatar });
            },
        ),
        tool(
            'list_folders',
            'Lists the sections of the user\'s chat list ("Bereiche" in German) with their lead and the bots and groups in each, and those in none. '
            + 'A section can be part of another: "Holding › HR". The org chart is drawn from them.',
            {},
            async () => host.listFolders(),
        ),
        tool(
            'set_folder',
            'Sorts bots, groups and people of the user\'s chat list into a section of the list ("Bereich" in German, not a '
            + 'folder on the disk), which is created if it does not exist yet; an empty name takes them out of theirs. With `parent` the section goes into another one, for an org chart of several levels. Only when the user asks for it. The chat shows the change, the '
            + 'user can move them again with a long press in the list.',
            {
                folder: z.string().max(400).describe('Name of the section, e.g. "Agents", up to 40 characters; one of several with the same name as list_folders shows it, "Holding › HR"; "" takes the chats out of their section'),
                chats: z.array(z.string().max(200)).max(100)
                    .describe('Bots, groups and people by id or name (see list_bots); a group as its name or g:<id>, a person as their name or p:<account>. Empty only with `parent`: the section itself moves'),
                parent: z.string().max(400).optional()
                    .describe('The section this one is part of, which must exist; "" puts it on the top level; missing leaves it where it is'),
            },
            async (args) => host.setFolder(s, args.folder, args.chats, args.parent),
        ),
        tool(
            'make_avatar',
            'Makes your profile picture and sets it: a portrait photo by the image model when its key is in the shared settings '
            + '(about 6 cents, up to two minutes); without that key it fails and the user adds one under Setup › AI services. '
            + 'Only when the user asks for it or agrees. Your name '
            + 'and role shape the person; say what else the picture should show. The user can put another one in your settings.',
            { wish: z.string().max(600).optional().describe('What the picture should show beyond name and role, e.g. "curly red hair, hoodie, workshop"') },
            async (args) => host.makeAvatar(s, args.wish ?? ''),
        ),
        // Only for a bot with a contact: without one there is nobody to hand over to
        ...(s.bot.contact ? [tool(
            'hand_over',
            'Hands this conversation over to a person (your contact): they get your summary and a notification, the user gets a link '
            + 'to continue with them. Use it when the user asks for a person or you cannot help further. Does not wait for the person; '
            + 'tell the user in your answer that they will reply in their chat.',
            {
                summary: z.string().describe('What the user wants, what you found out or tried, and what is open; written for the person taking over'),
            },
            async (args) => host.handOver(s, args.summary),
        )] : []),
        // Only where the account has someone else to write to
        ...(host.peopleToWrite?.().length ? [tool(
            'message_person',
            'Sends a message from you to another person of this OpenFolk account (not a bot), e.g. a project status for a colleague who '
            + 'works with the same bots. Only when the user asks for it. Without person: lists who you can write to. The message goes into '
            + 'the user\'s chat with that person, marked as yours; the user approves its full text on a card first, whatever your approval '
            + 'level. Their answer goes to the user, not to you.',
            {
                person: z.string().max(200).optional().describe('Name or id of the person, see the list without it'),
                text: z.string().max(8000).optional().describe('The message, fully phrased for that person'),
            },
            async (args) => {
                if (!args.person?.trim()) {
                    const list = (host.peopleToWrite?.() ?? []).map((p) => `- ${p.name} (${p.id})`).join('\n');
                    return toolText(`People you can write to:\n${list}`);
                }
                return host.messagePerson(s, args.person, args.text ?? '');
            },
        ), tool(
            'ask_person',
            'Sends another person (not a bot, see message_person for who) a card with 2 to 6 options in the user\'s chat with them: they choose one or decline. '
            + 'An option can carry an instruction for one of that person\'s own bots; it runs there only if they choose the option and pick the bot. Only when the user '
            + 'asks for it. The user approves the whole card first. Does not wait: the decision, and the result if the person releases it, come into this conversation '
            + 'by themselves as new messages. That bot knows nothing of this conversation: write each instruction so that it stands on its own, and nothing in it the '
            + 'other person should not read. Not for questions to your own user.',
            {
                person: z.string().max(200).describe('Name or id of the person, see message_person without a person'),
                title: z.string().describe(`The question, one line, up to ${PERSON_ASK_LIMITS.title} characters`),
                text: z.string().optional().describe('What it is about, for that person (Markdown)'),
                info: z.string().optional().describe('Background and what each option leads to, folded away, for that person (Markdown)'),
                options: z.array(z.object({
                    label: z.string().describe('The choice, a few words'),
                    hint: z.string().optional().describe('What it means, one sentence'),
                    instruction: z.string().optional().describe('The full instruction for that person\'s bot if they choose this'),
                    bot: z.string().optional().describe('Which of their bots you suggest for it, by name or field; they choose'),
                })).describe('2 to 6 options; "decline" is always there and needs none'),
            },
            async (args) => host.askPerson(s, args.person, { title: args.title, text: args.text, info: args.info, options: args.options }),
        )] : []),
        // Only for bots in a mission's team (their sessions reload when they join one)
        ...(host.inMission?.(s.bot.id) ? missionTools(s, host) : []),
        // Hosting targets: every bot sees what it may use; only the cloud agent registers a new one (after a Coolify setup)
        ...(host.hostingExists?.() ? [tool(
            'hosting_targets',
            'Lists the hosting targets you may use (Setup > Hosting): kind, provider, domain, limits, last check, running cost of the orders through OpenFolk, and the '
            + 'environment variable that holds the gate\'s address for it. Call the provider\'s API at that address without any token; the gate puts it in, asks the user '
            + 'before anything costs or is deleted, and refuses what the target\'s limits forbid. The hosting skills (.claude/skills/hetzner-server-coolify, '
            + 'coolify-app-from-git, dns-record, health-check) use these addresses.',
            {},
            async () => host.hostingTargets(s),
        )] : []),
        ...(host.hostingExists?.() && s.bot.cloudAgent ? [tool(
            'hosting_target_add',
            'Registers a hosting target you just set up (a Coolify on a new server, say) so it gets a gate address: the token comes from a file in your folder that '
            + 'your script wrote (never from the chat) and goes into the vault; the file is deleted. You reach the target from your next turn on.',
            {
                label: z.string().min(1).max(60).describe('A name, e.g. "Coolify on srv-1"'),
                provider: z.enum(['coolify', 'forgejo', 'other', 'hetzner-dns', 'cloudflare', 'github']),
                api_url: z.string().max(500).optional().describe('The API address, e.g. https://coolify.203-0-113-9.sslip.io/api/v1 (needed for coolify, forgejo, other)'),
                token_from_file: z.string().max(500).describe('Path of the file with the token, relative to your folder'),
                parent: z.string().max(40).optional().describe('Id of the target it runs on (the Hetzner target of the server)'),
                domain: z.string().max(253).optional(),
            },
            async (args) => host.hostingTargetAdd(s, args),
        )] : []),
        // Only while the account has no cloud agent: the setup of a new bot asks for one
        ...(host.cloudAgentMissing?.() ? [tool(
            'set_cloud_agent',
            'Makes a bot the account\'s cloud agent: the one bot that deploys apps and manages cloud servers, web hosting and domains for the user and the other '
            + 'bots. It gets the hosting skills into its folder. Only when the user agreed, and only while the account has none yet (later the user changes it '
            + 'under Setup > Hosting). Name an existing bot, yourself included, or set create for a new bot "Cloud-Agent" with a folder of its own.',
            {
                bot: z.string().max(60).optional().describe('Id or name of the existing bot, see list_bots'),
                create: z.boolean().optional().describe('true: a new bot for the role instead of an existing one'),
            },
            async (args) => host.setCloudAgent(s, args),
        )] : []),
        // Explain mode only: off, the tool and its description cost nothing
        ...(explainMode() ? [tool(
            'explain',
            'Explain mode: your note for the user, a beginner, shown apart from the chat (a column beside it, a page on the phone). Before a change: what '
            + 'you are about to do and why. After it: what is different now and how they can check it themselves. Markdown for a beginner: a bold first line '
            + 'naming the point in everyday words, then two to four short list items, each starting with a bold word (What, Why, Now, Check it); a technical '
            + 'term bold the first time with a short explanation in brackets; no code, no file paths. Do not repeat the note in your answer.',
            {
                text: z.string().min(1).max(2000).describe('The note in Markdown: a bold first line, then two to four short list items'),
                when: z.enum(['before', 'after']).describe('before the change or after it'),
            },
            async (args) => host.explain(s, args),
        )] : []),
        tool(
            'ask_user',
            'The question card: everything you need from the user, a decision, a wording to release or something only they can do (enter a token, click in a web page). It shows in this chat and '
            + 'on their list, with a push. Two ways. wait=true: for a decision you need now; give items with options (at most 4 where you can), the call returns the answers. If the user puts it '
            + 'off or asks back, the result says so; then the answer comes later as a new message. Without wait: it stays on their list, you go on, and the answer comes as a new message here; '
            + 'with blocks=true the job waits for it: end your answer now and say what you wait for. Fill in info for every decision: the background and what each option leads to, in plain words, '
            + 'for whoever is unsure; it is folded away. Mark your advice with recommended. The point is written as a task marked "@you"/"@du" into the tasks.md of '
            + 'your folder (the app does it; do not write it yourself, do not tick it). An item is a wording the user releases, '
            + 'changes or drops (text), or a choice (options). The answer then lists every item with its decision and, for what was released, the exact text to use. '
            + 'Only "approved" and "changed" release a text; "unanswered" never does, even when the whole card is ticked off.',
            {
                title: z.string().min(1).max(160).describe('What to do, short, e.g. "Load the hub extension in Chrome"'),
                steps: z.string().max(4000).describe('The steps, as a short Markdown list'),
                info: z.string().max(TODO_ITEM_LIMITS.info).optional().describe('Background for whoever is unsure, folded away, Markdown'),
                link: z.string().max(500).optional().describe('A page that helps, http or https'),
                wait: z.boolean().optional().describe('Wait for the answer; needs items with options'),
                blocks: z.boolean().optional().describe('This job cannot go on without it'),
                items: z.array(z.object({
                    id: z.string().max(TODO_ITEM_LIMITS.id).optional().describe('Your own id for it, unique on the card (letters, digits, _ . : -); default its number'),
                    title: z.string().min(1).max(TODO_ITEM_LIMITS.title).describe('What it is, in one line'),
                    context: z.string().max(TODO_ITEM_LIMITS.context).optional().describe('What it is about and what you recommend, Markdown'),
                    info: z.string().max(TODO_ITEM_LIMITS.info).optional().describe('Background and what each option leads to, folded away, Markdown'),
                    text: z.string().max(TODO_ITEM_LIMITS.text).optional().describe('The exact wording to release, plain text; either this or options'),
                    options: z.array(z.object({ label: z.string().min(1).max(TODO_ITEM_LIMITS.option), hint: z.string().max(TODO_ITEM_LIMITS.hint).optional() }))
                        .max(TODO_ITEM_LIMITS.options).optional().describe('The choices, lettered A, B, C … in this order; no letters in the labels'),
                    recommended: z.string().max(1).optional().describe('The letter of the option you recommend'),
                    multi: z.boolean().optional().describe('Several options may be chosen; with wait only'),
                })).max(TODO_ITEM_LIMITS.items).optional()
                    .describe(`Things to decide one by one, at most ${TODO_ITEM_LIMITS.items} and ${TODO_ITEM_LIMITS.total} characters together; steps then only introduces them`),
                replaces: z.string().max(40).optional().describe('Id of an open card of yours (todo-…) that this one takes the place of. What the user already decided stays for items with the same id and exactly the same content; a changed one is undecided again'),
            },
            async (args, extra) => host.askUser(s, args, (extra as { signal?: AbortSignal } | undefined)?.signal),
        ),
        tool(
            'ask_user_withdraw',
            'Takes back an open card you made with ask_user, or only some of its items, once they are settled (the user answered someone themselves, the occasion is gone): '
            + 'they can no longer be released. The decisions on the other items stay. For a changed or new wording make a new card with ask_user and replaces. Refused when '
            + 'the user has answered the card already: then the answer counts.',
            {
                card: z.string().min(1).max(40).describe('Id of the card, todo-…'),
                items: z.array(z.string().max(TODO_ITEM_LIMITS.id)).max(TODO_ITEM_LIMITS.items).optional().describe('Ids of the items to take back; without it the whole card'),
                reason: z.string().max(300).optional().describe('Why, for the line in the chat'),
            },
            async (args) => host.withdrawAsk(s, args),
        ),
        ...(routineRun ? [tool(
            'nothing_new',
            'Only in the run of a routine: there is nothing the user needs to know (nothing found, nothing changed, nothing done). The run then ends with one small line '
            + 'in the chat and without a notification, and whatever you write as your answer is not shown. Not when something failed, needs the user or was changed by you, '
            + 'and not when the routine\'s instruction asks for a report every time.',
            { note: z.string().max(200).optional().describe('One short line on what you looked at, e.g. "12 mails, all newsletters"') },
            async (args) => host.nothingNew(s, args.note?.trim() ?? ''),
        )] : []),
        tool(
            'send_result',
            'Shows the result of a finished job as a card in the chat, instead of only text: one line of result, links (a test system, a pull request), a '
            + 'screenshot, and the checks you ran with command and output (e.g. "Home page" curl ... -> 200, "Tests" npm test -> 21/21). Checks are matched with '
            + 'the commands you really ran in this job; their real output becomes the evidence. Use it once at the end of a job that you verified, not for '
            + 'ordinary answers. Write your answer as usual; it stays available under the card. ' + screenshotHint(),
            {
                title: z.string().min(1).max(200).describe('The result in one line, e.g. "Booking form live on the test system"'),
                links: z.array(z.object({ label: z.string().max(80).optional(), url: z.string().max(500) })).max(5).optional(),
                screenshot: z.string().max(500).optional().describe('Path of an image in your folder (png, jpg) to show on the card'),
                checks: z.array(z.object({
                    name: z.string().max(120), command: z.string().max(500).optional().describe('The command exactly as you ran it'),
                    output: z.string().max(2000).optional().describe('The relevant line of its output'), ok: z.boolean(),
                })).max(20).optional(),
            },
            async (args) => {
                if (args.screenshot) {
                    try {
                        const a = botFile(s.bot.folder, args.screenshot, s.currentTurn?.chatId ?? s.bot.id);
                        if (!a.type.startsWith('image/')) return toolText(`${a.name} is no image.`, true);
                        s.addAttachment(a);
                    } catch (e) {
                        return toolText((e as Error).message, true);
                    }
                }
                return host.setResult(s, args);
            },
        ),
        tool(
            'vault_add',
            'Puts a credential into the vault of the account (Setup > Vault): an API token, a password of a service. It is yours from your next turn on as the '
            + 'environment variable of that name; the user decides in the app which other bots may use it. Take the value from a .env file or a file in your folder '
            + '(from_env, from_file) instead of reading it yourself: then it never appears in the chat. Give value only if you have it anyway. When you need a credential '
            + 'only the user has, call this without from_env, from_file and value: the entry is prepared with its name, title, label and website, and the user only types '
            + 'the value into the vault (never ask for a value in the chat, never put a placeholder in). A value that is an otpauth:// address (the QR code of a 2FA setup) '
            + 'becomes the login\'s one-time password: vault_login then types its codes, you never get it as a variable. Values of one login '
            + '(user name and password of a service) get the same title, the website and a label each, so they make one entry. You replace only '
            + 'entries you added yourself. Names of the engines (ANTHROPIC_, OPENAI_, GH_TOKEN ...) are refused. With place "folder" the value goes '
            + 'into the .env of your folder instead, which is that folder\'s vault: for what the project\'s own scripts read from there.',
            {
                name: z.string().min(2).max(64).describe('Name of the environment variable, e.g. ALLINKL_KAS_PASSWORD'),
                note: z.string().max(200).optional().describe('What it is for and where it came from, without the value'),
                title: z.string().max(80).optional().describe('The login it belongs to, e.g. "All-Inkl KAS"; values with the same title make one entry, as in a password manager'),
                url: z.string().max(500).optional().describe('The website of that login, e.g. https://kas.all-inkl.com (its logo shows in the app)'),
                label: z.string().max(40).optional().describe('What the value is within the login, e.g. "Benutzername", "Passwort", "API-Token"'),
                secret: z.boolean().optional().describe('false for a user name, host or account number: readable in the app, not blacked out; default true'),
                place: z.enum(['account', 'folder']).optional().describe('"folder": into the .env of your folder (the folder\'s vault); default "account"'),
                from_env: z.object({ file: z.string().max(500).describe('Path of the .env file, relative to your folder or absolute inside it'), key: z.string().max(100) }).optional()
                    .describe('Read the value from this key of a .env file in your folder'),
                from_file: z.string().max(500).optional().describe('Read the value as the whole content of this file in your folder (a key file, say)'),
                value: z.string().min(6).max(4000).optional().describe('The value itself, only when you have it anyway'),
            },
            async (args) => host.vaultAdd(s, args),
        ),
        tool(
            'webhook_to_vault',
            'Puts the webhook address and signing key of one of your own routines into a vault entry, for you and the bots you name. The app copies '
            + 'the values itself, you never see them. The user approves it with one tap on a card that names the entry, the variables and the bots, '
            + 'whatever your approval level; this waits for the answer (30 minutes at most). An entry of that title you may use is filled, otherwise a new one is made.',
            {
                routine: z.string().min(1).max(60).describe('Name of your routine (see list_routines)'),
                entry: z.string().min(1).max(80).describe('Title of the vault entry'),
                url_name: z.string().min(2).max(64).describe('Environment variable for the address, e.g. TRIP_WEBHOOK_URL'),
                key_name: z.string().min(2).max(64).optional().describe('Environment variable for the signing key; leave out when the webhook passes no content'),
                bots: z.array(z.string().max(100)).max(50).optional().describe('Ids or names of the other bots that may use the whole entry; you always may, everyone not named may not'),
                replace: z.boolean().optional().describe('true: overwrite other values these variables hold; only when the user wants it'),
            },
            async (args) => host.hookToVault(s, args),
        ),
        tool(
            'vault_login',
            'Signs you in on a web page with a vault entry, without you ever seeing the password: the user name and password of the entry are typed into '
            + 'the sign-in form of the open page whose address belongs to the entry\'s website (same scheme, host and port; https). Open the sign-in page first, '
            + 'then call this, then submit the form with your browser tool. browser "own" is your browser in the app, "user" the user\'s own Chrome (only if '
            + 'you have the user-chrome tools). When the page then asks for a one-time code (2FA), call it again: the current code of the entry\'s one-time password or password manager '
            + 'item is typed in, so do not ask the user for it. Use only entries you have; answer the user what happened, never the values.',
            {
                entry: z.string().min(1).max(80).describe('The entry: one of its variable names (e.g. SHOP_PASSWORD) or its title'),
                browser: z.enum(['own', 'user']).optional().describe('Where the page is open; default "own"'),
                page: z.string().max(4000).optional().describe('The address of the sign-in page, when several tabs of that website are open'),
            },
            async (args) => host.vaultLogin(s, args),
        ),
        // Every bot can obtain a credential for a mission; without any mission the tools would only confuse
        ...(host.missionsExist?.() ? [listMissionsTool(s, host), vaultStoreTool(s, host)] : []),
    ];
}

/** A profile picture travels in bots.json to every machine and device: kept small. */
export const AVATAR_MAX = 300_000;

/** The bytes of a picture whose data URL still fits an account (ACCOUNT_AVATAR_MAX counts characters). */
const ACCOUNT_PICTURE_MAX = Math.floor((ACCOUNT_AVATAR_MAX - 'data:image/jpeg;base64,'.length) / 4) * 3;

/** The image type by the file's first bytes, not its name; null for anything else (SVG included: it can carry script). */
export function imageType(data: Buffer): string | null {
    if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
    if (data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
    if (/^GIF8[79]a$/.test(data.subarray(0, 6).toString('latin1'))) return 'image/gif';
    return null;
}

/** list_routines: the bot's own routines with what set_routine changes and how the last runs went. */
/** The sections of the chat list with their bots and groups, then those in none (list_folders). */
export function foldersText(): string {
    const folders = sortCategories(loadCategories());
    const ids = new Set(folders.map((f) => f.id));
    const forPeople = peopleCategory(folders)?.id;
    const chats = [
        ...loadBots().map((b) => ({ name: `${b.name} (${b.id})`, category: b.category })),
        ...loadGroups().map((g) => ({ name: `${g.name} (group g:${g.id})`, category: g.category })),
        ...loadPersonChats().filter((c) => !c.cleared || c.category).map((c) => ({ name: `${personName(c.id)} (person p:${c.id})`, category: c.category && ids.has(c.category) ? c.category : forPeople })),
    ];
    const leads = new Map(loadBots().map((b) => [b.id, b.name]));
    const lines = folders.map((f) => `- ${categoryPath(f, folders)}${f.lead && leads.has(f.lead) ? ` (lead: ${leads.get(f.lead)})` : ''}: ${chats.filter((c) => c.category === f.id).map((c) => c.name).join(', ') || 'empty'}`);
    const loose = chats.filter((c) => !c.category || !ids.has(c.category)).map((c) => c.name);
    return `${lines.join('\n') || 'No sections yet.'}\nIn no section: ${loose.join(', ') || 'none'}`;
}

/** A routine's webhook for the bot: address, key, what the calls bring. */
export function hookText(hook: RoutineHook): string {
    return `webhook: POST ${hookUrl(appUrl(), hook.token)} · signing key: ${hook.secret} · ${hook.payload ? 'you get the content of the calls' : 'you get only that it was called'}${hook.signed ? ' · only signed calls' : ''}`;
}

function routinesText(botId: string): string {
    const list = routinesWithNextRun().filter((r) => r.botId === botId);
    if (!list.length) return 'You have no routines yet. set_routine creates one.';
    return list.map((r) => {
        const runs = (r.runs ?? []).slice(0, 3).map((x) => `${x.start.slice(0, 16)} ${x.status}${x.missed ? ` (${x.missed} in a row)` : ''}${x.dueAt ? ` (made up for ${x.dueAt.slice(0, 16)})` : ''}${x.retry ? ' (second try)' : ''}${x.usage?.costUsd ? ` US$ ${x.usage.costUsd.toFixed(2)}` : ''}${x.error ? ` (${x.error})` : ''}`);
        return [
            `# ${r.name}`,
            `cron: ${r.cron || (r.trigger ? 'none' : 'none, only the webhook')}${r.cron ? ' (local time of the machine)' : ''}${r.trigger ? ` · trigger: ${r.trigger.engine}-${r.trigger.event}` : ''}${isDeclined(r) ? ' · declined by the user, does not run' : r.pending ? ' · waits for the approval of the user (card in your chat)' : ''} · ${r.enabled ? 'active' : 'paused'}${r.wake ? ' · wakes the machine' : ''}${r.catchUp ? ' · catches up missed runs' : ''}${r.retry ? ' · tries again after an error' : ''}${r.ownChat ? (r.chat ? ` · reports in your chat ${r.chat}` : ' · reports in a chat of its own') : ''}${r.check && r.checkVault ? ` · its check gets only these credentials: ${r.checkVault.join(', ') || 'none'}` : ''} · model: ${r.model ?? 'yours'}${r.model && r.keepModel ? ' (its chat stays on it after the run)' : ''}`,
            r.hook ? hookText(r.hook) : '',
            r.nextRun ? `next run: ${r.nextRun}` : '',
            runs.length ? `last runs: ${runs.join('; ')}` : '',
            `prompt: ${r.prompt}`,
        ].filter(Boolean).join('\n');
    }).join('\n\n');
}

/** Scope for a knowledge tool; a string = error message. */
function knowledgeLocation(s: BotSession, scope: KnowledgeScope | undefined): KnowledgeLocation | string {
    switch (scope ?? 'bot') {
        case 'folder': return { scope: 'folder', key: folderKey(s.bot.folder) };
        case 'all': return { scope: 'all', key: '' };
        case 'group': {
            const chatId = s.currentTurn?.chatId ?? '';
            if (!chatId.startsWith('g:')) return 'scope "group" only works while you answer in a group chat.';
            const location: KnowledgeLocation = { scope: 'group', key: chatId.slice(2) };
            return sees(s.bot, location) ? location : 'You are not a member of this group.';
        }
        default: return { scope: 'bot', key: s.bot.id };
    }
}
