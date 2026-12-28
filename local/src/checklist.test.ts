// Tests for Claude's checklist (without CLI):  node local/src/checklist.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-checklist-'));
process.env.ROUTINES_FILE ??= 'off';
const { BotSession, newTurn } = await import('./session.ts');
type Item = import('../../shared/protocol.ts').ChecklistItem;
type Result = import('./session.ts').TurnResult;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const bot = { id: 'fred', name: 'Fred', role: '', folder: '.', model: 'default', tone: '', avatar: '', approval: 'never', machine: '', createdAt: '', updatedAt: '' } as never;
const none = () => undefined;
let sent: Item[][] = [];
let ended: Result | undefined;
let last: Item[] = [];
const hooks = {
    context: none, started: none, delta: none, tool: none, toolResult: none, error: none, account: none, usage: none, discarded: none, state: none, background: none,
    done: (_s: unknown, _t: unknown, e: Result) => { ended = e; },
    checklist: (_s: unknown, _t: unknown, items: Item[]) => { sent.push(items); },
    lastChecklist: () => last,
    tools: () => ({}) as never,
};
type Inner = { beginTurn(t: unknown): void; handle(q: unknown, m: unknown): Promise<void>; next(): void; finishTurn(e: object): void };
const fresh = () => {
    const s = new BotSession(bot, hooks as never);
    const inner = s as unknown as Inner;
    inner.next = () => undefined;
    sent = [];
    return { s, inner };
};
const begin = (inner: Inner) => inner.beginTurn(newTurn({ chatId: 'fred', from: 'me', text: 'x', content: 'x' }));
let nr = 0;
const call = async (inner: Inner, name: string, input: object, result: unknown, o: { error?: boolean; parent?: string } = {}) => {
    const id = `tu${++nr}`;
    const parent_tool_use_id = o.parent ?? null;
    await inner.handle(null, { type: 'assistant', parent_tool_use_id, message: { usage: {}, content: [{ type: 'tool_use', id, name, input }] } });
    await inner.handle(null, { type: 'user', parent_tool_use_id, tool_use_result: result, message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'x', is_error: o.error }] } });
};
const create = (inner: Inner, id: string, subject: string, o = {}) => call(inner, 'TaskCreate', { subject, description: '' }, { task: { id, subject } }, o);
const update = (inner: Inner, taskId: string, change: object, o = {}) => call(inner, 'TaskUpdate', { taskId, ...change }, { success: true, taskId }, o);
const short = (list: Item[] | undefined) => (list ?? []).map((x) => `${x.id}:${x.text}:${x.status}`).join('|');

{
    const { s, inner } = fresh();
    begin(inner);
    await create(inner, '1', 'Alpha');
    await create(inner, '2', 'Beta');
    check('created steps are open', short(sent.at(-1)) === '1:Alpha:pending|2:Beta:pending', sent.at(-1));
    await update(inner, '1', { status: 'in_progress', activeForm: 'Doing alpha' });
    check('a started step says what it does', sent.at(-1)?.[0].status === 'in_progress' && sent.at(-1)?.[0].active === 'Doing alpha', sent.at(-1));
    const before = sent.length;
    await update(inner, '1', { status: 'completed' }, { error: true });
    await create(inner, '9', 'Of a subagent', { parent: 'agent1' });
    check('a failed call and a subagent\'s list change nothing', sent.length === before, sent.at(-1));
    check('the running answer carries the list', short(s.live('fred')?.checklist) === '1:Alpha:in_progress|2:Beta:pending', s.live('fred'));
    await update(inner, '1', { status: 'completed' });
    await update(inner, '2', { status: 'deleted' });
    inner.finishTurn({});
    check('the finished answer keeps it, without the deleted step', short(ended?.checklist) === '1:Alpha:completed', ended?.checklist);

    begin(inner);
    check('the next turn starts without it', s.live('fred')?.checklist === undefined);
    inner.finishTurn({});
    check('an answer that did not work on it has none', ended?.checklist === undefined, ended);

    begin(inner);
    await create(inner, '3', 'Gamma');
    check('after a finished list a new one begins', short(sent.at(-1)) === '3:Gamma:pending', sent.at(-1));
    await call(inner, 'TaskList', {}, { tasks: [{ id: '1', subject: 'Alpha', status: 'completed' }, { id: '3', subject: 'Gamma', status: 'in_progress' }, { id: '4', subject: 'Delta', status: 'pending' }] });
    check('TaskList brings what is missing, not the old finished steps', short(sent.at(-1)) === '3:Gamma:in_progress|4:Delta:pending', sent.at(-1));
}

// The backend restarted in between: the session goes on with the list of the last answer
{
    last = [{ id: '5', text: 'Epsilon', status: 'pending' }];
    const { inner } = fresh();
    begin(inner);
    await update(inner, '5', { status: 'completed' });
    check('a step of before the restart is ticked off', short(sent.at(-1)) === '5:Epsilon:completed', sent.at(-1));
    const other = fresh().inner;
    begin(other);
    await create(other, '1', 'Zeta');
    check('a new session does not inherit open steps', short(sent.at(-1)) === '1:Zeta:pending', sent.at(-1));
}

{
    const { inner } = fresh();
    begin(inner);
    await call(inner, 'TodoWrite', { todos: [{ content: 'One', status: 'completed', activeForm: 'x' }, { content: 'Two', status: 'pending', activeForm: 'y' }] }, {});
    check('TodoWrite sets the whole list', short(sent.at(-1)) === '1:One:completed|2:Two:pending', sent.at(-1));
}

console.log(failures ? `\n${failures} failed` : '\nall ok');
process.exit(failures ? 1 : 0);
