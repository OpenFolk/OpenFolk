// Chats across relays end to end, with real backends as on three computers: two relays, one person with two machines on
// the first and one with one machine on the second. Request, answer, a file, a machine that is off for a while, and an
// acknowledgement that the relay hands to the other machine than the one whose outbox waits for it.
//   node local/src/remote-e2e.test.ts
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
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-remote-e2e-'));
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
async function relay(name: string) {
    const r = await startRelay({ port: 0, host: '127.0.0.1', clientToken: USER_PASSWORD, agentToken: AGENT_TOKEN, dataDir: dir(name), wake: parseWakeConfig({}), log: (t) => { relayLog += `${name}: ${t}\n`; }, federation: { insecure: true } });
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
    const ra = await relay('relay-a');
    const rb = await relay('relay-b');
    const a1 = backend(ra.port, 'a-one');
    backend(ra.port, 'a-two');
    let b1 = backend(rb.port, 'b-one');
    check('three machines connected', (await Promise.all([connected('a-one'), connected('a-two'), connected('b-one')])).every(Boolean), [relayLog, a1.out().slice(-800)]);
    const marco = new Browser(ra.port);
    const felix = new Browser(rb.port);
    await Promise.all([marco.open({ token: USER_PASSWORD, name: 'A' }), felix.open({ token: USER_PASSWORD, name: 'B' })]);
    const A = `main@127.0.0.1:${ra.port}`;
    const B = `main@127.0.0.1:${rb.port}`;
    const address = (b: Browser) => (b.frames.findLast((f) => f.type === 'contacts')?.me as Frame | undefined)?.address;
    check('both know their own address', await until(() => address(marco) === A && address(felix) === B), [address(marco), address(felix)]);
    // the two machines of the first person agree on one pair of keys
    await new Promise((r) => setTimeout(r, 1500));
    const keyOf = (m: string) => (JSON.parse(fs.readFileSync(path.join(home, `${m}-data`, 'accounts', 'main', 'identity.json'), 'utf8')) as { sign: { publicKey: string } }).sign.publicKey;
    check('two machines of one account have the same keys', keyOf('a-one') === keyOf('a-two'));

    marco.backend('a-two', { type: 'contact_add', address: B });
    check('contact added by address', await until(() => contact(marco, B)?.state === 'asked'), marco.frames.findLast((f) => f.type === 'contact_added'));
    marco.backend('a-two', { type: 'send', chatId: `p:${B}`, text: 'Hello across relays' });
    check('the request arrives', await until(() => contact(felix, A)?.state === 'request'), relayLog.slice(-800));
    check('… with its text', (await chat(felix, 'b-one', `p:${A}`)).at(-1)?.text === 'Hello across relays');
    // the acknowledgement goes to a-one, the first machine awake; the message waits in the outbox of a-two
    const first = await chatHas(marco, 'a-two', `p:${B}`, (l) => l.length === 1 && !l[0].delivery);
    check('the sender sees it arrived, also with the acknowledgement at the other machine', first.length === 1 && !first[0].delivery, first);
    const copy = await chatHas(marco, 'a-one', `p:${B}`, (l) => l.length === 1 && !l[0].delivery);
    check('… on both machines', copy.length === 1 && !copy[0].delivery, copy);
    check('the outbox is empty', await until(() => fs.readFileSync(path.join(home, 'a-two-data', 'remote-outbox.json'), 'utf8').trim() === '[]', 5000));
    felix.backend('b-one', { type: 'contact_reply', address: A, action: 'accept' });
    check('accepted on both sides', await until(() => contact(marco, B)?.state === 'accepted' && contact(felix, A)?.state === 'accepted'));

    felix.backend('b-one', { type: 'send', chatId: `p:${A}`, text: 'With a file', attachments: [{ name: 'note.txt', type: 'text/plain', data: Buffer.from('from the other side').toString('base64') }] });
    const withFile = (await chatHas(marco, 'a-one', `p:${B}`, (l) => l.length === 2)).at(-1);
    const file = withFile?.attachments?.[0];
    check('an answer with a file arrives', withFile?.text === 'With a file' && !!file && fs.readFileSync(file.path, 'utf8') === 'from the other side', withFile);
    check('… and says nothing of the sender\'s machine', !JSON.stringify(withFile).includes('b-one'), withFile);

    // a card's way back: the answer is made on one side only and reaches the sender's machines (the way there is in
    // person-ask.test.ts, as only a bot's turn can send one)
    felix.backend('b-one', { type: 'person_ask_answer', chatId: `p:${A}`, entryId: withFile!.id, option: null });
    check('a message that is no card cannot be answered', !!(await felix.next((f) => f.type === 'error')));

    // the other side is off for a while: what is written waits, and arrives in order
    b1.proc.kill();
    await until(() => relayLog.includes('Agent b-one disconnected'));
    for (const text of ['one', 'two', 'three']) marco.backend('a-one', { type: 'send', chatId: `p:${B}`, text });
    const waiting = await chatHas(marco, 'a-one', `p:${B}`, (l) => l.filter((e) => e.delivery === 'pending').length === 3);
    check('nobody awake over there: three on their way', waiting.filter((e) => e.delivery === 'pending').length === 3, waiting);
    b1 = backend(rb.port, 'b-one');
    await connected('b-one', 2);
    const arrived = await chatHas(felix, 'b-one', `p:${A}`, (l) => l.length === 5, 30_000);
    check('the machine is back: all three arrive, in order', arrived.slice(-3).map((e) => e.text).join() === 'one,two,three', arrived.map((e) => e.text));
    const done = await chatHas(marco, 'a-one', `p:${B}`, (l) => l.length === 5 && !l.some((e) => e.delivery));
    check('… and none is on its way any more', done.length === 5 && !done.some((e) => e.delivery), done.map((e) => [e.text, e.delivery]));

    // blocked over there: nothing arrives
    felix.backend('b-one', { type: 'person_block', account: A, on: true });
    await until(() => contact(felix, A)?.state === 'blocked');
    marco.backend('a-one', { type: 'send', chatId: `p:${B}`, text: 'still there?' });
    await new Promise((r) => setTimeout(r, 1500));
    check('blocked: nothing arrives', (await chat(felix, 'b-one', `p:${A}`)).length === 5);

    // removed: the contact goes, the chat stays in the list until it is deleted
    marco.backend('a-one', { type: 'contact_reply', address: B, action: 'remove' });
    const listed = () => (marco.frames.findLast((f) => f.type === 'people')?.chats as { id: string }[] | undefined)?.some((c) => c.id === B);
    check('a contact removed: its chat stays listed', await until(() => !contact(marco, B) && !!listed()) && (await chat(marco, 'a-one', `p:${B}`)).length > 0);

    const stored = ['relay-a', 'relay-b'].flatMap((r) => fs.readdirSync(path.join(home, r)).map((f) => path.join(home, r, f))).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'utf8')).join('') + relayLog;
    check('the relays keep and log nothing of it', !stored.includes('Hello across relays') && !stored.includes('With a file') && !stored.includes(Buffer.from('Hello across relays').toString('base64')));
    marco.close();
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
