// With a mouse the scrollbars show only while the pointer is over what scrolls; the screenshots of a headless browser
// hide scrollbars, so the colour they are drawn in is what is checked.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ context: { isMobile: false, hasTouch: false }, bots: Array.from({ length: 30 }, (_, i) => bot('b' + i, 'Bot ' + i)) });
    const p = h.page;
    await p.setViewportSize({ width: 1200, height: 600 });
    await h.wait(300);
    const thumb = () => p.$eval('#chat-list', (x) => getComputedStyle(x).scrollbarColor.split(' rgba')[0]);
    await p.mouse.move(900, 300);
    const away = await thumb();
    await p.hover('#chat-list li[data-chat="b3"]');
    await h.wait(100);
    const over = await thumb();
    check('the list\'s scrollbar is invisible without the pointer', away === 'rgba(0, 0, 0, 0)', away);
    check('… and shows with the pointer over the list', over !== 'rgba(0, 0, 0, 0)', over);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
