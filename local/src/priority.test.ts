// Tests for the priorities of the backend and the agents:  node local/src/priority.test.ts
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { backendFirst, runBelow } from './priority.ts';
import { RpcProcess } from './rpc.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const { PRIORITY_NORMAL: NORMAL, PRIORITY_BELOW_NORMAL: BELOW } = os.constants.priority;
const windows = process.platform === 'win32';
const IDLE = 'setInterval(() => {}, 1000)';
const start = async (file: string, args: string[]) => {
    const p = spawn(file, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    await once(p, 'spawn');
    return p;
};

// As the scheduled task starts it. Elsewhere a lowered priority could not be raised again without root
if (windows) os.setPriority(BELOW);
const before = os.getPriority();
backendFirst();
check('the backend runs at normal priority', os.getPriority() === (windows ? NORMAL : before), os.getPriority());

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-priority-'));
const claude = path.join(dir, windows ? 'claude.exe' : 'claude');
fs.copyFileSync(process.execPath, claude);
fs.chmodSync(claude, 0o755);

// The stand-in for Claude Code starts a process itself, as its shell does, and tells that one's pid
const agent = await start(claude, ['-e', `const p = require('child_process').spawn(process.execPath, ['-e', '${IDLE}'], { stdio: 'ignore' }); console.log(p.pid); process.on('exit', () => p.kill()); setTimeout(() => process.exit(), 4000)`]);
check('Claude Code runs below the backend', os.getPriority(agent.pid) === BELOW, os.getPriority(agent.pid));
const [line] = await once(agent.stdout!, 'data') as [Buffer];
check('what it starts inherits that', os.getPriority(Number(String(line))) === BELOW, os.getPriority(Number(String(line))));

const other = await start(process.execPath, ['-e', IDLE]);
check('other processes keep the priority of the backend', os.getPriority(other.pid) === os.getPriority(), os.getPriority(other.pid));

const rpc = new RpcProcess('Agent', process.execPath, ['-e', IDLE], process.env);
check('Codex and the ACP agents run below the backend', os.getPriority((rpc as unknown as { p: ChildProcess }).p.pid) === BELOW);
rpc.stop();

let threw = false;
try { runBelow(undefined); runBelow(2 ** 30); } catch { threw = true; }
check('a process that is gone is no error', !threw);

const gone = once(agent, 'exit');
other.kill();
await gone;
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
console.log(failures ? `${failures} failed` : 'all tests passed');
process.exit(failures ? 1 : 0);
