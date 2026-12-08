// The vault in the settings, as a password manager: admins see the logins with their logo and manage them as a phone page
// (title, website, fields with label, value and variable, which bots); a secret value is write-only and travels only in
// the save frame, a user name stays readable; an invited person does not see the block.
import { onDialog } from './harness.mjs';

const MAIN = { id: 'main', name: 'Alex', admin: true };
const GUEST = { id: 'erik', name: 'Erik', admin: false };
const byDevice = (keys) => (f) => (f.device && keys[f.device] ? { type: 'auth', ok: true, account: keys[f.device] } : { type: 'auth', ok: false, code: 'device_logged_out', message: 'no', loggedOut: true });
const bot = (id, name, area) => ({ id, name, area, role: '', folder: `C:/w/${id}`, model: 'default', tone: '', avatar: '', approval: 'risky', machine: 'desk' });
const ENTRY = { id: 'e1', name: 'HETZNER_API_TOKEN', note: 'Cloud', bots: null, createdAt: '2026-11-21T10:00:00Z', updatedAt: '2026-11-21T10:00:00Z' };
const ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

export default async function ({ start, check }) {
    // ---- a relay with accounts: the admin
    const vault = [ENTRY];
    const h = await start({
        auth: byDevice({ test: MAIN }), bots: [bot('cloud', 'Carlo', 'Cloud'), bot('mail', 'Marie', 'Mail')],
        onSend: async (f, push) => {
            if (f.type === 'vault_save') {
                if (f.entry.name === 'TAKEN_NAME' || f.entry.fields?.some((x) => x.name === 'TAKEN_NAME')) { await push({ type: 'error', request: 'vault_save', message: 'There is an entry of that name already.' }); return; }
                const old = vault.find((e) => e.id === f.entry.id);
                // as the backend: the secret values stay behind, the logo comes for the website
                const fields = f.entry.fields?.map(({ value, ...x }) => (x.secret ? x : { ...x, value }));
                const e = { ...(old ?? { id: 'e' + (vault.length + 1), createdAt: '2026-11-21T11:00:00Z' }), name: f.entry.name, title: f.entry.title, url: f.entry.url, fields, ...(f.entry.url ? { icon: ICON } : {}), note: f.entry.note, bots: f.entry.bots, updatedAt: '2026-11-21T11:00:00Z' };
                if (old) vault[vault.indexOf(old)] = e; else vault.push(e);
                await push({ type: 'vault', entries: [...vault] });
            }
            if (f.type === 'vault_delete') {
                vault.splice(vault.findIndex((e) => e.id === f.id), 1);
                await push({ type: 'vault', entries: [...vault] });
            }
        },
    });
    const p = h.page;
    onDialog(p, (d) => d.accept());
    await h.push({ type: 'vault', entries: [...vault] });
    await p.click('[data-tab=settings]');
    await h.wait(150);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#settings-vault-list li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
    check('the admin sees the block with the entry from before by its name, its note and "all bots", the initial for a logo', await p.isVisible('#settings-vault') && (await rows())[0].includes('HETZNER_API_TOKEN')
        && (await rows())[0].includes('Cloud') && (await rows())[0].includes('all bots') && (await p.textContent('#settings-vault-list li[data-id=e1] .vault-logo')) === 'H');
    check('the backend sent no value', await p.evaluate(() => window.state.vault.every((e) => !('value' in e))));

    // ---- a new entry: the form is a page on the phone with user name and password to start with
    await p.click('#settings-vault-add');
    await h.wait(150);
    const field = (n, cls) => `#settings-vault-fields .vault-field:nth-child(${n}) ${cls}`;
    const page = await p.evaluate(() => {
        const d = document.getElementById('settings-dialog');
        const r = d.querySelector('.dialog').getBoundingClientRect();
        const rows = [...document.querySelectorAll('#settings-vault-fields .vault-field')].map((x) => `${x.querySelector('.vf-label').value}:${x.querySelector('.vf-value').type}`);
        return { shown: !d.hidden, full: r.width >= window.innerWidth - 1 && r.height >= window.innerHeight - 1, title: document.getElementById('settings-dialog-title').textContent, rows };
    });
    check('the form fills the phone screen, titled, user name as text and password as a password field', page.shown && page.full && page.title === 'New vault entry' && page.rows.join('|') === 'User name:text|Password:password', page);
    await p.click('#settings-vault-save');
    await h.wait(100);
    check('without a title: refused in the form, nothing sent', (await p.textContent('#settings-vault-error')).includes('title') && !h.sent.some((f) => f.type === 'vault_save'));
    await p.fill('#settings-vault-title', 'All-Inkl KAS');
    await p.fill('#settings-vault-url', 'kas.all-inkl.com');
    const names = await p.evaluate(() => [...document.querySelectorAll('#settings-vault-fields .vf-name')].map((x) => x.value));
    check('the variables follow title and label', names.join() === 'ALL_INKL_KAS_USER,ALL_INKL_KAS_PASSWORD', names);
    await p.fill(field(1, '.vf-value'), 'w0123456');
    await p.fill(field(2, '.vf-value'), 'short');
    await p.click('#settings-vault-save');
    check('a short secret: refused in the form', (await p.textContent('#settings-vault-error')).includes('6') && !h.sent.some((f) => f.type === 'vault_save'));
    await p.fill(field(2, '.vf-value'), 'pw-secret-1');
    await p.fill(field(2, '.vf-name'), 'allinkl_kas_password');
    await p.click('#settings-vault-field-add');
    await p.fill(field(3, '.vf-label'), 'FTP-Server');
    await p.uncheck(field(3, '.vf-secret'));
    await p.fill(field(3, '.vf-value'), 'w0123456.kasserver.com');
    await p.fill('#settings-vault-note', 'server-tests.de');
    await p.selectOption('#settings-vault-bots', 'some');
    check('"only the bots ticked" shows the bots', await p.isVisible('#settings-vault-bot-list') && (await p.locator('#settings-vault-bot-list input').count()) === 2);
    await p.check('#settings-vault-bot-list input[value=cloud]');
    await p.click('#settings-vault-save');
    await h.wait(200);
    const saved = h.sent.find((f) => f.type === 'vault_save');
    const shape = saved && saved.entry.fields.map((x) => `${x.label}:${x.name}:${x.secret}:${x.value}`).join('|');
    check('saved: title, website with https, the fields with their variables in capitals, the password as the main field', saved && saved.entry.id === '' && saved.entry.title === 'All-Inkl KAS'
        && saved.entry.url === 'https://kas.all-inkl.com' && saved.entry.name === 'ALLINKL_KAS_PASSWORD' && JSON.stringify(saved.entry.bots) === '["cloud"]'
        && shape === 'User name:ALL_INKL_KAS_USER:false:w0123456|Password:ALLINKL_KAS_PASSWORD:true:pw-secret-1|FTP-Server:ALL_INKL_KAS_FTP_SERVER:false:w0123456.kasserver.com', shape);
    const row = () => p.evaluate(() => document.querySelector('#settings-vault-list li[data-id=e2]')?.textContent.replace(/\s+/g, ' ').trim() ?? '');
    check('the list arrived: the form is closed, the login with title, host, user name, its fields and its bot', await p.isHidden('#settings-dialog') && (await rows()).length === 2
        && /All-Inkl KAS.*kas\.all-inkl\.com.*w0123456.*User name, Password, FTP-Server/.test(await row()) && (await row()).includes('Carlo'), await row());
    check('… with the website\'s logo', (await p.getAttribute('#settings-vault-list li[data-id=e2] img.vault-logo', 'src')) === ICON);
    check('… sorted by title', (await rows())[0].includes('All-Inkl') && (await rows())[1].includes('HETZNER'));

    // ---- editing: the user name shows, the password stays unless a new one is typed; a refusal stays in the form
    await p.click('#settings-vault-list li[data-id=e2] button');
    await h.wait(150);
    const edit = await p.evaluate(() => ({
        title: document.getElementById('settings-vault-title').value,
        rows: [...document.querySelectorAll('#settings-vault-fields .vault-field')].map((x) => `${x.querySelector('.vf-value').value}|${x.querySelector('.vf-value').placeholder}`),
        bots: document.getElementById('settings-vault-bots').value,
    }));
    check('the form of a login: title, the user name readable, the password empty with "stored"', edit.title === 'All-Inkl KAS' && edit.rows[0] === 'w0123456|' && edit.rows[1].startsWith('|Stored') && edit.bots === 'some', edit);
    check('editing: no Save button, "Close" instead of "Cancel"', !(await p.isVisible('#settings-vault-save')) && (await p.textContent('#settings-vault-cancel')) === 'Close');
    await p.fill(field(1, '.vf-name'), 'TAKEN_NAME');
    await h.wait(1200);
    const refused = h.sent.findLast((f) => f.type === 'vault_save');
    check('a change saves by itself, without a new password none is sent; the backend\'s refusal shows in the open form', refused && refused.entry.id === 'e2' && !('value' in refused.entry.fields[1])
        && await p.isVisible('#settings-dialog') && (await p.textContent('#settings-vault-error')).includes('already'));
    await p.fill(field(1, '.vf-name'), 'ALLINKL_KAS_LOGIN');
    await p.click(field(3, '.round'));
    await p.selectOption('#settings-vault-bots', 'all');
    await h.wait(300);
    await p.click('#settings-vault-cancel');
    await h.wait(150);
    const changed = h.sent.findLast((f) => f.type === 'vault_save');
    check('a field removed and all bots chosen: saved, the form closed', await p.isHidden('#settings-dialog') && changed.entry.fields.length === 2 && changed.entry.bots === null && (await rows())[0].includes('all bots'), changed?.entry);

    // ---- deleting asks
    await p.click('#settings-vault-list li[data-id=e1] button.vault-trash');
    await h.wait(150);
    check('deleted after the question', h.sent.some((f) => f.type === 'vault_delete' && f.id === 'e1') && (await rows()).length === 1 && (await rows())[0].includes('All-Inkl'));

    // ---- prepared by a bot (vault_add without a value): the list says which values are missing, the form waits for them
    vault.push({ id: 'p1', name: 'STRIPE_TEST_SECRET_KEY', title: 'Stripe (Test)', note: '', bots: ['cloud'], by: 'cloud', createdAt: '2026-12-07T10:00:00Z', updatedAt: '2026-12-07T10:00:00Z', fields: [
        { id: 'a', label: 'Secret key', name: 'STRIPE_TEST_SECRET_KEY', secret: true, missing: true },
        { id: 'b', label: 'Publishable key', name: 'STRIPE_TEST_PUBLISHABLE_KEY', secret: false, value: '', missing: true },
    ] });
    await h.push({ type: 'vault', entries: [...vault] });
    await h.wait(100);
    check('a prepared login: the list names the values that are missing', (await p.textContent('#settings-vault-list li[data-id=p1] .vault-missing')) === 'Value missing: Secret key, Publishable key');
    await p.click('#settings-vault-list li[data-id=p1] button');
    await h.wait(150);
    const waiting = await p.evaluate(() => [...document.querySelectorAll('#settings-vault-fields .vault-field')].map((x) => `${x.querySelector('.vf-label').value}|${x.querySelector('.vf-value').placeholder}`));
    check('its form: both values ask to be typed in', waiting.join(',') === 'Secret key|Type the value in here,Publishable key|Type the value in here', waiting);
    await p.fill(field(1, '.vf-value'), 'sk_test_0123456789'); // gitleaks:allow
    await h.wait(1200);
    const filled = h.sent.findLast((f) => f.type === 'vault_save');
    check('one value typed: saved by itself with that value, the other field stays prepared', filled && filled.entry.id === 'p1'
        && filled.entry.fields.map((x) => `${x.name}:${x.value}`).join('|') === 'STRIPE_TEST_SECRET_KEY:sk_test_0123456789|STRIPE_TEST_PUBLISHABLE_KEY:undefined', filled?.entry.fields);
    await p.click('#settings-vault-cancel');
    await h.wait(150);

    // ---- asleep: nothing to change
    await h.push({ type: 'agents', online: [] });
    await h.wait(100);
    check('all machines asleep: the hint, add and edit disabled', await p.isVisible('#settings-vault-asleep') && await p.isDisabled('#settings-vault-add') && await p.isDisabled('#settings-vault-list li button'));
    await h.close();

    // ---- an invited person: no block, whatever a backend sends
    const g = await start({ auth: byDevice({ test: GUEST }) });
    await g.push({ type: 'vault', entries: [] });
    await g.page.click('[data-tab=settings]');
    await g.wait(150);
    check('an invited person does not see the vault', await g.page.isHidden('#settings-vault'));
    await g.close();

    // ---- a relay without accounts: the one person manages it
    const solo = await start({});
    await solo.push({ type: 'vault', entries: [] });
    await solo.page.click('[data-tab=settings]');
    await solo.wait(150);
    check('a relay without accounts: the block with "no entry yet"', await solo.page.isVisible('#settings-vault') && (await solo.page.textContent('#settings-vault-list')).includes('No entry'));
    await solo.close();
}
