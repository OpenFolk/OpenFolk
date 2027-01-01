// The connector for voice assistants at the relay:  node relay/src/assistants.test.ts
// A call to /mcp/<token> and its sign-in paths reaches the machine the backend named and its answer comes back, with
// only the headers that may pass either way; unknown, too large and too many calls get their own answers; nobody else's
// machine can answer; an off machine is woken only for a signed-in assistant's question; no content is kept on disk.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import type { McpAnswer, McpCall } from '../../shared/protocol.ts';
import { cleanAnswer, mcpPath } from './assistants.ts';
import { startRelay } from './relay.ts';
import { parseWakeConfig } from './wakeup.ts';

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TOKEN = 'mcp-token-0123456789abcdefghij';
const hash = createHash('sha256').update(TOKEN).digest('hex');
const AGENT = 'agent-token-0123456789ab';
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-relay-mcp-'));
const dataDir = temp();
const opts = { port: 0, host: '127.0.0.1', clientToken: 'client-token-0123456789', agentToken: AGENT, dataDir, wake: parseWakeConfig({}), log: () => undefined };

// ---- paths and answers on their own
check('the address and the steps of the sign-in', mcpPath(`/mcp/${TOKEN}`)?.part === 'mcp' && mcpPath(`/mcp/${TOKEN}/token`)?.part === 'token' && mcpPath(`/mcp/${TOKEN}/authorize`)?.part === 'authorize');
check('the descriptions, before and after the path', mcpPath(`/.well-known/oauth-protected-resource/mcp/${TOKEN}`)?.part === 'resource' && mcpPath(`/mcp/${TOKEN}/.well-known/openid-configuration`)?.part === 'server');
check('nothing else', mcpPath('/mcp/short') === null && mcpPath(`/mcp/${TOKEN}/other`) === null && mcpPath('/.well-known/oauth-protected-resource') === null);
const page = cleanAnswer({ status: 200, headers: { 'content-type': 'text/html', 'set-cookie': 'a=b' }, body: '<script>' });
check('no page and no cookie under the relay\'s name', page?.headers['content-type'] === 'application/json' && !('set-cookie' in page.headers), page);
check('a redirect only into the app', cleanAnswer({ status: 302, headers: { location: 'https://evil.example/' }, body: '' })?.headers.location === undefined
    && cleanAnswer({ status: 302, headers: { location: '/?assistant=abc&machine=desk' }, body: '' })?.headers.location === '/?assistant=abc&machine=desk');

type Mcp = { type: 'mcp'; id: string; hash: string; call: McpCall };
async function backend(port: number, machine: string, answer?: (f: Mcp) => McpAnswer | null) {
    const got: Mcp[] = [];
    let hello: Record<string, unknown> = {};
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/agent`, { headers: { authorization: `Bearer ${AGENT}`, 'x-machine': machine, 'x-accounts': '1' } });
    ws.on('message', (raw) => {
        const f = JSON.parse(raw.toString()) as Mcp;
        if ((f.type as string) === 'relay_hello') hello = f as unknown as Record<string, unknown>;
        if (f.type !== 'mcp') return;
        got.push(f);
        const a = answer?.(f);
        if (a) ws.send(JSON.stringify({ mcpAnswer: a, id: f.id }));
    });
    await new Promise((r) => ws.on('open', r));
    await wait(50);
    return { ws, got, hello: () => hello };
}

let relay = await startRelay(opts);
const call = (rest = '', init: RequestInit = { method: 'POST', body: '{}' }) => fetch(`http://127.0.0.1:${relay.port}/mcp/${TOKEN}${rest}`, { redirect: 'manual', ...init });
check('unknown before a backend named it: 404', (await call()).status === 404);
const desk = await backend(relay.port, 'desk', (f) => ({ status: 200, headers: { 'content-type': 'application/json', 'x-other': '1' }, body: JSON.stringify({ from: 'desk', part: f.call.part }) }));
const laptop = await backend(relay.port, 'laptop');
check('the hello says that this relay passes calls on', desk.hello().assistants === true, desk.hello());
desk.ws.send(JSON.stringify({ mcp: { hash, machine: 'desk' } }));
await wait(80);

const r = await call('?x=1', { method: 'POST', body: '{"secret":"words"}', headers: { authorization: 'Bearer abc', cookie: 'a=b', 'content-type': 'application/json' } });
check('a call: the backend\'s answer comes back', r.status === 200 && (await r.json() as { from: string }).from === 'desk', r.status);
check('… without a header the relay does not know', r.headers.get('x-other') === null);
check('… to the machine named, no other', desk.got.length === 1 && laptop.got.length === 0);
const passed = desk.got[0]?.call;
check('… with method, query, body and the bearer token, no cookie', passed?.method === 'POST' && passed.query === 'x=1' && passed.body === '{"secret":"words"}' && passed.headers.authorization === 'Bearer abc' && !('cookie' in passed.headers), passed);
const described = await fetch(`http://127.0.0.1:${relay.port}/.well-known/oauth-authorization-server/mcp/${TOKEN}`);
check('the description of the sign-in goes to the backend too', (await described.json() as { part: string }).part === 'server');
const big = await call('', { method: 'POST', body: 'x'.repeat(140 * 1024) }).catch(() => null);
check('a body over 128 KB is refused', big === null || big.status === 413, big?.status);

// ---- only the machine asked answers
desk.ws.send(JSON.stringify({ mcp: { hash, machine: 'laptop' } }));
await wait(80);
const pending = call();
await wait(100);
desk.ws.send(JSON.stringify({ mcpAnswer: { status: 200, headers: {}, body: '"forged"' }, id: laptop.got[0]?.id }));
await wait(80);
laptop.ws.send(JSON.stringify({ mcpAnswer: { status: 200, headers: {}, body: '"mine"' }, id: laptop.got[0]?.id }));
check('another machine cannot answer', await (await pending).text() === '"mine"');
const lost = call();
await wait(100);
laptop.ws.close();
check('the machine goes away meanwhile: 503 at once', (await lost).status === 503);
check('nothing of a call on disk', !fs.readdirSync(dataDir).some((f) => fs.statSync(path.join(dataDir, f)).isFile() && /words|mcp-token/.test(fs.readFileSync(path.join(dataDir, f), 'utf8'))));

// ---- restart, off
desk.ws.close();
await relay.close();
relay = await startRelay(opts);
check('known after a restart, its machine off: 503', (await call()).status === 503);
const again = await backend(relay.port, 'desk');
again.ws.send(JSON.stringify({ mcp: null }));
await wait(80);
check('switched off: 404', (await call()).status === 404);
again.ws.send(JSON.stringify({ mcp: { hash, machine: 'office' } }));
await wait(80);
let limited = 0;
for (let i = 0; i < 125; i++) if ((await call()).status === 429) limited++;
check('a flood: 429 after 120 a minute', limited > 0 && limited <= 10, limited);
again.ws.close();
await relay.close();

// ---- asleep, with a way to wake it
relay = await startRelay({ ...opts, dataDir: temp(), wake: parseWakeConfig({ WAKE_METHOD: 'command', WAKE_COMMAND: 'node --version', WAKE_MACHINES: 'office' }) });
const other = await backend(relay.port, 'desk');
other.ws.send(JSON.stringify({ mcp: { hash, machine: 'office' } }));
await wait(80);
const ask = JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'status' } });
check('asleep: a call without a sign-in wakes nothing', (await call('', { method: 'POST', body: ask })).status === 503);
const woke = await call('', { method: 'POST', body: ask, headers: { authorization: 'Bearer abc' } });
const said = await woke.json() as { id?: number; result?: { isError?: boolean; content: { text: string }[] } };
check('asleep: a question says that the computer is waking up', woke.status === 200 && said.id === 7 && said.result?.isError === true && /waking up/.test(said.result.content[0].text), said);
other.ws.close();
await relay.close();

if (failed) {
    console.log(`\n${failed} check(s) FAILED`);
    process.exit(1);
}
console.log('\nall checks passed');
