// Tests for the knowledge of all bots in a folder of the user's (MachineSettings.knowledgeFolder, knowledge.ts):
//   node local/src/knowledge-folder.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-kfolder-'));
const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-kfolder-tree-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
process.env.ALLOWED_ROOTS = tree;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const bots = await import('./bots.ts');
const store = await import('./store.ts');
const { saveMachineSettings } = await import('./machine-settings.ts');
const k = await import('./knowledge.ts');

const ALL = { scope: 'all' as const, key: '' };
const project = path.join(tree, 'apps', 'shop');
fs.mkdirSync(project, { recursive: true });
const base = { role: '', model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: '' };
const shop = bots.saveBot({ ...base, id: '', name: 'Shop', folder: project });
const top = bots.saveBot({ ...base, id: '', name: 'Top', folder: tree });
const ROOT_FOLDER = { scope: 'folder' as const, key: k.folderKey(tree) };
const fact = (name: string, text: string) => ({ name, type: 'note' as const, description: text, text });
const inRoot = (name: string) => path.join(tree, 'knowledge', `${name}.md`);

// before: all in the data folder, the top folder has knowledge of its own
k.saveFact(ALL, fact('servers', 'Staging is s2.'), '2026-12-01T00:00:00.000Z');
k.saveFact(ALL, fact('style', 'Short commits.'), '2026-12-01T00:00:00.000Z');
k.saveFact(ROOT_FOLDER, fact('style', 'Commits in English.'), '2026-12-05T00:00:00.000Z');
k.saveFact(ROOT_FOLDER, fact('azure', 'One resource.'), '2026-12-02T00:00:00.000Z');
check('without the setting: all lies in the data folder', k.allKnowledgeFolder() === '' && !fs.existsSync(inRoot('servers')) && k.readFacts(ALL).length === 2);
check('without the setting: the top bot sees its folder and all apart', k.locationsFor(bots.findBot(top.id)!).some((o) => o.scope === 'folder'));

saveMachineSettings({ knowledgeFolder: tree.replace(/\\/g, '/') });
const moved = k.moveAllKnowledge('', k.allKnowledgeFolder());
check('the folder is the knowledge folder now', path.resolve(k.allKnowledgeFolder()) === path.resolve(tree));
check('the facts move into its knowledge/, the newer state wins', moved === 1 && fs.existsSync(inRoot('servers'))
    && k.readFact(ALL, 'style')?.text === 'Commits in English.', { moved, style: k.readFact(ALL, 'style') });
check('nothing stays in the data folder', !fs.existsSync(path.join(dir, 'accounts', 'main', 'knowledge', 'all', 'servers.md')));
check('all = the folder\'s knowledge: its own facts are everyone\'s now', k.readFacts(ALL).map((f) => f.name).sort().join() === 'azure,servers,style');
check('the index beside them names every fact', ['azure', 'servers', 'style'].every((n) => fs.readFileSync(path.join(tree, 'knowledge', 'INDEX.md'), 'utf8').includes(`[${n}]`)));

const topBot = bots.findBot(top.id)!;
check('the bot right in the folder sees it once, as all', !k.locationsFor(topBot).some((o) => o.scope === 'folder') && k.sees(topBot, ROOT_FOLDER));
const idx = k.knowledgeIndex(bots.findBot(shop.id)!);
check('a bot below sees all of it, the heading names the files', idx.includes('servers') && idx.includes('azure') && idx.includes(`files in ${tree.replace(/\\/g, '/')}/knowledge/`), idx);

// saving and deleting through the folder scope is the same as through all: synced, with a tombstone
k.saveFact(ROOT_FOLDER, fact('deploy', 'Via webhook.'));
check('saved through the folder scope: synced as all', Object.keys(k.allFacts()).includes('all/deploy'), Object.keys(k.allFacts()));
k.deleteFact(ROOT_FOLDER, 'deploy');
check('deleted through the folder scope: a tombstone for the sync', Boolean(store.tombstones()['knowledge:all/deploy']) && !fs.existsSync(inRoot('deploy')));

// another machine's state arrives into the folder
const changed = k.mergeKnowledge({ 'all/vpn': { ...fact('vpn', 'WireGuard.'), updatedAt: '2026-12-07T00:00:00.000Z' }, 'all/deploy': { ...fact('deploy', 'old'), updatedAt: '2026-01-01T00:00:00.000Z' } }, store.tombstones());
check('a fact from another machine lands in the folder, a deleted one stays deleted', changed.length === 1 && fs.existsSync(inRoot('vpn')) && !fs.existsSync(inRoot('deploy')));

// other accounts and a folder that is gone keep the data folder
check('another account keeps its data folder', store.inAccount('erik', () => k.allKnowledgeFolder()) === '');
check('a folder that is gone counts as none', k.allKnowledgeFolder(path.join(tree, 'gone')) === '' && k.allKnowledgeFolder(os.tmpdir()) === '');

// back to the data folder: copies, the folder keeps its files
saveMachineSettings({ knowledgeFolder: '' });
const back = k.moveAllKnowledge(tree, '');
check('cleared: the facts come back as copies, the repo keeps its files', back === 4 && k.readFacts(ALL).length === 4 && fs.existsSync(inRoot('servers')), { back, n: k.readFacts(ALL).length });
check('cleared: the top bot sees its folder again', k.locationsFor(bots.findBot(top.id)!).some((o) => o.scope === 'folder'));

fs.rmSync(dir, { recursive: true, force: true });
fs.rmSync(tree, { recursive: true, force: true });
if (failures) process.exit(1);
