// Tests for routines that only run their command and for a routine's result sent out:  node local/src/routine-result.test.ts
// Only the command: exit 0 is the whole run without a model; a failed command hands over to the bot with what it
// said, without an instruction the run fails and the chat says so. The result: every finished run goes as JSON to the
// routine's address, posted by the backend itself (not through the relay), signed with the webhook's key; a call's
// ?callback= replaces the address only with the same origin. Both survive routines.md and set_routine.
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-result-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-result-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { loadRoutines, saveRoutine } = await import('./routines.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { checkClientFrame } = await import('./frames.ts');
const { renderRoutinesFile, takeRoutinesFile } = await import('./routines-file.ts');
const { postResult, resultBody, resultTarget } = await import('./routine-result.ts');
const { readHistory } = await import('./history.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

// a receiver like n8n's webhook node
const got: { url: string; body: string; headers: http.IncomingHttpHeaders }[] = [];
let answer = 200;
const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => { body += c.toString('utf8'); });
    req.on('end', () => {
        got.push({ url: req.url ?? '', body, headers: req.headers });
        res.writeHead(answer).end();
    });
});
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
const at = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada', model: 'opus' });
const node = JSON.stringify(process.execPath);

// ---- saving
const input = { id: '', botId: 'ada', name: 'Backup', cron: '0 3 * * *', prompt: '', enabled: true };
let threw = '';
try { saveRoutine(input); } catch (e) { threw = (e as Error).message; }
check('without a job and without "only the command": refused', !!threw, threw);
threw = '';
try { saveRoutine({ ...input, commandOnly: true }); } catch (e) { threw = (e as Error).message; }
check('"only the command" without a command: refused', !!threw, threw);
const ok = saveRoutine({ ...input, check: `${node} -e "console.log('12 files saved')"`, commandOnly: true, resultUrl: `${at}/done` });
check('only the command, no job: saved', ok.commandOnly === true && ok.prompt === '' && ok.resultUrl === `${at}/done`, ok);
threw = '';
try { saveRoutine({ ...input, id: ok.id, resultUrl: 'ftp://example.com/x' }); } catch (e) { threw = (e as Error).message; }
check('a result address other than http(s): refused', !!threw, threw);
const kept = saveRoutine({ id: ok.id, botId: 'ada', name: 'Backup', cron: '0 3 * * *', prompt: '', enabled: false });
check('a save without the fields (the active switch) keeps them', kept.commandOnly === true && kept.resultUrl === `${at}/done`, kept);
saveRoutine({ ...kept, enabled: true });
check('frame routine_save with the fields passes', checkClientFrame({ type: 'routine_save', routine: { ...input, commandOnly: true, resultUrl: 'https://n8n.example/webhook/x' } }).ok);

// ---- target and body
check('no address: nothing to send', resultTarget({}) === undefined);
const calls = [{ method: 'POST', query: 'callback=https%3A%2F%2Fn8n.example%2Fwebhook-waiting%2F42&id=7', headers: {}, body: '' }];
check('a callback of the same origin replaces the address', resultTarget({ resultUrl: 'https://n8n.example/webhook/done' }, calls) === 'https://n8n.example/webhook-waiting/42');
check('a callback of another origin is ignored', resultTarget({ resultUrl: 'https://other.example/x' }, calls) === 'https://other.example/x');
const body = JSON.parse(resultBody({ id: 'r1', name: 'Backup' }, { start: 'a', end: 'b', status: 'ok', text: 'done' }, { count: 2, calls }));
check('the body names routine, status, text, calls and their queries', body.routine.name === 'Backup' && body.status === 'ok' && body.text === 'done' && body.calls === 2 && body.queries[0].includes('id=7'), body);

// ---- posting: signed with the key, failure reported
got.length = 0;
const sentBody = '{"x":1}';
check('a post that arrives: no error', await postResult(`${at}/p`, sentBody, 'key') === undefined);
check('… signed like GitHub signs', got[0]?.headers['x-openfolk-signature'] === `sha256=${createHmac('sha256', 'key').update(sentBody).digest('hex')}`, got[0]?.headers);
answer = 500;
check('a receiver that fails: the status as the error', await postResult(`${at}/p`, sentBody) === 'HTTP 500');
answer = 200;
check('nobody listening: an error', !!await postResult('http://127.0.0.1:1/x', sentBody));

// ---- the runs
type Result = { text: string; tools: unknown[]; attachments: never[]; durationMs: number; costUsd: number; error?: string };
type Inner = {
    updateAgents: (o: string[]) => void; runRoutine: (r: unknown, hook?: unknown) => void; toolHost: unknown;
    startTurn: (bot: { id: string }, spec: Record<string, unknown>, onDone?: (e: Result) => void) => void;
};
const m = new BotManager(() => undefined) as unknown as Inner;
m.updateAgents(['workstation']);
const specs: { spec: Record<string, unknown>; onDone?: (e: Result) => void }[] = [];
m.startTurn = (_bot, spec, onDone) => { specs.push({ spec, onDone }); };
const routine = (name: string) => loadRoutines().find((x) => x.name === name)!;
const until = async (test: () => boolean) => { for (let i = 0; i < 100 && !test(); i++) await wait(50); };

got.length = 0;
m.runRoutine(routine('Backup'));
await until(() => got.length > 0);
check('a command that succeeds: no model', specs.length === 0, specs);
check('… the run is ok, with the output as its note', routine('Backup').runs?.[0]?.status === 'ok' && routine('Backup').runs?.[0]?.note === '12 files saved', routine('Backup').runs?.[0]);
check('… and the result was posted', got[0]?.url === '/done' && JSON.parse(got[0].body).status === 'ok' && JSON.parse(got[0].body).text === '12 files saved', got[0]);

saveRoutine({ ...input, name: 'Sync', check: `${node} -e "console.error('disk full'); process.exit(3)"`, commandOnly: true });
m.runRoutine(routine('Sync'));
await until(() => routine('Sync').runs?.[0]?.status === 'error');
check('a failed command without a job: the run fails, no model', routine('Sync').runs?.[0]?.status === 'error' && /disk full/.test(routine('Sync').runs?.[0]?.error ?? '') && specs.length === 0, routine('Sync').runs?.[0]);
check('… and the chat says so', readHistory('ada').some((e) => e.role === 'event' && /Sync/.test(e.text) && /disk full/.test(e.text)));

saveRoutine({ ...input, name: 'Deploy', prompt: 'Find out why it failed.', check: `${node} -e "console.log('step 3 broke'); process.exit(1)"`, commandOnly: true, resultUrl: `${at}/deploy` });
got.length = 0;
m.runRoutine(routine('Deploy'));
await until(() => specs.length > 0);
const content = String(specs[0]?.spec.content ?? '');
check('a failed command with a job: the bot takes over', content.includes('Find out why it failed.') && content.includes('step 3 broke'), content);
specs[0]?.onDone?.({ text: 'The disk was full; cleaned up.', tools: [], attachments: [], durationMs: 1, costUsd: 0 });
await until(() => got.length > 0);
check('… and its answer is the result posted', JSON.parse(got[0]?.body ?? '{}').text === 'The disk was full; cleaned up.', got[0]);

// a run a webhook started: the call's callback of the same origin gets it
saveRoutine({ ...input, name: 'Hooked', prompt: 'Answer the call.', resultUrl: `${at}/fixed` });
specs.length = 0;
got.length = 0;
m.runRoutine(routine('Hooked'), { calls: [{ method: 'POST', query: `callback=${encodeURIComponent(`${at}/resume/9`)}`, headers: {}, body: '{}' }], count: 1 });
specs[0]?.onDone?.({ text: 'answered', tools: [], attachments: [], durationMs: 1, costUsd: 0 });
await until(() => got.length > 0);
check('a webhook run goes to the call\'s callback', got[0]?.url === '/resume/9' && JSON.parse(got[0].body).calls === 1, got[0]);

// a receiver that is gone: kept on the run
saveRoutine({ ...input, name: 'Lost', prompt: 'x', resultUrl: 'http://127.0.0.1:1/x' });
specs.length = 0;
m.runRoutine(routine('Lost'));
specs[0]?.onDone?.({ text: 'x', tools: [], attachments: [], durationMs: 1, costUsd: 0 });
await until(() => !!routine('Lost').runs?.[0]?.resultError);
check('a result that could not be sent is kept on the run', !!routine('Lost').runs?.[0]?.resultError, routine('Lost').runs?.[0]);

// ---- routines.md
const own = [routine('Backup'), routine('Deploy')];
const text = renderRoutinesFile(own, [ada], 'de');
check('the file has both lines', text.includes('- Nur Befehl: ja') && text.includes(`- Ergebnis an: \`${at}/done\``), text);
const taken = takeRoutinesFile(text, own, [ada]);
check('read back unchanged, also without a job', !taken.problems.length && taken.routines[0].commandOnly === true && taken.routines[0].prompt === '' && taken.routines[0].resultUrl === `${at}/done`, taken);
const noCommand = takeRoutinesFile(text.replace(/- Vorprüfung: .*\n(?=- Nur Befehl)/, ''), own, [ada]);
check('without a command and without a job: a problem, the routine kept', noCommand.problems.length === 1 && noCommand.routines[0].commandOnly === true, noCommand.problems);
const english = takeRoutinesFile(renderRoutinesFile(own, [ada], 'en'), own, [ada]);
check('English labels read back too', !english.problems.length && english.routines[1].commandOnly === true && english.routines[1].resultUrl === `${at}/deploy`, english.problems);

// ---- set_routine
const tools = botTools({ bot: ada, currentTurn: { chatId: 'ada' } } as never, m.toolHost as never);
const setRoutine = async (args: Record<string, unknown>) => {
    const x = await tools.find((t) => t.name === 'set_routine')!.handler(args as never, undefined);
    return { text: (x.content[0] as { text: string }).text, error: x.isError === true };
};
const s1 = await setRoutine({ name: 'Deploy', result_url: 'https://n8n.example/webhook/deploy', command_only: false });
check('set_routine changes address and switch', !s1.error && routine('Deploy').resultUrl === 'https://n8n.example/webhook/deploy' && !routine('Deploy').commandOnly, s1);
const s2 = await setRoutine({ name: 'Deploy', result_url: '' });
check('… and "" removes the address', !s2.error && routine('Deploy').resultUrl === undefined, s2);

server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
