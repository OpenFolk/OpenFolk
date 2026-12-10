// A routine's webhook on the backend's side. The address `<relay>/hook/<token>` and the signing key are made here and
// travel with the routine (routines.json, sync); the relay gets the token only as its hash (hookEntries). A call
// arrives as the relay frame 'hook'; the backend checks hash and signature, then HookQueue decides when the run
// starts: calls during a run, or within a minute of the last start, wait and start one run together.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Bot, HookCall, HookEntry, Routine, RoutineHook, RoutineHookInput } from '../../shared/protocol.ts';

/**
 * At least this long between two runs a webhook starts; calls in between start one run together. An object so the
 * tests can shorten it.
 */
export const hookTiming = { gapMs: 60_000 };
/** This many calls' contents one run gets at most (the newest). */
export const HOOK_CALLS_KEPT = 10;
/** This much of a call's body goes into the prompt. */
const BODY_IN_PROMPT = 20_000;

export function hookHash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

const newSecret = () => randomBytes(24).toString('base64url');

/**
 * The account's webhook for pushes (SharedSettings.gitHook) travels to the relay as a hook of its own under this id:
 * no routine, no content, for any awake machine, which pulls and tells the others (agent.ts gitHookCalled). Unsigned:
 * all it can do is a fast-forward, the same the machines do every 15 minutes.
 */
export const GIT_HOOK_ID = 'git-pull';
export const newHookToken = newSecret;

/** The relay's entry of the git webhook, none without a token. */
export function gitHookEntries(token: string | undefined): HookEntry[] {
    return token ? [{ hash: hookHash(token), routineId: GIT_HOOK_ID, machine: '', wake: false, payload: false }] : [];
}

/** The hook a routine gets from the editor's wish; a new address and key only for a new hook or with `renew`. */
export function makeHook(input: RoutineHookInput, old?: RoutineHook): RoutineHook {
    const keep = old && !input.renew ? old : undefined;
    const payload = input.payload === undefined ? !!old?.payload : input.payload;
    const signed = payload && (input.signed === undefined ? !!old?.signed : input.signed);
    return {
        token: keep?.token ?? newSecret(),
        secret: keep?.secret ?? newSecret(),
        ...(payload ? { payload: true } : {}),
        ...(signed ? { signed: true } : {}),
    };
}

/** The address of a hook at `base` (the relay's public address). */
export function hookUrl(base: string, token: string): string {
    return `${base.replace(/\/+$/, '')}/hook/${token}`;
}

/** What the relay needs of the active routines' hooks: hash, routine, machine, the two switches. */
export function hookEntries(routines: Routine[], bots: Pick<Bot, 'id' | 'machine'>[]): HookEntry[] {
    const out: HookEntry[] = [];
    for (const r of routines) {
        const bot = bots.find((b) => b.id === r.botId);
        if (!r.enabled || r.pending || !r.hook || !bot) continue;
        out.push({ hash: hookHash(r.hook.token), routineId: r.id, machine: bot.machine ?? '', wake: !!r.wake, payload: !!r.hook.payload });
    }
    return out;
}

const equal = (a: string, b: string) => {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * The call's signature against the hook's key: GitHub (X-Hub-Signature-256: sha256=<hex>), Forgejo and Gitea
 * (X-Forgejo-Signature / X-Gitea-Signature: <hex>), GitLab (X-Gitlab-Token: the key itself), others like GitHub
 * (X-OpenFolk-Signature). 'none' when the call carries none.
 */
export function checkSignature(hook: RoutineHook, call: HookCall | undefined): 'ok' | 'bad' | 'none' {
    const h = call?.headers ?? {};
    const hex = () => createHmac('sha256', hook.secret).update(call?.body ?? '', 'utf8').digest('hex');
    const prefixed = h['x-hub-signature-256'] ?? h['x-openfolk-signature'];
    if (prefixed !== undefined) return equal(prefixed.trim().toLowerCase(), `sha256=${hex()}`) ? 'ok' : 'bad';
    const plain = h['x-forgejo-signature'] ?? h['x-gitea-signature'];
    if (plain !== undefined) return equal(plain.trim().toLowerCase(), hex()) ? 'ok' : 'bad';
    if (h['x-gitlab-token'] !== undefined) return equal(h['x-gitlab-token'], hook.secret) ? 'ok' : 'bad';
    return 'none';
}

/** Why a call is refused (an i18n key of the backend), or null when it may start the routine. */
export function refusal(hook: RoutineHook, call: HookCall | undefined): 'routines.hookBadSignature' | 'routines.hookUnsigned' | null {
    const s = checkSignature(hook, call);
    if (s === 'bad') return 'routines.hookBadSignature';
    if (hook.signed && s !== 'ok') return 'routines.hookUnsigned';
    return null;
}

/** One call for the prompt: what came (method, event, query) and the body, JSON indented, in a fence it cannot close. */
export function callText(call: HookCall): string {
    const h = call.headers;
    const event = h['x-github-event'] ?? h['x-forgejo-event'] ?? h['x-gitea-event'] ?? h['x-gitlab-event'];
    const head = [call.method, event ? `event: ${event}` : '', call.query ? `query: ${call.query}` : '', h['content-type'] ? `content-type: ${h['content-type']}` : '']
        .filter(Boolean).join(' · ');
    let body = call.body;
    try {
        if (/json/i.test(h['content-type'] ?? '') || /^\s*[[{]/.test(body)) body = JSON.stringify(JSON.parse(body), null, 2);
    } catch {
        // not JSON after all: as it came
    }
    if (body.length > BODY_IN_PROMPT) body = `${body.slice(0, BODY_IN_PROMPT)}\n[… ${body.length - BODY_IN_PROMPT} more characters cut]`;
    const longest = Math.max(2, ...[...body.matchAll(/`+/g)].map((m) => m[0].length));
    const fence = '`'.repeat(longest + 1);
    return `${head}\n${fence}\n${body}\n${fence}`;
}

export interface HookRun {
    /** The calls with content, newest last (at most HOOK_CALLS_KEPT). */
    calls: HookCall[];
    /** All calls this run answers, with and without content. */
    count: number;
}

/**
 * When the runs of webhook calls start. A call starts the routine at once, unless it is running or started less
 * than HOOK_GAP_MS ago: then it waits, and every further call joins it, so a burst of events (a push with ten
 * commits, a retry) costs one run.
 */
export class HookQueue {
    private waiting = new Map<string, HookRun & { timer?: NodeJS.Timeout }>();
    private o: { running(id: string): boolean; lastStart(id: string): number; start(id: string, run: HookRun): void; gapMs?: number; now?: () => number };

    constructor(o: HookQueue['o']) {
        this.o = o;
    }

    private get gap(): number {
        return this.o.gapMs ?? hookTiming.gapMs;
    }

    private now(): number {
        return (this.o.now ?? Date.now)();
    }

    /** A call came; 'started' or 'waiting'. */
    add(id: string, call?: HookCall): 'started' | 'waiting' {
        const w = this.waiting.get(id);
        if (w) {
            w.count++;
            if (call) w.calls = [...w.calls, call].slice(-HOOK_CALLS_KEPT);
            return 'waiting';
        }
        const run: HookRun = { calls: call ? [call] : [], count: 1 };
        if (this.o.running(id)) {
            this.waiting.set(id, run);
            return 'waiting';
        }
        const wait = this.o.lastStart(id) + this.gap - this.now();
        if (wait > 0) {
            this.waiting.set(id, { ...run, timer: setTimeout(() => this.release(id), wait) });
            return 'waiting';
        }
        this.o.start(id, run);
        return 'started';
    }

    /** The routine's run ended: calls that waited for it start, keeping the gap to its start. */
    finished(id: string): void {
        const w = this.waiting.get(id);
        if (!w || w.timer) return;
        w.timer = setTimeout(() => this.release(id), Math.max(this.o.lastStart(id) + this.gap - this.now(), 0));
    }

    /** The routine was deleted or its hook removed: calls waiting for it are dropped. */
    drop(id: string): void {
        const w = this.waiting.get(id);
        if (w?.timer) clearTimeout(w.timer);
        this.waiting.delete(id);
    }

    private release(id: string): void {
        const w = this.waiting.get(id);
        if (!w) return;
        if (this.o.running(id)) {
            // a scheduled run came in between: wait for its end
            this.waiting.set(id, { calls: w.calls, count: w.count });
            return;
        }
        this.waiting.delete(id);
        this.o.start(id, { calls: w.calls, count: w.count });
    }
}
