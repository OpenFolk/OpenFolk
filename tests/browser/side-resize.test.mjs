// The desktop apps: the left edge of the docked column next to the chat is dragged like the sidebar's right edge; the
// width stays across a reload, a double click restores 400 px. The web app with a mouse the same, a touch screen not.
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
    await web.page.click('#files .side-pin');
    await web.wait(200);
    check('browser with a mouse: the handle too', await web.page.isVisible('#side-resize'));
    await web.close();
}
