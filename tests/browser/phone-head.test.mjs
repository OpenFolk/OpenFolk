// The phone's chat head: only the search and one menu button for the column; its badge sums the open tasks and the
// repos with open changes, a tap opens the column. Wide screens keep their buttons and have no menu button.
import { bot } from './harness.mjs';

const REPO = { name: 'web', path: '', branch: 'main', ahead: 0, behind: 0, files: [{ status: ' M', path: 'a.ts' }], more: 0 };

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven')],
        onSend: async (f, push) => {
            if (f.type === 'git_changes') await push({ type: 'git_changes', machine: 'desk', botId: f.botId, repos: [REPO] });
        },
    });
    const p = h.page;
    await h.openChat('Skool');
    await h.wait(300);
    const shown = () => p.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) > .bar > .round')]
        .filter((b) => getComputedStyle(b).display !== 'none').map((b) => b.dataset.el).filter((x) => x !== 'btn-back'));
    check('phone: only the search and the menu button', JSON.stringify(await shown()) === '["chat-find","chat-menu"]', await shown());
    await h.push({ type: 'todos', machine: 'desk', list: [{ id: 't1', botId: 'skool', chatId: 'skool', title: 'Enter the token', steps: '', state: 'open', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }] });
    await h.push({ type: 'git_status', machine: 'desk', status: { skool: [REPO] } });
    await h.wait(300);
    const badge = () => p.$eval('.pane:not([hidden]) [data-el=chat-menu] .badge', (b) => (b.hidden ? '' : b.textContent));
    check('the badge sums the open tasks and the open changes', (await badge()) === '2', await badge());
    // the composer on a touch screen: with text the microphone gives way to the send button
    const mic = () => p.isVisible('.pane:not([hidden]) [data-el=btn-mic]');
    const micEmpty = await mic();
    await p.fill('.pane:not([hidden]) [data-el=text]', 'Hello');
    await h.wait(100);
    check('touch: with text no microphone, the send button', !(await mic()) && await p.isVisible('.pane:not([hidden]) [data-el=btn-send]'), { micEmpty, mic: await mic() });
    await p.fill('.pane:not([hidden]) [data-el=text]', '');
    await h.wait(100);
    check('… empty again: the microphone is back', (await mic()) === micEmpty);
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(300);
    check('a tap opens the column with its tabs', await p.isVisible('#side-tabs'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    const w = await start({ bots: [bot('skool', 'Skool Sven')], context: { isMobile: false, hasTouch: false } });
    await w.page.setViewportSize({ width: 1440, height: 800 });
    await w.openChat('Skool');
    await w.wait(300);
    check('wide: no menu button, the folder button stays', await w.page.isHidden('.pane:not([hidden]) [data-el=chat-menu]') && await w.page.isVisible('.pane:not([hidden]) [data-el=chat-files]'));
    await w.close();
}
