// An answer given on "Tasks" leads straight to the chat that goes on with it (wish of the user, 2027-01-01): from a card,
// the page of a card with many items and the card of a person, whose instruction may run in a new chat. Dropping stays,
// "Go through" brings up the next one.
import { bot } from './harness.mjs';

const at = '2027-01-01T09:00:00Z';
const question = (id, chatId) => ({ id, chatId, botId: 'hub', kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: at, questions: [
    { question: `Farbe ${id}?`, header: '', multiSelect: false, options: [{ label: 'Blau', description: '' }, { label: 'Rot', description: '' }] }] });
const point = (id, more = {}) => ({ id, botId: 'max', chatId: 'max', title: id, steps: '', state: 'open', createdAt: at, updatedAt: at, ...more });
const many = point('todo-many', { itemCount: 4, answers: [], items: [1, 2, 3, 4].map((n) => ({ id: `i${n}`, n, title: `Text ${n}`, text: `Wortlaut ${n}` })) });
const ask = { title: 'Nachfassen?', options: [{ id: 'A', label: 'Ja', instruction: 'Schreib ihnen.', bot: 'Max' }, { id: 'B', label: 'Später' }] };

export default async function ({ start, check }) {
    const h = await start({ language: 'de',
        bots: [bot('hub', 'Hugo', { machine: 'desk', conversations: [{ id: 'w1', title: 'Logo', createdAt: at }] }), bot('max', 'Max', { machine: 'desk', conversations: [{ id: 'w2', title: 'Nachfassen', createdAt: at }] })],
        auth: () => ({ type: 'auth', ok: true, account: { id: 'main', name: 'Marco', admin: true } }),
        onSend: async (f, _push, _z, reply) => {
            if (f.type === 'auth') await reply({ type: 'people', machine: 'desk', list: [{ id: 'anna', name: 'Anna', admin: false, reach: 'all' }], chats: [{ id: 'anna', updatedAt: at }] });
        } });
    const p = h.page;
    const where = () => p.evaluate(() => ({ tasks: document.getElementById('tasks-page').checkVisibility(), window: [...document.querySelectorAll('.overlay')].some((x) => x.checkVisibility()) }));
    const open = () => p.evaluate(async () => (await import(new URL('js/panes.js', document.baseURI).href)).visibleChats().join());
    const tasks = async () => { await p.evaluate(async () => (await import(new URL('js/board.js', document.baseURI).href)).openTasksPage()); await h.wait(200); };
    const inChat = async (id) => { await h.wait(150); const w = await where(); return !w.tasks && !w.window && (await open()) === id; };
    const list = '#notice-todo-list';

    await h.push({ type: 'approval', machine: 'desk', approval: question('q1', 'hub~w1') });
    await tasks();
    await p.click(`${list} [data-approval=q1] .option >> nth=1`);
    check('a question: one tap answers and leads to its conversation', await inChat('hub~w1') && h.sent.findLast((f) => f.type === 'approval_reply')?.answers['Farbe q1?'] === 'Rot', await open());
    check('… where its card says it is on its way', await p.isVisible('.messages .approval[data-approval=q1] .approval-sending'));
    await h.push({ type: 'approval_done', machine: 'desk', id: 'q1', chatId: 'hub~w1', result: 'Rot' });

    await h.push({ type: 'todos', machine: 'desk', list: [point('todo-1'), point('todo-2'), many] });
    await tasks();
    await p.click(`${list} .approval[data-todo=todo-1] .ask-menu`);
    await p.click(`${list} .approval[data-todo=todo-1] [data-tool=drop]`);
    await h.wait(150);
    check('dropped: stays on "Tasks"', (await where()).tasks);
    await h.push({ type: 'todos', machine: 'desk', list: [point('todo-2'), many] });
    await p.click(`${list} .approval[data-todo=todo-2] .todo-actions .primary`);
    check('a point answered: to its chat', await inChat('max'), await open());

    await h.push({ type: 'todos', machine: 'desk', list: [many] });
    await p.evaluate(() => openChat('hub'));
    await tasks();
    await p.click(`${list} .approval[data-todo=todo-many] .todo-open`);
    for (const n of [1, 2, 3, 4]) await p.click(`.todo-items [data-item=i${n}] [data-act=approve]`);
    await p.click('.todo-items .todo-items-foot .primary');
    await h.wait(100);
    check('many items: the page waits for the machine', (await where()).window && h.sent.findLast((f) => f.type === 'todo_resolve')?.id === 'todo-many');
    await h.push({ type: 'todos', machine: 'desk', list: [] });
    check('… confirmed: no window left, its chat is open', await inChat('max'), [await where(), await open()]);

    const listed = (id) => ({ chatId: 'p:anna', entryId: id, ts: at, ask });
    await h.push({ type: 'person_asks', machine: 'desk', list: [listed('c1')] });
    await tasks();
    await p.click(`${list} .person-card [data-option=A]`);
    await p.click(`${list} .person-card .actions .primary`);
    await h.push({ type: 'ask', machine: 'desk', chatId: 'p:anna', entryId: 'c1', ask: { ...ask, answer: { option: 'A', at }, run: { botId: 'max', chatId: 'max~w2', job: 'j', state: 'working' } } });
    check('the card of a person with an instruction: to the chat its bot works in', await inChat('max~w2'), await open());

    await h.push({ type: 'approval', machine: 'desk', approval: question('q2', 'hub') });
    await h.push({ type: 'approval', machine: 'desk', approval: { ...question('q3', 'hub'), ts: '2027-01-01T09:01:00Z' } });
    await tasks();
    await p.click('.ask-walk-start');
    await p.click(`${list} [data-approval=q2] .option >> nth=0`);
    await h.wait(150);
    check('"Go through" stays', (await where()).tasks);
    await h.push({ type: 'approval_done', machine: 'desk', id: 'q2', chatId: 'hub', result: 'Blau' });
    check('… with the next question', await p.isVisible(`${list} [data-approval=q3]`));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
