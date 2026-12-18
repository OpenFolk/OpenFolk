// Tests for moving a credential between a bot folder's .env and the account's vault (vault_move in agent.ts):
//   node local/src/vault-move.test.ts
// Into the vault: one entry for the bots of the folder, secret as it was, the line leaves the .env, other lines stay.
// Into the .env: every field as a variable, the entry leaves the vault. Refused: a reserved name, a name the .env has,
// an entry from a password manager; nothing is lost then.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-move-bot-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-move-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-move-claude-'));
process.env.E2E_KEY = Buffer.alloc(32, 8).toString('base64');
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = path.dirname(folder);
const bots = await import('./bots.ts');
const { saveVaultEntry, vaultEntries } = await import('./vault.ts');
const { readFolderVars } = await import('./vault-folder.ts');
const { BotManager } = await import('./agent.ts');
const { inAccount } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const env = () => fs.readFileSync(path.join(folder, '.env'), 'utf8');
fs.writeFileSync(path.join(folder, '.env'), 'DB_HOST=localhost\nSHOP_API_TOKEN=shop-token-0123456789\nANTHROPIC_API_KEY=sk-ant-x\n');
const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const anna = bots.saveBot({ ...base, id: 'anna', name: 'Anna' });
bots.saveBot({ ...base, id: 'ben', name: 'Ben' });
bots.saveBot({ ...base, id: 'carl', name: 'Carl', folder: fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-move-other-')) });
const sent: { type: string; request?: string; message?: string }[] = [];
const m = new BotManager((f) => { sent.push(f as never); }) as unknown as { handle(f: unknown, cid: string): void };
const move = (f: Record<string, unknown>) => inAccount('main', () => m.handle({ type: 'vault_move', botId: anna.id, ...f }, 'c1'));
const lastError = () => sent.findLast((f) => f.type === 'error' && f.request === 'vault_move')?.message ?? '';

inAccount('main', () => {
    move({ to: 'global', name: 'SHOP_API_TOKEN' });
    const e = vaultEntries().find((x) => x.name === 'SHOP_API_TOKEN');
    check('into the vault: an entry with the value, secret, for the bots of the folder', e?.value === 'shop-token-0123456789' && e.fields?.[0]?.secret === true
        && JSON.stringify([...(e.bots ?? [])].sort()) === '["anna","ben"]', e && { ...e, value: '…' });
    check('… the line left the .env, the others stay as they were', env() === 'DB_HOST=localhost\nANTHROPIC_API_KEY=sk-ant-x\n', env());
    check('… the app hears of both', sent.some((f) => f.type === 'vault') && sent.some((f) => f.type === 'vault_folder'));

    move({ to: 'global', name: 'DB_HOST' });
    const host = vaultEntries().find((x) => x.name === 'DB_HOST');
    check('a readable variable stays readable', host?.fields?.[0]?.secret === false && host.value === 'localhost');

    move({ to: 'global', name: 'ANTHROPIC_API_KEY' });
    check('a reserved name is refused and stays in the .env', lastError().includes('ANTHROPIC_API_KEY') && env().includes('ANTHROPIC_API_KEY=sk-ant-x') && !vaultEntries().some((x) => x.name === 'ANTHROPIC_API_KEY'));

    // back into the .env: a login of two fields
    const login = saveVaultEntry({ id: '', name: 'HOSTER_PASSWORD', title: 'Hoster', note: '', bots: null, fields: [
        { id: '', label: 'User', name: 'HOSTER_USER', secret: false, value: 'deploy' },
        { id: '', label: 'Password', name: 'HOSTER_PASSWORD', secret: true, value: 'hoster-pass-987' },
    ] });
    move({ to: 'folder', entryId: login.id });
    const vars = readFolderVars(folder).vars;
    check('into the .env: every field as a variable, secret as it was', vars.find((v) => v.name === 'HOSTER_USER')?.value === 'deploy' && vars.find((v) => v.name === 'HOSTER_USER')?.secret === false
        && vars.find((v) => v.name === 'HOSTER_PASSWORD')?.value === 'hoster-pass-987' && vars.find((v) => v.name === 'HOSTER_PASSWORD')?.secret === true, vars.map((v) => v.name));
    check('… the entry left the vault', !vaultEntries().some((x) => x.id === login.id));

    const again = saveVaultEntry({ id: '', name: 'HOSTER_USER2', title: 'Clash', note: '', bots: null, fields: [{ id: '', label: '', name: 'HOSTER_USER', secret: false, value: 'other' }] });
    move({ to: 'folder', entryId: again.id });
    check('a name the .env has already: refused, the entry stays', lastError().includes('HOSTER_USER') && vaultEntries().some((x) => x.id === again.id) && readFolderVars(folder).vars.find((v) => v.name === 'HOSTER_USER')?.value === 'deploy');

    const ref = saveVaultEntry({ id: '', name: 'PM_TOKEN', note: '', bots: null, value: 'op://Bots/Pm/token' });
    move({ to: 'folder', entryId: ref.id });
    check('an entry from a password manager stays in the vault', lastError().includes('password manager') && vaultEntries().some((x) => x.id === ref.id) && !env().includes('op://'));
});

fs.rmSync(folder, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
