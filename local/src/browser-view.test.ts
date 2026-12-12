// The browser view: which tab shows, pictures only as fast as the app takes them, input in the page's own pixels.
// Against a scripted CDP; with a browser on the machine also once against the real one.
//   node local/src/browser-view.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Cdp } from './cdp.ts';
import { connectCdp } from './cdp.ts';
import { browserUrl, openBrowserView, type ViewOut } from './browser-view.ts';
import { browserDownloads, findBrowser, startBotBrowser, stopBotBrowser } from './bot-browser.ts';
import { removeTree } from './remove-tree.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || !detail ? '' : `: ${JSON.stringify(detail)}`}`); if (!ok) failed++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

check('an address without scheme gets https', browserUrl('example.com/login') === 'https://example.com/login');
check('… also with a port', browserUrl('localhost:3000/x') === 'https://localhost:3000/x');
check('http stays http', browserUrl('http://intranet/') === 'http://intranet/');
check('file:, chrome: and javascript: are not opened', browserUrl('file:///C:/Windows/win.ini') === null && browserUrl('chrome://settings') === null && browserUrl('javascript:alert(1)') === null);

const calls: [string, Record<string, unknown>, string | undefined][] = [];
let listener: (method: string, params: Record<string, unknown>, sessionId?: string) => void = () => undefined;
const targets = [
    { targetId: 'T1', type: 'page', title: 'Old', url: 'https://old.example' },
    { targetId: 'W1', type: 'service_worker', title: 'sw', url: 'https://old.example/sw.js' },
    { targetId: 'T2', type: 'page', title: 'Login', url: 'https://login.example' },
];
let closedSocket = false;
const cdp: Cdp = {
    call: async <T>(method: string, params: Record<string, unknown> = {}, sessionId?: string) => {
        calls.push([method, params, sessionId]);
        if (method === 'Target.getTargets') return { targetInfos: targets } as T;
        if (method === 'Target.attachToTarget') return { sessionId: 'S-' + String(params.targetId) } as T;
        if (method === 'Page.getNavigationHistory') return { currentIndex: 1, entries: [{ id: 7 }, { id: 8 }] } as T;
        return {} as T;
    },
    on: (l) => { listener = l; },
    onClose: () => undefined,
    close: () => { closedSocket = true; },
};
const out: ViewOut[] = [];
const view = await openBrowserView(cdp, { width: 400, height: 700, shared: true, send: (f) => out.push(f), ackTimeoutMs: 300 });
const called = (m: string) => calls.filter((c) => c[0] === m);
const states = () => out.filter((f) => f.type === 'state');
const pics = () => out.filter((f) => f.type === 'frame');

const first = states()[0];
check('the newest page shows, workers are no tabs', first?.active === 'T2' && first.tabs.length === 2 && first.shared, first);
const cast = called('Page.startScreencast')[0];
check('the screencast starts on that page, twice the app\'s size', cast?.[2] === 'S-T2' && cast[1].maxWidth === 800 && cast[1].maxHeight === 1400, cast);

const frame = (n: number, session = 'S-T2') => listener('Page.screencastFrame', { data: 'jpeg' + n, sessionId: n, metadata: { deviceWidth: 1280, deviceHeight: 900 } }, session);
frame(1);
frame(2);
frame(3);
await wait(20);
check('one picture goes out, the next waits for the app', pics().length === 1 && pics()[0].data === 'jpeg1' && pics()[0].seq === 1, pics());
view.ack(1);
await wait(20);
check('after the ack the newest goes out, the one between is dropped', pics().length === 2 && pics()[1].data === 'jpeg3' && pics()[1].seq === 2, pics());
check('every picture is acknowledged to the browser', called('Page.screencastFrameAck').length === 3);
frame(4);
await wait(400);
frame(5);
await wait(350);
check('an app that never answers does not stop the view for good', pics().at(-1)?.data === 'jpeg5', pics());
frame(6, 'S-OTHER');
await wait(350);
check('pictures of another tab are not shown, but acknowledged', pics().at(-1)?.data === 'jpeg5' && called('Page.screencastFrameAck').length === 6);

view.input({ kind: 'mouse', action: 'down', x: 0.5, y: 0.5 });
const down = called('Input.dispatchMouseEvent').at(-1)!;
check('a click lands in the page\'s pixels', down[1].type === 'mousePressed' && down[1].x === 640 && down[1].y === 450 && down[1].button === 'left' && down[1].buttons === 1 && down[1].clickCount === 1 && down[2] === 'S-T2', down);
view.input({ kind: 'mouse', action: 'up', x: 0.5, y: 0.5 });
view.input({ kind: 'mouse', action: 'move', x: 0.1, y: 0.1 });
const move = called('Input.dispatchMouseEvent').at(-1)!;
check('a move without a button pressed', move[1].type === 'mouseMoved' && move[1].button === 'none' && move[1].buttons === 0 && !('clickCount' in move[1]), move);
view.input({ kind: 'wheel', x: 0.5, y: 0.5, dx: 0, dy: 120 });
check('the wheel scrolls', called('Input.dispatchMouseEvent').at(-1)![1].type === 'mouseWheel' && called('Input.dispatchMouseEvent').at(-1)![1].deltaY === 120);
view.input({ kind: 'text', text: 'geheim' });
check('text is inserted as a whole', called('Input.insertText').at(-1)![1].text === 'geheim');
view.input({ kind: 'key', action: 'down', key: 'Enter', code: 'Enter' });
const key = called('Input.dispatchKeyEvent').at(-1)!;
check('Enter is a key with its code and its text', key[1].type === 'keyDown' && key[1].windowsVirtualKeyCode === 13 && key[1].text === '\r', key);
view.input({ kind: 'key', action: 'down', key: 'a', code: 'KeyA', modifiers: 2 });
const ctrlA = called('Input.dispatchKeyEvent').at(-1)!;
check('Ctrl+A carries the modifier and types no letter', ctrlA[1].modifiers === 2 && ctrlA[1].type === 'rawKeyDown' && !('text' in ctrlA[1]) && ctrlA[1].windowsVirtualKeyCode === 65, ctrlA);
view.input({ kind: 'key', action: 'up', key: 'Tab', code: 'Tab' });
check('a key goes up without text', called('Input.dispatchKeyEvent').at(-1)![1].type === 'keyUp' && !('text' in called('Input.dispatchKeyEvent').at(-1)![1]));
view.input({ kind: 'goto', url: 'example.com/login' });
check('the address field opens the page', called('Page.navigate').at(-1)![1].url === 'https://example.com/login');
view.input({ kind: 'goto', url: 'file:///C:/Windows/win.ini' });
check('… but no file of the machine', called('Page.navigate').length === 1);
view.input({ kind: 'nav', action: 'back' });
await wait(20);
check('back goes to the entry before', called('Page.navigateToHistoryEntry').at(-1)?.[1].entryId === 7);

view.input({ kind: 'tab', tabId: 'T1' });
await wait(20);
check('another tab: brought to the front, the screencast moves', called('Target.activateTarget').at(-1)?.[1].targetId === 'T1' && called('Page.stopScreencast').at(-1)?.[2] === 'S-T2' && called('Page.startScreencast').at(-1)?.[2] === 'S-T1');
check('… and the app hears which one shows', states().at(-1)?.active === 'T1');
view.input({ kind: 'tab', tabId: 'NOPE' });
await wait(20);
check('an unknown tab is ignored', states().at(-1)?.active === 'T1' && called('Page.startScreencast').length === 2);

listener('Target.targetInfoChanged', { targetInfo: { targetId: 'T1', type: 'page', title: 'New title', url: 'https://old.example/x' } });
await wait(20);
check('a new title reaches the app', states().at(-1)!.tabs.some((x) => x.title === 'New title'));
listener('Target.targetCreated', { targetInfo: { targetId: 'T3', type: 'page', title: '', url: 'https://popup.example' } });
await wait(20);
check('a page opened by the bot or a link shows at once', states().at(-1)?.active === 'T3' && called('Page.startScreencast').at(-1)?.[2] === 'S-T3');
listener('Target.targetDestroyed', { targetId: 'T3' });
await wait(20);
check('it closes: the last tab left shows', states().at(-1)?.active === 'T1' && states().at(-1)!.tabs.length === 2, states().at(-1));

// a frame of a human check (Cloudflare and the like) on the page: the app is told, and again when it is gone
listener('Target.targetCreated', { targetInfo: { targetId: 'F1', type: 'iframe', title: '', url: 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x' } });
await wait(20);
const challenged = states().at(-1);
check('a human check shows: the state says so, it is no tab', challenged?.type === 'state' && challenged.challenge === true && challenged.tabs.length === 2, challenged);
listener('Target.targetDestroyed', { targetId: 'F1' });
await wait(20);
check('… gone again', !states().at(-1)?.challenge);
listener('Target.targetCreated', { targetInfo: { targetId: 'F2', type: 'iframe', title: '', url: 'https://ads.example/frame' } });
await wait(20);
check('another frame is no check', !states().at(-1)?.challenge);

view.close();
await wait(150);
check('closing stops the screencast and detaches, the browser stays', called('Page.stopScreencast').at(-1)?.[2] === 'S-T1' && called('Target.detachFromTarget').at(-1)?.[1].sessionId === 'S-T1' && called('Browser.close').length === 0 && closedSocket);
check('the end is reported once', out.filter((f) => f.type === 'closed').length === 1 && out.at(-1)?.type === 'closed');
const before = out.length;
frame(9, 'S-T1');
view.input({ kind: 'text', text: 'late' });
check('nothing comes and nothing goes after the end', out.length === before && called('Input.insertText').length === 1);

// The real thing, if there is a browser here: a picture of a page, a click that types into a field
const exe = findBrowser(process.env);
if (!exe || process.env.CI) console.log('ok     skipped: no browser here (or CI)');
else {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-view-'));
    const profile = path.join(root, 'bot');
    try {
        const b = await startBotBrowser(profile, { exe, headless: true });
        const real: ViewOut[] = [];
        const page = 'data:text/html,' + encodeURIComponent('<input id=f style="position:fixed;left:0;top:0;width:100vw;height:100vh;font-size:40px">');
        const picked = path.join(root, 'picked');
        fs.mkdirSync(picked);
        const offered: string[] = [];
        const rv = await openBrowserView(await connectCdp(b.wsUrl), { width: 400, height: 300, shared: true, send: (f) => {
            real.push(f);
            if (f.type === 'frame') setTimeout(() => rv.ack(f.seq), 10);
        },
        saveFiles: (files) => files.map((x) => {
            const to = path.join(picked, x.name);
            fs.writeFileSync(to, Buffer.from(x.data, 'base64'));
            return to;
        }),
        downloads: browserDownloads(profile),
        offer: (file) => {
            offered.push(file);
            return { name: path.basename(file), path: file, size: fs.statSync(file).size, machine: 'here' };
        } });
        // data: is not offered to the user, but it keeps the test offline: navigate through the bot's own side
        const probe = await connectCdp(b.wsUrl);
        const { targetInfos } = await probe.call<{ targetInfos: { targetId: string; type: string }[] }>('Target.getTargets');
        const { sessionId } = await probe.call<{ sessionId: string }>('Target.attachToTarget', { targetId: targetInfos.find((x) => x.type === 'page')!.targetId, flatten: true });
        await probe.call('Page.navigate', { url: page }, sessionId);
        await wait(1500);
        const shot = real.findLast((f) => f.type === 'frame');
        check('real browser: pictures of the page arrive as JPEG', !!shot && shot.type === 'frame' && Buffer.from(shot.data, 'base64').subarray(0, 2).toString('hex') === 'ffd8');
        rv.input({ kind: 'mouse', action: 'down', x: 0.5, y: 0.5 });
        rv.input({ kind: 'mouse', action: 'up', x: 0.5, y: 0.5 });
        await wait(200);
        rv.input({ kind: 'text', text: 'hallo' });
        rv.input({ kind: 'key', action: 'down', key: '!', code: 'Digit1', modifiers: 8 });
        rv.input({ kind: 'key', action: 'up', key: '!', code: 'Digit1', modifiers: 8 });
        await wait(300);
        const typed = await probe.call<{ result: { value: string } }>('Runtime.evaluate', { expression: 'document.getElementById("f").value', returnByValue: true }, sessionId);
        check('real browser: a click into the field, then text and a key, end up in it', typed.result.value === 'hallo!', typed.result.value);
        const focused = real.findLast((f) => f.type === 'focus');
        check('real browser: after the click the app hears that the focused element takes text', focused?.type === 'focus' && focused.field === 'text', focused);
        // "@" with Option or AltGr comes from the app as text (browser-view.js altText)
        rv.input({ kind: 'text', text: '@x.de' });
        await wait(200);
        await probe.call('Runtime.evaluate', { expression: 'document.getElementById("f").select()' }, sessionId);
        rv.input({ kind: 'copy' });
        await wait(300);
        const copied = real.findLast((f) => f.type === 'copied');
        check('real browser: "copy" gives the text selected in the field', copied?.type === 'copied' && copied.text === 'hallo!@x.de', copied);
        const fields = real.findLast((f) => f.type === 'fields');
        check('real browser: where the field to type into is, as shares of the picture', fields?.type === 'fields' && fields.rects.length === 1 && fields.rects[0][2] > 0.9 && fields.rects[0][3] > 0.9, fields);
        // a double click selects the word under it
        await probe.call('Runtime.evaluate', { expression: 'document.getElementById("f").value = "eins zwei"' }, sessionId);
        await wait(600);
        for (const clicks of [1, 2]) {
            rv.input({ kind: 'mouse', action: 'down', x: 0.05, y: 0.5, ...(clicks > 1 ? { clicks } : {}) });
            rv.input({ kind: 'mouse', action: 'up', x: 0.05, y: 0.5, ...(clicks > 1 ? { clicks } : {}) });
        }
        await wait(200);
        rv.input({ kind: 'copy' });
        await wait(300);
        const word = real.findLast((f) => f.type === 'copied');
        check('real browser: a double click selects a word', word?.type === 'copied' && word.text.trim() === 'eins', word);

        // a file input: the chooser goes to the app, the file it sends lands in the input
        await probe.call('Page.navigate', { url: 'data:text/html,' + encodeURIComponent('<input id=u type=file style="position:fixed;left:0;top:0;width:100vw;height:100vh">') }, sessionId);
        await wait(1000);
        rv.input({ kind: 'mouse', action: 'down', x: 0.5, y: 0.5 });
        rv.input({ kind: 'mouse', action: 'up', x: 0.5, y: 0.5 });
        await wait(500);
        check('real browser: a file input asks the app for a file', real.some((f) => f.type === 'chooser' && !f.multiple));
        rv.input({ kind: 'files', files: [{ name: 'cv.txt', type: 'text/plain', data: Buffer.from('lebenslauf').toString('base64') }] });
        await wait(400);
        const got = await probe.call<{ result: { value: string } }>('Runtime.evaluate', { expression: 'document.getElementById("u").files[0]?.name + ":" + document.getElementById("u").files[0]?.size', returnByValue: true }, sessionId);
        check('real browser: … and the file sent lands in the input', got.result.value === 'cv.txt:10', got.result.value);

        // a download lands in the bot's folder and is offered to the app
        await probe.call('Page.navigate', { url: 'data:text/html,' + encodeURIComponent('<a id=d href="data:text/plain,rechnung" download="rechnung.txt" style="display:block;position:fixed;inset:0">x</a>') }, sessionId);
        await wait(1000);
        rv.input({ kind: 'mouse', action: 'down', x: 0.5, y: 0.5 });
        rv.input({ kind: 'mouse', action: 'up', x: 0.5, y: 0.5 });
        await wait(2500);
        const dl = real.findLast((f) => f.type === 'download');
        check('real browser: a download is offered to the app', dl?.type === 'download' && dl.file.name === 'rechnung.txt' && offered.length === 1, { dl, offered, dir: fs.readdirSync(browserDownloads(profile)) });
        rv.close();
        probe.close();
    } finally {
        await stopBotBrowser(profile);
        await wait(300);
        removeTree(root);
    }
}
process.exit(failed ? 1 : 0);
