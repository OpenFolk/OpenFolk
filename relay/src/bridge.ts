// Connects the browsers with the backends of the user's machines (one per machine).
// Stores no messages; each one is only passed through. The only thing recorded permanently is when a backend
// was last connected (machines-seen.ts).
//
// Browser -> backend: to the machine in `machine`, otherwise to the alphabetically first machine awake.
// Backend -> browser: the relay inserts the machine's name into the frame (`machine`).
// Backend -> backend: `{ peer, to? }` goes to one or all other machines (sync, jobs).
// With end-to-end encryption, frames and sync are of type 'e2e'; the relay then only sees the routing.
//
// Every browser belongs to an account (accounts.ts) and sees only that account's frames. A backend serves every
// account if it signs in with X-Accounts: 1; an older one does not know the field and would take everything for its
// own data, so it gets the traffic of 'main' only.
//
// Which of the relay's own machines serve an account other than 'main' is the account's choice (Accounts.runsOn); the
// relay tells a backend with account_added and account_released when that changes, its data stays on the machine.
//
// A machine joined by a setup link is bound to one account (owner.ts): it serves that account only. Such a machine belongs to someone else (an employee, a customer), so nothing of other
// accounts reaches it, not even machine names, and nothing it sends counts for another account. Person chats and
// setups cross that line through the person route: one message to one awake machine of the other account, allowed by
// the relay's accounts (Accounts.mayRoute).

import { randomUUID } from 'node:crypto';
import type WebSocket from 'ws';
import { MAIN } from './accounts.ts';
import { cleanAnswer } from './assistants.ts';
import { cleanPush } from './push-service.ts';
import type { MachinesSeen } from './machines-seen.ts';
import {
    reaches, type AgentInbound, type AgentOutbound, type ClientFrame, type ClientMessage, type E2eFrame, type MachineClash, type McpAnswer, type McpCall, type NativePushChannel,
    type NativePushMessage, type NativePushSubscription, type PairBox, type Person, type RelayRequest, type ServerFrame, type WakeEntry,
    isEnvelope, isPublicIdentity, type DeliverResult, type Envelope, type PublicIdentity, type RemoteUser,
} from '../../shared/protocol.ts';

type HookFrame = Extract<AgentInbound, { type: 'hook' }>;

/** After this many minutes a woken machine that connects no longer counts as "just woken". */
const WAKE_WINDOW_MIN = 15;
/** How long an existing connection may take to answer a ping before it counts as dead. */
const DUPLICATE_CHECK_MS = 5_000;
/** The same security warning at most this often as a push. */
const WARNING_INTERVAL_MS = 10 * 60_000;

const RELAY_REQUESTS = new Set<string>(['wake_status', 'wake', 'devices', 'device_logout', 'accounts', 'account_create', 'account_update', 'account_delete', 'account_invite', 'pair_request', 'pair_approve', 'totp_status', 'totp_begin', 'totp_confirm', 'totp_off', 'machine_tokens', 'machine_token_remove', 'machine_own', 'federation', 'federation_set', 'mailbox_set']);

export type WarningCode = Extract<AgentInbound, { type: 'warning' }>['code'];

export interface ClientContext {
    device: string;
    account: string;
}

export type RelayRequestHandler = (request: RelayRequest, reply: (f: ServerFrame) => void, context: ClientContext) => void;

interface Client {
    ws: WebSocket;
    device: string;
    account: string;
}

interface Agent {
    ws: WebSocket;
    name: string;
    /** Signed in with X-Accounts: 1, so it keeps accounts apart. */
    accounts: boolean;
    /** Where it connected from: a second sign-in from the same address is a restart, not an intruder. */
    ip: string;
    /** Joined by a setup link: serves this account only. */
    bound?: string;
    /** Its own computer name (X-Host); missing with backends before it and in containers. */
    host?: string;
}

/**
 * How long the app names a computer turned away under the name of a connected machine. Such a backend knocks again
 * every 30 minutes at the latest, so the notice stays while it goes on, and goes an hour after it stopped.
 */
const CLASH_KEEP_MS = 60 * 60_000;

/**
 * Bytes waiting for a machine before the relay drops it: every config change is a snapshot of several MB, and a machine
 * reading slowly must not fill the relay's memory for everyone. It connects again and gets the current state.
 */
const MAX_BUFFERED_AGENT = 48 * 1024 * 1024;

/** Bytes waiting for a machine above which it takes nothing more from other relays (they try again later). */
const MAX_BUFFERED_REMOTE = 12 * 1024 * 1024;

/** Bytes waiting for a client before the relay gives up on it: a few file downloads (20 MB each, base64). */
const MAX_BUFFERED = 96 * 1024 * 1024;

/** A broadcast serializes its frame once, and not at all when nobody takes it. */
function once(make: () => string): () => string {
    let text: string | undefined;
    return () => text ??= make();
}

export class Bridge {
    private clients = new Map<string, Client>();
    private agents = new Map<string, Agent>();
    /** Machines just woken: since when and for which routines (empty = woken from the app). */
    private woken = new Map<string, { since: number; routines: { id: string; at: string }[] }>();
    /** Wake schedule of a backend (routines with `wake`), see wake-schedule.ts. */
    onWakeSchedule: (schedule: WakeEntry[]) => void = () => undefined;
    /** Webhook calls for a machine being woken, handed over when its backend connects (hooks.ts). */
    private heldHooks = new Map<string, { since: number; frames: HookFrame[] }>();
    /** The webhooks of an account's routines, from one of its backends (hooks.ts). */
    onHooks: (account: string, entries: unknown) => void = () => undefined;
    /**
     * Push to the apps on behalf of a backend without APNs/FCM credentials (server.ts wires push-native.ts in).
     * `pushChannels` is what the relay tells every backend on connect; empty = the relay cannot deliver.
     */
    pushChannels: NativePushChannel[] = [];
    /** The relay's own version, told to every backend in relay_hello (relay.ts sets it); empty = not told. */
    version = '';
    onPush: (subscriptions: NativePushSubscription[], message: NativePushMessage) => Promise<NativePushSubscription[]> = async () => [];
    /** A backend's answer to "first_device" (relay.ts passes the box to the waiting device). */
    onFirstDevice: (id: string, box: PairBox | undefined, error: string | undefined) => void = () => undefined;
    /** The accounts there are and the deleted ones, for the hello of a backend that knows accounts. */
    accountList: () => { ids: string[]; deleted: string[]; people: Person[] } = () => ({ ids: [MAIN], deleted: [], people: [] });
    /** The admin who set an account up with a setup link. */
    setupBy: (account: string) => string | undefined = () => undefined;
    /** Whether one of the relay's own machines (not bound to an account) serves the account (Accounts.runsOn). */
    runsOn: (account: string, machine: string) => boolean = (account) => account === MAIN;
    /** May account `from` send to account `to` through the person route (Accounts.mayRoute). */
    mayRoute: (from: string, to: string) => boolean = () => false;
    /** Chats across relays (federation.ts), set by relay.ts. */
    identityChanged: (account: string, identity: PublicIdentity) => void = () => undefined;
    remoteDeliver: (account: string, to: string, id: string, envelope: Envelope) => Promise<DeliverResult> = () => Promise.resolve('unsupported');
    remoteLookup: (address: string) => Promise<RemoteUser | 'unknown' | 'unreachable' | 'unsupported'> = () => Promise.resolve('unsupported');
    /** What a backend hears about the addresses of the accounts it serves. */
    federationFrame: (serves: (account: string) => boolean) => Extract<AgentInbound, { type: 'federation' }> = () => ({ type: 'federation', domain: null });
    /** A backend connected: the accounts it serves may have envelopes waiting at other relays. */
    agentReady: (machine: string) => void = () => undefined;
    /** Machines bound to an account, also those not connected: name -> account. */
    boundMachines: () => Map<string, string> = () => new Map();
    private lastWarning = new Map<string, number>();
    /** Computers turned away under the name of a connected machine, by their own name (connectAgent). */
    private clashes = new Map<string, MachineClash>();
    private relayRequest: RelayRequestHandler;
    private seen?: MachinesSeen;
    constructor(relayRequest: RelayRequestHandler, seen?: MachinesSeen) {
        this.relayRequest = relayRequest;
        this.seen = seen;
    }

    /** Records the connected machines as seen (the relay calls this every minute). */
    recordSeen(): void {
        this.seen?.record(this.online());
    }

    online(): string[] {
        return [...this.agents.keys()].sort();
    }

    /** Asks one backend of the main account to sign in a first device; false when none is connected. */
    firstDevice(id: string, pk: string): boolean {
        const agent = [...this.agents.values()].find((a) => this.serves(a, MAIN));
        if (!agent) return false;
        this.toAgent(agent.ws, { type: 'first_device', id, pk });
        return true;
    }

    /**
     * A webhook call to the machine `machine` (empty: any awake machine of the account), if one serving the account is
     * awake; the machine it went to, otherwise null.
     */
    deliverHook(account: string, machine: string, frame: HookFrame): string | null {
        const target = machine ? this.agents.get(machine) : [...this.agents.values()].sort((a, b) => a.name.localeCompare(b.name)).find((a) => this.serves(a, account));
        if (!target || !this.serves(target, account) || (account !== MAIN && !target.accounts)) return null;
        this.toAgent(target.ws, frame);
        return target.name;
    }

    /**
     * Holds a call for a machine being woken: the newest per routine, until its backend connects (at most
     * WAKE_WINDOW_MIN). Returns whether the machine is already being woken for a call, so it need not be woken again.
     */
    holdHook(machine: string, frame: HookFrame): boolean {
        const old = this.heldHooks.get(machine);
        const fresh = old && Date.now() - old.since < WAKE_WINDOW_MIN * 60_000 ? old : undefined;
        const frames = [...(fresh?.frames ?? []).filter((f) => f.routineId !== frame.routineId), { ...frame, woken: true }].slice(-20);
        this.heldHooks.set(machine, { since: fresh?.since ?? Date.now(), frames });
        return !!fresh;
    }

    /** The connector of an account for voice assistants, from one of its backends (assistants.ts); null = off. */
    onAssistants: (account: string, entry: unknown) => void = () => undefined;
    /** Calls of voice assistants waiting for their backend's answer, in memory only. */
    private mcpCalls = new Map<string, { agent: Agent; done: (answer: McpAnswer | null) => void }>();

    /**
     * A call to an account's connector, to the machine `machine` (empty: any awake one of the account), and its answer;
     * null when that machine is off or goes away, or does not answer within `ms`.
     */
    askAssistant(account: string, machine: string, hash: string, call: McpCall, ms: number): Promise<McpAnswer | null> {
        const agent = machine ? this.agents.get(machine) : [...this.agents.values()].sort((a, b) => a.name.localeCompare(b.name)).find((a) => this.serves(a, account));
        if (!agent || !this.serves(agent, account) || (account !== MAIN && !agent.accounts)) return Promise.resolve(null);
        const id = randomUUID();
        return new Promise((resolve) => {
            const timer = setTimeout(() => done(null), ms);
            const done = (answer: McpAnswer | null) => {
                clearTimeout(timer);
                this.mcpCalls.delete(id);
                resolve(answer);
            };
            this.mcpCalls.set(id, { agent, done });
            this.toAgent(agent.ws, { type: 'mcp', id, hash, call, ...(account === MAIN ? {} : { account }) });
        });
    }

    get agentOnline(): boolean {
        return this.agents.size > 0;
    }

    /** Remembers that a machine was just woken; if it connects soon, its backend is told. */
    markWoken(host: string, routines: { id: string; at: string }[] = []): void {
        // If the backend was already connected, the machine was running already; nothing to report then
        if (this.agents.has(host)) return;
        const old = this.woken.get(host);
        this.woken.set(host, { since: Date.now(), routines: [...(old?.routines ?? []), ...routines] });
    }

    /**
     * Security warning to a machine (as push), by default the first one awake that serves the account. The backend
     * renders it in the user's language. `throttleKey` limits the same kind of warning to one push every 10 minutes.
     */
    warn(code: WarningCode, params: Record<string, string>, to?: string, throttleKey = `${code}:${JSON.stringify(params)}`, account = MAIN): void {
        this.log(`Warning ${code} ${JSON.stringify(params)}${account === MAIN ? '' : ` (account ${account})`}`);
        const last = this.lastWarning.get(throttleKey) ?? 0;
        if (Date.now() - last < WARNING_INTERVAL_MS) return;
        this.lastWarning.set(throttleKey, Date.now());
        const target = to ?? this.online().find((m) => this.serves(this.agents.get(m)!, account));
        const agent = target ? this.agents.get(target) : undefined;
        if (agent && this.serves(agent, account)) this.toAgent(agent.ws, { type: 'warning', code, params, ...(account === MAIN ? {} : { account }) });
    }

    /** Disconnects the backend of a machine whose token was removed. */
    disconnectAgent(machine: string): boolean {
        const agent = this.agents.get(machine);
        if (!agent) return false;
        agent.ws.close(4004, 'Machine logged out');
        return true;
    }

    /** Disconnects all browsers of a logged-out device immediately. */
    disconnectDevice(device: string): number {
        let n = 0;
        for (const c of this.clients.values()) {
            if (c.device === device) {
                c.ws.close(4004, 'Device logged out');
                n++;
            }
        }
        return n;
    }

    /** A new account: the backends start serving it. */
    accountAdded(account: string): void {
        for (const a of this.agents.values()) if (a.accounts && this.serves(a, account)) this.toAgent(a.ws, { type: 'account_added', account });
    }

    /** An envelope from another relay to the first awake machine that serves the account; false if none does. */
    remoteInbound(account: string, from: string, id: string, envelope: Envelope): boolean | 'busy' {
        const machine = this.online().find((m) => this.agents.get(m)!.accounts && this.serves(this.agents.get(m)!, account));
        if (!machine) return false;
        const { ws } = this.agents.get(machine)!;
        // Strangers must not fill the queue of a machine until toAgent drops its connection
        if (ws.bufferedAmount > MAX_BUFFERED_REMOTE) return 'busy';
        this.toAgent(ws, { type: 'remote', from, to: account, id, envelope });
        return true;
    }

    /** To the backends that serve one of these accounts. */
    toFederated(frame: Extract<AgentInbound, { type: 'remote_awake' }>, accounts: string[]): void {
        for (const a of this.agents.values()) if (a.accounts && accounts.some((id) => this.serves(a, id))) this.toAgent(a.ws, frame);
    }

    /** The addresses of this relay's accounts changed: every backend hears those of the accounts it serves. */
    federationChanged(): void {
        for (const a of this.agents.values()) if (a.accounts) this.toAgent(a.ws, this.federationFrame((id) => this.serves(a, id)));
    }

    /** The machines awake that serve the account, to compare with after a change (accountMachinesChanged). */
    servedBy(account: string): Set<string> {
        return new Set([...this.agents.values()].filter((a) => a.accounts && this.serves(a, account)).map((a) => a.name));
    }

    /**
     * The machines an account runs on changed (an admin's choice, a setup link): those that start serving it hear
     * account_added, those that stop account_released (they keep its data), and its browsers get the machines again.
     */
    accountMachinesChanged(account: string, before: Set<string>): void {
        for (const a of this.agents.values()) {
            if (!a.accounts || a.bound) continue;
            const now = this.serves(a, account);
            if (now && !before.has(a.name)) this.toAgent(a.ws, { type: 'account_added', account });
            if (!now && before.has(a.name)) this.toAgent(a.ws, { type: 'account_released', account });
        }
        for (const c of this.clients.values()) if (c.account === account) this.toClient(c.ws, this.agentsFrame(account));
    }

    /** Names or reach changed: the backends get the whole list again (person chats). */
    peopleChanged(people: Person[]): void {
        for (const a of this.agents.values()) if (a.accounts) this.toAgent(a.ws, { type: 'people', list: this.peopleFor(a, people) });
    }

    /**
     * The people a backend learns of. A bound machine belongs to someone else: it hears of its account and the people
     * that account can reach, with their pictures but without whom those may reach in turn.
     */
    private peopleFor(agent: Agent, people: Person[]): Person[] {
        if (!agent.bound) return people;
        const self = people.find((p) => p.id === agent.bound);
        if (!self) return [];
        return people.filter((p) => p === self || reaches(self, p) || this.mayRoute(self.id, p.id))
            .map((p) => (p === self ? p : { id: p.id, name: p.name, admin: p.admin, reach: p.reach === 'listed' ? 'all' : p.reach, ...(p.avatar ? { avatar: p.avatar } : {}) }));
    }

    /** A deleted account: its browsers are disconnected, the backends remove its data. */
    accountDeleted(account: string): void {
        for (const c of this.clients.values()) if (c.account === account) c.ws.close(4004, 'Account deleted');
        for (const a of this.agents.values()) if (a.accounts && (a.bound === account || !a.bound)) this.toAgent(a.ws, { type: 'account_deleted', account });
    }

    /**
     * Whether a backend serves the account: a bound machine only its own, every other one the accounts that run on it
     * (an old backend 'main' only).
     */
    private serves(agent: Agent, account: string): boolean {
        if (agent.bound) return account === agent.bound;
        if (account === MAIN) return true;
        return agent.accounts && this.runsOn(account, agent.name);
    }

    /** Whether the machine `machine` (connected or not) is one an account's browsers see. */
    private visibleTo(machine: string, account: string): boolean {
        const bound = this.boundMachines().get(machine);
        return bound ? bound === account : this.runsOn(account, machine);
    }

    /**
     * Whether an account's browsers may see machine `machine` in the status list and wake it: 'main' every machine,
     * any other account the machines that serve it (its own bound ones, the relay's it runs on). Names of the wake
     * service may differ in case from the machines' names.
     */
    machineVisible(machine: string, account: string): boolean {
        if (account === MAIN) return true;
        return [...new Set([machine, machine.toLowerCase()])].some((m) => this.visibleTo(m, account));
    }

    /** Whether machine `machine` is one the backend sees: a bound machine sees its own kind, every other the unbound. */
    private visibleToAgent(machine: string, agent: Agent): boolean {
        return this.boundMachines().get(machine) === agent.bound;
    }

    /** The heartbeat drops a connection without a pong: a machine by name, so its log can be laid next to this one. */
    noPong(ws: WebSocket): void {
        const agent = [...this.agents.values()].find((a) => a.ws === ws);
        if (agent) this.log(`Agent ${agent.name}: no pong since the last ping, connection dropped (${Math.round(ws.bufferedAmount / 1024)} KB waiting)`);
    }

    private log(text: string): void {
        console.log(`${new Date().toISOString()} ${text}`);
    }

    /** Push for the apps from a backend: only to channels the relay has credentials for, at most 100 devices. */
    private forwardPush(ws: WebSocket, machine: string, push: unknown): void {
        const p = cleanPush(push, this.pushChannels, 100);
        if (!p) return;
        this.onPush(p.subscriptions, p.message).then(
            (gone) => { if (gone.length) this.toAgent(ws, { type: 'push_result', gone }); },
            (e: Error) => this.log(`Push for ${machine} failed: ${e.message}`),
        );
    }

    private toClient(ws: WebSocket, frame: ServerFrame): void {
        this.sendClient(ws, () => JSON.stringify(frame));
    }

    /** `text` is asked only when the frame is really sent; a broadcast hands in one that serializes once. */
    private sendClient(ws: WebSocket, text: () => string): void {
        if (ws.readyState !== ws.OPEN) return;
        // A client that does not read (phone in a dead spot) would let the send buffer grow without end; it reconnects
        // and gets the current state again
        if (ws.bufferedAmount > MAX_BUFFERED) {
            this.log(`client not reading (${Math.round(ws.bufferedAmount / 1048576)} MB waiting), connection dropped`);
            ws.terminate();
            return;
        }
        ws.send(text());
    }

    private toAgent(ws: WebSocket | undefined, data: AgentInbound): void {
        this.sendAgent(ws, () => JSON.stringify(data));
    }

    private sendAgent(ws: WebSocket | undefined, text: () => string): void {
        if (!ws || ws.readyState !== ws.OPEN) return;
        if (ws.bufferedAmount > MAX_BUFFERED_AGENT) {
            const name = [...this.agents.values()].find((a) => a.ws === ws)?.name ?? '?';
            this.log(`Agent ${name} not reading (${Math.round(ws.bufferedAmount / 1048576)} MB waiting), connection dropped`);
            ws.terminate();
            return;
        }
        ws.send(text());
    }

    private toAllClients(frame: ServerFrame, account?: string): void {
        const text = once(() => JSON.stringify(frame));
        for (const c of this.clients.values()) if (account === undefined || c.account === account) this.sendClient(c.ws, text);
    }

    /** To every other backend that serves the account; without one to all. */
    private toAllAgents(data: AgentInbound, except?: string, account?: string): void {
        const text = once(() => JSON.stringify(data));
        for (const [name, a] of this.agents) if (name !== except && (account === undefined || this.serves(a, account))) this.sendAgent(a.ws, text);
    }

    private announceOnline(): void {
        for (const c of this.clients.values()) this.toClient(c.ws, this.agentsFrame(c.account));
        for (const a of this.agents.values()) this.toAgent(a.ws, { type: 'agents', online: this.online().filter((m) => this.visibleToAgent(m, a)) });
    }

    /** The machines an account's browsers see, awake and gone. */
    private agentsFrame(account: string): ServerFrame {
        const online = this.online().filter((m) => this.visibleTo(m, account));
        const gone = Object.fromEntries(Object.entries(this.seen?.gone(this.online()) ?? {}).filter(([m]) => this.visibleTo(m, account)));
        const since = Date.now() - CLASH_KEEP_MS;
        const clashes = [...this.clashes.values()].filter((c) => Date.parse(c.at) > since && this.visibleTo(c.machine, account));
        return { type: 'agents', online, gone, ...(clashes.length ? { clashes } : {}) };
    }

    /** Does the connection answer a ping within a short time? */
    private isAlive(ws: WebSocket): Promise<boolean> {
        if (ws.readyState !== ws.OPEN) return Promise.resolve(false);
        return new Promise((resolve) => {
            const timer = setTimeout(() => { ws.off('pong', pong); resolve(false); }, DUPLICATE_CHECK_MS);
            const pong = () => { clearTimeout(timer); resolve(true); };
            ws.once('pong', pong);
            ws.ping();
        });
    }

    /**
     * A machine name may be connected only once. If the existing connection is still alive, the new one is
     * rejected and the real machine is warned – otherwise anyone with AGENT_TOKEN could pose as that machine and
     * intercept its messages. A dead connection (network loss) is replaced. A second sign-in from the address the
     * machine is already connected from is a restart overlapping its predecessor (a container being redeployed, the
     * backend started twice): rejected the same way, but only logged, as it would warn about itself.
     * With the computer names of both (`host`, X-Host) the relay tells another computer from a restart, also behind one
     * router: such a computer took the name with a copied .env (MACHINE_NAME), and the app names it with the way out.
     */
    async connectAgent(ws: WebSocket, ip: string, machine: string, accounts = false, bound?: string, host?: string): Promise<void> {
        const old = this.agents.get(machine);
        if (old) {
            if (await this.isAlive(old.ws)) {
                const other = Boolean(host && host !== (old.host ?? machine));
                const same = old.ip === ip && !other;
                this.log(`Agent ${machine}: second sign-in from ${ip}${host ? ` (computer ${host})` : ''} rejected, the connected machine answers${same ? ' (same address: a restart, no warning)' : ''}`);
                ws.close(4009, 'Machine name is already connected');
                if (other && host) {
                    this.clashes.set(host, { machine, host, at: new Date().toISOString() });
                    for (const c of this.clients.values()) this.toClient(c.ws, this.agentsFrame(c.account));
                }
                if (!same) this.warn('duplicate_agent', { machine, ip, ...(other && host ? { host } : {}) }, machine, `duplicate:${machine}`);
                return;
            }
            this.log(`Agent ${machine}: old connection no longer answers, replacing it`);
            this.agents.delete(machine);
            old.ws.terminate();
        }
        if (ws.readyState !== ws.OPEN) return;
        // A bound machine has to know of its account to keep it apart; an old backend would take it for 'main'
        if (bound && !accounts) {
            this.log(`Agent ${machine} is bound to account ${bound} but signed in without accounts: rejected`);
            ws.close(4010, 'Update OpenFolk on this machine');
            return;
        }
        const agent: Agent = { ws, name: machine, accounts, ip, ...(bound ? { bound } : {}), ...(host ? { host } : {}) };
        this.agents.set(machine, agent);
        // in under a name of its own now (or the other machine went): nothing to name any more
        if (host) this.clashes.delete(host);
        this.seen?.record([machine]);
        this.log(`Agent ${machine} connected from ${ip}${accounts ? '' : ' (without accounts, serves main only)'}${bound ? ` (bound to account ${bound})` : ''} (${this.online().join(', ')})`);
        const list = this.accountList();
        const setupBy = bound ? this.setupBy(bound) : undefined;
        const ver = { ...(this.version ? { version: this.version } : {}), assistants: true };
        this.toAgent(ws, !accounts
            ? { type: 'relay_hello', pushChannels: this.pushChannels, ...ver }
            : bound
                ? { type: 'relay_hello', pushChannels: this.pushChannels, ...ver, accounts: [bound], deletedAccounts: [], people: this.peopleFor(agent, list.people), bound, ...(setupBy ? { setupBy } : {}) }
                : {
                    type: 'relay_hello', pushChannels: this.pushChannels, ...ver, accounts: list.ids.filter((id) => this.serves(agent, id)), deletedAccounts: list.deleted,
                    people: list.people,
                });
        if (agent.accounts) this.toAgent(ws, this.federationFrame((id) => this.serves(agent, id)));
        this.agentReady(machine);
        this.announceOnline();
        for (const [cid, c] of this.clients) if (this.serves(agent, c.account)) this.toAgent(ws, { type: 'client_open', cid, account: c.account });
        const w = this.woken.get(machine);
        if (w && Date.now() - w.since < WAKE_WINDOW_MIN * 60_000) {
            this.toAgent(ws, w.routines.length ? { type: 'woken', routines: w.routines } : { type: 'woken' });
        }
        this.woken.delete(machine);
        const held = this.heldHooks.get(machine);
        this.heldHooks.delete(machine);
        if (held && Date.now() - held.since < WAKE_WINDOW_MIN * 60_000) {
            for (const f of held.frames) if (this.serves(agent, f.account ?? MAIN)) this.toAgent(ws, f);
        }

        ws.on('message', (raw) => {
            let a: AgentOutbound | LegacyAgentOutbound;
            try {
                a = JSON.parse(raw.toString()) as AgentOutbound | LegacyAgentOutbound;
            } catch {
                return;
            }
            if ('wakeSchedule' in a) {
                this.onWakeSchedule(a.wakeSchedule);
                return;
            }
            // Backends before the English protocol send `weckplan` (mapped in wake-schedule.ts)
            if ('weckplan' in a) {
                this.onWakeSchedule(a.weckplan as WakeEntry[]);
                return;
            }
            if ('hooks' in a) {
                const account = accounts && typeof a.account === 'string' ? a.account : MAIN;
                if (this.serves(agent, account)) this.onHooks(account, a.hooks);
                return;
            }
            if ('mcp' in a) {
                const account = accounts && typeof a.account === 'string' ? a.account : MAIN;
                if (this.serves(agent, account)) this.onAssistants(account, a.mcp);
                return;
            }
            if ('mcpAnswer' in a) {
                // only the machine that was asked answers
                const waiting = typeof a.id === 'string' ? this.mcpCalls.get(a.id) : undefined;
                if (waiting?.agent === agent) waiting.done(cleanAnswer(a.mcpAnswer));
                return;
            }
            if ('person' in a) {
                this.personRoute(agent, machine, a);
                return;
            }
            if ('identity' in a) {
                const account = accounts && typeof a.account === 'string' ? a.account : MAIN;
                if (this.serves(agent, account) && isPublicIdentity(a.identity)) this.identityChanged(account, a.identity);
                return;
            }
            if ('remote' in a) {
                const { from, to, id } = a;
                if (typeof from !== 'string' || typeof to !== 'string' || typeof id !== 'string' || !id || id.length > 64) return;
                const done = (result: DeliverResult) => this.toAgent(ws, { type: 'remote_result', id, result });
                // a machine sends only for an account it serves; the relay sets the address from the account's handle
                if (!this.serves(agent, from) || !isEnvelope(a.remote) || to.length > 300) done('refused');
                else void this.remoteDeliver(from, to, id, a.remote).then(done, () => done('unreachable'));
                return;
            }
            if ('remoteLookup' in a) {
                const id = typeof a.id === 'string' ? a.id.slice(0, 64) : '';
                if (!id || typeof a.remoteLookup !== 'string' || a.remoteLookup.length > 300) return;
                void this.remoteLookup(a.remoteLookup).then(
                    (u) => this.toAgent(ws, typeof u === 'string' ? { type: 'remote_user', id, error: u } : { type: 'remote_user', id, user: u }),
                    () => this.toAgent(ws, { type: 'remote_user', id, error: 'unreachable' }),
                );
                return;
            }
            // A backend without accounts speaks for 'main' whatever it sends
            const account = accounts && 'account' in a && typeof a.account === 'string' ? a.account : MAIN;
            // Nothing a machine sends counts for an account it does not serve: a bound machine is someone else's
            if (!this.serves(agent, account) && ('peer' in a || 'frame' in a)) return;
            if ('peer' in a) {
                const inbound: AgentInbound = { type: 'peer', from: machine, data: a.peer, ...(account === MAIN ? {} : { account }) };
                const to = 'to' in a ? a.to : 'an' in a ? a.an : undefined;
                if (to) {
                    const target = this.agents.get(to);
                    if (target && this.serves(target, account)) this.toAgent(target.ws, inbound);
                } else this.toAllAgents(inbound, machine, account);
                return;
            }
            if ('push' in a) {
                this.forwardPush(ws, machine, a.push);
                return;
            }
            if ('firstDevice' in a) {
                // Only for the main account: its first device is the one this answers
                if (account === MAIN && a.firstDevice && typeof a.firstDevice.id === 'string') this.onFirstDevice(a.firstDevice.id, a.firstDevice.box, a.firstDevice.error);
                return;
            }
            if (!('frame' in a) || !a.frame) return;
            const frame = { ...a.frame, machine } as ServerFrame;
            if (a.cid) {
                const target = this.clients.get(a.cid);
                if (target && target.account === account) this.toClient(target.ws, frame);
            } else {
                this.toAllClients(frame, account);
            }
        });
        ws.on('close', (code) => {
            for (const c of this.mcpCalls.values()) if (c.agent === agent) c.done(null);
            if (this.agents.get(machine) !== agent) return;
            this.agents.delete(machine);
            this.seen?.record([machine]);
            this.log(`Agent ${machine} disconnected (${code})`);
            this.announceOnline();
        });
    }

    /**
     * A message from one account to another on a machine of its own (person chats, setups): to the first awake machine
     * that serves the receiving account, if the sender serves the sending one and the accounts may reach each other.
     * The sender learns whether it went out, so it can try again when the other machine wakes; the relay keeps nothing.
     */
    private personRoute(agent: Agent, machine: string, a: Extract<AgentOutbound, { person: unknown }>): void {
        const { from, to, id } = a;
        if (typeof from !== 'string' || typeof to !== 'string' || typeof id !== 'string' || !agent.accounts) return;
        const allowed = this.serves(agent, from) && this.mayRoute(from, to);
        // `all` (an acknowledgement): every awake machine of the account, as the one waiting for it is not known
        const targets = allowed ? this.online().filter((m) => m !== machine && this.serves(this.agents.get(m)!, to)) : [];
        for (const target of a.all === true ? targets : targets.slice(0, 1)) {
            this.toAgent(this.agents.get(target)!.ws, { type: 'person', from, to, id: id.slice(0, 64), data: a.person });
        }
        if (!allowed) this.log(`Person message from ${machine} (account ${from}) to account ${to} refused`);
        this.toAgent(agent.ws, { type: 'person_result', id: id.slice(0, 64), ok: targets.length > 0 });
    }

    connectClient(ws: WebSocket, ip: string, device: string, account = MAIN): string {
        const cid = randomUUID();
        this.clients.set(cid, { ws, device, account });
        this.log(`Browser ${cid.slice(0, 8)} (device ${device}${account === MAIN ? '' : `, account ${account}`}) signed in from ${ip} (${this.clients.size} connected)`);
        this.toClient(ws, this.agentsFrame(account));
        this.toAllAgents({ type: 'client_open', cid, account }, undefined, account);

        ws.on('message', (raw) => {
            let n: ClientMessage | RelayRequest;
            try {
                n = JSON.parse(raw.toString()) as ClientMessage | RelayRequest;
            } catch {
                return;
            }
            if (RELAY_REQUESTS.has(n.type)) {
                this.relayRequest(n as RelayRequest, (f) => this.toClient(ws, f), { device, account });
                return;
            }
            // `rechner`: web apps still cached from before the English protocol
            const { machine: m, rechner, ...frame } = n as ClientMessage & { rechner?: string };
            const machine = m ?? rechner;
            const name = machine ?? this.online().find((x) => this.serves(this.agents.get(x)!, account)) ?? this.online().find((x) => this.visibleTo(x, account)) ?? '';
            const target = this.agents.get(name);
            // A machine the account does not see is answered like one that is not there
            if (!target || !this.visibleTo(name, account)) {
                this.toClient(ws, machine
                    // `machine` names the missing machine, so the web app can render the code with it
                    ? { type: 'error', code: 'machine_not_connected', message: `${machine.toUpperCase()} is not connected.`, machine }
                    : { type: 'error', code: 'no_machine_connected', message: 'No machine is connected.' });
                return;
            }
            if (!this.serves(target, account)) {
                this.toClient(ws, { type: 'error', code: 'machine_outdated', message: `${name.toUpperCase()} runs an OpenFolk without accounts.`, machine: name });
                return;
            }
            this.toAgent(target.ws, { cid, frame: frame as ClientFrame | E2eFrame, account });
        });
        ws.on('close', () => {
            this.clients.delete(cid);
            this.toAllAgents({ type: 'client_close', cid, account }, undefined, account);
        });
        return cid;
    }
}

/** Outbound messages of backends from before the English protocol (still accepted during the transition). */
type LegacyAgentOutbound =
    | { weckplan: unknown }
    | { peer: Extract<AgentOutbound, { peer: unknown }>['peer']; an?: string };
