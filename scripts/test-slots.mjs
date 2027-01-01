// At most a few test files at once on a computer, whoever started them: with several bots testing at the same time (30
// runs on 20 cores, 2026-12-27) the machine stood still, tests timed out and the backend lost its relay. Each runner
// takes a slot per test file and gives it back in between, so a single test gets in between the files of a full suite.
// A slot is an address only one process can listen on: the system frees it when that process dies, no lock file stays.
// While somebody works at the computer there are only two, so that it stays quick under their hands.
//   OPENFOLK_TEST_SLOTS=<n> sets how many, whoever is there; 0 switches the limit off

import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const SLOTS_IN_USE = 2;
const IN_USE_SECONDS = 10 * 60;
/** The desktop app writes its sign of life every 10 seconds; an older one says nothing about now. */
const FRESH_MS = 30_000;
const ALIVE_FILE = path.join(os.homedir(), '.openfolk', 'handover', 'desktop-app.alive');

/**
 * Does somebody work at this computer? Only a process in their session can tell (the bots may run in session 0, and
 * quser shows no idle time at the console), so the desktop app says it (desktop/handover.js: "<pid> <idle seconds>").
 * Without the app, or with one that does not say it yet, nobody counts as there: servers, CI and contributors without
 * the app keep all slots.
 */
export function inUse(file = ALIVE_FILE) {
    try {
        if (Date.now() - fs.statSync(file).mtimeMs > FRESH_MS) return false;
        const idle = /^\d+ (\d+)$/.exec(fs.readFileSync(file, 'utf8').trim());
        return idle !== null && Number(idle[1]) < IN_USE_SECONDS;
    } catch {
        return false;
    }
}

/** Slots of this computer: a quarter of its cores, at least two; a browser test alone keeps several of them busy. */
export function slotCount(env = process.env.OPENFOLK_TEST_SLOTS, cores = os.availableParallelism(), used = inUse()) {
    const set = Number.parseInt(env ?? '', 10);
    if (set >= 0) return set;
    return used ? SLOTS_IN_USE : Math.max(2, Math.floor(cores / 4));
}

// Ports below the range systems hand out by themselves; on Windows named pipes, since it may reserve any port
const address = (/** @type {number} */ n) => (process.platform === 'win32' ? { path: `\\\\.\\pipe\\openfolk-test-slot-${n}` } : { host: '127.0.0.1', port: 28_610 + n });

/** The server that holds slot `n`; null while another process has it. */
function take(/** @type {import('node:net').ListenOptions} */ at) {
    return new Promise((resolve, reject) => {
        const s = net.createServer((c) => c.destroy());
        s.once('error', (e) => (/** @type {NodeJS.ErrnoException} */ (e).code === 'EADDRINUSE' ? resolve(null) : reject(e)));
        s.listen(at, () => { s.unref(); resolve(s); });
    });
}

/**
 * Waits for a free slot; the function returned gives it back. The number is asked again in every round: it changes when
 * somebody sits down or leaves. Slots above a lowered number run to their end and are not taken again.
 */
export async function testSlot(slots = () => slotCount(), addressOf = address) {
    for (let told = false; ; told = true) {
        const count = slots();
        if (!count) return async () => undefined;
        for (let n = 0; n < count; n++) {
            let server;
            try {
                server = await take(addressOf(n));
            } catch (e) {
                // Listening is not possible here at all (a sandbox): better without the limit than no tests
                console.error(`test slots: ${/** @type {Error} */ (e).message}, running without the limit`);
                return async () => undefined;
            }
            if (server) return () => new Promise((resolve) => { server.close(() => resolve(undefined)); });
        }
        if (!told) console.error(`waiting for a free test slot (at most ${count} test files at once on this computer now)`);
        await new Promise((r) => { setTimeout(r, 150 + Math.random() * 200); });
    }
}
