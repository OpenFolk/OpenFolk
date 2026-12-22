// One browser per bot (wish of the user, 2026-12-05): Chrome, Edge or Chromium with a profile of its own under the
// data folder and a DevTools port on 127.0.0.1. The bot's Playwright MCP attaches to it (PLAYWRIGHT_MCP_CDP_ENDPOINT,
// session.ts), the browser view of the app (browser-view.ts) shows it. Started on first use, ended when unused; the
// profile and its sign-ins stay. A browser left running by an earlier backend (a restart) is taken over by its port
// file, since a second start on the same profile would only hand its arguments to that one and exit.
//
// A backend without a desktop (a Windows task in session 0) has the desktop app in the user's session start the
// browser (`launch`, desktop-browser.ts; wish of the user, 2026-12-08): it opens as a window there, the user sees what
// the bot does and works in it, and "Open the browser" in the desktop app brings it to the front (bringToFront).

import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { connectCdp, type Cdp } from './cdp.ts';

export interface BotBrowser {
    /** The profile folder; it names the browser. */
    profile: string;
    port: number;
    wsUrl: string;
}

export interface StartOptions {
    exe: string;
    headless: boolean;
    /** Starts the browser somewhere else (the desktop app in the user's session); true when it did. */
    launch?: (exe: string, args: string[]) => Promise<boolean>;
    /** Whether a window this process opens appears on a desktop someone sees (handover.ts hasDesktop). */
    desktop?: () => Promise<boolean>;
}

interface Running {
    info: Promise<BotBrowser>;
    child: ChildProcess | null;
    /** A window on a desktop someone sees. */
    desktop: boolean;
    /** Watches a browser this backend did not start itself, for its end. */
    watch?: NodeJS.Timeout;
}

/** In the profile of a browser the desktop app started: a backend taking it over after a restart knows it is a window. */
const ON_DESKTOP = 'openfolk-desktop';

const running = new Map<string, Running>();
/** secret → profile, for the address the bot's browser tool asks. */
const secrets = new Map<string, string>();
const exits: ((profile: string) => void)[] = [];

/** The browser to start: BROWSER_PATH, else the usual places of Chrome, Edge and Chromium. */
export function findBrowser(env: NodeJS.ProcessEnv): string | null {
    const bases = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((x): x is string => Boolean(x));
    const places = process.platform === 'win32'
        ? bases.flatMap((base) => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe'].map((p) => path.join(base, p)))
        : process.platform === 'darwin'
            ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
            : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge'];
    for (const p of [env.BROWSER_PATH, ...places]) if (p && isFile(p)) return p;
    return null;
}

/** Without a display there is no window to open (a server, a container). Windows always has a window station. */
export function needsHeadless(env: NodeJS.ProcessEnv = process.env): boolean {
    return process.platform === 'linux' && !env.DISPLAY && !env.WAYLAND_DISPLAY;
}

/** The port file of a running browser on this profile, if it answers. */
async function alive(profile: string): Promise<BotBrowser | null> {
    let lines: string[];
    try {
        lines = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n');
    } catch {
        return null;
    }
    const port = Number(lines[0]);
    if (!(port > 0) || !lines[1]) return null;
    try {
        const v = await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1500) })).json() as { webSocketDebuggerUrl?: string };
        // the port file of a crashed browser may name a port someone else has now
        const wsUrl = `ws://127.0.0.1:${port}${lines[1].trim()}`;
        return v.webSocketDebuggerUrl === wsUrl ? { profile, port, wsUrl } : null;
    } catch {
        return null;
    }
}

/** Where the browser of `profile` puts what it downloads: a folder of its own, which the browser view offers (#browser). */
export function browserDownloads(profile: string): string {
    return path.join(profile, 'downloads');
}

/**
 * Before the browser starts: its downloads go to browserDownloads() without asking, instead of the user's Downloads
 * folder, where the view could not tell them from the user's own files. Through the profile's preferences, not CDP:
 * Browser.setDownloadBehavior would take the downloads from the bot's own browser tool (Playwright sets its own).
 */
function downloadsInto(profile: string): void {
    const file = path.join(profile, 'Default', 'Preferences');
    try {
        fs.mkdirSync(browserDownloads(profile), { recursive: true });
        fs.mkdirSync(path.dirname(file), { recursive: true });
        let prefs: Record<string, unknown> = {};
        try {
            prefs = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
        } catch {
            // none yet, or broken: Chrome writes a whole one on its first start
        }
        const download = { ...(prefs.download as Record<string, unknown> | undefined), default_directory: browserDownloads(profile), prompt_for_download: false };
        fs.writeFileSync(file, JSON.stringify({ ...prefs, download }));
    } catch (e) {
        console.log(`browser: downloads folder not set: ${(e as Error).message}`);
    }
}

export function startBotBrowser(profile: string, opts: StartOptions): Promise<BotBrowser> {
    const have = running.get(profile);
    if (have) return have.info;
    const entry: Running = { info: Promise.resolve(null as never), child: null, desktop: false };
    entry.info = (async () => {
        const marker = path.join(profile, ON_DESKTOP);
        const found = await alive(profile);
        if (found) {
            entry.desktop = fs.existsSync(marker);
            watchEnd(profile, entry);
            return found;
        }
        fs.mkdirSync(profile, { recursive: true });
        fs.rmSync(path.join(profile, 'DevToolsActivePort'), { force: true });
        downloadsInto(profile);
        fs.rmSync(marker, { force: true });
        const args = [
            '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
            // a window nobody looks at (session 0, minimized) must go on painting, or the view stands still
            '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--window-size=1280,900',
            // a container has no user namespaces for Chrome's sandbox and a small /dev/shm; the container is the sandbox
            ...(process.env.OPENFOLK_CONTAINER === '1' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
            ...(opts.headless ? ['--headless=new'] : []), 'about:blank',
        ];
        if (!opts.headless && opts.launch && await opts.launch(opts.exe, args).catch(() => false)) {
            const b = await waitAlive(profile, 20_000);
            if (!b) throw new Error('browser did not start');
            fs.writeFileSync(marker, '');
            entry.desktop = true;
            watchEnd(profile, entry);
            return b;
        }
        // the desktop app may have started it after all, a moment too late for its answer
        const late = await alive(profile);
        if (late) {
            watchEnd(profile, entry);
            return late;
        }
        entry.desktop = !opts.headless && Boolean(await opts.desktop?.().catch(() => false));
        const child = spawn(opts.exe, args, { stdio: 'ignore', detached: process.platform !== 'win32' });
        entry.child = child;
        child.once('exit', () => {
            if (running.get(profile) === entry) running.delete(profile);
            for (const l of exits) l(profile);
        });
        return await new Promise<BotBrowser>((ok, fail) => {
            const began = Date.now();
            child.once('error', (e) => {
                clearInterval(look);
                fail(e);
            });
            // gone before it answered (no display to open its window on, #118): at once, not after the time limit
            child.once('exit', (code, signal) => {
                clearInterval(look);
                fail(new Error(`browser exited (${signal ?? `code ${code}`})`));
            });
            const look = setInterval(() => {
                void alive(profile).then((b) => {
                    if (b) {
                        clearInterval(look);
                        ok(b);
                    } else if (Date.now() - began > 20_000) {
                        clearInterval(look);
                        killTree(child);
                        fail(new Error('browser did not start'));
                    }
                });
            }, 200);
        });
    })();
    entry.info.catch(() => {
        if (running.get(profile) === entry) running.delete(profile);
    });
    running.set(profile, entry);
    return entry.info;
}

/** The browser on this profile, once its port file answers; null after `ms`. */
async function waitAlive(profile: string, ms: number): Promise<BotBrowser | null> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        const b = await alive(profile);
        if (b) return b;
        await new Promise((ok) => setTimeout(ok, 200));
    }
    return null;
}

/** A browser without a child process of this backend (taken over, or started by the desktop app): asked for its end. */
function watchEnd(profile: string, entry: Running): void {
    entry.watch = setInterval(() => {
        void alive(profile).then((b) => {
            if (b || running.get(profile) !== entry) return;
            clearInterval(entry.watch);
            running.delete(profile);
            for (const l of exits) l(profile);
        });
    }, 3000);
    entry.watch.unref();
}

/** A bot's browser ended (closed by a tool or the user, crashed, stopped). */
export const onBrowserExit = (l: (profile: string) => void) => { exits.push(l); };
export const browserRunning = (profile: string) => running.has(profile);
/** The profiles of the browsers running now. */
export const runningBrowsers = () => [...running.keys()];
/** Whether the bot's browser runs as a window on a desktop someone sees. */
export async function browserOnDesktop(profile: string): Promise<boolean> {
    const r = running.get(profile);
    if (!r) return false;
    await r.info.catch(() => null);
    return running.get(profile) === r && r.desktop;
}

function killTree(p: ChildProcess): void {
    if (!p.pid) return;
    if (process.platform === 'win32') execFile('taskkill.exe', ['/T', '/F', '/PID', String(p.pid)], { windowsHide: true }, () => undefined);
    else {
        try {
            process.kill(-p.pid, 'SIGKILL');
        } catch {
            p.kill('SIGKILL');
        }
    }
}

/** Ends a bot's browser: asked politely (so the profile is written), killed if it does not go. */
export async function stopBotBrowser(profile: string): Promise<void> {
    const r = running.get(profile);
    running.delete(profile);
    if (r?.watch) clearInterval(r.watch);
    const b = r ? await r.info.catch(() => null) : await alive(profile);
    if (b) {
        const cdp = await connectCdp(b.wsUrl, 3000).catch(() => null);
        await cdp?.call('Browser.close').catch(() => undefined);
    }
    const child = r?.child;
    if (child && child.exitCode === null && child.signalCode === null) {
        await new Promise<void>((ok) => {
            const t = setTimeout(() => {
                killTree(child);
                ok();
            }, 5000);
            child.once('exit', () => {
                clearTimeout(t);
                ok();
            });
        });
    } else if (b) {
        // taken over from an earlier backend: wait until its port closes
        for (let i = 0; i < 25 && await alive(profile); i++) await new Promise((ok) => setTimeout(ok, 200));
    }
}

/** The pages of a browser and the window of each, for bringToFront and windowsShown. */
async function windows(cdp: Cdp): Promise<{ targetId: string; windowId: number }[]> {
    const { targetInfos } = await cdp.call<{ targetInfos: { targetId: string; type: string }[] }>('Target.getTargets');
    const out: { targetId: string; windowId: number }[] = [];
    for (const p of targetInfos.filter((x) => x.type === 'page')) {
        const w = await cdp.call<{ windowId: number }>('Browser.getWindowForTarget', { targetId: p.targetId }).catch(() => null);
        if (w) out.push({ targetId: p.targetId, windowId: w.windowId });
    }
    return out;
}

/**
 * Brings a browser's window to the front of the desktop. Windows refuses the focus to a process the user did not just
 * use, but lets a window restored from minimized come up; so minimized first, then normal (tried 2026-12-08).
 */
export async function bringToFront(wsUrl: string): Promise<void> {
    const cdp = await connectCdp(wsUrl, 3000);
    try {
        const [first] = await windows(cdp);
        if (!first) return;
        await cdp.call('Browser.setWindowBounds', { windowId: first.windowId, bounds: { windowState: 'minimized' } });
        await new Promise((ok) => setTimeout(ok, 250));
        await cdp.call('Browser.setWindowBounds', { windowId: first.windowId, bounds: { windowState: 'normal' } });
        await cdp.call('Target.activateTarget', { targetId: first.targetId });
    } finally {
        cdp.close();
    }
}

/** The addresses of the pages a bot's browser shows; null while it does not run or does not answer. */
export async function browserPages(profile: string): Promise<string[] | null> {
    const r = running.get(profile);
    const b = r ? await r.info.catch(() => null) : null;
    if (!b) return null;
    const cdp = await connectCdp(b.wsUrl, 3000).catch(() => null);
    if (!cdp) return null;
    try {
        const { targetInfos } = await cdp.call<{ targetInfos: { type: string; url: string }[] }>('Target.getTargets');
        return targetInfos.filter((x) => x.type === 'page').map((x) => x.url);
    } catch {
        return null;
    } finally {
        cdp.close();
    }
}

/** Whether a window of the browser is open and not minimized: someone may be working in it. */
export async function windowsShown(wsUrl: string): Promise<boolean> {
    const cdp = await connectCdp(wsUrl, 3000).catch(() => null);
    if (!cdp) return false;
    try {
        for (const w of await windows(cdp)) {
            const { bounds } = await cdp.call<{ bounds: { windowState?: string } }>('Browser.getWindowBounds', { windowId: w.windowId });
            if (bounds.windowState !== 'minimized') return true;
        }
        return false;
    } catch {
        return false;
    } finally {
        cdp.close();
    }
}

/** When the backend stops: its browsers out of sight end; a window on the desktop stays for the user, taken over at the next start. */
export const stopAllBrowsers = () => Promise.all([...running].filter(([, r]) => !r.desktop).map(([p]) => stopBotBrowser(p)));

/** The secret path for a profile, the same for as long as this backend runs. */
export function browserSecret(profile: string): string {
    let secret = [...secrets].find(([, p]) => p === profile)?.[0];
    if (!secret) {
        secret = randomBytes(24).toString('hex');
        secrets.set(secret, profile);
    }
    return secret;
}

/** The profile behind a secret, or null. */
export const profileOfSecret = (secret: string) => secrets.get(secret) ?? null;

function isFile(p: string): boolean {
    try {
        return fs.statSync(p).isFile();
    } catch {
        return false;
    }
}
