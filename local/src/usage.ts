// What the bots' turns cost, counted by the backend itself (no hub needed): tokens and US$ as the engine reports them,
// never estimated. Per account in usage.json, per month and bot; every machine counts its own turns, so the app adds
// the machines' summaries (usage_summary) and nothing is synced or counted twice. Months older than 24 are dropped.
// Per bot also broken down by what started the turn, day, chat and routine, with the costliest turns (plan
// 2026-12-10-token-management.md, stage 1).

import { readJson, writeJson } from './store.ts';
import { USAGE_CHATS, USAGE_TOP, type BotUsageMonth, type ModelTurns, type TurnUsage, type UsageMonth, type UsageSource, type UsageSum, type UsageTop } from '../../shared/protocol.ts';

const FILE = 'usage.json';
const KEEP_MONTHS = 24;

type Stored = Record<string, UsageMonth>;

export const monthOf = (d: Date = new Date()): string => d.toISOString().slice(0, 7);

/** Adds two reports; a field neither has stays missing (unknown is not zero). */
export function addUsage(a: TurnUsage | undefined, b: TurnUsage | undefined): TurnUsage | undefined {
    if (!a) return b;
    if (!b) return a;
    const out: TurnUsage = {};
    for (const k of ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'costUsd'] as const) {
        if (a[k] !== undefined || b[k] !== undefined) out[k] = (a[k] ?? 0) + (b[k] ?? 0);
    }
    return out;
}

/** Where a turn belongs in the breakdowns (plan 2026-12-10-token-management.md, A1). */
export interface UsageAt {
    source: UsageSource;
    chatId: string;
    routineId?: string;
    entryId?: string;
    model?: string;
    /** Number of tool calls. */
    tools?: number;
    /** Tool calls per MCP server. */
    servers?: Record<string, number>;
    /** On a plan: its engine and the turn's share of the weekly quota (plan-share.ts). */
    plan?: 'claude' | 'codex';
    quotaPct?: number;
}

/** Tool calls per MCP server from the tools' names (`mcp__<server>__<tool>`, Claude and Codex alike). */
export function serverCalls(names: string[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const n of names) {
        const m = /^mcp__(.+?)__/.exec(n);
        if (m) out[m[1]] = (out[m[1]] ?? 0) + 1;
    }
    return out;
}

/** What started a turn: a routine, a mission's cycle, going on after the limit, another bot, else the user. */
export function usageSource(turn: { from: string; routineId?: string; job?: unknown; resume?: boolean }): UsageSource {
    if (turn.routineId || turn.from.startsWith('routine:')) return 'routine';
    if (turn.from.startsWith('mission:')) return 'mission';
    if (turn.resume) return 'resume';
    if (turn.job || turn.from !== 'me') return 'job';
    return 'user';
}

/** A sum plus one turn. */
const plus = (s: UsageSum | undefined, u: TurnUsage): UsageSum => ({ ...addUsage(s, u), turns: (s?.turns ?? 0) + 1 });

/**
 * How heavy a turn was, to rank the costliest: the cost where reported, else the tokens that are not plain cache
 * reads (output counts five times, like the price; a cache write twice: Claude Code writes the cache of a subscription for
 * an hour, which costs twice the input, measured 2026-12-15 as ephemeral_1h_input_tokens; before, a quarter more).
 */
export function weightOf(u: TurnUsage): number {
    if (u.costUsd) return u.costUsd * 1_000_000;
    return (u.inputTokens ?? 0) + (u.outputTokens ?? 0) * 5 + (u.cacheWriteTokens ?? 0) * 2 + (u.cacheReadTokens ?? 0) * 0.1;
}

/** Folds the smallest chats beyond USAGE_CHATS into '*'. */
function capChats(chats: Record<string, UsageSum>): Record<string, UsageSum> {
    const named = Object.entries(chats).filter(([k]) => k !== '*');
    if (named.length <= USAGE_CHATS) return chats;
    named.sort((a, b) => weightOf(b[1]) - weightOf(a[1]));
    const out: Record<string, UsageSum> = Object.fromEntries(named.slice(0, USAGE_CHATS));
    let rest = chats['*'];
    for (const [, s] of named.slice(USAGE_CHATS)) rest = { ...addUsage(rest, s), turns: (rest?.turns ?? 0) + s.turns };
    if (rest) out['*'] = rest;
    return out;
}

/**
 * Counts one turn of a bot in this month. `on`: its model and whether it was light, for the model hints; `at`: what
 * started it and in which chat, for the breakdowns (missing in old callers and tests: only the sums).
 */
export function recordUsage(botId: string, u: TurnUsage | undefined, now: Date = new Date(), on?: { model: string; light: boolean }, at?: UsageAt): void {
    if (!u || (!u.inputTokens && !u.outputTokens && !u.costUsd)) return;
    const all = readJson<Stored>(FILE, {});
    const month = monthOf(now);
    const m = all[month] ?? { bots: {} };
    const b: BotUsageMonth = m.bots[botId] ?? { turns: 0 };
    const sum = addUsage(b, u) ?? {};
    const models: Record<string, ModelTurns> = { ...b.models };
    if (on) {
        const x = models[on.model] ?? { turns: 0, light: 0 };
        models[on.model] = { turns: x.turns + 1, light: x.light + (on.light ? 1 : 0) };
    }
    const { by, days, chats, routines, top, servers } = b;
    const next: BotUsageMonth = { ...sum, turns: b.turns + 1, ...(by ? { by } : {}), ...(days ? { days } : {}), ...(chats ? { chats } : {}), ...(routines ? { routines } : {}), ...(top ? { top } : {}), ...(servers ? { servers } : {}) };
    if (Object.keys(models).length) next.models = models;
    if (at) {
        const day = now.toISOString().slice(8, 10);
        next.by = { ...b.by, [at.source]: plus(b.by?.[at.source], u) };
        next.days = { ...b.days, [day]: plus(b.days?.[day], u) };
        next.chats = capChats({ ...b.chats, [at.chatId]: plus(b.chats?.[at.chatId], u) });
        if (at.routineId) next.routines = { ...b.routines, [at.routineId]: plus(b.routines?.[at.routineId], u) };
        const turn: UsageTop = {
            ts: now.toISOString(), chatId: at.chatId, source: at.source, usage: u, tools: at.tools ?? 0,
            ...(at.entryId ? { entryId: at.entryId } : {}), ...(at.model ? { model: at.model } : {}),
            ...(at.plan ? { plan: at.plan } : {}), ...(at.quotaPct !== undefined ? { quotaPct: at.quotaPct } : {}),
        };
        // with the month's turns this tells "used no browser tool" (the app's hint)
        const calls = { ...b.servers };
        for (const [s, n] of Object.entries(at.servers ?? {})) calls[s] = (calls[s] ?? 0) + n;
        if (Object.keys(calls).length) next.servers = calls;
        next.top = [...(b.top ?? []), turn].sort((x, y) => weightOf(y.usage) - weightOf(x.usage)).slice(0, USAGE_TOP);
    }
    m.bots[botId] = next;
    all[month] = m;
    for (const k of Object.keys(all).sort().slice(0, -KEEP_MONTHS)) delete all[k];
    writeJson(FILE, all);
}

/** One month of this machine (default: the current one). */
export function usageOf(month: string = monthOf()): UsageMonth {
    return readJson<Stored>(FILE, {})[month] ?? { bots: {} };
}
