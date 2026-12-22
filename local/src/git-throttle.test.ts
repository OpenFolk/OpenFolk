// Tests for fewer git starts (measured on 2026-12-21: some 80 in 40 s while bots worked):  node local/src/git-throttle.test.ts
// The list of open changes keeps the main branch and the people on it for a while (a branch action forgets them), and
// a round of pulls leaves a repo fetched shortly before. Real repos: a remote and two checkouts.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// native: resolves 8.3 short names (RUNNER~1 on CI), so the path is the one git reports for the repo
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-git-throttle-')));
process.env.DATA_DIR = path.join(tmp, 'data');
const { fastForward, forgetBranchInfo, listChanges } = await import('./git.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const as = (cwd: string, who: string) => { git(cwd, 'config', 'user.name', who); git(cwd, 'config', 'user.email', `${who.toLowerCase()}@example.org`); };
const commit = (cwd: string, file: string, subject: string) => { fs.writeFileSync(path.join(cwd, file), subject); git(cwd, 'add', '.'); git(cwd, 'commit', '-q', '-m', subject); };

const remote = path.join(tmp, 'remote.git');
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
const anna = path.join(tmp, 'anna');
const ben = path.join(tmp, 'ben');
execFileSync('git', ['clone', '-q', remote, anna], { stdio: 'ignore' });
as(anna, 'Anna');
git(anna, 'checkout', '-q', '-b', 'main');
commit(anna, 'a.txt', 'start');
git(anna, 'push', '-q', '-u', 'origin', 'main');
execFileSync('git', ['clone', '-q', remote, ben], { stdio: 'ignore' });
as(ben, 'Ben');

try {
    // ---- the people on the main branch, kept for a while
    commit(ben, 'b.txt', 'ben too');
    git(ben, 'push', '-q');
    git(anna, 'pull', '-q');
    const first = (await listChanges(anna))[0];
    check('two people on main: the hint comes', first?.people === 2, first);
    // a third author now: the kept count stays until forgotten
    const cid = path.join(tmp, 'cid');
    execFileSync('git', ['clone', '-q', remote, cid], { stdio: 'ignore' });
    as(cid, 'Cid');
    commit(cid, 'c.txt', 'cid as well');
    git(cid, 'push', '-q');
    git(anna, 'pull', '-q');
    check('asked again soon: the kept count, no new git log', (await listChanges(anna))[0]?.people === 2);
    forgetBranchInfo(anna);
    check('forgotten (as after a branch action): counted anew', (await listChanges(anna))[0]?.people === 3);

    // ---- a round leaves a repo fetched shortly before
    git(ben, 'pull', '-q');
    commit(ben, 'b2.txt', 'ben again');
    git(ben, 'push', '-q');
    const fresh = await fastForward(anna);
    check('a plain pull fetches and takes the commit', 'pulled' in fresh && fresh.pulled === 1, fresh);
    commit(ben, 'b3.txt', 'ben a third time');
    git(ben, 'push', '-q');
    const round = await fastForward(anna, undefined, 5 * 60_000);
    check('within the age: no fetch, so nothing new seen', 'pulled' in round && round.pulled === 0, round);
    const push = await fastForward(anna);
    check('without an age (push, webhook, button): fetched and pulled', 'pulled' in push && push.pulled === 1, push);
} finally {
    removeTree(tmp);
}

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
