// The accounts this machine serves: one BotManager per account, created and started in that account's context
// (store.ts), so its timers and sessions keep to its data. Which accounts there are comes from the relay; a relay
// without accounts (or before its hello) gets 'main' only, as it would take every other account for 'main'.
//
// A deleted account's folder is moved to deleted-accounts/ instead of being removed: the order comes from the relay,
// which must not be able to destroy what it cannot read. After DELETED_KEEP_DAYS it is removed for good (the deletion
// page on openfolk.app promises that); until then the owner of the machine can undo a mistake.
//
// A machine joined by a setup link is bound to one account (store.ts machineBinding): it serves that account only, and
// a person chat with an account it does not serve goes through the relay (person-route.ts).

import fs from 'node:fs';
import path from 'node:path';
import { accountFolder, dataPath, DEFAULT_ACCOUNT, inAccount, isAccountId, isRetired, machineBinding, ownerAccount, retireAccount, setMachineBinding } from './store.ts';
import { removeTree } from './remove-tree.ts';
import { accountHandler, type AccountRouter, type RelayHandler } from './relay-client.ts';
import { setAddressDomain, setPeople, type AddressInfo } from './people.ts';
import type { PersonRoute } from './person-route.ts';
import type { McpServersFrame } from './mcp-servers.ts';
import type { Envelope, HistoryEntry, McpServersState, PeerData, Person, PublicIdentity, RemoteUser } from '../../shared/protocol.ts';

/**
 * What another account's manager is asked for: a person chat's half of a message or of a like (people.ts), and the
 * account's MCP servers, which the machine's owner manages (#122).
 */
export interface PersonInbox {
    mcpServersFor(frame: McpServersFrame, tell: (state: McpServersState) => void): void;
    fromPerson(from: string, entry: HistoryEntry, kind?: 'message' | 'handover'): void;
    likeFromPerson(from: string, entryId: string, on: boolean, at: string): void;
    deleteFromPerson(from: string, entryId: string): void;
    readByPerson(from: string, until: string): void;
    askAnswered(from: string, entryId: string, option: string | null): void;
}

/** What the router needs of a BotManager; agent.ts implements it. */
export interface AccountManager extends RelayHandler {
    start(): void;
    close(): void;
    busy(): boolean;
    workingNames(): string[];
    inUse(): boolean;
    othersInUse: () => boolean;
    /** Runs `fn` with another account's manager, in that account's context; false if this machine does not serve it. */
    otherAccount: (account: string, fn: (m: PersonInbox) => void) => boolean;
    /** To an account this machine does not serve, through the relay; `replace` drops an older one of the same kind. */
    toAccount: (account: string, data: PeerData, replace?: boolean) => void;
    /** Chats across relays (remote-chat.ts): into the outbox, who is behind an address, acknowledgements, the account's keys. */
    toRemote: (to: string, data: PeerData, replace?: boolean) => void;
    remoteLookup: (address: string) => Promise<RemoteUser | 'unknown' | 'unreachable' | 'unsupported'>;
    remoteAck: (to: string, id: string) => void;
    remoteAcknowledged: (from: string, ids: string[]) => void;
    remoteRepeated: (id: string) => boolean;
    remoteForget: (to: string) => void;
    remoteRetry: (to: string) => void;
    toRelayIdentity: (identity: PublicIdentity) => void;
    remoteInbound(from: string, id: string, envelope: Envelope): void;
    remoteDelivered(to: string, data: PeerData, ok: boolean): void;
    addressChanged(): void;
    /** Person route: data from account `from` on another machine. */
    personInbound(from: string, data: PeerData): void;
    /** This machine is bound to the manager's account, set up by `setupBy` (on every connect). */
    boundTo(setupBy: string | undefined): void;
    /** The relay's list of people changed. */
    peopleChanged(): void;
    mcpServersFor(frame: McpServersFrame, tell: (state: McpServersState) => void): void;
    fromPerson(from: string, entry: HistoryEntry, kind?: 'message' | 'handover'): void;
    likeFromPerson(from: string, entryId: string, on: boolean, at: string): void;
    deleteFromPerson(from: string, entryId: string): void;
    readByPerson(from: string, until: string): void;
    askAnswered(from: string, entryId: string, option: string | null): void;
}

/** Days a deleted account's data stays in deleted-accounts/ before it is removed. */
export const DELETED_KEEP_DAYS = 30;

/**
 * Removes what deleted-accounts/ has held longer than DELETED_KEEP_DAYS; returns the folders removed. The time is the
 * one in the folder's name (written by `deleted`), the folder's own time for one named otherwise.
 */
export function purgeDeletedAccounts(now = Date.now()): string[] {
    const dir = dataPath('deleted-accounts');
    let names: string[];
    try { names = fs.readdirSync(dir); } catch { return []; }
    const removed: string[] = [];
    for (const name of names) {
        const folder = path.join(dir, name);
        const stamp = /-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/.exec(name);
        let at = stamp ? Date.parse(`${stamp[1]}T${stamp[2]}:${stamp[3]}:${stamp[4]}.${stamp[5]}Z`) : NaN;
        if (Number.isNaN(at)) {
            try { at = fs.statSync(folder).mtimeMs; } catch { continue; }
        }
        if (now - at < DELETED_KEEP_DAYS * 86_400_000) continue;
        try {
            removeTree(folder, 5);
            removed.push(name);
        } catch (e) {
            console.log(`accounts: ${name} not removed from deleted-accounts: ${(e as Error).message}`);
        }
    }
    return removed;
}

export class Accounts implements AccountRouter {
    private managers = new Map<string, { manager: AccountManager; handler: RelayHandler }>();
    /** The relay knows accounts; until then only 'main' is served. */
    private multi = false;
    private create: (account: string) => AccountManager;
    private log: (text: string) => void;
    /** Messages to accounts on other machines (index.ts sets it once the relay client exists). */
    route: PersonRoute | null = null;
    /** Messages to people on other relays, and what the relay client does for them (index.ts sets these). */
    remoteRoute: PersonRoute | null = null;
    remoteLookup: (address: string) => Promise<RemoteUser | 'unknown' | 'unreachable' | 'unsupported'> = () => Promise.resolve('unsupported');
    sendIdentity: (identity: PublicIdentity, account: string) => void = () => undefined;
    private purgeTimer: ReturnType<typeof setInterval> | null = null;

    /** `create` is called in the account's context. */
    constructor(create: (account: string) => AccountManager, log: (text: string) => void = (text) => console.log(`accounts: ${text}`)) {
        this.create = create;
        this.log = log;
    }

    /** Serves the machine's owner ('main', or the account it is bound to) from the start, before the relay is reached. */
    start(): void {
        this.serve(ownerAccount());
        this.purge();
        this.purgeTimer ??= setInterval(() => this.purge(), 86_400_000);
        this.purgeTimer.unref?.();
    }

    private purge(): void {
        for (const name of purgeDeletedAccounts()) this.log(`deleted account ${name} removed for good after ${DELETED_KEEP_DAYS} days`);
    }

    private serve(account: string): { manager: AccountManager; handler: RelayHandler } {
        const known = this.managers.get(account);
        if (known) return known;
        const manager = inAccount(account, () => this.create(account));
        manager.othersInUse = () => [...this.managers].some(([id, m]) => id !== account && m.manager.inUse());
        manager.otherAccount = (id, fn) => {
            const other = this.managers.get(id);
            if (!other || id === account) return false;
            inAccount(id, () => fn(other.manager));
            return true;
        };
        manager.toAccount = (id, data, replace) => this.route?.send(account, id, data, replace);
        manager.toRemote = (to, data, replace) => this.remoteRoute?.send(account, to, data, replace);
        manager.remoteLookup = (address) => this.remoteLookup(address);
        manager.remoteAcknowledged = (from, ids) => this.remoteRoute?.acknowledged(from, ids);
        manager.remoteRepeated = (id) => this.remoteRoute?.repeated(id) ?? false;
        manager.remoteForget = (to) => this.remoteRoute?.forgetTo(account, to);
        manager.toRelayIdentity = (identity) => this.sendIdentity(identity, account);
        manager.remoteAck = (to, id) => this.remoteRoute?.acknowledge(account, to, id);
        manager.remoteRetry = (to) => this.remoteRoute?.retry(Date.now(), true, to);
        const entry = { manager, handler: accountHandler(account, manager) };
        this.managers.set(account, entry);
        inAccount(account, () => manager.start());
        if (account !== DEFAULT_ACCOUNT) this.log(`serving account ${account}`);
        return entry;
    }

    private stop(account: string): void {
        const m = this.managers.get(account);
        if (!m) return;
        this.managers.delete(account);
        inAccount(account, () => m.manager.close());
    }

    handler(account: string): RelayHandler | null {
        // A deleted account's traffic still on its way (its browsers closing) finds nobody
        if (!isAccountId(account) || isRetired(account)) return null;
        if (account !== ownerAccount() && !this.multi) return null;
        // A bound machine serves its account and nothing else, whatever arrives
        const bound = machineBinding()?.account;
        if (bound && account !== bound) return null;
        // Traffic of an account whose "account_added" is still on its way
        return this.serve(account).handler;
    }

    all(): RelayHandler[] {
        return [...this.managers.values()].map((m) => m.handler);
    }

    served(): string[] {
        return [...this.managers.keys()].sort();
    }

    hello(accounts: string[] | null, deleted: string[], bound?: { account: string; setupBy?: string }, people?: Person[]): void {
        if (people) setPeople(people);
        // The relay is the one that knows: bound by a setup link, or (again) a machine of the relay's owner
        const binding = bound && isAccountId(bound.account) ? { account: bound.account, ...(isAccountId(bound.setupBy) ? { setupBy: bound.setupBy } : {}) } : null;
        if (accounts) {
            const before = machineBinding()?.account;
            setMachineBinding(binding);
            if (binding && before !== binding.account) this.log(`this machine serves account ${binding.account} only (setup link)`);
            if (!binding && before) this.log(`this machine is no longer bound to account ${before}`);
        }
        if (!accounts) {
            this.multi = false;
            for (const id of this.served()) if (id !== ownerAccount()) this.stop(id);
            return;
        }
        this.multi = true;
        if (binding) {
            for (const id of this.served()) if (id !== binding.account) this.stop(id);
            const m = this.serve(binding.account);
            inAccount(binding.account, () => m.manager.boundTo(binding.setupBy));
            return;
        }
        for (const id of deleted) this.deleted(id);
        // Accounts this relay does not have (the one a machine was bound to, before it was disconnected) rest; their data stays
        for (const id of this.served()) if (id !== DEFAULT_ACCOUNT && !accounts.includes(id)) this.stop(id);
        for (const id of accounts) if (isAccountId(id) && !deleted.includes(id)) this.serve(id);
        // 'main' is served from the start; a machine that was bound before serves it again now
        this.serve(DEFAULT_ACCOUNT);
    }

    /** The account no longer runs on this machine (an admin's choice, a setup link): stop serving it, its data stays where it is. */
    released(account: string): void {
        if (account === ownerAccount() || !this.managers.has(account)) return;
        this.stop(account);
        this.log(`account ${account} no longer runs on this machine, its data stays`);
    }

    /**
     * Person route: to the receiving account's manager, if this machine serves it; a copy that came before is dropped.
     * Each one taken in, a copy too, is acknowledged to the sender; an acknowledgement goes to the outbox.
     */
    person(from: string, to: string, data: PeerData, id?: string): void {
        const m = this.managers.get(to);
        if (!m || !isAccountId(from)) {
            this.log(`person message for account ${to}, which this machine does not serve: dropped`);
            return;
        }
        if (data.kind === 'person_ack') {
            this.route?.acknowledged(from, data.ids);
            return;
        }
        if (id) this.route?.acknowledge(to, from, id);
        if (id && this.route?.repeated(id)) return;
        inAccount(to, () => m.manager.personInbound(from, data));
    }

    /** An envelope from another relay for account `to`, if this machine serves it. */
    remote(from: string, to: string, id: string, envelope: Envelope): void {
        const m = this.managers.get(to);
        if (!m) {
            this.log(`envelope for account ${to}, which this machine does not serve: dropped`);
            return;
        }
        inAccount(to, () => m.manager.remoteInbound(from, id, envelope));
    }

    /** The relay's address domain (null = no chats across relays): every account tells its keys and its browsers. */
    federation(info: AddressInfo): void {
        setAddressDomain(info);
        for (const [id, m] of this.managers) inAccount(id, () => m.manager.addressChanged());
    }

    /** The remote outbox: a message of account `from` arrived at `to` or was given up. */
    remoteDone(from: string, to: string, data: PeerData, ok: boolean): void {
        const m = this.managers.get(from);
        if (m) inAccount(from, () => m.manager.remoteDelivered(to, data, ok));
    }

    /** The relay's accounts with names and reach (person chats); every account's browsers get their contacts again. */
    people(list: Person[]): void {
        setPeople(list);
        for (const [id, m] of this.managers) inAccount(id, () => m.manager.peopleChanged());
    }

    added(account: string): void {
        if (this.multi && isAccountId(account) && !machineBinding()) this.serve(account);
    }

    deleted(account: string): void {
        if (!isAccountId(account) || account === DEFAULT_ACCOUNT) return;
        this.route?.forget(account);
        this.remoteRoute?.forget(account);
        this.stop(account);
        // The account this machine was bound to is gone, and with it the machine's place on that relay
        if (machineBinding()?.account === account) setMachineBinding(null);
        retireAccount(account);
        const folder = accountFolder(account);
        if (!fs.existsSync(folder)) return;
        const target = dataPath('deleted-accounts', `${account}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.renameSync(folder, target);
        this.log(`account ${account} deleted, its data moved to ${target}`);
    }

    busy(): boolean {
        return [...this.managers.values()].some((m) => m.manager.busy());
    }

    workingNames(): string[] {
        return [...this.managers].flatMap(([id, m]) => inAccount(id, () => m.manager.workingNames()));
    }

    close(): void {
        if (this.purgeTimer) clearInterval(this.purgeTimer);
        this.purgeTimer = null;
        for (const id of this.served()) this.stop(id);
    }
}
