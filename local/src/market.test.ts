// The marketplace (market.ts) against a stand-in of the service: address, key, catalog and access, codes, checkout, the
// archive (checksum, bad archives of every kind), the pause when access ends and the 14 days without an answer, and
// an update that comes as a commit on top of the installed version.
//   node src/market.test.ts
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-market-'));
const root = path.join(tmp, 'bots');
fs.mkdirSync(root);
Object.assign(process.env, { DATA_DIR: path.join(tmp, 'data'), ROUTINES_FILE: 'off', CLAUDE_CONFIG_DIR: path.join(tmp, 'claude'), ALLOWED_ROOTS: root, MACHINE_NAME: 'desk' });

let failures = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
    if (!ok) failures++;
    console.log(`${ok ? 'ok   ' : 'FAILED'} ${name}${ok || got === undefined ? '' : ` -> ${JSON.stringify(got)}`}`);
};
const refused = (p: Promise<unknown>) => p.then(() => '', (e: Error) => e.message);
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

// ------------------------------------------------------------------ archives

interface Entry { name: string; data?: string; type?: string; link?: string }
function tar(entries: Entry[], end = true): Buffer {
    const out: Buffer[] = [];
    for (const e of entries) {
        const data = Buffer.from(e.data ?? '');
        const h = Buffer.alloc(512);
        h.write(e.name, 0, 100);
        h.write('0000644\0', 100);
        h.write('0000000\0', 108);
        h.write('0000000\0', 116);
        h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
        h.write('00000000000\0', 136);
        h.write('        ', 148);
        h.write(e.type ?? '0', 156);
        if (e.link) h.write(e.link, 157);
        h.write('ustar\x0000', 257, 'latin1');
        h.write(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
        out.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
    }
    if (end) out.push(Buffer.alloc(1024));
    return zlib.gzipSync(Buffer.concat(out));
}
const pax = (key: string, value: string) => {
    const rest = ` ${key}=${value}\n`;
    let n = rest.length + 1;
    while (String(n).length + rest.length !== n) n = String(n).length + rest.length;
    return `${n}${rest}`;
};
const manifest = (role: string, id = 'openfolk/research') => JSON.stringify({
    schema: 1, id, name: 'Rudolf', role, publisher: { name: 'OpenFolk' }, license: 'LicenseRef-OpenFolk-Agent',
    approval: 'risky', engines: { recommended: 'claude', supported: ['claude'] },
});
const pack = (role: string, id?: string) => tar([{ name: 'openfolk-agent.json', data: manifest(role, id) }, { name: 'AGENTS.md', data: `# ${role}\n` }, { name: 'docs/', type: '5' }, { name: 'docs/a.md', data: 'a' }]);

// ------------------------------------------------------------------ the service

const png = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n', 'latin1'), Buffer.from('picture')]);
const cv = { category: 'Research', role: 'Researches', headline: 'I find it.', letter: ['Hello'], tasks: ['Search'], needs: [['A question', 'to start']], tools: ['Browser'] };
const s = { up: true, state: 'open', min: '1.0.0', granted: false, version: '1.0.0', archive: pack('One'), sum: '', size: 0, checkout: 'https://checkout.example/pay', keys: 0, known: true, calls: [] as string[], auth: [] as string[] };
const KEY = `ofm_${'ab'.repeat(24)}`;
const listed = (own: boolean) => ({
    ok: true, schema: 2, state: s.state, minOpenFolk: s.min, can: { redeem: true, buy: true }, groups: own && s.granted ? ['Masterclass'] : [],
    agents: s.state === 'closed' ? [] : [{
        slug: 'research', id: 'openfolk/research', name: 'Rudolf', version: s.version, sha256: s.sum || sha(s.archive), size: s.size || s.archive.length, avatar: sha(png),
        publisher: 'OpenFolk', license: 'LicenseRef-OpenFolk-Agent', engines: ['claude'], price: { amount: 1900, currency: 'eur' }, de: cv, en: cv,
        ...(own ? { access: s.granted ? { granted: true, source: 'code', group: 'Masterclass', until: null, ending: false } : { granted: false } } : {}),
    }, { slug: '../x', name: 'Broken' }],
});
const server = http.createServer((req, res) => {
    const way = `${req.method} ${req.url}`;
    s.calls.push(way);
    s.auth.push(req.headers.authorization ?? '');
    const json = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (!s.up) { res.writeHead(502); res.end('<h1>Bad gateway</h1>'); return; }
    const own = s.known && req.headers.authorization === `Bearer ${KEY}`;
    let body = '';
    req.on('data', (d) => { body += d; }).on('end', () => {
        if (way === 'GET /catalog.json') return json(200, listed(false));
        if (way === 'POST /keys') { s.keys++; return json(201, { ok: true, key: KEY }); }
        if (way === `GET /avatars/${sha(png)}`) return res.end(png);
        if (!own) return json(401, { ok: false, error: 'Unbekannter Marktplatz-Schlüssel.' });
        if (way === 'GET /access') return json(200, listed(true));
        if (way === 'POST /codes/redeem') {
            const { code } = JSON.parse(body) as { code: string };
            if (code !== 'OF-GOOD') return json(404, { ok: false, error: 'Diesen Code gibt es nicht.' });
            s.granted = true;
            return json(200, { ok: true, group: 'Masterclass' });
        }
        if (way === 'POST /checkout') return json(201, { ok: true, url: s.checkout });
        if (way === `GET /agents/research/${s.version}.tar.gz`) return s.granted ? res.end(s.archive) : json(403, { ok: false, error: 'Kein Zugang.' });
        json(404, { ok: false, error: 'Unbekannt.' });
    });
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
process.env.MARKET_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const market = await import('./market.ts');
const { installPackage, previewOf } = await import('./package-install.ts');
const { applyUpdate, findUpdate, planUpdate } = await import('./package-update.ts');
const { checkClientFrame } = await import('./frames.ts');
const { saveBot } = await import('./bots.ts');
const { accountPath } = await import('./store.ts');
const { t } = await import('./i18n.ts');
const file = accountPath('market.json');

check('the address: official, own, off, never plain http elsewhere', market.marketUrl({}) === 'https://market.openfolk.app' && market.marketUrl({ MARKET_URL: 'off' }) === ''
    && market.marketUrl({ MARKET_URL: 'http://example.com' }) === '' && market.marketUrl({ MARKET_URL: 'https://m.example/' }) === 'https://m.example' && market.marketUrl({ MARKET_URL: 'http://localhost.evil.example' }) === '');

// ------------------------------------------------------------------ catalog, key, code, checkout

let view = await market.marketView();
check('looking makes no key', !s.keys && !fs.existsSync(file) && !view.member && s.calls.includes('GET /catalog.json'));
check('the catalog: a broken agent is left out, the picture comes along', view.agents.length === 1 && view.agents[0].avatar.startsWith('data:image/png;base64,') && !view.agents[0].access.granted && view.agents[0].price?.amount === 1900, view);
const asked = s.calls.length;
await market.marketView();
check('kept for an hour', s.calls.length === asked);
await market.marketView(true);
check('… unless asked anew', s.calls.length === asked + 1);

check('an unknown code: said in the user\'s language', await refused(market.redeemCode('OF-WRONG')) === t('market.codeUnknown') && s.keys === 1);
await Promise.all([market.redeemCode('OF-GOOD'), market.checkoutUrl('research', 'en')]);
check('one key for the account, whatever comes at once', s.keys === 1 && JSON.parse(fs.readFileSync(file, 'utf8')).key === KEY);
if (process.platform !== 'win32') check('the key is for the user alone', (fs.statSync(file).mode & 0o077) === 0);
view = await market.marketView();
check('after the code: access, and never the key', view.agents[0].access.granted && view.agents[0].access.group === 'Masterclass' && view.member === true && !JSON.stringify(view).includes('ofm_'));
check('the key goes with no picture', s.calls.every((c, i) => !c.includes('/avatars/') || s.auth[i] === ''));
s.checkout = 'http://checkout.example/pay';
check('a checkout without https is refused', await refused(market.checkoutUrl('research', 'de')) === t('market.badAnswer'));

// ------------------------------------------------------------------ archives

const bad: [string, Buffer][] = [
    ['a path up', tar([{ name: '../evil', data: 'x' }])], ['a path up inside', tar([{ name: 'a/../../evil', data: 'x' }])], ['an absolute path', tar([{ name: '/etc/evil', data: 'x' }])],
    ['a drive', tar([{ name: 'C:/evil', data: 'x' }])], ['a backslash', tar([{ name: '..\\evil', data: 'x' }])], ['a repository of its own', tar([{ name: '.git/config', data: 'x' }])],
    ['… written otherwise', tar([{ name: 'a/.GIT/hooks/x', data: 'x' }])], ['a trailing dot', tar([{ name: '.git./config', data: 'x' }])], ['a device', tar([{ name: 'nul.txt', data: 'x' }])],
    ['a symbolic link', tar([{ name: 'a', type: '2', link: '/etc' }])], ['a hard link', tar([{ name: 'a', type: '1', link: 'b' }])], ['a pipe', tar([{ name: 'a', type: '6' }])],
    ['a path up in a PAX header', tar([{ name: 'x', type: 'x', data: pax('path', '../evil') }, { name: 'a', data: 'x' }])], ['a size in a PAX header', tar([{ name: 'x', type: 'x', data: pax('size', '1') }, { name: 'a', data: 'x' }])],
    ['a path up in a long name', tar([{ name: 'l', type: 'L', data: '../../evil\0' }, { name: 'a', data: 'x' }])],
    ['the same file twice', tar([{ name: 'a', data: 'x' }, { name: 'A', data: 'y' }])], ['no end', tar([{ name: 'a', data: 'x' }], false)], ['no gzip', Buffer.from('hello')],
    ['a bomb', zlib.gzipSync(Buffer.alloc(90_000_000))],
];
for (const [name, b] of bad) {
    let error = '';
    try {
        market.readArchive(b);
    } catch (e) {
        error = (e as Error).message;
    }
    check(`refused: ${name}`, error !== '');
}
const long = `docs/${'n'.repeat(120)}.md`;
check('long names, both ways', [...market.readArchive(tar([{ name: 'x', type: 'x', data: pax('path', long) }, { name: 'a', data: '1' }, { name: 'l', type: 'L', data: `${long}2\0` }, { name: 'b', data: '2' }])).keys()].join() === `${long},${long}2`);

const good = s.archive;
s.sum = 'f'.repeat(64);
check('another checksum than announced: refused', await refused(market.stageMarketAgent('research')) === t('market.badChecksum'));
s.sum = '';
s.size = 10;
check('larger than announced: broken off', await refused(market.stageMarketAgent('research')) === t('market.tooLarge'));
s.size = 0;
s.archive = pack('One', 'someone/else');
check('another package than announced: refused', (await refused(market.stageMarketAgent('research'))) !== '');
s.archive = good;
s.min = '999.0.0';
check('needs a newer OpenFolk: said, not staged', await refused(market.stageMarketAgent('research')) === t('market.needsVersion', { version: '999.0.0' }) && (await market.marketView()).needsVersion === '999.0.0');
s.min = '1.0.0';
const leftovers = fs.readdirSync(accountPath('package-staging')).filter((n) => n !== 'no-hooks');
check('nothing refused stays in the staging folder', leftovers.length === 0, leftovers);

const staged = await market.stageMarketAgent('research');
check('staged: the preview names source and version', previewOf(staged).url === 'market:research' && previewOf(staged).ref === '1.0.0' && fs.readFileSync(path.join(staged.folder, 'docs/a.md'), 'utf8') === 'a');
let { bot } = await installPackage(staged, { stagingId: staged.stagingId, approval: 'write' });
check('installed: the machine with the access is noted', bot.package?.market?.machine === 'desk' && !bot.package.market.paused && bot.package.ref === '1.0.0', bot.package);

// ------------------------------------------------------------------ access ends

const day = 24 * 3600_000;
const pause = (now?: number) => market.pauseChanges([bot], now).map((c) => c.paused ?? 'on');
await market.checkAccess();
check('with access nothing changes', pause().length === 0);
s.up = false;
await market.checkAccess();
check('a service that is down: the last answer holds', pause(Date.now() + 13 * day).length === 0);
check('… for 14 days', pause(Date.now() + 15 * day).join() === 'unchecked');
s.up = true;
s.known = false;
await market.checkAccess();
check('an unknown key is no answer about access either', pause().length === 0);
s.known = true;
s.granted = false;
await market.checkAccess();
check('access ended: paused', pause().join() === 'ended');
check('a bot another machine installed is not judged here', market.pauseChanges([{ ...bot, package: { ...bot.package!, market: { machine: 'other' } } }]).length === 0);
bot = saveBot({ ...bot, package: { ...bot.package!, market: { machine: 'desk', paused: 'ended' } } });
check('… once, and without an update', pause().length === 0 && await findUpdate(bot) === null);
check('no access: no archive', await refused(market.stageMarketAgent('research')) === t('market.noAccess'));
s.granted = true;
await market.checkAccess();
check('access again: it goes on', pause().join() === 'on');
bot = saveBot({ ...bot, package: { ...bot.package!, market: { machine: 'desk' } } });
const url = process.env.MARKET_URL;
process.env.MARKET_URL = 'off';
check('switched off: nothing asked, nothing changes', await refused(market.marketView()) === t('market.off') && pause(Date.now() + 99 * day).length === 0);
process.env.MARKET_URL = url;

// ------------------------------------------------------------------ update

check('no newer version: nothing', await findUpdate(bot) === null);
s.version = '1.1.0';
s.archive = pack('Two');
market.resetMarketCache();
check('a newer version is found', await findUpdate(bot) === '1.1.0');
await market.fetchMarketVersion(bot, '1.1.0');
check('fetching it leaves the folder as it is', fs.readFileSync(path.join(bot.folder, 'AGENTS.md'), 'utf8').startsWith('# One'));
const before = s.calls.length;
await market.fetchMarketVersion(bot, '1.1.0');
check('… and it is fetched once', s.calls.length === before);
fs.writeFileSync(path.join(bot.folder, 'AGENTS.md'), '# Mine\n');
check('changes of the user\'s own: blocked, and they stay', !!(await planUpdate(bot, '1.1.0')).blocked && fs.readFileSync(path.join(bot.folder, 'AGENTS.md'), 'utf8') === '# Mine\n');
fs.writeFileSync(path.join(bot.folder, 'AGENTS.md'), '# One\n');
const plan = await planUpdate(bot, '1.1.0');
check('the plan names what changes', !plan.blocked && plan.changes.length === 1, plan);
bot = saveBot((await applyUpdate(bot, plan)).bot);
check('taken over', bot.package?.ref === '1.1.0' && bot.role === 'Two' && bot.package.market?.machine === 'desk' && fs.readFileSync(path.join(bot.folder, 'AGENTS.md'), 'utf8').startsWith('# Two'));
s.version = '1.2.0';
s.archive = pack('Three');
market.resetMarketCache();
await market.fetchMarketVersion(bot, (await findUpdate(bot))!);
check('and the next one on top of it', !(await planUpdate(bot, '1.2.0')).blocked);

check('frames: slugs and codes only', checkClientFrame({ type: 'market_preview', agent: 'research' }).ok && !checkClientFrame({ type: 'market_preview', agent: '../bots' }).ok
    && !checkClientFrame({ type: 'market_redeem', code: '' }).ok && !checkClientFrame({ type: 'market_checkout', agent: 'research', locale: 'fr' }).ok);
s.state = 'closed';
s.known = false;
fs.rmSync(file);
check('closed: no agents', (await market.marketView(true)).state === 'closed');

server.close();
process.exit(failures ? 1 : 0);
