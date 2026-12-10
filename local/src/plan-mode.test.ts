// Tests for plan mode (wish of the user, 2026-12-09):  node local/src/plan-mode.test.ts
// plan_mode switches one chat of a bot; in plan mode the bot's finished plan (ExitPlanMode) comes as a card whatever the
// bot's level, and confirming it ends plan mode for the chat and tells the CLI to leave it; without plan mode the tool
// passes as before.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-plan-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-plan-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-plan-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = root;
const { BotManager } = await import('./agent.ts');
const { loadBots, saveBots, saveBot, planOf } = await import('./bots.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

type Result = { behavior: string; message?: string; updatedPermissions?: { type: string; mode?: string }[] };
type Inner = {
    handle: (f: unknown, cid: string) => void;
    updateAgents: (o: string[]) => void;
    approval: (s: unknown, turn: unknown, tool: string, input: Record<string, unknown>, signal: AbortSignal) => Promise<Result>;
};
const folder = root.split(path.sep).join('/');
saveBots([{ id: 'anna', name: 'Anna', role: '', avatar: '', folder, model: 'opus', approval: 'never', tone: '', machine: 'workstation',
    conversations: [{ id: 'aa11', title: 'Release', createdAt: new Date().toISOString() }] } as never]);
const frames: { type: string; [k: string]: unknown }[] = [];
const m = new BotManager((f) => { frames.push(f as { type: string }); }) as unknown as Inner;
m.updateAgents(['workstation']);
const anna = () => loadBots().find((b) => b.id === 'anna')!;

check('the frame passes the check', checkClientFrame({ type: 'plan_mode', chatId: 'anna~aa11', on: true }).ok);
m.handle({ type: 'plan_mode', chatId: 'anna~aa11', on: true }, 'c1');
check('on for the conversation only', planOf(anna(), 'anna~aa11') && !planOf(anna(), 'anna'), anna());
check('the apps get the bot list', frames.some((f) => f.type === 'bots'));

const session = () => ({ bot: anna(), state: 'thinking', setState() {} });
const plan = 'Step 1: read. Step 2: change.';
// without plan mode (the main chat, level "never"): the tool passes without a card
const direct = await m.approval(session(), { chatId: 'anna', from: 'me' }, 'ExitPlanMode', { plan }, new AbortController().signal);
check('without plan mode: no card', direct.behavior === 'allow' && !frames.some((f) => f.type === 'approval'), direct);

frames.length = 0;
const asked = m.approval(session(), { chatId: 'anna~aa11', from: 'me' }, 'ExitPlanMode', { plan }, new AbortController().signal);
const card = frames.find((f) => f.type === 'approval')?.approval as { id: string; summary: string; detail: string; rememberable?: boolean } | undefined;
check('in plan mode: the plan as a card, even at level "never"', Boolean(card) && card!.summary === 'Carry out this plan?' && card!.detail === plan && !card!.rememberable, card);
m.handle({ type: 'approval_reply', id: card!.id, allow: true }, 'c1');
const result = await asked;
check('confirmed: allowed, the CLI leaves plan mode', result.behavior === 'allow' && result.updatedPermissions?.[0]?.type === 'setMode' && result.updatedPermissions[0].mode === 'default', result);
check('… and the chat is out of plan mode', !planOf(anna(), 'anna~aa11'), anna());

// rejected: the chat stays in plan mode, the bot plans again
m.handle({ type: 'plan_mode', chatId: 'anna~aa11', on: true }, 'c1');
frames.length = 0;
const again = m.approval(session(), { chatId: 'anna~aa11', from: 'me' }, 'ExitPlanMode', { plan }, new AbortController().signal);
const card2 = frames.find((f) => f.type === 'approval')?.approval as { id: string };
m.handle({ type: 'approval_reply', id: card2.id, allow: false, message: 'Smaller steps' }, 'c1');
const no = await again;
check('rejected: denied with the reason, still in plan mode', no.behavior === 'deny' && /Smaller steps/.test(no.message ?? '') && planOf(anna(), 'anna~aa11'), no);
m.handle({ type: 'plan_mode', chatId: 'g:team', on: true }, 'c1');
check('a group has no plan mode', frames.some((f) => f.type === 'error'), frames.map((f) => f.type));

// the bot editor saves the bot: plan mode of the main chat and the tabs' order stay
m.handle({ type: 'plan_mode', chatId: 'anna', on: true }, 'c1');
m.handle({ type: 'tab_order', botId: 'anna', ids: ['aa11', 'gone'] }, 'c1');
check('tab_order: only the ids the bot has', JSON.stringify(anna().tabOrder) === '["aa11"]', anna().tabOrder);
const a = anna();
saveBot({ id: a.id, name: a.name, role: a.role, avatar: a.avatar, folder: a.folder, model: a.model, approval: a.approval, tone: 'new tone', machine: 'workstation' } as never);
check("saving in the editor keeps plan mode and the tabs' order", anna().tone === 'new tone' && planOf(anna(), 'anna') && JSON.stringify(anna().tabOrder) === '["aa11"]', anna());
m.handle({ type: 'tab_order', botId: 'anna', ids: [] }, 'c1');
check('an empty order removes it', anna().tabOrder === undefined);

if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
