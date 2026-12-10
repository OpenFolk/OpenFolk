// A long chat after a pause (token management, 2026-12-10, plan B3): a Claude chat whose context is large and whose
// prompt cache has run out (an hour on the subscription, five minutes on an API key) offers compacting as soon as it
// is opened, before anything is typed. Sending is never held up: without an answer the message goes out as it is. A
// short context, a recent turn and other engines offer nothing.
import { bot } from './harness.mjs';

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const entries = (min) => [
    { id: 'e1', role: 'user', text: 'Build it', ts: ago(min + 1), from: 'me' },
    { id: 'e2', role: 'assistant', text: 'Done', ts: ago(min) },
];

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('ada', 'Ada'), bot('bea', 'Bea'), bot('cid', 'Cid'), { ...bot('cody', 'Cody'), model: 'codex:gpt-6' }],
        history: { ada: entries(90), bea: entries(10), cid: entries(90), cody: entries(90) },
    });
    const p = h.page;
    await p.evaluate(() => {
        for (const id of ['ada', 'bea', 'cody']) { state.context[id] = 150000; state.contextMax[id] = 200000; }
        state.context.cid = 20000; state.contextMax.cid = 200000;
    });
    const sends = () => h.sent.filter((f) => f.type === 'send');
    const type = async (text) => {
        await p.fill('.pane:not([hidden]) [data-el=text]', text);
        await p.evaluate(() => /** @type {HTMLFormElement} */ (document.querySelector('.pane:not([hidden]) [data-el=composer]')).requestSubmit());
        await h.wait(150);
    };
    const hint = () => p.isVisible('.pane:not([hidden]) [data-el=pause-hint]');

    await h.openChat('Ada');
    await h.wait(200);
    let n = sends().length;
    check('long context, 90 minutes later: offered on opening, before typing', await hint() && sends().length === n
        && (await p.textContent('.pane:not([hidden]) [data-el=pause-hint]')).includes('Compact now'));
    await p.click('.pane:not([hidden]) [data-el=pause-hint] button[data-compact=true]');
    await h.wait(150);
    let out = sends().slice(n);
    check('"Compact now": /compact at once, the line gone', out.length === 1 && out[0].text === '/compact' && !(await hint()), out);
    await type('Go on');
    out = sends().slice(n);
    check('the message typed then: after the compaction, not asked again', out.length === 2 && out[1].text === 'Go on' && out[1].later === true && !(await hint()), out);

    // a new pause: offered again on opening; "Not needed" sends nothing, and the message goes out as it is
    await p.evaluate(() => { state.history.ada.push({ id: 'e9', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); });
    await p.evaluate(() => openChat('bea'));
    await h.wait(100);
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
    n = sends().length;
    check('offered again after a new pause', await hint());
    await p.click('.pane:not([hidden]) [data-el=pause-hint] button[data-compact=false]');
    await h.wait(100);
    await type('Plain');
    out = sends().slice(n);
    check('"Not needed": the message alone, not asked on sending', out.length === 1 && out[0].text === 'Plain' && !out[0].later && !(await hint()), out);

    // left open through a pause: offered on entering the input; not answered, sending goes out as it is
    await p.evaluate(() => { state.history.ada.push({ id: 'e10', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); });
    await p.evaluate(() => { const a = /** @type {HTMLElement} */ (document.activeElement); if (a) a.blur(); });
    await p.focus('.pane:not([hidden]) [data-el=text]');
    await h.wait(100);
    check('left open through a pause: offered on entering the input', await hint());
    n = sends().length;
    await type('Anyway');
    out = sends().slice(n);
    check('sending without answering: goes out as it is, the line gone', out.length === 1 && out[0].text === 'Anyway' && !(await hint()), out);

    // the pause began while the input was entered, the line not shown: sending is never held up
    await p.evaluate(() => { state.history.ada.push({ id: 'e11', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); });
    n = sends().length;
    await type('Again');
    out = sends().slice(n);
    check('not offered yet: sending goes straight out, nothing asked', out.length === 1 && out[0].text === 'Again' && !out[0].later && !(await hint()), out);

    // within the hour of the subscription's cache
    await p.evaluate(() => openChat('bea'));
    await h.wait(150);
    n = sends().length;
    await type('Next');
    check('10 minutes later on the subscription: straight out', !(await hint()) && sends().length === n + 1);
    // on an API key the cache lasts five minutes
    await p.evaluate(() => { state.machineSettings.desk = { settings: { claudeAuth: 'apikey' } }; state.history.bea.push({ id: 'e8', role: 'assistant', text: 'x', ts: new Date(Date.now() - 10 * 60000).toISOString() }); });
    await p.evaluate(() => openChat('cid'));
    await h.wait(100);
    await p.evaluate(() => openChat('bea'));
    await h.wait(150);
    check('10 minutes later on an API key: offered', await hint());
    await p.click('.pane:not([hidden]) [data-el=pause-hint] button[data-compact=false]');
    await h.wait(100);
    await p.evaluate(() => { delete state.machineSettings.desk; });

    await p.evaluate(() => openChat('cid'));
    await h.wait(150);
    n = sends().length;
    await type('Short one');
    check('a short context: straight out', !(await hint()) && sends().length === n + 1);

    await p.evaluate(() => { state.history.ada.push({ id: 'e7', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); });
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
    await p.click('.pane:not([hidden]) [data-el=pause-hint] button[data-compact=false]');
    await h.wait(100);
    await p.evaluate(() => { state.history.ada.push({ id: 'e12', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); });
    n = sends().length;
    await type('/compact');
    check('a slash command: straight out', !(await hint()) && sends().length === n + 1);

    await p.evaluate(() => openChat('cody'));
    await h.wait(150);
    check('another engine: nothing offered on opening', !(await hint()));
    n = sends().length;
    await type('Codex here');
    check('another engine: straight out', !(await hint()) && sends().length === n + 1);
    check('no errors', h.errors.length === 0, h.errors);
}
