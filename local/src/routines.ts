// Routines: per bot a job on a schedule. The scheduler checks every 20 seconds whether a routine is
// due; runs missed while it did not run (machine off) are recorded and, where the routine asks for it, made up for once
// (missedRun). The last runs are kept in the routine itself (routines.json):
// they travel with it to the other machines in the sync, and since only the responsible machine runs a routine,
// the newest state (updatedAt) carries them.

import { randomUUID } from 'node:crypto';
import { countActivity } from './activity.ts';
import { nextRun, parseCron, runs } from './cron.ts';
import { t } from './i18n.ts';
import { findBot, takesRoutine, validModel } from './bots.ts';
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

/** The user declined a waiting routine: it stays, does not run and asks no more until it changes. `version`: what they saw. */
export function declineRoutine(id: string, version: string): void {
    const list = loadRoutines();
    const r = list.find((x) => x.id === id);
    if (!r?.pending) return;
    r.declined = version;
    r.updatedAt = new Date().toISOString();
    saveRoutines(list);
}

/** The user approved a routine that came from the folder's routines.md (new, or with a new check). */
export function approveRoutine(id: string): boolean {
    const list = loadRoutines();
    const r = list.find((x) => x.id === id);
    if (!r?.pending) return false;
    delete r.pending;
    delete r.declined;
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
    const checkVault = !check ? undefined : input.checkVault === undefined ? existing?.checkVault : input.checkVault === null ? undefined : [...new Set(input.checkVault)];
    const notifySkipped = input.notifySkipped ?? existing?.notifySkipped;
    const catchUp = input.catchUp ?? existing?.catchUp;
    const retry = input.retry ?? existing?.retry;
    const ownChat = input.ownChat ?? existing?.ownChat;
    let chat = ownChat ? input.chat ?? existing?.chat : undefined;
    if (chat && (chat !== existing?.chat || input.botId !== existing?.botId)) {
        const bot = findBot(input.botId);
        if (!bot || !takesRoutine(bot, chat)) {
            // the routine went to another bot: the old one's chat is not its own
            if (chat !== existing?.chat) throw new Error(t('routines.chatInvalid'));
            chat = undefined;
        }
    }
    const keepModel = input.keepModel ?? existing?.keepModel;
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
        ...(checkVault ? { checkVault } : {}),
        ...(notifySkipped ? { notifySkipped: true } : {}),
        ...(commandOnly ? { commandOnly: true } : {}),
        ...(catchUp ? { catchUp: true } : {}),
        ...(retry ? { retry: true } : {}),
        ...(ownChat ? { ownChat: true } : {}),
        ...(chat ? { chat } : {}),
        ...(keepModel ? { keepModel: true } : {}),
        ...(resultUrl ? { resultUrl } : {}),
        modelHintOff: existing?.modelHintOff,
        // a save from the app or the bot does not approve what came from the file: only routine_approve does
        ...(existing?.pending ? { pending: existing.pending, ...(existing.declined ? { declined: existing.declined } : {}) } : {}),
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
            ...(r.checkVault ? { checkVault: r.checkVault } : {}),
            ...(r.notifySkipped ? { notifySkipped: true } : {}),
            ...(r.commandOnly ? { commandOnly: true } : {}),
            ...(r.catchUp ? { catchUp: true } : {}),
            ...(r.retry ? { retry: true } : {}),
            ...(r.ownChat ? { ownChat: true } : {}),
            ...(r.keepModel ? { keepModel: true } : {}),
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

/** What a run is besides a scheduled one: started by the webhook, made up for a missed one, the second try. */
export type RunOrigin = Pick<RoutineRun, 'via' | 'dueAt' | 'retry' | 'chatId'>;

/**
 * A run begins; `start` names it until it ends. `entryId`: the routine's message in the chat, `model` the one it runs on.
 */
export function runStarted(id: string, start: string, entryId?: string, model?: string, origin: RunOrigin = {}): void {
    changeRoutine(id, (r) => {
        r.lastStatus = 'running';
        r.lastRun = start;
        const run: RoutineRun = { start, status: 'running', entryId, ...(model ? { model } : {}), ...origin };
        r.runs = [run, ...(r.runs ?? [])].slice(0, RUNS_KEPT);
    });
}

/** The running run went on in a conversation of its own (it asks the user something); `entryId`: its message there. */
export function runMoved(id: string, chatId: string, entryId?: string): void {
    changeRoutine(id, (r) => {
        const run = r.runs?.find((x) => x.status === 'running');
        if (run) Object.assign(run, { chatId, entryId });
    });
}

/** A run ended; with the answer's entry, if there was one, to jump to, and what it cost as far as reported. */
export function runFinished(id: string, start: string, result: { error?: string; entryId?: string; usage?: TurnUsage; costUsd?: number; subscription?: boolean; quotaPct?: number; plan?: 'claude' | 'codex'; tools?: unknown[]; quiet?: string }, end = new Date()): void {
    changeRoutine(id, (r) => {
        const status = result.error ? 'error' : 'ok';
        r.lastStatus = status;
        const run = r.runs?.find((x) => x.start === start);
        if (!run) return;
        run.end = end.toISOString();
        run.status = status;
        countActivity(r.botId, result.error ? 'routinesFailed' : 'routinesOk');
        if (result.error) run.error = result.error.slice(0, 500);
        if (result.entryId) run.entryId = result.entryId;
        if (result.quiet !== undefined) {
            run.quiet = true;
            if (result.quiet) run.note = result.quiet;
        }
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
export function runChecked(id: string, start: string, status: 'skipped' | 'error' | 'ok', text: string, origin: RunOrigin = {}, end = new Date()): void {
    changeRoutine(id, (r) => {
        r.lastStatus = status;
        r.lastRun = start;
        const run: RoutineRun = { start, end: end.toISOString(), status, ...origin };
        if (status === 'error') run.error = text.slice(0, 500);
        else if (text) run.note = text.slice(0, 300);
        countActivity(r.botId, status === 'ok' ? 'routinesOk' : status === 'error' ? 'routinesFailed' : 'routinesSkipped');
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

/** Missed runs are looked for this far back. */
const MISSED_DAYS = 7;
/** A missed run is only recorded when the next one is further away than this: of an hourly routine nothing is lost. */
const MISSED_RECORD_MS = 3600_000;

/**
 * The runs of a routine that were due since it last ran or was changed and did not happen: the last of them, how many,
 * and what to do about it. 'run': made up for now, once, only on the same day and when the next run is further away than
 * the missed one; 'record': only noted in the runs. The current minute is the scheduler's.
 */
export function missedRun(r: Routine, now = new Date()): { at: Date; count: number; action: 'run' | 'record' } | null {
    if (!mayRun(r) || !r.cron.trim()) return null;
    const since = Math.max(Date.parse(r.lastRun ?? '') || 0, Date.parse(r.updatedAt) || 0, now.getTime() - MISSED_DAYS * 24 * 3600_000);
    let due: Date[];
    let next: Date | null;
    try {
        due = runs(r.cron, new Date(since), new Date(now.getTime() - 60_000), MISSED_DAYS * 24 * 60);
        next = due.length ? nextRun(r.cron, now) : null;
    } catch {
        return null; // invalid expression: already caught when saving
    }
    const at = due.at(-1);
    if (!at) return null;
    const ahead = next ? next.getTime() - now.getTime() : Infinity;
    if (r.catchUp && at.toDateString() === now.toDateString() && now.getTime() - at.getTime() < ahead) return { at, count: due.length, action: 'run' };
    return ahead > MISSED_RECORD_MS ? { at, count: due.length, action: 'record' } : null;
}

/** Notes runs that were missed and not made up for; the routine's last result stays what it was. */
export function runMissed(id: string, at: Date, count: number): void {
    changeRoutine(id, (r) => {
        const start = at.toISOString();
        const run: RoutineRun = { start, end: start, status: 'missed', ...(count > 1 ? { missed: count } : {}) };
        r.runs = [run, ...(r.runs ?? [])].slice(0, RUNS_KEPT);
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

/** More than this between two looks of the scheduler: a minute may have gone by unseen (the machine slept, a long block). */
const GAP_MS = 60_000;

/**
 * Starts the scheduler; `run` is called for every due routine. `tick` runs every 20 seconds before that (the look at
 * the folders' routines.md), its errors do not stop the scheduler. `gap`: time went by without a look.
 */
export function startScheduler(run: (r: Routine) => void, tick?: () => void, gap?: () => void): NodeJS.Timeout {
    let lastMinute = '';
    let lastLook = Date.now();
    const check = () => {
        try {
            tick?.();
        } catch (e) {
            console.error(`routines: ${(e as Error).message}`);
        }
        const now = new Date();
        if (now.getTime() - lastLook > GAP_MS) gap?.();
        lastLook = now.getTime();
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
