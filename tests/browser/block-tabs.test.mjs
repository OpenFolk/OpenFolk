// The panels of the chat menu with several blocks get a row of tabs to them (wish of the user, 2026-12-15), like Setup:
// right below the chat menu's tabs and joined to them, a tap scrolls to its block, the block at the top is marked. A
// panel of one block has none.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    for (const [name, width] of [['wide', 1440], ['phone', 390]]) {
        const h = await start({ context: { isMobile: false, hasTouch: false }, online: ['desk'], bots: [bot('anna', 'Anna', { machine: 'desk' })] });
        const p = h.page;
        await p.setViewportSize({ width, height: 800 });
        await h.openChat('Anna');
        await h.wait(300);
        await p.click('.pane:not([hidden]) [data-el=chat-menu]');
        await h.wait(300);
        await p.click('#side-tabs [data-side=info]');
        await h.wait(400);
        await p.click('#side-find');
        const info = await p.evaluate(() => {
            const row = document.querySelector('#info .panel-top > .block-tabs');
            const side = document.getElementById('side-tabs');
            return {
                shown: Boolean(row) && !row.hidden,
                next: side.nextElementSibling === row,
                gap: row ? Math.round(row.getBoundingClientRect().top - side.getBoundingClientRect().bottom) : -1,
                aboveSearch: row ? row.getBoundingClientRect().bottom <= document.getElementById('info-find').getBoundingClientRect().top : false,
                labels: row ? [...row.children].map((b) => b.textContent) : [],
                first: row?.querySelector('.on')?.textContent,
                joined: getComputedStyle(side.querySelector('.tab.on')).backgroundColor === getComputedStyle(row).backgroundColor,
            };
        });
        check(`${name}: the bot's page has tabs to its blocks, right below the chat menu's tabs`, info.shown && info.next && Math.abs(info.gap) <= 1 && info.aboveSearch, info);
        check(`${name}: one tab per block, the first marked; no "Overview" (2026-12-17)`, info.labels.length >= 4 && !info.labels.includes('Overview') && info.labels.includes('Routines') && info.first === 'Routines', info.labels);
        check(`${name}: the open main tab flows into the row`, info.joined, info);
        // a tab leads to its block and marks it
        await p.click('#info .block-tabs .conv-tab:text-is("Knowledge")');
        await h.wait(200);
        const jump = await p.evaluate(() => {
            const top = document.querySelector('#info .panel-top').getBoundingClientRect().bottom;
            const head = [...document.querySelectorAll('#info .info-block > h3')].find((x) => x.textContent === 'Knowledge');
            return { at: Math.round(head.getBoundingClientRect().top - top), on: document.querySelector('#info .block-tabs .on')?.textContent };
        });
        check(`${name}: a tab scrolls to its block below the fixed top and marks it`, jump.at >= 0 && jump.at <= 20 && jump.on === 'Knowledge', jump);
        await p.screenshot({ path: `.shots/block-tabs-info-${name}.png` });
        // one block, no row: the files
        await p.click('#side-tabs [data-side=files]');
        await h.wait(400);
        check(`${name}: a panel of one block has no row`, await p.evaluate(() => !document.querySelector('#files .block-tabs:not([hidden])')));
        check(`${name}: no errors`, h.errors.length === 0, h.errors);
        await h.close();
    }
}
