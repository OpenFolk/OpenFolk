// Tests for the items of a card of ask_user:  node local/src/todo-items.test.ts
// Each item is released, changed, dropped or chosen on its own and reaches the bot with its id, decision and full
// wording; what is undecided is never released, whichever way the card is closed; the wordings stay out of the tasks.md;
// limits are refused with a reason; a card without items works as before; the bot takes back or replaces its own open
// cards, decisions stay only on items that are the same in every word.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-items-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-items-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-items-folder-'));
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { loadTodos } = await import('./todos.ts');
const { keepItems, storedItems } = await import('./todo-items.ts');
const { readTasks } = await import('./tasks-file.ts');
const { accountPath, writeJson } = await import('./store.ts');
const { BotManager } = await import('./agent.ts');
const { botTools, engineToolsFor } = await import('./bot-tools.ts');
const { checkClientFrame } = await import('./frames.ts');
const { TODO_ITEM_LIMITS: L } = await import('../../shared/protocol.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const hugo = bots.saveBot({ role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation', id: 'hub', name: 'Hugo' });
bots.saveBot({ role: '', folder: fs.mkdtempSync(path.join(folder, 'chief-')), model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation', id: 'chief', name: 'Charlotte' });
const file = () => fs.readFileSync(path.join(folder, 'tasks.md'), 'utf8');
type Frame = { type: string; list?: { id: string; items?: unknown[] }[]; id?: string; answers?: { id: string; decision: string }[] };
const frames: Frame[] = [];
type Inner = { toolHost: unknown; handle: (f: unknown, cid: string) => void; updateAgents: (o: string[]) => void; startTurn: (b: { id: string }, spec: { content: unknown }) => void };
const m = new BotManager((f) => { frames.push(f as Frame); }) as unknown as Inner;
m.updateAgents(['workstation']);
const turns: { botId: string; content: string }[] = [];
m.startTurn = (b, spec) => { turns.push({ botId: b.id, content: String(spec.content) }); };
const ask = async (args: Record<string, unknown>, turn: Record<string, unknown> = { chatId: 'hub' }) => {
    const r = await botTools({ bot: hugo, key: 'hub', currentTurn: turn } as never, m.toolHost as never).find((x) => x.name === 'ask_user')!.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};
/** A frame as the relay hands it on: checked first. */
const send = (f: Record<string, unknown>) => { const r = checkClientFrame(f); if (!r.ok) throw new Error(`frame refused: ${JSON.stringify(r)}`); m.handle(f, 'c1'); };
interface Answer { card: string; state: string; note?: string; items: { n: number; id: string; decision: string; option?: string; label?: string; text?: string }[] }
const answer = (i = -1): Answer => JSON.parse(turns.at(i)!.content.match(/```json\n([\s\S]*?)\n```/)![1]);
const card = () => loadTodos().at(-1)!;

const items = [
    { id: 'dm-1', title: 'Answer to Alex', context: 'Asks for the **slides**.', text: 'Hi Alex,\n\nhere are the slides.\n```\ncode\n```' },
    { title: 'Comment under "Welcome"', text: 'Welcome! <!-- not a comment -->' },
    { id: 'join', title: 'Request to join', options: [{ label: 'Accept' }, { label: 'Ask first', hint: 'one question' }, { label: 'Decline' }], recommended: 'b' },
    { id: 'dm-4', title: 'Answer to Kim', text: 'Tomorrow at ten.' },
    { id: 'dm-5', title: 'Answer to Robin', text: 'Never sent.' },
];
const a = await ask({ title: 'Round of today', steps: 'Five things.', items });
const one = card();
check('the card has its items, numbered ids where none was given, options with letters', !a.error && one.items?.map((x) => x.id).join() === 'dm-1,2,join,dm-4,dm-5' && one.items[2].options?.map((o) => o.id).join() === 'A,B,C' && one.items[2].recommended === 'B' && one.itemCount === 5, one);
check('the wording as given, line breaks and all', one.items?.[0].text === items[0].text && one.items?.[1].text === items[1].text);
check('the browsers get the items with the list', frames.some((f) => f.type === 'todos' && f.list?.some((x) => x.id === one.id && x.items?.length === 5)));
check('no wording in the tasks.md, only their number', file().includes('items:5') && file().includes('5 items to decide') && !/slides|Alex|Tomorrow|Accept/.test(file()), file());
const asked = readHistory('hub').at(-1);
check('the line in the chat names their number and holds no wording', asked?.todoItems === 5 && !asked.text.includes('slides'), asked);
check('the bot hears what "unanswered" means', a.text.includes('not released'));

send({ type: 'todo_item', id: one.id, item: 'dm-1', answer: { decision: 'approved' } });
send({ type: 'todo_item', id: one.id, item: '2', answer: { decision: 'changed', text: 'Welcome aboard!\nGood to have you.' } });
send({ type: 'todo_item', id: one.id, item: 'join', answer: { decision: 'chosen', option: 'C' } });
send({ type: 'todo_item', id: one.id, item: 'dm-4', answer: { decision: 'approved' } });
send({ type: 'todo_item', id: one.id, item: 'dm-4', answer: { decision: 'dropped' } });
send({ type: 'todo_item', id: one.id, item: 'dm-5', answer: { decision: 'approved' } });
send({ type: 'todo_item', id: one.id, item: 'dm-5', answer: null });
check('decisions are kept with the card, the last one counts, one can be taken back', card().answers?.map((x) => `${x.id}:${x.decision}`).join() === 'dm-1:approved,2:changed,join:chosen,dm-4:dropped', card().answers);
check('each goes to the browsers alone, not with the whole list', frames.at(-1)?.type === 'todo_answers' && frames.at(-1)?.answers?.length === 4);
check('nothing reached the bot yet', turns.length === 0);
send({ type: 'todo_item', id: one.id, item: 'join', answer: { decision: 'chosen', option: 'F' } });
check('a choice that is not there leaves the item undecided', !card().answers?.some((x) => x.id === 'join'));
send({ type: 'todo_item', id: one.id, item: 'join', answer: { decision: 'approved' } });
check('a choice cannot be "released"', !card().answers?.some((x) => x.id === 'join'));
send({ type: 'todo_item', id: one.id, item: 'nope', answer: { decision: 'approved' } });
check('an unknown item: the browsers get the list as it is', frames.at(-1)?.type === 'todos');

// the whole card ticked off: only what was released is
const key = readTasks(hugo).blocks.flatMap((b) => b.tasks).find((x) => x.todo === one.id)!.key;
send({ type: 'task_tick', botId: 'hub', key, done: true });
const r1 = answer();
check('ticked off: every item in order, the undecided ones "unanswered" and without a text', r1.items.map((x) => `${x.n}/${x.id}/${x.decision}`).join() === '1/dm-1/approved,2/2/changed,3/join/unanswered,4/dm-4/dropped,5/dm-5/unanswered'
    && r1.items.filter((x) => x.text !== undefined).map((x) => x.id).join() === 'dm-1,2', r1);
check('the exact text of a released one, the new one of a changed one', r1.items[0].text === items[0].text && r1.items[1].text === 'Welcome aboard!\nGood to have you.');
check('the file keeps the numbers only', file().includes('↳ Answer: 1 released, 1 released with changes, 1 dropped, 2 undecided (not released)') && !file().includes('aboard'), file());
check('the chat shows the decisions, a changed wording in full', !!readHistory('hub').at(-1)?.text.includes('1. Answer to Alex: released') && !!readHistory('hub').at(-1)?.text.includes('Good to have you.'), readHistory('hub').at(-1));
check('the wordings are gone from the data once answered', storedItems(one.id) === null);

// sent from the app: what the app shows counts, not what was kept
await ask({ title: 'Second', steps: '', items, blocks: true });
const two = card();
send({ type: 'todo_item', id: two.id, item: 'dm-1', answer: { decision: 'approved' } });
const long = `${'ä'.repeat(L.text - 3)}\n"}`;
send({ type: 'todo_resolve', id: two.id, state: 'done', answer: 'Thanks,\nmore tomorrow', items: [{ id: '2', decision: 'changed', text: items[1].text }, { id: 'join', decision: 'chosen', option: 'B' }, { id: 'dm-4', decision: 'changed', text: long }, { id: 'dm-5', decision: 'changed', text: '  ' }, { id: 'ghost', decision: 'approved' }] });
const r2 = answer();
check('sent: a release the app no longer shows does not count, an empty change neither', r2.items.map((x) => x.decision).join() === 'unanswered,approved,chosen,changed,unanswered', r2.items.map((x) => x.decision));
check('the choice with letter and label, a changed text of full length unshortened, the note', r2.items[2].option === 'B' && r2.items[2].label === 'Ask first' && r2.items[3].text === long && r2.note === 'Thanks,\nmore tomorrow');
check('a job that waited goes on', turns.at(-1)!.content.includes('Go on with the job that waited'));
send({ type: 'todo_resolve', id: two.id, state: 'done', items: [{ id: 'dm-1', decision: 'approved' }] });
check('answered once only', turns.length === 2);

// dropped or deleted: nothing is released, also what was decided before
for (const how of ['drop', 'delete']) {
    await ask({ title: `Gone by ${how}`, steps: '', items });
    const c = card();
    send({ type: 'todo_item', id: c.id, item: 'dm-1', answer: { decision: 'approved' } });
    const k = readTasks(hugo).blocks.flatMap((b) => b.tasks).find((x) => x.todo === c.id)!.key;
    send(how === 'drop' ? { type: 'todo_resolve', id: c.id, state: 'dropped', items: [{ id: 'dm-1', decision: 'approved' }] } : { type: 'task_change', botId: 'hub', change: { id: 'c1', action: 'delete', key: k, title: c.title } });
    const last = readHistory('hub').at(-1)!;
    check(`card gone by ${how}: no turn, the line in the chat says that nothing is released`, turns.length === 2 && last.todoDropped === true && last.text.includes(c.title) && last.text.includes('5 undecided (not released)') && !last.text.includes('Hi Alex') && storedItems(c.id) === null, last);
}

await ask({ title: 'Gone with a word', steps: '', items });
send({ type: 'todo_item', id: card().id, item: 'dm-1', answer: { decision: 'approved' } });
send({ type: 'todo_resolve', id: card().id, state: 'dropped', answer: 'No more of these', items: [{ id: 'dm-1', decision: 'approved' }] });
check('dropped with a word: the bot hears of it, every item unanswered', turns.length === 3 && answer().state === 'dropped' && answer().items.length === 5 && answer().items.every((x) => x.decision === 'unanswered' && x.text === undefined), answer());

// the bot moved, the items did not
await ask({ title: 'Elsewhere', steps: '', items });
const lost = card();
writeJson('todo-items.json', {});
check('without the data: the card still says how many there were', card().items === undefined && card().itemCount === 5);
send({ type: 'todo_resolve', id: lost.id, state: 'done', items: [{ id: 'dm-1', decision: 'approved' }] });
check('answered without the data: the bot hears that none is released', turns.at(-1)!.content.includes('None of them is released') && !turns.at(-1)!.content.includes('```json'), turns.at(-1));

// from a job of another bot: both hear every decision
await ask({ title: 'For Charlotte', steps: '', items: items.slice(0, 1) }, { chatId: 'hub', job: { id: 'j1', machine: 'workstation', botId: 'chief', chatId: 'chief', chain: [], chats: [] } });
send({ type: 'todo_resolve', id: card().id, state: 'done', items: [{ id: 'dm-1', decision: 'approved' }] });
check('the bot that gave the job gets the items too', turns.at(-1)!.botId === 'chief' && answer(-1).items[0].text === items[0].text && answer(-2).items[0].decision === 'approved');

// limits: 25 full wordings fit, more is refused with a reason and leaves no card
const full = Array.from({ length: 25 }, (_, i) => ({ title: `Item ${i + 1}`, context: 'c'.repeat(300), text: 't'.repeat(3600) }));
check('25 items with 3,600 characters each fit', !(await ask({ title: 'Full', steps: '', items: full })).error && card().items?.length === 25);
const open = loadTodos().length;
const refused = async (list: unknown[], word: string) => { const r = await ask({ title: 'No', steps: '', items: list }); return r.error && r.text.includes(word); };
check('too many, too long together', await refused(Array.from({ length: L.items + 1 }, () => ({ title: 'x', text: 'y' })), 'At most 40') && await refused(Array.from({ length: 25 }, () => ({ title: 'x', text: 'y'.repeat(4500) })), 'together'));
check('neither or both of text and options, the same id twice, one option, an unknown recommendation', await refused([{ title: 'x' }], 'Item 1') && await refused([{ title: 'x', text: 'y', options: [{ label: 'a' }, { label: 'b' }] }], 'either')
    && await refused([{ title: 'x', text: 'y', id: 'q' }, { title: 'x', text: 'y', id: 'q' }], 'twice') && await refused([{ title: 'x', options: [{ label: 'a' }] }], '2 to 6') && await refused([{ title: 'x', options: [{ label: 'a' }, { label: 'b' }], recommended: 'C' }], 'recommended'));
check('a refused card leaves nothing', loadTodos().length === open);
check('frames over the limit are refused', !checkClientFrame({ type: 'todo_item', id: 't', item: 'a', answer: { decision: 'changed', text: 'x'.repeat(L.text + 1) } }).ok && !checkClientFrame({ type: 'todo_item', id: 't', item: 'a', answer: { decision: 'yes' } }).ok);
check('the other engines get the items in their schema', JSON.stringify(engineToolsFor({ bot: hugo, key: 'hub' } as never, m.toolHost as never).find((x) => x.name === 'ask_user')).includes('recommended'));

// leftovers of cards whose task was taken out of the file by hand
keepItems('todo-old', [{ id: '1', n: 1, title: 'x', text: 'y' }], new Set(), new Date(Date.now() - 40 * 86_400_000));
await ask({ title: 'Next', steps: '', items: items.slice(0, 1) });
check('leftovers go after a month, open cards stay', storedItems('todo-old') === null && loadTodos().find((x) => x.title === 'Full')?.items?.length === 25 && fs.existsSync(accountPath('todo-items.json')));

// taken back: settled items leave the card, the rest keeps its decisions, ids and numbers
const withdraw = async (args: Record<string, unknown>, id = 'hub') => {
    const r = await botTools({ bot: bots.findBot(id), key: id, currentTurn: { chatId: id } } as never, m.toolHost as never).find((x) => x.name === 'ask_user_withdraw')!.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};
const byTitle = (title: string) => loadTodos().find((x) => x.title === title)!;
await ask({ title: 'Shrinking', steps: 'Intro.', items });
const w = byTitle('Shrinking');
for (const id of ['dm-1', '2', 'dm-5']) send({ type: 'todo_item', id: w.id, item: id, answer: { decision: 'approved' } });
const turnsBefore = turns.length;
check('not another bot\'s card, not an unknown item: nothing changes', (await withdraw({ card: w.id }, 'chief')).error && (await withdraw({ card: w.id, items: ['dm-1', 'nope'] })).error && byTitle('Shrinking').items?.length === 5 && byTitle('Shrinking').answers?.length === 3);
check('two items taken back', !(await withdraw({ card: w.id, items: ['dm-1', 'dm-4'], reason: 'answered by yourself' })).error && byTitle('Shrinking').items?.map((x) => `${x.n}/${x.id}`).join() === '2/2,3/join,5/dm-5' && byTitle('Shrinking').answers?.map((x) => x.id).join() === '2,dm-5' && byTitle('Shrinking').itemCount === 3, byTitle('Shrinking'));
check('the file has the new number, comment and line', file().split('**Shrinking**')[1].split('- [')[0].includes('items:3') && byTitle('Shrinking').steps === 'Intro.\n\n3 items to decide one by one (needs an up-to-date app). Ticking the card off releases nothing.', byTitle('Shrinking').steps);
check('a line in the chat says which and why, the bot is not woken', !!readHistory('hub').at(-1)?.text.includes('1. Answer to Alex; 4. Answer to Kim – answered by yourself') && turns.length === turnsBefore, readHistory('hub').at(-1));
send({ type: 'todo_item', id: w.id, item: 'dm-1', answer: { decision: 'approved' } });
send({ type: 'todo_resolve', id: w.id, state: 'done', items: [{ id: 'dm-1', decision: 'approved' }, { id: '2', decision: 'approved' }] });
check('an app that still showed it cannot release it', answer().items.map((x) => `${x.n}/${x.id}/${x.decision}`).join() === '2/2/approved,3/join/unanswered,5/dm-5/unanswered' && !turns.at(-1)!.content.includes('slides'), answer());
check('answered already: refused, the answer counts', (await withdraw({ card: w.id })).text.includes('counts'));
await ask({ title: 'Whole', steps: '', items });
const whole = byTitle('Whole');
frames.length = 0;
check('the whole card, or its last items: it is gone, with its wordings', !(await withdraw({ card: whole.id, items: items.map((x, i) => x.id ?? String(i + 1)) })).error && !byTitle('Whole') && !file().includes('**Whole**') && storedItems(whole.id) === null && frames.findIndex((f) => f.type === 'todo_gone' && f.id === whole.id) < frames.findIndex((f) => f.type === 'todos') && frames.some((f) => f.type === 'todo_gone'));
frames.length = 0;
send({ type: 'todo_resolve', id: whole.id, state: 'done', items: [{ id: 'dm-1', decision: 'approved' }] });
check('sent a moment too late: the app hears that it did not count, the bot nothing', frames[0]?.type === 'todo_gone' && turns.length === turnsBefore + 1);

// replaced: a new card; decisions go along only on items that are the same
await ask({ title: 'Round', steps: '', items }, { chatId: 'hub', job: { id: 'j2', machine: 'workstation', botId: 'chief', chatId: 'chief', chain: [], chats: [] } });
const r0 = byTitle('Round');
send({ type: 'todo_item', id: r0.id, item: 'dm-1', answer: { decision: 'changed', text: 'My words' } });
for (const id of ['2', 'dm-4', 'dm-5']) send({ type: 'todo_item', id: r0.id, item: id, answer: { decision: 'approved' } });
send({ type: 'todo_item', id: r0.id, item: 'join', answer: { decision: 'chosen', option: 'A' } });
const next = [items[0], { ...items[1], id: '2', text: 'Another wording' }, { ...items[2], options: items[2].options!.toReversed() }, { ...items[3], title: 'Answer to Someone Else' }, { id: 'new', title: 'New', text: 'New one' }];
check('a card of another bot is not replaced', (await ask({ title: 'Round', steps: '', items: next, replaces: 'todo-nope' })).error && !!loadTodos().find((x) => x.id === r0.id));
check('a refused replacement leaves the old card', (await ask({ title: 'Round', steps: '', items: [{ title: 'x' }], replaces: r0.id })).error && loadTodos().find((x) => x.id === r0.id)?.answers?.length === 5);
const rep = await ask({ title: 'Round', steps: '', items: next, replaces: r0.id });
const r9 = byTitle('Round');
check('one card, with a new id that knows the old one', !rep.error && r9.id !== r0.id && loadTodos().filter((x) => x.title === 'Round').length === 1 && r9.replaced?.join() === r0.id && storedItems(r0.id) === null, r9);
check('kept: the unchanged one with the user\'s own words; undecided: other text, other options, other person', JSON.stringify(r9.answers) === JSON.stringify([{ id: 'dm-1', decision: 'changed', text: 'My words' }]), r9.answers);
const n = turns.length;
send({ type: 'todo_resolve', id: r0.id, state: 'done', items: [{ id: '2', decision: 'approved' }] });
check('an answer to the old card releases nothing on the new one', turns.length === n && loadTodos().some((x) => x.id === r9.id));
await ask({ title: 'Round', steps: '', items: next.slice(0, 2), replaces: r9.id });
check('replaced twice: both old ids lead to it, the bot that gave the job stays with it', byTitle('Round').replaced?.join() === `${r0.id},${r9.id}` && byTitle('Round').origin?.botId === 'chief' && byTitle('Round').answers?.length === 1, byTitle('Round'));

// without items: as before
await ask({ title: 'Plain', steps: '- one step' });
const plain = card();
check('a card without items has none of it', plain.title === 'Plain' && plain.items === undefined && plain.itemCount === undefined && plain.steps === '- one step');
send({ type: 'todo_resolve', id: plain.id, state: 'done', answer: 'ok' });
check('and its answer reads as before', turns.at(-1)!.content.startsWith(`Done: Plain (${plain.id}) – ok\n\n`) && !turns.at(-1)!.content.includes('json'), turns.at(-1));

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
