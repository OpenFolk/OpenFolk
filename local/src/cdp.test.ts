// The CDP client: answers by id, errors, events with their session, the end.
//   node local/src/cdp.test.ts
import { WebSocketServer } from 'ws';
import { connectCdp } from './cdp.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || !detail ? '' : `: ${detail}`}`); if (!ok) failed++; };

const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
await new Promise((ok) => wss.once('listening', ok));
wss.on('connection', (s) => s.on('message', (raw) => {
    const m = JSON.parse(String(raw)) as { id: number; method: string; params: unknown; sessionId?: string };
    if (m.method === 'Fail.now') s.send(JSON.stringify({ id: m.id, error: { message: 'nope' } }));
    else if (m.method === 'Bye.now') s.close();
    else {
        s.send(JSON.stringify({ method: 'Some.event', params: { n: 1 }, sessionId: m.sessionId }));
        s.send(JSON.stringify({ id: m.id, result: { echo: m.params, session: m.sessionId ?? null } }));
    }
}));
const port = (wss.address() as { port: number }).port;

const cdp = await connectCdp(`ws://127.0.0.1:${port}`);
const events: unknown[] = [];
cdp.on((method, params, sessionId) => events.push([method, params, sessionId]));
const r = await cdp.call<{ echo: unknown; session: string | null }>('Any.thing', { a: 1 }, 'S1');
check('an answer comes back by its id, with the session', JSON.stringify(r) === '{"echo":{"a":1},"session":"S1"}', JSON.stringify(r));
check('events reach the listener with their session', JSON.stringify(events) === '[["Some.event",{"n":1},"S1"]]', JSON.stringify(events));
const err = await cdp.call('Fail.now').catch((e: Error) => e.message);
check('an error rejects with its message', err === 'nope', String(err));
let closed = 0;
cdp.onClose(() => { closed++; });
const lost = await cdp.call('Bye.now').catch((e: Error) => e.message);
check('calls open at the end are rejected', lost === 'browser connection closed', String(lost));
check('the end is reported once', closed === 1, String(closed));
const after = await cdp.call('Any.thing').catch((e: Error) => e.message);
check('a call after the end is rejected at once', after === 'browser connection closed', String(after));

wss.close();
await new Promise((ok) => wss.once('close', ok));
const refused = await connectCdp(`ws://127.0.0.1:${port}`).catch((e: Error) => e.message);
check('a browser that is not there: the connect fails', refused === 'browser not reachable', String(refused));
const silent = await connectCdp(`ws://127.0.0.1:${port}`, 1).catch((e: Error) => e.message);
check('… and one that does not answer in time', silent === 'browser did not answer' || silent === 'browser not reachable', String(silent));

process.exit(failed ? 1 : 0);
