// A new session begins: a small line in the chat says how much context it loaded, and "Optimize context" opens the
// bot's base load in Setup › Usage, its breakdown open (wish of the user, 2026-12-11).
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('hub', 'Hugo')],
        history: { hub: [
            { id: 'u1', role: 'user', text: 'Start', ts: '2026-12-11T09:00:00Z', from: 'me' },
            { id: 'b1', role: 'event', text: 'Neue Session: 24.500 Tokens Kontext geladen', ts: '2026-12-11T09:00:05Z', baseLoad: 24_500, baseMax: 200_000,
                baseOf: { parts: { openfolk: 9_800, knowledge: 4_100, instructions: 12_000 }, servers: ['openfolk', 'playwright'] } },
            { id: 'a1', role: 'assistant', botId: 'hub', text: 'Hi', ts: '2026-12-11T09:00:10Z' },
        ] },
        onSend: async (f, push) => {
            if (f.type !== 'usage_summary') return;
            await push({ type: 'usage_summary', machine: 'desk', month: f.month, usage: { bots: { hub: { inputTokens: 1000, outputTokens: 100, turns: 1 } } }, base: { hub: {
                engine: 'claude', servers: ['openfolk'], measured: { tokens: 24_500, at: '2026-12-11T09:00:05Z', model: 'default',
                    // the files Claude Code loaded, counted (2026-12-21): they replace the estimate of 70,000 characters
                    memoryFiles: [{ path: 'C:\\www\\CLAUDE.md', type: 'Project', tokens: 8000 }, { path: 'C:\\Users\\me\\.claude\\projects\\x\\memory\\MEMORY.md', type: 'AutoMem', tokens: 800 }] },
                parts: { openfolk: 3000, knowledge: 6000, instructions: 70_000, memory: 9000 },
            } } });
        },
    });
    const p = h.page;
    await h.openChat('Hugo');
    const line = await p.evaluate(() => {
        const ev = document.querySelector('.pane:not([hidden]) .event-base-load');
        return ev ? { text: ev.textContent, tip: ev.getAttribute('title') } : null;
    });
    // the share of the window and what went in, as a table under it (wishes of the user, 2026-12-14 and 2026-12-15):
    // in tokens, estimated from the characters, each with its share of the window; the rest is the engine's own
    const rows = await p.$$eval('.pane:not([hidden]) .event-base-load .event-base-table tr', (xs) => xs.map((x) => [...x.cells].map((c) => c.textContent).join(' | ')));
    const notes = await p.$$eval('.pane:not([hidden]) .event-base-load .event-base-parts p', (xs) => xs.map((x) => x.textContent));
    check('the share of the window and a table of what went in', line.text.includes('12 % of the context window')
        // the biggest part on top
        && JSON.stringify(rows) === JSON.stringify(['In it | Tokens (% of the context window)',
            'The engine\'s own prompt and tools, first message | 17,100 (8.6 %)', 'The folder’s CLAUDE.md and rules | 3,429 (1.7 %)',
            'OpenFolk (role, reply style, tools, tasks, vault) | 2,800 (1.4 %)', 'Knowledge index | 1,171 (0.6 %)', 'Total (measured) | 24,500 (12 %)'])
        // no MCP servers in the chat: their tools load mostly on demand (decision of the user, 2026-12-15)
        && JSON.stringify(notes) === JSON.stringify(['Only the total is measured; the rows are estimated from the length of their text.']), { text: line.text, rows, notes });
    check('the line in the app\'s language, with the link and its tooltip', !!line && line.text.includes('New session: 24,500 tokens of context loaded') && line.text.includes('Optimize context') && line.tip.includes('base load'), line);
    await p.click('.pane:not([hidden]) .event-base-load-open');
    await h.wait(400);
    const opened = await p.evaluate(() => {
        const d = document.querySelector('#settings-usage-list li[data-bot="hub"] details');
        return { settings: !document.getElementById('settings').hidden, open: !!d && d.open, base: !!(d && d.querySelector('.usage-base')) };
    });
    check('"Optimize context": Setup at the usage, the bot\'s breakdown open at its base load', opened.settings && opened.open && opened.base, opened);
    const usageBase = await p.evaluate(() => {
        const box = document.querySelector('#settings-usage-list li[data-bot="hub"] .usage-base');
        return {
            rows: [...(box?.querySelectorAll('.usage-base-parts li') || [])].map((li) => `${li.dataset.part} ${li.querySelector('.usage-base-value')?.textContent}`),
            files: box?.querySelector('.usage-base-files')?.textContent ?? null,
        };
    });
    // counted instead of estimated: the CLAUDE.md files and MEMORY.md as Claude Code loaded them
    check('usage: the instruction files counted by Claude Code, not estimated from characters',
        usageBase.rows.some((r) => r.startsWith('instructions 8.0k')) && usageBase.rows.some((r) => r.startsWith('memory 800'))
        && usageBase.files === 'Instruction files loaded (counted by Claude Code): www/CLAUDE.md 8.0k, memory/MEMORY.md 800', usageBase);

    // a newly pushed line shows at once
    await p.evaluate(() => document.querySelector('#settings [data-close], #settings .close')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    h.push({ type: 'user', chatId: 'hub', entry: { id: 'b2', role: 'event', text: 'x', ts: new Date().toISOString(), baseLoad: 31_000 } });
    await h.wait(150);
    const count = await p.$$eval('.event-base-load', (xs) => xs.map((x) => x.textContent));
    check('a new session\'s line arrives live', count.some((x) => x.includes('31,000 tokens')), count);

    // on a plan: the 5-hour and the weekly window in columns of their own (wish of the user, 2026-12-15)
    h.push({ type: 'user', chatId: 'hub', entry: { id: 'b3', role: 'event', text: 'x', ts: new Date().toISOString(), baseLoad: 20_000, baseMax: 200_000,
        basePlan: { fiveHour: 0.000001, sevenDay: 0.0000001 }, baseOf: { parts: { instructions: 35_000 }, servers: [] } } });
    await h.wait(150);
    const planRows = await p.$$eval('.pane:not([hidden]) .event-base-load:last-of-type .event-base-table tr', (xs) => xs.map((x) => [...x.cells].map((c) => c.textContent).join(' | ')));
    check('on a plan: columns for 5 h and the week', JSON.stringify(planRows) === JSON.stringify(['In it | Tokens | 5 h | Week',
        'The folder’s CLAUDE.md and rules | 10,000 | 1 % | 0.1 %', 'The engine\'s own prompt and tools, first message | 10,000 | 1 % | 0.1 %',
        'Total (measured) | 20,000 | 2 % | 0.2 %']), planRows);

    // folded to its biggest part; opened or closed once, every table follows and stays so (wish of the user, 2026-12-17)
    const folded = () => p.$$eval('.pane:not([hidden]) .event-base-details', (xs) => xs.map((d) => /** @type {HTMLDetailsElement} */ (d).open));
    const summary = await p.$eval('.pane:not([hidden]) .event-base-details summary', (x) => x.textContent);
    const before = await folded();
    check('folded at first, the biggest part in the summary', before.length === 2 && before.every((o) => !o)
        && summary === 'Most of it: The engine\'s own prompt and tools, first message, 17,100 tokens', { before, summary });
    await p.click('.pane:not([hidden]) .event-base-details summary');
    await h.wait(100);
    const opened2 = await folded();
    const kept = await p.evaluate(() => localStorage.getItem('openfolk.baseTableOpen'));
    check('opened once: all open, and remembered', opened2.every((o) => o) && kept === '1', { opened2, kept });
    h.push({ type: 'user', chatId: 'hub', entry: { id: 'b4', role: 'event', text: 'x', ts: new Date().toISOString(), baseLoad: 9_000, baseOf: { parts: { openfolk: 7_000 }, servers: [] } } });
    await h.wait(150);
    check('a new table comes open', (await folded()).every((o) => o));
    await p.click('.pane:not([hidden]) .event-base-details summary');
    await h.wait(100);
    const closed = await folded();
    check('closed again: all closed, and remembered', closed.every((o) => !o) && await p.evaluate(() => localStorage.getItem('openfolk.baseTableOpen')) === null, closed);
    check('no errors', h.errors.length === 0, h.errors);
}
