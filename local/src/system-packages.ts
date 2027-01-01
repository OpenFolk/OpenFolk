// Node.js with npm and Python for a machine that has neither, installed by the setup buttons with the system's own
// package manager (decided by the user on 2026-12-30): winget on Windows, Homebrew on macOS. The desktop app runs on
// Electron's Node and brings no npm, so the browser automation could not be set up on a new computer, and the voice
// messages stopped at the missing Python. On Linux the package managers want root, and a Mac may have no Homebrew: there
// the setup ends in 'no_manager' and the app says what to install by hand.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NodeSetup } from '../../shared/protocol.ts';

export type SystemPackage = 'node' | 'python';
/** Runs a command to its end; `missing`: there is no such program. */
export type Run = (file: string, args: string[]) => Promise<{ ok: boolean; out: string; missing?: boolean }>;

const INSTALL_TIMEOUT_MS = 15 * 60_000;
const WINGET: Record<SystemPackage, string[]> = {
    // the installer of Node.js is for the whole computer: Windows asks for permission on its screen
    node: ['--id', 'OpenJS.NodeJS.LTS'],
    python: ['--id', 'Python.Python.3.12', '--scope', 'user'],
};
const BREW: Record<SystemPackage, string> = { node: 'node', python: 'python@3.12' };

const win = process.platform === 'win32';
/** Where winget puts Python for this user; its `python` on the PATH may be the Store's alias, so it is called by path. */
export const wingetPython = (): string => path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'Python', 'Python312', 'python.exe');

/** Where the package managers put npm: a process started before the installation, or from the Dock, has no PATH to it. */
const npmDirs = (): string[] => (win ? [path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'nodejs')] : ['/opt/homebrew/bin', '/usr/local/bin']);

const holds = (dir: string, file: string): boolean => fs.existsSync(path.join(dir, file));

/**
 * Whether npm is on this machine. Found outside the PATH, its folder is added at the PATH's end: the browser
 * automation and the sessions started from now on (the bots' own npm) find it without a restart of the backend.
 */
export function hasNpm(): boolean {
    const npm = win ? 'npm.cmd' : 'npm';
    const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
    if (dirs.some((d) => holds(d, npm))) return true;
    const found = npmDirs().find((d) => holds(d, npm));
    if (!found) return false;
    process.env.PATH = [...dirs, found].join(path.delimiter);
    return true;
}

/** The command that installs a package on this system; null where OpenFolk cannot do it. */
export function installCommand(name: SystemPackage, platform: NodeJS.Platform = process.platform, exists: (file: string) => boolean = fs.existsSync): [string, string[]] | null {
    if (platform === 'win32') {
        return ['winget', ['install', ...WINGET[name], '--exact', '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity']];
    }
    if (platform !== 'darwin') return null;
    const brew = ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'].find(exists);
    return brew ? [brew, ['install', BREW[name]]] : null;
}

const runCommand: Run = (file, args) => new Promise((resolve) => {
    let out = '';
    const child = spawn(file, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const keep = (d: Buffer) => { out = (out + d.toString()).slice(-4000); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const timer = setTimeout(() => child.kill(), INSTALL_TIMEOUT_MS);
    child.on('error', (e: NodeJS.ErrnoException) => { clearTimeout(timer); resolve({ ok: false, out: e.message, missing: e.code === 'ENOENT' }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, out: out.trim() || `exit code ${code}` }); });
});

/** The last line with words in it: winget draws its progress bar into the output. */
const lastLine = (text: string): string => text.split(/[\r\n]+/).map((l) => l.trim()).findLast((l) => /\p{L}{2}/u.test(l))?.slice(0, 300) ?? '';

/** One installation at a time: Windows Installer refuses a second one that runs beside it. */
let queue: Promise<unknown> = Promise.resolve();

/** Installs a package; answers '' or why not ('no_manager' or the last line of the output). */
export function installPackage(name: SystemPackage, run: Run = runCommand): Promise<string> {
    const job = queue.then(async () => {
        const command = installCommand(name);
        if (!command) return 'no_manager';
        const log = (text: string) => console.log(`${new Date().toTimeString().slice(0, 8)} system packages: ${text}`);
        log(`${command[0]} ${command[1].join(' ')}`);
        const r = await run(...command);
        if (r.ok) return '';
        const reason = r.missing ? 'no_manager' : lastLine(r.out) || 'failed';
        log(`${name}: ${reason}`);
        return reason;
    });
    queue = job.catch(() => undefined);
    return job;
}

let installing: Promise<boolean> | null = null;
/** The last setup's error, until the next try; a restart forgets it. */
let failure = '';

export function nodeStatus(): NodeSetup {
    if (installing) return { state: 'installing' };
    if (hasNpm()) return { state: 'ready' };
    return failure ? { state: 'failed', detail: failure } : { state: 'missing' };
}

/** Brings npm to the machine unless it is there; whoever asks meanwhile waits for the same installation. */
export function setupNode(report: () => void, run?: Run): Promise<boolean> {
    if (installing) return installing;
    if (hasNpm()) { report(); return Promise.resolve(true); }
    failure = '';
    installing = installPackage('node', run).catch((e: Error) => e.message).then((error) => {
        // what counts is npm being there: winget also reports a package it finds installed as an error
        const there = hasNpm();
        failure = there ? '' : error || 'npm';
        installing = null;
        report();
        return there;
    });
    report();
    return installing;
}
