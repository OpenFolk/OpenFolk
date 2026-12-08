// Phone: swiping to the right closes the chat (long or with momentum), otherwise it stays open; on the row of the
// chat's tabs, which scrolls sideways, a swipe only moves that row.
import { bot } from './harness.mjs';

const history = { pdf: Array.from({ length: 10 }, (_, i) => ({ id: 'e' + i, role: i % 2 ? 'assistant' : 'user', from: 'me', botId: 'pdf', text: `Message ${i} `.repeat(6), ts: `2026-10-08T05:${10 + i}:00Z`, readAt: `2026-10-08T05:${10 + i}:00Z` })) };

export default async function ({ start, check }) {
    // many chats of the bot: their tabs are wider than the phone and scroll sideways
    const conversations = Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, title: `A long title of chat ${i}`, createdAt: '' }));
    const h = await start({ history, bots: [bot('pdf', 'PDF', { conversations })] });
    const open = () => h.page.evaluate(() => document.getElementById('app').classList.contains('chat-open'));
    await h.openChat('PDF');
    await h.swipe(80, 450, 140, 450, 6, 60);
    check('a short, slow swipe leaves the chat open', await open());
    await h.swipe(200, 300, 210, 600, 10, 20);
    check('a vertical swipe leaves the chat open', await open());
    await h.swipe(300, 450, 60, 450, 10, 20);
    check('a swipe to the left leaves the chat open', await open());
    await h.swipe(80, 450, 330, 460, 12, 40);
    check('a long swipe closes the chat', !(await open()));
    check('cleaned up afterwards', await h.page.evaluate(() => !document.getElementById('app').classList.contains('swiping') && !document.getElementById('chat').style.transform));
    await h.openChat('PDF');
    const row = await h.page.evaluate(() => {
        const r = [...document.querySelectorAll('#chat .conv-tabs')].find((e) => e.getClientRects().length);
        if (!r) return null;
        const b = r.getBoundingClientRect();
        return { y: b.top + b.height / 2, wide: r.scrollWidth > r.clientWidth };
    });
    check('the tabs of the bot’s chats are wider than the phone', row?.wide === true, row);
    // the touch events as a phone delivers them while the row scrolls (the test browser itself would swallow the end of
    // the gesture as its own scrolling): start on a tab, move 250 px to the right, end
    await h.page.evaluate((y) => {
        const tab = document.elementFromPoint(80, y);
        const at = (x) => [new Touch({ identifier: 1, target: tab, clientX: x, clientY: y })];
        tab.dispatchEvent(new TouchEvent('touchstart', { touches: at(80), changedTouches: at(80), bubbles: true }));
        for (let x = 100; x <= 330; x += 20) tab.dispatchEvent(new TouchEvent('touchmove', { touches: at(x), changedTouches: at(x), bubbles: true }));
        tab.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: at(330), bubbles: true }));
    }, row?.y ?? 0);
    await h.wait(400);
    check('a long swipe on the row of tabs leaves the chat open', await open());
    // without pauses between the steps, so the speed is clearly above the threshold even under load; each step still
    // takes some 30 ms over CDP, so 120 px (below a third of the width: only the momentum closes it)
    await h.swipe(80, 450, 200, 455, 4, 0);
    check('a short swipe with momentum closes the chat', !(await open()));
}
