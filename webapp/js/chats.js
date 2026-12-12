/* OpenFolk web app: the panel "Chats" of the column next to the chat (wish of the user, 2026-11-30): a bot's main chat
   and its further chats, then the closed ones, and "New chat" at the bottom. It takes the place of the entry for the
   earlier chats on the bot's page, so they are one tap away: a page on the phone, a panel over the chat on a tablet,
   a part of the column on wide screens (side.js, .app.chats-docked). */
import { el, node, state } from './core.js';
import { locale, t } from './i18n.js';
import { bot, conversation, conversationTitle, responsibleMachine, send } from './e2e.js';
import { activePane, layoutPanes } from './panes.js';
import { closeSideExcept, setPanelFoot } from './side.js';
import { chatStatus, backgroundOf } from './list.js';
import { isUnread } from './chat-features.js';
import { archivedOf } from './connection.js';
import { openChat, orderedChats, startConversation } from './chat.js';
import { ICONS, archiveConversation, deleteConversation } from './menus.js';
import { fitPreview, machineSessionRows, previewToggle, resumeButton, takeOverButton } from './vscode.js';

/** Whether the panel shows this bot's chats. @param {string | null | undefined} chatId */
export const chatsOpenFor = (chatId) => {
    const b = chatId ? bot(chatId) : null;
    return !el.chats.hidden && Boolean(b) && state.chatsBot === b.id;
};

/** Opens the panel with the chats of the bot of `chatId` (its main chat or one of its further chats). */
export function openChats(chatId) {
    const b = chatId ? bot(chatId) : null;
    if (!b) return;
    closeSideExcept('chats');
    // another bot: its chats unfiltered
    if (state.chatsBot !== b.id) el.chatsSearch.value = '';
    state.chatsBot = b.id;
    el.chats.hidden = false;
    askSessions(b);
    renderChats();
    layoutPanes();
}

/** Closes the panel (closeDialog(el.chats) lands here). */
export function closeChats() {
    el.chats.hidden = true;
    state.chatsBot = null;
    layoutPanes();
}

let pending = false;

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
    const box = /** @type {HTMLElement | null} */ (el.chatsList.querySelector(`.chats-open[data-chat="${CSS.escape(chatId)}"]`)?.parentElement?.nextElementSibling ?? null);
    const text = box?.classList.contains('chats-unfold') ? box.querySelector('.chats-preview') : null;
    if (!box || !text) return;
    text.textContent = state.last[chatId] || t('list.noMessageYet');
    fitPreview(box);
}

/**
 * The bot's sessions on the machines (Claude Code or Codex in VS Code or a terminal), the last section of the panel
 * (wish of the user, 2026-12-01): asked every time the panel opens, kept per machine as they come.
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
    if (!el.chats.hidden) renderChats();
}

/** The bot list, a status or the open chat changed: the panel follows, once per round. */
export function chatsChanged() {
    if (pending || el.chats.hidden) return;
    pending = true;
    queueMicrotask(() => {
        pending = false;
        if (!el.chats.hidden) renderChats();
    });
}

/** A tap on a chat: it opens; on the phone and the tablet the panel gives way to it, docked it stays. */
function choose(chatId) {
    if (!el.app.classList.contains('chats-docked')) closeChats();
    openChat(chatId);
}

/** One row: the chat's title, a dot for something running or unread, and for an open further chat its ×. */
function row(chatId, b, open) {
    const r = node('div', 'chats-row' + (open === chatId ? ' on' : ''));
    const k = node('button', 'chats-open');
    k.type = 'button';
    k.dataset.chat = chatId;
    k.append(node('span', 'chats-title', chatId === b.id ? t('chat.tabMain') : conversationTitle(chatId)));
    const st = chatStatus(chatId).state;
    if (st === 'thinking' || st === 'waiting' || backgroundOf(chatId).length) k.append(node('i', 'dot ' + (st === 'waiting' ? 'waiting' : 'thinking')));
    else if (chatId !== open && isUnread(chatId)) k.append(node('i', 'dot new'));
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

/** The search above the list: every word must occur in the chat's title. */
function matches(title) {
    const words = el.chatsSearch.value.toLowerCase().split(/\s+/).filter(Boolean);
    const text = title.toLowerCase();
    return words.every((w) => text.includes(w));
}

function renderChats() {
    const b = state.chatsBot ? bot(state.chatsBot) : null;
    if (!b) { closeChats(); return; }
    const open = activePane()?.chatId || '';
    const shown = [b.id, ...orderedChats(b)].filter((cid) => matches(cid === b.id ? t('chat.tabMain') : conversationTitle(cid)));
    const closed = archivedOf(b).filter((cid) => matches(conversationTitle(cid)));
    // three sections with one kind of heading and row each (wish of the user, 2026-12-02): active, closed, on the machine
    const parts = [];
    const heading = (key, n) => node('h3', 'chats-section', `${t(key)} (${n})`);
    if (shown.length) {
        parts.push(heading('chats.active', shown.length));
        const list = node('div', 'chats-list');
        list.append(...shown.map((cid) => row(cid, b, open)));
        parts.push(list);
    }
    if (!shown.length && !closed.length) parts.push(node('p', 'chats-empty', t('chats.noHits')));
    if (closed.length) {
        parts.push(heading('chats.closed', closed.length));
        const list = node('div', 'chats-list');
        for (const cid of closed) {
            const k = node('button', 'chats-open closed');
            k.type = 'button';
            k.dataset.chat = cid;
            k.append(node('span', 'chats-title', conversationTitle(cid)),
                node('small', 'chats-date', new Date(conversation(cid).archived).toLocaleDateString(locale())));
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
            const r = node('div', 'chats-row');
            // a tap unfolds the last message below the row (asked of the machine the first time); "Take over" opens the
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
        parts.push(node('h3', 'chats-section', sessions.botId === b.id && machine.length ? `${t('chats.machine')} (${machine.length})` : t('chats.machine')));
        const waiting = state.online.some((r) => !(r in sessions.lists));
        if (machine.length) {
            const list = node('div', 'chats-list');
            list.append(...machine);
            parts.push(list);
        } else parts.push(node('p', 'chats-empty', t(waiting ? 'common.loading' : 'vscode.noSessions')));
    }
    el.chatsList.replaceChildren(...parts);
    // an icon and a short label like the buttons at the bottom of the other panels (wish of the user, 2026-11-30)
    const add = /** @type {HTMLButtonElement} */ (node('button', 'btn'));
    add.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    add.appendChild(node('span', '', t('conversation.new')));
    add.type = 'button';
    add.disabled = !responsibleMachine(b);
    add.title = t('conversation.explain');
    add.addEventListener('click', () => startConversation(b));
    setPanelFoot(el.chats, [add]);
}

// "Take over": the chat takes the place of the panel, as a chat chosen in it does; docked the panel stays
el.chatsList.addEventListener('click', (ev) => {
    if (/** @type {HTMLElement} */ (ev.target).closest('.chats-take') && !el.app.classList.contains('chats-docked')) closeChats();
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
        all.addEventListener('click', () => { hideReopen(); openChats(b.id); });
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
