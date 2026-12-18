// The mouse wheel scrolls a panel of the chat menu wherever the mouse is (reported by the user, 2026-12-17): over a
// title cut off with "…" it did not, since every element of the panel carried overscroll-behavior: contain and Chrome
// ends the wheel's chain at such a clipped box.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const long = 'A skill with a name far too long for the width of the column, so it ends in an ellipsis';
    const skillList = Array.from({ length: 14 }, (_, i) => ({ name: `${long} ${i}`, description: 'Does a thing', source: 'folder', key: `s${i}` }));
    const h = await start({
        context: { isMobile: false, hasTouch: false }, bots: [bot('hub', 'Hugo', { machine: 'desk' })],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], skillList, connectors: [], claudeMd: '', knowledge: [], routines: [], messages: 2 } });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1300, height: 800 });
    await h.openChat('Hugo');
    await h.wait(300);
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(300);
    await p.click('#side-tabs [data-side=info]');
    await h.wait(500);
    const title = p.locator('#info-skill-list li.card .r-text > strong').first();
    await title.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const clipped = await title.evaluate((e) => e.scrollWidth > e.clientWidth);
    check('the skill\'s name is cut off', clipped);
    const box = await title.boundingBox();
    const top = () => p.$eval('#info-panel', (e) => e.scrollTop);
    const before = await top();
    await p.mouse.move(box.x + 20, box.y + box.height / 2);
    await p.mouse.wheel(0, 150);
    await h.wait(200);
    const after = await top();
    check('the wheel over it scrolls the panel', after > before, { before, after });
    check('no errors', h.errors.length === 0, h.errors);
}
