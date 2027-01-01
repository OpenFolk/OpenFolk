/* OpenFolk web app: the page of a card with items (ask_user, local/src/todo-items.ts): things to decide one by one, a
   wording to release, change or drop, or a choice between options. A few of them stand on the card itself (ask-card.js,
   in the chat, on "Tasks" and on the board), many on a page of their own: a page on the phone, a window elsewhere. The
   same card can be on screen more than once, so every list and foot of it is found by the card's id and drawn.
   Every decision goes to the bot's machine at once and is kept there, so half a card can wait and be finished on another
   device; the bot hears of it only with "Send". That frame carries the decisions exactly as this page shows them: a
   decision lost on a dead connection must not leave an older one standing, for texts go out in the user's name.
   What is released is always the wording on screen. An open change that was not taken over holds up sending. */
import { el, md, node, state, toast } from './core.js';
import { t, tn } from './i18n.js';
import { bot, machineOfChat, responsibleMachine, send, senderName } from './e2e.js';
import { confirmDialog } from './dialogs.js';
import { swipeBack } from './chat.js';
import { checkConnection } from './connection.js';
import { optionButton } from './ask-card.js';
import { adviceBlocks, infoBlock } from './ask-tools.js';

/** @typedef {import('../../shared/protocol.ts').TodoItem} Item */
/** @typedef {import('../../shared/protocol.ts').TodoItemAnswer} Answer */
/** @typedef {import('./todos.js').Todo} Todo */

/** TODO_ITEM_LIMITS in shared/protocol.ts. */
const TEXT_MAX = 5000;
const NOTE_MAX = 2000;
/** No confirmation this long after "Send": the connection is checked and the button offers it again. */
const SENT_MS = 8_000;

/** Decisions made here that the machine has not confirmed, by card and item; null: taken back; with the connection it went out on. @type {Map<string, Map<string, { a: Answer | null, ws: WebSocket | null }>>} */
const unsent = new Map();
/** Wordings changed here, by card|item: what the item shows, also while it is undecided. @type {Map<string, string>} */
const edits = new Map();
/** Open change fields with what is typed in them, by card|item. @type {Map<string, string>} */
const typing = new Map();
/** Notes typed and not sent, by card. @type {Map<string, string>} */
const notes = new Map();

/** Cards the machine says are closed without what was sent from here. @type {Set<string>} */
const gone = new Set();

/** `items`: as the page shows them, to go on with on the card that takes its place. @type {{ id: string, items: Item[], overlay: HTMLElement, before: Element | null, answered?: () => void } | null} */
let page = null;

/** Cards on their way to the machine, with the timer that offers "Send" again and where their answer leads (ask-card.js). @type {Map<string, { timer: any, answered?: () => void }>} */
const sending = new Map();

/** @param {string} id */
function stopSending(id) {
    clearTimeout(sending.get(id)?.timer);
    return sending.delete(id);
}

/** Every list of this card's items on screen. @param {string} id */
const hosts = (id) => /** @type {HTMLElement[]} */ ([...document.querySelectorAll(`.todo-item-list[data-card="${CSS.escape(id)}"]`)]);

/** @param {string} id @returns {Todo | undefined} */
const cardOf = (id) => (state.todos || []).find((x) => x.id === id && x.state === 'open' && x.items?.length);

/** The open card that took the place of this one. @param {string} id @returns {Todo | undefined} */
const nextOf = (id) => (state.todos || []).find((x) => x.state === 'open' && x.items?.length && x.replaced?.includes(id));

/** The decisions as shown: the machine's, with the ones made here on top. @param {Todo} x @returns {Map<string, Answer>} */
function answersOf(x) {
    const out = new Map((x.answers || []).map((a) => [a.id, a]));
    for (const [id, { a }] of unsent.get(x.id) || []) {
        if (a) out.set(id, a);
        else out.delete(id);
    }
    return out;
}

/** "3 of 12 decided". @param {Todo} x */
export const decidedText = (x) => t('todoItems.decided', { n: answersOf(x).size, all: x.items?.length || 0 });

/** @param {string} label @param {string} cls @param {() => void} run */
function button(label, cls, run) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls, label));
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
}

const same = (/** @type {Answer | null | undefined} */ a, /** @type {Answer | null | undefined} */ b) =>
    a?.decision === b?.decision && (a?.text || '') === (b?.text || '') && (a?.option || '') === (b?.option || '');

const machineOf = (/** @type {Todo} */ x) => { const b = bot(x.botId); return machineOfChat(x.chatId) || (b && responsibleMachine(b)) || undefined; };

/** The choices with a recommendation and no decision yet; a wording is never among them. @param {Todo} x */
export function takeable(x) {
    const had = answersOf(x);
    return (x.items || []).filter((i) => i.options && i.recommended && !had.has(i.id));
}

/** Takes every recommendation still open; a wording to release never is one. @param {Todo} x */
export const takeAll = (x) => { for (const i of takeable(x)) decide(x, i, { id: i.id, decision: 'chosen', option: i.recommended }); };

/** One decision, or with null none any more: shown at once, sent to the machine. @param {Todo} x @param {Item} item @param {Answer | null} a */
function decide(x, item, a) {
    const mine = unsent.get(x.id) || new Map();
    unsent.set(x.id, mine);
    sendDecision(x, item.id, a);
    drawItem(x, item);
    drawFoot(x);
}

/** @param {Todo} x @param {string} item @param {Answer | null} a */
function sendDecision(x, item, a) {
    unsent.get(x.id)?.set(item, { a, ws: state.ws });
    const { id: _id, ...rest } = a || { id: '' };
    send({ type: 'todo_item', id: x.id, item, answer: a ? rest : null }, machineOf(x));
}

/** The machine confirmed a decision (of this device or another). @param {{ id: string, answers: Answer[] }} f */
export function receiveTodoAnswers(f) {
    if (!f || typeof f.id !== 'string' || !Array.isArray(f.answers)) return;
    // the united list has a copy of its own of a point with notes on it (todos.js unite)
    for (const list of [...Object.values(state.todosBy), state.todos || []]) for (const x of list) if (x.id === f.id) x.answers = f.answers;
    const x = cardOf(f.id);
    if (!x) return;
    const mine = unsent.get(f.id);
    for (const [id, { a }] of mine || []) if (same(a, f.answers.find((y) => y.id === id))) mine?.delete(id);
    drawAll(x);
}

/** A card is closed and nothing sent from here counted; the list that follows closes its page. @param {{ id: string }} f */
export function receiveTodoGone(f) {
    if (f && typeof f.id === 'string') gone.add(f.id);
}

/**
 * The bot replaced the card on screen: what was typed, changed or decided here and is not on the machine yet goes along,
 * for items that are exactly the same. @param {string} from @param {Item[]} items @param {Todo} to
 */
function takeAlong(from, items, to) {
    const plain = (/** @type {Item} */ i) => JSON.stringify({ ...i, n: 0 });
    for (const item of to.items || []) {
        const old = items.find((i) => i.id === item.id);
        if (!old || plain(old) !== plain(item)) continue;
        for (const m of [edits, typing]) {
            const text = m.get(`${from}|${item.id}`);
            if (text !== undefined) m.set(`${to.id}|${item.id}`, text);
        }
        const mine = unsent.get(from)?.get(item.id);
        if (!mine) continue;
        if (!unsent.has(to.id)) unsent.set(to.id, new Map());
        sendDecision(to, item.id, mine.a);
    }
    const note = notes.get(from);
    if (note) notes.set(to.id, note);
}

/** Whether the tab "Tasks" or the panel is still on screen: an answer confirmed after the user went elsewhere leads nowhere. */
const onTasks = () => !el.todos.hidden || (!el.gitPage.hidden && el.gitPage.dataset.page === 'tasks');

/** The lists of points changed (todos.js): a card answered elsewhere closes, decisions lost with their connection go again. */
export function itemsChanged() {
    const next = page && !cardOf(page.id) ? nextOf(page.id) : undefined;
    if (page && next) takeAlong(page.id, page.items, next);
    for (const [id, mine] of unsent) {
        const x = cardOf(id);
        if (!x) unsent.delete(id);
        else for (const [item, { a, ws }] of mine) {
            if (same(a, x.answers?.find((y) => y.id === item))) mine.delete(item);
            else if (ws !== state.ws) sendDecision(x, item, a);
        }
    }
    for (const id of new Set([...document.querySelectorAll('.todo-item-list[data-card]')].map((l) => /** @type {HTMLElement} */ (l).dataset.card || ''))) {
        const x = cardOf(id);
        if (!x) continue;
        // items withdrawn meanwhile leave the page
        for (const list of hosts(id)) for (const li of /** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll('.todo-item'))) {
            if (x.items?.some((i) => i.id === li.dataset.item)) continue;
            typing.delete(`${id}|${li.dataset.item}`);
            li.remove();
        }
        drawAll(x);
    }
    // a card sent from here and closed by the machine says so, wherever it was sent from
    /** @type {(() => void) | undefined} */
    let lead;
    for (const [id, { answered }] of sending) {
        if (cardOf(id)) continue;
        stopSending(id);
        if (!gone.has(id) && !nextOf(id) && onTasks()) lead = answered;
        if (page?.id !== id) toast(t(gone.has(id) ? 'todoItems.gone' : 'todoItems.sent'));
        else if (!gone.has(id) && !next) toast(t('todoItems.sent'));
    }
    const x = page && cardOf(page.id);
    if (!page || x) {
        if (page && x) page.items = x.items || [];
        lead?.();
        return;
    }
    if (next) toast(t('todoItems.replaced'), 5000);
    else if (gone.has(page.id)) toast(t('todoItems.gone'), 5000);
    for (const m of [edits, typing]) for (const k of m.keys()) if (k.startsWith(`${page.id}|`)) m.delete(k);
    notes.delete(page.id);
    const { answered } = page;
    closeItems();
    if (next) openItems(next.id, answered);
    else lead?.();
}

export function closeItems() {
    if (!page) return;
    document.removeEventListener('keydown', onKey, true);
    page.overlay.remove();
    const before = page.before;
    page = null;
    if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
}

/** @param {KeyboardEvent} ev */
function onKey(ev) {
    if (ev.key !== 'Escape' || document.querySelector('.overlay.ask')) return;
    ev.preventDefault();
    ev.stopPropagation();
    closeItems();
}

/** Opens the page of a card; one answered already only says so. @param {string} id @param {() => void} [answered] where its answer leads */
export function openItems(id, answered) {
    const x = cardOf(id) || nextOf(id);
    if (!x) {
        toast(t(state.online.length ? 'todoItems.gone' : 'todo.asleep'));
        return;
    }
    closeItems();
    const overlay = node('div', 'overlay page todo-items-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', x.title);
    let pressed = false;
    overlay.addEventListener('pointerdown', (ev) => { pressed = ev.target === overlay; });
    overlay.addEventListener('click', (ev) => { if (ev.target === overlay && pressed) closeItems(); pressed = false; });
    const box = node('div', 'dialog todo-items');
    swipeBack(overlay, { allowed: (ev) => !(ev.target instanceof Element && ev.target.closest('textarea')), moved: () => box, close: closeItems });

    const head = node('div', 'board-detail-head');
    const close = button('', 'icon-btn board-detail-close', closeItems);
    close.setAttribute('aria-label', t('common.close'));
    close.title = t('common.close');
    close.innerHTML = '<svg class="x" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg><svg class="back" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
    const names = node('div', 'todo-items-names');
    names.append(node('h2', 'board-detail-title', x.title), node('p', 'todo-items-from', senderName(x.botId)));
    head.append(names, close);
    box.appendChild(head);
    if (x.steps) {
        const steps = node('div', 'todo-steps content');
        steps.innerHTML = md(x.steps);
        box.appendChild(steps);
    }
    // the bar sticks to the bottom of the page only as its direct child
    const foot = itemsFoot(x, answered);
    // here as a link; a card has it behind "More"
    if (takeable(x).length > 1) {
        const take = button(t('question.take'), 'ask-tool question-take', () => takeAll(x));
        take.dataset.take = x.id;
        foot.prepend(take);
    }
    box.append(itemList(x), ...foot.childNodes);
    overlay.appendChild(box);
    page = { id: x.id, items: x.items || [], overlay, before: document.activeElement, answered };
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKey, true);
    drawAll(x);
    close.focus({ preventScroll: true });
}

/** The items of a card to decide one by one. @param {Todo} x */
export function itemList(x) {
    const list = node('ol', 'todo-item-list');
    list.dataset.card = x.id;
    for (const item of x.items || []) {
        const li = node('li', 'todo-item');
        li.dataset.item = item.id;
        list.appendChild(li);
        fillItem(li, x, item);
    }
    return list;
}

/** The note and the bar with "Answer". @param {Todo} x @param {(() => void) | undefined} answered */
export function itemsFoot(x, answered) {
    const box = node('div', 'todo-items-end');
    const note = /** @type {HTMLTextAreaElement} */ (document.createElement('textarea'));
    note.className = 'todo-answer todo-items-note';
    note.rows = 2;
    note.maxLength = NOTE_MAX;
    note.value = notes.get(x.id) || '';
    note.placeholder = t('todoItems.note', { bot: senderName(x.botId) });
    note.setAttribute('aria-label', note.placeholder);
    note.addEventListener('input', () => notes.set(x.id, note.value));
    const foot = node('div', 'actions todo-items-foot');
    foot.dataset.card = x.id;
    foot.append(node('span', 'todo-items-count'), button(t('approval.answer'), 'primary', () => void submit(x.id, foot, answered)));
    box.append(note, foot);
    fillFoot(foot, x);
    return box;
}

/** Every item that shows something else than now, and the foot; the list itself stays, so nothing jumps. @param {Todo} x */
function drawAll(x) {
    for (const item of x.items || []) drawItem(x, item);
    drawFoot(x);
}

/** @param {Todo} x */
function drawFoot(x) {
    for (const foot of document.querySelectorAll(`.todo-items-foot[data-card="${CSS.escape(x.id)}"]`)) fillFoot(/** @type {HTMLElement} */ (foot), x);
    for (const take of document.querySelectorAll(`[data-take="${CSS.escape(x.id)}"]`)) /** @type {HTMLElement} */ (take).hidden = !takeable(x).length;
    for (const count of document.querySelectorAll(`.todo-items-count[data-count="${CSS.escape(x.id)}"]`)) count.textContent = decidedText(x);
}

/** @param {HTMLElement} foot @param {Todo} x */
function fillFoot(foot, x) {
    /** @type {HTMLElement} */ (foot.querySelector('.todo-items-count')).textContent = sending.has(x.id) ? t('outbox.sending') : decidedText(x);
    /** @type {HTMLButtonElement} */ (foot.querySelector('.primary')).disabled = sending.has(x.id) || answersOf(x).size === 0;
}

/** @param {Todo} x @param {Item} item */
function drawItem(x, item) {
    for (const list of hosts(x.id)) {
        const li = /** @type {HTMLElement | null} */ (list.querySelector(`.todo-item[data-item="${CSS.escape(item.id)}"]`));
        if (li) fillItem(li, x, item);
    }
}

/** @param {HTMLElement} li @param {Todo} x @param {Item} item */
function fillItem(li, x, item) {
    const key = `${x.id}|${item.id}`;
    const a = answersOf(x).get(item.id);
    if (a?.decision === 'changed' && a.text) edits.set(key, a.text);
    // another device released the bot's own wording: that is what this page shows then
    else if (a?.decision === 'approved') edits.delete(key);
    const text = edits.get(key) ?? item.text ?? '';
    const editing = typing.has(key);
    const advice = (x.advice || []).filter((y) => y.question === item.id);
    const shown = JSON.stringify([a || null, text, editing, advice]);
    if (li.dataset.shown === shown) return;
    const focused = li.contains(document.activeElement) ? /** @type {HTMLElement} */ (document.activeElement).dataset.act : undefined;
    li.dataset.shown = shown;
    li.dataset.state = a?.decision || '';
    li.replaceChildren();

    const head = node('div', 'todo-item-head');
    head.append(node('span', 'todo-item-num', String(item.n)), node('span', 'todo-item-title', item.title));
    if (a) head.appendChild(node('span', 'todo-item-state', a.decision === 'chosen' ? a.option || '' : t(`todoItems.state.${a.decision}`)));
    li.appendChild(head);
    if (item.context) {
        const context = node('div', 'todo-item-context content');
        context.innerHTML = md(item.context);
        li.appendChild(context);
    }
    const info = infoBlock(`${x.id}|${item.id}`, item.info);
    if (info) li.appendChild(info);
    // a person asked about a wording says yes (A) or no (B)
    li.append(...adviceBlocks(advice, item.id, item.options || [{ id: 'A', label: t('question.wordingYes') }, { id: 'B', label: t('question.wordingNo') }]));
    if (item.options) li.appendChild(optionsOf(x, item, a));
    else if (editing) li.appendChild(editorOf(x, item, key, text));
    else {
        // the wording exactly as it goes out, no Markdown
        li.appendChild(node('div', 'todo-item-text', text));
        if (text !== item.text) {
            const line = node('div', 'todo-item-changed');
            line.append(node('span', '', t('todoItems.changedHere')), button(t('todoItems.original'), 'link', () => { edits.delete(key); decide(x, item, null); }));
            li.appendChild(line);
        }
        const released = a?.decision === 'approved' || a?.decision === 'changed';
        const row = node('div', 'todo-item-actions');
        const act = (/** @type {string} */ name, /** @type {string} */ label, /** @type {boolean | null} */ on, /** @type {() => void} */ run) => {
            const b = button(label, 'btn small', run);
            b.dataset.act = name;
            if (on !== null) b.setAttribute('aria-pressed', String(on));
            row.appendChild(b);
        };
        // a second tap takes the decision back
        act('approve', t(text === item.text ? 'todoItems.approve' : 'todoItems.approveChanged'), released,
            () => decide(x, item, released ? null : text === item.text ? { id: item.id, decision: 'approved' } : { id: item.id, decision: 'changed', text }));
        act('edit', t('todoItems.edit'), null, () => { typing.set(key, text); drawItem(x, item); /** @type {HTMLElement | null} */ (li.querySelector('textarea'))?.focus(); });
        act('drop', t('todo.drop'), a?.decision === 'dropped', () => decide(x, item, a?.decision === 'dropped' ? null : { id: item.id, decision: 'dropped' }));
        li.appendChild(row);
    }
    if (focused) /** @type {HTMLElement | null} */ (li.querySelector(`[data-act="${focused}"]`))?.focus({ preventScroll: true });
}

/** The choices below each other, the recommended one marked but never chosen by itself. @param {Todo} x @param {Item} item @param {Answer | undefined} a */
function optionsOf(x, item, a) {
    const box = node('div', 'todo-item-options');
    for (const o of item.options || []) {
        const on = a?.option === o.id;
        const b = optionButton({ ...o, recommended: item.recommended === o.id }, 'todo-item-option', () => decide(x, item, on ? null : { id: item.id, decision: 'chosen', option: o.id }));
        b.classList.toggle('selected', on);
        b.dataset.act = `option-${o.id}`;
        b.setAttribute('aria-pressed', String(on));
        box.appendChild(b);
    }
    return box;
}

/** The field to change a wording; taking it over releases it. @param {Todo} x @param {Item} item @param {string} key @param {string} text */
function editorOf(x, item, key, text) {
    const box = node('div', 'todo-item-editor');
    const field = /** @type {HTMLTextAreaElement} */ (document.createElement('textarea'));
    field.maxLength = TEXT_MAX;
    field.value = typing.get(key) ?? text;
    field.setAttribute('aria-label', t('todoItems.editLabel', { title: item.title }));
    const fit = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight + 2}px`; };
    const over = button(t('todoItems.takeOver'), 'primary small', () => {
        const now = field.value.trim();
        typing.delete(key);
        edits.delete(key);
        if (now !== item.text) edits.set(key, now);
        decide(x, item, now === item.text ? { id: item.id, decision: 'approved' } : { id: item.id, decision: 'changed', text: now });
    });
    over.dataset.act = 'take-over';
    field.addEventListener('input', () => { typing.set(key, field.value); over.disabled = !field.value.trim(); fit(); });
    over.disabled = !field.value.trim();
    const row = node('div', 'todo-item-actions');
    row.append(over, button(t('common.cancel'), 'btn small', () => { typing.delete(key); drawItem(x, item); }));
    box.append(field, row);
    // its height is known once it is on the page
    queueMicrotask(fit);
    return box;
}

/** "Send": the decisions as shown, after a question when some are open. @param {string} id @param {HTMLElement} foot the one it was sent from @param {() => void} [answered] */
async function submit(id, foot, answered) {
    const x = cardOf(id);
    if (!x || sending.has(id)) return;
    const open = (x.items || []).find((i) => typing.has(`${x.id}|${i.id}`));
    if (open) {
        const li = foot.closest('.approval, .dialog')?.querySelector(`.todo-item[data-item="${CSS.escape(open.id)}"]`);
        li?.scrollIntoView({ block: 'center' });
        /** @type {HTMLElement | null | undefined} */ (li?.querySelector('textarea'))?.focus({ preventScroll: true });
        toast(t('todoItems.stillEditing', { n: open.n }), 4000);
        return;
    }
    if (!state.online.length) {
        toast(t('todo.asleep'), 4000);
        return;
    }
    const left = (x.items?.length || 0) - answersOf(x).size;
    if (left && !(await confirmDialog(tn('todoItems.confirm', left, { bot: senderName(x.botId) }), { ok: t('approval.answer') }))) return;
    // the question took a while: the page may show another card or other decisions by now
    const now = cardOf(id);
    if (!now || !foot.isConnected || sending.has(id)) return;
    const note = (notes.get(id) || '').trim();
    // the card goes when the machine's list no longer has it (itemsChanged)
    sending.set(id, { answered, timer: setTimeout(() => {
        if (!stopSending(id)) return;
        checkConnection();
        toast(t('todoItems.notConfirmed'), 5000);
        const still = cardOf(id);
        if (still) drawFoot(still);
    }, SENT_MS) });
    drawFoot(now);
    send({ type: 'todo_resolve', id, state: 'done', ...(note ? { answer: note } : {}), items: [...answersOf(now).values()] }, machineOf(now));
}
