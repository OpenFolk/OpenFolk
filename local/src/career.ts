// What the numbers of activity.ts amount to: a bot's level and its milestones, for its page and the team map (plan
// 2026-12-23-gamification.md, stage 2). Pure functions; only work that got done counts, never a chat.

import { MILESTONES, type ActivityCounts, type Career, type MilestoneId } from '../../shared/protocol.ts';

/** What a finished piece of work is worth for the level; failed and skipped runs and time are worth nothing. */
const POINTS: ActivityCounts = { tasks: 5, missions: 25, milestones: 10, routinesOk: 1, facts: 2, jobs: 2 };
/** From how many points each of the five levels starts. */
export const LEVELS = [0, 50, 250, 1000, 4000] as const;

const GOALS: Record<MilestoneId, { of: 'tasks' | 'missions' | 'facts' | 'streak' | 'days'; goal: number }> = {
    tasks1: { of: 'tasks', goal: 1 }, tasks10: { of: 'tasks', goal: 10 }, tasks100: { of: 'tasks', goal: 100 }, tasks500: { of: 'tasks', goal: 500 },
    missions1: { of: 'missions', goal: 1 },
    streak30: { of: 'streak', goal: 30 }, streak100: { of: 'streak', goal: 100 },
    facts10: { of: 'facts', goal: 10 }, facts50: { of: 'facts', goal: 50 },
    year1: { of: 'days', goal: 365 },
};

export const pointsOf = (c: ActivityCounts): number =>
    Object.entries(POINTS).reduce((n, [k, worth]) => n + (c[k as keyof ActivityCounts] ?? 0) * worth, 0);

/** 1 to 5. */
export const levelOf = (points: number): number => LEVELS.filter((from) => points >= from).length;

export interface CareerInput {
    counts: ActivityCounts;
    bestStreak: number;
    /** Bot.createdAt; '' when unknown. */
    since: string;
    now?: Date;
}

function valueOf(id: MilestoneId, x: CareerInput): number {
    const { of } = GOALS[id];
    if (of === 'streak') return x.bestStreak;
    if (of !== 'days') return x.counts[of] ?? 0;
    const start = Date.parse(x.since);
    return Number.isNaN(start) ? 0 : Math.max(0, Math.floor(((x.now ?? new Date()).getTime() - start) / 864e5));
}

export const reachedOf = (x: CareerInput): MilestoneId[] => MILESTONES.filter((id) => valueOf(id, x) >= GOALS[id].goal);

/** The day a bot has been in the team for a year, `YYYY-MM-DD`; '' when unknown or still ahead. */
export function yearDay(since: string, now = new Date()): string {
    const at = Date.parse(since) + 365 * 864e5;
    return Number.isNaN(at) || at > now.getTime() ? '' : new Date(at).toISOString().slice(0, 10);
}

/** `dates`: the day each milestone was reached, where known (activity.ts). */
export function careerFrom(x: CareerInput, dates: Partial<Record<MilestoneId, string>> = {}): Career {
    const points = pointsOf(x.counts);
    const level = levelOf(points);
    const reached = reachedOf(x);
    const [from, to] = [LEVELS[level - 1], LEVELS[level]];
    // the one closest to its goal; with nothing begun the first task
    const next = MILESTONES.filter((id) => !reached.includes(id)).map((id) => ({ id, value: valueOf(id, x), goal: GOALS[id].goal }))
        .sort((a, b) => b.value / b.goal - a.value / a.goal)[0];
    const year = yearDay(x.since, x.now);
    return {
        ...(x.since ? { since: x.since } : {}), level, ...(to !== undefined ? { progress: Math.floor(((points - from) / (to - from)) * 100) } : {}), counts: x.counts,
        ...(x.bestStreak ? { bestStreak: x.bestStreak } : {}),
        milestones: reached.map((id) => {
            const at = id === 'year1' ? year : dates[id];
            return { id, ...(at ? { at } : {}) };
        }),
        ...(next ? { next } : {}),
    };
}
