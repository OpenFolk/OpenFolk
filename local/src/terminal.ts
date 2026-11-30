// The terminal of the column next to the chat (webapp/js/terminal.js, wish of the user, 2026-11-30): one command at a
// time in a bot's folder, run by the machine's shell (PowerShell on Windows, the login shell or sh elsewhere), its
// output streamed back. No pseudo terminal (that would need a native module): no input to a running command, no
// colors; a `cd` carries over to the next command because the shell writes where it ended into a file of its own.

import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

/** Longest a command may run before it is stopped; a forgotten dev server must not run for days. */
export const TERMINAL_MAX_MS = 30 * 60_000;
/** Output beyond this is dropped; the end says so. */
export const TERMINAL_MAX_OUTPUT = 2 * 1024 * 1024;
/** How often output goes out while a command runs. */
const FLUSH_MS = 80;
/** A line without its end goes out after this long (a prompt, a progress dot). */
const PARTIAL_MS = 600;

/**
 * Without a terminal, programs leave their colors out; these ask them for colors anyway (chalk and most Node tools,
 * npm, git, BSD-style tools). The web app turns the escape codes into colored text.
 */
const COLOR_ENV: NodeJS.ProcessEnv = {
    FORCE_COLOR: '1', CLICOLOR_FORCE: '1', npm_config_color: 'always',
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'color.ui', GIT_CONFIG_VALUE_0: 'always',
};

/** The environment with COLOR_ENV; git's keys only where the machine sets no git config through the environment itself. */
function colored(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    const out = { ...env, ...COLOR_ENV };
    if (env.GIT_CONFIG_COUNT) {
        for (const k of ['GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0']) out[k] = env[k];
    }
    return out;
}

export interface TerminalDone {
    /** Exit code; null when stopped or killed. */
    code: number | null;
    /** Where the shell ended (after a cd), else where it started. */
    cwd: string;
    stopped?: boolean;
    truncated?: boolean;
    error?: string;
}

export interface TerminalRun {
    stop(): void;
}

const quotePs = (s: string) => `'${s.replace(/'/g, "''")}'`;
const quoteSh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** The shell and its arguments for one command that writes its final folder to `cwdFile`. */
function shellFor(command: string, cwdFile: string): { file: string; args: string[] } {
    if (process.platform === 'win32') {
        const script = [
            "$ProgressPreference = 'SilentlyContinue'",
            '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
            '$OutputEncoding = [Text.Encoding]::UTF8',
            command,
            '$__ofOk = $?; $__ofCode = $LASTEXITCODE',
            `[IO.File]::WriteAllText(${quotePs(cwdFile)}, (Get-Location).ProviderPath)`,
            'if ($__ofCode) { exit $__ofCode } elseif (-not $__ofOk) { exit 1 }',
        ].join('\n');
        // encoded: no quoting of the user's command through cmd.exe and Windows' argument rules
        return { file: 'powershell.exe', args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')] };
    }
    const shell = process.env.SHELL && /\/(bash|zsh|sh)$/.test(process.env.SHELL) ? process.env.SHELL : '/bin/sh';
    return { file: shell, args: ['-c', `${command}\n__of_s=$?\npwd > ${quoteSh(cwdFile)}\nexit $__of_s`] };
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

/**
 * Runs one command in `cwd` (the bot's folder if that is gone). `onOutput` gets stdout and stderr together, in whole
 * lines where it can, each piece through `redact`; `onDone` comes exactly once.
 */
export function runTerminal(opts: {
    command: string;
    cwd: string;
    folder: string;
    env: NodeJS.ProcessEnv;
    redact?: (text: string) => string;
    onOutput: (text: string) => void;
    onDone: (done: TerminalDone) => void;
    maxMs?: number;
}): TerminalRun {
    const redact = opts.redact ?? ((s: string) => s);
    const start = isDir(opts.cwd) ? opts.cwd : opts.folder;
    const cwdFile = path.join(os.tmpdir(), `openfolk-cwd-${crypto.randomBytes(6).toString('hex')}`);
    const { file, args } = shellFor(opts.command, cwdFile);
    let pending = '';
    let pendingSince = 0;
    let sent = 0;
    let truncated = false;
    let stopped = false;
    let finished = false;

    const flush = (all: boolean) => {
        if (!pending) return;
        const cut = all || Date.now() - pendingSince >= PARTIAL_MS ? pending.length : pending.lastIndexOf('\n') + 1;
        if (!cut) return;
        let piece = pending.slice(0, cut);
        pending = pending.slice(cut);
        pendingSince = pending ? Date.now() : 0;
        if (sent + piece.length > TERMINAL_MAX_OUTPUT) {
            piece = piece.slice(0, Math.max(0, TERMINAL_MAX_OUTPUT - sent));
            truncated = true;
        }
        sent += piece.length;
        if (piece) opts.onOutput(redact(piece));
    };

    const finish = (done: Omit<TerminalDone, 'cwd'>) => {
        if (finished) return;
        finished = true;
        clearInterval(timer);
        clearTimeout(limit);
        flush(true);
        let cwd = start;
        try {
            const written = fs.readFileSync(cwdFile, 'utf8').trim();
            if (written && isDir(written)) cwd = written;
            fs.rmSync(cwdFile, { force: true });
        } catch {
            // the command ended the shell itself (exit) or failed to parse: the folder stays
        }
        opts.onDone({ ...done, cwd, ...(stopped ? { stopped: true } : {}), ...(truncated ? { truncated: true } : {}) });
    };

    let child: ChildProcess;
    try {
        child = spawn(file, args, { cwd: start, env: colored(opts.env), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    } catch (e) {
        queueMicrotask(() => finish({ code: null, error: (e as Error).message }));
        return { stop() {} };
    }
    const take = (decoder: StringDecoder) => (chunk: Buffer) => {
        if (truncated) return;
        if (!pending) pendingSince = Date.now();
        pending += decoder.write(chunk);
    };
    child.stdout?.on('data', take(new StringDecoder('utf8')));
    child.stderr?.on('data', take(new StringDecoder('utf8')));
    const timer = setInterval(() => flush(false), FLUSH_MS);
    const limit = setTimeout(() => { stopped = true; killTree(child); }, opts.maxMs ?? TERMINAL_MAX_MS);
    child.on('error', (e) => finish({ code: null, error: e.message }));
    child.on('close', (code) => finish({ code: stopped ? null : code }));
    return {
        stop() {
            if (finished) return;
            stopped = true;
            killTree(child);
        },
    };
}

function isDir(p: string): boolean {
    try {
        return Boolean(p) && path.isAbsolute(p) && fs.statSync(p).isDirectory();
    } catch {
        return false;
    }
}

/** The saved commands of the shared settings: trimmed, without doubles and empties, at most TERMINAL_COMMANDS_MAX. */
export function cleanCommands(list: unknown[], max: number, maxLength: number): string[] {
    const out: string[] = [];
    for (const x of list) {
        if (typeof x !== 'string') continue;
        const c = x.trim().slice(0, maxLength);
        if (c && !out.includes(c)) out.push(c);
        if (out.length >= max) break;
    }
    return out;
}
