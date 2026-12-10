// The subscription's limit as a moment to act on (wish of the user, 2026-12-10): a chat whose turn ended at the limit
// goes on by itself after the reset, and routines can be started when an engine's limit is reached or reset
// (Routine.trigger). The engines tell when their limit is reached and when it resets (agent.ts usage/codexLimits);
// that a limit is over nobody tells while no turn runs, so its reset time is kept here and the scheduler's 20-second
// look (dueLimits) finds it passed. Kept in limits.json of the account, so a restart in between loses nothing; per
// machine, since the subscription is the machine's sign-in.

import { readJson, writeJson } from './store.ts';
import type { LimitEngine } from '../../shared/protocol.ts';

const FILE = 'limits.json';
/** After the reset time, this long before anything goes on: the windows of the engines are not exact to the second. */
export const RESET_MARGIN_S = 90;
/** Without a reset time from the engine: try again after this long. */
const UNKNOWN_RESET_S = 60 * 60;
/** A chat that hits the limit again after going on: this many times, then it waits for the user. */
export const RESUME_TRIES = 3;

export interface LimitResume {
    botId: string;
    engine: LimitEngine;
    /** When it goes on, in seconds. */
    at: number;
    tries: number;
}

interface LimitState {
    /** Per engine at its limit: when the limit resets, in seconds. */
    resets: Partial<Record<LimitEngine, number>>;
    /** Chats waiting for the reset, by chat id. */
    chats: Record<string, LimitResume>;
}

const load = (): LimitState => {
    const s = readJson<Partial<LimitState>>(FILE, {});
    return { resets: s.resets ?? {}, chats: s.chats ?? {} };
};
const save = (s: LimitState) => writeJson(FILE, s);
const nowS = () => Math.floor(Date.now() / 1000);

/**
 * The engine reached its limit. True when that is news (not at its limit before): then the routines with the trigger
 * "limit reached" start. A later reset time (the weekly window filled up too) moves the one kept.
 */
export function limitReached(engine: LimitEngine, resetsAt: number | undefined, now = nowS()): boolean {
    const s = load();
    const had = s.resets[engine];
    const at = resetsAt && resetsAt > now ? resetsAt : now + UNKNOWN_RESET_S;
    if (had !== undefined && had >= at) return false;
    s.resets[engine] = at;
    // the chats waiting for this engine go on at the new time
    for (const c of Object.values(s.chats)) if (c.engine === engine && c.at < at + RESET_MARGIN_S) c.at = at + RESET_MARGIN_S;
    save(s);
    return had === undefined;
}

/** When the engine's limit resets, in seconds; undefined while it is not at its limit. */
export function limitResetsAt(engine: LimitEngine): number | undefined {
    return load().resets[engine];
}

/**
 * A turn of the chat ended at the engine's limit: it goes on after the reset. The time it goes on (seconds), or null
 * when it already went on RESUME_TRIES times without getting through.
 */
export function queueResume(chatId: string, botId: string, engine: LimitEngine, now = nowS()): number | null {
    const s = load();
    const had = s.chats[chatId];
    const tries = had ? had.tries + 1 : 0;
    if (tries >= RESUME_TRIES) {
        delete s.chats[chatId];
        save(s);
        return null;
    }
    const reset = s.resets[engine];
    const at = (reset && reset > now ? reset : now + UNKNOWN_RESET_S) + RESET_MARGIN_S;
    s.chats[chatId] = { botId, engine, at, tries };
    save(s);
    return at;
}

/** Whether the chat waits to go on after a reset. */
export function resumeOf(chatId: string): LimitResume | undefined {
    return load().chats[chatId];
}

/** The chat does not go on by itself (the user said so, a turn got through, or the bot or chat is gone). */
export function dropResume(chatId: string): boolean {
    const s = load();
    if (!s.chats[chatId]) return false;
    delete s.chats[chatId];
    save(s);
    return true;
}

export interface DueLimits {
    /** Engines whose limit is over now: the routines with the trigger "limit reset" start. */
    reset: LimitEngine[];
    /** Chats to go on now, with their entry kept (tries counted) until a turn gets through. */
    resume: (LimitResume & { chatId: string })[];
}

/** What is due now: engines whose reset time passed, chats whose time to go on came. */
export function dueLimits(now = nowS()): DueLimits {
    const s = load();
    const out: DueLimits = { reset: [], resume: [] };
    let changed = false;
    for (const [engine, at] of Object.entries(s.resets) as [LimitEngine, number][]) {
        if (at + RESET_MARGIN_S > now) continue;
        delete s.resets[engine];
        out.reset.push(engine);
        changed = true;
    }
    for (const [chatId, c] of Object.entries(s.chats)) {
        if (c.at > now || s.resets[c.engine] !== undefined && s.resets[c.engine]! + RESET_MARGIN_S > now) continue;
        out.resume.push({ chatId, ...c });
        // it stays with a time far ahead: a turn that gets through drops it, one at the limit again queues it anew
        c.at = now + UNKNOWN_RESET_S * 24;
        changed = true;
    }
    if (changed) save(s);
    return out;
}
