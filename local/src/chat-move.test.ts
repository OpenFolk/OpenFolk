// Tests for moving a single conversation to another machine (chat_move):  node local/src/chat-move.test.ts
// One backend plays both sides: as OFFICE it takes a conversation of a bot living on DESK, as the bot's machine it
// hands one over and gets it back. The bot, its main chat and its other conversations stay where they are.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-chat-move-')));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-chat-move-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-chat-move-claude-'));
process.env.MACHINE_NAME = 'office';
process.env.ALLOWED_ROOTS = root;
const bots = await import('./bots.ts');
const { BotManager } = await import('./agent.ts');
const { BotSession } = await import('./session.ts');
const { chatHomeOf, loadChatFolders, loadChatHomes } = await import('./chat-homes.ts');
const { addTodo, loadTodos } = await import('./todos.ts');
const { readHistory } = await import('./history.ts');
const { movedFrom } = await import('./carry-over.ts');
const { pendingTransfers } = await import('./session-transfer.ts');
const { transcriptPath } = await import('./vscode.ts');
const { removeTree } = await import('./remove-tree.ts');
type PeerData = import('../../shared/protocol.ts').PeerData;
type Bot = import('../../shared/protocol.ts').Bot;
type ChatHome = import('../../shared/protocol.ts').ChatHome;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const wait = async (until: () => boolean, ms = 5000) => { for (const end = Date.now() + ms; !until() && Date.now() < end;) await new Promise((r) => setTimeout(r, 25)); };
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
const slash = (p: string) => p.replace(/\\/g, '/');

// The bot's repository on this machine, at the same place as on DESK
const url = 'https://git.example.com/team/windows.git';
const here = path.join(root, 'agents', 'windows');
fs.mkdirSync(here, { recursive: true });
git(here, 'init', '-q');
git(here, 'remote', 'add', 'origin', url);
fs.writeFileSync(path.join(here, 'note.txt'), 'office');

type Frame = { type: string; [k: string]: unknown };
type Turn = { chatId: string; from: string; text: string; content: string };
type Inner = {
    handle: (f: unknown, cid: string) => void;
    peerInbound: (from: string, d: PeerData) => void;
    updateAgents: (o: string[]) => void;
    startTurn: (bot: Bot, turn: Turn) => void;
    session: (bot: Bot, chatId: string) => InstanceType<typeof BotSession>;
    sessions: Map<string, { bot: Bot; close(): void }>;
};
const frames: Frame[] = [];
const sent: { d: PeerData; to?: string }[] = [];
const m = new BotManager((f) => { frames.push(f as Frame); }, (d, to) => { sent.push({ d, to }); }) as unknown as Inner;
const answers = (type: string) => frames.filter((f) => f.type === type);
const move = async (chatId: string, dryRun?: boolean) => {
    frames.length = 0;
    m.handle({ type: 'chat_move', chatId, ...(dryRun ? { dryRun } : {}) }, 'c1');
    await wait(() => answers('chat_moved').length > 0);
    return answers('chat_moved')[0];
};
const conversation = (id: string, more = {}) => ({ id, title: id, createdAt: '2026-12-01T00:00:00Z', ...more });
const base = { role: '', model: 'default', tone: '', avatar: '', approval: 'never' as const, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' };
bots.saveBots([{
    ...base, id: 'willi', name: 'Willi', folder: 'C:/elsewhere/agents/windows', machine: 'desk', place: { path: 'agents/windows', repo: url },
    conversations: [conversation('aaa'), conversation('bbb'), conversation('ttt', { task: '#1' })],
}, { ...base, id: 'loose', name: 'Loose', folder: 'C:/elsewhere/loose', machine: 'desk', place: { path: 'loose' }, conversations: [conversation('aaa')] }] as unknown as Bot[]);
const willi = () => bots.findBot('willi')!;

// ---- Refused: the machine it is on sleeps, chats that belong to the bot itself, a folder without a repository
m.updateAgents(['office']);
check('its machine asleep: refused', (await move('willi~aaa')).ok === false && !loadChatHomes().length);
m.updateAgents(['office', 'desk']);
check('a task\'s chat stays with the bot', (await move('willi~ttt')).ok === false);
check('a folder without a repository: refused', (await move('loose~aaa')).ok === false);
check('the main chat: refused', (await move('willi')).ok === false && !loadChatHomes().length);

// ---- Taken over
const dry = await move('willi~aaa', true);
check('dry run: says where it would work, changes nothing', dry.ok === true && dry.folder === slash(here) && dry.action === 'use' && !loadChatHomes().length, dry);
sent.length = 0;
const done = await move('willi~aaa');
check('moved here, the bot stays on DESK', done.ok === true && chatHomeOf(willi(), 'willi~aaa') === 'office' && willi().machine === 'desk' && willi().folder === 'C:/elsewhere/agents/windows', done);
check('the browsers learn it', answers('bots').some((f) => (f.chatHomes as ChatHome[]).some((h) => h.id === 'willi~aaa' && h.machine === 'office')));
check('… and the other machines', sent.some((g) => g.d.kind === 'snapshot' && g.d.snapshot.chatHomes?.some((h) => h.id === 'willi~aaa' && h.machine === 'office')));
check('the chat says so', readHistory('willi~aaa').some((e) => e.role === 'event' && e.text.includes('DESK') && e.text.includes('OFFICE')), readHistory('willi~aaa'));

// ---- It works here, in the folder here; the main chat and the other conversation go to the bot's machine
check('its session works in the folder here', m.session(willi(), 'willi~aaa').bot.folder === slash(here), m.session(willi(), 'willi~aaa').bot.folder);
const turn = (chatId: string): Turn => ({ chatId, from: 'me', text: 'hi', content: 'hi' });
const runs: string[] = [];
const realSend = BotSession.prototype.send;
BotSession.prototype.send = function send(this: InstanceType<typeof BotSession>) { runs.push(`${this.key} ${this.bot.folder}`); } as typeof realSend;
sent.length = 0;
for (const id of ['willi', 'willi~aaa', 'willi~bbb']) m.startTurn(willi(), turn(id));
await wait(() => runs.length > 0);
check('its message runs here', runs.join() === `willi~aaa ${slash(here)}`, runs);
check('the others go to DESK', sent.filter((g) => g.d.kind === 'job').map((g) => `${(g.d as { turn: Turn }).turn.chatId}@${g.to}`).join() === 'willi@desk,willi~bbb@desk', sent.map((g) => g.d.kind));
frames.length = 0;
m.handle({ type: 'files_list', botId: 'willi', path: '' }, 'c1');
check('the files are those here', JSON.stringify(answers('files_listed')).includes('note.txt'), frames);

// ---- A point for the user belongs to the machine its chat works on, although git carries the file to both
const point = addTodo({ botId: 'willi', chatId: 'willi~aaa', title: 'Plug in the cable', steps: '' });
check('a point of the chat: in the file here, listed here', fs.readFileSync(path.join(here, 'tasks.md'), 'utf8').includes(point.id) && loadTodos().some((x) => x.id === point.id));
fs.writeFileSync(path.join(here, 'tasks.md'), fs.readFileSync(path.join(here, 'tasks.md'), 'utf8').replace('chat:willi~aaa', 'chat:willi'));
check('a point of the main chat is not listed here', !loadTodos().some((x) => x.id === point.id), loadTodos());

// ---- The session arrives: stored under the folder here, whatever folder the sender knows
const ID = '22222222-2222-4222-8222-222222222222';
m.peerInbound('desk', { kind: 'session_transfer', botId: 'willi', folder: slash(root), key: 'willi~aaa', sessionId: ID, part: 0, parts: 1, data: Buffer.from('{"type":"user"}\n').toString('base64') });
check('the session goes on here', bots.readSessionId('willi~aaa') === ID && fs.existsSync(transcriptPath(slash(here), ID)), bots.readSessionId('willi~aaa'));

// ---- Fetched back on the bot's machine: the session leaves from the folder here, once the chat rests
const working = { bot: willi(), key: 'willi~aaa', state: 'thinking', currentTurn: { chatId: 'willi~aaa' }, waiting: () => 0, waitingPerChat: () => ({}), backgroundTasks: [], close: () => undefined };
m.sessions.set('willi~aaa', working as never);
sent.length = 0;
const later = (s: number) => new Date(Date.now() + s * 1000).toISOString();
const back: ChatHome = { id: 'willi~aaa', machine: '', updatedAt: later(60) };
const snap = (homes: ChatHome[]): PeerData => ({ kind: 'snapshot', snapshot: { bots: [], groups: [], routines: [], deleted: {}, push: [], chatHomes: homes } });
m.peerInbound('desk', snap([back]));
check('still working: the session waits', pendingTransfers()['willi~aaa']?.machine === 'desk' && !sent.some((g) => g.d.kind === 'session_transfer'), pendingTransfers());
m.sessions.delete('willi~aaa');
m.updateAgents(['office', 'desk']);
const parts = sent.filter((g) => g.d.kind === 'session_transfer');
check('then it goes to DESK alone, for the bot\'s folder there', parts.length === 1 && parts[0].to === 'desk' && (parts[0].d as { folder: string }).folder === 'C:/elsewhere/agents/windows', parts);
check('nothing of it is left here', !bots.readSessionId('willi~aaa') && !loadChatFolders()['willi~aaa'] && !pendingTransfers()['willi~aaa']);

// ---- This machine as the bot's: it hands a conversation over, and the whole bot's move leaves that one alone
bots.saveBots(bots.loadBots().map((b) => (b.id === 'willi' ? { ...b, machine: 'office', folder: slash(here) } : b)));
for (const id of ['willi', 'willi~aaa', 'willi~bbb']) bots.setSessionId(id, ID);
sent.length = 0;
m.peerInbound('desk', snap([{ id: 'willi~bbb', machine: 'desk', updatedAt: later(70) }]));
const keys = () => sent.filter((g) => g.d.kind === 'session_transfer').map((g) => `${(g.d as { key: string }).key}@${g.to}`).join();
check('only that conversation\'s session leaves', keys() === 'willi~bbb@desk' && bots.readSessionId('willi') === ID, keys());
const fetched = await move('willi~bbb');
check('the bot\'s machine fetches it back', fetched.ok === true && chatHomeOf(willi(), 'willi~bbb') === null && fetched.folder === slash(here), fetched);
m.peerInbound('desk', snap([{ id: 'willi~bbb', machine: 'desk', updatedAt: later(80) }]));
m.updateAgents(['office', 'desk', 'laptop']);
sent.length = 0;
m.peerInbound('laptop', { kind: 'snapshot', snapshot: { bots: [{ ...willi(), machine: 'laptop', updatedAt: later(90) }], groups: [], routines: [], deleted: {}, push: [] } });
check('the bot moves to LAPTOP: the conversation on DESK stays there', keys() === 'willi@laptop,willi~aaa@laptop' && chatHomeOf(willi(), 'willi~bbb') === 'desk', keys());

// ---- Its machine sleeps or is gone: fetched back without the session there, the conversation is carried over
m.updateAgents(['office']);
bots.setSessionId('willi~bbb', ID);
bots.saveBots(bots.loadBots().map((b) => (b.id === 'willi' ? { ...b, machine: 'office', folder: slash(here), updatedAt: later(100) } : b)));
check('without saying so it stays there', (await move('willi~bbb')).ok === false && chatHomeOf(willi(), 'willi~bbb') === 'desk');
frames.length = 0;
m.handle({ type: 'chat_move', chatId: 'willi~bbb', leave: true }, 'c1');
await wait(() => answers('chat_moved').length > 0);
check('left behind: back here, without a session, the conversation is carried over', answers('chat_moved')[0].ok === true && chatHomeOf(willi(), 'willi~bbb') === null && !bots.readSessionId('willi~bbb') && movedFrom('willi~bbb') === 'claude', answers('chat_moved'));
m.updateAgents(['office', 'desk']);
bots.setSessionId('willi~aaa', ID);
sent.length = 0;
m.peerInbound('desk', snap([{ id: 'willi~aaa', machine: 'desk', updatedAt: later(110), left: true }]));
check('left behind here: this machine sends no session after it', !sent.some((g) => g.d.kind === 'session_transfer') && !bots.readSessionId('willi~aaa'), sent.map((g) => g.d.kind));

BotSession.prototype.send = realSend;
for (const d of [root, process.env.DATA_DIR!, process.env.CLAUDE_CONFIG_DIR!]) await removeTree(d);
console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
