// Tests for "For you to do":  node local/src/todos.test.ts
// ask_user writes a task "@you"/"@du" into the bot's tasks.md, with a plain line in the chat and a push; answering it
// ticks the task (the answer a line below), writes into the bot's chat and wakes the bot (a blocked job goes on), and a
// bot that gave the job hears of it too; ticking or deleting it on the board answers it; dropped without a word it wakes
// nobody and the next message tells the bot; limits; no sync of its own;
// the old todos.json moves into the files once.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-todos-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-todos-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-todos-folder-'));
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { appendEntry, readHistory } = await import('./history.ts');
const { allTodos, droppedNote, insertTodo, loadTodos, migrateTodos, plain } = await import('./todos.ts');
const { parseTasks, readTasks } = await import('./tasks-file.ts');
const { accountPath, writeJson } = await import('./store.ts');
const { setLanguageSource } = await import('./i18n.ts');
const { BotManager } = await import('./agent.ts');
const { botTools, engineToolsFor } = await import('./bot-tools.ts');
const { merge, snapshot } = await import('./sync.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const hugo = bots.saveBot({ ...base, id: 'hub', name: 'Hugo' });
const chiefFolder = fs.mkdtempSync(path.join(folder, 'chief-'));
bots.saveBot({ ...base, folder: chiefFolder, id: 'chief', name: 'Charlotte' });
const file = () => fs.readFileSync(path.join(folder, 'tasks.md'), 'utf8');
const frames: { type: string; list?: unknown[] }[] = [];
type Inner = { toolHost: unknown; handle: (f: unknown, cid: string) => void; updateAgents: (o: string[]) => void; startTurn: (b: { id: string }, spec: { chatId: string; content: unknown; text: string }) => void };
const manager = new BotManager((f) => { frames.push(f as { type: string }); }) as unknown as Inner;
const m = manager;
m.updateAgents(['workstation']);
const turns: { botId: string; chatId: string; content: string }[] = [];
m.startTurn = (b, spec) => { turns.push({ botId: b.id, chatId: spec.chatId, content: String(spec.content) }); };
const ask = async (args: Record<string, unknown>, turn: Record<string, unknown> = { chatId: 'hub' }) => {
    const r = await botTools({ bot: hugo, key: 'hub', currentTurn: turn } as never, m.toolHost as never).find((x) => x.name === 'ask_user')!.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};

check('ask_user is a tool of the other engines too', engineToolsFor({ bot: hugo, key: 'hub' } as never, m.toolHost as never).some((x) => x.name === 'ask_user'));
const a = await ask({ title: 'Load the hub extension in Chrome', steps: '1. chrome://extensions\n2. Remove the old one', link: 'https://hub.example.com/ext', blocks: true });
const todo = loadTodos()[0];
check('on the list, with id, steps, link and blocks', !a.error && a.text.includes(todo.id) && todo.state === 'open' && todo.blocks === true && todo.link === 'https://hub.example.com/ext' && todo.chatId === 'hub' && todo.steps === '1. chrome://extensions\n2. Remove the old one', todo);
check('without a tasks.md: one is made, a task "@you" in a block "Open"', file().startsWith('# Tasks\n') && file().includes('## Open\n\n- [ ] @you **Load the hub extension in Chrome** <!-- todo:' + todo.id) && file().includes('\n  1. chrome://extensions\n') && file().includes('\n  🔗 https://hub.example.com/ext'), file());
const item = readTasks(hugo).blocks.flatMap((b) => b.tasks).find((x) => x.todo === todo.id);
check('the parser: a task for the person with the point\'s id, the title without marker and comment', item?.you === true && item.title === 'Load the hub extension in Chrome', item);
check('the bot is told to end its answer and wait', a.text.includes('end your answer now'));
const line = readHistory('hub').at(-1);
check('a plain line in the chat for older apps, with the id', line?.role === 'event' && line.todo === todo.id && line.text.includes('Load the hub extension') && line.text.includes('chrome://extensions'), line);
check('the browsers get the list', frames.some((f) => f.type === 'todos' && (f.list ?? []).length === 1));
check('a bad link: refused', (await ask({ title: 'x', steps: '', link: 'javascript:alert(1)' })).error);
check('not in a group', (await ask({ title: 'x', steps: '' }, { chatId: 'g:team' })).error);
const stripped = ['a <!-- b --> c', '<<!--!--', '<!<!---->->', 'x --!> y', '--!-->>'].map(plain);
check('comment markers leave the text, also when removing one joins a new one, and "--!>"',
    stripped.every((s) => !/<!--|--!?>/.test(s)) && stripped[0] === 'a  b  c' && stripped[3] === 'x  y', stripped);

// answering wakes the bot; a blocked job goes on
check('frame todo_resolve passes the check', checkClientFrame({ type: 'todo_resolve', id: todo.id, state: 'done', answer: 'ok' }).ok);
m.handle({ type: 'todo_resolve', id: todo.id, state: 'done', answer: 'Loaded, old one removed' }, 'c1');
const done = allTodos().find((x) => x.id === todo.id);
check('done: the task ticked, the answer a line below it', done?.state === 'done' && done.answer === 'Loaded, old one removed' && !loadTodos().some((x) => x.id === todo.id) && file().includes('- [x] @you **Load the hub extension in Chrome**') && file().includes('  ↳ Answer: Loaded, old one removed'), file());
const msg = readHistory('hub').at(-1);
check('a message in the bot\'s chat with the id and the answer', msg?.role === 'user' && msg.text.includes(todo.id) && msg.text.includes('Loaded, old one removed'), msg);
check('the bot wakes: the waiting job goes on', turns.length === 1 && turns[0].botId === 'hub' && turns[0].content.includes('Go on with the job that waited'), turns);
m.handle({ type: 'todo_resolve', id: todo.id, state: 'dropped', answer: 'again' }, 'c1');
check('answered once only', turns.length === 1);

// made in a job of another bot: that bot hears of it too
await ask({ title: 'Enter the token', steps: '' }, { chatId: 'hub', job: { id: 'j1', machine: 'workstation', botId: 'chief', chatId: 'chief', chain: [], chats: [] } });
const fromJob = loadTodos().find((x) => x.title === 'Enter the token')!;
check('the job\'s origin is kept', fromJob.origin?.botId === 'chief' && fromJob.origin.chatId === 'chief', fromJob);
m.handle({ type: 'todo_resolve', id: fromJob.id, state: 'dropped', answer: 'not needed any more' }, 'c1');
check('dropped: the bot and the one that gave the job both hear of it', turns.length === 3 && turns[1].content.includes('Take note') && turns[2].botId === 'chief' && turns[2].content.includes('not needed any more'), turns.slice(1));
check('dropped: the task left the file', !file().includes('Enter the token'));

// ticked or deleted on the board / in the list: answered, so the bot hears of it
await ask({ title: 'Tick me', steps: '' });
const tickKey = readTasks(hugo).blocks.flatMap((b) => b.tasks).find((x) => x.title === 'Tick me')!.key;
m.handle({ type: 'task_tick', botId: 'hub', key: tickKey, done: true }, 'c1');
check('ticked like a task: the point is done and the bot wakes', !loadTodos().some((x) => x.title === 'Tick me') && turns.length === 4 && turns[3].content.includes('Tick me'), turns.at(-1));
await ask({ title: 'Delete me', steps: '' });
const delKey = readTasks(hugo).blocks.flatMap((b) => b.tasks).find((x) => x.title === 'Delete me')!.key;
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'c-9', action: 'delete', key: delKey, title: 'Delete me' } }, 'c1');
check('deleted like a task: dropped, out of the file, a line in the chat, the bot is not woken', !file().includes('Delete me') && turns.length === 4 && readHistory('hub').at(-1)?.todoDropped === true && readHistory('hub').at(-1)!.text.includes('Delete me'), turns.length);

// dropped without a word: nobody wakes, unless a job waits for it
await ask({ title: 'Quiet one', steps: '' }, { chatId: 'hub', job: { id: 'j2', machine: 'workstation', botId: 'chief', chatId: 'chief', chain: [], chats: [] } });
m.handle({ type: 'todo_resolve', id: loadTodos().find((x) => x.title === 'Quiet one')!.id, state: 'dropped' }, 'c1');
check('dropped without a word: a line in both chats, no turn', turns.length === 4 && ['hub', 'chief'].every((c) => { const e = readHistory(c).at(-1); return e?.role === 'event' && e.todoDropped === true && e.text.includes('Quiet one'); }), turns.slice(4));
await ask({ title: 'Waited for', steps: '', blocks: true });
m.handle({ type: 'todo_resolve', id: loadTodos().find((x) => x.title === 'Waited for')!.id, state: 'dropped' }, 'c1');
check('dropped without a word while a job waits: the bot wakes', turns.length === 5 && turns[4].content.includes('Go on with the job that waited'), turns.slice(4));

// the next message tells the bot, once
type E = Parameters<typeof droppedNote>[0][number];
const clock = (n: number) => `2026-12-28T10:00:0${n}.000Z`;
const say = (id: string, n: number, extra: Partial<E> = {}): E => ({ id, role: 'user', from: 'me', text: id, ts: clock(n), ...extra });
const gone = (n: number): E => ({ id: `d${n}`, role: 'event', text: `Dropped: P${n}`, ts: clock(n), todoDropped: true });
const talk = [say('m1', 1), gone(2), say('r', 3, { from: 'routine:r1' }), say('c', 3, { text: '/compact' }), say('x', 3, { discardedAt: clock(4) }), gone(4), say('m2', 5), gone(6), say('m3', 7), say('m4', 8)];
check('the next message names what was dropped since the one before', droppedNote(talk, 'm2').endsWith('\n- Dropped: P2\n- Dropped: P4') && !droppedNote(talk, 'm1'), droppedNote(talk, 'm2'));
check('… each only once', droppedNote(talk, 'm3').includes('P6') && !droppedNote(talk, 'm3').includes('P2') && droppedNote(talk, 'm4') === '');
check('a routine and a slash command carry nothing', droppedNote(talk, 'r') === '' && droppedNote(talk, 'c') === '');
const real = manager as unknown as { session: unknown; runHere: (b: unknown, turn: unknown) => void };
const reached: unknown[] = [];
real.session = () => ({ send: (x: { content: unknown }) => { reached.push(x.content); } });
await new Promise((r) => setTimeout(r, 5));
appendEntry('chief', { id: 'before', role: 'user', from: 'me', text: 'Earlier', ts: '2026-01-01T00:00:00.000Z' });
appendEntry('chief', { id: 'next', role: 'user', from: 'me', text: 'Hello', ts: new Date().toISOString() });
real.runHere(bots.findBot('chief'), { chatId: 'chief', from: 'me', text: 'Hello', content: 'Hello', entryId: 'next', chain: [], hop: 0 });
// the folder is brought up to date first, so it reaches the session a moment later
for (let i = 0; i < 100 && !reached.length; i++) await new Promise((r) => setTimeout(r, 50));
check('it stands in front of what the bot reads', reached.length === 1 && String(reached[0]).includes('Quiet one') && String(reached[0]).endsWith('\n\nHello'), reached);

// where it goes: below the task the chat works on, else on top of the first open block, German in German
const placed = insertTodo('# T\n\n## High\n\n- [ ] #1 First\n  more\n- [ ] #2 Second\n\n## Done\n\n- [x] #0 Old\n', ['- [ ] @you **Review: #1**'], '#1');
check('below the task the chat works on', placed.includes('- [ ] #1 First\n  more\n- [ ] @you **Review: #1**\n- [ ] #2 Second'), placed);
const top = insertTodo('# T\n\nIntro\n\n## Done\n\n- [x] #0 Old\n\n## Later\n\nNothing yet.\n', ['- [ ] @you **X**']);
check('a block with text only: after its text', top.includes('## Later\n\nNothing yet.\n\n- [ ] @you **X**'), top);
setLanguageSource(() => 'de');
const lena = bots.saveBot({ ...base, folder: fs.mkdtempSync(path.join(folder, 'lena-')), id: 'lena', name: 'Lena' });
await botTools({ bot: lena, key: 'lena', currentTurn: { chatId: 'lena' } } as never, m.toolHost as never).find((x) => x.name === 'ask_user')!.handler({ title: 'Schlüssel eintragen', steps: '' } as never, undefined);
const de = fs.readFileSync(path.join(lena.folder, 'tasks.md'), 'utf8');
check('German: "Aufgaben", block "Offen", marker "@du"', de.startsWith('# Aufgaben\n') && de.includes('## Offen\n\n- [ ] @du **Schlüssel eintragen**'), de);
check('either marker is read', parseTasks('## A\n- [ ] @du **x**\n- [ ] @you **y**\n').blocks[0].tasks.every((x) => x.you));
setLanguageSource(() => 'en');

// no limits: more than the old ten per bot go in (the old 50 per account are gone too)
for (let i = 0; i < 11; i++) await ask({ title: `T${i}`, steps: '' });
check('no limit of open points', !(await ask({ title: 'one more', steps: '' })).error);

// no sync of its own: the file travels with the repository
check('not in the snapshot', snapshot(false).todos === undefined);
const before = loadTodos().length;
merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], todos: [{ ...loadTodos()[0], id: 'todo-there', title: 'from an old machine' }] });
check('an old machine\'s list changes nothing', loadTodos().length === before && !loadTodos().some((x) => x.id === 'todo-there'));

// the old todos.json moves into the files once
const at = '2026-12-01T10:00:00.000Z';
writeJson('todos.json', [
    { id: 'todo-old1', botId: 'chief', chatId: 'chief', title: 'Old open one', steps: '- step', link: 'https://x.example/', state: 'open', createdAt: at, updatedAt: at },
    { id: 'todo-old2', botId: 'chief', chatId: 'chief', title: 'Old done one', steps: '', state: 'done', createdAt: at, updatedAt: at, resolvedAt: at },
    { id: 'todo-old3', botId: 'gone', chatId: 'gone', title: 'Of a bot that is gone', steps: '', state: 'open', createdAt: at, updatedAt: at },
]);
check('moved: only the open one of a bot here', migrateTodos() === 1);
const moved = loadTodos().find((x) => x.id === 'todo-old1');
check('with its id, steps, link and date', moved?.botId === 'chief' && moved.steps === '- step' && moved.link === 'https://x.example/' && moved.createdAt === at, moved);
check('the old file is put aside, not deleted', !fs.existsSync(accountPath('todos.json')) && fs.existsSync(accountPath('todos.migrated.json')));
check('once only', migrateTodos() === 0 && loadTodos().filter((x) => x.id === 'todo-old1').length === 1);

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
