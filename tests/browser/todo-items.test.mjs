// A card with items (ask_user, webapp/js/todo-items.js) on a phone: opened from its line in the chat; a wording is
// released, changed or dropped, a choice picked, each kept on the machine at once and taken back by a second tap; what
// is on screen is what goes out; undecided items are named before sending, an open change holds it up; the page stays
// until the machine confirms. SHOT_DIR=<folder> keeps pictures.
import path from 'node:path';
import { bot, onDialog } from './harness.mjs';

const at = '2026-12-28T13:30:00Z';
const items = [
    { id: 'dm-1', title: 'Antwort an Alex Beispiel', context: 'Fragt nach den **Folien** vom Termin.\nEmpfehlung: kurz antworten.', text: 'Hi Alex,\n\nklar, die Folien findest du im Kursbereich unter „Material“.\n\nViele Grüße' },
    { id: 'c-2', title: 'Kommentar unter „Vorstellung“', context: 'Neues Mitglied stellt sich vor.', text: 'Willkommen! Womit willst du *zuerst* starten?' },
    { id: 'join-3', title: 'Beitrittsanfrage von Kim Muster', context: 'Profil ohne Bild, Antwort plausibel.', options: [{ id: 'A', label: 'Annehmen' }, { id: 'B', label: 'Erst nachfragen', hint: 'eine Rückfrage per Nachricht' }, { id: 'C', label: 'Ablehnen' }], recommended: 'A' },
    { id: 'dm-4', title: 'Antwort an Robin Test', text: 'Morgen um zehn passt mir gut.' },
    ...Array.from({ length: 21 }, (_, i) => ({ id: `x-${i + 5}`, title: `Weiterer Vorgang ${i + 5}`, text: 'Lorem ipsum dolor sit amet. '.repeat(20).trim() })),
].map((x, i) => ({ ...x, n: i + 1 }));
const card = (answers = []) => ({ id: 'todo-r', botId: 'hub', chatId: 'hub', title: 'Rundgang vom 28.12.', steps: '25 Vorgänge, einzeln zu entscheiden.', state: 'open', createdAt: at, updatedAt: at, items, itemCount: items.length, answers });

export default async function ({ start, check }) {
    const h = await start({
        language: 'de', bots: [bot('hub', 'Hugo', { machine: 'desk' })],
        history: { hub: [{ id: 'e1', role: 'event', text: 'Für dich zu tun, von Hugo: Rundgang vom 28.12.', ts: at, todo: 'todo-r', todoItems: 25 }] },
    });
    const p = h.page;
    const shot = async (name) => { if (process.env.SHOT_DIR) await p.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`) }); };
    const asked = [];
    let yes = true;
    await onDialog(p, (d) => { asked.push(d.message()); if (yes) d.accept(); else d.dismiss(); });
    const it = (id) => `.todo-items .todo-item[data-item="${id}"]`;
    const act = (id, name) => p.click(`${it(id)} [data-act="${name}"]`);
    const decisions = () => h.sent.filter((f) => f.type === 'todo_item');
    const last = () => decisions().at(-1);
    const state = (id) => p.getAttribute(it(id), 'data-state');
    const count = () => p.textContent('.todo-items-foot .todo-items-count');
    const sends = () => h.sent.filter((f) => f.type === 'todo_resolve');
    const send = '.todo-items-foot .primary';

    await h.push({ type: 'todos', machine: 'desk', list: [card()] });
    await h.openChat('Hugo');
    await p.click('.pane:not([hidden]) .event .handover-link');
    await h.wait(300);
    const box = await p.locator('.dialog.todo-items').boundingBox();
    check('phone: the line in the chat opens the card as a page', box && box.width >= 399 && (await p.$$('.todo-items .todo-item')).length === 25, box);
    check('nothing decided: "Send" is off, the recommended choice is marked, not chosen', await p.isDisabled(send) && (await count()) === '0 von 25 entschieden' && (await p.$$('.todo-items [aria-pressed="true"]')).length === 0 && (await p.textContent(`${it('join-3')} [data-act="option-A"]`)).includes('Empfohlen'));
    check('the wording as it goes out, no Markdown; the context with it', (await p.textContent(`${it('c-2')} .todo-item-text`)) === items[1].text && !!(await p.$(`${it('dm-1')} .todo-item-context strong`)));
    const foot = await p.locator('.todo-items-foot').boundingBox();
    check('the bar with "Send" stays at the bottom, nothing is wider than the phone', foot && foot.y + foot.height <= 861 && foot.y > 700 && await p.evaluate(() => { const d = document.querySelector('.dialog.todo-items'); return d.scrollWidth <= d.clientWidth; }), foot);
    const small = await p.$$eval('.todo-items .todo-item button', (l) => l.filter((b) => b.getBoundingClientRect().height < 40).length);
    check('every button is big enough for a thumb', small === 0, small);
    await shot('1-offen');

    await act('dm-1', 'approve');
    check('released: sent to the machine at once, shown at once', last().id === 'todo-r' && last().item === 'dm-1' && last().answer.decision === 'approved' && last().answer.text === undefined && (await state('dm-1')) === 'approved' && (await count()) === '1 von 25 entschieden', last());
    await act('dm-1', 'approve');
    check('a second tap takes it back', last().answer === null && (await state('dm-1')) === '' && await p.isDisabled(send));
    await act('dm-1', 'approve');
    await act('join-3', 'option-B');
    check('a choice', last().answer.decision === 'chosen' && last().answer.option === 'B' && (await state('join-3')) === 'chosen');
    await act('dm-4', 'drop');
    check('dropped', last().answer.decision === 'dropped' && (await state('dm-4')) === 'dropped');

    // change a wording
    await act('c-2', 'edit');
    const field = `${it('c-2')} textarea`;
    await p.fill(field, 'Willkommen!\nSchön, dass du da bist.');
    await shot('2-aendern');
    await p.click(send);
    await h.wait(200);
    check('an open change holds up sending', sends().length === 0 && asked.length === 0 && (await p.textContent('#toast')).includes('Vorgang 2'));
    await h.push({ type: 'todo_answers', id: 'todo-r', machine: 'desk', answers: [{ id: 'dm-1', decision: 'approved' }, { id: 'join-3', decision: 'chosen', option: 'B' }, { id: 'dm-4', decision: 'dropped' }] });
    await h.wait(100);
    check('a confirmation meanwhile keeps what is typed', (await p.inputValue(field)) === 'Willkommen!\nSchön, dass du da bist.');
    await act('c-2', 'take-over');
    check('taken over: released with the whole new text', last().answer.decision === 'changed' && last().answer.text === 'Willkommen!\nSchön, dass du da bist.' && (await p.textContent(`${it('c-2')} .todo-item-text`)) === 'Willkommen!\nSchön, dass du da bist.');
    await act('c-2', 'approve');
    check('taken back, the changed text stays on screen', last().answer === null && (await state('c-2')) === '' && (await p.textContent(`${it('c-2')} .todo-item-text`)).includes('Schön'));
    await act('c-2', 'approve');
    check('released again: the text on screen, not the original', last().answer.decision === 'changed' && last().answer.text.includes('Schön'), last());
    await shot('3-entschieden');
    await p.click(`${it('c-2')} .todo-item-changed .link`);
    check('back to the original: undecided', last().answer === null && (await p.textContent(`${it('c-2')} .todo-item-text`)) === items[1].text && (await state('c-2')) === '');
    await act('c-2', 'edit');
    await p.fill(field, 'Hallo und willkommen!');
    await act('c-2', 'take-over');

    // a decision lost with its connection: the new one brings a list without it, so it goes again, once
    const before = decisions().length;
    const known = [{ id: 'dm-1', decision: 'approved' }, { id: 'join-3', decision: 'chosen', option: 'B' }, { id: 'dm-4', decision: 'dropped' }];
    await h.push({ type: 'todos', machine: 'desk', list: [card(known)] });
    await h.wait(100);
    check('the same connection: nothing is sent twice', decisions().length === before && (await count()) === '4 von 25 entschieden');
    await p.evaluate(() => connect());
    await h.wait(400);
    await h.push({ type: 'todos', machine: 'desk', list: [card(known)] });
    await h.push({ type: 'todos', machine: 'desk', list: [card(known)] });
    await h.wait(200);
    check('a new connection: the lost decision goes again, once', decisions().length === before + 1 && last().item === 'c-2' && last().answer.text === 'Hallo und willkommen!' && (await state('c-2')) === 'changed', decisions().slice(before));

    // leave and come back: the decisions are the machine's
    await h.push({ type: 'todos', machine: 'desk', list: [card([{ id: 'dm-1', decision: 'approved' }, { id: 'c-2', decision: 'changed', text: 'Hallo und willkommen!' }, { id: 'join-3', decision: 'chosen', option: 'B' }, { id: 'dm-4', decision: 'dropped' }])] });
    await p.click('.todo-items .board-detail-close');
    await h.wait(100);
    check('back closes the page', !(await p.$('.dialog.todo-items')));
    await p.click('.pane:not([hidden]) .event .handover-link');
    check('opened again: decided as before', (await count()) === '4 von 25 entschieden' && (await p.textContent(`${it('c-2')} .todo-item-text`)) === 'Hallo und willkommen!');

    // send
    yes = false;
    await p.click(send);
    await h.wait(200);
    check('undecided ones are named first; "no" sends nothing', asked.length === 1 && asked[0].includes('21 Vorgänge') && sends().length === 0, asked);
    yes = true;
    await p.fill('.todo-items-note', 'Rest morgen');
    await p.click(send);
    await h.wait(200);
    const f = sends()[0];
    check('sent: exactly the decisions shown, with the note', f && f.state === 'done' && f.answer === 'Rest morgen' && JSON.stringify(f.items.map((x) => [x.id, x.decision, x.option || x.text || ''])) === JSON.stringify([['dm-1', 'approved', ''], ['c-2', 'changed', 'Hallo und willkommen!'], ['join-3', 'chosen', 'B'], ['dm-4', 'dropped', '']]), f);
    check('the page stays until the machine confirms, without a second tap', !!(await p.$('.dialog.todo-items')) && await p.isDisabled(send));
    await h.push({ type: 'todos', machine: 'desk', list: [] });
    await h.wait(100);
    check('confirmed: the page closes and says so', !(await p.$('.dialog.todo-items')) && (await p.textContent('#toast')).includes('beim Bot'));
    await p.click('.pane:not([hidden]) .event .handover-link');
    await h.wait(100);
    check('an answered card does not open again', !(await p.$('.dialog.todo-items')) && (await p.textContent('#toast')).includes('nicht mehr offen'));

    // the bot takes items back or replaces the card while it is on screen
    const on = (id) => p.$$eval('.todo-items .todo-item', (l) => l.map((x) => x.dataset.item)).then((l) => l.includes(id));
    await h.push({ type: 'todos', machine: 'desk', list: [card([{ id: 'dm-1', decision: 'approved' }])] });
    await p.click('.pane:not([hidden]) .event .handover-link');
    await act('dm-4', 'edit');
    await p.fill(`${it('dm-4')} textarea`, 'Übermorgen');
    await act('x-5', 'edit');
    await p.fill(`${it('x-5')} textarea`, 'Halb getippt');
    const less = items.filter((x) => x.id !== 'c-2' && x.id !== 'dm-4');
    await h.push({ type: 'todos', machine: 'desk', list: [{ ...card([{ id: 'dm-1', decision: 'approved' }]), items: less, itemCount: 23 }] });
    await h.wait(100);
    check('taken back: gone from the page, the others keep number, decision and what is typed', !(await on('c-2')) && !(await on('dm-4')) && (await count()) === '1 von 23 entschieden' && (await p.textContent(`${it('join-3')} .todo-item-num`)) === '3' && (await p.inputValue(`${it('x-5')} textarea`)) === 'Halb getippt');
    const newer = [items[0], { ...items[1], text: 'Neuer Wortlaut' }, less[3], less[2]].map((x, i) => ({ ...x, n: i + 1 }));
    await act('x-6', 'approve');
    const sentBefore = decisions().length;
    await h.push({ type: 'todo_gone', machine: 'desk', id: 'todo-r' });
    await h.push({ type: 'todos', machine: 'desk', list: [{ ...card([{ id: 'dm-1', decision: 'approved' }]), id: 'todo-s', items: newer, itemCount: 4, replaced: ['todo-r'] }] });
    await h.wait(200);
    check('replaced: the page goes on with the new card and says so', (await p.$$('.todo-items .todo-item')).length === 4 && (await p.textContent('#toast')).includes('ersetzt') && (await p.textContent(`${it('c-2')} .todo-item-text`)) === 'Neuer Wortlaut' && (await state('c-2')) === '');
    check('what was typed and decided here goes along, to the new card', (await p.inputValue(`${it('x-5')} textarea`)) === 'Halb getippt' && (await state('x-6')) === 'approved' && decisions().length === sentBefore + 1 && last().id === 'todo-s' && last().item === 'x-6', decisions().slice(sentBefore));
    await p.click(`${it('x-5')} .btn`);
    await p.click(send);
    await h.push({ type: 'todo_gone', machine: 'desk', id: 'todo-s' });
    await h.push({ type: 'todos', machine: 'desk', list: [] });
    await h.wait(200);
    check('withdrawn while it was being sent: not called sent', !(await p.$('.dialog.todo-items')) && (await p.textContent('#toast')).includes('nicht mehr offen'));
    await h.push({ type: 'todos', machine: 'desk', list: [{ ...card(), id: 'todo-u', replaced: ['todo-r', 'todo-t'] }] });
    await p.click('.pane:not([hidden]) .event .handover-link');
    await h.wait(100);
    check('the old card\'s line in the chat opens the one in its place', (await p.$$('.todo-items .todo-item')).length === 25);
    await p.click('.todo-items .board-detail-close');

    // the panel: ticking opens the card, dropping asks
    const row = '#todo-list .task-item[data-todo="todo-r"]';
    await h.push({ type: 'todos', machine: 'desk', list: [card([{ id: 'dm-1', decision: 'approved' }])] });
    await p.$eval('.pane:not([hidden]) [data-el="chat-todos"]', (b) => b.click());
    await h.wait(300);
    await p.click(`${row} .task-check`);
    await h.wait(100);
    check('the checkbox in the panel opens the card instead of ticking it off', !!(await p.$('.dialog.todo-items')) && sends().length === 2 && !h.sent.some((x) => x.type === 'task_tick'));
    await p.click('.todo-items .board-detail-close');
    await p.click(`${row} .task-row`);
    await h.wait(100);
    check('unfolded: how many are decided, no short answer', (await p.textContent(`${row} .todo-items-count`)) === '1 von 25 entschieden' && !(await p.$(`${row} textarea`)));
    await p.click(`${row} .todo-actions .btn`);
    await h.wait(200);
    check('dropping the whole card asks and carries no decision', asked.at(-1).includes('auch die schon entschiedenen nicht') && sends().at(-1).state === 'dropped' && sends().at(-1).items === undefined, sends().at(-1));
    await h.push({ type: 'todos', machine: 'desk', list: [{ ...card(), id: 'todo-l', items: undefined }] });
    await h.wait(100);
    await p.click('#todo-list .task-item[data-todo="todo-l"] .task-row');
    check('items not on the machine: said so', (await p.textContent('#todo-list .task-item[data-todo="todo-l"]')).includes('gibt keinen davon frei'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
