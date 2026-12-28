// The account's keys for chats across relays: sealing and opening an envelope, fingerprints, the safety number.
//   node local/src/identity.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-identity-'));
process.env.DATA_DIR = dir;
process.env.ALLOWED_ROOTS = dir;
process.env.E2E_KEY = ''; // no key at first: the private keys must not go out unencrypted
const { fingerprint, loadIdentity, mergeIdentity, newIdentity, open, publicIdentity, safetyNumber, seal } = await import('./identity.ts');
const { inAccount } = await import('./store.ts');
const { setupE2eKey } = await import('./e2e.ts');
const { merge, snapshot } = await import('./sync.ts');

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};
const throws = (fn: () => unknown): string => {
    try {
        fn();
        return '';
    } catch (e) {
        return (e as Error).message;
    }
};

const marco = newIdentity();
const felix = newIdentity();
const eve = newIdentity();
const meta = { from: 'marco@a.example', to: 'felix@b.example', id: 'm1' };
const env = seal({ kind: 'person_read', until: '2026-12-27T10:00:00Z' }, meta, publicIdentity(felix), marco);

check('the envelope shows who, to whom and which, not what', env.from === meta.from && env.to === meta.to && env.id === 'm1' && !env.data.includes('person_read'));
check('the receiver opens it', JSON.stringify(open(env, publicIdentity(marco), 'felix@b.example', felix)) === '{"kind":"person_read","until":"2026-12-27T10:00:00Z"}');
check('someone else cannot', throws(() => open(env, publicIdentity(marco), 'felix@b.example', eve)) !== '');
check('not for another address', throws(() => open(env, publicIdentity(marco), 'eve@c.example', felix)) === 'envelope for someone else');
check('a changed content is refused', throws(() => open({ ...env, data: env.data.slice(0, -4) + 'AAAA' }, publicIdentity(marco), meta.to, felix)) === 'signature does not match');
check('a changed sender is refused', throws(() => open({ ...env, from: 'eve@c.example' }, publicIdentity(marco), meta.to, felix)) === 'signature does not match');
check('signed by someone else is refused', throws(() => open(env, publicIdentity(eve), meta.to, felix)) === 'signature does not match');
const back = seal({ kind: 'person_ack', ids: ['m1'] }, { from: meta.to, to: meta.from, id: 'm2' }, publicIdentity(marco), felix);
check('the way back has a key of its own and opens', (open(back, publicIdentity(felix), meta.from, marco) as { ids: string[] }).ids[0] === 'm1');
check('an unknown version is refused', throws(() => open({ ...env, v: 2 as never }, publicIdentity(marco), meta.to, felix)) === 'unknown envelope version');

check('fingerprint: 32 characters, stable, different per identity', fingerprint(publicIdentity(marco)).length === 32
    && fingerprint(publicIdentity(marco)) === fingerprint(publicIdentity(marco)) && fingerprint(publicIdentity(marco)) !== fingerprint(publicIdentity(felix)));
const number = safetyNumber(publicIdentity(marco), publicIdentity(felix));
check('safety number: eight groups of five digits, the same from both sides', /^(\d{5} ){7}\d{5}$/.test(number) && number === safetyNumber(publicIdentity(felix), publicIdentity(marco)), number);

const first = inAccount('main', () => loadIdentity());
check('an account gets its keys once', inAccount('main', () => loadIdentity()).sign.publicKey === first.sign.publicKey);

const empty = { bots: [], groups: [], routines: [], deleted: {}, push: [], history: {} };
check('unencrypted sync: the private keys stay here', inAccount('main', () => snapshot(false)).identity === undefined);
check('unencrypted sync: no identity is taken over', !inAccount('main', () => merge({ ...empty, identity: { ...newIdentity(), createdAt: '2018-01-01T00:00:00.000Z' } })).identity);
setupE2eKey();

const older = { ...newIdentity(), createdAt: '2020-01-01T00:00:00.000Z' };
check('the sync keeps the older identity', inAccount('main', () => mergeIdentity(older)) && inAccount('main', () => loadIdentity()).sign.publicKey === older.sign.publicKey);
check('… and ignores a newer one', !inAccount('main', () => mergeIdentity(newIdentity())) && inAccount('main', () => loadIdentity()).sign.publicKey === older.sign.publicKey);
check('nonsense from another machine is ignored', !inAccount('main', () => mergeIdentity({ v: 1, createdAt: 'x', sign: { publicKey: '', privateKey: '' }, agree: { publicKey: '', privateKey: '' } })));

check('keys that do not belong together are ignored', !inAccount('main', () => mergeIdentity({ ...newIdentity(), createdAt: '2018-01-01T00:00:00.000Z', agree: { ...newIdentity().agree, privateKey: newIdentity().agree.privateKey } })));
const oldest = { ...newIdentity(), createdAt: '2019-01-01T00:00:00.000Z' };
const merged = inAccount('main', () => merge({ ...empty, identity: oldest }));
check('sync: an older identity of the account is taken over', merged.identity === true && inAccount('main', () => loadIdentity()).sign.publicKey === oldest.sign.publicKey);
check('sync: the account\'s identity goes out', inAccount('main', () => snapshot(false)).identity?.sign.publicKey === oldest.sign.publicKey);
check('sync: an account without an identity sends none', inAccount('other', () => snapshot(false)).identity === undefined);

fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
