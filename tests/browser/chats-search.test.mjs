// The panel "Chats" of the column: a search on top finds a chat by its title, the open ones and the closed ones; Enter
// opens the first one found, another bot starts unfiltered.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [
            bot('skool', 'Skool Sven', { conversations: [
                { id: 'aa11', title: 'Release 3.2', createdAt: '' },
                { id: 'bb22', title: 'Docs', createdAt: '' },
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
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    await p.click('#side-tabs [data-side="chats"]');
    await h.wait(200);
    const rows = () => p.locator('#chats-list .chats-title').allTextContents();
    check('the search field on top, all chats below', await p.isVisible('#chats-search') && (await rows()).length === 5, await rows());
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

    // a closed chat: no bin in the row, unfolded a button at the bottom deletes it for good, after asking
    // (wish of the user, 2026-12-12; the panel, not pinned, gave way to the chat)
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    await p.click('#side-tabs [data-side="chats"]');
    await h.wait(200);
    await p.fill('#chats-search', '');
    await h.wait(100);
    await p.hover('#chats-list .chats-row:has(.chats-open.closed)');
    check('no bin in any row, not even on hover', (await p.locator('#chats-list .chats-row .chats-delete').count()) === 0);
    await p.click('#chats-list .chats-open.closed');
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

    // the panel lies over the list now: switch with the app's own calls
    await p.evaluate(() => { closeDialog(document.getElementById('chats')); openChat('pdf'); });
    await h.wait(200);
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    await p.evaluate(() => document.querySelector('#side-tabs [data-side="chats"]').click());
    await h.wait(200);
    check('another bot: the search starts empty', (await p.inputValue('#chats-search')) === '' && (await rows()).join('|') === 'Main chat', await rows());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
