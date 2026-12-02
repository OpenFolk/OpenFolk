// A JSON file on the file page: indented and in colour first, "Edit" shows the text as it is; JSON that does not
// parse opens as plain text.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const texts = { 'a.json': '{"name":"Anna","n":3,"ok":true,"none":null,"list":[1,"x"]}', 'bad.json': '{"name": ' };
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk', folder: 'C:/www/anna' })],
        context: { isMobile: false, hasTouch: false },
        async onSend(f, push) {
            if (f.type === 'file_read') await push({ type: 'file_content', botId: f.botId, path: f.path, mime: 'application/json', size: 40, mtime: 1, kind: 'text', text: texts[f.path] });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1300, height: 800 });
    await h.openChat('Anna');
    await h.wait(200);
    await p.evaluate(() => openFileOf('anna', 'a.json'));
    await h.wait(400);
    const view = await p.evaluate(() => { const v = document.querySelector('#file-rendered .json-view'); return v && { text: v.textContent, keys: [...v.querySelectorAll('.json-key')].map((k) => k.textContent), kinds: ['json-string', 'json-number', 'json-word'].map((c) => v.querySelectorAll('.' + c).length) }; });
    check('indented, keys and values coloured', view && view.text.includes('\n  "name": "Anna"') && view.keys.join() === '"name","n","ok","none","list"' && view.kinds.join() === '2,2,2', view);
    await p.screenshot({ path: 'local/tmp/json.png', clip: { x: 360, y: 0, width: 700, height: 360 } });
    await p.click('#file-edit');
    await h.wait(200);
    check('"Edit": the text as it is in the file', (await p.inputValue('#file-editor')) === texts['a.json'] && await p.isVisible('#file-editor'));
    await p.evaluate(() => openFileOf('anna', 'bad.json'));
    await h.wait(400);
    check('no JSON: plain text, no "Edit" button', await p.isVisible('#file-editor') && await p.isHidden('#file-edit'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
