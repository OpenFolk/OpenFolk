// Tests for the vault's key in the key store of the operating system (key-store.ts, vault.ts) and for a vault that does
// not open: node local/src/vault-key.test.ts
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-key-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = Buffer.alloc(32, 3).toString('base64');
process.env.ALLOWED_ROOTS = path.resolve(import.meta.dirname, '..', '..');
const { parseKey } = await import('./e2e.ts');
const { isProtected, protectKey, setKeyStoreRunner, unprotectKey } = await import('./key-store.ts');
const v = await import('./vault.ts');
const { accountPath, dataPath, inAccount } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const fails = (f: () => unknown): string => { try { f(); return ''; } catch (e) { return e instanceof v.VaultError ? e.code : (e as Error).message; } };
const keyFile = () => fs.readFileSync(dataPath('vault-key'), 'utf8');
const files = () => [...fs.readdirSync(accountPath('')), ...fs.readdirSync(dataPath(''))];

/** A key store as Windows has one: what it hands out opens on this "computer" only. */
let computer = 'a';
const seen: string[][] = [];
const windows = (_c: string, args: string[], input: string) => {
    seen.push(args);
    if (args.join(' ').includes('::Protect(')) return Buffer.from(`${computer}|${input}|${'x'.repeat(100)}`).toString('base64');
    const [on, key] = Buffer.from(input, 'base64').toString().split('|');
    if (on !== computer) throw new Error('ended with 1');
    return key;
};

inAccount('main', () => {
    setKeyStoreRunner(windows, 'win32');
    v.saveVaultEntry({ id: '', name: 'A_TOKEN', note: '', bots: null, value: 'first-secret' });
    check('at first the key is a file, the machine could protect it', JSON.stringify(v.vaultKeyState()) === '{"store":"dpapi","protected":false}', v.vaultKeyState());
    const recovery = v.vaultRecoveryKey();
    const plain = keyFile();
    check('the recovery key is the key', plain.trim() === recovery);

    // ---- a key store that fails changes nothing
    setKeyStoreRunner(() => { throw new Error('no'); }, 'win32');
    check('a key store that refuses: the file stays', fails(() => v.protectVaultKey(true)) === 'no' && keyFile() === plain);
    setKeyStoreRunner((_c, args) => (args.join(' ').includes('::Protect(') ? 'AAAA' : randomBytes(32).toString('base64')), 'win32');
    check('one that returns another key: the file stays', fails(() => v.protectVaultKey(true)).includes('another key') && keyFile() === plain);

    // ---- protected
    setKeyStoreRunner(windows, 'win32');
    seen.length = 0;
    v.protectVaultKey(true);
    check('protected: the file holds no key any more, the vault stays readable after a restart', isProtected(keyFile()) && !keyFile().includes(recovery) && v.vaultKeyState().protected
        && (v.resetVaultCache(), v.vaultEntries()[0]?.value === 'first-secret'));
    check('the key is never an argument of the program', seen.length > 0 && !seen.flat().some((a) => a.includes(recovery) || a.includes(Buffer.from(recovery, 'base64url').toString('base64'))));
    check('a backend from before reads no key out of it', fails(() => parseKey(keyFile(), 'x')).includes('32 bytes'));
    v.protectVaultKey(false);
    check('and back into the file, the same key', keyFile().trim() === recovery);
    v.protectVaultKey(true);

    // ---- the data folder on another computer
    computer = 'b';
    v.resetVaultCache();
    const before = fs.readFileSync(accountPath('vault.json'), 'utf8');
    check('elsewhere the vault is locked and reads as empty', v.vaultEntries().length === 0 && v.vaultKeyState().locked === 'key');
    check('nothing is written over it', fails(() => v.saveVaultEntry({ id: '', name: 'B_TOKEN', note: '', bots: null, value: 'second-secret' })) === 'locked'
        && !v.mergeVault({ entries: [{ id: 'x', name: 'C_TOKEN', note: '', bots: null, value: 'third-secret', createdAt: '2026', updatedAt: '2026' }], updatedAt: '2026' }, {})
        && v.vaultForSync() === undefined && fs.readFileSync(accountPath('vault.json'), 'utf8') === before);
    check('a wrong recovery key does not open it', !v.recoverVault(randomBytes(32).toString('base64url')) && !v.recoverVault('nonsense') && v.vaultKeyState().locked === 'key');
    check('the right one does, and the key is protected here', v.recoverVault(` ${recovery}\n`) && v.vaultEntries()[0]?.value === 'first-secret' && !v.vaultKeyState().locked && v.vaultKeyState().protected);
    v.resetVaultCache();
    check('… after a restart as well', v.vaultEntries()[0]?.value === 'first-secret');
    check('the old key file is kept beside it', files().some((f) => /^vault-key-locked-\d+$/.test(f)));

    // ---- a key of its own that works, the vault encrypted with another
    const mine = v.vaultEntries()[0];
    v.saveVaultEntry({ id: mine.id, name: mine.name, note: '', bots: null, value: 'newer-secret' });
    const foreign = randomBytes(32).toString('base64url');
    fs.writeFileSync(dataPath('vault-key'), foreign);
    v.resetVaultCache();
    check('a vault of another key is locked too', v.vaultKeyState().locked === 'vault' && fails(() => v.saveVaultEntry({ id: '', name: 'B_TOKEN', note: '', bots: null, value: 'second-secret' })) === 'locked');
    check('the recovery key opens it, this machine keeps its own key, the history comes along', v.recoverVault(recovery) && v.vaultRecoveryKey() === foreign
        && (v.resetVaultCache(), v.vaultEntries()[0]?.value === 'newer-secret') && v.vaultHistory().length === 1);

    // ---- brought back by another machine, or started anew
    // the clock stands still: two files put aside in the same millisecond are both kept (2027-01-02, seen on a fast runner)
    const clock = Date.now;
    const still = clock();
    Date.now = () => still;
    fs.writeFileSync(dataPath('vault-key'), randomBytes(32).toString('base64url'));
    v.resetVaultCache();
    check('another machine\'s vault takes the place of one that does not open, the file is kept', v.mergeVault({ entries: [{ ...mine, value: 'from-there' }], updatedAt: mine.updatedAt }, {})
        && v.vaultEntries()[0]?.value === 'from-there' && !v.vaultKeyState().locked && files().some((f) => /^vault-locked-\d+\.json$/.test(f)));
    fs.writeFileSync(dataPath('vault-key'), 'dpapi:AAAA');
    v.resetVaultCache();
    check('started anew: empty, usable, nothing deleted', v.vaultKeyState().locked === 'key' && v.resetLockedVault() && v.vaultEntries().length === 0 && !v.vaultKeyState().locked
        && v.saveVaultEntry({ id: '', name: 'B_TOKEN', note: '', bots: null, value: 'second-secret' }).name === 'B_TOKEN' && files().filter((f) => f.startsWith('vault-locked-')).length === 2);
    Date.now = clock;
    check('a vault that opens is not started anew', !v.resetLockedVault() && v.vaultEntries().length === 1);
});

// ---- the Mac's keychain (its program stands in here) and a machine without a store
const chain = new Map<string, string>();
setKeyStoreRunner((_c, args, input) => {
    const add = /-a (\S+) -s "OpenFolk vault key" -w (\S+)/.exec(input);
    if (args[0] === '-i' && add) { chain.set(add[1], add[2]); return ''; }
    if (args[0] === 'delete-generic-password') { chain.delete(args[2]); return ''; }
    return chain.get(args[2]) ?? '';
}, 'darwin');
const k = randomBytes(32);
const text = protectKey(k);
check('keychain: in and out, the file only names it', unprotectKey(text).equals(k) && /^keychain:[0-9a-f]{8}$/.test(text) && fails(() => parseKey(text, 'x')).includes('32 bytes'));
check('keychain: a name that is none is not looked up', fails(() => unprotectKey('keychain:-x')).includes('damaged'));
setKeyStoreRunner(undefined, 'linux');
check('without a key store the key stays a file', fails(() => protectKey(k)) !== '' && fails(() => unprotectKey(text)).includes('another machine'));

// ---- the real one
setKeyStoreRunner();
if (process.platform === 'win32') {
    const real = protectKey(k);
    check('Windows: protected and back, the key not in it', unprotectKey(real).equals(k) && !real.includes(k.toString('base64')) && fails(() => parseKey(real, 'x')).includes('32 bytes'));
}

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
