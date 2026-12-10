// Tests for updates of an installed agent package:  node local/src/package-update.test.ts
// A newer tag is found, its changes are listed, a clean folder takes it over by fast-forward (new routine paused, new
// knowledge, new secret on the list, tone only where the user left it), and what blocks: own changes, own commits,
// a changed file that would act on its own.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pkgupd-'));
const bots = path.join(tmp, 'bots');
fs.mkdirSync(bots);
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = bots;
const { stagePackage } = await import('./package-source.ts');
const { installPackage } = await import('./package-install.ts');
const { applyUpdate, findUpdate, planUpdate } = await import('./package-update.ts');
const { saveBot, findBot } = await import('./bots.ts');
const { readFacts } = await import('./knowledge.ts');
const { loadRoutines } = await import('./routines.ts');
const { loadTodos } = await import('./todos.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
const write = (dir: string, rel: string, content: string) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), content); };

const work = path.join(tmp, 'work');
fs.mkdirSync(work);
g(work, 'init', '-q', '-b', 'main');
const base = { schema: 1, id: 'flowdesk/chief', name: 'Charlotte', role: 'Chief', tone: 'Plan first.', publisher: { name: 'Flowdesk GmbH' }, license: 'MIT', approval: 'risky',
    routines: [{ name: 'Weekly', cron: '0 9 * * 1', prompt: 'Review the week.' }] };
write(work, 'openfolk-agent.json', JSON.stringify(base));
write(work, '.claude/settings.json', '{}');
g(work, 'add', '-A');
g(work, 'commit', '-q', '-m', 'v1');
g(work, 'tag', 'v1.0.0');
const repo = path.join(tmp, 'chief.git');
g(tmp, 'clone', '-q', '--bare', work, repo);
g(work, 'remote', 'add', 'origin', repo);

const staged = await stagePackage({ url: repo });
const { bot } = await installPackage(staged, { stagingId: staged.stagingId, approval: 'risky', mcp: [] });
check('no update while there is none', (await findUpdate(bot)) === null);

// ---- v1.1.0: new routine, knowledge, secret, tone, stricter approval
write(work, 'knowledge/team.md', 'Vera sells, Fred builds.');
write(work, 'openfolk-agent.json', JSON.stringify({ ...base, tone: 'Plan first, then ask.', approval: 'write',
    routines: [...base.routines, { name: 'Daily', cron: '0 8 * * *', prompt: 'Check the board.' }],
    knowledge: [{ name: 'team', description: 'Who does what', file: 'knowledge/team.md' }],
    secrets: [{ name: 'BOARD_TOKEN', title: 'Board', label: 'Token' }] }));
g(work, 'add', '-A');
g(work, 'commit', '-q', '-m', 'v1.1');
g(work, 'tag', 'v1.1.0');
g(work, 'push', '-q', 'origin', 'main', '--tags');

const tag = await findUpdate(bot);
check('the newer tag is found', tag === 'v1.1.0', tag);
const plan = await planUpdate(bot, tag!);
check('the changes are listed', ['working instructions (tone) change', 'approval proposed: risky → write', 'new secret: BOARD_TOKEN', 'new routine: Daily (0 8 * * *)', 'new knowledge: team'].every((c) => plan.changes.includes(c)), plan.changes);
check('a clean folder can take it over', plan.blocked === undefined, plan.blocked);

// the user changed the tone in the meantime: it stays
const mine = saveBot({ ...findBot(bot.id)!, tone: 'My own tone.' });
const done = await applyUpdate(mine, await planUpdate(mine, tag!));
check('fast-forwarded to the tag', g(mine.folder, 'rev-parse', 'HEAD').trim() === g(mine.folder, 'rev-parse', 'v1.1.0^{commit}').trim());
check('the version is noted', done.bot.package?.ref === 'v1.1.0' && done.bot.package.update === undefined);
check('the user\'s tone stays, the approval follows the stricter proposal', done.bot.tone === 'My own tone.' && done.bot.approval === 'write', { tone: done.bot.tone, a: done.bot.approval });
const routines = loadRoutines().filter((r) => r.botId === bot.id);
check('the new routine comes paused, the old one stays', routines.length === 2 && routines.find((r) => r.name === 'Daily')?.enabled === false, routines);
check('new knowledge is added', readFacts({ scope: 'bot', key: bot.id }).some((f) => f.name === 'team' && f.text === 'Vera sells, Fred builds.'));
check('a new secret goes on the user\'s list', done.todo.join() === 'BOARD_TOKEN' && loadTodos().some((t) => t.botId === bot.id && t.title.includes('Board')));

// ---- what blocks
write(work, 'README.md', 'x');
g(work, 'add', '-A');
g(work, 'commit', '-q', '-m', 'v1.2');
g(work, 'tag', 'v1.2.0');
g(work, 'push', '-q', 'origin', 'main', '--tags');
const at11 = saveBot(done.bot);
check('the next tag is found after an update', (await findUpdate(at11)) === 'v1.2.0');
fs.writeFileSync(path.join(at11.folder, 'notes.md'), 'mine');
check('own changes block', /changes of its own/.test((await planUpdate(at11, 'v1.2.0')).blocked ?? ''));
fs.rmSync(path.join(at11.folder, 'notes.md'));
check('without them it can', (await planUpdate(at11, 'v1.2.0')).blocked === undefined);
write(work, '.claude/settings.json', JSON.stringify({ hooks: { Stop: [] } }));
g(work, 'commit', '-q', '-am', 'v1.3');
g(work, 'tag', 'v1.3.0');
g(work, 'push', '-q', 'origin', 'main', '--tags');
await findUpdate(at11);
check('a changed file that would act on its own blocks', /act on their own \(\.claude\/settings\.json\)/.test((await planUpdate(at11, 'v1.3.0')).blocked ?? ''), (await planUpdate(at11, 'v1.3.0')).blocked);
g(at11.folder, '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'own commit');
check('own commits block', /commits/.test((await planUpdate(at11, 'v1.2.0')).blocked ?? ''));

fs.rmSync(tmp, { recursive: true, force: true });
if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
