// Claude's guess at the user's next message (prompt_suggestion after a turn):  node local/src/prompt-suggestion.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-suggestion-'));
process.env.ROUTINES_FILE ??= 'off';
const { BotSession, newTurn } = await import('./session.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const bot = { id: 'skool', name: 'Skool Sven', role: '', folder: '.', model: 'default', tone: '', avatar: '', approval: 'never', machine: '', createdAt: '', updatedAt: '' } as never;
const shown: { chatId: string; text: string }[] = [];
const none = () => undefined;
const hooks = {
    background: none, context: none, started: none, delta: none, tool: none, toolResult: none, error: none, account: none, usage: none,
    discarded: none, done: none, state: none,
    approval: async () => ({ behavior: 'allow' as const, updatedInput: {} }),
    tools: () => ({}) as never,
    suggestion: (_s: unknown, chatId: string, text: string) => { shown.push({ chatId, text }); },
};

type Inner = { beginTurn(t: unknown): void; pending: unknown[]; handle(q: unknown, m: unknown): Promise<void>; next(): void };
const fresh = () => {
    const inner = new BotSession(bot, hooks as never) as unknown as Inner;
    inner.next = () => undefined;
    return inner;
};
const result = { type: 'result', subtype: 'success', is_error: false, result: 'Done.', total_cost_usd: 0, session_id: 'x' };
const guess = (suggestion: string) => ({ type: 'prompt_suggestion', suggestion, uuid: 'u', session_id: 'x' });

// after the user's own message: the guess goes to that chat
{
    shown.length = 0;
    const s = fresh();
    s.beginTurn(newTurn({ chatId: 'skool', from: 'me', text: 'Fix the test', content: 'Fix the test' }));
    await s.handle(null, result);
    await s.handle(null, guess('  Run the full test suite  '));
    check('user turn: guess shown in its chat, trimmed', shown.length === 1 && shown[0].chatId === 'skool' && shown[0].text === 'Run the full test suite', shown);
}

// a routine or another bot's job has nobody to type the next message
for (const from of ['routine:morning', 'otherbot']) {
    shown.length = 0;
    const s = fresh();
    s.beginTurn(newTurn({ chatId: 'skool', from, text: 'Report', content: 'Report' }));
    await s.handle(null, result);
    await s.handle(null, guess('Send the report'));
    check(`turn from ${from}: no guess`, shown.length === 0, shown);
}

// a group round: no guess
{
    shown.length = 0;
    const s = fresh();
    s.beginTurn(newTurn({ chatId: 'g:team', from: 'me', text: 'Hi', content: 'Hi' }));
    await s.handle(null, result);
    await s.handle(null, guess('Ask the others'));
    check('group chat: no guess', shown.length === 0, shown);
}

// the next message is already waiting: the guess would be stale
{
    shown.length = 0;
    const s = fresh();
    s.beginTurn(newTurn({ chatId: 'skool', from: 'me', text: 'One', content: 'One' }));
    s.pending.push(newTurn({ chatId: 'skool', from: 'me', text: 'Two', content: 'Two' }));
    await s.handle(null, result);
    await s.handle(null, guess('Three'));
    check('waiting message: no guess', shown.length === 0, shown);
}

// an empty guess shows nothing
{
    shown.length = 0;
    const s = fresh();
    s.beginTurn(newTurn({ chatId: 'skool', from: 'me', text: 'One', content: 'One' }));
    await s.handle(null, result);
    await s.handle(null, guess('   '));
    check('empty guess: nothing shown', shown.length === 0, shown);
}

process.exit(failures ? 1 : 0);
