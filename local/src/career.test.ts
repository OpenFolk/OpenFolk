// Tests for a bot's CV and the team's review (career.ts, recap.ts):  node local/src/career.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-career-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = '';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const { careerFrom, levelOf, pointsOf, yearDay } = await import('./career.ts');
const { careerOf, countActivity, levels, loadActivity, mergeActivity, takeCareerNews } = await import('./activity.ts');
const { periodOf, recapOf } = await import('./recap.ts');
const { saveBots, findBot } = await import('./bots.ts');
const { today } = await import('./tasks-file.ts');
const { checkClientFrame } = await import('./frames.ts');
import type { Bot } from '../../shared/protocol.ts';

// Levels
check('points: done work counts, failed runs and time do not', pointsOf({ tasks: 2, missions: 1, routinesOk: 3, routinesFailed: 9, routinesSkipped: 9, workMs: 1e9 }) === 38);
check('the five levels', [0, 49, 50, 250, 999, 1000, 4000, 99999].map(levelOf).join() === '1,1,2,3,3,4,5,5');
const now = new Date(2026, 11, 23, 12);
const c = careerFrom({ counts: { tasks: 30 }, bestStreak: 29, since: '2025-12-01T00:00:00Z', now }, { tasks10: '2026-11-02' });
check('level, way to the next, milestones with their day where known', c.level === 2 && c.progress === 50 && JSON.stringify(c.milestones) === '[{"id":"tasks1"},{"id":"tasks10","at":"2026-11-02"},{"id":"year1","at":"2026-12-01"}]', c);
check('next: the one closest to its goal', c.next?.id === 'streak30' && c.next.value === 29 && c.next.goal === 30, c.next);
const top = careerFrom({ counts: { tasks: 5000 }, bestStreak: 0, since: '', now });
check('highest level: no way further; no date, no year', top.level === 5 && top.progress === undefined && !top.milestones.some((m) => m.id === 'year1'));
check('nothing yet: the first task is next', careerFrom({ counts: {}, bestStreak: 0, since: now.toISOString(), now }).next?.id === 'tasks1');
check('a year ahead is no day yet', yearDay('2026-06-01T00:00:00Z', now) === '' && yearDay('nonsense', now) === '');

// Reaching them
const bot = (id: string, createdAt = new Date().toISOString()) => ({ id, name: id, role: '', avatar: '', folder: dir, model: 'default', approval: 'risky', tone: '', machine: 'workstation', createdAt, updatedAt: createdAt }) as unknown as Bot;
saveBots([bot('anna'), bot('bert')]);
countActivity('anna', 'tasks', 1, '2026-12-10');
check('news: the first task', JSON.stringify(takeCareerNews()) === '[{"botId":"anna","milestones":["tasks1"]}]');
check('told once', takeCareerNews().length === 0);
countActivity('anna', 'tasks', 9, '2026-12-11');
const news = takeCareerNews();
check('news: ten tasks and the second level together', news.length === 1 && news[0].level === 2 && news[0].milestones.join() === 'tasks10', news);
countActivity('anna', 'tasks', 1, '2026-12-12');
check('an ordinary task is no news', takeCareerNews().length === 0);
check('the CV has the days', careerOf(findBot('anna')!).milestones.map((m) => `${m.id}@${m.at}`).join() === 'tasks1@2026-12-10,tasks10@2026-12-11', careerOf(findBot('anna')!));
mergeActivity({ laptop: { anna: { total: { tasks: 89 }, days: {}, months: {}, reached: { tasks1: '2026-10-01', nonsense: '2026-01-01', tasks100: 'x' } as never } } });
const merged = careerOf(findBot('anna')!);
check('another machine\'s work counts along, the earlier day wins, nonsense is left out', merged.counts.tasks === 100 && merged.milestones.map((m) => `${m.id}@${m.at}`).join() === 'tasks1@2026-10-01,tasks10@2026-12-11,tasks100@undefined'
    && merged.machines?.join() === 'workstation,laptop' && !('nonsense' in (loadActivity().laptop.anna.reached ?? {})), merged);
mergeActivity({ laptop: { anna: { total: { tasks: 89 }, days: { '2026-12-12': { tasks: 2, facts: 1 }, '2026-12-13': { routinesFailed: 3, workMs: 9 } }, months: {} } } });
const days = careerOf(findBot('anna')!).days!;
check('the days: both machines added up, oldest first, none without finished work', days.every((d, i) => !i || days[i - 1].day < d.day)
    && JSON.stringify(days.at(-1)) === '{"day":"2026-12-12","points":17,"counts":{"tasks":3,"facts":1}}', days);
check('levels of all bots', JSON.stringify(levels()) === '{"anna":3,"bert":1}', levels());

// The review
const p = (id: Parameters<typeof periodOf>[0], d = now) => { const x = periodOf(id, d); return `${x.from} ${x.to}`; };
check('periods', p('week') === '2026-12-21 2026-12-23' && p('last_week') === '2026-12-14 2026-12-20' && p('month') === '2026-12-01 2026-12-23' && p('last_month') === '2026-11-01 2026-11-30'
    && p('year') === '2026-01-01 2026-12-23' && p('last_year') === '2025-01-01 2025-12-31', [p('week'), p('last_week'), p('last_month')]);
check('a Sunday ends its week, January looks back to December', p('week', new Date(2026, 11, 27)) === '2026-12-21 2026-12-27' && p('last_month', new Date(2027, 0, 5)) === '2026-12-01 2026-12-31');
for (const [kind, n, day] of [['tasks', 2, '2026-12-15'], ['routinesOk', 4, '2026-12-20'], ['tasks', 7, '2026-12-21'], ['tasks', 3, '2026-11-30']] as const) countActivity('bert', kind, n, day);
const week = recapOf('last_week', now);
check('last week: only its days', JSON.stringify(week.machines) === '{"workstation":{"bert":{"tasks":2,"routinesOk":4}}}' && week.reached.bert?.join() === 'tasks1' && Object.keys(week.streaks).length === 0, week);
check('this week: the milestone reached in it, the streak as it stands', recapOf('week', now).streaks.bert === 4 && recapOf('week', now).machines.workstation.bert.tasks === 7);
check('the month and the year from the months', recapOf('month', now).machines.workstation.bert.tasks === 9 && recapOf('year', now).machines.workstation.bert.tasks === 12 && recapOf('last_month', now).machines.workstation.bert.tasks === 3);
check('today is in this week', Object.keys((countActivity('bert', 'facts', 1, today()), recapOf('week')).machines.workstation.bert).includes('facts'));
check('frames', checkClientFrame({ type: 'recap_get', period: 'last_week' }).ok && !checkClientFrame({ type: 'recap_get', period: 'decade' }).ok && checkClientFrame({ type: 'careers_get' }).ok);

fs.rmSync(dir, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('All passed');
