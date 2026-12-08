// A joined machine keeps its name:  node local/src/machine-name-pin.test.ts
// The relay binds a machine's token to its name. Without MACHINE_NAME the backend took the host name at every start,
// and a Mac changes it with the network it is in: every sign-in was refused (2026-12-04). pinMachineName writes the
// name into the .env once, for a machine that joined a relay; nothing else is touched.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pin-'));
const envFile = path.join(dir, '.env');
fs.writeFileSync(envFile, 'RELAY_URL=wss://relay.example/ws/agent\nAGENT_TOKEN=abc\n');
process.env.OPENFOLK_ENV_FILE = envFile;
delete process.env.MACHINE_NAME;
delete process.env.RECHNER;
const { config, pinMachineName } = await import('./config.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const read = () => fs.readFileSync(envFile, 'utf8');

const joined = { RELAY_URL: 'wss://relay.example/ws/agent', AGENT_TOKEN: 'abc' };
check('a joined machine without a name: the name goes into the .env', pinMachineName(joined, envFile) && read().includes(`MACHINE_NAME=${config.machine}\n`), read());
check('… the other lines stay', read().startsWith('RELAY_URL=wss://relay.example/ws/agent\nAGENT_TOKEN=abc\n'), read());

fs.writeFileSync(envFile, 'MACHINE_NAME=desk\n');
check('a name of its own stays as it is', !pinMachineName({ ...joined, MACHINE_NAME: 'desk' }, envFile) && read() === 'MACHINE_NAME=desk\n', read());

fs.writeFileSync(envFile, '');
check('with the embedded relay nothing is written', !pinMachineName({}, envFile) && read() === '', read());
check('a relay without a token of this machine: nothing either', !pinMachineName({ RELAY_URL: 'wss://relay.example/ws/agent' }, envFile) && read() === '', read());

fs.rmSync(dir, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
