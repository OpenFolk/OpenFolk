// The two ways on from a question card on "Tasks" (wish of the user, 2027-01-01): to the card's place in its chat, and to a
// new chat with nothing but the card. SHOT_DIR=<folder> keeps pictures.
import path from 'node:path';
import { bot } from './harness.mjs';

const at = '2027-01-01T09:00:00Z';
const question = { id: 'q1', chatId: 'hub', botId: 'hub', kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: at, late: true, questions: [
    { question: 'Welche Farbe?', header: '', multiSelect: false, options: [{ label: 'Blau', description: '' }, { label: 'Rot', description: '' }] }] };
const point = { id: 'todo-1', botId: 'hub', chatId: 'hub', title: 'Token eintragen', steps: 'Setup › Tresor', state: 'open', createdAt: at, updatedAt: at };
const line = (i) => ({ id: `e${i}`, role: i % 2 ? 'user' : 'assistant', from: 'me', botId: 'hub', text: `Nachricht ${i} ${'mit etwas mehr Text '.repeat(8)}`, ts: new Date(Date.parse(at) + i * 1000).toISOString() });

export default async function ({ start, check }) {
    const long = [...[1, 2, 3].map(line), { id: 'ev1', role: 'event', text: 'Hugo fragt: Token eintragen', ts: at, todo: 'todo-1' }, ...Array.from({ length: 40 }, (_, i) => line(i + 4))];
    const hugo = (conversations = []) => bot('hub', 'Hugo', { machine: 'desk', conversations });
    const h = await start({ language: 'de', bots: [hugo()], history: { hub: long,
        'hub~new1': [{ id: 'n1', role: 'event', text: 'Rückfrage aus dem Chat „Hugo“', ts: at, askMoved: { from: 'hub', entryId: 'e3', about: 'x' } }],
        'hub~new2': [{ id: 'm1', role: 'event', text: 'Rückfrage aus dem Chat „Hugo“', ts: at, askMoved: { from: 'hub', about: 'x' } }, { id: 'm2', role: 'event', text: 'Hugo fragt: Token eintragen', ts: at, todo: 'todo-1' }] } });
    const p = h.page;
    const shot = async (name) => { if (process.env.SHOT_DIR) await p.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`) }); };
    const list = (bots, approvals, more = {}) => h.push({ type: 'bots', machine: 'desk', bots, groups: [], categories: [], states: {}, activity: {}, activeChats: {}, approvals, ...more });
    const tasks = async () => { await p.$eval('#tab-tasks', (x) => x.click()); await h.wait(300); };
    const inView = (sel) => p.$eval(sel, (k) => { const r = k.getBoundingClientRect(), m = k.closest('.messages').getBoundingClientRect(); return r.top >= m.top - 1 && r.top < m.bottom; });
    const chat = () => p.evaluate(() => activePane().chatId);
    await h.push({ type: 'todos', machine: 'desk', list: [point] });
    await list([hugo()], [question], { asks: true });
    await tasks();
    const q = '#notice-todo-list .approval[data-approval=q1]', d = '#notice-todo-list .approval[data-todo=todo-1]';
    const asked = (card) => p.$eval(`${card} .approval-head .asked-at`, (x) => [x.textContent, x.dateTime, x.title]);
    for (const [name, card] of [['a question', q], ['a point', d]]) {
        const [text, iso, title] = await asked(card);
        check(`${name} says day and time it was asked`, /^01\.01\.\D+\d\d:\d\d$/.test(text) && iso === '2027-01-01T09:00:00.000Z' && title.includes('2027'), [text, iso, title]);
    }
    const entries = async (card) => { await p.click(`${card} .ask-menu`); const all = await p.$$eval(`${card} .ask-entry`, (l) => l.map((x) => x.dataset.tool).join()); await p.click(`${card} .ask-menu`); return all; };
    const choose = async (card, tool) => { await p.click(`${card} .ask-menu`); await p.click(`${card} [data-tool=${tool}]`); };
    check('a backend from before: the way to the card only', (await entries(q)) === 'more,later,keep,card,drop', await entries(q));
    await list([hugo()], [question], { asks: true, askMove: true });
    await h.wait(100);
    check('both ways on a question and on a point, the same order', (await entries(q)) === 'more,later,keep,card,new,drop' && (await entries(d)) === 'more,later,card,new,drop', [await entries(q), await entries(d)]);
    check('closed again, the cards show one main button at most', !(await p.$('.ask-entry')) && !(await p.isVisible(`${q} .actions .primary`)) && (await p.$$(`${d} .actions .primary`)).length === 1);
    check('"More" stands left of the main button, in one row and plain', await p.$eval(d, (k) => {
        const main = k.querySelector('.actions .primary'), more = k.querySelector('.ask-menu'), a = main.getBoundingClientRect(), b = more.getBoundingClientRect();
        return b.right < a.left && Math.abs(a.top - b.top) < 2 && Math.abs(a.bottom - b.bottom) < 2 && getComputedStyle(more).backgroundColor !== getComputedStyle(main).backgroundColor;
    }));
    await p.click(`${q} .ask-menu`);
    await p.click(`${d} .ask-menu`);
    check('nothing is wider than the phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot('wege-tasks');
    await p.click(`${q} .ask-menu`);
    await p.click(`${d} .ask-menu`);

    await choose(d, 'card');
    await h.wait(500);
    check('to its place: far up in the chat, the card is in sight', (await chat()) === 'hub' && await inView('.messages .approval[data-todo=todo-1]'));
    check('in the chat the card has no time of its own', !(await p.$('.messages .asked-at')));
    await shot('wege-stelle');
    await tasks();
    await choose(q, 'card');
    await h.wait(500);
    check('a question: its card is in sight', (await chat()) === 'hub' && await inView('.messages .approval[data-approval=q1]'));

    await tasks();
    await choose(q, 'new');
    check('the new chat is the machine\'s to make', h.sent.findLast((f) => f.type === 'ask_move')?.id === 'q1' && !h.sent.some((f) => f.type === 'conversation_new'));
    const moved = { ...question, chatId: 'hub~new1', askedIn: 'hub' };
    const c1 = { id: 'new1', title: 'Welche Farbe?', createdAt: at };
    await list([hugo([c1])], [moved], { asks: true, askMove: true });
    await h.push({ type: 'ask_moved', machine: 'desk', id: 'q1', chatId: 'hub~new1' });
    await h.wait(400);
    check('it opens with the card and no message', (await chat()) === 'hub~new1' && await p.isVisible('.messages .approval[data-approval=q1]') && !(await p.$('.pane:not([hidden]) .messages .bubble')));
    await shot('wege-neu');
    await p.click('.pane:not([hidden]) .messages .event .handover-link');
    await h.wait(400);
    check('its line leads back to where it was asked; the card is there no more', (await chat()) === 'hub' && !(await p.$('.messages .approval[data-approval=q1]')) && await inView('.messages [data-eid=e3], .messages [data-id=e3]'));
    check('leaving the new chat does not delete it', !h.sent.some((f) => f.type === 'conversation_delete'));
    await tasks();
    check('moved once: no second time', (await entries(q)) === 'more,later,keep,card,drop');

    // a point leaves its place in the old chat
    await choose(d, 'new');
    await list([hugo([c1, { id: 'new2', title: 'Token eintragen', createdAt: at }])], [moved], { asks: true, askMove: true });
    await h.push({ type: 'todos', machine: 'desk', list: [{ ...point, chatId: 'hub~new2', askedIn: 'hub' }] });
    await h.push({ type: 'ask_moved', machine: 'desk', id: 'todo-1', chatId: 'hub~new2' });
    await h.wait(400);
    check('a point: its card in the new chat', (await chat()) === 'hub~new2' && await p.isVisible('.messages .approval[data-todo=todo-1]'));
    await p.evaluate(() => openChat('hub'));
    await h.wait(400);
    check('… and only its line in the old one', !(await p.$('.messages .approval[data-todo=todo-1]')) && !!(await p.$('.messages .todo-place .event')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
