// What the bots' turns cost, counted by the backend itself (no hub needed): tokens and US$ as the engine reports them,
// never estimated. Per account in usage.json, per month and bot; every machine counts its own turns, so the app adds
// the machines' summaries (usage_summary) and nothing is synced or counted twice. Months older than 24 are dropped.

import { readJson, writeJson } from './store.ts';
import type { ModelTurns, TurnUsage, UsageMonth } from '../../shared/protocol.ts';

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

/** Counts one turn of a bot in this month; `on`: its model and whether it was light, for the model hints. */
export function recordUsage(botId: string, u: TurnUsage | undefined, now: Date = new Date(), on?: { model: string; light: boolean }): void {
    if (!u || (!u.inputTokens && !u.outputTokens && !u.costUsd)) return;
    const all = readJson<Stored>(FILE, {});
    const month = monthOf(now);
    const m = all[month] ?? { bots: {} };
    const b = m.bots[botId] ?? { turns: 0 };
    const sum = addUsage(b, u) ?? {};
    const models: Record<string, ModelTurns> = { ...b.models };
    if (on) {
        const x = models[on.model] ?? { turns: 0, light: 0 };
        models[on.model] = { turns: x.turns + 1, light: x.light + (on.light ? 1 : 0) };
    }
    m.bots[botId] = { ...sum, turns: b.turns + 1, ...(Object.keys(models).length ? { models } : {}) };
    all[month] = m;
    for (const k of Object.keys(all).sort().slice(0, -KEEP_MONTHS)) delete all[k];
    writeJson(FILE, all);
}

/** One month of this machine (default: the current one). */
export function usageOf(month: string = monthOf()): UsageMonth {
    return readJson<Stored>(FILE, {})[month] ?? { bots: {} };
}
