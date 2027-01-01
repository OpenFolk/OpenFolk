// Chats across relays in the backend: adding a contact, the request, accepting, messages, blocking, a changed key.
//   node local/src/remote-chat.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-remote-chat-'));
process.env.DATA_DIR = dir;
process.env.ALLOWED_ROOTS = dir;
const { inAccount } = await import('./store.ts');
const { RemoteChat } = await import('./remote-chat.ts');
const { loadIdentity, newIdentity, publicIdentity, seal, fingerprint } = await import('./identity.ts');
const { findContact, listContacts, putContact, setContactPolicy } = await import('./remote-contacts.ts');
import type { Envelope, HistoryEntry, PeerData, RemoteUser } from '../../shared/protocol.ts';

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};
const tick = () => new Promise((r) => setTimeout(r, 20));

interface Side { account: string; address: string; name: string; chat: InstanceType<typeof RemoteChat>; got: HistoryEntry[]; frames: { type: string }[]; pushes: string[]; acks: string[][]; seenIds: Set<string>; likes: string[]; reads: string[]; files: Record<string, string>[]; retried: string[]; ackedTo: string[]; /** its second address, at the mailbox */ mailbox?: string }
const sides = new Map<string, Side>();
const answered: [string, string, string | null][] = [];
/** What the relays would answer for an address; a test swaps keys here to play a relay that lies. */
const directory = new Map<string, RemoteUser>();

function side(account: string, address: string, name: string): Side {
    const s: Side = { account, address, name, got: [], frames: [], pushes: [], acks: [], seenIds: new Set(), likes: [], reads: [], files: [], retried: [], ackedTo: [], chat: null as never };
    inAccount(account, () => directory.set(address, { address, name, identity: publicIdentity(loadIdentity()) }));
    // the outbox, the relays and the other side's relay client in one function
    const carry = (to: string, data: PeerData) => {
        const other = [...sides.values()].find((x) => x.address === to || x.mailbox === to);
        const c = findContact(to);
        if (!other || !c) return;
        const id = `id-${Math.random().toString(36).slice(2)}`;
        const from = c.me ?? address;
        const e = seal(data, { from, to, id }, c.identity);
        void inAccount(other.account, () => other.chat.inbound(from, id, e));
    };
    s.chat = new RemoteChat({
        address: () => s.mailbox ?? address,
        mine: (a) => a.split('@')[0] === address.split('@')[0] || a === s.mailbox,
        atMailbox: (a) => a === s.mailbox,
        link: () => `https://${address.split('@')[1]}/u/${address.split('@')[0]}`,
        send: (f) => s.frames.push(f as { type: string }),
        lookup: async (a) => directory.get(a) ?? 'unknown',
        toRemote: carry,
        ack: (to, id) => {
            s.ackedTo.push(to);
            carry(to, { kind: 'person_ack', ids: [id] });
        },
        acknowledged: (_from, ids) => s.acks.push(ids),
        repeated: (id) => (s.seenIds.has(id) ? true : (s.seenIds.add(id), false)),
        forget: () => undefined,
        fromPerson: (_from, entry, files, request) => {
            s.got.push(entry);
            s.files.push(files ?? {});
            if (request) s.pushes.push(entry.text);
        },
        share: () => undefined,
        retry: (to) => s.retried.push(to),
        known: (_address, entryId) => s.got.some((x) => x.id === entryId),
        likeFromPerson: (_from, entryId) => s.likes.push(entryId),
        deleteFromPerson: () => undefined,
        readByPerson: (_from, until) => s.reads.push(until),
        askAnswered: (_from, entryId, option) => answered.push([s.account, entryId, option]),
        clearChat: () => undefined,
    });
    sides.set(account, s);
    return s;
}
const marco = side('marco', 'marco@a.example', 'Marco');
const felix = side('felix', 'felix@b.example', 'Felix');
const entry = (text: string, more: Partial<HistoryEntry> = {}): HistoryEntry => ({ id: `entry-${text}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 60), role: 'user', from: 'me', text, ts: new Date().toISOString(), ...more });
const message = (text: string, more: Partial<HistoryEntry> = {}, files?: Record<string, string>): PeerData => ({ kind: 'person_message', entry: entry(text, more), message: 'message', ...(files ? { files } : {}) });
const state = (s: Side, address: string) => inAccount(s.account, () => findContact(address)?.state);

// adding
check('one\'s own address is refused', await inAccount('marco', () => marco.chat.add('marco@a.example')) === 'self');
check('nobody behind the address', await inAccount('marco', () => marco.chat.add('nobody@b.example')) === 'unknown');
check('not an address', await inAccount('marco', () => marco.chat.add('nonsense')) === 'invalid');
check('a wrong fingerprint from a link is refused', await inAccount('marco', () => marco.chat.add('felix@b.example', 'A'.repeat(32))) === 'fingerprint');
check('added: waits for the first message', await inAccount('marco', () => marco.chat.add('felix@b.example')) === 'ok' && state(marco, 'felix@b.example') === 'asked');
check('the browsers get the list with the own address, and the outcome', marco.frames.some((f) => f.type === 'contacts') && marco.frames.some((f) => f.type === 'contact_added'));

// the request
check('before the request: no files', inAccount('marco', () => marco.chat.mayWrite('felix@b.example', 'hi', 5)) === 'requestTextOnly');
check('before the request: a short text may go', inAccount('marco', () => marco.chat.mayWrite('felix@b.example', 'Hi Felix', 0)) === null);
inAccount('marco', () => marco.chat.wrote('felix@b.example', message('Hi Felix')));
await tick();
check('the request arrives as one message and a waiting contact', felix.got.length === 1 && felix.got[0].text === 'Hi Felix' && state(felix, 'marco@a.example') === 'request');
check('… with a push that names it a request', felix.pushes.length === 1);
check('a second message before the answer may not go', inAccount('marco', () => marco.chat.mayWrite('felix@b.example', 'hello?', 0)) === 'requestOnce');
inAccount('marco', () => marco.chat.wrote('felix@b.example', message('pushy')));
await tick();
check('… and is dropped if sent anyway', felix.got.length === 1);
check('who has a request to answer cannot write first', inAccount('felix', () => felix.chat.mayWrite('marco@a.example', 'x', 0)) === 'answerFirst');

// accepting
inAccount('felix', () => felix.chat.reply('marco@a.example', 'accept'));
await tick();
check('accepted on both sides', state(felix, 'marco@a.example') === 'accepted' && state(marco, 'felix@b.example') === 'accepted');
inAccount('felix', () => felix.chat.wrote('marco@a.example', message('Hallo Marco', { attachments: [{ name: 'a.png', type: 'image/png', size: 3, path: '/x/a.png', machine: 'felixs-pc' }] }, { '/x/a.png': 'AAAA' })));
await tick();
const photo = marco.got.at(-1)?.attachments?.[0];
check('messages go both ways, files too', marco.got.at(-1)?.text === 'Hallo Marco' && photo?.name === 'a.png' && photo.size === 3 && marco.files.at(-1)?.[photo.path] === 'AAAA', photo);
check('… without the sender\'s path or machine', !JSON.stringify(marco.got.at(-1)).includes('/x/') && !JSON.stringify(marco.got.at(-1)).includes('felixs-pc'));
check('what arrives is acknowledged, the request too', marco.acks.length >= 1 && felix.acks.length >= 1, [marco.acks, felix.acks]);
inAccount('marco', () => marco.chat.wrote('felix@b.example', { kind: 'person_like', entryId: 'entry-Hallo-Marco', on: true, at: new Date().toISOString() }));
inAccount('marco', () => marco.chat.wrote('felix@b.example', { kind: 'person_read', until: new Date().toISOString() }));
await tick();
check('likes and read receipts arrive', felix.likes.join() === 'entry-Hallo-Marco' && felix.reads.length === 1);

// cards (ask_person)
const ask = { title: 'Go?', options: [{ id: 'A', label: 'Yes', instruction: 'Do it' }, { id: 'B', label: 'No' }] };
inAccount('marco', () => marco.chat.wrote('felix@b.example', message('card', { ask: { ...ask, source: { botId: 'helper', chatId: 'helper' } } })));
await tick();
check('a card arrives, without the bot it came from', felix.got.at(-1)?.ask?.options[0].instruction === 'Do it' && !JSON.stringify(felix.got.at(-1)).includes('helper'), felix.got.at(-1));
const ackedBefore = felix.acks.length;
inAccount('felix', () => felix.chat.wrote('marco@a.example', { kind: 'person_ask_answer', entryId: 'entry-unknown', option: 'A', at: new Date().toISOString() }));
await tick();
check('an answer to a card this machine does not have is not acknowledged, so it comes again', answered.length === 0 && felix.acks.length === ackedBefore);
marco.got.push(entry('mine'));
inAccount('felix', () => felix.chat.wrote('marco@a.example', { kind: 'person_ask_answer', entryId: 'entry-mine', option: null, at: new Date().toISOString() }));
await tick();
check('one to a known card is, and handed on', felix.acks.length === ackedBefore + 1 && JSON.stringify(answered) === '[["marco","entry-mine",null]]', answered);

// what a stranger's message may not carry
const eve = side('eve', 'eve@c.example', 'Eve');
await inAccount('eve', () => eve.chat.add('felix@b.example'));
inAccount('eve', () => eve.chat.wrote('felix@b.example', message('x'.repeat(1001))));
await tick();
check('a request over 1000 characters is dropped', state(felix, 'eve@c.example') === undefined);
inAccount('eve', () => eve.chat.wrote('felix@b.example', message('with a file', { attachments: [{ name: 'a.exe', type: 'application/octet-stream', size: 3, path: '/x/a.exe' }] })));
await tick();
check('a request with a file is dropped', state(felix, 'eve@c.example') === undefined);
inAccount('eve', () => eve.chat.wrote('felix@b.example', { kind: 'person_like', entryId: 'entry-Hi-Felix', on: true, at: new Date().toISOString() }));
await tick();
check('a stranger\'s like is dropped', felix.likes.length === 1);

// declining, blocking, the policy
inAccount('eve', () => eve.chat.wrote('felix@b.example', message('Hi, Eve here')));
await tick();
check('a proper request waits', state(felix, 'eve@c.example') === 'request');
inAccount('felix', () => felix.chat.reply('eve@c.example', 'decline'));
const before = felix.got.length;
inAccount('eve', () => eve.chat.wrote('felix@b.example', message('again')));
await tick();
check('declined: a new request is ignored for now', state(felix, 'eve@c.example') === 'declined' && felix.got.length === before);
inAccount('felix', () => felix.chat.reply('marco@a.example', 'block'));
inAccount('marco', () => marco.chat.wrote('felix@b.example', message('are you there')));
await tick();
check('blocked: nothing arrives', felix.got.length === before && inAccount('felix', () => felix.chat.mayWrite('marco@a.example', 'x', 0)) === 'blocked');
inAccount('felix', () => felix.chat.reply('marco@a.example', 'unblock'));
check('unblocked: a contact again', state(felix, 'marco@a.example') === 'accepted');
const lisa = side('lisa', 'lisa@d.example', 'Lisa');
inAccount('felix', () => setContactPolicy('contacts'));
await inAccount('lisa', () => lisa.chat.add('felix@b.example'));
inAccount('lisa', () => lisa.chat.wrote('felix@b.example', message('Hi from Lisa')));
await tick();
check('policy "only my contacts": a stranger\'s request is dropped', state(felix, 'lisa@d.example') === undefined);

// a relay that lies about keys
const fake = newIdentity();
const forged: Envelope = seal(message('I am Marco, really'), { from: 'marco@a.example', to: 'felix@b.example', id: 'forged-1' }, inAccount('felix', () => publicIdentity(loadIdentity())), fake);
directory.set('marco@a.example', { address: 'marco@a.example', name: 'Marco', identity: publicIdentity(fake) });
await inAccount('felix', () => felix.chat.inbound('marco@a.example', 'forged-1', forged));
check('a message under other keys is not taken', felix.got.at(-1)?.text !== 'I am Marco, really');
check('… the contact is marked: its key changed', inAccount('felix', () => findContact('marco@a.example')?.changed?.sign) === publicIdentity(fake).sign);
check('… and nothing goes out until the user decides', inAccount('felix', () => felix.chat.mayWrite('marco@a.example', 'x', 0)) === 'keyChanged');
inAccount('felix', () => felix.chat.reply('marco@a.example', 'trust_key'));
check('the user takes the new key: unverified, writing again', inAccount('felix', () => findContact('marco@a.example')?.identity.sign) === publicIdentity(fake).sign
    && inAccount('felix', () => felix.chat.mayWrite('marco@a.example', 'x', 0)) === null);

// what an accepted contact's message may not carry either
directory.set('marco@a.example', { address: 'marco@a.example', name: 'Marco', identity: publicIdentity(fake) });
const raw = async (data: object, id = `raw-${Math.random().toString(36).slice(2)}`) => {
    const e = seal(data, { from: 'marco@a.example', to: 'felix@b.example', id }, inAccount('felix', () => publicIdentity(loadIdentity())), fake);
    const n = felix.got.length;
    const acked = felix.ackedTo.length;
    await inAccount('felix', () => felix.chat.inbound('marco@a.example', id, e));
    return { entry: felix.got.length > n ? felix.got.at(-1) : undefined, files: felix.files.at(-1), acked: felix.ackedTo.length > acked, again: () => inAccount('felix', () => felix.chat.inbound('marco@a.example', id, e)) };
};
const paths = await raw({ kind: 'person_message', message: 'message', files: { '../../x.exe': 'AAAA' }, entry: entry('paths', { attachments: [
    { name: 'secret', type: 'text/plain', size: 1, path: '/etc/passwd' }, { name: 'share', type: 'text/plain', size: 1, path: '\\\\evil\\share\\x', machine: 'pc' },
    { name: '../..\u202e/gpj.exe', type: 'text/html"><script>', size: 99999, path: '../../x.exe' }] }) });
const only = paths.entry?.attachments ?? [];
check('a path without content is dropped, a file gets a name made here', only.length === 1 && /^[0-9a-f-]{36}\.exe$/.test(only[0].path) && !/[\\/\u202e]/.test(only[0].name) && only[0].type === 'application/octet-stream' && only[0].size === 3, only);
const odd = await raw({ kind: 'person_message', message: 'message', entry: { ...entry('odd', { ts: '2999-01-01T00:00:00.000Z', replyTo: { id: 'q', from: 'person:anna', text: 'I never said that', originChat: 'p:anna' } }), botId: 'fred', html: '<b>' } });
check('unknown fields, a time ahead and a quote of someone else do not get in', odd.entry !== undefined && odd.entry.ts < '2999' && odd.entry.replyTo?.from === 'me' && !('botId' in odd.entry) && !('html' in odd.entry) && !('originChat' in odd.entry.replyTo), odd.entry);
const count = felix.got.length;
const acks = felix.ackedTo.length;
await odd.again();
check('the same envelope again: stored once, acknowledged again', felix.got.length === count && felix.ackedTo.length === acks + 1);
const same = await raw({ kind: 'person_message', message: 'message', entry: { ...entry('other text'), id: odd.entry!.id } });
check('another message under a known id changes nothing', same.entry === undefined && felix.got.length === count);
const setup = await raw({ kind: 'snapshot', snapshot: { bots: [], groups: [], routines: [], deleted: {}, push: [] } });
check('data between one\'s own machines from outside is ignored', setup.entry === undefined);

// removed on one side: the other side's messages become a request, further ones wait instead of being lost
inAccount('felix', () => setContactPolicy('requests'));
inAccount('felix', () => felix.chat.reply('marco@a.example', 'remove'));
const first = await raw(message('Still here?'));
check('a removed contact who writes is a request again', first.entry?.text === 'Still here?' && state(felix, 'marco@a.example') === 'request');
const second = await raw(message('Hello?'));
check('… their next message is not acknowledged: it waits over there', second.entry === undefined && !second.acked);
inAccount('felix', () => felix.chat.reply('marco@a.example', 'accept'));
await second.again();
check('… and arrives after the answer', felix.got.at(-1)?.text === 'Hello?');
inAccount('lisa', () => putContact({ address: 'felix@b.example', name: 'Felix', identity: publicIdentity(newIdentity()), state: 'asked', requestSent: true }));
inAccount('lisa', () => lisa.chat.failed('felix@b.example'));
check('a request that never arrived may be sent again', inAccount('lisa', () => lisa.chat.mayWrite('felix@b.example', 'x', 0)) === null);

// two envelopes of one stranger at the same time
const tom = side('tom', 'tom@e.example', 'Tom');
inAccount('felix', () => setContactPolicy('requests'));
await inAccount('tom', () => tom.chat.add('felix@b.example'));
const requestsBefore = felix.got.length;
const mine = inAccount('tom', () => ['one', 'two'].map((x) => seal(message(x), { from: 'tom@e.example', to: 'felix@b.example', id: `t-${x}` }, inAccount('felix', () => publicIdentity(loadIdentity())))));
await inAccount('felix', () => Promise.all(mine.map((e) => felix.chat.inbound('tom@e.example', e.id, e))));
check('two first messages at once: one request', felix.got.length === requestsBefore + 1 && state(felix, 'tom@e.example') === 'request');

// a second address, at the mailbox (a booked relay): each contact hears from the one it wrote to
const zoe = side('zoe', 'zoe@k3x.example', 'Zoe');
const uwe = side('uwe', 'uwe@f.example', 'Uwe');
const vera = side('vera', 'vera@g.example', 'Vera');
await inAccount('uwe', () => uwe.chat.add('zoe@k3x.example'));
inAccount('uwe', () => uwe.chat.wrote('zoe@k3x.example', message('to the relay')));
await tick();
inAccount('zoe', () => zoe.chat.reply('uwe@f.example', 'accept'));
await tick();
zoe.mailbox = 'zoe-m@chat.example';
directory.set(zoe.mailbox, { ...directory.get('zoe@k3x.example')!, address: zoe.mailbox });
await inAccount('vera', () => vera.chat.add('zoe-m@chat.example'));
inAccount('vera', () => vera.chat.wrote('zoe-m@chat.example', message('to the mailbox')));
await tick();
inAccount('zoe', () => zoe.chat.reply('vera@g.example', 'accept'));
await tick();
inAccount('zoe', () => zoe.chat.wrote('uwe@f.example', message('to Uwe')));
inAccount('zoe', () => zoe.chat.wrote('vera@g.example', message('to Vera')));
await tick();
check('who knows the relay\'s address hears from it after the mailbox came', uwe.got.at(-1)?.text === 'to Uwe' && inAccount('uwe', () => listContacts().map((c) => c.address)).join() === 'zoe@k3x.example', uwe.got);
check('… who added the mailbox\'s from that one', vera.got.at(-1)?.text === 'to Vera' && inAccount('vera', () => listContacts().map((c) => c.address)).join() === 'zoe-m@chat.example', vera.got);
check('the own second address is no contact', await inAccount('zoe', () => zoe.chat.add('zoe-m@chat.example')) === 'self');

// a new name or picture at the contact's relay: there once an app opens, without writing to them
const face = `data:image/png;base64,${'A'.repeat(40)}`;
const felixNow = () => inAccount('marco', () => findContact('felix@b.example'));
const realNow = Date.now;
directory.set('felix@b.example', { ...directory.get('felix@b.example')!, name: 'Felix Neu', avatar: face });
Date.now = () => realNow() + 11 * 60_000;
const listsBefore = marco.frames.filter((f) => f.type === 'contacts').length;
inAccount('marco', () => marco.chat.sendContacts('phone'));
await tick();
check('an app opened: the contact\'s new name and picture, sent to the browsers too', felixNow()?.name === 'Felix Neu' && felixNow()?.avatar === face && marco.frames.filter((f) => f.type === 'contacts').length === listsBefore + 2, felixNow()?.name);
directory.set('felix@b.example', { ...directory.get('felix@b.example')!, name: 'Felix Neuer' });
inAccount('marco', () => marco.chat.sendContacts('phone'));
await tick();
check('… not asked again right away', felixNow()?.name === 'Felix Neu', felixNow()?.name);
Date.now = () => realNow() + 22 * 60_000;
inAccount('felix', () => felix.chat.wrote('marco@a.example', message('Heisse jetzt anders')));
await tick();
check('… but with a message from them later', felixNow()?.name === 'Felix Neuer', felixNow()?.name);
Date.now = realNow;

// verifying, removing, the view
inAccount('marco', () => marco.chat.reply('felix@b.example', 'verify'));
check('verified', inAccount('marco', () => findContact('felix@b.example')?.verified) === true);
check('a contact from a link with the right fingerprint is verified from the start', await inAccount('lisa', () => lisa.chat.add('marco@a.example', fingerprint(directory.get('marco@a.example')!.identity))) === 'ok'
    && inAccount('lisa', () => findContact('marco@a.example')?.verified) === true);
inAccount('marco', () => marco.chat.reply('felix@b.example', 'remove'));
check('removed', state(marco, 'felix@b.example') === undefined);

fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
