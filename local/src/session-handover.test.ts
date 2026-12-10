// Tests for "New session with handover":  node local/src/session-handover.test.ts
// Token management, 2026-12-10, plan B6: the bot writes a note for itself in the running session; then that session
// ends and the note waits for the fresh one's first job, once. Not while the chat works, not without a session.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-handover-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-handover-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { saveHandover, takeHandover } = await import('./session-handover.ts');
const { BotManager } = await import('./agent.ts');
const { checkClientFrame } = await import('./frames.ts');
const { readHistory } = await import('./history.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};
const throws = (f: () => unknown) => { try { f(); return false; } catch { return true; } };

// ---- the store
check('none: empty', takeHandover('ada') === '');
saveHandover('ada', 'Goal: X');
check('taken once', takeHandover('ada') === 'Goal: X' && takeHandover('ada') === '');
saveHandover('ada', 'y'.repeat(30_000));
check('a long note is cut', takeHandover('ada').length < 20_100);
check('frame handover passes', checkClientFrame({ type: 'handover', chatId: 'ada' }).ok && !checkClientFrame({ type: 'handover' }).ok);

// ---- the flow
const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' });
type Result = { text: string; tools: unknown[]; attachments: never[]; durationMs: number; costUsd: number; error?: string };
type Inner = {
    updateAgents: (o: string[]) => void;
    handover: (bot: unknown, chatId: string) => void;
    startTurn: (bot: unknown, spec: Record<string, unknown>, onDone?: (e: Result) => void) => void;
    sessions: Map<string, unknown>;
};
const m = new BotManager(() => undefined) as unknown as Inner;
m.updateAgents(['workstation']);
const turns: { spec: Record<string, unknown>; onDone?: (e: Result) => void }[] = [];
m.startTurn = (_bot, spec, onDone) => { turns.push({ spec, onDone }); };
const events = () => readHistory('ada', 50).filter((e) => e.role === 'event').map((e) => e.text);
const result = (text: string, error?: string): Result => ({ text, tools: [], attachments: [], durationMs: 1, costUsd: 0, ...(error ? { error } : {}) });

check('without a session: refused', throws(() => m.handover(bots.findBot('ada'), 'ada')) && turns.length === 0);
bots.setSessionId('ada', 'old-session');
m.sessions.set('ada', { currentTurn: { chatId: 'ada' }, state: 'thinking', waiting: () => 0, backgroundTasks: [] });
check('while the chat works: refused', throws(() => m.handover(bots.findBot('ada'), 'ada')) && turns.length === 0);
m.sessions.delete('ada');
m.handover({ ...ada, sessionId: 'old-session' }, 'ada');
check('the bot is asked for the note in its session, the chat says so', turns.length === 1 && String(turns[0].spec.content).includes('handover note') && turns[0].spec.chatId === 'ada'
    && events().some((x) => x.includes('writes a handover')), turns[0]?.spec);
turns[0].onDone?.(result('Goal: ship B6. Open: tests.'));
await new Promise((ok) => setTimeout(ok, 50));
check('afterwards: the session is gone, the note waits for the next one', bots.readSessionId('ada') === undefined && events().some((x) => x.startsWith('New session'))
    && takeHandover('ada') === 'Goal: ship B6. Open: tests.', events());

// no note: the session stays
bots.setSessionId('ada', 'kept-session');
m.handover({ ...ada, sessionId: 'kept-session' }, 'ada');
turns[1].onDone?.(result('', 'Interrupted'));
await new Promise((ok) => setTimeout(ok, 50));
check('no note: the session stays, the chat says so', bots.readSessionId('ada') === 'kept-session' && takeHandover('ada') === '' && events().some((x) => x.startsWith('No handover')));

if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
console.log('all ok');
process.exit(0);
