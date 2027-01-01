// The bridge between relays (chats across relays, docs/internals/federation.md). A relay signs every call to another
// relay with a key of its own; the other one fetches that key from the calling relay's host name over https, so TLS
// and DNS say whose it is (as DKIM does for mail). The relay stays dumb: it passes envelopes it cannot open from a
// backend to the other relay and from the other relay to a backend, and keeps none. If no machine of the receiver is
// awake it only remembers, in memory, which relay knocked for which account, and tells it when one is back.
//
// Reachable by anyone: every way in checks the signature first, before the body is even read, then the block list and
// the limits, and whatever a stranger names (a host, a domain) is fetched through safe-request.ts only.

import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { formatAddress, isPublicHost, parseAddress } from '../../shared/address.ts';
import { isEnvelope, isPublicIdentity, type DeliverResult, type Envelope, type PublicIdentity, type RelayDocument, type RemoteUser } from '../../shared/protocol.ts';
import { Limiter } from './push-service.ts';
import { safeRequest, type SafeOptions, type SafeResponse } from './safe-request.ts';
import { RELAY_VERSION } from './version.ts';

export const FEDERATION_FILE = 'federation.json';
const VERSIONS = [1];
/** A signature counts this long, so a recorded call cannot be sent again later. */
const SKEW_MS = 5 * 60_000;
/** One envelope with its files (REMOTE_FILES_MAX of 12 MB, twice base64) */
export const DELIVER_MAX = 24 * 1024 * 1024;
/** Bodies being read at the same time, all relays together and one of them; none holds its place longer than READ_MS. */
const MAX_READING = 8;
const MAX_READING_EACH = 2;
const READ_MS = 60_000;
const CACHE_MS = 60 * 60_000;
/** What was not there is asked for again sooner: a relay or domain may just be being set up. */
const MISS_MS = 60_000;
const KNOCK_MS = 7 * 24 * 60 * 60_000;
const MAX_KNOCKS = 5000;
const MAX_CACHED = 2000;
const MAX_BLOCKED = 500;

interface Stored {
    key: { publicKey: string; privateKey: string };
    /** Learned from a device that signed in; RELAY_PUBLIC_HOST goes first. */
    host?: string;
    domain?: string;
    /** Missing = on */
    enabled?: boolean;
    blocked?: string[];
}

export interface FederationDeps {
    dataDir: string;
    /** RELAY_PUBLIC_HOST */
    host?: string;
    /** FEDERATION=off */
    off?: boolean;
    /** Tests: http and this machine count as other relays. */
    insecure?: boolean;
    log: (text: string) => void;
    /** The account behind a handle, if it may be written to from other relays and its backend told its keys. */
    user: (handle: string) => { account: string; handle: string; name: string; avatar?: string; identity?: PublicIdentity } | null;
    /** Hands an envelope to an awake machine of the account; false if none is, 'busy' if it still has too much to read. */
    toAccount: (account: string, from: string, id: string, envelope: Envelope) => Handed | Promise<Handed>;
    /** A mailbox (mailbox.ts): its names belong to different people, who write to each other through it as well. */
    mailbox?: boolean;
    /** The relay `host` has a machine awake again for someone these accounts wrote to. */
    awake: (host: string, accounts: string[]) => void;
    request?: (address: string, o?: SafeOptions) => Promise<SafeResponse>;
}

export interface FederationStatus {
    enabled: boolean;
    host: string | null;
    domain: string | null;
    blocked: string[];
}

type Handed = boolean | 'busy' | 'refused';
type Answer = { status: number; body: Record<string, unknown> };
type Headers = Record<string, string | string[] | undefined>;

/** Names of strangers land in lists and pushes: no control characters, none that turn the reading direction around. */
const cleanName = (s: string) => s.replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
const digest = (body: Buffer) => createHash('sha256').update(body).digest('base64');
/** A map that grows with what strangers send keeps the newest. */
const keep = <V>(map: Map<string, V>, key: string, value: V, max: number) => {
    map.delete(key);
    map.set(key, value);
    if (map.size > max) map.delete(map.keys().next().value!);
};

export class Federation {
    readonly deps: FederationDeps;
    private state: Stored;
    private file: string;
    private request: (address: string, o?: SafeOptions) => Promise<SafeResponse>;
    /** Other relays' documents and where domains point, each for an hour. */
    private relays = new Map<string, { doc: RelayDocument; at: number }>();
    private domains = new Map<string, { host: string | null; at: number }>();
    /** Relay host -> accounts here it has an envelope for, with the time; memory only. */
    private knocks = new Map<string, Map<string, number>>();
    /** Relay host -> accounts here whose envelopes found nobody awake there; memory only (a backend tries again anyway). */
    private waiting = new Map<string, Set<string>>();
    /** Hosts that lately showed no key, so bad calls in their name do not make this relay ask them over and over. */
    private misses = new Map<string, number>();
    private reading: string[] = [];
    private perRelay = new Limiter([{ ms: 60_000, max: 300 }]);
    /** Calls in the name of relays not known yet: each makes this relay fetch a key. */
    private perStranger = new Limiter([{ ms: 60_000, max: 30 }]);
    private perSender = new Limiter([{ ms: 60_000, max: 20 }]);
    private perReader = new Limiter([{ ms: 60_000, max: 120 }]);

    constructor(deps: FederationDeps) {
        this.deps = deps;
        this.request = deps.request ?? ((address, o) => safeRequest(address, { ...o, insecure: deps.insecure }));
        this.file = path.join(deps.dataDir, FEDERATION_FILE);
        let stored: Stored | null = null;
        try {
            stored = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Stored;
        } catch {
            // first start
        }
        if (stored?.key?.privateKey) this.state = stored;
        else {
            const k = generateKeyPairSync('ed25519');
            this.state = { key: { publicKey: k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), privateKey: k.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') } };
            this.save();
        }
    }

    private save(): void {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        const tmp = this.file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
        fs.renameSync(tmp, this.file);
    }

    /** A name other relays may go by. No low port but https: this relay is not to be sent to other services. */
    private okHost = (h: string) => {
        if (this.deps.insecure) return /^[a-z0-9.-]+(:\d{1,5})?$/.test(h);
        const port = Number(h.split(':')[1] ?? 443);
        return isPublicHost(h) && (port === 443 || (port >= 1024 && port <= 65_535));
    };

    /** The name other relays reach this one under; null = no chats across relays. */
    get host(): string | null {
        if (this.deps.off || this.state.enabled === false) return null;
        const h = (this.deps.host || this.state.host || '').toLowerCase();
        return h && this.okHost(h) ? h : null;
    }

    /** Not switched off, whether or not the relay has a public name. */
    get enabled(): boolean {
        return !this.deps.off && this.state.enabled !== false;
    }

    /** What stands behind the @ of this relay's addresses. */
    get addressDomain(): string | null {
        return this.host ? this.state.domain ?? this.host : null;
    }

    /**
     * A device signed in under this host name: the relay's public name, if it knows none yet. Only a signed-in device
     * counts (anybody can send a Host header), only https and only a name others can reach.
     */
    seenHost(host: string, https: boolean): boolean {
        const h = host.toLowerCase();
        if (this.deps.host || this.state.host || !https || !this.okHost(h)) return false;
        this.state.host = h;
        this.save();
        this.deps.log(`Chats across relays: this relay is reached as ${h}`);
        return true;
    }

    status(): FederationStatus {
        const h = (this.deps.host || this.state.host || '').toLowerCase();
        return { enabled: this.enabled, host: h || null, domain: this.state.domain ?? null, blocked: this.state.blocked ?? [] };
    }

    /** An admin's change. A domain counts only if its own file names this relay. */
    async set(change: { enabled?: boolean; domain?: string | null; blocked?: string[] }): Promise<'ok' | 'invalid' | 'domain_unverified'> {
        // everything is checked before anything changes
        const blocked = change.blocked && [...new Set(change.blocked.map((b) => b.trim().toLowerCase()).filter(Boolean))];
        if (blocked && (blocked.length > MAX_BLOCKED || !blocked.every((b) => this.okHost(b)))) return 'invalid';
        const host = (this.deps.host || this.state.host || '').toLowerCase();
        const domain = change.domain?.trim().toLowerCase();
        if (domain !== undefined) {
            if (!host || !this.okHost(domain)) return 'invalid';
            if (domain !== host && (await this.pointer(domain)) !== host) return 'domain_unverified';
        }
        if (blocked) this.state.blocked = blocked;
        if (change.enabled !== undefined) this.state.enabled = change.enabled;
        if (change.domain === null || (domain !== undefined && domain === host)) delete this.state.domain;
        else if (domain !== undefined) this.state.domain = domain;
        this.save();
        return 'ok';
    }

    /** Forgets what it learned about other relays (tests, and after an admin's change). */
    forget(): void {
        this.relays.clear();
        this.domains.clear();
        this.misses.clear();
    }

    relayDocument(): RelayDocument | null {
        const host = this.host;
        return host ? { v: VERSIONS, host, ...(this.state.domain ? { domain: this.state.domain } : {}), key: this.state.key.publicKey, software: `OpenFolk ${RELAY_VERSION}` } : null;
    }

    private userDocument(handle: string): RemoteUser | null {
        const u = this.deps.user(handle);
        const domain = this.addressDomain;
        if (!u || !domain || !isPublicIdentity(u.identity)) return null;
        return { address: `${u.handle}@${domain}`, name: u.name, ...(u.avatar ? { avatar: u.avatar } : {}), identity: u.identity };
    }

    // ------------------------------------------------------------------ signing

    get publicKey(): string {
        return this.state.key.publicKey;
    }

    sign(data: Buffer): string {
        return sign(null, data, createPrivateKey({ key: Buffer.from(this.state.key.privateKey, 'base64'), format: 'der', type: 'pkcs8' })).toString('base64');
    }

    /** The key a relay publishes under its own name, asked now: a mailbox checks a booked relay with it. */
    async keyOf(host: string): Promise<string | null> {
        return this.okHost(host) ? (await this.relayOf(host, true))?.key ?? null : null;
    }

    /** `to`: the relay a call is for, or that one could pass it on to a third in the caller's name. */
    private toSign(method: string, pathname: string, to: string, time: string, sum: string): Buffer {
        return Buffer.from(['openfolk-relay-v1', method, pathname, to, time, sum].join('\n'));
    }

    /** The headers of a call to the relay `to`. `now`: tests. */
    signature(method: string, pathname: string, body: Buffer, to: string, now = Date.now()): Record<string, string> {
        const time = String(now);
        return {
            'x-openfolk-relay': this.host ?? '', 'x-openfolk-time': time, 'x-openfolk-digest': digest(body),
            'x-openfolk-signature': this.sign(this.toSign(method, pathname, to, time, digest(body))),
        };
    }

    /** The relay that signed a call for this one, or null; the body has to match `x-openfolk-digest` afterwards. Its key comes from its own host name; a changed key is fetched once more. */
    private async signer(headers: Headers, method: string, pathname: string, ip: string): Promise<string | null> {
        const host = String(headers['x-openfolk-relay'] ?? '').toLowerCase();
        const time = String(headers['x-openfolk-time'] ?? '');
        const sig = String(headers['x-openfolk-signature'] ?? '');
        const sum = String(headers['x-openfolk-digest'] ?? '');
        const me = this.host;
        if (!me || !host || !this.okHost(host) || !/^\d{10,16}$/.test(time) || !sig || sig.length > 200 || !/^[A-Za-z0-9+/]{43}=$/.test(sum)) return null;
        if (Math.abs(Date.now() - Number(time)) > SKEW_MS) return null;
        const check = (doc: RelayDocument | null) => {
            if (!doc) return false;
            try {
                return verify(null, this.toSign(method, pathname, me, time, sum), createPublicKey({ key: Buffer.from(doc.key, 'base64'), format: 'der', type: 'spki' }), Buffer.from(sig, 'base64'));
            } catch {
                return false;
            }
        };
        const known = this.relays.get(host);
        const fresh = !!known && Date.now() - known.at < CACHE_MS;
        if (fresh && check(known.doc)) return host;
        // Not known, or set up anew with a new key: ask it, but not for every bad signature
        if (fresh && Date.now() - known.at < MISS_MS) return null;
        if (Date.now() - (this.misses.get(host) ?? 0) < MISS_MS || !this.perStranger.take(ip)) return null;
        const doc = await this.relayOf(host, true).catch(() => null);
        if (!doc) keep(this.misses, host, Date.now(), MAX_CACHED);
        return check(doc) ? host : null;
    }

    // ------------------------------------------------------------------ what other relays are

    private async json(address: string, o: SafeOptions = {}): Promise<{ status: number; body: Record<string, unknown> | null }> {
        const r = await this.request(address, o);
        try {
            const v: unknown = JSON.parse(r.body.toString('utf8'));
            return { status: r.status, body: v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null };
        } catch {
            return { status: r.status, body: null };
        }
    }

    private scheme = () => (this.deps.insecure ? 'http' : 'https');

    /** Another relay's document; null if it has none (a relay from before chats across relays, or no relay). Throws when unreachable. */
    private async relayOf(host: string, again = false): Promise<RelayDocument | null> {
        const cached = this.relays.get(host);
        if (!again && cached && Date.now() - cached.at < CACHE_MS) return cached.doc;
        const r = await this.json(`${this.scheme()}://${host}/.well-known/openfolk/relay`);
        const d = r.body as RelayDocument | null;
        if (r.status !== 200 || !d || d.host !== host || typeof d.key !== 'string' || d.key.length > 200 || !Array.isArray(d.v) || !d.v.includes(1)
            || (d.domain !== undefined && (typeof d.domain !== 'string' || !this.okHost(d.domain)))) return null;
        const doc: RelayDocument = { v: d.v.filter((n) => Number.isInteger(n)).slice(0, 10), host, ...(d.domain ? { domain: d.domain } : {}), key: d.key, software: String(d.software ?? '').slice(0, 60) };
        keep(this.relays, host, { doc, at: Date.now() }, MAX_CACHED);
        return doc;
    }

    /** The relay a domain's own file names, or null. */
    private async pointer(domain: string): Promise<string | null> {
        try {
            const r = await this.json(`${this.scheme()}://${domain}/.well-known/openfolk`);
            const host = r.status === 200 && typeof r.body?.relay === 'string' ? r.body.relay.toLowerCase() : '';
            return host && this.okHost(host) ? host : null;
        } catch {
            return null;
        }
    }

    /**
     * The relay behind the domain of an address: the one the domain points to, if that relay names the domain too
     * (or anyone could claim addresses on a relay that knows nothing of it), otherwise the domain itself if it is a
     * relay. Null if neither; throws when unreachable.
     */
    async resolve(domain: string): Promise<string | null> {
        const d = domain.toLowerCase();
        const cached = this.domains.get(d);
        if (cached && Date.now() - cached.at < (cached.host ? CACHE_MS : MISS_MS)) return cached.host;
        const pointed = await this.pointer(d);
        let host: string | null = null;
        if (pointed && pointed !== d) host = await this.names(pointed, d) ? pointed : null;
        else host = (await this.relayOf(d)) ? d : null;
        keep(this.domains, d, { host, at: Date.now() }, MAX_CACHED);
        return host;
    }

    /** Whether the relay `host` names the domain as its own; asked again when what is known is a minute old, it may be new. */
    private async names(host: string, domain: string): Promise<boolean> {
        if ((await this.relayOf(host))?.domain === domain) return true;
        return Date.now() - (this.relays.get(host)?.at ?? 0) > MISS_MS && (await this.relayOf(host, true))?.domain === domain;
    }

    /** A person on another relay, for a backend that adds a contact or gets a first message. */
    async lookup(address: string): Promise<RemoteUser | 'unknown' | 'unreachable' | 'unsupported'> {
        const a = parseAddress(address, this.deps.insecure);
        if (!a || !this.host) return 'unsupported';
        try {
            const host = await this.resolve(a.domain);
            if (!host) return 'unsupported';
            const r = await this.json(`${this.scheme()}://${host}/.well-known/openfolk/user/${encodeURIComponent(a.handle)}`);
            const u = r.body as RemoteUser | null;
            if (r.status !== 200 || !u || typeof u.name !== 'string' || !isPublicIdentity(u.identity)) return 'unknown';
            const named = typeof u.address === 'string' ? parseAddress(u.address, this.deps.insecure) : null;
            // the relay may name the person's address in its other spelling (domain or host), never one of another relay
            if (!named || (named.domain !== a.domain && (await this.resolve(named.domain)) !== host)) return 'unknown';
            const avatar = typeof u.avatar === 'string' && u.avatar.length <= 150_000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(u.avatar) ? u.avatar : undefined;
            return { address: formatAddress(named), name: cleanName(u.name) || named.handle, ...(avatar ? { avatar } : {}), identity: { v: 1, sign: u.identity.sign, agree: u.identity.agree } };
        } catch {
            return 'unreachable';
        }
    }

    // ------------------------------------------------------------------ out

    /** An envelope of this relay's account `fromHandle` to an address on another relay. */
    async deliver(fromHandle: string, to: string, id: string, envelope: Envelope): Promise<DeliverResult> {
        const target = parseAddress(to, this.deps.insecure);
        const domain = this.addressDomain;
        if (!target || !domain) return 'unsupported';
        const from = `${fromHandle}@${domain}`;
        if (envelope.from !== from && envelope.from !== `${fromHandle}@${this.host}`) return 'refused';
        try {
            const host = await this.resolve(target.domain);
            if (!host) return 'unsupported';
            if (host === this.host && this.deps.mailbox) return await this.within(fromHandle, target.handle, id, envelope);
            if (host === this.host || this.blocked(host) || this.blocked(target.domain)) return 'refused';
            const body = Buffer.from(JSON.stringify({ from: envelope.from, to, id, envelope }));
            if (body.length > DELIVER_MAX) return 'refused';
            const r = await this.json(`${this.scheme()}://${host}/federation/deliver`, {
                method: 'POST', body, timeoutMs: 60_000, headers: { 'content-type': 'application/json', ...this.signature('POST', '/federation/deliver', body, host) },
            });
            const result = r.body?.result;
            if (r.status === 200 && result === 'delivered') return 'delivered';
            if (r.status === 202 && result === 'asleep') {
                const account = this.deps.user(fromHandle)?.account;
                if (account) keep(this.waiting, host, (this.waiting.get(host) ?? new Set()).add(account), MAX_KNOCKS);
                return 'asleep';
            }
            if (result === 'refused' || r.status === 413) return 'refused';
            // also when that relay has too much to do right now (429, 503): the backend tries again later
            return r.status === 404 ? 'unsupported' : 'unreachable';
        } catch {
            return 'unreachable';
        }
    }

    /** From one name of a mailbox to another. */
    private async within(fromHandle: string, handle: string, id: string, envelope: Envelope): Promise<DeliverResult> {
        const sender = this.deps.user(fromHandle);
        const user = this.deps.user(handle);
        if (!sender || !user || !isPublicIdentity(user.identity) || envelope.id !== id) return 'refused';
        if (!this.perSender.take(envelope.from)) return 'unreachable';
        const handed = await this.deps.toAccount(user.account, envelope.from, id, envelope);
        if (handed === true) return 'delivered';
        if (handed) return handed === 'busy' ? 'unreachable' : 'refused';
        this.knocked(this.host!, user.account);
        keep(this.waiting, this.host!, (this.waiting.get(this.host!) ?? new Set()).add(sender.account), MAX_KNOCKS);
        return 'asleep';
    }

    /** The relay `host` has something for an account nobody is awake for. */
    private knocked(host: string, account: string): void {
        let accounts = this.knocks.get(host);
        if (!accounts) {
            accounts = new Map();
            keep(this.knocks, host, accounts, MAX_KNOCKS);
        }
        accounts.set(account, Date.now());
    }

    /** A machine of `account` is awake: the relays that knocked for it hear of it, once. */
    async accountAwake(account: string): Promise<void> {
        const now = Date.now();
        for (const [host, accounts] of this.knocks) {
            const since = accounts.get(account);
            if (since === undefined) continue;
            accounts.delete(account);
            if (!accounts.size) this.knocks.delete(host);
            if (now - since > KNOCK_MS || !this.host) continue;
            if (host === this.host) {
                const senders = this.waiting.get(host);
                this.waiting.delete(host);
                if (senders) this.deps.awake(host, [...senders]);
                continue;
            }
            const body = Buffer.from('{}');
            await this.request(`${this.scheme()}://${host}/federation/awake`, {
                method: 'POST', body, headers: { 'content-type': 'application/json', ...this.signature('POST', '/federation/awake', body, host) },
            }).catch((e: Error) => this.deps.log(`Chats across relays: ${host} not told that a machine is back (${e.message})`));
        }
    }

    // ------------------------------------------------------------------ in

    blocked(host: string): boolean {
        const list = this.state.blocked ?? [];
        const plain = host.split(':')[0];
        return list.some((b) => b === host || b === plain || plain.endsWith('.' + b));
    }

    /**
     * A request to one of the bridge's addresses; null for every other path, and for all of them while the bridge is
     * off (the relay then answers as it does for any unknown path).
     */
    async http(method: string, pathname: string, headers: Headers, body: Buffer | (() => Promise<Buffer | null>), ip: string): Promise<Answer | null> {
        const known = pathname === '/federation/deliver' || pathname === '/federation/awake' || pathname === '/.well-known/openfolk/relay' || pathname.startsWith('/.well-known/openfolk/user/');
        if (!known || !this.host) return null;
        if (method === 'GET' && pathname === '/.well-known/openfolk/relay') return { status: 200, body: { ...this.relayDocument()! } };
        if (method === 'GET' && pathname.startsWith('/.well-known/openfolk/user/')) {
            if (!this.mayRead(ip)) return { status: 429, body: { error: 'too_many' } };
            let handle = '';
            try {
                handle = decodeURIComponent(pathname.slice('/.well-known/openfolk/user/'.length)).toLowerCase();
            } catch {
                // stays empty
            }
            const u = handle ? this.userDocument(handle) : null;
            return u ? { status: 200, body: { ...u } } : { status: 404, body: { error: 'unknown' } };
        }
        if (method !== 'POST') return { status: 405, body: { error: 'method' } };
        const from = await this.signer(headers, method, pathname, ip);
        if (!from) return { status: 401, body: { error: 'signature' } };
        if (this.blocked(from)) return { status: 403, body: { result: 'refused' } };
        if (!this.perRelay.take(from)) return { status: 429, body: { error: 'too_many' } };
        if (this.reading.length >= MAX_READING || this.reading.filter((r) => r === from).length >= MAX_READING_EACH) return { status: 503, body: { error: 'busy' } };
        let raw: Buffer | null;
        this.reading.push(from);
        try {
            raw = typeof body === 'function' ? await body() : body;
        } finally {
            this.reading.splice(this.reading.indexOf(from), 1);
        }
        if (!raw) return { status: 413, body: { error: 'too_large' } };
        if (digest(raw) !== headers['x-openfolk-digest']) return { status: 401, body: { error: 'signature' } };
        if (pathname === '/federation/awake') {
            // only who wrote there is told, and a relay nobody wrote to moves nothing here
            const accounts = this.waiting.get(from);
            this.waiting.delete(from);
            if (accounts) this.deps.awake(from, [...accounts]);
            return { status: 200, body: { ok: true } };
        }
        return this.take(from, raw);
    }

    /** Reading who someone is (user document, contact page): slows down trying handles one after the other. */
    mayRead(ip: string): boolean {
        return this.perReader.take(ip);
    }

    private async take(relay: string, raw: Buffer): Promise<Answer> {
        const refused: Answer = { status: 403, body: { result: 'refused' } };
        let m: { from?: unknown; to?: unknown; id?: unknown; envelope?: unknown };
        try {
            m = JSON.parse(raw.toString('utf8')) as typeof m;
        } catch {
            return { status: 400, body: { error: 'json' } };
        }
        const from = typeof m.from === 'string' ? parseAddress(m.from, this.deps.insecure) : null;
        const to = typeof m.to === 'string' ? parseAddress(m.to, this.deps.insecure) : null;
        if (!from || !to || typeof m.id !== 'string' || !m.id || m.id.length > 64 || !isEnvelope(m.envelope)) return { status: 400, body: { error: 'shape' } };
        if (m.envelope.from !== formatAddress(from) || m.envelope.to !== formatAddress(to) || m.envelope.id !== m.id) return { status: 400, body: { error: 'shape' } };
        // only the relay behind the sender's domain sends for it; what the relay does not call its own is not even fetched
        let senderRelay: string | null = null;
        try {
            senderRelay = from.domain === relay ? relay : await this.names(relay, from.domain) ? await this.resolve(from.domain) : null;
        } catch {
            // stays null
        }
        if (senderRelay !== relay || this.blocked(from.domain)) return refused;
        if (to.domain !== this.host && to.domain !== this.state.domain) return refused;
        if (!this.perSender.take(formatAddress(from))) return { status: 429, body: { error: 'too_many' } };
        // an unknown handle answers like one that takes nothing, so handles cannot be told apart from outside
        const user = this.deps.user(to.handle);
        if (!user || !isPublicIdentity(user.identity)) return refused;
        const handed = await this.deps.toAccount(user.account, formatAddress(from), m.id, m.envelope);
        if (handed === 'busy') return { status: 503, body: { error: 'busy' } };
        if (handed === 'refused') return refused;
        if (handed) return { status: 200, body: { result: 'delivered' } };
        this.knocked(relay, user.account);
        return { status: 202, body: { result: 'asleep' } };
    }
}

/** The whole body of a request up to `limit` bytes; null when it is larger, breaks off or takes too long. */
export function readRaw(req: import('node:http').IncomingMessage, limit: number): Promise<Buffer | null> {
    return new Promise((resolve) => {
        if (Number(req.headers['content-length'] ?? 0) > limit) return resolve(null);
        const chunks: Buffer[] = [];
        let size = 0;
        const stop = () => {
            clearTimeout(timer);
            resolve(null);
            req.destroy();
        };
        const timer = setTimeout(stop, READ_MS);
        req.on('data', (c: Buffer) => {
            size += c.length;
            if (size > limit) stop();
            else chunks.push(c);
        });
        req.on('end', () => {
            clearTimeout(timer);
            resolve(Buffer.concat(chunks));
        });
        req.on('error', stop);
    });
}
