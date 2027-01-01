/* OpenFolk web app: the question card, one for everything a bot wants from the user (wish of the user, 2026-12-30): its
   questions with options (Approval, kind 'question') and its points of ask_user (Todo), the same in the chat, on the tab
   "Tasks" and on the board. A card can be on screen more than once, so what is picked and typed belongs to the question,
   not to the element: every copy is painted from it. On a phone a card with several questions shows one at a time.
   The items of a point (a wording to release, a choice) are todo-items.js's; approvals of commands are
   approval-card.js's, built from the same parts. */
import { md, node, state } from './core.js';
import { t } from './i18n.js';
import { askedAt, bot, fillAvatar, isPerson, person, senderName } from './e2e.js';
import { answerApproval, isAnswering, showAnswer } from './answers.js';
import { panes } from './panes.js';
import { canRecord, finishDictation, rec, startRecording } from './voice.js';
import { markAccent } from './bot-accent.js';
import { confirmDialog } from './dialogs.js';
import { decidedText, itemList, itemsFoot, openItems, takeAll, takeable as takeableItems } from './todo-items.js';
import { resolve } from './todos.js';
import { ADVICE, adviceBlocks, beside, canMove, cardTools, dropTools, hasAskTools, infoBlock, offLine, targetOfPoint, targetOfQuestion } from './ask-tools.js';

/** @typedef {import('./todos.js').Todo} Todo */
/** @typedef {{ picks: Map<string, Set<string>>, free: Map<string, string>, keep: Set<string>, keeping: boolean, step: number }} Draft */

/** More items than this are decided on their own page, not on the card. */
export const INLINE_ITEMS = 3;

/** What is picked and typed on the questions not answered yet, by approval. @type {Map<string, Draft>} */
const drafts = new Map();

/** @param {any} a @returns {Draft} */
function draftOf(a) {
    let d = drafts.get(a.id);
    if (!d) drafts.set(a.id, d = { picks: new Map(), free: new Map(), keep: new Set(), keeping: false, step: 0 });
    for (const q of a.questions || []) if (!d.picks.has(q.question)) d.picks.set(q.question, new Set());
    return d;
}

/** The question is answered or gone. @param {string} id */
export const dropDraft = (id) => { drafts.delete(id); dropTools(id); };

/** @param {string} label @param {string} cls @param {() => void} run */
export function button(label, cls, run) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls, label));
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
}

/** Markdown of a bot. @param {string} cls @param {string} text */
function prose(cls, text) {
    const d = node('div', `${cls} content`);
    d.innerHTML = md(text);
    return d;
}

/** One choice: letter, words, badge; the same on every card. @param {{ id: string, label: string, hint?: string, recommended?: boolean }} o @param {string} cls @param {() => void} run */
export function optionButton(o, cls, run) {
    const b = button('', `option ${cls}`.trim(), run);
    const words = node('span', 'option-words');
    words.appendChild(node('strong', '', o.label.replace(ADVICE, '')));
    if (o.hint) words.appendChild(node('span', 'option-hint', o.hint));
    b.append(node('span', 'option-letter', o.id), words);
    if (o.recommended || ADVICE.test(o.label)) b.appendChild(node('span', 'option-recommended', t('todoItems.recommended')));
    return b;
}

/** The picture of a bot or a person as the way to them. @param {string} id @param {() => void} run */
export function avatarButton(id, run) {
    const b = button('', 'avatar-link', run);
    const av = node('span', 'avatar mini');
    fillAvatar(av, isPerson(id) ? person(id) : bot(id), id);
    b.appendChild(av);
    b.title = b.ariaLabel = t('todo.openBot', { name: isPerson(id) ? person(id).name : senderName(id) });
    return b;
}

/**
 * Who asks, a bot or a person, and in the lists the way to the chat. `toBot` (on "Tasks"): the picture leads to who asks;
 * in a chat it does not, there only the button leads to another chat (wish of the user, 2026-12-27).
 * `ts` (in the lists): when it was asked; a chat shows its times itself.
 * @param {string} id @param {() => void} [toChat] @param {{ asks?: string, label?: string, toBot?: (id: string) => void, ts?: string }} [how]
 */
export function headOf(id, toChat, { asks = 'approval.asks', label = t('todo.openChat'), toBot, ts } = {}) {
    const head = node('div', 'approval-head');
    /** @type {HTMLElement} */
    let av;
    if (toBot && (isPerson(id) || bot(id))) av = avatarButton(id, () => toBot(id));
    else fillAvatar(av = node('div', 'avatar mini'), isPerson(id) ? person(id) : bot(id), id);
    head.append(av, node('strong', '', t(asks, { name: isPerson(id) ? person(id).name : senderName(id) })));
    if (ts) head.appendChild(askedAt(ts));
    if (toChat) {
        const go = button('', 'task-work', toChat);
        go.title = go.ariaLabel = label;
        go.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
        head.appendChild(go);
    }
    return head;
}

/**
 * The own answer to a question can be spoken (wish of the user, 2026-11-30): the microphone next to the field records
 * like the composer's and the machine's transcript goes into the field; a second tap ends the recording.
 * @param {HTMLInputElement} field
 */
export function speakable(field) {
    const row = node('div', 'free-row');
    const mic = node('button', 'round free-mic');
    mic.type = 'button';
    mic.title = mic.ariaLabel = t('approval.speakAnswer');
    mic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
    mic.addEventListener('click', async () => {
        if (rec.recorder) {
            if (rec.target === field) await finishDictation();
            return;
        }
        const p = panes.find((x) => x.el.messages.contains(field));
        if (!p) return;
        await startRecording(p, false, field);
        mic.classList.toggle('on', rec.target === field);
    });
    row.append(field, mic);
    return row;
}

// ---------------------------------------------------------------- Questions

/** Every copy of a question on screen, also one just built. @param {string} id */
const copies = (id) => /** @type {HTMLElement[]} */ ([...document.querySelectorAll(`.approval.question-card[data-approval="${CSS.escape(id)}"]`)]);

/** A copy as the draft has it; a field being typed into keeps its text. @param {HTMLElement} k @param {any} a */
function paint(k, a) {
    const d = draftOf(a);
    const n = (a.questions || []).length;
    d.step = Math.min(d.step, Math.max(0, n - 1));
    k.querySelectorAll('.question').forEach((block, i) => {
        const q = a.questions[i];
        block.classList.toggle('step-off', i !== d.step);
        block.querySelectorAll('.option').forEach((b, j) => {
            const on = !!d.picks.get(q.question)?.has(q.options[j].label);
            b.classList.toggle('selected', on);
            b.setAttribute('aria-pressed', String(on));
        });
        const keep = /** @type {HTMLInputElement | null} */ (block.querySelector('.ask-keep input'));
        if (keep) {
            keep.checked = d.keep.has(q.question);
            /** @type {HTMLElement} */ (keep.closest('.ask-keep')).hidden = !d.keeping;
        }
        const field = /** @type {HTMLInputElement | null} */ (block.querySelector('input.free'));
        if (field && field !== document.activeElement) field.value = d.free.get(q.question) || '';
    });
    // where a tap on a choice answers, "Answer" comes with an own answer only
    const main = /** @type {HTMLElement | null} */ (k.querySelector(':scope > .actions > .primary'));
    if (main) main.hidden = tapAnswers(a) && !d.free.get(a.questions[0].question)?.trim();
    if (n < 2) return;
    k.classList.toggle('last-step', d.step === n - 1);
    k.classList.toggle('first-step', d.step === 0);
    const at = k.querySelector('.question-step');
    if (at) at.textContent = t('question.step', { n: d.step + 1, all: n });
}

/** @param {any} a */
const paintAll = (a) => copies(a.id).forEach((k) => paint(k, a));

/** One question with one choice: a tap on it is the answer. @param {any} a */
const tapAnswers = (a) => a.questions?.length === 1 && !a.questions[0].multiSelect && a.questions[0].options.length > 0;

/** Whether the bot recommends this option. @param {any} q @param {any} o */
const advised = (q, o) => q.recommended === o.label || ADVICE.test(o.label);

/** The questions with a recommendation and no answer yet. @param {any} a */
function takeable(a) {
    const d = draftOf(a);
    return (a.questions || []).filter((/** @type {any} */ q) => !d.picks.get(q.question)?.size && !d.free.get(q.question)?.trim() && q.options.some((/** @type {any} */ o) => advised(q, o)));
}

/** What a card shows of its question: the same again leaves the card alone. @param {any} a */
export const questionLooks = (a) => JSON.stringify([a.questions, a.late, a.deferred, a.advice, hasAskTools(a.machine), canMove(a, a.machine)]);

/** A question put off, small in its chat: when it comes back, and the way to answer it now. @param {any} a */
function offCard(a) {
    const k = node('div', 'approval question-card put-off');
    k.dataset.approval = a.id;
    k.dataset.looks = questionLooks(a);
    markAccent(k, a.botId);
    k.appendChild(offLine(targetOfQuestion(a), a.questions?.[0]?.question || ''));
    return k;
}

/**
 * The card on screen follows what changed on its question (advice came, put off): picks and typed text belong to the
 * question, so a new one takes its place, with the focus.
 * @param {HTMLElement} k @param {any} a
 */
export function freshQuestion(k, a) {
    if (k.dataset.looks === questionLooks(a) || isAnswering(a.id)) return;
    // a recording belongs to the field it started in
    if (rec.target && k.contains(rec.target)) return;
    const had = k.contains(document.activeElement) ? /** @type {HTMLInputElement} */ (document.activeElement) : null;
    const question = had?.classList.contains('free') ? had.dataset.question : undefined;
    const caret = had?.classList.contains('free') ? had.selectionStart : null;
    const now = questionCard(a);
    k.replaceWith(now);
    if (question === undefined) return;
    const field = /** @type {HTMLInputElement | undefined} */ ([...now.querySelectorAll('input.free')].find((x) => /** @type {HTMLElement} */ (x).dataset.question === question));
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(caret, caret);
}

/** Only on a phone does a card show one question at a time (chat.css). */
const stepwise = () => matchMedia('(max-width: 700px)').matches;

/** A question past the time limit: marked, with the note right under the head (also on a card already shown). */
export function markLate(k, a) {
    k.classList.add('late');
    k.querySelector('.approval-head')?.after(node('p', 'approval-late', t('approval.lateNote', { name: senderName(a.botId) })));
}

/**
 * The card of a question: one main button, the rest behind "More" beside it. `toChat` (in the lists): the way to its chat; without it
 * the card is in the chat.
 * `answered`: on "Tasks", where an answer given there leads (wish of the user, 2027-01-01); a card in a chat leads nowhere,
 * also one gathered there from another bot. `toCard`, on "Tasks" too: to the card's place in its chat.
 * @param {any} a @param {{ toChat?: () => void, answered?: () => void, toBot?: (id: string) => void, toCard?: () => void }} [how]
 */
export function questionCard(a, { toChat, answered, toBot, toCard } = {}) {
    if (a.deferred && !toChat) return offCard(a);
    const k = node('div', 'approval question-card');
    k.dataset.approval = a.id;
    k.dataset.looks = questionLooks(a);
    markAccent(k, a.botId);
    const target = targetOfQuestion(a);
    const able = hasAskTools(a.machine);
    const d = draftOf(a);
    const questions = a.questions || [];
    const go = (/** @type {number} */ step) => { d.step = step; paintAll(a); };
    target.current = () => questions[d.step].question;
    const tools = cardTools(target, {
        toChat, toCard, move: canMove(a, a.machine), only: a.deferred ? ['more', 'pass'] : undefined,
        // ticked for the question in view, with the tick on the card to take it back
        keep: able ? { when: () => !d.keeping, run: () => { d.keeping = true; if (questions.length === 1 || stepwise()) d.keep.add(questions[d.step].question); paintAll(a); } } : undefined,
        // fills in the bot's advice where nothing is picked; it goes out only with "Answer"
        take: questions.length > 1 ? { when: () => takeable(a).length > 0, run: () => {
            for (const q of takeable(a)) for (const o of q.options) if (advised(q, o)) d.picks.get(q.question)?.add(o.label);
            go(questions.length - 1);
        } } : undefined,
        drop: { hint: t(a.late ? 'question.dropWhat' : 'question.dropStops', { name: senderName(a.botId) }),
            run: () => answerApproval({ type: 'approval_reply', id: a.id, allow: false, message: t('approval.declineQuestion') }, a.machine, toChat ? null : k) },
    });
    k.append(headOf(a.botId, undefined, { toBot, ts: toChat && a.ts }));
    // past the time limit: still answerable, the answer goes to the bot as a new message (wish of the user, 2026-12-14)
    if (a.late) markLate(k, a);
    if (a.deferred) k.appendChild(offLine(target));
    k.classList.toggle('steps', questions.length > 1);
    const submit = () => {
        /** @type {Record<string, string>} */
        const answers = {};
        for (const q of questions) answers[q.question] = (d.free.get(q.question) || '').trim() || [...(d.picks.get(q.question) || [])].join(', ');
        const keep = able ? questions.map((/** @type {any} */ q) => q.question).filter((/** @type {string} */ q) => d.keep.has(q) && answers[q]) : [];
        answerApproval({ type: 'approval_reply', id: a.id, allow: true, answers, ...(keep.length ? { keep } : {}) }, a.machine, toChat ? null : k);
        answered?.();
    };
    questions.forEach((/** @type {any} */ q, /** @type {number} */ i) => {
        const block = node('div', 'question');
        block.appendChild(node('p', 'question-text', q.question));
        if (q.context) block.appendChild(prose('ask-context', q.context));
        const info = infoBlock(`${a.id}|${q.question}`, q.info, q.options);
        if (info) block.appendChild(info);
        block.append(...adviceBlocks(a.advice, q.question, target.questions[i].options));
        const options = node('div', 'options');
        q.options.forEach((/** @type {any} */ o, /** @type {number} */ j) => {
            options.appendChild(optionButton({ id: String.fromCharCode(65 + j), label: o.label, hint: o.description, recommended: advised(q, o) }, '', () => {
                const set = /** @type {Set<string>} */ (d.picks.get(q.question));
                const had = set.has(o.label);
                if (!q.multiSelect) set.clear();
                if (q.multiSelect && had) set.delete(o.label); else set.add(o.label);
                paintAll(a);
                if (q.multiSelect) return;
                // single question with single choice: send right away; of several, a phone goes on to the next
                if (questions.length === 1) submit();
                else if (stepwise() && i < questions.length - 1) setTimeout(() => { if (d.step === i) go(i + 1); }, 180);
            }));
        });
        block.appendChild(options);
        const free = /** @type {HTMLInputElement} */ (node('input', 'free'));
        free.placeholder = t('approval.ownAnswer');
        free.dataset.question = q.question;
        // the machine's transcript comes as an input event too
        free.addEventListener('input', () => { d.free.set(q.question, free.value); paintAll(a); });
        // Enter goes on like a tap on "next" (wish of the user, 2026-12-17): to the next question, after the last one it answers
        free.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' || e.isComposing || e.shiftKey) return;
            e.preventDefault();
            if (i === questions.length - 1) { submit(); return; }
            go(i + 1);
            /** @type {HTMLElement[]} */ ([...k.querySelectorAll('input.free')])[i + 1]?.focus();
        });
        block.appendChild(!toChat && canRecord() ? speakable(free) : free);
        if (able) {
            // the answer becomes a fact of the bot, to be seen and deleted on its page
            const line = node('label', 'ask-keep');
            const box = /** @type {HTMLInputElement} */ (node('input'));
            box.type = 'checkbox';
            box.addEventListener('change', () => { if (box.checked) d.keep.add(q.question); else d.keep.delete(q.question); paintAll(a); });
            line.append(box, node('span', '', t('question.keep')));
            block.appendChild(line);
        }
        k.appendChild(block);
    });
    const actions = node('div', 'actions');
    if (questions.length > 1) {
        actions.append(node('span', 'question-step'), tools.menu, button(t('common.back'), 'btn question-back', () => go(d.step - 1)));
    } else actions.append(tools.menu);
    if (questions.length > 1) actions.append(button(t('question.next'), 'btn question-next', () => go(d.step + 1)));
    actions.append(button(t('approval.answer'), 'primary', submit));
    k.append(actions, tools.box);
    paint(k, a);
    if (isAnswering(a.id)) showAnswer(a.id, k);
    return k;
}

// ---------------------------------------------------------------- Points of ask_user

/** Notes typed on a point and not sent, by point. @type {Map<string, string>} */
const notes = new Map();

/** The link of a point, http and https only. @param {string} link */
function linkOf(link) {
    try {
        const u = new URL(link);
        if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
        const a = /** @type {HTMLAnchorElement} */ (node('a', 'todo-link', u.host + u.pathname.replace(/\/$/, '')));
        a.href = u.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        return a;
    } catch {
        return null;
    }
}

/** @param {Todo} x @param {'done' | 'dropped'} how @param {string} answer @param {HTMLElement} hint @param {() => void} [answered] */
function finish(x, how, answer, hint, answered) {
    const awake = state.online.length > 0;
    if (awake) notes.delete(x.id);
    resolve(x, how, answer, hint);
    // without a machine the card stays and says so; a dropped point gives the bot nothing to go on with
    if (awake && how === 'done') answered?.();
}

/** What else can be done with a point, for the end of its card: what its end says, with "More" beside the main button, and what unfolds under it. @param {HTMLElement[]} body from todoBody @param {Todo} x @param {{ toChat?: () => void, toCard?: () => void }} [how] @returns {HTMLElement[]} */
export function pointTools(body, x, { toChat, toCard } = {}) {
    const target = targetOfPoint(x);
    const items = x.items?.length || 0;
    const hint = node('p', 'error', '');
    hint.hidden = true;
    const { menu, box } = cardTools(target, {
        toChat, toCard, move: canMove(x, target.machine), only: x.deferred ? ['more', 'pass'] : undefined,
        // with more items their own page has it
        take: items && items <= INLINE_ITEMS ? { when: () => takeableItems(x).length > 1, run: () => takeAll(x) } : undefined,
        drop: { hint: t(items ? 'question.dropItems' : 'question.dropPoint'), run: async () => {
            if (items && !(await confirmDialog(t('todoItems.dropAll', { n: items }), { ok: t('todo.drop') }))) return;
            finish(x, 'dropped', items ? '' : notes.get(x.id) || '', hint);
        } },
    });
    return [...beside(body, menu), box, hint];
}

/** What a point says and how it is answered; under its title everywhere. @param {Todo} x @param {() => void} [answered] as on questionCard @returns {HTMLElement[]} */
export function todoBody(x, answered) {
    /** @type {HTMLElement[]} */
    const out = [];
    if (x.deferred) out.push(offLine(targetOfPoint(x)));
    if (x.steps) out.push(prose('todo-steps', x.steps));
    const link = x.link && linkOf(x.link);
    if (link) out.push(link);
    const info = infoBlock(`${x.id}|`, x.info);
    if (info) out.push(info);
    const items = x.items?.length || 0;
    const actions = node('div', 'actions todo-actions');
    if (items && items <= INLINE_ITEMS) return [...out, itemList(x), itemsFoot(x, answered)];
    if (items) {
        actions.append(button(t('todoItems.open'), 'primary todo-open', () => openItems(x.id, answered)));
        const count = node('p', 'todo-items-count', decidedText(x));
        count.dataset.count = x.id;
        return [...out, count, actions];
    }
    if (x.itemCount) out.push(node('p', 'error', t('todoItems.missing', { n: x.itemCount })));
    const hint = node('p', 'error', '');
    hint.hidden = true;
    const answer = /** @type {HTMLTextAreaElement} */ (document.createElement('textarea'));
    answer.className = 'todo-answer';
    answer.rows = 1;
    answer.maxLength = 500;
    answer.placeholder = t('todo.answerPlaceholder');
    answer.value = notes.get(x.id) || '';
    const go = button('', 'primary', () => finish(x, 'done', answer.value, hint, answered));
    // one button, called what it does: with words in the field it answers
    const name = () => { go.textContent = t(answer.value.trim() ? 'approval.answer' : 'todo.done'); };
    answer.addEventListener('input', () => { notes.set(x.id, answer.value); name(); });
    name();
    actions.append(go);
    out.push(answer, hint, actions);
    return out;
}

/** The card of a point. @param {Todo} x @param {{ toChat?: () => void, answered?: () => void, toBot?: (id: string) => void, toCard?: () => void }} [how] */
export function todoCard(x, { toChat, answered, toBot, toCard } = {}) {
    const k = node('div', 'approval point-card');
    k.dataset.todo = x.id;
    markAccent(k, x.botId);
    if (x.deferred && !toChat) {
        k.classList.add('put-off');
        k.appendChild(offLine(targetOfPoint(x), x.title));
        return k;
    }
    k.append(headOf(x.botId, undefined, { toBot, ts: toChat && x.createdAt }), node('p', 'question-text', x.title));
    if (x.blocks) k.appendChild(node('p', 'approval-late', t('question.blocks', { name: senderName(x.botId) })));
    k.append(...pointTools(todoBody(x, answered), x, { toChat, toCard }));
    return k;
}

/** @param {string} id @returns {Todo | undefined} */
const openTodo = (id) => (state.todos || []).find((x) => x.id === id && x.state === 'open');

/** What a card shows of its point: the same again leaves the card, with its focus, alone. @param {Todo} x */
export const todoLooks = (x) => JSON.stringify([x.title, x.steps, x.link, x.blocks, x.items, x.itemCount, x.info, x.deferred, x.advice, x.chatId, hasAskTools(targetOfPoint(x).machine), canMove(x, targetOfPoint(x).machine)]);

/**
 * The line of a point in its chat: while the point is open its card stands there instead, afterwards the line again.
 * A card taken to a chat of its own stands there only.
 * @param {HTMLElement} line the event as drawn before @param {string} id @param {string} chatId
 */
export function todoPlace(line, id, chatId) {
    const box = node('div', 'todo-place');
    box.dataset.todoPlace = id;
    box.dataset.in = chatId;
    box.dataset.ts = line.dataset.ts || '';
    lines.set(box, line);
    fillPlace(box);
    return box;
}

/** @type {WeakMap<HTMLElement, HTMLElement>} */
const lines = new WeakMap();

/** @param {HTMLElement} box */
function fillPlace(box) {
    const line = lines.get(box);
    if (!line) return;
    const open = openTodo(box.dataset.todoPlace || '');
    const x = open?.askedIn && open.chatId !== box.dataset.in ? undefined : open;
    const now = x ? todoLooks(x) : '';
    if (box.firstChild && box.dataset.looks === now) return;
    const active = document.activeElement;
    if (x && active && box.contains(active) && active.tagName === 'TEXTAREA') return;
    box.dataset.looks = now;
    box.replaceChildren(x ? todoCard(x) : line);
}

/** The points changed (todos.js): their places in the chats on screen follow. */
export function refreshPlaces() {
    for (const box of document.querySelectorAll('.todo-place')) fillPlace(/** @type {HTMLElement} */ (box));
}
