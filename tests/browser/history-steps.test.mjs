// A chat opens with its last 60 messages (2027-01-01: drawing the last 200 at once held up a phone at every opening);
// scrolling to the top of them brings the older ones in steps, the place on screen stays, and what a chat reached is
// asked for again when it is drawn anew. A chat with fewer messages asks once.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const ts = (i) => new Date(Date.UTC(2026, 11, 1, 8, 0, i)).toISOString();
    const long = Array.from({ length: 300 }, (_, i) => (i % 2
        ? { id: `a${i}`, role: 'assistant', botId: 'long', text: `Answer ${i}\n\nwith a second paragraph so that it has some height.`, ts: ts(i) }
        : { id: `u${i}`, role: 'user', text: `Question ${i}`, ts: ts(i), readAt: ts(i) }));
    const short = long.slice(0, 10).map((e) => ({ ...e, id: `s-${e.id}`, botId: 'short' }));
    const h = await start({ bots: [bot('long', 'Long', { machine: 'desk' }), bot('short', 'Short', { machine: 'desk' })], history: { long, short } });
    const p = h.page;
    const asked = (chat) => h.sent.filter((f) => f.type === 'history' && f.chatId === chat && f.limit !== 1).map((f) => f.limit ?? 'all').join();
    const shown = () => p.evaluate(() => document.querySelectorAll('.pane:not([hidden]) .messages .bubble[data-eid], .pane:not([hidden]) .messages .bubble[data-id]').length);
    const first = () => p.evaluate(() => (document.querySelector('.pane:not([hidden]) .messages .bubble')?.textContent ?? '').slice(0, 12));

    await h.openChat('Long');
    await h.wait(300);
    check('opening asks for the last 60 messages and shows them, at the end', asked('long') === '60' && (await shown()) === 60 && (await first()).startsWith('Question 240')
        && (await p.evaluate(() => { const m = document.querySelector('.pane:not([hidden]) .messages'); return m.scrollHeight - m.scrollTop - m.clientHeight < 5; })), { asked: asked('long'), shown: await shown(), first: await first() });

    // to the top: the older ones come, and the message that was on top of the screen stays where it was
    const place = () => p.evaluate(() => {
        const m = document.querySelector('.pane:not([hidden]) .messages');
        const edge = m.getBoundingClientRect().top;
        const b = [...m.querySelectorAll('.bubble')].find((x) => x.getBoundingClientRect().bottom > edge);
        return { text: b.textContent.slice(0, 12), top: Math.round(b.getBoundingClientRect().top - edge) };
    });
    await p.evaluate(() => { document.querySelector('.pane:not([hidden]) .messages').scrollTop = 0; });
    const before = await place();
    await h.wait(600);
    const after = await p.evaluate((text) => {
        const m = document.querySelector('.pane:not([hidden]) .messages');
        const b = [...m.querySelectorAll('.bubble')].find((x) => x.textContent.startsWith(text));
        return { text, top: Math.round(b.getBoundingClientRect().top - m.getBoundingClientRect().top) };
    }, before.text);
    check('scrolled to the top: the next step is asked for and shown', asked('long') === '60,200' && (await shown()) === 200 && (await first()).startsWith('Question 100'), { asked: asked('long'), shown: await shown() });
    check('… the message on top of the screen stays in its place', Math.abs(after.top - before.top) <= 2, { before, after });

    await p.evaluate(() => { document.querySelector('.pane:not([hidden]) .messages').scrollTop = 0; });
    await h.wait(600);
    check('to the top again: the rest', asked('long') === '60,200,1000' && (await shown()) === 300 && (await first()).startsWith('Question 0'), { asked: asked('long'), shown: await shown() });
    await p.evaluate(() => { const m = document.querySelector('.pane:not([hidden]) .messages'); m.scrollTop = 200; m.scrollTop = 0; });
    await h.wait(500);
    check('all of the chat is here: nothing more is asked for', asked('long') === '60,200,1000', asked('long'));

    // the other chat and back: the chat is asked for as far as it had come
    await p.evaluate(() => window.openChat('short'));
    await h.wait(500);
    check('a chat with few messages asks once and shows them all', asked('short') === '60' && (await shown()) === 10, { asked: asked('short'), shown: await shown() });
    await p.evaluate(() => window.openChat('long'));
    await h.wait(500);
    check('back in the long chat: asked for as far as it had come, all shown', asked('long') === '60,200,1000,1000' && (await shown()) === 300, { asked: asked('long'), shown: await shown() });
    check('no errors', h.errors.length === 0, h.errors);
}
