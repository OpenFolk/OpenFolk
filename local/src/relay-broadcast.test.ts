// Tests for frames to every browser while none is connected:  node local/src/relay-broadcast.test.ts
// The relay tells the backend every browser that connects and leaves, all of them again after each connect. While an
// account has none, a frame to everyone is not sent at all (the relay would drop it); an answer to one browser always is.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';

const wss = new WebSocketServer({ port: 0 });
await new Promise((r) => wss.once('listening', r));
const port = (wss.address() as { port: number }).port;
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-broadcast-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.RELAY_URL = `ws://127.0.0.1:${port}/ws/agent`;
process.env.AGENT_TOKEN = 'test-agent-token-0123456789abcdef'; // gitleaks:allow
process.env.MACHINE_NAME = 'nas';
const { RelayClient } = await import('./relay-client.ts');
type Router = Parameters<InstanceType<typeof RelayClient>['setRouter']>[0];

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));

/** What the relay got from the backend: the frames to browsers (encrypted: 'f' each), with the browser they are for and their account. */
let got: { type: string; cid?: string; account?: string }[] = [];
let relay: WebSocket | undefined;
wss.on('connection', (ws) => {
    relay = ws;
    ws.on('message', (raw) => {
        const m = JSON.parse(String(raw)) as { frame?: { type: string }; cid?: string; account?: string };
        if (m.frame) got.push({ type: m.frame.type, ...(m.cid ? { cid: m.cid } : {}), ...(m.account ? { account: m.account } : {}) });
    });
    ws.send(JSON.stringify({ type: 'agents', online: ['nas'] }));
});
const greeted: string[] = [];
const handler = { greet: (cid: string) => { greeted.push(cid); }, leave: () => undefined, updateAgents: () => undefined, handle: () => undefined };
const client = new RelayClient();
(client as unknown as { log: (s: string) => void }).log = () => undefined;
client.setRouter({ handler: () => handler, all: () => [handler], relayAccounts: () => undefined } as unknown as Router);
client.start();
for (let i = 0; i < 60 && !relay; i++) await wait(50);
await wait();
const types = () => got.map((f) => `f${f.cid ? `>${f.cid}` : ''}${f.account ? `@${f.account}` : ''}`).join();

client.send({ type: 'delta', chatId: 'x', botId: 'x', text: 'a' }, undefined, 'main');
client.send({ type: 'error', message: 'to one' }, 'c9', 'main');
await wait();
check('no browser: a frame to everyone stays here, an answer to one browser goes', types() === 'f>c9', types());

got = [];
relay!.send(JSON.stringify({ type: 'client_open', cid: 'c1' }));
relay!.send(JSON.stringify({ type: 'client_open', cid: 'c2', account: 'anna' }));
await wait();
client.send({ type: 'delta', chatId: 'x', botId: 'x', text: 'b' }, undefined, 'main');
client.send({ type: 'delta', chatId: 'y', botId: 'y', text: 'c' }, undefined, 'anna');
client.send({ type: 'delta', chatId: 'z', botId: 'z', text: 'd' }, undefined, 'ben');
await wait();
check('a browser connected: its account gets the frames to everyone, an account without one does not', greeted.join() === 'c1,c2' && types() === 'f,f@anna', { greeted, types: types() });

got = [];
relay!.send(JSON.stringify({ type: 'client_close', cid: 'c1' }));
await wait();
client.send({ type: 'delta', chatId: 'x', botId: 'x', text: 'e' }, undefined, 'main');
client.send({ type: 'delta', chatId: 'y', botId: 'y', text: 'f' }, undefined, 'anna');
await wait();
check('the last browser of an account left: nothing more for it', types() === 'f@anna', types());

// a new connection: the relay names the browsers again; until it does, nobody is assumed
got = [];
const before = relay;
relay!.close();
for (let i = 0; i < 200 && relay === before; i++) await wait(50);
await wait();
client.send({ type: 'delta', chatId: 'y', botId: 'y', text: 'g' }, undefined, 'anna');
await wait();
const early = types();
relay!.send(JSON.stringify({ type: 'client_open', cid: 'c2', account: 'anna' }));
await wait();
client.send({ type: 'delta', chatId: 'y', botId: 'y', text: 'h' }, undefined, 'anna');
await wait();
check('after a new connection: only once the relay has named the browsers again', relay !== before && early === '' && types() === 'f@anna', { early, types: types() });

client.stop();
wss.close();
console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
