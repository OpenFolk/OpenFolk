// Relay: serves the web app and passes WebSocket frames between browsers (/ws/client, login with the password)
// and the backends of the user's machines (/ws/agent, Authorization: Bearer <agent token>, X-Machine: <name>).
// Wakes machines as set in WAKE_METHOD (wake service, Wake-on-LAN, a command or the wake agent on /ws/wake; see wakeup.ts).
//
// startRelay() runs it in any process: server.ts (the relay on its own, in the container) and a backend without
// RELAY_URL (the relay embedded on 127.0.0.1). Without tokens the relay starts unclaimed (owner.ts): it waits for
// the first backend that knows the setup code from its log. Further accounts (accounts.ts) share the relay; the
// owner's is 'main'.

import { randomBytes } from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { WebSocketServer, type WebSocket } from 'ws';
import { HOOK_BODY_MAX, MCP_BODY_MAX, REACHES, isAccountAvatar, type MailboxError, type MessageCode, type PairBox, type Reach, type RelayFrame, type RelayRequest, type ServerFrame } from '../../shared/protocol.ts';
import { Accounts, MAIN, isMachineList } from './accounts.ts';
import { Bridge, type ClientContext } from './bridge.ts';
import {
    clientAddress, ipAllowed, isBlocked, isGloballyBlocked, originAllowed, pendingDone, pendingLogin, recordFailure, recordSuccess, tokenMatches,
} from './auth.ts';
import { DELIVER_MAX, Federation, readRaw } from './federation.ts';
import { MAILBOX_PATH, Mailbox } from './mailbox.ts';
import { MailboxClient } from './mailbox-client.ts';
import { Devices, newTotpSecret, TotpStore, totpUri, totpVerify, totpVerifyOnce } from './devices.ts';
import { nextBacklog, type Backlog } from './heartbeat.ts';
import { MachinesSeen } from './machines-seen.ts';
import { migrateRelayData } from './migrate.ts';
import { MachineTokens, MIN_TOKEN_LENGTH, Owner, UNCLAIMED_PAGE, type Credentials } from './owner.ts';
import { acceptWakeAgent, handleWakeRequest, setWakeConfig, wake, wakeConfig, wakeConfigured, wakeSummary, wakeableMachines, type WakeConfig } from './wakeup.ts';
import { WakeScheduler } from './wake-schedule.ts';
import { HOOK_SENDER_WINDOWS, HOOK_WINDOWS, HookRegistry, hookCall, readBody } from './hooks.ts';
import { AssistantRegistry, asleepAnswer, MCP_SENDER_WINDOWS, MCP_WAIT_MS, MCP_WINDOWS, mcpCall, mcpPath } from './assistants.ts';
import { nativeChannels, sendNative } from '../../shared/push-native.ts';
import { RELAY_VERSION } from './version.ts';
import { DEVICE_WINDOWS, handlePushRequest, handleReportRequest, Limiter, REPORT_WINDOWS, SENDER_WINDOWS } from './push-service.ts';

export interface RelayOptions {
    /**
     * Chats across relays (federation.ts). `host`: the public host name (RELAY_PUBLIC_HOST), otherwise learned from a
     * device that signs in over https; `off`: FEDERATION=off; `insecure` (tests): http, and the relay's own address
     * on this machine counts as its public name.
     */
    federation?: { host?: string; off?: boolean; insecure?: boolean };
    /**
     * Addresses for relays without a public name. `on`: this relay is a mailbox (MAILBOX=on, mailbox.ts); `booked`: relays
     * under this domain get its larger limits (MAILBOX_BOOKED). `host`: the mailbox this relay's accounts get addresses
     * at (MAILBOX_HOST, mailbox-client.ts), 'off' for none.
     */
    mailbox?: { on?: boolean; booked?: string; host?: string };
    /** 0 picks a free port (tests). */
    port: number;
    /** Address to listen on; default all interfaces. The embedded relay listens on 127.0.0.1 only. */
    host?: string;
    /** Password of the web app and token of the backends; both or neither (then claim mode, owner.ts). */
    clientToken?: string;
    agentToken?: string;
    /** Code a backend needs to claim an unclaimed relay; generated and logged when missing. */
    setupCode?: string;
    /** Devices, machines seen, the wake schedule and the owner of a claimed relay. */
    dataDir: string;
    /** Folder with index.html; default the webapp/ next to relay/. */
    webappDir?: string;
    totpSecret?: string;
    /** Reverse proxies in front of the relay whose X-Forwarded-For counts (auth.ts, clientAddress). */
    trustProxy?: number | 'auto';
    /** Only these source addresses may use /ws/agent (IP or CIDR); empty = all. */
    agentAllowedFrom?: string[];
    /** Default: from the environment (WAKE_METHOD and the rest, wakeup.ts). */
    wake?: WakeConfig;
    heartbeatMs?: number;
    /**
     * App push for every backend (POST /push, push-service.ts), not only those connected here: on for the relay of
     * openfolk.app, which holds the store apps' APNs and FCM credentials (PUSH_SERVICE=on).
     */
    pushService?: boolean;
    /**
     * Accounts for the app stores' reviewers (DEMO_ACCOUNTS), all with `demoPassword` (DEMO_PASSWORD): created on start
     * and again after a reviewer deleted one, name and password fixed (accounts.ts).
     */
    demoAccounts?: string[];
    demoPassword?: string;
    log?: (text: string) => void;
}

export interface RelayHandle {
    port: number;
    /** Closes every connection with 1012 "Service Restart" and stops listening. */
    close(): Promise<void>;
}

const here = path.dirname(fileURLToPath(import.meta.url));
/** Repository root (the folder with webapp/): two levels up from src/, deeper when running the build in dist/. */
export const repoRoot = (() => {
    for (let d = here; ; d = path.dirname(d)) {
        if (fs.existsSync(path.join(d, 'webapp', 'index.html'))) return d;
        if (path.dirname(d) === d) return path.resolve(here, '..', '..');
    }
})();

const require = createRequire(import.meta.url);
// Folder of the package's main file (lib/ or dist/); the browser builds live there too
const packageDir = (name: string) => path.dirname(require.resolve(name));
const vendor: Record<string, string> = {
    '/vendor/marked.umd.js': path.join(packageDir('marked'), 'marked.umd.js'),
    '/vendor/purify.min.js': path.join(packageDir('dompurify'), 'purify.min.js'),
    '/vendor/qrcode.js': path.join(packageDir('qrcode-generator'), 'qrcode.js'),
    '/vendor/jsQR.js': path.join(packageDir('jsqr'), 'jsQR.js'),
};
const mime: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
};

/**
 * The web app compressed by the relay itself: nothing in front of the relay inside the backend, or of one hosted
 * plainly, does it. A proxy that compresses leaves an answer with Content-Encoding alone.
 */
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg', '.webmanifest', '.txt']);
/** Below this the headers outweigh the gain. */
const COMPRESS_MIN = 1024;
type Encoding = 'br' | 'gzip';
const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
/**
 * Each file compressed once per encoding, until it changes (`version`: size and modification time). Keyed by
 * encoding and path, so a changed file replaces its entry; only files that exist get one, the limit is for a web app
 * folder that is replaced under a running relay.
 */
const compressed = new Map<string, { version: string; body: Promise<Buffer> }>();
const COMPRESSED_MAX = 1000;

/** What the client takes, brotli first; null without Accept-Encoding or when it refuses both (`q=0`). */
function encodingFor(accept: string | string[] | undefined): Encoding | null {
    const taken = new Set<string>();
    for (const part of String(accept ?? '').toLowerCase().split(',')) {
        const [name, ...params] = part.split(';').map((x) => x.trim());
        const q = params.find((x) => x.startsWith('q='));
        if (name && !(q && Number(q.slice(2)) === 0)) taken.add(name);
    }
    return taken.has('br') ? 'br' : taken.has('gzip') ? 'gzip' : null;
}

function compressedFile(file: string, version: string, encoding: Encoding): Promise<Buffer> {
    const key = `${encoding}:${file}`;
    const known = compressed.get(key);
    if (known?.version === version) return known.body;
    const body = fs.promises.readFile(file).then((content) => encoding === 'br'
        ? brotli(content, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: content.length } })
        : gzip(content, { level: 6 }));
    compressed.delete(key);
    if (compressed.size >= COMPRESSED_MAX) compressed.delete(compressed.keys().next().value!);
    const entry = { version, body };
    compressed.set(key, entry);
    // a failure is not kept: the next request tries again
    body.catch(() => { if (compressed.get(key) === entry) compressed.delete(key); });
    return body;
}

/** What a browser may send before it has signed in: the auth frame (key, token, name, code). */
const PRE_AUTH_BYTES = 16 * 1024;
/** What a guest of the mailbox may send before it has a name: the greeting and a few tries with a picture. */
const GUEST_BYTES = 1024 * 1024;
/** How long a device showing a QR code waits for its approval, and how many may wait at once. */
const PAIR_WAIT_MS = 10 * 60_000;
const MAX_PAIR_WAITING = 200;

/** The policy of webapp/html-frame.html; the desktop app (desktop/main.js) and the extension's manifest repeat it. */
export const HTML_FRAME_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https:; style-src 'unsafe-inline' https:; "
        + "img-src data: blob: https:; media-src data: blob: https:; font-src data: https:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

/**
 * Security headers for everything the relay serves. The web app loads only its own files (including subfolders
 * such as js/ and i18n/); images and recordings come as data:/blob:, the WebSocket connects to the same origin. A PDF
 * attachment shows in a frame of its blob:, an HTML page a bot sent in html-frame.html (media.js). A bot's dashboard (dashboard.js) is a page of
 * another server, hence https: in frame-src; the app sandboxes that frame without top navigation, and scripts stay 'self'.
 */
function securityHeaders(req: http.IncomingMessage, res: http.ServerResponse): void {
    // the frame of a bot's HTML page: sandboxed without allow-same-origin by the app, so its looser policy reaches
    // nothing of the app; inline scripts and styles are what such pages are made of (webapp/html-frame.html)
    if ((req.url ?? '').split('?')[0].endsWith('/html-frame.html')) {
        res.setHeader('Content-Security-Policy', HTML_FRAME_CSP);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        return;
    }
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; "
        + "media-src 'self' blob:; frame-src 'self' blob: https:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; font-src 'self'; "
        + "form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(self), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
}

/** Readable device name from the user agent, if the browser does not send one. */
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page of a contact link, in both languages as the unclaimed page is: who it is and what to do with the address. */
function contactPage(name: string, address: string): string {
    const n = escapeHtml(name);
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${n} · OpenFolk</title></head><body>
<h1>${n}</h1>
<p><strong>${escapeHtml(address)}</strong></p>
<p>To write to this person, open your OpenFolk, tap "+" → "Person" and paste this page's link or the address above.</p>
<p lang="de">Um dieser Person zu schreiben: In deinem OpenFolk „+“ → „Person“ wählen und den Link dieser Seite oder die Adresse oben einfügen.</p>
</body></html>`;
}

function deviceName(ua: string): string {
    const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    const system = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    return system ? `${browser} on ${system}` : browser;
}

/** Body of a small JSON request (the claim); null when it is too large or not JSON. */
function readJson(req: http.IncomingMessage, limit: number): Promise<Record<string, unknown> | null> {
    return new Promise((resolve) => {
        let size = 0;
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => {
            size += c.length;
            if (size > limit) {
                resolve(null);
                req.destroy();
            } else chunks.push(c);
        });
        req.on('end', () => {
            try {
                const v: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                resolve(v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
            } catch {
                resolve(null);
            }
        });
        req.on('error', () => resolve(null));
    });
}

export async function startRelay(o: RelayOptions): Promise<RelayHandle> {
    const log = o.log ?? ((text: string) => console.log(`${new Date().toISOString()} ${text}`));
    const trustProxy = o.trustProxy ?? 'auto';
    const agentAllowedFrom = o.agentAllowedFrom ?? [];
    const webappDir = o.webappDir ?? path.join(repoRoot, 'webapp');
    const dataDir = o.dataDir;
    if (o.wake) setWakeConfig(o.wake);

    migrateRelayData(dataDir, log);
    const owner = new Owner(dataDir, o.clientToken, o.agentToken, o.setupCode);
    const devices = new Devices(dataDir);
    const accounts = new Accounts(dataDir);
    let federation: Federation;
    let mailbox: Mailbox | null = null;
    let mailboxClient: MailboxClient | null = null;
    /** Who is behind a name of this relay: of a mailbox's guests, then its own accounts. */
    const addressee = (handle: string) => mailbox?.user(handle.toLowerCase()) ?? accounts.federationUser(handle);
    const demoAccounts = o.demoAccounts ?? [];
    if (demoAccounts.length && (o.demoPassword ?? '').length < MIN_TOKEN_LENGTH) throw new Error(`DEMO_ACCOUNTS needs DEMO_PASSWORD with at least ${MIN_TOKEN_LENGTH} characters.`);
    for (const id of accounts.ensureDemo(demoAccounts, o.demoPassword ?? '')) log(`Demo account ${id} created`);
    const totp = new TotpStore(dataDir, o.totpSecret ?? '', log);
    const machineTokens = new MachineTokens(dataDir);
    const machinesSeen = new MachinesSeen(dataDir);
    /** Secrets being set up, per device, until confirmed with a code from the app (10 minutes). */
    const totpPending = new Map<string, { secret: string; until: number }>();
    const timers: NodeJS.Timeout[] = [];

    const clientIp = (req: http.IncomingMessage) => clientAddress(req.socket.remoteAddress ?? '', req.headers['x-forwarded-for'], trustProxy);
    /** The current tokens; null while the relay is unclaimed. */
    const creds = (): Credentials | null => owner.credentials;
    /** A backend's token: the shared AGENT_TOKEN, or a machine's own (with `machine`: only that machine's). */
    const agentOk = (c: Credentials, raw: string, machine?: string) => tokenMatches(c.agentHash, raw) || machineTokens.matches(raw, machine);

    const pushLimits = { devices: new Limiter(DEVICE_WINDOWS), senders: new Limiter(SENDER_WINDOWS) };
    const reportLimit = new Limiter(REPORT_WINDOWS);
    const hooks = new HookRegistry(dataDir, log);
    const assistants = new AssistantRegistry(dataDir, log);
    const mcpLimits = { connectors: new Limiter(MCP_WINDOWS), senders: new Limiter(MCP_SENDER_WINDOWS) };
    const hookLimits = { hooks: new Limiter(HOOK_WINDOWS), senders: new Limiter(HOOK_SENDER_WINDOWS) };
    const server = http.createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://x');
        securityHeaders(req, res);
        // App push for a backend on any relay (push-service.ts); without PUSH_SERVICE the address does not exist
        if (req.method === 'POST' && url.pathname === '/push' && o.pushService) {
            const ip = clientIp(req);
            void readJson(req, 64 * 1024).then(async (body) => {
                const a = await handlePushRequest(body, ip, bridge.pushChannels, pushLimits, (subs, message) => bridge.onPush(subs, message));
                if (a.status === 429 || a.body.throttled) log(`Push service: ${a.status === 429 ? 'sender' : `${a.body.throttled} device(s)`} over the limit (${ip})`);
                res.writeHead(a.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(a.body));
            }).catch((e: Error) => {
                log(`Push service failed: ${e.message}`);
                if (!res.headersSent) res.writeHead(500).end();
            });
            return;
        }
        // A report for the publisher of the store apps (push-service.ts), from a backend without another admin
        if (req.method === 'POST' && url.pathname === '/report' && o.pushService) {
            const ip = clientIp(req);
            void readJson(req, 32 * 1024).then((body) => {
                const a = handleReportRequest(body, ip, dataDir, reportLimit);
                log(a.status === 200 ? 'Report received' : `Report refused: ${a.body.error} (${ip})`);
                res.writeHead(a.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(a.body));
            }).catch((e: Error) => {
                log(`Report failed: ${e.message}`);
                if (!res.headersSent) res.writeHead(500).end();
            });
            return;
        }
        // A backend claims an unclaimed relay with the code from the relay's log (owner.ts)
        if (req.method === 'POST' && url.pathname === '/claim') {
            const ip = clientIp(req);
            if (creds()) {
                res.writeHead(409, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'already_claimed' }));
                return;
            }
            if (isBlocked(ip) || isGloballyBlocked()) {
                res.writeHead(429).end();
                return;
            }
            void readJson(req, 4096).then((body) => {
                const result = body ? owner.claim(String(body.code ?? ''), String(body.clientToken ?? ''), String(body.agentToken ?? '')) : 'invalid';
                if (result === 'ok') {
                    recordSuccess(ip);
                    log(`Relay claimed by a backend from ${ip}`);
                    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ok: true }));
                    return;
                }
                if (result === 'wrong_code') recordFailure(ip);
                log(`Claim from ${ip} refused (${result})`);
                res.writeHead(result === 'wrong_code' ? 403 : 400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: result }));
            });
            return;
        }
        // A backend mints an invitation for one more machine (the app's "Add machine"; it adds the end-to-end key)
        if (req.method === 'POST' && url.pathname === '/machine-invite') {
            const ip = clientIp(req);
            const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
            const c = creds();
            if (!c || !ipAllowed(ip, agentAllowedFrom) || isBlocked(ip) || !agentOk(c, auth)) {
                recordFailure(ip);
                res.writeHead(401).end();
                return;
            }
            // A machine bound to an account belongs to someone else: it brings no further machines in
            if (machineTokens.accountOf(auth)) {
                res.writeHead(403).end();
                return;
            }
            const invite = machineTokens.invite();
            log(`Invitation for a new machine minted for ${ip}, valid until ${invite.expiresAt}`);
            res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(invite));
            return;
        }
        // A new machine redeems its invitation (npm run join) and gets an agent token of its own
        if (req.method === 'POST' && url.pathname === '/join') {
            const ip = clientIp(req);
            if (!creds() || !ipAllowed(ip, agentAllowedFrom) || isBlocked(ip) || isGloballyBlocked()) {
                res.writeHead(creds() ? 429 : 503).end();
                return;
            }
            void readJson(req, 2048).then((body) => {
                const machine = String(body?.machine ?? '').toLowerCase();
                const r = body ? machineTokens.join(String(body.token ?? ''), machine) : 'invalid';
                if (r === 'invalid') {
                    recordFailure(ip);
                    log(`Join from ${ip} refused`);
                    res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'invalid_invitation' }));
                    return;
                }
                recordSuccess(ip);
                log(`Machine ${machine} joined from ${ip}`);
                res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ agentToken: r.token }));
            });
            return;
        }
        // An admin's backend mints (or with `revoke` voids) the setup link of an account; the first one takes the account
        // off the relay's own machines unless an admin chose some for it (Accounts.markSetUp)
        if (req.method === 'POST' && url.pathname === '/setup-invite') {
            const ip = clientIp(req);
            const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
            const c = creds();
            if (!c || !ipAllowed(ip, agentAllowedFrom) || isBlocked(ip) || !agentOk(c, auth) || machineTokens.accountOf(auth)) {
                recordFailure(ip);
                res.writeHead(401).end();
                return;
            }
            void readJson(req, 1024).then((body) => {
                const account = accounts.get(String(body?.account ?? ''));
                const by = String(body?.by ?? '');
                if (!account || account.id === MAIN || account.admin || account.id === by || !accounts.isAdmin(by)
                    || (account.setupBy && account.setupBy !== by)) {
                    res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'not_allowed' }));
                    return;
                }
                if (body?.revoke === true) {
                    machineTokens.revokeSetup(account.id);
                    log(`Setup link of account ${account.id} revoked (by account ${by})`);
                    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ok: true }));
                    return;
                }
                const before = bridge.servedBy(account.id);
                accounts.markSetUp(account.id, by);
                bridge.accountMachinesChanged(account.id, before);
                const invite = machineTokens.setupInvite(account.id);
                log(`Setup link for account ${account.id} minted (by account ${by}), valid until ${invite.expiresAt}`);
                res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(invite));
            });
            return;
        }
        // A machine redeems a setup link (desktop app, npm run join): an agent token bound to the link's account
        if (req.method === 'POST' && url.pathname === '/setup') {
            const ip = clientIp(req);
            if (!creds() || !ipAllowed(ip, agentAllowedFrom) || isBlocked(ip) || isGloballyBlocked()) {
                res.writeHead(creds() ? 429 : 503).end();
                return;
            }
            void readJson(req, 2048).then((body) => {
                const wanted = String(body?.machine ?? '').toLowerCase();
                const taken = (name: string) => bridge.online().includes(name) || name in machinesSeen.gone([]);
                const r = body ? machineTokens.joinSetup(String(body.token ?? ''), wanted, taken) : 'invalid';
                if (r === 'invalid') {
                    recordFailure(ip);
                    log(`Setup from ${ip} refused`);
                    res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'invalid_invitation' }));
                    return;
                }
                recordSuccess(ip);
                const account = accounts.get(r.account);
                log(`Machine ${r.machine} joined from ${ip}, bound to account ${r.account}`);
                res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
                    .end(JSON.stringify({ agentToken: r.token, machine: r.machine, account: { id: r.account, name: account?.name ?? r.account } }));
            });
            return;
        }
        // A backend mints a one-time pairing token for a new device (it builds the link and adds the end-to-end key)
        if (req.method === 'POST' && url.pathname === '/pair') {
            const ip = clientIp(req);
            const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
            const c = creds();
            if (!c || !ipAllowed(ip, agentAllowedFrom) || isBlocked(ip) || !agentOk(c, auth)) {
                recordFailure(ip);
                res.writeHead(401).end();
                return;
            }
            // The body names the account the device will belong to; none (backends before accounts) = 'main'
            void readJson(req, 1024).then((body) => {
                // A machine bound to an account signs in devices of that account only, whatever it asks for (the desktop
                // app asks without one); an account that runs on its own computers only gets no links from the relay's machines
                const bound = machineTokens.accountOf(auth);
                const account = bound ?? (typeof body?.account === 'string' ? body.account : MAIN);
                if (!bound && accounts.ownMachinesOnly(account)) {
                    res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'not_allowed' }));
                    return;
                }
                if (!accounts.get(account)) {
                    res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'unknown_account' }));
                    return;
                }
                const pairing = devices.createPairing(Date.now(), account);
                log(`Pairing link minted for ${ip}${account === MAIN ? '' : ` (account ${account})`}, valid until ${pairing.expiresAt}`);
                res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
                res.end(JSON.stringify(pairing));
            });
            return;
        }
        // A routine's webhook (hooks.ts): 202 = started or the machine is being woken, 503 = its machine is off
        const hookPath = /^\/hook\/([^/]+)\/?$/.exec(url.pathname);
        if (hookPath && creds()) {
            void handleHook(req, res, hookPath[1], url.search).catch((e: Error) => {
                log(`Webhook failed: ${e.message}`);
                if (!res.headersSent) res.writeHead(500).end();
            });
            return;
        }
        // The connector of an account for voice assistants (assistants.ts): the backend answers, the relay passes it on
        const mcp = mcpPath(url.pathname);
        if (mcp && creds()) {
            void handleMcp(req, res, mcp, url.search).catch((e: Error) => {
                log(`Voice assistant: call failed: ${e.message}`);
                if (!res.headersSent) res.writeHead(500).end();
            });
            return;
        }
        // Chats across relays: other relays deliver and ask here (federation.ts); unknown while the bridge is off
        if (url.pathname.startsWith('/federation/') || url.pathname.startsWith('/.well-known/openfolk/')) {
            const ip = clientIp(req);
            void (async () => {
                const a = await federation.http(req.method ?? 'GET', url.pathname, req.headers, () => readRaw(req, DELIVER_MAX), ip);
                if (!a) {
                    res.writeHead(404).end('not found');
                    return;
                }
                res.writeHead(a.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(a.body));
            })().catch((e: Error) => {
                log(`Chats across relays: request failed: ${e.message}`);
                if (!res.headersSent) res.writeHead(500).end();
            });
            return;
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405).end();
            return;
        }
        if (url.pathname === '/health') {
            // The mobile apps ask from their own origin before signing in
            res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
            // Deliberately without machine names: the page is public. `totp`: the login form shows the code field
            res.end(JSON.stringify({ ok: true, ...(creds() ? {} : { unclaimed: true }), ...(totp.secret ? { totp: true } : {}) }));
            return;
        }
        // The page behind a contact link (https://<host>/u/<handle>#k=<fingerprint>): the address to paste into
        // "+" → "Person" of one's own OpenFolk. The fingerprint stays in the fragment, the relay never sees it.
        const contact = /^\/u\/([a-z0-9._-]{1,32})\/?$/.exec(url.pathname);
        if (contact) {
            const domain = federation.addressDomain;
            const readable = federation.mayRead(clientIp(req));
            const user = readable && domain ? addressee(contact[1]) : null;
            if (!user) {
                res.writeHead(readable ? 404 : 429).end(readable ? 'not found' : 'too many requests');
                return;
            }
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
            res.end(req.method === 'HEAD' ? undefined : contactPage(user.name, `${user.handle}@${domain}`));
            return;
        }
        // Unclaimed: the start page explains where the code is instead of offering a login nobody can pass
        if (!creds() && (url.pathname === '/' || url.pathname === '/index.html')) {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
            res.end(req.method === 'HEAD' ? undefined : UNCLAIMED_PAGE);
            return;
        }
        let file = vendor[url.pathname];
        if (!file) {
            const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
            file = path.join(webappDir, path.normalize(rel));
            if (!file.startsWith(webappDir + path.sep)) {
                res.writeHead(403).end();
                return;
            }
        }
        fs.stat(file, (err, st) => {
            if (err || !st.isFile()) {
                res.writeHead(404).end('not found');
                return;
            }
            // no-cache means "ask first": with the ETag the answer is a 304 without the file as long as nothing changed
            const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
            const ext = path.extname(file!);
            const compressible = COMPRESSIBLE.has(ext) && st.size >= COMPRESS_MIN;
            const headers = {
                'content-type': mime[ext] ?? 'application/octet-stream',
                'cache-control': url.pathname.startsWith('/vendor/') ? 'public, max-age=86400' : 'no-cache',
                etag,
                // also on the 304 and the plain answer: a cache in between must not hand brotli to a client without it
                ...(compressible ? { vary: 'Accept-Encoding' } : {}),
            };
            if (req.headers['if-none-match'] === etag) {
                res.writeHead(304, headers).end();
                return;
            }
            const send = (body: Buffer, encoding?: Encoding) => {
                res.writeHead(200, { ...headers, ...(encoding ? { 'content-encoding': encoding } : {}), 'content-length': body.length });
                res.end(req.method === 'HEAD' ? undefined : body);
            };
            const plain = () => fs.readFile(file!, (readErr, content) => {
                if (readErr) {
                    res.writeHead(404).end('not found');
                    return;
                }
                send(content);
            });
            const encoding = compressible ? encodingFor(req.headers['accept-encoding']) : null;
            if (!encoding) {
                plain();
                return;
            }
            // The ETag is weak and the same for every encoding: the content is the same
            compressedFile(file!, etag, encoding).then((body) => send(body, encoding), plain);
        });
    });

    const bridge: Bridge = new Bridge((request, reply, context) => {
        if (request.type === 'devices') {
            reply({ type: 'devices', list: devices.all(context.account), current: context.device });
            return;
        }
        if (request.type === 'device_logout') {
            if (devices.remove(request.id, context.account)) {
                log(`Device ${request.id} logged out (by device ${context.device})`);
                // reply first, then disconnect – logging out one's own device is allowed
                reply({ type: 'devices', list: devices.all(context.account), current: context.device });
                bridge.disconnectDevice(request.id);
            } else {
                reply({ type: 'devices', list: devices.all(context.account), current: context.device });
            }
            return;
        }
        if (request.type === 'accounts' || request.type === 'account_create' || request.type === 'account_update' || request.type === 'account_delete'
            || request.type === 'account_invite') {
            accountRequest(request, reply, context);
            return;
        }
        if (request.type === 'pair_request' || request.type === 'pair_approve') {
            pairRequest(request, reply, context);
            return;
        }
        if (request.type === 'totp_status' || request.type === 'totp_begin' || request.type === 'totp_confirm' || request.type === 'totp_off') {
            totpRequest(request, reply, context);
            return;
        }
        if (request.type === 'machine_tokens' || request.type === 'machine_token_remove') {
            // Machines serve every account; only the owner sees and removes them
            if (context.account !== MAIN) {
                reply({ type: 'error', code: 'not_allowed', request: request.type, message: 'This account may not do that.' });
                return;
            }
            if (request.type === 'machine_token_remove' && machineTokens.remove(String(request.machine ?? ''))) {
                log(`Machine ${request.machine} logged out (by device ${context.device})`);
                bridge.disconnectAgent(String(request.machine));
            }
            reply({ type: 'machine_tokens', list: machineTokens.all() });
            return;
        }
        if (request.type === 'machine_own') {
            // The computer a signed-in device sits at: 'main' gets one of the relay's own machines, every other account
            // a machine bound to it, which serves that account only and brings nobody else in
            const invite = context.account === MAIN ? machineTokens.invite() : machineTokens.ownInvite(context.account);
            log(`Invitation for the own computer of account ${context.account} (by device ${context.device}), valid until ${invite.expiresAt}`);
            reply({ type: 'machine_own', kind: context.account === MAIN ? 'join' : 'setup', ...invite });
            return;
        }
        if (request.type === 'federation' || request.type === 'federation_set' || request.type === 'mailbox_set') {
            const admin = accounts.isAdmin(context.account);
            const answer = (error?: 'invalid' | 'domain_unverified', mailboxError?: MailboxError) => {
                const s = federation.status();
                reply({
                    type: 'federation', enabled: s.enabled, host: s.host, domain: s.domain, ...(admin ? { blocked: s.blocked } : {}), ...(error ? { error } : {}),
                    ...(mailboxClient ? { mailbox: { available: mailboxFor(context.account), ...mailboxClient.stateOf(context.account), ...(mailboxError ? { error: mailboxError } : {}) } } : {}),
                });
            };
            if (request.type === 'mailbox_set') {
                const { name, recovery, on } = request;
                if (!mailboxClient || !mailboxFor(context.account)) answer(undefined, 'unavailable');
                else if (typeof on === 'boolean') {
                    mailboxClient.set(context.account, on);
                    answer();
                } else if (typeof name !== 'string' || name.length > 64 || (recovery !== undefined && (typeof recovery !== 'string' || recovery.length > 64))) answer(undefined, 'invalid');
                else {
                    void mailboxClient.claim(context.account, name.trim().toLowerCase(), recovery).then((r) => {
                        if (r === 'ok') log(`Account ${context.account}: user name at the mailbox ${mailboxClient!.stateOf(context.account).host}`);
                        answer(undefined, r === 'ok' ? undefined : r);
                    });
                }
                return;
            }
            if (request.type === 'federation') {
                answer();
                return;
            }
            if (!admin) {
                reply({ type: 'error', code: 'not_allowed', request: request.type, message: 'This account may not do that.' });
                return;
            }
            const blocked = request.blocked;
            if ((request.enabled !== undefined && typeof request.enabled !== 'boolean') || (request.domain !== undefined && request.domain !== null && typeof request.domain !== 'string')
                || (blocked !== undefined && (!Array.isArray(blocked) || !blocked.every((b) => typeof b === 'string' && b.length <= 260)))) {
                answer('invalid');
                return;
            }
            void federation.set({ enabled: request.enabled, domain: request.domain, blocked }).then((r) => {
                log(`Chats across relays: settings changed (by account ${context.account})${r === 'ok' ? '' : `, refused: ${r}`}`);
                federation.forget();
                mailboxClient?.refresh();
                bridge.federationChanged();
                answer(r === 'ok' ? undefined : r);
            });
            return;
        }
        // The status list and waking: an account sees and wakes only the machines that serve it, not the owner's others
        const visible = (host: string) => bridge.machineVisible(host, context.account);
        if (request.type === 'wake' && !visible(String(request.host ?? ''))) {
            reply({ type: 'wake_result', host: request.host, ok: false, code: 'unknown_machine', message: 'Unknown machine.' });
            return;
        }
        void handleWakeRequest(request, (f) => reply(f.type === 'machine_status'
            ? { ...f, hosts: Object.fromEntries(Object.entries(f.hosts).filter(([host]) => visible(host))) }
            : f), (host) => bridge.markWoken(host));
    }, machinesSeen);
    bridge.accountList = () => ({ ids: accounts.ids(), deleted: accounts.deletedIds(), people: accounts.people() });
    bridge.setupBy = (id) => accounts.setupBy(id);
    bridge.runsOn = (id, machine) => accounts.runsOn(id, machine);
    bridge.mayRoute = (from, to) => accounts.mayRoute(from, to);
    bridge.boundMachines = () => machineTokens.bound();
    const fedOptions = o.federation ?? {};
    const newFederation = (host?: string) => new Federation({
        dataDir, host, off: fedOptions.off, insecure: fedOptions.insecure, log,
        user: addressee, mailbox: o.mailbox?.on,
        toAccount: (account, from, id, envelope) => (mailbox && Mailbox.isGuest(account) ? mailbox.toGuest(account, from, id, envelope) : bridge.remoteInbound(account, from, id, envelope)),
        awake: (relay, ids) => {
            mailbox?.remoteAwake(relay, ids.filter(Mailbox.isGuest));
            bridge.toFederated({ type: 'remote_awake', host: relay }, ids.filter((id) => !Mailbox.isGuest(id)));
        },
    });
    federation = newFederation(fedOptions.host);
    if (o.mailbox?.on) {
        mailbox = new Mailbox({
            dataDir, log, booked: o.mailbox.booked, host: () => federation.host, domain: () => federation.addressDomain,
            keyOf: (host) => federation.keyOf(host), ownAccount: (name) => !!accounts.byHandle(name),
            deliver: (name, to, id, envelope) => federation.deliver(name, to, id, envelope),
            lookup: (address) => federation.lookup(address),
            awake: (account) => void federation.accountAwake(account),
        });
    } else if (o.mailbox?.host && o.mailbox.host !== 'off') {
        mailboxClient = new MailboxClient({
            dataDir, log, host: o.mailbox.host, insecure: fedOptions.insecure,
            enabled: () => federation.enabled, publicKey: () => federation.publicKey, sign: (data) => federation.sign(data),
            booked: () => (bookedRelay() ? federation.host : null),
            person: (account) => {
                const u = accounts.federationUser(accounts.handleOf(account) ?? '');
                return u?.identity && u.account === account ? { name: u.name, ...(u.avatar ? { avatar: u.avatar } : {}), identity: u.identity } : null;
            },
            toAccount: (account, from, id, envelope) => (federation.blocked(from.split('@')[1] ?? '') ? 'refused' : bridge.remoteInbound(account, from, id, envelope)),
            online: (account) => bridge.servedBy(account).size > 0,
            awake: (host, ids) => bridge.toFederated({ type: 'remote_awake', host }, ids),
            changed: () => bridge.federationChanged(),
        });
    }
    /** A relay from the subscription: reachable by itself, but its name is a random one, so it gets the short address too. */
    const bookedRelay = () => !!federation.host && !!o.mailbox?.booked && federation.host.endsWith(`.${o.mailbox.booked}`);
    /** Whether the account may take a name at the mailbox: with a public name of its own the relay needs none. */
    const mailboxFor = (account: string) => !!mailboxClient && federation.enabled && accounts.mayHaveAddress(account) && (!federation.host || bookedRelay());
    bridge.federationFrame = (serves) => {
        const addresses = Object.fromEntries(Object.entries(mailboxClient?.addresses() ?? {}).filter(([id]) => serves(id)));
        const filesMax = mailboxClient?.limit;
        return { type: 'federation', domain: federation.addressDomain, ...(Object.keys(addresses).length ? { addresses, ...(filesMax ? { filesMax } : {}) } : {}), ...(mailboxClient && federation.enabled ? { mailbox: true } : {}) };
    };
    bridge.identityChanged = (account, identity) => {
        if (!accounts.setIdentity(account, identity)) return;
        log(`Account ${account}: keys for chats across relays received`);
        mailboxClient?.tell(account);
        mailboxClient?.refresh();
    };
    bridge.remoteDeliver = (account, to, id, envelope) => {
        if (mailboxClient && envelope.from === mailboxClient.addressOf(account)) {
            return federation.blocked(to.split('@')[1] ?? '') ? Promise.resolve('refused') : mailboxClient.deliver(account, to, id, envelope);
        }
        const handle = accounts.handleOf(account);
        return handle && accounts.federationUser(handle)?.account === account ? federation.deliver(handle, to, id, envelope) : Promise.resolve('refused');
    };
    bridge.remoteLookup = (address) => (federation.host || !mailboxClient ? federation.lookup(address) : mailboxClient.lookup(address));
    bridge.agentReady = (machine) => {
        for (const id of accounts.ids()) {
            if (!bridge.servedBy(id).has(machine)) continue;
            void federation.accountAwake(id);
            mailboxClient?.accountAwake(id);
        }
    };

    const isReach = (x: unknown): x is Reach => (REACHES as readonly unknown[]).includes(x);

    /** The machines the relay knows, awake or seen before, each with the account it is bound to (for an admin's choice). */
    const knownMachines = () => {
        const bound = machineTokens.bound();
        const names = new Set([...bridge.online(), ...Object.keys(machinesSeen.gone([])), ...bound.keys()]);
        return [...names].sort().map((name) => (bound.has(name) ? { name, account: bound.get(name)! } : { name }));
    };

    type AccountRequest = Extract<RelayRequest, { type: 'accounts' | 'account_create' | 'account_update' | 'account_delete' | 'account_invite' }>;

    /**
     * Accounts: everyone sees and renames their own and sets their own password; admins manage the others. 'main' is
     * the owner's: only it changes itself, and nobody gets an invitation into it (its devices pair from its own).
     */
    function accountRequest(request: AccountRequest, reply: (f: ServerFrame) => void, context: ClientContext): void {
        const own = context.account;
        const admin = accounts.isAdmin(own);
        const list = () => reply(admin
            ? { type: 'accounts', list: accounts.all(), current: own, machines: knownMachines() }
            : { type: 'accounts', list: accounts.all().filter((a) => a.id === own), current: own });
        const refuse = (code: MessageCode = 'not_allowed') => reply({
            type: 'error', code, request: request.type,
            message: code === 'account_name_taken' ? 'An account with this name exists already.' : code === 'account_handle_taken' ? 'This user name is taken on this relay.' : 'This account may not do that.',
        });
        switch (request.type) {
            case 'accounts':
                list();
                return;
            case 'account_create': {
                if (!admin || typeof request.name !== 'string') return refuse();
                if (request.reach !== undefined && !isReach(request.reach)) return refuse();
                if (request.machines !== undefined && (request.machines === null || !isMachineList(request.machines))) return refuse();
                const created = accounts.create(request.name, request.admin === true, request.reach ?? 'all', request.machines);
                if (created === 'name_taken') return refuse('account_name_taken');
                if (created === 'invalid') return refuse();
                log(`Account ${created.id} created (by account ${own})`);
                bridge.accountAdded(created.id);
                bridge.peopleChanged(accounts.people());
                reply({ type: 'account_created', account: created, pair: devices.createInvitation(created.id) });
                return;
            }
            case 'account_update': {
                const id = String(request.id ?? '');
                const self = id === own;
                if (!accounts.get(id) || (!self && !admin) || (id === MAIN && !self)) return refuse();
                // A password only for oneself; admin rights only from another admin
                if (request.password !== undefined && (!self || typeof request.password !== 'string')) return refuse();
                if (request.admin !== undefined && (self || typeof request.admin !== 'boolean')) return refuse();
                if (request.reach !== undefined && (self || !isReach(request.reach))) return refuse();
                if (request.manageBots !== undefined && (self || typeof request.manageBots !== 'boolean')) return refuse();
                if (request.name !== undefined && typeof request.name !== 'string') return refuse();
                // The user name like the name: one's own, or another account's for an admin
                if (request.handle !== undefined && typeof request.handle !== 'string') return refuse();
                const contacts = request.contacts;
                if (contacts !== undefined && (self || !Array.isArray(contacts) || contacts.length > 100 || !contacts.every((c) => typeof c === 'string'))) return refuse();
                if (request.machines !== undefined && (self || id === MAIN || !isMachineList(request.machines))) return refuse();
                // The picture like the name: one's own, or another account's for an admin ('main' only its own, above)
                if (request.avatar !== undefined && request.avatar !== null && !isAccountAvatar(request.avatar)) return refuse();
                // An account set up runs on someone else's machine: it is no admin
                if (request.admin === true && accounts.setupBy(id)) return refuse();
                const before = bridge.servedBy(id);
                const r = accounts.update(id, { name: request.name, handle: request.handle, password: request.password, admin: request.admin, reach: request.reach, contacts, machines: request.machines, avatar: request.avatar, manageBots: request.manageBots });
                if (r !== 'ok') return refuse(r === 'name_taken' ? 'account_name_taken' : r === 'handle_taken' ? 'account_handle_taken' : 'not_allowed');
                log(`Account ${id} changed (by account ${own})${request.machines === undefined ? '' : `, runs on ${request.machines ? request.machines.join(', ') || 'no machine of the relay' : 'every machine'}`}`);
                if (request.machines !== undefined) bridge.accountMachinesChanged(id, before);
                if (request.name !== undefined || request.handle !== undefined || request.admin !== undefined || request.reach !== undefined || contacts !== undefined || request.avatar !== undefined || request.manageBots !== undefined) bridge.peopleChanged(accounts.people());
                // a new name or picture for those who know the account by its address; a customer has none any more
                mailboxClient?.tell(id);
                if (request.reach !== undefined || request.admin !== undefined) {
                    mailboxClient?.refresh();
                    if (mailboxClient) bridge.federationChanged();
                }
                list();
                return;
            }
            case 'account_delete': {
                const id = String(request.id ?? '');
                // Admins delete others; everyone but 'main' deletes their own (the stores want it in the app)
                if ((admin ? id === own && id === MAIN : id !== own) || !accounts.remove(id)) return refuse();
                devices.removeAccount(id);
                // Its machines hear of it first, so they remove its data, then lose their token
                const machines = machineTokens.removeAccount(id);
                log(`Account ${id} deleted (${id === own ? 'by itself' : `by account ${own}`})${machines.length ? `, machines logged out: ${machines.join(', ')}` : ''}`);
                list();
                bridge.accountDeleted(id);
                hooks.drop(id);
                mailboxClient?.forget(id);
                assistants.set(id, null);
                for (const m of machines) bridge.disconnectAgent(m);
                // A reviewer tried "Delete my account": the next review needs the account again, under a new id
                for (const again of accounts.ensureDemo(demoAccounts, o.demoPassword ?? '')) {
                    log(`Demo account created again as ${again}`);
                    bridge.accountAdded(again);
                }
                bridge.peopleChanged(accounts.people());
                return;
            }
            case 'account_invite': {
                const account = accounts.get(String(request.id ?? ''));
                if (!admin || !account || account.id === MAIN || account.id === own) return refuse();
                log(`Invitation to account ${account.id} (by account ${own})`);
                reply({ type: 'account_invite', account, pair: devices.createInvitation(account.id) });
                return;
            }
        }
    }

    /**
     * The second factor of 'main', set up and switched off in the app. Both take a code from the authenticator app:
     * setting up proves the app has the secret, switching off that whoever does it holds the second factor too.
     */
    function totpRequest(
        request: Extract<RelayRequest, { type: 'totp_status' | 'totp_begin' | 'totp_confirm' | 'totp_off' }>, reply: (f: ServerFrame) => void, context: ClientContext,
    ): void {
        const status = () => reply({ type: 'totp', active: Boolean(totp.secret), available: context.account === MAIN });
        if (context.account !== MAIN || request.type === 'totp_status') return status();
        const wrong = () => reply({ type: 'error', code: 'totp_wrong_code', request: request.type, message: 'Wrong code.' });
        if (request.type === 'totp_begin') {
            if (totp.secret) return status();
            const secret = newTotpSecret();
            totpPending.set(context.device, { secret, until: Date.now() + 10 * 60_000 });
            const label = typeof request.label === 'string' && request.label.trim() ? request.label.trim().slice(0, 100) : 'OpenFolk';
            reply({ type: 'totp_setup', secret, uri: totpUri(secret, label) });
            return;
        }
        const code = String(request.code ?? '');
        if (request.type === 'totp_confirm') {
            const pending = totpPending.get(context.device);
            if (!pending || pending.until < Date.now() || !totpVerify(pending.secret, code)) return wrong();
            totpPending.delete(context.device);
            totp.save(pending.secret);
            log(`TOTP set up (by device ${context.device})`);
            return status();
        }
        if (!totp.secret || !totpVerifyOnce(totp.secret, code)) return wrong();
        totp.save('');
        log(`TOTP switched off (by device ${context.device})`);
        status();
    }

    /** Devices showing a QR code to be signed in by one that is (clientLogin, "pair_wait"), by request id. */
    const waiting = new Map<string, { ws: WebSocket; ip: string; name: string; since: string }>();
    /** First-device requests passed to a backend ("pair_first"), by request id; one at a time across the relay. */
    const firstAsked = new Set<string>();
    let firstLast = 0;
    const noDevice = () => devices.all(MAIN).length === 0;

    /** A backend's answer to a first-device request: the sealed link goes to the waiting device, as an approval does. */
    bridge.onFirstDevice = (id, box, error) => {
        if (!firstAsked.delete(id)) return;
        const w = waiting.get(id);
        if (!w) return;
        if (error || !box || typeof box.pk !== 'string' || typeof box.iv !== 'string' || typeof box.data !== 'string' || box.pk.length + box.iv.length + box.data.length > 4096) {
            w.ws.send(JSON.stringify({ type: 'pair_first', ok: false, reason: 'off' } satisfies RelayFrame));
            return;
        }
        waiting.delete(id);
        w.ws.send(JSON.stringify({ type: 'pair_wait', box: { pk: box.pk, iv: box.iv, data: box.data } } satisfies RelayFrame));
        w.ws.close(1000, 'Answered');
        log(`First device "${w.name}" from ${w.ip}: sealed pairing link passed on`);
    };

    /**
     * QR sign-in from the approving side: who waits behind an id, and passing on the sealed pairing link. The relay
     * cannot open the box; the pairing token inside comes from a backend of the approving device's account.
     */
    function pairRequest(request: Extract<RelayRequest, { type: 'pair_request' | 'pair_approve' }>, reply: (f: ServerFrame) => void, context: ClientContext): void {
        const id = String(request.id ?? '');
        const w = waiting.get(id);
        if (!w) {
            reply({ type: 'error', code: 'pairing_invalid', request: request.type, message: 'This QR code is no longer valid. Show a new one on the new device.' });
            return;
        }
        if (request.type === 'pair_request') {
            reply({ type: 'pair_request', id, name: w.name, ip: w.ip, since: w.since });
            return;
        }
        const b = request.box as Partial<PairBox> | undefined;
        if (!b || typeof b.pk !== 'string' || typeof b.iv !== 'string' || typeof b.data !== 'string' || b.pk.length + b.iv.length + b.data.length > 4096) {
            reply({ type: 'error', code: 'not_allowed', request: request.type, message: 'Invalid approval.' });
            return;
        }
        waiting.delete(id);
        w.ws.send(JSON.stringify({ type: 'pair_wait', box: { pk: b.pk, iv: b.iv, data: b.data } } satisfies RelayFrame));
        w.ws.close(1000, 'Approved');
        log(`QR sign-in of "${w.name}" from ${w.ip} approved by device ${context.device}`);
        reply({ type: 'pair_approved', id });
    }

    async function handleHook(req: http.IncomingMessage, res: http.ServerResponse, token: string, query: string): Promise<void> {
        const answer = (status: number, body: Record<string, unknown>) => {
            res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
        };
        const ip = clientIp(req);
        if (req.method !== 'POST') {
            req.resume();
            return answer(405, { error: 'POST only' });
        }
        if (!hookLimits.senders.take(ip)) {
            req.resume();
            return answer(429, { error: 'Too many calls' });
        }
        const found = hooks.find(token);
        if (!found) {
            req.resume();
            return answer(404, { error: 'Unknown webhook' });
        }
        const { account, entry } = found;
        if (!hookLimits.hooks.take(entry.hash)) {
            req.resume();
            log(`Webhook of routine ${entry.routineId}: over the limit (${ip})`);
            return answer(429, { error: 'Too many calls' });
        }
        let call;
        if (entry.payload) {
            const body = await readBody(req, HOOK_BODY_MAX);
            if (!body) return answer(413, { error: `Body over ${HOOK_BODY_MAX} bytes` });
            call = hookCall(req, query, body);
        } else req.resume();
        const frame = { type: 'hook' as const, routineId: entry.routineId, hash: entry.hash, at: new Date().toISOString(), ...(call ? { call } : {}), ...(account === MAIN ? {} : { account }) };
        const to = bridge.deliverHook(account, entry.machine, frame);
        if (to) {
            log(`Webhook: routine ${entry.routineId} started on ${to}`);
            return answer(202, { ok: true, started: true });
        }
        if (entry.wake && wakeConfigured()) {
            const target = entry.machine || (await wakeableMachines().catch(() => []))[0];
            if (target) {
                try {
                    if (!bridge.holdHook(target, frame)) await wake(target);
                    log(`Webhook: routine ${entry.routineId}, waking ${target}`);
                    return answer(202, { ok: true, waking: true });
                } catch (e) {
                    log(`Webhook: could not wake ${target}: ${(e as Error).message}`);
                }
            }
        }
        log(`Webhook: routine ${entry.routineId}, machine ${entry.machine || '(any)'} is off`);
        return answer(503, { error: 'The machine is off' });
    }

    /** When a machine was last woken for a voice assistant: its next questions wait for it instead of waking it again. */
    const wokenForAssistant = new Map<string, number>();

    async function handleMcp(req: http.IncomingMessage, res: http.ServerResponse, at: NonNullable<ReturnType<typeof mcpPath>>, query: string): Promise<void> {
        const answer = (status: number, body: string, headers: Record<string, string> = {}) => {
            res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }).end(body);
        };
        const error = (status: number, text: string, headers: Record<string, string> = {}) => {
            req.resume();
            answer(status, JSON.stringify({ error: text }), headers);
        };
        if (!mcpLimits.senders.take(clientIp(req))) return error(429, 'Too many calls', { 'retry-after': '60' });
        const found = assistants.find(at.token);
        if (!found) return error(404, 'Unknown address');
        if (!mcpLimits.connectors.take(found.entry.hash)) return error(429, 'Too many calls', { 'retry-after': '60' });
        const body = await readBody(req, MCP_BODY_MAX);
        if (!body) return error(413, `Body over ${MCP_BODY_MAX} bytes`);
        const call = mcpCall(req, at.part, query, body);
        const { machine } = found.entry;
        const known = bridge.online();
        const back = await bridge.askAssistant(found.account, machine, found.entry.hash, call, MCP_WAIT_MS);
        if (back) return answer(back.status, back.body, back.headers);
        // Off: only a question of a signed-in assistant wakes the machine, never a stranger's look at the address
        const asleep = machine && !known.includes(machine) && call.headers.authorization && wakeConfigured() ? asleepAnswer(call) : null;
        if (!asleep) return answer(503, JSON.stringify({ error: 'The machine is off or does not answer' }), { 'retry-after': '60' });
        if (Date.now() - (wokenForAssistant.get(machine) ?? 0) > 2 * 60_000) {
            wokenForAssistant.set(machine, Date.now());
            try {
                await wake(machine);
                log(`Voice assistant: waking ${machine}`);
            } catch (e) {
                wokenForAssistant.delete(machine);
                log(`Voice assistant: could not wake ${machine}: ${(e as Error).message}`);
                return answer(503, JSON.stringify({ error: 'The machine is off' }));
            }
        }
        answer(200, asleep);
    }

    timers.push(setInterval(() => bridge.recordSeen(), 60_000));

    // Push to the apps for backends without APNs/FCM credentials of their own (APNS_* / FCM_* on the relay)
    bridge.pushChannels = nativeChannels();
    bridge.version = RELAY_VERSION;
    bridge.onPush = async (subscriptions, message) => {
        const gone: typeof subscriptions = [];
        await Promise.all(subscriptions.map(async (sub) => {
            const r = await sendNative(sub, message);
            if (!r.ok && r.gone) gone.push(sub);
            else if (!r.ok) log(`Push: ${r.error}`);
        }));
        return gone;
    };

    // Routines with `wake`: wake a machine shortly before the due time if none is awake
    const wakeScheduler = new WakeScheduler(dataDir, {
        online: () => bridge.online(),
        wakeable: wakeableMachines,
        wake: async (machine, routines) => {
            await wake(machine);
            bridge.markWoken(machine, routines);
        },
    }, log);
    bridge.onWakeSchedule = (schedule) => wakeScheduler.set(schedule);
    bridge.onHooks = (account, entries) => hooks.set(account, entries);
    bridge.onAssistants = (account, entry) => assistants.set(account, entry);
    if (wakeConfigured()) timers.push(setInterval(() => void wakeScheduler.check(), 30_000));

    const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024 });
    /** The mailbox's guests: anyone may be one, so their messages are capped at one envelope. */
    const guests = new WebSocketServer({ noServer: true, maxPayload: DELIVER_MAX + 1024 * 1024 });
    const connections = () => [...wss.clients, ...guests.clients];

    server.on('upgrade', (req, socket, head) => {
        const url = new URL(req.url ?? '/', 'http://x');
        const ip = clientIp(req);
        // Guests of the mailbox (mailbox.ts); they prove themselves with their first message
        if (url.pathname === MAILBOX_PATH) {
            if (!mailbox || !federation.host || isBlocked(ip)) {
                socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
                socket.destroy();
                return;
            }
            let bytes = head.length;
            const guard = (chunk: Buffer) => {
                bytes += chunk.length;
                if (bytes > GUEST_BYTES) socket.destroy();
            };
            socket.on('data', guard);
            guests.handleUpgrade(req, socket, head, (ws) => {
                wss.emit('connection', ws, req);
                mailbox!.connect({ ws, ip, trusted: () => socket.off('data', guard) });
            });
            return;
        }
        const c = creds();
        if (!c) {
            socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
            socket.destroy();
            return;
        }

        if (url.pathname === '/ws/agent') {
            const auth = req.headers.authorization ?? '';
            // X-Rechner: backends from before the English protocol
            const machine = String(req.headers['x-machine'] ?? req.headers['x-rechner'] ?? 'home').toLowerCase();
            if (!/^[a-z0-9-]{1,32}$/.test(machine)) {
                socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
                socket.destroy();
                return;
            }
            if (!ipAllowed(ip, agentAllowedFrom) || isBlocked(ip) || !agentOk(c, auth.replace(/^Bearer\s+/i, ''), machine)) {
                recordFailure(ip);
                log(`Agent login rejected from ${ip}`);
                socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
                socket.destroy();
                return;
            }
            recordSuccess(ip);
            const withAccounts = req.headers['x-accounts'] === '1';
            const bound = machineTokens.accountOf(auth.replace(/^Bearer\s+/i, ''), machine);
            // the backend's own computer name, only to name it when it is turned away under another (backends before it send none)
            const hostHeader = String(req.headers['x-host'] ?? '').toLowerCase();
            const host = /^[a-z0-9-]{1,32}$/.test(hostHeader) ? hostHeader : undefined;
            wss.handleUpgrade(req, socket, head, (ws) => {
                wss.emit('connection', ws, req);
                void bridge.connectAgent(ws, ip, machine, withAccounts, bound, host);
            });
            return;
        }

        // The wake agent (wake-agent/): only with WAKE_METHOD=agent; it signs in with its first message
        if (url.pathname === '/ws/wake') {
            if (wakeConfig().method !== 'agent' || isBlocked(ip)) {
                socket.write(`HTTP/1.1 ${isBlocked(ip) ? '429 Too Many Requests' : '404 Not Found'}\r\n\r\n`);
                socket.destroy();
                return;
            }
            wss.handleUpgrade(req, socket, head, (ws) => {
                wss.emit('connection', ws, req);
                acceptWakeAgent(ws, ip, () => recordFailure(ip), log);
            });
            return;
        }

        if (url.pathname === '/ws/client') {
            if (!originAllowed(req.headers.origin, req.headers.host, req.headers['x-forwarded-host'])) {
                log(`Client from foreign origin ${req.headers.origin} rejected (${ip})`);
                socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
                socket.destroy();
                return;
            }
            if (isBlocked(ip) || !pendingLogin(ip)) {
                socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
                socket.destroy();
                return;
            }
            // Until the sign-in, a connection may send only a few KB: maxPayload is sized for uploads of signed-in devices
            let preAuthBytes = head.length;
            const guard = (chunk: Buffer) => {
                preAuthBytes += chunk.length;
                if (preAuthBytes > PRE_AUTH_BYTES) socket.destroy();
            };
            socket.on('data', guard);
            let counted = true;
            const signedIn = () => {
                socket.off('data', guard);
                if (counted) pendingDone(ip);
                counted = false;
            };
            socket.once('close', signedIn);
            const ua = String(req.headers['user-agent'] ?? '');
            // some proxies (Traefik) name the scheme of a WebSocket here: wss instead of https
            const overTls = ['https', 'wss'].includes(String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase());
            const reached = { host: String(req.headers.host ?? ''), https: overTls || (req.socket as { encrypted?: boolean }).encrypted === true };
            wss.handleUpgrade(req, socket, head, (ws) => {
                wss.emit('connection', ws, req);
                clientLogin(ws, ip, ua, signedIn, reached);
            });
            return;
        }

        socket.destroy();
    });

    type AuthReply = Omit<Extract<RelayFrame, { type: 'auth' }>, 'type' | 'ok'>;

    /**
     * First message of the browser: { type: 'auth', device } with the device key, { type: 'auth', pair, name? } with
     * the one-time token of a pairing link, or once per device { type: 'auth', token, name?, totp?, account? } with
     * the password of an account ('main' without `account`). After a pairing or password login the relay issues a
     * device key; the browser stores only that. TOTP_SECRET is the owner's second factor and guards 'main' only.
     */
    function clientLogin(ws: WebSocket, ip: string, ua: string, signedIn: () => void, reached: { host: string; https: boolean }): void {
        const timer = setTimeout(() => ws.close(4001, 'Login timed out'), 10_000);
        // The password sign-in counts its failures on the account it names (auth.ts, isGloballyBlocked)
        let failureKey = '';
        const reject = (code: MessageCode, message: string, extra: AuthReply = {}, countsAsFailure = true) => {
            if (countsAsFailure) recordFailure(ip, failureKey);
            const frame: RelayFrame = { type: 'auth', ok: false, code, message, ...extra };
            ws.send(JSON.stringify(frame));
            ws.close(4003, 'Not signed in');
        };
        const accountOf = (id: string) => {
            const a = accounts.get(id);
            return a ? { id: a.id, name: a.name, admin: a.admin } : { id, name: id, admin: false };
        };
        /** The relay's public name for chats across relays: the one an admin's device signed in under. */
        const learnHost = (account: string) => {
            if (accounts.isAdmin(account) && federation.seenHost(reached.host, reached.https)) bridge.federationChanged();
        };
        const welcome = (created: ReturnType<typeof devices.create>, name: string, how: string) => {
            recordSuccess(ip);
            ws.send(JSON.stringify({ type: 'auth', ok: true, device: { id: created.device.id, token: created.token, name }, account: accountOf(created.account) } satisfies RelayFrame));
            log(`New device ${created.device.id} "${name}" from ${ip} (${how}${created.account === MAIN ? '' : `, account ${created.account}`})`);
            bridge.warn('new_device', { name, ip }, undefined, undefined, created.account);
            signedIn();
            learnHost(created.account);
            bridge.connectClient(ws, ip, created.device.id, created.account);
        };
        ws.once('message', (raw) => {
            clearTimeout(timer);
            // `geraet`: web apps still cached from before the English protocol
            let f: { type?: string; device?: unknown; geraet?: unknown; pair?: unknown; token?: unknown; name?: unknown; totp?: unknown; account?: unknown } = {};
            try {
                f = JSON.parse(raw.toString()) as typeof f;
            } catch {
                // handled below as a failed attempt
            }
            const deviceKey = f.device ?? f.geraet;
            if (f.type === 'auth' && typeof deviceKey === 'string') {
                const d = devices.verify(deviceKey, ip);
                // A device of a deleted account goes with it, also one a crash left between the two steps
                if (!d || !accounts.get(d.account)) {
                    reject('device_logged_out', 'This device is not (or no longer) signed in.', { loggedOut: true });
                    return;
                }
                recordSuccess(ip);
                ws.send(JSON.stringify({ type: 'auth', ok: true, account: accountOf(d.account) } satisfies RelayFrame));
                signedIn();
                learnHost(d.account);
                bridge.connectClient(ws, ip, d.id, d.account);
                return;
            }
            const deviceLabel = (typeof f.name === 'string' && f.name.trim() ? f.name.trim() : deviceName(ua)).slice(0, 80);
            // QR code: no sign-in yet; the connection stays open, unsigned, until a signed-in device approves it
            if (f.type === 'pair_wait') {
                if (waiting.size >= MAX_PAIR_WAITING) {
                    reject('too_many_attempts', 'Too many devices are waiting to be signed in. Please try again later.', {}, false);
                    return;
                }
                const id = randomBytes(16).toString('base64url');
                waiting.set(id, { ws, ip, name: deviceLabel, since: new Date().toISOString() });
                const expire = setTimeout(() => ws.close(4005, 'Request expired'), PAIR_WAIT_MS);
                expire.unref();
                ws.once('close', () => {
                    clearTimeout(expire);
                    waiting.delete(id);
                });
                ws.send(JSON.stringify({ type: 'pair_wait', id, expiresAt: new Date(Date.now() + PAIR_WAIT_MS).toISOString(), ...(noDevice() ? { first: true } : {}) } satisfies RelayFrame));
                // The main account's first device: the waiting device asks a backend, which seals the link with the code
                // from its log; the relay only passes key and box on and never sees the code
                let asked = false;
                ws.on('message', (more) => {
                    let m: { type?: unknown; pk?: unknown } = {};
                    try { m = JSON.parse(more.toString()) as typeof m; } catch { return; }
                    if (m.type !== 'pair_first' || typeof m.pk !== 'string' || m.pk.length > 200 || asked) return;
                    const refuse = (reason: 'not_first' | 'no_backend' | 'busy') => ws.send(JSON.stringify({ type: 'pair_first', ok: false, reason } satisfies RelayFrame));
                    if (!noDevice()) return refuse('not_first');
                    if (Date.now() - firstLast < 2000 || isBlocked(ip)) return refuse('busy');
                    firstLast = Date.now();
                    if (!bridge.firstDevice(id, m.pk)) return refuse('no_backend');
                    asked = true;
                    firstAsked.add(id);
                    ws.once('close', () => firstAsked.delete(id));
                    log(`First device "${deviceLabel}" from ${ip} asked a backend`);
                });
                return;
            }
            // Pairing link: the token stands in for password and TOTP, once
            if (f.type === 'auth' && typeof f.pair === 'string') {
                const created = devices.redeemPairing(f.pair, deviceLabel, ip);
                if (!created || !accounts.get(created.account)) {
                    reject('pairing_invalid', 'This pairing link is no longer valid. Create a new one.');
                    return;
                }
                welcome(created, deviceLabel, 'pairing link');
                return;
            }
            // An unknown account is a wrong password: the answer must not tell which accounts exist
            const account = typeof f.account === 'string' && f.account.trim() ? accounts.find(f.account)?.id : MAIN;
            failureKey = account ?? '?';
            // The limit per account protects the password only: pairing tokens are long and single-use, and blocking
            // them would let anyone stop new devices from being paired. A demo account has none: its password goes to
            // the stores' reviewers and it holds nothing, so locking it out would only stop a review.
            if (!(account && accounts.isDemo(account)) && isGloballyBlocked(failureKey)) {
                reject('too_many_attempts', 'Too many failed attempts. Please try again later.', {}, false);
                return;
            }
            const needsCode = account === MAIN && !!totp.secret;
            // With TOTP: do not check at all without a code, so the password alone reveals nothing
            if (needsCode && typeof f.totp !== 'string') {
                reject('totp_required', 'Enter the password and the code from your authenticator app.', { totp: true }, false);
                return;
            }
            const password = f.type === 'auth' && typeof f.token === 'string' ? f.token : '';
            const passwordOk = !!account && !!password && (account === MAIN ? owner.passwordMatches(password) : accounts.passwordMatches(account, password));
            const totpOk = !needsCode || totpVerifyOnce(totp.secret, String(f.totp ?? ''));
            if (!account || !passwordOk || !totpOk) {
                reject('wrong_password', needsCode ? 'Wrong password or code.' : 'Wrong password.', { totp: needsCode });
                return;
            }
            welcome(devices.create(deviceLabel, ip, account), deviceLabel, 'password');
        });
    }

    // Detect dead connections: ping every interval; without a pong until the next one, the connection is dropped.
    // With noServer, `ws` does not emit 'connection'; the handleUpgrade callbacks above do that, otherwise the pong
    // handler would be missing and every connection would drop after two intervals at the latest.
    const alive = new WeakMap<WebSocket, boolean>();
    const backlogs = new WeakMap<WebSocket, Backlog>();
    wss.on('connection', (ws) => {
        alive.set(ws, true);
        ws.on('pong', () => alive.set(ws, true));
    });
    timers.push(setInterval(() => {
        for (const ws of connections()) {
            const backlog = nextBacklog(backlogs.get(ws), ws.bufferedAmount);
            backlogs.set(ws, backlog);
            if (alive.get(ws) === false && !backlog.reading) {
                bridge.noPong(ws);
                ws.terminate();
                continue;
            }
            alive.set(ws, false);
            ws.ping();
        }
    }, o.heartbeatMs ?? 30_000));
    // A relay embedded in a backend must not keep that process alive
    for (const t of timers) t.unref();

    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(o.port, o.host, () => {
            server.off('error', reject);
            resolve();
        });
    });
    const port = (server.address() as { port: number }).port;
    if (fedOptions.insecure && !fedOptions.host) federation = newFederation(`127.0.0.1:${port}`);
    mailboxClient?.refresh();
    log(`Relay listening on ${o.host ?? 'port'}${o.host ? `:${port}` : ` ${port}`}, web app from ${webappDir}`
        + (agentAllowedFrom.length ? `, agents only from ${agentAllowedFrom.join(', ')}` : '')
        + `, ${wakeSummary()}` + (totp.secret ? ', TOTP active' : '') + `, data in ${dataDir}`);
    if (owner.warning) log(`Warning: ${owner.warning}`);
    if (!creds()) {
        log(`Relay is UNCLAIMED. Setup code: ${owner.setupCode}`);
        log('On the machine that runs the backend: npm run claim -- <address of this relay> <setup code>');
    }

    let closing: Promise<void> | null = null;
    return {
        port,
        close() {
            closing ??= new Promise((resolve) => {
                for (const t of timers) clearInterval(t);
                mailboxClient?.close();
                for (const ws of connections()) ws.close(1012, 'Relay restarting');
                server.close(() => resolve());
                // Sockets that do not answer the close keep server.close() waiting
                setTimeout(() => {
                    for (const ws of connections()) ws.terminate();
                    server.closeAllConnections();
                }, 1000).unref();
            });
            return closing;
        },
    };
}
