// Tests for the tasks.md in the panel "For you to do":  node local/src/tasks-file.test.ts
// The parser on the formats in use (blocks by priority with numbers and an overview, free blocks, steps as indented
// checkboxes, a plain list), the file in any case, and the frames: tasks_get reads it, task_change becomes a job for
// the bot in its conversation "Tasks", pending until the turn ends.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tasks-'));
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tasks-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tasks-folder-'));
process.env.ALLOWED_ROOTS = folder;
const { findTasksFile, parseTasks, tickTask } = await import('./tasks-file.ts');
const bots = await import('./bots.ts');
const { BotManager } = await import('./agent.ts');
const { checkClientFrame } = await import('./frames.ts');
const { readHistory } = await import('./history.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const numbered = `# Project – TODO

Sorted by priority. Done ones move to the end.

---

## 📊 Overview (2026-11-15)

**[🟠 High (1)](#sec-hoch)**
- [**#65**](#t65) [Bots] Parallel work in one folder

---

<a id="sec-hoch"></a>
## 🟠 High

- [ ] <a id="t65"></a>**#65** **[Bots] Parallel work in one folder** — Wish of the user. Details follow.
  More on a second line.

<a id="sec-mittel"></a>
## 🟡 Medium

- [ ] <a id="t26"></a>**#26** 🔁 ⏳ **[SEO] Thin profiles on noindex** — Waits for the push.
- [ ] <a id="t41"></a>**#41** 🙋 **[Ops] Cron job in KAS** — By hand.

## Monetisation (ideas)

- [ ] **Paid listing** for companies

<a id="sec-erledigt"></a>
## ✅ Done

- [x] <a id="t3"></a>**#3** **[UI] Dark mode** — Done 2026-10-01.
`;
const p = parseTasks(numbered);
check('blocks in the order of the file, the overview left out', p.blocks.map((b) => b.name).join('|') === 'High|Medium|Monetisation (ideas)|Done', p.blocks.map((b) => b.name));
const t65 = p.blocks[0].tasks[0];
check('number, tag and title', t65.key === '#65' && t65.num === 65 && t65.tag === 'Bots' && t65.title === 'Parallel work in one folder' && !t65.checked && t65.line === 17, t65);
check('the full text with the second line, without the anchor', p.texts.get('#65')?.includes('More on a second line.') === true && !p.texts.get('#65')?.includes('<a'), p.texts.get('#65'));
const t26 = p.blocks[1].tasks[0];
check('markers between number and title', JSON.stringify(t26.marks) === '["🔁","⏳"]' && t26.title === 'Thin profiles on noindex' && t26.tag === 'SEO', t26);
check('a marker the file has of its own', p.blocks[1].tasks[1].marks?.[0] === '🙋' && p.blocks[1].tasks[1].title === 'Cron job in KAS', p.blocks[1].tasks[1]);
const paid = p.blocks[2].tasks[0];
check('without a number: a key from the title, the bold part as title', paid.key.length === 10 && paid.title === 'Paid listing' && !paid.num, paid);
check('the block of done ones', p.blocks[3].done && p.blocks[3].tasks[0].checked && !p.blocks[0].done);

const steps = parseTasks(`## youtube/

- [ ] **1. Thinning drops real content.**
  - [ ] Chunking instead
  - [x] Raise the limit
- [ ] **2. Audio as a second leg.**
`);
check('indented checkboxes are steps of the task above', steps.blocks[0].tasks.length === 2 && steps.texts.get(steps.blocks[0].tasks[0].key)?.includes('Raise the limit') === true, steps.blocks[0].tasks);
check('a block named like a folder', steps.blocks[0].name === 'youtube/');

const plain = parseTasks('- [ ] Buy milk\n- [x] Call Erik — about the offer\n- [ ] Buy milk\n');
check('a plain list: one block without a name', plain.blocks.length === 1 && plain.blocks[0].name === '' && plain.blocks[0].tasks.length === 3);
check('title up to the dash', plain.blocks[0].tasks[1].title === 'Call Erik');
check('the same title twice: keys stay apart', new Set(plain.blocks[0].tasks.map((x) => x.key)).size === 3);
check('all done: the block counts as done', parseTasks('## Old\n- [x] a\n').blocks[0].done);
check('checkboxes in a code block are no tasks', parseTasks('## A\n```\n- [ ] not one\n```\n- [ ] one\n').blocks[0].tasks.length === 1);

// ticking off and on, written here without the bot
const ticked = tickTask(numbered, '#26', true)!;
const tb = parseTasks(ticked.text).blocks;
check('ticked: out of its block, on top of the done ones, with the box set', ticked.from === 'Medium' && tb[1].tasks.map((x) => x.key).join() === '#41' && tb[3].tasks.map((x) => x.key).join() === '#26,#3' && tb[3].tasks[0].checked, tb.map((b) => b.tasks.map((x) => x.key)));
check('its text goes along, nothing else changes', ticked.text.includes('Waits for the push.') && ticked.text.split('\n').length === numbered.split('\n').length && ticked.text.includes('[**#65**](#t65)'));
const back = tickTask(ticked.text, '#26', false, 'Medium')!;
const bb = parseTasks(back.text).blocks;
check('unticked: back on top of the block it came from', bb[1].tasks.map((x) => x.key).join() === '#26,#41' && !bb[1].tasks[0].checked && bb[3].tasks.map((x) => x.key).join() === '#3', bb.map((b) => b.tasks.map((x) => x.key)));
const two = tickTask(numbered, '#65', true)!;
check('the last task of a block: the block\'s heading stays', two.text.includes('## 🟠 High') && parseTasks(two.text).blocks[0].name === 'Medium');
const up = tickTask(numbered, '#3', false)!;
check('unticked without a known block: on top of the first open one', parseTasks(up.text).blocks[0].tasks[0].key === '#3');
const crlf = tickTask(numbered.replace(/\n/g, '\r\n'), '#26', true)!;
check('Windows line ends stay', crlf.text.split('\r\n').length === numbered.split('\n').length && !/[^\r]\n/.test(crlf.text));
const flat = tickTask('- [ ] Buy milk\n- [ ] Call Erik\n', parseTasks('- [ ] Buy milk\n').blocks[0].tasks[0].key, true)!;
check('without a block of done ones: only the box', flat.text === '- [x] Buy milk\n- [ ] Call Erik\n', flat.text);
check('an unknown task: null', tickTask(numbered, '#999', true) === null);

// the file and the frames
check('no file', findTasksFile(folder) === null);
const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
bots.saveBot({ ...base, id: 'hub', name: 'Hugo' });
type Frame = { type: string; [k: string]: unknown };
const frames: Frame[] = [];
type Inner = { handle: (f: unknown, cid: string) => void; updateAgents: (o: string[]) => void; startTurn: (b: { id: string }, spec: { chatId: string; content: unknown; text: string }, onDone?: (r: unknown) => void) => void };
const m = new BotManager((f) => { frames.push(f as Frame); }) as unknown as Inner;
m.updateAgents(['workstation']);
const turns: { chatId: string; content: string; done?: (r: unknown) => void }[] = [];
m.startTurn = (_b, spec, onDone) => { turns.push({ chatId: spec.chatId, content: String(spec.content), done: onDone }); };
const last = (type: string) => frames.findLast((f) => f.type === type);

check('tasks_get passes the check', checkClientFrame({ type: 'tasks_get', botId: 'hub' }).ok);
m.handle({ type: 'tasks_get', botId: 'hub' }, 'c1');
check('without a file: no name, no blocks', last('tasks')?.file === undefined && (last('tasks')?.blocks as unknown[] | undefined)?.length === 0, last('tasks'));
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'x1', action: 'delete', key: '#1', title: 'a' } }, 'c1');
check('a change without a file: refused', String(last('error')?.message).includes('no tasks.md') && turns.length === 0, last('error'));

fs.writeFileSync(path.join(folder, 'TASKS.md'), numbered);
check('the file in another case', findTasksFile(folder) === 'TASKS.md');
m.handle({ type: 'tasks_get', botId: 'hub' }, 'c1');
const got = last('tasks') as unknown as { file: string; blocks: { name: string }[]; pending: unknown[] };
check('tasks_get: the blocks of the file', got.file === 'TASKS.md' && got.blocks.length === 4 && got.pending.length === 0, got);
m.handle({ type: 'task_detail', botId: 'hub', key: '#26' }, 'c1');
check('task_detail: the full text', String(last('task_detail')?.text).includes('Waits for the push.'), last('task_detail'));

const change = { id: 'c-1', action: 'add', title: 'Show the tasks.md', text: 'In the panel.', block: 'Medium' };
check('task_change passes the check', checkClientFrame({ type: 'task_change', botId: 'hub', change }).ok);
check('a change without a title is refused', !checkClientFrame({ type: 'task_change', botId: 'hub', change: { ...change, title: ' ' } }).ok);
m.handle({ type: 'task_change', botId: 'hub', change }, 'c1');
const conv = bots.findBot('hub')?.conversations?.find((c) => c.tasks);
check('a conversation "Tasks" of the bot', !!conv && conv.title === 'Tasks', bots.findBot('hub')?.conversations);
const job = turns.at(-1);
check('the job goes there, with block, title, description and the rules', job?.chatId === `hub~${conv?.id}` && job.content.includes('"Medium"') && job.content.includes('Show the tasks.md') && job.content.includes('In the panel.') && job.content.includes('Keep to the structure'), job);
check('the job is in that conversation\'s history', readHistory(`hub~${conv?.id}`).some((e) => e.role === 'user' && e.text.includes('Show the tasks.md')));
const pend = last('tasks') as unknown as { pending: { id: string }[]; chatId: string };
check('pending until the bot is done, with the conversation', pend.pending.length === 1 && pend.pending[0].id === 'c-1' && pend.chatId === `hub~${conv?.id}`, pend);
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'c-2', action: 'move', key: '#65', title: 'Parallel work in one folder', block: 'Medium' } }, 'c1');
check('move: names the task and its line', turns.at(-1)?.content.includes('(line 17)') === true && turns.at(-1)?.chatId === `hub~${conv?.id}`, turns.at(-1)?.content);
check('one conversation for all changes', bots.findBot('hub')?.conversations?.filter((c) => c.tasks).length === 1);
turns[0].done?.({ text: 'Added.' });
const after = last('tasks') as unknown as { pending: { id: string }[] };
check('the first done: only the second still pending', after.pending.length === 1 && after.pending[0].id === 'c-2', after);

m.handle({ type: 'task_change', botId: 'hub', change: { id: 'c-3', action: 'delete', key: '#41', title: 'Cron job in KAS' } }, 'c1');
check('delete: names the task and its line', turns.at(-1)?.content.startsWith('Delete the task "Cron job in KAS" (line') === true, turns.at(-1)?.content);

const turnsBefore = turns.length;
m.handle({ type: 'task_tick', botId: 'hub', key: '#26', done: true }, 'c1');
const onDisk = fs.readFileSync(path.join(folder, 'TASKS.md'), 'utf8');
check('task_tick passes the check', checkClientFrame({ type: 'task_tick', botId: 'hub', key: '#26', done: true }).ok);
check('task_tick: the file changed at once, no job for the bot', parseTasks(onDisk).blocks.at(-1)?.tasks[0].key === '#26' && turns.length === turnsBefore, parseTasks(onDisk).blocks.map((b) => b.name));
check('and the browsers get the new state', (last('tasks') as unknown as { blocks: { tasks: { key: string }[] }[] }).blocks.at(-1)?.tasks[0].key === '#26');
m.handle({ type: 'task_tick', botId: 'hub', key: '#26', done: false }, 'c1');
check('task_tick back: into the block it came from', parseTasks(fs.readFileSync(path.join(folder, 'TASKS.md'), 'utf8')).blocks[1].tasks[0].key === '#26');

// "Implement": a new conversation with the task as the job, the browser is led there; a second tap does not start it again
check('task_work passes the check', checkClientFrame({ type: 'task_work', botId: 'hub', key: '#26' }).ok);
const before = turns.length;
m.handle({ type: 'task_work', botId: 'hub', key: '#26' }, 'c1');
const work = bots.findBot('hub')?.conversations?.find((c) => c.task === '#26');
check('a conversation of its own, titled with the task', !!work && work.title === '#26 Thin profiles on noindex', work);
const wjob = turns.at(-1);
check('the job: the task\'s full text and to mark it done', turns.length === before + 1 && wjob?.chatId === `hub~${work?.id}` && wjob.content.includes('Waits for the push.') && wjob.content.includes('mark it as done in TASKS.md'), wjob);
check('the browser is told where it runs', last('task_work')?.chatId === `hub~${work?.id}`, last('task_work'));
check('the tasks name it as being implemented', (last('tasks') as unknown as { work: Record<string, string> }).work['#26'] === `hub~${work?.id}`, last('tasks'));
m.handle({ type: 'task_work', botId: 'hub', key: '#26' }, 'c1');
check('again: the same conversation, no second job', turns.length === before + 1 && bots.findBot('hub')?.conversations?.filter((c) => c.task === '#26').length === 1);
m.handle({ type: 'task_work', botId: 'hub', key: '#999' }, 'c1');
check('a task no longer in the file: refused', String(last('error')?.message).includes('no longer'), last('error'));

fs.rmSync(folder, { recursive: true, force: true });
if (failures) {
    console.log(`${failures} FAILED`);
    process.exit(1);
}
