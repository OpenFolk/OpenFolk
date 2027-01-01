// "Put into the vault" beside a routine's webhook: the entry its bot prepared is chosen, the bots are shown to tick, the
// frame names fields and never a value, success and failure both show on the page.
import { bot } from './harness.mjs';

const HOOK = { token: 'tok-0123456789abcdefghijklmnop', secret: 'key-0123456789abcdefghijklmnop', payload: true, signed: true }; // gitleaks:allow
const ROUTINE = { id: 'h1', botId: 'hanna', name: 'Alarm', cron: '', prompt: 'Check.', enabled: true, updatedAt: '2026-12-01T08:00:00Z', hook: HOOK, hookUrl: `https://bot.example.org/hook/${HOOK.token}` };
const field = (name, label) => ({ id: name, name, label, secret: true, missing: true });
const at = { note: '', createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z' };
const VAULT = [
    { id: 'v0', name: 'SPEECH_KEY', title: 'Speech', bots: null, fields: [field('SPEECH_KEY', 'Key')], ...at },
    { id: 'v1', name: 'TRIP_WEBHOOK_URL', title: 'Alarm Webhook', bots: ['hanna'], by: 'hanna', fields: [field('TRIP_WEBHOOK_URL', 'Address'), field('TRIP_WEBHOOK_KEY', 'Signing key')], ...at },
];

export default async function ({ start, check }) {
    let answer = { ok: false, message: 'The vault is locked.' };
    const h = await start({
        bots: [bot('ben', 'Ben'), bot('carlo', 'Carlo'), bot('hanna', 'Hanna')],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], claudeMd: '', knowledge: [], routines: [], messages: 0 } });
            if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines: [ROUTINE] });
            if (f.type === 'routine_hook_vault') await push({ type: 'routine_hook_vault', machine: 'desk', id: f.id, ...answer });
        },
    });
    const p = h.page;
    await h.push({ type: 'vault', machine: 'desk', entries: VAULT });
    await p.evaluate(() => openInfo('hanna'));
    await h.wait(300);
    await p.locator('#info-routines li.routine .r-text').first().click();
    await p.waitForSelector('#detail-dialog:not([hidden])');
    await p.click('#detail-dialog [data-action=hook-vault]');
    await p.waitForSelector('#hook-vault:not([hidden])');

    check('the prepared entry is chosen, others that do not fit are not offered', await p.inputValue('#hook-vault-entry') === 'v1' && (await p.locator('#hook-vault-entry option').count()) === 2);
    const text = await p.textContent('#hook-vault-body');
    check('the page says where each value goes, without a value', text.includes('TRIP_WEBHOOK_URL') && text.includes('TRIP_WEBHOOK_KEY') && !text.includes(HOOK.token) && !text.includes(HOOK.secret), text);
    const ticked = () => p.$$eval('#hook-vault-bots input:checked', (k) => k.map((x) => x.value));
    check('the routine\'s bot is ticked and on top', (await ticked()).join() === 'hanna' && (await p.locator('#hook-vault-bots input').first().inputValue()) === 'hanna');
    await p.uncheck('#hook-vault-bots input[value=hanna]');
    await p.click('#hook-vault-save');
    check('no bot ticked: says so, sends nothing', await p.isVisible('#hook-vault-error') && !h.sent.some((f) => f.type === 'routine_hook_vault'));
    await p.check('#hook-vault-bots input[value=hanna]');
    await p.check('#hook-vault-bots input[value=carlo]');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await p.click('#hook-vault-save');
    await h.wait(200);
    const f = h.sent.findLast((x) => x.type === 'routine_hook_vault');
    check('the frame names entry, fields and bots, no value', f?.entryId === 'v1' && f.urlName === 'TRIP_WEBHOOK_URL' && f.keyName === 'TRIP_WEBHOOK_KEY' && [...f.bots].sort().join() === 'carlo,hanna' && !f.replace
        && !JSON.stringify(f).includes(HOOK.token) && !JSON.stringify(f).includes(HOOK.secret), f);
    check('a failure is shown and can be tried again', (await p.textContent('#hook-vault-error')).includes('The vault is locked.') && await p.isEnabled('#hook-vault-save'));
    answer = { ok: true, entry: 'Alarm Webhook' };
    await p.click('#hook-vault-save');
    await h.wait(200);
    const done = await p.textContent('#hook-vault-body');
    check('success: says where and for whom, nothing left to save', done.includes('Alarm Webhook') && done.includes('Hanna') && done.includes('Carlo') && await p.isHidden('#hook-vault-save') && await p.isHidden('#hook-vault-error'), done);
    await p.click('#hook-vault [data-close]');
    check('closed, the routine is still there', await p.isHidden('#hook-vault') && await p.isVisible('#detail-dialog'));

    // filled already: a warning, and the frame says "replace"
    await h.push({ type: 'vault', machine: 'desk', entries: [{ ...VAULT[1], fields: VAULT[1].fields.map(({ missing: _m, ...x }) => x) }] });
    await p.click('#detail-dialog [data-action=hook-vault]');
    await p.selectOption('#hook-vault-entry', 'v1');
    check('a filled entry: warned', await p.isVisible('#hook-vault-body .warn'));
    await p.click('#hook-vault-save');
    await h.wait(200);
    check('… and replaced only on purpose', h.sent.findLast((x) => x.type === 'routine_hook_vault')?.replace === true);
}
