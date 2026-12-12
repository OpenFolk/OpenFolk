// Tests for the branch buttons (Bot.branches):  node local/src/git-branch.test.ts
// Real repos: a remote and two checkouts, "anna" and "ben", as two people working on the same project.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-git-branch-')));
process.env.DATA_DIR = path.join(tmp, 'data');
const { branchAction, listChanges, mainBranch } = await import('./git.ts');
const { branchAsk, branchCommand } = await import('./policy.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const as = (cwd: string, who: string) => { git(cwd, 'config', 'user.name', who); git(cwd, 'config', 'user.email', `${who.toLowerCase()}@example.org`); };
const write = (cwd: string, file: string, text: string) => fs.writeFileSync(path.join(cwd, file), text);
const commit = (cwd: string, file: string, text: string, subject: string) => { write(cwd, file, text); git(cwd, 'add', '.'); git(cwd, 'commit', '-q', '-m', subject); };
const branch = (cwd: string) => git(cwd, 'branch', '--show-current');
const remoteBranches = (cwd: string) => git(cwd, 'ls-remote', '--heads', 'origin');

const remote = path.join(tmp, 'remote.git');
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
const anna = path.join(tmp, 'anna');
const ben = path.join(tmp, 'ben');
execFileSync('git', ['clone', '-q', remote, anna], { stdio: 'ignore' });
as(anna, 'Anna Müller');
git(anna, 'checkout', '-q', '-b', 'main');
commit(anna, 'app.txt', 'one\ntwo\nthree\n', 'start');
git(anna, 'push', '-q', '-u', 'origin', 'main');
execFileSync('git', ['clone', '-q', remote, ben], { stdio: 'ignore' });
as(ben, 'Ben');
commit(ben, 'ben.txt', 'b', 'ben works on main');
git(ben, 'push', '-q');
git(anna, 'pull', '-q');

try {
    // ---- What "Open changes" says about branches
    check('main branch from origin/HEAD or main', (await mainBranch(anna)).name === 'main');
    let [repo] = await listChanges(anna);
    check('two people on main: the hint shows without branches', repo.people === 2, repo.people);
    check('without branches no main branch in the list', repo.main === undefined);
    [repo] = await listChanges(anna, true);
    check('with branches the main branch is named', repo.main === 'main', repo.main);

    // ---- A branch of one's own, open changes go along
    write(anna, 'app.txt', 'one\ntwo anna\nthree\n');
    let r = await branchAction(anna, '', 'create', 'Neuer Filter für Rechnungen');
    check('create: ok', r.ok, r);
    check('create: name of person and topic', branch(anna) === 'anna-muller/neuer-filter-fur-rechnungen', branch(anna));
    check('create: open changes came along', git(anna, 'status', '--porcelain').includes('app.txt'));
    let tracked = '';
    try { tracked = git(anna, 'rev-parse', '--abbrev-ref', '@{u}'); } catch { /* no upstream */ }
    check('create: no upstream, the first push makes its own', tracked === '', tracked);
    const twice = await branchAction(anna, '', 'create', 'Neuer Filter für Rechnungen').then(() => 'no error', (e: Error) => e.message);
    check('create: the same branch twice is refused', /exists|gibt es schon/.test(twice), twice);
    const slash = await branchAction(ben, '', 'create', 'fix/login').then((x) => x, (e: Error) => ({ ok: false, message: e.message }));
    check('create: a name with a slash is taken as given', slash.ok && branch(ben) === 'fix/login', branch(ben));
    git(ben, 'switch', '-q', 'main');

    // ---- Merging needs a clean tree
    const dirty = await branchAction(anna, '', 'merge').then(() => 'merged', (e: Error) => e.message);
    check('merge with open changes is refused', /Commit|Committe/.test(dirty), dirty);
    git(anna, 'commit', '-q', '-am', 'anna changes line two');
    [repo] = await listChanges(anna, true);
    check('branch: one commit ahead of main', repo.aheadMain === 1 && repo.behindMain === 0, repo);

    // ---- Catching up with main while ben pushes on main
    commit(ben, 'ben2.txt', 'c', 'ben again');
    git(ben, 'push', '-q');
    r = await branchAction(anna, '', 'update');
    check('update: main merged into the branch', r.ok && fs.existsSync(path.join(anna, 'ben2.txt')), r);
    r = await branchAction(anna, '', 'update');
    check('update twice: nothing new', r.ok && /already has|hat schon/.test(r.message), r);

    // ---- A conflict is undone, nothing half stays
    git(ben, 'pull', '-q');
    commit(ben, 'app.txt', 'one\ntwo ben\nthree\n', 'ben changes line two');
    git(ben, 'push', '-q');
    r = await branchAction(anna, '', 'update');
    check('update with conflict: reported', !r.ok && r.conflict === true, r);
    check('update with conflict: merge undone', git(anna, 'status', '--porcelain') === '' && !fs.existsSync(path.join(anna, '.git', 'MERGE_HEAD')));
    r = await branchAction(anna, '', 'merge');
    check('merge with conflict: reported, back on the branch', !r.ok && r.conflict === true && branch(anna).startsWith('anna-muller/'), { r, b: branch(anna) });
    check('merge with conflict: main unchanged here', git(anna, 'log', '-1', '--format=%s', 'main') !== 'Merge');

    // the conflict resolved by hand (what the bot does), then the merge goes through
    try { git(anna, 'merge', '-q', 'origin/main'); } catch { /* conflict expected */ }
    write(anna, 'app.txt', 'one\ntwo anna and ben\nthree\n');
    git(anna, 'commit', '-q', '-am', 'resolved');
    const name = branch(anna);
    git(anna, 'push', '-q', '-u', 'origin', 'HEAD');
    check('the pushed branch is on the server', remoteBranches(anna).includes(name));
    r = await branchAction(anna, '', 'merge');
    check('merge: ok', r.ok, r);
    check('merge: on main afterwards', branch(anna) === 'main');
    check('merge: main on the server has the work', git(anna, 'show', 'origin/main:app.txt').includes('anna and ben'));
    check('merge: branch deleted here', !git(anna, 'branch', '--list', name));
    check('merge: branch deleted on the server', !remoteBranches(anna).includes(name));

    // ---- Back to main and discarding
    r = await branchAction(anna, '', 'create', 'probe');
    commit(anna, 'probe.txt', 'p', 'probe');
    r = await branchAction(anna, '', 'leave');
    check('leave: back on main, the branch stays', r.ok && branch(anna) === 'main' && !!git(anna, 'branch', '--list', 'anna-muller/probe'), r);
    git(anna, 'switch', '-q', 'anna-muller/probe');
    r = await branchAction(anna, '', 'discard');
    check('discard: branch gone, on main', r.ok && branch(anna) === 'main' && !git(anna, 'branch', '--list', 'anna-muller/probe'), r);
    const onMain = await branchAction(anna, '', 'discard').then(() => 'discarded', (e: Error) => e.message);
    check('discard on main is refused', /not on main|nicht auf main/.test(onMain), onMain);

    // ---- The rule for the bots' own commands
    check('git switch asks', branchCommand('git switch feature'));
    check('git checkout -b asks', branchCommand('git checkout -b x'));
    check('git checkout -- file does not', !branchCommand('git checkout -- app.txt'));
    check('git merge asks', branchCommand('cd x && git merge origin/main'));
    check('git merge --abort does not', !branchCommand('git merge --abort'));
    check('git branch -D asks', branchCommand('git branch -D old'));
    check('git branch --show-current does not', !branchCommand('git branch --show-current'));
    check('git commit does not', !branchCommand('git commit -am x'));
    const cmd = { command: 'git switch main' };
    check('branchAsk: only with branches', branchAsk({}, 'Bash', cmd, 'never') === null);
    check('branchAsk: asks in "never" too', branchAsk({ branches: true }, 'Bash', cmd, 'never')?.ask === true);
    check('branchAsk: "read" stays with its own refusal', branchAsk({ branches: true }, 'Bash', cmd, 'read') === null);
    check('branchAsk: other tools untouched', branchAsk({ branches: true }, 'Write', cmd, 'never') === null);
} finally {
    removeTree(tmp);
}

if (failures) {
    console.log(`\n${failures} check(s) FAILED`);
    process.exit(1);
}
console.log('\nall checks ok');
