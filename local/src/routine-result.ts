// A routine's result sent back out: every finished run is posted as JSON to the routine's `resultUrl`, so n8n, a script
// or another service can use a bot as one step of its own flow (wish of the user, 2026-12-20). The backend posts it
// itself, from the bot's machine: the answer never crosses the relay (AGENTS.md, rule 1). A webhook call may name its
// own address in the query (`?callback=…`, e.g. n8n's resume URL of a waiting execution), but only one with the same
// origin as the routine's address: whoever knows the hook's token cannot send the answer anywhere else.

import { createHmac } from 'node:crypto';
import type { HookCall, Routine } from '../../shared/protocol.ts';

/** This much of the answer goes into the body. */
const TEXT_MAX = 100_000;
const TIMEOUT_MS = 15_000;

/** The address as the routine keeps it: http or https, nothing else; '' for none. Throws for anything else. */
export function resultAddress(value: string): string {
    const v = value.trim();
    if (!v) return '';
    let u: URL;
    try {
        u = new URL(v);
    } catch {
        throw new Error('invalid');
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('invalid');
    return u.toString();
}

/** Where this run's result goes: a call's `callback` of the routine's origin, else the routine's own address. */
export function resultTarget(r: Pick<Routine, 'resultUrl'>, calls: HookCall[] = []): string | undefined {
    if (!r.resultUrl) return undefined;
    let origin = '';
    try {
        origin = new URL(r.resultUrl).origin;
    } catch {
        return undefined;
    }
    for (const call of calls.toReversed()) {
        const callback = new URLSearchParams(call.query).get('callback');
        if (!callback) continue;
        try {
            if (new URL(callback).origin === origin) return callback;
        } catch {
            // not an address: the routine's own then
        }
    }
    return r.resultUrl;
}

export interface RunResult {
    start: string;
    end: string;
    status: 'ok' | 'error' | 'skipped';
    /** The bot's answer, or what the command printed. */
    text: string;
    error?: string;
}

/** The body: the routine, the run and, for a run webhook calls started, how many and their query strings. */
export function resultBody(r: Pick<Routine, 'id' | 'name'>, run: RunResult, calls?: { count: number; calls: HookCall[] }): string {
    return JSON.stringify({
        routine: { id: r.id, name: r.name },
        status: run.status,
        start: run.start,
        end: run.end,
        text: run.text.length > TEXT_MAX ? `${run.text.slice(0, TEXT_MAX)}\n[… cut]` : run.text,
        ...(run.error ? { error: run.error } : {}),
        ...(calls ? { calls: calls.count, queries: calls.calls.map((c) => c.query).filter(Boolean) } : {}),
    });
}

/**
 * Posts the body; signed like GitHub signs its calls (X-OpenFolk-Signature: sha256=<HMAC of the body>) with the key of
 * the routine's webhook, if it has one. Resolves with why it failed, or undefined.
 */
export async function postResult(url: string, body: string, secret?: string, fetcher: typeof fetch = fetch): Promise<string | undefined> {
    const headers: Record<string, string> = { 'content-type': 'application/json', 'user-agent': 'OpenFolk' };
    if (secret) headers['x-openfolk-signature'] = `sha256=${createHmac('sha256', secret).update(body, 'utf8').digest('hex')}`;
    try {
        const res = await fetcher(url, { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
        return res.ok ? undefined : `HTTP ${res.status}`;
    } catch (e) {
        const err = e as Error & { cause?: { code?: string } };
        return err.name === 'TimeoutError' ? `no answer within ${TIMEOUT_MS / 1000} s` : err.cause?.code ?? err.message;
    }
}
