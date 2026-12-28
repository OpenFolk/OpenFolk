// The magnifier at the top right of the chat menu's head (wish of the user, 2026-12-26): a panel's search shows only once it
// is pressed, with the cursor in it; again, or Escape in the empty field, folds it and ends the search. Another panel starts
// folded, one without a search has no magnifier. On a phone the same.
import { bot } from './harness.mjs';

const BOTS = [bot('pdf', 'PDF-Reader', { machine: 'desk' }), bot('anna', 'Anna', { machine: 'desk' })];
const focused = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);

export default async function ({ start, check }) {
    for (const [name, context] of /** @type {const} */ ([['wide', { isMobile: false, hasTouch: false, viewport: { width: 1440, height: 900 } }], ['phone', undefined]])) {
        const h = await start({ bots: BOTS, online: ['desk'], ...(context ? { context } : {}) });
        const p = h.page;
        await h.openChat('PDF');
        await h.wait(200);
        await p.$eval('.pane:not([hidden]) [data-el=chat-menu]', (b) => b.click());
        await h.wait(400);
        const shot = (x) => p.screenshot({ path: `.shots/side-find-${x}-${name}.png` });
        for (const [view, field] of [['info', '#info-find'], ['chats', '#chats-search'], ['files', '#files-search'], ['vault', '#vault-folder-search'], ['todos', '#todos-search'], ['changes', '#changes-search'], ['setup', '#settings-search']]) {
            const tab = p.locator(`#side-tabs [data-side=${view}]`);
            if (await tab.isHidden()) { check(`${name}, ${view}: the tab is there`, false); continue; }
            await tab.click();
            await h.wait(300);
            check(`${name}, ${view}: the search hidden at first, no cursor in it`, await p.isHidden(field) && `#${await focused(p)}` !== field);
            await shot(`${view}-closed`);
            const at = await p.evaluate(() => {
                const b = document.getElementById('side-find').getBoundingClientRect();
                const head = document.querySelector('#side-tabs .side-head').getBoundingClientRect();
                return { right: Math.round(head.right - b.right), inside: b.width > 0 && b.top >= head.top && b.bottom <= head.bottom };
            });
            check(`${name}, ${view}: the magnifier at the top right of the head`, at.inside && at.right >= 0 && at.right <= 12, at);
            await p.click('#side-find');
            check(`${name}, ${view}: a click shows it with the cursor in it`, await p.isVisible(field) && `#${await focused(p)}` === field && (await p.getAttribute('#side-find', 'aria-pressed')) === 'true', await focused(p));
            await p.keyboard.type('abc');
            await shot(`${view}-open`);
            await p.click('#side-find');
            check(`${name}, ${view}: again: folded and emptied`, await p.isHidden(field) && (await p.inputValue(field)) === '' && (await p.getAttribute('#side-find', 'aria-pressed')) === 'false');
            await p.click('#side-find');
            await p.keyboard.type('abc');
            await p.keyboard.press('Escape');
            check(`${name}, ${view}: Escape empties it first`, await p.isVisible(field) && (await p.inputValue(field)) === '');
            await p.keyboard.press('Escape');
            check(`${name}, ${view}: … then folds it, the panel stays`, await p.isHidden(field) && await p.isVisible('#side-find'));
            // left open with a word: the next panel starts folded, and so does this one later
            await p.click('#side-find');
            await p.keyboard.type('abc');
        }
        await p.click('#side-tabs [data-side=files]');
        await h.wait(300);
        check(`${name}: back on a panel its search is folded and empty`, await p.isHidden('#files-search') && (await p.inputValue('#files-search')) === '');
        await p.click('#side-tabs [data-side=tools]');
        await h.wait(300);
        check(`${name}: no magnifier where there is no search`, await p.isHidden('#side-find'));
        check(`${name}: no errors`, h.errors.length === 0, h.errors);
        await h.close();
    }
}
