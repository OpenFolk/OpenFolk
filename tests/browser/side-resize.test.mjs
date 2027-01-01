// The desktop apps: the left edge of the docked column next to the chat is dragged like the sidebar's right edge; the
// width stays across a reload, a double click restores 400 px. The web app with a mouse the same, a touch screen not.
// Unpinned, the panel over the chat is dragged at the same edge and keeps a width of its own.
import { bot } from './harness.mjs';

/** Runs in the page before the app: the user agent of the Electron shell. */
function electronAgent() {
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) OpenFolk/0.9.0 Chrome/140.0.0.0 Electron/44.7.0 Safari/537.36' });
}

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader')], before: electronAgent, context: { isMobile: false, hasTouch: false } });
    const p = h.page;
    await p.setViewportSize({ width: 1600, height: 800 });
    await h.wait(200);
    await h.openChat('PDF');
    await p.$eval('.pane:not([hidden]) [data-el=chat-files]', (b) => b.click());
    await h.wait(200);
    await p.click('#files .side-pin');
    await h.wait(300);
    // the column's own width (its 1 px border aside), within a few pixels of where the pointer let go
    const width = async () => Math.round((await p.locator('#files').boundingBox()).width);
    const near = (w, want) => Math.abs(w - want) <= 4;
    check('docked: 400 px, the handle on its left edge', near(await width(), 400) && await p.isVisible('#side-resize'), await width());
    const box = await p.locator('#side-resize').boundingBox();
    await p.mouse.move(box.x + 4, box.y + 200);
    await p.mouse.down();
    await p.mouse.move(box.x - 150, box.y + 200, { steps: 5 });
    await p.mouse.up();
    await h.wait(200);
    check('dragged to the left: the column is wider', near(await width(), 550), await width());
    await p.reload();
    await h.wait(900);
    check('after a reload the width stays', near(await width(), 550), await width());
    await p.dblclick('#side-resize');
    await h.wait(200);
    check('a double click restores 400 px', near(await width(), 400), await width());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    const web = await start({ bots: [bot('pdf', 'PDF-Reader')], context: { isMobile: false, hasTouch: false } });
    await web.page.setViewportSize({ width: 1600, height: 800 });
    await web.openChat('PDF');
    await web.page.$eval('.pane:not([hidden]) [data-el=chat-files]', (b) => b.click());
    await web.wait(200);
    // ---- unpinned: over the chat, a width of its own
    const w = web.page;
    const panel = async (id) => Math.round((await w.locator(id).boundingBox()).width);
    const near2 = (a, want) => Math.abs(a - want) <= 4;
    const drag = async (by) => {
        const b = await w.locator('#side-resize').boundingBox();
        await w.mouse.move(b.x + 4, 300);
        await w.mouse.down();
        await w.mouse.move(b.x + 4 - by, 300, { steps: 5 });
        await w.mouse.up();
        await web.wait(200);
    };
    await web.wait(400);
    check('unpinned: 440 px with the handle', near2(await panel('#files-panel'), 440) && await w.isVisible('#side-resize'), await panel('#files-panel'));
    await drag(300);
    check('unpinned, dragged: wider and still open', near2(await panel('#files-panel'), 740), await panel('#files-panel'));
    await w.click('#side-tabs [data-side=setup]');
    await web.wait(300);
    await drag(-100);
    const pad = await w.evaluate(() => innerWidth - parseFloat(getComputedStyle(document.getElementById('settings')).paddingLeft));
    check('Setup in the panel: the same width, dragged too', near2(pad, 640), pad);
    await w.click('#side-tabs [data-side=files]');
    await web.wait(300);
    await w.setViewportSize({ width: 800, height: 800 });
    await web.wait(300);
    await drag(400);
    check('a narrow window keeps a strip of the backdrop', near2(await panel('#files-panel'), 720), await panel('#files-panel'));
    await w.mouse.click(30, 400);
    await web.wait(200);
    check('a click beside it closes it, the handle goes', await w.isHidden('#files') && await w.isHidden('#side-resize'));
    await w.setViewportSize({ width: 1600, height: 800 });
    await w.reload();
    await web.wait(900);
    await w.$eval('.pane:not([hidden]) [data-el=chat-files]', (b) => b.click());
    await web.wait(400);
    check('unpinned: the width stays after a reload', near2(await panel('#files-panel'), 720), await panel('#files-panel'));
    await w.setViewportSize({ width: 390, height: 800 });
    await web.wait(200);
    check('phone width: the whole page, no handle', near2(await panel('#files-panel'), 390) && await w.isHidden('#side-resize'), await panel('#files-panel'));
    await w.setViewportSize({ width: 1600, height: 800 });
    await web.wait(200);
    await w.dblclick('#side-resize');
    await web.wait(200);
    check('unpinned: a double click restores 440 px', near2(await panel('#files-panel'), 440), await panel('#files-panel'));
    await drag(200);
    await web.page.click('#files .side-pin');
    await web.wait(200);
    check('pinned it has its own 400 px', near2(await panel('#files'), 400), await panel('#files'));
    check('no errors in the browser', web.errors.length === 0, web.errors);
    await web.wait(200);
    check('browser with a mouse: the handle too', await web.page.isVisible('#side-resize'));
    await web.close();
}
