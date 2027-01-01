// Tests for the old values the vault keeps for 30 days (vault.ts): node local/src/vault-history.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-history-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = Buffer.alloc(32, 3).toString('base64');
process.env.ALLOWED_ROOTS = path.resolve(import.meta.dirname, '..', '..');
const { deleteVaultEntry, forgetOld, mergeVault, redact, resetVaultCache, restoreOld, saveVaultEntry, setVaultIcon, vaultEntries, fieldsOf, vaultEnv, vaultHistory, VaultError } = await import('./vault.ts');
const { accountPath, inAccount, tombstones } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const fails = (f: () => unknown): string => { try { f(); return ''; } catch (e) { return e instanceof VaultError ? e.code : (e as Error).message; } };
const real = Date.now;
let ahead = 0;
const RealDate = Date;
// the clock moves on, for the time between two saves and for the 30 days
globalThis.Date = class extends RealDate { constructor(...a: unknown[]) { super(...(a.length ? a : [real() + ahead]) as [number]); } static override now() { return real() + ahead; } } as DateConstructor;
const minutes = (n: number) => { ahead += n * 60_000; };

inAccount('main', () => {
    const fields = (password: string, name = 'anna') => [{ id: 'u', label: 'User', name: 'SHOP_USER', secret: false, value: name }, { id: 'p', label: 'Password', name: 'SHOP_PASSWORD', secret: true, value: password }];
    const e = saveVaultEntry({ id: '', name: '', title: 'Shop', note: '', bots: null, fields: fields('password-one') });
    const save = (password: string, name?: string, origin?: { by: string }) => saveVaultEntry({ id: e.id, name: '', title: 'Shop', note: '', bots: null, fields: fields(password, name) }, origin);
    const value = (n: string) => fieldsOf(vaultEntries().find((x) => x.id === e.id)!).find((f) => f.name === n)?.value;
    check('saved without a change, and a new logo: nothing kept', (save('password-one'), setVaultIcon(e.id, '', 'data:image/png;base64,AA'), vaultHistory().length === 0));

    save('password-two');
    const [one] = vaultHistory();
    check('a value written over is kept: entry, field, no bot', vaultHistory().length === 1 && one.kind === 'replaced' && one.title === 'Shop' && one.field === 'Password' && !one.by, one);
    check('the app gets no value, the file holds nothing readable', !JSON.stringify(vaultHistory()).includes('password-one')
        && !/password-one|Shop|SHOP/.test(fs.readFileSync(accountPath('vault-history.json'), 'utf8')));
    check('the old value stays blacked out, no bot gets it', redact('x password-one y') === 'x [vault:SHOP_PASSWORD] y' && vaultEnv('any').SHOP_PASSWORD === 'password-two');

    save('password-twoo');
    save('password-three');
    check('typing: the values in between are left out, the first stays', vaultHistory().length === 1);
    minutes(5);
    save('password-four', undefined, { by: 'mail' });
    save('password-five', undefined, { by: 'mail' });
    check('a bot\'s changes are each kept, with the bot', vaultHistory().length === 3 && vaultHistory()[0].by === 'mail');

    // ---- back
    resetVaultCache();
    restoreOld(one.id);
    check('brought back after a restart; the value it replaced is in the history in turn', value('SHOP_PASSWORD') === 'password-one' && !vaultHistory().some((x) => x.id === one.id) && vaultHistory().length === 3);
    save('password-six');
    check('changed right after: the value brought back is kept too', vaultHistory().length === 4);
    restoreOld(vaultHistory()[1].id);
    check('undone again', value('SHOP_PASSWORD') === 'password-five');
    check('one that is gone is refused', fails(() => restoreOld(one.id)) === 'missing');

    // ---- a field removed
    saveVaultEntry({ id: e.id, name: '', title: 'Shop', note: '', bots: null, fields: fields('password-five').slice(1) });
    const removed = vaultHistory()[0];
    check('a field removed', removed.kind === 'removed' && removed.field === 'User' && value('SHOP_USER') === undefined);
    restoreOld(removed.id);
    check('… is back with its value', value('SHOP_USER') === 'anna' && value('SHOP_PASSWORD') === 'password-five');

    // ---- an entry deleted
    deleteVaultEntry(e.id);
    const gone = vaultHistory()[0];
    const field = vaultHistory()[1];
    check('an entry deleted: kept as a whole', gone.kind === 'deleted' && gone.title === 'Shop' && !gone.field);
    check('a value of an entry that is gone waits for the entry', fails(() => restoreOld(field.id)) === 'gone');
    const other = saveVaultEntry({ id: '', name: 'SHOP_PASSWORD', note: '', bots: null, value: 'other-secret' });
    check('its variable taken meanwhile: refused', fails(() => restoreOld(gone.id)) === 'taken');
    deleteVaultEntry(other.id);
    const back = restoreOld(gone.id);
    check('back with id and fields, newer than its tombstone', value('SHOP_PASSWORD') === 'password-five' && back.updatedAt > tombstones()[`vault:${e.id}`]);
    check('… so the sync leaves it', !mergeVault(undefined, tombstones()) && vaultEntries().length === 1);

    // ---- another machine
    const mine = vaultEntries()[0];
    mergeVault({ entries: [{ ...mine, value: 'from-elsewhere', updatedAt: new Date(Date.now() + 1000).toISOString() }], updatedAt: '' }, {});
    check('a value the sync writes over is kept', vaultHistory()[0].sync === true && value('SHOP_PASSWORD') === 'from-elsewhere');

    // ---- the token of a hosting target
    const n = vaultHistory().length;
    const gate = saveVaultEntry({ id: '', name: 'GATE_TOKEN', note: '', bots: [], value: 'gate-secret', gate: 't1' });
    deleteVaultEntry(gate.id);
    check('the gate\'s token is not kept', vaultHistory().length === n);

    // ---- away
    forgetOld(vaultHistory()[0].id);
    check('one deleted for good', vaultHistory().length === n - 1);
    ahead += 31 * 24 * 3600_000;
    const size = fs.statSync(accountPath('vault-history.json')).size;
    check('after 30 days all are gone, from the file too', vaultHistory().length === 0 && fs.statSync(accountPath('vault-history.json')).size < size && redact('password-two') === 'password-two');
});

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
