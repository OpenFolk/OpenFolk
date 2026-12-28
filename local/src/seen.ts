// Up to when a chat has been read, shared by all devices: every device reports "seen until" or "marked unread by
// hand", the backend stores it and passes it on to the other machines and all browsers.
// Sync per chat: the newer state (`updatedAt`) wins.

import { readJson, writeJson } from './store.ts';
import type { MessageMark, SeenEntry } from '../../shared/protocol.ts';

export type SeenState = Record<string, SeenEntry>;

const CHAT_ID = /^([gp]:[a-z0-9-]+|p:[a-z0-9._-]+@[a-z0-9.:-]+|[a-z0-9-]+(~[a-z0-9]+)?)$/;
const ISO = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/;

export function loadSeen(): SeenState {
    return readJson<SeenState>('seen.json', {});
}

/** Seen-until times are the devices' clocks; a few seconds behind the backend's still count. */
const CLOCK_SLACK_MS = 10_000;

/** Whether a device opened the chat (seen until) at or after `since` (ISO): a phone's delayed request is then moot. */
export function seenSince(chatId: string, since: string): boolean {
    const e = loadSeen()[chatId];
    return !!e?.until && !e.unread && Date.parse(e.until) >= Date.parse(since) - CLOCK_SLACK_MS;
}

/** Takes over newer states (from a device or machine); returns only the chats that actually changed. */
export function applySeen(other: unknown): SeenState {
    const changed: SeenState = {};
    if (!other || typeof other !== 'object') return changed;
    const all = loadSeen();
    for (const [chatId, e] of Object.entries(other as Record<string, Partial<SeenEntry>>)) {
        if (!CHAT_ID.test(chatId) || !e || typeof e.updatedAt !== 'string' || !ISO.test(e.updatedAt)) continue;
        if (e.until !== undefined && (typeof e.until !== 'string' || !ISO.test(e.until))) continue;
        if (all[chatId] && all[chatId].updatedAt >= e.updatedAt) continue;
        const fresh: SeenEntry = { updatedAt: e.updatedAt };
        if (e.until) fresh.until = e.until;
        if (e.unread === true) fresh.unread = true;
        if (e.flagged === true) fresh.flagged = true;
        const marks = cleanMarks(e.marks);
        if (marks) fresh.marks = marks;
        all[chatId] = changed[chatId] = fresh;
    }
    if (Object.keys(changed).length) writeJson('seen.json', all);
    return changed;
}

/** Marks kept per chat: done ones pile up with time, the oldest of them go first. */
const MAX_MARKS = 300;
const MAX_MARK_TEXT = 200;

/** The well-formed marks of a device's state, bounded in number and excerpt length; undefined if none. */
function cleanMarks(raw: unknown): Record<string, MessageMark> | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const list: [string, MessageMark][] = [];
    for (const [id, m] of Object.entries(raw as Record<string, Partial<MessageMark>>)) {
        if (!id || id.length > 200 || !m || (m.state !== 'open' && m.state !== 'done') || typeof m.ts !== 'string' || !ISO.test(m.ts)) continue;
        const mark: MessageMark = { state: m.state, ts: m.ts };
        if (m.state === 'open' && typeof m.text === 'string' && m.text) mark.text = m.text.slice(0, MAX_MARK_TEXT);
        list.push([id, mark]);
    }
    if (!list.length) return undefined;
    // open ones always stay; of the done ones the newest
    const open = list.filter(([, m]) => m.state === 'open');
    const done = list.filter(([, m]) => m.state === 'done').sort((a, b) => b[1].ts.localeCompare(a[1].ts)).slice(0, Math.max(0, MAX_MARKS - open.length));
    return Object.fromEntries([...open, ...done]);
}
