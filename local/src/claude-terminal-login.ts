// The terminal of the sign-in in the app (frame "claude_terminal"): Claude's sign-in with the subscription on a server
// whose browser claude.ai's check turns away. The backend runs Anthropic's CLI (`claude auth login --claudeai`) as the
// container's terminal would (`openfolk-login`); the app shows its output and sends the line the user types, the code
// from Anthropic's page, into the CLI's input. Decided by the user on 2026-12-22, knowingly against the line drawn in
// engine-login.ts: the code passes through OpenFolk here, end-to-end encrypted like every frame, and only as far as a
// terminal would carry it. Never log a line typed, never keep it, never put it into the output sent back.

import { spawn, type ChildProcess } from 'node:child_process';
import { claudeEnv } from './engine-home.ts';
import { claudeBinary } from './handover.ts';
import { t } from './i18n.ts';

/** What the app shows: the CLI's output so far, and whether it still runs. */
export type TerminalReport = { state: 'running' | 'done' | 'failed'; output: string };

/** Anthropic's code is valid for a few minutes; the CLI may wait longer, this is the backstop. */
const TIMEOUT_MS = 16 * 60_000;
const OUTPUT_MAX = 8000;

/** Colors, cursor moves and window titles out; a carriage return without a line feed starts the line over. */
export function plainOutput(text: string): string {
    // eslint-disable-next-line no-control-regex
    const stripped = text.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\x1b[@-_]/g, '');
    // eslint-disable-next-line no-control-regex
    return stripped.split('\n').map((line) => line.split('\r').findLast(Boolean) ?? '').join('\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
}

let current: { child: ChildProcess; output: string } | null = null;

/**
 * Starts the sign-in anew (a second tap, a second device: the running one ends). `report` gets the output with every
 * piece of it, then the outcome. `cmd` stands in for the CLI in tests.
 */
export function startTerminalLogin(report: (r: TerminalReport) => void, cmd = (): [string, string[]] => [claudeBinary(), ['auth', 'login', '--claudeai']]): void {
    stopTerminalLogin();
    const [file, args] = cmd();
    // BROWSER: no browser in the virtual display of the container, the CLI prints the link instead
    const child = spawn(file, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...claudeEnv('subscription'), BROWSER: 'true' } });
    const entry = { child, output: '' };
    current = entry;
    let raw = '';
    const read = (chunk: Buffer) => {
        raw = (raw + chunk.toString()).slice(-OUTPUT_MAX * 2);
        entry.output = plainOutput(raw).slice(-OUTPUT_MAX);
        if (current === entry) report({ state: 'running', output: entry.output });
    };
    child.stdout!.on('data', read);
    child.stderr!.on('data', read);
    child.stdin!.on('error', () => undefined);
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    timer.unref();
    let ended = false;
    const end = (state: 'done' | 'failed', note = '') => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        if (current !== entry) return;
        current = null;
        report({ state, output: note ? `${entry.output}${entry.output.endsWith('\n') || !entry.output ? '' : '\n'}${note}` : entry.output });
    };
    child.on('error', (e) => end('failed', `${e.message}\n${t('engine.terminalLoginFailed')}`));
    child.on('close', (code) => end(code === 0 ? 'done' : 'failed'));
    report({ state: 'running', output: '' });
}

/** Sends a line the user typed into the running sign-in; false without one. */
export function terminalLoginInput(text: string): boolean {
    if (!current?.child.stdin?.writable) return false;
    current.child.stdin.write(`${text.replace(/[\r\n]/g, '').trim()}\n`);
    return true;
}

/** Ends the running sign-in without an outcome (the user closed it, the backend stops). */
export function stopTerminalLogin(): void {
    if (!current) return;
    const { child } = current;
    current = null;
    child.kill();
}

/** Whether a sign-in runs, and its output: a device that opens the card later sees the same. */
export function terminalLoginState(): TerminalReport | null {
    return current ? { state: 'running', output: current.output } : null;
}
