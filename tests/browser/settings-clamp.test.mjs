// Long lists in Setup show their first three rows and "Show N more" (wish of the user, 2026-12-11); four stay whole,
// the button opens and closes, a redraw keeps it open, reopening Setup folds again, the search opens a folded row.
export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    const hosts = (n) => Object.fromEntries(['desk', 'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'].slice(0, n).map((m, i) => [m, { active: i === 0 }]));
    await h.push({ type: 'machine_status', configured: true, hosts: hosts(4) });
    await p.click('[data-tab=settings]');
    await h.wait(150);
    const state = () => p.evaluate(() => {
        const list = document.querySelector('#settings-machines');
        const rows = [...list.children];
        const more = list.nextElementSibling?.matches('.list-more') ? list.nextElementSibling : null;
        return { shown: rows.filter((r) => getComputedStyle(r).display !== 'none').length, all: rows.length, more: more ? more.textContent : null };
    });
    let s = await state();
    check('four machines: all shown, no button', s.shown === 4 && s.more === null, s);

    await h.push({ type: 'machine_status', configured: true, hosts: hosts(7) });
    await h.wait(150);
    s = await state();
    check('seven machines: three shown, "Show 4 more"', s.all === 7 && s.shown === 3 && s.more === 'Show 4 more', s);
    await p.click('#settings-machines + .list-more');
    await h.wait(100);
    s = await state();
    check('… a tap shows all, the button now "Show less"', s.shown === 7 && s.more === 'Show less', s);
    await h.push({ type: 'machine_status', configured: true, hosts: hosts(7) });
    await h.wait(150);
    s = await state();
    check('… a redraw keeps it open', s.shown === 7, s);
    await p.click('#settings-machines + .list-more');
    await h.wait(100);
    check('… "Show less" folds again', (await state()).shown === 3);

    // the search finds a field in a folded row (each machine's "Autologin") and opens its list
    await p.click('#settings-find');
    await p.fill('#settings-search', 'autologin');
    await h.wait(200);
    const hits = await p.$$('#settings-search-hits li');
    check('the search lists the folded rows too', hits.length === 7, hits.length);
    if (hits.length) {
        await hits[hits.length - 1].click();
        await h.wait(200);
        check('… a folded hit opens its list', (await state()).shown === 7);
    }

    // closing and reopening Setup folds again
    await p.keyboard.press('Escape');
    await p.click('[data-tab=tasks]');
    await h.wait(150);
    await p.click('[data-tab=settings]');
    await h.wait(150);
    check('reopened: folded again', (await state()).shown === 3, await state());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
