// Webhooks of routines: `POST /hook/<token>` starts a routine from outside (GitHub, Forgejo, n8n, a script).
// The backends report every routine's hook as the token's hash, its machine and two switches (HookEntry); the relay
// keeps that list in RELAY_DATA, so a call can wake a machine after a relay restart too. A call goes to the bot's
// machine if it is awake; otherwise, for a routine with `wake`, the relay wakes it and holds the call in memory until
// its backend connects (bridge.ts). Without `payload` the relay reads no body and passes on only that the hook was
// called; with it, method, query, a few headers and the body: the relay sees them (AGENTS.md, rule 1).

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import type { HookCall, HookEntry } from '../../shared/protocol.ts';

export const HOOKS_FILE = 'hooks.json';

/** The token in the address: what the backends generate (hooks.ts there), base64url. */
export const HOOK_TOKEN = /^[A-Za-z0-9_-]{24,64}$/;

/** Per hook: a burst of events fits, a loop that would start the bot again and again does not. */
export const HOOK_WINDOWS = [{ ms: 60_000, max: 20 }, { ms: 3600_000, max: 300 }];
/** Per sending address, over all hooks: GitHub sends from few addresses for many people. */
export const HOOK_SENDER_WINDOWS = [{ ms: 60_000, max: 300 }];

/** Headers passed on with the content: what came, from where, and the signatures the backend checks. */
const PASSED_HEADERS = [
    'content-type', 'user-agent',
    'x-github-event', 'x-github-delivery', 'x-hub-signature-256',
    'x-gitea-event', 'x-gitea-delivery', 'x-gitea-signature',
    'x-forgejo-event', 'x-forgejo-delivery', 'x-forgejo-signature',
    'x-gitlab-event', 'x-gitlab-token',
    'x-openfolk-signature',
];

export function hookHash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

export class HookRegistry {
    /** Per account its routines' hooks. */
    private lists = new Map<string, HookEntry[]>();
    private file: string;
    private log: (text: string) => void;

    constructor(dataDir: string, log: (text: string) => void) {
        this.log = log;
        this.file = path.join(dataDir, HOOKS_FILE);
        try {
            const data = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Record<string, unknown>;
            for (const [account, list] of Object.entries(data)) this.lists.set(account, toHookEntries(list));
        } catch {
            // none yet
        }
    }

    /** New list of an account from one of its backends; replaces the previous one. */
    set(account: string, entries: unknown): void {
        const list = toHookEntries(entries);
        if (JSON.stringify(list) === JSON.stringify(this.lists.get(account) ?? [])) return;
        if (list.length) this.lists.set(account, list);
        else this.lists.delete(account);
        try {
            fs.mkdirSync(path.dirname(this.file), { recursive: true });
            fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.lists)));
        } catch (e) {
            this.log(`Webhooks not saved: ${(e as Error).message}`);
        }
        this.log(`Webhooks: ${list.length} for account ${account}`);
    }

    /** The hook behind a token, with its account; null for an unknown one. */
    find(token: string): { account: string; entry: HookEntry } | null {
        if (!HOOK_TOKEN.test(token)) return null;
        const hash = hookHash(token);
        for (const [account, list] of this.lists) {
            const entry = list.find((e) => e.hash === hash);
            if (entry) return { account, entry };
        }
        return null;
    }

    /** An account was deleted: its hooks go with it. */
    drop(account: string): void {
        if (this.lists.has(account)) this.set(account, []);
    }
}

/** Takes only well-formed entries: the list comes from the backends, but over the network. */
export function toHookEntries(data: unknown): HookEntry[] {
    if (!Array.isArray(data)) return [];
    const out: HookEntry[] = [];
    for (const raw of data) {
        if (!raw || typeof raw !== 'object') continue;
        const r = raw as Record<string, unknown>;
        if (typeof r.hash !== 'string' || !/^[0-9a-f]{64}$/.test(r.hash)) continue;
        if (typeof r.routineId !== 'string' || !/^[\w-]{1,40}$/.test(r.routineId)) continue;
        if (typeof r.machine !== 'string' || !/^[a-z0-9-]{0,32}$/.test(r.machine)) continue;
        out.push({ hash: r.hash, routineId: r.routineId, machine: r.machine, wake: r.wake === true, payload: r.payload === true });
    }
    return out.slice(0, 500);
}

/** The body of a call, at most `limit` bytes; null when it is larger. */
export function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer | null> {
    return new Promise((resolve) => {
        let size = 0;
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => {
            size += c.length;
            if (size > limit) {
                resolve(null);
                req.destroy();
            } else chunks.push(c);
        });
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', () => resolve(null));
    });
}

/** What the backend gets of a call with `payload`. */
export function hookCall(req: http.IncomingMessage, query: string, body: Buffer): HookCall {
    const headers: Record<string, string> = {};
    for (const name of PASSED_HEADERS) {
        const v = req.headers[name];
        if (typeof v === 'string') headers[name] = v.slice(0, 500);
    }
    return { method: req.method ?? 'POST', query: query.replace(/^\?/, '').slice(0, 2000), headers, body: body.toString('utf8') };
}
