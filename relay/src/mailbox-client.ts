// The other end of the mailbox (mailbox.ts): a relay without a public name, such as the one inside the desktop app,
// keeps a connection to a mailbox and gets addresses there for its accounts. A booked relay (*.relay.openfolk.app) does
// the same for the short address and stays reachable under its own.
//
// Nothing connects before an account of this relay has chosen a user name: until then the publisher's server learns
// nothing of this installation. The recovery code stays in this relay's data folder, readable for the account only.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import type { DeliverResult, Envelope, RemoteUser } from '../../shared/protocol.ts';
import { DELIVER_MAX } from './federation.ts';
import { MAILBOX_PATH, mailboxProof, type ClaimError, type GuestFrame, type GuestTaken, type MailboxFrame, type MailboxPerson } from './mailbox.ts';

export const MAILBOX_CLIENT_FILE = 'mailbox-names.json';
const RETRY_MS = 2000;
const RETRY_MAX_MS = 5 * 60_000;
/** The mailbox pings every 30 s; without one for this long the connection is dead (a laptop that slept). */
const SILENT_MS = 100_000;
const ANSWER_MS = 70_000;
const CONNECT_MS = 15_000;

interface StoredName {
    name: string;
    recovery?: string;
    /** The user switched it off: the name stays theirs, nothing connects for it. */
    off?: boolean;
}
interface Stored {
    /** The mailbox the names belong to; another one configured later starts without names. */
    host: string;
    names: Record<string, StoredName>;
}

export interface MailboxClientDeps {
    dataDir: string;
    /** Host name of the mailbox. */
    host: string;
    /** Tests: ws instead of wss. */
    insecure?: boolean;
    /** False while the admin has chats across relays switched off. */
    enabled: () => boolean;
    publicKey: () => string;
    sign: (data: Buffer) => string;
    /** This relay's own public name if it is a booked one. */
    booked: () => string | null;
    /** What the mailbox tells others about an account; null while it may have no address or its backend sent no keys. */
    person: (account: string) => MailboxPerson | null;
    toAccount: (account: string, from: string, id: string, envelope: Envelope) => boolean | 'busy' | 'refused';
    /** Whether a machine of the account is connected. */
    online: (account: string) => boolean;
    awake: (host: string, accounts: string[]) => void;
    /** Addresses, connection or limits changed. */
    changed: () => void;
    log: (text: string) => void;
}

export class MailboxClient {
    private d: MailboxClientDeps;
    private file: string;
    private state: Stored;
    private ws: WebSocket | null = null;
    private ready = false;
    private domain: string;
    private filesMax: number | null = null;
    private held = new Set<string>();
    private tries = 0;
    private timer: NodeJS.Timeout | undefined;
    private silent: NodeJS.Timeout | undefined;
    private closed = false;
    private answers = new Map<string, (f: MailboxFrame | null) => void>();
    private whenReady: ((ok: boolean) => void)[] = [];
    /** What the mailbox was last told per account, so a change of something else sends nothing. */
    private told = new Map<string, string>();

    constructor(deps: MailboxClientDeps) {
        this.d = deps;
        this.domain = deps.host;
        this.file = path.join(deps.dataDir, MAILBOX_CLIENT_FILE);
        let stored: Stored | null = null;
        try {
            stored = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Stored;
        } catch {
            // no name yet
        }
        this.state = stored?.host === deps.host && stored.names ? stored : { host: deps.host, names: {} };
    }

    private save(): void {
        const tmp = this.file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
        fs.renameSync(tmp, this.file);
    }

    private active = (): [string, StoredName][] => (this.d.enabled() ? Object.entries(this.state.names).filter(([account, n]) => !n.off && this.d.person(account)) : []);

    /** Connects if a name needs it, and lets go if none does (start, a switch, an account deleted). */
    refresh(): void {
        if (this.closed) return;
        if (!this.active().length && !this.whenReady.length) this.drop();
        else if (!this.ws && !this.timer) this.connect();
    }

    close(): void {
        this.closed = true;
        this.drop();
    }

    private drop(): void {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.tries = 0;
        const ws = this.ws;
        if (!ws) return;
        // gone at once, not when the other end has answered: a name asked for right after needs a new connection
        this.lost(ws);
        ws.close(1000);
    }

    // ------------------------------------------------------------------ state of an account

    /** The account's address here; null without a name or switched off. */
    addressOf(account: string): string | null {
        const n = this.state.names[account];
        return n && !n.off && this.d.enabled() && this.d.person(account) ? `${n.name}@${this.domain}` : null;
    }

    addresses(): Record<string, string> {
        return Object.fromEntries(this.active().map(([account, n]) => [account, `${n.name}@${this.domain}`]));
    }

    get limit(): number | null {
        return this.active().length ? this.filesMax : null;
    }

    stateOf(account: string): { host: string; name?: string; recovery?: string; on: boolean; connected: boolean } {
        const n = this.state.names[account];
        return { host: this.domain, ...(n ? { name: n.name, ...(n.recovery ? { recovery: n.recovery } : {}) } : {}), on: !!n && !n.off, connected: this.ready && (!n || this.held.has(n.name)) };
    }

    private accountOf = (name: string): string | undefined => this.active().find(([, n]) => n.name === name)?.[0];

    // ------------------------------------------------------------------ connection

    private connect(): void {
        this.timer = undefined;
        const ws = new WebSocket(`${this.d.insecure ? 'ws' : 'wss'}://${this.d.host}${MAILBOX_PATH}`, { handshakeTimeout: CONNECT_MS, maxPayload: DELIVER_MAX + 1024 * 1024 });
        this.ws = ws;
        const alive = () => {
            clearTimeout(this.silent);
            this.silent = setTimeout(() => ws.terminate(), SILENT_MS);
            this.silent.unref();
        };
        ws.on('open', alive);
        ws.on('ping', alive);
        ws.on('error', () => undefined);
        ws.on('close', () => this.lost(ws));
        ws.on('message', (raw) => {
            if (this.ws !== ws) return;
            alive();
            try {
                this.frame(ws, JSON.parse(raw.toString()) as MailboxFrame);
            } catch (e) {
                this.d.log(`Mailbox: frame not understood (${(e as Error).message})`);
            }
        });
    }

    private lost(ws: WebSocket): void {
        if (this.ws !== ws) return;
        clearTimeout(this.silent);
        const was = this.ready;
        this.ws = null;
        this.ready = false;
        this.held.clear();
        this.told.clear();
        for (const done of this.answers.values()) done(null);
        for (const w of this.whenReady.splice(0)) w(false);
        if (was) {
            this.d.log(`Mailbox: connection to ${this.d.host} closed`);
            this.d.changed();
        }
        if (this.closed || !this.active().length) return;
        const wait = Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** this.tries++) * (0.75 + Math.random() / 2);
        this.timer = setTimeout(() => this.connect(), wait);
        this.timer.unref();
    }

    private send(f: GuestFrame): boolean {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
        this.ws.send(JSON.stringify(f));
        return true;
    }

    /** Sends a frame with a `ref` and waits for its answer; null when none came. */
    private ask(make: (ref: string) => GuestFrame): Promise<MailboxFrame | null> {
        const ref = randomUUID();
        return new Promise((resolve) => {
            const done = (f: MailboxFrame | null) => {
                clearTimeout(timer);
                this.answers.delete(ref);
                resolve(f);
            };
            const timer = setTimeout(() => done(null), ANSWER_MS);
            timer.unref();
            this.answers.set(ref, done);
            if (!this.ready || !this.send(make(ref))) done(null);
        });
    }

    private frame(ws: WebSocket, f: MailboxFrame): void {
        switch (f.type) {
            case 'challenge': {
                const key = this.d.publicKey();
                const relay = this.d.booked();
                this.send({ type: 'hello', v: 1, key, sig: this.d.sign(mailboxProof(this.d.host, String(f.nonce).slice(0, 100), key)), ...(relay ? { relay } : {}) });
                return;
            }
            case 'ready': {
                this.ready = true;
                this.tries = 0;
                this.domain = String(f.domain).toLowerCase();
                this.filesMax = Number.isFinite(f.filesMax) ? f.filesMax : null;
                this.held = new Set(f.names);
                this.d.log(`Mailbox: connected to ${this.d.host}`);
                for (const w of this.whenReady.splice(0)) w(true);
                for (const [account, n] of this.active()) {
                    // someone took the name over with its recovery code: another computer of the same person
                    if (!this.held.has(n.name)) this.d.log(`Mailbox: the name of account ${account} is used by another relay now`);
                    this.tell(account);
                }
                const awake = this.active().filter(([account]) => this.d.online(account));
                if (awake.length) this.send({ type: 'awake', names: awake.map(([, n]) => n.name) });
                // what could not go out while there was no connection
                this.d.awake(this.d.host, this.active().map(([account]) => account));
                this.d.changed();
                return;
            }
            case 'inbound': {
                const account = this.accountOf(f.name);
                const r = account ? this.d.toAccount(account, f.from, f.id, f.envelope) : false;
                const result: GuestTaken = r === true ? 'yes' : r === false ? 'asleep' : r;
                if (ws === this.ws) this.send({ type: 'taken', ref: f.ref, result });
                return;
            }
            case 'awake': {
                const accounts = f.names.map(this.accountOf).filter((a): a is string => !!a);
                if (accounts.length) this.d.awake(String(f.host), accounts);
                return;
            }
            default:
                this.answers.get(f.ref)?.(f);
        }
    }

    // ------------------------------------------------------------------ what the relay does with it

    /** Name, picture or keys of an account may have changed: the mailbox hears it, once. */
    tell(account: string): void {
        const n = this.state.names[account];
        const person = this.d.person(account);
        if (!n || n.off || !person || !this.ready || !this.held.has(n.name)) return;
        const key = JSON.stringify(person);
        if (this.told.get(account) === key) return;
        if (this.send({ type: 'person', name: n.name, person })) this.told.set(account, key);
    }

    /** A machine of the account is awake. */
    accountAwake(account: string): void {
        const n = this.state.names[account];
        if (n && !n.off && this.ready) this.send({ type: 'awake', names: [n.name] });
    }

    /** An envelope from one of this relay's accounts. */
    async deliver(account: string, to: string, id: string, envelope: Envelope): Promise<DeliverResult> {
        const n = this.state.names[account];
        if (!n || n.off || envelope.from !== `${n.name}@${this.domain}`) return 'refused';
        const f = await this.ask((ref) => ({ type: 'deliver', ref, name: n.name, to, id, envelope }));
        return f?.type === 'result' ? f.result : 'unreachable';
    }

    /** A person elsewhere, asked by the mailbox, so the other relay does not see where this one is. */
    async lookup(address: string): Promise<RemoteUser | 'unknown' | 'unreachable' | 'unsupported'> {
        const f = await this.ask((ref) => ({ type: 'lookup', ref, address }));
        return f?.type === 'user' ? f.user ?? f.error ?? 'unknown' : 'unreachable';
    }

    /** The account takes a name; connects first if this is the first one. */
    async claim(account: string, name: string, recovery?: string): Promise<'ok' | ClaimError | 'offline' | 'not_ready'> {
        const person = this.d.person(account);
        if (!person) return 'not_ready';
        // one name for good: another one would be a new person to everyone who knows this one
        const own = this.state.names[account];
        if (own && own.name !== name) return 'invalid';
        if (!this.ready) {
            const up = await new Promise<boolean>((resolve) => {
                const timer = setTimeout(() => {
                    this.whenReady = this.whenReady.filter((w) => w !== done);
                    done(false);
                }, CONNECT_MS + 5000);
                timer.unref();
                const done = (ok: boolean) => {
                    clearTimeout(timer);
                    resolve(ok);
                };
                this.whenReady.push(done);
                // the user waits for the answer: no pause from earlier failures
                clearTimeout(this.timer);
                this.timer = undefined;
                this.refresh();
            });
            if (!up) return 'offline';
        }
        const f = await this.ask((ref) => ({ type: 'claim', ref, name, ...(recovery ? { recovery } : {}), person }));
        if (f?.type !== 'claimed') return 'offline';
        if (f.error) {
            // a connection opened only for this question
            this.refresh();
            return f.error;
        }
        const code = f.recovery ?? own?.recovery;
        this.state.names[account] = { name: f.name, ...(code ? { recovery: code } : {}) };
        this.held.add(f.name);
        this.save();
        this.d.changed();
        return 'ok';
    }

    /** Off: no address and no connection for the account; its name waits for it. */
    set(account: string, on: boolean): void {
        const n = this.state.names[account];
        if (!n) return;
        if (on) delete n.off;
        else n.off = true;
        this.save();
        this.told.delete(account);
        this.refresh();
        this.tell(account);
        this.d.changed();
    }

    /** The account is deleted; its name stays taken at the mailbox. */
    forget(account: string): void {
        if (!this.state.names[account]) return;
        delete this.state.names[account];
        this.save();
        this.refresh();
    }
}
