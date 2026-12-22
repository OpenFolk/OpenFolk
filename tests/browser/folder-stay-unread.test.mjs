// A folder set to keep its bots keeps them out of the filter "Unread" too (wish of the user, 2026-12-19), as it keeps
// them out of the section "Done, unread"; so does "No section" with the same setting. Other folders are not affected.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const ts = (m) => `2026-12-19T10:${String(m).padStart(2, '0')}:00Z`;
    const h = await start({
        bots: [bot('anna', 'Anna', { category: 'kunden' }), bot('otto', 'Otto', { category: 'team' }), bot('bert', 'Bert')],
        categories: [
            { id: 'kunden', name: 'Kunden', stay: true, createdAt: '', updatedAt: '' },
            { id: 'team', name: 'Team', createdAt: '', updatedAt: '' },
        ],
        history: {
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'New', ts: ts(1) }],
            otto: [{ id: 'o1', role: 'assistant', botId: 'otto', text: 'New', ts: ts(2) }],
            bert: [{ id: 'b1', role: 'assistant', botId: 'bert', text: 'New', ts: ts(3) }],
        },
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(300);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#chat-list > li[data-chat]')].map((li) => li.dataset.chat).sort().join(','));
    // something new in each of them, after the app started
    await p.evaluate(() => {
        const now = new Date().toISOString();
        for (const id of ['anna', 'otto', 'bert']) { state.incoming[id] = now; state.lastTs[id] = now; }
        renderChatList();
    });
    await p.click('#list-unread');
    await h.wait(200);
    check('filter "Unread": the bot of a folder that keeps its bots stays out', (await rows()) === 'bert,otto', await rows());
    await p.evaluate(() => { state.settings = { ...state.settings, restStay: true }; renderChatList(); });
    await h.wait(150);
    check('… "No section" set to keep its bots: out too', (await rows()) === 'otto', await rows());
    await p.click('#list-unread');
    await h.wait(200);
    check('filter off: all of them in the list', (await rows()) === 'anna,bert,otto', await rows());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
