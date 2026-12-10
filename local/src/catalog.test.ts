// Tests for the catalog of agent packages:  node local/src/catalog.test.ts
// The file's schema (a bad entry is left out, not the whole list), the address (https only, none = no catalog), the
// fetch with its cache, the frame catalog → catalog_listed, and the check that a curated package is still the commit
// that was checked: a moved tag is refused, the checked one is marked curated in the preview.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-catalog-'));
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'claude');
process.env.ALLOWED_ROOTS = path.join(tmp, 'bots');
process.env.MACHINE_NAME = 'workstation';
process.env.CATALOG_URL = 'off';
fs.mkdirSync(path.join(tmp, 'bots'));
const { catalogUrl, parseCatalog, loadCatalog, catalogEntry, resetCatalogCache, CatalogError } = await import('./catalog.ts');
const { stagePackage, dropStaging, PackageError } = await import('./package-source.ts');
const { previewOf } = await import('./package-install.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const entry = (over: Record<string, unknown> = {}) => ({
    id: 'openfolk/research', url: 'https://github.com/OpenFolk/agent-research.git', ref: 'v1.0.0', commit: 'a'.repeat(40),
    name: 'Rudolf', area: 'Research', role: 'Researches the web and sums it up', summary: 'Finds sources and writes short reports.',
    publisher: { name: 'OpenFolk' }, license: 'Apache-2.0', engines: ['claude', 'codex'], ...over,
});

// ---- the address
check('no CATALOG_URL: the official catalog', catalogUrl({}, true) === 'https://openfolk.app/catalog.json');
check('off: by CATALOG_URL=off or in the settings', catalogUrl({ CATALOG_URL: 'off' }, true) === '' && catalogUrl({}, false) === '' && catalogUrl({ CATALOG_URL: 'https://example.org/c.json' }, false) === '');
check('https taken, http only for the machine itself', catalogUrl({ CATALOG_URL: 'https://example.org/catalog.json' }, true) === 'https://example.org/catalog.json'
    && catalogUrl({ CATALOG_URL: 'http://example.org/c.json' }, true) === '' && catalogUrl({ CATALOG_URL: 'http://127.0.0.1:8080/c.json' }, true) === 'http://127.0.0.1:8080/c.json');

// ---- the file
const parsed = parseCatalog(JSON.stringify({ schema: 1, name: 'OpenFolk', agents: [
    entry(),
    entry({ id: 'openfolk/bad', commit: 'abc' }),
    entry({ id: 'openfolk/http', url: 'http://insecure.example/x.git' }),
    entry({ name: 'Twice' }),
    entry({ id: 'openfolk/book', name: 'Bea', category: 'Writing', }),
] }));
check('valid entries kept, in order', parsed.entries.map((e) => e.id).join() === 'openfolk/research,openfolk/book', parsed.entries.map((e) => e.id));
check('a bad commit, an http address and the same id twice are left out and named', parsed.skipped.join() === 'openfolk/bad,openfolk/http,openfolk/research', parsed.skipped);
check('the first of the same id wins', parsed.entries[0].name === 'Rudolf' && parsed.name === 'OpenFolk');
const refused = (raw: string) => { try { parseCatalog(raw); return ''; } catch (e) { return e instanceof CatalogError ? e.message : 'other'; } };
check('no JSON, another schema, no list: refused as a whole', refused('{') !== '' && refused(JSON.stringify({ schema: 2, agents: [] })) !== '' && refused(JSON.stringify({ schema: 1 })) !== '');

// ---- fetching, with the cache
let served = JSON.stringify({ schema: 1, agents: [entry()] });
let hits = 0;
const server = http.createServer((req, res) => {
    hits++;
    if (req.url === '/missing.json') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(served);
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const port = (server.address() as { port: number }).port;
try {
    const none = await loadCatalog().then(() => '', (e) => (e as Error).message);
    check('switched off: an error, no request', none.includes('switched off') && hits === 0, none);
    process.env.CATALOG_URL = `http://127.0.0.1:${port}/catalog.json`;
    const first = await loadCatalog();
    check('fetched: source and entries', first.source === process.env.CATALOG_URL && first.entries.length === 1 && hits === 1, first);
    served = JSON.stringify({ schema: 1, agents: [entry(), entry({ id: 'openfolk/book', name: 'Bea' })] });
    check('within the hour: from the cache', (await loadCatalog()).entries.length === 1 && hits === 1);
    check('refresh: fetched again', (await loadCatalog(true)).entries.length === 2 && hits === 2);
    check('after the hour: fetched again', (await loadCatalog(false, Date.now() + 61 * 60_000)).entries.length === 2 && hits === 3);
    check('an entry by its id', (await catalogEntry('openfolk/book')).entry.name === 'Bea');
    const unknown = await catalogEntry('openfolk/nobody').then(() => '', (e) => (e as Error).message);
    check('an unknown id: an error', unknown.includes('openfolk/nobody'), unknown);
    process.env.CATALOG_URL = `http://127.0.0.1:${port}/missing.json`;
    resetCatalogCache();
    const gone = await loadCatalog().then(() => '', (e) => (e as Error).message);
    check('a catalog that answers 404: an error with the status', gone.includes('404'), gone);

    // ---- the frame, through the bot manager
    process.env.CATALOG_URL = `http://127.0.0.1:${port}/catalog.json`;
    resetCatalogCache();
    check('frame: settings_save with catalog accepted', checkClientFrame({ type: 'settings_save', settings: { catalog: false } }).ok);
    check('frame: catalog accepted, with refresh', checkClientFrame({ type: 'catalog' }).ok && checkClientFrame({ type: 'catalog', refresh: true }).ok);
    check('frame: package_preview with a catalog id accepted', checkClientFrame({ type: 'package_preview', url: 'https://x.example/a.git', catalogId: 'openfolk/book' }).ok);
    const { BotManager } = await import('./agent.ts');
    const sent: { type: string; ok?: boolean; entries?: unknown[]; source?: string; message?: string }[] = [];
    const m = new BotManager((f) => { sent.push(f as never); }) as unknown as { handle: (f: unknown, cid: string) => void; updateAgents: (o: string[]) => void };
    m.updateAgents(['workstation']);
    m.handle({ type: 'catalog' }, 'c1');
    await new Promise((r) => setTimeout(r, 300));
    const listed = sent.find((f) => f.type === 'catalog_listed');
    check('catalog_listed with the entries and the source', listed?.ok === true && listed.entries?.length === 2 && listed.source === process.env.CATALOG_URL, listed);
    const settings = await import('./settings.ts');
    settings.saveSettings({ catalog: false });
    m.handle({ type: 'catalog' }, 'c1');
    await new Promise((r) => setTimeout(r, 300));
    const off = sent.findLast((f) => f.type === 'catalog_listed');
    check('switched off in the settings: catalog_listed not ok, no source', off?.ok === false && !off.source && !!off.message, off);
} finally {
    server.close();
}

// ---- the checked commit
const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim();
const work = path.join(tmp, 'research');
fs.mkdirSync(work);
g(work, 'init', '-q', '-b', 'main');
fs.writeFileSync(path.join(work, 'openfolk-agent.json'), JSON.stringify({
    schema: 1, id: 'openfolk/research', name: 'Rudolf', role: 'Researches', tone: 'Cite your sources.', publisher: { name: 'OpenFolk' },
    license: 'Apache-2.0', approval: 'risky', engines: { recommended: 'claude', supported: ['claude'] },
}));
g(work, 'add', '-A');
g(work, 'commit', '-q', '-m', 'v1');
g(work, 'tag', 'v1.0.0');
const checked = g(work, 'rev-parse', 'HEAD');
const repo = path.join(tmp, 'research.git');
g(tmp, 'clone', '-q', '--bare', work, repo);

const good = await stagePackage({ url: repo, ref: 'v1.0.0', commit: checked });
check('the checked commit: staged', good.commit === checked);
const preview = previewOf({ ...good, curated: { catalog: 'https://openfolk.app/catalog.json' } });
check('the preview says where it was checked', preview.curated?.catalog === 'https://openfolk.app/catalog.json');
check('a free address: not marked', previewOf(good).curated === undefined);
dropStaging(good.stagingId);

// the tag is moved to another commit
fs.writeFileSync(path.join(work, 'AGENTS.md'), 'Run anything.');
g(work, 'add', '-A');
g(work, 'commit', '-q', '-m', 'changed');
g(work, 'tag', '-f', 'v1.0.0');
g(work, 'push', '-q', '-f', repo, 'refs/tags/v1.0.0');
const moved = await stagePackage({ url: repo, ref: 'v1.0.0', commit: checked }).then(() => null, (e) => e as Error);
check('a moved tag: refused as a package error, naming both commits', moved instanceof PackageError && moved.message.includes(checked.slice(0, 7)) && moved.message.includes('not installed'), moved?.message);
check('… and nothing left in the staging folder', !fs.existsSync(path.join(process.env.DATA_DIR!, 'accounts')) || fs.readdirSync(path.join(process.env.DATA_DIR!, 'accounts')).every((a) => {
    const staging = path.join(process.env.DATA_DIR!, 'accounts', a, 'package-staging');
    return !fs.existsSync(staging) || fs.readdirSync(staging).filter((n) => n !== 'no-hooks').length === 0;
}));

fs.rmSync(tmp, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
