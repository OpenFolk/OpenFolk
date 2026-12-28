// Chats without a message for two weeks (wish of the user, 2026-12-23): marked in the panel "Chats", an
// order that puts them first, and one button that closes them after asking. Flagged, fresh and shown ones stay.
import { bot } from './harness.mjs';

const ago = (days) => new Date(Date.now() - days * 86_400_000 - 60_000).toISOString();

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('sven', 'Sven', { createdAt: ago(200), conversations: [
            { id: 'aa11', title: 'Fresh', createdAt: ago(3) },
            { id: 'bb22', title: 'Old', createdAt: ago(20) },
            { id: 'cc33', title: 'Older', createdAt: ago(40) },
            { id: 'dd44', title: 'Old, flagged', createdAt: ago(50) },
            { id: 'ee55', title: 'No time known', createdAt: '' },
        ] })],
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.openChat('Sven');
    await p.evaluate(() => { toggleFlag('sven~dd44'); openChatsPanel('sven'); });
    await h.wait(250);
    const quiet = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#chats-list .chats-open:not(.closed)')].map((k) => [k.dataset.chat, k.querySelector('.chats-chip.quiet')?.textContent || ''])));
    const q = await quiet();
    check('quiet chats say for how long, the others nothing', q['sven~bb22'] === 'quiet for 20 days' && q['sven~cc33'] === 'quiet for 40 days'
        && !q.sven && !q['sven~aa11'] && !q['sven~dd44'] && !q['sven~ee55'], q);

    await p.selectOption('#chats-sort', 'quiet');
    await h.wait(100);
    const order = await p.evaluate(() => [...document.querySelectorAll('#chats-list .chats-open:not(.closed)')].map((k) => k.dataset.chat));
    check('order "Longest inactive": the main chat, then the oldest first', order.indexOf('sven') === 0 && order.indexOf('sven~cc33') < order.indexOf('sven~bb22') && order.indexOf('sven~bb22') < order.indexOf('sven~aa11'), order);

    const button = '#chats-list .chats-close-quiet';
    check('one button for all of them', (await p.textContent(button)) === 'Close 2 inactive chats');
    await p.click(button);
    await h.wait(150);
    const archived = () => h.sent.filter((f) => f.type === 'conversation_archive' && f.on).map((f) => f.chatId).sort().join('|');
    check('asks first', await p.isVisible('.overlay.ask') && archived() === '');
    await p.click('.overlay.ask button[type=submit]');
    await h.wait(250);
    check('confirmed: exactly the quiet ones are closed', archived() === 'sven~bb22|sven~cc33', archived());
    check('the button is gone', (await p.locator(button).count()) === 0);
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
