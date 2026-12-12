// Tests for the tasks.md in the panel "For you to do":  node local/src/tasks-file.test.ts
// The parser on the formats in use (blocks by priority with numbers and an overview, free blocks, steps as indented
// checkboxes, a plain list), the file in any case, and the frames: tasks_get reads it, task_change becomes a job for
// the bot in its conversation "Tasks", pending until the turn ends.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tasks-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tasks-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tasks-folder-'));
process.env.ALLOWED_ROOTS = folder;
const { archiveTasks, archiveTasksFile, markPlan, planHead, removeTask, blockPrio, dueOf, findTasksFile, markDoing, parseTasks, readArchive, readTasks, tickTask } = await import('./tasks-file.ts');
const { addTodo, resolveTodo } = await import('./todos.ts');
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

// priority from the block's heading, German or English, by word or circle; a marker of the task's own outvotes it
check('priority of the blocks: High 2, Medium 3, the others none', p.blocks.map((b) => b.prio ?? '-').join() === '2,3,-,-', p.blocks.map((b) => b.prio));
check('the tasks carry their block\'s priority', t65.prio === 2 && t26.prio === 3 && paid.prio === undefined, [t65.prio, t26.prio, paid.prio]);
check('headings in both languages', [blockPrio('🔴 Kritisch'), blockPrio('Critical'), blockPrio('<a id="x"></a>🟠 Hoch'), blockPrio('Mittel'), blockPrio('🟢 Niedrig'), blockPrio('Low priority'), blockPrio('P2 – next'), blockPrio('📋 Pläne'), blockPrio('Hochladen'), blockPrio('Later')].map((x) => x ?? '-').join() === '1,1,2,3,4,4,2,-,-,-');
const own = parseTasks('## Ideas\n- [ ] !1 **Fix the login**\n- [ ] **#7** P3 **Tidy up**\n## 🟡 Medium\n- [ ] !1 Urgent anyway\n');
check('a priority of the task\'s own, also over its block', own.blocks[0].tasks[0].prio === 1 && own.blocks[0].tasks[0].title === 'Fix the login' && own.blocks[0].tasks[1].prio === 3 && own.blocks[0].tasks[1].num === 7 && own.blocks[1].tasks[0].prio === 1, own.blocks.map((b) => b.tasks));

// due dates: "📅 2026-12-20" as the bots write it, the other spellings read too; the title stays without it
check('due dates in every spelling', [dueOf('**A** 📅 2026-12-20'), dueOf('B — fällig bis 3.1.2027'), dueOf('C due 2026-02-28'), dueOf('D Due: 2026-03-01'), dueOf('E fällig am 2026-12-24'), dueOf('F 📅 2026-02-30'), dueOf('G on 2026-12-20')].map((x) => x ?? '-').join() === '2026-12-20,2027-01-03,2026-02-28,2026-03-01,2026-12-24,-,-');
const dated = parseTasks('## High\n- [ ] **#9** **Ship the board** — soon 📅 2026-12-20\n- [ ] Call Erik 📅 2026-12-21\n');
check('the task carries its due date, the title is without it', dated.blocks[0].tasks[0].due === '2026-12-20' && dated.blocks[0].tasks[0].title === 'Ship the board' && dated.blocks[0].tasks[1].due === '2026-12-21' && dated.blocks[0].tasks[1].title === 'Call Erik', dated.blocks[0].tasks);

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
// Begun and not finished: "- [/]" (also "- [~]"), in progress on the board without a chat
const begun = parseTasks('## High\n- [/] **#1** Started\n- [~] **#2** Started too\n- [ ] **#3** Open\n- [x] **#4** Done\n');
const [b1, b2, b3, b4] = begun.blocks[0].tasks;
check('[/] and [~]: a task begun, not done', b1.doing === true && !b1.checked && b2.doing === true && !b2.checked && b1.title === 'Started', begun.blocks[0].tasks);
check('[ ] and [x]: not begun', !b3.doing && !b3.checked && !b4.doing && b4.checked);
check('a block with a begun task is no block of done ones', !begun.blocks[0].done);
const begunText = '## High\r\n- [ ] **#1** Open\r\n  more text\r\n- [x] **#2** Done\r\n';
const marked = markDoing(begunText, '#1', true)!;
check('markDoing: [/] in its place, the rest and the line ends as they were', marked === begunText.replace('- [ ] **#1**', '- [/] **#1**'), marked);
check('markDoing back: [ ] again', markDoing(marked, '#1', false) === begunText);
check('markDoing: a done task or none is refused', markDoing(begunText, '#2', true) === null && markDoing(begunText, '#9', true) === null);
const tickedBegun = tickTask('## High\n- [/] **#1** Started\n## Done\n', '#1', true, '', '2026-12-06')!;
check('ticking a begun task off: [x]', /- \[x\] \*\*#1\*\* Started/.test(tickedBegun.text) && !tickedBegun.text.includes('[/]'), tickedBegun.text);
const crlf = tickTask(numbered.replace(/\n/g, '\r\n'), '#26', true)!;
check('Windows line ends stay', crlf.text.split('\r\n').length === numbered.split('\n').length && !/[^\r]\n/.test(crlf.text));
const flat = tickTask('- [ ] Buy milk\n- [ ] Call Erik\n', parseTasks('- [ ] Buy milk\n').blocks[0].tasks[0].key, true, '', '2026-12-06')!;
check('without a block of done ones: the box and the day', flat.text === '- [x] Buy milk ✅ 2026-12-06\n- [ ] Call Erik\n', flat.text);
check('an unknown task: null', tickTask(numbered, '#999', true) === null);

// the day it was ticked off: "✅ 2026-12-06" at the end of the first line, before a hidden comment; unticking takes it away
const stampedPoint = tickTask('## Open\n- [ ] @you **Token** <!-- todo:t1 bot:hub -->\n## Done\n', parseTasks('- [ ] @you **Token** <!-- todo:t1 -->').blocks[0].tasks[0].key, true, '', '2026-12-06')!;
check('the day before the hidden comment', stampedPoint.text.includes('- [x] @you **Token** ✅ 2026-12-06 <!-- todo:t1 bot:hub -->'), stampedPoint.text);
const doneItem = parseTasks(stampedPoint.text).blocks.flatMap((b) => b.tasks)[0];
check('read as doneAt, the title without it', doneItem.doneAt === '2026-12-06' && doneItem.title === 'Token' && doneItem.todo === 't1', doneItem);
const unstamped = tickTask(stampedPoint.text, doneItem.key, false, 'Open', '2026-12-07')!;
check('unticked: the day goes', !unstamped.text.includes('✅') && parseTasks(unstamped.text).blocks[0].tasks[0].doneAt === undefined, unstamped.text);
check('ticked twice keeps the first day', tickTask('- [x] A ✅ 2026-12-01\n', parseTasks('- [x] A').blocks[0].tasks[0].key, true, '', '2026-12-06')!.text === '- [x] A ✅ 2026-12-01\n');
check('a person and the day in one line', JSON.stringify(parseTasks('- [x] **A** 👤 Sven ✅ 2026-12-01').blocks[0].tasks[0].who) === '["Sven"]');

// tasks-done.md: ticked off 14 days ago or longer moves there, by month, newest first; undated ones get today
const words = { title: 'Done tasks', intro: 'Moved here.' };
const old = `# Tasks

## Open

- [ ] **#5** Still to do

## Done

- [x] **#4** Yesterday ✅ 2026-12-05
- [x] **#3** Two weeks ✅ 2026-11-22
  ↳ Answer: yes
- [x] **#2** Older ✅ 2026-10-30
- [x] **#1** Without a day
`;
const a1 = archiveTasks(old, '', '2026-12-06', words)!;
const left = parseTasks(a1.text).blocks;
check('archive: the old ones out, the recent and undated stay', a1.moved === 2 && a1.stamped === 1 && left[1].tasks.map((x) => x.key).join() === '#4,#1', left.map((b) => b.tasks.map((x) => x.key)));
check('archive: an undated one gets today', a1.text.includes('**#1** Without a day ✅ 2026-12-06'), a1.text);
check('archive: no run of blank lines left', !/\n\n\n/.test(a1.text), a1.text);
const ab = parseTasks(a1.archive).blocks;
check('the new tasks-done.md: title, months newest first, the answer goes along', a1.archive.startsWith('# Done tasks\n\nMoved here.\n') && ab.map((b) => b.name).join() === '2026-11,2026-10' && a1.archive.includes('↳ Answer: yes'), a1.archive);
const a2 = archiveTasks('## Done\n- [x] **#7** Later ✅ 2026-12-01\n- [x] **#6** In October too ✅ 2026-10-02\n', a1.archive, '2026-12-20', words)!;
const ab2 = parseTasks(a2.archive).blocks;
check('an existing archive: a new month on top, a known month gets it on top', ab2.map((b) => b.name).join() === '2026-12,2026-11,2026-10' && ab2[2].tasks.map((x) => x.key).join() === '#6,#2', ab2.map((b) => `${b.name}:${b.tasks.map((x) => x.key)}`));
// deleting in the app takes the task's line in an overview along, so a bot does not take it for lost and write it back
const removed = removeTask(numbered, '#65')!;
check('deleted: the task and its overview line go, the rest stays', !removed.includes('#65') && removed.includes('## 🟠 High') && removed.includes('#26') && parseTasks(removed).blocks.flatMap((b) => b.tasks).length === parseTasks(numbered).blocks.flatMap((b) => b.tasks).length - 1, removed);
check('a mention in another task stays', removeTask('## A\n- [ ] **#1** One, see [#2](#t2)\n- [ ] **#2** Two\n', '#2') === '## A\n- [ ] **#1** One, see [#2](#t2)\n');
check('nothing to do: null', archiveTasks('- [ ] a\n- [x] b ✅ 2026-12-05\n', '', '2026-12-06', words) === null);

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

// deleting needs no bot (wish of the user, 2026-12-04): the file changes at once, with the task's own lines
const beforeDelete = fs.readFileSync(path.join(folder, 'TASKS.md'), 'utf8');
const turnsAtDelete = turns.length;
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'c-3', action: 'delete', key: '#41', title: 'Cron job in KAS' } }, 'c1');
const deleted = fs.readFileSync(path.join(folder, 'TASKS.md'), 'utf8');
check('delete: no job for the bot', turns.length === turnsAtDelete, turns.at(-1)?.content);
check('delete: the task is gone from the file, the others stay', !parseTasks(deleted).blocks.flatMap((b) => b.tasks).some((x) => x.key === '#41')
    && parseTasks(deleted).blocks.flatMap((b) => b.tasks).length === parseTasks(beforeDelete).blocks.flatMap((b) => b.tasks).length - 1, deleted);
check('delete: only its line went', deleted === beforeDelete.replace(/^- \[ \] <a id="t41"><\/a>.*\n/m, ''));
check('delete: the browsers get the list without it, nothing pending for it', !(last('tasks') as unknown as { pending: { id: string }[] }).pending.some((x) => x.id === 'c-3'));
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'c-4', action: 'delete', key: '#41', title: 'Cron job in KAS' } }, 'c1');
check('delete again: not found', String(last('error')?.message).length > 0 && turns.length === turnsAtDelete, last('error'));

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
check('the job: the task\'s full text, not to tick it off itself, when to ask for a review', turns.length === before + 1 && wjob?.chatId === `hub~${work?.id}` && wjob.content.includes('Waits for the push.') && wjob.content.includes('Do not tick the task off in TASKS.md yourself') && wjob.content.includes('"Review: "'), wjob);
check('the browser is told where it runs', last('task_work')?.chatId === `hub~${work?.id}`, last('task_work'));
check('the tasks name it as being implemented', (last('tasks') as unknown as { work: Record<string, string> }).work['#26'] === `hub~${work?.id}`, last('tasks'));
m.handle({ type: 'task_work', botId: 'hub', key: '#26' }, 'c1');
check('again: the same conversation, no second job', turns.length === before + 1 && bots.findBot('hub')?.conversations?.filter((c) => c.task === '#26').length === 1);
m.handle({ type: 'task_work', botId: 'hub', key: '#999' }, 'c1');
check('a task no longer in the file: refused', String(last('error')?.message).includes('no longer'), last('error'));

// "Evaluate" (wish of the user, 2026-12-05): the task's chat opens with the task explained and weighed, nothing done;
// "Implement" afterwards goes on in that chat
check('task_work with evaluate passes the check', checkClientFrame({ type: 'task_work', botId: 'hub', key: '#65', evaluate: true }).ok);
const beforeEval = turns.length;
m.handle({ type: 'task_work', botId: 'hub', key: '#65', evaluate: true, note: 'Mainly the cost' }, 'c1');
const evalConv = bots.findBot('hub')?.conversations?.find((c) => c.task === '#65');
const ejob = turns.at(-1);
check('evaluate: a chat of its own, marked as evaluating', !!evalConv?.taskEval && ejob?.chatId === `hub~${evalConv.id}` && turns.length === beforeEval + 1, evalConv);
check('the job: explain and weigh it, implement nothing yet', !!ejob?.content.startsWith('Evaluate this task') && ejob.content.includes('Do not implement it yet') && ejob.content.includes('Wish of the user'), ejob?.content);
check('the note of the user goes along', !!ejob?.content.endsWith('look at this in particular: Mainly the cost'), ejob?.content);
check('the tasks name it as evaluating', ((last('tasks') as unknown as { evaluating?: string[] }).evaluating ?? []).includes('#65'), last('tasks'));
(m as unknown as { autoTick: (s: unknown, chatId: string, e: unknown) => void }).autoTick({ bot: { id: 'hub' } }, `hub~${evalConv?.id}`, { tools: [] });
check('the end of an evaluating turn does not tick the task off', readTasks(bots.findBot('hub')!).blocks.flatMap((b) => b.tasks).find((x) => x.key === '#65')?.checked === false);
m.handle({ type: 'task_work', botId: 'hub', key: '#65', evaluate: true }, 'c1');
check('evaluate again: the same chat, no second job', turns.length === beforeEval + 1);
m.handle({ type: 'task_work', botId: 'hub', key: '#65', evaluate: true, note: 'And the risks?' }, 'c1');
check('evaluate again with a note: the note goes into that chat', turns.length === beforeEval + 2 && turns.at(-1)?.chatId === ejob?.chatId && turns.at(-1)?.content === 'The user adds, look at this in particular: And the risks?', turns.at(-1));
turns.pop();
m.handle({ type: 'task_work', botId: 'hub', key: '#65' }, 'c1');
const ijob = turns.at(-1);
check('"Implement" after it: the work starts in the same chat', turns.length === beforeEval + 2 && ijob?.chatId === `hub~${evalConv?.id}` && ijob.content.includes('as we discussed here')
    && !bots.findBot('hub')?.conversations?.find((c) => c.id === evalConv?.id)?.taskEval && !((last('tasks') as unknown as { evaluating?: string[] }).evaluating ?? []).includes('#65'), ijob?.content);
m.handle({ type: 'task_work', botId: 'hub', key: '#65' }, 'c1');
check('"Implement" once more: no second job', turns.length === beforeEval + 2);
// "Evaluate" on a card in progress (wish of the user, 2026-12-11): the implementing chat says where the task stands
m.handle({ type: 'task_work', botId: 'hub', key: '#65', evaluate: true, note: 'Is the test done?' }, 'c1');
const pjob = turns.at(-1);
check('evaluate in progress: a job in the same chat, where it stands, the note along', turns.length === beforeEval + 3 && pjob?.chatId === `hub~${evalConv?.id}`
    && !!pjob?.content.startsWith('Evaluate where this task stands') && pjob.content.endsWith('look at this in particular: Is the test done?')
    && !bots.findBot('hub')?.conversations?.find((c) => c.id === evalConv?.id)?.taskEval, pjob?.content);
(m as unknown as { autoTick: (s: unknown, chatId: string, e: unknown) => void }).autoTick({ bot: { id: 'hub' } }, `hub~${evalConv?.id}`, { tools: [] });
check('the end of that turn does not tick the task off', readTasks(bots.findBot('hub')!).blocks.flatMap((b) => b.tasks).find((x) => x.key === '#65')?.checked === false);

// the due date: a job for the bot, in the format the app reads
check('task_change "due" passes the check, a wrong date does not', checkClientFrame({ type: 'task_change', botId: 'hub', change: { id: 'd-1', action: 'due', key: '#65', title: 'x', due: '2026-12-20' } }).ok
    && checkClientFrame({ type: 'task_change', botId: 'hub', change: { id: 'd-1', action: 'due', key: '#65', title: 'x', due: '' } }).ok
    && !checkClientFrame({ type: 'task_change', botId: 'hub', change: { id: 'd-1', action: 'due', key: '#65', title: 'x', due: '20.12.2026' } }).ok);
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'd-1', action: 'due', key: '#65', title: 'Parallel work in one folder', due: '2026-12-20' } }, 'c1');
check('due: the job names the date as 📅 and the task\'s line', turns.at(-1)?.content.includes('"📅 2026-12-20"') === true && turns.at(-1)?.content.includes('(line 17)') === true, turns.at(-1)?.content);
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'd-2', action: 'due', key: '#65', title: 'Parallel work in one folder', due: '' } }, 'c1');
check('due cleared: a job to take it off', turns.at(-1)?.content.startsWith('Take the due date') === true, turns.at(-1)?.content);
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'd-3', action: 'add', title: 'New one', block: 'High', due: '2026-12-24' } }, 'c1');
check('a new task with a due date', turns.at(-1)?.content.includes('📅 2026-12-24') === true, turns.at(-1)?.content);
const people = parseTasks('## High\n- [ ] **#5** Ship it 👤 Sven, Anna 📅 2026-12-20\n- [ ] #6 Other 👤 Marco <!-- todo:todo-1 -->\n').blocks[0].tasks;
check('"👤 Sven, Anna": the people, out of the title, the due date still read', JSON.stringify(people.map((x) => [x.title, x.who, x.due ?? null])) === '[["Ship it",["Sven","Anna"],"2026-12-20"],["Other",["Marco"],null]]', people);
check('task_change "assign" passes the check, a name with a comma or a marker does not', checkClientFrame({ type: 'task_change', botId: 'hub', change: { id: 'a-1', action: 'assign', key: '#65', title: 'x', who: ['Sven'] } }).ok
    && checkClientFrame({ type: 'task_change', botId: 'hub', change: { id: 'a-1', action: 'assign', key: '#65', title: 'x', who: [] } }).ok
    && !checkClientFrame({ type: 'task_change', botId: 'hub', change: { id: 'a-1', action: 'assign', key: '#65', title: 'x', who: ['Sven, Anna'] } }).ok
    && !checkClientFrame({ type: 'task_change', botId: 'hub', change: { id: 'a-1', action: 'assign', key: '#65', title: 'x', who: ['📅 2026'] } }).ok);
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'a-2', action: 'assign', key: '#65', title: 'Parallel work in one folder', who: ['Sven'] } }, 'c1');
check('assign: the job names the person as "👤 Sven" and the task\'s line', (turns.at(-1)?.content ?? '').includes('"👤 Sven"') && (turns.at(-1)?.content ?? '').includes('(line 17)'), turns.at(-1)?.content);
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'a-3', action: 'assign', key: '#65', title: 'Parallel work in one folder', who: [] } }, 'c1');
check('assign nobody: a job to take it off', (turns.at(-1)?.content ?? '').startsWith('Take the assignment'), turns.at(-1)?.content);
check('task_change "edit" passes the check, an empty new title does not', checkClientFrame({ type: 'task_change', botId: 'hub', change: { id: 'e-1', action: 'edit', key: '#65', title: 'x', newTitle: 'y', text: '' } }).ok
    && !checkClientFrame({ type: 'task_change', botId: 'hub', change: { id: 'e-1', action: 'edit', key: '#65', title: 'x', newTitle: ' ' } }).ok);
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'e-2', action: 'edit', key: '#65', title: 'Parallel work in one folder', newTitle: 'Parallel work', text: 'Two chats, one folder.' } }, 'c1');
const edit = turns.at(-1)?.content ?? '';
check('edit: the job names the task and line, the new title and the new description', edit.includes('"Parallel work in one folder" (line 17)') && edit.includes('New title: Parallel work') && edit.includes('New description') && edit.includes('Two chats, one folder.'), edit);
m.handle({ type: 'task_change', botId: 'hub', change: { id: 'e-3', action: 'edit', key: '#65', title: 'Parallel work in one folder', text: '' } }, 'c1');
check('edit: an emptied description is taken away, the title stays', (turns.at(-1)?.content ?? '').includes('Take the description below the title away') && !(turns.at(-1)?.content ?? '').includes('New title'), turns.at(-1)?.content);

// ticked off on its own when the chat working on it ends with nothing open for the user (wish of the user, 2026-12-04)
type Ticker = { autoTick: (s: { bot: { id: string } }, chatId: string, e: { error?: string; stopped?: boolean; tools: unknown[] }) => void };
const workChat = `hub~${work?.id}`;
const keyOf26 = () => parseTasks(fs.readFileSync(path.join(folder, 'TASKS.md'), 'utf8')).blocks.flatMap((b) => b.tasks).find((x) => x.key === '#26');
const ticker = m as unknown as Ticker;
ticker.autoTick({ bot: { id: 'hub' } }, workChat, { error: 'failed', tools: [] });
ticker.autoTick({ bot: { id: 'hub' } }, workChat, { stopped: true, tools: [] });
check('an error or a stop: not ticked off', keyOf26()?.checked === false);
const review = addTodo({ botId: 'hub', chatId: workChat, title: 'Review: #26 Thin profiles', steps: 'Look at the page.' });
ticker.autoTick({ bot: { id: 'hub' } }, workChat, { tools: [] });
check('a point for the user from its chat (a review): not ticked off', keyOf26()?.checked === false);
resolveTodo(review.id, 'done', '');
ticker.autoTick({ bot: { id: 'hub' } }, 'hub', { tools: [] });
check('the end of another chat ticks nothing', keyOf26()?.checked === false);
ticker.autoTick({ bot: { id: 'hub' } }, workChat, { tools: [] });
check('done with nothing open: ticked off, on top of the done ones', keyOf26()?.checked === true && parseTasks(fs.readFileSync(path.join(folder, 'TASKS.md'), 'utf8')).blocks.at(-1)?.tasks[0].key === '#26');
check('a done one keeps the priority of the block it came from', readTasks(bots.findBot('hub')!).blocks.at(-1)?.tasks[0].prio === 3);
const once = fs.readFileSync(path.join(folder, 'TASKS.md'), 'utf8');
ticker.autoTick({ bot: { id: 'hub' } }, workChat, { tools: [] });
check('ticked already: the file stays as it is', fs.readFileSync(path.join(folder, 'TASKS.md'), 'utf8') === once);
const settings = await import('./settings.ts');
settings.saveSettings({ tasksAutoTick: false });
m.handle({ type: 'task_tick', botId: 'hub', key: '#26', done: false }, 'c1');
ticker.autoTick({ bot: { id: 'hub' } }, workChat, { tools: [] });
check('switched off in the settings: not ticked off', keyOf26()?.checked === false);

// changes from outside (by hand, a git pull) reach the browsers without a turn of the bot (wish of the user, 2026-12-05)
const tasksFrames = () => frames.filter((f) => f.type === 'tasks').length;
const sent = tasksFrames();
const outside = fs.readFileSync(path.join(folder, 'TASKS.md'), 'utf8').replace('## 🟠 High\n', '## 🟠 High\n\n- [ ] **#99** Written by hand\n');
fs.writeFileSync(path.join(folder, 'TASKS.md'), outside);
fs.writeFileSync(path.join(folder, 'TASKS.md'), outside + '\n');
await new Promise((r) => setTimeout(r, 900));
const watched = (last('tasks')?.blocks as { tasks: { key: string }[] }[] | undefined)?.flatMap((b) => b.tasks).some((x) => x.key === '#99');
check('a change by hand is sent at once, a burst of writes once', watched === true && tasksFrames() === sent + 1, { watched, frames: tasksFrames() - sent });
fs.writeFileSync(path.join(folder, 'notes.md'), 'other file');
await new Promise((r) => setTimeout(r, 600));
check('another file of the folder sends nothing', tasksFrames() === sent + 1);

// once a day, on tasks_get: the old ticked tasks move to the tasks-done.md, which tasks_archive_get sends for the search
const arcFolder = path.join(folder, 'arc');
fs.mkdirSync(arcFolder);
fs.writeFileSync(path.join(arcFolder, 'tasks.md'), '## Open\n- [ ] **#2** Open one\n## Done\n- [x] **#1** Long done ✅ 2020-01-15\n  The details.\n');
bots.saveBot({ ...base, id: 'arc', name: 'Archie', folder: arcFolder });
m.handle({ type: 'tasks_get', botId: 'arc' }, 'c1');
const arcKeys = ((last('tasks')?.blocks ?? []) as { tasks: { key: string }[] }[]).flatMap((b) => b.tasks).map((x) => x.key).join();
check('tasks_get moves the old done ones out of the tasks.md', arcKeys === '#2' && fs.readFileSync(path.join(arcFolder, 'tasks-done.md'), 'utf8').includes('## 2020-01'), arcKeys);
check('tasks_archive_get passes the check', checkClientFrame({ type: 'tasks_archive_get', botId: 'arc' }).ok);
m.handle({ type: 'tasks_archive_get', botId: 'arc' }, 'c1');
const arc = last('tasks_archive') as { file?: string; tasks: { key: string; doneAt?: string }[]; texts: Record<string, string> } | undefined;
check('tasks_archive: the tasks with their day and text', arc?.file === 'tasks-done.md' && arc.tasks[0]?.key === '#1' && arc.tasks[0].doneAt === '2020-01-15' && arc.texts['#1']?.includes('The details.') === true, arc);
check('readArchive without a file: empty', readArchive({ ...bots.findBot('arc')!, folder: path.join(folder, 'none') }).tasks.length === 0);
check('archiveTasksFile a second time: nothing to move', archiveTasksFile(bots.findBot('arc')!, { title: 'T', intro: 'I' }) === 0);
// the plans of the folder (.claude/plans/), listed under "Plans" (wish of the user, 2026-12-10)
const planDir = path.join(arcFolder, '.claude', 'plans');
fs.mkdirSync(path.join(planDir, '2026-12-01-relay-abo'), { recursive: true });
fs.writeFileSync(path.join(planDir, '2026-12-08-board.md'), '# Board over the tasks.md\n\nStand 2026-12-08.\n');
fs.writeFileSync(path.join(planDir, '2026-11-02-old.md'), '# Old idea\n\n**Status:** erledigt (2026-11-20)\n');
fs.writeFileSync(path.join(planDir, '2026-12-01-relay-abo', 'README.md'), '# Relay subscription\n');
fs.writeFileSync(path.join(planDir, 'notes.txt'), 'not a plan');
m.handle({ type: 'tasks_get', botId: 'arc' }, 'c1');
const plans = (last('tasks') as unknown as { plans?: { file: string; title: string; date?: string; done: boolean }[] }).plans ?? [];
check('plans: newest first, a folder by its main file, other files left out', plans.map((x) => x.file).join() === '.claude/plans/2026-12-08-board.md,.claude/plans/2026-12-01-relay-abo/README.md,.claude/plans/2026-11-02-old.md', plans);
check('plans: title, date and status', plans[0].title === 'Board over the tasks.md' && plans[0].date === '2026-12-08' && !plans[0].done && plans[2].done, plans);
check('status lines in the ways plans write them', [planHead('# A\nStatus: Entwurf\n', 'a').done, planHead('# A\n- **Status:** done\n', 'a').done, planHead('# A\nstatus: abgeschlossen am 3.12.\n', 'a').done, planHead('# A\nStand: umgesetzt\n', 'a').done].join() === 'false,true,true,false');
check('marking: below the title, or the status line replaced', markPlan('# A\n\nText\n', 'Status: done (2026-12-10)') === '# A\n\nStatus: done (2026-12-10)\n\nText\n' && markPlan('# A\nStatus: draft\nText', 'Status: open') === '# A\nStatus: open\nText');
check('plan_done passes the check, a path outside the plans does not', checkClientFrame({ type: 'plan_done', botId: 'arc', file: '.claude/plans/2026-12-08-board.md', done: true }).ok && !checkClientFrame({ type: 'plan_done', botId: 'arc', file: '.claude/plans/../../tasks.md', done: true }).ok && !checkClientFrame({ type: 'plan_done', botId: 'arc', file: 'tasks.md', done: true }).ok);
m.handle({ type: 'plan_done', botId: 'arc', file: '.claude/plans/2026-12-08-board.md', done: true }, 'c1');
const markedPlan = (last('tasks') as unknown as { plans: { file: string; done: boolean }[] }).plans.find((x) => x.file.endsWith('board.md'));
check('plan_done: written into the plan, sent as done', markedPlan?.done === true && fs.readFileSync(path.join(planDir, '2026-12-08-board.md'), 'utf8').startsWith('# Board over the tasks.md\n\nStatus: '), fs.readFileSync(path.join(planDir, '2026-12-08-board.md'), 'utf8'));
m.handle({ type: 'plan_done', botId: 'arc', file: '.claude/plans/2026-12-08-board.md', done: false }, 'c1');
check('plan_done false: open again', (last('tasks') as unknown as { plans: { file: string; done: boolean }[] }).plans.find((x) => x.file.endsWith('board.md'))?.done === false);
(m as unknown as { close: () => void }).close();

fs.rmSync(folder, { recursive: true, force: true });
if (failures) {
    console.log(`${failures} FAILED`);
    process.exit(1);
}
