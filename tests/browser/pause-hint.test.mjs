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
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    let n = sends().length;
    check('long context, 90 minutes later: offered on opening, before typing', await hint() && sends().length === n
        && (await p.textContent('.pane:not([hidden]) [data-el=pause-hint]')).includes('Compact'));
    const tip = await p.getAttribute('.pane:not([hidden]) [data-el=pause-hint] .pause-hint-text', 'title');
    check('the conditions with the chat\'s figures as its tooltip', !!tip && tip.includes('from 100,000 tokens (set under Setup › Bots)') && tip.includes('Now: 150,000 of 200,000 tokens (75 %)') && tip.includes('60 minutes on the subscription') && /Last message 9\d minutes ago/.test(tip), tip);
    await p.click('.pane:not([hidden]) [data-el=pause-hint] button[data-action=compact]');
    await h.wait(150);
    let out = sends().slice(n);
    check('"Compact": /compact at once, the line gone', out.length === 1 && out[0].text === '/compact' && !(await hint()), out);
    await type('Go on');
    out = sends().slice(n);
    check('the message typed then: after the compaction, not asked again', out.length === 2 && out[1].text === 'Go on' && out[1].later === true && !(await hint()), out);

    // the ring's tooltip says how long the prompt cache lasts (wish of the user, 2026-12-17), reckoned anew on pointing
    const ringTip = async () => {
        await p.mouse.move(0, 0);
        await p.hover('.pane:not([hidden]) [data-el=context-ring]');
        return p.getAttribute('.pane:not([hidden]) [data-el=context-ring]', 'title');
    };
    const goneTip = await ringTip();
    check('the ring\'s tooltip: the cache ran out, since when', !!goneTip && goneTip.includes('75%') && /Prompt cache ran out (29|30) min\. ago/.test(goneTip), goneTip);
    await p.evaluate(() => openChat('bea'));
    await h.wait(150);
    const leftTip = await ringTip();
    // an end after midnight is told with its date
    const today = new Date(Date.now() + 50 * 60_000).toDateString() === new Date().toDateString();
    const until = today ? /Prompt cache active for (50|51) more min\. \(until \d\d:\d\d/ : /Prompt cache active for (50|51) more min\. \(until \d+\/\d+ \d\d:\d\d/;
    check('… still active: the minutes left and until when', !!leftTip && until.test(leftTip), leftTip);
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);

    // a new pause: offered again on opening; not answered, the message goes out as it is
    await p.evaluate(() => { state.history.ada.push({ id: 'e9', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); });
    await p.evaluate(() => openChat('bea'));
    await h.wait(100);
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
    n = sends().length;
    check('offered again after a new pause', await hint());
    await type('Plain');
    out = sends().slice(n);
    check('not answered: the message alone, not asked on sending', out.length === 1 && out[0].text === 'Plain' && !out[0].later && !(await hint()), out);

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
    await p.evaluate(() => { delete state.machineSettings.desk; });

    await p.evaluate(() => openChat('cid'));
    await h.wait(150);
    n = sends().length;
    await type('Short one');
    check('a short context: straight out', !(await hint()) && sends().length === n + 1);

    await p.evaluate(() => { state.history.ada.push({ id: 'e7', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); });
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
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
    // the threshold is a setting of the account: tokens only, no share of the window (a 1M window at 11 % = 110k)
    await p.evaluate(() => { state.context.ada = 110000; state.contextMax.ada = 1000000; state.settings = { ...state.settings, pauseHintTokens: 200000 }; state.history.ada.push({ id: 'e15', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); });
    await p.evaluate(() => openChat('cid'));
    await h.wait(100);
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
    check('below the threshold set (110k < 200k): nothing offered', !(await hint()));
    await p.evaluate(() => { state.settings.pauseHintTokens = 50000; openChat('cid'); });
    await h.wait(100);
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
    const tip2 = await p.getAttribute('.pane:not([hidden]) [data-el=pause-hint] .pause-hint-text', 'title');
    check('above a lower threshold: offered, the tooltip names it', await hint() && !!tip2 && tip2.includes('from 50,000 tokens'), tip2);
    await p.evaluate(() => { state.settings.pauseHintTokens = 0; state.context.ada = 900000; state.history.ada.push({ id: 'e16', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); openChat('cid'); });
    await h.wait(100);
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
    check('"Never": not offered even at 900k', !(await hint()));

    // the setting in Setup › Bots: a choice of thresholds, saved on choosing
    await p.evaluate(() => { state.settings.pauseHintTokens = 100000; renderSettings(); });
    const opts = await p.$$eval('#settings-pause-hint option', (os) => os.map((o) => o.textContent));
    const n2 = h.sent.length;
    await p.evaluate(() => { const s = /** @type {HTMLSelectElement} */ (document.getElementById('settings-pause-hint')); s.value = '300000'; s.dispatchEvent(new Event('change')); });
    await h.wait(100);
    const saved = h.sent.slice(n2).find((f) => f.type === 'shared_settings' || (f.settings && 'pauseHintTokens' in f.settings));
    check('the setting: Never and thresholds, choosing one saves it', opts[0] === 'Never' && opts.includes('from 100,000 tokens') && !!saved && JSON.stringify(saved).includes('300000'), { opts, sent: h.sent.slice(n2) });
    // the chat goes on from elsewhere (its own message arrives, typed on another device): the line goes at once
    await p.evaluate(() => { state.settings.pauseHintTokens = 100000; state.history.ada.push({ id: 'e13', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); });
    await p.evaluate(() => openChat('cid'));
    await h.wait(100);
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
    const before = await hint();
    h.push({ type: 'user', chatId: 'ada', entry: { id: 'e14', role: 'user', text: 'From the phone', ts: new Date().toISOString(), from: 'me' } });
    await h.wait(100);
    check('its own message from elsewhere: the line gone at once', before && !(await hint()));

    // "Clear context" in the line: a new session at once, as in the menu of the context ring
    await p.evaluate(() => { state.settings.pauseHintTokens = 100000; state.context.bea = 150000; state.history.bea.push({ id: 'e20', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); openChat('cid'); });
    await h.wait(100);
    await p.evaluate(() => openChat('bea'));
    await h.wait(150);
    const k = h.sent.length;
    const labels = await p.$$eval('.pane:not([hidden]) [data-el=pause-hint] .pause-hint-buttons button',(bs) => bs.map((b) => b.textContent));
    await p.click('.pane:not([hidden]) [data-el=pause-hint] button[data-action=clear]');
    await h.wait(150);
    const cleared = h.sent.slice(k);
    check('"Clear": buttons named as in the ring\'s menu, a restart of the session, the line gone', labels.join('|') === 'Compact|Clear'
        && cleared.length === 1 && cleared[0].type === 'restart' && cleared[0].chatId === 'bea' && !(await hint()), { labels, cleared });

    // the ring's menu says it too while the conditions hold, also once the line was answered (wish of the user, 2026-12-19)
    const ringPause = async () => {
        await p.click('.pane:not([hidden]) [data-el=context-ring]');
        await h.wait(100);
        const loc = p.locator('.pane:not([hidden]) [data-el=header-menu] .menu-info .menu-pause');
        const r = (await loc.count()) ? { text: await loc.textContent(), title: await loc.getAttribute('title') } : null;
        await p.click('.pane:not([hidden]) [data-el=context-ring]');
        await h.wait(100);
        return r;
    };
    await p.evaluate(() => { state.context.ada = 150000; state.history.ada.push({ id: 'e21', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); openChat('cid'); });
    await h.wait(100);
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
    const inMenu = await ringPause();
    check('the ring\'s menu: the note with the conditions as tooltip', !!inMenu && inMenu.text.includes('cache has run out') && !!inMenu.title && inMenu.title.includes('Now: 150,000'), inMenu);
    // in the chat, not fixed above the input (wish of the user, 2026-12-20): after the last entry of the history (only
    // messages still on their way follow, which the test's machine never confirms)
    const inChat = await p.evaluate(() => {
        const m = document.querySelector('.pane:not([hidden]) [data-el=messages]');
        const b = m && m.querySelector('[data-el=pause-hint]');
        if (!b || b.hidden) return false;
        for (let n = b.nextElementSibling; n; n = n.nextElementSibling) if (!n.classList.contains('outbox')) return false;
        return true;
    });
    check('the note stands at the end of the messages', inChat);
    // switched off under Setup › Bots ("Never"): not offered after the next pause, the menu keeps the note
    await p.evaluate(() => { state.settings.pauseHintTokens = 0; });
    await p.evaluate(() => { state.history.ada.push({ id: 'e22', role: 'assistant', text: 'old', ts: new Date(Date.now() - 90 * 60000).toISOString() }); openChat('cid'); });
    await h.wait(100);
    await p.evaluate(() => openChat('ada'));
    await h.wait(150);
    check('… not offered after the next pause, the menu still says it', !(await hint()) && !!(await ringPause()));
    await p.evaluate(() => { state.history.ada.push({ id: 'e23', role: 'assistant', text: 'now', ts: new Date().toISOString() }); });
    check('a recent turn: no note in the menu', !(await ringPause()));
    check('no errors', h.errors.length === 0, h.errors);
}
