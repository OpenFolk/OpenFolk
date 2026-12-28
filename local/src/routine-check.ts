// A routine's check: a command that runs in the bot's folder before the run, without a model and without tokens. It
// decides whether the run is needed: exit 0 = yes, its output goes into the prompt; exit 1 = nothing to do, the run is
// skipped; anything else (other code, timeout, not startable) = an error, no run either. Only the user sets the
// command (routine editor), or a bot with set_routine after the user approved the command on a card.

import { spawn } from 'node:child_process';
import { runBelow } from './priority.ts';

export type CheckResult = { run: true; output: string } | { run: false; output: string } | { error: string };

/** At most this much of the command's output goes into the prompt or the run's note. */
export const CHECK_OUTPUT_MAX = 16_000;
export const CHECK_TIMEOUT_MS = 5 * 60_000;

/** `env`: the bot's environment (its vault and folder .env, as for its runs); without it the backend's own. */
export function runCheck(command: string, cwd: string, timeoutMs = CHECK_TIMEOUT_MS, env?: NodeJS.ProcessEnv): Promise<CheckResult> {
    return new Promise((resolve) => {
        let out = '';
        let err = '';
        let done = false;
        const finish = (r: CheckResult) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(r);
        };
        let child;
        try {
            child = spawn(command, { cwd, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...(env ? { env } : {}) });
            runBelow(child.pid);
        } catch (e) {
            finish({ error: (e as Error).message });
            return;
        }
        const take = (acc: string, chunk: Buffer) => (acc.length < CHECK_OUTPUT_MAX ? (acc + chunk.toString('utf8')).slice(0, CHECK_OUTPUT_MAX) : acc);
        child.stdout.on('data', (c: Buffer) => { out = take(out, c); });
        child.stderr.on('data', (c: Buffer) => { err = take(err, c); });
        const timer = setTimeout(() => {
            child.kill();
            finish({ error: `check timed out after ${Math.round(timeoutMs / 1000)} s` });
        }, timeoutMs);
        child.on('error', (e) => finish({ error: e.message }));
        child.on('close', (code) => {
            const output = out.trim();
            if (code === 0) finish({ run: true, output });
            else if (code === 1) finish({ run: false, output });
            else finish({ error: `check exited with ${code ?? 'a signal'}${err.trim() ? `: ${err.trim().slice(0, 400)}` : output ? `: ${output.slice(0, 400)}` : ''}` });
        });
    });
}
