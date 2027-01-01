// Layout width on a wide screen: the browser and the desktop apps (Electron) fill the whole window, the pages too
// (wish of the user, 2026-11-29: nothing ends at a fixed number of pixels on a wide iPad).

/** Runs in the page before the app: the user agent of the Electron shell. */
function electronAgent() {
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) OpenFolk/0.1.0 Chrome/140.0.0.0 Electron/44.7.0 Safari/537.36' });
}

const appWidth = (page) => page.evaluate(() => Math.round(document.querySelector('.app').getBoundingClientRect().width));

export default async function ({ start, check }) {
    const web = await start();
    await web.page.setViewportSize({ width: 1900, height: 900 });
    check('browser: marked as web', await web.page.evaluate(() => document.documentElement.dataset.platform) === 'web');
    check('browser: layout fills the window', await appWidth(web.page) === 1900, await appWidth(web.page));
    const off = await web.page.evaluate(() => {
        const mid = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.left + r.width / 2; };
        return Math.round(Math.abs(mid('#chat-empty p') - mid('#chat')));
    });
    check('browser: without an open chat the hint stands in the middle of the space beside the list', off <= 1, off);
    await web.page.click('.tab-bar [data-tab="settings"]');
    await web.wait(300);
    const block = await web.page.evaluate(() => Math.round(document.querySelector('#settings > .dialog > :not([hidden])').getBoundingClientRect().width));
    check('browser: the blocks of the settings take the width of the page', block > 1000, block);
    await web.close();

    const desk = await start({ before: electronAgent });
    await desk.page.setViewportSize({ width: 1900, height: 900 });
    check('desktop: marked as desktop', await desk.page.evaluate(() => document.documentElement.dataset.platform) === 'desktop');
    check('desktop: layout fills the window', await appWidth(desk.page) === 1900, await appWidth(desk.page));
    await desk.close();
}
