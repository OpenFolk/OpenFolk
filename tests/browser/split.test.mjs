// Split like VS Code (wish of the user, 2026-12-10): "Split right" in a tab's menu puts that chat into a second pane next
// to the first, each with its own row of tabs; "Close the split" makes it one again. A reload brings the split back. A
// narrow window shows the active chat only, a phone has no split. Since 2026-12-16 a split shows one bot's chats only, each
// tab in one of the two rows; a tab dragged into the other row moves there, another bot from the list ends the split.
import { bot } from './harness.mjs';

const BOTS = () => [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }, { id: 'bb22', title: 'Docs', createdAt: '' }] }), bot('cloud', 'Cloud Carlo')];

export default async function ({ start, check }) {
    const h = await start({ context: { isMobile: false, hasTouch: false }, bots: BOTS() });
    const p = h.page;
    await p.setViewportSize({ width: 1600, height: 800 });
    await h.openChat('Skool');
    await h.wait(300);
    const shown = () => p.$$eval('.pane:not([hidden])', (ps) => ps.map((x) => x.querySelector('.conv-tab.on')?.dataset.chat || ''));
    const menu = async (chat, pane = 0) => {
        await p.locator('.pane:not([hidden])').nth(pane).locator(`.conv-tab[data-chat="${chat}"]`).click({ button: 'right' });
        await h.wait(150);
        return p.locator('#row-menu button').allTextContents();
    };
    const pick = async (text) => { await p.locator('#row-menu button', { hasText: text }).click(); await h.wait(300); };

    check('the menu offers "Split right"', (await menu('skool~aa11')).includes('Split right'));
    await pick('Split right');
    check('split: two panes side by side, the chat on the right', JSON.stringify(await shown()) === '["skool","skool~aa11"]', await shown());
    const boxes = await p.$$eval('.pane:not([hidden])', (ps) => ps.map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
    check('… next to each other, each with its own tabs', boxes[0][1] <= boxes[1][0] + 1 && await p.locator('.pane:not([hidden]) [data-el=conv-tabs]').count() === 2, boxes);

    // the open chat of the left pane split: it goes right, the left one moves on to another chat of the bot
    await menu('skool', 0);
    await pick('Move to the other side');
    check('the open chat to the other side: the left pane moves on', JSON.stringify(await shown()) === '["skool~bb22","skool"]', await shown());

    // each tab in one row only: the left one keeps what was not moved, the right one what went there
    const rows = () => p.$$eval('.pane:not([hidden])', (ps) => ps.map((x) => [...x.querySelectorAll('.conv-tab[data-chat]')].map((k) => k.dataset.chat)));
    check('each tab in one row only, never in both', JSON.stringify(await rows()) === '[["skool~bb22"],["skool","skool~aa11"]]', await rows());

    // dragging a tab into the other row moves it there and opens it on that side
    const tabBox = await p.locator('.pane:not([hidden])').nth(0).locator('.conv-tab[data-chat="skool~bb22"]').boundingBox();
    await p.locator('.pane:not([hidden])').nth(1).locator('.conv-tab[data-chat="skool~aa11"]')
        .dragTo(p.locator('.pane:not([hidden])').nth(0).locator('.conv-tab[data-chat="skool~bb22"]'), { targetPosition: { x: tabBox.width - 4, y: tabBox.height / 2 } });
    await h.wait(300);
    check('a tab dragged into the other row moves there and opens', JSON.stringify(await rows()) === '[["skool~bb22","skool~aa11"],["skool"]]'
        && JSON.stringify(await shown()) === '["skool~aa11","skool"]', [await rows(), await shown()]);
    // the main chat changes sides too, dropped on the row's free room; its pane has no chat left and goes
    await p.locator('.pane:not([hidden])').nth(1).locator('.conv-tab[data-chat="skool"]')
        .dragTo(p.locator('.pane:not([hidden])').nth(0).locator('[data-el=conv-tabs]'), { targetPosition: { x: 600, y: 10 } });
    await h.wait(300);
    check('the last tab of a side dragged over: the split closes, all tabs in one row', (await shown()).length === 1 && (await rows())[0].length === 3, [await rows(), await shown()]);
    await menu('skool~bb22', 0);
    await pick('Split right');
    check('split again: only the tab split off stands right', JSON.stringify(await rows()) === '[["skool","skool~aa11"],["skool~bb22"]]', await rows());

    await p.reload();
    await h.wait(1200);
    check('a reload brings the split back with its sides', JSON.stringify(await shown()) === '["skool","skool~bb22"]'
        && JSON.stringify(await rows()) === '[["skool","skool~aa11"],["skool~bb22"]]', [await shown(), await rows()]);

    await p.setViewportSize({ width: 900, height: 800 });
    await h.wait(300);
    check('too narrow: the active chat only', (await shown()).length === 1);
    await p.setViewportSize({ width: 1600, height: 800 });
    await h.wait(300);
    check('… the other comes back with the room', (await shown()).length === 2);

    const xs = () => p.$$eval('.pane:not([hidden]) [data-el=split-close]', (n) => n.map((x) => !x.hidden));
    check('split: an x in the head of each pane, left of the search', JSON.stringify(await xs()) === '[true,true]'
        && await p.$eval('.pane:not([hidden]) [data-el=split-close]', (x) => x.nextElementSibling?.dataset.el === 'chat-find'), await xs());
    await p.locator('.pane:not([hidden])').nth(1).locator('[data-el=split-close]').click();
    await h.wait(300);
    check('the x closes its side: one pane again with the other chat, all tabs back in its row', JSON.stringify(await shown()) === '["skool"]' && (await rows())[0].length === 3, [await shown(), await rows()]);
    check('… and the x is gone', JSON.stringify(await xs()) === '[false]', await xs());
    await menu('skool~bb22', 0);
    await pick('Split right');
    await menu('skool~bb22', 1);
    await pick('Close the split');
    check('"Close the split" in the menu: one pane again', (await shown()).length === 1, await shown());
    // another bot from the list ends the split: a split shows one bot's chats only
    await menu('skool~bb22', 0);
    await pick('Split right');
    check('split once more', (await shown()).length === 2, await shown());
    await h.openChat('Cloud');
    await h.wait(300);
    check('another bot from the list: the split ends, its chat alone', JSON.stringify(await shown()) === '["cloud"]', await shown());
    // too few tabs for two sides (wish of the user, 2026-12-21): the chat stays, the other side opens empty for a tab
    check('a bot with its main chat only offers "Split right" too', (await menu('cloud', 0)).includes('Split right'));
    await pick('Split right');
    const empty = () => p.$$eval('.pane:not([hidden])', (ps) => ps.map((x) => x.classList.contains('empty-side')));
    check('… split: the chat stays left, the right side is empty with its hint', JSON.stringify(await empty()) === '[false,true]'
        && await p.locator('.pane.empty-side .split-empty').isVisible() && await p.locator('.pane.empty-side [data-el=composer]').isHidden(), await empty());
    check('… the empty side has the bot\'s row with "+"', await p.locator('.pane.empty-side .conv-tab.conv-new').isVisible());
    await p.locator('.pane.empty-side [data-el=split-empty-close]').click();
    await h.wait(300);
    check('"Close the split" on the empty side: the chat alone again', JSON.stringify(await shown()) === '["cloud"]' && JSON.stringify(await empty()) === '[false]', await shown());
    await menu('cloud', 0);
    await pick('Split right');
    await p.locator('.pane:not([hidden])').nth(0).locator('.conv-tab[data-chat="cloud"]').dragTo(p.locator('.pane.empty-side .split-empty'));
    await h.wait(300);
    check('the tab dragged onto the empty side: it opens there, the side left without a chat goes', JSON.stringify(await shown()) === '["cloud"]' && JSON.stringify(await empty()) === '[false]', [await shown(), await empty()]);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    const m = await start({ bots: BOTS() });
    await m.openChat('Skool');
    await m.wait(300);
    const items = await m.page.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) .conv-tab[data-chat]')].length);
    await m.page.locator('.pane:not([hidden]) .conv-tab[data-chat="skool~aa11"]').click({ button: 'right' });
    await m.wait(150);
    check('a phone: no split in the menu', items > 0 && !(await m.page.locator('#row-menu button').allTextContents()).includes('Split right'));
    await m.close();
}
