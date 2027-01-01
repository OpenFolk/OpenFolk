// A relay without a public name (the desktop app "on this computer"): "Person" offers a user name at the mailbox, says
// why one is refused, and then shows the short address; Setup has the switch and the recovery code.
import { bot } from './harness.mjs';

const HOST = 'chat.example.org';

export default async function ({ start, check }) {
    let box = { host: HOST, available: true, on: false, connected: false };
    let me = { address: null, link: null, fingerprint: null, policy: 'requests' };
    const h = await start({
        bots: [bot('anna', 'Anna')],
        auth: () => ({ type: 'auth', ok: true, account: { id: 'main', name: 'Marco', admin: true } }),
        onSend: async (f, push, z, reply) => {
            const relay = (extra = {}) => reply({ type: 'federation', enabled: true, host: null, domain: null, blocked: [], mailbox: { ...box, ...extra } });
            const contacts = () => reply({ type: 'contacts', machine: 'desk', list: [{ address: `lisa@${HOST}`, name: 'Lisa', state: 'accepted', verified: false, keyChanged: false, requestSent: false, safetyNumber: '1' }].slice(0, me.address ? 1 : 0), me });
            if (f.type === 'auth') { await reply({ type: 'people', machine: 'desk', list: [], chats: [] }); await contacts(); }
            if (f.type === 'accounts') await reply({ type: 'accounts', list: [{ id: 'main', name: 'Marco', handle: 'marco', admin: true, created: '2026-10-01T08:00:00Z', reach: 'all' }], current: 'main' });
            if (f.type === 'federation') await relay();
            if (f.type === 'mailbox_set' && f.name === 'lisa') await relay({ error: f.recovery ? 'recovery' : 'taken' });
            if (f.type === 'mailbox_set' && f.name === 'marco') {
                box = { ...box, name: 'marco', recovery: 'ABCDE-FGHJK-LMNPQ-RSTUV', on: true, connected: true };
                me = { ...me, address: `marco@${HOST}`, link: `https://${HOST}/u/marco#k=x`, fingerprint: 'x' };
                await relay();
                await contacts();
            }
            if (f.type === 'mailbox_set' && 'on' in f) {
                box = { ...box, on: f.on };
                await relay();
            }
            if (f.type === 'contact_add') await reply({ type: 'contact_added', machine: 'desk', address: f.address, error: 'unknown' });
        },
    });
    const p = h.page;
    const menu = () => p.textContent('#new-menu');
    const sets = () => h.sent.filter((f) => f.type === 'mailbox_set');
    await h.wait(200);
    await p.click('#new-bar [data-new="menu"]');
    await p.click('#new-menu [data-new="person"]');
    check('without an address "Person" offers a user name and says over whom it runs', (await menu()).includes('you need a user name') && (await menu()).includes(HOST) && await p.isVisible('#new-menu [data-el=mailbox-name]'), await menu());
    check('… nothing was asked yet', sets().length === 0);
    const fits = await p.evaluate(() => { const r = document.getElementById('new-menu').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth - 8 && r.top >= 0 && r.bottom <= innerHeight; });
    check('… and the menu fits the window', fits);
    check('… without a word about people on this relay, where there are none', !(await menu()).includes('on this relay'), await menu());
    await p.fill('#new-menu [data-el=mailbox-name]', '@Lisa');
    await p.press('#new-menu [data-el=mailbox-name]', 'Enter');
    await h.wait(200);
    check('a name taken: said at the field, with a place for the recovery code', sets().length === 1 && sets()[0].name === 'lisa' && (await menu()).includes('“lisa” is taken') && await p.isVisible('#new-menu [data-el=mailbox-recovery]'), await menu());
    check('… and not marked as saved', await p.locator('.field-saved, .field-saved-mark').count() === 0);
    await p.fill('#new-menu [data-el=mailbox-recovery]', 'WRONG');
    await p.press('#new-menu [data-el=mailbox-recovery]', 'Enter');
    await h.wait(200);
    check('… a wrong code too', sets().at(-1).recovery === 'WRONG' && (await menu()).includes('does not belong to “lisa”'), await menu());
    await p.fill('#new-menu [data-el=mailbox-recovery]', '');
    await p.fill('#new-menu [data-el=mailbox-name]', 'marco');
    await p.click('#new-menu [data-el=mailbox-form] button');
    await h.wait(300);
    check('a free name: the menu goes on with the short address and the contacts', (await menu()).includes('Your address: @marco') && (await menu()).includes('Lisa · @lisa') && await p.locator('#new-menu [data-el=mailbox-form]').count() === 0, await menu());
    await p.fill('#new-menu [data-el=contact-address]', '@Felix');
    await p.press('#new-menu [data-el=contact-address]', 'Enter');
    await h.wait(100);
    check('a name alone means one at the mailbox', h.sent.findLast((f) => f.type === 'contact_add')?.address === `felix@${HOST}`);
    await p.evaluate(() => document.getElementById('top-notice')?.remove());

    await p.evaluate(() => openAccounts());
    await h.wait(300);
    const card = () => p.textContent('#relay-chats-card');
    check('Setup: address, switch and recovery code', (await card()).includes(`@marco (marco@${HOST})`) && (await card()).includes('ABCDE-FGHJK-LMNPQ-RSTUV') && await p.isChecked('#mailbox-on'), await card());
    check('… not the hint about a missing public name', !(await card()).includes('is not known yet'));
    await p.click('#mailbox-on');
    await h.wait(200);
    check('the switch goes to the relay', sets().at(-1).on === false && !(await p.isChecked('#mailbox-on')));
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
