// Attachments of the composer not sent yet (#94): they stay with their chat when another chat opens and come back with
// it, like the typed text; a pasted picture opens whole in the large view, not cropped square.
import { bot } from './harness.mjs';

// a picture 4 wide and 2 high, so a cropped square would show
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEklEQVR4nGP4z8AARwjWfwYGAG+qB/lC/d2tAAAAAElFTkSuQmCC', 'base64');

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna'), bot('ben', 'Ben')], context: { viewport: { width: 1200, height: 860 }, isMobile: false, hasTouch: false } });
    const p = h.page;
    const input = '.pane:not([hidden]) [data-el=file-input]';
    const chips = () => p.$$eval('.pane:not([hidden]) [data-el=attachments] .upload .name', (els) => els.map((e) => e.textContent));

    await h.openChat('Anna');
    await p.setInputFiles(input, [{ name: 'wide.png', mimeType: 'image/png', buffer: PNG }]);
    await h.wait(500);
    check('the picture is attached in Anna\'s chat', JSON.stringify(await chips()) === '["wide.png"]', await chips());

    await h.openChat('Ben');
    await h.wait(200);
    check('Ben\'s chat has no attachment of its own', (await chips()).length === 0, await chips());

    await h.openChat('Anna');
    await h.wait(200);
    check('back in Anna\'s chat the attachment is still there', JSON.stringify(await chips()) === '["wide.png"]', await chips());

    await p.click('.pane:not([hidden]) [data-el=attachments] .upload.image');
    await h.wait(300);
    const view = await p.evaluate(() => {
        const o = document.getElementById('image-view');
        const r = o.querySelector('img').getBoundingClientRect();
        return { open: !o.hidden, photo: o.classList.contains('photo'), ratio: Math.round((r.width / r.height) * 10) / 10 };
    });
    check('the pasted picture opens whole, at its own proportions', view.open && view.photo && view.ratio === 2, view);
    await p.keyboard.press('Escape');
    await h.wait(200);

    await p.fill('.pane:not([hidden]) [data-el=text]', 'here');
    await p.click('.pane:not([hidden]) [data-el=btn-send]');
    await h.wait(400);
    const sent = h.sent.findLast((f) => f.type === 'send');
    check('it goes with the message', sent?.attachments?.length === 1 && sent.attachments[0].name === 'wide.png', sent?.attachments?.map((a) => a.name));
    await h.openChat('Ben');
    await h.openChat('Anna');
    await h.wait(200);
    check('sent, it does not come back', (await chips()).length === 0, await chips());
}
