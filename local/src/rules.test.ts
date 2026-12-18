// Tests for the user's RULES.md files in a bot's prompt (rules.ts):
//   node local/src/rules.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-rules-'));
const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-rules-tree-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
process.env.ALLOWED_ROOTS = tree;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const bots = await import('./bots.ts');
const settings = await import('./settings.ts');
const { createRules, rulesFiles, rulesPlaces, rulesPrompt, rulesTemplate, MAX_RULES } = await import('./rules.ts');
const { persona } = await import('./session.ts');

const project = path.join(tree, 'apps', 'shop');
const other = path.join(tree, 'other');
fs.mkdirSync(project, { recursive: true });
fs.mkdirSync(other, { recursive: true });

check('no file anywhere: the minimum of OpenFolk', rulesFiles(project).length === 0 && rulesPrompt(project).startsWith('Basic rules'), rulesPrompt(project));

fs.writeFileSync(path.join(tree, 'RULES.md'), '﻿# House rules\nNever mail a customer without asking.\n');
fs.writeFileSync(path.join(project, 'RULES.md'), 'Orders hold personal data: no exports.\n');
fs.writeFileSync(path.join(tree, 'apps', 'RULES.md'), '  \n');

const files = rulesFiles(project);
check('the folder\'s file and the one above it, the outermost first, empty ones left out',
    files.length === 2 && files[0].text.startsWith('# House rules') && files[1].text.startsWith('Orders hold'), files);
check('paths with forward slashes', files.every((f) => !f.path.includes('\\') && f.path.endsWith('/RULES.md')), files.map((f) => f.path));
check('a folder beside it gets only the rules above', rulesFiles(other).length === 1 && rulesFiles(other)[0].text.includes('Never mail'));

const base = { role: '', model: 'default', avatar: '', approval: 'never' as const, machine: '' };
const shop = bots.saveBot({ ...base, id: '', name: 'Shop', folder: project, tone: 'Answer briefly.' });
const p = persona(bots.findBot(shop.id)!, 'KNOWLEDGE');
check('in the prompt in full, for every engine', ['claude', 'codex', 'cursor', 'opencode'].every((e) => {
    const text = persona(bots.findBot(shop.id)!, '', e as 'claude');
    return text.includes('Never mail a customer') && text.includes('no exports') && !text.includes('Basic rules');
}));
check('outer rules, then the folder\'s, then the bot\'s instructions, then knowledge',
    p.indexOf('Never mail') < p.indexOf('no exports') && p.indexOf('no exports') < p.indexOf('Answer briefly.') && p.indexOf('Answer briefly.') < p.indexOf('KNOWLEDGE'));
check('each file is named with its path', p.includes(`Rules from ${files[1].path}:`), p);

fs.writeFileSync(path.join(project, 'RULES.md'), 'x'.repeat(MAX_RULES + 50));
const long = rulesFiles(project)[1];
check('a long file is cut and the prompt says so', long.cut && long.text.length === MAX_RULES && rulesPrompt(project).includes('Cut here'));

fs.rmSync(path.join(project, 'RULES.md'));
fs.rmSync(path.join(tree, 'RULES.md'));
fs.rmSync(path.join(tree, 'apps', 'RULES.md'));

// ---- new rules from the templates
const slash = (p: string) => p.replace(/\\/g, '/');
check('places: the folder and those above it inside the allowed root, innermost first',
    JSON.stringify(rulesPlaces(project)) === JSON.stringify([project, path.join(tree, 'apps'), tree].map(slash)), rulesPlaces(project));
const text = rulesTemplate(['security', 'outside']);
check('template: head and the blocks chosen, in order, nothing else', text.startsWith('# Rules') && text.indexOf('## Security') < text.indexOf('## Acting outside') && !text.includes('## Privacy') && text.endsWith('\n'), text);
const made = createRules(project, slash(tree), ['privacy'], true);
check('an admin creates rules above the folder; they hold at once', made === slash(path.join(tree, 'RULES.md')) && rulesFiles(project)[0]?.text.includes('## Privacy'), made);
check('that folder is no place any more', !rulesPlaces(project).includes(slash(tree)), rulesPlaces(project));
const fails = (f: () => unknown) => { try { f(); return ''; } catch (e) { return (e as Error).message; } };
check('a folder with rules already is refused, the file stays', fails(() => createRules(project, tree, ['security'], true)).includes('RULES.md') && !fs.readFileSync(path.join(tree, 'RULES.md'), 'utf8').includes('## Security'));
check('a folder beside the bot is refused', fails(() => createRules(project, other, ['security'], true)) !== '' && !fs.existsSync(path.join(other, 'RULES.md')));
check('outside the allowed roots is refused', fails(() => createRules(project, path.dirname(tree), ['security'], true)) !== '' && !fs.existsSync(path.join(path.dirname(tree), 'RULES.md')));
check('above its own folder only an admin', fails(() => createRules(project, path.join(tree, 'apps'), ['security'], false)).includes('admin') && !fs.existsSync(path.join(tree, 'apps', 'RULES.md')));
check('its own folder without being admin', createRules(project, project, ['security'], false) === slash(path.join(project, 'RULES.md')));
fs.rmSync(path.join(project, 'RULES.md'));
fs.rmSync(path.join(tree, 'RULES.md'));

settings.saveSettings({ language: 'de' });
check('template in German', rulesTemplate(['ai']).startsWith('# Regeln') && rulesTemplate(['ai']).includes('## KI-Kennzeichnung'));
check('without a file the bot gets the minimum, in German', persona(bots.findBot(shop.id)!, '').includes('Grundregeln (für deinen Ordner gilt keine RULES.md)'));

fs.rmSync(dir, { recursive: true, force: true });
fs.rmSync(tree, { recursive: true, force: true });
if (failures) process.exit(1);
