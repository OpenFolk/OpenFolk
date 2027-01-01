// Tests for the password managers behind the vault (password-managers.ts):  node local/src/password-managers.test.ts
// A field's value may be a reference; the machine fetches the value with the manager's command line (here a stand-in),
// gives it to the bot, blacks it out of text and shows the app only the reference.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pm-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = Buffer.alloc(32, 6).toString('base64');
process.env.OP_SERVICE_ACCOUNT_TOKEN = 'ops_token_from_the_environment';
delete process.env.BWS_ACCESS_TOKEN;

const { refManager } = await import('../../shared/protocol.ts');
const { readItem, codeCall, listItems, oneTimeCode, passwordManagerStatus, readCall, resolveRef, savePasswordManager, searchPath, setPasswordManagerRunner, valueOf } = await import('./password-managers.ts');
const { redact, saveVaultEntry, vaultEnv, vaultForSync, vaultViews } = await import('./vault.ts');
const { loginValues } = await import('./user-chrome.ts');
const { copyItem, linkedTo, saveVaultEntry: save, vaultNames, importItems, itemTaken, usableFields, vaultEntries, warmVaultRefs } = await import('./vault.ts');
const { inAccount, dataPath } = await import('./store.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

// ---- references
check('a reference names its manager', refManager('op://Bots/Hoster/password') === '1password' && refManager('op://Bots/My Item/section/field') === '1password'
    && refManager('bws://6c230265-d472-45f7-b763-b02600e0a6b5') === 'bitwarden' && refManager('keepass://Server/Hoster/Password') === 'keepassxc');
check('an ordinary value is none', [' op://a/b/c', 'op://a/b', 'bws://short', 'keepass://Entry', 'https://example.com/a/b', 'hz-secret-0123456789', ''].every((v) => refManager(v) === null));

// ---- where the command lines are looked for
check('macOS app from the Dock: Homebrew and the other usual places are added after its bare PATH',
    searchPath('/usr/bin:/bin:/usr/sbin:/sbin', 'darwin', '/Users/someone') === '/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin:/Users/someone/.local/bin:/snap/bin');
check('… a place already on the PATH keeps its position and is not added twice',
    searchPath('/usr/local/bin:/usr/bin', 'linux', '/home/someone') === '/usr/local/bin:/usr/bin:/opt/homebrew/bin:/home/someone/.local/bin:/snap/bin');
check('… Windows: the PATH as it is', searchPath('C:\\Windows;C:\\Tools', 'win32', 'C:\\Users\\someone') === 'C:\\Windows;C:\\Tools');

// ---- the calls
const op = readCall('op://Bots/Hoster/password')!;
check('1Password: op read with the token of the environment, only in the call', op.cmd === 'op' && op.args.join(' ') === 'read --no-newline op://Bots/Hoster/password' && op.env?.OP_SERVICE_ACCOUNT_TOKEN === 'ops_token_from_the_environment');
savePasswordManager('1password', { secret: 'ops_token_typed_in_the_app' });
check('… a token stored on the machine wins, kept in the data folder', readCall('op://Bots/Hoster/password')!.env?.OP_SERVICE_ACCOUNT_TOKEN === 'ops_token_typed_in_the_app' && fs.existsSync(dataPath('password-manager-1password')));
savePasswordManager('1password', { secret: '' });
check('… removed: the environment again', readCall('op://Bots/Hoster/password')!.env?.OP_SERVICE_ACCOUNT_TOKEN === 'ops_token_from_the_environment' && !fs.existsSync(dataPath('password-manager-1password')));
const bws = readCall('bws://6c230265-d472-45f7-b763-b02600e0a6b5')!;
check('Bitwarden: bws secret get as JSON, the value taken from it', bws.cmd === 'bws' && bws.args.join(' ') === 'secret get 6c230265-d472-45f7-b763-b02600e0a6b5 --output json' && valueOf('bitwarden', '{"id":"x","key":"K","value":"bw-value-1"}') === 'bw-value-1');
check('KeePassXC: nothing without a database', readCall('keepass://Server/Hoster/Password') === null);
savePasswordManager('keepassxc', { database: 'C:/keys/bots.kdbx', keyFile: 'C:/keys/bots.key' });
const kp = readCall('keepass://Server/Hoster/Password')!;
check('… with a key file and no password: no prompt', kp.cmd === 'keepassxc-cli' && kp.args.join(' ') === 'show -q -s -k C:/keys/bots.key --no-password -a Password C:/keys/bots.kdbx Server/Hoster' && kp.input === undefined, kp.args);
savePasswordManager('keepassxc', { secret: 'kdbx-master-password' });
const kp2 = readCall('keepass://Server/Hoster/Password')!;
check('… with a password: through stdin, never an argument', kp2.input === 'kdbx-master-password\n' && !kp2.args.includes('--no-password') && !kp2.args.join(' ').includes('kdbx-master'));

// ---- one-time codes
check('one-time code: of the item the reference points into', codeCall('op://Bots/Hoster/password')!.args.join(' ') === 'item get --otp --vault Bots -- Hoster' && codeCall('op://v1/i1/section/field')!.args.at(-1) === 'i1'
    && codeCall('keepass://Server/Hoster/Password')!.args.join(' ') === 'show -q -t -k C:/keys/bots.key C:/keys/bots.kdbx Server/Hoster');
check('… none for Bitwarden Secrets Manager or an ordinary value', codeCall('bws://6c230265-d472-45f7-b763-b02600e0a6b5') === null && codeCall('hunter2-secret') === null);

// ---- a stand-in for the command lines
const calls: string[] = [];
const values: Record<string, string> = { 'op://Bots/Hoster/password': 'op-fetched-secret-1', 'op://Bots/Hoster/username': 'deploy' };
setPasswordManagerRunner((c) => {
    calls.push([c.cmd, ...c.args].join(' '));
    if (c.args[0] === '--version') return c.cmd === 'bws' ? { ok: false, stdout: '', stderr: 'spawn bws ENOENT' } : { ok: true, stdout: `${c.cmd} 2.0\n`, stderr: '' };
    if (c.args[0] === 'whoami') return { ok: true, stdout: 'User Type: SERVICE_ACCOUNT', stderr: '' };
    if (c.args[0] === 'db-info') return { ok: false, stdout: '', stderr: 'Error while reading the database: Invalid credentials\nmore' };
    const ref = c.args.at(-1) ?? '';
    return ref in values ? { ok: true, stdout: values[ref], stderr: '' } : { ok: false, stdout: '', stderr: `"${ref}" isn't an item` };
});

inAccount('main', () => {
    const e = saveVaultEntry({ id: '', name: 'HOSTER_PASSWORD', title: 'Hoster', url: 'hoster.example', note: '', bots: null, fields: [
        { id: '', label: 'User', name: 'HOSTER_USER', secret: false, value: 'op://Bots/Hoster/username' },
        { id: '', label: 'Password', name: 'HOSTER_PASSWORD', secret: true, value: 'op://Bots/Hoster/password' },
        { id: '', label: 'Region', name: 'HOSTER_REGION', secret: false, value: 'fsn1' },
    ] });
    saveVaultEntry({ id: '', name: 'GONE_TOKEN', note: '', bots: null, value: 'op://Bots/Gone/token' });

    const env = vaultEnv('anna');
    check('the bot gets the fetched values, an ordinary value as it is', env.HOSTER_PASSWORD === 'op-fetched-secret-1' && env.HOSTER_USER === 'deploy' && env.HOSTER_REGION === 'fsn1', Object.keys(env));
    check('a reference that cannot be read: the bot lacks that variable', !('GONE_TOKEN' in env));
    const before = calls.length;
    vaultEnv('anna');
    check('fetched once: the next session takes it from memory, a failure is not tried again at once', calls.length === before);
    check('signing in with the vault uses the fetched values', JSON.stringify(loginValues(usableFields(vaultEntries().find((x) => x.id === e.id)!))) === '{"user":"deploy","password":"op-fetched-secret-1"}');

    check('the fetched secret is blacked out by its variable, the reference stays readable',
        redact('token op-fetched-secret-1 from op://Bots/Hoster/password') === 'token [vault:HOSTER_PASSWORD] from op://Bots/Hoster/password');
    const view = vaultViews().find((v) => v.id === e.id)!;
    const text = JSON.stringify(vaultViews());
    check('the app sees the references, also of the secret field, never a fetched value',
        view.fields?.find((f) => f.name === 'HOSTER_PASSWORD')?.ref === 'op://Bots/Hoster/password' && !text.includes('op-fetched') && vaultViews().find((v) => v.name === 'GONE_TOKEN')?.ref === 'op://Bots/Gone/token');
    check('the vault stores and syncs the reference, not the value', !JSON.stringify(vaultForSync()).includes('op-fetched') && JSON.stringify(vaultForSync()).includes('op://Bots/Hoster/password'));
});

// ---- one-time codes and taking logins over
const op2: string[] = [];
let code = '123456\n';
const logins = [
    { id: 'i1', title: 'All-Inkl', vault: { id: 'v1', name: 'Bots' }, additional_information: 'anna', urls: [{ href: 'https://other.example/' }, { primary: true, href: 'https://kas.example/login' }] },
    { id: 'i2', title: 'All-Inkl', vault: { id: 'v1', name: 'Bots' }, additional_information: '\u2014', urls: [{ primary: true, href: 'not an address' }] },
    { id: 'i3', title: 'OpenAI', vault: { id: 'v1', name: 'Bots' } },
    { id: 'i4', title: 'Hoster', vault: { id: 'v1', name: 'Bots' }, additional_information: 'deploy' },
];
setPasswordManagerRunner((c) => {
    op2.push(c.args.join(' '));
    if (c.args.includes('--otp')) return code ? { ok: true, stdout: code, stderr: '' } : { ok: false, stdout: '', stderr: 'no one-time password' };
    if (c.args[1] === 'list') return { ok: true, stdout: JSON.stringify(logins), stderr: '' };
    return { ok: true, stdout: 'fetched-password-9', stderr: '' };
});
check('the current code, asked once per item', await oneTimeCode(['op://Bots/Hoster/password', 'op://Bots/Hoster/username']) === '123456' && op2.length === 1, op2);
check('… fetched anew each time and never kept for the redaction', await oneTimeCode(['op://Bots/Hoster/password']) === '123456' && op2.length === 2 && inAccount('main', () => redact('order 123456')) === 'order 123456');
code = '';
check('an item without one: none', await oneTimeCode(['op://Bots/Hoster/password']) === '');
const found = await listItems();
check('the logins: website, user name, no dash for a missing one', found.length === 4 && found[0].url === 'https://kas.example/login' && found[0].user === 'anna' && found[1].user === '' && found.every((x) => x.vaultId === 'v1'), found);
inAccount('main', () => {
    check('a login an entry points to by its names counts as taken', itemTaken(found.find((x) => x.id === 'i4')!) && !itemTaken(found[0]));
    const made = importItems(found, [], { user: 'User', password: 'Password' });
    check('the others become entries, equal titles get names of their own, a reserved one a prefix', made.map((e) => e.name).join() === 'ALL_INKL_PASSWORD,ALL_INKL_PASSWORD_2,LOGIN_OPENAI_PASSWORD', made.map((e) => e.name));
    const view = vaultViews().find((v) => v.id === made[0].id)!;
    check('… with the website, the user name and a reference by ids', view.url === 'https://kas.example/login' && view.fields?.[0].value === 'anna' && view.fields[1].ref === 'op://v1/i1/password' && !made[1].url, view);
    check('… taken over once only', importItems(found, [], { user: 'User', password: 'Password' }).length === 0);
    op2.length = 0;
    warmVaultRefs();
    check('an entry no bot may use is not fetched ahead', !op2.some((x) => x.includes('op://v1/')) && op2.some((x) => x.includes('op://Bots/Hoster')), op2);
    check('no bot allowed: no variable', !('ALL_INKL_PASSWORD' in vaultEnv('anna')));
});
check('frames: the logins, taking some over', checkClientFrame({ type: 'password_manager_items' }).ok && checkClientFrame({ type: 'password_manager_import', ids: ['i1'], bots: [] }).ok
    && checkClientFrame({ type: 'password_manager_import', ids: ['i1'], bots: null }).ok && !checkClientFrame({ type: 'password_manager_import', ids: [], bots: [] }).ok
    && checkClientFrame({ type: 'vault_login', id: 'e', url: 'https://a.example', botId: 'anna' }).ok);
setPasswordManagerRunner((c) => {
    if (c.args[0] === '--version') return c.cmd === 'bws' ? { ok: false, stdout: '', stderr: 'spawn bws ENOENT' } : { ok: true, stdout: `${c.cmd} 2.0\n`, stderr: '' };
    if (c.args[0] === 'whoami') return { ok: true, stdout: 'User Type: SERVICE_ACCOUNT', stderr: '' };
    return { ok: false, stdout: '', stderr: 'Error while reading the database: Invalid credentials\nmore' };
});

// ---- copying logins with their values
const totp = 'otpauth://totp/Shop:anna?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Shop';
setPasswordManagerRunner((c) => (c.args[1] === 'get' ? { ok: true, stderr: '', stdout: JSON.stringify({ fields: [
    { id: 'username', type: 'STRING', purpose: 'USERNAME', value: 'anna' }, { id: 'password', type: 'CONCEALED', purpose: 'PASSWORD', value: 'copied-password-1' }, { id: 'x', type: 'OTP', value: totp },
] }) } : { ok: true, stdout: 'fetched-by-reference', stderr: '' }));
const read = await readItem({ id: 'i9', vaultId: 'v1' });
check('a login read: password and one-time password', read.password === 'copied-password-1' && read.otp === totp, Object.keys(read));
inAccount('main', () => {
    const labels = { user: 'User', password: 'Password', otp: 'One-time password' };
    const item = { id: 'i9', vaultId: 'v1', vault: 'Bots', title: 'Shop', url: 'https://shop.example/', user: 'anna' };
    const [made] = copyItem(item, read, ['anna'], labels);
    const view = vaultViews().find((v) => v.id === made.id)!;
    check('copied: no reference, the one-time password a field of its own, no secret in the view', view.fields?.length === 3 && !view.fields.some((f) => f.ref) && view.fields[2].otp === true
        && !JSON.stringify(view).includes('copied-password') && !JSON.stringify(view).includes('GEZDG'), view);
    const env = vaultEnv('anna');
    check('the bot gets the password, never the setup secret', env.SHOP_PASSWORD === 'copied-password-1' && !('SHOP_OTP' in env) && !vaultNames('anna').includes('SHOP_OTP'));
    check('the setup secret is blacked out, also alone', !redact(`a ${totp} b GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ`).includes('GEZDG'));
    check('known as taken, no longer as a reference', itemTaken(item) && linkedTo(item).length === 0);
    const linked = { id: 'i1', vaultId: 'v1', vault: 'Bots', title: 'All-Inkl', url: '', user: 'anna' };
    const before = linkedTo(linked)[0];
    copyItem(linked, read, null, labels);
    const after = vaultEntries().find((e) => e.id === before.id)!;
    check('an entry that referred to it: the same entry with the values, the same bots', linkedTo(linked).length === 0 && usableFields(after).some((f) => f.value === 'fetched-by-reference') && JSON.stringify(after.bots) === '[]' && after.fields?.length === 3 && itemTaken(linked), after.fields?.map((f) => f.name));
    let refused = false;
    try { copyItem({ ...item, id: 'i10' }, { password: '', otp: '' }, [], labels); } catch { refused = true; }
    check('a login without a password is refused', refused && !itemTaken({ ...item, id: 'i10' }));
    // typed into the form
    const typed = (value: string) => save({ id: '', name: '', title: 'Typed', note: '', bots: null, fields: [{ id: '', label: 'One-time password', name: 'TYPED_OTP', secret: false, otp: true, value }, { id: '', label: 'P', name: 'TYPED_PASSWORD', secret: true, value: 'typed-pass' }] });
    let wrong = '';
    try { typed('123456'); } catch (e) { wrong = (e as { code?: string }).code ?? ''; }
    check('a six-digit code in place of the setup secret is refused', wrong === 'otp');
    const e = typed('gezd gnbv gy3t qojq');
    check('the secret as printed becomes an address, a secret field, never the main one', e.name === 'TYPED_PASSWORD' && e.fields![0].value === 'otpauth://totp/OpenFolk?secret=GEZDGNBVGY3TQOJQ' && e.fields![0].secret); // gitleaks:allow (the RFC 6238 test secret)
    const kept = save({ id: e.id, name: '', title: 'Typed', note: 'x', bots: null, fields: e.fields!.map(({ value: _v, ...f }) => f) });
    check('saved again without a value it stays', kept.fields![0].value === e.fields![0].value);
});
setPasswordManagerRunner((c) => {
    if (c.args[0] === '--version') return c.cmd === 'bws' ? { ok: false, stdout: '', stderr: 'spawn bws ENOENT' } : { ok: true, stdout: `${c.cmd} 2.0\n`, stderr: '' };
    if (c.args[0] === 'whoami') return { ok: true, stdout: 'User Type: SERVICE_ACCOUNT', stderr: '' };
    return { ok: false, stdout: '', stderr: 'Error while reading the database: Invalid credentials\nmore' };
});

// ---- the status for the app
const status = await passwordManagerStatus();
const by = Object.fromEntries(status.map((s) => [s.id, s]));
check('status: 1Password installed and connected', by['1password'].installed && by['1password'].connected && by['1password'].hasSecret && by['1password'].version === 'op 2.0');
check('status: Bitwarden not installed', !by.bitwarden.installed && !by.bitwarden.connected && !by.bitwarden.hasSecret);
check('status: KeePassXC with its files, not connected, the reason in one line', by.keepassxc.installed && !by.keepassxc.connected && by.keepassxc.database === 'C:/keys/bots.kdbx'
    && by.keepassxc.error === 'Error while reading the database: Invalid credentials', by.keepassxc);
check('status: no access in it', !JSON.stringify(status).includes('ops_token') && !JSON.stringify(status).includes('kdbx-master'));

const { secretRead } = await import('./policy.ts');
check('reads: the access stored on the machine is a secret', secretRead('Read', { file_path: 'C:/x/local/data/password-manager-1password' }) !== null && secretRead('Read', { file_path: '/srv/password-managers.md' }) === null);

// ---- frames
check('frames: asking, saving an access, the lead\'s setup', checkClientFrame({ type: 'password_managers' }).ok
    && checkClientFrame({ type: 'password_manager_save', manager: 'bitwarden', secret: 'token' }).ok
    && checkClientFrame({ type: 'password_manager_setup', manager: 'keepassxc', machine: 'desk' }).ok
    && !checkClientFrame({ type: 'password_manager_save', manager: 'lastpass', secret: 'x' }).ok);

setPasswordManagerRunner(null);
check('an unknown reference without a command line: empty, no throw', resolveRef('keepass://') === '');
fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
