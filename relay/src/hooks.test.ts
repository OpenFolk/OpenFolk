// Webhooks at the relay:  node relay/src/hooks.test.ts
// A backend reports its routines' hooks as hashes; POST /hook/<token> reaches the bot's machine as a 'hook' frame,
// with the content only for a hook that asks for it; unknown addresses, other methods, an off machine and a flood get
// their own answers; the list survives a restart without the token in it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { hookHash } from './hooks.ts';
import { startRelay } from './relay.ts';
import { parseWakeConfig } from './wakeup.ts';

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};
const quiet = () => undefined;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-relay-hooks-'));
const AGENT = 'agent-token-0123456789ab';
const opts = { port: 0, host: '127.0.0.1', clientToken: 'client-token-0123456789', agentToken: AGENT, dataDir, wake: parseWakeConfig({}), log: quiet };

const BELL = 'bell-token-0123456789abcdefghij';
const FULL = 'full-token-0123456789abcdefghij';
const AWAY = 'away-token-0123456789abcdefghij';

/** A backend of machine `machine`: collects what the relay sends. */
async function backend(port: number, machine: string) {
    const got: Record<string, unknown>[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/agent`, { headers: { authorization: `Bearer ${AGENT}`, 'x-machine': machine, 'x-accounts': '1' } });
    ws.on('message', (raw) => got.push(JSON.parse(raw.toString()) as Record<string, unknown>));
    await new Promise((r) => ws.on('open', r));
    return { ws, got, hooks: () => got.filter((f) => f.type === 'hook') };
}

let relay = await startRelay(opts);
const base = () => `http://127.0.0.1:${relay.port}`;
const call = (token: string, init: RequestInit = { method: 'POST' }) => fetch(`${base()}/hook/${token}`, init);

const desk = await backend(relay.port, 'desk');
desk.ws.send(JSON.stringify({
    hooks: [
        { hash: hookHash(BELL), routineId: 'r-bell', machine: 'desk', wake: false, payload: false },
        { hash: hookHash(FULL), routineId: 'r-full', machine: '', wake: false, payload: true },
        { hash: hookHash(AWAY), routineId: 'r-away', machine: 'office', wake: false, payload: false },
        { hash: 'not a hash', routineId: 'r-bad', machine: 'desk', wake: false, payload: false },
    ],
}));
await wait(100);

const bell = await call(BELL, { method: 'POST', body: '{"secret":"stays out"}', headers: { 'content-type': 'application/json' } });
await wait(100);
check('bell: 202, started', bell.status === 202 && (await bell.json() as { started?: boolean }).started === true, bell.status);
const bellFrame = desk.hooks().find((f) => f.routineId === 'r-bell');
check('bell: the frame names routine and hash, at a time', bellFrame?.hash === hookHash(BELL) && typeof bellFrame.at === 'string', bellFrame);
check('bell: no content passes', bellFrame !== undefined && !('call' in bellFrame) && !JSON.stringify(desk.got).includes('stays out'));

const full = await call(`${FULL}?ref=main`, {
    method: 'POST', body: '{"action":"opened"}',
    headers: { 'content-type': 'application/json', 'x-github-event': 'issues', 'x-hub-signature-256': 'sha256=ab', authorization: 'Bearer private', cookie: 'a=b' },
});
await wait(100);
const fullFrame = desk.hooks().find((f) => f.routineId === 'r-full') as { call?: { method: string; query: string; headers: Record<string, string>; body: string } } | undefined;
check('content: 202 to any awake machine of the account', full.status === 202 && !!fullFrame, full.status);
check('content: method, query and body passed on', fullFrame?.call?.method === 'POST' && fullFrame.call.query === 'ref=main' && fullFrame.call.body === '{"action":"opened"}', fullFrame?.call);
check('content: event and signature headers, not authorization or cookies', fullFrame?.call?.headers['x-github-event'] === 'issues' && fullFrame.call.headers['x-hub-signature-256'] === 'sha256=ab'
    && !('authorization' in fullFrame.call.headers) && !('cookie' in fullFrame.call.headers), fullFrame?.call?.headers);

const big = await call(FULL, { method: 'POST', body: 'x'.repeat(70 * 1024) }).catch(() => null);
check('content: a body over 64 KB refused (413)', big === null || big.status === 413, big?.status);

const away = await call(AWAY);
check('machine off, no wake: 503', away.status === 503, away.status);
check('unknown address: 404', (await call('unknown-token-0123456789abcdefghij')).status === 404);
check('not an address at all: 404', (await call('x')).status === 404);
check('GET: 405', (await call(BELL, { method: 'GET' })).status === 405);
check('the broken entry was dropped', (await call('x'.repeat(30))).status === 404);

let limited = 0;
for (let i = 0; i < 25; i++) if ((await call(BELL)).status === 429) limited++;
check('a flood on one hook: 429 after 20 a minute', limited >= 5, limited);

// ---- the list survives a restart, without the token
const stored = fs.readFileSync(path.join(dataDir, 'hooks.json'), 'utf8');
check('stored: hashes, no token', stored.includes(hookHash(BELL)) && !stored.includes(BELL));
desk.ws.close();
await relay.close();
relay = await startRelay(opts);
const again = await backend(relay.port, 'desk');
const after = await call(FULL, { method: 'POST', body: '{}' });
await wait(100);
check('after a restart: known before the backend reports again', after.status === 202 && again.hooks().length === 1, after.status);

// ---- an empty list removes the account's hooks
again.ws.send(JSON.stringify({ hooks: [] }));
await wait(100);
check('an empty list: the address is gone', (await call(FULL)).status === 404);

again.ws.close();
await relay.close();

// ---- a machine that is off: woken, the call handed over when its backend connects
const waking = await startRelay({ ...opts, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-relay-hooks-')), wake: parseWakeConfig({ WAKE_METHOD: 'command', WAKE_COMMAND: 'node --version', WAKE_MACHINES: 'office' }) });
const wbase = `http://127.0.0.1:${waking.port}`;
const reporter = await backend(waking.port, 'desk');
reporter.ws.send(JSON.stringify({ hooks: [{ hash: hookHash(AWAY), routineId: 'r-away', machine: 'office', wake: true, payload: true }] }));
await wait(100);
const w1 = await fetch(`${wbase}/hook/${AWAY}`, { method: 'POST', body: 'first' });
const w2 = await fetch(`${wbase}/hook/${AWAY}`, { method: 'POST', body: 'second' });
check('machine off with wake: 202, waking', w1.status === 202 && (await w1.json() as { waking?: boolean }).waking === true && w2.status === 202, [w1.status, w2.status]);
check('not handed to another machine meanwhile', reporter.hooks().length === 0);
const office = await backend(waking.port, 'office');
await wait(150);
const handed = office.hooks() as { routineId: string; woken?: boolean; call?: { body: string } }[];
check('on connecting: the newest call, marked as woken', handed.length === 1 && handed[0].routineId === 'r-away' && handed[0].woken === true && handed[0].call?.body === 'second', handed);
reporter.ws.close();
office.ws.close();
await waking.close();

if (failed) {
    console.log(`\n${failed} check(s) FAILED`);
    process.exit(1);
}
console.log('\nall checks passed');
