// Contacts on other relays, per account (chats across relays). A person on this relay is an account the relay names
// (people.ts); one on another relay is known only to the account that added them or took their request, with the
// keys it pinned then. The list lives in the account's data and is synced like the person chats: the newer state of
// a contact wins, and a removed contact stays as a mark, or another machine's older copy would bring it back.

import { parseAddress } from '../../shared/address.ts';
import { CONTACT_POLICIES, REMOTE_CONTACT_STATES, isAccountAvatar, isPublicIdentity, type ContactPolicy, type PublicIdentity, type RemoteContact, type RemoteContactView } from '../../shared/protocol.ts';
import { safetyNumber } from './identity.ts';
import { readJson, writeJson } from './store.ts';

const FILE = 'remote-contacts.json';
const MAX = 2000;

interface Stored {
    policy?: { policy: ContactPolicy; updatedAt: string };
    list: RemoteContact[];
}

const key = (address: string) => address.trim().toLowerCase();

function load(): Stored {
    const s = readJson<Stored>(FILE, { list: [] });
    return { ...(s.policy ? { policy: s.policy } : {}), list: Array.isArray(s.list) ? s.list.filter(valid) : [] };
}

function valid(c: RemoteContact | null | undefined): c is RemoteContact {
    return !!c && typeof c === 'object' && typeof c.address === 'string' && parseAddress(c.address, true) !== null && typeof c.name === 'string'
        && isPublicIdentity(c.identity) && REMOTE_CONTACT_STATES.includes(c.state) && typeof c.updatedAt === 'string';
}

/** Every stored contact, also the removed ones (the sync). */
export function storedContacts(): RemoteContact[] {
    return load().list;
}

export function listContacts(): RemoteContact[] {
    return load().list.filter((c) => c.state !== 'removed');
}

export function findContact(address: string): RemoteContact | undefined {
    return listContacts().find((c) => c.address === key(address));
}

export function requestsWaiting(): number {
    return listContacts().filter((c) => c.state === 'request').length;
}

/** Adds a contact or replaces the one with this address (also a removed one). */
export function putContact(c: Omit<RemoteContact, 'updatedAt'>): RemoteContact {
    const s = load();
    const made: RemoteContact = { ...c, address: key(c.address), name: c.name.slice(0, 60), updatedAt: new Date().toISOString() };
    s.list = [...s.list.filter((x) => x.address !== made.address), made].slice(-MAX);
    writeJson(FILE, s);
    return made;
}

export function changeContact(address: string, fn: (c: RemoteContact) => void): RemoteContact | undefined {
    const s = load();
    const c = s.list.find((x) => x.address === key(address));
    if (!c) return undefined;
    fn(c);
    c.updatedAt = new Date().toISOString();
    writeJson(FILE, s);
    return c;
}

export function contactPolicy(): ContactPolicy {
    return load().policy?.policy ?? 'requests';
}

export function storedPolicy(): { policy: ContactPolicy; updatedAt: string } | undefined {
    return load().policy;
}

export function setContactPolicy(policy: ContactPolicy): void {
    writeJson(FILE, { ...load(), policy: { policy, updatedAt: new Date().toISOString() } });
}

/** Another machine's contacts of this account: each one whose state is newer. True if anything changed. */
export function mergeContacts(others: RemoteContact[] | undefined): boolean {
    if (!Array.isArray(others)) return false;
    const s = load();
    let changed = false;
    for (const o of others) {
        if (!valid(o) ) continue;
        const own = s.list.find((x) => x.address === key(o.address));
        if (own && own.updatedAt >= o.updatedAt) continue;
        const taken: RemoteContact = {
            address: key(o.address), name: o.name.slice(0, 60), ...(isAccountAvatar(o.avatar) ? { avatar: o.avatar } : {}), identity: { v: 1, sign: o.identity.sign, agree: o.identity.agree },
            state: o.state, ...(o.verified === true ? { verified: true } : {}), ...(isPublicIdentity(o.changed) ? { changed: o.changed } : {}),
            ...(o.requestSent === true ? { requestSent: true } : {}), ...(typeof o.until === 'string' ? { until: o.until } : {}), ...(typeof o.me === 'string' && parseAddress(o.me, true) ? { me: o.me } : {}), updatedAt: o.updatedAt,
        };
        s.list = [...s.list.filter((x) => x !== own), taken];
        changed = true;
    }
    if (changed) writeJson(FILE, { ...s, list: s.list.slice(-MAX) });
    return changed;
}

export function mergePolicy(other: { policy: ContactPolicy; updatedAt: string } | undefined): boolean {
    if (!other || !CONTACT_POLICIES.includes(other.policy) || typeof other.updatedAt !== 'string') return false;
    const s = load();
    if (s.policy && s.policy.updatedAt >= other.updatedAt) return false;
    writeJson(FILE, { ...s, policy: { policy: other.policy, updatedAt: other.updatedAt } });
    return true;
}

/** A contact for the browsers: the safety number with this account's own keys instead of the contact's keys. */
export function viewOf(c: RemoteContact, mine: PublicIdentity): RemoteContactView {
    return {
        address: c.address, name: c.name, ...(c.avatar ? { avatar: c.avatar } : {}), state: c.state === 'removed' ? 'declined' : c.state,
        verified: c.verified === true, keyChanged: !!c.changed, requestSent: c.requestSent === true, safetyNumber: safetyNumber(mine, c.identity),
    };
}
