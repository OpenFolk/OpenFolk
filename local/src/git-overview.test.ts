// Tests for the overview of open repos asked in parts (RepoOverview, takeTouched):  node local/src/git-overview.test.ts
// After a tool only the repos worked in are asked; the result must be the one a full round gives. Real repos.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-git-overview-')));
process.env.DATA_DIR = path.join(tmp, 'data');
const { openRepos, RepoOverview } = await import('./git.ts');
const { markFile, namedPaths, noteRun, pathKey, takeTouched } = await import('./file-marks.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const make = (...parts: string[]) => {
    const dir = path.join(tmp, 'work', ...parts);
    fs.mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.name', 'Test');
    git(dir, 'config', 'user.email', 'test@example.org');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'start');
    git(dir, 'add', 'a.txt');
    git(dir, 'commit', '-q', '-m', 'start');
    return dir;
};
const write = (dir: string, name = 'new.txt') => fs.writeFileSync(path.join(dir, name), String(Math.random()));
const keys = (...dirs: string[]) => JSON.stringify(dirs.map(pathKey).sort());
const taken = () => JSON.stringify([...takeTouched()].sort());

try {
    const app = make('app');
    const web = make('web');
    const lib = make('lib');
    const inner = path.join(app, 'inner');
    fs.mkdirSync(inner);
    const work = path.join(tmp, 'work');
    const bots = [{ id: 'all', folder: work }, { id: 'app', folder: app }, { id: 'inner', folder: inner }, { id: 'web', folder: web }];

    // ---- which repos a tool touches
    noteRun(inner, 'inner', 100);
    check('a command: the repo its folder lives in, no other', taken() === keys(app));
    check('taken once: empty afterwards', taken() === '[]');
    markFile(path.join(lib, 'a.txt'), 'app');
    check('an edit outside the folder: the file\'s repo', taken() === keys(lib));
    noteRun(app, 'app', 10 * 60_000);
    check('a long command counts too', taken() === keys(app));
    noteRun(app, 'app', 100, web);
    check('a command that ran elsewhere: that repo too', taken() === keys(app, web));
    noteRun(app, 'app', 100, app, `git -C ../web status && cat "${lib.replace(/\\/g, '/')}/a.txt"`);
    check('a command naming other repos: those too', taken() === keys(app, web, lib));
    noteRun(work, 'all', 100, work, 'cd web && git commit -m x');
    check('a folder above the repos: only the one it changes to', taken() === keys(web));
    if (process.platform === 'win32') {
        check('Git Bash paths become drive paths', namedPaths('cd /c/www/app && ls', 'C:\\')[0] === 'c:/www/app', namedPaths('cd /c/www/app && ls', 'C:\\'));
        check('a web address is no path', !namedPaths('curl https://example.org/c/x', 'C:\\').length, namedPaths('curl https://example.org/c/x', 'C:\\'));
    }

    // ---- the overview in parts
    write(web);
    const overview = new RepoOverview();
    const full = await overview.all(bots);
    check('a full round: as openRepos()', JSON.stringify(full) === JSON.stringify(await openRepos(bots)) && Object.keys(full).join() === 'web', full);
    write(app);
    write(lib);
    let part = await overview.some([pathKey(app)]);
    check('a part: the repo asked comes in, under the bot the full round gave it', part.app?.length === 1 && part.app[0].path === '' && part.web?.length === 1, part);
    check('a repo not asked stays as it was known', !part.all, part);
    part = await overview.some([pathKey(lib)]);
    check('all asked by parts: the same text as a full round', JSON.stringify(part) === JSON.stringify(await openRepos(bots)), part);
    check('the open repos below a folder', JSON.stringify(overview.openIn(work).sort()) === keys(app, lib, web) && JSON.stringify(overview.openIn(web)) === keys(web));
    git(web, 'add', 'new.txt');
    git(web, 'commit', '-q', '-m', 'done');
    part = await overview.some([pathKey(web)]);
    check('committed: the repo and its bot go', !part.web && part.app?.length === 1, part);
    const before = JSON.stringify(part);
    check('nothing touched, or a repo nobody has listed: unchanged', JSON.stringify(await overview.some([])) === before && JSON.stringify(await overview.some([pathKey(tmp)])) === before);
    removeTree(lib);
    part = await overview.some([pathKey(lib)]);
    check('a repo deleted meanwhile goes without an error', !part.all && part.app?.length === 1, part);
    const late = make('late');
    write(late);
    check('a new repo: with the next full round', !(await overview.some([pathKey(late)])).all && (await overview.all(bots)).all?.[0]?.name === 'late');
} finally {
    removeTree(tmp);
}

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
