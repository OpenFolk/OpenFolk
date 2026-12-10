// Tests for the guards of the stores' demo accounts (demo-limits.ts):  node local/src/demo-limits.test.ts
// A demo account runs on the owner's API key, so its chats run on Haiku whatever the bot says, and it has a number of
// turns a day (DEMO_DAILY_MESSAGES, default 50); past it the chat says so and no turn starts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-demo-limits-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-demo-limits-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
delete process.env.DEMO_DAILY_MESSAGES;

const { setPeople } = await import('./people.ts');
const { inAccount } = await import('./store.ts');
const { DEMO_DAILY_DEFAULT, DEMO_MODEL, demoDailyLimit, demoMessageAllowed, isDemoAccount } = await import('./demo-limits.ts');
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { BotSession } = await import('./session.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

setPeople([
    { id: 'apple-review', name: 'Apple Review', admin: false, reach: 'admins', demo: true },
    { id: 'kunde', name: 'Kunde', admin: false, reach: 'admins' },
]);

// ---- which account is a demo account
check('a demo account is known as one', inAccount('apple-review', () => isDemoAccount()));
check('main and any other account are none', !inAccount('main', () => isDemoAccount()) && !inAccount('kunde', () => isDemoAccount()));

// ---- the limit from DEMO_DAILY_MESSAGES
check('not set: the default of 50', demoDailyLimit(undefined) === DEMO_DAILY_DEFAULT && DEMO_DAILY_DEFAULT === 50);
check('a whole number is taken, 0 = no limit', demoDailyLimit('20') === 20 && demoDailyLimit(' 0 ') === 0);
check('anything else keeps the default', demoDailyLimit('') === 50 && demoDailyLimit('-3') === 50 && demoDailyLimit('2.5') === 50 && demoDailyLimit('many') === 50);

// ---- counting per account and day (UTC); days long past, so the real today further down starts at 0
process.env.DEMO_DAILY_MESSAGES = '3';
const day1 = new Date('2000-01-01T10:00:00Z');
const day2 = new Date('2000-01-02T00:00:01Z');
const allowed = (account: string, now: Date) => inAccount(account, () => demoMessageAllowed(now));
const first = [1, 2, 3].map(() => allowed('apple-review', day1));
check('a demo account: up to the limit', first.every(Boolean));
check('past the limit: refused, and again', !allowed('apple-review', day1) && !allowed('apple-review', day1));
check('another account is not counted', [1, 2, 3, 4, 5].every(() => allowed('kunde', day1)) && allowed('main', day1));
check('the next day (UTC) starts anew', allowed('apple-review', day2));
process.env.DEMO_DAILY_MESSAGES = '0';
check('limit 0: no limit at all', [1, 2, 3, 4, 5].every(() => allowed('apple-review', day2)));

// ---- the model: Haiku in a demo account, whatever the bot is set to
const base = { role: '', folder, tone: '', avatar: '', approval: 'read' as const, machine: 'workstation' };
const hooks = new Proxy({}, { get: () => () => undefined });
const demoBot = inAccount('apple-review', () => bots.saveBot({ ...base, id: 'guide', name: 'Guide', model: 'opus' }));
const mainBot = inAccount('main', () => bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' }));
check('a demo account\'s bot set to Opus runs on Haiku', inAccount('apple-review', () => new BotSession(demoBot, hooks as never).model) === DEMO_MODEL && DEMO_MODEL === 'haiku');
check('a bot of main keeps its model', inAccount('main', () => new BotSession(mainBot, hooks as never).model) === 'opus');

// ---- past the limit no turn starts: the chat says so, a job gets the text as its error
{
    process.env.DEMO_DAILY_MESSAGES = '1';
    const { BotManager } = await import('./agent.ts');
    type Inner = { runHere: (bot: unknown, turn: unknown, onDone?: (e: { error?: string }) => void) => void; session: (bot: unknown, chatId: string) => unknown };
    const m = inAccount('apple-review', () => new BotManager(() => undefined)) as unknown as Inner;
    // the bot works in this repository: no pull before its turn, which would also make the start wait for git
    const { saveSettings } = await import('./settings.ts');
    inAccount('apple-review', () => saveSettings({ gitAutoPull: false }));
    const started: string[] = [];
    m.session = (_bot, chatId) => ({ send: () => { started.push(chatId); } });
    const turn = { chatId: 'guide', from: 'me', text: 'Hi', content: 'Hi', chain: [], hop: 0 };
    inAccount('apple-review', () => m.runHere(demoBot, turn));
    check('within the limit: the turn starts', started.join() === 'guide', started);
    let result: { error?: string } | undefined;
    inAccount('apple-review', () => m.runHere(demoBot, turn, (e) => { result = e; }));
    const last = inAccount('apple-review', () => readHistory('guide')).at(-1);
    check('past it: no turn, a line in the chat', started.length === 1 && last?.role === 'event' && /Demo/.test(last?.text ?? ''), last);
    check('a job past it gets the same text as its error, no crash', result?.error === last?.text, result);
}

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
