// Usage this month in the settings: asked of every machine awake and added up per bot; on a result card the tokens
// and, on a subscription, the share of the weekly quota instead of dollars (wish of the user, 2026-12-11).
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk', 'laptop'], bots: [bot('hub', 'Hugo'), bot('cloud', 'Carlo')],
        history: { hub: [{ id: 'a1', role: 'assistant', botId: 'hub', text: '**Done**', ts: '2026-11-27T10:00:00Z', result: { title: 'Done', links: [], checks: [], subscription: true, quotaPct: 1.24, plan: 'claude', usage: { inputTokens: 12_300, outputTokens: 1200 }, durationMs: 60_000, text: 'x' } }] },
        onSend: async (f, push) => {
            if (f.type !== 'usage_summary') return;
            const top = (entryId, costUsd, source) => ({ ts: '2026-11-27T10:00:00Z', chatId: 'hub', entryId, source, tools: 3, usage: { inputTokens: 500, outputTokens: 50, cacheWriteTokens: 4000, costUsd }, ...(entryId === 'a1' ? { quotaPct: 0.83, plan: 'claude' } : {}) });
            await push({ type: 'usage_summary', machine: 'desk', month: f.month, usage: { bots: { hub: {
                inputTokens: 1000, outputTokens: 100, cacheReadTokens: 20_000, cacheWriteTokens: 4000, costUsd: 0.5, turns: 2,
                by: { user: { inputTokens: 400, turns: 1 }, routine: { inputTokens: 600, turns: 1 } },
                chats: { hub: { inputTokens: 1000, turns: 2 } }, routines: { r1: { inputTokens: 600, turns: 1 } },
                top: [top('a1', 0.4, 'routine'), top('a0', 0.1, 'user')],
            } } }, week: { hub: { claude: 12.5 } }, base: { hub: {
                engine: 'claude', servers: ['openfolk', 'playwright'], measured: { tokens: 24_500, at: '2026-12-10T09:00:00Z', model: 'default' },
                parts: { openfolk: 3000, knowledge: 6000, tone: 1000 },
            } } });
            await push({ type: 'usage_summary', machine: 'laptop', month: f.month, usage: { bots: { hub: { outputTokens: 50, turns: 1, by: { user: { outputTokens: 50, turns: 1 } } }, cloud: { outputTokens: 10, turns: 1 } } }, base: { cloud: { engine: 'codex', servers: ['openfolk'], parts: { openfolk: 2000 } } } });
        },
    });
    const p = h.page;
    await p.click('[data-tab=settings]');
    await h.wait(300);
    check('asked of both machines', h.sent.filter((f) => f.type === 'usage_summary').length === 2);
    const rows = await p.evaluate(() => [...document.querySelectorAll('#settings-usage-list > li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
    check('added up per bot, the costlier first', rows.length === 2 && rows[0].startsWith('Hugo') && rows[0].includes('3 jobs') && rows[0].includes('21.0k in / 150 out') && !rows[0].includes('US$') && rows[1].startsWith('Carlo'), rows);
    check('on the subscription: this week\'s share of the quota, no dollars', rows[0].includes('This week about 13 % of the Claude weekly quota'), rows[0]);
    check('the month to choose, the current one first', await p.evaluate(() => { const s = document.getElementById('usage-month'); return s.options.length === 12 && s.value === new Date().toISOString().slice(0, 7); }));
    // the breakdown: folded, the sources added over the machines, the cache apart
    const detail = await p.evaluate(() => {
        const d = document.querySelector('#settings-usage-list li[data-bot="hub"] details');
        if (!d) return null;
        d.open = true;
        const parts = [...d.querySelectorAll('.usage-base-parts li')].map((li) => li.dataset.part + ' ' + li.textContent.replace(/\s+/g, ' '));
        const carlo = document.querySelector('#settings-usage-list li[data-bot="cloud"] details');
        return { text: d.textContent.replace(/\s+/g, ' '), parts, carlo: carlo ? carlo.textContent.replace(/\s+/g, ' ') : '' };
    });
    check('the breakdown per bot', !!detail && detail.text.includes('Messages in the chat') && detail.text.includes('2 jobs') && detail.text.includes('Routines') && detail.text.includes('20.0k from the cache') && detail.text.includes('4.0k written to the cache'), detail);
    check('the base load: measured, with the model', !!detail && detail.text.includes('Base load') && detail.text.includes('24.5k tokens on the first job of a new chat'), detail && detail.text);
    // in tokens, estimated from the characters, the rest of the measurement the engine's own (wish of the user, 2026-12-15)
    check('its parts in tokens, the largest first, with the share', !!detail && detail.parts.length === 4 && detail.parts[0].startsWith('engine The engine’s own prompt')
        && detail.parts[0].includes('21.6k tokens · 88 %') && detail.parts[1].startsWith('knowledge Knowledge index') && detail.parts[1].includes('1.7k tokens · 7 %'), detail && detail.parts);
    check('the MCP servers named', !!detail && detail.text.includes('MCP servers: openfolk, playwright'));
    check('a bot with only a base load: not measured yet, no other breakdown', !!detail && detail.carlo.includes('Not measured yet') && !detail.carlo.includes('By what started it'), detail && detail.carlo);
    const top = await p.evaluate(() => [...document.querySelectorAll('#settings-usage-top li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
    check('the costliest turns, costliest first', top.length === 2 && top[0].includes('Routines') && top[0].includes('≈ 0.8 % of the week (Claude)') && !top.join().includes('US$') && top[0].includes('3 tools'), top);
    await p.click('#settings-usage-top li button');
    await h.wait(300);
    check('a tap opens the answer in its chat', await p.evaluate(() => !!document.querySelector('[data-eid="a1"]')));
    const facts = await p.evaluate(() => document.querySelector('[data-eid="a1"] .result-facts')?.textContent ?? '');
    check('the card: the share of the weekly quota and the tokens, no dollars', facts.includes('≈ 1.2 % of the Claude weekly quota') && !facts.includes('US$') && facts.includes('12.3k in / 1.2k out'), facts);
}
