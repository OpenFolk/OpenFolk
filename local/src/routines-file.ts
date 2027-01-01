// The routines of a folder's bots as a Markdown file in that folder, routines.md (wish of the user, 2026-12-10): one
// file per folder, each routine a section `## Name <!-- id: … -->` with its fields as `- Field: value` and then its
// instruction. routines.json stays the store the scheduler, webhooks, sync and app read; this mirrors the definitions
// both ways. In the file only the definition: the runs, the webhook's token and key and the model hint stay in
// routines.json, so the file changes only when a routine does and no secret lands in a repo.
//
// syncRoutineFiles looks at every folder of a bot on this machine: a file changed since the last look (its hash in
// routines-files.json, kept per machine) is read in (routines changed, new ones added, missing ones deleted); otherwise
// the file is written anew when the store's routines differ from what it last held. A deleted file is written again,
// so deleting it deletes nothing. What came from the file as a new routine or with a new check waits for the user's
// approval in the app (Routine.pending): the bot can write its folder freely, the approval card of set_routine must
// not be bypassed that way.

import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import { parseCron } from './cron.ts';
import { loadBots, takesRoutine, validModel } from './bots.ts';
import { makeHook } from './hooks.ts';
import { resultAddress } from './routine-result.ts';
import { language, t } from './i18n.ts';
import { loadRoutines, onRoutinesSaved, saveRoutines } from './routines.ts';
import { readJson, setTombstone, writeJson } from './store.ts';
import { LIMIT_ENGINES, engineOf, type Bot, type Language, type LimitEngine, type Routine, type RoutineTrigger } from '../../shared/protocol.ts';

export const ROUTINES_FILE = 'routines.md';
/** What each folder's file held at the last look; this machine's alone (not in the sync). */
const STATE_FILE = 'routines-files.json';
const MAX_BYTES = 1024 * 1024;

type Field = 'bot' | 'cron' | 'trigger' | 'model' | 'session' | 'enabled' | 'wake' | 'webhook' | 'check' | 'vault' | 'command' | 'notify' | 'result' | 'catchup' | 'retry' | 'ownchat' | 'keepmodel';

/** The field names as written, per language; reading takes those of both and a few more. */
const LABELS: Record<Language, Record<Field, string>> = {
    de: { bot: 'Bot', cron: 'Zeitplan', trigger: 'Auslöser', model: 'Modell', session: 'Sitzung', enabled: 'Aktiv', wake: 'Wecken', webhook: 'Webhook', check: 'Vorprüfung', vault: 'Vorprüfung-Tresor', command: 'Nur Befehl', notify: 'Leermeldung', result: 'Ergebnis an', catchup: 'Nachholen', retry: 'Wiederholen', ownchat: 'Eigener Chat', keepmodel: 'Modell behalten' },
    en: { bot: 'Bot', cron: 'Schedule', trigger: 'Trigger', model: 'Model', session: 'Session', enabled: 'Active', wake: 'Wake', webhook: 'Webhook', check: 'Check', vault: 'Check vault', command: 'Command only', notify: 'Skip note', result: 'Result to', catchup: 'Catch up', retry: 'Retry', ownchat: 'Own chat', keepmodel: 'Keep model' },
};
const ALIASES: Record<string, Field> = {
    bot: 'bot', auslöser: 'trigger', ausloeser: 'trigger', trigger: 'trigger', zeitplan: 'cron', schedule: 'cron', cron: 'cron', modell: 'model', model: 'model', sitzung: 'session', session: 'session', chat: 'session', aktiv: 'enabled', active: 'enabled',
    enabled: 'enabled', wecken: 'wake', wake: 'wake', webhook: 'webhook', vorprüfung: 'check', vorpruefung: 'check', check: 'check',
    'vorprüfung-tresor': 'vault', 'vorpruefung-tresor': 'vault', 'check vault': 'vault', 'check-vault': 'vault', checkvault: 'vault',
    leermeldung: 'notify', 'skip note': 'notify', notiz: 'notify', note: 'notify', notifyskipped: 'notify',
    'nur befehl': 'command', 'command only': 'command', commandonly: 'command',
    nachholen: 'catchup', 'catch up': 'catchup', catchup: 'catchup', wiederholen: 'retry', retry: 'retry',
    'eigener chat': 'ownchat', 'own chat': 'ownchat', ownchat: 'ownchat',
    'modell behalten': 'keepmodel', 'keep model': 'keepmodel', keepmodel: 'keepmodel',
    'ergebnis an': 'result', 'result to': 'result', ergebnis: 'result', result: 'result', resulturl: 'result',
};
const WORDS: Record<Language, { yes: string; no: string; none: string; content: string; signed: string; limit: string; reset: string}> = {
    de: { yes: 'ja', no: 'nein', none: 'keiner', content: 'mit Inhalt', signed: 'signiert', limit: 'Limit erreicht', reset: 'Limit zurückgesetzt' },
    en: { yes: 'yes', no: 'no', none: 'none', content: 'with content', signed: 'signed', limit: 'limit reached', reset: 'limit reset' },
};
const ENGINE_NAMES: Record<LimitEngine, string> = { claude: 'Claude', codex: 'Codex' };

/** "Claude-Limit erreicht", "Codex limit reset" …: engine by name, reset by its word, else reached. */
function parseTrigger(v: string): RoutineTrigger | null {
    const s = v.toLowerCase();
    const engine = LIMIT_ENGINES.find((e) => s.includes(e));
    if (!engine || !/limit/.test(s)) return null;
    return { engine, event: /zurück|reset|wieder|frei/.test(s) ? 'reset' : 'limit' };
}
const YES = /^(ja|yes|true|an|on|1|aktiv|active)$/i;
const NO = /^(nein|no|false|aus|off|0|pausiert|paused|inaktiv|inactive)$/i;
const NONE = /^(|-|–|—|keiner|keine|kein|none|nein|no)$/i;
const BOT_MODEL = /^(|-|–|—|bot|wie der bot|like the bot|default|standard)$/i;

// ------------------------------------------------------------------ Writing

/** A value in backticks that no backtick inside can close. */
function code(v: string): string {
    const longest = Math.max(0, ...[...v.matchAll(/`+/g)].map((m) => m[0].length));
    const fence = '`'.repeat(longest + 1);
    const pad = v.startsWith('`') || v.endsWith('`') ? ' ' : '';
    return `${fence}${pad}${v}${pad}${fence}`;
}

const FIELD_LINE = /^[-*+]\s+([^:\n]+?)\s*:\s*(.*)$/;

/** The instruction in the file: lines a reader would take for a heading or a field get a backslash in front. */
function escapePrompt(prompt: string): string {
    const lines = prompt.replace(/\r\n/g, '\n').split('\n');
    return lines.map((l, i) => {
        if (l.startsWith('#')) return `\\${l}`;
        const f = i === 0 ? l.match(FIELD_LINE) : null;
        return f && ALIASES[f[1].trim().toLowerCase()] ? `\\${l}` : l;
    }).join('\n');
}

/** How a bot is named in the file: its name where that is unique among the folder's bots, else its id. */
function botLabel(bot: Bot, bots: Bot[]): string {
    return bots.filter((b) => b.name.trim().toLowerCase() === bot.name.trim().toLowerCase()).length === 1 ? bot.name.trim() : bot.id;
}

/** The file for the routines of `bots` (the bots of one folder), in the account's language. */
export function renderRoutinesFile(routines: Routine[], bots: Bot[], lang: Language = language()): string {
    const L = LABELS[lang];
    const W = WORDS[lang];
    const out = [`# ${t('routinesFile.title', {}, lang)}`, '', t('routinesFile.intro', {}, lang)];
    for (const r of routines) {
        const bot = bots.find((b) => b.id === r.botId);
        if (!bot) continue;
        out.push('', `## ${r.name.replace(/\s+/g, ' ').trim() || 'Routine'} <!-- id: ${r.id} -->`, '');
        out.push(`- ${L.bot}: ${botLabel(bot, bots)}`);
        out.push(`- ${L.cron}: ${r.cron.trim() ? code(r.cron.trim()) : W.none}`);
        if (r.trigger) out.push(`- ${L.trigger}: ${ENGINE_NAMES[r.trigger.engine]}${lang === 'de' ? '-' : ' '}${r.trigger.event === 'reset' ? W.reset : W.limit}`);
        if (r.model) out.push(`- ${L.model}: ${r.model}`);
        out.push(`- ${L.enabled}: ${r.enabled ? W.yes : W.no}`);
        if (r.wake) out.push(`- ${L.wake}: ${W.yes}`);
        if (r.hook) out.push(`- ${L.webhook}: ${r.hook.payload ? `${W.content}${r.hook.signed ? `, ${W.signed}` : ''}` : W.yes}`);
        if (r.check) out.push(`- ${L.check}: ${code(r.check)}`);
        if (r.check && r.checkVault) out.push(`- ${L.vault}: ${r.checkVault.join(', ') || W.none}`);
        if (r.commandOnly) out.push(`- ${L.command}: ${W.yes}`);
        if (r.notifySkipped) out.push(`- ${L.notify}: ${W.yes}`);
        if (r.catchUp) out.push(`- ${L.catchup}: ${W.yes}`);
        if (r.retry) out.push(`- ${L.retry}: ${W.yes}`);
        if (r.ownChat) out.push(`- ${L.ownchat}: ${r.chat ? code(r.chat) : W.yes}`);
        if (r.keepModel) out.push(`- ${L.keepmodel}: ${W.yes}`);
        if (r.resultUrl) out.push(`- ${L.result}: ${code(r.resultUrl)}`);
        out.push('', escapePrompt(r.prompt.trim()));
    }
    return `${out.join('\n')}\n`;
}

// ------------------------------------------------------------------ Reading

export interface FileRoutine {
    /** The id from the heading's comment, if it has one. */
    id?: string;
    name: string;
    fields: Partial<Record<Field, string>>;
    prompt: string;
    /** The heading's line in the file, 1-based, for messages. */
    line: number;
}

/** A value without the backticks around it. */
function unquote(v: string): string {
    const m = v.trim().match(/^(`+)\s?([\s\S]*?)\s?\1$/);
    return (m ? m[2] : v).trim();
}

const HEADING = /^##(?!#)\s*(.*?)\s*$/;
const ID = /<!--\s*id:\s*([A-Za-z0-9_-]{1,40})\s*-->/i;

/** The sections of a routines.md: everything before the first `## ` (title, introduction) is left out. */
export function parseRoutinesFile(text: string): FileRoutine[] {
    const lines = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
    const out: FileRoutine[] = [];
    let i = 0;
    while (i < lines.length && !HEADING.test(lines[i])) i++;
    while (i < lines.length) {
        const head = lines[i].match(HEADING)![1];
        const line = i + 1;
        const id = head.match(ID)?.[1];
        // comments out, until none is left: a comment that opens without closing takes the rest of the line with it
        let name = head;
        for (let prev = ''; prev !== name;) { prev = name; name = name.replace(/<!--[\s\S]*?(?:--!?>|$)/g, ''); }
        name = name.replace(/--!?>/g, '').replace(/\s+#+$/, '').replace(/\s+/g, ' ').trim();
        i++;
        const body: string[] = [];
        while (i < lines.length && !HEADING.test(lines[i])) body.push(lines[i++]);
        const fields: FileRoutine['fields'] = {};
        let j = 0;
        for (; j < body.length; j++) {
            if (!body[j].trim()) continue;
            const f = body[j].match(FIELD_LINE);
            const key = f ? ALIASES[f[1].trim().toLowerCase()] : undefined;
            if (!f || !key) break;
            fields[key] = f[2];
        }
        const prompt = body.slice(j).map((l, k) => (l.startsWith('\\#') || (k === 0 && /^\\[-*+]/.test(l)) ? l.slice(1) : l)).join('\n').trim();
        out.push({ ...(id ? { id } : {}), name, fields, prompt, line });
    }
    return out;
}

// ------------------------------------------------------------------ Taking the file in

const yesNo = (v: string | undefined, fallback: boolean): boolean | null => {
    if (v === undefined) return fallback;
    const s = unquote(v);
    return YES.test(s) ? true : NO.test(s) ? false : null;
};

/** The definition of a routine as the file holds it, to tell whether anything changed. */
const definition = (r: Routine) => JSON.stringify([r.botId, r.name, r.cron, r.prompt, r.enabled, !!r.wake, r.model ?? '', r.check ?? '', !!r.notifySkipped, !!r.commandOnly, !!r.catchUp, !!r.retry, !!r.ownChat, r.chat ?? '', !!r.keepModel, r.resultUrl ?? '', r.checkVault ?? null,
    r.hook ? [!!r.hook.payload, !!r.hook.signed] : null, r.trigger ? [r.trigger.event, r.trigger.engine] : null]);

/** Whether a check would get credentials it did not get before: that waits for the user like a new command. */
const widened = (before: string[] | undefined, after: string[] | undefined): boolean => !!before && (!after || after.some((x) => !before.includes(x)));

interface Taken {
    /** The routines of the folder's bots after the file, in its order. */
    routines: Routine[];
    /** Existing ones the file no longer has: deleted. */
    removed: Routine[];
    problems: string[];
    /** Sections that got an id here (none in the heading, or one already taken): the file is written back. */
    newIds: boolean;
}

/** The file's routines against the store's routines `own` of the folder's `bots`. */
export function takeRoutinesFile(text: string, own: Routine[], bots: Bot[], now = new Date()): Taken {
    const sections = parseRoutinesFile(text);
    const problems: string[] = [];
    const used = new Set<string>();
    const routines: Routine[] = [];
    let newIds = false;
    const problem = (s: FileRoutine, key: Parameters<typeof t>[0], params: Record<string, string> = {}) =>
        problems.push(t('routinesFile.problem', { line: s.line, name: s.name || '?', problem: t(key, params) }));
    for (const s of sections) {
        const label = s.fields.bot !== undefined ? unquote(s.fields.bot).toLowerCase() : undefined;
        const bot = label !== undefined
            ? bots.find((b) => b.id.toLowerCase() === label) ?? (bots.filter((b) => b.name.trim().toLowerCase() === label).length === 1 ? bots.find((b) => b.name.trim().toLowerCase() === label) : undefined)
            : bots.length === 1 ? bots[0] : undefined;
        const byId = s.id ? own.find((r) => r.id === s.id && !used.has(r.id)) : undefined;
        const existing = byId ?? own.find((r) => !used.has(r.id) && !(s.id && own.some((o) => o.id === s.id)) && r.botId === bot?.id && r.name.toLowerCase() === s.name.toLowerCase());
        // a section that cannot be taken keeps the routine it stands for as it is
        const keep = () => {
            if (existing) {
                used.add(existing.id);
                routines.push(existing);
            }
        };
        if (!bot) {
            problem(s, label === undefined ? 'routinesFile.botMissing' : 'routinesFile.botUnknown', { bot: s.fields.bot ? unquote(s.fields.bot) : '' });
            keep();
            continue;
        }
        const check = s.fields.check === undefined ? '' : unquote(s.fields.check);
        const checkOn = !NONE.test(check) ? check : '';
        // no such line = all the bot's credentials; names that do not exist (yet) stay, they give nothing
        const vaultRaw = s.fields.vault === undefined ? undefined : unquote(s.fields.vault);
        const checkVault = vaultRaw === undefined ? undefined : NONE.test(vaultRaw) ? [] : [...new Set(vaultRaw.split(/[\s,;]+/).map(unquote).filter(Boolean))];
        const command = yesNo(s.fields.command, false);
        // a routine that only runs its command needs no instruction
        if (!s.prompt && !(command && checkOn)) {
            problem(s, 'routinesFile.noPrompt');
            keep();
            continue;
        }
        const cronRaw = s.fields.cron === undefined ? existing?.cron ?? '' : unquote(s.fields.cron);
        const cron = NONE.test(cronRaw) ? '' : cronRaw.replace(/\s+/g, ' ');
        if (cron) {
            try {
                parseCron(cron);
            } catch {
                problem(s, 'routinesFile.badCron', { cron });
                keep();
                continue;
            }
        }
        const enabled = yesNo(s.fields.enabled, existing?.enabled ?? true);
        const wake = yesNo(s.fields.wake, false);
        const notify = yesNo(s.fields.notify, false);
        const catchUp = yesNo(s.fields.catchup, false);
        const retry = yesNo(s.fields.retry, false);
        // "yes" or the id of an existing chat of the bot; one deleted since stays, the routine then makes its own
        const chatRaw = s.fields.ownchat === undefined ? '' : unquote(s.fields.ownchat);
        const chat = chatRaw.startsWith(`${bot.id}~`) && (chatRaw === existing?.chat || takesRoutine(bot, chatRaw)) ? chatRaw : undefined;
        const ownChat = chat ? true : yesNo(s.fields.ownchat, false);
        const keepModel = yesNo(s.fields.keepmodel, false);
        if (enabled === null || wake === null || notify === null || command === null || catchUp === null || retry === null || ownChat === null || keepModel === null) {
            const bad = enabled === null ? s.fields.enabled : wake === null ? s.fields.wake : notify === null ? s.fields.notify
                : command === null ? s.fields.command : catchUp === null ? s.fields.catchup : retry === null ? s.fields.retry : ownChat === null ? s.fields.ownchat : s.fields.keepmodel;
            problem(s, 'routinesFile.badValue', { value: unquote(bad ?? '') });
            keep();
            continue;
        }
        const resultRaw = s.fields.result === undefined ? '' : unquote(s.fields.result);
        let resultUrl = '';
        try {
            resultUrl = NONE.test(resultRaw) ? '' : resultAddress(resultRaw);
        } catch {
            problem(s, 'routinesFile.badValue', { value: resultRaw });
            keep();
            continue;
        }
        const hookRaw = s.fields.webhook === undefined ? '' : unquote(s.fields.webhook).toLowerCase();
        const hookOn = hookRaw !== '' && !NO.test(hookRaw) && !NONE.test(hookRaw);
        const triggerRaw = s.fields.trigger === undefined ? '' : unquote(s.fields.trigger);
        const trigger = NONE.test(triggerRaw) ? undefined : parseTrigger(triggerRaw);
        if (trigger === null) {
            problem(s, 'routinesFile.badTrigger', { value: triggerRaw });
            keep();
            continue;
        }
        if (!cron && !hookOn && !trigger) {
            problem(s, 'routinesFile.noSchedule');
            keep();
            continue;
        }
        const modelRaw = s.fields.model === undefined ? '' : unquote(s.fields.model);
        const model = BOT_MODEL.test(modelRaw) ? undefined : modelRaw;
        if (model && (!validModel(model) || engineOf(model) !== engineOf(bot.model))) {
            problem(s, 'routinesFile.badModel', { model });
            keep();
            continue;
        }
        // "Sitzung:" / "Session:" of an older file is ignored: every routine runs in an empty session of its own
        // (decided by the user, 2026-12-17)
        const payload = /inhalt|content/.test(hookRaw);
        const signed = payload && /signiert|signed/.test(hookRaw);
        const hook = hookOn ? makeHook({ payload, signed }, existing?.hook) : undefined;
        const id = existing?.id ?? randomUUID().slice(0, 8);
        if (!existing || s.id !== id) newIds = true;
        // what is new or brings a new command waits for the user (decision of the user, 2026-12-10)
        const pending: Routine['pending'] = !existing ? 'new'
            : existing.pending === 'new' ? 'new'
            : checkOn && (checkOn !== (existing.check ?? '') || widened(existing.checkVault, checkVault)) ? 'check'
            : existing.pending === 'check' && checkOn ? 'check' : undefined;
        const r: Routine = {
            ...existing,
            id, botId: bot.id, name: s.name || 'Routine', cron, prompt: s.prompt, enabled, updatedAt: existing?.updatedAt ?? now.toISOString(),
        };
        for (const k of ['wake', 'hook', 'trigger', 'model', 'check', 'checkVault', 'pending', 'fresh', 'notifySkipped', 'commandOnly', 'catchUp', 'retry', 'ownChat', 'chat', 'keepModel', 'resultUrl'] as const) delete r[k];
        if (wake) r.wake = true;
        if (hook) r.hook = hook;
        if (trigger) r.trigger = trigger;
        if (model) r.model = model;
        if (checkOn) r.check = checkOn;
        if (checkOn && checkVault) r.checkVault = checkVault;
        if (notify) r.notifySkipped = true;
        if (command && checkOn) r.commandOnly = true;
        if (catchUp) r.catchUp = true;
        if (retry) r.retry = true;
        if (ownChat) r.ownChat = true;
        if (chat) r.chat = chat;
        if (keepModel) r.keepModel = true;
        if (resultUrl) r.resultUrl = resultUrl;
        if (pending) r.pending = pending;
        if (!existing || definition(existing) !== definition(r) || existing.pending !== r.pending) r.updatedAt = now.toISOString();
        used.add(id);
        routines.push(r);
    }
    return { routines, removed: own.filter((r) => !used.has(r.id)), problems, newIds };
}

// ------------------------------------------------------------------ The look at the folders

interface FolderState {
    /** Hash, time and size of the file as last read or written. */
    hash: string;
    mtimeMs: number;
    size: number;
    /** Hash of the store's routines as last written to or read from the file. */
    def: string;
    /**
     * The file was there before OpenFolk wrote one and is not ours (no section with an id, while the bots already have
     * routines): left alone while it stays as it is.
     */
    foreign?: boolean;
}

export interface RoutineFilesResult {
    /** The store changed (something came from a file). */
    changed: boolean;
    /** Sections of a file that could not be taken, per folder, to the chat of its first bot. */
    problems: { botId: string; texts: string[] }[];
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32);
const folderKey = (folder: string) => (process.platform === 'win32' ? path.resolve(folder).toLowerCase() : path.resolve(folder));

/** The bots of this machine by folder: only there is the folder, and only one machine writes its file. */
function localFolders(): Map<string, { folder: string; bots: Bot[] }> {
    const out = new Map<string, { folder: string; bots: Bot[] }>();
    for (const b of loadBots()) {
        if (!b.folder || (b.machine && b.machine !== config.machine)) continue;
        const key = folderKey(b.folder);
        const f = out.get(key) ?? { folder: b.folder, bots: [] };
        f.bots.push(b);
        out.set(key, f);
    }
    return out;
}

function writeFileSafe(file: string, text: string): fs.Stats {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
    return fs.statSync(file);
}

/**
 * Brings the routines.md of every folder of a bot on this machine and the store together (see the head of the file).
 * Cheap when nothing changed: a stat per folder, the store's routines rendered in memory.
 */
let syncing = false;

export function syncRoutineFiles(now = new Date()): RoutineFilesResult {
    // a save while reading a file in comes back here through onRoutinesSaved: that one is this pass already
    if (syncing || !config.routinesFile) return { changed: false, problems: [] };
    syncing = true;
    try {
        return syncFolders(now);
    } finally {
        syncing = false;
    }
}

function syncFolders(now: Date): RoutineFilesResult {
    const result: RoutineFilesResult = { changed: false, problems: [] };
    const state = readJson<Record<string, FolderState>>(STATE_FILE, {});
    let stateChanged = false;
    let list = loadRoutines();
    for (const [key, { folder, bots }] of localFolders()) {
        if (!fs.existsSync(folder)) continue;
        const file = path.join(folder, ROUTINES_FILE);
        const ids = new Set(bots.map((b) => b.id));
        let own = list.filter((r) => ids.has(r.botId));
        const known = state[key];
        let st: fs.Stats | undefined;
        try {
            st = fs.statSync(file, { throwIfNoEntry: false });
        } catch {
            continue;
        }
        if (st && !st.isFile()) continue;
        try {
            // 1. the file changed since the last look: it is read in
            if (st && known && (st.mtimeMs !== known.mtimeMs || st.size !== known.size) || st && !known) {
                if (st.size > MAX_BYTES) continue;
                const text = fs.readFileSync(file, 'utf8');
                const h = hash(text);
                if (known && h === known.hash) {
                    state[key] = { ...known, mtimeMs: st.mtimeMs, size: st.size };
                    stateChanged = true;
                    if (known.foreign) continue;
                } else if ((!known || known.foreign) && own.length && !ID.test(text)) {
                    // a file of the project's own by that name: not read in, not overwritten
                    if (!known) console.log(`routines.md: ${folder} has a ${ROUTINES_FILE} that is not OpenFolk's, left alone`);
                    state[key] = { hash: h, mtimeMs: st.mtimeMs, size: st.size, def: '', foreign: true };
                    stateChanged = true;
                    continue;
                } else {
                    const taken = takeRoutinesFile(text, own, bots, now);
                    const before = JSON.stringify(own);
                    for (const r of taken.removed) setTombstone(`routine:${r.id}`);
                    const others = list.filter((r) => !ids.has(r.botId));
                    list = [...others, ...taken.routines];
                    if (JSON.stringify(taken.routines) !== before) {
                        saveRoutines(list);
                        result.changed = true;
                        console.log(`routines.md: ${folder} read in, ${taken.routines.length} routine(s), ${taken.removed.length} removed`);
                    }
                    own = taken.routines;
                    if (taken.problems.length) result.problems.push({ botId: bots[0].id, texts: taken.problems });
                    const rendered = renderRoutinesFile(own, bots);
                    // new sections get their id in the file; with problems the file stays as written, nothing of it is lost
                    if (taken.newIds && !taken.problems.length) {
                        const w = writeFileSafe(file, rendered);
                        state[key] = { hash: hash(rendered), mtimeMs: w.mtimeMs, size: w.size, def: hash(rendered) };
                    } else {
                        state[key] = { hash: h, mtimeMs: st.mtimeMs, size: st.size, def: hash(rendered) };
                    }
                    stateChanged = true;
                    continue;
                }
            }
            // 2. otherwise the store's routines go into the file, when they differ from what it last held
            if (!own.length && !st) {
                if (known) {
                    delete state[key];
                    stateChanged = true;
                }
                continue;
            }
            if (st && state[key]?.foreign) continue;
            const rendered = renderRoutinesFile(own, bots);
            const def = hash(rendered);
            if (st && state[key]?.def === def) continue;
            const w = writeFileSafe(file, rendered);
            state[key] = { hash: def, mtimeMs: w.mtimeMs, size: w.size, def };
            stateChanged = true;
        } catch (e) {
            console.error(`routines.md: ${folder}: ${(e as Error).message}`);
        }
    }
    if (stateChanged) writeJson(STATE_FILE, state);
    return result;
}

// every save of the store mirrors it into the files, in the account of whoever saves
onRoutinesSaved(() => {
    syncRoutineFiles();
});
