// Carry-over after a change of engine (Claude ⇄ Codex, Cursor, …): the engines cannot continue each other's sessions,
// so the new session starts fresh. The chat's own history is the same for every engine, and its last messages go in
// front of the first job of the new session, so the bot continues the conversation instead of starting over. Only
// what was said: the tools' output stays out (the bot reads files again where it needs them). The user only sees a
// short note in the chat's event of the model change (events.engineChange).

//
// The same after a bot moved to another machine with a session that cannot follow it (Codex and the ACP engines keep
// their sessions in their own stores, session-transfer.ts sends only Claude transcripts): the previous machine says
// so (peer data 'session_moved'), the new one notes it here, and the first job there carries the conversation over.

import { t } from './i18n.ts';
import { readJson, writeJson } from './store.ts';
import type { Engine, HistoryEntry } from '../../shared/protocol.ts';

const MARKS = 'carry-over.json';

/** Notes that the next session of `key` (bot id or chatId of a conversation) starts on this machine without the one of `engine`. */
export function markMovedSession(key: string, engine: Engine): void {
    writeJson(MARKS, { ...readJson<Record<string, Engine>>(MARKS, {}), [key]: engine });
}

/** The engine a session of `key` ran on before it moved here, as long as no new session exists. */
export function movedFrom(key: string): Engine | undefined {
    return readJson<Record<string, Engine>>(MARKS, {})[key];
}

/** A session id was set (a new session exists or the user started afresh): nothing more to carry. */
export function clearMoved(key: string): void {
    const marks = readJson<Record<string, Engine>>(MARKS, {});
    if (!(key in marks)) return;
    delete marks[key];
    writeJson(MARKS, marks);
}

/** At most this many messages, the newest ones. */
export const CARRY_ENTRIES = 40;
/** One message longer than this is shortened in the middle. */
const ENTRY_CHARS = 2000;
/** All of it; the oldest messages give way first. */
const TOTAL_CHARS = 24_000;

/** A message shortened in the middle, start and end kept. */
function shorten(text: string): string {
    if (text.length <= ENTRY_CHARS) return text;
    const half = Math.floor(ENTRY_CHARS / 2);
    return `${text.slice(0, half)}\n[…]\n${text.slice(-half)}`;
}

/**
 * The preamble for the first job of the new session, '' when there is nothing to carry. `entries` is the chat's
 * history in order; `current` the entry of the job itself, which goes as the message and not into the preamble (with
 * whatever is queued behind it). `names` gives a sender's name (the user, another bot, a routine).
 */
export function carryOverText(entries: HistoryEntry[], o: { current?: string; from: string; moved?: boolean; review?: boolean; names: (from: string | undefined, botId: string | undefined, role: HistoryEntry['role']) => string }): string {
    const end = o.current ? entries.findIndex((e) => e.id === o.current) : -1;
    const said = (end >= 0 ? entries.slice(0, end) : entries)
        .filter((e) => (e.role === 'user' || e.role === 'assistant') && !e.deletedAt && !e.discardedAt && !e.movedTo && e.text.trim())
        .slice(-CARRY_ENTRIES);
    const lines: string[] = [];
    let total = 0;
    for (let i = said.length - 1; i >= 0; i--) {
        const e = said[i];
        const line = `[${e.ts.slice(0, 16).replace('T', ' ')}] ${o.names(e.from, e.botId, e.role)}: ${shorten(e.text.trim())}`;
        if (total + line.length > TOTAL_CHARS && lines.length) break;
        lines.unshift(line);
        total += line.length;
    }
    if (!lines.length) return '';
    const trail = workTrail(end >= 0 ? entries.slice(0, end) : entries);
    // a second opinion reads the conversation as material to review, not as one to continue
    const intro = o.review ? 'prompt.secondOpinionContext' : o.moved ? 'prompt.carryOverMoved' : 'prompt.carryOver';
    return [t(intro, { engine: o.from }), '', ...lines, ...(trail ? ['', trail] : []), '', t(o.review ? 'prompt.secondOpinionContextEnd' : 'prompt.carryOverEnd')].join('\n');
}

/** The bot's answers whose tools count for the trail: the newest ones, where the work in progress is. */
const TRAIL_ANSWERS = 8;
const TRAIL_FILES = 25;
const TRAIL_COMMANDS = 15;
const TRAIL_LINE = 200;

const CHANGES = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const READS = new Set(['Read', 'NotebookRead']);
const SHELLS = new Set(['Bash', 'PowerShell']);

/**
 * What the previous engine did lately, without any output: the files it changed and read and the commands it ran
 * (their description, a failure marked), newest first. The new engine knows where to look again instead of starting
 * blind in the middle of a task. '' when the newest answers used no such tool.
 */
export function workTrail(entries: HistoryEntry[]): string {
    const answers = entries.filter((e) => e.role === 'assistant' && !e.deletedAt && !e.discardedAt && !e.movedTo && e.tools?.length).slice(-TRAIL_ANSWERS);
    const changed: string[] = [];
    const read: string[] = [];
    const commands: string[] = [];
    const add = (list: string[], item: string, max: number) => {
        if (item && list.length < max && !list.includes(item)) list.push(item);
    };
    for (const e of answers.toReversed()) {
        for (const call of (e.tools ?? []).toReversed()) {
            const summary = call.summary.trim().replace(/\s+/g, ' ').slice(0, TRAIL_LINE);
            if (call.ok === false && !SHELLS.has(call.name)) continue;
            if (CHANGES.has(call.name)) for (const p of summary.split(/,\s*/)) add(changed, p, TRAIL_FILES);
            else if (READS.has(call.name)) add(read, summary, TRAIL_FILES);
            else if (SHELLS.has(call.name)) add(commands, call.ok === false ? `${summary} ${t('prompt.trailFailed')}` : summary, TRAIL_COMMANDS);
        }
    }
    // a file changed later counts as changed, not as read
    const onlyRead = read.filter((p) => !changed.includes(p));
    if (!changed.length && !onlyRead.length && !commands.length) return '';
    const block = (title: string, list: string[]) => (list.length ? [title, ...list.map((x) => `- ${x}`)] : []);
    return [
        t('prompt.trail'),
        ...block(t('prompt.trailChanged'), changed),
        ...block(t('prompt.trailRead'), onlyRead),
        ...block(t('prompt.trailCommands'), commands),
    ].join('\n');
}
