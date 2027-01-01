// The tab "Tasks" (board.js): the tasks.md of every bot as a board with Open, In progress, Review and Done. A card's
// column follows from the chat "Implement" started for it: running = In progress, an open point of ask_user or an
// approval from it = Review. A card shows its number, a badge for its priority and one for its due date; the board sorts
// by priority, by due date or as in the file, a column can sort on its own. Implement, done, open again, back to open and
// the due date send their frames; dragging a card does what its column stands for. On a phone tabs over the columns,
// one column at a time, "Review" first when something waits there. The view switches to the list of the panel.
import { bot } from './harness.mjs';

const at = '2026-12-04T09:00:00Z';
const hubBlocks = [
    { name: 'High', done: false, prio: 2, tasks: [
        { key: '#65', line: 10, checked: false, num: 65, tag: 'Bots', title: 'Parallel work', prio: 2, due: '2026-12-20' },
        { key: '#70', line: 11, checked: false, num: 70, title: 'Ship the board', prio: 2, due: '2026-12-10', who: ['Sven'] },
    ] },
    { name: 'Medium', done: false, prio: 3, tasks: [
        { key: '#26', line: 20, checked: false, num: 26, title: 'Thin profiles', prio: 3 },
        { key: '#41', line: 21, checked: false, num: 41, title: 'Send the newsletter', prio: 3 },
        { key: 'a1b2', line: 22, checked: false, title: 'Review: #41 the newsletter', prio: 3, you: true, todo: 'todo-r' },
        { key: 'c3d4', line: 24, checked: false, title: 'Enter the token', prio: 3, you: true, todo: 'todo-t' },
    ] },
    { name: 'Ideas', done: false, tasks: [{ key: '#80', line: 30, checked: false, num: 80, title: 'Dark mode for print' }] },
    { name: 'Done', done: true, tasks: [{ key: '#3', line: 40, checked: true, num: 3, title: 'Login', prio: 2, doneAt: '2026-12-01' }] },
];
const cloudBlocks = [{ name: 'Critical', done: false, prio: 1, tasks: [{ key: '#1', line: 5, checked: false, num: 1, title: 'Backup', prio: 1, due: '2026-12-05' }] }];

export default async function ({ start, check }) {
    const h = await start({
        now: at,
        bots: [
            bot('hub', 'Hugo', { machine: 'desk', category: 'team', conversations: [{ id: 'w1', title: '#26 Thin profiles', task: '#26', createdAt: at }, { id: 'w2', title: '#41 Send', task: '#41', createdAt: at }] }),
            bot('cloud', 'Carlo', { machine: 'desk' }),
        ],
        categories: [{ id: 'team', name: 'Team', createdAt: '', updatedAt: '' }],
        online: ['desk'],
        onSend: (f, push, _state, reply) => {
            if (f.type === 'tasks_get' && f.botId === 'hub') reply({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: hubBlocks, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' } });
            if (f.type === 'tasks_get' && f.botId === 'cloud') reply({ type: 'tasks', machine: 'desk', botId: 'cloud', file: 'tasks.md', blocks: cloudBlocks, pending: [], work: {} });
            if (f.type === 'tasks_archive_get' && f.botId === 'hub') reply({ type: 'tasks_archive', machine: 'desk', botId: 'hub', file: 'tasks-done.md', tasks: [{ key: '#2', line: 5, checked: true, num: 2, title: 'Old signup form', doneAt: '2026-10-12' }], texts: { '#2': '**#2** Old signup form\n  Moved to the new page.' } });
            if (f.type === 'tasks_archive_get' && f.botId === 'cloud') reply({ type: 'tasks_archive', machine: 'desk', botId: 'cloud', tasks: [], texts: {} });
            if (f.type === 'task_work') reply({ type: 'task_work', machine: 'desk', botId: f.botId, key: f.key, chatId: 'hub~w3' });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1600, height: 900 });
    await h.push({ type: 'state', machine: 'desk', botId: 'hub~w1', state: 'thinking', chatId: 'hub~w1', activity: 'Reading files' });
    await h.push({ type: 'todos', machine: 'desk', list: [{ id: 'todo-r', botId: 'hub', chatId: 'hub~w2', title: 'Review: #41 the newsletter', steps: 'Read the **draft**.', state: 'open', createdAt: at, updatedAt: at },
        { id: 'todo-t', botId: 'hub', chatId: 'hub', title: 'Enter the token', steps: 'Settings › Vault', state: 'open', createdAt: at, updatedAt: at }] });
    await h.wait(200);
    const tasksBadge = () => p.evaluate(() => { const b = document.getElementById('tab-tasks-badge'); return b.hidden ? null : b.textContent; });
    check('the badge counts what waits for the user, the review once', (await tasksBadge()) === '2', await tasksBadge());

    await p.click('#tab-tasks');
    await h.wait(400);
    const asked = h.sent.filter((f) => f.type === 'tasks_get').map((f) => f.botId);
    check('opening the tab asks every bot\'s machine for its tasks.md', asked.includes('hub') && asked.includes('cloud'), asked);
    const col = (c) => p.evaluate((c) => [...document.querySelectorAll(`.board-col[data-col="${c}"] .board-card`)].map((x) => x.dataset.task), c);
    check('Open: what no chat works on, by priority, then due date', JSON.stringify(await col('open')) === '["#1","#70","#65","#80"]', await col('open'));
    check('In progress: the task whose chat is running', JSON.stringify(await col('work')) === '["#26"]'
        && (await p.textContent('.board-card[data-task="#26"] .board-card-note')) === 'Reading files', await col('work'));
    check('Review: the task whose chat asks the user something, with its title', (await col('review'))[0] === '#41'
        && (await p.textContent('.board-card[data-task="#41"] .board-card-note')) === 'Review: #41 the newsletter', await col('review'));
    check('a task "@you" of ask_user: in Review; one asked in the chat of another task only on that card',
        JSON.stringify(await col('review')) === '["#41","c3d4"]', await col('review'));
    check('points the files show are not listed again on top', await p.evaluate(() => document.getElementById('notice-todo-list').hidden));
    await p.click('.board-card[data-task="c3d4"] .board-card-head');
    await h.wait(150);
    check('a tap opens the details as a window, the card does not unfold', await p.isVisible('.board-detail') && !(await p.$('.board-card[data-task="c3d4"] .todo-steps')));
    check('the details of a point: its steps and the answer', (await p.textContent('.board-detail .todo-steps')).includes('Vault') && await p.isVisible('.board-detail textarea.todo-answer'));
    // in Review as in the other columns (wish of the user, 2026-12-14): title, text and the properties to change
    check('… and title, text, priority, due date and assignee to change, as in the other columns', await p.isVisible('.board-detail .board-detail-title-field')
        && await p.isVisible('.board-detail .board-detail-text-view') && await p.isVisible('.board-detail select.board-prio') && await p.isVisible('.board-detail input.board-due')
        && await p.isVisible('.board-detail select.board-assign') && h.sent.some((f) => f.type === 'task_detail' && f.key === 'c3d4'));
    await p.fill('.board-detail textarea.todo-answer', 'Entered');
    await p.click('.board-detail .todo-actions button.primary');
    await h.wait(150);
    const answered = h.sent.find((f) => f.type === 'todo_resolve');
    check('answered: the window is gone, the chat that asked is open', !(await p.$('.board-detail')) && !(await p.isVisible('#tasks-page')));
    await p.click('#tab-tasks');
    await h.wait(200);
    // the bot's picture leads to the bot's main chat, on the card and in its window (wish of the user, 2027-01-01)
    const atBot = () => p.evaluate(() => [activePane().chatId, !!document.querySelector('.board-detail'), document.getElementById('git-page').hidden].join());
    const av = await p.locator('.board-card[data-task="#26"] .board-card-agent .avatar').boundingBox();
    await p.mouse.click(av.x + av.width / 2, av.y + av.height / 2);
    await h.wait(200);
    check('a click on the picture at the foot of a card: the bot\'s chat, no window', (await atBot()) === 'hub,false,true', await atBot());
    await p.click('#tab-tasks');
    await h.wait(200);
    await p.click('.board-card[data-task="#1"] .board-card-agent .agent-name');
    await h.wait(100);
    check('the name beside it still opens the task', await p.isVisible('.board-detail'));
    if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/board-detail.png` });
    await p.click('.board-detail .board-card-bot .avatar-link');
    await h.wait(200);
    check('the picture in the window leads there too', (await atBot()) === 'cloud,false,true', await atBot());
    await p.click('#tab-tasks');
    await h.wait(200);
    await p.click('.board-card[data-task="#65"] .board-card-head');
    await h.wait(100);
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('Escape closes the window', !(await p.$('.board-detail')));
    check('answered on the card: todo_resolve with the answer', answered && answered.id === 'todo-t' && answered.state === 'done' && answered.answer === 'Entered', answered);
    check('Done: the ticked ones', JSON.stringify(await col('done')) === '["#3"]', await col('done'));
    const card = await p.evaluate(() => {
        const c = document.querySelector('.board-card[data-task="#65"]');
        return { num: c.querySelector('.task-num')?.textContent, prio: c.querySelector('.task-badge.prio')?.textContent, due: c.querySelector('.task-badge.due')?.textContent, bot: c.querySelector('.board-card-agent .agent-name')?.textContent, av: !!c.querySelector('.board-card-agent .agent-avatar') };
    });
    check('a card: number, priority, due date, and the bot across all bots', card.num === '#65' && card.prio === 'High' && card.due === '12/20' && card.bot === 'Hugo' && card.av, card);
    const soon = await p.evaluate(() => [...document.querySelectorAll('.board-card[data-task="#1"] .task-badge')].map((b) => `${b.className}:${b.textContent}`));
    check('due tomorrow: orange, "Tomorrow"; critical', JSON.stringify(soon) === '["task-badge prio p1:Critical","task-badge due soon:Tomorrow"]', soon);
    check('without a priority: the block\'s name as a badge', (await p.textContent('.board-card[data-task="#80"] .task-badge')) === 'Ideas');

    // people: "👤 Sven" on the card, a card in Review without one is mine (shown, not written)
    await h.push({ type: 'people', machine: 'desk', list: [{ id: 'sven', name: 'Sven', admin: false, reach: 'all' }, { id: 'anna', name: 'Anna', admin: false, reach: 'all' }], chats: [{ id: 'sven', category: 'team', updatedAt: '' }] });
    await h.wait(200);
    check('a card assigned to a person: their avatar', (await p.getAttribute('.board-card[data-task="#70"] .board-card-who .avatar', 'title')) === 'Sven');
    check('in Review without one: no assumed picture, the card looks like the others', !(await p.$('.board-card[data-task="#41"] .board-card-who')) && !(await p.$('.board-card[data-task="#65"] .board-card-who')));
    await p.click('.agent-pick-btn');
    const menu = await p.$$eval('.agent-menu li', (xs) => xs.map((x) => x.classList.contains('agent-menu-head') ? `[${x.textContent}]` : x.querySelector('.agent-name')?.textContent));
    check('the picker grouped like the chat list: all, each section with its agents and people, the rest, then me and the people',
        JSON.stringify(menu) === '["All agents and people","[Team]","Hugo","Sven","[No section]","Carlo","[People]","Me","Anna"]', menu);
    await p.click('.agent-menu .agent-option[data-person="Sven"]');
    await h.wait(150);
    check('filtered to a person: only their cards, across the agents', JSON.stringify([...await col('open'), ...await col('review')]) === '["#70"]' && (await p.textContent('.agent-pick-btn .agent-name')) === 'Sven');
    await p.click('.agent-pick-btn');
    await p.click('.agent-menu .agent-option[data-person="Me"]');
    await h.wait(150);
    check('filtered to me: what waits in Review', JSON.stringify(await col('review')) === '["#41","c3d4"]' && (await col('open')).length === 0, await col('review'));
    // several at once (wish of the user, 2026-12-10): the box of a section picks all of it, a box adds one more
    await p.click('.agent-pick-btn');
    await p.click('.agent-menu .agent-option[data-bot=""]');
    await p.click('.agent-pick-btn');
    await p.click('.agent-menu .agent-menu-head .agent-check');
    await h.wait(150);
    const boxes = async () => p.$$eval('.agent-menu .agent-check', (xs) => xs.map((x) => `${x.closest('li')?.querySelector('.agent-name, .agent-menu-title')?.textContent}:${x.checked ? 'x' : x.indeterminate ? '-' : ' '}`));
    const botsShown = async () => p.$$eval('.board-col:not(.col-plans) .board-card[data-bot]', (xs) => [...new Set(xs.map((x) => x.dataset.bot))].sort());
    check('the box of the section "Team": Hugo and Sven picked, the list stays open, the section\'s name on the button',
        !!(await p.$('.agent-menu')) && (await p.textContent('.agent-pick-btn .agent-name')) === 'Team'
        && JSON.stringify(await boxes()) === '["Team:x","Hugo:x","Sven:x","No section: ","Carlo: ","Me: ","Anna: "]', await boxes());
    check('the section shows Hugo\'s cards and those for Sven', JSON.stringify(await botsShown()) === '["hub"]' && (await col('open')).includes('#70'), await botsShown());
    await p.click('.agent-menu .agent-option[data-bot="cloud"] >> xpath=preceding-sibling::input');
    await h.wait(150);
    check('a box adds Carlo: three picked, their names below', (await p.textContent('.agent-pick-btn .agent-name')) === '3 selected'
        && (await p.textContent('.agent-pick-btn .agent-role')) === 'Hugo, Carlo, Sven' && JSON.stringify(await botsShown()) === '["cloud","hub"]', await botsShown());
    await p.click('.agent-menu .agent-menu-head .agent-check');
    await h.wait(150);
    check('the section\'s box again: only Carlo is left', (await p.textContent('.agent-pick-btn .agent-name')) === 'Carlo' && JSON.stringify(await botsShown()) === '["cloud"]', await botsShown());
    await p.keyboard.press('Escape');
    await p.click('.agent-pick-btn');
    await p.click('.agent-menu .agent-option[data-bot=""]');
    await h.wait(150);
    await p.click('.board-card[data-task="#80"] .board-card-head');
    await h.wait(150);
    await p.selectOption('.board-detail .board-assign', 'Anna');
    await h.wait(100);
    const assign = h.sent.findLast((f) => f.type === 'task_change' && f.change.action === 'assign');
    check('assigned in the window: a job for the bot', assign && assign.change.key === '#80' && JSON.stringify(assign.change.who) === '["Anna"]', assign);
    await p.click('.board-detail-close');
    // the bot wrote it: the pending mark goes with the new list
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: hubBlocks, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' } });
    await p.fill('.tasks-search', 'sven');
    await h.wait(150);
    check('the search finds the person', JSON.stringify(await col('open')) === '["#70"]', await col('open'));
    await p.fill('.tasks-search', '');
    await h.wait(150);

    // sorting: one order for the whole board, none per column
    check('no order of its own per column', !(await p.$('.board-col select')));
    await p.selectOption('.tasks-tools .tasks-sort', 'file');
    await h.wait(150);
    check('the board as in the files', JSON.stringify(await col('open')) === '["#65","#70","#80","#1"]', await col('open'));
    await p.selectOption('.tasks-tools .tasks-sort', 'due');
    await h.wait(150);
    check('the board by due date, without one at the end', JSON.stringify(await col('open')) === '["#1","#70","#65","#80"]', await col('open'));
    await p.selectOption('.tasks-tools .tasks-sort', 'prio');
    await h.wait(150);

    // the search on top: number, title, tag, block, bot; every word has to occur
    await p.fill('.tasks-search', 'board');
    await h.wait(150);
    check('search by a word of the title', JSON.stringify(await col('open')) === '["#70"]' && (await col('work')).length === 0, await col('open'));
    await p.fill('.tasks-search', 'hugo bots');
    await h.wait(150);
    check('search by bot and tag, all words', JSON.stringify(await col('open')) === '["#65"]', await col('open'));
    check('typing keeps the focus in the field', await p.evaluate(() => document.activeElement?.classList.contains('tasks-search')));
    await p.fill('.tasks-search', 'nothing like it');
    await h.wait(150);
    check('no match: a line says so', ((await p.textContent('#tasks-body')) || '').includes('No task matches'));
    await p.fill('.tasks-search', '');
    await h.wait(150);
    check('empty search: all again', (await col('open')).length === 4);
    check('a done card: the day it was ticked off', (await p.textContent('.board-card[data-task="#3"] .task-badge.done-at')) === '12/1');

    // "Include archive": the tasks-done.md joins Done and the search, to read only
    check('without the archive: nothing asked for', !h.sent.some((f) => f.type === 'tasks_archive_get') && JSON.stringify(await col('done')) === '["#3"]');
    await p.click('.tasks-tools .tasks-archive');
    await h.wait(200);
    check('with the archive: asked for, its tasks after the others in Done', h.sent.some((f) => f.type === 'tasks_archive_get' && f.botId === 'hub') && JSON.stringify(await col('done')) === '["#3","#2"]'
        && (await p.getAttribute('.tasks-tools .tasks-archive', 'aria-pressed')) === 'true' && !!(await p.$('.board-card.archived[data-task="#2"] .task-archived')), await col('done'));
    await p.fill('.tasks-search', 'signup');
    await h.wait(150);
    check('the search finds an archived task', JSON.stringify(await col('done')) === '["#2"]' && (await col('open')).length === 0, await col('done'));
    await p.click('.board-card[data-task="#2"] .board-card-head');
    await h.wait(150);
    check('an archived task: its text, read only, no buttons to change it', (await p.inputValue('.board-detail-text')) === 'Moved to the new page.' && await p.getAttribute('.board-detail-text', 'readonly') !== null
        && !(await p.$('.board-detail .board-delete')) && !(await p.$('.board-detail .board-actions button')) && !h.sent.some((f) => f.type === 'task_detail' && f.key === '#2'));
    await p.click('.board-detail-close');
    await p.fill('.tasks-search', '');
    await p.click('.tasks-tools .tasks-archive');
    await h.wait(150);
    check('the archive off again: Done as before', JSON.stringify(await col('done')) === '["#3"]', await col('done'));

    // the details of a card: its text to change, its buttons
    await p.click('.board-card[data-task="#65"] .board-card-head');
    await h.wait(150);
    check('the window asks for the text', h.sent.some((f) => f.type === 'task_detail' && f.key === '#65'));
    await h.push({ type: 'task_detail', machine: 'desk', botId: 'hub', key: '#65', text: '[Bots] Parallel work 📅 2026-12-20\n  Two chats in one folder.\n  - check overlaps' });
    await h.wait(150);
    check('title and description in fields', (await p.inputValue('.board-detail .board-detail-title-field')) === 'Parallel work'
        && (await p.inputValue('.board-detail .board-detail-text')) === 'Two chats in one folder.\n- check overlaps', await p.inputValue('.board-detail .board-detail-text'));
    // the description reads as rendered Markdown, a click on it opens the field (wish of the user, 2026-12-22)
    check('the description shows rendered, the field waits for a click', await p.isVisible('.board-detail .board-detail-text-view li')
        && !(await p.isVisible('.board-detail textarea.board-detail-text')));
    await p.fill('.board-detail .board-detail-title-field', 'Parallel work in one folder');
    await p.click('.board-detail .board-detail-text-view');
    check('… a click turns it into the field, focused', await p.evaluate(() => document.activeElement?.classList.contains('board-detail-text')));
    await p.fill('.board-detail .board-detail-text', 'Two chats, **one** folder.');
    await p.click('.board-detail .board-detail-meta');
    await h.wait(150);
    check('… leaving the field shows it rendered again', await p.isVisible('.board-detail .board-detail-text-view strong') && !(await p.isVisible('.board-detail textarea.board-detail-text')),
        await p.evaluate(() => [document.querySelector('.board-detail .board-detail-text-view')?.outerHTML, document.querySelector('.board-detail textarea.board-detail-text')?.hidden]));
    const edits = h.sent.filter((f) => f.type === 'task_change' && f.change.action === 'edit');
    const last = edits.at(-1);
    check('a change goes to the bot when the field is left: new title and description', edits.length === 2 && edits[0].change.newTitle === 'Parallel work in one folder'
        && last.change.text === 'Two chats, **one** folder.' && last.change.key === '#65', edits.map((f) => f.change));
    await p.click('.board-detail .board-actions button.primary');
    await h.wait(300);
    const work = h.sent.find((f) => f.type === 'task_work');
    const inChat = await p.evaluate(() => ({ window: !!document.querySelector('.board-detail'), board: !document.getElementById('git-page').hidden, chat: activePane().chatId }));
    check('Implement: task_work to the bot\'s machine, straight into the new chat', work && work.botId === 'hub' && work.key === '#65' && work.machine === 'desk'
        && JSON.stringify(inChat) === JSON.stringify({ window: false, board: false, chat: 'hub~w3' }), { work, inChat });
    await p.click('#tab-tasks');
    await h.wait(200);
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: hubBlocks, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' } });
    await h.wait(150);
    await p.click('.board-card[data-task="#80"] .board-card-head');
    await h.wait(150);
    await p.fill('.board-detail .board-due', '2026-12-24');
    await p.dispatchEvent('.board-detail .board-due', 'change');
    await h.wait(150);
    const due = h.sent.find((f) => f.type === 'task_change' && f.change.action === 'due');
    check('a due date: a job for the bot', due && due.change.key === '#80' && due.change.due === '2026-12-24', due);
    await p.click('.board-detail-close');
    await p.click('.board-card[data-task="#3"] .board-card-head');
    await h.wait(150);
    await p.click('.board-detail .board-actions button:has-text("Open again")');
    await h.wait(150);
    check('Open again: unticks it', h.sent.some((f) => f.type === 'task_tick' && f.key === '#3' && f.done === false));
    await p.click('.board-detail-close');
    await p.click('.board-card[data-task="#41"] .board-card-head');
    await h.wait(150);
    check('a review shows the point\'s steps and the answer', (await p.textContent('.board-detail .todo-steps strong')) === 'draft' && await p.isVisible('.board-detail textarea.todo-answer'));
    // "Evaluate" also in review (wish of the user, 2026-12-11): asks the task's chat where it stands
    check('in review: "Evaluate", its note folded', await p.isVisible('.board-detail .board-actions .board-evaluate') && !(await p.isVisible('.board-detail .board-evaluate-note')));
    await p.click('.board-detail .board-evaluate');
    check('… the first click unfolds the note, focused, and sends nothing', await p.evaluate(() => document.activeElement?.classList.contains('board-evaluate-note'))
        && !h.sent.some((f) => f.type === 'task_work' && f.key === '#41'));
    await p.fill('.board-detail .board-evaluate-note', 'What is missing?');
    await p.click('.board-detail .board-evaluate');
    await h.wait(150);
    const evalAsked = h.sent.find((f) => f.type === 'task_work' && f.key === '#41');
    check('Evaluate in review: sent to the backend with the note, not just the chat opened', evalAsked && evalAsked.evaluate === true && evalAsked.note === 'What is missing?', evalAsked);
    await p.click('#tab-tasks');
    await h.wait(200);
    await p.click('.board-card[data-task="#41"] .board-card-head');
    await h.wait(150);
    await p.click('.board-detail .board-actions button:has-text("Back to open")');
    await h.wait(200);
    const archived = h.sent.find((f) => f.type === 'conversation_archive');
    await p.click('.board-detail-close');
    check('Back to open: the task\'s chat goes to the archive, the card to Open', archived && archived.chatId === 'hub~w2' && archived.on === true && (await col('open')).includes('#41'), archived);

    // dragging does what the column stands for
    await p.dragAndDrop('.board-card[data-task="#70"]', '.board-col[data-col="done"]');
    await h.wait(200);
    check('dragged to Done: ticked off', h.sent.some((f) => f.type === 'task_tick' && f.key === '#70' && f.done === true));

    // one bot, the list
    check('the agent filter: avatar, name and the number of agents', (await p.textContent('.agent-pick-btn .agent-name')) === 'All agents and people'
        && (await p.textContent('.agent-pick-btn .agent-role')) === '2 agents · 3 people' && !!(await p.$('.agent-pick-btn .agent-avatar')));
    await p.click('.agent-pick-btn');
    await h.wait(100);
    const rows = await p.$$eval('.agent-menu .agent-option[data-bot]', (xs) => xs.map((x) => `${x.dataset.bot}:${x.querySelector('.agent-name')?.textContent}:${!!x.querySelector('.agent-avatar')}`));
    check('its list: all, then every agent with avatar and name', JSON.stringify(rows) === '[":All agents and people:true","hub:Hugo:true","cloud:Carlo:true"]', rows);
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('Escape closes the list', !(await p.$('.agent-menu')));
    await p.click('.agent-pick-btn');
    await p.click('.agent-menu .agent-option[data-bot="cloud"]');
    await h.wait(200);
    check('filtered to one bot: only its cards, without its name', JSON.stringify(await col('open')) === '["#1"]' && !(await p.$('.board-card-agent')), await col('open'));
    await p.click('.tasks-view .seg:has-text("List")');
    await h.wait(200);
    check('the list: the bot\'s tasks as rows, with their badges', (await p.$$('#tasks-body .task-item')).length === 1 && (await p.textContent('#tasks-body .task-item .task-badge.prio')) === 'Critical');
    await p.click('.tasks-view .seg:has-text("Board")');
    check('the chosen agent on the button', (await p.textContent('.agent-pick-btn .agent-name')) === 'Carlo' && !(await p.$('.agent-menu')));
    await p.click('.agent-pick-btn');
    await p.click('.agent-menu .agent-option[data-bot=""]');
    await h.wait(200);

    // "Evaluate": the task's chat opens, nothing is implemented; the card stays in Open until "Implement"
    await p.click('.board-card[data-task="#1"] .board-card-head');
    await h.wait(150);
    check('beside "Implement": "Evaluate" in the same row, no field until it is clicked', await p.isVisible('.board-detail .todo-actions .board-evaluate') && !(await p.isVisible('.board-detail .board-evaluate-note')));
    await p.click('.board-detail .board-evaluate');
    await p.fill('.board-detail .board-evaluate-note', 'Mainly the restore time');
    await p.click('.board-detail .board-evaluate');
    await h.wait(300);
    const ev = h.sent.findLast((f) => f.type === 'task_work');
    check('Evaluate: task_work with evaluate, the window closes and the chat opens', ev && ev.key === '#1' && ev.botId === 'cloud' && ev.evaluate === true && ev.note === 'Mainly the restore time' && !(await p.$('.board-detail'))
        && (await p.evaluate(() => document.getElementById('git-page').hidden)), ev);
    await p.click('#tab-tasks');
    await h.wait(200);
    await h.push({ type: 'tasks', machine: 'desk', botId: 'cloud', file: 'tasks.md', blocks: cloudBlocks, pending: [], work: { '#1': 'hub~w3' }, evaluating: ['#1'] });
    await h.wait(200);
    check('being evaluated: still in Open, with a note', (await col('open')).includes('#1') && ((await p.textContent('.board-card[data-task="#1"] .board-card-note')) || '').includes('Evaluated'), await col('open'));
    await p.click('.board-card[data-task="#1"] .board-card-head');
    await h.wait(150);
    check('its window: "Implement" and the chat instead of "Evaluate"', !(await p.$('.board-detail .board-evaluate')) && await p.isVisible('.board-detail .board-actions button:has-text("chat")'));
    const n = h.sent.filter((f) => f.type === 'task_work').length;
    await p.click('.board-detail .board-actions button.primary');
    await h.wait(200);
    const go = h.sent.filter((f) => f.type === 'task_work');
    check('"Implement" after evaluating: task_work without evaluate, so the work starts in that chat', go.length === n + 1 && go.at(-1).key === '#1' && !go.at(-1).evaluate
        && !(await p.$('.board-detail')) && (await p.evaluate(() => document.getElementById('git-page').hidden)), go.at(-1));
    await p.click('#tab-tasks');
    await h.wait(200);

    // wider than a phone the board stands still and each column scrolls on its own; a redraw keeps the place
    const many = [{ name: 'Ideas', done: false, tasks: Array.from({ length: 25 }, (_, i) => ({ key: `#${200 + i}`, line: 10 + i, checked: false, num: 200 + i, title: `Idea number ${i}` })) }, ...hubBlocks];
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: many, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' } });
    await h.wait(200);
    const sizes = () => p.evaluate(() => {
        const page = document.getElementById('tasks-page');
        const list = document.querySelector('.board-col[data-col="open"] > .board-list');
        return { page: page.scrollHeight - page.clientHeight, list: list.scrollHeight - list.clientHeight, top: list.scrollTop, work: document.querySelector('.board-col[data-col="work"]').getBoundingClientRect().height };
    });
    const tall = await sizes();
    check('the page does not scroll, the long column does, the short one stays short', tall.page <= 1 && tall.list > 200 && tall.work < 300, tall);
    await p.evaluate(() => { document.querySelector('.board-col[data-col="open"] > .board-list').scrollTop = 150; });
    await h.wait(100);
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: many, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' } });
    await h.wait(200);
    check('a redraw keeps the column where it was scrolled to', (await sizes()).top === 150, await sizes());
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: hubBlocks, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' } });
    await h.wait(150);

    // the plans of the folder: a fifth column "Plans", open ones only; a tap opens the file, "Done" marks it
    const plans = [{ file: '.claude/plans/2026-12-08-board.md', title: 'Board over the tasks.md', date: '2026-12-08', done: false },
        { file: '.claude/plans/2026-11-02-old.md', title: 'Old idea', date: '2026-11-02', done: true }];
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: hubBlocks, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' }, plans });
    await h.wait(200);
    const planCol = () => p.$$eval('.board-col[data-col="plans"] .plan-card', (xs) => xs.map((x) => x.querySelector('.board-card-title')?.textContent));
    check('plans: a fifth column with the open ones', JSON.stringify(await planCol()) === '["Board over the tasks.md"]' && (await p.textContent('.board-col[data-col="plans"] h3')) === 'Plans', await planCol());
    await p.click('.tasks-tools .tasks-archive');
    await h.wait(150);
    check('plans: with the archive the done ones too', JSON.stringify(await planCol()) === '["Board over the tasks.md","Old idea"]', await planCol());
    await p.click('.tasks-tools .tasks-archive');
    await h.wait(150);
    await p.click('.plan-card .plan-done');
    await h.wait(100);
    const pd = h.sent.findLast((f) => f.type === 'plan_done');
    check('plans: Done sends plan_done', pd && pd.botId === 'hub' && pd.file === '.claude/plans/2026-12-08-board.md' && pd.done === true, pd);
    await p.click('.plan-card .board-card-head');
    await h.wait(300);
    check('plans: a tap opens the plan in the bot\'s files', h.sent.some((f) => f.type.startsWith('file') && String(f.path).replaceAll('\\', '/').endsWith('.claude/plans/2026-12-08-board.md')), h.sent.filter((f) => f.type.startsWith('file')).map((f) => f.path));
    await p.click('#tab-tasks');
    await h.wait(200);
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: hubBlocks, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' } });
    await h.wait(150);

    // phone: tabs over the columns, one at a time, Review first
    await p.setViewportSize({ width: 390, height: 844 });
    await p.click('#tab-tasks');
    await h.wait(300);
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: hubBlocks, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' } });
    await h.wait(200);
    const phone = await p.evaluate(() => ({
        tabs: getComputedStyle(document.querySelector('.board-tabs')).display !== 'none',
        shown: [...document.querySelectorAll('.board-col')].filter((c) => c.getClientRects().length).map((c) => c.dataset.col),
    }));
    check('phone: tabs, one column, Review first', phone.tabs && JSON.stringify(phone.shown) === '["review"]', phone);
    await p.click('.board-tabs .conv-tab[data-col="open"]');
    await h.wait(150);
    check('phone: a tab shows its column', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('.board-col')].filter((c) => c.getClientRects().length).map((c) => c.dataset.col))) === '["open"]');

    // back from a card's page: by swiping, and the board stays where it was scrolled to (wish of the user, 2026-12-06)
    const scroller = () => p.evaluate(() => {
        for (let e = document.querySelector('.board-card[data-task="#80"]'); e; e = e.parentElement) if (e.scrollTop > 0) return { id: e.id || e.className, top: e.scrollTop };
        return { id: '', top: document.scrollingElement?.scrollTop || 0 };
    });
    await p.setViewportSize({ width: 390, height: 480 });
    await h.wait(100);
    await p.evaluate(() => document.querySelector('.board-card[data-task="#80"]').scrollIntoView({ block: 'center' }));
    await h.wait(100);
    const before = await scroller();
    await p.click('.board-card[data-task="#80"] .board-card-head');
    await h.wait(200);
    // the description arrives meanwhile and the board is drawn anew under the page
    await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: hubBlocks, pending: [], work: { '#26': 'hub~w1', '#41': 'hub~w2' } });
    await h.wait(200);
    const box = await p.$eval('.board-detail', (d) => { const r = d.getBoundingClientRect(); return { y: r.top + r.height / 2 }; });
    const cdp = await p.context().newCDPSession(p);
    const touch = async (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: box.y }] });
    await touch('touchStart', 20);
    for (let x = 40; x <= 300; x += 20) await touch('touchMove', x);
    await touch('touchEnd', 300);
    await h.wait(400);
    const back = await scroller();
    check('phone: a swipe to the right closes the card\'s page', !(await p.$('.board-detail')), await p.$('.board-detail'));
    check('phone: back on the board where it was', before.top > 0 && back.id === before.id && Math.abs(back.top - before.top) < 2, { before, back });
    await p.click('#tab-bots');
    await h.wait(200);
    await p.click('#tab-tasks');
    await h.wait(300);
    const again = await p.evaluate(() => ({ top: document.getElementById('tasks-page').scrollTop, cols: [...document.querySelectorAll('.board-col')].filter((c) => c.getClientRects().length).map((c) => c.dataset.col) }));
    check('phone: away to the chats and back: the same column at the same place', Math.abs(again.top - before.top) < 2 && JSON.stringify(again.cols) === '["open"]', { before, again });
    await p.setViewportSize({ width: 390, height: 844 });

    // "To the bot's chat" in a task's window: the window goes with the board, the chat is free to use (it stayed over it)
    await p.click('.board-tabs .conv-tab[data-col="work"]');
    await h.wait(150);
    await p.click('.board-card[data-task="#26"] .board-card-head');
    await h.wait(150);
    await p.click('.board-detail button:has-text("To the bot\'s chat")');
    await h.wait(300);
    const after = await p.evaluate(() => ({ window: !!document.querySelector('.board-detail'), board: !document.getElementById('git-page').hidden, chat: activePane().chatId }));
    check('"To the bot\'s chat": the window closes, the task\'s chat is open', JSON.stringify(after) === JSON.stringify({ window: false, board: false, chat: 'hub~w1' }), after);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
