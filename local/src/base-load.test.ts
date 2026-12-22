// Tests for a bot's base load (base-load.ts):  node local/src/base-load.test.ts
// The measurement kept per bot, the prompt's parts in characters, MEMORY.md as far as Claude Code reads it, the folder's
// MCP servers, the manager's hook, and that a deleted bot leaves nothing behind.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-base-tree-'));
const claudeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-base-claude-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-base-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
process.env.CLAUDE_CONFIG_DIR = claudeDir;
process.env.ALLOWED_ROOTS = tree;
process.env.MACHINE_NAME = 'desk';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const bots = await import('./bots.ts');
const b = await import('./base-load.ts');
const k = await import('./knowledge.ts');
const { BotManager } = await import('./agent.ts');

const folder = path.join(tree, 'shop');
fs.mkdirSync(folder, { recursive: true });
const base = { role: '', model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'desk' };
const shop = bots.saveBot({ ...base, id: '', name: 'Shop', folder, tone: 'Answer in short sentences.' });

// ---- the measurement
b.recordBaseLoad(shop.id, 0, 'opus');
check('nothing kept for no tokens', b.measuredBaseLoad(shop.id) === undefined);
b.recordBaseLoad(shop.id, 21_000, 'opus', new Date('2026-12-10T09:00:00Z'));
b.recordBaseLoad(shop.id, 18_500, 'sonnet', new Date('2026-12-10T10:00:00Z'));
check('the latest measurement, not a sum', JSON.stringify(b.measuredBaseLoad(shop.id)) === '{"tokens":18500,"at":"2026-12-10T10:00:00.000Z","model":"sonnet"}', b.measuredBaseLoad(shop.id));
// the skill list's lines in tokens, kept with the measurement (2026-12-19); a new measurement starts without them
b.recordBaseSkills(shop.id, { deploy: 40, 'stripe:stripe-docs': 55 });
check('skill tokens kept with the measurement', b.measuredBaseLoad(shop.id)?.skills?.deploy === 40 && b.measuredBaseLoad(shop.id)?.tokens === 18_500, b.measuredBaseLoad(shop.id));
b.recordBaseSkills('nobody', { deploy: 1 });
check('no measurement, nothing kept', b.measuredBaseLoad('nobody') === undefined);
b.recordBaseLoad(shop.id, 18_500, 'sonnet', new Date('2026-12-10T10:00:00Z'));
check('a fresh measurement drops the old skill tokens', b.measuredBaseLoad(shop.id)?.skills === undefined);
// the instruction files Claude Code really loaded, counted (2026-12-21): kept with the measurement, empty ones left out
b.recordBaseMemory(shop.id, [{ path: 'C:\\www\\CLAUDE.md', type: 'Project', tokens: 8000.4 }, { path: 'x', type: 'Project', tokens: 0 }, { path: 'M', type: 'AutoMem', tokens: 809 }]);
check('memory files kept, rounded, empty ones left out', JSON.stringify(b.measuredBaseLoad(shop.id)?.memoryFiles) === '[{"path":"C:\\\\www\\\\CLAUDE.md","type":"Project","tokens":8000},{"path":"M","type":"AutoMem","tokens":809}]', b.measuredBaseLoad(shop.id));
b.recordBaseMemory(shop.id, Array.from({ length: 50 }, (_, i) => ({ path: `f${i}`, type: 'Project', tokens: 10 })));
check('at most MEMORY_FILES_MAX files', b.measuredBaseLoad(shop.id)?.memoryFiles?.length === b.MEMORY_FILES_MAX);
b.recordBaseMemory(shop.id, []);
check('none reported: none kept', b.measuredBaseLoad(shop.id)?.memoryFiles === undefined && b.measuredBaseLoad(shop.id)?.tokens === 18_500);
b.recordBaseMemory('nobody', [{ path: 'a', type: 'Project', tokens: 1 }]);
check('memory files without a measurement: nothing kept', b.measuredBaseLoad('nobody') === undefined);
b.recordBaseMemory(shop.id, [{ path: 'a', type: 'Project', tokens: 5 }]);
b.recordBaseLoad(shop.id, 18_500, 'sonnet', new Date('2026-12-10T10:00:00Z'));
check('a fresh measurement drops the old memory files', b.measuredBaseLoad(shop.id)?.memoryFiles === undefined);

// ---- the parts
const before = b.promptParts(bots.findBot(shop.id)!);
check('OpenFolk\'s own lines, the rules and the instructions counted', (before.openfolk ?? 0) > 500 && (before.rules ?? 0) > 0 && before.tone === 'Answer in short sentences.'.length, before);
// CLAUDE.md files of the folders above the temp folder (a home's .claude) may count: Claude Code reads them as well
check('no knowledge, no memory: left out', !('knowledge' in before) && !('memory' in before), before);

k.saveFact({ scope: 'bot', key: shop.id }, { name: 'deploy', type: 'project', description: 'How the shop deploys', text: 'Via git.' }, '2026-12-01T00:00:00.000Z');
fs.writeFileSync(path.join(folder, 'CLAUDE.md'), 'Read AGENTS.md first.\n@AGENTS.md\n');
fs.writeFileSync(path.join(folder, 'AGENTS.md'), 'x'.repeat(3000));
const memory = path.join(b.claudeProjectDir(folder, claudeDir), 'memory');
fs.mkdirSync(memory, { recursive: true });
fs.writeFileSync(path.join(memory, 'MEMORY.md'), Array.from({ length: 300 }, (_, i) => `- line ${i}`).join('\n'));
const after = b.promptParts(bots.findBot(shop.id)!);
check('the knowledge index counted', (after.knowledge ?? 0) > 0 && (after.openfolk ?? 0) === (before.openfolk ?? 0), after);
check('CLAUDE.md with its import', (after.instructions ?? 0) - (before.instructions ?? 0) > 3000, after);
check('MEMORY.md only as far as Claude Code reads it', after.memory === Array.from({ length: b.MEMORY_LINES }, (_, i) => `- line ${i}`).join('\n').length, after);
// on Claude MEMORY.md is its own part, not counted in the instructions a second time (2026-12-21)
const codexParts = b.promptParts({ ...bots.findBot(shop.id)!, model: 'codex:gpt-5.5' }, 'codex');
check('Claude: the notes\' index not in the instructions; Codex gets it there', (codexParts.instructions ?? 0) - (after.instructions ?? 0) > (after.memory ?? 0) / 2, { codexParts, after });
const claudePreview = b.promptPreview(bots.findBot(shop.id)!, 'claude');
check('the preview names MEMORY.md once on Claude', claudePreview.filter((p) => p.text.includes('- line 7')).length === 1, claudePreview.map((p) => p.part));
check('the project folder as Claude Code names it', path.basename(b.claudeProjectDir('C:\\www\\apps\\openfolk', claudeDir)) === 'C--www-apps-openfolk' || process.platform !== 'win32');
const codex = b.promptParts({ ...bots.findBot(shop.id)!, model: 'codex:gpt-5.5' }, 'codex');
check('no Claude memory for another engine', !('memory' in codex) && (codex.instructions ?? 0) > 3000, codex);

// ---- servers
fs.writeFileSync(path.join(folder, '.mcp.json'), JSON.stringify({ mcpServers: { shopify: {}, openfolk: {} } }));
const load = b.baseLoadOf(bots.findBot(shop.id)!, ['playwright', 'chrome-devtools']);
check('servers: OpenFolk, the browser, the folder\'s, each once', JSON.stringify(load.servers) === '["openfolk","playwright","chrome-devtools","shopify"]', load.servers);
check('the measurement goes along', load.measured?.tokens === 18_500 && load.engine === 'claude', load);
fs.writeFileSync(path.join(folder, '.mcp.json'), '{ not json');
check('a broken .mcp.json: no servers of the folder', JSON.stringify(b.folderServers(folder)) === '[]');

// ---- the browser tools per bot (B2)
const saved = bots.saveBot({ ...bots.findBot(shop.id)!, browserTools: 'none' });
check('saved with the bot', saved.browserTools === 'none');
check('an edit without the field leaves it', bots.saveBot({ ...bots.findBot(shop.id)!, browserTools: undefined }).browserTools === 'none');
check('an empty choice gives it back to the machine', bots.saveBot({ ...bots.findBot(shop.id)!, browserTools: '' }).browserTools === undefined);
check('set alone, the rest stays', bots.setBrowserTools(shop.id, 'playwright').browserTools === 'playwright' && bots.findBot(shop.id)!.tone === 'Answer in short sentences.');
check('set alone back to the machine', bots.setBrowserTools(shop.id, '').browserTools === undefined);
const noBrowser = b.promptParts({ ...bots.findBot(shop.id)!, browserTools: 'none' }, 'claude', false);
const withBrowser = b.promptParts(bots.findBot(shop.id)!, 'claude', true);
check('without browser tools no paragraph about them', (withBrowser.openfolk ?? 0) > (noBrowser.openfolk ?? 0), { withBrowser: withBrowser.openfolk, noBrowser: noBrowser.openfolk });

// ---- the manager's hook
type Stub = { bot: { id: string }; key: string; turnChat: () => string | undefined };
type Inner = { baseLoad: (s: Stub, tokens: number, model: string, max?: number) => void };
const m = new BotManager(() => undefined) as unknown as Inner;
const { readHistory } = await import('./history.ts');
m.baseLoad({ bot: { id: 'other' }, key: 'other', turnChat: () => 'other' }, 9000, 'default');
check('the hook keeps the measurement', b.measuredBaseLoad('other')?.tokens === 9000);
// a small line in the chat of the new session (wish of the user, 2026-12-11)
const line = readHistory('other').at(-1);
check('a line in the chat: the tokens loaded, as a figure and as text', line?.role === 'event' && line.baseLoad === 9000 && /9[.,]000/.test(line.text), line);
m.baseLoad({ bot: bots.findBot(shop.id)!, key: shop.id, turnChat: () => shop.id }, 12_000, 'default', 200_000);
const listed = readHistory(shop.id).at(-1);
check('with the window and what went in: the parts and the servers (wish of the user, 2026-12-14)', listed?.baseMax === 200_000
    && (listed.baseOf?.parts.openfolk ?? 0) > 0 && listed.baseOf?.servers.includes('openfolk') === true, listed);
m.baseLoad({ bot: { id: 'other' }, key: 'other', turnChat: () => 'g:team' }, 8000, 'default');
const runKey = bots.freshKey('other', 'x');
m.baseLoad({ bot: { id: 'other' }, key: runKey, turnChat: () => runKey }, 7000, 'default');
check('no line for a group turn or a routine\'s own run', readHistory('other').filter((e) => e.baseLoad).length === 1
    && readHistory('g:team').length === 0 && readHistory(runKey).length === 0);
// after a compaction: before → after in the chat (wish of the user, 2026-12-15)
const mc = m as unknown as { compacted: (s: Stub, before: number, after: number, auto: boolean) => void };
mc.compacted({ bot: { id: 'other' }, key: 'other', turnChat: () => 'other' }, 142_000, 38_000, false);
const packed = readHistory('other').at(-1);
check('a line after compacting: before and after', packed?.role === 'event' && /142[.,]000/.test(packed.text) && /38[.,]000/.test(packed.text), packed);
mc.compacted({ bot: { id: 'other' }, key: 'other', turnChat: () => 'g:team' }, 90_000, 20_000, true);
check('no compaction line in a group', readHistory('g:team').length === 0);
b.forgetBaseLoad('other');
check('a deleted bot leaves no measurement', b.measuredBaseLoad('other') === undefined && b.measuredBaseLoad(shop.id) !== undefined);

// ---- the preview of what the bot gets (wish of the user, 2026-12-10)
fs.writeFileSync(path.join(folder, 'CLAUDE.md'), 'Use pnpm in this shop.');
const memDir = path.join(b.claudeProjectDir(folder, claudeDir), 'memory');
fs.mkdirSync(memDir, { recursive: true });
fs.writeFileSync(path.join(memDir, 'MEMORY.md'), Array.from({ length: 250 }, (_, i) => `line ${i + 1}`).join('\n'));
const preview = b.promptPreview(bots.findBot(shop.id)!);
const part = (p: string) => preview.find((x) => x.part === p)?.text ?? '';
check("preview: OpenFolk's part with the name, the instructions and the house rules", part('openfolk').includes('Shop') && part('openfolk').includes('Answer in short sentences.'), part('openfolk').slice(0, 200));
check("preview: the folder's CLAUDE.md", part('instructions').includes('Use pnpm in this shop.'));
check('preview: MEMORY.md as far as Claude Code reads it', part('memory').includes('line 200') && !part('memory').includes('line 201'));
check('preview: on Codex no MEMORY.md', !b.promptPreview(bots.findBot(shop.id)!, 'codex').some((x) => x.part === 'memory'));

console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
