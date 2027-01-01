// Tests for device keys and TOTP:  node relay/src/devices.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEVICE_IDLE_MS, Devices, INVITATION_TTL_MS, LAST_SEEN_SAVE_MS, PAIRING_TTL_MS, totpCode, totpVerify, totpVerifyOnce } from './devices.ts';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok    ' : 'FAIL  '} ${name}`); if (!ok) failed++; };

// RFC 6238, appendix B: secret "12345678901234567890" (Base32 GEZDGNBVGY3TQOJQ…), SHA-1, 8 digits 94287082 at T=59 s
const RFC = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
check('TOTP: RFC 6238 test vector (last 6 digits 287082)', totpCode(RFC, 59_000) === '287082');
check('TOTP: RFC 6238 at T=1111111109 (081804)', totpCode(RFC, 1111111109_000) === '081804');
check('TOTP: code of the previous window is still valid', totpVerify(RFC, totpCode(RFC, 1_000_000_000_000 - 30_000), 1_000_000_000_000));
check('TOTP: code from two windows ago is not valid', !totpVerify(RFC, totpCode(RFC, 1_000_000_000_000 - 60_000), 1_000_000_000_000));
check('TOTP: garbage is rejected', !totpVerify(RFC, 'abc123') && !totpVerify(RFC, '12345'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-devices-'));
const d = new Devices(dir);
const { device, token } = d.create('Test phone', '203.0.113.5');
check('creating a device returns the key <id>.<secret>', token.startsWith(device.id + '.') && token.length > 40);
const stored = fs.readFileSync(path.join(dir, 'devices.json'), 'utf8');
check('file contains only the hash, not the key', !stored.includes(token.split('.')[1]) && /"hash": "[0-9a-f]{64}"/.test(stored));
check('stored with English field names', /"created":/.test(stored) && /"lastSeen":/.test(stored) && !/erstellt|zuletzt/.test(stored));
check('correct key is accepted', d.verify(token, '203.0.113.6')?.id === device.id);
check('wrong secret is rejected', d.verify(`${device.id}.wrong`, 'x') === null);
check('foreign id is rejected', d.verify('000000000000.' + token.split('.')[1], 'x') === null);
check('list after reloading from the file', new Devices(dir).all().length === 1);
check('logging out removes the device', d.remove(device.id) && d.verify(token, 'x') === null);
const a = d.create('Chrome on Windows', '198.51.100.1');
const b = d.create('Chrome on Windows', '198.51.100.1');
check('unused device with the same name and address is replaced', d.all().filter((x) => x.name === 'Chrome on Windows').length === 1 && d.verify(a.token, 'x') === null && d.verify(b.token, '198.51.100.1') !== null);
const c = d.create('Chrome on Windows', '198.51.100.1');
check('used device stays', d.all().filter((x) => x.name === 'Chrome on Windows').length === 2 && d.verify(b.token, 'x') !== null && !!c);

// ---- pairing links: one-time tokens a backend mints for a new device
const now = 1_800_000_000_000;
const p = d.createPairing(now);
check('pairing token is long and expires in 15 minutes', p.token.length >= 32 && p.expiresAt === new Date(now + PAIRING_TTL_MS).toISOString());
check('unknown token is refused', d.redeemPairing('nope', 'Phone', '1.2.3.4', now) === null);
const paired = d.redeemPairing(p.token, 'Phone', '1.2.3.4', now + 60_000);
check('token signs a device in and returns its key', !!paired && paired.token.startsWith(paired.device.id + '.') && d.verify(paired.token, '1.2.3.4') !== null);
check('token works only once', d.redeemPairing(p.token, 'Phone again', '1.2.3.4', now + 60_000) === null);
const late = d.createPairing(now);
check('expired token is refused', d.redeemPairing(late.token, 'Phone', '1.2.3.4', now + PAIRING_TTL_MS + 1) === null);
check('tokens are not stored in the devices file', !fs.readFileSync(path.join(dir, 'devices.json'), 'utf8').includes(p.token.slice(0, 12)));

// ---- invitations into an account: pairing tokens that last a week, survive a restart and replace each other
const inv = d.createInvitation('anna', now);
check('an invitation is valid for 7 days', inv.expiresAt === new Date(now + INVITATION_TTL_MS).toISOString());
const again = new Devices(dir);
const joined = again.redeemPairing(inv.token, 'Mac', '1.2.3.4', now + 6 * 24 * 3600_000);
check('… and works after a restart of the relay, days later, in its account', joined?.account === 'anna');
check('… once', again.redeemPairing(inv.token, 'Mac', '1.2.3.4', now + 6 * 24 * 3600_000) === null && new Devices(dir).redeemPairing(inv.token, 'Mac', '1.2.3.4', now) === null);
const first = d.createInvitation('ben', now);
const second = d.createInvitation('ben', now);
check('a new invitation replaces the account\'s last', d.redeemPairing(first.token, 'Mac', '1.2.3.4', now) === null && d.redeemPairing(second.token, 'Mac', '1.2.3.4', now)?.account === 'ben');
const old = d.createInvitation('ben', now);
check('expired after 7 days', d.redeemPairing(old.token, 'Mac', '1.2.3.4', now + INVITATION_TTL_MS + 1) === null);
const gone = d.createInvitation('carl', now);
d.removeAccount('carl');
check('a deleted account takes its invitation along', d.redeemPairing(gone.token, 'Mac', '1.2.3.4', now) === null);
check('only hashes are stored', !fs.readFileSync(path.join(dir, 'invitations.json'), 'utf8').includes(gone.token.slice(0, 12)) && !fs.readFileSync(path.join(dir, 'invitations.json'), 'utf8').includes(inv.token.slice(0, 12)));
fs.rmSync(dir, { recursive: true, force: true });

// A TOTP code counts once: whoever saw it (shoulder, recording) cannot use it again within its 90 seconds
const T = 1_700_000_000_000;
const SECRET2 = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
check('TOTP once: first use accepted', totpVerifyOnce(SECRET2, totpCode(SECRET2, T), T));
check('TOTP once: same code again refused', !totpVerifyOnce(SECRET2, totpCode(SECRET2, T), T + 5_000));
check('TOTP once: older window refused afterwards', !totpVerifyOnce(SECRET2, totpCode(SECRET2, T - 30_000), T));
check('TOTP once: next window accepted', totpVerifyOnce(SECRET2, totpCode(SECRET2, T + 30_000), T + 30_000));

// Device keys unused for DEVICE_IDLE_MS expire, with the stored address
const idleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-devices-idle-'));
const idle = new Devices(idleDir);
const fresh = idle.create('Phone', '203.0.113.9');
const later = Date.now() + DEVICE_IDLE_MS + 60_000;
check('idle device: valid before', idle.verify(fresh.token, '203.0.113.9') !== null);
check('idle device: refused after 90 days without use', idle.verify(fresh.token, '203.0.113.9', later) === null);
check('idle device: removed from the file', !fs.readFileSync(path.join(idleDir, 'devices.json'), 'utf8').includes(fresh.device.id));
const active = idle.create('Laptop', '203.0.113.10');
check('device in use stays', idle.verify(active.token, '203.0.113.10', Date.now() + DEVICE_IDLE_MS / 2) !== null
    && idle.verify(active.token, '203.0.113.10', Date.now() + DEVICE_IDLE_MS) !== null);
fs.rmSync(idleDir, { recursive: true, force: true });

// Every reconnect signs in: the file is written when it matters, not each time
const seenDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-devices-seen-'));
const seenFile = path.join(seenDir, 'devices.json');
const inFile = () => (JSON.parse(fs.readFileSync(seenFile, 'utf8')) as { lastSeen: string; ip: string; used?: boolean }[])[0];
const seen = new Devices(seenDir);
const phone = seen.create('Phone', '203.0.113.20');
const t0 = Date.now() + 60_000;
const iso = (ms: number) => new Date(ms).toISOString();
seen.verify(phone.token, '203.0.113.20', t0);
check('last seen: the first use of a key is written', inFile().used === true && inFile().lastSeen === iso(t0));
seen.verify(phone.token, '203.0.113.20', t0 + 60_000);
check('last seen: a reconnect a minute later leaves the file alone', inFile().lastSeen === iso(t0));
check('… while the list in memory is current', seen.all()[0].lastSeen === iso(t0 + 60_000));
seen.verify(phone.token, '203.0.113.21', t0 + 2 * 60_000);
check('last seen: another address is written at once', inFile().ip === '203.0.113.21' && inFile().lastSeen === iso(t0 + 2 * 60_000));
seen.verify(phone.token, '203.0.113.21', t0 + 2 * 60_000 + LAST_SEEN_SAVE_MS - 1);
check('last seen: not yet written just before the threshold', inFile().lastSeen === iso(t0 + 2 * 60_000));
seen.verify(phone.token, '203.0.113.21', t0 + 2 * 60_000 + LAST_SEEN_SAVE_MS);
check('last seen: written once the file is too far behind', inFile().lastSeen === iso(t0 + 2 * 60_000 + LAST_SEEN_SAVE_MS));
const restarted = new Devices(seenDir);
const t1 = t0 + 2 * 60_000 + LAST_SEEN_SAVE_MS + 1000;
restarted.verify(phone.token, '203.0.113.21', t1);
check('last seen: written on the first sign-in after a restart of the relay', inFile().lastSeen === iso(t1));
restarted.verify(phone.token, '203.0.113.21', t1 + 1000);
check('… and not again right after it', inFile().lastSeen === iso(t1));
fs.rmSync(seenDir, { recursive: true, force: true });

if (failed) process.exit(1);
console.log('all tests passed');
