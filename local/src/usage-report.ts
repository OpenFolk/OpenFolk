// The usage as text for the bots (token management, 2026-12-10, plan C2 and C3): the tool get_usage reads a month's
// figures of one bot or of all, and the weekly report's check (USAGE_WEEK_CHECK) compares the last seven days with the
// four weeks before, without a model: only when something stands out does the routine run. Figures and names only,
// never the content of a chat; as the engines reported them, never estimated. Each machine counts its own turns, so a
// bot sees the figures of the machine it runs on.

import { loadBots } from './bots.ts';
import { loadRoutines } from './routines.ts';
import { monthOf, usageOf, weightOf } from './usage.ts';
import { USAGE_SOURCES, type BaseLoad, type BotUsageMonth, type TurnUsage, type Usage, type UsageSum } from '../../shared/protocol.ts';

/** The check of the weekly report's template: run by the backend itself (no shell, no command of anyone's). */
export const USAGE_WEEK_CHECK = 'openfolk:usage-week';
/** A bot whose last week weighs this much more than the four before stands out. */
export const WEEK_RISE = 0.5;
/** Below this weight (tokens in and out) a week is too small to stand out. */
export const WEEK_FLOOR = 200_000;
/** The plan's weekly window above this share stands out. */
export const QUOTA_HIGH = 0.8;
/** How the week's weight is meant, for whoever reads the findings. */
export const WEIGHT_NOTE = 'Weight: the cost in millionths of a dollar where the engine reports it, else tokens with output counted five times and cache reads a tenth.';

const num = (n: number | undefined) => Math.round(n ?? 0).toLocaleString('en-US');
const usd = (n: number | undefined) => (n ? `$${n.toFixed(2)}` : '$0');

/** One line of figures: turns, input new / from the cache / into the cache, output, cost. */
export function sumLine(u: (TurnUsage & { turns?: number }) | undefined): string {
    if (!u) return 'nothing';
    return [
        ...(u.turns !== undefined ? [`${u.turns} turns`] : []),
        `input ${num(u.inputTokens)} new, ${num(u.cacheReadTokens)} from the cache, ${num(u.cacheWriteTokens)} into the cache`,
        `output ${num(u.outputTokens)}`,
        `cost ${usd(u.costUsd)} (API prices; on a subscription not billed)`,
    ].join('; ');
}

export interface ReportNames {
    bot: (id: string) => string;
    routine: (id: string) => string;
    chat: (id: string) => string;
}

/** A month's usage of the bots asked for (null = all of this machine), with base load and the plan's windows. */
export function usageReport(o: { botIds: string[] | null; month?: string; names: ReportNames; base?: Record<string, BaseLoad>; quota?: Usage | null }): string {
    const month = o.month ?? monthOf();
    const all = usageOf(month).bots;
    const ids = (o.botIds ?? Object.keys(all)).filter((id) => all[id]);
    const out = [`Usage ${month} on this machine (each machine counts its own turns; the app adds them up):`];
    if (!ids.length) out.push('', 'No turns counted.');
    for (const id of ids.sort((a, b) => weightOf(all[b]) - weightOf(all[a]))) out.push('', ...botBlock(o.names.bot(id), all[id], o.names, o.base?.[id]));
    if (o.quota && (o.quota.fiveHour || o.quota.sevenDay)) {
        const w = (x: { utilization: number; resetsAt?: number } | undefined) => (x ? `${Math.round(x.utilization * 100)} %${x.resetsAt ? `, resets ${new Date(x.resetsAt * 1000).toISOString().slice(0, 16)}Z` : ''}` : 'unknown');
        out.push('', `Claude subscription now: 5-hour window ${w(o.quota.fiveHour)}; week ${w(o.quota.sevenDay)}.`);
    }
    return out.join('\n');
}

function botBlock(name: string, b: BotUsageMonth, names: ReportNames, base?: BaseLoad): string[] {
    const lines = [`${name}: ${sumLine(b)}`];
    const by = USAGE_SOURCES.filter((s) => b.by?.[s]).map((s) => `${s} ${b.by![s]!.turns} turns, ${num(weightOf(b.by![s]!))} tokens`);
    if (by.length) lines.push(`  by what started them: ${by.join('; ')}`);
    const routines = Object.entries(b.routines ?? {}).sort((x, y) => weightOf(y[1]) - weightOf(x[1]));
    for (const [id, u] of routines.slice(0, 10)) lines.push(`  routine "${names.routine(id)}": ${u.turns} runs, ${num(weightOf(u))} tokens, ${usd(u.costUsd)}`);
    const chats = Object.entries(b.chats ?? {}).sort((x, y) => weightOf(y[1]) - weightOf(x[1]));
    for (const [id, u] of chats.slice(0, 5)) lines.push(`  chat ${id === '*' ? '(the smaller ones together)' : `"${names.chat(id)}" (${id})`}: ${u.turns} turns, ${num(weightOf(u))} tokens`);
    const models = Object.entries(b.models ?? {});
    if (models.length) lines.push(`  models: ${models.map(([m, x]) => `${m} ${x.turns} turns (${x.light} light)`).join('; ')}`);
    if (base?.measured) lines.push(`  base load: ${num(base.measured.tokens)} tokens in context after the first job of a new session (${base.measured.model})`);
    const top = (b.top ?? []).slice(0, 3);
    for (const x of top) lines.push(`  costly turn ${x.ts.slice(0, 16)}Z in "${names.chat(x.chatId)}" (${x.source}${x.model ? `, ${x.model}` : ''}): ${num(weightOf(x.usage))} tokens, ${x.tools} tool calls`);
    return lines;
}

// ---- The week

/** The bot's weight per UTC day (YYYY-MM-DD) from the months' day sums. */
function daily(botId: string, months: Record<string, Record<string, BotUsageMonth>>): Map<string, number> {
    const out = new Map<string, number>();
    for (const [month, bots] of Object.entries(months)) {
        for (const [day, u] of Object.entries(bots[botId]?.days ?? {})) out.set(`${month}-${day}`, weightOf(u as UsageSum));
    }
    return out;
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/**
 * The last seven days against the four weeks before, per bot of this machine: what stands out (a bot more than half
 * again above its average, at least WEEK_FLOOR; the plan's weekly window above QUOTA_HIGH). Empty = nothing. Weight as in
 * usage.ts weightOf: the cost where reported, else tokens with output five times; the findings say so (WEIGHT_NOTE).
 */
export function weekCompare(now: Date, names: ReportNames, quota?: Usage | null): string[] {
    const months: Record<string, Record<string, BotUsageMonth>> = {};
    for (let i = 0; i < 3; i++) {
        const m = monthOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)));
        months[m] = usageOf(m).bots;
    }
    const ids = new Set(Object.values(months).flatMap((b) => Object.keys(b)));
    const found: string[] = [];
    for (const id of ids) {
        const days = daily(id, months);
        let last = 0;
        let before = 0;
        for (let i = 1; i <= 35; i++) {
            const w = days.get(dayKey(new Date(now.getTime() - i * 86_400_000))) ?? 0;
            if (i <= 7) last += w;
            else before += w;
        }
        const average = before / 4;
        if (last >= WEEK_FLOOR && last > average * (1 + WEEK_RISE)) {
            const rise = average ? `${Math.round((last / average - 1) * 100)} % above its weekly average of ${num(average)}` : 'nothing in the four weeks before';
            found.push(`${names.bot(id)}: weight ${num(last)} in the last 7 days, ${rise}.`);
        }
    }
    if (quota?.sevenDay && quota.sevenDay.utilization > QUOTA_HIGH) found.push(`Claude subscription: the weekly window is at ${Math.round(quota.sevenDay.utilization * 100)} %.`);
    return found;
}

/** The names a report needs, from the stores (bots, routines, conversations). */
export function storeNames(): ReportNames {
    const bots = loadBots();
    const routines = loadRoutines();
    return {
        bot: (id) => bots.find((b) => b.id === id)?.name ?? id,
        routine: (id) => routines.find((r) => r.id === id)?.name ?? id,
        chat: (id) => {
            const [botId, c] = id.split('~');
            const b = bots.find((x) => x.id === botId);
            if (!b) return id;
            return c ? `${b.name}: ${b.conversations?.find((x) => x.id === c)?.title || c}` : `${b.name} (main chat)`;
        },
    };
}
