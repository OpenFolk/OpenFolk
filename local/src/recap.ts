// The team's review of a week, a month or a year (plan 2026-12-23-gamification.md, stage 3), from the numbers of
// activity.ts: per machine and bot, so the app can put the answers of several machines together. Ids and numbers only.

import { yearDay } from './career.ts';
import { loadActivity } from './activity.ts';
import { loadBots } from './bots.ts';
import { today } from './tasks-file.ts';
import { ACTIVITY_KINDS, MILESTONES, type ActivityCounts, type MilestoneId, type Recap, type RecapPeriod } from '../../shared/protocol.ts';

/** First and last day of a period in this machine's local time; a running one ends today. */
export function periodOf(period: RecapPeriod, now = new Date()): { from: string; to: string } {
    const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
    const day = (yy: number, mm: number, dd: number) => today(new Date(yy, mm, dd));
    const monday = d - ((now.getDay() + 6) % 7);
    switch (period) {
        case 'week': return { from: day(y, m, monday), to: day(y, m, d) };
        case 'last_week': return { from: day(y, m, monday - 7), to: day(y, m, monday - 1) };
        case 'month': return { from: day(y, m, 1), to: day(y, m, d) };
        case 'last_month': return { from: day(y, m - 1, 1), to: day(y, m, 0) };
        case 'year': return { from: day(y, 0, 1), to: day(y, m, d) };
        case 'last_year': return { from: day(y - 1, 0, 1), to: day(y - 1, 11, 31) };
    }
}

export function recapOf(period: RecapPeriod, now = new Date()): Recap {
    const { from, to } = periodOf(period, now);
    // a week from the days, anything longer from the months: days are not kept that long
    const weekly = period === 'week' || period === 'last_week';
    const inside = (key: string) => (weekly ? key >= from && key <= to : key >= from.slice(0, 7) && key <= to.slice(0, 7));
    const machines: Recap['machines'] = {};
    const reached: Record<string, Set<MilestoneId>> = {};
    const streaks: Record<string, number> = {};
    for (const [machine, bots] of Object.entries(loadActivity())) {
        for (const [botId, b] of Object.entries(bots)) {
            const sum: ActivityCounts = {};
            for (const [key, c] of Object.entries(weekly ? b.days : b.months)) {
                if (inside(key)) for (const k of ACTIVITY_KINDS) if (c[k]) sum[k] = (sum[k] ?? 0) + c[k];
            }
            if (Object.keys(sum).length) (machines[machine] ??= {})[botId] = sum;
            for (const id of MILESTONES) {
                const at = b.reached?.[id];
                if (at && at >= from && at <= to) (reached[botId] ??= new Set()).add(id);
            }
            // how it stands now says nothing about a period that is over
            if (!period.startsWith('last_') && b.streak) streaks[botId] = Math.max(streaks[botId] ?? 0, b.streak);
        }
    }
    for (const b of loadBots()) {
        const at = yearDay(b.createdAt ?? '', now);
        if (at && at >= from && at <= to) (reached[b.id] ??= new Set()).add('year1');
    }
    return { period, from, to, machines, reached: Object.fromEntries(Object.entries(reached).map(([id, set]) => [id, [...set]])), streaks };
}
