// Tasks from several machines: every machine reports its copy of the account's points, and until they have synced one
// may still have a point as open that another has answered, or not yet have a new one. The app unites the lists by id
// (newer updatedAt wins), in the order the points were made, so the tasks page and a bot's panel show the same points
// whichever machine reported last. Points from a bot's further chats count for the bot in every one of its chats.
import { bot } from './harness.mjs';

const at = (m) => `2026-12-02T11:${String(m).padStart(2, '0')}:00Z`;
const todo = (id, botId, chatId, m, extra = {}) => ({ id, botId, chatId, title: `Task ${id}`, steps: '', state: 'open', createdAt: at(m), updatedAt: at(m), ...extra });

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('app', 'Anton', { machine: 'desk' }), bot('cloud', 'Carlo', { machine: 'desk' })], online: ['desk', 'think'] });
    const p = h.page;
    await p.setViewportSize({ width: 1900, height: 900 });
    await h.wait(200);
    const a = todo('t-a', 'app', 'app', 1);
    const b = todo('t-b', 'app', 'app~2afeaf03', 2);
    const c = todo('t-c', 'cloud', 'cloud', 3);
    const d = todo('t-d', 'app', 'app', 4);
    // desk is up to date: a done, d new; think has not synced yet (a open, no d) and lists in another order
    await h.push({ type: 'todos', machine: 'desk', list: [{ ...a, state: 'done', updatedAt: at(5), resolvedAt: at(5) }, b, c, d] });
    await h.push({ type: 'todos', machine: 'think', list: [c, b, a] });
    await h.wait(100);
    const notices = () => p.evaluate(() => [...document.querySelectorAll('#notice-todo-list .task-item')].map((x) => x.dataset.todo));
    const showNotices = async () => { if (!(await p.evaluate(() => { const g = document.getElementById('git-page'); return !g.hidden && g.dataset.page === 'tasks'; }))) await p.$eval('#tab-tasks', (x) => x.click()); };
    const panel = () => p.evaluate(() => [...document.querySelectorAll('#todo-list .task-item')].map((x) => x.dataset.todo));
    await showNotices();
    await h.wait(200);
    check('tasks page: a stale machine brings no answered point back and loses no new one, in the order made', JSON.stringify(await notices()) === '["t-b","t-c","t-d"]', await notices());
    await h.openChat('Anton');
    await p.$eval('.pane:not([hidden]) [data-el="chat-todos"]', (x) => x.click());
    await h.wait(300);
    check('Anton\'s panel: the same points of his, including the one from his further chat', JSON.stringify(await panel()) === '["t-b","t-d"]', await panel());
    check('Anton\'s icon counts them', (await p.textContent('.pane:not([hidden]) [data-el="chat-todos"] .badge')) === '2');

    // answered in the panel: gone from both at once, and think's stale list arriving afterwards does not bring it back
    await p.click('#todo-list .task-item[data-todo="t-d"] .todo-actions .primary');
    await h.wait(100);
    await h.push({ type: 'todos', machine: 'think', list: [c, b, a, d] });
    await h.wait(100);
    await showNotices();
    await h.wait(200);
    check('answered in the panel: gone from the tasks page too, also after a stale list', JSON.stringify(await notices()) === '["t-b","t-c"]', await notices());
    // the machines report it done: stays done
    await h.push({ type: 'todos', machine: 'desk', list: [b, c, { ...d, state: 'done', updatedAt: at(9), resolvedAt: at(9) }] });
    await h.push({ type: 'todos', machine: 'think', list: [c, b, { ...a, state: 'done', updatedAt: at(5) }, { ...d, state: 'done', updatedAt: at(9) }] });
    await h.wait(100);

    // ticked on the tasks page: gone from the bot's panel and its icon
    await p.click('#notice-todo-list .task-item[data-todo="t-b"] .todo-actions .primary');
    await h.wait(100);
    check('ticked on the tasks page: sent to the machine', h.sent.some((f) => f.type === 'todo_resolve' && f.id === 't-b' && f.state === 'done'));
    check('ticked on the tasks page: only Carlo\'s left there', JSON.stringify(await notices()) === '["t-c"]', await notices());
    await h.push({ type: 'todos', machine: 'think', list: [c, b] });
    await h.wait(100);
    check('a stale list after the tick brings nothing back', JSON.stringify(await notices()) === '["t-c"]', await notices());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
