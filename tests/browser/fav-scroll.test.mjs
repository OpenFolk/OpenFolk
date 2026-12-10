// The favorites row keeps where it was scrolled to when the list is drawn anew, instead of jumping back to the start
// (bug report of the user, 2026-12-10).
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const names = ['Anna', 'Bert', 'Carla', 'Dora', 'Emil', 'Frida', 'Gustav', 'Hanna', 'Ida', 'Jonas', 'Karl', 'Lena'];
    const h = await start({
        context: { isMobile: false, hasTouch: false },
        bots: names.map((n) => bot(n.toLowerCase(), n, { favorite: true })),
    });
    const p = h.page;
    await h.wait(300);
    const wide = await p.$eval('.fav-row', (r) => r.scrollWidth > r.clientWidth);
    check('the row is wider than the list', wide);
    await p.$eval('.fav-row', (r) => { r.dataset.old = '1'; r.scrollLeft = 120; r.dispatchEvent(new Event('scroll')); });
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'thinking', chatId: 'anna', activity: 'Bash: git status' });
    await h.wait(200);
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'idle' });
    await h.wait(200);
    check('the row was drawn anew', await p.$eval('.fav-row', (r) => !r.dataset.old));
    const left = await p.$eval('.fav-row', (r) => r.scrollLeft);
    check('after the list was drawn anew the row stays where it was', left === 120, left);
}
