// Read and unread by hand: a message's menu marks its chat unread again (it moves up in the list, the dot stays while it
// is open); the list's menu does the same both ways; a tap on the unread dot in the list reads the chat without
// opening it.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const ts = (m) => `2026-11-30T10:${String(m).padStart(2, '0')}:00Z`;
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna')],
        history: {
            pdf: [{ id: 'p1', role: 'assistant', botId: 'pdf', text: 'Old answer', ts: ts(1) }],
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Newer answer', ts: ts(5) }],
        },
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(300);
    const order = () => p.evaluate(() => [...document.querySelectorAll('#chat-list > li[data-chat]')].map((li) => li.dataset.chat + (li.querySelector('.dot.new') ? '•' : '')));
    // read both first
    await h.openChat('Anna');
    await h.openChat('PDF');
    await h.wait(300);
    check('both read', !(await order()).some((x) => x.endsWith('•')), await order());

    await p.click('.bubble[data-eid="p1"] .more');
    await p.locator('#message-menu button', { hasText: 'Mark as unread' }).click();
    await h.wait(300);
    const after = await order();
    check('the message menu marks the open chat unread: its dot shows and it moves up', after[0] === 'pdf•', after);
    // the changes go out bundled after a moment
    await h.wait(800);
    const seen = h.sent.findLast((f) => f.type === 'seen');
    check('the machines hear of it', seen && seen.state.pdf && seen.state.pdf.unread === true, seen);

    await p.click('#chat-list li[data-chat="pdf"] .dot.new');
    await h.wait(300);
    check('a tap on the dot reads it, the chat is not opened anew', !(await order()).includes('pdf•') && await p.evaluate(() => activePane().chatId === 'pdf'), await order());

    await p.locator('#chat-list li[data-chat="anna"]').click({ button: 'right' });
    await p.locator('#row-menu button', { hasText: 'Mark as unread' }).click();
    await h.wait(300);
    check('the list\'s menu marks a chat unread', (await order()).includes('anna•'), await order());
    await p.locator('#chat-list li[data-chat="anna"]').click({ button: 'right' });
    await p.locator('#row-menu button', { hasText: 'Mark as read' }).click();
    await h.wait(300);
    check('… and read again', !(await order()).includes('anna•') && await p.evaluate(() => activePane().chatId === 'pdf'), await order());

    // a read chat shows a light dot in the list; a tap marks it unread without opening it
    check('read: a light dot in the row', await p.isVisible('#chat-list li[data-chat="anna"] .dot.read'));
    await p.click('#chat-list li[data-chat="anna"] .dot.read');
    await h.wait(300);
    check('a tap on the light dot marks it unread, the open chat stays', (await order()).includes('anna•') && await p.evaluate(() => activePane().chatId === 'pdf'), await order());
    // the head of the open chat: the same dot, both ways
    const head = '.pane:not([hidden]) [data-el=chat-read]';
    const headDot = () => p.$eval(`${head} .dot`, (d) => d.className);
    check('the head of the open chat: a light dot', (await headDot()) === 'dot read', await headDot());
    await p.click(head);
    await h.wait(300);
    check('a tap in the head marks the chat unread: orange there and in the list', (await headDot()) === 'dot new' && (await order()).includes('pdf•'), [await headDot(), await order()]);
    await p.click(head);
    await h.wait(300);
    check('… and read again', (await headDot()) === 'dot read' && !(await order()).includes('pdf•'), [await headDot(), await order()]);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
