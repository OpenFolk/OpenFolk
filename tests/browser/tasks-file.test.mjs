// The tasks.md of a bot's folder in the panel "For you to do": opening the panel asks the bot's machine for it, the
// file's blocks show in order with the done ones folded, a task opens to its text, done and a new task go to the bot as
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
    check('the blocks in the order of the file, the done ones folded', JSON.stringify(await shown()) === '["High:1","Medium:1","Done:0"]', await shown());
    check('no heading with the file\'s name, "New task" in the bar at the bottom', !(await p.$('#todo-list .tasks-head')) && await p.isVisible('#todos .panel-foot .tasks-new'));
    const row = await p.textContent('#todo-list .task-item[data-task="#65"] .task-row');
    check('number, marker, tag and title', row.includes('#65') && row.includes('🔁') && row.includes('Bots') && row.includes('Parallel work in one folder'), row);

    await p.click('#todo-list .task-item[data-task="#65"] .task-row');
    await h.wait(100);
    const detail = h.sent.find((f) => f.type === 'task_detail');
    check('a tap asks for its text', detail && detail.key === '#65', detail);
    await h.push({ type: 'task_detail', machine: 'desk', botId: 'hub', key: '#65', text: 'Wish of the **user**.' });
    await h.wait(100);
    check('the text as Markdown', (await p.textContent('#todo-list .task-item[data-task="#65"] .task-text strong')) === 'user');
    check('a checkbox on the left of every task, ticked for done ones', !(await p.isChecked('#todo-list .task-item[data-task="#65"] .task-check')));
    await p.click('#todo-list .task-item[data-task="#65"] .task-check');
    await h.wait(100);
    const tick = h.sent.find((f) => f.type === 'task_tick');
    check('ticking off goes to the backend itself, not to the bot', tick && tick.key === '#65' && tick.done === true && !h.sent.some((f) => f.type === 'task_change'), tick);
    await p.click('#todo-list .task-block.done .task-block-head');
    await h.wait(100);
    await p.click('#todo-list .task-item[data-task="#3"] .task-check');
    await h.wait(100);
    const untick = h.sent.findLast((f) => f.type === 'task_tick');
    check('unticking a done one: back', untick && untick.key === '#3' && untick.done === false, untick);
    await p.click('#todo-list .task-block.done .task-block-head');
    await h.wait(100);

    await p.click('#todos .panel-foot .tasks-new');
    await p.fill('#todo-list .task-form input', 'Show the tasks.md');
    await p.fill('#todo-list .task-form textarea', 'In the panel.');
    await p.selectOption('#todo-list .task-form select', 'Medium');
    await p.click('#todo-list .task-form button.primary');
    await h.wait(100);
    const add = h.sent.find((f) => f.type === 'task_change' && f.change.action === 'add');
    check('a new task: title, description and block to the bot', add && add.change.title === 'Show the tasks.md' && add.change.text === 'In the panel.' && add.change.block === 'Medium', add);
    const pendingTitle = await p.evaluate(() => [...document.querySelectorAll('#todo-list .task-block')][1].querySelector('.task-item.pending .task-title')?.textContent);
    check('it shows in its block as being entered', pendingTitle === 'Show the tasks.md', pendingTitle);

    await p.click('#todo-list .task-block.done .task-block-head');
    await h.wait(100);
    check('the done block unfolds', (await p.$$('#todo-list .task-block.done .task-item')).length === 1);

    // delete: asked first; "Cancel" sends nothing, "Delete" sends it
    await p.click('#todo-list .task-item[data-task="#26"] .task-delete');
    await h.wait(100);
    check('delete asks first', ((await p.textContent('.ask-dialog, dialog, .overlay:last-child')) || '').includes('Really delete'));
    await p.click('[data-cancel]');
    await h.wait(100);
    check('cancelled: nothing sent', !h.sent.some((f) => f.type === 'task_change' && f.change.action === 'delete'));
    await p.click('#todo-list .task-item[data-task="#26"] .task-delete');
    await h.wait(100);
    await p.click('button[type="submit"]:has-text("Delete")');
    await h.wait(100);
    const del = h.sent.find((f) => f.type === 'task_change' && f.change.action === 'delete');
    check('confirmed: the deletion goes to the bot', del && del.change.key === '#26', del);
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks, pending: [] });
    await h.wait(100);

    // "Implement" behind every open task, none behind a done one
    check('the button behind open tasks only', !!(await p.$('#todo-list .task-item[data-task="#26"] .task-work')) && !(await p.$('#todo-list .task-block.done .task-work')));
    await p.click('#todo-list .task-item[data-task="#26"] .task-work');
    await h.wait(100);
    const work = h.sent.find((f) => f.type === 'task_work');
    check('a tap hands the task to the bot', work && work.botId === 'hub' && work.key === '#26', work);
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks, pending: [], work: { '#26': 'hub~ab12' } });
    await h.wait(100);
    check('being implemented: the button leads to its conversation', ((await p.getAttribute('#todo-list .task-item[data-task="#26"] .task-work', 'title')) || '').startsWith('Being implemented'));

    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', blocks: [], pending: [] });
    await h.wait(100);
    check('without a file: the hint', ((await p.textContent('#todo-list .tasks-file')) || '').includes('no tasks.md'));
    await p.click('#todo-list .tasks-file .btn');
    await h.wait(100);
    check('"Have the bot create one" asks it to', h.sent.some((f) => f.type === 'task_change' && f.change.action === 'create'));
}
