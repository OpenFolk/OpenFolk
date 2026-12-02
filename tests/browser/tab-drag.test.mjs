// A bot's chat tabs: a further chat is dragged with the mouse before or after another one, the order stays on this
// device; something unread shows as a dot at the tab's top right, the open tab too.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        context: { isMobile: false, hasTouch: false },
        bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'a1', title: 'One', createdAt: '' }, { id: 'a2', title: 'Two', createdAt: '' }, { id: 'a3', title: 'Three', createdAt: '' }] })],
    });
    const p = h.page;
    await p.setViewportSize({ width: 1300, height: 700 });
    await h.openChat('Skool');
    await h.wait(300);
    const tabs = () => p.$$eval('.pane:not([hidden]) .conv-tab[data-chat]', (ks) => ks.map((k) => k.querySelector('.conv-label').textContent).join('|'));
    const before = await tabs();
    check('the main chat first, not draggable; the others are', before.startsWith('Main chat|') && await p.$eval('.pane:not([hidden]) .conv-tab[data-chat="skool"]', (k) => !k.draggable) && await p.$eval('.pane:not([hidden]) .conv-tab[data-chat="skool~a3"]', (k) => k.draggable), before);
    const last = before.split('|').at(-1);
    const lastId = await p.$$eval('.pane:not([hidden]) .conv-tab[data-chat]', (ks) => ks.at(-1).dataset.chat);
    const secondId = await p.$$eval('.pane:not([hidden]) .conv-tab[data-chat]', (ks) => ks[1].dataset.chat);
    const box = await p.locator(`.pane:not([hidden]) .conv-tab[data-chat="${secondId}"]`).boundingBox();
    await p.locator(`.pane:not([hidden]) .conv-tab[data-chat="${lastId}"]`).dragTo(p.locator(`.pane:not([hidden]) .conv-tab[data-chat="${secondId}"]`), { targetPosition: { x: 4, y: box.height / 2 } });
    await h.wait(200);
    const moved = await tabs();
    check('dragged before the first further chat', moved.split('|')[1] === last, [before, moved]);
    await p.reload();
    await h.wait(800);
    await h.openChat('Skool');
    await h.wait(300);
    check('the order stays after a reload', (await tabs()) === moved, await tabs());
    await h.push({ type: 'done', machine: 'desk', chatId: 'skool~a2', botId: 'skool', entry: { id: 'x', role: 'assistant', botId: 'skool', text: 'Hi', ts: new Date().toISOString() } });
    await h.wait(200);
    await p.mouse.move(600, 400);
    const dot = await p.evaluate(() => { const k = document.querySelector('.pane:not([hidden]) .conv-tab[data-chat="skool~a2"]'); const d = k.querySelector('.conv-dot .dot.new'); if (!d) return null; const r = d.getBoundingClientRect(), kr = k.getBoundingClientRect(); const l = k.querySelector('.conv-label').getBoundingClientRect(); return { top: r.top - kr.top < kr.height / 2, right: r.left >= l.right - 4 && r.left - l.right < 8, visible: getComputedStyle(d).visibility === 'visible' }; });
    check('unread: a dot at the top right of the name', dot && dot.top && dot.right && dot.visible, dot);
    await p.evaluate(() => toggleUnread('skool'));
    await h.wait(200);
    check('the open tab marked unread shows it too', !!(await p.$('.pane:not([hidden]) .conv-tab[data-chat="skool"] .conv-dot .dot.new')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
