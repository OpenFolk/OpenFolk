// A computer that signs in under the name of a connected machine (bridge.ts connectAgent): a .env copied with
// MACHINE_NAME took the name along, and the relay turned that computer away for good while the app said it slept
// (2026-12-17). With the computer names (X-Host) the relay names it to the app and warns, also behind the same router,
// and still takes a restart from the same computer for one.
//   node relay/src/machine-clash.test.ts
import { Bridge } from './bridge.ts';
import type { AgentInbound, ServerFrame } from '../../shared/protocol.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAIL  '} ${name}${ok || detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`);
    if (!ok) failed++;
};

/** A socket as the bridge sees it; `alive` answers the relay's ping. */
function fakeSocket(alive = true) {
    const once: Record<string, ((...args: unknown[]) => void)[]> = {};
    const received: unknown[] = [];
    let closed: number | null = null;
    const ws = {
        OPEN: 1, readyState: 1,
        on: () => undefined,
        once: (event: string, fn: (...args: unknown[]) => void) => { (once[event] = once[event] ?? []).push(fn); },
        off: (event: string, fn: (...args: unknown[]) => void) => { once[event] = (once[event] ?? []).filter((f) => f !== fn); },
        send: (raw: string) => { received.push(JSON.parse(raw)); },
        close: (code: number) => { closed = code; },
        terminate: () => undefined,
        ping: () => { if (alive) setTimeout(() => { const fns = once.pong ?? []; once.pong = []; fns.forEach((fn) => fn()); }, 0); },
    };
    return { ws, received, closedWith: () => closed };
}

const bridge = new Bridge(() => undefined);
const browser = fakeSocket();
bridge.connectClient(browser.ws as never, '203.0.113.50', 'phone');
const lastAgents = () => (browser.received as ServerFrame[]).findLast((f) => f.type === 'agents') as Extract<ServerFrame, { type: 'agents' }> | undefined;

const desk = fakeSocket();
await bridge.connectAgent(desk.ws as never, '198.51.100.1', 'desk', true, undefined, 'desk');
check('the machine is in', lastAgents()?.online.includes('desk') === true && !lastAgents()?.clashes, lastAgents());

// behind the same router as desk: the address alone would take it for a restart
const copy = fakeSocket();
await bridge.connectAgent(copy.ws as never, '198.51.100.1', 'desk', true, undefined, 'laptop');
check('another computer under the name: turned away', copy.closedWith() === 4009, copy.closedWith());
const clash = lastAgents()?.clashes?.[0];
check('… the app hears which computer, under which name', clash?.machine === 'desk' && clash.host === 'laptop' && Boolean(Date.parse(clash.at)), lastAgents());
const warning = (desk.received as AgentInbound[]).find((f) => 'type' in f && f.type === 'warning');
check('… and the machine is warned with the computer\'s name, also from the same address',
    !!warning && 'params' in warning && warning.params.host === 'laptop' && warning.params.machine === 'desk', warning);

// the same computer starting again while its predecessor still answers: a restart, nothing to name
const restart = fakeSocket();
await bridge.connectAgent(restart.ws as never, '198.51.100.1', 'desk', true, undefined, 'desk');
check('a restart of the same computer: turned away, but no clash', restart.closedWith() === 4009 && lastAgents()?.clashes?.length === 1, lastAgents()?.clashes);

// a backend before X-Host: as before, the address decides, nothing is named
const old = fakeSocket();
await bridge.connectAgent(old.ws as never, '198.51.100.9', 'desk', true);
check('a backend without a computer name: turned away, no clash added', old.closedWith() === 4009 && lastAgents()?.clashes?.length === 1);

// the line removed there, the computer comes in under its own name: the notice goes
const fixed = fakeSocket();
await bridge.connectAgent(fixed.ws as never, '198.51.100.1', 'laptop', true, undefined, 'laptop');
check('in under its own name: the notice is gone', lastAgents()?.online.includes('laptop') === true && !lastAgents()?.clashes, lastAgents());

if (failed) process.exit(1);
console.log('all machine clash tests passed');
