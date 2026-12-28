// Tests for an account without the right to manage bots:  node local/src/manage-bots.test.ts
// An admin takes it away on the relay (RelayAccount.manageBots); the backend then refuses every way to create, copy,
// change or delete a bot: the app's frames, the bots' own tools and a mission's new team members. Chatting goes on.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-manage-bots-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-manage-bots-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = '';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-manage-bots-bot-'));
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { setPeople, mayManageBots } = await import('./people.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', model: 'default' as const, tone: '', avatar: '', approval: 'risky' as const, machine: 'workstation' };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada', folder });
bots.saveBot({ ...base, id: 'bob', name: 'Bob', folder });

const sent: Record<string, unknown>[] = [];
const m = new BotManager((f: unknown) => { sent.push(f as Record<string, unknown>); }, () => {});
const inner = m as unknown as { accountId: string; toolHost: unknown; updateAgents: (o: string[]) => void; approval: unknown; saveMission: (x: unknown) => unknown };
inner.updateAgents(['workstation']);
inner.approval = async () => ({ behavior: 'allow' });
const me = inner.accountId;
const person = (extra: object) => setPeople([{ id: me, name: 'Me', admin: false, reach: 'all', ...extra } as never]);
const s = { bot: ada, currentTurn: { chatId: 'ada', from: 'user' } };
const run = async (name: string, args: object) => {
    const r = await botTools(s as never, inner.toolHost as never).find((x) => x.name === name)!.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};
const refusedFrame = (frame: object) => {
    sent.length = 0;
    m.handle(frame as never, 'c1');
    return sent.some((f) => f.type === 'error' && f.request === (frame as { type: string }).type && /may not create/.test(String(f.message)));
};
const state = () => JSON.stringify(bots.loadBots());

setPeople([]);
check('a relay that says nothing: allowed', mayManageBots(me));

person({ manageBots: false });
check('taken away', !mayManageBots(me));
const before = state();
for (const frame of [
    { type: 'bot_save', bot: { ...base, id: '', name: 'New', folder } },
    { type: 'bot_save', bot: { ...base, id: 'bob', name: 'Changed', folder } },
    { type: 'bot_duplicate', botId: 'bob', name: 'Copy' },
    { type: 'bot_move', botId: 'bob' },
    { type: 'bot_delete', botId: 'bob' },
    { type: 'bot_skill', botId: 'bob', name: 'review', on: false },
    { type: 'bot_browser_tools', botId: 'bob', tools: 'none' },
    { type: 'package_update', botId: 'bob' },
]) check(`frame ${frame.type}: refused`, refusedFrame(frame), sent);
check('looking for a package update is no change', !refusedFrame({ type: 'package_update', botId: 'bob', dryRun: true }), sent);
for (const [name, args] of [
    ['create_bot', { name: 'Tool bot', role: 'x' }],
    ['set_bot_settings', { bot: 'bob', role: 'x' }],
    ['set_profile', { role: 'x' }],
] as const) {
    const r = await run(name, args);
    check(`tool ${name}: refused`, r.error && /may not create/.test(r.text), r);
}
let error = '';
try { inner.saveMission({ name: 'M', goal: 'g', folder: path.join(folder, 'mission'), team: [{ name: 'Lead', role: 'x', supervisor: true }] }); } catch (e) { error = (e as Error).message; }
check('a mission with a new bot: refused, its folder is not made', /may not create/.test(error) && !fs.existsSync(path.join(folder, 'mission')), error);
check('nothing changed', state() === before);
sent.length = 0;
m.handle({ type: 'people' } as never, 'c1');
check('the app hears it with "people"', sent.some((f) => f.type === 'people' && f.manageBots === false), sent);

person({});
const made = await run('create_bot', { name: 'Tool bot', role: 'x' });
check('given back: create_bot works', !made.error && bots.loadBots().some((b) => b.name === 'Tool bot'), made);
check('… and bot_delete', !refusedFrame({ type: 'bot_delete', botId: 'bob' }) && !bots.loadBots().some((b) => b.id === 'bob'), sent);

if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
