// The connector for voice assistants outside OpenFolk (Claude, ChatGPT): `<relay>/mcp/<token>` is an MCP server that
// lives in the user's backend (local/src/remote-mcp.ts). The relay passes a call on to the machine of the lead of all
// bots and holds the request open until that backend answers. It sees call and answer in the clear, in memory only
// (AGENTS.md, rule 1; docs/internals/remote-mcp.md), and knows neither the tools nor who is signed in.
//
// What comes back is served under the relay's own name, and a machine can belong to someone else (owner.ts): so only
// JSON and plain text go out, and a redirect only into this relay's own app.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import type { McpAnswer, McpCall, McpEntry, McpPart } from '../../shared/protocol.ts';

export const ASSISTANTS_FILE = 'assistants.json';

/** An assistant asks several times per sentence spoken; all of them come from the few addresses of their makers. */
export const MCP_WINDOWS = [{ ms: 60_000, max: 120 }, { ms: 3600_000, max: 2000 }];
export const MCP_SENDER_WINDOWS = [{ ms: 60_000, max: 600 }];
/** Longer than the backend itself takes for an answer (ANSWER_WAIT_MS there). */
export const MCP_WAIT_MS = 45_000;

const ANSWER_MAX = 1024 * 1024;
const TOKEN = '([A-Za-z0-9_-]{24,64})';
const DESCRIPTIONS: Record<string, McpPart> = { 'oauth-protected-resource': 'resource', 'oauth-authorization-server': 'server', 'openid-configuration': 'server' };
const NAMES = Object.keys(DESCRIPTIONS).join('|');
/** The standard puts the description's name in front of the path (RFC 8414, 9728); some clients append it. */
const BEFORE = new RegExp(`^/\\.well-known/(${NAMES})/mcp/${TOKEN}/?$`);
const AFTER = new RegExp(`^/mcp/${TOKEN}/\\.well-known/(${NAMES})/?$`);
const PART = new RegExp(`^/mcp/${TOKEN}(?:/(authorize|token|register))?/?$`);

/** Which connector and which part of it a path means; null for any other path. */
export function mcpPath(pathname: string): { token: string; part: McpPart } | null {
    let m = PART.exec(pathname);
    if (m) return { token: m[1], part: (m[2] as McpPart | undefined) ?? 'mcp' };
    m = BEFORE.exec(pathname);
    if (m) return { token: m[2], part: DESCRIPTIONS[m[1]] };
    m = AFTER.exec(pathname);
    return m ? { token: m[1], part: DESCRIPTIONS[m[2]] } : null;
}

const PASSED = ['authorization', 'content-type', 'accept', 'mcp-protocol-version'];

export function mcpCall(req: http.IncomingMessage, part: McpPart, query: string, body: Buffer): McpCall {
    const headers: Record<string, string> = {};
    for (const name of PASSED) {
        const v = req.headers[name];
        if (typeof v === 'string') headers[name] = v.slice(0, 2000);
    }
    return { part, method: req.method ?? 'GET', query: query.replace(/^\?/, '').slice(0, 8000), headers, body: body.toString('utf8') };
}

/** The backend's answer with nothing in it but what may go out under the relay's name; null if it is none. */
export function cleanAnswer(data: unknown): McpAnswer | null {
    const a = data as Partial<McpAnswer> | null;
    if (!a || typeof a !== 'object' || !Number.isInteger(a.status) || a.status! < 200 || a.status! > 599 || typeof a.body !== 'string' || a.body.length > ANSWER_MAX) return null;
    const given = (a.headers && typeof a.headers === 'object' ? a.headers : {}) as Record<string, unknown>;
    const value = (name: string) => (typeof given[name] === 'string' && /^[\x20-\x7e]{1,2000}$/.test(given[name] as string) ? given[name] as string : '');
    const headers: Record<string, string> = { 'content-type': value('content-type').startsWith('text/plain') ? 'text/plain; charset=utf-8' : 'application/json' };
    if (value('www-authenticate')) headers['www-authenticate'] = value('www-authenticate');
    if (value('allow')) headers.allow = value('allow');
    if (/^\/\?assistant=[A-Za-z0-9_&=-]+$/.test(value('location'))) headers.location = value('location');
    return { status: a.status!, headers, body: a.body };
}

/** For a machine being woken: the answer to a tool call that says so, as the assistant can only repeat what a tool says. Null for any other call. */
export function asleepAnswer(call: McpCall): string | null {
    if (call.part !== 'mcp' || call.method !== 'POST') return null;
    try {
        const n = JSON.parse(call.body) as { id?: unknown; method?: unknown };
        if (n.method !== 'tools/call' || (typeof n.id !== 'number' && typeof n.id !== 'string')) return null;
        const text = "The computer the bots run on was asleep and is waking up now. Nothing was passed on. Ask again in about a minute.";
        return JSON.stringify({ jsonrpc: '2.0', id: n.id, result: { content: [{ type: 'text', text }], isError: true } });
    } catch {
        return null;
    }
}

/** The connectors of the accounts, kept so that a call can wake a machine after a restart of the relay too. */
export class AssistantRegistry {
    private entries = new Map<string, McpEntry>();
    private file: string;
    private log: (text: string) => void;

    constructor(dataDir: string, log: (text: string) => void) {
        this.log = log;
        this.file = path.join(dataDir, ASSISTANTS_FILE);
        try {
            for (const [account, raw] of Object.entries(JSON.parse(fs.readFileSync(this.file, 'utf8')) as Record<string, unknown>)) {
                const entry = toEntry(raw);
                if (entry) this.entries.set(account, entry);
            }
        } catch {
            // none yet
        }
    }

    /** What a backend reports for its account; anything but an entry switches the connector off. */
    set(account: string, data: unknown): void {
        const entry = toEntry(data);
        if (JSON.stringify(entry) === JSON.stringify(this.entries.get(account) ?? null)) return;
        if (entry) this.entries.set(account, entry);
        else this.entries.delete(account);
        try {
            fs.mkdirSync(path.dirname(this.file), { recursive: true });
            fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.entries)));
        } catch (e) {
            this.log(`Voice assistants not saved: ${(e as Error).message}`);
        }
        this.log(`Voice assistants: ${entry ? 'on' : 'off'} for account ${account}`);
    }

    find(token: string): { account: string; entry: McpEntry } | null {
        const hash = createHash('sha256').update(token).digest('hex');
        for (const [account, entry] of this.entries) if (entry.hash === hash) return { account, entry };
        return null;
    }
}

function toEntry(data: unknown): McpEntry | null {
    const e = data as Partial<McpEntry> | null;
    if (!e || typeof e !== 'object' || typeof e.hash !== 'string' || !/^[0-9a-f]{64}$/.test(e.hash)) return null;
    if (typeof e.machine !== 'string' || !/^[a-z0-9-]{0,32}$/.test(e.machine)) return null;
    return { hash: e.hash, machine: e.machine };
}
