// Flagging a chat by hand, as in a mail program (wish of the user, 2026-12-12): the list's menu and the tab's menu set and
// take away the flag, the row shows it, the chat stands in the list's block "Flagged", reading the chat keeps the flag
// and the machines hear of it with the read state.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const ts = (m) => `2026-12-12T10:${String(m).padStart(2, '0')}:00Z`;
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna'), bot('otto', 'Otto')],
        history: {
            pdf: [{ id: 'p1', role: 'assistant', botId: 'pdf', text: 'Old answer', ts: ts(1) }],
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Newer answer', ts: ts(5) }],
            otto: [{ id: 'o1', role: 'assistant', botId: 'otto', text: 'Newest answer', ts: ts(7) }],
        },
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(300);
    // the list as headings and rows, a flagged row with "⚑"
    const list = () => p.evaluate(() => [...document.querySelectorAll('#chat-list > li.section, #chat-list > li[data-chat]')]
        .map((li) => (li.classList.contains('section') ? `[${li.textContent}]` : li.dataset.chat + (li.querySelector('.flag-badge') ? '⚑' : ''))));
    for (const name of ['Otto', 'Anna', 'PDF']) await h.openChat(name);
    await h.wait(300);
    check('nothing flagged: no block "Flagged"', !(await list()).includes('[Flagged]'), await list());

    await p.locator('#chat-list li[data-chat="pdf"]').click({ button: 'right' });
    await p.locator('#row-menu button', { hasText: 'Flag' }).click();
    await h.wait(300);
    const flagged = await list();
    check('the flagged chat shows its flag in a block "Flagged" above the rest', flagged.indexOf('[Flagged]') >= 0 && flagged[flagged.indexOf('[Flagged]') + 1] === 'pdf⚑', flagged);
    await h.wait(900);
    const seen = h.sent.findLast((f) => f.type === 'seen');
    check('the machines hear of it with the read state', seen && seen.state.pdf && seen.state.pdf.flagged === true, seen);

    // the filter "unread only" shows unread chats only, a flagged one no longer slips in (wish of the user, 2026-12-19)
    await p.click('#list-unread');
    await h.wait(300);
    check('the filter "unread only" leaves out the flagged, read chat', !(await list()).includes('pdf⚑') && !(await list()).includes('anna'), await list());
    await p.click('#list-unread');
    await h.wait(300);

    // reading the chat keeps the flag
    await h.openChat('Anna');
    await h.openChat('PDF');
    await h.wait(300);
    check('reading the chat keeps the flag', (await list()).includes('pdf⚑'), await list());

    await p.locator('#chat-list li[data-chat="pdf"]').click({ button: 'right' });
    await p.locator('#row-menu button', { hasText: 'Remove flag' }).click();
    await h.wait(300);
    check('"Remove flag" takes it away, the block goes', !(await list()).includes('pdf⚑') && !(await list()).includes('[Flagged]'), await list());

    // a flag from another device arrives with the read state
    await h.push({ type: 'seen', state: { anna: { until: ts(9), flagged: true, updatedAt: '2099-01-01T00:00:00.000Z' } } });
    await h.wait(300);
    check('a flag from another device shows', (await list()).includes('anna⚑'), await list());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    // folded conversations of a bot: a flagged one stays visible
    const conv = (id, title) => ({ id, title, createdAt: ts(1) });
    const h2 = await start({
        bots: [bot('pdf', 'PDF-Reader', { conversations: [conv('aa11', 'Login'), conv('bb22', 'Docs')] })],
        context: { isMobile: false, hasTouch: false },
    });
    await h2.page.setViewportSize({ width: 1440, height: 800 });
    await h2.push({ type: 'seen', state: { 'pdf~bb22': { flagged: true, updatedAt: '2099-01-01T00:00:00.000Z' } } });
    await h2.wait(300);
    const rows = () => h2.page.evaluate(() => [...document.querySelectorAll('#chat-list > li[data-chat]')].map((li) => li.dataset.chat));
    await h2.page.click('#chat-list li[data-chat="pdf"] .collapse');
    await h2.wait(300);
    const folded = await rows();
    check('folded: the flagged conversation stays, the other goes', folded.includes('pdf~bb22') && !folded.includes('pdf~aa11'), folded);
    // the tab of a flagged chat shows the flag too (wish of the user, 2026-12-12)
    await h2.openChat('PDF-Reader');
    await h2.wait(300);
    const tabs = await h2.page.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) .conv-tab[data-chat]')].map((k) => k.dataset.chat + (k.querySelector('.conv-flag') ? '⚑' : '')));
    check('the tabs show the flag of the flagged chat only', tabs.includes('pdf~bb22⚑') && tabs.includes('pdf~aa11') && tabs.includes('pdf'), tabs);
    check('no errors (folded)', h2.errors.length === 0, h2.errors);
}
