// Contacts on other relays, per account: states, the policy, what the sync does with them.
//   node local/src/remote-contacts.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-remote-contacts-'));
process.env.DATA_DIR = dir;
process.env.ALLOWED_ROOTS = dir;
const { inAccount } = await import('./store.ts');
const { changeContact, contactPolicy, findContact, listContacts, mergeContacts, mergePolicy, putContact, requestsWaiting, setContactPolicy, storedContacts, storedPolicy, viewOf } = await import('./remote-contacts.ts');
const { newIdentity, publicIdentity } = await import('./identity.ts');
const { personName } = await import('./people.ts');

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};
const keys = publicIdentity(newIdentity());

inAccount('main', () => {
    check('no contacts at first, everyone may ask', listContacts().length === 0 && contactPolicy() === 'requests');
    putContact({ address: 'felix@b.example', name: 'Felix', identity: keys, state: 'asked' });
    check('a contact is kept with its time', findContact('felix@b.example')?.state === 'asked' && !!findContact('felix@b.example')?.updatedAt);
    check('found whatever the case', findContact('Felix@B.example')?.name === 'Felix');
    changeContact('felix@b.example', (c) => { c.state = 'accepted'; });
    check('changed', findContact('felix@b.example')?.state === 'accepted');
    check('its name is the chat\'s name', personName('felix@b.example') === 'Felix');
    const view = viewOf(findContact('felix@b.example')!, publicIdentity(newIdentity()));
    check('the view carries a safety number and no keys', /^(\d{5} ){7}\d{5}$/.test(view.safetyNumber) && !('identity' in view) && view.verified === false && view.keyChanged === false);
    putContact({ address: 'x@c.example', name: 'X', identity: keys, state: 'request' });
    check('requests waiting are counted', requestsWaiting() === 1);
    changeContact('x@c.example', (c) => { c.state = 'removed'; });
    check('a removed contact is off the list but kept as a mark', listContacts().length === 1 && storedContacts().length === 2 && findContact('x@c.example') === undefined);
    setContactPolicy('contacts');
    check('the policy is kept', contactPolicy() === 'contacts' && storedPolicy()?.policy === 'contacts');
});

inAccount('other', () => {
    check('another account has its own list', listContacts().length === 0);
    const newer = { address: 'felix@b.example', name: 'Felix B.', identity: keys, state: 'blocked' as const, updatedAt: '2999-01-01T00:00:00.000Z' };
    check('sync: a contact of another machine is taken over', mergeContacts([newer]) && findContact('felix@b.example')?.state === 'blocked');
    check('sync: an older state is ignored', !mergeContacts([{ ...newer, state: 'accepted', updatedAt: '2000-01-01T00:00:00.000Z' }]) && findContact('felix@b.example')?.state === 'blocked');
    check('sync: nonsense is ignored', !mergeContacts([{ address: 'not an address', name: 'x', identity: keys, state: 'accepted', updatedAt: '2999-01-01T00:00:00.000Z' } as never, null as never]));
    check('sync: a newer policy is taken over', mergePolicy({ policy: 'nobody', updatedAt: '2999-01-01T00:00:00.000Z' }) && contactPolicy() === 'nobody');
    check('sync: an unknown policy is ignored', !mergePolicy({ policy: 'everyone' as never, updatedAt: '2999-06-01T00:00:00.000Z' }));
});

fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
