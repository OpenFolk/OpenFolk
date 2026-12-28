// A bot's chat shows its main chat and its conversations as tabs at the top: a tap switches the pane, "+" asks the
// bot's machine for a new conversation, a dot marks a tab that works or has something unread. No tabs without
// conversations, in a group or a person's chat.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [
            bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }, { id: 'bb22', title: 'Docs', createdAt: '' }] }),
            bot('pdf', 'PDF-Reader'),
        ],
    });
    const p = h.page;
    const tabs = () => p.evaluate(() => {
        const nav = document.querySelector('.pane:not([hidden]) [data-el=conv-tabs]');
        return nav && !nav.hidden ? [...nav.querySelectorAll('.conv-tab')].map((k) => k.textContent + (k.classList.contains('on') ? '*' : '') + (k.querySelector('.conv-dot:not(.quiet)') ? '•' : '')) : null;
    });
    const open = () => p.evaluate(() => activePane().chatId);

    await h.openChat('PDF-Reader');
    check('a bot without conversations: the tabs with the main chat and "+"', JSON.stringify(await tabs()) === JSON.stringify(['Main chat*', '+']), await tabs());
    await p.evaluate(() => openChat('skool'));
    await h.wait(200);
    check('main chat, then the conversations in their order, then "+"', (await tabs())?.join('|') === 'Main chat*|Release|Docs|+', await tabs());
    const box = await p.locator('.pane:not([hidden]) [data-el=conv-tabs]').boundingBox();
    const head = await p.locator('.pane:not([hidden]) header.bar').boundingBox();
    check('the tabs sit right below the header', box && head && Math.abs(box.y - (head.y + head.height)) <= 2, { box, head });

    await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Docs' }).click();
    await h.wait(200);
    check('a tap on a tab opens that conversation in the pane', (await open()) === 'skool~bb22' && (await tabs())?.join('|') === 'Main chat|Release|Docs*|+', [await open(), await tabs()]);

    await h.push({ type: 'state', machine: 'desk', botId: 'skool~aa11', state: 'thinking', chatId: 'skool~aa11' });
    await h.wait(150);
    check('a working conversation: a dot on its tab', (await tabs())?.includes('Release•'), await tabs());
    // the dot sits in the middle of the line like the x, not raised (wish of the user, 2026-12-04)
    const middles = await p.evaluate(() => {
        const k = [...document.querySelectorAll('.pane:not([hidden]) .conv-tab')].find((x) => x.textContent === 'Release');
        const mid = (n) => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; };
        return { dot: mid(k.querySelector('.conv-dot .dot')), label: mid(k.querySelector('.conv-label')) };
    });
    check('the dot is centred with the name', Math.abs(middles.dot - middles.label) <= 1.5, middles);

    // a status frame while the button is down must not swallow the click (it needed a second one; 2026-12-04)
    const main = await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Main chat' }).boundingBox();
    await p.mouse.move(main.x + main.width / 2, main.y + main.height / 2);
    await p.mouse.down();
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~bb22', state: 'thinking', chatId: 'skool~bb22' });
    await h.wait(100);
    await p.mouse.up();
    await h.wait(200);
    check('a status frame during the click: the tab opens at the first click', (await open()) === 'skool', await open());
    check('… and the tabs caught up afterwards', (await tabs())?.some((x) => x.startsWith('Docs') && x.endsWith('•')), await tabs());
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~bb22', state: 'idle' });
    await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Docs' }).click();
    await h.wait(200);

    // scrolled sideways (a narrow phone): a status frame draws the tabs anew, the row stays where it was (2026-12-04)
    const scrolled = await p.evaluate(() => {
        const nav = document.querySelector('.pane:not([hidden]) [data-el=conv-tabs]');
        nav.style.maxWidth = '120px';
        nav.scrollLeft = 0;
        nav.scrollLeft = 60;
        return nav.scrollLeft;
    });
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~aa11', state: 'thinking', chatId: 'skool~aa11' });
    await h.wait(150);
    const kept = await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=conv-tabs]').scrollLeft);
    check('scrolled tabs: a status frame does not jump back', scrolled > 0 && kept === scrolled, { scrolled, kept });
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~aa11', state: 'idle' });
    await p.evaluate(() => { document.querySelector('.pane:not([hidden]) [data-el=conv-tabs]').style.maxWidth = ''; });
    await h.wait(100);

    await p.locator('.pane:not([hidden]) .conv-tab.conv-new').click();
    await h.wait(100);
    const made = h.sent.findLast((f) => f.type === 'conversation_new');
    check('"+" asks for a new conversation of the bot', made?.botId === 'skool', made);

    await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Main chat' }).click();
    await h.wait(200);
    check('back to the main chat', (await open()) === 'skool', await open());

    // A long press on a conversation's tab: its menu; the tap that ends it opens nothing. "Rename" makes the name a
    // field right in the tab, no dialog
    const menuItems = () => p.evaluate(() => { const m = document.getElementById('row-menu'); return m.hidden ? null : [...m.querySelectorAll('[data-action]')].map((b) => b.dataset.action); });
    const tb = await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Docs' }).boundingBox();
    await h.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 }] });
    await h.wait(700);
    await h.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await h.wait(200);
    check('long press on the last tab: read/unread, rename, close (nothing to its right), no "Close all chats", no deleting', (await menuItems())?.join('|') === 'read|flag|rename|close' && (await open()) === 'skool', [await menuItems(), await open()]);
    // on the phone a small menu at the finger, no page with a head (wish of the user, 2026-12-04)
    const inline = await p.evaluate(() => { const m = document.getElementById('row-menu'); const r = m.getBoundingClientRect(); return { page: m.classList.contains('menu-page'), head: !!m.querySelector('.menu-head'), narrow: r.width < innerWidth - 20 }; });
    check('… as a small menu at the tab, not a page', !inline.page && !inline.head && inline.narrow, inline);
    await p.locator('#row-menu [data-action=rename]').click();
    await h.wait(100);
    const TAB = '.pane:not([hidden]) .conv-tab[data-chat="skool~bb22"]';
    check('rename: the name becomes a field in the tab, no dialog', await p.isVisible(`${TAB} input.conv-rename`) && (await p.inputValue(`${TAB} input.conv-rename`)) === 'Docs'
        && await p.evaluate(() => document.getElementById('text-dialog').hidden && document.getElementById('row-menu').hidden));
    await p.keyboard.press('Control+A');
    await p.keyboard.type('Documentation');
    await p.keyboard.press('Enter');
    await h.wait(200);
    const renamed = h.sent.findLast((f) => f.type === 'conversation_rename');
    check('… renamed: sent and shown on the tab', renamed?.chatId === 'skool~bb22' && renamed.title === 'Documentation' && (await tabs())?.some((x) => x.startsWith('Documentation')), [renamed, await tabs()]);
    await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Main chat' }).click({ button: 'right' });
    await h.wait(150);
    check('right click on the main chat: read/unread, flag and closing the others', (await menuItems())?.join('|') === 'read|flag|close-right|close-all', await menuItems());
    await p.keyboard.press('Escape');
    await p.mouse.click(5, 5);
    await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Release' }).click({ button: 'right' });
    await h.wait(150);
    check('right click on the first conversation: all but "Close all chats", which only the main chat has', (await menuItems())?.join('|') === 'read|flag|rename|close|close-right', await menuItems());
    await p.keyboard.press('Escape');
    await p.mouse.click(5, 5);
    await h.wait(100);
    // a tab never moves by itself (wish of the user, 2026-12-05): working, finished or read, it stays where it is
    const names = async () => (await tabs()).map((x) => x.replace(/[*•]/g, ''));
    const order = (await names()).join('|');
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~aa11', state: 'idle' });
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~bb22', state: 'thinking', chatId: 'skool~bb22' });
    await h.wait(200);
    check('a working conversation keeps its place', (await names()).join('|') === order, [order, await names()]);
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~bb22', state: 'idle' });
    await h.push({ type: 'done', machine: 'desk', chatId: 'skool~bb22', botId: 'skool~bb22', entry: { id: 'r1', role: 'assistant', botId: 'skool', text: 'Done', ts: new Date().toISOString() } });
    await h.wait(200);
    check('finished with something new: still in its place', (await names()).join('|') === order, [order, await names()]);
    await p.locator('.pane:not([hidden]) .conv-tab[data-chat="skool~bb22"]').click();
    await h.wait(200);
    check('a tap opens it and reads it, the tab stays in its place', (await open()) === 'skool~bb22' && (await names()).join('|') === order, [await open(), order, await names()]);

    // A finger drags a tab too (wish of the user, 2026-12-05): hold it, then move it over another one
    const tabBox = async (cid) => p.locator(`.pane:not([hidden]) .conv-tab[data-chat="${cid}"]`).boundingBox();
    const from = await tabBox('skool~bb22');
    const to = await tabBox('skool~aa11');
    const touch = (type, x, y) => h.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const y = from.y + from.height / 2;
    await touch('touchStart', from.x + from.width / 2, y);
    await h.wait(650);
    for (const x of [from.x + from.width / 2 - 20, to.x + 20, to.x + 8]) { await touch('touchMove', x, y); await h.wait(60); }
    const marked = await p.evaluate(() => ({ drag: !!document.querySelector('.pane:not([hidden]) .conv-tab.dragging[data-chat="skool~bb22"]'), before: !!document.querySelector('.pane:not([hidden]) .conv-tab.drop-before[data-chat="skool~aa11"]') }));
    check('finger: held and moved, the tab is dragged and the place marked', marked.drag && marked.before, marked);
    await touch('touchEnd');
    await h.wait(200);
    check('… lifted: it stands before the other one, no menu', (await names()).join('|').startsWith('Main chat|Documentation|Release') && await p.evaluate(() => document.getElementById('row-menu').hidden), await names());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
