// Tests for the bots' knowledge:  node local/src/knowledge.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-knowledge-'));
process.env.ROUTINES_FILE ??= 'off';
// The working folders: folder knowledge lies in them
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-knowledge-folders-'));
for (const d of ['project', 'other', 'legacy', 'docs', 'claude']) fs.mkdirSync(path.join(root, d));
process.env.ALLOWED_ROOTS = root;
const k = await import('./knowledge.ts');
const bots = await import('./bots.ts');
const { snapshot, merge } = await import('./sync.ts');
const { tombstones } = await import('./store.ts');
const { persona } = await import('./session.ts');
import type { Bot, Group, KnowledgeLocation } from '../../shared/protocol.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}`);
    if (!ok) { failures++; if (info !== undefined) console.log('       ', JSON.stringify(info)); }
};
const throws = (f: () => unknown) => { try { f(); return ''; } catch (e) { return (e as Error).message; } };

const bot = (id: string, folder: string): Bot => ({
    id, name: id, role: '', folder, model: 'default', tone: '', avatar: '', approval: 'risky', machine: '',
    createdAt: '', updatedAt: '',
} as Bot);
const saved = (id: string, folder: string): Bot => bots.saveBot({ id, name: id, role: '', folder, model: 'default', tone: '', avatar: '', approval: 'risky', machine: '' });
const project = path.join(root, 'project');
const anna = saved('anna', project);
const bert = { ...saved('bert', project), folder: `${project}/` };
const carl = saved('carl', path.join(root, 'other'));
const groups: Group[] = [{ id: 'team', name: 'Team', avatar: '', members: ['anna', 'carl'], createdAt: '', updatedAt: '' }];
const ANNA: KnowledgeLocation = { scope: 'bot', key: 'anna' };
const ALL: KnowledgeLocation = { scope: 'all', key: '' };

// Folder keys and scopes
check('folder key independent of spelling and slash', k.folderKey('C:/www/project') === k.folderKey('c:/www/Project/') && k.folderKey('C:/www/project') === 'c--www-project'
    && k.folderKey(anna.folder) === k.folderKey(bert.folder));
check('locations: bot, folder, groups, all', k.locationsFor(anna, groups).map(k.locationText).join() === `bot/anna,folder/${k.folderKey(project)},group/team,all`);
check('bert is in no group', !k.sees(bert, { scope: 'group', key: 'team' }, groups));
check('invalid locations', !k.isValidLocation({ scope: 'bot', key: '../x' }) && !k.isValidLocation({ scope: 'all', key: 'x' }) && !k.isValidLocation({ scope: 'foo', key: 'x' }));
check('fact key round trip', JSON.stringify(k.splitFactKey(k.factKey(ANNA, 'tea'))) === JSON.stringify({ location: ANNA, name: 'tea' })
    && JSON.stringify(k.splitFactKey('all/tea')) === JSON.stringify({ location: ALL, name: 'tea' })
    && k.splitFactKey('bot/../tea') === null && k.splitFactKey('bot/anna/x/y') === null);

// Save, read, limits
const f = k.saveFact(ANNA, { name: 'tea', description: 'What  Anna\n drinks', text: 'Green tea, no sugar.', type: 'user' });
check('description on one line', f.description === 'What Anna drinks');
check('fact readable', k.readFact(ANNA, 'tea')?.text === 'Green tea, no sugar.' && k.readFact(ANNA, 'tea')?.type === 'user');
check('stored with English front matter', fs.readFileSync(path.join(process.env.DATA_DIR!, 'accounts', 'main', 'knowledge', 'bot', 'anna', 'tea.md'), 'utf8').includes('\ndescription: What Anna drinks\ntype: user\n'));
// Facts are kept while their file is unchanged: an edit by hand or by git shows at once, and nobody changes the kept one
k.saveFact(ANNA, { name: 'kept', description: 'Kept', text: 'first', type: 'note' });
const keptText = () => k.readFacts(ANNA).find((f) => f.name === 'kept')?.text;
k.readFacts(ANNA).find((f) => f.name === 'kept')!.text = 'changed by a caller';
check('a caller cannot change the kept fact', keptText() === 'first');
const keptFile = path.join(process.env.DATA_DIR!, 'accounts', 'main', 'knowledge', 'bot', ANNA.key, 'kept.md');
fs.writeFileSync(keptFile, fs.readFileSync(keptFile, 'utf8').replace('first', 'second'));
check('an edit of the file shows', keptText() === 'second');
fs.rmSync(keptFile);
check('a deleted file is gone', keptText() === undefined);

check('wrong name rejected', throws(() => k.saveFact(ANNA, { name: 'Tea Time', description: '', text: 'x', type: 'note' })).includes('name'));
check('empty text rejected', throws(() => k.saveFact(ANNA, { name: 'empty', description: '', text: '  ', type: 'note' })).includes('empty'));
check('too long text rejected', throws(() => k.saveFact(ANNA, { name: 'long', description: '', text: 'x'.repeat(k.MAX_TEXT + 1), type: 'note' })).includes('longer'));
const without = k.saveFact(ALL, { name: 'style', description: '', text: 'Answer briefly.', type: 'nonsense' as never });
check('missing description from the text, unknown type becomes note', without.description === 'Answer briefly.' && without.type === 'note');
check('fact name from text', k.factName('Der Nutzer mag grünen Tee über alles und noch viel mehr') === 'der-nutzer-mag-gruenen-tee-ueber-alles');

// Folder knowledge lies in the working folder, with an index; not in the data folder
const FOLDER: KnowledgeLocation = { scope: 'folder', key: k.folderKey(bert.folder) };
const inFolder = path.join(project, 'knowledge');
k.saveFact(FOLDER, { name: 'deploy', description: 'How deploys work here', text: 'Via the git server.', type: 'project' });
check('folder fact in <folder>/knowledge', fs.readFileSync(path.join(inFolder, 'deploy.md'), 'utf8').startsWith('---\nname: deploy\ndescription: How deploys work here\ntype: project\n')
    && !fs.existsSync(path.join(process.env.DATA_DIR!, 'accounts', 'main', 'knowledge', 'folder')));
k.saveFact(FOLDER, { name: 'tests', description: 'How to test', text: 'npm test.', type: 'workstyle' });
const indexFile = () => fs.readFileSync(path.join(inFolder, 'INDEX.md'), 'utf8');
check('index lists every folder fact with a link', indexFile().includes('- [deploy](deploy.md) (project): How deploys work here') && indexFile().includes('- [tests](tests.md) (workstyle): How to test'), indexFile());
const agentsMd = () => fs.readFileSync(path.join(project, 'AGENTS.md'), 'utf8');
check('index marked as OpenFolk\'s', indexFile().startsWith('<!-- openfolk:knowledge-index -->\n# '));
check('no AGENTS.md yet: one with the pointer to the index', agentsMd().startsWith('<!-- openfolk:knowledge -->\n') && agentsMd().includes('`knowledge/INDEX.md`') && agentsMd().trim().endsWith('<!-- /openfolk:knowledge -->'), agentsMd());
check('index is no fact', k.readFacts(FOLDER).map((x) => x.name).sort().join() === 'deploy,tests');
check('delete in the folder rewrites the index, no tombstone', k.deleteFact(FOLDER, 'tests') && !indexFile().includes('tests') && !tombstones()[`knowledge:${k.factKey(FOLDER, 'tests')}`]);
const nowhere: KnowledgeLocation = { scope: 'folder', key: 'c--not-here' };
check('folder not on this machine: nothing to read, saving refused', k.readFacts(nowhere).length === 0 && !k.readFact(nowhere, 'x')
    && throws(() => k.saveFact(nowhere, { name: 'x', description: '', text: 'x', type: 'note' })).includes('not on this machine'));

// Index in the system prompt
k.saveFact({ scope: 'group', key: 'team' }, { name: 'standup', description: 'Standup at 9', text: 'Daily at 9.', type: 'project' });
const idx = k.knowledgeIndex(anna, groups);
check('index contains all of Anna\'s scopes', ['- tea (user): What Anna drinks', '- deploy (project)', '- standup (project)', '- style (note)', 'group chat "Team"'].every((x) => idx.includes(x)), idx);
check('index without full text', !idx.includes('Green tea'));
check('Bert sees Anna\'s folder knowledge, but not hers', k.knowledgeIndex(bert, groups).includes('deploy') && !k.knowledgeIndex(bert, groups).includes('tea'));
check('Carl sees the group, not the folder', k.knowledgeIndex(carl, groups).includes('standup') && !k.knowledgeIndex(carl, groups).includes('deploy'));
const p = persona(anna, idx);
check('persona names the tools and contains the index', p.includes('remember_fact') && p.includes('- tea (user)'));
check('persona without knowledge without empty block', !persona(bot('new', 'C:/x'), '').endsWith('\n'));
check('only engines without a memory of their own are told to keep corrections', persona(anna, idx, 'codex').includes('correction or preference') && !p.includes('correction or preference'));

// Delete and tombstone
check('delete', k.deleteFact(ANNA, 'tea') && !k.readFact(ANNA, 'tea') && !!tombstones()['knowledge:bot/anna/tea']);
check('delete again: false', !k.deleteFact(ANNA, 'tea'));

// Sync between machines
// Before any real tombstone so the test does not depend on the clock
const T1 = '2020-01-01T08:00:00.000Z';
const T2 = '2020-01-01T09:00:00.000Z';
check('snapshot contains the knowledge, but not the folder\'s', !!snapshot(false).knowledge?.['all/style'] && !!snapshot(false).knowledge?.['group/team/standup']
    && !Object.keys(snapshot(false).knowledge ?? {}).some((x) => x.startsWith('folder/')));
let result = merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], knowledge: {
    'bot/bert/coffee': { name: 'coffee', description: 'Coffee', text: 'Black.', type: 'user', updatedAt: T1 },
    'bot/anna/tea': { name: 'tea', description: 'old', text: 'old', type: 'user', updatedAt: T1 },
    'bot/../evil': { name: 'evil', description: '', text: 'x', type: 'note', updatedAt: T2 },
    'bot/bert/wrong': { name: 'other', description: '', text: 'x', type: 'note', updatedAt: T2 },
    [`folder/${FOLDER.key}/old`]: { name: 'old', description: 'From an older backend', text: 'x', type: 'note', updatedAt: T2 },
} });
check('folder fact of an older backend ignored', !k.readFact(FOLDER, 'old') && !result.knowledge.some((o) => o.scope === 'folder'));
check('foreign fact taken over, reported', k.readFact({ scope: 'bot', key: 'bert' }, 'coffee')?.updatedAt === T1 && result.knowledge.map(k.locationText).join() === 'bot/bert', result.knowledge);
check('deleted fact does not come back', !k.readFact(ANNA, 'tea'));
check('invalid keys dropped', !fs.existsSync(path.join(process.env.DATA_DIR!, 'evil.md')) && !fs.existsSync(path.join(process.env.DATA_DIR!, 'accounts', 'main', 'evil.md')) && !k.readFact({ scope: 'bot', key: 'bert' }, 'wrong'));
result = merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], knowledge: {
    'bot/bert/coffee': { name: 'coffee', description: 'older', text: 'With milk.', type: 'user', updatedAt: '2019-12-31T00:00:00.000Z' },
} });
check('older state changes nothing', k.readFact({ scope: 'bot', key: 'bert' }, 'coffee')?.text === 'Black.' && result.knowledge.length === 0);
result = merge({ bots: [], groups: [], routines: [], deleted: { 'knowledge:bot/bert/coffee': T2 }, push: [] });
check('tombstone from the other machine deletes here', !k.readFact({ scope: 'bot', key: 'bert' }, 'coffee') && result.knowledge.map(k.locationText).join() === 'bot/bert');
result = merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], notes: { anna: { text: 'old', updatedAt: T2 } } } as never);
check('old notes field is ignored', result.knowledge.length === 0);

// Splitting long notes
const parts = k.splitText(['a'.repeat(30), 'b'.repeat(30), 'c'.repeat(75)].join('\n'), 64);
check('split at line boundaries, nothing lost', parts.every((x) => x.length <= 64) && parts.join('').replace(/\n/g, '').length === 135, parts);

// Migration of the old notes
const notes = path.join(process.env.DATA_DIR!, 'accounts', 'main', 'notes');
fs.mkdirSync(notes, { recursive: true });
fs.writeFileSync(path.join(notes, 'dora.md'), '- 01.10.2026: likes lists\n');
fs.writeFileSync(path.join(notes, 'emil.md'), Array.from({ length: 300 }, (_, i) => `- Note ${i}: ${'x'.repeat(20)}`).join('\n'));
fs.writeFileSync(path.join(notes, 'empty.md'), '');
check('migration: two bots taken over', k.migrateNotes() === 2);
check('migration: text there, old file renamed', k.readFact({ scope: 'bot', key: 'dora' }, 'previous-notes')?.text === '- 01.10.2026: likes lists'
    && fs.existsSync(path.join(notes, 'dora.md.migrated')) && !fs.existsSync(path.join(notes, 'dora.md')));
const emil = k.readFacts({ scope: 'bot', key: 'emil' });
check('migration: long notes in parts, complete', emil.length > 1 && emil.map((x) => x.text).join('\n').includes('Note 0:') && emil.map((x) => x.text).join('\n').includes('Note 299:'), emil.map((x) => x.name));
check('migration: second run does nothing', k.migrateNotes() === 0);

// Moving the folder knowledge of the data folder into the working folders
const oldRoot = path.join(process.env.DATA_DIR!, 'accounts', 'main', 'knowledge', 'folder');
const oldFact = (key: string, name: string, updatedAt: string, text = name) => {
    fs.mkdirSync(path.join(oldRoot, key), { recursive: true });
    fs.writeFileSync(path.join(oldRoot, key, `${name}.md`), `---\nname: ${name}\ndescription: ${name}\ntype: project\nupdatedAt: ${updatedAt}\n---\n${text}\n`);
};
const otherKey = k.folderKey(carl.folder);
oldFact(FOLDER.key, 'release', T1);
oldFact(FOLDER.key, 'deploy', T1, 'older than the one in the folder');
oldFact(otherKey, 'style', T2);
oldFact('c--gone-folder', 'lost', T1);
// A bot whose folder exists but lies outside the allowed folders (written directly, saveBot would refuse it)
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-knowledge-outside-'));
const botsFile = path.join(process.env.DATA_DIR!, 'accounts', 'main', 'bots.json');
fs.writeFileSync(botsFile, JSON.stringify([...JSON.parse(fs.readFileSync(botsFile, 'utf8')), { ...anna, id: 'olga', folder: outside }]));
oldFact(k.folderKey(outside), 'secret', T1);
check('migration: two facts moved', k.migrateFolderKnowledge() === 2);
check('migration: fact in the folder, index rewritten', k.readFact(FOLDER, 'release')?.updatedAt === T1 && indexFile().includes('[release](release.md)'));
check('migration: newer fact in the folder wins', k.readFact(FOLDER, 'deploy')?.text === 'Via the git server.');
check('migration: other folder gets its own', k.readFact({ scope: 'folder', key: otherKey }, 'style')?.updatedAt === T2);
check('migration: nothing left twice in the data folder', !fs.existsSync(path.join(oldRoot, FOLDER.key)) && !fs.existsSync(path.join(oldRoot, otherKey)));
check('migration: folder not here stays untouched', fs.existsSync(path.join(oldRoot, 'c--gone-folder', 'lost.md')));
check('migration: folder outside the allowed folders stays untouched', fs.existsSync(path.join(oldRoot, k.folderKey(outside), 'secret.md')) && !fs.existsSync(path.join(outside, 'knowledge')));
check('migration: second run does nothing', k.migrateFolderKnowledge() === 0);

// The old place .openfolk/knowledge moves into knowledge/, an AGENTS.md of its own keeps its text
const legacyDir = path.join(root, 'legacy');
saved('lena', legacyDir);
const LEGACY: KnowledgeLocation = { scope: 'folder', key: k.folderKey(legacyDir) };
fs.mkdirSync(path.join(legacyDir, '.openfolk', 'knowledge'), { recursive: true });
fs.writeFileSync(path.join(legacyDir, '.openfolk', 'knowledge', 'old.md'), `---\nname: old\ndescription: From before\ntype: project\nupdatedAt: ${T1}\n---\nKept.\n`);
fs.writeFileSync(path.join(legacyDir, '.openfolk', 'knowledge', 'INDEX.md'), '# old index\n');
fs.writeFileSync(path.join(legacyDir, 'AGENTS.md'), '# Rules\r\n\r\nBe careful.\r\n');
check('old place: moved on startup', k.migrateFolderKnowledge() === 1 && k.readFact(LEGACY, 'old')?.text === 'Kept.' && fs.existsSync(path.join(legacyDir, 'knowledge', 'old.md')));
check('old place: gone, .openfolk too when empty', !fs.existsSync(path.join(legacyDir, '.openfolk')));
const legacyAgents = () => fs.readFileSync(path.join(legacyDir, 'AGENTS.md'), 'utf8');
check('AGENTS.md of its own: text kept, pointer appended with its line endings', legacyAgents().startsWith('# Rules\r\n\r\nBe careful.\r\n\r\n<!-- openfolk:knowledge -->\r\n') && legacyAgents().includes('`knowledge/INDEX.md`'), legacyAgents());
k.saveFact(LEGACY, { name: 'more', description: 'More', text: 'x', type: 'note' });
check('pointer set once only', legacyAgents().split('<!-- openfolk:knowledge -->').length === 2);
k.deleteFact(LEGACY, 'more');
k.deleteFact(LEGACY, 'old');
check('last fact gone: pointer out, the rest of AGENTS.md as it was', legacyAgents() === '# Rules\r\n\r\nBe careful.\r\n', legacyAgents());
for (const f of k.readFacts(FOLDER)) k.deleteFact(FOLDER, f.name);
check('… an AGENTS.md OpenFolk made alone goes with it', !fs.existsSync(path.join(project, 'AGENTS.md')));

// A knowledge/ folder of the project's own is never written into: the facts stay at the old place
const docs = path.join(root, 'docs');
saved('dora', docs);
const DOCS: KnowledgeLocation = { scope: 'folder', key: k.folderKey(docs) };
fs.mkdirSync(path.join(docs, 'knowledge'));
fs.writeFileSync(path.join(docs, 'knowledge', 'guide.md'), '# A guide of the project\n');
k.saveFact(DOCS, { name: 'fact', description: 'A fact', text: 'x', type: 'note' });
check('knowledge/ of the project: untouched, the fact in .openfolk/knowledge', fs.readdirSync(path.join(docs, 'knowledge')).join() === 'guide.md' && fs.existsSync(path.join(docs, '.openfolk', 'knowledge', 'fact.md')));
check('… and the pointer names that place', fs.readFileSync(path.join(docs, 'AGENTS.md'), 'utf8').includes('`.openfolk/knowledge/INDEX.md`'));

// Only a CLAUDE.md: the pointer goes into a new AGENTS.md, the CLAUDE.md imports it (a block at its end)
const cl = path.join(root, 'claude');
saved('cleo', cl);
fs.writeFileSync(path.join(cl, 'CLAUDE.md'), 'Claude rules.\n\n<!-- openfolk:knowledge -->\nOld pointer.\n<!-- /openfolk:knowledge -->\n');
const CL: KnowledgeLocation = { scope: 'folder', key: k.folderKey(cl) };
const clMd = () => fs.readFileSync(path.join(cl, 'CLAUDE.md'), 'utf8');
k.saveFact(CL, { name: 'x', description: 'X', text: 'x', type: 'note' });
check('only a CLAUDE.md: AGENTS.md made with the pointer', fs.readFileSync(path.join(cl, 'AGENTS.md'), 'utf8').includes('`knowledge/INDEX.md`'));
check('… the old pointer out of CLAUDE.md, the import of AGENTS.md in', clMd() === 'Claude rules.\n\n<!-- openfolk:agents -->\n@AGENTS.md\n<!-- /openfolk:agents -->\n', clMd());
k.saveFact(CL, { name: 'y', description: 'Y', text: 'y', type: 'note' });
check('… set once only', clMd().split('@AGENTS.md').length === 2);
k.deleteFact(CL, 'x');
k.deleteFact(CL, 'y');
check('last fact gone: AGENTS.md gone, CLAUDE.md as it was before', !fs.existsSync(path.join(cl, 'AGENTS.md')) && clMd() === 'Claude rules.\n', clMd());

// Neither file: AGENTS.md and a CLAUDE.md that imports it; both go with the last fact
const none = path.join(root, 'none');
fs.mkdirSync(none);
saved('nora', none);
const NONE: KnowledgeLocation = { scope: 'folder', key: k.folderKey(none) };
k.saveFact(NONE, { name: 'x', description: 'X', text: 'x', type: 'note' });
check('no AGENTS.md, no CLAUDE.md: CLAUDE.md imports the new AGENTS.md', fs.readFileSync(path.join(none, 'CLAUDE.md'), 'utf8') === '@AGENTS.md\n' && fs.existsSync(path.join(none, 'AGENTS.md')));
k.deleteFact(NONE, 'x');
check('… both gone with the last fact', !fs.existsSync(path.join(none, 'AGENTS.md')) && !fs.existsSync(path.join(none, 'CLAUDE.md')));

fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
fs.rmSync(root, { recursive: true, force: true });
fs.rmSync(outside, { recursive: true, force: true });
console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
