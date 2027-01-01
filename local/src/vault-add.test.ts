// Tests for a bot putting a credential into the account's vault:  node local/src/vault-add.test.ts
// vault_add reads the value from a .env key or a file in the bot's folder (never through the model), stores it for
// that bot only with who and where from, names neither value in its answer nor in the chat, replaces only its own
// entries, refuses paths outside the folder, reserved names and bots of an account that is no admin.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-add-bot-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-add-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-add-claude-'));
process.env.E2E_KEY = Buffer.alloc(32, 5).toString('base64');
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = path.dirname(folder);
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { saveVaultEntry, vaultEntries, vaultEnv, vaultNames, vaultViews } = await import('./vault.ts');
const { BotManager } = await import('./agent.ts');
const { botTools, engineToolsFor } = await import('./bot-tools.ts');
const { toolSummary } = await import('./session.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const SECRET = 'kas-Pa55word-very-secret';
fs.writeFileSync(path.join(folder, '.env'), `ALLINKL_KAS_LOGIN=w0123456\nALLINKL_KAS_PASSWORD="${SECRET}"\n`);
fs.writeFileSync(path.join(folder, 'key.p8'), '-----BEGIN PRIVATE KEY-----\nabcdefgh\n-----END PRIVATE KEY-----\n'); // gitleaks:allow
const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const carlo = bots.saveBot({ ...base, id: 'cloud', name: 'Carlo' });
const other = bots.saveBot({ ...base, id: 'mail', name: 'Marie' });
const m = new BotManager(() => undefined) as unknown as { toolHost: unknown };
const run = async (bot: typeof carlo, args: Record<string, unknown>) => {
    const s = { bot, key: bot.id, currentTurn: { chatId: bot.id } };
    const r = await botTools(s as never, m.toolHost as never).find((x) => x.name === 'vault_add')!.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};

check('vault_add is a tool of the other engines too', engineToolsFor({ bot: carlo, key: 'cloud' } as never, m.toolHost as never).some((x) => x.name === 'vault_add'));

const a = await run(carlo, { name: 'allinkl_kas_password', note: 'KAS server-tests.de', from_env: { file: '.env', key: 'ALLINKL_KAS_PASSWORD' } });
const e = vaultEntries().find((x) => x.name === 'ALLINKL_KAS_PASSWORD');
check('from a .env key: stored with the value from the file', !a.error && e?.value === SECRET, a);
check('… for the bot that put it there only, with who and where from', JSON.stringify(e?.bots) === '["cloud"]' && e?.by === 'cloud' && e?.source === '.env ALLINKL_KAS_PASSWORD' && e?.note === 'KAS server-tests.de', e && { ...e, value: '…' });
check('… the answer and the chat line name the entry, never the value', !a.text.includes(SECRET) && a.text.includes('ALLINKL_KAS_PASSWORD')
    && readHistory('cloud').some((x) => x.role === 'event' && x.text.includes('ALLINKL_KAS_PASSWORD')) && !JSON.stringify(readHistory('cloud')).includes(SECRET));
check('… the bot has it, another bot not', vaultEnv('cloud').ALLINKL_KAS_PASSWORD === SECRET && !('ALLINKL_KAS_PASSWORD' in vaultEnv('mail')));
check('the tool line in the chat shows name and source, no value', toolSummary('mcp__openfolk__vault_add', { name: 'X_TOKEN', from_env: { file: '.env', key: 'X' }, value: SECRET }).includes('.env X') && !toolSummary('mcp__openfolk__vault_add', { name: 'X_TOKEN', value: SECRET }).includes(SECRET));

const f = await run(carlo, { name: 'APNS_P8', from_file: 'key.p8' });
check('from a file: its whole content', !f.error && !!vaultEntries().find((x) => x.name === 'APNS_P8')?.value.startsWith('-----BEGIN PRIVATE KEY-----') && vaultEntries().find((x) => x.name === 'APNS_P8')?.source === 'key.p8', f);

fs.writeFileSync(path.join(folder, '.env'), 'ALLINKL_KAS_PASSWORD=changed-secret-2\n');
const again = await run(carlo, { name: 'ALLINKL_KAS_PASSWORD', from_env: { file: '.env', key: 'ALLINKL_KAS_PASSWORD' } });
check('its own entry again: replaced, note kept', !again.error && again.text.startsWith('Replaced') && vaultEntries().find((x) => x.name === 'ALLINKL_KAS_PASSWORD')?.value === 'changed-secret-2' && vaultEntries().find((x) => x.name === 'ALLINKL_KAS_PASSWORD')?.note === 'KAS server-tests.de', again);
check('another bot\'s entry: refused', (await run(other, { name: 'ALLINKL_KAS_PASSWORD', value: 'mine-123456' })).error);
check('a path outside the folder: refused', (await run(carlo, { name: 'OUTSIDE', from_file: '../elsewhere.txt' })).error);
check('a key missing in the .env: refused, says so', (await run(carlo, { name: 'NOPE_X', from_env: { file: '.env', key: 'NOPE' } })).text.includes('NOPE'));
check('two sources: refused', (await run(carlo, { name: 'TWO_X', value: 'abcdefgh', from_file: 'key.p8' })).error);
check('a reserved name: refused', (await run(carlo, { name: 'OPENAI_API_KEY', value: 'sk-1234567' })).error);

const { setPeople } = await import('./people.ts');
setPeople([{ id: 'main', name: 'Marco', admin: true, reach: 'all' }]);
const guest = new BotManager(() => undefined) as unknown as { toolHost: unknown; accountId: string };
guest.accountId = 'erik';
const g = await botTools({ bot: carlo, key: 'cloud', currentTurn: { chatId: 'cloud' } } as never, guest.toolHost as never).find((x) => x.name === 'vault_add')!.handler({ name: 'GUEST_X', value: 'abcdefgh' } as never, undefined);
check('a bot of an account that is no admin: refused', g.isError === true);

// A login of several values: the same title makes one entry with labeled fields, the user name no secret
await run(carlo, { name: 'IONOS_USER', value: 'ionos-user', title: 'IONOS', url: 'https://www.ionos.de', label: 'Benutzername', secret: false });
await run(carlo, { name: 'IONOS_PASSWORD', value: 'ionos-secret-9', title: 'ionos', label: 'Passwort' });
const login = vaultEntries().filter((x) => x.title === 'IONOS');
check('values with one title make one login, labeled, the user name no secret', login.length === 1 && login[0].fields?.map((x) => `${x.label}:${x.name}:${x.secret}`).join('|') === 'Benutzername:IONOS_USER:false|Passwort:IONOS_PASSWORD:true'
    && login[0].url === 'https://www.ionos.de/' && login[0].name === 'IONOS_PASSWORD', login);
check('… another bot cannot add to it', (await run(other, { name: 'IONOS_PIN', value: 'pin-123456', title: 'IONOS' })).error);

// Values first stored apart, then again with one title (the case of 2026-11-27): they move into one login, nothing lost
await run(carlo, { name: 'KAS_LOGIN', value: 'w0123456' });
await run(carlo, { name: 'KAS_PASSWORD', value: 'kas-secret-77' });
await run(carlo, { name: 'KAS_LOGIN', value: 'w0123456', title: 'KAS', label: 'Benutzername', secret: false });
await run(carlo, { name: 'KAS_PASSWORD', value: 'kas-secret-77', title: 'KAS', label: 'Passwort' });
const kas = vaultEntries().filter((x) => x.title === 'KAS' || x.name.startsWith('KAS_'));
check('stored apart, then with one title: one login with both, the user name no secret', kas.length === 1 && kas[0].fields?.map((x) => `${x.label}:${x.name}:${x.secret}`).join('|') === 'Benutzername:KAS_LOGIN:false|Passwort:KAS_PASSWORD:true', kas.map((x) => ({ title: x.title, fields: x.fields?.map((f) => f.name) })));
check('… and the bot has both values', vaultEnv('cloud').KAS_LOGIN === 'w0123456' && vaultEnv('cloud').KAS_PASSWORD === 'kas-secret-77');

// No value at all: the entry is prepared, the user only types the value into the vault
const prep = await run(carlo, { name: 'STRIPE_TEST_SECRET_KEY', title: 'Stripe (Test)', url: 'https://dashboard.stripe.com', label: 'Secret key', note: 'Checkout' });
await run(carlo, { name: 'STRIPE_TEST_PUBLISHABLE_KEY', title: 'Stripe (Test)', label: 'Publishable key', secret: false });
const stripe = () => vaultViews().find((x) => x.title === 'Stripe (Test)');
check('no source: prepared, one login with both fields marked as missing a value', !prep.error && prep.text.startsWith('Prepared') && prep.text.includes('Stripe (Test)')
    && stripe()?.fields?.map((x) => `${x.label}:${x.name}:${x.secret}:${x.missing}`).join('|') === 'Secret key:STRIPE_TEST_SECRET_KEY:true:true|Publishable key:STRIPE_TEST_PUBLISHABLE_KEY:false:true', stripe());
check('… the chat says where to type the value in', readHistory('cloud').some((x) => x.role === 'event' && x.text.includes('STRIPE_TEST_SECRET_KEY') && x.text.includes('Stripe (Test)')));
check('… the bot has no such variable yet, and its prompt does not name it', !('STRIPE_TEST_SECRET_KEY' in vaultEnv('cloud')) && !('STRIPE_TEST_PUBLISHABLE_KEY' in vaultEnv('cloud')) && !vaultNames('cloud').some((n) => n.startsWith('STRIPE_')));
check('a prepared entry of one plain secret is marked as well', !(await run(carlo, { name: 'PLAIN_TOKEN' })).error && vaultViews().find((x) => x.name === 'PLAIN_TOKEN')?.fields?.[0].missing === true);
// the user types the secret in the app: the other field stays prepared
const st = vaultEntries().find((x) => x.title === 'Stripe (Test)')!;
saveVaultEntry({ id: st.id, name: st.name, note: st.note, bots: st.bots, title: st.title, url: st.url, fields: st.fields!.map(({ value: _v, ...f }) => (f.name === 'STRIPE_TEST_SECRET_KEY' ? { ...f, value: 'sk_test_0123456789' } : f)) }); // gitleaks:allow
check('the user typed one value: the bot has it, the field is no longer missing, the other still is', vaultEnv('cloud').STRIPE_TEST_SECRET_KEY === 'sk_test_0123456789' && !('STRIPE_TEST_PUBLISHABLE_KEY' in vaultEnv('cloud')) // gitleaks:allow
    && stripe()?.fields?.map((x) => Boolean(x.missing)).join() === 'false,true' && stripe()?.by === 'cloud', stripe());
const kept = await run(carlo, { name: 'STRIPE_TEST_SECRET_KEY' });
check('preparing again never takes a value away', !kept.error && kept.text.includes('nothing changed') && vaultEnv('cloud').STRIPE_TEST_SECRET_KEY === 'sk_test_0123456789'); // gitleaks:allow
check('a value shorter than a secret may be is still refused', (await run(carlo, { name: 'SHORT_X', value: 'abcdefgh' })).error === false && (() => { try { saveVaultEntry({ id: '', name: 'SHORT_Y', note: '', bots: null, value: 'abc' }); return false; } catch { return true; } })());

// Into the folder's vault, its .env: written there, not into the account's vault
fs.writeFileSync(path.join(folder, 'token.txt'), 'folder-token-0123456789\n');
const env = () => fs.readFileSync(path.join(folder, '.env'), 'utf8');
const into = await run(carlo, { name: 'PROJECT_TOKEN', from_file: 'token.txt', place: 'folder' });
check('place folder: into the .env, the other lines stay', !into.error && env() === 'ALLINKL_KAS_PASSWORD=changed-secret-2\nPROJECT_TOKEN=folder-token-0123456789\n', env());
check('… not into the account\'s vault, the answer without the value', !vaultEntries().some((x) => x.name === 'PROJECT_TOKEN') && !into.text.includes('folder-token') && into.text.startsWith('Added'));
check('… every bot in the folder has it', vaultEnv('cloud', folder).PROJECT_TOKEN === 'folder-token-0123456789' && vaultEnv('mail', folder).PROJECT_TOKEN === 'folder-token-0123456789');
check('… again: replaced', (await run(carlo, { name: 'PROJECT_TOKEN', value: 'folder-token-new', place: 'folder' })).text.startsWith('Replaced') && env().includes('PROJECT_TOKEN=folder-token-new\n'));
const pf = await run(carlo, { name: 'PROJECT_PREPARED', place: 'folder' });
check('… without a value: an empty line the user fills in, a line that is there stays', !pf.error && pf.text.startsWith('Prepared') && env().endsWith('PROJECT_PREPARED=\n')
    && (await run(carlo, { name: 'PROJECT_TOKEN', place: 'folder' })).text.includes('nothing changed') && env().includes('PROJECT_TOKEN=folder-token-new\n'), env());
check('… a reserved name: refused, the file unchanged', (await run(carlo, { name: 'OPENAI_API_KEY', value: 'sk-1234567', place: 'folder' })).error && !env().includes('OPENAI'));

// a one-time password of the entry's own: the backend works out the code for a sign-in form
const twofa = await run(carlo, { name: 'SITE_OTP', title: 'Site', url: 'https://site.example', label: 'One-time password', value: 'otpauth://totp/x?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' }); // gitleaks:allow (the RFC 6238 test secret)
await run(carlo, { name: 'SITE_PASSWORD', title: 'Site', label: 'Password', value: 'site-password-1' });
const site = vaultEntries().find((x) => x.title === 'Site')!;
const signIn = (m as unknown as { loginOf(e: unknown): { user: string; password: string; code?: () => Promise<string> } }).loginOf(site);
check('a one-time password: its code for the form, not taken for the password, no variable of the bot', !twofa.error && signIn.password === 'site-password-1' && /^\d{6}$/.test(await signIn.code!())
    && !('SITE_OTP' in vaultEnv('cloud')) && vaultEnv('cloud').SITE_PASSWORD === 'site-password-1', Object.keys(signIn));

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
