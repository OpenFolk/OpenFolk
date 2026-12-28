// Tests for which chat changed which open file, and the hint to the next one:  node local/src/file-marks.test.ts
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-marks-'));
process.env.DATA_DIR = path.join(tmp, 'data');
fs.mkdirSync(process.env.DATA_DIR);
const { markFile, noteRun, saveMarks } = await import('./file-marks.ts');
const { listChanges, openRepos } = await import('./git.ts');
const { otherChatsWarning } = await import('./parallel-work.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };
const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });

const repo = path.join(tmp, 'work');
fs.mkdirSync(repo);
const run = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo });
const file = (name: string) => path.join(repo, name);
const write = (name: string, text = String(Math.random()), age = 0) => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(file(name), text);
    if (age) fs.utimesSync(file(name), (Date.now() - age) / 1000, (Date.now() - age) / 1000);
};
run('init', '-q', '-b', 'main');
for (const n of ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'old.ts']) write(n);
run('add', '.');
run('commit', '-q', '-m', 'x');
const chatsOf = async () => Object.fromEntries((await listChanges(repo))[0].files.map((f) => [f.path, f.chats?.join('+') ?? '']));

// an edit tool names its file; two chats in one file; a change nobody is known for
write('a.ts');
markFile(file('a.ts'), 'fred');
write('b.ts');
markFile(file('b.ts'), 'fred');
markFile(file('b.ts'), 'fred~c1');
write('old.ts', 'by hand', 3600_000);
let got = await chatsOf();
check('edits: the chat, both chats, nobody', got['a.ts'] === 'fred' && got['b.ts'] === 'fred+fred~c1' && got['old.ts'] === '', got);

// a command only gives its span of time: the shorter one wins, a known edit is not claimed, a long run says nothing
write('c.ts', 'codemod', 20_000);
write('d.ts', 'later', 100_000);
noteRun(repo, 'tests', 60_000);
noteRun(repo, 'mod', 21_000);
noteRun(repo, 'build', 5 * 60_000);
got = await chatsOf();
check('command: the shortest span the change falls into', got['c.ts'] === 'mod', got);
check('an edit made in that span stays with its chat', got['a.ts'] === 'fred', got);
check('a long run claims nothing', got['d.ts'] === '' && got['old.ts'] === '', got);

// a new folder is one line in git, whoever wrote into it
write('new/x.ts');
write('new/deep/y.ts');
markFile(file('new/x.ts'), 'fred');
markFile(file('new/deep/y.ts'), 'mia');
got = await chatsOf();
check('new folder: the chats of all files in it', got['new/'] === 'fred+mia', got);

// a repo inside the repo keeps its own marks: the outer one's list must not drop them
const inner = path.join(repo, 'inner');
fs.mkdirSync(inner);
execFileSync('git', ['init', '-q'], { cwd: inner });
fs.writeFileSync(path.join(inner, 'z.ts'), 'z');
markFile(path.join(inner, 'z.ts'), 'mia');
const both = await listChanges(repo);
check('inner repo: its own mark', both.find((r) => r.name === 'inner')?.files[0]?.chats?.[0] === 'mia', both);

// the overview names the chats of all files, also of those it shortens away
for (let i = 0; i < 35; i++) write(`many${i}.ts`);
markFile(file('many9.ts'), 'late');
const over = (await openRepos([{ id: 'fred', folder: repo }])).fred.find((r) => r.path === '')!;
check('overview: shortened, all chats named', over.files.length === 30 && over.more > 0 && !over.files.some((f) => f.chats?.includes('late')) && !!over.chats?.includes('late'), over.chats);

// the hint: once per chat, with the other files; not for the chat's own file, a free file or one committed meanwhile
const hint = await otherChatsWarning(file('a.ts'), 'mia');
check('hint: names the file, its chat and the other open files', !!hint && hint.includes('a.ts') && hint.includes('fred') && hint.includes('b.ts') && !hint.includes('old.ts'), hint);
check('the same edit again goes through', (await otherChatsWarning(file('a.ts'), 'mia')) === null);
check('a file named in the hint is not held either', (await otherChatsWarning(file('b.ts'), 'mia')) === null);
check('own file: no hint', (await otherChatsWarning(file('a.ts'), 'fred')) === null);
check('file nobody is known for: no hint', (await otherChatsWarning(file('old.ts'), 'mia')) === null);
check('outside of a repo: no hint', (await otherChatsWarning(path.join(tmp, 'free.txt'), 'mia')) === null);
run('add', 'a.ts');
run('commit', '-q', '-m', 'a');
check('committed meanwhile: no hint', (await otherChatsWarning(file('a.ts'), 'third')) === null);

// kept over a restart; committed files are forgotten, so a later change by hand is not the old chat's
await wait(20);
await listChanges(repo);
saveMarks();
const stored = fs.readFileSync(path.join(process.env.DATA_DIR, 'file-marks.json'), 'utf8');
check('kept in the data folder, without the committed file', stored.includes('b.ts') && !stored.includes('"a.ts"'), stored.slice(0, 300));
run('add', 'b.ts');
run('commit', '-q', '-m', 'b');
await listChanges(repo);
write('b.ts', 'by hand', 3600_000);
check('after a commit the marks are gone', (await chatsOf())['b.ts'] === '');

// what a Claude session's hooks report
const { BotSession } = await import('./session.ts');
const session = new BotSession({ id: 'claudia', name: 'Claudia', role: '', tone: '', model: 'default', avatar: '', machine: '', folder: repo, approval: 'risky' } as never, { tools: () => ({}) } as never, 'claudia');
const hooks = (session as unknown as { options(): { hooks: Record<string, { matcher?: string; hooks: ((i: unknown) => Promise<{ hookSpecificOutput?: { permissionDecision?: string } }>)[] }[]> } }).options().hooks;
const fire = async (event: string, tool: string, input: unknown, more = {}) => {
    const out = [];
    for (const h of hooks[event]) if (!h.matcher || new RegExp(`^(?:${h.matcher})$`).test(tool)) for (const f of h.hooks) out.push(await f({ hook_event_name: event, tool_name: tool, tool_input: input, ...more }));
    return out.map((o) => o.hookSpecificOutput?.permissionDecision).filter(Boolean);
};
write('c.ts');
await fire('PostToolUse', 'Edit', { file_path: file('c.ts') });
write('d.ts');
await fire('PostToolUse', 'Bash', { command: 'node mod.mjs' }, { duration_ms: 500 });
got = await chatsOf();
check('session: an edit and a command are noted', got['c.ts'].includes('claudia') && got['d.ts'] === 'claudia', got);
markFile(file('c.ts'), 'mia');
check('session: the first edit of a file of another chat is held, the second not', (await fire('PreToolUse', 'Edit', { file_path: file('c.ts') })).join() === 'deny' && (await fire('PreToolUse', 'Edit', { file_path: file('c.ts') })).join() === '');

const { removeTree } = await import('./remove-tree.ts');
await removeTree(tmp);
console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
