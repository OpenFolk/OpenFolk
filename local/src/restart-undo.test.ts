// Tests for taking back "Clear context":  node local/src/restart-undo.test.ts
// The machine remembers the session a restart dropped; "Undo" puts it back with its context size, as long as no new
// session has started. Too late, or nothing to take back: an error, the new session stays.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-undo-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-undo-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-undo-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = root;
const bots = await import('./bots.ts');
const { readJson, writeJson } = await import('./store.ts');
const { BotManager } = await import('./agent.ts');
const { readHistory } = await import('./history.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const frames: { type: string; [k: string]: unknown }[] = [];
type Inner = { handle: (f: unknown, cid: string) => void; updateAgents: (o: string[]) => void };
const m = new BotManager((f) => { frames.push(f as { type: string }); }) as unknown as Inner;
m.updateAgents(['workstation']);
const now = new Date().toISOString();
bots.saveBots([{
    id: 'notes', name: 'Notes', role: '', folder: root, model: 'default', tone: '', avatar: '', approval: 'never', machine: 'workstation',
    createdAt: now, updatedAt: now,
}]);
const context = () => readJson<Record<string, unknown>>('context.json', {}).notes;

// ---- Nothing cleared yet: nothing to take back
m.handle({ type: 'restart_undo', botId: 'notes', chatId: 'notes' }, 'c1');
check('nothing cleared: an error', frames.some((f) => f.type === 'error'), frames);

// ---- Clear, then undo: the old session and its size come back
bots.setSessionId('notes', 'sess-old');
writeJson('context.json', { notes: { tokens: 41000, max: 200000 } });
m.handle({ type: 'restart', botId: 'notes', chatId: 'notes' }, 'c1');
check('cleared: no session, no size', bots.readSessionId('notes') === undefined && context() === undefined, context());
const shown = readHistory('notes').at(-1);
check('cleared: an event in the chat that offers undo', shown?.role === 'event' && shown.undo === 'restart', shown);
frames.length = 0;
m.handle({ type: 'restart_undo', botId: 'notes', chatId: 'notes' }, 'c1');
check('undo: the old session is back', bots.readSessionId('notes') === 'sess-old');
check('… with its size', JSON.stringify(context()) === JSON.stringify({ tokens: 41000, max: 200000 }), context());
check('… the browsers get the size', frames.some((f) => f.type === 'context' && f.botId === 'notes' && f.tokens === 41000), frames);
check('… no error', !frames.some((f) => f.type === 'error'), frames);

// ---- A second undo: nothing left to take back
frames.length = 0;
m.handle({ type: 'restart_undo', botId: 'notes', chatId: 'notes' }, 'c1');
check('a second undo: an error, the session stays', frames.some((f) => f.type === 'error') && bots.readSessionId('notes') === 'sess-old');

// ---- Too late: a new session started after the clearing
m.handle({ type: 'restart', botId: 'notes', chatId: 'notes' }, 'c1');
bots.setSessionId('notes', 'sess-new');
frames.length = 0;
m.handle({ type: 'restart_undo', botId: 'notes', chatId: 'notes' }, 'c1');
check('a new session ran: an error, the new one stays', frames.some((f) => f.type === 'error') && bots.readSessionId('notes') === 'sess-new');

if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
