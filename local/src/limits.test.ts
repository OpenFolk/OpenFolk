// Tests for the subscription's limit as a moment to act on:  node local/src/limits.test.ts
// A turn of the user's that ends at the limit goes on by itself after the reset (with "Do not continue"); routines with
// the trigger "limit reached" start when it is reached, those with "limit reset" when its time passed; a chat that
// keeps hitting the limit gives up after a few tries; the trigger travels through set_routine and the routines.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-limits-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-limits-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-limits-folder-'));
process.env.ALLOWED_ROOTS = folder;

const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const limits = await import('./limits.ts');
const { loadRoutines, saveRoutine } = await import('./routines.ts');
const { parseRoutinesFile, renderRoutinesFile, takeRoutinesFile } = await import('./routines-file.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const nowS = () => Math.floor(Date.now() / 1000);
const limitsFile = path.join(process.env.DATA_DIR, 'accounts', 'main', 'limits.json');
/** Moves every time kept in limits.json into the past, as if the reset came. */
const timePasses = () => {
    const s = JSON.parse(fs.readFileSync(limitsFile, 'utf8'));
    for (const k of Object.keys(s.resets)) s.resets[k] = nowS() - 1000;
    for (const c of Object.values(s.chats) as { at: number }[]) c.at = nowS() - 10;
    fs.writeFileSync(limitsFile, JSON.stringify(s));
};

// ------------------------------------------------------------------ limits.ts alone
check('the first limit is news, the same again not', limits.limitReached('codex', nowS() + 600) && !limits.limitReached('codex', nowS() + 600));
check('a later reset (the weekly window) moves the time, but is no news', !limits.limitReached('codex', nowS() + 7200) && limits.limitResetsAt('codex')! >= nowS() + 7200);
const at = limits.queueResume('x~1', 'b', 'codex');
check('a chat goes on after the reset with a margin', at === limits.limitResetsAt('codex')! + limits.RESET_MARGIN_S, at);
check('nothing due before the reset', limits.dueLimits().reset.length === 0 && limits.dueLimits().resume.length === 0);
timePasses();
let due = limits.dueLimits();
check('after the reset: the engine and the chat are due', due.reset.join() === 'codex' && due.resume.map((c) => c.chatId).join() === 'x~1', due);
due = limits.dueLimits();
check('… once only', !due.reset.length && !due.resume.length, due);
check('the chat still counts its tries until a turn gets through', limits.resumeOf('x~1')?.tries === 0 && limits.dropResume('x~1') && !limits.resumeOf('x~1'));
for (let i = 0; i < limits.RESUME_TRIES; i++) limits.queueResume('x~2', 'b', 'claude');
check(`after ${limits.RESUME_TRIES} tries it gives up`, limits.queueResume('x~2', 'b', 'claude') === null || !limits.resumeOf('x~2'));
limits.dueLimits(nowS() + 10 * 3600);

// ------------------------------------------------------------------ the manager
const base = { role: '', folder: folder.replace(/\\/g, '/'), model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada' });
bots.saveBot({ ...base, id: 'cody', name: 'Cody', model: 'codex' });
const onReset = saveRoutine({ id: '', botId: 'cody', name: 'Go on', cron: '', prompt: 'Go on with the work.', enabled: true, trigger: { event: 'reset', engine: 'claude' } });
const onLimit = saveRoutine({ id: '', botId: 'cody', name: 'Take over', cron: '', prompt: 'Take over.', enabled: true, trigger: { event: 'limit', engine: 'claude' } });
saveRoutine({ id: '', botId: 'cody', name: 'Paused', cron: '', prompt: 'No.', enabled: false, trigger: { event: 'reset', engine: 'claude' } });
check('a routine with only a trigger is valid', Boolean(onReset.trigger) && onReset.cron === '');

type Result = { text: string; tools: never[]; attachments: never[]; durationMs: number; costUsd: number; error?: string; subscription?: boolean; stopped?: boolean };
type Inner = {
    toolHost: unknown;
    updateAgents: (o: string[]) => void;
    startTurn: (bot: { id: string }, spec: { chatId: string; text?: string }) => void;
    runRoutine: (r: { id: string; name: string }) => void;
    usage: (info: { status: string; resetsAt?: number }) => void;
    limitResume: (s: unknown, turn: unknown, e: Result) => void;
    limitTick: () => void;
    handle: (f: unknown, cid: string) => void;
};
const sent: { type: string }[] = [];
const m = new BotManager((f: { type: string }) => { sent.push(f); }) as unknown as Inner;
m.updateAgents(['workstation']);
const turns: { botId: string; chatId: string; text?: string }[] = [];
m.startTurn = (bot, spec) => { turns.push({ botId: bot.id, chatId: spec.chatId, text: spec.text }); };
const started: string[] = [];
m.runRoutine = (r) => { started.push(r.name); };

const s = { bot: ada, model: 'default', key: 'ada' };
const turn = { chatId: 'ada', from: 'me', hop: 0, chain: [] };
const failed: Result = { text: '', tools: [], attachments: [], durationMs: 1, costUsd: 0, error: "You've hit your limit", subscription: true };

// an error while the subscription is not at its limit: nothing waits
m.limitResume(s, turn, failed);
check('an error without the limit: the chat does not wait', !limits.resumeOf('ada'));

m.usage({ status: 'rejected', resetsAt: nowS() + 3600 });
check('the limit reached starts the routines with that trigger, once', started.join() === 'Take over', started);
m.usage({ status: 'rejected', resetsAt: nowS() + 3600 });
check('… not again while it lasts', started.length === 1, started);

m.limitResume(s, turn, failed);
const line = readHistory('ada').at(-1);
check('a turn of the user at the limit: the chat waits for the reset', limits.resumeOf('ada')?.engine === 'claude');
check('… and says so in the chat, with "Do not continue"', line?.role === 'event' && line.resume === 'limit' && /goes on here by itself after the reset/.test(line.text), line);
m.limitResume(s, { ...turn, chatId: 'ada~9', from: 'routine:Daily', routineId: 'r' }, failed);
check('a routine at the limit does not wait', !limits.resumeOf('ada~9'));

m.limitTick();
check('before the reset nothing goes on', turns.length === 0 && started.length === 1);
timePasses();
m.limitTick();
check('after the reset the chat goes on with a message of the user', turns.length === 1 && turns[0].chatId === 'ada' && /limit is reset/.test(turns[0].text ?? ''), turns);
check('… and the routines with "limit reset" of active routines start', started.join() === 'Take over,Go on', started);
check('the message stands in the chat', readHistory('ada').some((e) => e.role === 'user' && e.from === 'me' && /limit is reset/.test(e.text)));
m.limitResume(s, turn, { ...failed, error: undefined });
check('a turn that gets through ends the waiting', !limits.resumeOf('ada'));

// "Do not continue"
m.usage({ status: 'allowed' });
m.usage({ status: 'rejected', resetsAt: nowS() + 3600 });
m.limitResume(s, turn, failed);
m.handle({ type: 'limit_resume_cancel', chatId: 'ada' }, 'c1');
check('"Do not continue" drops it, with a line in the chat', !limits.resumeOf('ada') && /Does not go on by itself/.test(readHistory('ada').at(-1)?.text ?? ''), readHistory('ada').at(-1));
timePasses();
const before = turns.length;
m.limitTick();
check('… and after the reset nothing goes on', turns.length === before);

// ------------------------------------------------------------------ set_routine and the routines.md
const tools = botTools({ bot: ada, currentTurn: { chatId: 'ada' } } as never, m.toolHost as never);
const run = async (name: string, args: Record<string, unknown>) => {
    const r = await tools.find((x) => x.name === name)!.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};
const made = await run('set_routine', { name: 'After the reset', prompt: 'Go on.', trigger: 'claude-reset' });
const mine = loadRoutines().find((r) => r.botId === 'ada' && r.name === 'After the reset');
check('set_routine: a routine with only a trigger', !made.error && mine?.trigger?.event === 'reset' && mine.trigger.engine === 'claude' && mine.cron === '', made);
const listed = await run('list_routines', {});
check('list_routines names the trigger', listed.text.includes('trigger: claude-reset'), listed.text);
const off = await run('set_routine', { name: 'After the reset', trigger: '', cron: '0 9 * * *' });
check('set_routine: "" removes it', !off.error && !loadRoutines().find((r) => r.id === mine?.id)?.trigger, off);

const both = bots.loadBots().filter((b) => b.id === 'ada' || b.id === 'cody');
const de = renderRoutinesFile([onReset], both, 'de');
const en = renderRoutinesFile([onLimit], both, 'en');
check('routines.md: the trigger in words', de.includes('- Auslöser: Claude-Limit zurückgesetzt') && en.includes('- Trigger: Claude limit reached'), [de, en]);
const back = takeRoutinesFile(de, [onReset], both);
check('… and read back unchanged', !back.problems.length && back.routines[0].trigger?.event === 'reset' && back.routines[0].trigger.engine === 'claude' && back.routines[0].updatedAt === onReset.updatedAt, back);
const typed = takeRoutinesFile('## Codex\n\n- Bot: Ada\n- Trigger: when the Codex limit is reset\n\nGo on.\n', [], both);
check('… a trigger typed by hand', typed.routines[0]?.trigger?.engine === 'codex' && typed.routines[0].trigger.event === 'reset' && typed.routines[0].pending === 'new', typed);
const bad = takeRoutinesFile('## Bad\n\n- Bot: Ada\n- Auslöser: wenn es regnet\n\nNo.\n', [], both);
check('… an unknown trigger is reported', bad.problems.length === 1 && /regnet/.test(bad.problems[0]), bad.problems);
check('parse keeps the field', parseRoutinesFile(de)[0].fields.trigger === 'Claude-Limit zurückgesetzt');

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
