// Tests for the connectors on the bot's page (wish of the user, 2026-12-10):  node local/src/connectors.test.ts
// The names of the MCP servers a Claude session of the bot gets: OpenFolk's own, the browser when on, those of its
// folder (.mcp.json, marked "project"), of Claude Code's user config for the folder and for all, the claude.ai
// connectors when on. Names only, never their settings; each once.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-conn-'));
const claude = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-conn-claude-'));
process.env.CLAUDE_CONFIG_DIR = claude;
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-conn-bot-'));
const { connectorListFor, connectorsFor } = await import('./files.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

check('nothing configured: OpenFolk only', JSON.stringify(connectorsFor(folder, { browser: false, claudeAi: [] })) === '["OpenFolk"]');
fs.writeFileSync(path.join(folder, '.mcp.json'), JSON.stringify({ mcpServers: { skool: { command: 'node', env: { TOKEN: 'secret-value' } } } }));
fs.writeFileSync(path.join(claude, '.claude.json'), JSON.stringify({ mcpServers: { github: {}, Skool: {} }, projects: { [folder]: { mcpServers: { hub: {} } }, '/other': { mcpServers: { elsewhere: {} } } } }));
const account = [{ name: 'Gmail', source: 'claudeAi' as const, on: false }, { name: 'Spotify', source: 'claudeAi' as const, on: true }];
const all = connectorsFor(folder, { browser: true, claudeAi: account });
// the folder's server wins over one of the same name in the user config, as in Claude Code (2026-12-16)
check('all sources, each once, the folder\'s marked', JSON.stringify(all) === JSON.stringify(['OpenFolk', 'Browser (Playwright, Chrome DevTools)', 'skool (project)', 'hub', 'github', 'Spotify']), all);
const list = connectorListFor(folder, { browser: true, claudeAi: account });
check('the list names where each comes from', JSON.stringify(list.map((c) => `${c.name}:${c.source}`)) === JSON.stringify(['OpenFolk:openfolk', 'Browser (Playwright, Chrome DevTools):browser', 'skool:folder', 'hub:userProject', 'github:user', 'Gmail:claudeAi', 'Spotify:claudeAi']), list);
check('another folder\'s servers are not listed', !all.includes('elsewhere'));
check('no setting of a server comes along', !JSON.stringify(all).includes('secret-value'));
fs.writeFileSync(path.join(folder, '.mcp.json'), '{ broken');
check('a broken config is skipped', connectorsFor(folder, { browser: false, claudeAi: [] }).includes('hub'));

// ---- the claude.ai connectors per bot (Bot.connectors, 2026-12-27): none unless named
{
    const c = await import('./claude-connectors.ts');
    const home = await import('./engine-home.ts');
    const { saveMachineSettings } = await import('./machine-settings.ts');
    const { claudeAiConnectorList } = await import('./files.ts');
    const { inAccount } = await import('./store.ts');
    const text = JSON.stringify;
    fs.writeFileSync(path.join(claude, '.claude.json'), text({ claudeAiMcpEverConnected: ['claude.ai Spotify', 'claude.ai Google Drive', 'claude.ai Gmail', 7] }));
    check('the known ones, by name', text(c.connectorsIn(path.join(claude, '.claude.json'))) === '["Gmail","Google Drive","Spotify"]');
    check('no config: none known', c.connectorsIn(path.join(claude, 'missing.json')).length === 0);
    const settings = (names?: string[]) => inAccount('main', () => home.claudeSettings('subscription', names));
    const off = (s: { disableClaudeAiConnectors?: boolean }) => s.disableClaudeAiConnectors === true;
    saveMachineSettings({ claudeAiConnectors: false });
    check('the machine switch off: all out, whatever the bot has', off(settings()) && off(settings(['Spotify'])));
    check('… and the page says the choice waits', text(claudeAiConnectorList(['Spotify']).filter((x) => x.on)) === '[{"name":"Spotify","source":"claudeAi","on":true,"waiting":true}]', claudeAiConnectorList(['Spotify']));
    saveMachineSettings({ claudeAiConnectors: true });
    check('the switch on, a bot without any: all out', off(settings()) && off(settings([])));
    const one = settings(['spotify']);
    check('a bot with one: the others denied, by the name Claude Code gives them', !off(one) && text(one.deniedMcpServers) === '[{"serverName":"claude.ai Gmail"},{"serverName":"claude.ai Google Drive"}]', one);
    check('the page: each with on or off, a chosen one not known yet too', text(claudeAiConnectorList(['Notion', 'Spotify']).map((x) => `${x.name}:${x.on}`)) === '["Gmail:false","Google Drive:false","Notion:true","Spotify:true"]', claudeAiConnectorList(['Notion', 'Spotify']));
    saveMachineSettings({ claudeAiConnectors: false });

    const refused = (tool: string, input: Record<string, unknown> = {}, has: string[] = ['Google Drive']) => Boolean(c.connectorRefusal(tool, input, has));
    check('a tool of a connector the bot has passes', !refused('mcp__claude_ai_Google_Drive__search_files'));
    check('… of another one is refused, also a new one nobody denied', refused('mcp__claude_ai_Gmail__search_threads') && refused('mcp__claude_ai_Brand_New__x'));
    check('… one whose name only begins the same too', refused('mcp__claude_ai_Google_Drive_Admin__x') && refused('mcp__claude_ai_Google__x'));
    check('a bot without any: every one refused', refused('mcp__claude_ai_Spotify__search', {}, []));
    check('other servers are not its business', !refused('mcp__github__search') && !refused('mcp__openfolk__message_bot') && !refused('Bash'));
    check('the resource tools: only a connector it has, and named', refused('ReadMcpResourceTool', { server: 'claude.ai Gmail', uri: 'x' }) && !refused('ReadMcpResourceTool', { server: 'claude.ai Google Drive', uri: 'x' })
        && refused('ListMcpResourcesTool') && !refused('ListMcpResourcesTool', { server: 'github' }) && !refused('ListMcpResourcesTool', {}, []));
}

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
