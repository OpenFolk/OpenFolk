// Closing a conversation with a mouse: the x on its tab and on its row in the list shows only on hover and sends it to the
// bot's earlier conversations (conversation_archive).
import { bot } from './harness.mjs';
export default async function ({ start, check }) {
    const h = await start({ bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Webstore release', createdAt: '' }, { id: 'bb22', title: 'A very long name of a conversation that cannot fit', createdAt: '' }] })], context: { isMobile: false, hasTouch: false } });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(300);
    await h.openChat('Skool');
    await h.wait(300);
    const vis = (sel) => p.evaluate((s) => { const n = document.querySelector(s); return !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden'; }, sel);
    const tabX = '.pane:not([hidden]) .conv-tab[data-chat="skool~aa11"] .conv-close';
    const rowX = '#chat-list li.sub[data-chat="skool~aa11"] .row-close';
    await p.mouse.move(700, 700);
    check('mouse: no x before hovering', !(await vis(tabX)) && !(await vis(rowX)));
    const short = '.pane:not([hidden]) .conv-tab[data-chat="skool~aa11"]';
    const before = await p.$eval(short, (k) => k.getBoundingClientRect().width);
    await p.hover(short);
    check('mouse: the tab x on hover', await vis(tabX));
    // the x and the dot lie over the end of the name: the tab keeps its width (wish of the user, 2026-12-07)
    const after = await p.$eval(short, (k) => k.getBoundingClientRect().width);
    check('hovering does not widen the tab', Math.abs(after - before) < 0.5, [before, after]);
    // a tab is as wide as its name up to 150px; a long name is cut there and the x lies over its end, inside the tab
    const long = '.pane:not([hidden]) .conv-tab[data-chat="skool~bb22"]';
    const widths = await p.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) .conv-tab[data-chat]')].map((k) => Math.round(k.getBoundingClientRect().width)));
    check('the tabs as wide as their names, the long one at most 150px', widths.length === 3 && new Set(widths).size > 1 && Math.max(...widths) <= 150 && Math.min(...widths) >= 64, widths);
    await p.hover(long);
    const cut = await p.evaluate((s) => {
        const k = document.querySelector(s), l = k.querySelector('.conv-label'), x = k.querySelector('.conv-close');
        const kr = k.getBoundingClientRect(), xr = x.getBoundingClientRect();
        return { cut: l.scrollWidth > l.clientWidth, over: xr.left >= kr.left && xr.right <= kr.right, shown: getComputedStyle(x).visibility === 'visible', title: k.title || k.dataset.tipText || '' };
    }, long);
    check('a long name is cut, the x shows over its end on hover, inside the tab, the full name as the tooltip', cut.cut && cut.over && cut.shown && cut.title.startsWith('A very long'), cut);
    await p.click(`${long} .conv-close`);
    await h.wait(200);
    const viaTab = h.sent.findLast((f) => f.type === 'conversation_archive');
    check('the x over the name closes that conversation', viaTab && viaTab.chatId === 'skool~bb22', viaTab);
    const metaBefore = await p.locator('#chat-list li.sub[data-chat="skool~aa11"] .meta').boundingBox();
    await p.hover('#chat-list li.sub[data-chat="skool~aa11"]');
    const metaAfter = await p.locator('#chat-list li.sub[data-chat="skool~aa11"] .meta').boundingBox();
    check('the x shows on hover without moving time and model', Math.abs(metaBefore.x - metaAfter.x) < 1, [metaBefore, metaAfter]);
    check('mouse: the row x on hover', await vis(rowX));
    const av = await p.locator('#chat-list li[data-chat="skool"] .avatar').boundingBox();
    const info = await p.locator('#chat-list li.sub[data-chat="skool~aa11"] .sub-mark').boundingBox();
    const meta = await p.locator('#chat-list li.sub[data-chat="skool~aa11"] .meta').boundingBox();
    const xBox = await p.locator(rowX).boundingBox();
    const mainMeta = await p.locator('#chat-list li[data-chat="skool"] .meta').boundingBox();
    const metaHidden = await p.$eval('#chat-list li.sub[data-chat="skool~aa11"] .meta', (n) => getComputedStyle(n).visibility === 'hidden');
    check('the arrow starts flush with the avatar above', Math.abs(av.x - info.x) < 2, { av, info });
    check('no gap kept for the x: time and model end where the bot row\'s do, the x takes their place on hover',
        Math.abs((meta.x + meta.width) - (mainMeta.x + mainMeta.width)) < 2 && Math.abs((xBox.x + xBox.width) - (meta.x + meta.width)) < 2 && metaHidden, { meta, mainMeta, xBox, metaHidden });
    await p.click(rowX);
    await h.wait(200);
    const a = h.sent.findLast((f) => f.type === 'conversation_archive');
    check('the row x closes the conversation', a && a.chatId === 'skool~aa11' && a.on === true, a);
    await h.close();
}
