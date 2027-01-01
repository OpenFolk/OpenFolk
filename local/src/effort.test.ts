// Tests for the thinking effort per chat:  node local/src/effort.test.ts
// Token management, 2026-12-10: a chat chooses a level of its model or the engine's own; the lists name the level a chat
// without one really runs at (Claude's settings, else the model's own as a turn's hooks showed it; Codex's config.toml,
// else the model's default), so the app never shows a bare "default".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-effort-'));
process.env.ROUTINES_FILE ??= 'off';
const claudeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-effort-claude-'));
process.env.CLAUDE_CONFIG_DIR = claudeDir;
process.env.MACHINE_NAME = 'workstation';
delete process.env.CLAUDE_CODE_EFFORT_LEVEL;
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const ed = await import('./engine-default.ts');
const { checkClientFrame } = await import('./frames.ts');
const { BotManager } = await import('./agent.ts');
const { readJson, writeJson } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};
const settings = (s: unknown) => fs.writeFileSync(path.join(claudeDir, 'settings.json'), JSON.stringify(s));

// ---- Claude's settings
check('no settings: none', ed.claudeSettingsEffort(['opus'], {}, claudeDir) === undefined);
settings({ effortLevel: 'high' });
check('effortLevel of the settings', ed.claudeSettingsEffort(['opus'], {}, claudeDir) === 'high');
settings({ effortLevel: 'high', modelSettings: { 'claude-opus-5-5': { effortLevel: 'low' } } });
check('per model, by its resolved id', ed.claudeSettingsEffort(['opus', 'claude-opus-5-5'], {}, claudeDir) === 'low' && ed.claudeSettingsEffort(['sonnet', 'claude-sonnet-5-5'], {}, claudeDir) === 'high');
check('the environment first', ed.claudeSettingsEffort(['opus', 'claude-opus-5-5'], { CLAUDE_CODE_EFFORT_LEVEL: 'max' }, claudeDir) === 'max');
settings({ effortLevel: 'max', maxEffortLevel: 'medium' });
check('capped by maxEffortLevel', ed.claudeSettingsEffort(['opus'], {}, claudeDir) === 'medium');
settings({ effortLevel: 'banana' });
check('an unknown value counts as none', ed.claudeSettingsEffort(['opus'], {}, claudeDir) === undefined);
fs.writeFileSync(path.join(claudeDir, 'settings.json'), '{ broken');
check('a broken file counts as none', ed.claudeSettingsEffort(['opus'], {}, claudeDir) === undefined);
fs.rmSync(path.join(claudeDir, 'settings.json'));

// ---- the model's own, as seen
check('nothing seen yet', ed.seenEffort('claude-sonnet-5-5') === undefined);
check('noted once', ed.noteSeenEffort('claude-sonnet-5-5', 'medium') && !ed.noteSeenEffort('claude-sonnet-5-5', 'medium') && ed.seenEffort('claude-sonnet-5-5') === 'medium');
check('an unknown level is not noted', !ed.noteSeenEffort('claude-sonnet-5-5', 'loud') && ed.seenEffort('claude-sonnet-5-5') === 'medium');
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
const list = [
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet' },
    { value: 'haiku', resolvedModel: 'claude-haiku-4-5', displayName: 'Haiku' },
];
let withE = ed.withClaudeEfforts(list, { opus: [...LEVELS], sonnet: [...LEVELS] }, {}, claudeDir);
check('the list: levels where the model takes them, the seen level, none where not known', JSON.stringify(withE.map((m) => [m.value, m.efforts?.length ?? 0, m.effort ?? ''])) === '[["opus",5,""],["sonnet",5,"medium"],["haiku",0,""]]', withE);
settings({ effortLevel: 'xhigh' });
withE = ed.withClaudeEfforts(list, { opus: [...LEVELS], sonnet: [...LEVELS] }, {}, claudeDir);
check('the settings before the seen one', withE[0].effort === 'xhigh' && withE[1].effort === 'xhigh', withE);
fs.rmSync(path.join(claudeDir, 'settings.json'));

// ---- Codex
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-effort-codex-'));
check('no config.toml: none', ed.codexConfigEffort(home) === undefined);
fs.writeFileSync(path.join(home, 'config.toml'), 'model = "gpt-6"\nmodel_reasoning_effort = "high"\n\n[profiles.x]\nmodel_reasoning_effort = "low"\n');
check('config.toml at the top level', ed.codexConfigEffort(home) === 'high');
fs.writeFileSync(path.join(home, 'config.toml'), '[profiles.x]\nmodel_reasoning_effort = "low"\n');
check('… not that of a table', ed.codexConfigEffort(home) === undefined);
check('the list\'s levels as objects or strings', ed.codexEfforts([{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'high' }, 'minimal', { reasoningEffort: 'loud' }]).join() === 'low,high,minimal' && ed.codexEfforts(undefined).length === 0);

// ---- per chat
const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' });
const conv = { id: bots.createConversation('ada').split('~')[1] };
let b = bots.setEffort('ada', 'low');
check('the main chat\'s effort', bots.effortOf(b, 'ada') === 'low' && bots.effortOf(b, `ada~${conv.id}`) === undefined);
b = bots.setEffort(`ada~${conv.id}`, 'max');
check('a conversation\'s own', bots.effortOf(b, `ada~${conv.id}`) === 'max' && bots.effortOf(b, 'ada') === 'low');
b = bots.saveBot({ ...base, id: 'ada', name: 'Ada renamed', model: 'opus' });
check('editing the bot keeps it', bots.effortOf(b, 'ada') === 'low', b.effort);
b = bots.setEffort('ada', '');
check('"" = the engine\'s own again', bots.effortOf(b, 'ada') === undefined && !('effort' in bots.findBot('ada')!));
check('frame chat_effort: a level or "" passes, others not', checkClientFrame({ type: 'chat_effort', chatId: 'ada', effort: 'xhigh' }).ok
    && checkClientFrame({ type: 'chat_effort', chatId: 'ada', effort: '' }).ok && !checkClientFrame({ type: 'chat_effort', chatId: 'ada', effort: 'loud' }).ok);

// ---- the backend notes a level a turn ran at and passes the list on at once
type Inner = { effortSeen: (s: unknown, model: string, level: string) => void; send: (f: Record<string, unknown>) => void };
const m = new BotManager(() => undefined) as unknown as Inner;
const sent: Record<string, unknown>[] = [];
m.send = (f) => { if (f.type === 'models') sent.push(f); };
writeJson('models.json', [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default', efforts: [...LEVELS] },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus', efforts: [...LEVELS] },
    { value: 'haiku', resolvedModel: 'claude-haiku-4-5', displayName: 'Haiku' },
]);
m.effortSeen(null, 'claude-opus-5-5', 'high');
const after = readJson<{ value: string; effort?: string }[]>('models.json', []);
check('a level seen: every entry of the model names it, the browsers get the list', after[0].effort === 'high' && after[1].effort === 'high' && after[2].effort === undefined && sent.length === 1, after);
m.effortSeen(null, 'claude-opus-5-5', 'high');
check('the same again: nothing sent', sent.length === 1);
settings({ effortLevel: 'low' });
m.effortSeen(null, 'claude-opus-5-5', 'low');
check('with a level in the settings: not noted as the model\'s own', ed.seenEffort('claude-opus-5-5') === 'high' && sent.length === 1);
fs.rmSync(path.join(claudeDir, 'settings.json'));

// ---- a session on 'default' says which model it runs on: that one counts for its chat until the settings change
type Seen = { defaultModelSeen: (s: unknown, model: string) => void; folderDefaultModels: () => Record<string, string>; sendBots: () => void };
const sm = m as unknown as Seen;
let botsSent = 0;
sm.sendBots = () => { botsSent++; };
const session = { key: `ada~${conv.id}`, bot: bots.findBot('ada') };
sm.defaultModelSeen(session, 'claude-opus-5-5');
check('the model the settings let expect: nothing to say', botsSent === 0 && !Object.keys(sm.folderDefaultModels()).length, sm.folderDefaultModels());
sm.defaultModelSeen(session, 'claude-fable-5-2');
sm.defaultModelSeen(session, 'claude-fable-5-2');
check('another one: named for this chat, sent once', botsSent === 1 && JSON.stringify(sm.folderDefaultModels()) === JSON.stringify({ [session.key]: 'claude-fable-5-2' }), sm.folderDefaultModels());
settings({ model: 'haiku' });
check('the settings changed since: no longer', !Object.keys(sm.folderDefaultModels()).length, sm.folderDefaultModels());
fs.rmSync(path.join(claudeDir, 'settings.json'));
sm.defaultModelSeen(session, 'claude-opus-5-5');
check('back on the expected one: gone', botsSent === 2 && !Object.keys(sm.folderDefaultModels()).length, sm.folderDefaultModels());

// The default effort of the setup (2026-12-10): written into the engines' own settings, the other keys stay
fs.writeFileSync(path.join(claudeDir, 'settings.json'), JSON.stringify({ model: 'opus', theme: 'dark' }));
ed.setClaudeSettingsEffort('high', claudeDir);
let written = JSON.parse(fs.readFileSync(path.join(claudeDir, 'settings.json'), 'utf8'));
check('setup: effortLevel into Claude’s settings, the rest stays', written.effortLevel === 'high' && written.model === 'opus' && written.theme === 'dark', written);
check('setup: read back from the settings only', ed.claudeSettingsEffortLevel(claudeDir) === 'high');
ed.setClaudeSettingsEffort('', claudeDir);
written = JSON.parse(fs.readFileSync(path.join(claudeDir, 'settings.json'), 'utf8'));
check('setup: removed again', !('effortLevel' in written) && written.model === 'opus' && ed.claudeSettingsEffortLevel(claudeDir) === undefined, written);
fs.rmSync(path.join(claudeDir, 'settings.json'));
const codexDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-effort-codex-'));
fs.writeFileSync(path.join(codexDir, 'config.toml'), 'model = "gpt-5"\r\n\r\n[mcp_servers.x]\r\nmodel_reasoning_effort = "low"\r\n');
ed.setCodexConfigEffort(codexDir, 'high');
let toml = fs.readFileSync(path.join(codexDir, 'config.toml'), 'utf8');
check('setup: Codex at the top level, the table untouched, CRLF kept', toml.startsWith('model_reasoning_effort = "high"\r\nmodel = "gpt-5"') && toml.includes('[mcp_servers.x]\r\nmodel_reasoning_effort = "low"') && ed.codexConfigEffort(codexDir) === 'high', toml);
ed.setCodexConfigEffort(codexDir, 'medium');
check('setup: Codex replaced in place', ed.codexConfigEffort(codexDir) === 'medium' && fs.readFileSync(path.join(codexDir, 'config.toml'), 'utf8').split('model_reasoning_effort').length === 3);
ed.setCodexConfigEffort(codexDir, '');
toml = fs.readFileSync(path.join(codexDir, 'config.toml'), 'utf8');
check('setup: Codex removed, the table’s line stays', ed.codexConfigEffort(codexDir) === undefined && toml.includes('[mcp_servers.x]\r\nmodel_reasoning_effort = "low"'), toml);
check('the frame: a level or ""', checkClientFrame({ type: 'engine_default_effort', engine: 'codex', effort: '' }).ok && checkClientFrame({ type: 'engine_default_effort', engine: 'claude', effort: 'max' }).ok && !checkClientFrame({ type: 'engine_default_effort', engine: 'claude', effort: 'huge' }).ok);

if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
console.log('all ok');
process.exit(0);
