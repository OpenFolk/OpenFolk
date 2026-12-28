// Following the chat (#104): scrolled up to read, the view stays where it is when new things arrive (another bot's
// answer to a job, a bot's reply, the history drawn anew after a reconnect); only the user's own new message and the
// arrow down take it to the end. At the end it keeps following.
import { bot } from './harness.mjs';

const entries = Array.from({ length: 60 }, (_, i) => ({
    id: 'e' + i, role: i % 2 ? 'assistant' : 'user', from: i % 2 ? undefined : 'me', botId: i % 2 ? 'sara' : undefined,
    text: `Message ${i}: ` + 'some words to make the line long enough to wrap once or twice in a narrow pane. '.repeat(3),
    ts: new Date(Date.UTC(2026, 11, 10, 8, 0, i)).toISOString(), readAt: i % 2 ? undefined : new Date(Date.UTC(2026, 11, 10, 8, 0, i)).toISOString(),
}));

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('sara', 'Sara'), bot('max', 'Max')], history: { sara: entries } });
    const p = h.page;
    await p.setViewportSize({ width: 1200, height: 800 });
    await h.openChat('Sara');
    await h.wait(300);
    const box = '.pane:not([hidden]) [data-el=messages]';
    const pos = () => p.evaluate((s) => { const m = document.querySelector(s); return { top: Math.round(m.scrollTop), fromEnd: Math.round(m.scrollHeight - m.scrollTop - m.clientHeight) }; }, box);
    check('opened: at the end', (await pos()).fromEnd < 5, await pos());

    // the user scrolls up to read
    await p.evaluate((s) => { const m = document.querySelector(s); m.scrollTop = 400; m.dispatchEvent(new Event('scroll')); }, box);
    await h.wait(100);
    const up = await pos();
    let n = 0;
    const ts = () => new Date(Date.UTC(2026, 11, 10, 9, 0, n++)).toISOString();

    // a job's answer of another bot comes into the chat (as several do, quickly, for a bot that hands out jobs)
    for (let i = 0; i < 3; i++) await h.push({ type: 'user', machine: 'desk', chatId: 'sara', entry: { id: 'j' + i, role: 'user', from: 'max', text: 'Result of job ' + i, ts: ts() } });
    await h.wait(200);
    check('scrolled up: answers of other bots do not take it to the end', (await pos()).top === up.top, { up, now: await pos() });

    // the bot's own reply
    await h.push({ type: 'done', machine: 'desk', chatId: 'sara', botId: 'sara', entry: { id: 'a1', role: 'assistant', botId: 'sara', text: 'Done.', ts: ts() } });
    await h.wait(200);
    check('… nor the bot\'s reply', (await pos()).top === up.top, { up, now: await pos() });

    // the history once more from the machine (a reconnect asks for it again)
    await h.push({ type: 'history', machine: 'desk', chatId: 'sara', entries: [...entries, { id: 'x', role: 'user', from: 'max', text: 'One more', ts: ts() }], live: [] });
    await h.wait(200);
    check('… nor the history drawn anew', (await pos()).top === up.top, { up, now: await pos() });
    check('the arrow down shows meanwhile', await p.isVisible('.pane:not([hidden]) [data-el=to-bottom]'));

    // the arrow takes it to the end, and from there it follows again
    await p.click('.pane:not([hidden]) [data-el=to-bottom]');
    await h.wait(200);
    await h.push({ type: 'user', machine: 'desk', chatId: 'sara', entry: { id: 'j9', role: 'user', from: 'max', text: 'Late result', ts: ts() } });
    await h.wait(200);
    check('at the end: it follows new answers', (await pos()).fromEnd < 5, await pos());

    // scrolled up again, the user's own message goes to the end
    await p.evaluate((s) => { const m = document.querySelector(s); m.scrollTop = 400; m.dispatchEvent(new Event('scroll')); }, box);
    await h.wait(100);
    await h.push({ type: 'user', machine: 'desk', chatId: 'sara', entry: { id: 'm1', role: 'user', from: 'me', text: 'My own message', ts: ts(), readAt: ts() } });
    await h.wait(200);
    check('the user\'s own message takes it to the end', (await pos()).fromEnd < 5, await pos());

    // another chat and back (#123): scrolled up, the same message is on top again, also with new ones below and older
    // ones gone from the history; at the end it opens at the end
    const topMessage = () => p.evaluate((s) => {
        const m = document.querySelector(s);
        const edge = m.getBoundingClientRect().top;
        const n = [...m.querySelectorAll('[data-eid], [data-id]')].find((x) => x.getBoundingClientRect().bottom > edge);
        return { id: n.dataset.eid || n.dataset.id, offset: Math.round(n.getBoundingClientRect().top - edge) };
    }, box);
    await p.evaluate((s) => { const m = document.querySelector(s); m.scrollTop = 2000; m.dispatchEvent(new Event('scroll')); }, box);
    await h.wait(100);
    const reading = await topMessage();
    await h.openChat('Max');
    await h.wait(200);
    await h.openChat('Sara');
    await h.wait(300);
    check('back in a chat left scrolled up: the same place', JSON.stringify(await topMessage()) === JSON.stringify(reading) && (await pos()).fromEnd > 100, { reading, now: await topMessage() });
    await h.push({ type: 'history', machine: 'desk', chatId: 'sara', entries: [...entries.slice(4), { id: 'y', role: 'user', from: 'max', text: 'Newer', ts: ts() }], live: [] });
    await h.wait(200);
    check('… and when the machine\'s history starts later', JSON.stringify(await topMessage()) === JSON.stringify(reading), { reading, now: await topMessage() });
    await p.click('.pane:not([hidden]) [data-el=to-bottom]');
    await h.wait(200);
    await h.openChat('Max');
    await h.wait(200);
    await h.openChat('Sara');
    await h.wait(300);
    check('left at the end: opens at the end', (await pos()).fromEnd < 5, await pos());
    check('no errors', h.errors.length === 0, h.errors);
}
