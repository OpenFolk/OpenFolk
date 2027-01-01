// The browser of a bot in the column next to the chat (browser-view.js): it shares the tab "Tools" with the terminal, the view opens on
// the bot's machine, pictures show and are acknowledged, clicks and text go back, tabs, the address, the end.
import { bot } from './harness.mjs';

// a JPEG is not needed: the test looks at the frames, the <img> may stay broken
const PIC = 'AAAA';

export default async function ({ start, check }) {
    const h = await start({ online: ['desk'], bots: [bot('skool', 'Skool Sven', { machine: 'desk' })] });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    await h.openChat('Skool');
    await h.wait(200);
    await p.$eval('.pane:not([hidden]) [data-el=chat-settings]', (b) => b.click());
    await h.wait(200);
    const tabs = await p.$$eval('#side-tabs [data-side]:not([hidden])', (n) => n.map((b) => b.dataset.side));
    check('one tab "Tools" for terminal and browser (2026-12-28)', tabs.includes('tools') && !tabs.includes('terminal') && !tabs.includes('browser'), tabs);
    check('no row for them while another part shows', await p.isHidden('#side-tools'));

    await p.click('#side-tabs [data-side=tools]');
    await h.wait(200);
    check('first the terminal, the row below the tabs switches', await p.isVisible('#terminal') && await p.isVisible('#side-tools') && (await p.$$eval('#side-tools .on', (n) => n.map((b) => b.dataset.tool))).join() === 'terminal');
    await p.click('#side-tools [data-tool=browser]');
    await h.wait(200);
    const open = h.sent.find((f) => f.type === 'browser_view_open');
    check('the view opens on the bot\'s machine, with the size of the panel', open && open.botId === 'skool' && open.machine === 'desk' && open.width > 200 && open.height > 200, open);
    check('until the machine answers: a note, no picture', await p.isVisible('#browser-note') && !(await p.isVisible('#browser-pic')));

    await h.push({ type: 'browser_view_state', machine: 'desk', botId: 'skool', id: open.id, shared: true, active: 'T2', tabs: [{ id: 'T1', title: 'Old', url: 'https://old.example/' }, { id: 'T2', title: 'Login', url: 'https://login.example/in' }] });
    await h.push({ type: 'browser_view_frame', machine: 'desk', botId: 'skool', id: open.id, seq: 1, data: PIC });
    await h.wait(200);
    check('the picture shows', !(await p.$eval('#browser-pic', (n) => n.hidden)) && (await p.getAttribute('#browser-pic', 'src')) === 'data:image/jpeg;base64,' + PIC && !(await p.isVisible('#browser-note')));
    check('every picture is acknowledged', h.sent.some((f) => f.type === 'browser_view_ack' && f.id === open.id && f.seq === 1));
    check('the address of the tab that shows', (await p.inputValue('#browser-url')) === 'https://login.example/in');
    check('two tabs as chips, the one that shows marked', (await p.$$eval('#browser-tabs .browser-tab', (n) => n.map((x) => x.textContent + (x.classList.contains('active') ? '*' : '')))).join() === 'Old,Login*');

    // a click into the picture, a quarter down from the top
    await p.$eval('#browser-pic', (img) => { img.style.width = '400px'; img.style.height = '300px'; img.style.maxWidth = 'none'; img.style.maxHeight = 'none'; });
    const box = await p.$eval('#browser-pic', (n) => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    await p.mouse.click(box.x + box.w / 2, box.y + box.h / 4);
    await h.wait(100);
    const mouse = h.sent.filter((f) => f.type === 'browser_view_input' && f.input.kind === 'mouse' && f.input.action !== 'move').map((f) => f.input);
    check('a click goes as down and up, as a share of the picture', mouse.length === 2 && mouse[0].action === 'down' && mouse[1].action === 'up' && Math.abs(mouse[0].x - 0.5) < 0.02 && Math.abs(mouse[0].y - 0.25) < 0.02, mouse);

    // keys while the picture has the focus go to the page, Escape stays the app's
    await p.keyboard.press('a');
    await h.wait(50);
    const keys = h.sent.filter((f) => f.type === 'browser_view_input' && f.input.kind === 'key').map((f) => f.input);
    check('a key on the picture goes down and up', keys.length === 2 && keys[0].key === 'a' && keys[0].code === 'KeyA' && keys[1].action === 'up', keys);

    // "@" with Option (Mac, iPad: Option+L) or AltGr (Windows: Ctrl+Alt+Q) is text, not a shortcut with Alt
    const before = h.sent.length;
    await p.$eval('#browser-pic', (pic) => {
        for (const [key, code, ctrlKey] of [['@', 'KeyL', false], ['@', 'KeyQ', true], ['l', 'KeyL', false]]) {
            for (const type of ['keydown', 'keyup']) pic.dispatchEvent(new KeyboardEvent(type, { key, code, altKey: true, ctrlKey, bubbles: true, cancelable: true }));
        }
    });
    await h.wait(50);
    const typed = h.sent.slice(before).filter((f) => f.type === 'browser_view_input').map((f) => f.input);
    check('"@" with Option or AltGr goes once as text each', typed.filter((x) => x.kind === 'text').map((x) => x.text).join() === '@,@', typed);
    check('Alt+L with its own letter stays a key with Alt', typed.filter((x) => x.kind === 'key').length === 2 && typed.find((x) => x.kind === 'key')?.modifiers === 1, typed);

    await p.fill('#browser-text', 'mein passwort');
    await p.press('#browser-text', 'Enter');
    await h.wait(100);
    const inputs = h.sent.filter((f) => f.type === 'browser_view_input').map((f) => f.input);
    check('text goes as a whole, then Enter as a key', inputs.at(-3)?.kind === 'text' && inputs.at(-3).text === 'mein passwort' && inputs.at(-2).key === 'Enter' && inputs.at(-2).action === 'down' && inputs.at(-1).action === 'up', inputs.slice(-3));
    check('the field is empty again', (await p.inputValue('#browser-text')) === '');
    // typing in the field goes to the page at once, character by character
    await p.type('#browser-text', 'a@b');
    await h.wait(100);
    const live = h.sent.filter((f) => f.type === 'browser_view_input').slice(-3).map((f) => f.input);
    check('typed in the field: each character at once, as text', live.map((x) => x.kind === 'text' ? x.text : '?').join('') === 'a@b' && (await p.inputValue('#browser-text')) === '', live);
    await p.press('#browser-text', 'Backspace');
    await h.wait(50);
    check('Backspace in the empty field deletes on the page', h.sent.at(-2)?.input?.key === 'Backspace' && h.sent.at(-1)?.input?.action === 'up', h.sent.at(-2));

    // the page's focused field takes a password: the field here says so
    await h.push({ type: 'browser_view_focus', machine: 'desk', botId: 'skool', id: open.id, field: 'password' });
    await h.wait(50);
    check('a focused password field on the page: the field here is marked', await p.$eval('#browser-type', (n) => n.classList.contains('wants'))
        && (await p.getAttribute('#browser-text', 'placeholder')).includes('password'));
    await h.push({ type: 'browser_view_focus', machine: 'desk', botId: 'skool', id: open.id, field: '' });
    await h.wait(50);
    check('… and no longer when nothing takes text', !(await p.$eval('#browser-type', (n) => n.classList.contains('wants'))));

    // copy: asks the page for its selection
    await p.click('#browser-copy');
    await h.wait(50);
    check('"Copy" asks the machine for the selected text', h.sent.at(-1)?.input?.kind === 'copy', h.sent.at(-1));
    await h.push({ type: 'browser_view_copied', machine: 'desk', botId: 'skool', id: open.id, text: '482913' });
    await h.wait(200);
    check('… and says what it copied', ((await p.textContent('#toast').catch(() => '')) ?? '').includes('482913'), await p.textContent('#toast').catch(() => ''));

    // a double click selects a word on the page: the second press counts as such
    await p.waitForTimeout(500);
    await p.mouse.dblclick(box.x + box.w / 2, box.y + box.h / 2);
    await h.wait(100);
    const dbl = h.sent.filter((f) => f.type === 'browser_view_input' && f.input.kind === 'mouse' && f.input.action !== 'move').slice(-4).map((f) => f.input);
    check('a double click: the second down and up with clicks 2', dbl.length === 4 && !dbl[0].clicks && dbl[2].clicks === 2 && dbl[3].clicks === 2, dbl);

    // iPad, iPhone: a finger tap on a field of the page opens the keyboard at once (focus inside the tap)
    await h.push({ type: 'browser_view_fields', machine: 'desk', botId: 'skool', id: open.id, rects: [[0.1, 0.7, 0.5, 0.1]] });
    await h.wait(50);
    /** @param {number} fx @param {number} fy */
    const tap = (fx, fy) => p.$eval('#browser-pic', (pic, [fx, fy]) => {
        const r = pic.getBoundingClientRect();
        const at = { clientX: r.left + r.width * fx, clientY: r.top + r.height * fy, pointerType: 'touch', pointerId: 7, bubbles: true, cancelable: true };
        pic.dispatchEvent(new PointerEvent('pointerdown', at));
        pic.dispatchEvent(new PointerEvent('pointerup', at));
        pic.dispatchEvent(new Event('touchend', { bubbles: true }));
        return document.activeElement?.id;
    }, [fx, fy]);
    await p.waitForTimeout(500);
    check('a tap on a field of the page: the field here takes the focus (keyboard)', (await tap(0.3, 0.75)) === 'browser-text');
    check('… and the tap went to the page as well', h.sent.findLast((f) => f.type === 'browser_view_input' && f.input.kind === 'mouse')?.input?.action === 'up');
    await p.waitForTimeout(500);
    check('a tap beside the fields puts the keyboard away', (await tap(0.8, 0.2)) !== 'browser-text');

    // "Sign in with the vault" over a sign-in page of a vault entry
    const now = new Date().toISOString();
    const entry = (id, title, url) => ({ id, name: `${id.toUpperCase()}_PASSWORD`, title, url, note: '', bots: [], createdAt: now, updatedAt: now });
    await h.push({ type: 'vault', entries: [entry('v1', 'Login', 'https://login.example/'), entry('v2', 'Other', 'https://other.example/')] });
    const fields = (signIn) => h.push({ type: 'browser_view_fields', machine: 'desk', botId: 'skool', id: open.id, rects: [[0.1, 0.7, 0.5, 0.1]], ...(signIn ? { signIn } : {}) });
    await fields(false);
    await h.wait(50);
    check('no sign-in on the page: no offer', await p.isHidden('#browser-login'));
    await fields(true);
    await h.wait(50);
    check('a sign-in page: the entry of exactly this website is offered', (await p.$$eval('#browser-login button', (n) => n.map((x) => x.textContent))).join() === 'Sign in with the vault: Login');
    await p.click('#browser-login button');
    await h.wait(50);
    const login = h.sent.findLast((f) => f.type === 'vault_login');
    check('… typed in by the bot\'s machine, for its browser', login?.id === 'v1' && login.botId === 'skool' && login.url === 'https://login.example/in' && login.machine === 'desk' && await p.isDisabled('#browser-login button'), login);
    await h.push({ type: 'vault_login', machine: 'desk', id: 'v1', result: 'filled', code: true });
    await h.wait(50);
    check('… the answer names the one-time code, the button is back', (await p.textContent('body')).includes('The one-time code is in the field') && !(await p.isDisabled('#browser-login button')));
    await fields(false);
    await h.wait(50);
    check('past the sign-in the offer is gone', await p.isHidden('#browser-login'));

    // the pointer's shape follows the page
    await h.push({ type: 'browser_view_cursor', machine: 'desk', botId: 'skool', id: open.id, cursor: 'pointer' });
    await h.wait(50);
    check('the pointer of the page over the picture', (await p.$eval('#browser-pic', (n) => n.style.cursor)) === 'pointer');

    // the page asks for a file: picked on this device, sent to the machine
    await h.push({ type: 'browser_view_chooser', machine: 'desk', botId: 'skool', id: open.id, multiple: false });
    await h.wait(50);
    check('the page asks for a file: a bar with "Choose file"', await p.isVisible('#browser-ask') && await p.isVisible('#browser-pick'));
    await p.setInputFiles('#browser-file', { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1') });
    await h.wait(200);
    const picked = h.sent.findLast((f) => f.type === 'browser_view_input')?.input;
    check('… the picked file goes to the machine', picked?.kind === 'files' && picked.files[0].name === 'cv.pdf' && Buffer.from(picked.files[0].data, 'base64').toString() === '%PDF-1' && !(await p.isVisible('#browser-ask')), picked);

    // a download: offered to fetch onto this device
    await h.push({ type: 'browser_view_download', machine: 'desk', botId: 'skool', id: open.id, file: { name: 'rechnung.pdf', path: 'C:/u/browser-skool/rechnung.pdf', size: 2048, machine: 'desk' } });
    await h.wait(50);
    check('a download shows as a button', (await p.textContent('#browser-downloads .btn')) === 'rechnung.pdf');
    await p.click('#browser-downloads .btn');
    await h.wait(50);
    check('… which fetches the file', h.sent.at(-1)?.type === 'file_get' && h.sent.at(-1).path === 'C:/u/browser-skool/rechnung.pdf', h.sent.at(-1));

    // a check whether a human is there: a hint with the way out
    await h.push({ type: 'browser_view_state', machine: 'desk', botId: 'skool', id: open.id, shared: true, active: 'T2', challenge: true, tabs: [{ id: 'T1', title: 'Old', url: 'https://old.example/' }, { id: 'T2', title: 'Login', url: 'https://login.example/in' }] });
    await h.wait(50);
    check('a human check on the page: a hint above the picture', await p.isVisible('#browser-hint') && (await p.textContent('#browser-hint')).includes('human'));
    await h.push({ type: 'browser_view_state', machine: 'desk', botId: 'skool', id: open.id, shared: true, active: 'T2', tabs: [{ id: 'T1', title: 'Old', url: 'https://old.example/' }, { id: 'T2', title: 'Login', url: 'https://login.example/in' }] });
    await h.wait(50);
    check('… gone with the check', !(await p.isVisible('#browser-hint')));

    // "Done" tells the bot in its chat
    await p.click('#browser-done');
    await h.wait(100);
    const told = h.sent.findLast((f) => f.type === 'send');
    check('"Done" sends the bot a message in its chat', told?.chatId === 'skool' && told.text.includes('go on'), told);

    await p.click('#browser-type [data-key=Tab]');
    await h.wait(50);
    check('the Tab button sends Tab', h.sent.at(-2)?.input?.key === 'Tab', h.sent.at(-2));

    await p.click('#browser-tabs .browser-tab:first-child');
    await h.wait(50);
    check('a tap on a tab asks for it', h.sent.at(-1).input?.kind === 'tab' && h.sent.at(-1).input.tabId === 'T1', h.sent.at(-1));
    await p.fill('#browser-url', 'example.com');
    await p.press('#browser-url', 'Enter');
    await h.wait(50);
    check('the address field opens a page', h.sent.at(-1).input?.kind === 'goto' && h.sent.at(-1).input.url === 'example.com', h.sent.at(-1));
    await p.click('#browser-back');
    await h.wait(50);
    check('back', h.sent.at(-1).input?.kind === 'nav' && h.sent.at(-1).input.action === 'back');
    check('no website of the folder: no button "Website"', !(await p.isVisible('#browser-home')));
    await h.push({ type: 'browser_view_state', machine: 'desk', botId: 'skool', id: open.id, shared: true, active: 'T1', tabs: [{ id: 'T1', title: '', url: 'about:blank' }] });
    await h.wait(50);
    check('a white page and no website: a hint where to set one', (await p.textContent('#browser-note')).includes('No website found') && !(await p.$eval('#browser-pic', (n) => n.hidden)));
    await h.push({ type: 'browser_view_state', machine: 'desk', botId: 'skool', id: open.id, shared: true, active: 'T1', tabs: [{ id: 'T1', title: 'Shop', url: 'https://shop.example/' }] });
    await h.wait(50);
    check('a page opened: the hint goes', !(await p.isVisible('#browser-note')));

    // fit and original size, in the bar at the bottom
    check('done, fit and disconnect in the bar at the bottom', (await p.$$eval('#browser .panel-foot .btn', (n) => n.map((x) => x.id))).join() === 'browser-done,browser-fit,browser-disconnect');
    await p.click('#browser-fit');
    check('original size: the panel scrolls', !(await p.$eval('#browser-stage', (n) => n.classList.contains('fit'))));

    // leaving the tab ends the view on the machine; coming back opens a new one
    await p.click('#side-tools [data-tool=terminal]');
    await h.wait(150);
    check('another tab of the column closes the view', h.sent.some((f) => f.type === 'browser_view_close' && f.id === open.id));
    await p.click('#side-tools [data-tool=browser]');
    await h.wait(150);
    const second = h.sent.findLast((f) => f.type === 'browser_view_open');
    check('coming back opens a new view', second.id !== open.id);
    await h.push({ type: 'browser_view_closed', machine: 'desk', botId: 'skool', id: second.id, reason: 'idle' });
    await h.wait(100);
    check('ended on the machine: said so, with a way back', (await p.textContent('#browser-note')).includes('paused') && await p.isVisible('#browser-reconnect'));

    await p.click('#browser-reconnect');
    await h.wait(100);
    const third = h.sent.findLast((f) => f.type === 'browser_view_open');
    await h.push({ type: 'error', machine: 'desk', request: 'browser_view_open', message: 'No browser on this machine: install Chrome, Edge or Chromium, or set BROWSER_PATH.' });
    await h.wait(100);
    check('a refusal of the machine shows in the panel', third.id !== second.id && (await p.textContent('#browser-note')).includes('No browser on this machine') && await p.isVisible('#browser-reconnect'));

    // another engine: the picture shows, with a hint that fades
    await p.click('#browser-reconnect');
    await h.wait(100);
    const fourth = h.sent.findLast((f) => f.type === 'browser_view_open');
    await h.push({ type: 'browser_view_state', machine: 'desk', botId: 'skool', id: fourth.id, shared: false, active: 'T1', tabs: [{ id: 'T1', title: '', url: 'about:blank' }], home: 'http://localhost:5173/' });
    await h.push({ type: 'browser_view_frame', machine: 'desk', botId: 'skool', id: fourth.id, seq: 1, data: PIC });
    await h.wait(150);
    check('not shared with the engine: a hint over the picture', (await p.textContent('#browser-note')).includes('only yours') && !(await p.$eval('#browser-pic', (n) => n.hidden)));
    check('a blank page leaves the address empty, one tab shows no chips', (await p.inputValue('#browser-url')) === '' && !(await p.isVisible('#browser-tabs')));
    check('a website of the folder: the button "Website" with its address', await p.isVisible('#browser-home') && (await p.getAttribute('#browser-home', 'title')).includes('localhost:5173'));
    await p.click('#browser-home');
    await h.wait(50);
    check('the button asks the machine for the website', h.sent.at(-1).input?.kind === 'nav' && h.sent.at(-1).input.action === 'home', h.sent.at(-1));

    // the app in the background: a short look elsewhere keeps the view, a long one ends it, coming back opens it again
    const opens = () => h.sent.filter((f) => f.type === 'browser_view_open');
    const closed = (id) => h.sent.some((f) => f.type === 'browser_view_close' && f.id === id);
    /** @param {boolean} hidden @param {number} [later] the clock moves on by this */
    const setHidden = (hidden, later = 0) => p.evaluate(([hidden, later]) => {
        const now = Date.now.bind(Date);
        if (later) Date.now = () => now() + later;
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
        document.dispatchEvent(new Event('visibilitychange'));
    }, [hidden, later]);
    const goLive = async (id, active = 'T1') => {
        await h.push({ type: 'browser_view_state', machine: 'desk', botId: 'skool', id, shared: true, active, tabs: [{ id: 'T1', title: 'Code', url: 'https://code.example/' }, { id: 'T2', title: 'New', url: 'https://new.example/' }] });
        await h.push({ type: 'browser_view_frame', machine: 'desk', botId: 'skool', id, seq: 1, data: PIC });
        await h.wait(150);
    };
    await goLive(fourth.id);
    let count = opens().length;
    await setHidden(true);
    await h.wait(100);
    await setHidden(false, 20_000);
    await h.wait(100);
    check('a short time in the background keeps the view', !closed(fourth.id) && opens().length === count);
    await setHidden(true);
    await setHidden(false, 70_000);
    await h.wait(100);
    const fifth = opens().at(-1);
    check('a long one: the old view ends, a new one opens by itself', closed(fourth.id) && opens().length === count + 1 && fifth.id !== fourth.id);
    await goLive(fifth.id, 'T2');
    check('… and goes back to the tab that showed', h.sent.some((f) => f.type === 'browser_view_input' && f.id === fifth.id && f.input.kind === 'tab' && f.input.tabId === 'T1'));

    // ten quiet minutes: the picture stays, a tap on it goes on and is not passed to the page
    await goLive(fifth.id);
    await h.push({ type: 'browser_view_closed', machine: 'desk', botId: 'skool', id: fifth.id, reason: 'idle' });
    await h.wait(100);
    check('paused by the machine: the picture stays with a note', (await p.textContent('#browser-note')).includes('tap the picture') && !(await p.$eval('#browser-pic', (n) => n.hidden)) && !(await p.isVisible('#browser-reconnect')));
    count = opens().length;
    let from = h.sent.length;
    await p.$eval('#browser-pic', (n) => { for (const type of ['pointerdown', 'pointerup']) n.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 9, bubbles: true, cancelable: true })); });
    await h.wait(100);
    check('a tap opens it again, the page gets no click', opens().length === count + 1 && !h.sent.slice(from).some((f) => f.type === 'browser_view_input'), h.sent.slice(from));

    // the connection to the relay was lost: its view is gone on the machine
    const sixth = opens().at(-1);
    await goLive(sixth.id);
    from = h.sent.length;
    await p.evaluate(() => { const ws = window.__ws; ws.readyState = 3; ws.onclose({ code: 1006 }); });
    for (let i = 0; i < 40 && opens().at(-1).id === sixth.id; i++) await h.wait(200);
    check('after a reconnect the view opens again by itself, once', opens().filter((f) => h.sent.indexOf(f) >= from).length === 1, h.sent.slice(from).map((f) => f.type));
    const seventh = opens().at(-1);
    await goLive(seventh.id);
    await p.click('#browser-disconnect');
    count = opens().length;
    await setHidden(true);
    await setHidden(false, 70_000);
    await h.wait(100);
    check('disconnected by the user: stays so', opens().length === count && (await p.textContent('#browser-note')).includes('Disconnected'));

    // the phone: the panel is a page, the field to type stays in view
    await p.setViewportSize({ width: 390, height: 800 });
    await h.wait(200);
    const typeBox = await p.$eval('#browser-type', (n) => n.getBoundingClientRect().bottom);
    check('on the phone the field to type is in view', typeBox > 0 && typeBox <= 800, typeBox);
}
