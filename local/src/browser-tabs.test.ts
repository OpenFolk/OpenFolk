// One browser for several bots: each sees its own tabs, the front is the user's.
//   node local/src/browser-tabs.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { takePages } from './bot-browser.ts';
import { shareTabs, tabOwner } from './browser-tabs.ts';
import { connectCdp, type Cdp } from './cdp.ts';
import { removeTree } from './remove-tree.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || detail === '' ? '' : `: ${JSON.stringify(detail)}`}`); if (!ok) failed++; };
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

// A browser as far as the filter needs one: pages, their announcements, and a list of what it was asked.
interface Page { targetId: string; type: 'page'; url: string; openerId?: string }
const pages: Page[] = [{ targetId: 'BLANK', type: 'page', url: 'about:blank' }];
const got: { method: string; params: Record<string, unknown>; sessionId?: string }[] = [];
const conns = new Set<{ s: WebSocket; discover: boolean; attach: boolean }>();
let n = 0;
const announce = (p: Page) => {
    for (const c of conns) {
        if (c.discover) c.s.send(JSON.stringify({ method: 'Target.targetCreated', params: { targetInfo: p } }));
        if (c.attach) c.s.send(JSON.stringify({ method: 'Target.attachedToTarget', params: { sessionId: `S${++n}`, targetInfo: p, waitingForDebugger: true } }));
    }
};
const chrome = new WebSocketServer({ port: 0, host: '127.0.0.1' });
await new Promise((ok) => chrome.once('listening', ok));
chrome.on('connection', (s) => {
    const c = { s, discover: false, attach: false };
    conns.add(c);
    s.on('close', () => conns.delete(c));
    s.on('message', (raw) => {
        const m = JSON.parse(String(raw)) as { id: number; method: string; params?: Record<string, unknown>; sessionId?: string };
        const params = m.params ?? {};
        got.push({ method: m.method, params, ...(m.sessionId ? { sessionId: m.sessionId } : {}) });
        let result: Record<string, unknown> = {};
        if (m.method === 'Target.setDiscoverTargets') c.discover = true;
        else if (m.method === 'Target.getTargets') result = { targetInfos: [...pages, { targetId: 'SW', type: 'service_worker', url: 'https://example.org/sw.js' }] };
        else if (m.method === 'Target.setAutoAttach') {
            c.attach = true;
            for (const p of pages) s.send(JSON.stringify({ method: 'Target.attachedToTarget', params: { sessionId: `S${++n}`, targetInfo: p, waitingForDebugger: false } }));
        } else if (m.method === 'Target.createTarget') {
            const p: Page = { targetId: `T${++n}`, type: 'page', url: String(params.url) };
            pages.push(p);
            // as Chrome: the tab is announced before the answer
            announce(p);
            result = { targetId: p.targetId };
        } else if (m.method === 'Target.closeTarget') {
            pages.splice(pages.findIndex((p) => p.targetId === params.targetId), 1);
            for (const x of conns) if (x.discover) x.s.send(JSON.stringify({ method: 'Target.targetDestroyed', params: { targetId: params.targetId } }));
        }
        s.send(JSON.stringify({ id: m.id, result, ...(m.sessionId ? { sessionId: m.sessionId } : {}) }));
    });
});
const real = `ws://127.0.0.1:${(chrome.address() as { port: number }).port}`;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tabs-'));
const filter = new WebSocketServer({ port: 0, host: '127.0.0.1' });
await new Promise((ok) => filter.once('listening', ok));
filter.on('connection', (ws, req) => {
    const [, owner, trusted] = (req.url ?? '').split('/');
    shareTabs(ws, real, { profile, owner, trusted: trusted === 'trusted' });
});
const base = `ws://127.0.0.1:${(filter.address() as { port: number }).port}`;
const listen = (c: Cdp) => {
    const events: { method: string; target: string }[] = [];
    c.on((method, params) => events.push({ method, target: String((params.targetInfo as Page | undefined)?.targetId ?? params.targetId ?? params.sessionId) }));
    return events;
};
const tabs = async (c: Cdp) => (await c.call<{ targetInfos: { targetId: string; type: string }[] }>('Target.getTargets')).targetInfos.filter((x) => x.type === 'page').map((x) => x.targetId).join();
const asked = (method: string) => got.filter((g) => g.method === method);

const a = await connectCdp(`${base}/a`);
const b = await connectCdp(`${base}/b`);
const heardA = listen(a);
const heardB = listen(b);
check('a bot does not see the tab the browser came with', await tabs(a) === '', await tabs(a));
check('… but what is no tab', (await a.call<{ targetInfos: { type: string }[] }>('Target.getTargets')).targetInfos.some((x) => x.type === 'service_worker'));

await a.call('Target.setDiscoverTargets', { discover: true });
const ta = (await a.call<{ targetId: string }>('Target.createTarget', { url: 'https://a.example/', newWindow: true })).targetId;
check('a tab a bot opens is its own', await tabs(a) === ta && tabOwner(profile, ta) === 'a', await tabs(a));
check('… a tab of the one window, in front while nobody is', asked('Target.createTarget')[0].params.newWindow === false && !asked('Target.createTarget')[0].params.background, asked('Target.createTarget')[0].params);
check('… announced to it, as it asked to hear', heardA.some((e) => e.method === 'Target.targetCreated' && e.target === ta), heardA);
const tb = (await b.call<{ targetId: string }>('Target.createTarget', { url: 'https://b.example/' })).targetId;
check('the next bot\'s tab opens behind it', asked('Target.createTarget')[1].params.background === true, asked('Target.createTarget')[1].params);
check('each lists its own tab only', await tabs(a) === ta && await tabs(b) === tb, [await tabs(a), await tabs(b)]);
check('a bot hears nothing of another\'s tab', !heardA.some((e) => e.target === tb), heardA);
check('… and nothing it did not ask to hear', heardB.length === 0, heardB);

await b.call('Target.activateTarget', { targetId: tb });
check('a bot cannot take the front from another bot\'s tab', asked('Target.activateTarget').length === 0, asked('Target.activateTarget'));
await a.call('Target.activateTarget', { targetId: ta });
check('… its own bot can', asked('Target.activateTarget').length === 1);
const trusted = await connectCdp(`${base}/b/trusted`);
check('the backend, for a bot, sees that bot\'s tabs', await tabs(trusted) === tb, await tabs(trusted));
await trusted.call('Target.activateTarget', { targetId: tb });
check('… and brings one to the front for the user', asked('Target.activateTarget').at(-1)?.params.targetId === tb);

got.length = 0;
await b.call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
await sleep(100);
check('attaching to all tabs gives a bot its own', heardB.filter((e) => e.method === 'Target.attachedToTarget').map((e) => e.target).join() === tb, heardB);
check('… and lets go of the others', asked('Target.detachFromTarget').length === 2, asked('Target.detachFromTarget'));
heardA.length = 0;
const ta2 = (await a.call<{ targetId: string }>('Target.createTarget', { url: 'https://a.example/2' })).targetId;
await sleep(100);
check('a tab opened while another bot attaches to everything is not held up', asked('Runtime.runIfWaitingForDebugger').length === 1 && !heardB.some((e) => e.target === ta2), [asked('Runtime.runIfWaitingForDebugger'), heardB]);
check('… and opens behind the tab the user was shown', asked('Target.createTarget').at(-1)?.params.background === true);

// a popup: the browser opens it in front, whatever its bot may
got.length = 0;
const popup: Page = { targetId: 'POPUP', type: 'page', url: 'https://a.example/popup', openerId: ta };
pages.push(popup);
announce(popup);
await sleep(100);
check('a popup belongs to the bot of the page that opened it', await tabs(a) === [ta, ta2, 'POPUP'].join() && await tabs(b) === tb, [await tabs(a), await tabs(b)]);
check('… and gives the front back to the tab the user was shown', asked('Target.activateTarget').some((g) => g.params.targetId === tb), asked('Target.activateTarget'));

got.length = 0;
await a.call('Browser.close');
await sleep(100);
check('a bot closing the browser closes its own tabs', asked('Browser.close').length === 0 && asked('Target.closeTarget').map((g) => g.params.targetId).sort().join() === ['POPUP', ta, ta2].sort().join(), got.map((g) => g.method));
check('… and the others stay', await tabs(b) === tb && tabOwner(profile, ta) === undefined, await tabs(b));
check('whose tab is whose is kept in the profile', (JSON.parse(fs.readFileSync(path.join(profile, 'openfolk-tabs.json'), 'utf8')) as { owners: Record<string, string> }).owners[tb] === 'b');

// the pages of an ended browser come back to the bot that had them
fs.writeFileSync(path.join(profile, 'openfolk-pages.json'), JSON.stringify({ at: Date.now(), urls: ['https://a.example/', 'https://b.example/', 'https://c.example/'], owners: ['a', 'b', null] }));
check('a bot gets back the pages it had', takePages(profile, 'a').join() === 'https://a.example/', '');
check('… once, and the others keep theirs', takePages(profile, 'a').length === 0 && takePages(profile, 'b').join() === 'https://b.example/');
check('a browser of one bot gets back all of them', takePages(profile).join() === 'https://c.example/' && !fs.existsSync(path.join(profile, 'openfolk-pages.json')));

for (const c of [a, b, trusted]) c.close();
await sleep(100);
check('the browser\'s connection ends with the bot\'s', conns.size === 0, conns.size);
filter.close();
chrome.close();
removeTree(profile);
process.exit(failed ? 1 : 0);
