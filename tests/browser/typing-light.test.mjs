// Typing in a long chat (2027-01-01): the input grows by CSS, not by a script that lays the chat out with every key, and
// messages out of view are skipped once their size is known, without anything moving.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const ts = (i) => new Date(Date.UTC(2026, 11, 1, 8, 0, i)).toISOString();
    const history = [];
    for (let i = 0; i < 25; i++) history.push({ id: `u${i}`, role: 'user', from: 'me', text: `Question ${i}`, ts: ts(i * 2) },
        { id: `a${i}`, role: 'assistant', botId: 'max', text: `## Part ${i}\n\n${'A sentence of an answer. '.repeat(3 + (i * 7) % 40)}\n\n- one\n- two`, ts: ts(i * 2 + 1) });
    const h = await start({ bots: [bot('max', 'Max', { machine: 'desk' })], history: { max: history }, context: { viewport: { width: 1300, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } });
    const p = h.page;
    await h.openChat('Max');
    await h.wait(400);
    const box = '.messages[data-el=messages]';
    const end = () => p.$eval(box, (m) => Math.round(m.scrollHeight - m.scrollTop - m.clientHeight));
    const tops = () => p.$eval(box, (m) => [...m.children].map((n) => Math.round(n.getBoundingClientRect().top - m.getBoundingClientRect().top + m.scrollTop)));

    check('the chat opens at its end', (await end()) <= 1, await end());
    const skipped = await p.$eval(box, (m) => [...m.children].filter((n) => getComputedStyle(n).contentVisibility === 'auto').length);
    check('what was laid out is skipped out of view', skipped >= 50, skipped);
    const before = await tops();
    // the same chat with everything drawn
    const drawn = await p.addStyleTag({ content: '.messages > * { content-visibility: visible !important; }' });
    check('… and takes the room it takes when drawn', JSON.stringify(await tops()) === JSON.stringify(before));
    await drawn.evaluate((x) => x.remove());
    for (let y = 0; y < 30; y++) await p.$eval(box, (m) => { m.scrollTop -= 400; });
    await h.wait(200);
    await p.$eval(box, (m) => { m.scrollTop = 0; });
    await h.wait(200);
    check('scrolled through, every message is where it was', JSON.stringify(await tops()) === JSON.stringify(before), { before, after: await tops() });

    await p.$eval(box, (m) => { m.scrollTop = m.scrollHeight; });
    await h.wait(100);
    const marks = p.locator('.jump-marks .jump-mark');
    await marks.nth(4).click();
    await h.wait(900);
    check('a jump to an old message ends at it', await p.$eval(`${box} [data-eid=u4]`, (x) => { const d = x.getBoundingClientRect().top - x.closest('.messages').getBoundingClientRect().top; return d >= -2 && d < 60; }));

    // another width: measured anew
    await p.setViewportSize({ width: 1000, height: 800 });
    await h.wait(400);
    const narrow = await tops();
    await p.$eval(box, (m) => { m.scrollTop = 0; });
    await h.wait(150);
    for (let y = 0; y < 30; y++) await p.$eval(box, (m) => { m.scrollTop += 400; });
    await h.wait(150);
    check('after a change of the width the sizes are right again', JSON.stringify(await tops()) === JSON.stringify(narrow) && JSON.stringify(narrow) !== JSON.stringify(before));

    // ---- the input
    const field = p.locator('textarea[data-el=text]:visible').first();
    const height = () => field.evaluate((x) => x.offsetHeight);
    const one = await height();
    await field.evaluate((x) => { x.placeholder = 'a long guess for the next message '.repeat(20); });
    check('empty: one line, however long the placeholder', (await height()) === one, [one, await height()]);
    await field.click();
    await p.keyboard.type('a');
    check('a word: still one line, and no script sets the height', Math.abs((await height()) - one) <= 1 && (await field.evaluate((x) => x.style.height)) === '', [one, await height()]);
    for (let i = 0; i < 4; i++) { await p.keyboard.press('Shift+Enter'); await p.keyboard.type('b'); }
    const five = await height();
    check('five lines: the field grew', five > one * 2.5, [one, five]);
    await field.fill('line\n'.repeat(80));
    check('at most 40 % of the window', (await height()) <= 321, await height());
    await field.fill('');
    check('emptied: one line again', (await height()) === one, await height());
    check('no errors', h.errors.length === 0, h.errors);
}
