// The panel "Chats" of the chat menu ends with the bot's sessions on its machines: asked when the panel opens. A tap on
// a closed chat or a session unfolds its last message, "Take over" at the row's end goes on with it here (a session:
// adopted as a new chat of the bot); no "All and handover", every title alike (wishes of the user, 2026-12-03). Not
// while the panel's search has text. "Take over" always shown, "…" shows the whole of a long message (2026-12-11).
import { bot } from './harness.mjs';

const SESSIONS = [{ id: 's1', title: 'Test the web app locally', firstPrompt: 'test it', lastModified: '2026-10-08T12:25:00Z', size: 9_700_000, origin: 'vscode', open: true, working: false, last: 'All tests green, the server runs on port 8080.' }];

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'old1', title: 'Old notes', createdAt: '', archived: '2026-11-20T10:00:00Z' }] })],
        onSend: async (f, push) => {
            if (f.type === 'vscode_sessions') await push({ type: 'vscode_sessions', machine: 'desk', botId: f.botId, sessions: SESSIONS });
            if (f.type === 'history' && f.chatId === 'skool~old1') await push({ type: 'history', chatId: f.chatId, entries: [{ id: 'z', role: 'assistant', botId: 'skool', text: 'The notes are in docs/notes.md.' + '\nOne more line.'.repeat(60), ts: '2026-11-19T10:00:00Z' }], live: [] });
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
    check('… short: no "Show the whole text"', (await p.locator('#chats-list > .chats-list:last-child .chats-unfold .chats-more').count()) === 0);
    await p.click(session);
    await h.wait(100);
    check('a second tap folds it', (await p.locator('#chats-list > .chats-list:last-child .chats-preview').count()) === 0);
    await p.click('.chats-open[data-chat="skool~old1"]');
    await h.wait(300);
    check('a closed chat unfolds its last message, fetched from the machine', h.sent.some((f) => f.type === 'history' && f.chatId === 'skool~old1' && f.limit === 1)
        && ((await p.evaluate(() => document.querySelector('.chats-open[data-chat="skool~old1"]').parentElement.nextElementSibling?.textContent)) || '').includes('docs/notes.md'));
    // a long message: a few lines, below them "Show the whole text" and the bin (wish of the user, 2026-12-11)
    const unfold = '.chats-row:has(.chats-open[data-chat="skool~old1"]) + .chats-unfold';
    const closedPreview = `${unfold} .chats-preview`;
    const clipped = await p.$eval(closedPreview, (x) => x.clientHeight);
    const foot = await p.$eval(unfold, (u) => {
        const text = u.querySelector('.chats-preview').getBoundingClientRect(), more = u.querySelector('.chats-unfold-foot .chats-more'), bin = u.querySelector('.chats-unfold-foot .chats-delete');
        return { more: more?.textContent, bin: !!bin, below: !!more && !!bin && more.getBoundingClientRect().top >= text.bottom - 1 && bin.getBoundingClientRect().top >= text.bottom - 1 };
    });
    check('a long message: a few lines, below them "Show the whole text" and the bin', clipped < 120 && foot.more === 'Show the whole text' && foot.bin && foot.below, foot);
    await p.click(`${unfold} .chats-more`);
    await h.wait(100);
    check('… the button shows the whole text, the row stays unfolded, the bin stays', await p.$eval(unfold, (x) => x.querySelector('.chats-preview').classList.contains('whole') && !x.querySelector('.chats-more') && !!x.querySelector('.chats-delete')) && (await p.$eval(closedPreview, (x) => x.clientHeight)) > clipped);
    // "Continue" with its label right before the bin (wish of the user, 2026-12-12)
    const resume = await p.$eval(unfold, (u) => {
        const r = u.querySelector('.chats-unfold-foot .chats-resume'), bin = u.querySelector('.chats-unfold-foot .chats-delete');
        return { text: r?.textContent, next: r?.nextElementSibling === bin, gap: r && bin ? bin.getBoundingClientRect().left - r.getBoundingClientRect().right : -1 };
    });
    check('… "Continue" stands right before the bin', resume.text === 'Continue' && resume.next && resume.gap >= 0 && resume.gap < 16, resume);
    // "Take over" always shown after the date; the bin of a closed chat never in the row (wish of the user, 2026-12-12)
    const takes = () => p.$$eval('#chats .chats-take', (a) => a.map((x) => x.title + ':' + getComputedStyle(x).visibility));
    check('"Take over" an icon, always shown', (await takes()).join('|') === 'Take over:visible|Take over:visible', await takes());
    check('… no bin in the rows', (await p.locator('#chats .chats-row .chats-delete').count()) === 0);
    const edge = await p.$eval('#chats-list > .chats-list:last-child .chats-row', (r) => ({
        take: r.getBoundingClientRect().right - r.querySelector('.chats-take').getBoundingClientRect().right,
        date: r.querySelector('.chats-take').getBoundingClientRect().left - r.querySelector('.chats-date').getBoundingClientRect().right,
    }));
    check('"Take over" at the row\'s right edge, the date just before it', edge.take < 12 && edge.date >= 0 && edge.date < 24, edge);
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
    await p.click('.chats-open[data-chat="skool~old1"] ~ .chats-take');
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
