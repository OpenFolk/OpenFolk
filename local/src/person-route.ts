// The person route between accounts that do not share a machine: an account set up with a setup link runs only on
// machines bound to it, so its person chats with the admin and its setup travel from one machine to the other through
// the relay (AgentOutbound `person`). The relay keeps nothing and delivers only to a machine that is awake, so what did
// not get through stays here, in person-outbox.json, and goes out again whenever the machines awake change, for a week.
// So a message may arrive twice (sent again while the relay's answer to the first was on its way, or after a restart
// in between): the receiver keeps the ids it took in person-seen.json and drops a second copy.
//
// The relay's "delivered" only says it handed the message to a connection: a Mac falling asleep leaves one that is
// dead before the relay notices (its heartbeat, 30–60 s), and what went into it was lost (2026-12-20, two of three
// messages). So the receiver acknowledges every message it takes in, also a repeated one (`person_ack`, to all awake
// machines of the sender's account), and a message to an account known to do so stays in the outbox until that comes.
// Accounts whose machines are older never acknowledge: for them the relay's answer counts, as before.

import { randomUUID } from 'node:crypto';
import { readMachineJson, writeMachineJson } from './store.ts';
import type { PeerData } from '../../shared/protocol.ts';

const FILE = 'person-outbox.json';
const SEEN_FILE = 'person-seen.json';
/** Accounts that acknowledged a message once: their machines do, so what goes to them waits for it. */
const ACKERS_FILE = 'person-ackers.json';
const KEEP_MS = 7 * 24 * 60 * 60_000;
const MAX = 500;
/** Ids remembered on the receiving side: more than an outbox holds. */
const MAX_SEEN = 2000;
/** A message sent this recently waits for the relay's answer instead of going out again. */
const ANSWER_MS = 15_000;
/** Across relays: the wait after the first try to an address, doubled with each one, and its limit. */
const RETRY_MS = 4 * 60_000;
const RETRY_MAX_MS = 60 * 60_000;

export interface Pending {
    id: string;
    from: string;
    to: string;
    data: PeerData;
    since: string;
}

export interface RouteOptions {
    /** File names in the data folder; default the person route's. */
    files?: { outbox: string; seen: string; ackers: string };
    /**
     * Chats across relays: every receiver acknowledges, so "handed over" never counts as arrived. And to one address one
     * message at a time, the next after its acknowledgement: they arrive in order, and to someone away for days one
     * goes out again now and then (RETRY_MS), not everything that waits.
     */
    alwaysAck?: boolean;
    /** A message arrived (acknowledged, or handed over to a receiver that does not acknowledge). */
    onDone?: (p: Pending) => void;
    /** A message was given up: refused for good, or older than a week. */
    onGone?: (p: Pending) => void;
}

/** Hands a message to the relay (`all`: to every awake machine of the account, not one); false while not connected. */
export type PersonTransmit = (data: PeerData, from: string, to: string, id: string, all?: boolean) => boolean;

export class PersonRoute {
    private pending: Pending[];
    private transmitOne: PersonTransmit;
    /** Messages handed to the relay whose answer (or, to an acker, whose acknowledgement) has not come yet, with the time. */
    private inFlight = new Map<string, number>();
    /** Ids of messages taken in, oldest first. */
    private seen: string[];
    private seenSet: Set<string>;
    private ackers: Set<string>;

    private files: { outbox: string; seen: string; ackers: string };
    private options: RouteOptions;
    /** Across relays, per sender and receiver: tries without an acknowledgement and when the next one is due. */
    private tries = new Map<string, { count: number; next: number }>();

    constructor(transmit: PersonTransmit, options: RouteOptions = {}) {
        this.transmitOne = transmit;
        this.options = options;
        this.files = options.files ?? { outbox: FILE, seen: SEEN_FILE, ackers: ACKERS_FILE };
        this.pending = readMachineJson<Pending[]>(this.files.outbox, []).filter((p) => p && typeof p.id === 'string' && typeof p.to === 'string');
        this.seen = readMachineJson<string[]>(this.files.seen, []).filter((id) => typeof id === 'string');
        this.seenSet = new Set(this.seen);
        this.ackers = new Set(readMachineJson<string[]>(this.files.ackers, []).filter((a) => typeof a === 'string'));
    }

    private transmit(p: Pending, now = Date.now()): void {
        if (this.transmitOne(p.data, p.from, p.to, p.id)) this.inFlight.set(p.id, now);
    }

    private save(): void {
        writeMachineJson(this.files.outbox, this.pending);
    }

    /**
     * Sends `data` from account `from` to account `to`; it stays in the outbox until the relay reports it delivered.
     * `replace`: an older message of the same kind between the same accounts is dropped (a setup: only the newest counts).
     */
    send(from: string, to: string, data: PeerData, replace = false): void {
        if (replace) this.pending = this.pending.filter((p) => !(p.from === from && p.to === to && p.data.kind === data.kind));
        const p: Pending = { id: randomUUID(), from, to, data, since: new Date().toISOString() };
        this.pending.push(p);
        const dropped = this.pending.length > MAX ? this.pending.shift() : undefined;
        this.save();
        if (dropped) this.options.onGone?.(dropped);
        if (this.options.alwaysAck) this.next(from, to);
        else this.transmit(p);
    }

    /**
     * On the receiving side: tells account `to` (the sender) that account `from` (this one) took in message `id`, to
     * every awake machine of it, as the one that sent it is not known. Not kept: a lost one makes the sender send the
     * message again, and that is acknowledged once more.
     */
    acknowledge(from: string, to: string, id: string): void {
        this.transmitOne({ kind: 'person_ack', ids: [id] }, from, to, randomUUID(), true);
    }

    /** Across relays: the oldest message from `from` to `to` goes out, unless it is on its way or its next try is not due. */
    private next(from: string, to: string, force = false, now = Date.now()): void {
        const p = this.pending.find((x) => x.from === from && x.to === to);
        if (!p) return;
        const sentAt = this.inFlight.get(p.id);
        if (sentAt !== undefined && now - sentAt < ANSWER_MS) return;
        const pair = `${from} ${to}`;
        const t = this.tries.get(pair);
        if (t && !force && now < t.next) return;
        this.transmit(p, now);
        // not connected: that was no try
        if (this.inFlight.get(p.id) !== now) return;
        const count = (t?.count ?? 0) + 1;
        this.tries.set(pair, { count, next: now + Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** Math.min(count - 1, 10)) });
    }

    /**
     * The relay's answer: handed to a machine of the account (or to the other relay), or not (stays). Handed over, it
     * leaves the outbox, unless the receiver acknowledges: then it waits for that. `final`: refused for good.
     */
    result(id: string, ok: boolean, final = false): void {
        this.inFlight.delete(id);
        const p = this.pending.find((x) => x.id === id);
        if (!p) return;
        if (!ok) {
            if (!final) return;
            this.pending = this.pending.filter((x) => x !== p);
            this.save();
            this.options.onGone?.(p);
            this.moved(p.from, p.to);
            return;
        }
        if (this.options.alwaysAck || this.ackers.has(p.to)) {
            this.inFlight.set(id, Date.now());
            return;
        }
        this.pending = this.pending.filter((x) => x !== p);
        this.save();
        this.options.onDone?.(p);
    }

    /** Account `from` took in the messages `ids` (`person_ack`): they leave the outbox; it acknowledges from now on. */
    acknowledged(from: string, ids: string[]): void {
        if (!this.options.alwaysAck && !this.ackers.has(from)) {
            this.ackers.add(from);
            writeMachineJson(this.files.ackers, [...this.ackers]);
        }
        const taken = new Set(ids);
        const arrived = this.pending.filter((p) => p.to === from && taken.has(p.id));
        for (const i of ids) this.inFlight.delete(i);
        if (!arrived.length) return;
        this.pending = this.pending.filter((p) => !arrived.includes(p));
        this.save();
        for (const p of arrived) this.options.onDone?.(p);
        for (const p of arrived) this.moved(p.from, p.to);
    }

    /** Across relays: one message to this address is through (or given up), the next one goes. */
    private moved(from: string, to: string): void {
        if (!this.options.alwaysAck) return;
        this.tries.delete(`${from} ${to}`);
        this.next(from, to);
    }

    /**
     * Machines came or went: whatever waits goes out again; older than a week is given up. Across relays `force`: a
     * receiver may be awake again, so the wait between tries does not count (`to`: only for this address).
     */
    retry(now = Date.now(), force = false, to?: string): void {
        const old = this.pending.filter((p) => now - Date.parse(p.since) >= KEEP_MS);
        if (old.length) {
            this.pending = this.pending.filter((p) => !old.includes(p));
            this.save();
            for (const p of old) this.options.onGone?.(p);
        }
        if (this.options.alwaysAck) {
            const pairs = new Map(this.pending.filter((p) => !to || p.to === to).map((p) => [`${p.from} ${p.to}`, p]));
            for (const p of pairs.values()) this.next(p.from, p.to, force, now);
            return;
        }
        for (const p of this.pending) {
            const sentAt = this.inFlight.get(p.id);
            if (sentAt === undefined || now - sentAt >= ANSWER_MS) this.transmit(p, now);
        }
    }

    /** What account `from` still has on its way to `to` is dropped (a contact removed or blocked). */
    forgetTo(from: string, to: string): void {
        const before = this.pending.length;
        this.pending = this.pending.filter((p) => !(p.from === from && p.to === to));
        if (this.pending.length !== before) this.save();
    }

    /** On the receiving side: whether the message with this id came before (then it is dropped); remembers it. */
    repeated(id: string): boolean {
        if (this.seenSet.has(id)) return true;
        this.seen.push(id);
        this.seenSet.add(id);
        while (this.seen.length > MAX_SEEN) this.seenSet.delete(this.seen.shift()!);
        writeMachineJson(this.files.seen, this.seen);
        return false;
    }

    /** Messages from or to a deleted account wait for nobody. */
    forget(account: string): void {
        const before = this.pending.length;
        this.pending = this.pending.filter((p) => p.from !== account && p.to !== account);
        if (this.pending.length !== before) this.save();
        if (this.ackers.delete(account)) writeMachineJson(this.files.ackers, [...this.ackers]);
    }

    /** Ids of what waits for account `to` (tests). */
    pendingIds(to: string): string[] {
        return this.pending.filter((p) => p.to === to).map((p) => p.id);
    }

    get waiting(): number {
        return this.pending.length;
    }
}
