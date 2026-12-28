// At most a few test files at once on a computer, whoever started them: with several bots testing at the same time (30
// runs on 20 cores, 2026-12-27) the machine stood still, tests timed out and the backend lost its relay. Each runner
// takes a slot per test file and gives it back in between, so a single test gets in between the files of a full suite.
// A slot is an address only one process can listen on: the system frees it when that process dies, no lock file stays.
//   OPENFOLK_TEST_SLOTS=<n> sets how many, 0 switches the limit off

import net from 'node:net';
import os from 'node:os';

/** Slots of this computer: a quarter of its cores, at least two; a browser test alone keeps several of them busy. */
export function slotCount(env = process.env.OPENFOLK_TEST_SLOTS, cores = os.availableParallelism()) {
    const set = Number.parseInt(env ?? '', 10);
    return set >= 0 ? set : Math.max(2, Math.floor(cores / 4));
}

// Ports below the range systems hand out by themselves; on Windows named pipes, since it may reserve any port
const address = (/** @type {number} */ n) => (process.platform === 'win32' ? { path: `\\\\.\\pipe\\openfolk-test-slot-${n}` } : { host: '127.0.0.1', port: 28_610 + n });

/** The server that holds slot `n`; null while another process has it. */
function take(/** @type {number} */ n) {
    return new Promise((resolve, reject) => {
        const s = net.createServer((c) => c.destroy());
        s.once('error', (e) => (/** @type {NodeJS.ErrnoException} */ (e).code === 'EADDRINUSE' ? resolve(null) : reject(e)));
        s.listen(address(n), () => { s.unref(); resolve(s); });
    });
}

/** Waits for a free slot; the function returned gives it back. */
export async function testSlot(count = slotCount()) {
    if (!count) return async () => undefined;
    for (let told = false; ; told = true) {
        for (let n = 0; n < count; n++) {
            let server;
            try {
                server = await take(n);
            } catch (e) {
                // Listening is not possible here at all (a sandbox): better without the limit than no tests
                console.error(`test slots: ${/** @type {Error} */ (e).message}, running without the limit`);
                return async () => undefined;
            }
            if (server) return () => new Promise((resolve) => { server.close(() => resolve(undefined)); });
        }
        if (!told) console.error(`waiting for a free test slot (${count} test files run on this computer already)`);
        await new Promise((r) => { setTimeout(r, 150 + Math.random() * 200); });
    }
}
