// The goals above the board (goals.js): a card per goal of the goals.md files with the year and the quarter, actual,
// target and the day; bots sharing a folder show them once. A tap filters the board and the list to the cards that pay
// into it ("🎯 key"), "Without a goal" shows the rest without the bots' questions; a card's window sets the goal. On a
// phone the block starts folded and still names the filter. Without a goals.md there is no block.
import { bot } from './harness.mjs';

const at = '2026-12-30T09:00:00Z';
const goals = [
    { key: 'SaaS', name: 'SaaS share', year: 2027, unit: '€', target: 100000, actual: 25000, asOf: '2026-12-30', note: 'Extensions and apps', quarters: [{ target: 20000, actual: 5000 }, { target: 25000 }, { target: 25000 }, { target: 30000 }] },
    { key: 'Work', name: 'Hours a day', year: 2027, unit: 'h', atMost: true, target: 6, actual: 8, quarters: [{ target: 6, actual: 8 }, {}, {}, {}] },
    { key: 'Reach', name: 'Reach', year: 2027, quarters: [{}, {}, {}, {}], problems: ['Target'] },
];
const task = (n, more = {}) => ({ key: `#${n}`, line: n, checked: false, num: n, title: `Task ${n}`, prio: 2, ...more });
const blocks = [
    { name: 'High', done: false, prio: 2, tasks: [task(1, { goals: ['saas'] }), task(2, { goals: ['SaaS', 'Reach'], doing: true }), task(3), task(4, { goals: ['Typo'] }), task(5, { you: true, todo: 'todo-x' })] },
    { name: 'Done', done: true, tasks: [task(9, { checked: true, goals: ['SaaS'] })] },
];
const plans = [{ file: '.claude/plans/2026-12-08-board.md', title: 'Board', date: '2026-12-08', done: false }];

export default async function ({ start, check }) {
    let withGoals = true;
    const h = await start({
        now: at,
        bots: [bot('hub', 'Hugo', { machine: 'desk', folder: 'C:/www/hub' }), bot('two', 'Tina', { machine: 'desk', folder: 'C:/www/hub' })],
        online: ['desk'],
        onSend: (f, _push, _state, reply) => {
            if (f.type === 'tasks_get') reply({ type: 'tasks', machine: 'desk', botId: f.botId, file: 'tasks.md', blocks, pending: [], work: {}, plans, ...(withGoals ? { goals, goalsFile: 'goals.md' } : {}) });
            if (f.type === 'task_detail') reply({ type: 'task_detail', machine: 'desk', botId: f.botId, key: f.key, text: '**#1** **Task 1** — the text 🎯 saas 📅 2027-01-20' });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1600, height: 900 });
    await p.click('#tab-tasks');
    await h.wait(400);
    const col = (c) => p.evaluate((c) => [...document.querySelectorAll(`.board-col[data-col="${c}"] .board-card`)].map((x) => x.dataset.task).join(), c);
    const goal = (k) => p.$eval(`.goal-card[data-goal="${k}"]`, (x) => ({
        name: x.querySelector('.goal-name')?.textContent, lines: [...x.querySelectorAll('.goal-line')].map((l) => `${l.querySelector('.goal-label').textContent} ${l.querySelector('.goal-value').textContent} ${l.querySelector('i')?.style.width ?? 'none'} ${l.querySelector('i')?.className ?? ''}`.trim()),
        foot: [...x.querySelectorAll('.goal-foot span')].map((s) => s.textContent).join('|') || x.querySelector('.goal-foot')?.textContent, problem: x.querySelector('.goal-problem')?.textContent,
    }));
    check('one card per goal though two bots share the folder, then "Without a goal"', (await p.$$eval('.goal-card', (xs) => xs.map((x) => x.dataset.goal).join())) === 'SaaS,Work,Reach,-');
    const saas = await goal('SaaS');
    check('year and first quarter (the year has not begun): actual, target, bar, day, open cards', JSON.stringify(saas.lines) === '["2027 25,000 / 100,000 € 25%","Q1 5,000 / 20,000 € 25%"]' && saas.foot === 'As of 12/30/2026|2 open cards', saas);
    const work = await goal('Work');
    check('"at most" above the target: a full bar marked as over; no day', work.lines[0] === '2027 8 / ≤ 6 h 100% over' && work.foot === 'No date given|0 open cards', work);
    const reach = await goal('Reach');
    check('without values no bar, an unreadable field is named', reach.lines.length === 0 && reach.problem === 'Cannot be read: Target', reach);
    check('"Without a goal": an unknown key counts, a question of a bot does not', (await goal('-')).foot === '2 open cards', await goal('-'));
    check('badges on the cards, an unknown key marked', (await p.textContent('.board-card[data-task="#1"] .task-badge.goal')) === 'SaaS' && !!(await p.$('.board-card[data-task="#4"] .task-badge.goal.unknown')));
    const height = await p.evaluate(() => document.querySelector('.board').clientHeight);
    check('the board keeps its room below the goals', height > 350, height);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/goals-wide.png` });

    await p.click('.goal-card[data-goal="SaaS"]');
    await h.wait(150);
    check('a tap filters every column, upper and lower case alike; no plans', (await col('open')) === '#1' && (await col('work')) === '#2' && (await col('done')) === '#9' && !(await p.$('.col-plans')), [await col('open'), await col('work'), await col('done')]);
    check('and unfolds the quarters and the note', (await p.$$('.goal-detail .goal-line')).length === 4 && (await p.textContent('.goal-detail')).includes('Extensions and apps'));
    check('the counts stay those of all cards', (await goal('-')).foot === '2 open cards');
    await p.click('.tasks-new');
    check('a new task on a filtered board: the goal is chosen', (await p.$eval('.board-new .board-goal', (s) => s.value)) === 'SaaS');
    await p.fill('.board-new .board-detail-title-field', 'New one');
    await p.click('.board-new .primary');
    await h.wait(150);
    const add = h.sent.findLast((f) => f.type === 'task_change');
    check('… and goes to the bot with it', add?.change.goal === 'SaaS' && add.change.title === 'New one', add);
    check('the task on its way shows on the filtered board', (await p.textContent('.board-col[data-col="open"] .board-card.pending .board-card-title')) === 'New one');
    await p.click('.goal-card[data-goal="-"]');
    await h.wait(150);
    check('"Without a goal": those cards only', (await col('open')).endsWith('#3,#4') && (await col('review')) === '', [await col('open'), await col('review')]);
    await p.click('.goal-clear');
    await h.wait(150);
    check('the cross shows all again, the plans too', (await col('review')) === '#5' && !!(await p.$('.col-plans')));

    await p.click('.board-card[data-task="#1"] .board-card-head');
    await h.wait(200);
    check('the window: goal chosen, the marker not in the description', (await p.$eval('.board-detail .board-goal', (s) => s.value)) === 'SaaS' && (await p.textContent('.board-detail-text-view')).trim() === 'the text', await p.textContent('.board-detail-text-view'));
    await p.selectOption('.board-detail .board-goal', 'Reach');
    await h.wait(100);
    const set = h.sent.findLast((f) => f.type === 'task_goals');
    check('changed: written by the backend, no job for the bot', set?.key === '#1' && set.goals.join() === 'Reach', set);
    await p.selectOption('.board-detail .board-goal', '');
    await h.wait(100);
    check('taken away', h.sent.findLast((f) => f.type === 'task_goals')?.goals.length === 0);
    await p.keyboard.press('Escape');

    await p.click('.tasks-view .seg:last-child');
    await p.click('.goal-card[data-goal="Reach"]');
    await h.wait(150);
    check('the list is filtered too', (await p.$$eval('#tasks-body .task-item', (xs) => xs.map((x) => x.dataset.task).join())) === '#2');
    await p.click('.goal-card[data-goal="Work"]');
    await h.wait(150);
    check('a goal without a card says so', (await p.textContent('#tasks-body')).includes('No card for this goal.'));
    await p.click('.goal-clear');
    await p.click('.tasks-view .seg:first-child');

    // a phone: folded at first
    await p.setViewportSize({ width: 390, height: 844 });
    await p.click('.goals-head .task-block-head');
    await p.click('.goals-head .task-block-head');
    await p.evaluate(() => localStorage.removeItem('openfolk.goalsFolded'));
    await p.fill('.tasks-search', 'x');
    await p.fill('.tasks-search', '');
    await h.wait(200);
    check('on a phone the goals start folded, the head stays', !(await p.$('.goals-grid')) && (await p.textContent('.goals-head .task-block-name')) === 'Goals 2027');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/goals-phone-folded.png` });
    await p.click('.goals-head .task-block-head');
    await p.click('.goal-card[data-goal="SaaS"]');
    await h.wait(150);
    const wide = await p.evaluate(() => [document.getElementById('tasks-page').scrollWidth, document.getElementById('tasks-page').clientWidth]);
    check('unfolded nothing is wider than the phone', wide[0] <= wide[1], wide);
    check('picked on a phone: only that goal stays, its cards right below', (await p.$$eval('.goal-card', (xs) => xs.map((x) => x.dataset.goal).join())) === 'SaaS' && (await p.$$('.board-card[data-task="#2"]')).length === 1);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/goals-phone.png` });
    await p.click('.goals-head .task-block-head');
    await h.wait(100);
    check('folded it still names the filter', !(await p.$('.goals-grid')) && (await p.textContent('.goal-clear')) === 'SaaS share');

    withGoals = false;
    for (const id of ['hub', 'two']) await h.push({ type: 'tasks', machine: 'desk', botId: id, file: 'tasks.md', blocks, pending: [], work: {} });
    await h.wait(200);
    check('without goals (or an older backend): no block, no filter left', await p.isHidden('#goals-block') && (await p.$$('.board-card[data-task="#3"]')).length === 1);
    await p.click('.board-tabs [data-col="open"]');
    await p.click('.board-card[data-task="#3"] .board-card-head');
    await h.wait(150);
    check('… and no goal to choose in the window', !(await p.$('.board-detail .board-goal')));
}
