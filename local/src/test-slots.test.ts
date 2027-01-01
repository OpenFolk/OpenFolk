// Tests for the slots of the test runners (scripts/test-slots.mjs):  node local/src/test-slots.test.ts
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { removeTree } from './remove-tree.ts';

// The desktop app's file lies in the home folder; a home of its own keeps the test away from a running app
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-slots-'));
process.env.USERPROFILE = home;
process.env.HOME = home;
// By variable: the type check covers neither scripts/ nor desktop/
const slotsModule = '../../scripts/test-slots.mjs';
const { inUse, slotCount, testSlot } = await import(slotsModule);
const { watchHandovers } = createRequire(import.meta.url)('../../desktop/handover.js');

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`);
    if (!ok) failures++;
};

// ---- Is somebody at the computer?
const file = path.join(home, '.openfolk', 'handover', 'desktop-app.alive');
check('no desktop app: nobody', !inUse());
const stop = watchHandovers(() => 12.7);
check('the app\'s file, last input 12 s ago: in use', inUse(), fs.readFileSync(file, 'utf8'));
stop();
check('app quit: nobody', !inUse());
const write = (text: string, ageMs = 0) => {
    fs.writeFileSync(file, text);
    const at = new Date(Date.now() - ageMs);
    fs.utimesSync(file, at, at);
};
write('4711 599');
check('just under 10 minutes: in use', inUse());
write('4711 600');
check('10 minutes without input: nobody', !inUse());
write('4711 5', 60_000);
check('a stale file (app crashed): nobody', !inUse());
write('4711');
check('an app that does not say it yet: nobody', !inUse());

// ---- How many slots
check('20 cores: 5, in use 2', slotCount('', 20, false) === 5 && slotCount('', 20, true) === 2);
check('4 cores: 2 either way', slotCount('', 4, false) === 2 && slotCount('', 4, true) === 2);
check('OPENFOLK_TEST_SLOTS wins while in use', slotCount('7', 20, true) === 7 && slotCount('0', 20, true) === 0);

// ---- The number changes while slots are held; addresses of its own, the real slots belong to the runs of this computer
const at = (n: number) => (process.platform === 'win32' ? { path: `\\\\.\\pipe\\openfolk-slots-test-${process.pid}-${n}` } : { path: path.join(home, `slot-${n}`) });
let limit = 5;
const take = (): Promise<() => Promise<void>> => testSlot(() => limit, at);
const within = (p: Promise<unknown>, ms: number) => Promise.race([p.then(() => true), new Promise<boolean>((r) => { setTimeout(() => r(false), ms); })]);
const held = [];
for (let i = 0; i < 5; i++) held.push(await take());
limit = 2;
const sixth = take();
check('lowered to 2 with 5 held: a new one waits', !await within(sixth, 800));
for (const n of [2, 3, 4]) await held[n]();
check('the slots above 2 came free: it still waits', !await within(sixth, 800));
await held[0]();
check('one of the two came free: it goes on', await within(sixth, 3000));
const seventh = take();
check('two held: the next one waits', !await within(seventh, 800));
limit = 5;
check('nobody there any more: the waiting one goes on', await within(seventh, 3000));
await held[1]();
await (await sixth)();
await (await seventh)();

removeTree(home);
console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
