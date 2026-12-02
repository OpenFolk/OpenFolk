// The chat menu on the phone: it slides in when it opens; from one tab to the next the panel only changes, without
// sliding in again (wish of the user, 2026-12-01).
import { bot } from './harness.mjs';
export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna')] });
    const p = h.page;
    await h.openChat('Anna');
    await h.wait(300);
    const anim = (id) => p.$eval(`#${id} .dialog`, (d) => getComputedStyle(d).animationName);
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(50);
    const first = await anim('info');
    await h.wait(400);
    await p.click('#side-tabs [data-side=files]');
    await h.wait(50);
    const tab = await anim('files');
    await h.wait(300);
    await p.click('#side-tabs [data-side=info]');
    await h.wait(50);
    const back = await anim('info');
    check('first open slides, tab switches do not', first === 'page-in' && tab === 'none' && back === 'none', [first, tab, back]);
    await p.click('#info [data-page-back]');
    await h.wait(300);
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(50);
    check('closed and opened again: it slides in again', (await anim('info')) === 'page-in', await anim('info'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
