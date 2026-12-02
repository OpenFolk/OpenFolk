// With a mouse an element's title shows as the app's own tooltip, not the browser's: the title is away while the
// pointer rests on it (or the browser would show its own too) and back when it leaves. Touch screens keep the title.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ context: { isMobile: false, hasTouch: false }, bots: [bot('skool', 'Skool Sven')] });
    const p = h.page;
    await p.setViewportSize({ width: 1200, height: 700 });
    await h.openChat('Skool');
    await h.wait(300);
    const k = '.pane:not([hidden]) [data-el=chat-find]';
    const title = await p.getAttribute(k, 'title');
    await p.hover(k);
    await h.wait(700);
    const shown = await p.evaluate((sel) => {
        const t = document.querySelector('.tooltip');
        const b = document.querySelector(sel).getBoundingClientRect();
        const r = t && !t.hidden ? t.getBoundingClientRect() : null;
        return { text: t?.textContent, visible: Boolean(r), below: r ? r.top >= b.bottom : false, inside: r ? r.left >= 0 && r.right <= innerWidth : false, title: document.querySelector(sel).getAttribute('title') };
    }, k);
    check('the tooltip with the title, below the button, inside the window', Boolean(title) && shown.text === title && shown.visible && shown.below && shown.inside, shown);
    check('meanwhile the browser has no title to show', shown.title === null);
    await p.screenshot({ path: 'local/tmp/tooltip.png', clip: { x: 700, y: 0, width: 500, height: 140 } });
    await p.mouse.move(600, 400);
    await h.wait(100);
    check('the pointer leaves: the tooltip goes, the title is back', await p.evaluate((sel) => document.querySelector('.tooltip').hidden && document.querySelector(sel).getAttribute('title'), k) === title);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    const m = await start({ bots: [bot('skool', 'Skool Sven')] });
    await m.openChat('Skool');
    await m.wait(300);
    await m.page.tap('.pane:not([hidden]) [data-el=chat-menu]');
    await m.wait(300);
    check('touch: no tooltip', !(await m.page.$('.tooltip')));
    await m.close();
}
