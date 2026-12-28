// Signs this machine in to an engine from the web app, without a terminal on this machine. Codex and Copilot know a
// device-code flow (a link and a code to enter there, on any device); that is what makes the sign-in possible for a
// backend in a container or on a computer out of reach.
//
// Claude Code has no device code. `claude auth login` opens the browser on this machine and waits on localhost for
// Anthropic's redirect, so the sign-in completes in Anthropic's own flow and nothing here sees a code or a token.
// That is on purpose: Anthropic does not allow third-party apps to offer the claude.ai login or to collect, store or
// pass on its codes and tokens (code.claude.com/docs/en/legal-and-compliance). Never show the CLI's fallback link
// with its pasted code, never write to its stdin, never run `claude setup-token` for the user. The one exception, a
// decision of the user's: the terminal of the sign-in on a server (claude-terminal-login.ts), which carries the code
// the user pastes into the CLI as a terminal would.

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { copilotBinary } from './acp.ts';
import { codexBinary, codexEnv } from './codex.ts';
import { claudeEnv, engineEnv } from './engine-home.ts';
import { fetchable, fetchEngine } from './engine-install.ts';
import { claudeBinary } from './handover.ts';
import { t } from './i18n.ts';
import { currentAccount } from './store.ts';
import type { DeviceLoginEngine } from '../../shared/protocol.ts';

type Outcome = { state: 'done' } | { state: 'failed'; message: string };
/** A device code to enter, then the outcome; before it the download of an engine that is not on the machine yet. */
export type LoginReport = { state: 'fetching'; percent: number } | { state: 'code'; url: string; code: string } | Outcome;
/** Claude's browser is open, then the outcome. */
export type ClaudeLoginReport = { state: 'browser' } | Outcome;

/** A device code is valid for 15 minutes at both providers; the CLI gives up then too, this is the backstop. */
const LOGIN_TIMEOUT_MS = 16 * 60_000;

// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, '');

/** The link and the code in the CLI's output (colors removed); null until both are there. */
export function parseDeviceCode(text: string): { url: string; code: string } | null {
    const url = /https:\/\/[^\s'"<>]+/.exec(plain(text))?.[0];
    const code = /\b[A-Z0-9]{4}-[A-Z0-9]{4,5}\b/.exec(plain(text))?.[0];
    return url && code ? { url, code } : null;
}

type Command = [string, string[]];

function command(engine: DeviceLoginEngine): Command {
    return engine === 'codex' ? [codexBinary(), ['login', '--device-auth']] : [copilotBinary(), ['login', '--device-code']];
}

/** By account and engine: two accounts sign in to Codex at the same time, each into its own folder. */
const running = new Map<string, { process: ChildProcess; prompt: LoginReport | ClaudeLoginReport | null }>();

/**
 * Runs a sign-in CLI under `key`. `prompt` turns its output so far into what the user has to do (once); the outcome
 * follows. A process replaced under the same key ends silently.
 */
function run<P extends LoginReport | ClaudeLoginReport>(key: string, [file, args]: Command, env: NodeJS.ProcessEnv,
    report: (r: P | Outcome) => void, prompt: (output: string) => P | null): ChildProcess {
    const child = spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env });
    const entry = { process: child, prompt: null as P | null };
    running.set(key, entry);
    let output = '';
    const read = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-8000);
        if (entry.prompt) return;
        entry.prompt = prompt(output);
        if (entry.prompt) report(entry.prompt);
    };
    child.stdout!.on('data', read);
    child.stderr!.on('data', read);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, LOGIN_TIMEOUT_MS);
    timer.unref();
    let ended = false;
    const end = (r: Outcome) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        if (running.get(key) !== entry) return;
        running.delete(key);
        report(r);
    };
    child.on('error', (e) => end({ state: 'failed', message: e.message }));
    child.on('close', (code) => {
        // The last line that says something; Claude's "Paste code here if prompted >" says nothing to the user
        const last = plain(output).split(/\r?\n/).map((l) => l.trim()).findLast((l) => l && !l.endsWith('>')) ?? '';
        end(code === 0 ? { state: 'done' } : { state: 'failed', message: timedOut ? t('engine.loginTimeout') : last || `exit code ${code}` });
    });
    return child;
}

/** Sign-ins waiting for their engine's download, by account and engine. */
const fetching = new Set<string>();

/** Codex only: whether its login is there already (a machine that used the Codex CLI or app before). */
function signedIn(engine: DeviceLoginEngine, file: string, env: NodeJS.ProcessEnv): Promise<boolean> {
    if (engine !== 'codex') return Promise.resolve(false);
    return new Promise((resolve) => execFile(file, ['login', 'status'], { env, timeout: 20_000, windowsHide: true }, (e) => resolve(!e)));
}

/**
 * Starts the sign-in, or reports the code of the one already running (a second click, a second device). `report`
 * gets the code once it is printed, then the outcome. An engine that is not on the machine (the desktop app leaves
 * Codex and Copilot out of its installer) is fetched first with `fetch`, null = it cannot be: `report` gets the
 * progress, and no code is asked for when the engine then finds its login already there.
 */
export function startDeviceLogin(engine: DeviceLoginEngine, report: (r: LoginReport) => void, cmd = command,
    fetch: ((engine: DeviceLoginEngine, onProgress: (percent: number) => void) => Promise<void>) | null = fetchable(engine) ? fetchEngine : null): void {
    const key = `${currentAccount()}:${engine}`;
    const current = running.get(key);
    if (current) {
        if (current.prompt) report(current.prompt as LoginReport);
        return;
    }
    if (fetching.has(key)) return;
    // the account's environment, taken before anything is awaited
    const env = engineEnv({ ...process.env });
    const start = (line: Command) => run<LoginReport>(key, line, env, report, (output) => {
        const found = parseDeviceCode(output);
        return found && { state: 'code', ...found };
    });
    const failed = (e: unknown) => report({ state: 'failed', message: (e as Error).message });
    try {
        start(cmd(engine));
    } catch (e) {
        if (!fetch) return failed(e);
        fetching.add(key);
        fetch(engine, (percent) => report({ state: 'fetching', percent })).then(async () => {
            const line = cmd(engine);
            if (await signedIn(engine, line[0], env)) report({ state: 'done' });
            else start(line);
        }).catch(failed).finally(() => fetching.delete(key));
    }
}

/**
 * Signs a further ChatGPT sign-in in to Codex (codex-signins.ts) in its own folder `home`: the code, then the outcome.
 * One at a time per account; a second call reports the running one's code.
 */
export function startCodexHomeLogin(home: string, report: (r: LoginReport) => void, cmd = command): void {
    const key = `${currentAccount()}:codex-signin`;
    const current = running.get(key);
    if (current) {
        if (current.prompt) report(current.prompt as LoginReport);
        return;
    }
    try {
        run<LoginReport>(key, cmd('codex'), { ...codexEnv(process.env, false), CODEX_HOME: home }, report, (output) => {
            const found = parseDeviceCode(output);
            return found && { state: 'code', ...found };
        });
    } catch (e) {
        report({ state: 'failed', message: (e as Error).message });
    }
}

/** Ends the running sign-in of a further Codex sign-in of an account, without an outcome. */
export function stopCodexHomeLogin(account = currentAccount()): void {
    const key = `${account}:codex-signin`;
    const current = running.get(key);
    if (!current) return;
    running.delete(key);
    current.process.kill();
}

/**
 * Signs the machine's owner in to Claude Code with the subscription: `browser` once the CLI runs (it has opened the
 * browser here), then the outcome. A second click starts over, for a browser tab closed too early.
 */
export function startClaudeLogin(report: (r: ClaudeLoginReport) => void, cmd = (): Command => [claudeBinary(), ['auth', 'login', '--claudeai']],
    extraEnv: NodeJS.ProcessEnv = {}): void {
    const key = `${currentAccount()}:claude`;
    const current = running.get(key);
    if (current) {
        running.delete(key);
        current.process.kill();
    }
    const child = run<ClaudeLoginReport>(key, cmd(), { ...claudeEnv('subscription'), ...extraEnv }, report, () => null);
    child.once('spawn', () => {
        if (running.get(key)?.process !== child) return;
        running.get(key)!.prompt = { state: 'browser' };
        report({ state: 'browser' });
    });
}

/**
 * Whether Claude Code holds a claude.ai login of the current account, and whose (`claude auth status`, which only
 * reads). The app's setup step asks it, since the sign-in in the browser does not always report back: a redirect to
 * localhost that a VPN or an extension swallowed, a login made in a terminal meanwhile or before OpenFolk was installed.
 */
export function claudeLoginStatus(file = claudeBinary()): Promise<{ signedIn: boolean; email: string; /** when the login ends (ISO), from CLIs that tell */ expiresAt?: string }> {
    return new Promise((resolve) => execFile(file, ['auth', 'status'], { env: claudeEnv('subscription'), timeout: 20_000, windowsHide: true }, (_e, out) => {
        try {
            const s = JSON.parse(String(out)) as { loggedIn?: boolean; authMethod?: string; email?: string; loginExpiresAt?: unknown };
            const signedIn = s.loggedIn === true && s.authMethod === 'claude.ai';
            const ends = typeof s.loginExpiresAt === 'string' ? Date.parse(s.loginExpiresAt) : NaN;
            resolve({ signedIn, email: s.email ?? '', ...(signedIn && !Number.isNaN(ends) ? { expiresAt: new Date(ends).toISOString() } : {}) });
        } catch {
            resolve({ signedIn: false, email: '' });
        }
    }));
}

/** Days before the end of a Claude sign-in at which the user is told, each once (#131). */
const EXPIRY_STAGES = [1, 3, 7];

/**
 * Whether to tell the user now that the sign-in ends: the whole days left, or null. `told` is what was kept of the last
 * time; a new sign-in has another end and starts over. An ended one is not announced: the failed turn says that.
 */
export function expiryNotice(expiresAt: string, told: { expiresAt: string; stage: number } | null, now = Date.now()): { days: number; stage: number } | null {
    const days = Math.ceil((Date.parse(expiresAt) - now) / 86_400_000);
    const stage = days > 0 ? EXPIRY_STAGES.find((s) => days <= s) : undefined;
    if (!stage || (told?.expiresAt === expiresAt && told.stage <= stage)) return null;
    return { days, stage };
}

/** Ends a running Claude sign-in of the current account without an outcome (its browser view was given up). */
export function stopClaudeLogin(): void {
    const key = `${currentAccount()}:claude`;
    const current = running.get(key);
    if (!current) return;
    running.delete(key);
    current.process.kill();
}

/** Ends running sign-ins (backend stops). */
export function stopDeviceLogins(): void {
    for (const { process } of running.values()) process.kill();
}
