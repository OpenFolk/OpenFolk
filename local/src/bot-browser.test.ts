// A bot's browser: found, started once with its own profile, taken over after a restart, ended.
//   node local/src/bot-browser.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { browserOnDesktop, browserRunning, browserSecret, endWhenUnused, findBrowser, needsHeadless, onBrowserExit, profileOfSecret, startBotBrowser, stopAllBrowsers, stopBotBrowser, takePages } from './bot-browser.ts';
import { connectCdp } from './cdp.ts';
import { removeTree } from './remove-tree.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || !detail ? '' : `: ${detail}`}`); if (!ok) failed++; };

check('BROWSER_PATH wins when the file exists', findBrowser({ BROWSER_PATH: process.execPath }) === process.execPath);
const missing = path.join(os.tmpdir(), 'no-such-browser.exe');
check('a BROWSER_PATH that does not exist is not taken', findBrowser({ BROWSER_PATH: missing }) !== missing);
check('a server without display is headless, Windows never', needsHeadless({}) === (process.platform === 'linux') && !needsHeadless({ DISPLAY: ':0' }));
const s1 = browserSecret('/p/a');
check('a profile keeps its secret', s1 === browserSecret('/p/a') && /^[0-9a-f]{48}$/.test(s1) && s1 !== browserSecret('/p/b'));
check('the secret names the profile, an unknown one nothing', profileOfSecret(s1) === '/p/a' && profileOfSecret('00') === null);

// A browser that quits before it answers (no display for its window, #118): the start fails at once, saying why
{
    const gone = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-browser-gone-'));
    const began = Date.now();
    // Node refuses Chrome's flags and exits at once, as Chromium does without a display
    const error = await startBotBrowser(path.join(gone, 'bot'), { exe: process.execPath, headless: false }).then(() => null, (e: Error) => e);
    check('a browser that quits: the start fails at once, not after the time limit', Boolean(error?.message.startsWith('browser exited')) && Date.now() - began < 10_000, `${error?.message} after ${Date.now() - began} ms`);
    check('… and may be started again', !browserRunning(path.join(gone, 'bot')));
    fs.rmSync(gone, { recursive: true, force: true });
}

// The address the bot's tool asks: a browser that cannot start answers with the reason, not a bare 404 (#118)
{
    const { localPort, setBrowserVersion } = await import('./mcp-http.ts');
    setBrowserVersion(async () => { throw new Error('browser exited (code 1)'); });
    const port = await localPort();
    const r = await fetch(`http://127.0.0.1:${port}/browser/ab12/json/version/`);
    const body = await r.json().catch(() => null) as { error?: string } | null;
    check('a failed start: 502 with the reason', r.status === 502 && Boolean(body?.error?.includes('browser exited (code 1)')), `${r.status} ${JSON.stringify(body)}`);
    setBrowserVersion(async () => null);
    check('unknown browser: still 404', (await fetch(`http://127.0.0.1:${port}/browser/ab12/json/version/`)).status === 404);
}

// The end of an unused browser counts from its last use, not from when the watch began (2026-12-27: a page left open for
// the user was gone minutes after the bot's answer)
{
    const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
    let used = true;
    let shown = true;
    let ends = 0;
    const began = Date.now();
    let endedAt = 0;
    endWhenUnused({ used: () => used, shown: async () => shown, end: () => { ends++; endedAt = Date.now(); }, idleMs: 600, checkMs: 20 });
    await wait(500);
    used = false;
    const free = Date.now();
    await wait(300);
    check('work that just ended leaves the whole time', ends === 0 && Date.now() - began > 600);
    await wait(700);
    check('a window someone may be working in stays', ends === 0);
    shown = false;
    await wait(1100);
    check('unused and out of sight: ended, once', ends === 1 && endedAt - free >= 600, `${ends}`);
    const stop = endWhenUnused({ used: () => false, shown: async () => false, end: () => { ends++; }, idleMs: 50, checkMs: 10 });
    stop();
    await wait(150);
    check('a watch that was stopped ends nothing', ends === 1);
}

const exe = findBrowser(process.env);
if (!exe || process.env.CI) {
    console.log('ok     skipped: no browser here (or CI)');
    process.exit(failed ? 1 : 0);
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-browser-'));
const profile = path.join(root, 'bot-a');
const opts = { exe, headless: true };
const [a, again] = await Promise.all([startBotBrowser(profile, opts), startBotBrowser(profile, opts)]);
check('started: a port and the browser\'s WebSocket address', a.port > 0 && a.wsUrl.startsWith(`ws://127.0.0.1:${a.port}/devtools/browser/`), a.wsUrl);
check('two starts at once give the same browser', again.port === a.port);
check('the profile is its own folder', fs.existsSync(path.join(profile, 'DevToolsActivePort')));
const v = await (await fetch(`http://127.0.0.1:${a.port}/json/version`)).json() as { webSocketDebuggerUrl: string };
check('it answers on its port', v.webSocketDebuggerUrl === a.wsUrl, v.webSocketDebuggerUrl);

// a restarted backend knows nothing of it: the port file leads to the same browser
const fresh = await import(`./bot-browser.ts?restart=${Date.now()}`) as typeof import('./bot-browser.ts');
const adopted = await fresh.startBotBrowser(profile, opts);
check('after a restart the running browser is taken over', adopted.wsUrl === a.wsUrl, adopted.wsUrl);
await fresh.stopBotBrowser(profile);

const gone = await fetch(`http://127.0.0.1:${a.port}/json/version`).then(() => false, () => true);
check('stopped: the port is closed', gone);
await stopBotBrowser(profile);
check('… and it is no longer listed', !browserRunning(profile));

const b = await startBotBrowser(profile, opts);
check('started again on the same profile', b.port > 0 && b.port !== a.port);
check('started out of sight by the backend: no window', !(await browserOnDesktop(profile)));
await stopBotBrowser(profile);

// Started by someone else (the desktop app in the user's session): here a detached process of the test
const desk = path.join(root, 'bot-desk');
let launched: string[] = [];
const viaDesktop = { exe, headless: false, launch: async (x: string, args: string[]) => {
    launched = args;
    // headless here, so no window opens during the test
    spawn(x, [...args.slice(0, -1), '--headless=new', 'about:blank'], { stdio: 'ignore', detached: true }).unref();
    return true;
} };
const d = await startBotBrowser(desk, viaDesktop);
check('the desktop app gets the whole command line', launched.includes(`--user-data-dir=${desk}`) && launched.at(-1) === 'about:blank', launched.join(' '));
check('started by the desktop app: a window, marked in the profile', d.port > 0 && await browserOnDesktop(desk) && fs.existsSync(path.join(desk, 'openfolk-desktop')));
const again2 = await import(`./bot-browser.ts?desk=${Date.now()}`) as typeof import('./bot-browser.ts');
await again2.startBotBrowser(desk, { exe, headless: true });
check('taken over after a restart: still known as a window', await again2.browserOnDesktop(desk));
await again2.stopAllBrowsers();
check('the backend stops: the window stays', await fetch(`http://127.0.0.1:${d.port}/json/version`).then(() => true, () => false));
await stopAllBrowsers();
let ended = '';
onBrowserExit((p) => { ended = p; });
const cdp = await connectCdp(d.wsUrl);
await cdp.call('Browser.close').catch(() => undefined);
for (let i = 0; i < 40 && ended !== desk; i++) await new Promise((ok) => setTimeout(ok, 200));
check('closed by the user: noticed without a child process', ended === desk && !browserRunning(desk), ended);
await again2.stopBotBrowser(desk);
// The desktop app answers only once the browser lets go of its pipes, or too late (2026-12-27): a window all the same
const slow = path.join(root, 'bot-slow');
const slowBegan = Date.now();
await startBotBrowser(slow, { exe, headless: false, launch: async (x, args) => {
    await viaDesktop.launch(x, args);
    await new Promise((ok) => setTimeout(ok, 15_000).unref());
    return false;
} });
check('a late answer of the desktop app: a window, and not waited for', await browserOnDesktop(slow) && fs.existsSync(path.join(slow, 'openfolk-desktop')) && Date.now() - slowBegan < 12_000, `${Date.now() - slowBegan} ms`);
// what it showed is kept for the user who comes back, but not pages of this machine
{
    const local = http.createServer((_q, r) => r.end('x')).listen(0, '127.0.0.1');
    await new Promise((ok) => local.once('listening', ok));
    const w = await connectCdp((await startBotBrowser(slow, opts)).wsUrl);
    // .invalid never resolves: the address stays, nothing leaves the machine
    await w.call('Target.createTarget', { url: 'https://sign-in.invalid/login' });
    await w.call('Target.createTarget', { url: `http://127.0.0.1:${(local.address() as { port: number }).port}/` });
    await new Promise((ok) => setTimeout(ok, 1000));
    w.close();
    await stopBotBrowser(slow);
    local.close();
    const kept = takePages(slow);
    check('ended: its pages are kept, without those of this machine', JSON.stringify(kept) === '["https://sign-in.invalid/login"]', JSON.stringify(kept));
    check('… and given once', takePages(slow).length === 0);
}
const refused = await startBotBrowser(path.join(root, 'bot-none'), { exe, headless: true, launch: async () => true });
check('headless: never handed to the desktop app', refused.port > 0 && !(await browserOnDesktop(path.join(root, 'bot-none'))));
await stopBotBrowser(path.join(root, 'bot-none'));
await new Promise((ok) => setTimeout(ok, 500));
await removeTree(root);
process.exit(failed ? 1 : 0);
