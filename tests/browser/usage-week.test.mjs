// The weekly token report (token management C3, 2026-12-10): in the usage overview a bot to pick and "Set up weekly
// report", which opens the routine editor filled in advance for that bot: Mondays 8:00, the built-in check, an empty
// session, a small model. Saving sends the routine; a bot that has it already opens its routine instead.
import { bot } from './harness.mjs';

const MODELS = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
    { value: 'haiku', resolvedModel: 'claude-haiku-4-5', displayName: 'Haiku 4.5' },
];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('hub', 'Hugo'), bot('cloud', 'Carlo')] });
    const p = h.page;
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    await p.click('[data-tab=settings]');
    await h.wait(300);
    const box = await p.evaluate(() => {
        const b = document.getElementById('usage-week');
        return { shown: !!b && b.offsetParent !== null, text: b?.textContent.replace(/\s+/g, ' ') ?? '', bots: [...document.querySelectorAll('#usage-week-bot option')].map((o) => o.textContent) };
    });
    check('the block with its hint and the bots by name', box.shown && box.text.includes('Weekly report') && box.text.includes('every Monday at 8:00') && box.bots.join() === 'Carlo,Hugo', box);

    await p.selectOption('#usage-week-bot', 'hub');
    await p.click('#usage-week-setup');
    await h.wait(200);
    const form = await p.evaluate(() => ({
        open: !document.getElementById('routine-editor').hidden,
        name: document.getElementById('routine-name').value,
        prompt: document.getElementById('routine-prompt').value,
        cron: document.getElementById('routine-cron').value,
        kind: document.getElementById('routine-kind').value,
        check: document.getElementById('routine-check').value,
        checkHint: document.getElementById('routine-check').parentElement.querySelector('small').textContent,
        fresh: document.getElementById('routine-fresh').checked,
        model: document.getElementById('routine-model').value,
    }));
    check('the editor filled in advance', form.open && form.name === 'Token report' && form.prompt.includes('get_usage') && form.prompt.includes('at most 5'), form);
    check('Mondays at 8:00', form.cron === '0 8 * * 1' && form.kind === 'weekly', form);
    check('the built-in check, with its own hint', form.check === 'openfolk:usage-week' && form.checkHint.includes('Built-in check'), form);
    check('an empty session and a small model', form.fresh && form.model === 'haiku', form);
    await p.evaluate(() => document.getElementById('routine-form').requestSubmit());
    await h.wait(200);
    const saved = h.sent.findLast((f) => f.type === 'routine_save')?.routine;
    check('saved for the bot picked', !!saved && saved.botId === 'hub' && saved.check === 'openfolk:usage-week' && saved.fresh === true && saved.model === 'haiku' && saved.cron === '0 8 * * 1', saved);

    // the bot has it now: shown at once when the routines come, without opening the settings again (2026-12-11)
    await h.push({ type: 'routines', routines: [{ id: 'r9', botId: 'hub', name: 'Token report', cron: '0 8 * * 1', prompt: 'x', enabled: true, check: 'openfolk:usage-week', fresh: true, updatedAt: '', nextRun: '2030-01-07T07:00:00Z' }] });
    await h.wait(150);
    const has = await p.evaluate(() => { const l = document.getElementById('usage-week-has'); return { shown: !l.hidden, text: l.textContent.replace(/\s+/g, ' ').trim(), button: document.getElementById('usage-week-setup').textContent }; });
    check('shown at once: who has it, with its next run', has.shown && has.text.startsWith('Weekly report set up with Hugo') && has.text.includes(' · next '), has);
    check('the button opens it for that bot', has.button === 'Open weekly report', has);
    await p.selectOption('#usage-week-bot', 'cloud');
    check('another bot: set up again', (await p.textContent('#usage-week-setup')) === 'Set up weekly report');
    await p.click('#usage-week-has button');
    await h.wait(200);
    check('a tap on the line opens its routine', await p.evaluate(() => document.getElementById('routine-delete').hidden === false && document.getElementById('routine-name').value === 'Token report'));
    await p.click('#routine-editor [data-close]');
    await h.wait(150);
    await p.selectOption('#usage-week-bot', 'hub');
    await p.click('#usage-week-setup');
    await h.wait(200);
    check('a bot that has it: the button opens its routine', await p.evaluate(() => document.getElementById('routine-delete').hidden === false && document.getElementById('routine-name').value === 'Token report'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
