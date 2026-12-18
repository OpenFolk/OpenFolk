// The settings show a tab per group below their head (seven groups since 2026-12-17), like a bot's conversations: a tap
// scrolls to the group, the group in view is marked, a group with nothing shown on this device has no tab.
export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    await p.click('[data-tab=settings]');
    await h.wait(200);
    const tabs = () => p.evaluate(() => [...document.querySelectorAll('#settings-tabs .conv-tab')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')));
    const shown = await p.evaluate(() => [...document.querySelectorAll('#settings .dialog .settings-group h2')].filter((x) => !x.closest('[hidden]:not(#settings)') && !x.closest('.settings-group-empty')).map((x) => x.textContent));
    let r = await tabs();
    check('a tab per group shown, the first one marked', r.join('|') === [shown[0] + '*', ...shown.slice(1)].join('|'), [r, shown]);
    // a group whose blocks all go hidden loses its tab, and its heading
    const hide = (on) => p.evaluate((on) => { for (const b of document.querySelectorAll('#settings-group-voice > :not(h2)')) b.hidden = on; }, on);
    await hide(true);
    await h.wait(100);
    r = await tabs();
    check('a group with nothing shown loses its tab', !r.includes('Voice') && r.length === shown.length - 1 && !(await p.isVisible('#settings-group-voice')), r);
    await hide(false);
    await h.wait(100);
    r = await tabs();
    check('… and gets it back when it shows again', r.includes('Voice') && r.length === shown.length, r);
    const box = await p.locator('#settings-tabs').boundingBox();
    // between them only the search of the settings once the magnifier opens it (settings-search.test.mjs)
    let head = await p.locator('#settings > .settings-bar').boundingBox();
    check('the tabs sit right below the head', box && head && Math.abs(box.y - (head.y + head.height)) <= 2, { box, head });
    await p.click('#settings-find');
    await h.wait(100);
    const below = await p.locator('#settings-tabs').boundingBox();
    head = await p.locator('#settings > .settings-search').boundingBox();
    check('… and below its search when open', below && head && Math.abs(below.y - (head.y + head.height)) <= 2, { below, head });
    await p.click('#settings-search-close');

    await p.locator('#settings-tabs .conv-tab', { hasText: 'App' }).click();
    await h.wait(200);
    const at = await p.evaluate(() => {
        const heading = [...document.querySelectorAll('#settings .dialog h2')].find((x) => x.textContent === 'App');
        return heading.getBoundingClientRect().top - document.querySelector('#settings .dialog').getBoundingClientRect().top;
    });
    r = await tabs();
    check('a tap scrolls to the block and marks its tab', at >= 0 && at < 40 && r.includes('App*'), [at, r]);

    // scrolling by hand: the block at the top counts
    await p.locator('#settings .dialog').hover();
    await p.mouse.wheel(0, -100000);
    await h.wait(300);
    r = await tabs();
    check('scrolled back up: the first tab is marked again', r[0].endsWith('*') && r.filter((x) => x.endsWith('*')).length === 1, r);

    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
