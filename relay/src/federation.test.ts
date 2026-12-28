// The bridge between relays: documents, signed calls, limits, block list, knocking.
//   node relay/src/federation.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { DELIVER_MAX, Federation, type FederationDeps } from './federation.ts';
import { startRelay } from './relay.ts';
import { parseWakeConfig } from './wakeup.ts';
import type { SafeOptions, SafeResponse } from './safe-request.ts';
import type { Envelope, PublicIdentity } from '../../shared/protocol.ts';

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-federation-'));
const identity: PublicIdentity = { v: 1, sign: 'A'.repeat(60), agree: 'B'.repeat(60) };
const envelope = (from: string, to: string, id = 'm1'): Envelope => ({ v: 1, from, to, id, ts: new Date().toISOString(), iv: 'aXY=', data: 'ZGF0YQ==', sig: 'c2ln' });

// A small internet: every relay of the test under its host name, calls between them without a network
const net = new Map<string, Federation>();
const files = new Map<string, string>();
const request = async (address: string, o: SafeOptions = {}): Promise<SafeResponse> => {
    const url = new URL(address);
    const file = files.get(url.host + url.pathname);
    if (file !== undefined) return { status: 200, body: Buffer.from(file) };
    const relay = net.get(url.host);
    if (!relay) throw new Error('unreachable');
    const answer = await relay.http(o.method ?? 'GET', url.pathname, o.headers ?? {}, Buffer.from(o.body ?? ''), '203.0.113.1');
    return answer ? { status: answer.status, body: Buffer.from(JSON.stringify(answer.body)) } : { status: 404, body: Buffer.from('not found') };
};

interface Side { fed: Federation; awake: string[]; got: { account: string; from: string; id: string }[]; online: Set<string> }
function relay(host: string, more: Partial<FederationDeps> = {}): Side {
    const side: Side = { awake: [], got: [], online: new Set(['main']), fed: null as never };
    side.fed = new Federation({
        dataDir: tmp(), host, log: () => undefined, request,
        user: (handle) => (handle === 'marco' || handle === 'felix' ? { account: 'main', handle, name: handle, identity } : null),
        toAccount: (account, from, id) => {
            if (!side.online.has(account)) return false;
            side.got.push({ account, from, id });
            return true;
        },
        awake: (h, accounts) => side.awake.push(`${h}:${accounts.join()}`),
        ...more,
    });
    net.set(host, side.fed);
    return side;
}

const a = relay('a.example');
const b = relay('b.example');

const doc = a.fed.relayDocument()!;
check('relay document: host, key, version', doc.host === 'a.example' && doc.v.includes(1) && doc.key.length > 40);
check('the key survives a restart', new Federation({ ...a.fed.deps }).relayDocument()!.key === doc.key);
check('user document with the address', (await a.fed.http('GET', '/.well-known/openfolk/user/marco', {}, Buffer.alloc(0), '203.0.113.1'))?.body.address === 'marco@a.example');
check('an unknown handle: 404', (await a.fed.http('GET', '/.well-known/openfolk/user/nobody', {}, Buffer.alloc(0), '203.0.113.1'))?.status === 404);
check('other paths are not the bridge\'s', await a.fed.http('GET', '/health', {}, Buffer.alloc(0), '203.0.113.1') === null);

check('lookup of someone on the other relay', (await a.fed.lookup('felix@b.example') as { name: string }).name === 'felix');
check('lookup of nobody', await a.fed.lookup('nobody@b.example') === 'unknown');
check('lookup at a relay that is not there', await a.fed.lookup('x@gone.example') === 'unreachable');

check('an envelope goes across', await a.fed.deliver('marco', 'felix@b.example', 'm1', envelope('marco@a.example', 'felix@b.example')) === 'delivered'
    && b.got[0]?.from === 'marco@a.example' && b.got[0].account === 'main', b.got);
check('to an unknown handle: refused', await a.fed.deliver('marco', 'nobody@b.example', 'm2', envelope('marco@a.example', 'nobody@b.example', 'm2')) === 'refused');
check('to a relay that is not there: unreachable', await a.fed.deliver('marco', 'x@gone.example', 'm3', envelope('marco@a.example', 'x@gone.example', 'm3')) === 'unreachable');
files.set('old.example/.well-known/openfolk/relay', 'not found');
check('to a relay without the bridge: unsupported', await a.fed.deliver('marco', 'x@old.example', 'm4', envelope('marco@a.example', 'x@old.example', 'm4')) === 'unsupported');

b.online.delete('main');
check('nobody awake: asleep', await a.fed.deliver('marco', 'felix@b.example', 'm5', envelope('marco@a.example', 'felix@b.example', 'm5')) === 'asleep');
b.online.add('main');
await b.fed.accountAwake('main');
check('… and the relay that knocked hears when a machine is back', a.awake.join() === 'b.example:main', a.awake);
await b.fed.accountAwake('main');
check('… once', a.awake.length === 1);

// what a stranger sends without a valid signature
const body = Buffer.from(JSON.stringify({ from: 'marco@a.example', to: 'felix@b.example', id: 'f1', envelope: envelope('marco@a.example', 'felix@b.example', 'f1') }));
const unsigned = await b.fed.http('POST', '/federation/deliver', {}, body, '203.0.113.9');
check('no signature: 401', unsigned?.status === 401);
const signed = a.fed.signature('POST', '/federation/deliver', body, 'b.example');
check('a signed call is taken', (await b.fed.http('POST', '/federation/deliver', signed, body, '203.0.113.9'))?.status === 200);
check('the same signature over another body: 401', (await b.fed.http('POST', '/federation/deliver', signed, Buffer.from(body.toString().replace('f1', 'f2')), '203.0.113.9'))?.status === 401);
const old = a.fed.signature('POST', '/federation/deliver', body, 'b.example', Date.now() - 10 * 60_000);
check('a signature from ten minutes ago: 401', (await b.fed.http('POST', '/federation/deliver', old, body, '203.0.113.9'))?.status === 401);
const c = relay('c.example');
const lie = Buffer.from(JSON.stringify({ from: 'marco@a.example', to: 'felix@b.example', id: 'f3', envelope: envelope('marco@a.example', 'felix@b.example', 'f3') }));
check('a relay cannot send for another relay\'s addresses: 403', (await b.fed.http('POST', '/federation/deliver', c.fed.signature('POST', '/federation/deliver', lie, 'b.example'), lie, '203.0.113.9'))?.status === 403);

// a domain that points to a relay
files.set('firma.example/.well-known/openfolk', JSON.stringify({ relay: 'a.example' }));
check('a domain not named by the relay does not count', await b.fed.resolve('firma.example') === null);
check('the admin sets the domain: checked against the domain\'s file', await a.fed.set({ domain: 'firma.example' }) === 'ok' && a.fed.relayDocument()!.domain === 'firma.example');
check('a domain that points elsewhere is refused', await b.fed.set({ domain: 'firma.example' }) === 'domain_unverified');
b.fed.forget();
check('now it resolves to the relay', await b.fed.resolve('firma.example') === 'a.example');
check('addresses carry the domain', (await a.fed.http('GET', '/.well-known/openfolk/user/marco', {}, Buffer.alloc(0), '203.0.113.1'))?.body.address === 'marco@firma.example');
b.got.length = 0;
check('mail to the domain arrives at the relay', await b.fed.deliver('felix', 'marco@firma.example', 'd1', envelope('felix@b.example', 'marco@firma.example', 'd1')) === 'delivered' && a.got.at(-1)?.id === 'd1');
check('and from the domain is accepted', await a.fed.deliver('marco', 'felix@b.example', 'd2', envelope('marco@firma.example', 'felix@b.example', 'd2')) === 'delivered' && b.got.at(-1)?.from === 'marco@firma.example', b.got);

// block list, switch, limits
await b.fed.set({ blocked: ['a.example'] });
check('a blocked relay is refused', await a.fed.deliver('marco', 'felix@b.example', 'b1', envelope('marco@firma.example', 'felix@b.example', 'b1')) === 'refused');
await b.fed.set({ blocked: [] });
await b.fed.set({ enabled: false });
check('switched off: nothing in', await a.fed.deliver('marco', 'felix@b.example', 'o1', envelope('marco@firma.example', 'felix@b.example', 'o1')) === 'unsupported');
check('… nothing out', await b.fed.deliver('felix', 'marco@firma.example', 'o2', envelope('felix@b.example', 'marco@firma.example', 'o2')) === 'unsupported');
check('… no documents', await b.fed.http('GET', '/.well-known/openfolk/relay', {}, Buffer.alloc(0), '203.0.113.1') === null);
await b.fed.set({ enabled: true });
let taken = 0;
// a sender of its own, so that the envelopes above do not count
for (let i = 0; i < 30; i++) if (await a.fed.deliver('lisa', 'felix@b.example', `l${i}`, envelope('lisa@firma.example', 'felix@b.example', `l${i}`)) === 'delivered') taken++;
check('one sender: 20 a minute, then refused', taken === 20, taken);

const hostless = new Federation({ dataDir: tmp(), log: () => undefined, request, user: () => null, toAccount: () => false, awake: () => undefined });
check('without a public host the bridge is off', hostless.host === null && hostless.relayDocument() === null);
hostless.seenHost('192.168.1.5:8787', true);
hostless.seenHost('relay.example.org', false);
check('a private address or plain http teaches it nothing', hostless.host === null);
hostless.seenHost('relay.example.org', true);
check('a device signed in over https under a public name does', hostless.host === 'relay.example.org');
hostless.seenHost('other.example.org', true);
check('… and the first name stays', hostless.host === 'relay.example.org');
check('FEDERATION=off wins', new Federation({ dataDir: tmp(), host: 'x.example', off: true, log: () => undefined, request, user: () => null, toAccount: () => false, awake: () => undefined }).host === null);

// ---------------------------------------------------------------- what a hostile relay or stranger tries
const post = (fed: Federation, headers: Record<string, string>, raw: Buffer | (() => Promise<Buffer | null>), where = '/federation/deliver', ip = '203.0.113.50') => fed.http('POST', where, headers, raw, ip);
check('a call for another relay cannot be passed on: 401', (await post(c.fed, a.fed.signature('POST', '/federation/deliver', body, 'b.example'), body))?.status === 401);
let read = 0;
await post(b.fed, { 'x-openfolk-relay': 'a.example' }, () => { read++; return Promise.resolve(body); });
check('without a signature the body is not even read', read === 0);
check('a body that is too large: 413', (await post(b.fed, a.fed.signature('POST', '/federation/deliver', body, 'b.example'), () => Promise.resolve(null)))?.status === 413);
const wakeBody = Buffer.from('{}');
const before = b.awake.length;
await post(b.fed, c.fed.signature('POST', '/federation/awake', wakeBody, 'b.example'), wakeBody, '/federation/awake');
check('a relay nobody wrote to moves nothing with "awake"', b.awake.length === before);
let release: (() => void)[] = [];
const slow = () => post(b.fed, a.fed.signature('POST', '/federation/deliver', body, 'b.example'), () => new Promise((r) => { release.push(() => r(null)); }));
const held = [slow(), slow()];
await new Promise((r) => setTimeout(r, 20));
check('a relay that sends slowly holds at most two places', (await slow())?.status === 503 && release.length === 2);
for (const r of release) r();
await Promise.all(held);
release = [];
check('"awake" without a signature: 401', (await post(b.fed, {}, wakeBody, '/federation/awake'))?.status === 401);
let fetched: string[] = [];
const counted = new Federation({ ...b.fed.deps, dataDir: tmp(), request: (address, o) => { fetched.push(address); return request(address, o); } });
const forged = (host: string) => ({ ...a.fed.signature('POST', '/federation/deliver', body, 'b.example'), 'x-openfolk-relay': host });
for (const h of ['127.0.0.1', 'localhost', '10.0.0.1:8080', 'router.local', 'x.example/../y', 'user@x.example', 'mail.example:25']) await post(counted, forged(h), body);
check('a name that is no public host is never fetched', fetched.length === 0, fetched);
for (let i = 0; i < 5; i++) await post(counted, forged('gone.example'), body);
check('a relay that is not there is asked once a minute', fetched.length === 1, fetched);
fetched = [];
for (let i = 0; i < 50; i++) await post(counted, forged(`r${i}.example`), body);
check('one address makes this relay ask at most 30 strangers a minute', fetched.length <= 30, fetched.length);
fetched = [];
counted.forget();
for (let i = 0; i < 5; i++) {
    const via = Buffer.from(JSON.stringify({ from: `x@victim${i}.example`, to: 'felix@b.example', id: 'v', envelope: envelope(`x@victim${i}.example`, 'felix@b.example', 'v') }));
    await post(counted, c.fed.signature('POST', '/federation/deliver', via, 'b.example'), via, undefined, '203.0.113.60');
}
check('a relay cannot make this one fetch from domains it names', fetched.length <= 1 && !fetched.some((f) => f.includes('victim')), fetched);
for (const [i, bad] of [{ key: 5 }, { key: { a: 1 } }, { key: 'x'.repeat(5000) }, { v: 'abc' }, { v: [2] }, { host: 'a.example' }, { domain: 7 }].entries()) {
    files.set(`bad${i}.example/.well-known/openfolk/relay`, JSON.stringify({ v: [1], host: `bad${i}.example`, key: doc.key, software: {}, ...bad }));
    check(`relay document with ${JSON.stringify(bad).slice(0, 40)}: no relay`, await b.fed.resolve(`bad${i}.example`) === null);
}
files.set('odd.example/.well-known/openfolk/relay', JSON.stringify({ v: [1], host: 'odd.example', key: doc.key, software: 'x' }));
const odd = (u: unknown) => files.set('odd.example/.well-known/openfolk/user/eve', JSON.stringify(u));
odd({ address: 'marco@a.example', name: 'Marco', identity });
check('a relay cannot hand out an address of another one', await b.fed.lookup('eve@odd.example') === 'unknown');
odd({ address: 'eve@odd.example', name: 5, identity });
check('a name that is no text: unknown', await b.fed.lookup('eve@odd.example') === 'unknown');
odd({ address: 'eve@odd.example', name: 'Eve', identity: { v: 1, sign: {}, agree: 1 } });
check('keys that are none: unknown', await b.fed.lookup('eve@odd.example') === 'unknown');
odd({ address: 'eve@odd.example', name: `Eve\u202e\n${'x'.repeat(200)}`, avatar: 'data:image/svg+xml;base64,PHN2Zz4=', identity });
const eve = await b.fed.lookup('eve@odd.example') as { name: string; avatar?: string };
check('a name is cut and cleaned, a picture that is no plain image dropped', eve.name.length === 60 && !/[\u202e\n]/.test(eve.name) && eve.avatar === undefined, eve);
check('nothing of a refused change stays', await b.fed.set({ blocked: ['c.example'], domain: 'firma.example' }) === 'domain_unverified' && b.fed.status().blocked.length === 0);
check('an envelope over the limit does not go out', await a.fed.deliver('marco', 'felix@b.example', 'big', { ...envelope('marco@firma.example', 'felix@b.example', 'big'), data: 'A'.repeat(DELIVER_MAX) }) === 'refused');

// ---------------------------------------------------------------- two real relays, a scripted backend each

type Msg = Record<string, unknown> & { type?: string };
const AGENT = 'agent-token-0123456789ab';
async function realRelay() {
    const r = await startRelay({ port: 0, host: '127.0.0.1', clientToken: 'client-token-0123456789', agentToken: AGENT, dataDir: tmp(), wake: parseWakeConfig({}), log: () => undefined, federation: { insecure: true } });
    return { relay: r, host: `127.0.0.1:${r.port}` };
}
function backend(host: string, machine: string, where = '/ws/agent', more: Record<string, string> = {}) {
    const ws = new WebSocket(`ws://${host}${where}`, { headers: machine ? { authorization: `Bearer ${AGENT}`, 'x-machine': machine, 'x-accounts': '1' } : more });
    const seen: Msg[] = [];
    const waiting: { test: (m: Msg) => boolean; done: (m: Msg | null) => void }[] = [];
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
        send: (m: object) => ws.send(JSON.stringify(m)),
        next: (test: (m: Msg) => boolean, ms = 2000) => new Promise<Msg | null>((done) => {
            const hit = seen.find(test);
            if (hit) return done(hit);
            waiting.push({ test, done });
            setTimeout(() => done(null), ms);
        }),
    };
}

const ra = await realRelay();
const rb = await realRelay();
const deskA = backend(ra.host, 'desk-a');
let deskB = backend(rb.host, 'desk-b');
await Promise.all([deskA.open, deskB.open]);
check('a backend hears its relay\'s address domain', (await deskA.next((m) => m.type === 'federation'))?.domain === ra.host);
deskA.send({ identity });
deskB.send({ identity });
await new Promise((r) => setTimeout(r, 200));
const userDoc = await (await fetch(`http://${rb.host}/.well-known/openfolk/user/main`)).json() as { address: string };
check('the relay hands out the account\'s keys with its address', userDoc.address === `main@${rb.host}`, userDoc);
check('the relay document is served', ((await (await fetch(`http://${ra.host}/.well-known/openfolk/relay`)).json()) as { host: string }).host === ra.host);

deskA.send({ remoteLookup: `main@${rb.host}`, id: 'q1' });
check('a backend looks someone up through its relay', ((await deskA.next((m) => m.type === 'remote_user' && m.id === 'q1'))?.user as { name: string } | undefined)?.name === 'Main');

const e1 = envelope(`main@${ra.host}`, `main@${rb.host}`, 'r1');
deskA.send({ remote: e1, from: 'main', to: `main@${rb.host}`, id: 'r1' });
const arrived = await deskB.next((m) => m.type === 'remote' && m.id === 'r1');
check('an envelope arrives at the other relay\'s backend with the sender\'s address', arrived?.from === `main@${ra.host}` && arrived.to === 'main' && (arrived.envelope as Envelope).data === e1.data, arrived);
check('the sender hears that it was delivered', (await deskA.next((m) => m.type === 'remote_result' && m.id === 'r1'))?.result === 'delivered');

deskB.ws.close();
await new Promise((r) => setTimeout(r, 200));
deskA.send({ remote: envelope(`main@${ra.host}`, `main@${rb.host}`, 'r2'), from: 'main', to: `main@${rb.host}`, id: 'r2' });
check('nobody awake over there: asleep', (await deskA.next((m) => m.type === 'remote_result' && m.id === 'r2'))?.result === 'asleep');
deskB = backend(rb.host, 'desk-b');
await deskB.open;
check('a machine comes back: the sender\'s backend hears it', (await deskA.next((m) => m.type === 'remote_awake'))?.host === rb.host);

deskA.send({ remote: envelope(`boss@${ra.host}`, `main@${rb.host}`, 'r3'), from: 'main', to: `main@${rb.host}`, id: 'r3' });
check('a backend cannot send under another handle', (await deskA.next((m) => m.type === 'remote_result' && m.id === 'r3'))?.result === 'refused');
const big = await fetch(`http://${rb.host}/federation/deliver`, { method: 'POST', body: '{}' });
check('an unsigned call from outside: 401', big.status === 401);

const own = await fetch(`http://${rb.host}/federation/deliver`, { method: 'POST', headers: { 'x-openfolk-relay': '127.0.0.1:1' }, body: 'x'.repeat(100_000) }).then((r) => r.status, () => 401);
check('… also with a large body', own === 401, own);
const page = await fetch(`http://${ra.host}/u/main`);
const html = await page.text();
check('contact page: the address to copy, no script', page.status === 200 && html.includes(`main@${ra.host}`) && !html.includes('<script'), html.slice(0, 200));
check('contact page of nobody: 404', (await fetch(`http://${ra.host}/u/nobody`)).status === 404);


// the settings, and the public name learned from an admin's device
const rc = await startRelay({ port: 0, host: '127.0.0.1', clientToken: 'client-token-0123456789', agentToken: AGENT, dataDir: tmp(), wake: parseWakeConfig({}), log: () => undefined });
const deskC = backend(`127.0.0.1:${rc.port}`, 'desk-c');
await deskC.open;
check('a relay without a public name: no chats across relays', (await deskC.next((m) => m.type === 'federation'))?.domain === null);
async function browser(auth: object, headers: Record<string, string> = {}) {
    const b2 = backend(`127.0.0.1:${rc.port}`, '', '/ws/client', headers);
    await b2.open;
    b2.send({ type: 'auth', ...auth });
    const reply = await b2.next((m) => m.type === 'auth');
    if (reply?.ok !== true) console.log('       sign-in refused:', reply?.code);
    return b2;
}
const outside = { host: 'relay.example.org', 'x-forwarded-proto': 'https' };
const admin = await browser({ token: 'client-token-0123456789' });
admin.send({ type: 'account_create', name: 'Lisa' });
const lisaPair = (await admin.next((m) => m.type === 'account_created'))?.pair as { token: string };
const lisa = await browser({ pair: lisaPair.token }, { ...outside, host: 'wrong.example.org' });
lisa.send({ type: 'federation' });
const hers = await lisa.next((m) => m.type === 'federation');
check('another account signs in and reads the state, without the block list', hers?.enabled === true && !('blocked' in hers), hers);
check('… and does not teach the relay its name', hers?.host === null, hers);
lisa.send({ type: 'federation_set', enabled: false });
check('… nor changes anything', (await lisa.next((m) => m.type === 'error'))?.code === 'not_allowed');
const plain = await browser({ token: 'client-token-0123456789' }, { host: 'plain.example.org', 'x-forwarded-proto': 'ws' });
plain.send({ type: 'federation' });
const unnamed = await plain.next((m) => m.type === 'federation');
check('an admin without TLS (a proxy says ws) does not teach it either', unnamed?.host === null, unnamed);
plain.ws.close();
// Traefik names the scheme of a WebSocket: wss, not https
const adminOutside = await browser({ token: 'client-token-0123456789' }, { ...outside, 'x-forwarded-proto': 'wss' });
check('an admin signs in under the public name: the backends hear the address domain', (await deskC.next((m) => m.type === 'federation' && m.domain !== null))?.domain === 'relay.example.org');
adminOutside.send({ type: 'federation_set', blocked: [5] });
check('a list that is none: invalid', (await adminOutside.next((m) => m.type === 'federation'))?.error === 'invalid');
adminOutside.send({ type: 'federation_set', enabled: false, blocked: ['Bad.Example'] });
const setTo = await adminOutside.next((m) => m.type === 'federation' && m.enabled === false);
check('an admin switches it off and blocks a relay', JSON.stringify(setTo?.blocked) === '["bad.example"]', setTo);
check('… its addresses are gone then', (await fetch(`http://127.0.0.1:${rc.port}/.well-known/openfolk/relay`)).status === 404);
for (const x of [deskC, admin, lisa, adminOutside]) x.ws.close();
await rc.close();
deskA.ws.close();
deskB.ws.close();
await ra.relay.close();
await rb.relay.close();
process.exit(failed ? 1 : 0);
