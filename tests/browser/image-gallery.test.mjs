// Several pictures of one message (wish of the user, 2026-12-06): the large view pages through them with the arrows,
// the arrow keys and, on a touch screen, by swiping; "2 / 3" shows where one is. A single picture has none of that.
import { bot } from './harness.mjs';

// three pictures of different sizes, so the large view shows which one is open
const PNG = {
    'one.png': 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC',
    'two.png': 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGNoAAMGCAUAKg4GARWeQtcAAAAASUVORK5CYII=',
    'three.png': 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAADklEQVR4nGNogAEGLCwAyp4NgeMciQIAAAAASUVORK5CYII=',
};
const now = new Date().toISOString();
const pic = (name) => ({ name, type: 'image/png', size: 70, path: `C:/www/anna/${name}`, machine: 'desk' });

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna')],
        // a mouse device: the arrows only show where there is hover (a phone swipes)
        context: { viewport: { width: 1200, height: 860 }, isMobile: false, hasTouch: false },
        history: {
            anna: [
                { id: 'a1', role: 'assistant', botId: 'anna', text: 'Three screenshots', ts: now, attachments: [pic('one.png'), pic('two.png'), { name: 'notes.pdf', type: 'application/pdf', size: 900, path: 'C:/www/anna/notes.pdf', machine: 'desk' }, pic('three.png')] },
                { id: 'a2', role: 'assistant', botId: 'anna', text: 'Only one', ts: now, attachments: [pic('one.png')] },
            ],
        },
        onSend: async (f, push) => {
            if (f.type !== 'file_get') return;
            const name = f.path.split('/').pop();
            if (PNG[name]) await push({ type: 'file', machine: 'desk', path: f.path, name, mime: 'image/png', data: PNG[name] });
        },
    });
    const p = h.page;
    // the clipboard's pictures need a secure origin, which the test page is not; the app runs on https or in the desktop app
    await p.evaluate(() => { if (typeof ClipboardItem === 'undefined') window.ClipboardItem = function ClipboardItem(o) { this.types = Object.keys(o); this.getType = async (type) => o[type]; }; });
    await h.openChat('Anna');
    await h.wait(500);

    const view = () => p.evaluate(() => {
        const o = document.getElementById('image-view');
        const vis = (s) => { const e = o.querySelector(s); return !!e && !e.hidden; };
        return { open: !o.hidden, w: o.querySelector('img').naturalWidth, count: vis('.image-count') ? o.querySelector('.image-count').textContent : '', prev: vis('.image-nav.prev'), next: vis('.image-nav.next') };
    });
    await p.locator('.bubble[data-eid="a1"] .attachment.image').nth(1).click();
    await h.wait(200);
    check('the second picture opens with "2 / 3" and both arrows', JSON.stringify(await view()) === JSON.stringify({ open: true, w: 2, count: '2 / 3', prev: true, next: true }), await view());
    // the large view uses the window (#108): a square picture as high as the space below the bar of buttons
    const size = await p.evaluate(() => { const r = document.querySelector('#image-view img').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; });
    check('the picture fills the window height below the buttons, at its own proportions', size.h >= 860 - 80 && Math.abs(size.w - size.h) <= 1 && size.top >= 30, size);
    await p.click('#image-view .image-nav.next');
    await h.wait(200);
    check('the arrow pages on to the last, the PDF is left out; no arrow on beyond it', JSON.stringify(await view()) === JSON.stringify({ open: true, w: 3, count: '3 / 3', prev: true, next: false }), await view());
    await p.keyboard.press('ArrowLeft');
    await p.keyboard.press('ArrowLeft');
    await h.wait(200);
    check('the arrow keys page back to the first', JSON.stringify(await view()) === JSON.stringify({ open: true, w: 1, count: '1 / 3', prev: false, next: true }), await view());
    await p.keyboard.press('ArrowLeft');
    check('… and no further', (await view()).count === '1 / 3');

    // the row of buttons above the picture (wish of the user, 2026-12-16): its name, copy, download, close
    const bar = () => p.evaluate(() => {
        const b = document.querySelector('#image-view > .view-bar');
        return b && { name: b.querySelector('.view-name').textContent, acts: [...b.querySelectorAll('button[data-act]:not([hidden])')].map((x) => x.dataset.act) };
    });
    check('a row of buttons above the picture: its name, open in files (it lies in the bot\'s folder), copy, download, close', JSON.stringify(await bar()) === JSON.stringify({ name: 'one.png', acts: ['files', 'copy', 'download', 'close'] }), await bar());
    await p.evaluate(() => {
        window.__downloads = [];
        const click = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () { if (this.download) window.__downloads.push(this.download); else click.call(this); };
        // as the relay's Content Security Policy (connect-src 'self'): no fetch on blob: and data: URLs
        const fetchAny = window.fetch;
        window.fetch = (u, ...rest) => (/^(blob|data):/.test(String(u)) ? Promise.reject(new TypeError('Failed to fetch')) : fetchAny(u, ...rest));
        window.__copied = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async (items) => { for (const i of items) for (const type of i.types) { const b = await i.getType(type); if (b.size > 0) window.__copied.push(b.type || type); } } } });
    });
    await p.click('#image-view .view-bar [data-act="download"]');
    await h.wait(300);
    check('download hands over the picture, the view stays open', JSON.stringify(await p.evaluate(() => window.__downloads)) === '["one.png"]' && (await view()).open);
    await p.click('#image-view .view-bar [data-act="copy"]');
    await h.wait(300);
    check('copy puts the picture itself on the clipboard as PNG, without fetch', JSON.stringify(await p.evaluate(() => window.__copied)) === '["image/png"]', await p.evaluate(() => [window.__copied, document.querySelector('.toast')?.textContent]));
    await p.click('#image-view .view-bar .view-name');
    await h.wait(400);
    check('a click on the row does not close the view', (await view()).open);
    await p.click('#image-view .view-bar [data-act="close"]');
    await h.wait(100);
    check('its x closes the view', !(await view()).open);
    await p.locator('.bubble[data-eid="a1"] .attachment.image').first().click();
    await h.wait(200);

    // touch: one finger sideways pages, up and down does not; the end of a swipe does not close the view
    const swipe = (dx, dy = 0) => p.evaluate(([dx, dy]) => {
        const o = document.getElementById('image-view');
        const at = (type, x, y) => o.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 7, clientX: x, clientY: y, bubbles: true }));
        at('pointerdown', 200, 300);
        for (let i = 1; i <= 4; i++) at('pointermove', 200 + dx * i / 4, 300 + dy * i / 4);
        at('pointerup', 200 + dx, 300 + dy);
        o.dispatchEvent(new MouseEvent('click', { clientX: 200 + dx, clientY: 300 + dy, bubbles: true }));
    }, [dx, dy]);
    await swipe(-120);
    await h.wait(400);
    check('a swipe to the left shows the next picture, the view stays open', (await view()).count === '2 / 3' && (await view()).open && (await view()).w === 2, await view());
    await swipe(120);
    await h.wait(400);
    check('a swipe to the right the previous one', (await view()).count === '1 / 3' && (await view()).open, await view());
    await swipe(30, 160);
    await h.wait(400);
    check('a move up or down pages nothing', (await view()).count === '1 / 3' && (await view()).open, await view());
    await p.keyboard.press('Escape');

    await p.click('.bubble[data-eid="a2"] .attachment.image');
    await h.wait(200);
    check('a single picture: no arrows, no count', JSON.stringify(await view()) === JSON.stringify({ open: true, w: 1, count: '', prev: false, next: false }), await view());
    await p.keyboard.press('ArrowRight');
    check('… the arrow keys do nothing there', (await view()).open && (await view()).w === 1);
    check('no page errors', h.errors.length === 0, h.errors);
}
