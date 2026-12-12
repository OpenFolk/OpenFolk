// Browser automation of the bots (wish of the user, 2026-12-06): Playwright MCP (Microsoft) and Chrome DevTools MCP
// (Google), installed by the setup button in the machine settings into the data folder with npm, like the voice
// messages' Python. Every bot on the machine gets both, whatever its engine (session.ts for Claude, codex.ts and acp.ts
// for the others), and both attach to the bot's own browser (bot-browser.ts) through the address agent.ts gives out:
// the browser view of the app shows what they do. Playwright drives pages (clicks, forms, snapshots of the page as
// text); DevTools adds the console, the network, performance traces and Lighthouse.

import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import type { Bot, BrowserAutomationSetup } from '../../shared/protocol.ts';

const PACKAGES = { playwright: '@playwright/mcp', devtools: 'chrome-devtools-mcp' } as const;
const INSTALL_TIMEOUT_MS = 15 * 60_000;

/** A tool server a session starts itself (stdio), for every engine alike. */
export interface StdioMcp {
    name: string;
    command: string;
    args: string[];
    env: Record<string, string>;
}

/** Where the packages live: per machine, in the data folder (writable also under the desktop app's installation). */
export const automationDir = (): string => path.join(config.dataDir, 'browser-automation');

function packageJson(pkg: string): { version?: string; bin?: string | Record<string, string> } | null {
    try {
        return JSON.parse(fs.readFileSync(path.join(automationDir(), 'node_modules', pkg, 'package.json'), 'utf8'));
    } catch {
        return null;
    }
}

/** The script a package starts with (its bin of its own name, else its only one); null when it is not installed. */
function entry(pkg: string): string | null {
    const p = packageJson(pkg);
    if (!p?.bin) return null;
    const own = pkg.split('/').pop() ?? pkg;
    const rel = typeof p.bin === 'string' ? p.bin : p.bin[own] ?? Object.values(p.bin)[0];
    const file = rel ? path.join(automationDir(), 'node_modules', pkg, rel) : '';
    return file && fs.existsSync(file) ? file : null;
}

let installing: BrowserAutomationSetup | null = null;
/** The last setup's error, until the next try; a restart forgets it. */
let failure: BrowserAutomationSetup | null = null;

/** Where things stand: installed (with the versions), being installed, failed, or not there. */
export function automationStatus(): BrowserAutomationSetup {
    if (installing) return installing;
    if (entry(PACKAGES.playwright) && entry(PACKAGES.devtools)) {
        return { state: 'ready', versions: { playwright: packageJson(PACKAGES.playwright)?.version ?? '?', devtools: packageJson(PACKAGES.devtools)?.version ?? '?' } };
    }
    return failure ?? { state: 'missing' };
}

/**
 * The two tool servers for a bot whose browser answers at `browserUrl` (http://127.0.0.1:<port>/browser/<secret>, the
 * one address both understand); none while they are not installed. `outputDir`: where Playwright puts its files. They run with the backend's own Node: in the
 * desktop app that is Electron, which runs as Node only with ELECTRON_RUN_AS_NODE.
 */
export function automationServers(browserUrl: string, outputDir: string): StdioMcp[] {
    const playwright = entry(PACKAGES.playwright);
    const devtools = entry(PACKAGES.devtools);
    if (!playwright || !devtools || installing) return [];
    const env: Record<string, string> = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {};
    return [
        // its snapshots and screenshots into the data folder, not as .playwright-mcp into the bot's repository
        { name: 'playwright', command: process.execPath, args: [playwright, '--cdp-endpoint', browserUrl, '--output-dir', outputDir], env },
        // no usage statistics to Google, and no page addresses to its CrUX service for performance field data
        { name: 'chrome-devtools', command: process.execPath, args: [devtools, '--browserUrl', browserUrl, '--no-usage-statistics', '--no-performance-crux'], env },
    ];
}

/** The name of the tool server that drives the user's own Chrome (its tools are mcp__user-chrome__…). */
export const USER_CHROME_SERVER = 'user-chrome';

/**
 * The tool server for a bot that may drive the user's own Chrome (Bot.userChrome, user-chrome.ts): Chrome DevTools MCP
 * attaching to the running Chrome itself (--autoConnect, which needs the switch at chrome://inspect/#remote-debugging),
 * only while a tool is used: after five idle minutes it lets go of the browser and leaves it open. None while the
 * package is not installed.
 */
export function userChromeServers(): StdioMcp[] {
    const devtools = entry(PACKAGES.devtools);
    if (!devtools || installing) return [];
    const env: Record<string, string> = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {};
    return [{ name: USER_CHROME_SERVER, command: process.execPath, args: [devtools, '--autoConnect', '--idleTimeout', '5m', '--no-usage-statistics', '--no-performance-crux'], env }];
}

/** The servers a bot gets of those set up (Bot.browserTools): all, only Playwright, or none. */
export function botBrowserServers(bot: Pick<Bot, 'browserTools'>, servers: StdioMcp[]): StdioMcp[] {
    if (bot.browserTools === 'none') return [];
    if (bot.browserTools === 'playwright') return servers.filter((m) => m.name === 'playwright');
    return servers;
}

const lastLine = (text: string): string => text.split('\n').map((l) => l.trim()).findLast(Boolean)?.slice(0, 300) ?? '';

/** npm of the machine: on Windows a .cmd, which only a shell starts. */
const npm = (args: string[], timeout: number): Promise<{ ok: boolean; out: string }> => new Promise((resolve) => {
    const win = process.platform === 'win32';
    try {
        const child = win
            ? spawn('npm.cmd', args, { windowsHide: true, shell: true, cwd: automationDir() })
            : spawn('npm', args, { windowsHide: true, cwd: automationDir() });
        let out = '';
        const keep = (d: Buffer) => { out = (out + d.toString()).slice(-4000); };
        child.stdout.on('data', keep);
        child.stderr.on('data', keep);
        const timer = setTimeout(() => child.kill(), timeout);
        child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, out: e.message }); });
        child.on('exit', (code) => { clearTimeout(timer); resolve({ ok: code === 0, out: out.trim() }); });
    } catch (e) {
        resolve({ ok: false, out: (e as Error).message });
    }
});

/** Whether npm answers at all (a desktop app without Node.js has none). */
function hasNpm(): Promise<boolean> {
    return new Promise((resolve) => {
        execFile(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version'], { timeout: 30_000, windowsHide: true, shell: process.platform === 'win32' }, (e) => resolve(!e));
    });
}

/**
 * Installs (or updates) both packages to their newest versions. `report` gets every change of state. One at a time;
 * the sessions started afterwards get the tools, running ones keep what they had.
 */
export async function setupAutomation(report: (s: BrowserAutomationSetup) => void): Promise<void> {
    if (installing) return;
    const log = (text: string) => console.log(`${new Date().toTimeString().slice(0, 8)} browser automation: ${text}`);
    const fail = (detail: string) => {
        log(`failed: ${detail}`);
        installing = null;
        failure = { state: 'failed', detail };
        report(automationStatus());
    };
    failure = null;
    installing = { state: 'installing' };
    report(automationStatus());
    try {
        fs.mkdirSync(automationDir(), { recursive: true });
        const manifest = path.join(automationDir(), 'package.json');
        if (!fs.existsSync(manifest)) fs.writeFileSync(manifest, JSON.stringify({ name: 'openfolk-browser-automation', private: true }, null, 2) + '\n');
        if (!(await hasNpm())) { fail('no_npm'); return; }
        log(`installing ${Object.values(PACKAGES).join(' and ')} into ${automationDir()}`);
        const r = await npm(['install', '--no-audit', '--no-fund', '--save', ...Object.values(PACKAGES).map((p) => `${p}@latest`)], INSTALL_TIMEOUT_MS);
        if (!r.ok || !entry(PACKAGES.playwright) || !entry(PACKAGES.devtools)) { fail(lastLine(r.out) || 'npm install'); return; }
        installing = null;
        const s = automationStatus();
        log(`ready (Playwright MCP ${s.versions?.playwright}, Chrome DevTools MCP ${s.versions?.devtools})`);
        report(s);
    } catch (e) {
        fail((e as Error).message);
    }
}
