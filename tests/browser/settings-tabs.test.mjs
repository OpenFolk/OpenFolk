// The settings show a tab per block below their head, like a bot's conversations: a tap scrolls to the block, the
// block in view is marked, a block hidden on this device has no tab.
export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    await p.click('[data-tab=settings]');
    await h.wait(200);
    const tabs = () => p.evaluate(() => [...document.querySelectorAll('#settings-tabs .conv-tab')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')));
    const shown = await p.evaluate(() => [...document.querySelectorAll('#settings .dialog h3')].filter((x) => !x.parentElement.closest('[hidden]:not(#settings)')).map((x) => x.textContent));
    let r = await tabs();
    check('a tab per block shown, the first one marked', r.join('|') === [shown[0] + '*', ...shown.slice(1)].join('|'), [r, shown]);
    await p.evaluate(() => { document.getElementById('settings-hosting').hidden = true; });
    await h.wait(100);
    r = await tabs();
    check('a block that goes hidden loses its tab', !r.includes('Hosting') && r.length === shown.length - 1, r);
    await p.evaluate(() => { document.getElementById('settings-hosting').hidden = false; });
    await h.wait(100);
    r = await tabs();
    check('… and gets it back when it shows again', r.includes('Hosting') && r.length === shown.length, r);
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

    await p.locator('#settings-tabs .conv-tab', { hasText: 'Notifications' }).click();
    await h.wait(200);
    const at = await p.evaluate(() => {
        const heading = [...document.querySelectorAll('#settings .dialog h3')].find((x) => x.textContent === 'Notifications');
        return heading.getBoundingClientRect().top - document.querySelector('#settings .dialog').getBoundingClientRect().top;
    });
    r = await tabs();
    check('a tap scrolls to the block and marks its tab', at >= 0 && at < 40 && r.includes('Notifications*'), [at, r]);

    // scrolling by hand: the block at the top counts
    await p.locator('#settings .dialog').hover();
    await p.mouse.wheel(0, -100000);
    await h.wait(300);
    r = await tabs();
    check('scrolled back up: the first tab is marked again', r[0].endsWith('*') && r.filter((x) => x.endsWith('*')).length === 1, r);

    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
