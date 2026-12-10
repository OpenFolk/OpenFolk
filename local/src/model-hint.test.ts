// Tests for what the model hints are worked out from:  node local/src/model-hint.test.ts
// Every turn of a bot's chats counts on its model, light when it had no tool, a short reported answer and no error;
// routines and missions do not count there. "Do not suggest again" is kept for the bot and the routine, and an edit of
// either leaves it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-model-hint-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-model-hint-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { usageOf, recordUsage } = await import('./usage.ts');
const { loadRoutines, saveRoutine } = await import('./routines.ts');
const { BotManager } = await import('./agent.ts');
const { checkClientFrame } = await import('./frames.ts');
const { LIGHT_OUTPUT_TOKENS } = await import('../../shared/protocol.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' });

// ---- usage.ts
const nov = new Date(Date.UTC(2026, 10, 15));
recordUsage('x', { outputTokens: 100 }, nov, { model: 'opus', light: true });
recordUsage('x', { outputTokens: 2000 }, nov, { model: 'opus', light: false });
recordUsage('x', { outputTokens: 50 }, nov, { model: 'sonnet', light: true });
recordUsage('x', { outputTokens: 50 }, nov);
const x = usageOf('2026-11').bots.x;
check('turns and light ones per model; a turn without a model counts only in the sums', x.turns === 4 && JSON.stringify(x.models) === '{"opus":{"turns":2,"light":1},"sonnet":{"turns":1,"light":1}}', x);

// ---- done(): what counts as light
type Result = { text: string; tools: unknown[]; attachments: never[]; durationMs: number; costUsd: number; usage?: Record<string, number>; error?: string; stopped?: boolean };
type Inner = { updateAgents: (o: string[]) => void; done: (s: unknown, turn: unknown, e: Result) => void; handle: (f: unknown, cid: string) => void };
const m = new BotManager(() => undefined) as unknown as Inner;
m.updateAgents(['workstation']);
const session = (model?: string) => ({ bot: ada, key: 'ada', model });
const turn = (from = 'me', more: Record<string, unknown> = {}) => ({ chatId: 'ada', from, hop: 0, chain: [], ...more });
const result = (more: Partial<Result> = {}): Result => ({ text: 'ok', tools: [], attachments: [], durationMs: 1, costUsd: 0.01, usage: { inputTokens: 500, outputTokens: 120 }, ...more });
m.done(session('opus'), turn(), result());
m.done(session('opus'), turn(), result({ tools: [{}] }));
m.done(session('opus'), turn(), result({ usage: { inputTokens: 500, outputTokens: LIGHT_OUTPUT_TOKENS } }));
m.done(session('opus'), turn(), result({ error: 'broke' }));
m.done(session('opus'), turn(), result({ usage: { inputTokens: 500 } }));
m.done(session('opus'), turn('cloud'), result());
m.done(session(), turn(), result());
m.done(session('opus'), turn('routine:Report', { routineId: 'r1' }), result());
m.done(session('opus'), turn('mission:m1'), result());
const own = usageOf().bots.ada;
check('light: no tool, a reported answer under the limit, no error; a job of another bot counts too', own.models?.opus?.turns === 6 && own.models.opus.light === 2, own.models);
check('the engine\'s default counts as "default"', own.models?.default?.turns === 1 && own.models.default.light === 1, own.models);
check('routines and missions count in the sums only', own.turns === 9 && !Object.values(own.models ?? {}).some((v) => v.turns > 6), own);

// ---- "Do not suggest again"
const r = saveRoutine({ id: '', botId: 'ada', name: 'Report', cron: '0 8 * * *', prompt: 'Summarize.', enabled: true });
check('frame model_hint_off: for the bot, for a routine; a model is needed',
    checkClientFrame({ type: 'model_hint_off', botId: 'ada', model: 'opus' }).ok && checkClientFrame({ type: 'model_hint_off', botId: 'ada', routineId: r.id, model: 'opus' }).ok
    && !checkClientFrame({ type: 'model_hint_off', botId: 'ada', model: '' }).ok);
await m.handle({ type: 'model_hint_off', botId: 'ada', model: 'opus' }, 'c1');
check('the bot keeps the model it was declined for', bots.findBot('ada')?.modelHintOff === 'opus', bots.findBot('ada'));
bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus', role: 'Changed' });
check('an edit of the bot leaves it', bots.findBot('ada')?.modelHintOff === 'opus' && bots.findBot('ada')?.role === 'Changed');
await m.handle({ type: 'model_hint_off', botId: 'ada', routineId: r.id, model: 'opus' }, 'c1');
check('the routine keeps it', loadRoutines().find((y) => y.id === r.id)?.modelHintOff === 'opus');
saveRoutine({ ...r, prompt: 'Summarize, short.' });
check('an edit of the routine leaves it', loadRoutines().find((y) => y.id === r.id)?.modelHintOff === 'opus');

for (const d of [process.env.DATA_DIR!, process.env.CLAUDE_CONFIG_DIR!]) fs.rmSync(d, { recursive: true, force: true });
console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
