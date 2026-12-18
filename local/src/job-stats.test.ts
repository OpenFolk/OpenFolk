// Tests for the job counts of the team map (job-stats.ts):
//   node local/src/job-stats.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-job-stats-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const { countJob, jobStats } = await import('./job-stats.ts');
const { addJob } = await import('./jobs.ts');
const { checkClientFrame } = await import('./frames.ts');

const day = (d: string) => new Date(`${d}T12:00:00Z`);
countJob('anna', 'bert', day('2026-12-06'));
countJob('anna', 'bert', day('2026-12-06'));
countJob('bert', 'anna', day('2026-12-01'));
countJob('anna', 'anna', day('2026-12-06'));
countJob('anna', 'carl', day('2026-11-01'));
const now = day('2026-12-06');
const sorted = (o: Record<string, number>) => JSON.stringify(Object.entries(o).sort());
check('per pair over 30 days; a job to itself not counted, one 35 days old not either', sorted(jobStats(30, now)) === sorted({ 'anna>bert': 2, 'bert>anna': 1 }), jobStats(30, now));
check('the last 3 days only', sorted(jobStats(3, now)) === sorted({ 'anna>bert': 2 }), jobStats(3, now));
check('a day falls away after 30 days', sorted(jobStats(30, day('2026-12-31'))) === sorted({ 'anna>bert': 2 }), jobStats(30, day('2026-12-31')));

const job = (id: string) => ({ id, from: { id, machine: 'desk', botId: 'carl', chatId: 'carl', chain: ['carl'], chats: ['carl'] }, to: { machine: 'desk', botId: 'dora', chatId: 'dora' }, text: 'x', ts: '', state: 'queued' as const, content: '', full: '' });
addJob(job('j1'));
addJob(job('j1'));
addJob(job('j2'));
check('a stored job counts once, also when stored anew', jobStats(1)['carl>dora'] === 2, jobStats(1));
check('frame: days from 1 to 30', checkClientFrame({ type: 'job_stats', days: 7 }).ok && !checkClientFrame({ type: 'job_stats', days: 31 }).ok && !checkClientFrame({ type: 'job_stats' }).ok);

fs.rmSync(dir, { recursive: true, force: true });
if (failures) process.exit(1);
