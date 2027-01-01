// Tests for the models a bot is set to and really runs on:  node local/src/model-status.test.ts
// The setting resolved with this machine's list, what the engines report (Claude's messages, a fallback after a refusal,
// Codex's reroute, an ACP agent's option), "unknown" wherever nobody said it, and get_settings showing both.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const temp = (n: string) => fs.mkdtempSync(path.join(os.tmpdir(), `openfolk-model-status-${n}-`));
const folder = temp('folder');
Object.assign(process.env, { DATA_DIR: temp('data'), ROUTINES_FILE: 'off', CLAUDE_CONFIG_DIR: temp('claude'), MACHINE_NAME: 'desk', ALLOWED_ROOTS: folder });
delete process.env.ANTHROPIC_MODEL;
const bots = await import('./bots.ts');
const { writeJson } = await import('./store.ts');
const { BotManager } = await import('./agent.ts');
const { BotSession } = await import('./session.ts');
const { CodexRun } = await import('./codex.ts');
const { botTools } = await import('./bot-tools.ts');
const { configuredModel, ranView } = await import('./model-status.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const list = [
    { value: 'default', resolvedModel: 'claude-opus-5-6', displayName: 'Default' }, { value: 'opus', resolvedModel: 'claude-opus-5-6', displayName: 'Opus 5.6' },
    { value: 'fable', resolvedModel: 'claude-fable-5-2', displayName: 'Fable 5.2' }, { value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku 5.5' },
    { value: 'codex', resolvedModel: 'codex:gpt-6.1-sol', displayName: 'Codex' }, { value: 'codex:gpt-6.1-sol', resolvedModel: 'codex:gpt-6.1-sol', displayName: 'GPT-6.1-Sol (Codex)' },
];

// ---- the setting
const set = (model: string, here = true, l = list) => configuredModel(model, folder, l, here, true);
check('an alias: provider, name and id', JSON.stringify(set('fable')) === JSON.stringify({ provider: 'Anthropic (Claude Code)', setting: 'fable', id: 'claude-fable-5-2', name: 'Claude Fable 5.2' }), set('fable'));
check('"default" is the model behind it', set('default').id === 'claude-opus-5-6', set('default'));
check('plain Codex: its default', set('codex').id === 'gpt-6.1-sol' && set('codex').provider === 'OpenAI (Codex)' && set('codex').name === 'GPT-6.1 Sol', set('codex'));
check('a full id not in the list: the id, no name', set('claude-sonnet-5-6').id === 'claude-sonnet-5-6' && !set('claude-sonnet-5-6').name, set('claude-sonnet-5-6'));
check('an alias without a list: unknown', !set('fable', true, []).id && !set('codex', true, []).id && !set('default', true, []).id);
check('an alias on another machine: unknown, a full id is not', !set('opus', false).id && set('codex:gpt-6.1-sol', false).id === 'gpt-6.1-sol');

// ---- what ran
check('the dated id is the same model', !ranView({ engine: 'claude', id: 'claude-haiku-5-5-20261001' }, set('haiku'), list)?.differs);
check('another one is marked', ranView({ engine: 'claude', id: 'claude-opus-5-6' }, set('fable'), list)?.differs === true);
check('an agent that picks by itself: unknown', ranView({ engine: 'cursor', id: 'auto' }, set('cursor'), list) === null);

// ---- Claude's messages
writeJson('models.json', list);
const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'desk' };
bots.saveBot({ ...base, id: 'chief', name: 'Charlotte', model: 'fable' });
bots.saveBot({ ...base, id: 'cody', name: 'Cody', model: 'codex' });
const hooks = new Proxy({}, { get: () => () => undefined }) as never;
const s = new BotSession(bots.findBot('chief')!, hooks);
type Ran = { engine: string; id: string; insteadOf?: string } | null;
const ran = () => (s as unknown as { ran: Ran }).ran;
const feed = (x: Record<string, unknown>) => (s as unknown as { handle(q: unknown, m: unknown): Promise<void> }).handle({ accountInfo: async () => ({}) }, x);
const says = (model: string, parent: string | null = null) => feed({ type: 'assistant', parent_tool_use_id: parent, message: { model, content: [], usage: {} } });
check('nothing said yet: unknown', ran() === null);
await says('claude-fable-5-2');
check('the message\'s own model', ran()?.id === 'claude-fable-5-2' && ran()?.engine === 'claude', ran());
await says('claude-haiku-5-5', 'tool-1');
await says('<synthetic>');
check('a subagent and the CLI\'s own texts do not count', ran()?.id === 'claude-fable-5-2', ran());
const fallback = (scope: string) => feed({ type: 'system', subtype: 'model_refusal_fallback', scope, original_model: 'claude-fable-5-2', fallback_model: 'claude-opus-5-6' });
await fallback('local');
check('a subagent\'s fallback does not count either', ran()?.id === 'claude-fable-5-2', ran());
await fallback('session');
await says('claude-opus-5-6');
check('a fallback of the session, kept over its next answers', ran()?.id === 'claude-opus-5-6' && ran()?.insteadOf === 'claude-fable-5-2', ran());

// ---- get_settings
const m = new BotManager(() => undefined) as unknown as { toolHost: unknown; sessions: Map<string, unknown> };
m.sessions.set('chief', s);
const tools = botTools({ bot: bots.findBot('chief'), currentTurn: { chatId: 'chief', from: 'me' } } as never, m.toolHost as never);
const settings = async (bot?: string) => ((await tools.find((x) => x.name === 'get_settings')!.handler({ bot } as never, undefined)).content[0] as { text: string }).text;
const models = (text: string) => JSON.parse(text.slice(text.lastIndexOf('{"configured"'))) as { configured: Record<string, string>; chats: { really_used: unknown }[] };
let got = models(await settings('chief'));
check('get_settings: the setting and the fallback apart', got.configured.id === 'claude-fable-5-2' && JSON.stringify(got.chats[0].really_used) === JSON.stringify({ provider: 'Anthropic (Claude Code)', name: 'Claude Opus 5.6', id: 'claude-opus-5-6', fallback_from: 'claude-fable-5-2', differs_from_configured: true }), got);
check('… and for the bot itself without naming one', models(await settings()).configured.id === 'claude-fable-5-2');
got = models(await settings('cody'));
check('… a Codex bot, no chat run yet', got.configured.provider === 'OpenAI (Codex)' && got.configured.id === 'gpt-6.1-sol' && got.chats.length === 0, got);
writeJson('models.json', []);
check('… "unknown" in words', models(await settings('cody')).configured.id === 'unknown');
await s.switchModel();
check('a change of model: unknown until the next answer', ran() === null);

// ---- Codex's notifications
const told: string[][] = [];
const run = new CodexRun({ model: (...x: string[]) => { told.push(x); } } as never) as unknown as { notification(m: string, p: unknown): void };
run.notification('thread/settings/updated', { threadSettings: { model: 'gpt-6.1-sol' } });
run.notification('model/rerouted', { fromModel: 'gpt-6.1-sol', toModel: 'gpt-5.5' });
run.notification('turn/started', { turn: { id: 't2' } });
check('Codex: a turn moved to another model, the next one back', JSON.stringify(told) === '[["gpt-6.1-sol"],["gpt-5.5","gpt-6.1-sol"],["gpt-6.1-sol"]]', told);

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
