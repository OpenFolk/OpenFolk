/* OpenFolk web app: the block "Chats" of the bot's page (wish of the user, 2026-12-17; from 2026-11-30 a panel of the
   column of its own): like the knowledge, the order and a magnifier in the block's head; a card each for the main chat
   and the further chats with their state as chips, then the closed ones, the sessions on the machines and "New chat"
   below. The side tab "Chats" is gone; whatever opened it opens the bot's page at this block. */
import { CHATS_SORT_KEY, el, node, state, storage } from './core.js';
import { locale, t } from './i18n.js';
import { bot, conversation, conversationTitle, responsibleMachine, send } from './e2e.js';
import { activePane } from './panes.js';
import { chatStatus, backgroundOf } from './list.js';
import { isFlagged, isUnread } from './chat-features.js';
import { archivedOf } from './connection.js';
import { openChat, orderedChats } from './chat.js';
import { ICONS, archiveConversation, closeDialog, deleteConversation } from './menus.js';
import { openInfo } from './editors.js';
import { fitPreview, machineSessionRows, previewToggle, resumeButton, takeOverButton } from './vscode.js';

const SORTS = ['recent', 'name', 'created'];

/** The bot whose chats the block shows: the one of the bot's page while it is open. */
const shownBot = () => (!el.info.hidden && state.infoBot ? bot(state.infoBot) : null);

/** Whether the block shows this chat's bot. @param {string | null | undefined} chatId */
export const chatsOpenFor = (chatId) => {
    const b = chatId ? bot(chatId) : null;
    return Boolean(b) && shownBot()?.id === b.id;
};

/** Opens the bot's page of `chatId` at the block "Chats" (the tabs' "All", the palette, older links). */
export function openChatsBlock(chatId) {
    const b = chatId ? bot(chatId) : null;
    if (!b) return;
    openInfo(chatId);
    el.infoChats.scrollIntoView({ block: 'start' });
}

/** Nothing of its own to close any more: the bot's page closes as a whole. */
export function closeChats() {
    el.chats.hidden = true;
}

let pending = false;
/** The bot the block was last drawn for: another one starts without a search and asks for its sessions. */
let drawnFor = '';

/** Closed chats whose last message is asked for, with the row to fill when it comes. @type {Map<string, HTMLElement | null>} */
const previews = new Map();

function askPreview(cid) {
    const b = bot(cid);
    previews.set(cid, null);
    send({ type: 'history', chatId: cid, limit: 1 }, b ? responsibleMachine(b) || undefined : undefined);
}

/** connection.js: a chat's last message came; a preview waiting for it shows it. */
export function previewCame(chatId) {
    if (!previews.has(chatId)) return;
    previews.delete(chatId);
    const box = /** @type {HTMLElement | null} */ (el.chatsList.querySelector(`.chats-open[data-chat="${CSS.escape(chatId)}"]`)?.closest('.chats-row')?.nextElementSibling ?? null);
    const text = box?.classList.contains('chats-unfold') ? box.querySelector('.chats-preview') : null;
    if (!box || !text) return;
    text.textContent = state.last[chatId] || t('list.noMessageYet');
    fitPreview(box);
}

/**
 * The bot's sessions on the machines (Claude Code or Codex in VS Code or a terminal), the last section of the block
 * (wish of the user, 2026-12-01): asked every time the bot's page opens, kept per machine as they come.
 */
const sessions = { botId: '', /** @type {Record<string, any[]>} */ lists: {} };

function askSessions(b) {
    sessions.botId = b.id;
    sessions.lists = {};
    for (const r of state.online) send({ type: 'vscode_sessions', botId: b.id }, r);
}

/** connection.js: a machine's sessions of a bot. */
export function receiveChatsSessions(f) {
    if (!f.botId || f.botId !== sessions.botId) return;
    sessions.lists[f.machine || '?'] = f.sessions || [];
    if (shownBot()?.id === f.botId) renderChats();
}

/** The bot list, a status or the open chat changed: the block follows, once per round. */
export function chatsChanged() {
    if (pending || !shownBot()) return;
    pending = true;
    queueMicrotask(() => {
        pending = false;
        if (shownBot()) renderChats();
    });
}

/**
 * The bot's page drawn (editors.js openInfo): its block "Chats" shows this bot; another bot starts without a search.
 * The machines are asked for its sessions when the page opens or shows another bot, not on every redraw.
 * @param {string} botId @param {boolean} opening
 */
export function showChatsOf(botId, opening) {
    const b = bot(botId);
    if (!b) return;
    const other = drawnFor !== b.id;
    if (other) {
        drawnFor = b.id;
        el.chatsSearch.value = '';
        el.chatsSearchBox.hidden = true;
        el.chatsSearchButton.setAttribute('aria-pressed', 'false');
    }
    if (other || opening) askSessions(b);
    renderChats();
}

/** A tap on a chat: it opens; on the phone and the tablet the bot's page gives way to it, docked it stays. */
function choose(chatId) {
    if (!el.app.classList.contains('info-docked')) closeDialog(el.info);
    openChat(chatId);
}

/** The order chosen, kept on this device; "last active" by default. */
function chatsSort() {
    const v = storage.get(CHATS_SORT_KEY) || '';
    return SORTS.includes(v) ? v : 'recent';
}

/** @param {string} value */
export function sortChats(value) {
    storage.set(CHATS_SORT_KEY, SORTS.includes(value) ? value : 'recent');
    if (shownBot()) renderChats();
}

/** @param {string} value */
export function searchChats(value) {
    el.chatsSearch.value = value;
    if (shownBot()) renderChats();
}

const titleOf = (cid, b) => (cid === b.id ? t('chat.tabMain') : conversationTitle(cid));
const createdOf = (cid, b) => (cid === b.id ? b.createdAt : conversation(cid)?.createdAt) || '';

/**
 * The chats in the order chosen: last active first, by name, or the newest first. The main chat stays on top of the
 * open ones, as its row does in the list. @param {string[]} list @param {any} b @param {string} sort
 */
export function chatsOrder(list, b, sort, last = (cid) => state.lastTs[cid] || '') {
    const by = {
        recent: (x, y) => last(y).localeCompare(last(x)),
        name: (x, y) => titleOf(x, b).localeCompare(titleOf(y, b), undefined, { sensitivity: 'base' }),
        created: (x, y) => createdOf(y, b).localeCompare(createdOf(x, b)),
    }[sort];
    return [...list].sort((x, y) => Number(y === b.id) - Number(x === b.id) || by(x, y));
}

/** The chips of a chat's card: what it does or wants now, and the flag. @returns {[string, string][]} */
function chipsOf(cid, open, closed = false) {
    if (closed) return [['closed', t('chats.chip.closed')]];
    const st = chatStatus(cid).state;
    /** @type {[string, string][]} */
    const chips = [];
    if (st === 'waiting') chips.push(['waiting', t('chats.chip.waiting')]);
    else if (st === 'thinking' || backgroundOf(cid).length) chips.push(['running', t('chats.chip.running')]);
    else if (cid !== open && isUnread(cid)) chips.push(['unread', t('chats.chip.unread')]);
    if (isFlagged(cid)) chips.push(['flagged', t('chats.chip.flagged')]);
    return chips;
}

function chipRow(chips) {
    const box = node('span', 'chats-chips');
    for (const [kind, text] of chips) box.append(node('span', `chip chats-chip ${kind}`, text));
    return box;
}

/** A line below the title: when it was last active (or closed), in the list's words. */
function whenLine(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** One card: the chat's title and chips, the time below; for an open further chat its ×. */
function row(chatId, b, open) {
    const r = node('div', 'chats-row card' + (open === chatId ? ' on' : ''));
    const k = node('button', 'chats-open');
    k.type = 'button';
    k.dataset.chat = chatId;
    const head = node('span', 'chats-head');
    head.append(node('strong', 'chats-title', titleOf(chatId, b)), chipRow(chipsOf(chatId, open)));
    k.append(head);
    const when = whenLine(state.lastTs[chatId] || '');
    if (when) k.append(node('small', 'chats-when', when));
    k.addEventListener('click', () => choose(chatId));
    r.append(k);
    if (chatId !== b.id) {
        const x = node('button', 'round chats-close');
        x.type = 'button';
        x.title = x.ariaLabel = t('conversation.close');
        x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
        x.addEventListener('click', () => archiveConversation(chatId, true));
        r.append(x);
    }
    return r;
}

/** The search: every word must occur in the chat's title. */
function matches(title) {
    const words = el.chatsSearch.value.toLowerCase().split(/\s+/).filter(Boolean);
    const text = title.toLowerCase();
    return words.every((w) => text.includes(w));
}

export function renderChats() {
    const b = shownBot();
    if (!b) return;
    const open = activePane()?.chatId || '';
    const sort = chatsSort();
    el.chatsSort.value = sort;
    const shown = chatsOrder([b.id, ...orderedChats(b)].filter((cid) => matches(titleOf(cid, b))), b, sort);
    // closed ones by when they were closed unless ordered by name or creation
    const closedAll = archivedOf(b).filter((cid) => matches(conversationTitle(cid)));
    const closed = sort === 'recent' ? closedAll : chatsOrder(closedAll, b, sort);
    // three sections with one kind of heading each (wish of the user, 2026-12-02): open, closed, on the machine
    const parts = [];
    const heading = (key, n) => node('h4', 'chats-section k-section', `${t(key)} (${n})`);
    // each section shows three chats and "Show N more" (clamp-list.js, wish of the user, 2026-12-17); a search shows all
    const searching = Boolean(el.chatsSearch.value.trim());
    const section = (key) => {
        const list = node('div', 'chats-list');
        list.dataset.clampKey = `chats-${key}`;
        if (searching) list.setAttribute('data-clamp-off', '');
        return list;
    };
    if (shown.length) {
        parts.push(heading('chats.active', shown.length));
        const list = section('active');
        list.append(...shown.map((cid) => row(cid, b, open)));
        parts.push(list);
    }
    if (!shown.length && !closed.length) parts.push(node('p', 'chats-empty', t('chats.noHits')));
    if (closed.length) {
        parts.push(heading('chats.closed', closed.length));
        const list = section('closed');
        for (const cid of closed) {
            const k = node('button', 'chats-open closed');
            k.type = 'button';
            k.dataset.chat = cid;
            const head = node('span', 'chats-head');
            head.append(node('strong', 'chats-title', conversationTitle(cid)), chipRow(chipsOf(cid, open, true)));
            k.append(head, node('small', 'chats-when chats-date', new Date(conversation(cid).archived).toLocaleDateString(locale())));
            // a closed chat can be deleted for good, after asking (wish of the user, 2026-11-30); only once unfolded, as a
            // button with its label at the bottom, never in the row itself (wish of the user, 2026-12-12)
            const bin = () => {
                const del = node('button', 'btn small chats-delete');
                del.type = 'button';
                del.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.delete}</svg>`;
                del.appendChild(node('span', '', t('menu.deletePermanently')));
                del.addEventListener('click', (ev) => { ev.stopPropagation(); void deleteConversation(cid); });
                return del;
            };
            const r = node('div', 'chats-row card');
            // a tap unfolds the last message below the card (asked of the machine the first time); "Take over" opens the
            // chat again to go on with it (wish of the user, 2026-12-03)
            previewToggle(r, k, cid, () => state.last[cid] || '', () => askPreview(cid), () => [resumeButton(() => archiveConversation(cid, false)), bin()]);
            r.append(k, takeOverButton(() => archiveConversation(cid, false)));
            list.append(r);
        }
        parts.push(list);
    }
    // the sessions on the machines at the bottom while nothing is searched; without "All" and the handover (wish of the
    // user, 2026-12-03)
    if (!el.chatsSearch.value.trim()) {
        const machine = sessions.botId === b.id ? machineSessionRows(b.id, sessions.lists) : [];
        parts.push(node('h4', 'chats-section k-section', sessions.botId === b.id && machine.length ? `${t('chats.machine')} (${machine.length})` : t('chats.machine')));
        const waiting = state.online.some((r) => !(r in sessions.lists));
        if (machine.length) {
            const list = section('machine');
            list.append(...machine);
            parts.push(list);
        } else parts.push(node('p', 'chats-empty', t(waiting ? 'common.loading' : 'vscode.noSessions')));
    }
    el.chatsList.replaceChildren(...parts);
}

// no "New chat" below the block (wish of the user, 2026-12-17): the "+" beside the chat's tabs starts one
// "Take over": the chat takes the place of the bot's page, as a chat chosen in it does; docked the page stays
el.chatsList.addEventListener('click', (ev) => {
    if (/** @type {HTMLElement} */ (ev.target).closest('.chats-take') && !el.app.classList.contains('info-docked')) closeDialog(el.info);
});

// ---------------------------------------------------------------- Quick pick under "+"
// With a mouse, hovering the "+" above a bot's chat shows its last closed chats below it, one click brings one back;
// a click on "+" itself still starts a new chat at once (wish of the user, 2026-12-11). Shown only when there are
// closed chats; the tabs are drawn anew often, so the menu lives in the body and listens by delegation.
const REOPEN_MAX = 8;
const reopenMenu = node('div', 'menu reopen-menu');
reopenMenu.hidden = true;
reopenMenu.setAttribute('role', 'menu');
document.body.appendChild(reopenMenu);
let reopenTimer = 0;
let reopenBot = '';

function hideReopen() {
    clearTimeout(reopenTimer);
    reopenMenu.hidden = true;
    reopenBot = '';
}

function laterHideReopen() {
    clearTimeout(reopenTimer);
    reopenTimer = window.setTimeout(hideReopen, 250);
}

/** @param {HTMLElement} plus the "+" tab */
function showReopen(plus) {
    clearTimeout(reopenTimer);
    const b = bot(plus.dataset.new || '');
    if (!b || plus.hasAttribute('disabled')) return;
    const closed = archivedOf(b);
    if (!closed.length) { hideReopen(); return; }
    if (reopenBot !== b.id || reopenMenu.hidden) {
        reopenBot = b.id;
        const items = closed.slice(0, REOPEN_MAX).map((cid) => {
            const k = node('button', 'reopen-item');
            k.type = 'button';
            k.setAttribute('role', 'menuitem');
            k.append(node('span', 'reopen-title', conversationTitle(cid)),
                node('small', 'reopen-date', new Date(conversation(cid).archived).toLocaleDateString(locale())));
            k.title = t('conversation.reopen');
            k.addEventListener('click', () => { hideReopen(); archiveConversation(cid, false); });
            return k;
        });
        const all = node('button', 'reopen-all', t('chats.all'));
        all.type = 'button';
        all.addEventListener('click', () => { hideReopen(); openChatsBlock(b.id); });
        reopenMenu.replaceChildren(node('div', 'reopen-head', t('chats.closed')), ...items, node('div', 'menu-sep'), all);
    }
    reopenMenu.hidden = false;
    const r = plus.getBoundingClientRect();
    const m = reopenMenu.getBoundingClientRect();
    reopenMenu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - m.width - 8)) + 'px';
    reopenMenu.style.top = Math.min(r.bottom + 4, window.innerHeight - m.height - 8) + 'px';
}

const FINE_POINTER = window.matchMedia('(pointer: fine)');
el.panes.addEventListener('mouseover', (ev) => {
    if (!FINE_POINTER.matches) return;
    const plus = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (ev.target).closest?.('.conv-new'));
    if (plus) showReopen(plus);
});
el.panes.addEventListener('mouseout', (ev) => {
    if (reopenMenu.hidden) return;
    const from = /** @type {HTMLElement} */ (ev.target).closest?.('.conv-new');
    const to = /** @type {HTMLElement | null} */ (ev.relatedTarget);
    if (from && !to?.closest?.('.conv-new') && !reopenMenu.contains(to)) laterHideReopen();
});
// a click on "+" starts the new chat (start.js); the quick pick gives way
el.panes.addEventListener('click', (ev) => { if (/** @type {HTMLElement} */ (ev.target).closest?.('.conv-new')) hideReopen(); });
reopenMenu.addEventListener('mouseenter', () => clearTimeout(reopenTimer));
reopenMenu.addEventListener('mouseleave', laterHideReopen);
window.addEventListener('scroll', hideReopen, true);
window.addEventListener('resize', hideReopen);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !reopenMenu.hidden) hideReopen(); });

// typing filters at once; Enter opens the first chat found
el.chatsSearch.addEventListener('input', () => renderChats());
el.chatsSearch.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    /** @type {HTMLElement | null} */ (el.chatsList.querySelector('.chats-open'))?.click();
});
el.chatsSort.addEventListener('change', () => sortChats(el.chatsSort.value));
