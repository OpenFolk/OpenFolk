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

check('nothing configured: OpenFolk only', JSON.stringify(connectorsFor(folder, { browser: false, claudeAi: false })) === '["OpenFolk"]');
fs.writeFileSync(path.join(folder, '.mcp.json'), JSON.stringify({ mcpServers: { skool: { command: 'node', env: { TOKEN: 'secret-value' } } } }));
fs.writeFileSync(path.join(claude, '.claude.json'), JSON.stringify({ mcpServers: { github: {}, Skool: {} }, projects: { [folder]: { mcpServers: { hub: {} } }, '/other': { mcpServers: { elsewhere: {} } } } }));
const all = connectorsFor(folder, { browser: true, claudeAi: true });
// the folder's server wins over one of the same name in the user config, as in Claude Code (2026-12-16)
check('all sources, each once, the folder\'s marked', JSON.stringify(all) === JSON.stringify(['OpenFolk', 'Browser (Playwright, Chrome DevTools)', 'skool (project)', 'hub', 'github', 'claude.ai connectors of the account']), all);
const list = connectorListFor(folder, { browser: true, claudeAi: true });
check('the list names where each comes from', JSON.stringify(list.map((c) => `${c.name}:${c.source}`)) === JSON.stringify(['OpenFolk:openfolk', 'Browser (Playwright, Chrome DevTools):browser', 'skool:folder', 'hub:userProject', 'github:user', 'claude.ai connectors of the account:claudeAi']), list);
check('another folder\'s servers are not listed', !all.includes('elsewhere'));
check('no setting of a server comes along', !JSON.stringify(all).includes('secret-value'));
fs.writeFileSync(path.join(folder, '.mcp.json'), '{ broken');
check('a broken config is skipped', connectorsFor(folder, { browser: false, claudeAi: false }).includes('hub'));

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
