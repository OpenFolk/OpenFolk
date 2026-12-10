// Split like VS Code (wish of the user, 2026-12-10): "Split right" in a tab's menu puts that chat into a second pane next
// to the first, each with its own row of tabs; "Close the split" makes it one again. A reload brings the split back. A
// narrow window shows the active chat only, a phone has no split.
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

    // a chat from the list opens in the active pane, the other stays
    await p.locator('.pane:not([hidden])').nth(1).click({ position: { x: 200, y: 300 } });
    await h.openChat('Cloud');
    await h.wait(300);
    check('the list opens in the active pane, the other one stays', JSON.stringify(await shown()) === '["skool~bb22","cloud"]', await shown());

    await p.reload();
    await h.wait(1200);
    check('a reload brings the split back', JSON.stringify(await shown()) === '["skool~bb22","cloud"]', await shown());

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
    check('the x closes its side: one pane again with the other chat', JSON.stringify(await shown()) === '["skool~bb22"]', await shown());
    check('… and the x is gone', JSON.stringify(await xs()) === '[false]', await xs());
    await menu('skool~bb22', 0);
    await pick('Split right');
    await menu('skool~bb22', 1);
    await pick('Close the split');
    check('"Close the split" in the menu: one pane again', (await shown()).length === 1, await shown());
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
