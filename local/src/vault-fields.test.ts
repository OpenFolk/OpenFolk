// Tests for vault entries as logins (vault.ts, favicon.ts):  node local/src/vault-fields.test.ts
// An entry has a title, a website with its logo and fields; each field is an environment variable, only secret ones are
// blacked out and hidden from the app, an older app or vault_add changes the field of its name, and the logo comes from
// the website's own icon.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-fields-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = Buffer.alloc(32, 5).toString('base64');
process.env.ALLOWED_ROOTS = path.resolve(import.meta.dirname, '..', '..');
const { entryNames, findByName, redact, saveVaultEntry, setVaultIcon, vaultEntries, vaultEnv, vaultNames, vaultViews, VaultError } = await import('./vault.ts');
const { inAccount } = await import('./store.ts');
const { checkClientFrame } = await import('./frames.ts');
const { fetchFavicon, iconLinks } = await import('./favicon.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const fails = (f: () => unknown): string => { try { f(); return ''; } catch (e) { return e instanceof VaultError ? e.code : (e as Error).message; } };

const LOGIN = 'w0123456';
const PASSWORD = 'kas-secret-pw-1';

inAccount('main', () => {
    const e = saveVaultEntry({
        id: '', name: '', note: 'server-tests.de', bots: ['cloud'], title: 'All-Inkl KAS', url: 'kas.all-inkl.com',
        fields: [
            { id: 'u', label: 'Benutzername', name: 'allinkl_kas_login', secret: false, value: LOGIN },
            { id: 'p', label: 'Passwort', name: 'ALLINKL_KAS_PASSWORD', secret: true, value: PASSWORD },
        ],
    });
    check('a login: title, website with https, fields with their names in capitals', e.title === 'All-Inkl KAS' && e.url === 'https://kas.all-inkl.com/' && JSON.stringify(entryNames(e)) === '["ALLINKL_KAS_LOGIN","ALLINKL_KAS_PASSWORD"]', e);
    check('… the main field is the secret one, for older apps and backends', e.name === 'ALLINKL_KAS_PASSWORD' && e.value === PASSWORD);
    check('every field is a variable of the bots that may use it', vaultEnv('cloud').ALLINKL_KAS_LOGIN === LOGIN && vaultEnv('cloud').ALLINKL_KAS_PASSWORD === PASSWORD && !('ALLINKL_KAS_LOGIN' in vaultEnv('mail')));
    check('… and named in their prompt', JSON.stringify(vaultNames('cloud')) === '["ALLINKL_KAS_LOGIN","ALLINKL_KAS_PASSWORD"]');
    check('only the secret is blacked out, the user name stays readable', redact(`login ${LOGIN} pw ${PASSWORD}`) === `login ${LOGIN} pw [vault:ALLINKL_KAS_PASSWORD]`, redact(`login ${LOGIN} pw ${PASSWORD}`));
    const view = vaultViews()[0];
    check('the app sees the user name, never the password', view.fields?.find((f) => f.name === 'ALLINKL_KAS_LOGIN')?.value === LOGIN && !('value' in (view.fields?.find((f) => f.name === 'ALLINKL_KAS_PASSWORD') ?? {}))
        && !JSON.stringify(vaultViews()).includes(PASSWORD), view);
    check('the main secret is stored in value only, not in the fields (an older backend shows fields as they are)', JSON.stringify(vaultEntries()[0].fields).includes(LOGIN) && !JSON.stringify(vaultEntries()[0].fields).includes(PASSWORD));
    check('found by any of its fields', findByName('ALLINKL_KAS_LOGIN')?.id === e.id && findByName('ALLINKL_KAS_PASSWORD')?.id === e.id);

    // changing: a secret left out keeps its value; another entry cannot take a field's name
    const changed = saveVaultEntry({ id: e.id, name: '', note: 'x', bots: ['cloud'], title: 'All-Inkl', fields: [
        { id: 'u', label: 'Benutzername', name: 'ALLINKL_KAS_LOGIN', secret: false, value: 'w0999999' },
        { id: 'p', label: 'Passwort', name: 'ALLINKL_KAS_PASSWORD', secret: true },
        { id: '', label: 'FTP-Server', name: 'ALLINKL_FTP_HOST', secret: false, value: 'w0999999.kasserver.com' },
    ] });
    check('changed: the password left out is kept, a field added', vaultEnv('cloud').ALLINKL_KAS_PASSWORD === PASSWORD && vaultEnv('cloud').ALLINKL_FTP_HOST === 'w0999999.kasserver.com'
        && vaultEnv('cloud').ALLINKL_KAS_LOGIN === 'w0999999' && changed.fields?.length === 3 && !!changed.fields[2].id);
    check('the website kept, its logo too while it stays', changed.url === 'https://kas.all-inkl.com/');
    check('a field name of another entry is taken', fails(() => saveVaultEntry({ id: '', name: 'ALLINKL_FTP_HOST', note: '', bots: null, value: 'abcdefgh' })) === 'taken');
    check('the same name twice in one entry is refused', fails(() => saveVaultEntry({ id: '', name: '', note: '', bots: null, fields: [
        { id: '', label: '', name: 'A_ONE', secret: true, value: 'abcdefgh' }, { id: '', label: '', name: 'A_ONE', secret: false, value: 'x' }] })) === 'taken');
    check('a short secret is refused, a short plain field is fine', fails(() => saveVaultEntry({ id: '', name: '', note: '', bots: null, fields: [{ id: '', label: '', name: 'B_PIN', secret: true, value: '123' }] })) === 'value'
        && fails(() => saveVaultEntry({ id: '', name: '', note: '', bots: null, fields: [{ id: '', label: 'Port', name: 'B_PORT', secret: false, value: '22' }] })) === '');
    check('a website that is no http(s) address is refused', fails(() => saveVaultEntry({ id: '', name: 'C_TOKEN', note: '', bots: null, value: 'abcdefgh', url: 'javascript:alert(1)' })) === 'url'
        && fails(() => saveVaultEntry({ id: '', name: 'C_TOKEN', note: '', bots: null, value: 'abcdefgh', url: 'localhost' })) === 'url');

    // an older app or vault_add: name and value change the field of that name, the others stay
    saveVaultEntry({ id: e.id, name: 'ALLINKL_KAS_PASSWORD', note: 'x', bots: ['cloud'], value: 'new-secret-pw-2' });
    const after = vaultEntries().find((x) => x.id === e.id)!;
    check('an older app changes the password, the other fields and the title stay', vaultEnv('cloud').ALLINKL_KAS_PASSWORD === 'new-secret-pw-2' && after.fields?.length === 3 && after.title === 'All-Inkl' && vaultEnv('cloud').ALLINKL_KAS_LOGIN === 'w0999999');
    saveVaultEntry({ id: e.id, name: 'ALLINKL_KAS_LOGIN', note: 'x', bots: ['cloud'], value: 'w0111111' });
    check('… or the user name, by its name, still no secret', vaultEnv('cloud').ALLINKL_KAS_LOGIN === 'w0111111' && vaultEntries().find((x) => x.id === e.id)!.fields!.find((f) => f.name === 'ALLINKL_KAS_LOGIN')!.secret === false);

    // an entry of one plain secret keeps the shape from before
    const plain = saveVaultEntry({ id: '', name: 'HETZNER_TOKEN', note: '', bots: null, value: 'hetzner-123456' });
    check('one plain secret: no fields stored, as before', !plain.fields && plain.name === 'HETZNER_TOKEN' && vaultViews().find((v) => v.id === plain.id)?.fields === undefined);

    // the logo
    check('the logo is kept for the website it was fetched for', setVaultIcon(e.id, 'https://kas.all-inkl.com/', 'data:image/png;base64,AAAA') && vaultViews().find((v) => v.id === e.id)?.icon === 'data:image/png;base64,AAAA');
    check('a logo for a website the entry no longer has is dropped', !setVaultIcon(e.id, 'https://other.example/', 'data:image/png;base64,BBBB'));
    saveVaultEntry({ id: e.id, name: '', note: 'x', bots: ['cloud'], url: 'https://all-inkl.com', fields: after.fields!.map(({ value: _v, ...f }) => f) });
    check('a new website drops the old logo (fetched anew)', !vaultEntries().find((x) => x.id === e.id)!.icon);

    check('frame: a login with fields passes', checkClientFrame({ type: 'vault_save', entry: { id: '', name: 'X_PASSWORD', note: '', bots: null, title: 'X', url: 'https://x.example', fields: [
        { id: '', label: 'User', name: 'X_USER', secret: false, value: 'u' }, { id: '', label: 'Password', name: 'X_PASSWORD', secret: true, value: 'abcdefgh' }] } }).ok);
});

// ---- favicon.ts
const html = '<head><link rel="stylesheet" href="/a.css"><link rel="icon" href="/fav-32.png" sizes="32x32"><link rel="icon" sizes="192x192" href="icons/big.png">'
    + '<link rel="mask-icon" href="/mask.svg"><link rel="apple-touch-icon" href="https://cdn.example/touch.png"></head>';
check('icon links: apple-touch-icon first, then the largest, no mask icon', JSON.stringify(iconLinks(html, 'https://site.example/start/'))
    === '["https://cdn.example/touch.png","https://site.example/start/icons/big.png","https://site.example/fav-32.png"]', iconLinks(html, 'https://site.example/start/'));
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const asked: string[] = [];
const fake = async (url: string) => {
    asked.push(url);
    if (url === 'https://site.example/') return new Response('<link rel="icon" href="/missing.png"><link rel="icon" href="/logo.png">', { headers: { 'content-type': 'text/html' } });
    if (url === 'https://site.example/logo.png') return new Response(png, { headers: { 'content-type': 'application/octet-stream' } });
    return new Response('', { status: 404 });
};
const icon = await fetchFavicon('https://site.example/', fake as never);
check('favicon: the first icon the page names that loads, its type from its bytes', icon === `data:image/png;base64,${png.toString('base64')}` && asked.includes('https://site.example/missing.png'), [icon, asked]);
const fallback = await fetchFavicon('https://bare.example/', (async (url: string) => (url === 'https://bare.example/favicon.ico'
    ? new Response(Buffer.from([0, 0, 1, 0, 1, 0]), { headers: { 'content-type': 'image/x-icon' } }) : new Response('', { status: 404 }))) as never);
check('favicon: without icons in the page /favicon.ico', fallback?.startsWith('data:image/x-icon;base64,') === true, fallback);
const evil = await fetchFavicon('https://evil.example/', (async (url: string) => (url.endsWith('/favicon.ico')
    ? new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', { headers: { 'content-type': 'image/svg+xml' } }) : new Response('', { status: 404 }))) as never);
check('favicon: an SVG with a script is not taken', evil === null);
check('favicon: no http(s) address, no request', (await fetchFavicon('file:///etc/passwd', (async () => { throw new Error('asked'); }) as never)) === null);

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
