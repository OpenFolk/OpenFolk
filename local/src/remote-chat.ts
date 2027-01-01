// Chats with people on other relays, the rules of one account: who is a contact, what a stranger may send (one short
// text, a contact request), what happens to an envelope that arrives. The BotManager (agent.ts) writes the history and
// talks to the browsers; accounts.ts and index.ts carry envelopes to and from the relay. Everything here runs in the
// account's context (store.ts inAccount), also after an await.
//
// A stranger's envelope is hostile until shown otherwise: its sender is looked up at the sender's own relay, it is
// opened with the keys that relay names, and its content is rebuilt field by field before anything is stored. The same
// the other way: what leaves carries no paths, machine names or ids of this account's other chats.

import { randomUUID } from 'node:crypto';
import { parseAddress } from '../../shared/address.ts';
import { FORWARD_TEXT_MAX, QUOTE_TEXT_MAX, REQUEST_TEXT_MAX, type ContactAction, type ContactPolicy, type Envelope, type AgentFrame, type Attachment, type HistoryEntry, type PeerData, type Quote, type RemoteContact, type RemoteUser } from '../../shared/protocol.ts';
import { previewOf } from './files.ts';
import { askFields } from './person-ask.ts';
import { checkPeerData } from './frames.ts';
import { fingerprint, loadIdentity, open, publicIdentity } from './identity.ts';
import { changeContact, contactPolicy, findContact, listContacts, putContact, requestsWaiting, setContactPolicy, viewOf } from './remote-contacts.ts';

/** Requests waiting for an answer at once; more are dropped, so a flood of strangers fills no list. */
const MAX_REQUESTS = 50;
/** A declined contact may ask again after this long. */
const DECLINE_MS = 7 * 24 * 60 * 60_000;
/** An envelope older than the outbox keeps one is a recording played again. */
const MAX_AGE_MS = 8 * 24 * 60 * 60_000;

/** Strangers looked up at the same time; more are dropped (their relay sends again). */
const MAX_LOOKUPS = 5;
/** Text of one message; the app itself sends far less. */
const TEXT_MAX = 200_000;
const MAX_FILES = 20;
/** A contact's keys, name and picture are asked for again at most this often: an app opened, a message either way. */
const REFRESH_MS = 10 * 60_000;

export type AddResult = 'ok' | 'invalid' | 'self' | 'unknown' | 'unreachable' | 'unsupported' | 'fingerprint' | 'off';
/** Why a message may not go out; null = it may. The keys of `contacts.*` in i18n.ts. */
export type WriteProblem = null | 'unknownContact' | 'blocked' | 'keyChanged' | 'answerFirst' | 'requestOnce' | 'requestTextOnly' | 'requestTooLong' | 'off';

export interface RemoteHost {
    /** This account's address; null if this relay has no chats across relays or the account no address. */
    address: () => string | null;
    /** The account's contact link without the fingerprint (https://<relay>/u/<handle>). */
    link: () => string | null;
    /** Whether an address leads to this account; it can have two, its relay's and one at the mailbox. */
    mine: (address: string) => boolean;
    atMailbox: (address: string) => boolean;
    /** To this account's browsers. */
    send: (frame: Extract<AgentFrame, { type: 'contacts' | 'contact_added' }>, cid?: string) => void;
    lookup: (address: string) => Promise<RemoteUser | 'unknown' | 'unreachable' | 'unsupported'>;
    /** Into the remote outbox; `replace` drops an older one of the same kind to the same address. */
    toRemote: (to: string, data: PeerData, replace?: boolean) => void;
    /**
     * Tells the sender that the message `id` was taken in. Sent once and not kept: a lost one makes the sender send the
     * message again, and that is acknowledged once more (PersonRoute.acknowledge).
     */
    ack: (to: string, id: string) => void;
    /** The contact took in these messages of ours: they leave the outbox. */
    acknowledged: (from: string, ids: string[]) => void;
    /** Something about a contact changed: this account's other machines hear of it. */
    share: () => void;
    /** What waits for this address goes out now. */
    retry: (to: string) => void;
    /** Whether the chat with this address has an entry with this id. */
    known: (address: string, entryId: string) => boolean;
    /** Whether a message with this id came before; remembers it. */
    repeated: (id: string) => boolean;
    /** Drops what still waits for this address. */
    forget: (to: string) => void;
    /** Into this account's half of the chat, with a push; `request`: a contact request. */
    fromPerson: (from: string, entry: HistoryEntry, files: Record<string, string> | undefined, request: boolean) => void;
    likeFromPerson: (from: string, entryId: string, on: boolean, at: string) => void;
    deleteFromPerson: (from: string, entryId: string) => void;
    readByPerson: (from: string, until: string) => void;
    /** The contact answered a card of this account. */
    askAnswered: (from: string, entryId: string, option: string | null) => void;
    /** Empties this account's half of the chat (a request declined). */
    clearChat: (address: string) => void;
}

export class RemoteChat {
    private h: RemoteHost;
    private lookups = 0;
    /** When a contact was last asked about at its relay (refresh). */
    private asked = new Map<string, number>();

    constructor(host: RemoteHost) {
        this.h = host;
    }

    /** The list and this account's own address for its browsers; one that just opened (`cid`) has the contacts asked about again. */
    sendContacts(cid?: string): void {
        const address = this.h.address();
        const mine = address ? publicIdentity(loadIdentity()) : null;
        const link = address && mine ? `${this.h.link()}#k=${fingerprint(mine)}` : null;
        this.h.send({
            type: 'contacts', list: mine ? listContacts().map((c) => viewOf(c, mine)) : [],
            me: { address, link, fingerprint: mine ? fingerprint(mine) : null, policy: contactPolicy() },
        }, cid);
        // a new name or picture shows without a message to them (2026-12-31: "Main" stayed after the change)
        if (cid && mine) for (const c of listContacts()) if (c.state === 'accepted' || c.state === 'asked') void this.refresh(c).catch(() => undefined);
    }

    private changed(): void {
        this.sendContacts();
        this.h.share();
    }

    setPolicy(policy: ContactPolicy): void {
        setContactPolicy(policy);
        this.changed();
    }

    /**
     * Adds someone by address; `print` is the fingerprint of a contact link: the keys the relay names must match it.
     * The browser that asked (`cid`) hears the outcome with the address the contact is kept under: the person's relay
     * may name it in its other spelling (its domain instead of its host), and envelopes come from that one.
     */
    async add(text: string, print?: string, cid?: string): Promise<AddResult> {
        const typed = parseAddress(text, true);
        let address = typed ? `${typed.handle}@${typed.domain}` : text.slice(0, 300);
        const outcome = async (): Promise<AddResult> => {
            const me = this.h.address();
            if (!me) return 'off';
            if (!typed) return 'invalid';
            if (address === me || this.h.atMailbox(address)) return 'self';
            const known = findContact(address);
            if (known && known.state !== 'declined') {
                // adding someone who asked is the answer to their request
                if (known.state === 'request') this.reply(address, 'accept');
                if (print && fingerprint(known.identity) === print && !known.verified) changeContact(address, (c) => { c.verified = true; });
                return 'ok';
            }
            const u = await this.h.lookup(address);
            if (typeof u === 'string') return u;
            if (u.address === me || this.h.atMailbox(u.address)) return 'self';
            if (print && fingerprint(u.identity) !== print) return 'fingerprint';
            address = u.address;
            const again = findContact(address);
            if (!again || again.state === 'declined') {
                putContact({ address, name: u.name, ...(u.avatar ? { avatar: u.avatar } : {}), identity: u.identity, state: 'asked', ...(print ? { verified: true } : {}), ...(this.h.atMailbox(me) ? { me } : {}) });
            }
            return 'ok';
        };
        const result = await outcome();
        if (result === 'ok') this.changed();
        this.h.send({ type: 'contact_added', address, ...(result === 'ok' ? {} : { error: result }) }, cid);
        return result;
    }

    /** Whether a message with this text and that many files may go to the contact now. */
    mayWrite(address: string, text: string, files: number): WriteProblem {
        if (!this.h.address()) return 'off';
        const c = findContact(address);
        if (!c || c.state === 'declined') return 'unknownContact';
        if (c.state === 'blocked') return 'blocked';
        if (c.changed) return 'keyChanged';
        if (c.state === 'request') return 'answerFirst';
        if (c.state === 'asked') {
            if (c.requestSent) return 'requestOnce';
            if (files) return 'requestTextOnly';
            if (text.length > REQUEST_TEXT_MAX) return 'requestTooLong';
        }
        return null;
    }

    /** The account wrote: a message (after `mayWrite`), a like, a read receipt. */
    wrote(address: string, data: PeerData): void {
        const c = findContact(address);
        if (!c || c.changed || c.state === 'blocked' || c.state === 'declined' || c.state === 'request') return;
        if (data.kind !== 'person_message' && c.state !== 'accepted') return;
        if (c.state === 'asked' && data.kind === 'person_message') {
            changeContact(address, (x) => { x.requestSent = true; });
            this.changed();
        }
        this.h.toRemote(c.address, data.kind === 'person_message' ? this.outgoing(data) : data, data.kind === 'person_read');
        if (data.kind === 'person_message') void this.refresh(c).catch(() => undefined);
    }

    /** A message was given up: a request that never arrived may be sent again. */
    failed(address: string): void {
        const c = findContact(address);
        if (c?.state !== 'asked' || !c.requestSent) return;
        changeContact(address, (x) => { delete x.requestSent; });
        this.changed();
    }

    /** What of a stored message leaves for another relay: no path, no machine, no id of another chat. */
    private outgoing(data: Extract<PeerData, { kind: 'person_message' }>): PeerData {
        const { entry } = data;
        const files: Record<string, string> = {};
        const attachments = (entry.attachments ?? []).map((a, i) => {
            const path = `file-${i}`;
            const content = data.files?.[a.path];
            if (content) files[path] = content;
            return { name: a.name, type: a.type, size: a.size, path, ...(a.thumb ? { thumb: a.thumb } : {}), ...(a.durationMs ? { durationMs: a.durationMs } : {}) };
        });
        const q = entry.replyTo;
        return {
            kind: 'person_message', message: 'message',
            entry: {
                id: entry.id, role: 'user', from: 'me', text: entry.text, ts: entry.ts, ...(attachments.length ? { attachments } : {}), ...(entry.voice ? { voice: true } : {}),
                // someone else's words forwarded: the origin's title goes along, as in every person chat, not who it is here
                ...askFields(entry),
                ...(q ? { replyTo: { id: q.id, from: q.from.includes('@') ? q.from : 'me', text: q.text, ...(q.forwarded ? { forwarded: true } : {}), ...(q.forwarded && q.origin ? { origin: q.origin } : {}) } } : {}),
            },
            ...(Object.keys(files).length ? { files } : {}),
        };
    }

    /** The user answers a request or changes a contact. */
    reply(address: string, action: ContactAction): void {
        const c = findContact(address);
        if (!c) return;
        switch (action) {
            case 'accept':
                if (c.state !== 'request') return;
                changeContact(address, (x) => { x.state = 'accepted'; });
                this.h.toRemote(c.address, { kind: 'contact_accept' });
                this.h.retry(c.address);
                break;
            case 'decline':
                if (c.state !== 'request') return;
                changeContact(address, (x) => { x.state = 'declined'; x.until = new Date(Date.now() + DECLINE_MS).toISOString(); });
                this.h.clearChat(c.address);
                break;
            case 'block':
                changeContact(address, (x) => { x.state = 'blocked'; });
                this.h.forget(c.address);
                break;
            case 'unblock':
                if (c.state !== 'blocked') return;
                changeContact(address, (x) => { x.state = 'accepted'; });
                break;
            case 'remove':
                changeContact(address, (x) => { x.state = 'removed'; });
                this.h.forget(c.address);
                break;
            case 'verify':
            case 'unverify':
                changeContact(address, (x) => { x.verified = action === 'verify' || undefined; });
                break;
            case 'trust_key':
                if (!c.changed) return;
                changeContact(address, (x) => { x.identity = x.changed!; delete x.changed; delete x.verified; });
                // what waited is sealed anew for the key taken
                this.h.retry(c.address);
                break;
        }
        this.changed();
    }

    /** An envelope from the address `from`, as the relay handed it over (it checked which relay may send for it). */
    async inbound(from: string, id: string, e: Envelope): Promise<void> {
        const me = this.h.address();
        const sender = parseAddress(from, true);
        if (!me || !sender || e.from !== from || e.id !== id) return;
        // the relay routed by the handle; the envelope may name this account under its relay's host instead of its domain
        if (!this.h.mine(e.to)) return;
        const age = Date.now() - Date.parse(e.ts);
        if (!Number.isFinite(age) || age > MAX_AGE_MS || age < -10 * 60_000) return;

        let c = findContact(from);
        if (c?.state === 'blocked') return;
        if (c?.state === 'declined') {
            if (c.until && c.until > new Date().toISOString()) return;
            c = undefined;
        }
        let stranger: RemoteUser | null = null;
        if (!c) {
            if (contactPolicy() !== 'requests' || requestsWaiting() >= MAX_REQUESTS) return;
            if (this.lookups >= MAX_LOOKUPS) return;
            this.lookups++;
            let u: RemoteUser | string;
            try {
                u = await this.h.lookup(from);
            } finally {
                this.lookups--;
            }
            if (typeof u === 'string') return;
            // meanwhile the same person's other envelope, or the user, may have made it a contact
            c = findContact(from);
            if (c && c.state !== 'declined') return this.inbound(from, id, e);
            c = undefined;
            if (contactPolicy() !== 'requests' || requestsWaiting() >= MAX_REQUESTS) return;
            stranger = u;
        }
        let data: PeerData;
        try {
            data = open<PeerData>(e, c ? c.identity : stranger!.identity, e.to);
        } catch {
            if (c) await this.refresh(c, true);
            return;
        }
        const checked = checkPeerData(data);
        if (!checked.ok) return;
        // answers go out from the address the contact wrote to, the one it knows
        const known = this.h.atMailbox(e.to) ? e.to : undefined;
        if (c && c.me !== known) {
            c = changeContact(c.address, (x) => { if (known) x.me = known; else delete x.me; });
            this.h.share();
        }

        if (data.kind === 'person_ack') {
            if (c && Array.isArray(data.ids)) this.h.acknowledged(c.address, data.ids.filter((i) => typeof i === 'string').slice(0, 100));
            return;
        }
        if (!c) {
            // a stranger: one short text, nothing else
            if (data.kind !== 'person_message' || !this.plainRequest(data.entry) || data.files) return;
            // answered before (a request declined a while ago, a contact removed): a recording played again is no new one
            if (this.h.repeated(id)) return;
            c = putContact({ address: from, name: stranger!.name, ...(stranger!.avatar ? { avatar: stranger!.avatar } : {}), identity: stranger!.identity, state: 'request', ...(this.h.atMailbox(e.to) ? { me: e.to } : {}) });
            this.h.fromPerson(c.address, this.cleanEntry(data.entry, id).entry, undefined, true);
            this.h.ack(c.address, id);
            this.changed();
            return;
        }
        if (data.kind === 'person_message') {
            const message = this.cleanEntry(data.entry, id, data.files ?? {});
            // came before, perhaps to another machine of this account
            if (this.h.known(c.address, message.entry.id!)) {
                this.h.ack(c.address, id);
                return;
            }
            // One message is the request. More wait for the answer in the sender's outbox: not acknowledged, not lost
            if (c.state === 'request') return;
            if (!this.h.repeated(id)) {
                if (c.state === 'asked') {
                    changeContact(c.address, (x) => { x.state = 'accepted'; });
                    this.changed();
                }
                this.h.fromPerson(c.address, message.entry, message.files, false);
                void this.refresh(c).catch(() => undefined);
            }
            this.h.ack(c.address, id);
            return;
        }
        // an answer to a card this machine does not have (yet): it stays with the sender and comes again, perhaps to another one
        if (data.kind === 'person_ask_answer' && !this.h.known(c.address, data.entryId)) return;
        // Everything else taken is acknowledged, a repeated one too: the first acknowledgement may have got lost
        this.h.ack(c.address, id);
        if (this.h.repeated(id)) return;
        switch (data.kind) {
            case 'contact_accept':
                if (c.state === 'asked') {
                    changeContact(c.address, (x) => { x.state = 'accepted'; });
                    this.changed();
                }
                this.h.retry(c.address);
                return;
            case 'person_like':
                if (c.state === 'accepted') this.h.likeFromPerson(c.address, data.entryId, data.on, data.at);
                return;
            case 'person_delete':
                if (c.state === 'accepted') this.h.deleteFromPerson(c.address, data.entryId);
                return;
            case 'person_ask_answer':
                if (c.state === 'accepted') this.h.askAnswered(c.address, data.entryId, data.option);
                return;
            case 'person_read':
                if (c.state === 'accepted') this.h.readByPerson(c.address, data.until);
                return;
            default:
                // setups, hand-overs and everything else of the person route stays on one relay
                return;
        }
    }

    /** A request: text only, of a person, short. */
    private plainRequest(e: HistoryEntry): boolean {
        return !!e && e.role === 'user' && typeof e.text === 'string' && e.text.trim().length > 0 && e.text.length <= REQUEST_TEXT_MAX
            && !e.attachments?.length && !e.replyTo && !e.voice;
    }

    /**
     * The entry rebuilt from the fields a person chat knows, so nothing a stranger added reaches the history. A file is
     * taken only if its content came along, under a name made here: a path from outside would name a file of this
     * machine (or a share somewhere), and the message would show it.
     */
    private cleanEntry(e: HistoryEntry, envelopeId: string, files?: Record<string, string>): { entry: HistoryEntry & { id: string }; files?: Record<string, string> } {
        const now = new Date().toISOString();
        const ts = Date.parse(e.ts);
        const taken: Record<string, string> = {};
        const attachments: Attachment[] = [];
        for (const a of files && Array.isArray(e.attachments) ? e.attachments.slice(0, MAX_FILES) : []) {
            const data = typeof a?.path === 'string' && Object.hasOwn(files!, a.path) ? files![a.path] : undefined;
            if (typeof data !== 'string' || !data) continue;
            const name = plain(String(a.name)).replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+/, '_').slice(-120) || 'file';
            const path = `${randomUUID()}${/\.[A-Za-z0-9]{1,8}$/.exec(name)?.[0] ?? ''}`;
            taken[path] = data;
            const thumb = typeof a.thumb === 'string' && a.thumb.length <= 150_000 ? previewOf(a.thumb) : undefined;
            attachments.push({
                name, type: typeof a.type === 'string' && /^[a-z0-9.+-]{1,60}\/[a-z0-9.+-]{1,60}(;[ a-z0-9=.,-]{0,60})?$/i.test(a.type) ? a.type : 'application/octet-stream',
                size: Buffer.byteLength(data, 'base64'), path, ...(thumb ? { thumb } : {}),
                ...(typeof a.durationMs === 'number' && a.durationMs > 0 && a.durationMs < 86_400_000 ? { durationMs: Math.round(a.durationMs) } : {}),
            });
        }
        const replyTo = files ? this.cleanQuote(e.replyTo) : undefined;
        return {
            entry: {
                id: typeof e.id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(e.id) ? e.id : envelopeId, role: 'user', from: 'me', text: typeof e.text === 'string' ? e.text.slice(0, TEXT_MAX) : '',
                // never ahead of this clock, or it would stay the newest message for good
                ts: Number.isFinite(ts) && ts < Date.now() ? new Date(ts).toISOString() : now,
                ...(attachments.length ? { attachments } : {}), ...(attachments.length && e.voice === true ? { voice: true } : {}), ...(replyTo ? { replyTo } : {}),
                // a stranger's request is text only
                ...(files ? askFields(e) : {}),
            },
            ...(attachments.length ? { files: taken } : {}),
        };
    }

    /** `from` is the sender ('me') or this account; nobody else, or a quote could be put into someone's mouth. */
    private cleanQuote(q: Quote | undefined): Quote | undefined {
        if (!q || typeof q.id !== 'string' || typeof q.text !== 'string') return undefined;
        const forwarded = q.forwarded === true;
        const mine = typeof q.from === 'string' && q.from === `person:${this.h.address()}`;
        return {
            id: q.id.slice(0, 64), from: mine && !forwarded ? q.from : 'me', text: q.text.slice(0, forwarded ? FORWARD_TEXT_MAX : QUOTE_TEXT_MAX),
            ...(forwarded ? { forwarded: true } : {}), ...(forwarded && typeof q.origin === 'string' ? { origin: plain(q.origin).slice(0, 120) } : {}),
        };
    }

    /**
     * Asks the contact's relay again: a new name or picture is taken over, other keys never without the user. `now`: an
     * envelope did not open; otherwise when an app opens and with a message either way, at most every REFRESH_MS (someone
     * who set their OpenFolk up anew has other keys, and what is sealed for the old ones never arrives).
     */
    private async refresh(c: RemoteContact, now = false): Promise<void> {
        const wait = now ? 60_000 : REFRESH_MS;
        const key = `${c.address} ${now}`;
        if (Date.now() - (this.asked.get(key) ?? 0) < wait) return;
        this.asked.set(key, Date.now());
        const u = await this.h.lookup(c.address);
        const own = findContact(c.address);
        if (typeof u === 'string' || !own) return;
        const same = (p: { sign: string; agree: string } | undefined) => p?.sign === u.identity.sign && p.agree === u.identity.agree;
        // the relay names the known keys again: the warning goes
        const keys = same(own.identity) ? !!own.changed : !same(own.changed);
        const face = own.name !== u.name || own.avatar !== u.avatar;
        if (!keys && !(face && same(own.identity))) return;
        changeContact(c.address, (x) => {
            if (same(x.identity)) {
                delete x.changed;
                x.name = u.name;
                if (u.avatar) x.avatar = u.avatar;
                else delete x.avatar;
            } else x.changed = u.identity;
        });
        this.changed();
    }
}

/** One line without control characters or ones that turn the reading direction around (a file "gpj.exe"). */
const plain = (s: string) => s.replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim();
