// A conversation left without a word in it goes away (its machine deletes it); one with a message, a draft or a
// running job stays, and so does the main chat.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'New conversation', createdAt: '' }, { id: 'bb22', title: 'Docs', createdAt: '' }] })],
        history: { 'skool~bb22': [{ id: 'm1', role: 'user', text: 'Hello', ts: '2026-11-28T10:00:00.000Z' }] },
    });
    const p = h.page;
    await p.setViewportSize({ width: 390, height: 844 });
    const deleted = () => h.sent.filter((f) => f.type === 'conversation_delete').map((f) => f.chatId);

    await p.evaluate(() => openChat('skool~bb22'));
    await h.wait(300);
    await p.click('.pane:not([hidden]) [data-el=btn-back]');
    await h.wait(200);
    check('a conversation with a message stays', deleted().length === 0, deleted());

    await p.evaluate(() => openChat('skool~aa11'));
    await h.wait(300);
    await p.fill('.pane:not([hidden]) [data-el=text]', 'Half a thought');
    await p.click('.pane:not([hidden]) [data-el=btn-back]');
    await h.wait(200);
    check('an empty one with a draft stays', deleted().length === 0, deleted());

    await p.evaluate(() => openChat('skool~aa11'));
    await h.wait(300);
    await p.fill('.pane:not([hidden]) [data-el=text]', '');
    await p.click('.pane:not([hidden]) [data-el=btn-back]');
    await h.wait(200);
    check('left empty: its machine deletes it', deleted().join() === 'skool~aa11', deleted());

    await p.evaluate(() => openChat('skool'));
    await h.wait(300);
    await p.evaluate(() => openChat('skool~bb22'));
    await h.wait(200);
    check('the main chat is never deleted', deleted().join() === 'skool~aa11', deleted());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
