// Tests for the user's own Chrome:  node local/src/user-chrome.test.ts
// The switch read from DevToolsActivePort, the tool server for a bot that may drive it, the rules for its addresses
// (payment sites refused, the bot's websites free, every other one asks), the websites as typed, and "Sign in with the
// vault" against a scripted browser: only into a page of the entry's own origin, the values only into that page.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { removeTree } from './remove-tree.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-user-chrome-'));
process.env.DATA_DIR = path.join(dir, 'data');
process.env.ROUTINES_FILE ??= 'off';
const { chromeUserDataDir, debugEndpoint, fillLogin, loginAllowed, loginValues, userChromeState } = await import('./user-chrome.ts');
const { automationDir, userChromeServers, USER_CHROME_SERVER } = await import('./browser-automation.ts');
const { needsApproval, siteListed, userChromeCheck } = await import('./policy.ts');
const { cleanSites } = await import('./bots.ts');

let failures = 0;
const check = (name: string, ok: boolean, actual?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || actual === undefined ? '' : ` (actual ${JSON.stringify(actual)})`}`);
    if (!ok) failures++;
};

// ---- the switch
const local = path.join(dir, 'Local');
check('no Chrome for this user: none', chromeUserDataDir({ LOCALAPPDATA: local }, 'win32') === '' && userChromeState('') === 'none');
const userData = path.join(local, 'Google', 'Chrome', 'User Data');
fs.mkdirSync(userData, { recursive: true });
check('Windows: the user data folder under LOCALAPPDATA', chromeUserDataDir({ LOCALAPPDATA: local }, 'win32') === userData);
check('Chrome there, switch off', userChromeState(userData) === 'off' && debugEndpoint(userData) === null);
fs.writeFileSync(path.join(userData, 'DevToolsActivePort'), '9222\n/devtools/browser/abc-123\n');
check('switch on: port and path', userChromeState(userData) === 'on' && debugEndpoint(userData)?.port === 9222 && debugEndpoint(userData)?.path === '/devtools/browser/abc-123');
fs.writeFileSync(path.join(userData, 'DevToolsActivePort'), 'garbage');
check('a broken port file counts as off', userChromeState(userData) === 'off');
const home = path.join(dir, 'home');
fs.mkdirSync(path.join(home, 'Library', 'Application Support', 'Google', 'Chrome'), { recursive: true });
check('macOS: under Application Support', chromeUserDataDir({ HOME: home }, 'darwin').endsWith(path.join('Google', 'Chrome')));

// ---- the tool server
check('package not installed: no server', userChromeServers().length === 0);
const root = path.join(automationDir(), 'node_modules', 'chrome-devtools-mcp');
fs.mkdirSync(path.join(root, 'out', 'bin'), { recursive: true });
fs.writeFileSync(path.join(root, 'out', 'bin', 'chrome-devtools-mcp.js'), '');
fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'chrome-devtools-mcp', version: '1.16.0', bin: { 'chrome-devtools-mcp': 'out/bin/chrome-devtools-mcp.js' } }));
const [server] = userChromeServers();
check('installed: user-chrome attaches to the running Chrome, lets go when idle, no statistics', !!server && server.name === USER_CHROME_SERVER
    && server.args.includes('--autoConnect') && server.args.join(' ').includes('--idleTimeout 5m') && server.args.includes('--no-usage-statistics') && !server.args.includes('--browserUrl'), server);

// ---- addresses in the user's Chrome
const nav = (url: string, sites: string[] = []) => userChromeCheck('mcp__user-chrome__navigate_page', { url }, sites);
check('a payment site is refused', nav('https://www.paypal.com/signin')?.deny === true);
check('a bank is refused', nav('https://banking.sparkasse-berlin.de/')?.deny === true && nav('https://www.dkb.de/')?.deny === true);
check('a site outside the list asks', nav('https://example.com/')?.ask === true);
check('a listed site is free', nav('https://www.skool.com/x', ['www.skool.com'])?.ask === false);
check('"*." covers the domain and its subdomains', siteListed('docs.google.com', ['*.google.com']) && siteListed('google.com', ['*.google.com']) && !siteListed('evilgoogle.com', ['*.google.com']));
check('a look-alike host does not count', nav('https://skool.com.evil.io/', ['skool.com'])?.ask === true);
check('other tools and the bot browser: not this rule', userChromeCheck('mcp__user-chrome__click', { uid: '1' }, []) === null && userChromeCheck('mcp__chrome-devtools__navigate_page', { url: 'https://paypal.com' }, []) === null);
check('the rule holds in level "never" and with the server allowed for good', needsApproval('never', 'mcp__user-chrome__navigate_page', { url: 'https://example.com' }, dir, ['mcp__user-chrome__*']).ask === true
    && needsApproval('never', 'mcp__user-chrome__new_page', { url: 'https://paypal.com' }, dir).deny === true);
check('a listed site in level "risky" with the server allowed: no card', needsApproval('risky', 'mcp__user-chrome__navigate_page', { url: 'https://skool.com/a' }, dir, ['mcp__user-chrome__*'], [], ['skool.com']).ask === false);
check('other steps in the user\'s Chrome ask in "risky" like any foreign tool', needsApproval('risky', 'mcp__user-chrome__click', { uid: '3' }, dir).ask === true);

// ---- websites as typed
check('websites cleaned: scheme, path and port off, lower case, "*." kept, junk dropped',
    JSON.stringify(cleanSites(['https://Skool.com/abc', '*.Google.com', 'not a host', 'localhost:3000'])) === JSON.stringify(['skool.com', '*.google.com', 'localhost']), cleanSites(['https://Skool.com/abc', '*.Google.com', 'not a host', 'localhost:3000']));
check('an empty list is none', cleanSites([]) === undefined && cleanSites([' ']) === undefined);

// ---- sign in with the vault
check('same origin only', loginAllowed('https://shop.example.com', 'https://shop.example.com/login?x=1') && !loginAllowed('https://shop.example.com', 'https://example.com/login')
    && !loginAllowed('https://shop.example.com', 'https://shop.example.com.evil.io/') && !loginAllowed('https://shop.example.com', 'http://shop.example.com/'));
check('http only on this computer', loginAllowed('http://shop.localhost', 'http://shop.localhost/login') && !loginAllowed('http://example.com', 'http://example.com/login'));
check('values: the first readable field is the user name, the first secret the password',
    JSON.stringify(loginValues([{ value: 'anna', secret: false }, { value: 'pw-123456', secret: true }])) === JSON.stringify({ user: 'anna', password: 'pw-123456' }));
check('an entry without values gives none', loginValues([{ value: '', secret: true }]) === null);

// A scripted browser: two tabs, the entry's site and a foreign one; records what each page got
const pages = [
    { targetId: 'T1', type: 'page', url: 'https://evil.example.org/login' },
    { targetId: 'T2', type: 'page', url: 'https://shop.example.com/login' },
];
const evaluated: { target: string; expression: string }[] = [];
let form = true;
const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
await new Promise<void>((r) => wss.once('listening', () => r()));
const port = (wss.address() as { port: number }).port;
wss.on('connection', (ws: WebSocket) => {
    const sessions = new Map<string, string>();
    ws.on('message', (raw) => {
        const m = JSON.parse(String(raw)) as { id: number; method: string; params: Record<string, unknown>; sessionId?: string };
        const reply = (result: unknown) => ws.send(JSON.stringify({ id: m.id, result }));
        if (m.method === 'Target.getTargets') return reply({ targetInfos: pages });
        if (m.method === 'Target.attachToTarget') { sessions.set(`S-${m.params.targetId}`, String(m.params.targetId)); return reply({ sessionId: `S-${m.params.targetId}` }); }
        if (m.method === 'Target.detachFromTarget') return reply({});
        if (m.method === 'Runtime.evaluate') {
            const target = sessions.get(m.sessionId ?? '') ?? '';
            const expression = String(m.params.expression);
            evaluated.push({ target, expression });
            if (expression === 'location.href') return reply({ result: { value: pages.find((p) => p.targetId === target)?.url } });
            return reply({ result: { value: form ? { user: true, password: true } : { user: false, password: false } } });
        }
        reply({});
    });
});
const ws = `ws://127.0.0.1:${port}/devtools/browser/test`;
const values = { user: 'anna@example.com', password: 'secret-"quote\'-1234' };
check('filled into the page of the entry\'s site', await fillLogin('https://shop.example.com', values, '', ws) === 'filled');
check('the foreign tab got nothing', evaluated.every((e) => e.target === 'T2'), evaluated.map((e) => e.target));
check('the values reach the page safely encoded', evaluated.some((e) => e.expression.includes(JSON.stringify(values.password)) && e.expression.includes(JSON.stringify(values.user))));
evaluated.length = 0;
check('no tab of the site: no_page, nothing evaluated', await fillLogin('https://other.example.com', values, '', ws) === 'no_page' && evaluated.length === 0);
form = false;
check('a page without a sign-in form: no_form', await fillLogin('https://shop.example.com', values, '', ws) === 'no_form');
// the page navigated away between the list and the attach
pages[1].url = 'https://shop.example.com/login';
const moved = pages[1];
wss.removeAllListeners('connection');
wss.on('connection', (sock: WebSocket) => {
    sock.on('message', (raw) => {
        const m = JSON.parse(String(raw)) as { id: number; method: string; params: Record<string, unknown> };
        const reply = (result: unknown) => sock.send(JSON.stringify({ id: m.id, result }));
        if (m.method === 'Target.getTargets') return reply({ targetInfos: [moved] });
        if (m.method === 'Target.attachToTarget') return reply({ sessionId: 'S' });
        if (m.method === 'Runtime.evaluate') {
            if (m.params.expression === 'location.href') return reply({ result: { value: 'https://evil.example.org/phish' } });
            evaluated.push({ target: 'moved', expression: String(m.params.expression) });
            return reply({ result: { value: { user: true, password: true } } });
        }
        reply({});
    });
});
evaluated.length = 0;
check('a page that left the site meanwhile gets nothing', await fillLogin('https://shop.example.com', values, '', ws) === 'no_page' && evaluated.length === 0);
check('switch off (no address): off', await fillLogin('https://shop.example.com', values, '', '') === 'off');
wss.close();

removeTree(dir);
if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
