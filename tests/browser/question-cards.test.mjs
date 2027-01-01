// One question card everywhere (wish of the user, 2026-12-30): a bot's question and a point of ask_user look and are
// answered the same in the chat and on "Tasks"; what is picked on one copy shows on the other; on a phone one question at
// a time. SHOT_DIR=<folder> keeps pictures.
import path from 'node:path';
import { bot } from './harness.mjs';

const at = '2026-12-30T09:00:00Z';
const option = (label, description = '') => ({ label, description });
const question = { id: 'q1', chatId: 'hub', botId: 'hub', kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: at, questions: [
    { question: 'Welche Farbe?', header: '', multiSelect: false, options: [option('Blau (Empfohlen)', 'Wie das Logo'), option('Rot', 'Fällt mehr auf')] },
    { question: 'Welche Größen?', header: '', multiSelect: true, options: [option('S'), option('M'), option('L')] },
] };
const point = { id: 'todo-1', botId: 'max', chatId: 'max', title: 'Text für den Flyer', steps: 'Geht heute in den Druck.', state: 'open', createdAt: at, updatedAt: at, itemCount: 2, answers: [], items: [
    { id: 'a', n: 1, title: 'Überschrift', text: 'Endlich Feierabend' },
    { id: 'b', n: 2, title: 'Papier', options: [{ id: 'A', label: 'Matt' }, { id: 'B', label: 'Glanz' }], recommended: 'A' },
] };

export default async function ({ start, check }) {
    const h = await start({ language: 'de', bots: [bot('hub', 'Hugo', { machine: 'desk' }), bot('max', 'Max', { machine: 'desk' })],
        history: { max: [{ id: 'e1', role: 'event', text: 'Für dich zu tun, von Max: Text für den Flyer', ts: at, todo: 'todo-1', todoItems: 2 }] } });
    const p = h.page;
    const shot = async (name) => { if (process.env.SHOT_DIR) await p.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`) }); };
    await h.push({ type: 'approval', machine: 'desk', approval: question });
    await h.push({ type: 'todos', machine: 'desk', list: [point] });

    await h.openChat('Hugo');
    const card = '.messages .approval[data-approval=q1]';
    const list = '#notice-todo-list .approval[data-approval=q1]';
    const shown = (sel) => p.$$eval(`${sel} .question`, (l) => l.map((x) => x.checkVisibility()));
    check('phone: one question at a time, "Answer" only at the last', JSON.stringify(await shown(card)) === '[true,false]' && !(await p.isVisible(`${card} .actions .primary`)) && (await p.textContent(`${card} .question-step`)) === '1 von 2');
    check('the advice in a label is a badge, not part of the words', (await p.textContent(`${card} .option >> nth=0 >> strong`)) === 'Blau' && (await p.textContent(`${card} .option-recommended`)) === 'Empfohlen');
    await shot('frage-chat');
    await p.click(`${card} .option >> nth=0`);
    await h.wait(300);
    check('a pick goes on to the next question', JSON.stringify(await shown(card)) === '[false,true]' && await p.isVisible(`${card} .actions .primary`));
    await p.click(`${card} .question >> nth=1 >> .option >> nth=0`);

    // the same card on "Tasks"
    await p.$eval('#tab-tasks', (x) => x.click());
    await h.wait(300);
    check('on "Tasks": both as cards, answerable there', (await p.$$('#notice-todo-list .ask-item.shown .approval')).length === 2 && (await p.textContent('#notice-todo-head .task-block-name')) === 'Rückfragen');
    check('what was picked in the chat is picked there, at the same question', JSON.stringify(await p.$$eval(`${list} .option`, (l) => l.map((x) => x.classList.contains('selected')))) === '[true,false,true,false,false]' && JSON.stringify(await shown(list)) === '[false,true]');
    check('the block "Approvals" has none of it', await p.evaluate(() => document.getElementById('approval-block').hidden));
    await shot('frage-tasks');
    // the picture leads to the bot; in the chat itself it is only a picture
    check('in the chat the picture leads nowhere', !(await p.$(`${card} .avatar-link`)) && !!(await p.$(`${card} .approval-head .avatar`)));
    await p.click('#notice-todo-list .approval[data-todo=todo-1] .avatar-link');
    await h.wait(200);
    check('on "Tasks" the picture leads to the bot', (await p.evaluate(() => activePane().chatId)) === 'max' && !(await p.isVisible('#tasks-page')));
    await p.$eval('#tab-tasks', (x) => x.click());
    await h.wait(300);
    await p.focus(`${list} .question >> nth=1 >> input.free`);
    await h.push({ type: 'todos', machine: 'desk', list: [point] });
    check('a list arriving meanwhile leaves the field its focus', await p.evaluate(() => document.activeElement?.classList.contains('free')));
    await p.click(`${list} .question >> nth=1 >> .option >> nth=2`);
    await p.click(`${list} .actions .primary`);
    await h.wait(100);
    const reply = h.sent.findLast((f) => f.type === 'approval_reply');
    check('answered from "Tasks": the labels as the bot gave them', reply?.id === 'q1' && reply.answers['Welche Farbe?'] === 'Blau (Empfohlen)' && reply.answers['Welche Größen?'] === 'S, L', reply);
    check('both copies say it is on its way', (await p.$$('.approval[data-approval=q1] .approval-sending')).length === 2);
    await h.push({ type: 'approval_done', machine: 'desk', id: 'q1', chatId: 'hub', result: 'Blau' });
    await h.wait(100);
    await p.$eval('#tab-tasks', (x) => x.click());
    await h.wait(200);
    check('closed: gone everywhere', !(await p.$('.approval[data-approval=q1]')));

    // the point: its few items on the card itself
    const flyer = '#notice-todo-list .approval[data-todo=todo-1]';
    await p.click(`${flyer} [data-item=a] [data-act=approve]`);
    await p.click('[data-tab=bots]');
    await h.openChat('Max');
    const inChat = '.todo-place .approval[data-todo=todo-1]';
    check('the point\'s card stands in the chat in place of its line, decided as on "Tasks"', await p.isVisible(inChat) && !(await p.$('.pane:not([hidden]) .event .handover-link')) && (await p.getAttribute(`${inChat} [data-item=a]`, 'data-state')) === 'approved');
    await p.click(`${inChat} [data-item=b] [data-act=option-A]`);
    await shot('punkt-chat');
    check('nothing is wider than the phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.approval')].every((x) => x.scrollWidth <= x.clientWidth + 1)));
    await p.click(`${inChat} .todo-items-foot .primary`);
    await h.wait(100);
    const sent = h.sent.findLast((f) => f.type === 'todo_resolve');
    check('sent from the chat with exactly the decisions shown', sent?.id === 'todo-1' && JSON.stringify(sent.items.map((x) => x.decision)) === '["approved","chosen"]', sent);
    await h.push({ type: 'todos', machine: 'desk', list: [] });
    await h.wait(100);
    check('answered: the line is back in the chat', !(await p.$(inChat)) && (await p.textContent('.pane:not([hidden]) .todo-place .event')).includes('Flyer'));

    // many questions: the first as cards, the rest as rows that unfold
    await h.push({ type: 'todos', machine: 'desk', list: [1, 2, 3, 4, 5].map((n) => ({ id: `t${n}`, botId: 'max', chatId: 'max', title: `Punkt ${n}`, steps: '', state: 'open', createdAt: `2026-12-30T09:0${n}:00Z`, updatedAt: at, ...(n === 5 ? { blocks: true } : {}) })) });
    await p.$eval('#tab-tasks', (x) => x.click());
    await h.wait(200);
    check('the one a bot waits for comes first; three cards, then rows', (await p.$$eval('#notice-todo-list .ask-item', (l) => l.map((x) => x.dataset.ask + (x.classList.contains('shown') ? '+' : '')))).join() === 't5+,t1+,t2+,t3,t4');
    await p.click('#notice-todo-list [data-ask=t4] .task-row');
    check('a tap unfolds a row into its card', await p.isVisible('#notice-todo-list .approval[data-todo=t4]'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
