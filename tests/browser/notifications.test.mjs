// What waits for the user: the open points of every bot and the block "Approvals" on top of the tab "Tasks", their number
// in its badge; no alerts on the status page since 2026-12-12 (wish of the user), the status badge counts only repos and
// warnings. What happens in a chat is the number on the tab "Bots": the chats with something unread. A stuck repo is a
// row of the block "Approvals" with its button. The list icon in a chat header shows only the open points of that chat's
// bot.
import { bot } from './harness.mjs';

const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
const notice = (id, extra) => ({ id, kind: 'awake', title: 'DESK is awake', body: `Body ${id}`, url: '/', ts: ago(10), updatedAt: ago(10), ...extra });

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('hub', 'Hugo', { machine: 'desk' }), bot('cloud', 'Carlo', { machine: 'lap' })], online: ['desk', 'lap'],
        history: { hub: [{ id: 'e-1', role: 'user', text: 'Hi', ts: ago(30) }] },
    });
    const p = h.page;
    const head = '[data-tab=machines]';
    const tasksTab = '#tab-tasks';
    const icon = '.pane:not([hidden]) [data-el="chat-todos"]';
    const hidden = (id) => p.evaluate((id) => document.getElementById(id).hidden, id);
    const badgeOf = (id) => p.evaluate((id) => { const b = document.getElementById(id); return b.hidden ? null : b.textContent; }, id);
    const badge = () => badgeOf('tab-status-badge');
    const tasksBadge = () => badgeOf('tab-tasks-badge');
    const iconBadge = () => p.evaluate((sel) => { const b = document.querySelector(`${sel} .badge`); return b.hidden ? null : b.textContent; }, icon);
    const page = () => p.evaluate(() => { const g = document.getElementById('git-page'); return g.hidden ? '' : g.dataset.page; });

    const order = await p.evaluate(() => [...document.querySelectorAll('#tab-bar .tab')].map((b) => b.dataset.tab));
    check('no bell: the tabs are Chats, Agents, Tasks, Status, Settings, the list has no icon in its head', JSON.stringify(order) === '["bots","team","tasks","machines","settings"]' && !(await p.$('#todo-button')), order);
    check('nothing yet: no badge on Status or Tasks, none on "Bots"', (await badge()) === null && (await tasksBadge()) === null && (await badgeOf('tab-bots-badge')) === null);

    // Answers of two bots: the chats are unread, the tab "Bots" counts them
    await h.push({ type: 'done', machine: 'desk', chatId: 'hub', botId: 'hub', entry: { id: 'e-2', role: 'assistant', botId: 'hub', text: 'Done', ts: new Date(Date.now() + 1000).toISOString() }, durationMs: 1 });
    await h.push({ type: 'done', machine: 'lap', chatId: 'cloud', botId: 'cloud', entry: { id: 'c-1', role: 'assistant', botId: 'cloud', text: 'Backup done', ts: new Date(Date.now() + 2000).toISOString() }, durationMs: 1 });
    await h.waitList();
    check('the tab "Bots" counts the chats with something unread', (await badgeOf('tab-bots-badge')) === '2' && (await p.getAttribute('#tab-bots', 'title')) === '2 chats with something unread', await badgeOf('tab-bots-badge'));

    await h.push({ type: 'todos', machine: 'desk', list: [
        { id: 'todo-a', botId: 'hub', chatId: 'hub', title: 'Load the extension', steps: '', state: 'open', createdAt: ago(30), updatedAt: ago(30) },
        { id: 'todo-b', botId: 'cloud', chatId: 'cloud', title: 'Enter the token', steps: '1. Open **Settings**', link: 'https://example.com/token', state: 'open', createdAt: ago(20), updatedAt: ago(20) },
    ] });
    // A machine always sends its whole list; an old backend also stored the pushes of chats
    const desk = [
        notice('n-awake', { ts: ago(8), updatedAt: ago(8) }),
        notice('n-old', { readAt: ago(1), updatedAt: ago(1), body: 'Read long ago' }),
        notice('n-chat', { kind: 'done', title: 'Hugo', body: 'An answer', url: '/?chat=hub', chatId: 'hub', botId: 'hub', ts: ago(3), updatedAt: ago(3) }),
    ];
    await h.push({ type: 'notifications', machine: 'desk', list: desk });
    await h.push({ type: 'notifications', machine: 'lap', list: [
        notice('n-limit', { kind: 'limit', title: 'Plan limit reached', body: 'The bots pause until 14:00.', ts: ago(5), updatedAt: ago(5) }),
        notice('n-mission', { kind: 'approval', title: 'Shop · approval needed', body: 'Send the newsletter', url: '/?chat=cloud&mission=m1&approval=a1', chatId: 'cloud', ts: ago(4), updatedAt: ago(4) }),
    ] });
    await h.wait(150);
    check('no alerts on Status any more', (await badge()) === null, await badge());
    check('Tasks counts the open points', (await tasksBadge()) === '2' && (await p.getAttribute(tasksTab, 'title')) === '2 things wait for you', [await tasksBadge(), await p.getAttribute(tasksTab, 'title')]);

    await p.click(tasksTab);
    await h.wait(300);
    check('the tab "Tasks" opens a page like the status and is the current tab', (await page()) === 'tasks' && (await hidden('todos')) && (await p.getAttribute(tasksTab, 'aria-current')) === 'page');
    const tasks = () => p.evaluate(() => [...document.querySelectorAll('#notice-todo-list .task-item')].map((li) => ({
        id: li.dataset.todo, bot: li.querySelector('.task-tag')?.textContent, title: li.querySelector('.task-title')?.textContent,
        box: li.querySelector('input.task-check')?.type, open: !!li.querySelector('.task-text'),
    })));
    const listed = await tasks();
    check('the page is called "Tasks", the open points on top as a list "Tasks" with their number', ((await p.textContent('#git-title')) || '') === 'Tasks'
        && (await p.textContent('#notice-todo-head .task-block-name')) === 'Tasks' && (await p.textContent('#notice-todo-head .task-block-count')) === '2', await p.textContent('#notice-todo-head'));
    check('… a row per task with a checkbox, the bot and the title, folded', JSON.stringify(listed) === JSON.stringify([
        { id: 'todo-a', bot: 'Hugo', title: 'Load the extension', box: 'checkbox', open: false },
        { id: 'todo-b', bot: 'Carlo', title: 'Enter the token', box: 'checkbox', open: false },
    ]), listed);
    await p.click('#notice-todo-list [data-todo="todo-b"] .task-row');
    await h.wait(150);
    const body = await p.evaluate(() => {
        const li = document.querySelector('#notice-todo-list [data-todo="todo-b"]');
        return { steps: li.querySelector('.todo-steps strong')?.textContent, link: li.querySelector('.todo-link')?.getAttribute('href'), answer: !!li.querySelector('textarea.todo-answer'), done: !!li.querySelector('button.primary') };
    });
    check('a tap on the row unfolds the steps, the link and the answer', body.steps === 'Settings' && body.link === 'https://example.com/token' && body.answer && body.done, body);
    await p.click('#notice-todo-head .task-block-head');
    await h.wait(100);
    check('the head folds the whole list', (await tasks()).length === 0 && (await p.getAttribute('#notice-todo-head .task-block-head', 'aria-expanded')) === 'false');
    await p.click('#notice-todo-head .task-block-head');
    await h.wait(100);
    await p.click('#notice-todo-list [data-todo="todo-b"] input.task-check');
    await h.wait(150);
    const ticked = h.sent.find((f) => f.type === 'todo_resolve');
    check('ticking a task off resolves it as done, on its machine, and it leaves the list', ticked && ticked.id === 'todo-b' && ticked.state === 'done' && !ticked.answer
        && ticked.machine === 'lap' && JSON.stringify((await tasks()).map((x) => x.id)) === '["todo-a"]' && (await p.textContent('#notice-todo-head .task-block-count')) === '1', ticked);
    await p.click(head);
    await h.wait(300);
    check('the status page has no alerts', (await page()) === 'machines' && (await p.evaluate(() => !document.getElementById('status-notices'))));
    check('the one task not ticked off counts on "Tasks"', (await badge()) === null && (await tasksBadge()) === '1', [await badge(), await tasksBadge()]);

    // the chat header's icon: only this bot's open points; opening the chat reads it, the tab "Bots" counts one less
    await p.click('[data-tab=bots]');
    await h.wait(200);
    await h.openChat('Hugo');
    check('Hugo\'s header: his one point', (await iconBadge()) === '1' && (await p.getAttribute(icon, 'title')) === '1 open task', await iconBadge());
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    const scoped = await p.evaluate(() => ({
        shown: !document.getElementById('todos').hidden, title: document.getElementById('todos-title').textContent,
        cards: [...document.querySelectorAll('#todo-list .task-item')].map((c) => c.dataset.todo),
    }));
    check('… opens just his points in the panel', scoped.shown && scoped.title === 'Tasks · Hugo' && JSON.stringify(scoped.cards) === '["todo-a"]', scoped);
    await p.click('#todos [data-page-back]');
    await h.wait(300);
    await p.click('.pane:not([hidden]) [data-el="btn-back"]');
    await h.wait(300);
    check('Hugo\'s chat read: the tab "Bots" counts one', (await badgeOf('tab-bots-badge')) === '1', await badgeOf('tab-bots-badge'));

    // iPad and desktop: a page over the chat like the status, no side panel
    for (const width of [1100, 1900]) {
        await p.setViewportSize({ width, height: 900 });
        await h.wait(300);
        await p.click('[data-tab=machines]');
        await h.wait(200);
        const status = await p.locator('#git-page').boundingBox();
        await p.click(tasksTab);
        await h.wait(300);
        const notices = await p.locator('#git-page').boundingBox();
        check(`${width} px: the tasks page takes the status page's place`, (await page()) === 'tasks' && (await hidden('todos')) && !(await p.evaluate(() => document.getElementById('app').classList.contains('todos-docked')))
            && JSON.stringify(status) === JSON.stringify(notices), { status, notices });
    }
    // a stuck repo (wish of the user, 2026-12-07): shown although it names a chat; its button prepares the job in the
    // bot's chat, sent only by the user
    await p.setViewportSize({ width: 1100, height: 900 });
    await h.push({ type: 'notifications', machine: 'desk', list: [...desk, notice('n-git', { kind: 'git', title: 'project (Hugo) waits for a decision', body: '2 new commits on the remote and commits of its own here: it cannot simply be fast-forwarded.', url: '/?chat=hub', chatId: 'hub', botId: 'hub', repo: 'C:/www/project', ts: ago(1), updatedAt: ago(1) })] });
    await p.click(tasksTab);
    await h.wait(300);
    const repoRows = await p.evaluate(() => [...document.querySelectorAll('#approval-block [data-notice]')].map((li) => li.dataset.notice));
    check('a stuck repo shows in the block "Approvals" with its button, and counts on Tasks', JSON.stringify(repoRows) === '["n-git"]'
        && await p.isVisible('#approval-block [data-notice="n-git"] .notice-action') && (await tasksBadge()) === '2', [repoRows, await tasksBadge()]);
    const before = h.sent.filter((f) => f.type === 'send').length;
    await p.click('#approval-block [data-notice="n-git"] .notice-action');
    await h.wait(400);
    const draft = await p.evaluate(() => { const t = document.querySelector('.pane:not([hidden]) [data-el="text"], .pane:not([hidden]) textarea'); return t ? t.value : ''; });
    check('… it opens the bot\'s chat with the job in the input, nothing sent', draft.startsWith('Please bring the repo C:/www/project up to date') && h.sent.filter((f) => f.type === 'send').length === before, draft);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
