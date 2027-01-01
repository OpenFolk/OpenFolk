// Deleting an own message that the bot has read: in the message's menu after a question, to the bot's machine; the
// answer takes the message and its text in replies off the page. Not offered on what others wrote.
import { bot, onDialog } from './harness.mjs';

const ts = (n) => `2027-01-01T09:0${n}:00Z`;

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna')],
        history: { anna: [
            { id: 'u1', role: 'user', from: 'me', text: 'token sk-123', ts: ts(0), readAt: ts(1) },
            { id: 'a1', role: 'assistant', botId: 'anna', text: 'Noted', ts: ts(2) },
            { id: 'u2', role: 'user', from: 'me', text: 'see above', ts: ts(3), readAt: ts(4), replyTo: { id: 'u1', from: 'me', text: 'token sk-123' } },
        ] },
        onSend: async (f, _push, _z, reply) => {
            if (f.type === 'message_delete') await reply({ type: 'deleted', machine: 'desk', chatId: f.chatId, entryId: f.entryId });
        },
    });
    const p = h.page;
    await p.evaluate(() => window.openChat('anna'));
    await h.wait(300);
    const menu = async (id) => {
        await p.evaluate((eid) => document.querySelector(`[data-eid="${eid}"]`)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 200 })), id);
        await h.wait(100);
        return p.locator('#message-menu button').allTextContents();
    };
    const answer = await menu('a1');
    check('not offered on a bot\'s answer', answer.length > 0 && !answer.some((x) => x.includes('Delete message')), answer);
    const own = await menu('u1');
    check('offered on the own message', own.some((x) => x.includes('Delete message')), own);

    let asked = '';
    await onDialog(p, async (d) => { asked = d.message(); await d.dismiss(); });
    await p.locator('#message-menu button', { hasText: 'Delete message' }).click();
    await h.wait(200);
    check('asks first and says what stays', asked.includes('already read') && !h.sent.some((f) => f.type === 'message_delete'), asked);
    await onDialog(p, (d) => d.accept());
    await menu('u1');
    await p.locator('#message-menu button', { hasText: 'Delete message' }).click();
    await h.wait(300);
    const frame = h.sent.find((f) => f.type === 'message_delete');
    check('goes to the backend', frame?.chatId === 'anna' && frame.entryId === 'u1', frame);
    const text = await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=messages]')?.textContent || '');
    check('gone from the chat and from the quote, the rest stays', !text.includes('sk-123') && text.includes('see above') && text.includes('Noted'), text);
}
