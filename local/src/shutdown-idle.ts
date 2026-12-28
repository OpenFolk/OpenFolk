// Shutting the machine down as soon as no bot is working: request-shutdown.ts (e.g. from a routine in the evening)
// leaves a request, the backend waits for the bots and then plans the shutdown the way the settings say (shutdown.ts).

import fs from 'node:fs';
import os from 'node:os';
import { dataPath } from './store.ts';

const REQUEST = () => dataPath('shutdown.request');
const CHECK_MS = 5000;
/** Everything must be quiet this long, so a job a bot hands to the next one is not cut off. */
const QUIET_MS = 60_000;
/** After this long the request is dropped and the machine stays on: an evening's request must not hit the next morning. */
export const GIVE_UP_MS = 5 * 60 * 60_000;

interface Request {
    since: string;
    inSeconds: number;
}

export function requestShutdown(inSeconds: number): void {
    fs.writeFileSync(REQUEST(), JSON.stringify({ since: new Date().toISOString(), inSeconds } satisfies Request));
}

/** False if nothing was requested. */
export function dropShutdownRequest(): boolean {
    const there = fs.existsSync(REQUEST());
    fs.rmSync(REQUEST(), { force: true });
    return there;
}

export function shutdownRequested(): Request | null {
    try {
        return JSON.parse(fs.readFileSync(REQUEST(), 'utf8')) as Request;
    } catch {
        return null;
    }
}

/** Why a request no longer counts: too old, or the machine was off since (someone switched it on again). */
export function outdated(since: string, now = Date.now(), upMs = os.uptime() * 1000): string {
    const at = Date.parse(since);
    if (!(at > now - GIVE_UP_MS)) return `not possible within ${GIVE_UP_MS / 3_600_000} h`;
    return at < now - upMs ? 'the machine was started since' : '';
}

/** `working`: names of the bots at work; `plan`: plans the shutdown in that many seconds. */
export function watchShutdown(working: () => string[], plan: (inSeconds: number) => void, checkMs = CHECK_MS, quietMs = QUIET_MS): NodeJS.Timeout {
    let quietSince = 0;
    let reported = '';
    return setInterval(() => {
        const r = shutdownRequested();
        const names = r ? working().join(', ') : '';
        if (!r || names) quietSince = 0;
        if (!r) {
            reported = '';
            return;
        }
        const dropped = outdated(r.since);
        if (dropped) {
            console.log(`shutdown when idle: dropped, ${dropped}`);
            dropShutdownRequest();
            return;
        }
        if (names) {
            if (names !== reported) console.log(`shutdown when idle: waiting for ${names}`);
            reported = names;
            return;
        }
        quietSince ||= Date.now();
        if (Date.now() - quietSince < quietMs) return;
        dropShutdownRequest();
        plan(r.inSeconds);
    }, checkMs);
}
