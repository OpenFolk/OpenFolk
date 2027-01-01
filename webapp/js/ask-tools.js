/* OpenFolk web app: what a question card offers besides its answers (wish of the user, 2026-12-30): the background folded
   away under "More info", and behind "More" beside its main button everything else: asking back, putting it off, passing it on for
   advice, the ways to its chat, dropping it. All of it inline (no pop-up on a phone). The same for a bot's question, a point of ask_user and, as far as it applies, the card of a person. The bot's
   machine keeps what was done (local/src/asks.ts); one with a backend from before that offers none of it. */
import { el, md, node, state, toast } from './core.js';
import { t } from './i18n.js';
import { bot, isPerson, machineOfChat, person, responsibleMachine, send } from './e2e.js';

/** @typedef {import('../../shared/protocol.ts').AskAdvice} Advice */
/** @typedef {{ key: string, title: string, text?: string, info?: string, options: { id: string, label: string, hint?: string }[] }} Asked */
/** @typedef {{ id: string, botId?: string, machine?: string, deferred?: { at: string }, questions: Asked[], current?: () => string }} Target */

/** The machines whose backend knows ask_defer, ask_more and ask_pass. @type {Set<string>} */
const able = new Set();

/** @param {string | undefined} machine @param {unknown} on */
export function noteAskTools(machine, on) {
    if (!machine) return;
    if (on) able.add(machine);
    else able.delete(machine);
}

/** The machines whose backend knows ask_move. @type {Set<string>} */
const movers = new Set();

/** @param {string | undefined} machine @param {unknown} on */
export function noteAskMove(machine, on) {
    if (!machine) return;
    if (on) movers.add(machine);
    else movers.delete(machine);
}

/** Whether a card can go to a chat of its own: once, and only where the backend can. @param {{ askedIn?: string }} x @param {string | undefined} machine */
export const canMove = (x, machine) => !x.askedIn && !!machine && movers.has(machine);

/** @param {string | undefined} machine */
export const hasAskTools = (machine) => !!machine && able.has(machine);

/** The machine that keeps a point: the one that has something noted on it, otherwise the one its chat works on. @param {any} x */
export function machineOfPoint(x) {
    const b = bot(x.botId);
    return x.extrasFrom || machineOfChat(x.chatId) || (b && responsibleMachine(b)) || undefined;
}

/** Bots mark their advice in the label, as Claude Code tells them to: shown as a badge, sent back as it came. */
export const ADVICE = /\s*\((?:recommended|empfohlen|empfehlung)\)\s*$/i;

const letter = (/** @type {number} */ i) => String.fromCharCode(65 + i);

/** @param {any} a a question (Approval) @returns {Target} */
export const targetOfQuestion = (a) => ({ id: a.id, botId: a.botId, machine: a.machine, deferred: a.deferred,
    questions: (a.questions || []).map((/** @type {any} */ q) => ({ key: q.question, title: q.question, text: q.context, info: q.info,
        options: q.options.map((/** @type {any} */ o, /** @type {number} */ i) => ({ id: letter(i), label: o.label.replace(ADVICE, ''), hint: o.description })) })) });

/** @param {any} x a point (Todo) @returns {Target} */
export const targetOfPoint = (x) => ({ id: x.id, botId: x.botId, machine: machineOfPoint(x), deferred: x.deferred,
    questions: (x.items || []).map((/** @type {any} */ i) => ({ key: i.id, title: i.title, text: [i.context, i.text].filter(Boolean).join('\n\n'), info: i.info, options: i.options || [] })) });

/** @param {string} label @param {string} cls @param {() => void} run */
function button(label, cls, run) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls, label));
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
}

/** @param {string} cls @param {string} text */
function prose(cls, text) {
    const d = node('div', `${cls} content`);
    d.innerHTML = md(text);
    return d;
}

// ---------------------------------------------------------------- More, advice

/** Which backgrounds are unfolded, so a card drawn again keeps them. @type {Set<string>} */
const unfolded = new Set();

/**
 * "More info": the background and what the choices would look like; null without either.
 * @param {string} key @param {string} [info] @param {{ label: string, preview?: string }[]} [options]
 */
export function infoBlock(key, info, options = []) {
    const looks = options.filter((o) => o.preview);
    if (!info && !looks.length) return null;
    const d = /** @type {HTMLDetailsElement} */ (node('details', 'ask-info'));
    d.open = unfolded.has(key);
    d.addEventListener('toggle', () => { if (d.open) unfolded.add(key); else unfolded.delete(key); });
    d.appendChild(node('summary', '', t('question.more')));
    if (info) d.appendChild(prose('ask-info-text', info));
    for (const o of looks) d.append(node('p', 'ask-info-option', o.label.replace(ADVICE, '')), prose('ask-info-text', o.preview || ''));
    return d;
}

/** Who advises, a bot or a person. @param {string} from */
const adviser = (from) => (isPerson(from) ? person(from).name : bot(from)?.name || from);

/** The advice on one question of a card. @param {Advice[] | undefined} list @param {string} key @param {{ id: string, label: string }[]} options */
export function adviceBlocks(list, key, options) {
    return (list || []).filter((a) => a.question === key).map((a) => {
        const name = adviser(a.from);
        const box = node('div', `ask-advice${a.pending ? ' pending' : ''}`);
        const o = options.find((x) => x.id === a.option);
        box.appendChild(node('p', 'ask-advice-head', a.pending ? t('question.advicePending', { name }) : o ? t('question.adviceFor', { name, option: `${o.id} · ${o.label}` }) : t('question.advice', { name })));
        if (a.text) box.appendChild(prose('ask-advice-text', a.text));
        return box;
    });
}

// ---------------------------------------------------------------- Later, ask back, pass on

/** What is typed and unfolded in the tools, by question. @type {Map<string, { open: string, more: string, to: string, key: string }>} */
const drafts = new Map();

/** @param {string} id */
function draftOf(id) {
    let d = drafts.get(id);
    if (!d) drafts.set(id, d = { open: '', more: '', to: '', key: '' });
    return d;
}

/** The question is answered or gone. @param {string} id */
export const dropTools = (id) => { drafts.delete(id); for (const k of unfolded) if (k.startsWith(`${id}|`)) unfolded.delete(k); };

/** Off the user's way until they come back to it, or back among the open ones; never with a reminder (decided by the user, 2026-12-30). @param {Target} x @param {boolean} on */
export function putOff(x, on) {
    if (reach(x)) send({ type: 'ask_defer', id: x.id, on }, x.machine);
}

/** @param {Target} x */
function reach(x) {
    if (x.machine && state.online.includes(x.machine)) return true;
    toast(t('todo.asleep'));
    return false;
}

/** @param {Target} x @param {() => void} done @param {(() => void) | undefined} toChat */
function morePanel(x, done, toChat) {
    const d = draftOf(x.id);
    const box = node('div', 'ask-panel');
    const field = /** @type {HTMLTextAreaElement} */ (document.createElement('textarea'));
    field.className = 'todo-answer';
    field.rows = 2;
    field.maxLength = 2000;
    field.value = d.more;
    field.placeholder = t('question.askBackHint');
    field.setAttribute('aria-label', field.placeholder);
    const go = button(t('question.askBackSend'), 'primary small', () => {
        const text = field.value.trim();
        if (!text || !reach(x)) return;
        send({ type: 'ask_more', id: x.id, text }, x.machine);
        d.more = '';
        done();
        // the explanation comes in the chat
        toChat?.();
    });
    const fit = () => { d.more = field.value; go.disabled = !field.value.trim(); };
    field.addEventListener('input', fit);
    fit();
    box.append(field, go);
    return box;
}

/** Whom a question can be passed on to: the lead of the bots, unless it asks itself, and the people of the account. @param {Target} x */
function advisers(x) {
    const lead = bot(state.settings?.lead || el.settingsLead.value);
    return [
        ...(lead && lead.id !== x.botId ? [{ to: 'lead', name: lead.name }] : []),
        ...state.people.map((/** @type {any} */ p) => ({ to: `p:${p.id}`, name: p.name })),
        ...state.contacts.filter((/** @type {any} */ c) => c.state === 'accepted').map((/** @type {any} */ c) => ({ to: `p:${c.address}`, name: c.name || c.address })),
    ];
}

/** To whom, which question, and the whole text before it goes. @param {Target} x @param {() => void} done */
function passPanel(x, done) {
    const d = draftOf(x.id);
    const box = node('div', 'ask-panel');
    const list = advisers(x);
    if (!list.some((a) => a.to === d.to)) d.to = list.length === 1 ? list[0].to : '';
    if (!x.questions.some((q) => q.key === d.key)) d.key = x.current?.() || x.questions[0].key;
    const draw = () => {
        box.replaceChildren();
        if (x.questions.length > 1) {
            const which = /** @type {HTMLSelectElement} */ (node('select'));
            which.append(...x.questions.map((q) => new Option(q.title, q.key)));
            which.value = d.key;
            which.setAttribute('aria-label', t('question.which'));
            which.addEventListener('change', () => { d.key = which.value; draw(); });
            box.appendChild(which);
        }
        const row = node('div', 'ask-choices');
        for (const a of list) {
            const b = button(a.name, 'btn small', () => { d.to = a.to; draw(); });
            b.setAttribute('aria-pressed', String(a.to === d.to));
            row.appendChild(b);
        }
        box.appendChild(row);
        const to = list.find((a) => a.to === d.to);
        const q = x.questions.find((y) => y.key === d.key);
        if (!to || !q) return;
        const text = node('div', 'ask-pass-text');
        text.append(node('p', 'ask-pass-title', q.title), ...(q.text ? [prose('', q.text)] : []), ...(q.info ? [prose('', q.info)] : []));
        const options = q.options.length ? q.options : [];
        if (options.length) {
            const ul = node('ul');
            for (const o of options) ul.appendChild(node('li', '', `${o.id} · ${o.label}${o.hint ? ` (${o.hint})` : ''}`));
            text.appendChild(ul);
        }
        box.append(node('p', 'ask-note', t(to.to === 'lead' ? 'question.passLead' : 'question.passPerson', { name: to.name })), text,
            button(t('question.passSend', { name: to.name }), 'primary small', () => {
                if (!reach(x)) return;
                send({ type: 'ask_pass', id: x.id, question: q.key, to: to.to }, x.machine);
                done();
            }));
    };
    draw();
    return box;
}

/** What a card adds to its menu: `when` says whether it applies right now. @typedef {{ run: () => void, when?: () => boolean }} Way */

/**
 * "More" of a card, a plain button left of its main one (beside), and what unfolds under the two: everything else the card
 * offers, each entry with a sentence that says what it does (decided by the user, 2027-01-01). The same on every card, always in this order; what the
 * machine or the card cannot do is left out.
 * @param {Target} x
 * @param {{ toChat?: () => void, toCard?: () => void, move?: boolean, only?: string[], keep?: Way, take?: Way, drop: { label?: string, hint: string, run: () => void } }} ways
 * `toCard`: to the card's place in its chat; `move`: also a new chat with nothing but the card, which the machine makes
 * and answers with "ask_moved" (todos.js).
 * @returns {{ menu: HTMLButtonElement, box: HTMLElement }}
 */
export function cardTools(x, { toChat, toCard, move, only = ['more', 'later', 'pass'], keep, take, drop }) {
    const box = node('div', 'ask-tools');
    const d = draftOf(x.id);
    const can = (/** @type {string} */ k) => hasAskTools(x.machine) && only.includes(k);
    const passable = () => can('pass') && x.questions.length > 0 && advisers(x).length > 0;
    const open = (/** @type {string} */ k) => { d.open = k; draw(true); };
    const close = () => { d.open = ''; draw(); };
    /** @returns {{ key: string, label: string, hint: string, run: () => void }[]} */
    const entries = () => [
        ...(can('more') ? [{ key: 'more', label: t('question.askBack'), hint: t('question.askBackWhat'), run: () => open('more') }] : []),
        ...(can('later') ? [{ key: 'later', label: t('question.later'), hint: t('question.laterWhat'), run: () => { close(); putOff(x, true); } }] : []),
        ...(passable() ? [{ key: 'pass', label: t('question.pass'), hint: t('question.passWhat'), run: () => open('pass') }] : []),
        ...(keep && (!keep.when || keep.when()) ? [{ key: 'keep', label: t('question.keep'), hint: t('question.keepWhat'), run: () => { close(); keep.run(); } }] : []),
        ...(take && (!take.when || take.when()) ? [{ key: 'take', label: t('question.take'), hint: t('question.takeWhat'), run: () => { close(); take.run(); } }] : []),
        ...(toCard ? [{ key: 'card', label: t('question.toCard'), hint: t('question.toCardWhat'), run: () => { close(); toCard(); } }] : []),
        ...(toCard && move ? [{ key: 'new', label: t('question.toNew'), hint: t('question.toNewHint'), run: () => { close(); if (reach(x)) send({ type: 'ask_move', id: x.id }, x.machine); } }] : []),
        { key: 'drop', label: drop.label || t('todo.drop'), hint: drop.hint, run: () => { close(); drop.run(); } },
    ];
    const menu = button(t('question.menu'), 'btn ask-menu', () => { if (d.open) close(); else open('menu'); });
    function list() {
        const all = node('div', 'ask-entries');
        for (const e of entries()) {
            const b = button('', 'ask-entry', e.run);
            b.dataset.tool = e.key;
            b.append(node('span', 'ask-entry-name', e.label), node('span', 'ask-entry-hint', e.hint));
            all.appendChild(b);
        }
        return all;
    }
    function draw(focus = false) {
        // what was unfolded may not apply any more (put off meanwhile)
        if ((d.open === 'more' && !can('more')) || (d.open === 'pass' && !passable())) d.open = '';
        menu.setAttribute('aria-expanded', String(!!d.open));
        box.replaceChildren(...(d.open === 'menu' ? [list()] : d.open === 'more' ? [morePanel(x, close, toChat)] : d.open === 'pass' ? [passPanel(x, close)] : []));
        if (focus) /** @type {HTMLElement | null} */ (box.querySelector('textarea, button'))?.focus({ preventScroll: true });
        // what unfolds below the button comes into view, read from its top where it is taller than the screen
        if (focus) requestAnimationFrame(() => requestAnimationFrame(() => { box.scrollIntoView({ block: 'nearest' }); menu.scrollIntoView({ block: 'nearest' }); }));
    }
    draw();
    return { menu, box };
}

/** Puts "More" into the row of the main button, left of it. @template {HTMLElement[]} T @param {T} parts the end of a card @param {HTMLElement} menu @returns {T} */
export function beside(parts, menu) {
    for (const x of parts) (x.matches('.actions') ? x : x.querySelector('.actions'))?.querySelector('.primary')?.before(menu);
    return parts;
}

/** The line of a question put off, with the way back. @param {Target} x @param {string} [title] */
export function offLine(x, title) {
    const line = node('div', 'ask-off');
    const words = node('span', 'ask-off-words');
    if (title) words.appendChild(node('strong', '', title));
    words.appendChild(node('span', '', t('question.off')));
    line.append(words, button(t('question.reopen'), 'btn small', () => putOff(x, false)));
    return line;
}
