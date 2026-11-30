// Usage this month in the settings: asked of every machine awake and added up per bot; on a result card the tokens
// and, on the subscription, the cost at API prices.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk', 'laptop'], bots: [bot('hub', 'Hugo'), bot('cloud', 'Carlo')],
        history: { hub: [{ id: 'a1', role: 'assistant', botId: 'hub', text: '**Done**', ts: '2026-11-27T10:00:00Z', result: { title: 'Done', links: [], checks: [], costUsd: 0.42, subscription: true, usage: { inputTokens: 12_300, outputTokens: 1200 }, durationMs: 60_000, text: 'x' } }] },
        onSend: async (f, push) => {
            if (f.type !== 'usage_summary') return;
            await push({ type: 'usage_summary', machine: 'desk', month: f.month, usage: { bots: { hub: { inputTokens: 1000, outputTokens: 100, costUsd: 0.5, turns: 2 } } } });
            await push({ type: 'usage_summary', machine: 'laptop', month: f.month, usage: { bots: { hub: { outputTokens: 50, turns: 1 }, cloud: { outputTokens: 10, turns: 1 } } } });
        },
    });
    const p = h.page;
    await p.click('[data-tab=settings]');
    await h.wait(300);
    check('asked of both machines', h.sent.filter((f) => f.type === 'usage_summary').length === 2);
    const rows = await p.evaluate(() => [...document.querySelectorAll('#settings-usage-list li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
    check('added up per bot, the costlier first', rows.length === 2 && rows[0].startsWith('Hugo') && rows[0].includes('3 jobs') && rows[0].includes('1.0k in / 150 out') && rows[0].includes('US$ 0.50') && rows[1].startsWith('Carlo'), rows);
    await p.click('[data-tab=bots]');
    await h.wait(200);
    await h.openChat('Hugo');
    const facts = await p.evaluate(() => document.querySelector('[data-eid="a1"] .result-facts')?.textContent ?? '');
    check('the card: cost at API prices on the subscription and the tokens', facts.includes('API prices') && facts.includes('12.3k in / 1.2k out'), facts);
}
