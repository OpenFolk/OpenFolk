// Single answers marked open or done by hand (#117): the flag in the time line marks an answer open, then done, then
// takes the mark away; open answers flag the chat (one sign with the chat's flag, decision of the user 2026-12-21), the
// head's flag lists them and jumps there, "Remove flag" sets them done, the machines hear of it with the read state,
// marks from another device show, and the setting of this device hides it all.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const ts = (m) => `2026-12-21T10:${String(m).padStart(2, '0')}:00Z`;
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna')],
        history: {
            pdf: [
                { id: 'u1', role: 'user', from: 'me', text: 'Check the issues', ts: ts(1) },
                { id: 'p1', role: 'assistant', botId: 'pdf', text: 'First answer about **semver**', ts: ts(2) },
                { id: 'p2', role: 'assistant', botId: 'pdf', text: 'Second answer', ts: ts(3) },
            ],
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Hello', ts: ts(4) }],
        },
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(300);
    await h.openChat('PDF-Reader');
    await h.wait(300);
    const pane = '.pane:not([hidden])';
    const btn = (id) => p.locator(`${pane} .bubble[data-eid="${id}"] .mark-btn`);
    const bubbleClass = (id) => p.locator(`${pane} .bubble[data-eid="${id}"]`).getAttribute('class');
    const row = () => p.evaluate(() => {
        const li = document.querySelector('#chat-list li[data-chat="pdf"]');
        const f = li && li.querySelector('.flag-badge');
        return f ? '⚑' + f.textContent : '';
    });
    const chip = () => p.evaluate((sel) => { const k = document.querySelector(sel + ' .chat-marks'); return k && !k.hidden ? k.textContent : ''; }, pane);

    check('every answer has the mark button, the own message none', (await btn('p1').count()) === 1 && (await btn('p2').count()) === 1 && (await p.locator(`${pane} .bubble[data-eid="u1"] .mark-btn`).count()) === 0);
    check('nothing marked: no flag, no chip', (await row()) === '' && (await chip()) === '', [await row(), await chip()]);

    await btn('p1').click();
    await btn('p2').click();
    await h.wait(300);
    check('two answers marked open: shown at the bubble', (await bubbleClass('p1')).includes('marked-open') && (await btn('p1').textContent()) === 'open');
    check('the chat shows the flag with 2 in the list and the head', (await row()) === '⚑2' && (await chip()) === '2', [await row(), await chip()]);
    await h.wait(900);
    const seen = h.sent.findLast((f) => f.type === 'seen' && f.state.pdf);
    const marks = seen && seen.state.pdf.marks;
    check('the machines hear of the marks with the read state, with the excerpt', marks && marks.p1.state === 'open' && marks.p1.text === 'First answer about semver' && marks.p2.state === 'open', seen);
    check('the hand flag is not set by it', seen && !seen.state.pdf.flagged, seen);

    await btn('p1').click();
    await h.wait(300);
    check('second tap: done, paler, the count goes down', (await bubbleClass('p1')).includes('marked-done') && (await btn('p1').textContent()) === 'done' && (await chip()) === '1', [await bubbleClass('p1'), await chip()]);

    // the head's flag lists the open ones; a tap jumps there
    await p.locator(`${pane} .chat-marks`).click();
    await h.wait(200);
    const items = await p.locator('#message-menu button').allTextContents();
    check('the list holds the open answer and "Mark all as done"', items.length === 2 && items[0].includes('Second answer') && items[1] === 'Mark all as done', items);
    await p.locator('#message-menu button').first().click();
    await h.wait(300);
    check('a tap jumps to the answer', await p.locator(`${pane} .bubble[data-eid="p2"]`).evaluate((b) => b.classList.contains('highlighted')));

    // reading the chat keeps the marks
    await h.openChat('Anna');
    await h.openChat('PDF-Reader');
    await h.wait(300);
    check('reading the chat keeps the marks', (await row()) === '⚑1', await row());

    // the message menu
    await p.locator(`${pane} .bubble[data-eid="p1"]`).click({ button: 'right' });
    const menu = await p.locator('#message-menu button').allTextContents();
    check('the menu of a done answer offers open and removing the mark', menu.includes('Mark as open') && menu.includes('Remove the mark') && !menu.includes('Mark as done'), menu);
    await p.locator('#message-menu button', { hasText: 'Remove the mark' }).click();
    await h.wait(300);
    check('"Remove the mark" takes it away', !(await bubbleClass('p1')).includes('marked') && (await btn('p1').textContent()) === '');

    // "Remove flag" on the chat sets the open answers done
    await p.locator('#chat-list li[data-chat="pdf"]').click({ button: 'right' });
    await p.locator('#row-menu button', { hasText: 'Remove flag' }).click();
    await h.wait(300);
    check('"Remove flag" sets the open answers done, the flag goes', (await row()) === '' && (await chip()) === '' && (await bubbleClass('p2')).includes('marked-done'), [await row(), await bubbleClass('p2')]);

    // marks from another device
    await h.push({ type: 'seen', state: { pdf: { until: ts(9), marks: { p1: { state: 'open', ts: ts(2), text: 'First answer' } }, updatedAt: '2099-01-01T00:00:00.000Z' } } });
    await h.wait(300);
    check('a mark from another device shows at the bubble and in the list', (await bubbleClass('p1')).includes('marked-open') && (await row()) === '⚑1', [await bubbleClass('p1'), await row()]);

    // switched off on this device: no button, no flag from marks
    await p.evaluate(() => { localStorage.setItem('openfolk-message-marks', 'off'); });
    await p.evaluate(() => { const k = /** @type {HTMLInputElement} */ (document.getElementById('settings-marks')); k.checked = false; k.dispatchEvent(new Event('change')); });
    await h.wait(300);
    check('off: the button is hidden and the chat has no flag', !(await btn('p1').isVisible()) && (await row()) === '', await row());
    check('no errors', h.errors.length === 0, h.errors);
}
