// The backend before its bots when the computer is busy. Windows starts a scheduled task below normal, and everything
// it starts inherits that: with a bot's test suites on every core the backend no longer answered the relay's pings and
// the machine went offline (2026-12-27). So the backend runs at normal priority and the agents below it; what they
// start inherits theirs. Git, speech recognition and the like stay at the backend's.

import { subscribe } from 'node:diagnostics_channel';
import os from 'node:os';
import path from 'node:path';
import type { ChildProcess } from 'node:child_process';

const { PRIORITY_NORMAL, PRIORITY_BELOW_NORMAL } = os.constants.priority;

/** Puts a process just started below the backend; one that is gone already or not ours to change stays as it is. */
export function runBelow(pid: number | undefined): void {
    if (!pid) return;
    try {
        if (os.getPriority(pid) < PRIORITY_BELOW_NORMAL) os.setPriority(pid, PRIORITY_BELOW_NORMAL);
    } catch {
        // ended meanwhile
    }
}

/**
 * At the start of the backend: normal priority for itself, below it for every Claude Code process. The Agent SDK
 * starts those and hands out no pid; a spawn function of our own (spawnClaudeCodeProcess) would lose the stderr its
 * error messages are made of, so Node's own channel for new processes tells of them.
 */
export function backendFirst(): void {
    try {
        if (os.getPriority() > PRIORITY_NORMAL) os.setPriority(PRIORITY_NORMAL);
    } catch {
        // Linux and macOS: only root may raise a priority that was lowered on purpose
    }
    subscribe('child_process', (message) => {
        const child = (message as { process: ChildProcess }).process;
        child.once('spawn', () => {
            if (/^claude(\.exe)?$/i.test(path.basename(child.spawnfile))) runBelow(child.pid);
        });
    });
}
