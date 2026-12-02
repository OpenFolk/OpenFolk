// The bot's page keeps its head (back arrow or cross, avatar, name, close button) at the top while the rest scrolls;
// the bot's settings are on the page itself, so the head has no pencil. On the phone and docked on a PC.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader')] });
    const p = h.page;
    const geometry = () => p.evaluate(() => {
        const panel = document.getElementById('info-panel');
        const top = (e) => Math.round(e.getBoundingClientRect().top - panel.getBoundingClientRect().top);
        const last = [...panel.children].findLast((e) => e.getClientRects().length);
        return { scrolls: panel.scrollHeight > panel.clientHeight + 50, scrollTop: panel.scrollTop, head: top(panel.querySelector('.panel-top')), name: top(panel.querySelector('#info-name')), end: top(last) };
    });
    const scrolledDown = async () => {
        await p.evaluate(() => { const panel = document.getElementById('info-panel'); panel.scrollTop = panel.scrollHeight; });
        await h.wait(100);
        return geometry();
    };

    for (const [label, size] of [['phone', { width: 400, height: 500 }], ['PC', { width: 1900, height: 500 }]]) {
        await p.setViewportSize(size);
        await h.wait(200);
        await h.openChat('PDF');
        await p.evaluate(() => openTitlePage());
        await h.wait(200);
        await p.evaluate(() => { document.getElementById('info-panel').scrollTop = 0; });
        await h.wait(50);
        const before = await geometry();
        check(`${label}: the page is longer than the screen`, before.scrolls, before);
        const after = await scrolledDown();
        check(`${label}: scrolled down, the head stays at the top`, after.scrollTop > 0 && after.head === 0 && await p.isVisible('#info-name') && await p.isVisible('#info-avatar'), after);
        check(`${label}: the content moved under it`, after.end < before.end, [before, after]);
        check(`${label}: no pencil in the head, the settings of this bot on the page`, (await p.locator('#info .panel-top [aria-label="Edit bot"]').count()) === 0
            && await p.isVisible('#info-edit #editor-name') && (await p.inputValue('#editor-name')) === 'PDF-Reader');
        await p.keyboard.press('Escape');
        await h.wait(200);
        await h.wait(100);
    }
    await h.close();
}
