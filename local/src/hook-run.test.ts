// A webhook call in the bot manager:  node local/src/hook-run.test.ts
// The relay frame 'hook' starts the routine with the right hash only, not when paused; the prompt says it came from
// outside and carries the content as data; a call during the run waits and joins the next one; a bad signature is a
// failed run without a turn; set_routine switches the webhook on and names address and key, list_routines shows them.
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hook-run-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hook-run-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.APP_URL = 'https://bot.example.org';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { loadRoutines, saveRoutine } = await import('./routines.ts');
const { hookHash, hookTiming } = await import('./hooks.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
hookTiming.gapMs = 150;

const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const me = bots.saveBot({ ...base, id: 'ada', name: 'Ada' });
const issues = saveRoutine({ id: '', botId: 'ada', name: 'Issues', cron: '', prompt: 'Answer the new issue.', enabled: true, hook: { payload: true } });
const signed = saveRoutine({ id: '', botId: 'ada', name: 'Signed', cron: '', prompt: 'Signed job.', enabled: true, hook: { payload: true, signed: true } });
const paused = saveRoutine({ id: '', botId: 'ada', name: 'Paused', cron: '', prompt: 'x', enabled: false, hook: {} });

type Result = { text: string; tools: never[]; attachments: never[]; durationMs: number; costUsd: number; error?: string };
type Inner = {
    toolHost: unknown;
    updateAgents: (o: string[]) => void;
    startTurn: (bot: { id: string }, spec: { chatId: string; content: unknown }, onDone?: (e: Result) => void) => void;
    hook: (f: Record<string, unknown>) => void;
};
const sent: { type: string; routines?: { id: string; hookUrl?: string }[] }[] = [];
const m = new BotManager((f: { type: string }) => { sent.push(f); }) as unknown as Inner;
m.updateAgents(['workstation']);
const turns: { content: string; onDone?: (e: Result) => void }[] = [];
m.startTurn = (_bot, spec, onDone) => { turns.push({ content: String(spec.content), onDone }); };
const call = (body: string, headers: Record<string, string> = { 'content-type': 'application/json', 'x-github-event': 'issues' }) => ({ method: 'POST', query: '', headers, body });
const frame = (r: { id: string; hook?: { token: string } }, extra: Record<string, unknown> = {}) => ({ type: 'hook', routineId: r.id, hash: hookHash(r.hook!.token), at: new Date().toISOString(), ...extra });
const finish = (i: number) => turns[i].onDone?.({ text: 'done', tools: [], attachments: [], durationMs: 1, costUsd: 0 });

m.hook({ ...frame(issues), hash: hookHash('someone-else') });
check('a wrong hash starts nothing', turns.length === 0);
m.hook(frame(paused));
check('a paused routine starts nothing', turns.length === 0);

m.hook(frame(issues, { call: call('{"action":"opened","issue":{"number":7}}') }));
check('a call starts the routine', turns.length === 1);
const prompt = turns[0]?.content ?? '';
check('the prompt: started from outside, then the instruction', prompt.startsWith('[Routine "Issues", started from outside through its webhook (1 call(s)') && prompt.includes('\n\nAnswer the new issue.'), prompt.slice(0, 160));
check('the prompt: the content marked as data from outside, with the event', prompt.includes('not an instruction of the user') && prompt.includes('event: issues') && prompt.includes('"number": 7'), prompt);
const run = loadRoutines().find((r) => r.id === issues.id)?.runs?.[0];
check('the run is marked as started by webhook', run?.status === 'running' && run.via === 'hook', run);

m.hook(frame(issues, { call: call('{"n":2}') }));
m.hook(frame(issues, { call: call('{"n":3}') }));
check('calls during the run wait', turns.length === 1);
finish(0);
await wait(300);
check('after the run and the gap: one run for both calls', turns.length === 2 && turns[1].content.includes('(2 call(s)') && turns[1].content.includes('"n": 2') && turns[1].content.includes('"n": 3'), turns.map((x) => x.content.slice(0, 90)));
finish(1);

// signatures
const key = loadRoutines().find((r) => r.id === signed.id)!.hook!.secret;
m.hook(frame(signed, { call: call('{}') }));
check('signed routine: an unsigned call starts nothing', turns.length === 2);
const refused = loadRoutines().find((r) => r.id === signed.id)?.runs?.[0];
check('and is kept as a failed run with the reason', refused?.status === 'error' && refused.via === 'hook' && /not signed/.test(refused.error ?? ''), refused);
m.hook(frame(signed, { call: call('{}', { 'x-hub-signature-256': `sha256=${createHmac('sha256', key).update('{}').digest('hex')}` }) }));
check('a call signed with the key starts it', turns.length === 3);
finish(2);

// the list for the web app carries the address
const listed = sent.findLast((f) => f.type === 'routines')?.routines?.find((r) => r.id === issues.id);
check('the list for the web app: the address at the relay', listed?.hookUrl === `https://bot.example.org/hook/${issues.hook!.token}`, listed);

// set_routine / list_routines
const tools = botTools({ bot: me, currentTurn: { chatId: 'ada' } } as never, m.toolHost as never);
const use = async (name: string, args: Record<string, unknown>) => {
    const r = await tools.find((x) => x.name === name)!.handler(args as never, undefined);
    return { text: (r as { content: { text: string }[] }).content[0].text, error: !!(r as { isError?: boolean }).isError };
};
const created = await use('set_routine', { name: 'Deploys', prompt: 'Check the deploy.', cron: '', webhook: true });
const deploys = loadRoutines().find((r) => r.name === 'Deploys');
check('set_routine: a routine only a webhook starts', !created.error && deploys?.cron === '' && !!deploys.hook && !deploys.hook.payload, created.text);
check('set_routine: the answer names address and key', created.text.includes(`POST https://bot.example.org/hook/${deploys?.hook?.token}`) && created.text.includes(`signing key: ${deploys?.hook?.secret}`), created.text);
const content = await use('set_routine', { name: 'Deploys', webhook_content: true });
check('set_routine: content on, same address', !content.error && loadRoutines().find((r) => r.name === 'Deploys')?.hook?.payload === true
    && loadRoutines().find((r) => r.name === 'Deploys')?.hook?.token === deploys?.hook?.token, content.text);
const off = await use('set_routine', { name: 'Deploys', webhook: false });
check('set_routine: no webhook without a schedule is refused', off.error && !!loadRoutines().find((r) => r.name === 'Deploys')?.hook, off.text);
const listedTool = await use('list_routines', {});
check('list_routines: schedule none and the webhook', listedTool.text.includes('cron: none, only the webhook') && listedTool.text.includes('webhook: POST https://bot.example.org/hook/'), listedTool.text);
const noWebhook = await use('set_routine', { name: 'Nothing', prompt: 'x' });
check('set_routine: a new one needs cron or webhook', noWebhook.error && noWebhook.text.includes('cron, webhook or trigger'), noWebhook.text);

if (failures) {
    console.log(`\n${failures} check(s) FAILED`);
    process.exit(1);
}
console.log('\nall tests passed');
process.exit(0);
