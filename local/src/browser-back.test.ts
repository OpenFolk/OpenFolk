// The page a bot left open for the user comes back when they open the browser after it was ended (agent.ts
// browserPagesBack), through the backend's own frames:  node local/src/browser-back.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-browser-back-'));
process.env.DATA_DIR = path.join(root, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = root;
process.env.MACHINE_NAME = 'desk';
const { findBrowser, stopBotBrowser, runningBrowsers } = await import('./bot-browser.ts');
if (!findBrowser(process.env) || process.env.CI) {
    console.log('ok     skipped: no browser here (or CI)');
    process.exit(0);
}
const bots = await import('./bots.ts');
const { saveMachineSettings, machineSettings } = await import('./machine-settings.ts');
const { BotManager } = await import('./agent.ts');
const { connectCdp } = await import('./cdp.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

// without a window: a test never opens one on the desktop of the person at the computer
saveMachineSettings({ ...machineSettings(), botBrowserHidden: true, botBrowserShared: false });
const folder = path.join(root, 'bot');
fs.mkdirSync(folder, { recursive: true });
bots.saveBot({ id: 'ann', name: 'Ann', role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never', machine: 'desk' });
type Frame = { type: string; id?: string; tabs?: { url: string }[]; message?: string; window?: boolean };
const frames: Frame[] = [];
const m = new BotManager((f) => frames.push(f as never), () => undefined) as unknown as { handle: (f: unknown, cid: string) => void; close: () => void };
const until = async (what: () => boolean) => { for (let i = 0; i < 150 && !what(); i++) await new Promise((ok) => setTimeout(ok, 100)); return what(); };
const shows = (id: string, url: string) => frames.some((f) => f.type === 'browser_view_state' && f.id === id && f.tabs?.some((x) => x.url === url));
const errors = () => frames.filter((f) => f.type === 'error');

// .invalid never resolves: the address stays in the tab and nothing leaves the machine
const PAGE = 'https://sign-in.invalid/login';
const open = (id: string) => m.handle({ type: 'browser_view_open', botId: 'ann', id, width: 800, height: 600 }, 'c1');
open('v1');
check('the view opens on an empty browser', await until(() => shows('v1', 'about:blank')), [frames.map((f) => f.type), errors()]);
const [profile] = runningBrowsers();
const port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n');
const cdp = await connectCdp(`ws://127.0.0.1:${port[0]}${port[1].trim()}`);
await cdp.call('Target.createTarget', { url: PAGE });
check('the bot opens a page', await until(() => shows('v1', PAGE)));
cdp.close();
await stopBotBrowser(profile);
check('ended: the view says so', await until(() => frames.some((f) => f.type === 'browser_view_closed' && f.id === 'v1')));
open('v2');
check('opened again: the page is back', await until(() => shows('v2', PAGE)), [frames.filter((f) => f.id === 'v2' && f.tabs), errors()]);
await stopBotBrowser(profile);
await until(() => frames.some((f) => f.type === 'browser_view_closed' && f.id === 'v2'));
m.handle({ type: 'browser_show', botId: 'ann' }, 'c1');
check('no window by choice: the app shows the view', await until(() => frames.some((f) => f.type === 'browser_shown' && f.window === false)), errors());
open('v3');
check('… with the page back', await until(() => shows('v3', PAGE)));
await stopBotBrowser(profile);
m.close();
await new Promise((ok) => setTimeout(ok, 500));
removeTree(root);
process.exit(failures ? 1 : 0);
