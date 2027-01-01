// The card of set_account: "Apply" changes name and picture of this device's own account at the relay, and only the
// relay's list with the change answers the bot; a refusal goes back as the reason.
import { bot } from './harness.mjs';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export default async function ({ start, check }) {
    const own = { id: 'main', name: 'Main', admin: true, created: '' };
    const list = () => ({ type: 'accounts', list: [{ ...own }], current: 'main' });
    let taken = false;
    const h = await start({
        bots: [bot('dev', 'Dev', { machine: 'desk' })],
        auth: () => ({ type: 'auth', ok: true, account: { id: 'main', name: 'Main', admin: true } }),
        onSend: async (f, push) => {
            if (f.type !== 'account_update') return;
            if (taken) return push({ type: 'error', code: 'account_name_taken', request: 'account_update', message: 'taken' });
            // a list on its way from before the change comes first
            await push(list());
            check('a list without the change does not answer the bot', !h.sent.some((x) => x.type === 'approval_reply' && x.allow));
            if (f.name) own.name = f.name;
            if (f.avatar) own.avatar = f.avatar;
            else if (f.avatar === null) delete own.avatar;
            await push(list());
        },
    });
    const p = h.page;
    const card = (id, accountChange) => ({ type: 'approval', machine: 'desk', approval: { id, chatId: 'dev', botId: 'dev', kind: 'tool', tool: 'openfolk_account_change', summary: 'Dev wants to change how others see your account', detail: 'Name: Main → Rudolf', ts: new Date().toISOString(), accountChange } });
    const replies = () => h.sent.filter((f) => f.type === 'approval_reply');
    const updates = () => h.sent.filter((f) => f.type === 'account_update');
    const press = async (id, text) => {
        await p.locator(`.approval[data-approval=${id}] .option`, { hasText: text }).click();
        await h.wait(300);
    };
    await h.openChat('Dev');

    await h.push(card('no', { id: 'main', name: 'Rudolf', avatar: PNG }));
    await h.wait(200);
    check('the card has "Apply" and "Not now"', (await p.locator('.approval[data-approval=no] .option strong').allTextContents()).join('|') === 'Apply|Not now');
    check('… and shows the new picture', await p.locator('.approval[data-approval=no] .approval-picture img').getAttribute('src') === PNG);
    await press('no', 'Not now');
    check('"Not now": refused, nothing changed', replies().at(-1)?.allow === false && updates().length === 0, replies());

    await h.push(card('other', { id: 'kim', name: 'Rudolf' }));
    await h.wait(200);
    await press('other', 'Apply');
    check('the card of another account: nothing goes to the relay', updates().length === 0 && replies().at(-1)?.id === 'other' && replies().at(-1).allow === false, replies().at(-1));

    await h.push(card('yes', { id: 'main', name: 'Rudolf', avatar: PNG }));
    await h.wait(200);
    await press('yes', 'Apply');
    check('"Apply": the relay gets name and picture of the own account, nothing else', JSON.stringify(updates()) === JSON.stringify([{ type: 'account_update', id: 'main', name: 'Rudolf', avatar: PNG }]), updates());
    const ok = replies().at(-1);
    check('… the bot gets the account\'s id', ok?.id === 'yes' && ok.allow === true && ok.answers?.account === 'main', ok);
    check('… the app shows the new name', await p.evaluate(() => state.account.name) === 'Rudolf');

    await h.push(card('off', { id: 'main', avatar: '' }));
    await h.wait(200);
    // the check in onSend is about the first change only
    h.sent.length = 0;
    await press('off', 'Apply');
    check('no picture: the relay gets null', updates().at(-1)?.avatar === null && replies().at(-1)?.allow === true, updates().at(-1));

    taken = true;
    await h.push(card('dup', { id: 'main', name: 'Kim' }));
    await h.wait(200);
    await press('dup', 'Apply');
    const bad = replies().at(-1);
    check('a name that is taken: refused with the reason', bad?.id === 'dup' && bad.allow === false && /exist/i.test(bad.message ?? ''), bad);
}
