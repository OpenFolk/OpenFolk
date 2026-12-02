// Phone: the pages of the tab bar (status, missions, settings, notifications) are the tabs themselves, not pages on
// top of the list: no arrow back, the tab bar stays below them. Inside a tab (a mission) the arrow leads back.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ online: ['desk'], bots: [bot('pdf', 'PDF-Reader')] });
    const p = h.page;
    await p.setViewportSize({ width: 390, height: 844 });
    await h.wait(200);
    const state = () => p.evaluate(() => {
        const shown = (e) => Boolean(e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
        const arrows = [document.getElementById('git-back'), ...document.querySelectorAll('#settings .page-back, #todos .page-back')].filter(shown);
        const bar = document.getElementById('tab-bar');
        const r = bar.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { arrows: arrows.length, bar: shown(bar) && bar.contains(top), on: document.querySelector('#tab-bar .tab.on')?.dataset.tab };
    });
    for (const tab of ['machines', 'missions', 'settings', 'notices', 'bots']) {
        await p.click(`[data-tab=${tab}]`);
        await h.wait(250);
        const s = await state();
        check(`${tab}: no arrow back, the tab bar on top below`, s.arrows === 0 && s.bar && s.on === tab, s);
    }
    // a page inside a tab keeps its way back: a bot's chat has its arrow and no tab bar
    await h.openChat('PDF');
    check('a chat: its own arrow, no tab bar', await p.isVisible('.pane:not([hidden]) [data-el=btn-back]') && !(await p.isVisible('#tab-bar')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
