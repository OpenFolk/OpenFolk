// A Markdown attachment opens to read in the app, formatted like a bot's answer, instead of being downloaded;
// copy and download stand above it as on the file page, Escape closes the view. Other files are downloaded as before.
// A PDF opens in the same view, in the browser's viewer; "Open in files" opens a file of the bot's folder on its file page.
import { bot } from './harness.mjs';

const PLAN = '# Plan\n\n- first step\n- second step\n\n```\nnpm test\n```\n';
const reads = [];
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader', { folder: 'C:/w' })],
        history: { pdf: [{
            id: 'a1', role: 'assistant', botId: 'pdf', text: 'Here is the plan', ts: '2026-11-25T08:00:00Z',
            attachments: [
                { name: 'plan.md', type: 'text/markdown', path: 'C:/w/plan.md', size: PLAN.length },
                { name: 'data.csv', type: 'text/csv', path: 'C:/w/data.csv', size: 10 },
                { name: 'report.pdf', type: 'application/pdf', path: 'C:/w/docs/report.pdf', size: 20 },
            ],
        }] },
        async onSend(f, push) {
            if (f.type === 'file_get') {
                if (f.path.endsWith('.pdf')) { await push({ type: 'file', path: f.path, name: 'report.pdf', mime: 'application/pdf', data: b64('%PDF-1.4\n%%EOF\n') }); return; }
                const md = f.path.endsWith('.md');
                await push({ type: 'file', path: f.path, name: md ? 'plan.md' : 'data.csv', mime: md ? 'text/markdown' : 'text/csv', data: b64(md ? PLAN : 'a,b\n1,2\n') });
            }
            if (f.type === 'file_read') reads.push(f.path);
        },
    });
    const p = h.page;
    await p.evaluate(() => { window.__downloads = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__downloads.push(this.download); else click.call(this); }; });
    await h.openChat('PDF-Reader');
    await h.wait(200);
    await p.locator('.attachment', { hasText: 'plan.md' }).click();
    await h.wait(400);
    const view = await p.evaluate(() => ({
        open: !document.getElementById('doc-view').hidden, title: document.getElementById('doc-title').textContent,
        heading: document.querySelector('#doc-content h1')?.textContent, items: document.querySelectorAll('#doc-content li').length,
        code: Boolean(document.querySelector('#doc-content pre')), downloads: window.__downloads.length,
    }));
    check('a Markdown attachment opens formatted in the app, nothing downloaded', view.open && view.title === 'plan.md' && view.heading === 'Plan' && view.items === 2 && view.code && view.downloads === 0, view);
    // the buttons of the file page above it (2026-12-16): copy the text, download
    await p.evaluate(() => { window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { window.__copied = x; } } }); });
    await p.click('#doc-copy');
    await h.wait(200);
    check('copy puts the text on the clipboard', (await p.evaluate(() => window.__copied)) === PLAN);
    await p.click('#doc-save');
    await h.wait(300);
    check('the download button hands over the file', (await p.evaluate(() => window.__downloads)).includes('plan.md'));
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('Escape closes the view', await p.evaluate(() => document.getElementById('doc-view').hidden));
    await p.locator('.attachment', { hasText: 'data.csv' }).click();
    await h.wait(300);
    check('another file is downloaded as before', (await p.evaluate(() => window.__downloads)).includes('data.csv') && await p.evaluate(() => document.getElementById('doc-view').hidden));
    // a PDF: the same view, the viewer in a frame of its own object URL, no copy of a text
    await p.locator('.attachment', { hasText: 'report.pdf' }).click();
    await h.wait(400);
    const pdf = await p.evaluate(() => ({
        open: !document.getElementById('doc-view').hidden, title: document.getElementById('doc-title').textContent,
        frame: !document.getElementById('doc-frame').hidden && document.getElementById('doc-frame').src.startsWith('blob:'),
        text: !document.querySelector('.doc-view .doc-body').hidden, copy: !document.getElementById('doc-copy').hidden,
        files: !document.getElementById('doc-files').hidden,
    }));
    check('a PDF opens in the view, in a frame, without copy', pdf.open && pdf.title === 'report.pdf' && pdf.frame && !pdf.text && !pdf.copy, pdf);
    check('"Open in files" stands above a file of the bot\'s folder', pdf.files, pdf);
    await p.click('#doc-files');
    await h.wait(500);
    check('"Open in files" closes the view and opens the file on its page', await p.evaluate(() => document.getElementById('doc-view').hidden) && reads.includes('docs/report.pdf'), reads);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
