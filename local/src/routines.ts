// Routines: per bot a job on a schedule. The scheduler checks every 20 seconds whether a routine is
// due; missed runs (machine off) are not caught up. The last runs are kept in the routine itself (routines.json):
// they travel with it to the other machines in the sync, and since only the responsible machine runs a routine,
// the newest state (updatedAt) carries them.

import { randomUUID } from 'node:crypto';
import { nextRun, parseCron, runs } from './cron.ts';
import { t } from './i18n.ts';
import { findBot, validModel } from './bots.ts';
import { readJson, setTombstone, writeJson } from './store.ts';
import { makeHook } from './hooks.ts';
import { resultAddress } from './routine-result.ts';
import { engineOf, type Bot, type Routine, type RoutineInput, type RoutineRun, type TurnUsage, type WakeEntry } from '../../shared/protocol.ts';

export function loadRoutines(): Routine[] {
    return readJson<Partial<Routine>[]>('routines.json', []).map((r) => ({ updatedAt: r.lastRun ?? '', ...r }) as Routine);
}

/** Called after every save: the mirror into the folders' routines.md (routines-file.ts) hangs here. */
let afterSave: ((list: Routine[]) => void) | null = null;
let inAfterSave = false;

export function onRoutinesSaved(fn: ((list: Routine[]) => void) | null): void {
    afterSave = fn;
}

export function saveRoutines(list: Routine[]): void {
    writeJson('routines.json', list);
    if (!afterSave || inAfterSave) return;
    inAfterSave = true;
    try {
        afterSave(list);
    } catch (e) {
        console.error(`routines.md: ${(e as Error).message}`);
    } finally {
        inAfterSave = false;
    }
}

/** Whether the routine may run: not while it waits for the user's approval of a change from its routines.md. */
export const mayRun = (r: Pick<Routine, 'enabled' | 'pending'>): boolean => r.enabled && !r.pending;

/** The user approved a routine that came from the folder's routines.md (new, or with a new check). */
export function approveRoutine(id: string): boolean {
    const list = loadRoutines();
    const r = list.find((x) => x.id === id);
    if (!r?.pending) return false;
    delete r.pending;
    r.updatedAt = new Date().toISOString();
    saveRoutines(list);
    return true;
}

/**
 * Saves a routine. `model`: '' = the bot's again, missing = unchanged (the active switch and apps before it send none);
 * `hook` the same, null removes it. Without a schedule (`cron` empty) only with a hook.
 */
export function saveRoutine(input: RoutineInput): Routine {
    const list = loadRoutines();
    const existing = input.id ? list.find((r) => r.id === input.id) : undefined;
    const hook = input.hook === undefined ? existing?.hook : input.hook === null ? undefined : makeHook(input.hook, existing?.hook);
    const trigger = input.trigger === undefined ? existing?.trigger : input.trigger === null ? undefined : { event: input.trigger.event, engine: input.trigger.engine };
    if (input.cron.trim()) parseCron(input.cron); // throws for an invalid expression
    else if (!hook && !trigger) throw new Error(t('routines.scheduleOrHook'));
    const model = input.model === undefined ? existing?.model : routineModel(input.botId, input.model);
    const check = input.check === undefined ? existing?.check : input.check.trim() || undefined;
    const notifySkipped = input.notifySkipped ?? existing?.notifySkipped;
    const commandOnly = (input.commandOnly ?? existing?.commandOnly) && !!check;
    if ((input.commandOnly ?? existing?.commandOnly) && !check) throw new Error(t('routines.commandMissing'));
    // a routine that only runs its command needs no instruction: without one, a failed command only fails the run
    if (!input.prompt.trim() && !commandOnly) throw new Error(t('routines.promptMissing'));
    let resultUrl = existing?.resultUrl;
    if (input.resultUrl !== undefined) {
        try {
            resultUrl = resultAddress(input.resultUrl) || undefined;
        } catch {
            throw new Error(t('routines.resultUrlInvalid'));
        }
    }
    const routine: Routine = {
        id: existing?.id ?? randomUUID().slice(0, 8),
        botId: input.botId,
        name: input.name.trim() || 'Routine',
        cron: input.cron.trim(),
        prompt: input.prompt.trim(),
        enabled: input.enabled,
        wake: input.wake || undefined,
        ...(hook ? { hook } : {}),
        ...(trigger ? { trigger } : {}),
        model,
        ...(check ? { check } : {}),
        ...(notifySkipped ? { notifySkipped: true } : {}),
        ...(commandOnly ? { commandOnly: true } : {}),
        ...(resultUrl ? { resultUrl } : {}),
        modelHintOff: existing?.modelHintOff,
        // a save from the app or the bot does not approve what came from the file: only routine_approve does
        ...(existing?.pending ? { pending: existing.pending } : {}),
        lastRun: existing?.lastRun,
        lastStatus: existing?.lastStatus,
        runs: existing?.runs,
        updatedAt: new Date().toISOString(),
    };
    if (existing) list[list.indexOf(existing)] = routine;
    else list.push(routine);
    saveRoutines(list);
    return routine;
}

/** A routine's own model, checked: of the bot's engine, since another engine would need a session of its own. */
function routineModel(botId: string, value: string): string | undefined {
    const m = value.trim();
    if (!m) return undefined;
    if (!validModel(m)) throw new Error(t('bots.invalidModel', { model: m }));
    const bot = findBot(botId);
    if (bot && engineOf(m) !== engineOf(bot.model)) throw new Error(t('routines.otherEngine'));
    return m;
}

/** The model a run of the routine takes: its own, unless the bot has changed engines since. */
export function runModel(r: Pick<Routine, 'model'>, bot: Pick<Bot, 'model'>): string | undefined {
    return r.model && engineOf(r.model) === engineOf(bot.model) ? r.model : undefined;
}

/** The list for the web app: with the next due time of every active routine. */
export function routinesWithNextRun(now = new Date()): Routine[] {
    return loadRoutines().map((r) => {
        if (!r.enabled || !r.cron.trim()) return r;
        try {
            const next = nextRun(r.cron, now);
            return next ? { ...r, nextRun: next.toISOString() } : r;
        } catch {
            return r;
        }
    });
}

export function deleteRoutine(id: string): void {
    saveRoutines(loadRoutines().filter((r) => r.id !== id));
    setTombstone(`routine:${id}`);
}

export function deleteBotRoutines(botId: string): void {
    const list = loadRoutines();
    for (const r of list.filter((x) => x.botId === botId)) setTombstone(`routine:${r.id}`);
    saveRoutines(list.filter((r) => r.botId !== botId));
}

/**
 * Copies of a bot's routines for another bot, paused: a copy that runs at once would do the same job twice. A webhook
 * gets an address of its own.
 */
export function copyRoutines(fromBot: string, toBot: string): Routine[] {
    const copies = loadRoutines().filter((r) => r.botId === fromBot)
        .map((r) => ({ from: r, copy: saveRoutine({
            id: '', botId: toBot, name: r.name, cron: r.cron, prompt: r.prompt, enabled: false, wake: r.wake, model: r.model ?? '',
            ...(r.check ? { check: r.check } : {}),
            ...(r.notifySkipped ? { notifySkipped: true } : {}),
            ...(r.commandOnly ? { commandOnly: true } : {}),
            ...(r.resultUrl ? { resultUrl: r.resultUrl } : {}),
            ...(r.hook ? { hook: { payload: !!r.hook.payload, signed: !!r.hook.signed } } : {}),
            ...(r.trigger ? { trigger: r.trigger } : {}),
        }) }));
    // a copy of a routine still waiting for approval waits as well
    const waiting = copies.filter((c) => c.from.pending);
    if (waiting.length) {
        const list = loadRoutines();
        for (const c of waiting) {
            const r = list.find((x) => x.id === c.copy.id);
            if (r) c.copy = Object.assign(r, { pending: c.from.pending });
        }
        saveRoutines(list);
    }
    return copies.map((c) => c.copy);
}

/** "Do not suggest again" a smaller model for this routine while it runs on `model`. */
export function routineHintOff(id: string, model: string): void {
    changeRoutine(id, (r) => { r.modelHintOff = model; });
}

/** This many runs per routine are kept. */
export const RUNS_KEPT = 20;

function changeRoutine(id: string, change: (r: Routine) => void): void {
    const list = loadRoutines();
    const r = list.find((x) => x.id === id);
    if (!r) return;
    change(r);
    r.updatedAt = new Date().toISOString();
    saveRoutines(list);
}

/**
 * A run begins; `start` names it until it ends. `entryId`: the routine's message in the chat, `model` the one it runs on,
 * `via` 'hook' for a run its webhook started.
 */
export function runStarted(id: string, start: string, entryId?: string, model?: string, via?: 'hook'): void {
    changeRoutine(id, (r) => {
        r.lastStatus = 'running';
        r.lastRun = start;
        const run: RoutineRun = { start, status: 'running', entryId, ...(model ? { model } : {}), ...(via ? { via } : {}) };
        r.runs = [run, ...(r.runs ?? [])].slice(0, RUNS_KEPT);
    });
}

/** A run ended; with the answer's entry, if there was one, to jump to, and what it cost as far as reported. */
export function runFinished(id: string, start: string, result: { error?: string; entryId?: string; usage?: TurnUsage; costUsd?: number; subscription?: boolean; quotaPct?: number; plan?: 'claude' | 'codex'; tools?: unknown[] }, end = new Date()): void {
    changeRoutine(id, (r) => {
        const status = result.error ? 'error' : 'ok';
        r.lastStatus = status;
        const run = r.runs?.find((x) => x.start === start);
        if (!run) return;
        run.end = end.toISOString();
        run.status = status;
        if (result.error) run.error = result.error.slice(0, 500);
        if (result.entryId) run.entryId = result.entryId;
        const usage: TurnUsage = { ...result.usage, ...(result.costUsd ? { costUsd: result.costUsd } : {}) };
        if (Object.keys(usage).length) run.usage = usage;
        if (result.subscription) run.subscription = true;
        if (result.plan) run.plan = result.plan;
        if (result.quotaPct !== undefined) run.quotaPct = result.quotaPct;
        if (result.tools) run.tools = result.tools.length;
    });
}

/**
 * A run its check ended before any model ran: 'skipped' (nothing to do, with what the check said), 'error' (the check
 * failed) or, for a routine that only runs its command, 'ok' (it succeeded). Recorded as a finished run, so the page
 * shows that it was checked.
 */
export function runChecked(id: string, start: string, status: 'skipped' | 'error' | 'ok', text: string, via?: 'hook', end = new Date()): void {
    changeRoutine(id, (r) => {
        r.lastStatus = status;
        r.lastRun = start;
        const run: RoutineRun = { start, end: end.toISOString(), status, ...(via ? { via } : {}) };
        if (status === 'error') run.error = text.slice(0, 500);
        else if (text) run.note = text.slice(0, 300);
        r.runs = [run, ...(r.runs ?? [])].slice(0, RUNS_KEPT);
    });
}

/** Posting a run's result to the routine's address failed: kept on the run, so the page shows why. */
export function runResultFailed(id: string, start: string, error: string): void {
    changeRoutine(id, (r) => {
        const run = r.runs?.find((x) => x.start === start);
        if (run) run.resultError = error.slice(0, 300);
    });
}

/** This far ahead the backends report the runs of routines with `wake` to the relay. */
const WAKE_SCHEDULE_DAYS = 14;

/** Runs of active routines with `wake` in the coming days, as fixed times for the relay. */
export function wakeSchedule(bots: Pick<Bot, 'id' | 'machine'>[], now = new Date()): WakeEntry[] {
    const until = new Date(now.getTime() + WAKE_SCHEDULE_DAYS * 24 * 3600_000);
    const schedule: WakeEntry[] = [];
    for (const r of loadRoutines()) {
        const bot = bots.find((b) => b.id === r.botId);
        if (!mayRun(r) || !r.wake || !bot || !r.cron.trim()) continue;
        try {
            for (const d of runs(r.cron, now, until, 60)) {
                schedule.push({ routineId: r.id, at: d.toISOString(), machine: bot.machine, machineOnly: !!bot.machine });
            }
        } catch {
            // invalid expression: already caught when saving
        }
    }
    return schedule.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 500);
}

/** A webhook call that did not start the routine (bad signature): kept as a failed run, so the user sees why. */
export function runRefused(id: string, error: string, at = new Date()): void {
    changeRoutine(id, (r) => {
        const run: RoutineRun = { start: at.toISOString(), end: at.toISOString(), status: 'error', error: error.slice(0, 500), via: 'hook' };
        r.runs = [run, ...(r.runs ?? [])].slice(0, RUNS_KEPT);
    });
}

/**
 * Starts the scheduler; `run` is called for every due routine. `tick` runs every 20 seconds before that (the look at
 * the folders' routines.md), its errors do not stop the scheduler.
 */
export function startScheduler(run: (r: Routine) => void, tick?: () => void): NodeJS.Timeout {
    let lastMinute = '';
    const check = () => {
        try {
            tick?.();
        } catch (e) {
            console.error(`routines: ${(e as Error).message}`);
        }
        const now = new Date();
        const minute = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()} ${now.getHours()}:${now.getMinutes()}`;
        if (minute === lastMinute) return;
        lastMinute = minute;
        for (const r of loadRoutines()) {
            if (!mayRun(r) || !r.cron.trim()) continue;
            try {
                if (parseCron(r.cron).matches(now)) run(r);
            } catch {
                // invalid expression: already caught when saving, silently ignored here
            }
        }
    };
    return setInterval(check, 20_000);
}
