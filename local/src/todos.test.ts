// Tests for "For you to do":  node local/src/todos.test.ts
// ask_user puts a point on the list with a plain line in the chat and a push; answering it writes into the bot's chat
// and wakes the bot (a blocked job goes on), and a bot that gave the job hears of it too; limits, sync, cleanup.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-todos-'));
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-todos-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { loadTodos, saveTodos, TODOS_PER_BOT } = await import('./todos.ts');
const { BotManager } = await import('./agent.ts');
const { botTools, engineToolsFor } = await import('./bot-tools.ts');
const { merge, snapshot } = await import('./sync.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const hugo = bots.saveBot({ ...base, id: 'hub', name: 'Hugo' });
bots.saveBot({ ...base, id: 'chief', name: 'Charlotte' });
const frames: { type: string; list?: unknown[] }[] = [];
type Inner = { toolHost: unknown; handle: (f: unknown, cid: string) => void; updateAgents: (o: string[]) => void; startTurn: (b: { id: string }, spec: { chatId: string; content: unknown; text: string }) => void };
const m = new BotManager((f) => { frames.push(f as { type: string }); }) as unknown as Inner;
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
check('on the list, with id, steps, link and blocks', !a.error && a.text.includes(todo.id) && todo.state === 'open' && todo.blocks === true && todo.link === 'https://hub.example.com/ext' && todo.chatId === 'hub', todo);
check('the bot is told to end its answer and wait', a.text.includes('end your answer now'));
const line = readHistory('hub').at(-1);
check('a plain line in the chat for older apps, with the id', line?.role === 'event' && line.todo === todo.id && line.text.includes('Load the hub extension') && line.text.includes('chrome://extensions'), line);
check('the browsers get the list', frames.some((f) => f.type === 'todos' && (f.list ?? []).length === 1));
check('a bad link: refused', (await ask({ title: 'x', steps: '', link: 'javascript:alert(1)' })).error);
check('not in a group', (await ask({ title: 'x', steps: '' }, { chatId: 'g:team' })).error);

// answering wakes the bot; a blocked job goes on
check('frame todo_resolve passes the check', checkClientFrame({ type: 'todo_resolve', id: todo.id, state: 'done', answer: 'ok' }).ok);
m.handle({ type: 'todo_resolve', id: todo.id, state: 'done', answer: 'Loaded, old one removed' }, 'c1');
const done = loadTodos().find((x) => x.id === todo.id);
check('done with the answer', done?.state === 'done' && done.answer === 'Loaded, old one removed' && !!done.resolvedAt);
const msg = readHistory('hub').at(-1);
check('a message in the bot\'s chat with the id and the answer', msg?.role === 'user' && msg.text.includes(todo.id) && msg.text.includes('Loaded, old one removed'), msg);
check('the bot wakes: the waiting job goes on', turns.length === 1 && turns[0].botId === 'hub' && turns[0].content.includes('Go on with the job that waited'), turns);
m.handle({ type: 'todo_resolve', id: todo.id, state: 'dropped', answer: 'again' }, 'c1');
check('answered once only', turns.length === 1);

// made in a job of another bot: that bot hears of it too
await ask({ title: 'Enter the token', steps: '' }, { chatId: 'hub', job: { id: 'j1', machine: 'workstation', botId: 'chief', chatId: 'chief', chain: [], chats: [] } });
const fromJob = loadTodos().find((x) => x.title === 'Enter the token')!;
check('the job\'s origin is kept', fromJob.origin?.botId === 'chief' && fromJob.origin.chatId === 'chief');
m.handle({ type: 'todo_resolve', id: fromJob.id, state: 'dropped', answer: 'not needed any more' }, 'c1');
check('dropped: the bot and the one that gave the job both hear of it', turns.length === 3 && turns[1].content.includes('Take note') && turns[2].botId === 'chief' && turns[2].content.includes('not needed any more'), turns.slice(1));

// limits and cleanup
for (let i = 0; i < TODOS_PER_BOT; i++) await ask({ title: `T${i}`, steps: '' });
check('at most this many open points per bot', (await ask({ title: 'one more', steps: '' })).error);
const old = new Date(Date.now() - 8 * 24 * 3600_000).toISOString();
saveTodos([...loadTodos(), { id: 'todo-old', botId: 'hub', chatId: 'hub', title: 'old', steps: '', state: 'done', createdAt: old, updatedAt: old, resolvedAt: old }]);
check('answered more than a week ago: gone', !loadTodos().some((x) => x.id === 'todo-old'));

// sync
check('in the snapshot', (snapshot(false).todos ?? []).length === loadTodos().length);
const later = new Date(Date.now() + 60_000).toISOString();
const there = { ...loadTodos().find((x) => x.state === 'open')!, state: 'done' as const, answer: 'done there', updatedAt: later, resolvedAt: later };
const r = merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], todos: [there] });
check('answered on another machine: taken over', r.todos && loadTodos().find((x) => x.id === there.id)?.answer === 'done there');

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
