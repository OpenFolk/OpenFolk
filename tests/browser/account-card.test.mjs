// The card of create_account: "Apply" makes the account from this device at the relay, and only then answers the bot
// with its id; a refusal of the relay goes back as the reason.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    let taken = false;
    const h = await start({
        bots: [bot('dev', 'Dev', { machine: 'desk' })],
        auth: () => ({ type: 'auth', ok: true, account: { id: 'main', name: 'Alex', admin: true } }),
        onSend: async (f, push) => {
            if (f.type !== 'account_create') return;
            if (taken) await push({ type: 'error', code: 'account_name_taken', request: 'account_create', message: 'taken' });
            else await push({ type: 'account_created', account: { id: 'workshop', name: f.name, admin: false, created: '' }, pair: { token: 'tok', expiresAt: '2026-12-23T09:15:00Z' } });
        },
    });
    const p = h.page;
    const card = (id, account) => ({ type: 'approval', machine: 'desk', approval: { id, chatId: 'dev', botId: 'dev', kind: 'tool', tool: 'openfolk_account_proposal', summary: 'Dev wants to create an account', detail: 'Name: Workshop', ts: new Date().toISOString(), account } });
    const replies = () => h.sent.filter((f) => f.type === 'approval_reply');
    const created = () => h.sent.filter((f) => f.type === 'account_create');
    const press = async (id, text) => {
        await p.locator(`.approval[data-approval=${id}] .actions button`, { hasText: text }).click();
        await h.wait(200);
    };
    await h.openChat('Dev');

    await h.push(card('no', { name: 'Workshop' }));
    await h.wait(200);
    check('the card has "Not now" and "Apply"', (await p.locator('.approval[data-approval=no] .actions button').allTextContents()).join('|') === 'Not now|Apply');
    await press('no', 'Not now');
    check('"Not now": refused, no account', replies().at(-1)?.allow === false && created().length === 0, replies());

    await h.push(card('yes', { name: 'Workshop', reach: 'admins', machines: ['desk'] }));
    await h.wait(200);
    await press('yes', 'Apply');
    check('"Apply": the relay gets the account, never an admin', JSON.stringify(created()) === JSON.stringify([{ type: 'account_create', name: 'Workshop', admin: false, reach: 'admins', machines: ['desk'] }]), created());
    const ok = replies().at(-1);
    check('… the bot gets its id', ok?.id === 'yes' && ok.allow === true && ok.answers?.account === 'workshop', ok);
    check('… no invitation is asked for, this device stays in its account', !h.sent.some((f) => f.type === 'pair_link'));

    taken = true;
    await h.push(card('dup', { name: 'Workshop' }));
    await h.wait(200);
    await press('dup', 'Apply');
    const bad = replies().at(-1);
    check('a name that is taken: refused with the reason', bad?.id === 'dup' && bad.allow === false && /exist/i.test(bad.message ?? ''), bad);

    await p.evaluate(() => { state.account.admin = false; });
    await h.push(card('guest', { name: 'Workshop' }));
    await h.wait(200);
    const before = created().length;
    await press('guest', 'Apply');
    check('no admin: nothing goes to the relay', created().length === before && replies().at(-1)?.id === 'guest' && replies().at(-1).allow === false, replies().at(-1));
}
