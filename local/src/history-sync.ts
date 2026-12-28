// The history two machines miss of each other, after one of them connected. Sending all of it on every connection
// (about 100 MB on a busy account) piled up in the relay when the receiver read slower than the sender wrote: the
// relay ran out of memory, or dropped the receiver whose pong was stuck behind the data, and everything started again
// (2026-12-26). So each side offers a digest per chat, and the receiver asks for one part at a time: never more than
// one part is under way, however slow its line is.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { allChats, historyFile, MARKS, readHistory } from './history.ts';
import { HISTORY_PART_BYTES, HISTORY_PER_CHAT, historyParts } from './sync.ts';
import { tombstones } from './store.ts';
import { botIdOf, type HistoryEntry, type PeerData } from '../../shared/protocol.ts';

type Offer = Extract<PeerData, { kind: 'history_offer' }>;
type Want = Extract<PeerData, { kind: 'history_want' }>;
type Part = Extract<PeerData, { kind: 'history_part' }>;

/** An object so the tests can shorten them. */
export const historySync = {
    /** A backend from before the offer does not answer it; it then gets the whole history as before. */
    oldBackendMs: 3 * 60_000,
    /** Without the part asked for after this long, that machine's offer is given up until it connects again. */
    partMs: 5 * 60_000,
};

/** What mergeHistory() can take over from an entry: its like, which marks it has, whether a voice message has its text. */
function stateOf(e: HistoryEntry): string {
    return `${e.like?.at ?? ''}|${MARKS.map((k) => (e[k] ? '1' : '0')).join('')}${e.voice && !e.text ? '0' : '1'}${e.delivery ? `|${e.delivery}` : ''}`;
}

/** Would an entry in the state `own` gain anything from one in the state `other`? */
function gains(own: string | undefined, other: string): boolean {
    if (own === undefined) return true;
    const [ownLike = '', ownFlags = ''] = own.split('|');
    const [like = '', flags = ''] = other.split('|');
    return like > ownLike || [...flags].some((f, i) => f === '1' && ownFlags[i] !== '1');
}

const digests = new Map<string, { mtimeMs: number; size: number; hash: string; since: string }>();

/** Digest of a chat's last entries; kept while the file is unchanged. */
function digest(chatId: string): { hash: string; since: string } | null {
    const file = historyFile(chatId);
    let stat: fs.Stats;
    try {
        stat = fs.statSync(file);
    } catch {
        return null;
    }
    const known = digests.get(file);
    if (known && known.mtimeMs === stat.mtimeMs && known.size === stat.size) return known;
    const entries = readHistory(chatId, HISTORY_PER_CHAT);
    if (!entries.length) return null;
    const hash = createHash('sha1').update(entries.map((e) => `${e.id}|${stateOf(e)}`).sort().join('\n')).digest('base64');
    const d = { mtimeMs: stat.mtimeMs, size: stat.size, hash, since: entries[0]!.ts };
    digests.set(file, d);
    return d;
}

export function historyOffer(): Offer {
    const chats: Offer['chats'] = {};
    for (const chatId of allChats()) {
        const d = digest(chatId);
        if (d) chats[chatId] = { hash: d.hash, since: d.since };
    }
    return { kind: 'history_offer', chats };
}

/** The next part of what the asking machine lacks; `next` = where to go on, missing when that was all. */
export function historyPart(chatId: string, have: Record<string, string>, after?: string): Part {
    const all = readHistory(chatId, HISTORY_PER_CHAT);
    const start = after ? all.findIndex((e) => e.id === after) + 1 : 0;
    const entries: HistoryEntry[] = [];
    let bytes = 0;
    // `after` moved out of the window meanwhile: done, the next connection compares again
    if (after && !start) return { kind: 'history_part', chatId, entries };
    for (const e of all.slice(start)) {
        if (!gains(have[e.id!], stateOf(e))) continue;
        const size = Buffer.byteLength(JSON.stringify(e));
        if (entries.length && bytes + size > HISTORY_PART_BYTES) return { kind: 'history_part', chatId, entries, next: entries.at(-1)!.id };
        entries.push(e);
        bytes += size;
    }
    return { kind: 'history_part', chatId, entries };
}

export class HistorySync {
    private peer: (d: PeerData, to: string, bulk?: boolean) => void;
    /** Machines offered to that have not answered yet */
    private unanswered = new Map<string, NodeJS.Timeout>();
    /** Chats still to compare, per machine that offered */
    private offers = new Map<string, [string, { hash: string; since: string }][]>();
    /** The one request under way */
    private asked: { from: string; chatId: string; since: string; timer: NodeJS.Timeout } | null = null;

    constructor(peer: (d: PeerData, to: string, bulk?: boolean) => void) {
        this.peer = peer;
    }

    arrived(machine: string): void {
        this.left(machine);
        this.peer(historyOffer(), machine);
        const timer = setTimeout(() => {
            this.unanswered.delete(machine);
            for (const p of historyParts()) this.peer({ kind: 'history', chatId: p.chatId, entries: p.entries }, machine, true);
        }, historySync.oldBackendMs);
        timer.unref();
        this.unanswered.set(machine, timer);
    }

    left(machine: string): void {
        clearTimeout(this.unanswered.get(machine));
        this.unanswered.delete(machine);
        this.offers.delete(machine);
        if (this.asked?.from === machine) this.next();
    }

    offered(from: string, d: Offer): void {
        this.peer({ kind: 'history_want' }, from);
        this.offers.set(from, Object.entries(d.chats));
        // A new offer replaces the old one, and with it the request under way
        if (!this.asked || this.asked.from === from) this.next();
    }

    wanted(from: string, d: Want): void {
        clearTimeout(this.unanswered.get(from));
        this.unanswered.delete(from);
        if (d.chatId) this.peer(historyPart(d.chatId, d.have ?? {}, d.after), from, true);
    }

    /** After the part was merged: ask for the rest of the chat or go on with the next one. */
    received(from: string, d: Part): void {
        const a = this.asked;
        if (!a || a.from !== from || a.chatId !== d.chatId) return;
        if (d.next) this.ask(from, d.chatId, a.since, d.next);
        else this.next();
    }

    private ask(from: string, chatId: string, since: string, after?: string): void {
        clearTimeout(this.asked?.timer);
        const have: Record<string, string> = {};
        for (const e of readHistory(chatId, Infinity)) if (e.ts >= since) have[e.id!] = stateOf(e);
        const timer = setTimeout(() => {
            console.log(`sync: ${from} did not send the history of ${chatId}, given up until it connects again`);
            this.left(from);
        }, historySync.partMs);
        timer.unref();
        this.asked = { from, chatId, since, timer };
        this.peer({ kind: 'history_want', chatId, have, ...(after ? { after } : {}) }, from);
    }

    private next(): void {
        clearTimeout(this.asked?.timer);
        this.asked = null;
        const dead = tombstones();
        for (const [from, chats] of this.offers) {
            for (let c = chats.shift(); c; c = chats.shift()) {
                const [chatId, offer] = c;
                // Deleted here: the other machine hears of it with the configuration
                if (dead[`chat:${chatId}`] || dead[`bot:${botIdOf(chatId)}`] || (chatId.startsWith('g:') && dead[`group:${chatId.slice(2)}`])) continue;
                if (digest(chatId)?.hash === offer.hash) continue;
                this.ask(from, chatId, offer.since);
                return;
            }
            this.offers.delete(from);
        }
    }
}
