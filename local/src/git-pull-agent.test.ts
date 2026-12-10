// The git pull of the bot manager:  node local/src/git-pull-agent.test.ts
// The account's webhook for pushes: made with git_hook, reported to the relay as a hook of its own, its address in the
// settings; a call with its hash pulls at once and tells the other machines, a wrong one does nothing. Before a bot's
// turn its repo is fast-forwarded and the chat says so, not again within minutes. A repo that cannot be fast-forwarded
// gets one notice in the status tab with its bot and folder, not one per run.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-git-pull-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-git-pull-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.APP_URL = 'https://bot.example.org';
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-git-pull-repos-')));
process.env.ALLOWED_ROOTS = tmp;
const bots = await import('./bots.ts');
const { hookHash } = await import('./hooks.ts');
const { loadSettings } = await import('./settings.ts');
const { loadNotifications } = await import('./notifications.ts');
const { readHistory } = await import('./history.ts');
const { BotManager } = await import('./agent.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, ms = 8000) => {
    for (const end = Date.now() + ms; Date.now() < end && !ok();) await wait(100);
    return ok();
};

// a remote, a checkout that pushes to it (another machine, GitHub) and the bot's folder
const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const remote = path.join(tmp, 'remote.git');
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
const other = path.join(tmp, 'other');
execFileSync('git', ['clone', '-q', remote, other]);
for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.org'], ['commit.gpgsign', 'false']]) g(other, 'config', k, v);
g(other, 'checkout', '-q', '-b', 'main');
fs.writeFileSync(path.join(other, 'readme.md'), 'start\n');
g(other, 'add', '.');
g(other, 'commit', '-q', '-m', 'start');
g(other, 'push', '-q', '-u', 'origin', 'main');
const folder = path.join(tmp, 'project');
execFileSync('git', ['clone', '-q', remote, folder]);
for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.org'], ['commit.gpgsign', 'false']]) g(folder, 'config', k, v);
let n = 0;
const pushFromOther = () => {
    fs.writeFileSync(path.join(other, `f${++n}.md`), 'x');
    g(other, 'add', '.');
    g(other, 'commit', '-q', '-m', `commit ${n}`);
    g(other, 'push', '-q');
    return `commit ${n}`;
};
const head = () => g(folder, 'log', '-1', '--format=%s');

const ada = bots.saveBot({ id: 'ada', name: 'Ada', role: '', folder: folder.replace(/\\/g, '/'), model: 'default', tone: '', avatar: '', approval: 'never', machine: 'workstation' });

type Inner = {
    handle: (f: Record<string, unknown>, cid: string) => void;
    hook: (f: Record<string, unknown>) => void;
    updateAgents: (o: string[]) => void;
    freshenBeforeTurn: (bot: unknown, chatId: string) => Promise<void> | null;
    pullBotRepos: (reason: string) => void;
    pullRun: Promise<void> | null;
};
const sent: { type: string; settings?: { gitHookUrl?: string } }[] = [];
const peers: { kind: string }[] = [];
const hooks: { routineId: string; hash: string; machine: string }[][] = [];
const m = new BotManager((f: { type: string }) => { sent.push(f); }, (d: { kind: string }) => { peers.push(d); }, () => undefined, (e) => { hooks.push(e as never); }) as unknown as Inner;
m.updateAgents(['workstation', 'laptop']);

// the webhook for pushes
m.handle({ type: 'git_hook', action: 'create' }, 'c1');
const token = loadSettings().gitHook ?? '';
check('git_hook create: a token in the shared settings', /^[A-Za-z0-9_-]{24,64}$/.test(token), token);
const entry = hooks.at(-1)?.find((h) => h.routineId === 'git-pull');
check('… reported to the relay as a hook of its own, for any machine', !!entry && entry.hash === hookHash(token) && entry.machine === '', hooks.at(-1));
const shown = sent.findLast((f) => f.type === 'settings')?.settings?.gitHookUrl;
check('… its address at the relay in the settings for the app', shown === `https://bot.example.org/hook/${token}`, shown);

let subject = pushFromOther();
m.hook({ type: 'hook', routineId: 'git-pull', hash: hookHash('someone-else'), at: new Date().toISOString() });
await wait(1800);
check('a call with a wrong address pulls nothing', head() === 'start', head());
m.hook({ type: 'hook', routineId: 'git-pull', hash: hookHash(token), at: new Date().toISOString() });
check('a call pulls at once', await until(() => head() === subject), head());
check('… and tells the other machines', peers.some((p) => p.kind === 'git_pushed'), peers);

m.handle({ type: 'git_hook', action: 'remove' }, 'c1');
check('git_hook remove: gone from the settings and the relay', !loadSettings().gitHook && !hooks.at(-1)?.some((h) => h.routineId === 'git-pull'));

// before a turn
subject = pushFromOther();
const before = m.freshenBeforeTurn(ada, 'ada');
await before;
check('before a turn: the repo is brought up to date', head() === subject, head());
const said = readHistory('ada').findLast((e) => e.role === 'event');
check('… and the chat says so', !!said && /brought up to date \(1 new/.test(said.text), said);
pushFromOther();
check('… not again within minutes', m.freshenBeforeTurn(ada, 'ada') === null);

// stuck: own commits here beside new ones upstream
fs.writeFileSync(path.join(folder, 'mine.md'), 'x');
g(folder, 'add', '.');
g(folder, 'commit', '-q', '-m', 'only here');
pushFromOther();
m.pullBotRepos('test');
await m.pullRun;
const notices = () => loadNotifications().filter((x) => x.kind === 'git');
const notice = notices()[0];
check('a repo that cannot be fast-forwarded: a notice with its bot and folder', notices().length === 1 && notice.chatId === 'ada' && notice.repo === folder.replace(/\\/g, '/') && notice.title.includes('project') && notice.title.includes('Ada'), notices());
m.pullBotRepos('test');
await m.pullRun;
check('… once, not again on the next run', notices().length === 1, notices().length);

removeTree(tmp);
if (failures) {
    console.log(`\n${failures} check(s) FAILED`);
    process.exit(1);
}
console.log('\nall tests passed');
process.exit(0);
