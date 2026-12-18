// "A smaller model would likely do": in the usage of the settings, on the bot's page and at a routine, only as a hint
// with "Switch to …" and "Do not suggest again", never a switch by itself. In German too.
import { bot } from './harness.mjs';

const MODELS = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (Opus 5.5)' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
    { value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku 5.5' },
    { value: 'cursor', resolvedModel: 'cursor:auto', displayName: 'Cursor' },
];
const run = (i, more = {}) => ({ start: new Date(Date.UTC(2026, 10, 20 - i, 8)).toISOString(), end: new Date(Date.UTC(2026, 10, 20 - i, 8, 1)).toISOString(), status: 'ok', model: 'opus', usage: { outputTokens: 400, costUsd: 0.1 }, ...more });
const routine = (id, name, runs, extra = {}) => ({ id, botId: 'hugo', name, cron: '0 8 * * *', prompt: 'Report.', enabled: true, updatedAt: '2026-11-20T00:00:00Z', runs, ...extra });

export default async function ({ start, check }) {
    let routines = [
        routine('r1', 'Report', [0, 1, 2, 3, 4].map((i) => run(i))),
        routine('r2', 'Long', [0, 1, 2, 3, 4].map((i) => run(i, i === 2 ? { usage: { outputTokens: 3000 } } : {}))),
        routine('r3', 'Few', [0, 1, 2].map((i) => run(i))),
        routine('r4', 'Declined', [0, 1, 2, 3, 4].map((i) => run(i)), { modelHintOff: 'opus' }),
        routine('r5', 'Already small', [0, 1, 2, 3, 4].map((i) => run(i, { model: 'haiku' })), { model: 'haiku' }),
    ];
    const usage = {
        hugo: { outputTokens: 9000, costUsd: 4.2, turns: 30, models: { opus: { turns: 25, light: 22 } } },
        carlo: { outputTokens: 9000, costUsd: 1, turns: 30, models: { opus: { turns: 30, light: 10 } } },
        ines: { outputTokens: 900, turns: 30, models: { opus: { turns: 30, light: 30 } } },
        cora: { outputTokens: 900, turns: 30, models: { cursor: { turns: 30, light: 30 } } },
    };
    const h = await start({
        bots: [bot('hugo', 'Hugo', { model: 'opus' }), bot('carlo', 'Carlo', { model: 'opus' }), bot('ines', 'Ines', { model: 'opus', modelHintOff: 'opus' }), bot('cora', 'Cora', { model: 'cursor' })],
        onSend: async (f, push) => {
            if (f.type === 'usage_summary') await push({ type: 'usage_summary', machine: 'desk', month: f.month, usage: { bots: usage } });
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], claudeMd: '', knowledge: [], routines: [], messages: 2, usage: usage[f.botId] } });
            if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines });
        },
    });
    const p = h.page;
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    await h.push({ type: 'account', subscription: null, model: 'claude-opus-5-5', version: '2.5.0', apiKeySource: 'ANTHROPIC_API_KEY' });

    // ---- settings › usage
    await p.click('[data-tab=settings]');
    await h.wait(300);
    const hints = await p.evaluate(() => [...document.querySelectorAll('#settings-usage-list li')].map((li) => ({ bot: li.dataset.bot, hint: li.querySelector('.model-hint p')?.textContent ?? '' })));
    const of = (id) => hints.find((x) => x.bot === id)?.hint ?? '';
    check('usage: a bot with mostly light turns gets one step smaller, with this month\'s cost on an API key',
        of('hugo') === 'Mostly short answers without tools this month: Sonnet would likely do. This month so far: US$ 4.20 on Opus.', hints);
    check('usage: none with too few light turns, none declined for its model, none for an ACP engine', !of('carlo') && !of('ines') && !of('cora'), hints);
    const sent = () => h.sent.length;
    const before = sent();
    await h.wait(200);
    check('nothing is switched by itself', !h.sent.slice(before).some((f) => f.type === 'model') && !h.sent.some((f) => f.type === 'model'));
    await p.locator('#settings-usage-list li[data-bot=hugo] .model-hint button[data-action=off]').click();
    await h.wait(100);
    const off = h.sent.findLast((f) => f.type === 'model_hint_off');
    check('"Do not suggest again" sends the model it was declined for', off?.botId === 'hugo' && off.model === 'opus' && !off.routineId, off);
    await p.locator('#settings-usage-list li[data-bot=hugo] .model-hint button[data-action=switch]').click();
    await h.wait(100);
    const switched = h.sent.findLast((f) => f.type === 'model');
    check('"Switch to Sonnet" changes the bot\'s model as the chat menu does', switched?.chatId === 'hugo' && switched.model === 'sonnet', switched);

    // on the subscription: the plan's limits instead of a sum
    await h.push({ type: 'account', subscription: 'max', model: 'claude-opus-5-5', version: '2.5.0', apiKeySource: 'none' });
    await p.click('[data-tab=bots]');
    await h.wait(100);
    await p.click('[data-tab=settings]');
    await h.wait(300);
    check('on the subscription it spares the plan\'s limits, without a sum', (await p.locator('#settings-usage-list li[data-bot=hugo] .model-hint p').textContent()).endsWith("It spares your plan's limits."));

    // ---- the bot's page and its routines
    await p.click('[data-tab=bots]');
    await h.wait(100);
    await p.evaluate(() => openInfo('hugo'));
    await h.wait(300);
    check('the bot\'s page shows the hint too', (await p.locator('#info-facts .model-hint').count()) === 1 && (await p.locator('#info-facts .model-hint').getAttribute('data-to')) === 'sonnet');
    // five routines fold to three: unfold them first
    await p.click('#info-routines + .list-more');
    // the hint stands on a routine's page: a tap on its card
    const at = async (name) => {
        if (await p.isVisible('#detail-dialog')) await p.click('#detail-dialog [data-close]');
        await p.locator('#info-routines li.routine', { hasText: name }).locator('.r-text').click();
        await p.waitForSelector('#detail-dialog:not([hidden])');
        return (await p.locator('#detail-dialog .model-hint p').allTextContents())[0] ?? '';
    };
    check('a routine whose last 5 runs were short and fine: one step smaller', (await at('Report')) === 'The last 5 runs were short and without errors: Sonnet would likely do. It spares your plan\'s limits.', await at('Report'));
    check('none after a long run, with fewer than 5 runs, declined, or on the smallest model already',
        !(await at('Long')) && !(await at('Few')) && !(await at('Declined')) && !(await at('Already small')));
    await at('Report');
    await p.locator('#detail-dialog .model-hint button[data-action=switch]').click();
    await h.wait(100);
    const saved = h.sent.findLast((f) => f.type === 'routine_save');
    check('"Switch" gives the routine its own model, the rest unchanged', saved?.routine.id === 'r1' && saved.routine.model === 'sonnet' && saved.routine.prompt === 'Report.' && saved.routine.enabled === true, saved);
    await p.locator('#detail-dialog .model-hint button[data-action=off]').click();
    await h.wait(100);
    const offRoutine = h.sent.findLast((f) => f.type === 'model_hint_off');
    check('"Do not suggest again" for the routine names it', offRoutine?.botId === 'hugo' && offRoutine.routineId === 'r1' && offRoutine.model === 'opus', offRoutine);
    routines = routines.map((r) => (r.id === 'r1' ? { ...r, modelHintOff: 'opus' } : r));
    await h.push({ type: 'routines', machine: 'desk', routines });
    await h.wait(100);
    check('declined, the hint goes', !(await at('Report')));

    // ---- German
    const de = await start({
        language: 'de', locale: 'de-DE', bots: [bot('hugo', 'Hugo', { model: 'opus' })],
        onSend: async (f, push) => {
            if (f.type === 'usage_summary') await push({ type: 'usage_summary', machine: 'desk', month: f.month, usage: { bots: { hugo: usage.hugo } } });
        },
    });
    await de.push({ type: 'models', machine: 'desk', models: MODELS });
    await de.push({ type: 'account', subscription: null, model: 'claude-opus-5-5', version: '2.5.0', apiKeySource: 'ANTHROPIC_API_KEY' });
    await de.page.click('[data-tab=settings]');
    await de.wait(300);
    const deHint = await de.page.locator('#settings-usage-list .model-hint').textContent();
    check('German: hint and actions', deHint.includes('Sonnet würde wahrscheinlich reichen') && deHint.includes('4.20 US$ mit Opus') && deHint.includes('Auf Sonnet umstellen') && deHint.includes('Nicht mehr vorschlagen'), deHint);
}
