// Tests for the explain mode's tool:  node local/src/explain.test.ts
// Off, the bots have no tool explain (and the prompt no paragraph); on, the tool writes its note as an event of the
// chat, marked before/after and with the bot, so the apps can show it apart from the chat.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-explain-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-explain-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-explain-bot-'));
process.env.ALLOWED_ROOTS = path.dirname(folder);
const settings = await import('./settings.ts');
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { persona } = await import('./session.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const bot = bots.saveBot({ id: 'hub', name: 'Hugo', role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never', machine: 'workstation' });
const mgr = new BotManager(() => undefined) as unknown as { toolHost: unknown };
const s = { bot, key: 'hub', currentTurn: { chatId: 'hub' } };
const names = () => botTools(s as never, mgr.toolHost as never).map((x) => x.name);

check('off: no tool explain, the prompt says nothing of it', !names().includes('explain') && !persona(bot, '').includes('Explain mode') && !persona(bot, '').includes('tool explain'));
settings.saveSettings({ explain: true });
check('on: the tool is there, the prompt names it', names().includes('explain') && persona(bot, '').includes('tool explain'));

const tool = botTools(s as never, mgr.toolHost as never).find((x) => x.name === 'explain')!;
const before = readHistory('hub').length;
const answer = await tool.handler({ text: 'I add a button that saves the form, because now nothing is kept.', when: 'before' } as never, undefined);
const entry = readHistory('hub').at(-1);
check('the note is accepted', answer.isError !== true, answer);
check('… as an event of the chat, marked "before", with the bot', readHistory('hub').length === before + 1 && entry?.role === 'event' && entry.explain === 'before' && entry.botId === 'hub' && entry.text.startsWith('I add a button'), entry);
await tool.handler({ text: 'The button is there; open the form and reload to check.', when: 'after' } as never, undefined);
check('… and one "after"', readHistory('hub').at(-1)?.explain === 'after');

settings.saveSettings({ explain: false });
check('off again: the tool is gone', !names().includes('explain'));

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
