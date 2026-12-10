// Tests for exporting a bot as an agent package:  node local/src/package-export.test.ts
// What lands in the folder (manifest, knowledge, picture), that no vault value does, that personal facts wait for a
// choice, that the secret search finds keys, and the round trip: exported, committed, tagged, installed elsewhere
// gives the same profile, knowledge and routines.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pkgexp-'));
const bots = path.join(tmp, 'bots');
fs.mkdirSync(path.join(bots, 'scout'), { recursive: true });
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = bots;
const { parseManifest } = await import('./agent-package.ts');
const { looksPersonal, planExport, scanPackage, writeExport } = await import('./package-export.ts');
const { stagePackage } = await import('./package-source.ts');
const { installPackage } = await import('./package-install.ts');
const { saveBot, loadBots } = await import('./bots.ts');
const { saveFact, readFacts } = await import('./knowledge.ts');
const { saveRoutine, loadRoutines } = await import('./routines.ts');
const { saveVaultEntry } = await import('./vault.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8' });

// ---- a bot with knowledge, a routine, a secret and an MCP server using it
const folder = path.join(bots, 'scout');
g(folder, 'init', '-q', '-b', 'main');
fs.writeFileSync(path.join(folder, 'AGENTS.md'), '# Scout\n');
fs.mkdirSync(path.join(folder, '.claude', 'skills', 'compare'), { recursive: true });
fs.writeFileSync(path.join(folder, '.claude', 'skills', 'compare', 'SKILL.md'), '---\nname: compare\ndescription: Compares products\n---\n');
const png = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(16)]).toString('base64')}`;
const bot = saveBot({ id: '', name: 'Scout', area: 'Product', role: 'Finds products', tone: 'Short.', folder, model: 'sonnet', avatar: png, approval: 'never', machine: '' });
saveFact({ scope: 'bot', key: bot.id }, { name: 'sources', description: 'Where to look', type: 'reference', text: 'Product Hunt, Hacker News.' });
saveFact({ scope: 'bot', key: bot.id }, { name: 'owner', description: 'Who to tell', type: 'user', text: 'Mail anna@example.org with results.' });
saveRoutine({ id: '', botId: bot.id, name: 'Weekly', cron: '0 9 * * 1', prompt: 'Look for new products.', enabled: true });
const secret = 'sk-test-abcdefghijklmnop';
saveVaultEntry({ id: '', name: 'SEARCH_API_KEY', title: 'Search', url: 'https://search.example.org', note: '', bots: [bot.id], value: secret });
saveVaultEntry({ id: '', name: 'SHARED_TOKEN', note: '', bots: null, value: 'shared-token-value-1' });
fs.writeFileSync(path.join(folder, '.mcp.json'), JSON.stringify({ mcpServers: { search: { command: 'npx', args: ['search-mcp', `--key=${secret}`], env: { T: 'shared-token-value-1' } } } }));

check('looksPersonal: mail, phone, IBAN; not plain text', looksPersonal('anna@example.org') && looksPersonal('+49 30 1234567') && looksPersonal('DE89 3704 0044 0532 0130 00') && !looksPersonal('Product Hunt'));

// ---- the plan
const plan = planExport(bot);
const m = plan.manifest;
check('the manifest is valid', parseManifest(plan.files['openfolk-agent.json'] as string).ok, parseManifest(plan.files['openfolk-agent.json'] as string));
check('profile, Claude with its model, approval never becomes risky', m.name === 'Scout' && m.area === 'Product' && m.tone === 'Short.' && m.engines.recommended === 'claude' && m.engines.model === 'sonnet' && m.approval === 'risky', m);
check('a personal fact waits for a choice, the other is in', plan.facts.find((f) => f.name === 'owner')?.personal === true && m.knowledge.map((k) => k.name).join() === 'sources', plan.facts);
check('routines with their prompt', m.routines.length === 1 && m.routines[0].prompt === 'Look for new products.');
check('the bot\'s secret by name; one for every bot only when a server uses it', m.secrets.map((s) => s.name).sort().join() === 'SEARCH_API_KEY,SHARED_TOKEN' && m.secrets.find((s) => s.name === 'SEARCH_API_KEY')?.title === 'Search', m.secrets);
check('MCP values become placeholders', m.mcp.search && 'command' in m.mcp.search && m.mcp.search.args?.[1] === '--key=${SEARCH_API_KEY}' && m.mcp.search.env?.T === '${SHARED_TOKEN}', m.mcp);
check('skills and picture', m.skills.join() === 'compare' && m.avatar === 'assets/avatar.png' && Buffer.isBuffer(plan.files['assets/avatar.png']));
check('no vault value in any planned file', Object.values(plan.files).every((c) => !String(c).includes(secret) && !String(c).includes('shared-token-value-1')));
const chosen = planExport(bot, ['owner']);
check('a chosen personal fact goes in, alone', chosen.manifest.knowledge.map((k) => k.name).join() === 'owner');

// ---- the secret search
check('the folder\'s .mcp.json with the raw value is found', (await scanPackage(folder, plan.files)).some((f) => f.startsWith('.mcp.json: value of SEARCH_API_KEY')));
fs.rmSync(path.join(folder, '.mcp.json'));
fs.writeFileSync(path.join(folder, 'notes.txt'), 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789AB');
check('a key pattern is found, without its value', (await scanPackage(folder, plan.files)).some((f) => f === 'notes.txt: looks like a GitHub token'));
fs.rmSync(path.join(folder, 'notes.txt'));
check('a clean package has no findings', (await scanPackage(folder, plan.files)).length === 0, await scanPackage(folder, plan.files));

// ---- round trip
const written = writeExport(folder, plan);
check('the files are written', written.join() === 'assets/avatar.png,knowledge/sources.md,openfolk-agent.json' && fs.existsSync(path.join(folder, 'knowledge', 'sources.md')), written);
g(folder, 'add', '-A');
g(folder, 'commit', '-q', '-m', 'package');
g(folder, 'tag', 'v0.1.0');
const repo = path.join(tmp, 'scout.git');
g(tmp, 'clone', '-q', '--bare', folder, repo);
const staged = await stagePackage({ url: repo });
const installed = await installPackage(staged, { stagingId: staged.stagingId, approval: 'write' });
const copy = loadBots().find((b) => b.id === installed.bot.id)!;
check('installed again: same profile and picture', copy.name === 'Scout 2' && copy.role === bot.role && copy.tone === bot.tone && copy.area === bot.area && copy.model === 'sonnet' && copy.avatar === png, copy);
check('installed again: same knowledge', readFacts({ scope: 'bot', key: copy.id }).map((f) => `${f.name}:${f.text}`).join() === 'sources:Product Hunt, Hacker News.');
check('installed again: same routine, paused', loadRoutines().filter((r) => r.botId === copy.id).map((r) => `${r.name}|${r.cron}|${r.prompt}|${r.enabled}`).join() === 'Weekly|0 9 * * 1|Look for new products.|false');

fs.rmSync(tmp, { recursive: true, force: true });
if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
