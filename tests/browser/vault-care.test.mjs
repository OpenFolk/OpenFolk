// Setup › Vault › "History" and "Key" (vault-care.js): old values without a value, brought back or deleted on their
// machine; the recovery key only on a click and gone when the page closes; a vault that does not open says so above the
// entries and opens with the recovery key.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const at = new Date().toISOString();
    let items = [
        { id: 'h1', at, kind: 'replaced', title: 'Shop', field: 'Password', by: 'anna' },
        { id: 'h2', at, kind: 'deleted', title: 'Hoster' },
    ];
    let key = { store: 'dpapi', protected: false, owner: true };
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk', folder: 'C:/www/shop' })],
        async onSend(f, push) {
            const history = () => push({ type: 'vault_history', machine: 'desk', items });
            const state = (more = {}) => push({ type: 'vault_key', machine: 'desk', state: key, ...more });
            if (f.type === 'vault_history') await history();
            if (f.type === 'vault_history_restore') await (f.id === 'h2' ? push({ type: 'error', request: f.type, message: 'Taken already' }) : (items = items.filter((x) => x.id !== f.id), history()));
            if (f.type === 'vault_history_delete') { items = f.id ? items.filter((x) => x.id !== f.id) : []; await history(); }
            if (f.type === 'vault_key') await state();
            if (f.type === 'vault_key_show') await state({ key: 'recovery-key-in-base64url' });
            if (f.type === 'vault_key_protect') { key = { ...key, protected: f.on }; await state(); }
            if (f.type === 'vault_key_restore') { if (f.key === 'right') { key = { store: 'dpapi', protected: true, owner: true }; await state(); } else await push({ type: 'error', request: f.type, message: 'Wrong key' }); }
        },
    });
    const p = h.page;
    onDialog(p, (d) => d.accept());
    const sent = (type) => h.sent.filter((f) => f.type === type);
    await h.push({ type: 'agents', online: ['desk'] });
    await h.push({ type: 'vault', entries: [] });
    await p.click('[data-tab=settings]');
    await h.wait(300);

    // ---- history
    await p.click('#settings-vault-history');
    await h.wait(200);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#vault-history-list li')].map((li) => li.textContent));
    check('history: entry and field, what happened, which bot; one machine needs no choice', (await rows()).length === 2 && (await rows())[0].includes('Shop: Password') && (await rows())[0].includes('overwritten · by Anna')
        && (await rows())[1].includes('entry deleted') && await p.isHidden('#vault-history-machine'), await rows());
    await p.click('#vault-history-list li:nth-child(1) button:nth-child(1)');
    await h.wait(250);
    check('brought back: the frame names the old value, the row goes', sent('vault_history_restore')[0]?.id === 'h1' && (await rows()).length === 1);
    await p.click('#vault-history-list li:nth-child(1) button:nth-child(1)');
    await h.wait(250);
    check('refused: the reason stands on the page', await p.textContent('#vault-history-error') === 'Taken already' && (await rows()).length === 1);
    await p.click('#vault-history-clear');
    await h.wait(250);
    check('the whole history deleted', sent('vault_history_delete').length === 1 && !sent('vault_history_delete')[0].id && (await rows())[0].includes('Nothing') && await p.isHidden('#vault-history-clear'));
    await p.keyboard.press('Escape');
    await h.wait(150);

    // ---- key
    await p.click('#settings-vault-key');
    await h.wait(200);
    check('key: a plain file is said, the recovery key is not shown by itself', (await p.textContent('#vault-key-state')).startsWith('Not protected') && await p.isHidden('#vault-key-shown') && !sent('vault_key_show').length && await p.isHidden('#vault-key-locked'));
    await p.click('#vault-key-show');
    await h.wait(200);
    check('shown on a click, to copy', await p.inputValue('#vault-key-shown') === 'recovery-key-in-base64url' && await p.isVisible('#vault-key-copy'));
    await p.click('#vault-key-protect');
    await h.wait(250);
    check('protected after the question', sent('vault_key_protect')[0]?.on === true && (await p.textContent('#vault-key-state')).startsWith('Protected') && await p.textContent('#vault-key-protect') === 'Remove protection');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await p.keyboard.press('Escape');
    await h.wait(150);
    check('closed: the recovery key is out of the page', await p.evaluate(() => /** @type {HTMLInputElement} */ (document.getElementById('vault-key-shown')).value) === '');

    // ---- a vault that does not open
    check('a vault that opens says nothing', await p.isHidden('#settings-vault-locked'));
    key = { store: 'dpapi', protected: true, locked: 'key', owner: true };
    await h.push({ type: 'vault_key', machine: 'desk', state: key });
    await h.wait(150);
    check('one that does not says so above the entries', await p.isVisible('#settings-vault-locked') && (await p.textContent('#settings-vault-locked')).includes('DESK'));
    await p.click('#settings-vault-locked-open');
    await h.wait(200);
    check('its page asks for the recovery key and offers no protecting', await p.isVisible('#vault-key-typed') && await p.isHidden('#vault-key-protect') && await p.isHidden('#vault-key-show'));
    await p.fill('#vault-key-typed', 'wrong');
    await p.click('#vault-key-open');
    await h.wait(200);
    check('a wrong one: the reason', await p.textContent('#vault-key-error') === 'Wrong key');
    await p.fill('#vault-key-typed', 'right');
    await p.keyboard.press('Enter');
    await h.wait(250);
    check('the right one: open, the notice is gone', await p.isHidden('#vault-key-locked') && await p.isHidden('#vault-key-error') && await p.evaluate(() => document.getElementById('settings-vault-locked')?.hidden));

    // ---- another admin account of the machine
    await h.push({ type: 'vault_key', machine: 'desk', state: { store: 'dpapi', protected: true, owner: false } });
    await h.wait(150);
    check('not the owner: neither shown nor protected', await p.isHidden('#vault-key-recovery') && await p.isHidden('#vault-key-protect'));
}
