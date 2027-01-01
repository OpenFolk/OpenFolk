// The Eisenhower matrix on the tab "Tasks" (board.js matrixOf), a view beside board and list: the open cards by their
// quadrant ("🧭 A"), the ones without in "Not sorted in", whatever their priority. Dropping a card or its window writes
// the quadrant (task_quadrant). Where a card has one, it stands in for the priority: badge, colour, order. On a phone
// one quadrant at a time. A backend that cannot write quadrants offers none.
import { bot } from './harness.mjs';

const at = '2026-12-30T09:00:00Z';
const task = (n, more = {}) => ({ key: `#${n}`, line: n, checked: false, num: n, title: `Task ${n}`, prio: 2, ...more });
const blocks = [
    { name: 'High', done: false, prio: 2, tasks: [task(1, { quadrant: 'A', prio: 4 }), task(2, { quadrant: 'A' }), task(3, { quadrant: 'D', prio: 1 }), task(4, { prio: 1 }), task(5, { quadrant: 'B', doing: true }), task(6, { you: true })] },
    { name: 'Done', done: true, tasks: [task(9, { checked: true, quadrant: 'A' })] },
];

export default async function ({ start, check }) {
    const h = await start({
        now: at,
        bots: [bot('hub', 'Hugo', { machine: 'desk' })],
        online: ['desk'],
        onSend: (f, _push, _state, reply) => {
            if (f.type === 'tasks_get') reply({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks, pending: [], work: {}, goals: [] });
            if (f.type === 'task_detail') reply({ type: 'task_detail', machine: 'desk', botId: 'hub', key: f.key, text: '**#1** **Task 1** — the text 🧭 A 📅 2027-01-20' });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1600, height: 900 });
    await p.click('#tab-tasks');
    await h.wait(300);
    const open = await p.$$eval('.board-col[data-col="open"] .board-card', (xs) => xs.map((x) => x.dataset.task).join());
    check('on the board the quadrant outranks the priority in the order', open === '#4,#2,#1,#3', open);
    const badge = await p.$eval('.board-card[data-task="#1"]', (x) => [x.className.includes(' p1'), [...x.querySelectorAll('.task-badge')].map((b) => b.textContent).join()]);
    check('its badge and colour stand in for those of the priority', badge[0] && badge[1] === 'Important and urgent', badge);

    await p.click('.tasks-view .seg:nth-child(2)');
    await h.wait(150);
    const quads = () => p.$$eval('.matrix .board-col', (xs) => xs.map((x) => `${x.dataset.quadrant}:${[...x.querySelectorAll('.board-card')].map((c) => c.dataset.task).join('')}`).join(' '));
    check('the cards by quadrant; without one not sorted in, however high the priority; no done ones', (await quads()) === 'A:#2#1 B:#5 C: D:#3 -:#4#6', await quads());
    check('a card says its column on the board', (await p.textContent('.board-card[data-task="#5"] .task-badge')) === 'In progress' && (await p.textContent('.board-card[data-task="#6"] .task-badge')) === 'Review');
    const boxes = await p.$$eval('.matrix .board-col', (xs) => xs.map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.bottom)]; }));
    check('two by two, the rest beside them, all in sight', boxes[0][1] === boxes[1][1] && boxes[2][0] === boxes[0][0] && boxes[2][1] > boxes[0][1] && boxes[4][0] > boxes[1][0] && boxes.every((b) => b[2] <= 900), boxes);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/matrix-wide.png` });
    check('no archive to include: the matrix has no done cards', !(await p.$('.tasks-archive')));
    await p.dragAndDrop('.board-card[data-task="#4"]', '.board-col[data-quadrant="C"]');
    await h.wait(150);
    let set = h.sent.findLast((f) => f.type === 'task_quadrant');
    check('dropped into a quadrant: written by the backend', set?.key === '#4' && set.quadrant === 'C', set);
    await p.dragAndDrop('.board-card[data-task="#3"]', '.board-col[data-quadrant="-"]');
    await h.wait(150);
    set = h.sent.findLast((f) => f.type === 'task_quadrant');
    check('dropped on "Not sorted in": taken away', set?.key === '#3' && set.quadrant === '', set);

    await p.click('.board-card[data-task="#1"] .board-card-head');
    await h.wait(200);
    check('the window: quadrant chosen, how it goes with the priority, no marker in the text', (await p.$eval('.board-detail .board-quadrant', (s) => s.value)) === 'A' && await p.isVisible('.board-prio-note') && (await p.textContent('.board-detail-text-view')).trim() === 'the text');
    await p.selectOption('.board-detail .board-quadrant', 'B');
    await h.wait(100);
    set = h.sent.findLast((f) => f.type === 'task_quadrant');
    check('changed in the window', set?.key === '#1' && set.quadrant === 'B', set);
    await p.keyboard.press('Escape');
    await p.click('.tasks-new');
    await p.fill('.board-new .board-detail-title-field', 'New one');
    await p.selectOption('.board-new .board-quadrant', 'D');
    await p.click('.board-new .primary');
    await h.wait(150);
    check('a new task takes its quadrant along and waits there', h.sent.findLast((f) => f.type === 'task_change')?.change.quadrant === 'D' && (await p.textContent('.board-col[data-quadrant="D"] .pending .board-card-title')) === 'New one');

    await p.setViewportSize({ width: 390, height: 844 });
    await h.wait(200);
    const seen = () => p.$$eval('.matrix .board-col', (xs) => xs.filter((x) => x.offsetParent).map((x) => x.dataset.quadrant).join());
    check('a phone: one quadrant at a time, the first with cards, its name above', (await seen()) === 'A' && await p.isVisible('.quad-A h3'), await seen());
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/matrix-phone.png` });
    await p.click('.board-tabs [data-quadrant="-"]');
    await h.wait(100);
    check('a tab leads to the ones not sorted in', (await seen()) === '-');
    const wide = await p.evaluate(() => [document.getElementById('tasks-page').scrollWidth, document.getElementById('tasks-page').clientWidth]);
    check('nothing wider than the phone', wide[0] <= wide[1], wide);

    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks, pending: [], work: {} });
    await h.wait(200);
    await p.click('.board-card[data-task="#4"] .board-card-head');
    await h.wait(150);
    check('an older backend: no quadrant to choose', !(await p.$('.board-detail .board-quadrant')));
}
