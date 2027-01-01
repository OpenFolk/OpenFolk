/* OpenFolk web app: sidebar: chat list, swiping in the overview, search across all chats. */
import { showSaved } from './field-saved.js';
import { dateFormat, locale, t, tn } from './i18n.js';
import { LIST_SORT_KEY, LIST_UNREAD_KEY, el, node, state, closest, storage, toast } from './core.js';
import { cachedSubscription } from './list-cache.js';
import { contactRequests, relayLabel, requestActions } from './contacts.js';
import { CHAT_DRAG, activePane, paneFor, panes } from './panes.js';
import { askHistory, bot, clockTime, conversationTitle, figureKey, fillAvatar, gatheredApprovals, gathererOf, group, isConversation, isGroup, isPerson, modelOf, modelsOfChat, openApprovals, person, send, senderName, shortFolder, upper, machineOfChat, chatHomeOf } from './e2e.js';
import { allChats, baseChats, categoriesAbove, categoriesIn, categoryOf, parentCategory, peopleCategory, setCategoryParent, connectionStuck, reconnectNow, collapsed, conversationsOf, isFavorite, isMuted, moveCategory, setCategory, sortedCategories, foldAll, toggleCollapsed, toggleConversations, toggleFavorite } from './connection.js';
import { loadingBar, openChat, renderConversationTabs, swipeBack } from './chat.js';
import { isFlagged, isUnread, markAllRead, openMarks, renderReadDots, toggleFlag, toggleUnread } from './chat-features.js';
import { draftOf, draftSince } from './queue.js';

/** @typedef {import('./panes.js').Pane} Pane */
import { ICONS, closeConversations, gitCountLabel, gitCountOf, openGitPage, chatMenuAction, contextFigures, contextShare, listContextLevel, deleteCategory, newCategory, percent, toggleCategoryStay, toggleRestStay, fillChatMenu, menuButton, modelDisplay, renameCategory, withoutVersion } from './menus.js';
import { desktopMachine, relayAddress, setBadge } from './platform.js';
import { openBotChanges, openEditor, openInfo, openNewBotIn, openRoutineEditor } from './editors.js';
import { RECENT_DAYS, renderPaletteResult } from './palette.js';
import { renderStartSetup, setupCard, setupLoading, startCard } from './welcome.js';
import { openOtherChat, otherLabel, otherRows, otherUnreadCount } from './others.js';
import { refreshBoard } from './board.js';
import { unfoldJob } from './job-fold.js';
import { pickLead, pickParent, refreshTeamMap } from './team-map.js';
import { refreshRoutinePlan } from './routine-plan.js';

// ================================================================ Sidebar

/** Running background tasks of a chat (bot chat or conversation; across all machines). */
export function backgroundOf(chatId) {
    if (!chatId || isGroup(chatId)) return [];
    return Object.values(state.backgroundPerMachine).flatMap((perSession) => perSession[chatId] || []);
}

/** Waiting messages of a chat, across all machines and sessions (in groups at the members). */
function queuedIn(chatId) {
    let n = 0;
    for (const j of Object.values(state.perMachine)) for (const perChat of Object.values(j.queues || {})) n += perChat[chatId] || 0;
    return n;
}

/** Hourglass with count in the overview, as long as messages are in the queue. */
function queueBadge(meta, chatId) {
    const n = queuedIn(chatId);
    if (!n) return;
    const m = node('span', 'queue-badge');
    m.title = tn('queue.waiting', n);
    m.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/></svg>';
    m.append(String(n));
    meta.appendChild(m);
}

/**
 * The context's share of the model's window, amber from 60 % and red from 80 %, so one sees it before opening the chat;
 * a figure, not a dot: next to the dot of something unread two dots were confusing (wish of the user, 2026-12-06).
 */
function contextBadge(meta, chatId) {
    const level = listContextLevel(chatId);
    if (!level) return;
    const m = node('span', 'context-full ' + level, percent(contextShare(chatId) ?? 0));
    m.title = t(level === 'critical' ? 'list.contextFull' : 'list.contextFilling', { figures: contextFigures(chatId) });
    m.setAttribute('aria-label', m.title);
    meta.appendChild(m);
}

/** "Still running: …" with the first task shortened; `long`: its whole description. */
export function backgroundText(tasks, long = false) {
    const n = tasks.length;
    // a subagent's progress line says more than the description it was started with
    const said = String(tasks[0].summary || '').replace(/\s+/g, ' ').trim();
    const what = (said ? (long || said.length <= TASK_SHORT ? said : said.slice(0, TASK_SHORT - 1).trimEnd() + '…')
        : long ? String(tasks[0].description || '').replace(/\s+/g, ' ').trim() : shortTask(tasks[0].description)) || t('background.taskRunning');
    return n > 1 ? t('background.many', { n, what }) : t('background.one', { what });
}

/** The whole descriptions of the tasks, one per line: the tooltip of a shortened line (wish of the user, 2026-12-10). */
export function backgroundTitle(tasks) {
    return tasks.map((x) => {
        const d = String(x.description || '').trim() || t('background.taskRunning');
        return x.summary ? `${d}: ${String(x.summary).trim()}` : d;
    }).join('\n');
}

/** At most this many characters of a background task's description in a row or a header. */
const TASK_SHORT = 32;

/**
 * A background task's description, short: a shell command (the CLI names those by the command itself) by its first
 * real step, without "cd …", redirections, pipes and following steps; anything longer than TASK_SHORT ends in "…".
 */
export function shortTask(description) {
    let s = String(description || '').trim();
    if (!s) return '';
    const steps = s.split(/\s*(?:&&|\|\||;|\|)\s*/).map((x) => x.trim()).filter((x) => x && !/^cd\s/.test(x));
    if (steps.length) s = steps[0].replace(/\s+\d?>.*$/, '').replace(/\s+2>&1.*$/, '');
    s = s.replace(/\s+/g, ' ');
    return s.length > TASK_SHORT ? s.slice(0, TASK_SHORT - 1).trimEnd() + '…' : s;
}

/**
 * The jobs this chat gave other bots and still waits on (message_bot without waiting, #58): their answer comes back
 * into it by itself. A job the tool waits for itself shows as the bot working.
 */
export function jobsOutOf(chatId) {
    return Object.values(state.jobs).flat().filter((j) => j.from && j.from.chatId === chatId && !j.waited && j.to.botId !== j.from.botId);
}

/**
 * Whether a chat waits for the user: an open approval or question. A person's message does not, it is only unread: the
 * hourglass is for the bots (decision of the user, 2027-01-01).
 */
export function waitsForYou(chatId) {
    // a card gathered in the chat of the job's giver counts there, not twice
    return gatheredApprovals(chatId).length > 0 || openApprovals(chatId).some((a) => !gathererOf(a));
}

/** The chip in the list head: how many chats wait for the user; a tap opens the first, oldest first. */
function renderWaitingChip() {
    const waiting = allChats().filter(waitsForYou);
    const chip = el.listWaiting;
    chip.hidden = waiting.length === 0;
    if (!waiting.length) return;
    /** @type {HTMLElement} */ (chip.querySelector('span')).textContent = String(waiting.length);
    chip.title = tn('list.waitingChats', waiting.length);
    chip.setAttribute('aria-label', chip.title);
    chip.onclick = () => openChat(byTime(waiting).at(-1));
}

/** @returns {{ state: string, activity: string, turn?: boolean }} `turn: false`: waiting for the user without a turn that waits */
export function chatStatus(chatId) {
    // waiting: open question in exactly this chat; thinking: a bot has a running job here
    // A chat with a person: no bot works there, so never a working line or a stop
    if (isPerson(chatId)) return { state: 'idle', activity: '' };
    const open = openApprovals(chatId);
    if (open.some((a) => !a.missionId && !a.routineId)) return { state: 'waiting', activity: '' };
    const ids = isGroup(chatId) ? ((group(chatId) || {}).members || []) : [chatId];
    for (const id of ids) {
        const s = state.states[id];
        if ((s === 'thinking' || s === 'waiting') && state.activeChats[id] === chatId) {
            return { state: 'thinking', activity: (isGroup(chatId) ? senderName(id) + ': ' : '') + (state.activity[id] || t('status.thinking')) };
        }
    }
    // a mission's approval or a waiting routine's holds up no turn: the bot may work meanwhile, and otherwise there is nothing to stop
    if (open.length) return { state: 'waiting', activity: '', turn: false };
    if (!isGroup(chatId) && state.states[chatId] === 'error') return { state: 'error', activity: '' };
    return { state: 'idle', activity: '' };
}

/** Time of the newest message (ISO, '' = none); for a bot its conversations count too. */
export function latest(chatId) {
    const b = isGroup(chatId) || isConversation(chatId) ? null : bot(chatId);
    return [chatId, ...(b ? conversationsOf(b) : [])].reduce((ts, c) => ((state.lastTs[c] || '') > ts ? state.lastTs[c] : ts), '');
}

/** Time of the newest action in one chat: its newest message or a draft begun since (ISO). */
function ownActiveAt(c) {
    const msg = state.lastTs[c] || '';
    const draft = draftSince(c);
    return msg > draft ? msg : draft;
}

/** The same for a chat's place in the list; for a bot its conversations count too. */
function activeAt(chatId) {
    const b = isGroup(chatId) || isConversation(chatId) ? null : bot(chatId);
    return [chatId, ...(b ? conversationsOf(b) : [])].reduce((ts, c) => (ownActiveAt(c) > ts ? ownActiveAt(c) : ts), '');
}

/** Chats by newest action (activeAt), those without one at the end in their previous order. */
function byTime(ids) {
    return ids.map((id, i) => ({ id, i, ts: activeAt(id) })).sort((x, y) => y.ts.localeCompare(x.ts) || x.i - y.i).map((x) => x.id);
}

/** Time of the last message at the top right: today the time, yesterday "Yesterday", within the week the day, else the date. */
function timeBadge(meta, ts) {
    if (!ts) return;
    const d = new Date(ts);
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5);
    const text = days <= 0 ? dateFormat({ hour: '2-digit', minute: '2-digit' }).format(d)
        : days === 1 ? t('time.yesterday')
            : days < 7 ? dateFormat({ weekday: 'short' }).format(d)
                : dateFormat({ day: '2-digit', month: '2-digit', year: '2-digit' }).format(d);
    const z = node('span', 'time', text);
    z.title = dateFormat({ year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).format(d);
    meta.appendChild(z);
}

// Status messages often re-render the list. If that happens between touching down and lifting the finger,
// the tapped row is replaced and the click is lost; so postpone it meanwhile.
export const listTap = { active: false, pending: false, timer: null };

// What the button "fold all" folds in the list just rendered, as keys of `collapsed`: its headings and the bots with
// further conversations, those inside a folded section too
const foldable = [];
// Whether any of it stands unfolded on screen; what is open inside a folded section does not count
let anyUnfolded = false;

/** The button in the list's head: folds every section and all conversations, or unfolds them when all are folded. */
function renderFoldButton() {
    el.btnFold.hidden = foldable.length === 0;
    const fold = anyUnfolded;
    el.btnFold.title = t(fold ? 'list.collapseAll' : 'list.expandAll');
    el.btnFold.setAttribute('aria-label', el.btnFold.title);
    el.btnFold.firstElementChild?.firstElementChild?.setAttribute('d', fold ? 'M7 11l5-5 5 5M7 18l5-5 5 5' : 'M7 6l5 5 5-5M7 13l5 5 5-5');
}
el.btnFold.addEventListener('click', () => foldAll(anyUnfolded ? [...foldable] : null));

/**
 * The switch beside the search's filters (wish of the user, 2026-12-01): the list by section (running, unread, the
 * sections, the rest) or "Chats": without any heading every chat by its last action, a bot's further chats as rows of
 * their own with its picture, and the section after the role. Kept on this device.
 */
let byRecent = storage.get(LIST_SORT_KEY) === 'recent';

function renderSortSwitch() {
    for (const k of /** @type {NodeListOf<HTMLElement>} */ (el.listSort.querySelectorAll('[data-sort]'))) {
        k.setAttribute('aria-checked', String((k.dataset.sort === 'recent') === byRecent));
    }
}
el.listSort.addEventListener('click', (ev) => {
    const k = /** @type {HTMLElement | null} */ (closest(ev, '[data-sort]'));
    if (!k || (k.dataset.sort === 'recent') === byRecent) return;
    byRecent = k.dataset.sort === 'recent';
    storage.set(LIST_SORT_KEY, byRecent ? 'recent' : 'sections');
    renderChatList();
});

/**
 * The filters beside it: only the chats with something unread (wish of the user, 2026-12-01) or only the flagged ones
 * (2026-12-17). One at a time (2026-12-21; for two days they combined): a tap on the other switches to it, a tap on the
 * one that is on switches it off. None on shows every chat. Kept on this device ('1' was "unread"; of a comma list
 * from the days they combined the first counts).
 */
/** @typedef {'unread' | 'flagged'} ListFilter */
const FILTERS = /** @type {const} */ (['unread', 'flagged']);
/** @type {Set<ListFilter>} */
const listFilters = new Set(String(storage.get(LIST_UNREAD_KEY) || '').split(',')
    .map((f) => (f === '1' ? 'unread' : f)).filter((f) => FILTERS.includes(/** @type {ListFilter} */ (f))).map((f) => /** @type {ListFilter} */ (f))
    .slice(0, 1));
/** Whether any filter is on. */
const filtering = () => listFilters.size > 0;
el.listFilter.addEventListener('click', (ev) => {
    const k = /** @type {HTMLElement | null} */ (closest(ev, '[data-filter]'));
    if (!k) return;
    const f = /** @type {ListFilter} */ (k.dataset.filter);
    const was = listFilters.has(f);
    listFilters.clear();
    if (!was) listFilters.add(f);
    storage.set(LIST_UNREAD_KEY, FILTERS.filter((x) => listFilters.has(x)).join(','));
    renderChatList();
});

function renderUnreadFilter() {
    for (const [k, f] of /** @type {const} */ ([[el.listUnread, 'unread'], [el.listFlagged, 'flagged']])) {
        const on = listFilters.has(f);
        k.setAttribute('aria-pressed', String(on));
        k.title = t(on ? 'list.filterUnreadOff' : f === 'unread' ? 'list.filterUnreadOn' : 'list.filterFlaggedOn');
    }
}

/**
 * Whether a row stays while filters are on: it passes each filter that is on, for a bot in any of its chats. "Unread"
 * means unread only; a flagged chat no longer slips into it (wish of the user, 2026-12-19). Nor does a chat of a folder
 * set to keep its bots (or of "No section" with that setting): they stay out of "Unread" as they stay out of the
 * section "Done, unread" (wish of the user, 2026-12-19). `owner`: the row the chat belongs to (a bot's further chat
 * follows its bot's folder).
 */
function keptByFilter(id, other, single = false, owner = id) {
    if (!filtering()) return true;
    // chats of another account know no flags
    if (other) return !listFilters.has('flagged') && other.section === 0;
    const b = single || isGroup(id) || isPerson(id) ? null : bot(id);
    const chats = [id, ...(b ? conversationsOf(b) : [])];
    // a chat still at work counts only once it is done; an open question or approval counts as unread (wishes of the
    // user, 2026-12-20). One waiting for another bot stays out too: the answer comes back by itself (2026-12-27)
    if (listFilters.has('unread') && (staysInFolder(owner) || !chats.some((c) => openApprovals(c).length > 0 || isUnreadDone(c)))) return false;
    if (listFilters.has('flagged') && !chats.some(isFlagged)) return false;
    return true;
}

/**
 * The chats the arrows in a chat's head go through (wishes of the user, 2026-12-25 and 2026-12-28): those of the list
 * as it is set, by section or by last action, with or without a filter, from the top. Filled while the list is drawn.
 * Chats of other accounts are left out: opening one loads the page anew.
 * @type {string[]}
 */
let stepOrder = [];
/** The order of the drawing before, for the place of an open chat that has left the list since. @type {string[]} */
let stepOrderBefore = [];

/** Whether the arrows stop at a chat whose row is listed: a bot's row also stays for the sake of another of its chats. */
function stepsTo(id, owner) {
    return keptByFilter(id, null, true, owner) || Boolean(paneFor(id));
}

/**
 * An open chat that left the list (read by now under "Unread", its flag taken off) keeps its place for the arrows:
 * behind the chat it last stood below.
 */
function keepOpenPlaces() {
    let at = 0;
    for (const id of stepOrderBefore) {
        const i = stepOrder.indexOf(id);
        if (i >= 0) at = i + 1;
        else if (paneFor(id)) stepOrder.splice(at++, 0, id);
    }
}

/**
 * The chat above or below in the list; after the last one it goes on at the other end. A chat that is not listed (in a
 * folded section) leads to the first or the last one.
 * @param {string} chatId @param {1 | -1} step @returns {string} '' when the list has no other chat
 */
function chatBeside(chatId, step) {
    const n = stepOrder.length;
    const i = stepOrder.indexOf(chatId);
    if (i < 0) return stepOrder.at(step > 0 ? 0 : -1) || '';
    return n < 2 ? '' : stepOrder[(i + step + n) % n];
}

/** @param {Pane} p @param {1 | -1} step */
export function stepChat(p, step) {
    const id = p.chatId && chatBeside(p.chatId, step);
    if (id) openChat(id);
}

function renderStepArrows() {
    for (const p of panes) p.el.chatPrev.hidden = p.el.chatNext.hidden = !p.chatId || !chatBeside(p.chatId, 1);
}

/** Whether the chat runs: the bot works, waits for you or has background tasks. */
export function isBusy(c) {
    const st = chatStatus(c).state;
    return st === 'thinking' || st === 'waiting' || backgroundOf(c).length > 0;
}

/** Whether a chat waits for a job it gave another bot and asks the user nothing meanwhile. */
function waitsForBot(c) {
    return jobsOutOf(c).length > 0 && !openApprovals(c).length;
}

/**
 * Whether a chat shows as unread: not while it waits for another bot, the answer comes back by itself and makes it
 * unread then (wishes of the user, 2026-12-27).
 */
export function showsUnread(c) {
    return isUnread(c) && !waitsForBot(c);
}

/** Something unread in a chat that is through: neither at work nor waiting for another bot. */
function isUnreadDone(c) {
    return showsUnread(c) && !isBusy(c);
}

/** Whether the chat's folder keeps its bots ("Bots stay in the section"; without a folder by the setting of "No section"). */
function staysInFolder(id) {
    const cat = categoryOf(id);
    if (cat) return Boolean(state.categories.find((c) => c.id === cat)?.stay);
    return state.categories.length > 0 && Boolean(state.settings?.restStay);
}

/** The hint when no chat passes the filters that are on. */
function noMatchHint() {
    return t(listFilters.has('flagged') ? 'list.noFlagged' : 'list.noUnread');
}

/** Whether the chat or one of the bot's further chats is flagged: it stays visible in a folded section. */
function flaggedRow(id) {
    const b = isGroup(id) || isPerson(id) ? null : bot(id);
    return [id, ...(b ? conversationsOf(b) : [])].some(isFlagged);
}

// The frames of working bots (state, context, background, jobs, done) come many per second when several chats work at
// once; drawing the whole list (and the tab rows and the layout after it) for each kept the window's renderer at more
// than a core with nine working chats (2026-12-21). They ask for a drawing here instead: at most one per
// LIST_COALESCE_MS, a single change at once, a burst of them as one drawing at the end of the interval.
export const LIST_COALESCE_MS = 500;
let listTimer = null;
/** When the list was last drawn (performance.now()). */
let listDrawn = -Infinity;

/** The list drawn anew: at once if it was not drawn within LIST_COALESCE_MS, otherwise once when that time is up. */
export function scheduleChatList() {
    if (listTimer) return;
    const wait = listDrawn + LIST_COALESCE_MS - performance.now();
    if (wait <= 0) {
        renderChatList();
        return;
    }
    listTimer = setTimeout(() => {
        listTimer = null;
        renderChatList();
    }, wait);
}

export function renderChatList() {
    if (listTimer) {
        clearTimeout(listTimer);
        listTimer = null;
    }
    listDrawn = performance.now();
    // whatever changes the list (a chat's state, the bots) may move a card of the tab "Tasks"; drawn in the next frame
    refreshBoard();
    if (listTap.active) {
        listTap.pending = true;
        return;
    }
    // drawn into a list of its own; commitList() then takes over only the rows that changed
    commitList();
    liveList = el.chatList;
    el.chatList = /** @type {HTMLElement} */ (liveList.cloneNode(false));
    liveFigures.clear();
    for (const c of /** @type {HTMLCollectionOf<HTMLElement>} */ (liveList.children)) {
        const av = c.dataset.chat && !liveFigures.has(c.dataset.chat) ? /** @type {HTMLElement | null} */ (c.querySelector(':scope > .avatar[data-figure]')) : null;
        if (av) liveFigures.set(c.dataset.chat, av);
    }
    try {
        drawChatList();
    } finally {
        liveFigures.clear();
        commitList();
    }
}

/** While renderChatList draws: the figure circle of each chat's row on screen (fillAvatar's figures carry data-figure). @type {Map<string, HTMLElement>} */
const liveFigures = new Map();

/**
 * A row's avatar: the figure of the row on screen copied when it shows the same (parsing a figure's SVG for every row
 * on every drawing was the list's biggest cost with many working chats, 2026-12-21), otherwise drawn by fillAvatar.
 * Copied once per chat and drawing, so the same gradient ids never stay twice in the list.
 */
function rowAvatar(cls, obj, id, chatId) {
    const key = figureKey(obj, id);
    const old = key ? liveFigures.get(chatId) : null;
    if (old) liveFigures.delete(chatId);
    if (old && old.dataset.figure === key && old.className === cls + ' figure') return /** @type {HTMLElement} */ (old.cloneNode(true));
    const av = node('div', cls);
    fillAvatar(av, obj, id);
    if (key) av.dataset.figure = key;
    return av;
}

function drawChatList() {
    foldable.length = 0;
    anyUnfolded = false;
    stepOrderBefore = stepOrder;
    stepOrder = [];
    el.btnFold.hidden = true;
    // The sign-in to an AI provider: on a phone at the top of the list, otherwise in the start view (CSS picks); the
    // start view's copy comes second, so a key field that had the focus gets it back there
    const card = startCard();
    if (card) {
        const item = node('li', 'start-setup in-list');
        item.append(card);
        el.chatList.appendChild(item);
    }
    renderStartSetup();
    renderSortSwitch();
    renderUnreadFilter();
    renderWaitingChip();
    const ids = baseChats();
    el.chatList.append(...requestRows());
    // Bots and groups of the other accounts this device is signed in to (others.js), sorted in with the own ones
    const foreign = otherRows();
    if (ids.length === 0) {
        // Nothing to list yet: an invited account without a machine or with people to write to gets a note, the rest an
        // empty list (the sign-in to an AI provider is in the start view, renderStartSetup). While the machines or their
        // bots are still on their way, a note would flash up before the chats.
        // without the relay's machine list for a while: say so, with the relay and "Connect again", instead of
        // loading for good (Google Play took that for a frozen app, 2026-12-21)
        const note = connectionStuck() ? listOffline() : !state.onlineKnown || setupLoading() || (!state.online.length && machineMayCome()) ? listLoading()
            : state.account && state.account.id !== 'main' && !state.online.length ? noMachineStart()
                : state.people.length && state.account && state.account.id !== 'main' ? peopleStart()
                    // The owner with a machine ready (no sign-in step left) and no bot yet: the way to the first one
                    : state.online.length && !setupCard() && (!state.account || state.account.id === 'main') ? firstBotStart() : null;
        if (note) el.chatList.appendChild(note);
        for (const r of foreign.sort((x, y) => x.section - y.section || y.ts.localeCompare(x.ts))) el.chatList.appendChild(foreignRow(r));
        el.chatList.appendChild(el.listNew);
        commitList();
        unreadBadge(otherUnreadCount());
        return;
    }
    // Order: running or waiting chats, then finished ones with something unread (not muted), then the flagged ones
    // (wish of the user, 2026-12-12), then the folders by name and the rest (each newest message first); a bot counts as
    // running, unread or flagged if one of its conversations is, and takes them all along. A folder is listed even
    // while nothing is in it.
    const cats = sortedCategories();
    // People in no section stand under a built-in heading "People" while there are sections and none of them is for people
    const PEOPLE = 3 + cats.length;
    const REST = PEOPLE + 1;
    const ownPeople = cats.findIndex((c) => c.id === peopleCategory());
    const loose = (id) => (!isPerson(id) || !cats.length ? REST : ownPeople >= 0 ? 3 + ownPeople : PEOPLE);
    const section = (id) => {
        const b = isGroup(id) ? null : bot(id);
        const chats = [id, ...(b ? conversationsOf(b) : [])];
        const k = cats.findIndex((c) => c.id === categoryOf(id));
        // A folder set to keep its bots: they stay in it, whatever they do; "No section" too, by its own setting (#113)
        if (k >= 0 && cats[k].stay) return 3 + k;
        if (k < 0 && cats.length && state.settings?.restStay) return loose(id);
        if (chats.some(isBusy)) return 0;
        if (!isMuted(id) && chats.some(showsUnread)) return 1;
        if (chats.some(isFlagged)) return 2;
        return k >= 0 ? 3 + k : loose(id);
    };
    const sorted = [
        ...ids.map((id, i) => ({ id, i, s: section(id), ts: activeAt(id), foreign: null })),
        // others.js counts unread 0 and running 1, the list the other way round
        ...foreign.map((r, i) => ({ id: r.id, i: ids.length + i, s: r.section >= 2 ? loose(r.id) : 1 - r.section, ts: r.ts, foreign: r })),
    ].sort((x, y) => x.s - y.s || y.ts.localeCompare(x.ts) || x.i - y.i);
    // Favorites stand as large tiles at the very top as well; in the list they have no section of their own but stay
    // where they belong (running, unread, their folder). The tiles move like the list: running or waiting ones first,
    // then finished ones with something unread, then the rest, each newest message first
    const favRank = (s) => Math.min(s, 2);
    const favorites = sorted.filter((x) => !x.foreign && isFavorite(x.id))
        .sort((x, y) => favRank(x.s) - favRank(y.s) || y.ts.localeCompare(x.ts) || x.i - y.i).map((x) => x.id);
    if (favorites.length && !filtering()) el.chatList.appendChild(favoriteStrip(favorites));
    if (filtering() && !sorted.some((x) => keptByFilter(x.id, x.foreign))) el.chatList.appendChild(node('li', 'empty-hint', noMatchHint()));
    if (byRecent) {
        // one list without headings, every chat on its own (a bot's further chats too), the newest action first
        const flat = sorted.flatMap((x) => {
            const b = x.foreign || isGroup(x.id) ? null : bot(x.id);
            return [x.id, ...(b ? conversationsOf(b) : [])].map((id, k) => ({ id, owner: x.id, i: x.i + k / 1000, foreign: x.foreign, ts: x.foreign ? x.ts : ownActiveAt(id) }));
        });
        for (const x of flat.sort((x, y) => y.ts.localeCompare(x.ts) || x.i - y.i)) {
            if (!keptByFilter(x.id, x.foreign, true, x.owner)) continue;
            if (!x.foreign) stepOrder.push(x.id);
            if (x.foreign) el.chatList.appendChild(foreignRow(x.foreign));
            else if (isPerson(x.id)) el.chatList.appendChild(personRow(x.id));
            else el.chatList.appendChild(chatRow(x.id, true).li);
        }
        finishList();
        return;
    }
    const titles = [t('list.running'), t('list.unreadDone'), t('list.flagged'), ...cats.map((c) => c.name), t('list.people'), cats.length ? t('list.unfiled') : t('list.all')];
    // the keys the built-in headings fold by; "No section" folds as the section without an id
    const builtIn = { 0: 's:running', 1: 's:unread', 2: 's:flagged', [PEOPLE]: 's:people', [REST]: cats.length ? 'c:' : 's:all' };
    const several = cats.length > 0 || new Set(sorted.map((x) => x.s)).size > 1;
    const rows = {};
    for (const x of sorted) (rows[x.s] = rows[x.s] || []).push(x);
    for (let s = 0; s < titles.length; s++) {
        const cat = cats[s - 3];
        const kept = (k) => (rows[k] || []).filter((x) => keptByFilter(x.id, x.foreign));
        const inSection = kept(s);
        const above = cat ? categoriesAbove(cat) : [];
        // with the sections inside it: they fold with it, and it says what goes on in them
        const inTree = cat ? cats.flatMap((c, k) => (c === cat || categoriesAbove(c).includes(cat) ? kept(3 + k) : [])) : inSection;
        // filtered: a section without anything unread leaves no empty heading behind
        if (filtering() && !inTree.length) continue;
        const hidden = above.some((c) => collapsed.has('c:' + c.id));
        const key = cat ? 'c:' + cat.id : builtIn[s];
        // the only section of a list without headings cannot be folded
        const heading = Boolean(cat) || (s === REST && cats.length > 0) || (several && inSection.length > 0);
        const folded = hidden || (heading && collapsed.has(key));
        if (heading) {
            foldable.push(key);
            if (!folded) anyUnfolded = true;
        }
        if (cat) {
            // folded away with a section above it
            if (!hidden) el.chatList.appendChild(categoryHeading(cat, inTree, above.length));
        } else if (s === REST && cats.length) {
            // "No section": also the place to drop a chat that is to leave its section, so it stands while sections
            // exist; it folds like the others (#91), but cannot be dragged or renamed
            el.chatList.appendChild(categoryHeading({ id: '', name: titles[s] }, inSection));
        } else if (heading) el.chatList.appendChild(categoryHeading({ id: '', key, name: titles[s] }, inSection));
        // a folded section hides all its chats, the open one too (wish of the user, 2026-11-29)
        // … except a flagged one (wish of the user, 2026-12-12); "Flagged" itself hides them, unless the filter asks for them
        const keepFlagged = s !== 2 || listFilters.has('flagged');
        for (const { id, foreign: other } of inSection) {
            const b = other || isGroup(id) || isPerson(id) ? null : bot(id);
            const shown = !folded || (!other && keepFlagged && flaggedRow(id));
            if (b && conversationsOf(b).length) {
                foldable.push(id);
                if (shown && !collapsed.has(id)) anyUnfolded = true;
            }
            if (shown) appendRow(id, other, s < 3);
        }
    }
    finishList();
}

/** The list on screen while renderChatList draws the new one into el.chatList; null otherwise. @type {HTMLElement | null} */
let liveList = null;

// The figures (agent-figure.js) number their gradients on every drawing: the same figure drawn again differs only there
const FIGURE_IDS = /af\d+-/g;

/** Whether a row drawn anew shows exactly what the row on screen shows. @param {Element} a @param {Element} b */
function sameRow(a, b) {
    if (a.isEqualNode(b)) return true;
    if (!b.querySelector('.avatar.figure') || a.tagName !== b.tagName || a.className !== b.className) return false;
    return a.outerHTML.replace(FIGURE_IDS, '') === b.outerHTML.replace(FIGURE_IDS, '');
}

/**
 * Puts the list drawn by renderChatList on screen, keeping every row that did not change: with several bots working
 * only their rows change, and replacing all others as well (their pictures and figures) on every status frame cost
 * style, layout and painting of the whole list each time (2026-12-21). Rows that changed or moved come from the new
 * drawing; a row of a chat that only moved is taken along as it is.
 */
function commitList() {
    const live = liveList;
    if (!live) return;
    const fresh = el.chatList;
    liveList = null;
    el.chatList = live;
    const old = new Map();
    for (const c of /** @type {HTMLCollectionOf<HTMLElement>} */ (live.children)) if (c.dataset.chat && !old.has(c.dataset.chat)) old.set(c.dataset.chat, c);
    const used = new Set();
    let cur = live.firstElementChild;
    // a copy: the rows taken over leave `fresh` while this goes through them
    for (const n of /** @type {HTMLElement[]} */ (Array.from(fresh.children))) {
        if (cur && sameRow(cur, n)) {
            used.add(cur);
            cur = cur.nextElementSibling;
            continue;
        }
        const before = n.dataset.chat ? old.get(n.dataset.chat) : null;
        const keep = before && !used.has(before) && before !== cur && sameRow(before, n) ? before : null;
        if (keep) used.add(keep);
        live.insertBefore(keep || n, cur);
    }
    while (cur) {
        const next = cur.nextElementSibling;
        cur.remove();
        cur = next;
    }
}

/** One chat of the list with its further conversations; a chat of another account or a person on its own. */
function appendRow(id, other, away = false) {
    if (other) {
        el.chatList.appendChild(foreignRow(other));
        return;
    }
    if (stepsTo(id, id)) stepOrder.push(id);
    if (isPerson(id)) {
        el.chatList.appendChild(personRow(id));
        return;
    }
    const { li, subs, closed } = chatRow(id, false, away);
    el.chatList.appendChild(li);
    // collapsed: only conversations that are open in a pane right now or flagged stay visible
    for (const cid of subs) {
        const shown = !closed || paneFor(cid) || isFlagged(cid);
        if (shown) el.chatList.appendChild(conversationRow(cid));
        // under a filter the bot's row stands for its folded chats that pass it
        if ((shown || filtering()) && stepsTo(cid, id)) stepOrder.push(cid);
    }
}

/**
 * "All read" next to "+ New", only while something is unread: one tap reads every own chat (wish of the user,
 * 2026-12-05; since 2026-12-11 a button beside "+ New" instead of a link below it). The tooltip says how many.
 */
function readAllButton(count) {
    let k = /** @type {HTMLButtonElement | null} */ (el.newBar.querySelector('.read-all'));
    if (!k) {
        // built anew after a language change: buildNewMenu() replaces the bar's children
        k = /** @type {HTMLButtonElement} */ (node('button', 'btn read-all'));
        k.type = 'button';
        k.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.check}</svg>`;
        k.appendChild(node('span', '', t('list.readAll')));
        k.addEventListener('click', () => markAllRead(allChats()));
        el.newBar.appendChild(k);
    }
    k.hidden = !count;
    k.title = tn('list.readAllTitle', count);
}

/** What follows the chats: "New" at the bottom, the fold button, the unread count, the dots above open chats. */
function finishList() {
    el.chatList.appendChild(el.listNew);
    commitList();
    renderFoldButton();
    const unread = allChats().filter(showsUnread);
    readAllButton(unread.length);
    unreadBadge(unread.length + otherUnreadCount());
    // the tabs above an open bot chat show the same running and unread dots
    for (const p of panes) if (p.chatId) renderConversationTabs(p);
    renderReadDots();
    keepOpenPlaces();
    renderStepArrows();
    // the team map shows the same bots and their state
    refreshTeamMap();
    refreshRoutinePlan();
}

/**
 * The row of a bot or a team chat: picture, name with field of work or role, state or last message, time, model and
 * badges; also the search's hits for bots (wish of the user, 2026-11-30). `subs` are the bot's further chats, `closed`
 * whether they are folded away.
 */
/** `away`: listed at the top (running, unread, flagged) instead of in its section, which the row then names (#125). */
function chatRow(id, flat = false, away = false) {
    const g = isGroup(id) ? group(id) : null;
    const b = g ? null : bot(id);
    // "Chats" (flat): a bot's further chat is a row like its main chat, with its title after the bot's name
    const sub = flat && isConversation(id);
    const li = node('li');
    li.dataset.chat = id;
    markOpen(li, id);
    const av = rowAvatar('avatar' + (g ? ' group' : ''), g || b, sub ? b.id : id, id);
    const info = node('div', 'info');
    const name = node('div', 'name', (g || b).name);
    const section = flat || away ? state.categories.find((c) => c.id === categoryOf(g ? id : b.id))?.name : '';
    const tag = [sub ? conversationTitle(id) : b && (b.area || b.role), section].filter(Boolean).join(' · ');
    if (tag) name.appendChild(node('small', '', ' · ' + tag));
    const { state: st, activity } = chatStatus(id);
    // what the bots on its jobs ask, shown in this chat too (Bot.gatherAsks)
    const gathered = gatheredApprovals(id).length;
    const open = openApprovals(id).length + gathered;
    const where = b ? machineOfChat(id) : null;
    const sleeping = b && !where && st === 'idle';
    const behind = st === 'idle' ? backgroundOf(id) : [];
    // done here, but a job to another bot still open: its answer comes back into this chat (#58)
    const out = st === 'idle' && !behind.length ? jobsOutOf(id) : [];
    const last = node('div', 'last',
        st === 'waiting' || (gathered && st === 'idle') ? '⏳ ' + t('status.waitingForYou') : st === 'thinking' ? activity
            : behind.length ? backgroundText(behind)
            : out.length ? '⏳ ' + t('list.waitingForBots', { names: [...new Set(out.map((j) => senderName(j.to.botId)))].join(', ') })
            : sleeping ? '💤 ' + (chatHomeOf(id) || b.machine ? t('list.sleepingMachineOff', { machine: upper(chatHomeOf(id) || b.machine) }) : t('list.sleepingNoMachine'))
                : (state.last[id] || (sub ? t('list.noMessageYet') : g ? tn('list.bots', g.members.length) : shortFolder(b.folder))));
    if (sleeping) last.classList.add('sleeping');
    if (st !== 'waiting' && st !== 'thinking' && behind.length) last.title = backgroundTitle(behind);
    showDraft(last, id);
    if (st === 'thinking' || behind.length) last.classList.add('working');
    if (st === 'waiting') last.classList.add('waiting');
    // the picture framed too, like the tiles and the team map (wish of the user, 2026-12-14)
    if (st === 'waiting') av.classList.add('waiting');
    if (out.length) last.classList.add('delegated');
    info.append(name, last);
    const meta = node('div', 'meta');
    timeBadge(meta, flat ? state.lastTs[id] || '' : latest(id));
    const tags = node('div', 'tags');
    if (b) tags.appendChild(modelBadge(id));
    if (where && state.online.length > 1) tags.appendChild(node('span', 'machine-badge', upper(where)));
    if (tags.firstChild) meta.appendChild(tags);
    // side by side in one line, so git, queue and conversations do not make the row higher
    const icons = node('div', 'meta-icons');
    const git = b && !sub ? gitCountOf(b) : null;
    if (git && git.count) icons.appendChild(gitBadge(b, git));
    if (isMuted(id)) icons.appendChild(node('span', 'muted-badge', '🔕'));
    if (isFlagged(id)) icons.appendChild(flagBadge(id));
    if (open) icons.appendChild(node('span', 'badge', String(open)));
    // a background task: the dot pulses like a running job until it ends
    // no dot while it waits for another bot: the line says so
    else if (st !== 'idle' || behind.length || !waitsForBot(id)) icons.appendChild(unreadDot(id, st === 'idle' && isUnread(id) ? 'new' : behind.length ? 'thinking background' : st));
    if (showsUnread(id)) li.classList.add('unread');
    queueBadge(icons, id);
    contextBadge(icons, id);
    meta.appendChild(icons);
    const subs = b && !flat ? byTime(conversationsOf(b)) : [];
    const closed = subs.length > 0 && collapsed.has(id);
    if (subs.length) {
        // collapsed: dot on the button when something runs or something new waits in a hidden conversation
        const important = closed && subs.some((c) => chatStatus(c).state !== 'idle' || backgroundOf(c).length || showsUnread(c));
        const button = node('button', 'collapse' + (closed ? ' closed' : '') + (important ? ' important' : ''));
        button.type = 'button';
        button.title = closed ? tn('list.showConversations', subs.length) : t('list.hideConversations');
        button.setAttribute('aria-label', button.title);
        button.setAttribute('aria-expanded', String(!closed));
        button.innerHTML = `<span>${subs.length}</span><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>`;
        button.addEventListener('click', (ev) => { ev.stopPropagation(); toggleConversations(id); });
        icons.appendChild(button);
    }
    li.append(av, info, meta);
    openOnClick(li, id, () => liveConversation(id, subs));
    return { li, subs, closed };
}

/** The flag of a flagged chat (isFlagged), in its row of the list: with the number of its answers marked open (#117). */
function flagBadge(chatId) {
    const k = node('span', 'flag-badge');
    const n = openMarks(chatId).length;
    k.title = n ? tn('marks.openCount', n) : t('list.flaggedTitle');
    k.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.flag}</svg>`;
    if (n) k.appendChild(node('span', 'flag-count', String(n)));
    return k;
}

/** The chats with something unread: on the app's icon and as the number on the tab "Bots". */
function unreadBadge(n) {
    setBadge(n);
    el.tabBotsBadge.textContent = String(n);
    el.tabBotsBadge.hidden = n === 0;
    el.tabBots.title = n ? tn('list.unreadChats', n) : t('tabs.bots');
    // and next to the back arrow of an open chat on the phone, as WhatsApp does (wish of the user, 2026-12-02)
    for (const p of panes) {
        const c = p.el.backCount;
        c.textContent = n > 99 ? '99+' : String(n);
        c.hidden = n === 0;
        p.el.btnBack.title = n ? tn('list.unreadChats', n) : '';
    }
}

/**
 * The favorites as large round tiles in a row at the top of the list, scrolling sideways when they do not fit: a dot
 * for something unread in a chat that is through, a ring while the bot works or waits for you, the number of open
 * questions. A tap opens the chat, a long press its menu (both through the list's handlers: every tile is an li with
 * data-chat).
 */
function favoriteStrip(ids) {
    const strip = node('li', 'fav-strip');
    const row = node('ul', 'fav-row');
    for (const id of ids) {
        const g = isGroup(id) ? group(id) : null;
        const who = g || bot(id) || (isPerson(id) ? person(id) : null);
        if (!who) continue;
        const subs = bot(id) ? conversationsOf(bot(id)) : [];
        const chats = [id, ...subs];
        const st = chats.map((c) => chatStatus(c).state);
        const busy = st.includes('waiting') ? 'waiting' : st.includes('thinking') || chats.some((c) => backgroundOf(c).length) ? 'thinking' : '';
        const tile = node('li', 'fav-tile' + (busy ? ' ' + busy : ''));
        tile.dataset.chat = id;
        markOpen(tile, id);
        const av = node('div', 'avatar' + (g ? ' group' : isPerson(id) ? ' person' : ''));
        fillAvatar(av, who, id);
        const ring = node('div', 'fav-ring');
        ring.appendChild(av);
        const open = chats.reduce((n, c) => n + openApprovals(c).length, 0);
        if (open) ring.appendChild(node('span', 'badge', String(open)));
        else if (!isMuted(id) && chats.some(isUnreadDone)) ring.appendChild(node('i', 'dot new'));
        tile.append(ring, node('span', 'fav-name', who.name));
        // a bot's field of work below its name, shortened, not its role; the whole of it in the tooltip (wishes of the
        // user, 2026-12-10)
        const area = (bot(id)?.area || '').trim();
        if (area) tile.append(node('span', 'fav-area', area));
        tile.title = area ? `${who.name} · ${area}` : who.name;
        // A tap goes where something waits: an open question, else the newest finished and unread chat, which may be
        // one of the bot's conversations; otherwise its main chat
        openOnClick(tile, id, () => attentionChat(chats));
        row.appendChild(tile);
    }
    strip.appendChild(row);
    // The list is drawn anew on every change: the row keeps where it was scrolled to instead of jumping back to the
    // start (bug report of the user, 2026-12-10)
    row.addEventListener('scroll', () => { favScroll = row.scrollLeft; }, { passive: true });
    queueMicrotask(() => { if (row.isConnected) row.scrollLeft = favScroll; });
    return strip;
}
let favScroll = 0;

/**
 * How long after the page started an empty list of machines still means "on its way" rather than "none": the desktop
 * app's own backend connects some seconds after its setup (it restarts for the provider chosen), a woken machine
 * too. The loading bar until then, not "no machine reachable".
 */
const MACHINE_GRACE_MS = 45_000;
const pageStarted = Date.now();
let graceTimer = null;

/** True while the grace time runs; renders the list once more when it ends, so the note comes if still nobody is there. */
function machineMayCome() {
    const left = pageStarted + MACHINE_GRACE_MS - Date.now();
    if (left <= 0) return false;
    graceTimer ??= setTimeout(() => renderChatList(), left + 50);
    return true;
}

/** No connection to the relay for a while: where it tries, that it keeps trying, and a button to try now. */
function listOffline() {
    const box = node('li', 'welcome list-offline');
    let host = '';
    try { host = new URL(relayAddress() || location.href).host; } catch { /* no address to show */ }
    box.append(node('h2', '', t('list.offlineTitle')), node('p', 'welcome-intro', t(host ? 'list.offlineText' : 'list.offlineTextNoHost', { relay: host })));
    const again = node('button', 'btn primary', t('list.reconnect'));
    again.type = 'button';
    again.addEventListener('click', () => reconnectNow());
    box.append(again, node('p', 'hint', t('list.offlineRetry')));
    return box;
}

function listLoading() {
    const li = node('li', 'list-loading', t('list.loading'));
    li.appendChild(node('div', 'loading-bar'));
    return li;
}

/**
 * Another account than the relay's owner while none of its machines is awake: starting a backend is not its business
 * (the owner's first steps say "npm start"), and its bots and the people it can write to come from those machines.
 */
function noMachineStart() {
    const box = node('li', 'welcome');
    // An account set up with a setup link runs on its own computer only, not on the inviter's (wish of the user,
    // 2026-12-04): the note speaks of that computer, and the desktop app shown as a mere window offers to become it
    const own = Boolean(state.account?.setupBy);
    box.append(node('h2', '', t(own ? 'account.ownMachineTitle' : 'account.noMachineTitle')), node('p', 'welcome-intro', t(own ? 'account.ownMachineText' : 'account.noMachineText')));
    if (own && desktopMachine) {
        box.appendChild(node('p', 'welcome-intro', t('account.ownMachineHere')));
        const k = node('button', 'btn primary', t('account.setUpThisComputer'));
        k.type = 'button';
        k.addEventListener('click', () => { k.disabled = true; send({ type: 'machine_own' }); });
        box.appendChild(k);
    }
    return box;
}

/**
 * The first start after the setup: no bot yet. Says what a bot is in plain words (for people who never coded) and opens
 * the editor for a new bot, which then sets itself up in its chat by asking what it should help with.
 */
function firstBotStart() {
    const box = node('li', 'welcome first-bot');
    box.append(node('h2', '', t('list.firstBotTitle')), node('p', 'welcome-intro', t('list.firstBotText')));
    const k = node('button', 'btn primary', t('list.firstBotButton'));
    k.type = 'button';
    k.addEventListener('click', () => openEditor(null));
    box.appendChild(k);
    return box;
}

/** The start of an account without bots or chats: whom it can write to. */
function peopleStart() {
    const box = node('li', 'welcome');
    box.append(node('h2', '', t('people.startTitle')), node('p', 'welcome-intro', t('people.startText')));
    for (const p of state.people) {
        const b = node('button', 'primary small', p.name);
        b.type = 'button';
        b.addEventListener('click', () => openChat('p:' + p.id));
        box.append(b);
    }
    return box;
}

/** Contact requests from other relays, on top of the list: who asks, from where, their one message, the answers. */
function requestRows() {
    const requests = contactRequests();
    if (!requests.length) return [];
    return [node('li', 'section', t('contacts.requests')), ...requests.map((c) => {
        const li = node('li', 'contact-request');
        li.dataset.request = c.address;
        const av = node('div', 'avatar person');
        fillAvatar(av, { id: c.address, name: c.name, avatar: c.avatar }, 'p:' + c.address);
        const info = node('div', 'info');
        // the address in full: a name is free to choose, the address is what the other relay vouches for
        info.append(node('div', 'name', c.name), node('div', 'address', c.address), node('div', 'last', state.last['p:' + c.address] || ''));
        li.append(av, info, requestActions(c.address));
        // an answer is no tap on a chat: the backend's list draws right away instead of after the tap lock
        li.addEventListener('click', () => { listTap.active = false; }, true);
        return li;
    })];
}

/** A chat with another person: name, last message, time, unread; no model, machine or queue, nobody works there. */
function personRow(id) {
    const who = person(id);
    const li = node('li', 'person');
    li.dataset.chat = id;
    markOpen(li, id);
    const av = node('div', 'avatar person');
    fillAvatar(av, who, id);
    const info = node('div', 'info');
    const name = node('div', 'name', who.name);
    name.appendChild(node('small', '', ' · ' + (who.remote ? relayLabel(who.id) : t('people.badge'))));
    const last = node('div', 'last', state.last[id] || t('people.noMessages'));
    showDraft(last, id);
    info.append(name, last);
    const meta = node('div', 'meta');
    timeBadge(meta, latest(id));
    const icons = node('div', 'meta-icons');
    if (isMuted(id)) icons.appendChild(node('span', 'muted-badge', '🔕'));
    if (isFlagged(id)) icons.appendChild(flagBadge(id));
    icons.appendChild(unreadDot(id, isUnread(id) ? 'new' : 'idle'));
    if (isUnread(id)) li.classList.add('unread');
    meta.appendChild(icons);
    li.append(av, info, meta);
    openOnClick(li, id);
    return li;
}

/** A steady colour per account for its badge in the list. */
function accountHue(id) {
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
    // the golden angle spreads neighbouring values over the circle
    return Math.round((h * 137.508) % 360);
}

/**
 * A bot or group of another account this device is signed in to: name with the account's badge, what it does or
 * said last, time and unread. A tap opens it in that account.
 * @param {ReturnType<typeof otherRows>[number]} r
 */
function foreignRow(r) {
    const li = node('li', 'other-account');
    li.dataset.chat = r.id;
    li.dataset.account = r.account.id;
    if (r.relay) li.dataset.relay = r.relay.url;
    const av = node('div', 'avatar' + (r.group ? ' group' : ''));
    fillAvatar(av, r.item, r.id);
    const info = node('div', 'info');
    const name = node('div', 'name', r.item.name);
    if (!r.group && (r.item.area || r.item.role)) name.appendChild(node('small', '', ' · ' + (r.item.area || r.item.role)));
    const label = otherLabel(r);
    const badge = node('span', 'account-badge', label);
    badge.style.setProperty('--account-hue', String(accountHue(r.relay ? r.relay.url : r.account.id)));
    name.appendChild(badge);
    const last = node('div', 'last',
        r.state === 'waiting' ? '⏳ ' + t('status.waitingForYou') : r.state === 'thinking' ? r.activity || t('status.thinking')
            : r.sleeping ? '💤 ' + t('list.sleepingMachineOff', { machine: upper(r.machine) })
                : (r.last || (r.group ? tn('list.bots', (r.item.members || []).length) : shortFolder(r.item.folder || ''))));
    if (r.sleeping) last.classList.add('sleeping');
    if (r.state === 'thinking') last.classList.add('working');
    if (r.state === 'waiting') last.classList.add('waiting');
    info.append(name, last);
    const meta = node('div', 'meta');
    timeBadge(meta, r.ts);
    if (r.approvals) meta.appendChild(node('span', 'badge', String(r.approvals)));
    else meta.appendChild(node('i', 'dot ' + (r.state === 'idle' && r.unread ? 'new' : r.state)));
    if (r.unread) li.classList.add('unread');
    li.append(av, info, meta);
    li.title = t('list.otherAccount', { account: label });
    li.addEventListener('click', () => openOtherChat(r.relay, r.account.id, r.id));
    return li;
}

/**
 * Scrolls the chat list just far enough that the row of the chat shows (a chat opened from a tab, the palette, a
 * notification or a favorite tile); a conversation hidden under its folded bot shows that bot's row. Nothing while the
 * list itself is not on screen (the phone with a chat open).
 */
export function revealInList(id) {
    const list = el.chatList;
    if (!id || list.hidden || !list.clientHeight) return;
    const rows = [...list.querySelectorAll(':scope > li[data-chat]')];
    const b = bot(id);
    const li = rows.find((r) => /** @type {HTMLElement} */ (r).dataset.chat === id) || (b ? rows.find((r) => /** @type {HTMLElement} */ (r).dataset.chat === b.id) : null);
    if (!li) return;
    const box = list.getBoundingClientRect();
    const row = li.getBoundingClientRect();
    if (row.top < box.top) list.scrollTop -= box.top - row.top;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
}

/** A chat with something typed and not sent, also the open one (wish of the user, 2026-12-06): "Draft: …" in its row
    instead of the last message (not while it works). */
function showDraft(last, id) {
    const text = draftOf(id);
    const st = chatStatus(id).state;
    if (!text || st === 'thinking' || st === 'waiting') return;
    last.replaceChildren(node('span', 'draft-label', t('list.draft')), ' ' + text.replace(/\s+/g, ' ').trim());
    last.classList.add('draft');
}

/** The state dot of a row; the dot of something unread says that a tap reads it. */
function unreadDot(id, kind) {
    // read and nothing running: a light dot, a tap marks the chat unread; unread: the orange one marks it read (wishes
    // of the user, 2026-11-30)
    const d = node('i', 'dot ' + (kind === 'idle' ? 'read' : kind));
    if (kind === 'new' || kind === 'idle') {
        const label = t(kind === 'new' ? 'list.markRead' : 'list.markUnread');
        d.title = label;
        d.setAttribute('role', 'button');
        d.setAttribute('aria-label', label);
    }
    return d;
}

/** .active: the open chat. */
function markOpen(li, id) {
    if (id === activePane().chatId) li.classList.add('active');
}

/** With a mouse a row can be dragged onto a section of the list; touch screens keep swiping and the long press instead. */
const canDrag = window.matchMedia('(pointer: fine)');

/** The chat of a favorite that wants attention: open approvals first, then the newest unread; else the first (main). */
function attentionChat(chats) {
    const asking = chats.find((c) => openApprovals(c).length);
    if (asking) return asking;
    const unread = chats.filter(isUnreadDone);
    return unread.length ? byTime(unread)[0] : chats[0];
}

/**
 * Where a tap on a bot's row goes (#73, wishes of the user, 2026-12-04 and 2026-12-10), folded or not: to the main
 * chat while something goes on there (it works, asks or has something unread); else to a conversation of the bot
 * that asks, else the newest one finished and not read yet, else the newest one working; else to the main chat. The
 * tabs above the chat lead back to the main chat with one tap.
 */
function liveConversation(id, subs) {
    const busy = (c) => chatStatus(c).state !== 'idle' || backgroundOf(c).length > 0;
    if (!subs.length || busy(id) || showsUnread(id)) return id;
    const asking = subs.find((c) => openApprovals(c).length);
    if (asking) return asking;
    const done = subs.filter((c) => showsUnread(c) && !busy(c));
    if (done.length) return byTime(done)[0];
    const working = subs.filter(busy);
    return working.length ? byTime(working)[0] : id;
}

/** `target`: which chat a tap opens, decided at the tap (default: the row's own). */
function openOnClick(li, id, target = () => id) {
    li.addEventListener('click', () => openChat(target()));
    if (!canDrag.matches) return;
    li.draggable = true;
    li.addEventListener('dragstart', (ev) => {
        ev.dataTransfer.setData(CHAT_DRAG, id);
        ev.dataTransfer.effectAllowed = 'move';
    });
}

// ---------------------------------------------------------- Swiping in the overview
// Swipe a row (bot or group) to the left: "★ Favorite" appears underneath; from 80 px, releasing toggles the
// favorite and the row springs back. A conversation to the left: into the archive (back via the bot's menu).
// To the right (conversations too): read/unread.
const SWIPE_FAVORITE_PX = 80;

export function setupListSwipe() {
    let g = null;
    let swipeEnd = 0;
    const reset = (li, strip) => {
        li.style.transition = 'transform .18s ease-out';
        li.style.transform = '';
        setTimeout(() => { li.classList.remove('swiped'); li.style.transition = ''; strip.remove(); }, 180);
    };
    el.chatList.addEventListener('touchstart', (ev) => {
        g = null;
        const li = closest(ev, 'li[data-chat]');
        // the favorite tiles scroll sideways instead
        if (!li || li.classList.contains('fav-tile') || ev.touches.length !== 1) return;
        const touch = ev.touches[0];
        g = { li, x: touch.clientX, y: touch.clientY, dx: 0, horizontal: null, strip: null };
    }, { passive: true });
    el.chatList.addEventListener('touchmove', (ev) => {
        if (!g) return;
        const touch = ev.touches[0];
        const dx = touch.clientX - g.x;
        const dy = touch.clientY - g.y;
        if (g.horizontal === null) {
            if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
            g.horizontal = Math.abs(dx) > Math.abs(dy) * 1.5;
            if (!g.horizontal) { g = null; return; }
            g.right = dx > 0;
            // strip behind the row, same height and position
            const c = g.li.dataset.chat;
            // to the right: the flag, set or taken off (wish of the user, 2026-12-17; was read/unread, which the row's
            // dot already switches); to the left a further chat closes, a bot's row becomes a favorite
            g.strip = g.right
                ? node('div', 'swipe-favorite swipe-flag', isFlagged(c) ? t('list.unflag') : t('list.flag'))
                : g.li.classList.contains('sub') ? node('div', 'swipe-favorite swipe-archive', '🗄 ' + t('list.archive'))
                    : node('div', 'swipe-favorite', isFavorite(c) ? '☆ ' + t('list.unfavorite') : '★ ' + t('list.favorite'));
            g.strip.style.top = g.li.offsetTop + 'px';
            g.strip.style.height = g.li.offsetHeight + 'px';
            el.chatList.appendChild(g.strip);
            g.li.classList.add('swiped');
            g.li.style.transition = 'none';
        }
        g.dx = g.right ? Math.max(0, Math.min(160, dx)) : Math.max(-160, Math.min(0, dx));
        g.li.style.transform = `translateX(${g.dx}px)`;
        g.strip.classList.toggle('ready', Math.abs(g.dx) >= SWIPE_FAVORITE_PX);
    }, { passive: true });
    const end = () => {
        if (!g || !g.horizontal) { g = null; return; }
        const { li, strip, dx, right } = g;
        g = null;
        swipeEnd = Date.now();
        reset(li, strip);
        if (Math.abs(dx) < SWIPE_FAVORITE_PX) return;
        if (right) toggleFlag(li.dataset.chat);
        // only once the row has sprung back; then it disappears from the list
        else if (li.classList.contains('sub')) setTimeout(() => closeConversations([li.dataset.chat]), 200);
        else toggleFavorite(li.dataset.chat);
    };
    el.chatList.addEventListener('touchend', end);
    el.chatList.addEventListener('touchcancel', end);
    // The click that follows the swipe must not open the chat
    el.chatList.addEventListener('click', (ev) => {
        if (Date.now() - swipeEnd < 400) { ev.stopPropagation(); ev.preventDefault(); }
    }, true);
}

// ---------------------------------------------------------- Long press in the overview
// A long press on a chat opens its menu at the finger, the same as the ⋮ menu of the open chat; with the mouse a right
// click does. If the finger moves before (scrolling, swiping), there is none.
const LONG_PRESS_MS = 500;
export let rowMenu = null;
/** Puts follow-up content (archive, git changes) into the open row menu at the same place. */
let rowShow = null;

/**
 * Puts content into the menu and places it at (x, y), kept inside the window. On the phone the menu is a page of its own
 * instead (chat.css), with `head` (the chat's picture and name, a folder's name) and a back arrow at the top.
 */
function rowMenuAt(head, x, y, inline = false) {
    return (...buttons) => {
        delete rowMenu.dataset.view;
        const page = !inline && window.innerWidth <= 760;
        rowMenu.classList.toggle('menu-page', page);
        rowMenu.replaceChildren(...(page ? [head()] : []), ...buttons);
        rowMenu.hidden = false;
        if (page) { rowMenu.style.left = rowMenu.style.top = ''; return; }
        const r = rowMenu.getBoundingClientRect();
        rowMenu.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
        rowMenu.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
    };
}

/** What `showRowMenu` calls with the pressed button's data-action; null while a chat's or a folder's menu is open. */
let customAction = null;

/**
 * The row menu for something else than a chat (the files tree): `head()` draws the page head on the phone, `buttons`
 * carry `data-action`, `onAction(action)` gets the pressed one. The menu closes on the press like the others.
 * `inline`: a small menu at the finger on the phone too, no page (the tabs above a chat, wish of the user, 2026-12-04).
 */
export function showRowMenu(head, x, y, buttons, onAction, inline = false) {
    delete rowMenu.dataset.chat;
    delete rowMenu.dataset.category;
    customAction = onAction;
    rowShow = rowMenuAt(head, x, y, inline);
    rowShow(...buttons);
}

/** Badge on a bot with open repos; tapping opens the page with its open changes. */
function gitBadge(b, c) {
    const m = node('button', 'git-badge');
    m.type = 'button';
    m.title = gitCountLabel(c);
    m.setAttribute('aria-label', m.title);
    m.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.git}</svg>`;
    m.appendChild(node('span', '', String(c.count)));
    m.addEventListener('click', (ev) => {
        ev.stopPropagation();
        // the phone shows the list: the page of the bot's repos belongs to the status tab; wider, the panel next to the chat
        if (window.innerWidth <= 760) openGitPage(b);
        else openBotChanges(b.id);
    });
    return m;
}

/** Head of the row menu as a page: back, picture, name (a conversation with its bot below). */
export function rowHead(chatId) {
    const g = isGroup(chatId) ? group(chatId) : null;
    const b = g ? null : bot(chatId);
    const who = isPerson(chatId) ? person(chatId) : null;
    const head = node('div', 'menu-head');
    const back = node('button', 'menu-back');
    back.type = 'button';
    back.title = t('common.back');
    back.setAttribute('aria-label', t('common.back'));
    back.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.back}</svg>`;
    back.addEventListener('click', (ev) => { ev.stopPropagation(); rowMenu.hidden = true; });
    const avatar = node('div', 'avatar');
    fillAvatar(avatar, g || b || who, chatId);
    const title = node('div', 'title');
    title.append(node('strong', '', isConversation(chatId) ? conversationTitle(chatId) : (g || b || who).name));
    if (isConversation(chatId)) title.append(node('span', '', b.name));
    head.append(back, avatar, title);
    return head;
}

export function openRowMenu(chatId, x, y) {
    if (!bot(chatId) && !group(chatId) && !isPerson(chatId)) return;
    customAction = null;
    delete rowMenu.dataset.category;
    rowMenu.dataset.chat = chatId;
    fillChatMenu(rowMenu, chatId);
    rowShow = rowMenuAt(() => rowHead(chatId), x, y);
    rowShow(...rowMenu.childNodes);
}

// ---------------------------------------------------------- Folders of the list
// A folder is a heading the user made (menus.js: new, rename, delete): a tap folds it, a long press opens its menu.

/** The heading of a folder; folded it shows how many chats it hides. */
/**
 * What a folded section hides, as one dot (#91): a chat waiting for you before one working before one unread, over all
 * its chats and their further conversations; muted chats count only while they wait or work. Null for nothing.
 */
function sectionMark(items) {
    let mark = null;
    for (const { id, foreign } of items) {
        if (foreign) continue;
        const b = isGroup(id) || isPerson(id) ? null : bot(id);
        for (const c of [id, ...(b ? conversationsOf(b) : [])]) {
            const st = chatStatus(c).state;
            if (st === 'waiting') return 'waiting';
            if (st === 'thinking' || backgroundOf(c).length) mark = 'thinking';
            else if (!mark && !isMuted(id) && showsUnread(c)) mark = 'new';
        }
    }
    return mark;
}

/**
 * `items`: the chats of the section and of those inside it; `depth`: how many sections it is inside of. A heading with
 * a `key` of its own ("Running now", "Flagged" …) only folds: no menu, and no chat can be dropped on it.
 */
function categoryHeading(c, items, depth = 0) {
    const count = items.length;
    const key = c.key || 'c:' + c.id;
    const closed = collapsed.has(key);
    const li = node('li', 'section category' + (c.id ? '' : ' built-in') + (closed ? ' closed' : ''));
    if (c.key) li.dataset.fold = c.key;
    else li.dataset.category = c.id;
    if (depth) li.style.setProperty('--depth', String(Math.min(depth, 5)));
    li.setAttribute('role', 'button');
    li.setAttribute('aria-expanded', String(!closed));
    li.title = closed ? t('list.showFolder') : t('list.hideFolder');
    li.innerHTML = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    li.appendChild(node('span', 'name', c.name));
    // the folder keeps its bots in place (its menu): a pin after the name
    if (c.id ? c.stay : !c.key && state.settings?.restStay) {
        const pin = node('span', 'stay-pin');
        pin.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.pin}</svg>`;
        pin.title = t('category.stayInFolder');
        li.appendChild(pin);
    }
    if (closed && count) li.appendChild(node('span', 'count', String(count)));
    // folded: a sign of what goes on inside, the strongest first (#91)
    const mark = closed ? sectionMark(items) : null;
    if (mark) {
        const d = node('i', 'dot ' + mark);
        d.title = t(mark === 'waiting' ? 'status.waitingForYou' : mark === 'thinking' ? 'list.sectionWorking' : 'list.sectionUnread');
        li.appendChild(d);
    }
    li.addEventListener('click', () => toggleCollapsed(key));
    // With a mouse a section moves up or down by dragging its heading; "No section" keeps its place at the end
    if (canDrag.matches && c.id) {
        li.draggable = true;
        li.addEventListener('dragstart', (ev) => {
            ev.dataTransfer.setData(FOLDER_DRAG, c.id);
            ev.dataTransfer.effectAllowed = 'move';
        });
    }
    return li;
}

const FOLDER_DRAG = 'application/x-openfolk-folder';

/**
 * Dropping on a folder's heading: a dragged bot or group goes into that folder ("In no folder" takes it out), a
 * dragged folder takes the place of this one, before it in the upper half, after it in the lower, on the same level.
 */
export function setupFolderDrop() {
    const types = (ev) => (ev.dataTransfer ? [...ev.dataTransfer.types] : []);
    const target = (ev) => /** @type {HTMLElement | null} */ (closest(ev, '#chat-list li.section[data-category]'));
    const clear = () => { for (const x of el.chatList.querySelectorAll('.drop-target, .drop-before, .drop-after')) x.classList.remove('drop-target', 'drop-before', 'drop-after'); };
    const after = (ev, li) => { const r = li.getBoundingClientRect(); return ev.clientY > r.top + r.height / 2; };
    el.chatList.addEventListener('dragover', (ev) => {
        const li = target(ev);
        const folder = types(ev).includes(FOLDER_DRAG);
        if (!li || (!folder && !types(ev).includes(CHAT_DRAG)) || (folder && !li.dataset.category)) return clear();
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'move';
        clear();
        li.classList.add(folder ? (after(ev, li) ? 'drop-after' : 'drop-before') : 'drop-target');
    });
    el.chatList.addEventListener('dragleave', (ev) => { if (!el.chatList.contains(/** @type {Node} */ (ev.relatedTarget))) clear(); });
    el.chatList.addEventListener('drop', (ev) => {
        const li = target(ev);
        clear();
        if (!li) return;
        const folder = ev.dataTransfer.getData(FOLDER_DRAG);
        if (folder) {
            ev.preventDefault();
            const beside = state.categories.find((c) => c.id === li.dataset.category);
            // not beside a section inside the dragged one
            if (!beside || folder === beside.id || categoriesAbove(beside).some((c) => c.id === folder)) return;
            setCategoryParent(folder, parentCategory(beside)?.id || '');
            const others = sortedCategories().map((c) => c.id).filter((x) => x !== folder);
            moveCategory(folder, others.indexOf(li.dataset.category) + (after(ev, li) ? 1 : 0));
            renderChatList();
            return;
        }
        const chat = ev.dataTransfer.getData(CHAT_DRAG);
        // Folders hold bots, groups and people; a conversation follows its bot
        if (!chat || chat.includes('~')) return;
        ev.preventDefault();
        if (categoryOf(chat) !== li.dataset.category) setCategory(chat, li.dataset.category || '');
    });
}

/** Head of a folder's menu as a page: back, folder icon, name. */
function categoryHead(id) {
    const c = id ? state.categories.find((x) => x.id === id) : { name: t('list.unfiled') };
    const head = node('div', 'menu-head');
    const back = node('button', 'menu-back');
    back.type = 'button';
    back.title = t('common.back');
    back.setAttribute('aria-label', t('common.back'));
    back.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.back}</svg>`;
    back.addEventListener('click', (ev) => { ev.stopPropagation(); rowMenu.hidden = true; });
    const avatar = node('div', 'avatar category-avatar');
    avatar.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.folder}</svg>`;
    const title = node('div', 'title');
    title.append(node('strong', '', c ? c.name : ''));
    head.append(back, avatar, title);
    return head;
}

/** The menu of a section, at its heading in the list and at its box in the team map (team-map.js). */
export function openCategoryMenu(id, x, y) {
    if (id && !state.categories.some((c) => c.id === id)) return;
    customAction = null;
    delete rowMenu.dataset.chat;
    rowMenu.dataset.category = id;
    // "No section" (#113): only whether its bots stay in place; it cannot be renamed, moved, deleted or led
    if (!id) {
        const on = Boolean(state.settings?.restStay);
        const stay = menuButton(on ? 'check' : 'folder', t('category.stayInFolder'), on ? 'on' : '');
        stay.dataset.action = 'stay';
        stay.setAttribute('role', 'menuitemcheckbox');
        stay.setAttribute('aria-checked', String(on));
        rowShow = rowMenuAt(() => categoryHead(''), x, y);
        rowShow(stay);
        return;
    }
    const rename = menuButton('pencil', t('category.rename'));
    rename.dataset.action = 'rename';
    const remove = menuButton('delete', t('category.delete'), 'danger');
    remove.dataset.action = 'delete';
    // Moving without a mouse (the phone): up and down, where there is room
    const order = siblingsOf(id);
    const at = order.indexOf(id);
    const moves = [];
    if (at > 0) { const up = menuButton('up', t('category.moveUp')); up.dataset.action = 'up'; moves.push(up); }
    if (at < order.length - 1) { const down = menuButton('down', t('category.moveDown')); down.dataset.action = 'down'; moves.push(down); }
    // Whether its bots move up while they work or have something new, or stay in the folder
    const stays = Boolean(state.categories.find((c) => c.id === id)?.stay);
    const stay = menuButton(stays ? 'check' : 'folder', t('category.stayInFolder'), stays ? 'on' : '');
    stay.dataset.action = 'stay';
    stay.setAttribute('role', 'menuitemcheckbox');
    stay.setAttribute('aria-checked', String(stays));
    // the section's lead, drawn above its bots in the team map (team-map.js)
    const lead = menuButton('person', t('category.lead'));
    lead.dataset.action = 'lead';
    // the section it is part of (#139), where there is another one, and a new one inside it
    const parent = menuButton('folder', t('category.parent'));
    parent.dataset.action = 'parent';
    const sub = menuButton('add', t('category.newSub'));
    sub.dataset.action = 'new-sub';
    // a new bot right in this section (#90)
    const add = menuButton('add', t('category.newBot'));
    add.dataset.action = 'new-bot';
    rowShow = rowMenuAt(() => categoryHead(id), x, y);
    rowShow(...(state.manageBots ? [add] : []), sub, ...moves, stay, lead, ...(state.categories.length > 1 ? [parent] : []), rename, remove);
}

/** The ids of the sections on the same level as this one, itself too, in their order. */
function siblingsOf(id) {
    const c = state.categories.find((x) => x.id === id);
    return categoriesIn((c && parentCategory(c)?.id) || '').map((x) => x.id);
}

export function setupListLongPress() {
    rowMenu = node('div', 'menu message-menu');
    rowMenu.id = 'row-menu';
    rowMenu.hidden = true;
    document.body.appendChild(rowMenu);
    swipeBack(rowMenu, {
        allowed: (ev) => rowMenu.classList.contains('menu-page') && !closest(ev, '.git-list'),
        close: () => { rowMenu.hidden = true; },
    });
    rowMenu.addEventListener('click', (ev) => {
        const action = closest(ev, '[data-action]');
        if (!action || !rowMenu.contains(action)) return;
        ev.stopPropagation();
        // archive and open changes put themselves into the menu again
        rowMenu.hidden = true;
        if (customAction) {
            const f = customAction;
            customAction = null;
            f(action.dataset.action);
            return;
        }
        if (rowMenu.dataset.category !== undefined) {
            const id = rowMenu.dataset.category;
            if (!id) {
                if (action.dataset.action === 'stay') toggleRestStay();
                return;
            }
            if (action.dataset.action === 'rename') renameCategory(id);
            else if (action.dataset.action === 'new-bot') openNewBotIn(id);
            else if (action.dataset.action === 'new-sub') newCategory('', id);
            else if (action.dataset.action === 'parent') pickParent(id, ev.clientX, ev.clientY);
            else if (action.dataset.action === 'stay') toggleCategoryStay(id);
            // the choice opens where the menu was: at the heading, a page on the phone
            else if (action.dataset.action === 'lead') pickLead(id, ev.clientX, ev.clientY);
            else if (action.dataset.action === 'up' || action.dataset.action === 'down') {
                const up = action.dataset.action === 'up';
                const level = siblingsOf(id);
                const beside = level[level.indexOf(id) + (up ? -1 : 1)];
                const others = sortedCategories().map((c) => c.id).filter((x) => x !== id);
                if (beside) moveCategory(id, others.indexOf(beside) + (up ? 0 : 1));
                renderChatList();
            } else deleteCategory(id);
            return;
        }
        chatMenuAction(rowMenu.dataset.chat, action.dataset.action, rowMenu, rowShow);
    });
    let g = null;
    const rowOf = (ev) => (ev.target.closest && ev.target.closest('li[data-chat], li.section[data-category]')) || null;
    const openMenuFor = (li, x, y) => (li.dataset.category !== undefined ? openCategoryMenu(li.dataset.category, x, y) : openRowMenu(li.dataset.chat, x, y));
    let pointer = 'mouse';
    // the chat list and the hits of the search above it (an agent found there has the same menu; 2026-12-10)
    for (const list of [el.chatList, el.searchResults]) {
        list.addEventListener('touchstart', (ev) => {
            if (g) clearTimeout(g.timer);
            g = null;
            const li = rowOf(ev);
            if (!li || ev.touches.length !== 1) return;
            const touch = ev.touches[0];
            g = { x: touch.clientX, y: touch.clientY, open: false, timer: 0 };
            g.timer = setTimeout(() => {
                g.open = true;
                if (navigator.vibrate) navigator.vibrate(15);
                openMenuFor(li, g.x, g.y);
            }, LONG_PRESS_MS);
        }, { passive: true });
        list.addEventListener('touchmove', (ev) => {
            if (!g || g.open) return;
            const touch = ev.touches[0];
            if (Math.abs(touch.clientX - g.x) > 10 || Math.abs(touch.clientY - g.y) > 10) { clearTimeout(g.timer); g = null; }
        }, { passive: true });
        const end = (ev) => {
            if (!g) return;
            clearTimeout(g.timer);
            // no click afterwards: it would open the chat and close the menu right away
            if (g.open && ev.cancelable) ev.preventDefault();
            g = null;
        };
        list.addEventListener('touchend', end);
        list.addEventListener('touchcancel', end);
        list.addEventListener('pointerdown', (ev) => { pointer = ev.pointerType; }, true);
        // Android also reports the long press as contextmenu; there the own menu comes from the timer
        list.addEventListener('contextmenu', (ev) => {
            const li = rowOf(ev);
            if (!li) return;
            ev.preventDefault();
            if (pointer !== 'touch') openMenuFor(li, ev.clientX, ev.clientY);
        });
    }
    document.addEventListener('click', (ev) => { if (!rowMenu.contains(ev.target)) rowMenu.hidden = true; });
    for (const list of [el.chatList, el.searchResults]) {
        list.addEventListener('scroll', () => { rowMenu.hidden = true; });
        // the dot of something unread is a button: a tap marks the chat read and does not open it (wish of the user, 2026-11-30)
        list.addEventListener('click', (ev) => {
            const dot = ev.target instanceof Element ? ev.target.closest('li[data-chat] :is(.dot.new, .dot.read, .read-toggle)') : null;
            const li = /** @type {HTMLElement | null} */ (dot && dot.closest('li[data-chat]'));
            if (!li) return;
            ev.stopPropagation();
            ev.preventDefault();
            toggleUnread(li.dataset.chat);
        }, true);
    }
}

// ---------------------------------------------------------- Search across all chats
// One field searches everything at once (wish of the user, 2026-12-01): the agents (names, roles, fields of work of the
// chats) and the routines here, the messages and the names of attachments in the backends; hits replace the chat list,
// grouped by kind, the agents first. A tap opens the chat (and jumps to the message), the routine or the file's chat.
let searchTimer = null;
/**
 * Messages are searched in the last weeks first, newest first, like the palette; `since` is '' once older ones are
 * asked for. `messages` and `files` are null while the backends are still answering.
 */
const sidebar = { since: '', /** @type {any[] | null} */ messages: null, /** @type {any[] | null} */ files: null };

export function onSearchInput() {
    clearTimeout(searchTimer);
    const text = el.search.value.trim();
    const active = text.length >= 1;
    el.searchResults.hidden = !active;
    el.chatList.hidden = active;
    el.listTools.hidden = active;
    if (!active) return;
    sidebar.since = new Date(Date.now() - RECENT_DAYS * 864e5).toISOString();
    // one letter finds agents and routines; the backends only from two on
    sidebar.messages = sidebar.files = text.length < 2 ? [] : null;
    renderSidebarSearch(text);
    if (text.length < 2) return;
    searchTimer = setTimeout(() => {
        send({ type: 'search', text, since: sidebar.since });
        send({ type: 'search', text, files: true });
    }, 250);
}

/** "Search older messages" below the recent hits: the whole history, the hits so far stay until it answers. */
function searchOlderInSidebar() {
    sidebar.since = '';
    sidebar.messages = null;
    renderSidebarSearch(el.search.value.trim());
    send({ type: 'search', text: el.search.value.trim() });
}

/** A hit of a message or a file: the chat's name, the time, the excerpt with the word marked. */
function hitRow(h, text) {
    const li = node('li');
    li.dataset.hit = '';
    const head = node('div', 's-head', chatTitle(h.chatId));
    head.appendChild(node('span', '', clockTime(h.ts)));
    const line = node('div', 's-text');
    if (h.from && (h.from !== 'me' || isGroup(h.chatId))) line.append(`${senderName(h.from)}: `);
    line.append(withMark(h.excerpt, text));
    li.append(head, line);
    li.addEventListener('click', () => openChat(h.chatId, h.id, text));
    return li;
}

/** The hits by kind: agents, messages, files, routines; a kind without hits leaves no heading. */
function renderSidebarSearch(text) {
    const groups = [];
    const add = (title, rows) => { if (rows.length) groups.push(node('li', 'section', title), ...rows); };
    // agents and chats in the full row of the list: picture, role, state, time (wish of the user, 2026-11-30)
    add(t('search.groupAgents'), findChats(text).map((id) => (isPerson(id) ? personRow(id) : isConversation(id) ? conversationRow(id) : chatRow(id).li)));
    if (sidebar.messages && sidebar.since && text.length >= 2) {
        // the last weeks searched: the heading stays, with the way to the older messages below their hits
        const older = node('li', 'search-older');
        older.append(node('div', 's-head', t('palette.older')), node('div', 's-text', t('palette.olderSub', { days: RECENT_DAYS })));
        older.addEventListener('click', searchOlderInSidebar);
        const rows = sidebar.messages.map((h) => hitRow(h, text));
        if (!rows.length) rows.push(node('li', 'empty-small search-none', t('palette.noRecent', { days: RECENT_DAYS })));
        groups.push(node('li', 'section', t('search.groupMessages')), ...rows, older);
    } else add(t('search.groupMessages'), (sidebar.messages || []).map((h) => hitRow(h, text)));
    add(t('search.groupFiles'), (sidebar.files || []).map((h) => hitRow(h, text)));
    add(t('search.groupRoutines'), findRoutines(text).map((r) => searchRow(r.name, `${(bot(r.botId) || { name: '' }).name} · ${r.cron}`, () => openRoutine(r))));
    const waiting = sidebar.messages === null || sidebar.files === null;
    if (waiting) groups.push(node('li', 'empty-hint', t('search.searching')));
    else if (!groups.length) groups.push(node('li', 'empty-hint', t('search.nothingFound', { text })));
    el.searchResults.classList.add('chat-list');
    el.searchResults.replaceChildren(...groups);
}

/** Name of a chat as the search shows it: a conversation with its bot. */
export function chatTitle(chatId) {
    if (isGroup(chatId)) return (group(chatId) || {}).name || chatId;
    if (isPerson(chatId)) return person(chatId).name;
    const b = bot(chatId);
    if (!b) return chatId;
    return isConversation(chatId) ? `${b.name} · ${conversationTitle(chatId)}` : b.name;
}

/** What kind of chat it is, for the search's hits. */
export function chatKind(chatId) {
    return t(isGroup(chatId) ? 'search.kindGroup' : isPerson(chatId) ? 'search.kindPerson' : isConversation(chatId) ? 'search.kindConversation' : 'search.kindBot');
}

/** Whether every word of `query` occurs in `text`, ignoring case. */
export function matchesWords(text, query) {
    const s = text.toLowerCase();
    return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => s.includes(w));
}

/** Chats whose name matches (a bot also by its field of work and role), the list's order. */
export function findChats(query) {
    return allChats().filter((id) => {
        const b = !isGroup(id) && !isPerson(id) && !isConversation(id) ? bot(id) : null;
        return matchesWords([chatTitle(id), b ? b.area || '' : '', b ? b.role || '' : ''].join(' '), query);
    });
}

/** Routines whose name, bot or prompt matches. */
export function findRoutines(query) {
    return state.routines.filter((r) => matchesWords([r.name, (bot(r.botId) || { name: '' }).name, r.prompt].join(' '), query));
}

function searchRow(title, sub, open) {
    const li = node('li');
    li.dataset.hit = '';
    li.append(node('div', 's-head', title), node('div', 's-text', sub));
    li.addEventListener('click', open);
    return li;
}

/** A routine from the search: its bot's page with the routine's editor on top. */
export function openRoutine(r) {
    openInfo(r.botId);
    openRoutineEditor(r);
}

/** Text with the search word highlighted, without innerHTML (contents come from chats). */
function withMark(text, word) {
    const f = document.createDocumentFragment();
    const lower = text.toLowerCase();
    const s = word.toLowerCase();
    let pos = 0;
    for (let i = lower.indexOf(s); i >= 0 && s; i = lower.indexOf(s, pos)) {
        f.append(text.slice(pos, i), node('mark', '', text.slice(i, i + s.length)));
        pos = i + s.length;
    }
    f.append(text.slice(pos));
    return f;
}

// Search in one chat (⋮ "Search in chat"): hits newest first; ▲ jumps to the older, ▼ to the newer one.
// Every pane has its own search (`cs` of the pane: hits, index, timer).

/** @param {Pane} p */
export function openChatSearch(p) {
    p.el.chatSearch.hidden = false;
    p.el.csText.value = '';
    p.cs.hits = [];
    countChatSearch(p);
    p.el.csText.focus();
}

/** @param {Pane} p */
export function closeChatSearch(p) {
    p.el.chatSearch.hidden = true;
    clearTimeout(p.cs.timer);
    p.cs.hits = [];
    p.globalSearch = null;
    removeSearchMarks(p);
}

// Mark the search word in the loaded messages; the hit jumped to more strongly
/** @param {Pane} p */
function removeSearchMarks(p) {
    for (const m of p.el.messages.querySelectorAll('mark.search-mark')) {
        const parent = m.parentNode;
        m.replaceWith(document.createTextNode(m.textContent));
        parent.normalize();
    }
}

/** Search word and the message jumped to: from the chat search, otherwise from the search across all chats. */
function activeSearch(p) {
    if (!p.el.chatSearch.hidden) {
        const hit = p.cs.hits[p.cs.index];
        return { word: p.el.csText.value.trim(), target: hit && hit.id };
    }
    return p.globalSearch || { word: '', target: null };
}

/** @param {Pane} p */
export function setSearchMarks(p) {
    removeSearchMarks(p);
    const { word, target } = activeSearch(p);
    const s = word.toLowerCase();
    if (s.length < 2) return;
    for (const area of p.el.messages.querySelectorAll('.bubble .text, .bubble .content, .bubble .transcript')) {
        const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
        const nodes = [];
        for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.toLowerCase().includes(s)) nodes.push(n);
        for (const n of nodes) {
            const text = n.nodeValue;
            const f = document.createDocumentFragment();
            let pos = 0;
            for (let i = text.toLowerCase().indexOf(s); i >= 0; i = text.toLowerCase().indexOf(s, pos)) {
                f.append(text.slice(pos, i), node('mark', 'search-mark', text.slice(i, i + s.length)));
                pos = i + s.length;
            }
            f.append(text.slice(pos));
            /** @type {Text} */ (n).replaceWith(f);
        }
    }
    const current = target && p.el.messages.querySelector(`[data-eid="${CSS.escape(target)}"], [data-id="${CSS.escape(target)}"]`);
    if (current) for (const m of current.querySelectorAll('mark.search-mark')) m.classList.add('current');
}

/** @param {Pane} p */
export function onChatSearchInput(p) {
    clearTimeout(p.cs.timer);
    const text = p.el.csText.value.trim();
    p.cs.hits = [];
    countChatSearch(p);
    removeSearchMarks(p);
    if (text.length < 2) return;
    const chatId = p.chatId;
    p.cs.timer = setTimeout(() => send({ type: 'search', text, chatId }), 250);
}

/** @param {Pane} p */
function countChatSearch(p) {
    const n = p.cs.hits.length;
    const text = p.el.csText.value.trim();
    p.el.csCount.textContent = text.length < 2 ? '' : n ? `${p.cs.index + 1}/${n}` : '0';
    p.el.csOlder.disabled = !n || p.cs.index >= n - 1;
    p.el.csNewer.disabled = !n || p.cs.index <= 0;
}

/** @param {Pane} p */
export function jumpChatSearch(p) {
    const hit = p.cs.hits[p.cs.index];
    countChatSearch(p);
    if (!hit) return;
    p.jumpTo = hit.id;
    // not in the loaded history: fetch more, jump (and mark) after loading
    if (p.el.messages.querySelector(`[data-eid="${CSS.escape(hit.id)}"], [data-id="${CSS.escape(hit.id)}"]`)) {
        setSearchMarks(p);
        jumpToEntry(p);
    } else {
        loadingBar(p, true);
        askHistory(p.chatId, 5000);
    }
}

/** ▲ (older, +1) and ▼ (newer, -1) in the chat search. @param {Pane} p */
export function stepChatSearch(p, step) {
    const i = p.cs.index + step;
    if (i < 0 || i >= p.cs.hits.length) return;
    p.cs.index = i;
    jumpChatSearch(p);
}

export function renderSearchResult(f) {
    if (f.chatId) {
        const p = paneFor(f.chatId);
        if (!p || p.el.chatSearch.hidden || f.text !== p.el.csText.value.trim()) return;
        p.cs.hits = f.hits;
        p.cs.index = 0;
        jumpChatSearch(p);
        return;
    }
    // the palette's searches (palette.js) answer through the same frame
    renderPaletteResult(f);
    const text = el.search.value.trim();
    if (el.searchResults.hidden || f.text !== text) return;
    // A backend from before `since` answers without it, over the whole history: still hits for the query
    if (!f.files && f.since && f.since !== sidebar.since) return;
    // every awake machine answers for its chats
    const key = (h) => h.chatId + '\n' + h.id;
    const kind = f.files ? 'files' : 'messages';
    const seen = new Set((sidebar[kind] || []).map(key));
    sidebar[kind] = [...(sidebar[kind] || []), ...f.hits.filter((h) => !seen.has(key(h)) && allChats().includes(h.chatId))]
        .sort((a, b) => b.ts.localeCompare(a.ts));
    renderSidebarSearch(text);
}

/** Jumps to a message of the pane's chat; one not in the loaded history is fetched first. @param {Pane} p */
export function jumpToMessage(p, id) {
    p.jumpTo = id;
    if (p.el.messages.querySelector(`[data-eid="${CSS.escape(id)}"], [data-id="${CSS.escape(id)}"]`)) jumpToEntry(p);
    else {
        loadingBar(p, true);
        askHistory(p.chatId, 5000);
    }
}

/** Jumps to the message in `jumpTo` of the pane, if it is in the loaded history. @param {Pane} p @param {ScrollLogicalPosition} [block] */
export function jumpToEntry(p, block = 'center') {
    const id = p.jumpTo;
    p.jumpTo = null;
    if (!id) return;
    // a message, or an open card by the id of its question
    const at = CSS.escape(id);
    const target = /** @type {HTMLElement | null} */ (p.el.messages.querySelector(`[data-eid="${at}"], [data-id="${at}"], .approval[data-approval="${at}"], .approval[data-todo="${at}"]`));
    if (!target) return;
    p.follow = false;
    unfoldJob(target);
    target.scrollIntoView({ block });
    target.classList.remove('highlighted');
    void target.offsetWidth;
    target.classList.add('highlighted');
    p.el.toBottom.hidden = false;
}

/** The model a bot's chat runs on (a conversation can have its own), the name that really runs, never "Default". */
function modelBadge(chatId) {
    const name = modelDisplay(modelOf(chatId), modelsOfChat(chatId));
    const badge = node('span', 'model-badge', name);
    badge.title = name;
    return badge;
}

/** Indented row of a further conversation below its bot. */
function conversationRow(chatId) {
    const li = node('li', 'sub');
    li.dataset.chat = chatId;
    markOpen(li, chatId);
    const info = node('div', 'info');
    info.appendChild(node('div', 'name', conversationTitle(chatId)));
    const { state: st, activity } = chatStatus(chatId);
    const gathered = gatheredApprovals(chatId).length;
    const behind = st === 'idle' ? backgroundOf(chatId) : [];
    const last = node('div', 'last',
        st === 'waiting' || (gathered && st === 'idle') ? '⏳ ' + t('status.waitingForYou') : st === 'thinking' ? activity
            : behind.length ? backgroundText(behind) : (state.last[chatId] || t('list.noMessageYet')));
    if (st !== 'waiting' && st !== 'thinking' && behind.length) last.title = backgroundTitle(behind);
    showDraft(last, chatId);
    if (st === 'thinking' || behind.length) last.classList.add('working');
    if (st === 'waiting') last.classList.add('waiting');
    info.appendChild(last);
    const meta = node('div', 'meta');
    timeBadge(meta, latest(chatId));
    const tags = node('div', 'tags');
    tags.appendChild(modelBadge(chatId));
    meta.appendChild(tags);
    const open = openApprovals(chatId).length + gathered;
    const icons = node('div', 'meta-icons');
    if (isFlagged(chatId)) icons.appendChild(flagBadge(chatId));
    if (open) icons.appendChild(node('span', 'badge', String(open)));
    else if (st !== 'idle' || behind.length || !waitsForBot(chatId)) icons.appendChild(unreadDot(chatId, st === 'idle' && isUnread(chatId) ? 'new' : behind.length ? 'thinking background' : st));
    if (showsUnread(chatId)) li.classList.add('unread');
    queueBadge(icons, chatId);
    contextBadge(icons, chatId);
    meta.appendChild(icons);
    // no buttons on hover (wish of the user, 2026-12-17): closing and read/unread are in the menu of a right click or a
    // long press; a touch screen closes by swiping left
    li.append(node('div', 'sub-mark', '↳'), info, meta);
    openOnClick(li, chatId);
    return li;
}

/**
 * A window as it stands now: once its reset time has passed it is empty until the next report (a turn or
 * "Refresh"), instead of the old figure from before the reset.
 * @param {any} w
 */
export function currentWindow(w) {
    if (w && w.resetsAt && w.resetsAt * 1000 <= Date.now()) return { utilization: 0, reset: true };
    return w;
}

/** A plan's limit reached, unless the time it continues from has passed. */
function limitActive(u) {
    return u.status === 'rejected' && !(u.resetsAt && u.resetsAt * 1000 <= Date.now());
}

let usageTimer = 0;
let usageAsked = 0;

/** Draws the quota again when the next window resets, so the page does not keep the old figure. */
function rescheduleUsage() {
    clearTimeout(usageTimer);
    const times = [state.usage, state.usageCodex].filter(Boolean)
        .flatMap((u) => [u.fiveHour, u.sevenDay, ...(u.models || []), { resetsAt: u.resetsAt }])
        .map((w) => (w && w.resetsAt ? w.resetsAt * 1000 : 0))
        .filter((ms) => ms > Date.now());
    if (!times.length) return;
    usageTimer = window.setTimeout(renderUsage, Math.min(Math.min(...times) - Date.now() + 1000, 2 ** 31 - 1));
}

/** Asks the backend for Claude's limits now ("usage" or "usage_refresh_failed" ends the wait). */
export function refreshUsage() {
    usageAsked = Date.now();
    el.usageRefreshBtn.disabled = true;
    el.usageRefreshBtn.textContent = t('usage.refreshing');
    send({ type: 'usage_refresh' });
    // no answer (backend offline, older backend): the button comes back
    window.setTimeout(() => { if (usageAsked && Date.now() - usageAsked >= 29000) usageRefreshDone(t('usage.refreshNoAnswer')); }, 30000);
}

/** The answer to refreshUsage, or its failure with the reason as a toast. */
export function usageRefreshDone(message) {
    if (!usageAsked) return;
    usageAsked = 0;
    el.usageRefreshBtn.disabled = false;
    el.usageRefreshBtn.textContent = t('usage.refresh');
    if (message) toast(message, 4000);
}

export function renderUsage() {
    const claude = state.usage;
    const codex = state.usageCodex;
    el.usageNone.hidden = !!(claude || codex);
    renderPlanMeter();
    rescheduleUsage();
    const at = [claude, codex].filter(Boolean).map((u) => Date.parse(u.updatedAt)).filter((x) => x > 0);
    el.usageStand.textContent = at.length ? t('usage.asOf', { time: clockTime(Math.max(...at)) }) : '';
    if (!claude && !codex) return;
    el.usage.hidden = false;
    el.usage.innerHTML = '';
    const bar = (label, raw) => {
        const w = currentWindow(raw);
        if (!w) return;
        const p = Math.round(w.utilization * 100);
        const row = node('div', 'usage-bar' + (p >= 90 ? ' critical' : p >= 70 ? ' warning' : ''));
        row.append(node('span', '', label));
        const track = node('span', 'track');
        const fill = node('span', 'fill');
        fill.style.width = Math.min(p, 100) + '%';
        track.appendChild(fill);
        row.append(track, node('span', 'value', p + ' %'));
        // when the window resets: on the status page as text, elsewhere only in the tooltip
        if (w.reset) {
            const when = t('usage.wasReset');
            row.title = when;
            row.append(node('span', 'usage-reset', when));
        } else if (w.resetsAt) {
            const when = t('usage.resets', { time: clockTime(w.resetsAt * 1000) });
            row.title = when;
            row.append(node('span', 'usage-reset', when));
        }
        el.usage.appendChild(row);
    };
    // Claude plan and ChatGPT plan (Codex) have their own limits; the prefix only appears once both are there
    const both = !!(claude && codex);
    el.usage.classList.toggle('two', both);
    for (const [u, name] of [[claude, 'Claude'], [codex, 'Codex']]) {
        if (!u) continue;
        const prefix = both ? name + ' ' : '';
        bar(prefix + t('usage.fiveHours'), u.fiveHour);
        bar(prefix + t('usage.week'), u.sevenDay);
        // models the plan limits on their own (Fable): a weekly bar each, named as the server names them
        for (const m of u.models || []) bar(`${withoutVersion(m.name)} ${t('usage.week')}`, m);
        if (limitActive(u)) {
            const until = u.resetsAt ? new Date(u.resetsAt * 1000).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : t('usage.later');
            el.usage.appendChild(node('div', 'limit', t(name === 'Codex' ? 'usage.codexLimit' : 'usage.planLimit', { time: until })));
        }
        // several own sign-ins: which one the bars show (claude-signins.js and codex-signins.js list all of them in Setup)
        if ((name === 'Claude' || name === 'Codex') && u.signIns?.length > 1) {
            const active = u.signIns.find((x) => x.active);
            el.usage.appendChild(node('div', 'usage-signin', t('usage.signInActive', { name: !active || active.id === 'main' ? t('signIns.own') : active.label })));
        }
        const credits = name === 'Claude' ? overageText(u.overage) : '';
        if (credits) el.usage.appendChild(node('div', 'usage-credits' + (u.overage.active ? '' : ' limit'), credits));
    }
}

/**
 * The line about the sign-in's usage credits (a Claude Team seat, 2026-12-17): on them right now with the month's sum,
 * or why they did not carry on (used up, not allowed); '' for a plan without credits.
 * @param {any} o Usage.overage
 */
export function overageText(o) {
    if (!o) return '';
    const usd = (o.spentMonthUsd || 0).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (o.active) return t('usage.creditsActive', { usd });
    if (o.reason === 'empty') return t('usage.creditsEmpty');
    if (o.reason === 'off') return t('usage.creditsOff');
    return o.spentMonthUsd ? t('usage.creditsMonth', { usd }) : '';
}

/** This device's choice of the limits in the sidebar's head (ids of planWindows), missing = by the subscription. */
export const PLAN_METER_KEY = 'openfolk-plan-meter';

/**
 * Every limit the plans report: Claude's 5 hours, week and the models it limits on their own (Fable), Codex's 5 hours
 * and week. `short` labels the bar in the head, `label` the checkbox in the settings.
 * @returns {{ id: string, short: string, label: string, w: any, rejected: boolean }[]}
 */
export function planWindows() {
    const list = [];
    const both = !!(state.usage && state.usageCodex);
    for (const [u, plan] of /** @type {[any, string][]} */ ([[state.usage, 'claude'], [state.usageCodex, 'codex']])) {
        if (!u) continue;
        const name = plan === 'codex' ? 'Codex' : 'Claude';
        const prefix = both && plan === 'codex' ? 'Cx ' : '';
        const rejected = limitActive(u);
        if (u.fiveHour) list.push({ id: `${plan}:5h`, short: prefix + t('usage.fiveHoursShort'), label: `${name} ${t('usage.fiveHours')}`, w: currentWindow(u.fiveHour), rejected });
        if (u.sevenDay) list.push({ id: `${plan}:week`, short: prefix + t('usage.weekShort'), label: `${name} ${t('usage.week')}`, w: currentWindow(u.sevenDay), rejected });
        for (const m of u.models || []) {
            const model = withoutVersion(m.name);
            list.push({ id: `${plan}:model:${model}`, short: prefix + model, label: `${name} ${model} ${t('usage.week')}`, w: currentWindow(m), rejected });
        }
    }
    return list;
}

/**
 * Without a choice of the device: the two limits that matter on the subscription. On Pro the 5 hours run out first;
 * on the bigger plans (Max, Ultra …) hardly ever, there the week and a model's own week count. Codex only without Claude.
 */
function defaultPlanWindows(all) {
    const ids = all.map((x) => x.id);
    const sub = String(state.accounts?.claude?.subscription || cachedSubscription || '').toLowerCase();
    const small = !sub || /\b(pro|free)\b/.test(sub); // "pro" or "Claude Pro", by the version of Claude Code
    const wanted = small ? ['claude:5h', 'claude:week'] : ['claude:week', ...ids.filter((id) => id.startsWith('claude:model:')), 'claude:5h'];
    const picked = wanted.filter((id) => ids.includes(id));
    for (const id of ['codex:5h', 'codex:week']) if (ids.includes(id)) picked.push(id);
    return picked.slice(0, 2);
}

/** The ids shown in the head: the device's choice, else the default of the subscription. */
export function chosenPlanWindows() {
    const all = planWindows();
    let chosen = null;
    try { chosen = JSON.parse(storage.get(PLAN_METER_KEY) || 'null'); } catch { /* an old value: the default */ }
    return Array.isArray(chosen) ? chosen.filter((id) => all.some((x) => x.id === id)) : defaultPlanWindows(all);
}

/** The plans in the sidebar's head, always in sight: a row per chosen limit with a thin bar and its share. */
export function renderPlanMeter() {
    const chosen = chosenPlanWindows();
    const rows = planWindows().filter((x) => chosen.includes(x.id));
    el.planMeter.hidden = !rows.length;
    const cells = [];
    const lines = [];
    for (const x of rows) {
        const p = Math.round(x.w.utilization * 100);
        const track = node('i', 'track' + (x.rejected || p >= 90 ? ' critical' : p >= 70 ? ' warning' : ''));
        const fill = node('b', 'fill');
        fill.style.width = Math.min(p, 100) + '%';
        track.appendChild(fill);
        cells.push(node('span', 'label', x.short), track, node('span', 'value', p + '%'));
        lines.push(`${x.label} ${p} %` + (x.w.resetsAt ? ` (${t('usage.resets', { time: clockTime(x.w.resetsAt * 1000) })})` : ''));
    }
    el.planMeter.replaceChildren(...cells);
    el.planMeter.title = lines.join('\n');
    el.planMeter.setAttribute('aria-label', lines.join('; '));
    if (!el.settings.hidden) renderPlanMeterChoice();
}

/** The checkboxes in Settings › Appearance: every limit reported so far, the ones in the head ticked. */
export function renderPlanMeterChoice() {
    const all = planWindows();
    const chosen = chosenPlanWindows();
    el.settingsPlanMeterNone.hidden = all.length > 0;
    el.settingsPlanMeter.replaceChildren(...all.map((x) => {
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = x.id;
        cb.checked = chosen.includes(x.id);
        l.append(cb, document.createTextNode(' ' + x.label));
        return l;
    }));
}

/** A checkbox changed: the ticked ones are this device's choice from now on. */
export function savePlanMeterChoice() {
    const ids = [...el.settingsPlanMeter.querySelectorAll('input:checked')].map((cb) => /** @type {HTMLInputElement} */ (cb).value);
    storage.set(PLAN_METER_KEY, JSON.stringify(ids));
    renderPlanMeter();
    showSaved();
}
