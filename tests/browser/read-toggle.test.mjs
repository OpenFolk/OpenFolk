// With a mouse, on hover, a chat's tab and the row of a further chat in the list show read or unread left of their x;
// a click switches it without opening the chat.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        context: { isMobile: false, hasTouch: false },
        bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }] })],
    });
    const p = h.page;
    await p.setViewportSize({ width: 1300, height: 700 });
    await h.openChat('Skool');
    await h.wait(300);
    const tab = '.pane:not([hidden]) .conv-tab[data-chat="skool~aa11"]';
    const unread = () => p.evaluate(() => isUnread('skool~aa11'));
    check('read at first', !(await unread()));
    await p.hover(tab);
    const order = await p.evaluate((s) => { const k = document.querySelector(s); const r = k.querySelector('.conv-dot').getBoundingClientRect(); const x = k.querySelector('.conv-close').getBoundingClientRect(); return { left: r.right <= x.left + 1, shown: getComputedStyle(k.querySelector('.conv-dot')).visibility === 'visible', dots: k.querySelectorAll('.dot').length }; }, tab);
    check('tab on hover: one dot, read or unread, left of the x', order.left && order.shown && order.dots === 1, order);
    await p.click(`${tab} .conv-dot`);
    await h.wait(200);
    check('a click marks it unread, the open chat stays', (await unread()) && (await p.evaluate(() => activePane().chatId)) === 'skool');
    const row = '#chat-list li.sub[data-chat="skool~aa11"]';
    await p.hover(row);
    check('list row on hover: the switch shows the orange dot, left of the x', await p.isVisible(`${row} .row-read .dot.new`) && await p.evaluate((s) => document.querySelector(`${s} .row-read`).getBoundingClientRect().right <= document.querySelector(`${s} .row-close`).getBoundingClientRect().left + 1, row));
    await p.click(`${row} .row-read`);
    await h.wait(200);
    check('a click in the list marks it read again, nothing opens', !(await unread()) && (await p.evaluate(() => activePane().chatId)) === 'skool');

    // At the end of the list: "Mark all as read", only while something is unread (wish of the user, 2026-12-05)
    const readAll = '#chat-list li.list-read-all button';
    check('nothing unread: no "mark all as read"', !(await p.isVisible(readAll)));
    await p.hover(tab);
    await p.click(`${tab} .conv-dot`);
    await h.wait(200);
    const last = await p.evaluate(() => { const li = document.querySelector('#chat-list li.list-read-all'); return li && li === document.querySelector('#chat-list').lastElementChild ? li.textContent : null; });
    check('something unread: the button at the very bottom of the list', last === 'Mark all as read', last);
    await p.click(readAll);
    await h.wait(200);
    check('… a tap reads everything and the button goes', !(await unread()) && !(await p.isVisible(readAll)));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
