// Tests for a routine's own model:  node local/src/routine-model.test.ts
// A routine may run on a smaller model of its bot's engine: saved and checked with the routine, kept when an app
// without the field saves it, set by the bot with set_routine; its run carries the model to the session, which
// switches the Claude process before the message and back for the next turn; the run keeps model and cost.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-model-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-model-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { loadRoutines, runModel, saveRoutine } = await import('./routines.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { BotSession, newTurn } = await import('./session.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const throws = (f: () => unknown) => { try { f(); return false; } catch { return true; } };

const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' });
bots.saveBot({ ...base, id: 'cody', name: 'Cody', model: 'codex:gpt-5' });
const input = { id: '', botId: 'ada', name: 'Report', cron: '0 8 * * *', prompt: 'Summarize the inbox.', enabled: true };

// ---- saving
let r = saveRoutine({ ...input, model: 'sonnet' });
check('a routine keeps a model of its bot\'s engine', r.model === 'sonnet', r);
r = saveRoutine({ id: r.id, botId: 'ada', name: r.name, cron: r.cron, prompt: r.prompt, enabled: false });
check('saved without the field (active switch, older apps): the model stays', r.model === 'sonnet' && !r.enabled, r);
r = saveRoutine({ ...input, id: r.id, model: '' });
check('"" sets it back to the bot\'s', r.model === undefined && !('model' in loadRoutines()[0]), r);
check('a model of another engine is refused', throws(() => saveRoutine({ ...input, id: r.id, model: 'codex:gpt-5-mini' })) && loadRoutines()[0].model === undefined);
check('a Codex bot\'s routine takes a Codex model', saveRoutine({ ...input, botId: 'cody', model: 'codex:gpt-5-mini' }).model === 'codex:gpt-5-mini');
check('an invalid value is refused', throws(() => saveRoutine({ ...input, id: r.id, model: 'no spaces' })));
check('frame routine_save with a model passes, one too long not',
    checkClientFrame({ type: 'routine_save', routine: { ...input, model: 'haiku' } }).ok && !checkClientFrame({ type: 'routine_save', routine: { ...input, model: 'x'.repeat(81) } }).ok);
check('runModel: its own, nothing after the bot changed engines', runModel({ model: 'sonnet' }, { model: 'opus' }) === 'sonnet'
    && runModel({ model: 'sonnet' }, { model: 'codex' }) === undefined && runModel({}, { model: 'opus' }) === undefined);

// ---- set_routine
type Result = { text: string; tools: unknown[]; attachments: never[]; durationMs: number; costUsd: number; subscription?: boolean; usage?: Record<string, number>; error?: string };
type Inner = { toolHost: unknown; updateAgents: (o: string[]) => void; runRoutine: (r: unknown) => void; startTurn: (bot: { id: string }, spec: { model?: string }, onDone?: (e: Result) => void) => void };
const m = new BotManager(() => undefined) as unknown as Inner;
m.updateAgents(['workstation']);
const turns: { spec: { model?: string }; onDone?: (e: Result) => void }[] = [];
m.startTurn = (_bot, spec, onDone) => { turns.push({ spec, onDone }); };
const tools = botTools({ bot: ada, currentTurn: { chatId: 'ada' } } as never, m.toolHost as never);
const run = async (args: Record<string, unknown>) => {
    const x = await tools.find((t) => t.name === 'set_routine')!.handler(args as never, undefined);
    return { text: (x.content[0] as { text: string }).text, error: x.isError === true };
};
const s1 = await run({ name: 'Report', model: 'haiku' });
check('set_routine sets the model, the chat says so', !s1.error && loadRoutines().find((x) => x.id === r.id)!.model === 'haiku'
    && readHistory('ada').some((e) => e.role === 'event' && e.text.includes('haiku')), s1);
const s2 = await run({ name: 'Report', enabled: false });
check('a change of another field keeps it', !s2.error && loadRoutines().find((x) => x.id === r.id)!.model === 'haiku');
const s3 = await run({ name: 'Report', model: 'codex:gpt-5' });
check('another engine\'s model: an error the bot reads', s3.error && s3.text.includes('engine'), s3);
const listed = await (tools.find((t) => t.name === 'list_routines')!.handler({} as never, undefined));
check('list_routines names the model', (listed.content[0] as { text: string }).text.includes('model: haiku'));

// ---- a run
m.runRoutine(loadRoutines().find((x) => x.id === r.id)!);
check('the run\'s turn carries the routine\'s model', turns[0]?.spec.model === 'haiku', turns[0]?.spec);
turns[0].onDone?.({ text: 'ok', tools: [{}, {}], attachments: [], durationMs: 1, costUsd: 0.04, subscription: true, usage: { inputTokens: 1200, outputTokens: 300 } });
const logged = loadRoutines().find((x) => x.id === r.id)!.runs![0];
check('the run keeps model, tokens, cost and tool calls', logged.model === 'haiku' && logged.usage?.outputTokens === 300 && logged.usage?.costUsd === 0.04
    && logged.subscription === true && logged.tools === 2, logged);
saveRoutine({ ...input, id: r.id, model: '' });
m.runRoutine(loadRoutines().find((x) => x.id === r.id)!);
check('without its own model: no model on the turn, the bot\'s in the run', turns[1]?.spec.model === undefined && loadRoutines().find((x) => x.id === r.id)!.runs![0].model === 'opus', turns[1]?.spec);

// ---- the session: the Claude process switches before the routine's message and back afterwards
const hooks = new Proxy({}, { get: () => () => undefined });
const session = new BotSession(ada, hooks as never);
type SessionInner = { running: unknown; processModel: string | undefined; inbox: { uuid: string }[]; active: unknown; wake: (() => void) | null };
const si = session as unknown as SessionInner;
const switched: (string | undefined)[] = [];
let release = () => undefined as void;
si.running = { setModel: (x?: string) => { switched.push(x); return new Promise<void>((done) => { release = done; }); } };
si.processModel = 'opus';
si.wake = () => undefined;
const routineTurn = newTurn({ chatId: 'ada', from: 'routine:Report', text: 'x', content: 'x', model: 'haiku' });
session.send(routineTurn);
check('the routine\'s turn switches the process to its model', switched.join() === 'haiku' && session.model === 'haiku', switched);
check('… and its message waits for the switch', si.inbox.length === 0);
release();
await new Promise((done) => setTimeout(done, 10));
check('… then goes in', si.inbox.length === 1 && si.inbox[0].uuid === routineTurn.id);
si.active = null;
si.inbox = [];
session.send(newTurn({ chatId: 'ada', from: 'me', text: 'y', content: 'y' }));
check('the next turn switches back to the bot\'s model', switched.join() === 'haiku,opus' && session.model === 'opus', switched);
release();
await new Promise((done) => setTimeout(done, 10));
si.active = null;
si.inbox = [];
session.send(newTurn({ chatId: 'ada', from: 'me', text: 'z', content: 'z' }));
check('the same model again: no switch, the message goes in at once', switched.length === 2 && si.inbox.length === 1);
si.active = null;
si.inbox = [];
session.send(newTurn({ chatId: 'ada', from: 'routine:Report', text: 'x', content: 'x', model: 'codex:gpt-5' }));
check('a turn\'s model of another engine is ignored', switched.length === 2 && session.model === 'opus' && si.inbox.length === 1);

for (const d of [process.env.DATA_DIR!, process.env.CLAUDE_CONFIG_DIR!]) fs.rmSync(d, { recursive: true, force: true });
console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
