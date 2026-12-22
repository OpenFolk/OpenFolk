// Tests for a routine's check:  node local/src/routine-check.test.ts
// Exit 0 runs with the output, exit 1 skips, another code or a timeout is an error; the check is kept through saves
// that do not name it (active switch, a bot's set_routine) and removed with ''; a skipped run is recorded as such.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-check-'));
process.env.ROUTINES_FILE ??= 'off';
const { runCheck } = await import('./routine-check.ts');
const { loadRoutines, runChecked, saveRoutine } = await import('./routines.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const cwd = os.tmpdir();
const node = (code: string) => `node -e "${code}"`;

const yes = await runCheck(node("console.log('new: 1.2.3'); process.exit(0)"), cwd);
check('exit 0: run, with the output', 'run' in yes && yes.run && yes.output === 'new: 1.2.3', yes);
const no = await runCheck(node("console.log('all current'); process.exit(1)"), cwd);
check('exit 1: no run, with the output', 'run' in no && !no.run && no.output === 'all current', no);
const bad = await runCheck(node("console.error('boom'); process.exit(2)"), cwd);
check('another code: an error with stderr', 'error' in bad && bad.error.includes('2') && bad.error.includes('boom'), bad);
const slow = await runCheck(node('setTimeout(() => {}, 10000)'), cwd, 500);
check('a timeout is an error', 'error' in slow && slow.error.includes('timed out'), slow);
const env = { ...process.env, CHECK_API_KEY: 'from-the-vault' };
const withEnv = await runCheck(node("console.log(process.env.CHECK_API_KEY || 'missing')"), cwd, 5000, env);
check('the environment given (the bot\'s vault) reaches the check', 'run' in withEnv && withEnv.output === 'from-the-vault', withEnv);

const r = saveRoutine({ id: '', botId: 'ada', name: 'Updates', cron: '30 6 * * *', prompt: 'Update.', enabled: true, check: '  node check.mjs ' });
check('the check is saved trimmed', r.check === 'node check.mjs', r.check);
const toggled = saveRoutine({ id: r.id, botId: 'ada', name: 'Updates', cron: '30 6 * * *', prompt: 'Update.', enabled: false });
check('a save without it keeps it', toggled.check === 'node check.mjs', toggled.check);
const cleared = saveRoutine({ id: r.id, botId: 'ada', name: 'Updates', cron: '30 6 * * *', prompt: 'Update.', enabled: true, check: '' });
check("'' removes it", cleared.check === undefined, cleared.check);

runChecked(r.id, '2026-12-05T05:30:00.000Z', 'skipped', 'all current');
const after = loadRoutines().find((x) => x.id === r.id)!;
check('a skipped run is recorded, with what the check said', after.lastStatus === 'skipped' && after.runs?.[0].status === 'skipped' && after.runs[0].note === 'all current' && !!after.runs[0].end, after.runs?.[0]);
runChecked(r.id, '2026-12-06T05:30:00.000Z', 'error', 'check exited with 2');
const failed = loadRoutines().find((x) => x.id === r.id)!;
check('a failed check is an error run', failed.lastStatus === 'error' && failed.runs?.[0].error === 'check exited with 2', failed.runs?.[0]);

// the note when the check finds nothing (notifySkipped): off by default, kept through saves that do not name it
check('no note by default', !failed.notifySkipped, failed.notifySkipped);
const noting = saveRoutine({ id: r.id, botId: 'ada', name: 'Updates', cron: '30 6 * * *', prompt: 'Update.', enabled: true, notifySkipped: true });
const kept = saveRoutine({ id: r.id, botId: 'ada', name: 'Updates', cron: '30 6 * * *', prompt: 'Update.', enabled: false });
check('the note is switched on and kept', noting.notifySkipped === true && kept.notifySkipped === true, kept.notifySkipped);
const silent = saveRoutine({ id: r.id, botId: 'ada', name: 'Updates', cron: '30 6 * * *', prompt: 'Update.', enabled: true, notifySkipped: false });
check('false switches it off', silent.notifySkipped === undefined, silent.notifySkipped);

if (failures) process.exit(1);
