// The sidebar's search has no chips: one field finds agents, messages, files and routines at once, grouped by kind,
// the agents first in the full row of the list.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven'), bot('cloud', 'Cloud Carlo')],
        context: { viewport: { width: 1400, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
        onSend: async (f, push) => {
            if (f.type !== 'search') return;
            const hits = f.files ? [{ chatId: 'cloud', id: 'f1', ts: '2026-10-07T08:00:00Z', from: 'me', excerpt: 'sven-report.pdf' }]
                : [{ chatId: 'cloud', id: 'm1', ts: '2026-10-08T08:00:00Z', from: 'cloud', excerpt: 'Ask Sven about it' }];
            await push({ type: 'search_result', text: f.text, since: f.since, files: f.files, hits });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1400, height: 900 });
    await p.evaluate(() => state.routines.push({ id: 'r1', botId: 'skool', name: 'Sven weekly', cron: '0 3 * * 1', prompt: 'Report', enabled: true }));
    await h.wait(200);
    check('no chips in the search any more', !(await p.$('#search-filters')));
    await p.fill('#search', 'sv');
    await h.wait(500);
    const searches = h.sent.filter((f) => f.type === 'search' && f.text === 'sv');
    check('one input asks for the messages and the files', searches.some((f) => !f.files && f.since) && searches.some((f) => f.files), searches);
    const groups = await p.evaluate(() => [...document.querySelectorAll('#search-results > li.section')].map((l) => l.textContent));
    check('the kinds in their order, the agents first', groups.join('|') === 'Agents|Messages|Files|Routines', groups);
    const row = await p.evaluate(() => { const li = document.querySelector('#search-results li[data-chat="skool"]'); return li && { avatar: !!li.querySelector('.avatar'), name: li.querySelector('.name')?.textContent }; });
    check('an agent in the full row of the list', row && row.avatar && row.name === 'Skool Sven · Test', row);
    // a right click on a found agent opens the same menu as in the list (2026-12-10)
    await p.click('#search-results li[data-chat="skool"]', { button: 'right' });
    await h.wait(150);
    const menu = await p.evaluate(() => { const m = document.getElementById('row-menu'); return { open: !m.hidden, chat: m.dataset.chat, items: m.querySelectorAll('[data-action]').length }; });
    check('right click on a found agent: its menu', menu.open && menu.chat === 'skool' && menu.items > 3, menu);
    await p.evaluate(() => { document.getElementById('row-menu').hidden = true; });
    await p.click('#search-results li[data-chat="skool"]');
    await h.wait(300);
    check('a click opens its chat', (await p.evaluate(() => activePane().chatId)) === 'skool');
    await p.fill('#search', 'xq');
    await h.wait(100);
    check('the list tools give way to the hits', await p.isHidden('#list-tools'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
