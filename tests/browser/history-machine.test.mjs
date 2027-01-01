// A bot's chat loads its history from the machine the bot runs on: that one marks its messages read, a copy on another
// machine may still have them unread and the queue would show long done messages as waiting.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ online: ['desk', 'laptop'], bots: [bot('anna', 'Anna', { machine: 'laptop', conversations: [{ id: 'aa11', title: 'Side', createdAt: '' }] })] });
    const p = h.page;
    const asked = (chatId) => h.sent.filter((f) => f.type === 'history' && f.chatId === chatId && f.limit !== 1).map((f) => f.machine ?? '-');
    await p.evaluate(() => openChat('anna'));
    await h.wait(200);
    check('the main chat: from the bot\'s machine', asked('anna').at(-1) === 'laptop', asked('anna'));
    await p.evaluate(() => openChat('anna~aa11'));
    await h.wait(200);
    check('a further chat of the bot too', asked('anna~aa11').at(-1) === 'laptop', asked('anna~aa11'));
    check('no errors', h.errors.length === 0, h.errors);
}
