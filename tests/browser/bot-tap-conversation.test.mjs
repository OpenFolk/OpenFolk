// A tap on a bot whose main chat is quiet goes to the conversation where something happens (#73): first one finished
// and unread, else one working; while the main chat works or has something unread, the tap stays with the main chat.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('sven', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }, { id: 'bb22', title: 'Tests', createdAt: '' }] }), bot('cloud', 'Cloud Carlo')],
    });
    const p = h.page;
    const opened = () => p.evaluate(() => activePane().chatId);
    const tapBot = async () => {
        await p.click('[data-el=btn-back]').catch(() => undefined);
        await h.wait(300);
        await p.locator('#chat-list li[data-chat="sven"]').click();
        await h.wait(300);
        return opened();
    };
    const done = async (chatId, id) => {
        await h.push({ type: 'state', machine: 'desk', botId: chatId, state: 'idle', chatId });
        await h.push({ type: 'done', machine: 'desk', chatId, botId: chatId, entry: { id, role: 'assistant', botId: 'sven', text: 'Finished', ts: new Date().toISOString() } });
        await h.wait(200);
    };

    check('nothing going on anywhere: the main chat', (await tapBot()) === 'sven', await opened());

    await h.push({ type: 'state', machine: 'desk', botId: 'sven~bb22', state: 'thinking', chatId: 'sven~bb22', activity: 'Bash: npm test' });
    await h.wait(200);
    check('quiet main chat, a conversation working: that conversation', (await tapBot()) === 'sven~bb22', await opened());
    await p.locator('.pane:not([hidden]) .conv-tab[data-chat="sven"]').click();
    await h.wait(300);
    check('… its tab bar leads to the main chat with one tap', (await opened()) === 'sven', await opened());

    await done('sven~aa11', 'r1');
    check('quiet main chat, one finished and unread, one working: the finished one', (await tapBot()) === 'sven~aa11', await opened());
    check('… read now: the working one again', (await tapBot()) === 'sven~bb22', await opened());

    await done('sven', 'r2');
    await done('sven~aa11', 'r3');
    check('something unread in the main chat: the main chat', (await tapBot()) === 'sven', await opened());

    await h.push({ type: 'state', machine: 'desk', botId: 'sven', state: 'thinking', chatId: 'sven', activity: 'Read: README.md' });
    await h.wait(200);
    check('the main chat working: the main chat, though a conversation is unread', (await tapBot()) === 'sven', await opened());
    check('… and the main chat\'s tab leads to the conversations with one tap', await p.locator('.pane:not([hidden]) .conv-tab[data-chat="sven~aa11"]').isVisible());
    await p.locator('.pane:not([hidden]) .conv-tab[data-chat="sven~aa11"]').click();
    await h.wait(300);
    check('the tab opens the finished conversation', (await opened()) === 'sven~aa11', await opened());
}
