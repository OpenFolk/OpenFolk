// The panel "Chats" of the chat menu ends with the bot's sessions on its machines, unfolded: asked when the panel
// opens, a tap opens the session's view; "All and handover" opens their page. Not while the panel's search has text.
import { bot } from './harness.mjs';

const SESSIONS = [{ id: 's1', title: 'Test the web app locally', firstPrompt: 'test it', lastModified: '2026-10-08T12:25:00Z', size: 9_700_000, origin: 'vscode', open: true, working: false, last: 'All tests green, the server runs on port 8080.' }];

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'old1', title: 'Old notes', createdAt: '', archived: '2026-11-20T10:00:00Z' }] })],
        onSend: async (f, push) => {
            if (f.type === 'vscode_sessions') await push({ type: 'vscode_sessions', machine: 'desk', botId: f.botId, sessions: SESSIONS });
            if (f.type === 'history' && f.chatId === 'skool~old1') await push({ type: 'history', chatId: f.chatId, entries: [{ id: 'z', role: 'assistant', botId: 'skool', text: 'The notes are in docs/notes.md.', ts: '2026-11-19T10:00:00Z' }], live: [] });
            if (f.type === 'vscode_open') await push({ type: 'vscode_history', machine: 'desk', sessionId: f.sessionId, entries: [], base: 0, working: false });
        },
    });
    const p = h.page;
    await h.openChat('Skool');
    await h.wait(300);
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(200);
    await p.click('#side-tabs [data-side=chats]');
    await h.wait(300);
    check('asked of the machine when the panel opens', h.sent.some((f) => f.type === 'vscode_sessions' && f.botId === 'skool'));
    const shown = await p.evaluate(() => ({ head: document.querySelector('#chats .chats-sessions-head')?.firstChild?.textContent, rows: [...document.querySelectorAll('#chats-list > .chats-list:last-child .chats-title')].map((s) => s.textContent), last: document.querySelector('#chats-list').lastElementChild?.className, heads: [...document.querySelectorAll('#chats .chats-section')].map((h) => h.firstChild.textContent) }));
    check('the last section: the sessions, unfolded', shown.head === 'Chats on the machine (1)' && shown.rows.join() === 'Test the web app locally' && shown.last === 'chats-list' && shown.heads.join('|') === 'Active chats (1)|Closed chats (1)|Chats on the machine (1)', shown);
    // a preview below a row: the session's last message, a closed chat's asked of its machine
    await p.click('#chats-list > .chats-list:last-child .chats-more');
    await h.wait(100);
    check('a session unfolds its last message', ((await p.textContent('#chats-list > .chats-list:last-child .chats-preview')) || '').includes('port 8080'));
    await p.click('.chats-open[data-chat="skool~old1"] ~ .chats-more');
    await h.wait(300);
    check('a closed chat unfolds its last message, fetched from the machine', h.sent.some((f) => f.type === 'history' && f.chatId === 'skool~old1' && f.limit === 1)
        && ((await p.evaluate(() => document.querySelector('.chats-open[data-chat="skool~old1"]').parentElement.nextElementSibling?.textContent)) || '').includes('docs/notes.md'));
    await p.click('#chats-list > .chats-list:last-child .chats-open');
    await h.wait(300);
    check('a tap opens the session', await p.isVisible('#vscode') && h.sent.some((f) => f.type === 'vscode_open' && f.sessionId === 's1'));
    await p.evaluate(() => closeDialog(document.getElementById('vscode')));
    await h.wait(200);
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(200);
    await p.click('#side-tabs [data-side=chats]');
    await h.wait(200);
    await p.fill('#chats-search', 'xyz');
    await h.wait(100);
    check('while searching: no sessions', !(await p.$('#chats .chats-sessions-head')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
