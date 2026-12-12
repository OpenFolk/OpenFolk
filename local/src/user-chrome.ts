// The user's own Chrome, driven by the backend on the same computer (plan .claude/plans/2026-12-12-browser-extension.md).
// Chrome lets another program control the user's everyday profile only after the user turned on remote debugging at
// chrome://inspect/#remote-debugging (Chrome 144 and newer; the start option --remote-debugging-port no longer works for
// that profile since Chrome 136). Chrome then writes the port into DevToolsActivePort in its user data folder. Nothing
// here turns the switch on: the browser extension and the setup only open that page, the user clicks.
//
// Two uses: a bot that may drive the user's Chrome (Bot.userChrome) gets Chrome DevTools MCP with --autoConnect
// (browser-automation.ts userChromeServers), and "Sign in with the vault" types a vault entry's user name and password
// into the sign-in form of the page whose address belongs to the entry (fillLogin). The values go from here straight
// into Chrome: never through the extension, the web app, the relay or a bot's context.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { UserChromeState } from '../../shared/protocol.ts';

/** Chrome's user data folder of this user (stable channel); '' when Chrome is not installed for this user. */
export function chromeUserDataDir(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
    const home = env.HOME || env.USERPROFILE || os.homedir();
    const dir = platform === 'win32' ? path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Google', 'Chrome', 'User Data')
        : platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Google', 'Chrome')
            : path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'google-chrome');
    return fs.existsSync(dir) ? dir : '';
}

/** The port and path Chrome wrote while remote debugging is on; null while it is off (or Chrome is closed). */
export function debugEndpoint(dir = chromeUserDataDir()): { port: number; path: string } | null {
    if (!dir) return null;
    try {
        const [port, wsPath] = fs.readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8').split(/\r?\n/);
        const n = Number(port);
        return Number.isInteger(n) && n > 0 && n < 65536 && wsPath?.startsWith('/devtools/browser/') ? { port: n, path: wsPath } : null;
    } catch {
        return null;
    }
}

/**
 * Whether a bot here can drive the user's Chrome: 'on' (the switch is on and Chrome runs), 'off' (Chrome is
 * installed, the switch is off or Chrome is closed), 'none' (no Chrome for this user on this machine).
 */
export function userChromeState(dir = chromeUserDataDir()): UserChromeState {
    if (!dir) return 'none';
    return debugEndpoint(dir) ? 'on' : 'off';
}

// ------------------------------------------------------------------ A small CDP client

interface Cdp {
    call<T = Record<string, unknown>>(method: string, params?: Record<string, unknown>, sessionId?: string): Promise<T>;
    close(): void;
}

const CONNECT_TIMEOUT_MS = 30_000;
const CALL_TIMEOUT_MS = 15_000;

/** The address of the user's Chrome while remote debugging is on; '' while it is off. */
export function userChromeWs(): string {
    const e = debugEndpoint();
    return e ? `ws://127.0.0.1:${e.port}${e.path}` : '';
}

/** Connects to a browser; the user's Chrome may ask the user to allow it first, hence the long wait. */
function connect(wsUrl: string): Promise<Cdp> {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        let id = 0;
        const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
        const timer = setTimeout(() => { ws.close(); reject(new Error('timeout')); }, CONNECT_TIMEOUT_MS);
        ws.onmessage = (ev) => {
            let msg: { id?: number; result?: unknown; error?: { message?: string } };
            try { msg = JSON.parse(String(ev.data)); } catch { return; }
            const p = msg.id === undefined ? undefined : pending.get(msg.id);
            if (!p) return;
            pending.delete(msg.id!);
            clearTimeout(p.timer);
            if (msg.error) p.reject(new Error(msg.error.message || 'cdp error'));
            else p.resolve(msg.result ?? {});
        };
        ws.onerror = () => { clearTimeout(timer); reject(new Error('connect')); };
        ws.onclose = () => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('closed')); } pending.clear(); };
        ws.onopen = () => {
            clearTimeout(timer);
            resolve({
                call: (method, params = {}, sessionId) => new Promise((res, rej) => {
                    const n = ++id;
                    const t = setTimeout(() => { pending.delete(n); rej(new Error(`${method}: timeout`)); }, CALL_TIMEOUT_MS);
                    pending.set(n, { resolve: res as (v: unknown) => void, reject: rej, timer: t });
                    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
                }),
                close: () => ws.close(),
            });
        };
    });
}

// ------------------------------------------------------------------ Sign in with the vault

/** The origin of an address, '' for anything that is no http(s) address. */
export function originOf(url: string): string {
    try {
        const u = new URL(url);
        return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
    } catch {
        return '';
    }
}

/**
 * Whether a page may get an entry's values: the same origin as the entry's website (scheme, host and port; a look-alike
 * host or a subdomain does not count), and https unless it is this computer.
 */
export function loginAllowed(entryUrl: string, pageUrl: string): boolean {
    const want = originOf(entryUrl);
    if (!want || want !== originOf(pageUrl)) return false;
    const u = new URL(want);
    return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname.endsWith('.localhost');
}

export type FillResult = 'filled' | 'off' | 'no_page' | 'no_form' | 'failed';

/**
 * Put into the page (as source text, the values JSON-encoded): finds the visible password field and the user name field
 * before it in the same form, sets them as typing would (the native setter, then input and change, so React and the
 * like see it) and answers only which fields it filled, never their content.
 */
const FILL_FN = `(u, p) => {
    const visible = (e) => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
    const inputs = [...document.querySelectorAll('input')].filter((e) => visible(e) && !e.disabled && !e.readOnly);
    const pass = inputs.find((e) => e.type === 'password');
    const userTypes = new Set(['text', 'email', 'tel', '']);
    const scope = pass && pass.form ? [...pass.form.querySelectorAll('input')] : inputs;
    const before = pass ? scope.slice(0, scope.indexOf(pass)) : scope;
    const name = [...before].reverse().find((e) => userTypes.has(e.type) && visible(e))
        || inputs.find((e) => /user|mail|login|name/i.test(e.name + ' ' + e.id + ' ' + e.autocomplete) && userTypes.has(e.type));
    const set = (e, v) => {
        e.focus();
        const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
        if (d && d.set) d.set.call(e, v); else e.value = v;
        e.dispatchEvent(new Event('input', { bubbles: true }));
        e.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const did = { user: false, password: false };
    if (u && name) { set(name, u); did.user = true; }
    if (p && pass) { set(pass, p); did.password = true; }
    return did;
}`;

function fillScript(user: string, password: string): string {
    return `(${FILL_FN})(${JSON.stringify(user)}, ${JSON.stringify(password)})`;
}

/**
 * Types an entry's user name and password into the sign-in form of the tab whose address belongs to the entry
 * (`pageUrl`, when given, picks among several such tabs). Only into a page of the entry's own origin. `wsUrl`: the
 * browser, the user's Chrome by default (a bot's own browser for its vault_login).
 */
export async function fillLogin(entryUrl: string, values: { user: string; password: string }, pageUrl = '', wsUrl = userChromeWs()): Promise<FillResult> {
    if (!wsUrl) return 'off';
    let cdp: Cdp | null = null;
    try {
        cdp = await connect(wsUrl);
        const { targetInfos } = await cdp.call<{ targetInfos: { targetId: string; type: string; url: string }[] }>('Target.getTargets');
        const pages = targetInfos.filter((t) => t.type === 'page' && loginAllowed(entryUrl, t.url));
        const page = pages.find((t) => pageUrl && t.url === pageUrl) ?? pages[0];
        if (!page) return 'no_page';
        const { sessionId } = await cdp.call<{ sessionId: string }>('Target.attachToTarget', { targetId: page.targetId, flatten: true });
        // the page may have navigated meanwhile: checked again inside it
        const here = await cdp.call<{ result?: { value?: string } }>('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, sessionId);
        if (!loginAllowed(entryUrl, String(here.result?.value ?? ''))) return 'no_page';
        const r = await cdp.call<{ result?: { value?: { user?: boolean; password?: boolean } } }>('Runtime.evaluate', {
            expression: fillScript(values.user, values.password), returnByValue: true, userGesture: true,
        }, sessionId);
        await cdp.call('Target.detachFromTarget', { sessionId }).catch(() => undefined);
        return r.result?.value?.password || r.result?.value?.user ? 'filled' : 'no_form';
    } catch (e) {
        console.log(`user chrome: sign-in with the vault failed (${(e as Error).message})`);
        return 'failed';
    } finally {
        cdp?.close();
    }
}

/**
 * The user name and password of a vault entry's fields: the first readable field and the first secret one; an entry of
 * one field is a password alone.
 */
export function loginValues(fields: readonly { value: string; secret: boolean }[]): { user: string; password: string } | null {
    const password = fields.find((f) => f.secret && f.value)?.value ?? '';
    const user = fields.find((f) => !f.secret && f.value)?.value ?? '';
    return password || user ? { user, password } : null;
}
