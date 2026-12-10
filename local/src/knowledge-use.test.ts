// Tests for counting which bot read which fact:  node local/src/knowledge-use.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-knowledge-use-'));
process.env.ROUTINES_FILE ??= 'off';
// Folder knowledge is written into the working folder: never the real repository
const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-knowledge-use-folder-'));
process.env.ALLOWED_ROOTS = repo;
const bots = await import('./bots.ts');
const k = await import('./knowledge.ts');
const u = await import('./knowledge-use.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const anna = bots.saveBot({ id: 'anna', name: 'Anna', role: '', folder: repo, model: 'default', tone: '', avatar: '', approval: 'never', machine: '' });
const own = { scope: 'bot' as const, key: 'anna' };
const folder = { scope: 'folder' as const, key: k.folderKey(repo) };
k.saveFact(folder, { name: 'deploy', description: 'Deploy', type: 'note', text: 'Via git.' });

check('nothing read yet', u.useOf(own, 'tea') === undefined);
u.recordUse(own, 'tea', 'anna', 'anna', new Date('2026-12-01T08:00:00Z'));
u.recordUse(own, 'tea', 'bert', 'g:team', new Date('2026-12-02T08:00:00Z'));
u.recordUse(own, 'tea', 'anna', 'anna~c1', new Date('2026-12-03T08:00:00Z'));
const use = u.useOf(own, 'tea')!;
check('count, last and per bot', use.count === 3 && use.last === '2026-12-03T08:00:00.000Z' && use.bots.anna === 2 && use.bots.bert === 1, use);
check('latest reads newest first, with the chat', use.recent[0].chatId === 'anna~c1' && use.recent.length === 3, use.recent);
for (let i = 0; i < 12; i++) u.recordUse(own, 'tea', 'anna', 'anna', new Date(Date.UTC(2026, 11, 4, i)));
check('only the latest reads are kept', u.useOf(own, 'tea')!.recent.length === u.RECENT && u.useOf(own, 'tea')!.count === 15, u.useOf(own, 'tea')!.recent.length);
check('all counts by fact key', u.allUse()[k.factKey(own, 'tea')]?.count === 15);

u.moveUse(own, 'tea', 'green-tea');
check('a renamed fact keeps its count', u.useOf(own, 'tea') === undefined && u.useOf(own, 'green-tea')?.count === 15);
u.forgetUse(own, 'green-tea');
check('a deleted fact loses it', u.useOf(own, 'green-tea') === undefined);

const file = path.join(repo, 'knowledge', 'deploy.md');
check('a fact file of the folder', JSON.stringify(u.factOfPath(anna, file)) === JSON.stringify({ location: folder, name: 'deploy' }), u.factOfPath(anna, file));
check('with the other kind of slash and upper case', u.factOfPath(anna, (process.platform === 'win32' ? file.replace(/\\/g, '/') : file).toUpperCase().replace(/DEPLOY\.MD$/, 'deploy.md'))?.name === 'deploy'
    || process.platform !== 'win32');
check('relative to the working folder', u.factOfPath(anna, 'knowledge/deploy.md')?.name === 'deploy');
check('not the index, not another file, not a missing fact', u.factOfPath(anna, path.join(repo, 'knowledge', 'INDEX.md')) === null
    && u.factOfPath(anna, path.join(repo, 'README.md')) === null && u.factOfPath(anna, path.join(repo, 'knowledge', 'nothing.md')) === null
    && u.factOfPath(anna, '') === null);

fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
fs.rmSync(repo, { recursive: true, force: true });
console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
