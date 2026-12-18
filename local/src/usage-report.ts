// The usage as text for the bots (token management, 2026-12-10, plan C2 and C3): the tool get_usage reads a month's
// figures of one bot or of all, and the weekly report's check (USAGE_WEEK_CHECK) compares the last seven days with the
// four weeks before, without a model: only when something stands out does the routine run. Figures and names only,
// never the content of a chat; as the engines reported them, never estimated. Each machine counts its own turns, so a
// bot sees the figures of the machine it runs on.

import { PLAN_ENGINES, type PlanEngine } from './plan-share.ts';
import { limitLogKeys, limitLogText } from './limit-log.ts';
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
/** Dollars only where money is paid: on an API key. On a plan the share of the weekly quota stands instead. */
const usd = (n: number | undefined, plan: boolean) => (n && !plan ? `, $${n.toFixed(2)}` : '');
const ENGINE_NAME: Record<PlanEngine, string> = { claude: 'Claude', codex: 'Codex' };

/** One line of figures: turns, input new / from the cache / into the cache, output, and the cost on an API key. */
export function sumLine(u: (TurnUsage & { turns?: number }) | undefined, plan = false): string {
    if (!u) return 'nothing';
    return [
        ...(u.turns !== undefined ? [`${u.turns} turns`] : []),
        `input ${num(u.inputTokens)} new, ${num(u.cacheReadTokens)} from the cache, ${num(u.cacheWriteTokens)} into the cache`,
        `output ${num(u.outputTokens)}`,
        ...(u.costUsd && !plan ? [`cost $${u.costUsd.toFixed(2)} (API key)`] : []),
    ].join('; ');
}

/** "about 12 % of the Claude weekly quota" for a bot's shares of the current windows; '' without. */
export function weekShareText(shares: Partial<Record<PlanEngine, number>> | undefined): string {
    return PLAN_ENGINES.filter((e) => shares?.[e] !== undefined).map((e) => `about ${round(shares![e]!)} % of the ${ENGINE_NAME[e]} weekly quota`).join(', ');
}

const round = (p: number) => (p >= 10 ? Math.round(p) : Math.round(p * 10) / 10);

export interface ReportNames {
    bot: (id: string) => string;
    routine: (id: string) => string;
    chat: (id: string) => string;
}

/** A month's usage of the bots asked for (null = all of this machine), with base load and the plan's windows. */
export function usageReport(o: {
    botIds: string[] | null; month?: string; names: ReportNames; base?: Record<string, BaseLoad>; quota?: Usage | null;
    /** Per bot its share of the current weekly windows (plan-share.ts). */
    week?: Record<string, Partial<Record<PlanEngine, number>>>;
    /** Whether the bot runs on a plan: then no dollars, they are not billed. */
    onPlan?: (botId: string) => boolean;
}): string {
    const month = o.month ?? monthOf();
    const all = usageOf(month).bots;
    const ids = (o.botIds ?? Object.keys(all)).filter((id) => all[id]);
    const out = [`Usage ${month} on this machine (each machine counts its own turns; the app adds them up):`];
    if (!ids.length) out.push('', 'No turns counted.');
    for (const id of ids.sort((a, b) => weightOf(all[b]) - weightOf(all[a]))) out.push('', ...botBlock(o.names.bot(id), all[id], o.names, o.base?.[id], o.onPlan?.(id) ?? false, o.week?.[id]));
    if (o.quota && (o.quota.fiveHour || o.quota.sevenDay)) {
        const w = (x: { utilization: number; resetsAt?: number } | undefined) => (x ? `${Math.round(x.utilization * 100)} %${x.resetsAt ? `, resets ${new Date(x.resetsAt * 1000).toISOString().slice(0, 16)}Z` : ''}` : 'unknown');
        out.push('', `Claude subscription now: 5-hour window ${w(o.quota.fiveHour)}; week ${w(o.quota.sevenDay)}.`);
    }
    const credits = o.quota?.overage;
    if (credits) {
        const state = credits.active ? 'in use now' : credits.status === 'rejected' ? `not usable${credits.disabledReason ? ` (${credits.disabledReason})` : ''}` : 'not in use';
        out.push(`Claude usage credits of this sign-in: ${state}; this month about $${(credits.spentMonthUsd ?? 0).toFixed(2)} at API prices.`);
    }
    for (const key of limitLogKeys()) {
        const name = key === 'claude' ? 'Claude' : key === 'codex' ? 'Codex' : key.startsWith('claude:') ? `Claude (further sign-in ${key.slice(7)})` : key;
        const lines = limitLogText(key, month, name);
        if (lines.length) out.push('', ...lines);
    }
    return out.join('\n');
}

function botBlock(name: string, b: BotUsageMonth, names: ReportNames, base: BaseLoad | undefined, plan: boolean, week: Partial<Record<PlanEngine, number>> | undefined): string[] {
    const lines = [`${name}: ${sumLine(b, plan)}`];
    const share = weekShareText(week);
    if (share) lines.push(`  current weekly window: ${share} (the plan's reported fill spread over this machine's turns by weight)`);
    const by = USAGE_SOURCES.filter((s) => b.by?.[s]).map((s) => `${s} ${b.by![s]!.turns} turns, ${num(weightOf(b.by![s]!))} tokens`);
    if (by.length) lines.push(`  by what started them: ${by.join('; ')}`);
    const routines = Object.entries(b.routines ?? {}).sort((x, y) => weightOf(y[1]) - weightOf(x[1]));
    for (const [id, u] of routines.slice(0, 10)) lines.push(`  routine "${names.routine(id)}": ${u.turns} runs, ${num(weightOf(u))} tokens${usd(u.costUsd, plan)}`);
    const chats = Object.entries(b.chats ?? {}).sort((x, y) => weightOf(y[1]) - weightOf(x[1]));
    for (const [id, u] of chats.slice(0, 5)) lines.push(`  chat ${id === '*' ? '(the smaller ones together)' : `"${names.chat(id)}" (${id})`}: ${u.turns} turns, ${num(weightOf(u))} tokens`);
    const models = Object.entries(b.models ?? {});
    if (models.length) lines.push(`  models: ${models.map(([m, x]) => `${m} ${x.turns} turns (${x.light} light)`).join('; ')}`);
    if (base?.measured) lines.push(`  base load: ${num(base.measured.tokens)} tokens in context after the first job of a new session (${base.measured.model})`);
    const top = (b.top ?? []).slice(0, 3);
    for (const x of top) lines.push(`  costly turn ${x.ts.slice(0, 16)}Z in "${names.chat(x.chatId)}" (${x.source}${x.model ? `, ${x.model}` : ''}): ${num(weightOf(x.usage))} tokens${x.quotaPct !== undefined ? `, about ${round(x.quotaPct)} % of the ${ENGINE_NAME[x.plan ?? 'claude']} weekly quota` : usd(x.usage.costUsd, plan)}, ${x.tools} tool calls`);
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
export function weekCompare(now: Date, names: ReportNames, quota?: Usage | null, week?: Record<string, Partial<Record<PlanEngine, number>>>): string[] {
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
            const share = weekShareText(week?.[id]);
            found.push(`${names.bot(id)}: weight ${num(last)} in the last 7 days, ${rise}${share ? `; in the current weekly window ${share}` : ''}.`);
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
