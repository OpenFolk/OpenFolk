// A routine's webhook in the web app: on the bot's page "only by webhook" instead of a schedule, the address and (with
// content) the key to copy, runs a webhook started marked; in the editor the schedule "none", the switches, the
// address once saved, "new address" with renew, and the frame the editor sends. In German too.
import { bot } from './harness.mjs';

const HOOK = { token: 'tok-0123456789abcdefghijklmnop', secret: 'key-0123456789abcdefghijklmnop', payload: true, signed: true }; // gitleaks:allow
const ROUTINES = [
    {
        id: 'h1', botId: 'anna', name: 'Issues', cron: '', prompt: 'Answer the new issue.', enabled: true, updatedAt: '2026-12-01T08:00:00Z',
        hook: HOOK, hookUrl: `https://bot.example.org/hook/${HOOK.token}`,
        runs: [
            { start: '2026-12-03T10:00:00Z', end: '2026-12-03T10:01:00Z', status: 'ok', via: 'hook' },
            { start: '2026-12-02T10:00:00Z', end: '2026-12-02T10:00:00Z', status: 'error', error: 'Webhook call refused: it was not signed.', via: 'hook' },
        ],
    },
    { id: 'h2', botId: 'anna', name: 'Local', cron: '0 8 * * *', prompt: 'Report.', enabled: true, updatedAt: '2026-12-01T08:00:00Z', hook: { token: 'local-0123456789abcdefghijk', secret: 's'.repeat(32) }, hookUrl: 'http://127.0.0.1:8080/hook/local-0123456789abcdefghijk' },
    { id: 'h3', botId: 'anna', name: 'Plain', cron: '0 9 * * *', prompt: 'Plain.', enabled: true, updatedAt: '2026-12-01T08:00:00Z' },
];

const row = (p, name) => p.locator('#info-routines li.routine', { hasText: name });
/** Taps a routine's card (closing the page of another) and gives the details on its page. */
async function openRoutine(p, name) {
    if (await p.isVisible('#detail-dialog')) await p.click('#detail-dialog [data-close]');
    await row(p, name).locator('.r-text').click();
    await p.waitForSelector('#detail-dialog:not([hidden])');
    return p.locator('#detail-dialog .r-body');
}

export default async function ({ start, check }) {
    let routines = structuredClone(ROUTINES);
    const h = await start({
        bots: [bot('anna', 'Anna')],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], claudeMd: '', knowledge: [], routines: [], messages: 0 } });
            if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines });
            if (f.type === 'routine_save' && f.routine.hook?.renew) {
                routines = routines.map((r) => (r.id === f.routine.id ? { ...r, hook: { ...r.hook, token: 'renewed-0123456789abcdefghijk' }, hookUrl: 'https://bot.example.org/hook/renewed-0123456789abcdefghijk' } : r)); // gitleaks:allow
                await push({ type: 'routines', machine: 'desk', routines });
            }
        },
    });
    const p = h.page;
    await p.evaluate(() => openInfo('anna'));
    await h.wait(300);

    const texts = await p.$$eval('#info-routines li.routine .r-text span', (k) => k.map((x) => x.textContent));
    check('only a webhook: says so instead of a schedule', texts[0].startsWith('Only by webhook'), texts[0]);
    check('schedule and webhook: both', texts[1].startsWith('daily 8:00 · and by webhook'), texts[1]);
    check('no webhook: nothing about it', !texts[2].includes('webhook'), texts[2]);

    const body = await openRoutine(p, 'Issues');
    const fields = await body.locator('.pair-url input').evaluateAll((k) => k.map((x) => x.value));
    check('opened: the address and, with content, the key to copy', fields[0] === ROUTINES[0].hookUrl && fields[1] === HOOK.secret, fields);
    const via = await body.locator('.r-run .r-via').allTextContents();
    check('runs a webhook started are marked, a refused one with its reason', via.length === 2 && (await body.locator('.r-run .r-error').textContent()).includes('not signed'), via);

    const local = await openRoutine(p, 'Local');
    check('an address on this computer only: warned', (await local.locator('.hint.warn').count()) === 1);
    check('without content: no key shown', (await local.locator('.pair-url').count()) === 1);

    // the editor of the routine without schedule
    await (await openRoutine(p, 'Issues')).locator('button[data-action=edit]').click();
    await h.wait(150);
    check('editor: schedule "none", the webhook on with its switches', (await p.inputValue('#routine-kind')) === 'none' && await p.isChecked('#routine-hook')
        && await p.isChecked('#routine-hook-payload') && await p.isChecked('#routine-hook-signed') && !(await p.isVisible('#routine-time-field')));
    check('editor: the address shown', (await p.locator('#routine-hook-address .pair-url input').first().inputValue()) === ROUTINES[0].hookUrl);
    await p.uncheck('#routine-hook-signed');
    await h.wait(200);
    const saved = h.sent.findLast((f) => f.type === 'routine_save');
    check('a change saves the routine with cron "" and the hook\'s switches', saved?.routine.cron === '' && saved.routine.hook.payload === true && saved.routine.hook.signed === false && !saved.routine.hook.renew, saved?.routine);
    await p.uncheck('#routine-hook-payload');
    await h.wait(100);
    check('without content: "only signed" is hidden', !(await p.isVisible('#routine-hook-signed-field')));

    // new address
    await p.locator('#routine-hook-address button[data-action=renew]').click();
    await h.wait(100);
    check('"new address" asks first', (await p.locator('.overlay.ask').textContent()).includes('The old address stops working'));
    await p.locator('.overlay.ask button.primary').click();
    await h.wait(300);
    const renew = h.sent.findLast((f) => f.type === 'routine_save' && f.routine.hook?.renew);
    check('"new address" sends renew after asking', !!renew, h.sent.filter((f) => f.type === 'routine_save').map((f) => f.routine.hook));
    check('the editor shows the new address', (await p.locator('#routine-hook-address .pair-url input').first().inputValue()).includes('renewed-'));

    // switching the webhook off without a schedule: refused in the editor
    await p.uncheck('#routine-hook');
    await h.wait(200);
    check('no schedule and no webhook: the editor says what is missing', await p.isVisible('#routine-error') && (await p.textContent('#routine-error')) === 'Choose a schedule or a trigger, or switch on the webhook.', await p.textContent('#routine-error'));
    check('and sends nothing without a hook', !h.sent.some((f) => f.type === 'routine_save' && f.routine.hook === null && f.routine.cron === ''));

    // a new routine with a schedule and the webhook: the address comes after saving
    await p.evaluate(() => { document.querySelector('#routine-editor [data-close]').click(); });
    await h.wait(100);
    await p.evaluate(() => openRoutineEditor(null));
    await h.wait(100);
    await p.check('#routine-hook');
    await h.wait(50);
    check('new routine: the address appears after saving', (await p.textContent('#routine-hook-address')) === 'The address appears once the routine is saved.');
    await p.fill('#routine-name', 'Deploys');
    await p.fill('#routine-prompt', 'Check the deploy.');
    await p.locator('#routine-form button[type=submit]').click();
    await h.wait(150);
    const created = h.sent.findLast((f) => f.type === 'routine_save');
    check('created with schedule and a hook without content', created?.routine.id === '' && created.routine.cron === '30 7 * * 1-5' && created.routine.hook?.payload === false, created?.routine);

    // "Add webhook": the same editor, set to "only by webhook"; on a phone no field takes the focus (no keyboard)
    await p.evaluate(() => { document.querySelector('#routine-editor [data-close]').click(); });
    await h.wait(100);
    // back on the page of the routine "Issues": it closes onto the bot's page
    await p.tap('#detail-dialog [data-page-back]');
    await h.wait(100);
    await p.tap('#info-hook-new');
    await h.wait(150);
    check('"Add webhook": the editor titled so, no schedule, the webhook on', (await p.textContent('#routine-title')) === 'New webhook' && (await p.inputValue('#routine-kind')) === 'none'
        && await p.isChecked('#routine-hook') && !(await p.isChecked('#routine-hook-payload')));
    check('on a phone the name does not take the focus', (await p.evaluate(() => document.activeElement && document.activeElement.id)) !== 'routine-name');
    await p.evaluate(() => { document.querySelector('#routine-editor [data-close]').click(); });
    await h.wait(100);
    await p.tap('#info-routine-new');
    await h.wait(150);
    check('"Add routine" stays with a schedule and without webhook', (await p.inputValue('#routine-kind')) === 'weekdays' && !(await p.isChecked('#routine-hook')));

    // with a mouse and a keyboard the first field takes the focus as before
    const desk = await start({ context: { isMobile: false, hasTouch: false, viewport: { width: 1280, height: 860 } }, bots: [bot('anna', 'Anna')],
        onSend: async (f, push) => { if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines: ROUTINES }); } });
    await desk.page.evaluate(() => { openInfo('anna'); openRoutineEditor(null, true); });
    await desk.wait(200);
    check('desktop: the name takes the focus', (await desk.page.evaluate(() => document.activeElement && document.activeElement.id)) === 'routine-name');

    // German
    const de = await start({
        language: 'de', locale: 'de-DE',
        bots: [bot('anna', 'Anna')],
        onSend: async (f, push) => {
            if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines: ROUTINES });
        },
    });
    await de.page.evaluate(() => openInfo('anna'));
    await de.wait(300);
    const deTexts = await de.page.$$eval('#info-routines li.routine .r-text span', (k) => k.map((x) => x.textContent));
    check('German: only by webhook, and by webhook', deTexts[0].startsWith('Nur per Webhook') && deTexts[1].startsWith('täglich 8:00 · und per Webhook'), deTexts);
    const deBody = await openRoutine(de.page, 'Issues');
    check('German: copy buttons', (await deBody.locator('.pair-url button').allTextContents()).join() === 'Adresse kopieren,Schlüssel kopieren');
}
