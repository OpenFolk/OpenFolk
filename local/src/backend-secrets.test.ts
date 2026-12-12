// Tests for keeping the backend's secrets from the bots:  node local/src/backend-secrets.test.ts
// The backend's sign-in at the relay, the relay's password, the end-to-end key and the like stand in its environment.
// Every process started for a bot (Claude, Codex, the ACP engines, the terminal, a handover) gets a copy without them;
// a bot's vault still reaches it, also under one of those names.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-backend-secrets-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-backend-secrets-claude-'));
const secrets = {
    AGENT_TOKEN: 'agent-secret', USER_PASSWORD: 'user-secret', CLIENT_TOKEN: 'client-secret', E2E_KEY: Buffer.alloc(32, 7).toString('base64'),
    TOTP_SECRET: 'totp-secret', FIRST_DEVICE_CODE: 'first-secret', RELAY_SETUP_CODE: 'setup-secret', PUSH_VAPID_PRIVATE_KEY: 'vapid-secret',
};
Object.assign(process.env, secrets, { MACHINE_NAME: 'workstation', SOME_TOOL_PATH: 'kept' });
// A bot whose folder is the OpenFolk checkout: its folder's .env is the backend's own
const checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-backend-secrets-checkout-'));
fs.writeFileSync(path.join(checkout, '.env'), 'TOTP_SECRET=totp-from-env\nPUSH_VAPID_PRIVATE_KEY=vapid-from-env\nSHOP_TOKEN=shop\n');
process.env.OPENFOLK_ENV_FILE = path.join(checkout, '.env');
const other = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-backend-secrets-other-'));
fs.writeFileSync(path.join(other, '.env'), 'TOTP_SECRET=totp-of-a-shop\n');

const { BACKEND_SECRETS, engineEnv, claudeEnv, withoutBackendSecrets } = await import('./engine-home.ts');
const { codexEnv } = await import('./codex.ts');
const { CURSOR, COPILOT } = await import('./acp.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const leaked = (env: Record<string, string | undefined>) => Object.keys(secrets).filter((k) => env[k] !== undefined);

check('the list names every secret of the test', Object.keys(secrets).every((k) => (BACKEND_SECRETS as readonly string[]).includes(k)));
check('without the secrets: none left', leaked(withoutBackendSecrets(process.env)).length === 0, leaked(withoutBackendSecrets(process.env)));
check('… the rest stays', withoutBackendSecrets(process.env).SOME_TOOL_PATH === 'kept' && withoutBackendSecrets(process.env).MACHINE_NAME === 'workstation');
check('… and the backend keeps its own', process.env.AGENT_TOKEN === 'agent-secret' && process.env.E2E_KEY === secrets.E2E_KEY);

check('engine environment: none', leaked(engineEnv({ ...process.env })).length === 0, leaked(engineEnv({ ...process.env })));
check('… a vault entry of the same name still reaches the bot', engineEnv({ ...process.env }, { AGENT_TOKEN: 'from-vault' }).AGENT_TOKEN === 'from-vault');
check('Claude: none', leaked(claudeEnv('subscription')).length === 0, leaked(claudeEnv('subscription')));
check('Codex: none', leaked(codexEnv(process.env, false)).length === 0, leaked(codexEnv(process.env, false)));
check('Codex with the vault: it comes along', codexEnv(process.env, false, { SHOP_TOKEN: 'v' }).SHOP_TOKEN === 'v');
check('Copilot: none', leaked(COPILOT.command().env ?? {}).length === 0);
try {
    check('Cursor: none', leaked(CURSOR.command().env ?? {}).length === 0);
} catch {
    console.log('skip   Cursor is not installed here');
}

const { folderEnv } = await import('./vault-folder.ts');
const own = folderEnv(checkout);
check('the folder of the backend\'s .env: its secrets stay out', own.TOTP_SECRET === undefined && own.PUSH_VAPID_PRIVATE_KEY === undefined, own);
check('… its other values reach the bot', own.SHOP_TOKEN === 'shop', own);
check('another folder\'s .env keeps a value of the same name', folderEnv(other).TOTP_SECRET === 'totp-of-a-shop', folderEnv(other));

for (const d of [process.env.DATA_DIR!, process.env.CLAUDE_CONFIG_DIR!, checkout, other]) {
    try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch { /* still in use */ }
}
if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
