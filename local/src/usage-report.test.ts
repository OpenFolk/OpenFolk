// Tests for the usage report of get_usage and the weekly report's check:  node local/src/usage-report.test.ts
// The report names a bot's sums, sources, routines and chats by name; the week stands out only above its floor and
// half again above the four weeks before; the plan's weekly window above 80 % stands out on its own.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-usage-report-'));
process.env.ROUTINES_FILE ??= 'off';
const { recordUsage } = await import('./usage.ts');
const { usageReport, weekCompare, WEEK_FLOOR } = await import('./usage-report.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const names = { bot: (id: string) => ({ ada: 'Ada', ben: 'Ben' } as Record<string, string>)[id] ?? id, routine: (id: string) => (id === 'r1' ? 'Morning check' : id), chat: (id: string) => `Chat ${id}` };
const now = new Date('2026-12-10T09:00:00Z');
const day = (back: number) => new Date(now.getTime() - back * 86_400_000);

// Ada: steady for four weeks, five times as much in the last one (weight: output counts five times, cost where
// reported); Ben: steady throughout
for (let i = 1; i <= 35; i++) {
    recordUsage('ada', { inputTokens: i <= 7 ? 90_000 : 18_000, outputTokens: i <= 7 ? 10_000 : 2_000 }, day(i), undefined,
        { source: i % 2 ? 'routine' : 'user', chatId: 'ada', entryId: `a${i}`, routineId: i % 2 ? 'r1' : undefined, model: 'opus', tools: 2 });
    recordUsage('ben', { inputTokens: 30_000, outputTokens: 3_000 }, day(i), undefined, { source: 'user', chatId: 'ben', entryId: `b${i}`, model: 'sonnet', tools: 0 });
}

const own = usageReport({ botIds: ['ada'], month: '2026-12', names });
check('own report: the bot by name with its sums', own.includes('Ada:') && !own.includes('Ben:'), own);
check('own report: by what started the turns', /by what started them: user \d+ turns/.test(own) && own.includes('routine '));
check('own report: the routine by name', own.includes('routine "Morning check"'));
check('own report: the chat by name', own.includes('"Chat ada" (ada)'));
const all = usageReport({ botIds: null, month: '2026-12', names });
check('all bots: both, the heavier first', all.includes('Ada:') && all.includes('Ben:') && all.indexOf('Ada:') < all.indexOf('Ben:'));
check('a month without turns says so', usageReport({ botIds: ['ada'], month: '2025-01', names }).includes('No turns counted.'));
const quota = { status: 'allowed' as const, fiveHour: { utilization: 0.2 }, sevenDay: { utilization: 0.85 }, updatedAt: now.toISOString() };
check('the plan windows in the report', usageReport({ botIds: ['ada'], month: '2026-12', names, quota }).includes('week 85 %'));

const found = weekCompare(now, names, null);
check('the week: Ada stands out over months (Nov and Dec)', found.length === 1 && found[0].startsWith('Ada: weight 980,000') && found[0].includes('400 % above'), found);
check('the week: steady Ben does not', !found.some((x) => x.startsWith('Ben')));
check('the week: the quota above 80 % stands out', weekCompare(now, names, quota).some((x) => x.includes('weekly window is at 85 %')));
check('the week: the quota at 80 % does not', !weekCompare(now, names, { ...quota, sevenDay: { utilization: 0.8 } }).some((x) => x.includes('weekly window')));
// a week later Ada's rise is part of the four weeks before; without new turns nothing stands out
check('the week: nothing new, nothing stands out', weekCompare(new Date(now.getTime() + 14 * 86_400_000), names, null).length === 0);
// below the floor a rise is no finding, however steep
recordUsage('cleo', { inputTokens: WEEK_FLOOR - 1000 }, day(1), undefined, { source: 'user', chatId: 'cleo', entryId: 'c1', model: 'haiku', tools: 0 });
check('the week: below the floor no finding', !weekCompare(now, names, null).some((x) => x.startsWith('cleo')));

if (failures) {
    console.log(`\n${failures} FAILED`);
    process.exit(1);
}
console.log('\nall ok');
