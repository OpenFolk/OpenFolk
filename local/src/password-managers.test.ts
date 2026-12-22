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
const { passwordManagerStatus, readCall, resolveRef, savePasswordManager, searchPath, setPasswordManagerRunner, valueOf } = await import('./password-managers.ts');
const { redact, saveVaultEntry, vaultEnv, vaultForSync, vaultViews } = await import('./vault.ts');
const { loginValues } = await import('./user-chrome.ts');
const { usableFields, vaultEntries } = await import('./vault.ts');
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
