// A bot's chat shows its main chat and its conversations as tabs at the top: a tap switches the pane, "+" asks the
// bot's machine for a new conversation, a dot marks a tab that works or has something unread. No tabs without
// conversations, in a group or a person's chat.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [
            bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }, { id: 'bb22', title: 'Docs', createdAt: '' }] }),
            bot('pdf', 'PDF-Reader'),
        ],
    });
    const p = h.page;
    const tabs = () => p.evaluate(() => {
        const nav = document.querySelector('.pane:not([hidden]) [data-el=conv-tabs]');
        return nav && !nav.hidden ? [...nav.querySelectorAll('.conv-tab')].map((k) => k.textContent + (k.classList.contains('on') ? '*' : '') + (k.querySelector('.conv-dot:not(.quiet)') ? '•' : '')) : null;
    });
    const open = () => p.evaluate(() => activePane().chatId);

    await h.openChat('PDF-Reader');
    check('a bot without conversations: the tabs with the main chat and "+"', JSON.stringify(await tabs()) === JSON.stringify(['Main chat*', '+']), await tabs());
    await p.evaluate(() => openChat('skool'));
    await h.wait(200);
    check('main chat, then the conversations in their order, then "+"', (await tabs())?.join('|') === 'Main chat*|Release|Docs|+', await tabs());
    const box = await p.locator('.pane:not([hidden]) [data-el=conv-tabs]').boundingBox();
    const head = await p.locator('.pane:not([hidden]) header.bar').boundingBox();
    check('the tabs sit right below the header', box && head && Math.abs(box.y - (head.y + head.height)) <= 2, { box, head });

    await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Docs' }).click();
    await h.wait(200);
    check('a tap on a tab opens that conversation in the pane', (await open()) === 'skool~bb22' && (await tabs())?.join('|') === 'Main chat|Release|Docs*|+', [await open(), await tabs()]);

    await h.push({ type: 'state', machine: 'desk', botId: 'skool~aa11', state: 'thinking', chatId: 'skool~aa11' });
    await h.wait(150);
    check('a working conversation: a dot on its tab', (await tabs())?.includes('Release•'), await tabs());

    await p.locator('.pane:not([hidden]) .conv-tab.conv-new').click();
    await h.wait(100);
    const made = h.sent.findLast((f) => f.type === 'conversation_new');
    check('"+" asks for a new conversation of the bot', made?.botId === 'skool', made);

    await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Main chat' }).click();
    await h.wait(200);
    check('back to the main chat', (await open()) === 'skool', await open());

    // A long press on a conversation's tab: its menu; the tap that ends it opens nothing. "Rename" makes the name a
    // field right in the tab, no dialog
    const menuItems = () => p.evaluate(() => { const m = document.getElementById('row-menu'); return m.hidden ? null : [...m.querySelectorAll('[data-action]')].map((b) => b.dataset.action); });
    const tb = await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Docs' }).boundingBox();
    await h.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 }] });
    await h.wait(700);
    await h.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await h.wait(200);
    check('long press on the last tab: to the main chat, rename, close, close all (nothing to its right)', (await menuItems())?.join('|') === 'main|rename|close|close-all' && (await open()) === 'skool', [await menuItems(), await open()]);
    await p.locator('#row-menu [data-action=rename]').click();
    await h.wait(100);
    const TAB = '.pane:not([hidden]) .conv-tab[data-chat="skool~bb22"]';
    check('rename: the name becomes a field in the tab, no dialog', await p.isVisible(`${TAB} input.conv-rename`) && (await p.inputValue(`${TAB} input.conv-rename`)) === 'Docs'
        && await p.evaluate(() => document.getElementById('text-dialog').hidden && document.getElementById('row-menu').hidden));
    await p.keyboard.press('Control+A');
    await p.keyboard.type('Documentation');
    await p.keyboard.press('Enter');
    await h.wait(200);
    const renamed = h.sent.findLast((f) => f.type === 'conversation_rename');
    check('… renamed: sent and shown on the tab', renamed?.chatId === 'skool~bb22' && renamed.title === 'Documentation' && (await tabs())?.some((x) => x.startsWith('Documentation')), [renamed, await tabs()]);
    await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Main chat' }).click({ button: 'right' });
    await h.wait(150);
    check('right click on the main chat: only closing the others', (await menuItems())?.join('|') === 'close-right|close-all', await menuItems());
    await p.keyboard.press('Escape');
    await p.mouse.click(5, 5);
    await p.locator('.pane:not([hidden]) .conv-tab', { hasText: 'Release' }).click({ button: 'right' });
    await h.wait(150);
    check('right click on the first conversation: all five entries', (await menuItems())?.join('|') === 'main|rename|close|close-right|close-all', await menuItems());
    await p.keyboard.press('Escape');
    await p.mouse.click(5, 5);
    await h.wait(100);
    // the order follows the chats like the list: a working one first, the main chat stays in front
    const names = async () => (await tabs()).map((x) => x.replace(/[*•]/g, ''));
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~aa11', state: 'idle' });
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~bb22', state: 'thinking', chatId: 'skool~bb22' });
    await h.wait(200);
    check('a working conversation moves to the front, after the main chat', (await names()).slice(0, 2).join('|') === 'Main chat|Documentation', await names());
    await h.push({ type: 'state', machine: 'desk', botId: 'skool~bb22', state: 'idle' });
    await h.push({ type: 'done', machine: 'desk', chatId: 'skool~aa11', botId: 'skool~aa11', entry: { id: 'r1', role: 'assistant', botId: 'skool', text: 'Done', ts: new Date().toISOString() } });
    await h.wait(200);
    check('finished with something new: in front of the rest', (await names()).slice(0, 2).join('|') === 'Main chat|Release', await names());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
