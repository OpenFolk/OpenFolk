// The website of a bot's folder: the own field, a dev server started from the folder, a built site on its own static
// server; into the browser only while it is empty.
//   node local/src/bot-website.test.ts
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { apacheConfigs, builtSite, devServer, siteOf, webSites, listeners, parseLsof, parseNetstat, parseSs, serveFolder, showWebsite, websiteOf, type Listener } from './bot-website.ts';
import type { Cdp } from './cdp.ts';
import { removeTree } from './remove-tree.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || !detail ? '' : `: ${JSON.stringify(detail)}`}`); if (!ok) failed++; };

// ------------------------------------------------------------------ Parsers
const netstat = [
    '  Proto  Local Address          Foreign Address        State           PID',
    '  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1200',
    '  TCP    127.0.0.1:5173         0.0.0.0:0              LISTENING       4711',
    '  TCP    192.168.1.5:139        0.0.0.0:0              LISTENING       4',
    '  TCP    127.0.0.1:5173         127.0.0.1:50000        ESTABLISHED     4711',
    '  TCP    [::1]:3000             [::]:0                 LISTENING       815',
    '  TCP    127.0.0.1:8080         0.0.0.0:0              ABHÖREN         816',
].join('\r\n');
const ns = parseNetstat(netstat);
check('netstat: listening on this machine only, with port and pid, in any language', JSON.stringify(ns.map((l) => [l.port, l.pid])) === '[[135,1200],[5173,4711],[3000,815],[8080,816]]', ns);
const ss = parseSs('LISTEN 0 511 127.0.0.1:5173 0.0.0.0:* users:(("node",pid=321,fd=20))\nLISTEN 0 4096 10.0.0.2:22 0.0.0.0:* users:(("sshd",pid=1,fd=3))\nLISTEN 0 511 *:8080 *:* users:(("php",pid=99,fd=4))');
check('ss: local and any address, not one of the network', JSON.stringify(ss) === '[{"port":5173,"pid":321},{"port":8080,"pid":99}]', ss);
const lsof = parseLsof('p55\nnlocalhost:5173\nn10.1.1.1:80\np56\nn*:3000\n');
check('lsof: pid lines before their addresses', JSON.stringify(lsof) === '[{"port":5173,"pid":55},{"port":3000,"pid":56}]', lsof);

// ------------------------------------------------------------------ Folders
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-website-'));
const folder = path.join(root, 'shop');
fs.mkdirSync(path.join(folder, 'dist', 'assets'), { recursive: true });
fs.mkdirSync(path.join(folder, 'public'), { recursive: true });
fs.writeFileSync(path.join(folder, 'dist', 'index.html'), '<!doctype html><title>Shop</title><script type="module" src="/assets/app.js"></script>');
fs.writeFileSync(path.join(folder, 'dist', 'assets', 'app.js'), 'export {};');
fs.writeFileSync(path.join(folder, 'dist', '.env'), 'SECRET=1');
fs.writeFileSync(path.join(folder, 'public', 'index.html'), 'public');
check('built site: dist before public', builtSite(folder) === path.join(folder, 'dist'));
check('no index.html anywhere: none', builtSite(path.join(folder, 'dist', 'assets')) === null);

const url = await serveFolder(path.join(folder, 'dist'));
check('one static server per folder', url === await serveFolder(path.join(folder, 'dist')) && /^http:\/\/localhost:\d+\/$/.test(url), url);
const port = Number(new URL(url).port);
const get = (p: string, host = `localhost:${port}`) => new Promise<{ status: number; type: string; body: string }>((ok, fail) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: { host } }, (res) => {
        let body = '';
        res.on('data', (c) => { body += c; });
        res.on('end', () => ok({ status: res.statusCode ?? 0, type: String(res.headers['content-type']), body }));
    }).on('error', fail);
});
const home = await get('/');
check('static: the index with its type', home.status === 200 && home.type.startsWith('text/html') && home.body.includes('Shop'), home);
const js = await get('/assets/app.js');
check('static: a module script as JavaScript (what file:// cannot)', js.status === 200 && js.type.startsWith('text/javascript'), js);
check('static: an app route gets the index', (await get('/settings')).body.includes('Shop'));
check('static: hidden files stay hidden', (await get('/.env')).status === 404);
check('static: nothing above the root', (await get('/../public/index.html')).status !== 200 && (await get('/%2e%2e/public/index.html')).status === 404);
check('static: another host name is refused (DNS rebinding)', (await get('/', `evil.example:${port}`)).status === 403);

// ------------------------------------------------------------------ The website of a bot
const none = async () => [] as Listener[];
check('own field: an address as it is', await websiteOf({ folder, website: 'http://shop.localhost/' }, { list: none }) === 'http://shop.localhost/');
check('own field: a folder of its folder, served', await websiteOf({ folder, website: 'public' }, { list: none }) === await serveFolder(path.join(folder, 'public')));
const page = await websiteOf({ folder, website: 'public/index.html' }, { list: none });
check('own field: an HTML file, served with its folder', page === (await serveFolder(path.join(folder, 'public'))) + 'index.html', page);
check('own field gone: found by itself', await websiteOf({ folder, website: 'nope' }, { list: none, apacheConfigs: [] }) === url);
check('nothing set, nothing running: the built site', await websiteOf({ folder }, { list: none, apacheConfigs: [] }) === url);
check('an empty folder: none', await websiteOf({ folder: path.join(folder, 'dist', 'assets') }, { list: none, apacheConfigs: [] }) === null);

// A dev server: answers with HTML, started from the folder
const dev = http.createServer((_q, r) => { r.writeHead(200, { 'content-type': 'text/html' }).end('<p>dev</p>'); });
await new Promise<void>((ok) => dev.listen(0, '127.0.0.1', ok));
const devPort = (dev.address() as { port: number }).port;
const api = http.createServer((_q, r) => { r.writeHead(200, { 'content-type': 'application/json' }).end('{}'); });
await new Promise<void>((ok) => api.listen(0, '127.0.0.1', ok));
const apiPort = (api.address() as { port: number }).port;
const win = folder.replace(/\//g, '\\').toUpperCase();
const list: Listener[] = [
    { port: apiPort, pid: 10, cmd: `node ${folder}/server.js` },
    { port: devPort, pid: 11, cmd: `"C:\\node.exe" ${win}\\node_modules\\vite\\bin\\vite.js` },
    { port: 9, pid: 12, cmd: 'node /elsewhere/vite.js' },
];
check('dev server: from the folder (Windows path, any case), answering HTML; JSON is no website', await devServer(folder, list, 1) === devPort);
check('dev server: found by its working folder (Linux, macOS)', await devServer(folder, [{ port: devPort, pid: 13, cmd: 'vite', cwd: path.join(folder, 'web') }], 1) === devPort);
check('dev server: not the backend itself', await devServer(folder, [{ port: devPort, pid: 1, cmd: `node ${folder}/x.js` }], 1) === null);
check('dev server: not a bot browser whose profile lives here', await devServer(folder, [{ port: devPort, pid: 14, cmd: `chrome --remote-debugging-port=0 --user-data-dir=${folder}/data` }], 1) === null);
check('dev server: another folder of the same start does not count', await devServer(folder, [{ port: devPort, pid: 15, cmd: `node ${folder}-old/vite.js` }], 1) === null);
check('dev server wins over the built site', await websiteOf({ folder }, { list: async () => list, ownPid: 1 }) === `http://localhost:${devPort}/`);
dev.close();
api.close();

// Apache: the virtual hosts of its config, includes followed, the one serving the folder
const srv = path.join(root, 'apache');
fs.mkdirSync(path.join(srv, 'conf', 'sites-enabled'), { recursive: true });
fs.mkdirSync(path.join(srv, 'bin'), { recursive: true });
const slash = (p: string) => p.replaceAll('\\', '/');
fs.writeFileSync(path.join(srv, 'conf', 'httpd.conf'), [
    `Define SRVROOT "${slash(srv)}"`, 'ServerRoot "${SRVROOT}"', 'IncludeOptional "${SRVROOT}/conf/sites-enabled/*.conf"', 'IncludeOptional conf/missing/*.conf',
].join('\n'));
const f2 = slash(folder);
fs.writeFileSync(path.join(srv, 'conf', 'sites-enabled', '00-default.conf'), [
    '<VirtualHost _default_:80>', '    DocumentRoot "C:/www"', '</VirtualHost>',
    '<VirtualHost *:443>', '    ServerName shop.localhost', `    DocumentRoot "${f2}/public"`, '</VirtualHost>',
    '<VirtualHost *:80>', '    ServerName shop.localhost', `    DocumentRoot "${f2}/public"`, '</VirtualHost>',
    '# <VirtualHost *:80> ServerName old.localhost', '<VirtualHost *:8080>', '    ServerName www.localhost', `    DocumentRoot "${path.dirname(f2)}"`, '</VirtualHost>',
].join('\r\n'));
const httpd = path.join(srv, 'bin', 'httpd.exe');
const confs = apacheConfigs([{ port: 80, pid: 20, cmd: `"${httpd}" -k runservice` }]);
check('apache: the config of the running httpd, next to its bin folder', confs[0] === path.join(srv, 'conf', 'httpd.conf'), confs);
const sites = webSites(confs);
check('apache: hosts with a name of their own, through Define and includes', sites.length === 3 && sites.some((s) => s.url === 'http://www.localhost:8080/'), sites);
check('apache: the host of the folder, plain http first', siteOf(folder, sites) === 'http://shop.localhost/');
check('apache: a host above the folder is not its website', siteOf(path.join(folder, 'dist'), sites) === null);
check('apache before the built site', await websiteOf({ folder }, { list: none, apacheConfigs: confs }) === 'http://shop.localhost/');

const real = await listeners();
check('listeners of this machine: a list (may be empty without the tools)', Array.isArray(real) && real.every((l) => l.port > 0 && l.pid >= 0), real.slice(0, 3));

// ------------------------------------------------------------------ Into the browser
const fake = (urls: string[]) => {
    const calls: [string, Record<string, unknown> | undefined][] = [];
    const cdp = {
        call: async (method: string, params?: Record<string, unknown>) => {
            calls.push([method, params]);
            if (method === 'Target.getTargets') return { targetInfos: urls.map((u, i) => ({ targetId: `t${i}`, type: 'page', url: u })) };
            if (method === 'Target.attachToTarget') return { sessionId: 's1' };
            return {};
        },
        on: () => undefined, onClose: () => undefined, close: () => undefined,
    } as unknown as Cdp;
    return { cdp, calls };
};
let asked = 0;
const later = async () => { asked++; return 'http://localhost:5173/'; };
let f = fake(['about:blank']);
check('empty tab: the website goes there', await showWebsite(f.cdp, later) && f.calls.some(([m, p]) => m === 'Page.navigate' && p?.url === 'http://localhost:5173/'), f.calls);
f = fake([]);
check('no tab: one opens with the website', await showWebsite(f.cdp, later) && f.calls.some(([m, p]) => m === 'Target.createTarget' && p?.url === 'http://localhost:5173/'));
asked = 0;
f = fake(['about:blank', 'https://example.com/login']);
check('a page is open: it stays, nothing is looked for', !(await showWebsite(f.cdp, later)) && asked === 0 && !f.calls.some(([m]) => m === 'Page.navigate'));
f = fake(['about:blank']);
check('no website: nothing happens', !(await showWebsite(f.cdp, null)) && f.calls.length === 1);

removeTree(root);
process.exit(failed ? 1 : 0);
