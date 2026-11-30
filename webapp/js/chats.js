/* OpenFolk web app: the panel "Chats" of the column next to the chat (wish of the user, 2026-11-30): a bot's main chat
   and its further chats, then the closed ones, and "New chat" at the bottom. It takes the place of the entry for the
   earlier chats on the bot's page, so they are one tap away: a page on the phone, a panel over the chat on a tablet,
   a part of the column on wide screens (side.js, .app.chats-docked). */
import { el, node, state } from './core.js';
import { locale, t } from './i18n.js';
import { bot, conversation, conversationTitle, responsibleMachine } from './e2e.js';
import { activePane, layoutPanes } from './panes.js';
import { closeSideExcept, setPanelFoot } from './side.js';
import { chatStatus, backgroundOf } from './list.js';
import { isUnread } from './chat-features.js';
import { archivedOf } from './connection.js';
import { creatingChat, openChat, orderedChats, startConversation } from './chat.js';
import { ICONS, archiveConversation, deleteConversation } from './menus.js';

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
    const parts = [];
    if (shown.length) {
        parts.push(node('div', 'chats-list'));
        parts[0].append(...shown.map((cid) => row(cid, b, open)));
    }
    if (!shown.length && !closed.length) parts.push(node('p', 'chats-empty', t('chats.noHits')));
    if (closed.length) {
        parts.push(node('h3', 'chats-section', t('conversation.closed', { n: closed.length })));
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
            r.append(k, del);
            list.append(r);
        }
        parts.push(list);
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
