// Fetching an engine that is not among the dependencies: downloaded, checked against its hash, unpacked, old versions gone.
//   node local/src/engine-install.test.ts
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { enginePackage, fetchable, fetchedPackage, fetchPackage, pinned } from './engine-install.ts';
import { removeTree } from './remove-tree.ts';

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-engine-install-'));
// An npm archive: everything under "package/"
const source = path.join(work, 'source', 'package');
fs.mkdirSync(path.join(source, 'bin'), { recursive: true });
fs.writeFileSync(path.join(source, 'package.json'), '{"name":"@test/engine","version":"2.0.0"}');
fs.writeFileSync(path.join(source, 'bin', 'engine'), 'x'.repeat(300_000));
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
execFileSync(tar, ['-czf', path.join(work, 'engine.tgz'), '-C', path.join(work, 'source'), 'package']);
const archive = fs.readFileSync(path.join(work, 'engine.tgz'));
const integrity = `sha512-${createHash('sha512').update(archive).digest('base64')}`;

let requests = 0;
const server = http.createServer((req, res) => {
    requests++;
    if (req.url !== '/engine.tgz') return void res.writeHead(404).end();
    res.writeHead(200, { 'content-length': archive.length });
    res.end(archive);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/engine.tgz`;

// With the network Node's report looks up the host name of every open connection and blocks the process meanwhile: the
// backend of the Mac app stood still for 35 seconds after every start.
const report = process.report as typeof process.report & { excludeNetwork?: boolean };
const getReport = report.getReport;
const excluded = report.excludeNetwork;
const asked: (boolean | undefined)[] = [];
report.getReport = ((...a: []) => { asked.push(report.excludeNetwork); return getReport.apply(report, a); }) as typeof getReport;
enginePackage('copilot');
enginePackage('opencode');
report.getReport = getReport;
check('the package name never asks for a report with the network, and off Linux for none',
    process.platform === 'linux' ? asked.length === 2 && asked.every((x) => x === true) : asked.length === 0, asked);
check('… and leaves the setting as it was', report.excludeNetwork === excluded, report.excludeNetwork);

const dir = path.join(work, 'engines');
const base = path.join(dir, '@test+engine');
check('never fetched: nothing there', fetchedPackage('@test/engine', dir, '2.0.0') === null);

// a version fetched before and the rest of a fetch that was cut off long ago
fs.mkdirSync(path.join(base, '1.0.0'), { recursive: true });
fs.mkdirSync(path.join(base, '.tmp-old'));
fs.utimesSync(path.join(base, '.tmp-old'), new Date(0), new Date(0));
check('an older version runs until the pinned one is there', fetchedPackage('@test/engine', dir, '2.0.0') === path.join(base, '1.0.0'));

const progress: number[] = [];
const target = await fetchPackage({ name: '@test/engine', version: '2.0.0', url, integrity }, dir, (p) => progress.push(p));
check('fetched: unpacked without the "package" folder', target === path.join(base, '2.0.0') && fs.statSync(path.join(target, 'bin', 'engine')).size === 300_000
    && fs.existsSync(path.join(target, 'package.json')), fs.existsSync(target) && fs.readdirSync(target));
check('… the progress from 0 to 100', progress[0] === 0 && progress.at(-1) === 100 && progress.every((p, i) => i === 0 || p > progress[i - 1]), progress);
check('… the older version and the leftovers are gone', fs.readdirSync(base).join() === '2.0.0', fs.readdirSync(base));
check('… and it is the one in use', fetchedPackage('@test/engine', dir, '2.0.0') === target);

const before = requests;
await fetchPackage({ name: '@test/engine', version: '2.0.0', url, integrity }, dir);
check('there already: no second download', requests === before);

// A file that is not the pinned one never reaches the folder
const wrong = await fetchPackage({ name: '@test/engine', version: '3.0.0', url, integrity: `sha512-${createHash('sha512').update('other').digest('base64')}` }, dir).then(() => null, (e: Error) => e);
check('wrong checksum: refused, nothing unpacked, the version before stays', wrong instanceof Error && wrong.message.includes('checksum') && fs.readdirSync(base).join() === '2.0.0', { wrong: wrong?.message, there: fs.readdirSync(base) });
const gone = await fetchPackage({ name: '@test/engine', version: '4.0.0', url: url.replace('engine.tgz', 'none.tgz'), integrity }, dir).then(() => null, (e: Error) => e);
check('no such file: the HTTP status as the reason, nothing left behind', gone instanceof Error && gone.message === 'HTTP 404' && fs.readdirSync(base).join() === '2.0.0', { gone: gone?.message, there: fs.readdirSync(base) });

// The repository's lockfile pins both engines for the systems OpenFolk ships for
const system = ['win32-x64', 'win32-arm64', 'darwin-x64', 'darwin-arm64', 'linux-x64', 'linux-arm64'].includes(`${process.platform}-${process.arch}`);
if (system) {
    const codex = pinned(enginePackage('codex'));
    const copilot = pinned(enginePackage('copilot'));
    const opencode = pinned(enginePackage('opencode'));
    check('lockfile: Codex, Copilot and OpenCode pinned for this system, from the npm registry with a hash',
        fetchable('codex') && fetchable('copilot') && fetchable('opencode') && [codex, copilot, opencode].every((p) => p!.url.startsWith('https://registry.npmjs.org/') && p!.integrity.startsWith('sha512-') && /^\d/.test(p!.version)), { codex, copilot, opencode });
}
check('a package the lockfile does not know: not fetchable', pinned('@test/engine') === null);

server.close();
removeTree(work);
if (failed) process.exit(1);
console.log('all tests passed');
