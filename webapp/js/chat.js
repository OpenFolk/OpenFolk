/* OpenFolk web app: open a chat in a pane, header, status line. */
import { renderTodoBar, renderTodoButton } from './todos.js';
import { missionsBack } from './missions.js';
import { marketBack } from './market.js';
import { t } from './i18n.js';
import { $, el, node, state, closest, SPLIT_TABS_KEY, TAB_ORDER_KEY, storage } from './core.js';
import { MAX_PANES, activePane, canSplit, closeSettings, createPane, layoutPanes, paneFor, paneOf, panes, removePane, savePanes, setActivePane } from './panes.js';
import { watchJumpMarks } from './jump-marks.js';
import { askHistory, bot, conversationTitle, fillAvatar, group, isConversation, isGroup, isPerson, isRemotePerson, modelOf, modelsOfChat, person, planOf, effortInfo, thriftyOf, responsibleMachine, send, senderName, upper, clockTime, machineOfChat, chatHomeOf, botAt, botPlace } from './e2e.js';
import { backgroundOf, backgroundText, backgroundTitle, chatStatus, closeChatSearch, latest, renderChatList, revealInList, showsUnread } from './list.js';
import { renderMembers } from './machines.js';
import { closeMention, isFlagged, isUnread, keepPlace, markSeen, renderHistory, renderReadDots, renderPinned, setReply } from './chat-features.js';
import { keepRecording, rec, renderUploads } from './voice.js';
import { hasKept, renderKept } from './kept-recordings.js';
import { ICONS, canMoveChat, chooseMachine, closeGitPage, engineOfModel, fillContextRing, gitPageFromChat, machineHosts, modelDisplay, moveChat, renderInfoChat, gitCountOf, gitCountLabel } from './menus.js';
import { allChats, conversationsOf, isBlocked } from './connection.js';
import { composerButtons, draftOf, loadDraft, saveDraft } from './queue.js';
import { hasPending } from './outbox.js';
import { composerState, contactOf, requestActions, requestNext } from './contacts.js';
import { confirmDialog } from './dialogs.js';
import { fileShownIn, fileTabsOf, filesOpenFor, leaveFilePage } from './files.js';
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
        followOpenTab(open);
        // a file shown in the other side of a split stays there
        if (fileShownIn(open)) leaveFilePage();
        el.gitPage.hidden = true;
        paneActivated();
        return;
    }
    const p = open || target || sidePane(id) || activePane();
    // a split shows one bot's chats (wish of the user, 2026-12-16): another bot, a group or a person ends it
    const other = panes.length > 1 ? panes.find((x) => x !== p) : null;
    if (other && paneBot(other) && paneBot(other)?.id !== (botOfChat(id)?.id ?? '-')) closeSplit(other);
    else assignTab(id, p);
    setActivePane(p);
    // A voice message belongs to the chat it was started in: it waits there
    if (rec.pane === p && p.chatId !== id) void keepRecording();
    p.jumpTo = jumpTo || null;
    // What was typed stays with the chat it was typed in; this chat brings its own draft, or an empty field
    const switching = p.chatId !== id;
    const left = p.chatId;
    if (switching) saveDraft(p);
    if (switching) keepPlace(p);
    // so do the attachments not sent yet (#94)
    if (switching) keepUploads(p);
    p.chatId = id;
    p.emptyOf = null;
    if (switching) loadDraft(p);
    if (switching) {
        p.uploads = pendingUploads.get(id) ?? [];
        pendingUploads.delete(id);
    }
    if (switching) dropIfEmpty(left);
    if (fileShownIn(p) || !panes.some((x) => fileShownIn(x))) leaveFilePage();
    el.gitPage.hidden = true;
    renderUploads(p);
    renderKept(p);
    renderChatHeader(p);
    renderMembers(p);
    closeMention(p);
    p.queueOpen = false;
    p.jobsOpen = false;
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
    // shown from memory already: refreshed quietly, the bar is for a chat with nothing to show yet (#127)
    loadingBar(p, Boolean(jumpTo) || !state.historyLoaded.has(id));
    askHistory(id, jumpTo ? 5000 : undefined);
    layoutPanes();
    savePanes();
    paneActivated();
}

/**
 * "Split" in a tab's menu (wish of the user, 2026-12-10, like VS Code): the chat goes into the other pane next to `from`,
 * which is made where there is none yet. A chat shows in one pane only: when it was the one open in `from`, that pane
 * moves on to another chat of the bot (its main chat, else its first further one); without one the chat just moves.
 * @param {string} id @param {Pane} from
 */
export function splitChat(id, from, restore = false) {
    if (!canSplit() || !botOfChat(id)) return;
    // too few tabs for two sides (wish of the user, 2026-12-21): the chat stays, the other side opens empty for a tab
    // dragged there
    if (panes.length < 2 && !restore && from.chatId === id && !sideAlternative(from, id)) {
        openEmptySide(from);
        return;
    }
    let other = panes.find((x) => x !== from);
    if (!other && panes.length < MAX_PANES) {
        // a new split starts with every tab on the left, the one split off goes right; a reload keeps the sides
        if (!restore) clearSides();
        other = createPane();
        watchJumpMarks(other);
    }
    if (!other) return;
    if (from.chatId === id) {
        const alt = sideAlternative(from, id);
        if (alt) openChat(alt, undefined, undefined, from);
        else {
            saveDraft(from);
            keepUploads(from);
            from.chatId = null;
        }
    }
    openChat(id, undefined, undefined, other);
    // a pane left without a chat goes: the split becomes one chat again
    if (!from.chatId) closeSplit(from);
}

/**
 * files.js too: the other side of the split next to `from`; where there is none yet it is made, empty, waiting for a tab
 * of the bot of `from` (dragged there, a file moved there, "+" there). Null where there is no room.
 * @param {Pane} from
 */
export function openEmptySide(from) {
    const b = paneBot(from);
    if (!b || !canSplit()) return null;
    let other = panes.find((x) => x !== from);
    if (!other) {
        if (panes.length >= MAX_PANES) return null;
        clearSides();
        other = createPane();
        watchJumpMarks(other);
        other.emptyOf = b.id;
    }
    for (const x of panes) renderConversationTabs(x);
    savePanes();
    paneActivated();
    return other;
}

/**
 * "Close the split" in a tab's menu and the x in a pane's head: the pane goes, the other one stays with its chat; next
 * to an empty side it is the empty side that goes.
 * @param {Pane} p
 */
export function endSplit(p) {
    const other = panes.find((x) => x !== p);
    closeSplit(other && !other.chatId && p.chatId ? other : p);
}

/** This pane goes, the other one stays with its chat. @param {Pane} p */
export function closeSplit(p) {
    if (panes.length < 2) return;
    clearSides();
    if (p.chatId) saveDraft(p);
    if (rec.pane === p) void keepRecording();
    // the file page stands in the pane that goes: back to where it waits first
    if (fileShownIn(p)) leaveFilePage();
    removePane(p);
    savePanes();
    paneActivated();
}

// ---- The two sides of a split (wish of the user, 2026-12-16): a split shows the chats of one bot only, and each of its
// tabs stands in one of the two rows, the left pane's or the right one's, never in both. A tab goes to the side where its
// chat opens; dragging it into the other row (or "To the other side" in its menu) moves it. Kept on this device as the
// keys of the right side (chat ids, "file:<path>" for a file); everything else stands left.
const rightTabs = new Set(loadSides());

function loadSides() {
    try {
        const list = JSON.parse(storage.get(SPLIT_TABS_KEY) || '[]');
        return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
    } catch {
        return [];
    }
}

function clearSides() {
    rightTabs.clear();
    storage.set(SPLIT_TABS_KEY, '[]');
}

/** The bot of a chat; null for a group or a person. */
const botOfChat = (id) => (id && !isGroup(id) && !isPerson(id) ? bot(id) : null);

/** files.js too: the bot whose tabs a pane shows, the one an empty side waits for included; null for a group or a person. */
export const paneBot = (p) => botOfChat(p.chatId) || (!p.chatId && p.emptyOf ? bot(p.emptyOf) : null);

/** The bot whose chats stand in two panes side by side right now; null without a split or where it has no room. */
export function splitBot() {
    if (panes.length < 2 || !canSplit()) return null;
    const [a, b] = panes.map(paneBot);
    return a && b && a.id === b.id ? a : null;
}

/** Whether the tab `key` (a chat id, "file:<path>") stands in the row of `p`; without a split every tab does. */
export function tabInRow(p, key) {
    return !splitBot() || (panes.indexOf(p) === 1) === rightTabs.has(key);
}

/** files.js too: the tab `key` goes to the side of `p` (a chat or file opened there); the rows follow. */
export function assignTab(key, p) {
    if (panes.length < 2) return;
    const right = panes.indexOf(p) === 1;
    if (right === rightTabs.has(key)) return;
    if (right) rightTabs.add(key);
    else rightTabs.delete(key);
    storage.set(SPLIT_TABS_KEY, JSON.stringify([...rightTabs]));
    for (const x of panes) if (x !== p) renderConversationTabs(x);
}

/** The pane of the side a chat of the split's bot stands on, for opening it without a pane named (list, search). */
function sidePane(id) {
    const b = splitBot();
    if (!b || botOfChat(id)?.id !== b.id || panes.some((x) => !x.chatId)) return null;
    return panes[rightTabs.has(id) ? 1 : 0];
}

/** menus.js too: another chat of the bot on the side of `p` that no pane shows, to take the place of `except`; else ''. */
export function sideAlternative(p, except) {
    const b = botOfChat(p.chatId || except);
    if (!b) return '';
    const right = panes.length > 1 && panes.indexOf(p) === 1;
    return [b.id, ...tabOrder(b)].find((cid) => cid !== except && !paneFor(cid) && (panes.length < 2 || rightTabs.has(cid) === right)) || '';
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

// Status line as in the Claude Code terminal: while a chat is working, a pulsing star (a strip of its phases that CSS
// moves on), a random word (changes every few seconds) and the time since the start.
// Only characters without an emoji variant: ✳ (U+2733) is shown as a colorful emoji on iOS
const STAR_PHASES = ['·', '✢', '✶', '✻', '✽', '✻', '✶', '✢'];
const work = { timer: null, since: {}, word: '', wordSince: 0 };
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
    if (!work.timer) work.timer = setInterval(workingTick, 250);
    workingTick();
}

/** Chats whose line of a background task shows the whole description (tapped open). */
const expandedTasks = new Set();

/** A tap on the shortened line of a background task: the whole of it, a second tap short again. @param {Pane} p */
export function toggleTaskLine(p) {
    if (!p.chatId || !p.el.workingText.classList.contains('expandable')) return;
    if (expandedTasks.has(p.chatId)) expandedTasks.delete(p.chatId);
    else expandedTasks.add(p.chatId);
    renderWorkingIn(p);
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
    const behind = !running && !waiting && id && !isPerson(id) ? backgroundOf(id) : [];
    p.el.working.hidden = !running && !waiting && !behind.length;
    p.el.working.classList.toggle('waiting', waiting);
    p.el.working.classList.toggle('background', behind.length > 0);
    p.el.btnStopTasks.hidden = !behind.length;
    if (!running) {
        p.el.workingStar.textContent = '';
        // a shortened task: the whole of it on hover, and a tap shows it in the line (wish of the user, 2026-12-10)
        const short = behind.length ? backgroundText(behind) : '';
        const long = behind.length ? backgroundText(behind, true) : '';
        const more = Boolean(short) && long !== short;
        p.el.workingText.textContent = waiting ? t('status.waitingForYouLine') : more && expandedTasks.has(id) ? long : short;
        delete p.el.workingText.dataset.shown;
        p.el.workingText.title = !waiting && behind.length ? backgroundTitle(behind) : '';
        p.el.workingText.classList.toggle('expandable', !waiting && more);
        p.el.workingText.classList.toggle('expanded', !waiting && more && expandedTasks.has(id));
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
    for (const p of runningPanes) {
        if (!p.el.workingStar.firstElementChild) p.el.workingStar.replaceChildren(node('span', 'star-strip', STAR_PHASES.join('\n')));
        const s = Math.round((now - (work.since[p.chatId] || now)) / 1000);
        // the words change every few seconds, the time every second: the line (aria-live) is written only then, not on
        // every step of the star; rewriting it eight times a second repainted the pane and kept screen readers busy
        const duration = `(${s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s'})`;
        if (p.el.workingText.dataset.shown === work.word + duration && p.el.workingText.firstChild) continue;
        p.el.workingText.dataset.shown = work.word + duration;
        p.el.workingText.replaceChildren(`${work.word} … `, node('span', 'duration', duration));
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
    if (fileShownIn(p)) leaveFilePage();
    markSeen(p.chatId);
    if (rec.pane === p) void keepRecording();
    loadingBar(p, false);
    saveDraft(p);
    keepPlace(p);
    keepUploads(p);
    p.chatId = null;
    loadDraft(p);
    renderUploads(p);
    renderKept(p);
    savePanes();
    renderWorking();
    paneActivated();
    dropIfEmpty(left);
}

/**
 * A conversation left without a word in it ("+" tapped, then back): it goes, it would only stay in the list as an empty
 * row. Only when its machine has said it is empty, nothing is typed, sent or running, and no other pane shows it.
 */
/** Attachments of the composer not sent yet, per chat it was left with (#94): in memory only, like a pasted file itself */
const pendingUploads = new Map();

/** The pane's attachments stay with the chat it leaves; the pane starts without any. @param {Pane} p */
function keepUploads(p) {
    if (!p.chatId) return;
    if (p.uploads.length) pendingUploads.set(p.chatId, p.uploads);
    else pendingUploads.delete(p.chatId);
    p.uploads = [];
}

function dropIfEmpty(id) {
    if (!id || !isConversation(id) || paneFor(id)) return;
    const b = bot(id);
    const machine = b ? machineOfChat(id) : null;
    if (!b || !(b.conversations || []).some((c) => `${b.id}~${c.id}` === id)) return;
    if (!machine || !Array.isArray(state.history[id]) || state.history[id].length || state.lastTs[id]) return;
    if ((rec.chatId === id && !rec.talk) || hasKept(id)) return;
    if (draftOf(id).trim() || pendingUploads.get(id)?.length || hasPending(id) || chatStatus(id).state !== 'idle' || backgroundOf(id).length) return;
    send({ type: 'conversation_delete', chatId: id }, machine);
    // made here a moment ago: it goes from the tabs at once, not only with the machine's next bot list
    if (newPending.delete(id)) {
        const own = id.split('~')[1];
        b.conversations = (b.conversations || []).filter((c) => c.id !== own);
    }
}

/**
 * Phone: swiping to the right closes the chat like the back button. The chat follows the finger;
 * from a third of the width (or with momentum) it closes, otherwise it springs back.
 * Not while a voice message is recorded: a thumb on its buttons would end it. Not in fields and horizontally scrollable blocks (code, tables), there the gesture belongs to the content.
 */
export function setupSwipeBack() {
    const chat = $('chat');
    swipeBack(chat, {
        allowed: (ev) => (!!activePane().chatId || !el.gitPage.hidden) && !(rec.recorder && !rec.talk && el.gitPage.hidden) && !closest(ev, 'textarea, input, select, pre, table, .mention, .members, .attachments, .queue-list'),
        // the list lies underneath, unless the git page goes back to its chat
        moving: (on) => el.app.classList.toggle('swiping', on && !gitPageFromChat()),
        close: () => {
            if (missionsBack() || marketBack()) return;
            if (!el.gitPage.hidden) closeGitPage();
            else closeChat();
        },
    });
}

/**
 * Whether the touch starts in something that scrolls sideways (the chat's tabs, a row of chips): there a swipe moves
 * that row and does not go back (wish of the user, 2026-12-06).
 * @param {EventTarget | null} target @param {HTMLElement} area
 */
function inSideScroller(target, area) {
    for (let e = target instanceof Element ? target : null; e && e !== area; e = e.parentElement) {
        if (e.scrollWidth <= e.clientWidth + 1) continue;
        const x = getComputedStyle(e).overflowX;
        if (x === 'auto' || x === 'scroll') return true;
    }
    return false;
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
        if (window.innerWidth > 760 || ev.touches.length !== 1 || !o.allowed(ev) || inSideScroller(ev.target, area)) return;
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
/**
 * New chats made here and not yet in a bot list from their machine: chat id → { conv, until }. The app picks the id
 * and opens the chat at once (wish of the user, 2026-12-06: no waiting on the machine; the session starts with the
 * first message anyway); a bot list sent before the machine made it would otherwise close it again.
 */
const newPending = new Map();
/** Ids chosen here, until the machine's conversation_created confirms them. */
const madeHere = new Set();
const NEW_PENDING_MS = 20_000;

function newConversationId(b) {
    const taken = new Set((b.conversations || []).map((c) => c.id));
    let id = '';
    while (!id || taken.has(id)) id = [...crypto.getRandomValues(new Uint8Array(4))].map((x) => x.toString(16).padStart(2, '0')).join('');
    return id;
}

/** Starts a new conversation with the bot: it opens right away, its machine makes it under the same id. */
export function startConversation(b) {
    if (!b || !responsibleMachine(b)) return;
    const id = newConversationId(b);
    const conv = { id, title: '', createdAt: new Date().toISOString() };
    b.conversations = [...(b.conversations || []), conv];
    const chatId = `${b.id}~${id}`;
    newPending.set(chatId, { conv, until: Date.now() + NEW_PENDING_MS });
    madeHere.add(chatId);
    send({ type: 'conversation_new', botId: b.id, id }, responsibleMachine(b) || undefined);
    // nothing to fetch: a new chat is empty
    state.history[chatId] = [];
    // in the pane whose "+" was tapped: in a split the new tab stands on that side
    openChat(chatId, undefined, undefined, activePane());
    loadingBar(activePane(), false);
}

/** connection.js: a bot list from a machine keeps the chats made here until a list carries them. */
export function keepNewChats(bots) {
    const now = Date.now();
    for (const [chatId, p] of newPending) {
        const [botId, id] = chatId.split('~');
        const b = bots.find((x) => x.id === botId);
        if (!b || now > p.until) { newPending.delete(chatId); continue; }
        if ((b.conversations || []).some((c) => c.id === id)) { newPending.delete(chatId); continue; }
        b.conversations = [...(b.conversations || []), p.conv];
    }
}

/**
 * The machine's answer to conversation_new; true when it made the chat under the id chosen here (already open). An
 * older backend ignores that id and makes its own: the chat opened here then gives way to the one the machine made.
 */
export function conversationCreated(chatId) {
    if (madeHere.has(chatId)) {
        madeHere.delete(chatId);
        newPending.delete(chatId);
        return true;
    }
    const [botId] = chatId.split('~');
    for (const [pendingId] of newPending) {
        if (pendingId === chatId || !pendingId.startsWith(botId + '~')) continue;
        newPending.delete(pendingId);
        madeHere.delete(pendingId);
        const b = bot(botId);
        const [, id] = pendingId.split('~');
        if (b) b.conversations = (b.conversations || []).filter((c) => c.id !== id);
        // its machine never knew it: nothing to delete there when the pane leaves it
        delete state.history[pendingId];
        const p = paneFor(pendingId);
        if (p && allChats().includes(chatId)) {
            openChat(chatId, undefined, undefined, p);
            return true;
        }
    }
    return false;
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
 * 2026-12-01), chats that came later behind them; never dragged, the order they were made in. A tab never moves by
 * itself (wish of the user, 2026-12-05): no longer sorted by working, unread or the newest message, so a tap that reads
 * a chat leaves its tab where it was; the list and the panel "Chats" keep that order (orderedChats).
 */
function tabOrder(b) {
    // the order kept with the bot, the same on every device (wish of the user, 2026-12-10); a device's own from before
    const chosen = Array.isArray(b.tabOrder) && b.tabOrder.length ? b.tabOrder.map((id) => `${b.id}~${id}`) : loadTabOrder()[b.id];
    const auto = conversationsOf(b);
    if (!Array.isArray(chosen) || !chosen.length) return auto;
    const kept = chosen.filter((cid) => auto.includes(cid));
    return [...kept, ...auto.filter((cid) => !kept.includes(cid))];
}

/** start.js: dragging a tab of a further chat onto another one puts it before or after that one. */
export function setupTabDrag() {
    let dragged = '';
    let dropped = false;
    let from = { x: 0, y: 0 };
    /** The pane whose row the tab was dragged from. @type {Pane | null} */
    let source = null;
    // While a button or finger is down on the tabs they are not drawn anew (a status frame would replace the pressed
    // tab and the click would be lost, so a tab sometimes needed a second click); afterwards they catch up
    el.panes.addEventListener('pointerdown', (ev) => {
        const nav = ev.target instanceof Element ? ev.target.closest('[data-el=conv-tabs]') : null;
        const p = nav ? panes.find((x) => x.el.convTabs === nav) : null;
        if (!p) return;
        tabPress.pane = p;
        clearTimeout(tabPress.timer);
        tabPress.timer = window.setTimeout(releaseTabs, 3000);
    }, true);
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { if (tabPress.pane) setTimeout(releaseTabs, 0); });
    const target = (ev) => /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('.conv-tab[data-chat]') : null);
    const after = (ev, k) => { const r = k.getBoundingClientRect(); return ev.clientX > r.left + r.width / 2; };
    const clear = () => { for (const k of document.querySelectorAll('.drop-before, .drop-after, .drop-into')) k.classList.remove('drop-before', 'drop-after', 'drop-into'); };
    // the pane whose row is under the pointer: in a split a tab may go into the other row (wish of the user, 2026-12-16)
    // an empty side takes the tab on its whole area too
    const rowPane = (ev) => {
        const nav = ev.target instanceof Element ? ev.target.closest('[data-el=conv-tabs], [data-el=split-empty]') : null;
        return nav ? panes.find((x) => x.el.convTabs === nav || x.el.splitEmpty === nav) || null : null;
    };
    el.panes.addEventListener('dragstart', (ev) => {
        const k = target(ev);
        if (!k || !k.draggable) return;
        dragged = k.dataset.chat || '';
        dropped = false;
        source = paneOf(ev);
        from = { x: ev.clientX, y: ev.clientY };
        ev.dataTransfer?.setData(TAB_DRAG, dragged);
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
    });
    el.panes.addEventListener('dragover', (ev) => {
        const k = target(ev);
        const to = rowPane(ev);
        const b = dragged ? bot(dragged) : null;
        if (!b || !to || paneBot(to)?.id !== b.id) return;
        const across = to !== source && splitBot()?.id === b.id;
        // in its own row the main chat stays first; into the other row it may go
        if (!across && dragged === b.id) return;
        if (k && k.dataset.chat !== dragged && (k.draggable || across)) {
            ev.preventDefault();
            clear();
            k.classList.add(after(ev, k) ? 'drop-after' : 'drop-before');
        } else if (across) {
            ev.preventDefault();
            clear();
            to.el.convTabs.classList.add('drop-into');
            to.el.splitEmpty.classList.add('drop-into');
        }
    });
    el.panes.addEventListener('dragleave', (ev) => { if (target(ev) || rowPane(ev)?.el.splitEmpty.contains(/** @type {Node} */ (ev.target))) clear(); });
    el.panes.addEventListener('drop', (ev) => {
        const k = target(ev);
        const to = rowPane(ev);
        const b = dragged ? bot(dragged) : null;
        const onTab = Boolean(k && (k.classList.contains('drop-before') || k.classList.contains('drop-after')));
        if (!b || !to || !onTab && !to.el.convTabs.classList.contains('drop-into')) { clear(); return; }
        ev.preventDefault();
        dropped = true;
        const behind = Boolean(k?.classList.contains('drop-after'));
        clear();
        // into the other row: the chat changes sides and opens there, its old pane goes on with another of its side
        if (source && to !== source) splitChat(dragged, source);
        if (onTab && k && dragged !== b.id) placeTab(b, dragged, k.dataset.chat || '', behind);
    });
    el.panes.addEventListener('dragend', (ev) => {
        // a click with a slightly moving mouse starts a drag and the browser drops the click: a drag that went nowhere
        // and hardly moved counts as the click on the tab
        const chatId = dragged;
        const p = paneOf(ev);
        if (!dropped && chatId && p && chatId !== p.chatId && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 16) openChat(chatId, undefined, undefined, p);
        dragged = '';
        clear();
    });
}

/**
 * Puts the tab of `dragged` before or after the one of `onto`: kept with the bot on its machine, which shares it with
 * every device; shown here at once. An older backend that does not know tab_order keeps it on this device as before.
 */
function placeTab(b, dragged, onto, behind) {
    const order = tabOrder(b).filter((cid) => cid !== dragged);
    // the main chat stands first in its row: dropped on it, the tab goes first of the further ones
    const at = onto === b.id ? 0 : order.indexOf(onto) + (behind ? 1 : 0);
    order.splice(at, 0, dragged);
    b.tabOrder = order.map((cid) => cid.slice(b.id.length + 1));
    const all = loadTabOrder();
    all[b.id] = order;
    storage.set(TAB_ORDER_KEY, JSON.stringify(all));
    send({ type: 'tab_order', botId: b.id, ids: b.tabOrder }, responsibleMachine(b) || undefined);
    for (const p of panes) if (p.chatId && bot(p.chatId)?.id === b.id) renderConversationTabs(p);
}

/**
 * A finger (phone, tablet; wish of the user, 2026-12-05): a long press on a tab of a further chat that then moves drags
 * it, lifting it where it stopped opens the menu as before (start.js). Same marks and order as with the mouse; near the
 * edge of the strip the tabs scroll along.
 */
const touchDrag = { pane: /** @type {any} */ (null), chat: '', onto: '', behind: false };

/** start.js: begins dragging a held tab; false for the main chat's tab, which stays first. */
export function startTouchDrag(p, chatId) {
    const b = bot(chatId);
    if (!b || chatId === b.id) return false;
    const k = p.el.convTabs.querySelector(`.conv-tab[data-chat="${CSS.escape(chatId)}"]`);
    if (!k) return false;
    Object.assign(touchDrag, { pane: p, chat: chatId, onto: '', behind: false });
    // the strip is not drawn anew while the finger is on it (tabPress), however long the drag takes
    clearTimeout(tabPress.timer);
    tabPress.pane = p;
    k.classList.add('dragging');
    return true;
}

export function moveTouchDrag(x) {
    const p = touchDrag.pane;
    if (!p) return;
    const nav = p.el.convTabs;
    const box = nav.getBoundingClientRect();
    if (x < box.left + 32) nav.scrollLeft -= 12;
    else if (x > box.right - 32) nav.scrollLeft += 12;
    for (const k of nav.querySelectorAll('.drop-before, .drop-after')) k.classList.remove('drop-before', 'drop-after');
    touchDrag.onto = '';
    const hit = document.elementFromPoint(Math.min(Math.max(x, box.left + 1), box.right - 1), box.top + box.height / 2);
    const k = /** @type {HTMLElement | null} */ (hit instanceof Element ? hit.closest('.conv-tab[data-chat]') : null);
    const b = bot(touchDrag.chat);
    if (!k || !b || !nav.contains(k) || k.dataset.chat === touchDrag.chat || k.dataset.chat === b.id) return;
    const r = k.getBoundingClientRect();
    touchDrag.onto = k.dataset.chat || '';
    touchDrag.behind = x > r.left + r.width / 2;
    k.classList.add(touchDrag.behind ? 'drop-after' : 'drop-before');
}

/** start.js: the finger lifted (or the touch was cancelled): the tab goes where it was marked. */
export function endTouchDrag() {
    const p = touchDrag.pane;
    if (!p) return;
    const { chat, onto, behind } = touchDrag;
    touchDrag.pane = null;
    for (const k of p.el.convTabs.querySelectorAll('.drop-before, .drop-after, .dragging')) k.classList.remove('drop-before', 'drop-after', 'dragging');
    tabPress.pane = null;
    tabPress.pending = false;
    const b = bot(chat);
    if (b && onto) placeTab(b, chat, onto, behind);
    else renderConversationTabs(p);
}

/** The pane whose tabs are pressed right now, and whether they wait to be drawn anew. */
const tabPress = { pane: /** @type {any} */ (null), pending: false, timer: 0 };

function releaseTabs() {
    if (touchDrag.pane) return;
    const p = tabPress.pane;
    clearTimeout(tabPress.timer);
    tabPress.pane = null;
    if (tabPress.pending && p) {
        tabPress.pending = false;
        renderConversationTabs(p);
    }
}

const FILE_ICON = '<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>';

/**
 * The rows that keep the open tab in sight, until the user scrolls it away; opening a chat follows again. The row is often
 * filled before it is shown (on the phone the list covers it, layoutPanes comes last), and one that was hidden starts at
 * its left end again: so it is brought there when it gets its width, not only when it is drawn.
 * @type {WeakMap<HTMLElement, { follow: boolean, width: number }>}
 */
const tabRows = new WeakMap();

/** How far the row has to scroll until the open tab is in sight; 0 = it is. @param {HTMLElement} row */
function tabOutBy(row) {
    const on = row.querySelector('.on');
    if (!on || !row.clientWidth) return 0;
    const r = row.getBoundingClientRect(), k = on.getBoundingClientRect();
    return k.left < r.left ? k.left - r.left : k.right > r.right ? Math.min(k.right - r.right, k.left - r.left) : 0;
}

/** @param {HTMLElement} row */
function tabRow(row) {
    const known = tabRows.get(row);
    if (known) return known;
    const at = { follow: true, width: 0 };
    tabRows.set(row, at);
    row.addEventListener('scroll', () => { if (row.clientWidth) at.follow = Math.abs(tabOutBy(row)) < 2; }, { passive: true });
    new ResizeObserver(() => {
        if (!at.width) at.follow = true;
        at.width = row.clientWidth;
        if (at.follow) row.scrollLeft += tabOutBy(row);
    }).observe(row);
    return at;
}

/** Brings the open tab into sight and keeps it there. @param {Pane} p */
function followOpenTab(p) {
    tabRow(p.el.convTabs).follow = true;
    p.el.convTabs.scrollLeft += tabOutBy(p.el.convTabs);
}

export function renderConversationTabs(p) {
    chatsChanged();
    // a tab's name being edited in place (desktop, start.js) keeps its field until Enter, Escape or leaving it
    if (p.el.convTabs.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT') return;
    if (tabPress.pane === p) { tabPress.pending = true; return; }
    const id = p.chatId;
    // an empty side of a split (openEmptySide) shows the row of the bot it waits for, with "+"
    const b = paneBot(p);
    // a bot's chat always has its tabs, the main chat alone too: "+" for a new one is always in sight (wish of the user,
    // 2026-11-30); groups and people have none
    p.el.convTabs.hidden = !b;
    if (!b) {
        p.el.convTabs.replaceChildren();
        delete p.el.convTabs.dataset.open;
        return;
    }
    // a file shown in this pane (files.js) has the open tab; its chat's tab leads back to the messages
    const shownFile = fileShownIn(p);
    const tabs = [b.id, ...tabOrder(b)].filter((cid) => tabInRow(p, cid)).map((cid) => {
        const on = cid === id && !shownFile;
        // the name in an element of its own: the tab has a fixed width, a long name is cut there
        const k = node('button', 'conv-tab' + (on ? ' on' : ''));
        k.appendChild(node('span', 'conv-label', cid === b.id ? t('chat.tabMain') : conversationTitle(cid)));
        k.title = k.textContent || '';
        k.type = 'button';
        k.dataset.chat = cid;
        k.setAttribute('role', 'tab');
        k.setAttribute('aria-selected', String(on));
        // one dot after the name (wish of the user, 2026-12-02: never several): working or waiting where the tab is not
        // open, else unread; only a sign, read and unread are switched in the tab's menu (wish of the user, 2026-12-10)
        const st = chatStatus(cid).state;
        const busy = cid !== id && (st === 'thinking' || st === 'waiting' || backgroundOf(cid).length);
        if (busy || showsUnread(cid)) {
            const dot = node('span', 'conv-dot');
            dot.appendChild(node('i', 'dot ' + (busy ? (st === 'waiting' ? 'waiting' : 'thinking') : 'new')));
            k.firstElementChild?.after(dot);
        }
        // a flagged chat shows its flag in the tab as in the list (wish of the user, 2026-12-12), right after the name
        if (isFlagged(cid)) {
            const flag = node('span', 'conv-flag');
            flag.title = t('list.flaggedTitle');
            flag.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.flag}</svg>`;
            k.firstElementChild?.after(flag);
        }
        // moved to another machine on its own: that machine's name
        const home = chatHomeOf(cid);
        if (home) k.firstElementChild?.after(node('span', 'machine-badge', upper(home)));
        // a further chat moves with the mouse; the main chat stays first, in a split it may change sides
        if ((cid !== b.id || splitBot()) && FINE.matches) k.draggable = true;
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
    // the bot's open files after its chats (wish of the user, 2026-12-14): the name with the file icon, x closes it
    for (const path of fileTabsOf(b.id)) {
        if (!tabInRow(p, `file:${path}`)) continue;
        const on = path === shownFile;
        const k = node('button', 'conv-tab file-tab' + (on ? ' on' : ''));
        k.innerHTML = `<svg class="file-tab-icon" viewBox="0 0 24 24" aria-hidden="true">${FILE_ICON}</svg>`;
        k.appendChild(node('span', 'conv-label', path.slice(path.lastIndexOf('/') + 1)));
        k.title = path;
        k.type = 'button';
        k.dataset.file = path;
        k.setAttribute('role', 'tab');
        k.setAttribute('aria-selected', String(on));
        const tools = node('span', 'conv-tools');
        const x = node('span', 'conv-close');
        x.dataset.closeFile = path;
        x.setAttribute('role', 'button');
        x.title = t('files.closeTab');
        x.setAttribute('aria-label', t('files.closeTab'));
        x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
        tools.appendChild(x);
        k.appendChild(tools);
        tabs.push(k);
    }
    const add = node('button', 'conv-tab conv-new', '+');
    add.type = 'button';
    add.title = t('conversation.new');
    add.setAttribute('aria-label', add.title);
    add.disabled = !responsibleMachine(b);
    add.dataset.new = b.id;
    p.el.convTabs.setAttribute('role', 'tablist');
    // Unchanged (most status frames of working bots change nothing here): the row stays as it is. Replacing it anyway
    // and reading its scroll position forced a layout of the whole window right after the list was drawn.
    if (p.el.convTabs.innerHTML === [...tabs, add].map((x) => x.outerHTML).join('')) return;
    // Drawn anew (a status frame, often): the row keeps where the user scrolled it; otherwise the open tab
    // stays in sight, also when tabs arrive before it (wish of the user, 2026-12-04: on the phone it kept jumping back to the first)
    const left = p.el.convTabs.scrollLeft;
    const shownBefore = p.el.convTabs.dataset.open;
    p.el.convTabs.replaceChildren(...tabs, add);
    p.el.convTabs.scrollLeft = left;
    const openNow = shownFile ? `file:${shownFile}` : id || '';
    p.el.convTabs.dataset.open = openNow;
    if (shownBefore !== openNow || tabRow(p.el.convTabs).follow) followOpenTab(p);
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
    renderRequestBar(p);
    // the points "for you to do" belong to the account: the same icon and number in every header
    renderTodoButton(p.el.chatTodos);
    if (isPerson(id)) {
        renderPersonHeader(p);
        // the working line of a bot shown before in this pane goes, else it kept ticking with "(0 s)" (2026-12-17)
        renderWorking();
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
    // a shortened background task: the whole of it on hover
    p.el.chatSub.title = st !== 'waiting' && st !== 'thinking' && behind.length ? backgroundTitle(behind) : '';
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
        // in plan mode the chip says so: "Opus · Plan" (wish of the user, 2026-12-09)
        const plan = planOf(id) && engineOfModel(modelOf(id)) === 'claude';
        p.el.chatModel.textContent = modelDisplay(modelOf(id), modelsOfChat(id)) + (plan ? ` · ${t('model.plan')}` : '');
        p.el.chatModel.classList.toggle('planning', plan);
        // the effort it really runs at, also without one of the chat's (wish of the user, 2026-12-10); on the chip only a chosen one
        const effort = effortInfo(id);
        const thrifty = thriftyOf(id);
        if (effort.chosen) p.el.chatModel.textContent += ` · ${t(`model.effortLevel.${effort.chosen}`)}`;
        if (thrifty) p.el.chatModel.textContent += ` · ${t('model.thrifty')}`;
        p.el.chatModel.classList.toggle('thrifty', thrifty);
        const effortText = (thrifty ? ` · ${t('model.thrifty')}` : '') + (effort.running
            ? ` · ${t('model.effortIs', { effort: t(`model.effortLevel.${effort.running}`) })}${effort.chosen ? '' : ` (${t(effort.thrifty ? 'model.thrifty' : 'model.effortDefault')})`}` : '');
        p.el.chatModel.title = `${modelDisplay(modelOf(id), modelsOfChat(id), true)}${plan ? ` · ${t('model.planMode')}` : ''}${effortText} · ${t('header.switchModel')}`;
    }
    // the machine next to it, only where there is more than one to choose
    p.el.chatMachine.hidden = !b || machineHosts(b, id).length < 2;
    if (!p.el.chatMachine.hidden) p.el.chatMachine.textContent = upper(chatHomeOf(id) || b.machine || responsibleMachine(b) || '');
    // open changes of the bot's repos: always the icon for a bot, their number as a badge like the tasks'
    const git = b ? gitCountOf(botAt(id)) : { count: 0, files: 0, restart: false, repos: 0 };
    p.el.chatGit.hidden = !b;
    const gitBadge = /** @type {HTMLElement} */ (p.el.chatGit.querySelector('.badge'));
    gitBadge.textContent = String(git.count);
    gitBadge.hidden = !git.count;
    p.el.chatGit.title = gitCountLabel(git);
    p.el.chatGit.setAttribute('aria-label', p.el.chatGit.title);
    p.el.chatGit.setAttribute('aria-pressed', String(Boolean(b) && !el.changes.hidden && state.changesBot === botPlace(id)));
    renderSideButton(p);
    p.el.btnStop.hidden = st !== 'thinking' && (st !== 'waiting' || chatStatus(id).turn === false);
    setPlaceholder(p, g ? t('composer.placeholderGroup') : t('composer.placeholder'));
    renderSleepHint(p);
    renderHereHint(p);
    updateSendAllowed();
    renderWorking();
}

/** A person chat: the name and that it is a person, nothing about models, machines or work. @param {Pane} p */
function renderPersonHeader(p) {
    const who = person(p.chatId);
    fillAvatar(p.el.chatAvatar, who, p.chatId);
    p.el.chatName.textContent = who.name;
    p.el.chatSub.textContent = who.gone ? t('people.unreachableShort') : isBlocked(p.chatId) ? t('people.blocked')
        : who.remote ? who.id : t('people.badge');
    p.el.chatModel.hidden = true;
    p.el.chatMachine.hidden = true;
    p.el.contextRing.hidden = true;
    p.el.chatGit.hidden = true;
    // a person has no settings page: their menu sits behind the name
    p.el.chatSettings.hidden = true;
    p.el.chatFiles.hidden = true;
    p.el.btnStop.hidden = true;
    p.el.btnStopTasks.hidden = true;
    // to someone on another relay: why nothing may be written right now, or that this will be the contact request
    setPlaceholder(p, t(composerState(p.chatId) || (requestNext(p.chatId) ? 'contacts.requestPlaceholder' : isBlocked(p.chatId) ? 'people.blockedPlaceholder' : 'people.placeholder'), { name: who.name }));
    renderSleepHint(p);
    renderHereHint(p);
    updateSendAllowed();
}

/** A contact request opened from its notification: the answers above the composer; hidden for every other chat. @param {Pane} p */
function renderRequestBar(p) {
    const c = isRemotePerson(p.chatId) ? contactOf(p.chatId) : null;
    const bar = p.el.contactRequest;
    bar.hidden = c?.state !== 'request';
    bar.replaceChildren(...(bar.hidden ? [] : [node('span', '', t('contacts.requestBar', { name: c.name, address: c.address })), requestActions(c.address)]));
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
    if (!b || machineOfChat(id, online)) return null;
    return chatHomeOf(id) || b.machine || preferredMachine() || '?';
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

/** The names the desktop app's computer may have (platform.js desktopMachineNames, set by start.js); [] elsewhere. */
let hereNames = /** @type {string[]} */ ([]);
export function setHereNames(/** @type {string[]} */ names) { hereNames = names; }

/** The awake machine the desktop app runs on, as the relay knows it; null in the browser, the mobile apps and on a computer without a backend. */
export function hereMachine() {
    return hereNames.find((n) => state.online.includes(n)) || null;
}

const hereOffKey = (botId, host) => `openfolk-here-off:${botId}:${host}`;

/**
 * The bot works on another machine than the one the desktop app runs on: a hint with "Move to <here>" and "Do not ask
 * again" (per bot and machine). Only a hint, never a move by itself: two open apps on two machines would pass a bot
 * back and forth, and a move takes the sessions along.
 * @param {Pane} p
 */
function renderHereHint(p) {
    const b = bot(p.chatId);
    const here = b ? hereMachine() : null;
    const current = b ? chatHomeOf(p.chatId) || b.machine || responsibleMachine(b) : null;
    const show = !!here && !!current && current !== here && !storage.get(hereOffKey(b.id, here));
    p.el.hereHint.hidden = !show;
    if (!show) return;
    p.el.hereText.textContent = t(canMoveChat(p.chatId) ? 'here.textChat' : 'here.text', { here: upper(here), name: b.name, machine: upper(current) });
    p.el.hereMove.textContent = t(canMoveChat(p.chatId) ? 'here.moveChat' : 'here.move', { machine: upper(here) });
}

/** "Move here" of the hint: as the machine switch in the composer does. @param {Pane} p */
export function hereMove(p) {
    const b = bot(p.chatId);
    const here = hereMachine();
    if (!b || !here) return;
    if (canMoveChat(p.chatId)) void moveChat(p.chatId, here);
    else chooseMachine(b, here, p.chatId);
}

/** "Do not ask again" of the hint, for this bot on this machine. @param {Pane} p */
export function hereOff(p) {
    const b = bot(p.chatId);
    const here = hereMachine();
    if (b && here) storage.set(hereOffKey(b.id, here), '1');
    renderHereHint(p);
}

/** Send buttons of all panes: only with a connection and an awake machine for the chat. */
export function updateSendAllowed() {
    for (const p of panes) p.el.btnSend.disabled = !state.agentOnline || !!machineToWake(p.chatId) || (isPerson(p.chatId) && (!!person(p.chatId).gone || isBlocked(p.chatId) || !!composerState(p.chatId)));
}
