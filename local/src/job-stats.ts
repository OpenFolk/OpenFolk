// How often a bot of this machine gave another bot a job (message_bot, a mission's task), per day and pair, for the
// lines of the team map. Only bot ids and numbers, no text; days older than JOB_STATS_DAYS fall away. Each backend
// counts the jobs its own bots gave, so the app adds up what the machines report.

import { readJson, writeJson } from './store.ts';
import { JOB_STATS_DAYS } from '../../shared/protocol.ts';

const FILE = 'job-stats.json';

/** Day (YYYY-MM-DD, UTC) -> 'from>to' -> number of jobs. */
type Days = Record<string, Record<string, number>>;

const dayOf = (d: Date): string => d.toISOString().slice(0, 10);

function load(now: Date): Days {
    const first = dayOf(new Date(now.getTime() - (JOB_STATS_DAYS - 1) * 864e5));
    const days = readJson<Days>(FILE, {});
    return Object.fromEntries(Object.entries(days).filter(([d, pairs]) => d >= first && pairs && typeof pairs === 'object'));
}

/** One job from bot `from` to bot `to`; a bot's job to itself (a second opinion, a conversation of its own) is no line. */
export function countJob(from: string, to: string, now = new Date()): void {
    if (!from || !to || from === to) return;
    const days = load(now);
    const day = (days[dayOf(now)] ??= {});
    const key = `${from}>${to}`;
    day[key] = (day[key] ?? 0) + 1;
    writeJson(FILE, days);
}

/** The jobs per pair over the last `span` days, today included. */
export function jobStats(span: number, now = new Date()): Record<string, number> {
    const first = dayOf(new Date(now.getTime() - (Math.max(1, Math.min(span, JOB_STATS_DAYS)) - 1) * 864e5));
    const sum: Record<string, number> = {};
    for (const [day, pairs] of Object.entries(load(now))) {
        if (day < first) continue;
        for (const [pair, n] of Object.entries(pairs)) if (typeof n === 'number' && n > 0) sum[pair] = (sum[pair] ?? 0) + n;
    }
    return sum;
}
