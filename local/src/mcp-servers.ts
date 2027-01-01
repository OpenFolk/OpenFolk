// The MCP servers of the account's Claude Code on this machine, managed from the app (#122): listing them with their
// state, adding a remote one by its address, signing in, signing out, removing. They live in Claude Code's own user
// config (scope "user"), so a terminal of the same sign-in has them too; nothing of a server is kept by OpenFolk.
// The servers of a bot's folder (.mcp.json, and the user config for that folder) are only signed in to and out of, on the
// bot's page. A session of the Agent SDK loads them without the approval `claude` in a terminal asks for ("Pending
// approval" of `claude mcp get`), so there is nothing to allow first (checked with 2.1.358, 2026-12-30).
//
// Adding and removing go through Claude Code's command line. Signing in does not: `claude mcp login` wants a terminal.
// The Agent SDK's query can do it, by three methods its types do not name (mcpAuthenticate, mcpSubmitOAuthCallbackUrl,
// mcpClearAuth; checked with 2.1.358, 2026-12-27), so an SDK without them is answered with words instead of a crash.
// The page of the service ends at an address on this machine (http://localhost:…/callback): on the machine itself that
// finishes the sign-in, on a phone the page does not load and the user pastes its address into the app.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { claudeEnv, claudeSettings } from './engine-home.ts';
import { bundledClaude, claudeBinary } from './handover.ts';
import { t } from './i18n.ts';
import { accountPath, bindAccount } from './store.ts';
import type { ClientFrame, McpServerRow, McpServersState } from '../../shared/protocol.ts';

export type McpServersFrame = Extract<ClientFrame, { type: 'mcp_servers' }>;

/** Starting Claude Code and asking its servers; one still "pending" after this is shown so. */
const SETTLE_MS = 12_000;
const CLI_TIMEOUT_MS = 30_000;
/** How long an opened sign-in waits for the user. */
const SIGN_IN_MS = 10 * 60_000;
const POLL_MS = 1500;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/** Names of OpenFolk's own servers in a session (session.ts): one of the user's would take their place. */
const RESERVED = new Set(['openfolk', 'playwright', 'user-chrome']);

type Query = ReturnType<typeof query> & {
    mcpAuthenticate?: (name: string) => Promise<{ authUrl?: string; requiresUserAction?: boolean } | undefined>;
    mcpSubmitOAuthCallbackUrl?: (name: string, url: string) => Promise<unknown>;
    mcpClearAuth?: (name: string) => Promise<unknown>;
};

const loopback = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
const wait = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });

/** An address the app may open or Claude Code may call: https, or this machine itself. */
function webAddress(text: string): URL | null {
    try {
        const u = new URL(text.trim());
        return u.protocol === 'https:' || (u.protocol === 'http:' && loopback(u.hostname)) ? u : null;
    } catch {
        return null;
    }
}

/** The name and address of a new server, or a refusal in words. */
export function checkServer(name: string, url: string): { name: string; url: string } {
    const n = name.trim();
    if (!NAME.test(n) || RESERVED.has(n.toLowerCase())) throw new Error(t('mcpServers.badName'));
    const u = webAddress(url);
    if (!u || u.username || u.password) throw new Error(t('mcpServers.badUrl'));
    return { name: n, url: u.href };
}

/** The address without its query: some services put a key there. */
function shownUrl(url: unknown): string | undefined {
    try {
        const u = new URL(String(url));
        return u.origin + (u.pathname === '/' ? '' : u.pathname);
    } catch {
        return undefined;
    }
}

/** Where Claude Code runs for this: the account's data folder, no project; a fresh account has none yet. */
function home(): string {
    const dir = accountPath();
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

/** The servers of a bot's folder; `env`: what its sessions have besides (the vault), for ${NAME} in the .mcp.json. */
export interface ServerFolder { folder: string; env: () => Record<string, string> }

/** A Claude Code of the account that only answers questions about its servers: no message, no tokens. */
function openQuery(of?: ServerFolder): Query {
    if (!bundledClaude()) throw new Error(t('mcpServers.noClaude'));
    // eslint-disable-next-line require-yield
    async function* noMessage(): AsyncGenerator<SDKUserMessage> {
        await new Promise<never>(() => undefined);
    }
    const q = query({
        prompt: noMessage(),
        options: of
            // the project's hooks are for work in it, not for a look at its servers
            ? { cwd: of.folder, settingSources: ['user', 'project', 'local'], env: { ...claudeEnv(), ...of.env() }, settings: { ...claudeSettings(), disableAllHooks: true } }
            : { cwd: home(), settingSources: ['user'], env: claudeEnv(), settings: claudeSettings() },
    }) as Query;
    // Read along, or the answers do not come; closing ends it
    void (async () => { try { for await (const m of q) void m; } catch { /* closed */ } })();
    return q;
}

/** The user's own servers, or those of the folder, with their state, waiting for the ones that are still connecting. */
async function rowsOf(q: Query, scopes: readonly string[], settle = SETTLE_MS): Promise<McpServerRow[]> {
    const until = Date.now() + settle;
    for (;;) {
        const all = (await q.mcpServerStatus()).filter((s) => scopes.includes(s.scope ?? ''));
        if (Date.now() >= until || all.every((s) => s.status !== 'pending')) {
            return all.map((s) => {
                const url = shownUrl((s.config as { url?: unknown } | undefined)?.url);
                return { name: s.name, status: s.status, ...(url ? { url } : {}), ...(s.status === 'failed' && s.error ? { error: s.error.slice(0, 300) } : {}), ...(s.status === 'connected' ? { tools: s.tools?.length ?? 0 } : {}) };
            });
        }
        await wait(250);
    }
}

/** `claude mcp …`; its own words when it fails. */
function cli(args: string[]): Promise<void> {
    return new Promise((ok, fail) => {
        execFile(claudeBinary(), ['mcp', ...args], { cwd: home(), env: claudeEnv() as NodeJS.ProcessEnv, timeout: CLI_TIMEOUT_MS, windowsHide: true }, (e, stdout, stderr) => {
            if (e) fail(new Error((String(stderr) || String(stdout) || e.message).trim().split('\n')[0].slice(0, 300)));
            else ok();
        });
    });
}

interface SignIn { name: string; url: string; q: Query; end: NodeJS.Timeout; poll?: NodeJS.Timeout }

/**
 * One per account (BotManager). Every change answers through `send` with the whole state; `changed` is called when the
 * sessions have to start anew to get another set of servers.
 */
export class McpServers {
    private servers: McpServerRow[] | null = null;
    private signIn: SignIn | null = null;
    private busy = false;
    private readonly send: (state: McpServersState) => void;
    private readonly changed: () => void;
    private readonly of: ServerFolder | undefined;
    private readonly scopes: readonly string[];

    /** `of`: the servers of this folder instead of the account's own. */
    constructor(send: (state: McpServersState) => void, changed: () => void, of?: ServerFolder) {
        this.send = send;
        this.changed = changed;
        this.of = of;
        this.scopes = of ? ['project', 'local'] : ['user'];
    }

    private state(error?: string): McpServersState {
        return {
            servers: this.servers ?? [], ...(this.busy ? { busy: true } : {}), ...(error ? { error } : {}),
            ...(this.signIn ? { signIn: { name: this.signIn.name, url: this.signIn.url } } : {}),
        };
    }

    /** One change at a time: `work` runs, then the servers are asked anew. */
    private async run(work: () => Promise<void>): Promise<void> {
        if (this.busy) { this.send(this.state()); return; }
        this.busy = true;
        this.send(this.state());
        let error = '';
        try {
            await work();
        } catch (e) {
            error = (e as Error).message;
        }
        // while a sign-in is open its own process knows the state
        const q = this.signIn?.q;
        try {
            const asked = q ?? openQuery(this.of);
            try {
                this.servers = await rowsOf(asked, this.scopes);
            } finally {
                if (!q) asked.close();
            }
        } catch (e) {
            error ||= (e as Error).message;
        }
        this.busy = false;
        this.send(this.state(error || undefined));
    }

    list(): Promise<void> {
        return this.run(async () => undefined);
    }

    add(name: string, url: string): Promise<void> {
        return this.run(async () => {
            this.ownOnly();
            const s = checkServer(name, url);
            await cli(['add', '--scope', 'user', '--transport', 'http', s.name, s.url]);
            console.log(`mcp: server ${s.name} added`);
            this.changed();
        });
    }

    remove(name: string): Promise<void> {
        return this.run(async () => {
            this.ownOnly();
            this.known(name);
            if (this.signIn?.name === name) this.endSignIn();
            // its sign-in goes with it; a server without one, or an SDK without the method, is no reason to keep it
            await this.clearAuth(name).catch(() => undefined);
            await cli(['remove', '--scope', 'user', name]);
            console.log(`mcp: server ${name} removed`);
            this.changed();
        });
    }

    signOut(name: string): Promise<void> {
        return this.run(async () => {
            this.known(name);
            await this.clearAuth(name);
            console.log(`mcp: signed out of ${name}`);
            this.changed();
        });
    }

    /** Opens the sign-in of a server: the app shows the address of its page and waits for the end. */
    startSignIn(name: string): Promise<void> {
        return this.run(async () => {
            this.known(name);
            this.endSignIn();
            const q = openQuery(this.of);
            try {
                this.among(await rowsOf(q, this.scopes), name);
                if (!q.mcpAuthenticate) throw new Error(t('mcpServers.noSignIn'));
                const r = await q.mcpAuthenticate(name);
                // no page to visit: the sign-in it had was still good
                if (!r?.authUrl) {
                    q.close();
                    this.changed();
                    return;
                }
                const url = webAddress(r.authUrl);
                if (!url) throw new Error(t('mcpServers.badAuthUrl'));
                const end = setTimeout(bindAccount(() => { this.endSignIn(); this.send(this.state(t('mcpServers.signInExpired', { name }))); }), SIGN_IN_MS);
                end.unref();
                this.signIn = { name, url: url.href, q, end };
                this.watch(this.signIn);
            } catch (e) {
                q.close();
                throw e;
            }
        });
    }

    /** The address the service's page ended at, pasted by the user. It holds a one-time code: never logged. */
    async callback(text: string): Promise<void> {
        const s = this.signIn;
        if (!s) { this.send(this.state()); return; }
        try {
            const u = webAddress(text);
            if (!u || !(u.searchParams.has('code') || u.searchParams.has('error'))) throw new Error(t('mcpServers.badCallback'));
            if (!s.q.mcpSubmitOAuthCallbackUrl) throw new Error(t('mcpServers.noSignIn'));
            await s.q.mcpSubmitOAuthCallbackUrl(s.name, u.href);
            await s.q.reconnectMcpServer(s.name).catch(() => undefined);
            await this.look(s);
        } catch (e) {
            this.send(this.state((e as Error).message));
        }
    }

    cancel(): void {
        this.endSignIn();
        this.send(this.state());
    }

    close(): void {
        this.endSignIn();
    }

    /** A name for the command line; one of a folder's file is only looked up (among). */
    private known(name: string): void {
        if (!this.of && !NAME.test(name)) throw new Error(t('mcpServers.badName'));
    }

    /** Whoever signs in on a bot's page means a server of its folder, not one of the same Claude Code from elsewhere. */
    private among(rows: McpServerRow[], name: string): void {
        if (this.of && !rows.some((x) => x.name === name)) throw new Error(t('mcpServers.notInFolder', { name }));
    }

    /** The files of a folder are the project's: nothing is added to them or taken out here. */
    private ownOnly(): void {
        if (this.of) throw new Error(t('mcpServers.folderFile'));
    }

    private async clearAuth(name: string): Promise<void> {
        const q = openQuery(this.of);
        try {
            this.among(await rowsOf(q, this.scopes), name);
            if (!q.mcpClearAuth) throw new Error(t('mcpServers.noSignIn'));
            await q.mcpClearAuth(name);
        } finally {
            q.close();
        }
    }

    /** Whether the open sign-in is through: then it ends, and the sessions get the server. */
    private async look(s: SignIn): Promise<void> {
        const rows = await rowsOf(s.q, this.scopes, 0);
        if (this.signIn !== s || rows.find((x) => x.name === s.name)?.status !== 'connected') return;
        this.servers = rows;
        this.endSignIn();
        console.log(`mcp: signed in to ${s.name}`);
        this.changed();
        this.send(this.state());
    }

    /** The page may end on this machine itself: then nobody pastes anything, only the state changes. */
    private watch(s: SignIn): void {
        s.poll = setTimeout(bindAccount(() => {
            this.look(s).catch(() => undefined).finally(() => { if (this.signIn === s) this.watch(s); });
        }), POLL_MS);
        s.poll.unref();
    }

    private endSignIn(): void {
        const s = this.signIn;
        if (!s) return;
        this.signIn = null;
        clearTimeout(s.end);
        clearTimeout(s.poll);
        s.q.close();
    }
}
