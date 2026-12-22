// An HTML page a bot sent (send_file, in place of Claude's artifacts) shows as a page in the view over the chat (wish of
// the user, 2026-12-21): in html-frame.html, sandboxed without allow-same-origin, its inline script runs there. Also a
// page outside the bots' folders; a file link in an answer shows its page the same way. A page of a bot's folder can go
// on into the bot's browser (browser_open_file, then the browser view).
import { bot } from './harness.mjs';

const PAGE = '<!doctype html><title>Report</title><style>body{background:rgb(1,2,3)}</style><h1 id="x">static</h1><script>document.getElementById("x").textContent = "ran"</script>';
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk'],
        bots: [bot('site', 'Site', { machine: 'desk', folder: 'C:/www/site' })],
        history: { site: [{
            id: 'a1', role: 'assistant', botId: 'site', text: 'Done, see `pages/about.html`', ts: '2026-12-21T08:00:00Z',
            attachments: [
                { name: 'index.html', type: 'text/html', path: 'C:/www/site/index.html', size: PAGE.length, machine: 'desk' },
                { name: 'other.html', type: 'text/html', path: 'C:/elsewhere/other.html', size: PAGE.length, machine: 'desk' },
            ],
        }] },
        async onSend(f, push) {
            if (f.type === 'file_get') await push({ type: 'file', machine: 'desk', path: f.path, name: f.path.split('/').pop(), mime: 'text/html', data: b64(PAGE) });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    await h.openChat('Site');
    await h.wait(200);

    const view = async () => p.evaluate(() => {
        const f = /** @type {HTMLIFrameElement} */ (document.getElementById('doc-frame'));
        return {
            open: !document.getElementById('doc-view').hidden, title: document.getElementById('doc-title').textContent,
            frame: !f.hidden && f.src.endsWith('html-frame.html'), sandbox: f.getAttribute('sandbox') || '',
            wide: document.getElementById('doc-view').classList.contains('wide'), width: document.querySelector('.dialog.doc-view').getBoundingClientRect().width,
            browser: !document.getElementById('doc-browser').hidden, files: !document.getElementById('doc-files').hidden,
        };
    });
    const ran = async () => {
        const f = p.frames().find((x) => x.url().endsWith('html-frame.html'));
        return f ? f.evaluate(() => document.getElementById('x')?.textContent + ' ' + getComputedStyle(document.body).backgroundColor).catch((e) => e.message) : 'no frame';
    };

    // outside every bot's folder (before: downloaded): shown as a page as well
    await p.locator('.attachment', { hasText: 'other.html' }).click();
    await h.wait(600);
    const v1 = await view();
    check('an HTML attachment opens as a page in the view, wide', v1.open && v1.title === 'other.html' && v1.frame && v1.wide && v1.width > 1000, v1);
    check('… sandboxed, without allow-same-origin', v1.sandbox.includes('allow-scripts') && !v1.sandbox.includes('allow-same-origin'), v1.sandbox);
    check('… the page and its inline script and style run in the frame', (await ran()) === 'ran rgb(1, 2, 3)', await ran());
    check('… outside the bots\' folders: no way to the bot\'s browser or the files', !v1.browser && !v1.files, v1);
    await p.keyboard.press('Escape');
    await h.wait(200);

    // in the bot's folder: also into the bot's browser
    await p.locator('.attachment', { hasText: 'index.html' }).click();
    await h.wait(600);
    const v2 = await view();
    check('a page of the bot\'s folder offers the bot\'s browser and the files', v2.open && v2.title === 'index.html' && v2.browser && v2.files, v2);
    await p.click('#doc-browser');
    await h.wait(200);
    const ask = h.sent.find((f) => f.type === 'browser_open_file');
    check('"Open in the bot\'s browser" asks its machine for a tab and closes the view', ask && ask.botId === 'site' && ask.path === 'index.html' && ask.machine === 'desk' && !(await view()).open, ask);
    await h.push({ type: 'browser_file_opened', machine: 'desk', botId: 'site', path: 'index.html' });
    await h.wait(300);
    check('once the tab is open, the browser view opens', h.sent.some((f) => f.type === 'browser_view_open' && f.botId === 'site'));
    await h.push({ type: 'error', machine: 'desk', request: 'browser_open_file', message: 'Browser is off' });
    await h.wait(200);
    check('a refusal shows as a note', (await p.textContent('body')).includes('Browser is off'));
    await p.keyboard.press('Escape');
    await h.wait(200);

    // a file link in the answer: the page from the bot's folder, in the view
    await p.locator('a.file-link', { hasText: 'about.html' }).click({ timeout: 3000 });
    await h.wait(600);
    const v3 = await view();
    check('a file link to an HTML page shows it in the view', v3.open && v3.title === 'about.html' && v3.frame && h.sent.some((f) => f.type === 'file_get' && f.path === 'C:/www/site/pages/about.html' && f.machine === 'desk'), v3);

    // on the phone: the view is a page with "Back"
    await p.setViewportSize({ width: 390, height: 800 });
    await h.wait(300);
    const phone = await p.evaluate(() => {
        const r = document.querySelector('.dialog.doc-view').getBoundingClientRect();
        const back = document.querySelector('#doc-view .page-back');
        return { w: r.width, h: r.height, back: Boolean(back) && getComputedStyle(back).display !== 'none' };
    });
    check('on the phone the page fills the screen, with "Back"', phone.w >= 360 && phone.h >= 700 && phone.back, phone);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
