// Several conversations per bot: list, opening with title, the conversation's page, creating new ones, state per conversation, sending.
import { bot, onceDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Webstore release', createdAt: '' }] }), bot('cloud', 'Cloud Carlo')],
        history: { 'skool~aa11': [{ id: 'h1', role: 'user', from: 'me', text: 'Please prepare the release', ts: '2026-10-08T05:00:00Z', readAt: '2026-10-08T05:00:00Z' }] },
        onSend: async (f, push, z) => {
            if (f.type !== 'conversation_new') return;
            // the machine takes a moment: the app shows the new tab before
            await new Promise((r) => setTimeout(r, 400));
            z.bots[0].conversations.push({ id: 'bb22', title: '', createdAt: '' });
            await push({ type: 'bots', machine: 'desk', bots: z.bots, groups: [], states: {}, activity: {}, activeChats: {}, approvals: [] });
            await push({ type: 'conversation_created', chatId: 'skool~bb22' });
        },
    });
    const p = h.page;
    const list = () => p.evaluate(() => [...document.querySelectorAll('#chat-list li:not(.section):not(.list-new)')].map((l) => (l.classList.contains('sub') ? '↳' : '') + l.querySelector('.name').firstChild.textContent.trim()));
    // the head names the bot in every chat of it; the open conversation is the marked tab below it
    const head = () => p.evaluate(() => `${document.querySelector('.pane:not([hidden]) .conv-tab.on')?.textContent || ''} / ${document.querySelector('[data-el=chat-name]').textContent} / ${document.querySelector('[data-el=chat-sub]').textContent}`);
    check('conversation indented below its bot', (await list()).join('|') === 'Skool Sven|↳Webstore release|Cloud Carlo', await list());
    await p.locator('#chat-list li.sub').first().click();
    await h.wait(300);
    check('the head names the bot and its role, the tab the conversation', (await head()).startsWith('Webstore release / Skool Sven · Test / '), await head());
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    const top = (await p.locator('#info-actions > button').allTextContents()).slice(0, 2);
    check('the page of the conversation: neither "To the main chat" (in the tab menu now) nor "Rename chat" or "New chat"', !top.some((x) => x.startsWith('To the main chat') || x === 'Rename chat' || x === 'New chat'), top);
    const items = await p.locator('#info-switches button, #info-actions button').allTextContents();
    check('the page of the conversation: no head with title and hint, no "To the main chat"', (await p.locator('#info-switches .menu-info').count()) === 0 && !items.includes('To the main chat of Skool Sven') && !items.includes('Rename chat'), items);
    // a new chat with the "+" of the tabs (the page has no entry for it any more)
    await p.evaluate(() => closeDialog(document.getElementById('info')));
    await p.click('.pane:not([hidden]) .conv-tab.conv-new');
    await h.wait(100);
    check('a new conversation opens at once, marked, before the machine made it', await p.evaluate(() => {
        const k = document.querySelector('.pane:not([hidden]) .conv-tab.on');
        return !!k && k.textContent === 'New chat' && k.dataset.chat !== 'skool~bb22';
    }));
    await h.wait(600);
    // this machine plays an older backend that chose its own id
    check('made: the chat opened here gives way to the machine\'s one', await p.evaluate(() => {
        const tabs = [...document.querySelectorAll('.pane:not([hidden]) .conv-tab[data-chat]')];
        return tabs.filter((k) => k.textContent === 'New chat').length === 1 && document.querySelector('.pane:not([hidden]) .conv-tab.on')?.getAttribute('data-chat') === 'skool~bb22';
    }));
    check('new conversation created and opened, the page left', (await head()).startsWith('New chat') && await p.isHidden('#info'), await head());
    check('request to the bot\'s machine', h.sent.some((f) => f.type === 'conversation_new' && f.botId === 'skool' && f.machine === 'desk'));
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~bb22', state: 'thinking', chatId: 'skool~bb22', activity: 'Bash: npm test' });
    await h.wait(150);
    check('the state applies only to this conversation', (await head()).endsWith('Bash: npm test'), await head());
    await p.fill('[data-el=text]', 'Test the build');
    await p.evaluate(() => document.querySelector('[data-el=composer]').requestSubmit());
    await h.wait(100);
    const send = h.sent.find((f) => f.type === 'send');
    check('the message goes out with the chatId of the conversation', send && send.chatId === 'skool~bb22' && send.machine === 'desk', send);
    await p.click('[data-el=btn-back]');
    await h.wait(300);
    check('a running conversation takes the bot along under "Running now"', (await p.locator('#chat-list li.section').first().textContent()) === 'Running now');
    const collapse = p.locator('#chat-list .collapse');
    check('collapse button only at the bot with conversations, with count', (await collapse.count()) === 1 && (await collapse.textContent()) === '2', await collapse.count());
    await collapse.click();
    await h.wait(100);
    const closed = await list();
    check('collapsed: conversations hidden', closed.join('|') === 'Skool Sven|Cloud Carlo', closed);
    check('the chat does not open, the state is remembered', await p.evaluate(() => !document.getElementById('app').classList.contains('chat-open') && localStorage.getItem('openfolk-collapsed') === '["skool"]'));
    check('collapsed with a running conversation: dot on the button', await p.evaluate(() => document.querySelector('#chat-list .collapse').classList.contains('important')));
    await p.locator('#chat-list li', { hasText: 'Cloud Carlo' }).first().click();
    await h.wait(300);
    await p.click('[data-el=btn-back]');
    await h.wait(300);
    check('after another chat: stays collapsed', (await list()).filter((x) => x.startsWith('↳')).length === 0, await list());
    // folded, a hidden chat finished while the main chat rests: a tap on the bot goes to the finished one (2026-12-04)
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~bb22', state: 'idle', chatId: 'skool~bb22' });
    await h.push({ type: 'done', machine: 'desk', chatId: 'skool~bb22', botId: 'skool~bb22', entry: { id: 'r9', role: 'assistant', botId: 'skool', text: 'Build is green', ts: new Date().toISOString() } });
    await h.wait(200);
    await p.locator('#chat-list li', { hasText: 'Skool Sven' }).first().click();
    await h.wait(300);
    check('folded: the tap on the bot opens the finished chat, not the quiet main chat', (await head()).startsWith('New chat'), await head());
    await p.click('[data-el=btn-back]');
    await h.wait(300);
    await p.locator('#chat-list li', { hasText: 'Skool Sven' }).first().click();
    await h.wait(300);
    check('… read now: the next tap goes to the main chat', !(await head()).startsWith('New chat'), await head());
    await p.click('[data-el=btn-back]');
    await h.wait(300);
    await collapse.click();
    await h.wait(100);
    check('expanded again', (await list()).filter((x) => x.startsWith('↳')).length === 2 && await p.evaluate(() => localStorage.getItem('openfolk-collapsed') === '[]'), await list());

    // the button in the list's head folds every heading and every bot's conversations at once and unfolds them again
    const foldAll = p.locator('#btn-fold');
    check('fold-all button visible while a bot has conversations', await foldAll.isVisible());
    await foldAll.click();
    await h.wait(100);
    check('fold all: conversations hidden', (await list()).filter((x) => x.startsWith('↳')).length === 0 && await p.evaluate(() => JSON.parse(localStorage.getItem('openfolk-collapsed')).includes('skool')), await list());
    await foldAll.click();
    await h.wait(100);
    check('unfold all: conversations back', (await list()).filter((x) => x.startsWith('↳')).length === 2, await list());

    // swipe a conversation to the left: grey strip, releasing puts it into the archive without asking
    const row = () => p.evaluate(() => { const r = [...document.querySelectorAll('#chat-list li.sub')].find((l) => l.textContent.includes('Webstore release')).getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2, w: r.width }; });
    const requests = (type) => h.sent.filter((f) => f.type === type);
    const z = await row();
    await h.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: z.x + z.w - 40, y: z.y }] });
    for (let i = 1; i <= 8; i++) {
        await h.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: z.x + z.w - 40 - i * 16, y: z.y }] });
        await h.wait(20);
    }
    const strip = await p.evaluate(() => { const s = document.querySelector('.swipe-favorite'); return s ? `${s.textContent}${s.classList.contains('swipe-archive') && s.classList.contains('ready') ? ' (ready)' : ''}` : ''; });
    check('strip "Close" appears', strip === '🗄 Close (ready)', strip);
    let question = '';
    await onceDialog(p, (d) => { question = d.message(); d.dismiss(); });
    await h.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await h.wait(500);
    const a = requests('conversation_archive');
    check('releasing archives without asking, to the bot\'s machine', !question && a.length === 1 && a[0].chatId === 'skool~aa11' && a[0].on === true && a[0].machine === 'desk', a);
    check('nothing deleted, no favorite', requests('conversation_delete').length === 0 && requests('favorite').length === 0);
    check('row gone from the overview, chat stays closed', !(await list()).includes('↳Webstore release') && await p.evaluate(() => !document.getElementById('app').classList.contains('chat-open')), await list());
    check('collapse button counts only the remaining ones', (await p.locator('#chat-list .collapse').textContent()) === '1');
    // a bot list sent before the archiving reached the machine: the conversation does not pop up again
    await h.push({ type: 'bots', machine: 'desk', bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Webstore release', createdAt: '' }, { id: 'bb22', title: '', createdAt: '' }] }), bot('cloud', 'Cloud Carlo')], groups: [], states: {}, activity: {}, activeChats: {}, approvals: [] });
    await h.wait(150);
    check('an older bot list does not bring the archived conversation back', !(await list()).includes('↳Webstore release'), await list());

    // bring it back via the panel "Chats" (wish of the user, 2026-11-30: no entry in the menu any more)
    await p.locator('#chat-list li[data-chat="skool"]').click();
    await h.wait(300);
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    check('the bot page has no entry for the earlier chats any more', (await p.locator('#info-actions [data-action="archive"]').count()) === 0);
    // the chats are a panel of their own again since 2026-12-28
    await p.click('#side-tabs [data-side=chats]');
    await h.wait(200);
    const rows = (await p.locator('#chats-list .chats-title').allTextContents()).slice(0, 3);
    check('the panel "Chats" lists the main chat and the open one, then the closed one', await p.isVisible('#chats')
        && rows.length === 3 && rows[0] === 'Main chat' && rows[1] === 'New chat' && rows[2].startsWith('Webstore release')
        && (await p.locator('#chats-list .chats-section').allTextContents()).slice(0, 2).join('|') === 'Active chats (2)|Closed chats (1)', rows);
    // no "New chat" below the block (wish of the user, 2026-12-17): the "+" beside the chat's tabs starts one
    check('… and no "New chat" below it', (await p.locator('#chats .btn', { hasText: 'New chat' }).count()) === 0);
    // a tap only unfolds its last message; "Take over" brings it back (wish of the user, 2026-12-03)
    await p.locator('#chats-list .chats-row', { hasText: 'Webstore release' }).hover();
    await p.locator('#chats-list .chats-row', { hasText: 'Webstore release' }).locator('.chats-take').click();
    await h.wait(300);
    const b = requests('conversation_archive');
    check('"Take over" brings it back and opens it', b.length === 2 && b[1].on === false && (await head()).startsWith('Webstore release'), await head());
    await p.click('[data-el=btn-back]');
    await h.wait(300);
    check('in the overview again', (await list()).includes('↳Webstore release'), await list());

    // rename with a long press (with the mouse: right click), only for conversations
    const rowItems = () => p.locator('#row-menu button').allTextContents();
    await p.locator('#chat-list li[data-chat="skool"]').click({ button: 'right' });
    check('bot row: no rename, no "Edit bot" (the page holds its settings)', !(await rowItems()).includes('Rename chat') && !(await rowItems()).includes('Edit bot'), await rowItems());
    await p.locator('#row-menu button', { hasText: 'Info, routines' }).click();
    await h.wait(200);
    check('"Info, routines" opens the bot page with its settings', await p.isVisible('#info-edit #editor-name') && (await p.inputValue('#editor-name')) === 'Skool Sven', await p.inputValue('#editor-name'));
    await p.click('#info .panel-top [data-page-back]');
    await h.wait(200);
    await p.locator('#chat-list li[data-chat="skool~aa11"]').click({ button: 'right' });
    check('conversation: rename and edit the bot offered', (await rowItems()).includes('Rename chat') && (await rowItems()).includes('Edit bot'), await rowItems());
    await p.locator('#row-menu button', { hasText: 'Rename chat' }).click();
    await h.wait(100);
    const field = await p.evaluate(() => {
        const f = document.getElementById('text-input');
        return { open: !document.getElementById('text-dialog').hidden, value: f.value, focus: document.activeElement === f, from: f.selectionStart, to: f.selectionEnd };
    });
    check('dialog with the previous title, focused and fully selected', field.open && field.value === 'Webstore release' && field.focus && field.from === 0 && field.to === field.value.length, field);
    await p.keyboard.type('  Release 3.2  ');
    await p.keyboard.press('Enter');
    await h.wait(200);
    const u = requests('conversation_rename');
    check('new title trimmed to the bot\'s machine', u.length === 1 && u[0].chatId === 'skool~aa11' && u[0].title === 'Release 3.2' && u[0].machine === 'desk', u);
    check('the overview shows the new title right away, menu and dialog closed', (await list()).includes('↳Release 3.2')
        && await p.evaluate(() => document.getElementById('row-menu').hidden && document.getElementById('text-dialog').hidden), await list());
    await p.locator('#chat-list li[data-chat="skool~aa11"]').click({ button: 'right' });
    await p.locator('#row-menu button', { hasText: 'Rename chat' }).click();
    check('renaming: no Save button, it saves by itself', !(await p.isVisible('#text-submit')));
    await p.keyboard.type('Kept');
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('closing right after typing saves the new name', requests('conversation_rename').length === 2 && requests('conversation_rename').at(-1).title === 'Kept' && await p.evaluate(() => document.getElementById('text-dialog').hidden), requests('conversation_rename').at(-1));

    // the x of a conversation's tab closes it to the archive; the main chat has none
    await h.openChat('Skool Sven');
    await h.wait(200);
    check('the tab of every conversation has an x, the main chat none', await p.evaluate(() => {
        const tabs = [...document.querySelectorAll('.pane:not([hidden]) .conv-tab[data-chat]')];
        return tabs.length > 1 && !tabs[0].querySelector('.conv-close') && tabs.slice(1).every((k) => k.querySelector('.conv-close'));
    }));
    // on the phone the x is hidden (the tab's long press closes it there); its click is what is tested here
    await p.$eval('.pane:not([hidden]) .conv-tab[data-chat="skool~bb22"] .conv-close', (x) => /** @type {HTMLElement} */ (x).click());
    await h.wait(200);
    const byX = requests('conversation_archive').at(-1);
    check('the x archives the conversation, its tab goes', byX && byX.chatId === 'skool~bb22' && byX.on === true && !(await p.$('.pane:not([hidden]) .conv-tab[data-chat="skool~bb22"]')), byX);
}
