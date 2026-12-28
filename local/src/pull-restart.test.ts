// Tests for the restart after a pull:  node local/src/pull-restart.test.ts
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pull-restart-'));
process.env.DATA_DIR = path.join(dir, 'data');
fs.mkdirSync(process.env.DATA_DIR);
process.env.ROUTINES_FILE ??= 'off';
const { missingPackages, pulledSince, startedAgain } = await import('./pull-restart.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: 'pipe' }).toString();
const write = (root: string, rel: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
const commit = (root: string, what: string) => { git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', what); };

const server = path.join(dir, 'server.git');
const other = path.join(dir, 'other');
const here = path.join(dir, 'here');
git(dir, 'init', '-q', '--bare', '-b', 'main', server);
git(dir, 'clone', '-q', server, other);
git(other, 'checkout', '-q', '-B', 'main');
for (const f of ['local/src/agent.ts', 'shared/protocol.ts', 'README.md']) write(other, f, 'one\n');
commit(other, 'start');
git(other, 'push', '-q', '-u', 'origin', 'main');
git(dir, 'clone', '-q', server, here);
/** The backend started now; everything in the checkout is older. */
const start = () => {
    const old = new Date(Date.now() - 3600_000);
    for (const f of ['local/src/agent.ts', 'shared/protocol.ts', 'README.md']) fs.utimesSync(path.join(here, f), old, old);
    return new Promise<number>((r) => setTimeout(() => r(Date.now()), 2100));
};
const push = (rel: string, text: string) => { write(other, rel, text); commit(other, rel); git(other, 'push', '-q'); };

let since = await start();
check('nothing happened: nothing', (await pulledSince(since, here)).length === 0);
write(here, 'local/src/agent.ts', 'edited here\n');
check('code edited here is no pull', (await pulledSince(since, here)).length === 0);
commit(here, 'own work');
check('committed here: neither', (await pulledSince(since, here)).length === 0);
git(here, 'push', '-q');
check('and pushed from here: neither', (await pulledSince(since, here)).length === 0);
git(here, 'checkout', '-q', '-b', 'side');
write(here, 'shared/protocol.ts', 'side\n');
commit(here, 'side');
git(here, 'checkout', '-q', 'main');
git(here, 'merge', '-q', '--ff-only', 'side');
check('a branch of this machine merged: neither', (await pulledSince(since, here)).length === 0);
git(here, 'push', '-q');

git(other, 'pull', '-q', '--ff-only');
since = await start();
push('README.md', 'two\n');
git(here, 'pull', '-q', '--ff-only');
check('a pull without backend code: nothing', (await pulledSince(since, here)).length === 0);
push('local/src/agent.ts', 'three\n');
git(here, 'pull', '-q', '--ff-only');
let files = await pulledSince(since, here);
check('git pull with backend code: its files', files.join() === 'local/src/agent.ts', files);
write(here, 'local/src/agent.ts', 'half-finished\n');
check('… not while one of them is being edited', (await pulledSince(since, here)).length === 0);
git(here, 'checkout', '-q', '--', 'local/src/agent.ts');
since = await start();
check('after the restart: nothing, no second one', (await pulledSince(since, here)).length === 0);
push('shared/protocol.ts', 'four\n');
git(here, 'fetch', '-q');
git(here, 'merge', '-q', '--ff-only', '@{u}');
files = await pulledSince(since, here);
check('fetched and fast-forwarded, as the backend pulls itself', files.join() === 'shared/protocol.ts', files);

// ---- Whether anything starts the backend again
const log = path.join(dir, 'local.log');
const stamp = (ms: number) => { const d = new Date(ms); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
const now = Date.now();
check('no log: started by hand', !startedAgain(now, log, {}, 7));
fs.writeFileSync(log, `${stamp(now - 7200_000)}  Start backend on DESK (node.exe)\nrelay: connected\n`);
check('the loop\'s line is of an earlier start: by hand', !startedAgain(now, log, {}, 7));
fs.appendFileSync(log, `${stamp(now - 3000)}  Start backend on DESK (node.exe)\r\n`);
check('the loop just started it: again', startedAgain(now, log, {}, 7));
check('a systemd service: again', startedAgain(now, path.join(dir, 'none'), { SYSTEMD_EXEC_PID: '7' }, 7));
check('a terminal below systemd: not', !startedAgain(now, path.join(dir, 'none'), { SYSTEMD_EXEC_PID: '3' }, 7));

// ---- Packages
write(dir, 'package-lock.json', JSON.stringify({ packages: { '': {}, 'node_modules/ws': { version: '9.0.0' }, 'node_modules/tool': { version: '2.0.0', dev: true }, 'node_modules/web-push': { version: '3.0.0' } } }));
write(dir, 'node_modules/.package-lock.json', JSON.stringify({ packages: { 'node_modules/ws': { version: '8.0.0' }, 'node_modules/web-push': { version: '3.0.0' } } }));
check('a package in another version is named, a dev tool is not', missingPackages(dir).join() === 'ws', missingPackages(dir));

await removeTree(dir);
console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
