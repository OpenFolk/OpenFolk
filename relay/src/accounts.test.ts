// Accounts on the relay: what each account's devices see, which backend gets what, managing accounts.
//   node relay/src/accounts.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { hashToken } from './auth.ts';
import { ACCOUNTS_FILE, Accounts } from './accounts.ts';
import { startRelay } from './relay.ts';
import { parseWakeConfig } from './wakeup.ts';

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-accounts-'));
const CLIENT = 'client-token-0123456789';
const AGENT = 'agent-token-0123456789ab';
type Msg = Record<string, unknown> & { type?: string };

// ---------------------------------------------------------------- accounts.ts on its own
const storeDir = tmp();
const store = new Accounts(storeDir);
check('main exists and is an admin', store.get('main')?.admin === true && store.isAdmin('main'));
const kunde = store.create('Kunde Müller');
check('id from the name, umlauts spelled out', typeof kunde === 'object' && kunde.id === 'kunde-mueller' && !kunde.admin);
check('same name in other case: taken', store.create('kunde müller') === 'name_taken');
check('empty name: invalid', store.create('  ') === 'invalid');
check('found by id and by name', store.find('kunde-mueller')?.id === 'kunde-mueller' && store.find('KUNDE MÜLLER')?.id === 'kunde-mueller');
check('short password refused', store.update('kunde-mueller', { password: 'short' }) === 'invalid');
check('password set and checked', store.update('kunde-mueller', { password: 'a-long-enough-password' }) === 'ok'
    && store.passwordMatches('kunde-mueller', 'a-long-enough-password') && !store.passwordMatches('kunde-mueller', 'wrong-password-xyz'));
check('main has no password here (it is the relay\'s)', store.update('main', { password: 'a-long-enough-password' }) === 'invalid' && !store.passwordMatches('main', 'a-long-enough-password'));
const legacyDir = tmp();
fs.writeFileSync(path.join(legacyDir, ACCOUNTS_FILE), JSON.stringify({ accounts: [{ id: 'alt', name: 'Alt', admin: false, created: '', hash: hashToken('an-old-sha256-password') }] }));
const legacy = new Accounts(legacyDir);
check('password from before scrypt: no longer signs in', !legacy.passwordMatches('alt', 'an-old-sha256-password'));
check('password from before scrypt: an admin sets it again', legacy.update('alt', { password: 'a-new-long-password' }) === 'ok' && legacy.passwordMatches('alt', 'a-new-long-password'));
check('main cannot be deleted', !store.remove('main'));
check('deleted account leaves a tombstone', store.remove('kunde-mueller') && store.deletedIds().includes('kunde-mueller') && !store.get('kunde-mueller'));
const again = store.create('Kunde Müller');
check('a deleted id is never given out again', typeof again === 'object' && again.id === 'kunde-mueller-2');
const shop = store.create('Shop', false, 'admins');
check('reach stored with a new account', typeof shop === 'object' && shop.reach === 'admins');
check('accounts without reach count as all', store.people().find((p) => p.id === 'kunde-mueller-2')?.reach === 'all');
check('people: main is an admin', store.people().find((p) => p.id === 'main')?.admin === true);
check('reach changed', store.update('shop', { reach: 'all' }) === 'ok' && store.get('shop')?.reach === 'all');
const right = (id: string) => [store.get(id)?.manageBots, store.people().find((p) => p.id === id)?.manageBots];
check('every account may manage bots at first', JSON.stringify(right('shop')) === '[true,null]', right('shop'));
check('the right taken away: accounts and people say so', store.update('shop', { manageBots: false }) === 'ok' && JSON.stringify(right('shop')) === '[false,false]', right('shop'));
check('… kept over a restart', new Accounts(storeDir).get('shop')?.manageBots === false);
store.update('shop', { admin: true });
check('an admin may in any case', JSON.stringify(right('shop')) === '[true,null]', right('shop'));
store.update('shop', { admin: false });
check('… no admin any more: still taken away', right('shop')[0] === false);
check('given back', store.update('shop', { manageBots: true }) === 'ok' && JSON.stringify(right('shop')) === '[true,null]', right('shop'));
check('main cannot lose it', store.update('main', { manageBots: false }) === 'ok' && store.get('main')?.manageBots === true);
check('main keeps reaching all', store.update('main', { reach: 'admins' }) === 'ok' && store.get('main')?.reach === 'all');
check('without a choice an account runs on every machine of the relay', store.runsOn('shop', 'desk') && store.get('shop')?.machines === undefined);
check('machines chosen: those only, names in lowercase', store.update('shop', { machines: ['Desk', 'desk'] }) === 'ok' && JSON.stringify(store.get('shop')?.machines) === '["desk"]'
    && store.runsOn('shop', 'desk') && !store.runsOn('shop', 'cloud'));
check('null: every machine again', store.update('shop', { machines: null }) === 'ok' && store.get('shop')?.machines === undefined && store.runsOn('shop', 'cloud'));
check('main runs on every machine, whatever is asked', store.update('main', { machines: [] }) === 'ok' && store.runsOn('main', 'cloud') && !store.get('main')?.machines);
const picked = store.create('Picked', false, 'all', ['cloud']);
check('a new account with its machines', typeof picked === 'object' && JSON.stringify(picked.machines) === '["cloud"]');
store.markSetUp('kunde-mueller-2', 'main');
check('a setup link takes an account without a choice off the relay\'s machines', store.get('kunde-mueller-2')?.machines?.length === 0
    && !store.runsOn('kunde-mueller-2', 'desk') && store.ownMachinesOnly('kunde-mueller-2'));
store.update('kunde-mueller-2', { machines: ['desk'] });
check('… and the admin can tick machines for it again', store.runsOn('kunde-mueller-2', 'desk') && !store.ownMachinesOnly('kunde-mueller-2'));
store.markSetUp('picked', 'main');
check('a setup link keeps a choice made before', store.runsOn('picked', 'cloud'));
const legacySetup = tmp();
fs.writeFileSync(path.join(legacySetup, ACCOUNTS_FILE), JSON.stringify({ accounts: [{ id: 'k', name: 'K', admin: false, created: '', setupBy: 'main' }] }));
check('an account set up before the choice runs on its own computer only', !new Accounts(legacySetup).runsOn('k', 'desk'));

// User names: at the sign-in and in the address across relays (shared/address.ts)
const hs = new Accounts(tmp());
check('main: user name from its name', hs.get('main')?.handle === 'main');
hs.update('main', { name: 'Marco Berlin' });
check('renaming keeps the user name', hs.get('main')?.handle === 'main');
check('user name changed', hs.update('main', { handle: 'Marco' }) === 'ok' && hs.get('main')?.handle === 'marco' && hs.byHandle('marco')?.id === 'main');
hs.update('main', { handle: 'mb' });
check('former user names still lead to the account', hs.byHandle('marco')?.id === 'main' && hs.byHandle('main')?.id === 'main');
hs.update('main', { handle: 'marco' });
const lisa = hs.create('Lisa Lang');
check('a new account: its id', typeof lisa === 'object' && lisa.handle === 'lisa-lang');
check('taken: refused', hs.update('lisa-lang', { handle: 'marco' }) === 'handle_taken');
check('... also a former one of someone else', hs.update('lisa-lang', { handle: 'mb' }) === 'handle_taken');
hs.create('Tom');
hs.update('tom', { handle: 'thomas' });
check('... also the id someone signs in with', hs.update('lisa-lang', { handle: 'tom' }) === 'handle_taken');
hs.update('tom', { name: 'Tommy' });
check('... also someone else\'s name', hs.update('lisa-lang', { handle: 'tommy' }) === 'handle_taken');
check('invalid: refused, and the name in the same request stays', hs.update('lisa-lang', { name: 'Other', handle: 'Lisa!' }) === 'invalid' && hs.get('lisa-lang')?.name === 'Lisa Lang');
check('found by id, user name and name', [hs.find('main'), hs.find('MARCO'), hs.find('Marco Berlin')].every((a) => a?.id === 'main'));
check('people carry the user name, former ones stay inside', hs.people().find((p) => p.id === 'main')?.handle === 'marco' && !('formerHandles' in hs.get('main')!));
const keys = { v: 1 as const, sign: 'A'.repeat(60), agree: 'B'.repeat(60) };
check('no keys yet: nobody to write to from outside', hs.federationUser('marco') === null);
check('keys of an account are kept', hs.setIdentity('main', keys) && hs.federationUser('marco')?.identity?.sign === keys.sign && hs.federationUser('marco')?.account === 'main');
check('the same keys again change nothing', !hs.setIdentity('main', keys));
check('a former handle leads to the account under its current one', hs.federationUser('main')?.handle === 'marco');
check('nonsense is not kept', !hs.setIdentity('main', { v: 1, sign: 'x', agree: 'y' } as never));
const customer = hs.create('Kunde', false, 'admins');
hs.setIdentity((customer as { id: string }).id, keys);
check('a customer account (reaches only the admins) has no address', hs.federationUser('kunde') === null);
check('the public account list does not carry keys', !('identity' in (hs.get('main') as object)));
const before = tmp();
fs.writeFileSync(path.join(before, ACCOUNTS_FILE), JSON.stringify({ accounts: [{ id: 'main', name: 'Shop', admin: true, created: '' }, { id: 'shop', name: 'Shop 2', admin: false, created: '' }] }));
const upgraded = new Accounts(before);
check('accounts from before user names: each gets one, no two alike', upgraded.get('shop')?.handle === 'shop' && upgraded.get('main')?.handle === 'shop-2', upgraded.all().map((a) => a.handle));
check('... and keeps it over a restart', new Accounts(before).get('main')?.handle === 'shop-2');

// ---------------------------------------------------------------- the relay with two accounts
const dataDir = tmp();
const relay = await startRelay({ port: 0, host: '127.0.0.1', clientToken: CLIENT, agentToken: AGENT, dataDir, wake: parseWakeConfig({}), log: () => undefined });
const port = relay.port;
const origin = `http://127.0.0.1:${port}`;

/** A socket with every message it received; `next` waits for the first one matching. */
function connect(url: string, headers: Record<string, string>) {
    const ws = new WebSocket(url, { headers, origin });
    const got: Msg[] = [];
    const waiting: { test: (m: Msg) => boolean; resolve: (m: Msg | null) => void }[] = [];
    ws.on('message', (raw) => {
        const m = JSON.parse(raw.toString()) as Msg;
        got.push(m);
        for (const w of waiting.splice(0)) {
            if (w.test(m)) w.resolve(m);
            else waiting.push(w);
        }
    });
    const closed = new Promise<number>((resolve) => ws.on('close', (code) => resolve(code)));
    const next = (test: (m: Msg) => boolean, ms = 2000) => new Promise<Msg | null>((resolve) => {
        const hit = got.find(test);
        if (hit) return resolve(hit);
        const w = { test, resolve };
        waiting.push(w);
        setTimeout(() => { const i = waiting.indexOf(w); if (i >= 0) { waiting.splice(i, 1); resolve(null); } }, ms);
    });
    const opened = new Promise<void>((resolve) => ws.on('open', () => resolve()));
    return { ws, got, next, closed, opened, send: (m: object) => ws.send(JSON.stringify(m)) };
}
const agent = async (machine: string, accounts: boolean) => {
    const a = connect(`ws://127.0.0.1:${port}/ws/agent`, { authorization: `Bearer ${AGENT}`, 'x-machine': machine, ...(accounts ? { 'x-accounts': '1' } : {}) });
    await a.opened;
    await a.next((m) => m.type === 'relay_hello');
    return a;
};
const client = async (auth: object) => {
    const c = connect(`ws://127.0.0.1:${port}/ws/client`, {});
    await c.opened;
    c.send({ type: 'auth', ...auth });
    const reply = await c.next((m) => m.type === 'auth');
    return { ...c, reply };
};
/** Nothing matching arrives within a moment. */
const none = async (c: { next: (t: (m: Msg) => boolean, ms?: number) => Promise<Msg | null> }, test: (m: Msg) => boolean) => (await c.next(test, 300)) === null;

const desk = await agent('desk', true);
const server = await agent('server', true);
const old = await agent('old', false);
check('hello of a backend with accounts lists them', JSON.stringify(desk.got.find((m) => m.type === 'relay_hello')?.accounts) === '["main"]');
check('hello of an old backend without accounts', !('accounts' in old.got.find((m) => m.type === 'relay_hello')!));
check('hello of a backend with accounts names the people', ((desk.got.find((m) => m.type === 'relay_hello')?.people ?? []) as { id: string }[]).map((p) => p.id).join() === 'main');
check('… an old backend gets no people', !('people' in old.got.find((m) => m.type === 'relay_hello')!));

const owner = await client({ token: CLIENT });
check('password without account: main', owner.reply?.ok === true && (owner.reply.account as { id: string }).id === 'main');
const ownerKey = (owner.reply!.device as { token: string }).token;

owner.send({ type: 'account_create', name: 'Kunde Müller' });
const created = await owner.next((m) => m.type === 'account_created');
const id = (created?.account as { id: string } | undefined)?.id;
check('main creates an account with a pairing token', id === 'kunde-mueller' && typeof (created?.pair as { token?: unknown })?.token === 'string');
check('backends with accounts hear of it, old ones not', !!(await desk.next((m) => m.type === 'account_added' && m.account === id)) && await none(old, (m) => m.type === 'account_added'));
check('… and get the people with it', !!(await desk.next((m) => m.type === 'people' && (m.list as { id: string; reach: string }[]).some((p) => p.id === id && p.reach === 'all'))) && await none(old, (m) => m.type === 'people'));

const guest = await client({ pair: (created!.pair as { token: string }).token, name: 'Phone' });
check('pairing token signs in to the new account', guest.reply?.ok === true && (guest.reply.account as { id: string }).id === id);
const guestOpen = await desk.next((m) => m.type === 'client_open' && m.account === id);
check('client_open with the account to backends with accounts', !!guestOpen);
check('no client_open of another account to an old backend', await none(old, (m) => m.type === 'client_open' && m.account === id));
const guestCid = guestOpen?.cid as string;
const ownerCid = (await desk.next((m) => m.type === 'client_open' && m.account === 'main'))?.cid as string;

// Browser -> backend
guest.send({ type: 'e2e', iv: 'x', data: 'y', machine: 'desk' });
check('frame of the guest arrives with its account', !!(await desk.next((m) => m.cid === guestCid && m.account === id)));
guest.send({ type: 'e2e', iv: 'x', data: 'y', machine: 'old' });
check('to an old backend: refused as outdated', !!(await guest.next((m) => m.type === 'error' && m.code === 'machine_outdated')) && await none(old, (m) => m.cid === guestCid));
owner.send({ type: 'e2e', iv: 'x', data: 'y', machine: 'old' });
check('main still reaches the old backend', !!(await old.next((m) => !!m.cid)));

// Backend -> browsers
desk.send({ frame: { type: 'pong', tag: 'for-guest' }, account: id });
check('broadcast of an account reaches its devices', !!(await guest.next((m) => m.tag === 'for-guest')));
check('… and not the other account\'s', await none(owner, (m) => m.tag === 'for-guest'));
desk.send({ frame: { type: 'pong', tag: 'wrong-cid' }, cid: guestCid });
check('frame for a cid of another account is dropped', await none(guest, (m) => m.tag === 'wrong-cid'));
old.send({ frame: { type: 'pong', tag: 'from-old' }, account: id });
check('an old backend speaks for main only', !!(await owner.next((m) => m.tag === 'from-old')) && await none(guest, (m) => m.tag === 'from-old'));
desk.send({ frame: { type: 'pong', tag: 'main-cid' }, cid: ownerCid });
check('frame for a main cid without account arrives', !!(await owner.next((m) => m.tag === 'main-cid')));

// Backend -> backend
desk.send({ peer: { kind: 'e2e', iv: 'a', data: 'b' }, account: id });
check('sync of an account to backends with accounts', !!(await server.next((m) => m.type === 'peer' && m.account === id)));
check('… never to an old backend', await none(old, (m) => m.type === 'peer'));

// What the guest may do
guest.send({ type: 'devices' });
const devices = await guest.next((m) => m.type === 'devices');
check('devices: only those of the own account', ((devices?.list ?? []) as unknown[]).length === 1);
guest.send({ type: 'accounts' });
const own = await guest.next((m) => m.type === 'accounts');
check('accounts: only the own one', ((own?.list ?? []) as { id: string }[]).map((a) => a.id).join() === id && own?.current === id);
guest.send({ type: 'account_create', name: 'Sneaky' });
check('not an admin: cannot create accounts', !!(await guest.next((m) => m.type === 'error' && m.code === 'not_allowed' && m.request === 'account_create')));
guest.send({ type: 'account_update', id: 'main', name: 'Mine now' });
check('cannot rename another account', !!(await guest.next((m) => m.type === 'error' && m.request === 'account_update')));
guest.got.length = 0;
guest.send({ type: 'account_update', id, password: 'guest-password-0123' });
check('sets its own password', !!(await guest.next((m) => m.type === 'accounts')));
guest.send({ type: 'account_update', id, reach: 'all' });
check('nobody sets their own reach', !!(await guest.next((m) => m.type === 'error' && m.request === 'account_update')));
desk.got.length = 0;
owner.send({ type: 'account_update', id, reach: 'admins' });
check('an admin sets the reach: backends get the people', !!(await desk.next((m) => m.type === 'people' && (m.list as { id: string; reach: string }[]).some((p) => p.id === id && p.reach === 'admins'))));
owner.send({ type: 'account_update', id, reach: 'nobody' });
check('unknown reach refused', !!(await owner.next((m) => m.type === 'error' && m.request === 'account_update')));
owner.send({ type: 'account_update', id, password: 'owner-sets-it-012345' }); // gitleaks:allow
check('an admin cannot set someone else\'s password', !!(await owner.next((m) => m.type === 'error' && m.request === 'account_update')));

// The user name: one's own, another account's only for an admin
guest.got.length = 0;
desk.got.length = 0;
guest.send({ type: 'account_update', id, handle: 'mueller' });
check('one\'s own user name changes, and the machines hear of it', !!(await desk.next((m) => m.type === 'people' && (m.list as { id: string; handle?: string }[]).some((p) => p.id === id && p.handle === 'mueller'))));
check('... and the answer shows it', !!(await guest.next((m) => m.type === 'accounts' && (m.list as { handle?: string }[])[0]?.handle === 'mueller')));
guest.send({ type: 'account_update', id, handle: 'main' });
check('a user name in use: refused with its own code', !!(await guest.next((m) => m.type === 'error' && m.code === 'account_handle_taken')));
guest.send({ type: 'account_update', id: 'main', handle: 'mine' });
check('not another account\'s user name', !!(await guest.next((m) => m.type === 'error' && m.request === 'account_update' && m.code === 'not_allowed')));

// A profile picture: one's own always, another account's only for an admin, only a small image
const picture = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
guest.got.length = 0;
desk.got.length = 0;
guest.send({ type: 'account_update', id, avatar: picture });
const withPicture = await guest.next((m) => m.type === 'accounts');
check('sets its own picture', ((withPicture?.list ?? []) as { id: string; avatar?: string }[]).find((a) => a.id === id)?.avatar === picture, withPicture);
check('… backends get it with the people', !!(await desk.next((m) => m.type === 'people' && (m.list as { id: string; avatar?: string }[]).some((p) => p.id === id && p.avatar === picture))));
guest.send({ type: 'account_update', id: 'main', avatar: picture });
check('not another account\'s picture', !!(await guest.next((m) => m.type === 'error' && m.request === 'account_update')));
guest.send({ type: 'account_update', id, avatar: 'javascript:alert(1)' });
check('no picture that is no image', !!(await guest.next((m) => m.type === 'error' && m.request === 'account_update')));
guest.send({ type: 'account_update', id, avatar: `data:image/png;base64,${'A'.repeat(200_000)}` });
check('no picture that is too large', !!(await guest.next((m) => m.type === 'error' && m.request === 'account_update')));
owner.got.length = 0;
owner.send({ type: 'account_update', id, avatar: null });
const removed = await owner.next((m) => m.type === 'accounts');
check('an admin removes another account\'s picture', !((removed?.list ?? []) as { id: string; avatar?: string }[]).find((a) => a.id === id)?.avatar, removed);
owner.send({ type: 'account_update', id, avatar: picture });
check('an admin sets another account\'s picture', ((await owner.next((m) => m.type === 'accounts' && (m.list as { id: string; avatar?: string }[]).some((a) => a.id === id && a.avatar === picture))) !== undefined));

// The machines an account runs on
owner.send({ type: 'accounts' });
const withMachines = await owner.next((m) => m.type === 'accounts');
check('an admin gets the relay\'s machines with the accounts', ((withMachines?.machines ?? []) as { name: string }[]).map((m) => m.name).join() === 'desk,old,server', withMachines?.machines);
check('… a guest not', !('machines' in own!));
guest.send({ type: 'account_update', id, machines: ['desk', 'server'] });
check('nobody chooses their own machines', !!(await guest.next((m) => m.type === 'error' && m.request === 'account_update')));
owner.send({ type: 'account_update', id, machines: 'desk' });
check('machines that are no list refused', !!(await owner.next((m) => m.type === 'error' && m.request === 'account_update')));
desk.got.length = 0;
server.got.length = 0;
guest.got.length = 0;
owner.send({ type: 'account_update', id, machines: ['desk'] });
check('untick server: it lets go of the account', !!(await server.next((m) => m.type === 'account_released' && m.account === id)));
check('… desk keeps it, hears nothing', await none(desk, (m) => m.type === 'account_released' || (m.type === 'account_added' && m.account === id)));
check('… the account\'s browsers see desk only', !!(await guest.next((m) => m.type === 'agents' && JSON.stringify(m.online) === '["desk"]')));
guest.got.length = 0;
guest.send({ type: 'e2e', iv: 'x', data: 'y', machine: 'server' });
check('… and reach server no more', !!(await guest.next((m) => m.type === 'error' && m.code === 'machine_not_connected')) && await none(server, (m) => m.cid === guestCid));
guest.got.length = 0;
guest.send({ type: 'wake', host: 'server' });
check('… nor wake it (a machine not its own is unknown to it)', !!(await guest.next((m) => m.type === 'wake_result' && m.host === 'server' && m.code === 'unknown_machine')));
guest.send({ type: 'wake', host: 'DESK' });
check('… while waking desk goes on to the wake service', !!(await guest.next((m) => m.type === 'wake_result' && m.host === 'DESK' && m.code === 'wake_not_configured')));
owner.send({ type: 'wake', host: 'server' });
check('… the owner may wake every machine', !!(await owner.next((m) => m.type === 'wake_result' && m.host === 'server' && m.code === 'wake_not_configured')));
owner.send({ type: 'account_update', id, machines: [] });
await desk.next((m) => m.type === 'account_released' && m.account === id);
check('on none of the relay\'s machines: no pairing links from them', (await fetch(`${origin}/pair`, { method: 'POST', headers: { authorization: `Bearer ${AGENT}` }, body: JSON.stringify({ account: id }) })).status === 403);
owner.send({ type: 'account_update', id, machines: null });
check('every machine again: they take the account up', !!(await server.next((m) => m.type === 'account_added' && m.account === id)) && !!(await desk.next((m) => m.type === 'account_added' && m.account === id)));

// Password sign-in into an account
const byName = await client({ token: 'guest-password-0123', account: 'kunde müller' });
check('password with the account name: that account', byName.reply?.ok === true && (byName.reply.account as { id: string }).id === id);
const wrongAccount = await client({ token: 'guest-password-0123', account: 'nobody' });
check('unknown account: just a wrong password', wrongAccount.reply?.ok === false && wrongAccount.reply.code === 'wrong_password');
const mainWithGuest = await client({ token: 'guest-password-0123' });
check('the guest password does not open main', mainWithGuest.reply?.ok === false);
byName.ws.close();

// Pairing over HTTP for an account
const pair = (body?: object) => fetch(`${origin}/pair`, { method: 'POST', headers: { authorization: `Bearer ${AGENT}` }, body: body && JSON.stringify(body) });
check('pairing for an unknown account: 404', (await pair({ account: 'nobody' })).status === 404);
const pairGuest = (await (await pair({ account: id })).json()) as { token: string };
const second = await client({ pair: pairGuest.token, name: 'Laptop' });
check('pairing token of an account signs in there', (second.reply?.account as { id: string })?.id === id);
check('pairing without a body: main (older backends)', (await pair()).status === 200);

// New invitations, and main stays the owner's
guest.send({ type: 'account_invite', id });
check('not an admin: no invitations', !!(await guest.next((m) => m.type === 'error' && m.request === 'account_invite')));
owner.send({ type: 'account_invite', id });
const invite = await owner.next((m) => m.type === 'account_invite');
const third = await client({ pair: (invite?.pair as { token: string } | undefined)?.token ?? '', name: 'Tablet' });
check('a new invitation signs a device in to that account', (third.reply?.account as { id: string } | undefined)?.id === id);
third.ws.close();
owner.send({ type: 'account_invite', id: 'main' });
check('nobody gets an invitation into main', !!(await owner.next((m) => m.type === 'error' && m.request === 'account_invite')));
owner.send({ type: 'account_create', name: 'Boss', admin: true });
const bossCreated = await owner.next((m) => m.type === 'account_created' && (m.account as { id: string }).id === 'boss');
const boss = await client({ pair: (bossCreated?.pair as { token: string } | undefined)?.token ?? '' });
boss.send({ type: 'account_update', id: 'main', name: 'Taken over' });
check('another admin cannot change main', !!(await boss.next((m) => m.type === 'error' && m.request === 'account_update')));
boss.send({ type: 'account_invite', id: 'main' });
check('… nor invite into it', !!(await boss.next((m) => m.type === 'error' && m.request === 'account_invite')));
boss.send({ type: 'accounts' });
check('another admin sees all accounts', ((await boss.next((m) => m.type === 'accounts'))?.list as unknown[] ?? []).length === 3);
boss.ws.close();

// Deleting
owner.send({ type: 'account_delete', id: 'main' });
check('main cannot be deleted', !!(await owner.next((m) => m.type === 'error' && m.request === 'account_delete')));
owner.send({ type: 'account_delete', id });
check('admin deletes the account: its devices are disconnected', await Promise.race([guest.closed, new Promise<number>((r) => setTimeout(() => r(0), 2000))]) === 4004);
check('backends with accounts remove its data', !!(await desk.next((m) => m.type === 'account_deleted' && m.account === id)) && await none(old, (m) => m.type === 'account_deleted'));
check('… and get the people without it', !!(await desk.next((m) => m.type === 'people' && !(m.list as { id: string }[]).some((p) => p.id === id))));
const after = await client({ device: (guest.reply!.device as { token: string }).token });
check('the device key of a deleted account no longer works', after.reply?.ok === false && after.reply.loggedOut === true);
const ownerAgain = await client({ device: ownerKey });
check('main\'s device keeps working', ownerAgain.reply?.ok === true);

// An account deletes itself (the stores want it in the app), not another one
ownerAgain.send({ type: 'account_create', name: 'Leaving' });
const leaving = await ownerAgain.next((m) => m.type === 'account_created');
const leaver = await client({ pair: (leaving!.pair as { token: string }).token, name: 'Phone' });
ownerAgain.send({ type: 'account_update', id: 'leaving', manageBots: false });
check('an admin takes the right to manage bots away: the backends hear of it', !!(await desk.next((m) => m.type === 'people' && (m.list as { id: string; manageBots?: boolean }[]).some((p) => p.id === 'leaving' && p.manageBots === false))));
leaver.send({ type: 'account_update', id: 'leaving', manageBots: true });
check('a person cannot give it back to themselves', !!(await leaver.next((m) => m.type === 'error' && m.request === 'account_update')));
leaver.send({ type: 'account_delete', id: 'main' });
check('a person cannot delete another account', !!(await leaver.next((m) => m.type === 'error' && m.request === 'account_delete')));
leaver.send({ type: 'account_delete', id: 'leaving' });
check('a person deletes their own account: disconnected', await Promise.race([leaver.closed, new Promise<number>((r) => setTimeout(() => r(0), 2000))]) === 4004);
check('… backends remove its data', !!(await desk.next((m) => m.type === 'account_deleted' && m.account === 'leaving')));
check('… and its key no longer works', (await client({ device: (leaver.reply!.device as { token: string }).token })).reply?.loggedOut === true);
ownerAgain.send({ type: 'account_delete', id: 'main' });
check('main still cannot delete itself', !!(await ownerAgain.next((m) => m.type === 'error' && m.request === 'account_delete')));

for (const s of [desk, server, old, owner, second, ownerAgain]) s.ws.close();
await relay.close();

// After a restart the tombstone reaches a backend that was asleep
const restarted = await startRelay({ port: 0, host: '127.0.0.1', clientToken: CLIENT, agentToken: AGENT, dataDir, wake: parseWakeConfig({}), log: () => undefined });
const late = connect(`ws://127.0.0.1:${restarted.port}/ws/agent`, { authorization: `Bearer ${AGENT}`, 'x-machine': 'late', 'x-accounts': '1' });
const hello = await late.next((m) => m.type === 'relay_hello');
check('hello after a restart names the deleted account', ((hello?.deletedAccounts ?? []) as string[]).includes(id!) && !((hello?.accounts ?? []) as string[]).includes(id!));
late.ws.close();
await restarted.close();

if (failed) process.exit(1);
console.log('all tests passed');
