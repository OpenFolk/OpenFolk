// What the bots got done, counted by the backend: tasks ticked off, routine runs, missions, facts learned, jobs for
// other bots and working time (plan 2026-12-23-gamification.md, stage 0). Only bot ids, numbers and days, never a title
// or a text. Every machine counts its own bots' work in its own entry of the account's activity.json; the machines
// exchange the whole file (sync.ts), and the higher number of an entry wins, so nothing is counted twice or lost and a
// bot's sum over all machines survives its move to another one.
//
// Days are kept ACTIVITY_DAYS, months ACTIVITY_MONTHS, `total` for good: the file goes over the wire, so it stays small.

import path from 'node:path';
import { loadBots } from './bots.ts';
import { careerFrom, levelOf, pointsOf, reachedOf } from './career.ts';
import { config } from './config.ts';
import { currentAccount, readJson, writeJson } from './store.ts';
import { readArchive, readTasks, tasksMtime, today } from './tasks-file.ts';
import { ACTIVITY_KINDS, MILESTONES, botIdOf, type ActivityCounts, type ActivityKind, type ActivityStore, type Bot, type BotActivity, type Career, type MilestoneId, type TaskItem } from '../../shared/protocol.ts';

const FILE = 'activity.json';
/** Per folder of this machine: the tasks known as done, so each counts once. */
const TASKS_FILE = 'activity-tasks.json';
const ACTIVITY_DAYS = 62;
const ACTIVITY_MONTHS = 24;
/** Known done tasks kept per folder, the newest ones. */
const KEYS_KEPT = 5000;

export const loadActivity = (): ActivityStore => readJson<ActivityStore>(FILE, {});

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** The newest `keep` entries of a record whose keys sort by time. */
function newest<T>(rec: Record<string, T>, keep: number): Record<string, T> {
    const keys = Object.keys(rec).sort();
    return keys.length <= keep ? rec : Object.fromEntries(keys.slice(-keep).map((k) => [k, rec[k]]));
}

/** Adds `n` of `kind` to a bot's day, month and total on this machine. */
export function countActivity(botId: string, kind: ActivityKind, n = 1, day = today()): void {
    countMany(botId, [{ kind, n, day }]);
}

export interface CareerNews {
    botId: string;
    level?: number;
    milestones: MilestoneId[];
}

/** Levels and milestones just reached, per account, until the manager tells the browsers (takeCareerNews). */
const news = new Map<string, CareerNews[]>();

export function takeCareerNews(): CareerNews[] {
    const list = news.get(currentAccount()) ?? [];
    news.delete(currentAccount());
    return list;
}

/** `past`: work of before, taken over; its milestones get their days, but are no news. */
function countMany(botId: string, list: { kind: ActivityKind; n: number; day: string }[], past = false): void {
    const counted = list.filter((x) => num(x.n)).sort((a, b) => a.day.localeCompare(b.day));
    if (!botId || !counted.length) return;
    const all = loadActivity();
    // the days in the team are no count: that milestone comes from the bot's own date (career.ts)
    const standing = () => ({ ...sumOf(all, botId), since: '' });
    const start = standing();
    let had = reachedOf(start);
    const fresh: MilestoneId[] = [];
    const b: BotActivity = ((all[config.machine] ??= {})[botId] ??= { total: {}, days: {}, months: {} });
    for (const { kind, n, day } of counted) {
        const d = (b.days[day] ??= {});
        const m = (b.months[day.slice(0, 7)] ??= {});
        for (const c of [b.total, d, m]) c[kind] = (c[kind] ?? 0) + num(n);
        if (kind === 'routinesFailed') b.streak = 0;
        if (kind === 'routinesOk') {
            b.streak = (b.streak ?? 0) + num(n);
            b.bestStreak = Math.max(b.bestStreak ?? 0, b.streak);
        }
        const now = reachedOf(standing());
        for (const id of now) if (!had.includes(id)) {
            b.reached = { ...b.reached, [id]: b.reached?.[id] ?? day };
            fresh.push(id);
        }
        had = now;
    }
    const level = levelOf(pointsOf(standing().counts));
    const rose = level > levelOf(pointsOf(start.counts));
    if (!past && (rose || fresh.length)) {
        news.set(currentAccount(), [...(news.get(currentAccount()) ?? []), { botId, ...(rose ? { level } : {}), milestones: fresh }]);
    }
    b.days = newest(b.days, ACTIVITY_DAYS);
    b.months = newest(b.months, ACTIVITY_MONTHS);
    writeJson(FILE, all);
}

// ------------------------------------------------------------------ Tasks
// A bot often ticks a task by writing the file itself, so no single place sees every tick. The done tasks of a folder
// are compared with those known instead, after a turn and whenever the list goes to the app.

const folderKey = (folder: string): string => {
    const abs = path.resolve(folder);
    return process.platform === 'win32' ? abs.toLowerCase() : abs;
};

const here = (b: Bot): boolean => !b.machine || b.machine === config.machine;

/** Work of the bots: not a task for the person ("@du"), nor a point of ask_user. */
const botsWork = (x: TaskItem): boolean => !x.you && !x.todo;

/** Whether any machine counted a task for the bot: its past is in the numbers already. */
const hasTasks = (botId: string): boolean => Object.values(loadActivity()).some((bots) => num(bots?.[botId]?.total?.tasks) > 0);

/**
 * Counts the tasks of the bot's folder done since the last look. Each belongs to the bot whose chat worked on it, else
 * to `by` (the bot whose turn just ended or that works there right now), else to the folder's only bot; in a folder of
 * several bots a tick nobody can be named for is not counted rather than guessed. The first look at a folder takes the
 * dated tasks of the past for its only bot. Returns the number counted.
 */
export function noteTasks(bot: Bot, by = ''): number {
    if (!here(bot)) return 0;
    const mtime = tasksMtime(bot);
    if (!mtime) return 0;
    const all = readJson<Record<string, { mtime: string; day: string; keys: string[] }>>(TASKS_FILE, {});
    const id = folderKey(bot.folder);
    const known = all[id];
    if (known?.mtime === mtime) return 0;

    const done = readTasks(bot).blocks.flatMap((b) => b.tasks).filter((x) => x.checked);
    const mates = loadBots().filter((b) => folderKey(b.folder) === id);
    const only = mates.length === 1 && here(mates[0]) ? mates[0].id : '';
    const day = today();
    const count = new Map<string, { kind: ActivityKind; n: number; day: string }[]>();
    const add = (botId: string, at: string) => count.set(botId, [...(count.get(botId) ?? []), { kind: 'tasks', n: 1, day: at }]);

    if (!known) {
        if (only && !hasTasks(only)) {
            const past = [...done, ...readArchive(bot).tasks.filter((x) => x.checked)];
            for (const x of past) if (botsWork(x) && x.doneAt && x.doneAt <= day) add(only, x.doneAt);
        }
    } else {
        const seen = new Set(known.keys);
        for (const x of done) {
            // dated before the last look: an old one with a new title or from another machine's pull, not done just now
            if (seen.has(x.key) || !botsWork(x) || (x.doneAt && x.doneAt < known.day)) continue;
            const worker = mates.find((b) => here(b) && b.conversations?.some((c) => c.task === x.key && !c.taskEval));
            const who = worker?.id || by || only;
            if (who) add(who, x.doneAt && x.doneAt <= day ? x.doneAt : day);
        }
    }
    for (const [botId, list] of count) countMany(botId, list, !known);
    const keys = [...new Set([...(known?.keys ?? []), ...done.map((x) => x.key)])].slice(-KEYS_KEPT);
    writeJson(TASKS_FILE, { ...all, [id]: { mtime, day, keys } });
    return [...count.values()].reduce((n, l) => n + l.length, 0);
}

// ------------------------------------------------------------------ Between machines

/** Per kind the higher of two counts; anything that is no count falls away. */
function higher(a: ActivityCounts | undefined, b: ActivityCounts | undefined): ActivityCounts {
    const out: ActivityCounts = {};
    for (const k of ACTIVITY_KINDS) {
        const n = Math.max(num(a?.[k]), num(b?.[k]));
        if (n) out[k] = n;
    }
    return out;
}

function higherAll(a: Record<string, ActivityCounts> | undefined, b: Record<string, ActivityCounts> | undefined, key: RegExp, keep: number): Record<string, ActivityCounts> {
    const keys = [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter((k) => key.test(k)).sort();
    return newest(Object.fromEntries(keys.map((k) => [k, higher(a?.[k], b?.[k])])), keep);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const runsOf = (b: BotActivity | undefined): number => num(b?.total?.routinesOk) + num(b?.total?.routinesFailed);

/** Takes over what another machine knows; bots deleted meanwhile (`dead`) fall away. True when something changed. */
export function mergeActivity(other: ActivityStore | undefined, dead: Record<string, string> = {}): boolean {
    if (!other || typeof other !== 'object') return false;
    const own = loadActivity();
    const before = JSON.stringify(own);
    for (const [machine, bots] of Object.entries(other)) {
        if (!bots || typeof bots !== 'object') continue;
        const mine = (own[machine] ??= {});
        for (const [botId, b] of Object.entries(bots)) {
            if (!b || typeof b !== 'object' || dead[`bot:${botIdOf(botId)}`]) continue;
            const a = mine[botId];
            // a streak can fall, so it comes from the side that saw more runs
            const streak = num((runsOf(b) > runsOf(a) ? b : a ?? b).streak);
            const best = Math.max(num(a?.bestStreak), num(b.bestStreak));
            const reached: BotActivity['reached'] = {};
            for (const id of MILESTONES) {
                // the earlier day: a machine that heard of the count later dates it later
                const days = [a?.reached?.[id], b.reached?.[id]].filter((x): x is string => typeof x === 'string' && DAY.test(x)).sort();
                if (days.length) reached[id] = days[0];
            }
            mine[botId] = {
                total: higher(a?.total, b.total),
                days: higherAll(a?.days, b.days, DAY, ACTIVITY_DAYS),
                months: higherAll(a?.months, b.months, /^\d{4}-\d{2}$/, ACTIVITY_MONTHS),
                ...(best ? { streak, bestStreak: best } : {}),
                ...(Object.keys(reached).length ? { reached } : {}),
            };
        }
    }
    if (JSON.stringify(own) === before) return false;
    writeJson(FILE, own);
    return true;
}

/** A bot's lifetime sums over all machines in `all`, and its best streak on one of them. */
function sumOf(all: ActivityStore, botId: string): { counts: ActivityCounts; bestStreak: number } {
    const counts: ActivityCounts = {};
    let bestStreak = 0;
    for (const bots of Object.values(all)) {
        const b = bots?.[botId];
        bestStreak = Math.max(bestStreak, num(b?.bestStreak));
        for (const k of ACTIVITY_KINDS) {
            const n = num(b?.total?.[k]);
            if (n) counts[k] = (counts[k] ?? 0) + n;
        }
    }
    return { counts, bestStreak };
}

export const activityOf = (botId: string): ActivityCounts => sumOf(loadActivity(), botId).counts;

/** The days on which a bot got something done, over all machines, oldest first. */
function daysOf(all: ActivityStore, botId: string): NonNullable<Career['days']> {
    const sums: Record<string, ActivityCounts> = {};
    for (const bots of Object.values(all)) {
        for (const [day, counts] of Object.entries(bots?.[botId]?.days ?? {})) {
            const sum = (sums[day] ??= {});
            for (const k of ACTIVITY_KINDS) {
                const n = num(counts?.[k]);
                if (n) sum[k] = (sum[k] ?? 0) + n;
            }
        }
    }
    return Object.keys(sums).sort().slice(-ACTIVITY_DAYS).map((day) => ({ day, points: pointsOf(sums[day]), counts: sums[day] })).filter((d) => d.points > 0);
}

/** The bot's CV for its page. */
export function careerOf(bot: Bot): Career {
    const all = loadActivity();
    const dates: Partial<Record<MilestoneId, string>> = {};
    for (const id of MILESTONES) {
        const days = Object.values(all).map((bots) => bots?.[bot.id]?.reached?.[id]).filter((x): x is string => Boolean(x)).sort();
        if (days.length) dates[id] = days[0];
    }
    const machines = Object.keys(all).filter((m) => all[m]?.[bot.id]);
    return { ...careerFrom({ ...sumOf(all, bot.id), since: bot.createdAt ?? '' }, dates), days: daysOf(all, bot.id), ...(machines.length ? { machines } : {}) };
}

/** Bot id -> level, for the team map. */
export function levels(): Record<string, number> {
    const all = loadActivity();
    return Object.fromEntries(loadBots().map((b) => [b.id, levelOf(pointsOf(sumOf(all, b.id).counts))]));
}
