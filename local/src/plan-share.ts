// Share of the weekly quota instead of dollars (wish of the user, 2026-12-11): on a subscription (Claude, Codex) a
// turn costs no money but a part of the plan's weekly window. The engines only report how full that window is as a
// whole, so the backend spreads it over the turns of this machine by their weight (usage.ts weightOf): per window the
// weight of every turn on the plan, in total and per bot. A bot's share of a window = its weight / the total × the
// window's last reported fill, so the bots' shares add up to that fill. A single turn gets its share when it ends,
// with the fill and the total of that moment. Work outside OpenFolk (a terminal, another machine on the same plan)
// fills the window too and lands on the turns here; the texts say "about".

import { readJson, writeJson } from './store.ts';
import type { UsageWindow } from '../../shared/protocol.ts';

export const PLAN_ENGINES = ['claude', 'codex'] as const;
export type PlanEngine = (typeof PLAN_ENGINES)[number];

const FILE = 'plan-weeks.json';
/** Windows kept per engine (about two months). */
const KEEP = 10;

interface Week {
    /** The window's fill as last reported, 0..1. */
    u: number;
    /** Weight of this machine's turns on the plan in the window. */
    w: number;
    /** Their weight per bot. */
    bots: Record<string, number>;
}

/** engine -> window end (Unix seconds, as reported) -> what was counted in it. */
type Stored = Partial<Record<PlanEngine, Record<string, Week>>>;

/** Notes the weekly window's fill as an engine reported it. */
export function noteWeek(engine: PlanEngine, w: UsageWindow | undefined): void {
    if (!w?.resetsAt || typeof w.utilization !== 'number') return;
    const all = readJson<Stored>(FILE, {});
    const weeks = all[engine] ?? {};
    const key = String(w.resetsAt);
    const week = weeks[key] ?? { u: 0, w: 0, bots: {} };
    if (week.u === w.utilization) return;
    weeks[key] = { ...week, u: w.utilization };
    all[engine] = keep(weeks);
    writeJson(FILE, all);
}

function keep(weeks: Record<string, Week>): Record<string, Week> {
    return Object.fromEntries(Object.entries(weeks).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, KEEP));
}

/**
 * Counts a turn on the plan in its window and returns its share of the weekly quota in percent (rounded to two
 * places); undefined while the window is not known.
 */
export function planTurn(engine: PlanEngine, botId: string, weight: number, window: UsageWindow | undefined): number | undefined {
    if (!window?.resetsAt || !(weight > 0)) return undefined;
    const all = readJson<Stored>(FILE, {});
    const weeks = all[engine] ?? {};
    const key = String(window.resetsAt);
    const week = weeks[key] ?? { u: window.utilization ?? 0, w: 0, bots: {} };
    week.u = window.utilization ?? week.u;
    week.w += weight;
    week.bots[botId] = (week.bots[botId] ?? 0) + weight;
    weeks[key] = week;
    all[engine] = keep(weeks);
    writeJson(FILE, all);
    return pct(weight / week.w * week.u);
}

const pct = (share: number): number => Math.round(share * 10_000) / 100;

/** Per bot its share in percent of the current weekly window of each engine on the plan (`now` in Unix seconds). */
export function weekShares(windows: Partial<Record<PlanEngine, UsageWindow | undefined>>): Record<string, Partial<Record<PlanEngine, number>>> {
    const all = readJson<Stored>(FILE, {});
    const out: Record<string, Partial<Record<PlanEngine, number>>> = {};
    for (const engine of PLAN_ENGINES) {
        const window = windows[engine];
        const week = window?.resetsAt ? all[engine]?.[String(window.resetsAt)] : undefined;
        if (!week || !week.w) continue;
        const u = window?.utilization ?? week.u;
        for (const [botId, w] of Object.entries(week.bots)) (out[botId] ??= {})[engine] = pct(w / week.w * u);
    }
    return out;
}
