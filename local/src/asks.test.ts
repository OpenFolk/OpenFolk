// Tests for open questions the user puts off, asks back about or passes on:  node local/src/asks.test.ts
// The waiting bot hears of each and the question stays open; a put-off one comes back at its time with a push; advice of
// the lead or a person lands on the card and never answers it; "always like this" becomes a fact of the bot; ask_user
// with wait=true is the same card as AskUserQuestion.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-asks-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-asks-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-asks-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = root;
const bots = await import('./bots.ts');
const { saveSettings } = await import('./settings.ts');
const { readHistory } = await import('./history.ts');
const { loadTodos, movedNote } = await import('./todos.ts');
const { readFacts } = await import('./knowledge.ts');
const { advisedOption } = await import('./asks.ts');
const { cleanAsk } = await import('./person-ask.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { checkClientFrame } = await import('./frames.ts');
const { readJson } = await import('./store.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const base = { role: '', model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const folder = (n: string) => { const f = path.join(root, n); fs.mkdirSync(f); return f; };
const hugo = bots.saveBot({ ...base, folder: folder('hub'), id: 'hub', name: 'Hugo' });
const chief = bots.saveBot({ ...base, folder: folder('chief'), id: 'chief', name: 'Charlotte' });

type Card = { id: string; late?: boolean; deferred?: { at: string }; advice?: { from: string; pending?: boolean; option?: string; text?: string; job?: string }[]; questions: { question: string; info?: string; context?: string; recommended?: string }[] };
type Frame = { type: string; approval?: Card; approvals?: Card[]; list?: { id?: string; entryId?: string; deferred?: unknown; advice?: unknown[] }[]; message?: string; [k: string]: unknown };
type Result = { behavior: string; message?: string; interrupt?: boolean };
interface Inner {
    handle: (f: unknown, cid: string) => void;
    updateAgents: (o: string[]) => void;
    approval: (s: unknown, turn: unknown, tool: string, input: Record<string, unknown>, signal: AbortSignal) => Promise<Result>;
    startTurn: (b: { id: string }, spec: { chatId: string; content: unknown }) => void;
    dispatchJob: (j: { id: string; to: { botId: string } }) => void;
    deliverFeedback: (id: string, bot: string, r: unknown) => void;
    pushRequest: (n: { title: string; body: string; answers?: unknown }) => void;
    postToPerson: (to: string, e: { ask: unknown }) => void;
    fromPerson: (from: string, e: unknown) => void;
    sendBots: () => void;
    toolHost: unknown;
}
const frames: Frame[] = [];
const m = new BotManager((f) => { frames.push(f as unknown as Frame); }) as unknown as Inner;
m.updateAgents(['workstation']);
const turns: { bot: string; chatId: string; content: string }[] = [];
const jobs: { id: string; to: { botId: string }; content: string; from: { chatId: string } }[] = [];
const pushes: { title: string; body: string; answers?: { labels: string[] } }[] = [];
m.startTurn = (b, spec) => { turns.push({ bot: b.id, chatId: spec.chatId, content: String(spec.content) }); };
m.dispatchJob = (j) => { jobs.push(j as never); };
m.pushRequest = (n) => { pushes.push(n as never); };
const send = (f: Record<string, unknown>) => { const r = checkClientFrame(f); if (!r.ok) throw new Error(`frame refused: ${JSON.stringify(r)}`); m.handle(f, 'c1'); };
const session = { bot: hugo, key: 'hub', state: 'thinking', setState() {}, interrupt: async () => undefined, currentTurn: { chatId: 'hub', from: 'me' } };
const settled = <T>(p: Promise<T>) => Promise.race([p, new Promise<null>((r) => { setTimeout(() => r(null), 200); })]);
const input = { questions: [{ question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Blue', description: 'like the logo', preview: '**blue**' }, { label: 'Red', description: '' }] }] };
const ask = () => {
    frames.length = 0;
    const p = m.approval(session, session.currentTurn, 'AskUserQuestion', input, new AbortController().signal);
    return { p, id: frames.find((f) => f.type === 'approval')!.approval!.id };
};
const listed = (id: string) => { frames.length = 0; m.sendBots(); return frames.find((f) => f.type === 'bots')!.approvals!.find((a) => a.id === id); };

// ---- put off
const one = ask();
check('the push carries the choices of a single question', JSON.stringify(pushes.at(-1)?.answers?.labels) === '["Blue","Red"]', pushes.at(-1));
check('what a choice would look like reaches the card', JSON.stringify(frames.find((f) => f.type === 'approval')!.approval).includes('**blue**'));
frames.length = 0;
send({ type: 'ask_defer', id: one.id, on: true });
const off = await settled(one.p);
check('put off: the bot goes on with the rest and does not decide', off?.behavior === 'deny' && !off.interrupt && /do not decide/.test(off.message ?? '') && /new message/.test(off.message ?? ''), off);
check('… the card stays, marked as put off', frames.some((f) => f.type === 'approval' && f.approval?.id === one.id && !!f.approval.deferred) && !frames.some((f) => f.type === 'approval_done') && !!listed(one.id)?.deferred);
send({ type: 'ask_defer', id: one.id, on: false });
check('… and is brought back by hand', !listed(one.id)?.deferred);
send({ type: 'approval_reply', id: one.id, allow: true, answers: { 'Which colour?': 'Red' }, keep: ['Which colour?'] });
check('answered later: the bot goes on with a new turn', turns.length === 1 && turns[0].content.includes('Which colour?\n→ Red'), turns);
const facts = readFacts({ scope: 'bot', key: 'hub' });
check('"always like this" is a fact of the bot with question and answer', facts.length === 1 && facts[0].text.includes('Which colour?') && facts[0].text.includes('Red'), facts);
check('nothing is left of an answered question', !Object.keys(readJson('asks.json', {})).length, readJson('asks.json', {}));

// ---- ask back
const two = ask();
send({ type: 'ask_more', id: two.id, text: 'What does red cost?' });
const back = await settled(two.p);
check('asked back: the waiting bot explains in the same turn, no second one starts', back?.behavior === 'deny' && back.message!.includes('What does red cost?') && turns.length === 1, back);
check('… it stands in the chat as the user\'s words, the question stays open', readHistory('hub').some((e) => e.role === 'user' && e.text.includes('What does red cost?')) && !!listed(two.id));
send({ type: 'ask_more', id: two.id, text: 'And blue?' });
check('asked back when nobody waits: a turn of its own', turns.length === 2 && turns[1].content.includes('And blue?') && turns[1].content.includes(two.id), turns.at(-1));

// ---- advice of the lead
frames.length = 0;
send({ type: 'ask_pass', id: two.id, question: 'Which colour?', to: 'lead' });
check('no lead: said, nothing asked', jobs.length === 0 && frames.some((f) => f.type === 'error'), frames.map((f) => f.type));
saveSettings({ lead: chief.id });
send({ type: 'ask_pass', id: two.id, question: 'Which colour?', to: 'lead' });
check('the lead gets the question with its options and that it only advises', jobs.length === 1 && jobs[0].to.botId === 'chief' && jobs[0].content.includes('- A: Blue (like the logo)') && jobs[0].content.includes('the user decides'), jobs);
check('the card says that advice is on its way', listed(two.id)?.advice?.[0].pending === true && listed(two.id)?.advice?.[0].from === 'chief', listed(two.id));
m.deliverFeedback(jobs[0].id, 'chief', { text: 'Option: A\n\nIt matches the logo.', tools: [], attachments: [], durationMs: 0, costUsd: 0 });
const advice = listed(two.id)?.advice;
check('the advice is on the card, the question still open', advice?.length === 1 && advice[0].option === 'A' && advice[0].text === 'It matches the logo.' && !advice[0].pending && turns.length === 2, advice);
check('the advice wakes no bot and writes nothing into its chat', !readHistory('hub').some((e) => e.text.includes('matches the logo')));
check('an advised letter that is no option is none', advisedOption('Option: F\nx', [{ id: 'A' }]).option === undefined && advisedOption('**Option: B**\nx', [{ id: 'B' }]).option === 'B' && advisedOption('Optional, A', [{ id: 'A' }]).option === undefined);

// ---- ask_user: waiting, and as a point
const askUser = botTools(session as never, m.toolHost as never).find((x) => x.name === 'ask_user')!;
const call = async (args: Record<string, unknown>) => { const r = await askUser.handler(args as never, undefined); return { text: (r.content[0] as { text: string }).text, error: r.isError === true }; };
frames.length = 0;
const waiting = call({ title: 'Print', steps: 'Goes to print today.', wait: true, info: 'The shop closes at six.', items: [{ title: 'Paper', context: 'For the flyer', info: 'Matt hides fingerprints.', options: [{ label: 'Matt' }, { label: 'Gloss' }], recommended: 'A' }] });
await new Promise((r) => { setTimeout(r, 20); });
const card = frames.find((f) => f.type === 'approval')!.approval!;
check('wait=true: the same card, with what it is about, the background and the advice', card.questions[0].context === 'Goes to print today.\n\nFor the flyer' && card.questions[0].info === 'Matt hides fingerprints.\n\nThe shop closes at six.' && card.questions[0].recommended === 'Matt', card);
send({ type: 'approval_reply', id: card.id, allow: true, answers: { Paper: 'Gloss' } });
check('… and the answer is the result of the call', (await waiting).text === '1. Paper: Gloss', await waiting);
// the engine gives up waiting, or the turn ends: the question stays, the answer comes as a new message
for (const how of ['signal', 'turn']) {
    frames.length = 0;
    const engine = new AbortController();
    const turn = session.currentTurn;
    const lost = askUser.handler({ title: 'Print', steps: '', wait: true, items: [{ title: `Paper ${how}`, options: [{ label: 'Matt' }, { label: 'Gloss' }] }] } as never, { signal: engine.signal });
    await new Promise((r) => { setTimeout(r, 20); });
    const { id } = frames.find((f) => f.type === 'approval')!.approval!;
    if (how === 'signal') engine.abort();
    else session.currentTurn = { chatId: 'hub', from: 'me' };
    const ended = await Promise.race([lost, new Promise<null>((r) => { setTimeout(() => r(null), 3000); })]);
    check(`nobody waits any more (${how}): the question stays open`, ended?.isError === true && listed(id)?.late === true, ended);
    const before = turns.length;
    send({ type: 'approval_reply', id, allow: true, answers: { [`Paper ${how}`]: 'Matt' } });
    check('… and the answer is a new message', turns.length === before + 1 && turns.at(-1)!.content.includes('→ Matt'), turns.at(-1));
    session.currentTurn = turn;
}
check('wait=true without options is refused', (await call({ title: 'x', steps: '', wait: true, items: [{ title: 'y', text: 'z' }] })).error);
await call({ title: 'Enter the token', steps: 'Setup › Vault', info: 'The token is on the provider\'s page.' });
await call({ title: 'Post', steps: '', items: [{ id: 'p', title: 'Post of today', text: 'Good morning!', info: 'Goes to 300 people.' }] });
const [point, post] = loadTodos();
check('a point has its background too, outside the tasks.md', (point as { info?: string }).info === 'The token is on the provider\'s page.' && post.items?.[0].info === 'Goes to 300 people.' && !/300 people|provider/.test(fs.readFileSync(path.join(hugo.folder, 'tasks.md'), 'utf8')), point);
send({ type: 'ask_defer', id: point.id, on: true });
check('a point is put off the same way', !!loadTodos()[0].deferred);
send({ type: 'todo_resolve', id: point.id, state: 'done' });

// ---- taken to a new chat: nothing but the card there, the bot starts with the answer
const task = bots.taskWorkConversation('hub', '#7', 'Flyer').chatId;
const inTask = { ...session, key: task, currentTurn: { chatId: task, from: 'me' } };
frames.length = 0;
const asking = m.approval(inTask, inTask.currentTurn, 'AskUserQuestion', input, new AbortController().signal);
const moving = frames.find((f) => f.type === 'approval')!.approval!.id;
const turnsBefore = turns.length;
frames.length = 0;
send({ type: 'ask_move', id: moving });
const own = String(frames.find((f) => f.type === 'ask_moved')?.chatId);
const released = await settled(asking);
check('moved: the waiting bot is told where it goes on and stops waiting', released?.behavior === 'deny' && /new chat/.test(released.message ?? ''), released);
check('… the card is open in a new chat of the bot, no turn started', own.startsWith('hub~') && own !== task && (listed(moving) as unknown as { chatId: string; askedIn: string })?.chatId === own
    && (listed(moving) as unknown as { askedIn: string }).askedIn === task && turns.length === turnsBefore, listed(moving));
check('… which has nothing but the line where it comes from', readHistory(own).length === 1 && readHistory(own)[0].role === 'event', readHistory(own));
check('… the old one says where it went', readHistory(task).some((e) => e.askMoved && 'to' in e.askMoved && e.askMoved.to === own));
const works = bots.findBot('hub')!.conversations!.filter((c) => c.task === '#7').map((c) => `hub~${c.id}`);
check('… and the task goes along, so the old chat cannot tick it off', JSON.stringify(works) === JSON.stringify([own]), works);
frames.length = 0;
send({ type: 'ask_move', id: moving });
check('tapped twice: the same chat', frames.find((f) => f.type === 'ask_moved')?.chatId === own);
send({ type: 'approval_reply', id: moving, allow: true, answers: { 'Which colour?': 'Blue' } });
check('the answer starts the bot there', turns.length === turnsBefore + 1 && turns.at(-1)!.chatId === own && turns.at(-1)!.content.includes('→ Blue'), turns.at(-1));
const first = readHistory(own).find((e) => e.role === 'user')!;
const note = movedNote(readHistory(own), first.id!);
check('… with what was asked, its options and the chat to read up in', note.includes(task) && note.includes('Which colour?') && note.includes('- A: Blue (like the logo)'), note);
const { appendEntry } = await import('./history.ts');
const second = appendEntry(own, { role: 'user', from: 'me', text: 'And then?', ts: new Date(Date.now() + 1000).toISOString() });
check('… once only', movedNote(readHistory(own), second.id!) === '');

// a point with a wording to release
frames.length = 0;
send({ type: 'ask_move', id: post.id });
const there = String(frames.find((f) => f.type === 'ask_moved')?.chatId);
const moved = loadTodos().find((x) => x.id === post.id);
const file = fs.readFileSync(path.join(hugo.folder, 'tasks.md'), 'utf8');
check('a point moves the same way, with its items', there.startsWith('hub~') && moved?.chatId === there && moved.askedIn === 'hub' && moved.items?.length === 1 && file.split(post.id).length === 2, [moved, file]);
check('… its card has a place in the new chat', readHistory(there).some((e) => e.todo === post.id) && turns.length === turnsBefore + 1);

// ---- advice of a person, and their cards here
const sent: { to: string; ask: { title: string; options: { label: string }[]; source: { card: { id: string; question: string } } } }[] = [];
m.postToPerson = (to, e) => { sent.push({ to, ask: e.ask as never }); };
send({ type: 'ask_pass', id: post.id, question: 'p', to: 'p:anna' });
check('a wording goes to the person as a card: fine, or not', sent.length === 1 && sent[0].to === 'anna' && sent[0].ask.options.length === 2 && sent[0].ask.source.card.id === post.id, sent);
check('… and nothing is released by asking', loadTodos().find((x) => x.id === post.id)?.answers?.length === 0 && loadTodos().find((x) => x.id === post.id)?.advice?.[0].pending === true);
frames.length = 0;
m.fromPerson('anna', { id: 'card-of-anna', role: 'user', from: 'me', text: 'x', ts: new Date().toISOString(), ask: cleanAsk({ title: 'Friday?', info: 'Only half a day.', options: [{ label: 'Yes' }, { label: 'No' }] }) });
const cards = () => frames.findLast((f) => f.type === 'person_asks')?.list;
check('a person\'s card is among the open questions, with its background', cards()?.length === 1 && JSON.stringify(cards()).includes('Only half a day.'), cards());
send({ type: 'ask_defer', id: 'p:anna/card-of-anna', on: true });
check('… and can be put off, on this side only', !!cards()?.[0].deferred && !JSON.stringify(readHistory('p:anna')).includes('deferred'));

try { removeTree(root); removeTree(process.env.DATA_DIR!); removeTree(process.env.CLAUDE_CONFIG_DIR!); } catch { /* left for the system's temp cleanup */ }
if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
