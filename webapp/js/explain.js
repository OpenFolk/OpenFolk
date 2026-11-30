/* OpenFolk web app: the notes of the explain mode (tool explain, local/src/agent.ts), apart from the chat (wish of the
   user, 2026-11-29). They are events of the chat's history with `explain` ('before' or 'after'); the chat shows a small
   line for each, the panel #explain one of the open chat's at a time, the newest, with pages back to the earlier ones: a page on the phone, a panel over the chat on
   a tablet, the fifth part of the column next to the chat on wide screens (side.js, .app.explain-docked). The button in
   the chat's head and the tab stand there while the mode is on, and in a chat that has notes. */
import { el, md, node, state } from './core.js';
import { t } from './i18n.js';
import { bot, clockTime, isGroup, senderName } from './e2e.js';
import { layoutPanes, panes } from './panes.js';
import { closeSideExcept } from './side.js';

/** The notes of a chat, oldest first. @param {string | null | undefined} chatId */
export const explainEntries = (chatId) => (chatId ? (state.history[chatId] || []).filter((e) => e.role === 'event' && e.explain) : []);

/**
 * Whether the chat gets the button and the tab: always while the explain mode is on (a bot's chat or a group), and
 * wherever notes are, also after the mode went off. @param {string | null | undefined} chatId
 */
export const hasExplain = (chatId) => explainEntries(chatId).length > 0
    || (state.settings?.explain === true && Boolean(chatId) && (Boolean(bot(chatId)) || isGroup(chatId)));

/** Whether the panel shows this chat's notes. @param {string | null | undefined} chatId */
export const explainOpenFor = (chatId) => !el.explain.hidden && Boolean(chatId) && state.explainChat === chatId;

/** Opens the panel with the chat's notes: the newest, or with an entry id that one. */
export function openExplain(chatId, entryId = '') {
    if (!chatId) return;
    closeSideExcept('explain');
    state.explainChat = chatId;
    el.explain.hidden = false;
    renderExplain(entryId || '');
    layoutPanes();
    explainChanged();
}

/** Closes the panel (closeDialog(el.explain) lands here). */
export function closeExplain() {
    el.explain.hidden = true;
    state.explainChat = null;
    layoutPanes();
    explainChanged();
}

/** The button in the chat's head: a second tap closes, as the other icons do with theirs. */
export function toggleExplain(chatId) {
    if (explainOpenFor(chatId)) closeExplain();
    else openExplain(chatId);
}

/** Which note the panel shows: its entry id, '' = the newest. A new note shows itself, so the panel stays fresh. */
let page = '';
/** How many notes the chat had when the panel was drawn. */
let drawnCount = 0;

/**
 * The pages: a "before" and the "after" of the same bot that follows it belong together and share a page; every other
 * note has one of its own. Newest page first. @returns {any[][]}
 */
function pagesOf(chatId) {
    const list = explainEntries(chatId);
    /** @type {any[][]} */
    const pages = [];
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const next = list[i + 1];
        if (e.explain === 'before' && next?.explain === 'after' && next.botId === e.botId) { pages.push([e, next]); i++; }
        else pages.push([e]);
    }
    return pages.toReversed();
}

/** One note of a page. */
function noteNode(e) {
    const item = node('article', 'explain-note ' + (e.explain === 'after' ? 'after' : 'before'));
    if (e.id) item.dataset.id = e.id;
    const head = node('p', 'explain-head');
    head.append(node('b', '', t(e.explain === 'after' ? 'explain.after' : 'explain.before')),
        node('span', '', [e.botId ? senderName(e.botId) : '', clockTime(e.ts)].filter(Boolean).join(' · ')));
    const body = node('div', 'explain-text md');
    body.innerHTML = md(e.text);
    item.append(head, body);
    return item;
}

/**
 * One page at a time (a "before" with its "after"), the newest unless one was chosen. Page 1 is the newest; the bar
 * fixed at the panel's bottom pages back to the earlier ones ("2 / 5").
 */
function renderExplain(entryId = page) {
    const pages = pagesOf(state.explainChat);
    drawnCount = explainEntries(state.explainChat).length;
    el.explainPanel.querySelector('.explain-pager')?.remove();
    if (!pages.length) {
        page = '';
        el.explainList.replaceChildren(node('p', 'empty-small', t('explain.none')));
        return;
    }
    let at = entryId ? pages.findIndex((g) => g.some((e) => e.id === entryId)) : -1;
    if (at < 0) at = 0;
    page = at === 0 ? '' : pages[at][0].id || '';
    const pager = node('nav', 'explain-pager');
    const step = (to, label, icon) => {
        const b = /** @type {HTMLButtonElement} */ (node('button', 'explain-step'));
        b.type = 'button';
        b.title = b.ariaLabel = t(label);
        b.disabled = to < 0 || to >= pages.length;
        b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>`;
        b.addEventListener('click', () => renderExplain(pages[to][0].id || ''));
        return b;
    };
    pager.append(step(at - 1, 'explain.newer', 'M15 5l-7 7 7 7'), node('span', 'explain-page', t('explain.page', { n: at + 1, of: pages.length })),
        step(at + 1, 'explain.older', 'M9 5l7 7-7 7'));
    pager.hidden = pages.length < 2;
    el.explainList.replaceChildren(...pages[at].map(noteNode));
    el.explainList.scrollTop = 0;
    // under the list, not in it: it stays at the bottom like a toolbar while a long note scrolls
    el.explainPanel.append(pager);
}

let pending = false;

/** A note came in or a history was drawn: the panel, the buttons in the heads and the column's tabs follow, once per round. */
export function explainChanged() {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
        pending = false;
        for (const p of panes) {
            const has = hasExplain(p.chatId);
            p.el.chatExplain.hidden = !has;
            p.el.chatExplain.setAttribute('aria-pressed', String(explainOpenFor(p.chatId)));
        }
        // a new note shows itself; a chosen earlier one stays until then
        if (!el.explain.hidden && explainEntries(state.explainChat).length !== drawnCount) renderExplain('');
        layoutPanes();
    });
}

/** The small line in the chat in place of the note. @param {(chatId: string, entryId: string) => void} open */
export function explainLine(e, chatId, open) {
    const line = node('button', 'event explain-line', t(e.explain === 'after' ? 'explain.lineAfter' : 'explain.lineBefore'));
    line.type = 'button';
    if (e.id) line.dataset.id = e.id;
    line.addEventListener('click', () => open(chatId, e.id || ''));
    return line;
}
