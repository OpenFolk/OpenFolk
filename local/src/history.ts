import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { searchEntries } from './history-index.ts';
import { accountPath, PRIVATE } from './store.ts';
import { isRemotePerson } from '../../shared/address.ts';
import type { HistoryEntry, PersonAsk, SearchHit } from '../../shared/protocol.ts';

/**
 * Group chats ('g:<id>') are stored as group-<id>.jsonl next to the bot chats, person chats ('p:<account>') as
 * person-<account>.jsonl (a colon is no file name on Windows); conversations keep their '~'. Bot ids cannot clash:
 * none starts with 'group-' or 'person-' and is a chat of its own at the same time, as both are written with a prefix.
 * A chat with someone on another relay ('p:<handle>@<domain>') is remote-<handle>@<domain>.jsonl, the port's colon as
 * '+', so the name leads back to the address; no other chat's file has an '@' in its name.
 */
export function historyFile(chatId: string): string {
    if (isRemotePerson(chatId)) return accountPath('history', `remote-${chatId.slice(2).replace(/[^a-z0-9@._:-]/gi, '_').replaceAll(':', '+')}.jsonl`);
    const name = chatId.startsWith('g:') ? `group-${chatId.slice(2)}` : chatId.startsWith('p:') ? `person-${chatId.slice(2)}` : chatId;
    return accountPath('history', `${name.replace(/[^a-z0-9~-]/gi, '_')}.jsonl`);
}
const file = historyFile;

export function chatIdFromFile(name: string): string {
    const base = name.replace(/\.jsonl$/, '');
    if (base.startsWith('remote-') && base.includes('@')) return `p:${base.slice(7).replaceAll('+', ':')}`;
    return base.startsWith('group-') ? `g:${base.slice(6)}` : base.startsWith('person-') ? `p:${base.slice(7)}` : base;
}

/**
 * Entries from before ids existed get a fixed id derived from their content. The prefix 'alt-' and the hashed
 * fields stay as they are, otherwise machines would derive different ids for the same old entry.
 */
export function withId(e: HistoryEntry): HistoryEntry {
    if (e.id) return e;
    const h = createHash('sha1').update(`${e.ts}|${e.role}|${e.from ?? ''}|${e.botId ?? ''}|${e.text}`).digest('hex').slice(0, 16);
    return { ...e, id: `alt-${h}` };
}

/** Appends an entry; assigns an id if it has none. Returns the stored entry. */
export function appendEntry(chatId: string, entry: HistoryEntry): HistoryEntry {
    const e = entry.id ? entry : { id: randomUUID(), ...entry };
    const p = file(chatId);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.appendFileSync(p, JSON.stringify(e) + '\n', { mode: PRIVATE });
    return e;
}

function readAll(chatId: string): HistoryEntry[] {
    let content: string;
    try {
        content = fs.readFileSync(file(chatId), 'utf8');
    } catch {
        return [];
    }
    return parse(content);
}

function parse(content: string): HistoryEntry[] {
    const entries: HistoryEntry[] = [];
    for (const line of content.split('\n')) {
        if (!line) continue;
        try {
            entries.push(withId(JSON.parse(line) as HistoryEntry));
        } catch {
            // skip a broken line (e.g. crash while writing)
        }
    }
    return entries;
}

/**
 * The web app's search over all chats or one (history-index.ts): every word must occur, case-insensitive; newest
 * first, with an excerpt around the hit. `since` keeps to newer entries, `files` matches attached files' names.
 */
export function searchHistory(query: string, max = 50, onlyChat?: string, o: { since?: string; files?: boolean } = {}): SearchHit[] {
    return searchEntries(query, { max, chats: onlyChat ? [onlyChat] : undefined, order: 'time', since: o.since, files: o.files });
}

/** Read from the end of a file at first, at least this and so much per entry; doubled while not all asked for are in it. */
const TAIL_BYTES = 64 * 1024;
const TAIL_PER_ENTRY = 8 * 1024;

/**
 * The last `limit` entries `pick` takes, without reading the whole file: a browser that connects asks for the last
 * message of every chat, and reading them all whole held up the backend for seconds (2026-12-27).
 */
function readLast(chatId: string, limit: number, pick: (e: HistoryEntry) => boolean = () => true): HistoryEntry[] {
    if (limit < 1) return [];
    let fd: number;
    try {
        fd = fs.openSync(file(chatId), 'r');
    } catch {
        return [];
    }
    try {
        const size = fs.fstatSync(fd).size;
        for (let bytes = Math.max(TAIL_BYTES, limit * TAIL_PER_ENTRY); ; bytes *= 2) {
            const start = Math.max(0, size - bytes);
            const buffer = Buffer.alloc(size - start);
            const read = fs.readSync(fd, buffer, 0, buffer.length, start);
            // From the middle of a line on: the first line is whole only after the next line end (a byte no character contains)
            const from = start ? buffer.indexOf(10) + 1 : 0;
            const entries = start && !from ? [] : parse(buffer.toString('utf8', from, read)).filter(pick);
            if (!start || entries.length >= limit) return entries.slice(-limit);
        }
    } finally {
        fs.closeSync(fd);
    }
}

export function readHistory(chatId: string, limit = 200): HistoryEntry[] {
    return readLast(chatId, limit);
}

export function countEntries(chatId: string): number {
    return readAll(chatId).length;
}

export function deleteHistory(chatId: string): void {
    fs.rmSync(file(chatId), { force: true });
}

/** Removes the entries up to `ts` (a person chat deleted on another machine); newer ones stay. */
export function dropUntil(chatId: string, ts: string): void {
    const all = readAll(chatId);
    const rest = all.filter((e) => e.ts > ts);
    if (rest.length === all.length) return;
    if (!rest.length) {
        deleteHistory(chatId);
        return;
    }
    const p = file(chatId);
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, rest.map((e) => JSON.stringify(e)).join('\n') + '\n', { mode: PRIVATE });
    fs.renameSync(tmp, p);
}

/** All chats with history on this machine. */
export function allChats(): string[] {
    try {
        return fs.readdirSync(accountPath('history')).filter((n) => n.endsWith('.jsonl')).map(chatIdFromFile);
    } catch {
        return [];
    }
}

/** Changes an entry (the file is rewritten); `change` returns false if there is nothing to do. */
function changeEntry(chatId: string, id: string, change: (e: HistoryEntry) => boolean): HistoryEntry | undefined {
    const all = readAll(chatId);
    const e = all.find((x) => x.id === id);
    if (!e || !change(e)) return undefined;
    const p = file(chatId);
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, all.map((x) => JSON.stringify(x)).join('\n') + '\n', { mode: PRIVATE });
    fs.renameSync(tmp, p);
    return e;
}

/** Sets `readAt` on an entry (only the first time). Returns false if there was nothing to do. */
export function markRead(chatId: string, id: string, ts: string): boolean {
    return !!changeEntry(chatId, id, (e) => {
        if (e.readAt) return false;
        e.readAt = ts;
        return true;
    });
}

/**
 * Marks all unread entries `pick` chooses that were written up to `until` as read at `ts` (one rewrite of the file);
 * returns the entries changed.
 */
export function markReadUntil(chatId: string, until: string, ts: string, pick: (e: HistoryEntry) => boolean): HistoryEntry[] {
    const all = readAll(chatId);
    const changed = all.filter((e) => !e.readAt && !e.deletedAt && e.ts <= until && pick(e));
    if (!changed.length) return [];
    for (const e of changed) e.readAt = ts;
    const p = file(chatId);
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, all.map((x) => JSON.stringify(x)).join('\n') + '\n', { mode: PRIVATE });
    fs.renameSync(tmp, p);
    return changed;
}

/** The text of a voice message, turned into text after it was stored; only while it has none. Returns the entry. */
export function setTranscript(chatId: string, id: string, text: string): HistoryEntry | undefined {
    return changeEntry(chatId, id, (e) => {
        if (!e.voice || e.text || !text) return false;
        e.text = text;
        return true;
    });
}

/** A message to another relay arrived (`state` undefined) or was given up; returns the entry if it changed. */
export function setDelivery(chatId: string, id: string, state: 'failed' | undefined): HistoryEntry | undefined {
    return changeEntry(chatId, id, (e) => {
        if (e.delivery === state) return false;
        if (state) e.delivery = state;
        else delete e.delivery;
        return true;
    });
}

/** Sets or takes back the like on an entry; an older `at` than the stored one changes nothing. Returns the entry if it changed. */
export function markLiked(chatId: string, id: string, on: boolean, at: string): HistoryEntry | undefined {
    return changeEntry(chatId, id, (e) => {
        if (e.like && e.like.at >= at) return false;
        e.like = { on, at };
        return true;
    });
}

/** Changes a card of a person chat (its answer, its run); `change` returns false if there is nothing to do. Returns the entry. */
export function changeAsk(chatId: string, id: string, change: (ask: PersonAsk) => boolean): (HistoryEntry & { ask: PersonAsk }) | undefined {
    return changeEntry(chatId, id, (e) => {
        if (!e.ask) return false;
        const before = e.ask.at ?? '';
        if (!change(e.ask)) return false;
        // always newer than the state it replaces, or the account's other machines would not take it over
        const now = new Date().toISOString();
        e.ask.at = now > before ? now : new Date(Date.parse(before) + 1).toISOString();
        return true;
    }) as (HistoryEntry & { ask: PersonAsk }) | undefined;
}

/** Notes that the message was moved into another conversation; returns the entry. */
export function markMoved(chatId: string, id: string, to: string): HistoryEntry | undefined {
    return changeEntry(chatId, id, (e) => {
        if (e.movedTo) return false;
        e.movedTo = to;
        return true;
    });
}

/** Notes that the waiting message was deleted; returns false if there was nothing to do. */
export function markDeleted(chatId: string, id: string, ts: string): boolean {
    return !!changeEntry(chatId, id, (e) => {
        if (e.deletedAt) return false;
        e.deletedAt = ts;
        return true;
    });
}

/** Notes that the waiting message was discarded (only while the bot has not read it). */
export function markDiscarded(chatId: string, id: string, ts: string): boolean {
    return !!changeEntry(chatId, id, (e) => {
        if (e.readAt || e.deletedAt || e.discardedAt) return false;
        e.discardedAt = ts;
        return true;
    });
}

/** Read an entry for checks, e.g. whether a message has been read already. */
export function readEntry(chatId: string, id: string): HistoryEntry | undefined {
    return readAll(chatId).find((e) => e.id === id);
}

/** History for display: without deleted messages (syncing between machines keeps them as markers). */
export function readVisible(chatId: string, limit = 200): HistoryEntry[] {
    return readLast(chatId, limit, (e) => !e.deletedAt);
}

/**
 * History for the browser: without the tools' output, which makes up most of the data and mostly stays
 * collapsed (tablet and phone froze briefly when switching chats). The browser fetches it via tool_output.
 */
export function withoutToolOutput(entries: HistoryEntry[]): HistoryEntry[] {
    return entries.map((e) => !e.tools?.some((t) => t.result) ? e : {
        ...e,
        tools: e.tools.map(({ result, ...t }) => (result ? { ...t, deferred: true } : t)),
    });
}

export function toolOutput(chatId: string, entryId: string, toolId: string): string | undefined {
    return readAll(chatId).find((e) => e.id === entryId)?.tools?.find((t) => t.id === toolId)?.result;
}

/** Marks set once on a message (read, moved, deleted, discarded): a machine that missed them takes them over. */
export const MARKS = ['readAt', 'movedTo', 'deletedAt', 'discardedAt'] as const;

/**
 * Inserts entries of another machine: adds missing ones by id, sorted by time, and takes over a newer like and the
 * marks (MARKS) of the ones known. Without the marks a copy kept a bot's messages unread for good after it moved, and
 * the app showed long done ones as waiting (2026-12-06). Returns the number of new or changed entries.
 */
export function mergeHistory(chatId: string, others: HistoryEntry[]): number {
    const own = readAll(chatId);
    const known = new Map(own.map((e) => [e.id, e]));
    const fresh: HistoryEntry[] = [];
    let changed = 0;
    for (const o of others.map(withId)) {
        const e = known.get(o.id);
        if (!e) { fresh.push(o); continue; }
        if (o.like && typeof o.like.at === 'string' && (!e.like || o.like.at > e.like.at)) {
            e.like = { on: o.like.on === true, at: o.like.at };
            changed++;
        }
        if (e.ask && o.ask?.at && o.ask.at > (e.ask.at ?? '')) {
            e.ask = o.ask;
            changed++;
        }
        for (const k of MARKS) {
            if (e[k] || typeof o[k] !== 'string' || !o[k]) continue;
            e[k] = o[k];
            changed++;
        }
        // a message to another relay: 'pending' ends once, on the machine whose outbox had it
        if (e.delivery === 'pending' && o.delivery !== 'pending') {
            if (o.delivery === 'failed') e.delivery = 'failed';
            else delete e.delivery;
            changed++;
        }
        // a voice message transcribed later (person chats) on another machine of the account
        if (e.voice && !e.text && typeof o.text === 'string' && o.text) {
            e.text = o.text;
            changed++;
        }
    }
    if (fresh.length + changed === 0) return 0;
    const all = [...own, ...fresh].sort((a, b) => a.ts.localeCompare(b.ts));
    const p = file(chatId);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, all.map((e) => JSON.stringify(e)).join('\n') + '\n', { mode: PRIVATE });
    fs.renameSync(tmp, p);
    return fresh.length + changed;
}
