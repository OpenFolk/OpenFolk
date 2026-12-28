// Tests for open approval cards that end without a tap:  node local/src/approval-close.test.ts
// A new message of the user in the same chat closes the cards (the bot is told nothing happened and to stop), but not
// in a group; a card nobody answers within 30 minutes ends as expired, which the web app keeps visible. A question stays
// open through all of that, until the user answers or cancels it (2026-12-26).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-approval-close-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-approval-close-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-approval-close-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = root;
const { BotManager } = await import('./agent.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

type Result = { behavior: string; message?: string };
type Inner = {
    handle: (f: unknown, cid: string) => void;
    updateAgents: (o: string[]) => void;
    approval: (s: unknown, turn: unknown, tool: string, input: Record<string, unknown>, signal: AbortSignal) => Promise<Result>;
};
const frames: { type: string; [k: string]: unknown }[] = [];
const m = new BotManager((f) => { frames.push(f as { type: string }); }) as unknown as Inner;
m.updateAgents(['workstation']);

// No bot behind the chats: the message stops after closing the cards, before a session would start. The command only
// has to ask in "risky" (git push does; deleting inside the folder, which lies in the temp folder here, no longer does)
const session = (id: string) => ({ bot: { id, name: id, approval: 'risky', folder: root.replace(/\\/g, '/') }, state: 'thinking', setState() {} });
// A turn of the user (`from` decides whether a mission's autonomy replaces the bot's approval level)
const ask = (chatId: string) => m.approval(session(chatId.replace(/^g:/, '')), { chatId, from: 'me' }, 'Bash', { command: 'git push origin main' }, new AbortController().signal);
const settled = (p: Promise<Result>) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), 200))]);

// ---- a new message in the same chat
const asked = ask('ghost');
const card = frames.find((f) => f.type === 'approval');
check('the card goes out', card !== undefined);
frames.length = 0;
m.handle({ type: 'send', chatId: 'ghost', text: 'Leave the build folder, do the docs first.' }, 'c1');
const result = await settled(asked);
check('a new message denies the request', result?.behavior === 'deny', result);
check('… and tells the bot to stop and wait for the message', /new message/.test(result?.message ?? '') && /end this turn/.test(result?.message ?? ''), result?.message);
const done = frames.find((f) => f.type === 'approval_done');
check('the card closes, not as expired', done !== undefined && !done.expired && /new message/.test(String(done.result)), done);

// ---- a group: the message may be for another member
const inGroup = ask('g:team');
frames.length = 0;
m.handle({ type: 'send', chatId: 'g:team', text: '@Other please look at it' }, 'c1');
check('a message in a group leaves the card open', (await settled(inGroup)) === null && !frames.some((f) => f.type === 'approval_done'), frames.map((f) => f.type));

// ---- nobody answers within 30 minutes
const realTimeout = globalThis.setTimeout;
let expire: (() => void) | undefined;
globalThis.setTimeout = ((fn: () => void, ms?: number) => {
    if (ms === 30 * 60_000) expire = fn;
    return realTimeout(() => undefined, 0);
}) as typeof setTimeout;
const late = ask('late');
globalThis.setTimeout = realTimeout;
frames.length = 0;
expire?.();
const lateResult = await settled(late);
const expired = frames.find((f) => f.type === 'approval_done');
check('no answer in time: denied', lateResult?.behavior === 'deny', lateResult);
check('… and marked as expired, saying nothing happened', expired?.expired === true && /nothing happened/.test(String(expired.result)), expired);
check('the card of a push warns that it leaves this machine (#58)', (card?.approval as { risk?: string } | undefined)?.risk === 'leaves', card);

// ---- an expired card of a foreign MCP tool: "next time allow always" still reaches the bot (#58)
const { saveBots, findBot } = await import('./bots.ts');
saveBots([{ id: 'poster', name: 'Poster', folder: root.replace(/\\/g, '/'), machine: 'workstation', approval: 'risky' } as never]);
globalThis.setTimeout = ((fn: () => void, ms?: number) => {
    if (ms === 30 * 60_000) expire = fn;
    return realTimeout(() => undefined, 0);
}) as typeof setTimeout;
frames.length = 0;
const posting = m.approval(session('poster'), { chatId: 'poster', from: 'me' }, 'mcp__zernio__post', { text: 'hi' }, new AbortController().signal);
globalThis.setTimeout = realTimeout;
const mcpCard = frames.find((f) => f.type === 'approval')?.approval as { id: string; rememberable?: boolean } | undefined;
expire?.();
await settled(posting);
frames.length = 0;
m.handle({ type: 'approval_reply', id: mcpCard?.id, allow: true, remember: true, server: true }, 'c1');
const remembered = frames.find((f) => f.type === 'approval_done');
check('expired MCP card: allowing for next time puts the server on the bot\'s list', mcpCard?.rememberable === true && (findBot('poster')?.allowedTools ?? []).includes('mcp__zernio__*'), findBot('poster')?.allowedTools);
check('… and answers with a line for the card, still expired', remembered?.expired === true && /zernio/.test(String(remembered?.result)), remembered);
frames.length = 0;
m.handle({ type: 'approval_reply', id: mcpCard?.id, allow: true, remember: true }, 'c1');
check('… only once', !frames.some((f) => f.type === 'approval_done'), frames.map((f) => f.type));

// ---- a question nobody answers in time stays open; a later answer reaches the bot as a new message (2026-12-14)
const turns: { chatId: string; text: string; content: string }[] = [];
(m as unknown as { startTurn: (b: unknown, spec: { chatId: string; text: string; content: string }) => void }).startTurn = (_b, spec) => { turns.push(spec); };
globalThis.setTimeout = ((fn: () => void, ms?: number) => {
    if (ms === 30 * 60_000) expire = fn;
    return realTimeout(() => undefined, 0);
}) as typeof setTimeout;
frames.length = 0;
const question = { questions: [{ question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Blue', description: '' }, { label: 'Red', description: '' }] }] };
const asking = m.approval(session('poster'), { chatId: 'poster', from: 'me' }, 'AskUserQuestion', question, new AbortController().signal);
globalThis.setTimeout = realTimeout;
const qCard = frames.find((f) => f.type === 'approval')?.approval as { id: string } | undefined;
frames.length = 0;
expire?.();
const qResult = await settled(asking);
const reopened = frames.find((f) => f.type === 'approval')?.approval as { id: string; late?: boolean } | undefined;
check('question past the limit: the turn ends', qResult?.behavior === 'deny' && /answer comes as a new message/.test(qResult?.message ?? ''), qResult);
check('… the card stays open, marked late, no approval_done', reopened?.id === qCard?.id && reopened?.late === true && !frames.some((f) => f.type === 'approval_done'), frames.map((f) => f.type));
frames.length = 0;
m.handle({ type: 'approval_reply', id: qCard?.id, allow: true, answers: { 'Which colour?': 'Red' } }, 'c1');
const answeredLate = frames.find((f) => f.type === 'approval_done');
check('late answer: the card closes as answered', answeredLate !== undefined && !answeredLate.expired && answeredLate.result === 'Red', answeredLate);
check('… and the bot gets question and answer as a new turn', turns.length === 1 && turns[0].chatId === 'poster' && /Which colour\?\n→ Red/.test(turns[0].text) && /AskUserQuestion/.test(turns[0].content), turns);
frames.length = 0;
m.handle({ type: 'approval_reply', id: qCard?.id, allow: true, answers: { 'Which colour?': 'Blue' } }, 'c1');
check('… only once', turns.length === 1 && !frames.some((f) => f.type === 'approval_done'), frames.map((f) => f.type));

// ---- "Cancel" on an open question stops the asking bot's turn, as its stop button would (2026-12-14)
let interrupted = 0;
frames.length = 0;
const cancelling = m.approval({ ...session('poster'), interrupt: async () => { interrupted++; } }, { chatId: 'poster', from: 'me' }, 'AskUserQuestion', question, new AbortController().signal);
const cCard = frames.find((f) => f.type === 'approval')?.approval as { id: string } | undefined;
m.handle({ type: 'approval_reply', id: cCard?.id, allow: false, message: 'The user does not want to answer the question.' }, 'c1');
const cResult = await settled(cancelling) as (Result & { interrupt?: boolean }) | null;
check('cancelled question: denied with interrupt', cResult?.behavior === 'deny' && cResult?.interrupt === true, cResult);
check('… and the bot\'s turn is stopped', interrupted === 1, interrupted);

// ---- everything else leaves a question open: a new message, a stop, the turn's end, a restart (2026-12-26)
const { readJson, writeJson } = await import('./store.ts');
const stored = () => readJson<{ id: string; ts: string }[]>('late-questions.json', []);
check('answered and cancelled questions are off the list', stored().length === 0, stored());
const openQuestion = async (end: (abort: AbortController) => void) => {
    frames.length = 0;
    const abort = new AbortController();
    const p = m.approval(session('ghost'), { chatId: 'ghost', from: 'me' }, 'AskUserQuestion', question, abort.signal);
    const id = (frames.find((f) => f.type === 'approval') as unknown as { approval: { id: string } }).approval.id;
    const kept = stored().some((a) => a.id === id);
    frames.length = 0;
    end(abort);
    const r = await settled(p);
    const again = frames.find((f) => f.type === 'approval')?.approval as { id: string; late?: boolean } | undefined;
    return { kept, ok: r?.behavior === 'deny' && again?.id === id && again.late === true && stored().some((a) => a.id === id) && !frames.some((f) => f.type === 'approval_done'), r };
};
const byMessage = await openQuestion(() => m.handle({ type: 'send', chatId: 'ghost', text: 'Something else first.' }, 'c1'));
check('a question is stored the moment it is asked', byMessage.kept);
check('a new message leaves the question open', byMessage.ok && /stays open/.test(byMessage.r?.message ?? ''), byMessage);
const byStop = await openQuestion(() => m.handle({ type: 'interrupt', chatId: 'ghost' }, 'c1'));
check('a stop leaves it open', byStop.ok, byStop);
const byEnd = await openQuestion((a) => a.abort());
check('the end of the turn leaves it open', byEnd.ok, byEnd);
writeJson('late-questions.json', stored().map((a) => ({ ...a, ts: '2020-01-01T00:00:00.000Z' })));
const listed = () => { frames.length = 0; (m as unknown as { sendBots: () => void }).sendBots(); return ((frames.find((f) => f.type === 'bots') as unknown as { approvals: { kind: string }[] }).approvals).filter((a) => a.kind === 'question').length; };
check('no age closes them: all are listed for the app', listed() === 3, listed());

try { removeTree(root); removeTree(process.env.DATA_DIR!); removeTree(process.env.CLAUDE_CONFIG_DIR!); } catch { /* left for the system's temp cleanup */ }
if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
