/* OpenFolk web app: open a chat in a pane, header, status line. */
import { renderTodoBar, renderTodoButton } from './todos.js';
import { missionsBack } from './missions.js';
import { t } from './i18n.js';
import { $, el, node, state, closest, TAB_ORDER_KEY, storage } from './core.js';
import { activePane, closeSettings, layoutPanes, paneFor, panes, savePanes, setActivePane } from './panes.js';
import { bot, conversationTitle, fillAvatar, group, isConversation, isGroup, isPerson, modelOf, modelsOfChat, person, responsibleMachine, send, senderName, upper, clockTime } from './e2e.js';
import { backgroundOf, backgroundText, chatStatus, closeChatSearch, latest, renderChatList, revealInList } from './list.js';
import { renderMembers } from './machines.js';
import { closeMention, isUnread, markSeen, renderHistory, renderReadDots, renderPinned, setReply } from './chat-features.js';
import { rec, renderUploads, stopRecording } from './voice.js';
import { closeGitPage, fillContextRing, gitPageFromChat, machineHosts, modelDisplay, renderInfoChat, gitCountOf, gitCountLabel } from './menus.js';
import { allChats, conversationsOf, isBlocked } from './connection.js';
import { composerButtons, draftOf, loadDraft, saveDraft } from './queue.js';
import { hasPending } from './outbox.js';
import { confirmDialog } from './dialogs.js';
import { filesOpenFor, leaveFilePage } from './files.js';
import { renderSideButton, syncSide } from './side.js';
import { chatsChanged } from './chats.js';

/** @typedef {import('./panes.js').Pane} Pane */

// ================================================================ Chat

/**
 * Opens a chat. If a pane shows it already, that pane comes to the front; otherwise it opens in `target` (default:
 * the active pane), replacing what was there.
 * jumpTo: from the search; after loading jump to this message (fetching more history for it).
 * searchWord: from the search across all chats; marked in the chat until another chat or the chat search opens.
 * @param {string} id
 * @param {string} [jumpTo]
 * @param {string} [searchWord]
 * @param {Pane} [target]
 */
export function openChat(id, jumpTo, searchWord, target) {
    // The settings give way to the chat: on wide screens they take the chat's room
    if (!el.settings.hidden) closeSettings();
    const open = paneFor(id);
    if (open && !jumpTo) {
        setActivePane(open);
        leaveFilePage();
        el.gitPage.hidden = true;
        paneActivated();
        return;
    }
    const p = open || target || activePane();
    setActivePane(p);
    // A voice message belongs to the chat it was started in
    if (rec.pane === p && p.chatId !== id) stopRecording(false);
    p.jumpTo = jumpTo || null;
    // What was typed stays with the chat it was typed in; this chat brings its own draft, or an empty field
    const switching = p.chatId !== id;
    const left = p.chatId;
    if (switching) saveDraft(p);
    p.chatId = id;
    if (switching) loadDraft(p);
    if (switching) dropIfEmpty(left);
    leaveFilePage();
    el.gitPage.hidden = true;
    p.uploads = [];
    renderUploads(p);
    renderChatHeader(p);
    renderMembers(p);
    closeMention(p);
    p.queueOpen = false;
    p.el.queue.hidden = true;
    p.fxIndex = 0;
    el.messageMenu.hidden = true;
    renderPinned(p);
    renderTodoBar(p);
    setReply(p, null);
    closeChatSearch(p);
    p.globalSearch = searchWord && jumpTo ? { word: searchWord, target: jumpTo } : null;
    p.el.messages.innerHTML = '';
    p.rendered = { id: null, snapshot: '' };
    if (state.live[id]) for (const l of Object.values(state.live[id])) { l.wrap = null; l.bubble = null; l.rows = new Map(); }
    if (state.history[id]) renderHistory(p, []);
    markSeen(id);
    loadingBar(p, true);
    send(jumpTo ? { type: 'history', chatId: id, limit: 5000 } : { type: 'history', chatId: id });
    layoutPanes();
    savePanes();
    paneActivated();
}

// The chats opened one after the other, for back and forward (Ctrl+[ and Ctrl+]), like a browser's history
const visited = { list: /** @type {string[]} */ ([]), at: -1, stepping: false };

function noteVisited(id) {
    if (!id || visited.stepping || visited.list[visited.at] === id) return;
    visited.list.splice(visited.at + 1, Infinity, id);
    if (visited.list.length > 100) visited.list.shift();
    visited.at = visited.list.length - 1;
}

/** Back (-1) or forward (+1) through the chats opened before, skipping deleted ones; false at either end. */
export function stepVisited(step) {
    let i = visited.at + step;
    while (i >= 0 && i < visited.list.length && !allChats().includes(visited.list[i])) i += step;
    if (i < 0 || i >= visited.list.length) return false;
    visited.at = i;
    visited.stepping = true;
    try { openChat(visited.list[i]); } finally { visited.stepping = false; }
    return true;
}

/** After the pane's chat changed: the list marks it, the address names it, the column next to it follows. */
export function paneActivated() {
    layoutPanes();
    syncSide();
    renderChatList();
    const id = activePane().chatId;
    revealInList(id);
    noteVisited(id);
    try { history.replaceState(null, '', id ? '?chat=' + encodeURIComponent(id) : location.pathname); } catch { /* ignore */ }
}

/**
 * Stops the background tasks of a chat (shells, subagents a bot left running) after asking: each machine gets the ids
 * it reported. Its next background frame takes them off the line.
 */
export async function stopBackground(chatId) {
    const tasks = backgroundOf(chatId);
    if (!tasks.length) return;
    const what = tasks.length > 1 ? t('chat.stopTasksMany', { n: tasks.length }) : t('chat.stopTasksOne', { what: tasks[0].description || t('background.taskRunning') });
    if (!(await confirmDialog(what))) return;
    for (const [machine, perSession] of Object.entries(state.backgroundPerMachine)) {
        const ids = (perSession[chatId] || []).map((x) => x.id).filter(Boolean);
        if (ids.length) send({ type: 'task_stop', chatId, taskIds: ids }, machine === '?' ? undefined : machine);
    }
}

/** Every pane with a chat: header, sleep hint, send button, status line. */
export function renderHeaders() {
    for (const p of panes) if (p.chatId) renderChatHeader(p);
    renderInfoChat();
}

// Status line as in the Claude Code terminal: while a chat is working, a pulsing star,
// a random word (changes every few seconds) and the time since the start.
// Only characters without an emoji variant: ✳ (U+2733) is shown as a colorful emoji on iOS
const STAR_PHASES = ['·', '✢', '✶', '✻', '✽', '✻', '✶', '✢'];
const work = { timer: null, since: {}, word: '', wordSince: 0, phase: 0 };
/** Panes whose chat is running right now; one timer ticks them all and stops when there is none. */
const runningPanes = new Set();

function renderWorking() {
    // remember the start time per chat while it works (also when it is not open)
    for (const c of Object.keys(work.since)) if (chatStatus(c).state !== 'thinking') delete work.since[c];
    runningPanes.clear();
    for (const p of panes) if (renderWorkingIn(p)) runningPanes.add(p);
    if (!runningPanes.size) {
        clearInterval(work.timer);
        work.timer = null;
        return;
    }
    if (!work.timer) work.timer = setInterval(workingTick, 120);
    workingTick();
}

/** @param {Pane} p @returns {boolean} whether the line animates */
function renderWorkingIn(p) {
    const id = p.chatId;
    const st = id ? chatStatus(id).state : 'idle';
    // "waiting" (approval or question open) counts as running in the list, but here the bot waits for you:
    // then without animation, but with stop
    const waiting = st === 'waiting' || (st === 'thinking' && state.states[id] === 'waiting');
    const running = st === 'thinking' && !waiting;
    // Nothing runs in the foreground, but a background agent: calm line without animation and without stop
    const behind = !running && !waiting ? backgroundOf(id) : [];
    p.el.working.hidden = !running && !waiting && !behind.length;
    p.el.working.classList.toggle('waiting', waiting);
    p.el.working.classList.toggle('background', behind.length > 0);
    p.el.btnStopTasks.hidden = !behind.length;
    if (!running) {
        p.el.workingStar.textContent = '';
        p.el.workingText.textContent = waiting ? t('status.waitingForYouLine') : behind.length ? backgroundText(behind) : '';
        return false;
    }
    if (!work.since[id]) work.since[id] = Date.now();
    return true;
}

function workingTick() {
    const now = Date.now();
    if (!work.word || now - work.wordSince > 3500) {
        const words = t('working.words').split('|');
        let w;
        do w = words[Math.floor(Math.random() * words.length)]; while (w === work.word && words.length > 1);
        work.word = w;
        work.wordSince = now;
    }
    work.phase = (work.phase + 1) % STAR_PHASES.length;
    for (const p of runningPanes) {
        p.el.workingStar.textContent = STAR_PHASES[work.phase];
        const s = Math.round((now - (work.since[p.chatId] || now)) / 1000);
        p.el.workingText.innerHTML = '';
        p.el.workingText.append(`${work.word} … `, node('span', 'duration', `(${s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s'})`));
    }
}

/** Running bar at the top of the chat until the history arrives from the machine (gone after 15 s at the latest). */
export function loadingBar(p, on) {
    clearTimeout(p.loadingTimer);
    p.el.loadingBar.hidden = !on;
    if (on) p.loadingTimer = setTimeout(() => { p.el.loadingBar.hidden = true; }, 15000);
}

/** Closes the chat: the empty page shows (phone: the list). */
export function closeChat(p = activePane()) {
    const left = p.chatId;
    markSeen(p.chatId);
    if (rec.pane === p) stopRecording(false);
    loadingBar(p, false);
    saveDraft(p);
    p.chatId = null;
    loadDraft(p);
    savePanes();
    renderWorking();
    paneActivated();
    dropIfEmpty(left);
}

/**
 * A conversation left without a word in it ("+" tapped, then back): it goes, it would only stay in the list as an empty
 * row. Only when its machine has said it is empty, nothing is typed, sent or running, and no other pane shows it.
 */
function dropIfEmpty(id) {
    if (!id || !isConversation(id) || paneFor(id)) return;
    const b = bot(id);
    const machine = b ? responsibleMachine(b) : null;
    if (!machine || !Array.isArray(state.history[id]) || state.history[id].length || state.lastTs[id]) return;
    if (draftOf(id).trim() || hasPending(id) || chatStatus(id).state !== 'idle' || backgroundOf(id).length) return;
    send({ type: 'conversation_delete', chatId: id }, machine);
}

/**
 * Phone: swiping to the right closes the chat like the back button. The chat follows the finger;
 * from a third of the width (or with momentum) it closes, otherwise it springs back.
 * Not in fields and horizontally scrollable blocks (code, tables), there the gesture belongs to the content.
 */
export function setupSwipeBack() {
    const chat = $('chat');
    swipeBack(chat, {
        allowed: (ev) => (!!activePane().chatId || !el.gitPage.hidden) && !closest(ev, 'textarea, input, select, pre, table, .mention, .members, .attachments, .queue-list'),
        // the list lies underneath, unless the git page goes back to its chat
        moving: (on) => el.app.classList.toggle('swiping', on && !gitPageFromChat()),
        close: () => {
            if (missionsBack()) return;
            if (!el.gitPage.hidden) closeGitPage();
            else closeChat();
        },
    });
}

/**
 * Phone gesture "swipe to the right = back" on `area`; `moved` (default: the area) follows the finger.
 * `close` runs once it slid out, `moving` brackets the gesture (e.g. to show what lies underneath).
 * @param {HTMLElement} area
 * @param {{ allowed: (ev: TouchEvent) => boolean, close: () => void, moving?: (on: boolean) => void, moved?: () => HTMLElement }} o
 */
export function swipeBack(area, o) {
    let g = null;
    const moved = () => (o.moved ? o.moved() : area);
    const reset = (m) => {
        m.style.transition = '';
        m.style.transform = '';
        o.moving?.(false);
    };
    area.addEventListener('touchstart', (ev) => {
        g = null;
        if (window.innerWidth > 760 || ev.touches.length !== 1 || !o.allowed(ev)) return;
        const touch = ev.touches[0];
        g = { x: touch.clientX, y: touch.clientY, dx: 0, trail: [], horizontal: null, m: moved() };
    }, { passive: true });
    area.addEventListener('touchmove', (ev) => {
        if (!g) return;
        const touch = ev.touches[0];
        const dx = touch.clientX - g.x;
        const dy = touch.clientY - g.y;
        if (g.horizontal === null) {
            if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
            g.horizontal = dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.5;
            if (!g.horizontal) { g = null; return; }
            g.m.style.transition = 'none';
            o.moving?.(true);
        }
        g.dx = Math.max(0, dx);
        g.trail.push({ dx: g.dx, t: Date.now() });
        if (g.trail.length > 8) g.trail.shift();
        g.m.style.transform = `translateX(${g.dx}px)`;
    }, { passive: true });
    const end = () => {
        if (!g || !g.horizontal) { g = null; return; }
        // momentum: speed of the last 100 ms, not since the start of the touch
        const now = Date.now();
        const old = g.trail.find((p) => now - p.t <= 100) || g.trail[g.trail.length - 1];
        const fling = g.dx > 40 && old && (g.dx - old.dx) / Math.max(16, now - old.t) > 0.4;
        const close = fling || g.dx > window.innerWidth / 3;
        const m = g.m;
        g = null;
        m.style.transition = 'transform .18s ease-out';
        m.style.transform = close ? 'translateX(100%)' : 'translateX(0)';
        setTimeout(() => {
            if (close) o.close();
            reset(m);
        }, 180);
    };
    area.addEventListener('touchend', end);
    area.addEventListener('touchcancel', end);
}

/** @param {Pane} p */
/**
 * The tabs above a bot's chat: its main chat, then its conversations ordered like the chat list, and "+" for a new
 * one. Only for a bot with conversations; a dot for something running or unread in a tab that is not open.
 * @param {import('./panes.js').Pane} p
 */
/** A new conversation asked of the machine: its tab shows at once, until conversation_created opens it. */
const creating = { botId: '', known: /** @type {string[]} */ ([]), timer: /** @type {any} */ (null) };

/** Starts a new conversation with the bot: the tab "New conversation …" right away, the machine makes it. */
export function startConversation(b) {
    if (!b) return;
    send({ type: 'conversation_new', botId: b.id }, responsibleMachine(b) || undefined);
    creating.botId = b.id;
    creating.known = conversationsOf(b);
    clearTimeout(creating.timer);
    // a machine that does not answer: the waiting tab goes again
    creating.timer = setTimeout(conversationCreated, 15000);
    for (const p of panes) if (p.chatId && bot(p.chatId)?.id === b.id) renderConversationTabs(p);
}

/** The machine made it (or never answered): no waiting tab any more. */
export function conversationCreated() {
    const botId = creating.botId;
    creating.botId = '';
    clearTimeout(creating.timer);
    for (const p of panes) if (botId && p.chatId && bot(p.chatId)?.id === botId) renderConversationTabs(p);
}

/**
 * The bot list came: a chat of the bot being asked for that was not there before is the new one. It opens at once in
 * place of the waiting tab; conversation_created, which the machine sends after sharing it with the other machines,
 * would otherwise leave both tabs side by side until it comes (wish of the user, 2026-12-01).
 */
export function openCreatedChat() {
    const b = creating.botId ? bot(creating.botId) : null;
    const made = b ? conversationsOf(b).find((cid) => !creating.known.includes(cid)) : null;
    if (!made) return;
    conversationCreated();
    openChat(made);
}

/**
 * A bot's open further chats in the order of the list: working or waiting first, then finished with something unread,
 * then the rest, each newest message first (the tabs above the chat and the panel "Chats" of the column).
 */
export function orderedChats(b) {
    const rank = (cid) => {
        const st = chatStatus(cid).state;
        return st === 'thinking' || st === 'waiting' || backgroundOf(cid).length ? 0 : isUnread(cid) ? 1 : 2;
    };
    return conversationsOf(b).map((cid, i) => ({ cid, i, r: rank(cid), ts: latest(cid) }))
        .sort((x, y) => x.r - y.r || y.ts.localeCompare(x.ts) || x.i - y.i).map((x) => x.cid);
}

/**
 * The switch of read and unread that a mouse finds on hover next to a chat's x, in its tab and its row of the list: the
 * light dot marks it unread, the orange one read (wish of the user, 2026-12-01). @returns {HTMLElement}
 */
export function readToggle(chatId, cls) {
    const unread = isUnread(chatId);
    const k = node('span', cls + ' read-toggle');
    k.dataset.read = chatId;
    k.setAttribute('role', 'button');
    k.title = t(unread ? 'list.markRead' : 'list.markUnread');
    k.setAttribute('aria-label', k.title);
    k.appendChild(node('i', 'dot ' + (unread ? 'new' : 'read')));
    return k;
}

/** A mouse: the tabs can be dragged (a finger keeps its long press for renaming). */
const FINE = window.matchMedia('(pointer: fine)');
const TAB_DRAG = 'application/x-openfolk-tab';

function loadTabOrder() {
    try {
        const o = JSON.parse(storage.get(TAB_ORDER_KEY) || '{}');
        return o && typeof o === 'object' ? o : {};
    } catch {
        return {};
    }
}

/**
 * The order of a bot's further chats in its tabs: the one the user dragged them into on this device (wish of the user,
 * 2026-12-01), chats that came later behind them; never dragged, the order of the list (orderedChats).
 */
function tabOrder(b) {
    const chosen = loadTabOrder()[b.id];
    const auto = orderedChats(b);
    if (!Array.isArray(chosen) || !chosen.length) return auto;
    const kept = chosen.filter((cid) => auto.includes(cid));
    return [...kept, ...auto.filter((cid) => !kept.includes(cid))];
}

/** start.js: dragging a tab of a further chat onto another one puts it before or after that one. */
export function setupTabDrag() {
    let dragged = '';
    const target = (ev) => /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('.conv-tab[data-chat]') : null);
    const after = (ev, k) => { const r = k.getBoundingClientRect(); return ev.clientX > r.left + r.width / 2; };
    const clear = () => { for (const k of document.querySelectorAll('.conv-tab.drop-before, .conv-tab.drop-after')) k.classList.remove('drop-before', 'drop-after'); };
    el.panes.addEventListener('dragstart', (ev) => {
        const k = target(ev);
        if (!k || !k.draggable) return;
        dragged = k.dataset.chat || '';
        ev.dataTransfer?.setData(TAB_DRAG, dragged);
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
    });
    el.panes.addEventListener('dragover', (ev) => {
        const k = target(ev);
        if (!dragged || !k || !k.draggable || k.dataset.chat === dragged || bot(k.dataset.chat || '')?.id !== bot(dragged)?.id) return;
        ev.preventDefault();
        clear();
        k.classList.add(after(ev, k) ? 'drop-after' : 'drop-before');
    });
    el.panes.addEventListener('dragleave', (ev) => { if (target(ev)) clear(); });
    el.panes.addEventListener('drop', (ev) => {
        const k = target(ev);
        const b = dragged ? bot(dragged) : null;
        if (!k || !b || !k.classList.contains('drop-before') && !k.classList.contains('drop-after')) { clear(); return; }
        ev.preventDefault();
        const order = tabOrder(b).filter((cid) => cid !== dragged);
        const at = order.indexOf(k.dataset.chat || '') + (k.classList.contains('drop-after') ? 1 : 0);
        order.splice(at, 0, dragged);
        const all = loadTabOrder();
        all[b.id] = order;
        storage.set(TAB_ORDER_KEY, JSON.stringify(all));
        clear();
        for (const p of panes) if (p.chatId && bot(p.chatId)?.id === b.id) renderConversationTabs(p);
    });
    el.panes.addEventListener('dragend', () => { dragged = ''; clear(); });
}

/** Whether a new chat of this bot was asked for and is not made yet. */
export const creatingChat = (b) => Boolean(b) && creating.botId === b.id;

export function renderConversationTabs(p) {
    chatsChanged();
    // a tab's name being edited in place (desktop, start.js) keeps its field until Enter, Escape or leaving it
    if (p.el.convTabs.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT') return;
    const id = p.chatId;
    const b = id && !isGroup(id) && !isPerson(id) ? bot(id) : null;
    const waiting = Boolean(b) && creating.botId === b.id;
    // a bot's chat always has its tabs, the main chat alone too: "+" for a new one is always in sight (wish of the user,
    // 2026-11-30); groups and people have none
    p.el.convTabs.hidden = !b;
    if (!b) {
        p.el.convTabs.replaceChildren();
        return;
    }
    const tabs = [b.id, ...tabOrder(b)].map((cid) => {
        const on = cid === id && !waiting;
        // the name in an element of its own: the tab has a fixed width, a long name is cut there
        const k = node('button', 'conv-tab' + (on ? ' on' : ''));
        k.appendChild(node('span', 'conv-label', cid === b.id ? t('chat.tabMain') : conversationTitle(cid)));
        k.title = k.textContent || '';
        k.type = 'button';
        k.dataset.chat = cid;
        k.setAttribute('role', 'tab');
        k.setAttribute('aria-selected', String(on));
        // one dot at the top right of the name (wish of the user, 2026-12-02: never several): working or waiting where the
        // tab is not open, else unread, else (with a mouse, on hover) the light dot of a read chat; a click switches read
        // and unread
        const st = chatStatus(cid).state;
        const busy = cid !== id && (st === 'thinking' || st === 'waiting' || backgroundOf(cid).length);
        const dot = readToggle(cid, 'conv-dot');
        if (busy) /** @type {HTMLElement} */ (dot.firstElementChild).className = 'dot ' + (st === 'waiting' ? 'waiting' : 'thinking');
        dot.classList.toggle('quiet', !busy && !isUnread(cid));
        k.firstElementChild?.after(dot);
        // a further chat moves with the mouse; the main chat stays first
        if (cid !== b.id && FINE.matches) k.draggable = true;
        // with a mouse, on hover: the x that closes a conversation (it goes to the archive, from where it comes back); the
        // main chat stays
        const tools = node('span', 'conv-tools');
        if (cid !== b.id) {
            const x = node('span', 'conv-close');
            x.dataset.close = cid;
            x.setAttribute('role', 'button');
            x.title = t('conversation.close');
            x.setAttribute('aria-label', t('conversation.close'));
            x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
            tools.appendChild(x);
        }
        if (tools.firstChild) k.appendChild(tools);
        return k;
    });
    // asked for, not made yet: a tab of its own right away, marked as the open one
    if (waiting) {
        const k = node('button', 'conv-tab on pending');
        k.appendChild(node('span', 'conv-label', t('conversation.creating')));
        k.type = 'button';
        k.disabled = true;
        k.setAttribute('role', 'tab');
        k.setAttribute('aria-selected', 'true');
        tabs.push(k);
    }
    const add = node('button', 'conv-tab conv-new', '+');
    add.type = 'button';
    add.title = t('conversation.new');
    add.setAttribute('aria-label', add.title);
    add.disabled = !responsibleMachine(b) || waiting;
    add.dataset.new = b.id;
    p.el.convTabs.setAttribute('role', 'tablist');
    p.el.convTabs.replaceChildren(...tabs, add);
    const on = /** @type {HTMLElement | null} */ (p.el.convTabs.querySelector('.on'));
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** What a bot did last in a chat, kept for the line under its name once it is done (wish of the user, 2026-12-01). */
const lastActivity = new Map();

/**
 * The line under a bot's name when it does nothing: done, when, and the last thing it did where this device saw it
 * working; nothing in a chat without a message yet.
 */
function doneLine(chatId) {
    const ts = state.lastTs[chatId];
    if (!ts) return '';
    const what = lastActivity.get(chatId);
    return what ? t('chat.doneLast', { time: clockTime(ts), what }) : t('chat.done', { time: clockTime(ts) });
}

export function renderChatHeader(p) {
    const id = p.chatId;
    renderConversationTabs(p);
    renderReadDots();
    // the points "for you to do" belong to the account: the same icon and number in every header
    renderTodoButton(p.el.chatTodos);
    if (isPerson(id)) {
        renderPersonHeader(p);
        return;
    }
    const g = isGroup(id) ? group(id) : null;
    const b = g ? null : bot(id);
    if (!g && !b) return;
    fillAvatar(p.el.chatAvatar, g || b, id, true);
    // the bot's name and role in every chat of it, a conversation too: the tabs below name the conversation (wish of
    // the user, 2026-11-29)
    p.el.chatName.textContent = (g || b).name;
    if (b && (b.area || b.role)) p.el.chatName.appendChild(node('small', '', ' · ' + (b.area || b.role)));
    const { state: st, activity } = chatStatus(id);
    const behind = backgroundOf(id);
    // how full the context is: a ring next to the composer's plus, no longer in the header (wish of the user, 2026-12-02)
    if (b) fillContextRing(p.el.contextRing, id);
    else p.el.contextRing.hidden = true;
    if (st === 'thinking' && activity) lastActivity.set(id, activity);
    p.el.chatSub.textContent = st === 'waiting' ? t('status.waitingForYou')
        : st === 'thinking' ? activity
            : behind.length ? backgroundText(behind)
            : g ? g.members.map((m) => senderName(m)).join(', ') : doneLine(id);
    p.el.chatSub.classList.remove('with-gauge');
    p.el.chatSettings.hidden = false;
    p.el.chatSettings.title = p.el.chatSettings.ariaLabel = t(g ? 'header.groupSettings' : 'header.botSettings');
    // the folder tree: bots only, and the button shows whether this bot's tree is open
    p.el.chatFiles.hidden = !b;
    p.el.chatFiles.setAttribute('aria-pressed', String(Boolean(b) && filesOpenFor(id)));
    // the model sits in the composer, as in the chat apps
    p.el.chatModel.hidden = !b;
    // the chip without the version, to save room; the open switch names it in full (wish of the user, 2026-12-02)
    if (b) {
        p.el.chatModel.textContent = modelDisplay(modelOf(id), modelsOfChat(id));
        p.el.chatModel.title = `${modelDisplay(modelOf(id), modelsOfChat(id), true)} · ${t('header.switchModel')}`;
    }
    // the machine next to it, only where there is more than one to choose
    p.el.chatMachine.hidden = !b || machineHosts(b).length < 2;
    if (!p.el.chatMachine.hidden) p.el.chatMachine.textContent = upper(b.machine || responsibleMachine(b) || '');
    // open changes of the bot's repos: always the icon for a bot, their number as a badge like the tasks'
    const git = b ? gitCountOf(b) : { count: 0, files: 0, restart: false, repos: 0 };
    p.el.chatGit.hidden = !b;
    const gitBadge = /** @type {HTMLElement} */ (p.el.chatGit.querySelector('.badge'));
    gitBadge.textContent = String(git.count);
    gitBadge.hidden = !git.count;
    p.el.chatGit.title = gitCountLabel(git);
    p.el.chatGit.setAttribute('aria-label', p.el.chatGit.title);
    p.el.chatGit.setAttribute('aria-pressed', String(Boolean(b) && !el.changes.hidden && state.changesBot === b.id));
    renderSideButton(p);
    p.el.btnStop.hidden = st !== 'thinking' && st !== 'waiting';
    setPlaceholder(p, g ? t('composer.placeholderGroup') : t('composer.placeholder'));
    renderSleepHint(p);
    updateSendAllowed();
    renderWorking();
}

/** A person chat: the name and that it is a person, nothing about models, machines or work. @param {Pane} p */
function renderPersonHeader(p) {
    const who = person(p.chatId);
    fillAvatar(p.el.chatAvatar, who, p.chatId);
    p.el.chatName.textContent = who.name;
    p.el.chatSub.textContent = who.gone ? t('people.unreachableShort') : isBlocked(p.chatId) ? t('people.blocked') : t('people.badge');
    p.el.chatModel.hidden = true;
    p.el.contextRing.hidden = true;
    p.el.chatGit.hidden = true;
    // a person has no settings page: their menu sits behind the name
    p.el.chatSettings.hidden = true;
    p.el.chatFiles.hidden = true;
    p.el.btnStop.hidden = true;
    p.el.btnStopTasks.hidden = true;
    setPlaceholder(p, t(isBlocked(p.chatId) ? 'people.blockedPlaceholder' : 'people.placeholder', { name: who.name }));
    renderSleepHint(p);
    updateSendAllowed();
}

/** The box's own placeholder; Claude's guess for the next message stands there instead while it has one (queue.js). */
function setPlaceholder(p, text) {
    p.el.text.dataset.plain = text;
    composerButtons(p);
}

/**
 * A backend's connection to the relay drops now and then and is back after a few seconds.
 * Meanwhile a machine that just disappeared still counts as awake for the sleep hint.
 */
export const BRIEFLY_GONE_MS = 20000;

function almostOnline() {
    const brief = Object.entries(state.goneSince).filter(([, ts]) => Date.now() - ts < BRIEFLY_GONE_MS).map(([r]) => r);
    return [...new Set([...state.online, ...brief])];
}

/** Which machine would have to be woken so the chat can answer (null = none needed). */
export function machineToWake(id) {
    if (!id) return null;
    const online = almostOnline();
    if (isGroup(id)) return online.length ? null : (preferredMachine() || '?');
    const b = bot(id);
    if (!b || responsibleMachine(b, online)) return null;
    return b.machine || preferredMachine() || '?';
}

/** Any known machine to wake (from the wake status), preferably the first. */
function preferredMachine() {
    const hosts = state.machineStatus ? Object.keys(state.machineStatus.hosts || {}) : [];
    return hosts.sort()[0] || null;
}

/** @param {Pane} p */
function renderSleepHint(p) {
    // Before the first machine list after (re)connecting "online" is empty without any machine being off
    const host = state.onlineKnown ? machineToWake(p.chatId) : null;
    p.el.sleep.hidden = !host;
    if (!host) return;
    const b = bot(p.chatId);
    const who = b ? b.name : t('sleep.theGroup');
    const waking = state.waking[host];
    const configured = state.machineStatus && state.machineStatus.configured;
    p.el.sleepText.textContent = waking
        ? t('sleep.waking', { machine: upper(host), who })
        : host === '?' ? t('sleep.noMachine', { who }) : t('sleep.machineOff', { who, machine: upper(host) });
    p.el.sleepWake.hidden = !!waking || host === '?' || !configured;
    p.el.sleepWake.textContent = t('sleep.wake', { machine: upper(host) });
    p.el.sleepWake.dataset.host = host;
}

/** Send buttons of all panes: only with a connection and an awake machine for the chat. */
export function updateSendAllowed() {
    for (const p of panes) p.el.btnSend.disabled = !state.agentOnline || !!machineToWake(p.chatId) || (isPerson(p.chatId) && (!!person(p.chatId).gone || isBlocked(p.chatId)));
}
