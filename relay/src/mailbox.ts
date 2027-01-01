// The mailbox (MAILBOX=on, chat.openfolk.app): addresses for people whose relay nobody can reach from outside, such as
// the one inside the desktop app (docs/internals/federation.md, "Relays without a public name"). Such a relay, a guest,
// keeps a WebSocket open to this one, proves who it is with the signing key every relay has, and takes user names here.
// To all other relays the mailbox is an ordinary relay: it answers for its guests' names and passes sealed envelopes
// through the open connection. It keeps the directory of names, never an envelope: with the guest away the sender hears
// "asleep" and waits, as with a relay whose machines are off.
//
// Reachable by anyone who makes up a key: until a connection has a name, it may send only a little (relay.ts), names are
// given out sparingly, and a name once given never goes to someone else, or an address would come to mean another person.

import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type WebSocket from 'ws';
import { isHandle } from '../../shared/address.ts';
import { isAccountAvatar, isEnvelope, isPublicIdentity, type DeliverResult, type Envelope, type PublicIdentity, type RemoteUser } from '../../shared/protocol.ts';
import { Limiter } from './push-service.ts';

export const MAILBOX_PATH = '/federation/mailbox';
export const MAILBOX_FILE = 'mailbox.json';
const AVATARS = 'mailbox-avatars';
/** One envelope through the free mailbox: files of 6 MB, twice base64, and some room. A booked relay has DELIVER_MAX. */
export const MAILBOX_ENVELOPE_MAX = 12 * 1024 * 1024;
export const MAILBOX_FILES_MAX = 6 * 1024 * 1024;
/** Accounts of guests in the federation's eyes: account ids never contain a colon. */
const PREFIX = 'mailbox:';
const HELLO_MS = 10_000;
/** How long a guest may take to say whether a machine took an envelope. */
const TAKEN_MS = 20_000;
/** What may wait in a guest's connection: strangers must not fill it. */
const MAX_BUFFERED = 32 * 1024 * 1024;
/**
 * Envelopes held in memory until the other end took them, of one guest and of all together: beyond it they come later,
 * or a few guests with large files and a slow receiver would use up the container.
 */
const MAX_CARRIED_EACH = 32 * 1024 * 1024;
const MAX_CARRIED = 128 * 1024 * 1024;
const MAX_GUESTS = 5000;
const MAX_GUESTS_PER_IP = 20;
const MAX_NAMES = 5;
const MAX_NAMES_BOOKED = 200;
const DAY_MS = 24 * 60 * 60_000;

/** Names that would look like the publisher, or like a service. Hyphens, dots and digits around them do not help. */
const RESERVED = ['abuse', 'account', 'accounts', 'admin', 'administrator', 'anthropic', 'app', 'apple', 'billing', 'bot', 'chat', 'claude', 'contact', 'flowdesk', 'google', 'help', 'helpdesk', 'hilfe', 'hostmaster',
    'info', 'kontakt', 'legal', 'mail', 'mailbox', 'main', 'marketing', 'moderator', 'news', 'noreply', 'notification', 'notifications', 'official', 'openai', 'openfolk', 'owner', 'payment', 'payments', 'postmaster', 'press', 'privacy',
    'relay', 'root', 'sales', 'security', 'service', 'shop', 'staff', 'status', 'support', 'system', 'team', 'user', 'webmaster', 'www'];
const plain = (name: string) => name.replace(/[^a-z]/g, '');
/** The publisher's own names in any longer one too: openfolk-support, claude.help. */
const isReserved = (name: string) => RESERVED.includes(plain(name)) || ['openfolk', 'flowdesk'].some((w) => plain(name).includes(w));

/** What a guest says about the person behind a name. */
export interface MailboxPerson {
    name: string;
    avatar?: string;
    identity: PublicIdentity;
}
export type ClaimError = 'invalid' | 'reserved' | 'taken' | 'limit' | 'recovery';

/** Guest -> mailbox; `ref` comes back with the answer. */
export type GuestFrame =
    /** `relay`: the public name of a booked relay, checked against the key that relay publishes. */
    | { type: 'hello'; v: 1; key: string; sig: string; relay?: string }
    | { type: 'claim'; ref: string; name: string; recovery?: string; person: MailboxPerson }
    | { type: 'person'; name: string; person: MailboxPerson }
    | { type: 'deliver'; ref: string; name: string; to: string; id: string; envelope: Envelope }
    | { type: 'lookup'; ref: string; address: string }
    | { type: 'taken'; ref: string; result: GuestTaken }
    /** Machines of these names are awake. */
    | { type: 'awake'; names: string[] };
export type GuestTaken = 'yes' | 'asleep' | 'busy' | 'refused';
export type MailboxFrame =
    | { type: 'challenge'; nonce: string }
    | { type: 'ready'; domain: string; names: string[]; filesMax: number }
    | { type: 'claimed'; ref: string; name: string; recovery?: string; error?: ClaimError }
    | { type: 'result'; ref: string; result: DeliverResult }
    | { type: 'user'; ref: string; user?: RemoteUser; error?: 'unknown' | 'unreachable' | 'unsupported' }
    | { type: 'inbound'; ref: string; name: string; from: string; id: string; envelope: Envelope }
    /** The relay `host` has a machine awake again for someone these names wrote to. */
    | { type: 'awake'; host: string; names: string[] };

/** What a guest signs: with the mailbox's name in it, or a false mailbox could pass its question on to the real one. */
export const mailboxProof = (host: string, nonce: string, key: string): Buffer => Buffer.from(['openfolk-mailbox-v1', host, nonce, key].join('\n'));

interface StoredName {
    /** The public key of the guest that holds the name. */
    guest: string;
    /** SHA-256 of the recovery code. */
    recovery: string;
    name: string;
    identity: PublicIdentity;
    created: string;
    seen: string;
}
interface Stored {
    names: Record<string, StoredName>;
    /** Names and guest keys that get nothing here any more; edited by hand, read on start. */
    blocked?: string[];
}

export interface MailboxDeps {
    dataDir: string;
    /** This relay's public name and the domain of its addresses; null while it has none. */
    host: () => string | null;
    domain: () => string | null;
    /** Relays under this domain are booked ones (MAILBOX_BOOKED). */
    booked?: string;
    /** The key the relay `host` publishes under its own name. */
    keyOf: (host: string) => Promise<string | null>;
    /** Whether an account of this relay itself goes by the name. */
    ownAccount: (name: string) => boolean;
    deliver: (name: string, to: string, id: string, envelope: Envelope) => Promise<DeliverResult>;
    lookup: (address: string) => Promise<RemoteUser | 'unknown' | 'unreachable' | 'unsupported'>;
    /** A machine behind the account (`mailbox:<name>`) is awake. */
    awake: (account: string) => void;
    log: (text: string) => void;
    now?: () => number;
}

interface Guest {
    ws: WebSocket;
    key: string;
    ip: string;
    booked: boolean;
    /** Bytes on their way from or to it (MAX_CARRIED_EACH). */
    carried: number;
}

/** The connection as relay.ts hands it over; `trusted`: it has a name now, so it may send more than a few kB. */
export interface GuestConnection {
    ws: WebSocket;
    ip: string;
    trusted: () => void;
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** Letters and digits that are not mixed up when copied by hand; 100 bits in groups of five. */
function newRecovery(): string {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return [...randomBytes(20)].map((b, i) => (i && i % 5 === 0 ? '-' : '') + letters[b & 31]).join('');
}
const plainCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export class Mailbox {
    private d: MailboxDeps;
    private state: Stored = { names: {} };
    private file: string;
    private now: () => number;
    /** By key: one connection per guest. */
    private guests = new Map<string, Guest>();
    private perIp = new Map<string, number>();
    private taken = new Map<string, { guest: Guest; done: (r: GuestTaken) => void }>();
    private refs = 0;
    private carried = 0;
    private newNames: Limiter;
    private recoveries: Limiter;
    private checks: Limiter;
    private sending: Limiter;
    private lookups: Limiter;

    constructor(deps: MailboxDeps) {
        this.d = deps;
        this.now = deps.now ?? Date.now;
        this.file = path.join(deps.dataDir, MAILBOX_FILE);
        try {
            const s = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Stored;
            this.state = { names: s.names ?? {}, ...(s.blocked ? { blocked: s.blocked } : {}) };
        } catch (e) {
            // A damaged directory must not start empty: every name would be free again
            if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`${this.file} cannot be read: ${(e as Error).message}`, { cause: e });
        }
        this.newNames = new Limiter([{ ms: DAY_MS, max: 3 }], this.now);
        this.recoveries = new Limiter([{ ms: DAY_MS, max: 10 }], this.now);
        this.checks = new Limiter([{ ms: 60_000, max: 20 }], this.now);
        // acknowledgements, likes and read receipts are envelopes too: a lively chat makes several per message
        this.sending = new Limiter([{ ms: 60 * 60_000, max: 300 }, { ms: DAY_MS, max: 3000 }], this.now);
        this.lookups = new Limiter([{ ms: 60 * 60_000, max: 120 }], this.now);
    }

    private save(): void {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        const tmp = this.file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(this.state), { mode: 0o600 });
        fs.renameSync(tmp, this.file);
    }

    private avatarFile = (name: string) => path.join(this.d.dataDir, AVATARS, `u-${name}`);

    private avatar(name: string): string | undefined {
        try {
            const a = fs.readFileSync(this.avatarFile(name), 'utf8');
            return isAccountAvatar(a) ? a : undefined;
        } catch {
            return undefined;
        }
    }

    private blocked = (what: string) => this.state.blocked?.includes(what) ?? false;
    private entry = (name: string): StoredName | undefined => (Object.hasOwn(this.state.names, name) ? this.state.names[name] : undefined);

    // ------------------------------------------------------------------ for the federation

    static isGuest = (account: string): boolean => account.startsWith(PREFIX);

    /** The person behind a name, as Accounts.federationUser says it for an account of this relay. */
    user(handle: string): { account: string; handle: string; name: string; avatar?: string; identity: PublicIdentity } | null {
        const n = this.entry(handle);
        if (!n || this.blocked(handle) || this.blocked(n.guest)) return null;
        const avatar = this.avatar(handle);
        return { account: PREFIX + handle, handle, name: n.name, ...(avatar ? { avatar } : {}), identity: n.identity };
    }

    /** Runs `pass` with the envelope counted as held in memory; `full` if there is no room for it now. */
    private async carry<T>(guest: Guest, envelope: Envelope, full: T, pass: () => Promise<T>): Promise<T> {
        const size = envelope.data.length;
        if (guest.carried + size > MAX_CARRIED_EACH || this.carried + size > MAX_CARRIED) return full;
        guest.carried += size;
        this.carried += size;
        try {
            return await pass();
        } finally {
            guest.carried -= size;
            this.carried -= size;
        }
    }

    /** An envelope for a name: handed over only once the guest says that a machine took it. */
    async toGuest(account: string, from: string, id: string, envelope: Envelope): Promise<boolean | 'busy' | 'refused'> {
        const name = account.slice(PREFIX.length);
        const guest = this.guests.get(this.entry(name)?.guest ?? '');
        if (!guest) return false;
        if (!guest.booked && envelope.data.length > MAILBOX_ENVELOPE_MAX) return 'refused';
        if (guest.ws.bufferedAmount > MAX_BUFFERED) return 'busy';
        const ref = String(++this.refs);
        const r = await this.carry<GuestTaken>(guest, envelope, 'busy', () => new Promise((resolve) => {
            const done = (x: GuestTaken) => {
                clearTimeout(timer);
                this.taken.delete(ref);
                resolve(x);
            };
            const timer = setTimeout(() => done('asleep'), TAKEN_MS);
            this.taken.set(ref, { guest, done });
            this.send(guest.ws, { type: 'inbound', ref, name, from, id, envelope });
        }));
        return r === 'yes' ? true : r === 'asleep' ? false : r;
    }

    /** The relay `host` has a machine awake again: the guests whose names wrote there hear of it. */
    remoteAwake(host: string, accounts: string[]): void {
        const byGuest = new Map<Guest, string[]>();
        for (const name of accounts.map((a) => a.slice(PREFIX.length))) {
            const g = this.guests.get(this.entry(name)?.guest ?? '');
            if (g) byGuest.set(g, [...(byGuest.get(g) ?? []), name]);
        }
        for (const [g, names] of byGuest) this.send(g.ws, { type: 'awake', host, names });
    }

    // ------------------------------------------------------------------ guests

    private send(ws: WebSocket, frame: MailboxFrame): void {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(frame));
    }

    /** A new connection: nothing but the greeting counts before the signature. */
    connect(c: GuestConnection): void {
        const { ws, ip } = c;
        const host = this.d.host();
        const here = this.perIp.get(ip) ?? 0;
        if (!host || here >= MAX_GUESTS_PER_IP || this.guests.size >= MAX_GUESTS) {
            ws.close(4013, 'Try again later');
            return;
        }
        this.perIp.set(ip, here + 1);
        const nonce = randomBytes(24).toString('base64url');
        const timer = setTimeout(() => ws.close(4001, 'No greeting'), HELLO_MS);
        let guest: Guest | null = null;
        let greeted = false;
        ws.on('error', () => undefined);
        ws.on('close', () => {
            clearTimeout(timer);
            const left = (this.perIp.get(ip) ?? 1) - 1;
            if (left > 0) this.perIp.set(ip, left);
            else this.perIp.delete(ip);
            if (!guest) return;
            if (this.guests.get(guest.key) === guest) this.guests.delete(guest.key);
            for (const t of this.taken.values()) if (t.guest === guest) t.done('asleep');
        });
        ws.on('message', (raw) => {
            let f: GuestFrame;
            try {
                f = JSON.parse(raw.toString()) as GuestFrame;
            } catch {
                ws.close(4002, 'Not understood');
                return;
            }
            if (guest) {
                void this.frame(guest, f, c.trusted).catch((e: Error) => this.d.log(`Mailbox: frame failed: ${e.message}`));
                return;
            }
            if (greeted) return;
            greeted = true;
            void this.greet(ws, ip, host, nonce, f).then((g) => {
                clearTimeout(timer);
                if (!g) {
                    ws.close(4003, 'Not accepted');
                    return;
                }
                if (ws.readyState !== ws.OPEN) return;
                // the same relay again: its old connection is dead or about to be
                this.guests.get(g.key)?.ws.close(4000, 'Connected again');
                guest = g;
                this.guests.set(g.key, g);
                const names = this.namesOf(g.key);
                if (names.length) c.trusted();
                this.seen(names);
                this.send(ws, { type: 'ready', domain: this.d.domain() ?? host, names, filesMax: g.booked ? 2 * MAILBOX_FILES_MAX : MAILBOX_FILES_MAX });
            }).catch(() => ws.close(4003, 'Not accepted'));
        });
        this.send(ws, { type: 'challenge', nonce });
    }

    private async greet(ws: WebSocket, ip: string, host: string, nonce: string, f: GuestFrame): Promise<Guest | null> {
        if (f?.type !== 'hello' || typeof f.key !== 'string' || f.key.length > 200 || typeof f.sig !== 'string' || f.sig.length > 200) return null;
        let key: ReturnType<typeof createPublicKey>;
        try {
            key = createPublicKey({ key: Buffer.from(f.key, 'base64'), format: 'der', type: 'spki' });
            if (key.asymmetricKeyType !== 'ed25519' || !verify(null, mailboxProof(host, nonce, f.key), key, Buffer.from(f.sig, 'base64'))) return null;
        } catch {
            return null;
        }
        // one spelling per key: base64 can be written in several ways, and names hang on it
        const id = key.export({ type: 'spki', format: 'der' }).toString('base64');
        if (this.blocked(id)) return null;
        const relay = typeof f.relay === 'string' ? f.relay.toLowerCase() : '';
        const booked = !!relay && !!this.d.booked && relay.endsWith('.' + this.d.booked) && (await this.d.keyOf(relay).catch(() => null)) === id;
        return { ws, key: id, ip, booked, carried: 0 };
    }

    private namesOf = (key: string): string[] => Object.keys(this.state.names).filter((n) => this.state.names[n].guest === key);

    /** When a name was last in use, for whoever runs the mailbox; written at most once a day. */
    private seen(names: string[]): void {
        const now = this.now();
        const old = names.filter((n) => now - Date.parse(this.state.names[n].seen) > DAY_MS);
        for (const n of old) this.state.names[n].seen = new Date(now).toISOString();
        if (old.length) this.save();
    }

    private async frame(g: Guest, f: GuestFrame, trusted: () => void): Promise<void> {
        const holds = (name: unknown): name is string => typeof name === 'string' && this.entry(name)?.guest === g.key && !this.blocked(name);
        if (!f || typeof f !== 'object') return;
        const ref = 'ref' in f && typeof f.ref === 'string' ? f.ref.slice(0, 64) : '';
        switch (f.type) {
            case 'claim': {
                const name = typeof f.name === 'string' ? f.name.trim().toLowerCase() : '';
                const r = this.claim(g, name, f.recovery, f.person);
                if (!('error' in r)) trusted();
                this.send(g.ws, { type: 'claimed', ref, name, ...r });
                return;
            }
            case 'person':
                if (holds(f.name) && this.setPerson(f.name, f.person)) this.save();
                return;
            case 'deliver': {
                const answer = (result: DeliverResult) => this.send(g.ws, { type: 'result', ref, result });
                if (!holds(f.name) || typeof f.to !== 'string' || f.to.length > 300 || typeof f.id !== 'string' || !f.id || f.id.length > 64 || !isEnvelope(f.envelope)) return answer('refused');
                if (!g.booked && f.envelope.data.length > MAILBOX_ENVELOPE_MAX) return answer('refused');
                // over the limit is "later" to the sender's outbox, never "no"
                if (!g.booked && !this.sending.take(f.name)) return answer('unreachable');
                return answer(await this.carry<DeliverResult>(g, f.envelope, 'unreachable', () => this.d.deliver(f.name, f.to, f.id, f.envelope)));
            }
            case 'lookup': {
                const u = typeof f.address !== 'string' || f.address.length > 300 ? 'unknown' : !g.booked && !this.lookups.take(g.key) ? 'unreachable' : await this.d.lookup(f.address);
                this.send(g.ws, typeof u === 'string' ? { type: 'user', ref, error: u } : { type: 'user', ref, user: u });
                return;
            }
            case 'taken': {
                const t = this.taken.get(ref);
                if (t?.guest === g) t.done(['yes', 'busy', 'refused'].includes(f.result) ? f.result : 'asleep');
                return;
            }
            case 'awake':
                if (Array.isArray(f.names)) for (const n of new Set(f.names.slice(0, MAX_NAMES_BOOKED))) if (holds(n)) this.d.awake(PREFIX + n);
                return;
            default:
                return;
        }
    }

    /** Takes over what a guest says about a person; false if it is not valid. */
    private setPerson(name: string, p: MailboxPerson): boolean {
        const n = this.entry(name);
        if (!n || !p || typeof p.name !== 'string' || !isPublicIdentity(p.identity)) return false;
        n.name = p.name.trim().slice(0, 60) || name;
        n.identity = { v: 1, sign: p.identity.sign, agree: p.identity.agree };
        const file = this.avatarFile(name);
        if (isAccountAvatar(p.avatar)) {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, p.avatar!, { mode: 0o600 });
        } else fs.rmSync(file, { force: true });
        return true;
    }

    /** A name for a guest: a free one, its own again, or someone's with the recovery code (a new computer). */
    private claim(g: Guest, name: string, recovery: unknown, person: MailboxPerson): { recovery?: string } | { error: ClaimError } {
        if (!isHandle(name) || name.length < 3 || !person || typeof person.name !== 'string' || !isPublicIdentity(person.identity)) return { error: 'invalid' };
        if (!this.checks.take(g.ip)) return { error: 'limit' };
        const known = this.entry(name);
        const now = new Date(this.now()).toISOString();
        if (known) {
            if (this.blocked(name)) return { error: 'taken' };
            if (known.guest === g.key) {
                this.setPerson(name, person);
                this.save();
                return {};
            }
            const code = typeof recovery === 'string' ? plainCode(recovery) : '';
            if (!code) return { error: 'taken' };
            if (!this.recoveries.take(g.ip)) return { error: 'limit' };
            if (!timingSafeEqual(Buffer.from(sha(code)), Buffer.from(known.recovery))) return { error: 'recovery' };
            known.guest = g.key;
        } else {
            if (isReserved(name) || this.blocked(name)) return { error: 'reserved' };
            if (this.d.ownAccount(name)) return { error: 'taken' };
            if (this.namesOf(g.key).length >= (g.booked ? MAX_NAMES_BOOKED : MAX_NAMES) || (!g.booked && !this.newNames.take(g.ip))) return { error: 'limit' };
            this.state.names[name] = { guest: g.key, recovery: '', name, identity: person.identity, created: now, seen: now };
            this.d.log('Mailbox: a name was given out');
        }
        // a code counts once: whoever saw the old one gets nowhere with it
        const fresh = newRecovery();
        this.state.names[name].recovery = sha(plainCode(fresh));
        this.setPerson(name, person);
        this.save();
        return { recovery: fresh };
    }
}
