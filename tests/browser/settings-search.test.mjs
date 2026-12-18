// The search at the top of the settings (wish of the user, 2026-12-09): it finds headings and fields of the page, also by
// the words of their hint (folded into a tooltip with a mouse), names the block of a hit, and a pick goes there.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ context: { isMobile: false, hasTouch: false }, bots: [bot('a', 'Anna')] });
    const p = h.page;
    await p.setViewportSize({ width: 1280, height: 900 });
    await h.wait(300);
    await p.evaluate(async () => (await import('./js/settings.js')).openSettings());
    await h.wait(300);
    const field = '#settings-search';
    const hits = () => p.locator('#settings-search-hits .settings-hit').allTextContents();
    // like the search in a chat: hidden until the magnifier in the head opens its bar (2026-12-10)
    check('the search is hidden at first', !(await p.isVisible('#settings .settings-search')));
    await p.click('#settings-find');
    await h.wait(100);
    check('the magnifier opens the bar above the tabs, the cursor in it', await p.evaluate(() => {
        const s = document.querySelector('#settings .settings-search').getBoundingClientRect();
        const tabs = document.getElementById('settings-tabs').getBoundingClientRect();
        return s.height > 0 && s.bottom <= tabs.top + 1 && document.activeElement?.id === 'settings-search';
    }));
    await p.fill(field, 'explain');
    await h.wait(100);
    const found = await hits();
    check('a field by its name, with its block', found.some((x) => x.startsWith('Explain mode') && x.endsWith('For all bots')), found);
    await p.fill(field, 'whisper spells');
    await h.wait(100);
    check('a field by the words of its hint', (await hits()).some((x) => x.startsWith('Words for voice messages')), await hits());
    await p.fill(field, 'keyboard');
    await h.wait(100);
    check('a heading of a block', (await hits())[0] === 'Keyboard shortcuts', await hits());
    await p.keyboard.press('Enter');
    await h.wait(150);
    const went = await p.evaluate(() => {
        const head = [...document.querySelectorAll('#settings h3')].find((x) => x.textContent === 'Keyboard shortcuts');
        const box = document.querySelector('#settings > .dialog').getBoundingClientRect();
        const r = head.getBoundingClientRect();
        return { lit: head.classList.contains('settings-found'), inView: r.top >= box.top && r.bottom <= box.bottom, empty: document.getElementById('settings-search').value === '', closed: document.getElementById('settings-search-hits').hidden };
    });
    check('Enter: to the place, lit up, the search empty and closed', went.lit && went.inView && went.empty && went.closed && !(await p.isVisible('#settings .settings-search')), went);
    await p.click('#settings-find');
    await p.fill(field, 'qqxyz');
    await h.wait(100);
    check('nothing found: says so', JSON.stringify(await hits()) === '["Nothing found"]', await hits());
    await p.keyboard.press('Escape');
    check('Escape empties the field, the settings stay', (await p.inputValue(field)) === '' && await p.isVisible('#settings'));
    await p.keyboard.press('Escape');
    check('a second Escape closes the bar, the settings stay', !(await p.isVisible('#settings .settings-search')) && await p.isVisible('#settings'));
    await p.click('#settings-find');
    await p.click('#settings-search-close');
    check('× closes the bar', !(await p.isVisible('#settings .settings-search')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
