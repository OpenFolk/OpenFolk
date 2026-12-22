// Password managers behind the vault (password-managers.js): Setup › Vault › Tools lists those set up among 1Password,
// Bitwarden Secrets Manager and KeePassXC with what the machine reports, "Add" offers the others beside the API keys
// (since 2026-12-22), a manager's page shows the steps, takes the access write-only and lets the
// lead of all bots set it up in its chat; a vault entry shows the reference of a field in place of its value.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    let status = [
        { id: '1password', installed: true, version: '2.42.0', hasSecret: true, connected: true },
        { id: 'bitwarden', installed: false, hasSecret: false, connected: false },
        { id: 'keepassxc', installed: true, version: '2.7.9', hasSecret: false, connected: false, error: 'Invalid credentials' },
    ];
    const h = await start({
        bots: [bot('chief', 'Charlotte', { machine: 'desk', folder: 'C:/www' }), bot('anna', 'Anna', { machine: 'desk', folder: 'C:/www/shop' })],
        async onSend(f, push) {
            if (f.type === 'password_managers') await push({ type: 'password_managers', machine: 'desk', managers: status });
            if (f.type === 'password_manager_save') {
                status = status.map((s) => (s.id === f.manager ? { ...s, ...(f.secret !== undefined ? { hasSecret: f.secret !== '', connected: f.secret !== '' && s.installed } : {}), ...(f.database !== undefined ? { database: f.database } : {}) } : s));
                await push({ type: 'password_managers', machine: 'desk', managers: status });
            }
        },
    });
    const p = h.page;
    const now = new Date().toISOString();
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', lead: 'chief', updatedAt: now } });
    await h.push({ type: 'vault', entries: [{ id: 'v1', name: 'HOSTER_PASSWORD', title: 'Hoster', note: '', bots: null, createdAt: now, updatedAt: now, fields: [
        { id: 'a', label: 'User', name: 'HOSTER_USER', secret: false, value: 'deploy' },
        { id: 'b', label: 'Password', name: 'HOSTER_PASSWORD', secret: true, ref: 'op://Bots/Hoster/password' },
    ] }] });
    await p.click('[data-tab=settings]');
    await h.wait(300);

    const rows = () => p.evaluate(() => [...document.querySelectorAll('#settings-tools-list li[data-manager]')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
    const list = await rows();
    check('Tools asks the machine and lists only the manager set up, with its state', h.sent.some((f) => f.type === 'password_managers') && list.length === 1
        && list[0].includes('1Password') && list[0].includes('DESK: connected'), list);
    check('its row opens its settings by an icon with a tooltip', await p.getAttribute('#settings-tools-list li[data-manager="1password"] .pm-open', 'aria-label') === 'Settings of 1Password');
    await p.click('#settings-ai-add');
    await h.wait(150);
    const offered = await p.evaluate(() => [...document.querySelectorAll('#settings-ai-provider option')].filter((o) => !o.hidden && o.value.startsWith('pm:')).map((o) => o.value).join());
    check('"Add" offers the managers not set up beside the keys', offered === 'pm:bitwarden,pm:keepassxc', offered);
    await p.selectOption('#settings-ai-provider', 'pm:bitwarden');
    check('a manager chosen: no key field, "Next"', await p.isHidden('#settings-ai-key-row') && (await p.textContent('#settings-ai-save')) === 'Next');
    await p.keyboard.press('Escape');
    await h.wait(150);
    check('the vault entry says where its value comes from', (await p.textContent('#settings-vault-list')).includes('from 1Password'));

    // the form of the entry: the reference readable in the secret field, the hint about references
    await p.click('#settings-vault-list li[data-id=v1] .vault-edit');
    await h.wait(200);
    const field = await p.evaluate(() => { const i = [...document.querySelectorAll('#settings-vault-fields .vf-value')][1]; return { type: i.type, value: i.value }; });
    check('the form shows the reference of a secret field as text', field.type === 'text' && field.value === 'op://Bots/Hoster/password', field);
    check('… and says that a reference works in place of a value', (await p.textContent('#settings-vault-form')).includes('op://vault/item/field'));
    await p.keyboard.press('Escape');
    await h.wait(150);

    // Bitwarden's page by "Add": steps, the token write-only
    await p.click('#settings-ai-add');
    await h.wait(150);
    await p.selectOption('#settings-ai-provider', 'pm:bitwarden');
    await p.click('#settings-ai-save');
    await h.wait(250);
    check('… then listed while being set up', (await rows()).some((r) => r.includes('Bitwarden')));
    check('a page of its own: the name, the state, three steps, the reference', (await p.textContent('#settings-dialog-title')) === 'Bitwarden Secrets Manager'
        && (await p.textContent('#settings-pm-status')).includes('DESK: not installed') && (await p.$$('#settings-pm-steps li')).length === 3 && (await p.textContent('#settings-pm-ref')).includes('bws://'));
    check('one machine: no choice of machines; no database fields for Bitwarden', await p.isHidden('#settings-pm-machine-row') && await p.isHidden('#settings-pm-database-row'));
    await p.fill('#settings-pm-secret', 'bws-access-token-123');
    await p.press('#settings-pm-secret', 'Enter');
    await h.wait(200);
    const saved = h.sent.findLast((f) => f.type === 'password_manager_save');
    check('the token goes to the machine with Enter, the field is empty again', saved.manager === 'bitwarden' && saved.secret === 'bws-access-token-123' && (await p.inputValue('#settings-pm-secret')) === '', saved);
    check('stored: "Remove access" shows', await p.isVisible('#settings-pm-remove'));
    await p.click('#settings-pm-remove');
    await h.wait(200);
    check('"Remove access" sends an empty one', h.sent.findLast((f) => f.type === 'password_manager_save').secret === '' && await p.isHidden('#settings-pm-remove'));

    // KeePassXC: the database's path
    await p.keyboard.press('Escape');
    await h.wait(150);
    await p.click('#settings-ai-add');
    await h.wait(150);
    await p.selectOption('#settings-ai-provider', 'pm:keepassxc');
    await p.click('#settings-ai-save');
    await h.wait(250);
    check('KeePassXC: the reason it is not connected, the fields for its files', (await p.textContent('#settings-pm-status')).includes('Invalid credentials') && await p.isVisible('#settings-pm-database') && await p.isVisible('#settings-pm-keyfile'));
    await p.fill('#settings-pm-database', 'C:/keys/bots.kdbx');
    await p.press('#settings-pm-database', 'Tab');
    await h.wait(200);
    const db = h.sent.findLast((f) => f.type === 'password_manager_save');
    check('the database path saves by itself, without a secret', db.manager === 'keepassxc' && db.database === 'C:/keys/bots.kdbx' && db.secret === undefined, db);
    await p.screenshot({ path: '.shots/pm-page.png' }).catch(() => {});

    // the lead sets it up in its chat
    check('the lead of all bots offers to set it up', (await p.textContent('#settings-pm-lead')) === 'Charlotte sets it up with you');
    await p.click('#settings-pm-lead');
    await h.wait(300);
    const setup = h.sent.findLast((f) => f.type === 'password_manager_setup');
    check('… its machine gets the job for this manager and machine', setup?.manager === 'keepassxc' && setup.machine === 'desk', setup);

    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
