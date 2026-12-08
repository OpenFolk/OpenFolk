// Contents of a message: read aloud (speech output as a stub), view an image large instead of downloading,
// @ choice in the input field.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bot } from './harness.mjs';

const ICONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'webapp', 'icons');
const preview = 'data:image/png;base64,' + fs.readFileSync(path.join(ICONS, 'icon-192.png')).toString('base64');
const original = fs.readFileSync(path.join(ICONS, 'icon-512.png')).toString('base64');
const text = 'I found the bug. The function `send()` throws on an empty list. **Fix:**\n\n```js\nif (!list.length) return;\n```\n\nDetails are at https://example.com/docs. Shall I deploy?';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader'), bot('cloud', 'Cloud Carlo'), bot('mail', 'Mail Marie')],
        history: {
            pdf: [
                { id: 'u1', role: 'user', from: 'me', text: 'Have a look', ts: '2026-10-08T05:00:00Z', readAt: '2026-10-08T05:00:01Z', attachments: [{ name: 'photo.png', type: 'image/png', size: 3500, path: 'C:/uploads/photo.png', thumb: preview, machine: 'desk' }] },
                { id: 'a1', role: 'assistant', botId: 'pdf', text, ts: '2026-10-08T05:00:30Z' },
            ],
        },
        before: () => {
            window.__spoken = [];
            window.SpeechSynthesisUtterance = function (t) { this.text = t; };
            // __stuck: like iOS after a recording, the output does not start (no onstart)
            window.__stuck = false;
            window.__resume = 0;
            Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
            Object.defineProperty(window, 'speechSynthesis', { value: {
                getVoices: () => [{ name: 'Anna', lang: 'de-DE', localService: true }, { name: 'Samantha', lang: 'en-US', localService: true }],
                speak: (u) => { window.__spoken.push(u); if (!window.__stuck && u.onstart) setTimeout(() => u.onstart(), 10); },
                cancel: () => undefined,
                resume: () => { window.__resume++; },
            } });
        },
        onSend: async (f, push) => {
            if (f.type === 'file_get') setTimeout(() => push({ type: 'file', path: f.path, name: 'photo.png', mime: 'image/png', data: original }), 300);
        },
    });
    const p = h.page;
    await h.openChat('PDF');

    check('read-aloud button on the answer, not on the own message', (await p.locator('.bubble.bot .speak').count()) === 1 && (await p.locator('.bubble.me .speak').count()) === 0);
    await p.click('.bubble.bot .speak');
    const g = await p.evaluate(() => window.__spoken.map((u) => ({ text: u.text, lang: u.lang, voice: u.voice && u.voice.name })));
    check('read without Markdown, code and link only announced', g.map((x) => x.text).join(' ') === 'I found the bug. The function send() throws on an empty list. Fix: (code block) Details are at link. Shall I deploy?', g);
    check('voice in the UI language', g[0] && g[0].lang === 'en-US' && g[0].voice === 'Samantha', g[0]);
    check('button shows "speaking"', await p.evaluate(() => document.querySelector('.speak').classList.contains('speaking')));
    await p.click('.bubble.bot .speak');
    check('second tap stops', !(await p.evaluate(() => document.querySelector('.speak').classList.contains('speaking'))));
    check('after cancelling the speech output is woken again', await p.evaluate(() => window.__resume >= 2));
    const bar = () => p.evaluate(() => ({ shown: !document.getElementById('speech-bar').hidden, who: document.getElementById('speech-bar-who').textContent, text: document.getElementById('speech-bar-text').textContent }));
    check('no bar once stopped', !(await bar()).shown);
    await p.click('.bubble.bot .speak');
    const shown = await bar();
    check('bar at the bottom names the bot and the text being read', shown.shown && shown.who === 'PDF-Reader' && shown.text.startsWith('I found the bug.'), shown);
    const time = () => p.evaluate(() => ({ paused: document.getElementById('speech-bar').classList.contains('paused'), elapsed: document.getElementById('speech-bar-elapsed').textContent, total: document.getElementById('speech-bar-total').textContent, max: Number(document.getElementById('speech-bar-seek').max) }));
    const playing = await time();
    check('timeline with the length of the text and its estimated time', !playing.paused && playing.max === 116 && playing.total === '0:08', playing);
    await p.evaluate(() => { window.__spoken = []; });
    await p.click('#speech-bar-play');
    check('pause: stays in the bar, nothing is read', (await time()).paused && (await bar()).shown && await p.evaluate(() => window.__spoken.length === 0));
    await p.click('#speech-bar-play');
    check('play goes on reading', !(await time()).paused && await p.evaluate(() => window.__spoken.length === 1));
    await p.click('#speech-bar-stop');
    check('stop in the bar ends the reading', !(await bar()).shown && !(await p.evaluate(() => document.querySelector('.speak').classList.contains('speaking'))));
    await p.click('.bubble.bot .speak');
    await p.click('.bubble.bot .speak');
    const silent = await p.evaluate(() => [...document.querySelectorAll('[data-el=messages] .event')].filter((x) => x.textContent.includes('silent mode')).length);
    check('iPhone: hint about the silent mode, only on the first reading', silent === 1, silent);

    // the output hangs: a second try after 1.5 s, afterwards a hint instead of silence
    const stuck = await p.evaluate(() => { window.__stuck = true; window.__spoken = []; return true; });
    await p.click('.bubble.bot .speak');
    await h.wait(1700);
    const tries = await p.evaluate(() => window.__spoken.length);
    check('does not start: second try', stuck && tries === 2 && await p.evaluate(() => document.querySelector('.speak').classList.contains('speaking')), tries);
    await h.wait(1600);
    const hint = await p.evaluate(() => [...document.querySelectorAll('[data-el=messages] .event')].map((x) => x.textContent).join(' '));
    check('does not start again: hint, button no longer active', hint.includes('Speech output does not start') && !(await p.evaluate(() => document.querySelector('.speak').classList.contains('speaking'))), hint);
    await p.evaluate(() => { window.__stuck = false; });

    let downloads = 0;
    p.on('download', () => downloads++);
    await p.click('.attachment.image');
    await h.wait(100);
    const view = () => p.evaluate(() => { const o = document.getElementById('image-view'); const i = o.querySelector('img'); return { open: !o.hidden, photo: o.classList.contains('photo'), size: `${i.naturalWidth}x${i.naturalHeight}` }; });
    check('image opens large right away with the preview', JSON.stringify(await view()) === JSON.stringify({ open: true, photo: true, size: '192x192' }), await view());
    await h.wait(500);
    check('the original replaces the preview', (await view()).size === '512x512', await view());
    check('image view centered', await p.evaluate(() => { const r = document.querySelector('#image-view img').getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - innerHeight / 2) < 30; }));
    // the mouse wheel zooms towards the pointer, the pressed mouse moves the zoomed picture (wish of the user, 2026-12-04)
    const box = () => p.evaluate(() => { const r = document.querySelector('#image-view img').getBoundingClientRect(); return { w: r.width, l: r.left, t: r.top }; });
    const plain = await box();
    const at = { x: plain.l + plain.w / 4, y: plain.t + plain.w / 4 };
    await p.mouse.move(at.x, at.y);
    await p.mouse.wheel(0, -400);
    await h.wait(100);
    const zoomed = await box();
    // the point under the pointer stays: its share of the picture is the same before and after
    const share = (b) => (at.x - b.l) / b.w;
    check('wheel up zooms in, towards the pointer', zoomed.w > plain.w * 1.2 && Math.abs(share(zoomed) - share(plain)) < 0.01 && (await view()).open, { plain, zoomed });
    await p.mouse.down();
    await p.mouse.move(at.x + 60, at.y + 30, { steps: 4 });
    await p.mouse.up();
    await h.wait(100);
    const moved = await box();
    check('the pressed mouse moves the zoomed picture, the view stays open', Math.abs(moved.l - zoomed.l - 60) < 2 && Math.abs(moved.t - zoomed.t - 30) < 2 && (await view()).open, { zoomed, moved });
    await p.mouse.wheel(0, 4000);
    await h.wait(100);
    const back = await box();
    check('wheel down zooms out to the plain size, no further', Math.abs(back.w - plain.w) < 1 && Math.abs(back.l - plain.l) < 1, { plain, back });
    // touch (wish of the user, 2026-12-06): two fingers pinch towards their midpoint, one finger moves the zoomed
    // picture, a double tap zooms in and out; the page forbids the browser's own zoom
    const touch = (type, id, x, y) => p.evaluate(([type, id, x, y]) => {
        document.getElementById('image-view').dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, clientX: x, clientY: y, bubbles: true }));
    }, [type, id, x, y]);
    const mid = { x: plain.l + plain.w / 2, y: plain.t + plain.w / 2 };
    await touch('pointerdown', 1, mid.x - 40, mid.y);
    await touch('pointerdown', 2, mid.x + 40, mid.y);
    for (let i = 1; i <= 4; i++) {
        await touch('pointermove', 1, mid.x - 40 - 20 * i, mid.y);
        await touch('pointermove', 2, mid.x + 40 + 20 * i, mid.y);
    }
    const pinched = await box();
    check('two fingers spread zoom in about their midpoint', pinched.w > plain.w * 1.9 && Math.abs(pinched.l + pinched.w / 2 - mid.x) < 2, { plain, pinched });
    await touch('pointerup', 2, mid.x + 120, mid.y);
    await touch('pointermove', 1, mid.x - 120 + 50, mid.y + 20);
    await touch('pointerup', 1, mid.x - 120 + 50, mid.y + 20);
    const dragged = await box();
    check('the finger left on the screen moves the picture', Math.abs(dragged.l - pinched.l - 50) < 2 && Math.abs(dragged.t - pinched.t - 20) < 2, { pinched, dragged });
    await p.evaluate(() => document.getElementById('image-view').click());
    check('the end of a gesture does not close the view', (await view()).open);
    const tap = async () => { await touch('pointerdown', 3, mid.x, mid.y); await touch('pointerup', 3, mid.x, mid.y); await p.evaluate(([x, y]) => document.getElementById('image-view').dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true })), [mid.x, mid.y]); };
    await tap();
    await tap();
    await h.wait(350);
    const reset = await box();
    check('a double tap on a zoomed picture shows it whole again', Math.abs(reset.w - plain.w) < 1 && (await view()).open, { plain, reset });
    await tap();
    await tap();
    await h.wait(350);
    check('a double tap zooms in', (await box()).w > plain.w * 2 && (await view()).open);
    await tap();
    await tap();
    await h.wait(350);
    await tap();
    await h.wait(350);
    check('a single tap closes after the wait for a second one', !(await view()).open);
    await p.click('.attachment.image');
    await h.wait(300);
    await p.click('#image-view');
    check('a tap closes, no download', !(await view()).open && downloads === 0);

    await p.fill('[data-el=text]', '');
    await p.type('[data-el=text]', 'Ask @cl');
    await h.wait(100);
    const matches = await p.locator('[data-el=mention] .match').allTextContents();
    check('@ shows matching bots without the own one', matches.length === 1 && matches[0].includes('Cloud Carlo'), matches);
    await p.keyboard.press('Enter');
    check('Enter takes over @id', (await p.inputValue('[data-el=text]')) === 'Ask @cloud ', await p.inputValue('[data-el=text]'));
}
