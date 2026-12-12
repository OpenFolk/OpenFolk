// A task begun and not finished, marked "- [/]" in the tasks.md (doing), stands under "In progress" without a chat of
// its own. Dragging a card to "In progress" marks it so (task_doing, no chat starts), back to Open unmarks it, to Done
// ticks it off; its window offers Implement, Done and Back to open, an open card "Started".
import { bot } from './harness.mjs';

const at = '2026-12-06T09:00:00Z';
const blocks = [
    { name: 'High', done: false, prio: 2, tasks: [
        { key: '#1', line: 3, checked: false, doing: true, num: 1, title: 'Half done', prio: 2 },
        { key: '#2', line: 4, checked: false, num: 2, title: 'Not begun', prio: 2 },
        { key: '#3', line: 5, checked: false, num: 3, title: 'Also open', prio: 2 },
    ] },
];

export default async function ({ start, check }) {
    const h = await start({
        now: at,
        bots: [bot('hub', 'Hugo', { machine: 'desk' })],
        online: ['desk'],
        onSend: (f, _push, _state, reply) => {
            if (f.type === 'tasks_get') reply({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks, pending: [], work: {} });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1600, height: 900 });
    await p.click('#tab-tasks');
    await h.wait(400);
    const col = (c) => p.evaluate((c) => [...document.querySelectorAll(`.board-col[data-col="${c}"] .board-card`)].map((x) => x.dataset.task), c);
    check('a task marked [/] stands in "In progress" without a chat', JSON.stringify(await col('work')) === '["#1"]' && !(await col('open')).includes('#1'), await col('work'));
    check('… with a note that no chat works on it', (await p.textContent('.board-card[data-task="#1"] .board-card-note')) === 'Started, without a chat');

    await p.dragAndDrop('.board-card[data-task="#2"]', '.board-col[data-col="work"]');
    await h.wait(200);
    check('dragged to "In progress": marked in the file, no chat started', h.sent.some((f) => f.type === 'task_doing' && f.key === '#2' && f.doing === true)
        && !h.sent.some((f) => f.type === 'task_work'), h.sent.filter((f) => f.type.startsWith('task')));

    await p.dragAndDrop('.board-card[data-task="#1"]', '.board-col[data-col="open"]');
    await h.wait(200);
    check('dragged back to Open: unmarked', h.sent.some((f) => f.type === 'task_doing' && f.key === '#1' && f.doing === false));

    await p.dragAndDrop('.board-card[data-task="#1"]', '.board-col[data-col="done"]');
    await h.wait(200);
    check('dragged to Done: ticked off', h.sent.some((f) => f.type === 'task_tick' && f.key === '#1' && f.done === true));

    await p.click('.board-card[data-task="#1"] .board-card-head');
    await h.wait(150);
    const buttons = await p.$$eval('.board-detail .board-actions button', (b) => b.map((x) => x.textContent));
    check('its window: Implement, Done, Back to open; below them Evaluate in a box of its own', JSON.stringify(buttons.slice(0, 4)) === '["Implement","Done","Back to open","Evaluate"]', buttons);
    await p.click('.board-detail-close');
    await p.click('.board-card[data-task="#3"] .board-card-head');
    await h.wait(150);
    await p.click('.board-detail .board-actions button:has-text("Started")');
    await h.wait(150);
    check('an open card: "Started" marks it', h.sent.some((f) => f.type === 'task_doing' && f.key === '#3' && f.doing === true));
    check('no errors', h.errors.length === 0, h.errors);
}
