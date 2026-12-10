// Tests for the browser automation:  node local/src/browser-automation.test.ts
// Not set up: no tool servers. Set up (packages in the data folder): Playwright and Chrome DevTools at the bot's browser
// address, with the backend's Node; Codex gets them as -c overrides of its config.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { removeTree } from './remove-tree.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-automation-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
const { automationDir, automationServers, automationStatus, botBrowserServers } = await import('./browser-automation.ts');
const { codexMcpConfig } = await import('./codex.ts');

let failures = 0;
const check = (name: string, ok: boolean, actual?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || actual === undefined ? '' : ` (actual ${JSON.stringify(actual)})`}`);
    if (!ok) failures++;
};
const URL_ = 'http://127.0.0.1:4711/browser/abc';

check('not set up: missing, no tool servers', automationStatus().state === 'missing' && automationServers(URL_, dir).length === 0, automationStatus());

// what npm install leaves: each package with its bin
const fake = (pkg: string, version: string, bin: Record<string, string>) => {
    const root = path.join(automationDir(), 'node_modules', pkg);
    for (const rel of Object.values(bin)) {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        fs.writeFileSync(path.join(root, rel), '');
    }
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: pkg, version, bin }));
};
fake('@playwright/mcp', '0.0.86', { 'playwright-mcp': 'cli.js' });
check('one package only: still missing', automationStatus().state === 'missing');
fake('chrome-devtools-mcp', '1.15.0', { 'chrome-devtools': 'out/bin/chrome-devtools.js', 'chrome-devtools-mcp': 'out/bin/chrome-devtools-mcp.js' });
const s = automationStatus();
check('both: ready with their versions', s.state === 'ready' && s.versions?.playwright === '0.0.86' && s.versions?.devtools === '1.15.0', s);

const servers = automationServers(URL_, path.join(dir, 'out', 'anna'));
const pw = servers.find((m) => m.name === 'playwright');
const dt = servers.find((m) => m.name === 'chrome-devtools');
check('Playwright at the bot\'s browser, run by the backend\'s Node', !!pw && pw.command === process.execPath && pw.args[0].endsWith('cli.js') && pw.args.join(' ').includes(`--cdp-endpoint ${URL_}`)
    && pw.args.join(' ').includes(`--output-dir ${path.join(dir, 'out', 'anna')}`), pw);
check('Chrome DevTools: its own bin, the same browser, no statistics to Google', !!dt && dt.args[0].endsWith('chrome-devtools-mcp.js') && dt.args.join(' ').includes(`--browserUrl ${URL_}`)
    && dt.args.includes('--no-usage-statistics') && dt.args.includes('--no-performance-crux'), dt);
check('plain Node: no Electron variable', Object.keys(pw?.env ?? {}).length === 0, pw?.env);

// per bot (Bot.browserTools): all as the machine has them, Playwright only, none
const names = (b: { browserTools?: 'playwright' | 'none' }) => botBrowserServers(b, servers).map((m) => m.name).join(',');
check('a bot without a choice: what the machine has', names({}) === 'playwright,chrome-devtools', names({}));
check('Playwright only', names({ browserTools: 'playwright' }) === 'playwright');
check('none', names({ browserTools: 'none' }) === '');

const c = codexMcpConfig([{ name: 'playwright', command: 'C:\\node\\node.exe', args: ['C:\\x\\cli.js', '--cdp-endpoint', URL_], env: { ELECTRON_RUN_AS_NODE: '1' } }]);
check('Codex: command, args and env as TOML overrides', JSON.stringify(c) === JSON.stringify([
    '-c', 'mcp_servers.playwright.command="C:\\\\node\\\\node.exe"',
    '-c', `mcp_servers.playwright.args=["C:\\\\x\\\\cli.js","--cdp-endpoint","${URL_}"]`,
    '-c', 'mcp_servers.playwright.env={ ELECTRON_RUN_AS_NODE = "1" }',
]), c);
check('Codex without servers: nothing', codexMcpConfig([]).length === 0);

removeTree(dir);
if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
