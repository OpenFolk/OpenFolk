// A new session begins: a small line in the chat says how much context it loaded, and "Optimize context" opens the
// bot's base load in Setup › Usage, its breakdown open (wish of the user, 2026-12-11).
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('hub', 'Hugo')],
        history: { hub: [
            { id: 'u1', role: 'user', text: 'Start', ts: '2026-12-11T09:00:00Z', from: 'me' },
            { id: 'b1', role: 'event', text: 'Neue Session: 24.500 Tokens Kontext geladen', ts: '2026-12-11T09:00:05Z', baseLoad: 24_500 },
            { id: 'a1', role: 'assistant', botId: 'hub', text: 'Hi', ts: '2026-12-11T09:00:10Z' },
        ] },
        onSend: async (f, push) => {
            if (f.type !== 'usage_summary') return;
            await push({ type: 'usage_summary', machine: 'desk', month: f.month, usage: { bots: { hub: { inputTokens: 1000, outputTokens: 100, turns: 1 } } }, base: { hub: {
                engine: 'claude', servers: ['openfolk'], measured: { tokens: 24_500, at: '2026-12-11T09:00:05Z', model: 'default' },
                parts: { openfolk: 3000, knowledge: 6000 },
            } } });
        },
    });
    const p = h.page;
    await h.openChat('Hugo');
    const line = await p.evaluate(() => {
        const ev = document.querySelector('.pane:not([hidden]) .event-base-load');
        return ev ? { text: ev.textContent, tip: ev.getAttribute('title') } : null;
    });
    check('the line in the app\'s language, with the link and its tooltip', !!line && line.text.includes('New session: 24,500 tokens of context loaded') && line.text.includes('Optimize context') && line.tip.includes('base load'), line);
    await p.click('.pane:not([hidden]) .event-base-load-open');
    await h.wait(400);
    const opened = await p.evaluate(() => {
        const d = document.querySelector('#settings-usage-list li[data-bot="hub"] details');
        return { settings: !document.getElementById('settings').hidden, open: !!d && d.open, base: !!(d && d.querySelector('.usage-base')) };
    });
    check('"Optimize context": Setup at the usage, the bot\'s breakdown open at its base load', opened.settings && opened.open && opened.base, opened);

    // a newly pushed line shows at once
    await p.evaluate(() => document.querySelector('#settings [data-close], #settings .close')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    h.push({ type: 'user', chatId: 'hub', entry: { id: 'b2', role: 'event', text: 'x', ts: new Date().toISOString(), baseLoad: 31_000 } });
    await h.wait(150);
    const count = await p.$$eval('.event-base-load', (xs) => xs.map((x) => x.textContent));
    check('a new session\'s line arrives live', count.some((x) => x.includes('31,000 tokens')), count);
    check('no errors', h.errors.length === 0, h.errors);
}
