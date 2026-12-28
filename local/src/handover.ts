// Hands a chat's session over to its machine: an IDE window or a terminal opens it there, and the next message in the
// chat continues the same session with everything that was added at the machine. What runs is a command line from a
// template (HANDOVER_IDE, HANDOVER_TERMINAL) with the folder and the session id filled in. Whether a target is offered
// and which of the known IDEs opens are machine settings; the command lines themselves are in this file or the .env,
// so a paired device picks among them and never changes what runs.
//
// A backend that runs without a desktop (a Windows task or service in session 0, a Linux service) cannot open a
// window: whatever it starts stays invisible. It leaves the command as a job in ~/.openfolk/handover instead, and the
// desktop app in the user's session runs it (desktop/handover.js) and answers <id>.done or <id>.failed. The folder is
// fixed because the desktop app cannot know the backend's settings; only the user's own processes can write to it.

import { execFile, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withoutBackendSecrets } from './engine-home.ts';
import { t } from './i18n.ts';
import { machineSettings } from './machine-settings.ts';
import { HANDOVER_IDE_NAMES, HANDOVER_TARGETS, type HandoverIde, type HandoverTarget, type RevealTarget } from '../../shared/protocol.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOB_TIMEOUT_MS = 45_000;
/** A command still running after this long has opened its window and keeps running on its own. */
const SETTLE_MS = 10_000;

/**
 * The IDEs of the machine setting: the command on the PATH that opens a folder, and the URI scheme Claude Code's
 * extension registers there. The forks of VS Code register their own scheme and keep the extension's path.
 */
const IDES: Record<HandoverIde, { command: string; scheme: string }> = {
    vscode: { command: 'code', scheme: 'vscode' },
    cursor: { command: 'cursor', scheme: 'cursor' },
    windsurf: { command: 'windsurf', scheme: 'windsurf' },
    'vscode-insiders': { command: 'code-insiders', scheme: 'vscode-insiders' },
    vscodium: { command: 'codium', scheme: 'vscodium' },
};

/**
 * Default per system. `<command> <folder>` first: it opens the folder's window or brings it to the front, and the URI of
 * Claude Code's extension then reaches that window (VS Code routes it to the last active one).
 */
function ideTemplate(ide: HandoverIde): string | undefined {
    const { command, scheme } = IDES[ide];
    const uri = `${scheme}://anthropic.claude-code/open?session={session}`;
    const open: Partial<Record<NodeJS.Platform, string>> = { win32: `start "" "${uri}"`, darwin: `open "${uri}"`, linux: `xdg-open "${uri}"` };
    const o = open[process.platform];
    return o ? `${command} "{folder}" && ${o}` : undefined;
}

const TERMINAL: Partial<Record<NodeJS.Platform, string>> = {
    win32: 'start "Claude Code" /D "{folder}" "{claude}" --resume {session}',
    darwin: `osascript -e 'tell application "Terminal" to do script "cd \\"{folder}\\" && \\"{claude}\\" --resume {session}"' -e 'tell application "Terminal" to activate'`,
    linux: 'x-terminal-emulator -e "{claude}" --resume {session}',
};

/**
 * The Claude Desktop app continues the same session (not a copy) in its Code tab: `claude --desktop --resume` hands it
 * over and ends. It refuses without a terminal, so one opens for a moment.
 */
const DESKTOP: Partial<Record<NodeJS.Platform, string>> = {
    win32: 'start "Claude Desktop" /D "{folder}" "{claude}" --desktop --resume {session}',
    darwin: `osascript -e 'tell application "Terminal" to do script "cd \\"{folder}\\" && \\"{claude}\\" --desktop --resume {session}"'`,
    linux: 'x-terminal-emulator -e "{claude}" --desktop --resume {session}',
};

/** Whether the Claude Desktop app was ever started here: its data folder is there. */
function claudeDesktopHere(): boolean {
    const base = process.platform === 'win32' ? process.env.APPDATA
        : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
    return Boolean(base) && fs.existsSync(path.join(base!, 'Claude'));
}

const ENV: Partial<Record<HandoverTarget, string>> = { ide: 'HANDOVER_IDE', terminal: 'HANDOVER_TERMINAL' };

/** An own command in the .env for a target ("off" was the old way to turn it off; now a setting, never a command). */
function ownTemplate(target: HandoverTarget): string {
    const own = process.env[ENV[target] ?? '']?.trim();
    return own && own.toLowerCase() !== 'off' ? own : '';
}

/** Whether the .env sets its own IDE command, which wins over the IDE chosen in the settings. */
export function ideFromEnv(): boolean {
    return ownTemplate('ide') !== '';
}

/** Name of the IDE "Open in the IDE" opens; null with an own command from the .env or where there is no IDE at all. */
export function handoverIdeName(): string | null {
    return handoverTemplate('ide') && !ideFromEnv() ? HANDOVER_IDE_NAMES[machineSettings().handoverIdeApp] : null;
}

/**
 * A terminal with Claude's sign-in to the subscription and nothing to resume, for the sign-in of the first steps and a
 * sign-in again: it starts the sign-in at once and the browser opens, no `/login` to type (wish of the user,
 * 2026-12-17); done, the terminal closes. Its own defaults: an own HANDOVER_TERMINAL carries a session id, and the
 * desktop apps bring Claude Code without putting `claude` on the PATH.
 */
const SIGN_IN: Partial<Record<NodeJS.Platform, string>> = {
    win32: 'start "Claude-Anmeldung" /D "{folder}" "{claude}" auth login --claudeai',
    darwin: `osascript -e 'tell application "Terminal" to do script "cd \\"{folder}\\" && \\"{claude}\\" auth login --claudeai"' -e 'tell application "Terminal" to activate'`,
    linux: 'x-terminal-emulator -e "{claude}" auth login --claudeai',
};

/** The command template for a target, whatever the settings say; null when this setup has no desktop at all. */
export function availableTemplate(target: HandoverTarget): string | null {
    if (process.env.OPENFOLK_CONTAINER === '1') return null;
    if (target === 'desktop') return (claudeDesktopHere() && DESKTOP[process.platform]) || null;
    return ownTemplate(target) || (target === 'ide' ? ideTemplate(machineSettings().handoverIdeApp) : TERMINAL[process.platform]) || null;
}

/** The command template for a target; null when the machine settings turned it off or there is none. */
export function handoverTemplate(target: HandoverTarget): string | null {
    const s = machineSettings();
    const on = { ide: s.handoverIde, terminal: s.handoverTerminal, desktop: s.handoverDesktop }[target];
    return on ? availableTemplate(target) : null;
}

export function handoverTargets(): HandoverTarget[] {
    return HANDOVER_TARGETS.filter((x) => handoverTemplate(x) !== null);
}

/**
 * The SDK's own Claude Code, in the packages the SDK looks in for this system (Linux: glibc and musl); null when npm
 * left the optional package out. Without it no Claude session starts at all, whatever the sign-in says (2026-12-17).
 */
export function bundledClaude(platform: NodeJS.Platform = process.platform, arch = process.arch): string | null {
    const base = `@anthropic-ai/claude-agent-sdk-${platform}-${arch}`;
    for (const pkg of platform === 'linux' ? [base, `${base}-musl`] : [base]) {
        try {
            const dir = path.dirname(createRequire(import.meta.url).resolve(`${pkg}/package.json`));
            const bin = path.join(dir, platform === 'win32' ? 'claude.exe' : 'claude');
            if (fs.existsSync(bin)) return bin;
        } catch {
            // not installed for this system
        }
    }
    return null;
}

/** Claude Code as the backend runs it (the SDK's own binary), so it works without `claude` installed; else from PATH. */
export function claudeBinary(): string {
    return bundledClaude() ?? 'claude';
}

/**
 * What brings the SDK's Claude Code back where it is missing: in a checkout npm with the optional packages; '' for the
 * desktop app and a container, which bring it along (installing anew is the way there).
 */
export function claudeRepairCommand(): string {
    if (process.versions.electron || process.env.OPENFOLK_CONTAINER === '1') return '';
    return 'npm install --include=optional';
}

export function handoverCommand(target: HandoverTarget, folder: string, sessionId: string): string {
    if (!UUID.test(sessionId)) throw new Error(t('vscode.invalidSessionId'));
    const template = handoverTemplate(target);
    if (!template) throw new Error(t('handover.unavailable'));
    const values: Record<string, string> = { folder: path.resolve(folder), session: sessionId, claude: claudeBinary() };
    return template.replace(/\{(folder|session|claude)\}/g, (_, k: string) => values[k]);
}

/** The command that opens the sign-in terminal in the home folder; null in a container or on a system without one. */
export function signInCommand(): string | null {
    const template = process.env.OPENFOLK_CONTAINER === '1' ? undefined : SIGN_IN[process.platform];
    if (!template) return null;
    const values: Record<string, string> = { folder: os.homedir(), claude: claudeBinary() };
    return template.replace(/\{(folder|claude)\}/g, (_, k: string) => values[k]);
}

let desktop: Promise<boolean> | null = null;

/** Whether a window this process opens appears on a desktop someone sees. */
export function hasDesktop(): Promise<boolean> {
    desktop ??= new Promise((resolve) => {
        if (process.platform === 'darwin') return resolve(true);
        // a virtual display (Xvfb in the server image) takes windows nobody sees
        if (process.env.OPENFOLK_VIRTUAL_DISPLAY === '1') return resolve(false);
        if (process.platform !== 'win32') return resolve(Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY));
        // Session 0 has no desktop; tasklist names the session of a process ("Image","PID","Session","Session#",…)
        execFile('tasklist.exe', ['/FI', `PID eq ${process.pid}`, '/FO', 'CSV', '/NH'], { timeout: 10_000, windowsHide: true }, (_e, stdout) => {
            const session = /^"[^"]*","\d+","[^"]*","(\d+)"/m.exec(String(stdout ?? ''))?.[1];
            resolve(session !== undefined && session !== '0');
        });
    });
    return desktop;
}

/**
 * Runs a handover command in `cwd` and resolves once it has done its part: ended without error, or still running
 * after SETTLE_MS (a terminal that stays open). Rejects with its last line of output when it fails.
 */
export function runHandover(command: string, cwd: string, settle = SETTLE_MS): Promise<void> {
    return new Promise((resolve, reject) => {
        const env = withoutBackendSecrets(process.env);
        // Inherited from the desktop app's backend; with it set, VS Code and other Electron apps start as plain Node
        delete env.ELECTRON_RUN_AS_NODE;
        // Detached keeps a terminal alive through a restart of the backend; on Windows `start` and `code` detach their
        // windows themselves, and a detached child there writes to a console of its own instead of the pipes
        const child = spawn(command, { cwd, env, shell: true, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '';
        const collect = (d: Buffer) => { output = (output + d.toString()).slice(-4000); };
        child.stdout.on('data', collect);
        child.stderr.on('data', collect);
        const timer = setTimeout(() => {
            child.stdout.destroy();
            child.stderr.destroy();
            child.unref();
            resolve();
        }, settle);
        child.once('error', (e) => { clearTimeout(timer); reject(e); });
        // 'close', not 'exit': only then has all of its output arrived
        child.once('close', (code) => {
            clearTimeout(timer);
            if (code === 0) return resolve();
            const last = output.split(/\r?\n/).map((l) => l.trim()).findLast(Boolean);
            reject(new Error(last || t('handover.exitCode', { code: String(code) })));
        });
    });
}

export function handoverJobs(): string {
    return path.join(os.homedir(), '.openfolk', 'handover');
}

/** The desktop app touches this file while it watches the jobs (desktop/handover.js); older versions do not. */
const ALIVE_FILE = 'desktop-app.alive';
const ALIVE_MS = 30_000;

/** Whether a desktop app in the user's session runs the jobs right now. */
export function desktopAppAlive(dir = handoverJobs()): boolean {
    try {
        return Date.now() - fs.statSync(path.join(dir, ALIVE_FILE)).mtimeMs < ALIVE_MS;
    } catch {
        return false;
    }
}

/**
 * Whether a desktop app runs the jobs: its sign of life, or (a version from before it, which runs them all the same)
 * its process in a session with a desktop.
 */
export async function desktopAppRunning(): Promise<boolean> {
    if (desktopAppAlive()) return true;
    if (process.platform !== 'win32') return false;
    return new Promise((resolve) => {
        execFile('tasklist.exe', ['/FI', 'IMAGENAME eq OpenFolk.exe', '/FO', 'CSV', '/NH'], { timeout: 10_000, windowsHide: true }, (_e, stdout) => {
            // "Image","PID","Session","Session#","Memory"
            resolve([...String(stdout ?? '').matchAll(/^"[^"]*","\d+","[^"]*","(\d+)"/gm)].some((m) => m[1] !== '0'));
        });
    });
}

/**
 * A bot's browser as a window in the user's session (bot-browser.ts `launch`): only for a Windows backend without a
 * desktop while the desktop app runs; elsewhere the backend starts it itself. True once the desktop app started it.
 */
export async function launchOnDesktop(exe: string, args: string[]): Promise<boolean> {
    if (process.platform !== 'win32' || await hasDesktop() || !(await desktopAppRunning())) return false;
    const parts = [exe, ...args];
    // cmd.exe reads these itself; paths of the data folder never hold them, else the backend starts the browser
    if (parts.some((a) => /["%^&|<>!\r\n]/.test(a))) return false;
    const command = `start "" ${parts.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`;
    try {
        // longer than the desktop app waits for the command (SETTLE_MS in desktop/handover.js, 10 s, plus its look for jobs)
        await handOverByJob(command, os.homedir(), 15_000);
        return true;
    } catch {
        return false;
    }
}

/** Leaves the command for the desktop app and waits for its answer. */
export async function handOverByJob(command: string, cwd: string, timeout = JOB_TIMEOUT_MS): Promise<void> {
    const dir = handoverJobs();
    fs.mkdirSync(dir, { recursive: true });
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const file = (ext: string) => path.join(dir, `${id}.${ext}`);
    // write completely first, then rename: the desktop app never sees half a file
    fs.writeFileSync(file('tmp'), JSON.stringify({ command, cwd, time: new Date().toISOString() }));
    fs.renameSync(file('tmp'), file('json'));
    const end = Date.now() + timeout;
    while (Date.now() < end) {
        await new Promise((r) => setTimeout(r, 500));
        for (const [ext, ok] of [['done', true], ['failed', false]] as const) {
            if (!fs.existsSync(file(ext))) continue;
            let answer: { message?: string; code?: number } = {};
            try { answer = JSON.parse(fs.readFileSync(file(ext), 'utf8')) as typeof answer; } catch { /* empty */ }
            fs.rmSync(file(ext), { force: true });
            if (!ok) throw new Error(answer.message || (answer.code !== undefined ? t('handover.exitCode', { code: String(answer.code) }) : t('handover.failed')));
            return;
        }
    }
    fs.rmSync(file('json'), { force: true });
    throw new Error(t('handover.noDesktopApp'));
}

/** Opens the session at the machine; resolves with the message for the chat. */
export async function handOver(target: HandoverTarget, folder: string, sessionId: string): Promise<string> {
    const command = handoverCommand(target, folder, sessionId);
    const cwd = path.resolve(folder);
    if (await hasDesktop()) await runHandover(command, cwd);
    else await handOverByJob(command, cwd);
    const ide = target === 'ide' ? handoverIdeName() : target === 'desktop' ? 'Claude Desktop' : null;
    return ide ? t('handover.openedIn', { ide }) : t(target === 'ide' ? 'handover.openedIde' : 'handover.openedTerminal');
}

/** Opens a terminal with Claude Code on this machine, where the user signs in; the backend notices the sign-in itself. */
export async function openSignInTerminal(): Promise<void> {
    const command = signInCommand();
    if (!command) throw new Error(t('handover.unavailable'));
    if (await hasDesktop()) await runHandover(command, os.homedir());
    else await handOverByJob(command, os.homedir());
}

/** The file manager that shows a file on this machine; null in a container, where nobody sees its windows. */
export function revealTarget(): RevealTarget | null {
    if (process.env.OPENFOLK_CONTAINER === '1') return null;
    return ({ win32: 'explorer', darwin: 'finder', linux: 'files' } as const)[process.platform as 'win32' | 'darwin' | 'linux'] ?? null;
}

/**
 * The command that shows `abs` in the file manager: selected in Explorer and Finder, its folder elsewhere (Linux has no
 * common way to select). Null for a path the shell would read itself (cmd.exe expands % even in quotes).
 */
export function revealCommand(abs: string, platform: NodeJS.Platform = process.platform): string | null {
    if (/[\r\n\0]/.test(abs)) return null;
    if (platform === 'win32') return /["%]/.test(abs) ? null : `start "" explorer.exe /select,"${abs}"`;
    const quoted = (p: string) => `'${p.replace(/'/g, `'\\''`)}'`;
    if (platform === 'darwin') return `open -R ${quoted(abs)}`;
    if (platform === 'linux') return `xdg-open ${quoted(path.posix.dirname(abs))}`;
    return null;
}

/** Shows a file in the file manager of the user's desktop: directly, or through the desktop app from session 0. */
export async function revealFile(abs: string): Promise<void> {
    const command = revealTarget() ? revealCommand(abs) : null;
    if (!command) throw new Error(t('files.revealUnavailable'));
    if (await hasDesktop()) await runHandover(command, os.homedir(), 5_000);
    else await handOverByJob(command, os.homedir(), 15_000);
}
