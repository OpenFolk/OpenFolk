// The thread of stall.ts. It writes to the log's file descriptor itself: console.log of a worker goes through the
// thread that stands still. The place in the code comes from the inspector, which stops the main thread for the moment
// it takes to read its call stack; only function names and lines, no values. A call into the system (reading a file,
// a process waited for) cannot be interrupted, so the stack is the one right after it.

import fs from 'node:fs';
import path from 'node:path';
import { Session, type Debugger } from 'node:inspector';
import { workerData } from 'node:worker_threads';

const { beat, stallMs } = workerData as { beat: Int32Array; stallMs: number };
const POLL_MS = 250;
/** Looks at the stack so often per stall, the pause between them growing: a long one may be many short steps. */
const SAMPLES = 5;
const FRAMES = 8;

const log = (text: string) => {
    try { fs.writeSync(1, `${new Date().toLocaleTimeString('en-GB')} stall: ${text}\n`); } catch { /* no log to write to */ }
};
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };

function where(frames: Debugger.CallFrame[], files: Map<string, string>): string {
    return frames.slice(0, FRAMES).map((f) => `${f.functionName || '(anonymous)'} ${path.basename(f.url || files.get(f.location.scriptId) || '?')}:${f.location.lineNumber + 1}`).join(' < ');
}

let session: Session | null = null;
/** Asks for the main thread's stack; it comes once JavaScript runs there again. */
function sample(): void {
    if (session) return;
    const s = new Session();
    const end = () => {
        if (session !== s) return;
        session = null;
        // Without the debugger the main thread runs on, whatever happened in here
        try { s.disconnect(); } catch { /* not connected */ }
    };
    try {
        s.connectToMainThread();
        session = s;
        // The frames name their script by id only; enabling the debugger lists them all
        const files = new Map<string, string>();
        s.on('Debugger.scriptParsed', (m) => { files.set(m.params.scriptId, m.params.url); });
        s.on('Debugger.paused', (m) => {
            // Back at work before the question got there: that place has nothing to do with it
            const text = Atomics.load(beat, 0) === seen ? where(m.params.callFrames, files) : '';
            end();
            if (text) log(`at ${text}`);
        });
        s.post('Debugger.enable');
        s.post('Debugger.pause');
    } catch (e) {
        end();
        log(`no call stack: ${(e as Error).message}`);
    }
}

let seen = Atomics.load(beat, 0);
let since = performance.now();
let cpu = cpuMs();
let samples = 0;
let last = performance.now();
setInterval(() => {
    const now = performance.now();
    const gap = now - last;
    last = now;
    const current = Atomics.load(beat, 0);
    // This thread did not run either: the computer slept or gave the whole process no time
    if (gap > stallMs) log(`the whole process did not run for ${seconds(gap)} (computer asleep or overloaded)`);
    if (current !== seen) {
        if (samples) log(`over after ${seconds(now - since)}, ${seconds(cpuMs() - cpu)} of it computing`);
        // A pause still waiting must not hit the main thread at its next work
        if (session) { try { session.disconnect(); } catch { /* gone */ } session = null; }
        seen = current;
        since = now;
        cpu = cpuMs();
        samples = 0;
        return;
    }
    // 0 before the first beat: the backend is still starting
    if (!current || gap > stallMs) return;
    if (samples < SAMPLES && now - since >= stallMs * 2 ** samples) {
        if (!samples) log(`the backend has not answered for ${seconds(now - since)}`);
        samples++;
        sample();
    }
}, POLL_MS);
