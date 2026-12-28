// The demo accounts of the app stores' reviewers go without the end-to-end key, everybody else never does. With real
// processes: a relay with a demo account and two backends in turn, one with DEMO_BOT (the demo relay's own) and one
// without, which the relay tells the same.
//   node local/src/demo-key-e2e.test.ts
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { removeTree } from './remove-tree.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)?.slice(0, 1500)})`}`);
    if (!ok) failures++;
};
const until = async (f: () => boolean, ms = 30_000) => {
    for (const end = Date.now() + ms; Date.now() < end && !f();) await new Promise((r) => setTimeout(r, 50));
    return f();
};

const here = import.meta.dirname;
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-demo-key-'));
const dir = (name: string) => {
    const p = path.join(home, name);
    fs.mkdirSync(p, { recursive: true });
    return p;
};
const AGENT_TOKEN = crypto.randomBytes(24).toString('hex');
const USER_PASSWORD = crypto.randomBytes(24).toString('hex');
const DEMO_PASSWORD = crypto.randomBytes(24).toString('hex');
const E2E_KEY = crypto.randomBytes(32).toString('base64');
const template = path.join(home, 'demo-bot.json');
fs.writeFileSync(template, JSON.stringify({ name: 'Guide', role: 'Answers', tone: '', folder: dir('bots') }));

// Settings of this computer's own OpenFolk must not reach the processes
const env: NodeJS.ProcessEnv = { ...process.env, TOTP_SECRET: '', WAKE_METHOD: 'none', OPEN_BROWSER: '0', AUTOLOGON_METHOD: 'none', ROUTINES_FILE: 'off' };
for (const k of ['RELAY_URL', 'AGENT_TOKEN', 'E2E_KEY', 'MACHINE_NAME', 'USER_PASSWORD', 'CLIENT_TOKEN', 'APP_URL', 'DATA_DIR', 'ALLOWED_ROOTS', 'OPENFOLK_ENV_FILE', 'ELECTRON_RUN_AS_NODE', 'DEMO_BOT', 'RELAY_SETUP_CODE']) delete env[k];
const procs: ChildProcess[] = [];
function run(file: string, extra: NodeJS.ProcessEnv) {
    const proc = spawn(process.execPath, [file], { env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
    procs.push(proc);
    let out = '';
    proc.stdout.on('data', (c) => { out += c; });
    proc.stderr.on('data', (c) => { out += c; });
    return { out: () => out, proc };
}
const port = 20000 + Math.floor(Math.random() * 20000);

/** A device without the key, as after a sign-in with name and password. */
async function device(auth: object) {
    const frames: Record<string, unknown>[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/client`, { origin: `http://127.0.0.1:${port}` });
    ws.on('message', (raw) => frames.push(JSON.parse(raw.toString()) as Record<string, unknown>));
    await new Promise<void>((ok, no) => { ws.on('open', () => ok()); ws.on('error', no); });
    ws.send(JSON.stringify({ type: 'auth', ...auth }));
    await until(() => frames.some((f) => f.type === 'auth'), 10_000);
    return { frames, send: (f: object) => ws.send(JSON.stringify(f)), close: () => ws.close(), has: (type: string, ms = 10_000) => until(() => frames.some((f) => f.type === type), ms) };
}

try {
    const relay = run(path.join(here, '..', '..', 'relay', 'src', 'server.ts'), {
        RELAY_PORT: String(port), RELAY_DATA: dir('relay'), AGENT_TOKEN, USER_PASSWORD, DEMO_ACCOUNTS: 'Google Review', DEMO_PASSWORD,
    });
    check('relay up', await until(() => relay.out().includes('Relay listening')), relay.out());
    const backend = async (name: string, extra: NodeJS.ProcessEnv) => {
        const data = dir(name);
        fs.writeFileSync(path.join(data, 'machine-settings.json'), JSON.stringify({ shutdown: false, voicePreload: false }));
        const b = run(path.join(here, 'index.ts'), {
            DATA_DIR: data, RELAY_URL: `ws://127.0.0.1:${port}/ws/agent`, AGENT_TOKEN, USER_PASSWORD, E2E_KEY, MACHINE_NAME: name,
            ALLOWED_ROOTS: dir('bots'), OPENFOLK_ENV_FILE: path.join(data, '.env'), ...extra,
        });
        check(`${name} connected`, await until(() => relay.out().includes(`Agent ${name} connected`)), b.out().slice(-1500));
        return b;
    };

    const demo = await backend('demo', { DEMO_BOT: template });
    const reviewer = await device({ token: DEMO_PASSWORD, account: 'Google Review', name: 'iPhone' });
    const guide = () => reviewer.frames.some((f) => f.type === 'bots' && JSON.stringify(f).includes('Guide'));
    check('a reviewer sees the demo bot without any key', await until(guide, 15_000), reviewer.frames.map((f) => f.type));
    reviewer.send({ type: 'pair_link' });
    check('… and is answered', await reviewer.has('pair_link'), reviewer.frames.map((f) => f.type));
    const link = reviewer.frames.find((f) => f.type === 'pair_link');
    check('… the link for one more device carries no key', link?.e2e === false && !String(link.url).includes('e2e='), Object.keys(link ?? {}));
    check('… nothing asks for the key', !reviewer.frames.some((f) => f.type === 'e2e' || f.type === 'e2e_required'), reviewer.frames.map((f) => f.type));
    check('the key itself never went over the line', !JSON.stringify(reviewer.frames).includes(E2E_KEY.slice(0, 40)));

    const owner = await device({ token: USER_PASSWORD, name: 'Owner' });
    check('the main account on the same backend stays encrypted', await owner.has('e2e') && !owner.frames.some((f) => f.type === 'bots'), owner.frames.map((f) => f.type));
    owner.send({ type: 'bots' });
    check('… and its plain frames are refused', await owner.has('e2e_required'), owner.frames.map((f) => f.type));
    owner.close();
    reviewer.close();
    demo.proc.kill();
    await until(() => relay.out().includes('Agent demo disconnected'));

    // the relay's word alone changes nothing
    await backend('other', {});
    const again = await device({ token: DEMO_PASSWORD, account: 'Google Review', name: 'iPad' });
    check('a backend without DEMO_BOT encrypts for an account the relay calls a demo', await again.has('e2e') && !again.frames.some((f) => f.type === 'bots'), again.frames.map((f) => f.type));
    again.send({ type: 'bots' });
    check('… and refuses its plain frames', await again.has('e2e_required'), again.frames.map((f) => f.type));
    again.close();
} catch (e) {
    check(`ran through (${(e as Error).stack})`, false);
} finally {
    const ended = procs.splice(0);
    for (const p of ended) p.kill();
    await until(() => ended.every((p) => p.exitCode !== null || p.signalCode !== null), 5000);
    // Windows lets go of a killed process's folders a moment later; a leftover in the temp folder fails no check
    await new Promise((r) => setTimeout(r, 800));
    try { removeTree(home); } catch (e) { console.log(`left behind: ${(e as Error).message}`); }
}

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
