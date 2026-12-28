// The panel "Chats" of the column (wish of the user, 2026-12-28; from 2026-12-17 a block of the bot's page): a tab of its
// own right after the bot's, the search behind the head's magnifier, the order above the cards; a card per chat with its state as chips. The search finds a chat by
// its title, the open ones and the closed ones; Enter opens the first one found, another bot starts unfiltered.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [
            bot('skool', 'Skool Sven', { conversations: [
                { id: 'aa11', title: 'Release 3.2', createdAt: '2026-12-01T10:00:00Z' },
                { id: 'bb22', title: 'Docs', createdAt: '2026-12-05T10:00:00Z' },
                { id: 'cc33', title: 'Old release notes', createdAt: '', archived: '2026-11-01T10:00:00Z' },
                { id: 'dd44', title: 'Old plan', createdAt: '', archived: '2026-10-01T10:00:00Z' },
            ] }),
            bot('pdf', 'PDF-Reader'),
        ],
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(200);
    await h.openChat('Skool');
    const page = async () => { await p.evaluate(() => openChatsPanel('skool')); await h.wait(250); };
    await p.evaluate(() => openTitlePage());
    await h.wait(250);
    check('no chats on the bot\'s page any more', (await p.locator('#info #chats-list').count()) === 0);
    const views = await p.$$eval('#side-tabs [data-side]:not([hidden])', (n) => n.map((b) => b.dataset.side));
    check('the tab "Chats" stands right after the bot\'s', views.slice(0, 3).join() === 'info,chats,files', views);
    await p.click('#side-tabs [data-side=chats]');
    await h.wait(250);
    check('its tab opens the panel and is marked', await p.isVisible('#chats') && await p.isHidden('#info') && await p.$eval('#side-tabs [data-side=chats]', (b) => b.classList.contains('on')));
    const rows = () => p.locator('#chats-list .chats-title').allTextContents();
    const open = () => p.locator('#chats-list .chats-list:first-of-type .chats-title').allTextContents();
    check('the order and the head\'s magnifier, the field hidden, every chat below',
        await p.isVisible('#chats-sort') && await p.isVisible('#side-find') && await p.isHidden('#chats-search') && (await rows()).length === 5, await rows());
    check('no "New chat" below the list (2026-12-17)', (await p.locator('#chats .btn', { hasText: 'New chat' }).count()) === 0);

    // the state as chips: unread, flagged; the closed ones say so
    await p.evaluate(() => { toggleUnread('skool~aa11'); toggleFlag('skool~bb22'); });
    await h.wait(150);
    const chips = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#chats-list .chats-open')].map((k) => [k.dataset.chat, [...k.querySelectorAll('.chats-chip')].map((c) => c.textContent).join(',')])));
    check('chips: unread, flagged, closed', chips['skool~aa11'] === 'unread' && chips['skool~bb22'] === 'flagged' && chips['skool~cc33'] === 'closed' && chips.skool === '', chips);

    // the order: by name, the newest first; the main chat stays on top of the open ones; kept on the device
    await p.selectOption('#chats-sort', 'name');
    await h.wait(100);
    check('by name, the main chat on top', (await open()).join('|') === 'Main chat|Docs|Release 3.2', await open());
    await p.selectOption('#chats-sort', 'created');
    await h.wait(100);
    check('the newest first', (await open()).join('|') === 'Main chat|Docs|Release 3.2', await open());
    check('the order is kept on the device', await p.evaluate(() => localStorage.getItem('openfolk-chats-sort')) === 'created');

    await p.click('#side-find');
    await h.wait(100);
    check('the magnifier shows the field and focuses it', await p.isVisible('#chats-search') && await p.evaluate(() => document.activeElement?.id === 'chats-search'));
    await p.fill('#chats-search', 'release');
    await h.wait(100);
    check('typing filters open and closed chats by title', (await rows()).join('|') === 'Release 3.2|Old release notes', await rows());
    await p.fill('#chats-search', 'nothing like it');
    await h.wait(100);
    check('no hit: says so', (await rows()).length === 0 && (await p.textContent('#chats-list')) === 'No chat found.');
    await p.fill('#chats-search', 'docs');
    await p.press('#chats-search', 'Enter');
    await h.wait(200);
    check('Enter opens the first chat found', (await p.evaluate(() => activePane().chatId)) === 'skool~bb22');

    // a closed chat: no bin in the card, unfolded a button at the bottom deletes it for good, after asking
    await page();
    await h.wait(100);
    await p.hover('#chats-list .chats-row:has(.chats-open.closed)');
    check('no bin in any card, not even on hover', (await p.locator('#chats-list .chats-row .chats-delete').count()) === 0);
    await p.click('#chats-list .chats-open[data-chat="skool~cc33"]');
    await h.wait(150);
    const bin = '#chats-list .chats-unfold .chats-delete';
    check('… unfolded: a button with its label below the text', ((await p.textContent(bin)) || '').trim() === 'Delete permanently');
    await p.click(bin);
    await h.wait(150);
    check('asks first, nothing sent yet', await p.isVisible('.overlay.ask') && !h.sent.some((f) => f.type === 'conversation_delete'));
    await p.click('.overlay.ask button[type=submit]');
    await h.wait(150);
    const del = h.sent.find((f) => f.type === 'conversation_delete');
    check('confirmed: deleted on the bot\'s machine', del && del.chatId === 'skool~cc33', del);
    // "Continue" beside the bin opens a closed chat again (wish of the user, 2026-12-12)
    await p.click('#chats-list .chats-open[data-chat="skool~dd44"]');
    await h.wait(150);
    await p.click('#chats-list .chats-row:has([data-chat="skool~dd44"]) + .chats-unfold .chats-resume');
    await h.wait(150);
    check('… "Continue" opens the chat again', h.sent.some((f) => f.type === 'conversation_archive' && f.chatId === 'skool~dd44' && f.on === false), h.sent.filter((f) => f.chatId === 'skool~dd44').map((f) => f.type));

    // another bot: the panel starts without a search
    await page();
    await p.click('#side-find');
    await p.fill('#chats-search', 'docs');
    await p.evaluate(() => closeDialog(document.getElementById('chats')));
    await h.openChat('PDF');
    await p.evaluate(() => openChatsPanel('pdf'));
    await h.wait(250);
    check('another bot: the search starts empty and hidden', (await p.inputValue('#chats-search')) === '' && await p.isHidden('#chats-search') && (await rows()).join('|') === 'Main chat', await rows());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
