// A chat's tab has no switch on hover (wish of the user, 2026-12-10): its menu (right click) marks it read or unread, and a
// double click renames it. The row of a further chat in the list keeps the switch left of its x; a click switches it
// without opening the chat.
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
    check('tab on hover: no dot of a read chat, only the x', await p.locator(`${tab} .dot`).count() === 0 && await p.isVisible(`${tab} .conv-close`));
    const markUnread = async () => {
        await p.click(tab, { button: 'right' });
        await h.wait(150);
        await p.locator('#row-menu button', { hasText: /Mark as (un)?read/ }).click();
        await h.wait(200);
    };
    await p.click(tab, { button: 'right' });
    await h.wait(150);
    const items = await p.locator('#row-menu button').allTextContents();
    check('its menu offers "Mark as unread"', items.includes('Mark as unread'), items);
    await p.keyboard.press('Escape');
    await markUnread();
    check('… which marks it unread, the open chat stays, the tab shows the dot', (await unread()) && (await p.evaluate(() => activePane().chatId)) === 'skool' && await p.locator(`${tab} .conv-dot .dot.new`).count() === 1);
    const row = '#chat-list li.sub[data-chat="skool~aa11"]';
    await p.hover(row);
    check('list row on hover: the switch shows the orange dot, left of the x', await p.isVisible(`${row} .row-read .dot.new`) && await p.evaluate((s) => document.querySelector(`${s} .row-read`).getBoundingClientRect().right <= document.querySelector(`${s} .row-close`).getBoundingClientRect().left + 1, row));
    await p.click(`${row} .row-read`);
    await h.wait(200);
    check('a click in the list marks it read again, nothing opens', !(await unread()) && (await p.evaluate(() => activePane().chatId)) === 'skool');

    // "All read" beside "+ New", only while something is unread (wish of the user, 2026-12-05; a button since 2026-12-11)
    const readAll = '#new-bar .read-all';
    check('nothing unread: no "all read"', !(await p.isVisible(readAll)));
    await markUnread();
    const shown = await p.evaluate(() => { const k = document.querySelector('#new-bar .read-all'); return k && k.previousElementSibling?.dataset.new === 'menu' ? { text: k.textContent, title: k.title } : null; });
    check('something unread: the button right of "+ New", the count in its tooltip', shown?.text === 'All read' && shown.title.startsWith('Mark all as read: 1 chat'), shown);
    await p.click(readAll);
    await h.wait(200);
    check('… a tap reads everything and the button goes', !(await unread()) && !(await p.isVisible(readAll)));
    await p.dblclick(tab);
    await h.wait(300);
    check('a double click on a tab renames it in place', await p.locator(`.pane:not([hidden]) .conv-rename`).count() === 1);
    await p.keyboard.press('Escape');
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
