// A panel of the side column opened by a click: with a real keyboard (no touch screen alone) the cursor goes into its
// search at once (side.js focusSearch); on a phone it does not, the on-screen keyboard would cover the panel.
import { bot } from './harness.mjs';

const BOTS = [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna')];
const focused = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);

export default async function ({ start, check }) {
    const h = await start({ bots: BOTS, context: { isMobile: false, hasTouch: false, viewport: { width: 1440, height: 900 } } });
    const p = h.page;
    await h.openChat('PDF');
    await h.wait(200);
    await p.$eval('.pane:not([hidden]) [data-el=chat-settings]', (b) => b.click());
    await h.wait(300);
    check('desktop: the bot\'s page takes the cursor in its search', (await focused(p)) === 'info-find', await focused(p));
    await p.click('#side-tabs [data-side=files]');
    await h.wait(300);
    check('desktop: a tab click puts the cursor in the files\' search', (await focused(p)) === 'files-search', await focused(p));
    await p.keyboard.type('abc');
    check('typing goes straight into the search', (await p.inputValue('#files-search')) === 'abc');

    const t = await start({ bots: BOTS });
    await t.openChat('PDF');
    await t.wait(200);
    await t.page.$eval('.pane:not([hidden]) [data-el=chat-settings]', (b) => b.click());
    await t.wait(300);
    check('touch: no field takes the cursor', !['info-find', 'files-search'].includes(await focused(t.page)), await focused(t.page));
}
