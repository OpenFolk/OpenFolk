// Tests for routines in an empty session of their own:  node local/src/routine-fresh.test.ts
// Token management, 2026-12-10: a routine runs in an empty session instead of the bot's main chat with its whole
// history. Since 2026-12-17 every routine does (decided by the user): no switch in the app, routines.md or set_routine.
// The run goes into a session of its own key, which ends with the run and forgets its id; the main chat shows the bot
// working, and the answer goes into the main chat.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-fresh-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-fresh-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { loadRoutines, saveRoutine, saveRoutines } = await import('./routines.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { checkClientFrame } = await import('./frames.ts');
const { renderRoutinesFile, takeRoutinesFile } = await import('./routines-file.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};

const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' });
const input = { id: '', botId: 'ada', name: 'Report', cron: '0 8 * * *', prompt: 'Summarize the inbox.', enabled: true };

// ---- saving: the field is no longer stored, whatever comes (every routine runs empty, decided by the user, 2026-12-17)
let r = saveRoutine(input);
check('a new routine stores no field', r.fresh === undefined && !('fresh' in loadRoutines()[0]), r);
r = saveRoutine({ ...input, id: r.id, fresh: false });
check('fresh false from an older app is ignored', r.fresh === undefined, r);
// a routine saved before, with the field
saveRoutines([...loadRoutines(), { ...input, id: 'legacy1', name: 'Legacy', updatedAt: new Date().toISOString() }]);
saveRoutines([...loadRoutines(), { ...input, id: 'old2', name: 'Old', fresh: true, updatedAt: new Date().toISOString() }]);
check('one saved with the field loses it when saved again', saveRoutine({ ...input, id: 'old2', name: 'Old' }).fresh === undefined);
check('frame routine_save with fresh still passes (older apps)', checkClientFrame({ type: 'routine_save', routine: { ...input, fresh: true } }).ok);

// ---- routines.md: no session line any more; one in an older file is ignored, without a problem
const own = [{ ...input, id: 'a1', updatedAt: '' }, { ...input, id: 'b2', name: 'Main', updatedAt: '' }];
const text = renderRoutinesFile(own, [ada], 'de');
check('the file has no session line', !text.includes('- Sitzung:') && !/Sitzung \(/.test(text), text);
let taken = takeRoutinesFile(text, own, [ada]);
check('read back unchanged', taken.routines.length === 2 && !taken.problems.length && !taken.removed.length, taken);
const older = text.replace('- Aktiv: ja', '- Sitzung: Hauptchat\n- Aktiv: ja').replace(/(## Main[\s\S]*?)- Aktiv: ja/, '$1- Sitzung: vielleicht\n- Aktiv: ja');
check('the test file has the old lines', (older.match(/- Sitzung:/g) ?? []).length === 2, older);
taken = takeRoutinesFile(older, own, [ada]);
check('an old session line, any value: ignored, no problem', !taken.problems.length && taken.routines.every((x) => x.fresh === undefined), taken.problems);

// ---- set_routine and the run
type Result = { text: string; tools: unknown[]; attachments: never[]; durationMs: number; costUsd: number; error?: string };
type FakeSession = { key: string; bot: typeof ada; state: string; currentTurn: unknown; activity?: string; backgroundTasks: unknown[]; waiting: () => number; waitingPerChat: () => object; send: (turn: { onDone?: (e: Result) => void }) => void; close: () => void };
type Inner = {
    toolHost: unknown; updateAgents: (o: string[]) => void; runRoutine: (r: unknown) => void;
    startTurn: (bot: { id: string }, spec: Record<string, unknown>, onDone?: (e: Result) => void) => void;
    runHere: (bot: unknown, turn: Record<string, unknown>, onDone?: (e: Result) => void) => void;
    sessions: Map<string, FakeSession>; send: (f: Record<string, unknown>) => void;
    state: (s: FakeSession, state: string, detail?: string) => void;
};
const m = new BotManager(() => undefined) as unknown as Inner;
m.updateAgents(['workstation']);
const tools = botTools({ bot: ada, currentTurn: { chatId: 'ada' } } as never, m.toolHost as never);
const setRoutine = async (args: Record<string, unknown>) => {
    const x = await tools.find((t) => t.name === 'set_routine')!.handler(args as never, undefined);
    return { text: (x.content[0] as { text: string }).text, error: x.isError === true };
};
const id = loadRoutines().find((x) => x.name === 'Report')!.id;
const tool = tools.find((t) => t.name === 'set_routine')!;
const fields = Object.keys((tool as unknown as { inputSchema: object }).inputSchema);
check('set_routine has no fresh field any more', fields.includes('check') && !fields.includes('fresh'), fields);
const s1 = await setRoutine({ name: 'Created', cron: '0 7 * * *', prompt: 'Check the version.' });
check('a routine the bot creates is saved', !s1.error && !!loadRoutines().find((x) => x.name === 'Created'), s1);

const specs: Record<string, unknown>[] = [];
const realStartTurn = m.startTurn.bind(m);
m.startTurn = (_bot, spec) => { specs.push(spec); };
m.runRoutine(loadRoutines().find((x) => x.id === id));
check('the run carries fresh to the turn, into the main chat', specs[0]?.fresh === true && specs[0]?.chatId === 'ada', specs[0]);
m.runRoutine(loadRoutines().find((x) => x.id === 'legacy1'));
check('a routine from before the field runs empty too', specs[1]?.fresh === true && specs[1]?.chatId === 'ada', specs[1]);
m.startTurn = realStartTurn;

// the session it runs in: a key of its own, ended with the run, its id forgotten
const used: string[] = [];
let finish: ((e: Result) => void) | undefined;
const fake = (key: string): FakeSession => ({
    key, bot: ada, state: 'idle', currentTurn: null, backgroundTasks: [], waiting: () => 0, waitingPerChat: () => ({}),
    send: (turn) => { used.push(key); finish = turn.onDone; }, close: () => undefined,
});
// no git fetch of the folder before the turn
(m as unknown as { freshenBeforeTurn: () => null }).freshenBeforeTurn = () => null;
const realSession = (m as unknown as { session: (...a: unknown[]) => unknown }).session.bind(m);
(m as unknown as { session: (bot: unknown, chatId: string, key?: string) => FakeSession }).session = (_bot, chatId, key) => {
    const k = key ?? chatId;
    const s = m.sessions.get(k) ?? fake(k);
    m.sessions.set(k, s);
    return s;
};
bots.setSessionId('ada!routine-' + id, 'stale-from-a-restart');
let done: Result | undefined;
m.runHere(ada, { chatId: 'ada', from: 'routine:Report', text: 'x', content: 'x', chain: [], hop: 0, routineId: id, fresh: true }, (e) => { done = e; });
await new Promise((ok) => setTimeout(ok, 50));
check('runs in a session of its own key', used[0] === `ada!routine-${id}`, used);
check('a stale id of that key is forgotten first', bots.readSessionId(`ada!routine-${id}`) === undefined);
bots.setSessionId(`ada!routine-${id}`, 'the-run');
finish?.({ text: 'done', tools: [], attachments: [], durationMs: 1, costUsd: 0 });
check('after the run: session ended, id forgotten, onDone called', !m.sessions.has(`ada!routine-${id}`) && bots.readSessionId(`ada!routine-${id}`) === undefined && done?.text === 'done');
check('… the main chat\'s id is untouched', !used.includes('ada'));
(m as unknown as { session: unknown }).session = realSession;

// the state the app sees: the run's session counts as the main chat, the main chat's own work goes first
m.sessions.clear();
const sent: Record<string, unknown>[] = [];
m.send = (f) => { if (f.type === 'state') sent.push(f); };
const main = fake('ada');
const run = fake(`ada!routine-${id}`);
m.sessions.set('ada', main);
m.sessions.set(run.key, run);
run.state = 'thinking';
run.currentTurn = { chatId: 'ada' };
m.state(run, 'thinking', 'reading');
check('a routine run shows as the bot working', sent.at(-1)?.botId === 'ada' && sent.at(-1)?.state === 'thinking', sent.at(-1));
m.state(main, 'idle');
check('the main chat going idle meanwhile does not hide it', sent.at(-1)?.botId === 'ada' && sent.at(-1)?.state === 'thinking', sent.at(-1));
main.state = 'thinking';
main.currentTurn = { chatId: 'ada' };
m.state(run, 'thinking', 'reading');
check('the main chat working: its state, not the run\'s', sent.at(-1)?.state === 'thinking' && sent.at(-1)?.detail === undefined, sent.at(-1));
main.state = 'idle';
main.currentTurn = null;
run.state = 'idle';
run.currentTurn = null;
m.state(run, 'idle');
check('both done: idle', sent.at(-1)?.botId === 'ada' && sent.at(-1)?.state === 'idle', sent.at(-1));

if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
console.log('all ok');
process.exit(0);
