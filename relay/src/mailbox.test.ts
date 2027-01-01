// The mailbox: how a guest proves itself, who gets a name, and envelopes between guests and ordinary relays.
//   node relay/src/mailbox.test.ts
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { generateKeyPairSync, sign } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { MAILBOX_CLIENT_FILE } from './mailbox-client.ts';
import { MAILBOX_FILE, MAILBOX_PATH, Mailbox, mailboxProof } from './mailbox.ts';
import { startRelay, type RelayOptions } from './relay.ts';
import { parseWakeConfig } from './wakeup.ts';
import type { Envelope, PublicIdentity } from '../../shared/protocol.ts';

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)?.slice(0, 600)})`}`);
    if (!ok) failed++;
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-mailbox-'));
const identity: PublicIdentity = { v: 1, sign: 'A'.repeat(60), agree: 'B'.repeat(60) };
const envelope = (from: string, to: string, id: string, data = 'ZGF0YQ=='): Envelope => ({ v: 1, from, to, id, ts: new Date().toISOString(), iv: 'aXY=', data, sig: 'c2ln' });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Msg = Record<string, unknown> & { type?: string };
function socket(address: string, headers: Record<string, string> = {}) {
    const ws = new WebSocket(address, { headers });
    const seen: Msg[] = [];
    const waiting: { test: (m: Msg) => boolean; done: (m: Msg | null) => void }[] = [];
    ws.on('error', () => undefined);
    ws.on('message', (raw) => {
        const m = JSON.parse(raw.toString()) as Msg;
        seen.push(m);
        for (const w of waiting.slice()) if (w.test(m)) {
            waiting.splice(waiting.indexOf(w), 1);
            w.done(m);
        }
    });
    return {
        ws, seen,
        open: new Promise<void>((r) => ws.on('open', () => r())),
        closed: new Promise<number>((r) => ws.on('close', (code) => r(code))),
        send: (m: object) => ws.send(JSON.stringify(m)),
        /** `from`: only what came after this many messages. */
        next: (test: (m: Msg) => boolean, from = 0, ms = 3000) => new Promise<Msg | null>((done) => {
            const hit = seen.slice(from).find(test);
            if (hit) return done(hit);
            waiting.push({ test, done });
            setTimeout(() => done(null), ms);
        }),
    };
}
const CLIENT = 'client-token-0123456789';
const AGENT = 'agent-token-0123456789ab';
type Relay = Awaited<ReturnType<typeof startRelay>>;
const relays: Relay[] = [];
async function relay(more: Partial<RelayOptions>, dataDir = tmp(), port = 0): Promise<Relay> {
    const r = await startRelay({ port, host: '127.0.0.1', clientToken: CLIENT, agentToken: AGENT, dataDir, wake: parseWakeConfig({}), log: () => undefined, ...more });
    relays.push(r);
    return r;
}
const backend = (r: Relay, machine: string) => socket(`ws://127.0.0.1:${r.port}/ws/agent`, { authorization: `Bearer ${AGENT}`, 'x-machine': machine, 'x-accounts': '1' });
async function browser(r: Relay) {
    const b = socket(`ws://127.0.0.1:${r.port}/ws/client`);
    await b.open;
    b.send({ type: 'auth', token: CLIENT });
    await b.next((m) => m.type === 'auth');
    return b;
}
const ask = async (b: Awaited<ReturnType<typeof browser>>, frame: object) => {
    const n = b.seen.length;
    b.send(frame);
    return (await b.next((m) => m.type === 'federation', n))?.mailbox as Msg | undefined;
};

const boxDir = tmp();
const box = await relay({ federation: { insecure: true }, mailbox: { on: true } }, boxDir);
const domain = `127.0.0.1:${box.port}`;

// ---------------------------------------------------------------- the greeting
function key() {
    const k = generateKeyPairSync('ed25519');
    const pub = k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    return { pub, proof: (nonce: string, host = domain) => sign(null, mailboxProof(host, nonce, pub), k.privateKey).toString('base64') };
}
async function guest(k = key(), host = domain, port = box.port) {
    const s = socket(`ws://127.0.0.1:${port}${MAILBOX_PATH}`);
    const c = await s.next((m) => m.type === 'challenge');
    s.send({ type: 'hello', v: 1, key: k.pub, sig: k.proof(String(c?.nonce), host) });
    return s;
}
const person = { name: 'Lisa', identity };
const stranger = await guest(key(), 'other.example');
check('a proof made for another mailbox is not taken', await stranger.closed === 4003);
const k1 = key();
const g1 = await guest(k1);
check('a guest that signs for this one is', (await g1.next((m) => m.type === 'ready'))?.domain === domain);
let ref = 0;
const claim = async (g: Awaited<ReturnType<typeof guest>>, name: string, recovery?: string) => {
    await g.next((m) => m.type === 'ready');
    const r = String(++ref);
    g.send({ type: 'claim', ref: r, name, person, ...(recovery ? { recovery } : {}) });
    return await g.next((m) => m.type === 'claimed' && m.ref === r) as Msg;
};
const first = await claim(g1, 'lisa');
check('a free name is given, with a recovery code', !first.error && /^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/.test(String(first.recovery)), first);
for (const n of ['support', 'open-folk', 'flowdesk.berlin', 'a-d-m-i-n']) check(`"${n}" is reserved`, (await claim(g1, n)).error === 'reserved');
check('two letters are too short', (await claim(g1, 'ab')).error === 'invalid');
check('a second account of the same guest gets a name too', (await claim(g1, 'kim')).error === undefined);
const g2 = await guest();
check('someone else does not get a name taken', (await claim(g2, 'lisa')).error === 'taken');
check('… nor with a wrong recovery code', (await claim(g2, 'lisa', 'AAAAA-BBBBB-CCCCC-DDDDD')).error === 'recovery');
const doc = async (name: string) => (await fetch(`http://${domain}/.well-known/openfolk/user/${name}`)).status;
check('other relays find the person at the mailbox', await doc('lisa') === 200 && await doc('nobody') === 404);
const page = await (await fetch(`http://${domain}/u/lisa`)).text();
check('… and people the contact page', page.includes(`lisa@${domain}`));
const moved = await claim(g2, 'lisa', String(first.recovery).toLowerCase().replace(/-/g, ' '));
check('the recovery code moves the name to a new computer, with a new code', !moved.error && !!moved.recovery && moved.recovery !== first.recovery, moved);
check('… the old code is used up', (await claim(g1, 'lisa', String(first.recovery))).error === 'recovery');
g1.send({ type: 'deliver', ref: 'x', name: 'lisa', to: `kim@${domain}`, id: 'x', envelope: envelope(`lisa@${domain}`, `kim@${domain}`, 'x') });
check('the former guest cannot send under it any more', (await g1.next((m) => m.type === 'result' && m.ref === 'x'))?.result === 'refused');
check('a third new name from one address on one day', !(await claim(g2, 'third')).error);
check('… and no fourth', (await claim(g2, 'fourth')).error === 'limit');
const twice = await guest(k1);
await twice.next((m) => m.type === 'ready');
check('the same guest again replaces its old connection', await g1.closed === 4000);
const stored = fs.readFileSync(path.join(boxDir, MAILBOX_FILE), 'utf8');
check('the recovery code is not kept, only its hash', !stored.includes(String(moved.recovery)) && stored.includes('"lisa"'));
const flood = socket(`ws://127.0.0.1:${box.port}${MAILBOX_PATH}`);
await flood.open;
flood.ws.send('x'.repeat(2 * 1024 * 1024));
check('much data before there is a name: cut off', await Promise.race([flood.closed.then(() => true), pause(3000).then(() => false)]));
for (const g of [twice, g2]) g.ws.close();

const broken = tmp();
fs.writeFileSync(path.join(broken, MAILBOX_FILE), '{"names":');
let refusedStart = false;
try {
    refusedStart = !new Mailbox({ dataDir: broken } as never);
} catch {
    refusedStart = true;
}
check('a damaged directory stops the start instead of giving every name away again', refusedStart);

// envelopes held for a slow receiver: only so much of one guest
const held: (() => void)[] = [];
const small = new Mailbox({
    dataDir: tmp(), host: () => 'm.example', domain: () => 'm.example', keyOf: () => Promise.resolve(null), ownAccount: () => false, log: () => undefined, awake: () => undefined,
    lookup: () => Promise.resolve('unknown'), deliver: () => new Promise((r) => { held.push(() => r('delivered')); }),
});
const told: Msg[] = [];
const wire = Object.assign(new EventEmitter(), { OPEN: 1, readyState: 1, bufferedAmount: 0, send: (t: string) => told.push(JSON.parse(t) as Msg), close: () => undefined });
small.connect({ ws: wire as unknown as WebSocket, ip: '203.0.113.7', trusted: () => undefined });
const k3 = key();
const say = async (m: object) => {
    wire.emit('message', Buffer.from(JSON.stringify(m)));
    await pause(20);
};
await say({ type: 'hello', v: 1, key: k3.pub, sig: k3.proof(String(told[0].nonce), 'm.example') });
await say({ type: 'claim', ref: 'c', name: 'slow-one', person });
for (let i = 0; i < 4; i++) await say({ type: 'deliver', ref: `h${i}`, name: 'slow-one', to: 'x@b.example', id: `h${i}`, envelope: envelope('slow-one@m.example', 'x@b.example', `h${i}`, 'A'.repeat(10 * 1024 * 1024)) });
check('large envelopes for a slow receiver: three are held, the fourth comes later', held.length === 3 && told.at(-1)?.ref === 'h3' && told.at(-1)?.result === 'unreachable', [held.length, told.at(-1)]);
for (const r of held.splice(0)) r();
await pause(20);
await say({ type: 'deliver', ref: 'h5', name: 'slow-one', to: 'x@b.example', id: 'h5', envelope: envelope('slow-one@m.example', 'x@b.example', 'h5', 'A'.repeat(10 * 1024 * 1024)) });
check('… and there is room again once they are through', held.length === 1);
for (const r of held.splice(0)) r();

// ---------------------------------------------------------------- real relays: two guests and one with a name of its own
// a fresh mailbox: the names above used up what one address gets in a day
let post = await relay({ federation: { insecure: true }, mailbox: { on: true } });
const postDir = tmp();
await post.close();
post = await relay({ federation: { insecure: true }, mailbox: { on: true } }, postDir);
const at = `127.0.0.1:${post.port}`;
// `host: '!'` is no public name: the relay stands for one inside the desktop app
const inApp = { federation: { insecure: true, host: '!' }, mailbox: { host: at } };
const homeDir = tmp();
const home = await relay(inApp, homeDir);
const mac = await relay(inApp);
const open = await relay({ federation: { insecure: true }, mailbox: { host: at } });
let homePc = backend(home, 'home-pc');
const macBook = backend(mac, 'mac-book');
const server = backend(open, 'server');
await Promise.all([homePc.open, macBook.open, server.open]);
const hello = await homePc.next((m) => m.type === 'federation');
check('without a public name: no address, but the backend may tell its keys', hello?.domain === null && hello.mailbox === true && !('addresses' in hello), hello);
const me = await browser(home);
check('the account may take a name', (await ask(me, { type: 'federation' }))?.available === true);
check('… not before its backend told the keys', (await ask(me, { type: 'mailbox_set', name: 'marco' }))?.error === 'not_ready');
check('nothing connected to the mailbox so far', !fs.existsSync(path.join(homeDir, MAILBOX_CLIENT_FILE)));
for (const b of [homePc, macBook, server]) b.send({ identity });
await pause(150);
const mine = await ask(me, { type: 'mailbox_set', name: 'Marco' });
check('the name is taken and shown with its code', mine?.name === 'marco' && mine.on === true && mine.connected === true && !!mine.recovery, mine);
check('the backend hears the address and the limit for files', JSON.stringify((await homePc.next((m) => m.type === 'federation' && 'addresses' in m))?.addresses) === JSON.stringify({ main: `marco@${at}` }) && homePc.seen.findLast((m) => m.type === 'federation')?.filesMax === 6 * 1024 * 1024);
check('one name for good', (await ask(me, { type: 'mailbox_set', name: 'marco2' }))?.error === 'invalid');
const other = await browser(mac);
check('a name taken is said', (await ask(other, { type: 'mailbox_set', name: 'marco' }))?.error === 'taken');
check('… another one goes', (await ask(other, { type: 'mailbox_set', name: 'anna' }))?.name === 'anna');
const admin = await browser(open);
check('a relay with a name of its own needs no mailbox', (await ask(admin, { type: 'federation' }))?.available === false && (await ask(admin, { type: 'mailbox_set', name: 'open' }))?.error === 'unavailable');

const M = `marco@${at}`;
const A = `anna@${at}`;
const O = `main@127.0.0.1:${open.port}`;
const go = async (b: ReturnType<typeof backend>, from: string, to: string, id: string) => {
    b.send({ remote: envelope(from, to, id), from: 'main', to, id });
    return (await b.next((m) => m.type === 'remote_result' && m.id === id))?.result;
};
homePc.send({ remoteLookup: O, id: 'l1' });
check('a guest looks someone up through the mailbox', ((await homePc.next((m) => m.type === 'remote_user' && m.id === 'l1'))?.user as Msg | undefined)?.address === O);
server.send({ remoteLookup: M, id: 'l2' });
check('… and is found by an ordinary relay', ((await server.next((m) => m.type === 'remote_user' && m.id === 'l2'))?.user as Msg | undefined)?.address === M);
check('guest to an ordinary relay', await go(homePc, M, O, 'e1') === 'delivered' && server.seen.some((m) => m.type === 'remote' && m.id === 'e1' && m.from === M));
check('ordinary relay to a guest', await go(server, O, M, 'e2') === 'delivered' && homePc.seen.some((m) => m.type === 'remote' && m.id === 'e2' && m.from === O && m.to === 'main'));
check('guest to guest', await go(homePc, M, A, 'e3') === 'delivered' && macBook.seen.some((m) => m.type === 'remote' && m.id === 'e3' && m.from === M));
check('a guest cannot send as another one', await go(homePc, A, O, 'e4') !== 'delivered' && !server.seen.some((m) => m.id === 'e4'));
homePc.send({ remote: envelope(M, O, 'big', 'A'.repeat(13 * 1024 * 1024)), from: 'main', to: O, id: 'big' });
check('over the limit of the free mailbox: refused', (await homePc.next((m) => m.type === 'remote_result' && m.id === 'big'))?.result === 'refused');

homePc.ws.close();
await pause(200);
check('no machine awake behind the guest: asleep, for a relay', await go(server, O, M, 's1') === 'asleep');
check('… and for a guest', await go(macBook, A, M, 's2') === 'asleep');
let [n1, n2] = [server.seen.length, macBook.seen.length];
homePc = backend(home, 'home-pc');
await homePc.open;
check('the machine is back: both senders hear it', !!(await server.next((m) => m.type === 'remote_awake', n1)) && !!(await macBook.next((m) => m.type === 'remote_awake', n2)));

// the whole computer goes, with its relay
await home.close();
await pause(200);
check('the guest itself is gone: asleep', await go(server, O, M, 's3') === 'asleep');
n1 = server.seen.length;
const again = await relay(inApp, homeDir);
homePc = backend(again, 'home-pc');
await homePc.open;
check('it starts again: connects by itself, the sender hears it', !!(await server.next((m) => m.type === 'remote_awake', n1, 6000)));
check('… and gets what waited', await go(server, O, M, 's4') === 'delivered');

// the mailbox is updated
n1 = homePc.seen.length;
await post.close();
check('mailbox away: the sender waits', await go(homePc, M, O, 'w1') === 'unreachable');
post = await relay({ federation: { insecure: true }, mailbox: { on: true } }, postDir, post.port);
check('it is back: the guest connects again and its outbox goes out', !!(await homePc.next((m) => m.type === 'remote_awake', n1, 8000)) && await go(homePc, M, O, 'w2') === 'delivered');

// off and on
const me2 = await browser(again);
const off = await ask(me2, { type: 'mailbox_set', on: false });
check('switched off: no address, the name stays', off?.on === false && off.name === 'marco' && !('addresses' in homePc.seen.findLast((m) => m.type === 'federation')!), off);
await pause(200);
check('… and nobody reaches it', await go(server, O, M, 'o1') === 'asleep');
await ask(me2, { type: 'mailbox_set', on: true });
await homePc.next((m) => m.type === 'federation' && 'addresses' in m, homePc.seen.length, 5000);
check('… switched on again it does', await go(server, O, M, 'o2') === 'delivered');
const kept = fs.readdirSync(postDir).filter((f) => fs.statSync(path.join(postDir, f)).isFile()).map((f) => fs.readFileSync(path.join(postDir, f), 'utf8')).join('');
check('the mailbox keeps no envelope', !kept.includes('ZGF0YQ=='));

for (const s of [homePc, macBook, server, me, me2, other, admin]) s.ws.close();
await Promise.all(relays.map((r) => r.close()));
process.exit(failed ? 1 : 0);
