// Joins this machine to an existing OpenFolk with the invitation from the app (Settings, Machines, "Add machine"):
// redeems the one-time token at the relay for an agent token of this machine's own, and writes RELAY_URL, AGENT_TOKEN
// and the end-to-end key from the link into the .env. The web push keys come from the other machines on the first
// start (encrypted), see local/src/join.ts. Prints names, never values.
//
// A setup link (`#setup=`, from an admin's "Set up a person") joins the same way, but the machine is then bound to the
// account the link was made for: it serves that account only. The relay may give it another name than the computer's
// (one of the admin's machines has it already), which goes into the .env as MACHINE_NAME.
//
//   npm run join -- "<link from the app>"
//
//   node local/tools/join.mjs --from-env      the link in JOIN_LINK, once (a container's first start)
//
// OPENFOLK_JSON=1: one line of JSON instead of text, {"ok":true,"machine":…} or {"ok":false,"error":<code>,"message":…};
// the desktop app runs it that way and says the outcome in its own language.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { machineName } from '../src/machine-name.ts';
import { dataDir, envFile, parse, set, values } from './env.mjs';

const json = process.env.OPENFOLK_JSON === '1';

/** Reports a failure; returns the exit code. */
function fail(error, message, code = 1) {
    if (json) console.log(JSON.stringify({ ok: false, error, message }));
    else console.error(message);
    return code;
}

/**
 * Whether a file can be written (an existing one opened for writing, unchanged; a new one by a probe beside it), so the
 * single-use link is not spent on a machine that cannot keep what it gets (#102).
 */
export function canWrite(file) {
    try {
        if (fs.existsSync(file)) {
            fs.closeSync(fs.openSync(file, 'r+'));
            return true;
        }
        const dir = path.dirname(file);
        fs.mkdirSync(dir, { recursive: true });
        const probe = path.join(dir, `.openfolk-write-${process.pid}`);
        fs.writeFileSync(probe, '');
        fs.rmSync(probe);
        return true;
    } catch {
        return false;
    }
}

/** Redeems the invitation and writes the .env; returns the exit code. */
async function join(raw) {
    if (!raw) return fail('usage', 'Usage: npm run join -- "<link from the app>"   (Settings, Machines, "Add machine")', 2);
    let link;
    try {
        // Also the whole command from "Add machine" pasted into the desktop app's setup: npm run join -- "<link>"
        link = new URL(raw.match(/https?:\/\/[^\s"'“”]+/)?.[0] ?? raw.trim());
    } catch {
        return fail('not_a_link', 'That is not a link. Copy the whole command from the app.', 2);
    }
    const params = new URLSearchParams(link.hash.slice(1));
    const setup = params.get('setup') ?? '';
    const token = params.get('join') ?? setup;
    const key = params.get('e2e') ?? '';
    if (!token) return fail('no_invitation', 'The link has no invitation in it. Create a new one in the app: Settings, Machines, "Add machine".', 2);
    const base = link.origin;
    if (base.startsWith('http:') && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(base)) {
        return fail('https', 'The relay needs HTTPS (the token travels in this request).', 2);
    }

    // The name the backend will use (config.ts): MACHINE_NAME, otherwise the computer name
    const v = values();
    // Before the link is spent: the .env and the data folder must take what the relay gives (in a container the .env
    // is often mounted read-only from the host)
    const dir = dataDir(v);
    const blocked = [envFile, path.join(dir, 'join-pending.json')].filter((f) => !canWrite(f));
    if (blocked.length) {
        return fail('not_writable', `Cannot write ${blocked.join(' and ')}. The link is not used yet. `
            + 'Point OPENFOLK_ENV_FILE (and DATA_DIR) to a writable place, in a container e.g. OPENFOLK_ENV_FILE=/data/join.env, '
            + 'and give the backend the same variable.', 2);
    }
    const machine = machineName(v.MACHINE_NAME || v.RECHNER || process.env.COMPUTERNAME || os.hostname());

    let r;
    try {
        r = await fetch(`${base}/${setup ? 'setup' : 'join'}`, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, machine }), signal: AbortSignal.timeout(15_000),
        });
    } catch (e) {
        return fail('unreachable', `The relay at ${base} does not answer (${e.cause?.code ?? e.message}).`);
    }
    const answer = await r.json().catch(() => ({}));
    if (r.status !== 200 || typeof answer.agentToken !== 'string') {
        if (r.status === 403) return fail(setup ? 'setup_expired' : 'expired', setup ? 'The setup link is used up, revoked or expired (7 days). Ask for a new one.' : 'The invitation is used up or expired (15 minutes). Create a new one in the app.');
        if (r.status === 404) return fail('too_old', 'This relay is too old for invitations: update it first.');
        if (r.status === 429) return fail('too_many', 'Too many attempts from this address; wait an hour.');
        return fail('status', `The relay answered ${r.status}.`);
    }

    const before = parse(envFile);
    const pairs = { RELAY_URL: `${base.replace(/^http/, 'ws')}/ws/agent`, AGENT_TOKEN: answer.agentToken };
    // A bound machine signs in with the name the relay gave it
    const name = setup && typeof answer.machine === 'string' && /^[a-z0-9-]{1,32}$/.test(answer.machine) ? answer.machine : machine;
    // Always written: the token is bound to this name, and a host name can change by itself (a Mac takes its name from
    // the network it is in), after which the relay refuses every sign-in
    pairs.MACHINE_NAME = name;
    if (key) pairs.E2E_KEY = key;
    // The link is spent now: whatever goes wrong, the values must not be lost (#102)
    let written = envFile;
    try {
        set(pairs, envFile, true);
    } catch (e) {
        written = path.join(dir, 'join.env');
        try {
            set(pairs, written, true);
            fs.chmodSync(written, 0o600);
        } catch {
            if (json) return fail('write_failed', `The relay accepted the link, but ${envFile} could not be written (${e.code ?? e.message}). Ask for a new link.`);
            console.error(`The relay accepted the link, but neither ${envFile} nor ${written} could be written (${e.code ?? e.message}).`);
            console.error('Put these lines into the .env of this machine by hand; they are its only copy:');
            for (const [k, value] of Object.entries(pairs)) console.error(`${k}=${value}`);
            return 1;
        }
        console.error(`${envFile} could not be written (${e.code ?? e.message}); the values are in ${written}. Start the backend with OPENFOLK_ENV_FILE=${written}.`);
    }
    const changed = written === envFile ? Object.keys(pairs).filter((k) => before[k] && before[k] !== pairs[k]) : [];
    // The backend asks the other machines for the shared web push keys once it is connected
    try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'join-pending.json'), JSON.stringify({ since: new Date().toISOString() }));
    } catch (e) {
        // only the web push keys wait for it; the machine itself is joined
        console.error(`Could not note the pending web push keys in ${dir} (${e.code ?? e.message}).`);
    }

    const account = setup && answer.account && typeof answer.account.id === 'string' ? { id: answer.account.id, name: String(answer.account.name ?? answer.account.id) } : undefined;
    if (json) {
        console.log(JSON.stringify({ ok: true, machine: name, e2e: !!key, ...(account ? { account } : {}) }));
        return 0;
    }
    console.log(`This machine (${name}) joined the relay at ${base}${account ? ` for the account ${account.name} only` : ''}.`);
    console.log(`Written into ${written === envFile ? 'the .env' : written}: ${Object.keys(pairs).join(', ')}${changed.length ? ` (replaced: ${changed.join(', ')})` : ''}.`);
    if (!key) console.log('The link carried no end-to-end key: this OpenFolk runs without encryption, or the link was cut off.');
    console.log('Start the backend now: npm start (or npm run restart if it is running). It shows up in the app as', name.toUpperCase());
    return 0;
}

/** Where a container notes the JOIN_LINK it redeemed (as a hash), so a restart does not spend a used link again. */
const joinedMarker = (dir) => path.join(dir, 'join-link.json');
const linkHash = (raw) => createHash('sha256').update(raw.trim()).digest('hex');

/** Whether `raw` is the link redeemed before (joinFromEnv); another link counts as new. */
export function joinedBefore(raw, dir) {
    try {
        return JSON.parse(fs.readFileSync(joinedMarker(dir), 'utf8')).link === linkHash(raw);
    } catch {
        return false;
    }
}

/**
 * JOIN_LINK in the environment (a container, local/docker-entrypoint.sh): redeemed once, on the first start; every later
 * start finds the marker and leaves it. Another link in the variable joins anew.
 */
async function joinFromEnv(raw) {
    const dir = dataDir(values());
    if (joinedBefore(raw, dir)) return 0;
    const code = await join(raw);
    if (code === 0) {
        try {
            fs.writeFileSync(joinedMarker(dir), JSON.stringify({ link: linkHash(raw), at: new Date().toISOString() }));
        } catch (e) {
            console.error(`Could not note the redeemed JOIN_LINK in ${dir} (${e.code ?? e.message}); remove JOIN_LINK before the next start.`);
        }
    }
    return code;
}

// exitCode instead of process.exit(), as in claim.mjs: exiting while fetch still closes its connection aborts Node 24
// on Windows in libuv and replaces the exit code. Imported (the test), it only lends its helpers.
if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
    process.exitCode = process.argv[2] === '--from-env' ? await joinFromEnv(process.env.JOIN_LINK ?? '') : await join(process.argv[2] ?? '');
}
