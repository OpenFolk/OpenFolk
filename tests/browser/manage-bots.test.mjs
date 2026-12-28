// The right to create and manage bots: an admin's switch in an account's "Edit" dialog (account_update manageBots), and
// an app without the right: nothing offers a new bot, the settings, a copy or the removal of one.
import { bot } from './harness.mjs';

const MAIN = { id: 'main', name: 'Alex', admin: true, reach: 'all', created: '', manageBots: true };
const ERIK = { id: 'erik', name: 'Erik', admin: false, reach: 'all', created: '2026-11-15T08:00:00Z', manageBots: true };
const OLD = { id: 'old', name: 'Olga', admin: false, reach: 'all', created: '2026-11-15T08:00:00Z' };

export default async function ({ start, check }) {
    const accounts = [MAIN, { ...ERIK }, OLD, { ...ERIK, id: 'ada', name: 'Ada', admin: true }];
    const h = await start({
        bots: [bot('dev', 'Dev', { machine: 'desk' })],
        auth: () => ({ type: 'auth', ok: true, account: { id: 'main', name: 'Alex', admin: true } }),
        onSend: async (f, push) => {
            if (f.type === 'account_update') Object.assign(accounts.find((a) => a.id === f.id), f.manageBots === undefined ? {} : { manageBots: f.manageBots });
            if (f.type === 'accounts' || f.type === 'account_update') await push({ type: 'accounts', list: accounts, current: 'main', machines: [{ name: 'desk' }] });
        },
    });
    const p = h.page;
    const box = '#settings-dialog input[name="manage-bots"]';
    const edit = async (name) => {
        await p.evaluate(() => openAccounts());
        await h.wait(150);
        await p.locator('#accounts-list li').filter({ hasText: name }).locator('button', { hasText: 'Edit' }).evaluate((k) => k.click()); // a longer list is folded
        await h.wait(200);
    };
    await edit('Erik');
    check('the switch is on at first', await p.isChecked(box));
    await p.uncheck(box);
    await h.wait(150);
    const update = h.sent.findLast((f) => f.type === 'account_update');
    check('off: saved at once', JSON.stringify(update) === JSON.stringify({ type: 'account_update', id: 'erik', manageBots: false }), update);
    await p.keyboard.press('Escape');
    await h.wait(150);
    await edit('Erik');
    check('… and still off when opened again', !(await p.isChecked(box)));
    await p.keyboard.press('Escape');
    await h.wait(150);
    await edit('Olga');
    check('a relay from before the right: no switch', await p.locator(box).count() === 0);
    await p.keyboard.press('Escape');
    await h.wait(150);
    await edit('Ada');
    check('an admin: no switch', await p.locator(box).count() === 0);
    await p.keyboard.press('Escape');
    await h.wait(150);

    // ---- the app of an account with and without the right
    const g = await start({ bots: [bot('dev', 'Dev', { machine: 'desk' })] });
    g.page.setDefaultTimeout(5000);
    const q = g.page;
    const newKinds = async () => {
        await q.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('[data-new="menu"]')).click());
        await g.wait(150);
        const kinds = await q.evaluate(() => [...document.querySelectorAll('#new-menu [data-new]')].map((k) => k.dataset.new));
        await q.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('[data-new="menu"]')).click()); // closes it again
        await g.wait(100);
        return kinds;
    };
    const rowActions = async () => {
        await q.locator('#chat-list li', { hasText: 'Dev' }).first().dispatchEvent('contextmenu');
        await g.wait(150);
        const list = await q.evaluate(() => [...document.querySelectorAll('#row-menu [data-action]')].map((k) => k.dataset.action)); // also those behind "more"
        await q.evaluate(() => { document.getElementById('row-menu').hidden = true; });
        await g.wait(100);
        return list;
    };
    const managing = (list) => ['edit', 'duplicate', 'delete'].filter((a) => list.includes(a)).join();
    check('with the right: a new bot in the menu', (await newKinds()).includes('bot'));
    const all = await rowActions();
    check('… and copying one', managing(all) === 'duplicate', all);
    await q.evaluate(() => openInfo('dev'));
    await g.wait(200);
    const remove = q.locator('#info-danger button[data-action="delete"]');
    check('… its page has the settings and the removal', await q.isVisible('#info-edit') && await remove.count() === 1);
    await g.push({ type: 'people', machine: 'desk', list: [], chats: [], manageBots: false });
    await g.wait(150);
    check('taken away while the page is open: settings and removal go at once', await q.isHidden('#info-edit') && await remove.count() === 0);
    const kinds = await newKinds();
    check('without it: no new bot, the rest of the menu stays', !kinds.includes('bot') && kinds.includes('group'), kinds);
    const few = await rowActions();
    check('… no settings, copy or removal of a bot, the rest stays', managing(few) === '' && few.includes('mute'), few);
    await g.push({ type: 'people', machine: 'desk', list: [], chats: [], manageBots: true });
    await g.wait(200);
    check('given back: the settings are there at once', await q.isVisible('#info-edit'));
}
