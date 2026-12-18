// Rows of tabs that scroll sideways follow the mouse (wish of the user, 2026-12-17): over the tabs to the blocks of the
// bot's page the wheel moves the row sideways and not the page, held down and dragged the row follows the mouse, and
// the release after a drag opens no tab; a plain tap still does.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        context: { isMobile: false, hasTouch: false }, bots: [bot('hub', 'Hugo', { machine: 'desk' })],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], skillList: [], connectors: [], claudeMd: '', knowledge: [], routines: [], messages: 2 } });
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
    const row = '#info .panel-top > .block-tabs';
    const state = () => p.evaluate((sel) => ({ left: document.querySelector(sel).scrollLeft, top: document.getElementById('info-panel').scrollTop }), row);
    check('the row is wider than the column', await p.$eval(row, (e) => e.scrollWidth > e.clientWidth + 20));
    const box = await p.locator(row).boundingBox();
    const y = box.y + box.height / 2;

    await p.mouse.move(box.x + box.width / 2, y);
    await p.mouse.wheel(0, 100);
    await h.wait(150);
    const wheeled = await state();
    check('the wheel moves the row sideways, not the page', wheeled.left > 0 && wheeled.top === 0, wheeled);

    await p.$eval(row, (e) => { e.scrollLeft = e.scrollWidth; });
    await h.wait(100);
    const end = await state();
    await p.mouse.move(box.x + 40, y);
    await p.mouse.down();
    await p.mouse.move(box.x + 120, y, { steps: 5 });
    await p.mouse.move(box.x + 200, y, { steps: 5 });
    await p.mouse.up();
    await h.wait(200);
    const dragged = await state();
    check('held and dragged to the right, the row follows back by as much', Math.abs(end.left - dragged.left - 160) <= 2, { end, dragged });
    check('the release after the drag opens no block', dragged.top === 0, dragged);
    // the panel redrawing (an answer of the machine) leaves the row where the user put it
    await h.push({ type: 'bot_info', machine: 'desk', botId: 'hub', info: { skills: [], skillList: [{ name: 'deploy', description: '', source: 'folder', key: 'deploy' }], connectors: [], claudeMd: '', knowledge: [], routines: [], messages: 3 } });
    await h.wait(300);
    check('a redraw of the panel does not move the row back', (await state()).left === dragged.left, await state());

    await p.locator(`${row} .conv-tab`).filter({ hasText: 'Routines' }).click();
    await h.wait(200);
    check('a plain tap still leads to its block', (await state()).top > 0);
    check('no errors', h.errors.length === 0, h.errors);
}
