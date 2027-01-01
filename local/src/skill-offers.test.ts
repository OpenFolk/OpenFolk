// Tests for the skills of the catalog (skill-offers.ts, skill-catalog.ts):  node local/src/skill-offers.test.ts
// A small skill stands in for a real one, the download and the Python environment are replaced. With
// SKILL_SOURCE_CHECK=1 the real entries are fetched too: every checksum, and that our changes still apply. Run it so
// after changing an entry.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-skills-'));
process.env.DATA_DIR = path.join(dir, 'data');
process.env.OPENFOLK_ENV_FILE = path.join(dir, '.env');
process.env.ROUTINES_FILE ??= 'off';
process.env.HOME = process.env.USERPROFILE = path.join(dir, 'home');
delete process.env.CLAUDE_CONFIG_DIR;
delete process.env.CODEX_HOME;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const { SKILLS, commandPath } = await import('./skill-catalog.ts');
const { skillFiles, skillOfferAction, skillOffers } = await import('./skill-offers.ts');
const { skillPython, skillPythonReady } = await import('./skill-python.ts');
const { skillsOf, deleteSkill } = await import('./files.ts');
const { removeTree } = await import('./remove-tree.ts');
type CatalogSkill = (typeof SKILLS)[number];

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
let source: Record<string, string> = { 'SKILL.md': '---\nname: probe\ndescription: A probe\n---\npython x\n', 'scripts/x.py': 'print(1)\n', 'LICENSE.txt': 'Apache\n' };
const probe: CatalogSkill = {
    id: 'probe', texts: { en: { title: 'Probe', summary: 's' }, de: { title: 'Probe', summary: 's' } }, license: 'Apache-2.0', repo: 'o/r', path: 'skills/probe',
    commit: 'a'.repeat(40), revision: 1, files: Object.fromEntries(Object.entries(source).map(([k, v]) => [k, sha(v)])), programs: ['tesseract', 'poppler'],
    adapt: (files, python) => { files.set('SKILL.md', files.get('SKILL.md')!.replace('python x', `${python} x`)); },
};
(SKILLS as CatalogSkill[]).push(probe);

const urls: string[] = [];
let pythonRemoved = 0;
const deps = {
    fetchFile: async (url: string) => { urls.push(url); return Buffer.from(source[url.split('/skills/probe/')[1]]); },
    setupPython: async (report: (s: 'python' | 'packages') => void) => {
        report('packages');
        fs.mkdirSync(path.dirname(skillPython()), { recursive: true });
        fs.writeFileSync(skillPython(), '');
        fs.writeFileSync(path.join(process.env.DATA_DIR!, 'skills', '.venv', 'openfolk-packages.txt'),
            sha(fs.readFileSync(new URL('../tools/requirements-skills.txt', import.meta.url), 'utf8').replace(/\r\n/g, '\n')) + '\n');
    },
    removePython: () => { pythonRemoved++; },
};
const offer = () => skillOffers().find((o) => o.id === 'probe')!;
const places = () => offer().places.map((p) => `${p.engine}:${p.state}`).join();
const steps: string[] = [];
const act = (action: 'install' | 'update' | 'remove', d = deps) => skillOfferAction('probe', action, () => steps.push(offer().step ?? offer().state), d);
const claude = path.join(dir, 'home', '.claude', 'skills', 'probe');
const agents = path.join(dir, 'home', '.agents', 'skills', 'probe');
const read = (d: string, f: string) => fs.readFileSync(path.join(d, f), 'utf8');

check('at first: available, no Python', offer().state === 'available' && !offer().python && places() === 'claude:free,codex:free', offer());

// ---- a file that is not the checked one: nothing is written
source = { ...source, 'scripts/x.py': 'print("other")\n' };
check('another file than the checked one is refused', !(await act('install')) && offer().error!.includes('scripts/x.py') && offer().state === 'available', offer());
check('… and nothing was written', !fs.existsSync(claude) && !fs.existsSync(agents));
source = { ...source, 'scripts/x.py': 'print(1)\n' };

// ---- install
steps.length = urls.length = 0;
check('install', await act('install') && offer().state === 'installed' && !offer().error, offer());
check('its steps are told', steps.join() === 'python,packages,files,installed', steps);
check('fetched at the checked commit only', urls.length === 3 && urls.every((u) => u.startsWith(`https://raw.githubusercontent.com/o/r/${'a'.repeat(40)}/skills/probe/`)), urls);
check('both engines have it, naming the skills\' own Python', [claude, agents].every((d) => read(d, 'SKILL.md').includes(skillPython()) && read(d, 'LICENSE.txt') === 'Apache\n'));
check('nothing half-written is left beside it', fs.readdirSync(path.dirname(claude)).join() === 'probe' && fs.readdirSync(path.dirname(agents)).join() === 'probe');
check('a Codex bot lists the skill of ~/.agents/skills', skillsOf(dir, 'codex').some((s) => s.name === 'probe' && s.key === 'probe'), skillsOf(dir, 'codex'));
check('a Claude bot lists it too', skillsOf(dir, 'claude').some((s) => s.name === 'probe'));
fs.mkdirSync(path.join(claude, 'scripts', '__pycache__'));
fs.writeFileSync(path.join(claude, 'scripts', '__pycache__', 'x.pyc'), 'x');
check('what running a script leaves behind is no change', offer().state === 'installed', offer());

// ---- a missing part, deleted from the bot's list
deleteSkill(dir, 'codex', 'user', '~/.agents/skills', 'probe');
check('deleted for one engine: incomplete', offer().state === 'incomplete' && places() === 'claude:ours,codex:free', offer());
await act('install');
check('install completes it', offer().state === 'installed' && fs.existsSync(agents));

// ---- a newer checked state; the user changed one of the two
fs.appendFileSync(path.join(agents, 'SKILL.md'), 'my own line\n');
source = { ...source, 'scripts/x.py': 'print(2)\n' };
Object.assign(probe, { commit: 'b'.repeat(40), files: { ...probe.files, 'scripts/x.py': sha('print(2)\n') } });
check('a newer state: update', offer().state === 'update' && places() === 'claude:ours,codex:changed', offer());
await act('update');
check('the unchanged one is updated', read(claude, 'scripts/x.py') === 'print(2)\n' && offer().state === 'installed', offer());
check('the changed one stays as it is', read(agents, 'SKILL.md').endsWith('my own line\n') && read(agents, 'scripts/x.py') === 'print(1)\n');

// ---- remove: ours goes, the changed one stays and becomes the user's own
check('remove', await act('remove') && !fs.existsSync(claude) && read(agents, 'SKILL.md').endsWith('my own line\n'));
check('… the Python stays for the changed copy that names it', pythonRemoved === 0);
check('… which counts as another skill now', places() === 'claude:free,codex:other', offer());

// ---- a skill of the same name that is not ours
fs.mkdirSync(claude, { recursive: true });
fs.writeFileSync(path.join(claude, 'SKILL.md'), 'mine');
check('taken everywhere', offer().state === 'taken', offer());
await act('install');
check('install does not touch it', read(claude, 'SKILL.md') === 'mine' && fs.readdirSync(claude).length === 1);
removeTree(agents);
await act('install');
check('the free engine gets it, the other keeps its own', places() === 'claude:other,codex:ours' && read(claude, 'SKILL.md') === 'mine', offer());
await act('remove');
check('remove takes ours only, and the Python with the last one', !fs.existsSync(agents) && read(claude, 'SKILL.md') === 'mine' && pythonRemoved === 1, pythonRemoved);
const codexOwn = path.join(dir, 'home', '.codex', 'skills', 'probe');
fs.mkdirSync(codexOwn, { recursive: true });
check('Codex reads ~/.codex/skills too: a name there is taken', places() === 'claude:other,codex:other', offer());

// ---- failures
removeTree(claude);
await act('install', { ...deps, setupPython: async () => { throw new Error('no net'); } });
check('no Python: nothing written, the reason stands there', offer().state === 'available' && offer().error === 'no net' && !fs.existsSync(claude), offer());
let threw = false;
try { void skillOfferAction('nope', 'install', () => undefined, deps); } catch { threw = true; }
check('an unknown skill is refused', threw);

// ---- the real entry
const pdf = SKILLS.find((s) => s.id === 'pdf')!;
const text = new Map([['SKILL.md', '---\nname: pdf\n---\n\n# PDF Processing Guide\n'], ['FORMS.md', 'run `python scripts/a.py` and `python scripts/b.py`'], ['scripts/convert_pdf_to_images.py', 'import os\nfrom pdf2image import convert_from_path\n']]);
pdf.adapt(text, path.join('C:', 'My Data', 'python.exe'));
check('pdf: changed files say so, with source and commit', [...text.values()].every((v) => v.includes('Changed by OpenFolk')) && text.get('SKILL.md')!.includes(pdf.commit));
check('pdf: the frontmatter stays first', text.get('SKILL.md')!.startsWith('---\nname: pdf\n'));
check('pdf: every command names the Python, quoted for its space', !text.get('FORMS.md')!.includes('`python ') && text.get('FORMS.md')!.split('python.exe" scripts/').length === 3, text.get('FORMS.md'));
check('a path without a space stays unquoted, for PowerShell and Git Bash alike', !commandPath(path.join(path.sep, 'data', 'python')).includes('"'));
check('pdf: the license goes along', 'LICENSE.txt' in pdf.files && pdf.license === 'Apache-2.0');
check('its Python is told by files alone', typeof skillPythonReady() === 'boolean');
if (process.env.SKILL_SOURCE_CHECK) for (const s of SKILLS) if (s !== probe) check(`${s.id}: the real files at ${s.commit.slice(0, 7)}`, (await skillFiles(s)).size === Object.keys(s.files).length);

removeTree(dir, 5);
if (failures) process.exit(1);
console.log('all tests passed');
