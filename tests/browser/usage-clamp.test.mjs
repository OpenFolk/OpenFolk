// The usage's long lists show their first three rows and "Show N more" like the other lists of the settings: the
// costliest turns and a bot's breakdown by routine, each table on its own (wish of the user, 2026-12-19).
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk'], bots: [bot('hub', 'Hugo')],
        onSend: async (f, push) => {
            if (f.type !== 'usage_summary') return;
            const top = (i) => ({ ts: '2026-11-27T10:00:00Z', chatId: 'hub', entryId: `a${i}`, source: 'user', usage: { inputTokens: 100 * (i + 1), outputTokens: 10 } });
            const routines = Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`r${i}`, { inputTokens: 100 * i, turns: 1 }]));
            await push({ type: 'usage_summary', machine: 'desk', month: f.month, usage: { bots: { hub: {
                inputTokens: 5000, outputTokens: 100, turns: 7, by: { user: { inputTokens: 5000, turns: 7 } }, routines,
                top: [0, 1, 2, 3, 4, 5, 6].map(top),
            } } } });
        },
    });
    const p = h.page;
    await p.click('[data-tab=settings]');
    await h.wait(300);
    const state = () => p.evaluate(() => {
        const shown = (sel) => [...document.querySelectorAll(sel)].filter((li) => !li.classList.contains('clamp-out')).length;
        const btn = (list) => (list?.nextElementSibling?.matches('.list-more') ? list.nextElementSibling.textContent : '');
        const tables = [...document.querySelectorAll('#settings-usage-list ul.usage-rows')];
        const routines = tables.find((ul) => ul.children.length === 6);
        return {
            top: shown('#settings-usage-top ol.usage-top > li'), topBtn: btn(document.querySelector('ol.usage-top')),
            routines: routines ? [...routines.children].filter((li) => !li.classList.contains('clamp-out')).length : -1, routinesBtn: btn(routines),
            sources: tables.find((ul) => ul !== routines)?.children.length ?? -1,
        };
    });
    let s = await state();
    check('costliest turns: three shown, "Show 4 more"', s.top === 3 && s.topBtn === 'Show 4 more', s);
    check('by routine: three shown, "Show 3 more"', s.routines === 3 && s.routinesBtn === 'Show 3 more', s);
    await p.click('#settings-usage-top .list-more');
    await h.wait(100);
    s = await state();
    check('… a tap shows all seven turns, the routines stay folded', s.top === 7 && s.topBtn === 'Show less' && s.routines === 3, s);
}
