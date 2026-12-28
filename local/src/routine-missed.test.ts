// Tests for missed and failed runs of a routine:  node local/src/routine-missed.test.ts
// A run missed while the backend did not run is made up for once, the same day, only where the routine asks for it
// (catchUp) and the next run is further away; otherwise it is noted as missed. A failed run is tried once more with
// `retry`, never a third time, not when the user stopped it or another run came in between. Both survive routines.md
// and set_routine.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mock } from 'node:test';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-missed-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-missed-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { loadRoutines, missedRun, saveRoutine, saveRoutines } = await import('./routines.ts');
const { BotManager, routineTiming } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { checkClientFrame } = await import('./frames.ts');
const { renderRoutinesFile, takeRoutinesFile } = await import('./routines-file.ts');
const { saveMachineSettings } = await import('./machine-settings.ts');
const { canShutdown } = await import('./shutdown.ts');
type Routine = import('../../shared/protocol.ts').Routine;

// the end of a run the machine was woken for shuts it down: never the one running this test
saveMachineSettings({ shutdown: false });
if (canShutdown()) throw new Error('this test could shut the machine down');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const until = async (test: () => boolean) => { for (let i = 0; i < 100 && !test(); i++) await wait(50); };

const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus', machine: 'workstation' });
// lives on another machine: arrived by the sync, not saved here
bots.saveBots([...bots.loadBots(), { ...ada, id: 'bert', name: 'Bert', machine: 'laptop' }]);

// ---- what was missed (Friday 2026-12-25, local time)
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
const make = (cron: string, last: Date, extra: Partial<Routine> = {}): Routine =>
    ({ id: 'x', botId: 'ada', name: 'X', cron, prompt: 'x', enabled: true, catchUp: true, lastRun: last.toISOString(), updatedAt: last.toISOString(), ...extra });
const morning = make('30 6 * * *', at(24, 6, 30));
const m1 = missedRun(morning, at(25, 7, 2));
check('6:30 missed, on at 7:02: made up for', m1?.action === 'run' && m1.count === 1 && m1.at.getTime() === at(25, 6, 30).getTime(), m1);
check('without catchUp: only recorded', missedRun({ ...morning, catchUp: undefined }, at(25, 7, 2))?.action === 'record');
check('it ran: nothing missed', missedRun(make('30 6 * * *', at(25, 6, 30)), at(25, 7, 2)) === null);
check('the current minute is the scheduler\'s', missedRun(make('0 7 * * *', at(24, 7)), at(25, 7, 0)) === null);
check('changed after the due time: not missed', missedRun({ ...morning, updatedAt: at(25, 6, 45).toISOString() }, at(25, 7, 2)) === null);
check('paused or waiting for approval: nothing', missedRun({ ...morning, enabled: false }, at(25, 7, 2)) === null && missedRun({ ...morning, pending: 'new' }, at(25, 7, 2)) === null);
check('no schedule: nothing', missedRun({ ...morning, cron: '' }, at(25, 7, 2)) === null);
const evening = missedRun(make('0 21 * * *', at(23, 21)), at(25, 7));
check('missed the evening before: recorded, never made up for the next morning', evening?.action === 'record' && evening.count === 1, evening);
const away = missedRun(make('30 6 * * *', at(21, 6, 30)), at(25, 7, 2));
check('days away: made up for once, all counted', away?.action === 'run' && away.count === 4, away);
check('hourly, the next one nearer: neither run nor recorded', missedRun(make('0 * * * *', at(25, 3)), at(25, 7, 50)) === null);
const late = missedRun(make('0 8 * * *', at(24, 8)), at(25, 22));
check('nearer to the next run than to the missed one: recorded', late?.action === 'record', late);

// ---- the backend after its start
type Result = { text: string; tools: unknown[]; attachments: never[]; durationMs: number; costUsd: number; error?: string; stopped?: boolean };
type Inner = {
    updateAgents: (o: string[]) => void; checkMissed: (now?: Date) => void; runRoutine: (r: unknown, hook?: unknown) => void; toolHost: unknown; closing: boolean;
    wakeRoutines: Set<string>;
    startTurn: (bot: { id: string }, spec: Record<string, unknown>, onDone?: (e: Result) => void) => void;
};
const m = new BotManager(() => undefined) as unknown as Inner;
const turns: { spec: Record<string, unknown>; onDone?: (e: Result) => void }[] = [];
m.startTurn = (_bot, spec, onDone) => { turns.push({ spec, onDone }); };
const done = (extra: Partial<Result> = {}): Result => ({ text: 'x', tools: [], attachments: [], durationMs: 1, costUsd: 0, ...extra });
const routine = (id: string) => loadRoutines().find((r) => r.id === id)!;

// noon today, so "the same day" holds whenever the test runs; the clock stands there too, because a run stamps the real
// time and one before 11 would leave the 11 o'clock run due at the second look
const noon = new Date(); noon.setHours(12, 0, 0, 0);
const before = new Date(noon.getTime() - 20 * 3600_000).toISOString();
const daily = (id: string, extra: Partial<Routine> = {}): Routine => ({ id, botId: 'ada', name: id, cron: '0 11 * * *', prompt: `Do ${id}.`, enabled: true, lastRun: before, lastStatus: 'ok', updatedAt: before, ...extra });
saveRoutines([daily('late', { catchUp: true }), daily('noted'), daily('elsewhere', { botId: 'bert', catchUp: true }), daily('woken', { catchUp: true })]);
m.wakeRoutines.add('woken');
m.updateAgents(['workstation']);
mock.timers.enable({ apis: ['Date'], now: noon });
m.checkMissed(noon);
check('only the routine that asks for it runs, on this machine, not the one the relay woke it for', turns.length === 1 && turns[0].spec.routineId === 'late', turns.map((x) => x.spec.routineId));
check('the bot learns that it is late', /made up for|nachgeholt/.test(String(turns[0].spec.content)) && !/made up for|nachgeholt/.test(String(turns[0].spec.text)), turns[0].spec.content);
check('the run names the time it was due', new Date(routine('late').runs?.[0].dueAt ?? 0).getHours() === 11, routine('late').runs);
check('the other is noted as missed, its last result stays', routine('noted').runs?.[0].status === 'missed' && routine('noted').lastStatus === 'ok' && routine('noted').lastRun === before, routine('noted'));
turns[0].onDone?.(done());
m.checkMissed(noon);
check('a second look does nothing', turns.length === 1 && routine('noted').runs?.length === 1 && routine('late').runs?.length === 1);
mock.timers.reset();
m.wakeRoutines.clear();

// ---- a second try
routineTiming.retryMs = 100;
saveRoutines([daily('again', { retry: true }), daily('once'), daily('stopped', { retry: true }), daily('between', { retry: true })]);
turns.length = 0;
m.wakeRoutines.add('again');
m.runRoutine(routine('again'));
turns[0].onDone?.(done({ error: 'network gone' }));
check('until the second try the machine woken for it stays on', m.wakeRoutines.has('again'));
await until(() => turns.length > 1);
check('a failed run is tried again, told why', turns.length === 2 && /network gone/.test(String(turns[1].spec.content)), turns[1]?.spec.content);
check('… marked as the second try', routine('again').runs?.[0].retry === true && !routine('again').runs?.[1].retry, routine('again').runs);
turns[1].onDone?.(done({ error: 'network gone' }));
await wait(250);
check('never a third time, then the machine may go', turns.length === 2 && !m.wakeRoutines.has('again'));

turns.length = 0;
m.runRoutine(routine('once'));
turns[0].onDone?.(done({ error: 'x' }));
m.runRoutine(routine('stopped'));
turns[1].onDone?.(done({ error: 'Interrupted', stopped: true }));
await wait(250);
check('without retry, or stopped by the user: no second try', turns.length === 2, turns.length);

turns.length = 0;
m.runRoutine(routine('between'));
turns[0].onDone?.(done({ error: 'x' }));
await wait(5);
m.runRoutine(routine('between'));
turns[1].onDone?.(done());
await wait(250);
check('another run came in between: no second try', turns.length === 2, turns.length);

const node = JSON.stringify(process.execPath);
saveRoutines([daily('command', { retry: true, commandOnly: true, prompt: '', check: `${node} -e "process.exit(3)"` })]);
turns.length = 0;
m.runRoutine(routine('command'));
await until(() => (routine('command').runs?.length ?? 0) > 1);
check('a command that fails is run again too, without a model', routine('command').runs?.length === 2 && routine('command').runs![0].retry === true && turns.length === 0, routine('command').runs);

// ---- kept, in the file, by the tool
const input = { id: '', botId: 'ada', name: 'Report', cron: '0 8 * * *', prompt: 'Report.', enabled: true };
const saved = saveRoutine({ ...input, catchUp: true, retry: true });
const kept = saveRoutine({ ...input, id: saved.id, enabled: false });
check('a save without the fields keeps them', kept.catchUp === true && kept.retry === true, kept);
check('off by default', !saveRoutine({ ...input, name: 'Plain' }).catchUp);
check('frame routine_save with the fields passes', checkClientFrame({ type: 'routine_save', routine: { ...input, catchUp: true, retry: true } }).ok);
for (const lang of ['de', 'en'] as const) {
    const text = renderRoutinesFile([kept], [ada], lang);
    const back = takeRoutinesFile(text, [kept], [ada]);
    check(`routines.md (${lang}): both lines, read back unchanged`, /- (Nachholen: ja|Catch up: yes)/.test(text) && /- (Wiederholen: ja|Retry: yes)/.test(text)
        && !back.problems.length && back.routines[0].catchUp === true && back.routines[0].retry === true && back.routines[0].updatedAt === kept.updatedAt, back);
}
const tools = botTools({ bot: ada, currentTurn: { chatId: 'ada' } } as never, m.toolHost as never);
const run = async (name: string, args: Record<string, unknown>) => {
    const x = await tools.find((t) => t.name === name)!.handler(args as never, undefined);
    return { text: (x.content[0] as { text: string }).text, error: x.isError === true };
};
const s1 = await run('set_routine', { name: 'Report', catch_up: false, retry: false });
check('set_routine switches both off', !s1.error && !routine(saved.id).catchUp && !routine(saved.id).retry, s1);
const s2 = await run('set_routine', { name: 'Report', catch_up: true });
check('… and on, list_routines says so', !s2.error && routine(saved.id).catchUp === true && (await run('list_routines', {})).text.includes('catches up missed runs'), s2);

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
