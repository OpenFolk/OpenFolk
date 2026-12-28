/* A card in a chat with a person (HistoryEntry.ask, made by a bot with ask_person): the sender sees what became of it,
   the receiver chooses an option or declines. An option can carry an instruction for one of the receiver's bots: it is
   shown in full before it can be approved, with the bot to choose. The bot's result waits on the card until the
   receiver sends it. */
import { t } from './i18n.js';
import { mdCached, node, state } from './core.js';
import { codeBlocks } from './code-blocks.js';
import { paneFor } from './panes.js';
import { bot, isPerson, person, send, senderName } from './e2e.js';
import { openChat } from './chat.js';

/** @typedef {{ id: string, label: string, hint?: string, instruction?: string, bot?: string }} Option */

/** What is chosen on a card not answered yet, per entry: a chat drawn again keeps it. @type {Map<string, { option: string, botId: string }>} */
const drafts = new Map();
/** Cards whose answer is on its way to the backend. @type {Set<string>} */
const sending = new Set();
/** After this long without the backend's word a card can be used again (it refused, or never got the answer). */
const SEND_MS = 8000;

/** The bot the sender means: its name, or its field if only one bot has it. @param {string} [hint] */
function suggested(hint) {
    const q = (hint || '').trim().toLowerCase();
    if (!q) return '';
    const named = state.bots.filter((b) => b.name.trim().toLowerCase() === q);
    const near = named.length ? named : state.bots.filter((b) => (b.area || '').trim().toLowerCase() === q);
    return near.length === 1 ? near[0].id : '';
}

/** @param {string} text @param {string} cls @param {() => void} act */
function button(text, cls, act) {
    const b = node('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', act);
    return b;
}

/** @param {string} cls @param {string} text */
function prose(cls, text) {
    const d = node('div', `${cls} content`);
    d.innerHTML = mdCached(text);
    codeBlocks(d);
    return d;
}

/** @param {Option} o @param {boolean} [open] */
function instruction(o, open) {
    const d = node('details', 'ask-instruction');
    d.open = !!open;
    // plain text, as it goes to the bot: nothing a rendering could hide
    d.append(node('summary', '', t('ask.instruction')), node('pre', '', o.instruction));
    return d;
}

/** @param {string} chatId @param {any} e @param {object} frame */
function answer(chatId, e, frame) {
    sending.add(e.id);
    send({ ...frame, chatId, entryId: e.id });
    redraw(chatId, e);
    setTimeout(() => { if (sending.delete(e.id)) redraw(chatId, e); }, SEND_MS);
}

/** The options to choose from and, below the chosen one, its instruction and the bot. @param {string} chatId @param {any} e */
function choices(chatId, e) {
    const draft = drafts.get(e.id);
    const out = [];
    const list = node('div', 'options');
    for (const o of /** @type {Option[]} */ (e.ask.options)) {
        const b = button('', 'option', () => {
            drafts.set(e.id, { option: o.id, botId: o.instruction ? suggested(o.bot) : '' });
            redraw(chatId, e);
        });
        b.dataset.option = o.id;
        b.setAttribute('aria-pressed', String(draft?.option === o.id));
        b.classList.toggle('selected', draft?.option === o.id);
        b.append(node('strong', '', o.label));
        if (o.hint) b.append(node('span', '', o.hint));
        if (o.instruction) b.append(node('span', 'ask-has', t('ask.hasInstruction')));
        list.append(b);
    }
    out.push(list);
    const chosen = draft && e.ask.options.find((/** @type {Option} */ o) => o.id === draft.option);
    const go = button(t(chosen?.instruction ? 'ask.approve' : 'ask.choose'), 'primary', () => {
        if (draft) answer(chatId, e, { type: 'person_ask_answer', option: draft.option, ...(draft.botId ? { botId: draft.botId } : {}) });
    });
    if (chosen?.instruction) {
        out.push(instruction(chosen, true));
        const label = node('label', 'ask-bot');
        const pick = node('select');
        pick.append(new Option(t('ask.pickBot'), ''), ...state.bots.map((b) => new Option(b.area ? `${b.name} – ${b.area}` : b.name, b.id)));
        pick.value = draft.botId;
        pick.addEventListener('change', () => {
            draft.botId = pick.value;
            go.disabled = !pick.value;
        });
        label.append(node('span', '', t('ask.bot')), pick);
        out.push(label);
        if (chosen.bot) out.push(node('p', 'ask-note', t('ask.suggested', { name: person(chatId).name, bot: chosen.bot })));
        out.push(node('p', 'ask-note', t('ask.rules', { name: person(chatId).name })));
    }
    go.disabled = !chosen || (!!chosen.instruction && !draft.botId);
    const actions = node('div', 'actions');
    actions.append(button(t('ask.decline'), 'btn', () => answer(chatId, e, { type: 'person_ask_answer', option: null })), go);
    out.push(actions);
    return out;
}

/** The options once nothing can be chosen here: the sender's card, or an answered one. @param {any} e */
function listed(e) {
    const list = node('div', 'options');
    for (const o of /** @type {Option[]} */ (e.ask.options)) {
        const chosen = e.ask.answer && e.ask.answer.option === o.id;
        const row = node('div', `option fixed${chosen ? ' selected' : ''}`);
        row.append(node('strong', '', o.label));
        if (o.hint) row.append(node('span', '', o.hint));
        if (o.instruction) row.append(instruction(o));
        list.append(row);
    }
    return list;
}

/** The receiver's bot at work, and its result until it is sent or kept. @param {string} chatId @param {any} e */
function run(chatId, e) {
    const r = e.ask.run;
    const name = senderName(r.botId);
    const other = person(chatId).name;
    const out = [];
    const line = node('p', `ask-state ask-${r.state}`, t(`ask.run.${r.state}`, { bot: name, name: other }));
    if (bot(r.botId)) line.append(' ', button(t('ask.openChat'), 'btn small', () => openChat(r.chatId)));
    out.push(line);
    if (r.result && r.state !== 'sent') out.push(prose('ask-result', r.result));
    if (r.state === 'done') {
        const actions = node('div', 'actions');
        actions.append(button(t('ask.keep'), 'btn', () => answer(chatId, e, { type: 'person_ask_result', send: false })),
            button(t('ask.sendResult', { name: other }), 'primary', () => answer(chatId, e, { type: 'person_ask_result', send: true })));
        out.push(actions);
    }
    return out;
}

/** The card of an entry. @param {string} chatId @param {any} e */
export function askCard(chatId, e) {
    const { ask } = e;
    const mine = !e.from || e.from === 'me';
    const name = person(chatId).name;
    const k = node('div', 'ask-card');
    k.classList.toggle('sent', sending.has(e.id));
    k.append(node('p', 'ask-title', ask.title));
    if (ask.text) k.append(prose('ask-text', ask.text));
    if (!mine && !ask.answer) {
        k.append(...choices(chatId, e));
        return k;
    }
    k.append(listed(e));
    const chosen = ask.answer && ask.options.find((/** @type {Option} */ o) => o.id === ask.answer.option);
    if (!ask.answer) k.append(node('p', 'ask-state', t('ask.waiting', { name })));
    else if (!chosen) k.append(node('p', 'ask-state', t(mine ? 'ask.declinedBy' : 'ask.declinedByMe', { name })));
    else if (mine) k.append(node('p', 'ask-state', t(ask.resultAt ? 'ask.resultCame' : chosen.instruction ? 'ask.choseRunning' : 'ask.choseBy', { name, option: chosen.label })));
    else if (ask.run) k.append(...run(chatId, e));
    else k.append(node('p', 'ask-state', t('ask.choseByMe', { option: chosen.label })));
    return k;
}

/** @param {string} chatId @param {any} e */
function redraw(chatId, e) {
    const p = paneFor(chatId);
    p?.el.messages.querySelector(`.bubble[data-eid="${CSS.escape(e.id)}"] > .ask-card`)?.replaceWith(askCard(chatId, e));
}

/** The backend's "ask": a card changed, here or by the other person. @param {{ chatId: string, entryId: string, ask: any }} f */
export function receiveAsk(f) {
    sending.delete(f.entryId);
    if (f.ask.answer) drafts.delete(f.entryId);
    const e = isPerson(f.chatId) && (state.history[f.chatId] || []).find((x) => x.id === f.entryId);
    if (!e) return;
    e.ask = f.ask;
    redraw(f.chatId, e);
}
