// Tests for a sign-in the API refuses during a turn (expired OAuth session; without CLI, its messages rebuilt):
//   node local/src/sign-in-expired.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-signin-'));
process.env.ROUTINES_FILE ??= 'off';
const { BotSession, newTurn } = await import('./session.ts');
type TurnResult = import('./session.ts').TurnResult;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const bot = { id: 'skool', name: 'Skool Sven', role: '', folder: '.', model: 'default', tone: '', avatar: '', approval: 'never', machine: '', createdAt: '', updatedAt: '' } as never;
const done: TurnResult[] = [];
const errors: string[] = [];
const none = () => undefined;
const hooks = {
    background: none, context: none, started: none, folded: none, delta: none, tool: none, toolResult: none, account: none, usage: none, discarded: none, state: none,
    error: (_s: unknown, _t: unknown, text: string) => { errors.push(text); },
    done: (_s: unknown, _t: unknown, e: TurnResult) => { done.push(e); },
    approval: async () => ({ behavior: 'allow' as const, updatedInput: {} }),
    tools: () => ({}) as never,
};

type Inner = { beginTurn(t: unknown): void; handle(q: unknown, m: unknown): Promise<void>; next(): void; answerText: string; reloadNeeded: boolean };
const fresh = () => {
    const s = new BotSession(bot, hooks as never);
    const inner = s as unknown as Inner;
    inner.next = () => undefined;
    return inner;
};
const turn = (text: string) => newTurn({ chatId: 'skool', from: 'me', text, content: text });
const cliText = 'Failed to authenticate: OAuth session expired and could not be refreshed';
const assistant = (error?: string) => ({
    type: 'assistant', parent_tool_use_id: null, session_id: 'x', ...(error ? { error } : {}),
    message: { content: [{ type: 'text', text: cliText }], usage: { input_tokens: 0, output_tokens: 0 } },
});
const result = { type: 'result', subtype: 'success', is_error: true, result: cliText, total_cost_usd: 0, session_id: 'x' };

// Expired sign-in: one message that says what to do, no answer of the bot with the CLI's text
{
    const inner = fresh();
    inner.beginTurn(turn('Hello'));
    inner.answerText = cliText; // as if the CLI had streamed its text
    await inner.handle(null, assistant('authentication_failed'));
    await inner.handle(null, result);
    const e = done.at(-1)!;
    check('expired sign-in: no separate "Answer error"', errors.length === 0, errors);
    check('expired sign-in: the CLI\'s text is no answer', e.text === '', e.text);
    // in plain words (wish of the user, 2026-12-17): "Sign in again" right under it does the rest, no commands
    check('expired sign-in: the error says so in plain words, no commands', /sign-in to Claude on .+ has expired\. Sign in again/.test(e.error ?? '') && !(e.error ?? '').includes('/login'), e.error);
    check('expired sign-in: the process starts anew before the next message, for the connectors (#95)', inner.reloadNeeded === true);
}

// The next turn of the same session is judged on its own
{
    const inner = fresh();
    inner.beginTurn(turn('First'));
    await inner.handle(null, assistant('authentication_failed'));
    await inner.handle(null, result);
    inner.beginTurn(turn('Second'));
    await inner.handle(null, { ...result, is_error: false, result: 'Done.' });
    const e = done.at(-1)!;
    check('next turn: a normal answer again', e.text === 'Done.' && !e.error, e);
    check('a normal answer asks for no new process', !fresh().reloadNeeded);
}

// Messages folded into the failed turn are not lost (2026-12-17): back to the front of the queue, in their order; a
// turn that worked answered them, so they stay out of the queue then
{
    type Q = Inner & { send(t: unknown): void; active: unknown; running: unknown; pending: { text: string }[]; folded: unknown[]; inbox: unknown[] };
    const inner = fresh() as unknown as Q;
    inner.beginTurn(turn('Build it'));
    inner.running = {};
    inner.send(turn('Also this'));
    inner.send(turn('And that'));
    inner.send({ ...turn('Afterwards'), later: true });
    await inner.handle(null, assistant('authentication_failed'));
    await inner.handle(null, result);
    check('failed turn: the folded messages back at the front of the queue, in order', inner.pending.map((x) => x.text).join('|') === 'Also this|And that|Afterwards' && inner.folded.length === 0, inner.pending.map((x) => x.text));

    const ok = fresh() as unknown as Q;
    ok.beginTurn(turn('Build it'));
    ok.running = {};
    ok.send(turn('Also this'));
    await ok.handle(null, { ...result, is_error: false, result: 'Done.' });
    check('a turn that worked: its folded messages answered, not queued again', ok.pending.length === 0 && ok.folded.length === 0, ok.pending);
}

// Other errors of an answer keep their message
{
    errors.length = 0;
    const inner = fresh();
    inner.beginTurn(turn('Hello'));
    await inner.handle(null, assistant('overloaded'));
    check('other error: still reported', errors.length === 1 && errors[0].includes('overloaded'), errors);
}

console.log(failures ? `${failures} test(s) failed` : 'all tests passed');
process.exit(failures ? 1 : 0);
