// Tests for the bots' numbers (activity.ts):  node local/src/activity.test.ts
// Counting per day, month and in total; the tasks of a tasks.md counted once however they were ticked, with the past
// taken over on the first look; routines, missions; and the merge between machines, where the higher number wins.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const temp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `openfolk-activity-${name}-`));
const dir = temp('data');
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = '';
const solo = temp('solo');
const shared = temp('shared');
const elsewhere = temp('elsewhere');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const { activityOf, countActivity, loadActivity, mergeActivity, noteTasks } = await import('./activity.ts');
const { tickTaskFile, today } = await import('./tasks-file.ts');
const { saveBots, findBot } = await import('./bots.ts');
const { runChecked, runFinished, runStarted, saveRoutines } = await import('./routines.ts');
const { merge, snapshot } = await import('./sync.ts');
import type { Bot, Routine } from '../../shared/protocol.ts';

const bot = (id: string, folder: string, extra: Partial<Bot> = {}) => ({ id, name: id, role: '', avatar: '', folder, model: 'default', approval: 'risky', tone: '', machine: 'workstation', updatedAt: '2026-12-01T00:00:00Z', ...extra }) as Bot;
saveBots([
    bot('solo', solo), bot('anna', shared), bot('bert', shared, { conversations: [{ id: 'c1', title: 'B', task: '#2', createdAt: '' }] as Bot['conversations'] }),
    bot('far', elsewhere, { machine: 'laptop' }),
]);
let clock = Date.now() - 1000_000;
/** Writes a tasks.md with a time of its own, so two writes within a tick still differ. */
const write = (folder: string, text: string) => {
    const f = path.join(folder, 'tasks.md');
    fs.writeFileSync(f, text);
    clock += 1000;
    fs.utimesSync(f, new Date(clock), new Date(clock));
};
const mine = (id: string) => loadActivity().workstation?.[id];
const day = today();

// Counting
countActivity('x', 'facts', 1, '2026-12-01');
countActivity('x', 'facts', 2, '2026-12-02');
countActivity('x', 'workMs', 1500.7, '2026-12-02');
countActivity('x', 'facts', 0);
check('day, month and total', mine('x').days['2026-12-02'].facts === 2 && mine('x').months['2026-12'].facts === 3 && mine('x').total.facts === 3 && mine('x').total.workMs === 1500, mine('x'));
for (let i = 0; i < 80; i++) countActivity('long', 'jobs', 1, new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
check('old days fall away, the total stays', Object.keys(mine('long').days).length === 62 && !mine('long').days['2026-01-01'] && mine('long').total.jobs === 80 && mine('long').months['2026-01'].jobs === 31);

// Tasks: the past on the first look
fs.writeFileSync(path.join(solo, 'tasks-done.md'), '# Done\n\n## 2026-10\n\n- [x] **#1** Old ✅ 2026-10-03\n- [x] **#9** Undated\n');
write(solo, '# T\n\n## High\n\n- [ ] **#3** Open\n- [ ] **#4** Open too\n- [ ] **#5** @du For the person\n- [ ] **#6** Third\n\n## Done\n\n- [x] **#2** Recent ✅ 2026-12-01\n');
const soloBot = findBot('solo')!;
check('the first look takes the dated past, on its days', noteTasks(soloBot) === 2 && mine('solo').total.tasks === 2 && mine('solo').months['2026-10'].tasks === 1, mine('solo'));
check('a second look counts nothing', noteTasks(soloBot) === 0 && mine('solo').total.tasks === 2);
tickTaskFile(soloBot, '#3', true);
check('ticked by the backend', noteTasks(soloBot) === 1 && mine('solo').days[day].tasks === 1, mine('solo'));
tickTaskFile(soloBot, '#3', false);
noteTasks(soloBot);
tickTaskFile(soloBot, '#3', true);
check('unticked and ticked again counts once', noteTasks(soloBot) === 0 && mine('solo').total.tasks === 3, mine('solo'));
write(solo, '# T\n\n## High\n\n- [x] **#4** Open too\n- [x] **#5** @du For the person\n- [ ] **#6** Third\n\n## Done\n\n- [x] **#2** Recent ✅ 2026-12-01\n- [x] **#77** From a pull ✅ 2026-11-01\n');
check('ticked in the file itself: counted; the person\'s task and one done long ago are not', noteTasks(soloBot) === 1 && mine('solo').total.tasks === 4, mine('solo'));

// Tasks: a folder of several bots
write(shared, '# T\n\n## Open\n\n- [ ] **#1** One\n- [ ] **#2** Two\n- [ ] **#3** Three\n- [x] **#8** Past ✅ 2026-12-01\n');
const anna = findBot('anna')!;
check('several bots in a folder: the past belongs to nobody for sure', noteTasks(anna) === 0 && !mine('anna') && !mine('bert'));
write(shared, '# T\n\n## Open\n\n- [ ] **#1** One\n- [x] **#2** Two\n- [ ] **#3** Three\n');
noteTasks(anna, 'anna');
check('a task belongs to the bot whose chat worked on it', mine('bert')?.total.tasks === 1 && !mine('anna'), loadActivity().workstation);
write(shared, '# T\n\n## Open\n\n- [x] **#1** One\n- [x] **#2** Two\n- [ ] **#3** Three\n');
noteTasks(anna, 'anna');
check('else to the bot whose turn ended', mine('anna')?.total.tasks === 1);
write(shared, '# T\n\n## Open\n\n- [x] **#1** One\n- [x] **#2** Two\n- [x] **#3** Three\n');
check('ticked by hand with no bot to name: not guessed', noteTasks(anna) === 0 && mine('anna').total.tasks === 1 && mine('bert').total.tasks === 1);
write(elsewhere, '## Done\n\n- [x] **#1** One ✅ 2026-12-01\n');
check('a bot of another machine is not counted here', noteTasks(findBot('far')!) === 0 && !mine('far'));

// Routines
saveRoutines([{ id: 'r1', botId: 'anna', name: 'R', prompt: 'p', cron: '', active: true, updatedAt: '' } as unknown as Routine]);
for (const error of [undefined, undefined, 'broken', undefined]) {
    const start = `s${Math.random()}`;
    runStarted('r1', start);
    runFinished('r1', start, error ? { error } : {});
}
runChecked('r1', 'c', 'skipped', '');
check('runs with and without error, skipped ones, the streak and the best one', mine('anna').total.routinesOk === 3 && mine('anna').total.routinesFailed === 1 && mine('anna').total.routinesSkipped === 1
    && mine('anna').streak === 1 && mine('anna').bestStreak === 2, mine('anna'));

// Between machines
const other = { laptop: { solo: { total: { tasks: 10 }, days: { [day]: { tasks: 2 } }, months: {} } }, workstation: { solo: { total: { tasks: 1 }, days: {}, months: {} } } };
check('another machine\'s numbers are taken over, a lower one for this machine is not', mergeActivity(other) && mine('solo').total.tasks === 4 && activityOf('solo').tasks === 14, activityOf('solo'));
check('the same again changes nothing', !mergeActivity(other) && activityOf('solo').tasks === 14);
check('nonsense is left out', !mergeActivity({ laptop: { solo: { total: { tasks: -5, bogus: 3 }, days: { nope: { tasks: 1 } }, months: {} } } } as never) && !mergeActivity(undefined));
check('a deleted bot does not come back', !mergeActivity({ laptop: { gone: { total: { tasks: 3 }, days: {}, months: {} } } }, { 'bot:gone': '2026-12-02' }) || !loadActivity().laptop.gone);
merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], activity: { laptop: { solo: { total: { tasks: 12 }, days: {}, months: {} } } } });
check('the sync carries them; the plain configuration does not', activityOf('solo').tasks === 16 && snapshot(false).activity === undefined && !!snapshot(true).activity);

for (const d of [dir, solo, shared, elsewhere]) fs.rmSync(d, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('All passed');
