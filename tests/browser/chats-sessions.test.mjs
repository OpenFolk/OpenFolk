// The panel "Chats" of the chat menu ends with the bot's sessions on its machines: asked when the panel opens. A tap on
// a closed chat or a session unfolds its last message, "Take over" at the row's end goes on with it here (a session:
// adopted as a new chat of the bot); no "All and handover", every title alike (wishes of the user, 2026-12-03). Not
// while the panel's search has text.
import { bot } from './harness.mjs';

const SESSIONS = [{ id: 's1', title: 'Test the web app locally', firstPrompt: 'test it', lastModified: '2026-10-08T12:25:00Z', size: 9_700_000, origin: 'vscode', open: true, working: false, last: 'All tests green, the server runs on port 8080.' }];

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'old1', title: 'Old notes', createdAt: '', archived: '2026-11-20T10:00:00Z' }] })],
        onSend: async (f, push) => {
            if (f.type === 'vscode_sessions') await push({ type: 'vscode_sessions', machine: 'desk', botId: f.botId, sessions: SESSIONS });
            if (f.type === 'history' && f.chatId === 'skool~old1') await push({ type: 'history', chatId: f.chatId, entries: [{ id: 'z', role: 'assistant', botId: 'skool', text: 'The notes are in docs/notes.md.', ts: '2026-11-19T10:00:00Z' }], live: [] });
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
    const shown = await p.evaluate(() => ({
        rows: [...document.querySelectorAll('#chats-list > .chats-list:last-child .chats-title')].map((s) => s.textContent),
        last: document.querySelector('#chats-list').lastElementChild?.className,
        heads: [...document.querySelectorAll('#chats .chats-section')].map((h) => h.textContent),
        links: document.querySelectorAll('#chats .link-button').length,
        weights: [...new Set([...document.querySelectorAll('#chats .chats-title')].map((s) => getComputedStyle(s).fontWeight))],
        colors: [...new Set([...document.querySelectorAll('#chats .chats-title')].map((s) => getComputedStyle(s).color))],
    }));
    check('the last section: the sessions, without "All and handover"', shown.rows.join() === 'Test the web app locally' && shown.last === 'chats-list' && shown.links === 0
        && shown.heads.join('|') === 'Active chats (1)|Closed chats (1)|Chats on the machine (1)', shown);
    check('every title alike: none bold, none grey', shown.weights.length === 1 && shown.weights[0] === '400' && shown.colors.length === 1, shown);
    // a tap on the row unfolds; a second one folds again
    const session = '#chats-list > .chats-list:last-child .chats-open';
    await p.click(session);
    await h.wait(100);
    check('a tap on a session unfolds its last message, nothing opens', ((await p.textContent('#chats-list > .chats-list:last-child .chats-preview')) || '').includes('port 8080')
        && !(await p.isVisible('#vscode')) && !h.sent.some((f) => f.type === 'vscode_open'));
    await p.click(session);
    await h.wait(100);
    check('a second tap folds it', (await p.locator('#chats-list > .chats-list:last-child .chats-preview').count()) === 0);
    await p.click('.chats-open[data-chat="skool~old1"]');
    await h.wait(300);
    check('a closed chat unfolds its last message, fetched from the machine', h.sent.some((f) => f.type === 'history' && f.chatId === 'skool~old1' && f.limit === 1)
        && ((await p.evaluate(() => document.querySelector('.chats-open[data-chat="skool~old1"]').parentElement.nextElementSibling?.textContent)) || '').includes('docs/notes.md'));
    // the icons over the date's end of the row: shown while unfolded or hovered, hidden else
    const actions = () => p.$$eval('#chats .chats-actions', (a) => a.map((x) => getComputedStyle(x).visibility));
    check('"Take over" an icon, shown on the unfolded row only', (await p.locator('#chats .chats-take').evaluateAll((k) => k.map((x) => x.title + x.textContent))).join('|') === 'Take over|Take over'
        && (await actions()).join('|') === 'visible|hidden', await actions());
    const date = await p.$eval('#chats-list > .chats-list:last-child .chats-row', (r) => r.getBoundingClientRect().right - r.querySelector('.chats-date').getBoundingClientRect().right);
    check('the date at the row\'s right edge', date < 12, date);
    await p.hover('#chats-list > .chats-list:last-child .chats-row');
    check('… and on hover', (await actions()).join('|') === 'visible|visible', await actions());
    // "Take over" on the session: adopted on its machine as a new chat
    await p.click('#chats-list > .chats-list:last-child .chats-take');
    await h.wait(200);
    const adopt = h.sent.find((f) => f.type === 'vscode_adopt');
    check('"Take over" adopts the session for the bot', adopt && adopt.botId === 'skool' && adopt.sessionId === 's1', adopt);
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(200);
    await p.click('#side-tabs [data-side=chats]');
    await h.wait(200);
    // "Take over" on the closed chat: opened again
    await p.click('.chats-open[data-chat="skool~old1"] ~ .chats-actions .chats-take');
    await h.wait(200);
    check('"Take over" on a closed chat opens it again', h.sent.some((f) => f.type === 'conversation_archive' && f.chatId === 'skool~old1' && f.on === false), h.sent.filter((f) => f.chatId === 'skool~old1').map((f) => f.type));
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(200);
    await p.click('#side-tabs [data-side=chats]');
    await h.wait(200);
    await p.fill('#chats-search', 'xyz');
    await h.wait(100);
    check('while searching: no sessions', !((await p.textContent('#chats')) || '').includes('Chats on the machine'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
