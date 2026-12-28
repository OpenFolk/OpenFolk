// Tests for the workshop (workshop.ts):  node local/src/workshop.test.ts
// The list with stage, steps and what is wrong; an approval holds for exactly the files that were tested and cannot be
// written by the building bot; sending back leaves the rest of workshop.json alone; a test copy installs as a package
// without the ignored files, and the agent's own folder stays as it was.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-workshop-')));
const root = path.join(tmp, 'agents');
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'claude');
process.env.ALLOWED_ROOTS = [path.join(tmp, 'bots'), root].join(';');
process.env.MACHINE_NAME = 'workstation';
fs.mkdirSync(path.join(tmp, 'bots'));
fs.mkdirSync(path.join(root, 'research', 'reports'), { recursive: true });
fs.mkdirSync(path.join(root, 'office'));
fs.mkdirSync(path.join(root, '.test', 'old'), { recursive: true });
const { decideWorkshop, listWorkshop, stageWorkshopAgent, workshopFolder } = await import('./workshop.ts');
const { installPackage, previewOf } = await import('./package-install.ts');
const { findUpdate } = await import('./package-update.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const refused = (p: Promise<unknown>) => p.then(() => '', (e: Error) => e.message);
const file = path.join(root, 'workshop.json');
const write = (data: unknown) => fs.writeFileSync(file, JSON.stringify(data));
const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const get = async (id: string) => (await listWorkshop()).agents.find((a) => a.id === id)!;
const put = (rel: string, text: string) => fs.writeFileSync(path.join(root, 'research', rel), text);

check('no workshop.json: no workshop', workshopFolder() === null);
write({ schema: 1, by: 'builder', agents: {
    research: { stage: 'review', steps: [{ title: 'Content', done: true }, { title: 'Self test' }], tests: ['Ask for a comparison'], own: 7 },
    later: { name: 'Later', role: 'Comes later' }, '../bots': { name: 'Out' },
} });
put('openfolk-agent.json', JSON.stringify({
    schema: 1, id: 'openfolk/research', name: 'Rudolf', area: 'Research', role: 'Researches', publisher: { name: 'OpenFolk' }, license: 'LicenseRef-OpenFolk-Agent',
    approval: 'risky', engines: { recommended: 'claude', supported: ['claude'] },
}));
put('AGENTS.md', '# Agent\n');
put('.gitignore', 'reports/\n');
put('reports/r.md', 'mine');

let list = await listWorkshop();
check('the agents: from the file and the folders, no hidden ones, none outside', list.agents.map((a) => a.id).join() === 'later,office,research', list.agents.map((a) => a.id));
check('no folder yet: planned', (await get('later')).stage === 'planned');
check('a folder without a package: in progress, with what is missing', (await get('office')).stage === 'building' && (await get('office')).errors.length > 0);
let a = await get('research');
check('the package: name, license, steps, tests, waiting for the user', a.stage === 'review' && a.name === 'Rudolf' && a.license === 'LicenseRef-OpenFolk-Agent' && a.steps.length === 2 && !a.steps[1].done && a.tests.length === 1 && !a.errors.length, a);
check('the agent\'s folder got no repository', !fs.existsSync(path.join(root, 'research', '.git')));

put('reports/r.md', 'changed');
check('an ignored file does not change the fingerprint', (await get('research')).fingerprint === a.fingerprint);
write({ ...read(), agents: { ...read().agents, research: { ...read().agents.research, stage: 'approved', approved: { fingerprint: a.fingerprint } } } });
check('an approval written by the building bot counts for nothing', (await get('research')).stage === 'building');
check('… and what is in progress cannot be approved', (await refused(decideWorkshop('research', 'approve', { fingerprint: a.fingerprint }))) !== '');
write({ ...read(), agents: { ...read().agents, research: { ...read().agents.research, stage: 'review' } } });

put('AGENTS.md', '# Agent\nNew.\n');
check('changed since it was shown: not approved', (await refused(decideWorkshop('research', 'approve', { fingerprint: a.fingerprint }))) !== '' && (await get('research')).stage === 'review');
a = await get('research');
await decideWorkshop('research', 'approve', { fingerprint: a.fingerprint });
check('approved', (await get('research')).stage === 'approved' && !!read().agents.research.approved);
put('AGENTS.md', '# Agent\nNewer.\n');
a = await get('research');
check('a change ends the approval', a.stage === 'review' && a.changed === true, a);

put('key.txt', `-----BEGIN ${'PRIVATE KEY'}-----\nabc\n`);
a = await get('research');
check('a possible secret keeps it from being approved', a.findings.length > 0 && (await refused(decideWorkshop('research', 'approve', { fingerprint: a.fingerprint }))) !== '', a.findings);
fs.rmSync(path.join(root, 'research', 'key.txt'));

check('sending back needs a note', (await refused(decideWorkshop('research', 'return', { note: ' ' }))) !== '');
await decideWorkshop('research', 'return', { note: 'Fewer questions' });
a = await get('research');
check('sent back: in progress with the note, the rest of the file stays', a.stage === 'building' && a.feedback?.text === 'Fewer questions' && !a.changed && read().by === 'builder' && read().agents.research.own === 7 && !read().agents.research.approved, read());

const { staged, folder } = await stageWorkshopAgent('research');
check('the test copy: a preview, without the ignored files', previewOf(staged).name === 'Rudolf' && !fs.existsSync(path.join(staged.folder, 'reports')) && fs.readFileSync(path.join(staged.folder, 'AGENTS.md'), 'utf8').includes('Newer'));
const { bot } = await installPackage(staged, { stagingId: staged.stagingId, approval: 'write', folder });
check('… installed beside the agents, marked as from the workshop', bot.folder.replace(/\\/g, '/').endsWith('/agents/.test/research') && bot.package?.source === 'workshop:research', bot);
check('… it asks nobody for updates and is no agent of the workshop', await findUpdate(bot) === null && (await listWorkshop()).agents.length === 3);
check('a second test gets a folder of its own', (await stageWorkshopAgent('research')).folder.endsWith('/.test/research-2'));

check('frames: a name with a path is refused', checkClientFrame({ type: 'workshop_test', agent: 'research' }).ok && !checkClientFrame({ type: 'workshop_test', agent: '../bots' }).ok
    && !checkClientFrame({ type: 'workshop_decide', agent: 'research', decision: 'publish' }).ok);
fs.writeFileSync(file, '{ broken');
check('a broken file: says so, and nothing overwrites it', (await refused(listWorkshop())).includes('workshop.json') && (await refused(decideWorkshop('research', 'withdraw', {}))) !== '' && fs.readFileSync(file, 'utf8') === '{ broken');

process.exit(failures ? 1 : 0);
