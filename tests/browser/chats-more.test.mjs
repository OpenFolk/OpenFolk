// The block "Chats" of the bot's page folds like the other lists there (wish of the user, 2026-12-17): each section
// shows three chats and "Show N more" below; the open chat and a card with its preview unfolded never fold; a search
// shows every hit; the button opens and closes the section.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const conversations = [
        ...Array.from({ length: 6 }, (_, i) => ({ id: `o${i}`, title: `Open ${i}`, createdAt: `2026-12-0${i + 1}T10:00:00Z` })),
        ...Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, title: `Closed ${i}`, createdAt: '', archived: `2026-11-0${i + 1}T10:00:00Z` })),
    ];
    const h = await start({ bots: [bot('skool', 'Skool Sven', { conversations })], context: { isMobile: false, hasTouch: false } });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    await h.wait(200);
    await h.openChat('Skool');
    await p.evaluate(() => openTitlePage());
    await h.wait(300);
    /** The titles shown in a section (0 open, 1 closed) and the text of its button. */
    const section = (i) => p.evaluate((n) => {
        const list = document.querySelectorAll('#chats-list > .chats-list')[n];
        const shown = [...list.querySelectorAll(':scope > .chats-row')].filter((r) => r.getClientRects().length).map((r) => r.querySelector('.chats-title').textContent);
        const more = list.nextElementSibling?.matches('.list-more') ? list.nextElementSibling.textContent : '';
        return { shown, more };
    }, i);
    const open = await section(0);
    check('the open chats: three and "Show 4 more"', open.shown.length === 3 && open.shown[0] === 'Main chat' && open.more === 'Show 4 more', open);
    const closed = await section(1);
    check('the closed ones fold on their own', closed.shown.length === 3 && closed.more === 'Show 2 more', closed);

    await p.locator('#chats-list > .chats-list').first().locator('xpath=following-sibling::button[contains(@class,"list-more")][1]').click();
    await h.wait(150);
    const all = await section(0);
    check('the button shows them all and then folds them again', all.shown.length === 7 && all.more === 'Show less', all);
    check('… the other section stays folded', (await section(1)).shown.length === 3);

    // a card with its preview unfolded stays, folded or not
    await p.locator('#chats-list > .chats-list').nth(1).locator('xpath=following-sibling::button[contains(@class,"list-more")][1]').click();
    await h.wait(150);
    await p.click('#chats-list .chats-open[data-chat="skool~c0"]');
    await h.wait(150);
    await p.locator('#chats-list > .chats-list').nth(1).locator('xpath=following-sibling::button[contains(@class,"list-more")][1]').click();
    await h.wait(150);
    const kept = await section(1);
    check('a card with its preview unfolded does not fold', kept.shown.includes('Closed 0') && kept.shown.length === 4 && await p.isVisible('#chats-list .chats-unfold'), kept);

    await p.click('#chats-search-button');
    await p.fill('#chats-search', 'open');
    await h.wait(150);
    const hits = await section(0);
    check('a search shows every hit, no button', hits.shown.length === 6 && hits.more === '', hits);
    check('no errors', h.errors.length === 0, h.errors);
}
