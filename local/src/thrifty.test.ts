// Tests for thrifty mode:  node local/src/thrifty.test.ts
// Token management, 2026-12-10, plan C1: per chat, every engine; a new session gets the rules in its system prompt, a
// switch in the middle reaches the bot once with the next message (on: the rules; off: that they no longer apply), and
// the chat runs at low effort unless it chose a level. A routine's run in its own session has none.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-thrifty-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-thrifty-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { BotSession } = await import('./session.ts');
const { checkClientFrame } = await import('./frames.ts');
const { t } = await import('./i18n.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};

const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' });
const side = bots.createConversation('ada');

// ---- stored per chat
let b = bots.setThrifty('ada', true);
check('the main chat on, a conversation not', bots.thriftyOf(b, 'ada') && !bots.thriftyOf(b, side));
b = bots.setThrifty(side, true);
b = bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' });
check('editing the bot keeps it', bots.thriftyOf(b, 'ada') && bots.thriftyOf(b, side));
b = bots.setThrifty(side, false);
check('off again, not stored', !bots.thriftyOf(b, side) && !('thrifty' in (b.conversations ?? []).find((c) => `ada~${c.id}` === side)!));
check('frame thrifty_mode passes', checkClientFrame({ type: 'thrifty_mode', chatId: 'ada', on: true }).ok && !checkClientFrame({ type: 'thrifty_mode', chatId: 'ada' }).ok);

// ---- the session
type S = { bot: unknown; effort: string | undefined; thrifty: boolean; chatLines: (e: string) => string; thriftyNote: () => string };
const session = (key: string) => new BotSession(bots.findBot('ada')!, {} as never, key) as unknown as S;
const block = t('persona.thrifty');
let s = session('ada');
check('on: low effort unless chosen', s.thrifty && s.effort === 'low');
bots.setEffort('ada', 'high');
s.bot = bots.findBot('ada');
check('a chosen level wins', s.effort === 'high');
bots.setEffort('ada', '');
s.bot = bots.findBot('ada');
check('the system prompt carries the rules while on', s.chatLines('claude').includes(block));
check('no note before the next message while unchanged', s.thriftyNote() === '');
s.bot = bots.setThrifty('ada', false);
const off = s.thriftyNote();
check('switched off in the middle: one note that they no longer apply', off === t('prompt.thriftyOff') && s.thriftyNote() === '', off);
check('off: no rules, the engine\'s effort', !s.chatLines('claude').includes(block) && s.effort === undefined);
s.bot = bots.setThrifty('ada', true);
const on = s.thriftyNote();
check('switched on in the middle: the rules once', on.includes(block) && on.startsWith(t('prompt.thriftyOn')) && s.thriftyNote() === '', on);

// another engine keeps the instructions of its first message: only the first counts as told
s = session('ada');
s.bot = bots.setThrifty('ada', false);
s.chatLines('codex');
s.bot = bots.setThrifty('ada', true);
s.chatLines('codex');
check('Codex: told "off" first, switched on later: the note still comes', s.thriftyNote().includes(block));

// a routine's run in its own session
const run = session('ada!routine-r1');
check('a routine run: no thrifty mode', !run.thrifty && !run.chatLines('claude').includes(block) && run.effort === undefined);

if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
console.log('all ok');
process.exit(0);
