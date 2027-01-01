// Tests for a bot changing a bot's settings:  node local/src/bot-edit-tool.test.ts
// set_bot_settings saves harmless fields at once through the app's frames (bot_save, chat_effort, thrifty_mode,
// favorite, mute) with a line in the chat; the approval level, allowed tools, whom it may give jobs, replaced working
// instructions and the folder only after "Apply" on a card. Only its own bot and bots it reaches on this machine, never
// a bot of an admin's setup, never in a chat with a person. get_settings with bot shows a bot's settings.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-bot-edit-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-bot-edit-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-bot-edit-bot-'));
const other = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-bot-edit-other-'));
process.env.ALLOWED_ROOTS = [folder, other].join(';');
const bots = await import('./bots.ts');
const machine = await import('./machine-settings.ts');
const { readHistory } = await import('./history.ts');
const { BotManager } = await import('./agent.ts');
const { botTools, engineToolsFor, serverTools, DEFERRED_TOOLS } = await import('./bot-tools.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', model: 'default', tone: '', avatar: '', approval: 'risky' as const, machine: 'workstation' };
const me = bots.saveBot({ ...base, id: 'ada', name: 'Ada', folder });
bots.saveBot({ ...base, id: 'bob', name: 'Bob', folder, tone: 'Short answers.' });
bots.saveBot({ ...base, id: 'cid', name: 'Cid', folder });
bots.saveBot({ ...base, id: 'sup', name: 'Support', folder }, 'support');
// a bot of another machine, written as its machine would share it
bots.saveBots([...bots.loadBots(), { ...bots.loadBots().find((b) => b.id === 'cid')!, id: 'lap', name: 'Lap', machine: 'laptop', folder: 'D:/x' }]);

type Inner = { toolHost: unknown; updateAgents: (o: string[]) => void; approval: unknown };
const m = new BotManager(() => {}, () => {}) as unknown as Inner;
m.updateAgents(['workstation', 'laptop']);
const asked: { tool: string; input: Record<string, unknown> }[] = [];
let answer: { behavior: string; message?: string } = { behavior: 'deny', message: 'not now' };
m.approval = async (_s: unknown, _turn: unknown, tool: string, input: Record<string, unknown>) => { asked.push({ tool, input }); return answer; };

const s = { bot: me, currentTurn: { chatId: 'ada', from: 'user' } };
const tools = botTools(s as never, m.toolHost as never);
const run = async (name: string, args: Record<string, unknown>) => {
    const r = await tools.find((x) => x.name === name)!.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};
const call = (args: Record<string, unknown>) => run('set_bot_settings', args);
const bot = (id: string) => bots.loadBots().find((b) => b.id === id)!;

// ---- its own settings: at once, without a card
const r1 = await call({ model: 'sonnet', effort: 'low', thrifty: true, browser_tools: 'none' });
check('own model, effort, thrifty mode, browser tools: saved at once', !r1.error && asked.length === 0 && bot('ada').model === 'sonnet' && bot('ada').effort === 'low'
    && bot('ada').thrifty === true && bot('ada').browserTools === 'none', { r1, ada: bot('ada') });
check('… the chat says what was set', readHistory('ada').some((e) => e.role === 'event' && e.text.includes('Ada changed settings of Ada') && e.text.includes('model: sonnet')));
check('… the answer shows the settings now', r1.text.includes('"model":"sonnet"') && r1.text.includes('"thrifty":true'), r1.text);
const r2 = await call({ effort: '', thrifty: false });
check('"" gives the engine\'s effort back, thrifty off', !r2.error && bot('ada').effort === undefined && !bot('ada').thrifty, bot('ada'));

// ---- another bot it reaches: harmless fields at once, the rest stays
const r3 = await call({ bot: 'bob', name: 'Bobby', role: 'Docs', voice: 'male', favorite: true, muted: true });
check('another bot: profile, voice, favorite, mute at once', !r3.error && asked.length === 0 && bot('bob').name === 'Bobby' && bot('bob').role === 'Docs'
    && bot('bob').voice === 'male' && bot('bob').favorite === true && bot('bob').muted === true && bot('bob').tone === 'Short answers.', { r3, bob: bot('bob') });
const r3b = await call({ bot: 'bobby', role: 'Docs and tests' });
check('… found by its name too', !r3b.error && bot('bob').role === 'Docs and tests', r3b);

// ---- behind the card
const r4 = await call({ bot: 'bob', approval: 'never', model: 'haiku' });
check('approval level: a card naming the bot and what changes', asked.length === 1 && asked[0].tool === 'openfolk_settings_proposal'
    && /settings of Bobby/.test(String(asked[0].input.summary)) && String(asked[0].input.detail).includes('approval: never'), asked);
check('"Not now": nothing of the call saved', r4.error && /did not apply/.test(r4.text) && bot('bob').approval === 'risky' && bot('bob').model === 'default', { r4, bob: bot('bob') });
answer = { behavior: 'allow' };
const r5 = await call({ bot: 'bob', approval: 'never', model: 'haiku' });
check('"Apply": all of it saved', !r5.error && bot('bob').approval === 'never' && bot('bob').model === 'haiku', { r5, bob: bot('bob') });

asked.length = 0;
const r6 = await call({ bot: 'cid', tone: 'Be brief.' });
check('working instructions where there were none: at once', !r6.error && asked.length === 0 && bot('cid').tone === 'Be brief.', r6);
const r7 = await call({ bot: 'cid', tone: 'Be thorough.' });
check('… replacing them: a card', !r7.error && asked.length === 1 && bot('cid').tone === 'Be thorough.', r7);

asked.length = 0;
const r8 = await call({ bot: 'cid', can_message: ['Bobby', 'ada'] });
check('whom it may give jobs: names resolved, behind a card', !r8.error && asked.length === 1 && JSON.stringify(bot('cid').canMessage) === '["bob","ada"]', bot('cid').canMessage);
const r9 = await call({ bot: 'cid', can_message: null });
check('… null: every bot again', !r9.error && bot('cid').canMessage === undefined, bot('cid').canMessage);

const lists = bots.loadBots().map((b) => (b.id === 'cid' ? { ...b, allowedTools: ['mcp__a__x', 'mcp__b__y'] } : b));
bots.saveBots(lists);
const r10 = await call({ bot: 'cid', allowed_tools: ['mcp__a__x', 'mcp__new__z'] });
check('allowed tools: only come off the list', !r10.error && JSON.stringify(bot('cid').allowedTools) === '["mcp__a__x"]', bot('cid').allowedTools);

const r11 = await call({ bot: 'cid', folder: other });
check('folder: behind a card, saved', !r11.error && bot('cid').folder === other.replace(/\\/g, '/'), { r11, folder: bot('cid').folder });

asked.length = 0;
const r12 = await call({ own_folder_only: true });
check('own folder only on: at once, without a card', !r12.error && asked.length === 0 && bot('ada').ownFolderOnly === true && r12.text.includes('"own_folder_only":true'), { r12, ada: bot('ada') });
const r13 = await call({ own_folder_only: false });
check('… off again: behind a card, a bot does not lift its own fence', !r13.error && asked.length === 1 && bot('ada').ownFolderOnly === undefined, { r13, ada: bot('ada') });

// ---- the right in the documents folder: more behind a card, less at once; the folder itself on a card, checked
asked.length = 0;
const rd1 = await call({ documents: 'read' });
check('documents: reading behind a card', !rd1.error && asked.length === 1 && bot('ada').documents === 'read' && rd1.text.includes('"documents":"read"'), { rd1, asked });
answer = { behavior: 'deny', message: 'no' };
const rd2 = await call({ documents: 'write' });
check('… "Not now": the right stays', rd2.error && asked.length === 2 && bot('ada').documents === 'read', rd2);
const rd3 = await call({ documents: '' });
check('… taken away at once', !rd3.error && asked.length === 2 && bot('ada').documents === undefined, rd3);
answer = { behavior: 'allow' };
const cloud = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-bot-edit-cloud-')).replace(/\\/g, '/');
const rd4 = await run('set_settings', { machine: { documentsFolder: cloud } });
check('documents folder: behind a card, saved', !rd4.error && asked.length === 3 && machine.machineSettings().documentsFolder === cloud, { rd4, now: machine.machineSettings().documentsFolder });
const rd5 = await run('set_settings', { machine: { documentsFolder: os.homedir() } });
check('… the home folder is refused, the old one stays', rd5.error && machine.machineSettings().documentsFolder === cloud, rd5);
const rd6 = await run('set_settings', { machine: { documentsFolder: '' } });
check('… and taken off again', !rd6.error && machine.machineSettings().documentsFolder === '', rd6);
fs.rmdirSync(cloud);
asked.length = 1; // as before this block

// ---- approvals and questions from its jobs in its chat (Bot.gatherAsks): saved at once, stored only when on
const ga1 = await call({ bot: 'Ada', gather_asks: true });
check('gathering switched on: saved at once', !ga1.error && bot('ada').gatherAsks === true, { ga1, ada: bot('ada') });
const ga2 = await call({ bot: 'Ada', gather_asks: false });
check('… and off again: the field is gone', !ga2.error && bot('ada').gatherAsks === undefined, { ga2, ada: bot('ada') });

// ---- all skills of Claude Code instead of its own only (Bot.allSkills): saved at once, stored only when on
const rs1 = await call({ all_skills: true });
check('all skills switched on: saved at once', !rs1.error && bot('ada').allSkills === true, { rs1, ada: bot('ada') });
check('get_settings shows it', (await run('get_settings', { bot: 'ada' })).text.includes('"all_skills":true'));
const rs2 = await call({ all_skills: false });
check('… and off again: the field is gone', !rs2.error && bot('ada').allSkills === undefined, { rs2, ada: bot('ada') });
check('all_skills must be a switch', (await call({ all_skills: 'yes' })).error);
// ---- skills switched off for the bot (Bot.skillsOff, 2026-12-19): the whole list, at once
const so1 = await call({ skills_off: ['review', 'stripe:stripe-docs', 'review'] });
check('skills switched off: saved at once, sorted, each once', !so1.error && asked.length === 1 && (bot('ada').skillsOff ?? []).join() === 'review,stripe:stripe-docs', { so1, ada: bot('ada') });
check('get_settings shows them', (await run('get_settings', { bot: 'ada' })).text.includes('"skills_off":["review","stripe:stripe-docs"]'));
const so2 = await call({ skills_off: [] });
check('… an empty list: the field is gone', !so2.error && bot('ada').skillsOff === undefined, { so2, ada: bot('ada') });
check('skills_off must be a list of names', (await call({ skills_off: 'review' })).error && (await call({ skills_off: [''] })).error);

// ---- the claude.ai connectors it has (Bot.connectors, 2026-12-27): a further one behind a card, taking one away at once
const cards = asked.length;
const co1 = await call({ connectors: ['claude.ai Spotify', 'Google Drive'] });
check('connectors: behind a card, saved without the prefix', !co1.error && asked.length === cards + 1 && (bot('ada').connectors ?? []).join() === 'Google Drive,Spotify', { co1, ada: bot('ada') });
check('get_settings shows them', (await run('get_settings', { bot: 'ada' })).text.includes('"connectors":["Google Drive","Spotify"]'));
const co2 = await call({ connectors: ['Spotify'] });
check('… one taken away: at once', !co2.error && asked.length === cards + 1 && (bot('ada').connectors ?? []).join() === 'Spotify', { co2, ada: bot('ada') });
await call({ area: 'Music' });
check('… they stay when something else is saved', (bot('ada').connectors ?? []).join() === 'Spotify', bot('ada'));
const co3 = await call({ connectors: [] });
check('… none: the field is gone', !co3.error && bot('ada').connectors === undefined, { co3, ada: bot('ada') });
check('connectors must be a list of names', (await call({ connectors: 'Spotify' })).error && (await call({ connectors: [' '] })).error);

// ---- a smaller base load (wish of the user, 2026-12-12): the rare tools load on demand, the rest at once
const listed = serverTools(s as never, m.toolHost as never);
const loaded = (name: string) => (listed.find((x) => x.name === name)?._meta as Record<string, unknown> | undefined)?.['anthropic/alwaysLoad'] === true;
check('daily tools are there at once', ['message_bot', 'send_file', 'remember_fact', 'read_knowledge', 'search_history', 'ask_user', 'send_result'].every(loaded));
check('rare tools load on demand', ['set_bot_settings', 'set_settings', 'set_routine', 'vault_add', 'create_bot'].every((n) => listed.some((x) => x.name === n) && !loaded(n)));
check('every deferred name is a tool or one only some accounts have', [...DEFERRED_TOOLS].every((n) => listed.some((x) => x.name === n) || ['vault_store', 'hosting_targets', 'hosting_target_add', 'set_cloud_agent', 'list_missions'].includes(n)), [...DEFERRED_TOOLS].filter((n) => !listed.some((x) => x.name === n)));
check('the other engines get every tool as before', engineToolsFor(s as never, m.toolHost as never).length === listed.length);

// ---- refused, nothing changes
asked.length = 0;
const stamp = JSON.stringify(bots.loadBots());
machine.saveMachineSettings({ disabledEngines: ['codex'] });
const engine = engineToolsFor(s as never, m.toolHost as never).find((x) => x.name === 'set_bot_settings')!;
for (const [what, args] of [
    ['a bot of an admin\'s setup', { bot: 'sup', name: 'X' }],
    ['a bot of another machine', { bot: 'lap', name: 'X' }],
    ['a bot that does not exist', { bot: 'nobody', name: 'X' }],
    ['an engine switched off here', { model: 'codex' }],
    ['an unknown field', { avatar: 'x' }],
    ['a wrong value', { approval: 'sometimes' }],
    ['an unknown bot to give jobs', { bot: 'cid', can_message: ['nobody'] }],
    ['nothing to change', { model: 'sonnet' }],
] as const) {
    const r = await engine.run(args as never);
    check(`refused: ${what}`, r.error === true && JSON.stringify(bots.loadBots()) === stamp && asked.length === 0, r);
}

// a bot it may not give jobs
const limited = bots.loadBots().map((b) => (b.id === 'ada' ? { ...b, canMessage: ['cid'] } : b));
bots.saveBots(limited);
s.bot = bot('ada');
const rl = await call({ bot: 'bob', name: 'Nope' });
check('refused: a bot it may not give jobs', rl.error && bot('bob').name === 'Bobby', rl);

const person = botTools({ bot: me, currentTurn: { chatId: 'p:someone', from: 'user' } } as never, m.toolHost as never).find((x) => x.name === 'set_bot_settings')!;
const rp = await person.handler({ name: 'Eve' } as never, undefined);
check('refused in a chat with a person', rp.isError === true && bot('ada').name === 'Ada', rp);

// ---- get_settings
const g1 = await run('get_settings', {});
check('get_settings names its own bot settings', g1.text.includes('Your own bot settings') && g1.text.includes('"bot":"ada"'), g1.text);
const g2 = await run('get_settings', { bot: 'cid' });
check('get_settings with bot: that bot\'s settings', !g2.error && g2.text.includes('"name":"Cid"') && g2.text.includes('"tone":"Be thorough."'), g2.text);
const g3 = await run('get_settings', { bot: 'bob' });
check('… not of a bot it does not reach', g3.error, g3.text);

for (const d of [process.env.DATA_DIR!, process.env.CLAUDE_CONFIG_DIR!, folder, other]) {
    try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch { /* still in use */ }
}
if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
