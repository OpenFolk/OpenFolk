// Tests for the shutdown once no bot is working:  node local/src/shutdown-idle.test.ts
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-shutdown-'));
process.env.ROUTINES_FILE ??= 'off';
const { dropShutdownRequest, GIVE_UP_MS, outdated, requestShutdown, shutdownRequested, watchShutdown } = await import('./shutdown-idle.ts');

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok ? '' : ` ${JSON.stringify(detail)}`}`); if (!ok) failures++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let working = ['Mia'];
const planned: number[] = [];
const timer = watchShutdown(() => working, (s) => planned.push(s), 20, 400);
await wait(600);
check('no request: nothing planned', planned.length === 0);
requestShutdown(120);
await wait(700);
check('a bot works: waits', planned.length === 0 && shutdownRequested() !== null, planned);
working = [];
await wait(150);
working = ['Fred'];
await wait(500);
check('the next bot goes on right after: still waits', planned.length === 0, planned);
working = [];
await wait(1000);
check('all done and quiet: planned once, with the lead time', JSON.stringify(planned) === '[120]', planned);
check('request gone', shutdownRequested() === null);
working = ['Mia'];
requestShutdown(60);
check('taken back', dropShutdownRequest() && !dropShutdownRequest());
working = [];
await wait(700);
check('taken back: nothing planned', planned.length === 1, planned);
clearInterval(timer);

const now = Date.now();
const ago = (ms: number) => new Date(now - ms).toISOString();
check('counts while it is fresh', outdated(ago(60_000), now, 3_600_000) === '');
check('dropped after hours', outdated(ago(GIVE_UP_MS + 1000), now, 10 * GIVE_UP_MS) !== '');
check('dropped when the machine was off since', outdated(ago(60_000), now, 30_000).includes('started'));

const cli = (...args: string[]) => execFileSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'request-shutdown.ts'), ...args], { encoding: 'utf8', env: process.env });
cli('--in=90', '--only-on=some-other-machine');
check('command: nothing on another machine', shutdownRequested() === null);
cli('--in=90', `--only-on=${os.hostname().toUpperCase()}`);
check('command: leaves the request', shutdownRequested()?.inSeconds === 90, shutdownRequested());
cli('--cancel');
check('command: takes it back', shutdownRequested() === null);

fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
