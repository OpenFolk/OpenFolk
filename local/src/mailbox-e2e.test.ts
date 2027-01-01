// A person whose relay has no public name, end to end with real backends: the user name at the mailbox, a request to
// someone on an ordinary relay, the answer, a file, and the computer off for a while.
//   node local/src/mailbox-e2e.test.ts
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
    for (const end = Date.now() + ms; Date.now() < end && !f();) await new Promise((r) => setTimeout(r, 100));
    return f();
};

const here = import.meta.dirname;
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-mailbox-e2e-'));
const dir = (name: string) => {
    const p = path.join(home, name);
    fs.mkdirSync(p, { recursive: true });
    return p;
};
const AGENT_TOKEN = crypto.randomBytes(24).toString('hex');
const USER_PASSWORD = crypto.randomBytes(24).toString('hex');
const E2E_KEY = crypto.randomBytes(32).toString('base64');
// This process speaks for the browsers, so it needs the key the link carries
process.env.E2E_KEY = E2E_KEY;
process.env.DATA_DIR = dir('browser');
process.env.ROUTINES_FILE ??= 'off';
const { encrypt, decrypt } = await import('./e2e.ts');

const { startRelay } = await import('../../relay/src/relay.ts');
const { parseWakeConfig } = await import('../../relay/src/wakeup.ts');

// Settings of this computer's own OpenFolk must not reach the processes
const CLEAR = ['RELAY_URL', 'AGENT_TOKEN', 'E2E_KEY', 'MACHINE_NAME', 'USER_PASSWORD', 'CLIENT_TOKEN', 'APP_URL', 'DATA_DIR', 'ALLOWED_ROOTS', 'OPENFOLK_ENV_FILE', 'ELECTRON_RUN_AS_NODE'];
const baseEnv = () => {
    const env: NodeJS.ProcessEnv = { ...process.env, TOTP_SECRET: '', WAKE_METHOD: 'none', WAKEUP_URL: '', WAKE_COMMAND: '', WAKE_MACHINES: '', AGENT_ALLOWED_FROM: '', TRUST_PROXY: '', RELAY_SETUP_CODE: '', OPEN_BROWSER: '0', AUTOLOGON_METHOD: 'none' };
    for (const k of CLEAR) delete env[k];
    return env;
};
const procs: ChildProcess[] = [];
function run(file: string, env: NodeJS.ProcessEnv): { out: () => string; proc: ChildProcess } {
    const p = spawn(process.execPath, [file], { env: { ...baseEnv(), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    procs.push(p);
    let out = '';
    p.stdout!.on('data', (c) => { out += c; });
    p.stderr!.on('data', (c) => { out += c; });
    return { out: () => out, proc: p };
}

/** A browser at the relay: relay frames plain, backend frames end-to-end encrypted to one machine. */
class Browser {
    frames: Record<string, unknown>[] = [];
    raw = '';
    private ws!: WebSocket;
    private port: number;
    constructor(port: number) {
        this.port = port;
    }
    async open(auth: object): Promise<Record<string, unknown>> {
        this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws/client`, { origin: `http://127.0.0.1:${this.port}` });
        this.ws.on('message', (data) => {
            const text = data.toString();
            this.raw += text;
            const m = JSON.parse(text) as Record<string, unknown>;
            if (m.type === 'e2e') {
                try {
                    const inner = decrypt<Record<string, unknown>>(m as { iv: string; data: string }, 'b2c');
                    this.raw += JSON.stringify(inner);
                    this.frames.push({ ...inner, machine: m.machine });
                } catch {
                    // not for this browser
                }
            } else this.frames.push(m);
        });
        await new Promise<void>((r, j) => { this.ws.on('open', () => r()); this.ws.on('error', j); });
        this.ws.send(JSON.stringify({ type: 'auth', ...auth }));
        await until(() => this.frames.some((f) => f.type === 'auth'), 10_000);
        return this.frames.find((f) => f.type === 'auth') ?? {};
    }
    relay(frame: object): void {
        this.ws.send(JSON.stringify(frame));
    }
    backend(machine: string, frame: object): void {
        this.ws.send(JSON.stringify({ type: 'e2e', ...encrypt(frame, 'c2b'), machine }));
    }
    async next(test: (f: Record<string, unknown>) => boolean, ms = 15_000): Promise<Record<string, unknown> | undefined> {
        const from = this.frames.length;
        await until(() => this.frames.slice(from).some(test), ms);
        return this.frames.slice(from).find(test);
    }
    close(): void {
        this.ws?.close();
    }
}

type Frame = Record<string, unknown>;
type Entry = { id: string; text: string; from?: string; delivery?: string; attachments?: { name: string; path: string; machine: string }[] };
const relays: { close(): Promise<void> }[] = [];
let relayLog = '';
// the relays run in this process and write who connects to the console
const print = console.log;
console.log = (...args: unknown[]) => {
    const line = args.join(' ');
    if (/^20\d\d-/.test(line)) relayLog += `${line}\n`;
    else print(line);
};
async function relay(name: string, more: Partial<Parameters<typeof startRelay>[0]> = {}) {
    const r = await startRelay({ port: 0, host: '127.0.0.1', clientToken: USER_PASSWORD, agentToken: AGENT_TOKEN, dataDir: dir(name), wake: parseWakeConfig({}), log: (t) => { relayLog += `${name}: ${t}\n`; }, federation: { insecure: true }, ...more });
    relays.push(r);
    return r;
}
function backend(port: number, machine: string) {
    const data = dir(`${machine}-data`);
    fs.writeFileSync(path.join(data, 'machine-settings.json'), JSON.stringify({ shutdown: false, voicePreload: false }));
    return run(path.join(here, 'index.ts'), { DATA_DIR: data, RELAY_URL: `ws://127.0.0.1:${port}/ws/agent`, AGENT_TOKEN, USER_PASSWORD, E2E_KEY, MACHINE_NAME: machine, ALLOWED_ROOTS: dir(`${machine}-bots`), OPENFOLK_ENV_FILE: path.join(data, '.env') });
}
const connected = (machine: string, times = 1) => until(() => relayLog.split(`Agent ${machine} connected`).length > times);
/** The person chat as one machine has it. */
async function chat(b: Browser, machine: string, chatId: string): Promise<Entry[]> {
    const answer = b.next((f) => f.type === 'history' && f.chatId === chatId && f.machine === machine, 5000);
    b.backend(machine, { type: 'history', chatId, limit: 100 });
    return ((await answer)?.entries ?? []) as Entry[];
}
async function chatHas(b: Browser, machine: string, chatId: string, ok: (list: Entry[]) => boolean, ms = 20_000): Promise<Entry[]> {
    let list: Entry[] = [];
    for (const end = Date.now() + ms; Date.now() < end;) {
        list = await chat(b, machine, chatId);
        if (ok(list)) break;
        await new Promise((r) => setTimeout(r, 200));
    }
    return list;
}
const contact = (b: Browser, address: string) => (b.frames.findLast((f) => f.type === 'contacts')?.list as { address: string; state: string }[] | undefined)?.find((c) => c.address === address);

async function main(): Promise<void> {
    const box = await relay('mailbox', { mailbox: { on: true } });
    const at = `127.0.0.1:${box.port}`;
    // '!' is no public name: the relay stands for the one inside the desktop app
    const mac = await relay('relay-mac', { federation: { insecure: true, host: '!' }, mailbox: { host: at } });
    const rb = await relay('relay-b');
    let m1 = backend(mac.port, 'mac');
    backend(rb.port, 'b-one');
    check('both machines connected', (await Promise.all([connected('mac', 0), connected('b-one', 0)])).every(Boolean), [relayLog, m1.out().slice(-800)]);
    const lisa = new Browser(mac.port);
    const felix = new Browser(rb.port);
    await Promise.all([lisa.open({ token: USER_PASSWORD, name: 'M' }), felix.open({ token: USER_PASSWORD, name: 'B' })]);
    const L = `lisa@${at}`;
    const B = `main@127.0.0.1:${rb.port}`;
    const own = (b: Browser) => b.frames.findLast((f) => f.type === 'contacts')?.me as Frame | undefined;
    check('no address at first', await until(() => own(lisa)?.address === null), own(lisa));
    let answer: Frame | undefined;
    // the backend may still be telling its keys
    for (let i = 0; i < 20 && !answer?.name; i++) {
        const next = lisa.next((f) => f.type === 'federation');
        lisa.relay({ type: 'mailbox_set', name: 'lisa' });
        answer = (await next)?.mailbox as Frame | undefined;
        if (!answer?.name) await new Promise((r) => setTimeout(r, 250));
    }
    check('the user name is taken', answer?.name === 'lisa', answer);
    check('the app hears the address and a contact link at the mailbox', await until(() => own(lisa)?.address === L) && String(own(lisa)?.link).startsWith(`https://${at}/u/lisa#k=`), own(lisa));

    lisa.backend('mac', { type: 'contact_add', address: B });
    check('contact added through the mailbox', await until(() => contact(lisa, B)?.state === 'asked'), lisa.frames.findLast((f) => f.type === 'contact_added'));
    lisa.backend('mac', { type: 'send', chatId: `p:${B}`, text: 'Hello from the sofa' });
    check('the request arrives, from the short address', await until(() => contact(felix, L)?.state === 'request') && (await chat(felix, 'b-one', `p:${L}`)).at(-1)?.text === 'Hello from the sofa', relayLog.slice(-800));
    felix.backend('b-one', { type: 'contact_reply', address: L, action: 'accept' });
    check('accepted on both sides', await until(() => contact(lisa, B)?.state === 'accepted'));
    felix.backend('b-one', { type: 'send', chatId: `p:${L}`, text: 'With a file', attachments: [{ name: 'note.txt', type: 'text/plain', data: Buffer.from('from the other side').toString('base64') }] });
    const file = (await chatHas(lisa, 'mac', `p:${B}`, (l) => l.length === 2)).at(-1)?.attachments?.[0];
    check('the answer with its file arrives', !!file && fs.readFileSync(file.path, 'utf8') === 'from the other side', file);

    m1.proc.kill();
    await until(() => relayLog.includes('Agent mac disconnected'));
    felix.backend('b-one', { type: 'send', chatId: `p:${L}`, text: 'Are you there?' });
    const waiting = await chatHas(felix, 'b-one', `p:${L}`, (l) => l.at(-1)?.delivery === 'pending');
    check('the computer is off: on its way', waiting.at(-1)?.delivery === 'pending', waiting.at(-1));
    m1 = backend(mac.port, 'mac');
    await connected('mac', 1);
    const got = await chatHas(lisa, 'mac', `p:${B}`, (l) => l.length === 3);
    check('it is back: the message arrives', got.at(-1)?.text === 'Are you there?', got.at(-1));
    const sent = await chatHas(felix, 'b-one', `p:${L}`, (l) => !l.at(-1)?.delivery);
    check('… and the sender sees it', !!sent.length && !sent.at(-1)!.delivery, sent.at(-1));

    const kept = fs.readdirSync(path.join(home, 'mailbox')).map((f) => path.join(home, 'mailbox', f)).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'utf8')).join('') + relayLog;
    check('the mailbox keeps and logs nothing of it', !kept.includes('Hello from the sofa') && !kept.includes('Are you there?'));
    lisa.close();
    felix.close();
}

try {
    await main();
} catch (e) {
    check(`ran through (${(e as Error).stack})`, false);
} finally {
    for (const p of procs.splice(0)) p.kill();
    await Promise.all(relays.map((r) => r.close()));
    await new Promise((r) => setTimeout(r, 800));
    removeTree(home);
}

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
