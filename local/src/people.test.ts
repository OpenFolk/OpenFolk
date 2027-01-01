// Person chats between accounts and the bots' hand-over to a person:  node local/src/people.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-people-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = dir;

const { inAccount, accountPath } = await import('./store.ts');
const { setPeople, contactsOf, loadPersonChats } = await import('./people.ts');
const { readHistory, historyFile } = await import('./history.ts');
const { saveBot, isMuted } = await import('./bots.ts');
const { snapshot, merge } = await import('./sync.ts');
const { botTools } = await import('./bot-tools.ts');
const { searchHistoryText, readHistoryText } = await import('./history-tools.ts');
const { checkClientFrame } = await import('./frames.ts');
const { BotManager } = await import('./agent.ts');
import type { AgentFrame, ClientFrame, HistoryEntry, PeerData } from '../../shared/protocol.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

setPeople([
    { id: 'main', name: 'Marco', admin: true, reach: 'all' },
    { id: 'anna', name: 'Anna', admin: false, reach: 'all' },
    { id: 'kunde', name: 'Kunde Müller', admin: false, reach: 'admins' },
]);
check('a customer reaches only the admins', contactsOf('kunde').map((p) => p.id).join() === 'main');
check('a team member reaches the team, not the customer', contactsOf('anna').map((p) => p.id).join() === 'main');
check('an admin reaches everyone but itself', contactsOf('main').map((p) => p.id).join() === 'anna,kunde');
check('an account the relay does not list reaches nobody', contactsOf('ghost').length === 0);
// The relay's pictures of the accounts reach the browsers with the contacts; anything but an image stays out
setPeople([
    { id: 'main', name: 'Marco', admin: true, reach: 'all', avatar: 'data:image/jpeg;base64,/9j/4AAQ' },
    { id: 'anna', name: 'Anna', admin: false, reach: 'all', avatar: 'javascript:alert(1)' },
    { id: 'kunde', name: 'Kunde Müller', admin: false, reach: 'admins' },
]);
check('a contact keeps its picture', contactsOf('kunde')[0]?.avatar === 'data:image/jpeg;base64,/9j/4AAQ', contactsOf('kunde'));
check('a picture that is no image is dropped', contactsOf('main').every((p) => !p.avatar), contactsOf('main'));
setPeople([
    { id: 'main', name: 'Marco', admin: true, reach: 'all' },
    { id: 'anna', name: 'Anna', admin: false, reach: 'all' },
    { id: 'kunde', name: 'Kunde Müller', admin: false, reach: 'admins' },
]);

// Three accounts on this machine, wired like accounts.ts does
type Manager = InstanceType<typeof BotManager> & Record<string, unknown>;
const frames: Record<string, AgentFrame[]> = { main: [], anna: [], kunde: [] };
const managers: Record<string, Manager> = {};
for (const id of Object.keys(frames)) {
    managers[id] = inAccount(id, () => new BotManager((f) => { frames[id].push(f); }) as Manager);
}
for (const [id, m] of Object.entries(managers)) {
    m.otherAccount = (other, fn) => {
        if (!managers[other] || other === id) return false;
        inAccount(other, () => fn(managers[other]));
        return true;
    };
}
const handle = (account: string, frame: ClientFrame) => inAccount(account, () => managers[account].handle(frame, 'c1'));
const last = (account: string, type: string) => frames[account].findLast((f) => f.type === type) as Record<string, unknown> | undefined;
const history = (account: string, chatId: string) => inAccount(account, () => readHistory(chatId));

check('frames: people and person_chat_delete pass the check', checkClientFrame({ type: 'people' }).ok && checkClientFrame({ type: 'person_chat_delete', account: 'kunde' }).ok);

handle('kunde', { type: 'people' });
const people = last('kunde', 'people') as { list: { id: string }[] } | undefined;
check('people frame: the contacts of the account', people?.list.map((p) => p.id).join() === 'main', people);

// A message from the customer to Marco
handle('kunde', { type: 'send', chatId: 'p:main', text: 'Hallo Marco, die Rechnung fehlt.' });
const sent = history('kunde', 'p:main');
const got = history('main', 'p:kunde');
check('sender keeps it as its own', sent.length === 1 && sent[0].from === 'me', sent);
check('receiver gets it from the person, same id', got.length === 1 && got[0].from === 'person:kunde' && got[0].id === sent[0].id, got);
check('both sides see it at once', (last('kunde', 'user') as { chatId?: string })?.chatId === 'p:main' && (last('main', 'user') as { chatId?: string })?.chatId === 'p:kunde');
check('stored as person-<id>.jsonl', inAccount('main', () => path.basename(historyFile('p:kunde'))) === 'person-kunde.jsonl');

// A reply with a quote and a file
const file = Buffer.from('invoice').toString('base64');
handle('main', { type: 'send', chatId: 'p:kunde', text: 'Kommt sofort', attachments: [{ name: 'rechnung.txt', type: 'text/plain', data: file }], replyTo: { id: got[0].id!, from: 'person:kunde', text: got[0].text } });
const reply = history('kunde', 'p:main').at(-1)!;
check('a quote of the receiver\'s own message turns into "me"', reply.replyTo?.from === 'me', reply.replyTo);
check('the reply comes from the person', reply.from === 'person:main');
const copy = reply.attachments?.[0]?.path ?? '';
check('the file is copied into the receiver\'s uploads', copy.startsWith(inAccount('kunde', () => accountPath('uploads')).replace(/\\/g, '/')) && fs.existsSync(copy), copy);

// Voice messages go without transcription
handle('main', { type: 'send', chatId: 'p:kunde', text: '', attachments: [{ name: 'voice.webm', type: 'audio/webm', data: file }] });
check('a voice message arrives as it is', history('kunde', 'p:main').at(-1)?.voice === true);

// Likes: on what the other person wrote, visible in both halves
check('frames: like passes the check', checkClientFrame({ type: 'like', chatId: 'p:main', entryId: 'x', on: true }).ok);
handle('main', { type: 'like', chatId: 'p:kunde', entryId: got[0].id!, on: true });
const likeOf = (account: string, chatId: string) => history(account, chatId).find((e) => e.id === got[0].id)?.like;
check('a like is stored with the liker\'s half', likeOf('main', 'p:kunde')?.on === true, likeOf('main', 'p:kunde'));
check('… and with the author\'s', likeOf('kunde', 'p:main')?.on === true, likeOf('kunde', 'p:main'));
const likedFrame = (account: string) => last(account, 'liked') as { chatId?: string; entryId?: string; on?: boolean } | undefined;
check('both sides\' browsers hear of it', likedFrame('main')?.chatId === 'p:kunde' && likedFrame('main')?.on === true
    && likedFrame('kunde')?.chatId === 'p:main' && likedFrame('kunde')?.entryId === got[0].id, [likedFrame('main'), likedFrame('kunde')]);
const errors = () => frames.main.filter((f) => f.type === 'error').length;
const refused = errors();
handle('main', { type: 'like', chatId: 'p:kunde', entryId: reply.id!, on: true });
check('one\'s own message cannot be liked', errors() === refused + 1 && !history('main', 'p:kunde').find((e) => e.id === reply.id)?.like);
handle('main', { type: 'like', chatId: 'helper', entryId: got[0].id!, on: true });
check('nor a message outside a person chat', errors() === refused + 2);
// Another machine of the account: a newer like state of a known entry is taken over, an older one is not
const stale = { ...got[0], like: { on: false, at: '2000-01-01T00:00:00.000Z' } };
inAccount('main', () => merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], history: { 'p:kunde': [stale] } }));
check('an older like state from another machine changes nothing', likeOf('main', 'p:kunde')?.on === true);
handle('main', { type: 'like', chatId: 'p:kunde', entryId: got[0].id!, on: false });
check('taking the like back reaches both halves', likeOf('main', 'p:kunde')?.on === false && likeOf('kunde', 'p:main')?.on === false && likedFrame('kunde')?.on === false);
const newer = { ...got[0], like: { on: true, at: '2999-01-01T00:00:00.000Z' } };
inAccount('anna', () => merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], history: { 'p:kunde': [{ ...got[0], like: undefined }] } }));
check('sync: a newer like of a known entry is taken over', inAccount('anna', () => merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], history: { 'p:kunde': [newer] } })).history.includes('p:kunde')
    && history('anna', 'p:kunde')[0]?.like?.on === true);

// Reach
const before = frames.anna.length;
handle('anna', { type: 'send', chatId: 'p:kunde', text: 'Hi' });
check('a team member cannot write to a customer', history('kunde', 'p:anna').length === 0 && frames.anna.slice(before).some((f) => f.type === 'error'));
handle('kunde', { type: 'send', chatId: 'p:ghost', text: 'Hi' });
check('nor to an account that is not there', history('kunde', 'p:ghost').length === 0);

// Favorite, mute, delete
handle('main', { type: 'favorite', chatId: 'p:kunde', on: true });
handle('main', { type: 'mute', chatId: 'p:kunde', on: true });
const flags = (last('main', 'people') as { chats: { id: string; favorite?: boolean; muted?: boolean }[] }).chats.find((c) => c.id === 'kunde');
check('favorite and mute per person chat', flags?.favorite === true && flags?.muted === true, flags);
check('muted person chat counts as muted', inAccount('main', () => isMuted('p:kunde')));
const old: HistoryEntry[] = history('main', 'p:kunde');
handle('main', { type: 'person_chat_delete', account: 'kunde' });
check('deleting empties this half only', history('main', 'p:kunde').length === 0 && history('kunde', 'p:main').length === 3);
check('… and drops favorite and mute', !inAccount('main', () => loadPersonChats()[0].favorite) && !inAccount('main', () => isMuted('p:kunde')));
inAccount('main', () => merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], history: { 'p:kunde': old } }));
check('another machine\'s copy does not bring it back', history('main', 'p:kunde').length === 0);
handle('kunde', { type: 'send', chatId: 'p:main', text: 'Noch eine Frage' });
check('a new message arrives after deleting', history('main', 'p:kunde').length === 1);
const snap = inAccount('main', () => snapshot(true));
check('the snapshot carries the person chats and their history', !!snap.personChats?.some((c) => c.id === 'kunde' && c.cleared) && snap.history?.['p:kunde']?.length === 1);
const cleared = inAccount('anna', () => merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], history: { 'p:main': old }, personChats: [{ id: 'main', cleared: '2999-01-01T00:00:00.000Z', updatedAt: '2999-01-01T00:00:00.000Z' }] }));
check('a deletion from another machine is taken over', cleared.personChats && history('anna', 'p:main').length === 0);

// Bots do not read person chats
inAccount('main', () => saveBot({ id: 'helper', name: 'Helper', role: '', folder: dir, model: 'default', tone: '', avatar: '', approval: 'never', machine: '' }));
const found = inAccount('main', () => searchHistoryText({ query: 'Frage' }, 'helper', []));
check('search_history skips person chats', found.text.startsWith('No hits'), found.text);
check('read_history refuses a person chat', inAccount('main', () => readHistoryText({ chat: 'p:kunde', entry_id: 'x' }, 'helper')).error === true);

// Hand-over from a support bot of the customer account to Marco
const support = inAccount('kunde', () => saveBot({ id: 'support', name: 'Support', role: '', folder: dir, model: 'default', tone: '', avatar: '', approval: 'never', machine: '', contact: 'main' }));
const plain = inAccount('kunde', () => saveBot({ id: 'plain', name: 'Plain', role: '', folder: dir, model: 'default', tone: '', avatar: '', approval: 'never', machine: '' }));
// a session builds its tools inside its account (the settings decide e.g. the explain mode), so does the test
const names = (bot: typeof support) => inAccount('kunde', () => botTools({ bot, currentTurn: null, key: bot.id } as never, {} as never)).map((x) => x.name);
check('hand_over only for a bot with a contact', names(support).includes('hand_over') && !names(plain).includes('hand_over'));
check('the contact is stored with the bot', support.contact === 'main');
const host = (managers.kunde as unknown as { toolHost: { handOver: (s: unknown, summary: string) => { content: { text: string }[]; isError: boolean } } }).toolHost;
const session = { bot: support, currentTurn: { chatId: 'support' }, key: 'support' };
const r1 = inAccount('kunde', () => host.handOver(session, 'Kunde braucht die Rechnung 2026-11 neu.'));
check('hand-over succeeds', !r1.isError, r1.content[0].text);
const event = history('kunde', 'support').at(-1);
check('the bot chat gets an event with a link to the person', event?.role === 'event' && event.person === 'main', event);
const note = history('main', 'p:kunde').at(-1);
check('the contact gets the summary in the person chat', note?.role === 'event' && note.text.includes('Rechnung 2026-11'), note);
check('… so does the customer\'s half', history('kunde', 'p:main').at(-1)?.text.includes('Rechnung 2026-11') === true);
const r2 = inAccount('kunde', () => host.handOver(session, 'Nochmal'));
check('a second hand-over right after is refused', r2.isError);
const lonely = { bot: { ...support, contact: 'anna' }, currentTurn: { chatId: 'support' }, key: 'support' };
check('a contact the account cannot reach is refused', inAccount('kunde', () => host.handOver({ ...lonely, currentTurn: { chatId: 'support~ab12' } }, 'x')).isError);

// message_person: a bot of Marco's writes to Anna, after Marco approved the text on a card
type ToolResult = { content: { text: string }[]; isError?: boolean };
const mpHelper = inAccount('main', () => saveBot({ id: 'writer', name: 'Helper', role: '', folder: dir, model: 'default', tone: '', avatar: '', approval: 'never', machine: '' }));
const mpMainHost = (managers.main as unknown as { toolHost: never }).toolHost;
const mpTools = inAccount('main', () => botTools({ bot: mpHelper, currentTurn: { chatId: 'writer' }, key: 'writer' } as never, mpMainHost));
const mpWriteTool = mpTools.find((x) => x.name === 'message_person');
check('message_person is there where the account has someone to write to', !!mpWriteTool);
const mpWrite = (args: Record<string, unknown>) => inAccount('main', () => mpWriteTool!.handler(args as never, undefined)) as Promise<ToolResult>;
const mpCards: { tool: string; summary: string; detail: string }[] = [];
let mpAnswer: 'allow' | 'deny' = 'deny';
managers.main.approval = async (_s: unknown, _t: unknown, tool: string, input: { summary: string; detail: string }) => {
    mpCards.push({ tool, ...input });
    return mpAnswer === 'allow' ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'no' };
};
const mpListed = await mpWrite({});
check('without a person: the people to write to', !mpListed.isError && mpListed.content[0].text.includes('Anna (anna)') && mpListed.content[0].text.includes('Kunde Müller'), mpListed.content[0].text);
const mpBefore = history('anna', 'p:main').length;
const mpRefused = await mpWrite({ person: 'Anna', text: 'Kurzer Stand: alles läuft.' });
check('a card with the full text, whatever the bot\'s level; refused: nothing sent', mpRefused.isError === true && mpCards.length === 1 && mpCards[0].tool === 'openfolk_person_message'
    && mpCards[0].detail === 'Kurzer Stand: alles läuft.' && history('anna', 'p:main').length === mpBefore, mpCards);
mpAnswer = 'allow';
const mpSent = await mpWrite({ person: 'anna', text: 'Kurzer Stand: alles läuft.' });
const mpArrived = history('anna', 'p:main').at(-1);
const mpMine = history('main', 'p:anna').at(-1);
check('approved: in both halves with the same id, marked as the bot\'s', !mpSent.isError && mpArrived?.from === 'person:main' && mpArrived.text.includes('Helper') && mpArrived.text.includes('alles läuft')
    && mpMine?.from === 'me' && mpMine.id === mpArrived.id, { mpArrived, mpMine });
check('the bot\'s chat says it was sent', history('main', 'writer').at(-1)?.role === 'event' && history('main', 'writer').at(-1)?.person === 'anna');
check('someone unknown is refused with the list', (await mpWrite({ person: 'Bernd', text: 'x' })).isError === true);

// Chosen contacts ('listed'): only those named, and only if the other side does not limit itself either
setPeople([
    { id: 'main', name: 'Marco', admin: true, reach: 'all' },
    { id: 'anna', name: 'Anna', admin: false, reach: 'all' },
    { id: 'kunde', name: 'Kunde Müller', admin: false, reach: 'listed', contacts: ['anna'] },
    { id: 'other', name: 'Other', admin: false, reach: 'listed', contacts: ['kunde'] },
]);
check('listed: reaches exactly the accounts it names, an admin too only if named', contactsOf('kunde').map((p) => p.id).join() === 'anna');
check('listed: an admin it does not name does not reach it', !contactsOf('main').some((p) => p.id === 'kunde'));
check('listed on both sides: both have to name each other', !contactsOf('other').some((p) => p.id === 'kunde'));

// Across machines: the customer's account lives on a machine of its own, Marco's half arrives through the relay
setPeople([
    { id: 'main', name: 'Marco', admin: true, reach: 'all' },
    { id: 'kunde', name: 'Kunde Müller', admin: false, reach: 'listed', contacts: ['main'] },
]);
const routed: { to: string; data: PeerData }[] = [];
managers.kunde.otherAccount = () => false;
managers.kunde.toAccount = (to, data) => { routed.push({ to, data }); };
handle('kunde', { type: 'send', chatId: 'p:main', text: 'Von meinem Rechner', attachments: [{ name: 'notiz.txt', type: 'text/plain', data: Buffer.from('notiz').toString('base64') }] });
const out = routed.at(-1);
check('a person on another machine: the message goes through the relay, with its file', out?.to === 'main' && out.data.kind === 'person_message'
    && out.data.message === 'message' && Object.values(out.data.files ?? {})[0] === Buffer.from('notiz').toString('base64'), out?.data.kind);
const theirs = history('kunde', 'p:main').at(-1);
check('the sender keeps its half as always', theirs?.text === 'Von meinem Rechner' && theirs.from === 'me');
// What arrives on Marco's machine; the sender's file path does not exist there
if (out?.data.kind === 'person_message') {
    const moved = { ...out.data, entry: { ...out.data.entry, attachments: out.data.entry.attachments?.map((a) => ({ ...a, path: '/elsewhere/notiz.txt', machine: 'laptop' })) },
        files: { '/elsewhere/notiz.txt': Object.values(out.data.files ?? {})[0] } };
    inAccount('main', () => managers.main.personInbound('kunde', moved));
}
const arrived = history('main', 'p:kunde').at(-1);
const arrivedFile = arrived?.attachments?.[0]?.path ?? '';
check('it arrives in the receiver\'s half from the person, with the file in its uploads', arrived?.from === 'person:kunde' && arrived.text === 'Von meinem Rechner'
    && fs.existsSync(arrivedFile) && fs.readFileSync(arrivedFile, 'utf8') === 'notiz', arrived);
// A like across machines: out through the relay, in by the entry id
const theirId = arrived!.id!;
managers.main.otherAccount = () => false;
managers.main.toAccount = (to, data) => { routed.push({ to, data }); };
handle('main', { type: 'like', chatId: 'p:kunde', entryId: theirId, on: true });
const likeOut = routed.at(-1);
check('a like for a person on another machine goes through the relay', likeOut?.to === 'kunde' && likeOut.data.kind === 'person_like' && likeOut.data.entryId === theirId && likeOut.data.on, likeOut);
inAccount('kunde', () => managers.kunde.personInbound('main', { kind: 'person_like', entryId: theirId, on: true, at: '2999-01-01T00:00:00.000Z' }));
const far = history('kunde', 'p:main').find((e) => e.id === theirId)?.like;
check('arriving there it is stored, a time from the future cut to now', far?.on === true && far.at < '2999', far);
inAccount('kunde', () => managers.kunde.personInbound('main', { kind: 'person_like', entryId: reply.id!, on: true, at: new Date().toISOString() }));
check('… but not on a message the other person wrote themselves', !history('kunde', 'p:main').find((e) => e.id === reply.id)?.like);
// Deleting across machines: only what the sender wrote themselves, and only the own messages
const lastText = (account: string, chat: string, id: string) => history(account, chat).find((e) => e.id === id)?.text;
inAccount('main', () => managers.main.personInbound('kunde', { kind: 'person_delete', entryId: reply.id! }));
check('the other person cannot delete what this account wrote', lastText('main', 'p:kunde', reply.id!) !== '');
handle('main', { type: 'message_delete', chatId: 'p:kunde', entryId: theirId });
check('nor can the user delete what the other person wrote', lastText('main', 'p:kunde', theirId) === 'Von meinem Rechner');
// Read receipt: Marco opens the chat, the customer's ticks turn read, only on what the customer wrote
const readAt = new Date(Date.now() + 1000).toISOString();
handle('main', { type: 'seen', state: { 'p:kunde': { updatedAt: readAt, until: readAt } } });
const readOut = routed.at(-1);
check('opening a person chat sends a read receipt through the relay', readOut?.to === 'kunde' && readOut.data.kind === 'person_read' && readOut.data.until === readAt, readOut);
const routedBefore = routed.length;
handle('main', { type: 'seen', state: { 'p:kunde': { updatedAt: new Date(Date.now() + 2000).toISOString(), unread: true } } });
check('marking it unread sends none', routed.length === routedBefore);
inAccount('kunde', () => managers.kunde.personInbound('main', { kind: 'person_read', until: readAt }));
const kundeHalf = history('kunde', 'p:main');
check('arriving there: the customer\'s own messages read, the other person\'s untouched', kundeHalf.filter((e) => e.from === 'me').every((e) => !!e.readAt)
    && kundeHalf.some((e) => e.from === 'me') && !kundeHalf.find((e) => e.id === reply.id)?.readAt, kundeHalf.map((e) => [e.from, e.readAt]));
const count = history('main', 'p:anna').length;
inAccount('main', () => managers.main.personInbound('anna', { kind: 'person_message', entry: { id: 'x1', role: 'user', text: 'Hi', ts: new Date().toISOString(), from: 'me' }, message: 'message' }));
check('from an account this one does not reach: dropped', history('main', 'p:anna').length === count);

// ---------------------------------------------------------------- a contact on another relay
const { setAddressDomain } = await import('./people.ts');
const { putContact, findContact: contactOf } = await import('./remote-contacts.ts');
const { newIdentity, publicIdentity: pub } = await import('./identity.ts');
frames.main.length = 0;
setPeople([{ id: 'main', name: 'Marco', admin: true, reach: 'all', handle: 'marco' }]);
setAddressDomain({ domain: 'a.example' });
const remoteSent: { to: string; data: { kind: string } }[] = [];
const m = managers.main;
m.toRemote = (to, data) => { remoteSent.push({ to, data }); };
inAccount('main', () => putContact({ address: 'felix@b.example', name: 'Felix', identity: pub(newIdentity()), state: 'accepted' }));
inAccount('main', () => m.handle({ type: 'send', chatId: 'p:felix@b.example', text: 'Hallo Felix' } as never, 'c1'));
const half = inAccount('main', () => readHistory('p:felix@b.example'));
check('remote chat: this account\'s half is written, marked as on its way', half.at(-1)?.text === 'Hallo Felix' && half.at(-1)?.from === 'me' && half.at(-1)?.delivery === 'pending', half.at(-1));
check('remote chat: the message goes into the remote outbox', remoteSent.length === 1 && remoteSent[0].to === 'felix@b.example' && remoteSent[0].data.kind === 'person_message');
inAccount('main', () => m.remoteDelivered('felix@b.example', remoteSent[0].data as never, true));
check('remote chat: arrived, the mark is gone and the browsers hear it', inAccount('main', () => readHistory('p:felix@b.example')).at(-1)?.delivery === undefined
    && frames.main.some((f) => f.type === 'delivery' && f.state === 'sent'));
inAccount('main', () => m.handle({ type: 'person_block', account: 'felix@b.example', on: true } as never, 'c1'));
check('remote chat: blocking goes to the contact', inAccount('main', () => contactOf('felix@b.example')?.state) === 'blocked');
let refusedText = '';
try {
    inAccount('main', () => m.handle({ type: 'send', chatId: 'p:felix@b.example', text: 'still there?' } as never, 'c1'));
} catch (e) {
    refusedText = (e as Error).message;
}
check('remote chat: writing to a blocked contact is refused', remoteSent.length === 1, refusedText);
inAccount('main', () => m.handle({ type: 'contacts' } as never, 'c1'));
check('remote chat: the browsers get contacts and the own address', frames.main.some((f) => f.type === 'contacts' && (f as { me: { address: string } }).me.address === 'marco@a.example'));
// what comes from there: a file only with its content, a like only on one's own words
const fromThere = (more: Partial<HistoryEntry>, files?: Record<string, string>) => inAccount('main', () => m.fromPerson('felix@b.example', { id: 'remote-entry-1', role: 'user', from: 'me', text: 'Hi', ts: new Date().toISOString(), ...more }, 'request', files));
fromThere({ attachments: [{ name: 'a.txt', type: 'text/plain', size: 3, path: 'made-here.txt' }], replyTo: { id: 'q', from: 'person:marco@a.example', text: 'Hallo Felix' } }, { 'made-here.txt': 'QUJD' });
const theirHalf = inAccount('main', () => readHistory('p:felix@b.example')).at(-1)!;
check('remote chat: their message with its file in this account\'s uploads', theirHalf.from === 'person:felix@b.example' && fs.readFileSync(theirHalf.attachments![0].path, 'utf8') === 'ABC' && theirHalf.attachments![0].path.startsWith(dir.replace(/\\/g, '/')), theirHalf);
check('remote chat: a quote of this account shows as one\'s own', theirHalf.replyTo?.from === 'me', theirHalf.replyTo);
handle('main', { type: 'person_block', account: 'felix@b.example', on: false });
handle('main', { type: 'like', chatId: 'p:felix@b.example', entryId: theirHalf.id!, on: true });
check('remote chat: a like goes over', remoteSent.at(-1)?.data.kind === 'person_like', remoteSent.at(-1));
const seenAt = new Date(Date.now() + 1000).toISOString();
handle('main', { type: 'seen', state: { 'p:felix@b.example': { updatedAt: seenAt, until: seenAt } } });
check('remote chat: opening it sends a read receipt', remoteSent.at(-1)?.data.kind === 'person_read', remoteSent.at(-1));
const others = inAccount('main', () => snapshot(true));
check('remote chat: it goes to the account\'s other machines', !!others.history?.['p:felix@b.example'] && others.remoteContacts?.length === 1);
const mine2 = inAccount('kunde', () => merge({ ...others, bots: [], groups: [], routines: [], push: [] }));
check('… and is taken in there', mine2.remoteContacts && mine2.history.includes('p:felix@b.example') && history('kunde', 'p:felix@b.example').length === history('main', 'p:felix@b.example').length, mine2.history);
const ownLast = history('main', 'p:felix@b.example').findLast((e) => e.from === 'me')!;
handle('main', { type: 'message_delete', chatId: 'p:felix@b.example', entryId: ownLast.id! });
check('remote chat: deleting a message goes over', remoteSent.at(-1)?.data.kind === 'person_delete' && !history('main', 'p:felix@b.example').find((e) => e.id === ownLast.id)?.text, remoteSent.at(-1));
handle('main', { type: 'person_chat_delete', account: 'felix@b.example' });
check('remote chat: deleted on this side', history('main', 'p:felix@b.example').length === 0);

fs.rmSync(dir, { recursive: true, force: true });
console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
