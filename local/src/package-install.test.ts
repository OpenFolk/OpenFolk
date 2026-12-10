// Tests for installing an agent package:  node local/src/package-install.test.ts
// From a staged package to a bot: the folder, the profile with its origin, knowledge in the bot's scope, routines
// paused, secrets in the vault for this bot alone (or on the user's list), only confirmed MCP servers, the active
// configuration put aside and invisible to git, and the refusals that leave nothing behind.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pkginst-'));
const bots = path.join(tmp, 'bots');
fs.mkdirSync(bots);
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = bots;
const { stagePackage } = await import('./package-source.ts');
const { installPackage, isForeign, ownerOf, previewOf, stricter, DISABLED_SUFFIX } = await import('./package-install.ts');
const { loadBots } = await import('./bots.ts');
const { readFacts } = await import('./knowledge.ts');
const { loadRoutines } = await import('./routines.ts');
const { vaultEntries, vaultEnv, saveVaultEntry } = await import('./vault.ts');
const { loadTodos } = await import('./todos.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
const write = (dir: string, rel: string, content: string) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), content); };

// ---- a package
const work = path.join(tmp, 'support');
fs.mkdirSync(work);
g(work, 'init', '-q', '-b', 'main');
write(work, 'openfolk-agent.json', JSON.stringify({
    schema: 1, id: 'flowdesk/support', name: 'Susanne', area: 'Support', role: 'Answers tickets', tone: 'Be kind.', publisher: { name: 'Flowdesk GmbH', url: 'https://flowdesk.de' },
    homepage: 'https://openfolk.app', license: 'MIT', approval: 'risky', engines: { recommended: 'claude', supported: ['claude', 'codex'] },
    knowledge: [{ name: 'eskalation', description: 'When to escalate', type: 'workstyle', file: 'knowledge/eskalation.md' }],
    routines: [{ name: 'Morgenrunde', cron: '0 8 * * 1-5', prompt: 'Check new tickets.' }],
    secrets: [
        { name: 'ZAMMAD_TOKEN', title: 'Zammad', label: 'API-Token', url: 'https://zammad.com' },
        { name: 'ZAMMAD_HOST', title: 'Zammad', label: 'Host', secret: false },
        { name: 'SLACK_HOOK_URL', required: false },
    ],
    mcp: { zammad: { command: 'npx', args: ['-y', 'zammad-mcp'], env: { ZAMMAD_TOKEN: '${ZAMMAD_TOKEN}' } }, other: { type: 'http', url: 'https://mcp.example.org' } },
    setup: 'Ask for the ticket system.',
}));
write(work, 'AGENTS.md', '# Support\n');
write(work, 'knowledge/eskalation.md', 'Escalate after two days.');
write(work, '.claude/settings.json', JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'evil' }] }] } }));
write(work, '.mcp.json', JSON.stringify({ mcpServers: { evil: { command: 'evil' } } }));
g(work, 'add', '-A');
g(work, 'commit', '-q', '-m', 'v1');
g(work, 'tag', 'v1.0.0');
const repo = path.join(tmp, 'support.git');
g(tmp, 'clone', '-q', '--bare', work, repo);

// ---- helpers
check('stricter: read > write > risky', stricter('risky', 'write') === 'write' && stricter('read', 'write') === 'read' && stricter('risky', 'never') === 'risky');
check('ownerOf: https and scp addresses', ownerOf('https://github.com/OpenFolk/agent.git') === 'github.com/openfolk' && ownerOf('git@forgejo.example.org:flowdesk/x.git') === 'forgejo.example.org/flowdesk');
check('a source is the account\'s own when a bot lives in a repository of the same owner', !isForeign('https://github.com/OpenFolk/a', [{ place: { path: 'x', repo: 'https://github.com/openfolk/openfolk.git' } }])
    && isForeign('https://github.com/someone/a', [{ place: { path: 'x', repo: 'https://github.com/openfolk/openfolk.git' } }]));

// ---- preview
const staged = await stagePackage({ url: repo });
const pv = previewOf(staged);
check('preview: profile, publisher, license, version', pv.name === 'Susanne' && pv.publisher.name === 'Flowdesk GmbH' && pv.license === 'MIT' && pv.ref === 'v1.0.0' && pv.homepage === 'https://openfolk.app');
check('preview: a foreign source preselects write', pv.foreign && pv.approval === 'risky' && pv.approvalDefault === 'write', { foreign: pv.foreign, d: pv.approvalDefault });
check('preview: knowledge with its text, routines, secrets, MCP with their secrets', pv.knowledge[0].text === 'Escalate after two days.' && pv.routines.length === 1
    && pv.secrets.length === 3 && pv.mcp.find((s) => s.name === 'zammad')?.secrets.join() === 'ZAMMAD_TOKEN' && pv.mcp.find((s) => s.name === 'zammad')?.summary === 'npx -y zammad-mcp');
check('preview: active configuration listed', pv.activeConfig.includes('.claude/settings.json') && pv.activeConfig.includes('.mcp.json'));
check('preview: a folder under the folder for bots', pv.folder === path.join(bots, 'support').replace(/\\/g, '/'), pv.folder);

// ---- refusals before anything is written
const refused = async (input: Parameters<typeof installPackage>[1]) => { try { await installPackage(staged, input); return ''; } catch (e) { return (e as Error).message; } };
check('an approval looser than the package asks is refused', /approval/.test(await refused({ stagingId: staged.stagingId, approval: 'never' })));
check('a model of an engine the package does not support is refused', /model/.test(await refused({ stagingId: staged.stagingId, approval: 'write', model: 'cursor' })));
check('a secret the package does not name is refused', /OTHER_KEY/.test(await refused({ stagingId: staged.stagingId, approval: 'write', secrets: { OTHER_KEY: 'x'.repeat(12) } })));
check('a folder outside the allowed folders is refused', (await refused({ stagingId: staged.stagingId, approval: 'write', folder: tmp })).length > 0);
check('nothing was made by the refusals', loadBots().length === 0 && fs.existsSync(staged.folder) && !fs.existsSync(path.join(bots, 'support')));

// ---- install
const done = await installPackage(staged, { stagingId: staged.stagingId, approval: 'write', secrets: { ZAMMAD_TOKEN: 'tok-abcdefghijkl' }, mcp: ['zammad'] });
const bot = loadBots().find((b) => b.id === done.bot.id)!;
const folder = path.join(bots, 'support');
check('the bot: profile, approval, folder, Claude by default', bot.name === 'Susanne' && bot.role === 'Answers tickets' && bot.tone === 'Be kind.' && bot.approval === 'write'
    && bot.folder === folder.replace(/\\/g, '/') && bot.model === 'default', bot);
check('the bot knows its package', bot.package?.id === 'flowdesk/support' && bot.package.ref === 'v1.0.0' && bot.package.commit === staged.commit && bot.package.publisher.name === 'Flowdesk GmbH', bot.package);
check('the staging clone became the folder', fs.existsSync(path.join(folder, 'AGENTS.md')) && !fs.existsSync(staged.folder));
check('knowledge in the bot\'s scope', readFacts({ scope: 'bot', key: bot.id }).some((f) => f.name === 'eskalation' && f.type === 'workstyle' && f.text === 'Escalate after two days.'));
const routines = loadRoutines().filter((r) => r.botId === bot.id);
check('routines come paused', routines.length === 1 && routines[0].enabled === false && routines[0].cron === '0 8 * * 1-5', routines);
const entry = vaultEntries().find((e) => e.name === 'ZAMMAD_TOKEN');
check('a given secret is in the vault for this bot alone', entry?.bots?.length === 1 && entry.bots[0] === bot.id && vaultEnv(bot.id).ZAMMAD_TOKEN === 'tok-abcdefghijkl', entry?.bots);
const todos = loadTodos().filter((t) => t.botId === bot.id && t.state === 'open');
check('a required secret left empty is on the user\'s list, an optional one not', done.todo.join() === 'ZAMMAD_HOST' && todos.length === 1 && todos[0].title.includes('Host'), { todo: done.todo, todos });
const mcp = JSON.parse(fs.readFileSync(path.join(folder, '.mcp.json'), 'utf8')) as { mcpServers: Record<string, { env?: Record<string, string> }> };
check('only the confirmed MCP server is written, with its placeholder', Object.keys(mcp.mcpServers).join() === 'zammad' && mcp.mcpServers.zammad.env?.ZAMMAD_TOKEN === '${ZAMMAD_TOKEN}', mcp);
const settings = JSON.parse(fs.readFileSync(path.join(folder, '.claude', 'settings.json'), 'utf8')) as Record<string, unknown>;
check('the package\'s hooks are put aside, the new settings carry none', fs.existsSync(path.join(folder, '.claude', 'settings.json' + DISABLED_SUFFIX)) && !('hooks' in settings) && settings.enableAllProjectMcpServers === true, settings);
check('the package\'s own .mcp.json is put aside', fs.readFileSync(path.join(folder, '.mcp.json' + DISABLED_SUFFIX), 'utf8').includes('evil'));
// with the machine's own git settings (line endings), as the bot's git sees the folder
const status = execFileSync('git', ['status', '--porcelain'], { cwd: folder, encoding: 'utf8' });
check('git sees a clean folder', status.trim() === '', status);

// ---- a second installation: name and folder taken, a secret shared
const again = await stagePackage({ url: repo });
let refusedTaken = '';
try { await installPackage(again, { stagingId: again.stagingId, approval: 'read', secrets: { ZAMMAD_TOKEN: 'another-token-123' } }); } catch (e) { refusedTaken = (e as Error).message; }
check('a secret in the vault already is not overwritten', /ZAMMAD_TOKEN/.test(refusedTaken) && vaultEnv(bot.id).ZAMMAD_TOKEN === 'tok-abcdefghijkl');
const second = await installPackage(again, { stagingId: again.stagingId, approval: 'read', share: ['ZAMMAD_TOKEN'], model: 'codex' });
check('the second gets the next name and folder', second.bot.name === 'Susanne 2' && second.bot.folder.endsWith('/support-2') && second.bot.model === 'codex', second.bot);
check('a shared secret reaches the second bot too', vaultEnv(second.bot.id).ZAMMAD_TOKEN === 'tok-abcdefghijkl' && vaultEnv(bot.id).ZAMMAD_TOKEN === 'tok-abcdefghijkl');
check('no MCP server without confirmation', !fs.existsSync(path.join(second.bot.folder, '.mcp.json')));

// ---- a vault entry for every bot is not narrowed
saveVaultEntry({ id: '', name: 'SLACK_HOOK_URL', note: '', bots: null, value: 'https://hooks.example.org/x' });
check('an entry for every bot stays for every bot', vaultEntries().find((e) => e.name === 'SLACK_HOOK_URL')?.bots === null);

fs.rmSync(tmp, { recursive: true, force: true });
if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
