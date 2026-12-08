// The website of a bot's folder, which its browser shows when it would otherwise be empty (wish of the user,
// 2026-12-06): the bot's own "website" field (an address, or a folder or HTML file of its folder), else a dev server
// running from the folder (Vite, Next, a PHP server …), else a virtual host of the machine's Apache serving the folder
// (openfolk.localhost), else a built site (dist/, build/, out/, public/ or the folder
// itself with an index.html). A folder is served by a small static server of its own on 127.0.0.1, since pages of
// file:// load no module scripts; it answers only for its own host name, so no other site can reach it by DNS.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { Cdp } from './cdp.ts';

/** A TCP port someone listens on, with what is known of the process. */
export interface Listener {
    port: number;
    pid: number;
    /** The command line; on Windows the only hint where it runs. */
    cmd: string;
    /** The working folder (Linux, macOS). */
    cwd?: string;
}

/** Folders a built site usually lands in, the most likely first. */
const BUILT = ['dist', 'build', 'out', '_site', 'public', '.'];
const BLANK = new Set(['', 'about:blank', 'chrome://newtab/', 'chrome://new-tab-page/', 'edge://newtab/']);

const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** The address for the bot's own field: an address as it is, a path (relative to the folder) served from there. */
export async function websiteOf(bot: { folder: string; website?: string }, opts: { ownPid?: number; list?: () => Promise<Listener[]>; apacheConfigs?: string[] } = {}): Promise<string | null> {
    const own = bot.website?.trim();
    if (own) {
        if (/^https?:\/\//i.test(own)) return own;
        const file = path.resolve(bot.folder, own);
        try {
            const st = fs.statSync(file);
            if (st.isDirectory()) return await serveFolder(file);
            if (st.isFile()) return (await serveFolder(path.dirname(file))) + encodeURIComponent(path.basename(file));
        } catch {
            // a path that is gone: the detection below
        }
    }
    const list = await (opts.list ?? listeners)().catch(() => []);
    const port = await devServer(bot.folder, list, opts.ownPid ?? process.pid);
    if (port) return `http://localhost:${port}/`;
    const site = siteOf(bot.folder, webSites(opts.apacheConfigs ?? apacheConfigs(list)));
    if (site) return site;
    const built = builtSite(bot.folder);
    return built ? serveFolder(built) : null;
}

/** The first listener started from the folder (working folder inside it, or the folder in its command line) that answers with HTML. */
export async function devServer(folder: string, list: Listener[], ownPid: number): Promise<number | null> {
    const f = norm(folder);
    const inside = (p: string) => p === f || p.startsWith(f + '/');
    // not the bots' browsers themselves, whose profiles may live in the folder
    const mine = list.filter((l) => l.pid !== ownPid && !l.cmd.includes('--remote-debugging-port') && ((l.cwd && inside(norm(l.cwd))) || norm(l.cmd).includes(f + '/') || norm(l.cmd).endsWith(f)));
    for (const port of [...new Set(mine.map((l) => l.port))].sort((a, b) => a - b)) if (await answersHtml(port)) return port;
    return null;
}

async function answersHtml(port: number): Promise<boolean> {
    try {
        // localhost: a dev server may listen on ::1 only (Vite on Windows)
        const r = await fetch(`http://localhost:${port}/`,{ signal: AbortSignal.timeout(1500), redirect: 'manual' });
        await r.body?.cancel();
        return (r.status < 400 && (r.headers.get('content-type') ?? '').includes('text/html')) || (r.status >= 300 && r.status < 400);
    } catch {
        return false;
    }
}

// ------------------------------------------------------------------ Sites of a web server (Apache)

/** A virtual host: its address and the folder it serves. */
export interface WebSite {
    url: string;
    root: string;
}

/**
 * The main config files of Apache on this machine: the one of a running httpd (its ServerRoot is next to its bin
 * folder, or given with -d), else the usual places on Linux and macOS.
 */
export function apacheConfigs(list: Listener[]): string[] {
    const found: string[] = [];
    for (const l of list) {
        const exe = /^"?([^"]*?httpd(?:\.exe)?)"?(?:\s|$)/i.exec(l.cmd.trim())?.[1];
        if (!exe) continue;
        const root = /\s-d\s+"?([^"\s]+)"?/.exec(l.cmd)?.[1] ?? path.dirname(path.dirname(exe));
        const conf = /\s-f\s+"?([^"\s]+)"?/.exec(l.cmd)?.[1] ?? 'conf/httpd.conf';
        found.push(path.resolve(root, conf));
    }
    found.push('/etc/apache2/apache2.conf', '/etc/httpd/conf/httpd.conf', '/opt/homebrew/etc/httpd/httpd.conf', '/usr/local/etc/httpd/httpd.conf');
    return [...new Set(found)].filter((f) => stat(f)?.isFile());
}

/** The virtual hosts of the configs, with their includes followed; a host name of its own only (no _default_). */
export function webSites(configs: string[]): WebSite[] {
    const sites: WebSite[] = [];
    const seen = new Set<string>();
    const read = (file: string, defines: Map<string, string>, serverRoot: string, depth: number) => {
        if (depth > 8 || seen.has(file)) return;
        seen.add(file);
        let text: string;
        try {
            text = fs.readFileSync(file, 'utf8');
        } catch {
            return;
        }
        let host: { port: number; name?: string; root?: string } | null = null;
        for (const raw of text.split(/\r?\n/)) {
            const line = raw.trim().replace(/\$\{(\w+)\}/g, (all, k: string) => defines.get(k) ?? all);
            if (!line || line.startsWith('#')) continue;
            const [word, ...rest] = line.split(/\s+/);
            const arg = rest.join(' ').replace(/^"(.*)"$/, '$1');
            const w = word.toLowerCase();
            if (w === 'define' && rest.length >= 2) defines.set(rest[0], rest.slice(1).join(' ').replace(/^"(.*)"$/, '$1'));
            else if (w === 'serverroot') serverRoot = arg;
            else if (w.startsWith('<virtualhost')) host = { port: Number(/:(\d+)>?\s*$/.exec(line)?.[1] ?? 80) };
            else if (w === '</virtualhost>') {
                if (host?.name && host.root) sites.push({ url: `${host.port === 443 ? 'https' : 'http'}://${host.name}${host.port === 80 || host.port === 443 ? '' : `:${host.port}`}/`, root: host.root });
                host = null;
            } else if (host && w === 'servername') host.name = arg.replace(/:\d+$/, '');
            else if (host && w === 'documentroot') host.root = arg;
            else if (w === 'include' || w === 'includeoptional') {
                const pattern = path.resolve(serverRoot, arg);
                const dir = path.dirname(pattern);
                const base = path.basename(pattern);
                const re = new RegExp('^' + base.replace(/[.+^$()|[\]\\{}]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
                let names: string[] = [];
                try {
                    names = base.includes('*') || base.includes('?') ? fs.readdirSync(dir).filter((n) => re.test(n)).sort() : [base];
                } catch {
                    // an optional include that is not there
                }
                for (const n of names) read(path.join(dir, n), defines, serverRoot, depth + 1);
            }
        }
    };
    for (const c of configs) read(c, new Map(), path.dirname(path.dirname(c)), 0);
    return sites;
}

/** The site serving the folder or a folder inside it, the closest to the folder first, plain http before https. */
export function siteOf(folder: string, sites: WebSite[]): string | null {
    const f = norm(folder);
    const mine = sites.filter((s) => { const r = norm(s.root); return r === f || r.startsWith(f + '/'); });
    mine.sort((a, b) => norm(a.root).length - norm(b.root).length || Number(a.url.startsWith('https')) - Number(b.url.startsWith('https')));
    return mine[0]?.url ?? null;
}

/** The folder of a built site: the first of BUILT with an index.html. */
export function builtSite(folder: string): string | null {
    for (const d of BUILT) {
        const dir = path.join(folder, d);
        try {
            if (fs.statSync(path.join(dir, 'index.html')).isFile()) return dir;
        } catch {
            // not there
        }
    }
    return null;
}

/** Listening TCP ports of this machine with their processes; empty where the tools are missing. */
export async function listeners(): Promise<Listener[]> {
    if (process.platform === 'win32') {
        const out = await run('netstat.exe', ['-ano', '-p', 'TCP']) + await run('netstat.exe', ['-ano', '-p', 'TCPv6']);
        const found = parseNetstat(out);
        const pids = [...new Set(found.map((l) => l.pid))].filter((p) => p > 4);
        if (!pids.length) return [];
        const cmds = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
            `Get-CimInstance Win32_Process -Filter "${pids.map((p) => `ProcessId=${p}`).join(' OR ')}" | ForEach-Object { "$($_.ProcessId)\`t$($_.CommandLine)" }`]);
        const cmd = new Map(cmds.split(/\r?\n/).map((line) => line.split('\t')).filter((x) => x.length >= 2).map(([p, ...c]) => [Number(p), c.join('\t')]));
        return found.filter((l) => cmd.has(l.pid)).map((l) => ({ ...l, cmd: cmd.get(l.pid)! }));
    }
    const pairs = process.platform === 'linux' ? parseSs(await run('ss', ['-ltnpH'])) : parseLsof(await run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn']));
    return pairs.map(({ port, pid }) => ({ port, pid, cmd: readCmd(pid), cwd: readCwd(pid) }));
}

/** Lines of `netstat -ano` in LISTENING state; port and pid, cmd still empty. */
export function parseNetstat(out: string): Listener[] {
    const list: Listener[] = [];
    for (const line of out.split(/\r?\n/)) {
        // the state word is translated (LISTENING, ABHÖREN …); a listening socket has no remote side
        const m = /^\s*TCP\s+(\S+):(\d+)\s+(?:0\.0\.0\.0|\[::\]):0\s+\S+\s+(\d+)\s*$/i.exec(line);
        if (m && /^(127\.0\.0\.1|0\.0\.0\.0|\[::1?\])$/.test(m[1])) list.push({ port: Number(m[2]), pid: Number(m[3]), cmd: '' });
    }
    return list;
}

/** Lines of `ss -ltnpH`: … 127.0.0.1:5173 … users:(("node",pid=123,fd=20)). */
export function parseSs(out: string): { port: number; pid: number }[] {
    const list: { port: number; pid: number }[] = [];
    for (const line of out.split('\n')) {
        const m = /\s(\S+):(\d+)\s+\S+\s+users:\(\("[^"]*",pid=(\d+)/.exec(line);
        if (m && /^(127\.0\.0\.1|0\.0\.0\.0|\*|\[::1?\]|::1?)$/.test(m[1].replace(/%.*$/, ''))) list.push({ port: Number(m[2]), pid: Number(m[3]) });
    }
    return list;
}

/** Output of `lsof -Fpn`: a "p<pid>" line, then "n<addr>:<port>" lines. */
export function parseLsof(out: string): { port: number; pid: number }[] {
    const list: { port: number; pid: number }[] = [];
    let pid = 0;
    for (const line of out.split('\n')) {
        if (line.startsWith('p')) pid = Number(line.slice(1));
        const m = /^n(\S+):(\d+)$/.exec(line);
        if (m && pid && /^(127\.0\.0\.1|\*|\[::1?\]|localhost)$/.test(m[1])) list.push({ port: Number(m[2]), pid });
    }
    return list;
}

function readCmd(pid: number): string {
    try {
        return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ');
    } catch {
        return '';
    }
}

function readCwd(pid: number): string | undefined {
    try {
        return fs.readlinkSync(`/proc/${pid}/cwd`);
    } catch {
        return undefined;
    }
}

function run(cmd: string, args: string[]): Promise<string> {
    return new Promise((ok) => {
        execFile(cmd, args, { windowsHide: true, timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (_e, stdout) => ok(String(stdout ?? '')));
    });
}

// ------------------------------------------------------------------ The static server of a built site

const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
    '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.wasm': 'application/wasm', '.map': 'application/json', '.webmanifest': 'application/manifest+json',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.pdf': 'application/pdf',
};
const served = new Map<string, Promise<string>>();

/** The address of a folder on its static server; one server per folder for as long as the backend runs. */
export function serveFolder(dir: string): Promise<string> {
    const root = path.resolve(dir);
    let url = served.get(root);
    if (!url) {
        url = startStatic(root);
        url.catch(() => served.delete(root));
        served.set(root, url);
    }
    return url;
}

function startStatic(root: string): Promise<string> {
    const server = http.createServer((req, res) => {
        const host = req.headers.host ?? '';
        const port = (server.address() as { port: number }).port;
        if (host !== `localhost:${port}` && host !== `127.0.0.1:${port}`) {
            res.writeHead(403).end();
            return;
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405).end();
            return;
        }
        let rel: string;
        try {
            rel = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
        } catch {
            res.writeHead(400).end();
            return;
        }
        // nothing hidden (.env, .git) and nothing above the root
        if (rel.split('/').some((part) => part.startsWith('.') && part !== '.well-known') || rel.includes('\0')) {
            res.writeHead(404).end();
            return;
        }
        let file = path.join(root, rel);
        if (file !== root && !file.startsWith(root + path.sep)) {
            res.writeHead(404).end();
            return;
        }
        let st = stat(file);
        if (st?.isDirectory()) {
            file = path.join(file, 'index.html');
            st = stat(file);
        }
        // an app with its own routes (/settings) gets its index.html
        if (!st?.isFile() && !path.extname(rel)) {
            file = path.join(root, 'index.html');
            st = stat(file);
        }
        if (!st?.isFile()) {
            res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
            return;
        }
        res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-cache' });
        if (req.method === 'HEAD') res.end();
        else fs.createReadStream(file).pipe(res);
    });
    server.unref();
    return new Promise((ok, fail) => {
        server.once('error', fail);
        server.listen(0, '127.0.0.1', () => ok(`http://localhost:${(server.address() as { port: number }).port}/`));
    });
}

function stat(p: string): fs.Stats | null {
    try {
        return fs.statSync(p);
    } catch {
        return null;
    }
}

// ------------------------------------------------------------------ Into the browser

/**
 * Opens the address in the bot's browser if it shows nothing yet (only empty tabs or none); a page someone opened
 * stays. True when it navigated. The button "Website" of the view goes there itself (a "goto" in its tab).
 */
export async function showWebsite(cdp: Cdp, website: string | null | (() => Promise<string | null>)): Promise<boolean> {
    const { targetInfos } = await cdp.call<{ targetInfos: { targetId: string; type: string; url: string }[] }>('Target.getTargets');
    const pages = targetInfos.filter((x) => x.type === 'page');
    if (pages.some((p) => !BLANK.has(p.url))) return false;
    // looked for only now: most of the time a page is open already
    const url = typeof website === 'function' ? await website() : website;
    if (!url) return false;
    const page = pages[0];
    if (!page) {
        await cdp.call('Target.createTarget', { url });
        return true;
    }
    const { sessionId } = await cdp.call<{ sessionId: string }>('Target.attachToTarget', { targetId: page.targetId, flatten: true });
    try {
        await cdp.call('Page.navigate', { url }, sessionId);
    } finally {
        await cdp.call('Target.detachFromTarget', { sessionId }).catch(() => undefined);
    }
    return true;
}
