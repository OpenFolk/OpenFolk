// The bot's page holds what the chat's ⋮ menu did: open changes with commit and push (message in the app's text
// dialog), the backend's restart in the row of its repo, entries that keep the page open (favorite, a declined
// restart) or leave it. A group's header opens its editor with search, favorite and delete.
import { bot, onDialog } from './harness.mjs';

const SKOOL = { name: 'skool', path: '', branch: 'main', ahead: 0, behind: 0, files: [{ status: ' M', path: 'src/a.ts' }], more: 0 };
const ZETA = { name: 'zeta', path: 'zeta', branch: 'main', ahead: 2, behind: 0, files: [], more: 0 };

export default async function ({ start, check }) {
    let repos = [SKOOL, ZETA];
    const h = await start({
        bots: [bot('skool', 'Skool Sven'), bot('pdf', 'PDF-Reader')],
        groups: [{ id: 'team', name: 'Team', avatar: '', members: ['skool', 'pdf'], createdAt: '', updatedAt: '' }],
        onSend: async (f, push) => {
            if (f.type === 'git_changes') await push({ type: 'git_changes', machine: 'desk', botId: f.botId, repos });
        },
    });
    const p = h.page;
    const buttons = () => p.$$eval('#changes-list .git-list .git-button', (k) => k.map((x) => x.textContent + (x.disabled ? '!' : '')));
    let dialog = null;
    let accept = true;
    await onDialog(p, (d) => { dialog = { kind: d.type(), text: d.message() }; return accept ? d.accept() : d.dismiss(); });

    await h.openChat('Skool Sven');
    await p.evaluate(() => window.openBotChanges(window.activePane().chatId));
    await h.wait(200);
    check('the page lists the open changes with commit & push and push', JSON.stringify(await buttons()) === '["Commit & push","Push"]', await buttons());
    // a changed file is a button: it opens in the bot's files
    await p.click('#changes-list .git-open');
    await h.wait(200);
    const read = h.sent.find((f) => f.type === 'file_read');
    check('a click on a changed file opens it in the files', read && read.botId === 'skool' && read.path === 'src/a.ts', read);
    await p.evaluate(() => { closeGitPage(); window.openBotChanges(window.activePane().chatId); });
    await h.wait(200);
    check('no heading and no count in the panel, the repos right away', (await p.locator('#changes-list .menu-info strong').count()) === 0 && !(await p.textContent('#changes-list')).includes('2 of 2 repos'));

    // commit & push: the message in the app's text dialog, the page stays below it
    await p.locator('#changes-list .git-list .git-button', { hasText: 'Commit' }).click();
    await h.wait(100);
    check('message asked in the text dialog with a suggestion', await p.isVisible('#text-dialog') && (await p.inputValue('#text-input')) === 'Update a.ts' && (await p.textContent('#text-title')) === 'skool' && dialog === null);
    await p.fill('#text-input', 'Fix the parser');
    await p.click('#text-submit');
    await h.wait(100);
    const commit = h.sent.find((f) => f.type === 'git_commit');
    check('git_commit with repo and message to the bot\'s machine', commit && commit.botId === 'skool' && commit.path === '' && commit.message === 'Fix the parser' && commit.machine === 'desk', commit);
    check('meanwhile "running …", the page still open', JSON.stringify(await buttons()) === '["running …!","Push!"]' && await p.isVisible('#changes'), await buttons());
    repos = [ZETA];
    await h.push({ type: 'git_commit', machine: 'desk', botId: 'skool', path: '', ok: true, message: 'skool: commit abc1234, pushed' });
    await h.push({ type: 'git_changes', machine: 'desk', botId: 'skool', repos });
    await h.wait(100);
    check('result on the page, list new', (await p.textContent('#changes-list .git-message')) === 'skool: commit abc1234, pushed' && JSON.stringify(await buttons()) === '["Push"]', await buttons());
    await p.locator('#changes-list .git-list .git-button', { hasText: 'Push' }).click();
    await h.wait(100);
    const push = h.sent.findLast((f) => f.type === 'git_commit');
    check('push asks to confirm, then goes out without a message', dialog && dialog.kind === 'confirm' && push.path === 'zeta' && push.message === '', { dialog, push });
    await h.push({ type: 'git_commit', machine: 'desk', botId: 'skool', path: 'zeta', ok: true, message: 'zeta: pushed' });
    await h.wait(100);

    // entries that keep the page: favorite redraws it; "Clear context" clears without a question and can be undone
    await p.click('#changes [data-page-back]');
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    await p.click('#info-actions button[data-action="favorite"]');
    await h.wait(100);
    check('favorite: the page stays and shows the new state', await p.isVisible('#info') && (await p.textContent('#info-actions button[data-action="favorite"]')) === 'Remove from favorites');
    await p.click('#info-actions button[data-action="mute"]');
    await h.wait(100);
    const mute = h.sent.findLast((f) => f.type === 'mute');
    check('mute: sent for the bot, the page stays and shows the new state', mute && mute.chatId === 'skool' && mute.on === true && await p.isVisible('#info')
        && (await p.textContent('#info-actions button[data-action="mute"]')) === 'Notify again', mute);
    // the context and "Clear context" live in the composer's ring now (wish of the user, 2026-12-02), not on the page
    await h.push({ type: 'context', machine: 'desk', botId: 'skool', tokens: 5000 });
    await h.wait(100);
    check('the page shows no context', !((await p.textContent('#info-switches')) || '').includes('Context'));
    await p.click('#info [data-page-back]');
    await h.wait(100);
    accept = false;
    await p.click('.pane:not([hidden]) [data-el=context-ring]');
    await h.wait(100);
    await p.click('.pane:not([hidden]) [data-el=header-menu] [data-action="restart"]');
    await h.wait(100);
    // no question (wish of the user, 2026-12-04): cleared at once, to the bot's machine, with "Undo" in the message
    const cleared = h.sent.find((f) => f.type === 'restart');
    check('"Clear context" asks nothing and goes to the machine', cleared && cleared.chatId === 'skool' && cleared.machine === 'desk', cleared);
    // the machine writes "Context cleared" into the chat; "Undo" stands right there, no toast over the composer
    // (wish of the user, 2026-12-05)
    check('… no toast over the composer', await p.isHidden('#toast'));
    await h.push({ type: 'user', machine: 'desk', chatId: 'skool', entry: { id: 'ev-clear', role: 'event', text: 'Context cleared, new session started', undo: 'restart', ts: new Date().toISOString() } });
    await h.wait(150);
    const undoButton = '.pane:not([hidden]) .event .event-undo';
    check('… the chat shows the event with "Undo"', await p.isVisible(undoButton) && (await p.textContent(undoButton)) === 'Undo');
    await p.click(undoButton);
    await h.wait(100);
    const undo = h.sent.find((f) => f.type === 'restart_undo');
    check('"Undo" asks the same machine for the old session, the button goes', undo && undo.chatId === 'skool' && undo.machine === 'desk' && await p.isHidden(undoButton), undo);
    await h.push({ type: 'user', machine: 'desk', chatId: 'skool', entry: { id: 'ev-clear2', role: 'event', text: 'Context cleared, new session started', undo: 'restart', ts: new Date().toISOString() } });
    await h.push({ type: 'user', machine: 'desk', chatId: 'skool', entry: { id: 'u-after', role: 'user', text: 'Next question', ts: new Date().toISOString() } });
    await h.wait(150);
    check('anything after it in the chat: no "Undo" any more', await p.isHidden(undoButton));
    await p.evaluate(() => openTitlePage());
    await h.wait(100);

    // the main chat into a conversation: the first entry, asked first, then to the bot's machine; no "New chat" on the
    // page (the "+" of the tabs does that)
    const top = (await p.locator('#info-actions > button[data-action]').evaluateAll((k) => k.map((x) => x.dataset.action)));
    check('"Move to a conversation" first, no "New chat"', top[0] === 'main_to_conversation' && !top.includes('conversation_new'), top);
    await p.click('#info-actions button[data-action="main_to_conversation"]');
    await h.wait(100);
    check('move declined: nothing sent, the page stays', !h.sent.some((f) => f.type === 'main_to_conversation') && await p.isVisible('#info'));
    accept = true;
    dialog = null;
    await p.click('#info-actions button[data-action="main_to_conversation"]');
    await h.wait(200);
    const move = h.sent.find((f) => f.type === 'main_to_conversation');
    check('move confirmed: to the bot\'s machine, back in the chat', dialog && dialog.kind === 'confirm' && move && move.botId === 'skool' && move.machine === 'desk' && !(await p.isVisible('#info')), { dialog, move });
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    await p.click('#info [data-page-back]');
    await h.wait(100);

    // the bot's repo is the backend and its code is outdated: the restart button sits in the repo's row
    repos = [Object.assign({}, SKOOL, { backend: true })];
    await h.push({ type: 'backend_status', machine: 'desk', since: new Date().toISOString(), changed: ['local/src/agent.ts'] });
    await h.wait(100);
    await p.evaluate(() => window.openBotChanges(window.activePane().chatId));
    await h.wait(200);
    check('restart next to commit & push in the backend\'s row', JSON.stringify(await buttons()) === '["Commit & push","Restart"]' && (await p.locator('#changes-list .backend-hint').count()) === 0, await buttons());
    await p.click('#changes-list .git-restart');
    await h.wait(100);
    const restart = h.sent.find((f) => f.type === 'backend_restart');
    check('the button requests the restart from the machine', restart && restart.machine === 'desk', restart);
    await h.push({ type: 'backend_status', machine: 'desk', since: new Date().toISOString(), changed: [] });
    await h.wait(100);
    check('after the restart: only commit & push', JSON.stringify(await buttons()) === '["Commit & push"]', await buttons());
    // the backend's repo clean: a hint with the button above the list
    repos = [Object.assign({}, SKOOL, { backend: true, files: [] })];
    await h.push({ type: 'backend_status', machine: 'desk', since: new Date().toISOString(), changed: ['local/src/agent.ts'] });
    await p.click('#changes [data-page-back]');
    await h.wait(100);
    await p.evaluate(() => window.openBotChanges(window.activePane().chatId));
    await h.wait(200);
    check('a hint with the restart button instead', (await p.locator('#changes-list .backend-hint .git-button').textContent()) === 'Restart');
    // a bot whose repos are not the backend's: no restart, that concerns only the backend's own bot
    repos = [SKOOL];
    await p.click('#changes [data-page-back]');
    await h.wait(100);
    await p.evaluate(() => window.openBotChanges(window.activePane().chatId));
    await h.wait(200);
    check('another bot of the machine: no restart hint', (await p.locator('#changes-list .backend-hint').count()) === 0 && JSON.stringify(await buttons()) === '["Commit & push"]', await buttons());
    await p.click('#changes [data-page-back]');
    await p.click('[data-el=btn-back]');
    await h.wait(300);

    // a group: the header opens its editor with search, favorite and delete
    await h.openChat('Team');
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    const entries = await p.locator('#group-actions button[data-action]').evaluateAll((k) => k.map((x) => x.dataset.action));
    check('group: the editor with its entries', await p.isVisible('#group-editor') && await p.isVisible('#group-actions') && entries.join() === 'favorite,mute,group_delete', entries);
    await p.click('#group-actions button[data-action="favorite"]');
    await h.wait(100);
    const fav = h.sent.findLast((f) => f.type === 'favorite');
    check('group favorite: sent for the group, the editor stays and shows the new state', fav && fav.chatId === 'g:team' && fav.on === true && await p.isVisible('#group-editor')
        && (await p.textContent('#group-actions button[data-action="favorite"]')) === 'Remove from favorites', fav);
    // the dialogs are answered by onDialog above: decline this one and read what it asked
    dialog = null;
    accept = false;
    await p.click('#group-actions button[data-action="group_delete"]');
    await h.wait(200);
    accept = true;
    check('delete group asks first, naming the group', dialog && dialog.text.startsWith('Delete team chat “Team”?'), dialog);
    check('declined, the editor stays', await p.isVisible('#group-editor') && await p.locator('.overlay.ask').count() === 0 && !h.sent.some((f) => f.type === 'group_delete'));
    if (await p.isHidden('#group-editor')) { await p.evaluate(() => openTitlePage()); await h.wait(200); }
    await p.keyboard.press('Escape');
    await h.wait(100);
    await p.click('.pane:not([hidden]) [data-el=chat-find]');
    await h.wait(200);
    const chat = await p.evaluate(() => window.activePane().chatId);
    check('the search button in the head opens the group\'s chat search', await p.isVisible('[data-el=chat-search]') && chat === 'g:team', chat);
    check('no page errors', h.errors.length === 0, h.errors);
}
