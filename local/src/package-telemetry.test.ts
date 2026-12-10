// Tests for the measurement of agent packages:  node local/src/package-telemetry.test.ts
// Off by default and then nothing is kept; with consent an installation, its active weeks and the people classes are
// kept with a random id only; withdrawing deletes everything; nothing is sent in stage 1.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pkgtel-'));
process.env.ROUTINES_FILE ??= 'off';
const { SEND, consent, forgetBot, noteTurn, pendingEvents, recordInstall, setConsent, weekly } = await import('./package-telemetry.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const day = 24 * 3600_000;
const t0 = new Date('2026-12-01T10:00:00Z');

check('nothing is sent in stage 1', SEND === false);
check('off by default', consent() === false);
recordInstall({ botId: 'susanne', packageId: 'flowdesk/support', version: 'v1.0.0', engine: 'claude', openfolk: '0.9.0', people: 2 }, t0);
noteTurn('susanne', t0.getTime() + day);
check('without consent nothing is kept', pendingEvents().length === 0 && weekly(5, t0.getTime() + 30 * day) === 0);

setConsent(true, t0);
recordInstall({ botId: 'susanne', packageId: 'flowdesk/support', version: 'v1.0.0', engine: 'claude', openfolk: '0.9.0', people: 2 }, t0);
const install = pendingEvents()[0];
check('an installation event with a random id, no bot or account', install.kind === 'install' && /^[a-f0-9]{24}$/.test(install.installation) && !JSON.stringify(install).includes('susanne'), install);
noteTurn('susanne', t0.getTime() + 2 * day);
noteTurn('susanne', t0.getTime() + 3 * day);
noteTurn('susanne', t0.getTime() + 22 * day);
check('a week not over yet is not reported', weekly(2, t0.getTime() + 6 * day) === 0);
weekly(3, t0.getTime() + 7 * day + 1);
const added = 2 + weekly(10, t0.getTime() + 28 * day + 1);
const ev = pendingEvents();
const active = ev.filter((e) => e.kind === 'active').map((e) => (e.kind === 'active' ? `${e.week}:${e.active}` : ''));
check('four weeks over: active in weeks 1 and 4', added === 8 && active.join() === '1:true,2:false,3:false,4:true', active);
const invites = ev.filter((e) => e.kind === 'invite').map((e) => (e.kind === 'invite' ? e.people : ''));
check('people only in classes: who came since the last report, in the week reported last', invites.join() === '1,0,0,>5', invites);
check('each week is reported once', weekly(2, t0.getTime() + 28 * day + 2) === 0);
check('all events of one installation carry the same id', ev.every((e) => e.installation === install.installation));
weekly(2, t0.getTime() + 70 * day);
check('after eight weeks the installation is forgotten', pendingEvents().filter((e) => e.kind === 'active').length === 8 && (noteTurn('susanne', t0.getTime() + 71 * day), weekly(2, t0.getTime() + 80 * day)) === 0);

recordInstall({ botId: 'vera', packageId: 'flowdesk/sales', version: 'v1.0.0', engine: 'codex', openfolk: '0.9.0', people: 2 }, t0);
forgetBot('vera');
check('a deleted bot reports no more weeks', weekly(2, t0.getTime() + 20 * day) === 0);

setConsent(false);
check('withdrawing deletes the events and ids', consent() === false && pendingEvents().length === 0);

if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
