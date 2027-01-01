// What a question card offers besides its answers (wish of the user, 2026-12-30): background, asking back, putting off,
// passing on, taking the recommendations, deciding for good, going through all of them, and the answer from a
// notification. A backend from before that offers none of it. SHOT_DIR=<folder> keeps pictures.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { bot } from './harness.mjs';

const at = '2026-12-30T09:00:00Z';
const option = (label, description = '', more = {}) => ({ label, description, ...more });
const colour = { id: 'q1', chatId: 'hub', botId: 'hub', kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: at, questions: [
    { question: 'Welche Farbe?', header: 'Farbe', multiSelect: false, context: 'Für den **Flyer**.', info: 'Blau druckt *günstiger*.', recommended: 'Blau', options: [option('Blau', 'Wie das Logo', { preview: '`#0044cc`' }), option('Rot')] },
    { question: 'Welche Größe?', header: '', multiSelect: false, options: [option('A5 (Empfohlen)'), option('A4')] },
    { question: 'Welcher Tag?', header: '', multiSelect: false, options: [option('Montag'), option('Freitag')] },
] };
const point = { id: 'todo-1', botId: 'max', chatId: 'max', title: 'Text für den Flyer', steps: 'Geht heute in den Druck.', state: 'open', createdAt: at, updatedAt: at, itemCount: 3, answers: [], items: [
    { id: 'a', n: 1, title: 'Überschrift', text: 'Endlich Feierabend', info: 'Steht ganz oben.' },
    { id: 'b', n: 2, title: 'Papier', options: [{ id: 'A', label: 'Matt' }, { id: 'B', label: 'Glanz' }], recommended: 'A' },
    { id: 'c', n: 3, title: 'Falz', options: [{ id: 'A', label: 'Mitte' }, { id: 'B', label: 'Drittel' }], recommended: 'B' },
] };
const ask = { title: 'Freitag Zeit?', text: 'Für den Aufbau.', info: 'Nur ein halber Tag.', options: [{ id: 'A', label: 'Ja' }, { id: 'B', label: 'Nein' }] };

export default async function ({ start, check }) {
    const h = await start({ language: 'de', bots: [bot('hub', 'Hugo', { machine: 'desk' }), bot('max', 'Max', { machine: 'desk' }), bot('chief', 'Charlotte', { machine: 'desk' })],
        history: { max: [{ id: 'e1', role: 'event', text: 'Max fragt: Text für den Flyer', ts: at, todo: 'todo-1', todoItems: 3 }], 'p:anna': [{ id: 'c1', role: 'user', from: 'person:anna', text: 'x', ts: at, ask }] },
        onSend: async (f, _push, _z, reply) => {
            if (f.type === 'auth') await reply({ type: 'people', machine: 'desk', list: [{ id: 'anna', name: 'Anna', admin: false, reach: 'all' }], chats: [{ id: 'anna', updatedAt: at }] });
        } });
    const p = h.page;
    const shot = async (name) => { if (process.env.SHOT_DIR) { fs.mkdirSync(process.env.SHOT_DIR, { recursive: true }); await p.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`) }); } };
    const last = (type) => h.sent.findLast((f) => f.type === type);
    const bots = (approvals, more = {}) => h.push({ type: 'bots', machine: 'desk', bots: h.state?.bots ?? [bot('hub', 'Hugo', { machine: 'desk' }), bot('max', 'Max', { machine: 'desk' }), bot('chief', 'Charlotte', { machine: 'desk' })], groups: [], categories: [], states: {}, activity: {}, activeChats: {}, approvals, ...more });
    const show = (a) => h.push({ type: 'approval', machine: 'desk', approval: a });
    await p.evaluate(() => { state.settings = { ...state.settings, lead: 'chief' }; });

    // ---- a backend from before
    await show(colour);
    await h.openChat('Hugo');
    const card = '.messages .approval[data-approval=q1]';
    const entries = async () => { await p.click(`${card} .ask-menu`); const all = await p.$$eval(`${card} .ask-entry`, (l) => l.map((x) => x.dataset.tool).join()); await p.click(`${card} .ask-menu`); return all; };
    const choose = async (on, tool) => { await p.click(`${on} .ask-menu`); await p.click(`${on} [data-tool=${tool}]`); };
    check('old backend: background shown, no tools it would not understand', await p.isVisible(`${card} .ask-info summary`) && (await entries()) === 'take,drop' && !(await p.$(`${card} .ask-keep`)), await entries());

    await bots([colour], { asks: true });
    await h.wait(100);
    check('new backend: the card on screen gets its tools', (await entries()) === 'more,later,pass,keep,take,drop' && (await p.$$(card)).length === 1, await entries());
    await p.click(`${card} .ask-menu`);
    check('each says in a sentence what it does', await p.$$eval(`${card} .ask-entry`, (l) => l.every((x) => x.querySelector('.ask-entry-hint').textContent.length > 15)));
    await h.wait(100);
    check('unfolded at the end of the chat, it is read from its top', await p.$eval(`${card} .ask-menu`, (x) => x.getBoundingClientRect().top >= x.closest('.messages').getBoundingClientRect().top - 1));
    check('"More" is in the row of the buttons', (await p.textContent(`${card} > .actions .ask-menu`)) === 'Mehr');
    await shot('menue');
    await p.click(`${card} .ask-menu`);

    // ---- more, recommended, always
    check('what it is about stands with the question, the background is folded', (await p.textContent(`${card} .ask-context strong`)) === 'Flyer' && !(await p.isVisible(`${card} .ask-info-text`)));
    await p.click(`${card} .ask-info summary`);
    check('"More" shows background and what a choice would look like', (await p.textContent(`${card} .ask-info-text`)).includes('günstiger') && (await p.textContent(`${card} .ask-info`)).includes('#0044cc'));
    check('the bot\'s recommendation is a badge, nothing is picked', (await p.$$(`${card} .question:not(.step-off) .option-recommended`)).length === 1 && !(await p.$(`${card} .option.selected`)));
    await shot('mehr-infos');
    await p.fill(`${card} .question >> nth=0 >> input.free`, 'Grün');
    await p.focus(`${card} .question >> nth=0 >> input.free`);
    await show({ ...colour, advice: [{ from: 'chief', question: 'Welche Farbe?', pending: true, at }] });
    check('advice asked for: said on the card; text, focus and the open background stay', (await p.textContent(`${card} .ask-advice`)).includes('Charlotte') && (await p.inputValue(`${card} input.free >> nth=0`)) === 'Grün'
        && await p.evaluate(() => document.activeElement?.classList.contains('free')) && await p.isVisible(`${card} .ask-info-text`));
    await show({ ...colour, advice: [{ from: 'chief', question: 'Welche Farbe?', option: 'B', text: 'Fällt **mehr** auf.', at }] });
    check('the advice names option and reason and picks nothing', (await p.textContent(`${card} .ask-advice`)).includes('B · Rot') && (await p.textContent(`${card} .ask-advice-text strong`)) === 'mehr' && !(await p.$(`${card} .option.selected`)));
    await p.fill(`${card} .question >> nth=0 >> input.free`, '');
    await shot('rat');
    await choose(card, 'take');
    await h.wait(50);
    const picked = () => p.$$eval(`${card} .option.selected strong`, (l) => l.map((x) => x.textContent).join());
    check('taking the recommendations picks those only and sends nothing', (await picked()) === 'Blau,A5' && !last('approval_reply') && !(await entries()).includes('take'), await picked());
    await p.click(`${card} .question >> nth=2 >> .option >> nth=1`);
    check('no tick to see until it is wanted', !(await p.isVisible(`${card} .ask-keep`)));
    await choose(card, 'keep');
    check('… then the question in view has it ticked', await p.isChecked(`${card} .question >> nth=2 >> .ask-keep input`) && !(await p.isChecked(`${card} .question >> nth=0 >> .ask-keep input`)));

    // ---- ask back
    await choose(card, 'more');
    await p.fill(`${card} .ask-panel textarea`, 'Was kostet Rot?');
    await shot('nachfragen');
    await p.click(`${card} .ask-panel .primary`);
    check('asked back: goes to the bot, the card stays as it is', last('ask_more')?.id === 'q1' && last('ask_more').text === 'Was kostet Rot?' && !(await p.$(`${card} .ask-panel`)) && (await picked()) === 'Blau,A5,Freitag');

    // ---- pass on
    await choose(card, 'pass');
    check('pass on: to the lead or a person, nothing chosen yet, nothing sent', (await p.$$eval(`${card} .ask-choices .btn`, (l) => l.map((x) => x.textContent).join())) === 'Charlotte,Anna' && !(await p.$(`${card} .ask-panel .primary`)));
    await p.selectOption(`${card} .ask-panel select`, 'Welche Farbe?');
    await p.click(`${card} .ask-choices .btn >> nth=1`);
    const whole = await p.textContent(`${card} .ask-pass-text`);
    check('the whole text is shown before it goes to a person', ['Welche Farbe?', 'Für den Flyer', 'günstiger', 'A · Blau (Wie das Logo)', 'B · Rot'].every((x) => whole.includes(x)) && !last('ask_pass'), whole);
    await shot('weitergeben');
    await p.click(`${card} .ask-panel .primary`);
    check('… and goes with the question it is about', JSON.stringify([last('ask_pass')?.id, last('ask_pass')?.question, last('ask_pass')?.to]) === '["q1","Welche Farbe?","p:anna"]', last('ask_pass'));

    // ---- put off
    await choose(card, 'later');
    check('one tap puts it off, without a time to choose and without a reminder', last('ask_defer')?.id === 'q1' && last('ask_defer').on === true && !('until' in last('ask_defer')) && !(await p.$(`${card} .ask-panel`)), last('ask_defer'));
    await show({ ...colour, deferred: { at } });
    check('in the chat it is one line now, and the chat waits for nothing', (await p.textContent(`${card} .ask-off`)).includes('Zurückgestellt') && !(await p.$(`${card} .option`)) && await p.evaluate(() => document.getElementById('tab-tasks-badge')?.hidden !== false));
    await shot('zurueckgestellt-chat');

    // ---- "Tasks"
    await h.push({ type: 'todos', machine: 'desk', list: [point] });
    await h.push({ type: 'person_asks', machine: 'desk', list: [{ chatId: 'p:anna', entryId: 'c1', ts: '2026-12-30T10:00:00Z', ask }] });
    await p.$eval('#tab-tasks', (x) => x.click());
    await h.wait(300);
    check('on "Tasks" it is in a list of its own, folded, and not among the open ones', (await p.textContent('.ask-later .task-block-head')).includes('Zurückgestellt') && !(await p.$('.ask-later li')) && (await p.$$eval('#notice-todo-list > .ask-list > li', (l) => l.map((x) => x.dataset.ask).join())) === 'todo-1,c1');
    await p.click('.ask-later .task-block-head');
    await p.click('.ask-later .task-row');
    check('unfolded it is the whole card, to be answered as it is', await p.isVisible('.ask-later .approval[data-approval=q1] .ask-off') && (await p.$$('.ask-later .option')).length === 6);
    await shot('tasks');
    await p.click('.ask-later .ask-off .btn');
    check('and can be brought back', last('ask_defer').on === false && last('ask_defer').id === 'q1');
    await show(colour);
    check('brought back: among the open ones again, no empty list left', !(await p.$('.ask-later')) && !!(await p.$('#notice-todo-list > .ask-list [data-ask=q1]')));

    // ---- a point: background, recommendations, advice on a wording
    const flyer = '#notice-todo-list .approval[data-todo=todo-1]';
    check('an item of a point has its background too', (await p.textContent(`${flyer} [data-item=a] .ask-info`)).includes('Steht ganz oben.'));
    await choose(flyer, 'take');
    check('recommendations decide the choices, never a wording', (await p.getAttribute(`${flyer} [data-item=a]`, 'data-state')) === '' && (await p.getAttribute(`${flyer} [data-item=b]`, 'data-state')) === 'chosen' && h.sent.filter((f) => f.type === 'todo_item').every((f) => f.item !== 'a') && !last('todo_resolve'));
    await h.push({ type: 'todos', machine: 'lap', list: [{ ...point, updatedAt: '2026-12-30T09:00:01Z' }] });
    await h.push({ type: 'todos', machine: 'desk', list: [{ ...point, advice: [{ from: 'p:anna', question: 'a', option: 'B', text: 'Klingt müde.', at }] }] });
    check('advice of a person on a wording, also when another machine has a newer copy', (await p.textContent(`${flyer} [data-item=a] .ask-advice`)).includes('Anna') && (await p.textContent(`${flyer} [data-item=a] .ask-advice`)).includes('lieber nicht') && (await p.getAttribute(`${flyer} [data-item=a]`, 'data-state')) === '');

    await h.push({ type: 'todo_answers', machine: 'desk', id: 'todo-1', answers: h.sent.filter((f) => f.type === 'todo_item').map((f) => ({ id: f.item, ...f.answer })) });
    check('decisions the machine confirmed stay on a point with advice', (await p.getAttribute(`${flyer} [data-item=b]`, 'data-state')) === 'chosen' && (await p.getAttribute(`${flyer} [data-item=c]`, 'data-state')) === 'chosen');

    // ---- the card of a person
    const anna = '#notice-todo-list .person-card';
    check('a person\'s card is there with its background', (await p.textContent(`${anna} .approval-head`)).includes('Anna') && (await p.textContent(`${anna} .ask-info`)).includes('halber Tag'));
    await choose(anna, 'later');
    check('… put off with one tap too', last('ask_defer').id === 'p:anna/c1' && last('ask_defer').on === true);
    await p.click(`${anna} [data-option=A]`);
    await p.click(`${anna} .actions .primary`);
    check('… and answered from there', last('person_ask_answer')?.entryId === 'c1' && last('person_ask_answer').option === 'A');
    await h.push({ type: 'ask', machine: 'desk', chatId: 'p:anna', entryId: 'c1', ask: { ...ask, answer: { option: 'A', at } } });
    check('… gone at once, whatever another machine still lists', !(await p.$(anna)));

    // ---- go through (the answer led to the chat)
    await p.$eval('#tab-tasks', (x) => x.click());
    await h.wait(200);
    await p.click('.ask-walk-start');
    const now = () => p.$$eval('#notice-todo-list > .ask-list > li', (l) => l.map((x) => x.dataset.ask).join());
    check('go through: one at a time, the bot that waits first', (await now()) === 'q1' && (await p.textContent('.ask-walk-left')) === 'Noch 2 Rückfragen', await now());
    await shot('durchgehen');
    await p.click('.ask-walk .btn >> nth=0');
    check('skipped: the next one', (await now()) === 'todo-1');
    await p.click('.ask-walk .btn >> nth=0');
    check('after the last one the list is back', (await now()) === 'q1,todo-1' && !(await p.$('.ask-walk')));
    check('nothing is wider than the phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.approval')].every((x) => x.scrollWidth <= x.clientWidth + 1)));

    // ---- answered, with a decision for good
    const list = '#notice-todo-list .approval[data-approval=q1]';
    await p.click(`${list} .actions .primary`);
    const reply = last('approval_reply');
    check('answered with everything picked before; only the ticked question is kept for good', reply?.answers['Welcher Tag?'] === 'Freitag' && reply.answers['Welche Größe?'] === 'A5 (Empfohlen)' && JSON.stringify(reply.keep) === '["Welcher Tag?"]', reply);
    await h.push({ type: 'approval_done', machine: 'desk', id: 'q1', chatId: 'hub', result: 'ok' });

    // ---- the answer from a notification
    const single = { ...colour, id: 'q2', questions: [colour.questions[0]] };
    const tap = (id, n) => p.evaluate(async ([i, o]) => (await import(new URL('js/push-answer.js', document.baseURI).href)).takePushAnswer(`/?chat=hub&answer=${i}&option=${o}`), [id, n]);
    await tap('q2', 1);
    check('tapped before the question is known: nothing yet', last('approval_reply').id === 'q1');
    await bots([single], { asks: true });
    await h.wait(50);
    check('… and answered as soon as its machine lists it', last('approval_reply').id === 'q2' && last('approval_reply').answers['Welche Farbe?'] === 'Rot', last('approval_reply'));
    await bots([{ ...colour, id: 'q3' }, { id: 'ok1', chatId: 'hub', botId: 'hub', kind: 'tool', tool: 'Bash', summary: 'rm', detail: '', ts: at }], { asks: true });
    await tap('q3', 0);
    await tap('ok1', 0);
    await h.wait(50);
    check('never several questions, never an approval', last('approval_reply').id === 'q2');
    // the service worker: the choices as buttons, a tapped one opens the app with it
    const on = {};
    const opened = [];
    let shown;
    vm.runInNewContext(fs.readFileSync(new URL('../../webapp/sw.js', import.meta.url), 'utf8'), { URL, self: {
        addEventListener: (n, fn) => { on[n] = fn; }, location: { origin: 'https://x.test' }, Notification: { maxActions: 2 },
        registration: { showNotification: async (title, o) => { shown = o; } }, clients: { matchAll: async () => [], openWindow: async (u) => { opened.push(u); } },
    } });
    on.push({ data: { json: () => ({ title: 'Hugo', url: '/?chat=hub', answers: { id: 'q2', labels: ['Blau', 'Rot', 'Grün'] } }) }, waitUntil: () => undefined });
    check('the notification has as many choices as the system shows', JSON.stringify(shown.actions) === '[{"action":"option-0","title":"Blau"},{"action":"option-1","title":"Rot"}]', shown.actions);
    const notification = { close: () => undefined, data: shown.data };
    let done;
    on.notificationclick({ action: 'option-1', notification, waitUntil: (x) => { done = x; } });
    await done;
    on.notificationclick({ action: '', notification, waitUntil: (x) => { done = x; } });
    await done;
    check('a tapped choice opens the app with it, the notification itself only the chat', JSON.stringify(opened) === '["https://x.test/?chat=hub&answer=q2&option=1","https://x.test/?chat=hub"]', opened);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
