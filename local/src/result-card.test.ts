// Tests for the result card:  node local/src/result-card.test.ts
// send_result's input is checked, checks are matched with the commands that really ran (their output becomes the
// evidence), the entry gets the card and a plain fallback text that carries everything, also into a job's feedback.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-result-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-result-claude-'));
process.env.MACHINE_NAME = 'workstation';
// the bot's files must not lie under the home folder's AppData, which files.ts never hands out
fs.mkdirSync(path.resolve(import.meta.dirname, '..', 'tmp'), { recursive: true });
const folder = fs.mkdtempSync(path.resolve(import.meta.dirname, '..', 'tmp', 'result-bot-'));
process.env.ALLOWED_ROOTS = path.dirname(folder);
const { cleanResult, fallbackText, matchChecks } = await import('./result-card.ts');
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const throws = (f: () => unknown) => { try { f(); return false; } catch { return true; } };

// ---- input
const c = cleanResult({ title: '  Booking form\n live ', links: [{ url: 'https://test.example.org/form' }, { label: 'PR', url: 'https://git.example.org/pr/4' }], checks: [{ name: 'Home page', command: 'curl -s -o /dev/null -w "%{http_code}" https://test.example.org', output: '200', ok: true }, { name: 'Tests', command: 'npm test', output: 'claimed', ok: true }, { name: 'Lint', ok: true }] });
check('title squashed, a link without label named by its host', c.title === 'Booking form live' && c.links[0].label === 'test.example.org' && c.links[1].label === 'PR', c);
check('checks start as not run', c.checks.every((x) => x.ran === false));
check('a javascript: link and an empty title are refused', throws(() => cleanResult({ title: 'x', links: [{ url: 'javascript:alert(1)' }] })) && throws(() => cleanResult({ title: '  ' })));

// ---- matching with the turn's calls
const tools = [
    { id: '1', name: 'Bash', summary: 'curl -s -o /dev/null -w "%{http_code}" https://test.example.org', result: '200', ok: true },
    { id: '2', name: 'Bash', summary: 'npm test', result: 'tests 21\npass 20\nfail 1', ok: false },
    { id: '3', name: 'Read', summary: 'README.md', result: '…', ok: true },
];
const m = matchChecks(c.checks, tools);
check('a command that ran: run, its real output as evidence', m[0].ran && m[0].output === '200' && m[0].ok);
check('a run that failed: not ok, whatever the bot said, with the real output', m[1].ran && !m[1].ok && m[1].output.includes('fail 1'), m[1]);
check('a check without a command: only stated', !m[2].ran);
check('a command that never ran: only stated', !matchChecks([{ name: 'Deploy', command: 'php bin/deploy.php', output: 'ok', ok: true, ran: false }], tools)[0].ran);

// ---- fallback text
const fb = fallbackText({ ...c, checks: m, costUsd: 0.42, durationMs: 61_000, text: 'Done, the form sends to the CRM.' });
check('fallback: title, links, checks with evidence and mark, cost, the full answer', fb.startsWith('**Booking form live**') && fb.includes('https://test.example.org/form') && fb.includes('✓ Home page') && fb.includes('→ 200')
    && fb.includes('✗ Tests') && fb.includes('fail 1') && fb.includes('✓ Lint [stated]') && fb.includes('US$ 0.42') && fb.endsWith('Done, the form sends to the CRM.'), fb);

// ---- through the backend: the tool, done(), the entry and a job's feedback
const bot = bots.saveBot({ id: 'hub', name: 'Hugo', role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never', machine: 'workstation' });
fs.writeFileSync(path.join(folder, 'shot.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
type Inner = { toolHost: unknown; done: (s: unknown, turn: unknown, e: unknown) => void };
const mgr = new BotManager(() => undefined) as unknown as Inner;
const added: unknown[] = [];
const s = { bot, key: 'hub', currentTurn: { chatId: 'hub' }, addAttachment: (a: unknown) => added.push(a) };
const tool = botTools(s as never, mgr.toolHost as never).find((x) => x.name === 'send_result')!;
const answer = await tool.handler({ title: 'Form live', links: [{ url: 'https://test.example.org' }], screenshot: 'shot.png', checks: [{ name: 'Tests', command: 'npm test', output: '21/21', ok: true }] } as never, undefined);
check('send_result: accepted, the screenshot attached', answer.isError !== true && added.length === 1, answer);
let feedback = '';
const e = { text: 'All done.', tools: [{ id: 't', name: 'Bash', summary: 'npm test', result: 'tests 21 pass 21', ok: true }], attachments: added, durationMs: 5000, costUsd: 0.12 };
mgr.done(s, { chatId: 'hub', from: 'me', hop: 0, chain: [], onDone: (r: { text: string }) => { feedback = r.text; } }, e);
const entry = readHistory('hub').at(-1);
check('the entry carries the card with the real evidence and the cost', entry?.result?.title === 'Form live' && entry.result.checks[0].ran && entry.result.checks[0].output === 'tests 21 pass 21' && entry.result.costUsd === 0.12 && entry.result.text === 'All done.', entry?.result);
check('… and the fallback as its text', !!entry?.text.startsWith('**Form live**') && entry.text.includes('All done.'));
check('a later answer without send_result: plain text again', (() => { mgr.done(s, { chatId: 'hub', from: 'me', hop: 0, chain: [] }, { text: 'Next.', tools: [], attachments: [], durationMs: 1, costUsd: 0 }); const x = readHistory('hub').at(-1); return x?.text === 'Next.' && !x.result; })());

// ---- the answer to another bot's job knows whom it went to
const job = { id: 'j1', machine: 'workstation', botId: 'chief', chatId: 'chief~a1', chain: ['chief'], chats: ['chief~a1'] };
const answered = (turn: object, more: object = {}) => {
    mgr.done(s, { chatId: 'hub', hop: 0, chain: [], ...turn }, { text: 'Checked.', tools: [], attachments: [], durationMs: 1, costUsd: 0, ...more });
    return readHistory('hub').findLast((x) => x.role === 'assistant')?.answerTo;
};
const to = answered({ from: 'chief', job });
check('a job of another bot: the answer names the bot and its chat', to?.botId === 'chief' && to.chatId === 'chief~a1', to);
check('… not when it failed or was stopped', !answered({ from: 'chief', job }, { error: 'x' }) && !answered({ from: 'chief', job }, { stopped: true }));
check('… nor for the user or a second opinion', !answered({ from: 'me' }) && !answered({ from: 'me', job }));
void feedback;

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
