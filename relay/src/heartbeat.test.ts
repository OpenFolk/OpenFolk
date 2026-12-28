// A machine without a pong: dead or only slow (heartbeat.ts), and the limit of what waits for one (bridge.ts).
//   node relay/src/heartbeat.test.ts
import { Bridge } from './bridge.ts';
import { nextBacklog, type Backlog } from './heartbeat.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAIL  '} ${name}${ok || detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`);
    if (!ok) failed++;
};
const MB = 1024 * 1024;
const rounds = (...bytes: number[]) => {
    let b: Backlog | undefined;
    return bytes.map((n) => (b = nextBacklog(b, n)).reading);
};
check('nothing waiting: only the pong counts', rounds(0, 0).every((r) => !r));
check('less waiting than before: still reading', rounds(500_000, 300_000)[1] === true);
check('a little waiting and nothing goes out: dead', rounds(5000, 5000).every((r) => !r));
const large = rounds(...Array<number>(6).fill(7 * MB));
check('a large frame gets four rounds, then the machine counts as dead', large.join() === 'true,true,true,true,false,false', large);

function socket() {
    const handlers: Record<string, ((...a: unknown[]) => void)[]> = {};
    const s = {
        OPEN: 1, readyState: 1, bufferedAmount: 0, sent: 0, terminated: false,
        on: (e: string, fn: (...a: unknown[]) => void) => { (handlers[e] ??= []).push(fn); }, once: () => undefined, off: () => undefined,
        send: () => { s.sent++; }, close: () => undefined, ping: () => undefined,
        terminate: () => { s.terminated = true; s.readyState = 3; (handlers.close ?? []).forEach((fn) => fn(1006)); },
        message: (d: unknown) => (handlers.message ?? []).forEach((fn) => fn(Buffer.from(JSON.stringify(d)))),
    };
    return s;
}
const bridge = new Bridge(() => undefined);
const desk = socket();
const slow = socket();
await bridge.connectAgent(desk as never, '203.0.113.1', 'desk', true);
await bridge.connectAgent(slow as never, '203.0.113.2', 'slow', true);
const before = slow.sent;
slow.bufferedAmount = 10 * MB;
desk.message({ peer: { kind: 'e2e' }, to: 'slow' });
check('a few MB waiting: passed on', slow.sent === before + 1 && !slow.terminated);
slow.bufferedAmount = 60 * MB;
desk.message({ peer: { kind: 'e2e' }, to: 'slow' });
check('too much waiting: dropped instead of filling the relay', slow.terminated && slow.sent === before + 1);
check('the other machine stays', !desk.terminated && bridge.online().join() === 'desk', bridge.online());

process.exit(failed ? 1 : 0);
