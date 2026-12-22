// The tasks.md of a bot's folder in the panel "For you to do": opening the panel asks the bot's machine for it, the
// open tasks show grouped by their status (or by the priority of their block, a switch on top), nothing done, a task opens the board's window of its card, a new task goes to the bot as
// task_change and show as being entered; without a file a button lets the bot create one; the head has neither the icon
// nor the line of explanation any more.
import { bot } from './harness.mjs';

const blocks = [
    { name: 'High', done: false, tasks: [{ key: '#65', line: 17, checked: false, num: 65, tag: 'Bots', marks: ['🔁'], title: 'Parallel work in one folder' }] },
    { name: 'Medium', done: false, tasks: [{ key: '#26', line: 22, checked: false, num: 26, title: 'Thin profiles' }] },
    { name: 'Done', done: true, tasks: [{ key: '#3', line: 30, checked: true, num: 3, title: 'Dark mode' }] },
];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('hub', 'Hugo', { machine: 'desk' })] });
    const p = h.page;
    const icon = '.pane:not([hidden]) [data-el="chat-todos"]';
    await h.openChat('Hugo');
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    const asked = h.sent.find((f) => f.type === 'tasks_get');
    check('opening the panel asks for the tasks.md', asked && asked.botId === 'hub', asked);
    check('no icon and no explanation in the panel\'s head', !(await p.$('#todos .todo-avatar')) && !(await p.$('#todos-hint')));

    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', mtime: '2026-11-29T08:00:00Z', blocks, pending: [] });
    await h.wait(100);
    const shown = () => p.evaluate(() => [...document.querySelectorAll('#todo-list .task-block')].map((b) => `${b.querySelector('.task-block-name').textContent}:${b.querySelectorAll('.task-item').length}`));
    check('grouped by status: only the open ones, nothing done', JSON.stringify(await shown()) === '["Open:2"]', await shown());
    // the open plans of the folder on top, done tasks and blocks left out (wish of the user, 2026-12-15)
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', mtime: '2026-11-29T08:00:00Z', blocks, pending: [],
        plans: [{ file: '.claude/plans/2026-12-08-board.md', title: 'Board over the tasks.md', date: '2026-12-08', done: false }, { file: '.claude/plans/2026-11-01-old.md', title: 'Old idea', date: '2026-11-01', done: true }] });
    await h.wait(100);
    check('the switch on top, then the open plans, then the groups', JSON.stringify(await shown()) === '["Plans:1","Open:2"]'
        && !!(await p.$('#todo-list .tasks-file > .tasks-group:first-child'))
        && (await p.textContent('#todo-list .task-plans .task-title')) === 'Board over the tasks.md', await shown());
    check('each task with its block as a badge', (await p.textContent('#todo-list [data-task="#26"] .task-badge')) === 'Medium');
    await p.click('#todo-list .tasks-group .seg:has-text("Priority")');
    await h.wait(100);
    check('by priority: the open blocks, no done one', JSON.stringify(await shown()) === '["Plans:1","High:1","Medium:1"]', await shown());
    await p.click('#todo-list .tasks-group .seg:has-text("Status")');
    await h.wait(100);
    check('no heading with the file\'s name, "New task" in the bar at the bottom', !(await p.$('#todo-list .tasks-head')) && await p.isVisible('#todos .panel-foot .tasks-new'));
    const row = await p.textContent('#todo-list .task-item[data-task="#65"] .task-row');
    check('number, marker, tag and title', row.includes('#65') && row.includes('🔁') && row.includes('Bots') && row.includes('Parallel work in one folder'), row);

    // a plain row (wish of the user, 2026-12-07): no box, no buttons; a tap opens the board's window of the task
    check('no checkbox and no buttons in the rows', !(await p.$('#todo-list .task-check, #todo-list .task-work, #todo-list .task-delete')));
    await p.click('#todo-list .task-item[data-task="#65"] .task-row');
    await h.wait(100);
    const detail = h.sent.find((f) => f.type === 'task_detail');
    check('a tap asks for its text', detail && detail.key === '#65', detail);
    check('… and opens the window of its card', await p.isVisible('.board-detail-overlay .board-detail') && (await p.inputValue('.board-detail-title-field')) === 'Parallel work in one folder');
    await h.push({ type: 'task_detail', machine: 'desk', botId: 'hub', key: '#65', text: '- [ ] Parallel work in one folder\n  Wish of the **user**.' });
    await h.wait(200);
    check('the description fills in', (await p.inputValue('.board-detail-text')) === 'Wish of the **user**.', await p.inputValue('.board-detail-text'));
    // written inline after the title, with anchors in front and more bold in it (a file of Nick's, 2026-12-21)
    await h.push({ type: 'task_detail', machine: 'desk', botId: 'hub', key: '#65', text: '<a id="t65"></a><a id="t13"></a>**#65** 🔁 !4 **[Bots] Parallel work in one folder** — Not ordered yet. Parts: (1) `a` **Done when** it runs. 📅 2026-12-30 👤 Sven\n  More below.' });
    await h.wait(200);
    check('a description written inline after the title shows too, with the lines below', (await p.inputValue('.board-detail-text')) === 'Not ordered yet. Parts: (1) `a` **Done when** it runs.\n\nMore below.', await p.inputValue('.board-detail-text'));
    await h.push({ type: 'task_detail', machine: 'desk', botId: 'hub', key: '#65', text: 'Parallel work in one folder — plain dash' });
    await h.wait(200);
    check('… also after a title without bold', (await p.inputValue('.board-detail-text')) === 'plain dash', await p.inputValue('.board-detail-text'));
    await h.push({ type: 'task_detail', machine: 'desk', botId: 'hub', key: '#65', text: '- [ ] Parallel work in one folder\n  Wish of the **user**.' });
    await h.wait(200);
    await p.click('.board-detail .board-actions button:has-text("Done")');
    await h.wait(100);
    const tick = h.sent.find((f) => f.type === 'task_tick');
    check('"Done" in the window goes to the backend itself, not to the bot', tick && tick.key === '#65' && tick.done === true && !h.sent.some((f) => f.type === 'task_change'), tick);
    await p.click('.board-detail-close');
    await h.wait(100);
    check('closed: back to the panel', !(await p.$('.board-detail-overlay')) && await p.isVisible('#todo-list'));
    check('no done task in the panel', !(await p.$('#todo-list .task-item[data-task="#3"]')) && !(await p.$('#todo-list .task-block.done')));

    await p.click('#todos .panel-foot .tasks-new');
    await p.fill('.board-new .board-detail-title-field', 'Show the tasks.md');
    await p.fill('.board-new .board-detail-text', 'In the panel.');
    await p.selectOption('.board-new .board-detail-props select', 'Medium');
    await p.click('.board-new button.primary');
    await h.wait(100);
    const add = h.sent.find((f) => f.type === 'task_change' && f.change.action === 'add');
    check('a new task: title, description and block to the bot', add && add.change.title === 'Show the tasks.md' && add.change.text === 'In the panel.' && add.change.block === 'Medium', add);
    const pendingTitle = await p.evaluate(() => document.querySelector('#todo-list [data-group="col-open"] .task-item.pending .task-title')?.textContent);
    check('it shows in "Open" as being entered', pendingTitle === 'Show the tasks.md', pendingTitle);


    // "Work on it" in the window hands the task to the bot
    await p.click('#todo-list .task-item[data-task="#26"] .task-row');
    await h.wait(100);
    await p.click('.board-detail .board-actions button.primary');
    await h.wait(100);
    const work = h.sent.find((f) => f.type === 'task_work');
    check('"Work on it" in the window hands the task to the bot', work && work.botId === 'hub' && work.key === '#26', work);
    // it goes straight into the task's new chat: the window closes
    check('… and the window closes', !(await p.$('.board-detail-overlay')));

    // a point of ask_user is a task "@you" of the file: shown once, in its block, as the point with its steps and answer
    const at = '2026-12-04T09:00:00Z';
    await h.push({ type: 'todos', machine: 'desk', list: [{ id: 'todo-t', botId: 'hub', chatId: 'hub', title: 'Enter the token', steps: 'Settings › **Vault**', state: 'open', createdAt: at, updatedAt: at }] });
    const withPoint = [blocks[0], { ...blocks[1], tasks: [...blocks[1].tasks, { key: 'c3d4', line: 23, checked: false, title: 'Enter the token', you: true, todo: 'todo-t' }] }, blocks[2]];
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: withPoint, pending: [] });
    await h.wait(100);
    const tokens = await p.$$eval('#todo-list .task-item', (xs) => xs.filter((x) => x.textContent.includes('Enter the token')).length);
    check('a task "@you": once, in "Review", not as a list of its own above', tokens === 1 && (await p.$eval('#todo-list [data-task="c3d4"]', (x) => x.closest('.task-block')?.querySelector('.task-block-name')?.textContent)) === 'Review', tokens);
    await p.click('#todo-list [data-task="c3d4"] .task-row');
    await h.wait(100);
    check('its window: the steps and the answer', (await p.textContent('.board-detail .todo-steps strong')) === 'Vault' && await p.isVisible('.board-detail textarea.todo-answer'));
    await p.click('.board-detail .board-todo button.primary');
    await h.wait(100);
    const answered = h.sent.find((f) => f.type === 'todo_resolve');
    check('"Done" there: answered, so the bot hears of it', answered && answered.id === 'todo-t' && answered.state === 'done', answered);
    if (await p.$('.board-detail-overlay')) await p.click('.board-detail-close');

    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', blocks: [], pending: [] });
    await h.wait(100);
    check('without a file: the hint', ((await p.textContent('#todo-list .tasks-file')) || '').includes('no tasks.md'));
    await p.click('#todo-list .tasks-file .btn');
    await h.wait(100);
    check('"Have the bot create one" asks it to', h.sent.some((f) => f.type === 'task_change' && f.change.action === 'create'));

    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', mtime: '2026-11-29T08:00:00Z', blocks, pending: [],
        plans: [{ file: '.claude/plans/2026-12-08-board.md', title: 'Board over the tasks.md', date: '2026-12-08', done: false }] });
    await h.wait(100);
    await p.click('#todo-list .task-plans .task-row');
    await h.wait(150);
    check('a tap on a plan opens it in the bot\'s files', h.sent.some((f) => f.type.startsWith('file') && String(f.path).replaceAll('\\', '/').endsWith('.claude/plans/2026-12-08-board.md')), h.sent.filter((f) => f.type.startsWith('file')).map((f) => f.path));
}
