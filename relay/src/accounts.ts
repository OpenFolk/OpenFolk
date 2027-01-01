// Accounts on the relay: people or roles that share it, each with its own devices, bots and chats. The relay only
// routes by account; the data of an account lives on the backends. 'main' is the owner: its password is the
// relay's (USER_PASSWORD or the claim, owner.ts), and it is always an admin. Further accounts keep their password
// here as a scrypt hash; their first device comes through a pairing link.
//
// Demo accounts (DEMO_ACCOUNTS) are for the app stores' reviewers: their name and password come from the relay's
// settings and cannot be changed in the app, and one that a reviewer deleted is created again under a new id, so the
// next review finds it.
//
// A deleted account leaves a tombstone, which the relay hands every backend on connect so a machine that was asleep
// removes its data too. Its id is never given out again: a backend would take the new account's data for the old one.

import fs from 'node:fs';
import path from 'node:path';
import { checkPassword, hashPassword } from './auth.ts';
import { MIN_TOKEN_LENGTH } from './owner.ts';
import { handleFrom, isHandle } from '../../shared/address.ts';
import { isAccountAvatar, isPublicIdentity, reaches, type Person, type PublicIdentity, type Reach, type RelayAccount } from '../../shared/protocol.ts';

export const ACCOUNTS_FILE = 'accounts.json';
export const MAIN = 'main';
const MAX_ACCOUNTS = 50;
const MAX_NAME = 60;

interface StoredAccount extends RelayAccount {
    hash?: string;
    /** User names the account had before: they still lead to it, and nobody else gets them. */
    formerHandles?: string[];
    /** The public keys for chats across relays, as the account's backend told them (local/src/identity.ts). */
    identity?: PublicIdentity;
}

export type AccountChange = { name?: string; handle?: string; password?: string; admin?: boolean; reach?: Reach; contacts?: string[]; machines?: string[] | null; avatar?: string | null; manageBots?: boolean };
const MAX_MACHINES = 100;
export type AccountResult = 'ok' | 'name_taken' | 'handle_taken' | 'invalid';

/** a-z0-9 and hyphen, as the backends use it as a folder name. */
function slug(text: string): string {
    return text.toLowerCase()
        .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'account';
}

export class Accounts {
    private file: string;
    private list: StoredAccount[] = [];
    private deleted: Record<string, string> = {};

    constructor(dir: string) {
        fs.mkdirSync(dir, { recursive: true });
        this.file = path.join(dir, ACCOUNTS_FILE);
        try {
            const v = JSON.parse(fs.readFileSync(this.file, 'utf8')) as { accounts?: StoredAccount[]; deleted?: Record<string, string> };
            this.list = (v.accounts ?? []).filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string');
            this.deleted = v.deleted && typeof v.deleted === 'object' ? v.deleted : {};
        } catch {
            // no accounts besides 'main' yet
        }
        if (!this.list.some((a) => a.id === MAIN)) this.list.unshift({ id: MAIN, name: 'Main', admin: true, created: '' });
        this.ensureHandles();
    }

    /** Accounts from before user names get one: 'main' from its name, the others their id; no two alike. */
    private ensureHandles(): void {
        const without = this.list.filter((a) => !isHandle(a.handle));
        for (const a of without) a.handle = this.freeHandle(a.id === MAIN ? a.name : a.id, a.id);
        // a fresh relay has no file yet and writes none before the first change
        if (without.length && fs.existsSync(this.file)) this.save();
    }

    /**
     * Whether nobody else has the user name, had it before, or signs in with it as the account's id (an id is found
     * first, so the name would lead to the other account).
     */
    private handleFree(handle: string, except?: string): boolean {
        return !this.list.some((x) => x.id !== except && (x.id === handle || x.handle === handle || x.formerHandles?.includes(handle)));
    }

    /** A free user name made from `text`, numbered when taken. */
    private freeHandle(text: string, except?: string): string {
        const base = handleFrom(text);
        let handle = base;
        for (let i = 2; !this.handleFree(handle, except); i++) handle = `${base.slice(0, 28)}-${i}`;
        return handle;
    }

    /** The account's backend tells its public keys; true if they are new here. */
    setIdentity(id: string, identity: PublicIdentity): boolean {
        const a = this.list.find((x) => x.id === id);
        if (!a || !isPublicIdentity(identity) || (a.identity?.sign === identity.sign && a.identity.agree === identity.agree)) return false;
        a.identity = { v: 1, sign: identity.sign, agree: identity.agree };
        this.save();
        return true;
    }

    /**
     * The account people on other relays reach under `handle` (also a former one): admins and accounts that reach
     * everyone. An account that reaches only the admins or chosen contacts is someone's customer and stays inside.
     */
    federationUser(handle: string): { account: string; handle: string; name: string; avatar?: string; identity?: PublicIdentity } | null {
        const h = handle.toLowerCase();
        const a = this.list.find((x) => x.handle === h) ?? this.list.find((x) => x.formerHandles?.includes(h));
        if (!a?.handle || !this.mayHaveAddress(a.id)) return null;
        return a.identity ? { account: a.id, handle: a.handle, name: a.name, ...(a.avatar ? { avatar: a.avatar } : {}), identity: a.identity } : null;
    }

    /** Whether people on other relays may know the account at all. */
    mayHaveAddress(id: string): boolean {
        const a = this.list.find((x) => x.id === id);
        return !!a && !a.demo && (a.id === MAIN || a.admin || reachOf(a) === 'all');
    }

    handleOf(id: string): string | undefined {
        return this.list.find((x) => x.id === id)?.handle;
    }

    /** By its user name, also a former one. */
    byHandle(handle: string): RelayAccount | undefined {
        const h = handle.toLowerCase();
        const a = this.list.find((x) => x.handle === h) ?? this.list.find((x) => x.formerHandles?.includes(h));
        return a && toPublic(a);
    }

    private save(): void {
        const tmp = this.file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify({ accounts: this.list, deleted: this.deleted }, null, 2), { mode: 0o600 });
        fs.renameSync(tmp, this.file);
    }

    all(): RelayAccount[] {
        return this.list.map(toPublic);
    }

    /** The accounts as contacts for person chats (backends filter them per account). */
    people(): Person[] {
        return this.list.map(toPerson);
    }

    /** May account `from` send to account `to` across machines: a person chat, or a setup between it and its admin. */
    mayRoute(from: string, to: string): boolean {
        const a = this.list.find((x) => x.id === from);
        const b = this.list.find((x) => x.id === to);
        if (!a || !b) return false;
        return reaches(toPerson(a), toPerson(b)) || b.setupBy === from || a.setupBy === to;
    }

    /** The admin who set the account up with a setup link; undefined for every other account. */
    setupBy(id: string): string | undefined {
        return this.list.find((x) => x.id === id)?.setupBy;
    }

    /**
     * A setup link was minted for the account. The first one takes it off the relay's other machines, unless an admin
     * chose machines for it already; the admin can tick some again in the account's settings.
     */
    markSetUp(id: string, by: string): boolean {
        const a = this.list.find((x) => x.id === id);
        if (!a || id === MAIN) return false;
        if (a.setupBy !== by) {
            a.setupBy = by;
            a.machines ??= [];
            this.save();
        }
        return true;
    }

    /** Runs on none of the relay's own machines, only on machines bound to it (or nowhere yet). */
    ownMachinesOnly(id: string): boolean {
        const a = this.list.find((x) => x.id === id);
        return !!a && id !== MAIN && (a.machines ? a.machines.length === 0 : !!a.setupBy);
    }

    /**
     * Whether a machine that is not bound to an account (one of the relay's own) serves the account. 'main' runs on all
     * of them; another account on those an admin ticked, or on all without a choice, except an account set up before
     * the choice existed, which ran on its own computer only.
     */
    runsOn(id: string, machine: string): boolean {
        if (id === MAIN) return true;
        const a = this.list.find((x) => x.id === id);
        if (!a) return false;
        return a.machines ? a.machines.includes(machine) : !a.setupBy;
    }

    ids(): string[] {
        return this.list.map((a) => a.id);
    }

    deletedIds(): string[] {
        return Object.keys(this.deleted);
    }

    get(id: string): RelayAccount | undefined {
        const a = this.list.find((x) => x.id === id);
        return a && toPublic(a);
    }

    /** By id, user name or name, ignoring case. */
    find(idOrName: string): RelayAccount | undefined {
        const k = idOrName.trim().toLowerCase();
        const a = this.list.find((x) => x.id === k) ?? this.list.find((x) => x.handle === k) ?? this.list.find((x) => x.name.toLowerCase() === k);
        return a && toPublic(a);
    }

    isAdmin(id: string): boolean {
        return id === MAIN || !!this.list.find((x) => x.id === id)?.admin;
    }

    private nameFree(name: string, except?: string): boolean {
        return !this.list.some((x) => x.id !== except && x.name.toLowerCase() === name.toLowerCase());
    }

    create(name: string, admin = false, reach: Reach = 'all', machines?: string[]): RelayAccount | 'name_taken' | 'invalid' {
        const n = name.trim().slice(0, MAX_NAME);
        if (!n || this.list.length >= MAX_ACCOUNTS) return 'invalid';
        if (!this.nameFree(n)) return 'name_taken';
        const base = slug(n);
        let id = base;
        for (let i = 2; this.list.some((x) => x.id === id) || id in this.deleted; i++) id = `${base}-${i}`;
        const a: StoredAccount = { id, name: n, handle: this.freeHandle(id), admin, created: new Date().toISOString(), reach, ...(machines ? { machines: machineList(machines) } : {}) };
        this.list.push(a);
        this.save();
        return toPublic(a);
    }

    update(id: string, change: AccountChange): AccountResult {
        const a = this.list.find((x) => x.id === id);
        if (!a) return 'invalid';
        // Checked before anything changes: a refused request leaves the account as it was
        const handle = change.handle === undefined ? undefined : change.handle.trim().toLowerCase();
        if (handle !== undefined && handle !== a.handle) {
            if (!isHandle(handle) || a.demo) return 'invalid';
            // Nor someone else's name: that person signs in with it, and a user name is found first
            if (!this.handleFree(handle, id) || !this.nameFree(handle, id)) return 'handle_taken';
        }
        if (change.name !== undefined) {
            const n = change.name.trim().slice(0, MAX_NAME);
            if (!n) return 'invalid';
            if (a.demo && n !== a.name) return 'invalid';
            if (!this.nameFree(n, id)) return 'name_taken';
            a.name = n;
        }
        if (change.password !== undefined) {
            // The owner's password belongs to the relay's setup (owner.ts), not to this file
            if (id === MAIN || a.demo || change.password.length < MIN_TOKEN_LENGTH || change.password.length > 256) return 'invalid';
            a.hash = hashPassword(change.password);
        }
        if (change.admin !== undefined && id !== MAIN) a.admin = change.admin;
        if (change.reach !== undefined && id !== MAIN) a.reach = change.reach;
        // only the refusal is stored: an account from before this right may
        if (change.manageBots !== undefined && id !== MAIN) {
            if (change.manageBots) delete a.manageBots;
            else a.manageBots = false;
        }
        if (change.contacts !== undefined && id !== MAIN) {
            a.contacts = [...new Set(change.contacts.filter((c) => c !== id && this.list.some((x) => x.id === c)))];
        }
        // null: every machine of the relay, also those to come
        if (change.machines !== undefined && id !== MAIN) {
            if (change.machines === null) delete a.machines;
            else a.machines = machineList(change.machines);
        }
        if (handle !== undefined && handle !== a.handle) {
            // Every former one is kept: released, it could go to someone else, who would get this account's messages
            if (a.handle) a.formerHandles = [...(a.formerHandles ?? []), a.handle].filter((h) => h !== handle);
            a.handle = handle;
        }
        // null removes the picture; anything but a small image is refused
        if (change.avatar === null) delete a.avatar;
        else if (change.avatar !== undefined) {
            if (!isAccountAvatar(change.avatar)) return 'invalid';
            a.avatar = change.avatar;
        }
        this.save();
        return 'ok';
    }

    /**
     * The demo accounts named in the relay's settings: created where missing (a customer's reach, no admin), the
     * password set to `password`. Returns the ids it created.
     */
    ensureDemo(names: string[], password: string): string[] {
        const created: string[] = [];
        for (const name of names) {
            let a = this.list.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
            if (!a) {
                const made = this.create(name, false, 'admins');
                if (typeof made === 'string') continue;
                a = this.list.find((x) => x.id === made.id)!;
                created.push(a.id);
            }
            if (a.id === MAIN) continue;
            a.demo = true;
            a.admin = false;
            if (!a.hash || !checkPassword(a.hash, password)) a.hash = hashPassword(password);
        }
        if (names.length) this.save();
        return created;
    }

    isDemo(id: string): boolean {
        return !!this.list.find((x) => x.id === id)?.demo;
    }

    remove(id: string): boolean {
        if (id === MAIN || !this.list.some((x) => x.id === id)) return false;
        this.list = this.list.filter((x) => x.id !== id);
        // Nobody keeps naming an account that is gone
        for (const x of this.list) if (x.contacts?.includes(id)) x.contacts = x.contacts.filter((c) => c !== id);
        this.deleted[id] = new Date().toISOString();
        this.save();
        return true;
    }

    /**
     * The password of an account other than 'main'; one without a password set cannot sign in with one, nor one
     * whose SHA-256 hash dates from before 0.1.2 (an admin sets it again).
     */
    passwordMatches(id: string, password: string): boolean {
        const hash = this.list.find((x) => x.id === id)?.hash;
        return !!hash && checkPassword(hash, password);
    }
}

/** Machine names as the relay keeps them (lowercase), each once. */
function machineList(names: string[]): string[] {
    return [...new Set(names.map((m) => m.trim().toLowerCase()).filter(Boolean))].slice(0, MAX_MACHINES);
}

/** Whether a request's `machines` is a list of names (or null for all). */
export function isMachineList(x: unknown): x is string[] | null {
    return x === null || (Array.isArray(x) && x.length <= MAX_MACHINES && x.every((m) => typeof m === 'string' && m.length <= 64));
}

const reachOf = (a: StoredAccount): Reach => (a.reach === 'admins' || a.reach === 'listed' ? a.reach : 'all');

/** An admin always may, so taking the right away holds only while the account is none. */
const mayManageBots = (a: StoredAccount): boolean => a.id === MAIN || a.admin || a.manageBots !== false;

function toPublic(a: StoredAccount): RelayAccount {
    return {
        id: a.id, name: a.name, admin: a.id === MAIN || a.admin, created: a.created, reach: reachOf(a), manageBots: mayManageBots(a),
        ...(reachOf(a) === 'listed' ? { contacts: a.contacts ?? [] } : {}), ...(a.setupBy ? { setupBy: a.setupBy } : {}),
        ...(a.machines ? { machines: a.machines } : {}), ...(a.avatar ? { avatar: a.avatar } : {}), ...(a.demo ? { demo: true } : {}),
        ...(a.handle ? { handle: a.handle } : {}),
    };
}

function toPerson(a: StoredAccount): Person {
    return {
        id: a.id, name: a.name, admin: a.id === MAIN || a.admin, reach: reachOf(a), ...(reachOf(a) === 'listed' ? { contacts: a.contacts ?? [] } : {}),
        ...(a.avatar ? { avatar: a.avatar } : {}), ...(a.demo ? { demo: true } : {}), ...(a.handle ? { handle: a.handle } : {}),
        ...(mayManageBots(a) ? {} : { manageBots: false }),
    };
}
