// Tests for the Claude SDK features progress summaries, file rewind and context detail (without CLI):
// node local/src/sdk-features.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-sdk-'));
process.env.ROUTINES_FILE ??= 'off';
const { BotSession, newTurn } = await import('./session.ts');
type ToolCall = import('../../shared/protocol.ts').ToolCall;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const bot = { id: 'fred', name: 'Fred', role: '', folder: '.', model: 'default', tone: '', avatar: '', approval: 'never', machine: '', createdAt: '', updatedAt: '' } as never;
const none = () => undefined;
const progress: { id: string; summary?: string }[] = [];
const backgrounds: { id: string; description: string; summary?: string }[][] = [];
const contexts: [number, number | undefined][] = [];
const hooks = {
    context: (_s: unknown, tokens: number, max?: number) => { contexts.push([tokens, max]); }, started: none, delta: none, tool: none, toolResult: none, error: none, account: none, usage: none, discarded: none, done: none, state: none,
    background: (_s: unknown, tasks: { id: string; description: string; summary?: string }[]) => { backgrounds.push(tasks); },
    toolProgress: (_s: unknown, _t: unknown, call: ToolCall) => { progress.push({ id: call.id, summary: call.progress }); },
    approval: async () => ({ behavior: 'allow' as const, updatedInput: {} }),
    tools: () => ({}) as never,
};

type Inner = { beginTurn(t: unknown): void; handle(q: unknown, m: unknown): Promise<void>; next(): void; tools: ToolCall[] };
const fresh = () => {
    const s = new BotSession(bot, hooks as never);
    const inner = s as unknown as Inner;
    inner.next = () => undefined;
    return { s, inner };
};
const turn = (text: string) => newTurn({ chatId: 'fred', from: 'me', text, content: text });
const agentCall = { type: 'assistant', parent_tool_use_id: null, message: { usage: {}, content: [{ type: 'tool_use', id: 'tu1', name: 'Agent', input: { description: 'Check the login' } }] } };
const progressOf = (task: string, summary: string | undefined, toolUse?: string) => ({ type: 'system', subtype: 'task_progress', task_id: task, tool_use_id: toolUse, description: 'Check the login', usage: { total_tokens: 1, tool_uses: 1, duration_ms: 1 }, summary });

// Progress of a subagent the running turn started: onto its tool call, until the call's result
{
    const { inner } = fresh();
    inner.beginTurn(turn('Look at the login'));
    await inner.handle(null, agentCall);
    await inner.handle(null, progressOf('t1', 'Reading auth.ts', 'tu1'));
    check('progress reaches the tool call', progress.at(-1)?.id === 'tu1' && progress.at(-1)?.summary === 'Reading auth.ts', progress);
    await inner.handle(null, progressOf('t1', 'Reading auth.ts', 'tu1'));
    check('the same line twice goes out once', progress.length === 1, progress);
    await inner.handle(null, progressOf('t1', undefined, 'tu1'));
    check('a progress event without summary changes nothing', progress.length === 1, progress);
    await inner.handle(null, { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 'tu1', content: 'done' }] } });
    check('the result removes the progress line', inner.tools[0]?.progress === undefined, inner.tools[0]);
    await inner.handle(null, progressOf('t1', 'Late line', 'tu1'));
    check('no progress after the call ended', progress.length === 1, progress);
}

// Progress of a background task: its summary in the background list
{
    const { s, inner } = fresh();
    await inner.handle(null, { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'b1', description: 'Review the docs' }] });
    await inner.handle(null, progressOf('b1', 'Comparing README with the code'));
    check('background task carries its summary', backgrounds.at(-1)?.[0]?.summary === 'Comparing README with the code', backgrounds.at(-1));
    check('backgroundTasks names the summary', s.backgroundTasks[0]?.summary === 'Comparing README with the code', s.backgroundTasks);
    await inner.handle(null, { type: 'system', subtype: 'task_notification', task_id: 'b1' });
    check('a finished task leaves no summary behind', s.backgroundTasks.length === 0 && backgrounds.at(-1)?.length === 0, backgrounds.at(-1));
}

// The uuid of a message to the CLI follows from chat and entry: the app's rewind finds it from the entry alone
{
    const { turnUuid } = await import('./session.ts');
    const a = turnUuid('fred', 'abc123def456');
    check('turn uuid is a uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a), a);
    check('the same entry gives the same uuid', a === turnUuid('fred', 'abc123def456'));
    check('another chat gives another uuid', a !== turnUuid('fred~1a2b3c4d', 'abc123def456'));
    check('a turn of an entry carries its uuid', newTurn({ chatId: 'fred', from: 'me', text: 'x', content: 'x', entryId: 'abc123def456' }).id === a);
}

// Rewind: refused without a Claude session and while the bot works; with a process it asks that one
type Fake = { running: unknown; sessionId?: string; active: unknown };
{
    const { s, inner } = fresh();
    const r = await s.rewind('u', true);
    check('rewind without a session is refused', !r.canRewind && !!r.error, r);
    const f = s as unknown as Fake;
    f.sessionId = '11111111-2222-4333-8444-555555555555';
    inner.beginTurn(turn('Busy'));
    const busy = await s.rewind('u', true);
    check('rewind while the bot works is refused', !busy.canRewind && /work/.test(busy.error ?? ''), busy);
    f.active = null;
    const asked: unknown[] = [];
    f.running = { rewindFiles: async (uuid: string, o: unknown) => { asked.push([uuid, o]); return { canRewind: true, filesChanged: [path.resolve('.', 'src', 'a.ts')], insertions: 3, deletions: 1 }; }, close: () => { asked.push('closed'); } };
    (s as unknown as { bot: { folder: string } }).bot = { ...(bot as object), folder: path.resolve('.') } as never;
    const ok = await s.rewind('u1', true);
    check('rewind goes to the running process', JSON.stringify(asked[0]) === JSON.stringify(['u1', { dryRun: true }]), asked);
    check('rewind names the files relative to the folder', ok.canRewind && ok.files?.[0] === path.join('src', 'a.ts') && ok.insertions === 3, ok);
    check('the running process stays open', !asked.includes('closed'), asked);
}

// Context detail and MCP switches go to the running process; a switched-off server comes back off after a restart
{
    const { s } = fresh();
    check('no context detail without a process', (await s.contextDetail()) === null);
    const toggled: unknown[] = [];
    (s as unknown as Fake).running = {
        getContextUsage: async () => ({
            totalTokens: 30000, maxTokens: 200000,
            categories: [{ name: 'Free space', tokens: 170000, kind: 'free' }, { name: 'MCP tools', tokens: 9000, kind: 'used' }, { name: 'Messages', tokens: 21000, kind: 'used' }, { name: 'Empty', tokens: 0, kind: 'used' }],
            mcpTools: [{ name: 'mcp__playwright__click', serverName: 'playwright', tokens: 8000 }, { name: 'mcp__openfolk__x', serverName: 'openfolk', tokens: 1000 }],
        }),
        mcpServerStatus: async () => [{ name: 'playwright', status: 'connected' }, { name: 'openfolk', status: 'failed', error: 'gone' }],
        toggleMcpServer: async (name: string, on: boolean) => { toggled.push([name, on]); },
        close: () => undefined,
    };
    await s.toggleMcp('playwright', false);
    check('switching off goes to the process', JSON.stringify(toggled) === JSON.stringify([['playwright', false]]), toggled);
    const d = (await s.contextDetail())!;
    check('categories: used ones first, largest first, empty ones left out', d.categories.map((c) => c.name).join() === 'Messages,MCP tools,Free space', d.categories);
    check('servers carry their tokens', d.mcp.find((x) => x.name === 'playwright')?.tokens === 8000, d.mcp);
    check('a switched-off server is marked off', d.mcp.find((x) => x.name === 'playwright')?.off === true, d.mcp);
    check('a failed server carries its error', d.mcp.find((x) => x.name === 'openfolk')?.error === 'gone', d.mcp);
    const inner = s as unknown as Inner;
    toggled.length = 0;
    (s as unknown as { initReceived: boolean }).initReceived = false;
    await inner.handle((s as unknown as Fake).running, { type: 'system', subtype: 'init', model: 'm', session_id: 'x', claude_code_version: '2', apiKeySource: 'none' });
    check('a new process switches the server off again', JSON.stringify(toggled) === JSON.stringify([['playwright', false]]), toggled);
    s.restart();
    toggled.length = 0;
    (s as unknown as { initReceived: boolean }).initReceived = false;
    await inner.handle({ toggleMcpServer: async (name: string, on: boolean) => { toggled.push([name, on]); }, accountInfo: async () => ({}) }, { type: 'system', subtype: 'init', model: 'm', session_id: 'y', claude_code_version: '2', apiKeySource: 'none' });
    check('a new session starts with every server on', toggled.length === 0, toggled);
}

// After a compaction the context shrinks at once: the size the boundary names, else the one the process reports
{
    const { s, inner } = fresh();
    (s as unknown as { context: number; contextMax: number }).context = 150000;
    (s as unknown as { context: number; contextMax: number }).contextMax = 200000;
    contexts.length = 0;
    await inner.handle(null, { type: 'system', subtype: 'compact_boundary', compact_metadata: { trigger: 'manual', pre_tokens: 150000, post_tokens: 12000 } });
    check('the boundary\'s size goes out at once', JSON.stringify(contexts.at(-1)) === JSON.stringify([12000, 200000]), contexts);
    (s as unknown as Fake).running = { getContextUsage: async () => ({ totalTokens: 9000, maxTokens: 200000, categories: [] }), close: () => undefined };
    await inner.handle(null, { type: 'system', subtype: 'compact_boundary', compact_metadata: { trigger: 'auto', pre_tokens: 150000 } });
    await new Promise((r) => setTimeout(r, 10));
    check('without a size the process is asked', JSON.stringify(contexts.at(-1)) === JSON.stringify([9000, 200000]), contexts);
}

console.log(failures ?`${failures} test(s) failed` : 'all tests passed');
process.exit(failures ? 1 : 0);
