// The desktop app on another machine than the bot's: a hint above the composer offers to move the bot here, never a
// move by itself. "Do not ask again" holds per bot and machine. Not in the browser, not where this computer is unknown.
import { bot } from './harness.mjs';

const ELECTRON = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) OpenFolk/1.1.0 Chrome/140.0.0.0 Electron/44.7.0 Safari/537.36';
const desktop = (names) => `Object.defineProperty(navigator, 'userAgent', { get: () => '${ELECTRON}' });
    window.openfolkDesktop = { machineNames: async () => ${JSON.stringify(names)} };`;

export default async function ({ start, check }) {
    const bots = [bot('skool', 'Skool Sven', { machine: 'desk' }), bot('cloud', 'Cloud Carlo', { machine: 'laptop' })];
    const h = await start({ online: ['desk', 'laptop'], bots, before: desktop(['my-laptop-env', 'laptop']) });
    const p = h.page;
    const hint = () => p.evaluate(() => {
        const e = document.querySelector('.pane:not([hidden]) [data-el=here-hint]');
        return { shown: !e.hidden, text: e.querySelector('[data-el=here-text]').textContent, move: e.querySelector('[data-el=here-move]').textContent };
    });

    await p.evaluate(() => openChat('skool'));
    await h.wait(150);
    let s = await hint();
    check('bot on DESK, app on LAPTOP: the hint names both and offers the move', s.shown && s.text === 'You are at LAPTOP, Skool Sven works on DESK.' && s.move === 'Move to LAPTOP', s);
    check('a name the relay does not know is skipped, the next one taken', s.text.includes('LAPTOP'));
    check('nothing moved by itself', !h.sent.some((f) => f.type === 'bot_move' || f.type === 'bot_save'));

    await p.evaluate(() => openChat('cloud'));
    await h.wait(150);
    check('bot already on this machine: no hint', !(await hint()).shown);

    await p.evaluate(() => openChat('skool'));
    await h.wait(150);
    await p.click('.pane:not([hidden]) [data-el=here-move]');
    await h.wait(300);
    const moved = h.sent.some((f) => f.type === 'bot_move' && f.botId === 'skool') || (await p.evaluate(() => !document.getElementById('editor').hidden));
    check('"Move to LAPTOP" moves as the machine switch does', moved);
    await p.keyboard.press('Escape');
    await h.wait(150);

    await p.click('.pane:not([hidden]) [data-el=here-off]');
    await h.wait(150);
    check('"Do not ask again": gone', !(await hint()).shown);
    await p.reload();
    await h.wait(600);
    await p.evaluate(() => openChat('skool'));
    await h.wait(150);
    check('and stays gone after a reload', !(await hint()).shown);
    await h.close();

    // The browser knows no machine of its own; a desktop app whose computer is not at the relay neither
    for (const [before, what] of [['', 'browser'], [desktop(['office']), 'desktop app on a computer without a backend']]) {
        const x = await start({ online: ['desk', 'laptop'], bots, before });
        await x.openChat('Skool Sven');
        await x.wait(150);
        const shown = await x.page.evaluate(() => !document.querySelector('.pane:not([hidden]) [data-el=here-hint]').hidden);
        check(`${what}: no hint`, !shown);
        await x.close();
    }
}
