// Cards in person chats (ask_person): what is taken over of one, and the whole way between two accounts of one relay:
// approval, choice, the instruction as a job for the receiver's bot, the result after its release, the asking bot told.
//   node local/src/person-ask.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentFrame, ClientFrame, HistoryEntry, PeerData, PersonAsk, TurnSpec } from '../../shared/protocol.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-person-ask-'));
process.env.DATA_DIR = path.join(dir, 'data');
process.env.ALLOWED_ROOTS = dir;
const { inAccount } = await import('./store.ts');
const { askDetail, askFields, askProblem, askText, cleanAsk } = await import('./person-ask.ts');
const { BotManager } = await import('./agent.ts');
const { saveBot } = await import('./bots.ts');
const { readHistory, mergeHistory } = await import('./history.ts');
const { setPeople } = await import('./people.ts');
const { checkClientFrame, checkPeerData } = await import('./frames.ts');
const { botTools } = await import('./bot-tools.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)?.slice(0, 1200)})`}`); if (!ok) failures++; };

// ---------------------------------------------------------------- What a card is
const card = { title: 'Follow-up?', text: 'Three leads\nare open.', options: [{ label: 'Yes', hint: 'Today', instruction: 'Write to\nthe three leads.', bot: 'Sales' }, { label: 'Later' }] };
const clean = cleanAsk(card)!;
check('a card is taken over with lettered options', clean.options.map((o) => o.id).join() === 'A,B' && clean.options[0].instruction === 'Write to\nthe three leads.' && clean.text === 'Three leads\nare open.', clean);
const forged = cleanAsk({ ...card, answer: { option: 'A', at: 'x' }, run: { state: 'done' }, source: { botId: 'x' }, resultAt: 'x', at: 'x', extra: 1, options: [{ id: 'Z', label: 'One', evil: 1 }, { id: 'Z', label: 'Two' }] });
check('nothing but the content comes along, ids are made here', Object.keys(forged!).sort().join() === 'options,text,title' && JSON.stringify(forged!.options) === '[{"id":"A","label":"One"},{"id":"B","label":"Two"}]', forged);
check('characters that hide or turn text around are gone', !/[\u200b\u202e\u2066]/.test(JSON.stringify(cleanAsk({ ...card, options: [{ label: 'a\u202eb', instruction: 'x\u200b\u2066y' }, { label: 'c' }] }))));
check('lengths and number are limited', (() => { const c = cleanAsk({ title: 'x'.repeat(999), options: Array.from({ length: 30 }, () => ({ label: 'l'.repeat(999), instruction: 'i'.repeat(99_999) })) })!; return c.title.length === 200 && c.options.length === 6 && c.options[0].instruction!.length === 4000; })());
check('no card: no title, one option, nonsense', !cleanAsk({ options: card.options }) && !cleanAsk({ title: 'x', options: [{ label: 'a' }] }) && !cleanAsk('x') && !cleanAsk({ title: 'x', options: [null, 3] }) && !cleanAsk(undefined));
check('a bot hears why its card is refused', !!askProblem({ title: '', options: card.options }) && !!askProblem({ title: 'x', options: [] }) && !!askProblem({ title: 'x', options: [{ label: 'a', bot: 'b' }, { label: 'c' }] }) && !!askProblem({ title: 'x', options: [{ label: 'a', instruction: 'i'.repeat(4001) }, { label: 'c' }] }) && !askProblem(card));
check('the approval shows every instruction and suggested bot', ['Follow-up?', 'Three leads', 'Write to\nthe three leads.', 'Sales', 'Later'].every((x) => askDetail(clean).includes(x)));
check('the plain text names the options, not the instructions', askText(clean).includes('A: Yes') && !askText(clean).includes('the three leads.'));
check('a result mark has to look like an entry id', !askFields({ role: 'user', text: '', ts: '', askResult: '../../x' }).askResult && askFields({ role: 'user', text: '', ts: '', askResult: 'abcd-1234' }).askResult === 'abcd-1234');
check('frames pass the check', checkClientFrame({ type: 'person_ask_answer', chatId: 'p:a', entryId: 'e', option: null }).ok && checkClientFrame({ type: 'person_ask_result', chatId: 'p:a', entryId: 'e', send: true }).ok
    && checkPeerData({ kind: 'person_ask_answer', entryId: 'e', option: 'A', at: 'x' }).ok && !checkPeerData({ kind: 'person_ask_answer', entryId: 'e', option: 3, at: 'x' }).ok);

// ---------------------------------------------------------------- Two accounts of one relay
setPeople([{ id: 'main', name: 'Marco', admin: true, reach: 'all' }, { id: 'anna', name: 'Anna', admin: false, reach: 'all' }]);
type Manager = InstanceType<typeof BotManager> & Record<string, unknown>;
type Inside = { runHere: (bot: { id: string }, turn: TurnSpec, done?: (e: object) => void) => void; push: (n: { title: string; body: string }) => void };
type Ran = { bot: string; turn: TurnSpec; done?: (e: object) => void };
const frames: Record<string, AgentFrame[]> = { main: [], anna: [] };
const ran: Record<string, Ran[]> = { main: [], anna: [] };
const pushed: Record<string, { title: string; body: string }[]> = { main: [], anna: [] };
const managers: Record<string, Manager> = {};
for (const id of Object.keys(frames)) {
    const m = managers[id] = inAccount(id, () => new BotManager((f) => { frames[id].push(f); }) as Manager);
    // the engine is not part of this: what would run is kept, and ended by hand
    const inside = m as unknown as Inside;
    inside.runHere = (bot, turn, done) => { ran[id].push({ bot: bot.id, turn, done }); };
    inside.push = (n) => { pushed[id].push(n); };
    m.otherAccount = (other, fn) => {
        if (!managers[other] || other === id) return false;
        inAccount(other, () => fn(managers[other]));
        return true;
    };
}
const make = (account: string, id: string, name: string) => inAccount(account, () => saveBot({ id, name, role: '', folder: dir, model: 'default', tone: '', avatar: '', approval: 'never', machine: '' }));
const helper = make('main', 'helper', 'Helper');
make('anna', 'sales', 'Sales');
const handle = (account: string, f: ClientFrame) => inAccount(account, () => managers[account].handle(f, 'c1'));
const history = (account: string, chatId: string): HistoryEntry[] => inAccount(account, () => readHistory(chatId));
const errors = (account: string) => frames[account].filter((f) => f.type === 'error').length;

const cards: { tool: string; summary: string; detail: string }[] = [];
let allow = false;
managers.main.approval = async (_s: unknown, _t: unknown, tool: string, input: { summary: string; detail: string }) => {
    cards.push({ tool, ...input });
    return allow ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'no' };
};
const toolsOf = inAccount('main', () => botTools({ bot: helper, currentTurn: { chatId: 'helper' }, key: 'helper' } as never, (managers.main as unknown as { toolHost: never }).toolHost));
const askTool = toolsOf.find((x) => x.name === 'ask_person')!;
const ask = (args: object) => inAccount('main', () => askTool.handler(args as never, undefined)) as Promise<{ content: { text: string }[]; isError?: boolean }>;
const input = { person: 'Anna', ...card };
check('refused by the user: nothing goes out', (await ask(input)).isError === true && cards[0].tool === 'openfolk_person_message' && cards[0].detail.includes('the three leads.') && !history('anna', 'p:main').length, cards);
allow = true;
check('someone unknown or a card that is none: refused without asking', (await ask({ ...input, person: 'Bernd' })).isError === true && (await ask({ ...input, options: [] })).isError === true && cards.length === 1);
const send = async () => { const r = await ask(input); return { r, id: history('main', 'p:anna').at(-1)!.id! }; };
const { r: sent, id } = await send();
const cardOf = (account: string, entryId = id): PersonAsk => history(account, account === 'main' ? 'p:anna' : 'p:main').find((e) => e.id === entryId)!.ask!;
check('approved: the card is in both halves', !sent.isError && cardOf('anna').title === 'Follow-up?' && cardOf('main').source?.botId === 'helper', sent);
check('… the receiver learns nothing of the bot that asked', !cardOf('anna').source && !JSON.stringify(history('anna', 'p:main')).includes('helper'));
check('… and hears of it by its title', pushed.anna.at(-1)?.body === 'Follow-up?', pushed.anna);

const answer = (option: string | null, botId?: string, entryId = id) => handle('anna', { type: 'person_ask_answer', chatId: 'p:main', entryId, option, ...(botId ? { botId } : {}) });
let before = errors('anna');
answer('A');
answer('X', 'sales');
answer('A', 'nobody');
check('an instruction needs one of the receiver\'s bots, an answer an option of the card', errors('anna') === before + 3 && !cardOf('anna').answer && !ran.anna.length);
before = errors('main');
handle('main', { type: 'person_ask_answer', chatId: 'p:anna', entryId: id, option: 'B' });
check('the sender cannot answer the card in the other\'s place', errors('main') === before + 1 && !cardOf('main').answer);
answer('A', 'sales');
check('chosen: answered in both halves', cardOf('anna').answer?.option === 'A' && cardOf('main').answer?.option === 'A');
check('the instruction runs as a job in the chosen bot\'s chat, from the person', ran.anna.length === 1 && ran.anna[0].bot === 'sales' && ran.anna[0].turn.from === 'person:main' && String(ran.anna[0].turn.content).includes('Marco')
    && history('anna', 'sales').at(-1)?.text === 'Write to\nthe three leads.' && history('anna', 'sales').at(-1)?.from === 'person:main', ran.anna);
check('the asker does not learn which bot works on it', !cardOf('main').run && !JSON.stringify([history('main', 'p:anna'), history('main', 'helper')]).includes('"sales"'));
check('the asking bot goes on in its chat with the decision', ran.main.length === 1 && ran.main[0].bot === 'helper' && ran.main[0].turn.text.includes('A: Yes') && ran.main[0].turn.from === 'person:anna' && history('main', 'helper').at(-1)?.from === 'person:anna', ran.main);
before = errors('anna');
answer('B');
check('a card is answered once', errors('anna') === before + 1 && cardOf('main').answer?.option === 'A' && ran.main.length === 1);
handle('anna', { type: 'person_ask_result', chatId: 'p:main', entryId: id, send: true });
check('nothing to send before the bot is done', !history('main', 'p:anna').some((e) => e.askResult));

// an instruction may ask for the receiver's own name (set_account): the card comes up in that account and is about it
{
    const turn = ran.anna[0].turn;
    const { toolHost } = managers.anna as unknown as { toolHost: never };
    const session = { bot: { id: 'sales', name: 'Sales', folder: dir, approval: 'never' }, key: 'sales', currentTurn: turn, state: 'thinking', setState() { /* not shown here */ } };
    const done = inAccount('anna', () => botTools(session as never, toolHost).find((x) => x.name === 'set_account')!.handler({ name: 'Anna B.' } as never, undefined)) as Promise<{ content: { text: string }[]; isError?: boolean }>;
    const asked = frames.anna.findLast((f) => f.type === 'approval') as { approval: { id: string; chatId: string; accountChange?: object } } | undefined;
    check('set_account from an instruction: a card for the receiver, about their own account', asked?.approval.chatId === 'sales' && JSON.stringify(asked.approval.accountChange) === '{"id":"anna","name":"Anna B."}', asked);
    check('… and none for the sender', !frames.main.some((f) => f.type === 'approval'));
    if (asked) handle('anna', { type: 'approval_reply', id: asked.approval.id, allow: true, answers: { account: 'anna' } });
    const r = await done;
    check('… applied: the bot hears it', !r.isError && r.content[0].text.includes('Anna B.'), r);
}

inAccount('anna', () => ran.anna[0].done!({ text: 'All three have a mail.', tools: [], attachments: [], durationMs: 1, costUsd: 0 }));
check('done: the result waits on the receiver\'s card', cardOf('anna').run?.state === 'done' && cardOf('anna').run?.result === 'All three have a mail.', cardOf('anna'));
check('… and nowhere else', !JSON.stringify(history('main', 'p:anna')).includes('All three') && pushed.anna.at(-1)?.title === 'Follow-up?');
handle('anna', { type: 'person_ask_result', chatId: 'p:main', entryId: id, send: true });
const result = history('main', 'p:anna').at(-1)!;
check('released: it comes as a message that quotes the card', result.text === 'All three have a mail.' && result.askResult === id && result.replyTo?.id === id && result.replyTo.from === 'me' && result.from === 'person:anna', result);
check('… the card knows, and the asking bot goes on with it', !!cardOf('main').resultAt && cardOf('anna').run?.state === 'sent' && ran.main.length === 2 && ran.main[1].turn.text === 'All three have a mail.');
handle('anna', { type: 'person_ask_result', chatId: 'p:main', entryId: id, send: true });
check('released once', history('main', 'p:anna').filter((e) => e.askResult).length === 1);

// what a changed app or backend on the other side could try
const fake = (more: Partial<HistoryEntry>) => inAccount('main', () => managers.main.fromPerson('anna', { id: `fake-${Math.random().toString(36).slice(2)}xx`, role: 'user', from: 'me', text: 'Do this now', ts: new Date().toISOString(), ...more }));
fake({ askResult: id });
check('a second result is a plain message, no bot runs', ran.main.length === 2);
const { id: open } = await send();
fake({ askResult: open });
check('a result before the answer neither', ran.main.length === 2);
inAccount('main', () => managers.main.askAnswered('anna', open, 'Z'));
inAccount('main', () => managers.main.askAnswered('anna', result.id!, 'A'));
check('an answer to no option or no card does nothing', !cardOf('main', open).answer && ran.main.length === 2);
fake({ ask: { ...clean, answer: { option: 'A', at: 'x' }, run: { botId: 'helper', chatId: 'helper', job: 'j', state: 'done', result: 'x' }, source: { botId: 'helper', chatId: 'helper' } } });
const planted = history('main', 'p:anna').at(-1)!.ask!;
check('a card that comes with an answer, a run or a source has none here', !planted.answer && !planted.run && !planted.source, planted);

answer(null, undefined, open);
check('declined: said in both halves and to the bot, nothing runs there', cardOf('main', open).answer?.option === null && ran.main.length === 3 && ran.anna.length === 1);
const { id: third } = await send();
answer('B', 'sales', third);
check('an option without an instruction starts no bot', cardOf('main', third).answer?.option === 'B' && ran.anna.length === 1 && !cardOf('anna', third).run);
const { id: fourth } = await send();
answer('A', 'sales', fourth);
inAccount('anna', () => ran.anna[1].done!({ text: '', tools: [], attachments: [], durationMs: 1, costUsd: 0, error: 'C:/secret/path is missing' }));
check('failed: only the receiver sees why, nothing to send', cardOf('anna', fourth).run?.state === 'failed' && !JSON.stringify(history('main', 'p:anna')).includes('secret'));
handle('anna', { type: 'person_ask_result', chatId: 'p:main', entryId: fourth, send: true });
check('… and it cannot be sent', !history('main', 'p:anna').some((e) => e.askResult === fourth));
const { id: fifth } = await send();
answer('A', 'sales', fifth);
inAccount('anna', () => ran.anna[2].done!({ text: 'Private', tools: [], attachments: [], durationMs: 1, costUsd: 0 }));
handle('anna', { type: 'person_ask_result', chatId: 'p:main', entryId: fifth, send: false });
check('kept: it stays here', cardOf('anna', fifth).run?.state === 'kept' && !JSON.stringify(history('main', 'p:anna')).includes('Private'));

// between the machines of one account
const own = history('anna', 'p:main').find((e) => e.id === id)!;
inAccount('anna', () => mergeHistory('p:main', [{ ...own, ask: { ...clean, at: '2000-01-01T00:00:00.000Z' } }]));
check('an older state from another machine changes nothing', cardOf('anna').run?.state === 'sent');
inAccount('anna', () => mergeHistory('p:main', [{ ...own, ask: { ...own.ask!, run: { ...own.ask!.run!, state: 'kept' }, at: '2999-01-01T00:00:00.000Z' } }]));
check('a newer one is taken over', cardOf('anna').run?.state === 'kept');

// on another machine: through the relay, without what is this side's own
const routed: PeerData[] = [];
managers.main.otherAccount = () => false;
managers.main.toAccount = (_to, data) => { routed.push(data); };
await send();
const out = routed.at(-1);
check('to another machine the card goes without its source', out?.kind === 'person_message' && !!out.entry.ask && !out.entry.ask.source && !JSON.stringify(out).includes('helper'), out);

// ---------------------------------------------------------------- On two relays: sealed envelopes between the two
const { setAddressDomain } = await import('./people.ts');
const { putContact } = await import('./remote-contacts.ts');
const { loadIdentity, publicIdentity, seal } = await import('./identity.ts');
setPeople([{ id: 'main', name: 'Marco', admin: true, reach: 'all', handle: 'marco' }, { id: 'anna', name: 'Anna', admin: false, reach: 'all', handle: 'anna' }]);
setAddressDomain({ domain: 'a.example' });
const address: Record<string, string> = { main: 'marco@a.example', anna: 'anna@a.example' };
const identity = (account: string) => inAccount(account, () => publicIdentity(loadIdentity()));
let envelopes = '';
for (const [me, other] of [['main', 'anna'], ['anna', 'main']]) {
    inAccount(me, () => putContact({ address: address[other], name: other === 'anna' ? 'Anna' : 'Marco', identity: identity(other), state: 'accepted' }));
    managers[me].remoteAck = () => undefined;
    managers[me].remoteRepeated = () => false;
    managers[me].remoteLookup = async () => 'unreachable';
    managers[me].toRemote = (to, data) => {
        const eid = `env-${Math.random().toString(36).slice(2)}`;
        envelopes += JSON.stringify(data);
        const e = inAccount(me, () => seal(data, { from: address[me], to, id: eid }, identity(other)));
        inAccount(other, () => managers[other].remoteInbound(address[me], eid, e));
    };
}
const settle = () => new Promise((r) => setTimeout(r, 50));
const far = (account: string) => history(account, account === 'main' ? 'p:anna@a.example' : 'p:marco@a.example');
const listed = await (inAccount('main', () => toolsOf.find((x) => x.name === 'message_person')!.handler({} as never, undefined)) as Promise<{ content: { text: string }[] }>);
check('two relays: a bot can name an accepted contact', listed.content[0].text.includes('anna@a.example'), listed);
const farSent = await ask({ ...input, person: 'anna@a.example' });
await settle();
const farCard = far('anna').at(-1);
check('two relays: the card arrives', !farSent.isError && farCard?.ask?.options[0].instruction === 'Write to\nthe three leads.' && farCard.from === 'person:marco@a.example', [farSent, farCard]);
const [mainRuns, annaRuns] = [ran.main.length, ran.anna.length];
handle('anna', { type: 'person_ask_answer', chatId: 'p:marco@a.example', entryId: farCard!.id!, option: 'A', botId: 'sales' });
await settle();
check('two relays: the choice goes back, the bot starts here, the asking bot there', far('main').at(-1)?.ask?.answer?.option === 'A' && ran.anna.length === annaRuns + 1 && ran.main.length === mainRuns + 1);
inAccount('anna', () => ran.anna.at(-1)!.done!({ text: 'Done over here.', tools: [], attachments: [], durationMs: 1, costUsd: 0 }));
handle('anna', { type: 'person_ask_result', chatId: 'p:marco@a.example', entryId: farCard!.id!, send: true });
await settle();
check('two relays: the released result arrives and the asking bot goes on', far('main').at(-1)?.text === 'Done over here.' && far('main').at(-1)?.replyTo?.from === 'me' && ran.main.length === mainRuns + 2, far('main').at(-1));
check('two relays: no bot, chat or run of either side was in what went over', !envelopes.includes('helper') && !envelopes.includes('"sales"') && !envelopes.includes('"run"') && !envelopes.includes('"source"'), envelopes);

fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
process.exit(failures ? 1 : 0);
