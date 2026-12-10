// Deleting a bot, a group or a conversation: a "danger zone" dialog with what goes and what stays. A bot, a group
// and a conversation are deleted with the red button, no name to type. The backend here is one before the question
// about the working folder (folder-delete.test.mjs has the newer one): the folder is not part of it.

export default async function ({ start, check }) {
    const h = await start({
        async onSend(f, push) {
            if (f.type === 'folder_delete_check') await push({ type: 'error', machine: 'desk', request: 'folder_delete_check', message: 'unknown frame' });
        },
        bots: [
            { id: 'skool', name: 'Skool Sven', role: 'Test', avatar: '', folder: 'C:/www/skool', model: 'default', approval: 'risky', tone: '', machine: 'desk', conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }, { id: 'bb22', title: 'Notes', createdAt: '' }] },
            { id: 'cloud', name: 'Cloud Carlo', role: 'Test', avatar: '', folder: 'C:/www/cloud', model: 'default', approval: 'risky', tone: '', machine: 'desk' },
        ],
        groups: [{ id: 'team', name: 'Team', avatar: '', members: ['skool', 'cloud'], createdAt: '', updatedAt: '' }],
    });
    const p = h.page;
    const sent = (type) => h.sent.filter((f) => f.type === type);
    const dialog = () => p.evaluate(() => {
        const o = document.querySelector('.overlay.ask');
        if (!o) return null;
        return {
            title: o.querySelector('h2').textContent,
            items: [...o.querySelectorAll('li')].map((l) => l.textContent),
            notes: [...o.querySelectorAll('.danger-note')].map((n) => n.textContent),
            typed: !!o.querySelector('input'),
            action: o.querySelector('button[type=submit]').textContent,
            disabled: o.querySelector('button[type=submit]').disabled,
        };
    });

    await p.evaluate(() => state.routines.push({ id: 'r1', botId: 'skool', name: 'Nightly', cron: '0 3 * * *', prompt: 'x', enabled: true }));
    await p.evaluate(() => { openInfo('skool'); });
    await h.wait(200);
    await p.click('#info-danger button[data-action="delete"]');
    await h.wait(100);
    const bot = await dialog();
    check('bot: title and the red button named after the action', bot && bot.title === 'Delete bot “Skool Sven”?' && bot.action === 'Delete bot', bot);
    check('bot: lists what goes', bot && JSON.stringify(bot.items) === JSON.stringify(['The chat history', '2 further chats with their history', '1 routine', 'The membership in 1 team chat']), bot);
    check('bot: the working folder stays', bot && bot.notes.length === 1 && bot.notes[0] === 'The working folder C:/www/skool is not deleted.', bot);
    check('bot: no name to type, the red button ready and focused', bot && !bot.typed && !bot.disabled
        && await p.evaluate(() => document.activeElement === document.querySelector('.overlay.ask button[type=submit]')));
    await p.keyboard.press('Enter');
    await h.wait(100);
    check('bot deleted with the red button', sent('bot_delete').length === 1 && sent('bot_delete')[0].botId === 'skool' && (await dialog()) === null, sent('bot_delete'));

    await p.evaluate(() => { openGroupEditor(state.groups[0]); });
    await h.wait(200);
    await p.click('#group-actions button[data-action="group_delete"]');
    await h.wait(100);
    const group = await dialog();
    check('group: no name to type, history listed, bots stay', group && group.title === 'Delete team chat “Team”?' && group.action === 'Delete team chat' && !group.typed && !group.disabled
        && JSON.stringify(group.items) === '["The chat history"]' && group.notes[0] === 'The bots stay.', group);
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('Escape keeps the group', (await dialog()) === null && sent('group_delete').length === 0 && await p.isVisible('#group-editor'));
    await p.click('#group-actions button[data-action="group_delete"]');
    await h.wait(100);
    await p.click('.overlay.ask button[type=submit]');
    await h.wait(100);
    check('group deleted with the red button', sent('group_delete').length === 1 && sent('group_delete')[0].groupId === 'team', sent('group_delete'));

    // a conversation: no name to type; deleted from its tab's menu (the bot's page is the bot's, 2026-12-10)
    await p.evaluate(() => { closeDialog(el.info); openChat('skool~aa11'); });
    await h.wait(300);
    const tabDelete = async () => {
        await p.locator('.pane:not([hidden]) .conv-tab[data-chat="skool~aa11"]').click({ button: 'right' });
        await h.wait(150);
        await p.click('#row-menu [data-action="delete"]');
    };
    await tabDelete();
    await h.wait(100);
    const conv = await dialog();
    check('conversation: button alone, archive named as the alternative', conv && conv.title === 'Delete chat “Release”?' && !conv.typed && !conv.disabled && conv.action === 'Delete chat'
        && conv.notes[0] === "“Close the chat” keeps it among the bot's closed chats instead.", conv);
    check('conversation: a cancel button is there', await p.locator('.overlay.ask [data-cancel]').count() === 1);
    await p.click('.overlay.ask [data-cancel]');
    await h.wait(100);
    check('cancel: nothing deleted', sent('conversation_delete').length === 0);
    await tabDelete();
    await h.wait(100);
    await p.click('.overlay.ask button[type=submit]');
    await h.wait(100);
    check('conversation deleted', sent('conversation_delete').length === 1 && sent('conversation_delete')[0].chatId === 'skool~aa11', sent('conversation_delete'));
    await h.close();
}
