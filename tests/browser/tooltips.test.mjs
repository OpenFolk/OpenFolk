// With a mouse an element's title shows as the app's own tooltip, not the browser's: the title is away while the
// pointer rests on it (or the browser would show its own too) and back when it leaves. Touch screens keep the title;
// their explaining hints fold into the "i" too, which shows its text on a tap.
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

    // an explaining hint folds into the "i" after the heading above it; its text is that one's tooltip (wish 2026-12-09)
    const keys = await p.evaluate(() => {
        const hint = document.querySelector('#settings-keys > .info-card > .hint.explain');
        const head = document.querySelector('#settings-keys > h3');
        return { folded: hint.classList.contains('folded') && getComputedStyle(hint).display === 'none', anchor: head.classList.contains('tip-anchor') };
    });
    check('a hint of the page: folded, its heading carries the "i"', keys.folded && keys.anchor, keys);
    await p.evaluate(() => {
        const box = document.createElement('div');
        box.id = 'tip-test';
        box.style.cssText = 'position:fixed;top:300px;left:300px;background:var(--bg);padding:10px;z-index:50';
        box.innerHTML = '<h4>Head</h4><p class="hint explain">What it does</p><p class="hint">Stays as text</p><button type="button" class="round" aria-label="Close it"><svg viewBox="0 0 24 24"><path d="M6 6l12 12"/></svg></button>';
        document.body.appendChild(box);
    });
    await h.wait(50);
    const drawn = await p.evaluate(() => ({
        folded: getComputedStyle(document.querySelector('#tip-test .explain')).display === 'none',
        plain: getComputedStyle(document.querySelector('#tip-test .hint:not(.explain)')).display !== 'none',
    }));
    check('a hint drawn later folds too; a hint that is no explanation stays as text', drawn.folded && drawn.plain, drawn);
    await p.mouse.move(0, 0);
    await p.hover('#tip-test h4');
    await h.wait(700);
    check("the heading's tooltip is the hint's text", await p.evaluate(() => { const t = document.querySelector('.tooltip'); return !t.hidden && t.textContent; }) === 'What it does');
    await p.evaluate(() => { document.querySelector('#tip-test .explain').textContent = 'Was es tut'; });
    await p.mouse.move(0, 0);
    await p.hover('#tip-test h4');
    await h.wait(700);
    check("it follows the hint's text (a language switch)", await p.textContent('.tooltip') === 'Was es tut');
    // a heading with a tip of its own and a hint below it (the block texts of Setup since 2026-12-12): both, tip first
    await p.evaluate(() => { document.querySelector('#tip-test h4').dataset.tip = 'The block'; });
    await p.mouse.move(0, 0);
    await p.hover('#tip-test h4');
    await h.wait(700);
    check('tip and folded hint together', await p.textContent('.tooltip') === 'The block\n\nWas es tut');
    await p.evaluate(() => { delete document.querySelector('#tip-test h4').dataset.tip; });
    await p.mouse.move(0, 0);
    await p.hover('#tip-test button');
    await h.wait(700);
    check('an icon button without a title: its label as the tooltip', await p.evaluate(() => { const t = document.querySelector('.tooltip'); return !t.hidden && t.textContent; }) === 'Close it');
    // a heading with a tooltip of its own (data-tip, wish of the user, 2026-12-10): the "i" and its text, no hint needed
    await p.evaluate(() => {
        const h = document.createElement('h4');
        h.dataset.tip = 'Own explanation';
        h.textContent = 'Tipped';
        document.querySelector('#tip-test').appendChild(h);
    });
    await p.mouse.move(0, 0);
    await p.hover('#tip-test h4[data-tip]');
    await h.wait(700);
    const own = await p.evaluate(() => ({ tip: document.querySelector('.tooltip').hidden ? '' : document.querySelector('.tooltip').textContent,
        icon: getComputedStyle(document.querySelector('#tip-test h4[data-tip]'), '::after').width }));
    check('a heading with data-tip: the "i", its text as the tooltip', own.tip === 'Own explanation' && own.icon === '13px', own);
    check('the static ones are translated: Setup › Machines has its tooltip', (await p.getAttribute('[data-i18n="settings.machines"]', 'data-tip') || '').includes('machine of your account'));
    await p.screenshot({ path: 'local/tmp/tooltip-hint.png', clip: { x: 250, y: 250, width: 400, height: 200 } });

    // checked 2026-12-16: an empty title inside (a status ring without a state) leaves the word to the element around it,
    // and an SVG shape's <title> (the lines of the team map) shows in the app's design, the browser's own aside meanwhile
    const probe = async (sel) => {
        await p.mouse.move(0, 0);
        await h.wait(400);
        await p.hover(sel, { force: true });
        await h.wait(700);
        return p.evaluate(() => (document.querySelector('.tooltip').hidden ? '' : document.querySelector('.tooltip').textContent));
    };
    await p.evaluate(() => {
        const b = document.createElement('button');
        b.id = 'tip-outer';
        b.title = 'Outer word';
        b.style.cssText = 'position:fixed;left:300px;top:300px;width:60px;height:60px;z-index:99';
        const ring = document.createElement('span');
        ring.title = '';
        ring.style.cssText = 'display:block;width:60px;height:60px';
        b.append(ring);
        document.body.append(b);
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.id = 'tip-svg';
        svg.setAttribute('style', 'position:fixed;left:450px;top:300px;width:60px;height:60px;z-index:99');
        svg.innerHTML = '<rect width="60" height="60" fill="red"><title>Line word</title></rect>';
        document.body.append(svg);
    });
    check('an empty title inside: the tooltip of the element around it', await probe('#tip-outer span') === 'Outer word');
    check('an SVG shape: its <title> as the app\'s tooltip', await probe('#tip-svg rect') === 'Line word');
    check('… the <title> aside while shown, so the browser shows none', await p.evaluate(() => document.querySelectorAll('#tip-svg title').length) === 0);
    await p.mouse.move(0, 0);
    await h.wait(200);
    check('… and back when the pointer leaves', await p.evaluate(() => document.querySelectorAll('#tip-svg title').length) === 1);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    const m = await start({ bots: [bot('skool', 'Skool Sven')] });
    // touch screens (wish of the user, 2026-12-12): the hints fold into the "i" as well, a tap on it shows the text
    const mp = m.page;
    check('touch: the hints fold into the "i"', await mp.evaluate(() => document.documentElement.classList.contains('touch-tips') && Boolean(document.querySelector('.folded'))));
    check('touch: the "i" after a heading with data-tip', await mp.evaluate(() => getComputedStyle(document.querySelector('[data-i18n="settings.machines"]'), '::after').width === '16px'));
    await mp.evaluate(() => {
        const box = document.createElement('div');
        box.id = 'tip-touch';
        box.style.cssText = 'position:fixed;top:120px;left:20px;z-index:99999;background:#fff;padding:10px';
        box.innerHTML = '<label class="check"><input type="checkbox" id="tip-touch-box"> <span data-tip="Touch explanation">Option</span></label>';
        document.body.appendChild(box);
    });
    const spot = await mp.evaluate(() => {
        const s = document.querySelector('#tip-touch span');
        const r = document.createRange();
        r.selectNodeContents(s);
        const last = [...r.getClientRects()].pop();
        return { icon: { x: last.right + 12, y: last.top + last.height / 2 }, text: { x: last.left + 4, y: last.top + last.height / 2 } };
    });
    await mp.touchscreen.tap(spot.icon.x, spot.icon.y);
    await m.wait(200);
    const tapped = await mp.evaluate(() => ({ tip: document.querySelector('.tooltip:not([hidden])')?.textContent || '', ticked: document.querySelector('#tip-touch-box').checked }));
    check('touch: a tap on the "i" shows its text and does not tick the box', tapped.tip === 'Touch explanation' && !tapped.ticked, tapped);
    await mp.touchscreen.tap(spot.text.x, spot.text.y);
    await m.wait(200);
    const after = await mp.evaluate(() => ({ hidden: document.querySelector('.tooltip').hidden, ticked: document.querySelector('#tip-touch-box').checked }));
    check('touch: the next tap hides it; a tap on the text ticks as before', after.hidden && after.ticked, after);
    await mp.evaluate(() => document.getElementById('tip-touch').remove());
    await m.openChat('Skool');
    await m.wait(300);
    await mp.tap('.pane:not([hidden]) [data-el=chat-menu]');
    await m.wait(300);
    check('touch: a title shows no tooltip', !(await mp.$('.tooltip:not([hidden])')));
    check('touch: no errors', m.errors.length === 0, m.errors);
    await m.close();
}
