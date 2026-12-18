// A machine keeps its name:  node local/src/machine-name-pin.test.ts
// The relay binds a machine's token to its name. Without MACHINE_NAME the backend took the host name at every start,
// and a Mac changes it with the network it is in: every sign-in was refused (2026-12-04). pinMachineName keeps the
// name in the data folder, not in the .env: a .env copied to a second computer took the name along, and the relay turned
// that computer away as a second sign-in of the first (2026-12-17).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pin-'));
const envFile = path.join(dir, '.env');
fs.writeFileSync(envFile, 'RELAY_URL=wss://relay.example/ws/agent\nAGENT_TOKEN=abc\n');
process.env.OPENFOLK_ENV_FILE = envFile;
// a data folder of its own before anything reads the configuration: the bots below are written there
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pin-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = '';
delete process.env.MACHINE_NAME;
delete process.env.RECHNER;
const { config, pinMachineName, pinnedName, machineName } = await import('./config.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const read = () => fs.readFileSync(envFile, 'utf8');
const own = machineName(process.env.COMPUTERNAME || os.hostname());
const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pin-d-'));

const joined = { RELAY_URL: 'wss://relay.example/ws/agent', AGENT_TOKEN: 'abc' };
let data = fresh();
check('a joined machine without a name: the name is kept in the data folder', pinMachineName(joined, envFile, data) === 'pinned' && pinnedName(data) === config.machine, pinnedName(data));
check('… and the .env stays as it is', read() === 'RELAY_URL=wss://relay.example/ws/agent\nAGENT_TOKEN=abc\n', read());
check('… once: nothing the next time', pinMachineName(joined, envFile, data) === null);

data = fresh();
fs.writeFileSync(envFile, 'MACHINE_NAME=desk\n');
check('a name of its own other than the computer\'s stays in the .env', pinMachineName({ ...joined, MACHINE_NAME: 'desk' }, envFile, data) === null && read() === 'MACHINE_NAME=desk\n' && pinnedName(data) === '', read());

// the pin of 2026-12-15 had written the computer's own name into the .env: it moves to the data folder
fs.writeFileSync(envFile, `RELAY_URL=x\nMACHINE_NAME=${own}\nAGENT_TOKEN=abc\n`);
check('the computer\'s own name in the .env moves to the data folder', pinMachineName({ ...joined, MACHINE_NAME: own }, envFile, data) === 'moved' && pinnedName(data) === own, pinnedName(data));
check('… the line leaves the .env, the others stay', read() === 'RELAY_URL=x\nAGENT_TOKEN=abc\n', read());

data = fresh();
fs.writeFileSync(envFile, '');
check('a name from the environment, not the .env: nothing moves', pinMachineName({ ...joined, MACHINE_NAME: own }, envFile, data) === null && read() === '' && pinnedName(data) === '');

check('a relay without a token of this machine: nothing, the join writes the name', pinMachineName({ RELAY_URL: 'wss://relay.example/ws/agent' }, envFile, data) === null && pinnedName(data) === '');
// the embedded relay (also the desktop app's "on this computer"): a Mac's host name changed and its bots slept (2026-12-15)
check('with the embedded relay the name stays too', pinMachineName({}, envFile, data) === 'pinned' && pinnedName(data) === config.machine && read() === '');

// the bots of this machine under a former name move to the one that stays; a bot whose folder is not here does not
const here = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pin-bot-'));
const bots = await import('./bots.ts');
bots.saveBots([
    { id: 'ada', name: 'Ada', role: '', model: 'default', tone: '', avatar: '', approval: 'risky', machine: 'd9911fd1-old', folder: here, createdAt: '', updatedAt: '' },
    { id: 'bob', name: 'Bob', role: '', model: 'default', tone: '', avatar: '', approval: 'risky', machine: 'laptop', folder: path.join(here, 'not-here'), createdAt: '', updatedAt: '' },
    { id: 'cid', name: 'Cid', role: '', model: 'default', tone: '', avatar: '', approval: 'risky', machine: config.machine, folder: here, createdAt: '', updatedAt: '' },
] as never);
const moved = bots.adoptBots(config.machine);
check('a bot of a former name with its folder here moves, the others stay', moved.join() === 'ada' && bots.findBot('ada')!.machine === config.machine && bots.findBot('bob')!.machine === 'laptop' && bots.findBot('cid')!.machine === config.machine, { moved, bots: bots.loadBots().map((b) => [b.id, b.machine]) });
check('… and nothing more the next time', bots.adoptBots(config.machine).length === 0);

fs.rmSync(dir, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
