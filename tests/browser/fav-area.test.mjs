// The favorites at the top of the list show a bot's field of work below its name, not its role, shortened, the whole of
// it in the tooltip (wishes of the user, 2026-12-10); a bot without a field of work shows its name alone.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        context: { isMobile: false, hasTouch: false },
        bots: [
            bot('anna', 'Anna', { area: 'Development, tests and reviews in one project', role: 'Developer', favorite: true }),
            bot('cloud', 'Cloud Carlo', { area: '', role: 'Infrastructure', favorite: true }),
            bot('vera', 'Vera', { area: 'Sales', favorite: true }),
        ],
    });
    const p = h.page;
    await h.wait(300);
    const tiles = await p.$$eval('.fav-tile', (n) => n.map((x) => ({ id: x.dataset.chat, name: x.querySelector('.fav-name')?.textContent, area: x.querySelector('.fav-area')?.textContent ?? null, title: x.title })));
    check('the favorites shown', tiles.length === 3, tiles);
    const anna = tiles.find((x) => x.id === 'anna');
    check('the field of work below the name, the whole of it in the tooltip', anna?.area === 'Development, tests and reviews in one project' && anna.title === 'Anna · Development, tests and reviews in one project', anna);
    check('without a field of work: the name alone, not the role', tiles.find((x) => x.id === 'cloud')?.area === null && tiles.find((x) => x.id === 'cloud')?.title === 'Cloud Carlo', tiles);
    const cut = await p.$eval('.fav-tile[data-chat=anna] .fav-area', (r) => r.scrollWidth > r.clientWidth && getComputedStyle(r).textOverflow === 'ellipsis');
    check('a long field of work is shortened on one line', cut);
}
