// A single further chat on another machine (chat_move): chosen at the machine chip of the composer, "Only this chat" by
// default. What belongs to the chat goes to its machine from then on, the main chat and the bot stay where they are;
// files, terminal and changes of the chat show the folder there.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const T = (n) => `2026-12-01T10:00:0${n}.000Z`;
    const conv = (id, title, more = {}) => ({ id, title, createdAt: T(0), ...more });
    const willi = bot('willi', 'Willi', { machine: 'desk', folder: 'C:/www/agents/windows', conversations: [conv('aaa', 'Printer'), conv('ttt', 'Task', { task: '#1' })] });
    const frame = (machine, more = {}) => ({ type: 'bots', machine, bots: [willi], groups: [], states: {}, activity: {}, activeChats: {}, approvals: [], ...more });
    let refuse = false;
    const h = await start({
        online: ['desk', 'office'], bots: [willi],
        async onSend(f, push) {
            if (f.type !== 'chat_move') return;
            if (refuse) { await push({ type: 'chat_moved', machine: f.machine, chatId: f.chatId, ok: false, message: 'No repository.' }); return; }
            await push({ type: 'chat_moved', machine: f.machine, chatId: f.chatId, ok: true, folder: 'D:/bots/windows' });
            await push(frame(f.machine, { chatHomes: [{ id: f.chatId, machine: f.machine === 'desk' ? '' : f.machine, updatedAt: new Date().toISOString() }], guestFolders: f.machine === 'office' ? { willi: 'D:/bots/windows' } : {} }));
        },
    });
    const p = h.page;
    const PANE = '.pane:not([hidden]) ';
    const dialogs = [];
    let accept = true;
    await onDialog(p, (d) => { dialogs.push(d.message()); return accept ? d.accept() : d.dismiss(); });
    const caps = (machine, chatMove) => h.push({ type: 'machine_capabilities', machine, shutdown: false, shutdownSeconds: 0, cancelShutdown: false, autologon: false, ...(chatMove ? { chatMove } : {}) });
    const open = (id) => p.evaluate((x) => { closeAllMenus(); openChat(x); }, id).then(() => h.wait(150));
    const chip = () => p.textContent(PANE + '[data-el=chat-machine]');
    const menu = async () => { if (await p.isHidden(PANE + '[data-el=header-menu]')) { await p.click(PANE + '[data-el=chat-machine]'); await h.wait(100); } };
    const pick = async (name) => { await menu(); await p.locator(PANE + '[data-el=header-menu] .machine-switch .chip', { hasText: name }).click(); await h.wait(250); };
    const moves = () => h.sent.filter((f) => f.type === 'chat_move');
    const last = (type) => h.sent.findLast((f) => f.type === type);
    const write = async (text) => { await p.fill(PANE + '[data-el=text]', text); await p.click(PANE + '[data-el=btn-send]'); await h.wait(150); };

    // The main chat and a chat of the bot's tasks: only the whole bot, as before
    await open('willi');
    await menu();
    check('main chat: no choice of what moves', await p.locator(PANE + '.machine-scope').count() === 0);
    await open('willi~ttt');
    await menu();
    check('the chat of a task: neither', await p.locator(PANE + '.machine-scope').count() === 0);

    await open('willi~aaa');
    await menu();
    check('further chat: "Only this chat" is chosen', (await p.locator(PANE + '.machine-scope .chip.on').allTextContents()).join() === 'Only this chat');
    await pick('OFFICE');
    check('a backend from before: said, nothing sent', moves().length === 0 && /too old/.test(dialogs.at(-1) || ''), dialogs);
    await caps('desk', true);
    await caps('office', true);

    // Open files stay behind: asked with their number
    await h.push({ type: 'git_status', machine: 'desk', status: { willi: [{ path: '', name: 'windows', branch: 'main', files: [{ path: 'a.ps1', status: ' M' }, { path: 'b.ps1', status: ' M' }], more: 0, ahead: 0, behind: 0 }] } });
    accept = false;
    await pick('OFFICE');
    check('open changes are named before, "no" leaves the chat', moves().length === 0 && /2 files/.test(dialogs.at(-1) || ''), dialogs.at(-1));
    accept = true;
    refuse = true;
    await pick('OFFICE');
    check('refused by the machine: the reason shows, the chat stays', dialogs.at(-1) === 'No repository.' && (await chip()) === 'DESK', dialogs.at(-1));
    refuse = false;
    await pick('OFFICE');
    check('the new machine is asked to take the chat', moves().at(-1)?.machine === 'office' && moves().at(-1)?.chatId === 'willi~aaa' && !h.sent.some((f) => f.type === 'bot_move'), moves().at(-1));
    check('the chip names its machine', (await chip()) === 'OFFICE', await chip());
    check('its tab too', (await p.locator(PANE + '.conv-tab[data-chat="willi~aaa"] .machine-badge').allTextContents()).join() === 'OFFICE');

    // What belongs to the chat goes there; the main chat stays
    await write('hello there');
    check('a message goes to the chat\'s machine', last('send').machine === 'office', last('send'));
    await p.evaluate(() => openFiles('willi~aaa'));
    await h.wait(150);
    check('its files: the folder on that machine', last('files_list').machine === 'office' && (await p.textContent('#files-folder')) === 'D:/bots/windows', await p.textContent('#files-folder'));
    await p.evaluate(async () => (await import('./js/terminal.js')).openTerminal('willi~aaa'));
    await p.fill('#terminal-input', 'dir');
    await p.click('#terminal-run');
    const run = last('terminal_run');
    await h.push({ type: 'terminal_output', machine: 'office', botId: 'willi', id: run?.id, text: 'over there' });
    await h.push({ type: 'terminal_done', machine: 'office', botId: 'willi', id: run?.id, code: 0, cwd: 'D:/bots/windows' });
    await h.wait(150);
    check('its terminal runs there and shows the output', run?.machine === 'office' && (await p.textContent('#terminal-out')).includes('over there'), run);
    await p.evaluate(async () => (await import('./js/terminal.js')).openTerminal('willi'));
    await h.wait(100);
    check('the main chat has a terminal of its own', !(await p.textContent('#terminal-out')).includes('over there'));
    await p.evaluate(() => openBotChanges('willi~aaa'));
    await h.wait(100);
    check('its open changes are asked there', last('git_changes').machine === 'office');
    await h.push({ type: 'git_changes', machine: 'desk', botId: 'willi', repos: [{ path: '', name: 'wrong', branch: 'main', files: [{ path: 'x', status: ' M' }], more: 0, ahead: 0, behind: 0 }] });
    await h.push({ type: 'git_changes', machine: 'office', botId: 'willi', repos: [{ path: '', name: 'right', branch: 'main', files: [{ path: 'y', status: ' M' }], more: 0, ahead: 0, behind: 0 }] });
    await h.wait(100);
    const changes = await p.textContent('#changes-list');
    check('an answer of the bot\'s machine does not land in them', changes.includes('right') && !changes.includes('wrong'), changes);
    await p.evaluate(() => closeChanges());
    await open('willi');
    await write('and here');
    check('the main chat still goes to the bot\'s machine', last('send').machine === 'desk' && (await chip()) === 'DESK', last('send'));

    // An older list from the other machine does not undo the move
    await h.push(frame('desk', { chatHomes: [{ id: 'willi~aaa', machine: '', updatedAt: T(1) }] }));
    await open('willi~aaa');
    check('an older entry of the other machine changes nothing', (await chip()) === 'OFFICE');

    // Its machine asleep: the chat says so; going on elsewhere means without its session
    await h.push({ type: 'agents', online: ['desk'] });
    // past the grace a short reconnect gets (chat.js almostOnline)
    await p.evaluate(() => { state.goneSince = {}; renderHeaders(); });
    await h.wait(200);
    check('its machine off: the chat says which one', (await p.isVisible(PANE + '[data-el=sleep]')) && (await p.textContent(PANE + '[data-el=sleep]')).includes('OFFICE'), await p.textContent(PANE + '[data-el=sleep]'));
    await pick('DESK');
    check('fetched back without the session, after asking', /asleep/.test(dialogs.at(-1) || '') && moves().at(-1)?.machine === 'desk' && moves().at(-1)?.leave === true && await p.evaluate(() => machineOfChat('willi~aaa')) === 'desk', [dialogs.at(-1), moves().at(-1)]);

    // The whole bot, from the same menu
    await h.push({ type: 'agents', online: ['desk', 'office'] });
    await menu();
    await p.locator(PANE + '.machine-scope .chip', { hasText: 'Whole bot' }).click();
    const n = moves().length;
    await pick('OFFICE');
    check('"Whole bot" moves the bot as before', moves().length === n && (h.sent.some((f) => f.type === 'bot_move') || (await p.isVisible('#editor'))));
    await h.close();
}
