// The menu of a chat's tab (right click): close this chat, the chats to its right, or all chats; the main chat stays.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'One', createdAt: '' }, { id: 'bb22', title: 'Two', createdAt: '' }, { id: 'cc33', title: 'Three', createdAt: '' }, { id: 'dd44', title: 'Four', createdAt: '' }] })],
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(200);
    await h.openChat('Skool');
    await h.wait(200);
    const tabs = () => p.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) .conv-tab[data-chat]')].map((k) => k.dataset.chat));
    const closed = () => h.sent.filter((f) => f.type === 'conversation_archive' && f.on).map((f) => f.chatId);
    const menu = async (chat, action) => {
        await p.locator(`.pane:not([hidden]) .conv-tab[data-chat="${chat}"]`).click({ button: 'right' });
        await h.wait(150);
        await p.locator(`#row-menu [data-action="${action}"]`).click();
        await h.wait(250);
    };
    check('the tabs in their order', (await tabs()).join('|') === 'skool|skool~aa11|skool~bb22|skool~cc33|skool~dd44', await tabs());

    // no "To the main chat" any more: its tab stands left of the others (wish of the user, 2026-12-10)
    await p.locator('.pane:not([hidden]) .conv-tab[data-chat="skool~cc33"]').click({ button: 'right' });
    await h.wait(150);
    check('no "To the main chat" in the menu', !(await p.$('#row-menu [data-action="main"]')));
    await p.keyboard.press('Escape');
    await p.mouse.click(700, 500);
    await h.wait(150);
    await menu('skool~bb22', 'close');
    check('close: only that chat goes', closed().join('|') === 'skool~bb22' && (await tabs()).join('|') === 'skool|skool~aa11|skool~cc33|skool~dd44', [closed(), await tabs()]);

    await menu('skool~aa11', 'close-right');
    check('close the chats to the right: the ones after it go, it stays', closed().slice(1).sort().join('|') === 'skool~cc33|skool~dd44' && (await tabs()).join('|') === 'skool|skool~aa11', [closed(), await tabs()]);

    await menu('skool', 'close-all');
    check('close all: every chat goes, the main chat stays', closed().at(-1) === 'skool~aa11' && (await tabs()).join('|') === 'skool' && (await p.evaluate(() => activePane().chatId)) === 'skool', [closed(), await tabs()]);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
