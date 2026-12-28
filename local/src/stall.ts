// Says when the backend stood still. While its thread is busy or waits for a file, it answers no ping and the relay
// drops the machine; the log showed only a reconnect (2026-12-27: 97 s, twice in an hour). A thread of its own watches
// a counter the backend raises and writes how long it stopped, how much of that was computing, and where in the code.

import { Worker } from 'node:worker_threads';

const BEAT_MS = 250;
/** From then on it counts as standing still. */
const STALL_MS = 3000;

/** Starts watching this thread; returns how to end it. Without worker threads the backend runs without it. */
export function watchStalls(stallMs = STALL_MS): () => void {
    const beat = new Int32Array(new SharedArrayBuffer(4));
    const timer = setInterval(() => { Atomics.add(beat, 0, 1); }, BEAT_MS);
    timer.unref();
    let worker: Worker | undefined;
    try {
        worker = new Worker(new URL('./stall-worker.ts', import.meta.url), { workerData: { beat, stallMs }, execArgv: [] });
        worker.on('error', (e) => console.log(`stall: not watching: ${e.message}`));
        worker.unref();
    } catch (e) {
        console.log(`stall: not watching: ${(e as Error).message}`);
    }
    return () => { clearInterval(timer); void worker?.terminate(); };
}
