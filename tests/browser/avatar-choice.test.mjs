// A bot's picture in its settings (wish of the user, 2026-12-10): three buttons, "Upload picture", "Choose avatar" and
// "Create with AI". "Choose avatar" has the colors on top and shows every outfit once as a woman and once as a man in the color
// chosen, "Automatic" first; a tap takes it
// over like an upload and the bot is saved with it, "Automatic" clears the picture. "Create with AI" is always there:
// with an image model's key it asks the model, without one it shows where to add one (Setup › AI services).
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader', { machine: 'desk' })],
        async onSend(f, push) {
            if (f.type === 'folder_check') await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: f.folder });
        },
    });
    const p = h.page;
    const openEditor = async () => {
        // the bot's page covers the list on the phone: its settings open again from the row
        await p.evaluate(() => closeDialog(el.info));
        await p.locator('#chat-list li[data-chat="pdf"]').click({ button: 'right' });
        await p.locator('#row-menu button', { hasText: 'Info, routines' }).click();
        await h.wait(200);
    };
    await openEditor();
    const buttons = await p.evaluate(() => [...document.querySelectorAll('#editor .avatar-picker > .btn')].filter((b) => b.offsetParent).map((b) => b.textContent.trim()));
    check('three buttons: upload, choose, create with AI', buttons.join('|') === 'Upload picture|Choose avatar|Create with AI', buttons);
    check('no drawn portraits shipped any more', (await p.evaluate(async () => (await fetch('avatars/manifest.json')).status)) === 404);

    await p.click('#editor-avatar-choose');
    await h.wait(300);
    const set = await p.evaluate(() => ({
        open: !document.getElementById('avatar-picker').hidden,
        first: document.querySelector('#avatar-grid .avatar-choice')?.dataset.auto === '1',
        agents: document.querySelectorAll('#avatar-grid .avatar-choice[data-outfit]').length,
        outfits: new Set([...document.querySelectorAll('#avatar-grid [data-outfit]')].map((x) => x.dataset.outfit)).size,
        svg: document.querySelectorAll('#avatar-grid .avatar-choice svg').length,
        women: document.querySelectorAll('#avatar-grid .avatar-choice[data-female="true"]').length,
        swatches: document.querySelectorAll('#avatar-grid .avatar-colors .swatch[data-color]').length,
        own: Boolean(document.querySelector('#avatar-grid .avatar-colors .swatch.own input[type=color]')),
        checked: document.querySelector('#avatar-grid .avatar-colors [aria-checked=true]')?.dataset.color,
    }));
    check('"Choose avatar": the 8 colors and an own one on top, "Automatic" first, then every outfit once, all drawn',
        set.open && set.first && set.agents === 32 && set.outfits === 16 && set.svg === 33 && set.women === 16 && set.swatches === 8 && set.own, set);
    check("the bot's own color is chosen at first", /^#[0-9a-f]{6}$/.test(set.checked || ''), set.checked);
    const tint = () => p.evaluate(() => document.querySelector('#avatar-grid .avatar-choice[data-outfit="fedora-vneck"] stop[offset=".55"]')?.getAttribute('stop-color'));
    const other = await p.evaluate((c) => [...document.querySelectorAll('#avatar-grid .avatar-colors .swatch[data-color]')].map((k) => k.dataset.color).find((x) => x !== c), set.checked);
    await p.click(`#avatar-grid .avatar-colors .swatch[data-color="${other}"]`);
    const skin = await p.evaluate(() => [...document.querySelectorAll('#avatar-grid .avatar-skins [data-skin]')].map((x) => x.dataset.skin));
    await p.click(`#avatar-grid .avatar-skins [data-skin="${skin[4]}"]`);
    check('a skin tone of its own: 5 tones, the chosen one in every face', skin.length === 5 && await p.evaluate((c) => [...document.querySelectorAll('#avatar-grid .avatar-choice[data-outfit]')].every((x) => x.innerHTML.includes(`stop-color="${c}"`)), skin[4]));
    check('another color: the outfits in that color, still once each', (await tint()) === other && (await p.locator('#avatar-grid .avatar-choice[data-outfit]').count()) === 32, await tint());
    await p.evaluate(() => { const i = document.querySelector('#avatar-grid .avatar-colors input[type=color]'); i.value = '#123456'; i.dispatchEvent(new Event('change')); });
    check('an own color from the color picker, its swatch marked', (await tint()) === '#123456' && await p.evaluate(() => document.querySelector('#avatar-grid .avatar-colors .swatch.own')?.getAttribute('aria-checked') === 'true'), await tint());
    await p.click('#avatar-grid .avatar-choice[data-outfit="cap-hoodie"]');
    await h.wait(500);
    const picked = await p.evaluate(() => ({ closed: document.getElementById('avatar-picker').hidden, src: (document.querySelector('#editor-avatar img') || {}).src || '' }));
    check('a tap takes the agent over as the bot\'s picture and closes the choice', picked.closed && picked.src.startsWith('data:image/'), picked.src.slice(0, 40));
    await p.evaluate(() => document.getElementById('editor-form').requestSubmit());
    await h.wait(300);
    const saved = h.sent.findLast((f) => f.type === 'bot_save');
    check('saved with the picture, like an uploaded one', saved && saved.bot.avatar.startsWith('data:image/') && saved.bot.avatar.length > 2000, saved && saved.bot.avatar.slice(0, 40));

    await openEditor();
    await p.click('#editor-avatar-choose');
    await h.wait(200);
    await p.keyboard.press('Escape');
    check('Escape closes the choice, the editor stays', await p.evaluate(() => document.getElementById('avatar-picker').hidden) && await p.isVisible('#editor'));
    await p.click('#editor-avatar-choose');
    await h.wait(200);
    await p.click('#avatar-grid .avatar-choice[data-auto]');
    await h.wait(300);
    check('"Automatic": no picture of its own, the agent again', await p.evaluate(() => !document.querySelector('#editor-avatar img') && Boolean(document.querySelector('#editor-avatar svg'))));

    // "Create with AI" without an image model's key: a hint with the way to Setup, nothing asked
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', apiKeys: {}, updatedAt: '2026-12-10T10:00:00Z' } });
    await h.wait(200);
    await p.click('#editor-avatar-ai');
    await h.wait(200);
    check('without a key: the hint with its link, the model is not asked', await p.isVisible('#editor-avatar-hint') && await p.isVisible('#editor-avatar-setup') && !h.sent.some((f) => f.type === 'bot_suggest'));
    // with a key: the model is asked, the hint goes
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', apiKeys: { gemini: true }, updatedAt: '2026-12-10T10:01:00Z' } });
    await h.wait(200);
    await p.click('#editor-avatar-ai');
    await h.wait(200);
    const asked = h.sent.find((f) => f.type === 'bot_suggest');
    check('with a key: the model is asked for a picture', asked && asked.request.what === 'avatar' && !(await p.isVisible('#editor-avatar-hint')), asked);
    check('no errors', h.errors.length === 0, h.errors);
}
