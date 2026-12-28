// The jump marks at the left edge of a chat: one per own message (no routine, no other bot), dark for the turns on
// screen, a preview on mouse-over, a click brings the message to the top. None with one message or on a phone.
import { bot } from './harness.mjs';

const ts = (i) => new Date(Date.UTC(2026, 11, 10, 8, 0, i)).toISOString();
const entries = Array.from({ length: 24 }, (_, i) => (i % 2
    ? { id: 'e' + i, role: 'assistant', botId: 'sara', text: `Answer ${i}: ` + 'some words to make it long. '.repeat(40), ts: ts(i) }
    : { id: 'e' + i, role: 'user', from: 'me', text: `Question ${i}`, ts: ts(i), readAt: ts(i) }));
entries.splice(4, 0, { id: 'r', role: 'user', from: 'routine:daily', text: 'Routine prompt', ts: ts(3) });
entries.splice(4, 0, { id: 'j', role: 'user', from: 'max', text: 'Job result', ts: ts(3) });

export default async function ({ start, check }) {
    const h = await start({ context: { isMobile: false, hasTouch: false }, bots: [bot('sara', 'Sara'), bot('max', 'Max')], history: { sara: entries, max: [entries[0], entries[1]] } });
    const p = h.page;
    p.setDefaultTimeout(5000);
    await p.setViewportSize({ width: 1200, height: 800 });
    await h.openChat('Sara');
    await h.wait(300);
    const pane = '.pane:not([hidden])';
    const marks = () => p.evaluate((s) => [...document.querySelectorAll(`${s} .jump-mark`)].map((m) => m.classList.contains('on')), pane);
    let on = await marks();
    check('one mark per own message', on.length === 12, on);
    check('at the end: the last is dark, the first not', on[11] && !on[0], on);

    await p.hover(`${pane} .jump-mark:nth-child(3)`);
    const preview = await p.innerText(`${pane} .jump-preview`);
    check('mouse-over: the message and its answer', preview.includes('Question 4') && preview.includes('Answer 5'), preview);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-light.png` });

    await p.click(`${pane} .jump-mark:nth-child(3)`);
    await h.wait(200);
    const from = await p.evaluate((s) => Math.round(document.querySelector(`${s} [data-eid=e4]`).getBoundingClientRect().top - document.querySelector(`${s} [data-el=messages]`).getBoundingClientRect().top), pane);
    check('a click brings the message to the top', from >= 0 && from < 40, from);
    on = await marks();
    check('… its mark is dark, the earlier and the last are not', on[2] && !on[0] && !on[11], on);
    check('… and the arrow down shows', await p.isVisible(`${pane} [data-el=to-bottom]`));

    await p.mouse.move(700, 400);
    check('the pointer gone: no preview', !(await p.isVisible(`${pane} .jump-preview`)));

    await h.push({ type: 'user', machine: 'desk', chatId: 'sara', entry: { id: 'n1', role: 'user', from: 'me', text: 'New one', ts: ts(50), readAt: ts(50) } });
    await h.wait(200);
    on = await marks();
    check('a new message gets its mark', on.length === 13 && on[12], on);

    // far more messages than fit: the rail stays within the chat and shows the current mark
    const many = Array.from({ length: 300 }, (_, i) => ({ id: 'm' + i, role: 'user', from: 'me', text: 'Message ' + i, ts: ts(100 + i), readAt: ts(100 + i) }));
    await h.push({ type: 'history', machine: 'desk', chatId: 'sara', entries: many, live: [] });
    await h.wait(300);
    const rail = await p.evaluate((s) => {
        const box = document.querySelector(`${s} .jump-marks`).getBoundingClientRect();
        const chat = document.querySelector(`${s} [data-el=messages]`).getBoundingClientRect();
        const dark = [...document.querySelectorAll(`${s} .jump-mark.on`)].map((m) => m.getBoundingClientRect());
        return { inside: box.top >= chat.top && box.bottom <= chat.bottom, seen: dark.some((r) => r.top >= box.top && r.bottom <= box.bottom + 1) };
    }, pane);
    check('300 messages: the rail stays in the chat, the dark marks in view', rail.inside && rail.seen, rail);

    await h.openChat('Max');
    await h.wait(300);
    check('one own message: no marks', !(await p.isVisible(`${pane} .jump-marks`)));

    await h.openChat('Sara');
    await p.setViewportSize({ width: 390, height: 800 });
    await h.wait(300);
    check('phone width: no marks', !(await p.isVisible(`${pane} .jump-marks`)));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
