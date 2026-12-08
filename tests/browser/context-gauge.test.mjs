// How full the context is: a ring next to the composer's plus (wish of the user, 2026-12-02), nothing in the header;
// with the model's window filled by the share with the percentage inside (green, amber from 40 %, red from 80 %), the
// exact figures in its tooltip and on the bot's page, a mark in the list from 80 %. Without a window an empty ring with
// the tokens used.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader')] });
    const p = h.page;
    const gauge = () => p.evaluate(() => {
        const g = /** @type {HTMLElement} */ (document.querySelector('.pane:not([hidden]) [data-el=context-ring]'));
        if (!g || g.hidden) return null;
        const fill = g.querySelector('.fill');
        const dash = fill?.getAttribute('stroke-dasharray')?.split(' ').map(Number);
        return {
            level: g.classList[1] || '', value: g.querySelector('.value')?.textContent, title: g.getAttribute('title'),
            share: dash ? Math.round((dash[0] / dash[1]) * 100) : 0, color: fill ? getComputedStyle(fill).stroke : '',
            nextToPlus: g.previousElementSibling?.previousElementSibling?.getAttribute('data-el') === 'btn-attach',
        };
    });
    const mark = () => p.locator('#chat-list .context-full').count();
    const inHeader = () => p.locator('.pane:not([hidden]) .bar .context-gauge, .pane:not([hidden]) .bar .context-figure').count();
    await h.openChat('PDF');
    check('nothing measured: no ring', (await gauge()) === null);
    await h.push({ type: 'context', botId: 'pdf', tokens: 42000 });
    await h.wait(100);
    const bare = await gauge();
    check('without a window an empty ring with the tokens', bare?.value === '42k' && bare.share === 0 && bare.title === 'context 42k', bare);

    await h.push({ type: 'context', botId: 'pdf', tokens: 300000, max: 1000000 });
    await h.wait(100);
    const green = await gauge();
    check('the ring right of the plus, nothing in the header', green?.nextToPlus && (await inHeader()) === 0, green);
    check('the ring filled by the share, the percentage inside, the figures in its tooltip', green?.value === '30%' && green.share === 30 && green.title.includes('300,000'), green);
    check('green up to 40 %', green?.level === 'ok', green);

    await h.push({ type: 'context', botId: 'pdf', tokens: 588000, max: 1000000 });
    await h.wait(100);
    const amber = await gauge();
    check('amber from 40 %, not the accent', amber?.level === 'warning' && amber.color === 'rgb(202, 138, 4)', amber);
    check('the exact figures in the tooltip', amber?.title === '588,000 of 1,000,000 tokens (59%)', amber?.title);
    check('no mark in the list below 80 %', (await mark()) === 0);
    // a tap on the ring: its menu above the box with the figures (the bot's page no longer has them)
    await p.click('.pane:not([hidden]) [data-el=context-ring]');
    await h.wait(100);
    const menu = (await p.locator('.pane:not([hidden]) [data-el=header-menu] .menu-info strong').allTextContents()).join('');
    check('the ring\'s menu: the figures with the window', menu === 'Context: 588,000 of 1,000,000 tokens (59%)', menu);
    await p.click('.pane:not([hidden]) [data-el=context-ring]');
    await h.wait(100);

    await h.push({ type: 'context', botId: 'pdf', tokens: 170000, max: 200000 });
    await h.wait(100);
    const red = await gauge();
    check('red from 80 %', red?.level === 'critical' && red.value === '85%', red);
    check('a mark in the list from 80 %, with the figures', (await mark()) === 1
        && (await p.locator('#chat-list .context-full').getAttribute('title')) === 'Context almost full: 170,000 of 200,000 tokens (85%)');
    // a figure, not a second dot next to the unread one (wish of the user, 2026-12-06)
    const shown = await p.evaluate(() => {
        const m = document.querySelector('#chat-list .context-full');
        return { text: m.textContent, dots: m.closest('li').querySelectorAll('.meta i.dot').length };
    });
    check('the mark is the share as a figure, the row keeps one dot', shown.text === '85%' && shown.dots === 1, shown);

    await h.push({ type: 'context', botId: 'pdf', tokens: 0 });
    await h.wait(100);
    check('a new session: ring and mark gone', (await gauge()) === null && (await mark()) === 0);
    await h.push({ type: 'context', botId: 'pdf', tokens: 9000 });
    await h.wait(100);
    check('the next figure without a window: an empty ring', (await gauge())?.share === 0);
}
