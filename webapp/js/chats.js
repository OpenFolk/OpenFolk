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
import { creatingChat, openChat, orderedChats, startConversation } from './chat.js';
import { ICONS, archiveConversation, deleteConversation } from './menus.js';
import { machineSessionRows, openVscode, previewToggle } from './vscode.js';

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
    if (box?.classList.contains('chats-preview')) box.textContent = state.last[chatId] || t('list.noMessageYet');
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
            k.title = t('conversation.reopen');
            k.addEventListener('click', () => {
                if (!el.app.classList.contains('chats-docked')) closeChats();
                archiveConversation(cid, false);
            });
            // a closed chat can be deleted for good, after asking (wish of the user, 2026-11-30); with a mouse on hover
            const del = node('button', 'round chats-close chats-delete');
            del.type = 'button';
            del.title = del.ariaLabel = t('menu.deletePermanently');
            del.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.delete}</svg>`;
            del.addEventListener('click', () => void deleteConversation(cid));
            const r = node('div', 'chats-row');
            // the last message, unfolded below the row; asked of the machine the first time
            r.append(k, previewToggle(r, cid, () => state.last[cid] || '', () => askPreview(cid)), del);
            list.append(r);
        }
        parts.push(list);
    }
    // the sessions on the machines, unfolded at the bottom while nothing is searched; "All" opens their page with the
    // handover to VS Code or a terminal
    if (!el.chatsSearch.value.trim()) {
        const machine = sessions.botId === b.id ? machineSessionRows(b.id, sessions.lists) : [];
        const head = node('h3', 'chats-section chats-sessions-head', sessions.botId === b.id && machine.length ? `${t('chats.machine')} (${machine.length})` : t('chats.machine'));
        const all = node('button', 'link-button', t('chats.sessionsAll'));
        all.type = 'button';
        all.addEventListener('click', () => {
            // their page takes the place of the panel, as a chat chosen in it does
            if (!el.app.classList.contains('chats-docked')) closeChats();
            openVscode(b.id, open && bot(open)?.id === b.id ? open : b.id);
        });
        head.append(all);
        parts.push(head);
        const waiting = state.online.some((r) => !(r in sessions.lists));
        // a session's view takes the panel's place, as a chat chosen in it does
        for (const r of machine) r.querySelector('.chats-open')?.addEventListener('click', () => { if (!el.app.classList.contains('chats-docked')) closeChats(); }, { capture: true });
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
    add.appendChild(node('span', '', creatingChat(b) ? t('conversation.creating') : t('conversation.new')));
    add.type = 'button';
    add.disabled = !responsibleMachine(b) || creatingChat(b);
    add.title = t('conversation.explain');
    add.addEventListener('click', () => startConversation(b));
    setPanelFoot(el.chats, [add]);
}

// typing filters at once; Enter opens the first chat found
el.chatsSearch.addEventListener('input', () => renderChats());
el.chatsSearch.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    /** @type {HTMLElement | null} */ (el.chatsList.querySelector('.chats-open'))?.click();
});
