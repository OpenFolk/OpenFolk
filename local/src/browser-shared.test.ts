// One browser for the bots of a machine (MachineSettings.botBrowserShared), through the backend's own address and
// frames, with a real browser:  node local/src/browser-shared.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-browser-shared-'));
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
saveMachineSettings({ ...machineSettings(), botBrowserHidden: true });
check('the bots share one browser unless switched off', machineSettings().botBrowserShared);
const folder = path.join(root, 'bot');
fs.mkdirSync(folder, { recursive: true });
for (const [id, ownBrowser] of [['ann', false], ['ben', false], ['cora', true]] as const) {
    bots.saveBot({ id, name: id, role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never', machine: 'desk', ...(ownBrowser ? { ownBrowser } : {}) });
}
type Frame = { type: string; id?: string; tabs?: { url: string }[]; message?: string };
const frames: Frame[] = [];
const m = new BotManager((f) => frames.push(f as never), () => undefined) as unknown as {
    handle: (f: unknown, cid: string) => void; close: () => void; startBrowsers: () => void; browserPort: number; browserUrl: (botId: string) => string;
};
const until = async (what: () => boolean) => { for (let i = 0; i < 150 && !what(); i++) await new Promise((ok) => setTimeout(ok, 100)); return what(); };
const errors = () => frames.filter((f) => f.type === 'error');
m.startBrowsers();
await until(() => m.browserPort > 0);

/** What a bot's browser tool does first: ask the bot's address where the browser is, and connect there. */
const tool = async (botId: string) => {
    const r = await fetch(`${m.browserUrl(botId)}/json/version/`);
    const { webSocketDebuggerUrl } = await r.json() as { webSocketDebuggerUrl: string };
    return { url: webSocketDebuggerUrl, cdp: await connectCdp(webSocketDebuggerUrl) };
};
const tabs = async (cdp: Awaited<ReturnType<typeof connectCdp>>) => (await cdp.call<{ targetInfos: { type: string; url: string }[] }>('Target.getTargets')).targetInfos.filter((x) => x.type === 'page').map((x) => x.url);

// .invalid never resolves: the address stays in the tab and nothing leaves the machine
const A = 'https://ann.invalid/login';
const B = 'https://ben.invalid/login';
const ann = await tool('ann');
const ben = await tool('ben');
check('two bots, one browser', runningBrowsers().length === 1 && path.basename(runningBrowsers()[0]) === '@shared', runningBrowsers().map((p) => path.basename(p)));
check('each reaches it through the backend, not directly', ann.url.includes(`:${m.browserPort}/browser/`) && ben.url !== ann.url, [ann.url.replace(/[0-9a-f]{20,}/g, '…'), ben.url.replace(/[0-9a-f]{20,}/g, '…')]);
check('a bot starts with no tab of another', (await tabs(ann.cdp)).length === 0 && (await tabs(ben.cdp)).length === 0, [await tabs(ann.cdp), await tabs(ben.cdp)]);
await ann.cdp.call('Target.createTarget', { url: A });
await ben.cdp.call('Target.createTarget', { url: B });
const [seenA, seenB] = [await tabs(ann.cdp), await tabs(ben.cdp)];
check('each sees the tab it opened and not the other\'s', seenA.join() === A && seenB.join() === B, [seenA, seenB]);

const cora = await tool('cora');
check('a bot that keeps its own browser gets one', runningBrowsers().length === 2 && runningBrowsers().some((p) => path.basename(p) === 'cora') && !cora.url.includes(`:${m.browserPort}/`), runningBrowsers().map((p) => path.basename(p)));
check('… without the others\' tabs', !(await tabs(cora.cdp)).some((u) => u === A || u === B), await tabs(cora.cdp));

const refused = await new Promise<boolean>((ok) => {
    const ws = new WebSocket(ann.url, { origin: 'https://evil.example' });
    ws.once('open', () => { ws.close(); ok(false); });
    ws.once('error', () => ok(true));
});
check('a web page cannot connect to a bot\'s browser address', refused);

const shows = (id: string, url: string) => frames.some((f) => f.type === 'browser_view_state' && f.id === id && f.tabs?.some((x) => x.url === url));
const last = (id: string) => frames.findLast((f) => f.type === 'browser_view_state' && f.id === id)?.tabs?.map((x) => x.url) ?? [];
m.handle({ type: 'browser_view_open', botId: 'ann', id: 'v1', width: 800, height: 600 }, 'c1');
check('the view of a bot shows its tab', await until(() => shows('v1', A)), [last('v1'), errors()]);
check('… and not the other bot\'s', !last('v1').includes(B), last('v1'));

for (const c of [ann, ben, cora]) c.cdp.close();
const shared = runningBrowsers().find((p) => path.basename(p) === '@shared')!;
await stopBotBrowser(shared);
await until(() => frames.some((f) => f.type === 'browser_view_closed' && f.id === 'v1'));
m.handle({ type: 'browser_view_open', botId: 'ben', id: 'v2', width: 800, height: 600 }, 'c1');
check('after the browser ended, a bot\'s page comes back to that bot', await until(() => shows('v2', B)), [last('v2'), errors()]);
check('… and the other bot\'s page waits for its own', !last('v2').includes(A), last('v2'));

for (const p of runningBrowsers()) await stopBotBrowser(p);
m.close();
await new Promise((ok) => setTimeout(ok, 500));
removeTree(root);
process.exit(failures ? 1 : 0);
