// Tests for the user's jobs a restart cuts off:  node local/src/interrupted.test.ts
// Cut off by the shutdown or a crash, the chat goes on by itself after the next start, once, told to check what took
// effect; finished, stopped or cleared, nothing goes on. Too old, cut off again or a slash command: only reported. A
// chat waiting for an answer keeps its question, one already working on a new message is left alone.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cut-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cut-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cut-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = root;
const bots = await import('./bots.ts');
const { writeJson } = await import('./store.ts');
const { BotManager } = await import('./agent.ts');
const { appendEntry, readHistory } = await import('./history.ts');
const { openTurns, turnStarted } = await import('./interrupted.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const now = () => new Date().toISOString();
const base = { role: '', folder: root, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation', createdAt: now(), updatedAt: now() };
bots.saveBots([{ ...base, id: 'notes', name: 'Notes' }, { ...base, id: 'away', name: 'Away', machine: 'laptop' }]);

type Sent = { chatId: string; content: string; from: string };
type Inner = { started: (s: unknown, t: unknown) => void; done: (s: unknown, t: unknown, e: unknown) => void; state: (s: unknown, state: string) => void; goOnSoon: () => void; goOn: (x: unknown) => void; close: () => void; session: unknown; freshenBeforeTurn: unknown };
const sent: Sent[] = [];
const session = { key: 'notes', bot: bots.findBot('notes')!, waiting: () => 0, waitingPerChat: () => ({}), currentTurn: undefined, state: 'idle', close: () => undefined };
/** A backend as it is after a start; what reaches a session lands in `sent`. */
const backend = (): Inner => {
    const m = new BotManager(() => undefined) as unknown as Inner;
    m.session = () => ({ ...session, send: (t: Sent) => { sent.push(t); m.started(session, t); } });
    m.freshenBeforeTurn = () => null;
    return m;
};
const result = (extra: object = {}) => ({ text: '', tools: [], attachments: [], durationMs: 1, costUsd: 0, ...extra });
let n = 0;
const message = (text: string) => { const id = `e${++n}`; appendEntry('notes', { id, role: 'user', from: 'me', text, ts: now() }); return { id, chatId: 'notes', from: 'me', text, content: text, chain: [], hop: 0, entryId: id }; };
const open = () => openTurns().map((x) => x.chatId).join();
const last = () => readHistory('notes').at(-1)!;
const go = (m: Inner) => { for (const x of openTurns()) m.goOn(x); };

// ---- Nothing stays of a job that ended
let m = backend();
let turn = message('Do it');
m.started(session, turn);
check('a running job of the user is on the list', open() === 'notes' && openTurns()[0].entryId === turn.id, openTurns());
m.done(session, turn, result({ text: 'Done' }));
check('finished: off the list', open() === '');
m.started(session, turn = message('Stop me'));
m.done(session, turn, result({ error: 'stopped', stopped: true }));
check('stopped by the user: off the list', open() === '');
m.started(session, turn = message('Clear me'));
m.state(session, 'idle');
check('context cleared: off the list', open() === '');
m.started(session, { ...message('A job'), from: 'other', job: { id: 'j' } });
m.started(session, { ...message('A routine'), from: 'me', routineId: 'r1' });
m.started({ ...session, key: 'notes!routine-r1' }, message('Fresh'));
check('jobs of bots, routines and fresh sessions are not', open() === '');

// ---- Cut off by the shutdown: goes on after the start
m.started(session, turn = message('Book the invoices'));
m.close();
m.state(session, 'error');
m.done(session, turn, result({ error: 'process ended' }));
check('cut off by the shutdown: stays on the list', open() === 'notes');
m = backend();
go(m);
check('the chat goes on, with the message and the order to check first', sent.length === 1 && sent[0].chatId === 'notes' && sent[0].from === 'me' && sent[0].content.includes('First check') && sent[0].content.endsWith('Book the invoices'), sent);
check('the chat says so', last().role === 'event' && last().text.includes('Notes goes on by itself'), last());
check('it runs as going on again', openTurns()[0]?.again === true, openTurns());

// ---- Cut off a second time (a crash without a shutdown): only reported
m = backend();
go(m);
check('cut off again: reported, no loop', sent.length === 1 && last().text.includes('Write "Go on"') && open() === '', last());

// ---- What does not go on
const cut = (extra: object = {}) => turnStarted({ chatId: 'notes', botId: 'notes', entryId: message('Old').id, at: now(), ...extra });
cut({ at: new Date(Date.now() - 25 * 3_600_000).toISOString() });
go(m);
check('older than a day: only reported', sent.length === 1 && last().text.includes('Write "Go on"'));
turnStarted({ chatId: 'notes', botId: 'notes', entryId: message('/compact').id, at: now() });
go(m);
check('a slash command: only reported', sent.length === 1 && last().text.includes('Write "Go on"'));
cut();
const lines = readHistory('notes').length;
writeJson('late-questions.json', [{ id: 'q', chatId: 'notes', botId: 'notes', kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: now() }]);
go(m);
check('it waits for an answer: the question stays, nothing else', sent.length === 1 && readHistory('notes').length === lines && open() === '');
writeJson('late-questions.json', []);
cut();
const before = openTurns()[0];
turnStarted({ ...before, at: new Date(Date.now() + 1000).toISOString() });
m.goOn(before);
check('a new message was faster: left alone', sent.length === 1 && open() === 'notes');
for (const x of [{ chatId: 'gone', botId: 'gone' }, { chatId: 'notes~old', botId: 'notes' }, { chatId: 'away', botId: 'away' }]) turnStarted({ ...x, at: now() });
for (const x of openTurns().slice(1)) m.goOn(x);
check('a deleted bot or chat, a bot on another machine: nothing', sent.length === 1 && open() === 'notes', openTurns());

// ---- By itself after a start
m = backend();
m.goOnSoon();
for (let i = 0; i < 160 && sent.length < 2; i++) await new Promise((r) => setTimeout(r, 50));
check('a start does it by itself', sent.length === 2, sent.length);
m.close();

if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
