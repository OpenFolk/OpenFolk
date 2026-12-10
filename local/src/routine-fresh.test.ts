// Tests for routines in an empty session of their own:  node local/src/routine-fresh.test.ts
// Token management, 2026-12-10: a new routine runs in an empty session instead of the bot's main chat with its whole
// history; routines from before keep the main chat. Saved with the routine, in routines.md and by set_routine; the run
// goes into a session of its own key, which ends with the run and forgets its id; the main chat shows the bot working.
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
const { parseRoutinesFile, renderRoutinesFile, takeRoutinesFile } = await import('./routines-file.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};

const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' });
const input = { id: '', botId: 'ada', name: 'Report', cron: '0 8 * * *', prompt: 'Summarize the inbox.', enabled: true };

// ---- saving
let r = saveRoutine(input);
check('a new routine runs in an empty session of its own', r.fresh === true, r);
r = saveRoutine({ ...input, id: r.id, enabled: false });
check('saved without the field: stays', r.fresh === true && !r.enabled, r);
r = saveRoutine({ ...input, id: r.id, fresh: false });
check('false: the main chat, not stored', r.fresh === undefined && !('fresh' in loadRoutines()[0]), r);
r = saveRoutine({ ...input, id: r.id });
check('… and stays so when saved without the field', r.fresh === undefined, r);
check('a new one can start in the main chat', saveRoutine({ ...input, name: 'Old style', fresh: false }).fresh === undefined);
// a routine from before the field
saveRoutines([...loadRoutines(), { ...input, id: 'legacy1', name: 'Legacy', updatedAt: new Date().toISOString() }]);
check('a routine from before keeps the main chat when saved', saveRoutine({ ...input, id: 'legacy1', name: 'Legacy' }).fresh === undefined);
check('frame routine_save with fresh passes', checkClientFrame({ type: 'routine_save', routine: { ...input, fresh: true } }).ok);

// ---- routines.md
const text = renderRoutinesFile([{ ...input, id: 'a1', fresh: true, updatedAt: '' }, { ...input, id: 'b2', name: 'Main', updatedAt: '' }], [ada], 'de');
check('the file names the session: leer / Hauptchat', text.includes('- Sitzung: leer') && text.includes('- Sitzung: Hauptchat'), text);
const own = [{ ...input, id: 'a1', fresh: true, updatedAt: '' }, { ...input, id: 'b2', name: 'Main', updatedAt: '' }];
let taken = takeRoutinesFile(text, own, [ada]);
check('read back unchanged', taken.routines.find((x) => x.id === 'a1')?.fresh === true && taken.routines.find((x) => x.id === 'b2')?.fresh === undefined && !taken.problems.length, taken.problems);
taken = takeRoutinesFile(text.replace('- Sitzung: leer', '- Sitzung: Hauptchat').replace(/- Sitzung: Hauptchat\n(?![\s\S]*- Sitzung)/, '- Session: empty\n'), own, [ada]);
check('changed in the file, also in English', taken.routines.find((x) => x.id === 'a1')?.fresh === undefined && taken.routines.find((x) => x.id === 'b2')?.fresh === true, taken.routines.map((x) => [x.id, x.fresh]));
const added = `${text}\n## Neu\n\n- Bot: Ada\n- Zeitplan: \`0 9 * * *\`\n\nMach etwas.\n`;
taken = takeRoutinesFile(added, own, [ada]);
check('a new routine in the file without the field: empty session', taken.routines.find((x) => x.name === 'Neu')?.fresh === true);
taken = takeRoutinesFile(text.replace('- Sitzung: leer', '- Sitzung: vielleicht'), own, [ada]);
check('an unknown value is a problem', taken.problems.length === 1, taken.problems);
check('parse knows the field', parseRoutinesFile(text).some((x) => (x as { fields: Record<string, string> }).fields.session !== undefined));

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
let s1 = await setRoutine({ name: 'Report', fresh: true });
check('set_routine sets it', !s1.error && loadRoutines().find((x) => x.id === id)!.fresh === true, s1);
s1 = await setRoutine({ name: 'Created', cron: '0 7 * * *', prompt: 'Check the version.' });
check('a routine the bot creates runs empty', !s1.error && loadRoutines().find((x) => x.name === 'Created')!.fresh === true, s1);
const tool = tools.find((t) => t.name === 'set_routine')!;
check('set_routine tells the bot that a new routine runs without the history', /empty session/.test(tool.description) && /history/.test(tool.description));

const specs: Record<string, unknown>[] = [];
const realStartTurn = m.startTurn.bind(m);
m.startTurn = (_bot, spec) => { specs.push(spec); };
m.runRoutine(loadRoutines().find((x) => x.id === id));
check('the run carries fresh to the turn, into the main chat', specs[0]?.fresh === true && specs[0]?.chatId === 'ada', specs[0]);
m.runRoutine(loadRoutines().find((x) => x.id === 'legacy1'));
check('a routine of the main chat does not', specs[1] && !('fresh' in specs[1]), specs[1]);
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
m.runHere(ada, { chatId: 'ada', from: 'routine:Legacy', text: 'x', content: 'x', chain: [], hop: 0, routineId: 'legacy1' }, () => undefined);
await new Promise((ok) => setTimeout(ok, 50));
check('a routine of the main chat runs in the main session', used.at(-1) === 'ada', used);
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
