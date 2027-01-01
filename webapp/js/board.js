/* OpenFolk web app: the tab "Tasks" (#tasks-page, a page of the frame like the status). The tasks.md of the bots' folders
   (local/src/tasks-file.ts) as a board with the columns Open, In progress, Review and Done, or as the list of the panel
   "For you to do" (todos.js); the points the bots ask of the user (ask_user) above either. The board keeps nothing of
   its own: a card's column follows from the chat "Implement" started for it (Conversation.task) and from what that chat
   does, and moving a card always does something (implement, tick off, back to open). The backend ticks a task off when
   its chat ends with nothing open for the user (agent.ts autoTick), so "Review" holds only what needs the user: an
   approval, a point of ask_user (a review the bot asks for), an error, or a chat that stopped short.
   Decisions of the user, 2026-12-04: .claude/plans/2026-12-04-board-ueber-tasks-md.md */
import { anyJustDone, clearedLine, markJustDone, reviewCleared } from './celebrate.js';
import { el, md, node, state, storage } from './core.js';
import { locale, t, tn } from './i18n.js';
import { openFileOf } from './files.js';
import { bot, fillAvatar, openApprovals, responsibleMachine, send, machineOfChat } from './e2e.js';
import { chatStatus } from './list.js';
import { categoryOf, sortedCategories } from './connection.js';
import { openChat, swipeBack } from './chat.js';
import { archiveConversation, closeGitPage, showPage } from './menus.js';
import { confirmDialog } from './dialogs.js';
import {
    QUADRANTS, rankOf, askBot, blockOf, closeTodos, pendingApprovals, renderApprovalBlock, stuckRepos, itemOf, loadArchive, loadTasks, open as openPoints, openAsks, renderNoticeTodos, requestText, taskArchives, taskBadges, taskFiles, taskText,
    tasksSection, workOn,
} from './todos.js';
import { openItems } from './todo-items.js';
import { avatarButton, headOf, pointTools, questionCard, todoBody } from './ask-card.js';
import { NO_GOAL, goalFilter, goalKeys, goalOptions, inGoal, renderGoals, setGoalFilter, withoutGoal } from './goals.js';

/** @typedef {import('./todos.js').TasksFile} TasksFile */
/** @typedef {{ key: string, line: number, checked: boolean, doing?: boolean, num?: number, tag?: string, marks?: string[], title: string, prio?: number, due?: string, you?: boolean, todo?: string, who?: string[], goals?: string[], quadrant?: string, doneAt?: string }} TaskItem */
/** @typedef {{ name: string, done: boolean, prio?: number, tasks: TaskItem[] }} TaskBlock */
/**
 * One card: the task, the bot whose file it is (or the one working on it), the bots of its folder, its place in the
 * file across all files, its column and the line under its title.
 * @typedef {{ botId: string, bots: string[], key: string, item: TaskItem, block: TaskBlock, index: number, col: string, note: string, chatId: string, todo?: import('./todos.js').Todo, pending: boolean, evaluating?: boolean, archived?: boolean }} Card
 */

const COLS = ['open', 'work', 'review', 'done'];
const SORTS = ['prio', 'due', 'file'];
const VIEW_KEY = 'openfolk.tasksView';
const SORT_KEY = 'openfolk.tasksSort';
/** Cards a column shows before "More": done ones and, across all bots, open ones. */
const DONE_SHOWN = 20;
const OPEN_SHOWN = 30;

/** The one bot the page shows ('' when it shows none, several or people too); follows picked and persons. */
let filter = '';
/**
 * The agents and people of the filter (wish of the user, 2026-12-10: several at once, or a whole section), for this
 * page load; both empty = everyone. A card shows when its bot is picked or it is for a picked person.
 * @type {Set<string>}
 */
const picked = new Set();
/** The picked people by name, lowercase. @type {Set<string>} */
const persons = new Set();

/** After a change of picked or persons: the one bot, if only one is picked. */
function syncFilter() {
    filter = picked.size === 1 && !persons.size ? [...picked][0] : '';
}

/** Runs fn as if nothing were filtered or searched (the badge, a card opened from elsewhere). @template T @param {() => T} fn @returns {T} */
function unfiltered(fn) {
    const keep = [new Set(picked), new Set(persons), query];
    picked.clear();
    persons.clear();
    query = '';
    syncFilter();
    try {
        return withoutGoal(fn);
    } finally {
        for (const id of /** @type {Set<string>} */ (keep[0])) picked.add(id);
        for (const n of /** @type {Set<string>} */ (keep[1])) persons.add(n);
        query = /** @type {string} */ (keep[2]);
        syncFilter();
    }
}

/** Whether a card is in the filter: no filter, its bot picked, or it is for a picked person. @param {Card} c */
function inFilter(c) {
    if (!picked.size && !persons.size) return true;
    if (c.bots.some((id) => picked.has(id))) return true;
    return persons.size > 0 && whoOf(c).names.some((n) => persons.has(n.toLowerCase()));
}
/** The column on a phone, '' = the one that matters most right now. */
let phoneCol = '';
/** The quadrant on a phone, '' = the first one with cards; NO_QUADRANT for the cards without one. */
let phoneQuad = '';
const NO_QUADRANT = '-';
/** Columns showing all their cards. */
const expanded = new Set();
/** Bots whose tasks were asked for, with the machine asked (a machine waking up is asked again). */
const asked = new Map();
/** A card being dragged (wide screens). @type {Card | null} */
let dragging = null;
let frame = 0;

const shown = () => !el.gitPage.hidden && el.gitPage.dataset.page === 'tasks';
const VIEWS = ['board', 'matrix', 'list'];
const view = () => (VIEWS.includes(storage.get(VIEW_KEY)) ? storage.get(VIEW_KEY) : 'board');
const boardSort = () => (SORTS.includes(storage.get(SORT_KEY)) ? storage.get(SORT_KEY) : 'prio');

/** The board's order for every column (one order for all, wish of the user 2026-12-05); the done ones keep the file's (newest on top). */
const sortOf = (/** @type {string} */ col) => (col === 'done' ? 'file' : boardSort());

/** The signed-in person's name ("me"): a card in Review without an assignment is theirs. */
const myName = () => state.account?.name || t('board.me');

/** The people a card can be assigned to: me first, then the people of this account (Settings › Accounts). */
function peopleNames() {
    const out = [myName()];
    for (const p of state.people) if (p?.name && !out.some((n) => n.toLowerCase() === p.name.toLowerCase())) out.push(p.name);
    return out;
}

/** Whom a card is for: its "👤 …", else, in Review, me (shown, not written; wish of the user 2026-12-05). @param {Card} c */
function whoOf(c) {
    if (c.item.who?.length) return { names: c.item.who, assumed: false };
    return { names: c.col === 'review' ? [myName()] : [], assumed: c.col === 'review' };
}

/** A person's avatar by name: their picture where an account of that name has one, else initials. @param {string} name @param {string} [cls] */
function personAvatar(name, cls = 'avatar mini') {
    const av = node('span', cls);
    const low = name.toLowerCase();
    const acc = state.account && state.account.name?.toLowerCase() === low ? state.account : null;
    const p = state.people.find((x) => x?.name?.toLowerCase() === low);
    fillAvatar(av, { name, avatar: p?.avatar || acc?.avatar }, p?.id || acc?.id || name);
    av.title = name;
    return av;
}

/** The search over all tasks (for this page load): words that all have to occur. */
let query = '';
/** "Include archive": the tasks of the tasks-done.md (ticked off 14 days ago or longer) join "Done", for this page load. */
let withArchive = false;
/** @type {HTMLInputElement | null} */
let searchField = null;

/** Whether a task matches the search: number, title, tag, block, bot, due date. @param {TaskItem} x @param {TaskBlock} b @param {string[]} bots */
function matches(x, b, bots) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = [x.num ? `#${x.num}` : '', x.title, x.tag || '', b.name, x.due || '', ...(x.who || []), ...(x.goals || []), ...bots.map((id) => bot(id)?.name || id)].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
}

/** The search field on top of the page: made once, so typing keeps its focus while the page below is drawn anew. */
function searchOf() {
    if (searchField) return searchField;
    const f = /** @type {HTMLInputElement} */ (document.createElement('input'));
    f.type = 'search';
    f.className = 'tasks-search';
    f.placeholder = t('board.search');
    f.setAttribute('aria-label', t('board.search'));
    f.addEventListener('input', () => {
        query = f.value;
        expanded.clear();
        renderTasksPage();
    });
    f.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && f.value) {
            ev.stopPropagation();
            f.value = '';
            query = '';
            renderTasksPage();
        }
    });
    searchField = f;
    return f;
}

/**
 * Where the page was scrolled to while shown. A page hidden in between (a chat opened from a card) starts at the top
 * again in the browser; coming back puts it where it was (wish of the user, 2026-12-06).
 */
let pageScroll = 0;
el.tasksPage.addEventListener('scroll', () => { if (shown() && el.tasksPage.clientHeight) pageScroll = el.tasksPage.scrollTop; }, { passive: true });
/** The same for the body (the board's scroller wider than a phone) and each column's list, which scrolls on its own there. */
let bodyScroll = 0;
/** @type {Record<string, number>} */
let colScroll = {};
el.tasksBody.addEventListener('scroll', (ev) => {
    const x = ev.target;
    if (!shown() || !(x instanceof HTMLElement) || !x.clientHeight) return;
    if (x === el.tasksBody) bodyScroll = x.scrollTop;
    else if (x.classList.contains('board-list')) colScroll[/** @type {HTMLElement} */ (x.closest('.board-col'))?.dataset.col || ''] = x.scrollTop;
}, { capture: true, passive: true });

/** Puts the page, its body and the columns where they were: a redraw (every change of a file) makes them anew. */
function keepScroll() {
    el.tasksPage.scrollTop = pageScroll;
    el.tasksBody.scrollTop = bodyScroll;
    for (const list of el.tasksBody.querySelectorAll('.board-col > .board-list')) {
        const top = colScroll[/** @type {HTMLElement} */ (list.parentElement).dataset.col || ''];
        if (top) list.scrollTop = top;
    }
}

/** The tab "Tasks", optionally for one bot (the panel's button "Board"). @param {string} [botId] */
export function openTasksPage(botId) {
    closeDetail();
    if (pickOpen) setPick(false);
    if (!el.todos.hidden) closeTodos();
    // back to the same board: the same column (phone) and the same place; another bot's board starts on top
    const other = typeof botId === 'string' && botId !== filter;
    if (typeof botId === 'string') {
        picked.clear();
        persons.clear();
        setGoalFilter('');
        if (botId) picked.add(botId);
    }
    for (const id of picked) if (!bot(id)) picked.delete(id);
    syncFilter();
    if (other) phoneQuad = '';
    if (other) [phoneCol, pageScroll, bodyScroll, colScroll] = ['', 0, 0, {}];
    showPage('tasks', false);
    loadAll(true);
    renderTasksPage();
    keepScroll();
}

/** Asks every bot's machine for its tasks.md once (and again on opening the page), so the badge knows the reviews too. */
function loadAll(again = false) {
    for (const b of state.bots) {
        const m = responsibleMachine(b);
        if (!m || (!again && asked.get(b.id) === m)) continue;
        asked.set(b.id, m);
        loadTasks(b.id);
        if (withArchive) loadArchive(b.id);
    }
}

/** Something changed (a file, a chat's state, a point, an approval): drawn once in the next frame, if shown. */
export function refreshBoard() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
        frame = 0;
        if (state.online.length) loadAll();
        renderTasksBadge();
        if (shown()) renderTasksPage();
        // the window opened from the panel, over another page
        else if (detailId) renderDetail();
    });
}

/** The bots of one folder share its tasks.md: one group per machine and folder, in the order of the bots. */
function groups() {
    /** @type {Map<string, string[]>} */
    const by = new Map();
    for (const b of state.bots) {
        // people picked: every folder may hold cards for them
        if (picked.size && !persons.size && !picked.has(b.id)) continue;
        const k = `${b.machine || ''}|${String(b.folder || '').toLowerCase().replace(/[\\/]+$/, '')}`;
        by.set(k, [...(by.get(k) || []), b.id]);
    }
    return [...by.values()];
}

/** Every card of the shown bots, the open points of ask_user and the approvals decide the column. @returns {Card[]} */
function cards() {
    const todos = openPoints();
    /** @type {Card[]} */
    const out = [];
    let base = 0;
    const goals = goalKeys();
    for (const ids of groups()) {
        const owner = ids.find((id) => taskFiles.get(id)?.file);
        const f = owner ? taskFiles.get(owner) : undefined;
        if (!f || !owner) continue;
        let i = 0;
        const fits = (/** @type {Card} */ c) => matches(c.item, c.block, ids) && inFilter(c) && inGoal(c.item, goals);
        for (const b of f.blocks) for (const x of b.tasks) {
            const c = cardOf(ids, owner, f, b, x, base + i++, todos);
            if (c && fits(c)) out.push(c);
        }
        // the tasks-done.md after them, in "Done" only, nothing to do with them but to read
        const archive = withArchive ? taskArchives.get(owner) : undefined;
        for (const x of archive?.tasks || []) {
            const block = { name: (x.doneAt || '').slice(0, 7), done: true, tasks: [] };
            /** @type {Card} */
            const c = { botId: owner, bots: ids, key: x.key, item: x, block, index: base + 50_000 + i++, col: 'done', note: '', chatId: '', pending: false, archived: true };
            if (fits(c)) out.push(c);
        }
        base += 100_000;
    }
    return out;
}

/**
 * A task's card; null for a point of ask_user asked in the chat of another task: that task's card shows it already.
 * @param {string[]} ids @param {string} owner @param {TasksFile} f @param {TaskBlock} b @param {TaskItem} x @param {number} index @param {import('./todos.js').Todo[]} todos @returns {Card | null}
 */
function cardOf(ids, owner, f, b, x, index, todos) {
    /** @type {Card} */
    const c = { botId: owner, bots: ids, key: x.key, item: x, block: b, index, col: 'open', note: '', chatId: '', pending: f.pending.some((p) => p.key === x.key) };
    for (const id of ids) {
        const chat = taskFiles.get(id)?.work[x.key];
        if (chat) {
            c.chatId = chat;
            c.botId = id;
            break;
        }
    }
    if (x.checked || b.done) {
        c.col = 'done';
        return c;
    }
    // "@you"/"@du": waits for the person, in "Review"; a point of ask_user with its steps and the answer
    if (x.todo || x.you) {
        const point = x.todo ? todos.find((p) => p.id === x.todo) : undefined;
        if (point && ids.some((id) => Object.entries(taskFiles.get(id)?.work || {}).some(([k, chat]) => chat === point.chatId && k !== x.key))) return null;
        Object.assign(c, { col: 'review', note: point?.deferred ? t('question.off') : '', ...(point ? { todo: point, chatId: point.chatId, botId: point.botId } : {}) });
        return c;
    }
    // begun by hand ("- [/]" in the file, wish of the user 2026-12-06): in progress without a chat of its own
    if (!c.chatId) {
        if (x.doing) [c.col, c.note] = ['work', t('board.doingByHand')];
        return c;
    }
    const todo = todos.find((p) => p.chatId === c.chatId);
    const status = chatStatus(c.chatId);
    // only evaluated so far ("Evaluate"): still open, with what its chat does; a point it asks still goes to Review
    if (ids.some((id) => taskFiles.get(id)?.evaluating?.includes(x.key)) && !todo && !openApprovals(c.chatId).length) {
        c.evaluating = true;
        c.note = status.state === 'thinking' ? t('board.evaluating') : t('board.evaluated');
        return c;
    }
    if (openApprovals(c.chatId).length) [c.col, c.note] = ['review', t('board.approval')];
    else if (todo) [c.col, c.note, c.todo] = ['review', todo.title, todo];
    else if (status.state === 'thinking') [c.col, c.note] = ['work', status.activity];
    // only a question put off is left: not stopped, waiting for later
    else if (openApprovals(c.chatId, true).length) [c.col, c.note] = ['review', t('question.off')];
    else [c.col, c.note] = ['review', t(status.state === 'error' ? 'board.failed' : 'board.stopped')];
    return c;
}

/**
 * The tasks of a bot's folder that are not done, each with its column as on the board, whatever the board filters
 * (the panel groups them so, wish of the user 2026-12-15). @param {string} botId @returns {Card[]}
 */
export function openCardsOf(botId) {
    const b = bot(botId);
    if (!b) return [];
    const folder = (/** @type {typeof b} */ x) => `${x.machine || ''}|${String(x.folder || '').toLowerCase().replace(/[\\/]+$/, '')}`;
    const ids = [botId, ...state.bots.filter((x) => x.id !== botId && folder(x) === folder(b)).map((x) => x.id)];
    const owner = ids.find((id) => taskFiles.get(id)?.file);
    const f = owner ? taskFiles.get(owner) : undefined;
    if (!f || !owner) return [];
    const todos = openPoints();
    let i = 0;
    /** @type {Card[]} */
    const out = [];
    for (const blk of f.blocks) for (const x of blk.tasks) {
        const c = cardOf(ids, owner, f, blk, x, i++, todos);
        if (c && c.col !== 'done') out.push(c);
    }
    return out;
}

/** @param {Card[]} list @param {string} how */
function sorted(list, how) {
    const due = (/** @type {Card} */ a, /** @type {Card} */ b) => (a.item.due || '9999').localeCompare(b.item.due || '9999');
    const prio = (/** @type {Card} */ a, /** @type {Card} */ b) => rankOf(a.item) - rankOf(b.item) || (a.item.prio || 9) - (b.item.prio || 9);
    return [...list].sort((a, b) => how === 'prio' ? prio(a, b) || due(a, b) || a.index - b.index
        : how === 'due' ? due(a, b) || prio(a, b) || a.index - b.index : a.index - b.index);
}

/**
 * The tab's badge: what waits for the user there, the block "Approvals" (missions, bots, stuck repos), the open questions
 * (without the ones put off) and the cards in "Review" that neither stands for (an error, a stop).
 */
export function renderTasksBadge() {
    const extra = unfiltered(() => cards().filter((c) => c.col === 'review' && !c.todo && !(c.chatId && openApprovals(c.chatId, true).length)).length);
    const n = pendingApprovals().filter((x) => x.mission || x.a.kind !== 'question').length + openAsks().filter((x) => !x.deferred).length + stuckRepos().length + extra;
    el.tabTasksBadge.textContent = String(n);
    el.tabTasksBadge.hidden = n === 0;
    el.tabTasks.title = n ? tn('board.waiting', n) : t('tabs.tasks');
}

// the own picture changed: the cards for "me" show it
document.addEventListener('own-picture', () => renderTasksPage());

/** The page: tools, the points of ask_user, the board or the list. A field being typed in holds it back. */
export function renderTasksPage() {
    if (!shown()) return;
    const active = document.activeElement;
    const search = searchOf();
    if (search.parentElement !== el.tasksPage) el.tasksPage.insertBefore(search, el.tasksPage.firstChild);
    if (active && active !== search && el.tasksPage.contains(active) && /^(TEXTAREA|INPUT)$/.test(active.tagName) && !(active instanceof HTMLInputElement && active.type === 'checkbox')) {
        active.addEventListener('blur', () => refreshBoard(), { once: true });
        return;
    }
    renderApprovalBlock();
    renderNoticeTodos();
    el.tasksPage.classList.toggle('board-view', view() !== 'list');
    el.tasksTools.replaceChildren(...tools());
    // a goal taken out of its file filters no more
    if (goalFilter() && goalFilter() !== NO_GOAL && !goalKeys().has(goalFilter())) setGoalFilter('');
    renderGoals(withoutGoal(cards), () => { phoneCol = phoneQuad = ''; expanded.clear(); renderTasksPage(); });
    const body = view() === 'board' ? boardOf() : view() === 'matrix' ? matrixOf() : listOf();
    el.tasksBody.replaceChildren(...body);
    keepScroll();
    if (detailId) renderDetail();
}

/** @param {string} label @param {string} cls @param {() => void} onClick */
function button(label, cls, onClick) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls, label));
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
}

/** @param {string} label @param {[string, string][]} options @param {string} value @param {(v: string) => void} onChange */
function select(label, options, value, onChange) {
    const s = /** @type {HTMLSelectElement} */ (document.createElement('select'));
    s.setAttribute('aria-label', label);
    s.title = label;
    for (const [v, text] of options) s.appendChild(new Option(text, v, false, v === value));
    s.addEventListener('change', () => {
        s.blur();
        onChange(s.value);
    });
    return s;
}

const sortOptions = () => /** @type {[string, string][]} */ (SORTS.map((s) => [s, t(`board.sort.${s}`)]));

/** Whether the list of the agent picker is open (for this page load). */
let pickOpen = false;

/** Closes the agent picker on a click beside it or Escape. @param {Event} ev */
function pickAway(ev) {
    if (ev instanceof KeyboardEvent ? ev.key !== 'Escape' : el.tasksTools.querySelector('.agent-pick')?.contains(/** @type {Node} */ (ev.target))) return;
    if (ev instanceof KeyboardEvent) ev.stopPropagation();
    setPick(false);
}

/** @param {boolean} on */
function setPick(on) {
    pickOpen = on;
    document.removeEventListener('pointerdown', pickAway, true);
    document.removeEventListener('keydown', pickAway, true);
    if (on) {
        document.addEventListener('pointerdown', pickAway, true);
        document.addEventListener('keydown', pickAway, true);
    }
    renderTasksPage();
    if (on) (/** @type {HTMLElement | null} */ (el.tasksTools.querySelector('.agent-option.on') || el.tasksTools.querySelector('.agent-option')))?.focus();
}

/** One row of the picker: avatar (or the sign for all), name and role. @param {any} b a bot of state.bots, null for all */
function agentRow(b) {
    const row = node('span', 'agent-row');
    const av = node('span', 'avatar agent-avatar' + (b ? '' : ' all'));
    if (b) fillAvatar(av, b, b.id);
    else av.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><circle cx="16.5" cy="9.5" r="2.6"/><path d="M3.5 19c.6-3.2 2.9-5 5.5-5s4.9 1.8 5.5 5M14.5 14.6c2.6-.4 5 1 5.8 4.4"/></svg>';
    const text = node('span', 'agent-text');
    text.appendChild(node('span', 'agent-name', b ? b.name : t('board.allBots')));
    const role = b ? (b.role || b.area || '') : `${tn('board.agentCount', state.bots.length)} · ${tn('board.peopleCount', peopleNames().length)}`;
    if (role) text.appendChild(node('span', 'agent-role', role));
    row.append(av, text);
    return row;
}

/** A row of the picker for a person: avatar, name, "Me" or "Person". @param {string} name */
function personRow(name) {
    const row = node('span', 'agent-row');
    const text = node('span', 'agent-text');
    text.append(node('span', 'agent-name', name), node('span', 'agent-role', t(name === myName() ? 'board.meRole' : 'board.person')));
    row.append(personAvatar(name, 'avatar agent-avatar'), text);
    return row;
}

/**
 * The agent filter (wish of the user, 2026-12-05): a button with avatar, name and role of the chosen agent, its list
 * below it with every agent the same way; on a phone the list opens in the page, not over it.
 */
function agentPicker() {
    const box = node('div', 'agent-pick' + (pickOpen ? ' open' : ''));
    const head = button('', 'agent-pick-btn tasks-filter', () => setPick(!pickOpen));
    head.setAttribute('aria-haspopup', 'listbox');
    head.setAttribute('aria-expanded', String(pickOpen));
    head.setAttribute('aria-label', t('board.filter'));
    head.appendChild(pickedRow());
    head.insertAdjacentHTML('beforeend', '<svg class="agent-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');
    box.appendChild(head);
    if (!pickOpen) return box;
    const list = node('ul', 'agent-menu');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-multiselectable', 'true');
    list.setAttribute('aria-label', t('board.filter'));
    /**
     * A row: a tap on it shows only this one (and closes the list), its box adds it to the others or takes it out.
     * @param {Member[]} members @param {HTMLElement} content @param {string} label @param {string} cls
     */
    const option = (members, content, label, cls = 'agent-option') => {
        const li = node('li', cls === 'agent-option' ? '' : 'agent-menu-head');
        const n = members.filter(isPicked).length;
        const all = members.length > 0 && n === members.length && picked.size + persons.size === members.length;
        const opt = button('', cls + (all || (!members.length && !picked.size && !persons.size) ? ' on' : ''), () => {
            choose(members, 'only');
            setPick(false);
            (/** @type {HTMLElement | null} */ (el.tasksTools.querySelector('.agent-pick-btn')))?.focus();
        });
        opt.setAttribute('role', 'option');
        opt.setAttribute('aria-selected', String(members.length ? n === members.length : !picked.size && !persons.size));
        opt.appendChild(content);
        if (members.length < 2) opt.dataset[members[0]?.person ? 'person' : 'bot'] = members[0]?.bot || (members[0] ? label : '');
        if (members.length) {
            const check = /** @type {HTMLInputElement} */ (document.createElement('input'));
            check.type = 'checkbox';
            check.className = 'agent-check';
            check.checked = n === members.length;
            check.indeterminate = n > 0 && n < members.length;
            check.setAttribute('aria-label', t('board.pickAlso', { name: label }));
            check.addEventListener('change', () => {
                choose(members, check.checked ? 'add' : 'remove');
                const key = check.dataset.key || '';
                renderTasksPage();
                (/** @type {HTMLElement | null} */ (el.tasksTools.querySelector(`.agent-check[data-key="${CSS.escape(key)}"]`)))?.focus();
            });
            check.dataset.key = members.map((m) => m.bot || `p:${m.person}`).join(',') + (cls === 'agent-option' ? '' : '#section');
            li.appendChild(check);
        }
        li.appendChild(opt);
        list.appendChild(li);
    };
    option([], agentRow(null), t('board.allBots'));
    // grouped like the chat list (wish of the user, 2026-12-07): each section with its agents and people, in the
    // list's order, then the agents without one, then me and the people without one; a section's box picks all of
    // them (wish of the user, 2026-12-10)
    const cats = sortedCategories();
    const names = peopleNames();
    const catOfName = (/** @type {string} */ n) => categoryOf(`p:${state.people.find((x) => x?.name === n)?.id || ''}`);
    const botItem = (/** @type {any} */ b) => option([{ bot: b.id }], agentRow(b), b.name);
    const personItem = (/** @type {string} */ n) => option([{ person: n.toLowerCase() }], personRow(n), n);
    /** @param {string} title @param {Member[]} members */
    const section = (title, members) => {
        if (members.length) option(members, node('span', 'agent-menu-title', title), title, 'agent-menu-pick');
        else list.appendChild(node('li', 'agent-menu-head', title));
    };
    for (const c of cats) {
        const bots = state.bots.filter((b) => categoryOf(b.id) === c.id);
        const people = names.filter((n) => n !== myName() && catOfName(n) === c.id);
        if (!bots.length && !people.length) continue;
        section(c.name, [...bots.map((b) => ({ bot: b.id })), ...people.map((n) => ({ person: n.toLowerCase() }))]);
        bots.forEach(botItem);
        people.forEach(personItem);
    }
    const restBots = state.bots.filter((b) => !categoryOf(b.id));
    if (restBots.length && cats.length) section(t('list.unfiled'), restBots.map((b) => ({ bot: b.id })));
    restBots.forEach(botItem);
    section(t('board.people'), []);
    names.filter((n) => n === myName() || !catOfName(n)).forEach(personItem);
    // arrows move through the list
    list.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
        ev.preventDefault();
        const all = [...list.querySelectorAll('.agent-option, .agent-menu-pick')];
        const i = all.indexOf(/** @type {Element} */ (document.activeElement));
        /** @type {HTMLElement} */ (all[(i + (ev.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]).focus();
    });
    box.appendChild(list);
    return box;
}

/** @typedef {{ bot?: string, person?: string }} Member an agent (by id) or a person (by name, lowercase) of the filter */

/** @param {Member} m */
const isPicked = (m) => (m.bot ? picked.has(m.bot) : persons.has(m.person || ''));

/**
 * Changes the filter: only these, these too, or these no more ('only' with none = everyone).
 * @param {Member[]} members @param {'only' | 'add' | 'remove'} how
 */
function choose(members, how) {
    if (how === 'only') {
        picked.clear();
        persons.clear();
    }
    for (const m of members) {
        const set = m.bot ? picked : persons;
        const key = m.bot || m.person || '';
        if (how === 'remove') set.delete(key);
        else {
            set.add(key);
            if (m.bot) loadTasks(m.bot);
        }
    }
    syncFilter();
    phoneCol = phoneQuad = '';
    expanded.clear();
}

/** The button's row: everyone, the one agent or person, a whole section by its name, else how many with their names. */
function pickedRow() {
    if (!picked.size && !persons.size) return agentRow(null);
    if (filter) return agentRow(bot(filter) || { id: filter, name: filter });
    const people = peopleNames();
    const nameOf = (/** @type {string} */ low) => people.find((n) => n.toLowerCase() === low) || low;
    if (!picked.size && persons.size === 1) return personRow(nameOf([...persons][0]));
    const labels = [...[...picked].map((id) => bot(id)?.name || id), ...[...persons].map(nameOf)];
    const catOfName = (/** @type {string} */ n) => categoryOf(`p:${state.people.find((x) => x?.name?.toLowerCase() === n)?.id || ''}`);
    const cat = sortedCategories().find((c) => {
        const bots = state.bots.filter((b) => categoryOf(b.id) === c.id).map((b) => b.id);
        const ppl = people.map((n) => n.toLowerCase()).filter((n) => n !== myName().toLowerCase() && catOfName(n) === c.id);
        return bots.length + ppl.length === picked.size + persons.size && bots.every((id) => picked.has(id)) && ppl.every((n) => persons.has(n));
    });
    const row = agentRow(null);
    /** @type {HTMLElement} */ (row.querySelector('.agent-name')).textContent = cat ? cat.name : tn('board.pickedCount', labels.length);
    const role = row.querySelector('.agent-role') || row.querySelector('.agent-text')?.appendChild(node('span', 'agent-role', ''));
    if (role) role.textContent = labels.join(', ');
    return row;
}

/** The agent filter, Board / List, the order and "New task". */
function tools() {
    const who = agentPicker();
    const views = node('div', 'segmented tasks-view');
    for (const v of VIEWS) {
        const b = button(t(`board.view.${v}`), 'seg' + (view() === v ? ' on' : ''), () => {
            storage.set(VIEW_KEY, v);
            renderTasksPage();
        });
        b.setAttribute('aria-pressed', String(view() === v));
        views.appendChild(b);
    }
    const order = select(t('board.sortBy'), sortOptions(), boardSort(), (v) => {
        storage.set(SORT_KEY, v);
        renderTasksPage();
    });
    order.className = 'tasks-sort';
    const archive = button(t('board.archive'), 'btn small tasks-archive' + (withArchive ? ' on' : ''), () => {
        withArchive = !withArchive;
        if (withArchive) for (const b of state.bots) loadArchive(b.id);
        expanded.delete('done');
        renderTasksPage();
    });
    archive.setAttribute('aria-pressed', String(withArchive));
    archive.title = t('board.archiveHint');
    const add = button('', 'btn small tasks-new', () => openNewTask(filter));
    add.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    add.appendChild(node('span', '', t('tasks.foot.new')));
    add.title = t('tasks.new');
    add.setAttribute('aria-haspopup', 'dialog');
    // the matrix shows no done cards, so no archive either
    return [who, views, order, ...(view() === 'matrix' ? [] : [archive]), add];
}

/** Bots whose machine sleeps and, for one bot, a folder without tasks.md: a line each instead of cards. */
function notes() {
    const out = [];
    for (const ids of groups()) {
        const b = bot(ids[0]);
        if (!b) continue;
        if (!responsibleMachine(b)) {
            if (filter) out.push(node('p', 'empty-small', t('board.asleep', { bot: b.name })));
            continue;
        }
        const f = ids.map((id) => taskFiles.get(id)).find((x) => x?.file);
        if (!f && filter) {
            const section = tasksSection(b.id);
            if (section) out.push(section);
        }
    }
    return out;
}

/** The four columns; on a phone tabs over them and one column at a time. */
function boardOf() {
    const all = cards();
    /** @type {Record<string, Card[]>} */
    const by = { open: [], work: [], review: [], done: [] };
    for (const c of all) by[c.col].push(c);
    const pendingNew = pendingAdds().filter((c) => !goalFilter() || (c.goal || NO_GOAL).toLowerCase() === goalFilter());
    // plans pay into no goal: filtered by one, their column goes
    const plans = goalFilter() ? [] : plansShown();
    const cols = plans.length || (!goalFilter() && plansAny()) ? [...COLS, 'plans'] : COLS;
    const current = (cols.includes(phoneCol) && phoneCol) || (by.review.length ? 'review' : by.work.length ? 'work' : 'open');
    const tabs = node('nav', 'conv-tabs board-tabs');
    tabs.setAttribute('aria-label', t('board.columns'));
    // the plans of the folders as a fifth column, where there are any (wish of the user, 2026-12-10)
    for (const col of cols) {
        const b = button('', 'conv-tab' + (col === current ? ' on' : ''), () => {
            phoneCol = col;
            renderTasksPage();
        });
        const n = col === 'plans' ? plans.length : by[col].length + (col === 'open' ? pendingNew.length : 0);
        b.append(node('span', '', t(`board.col.${col}`)), node('span', 'board-tab-count', String(n)));
        b.dataset.col = col;
        b.setAttribute('aria-pressed', String(col === current));
        if (col === 'done' && anyJustDone(by.done.flatMap(idsOf))) b.classList.add('just-done');
        tabs.appendChild(b);
    }
    const board = node('div', 'board' + (cols.length > 4 ? ' with-plans' : ''));
    board.dataset.col = current;
    const cleared = reviewCleared(JSON.stringify([[...picked].sort(), [...persons].sort(), query, goalFilter()]), by.review.length);
    for (const col of COLS) board.appendChild(columnOf(col, by[col], col === current, col === 'open' ? pendingNew : [], col === 'review' && cleared));
    if (cols.length > 4) board.appendChild(plansColumn(plans, current === 'plans'));
    swipe(board, current, cols, (col) => { phoneCol = col; });
    return [tabs, ...notes(), ...emptyLine(!all.length && !pendingNew.length), board];
}

/** The line over a board without a card: why there is none. @param {boolean} empty */
function emptyLine(empty) {
    return goalFilter() && !query.trim() ? (empty ? [node('p', 'empty-small', t('goals.noCards'))] : [])
        : query.trim() ? (empty ? [node('p', 'empty-small', t('board.searchNone'))] : [])
        : empty && !filter ? [node('p', 'empty-small', t(state.online.length ? 'board.empty' : 'board.offline'))] : [];
}

/**
 * The Eisenhower matrix (wish of the user, 2026-12-30): the open cards of the board by their quadrant ("🧭 A" in the
 * tasks.md), the ones without in a place of their own, never guessed from the priority. Dropping a card into a quadrant
 * writes it; on a phone tabs, one quadrant at a time, and the choice in the card's window.
 */
function matrixOf() {
    const all = cards().filter((c) => c.col !== 'done');
    const pendingNew = pendingAdds().filter((c) => !goalFilter() || (c.goal || NO_GOAL).toLowerCase() === goalFilter());
    const places = [...QUADRANTS, NO_QUADRANT];
    const of = (/** @type {string} */ q) => all.filter((c) => (c.item.quadrant || NO_QUADRANT) === q);
    const adds = (/** @type {string} */ q) => pendingNew.filter((c) => (c.quadrant || NO_QUADRANT) === q);
    const current = phoneQuad || places.find((q) => of(q).length) || 'A';
    const tabs = node('nav', 'conv-tabs board-tabs');
    tabs.setAttribute('aria-label', t('board.view.matrix'));
    const board = node('div', 'board matrix');
    for (const q of places) {
        const name = t(q === NO_QUADRANT ? 'matrix.none' : `matrix.${q}`);
        const list = sorted(of(q), boardSort());
        const waiting = adds(q);
        const count = String(list.length + waiting.length);
        const tab = button('', 'conv-tab' + (q === current ? ' on' : ''), () => { phoneQuad = q; renderTasksPage(); });
        tab.append(node('span', '', q === NO_QUADRANT ? name : q), node('span', 'board-tab-count', count));
        tab.dataset.quadrant = q;
        tab.title = name;
        tab.setAttribute('aria-label', `${name}: ${count}`);
        tab.setAttribute('aria-pressed', String(q === current));
        tabs.appendChild(tab);

        const box = node('section', `board-col quad-${q === NO_QUADRANT ? 'none' : q}` + (q === current ? ' on' : ''));
        box.dataset.col = `quad${q}`;
        box.dataset.quadrant = q;
        const head = node('div', 'board-col-head');
        head.append(node('h3', '', q === NO_QUADRANT ? name : `${q} · ${name}`), node('span', 'board-col-count', count));
        const ul = node('ul', 'board-list');
        for (const c of waiting) ul.appendChild(pendingCard(c));
        const limit = expanded.has(box.dataset.col) ? Infinity : OPEN_SHOWN;
        for (const c of list.slice(0, limit)) ul.appendChild(cardEl(c));
        if (!list.length && !waiting.length) ul.appendChild(node('li', 'board-empty', t(q === NO_QUADRANT ? 'matrix.allSorted' : 'matrix.empty')));
        box.append(head, node('p', 'quad-hint', t(q === NO_QUADRANT ? 'matrix.hint.none' : `matrix.hint.${q}`)), ul);
        if (list.length > limit) box.appendChild(button(t('board.more', { n: list.length - limit }), 'link board-more', () => { expanded.add(box.dataset.col); renderTasksPage(); }));
        dropTarget(box, (c) => !c.pending && (c.item.quadrant || NO_QUADRANT) !== q && canSort(c), (c) => setQuadrant(c, q === NO_QUADRANT ? '' : q));
        board.appendChild(box);
    }
    swipe(board, current, places, (q) => { phoneQuad = q; });
    return [tabs, ...notes(), ...emptyLine(!all.length && !pendingNew.length), board];
}

/** Whether the card's backend can write a quadrant: it came with the goals. @param {Card} c */
const canSort = (c) => !!taskFiles.get(c.botId)?.goals;

/** Writes the quadrant into the card's line, '' takes it away. @param {Card} c @param {string} quadrant */
function setQuadrant(c, quadrant) {
    const b = bot(c.botId);
    if (!b || !state.online.length) return;
    send({ type: 'task_quadrant', botId: c.botId, key: c.key, quadrant }, responsibleMachine(b) || undefined);
}

/** On a phone a swipe sideways goes to the next or the previous column. @param {HTMLElement} board @param {string} current @param {string[]} cols @param {(col: string) => void} go */
function swipe(board, current, cols, go) {
    let x0 = 0, y0 = 0;
    board.addEventListener('touchstart', (ev) => { x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; }, { passive: true });
    board.addEventListener('touchend', (ev) => {
        const dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0;
        if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        const i = cols.indexOf(current) + (dx < 0 ? 1 : -1);
        if (i < 0 || i >= cols.length) return;
        go(cols[i]);
        renderTasksPage();
    }, { passive: true });
}

/** New tasks the bot is still entering, from every shown file. */
function pendingAdds() {
    const out = [];
    for (const ids of groups()) {
        for (const id of ids) {
            for (const c of taskFiles.get(id)?.pending || []) if (c.action === 'add') out.push(c);
        }
    }
    return out;
}

// ---------------------------------------------------------------- Plans (.claude/plans/ of the folders)

/** @typedef {{ file: string, title: string, date?: string, done: boolean }} Plan */
/** @typedef {{ botId: string, bots: string[], plan: Plan }} PlanCard */

/** Every plan of the shown folders, one per folder, newest first. @returns {PlanCard[]} */
function allPlans() {
    /** @type {PlanCard[]} */
    const out = [];
    for (const ids of groups()) {
        const owner = ids.find((id) => taskFiles.get(id)?.plans?.length);
        if (!owner) continue;
        for (const plan of taskFiles.get(owner)?.plans || []) out.push({ botId: owner, bots: ids, plan });
    }
    return out.sort((a, b) => (b.plan.date || '').localeCompare(a.plan.date || ''));
}

/** Whether any shown folder has plans at all (the column stays while all of them are done). */
const plansAny = () => allPlans().length > 0;

/** The plans to show: the open ones, the done ones too with "Include archive"; filtered by the search. */
function plansShown() {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    // plans belong to no person: with people picked only those of picked agents
    return allPlans().filter((p) => (withArchive || !p.plan.done) && (!persons.size || p.bots.some((id) => picked.has(id)))
        && words.every((w) => [p.plan.title, p.plan.file, p.plan.date || '', ...p.bots.map((id) => bot(id)?.name || id)].join(' ').toLowerCase().includes(w)));
}

/** The column "Plans": a card per plan; a tap opens its file, "Done" marks it so in the file. @param {PlanCard[]} list @param {boolean} current */
function plansColumn(list, current) {
    const box = node('section', 'board-col col-plans' + (current ? ' on' : ''));
    box.dataset.col = 'plans';
    const head = node('div', 'board-col-head');
    head.append(node('h3', '', t('board.col.plans')), node('span', 'board-col-count', String(list.length)));
    box.appendChild(head);
    const ul = node('ul', 'board-list');
    const limit = expanded.has('plans') ? Infinity : OPEN_SHOWN;
    for (const p of list.slice(0, limit)) ul.appendChild(planCardEl(p));
    if (!list.length) ul.appendChild(node('li', 'board-empty', t('board.none.plans')));
    box.appendChild(ul);
    if (list.length > limit) box.appendChild(button(t('board.more', { n: list.length - limit }), 'link board-more', () => { expanded.add('plans'); renderTasksPage(); }));
    return box;
}

/**
 * A card's head; where the bot stands at its foot, its picture leads to the bot (wish of the user, 2027-01-01): a button
 * over the picture, since one cannot lie inside the head's own.
 * @param {HTMLElement} head @param {string} botId @param {boolean} foot
 */
function cardMain(head, botId, foot) {
    const main = node('div', 'board-card-main');
    main.appendChild(head);
    if (!foot || !bot(botId)) return main;
    const b = button('', 'board-card-to-bot', () => goToChat(botId));
    b.title = b.ariaLabel = t('todo.openBot', { name: bot(botId)?.name || botId });
    main.appendChild(b);
    return main;
}

/** @param {PlanCard} p */
function planCardEl(p) {
    const li = node('li', 'board-card plan-card' + (p.plan.done ? ' done' : ''));
    li.dataset.plan = p.plan.file;
    li.dataset.bot = p.botId;
    const open = button('', 'board-card-head', () => {
        closeGitPage();
        openFileOf(p.botId, p.plan.file);
    });
    open.title = p.plan.file;
    const top = node('div', 'board-card-top');
    if (p.plan.date) {
        const d = new Date(`${p.plan.date}T00:00:00`);
        top.appendChild(node('span', 'task-num', d.toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })));
    }
    open.append(top, node('div', 'board-card-title', p.plan.title));
    const named = !filter || p.bots.length > 1;
    if (named) {
        const foot = agentRow(bot(p.botId) || { id: p.botId, name: p.botId });
        foot.classList.add('board-card-agent');
        open.appendChild(foot);
    }
    li.appendChild(cardMain(open, p.botId, named));
    const mark = button(t(p.plan.done ? 'tasks.reopen' : 'tasks.done'), 'btn small plan-done', () => {
        const b = bot(p.botId);
        if (b) send({ type: 'plan_done', botId: p.botId, file: p.plan.file, done: !p.plan.done }, responsibleMachine(b) || undefined);
    });
    mark.title = t(p.plan.done ? 'board.planReopenHint' : 'board.planDoneHint');
    const row = node('div', 'todo-actions board-actions');
    row.appendChild(mark);
    li.appendChild(row);
    return li;
}

/** @param {string} col @param {Card[]} list @param {boolean} current @param {import('./todos.js').TaskChange[]} adds @param {boolean} [cleared] emptied just now */
function columnOf(col, list, current, adds, cleared = false) {
    const box = node('section', `board-col col-${col}` + (current ? ' on' : ''));
    box.dataset.col = col;
    const head = node('div', 'board-col-head');
    head.append(node('h3', '', t(`board.col.${col}`)), node('span', 'board-col-count', String(list.length + adds.length)));
    box.appendChild(head);
    const ul = node('ul', 'board-list');
    for (const c of adds) ul.appendChild(pendingCard(c));
    const all = sorted(list, sortOf(col));
    const limit = col === 'done' ? DONE_SHOWN : col === 'open' && !filter ? OPEN_SHOWN : Infinity;
    const cut = expanded.has(col) ? all : all.slice(0, limit);
    for (const c of cut) ul.appendChild(cardEl(c));
    if (!all.length && !adds.length) ul.appendChild(cleared ? clearedLine() : node('li', 'board-empty', t(`board.none.${col}`)));
    box.appendChild(ul);
    if (all.length > cut.length) box.appendChild(button(t('board.more', { n: all.length - cut.length }), 'link board-more', () => { expanded.add(col); renderTasksPage(); }));
    // dropping a card does what the column stands for; "Review" is no target, it waits for the user
    if (col !== 'review') dropTarget(box, (c) => dropAllowed(c, col), (c) => void moveTo(c, col));
    return box;
}

/** A new task its bot is still entering. @param {import('./todos.js').TaskChange} c */
function pendingCard(c) {
    const li = node('li', 'board-card pending');
    li.append(node('div', 'board-card-title', c.title || ''), node('div', 'board-card-note', t('tasks.pending')));
    return li;
}

/** Lets a dragged card be dropped on `box`. @param {HTMLElement} box @param {(c: Card) => boolean} allowed @param {(c: Card) => void} drop */
function dropTarget(box, allowed, drop) {
    box.addEventListener('dragover', (ev) => {
        if (!dragging || !allowed(dragging)) return;
        ev.preventDefault();
        box.classList.add('drop');
    });
    box.addEventListener('dragleave', (ev) => { if (!box.contains(/** @type {Node} */ (ev.relatedTarget))) box.classList.remove('drop'); });
    box.addEventListener('drop', (ev) => {
        ev.preventDefault();
        box.classList.remove('drop');
        const c = dragging;
        dragging = null;
        if (c && allowed(c)) drop(c);
    });
}

/** @param {Card} c @param {string} col */
function dropAllowed(c, col) {
    if (c.col === col || c.pending) return false;
    // a task for the person ("@you"/"@du") only goes to Done: answered (a point) or ticked
    if (forYou(c)) return col === 'done';
    if (col === 'work') return c.col === 'open';
    return col === 'done' || col === 'open';
}

/** A task for the person: a point of ask_user or a task marked "@you"/"@du" by hand. @param {Card} c */
const forYou = (c) => !!(c.item.todo || c.item.you) && c.col !== 'done';

/** What moving a card into a column means. @param {Card} c @param {string} col */
async function moveTo(c, col) {
    // dragged to "In progress": marked as begun in the file ("- [/]"), no chat starts (wish of the user, 2026-12-06)
    if (col === 'work') markDoing(c, true);
    // a card with items is decided item by item, not ticked off
    else if (col === 'done' && c.item.todo && c.todo?.items?.length) openItems(c.todo.id, () => goToChat(c.todo.chatId));
    else if (col === 'done') tick(c, true);
    else if (c.col === 'done') tick(c, false);
    else await backToOpen(c);
}

/** Marks the task as begun ("- [/]") or open again ("- [ ]") in its file. @param {Card} c @param {boolean} doing */
function markDoing(c, doing) {
    const b = bot(c.botId);
    if (!b || !state.online.length) return;
    send({ type: 'task_doing', botId: c.botId, key: c.key, doing }, responsibleMachine(b) || undefined);
}

/** @param {Card} c @param {boolean} done */
function tick(c, done) {
    const b = bot(c.botId);
    if (!b || !state.online.length) return;
    send({ type: 'task_tick', botId: c.botId, key: c.key, done }, responsibleMachine(b) || undefined);
}

/**
 * "Back to open": the task's chat goes to the archive, so the task no longer counts as being worked on; a running one
 * stops first, after asking.
 * @param {Card} c
 */
async function backToOpen(c) {
    // marked as begun in the file: open again there too
    if (c.item.doing) markDoing(c, false);
    if (!c.chatId) return;
    const b = bot(c.botId);
    if (chatStatus(c.chatId).state === 'thinking') {
        if (!(await confirmDialog(t('board.stopConfirm', { title: c.item.title }), { ok: t('board.backToOpen') }))) return;
        send({ type: 'interrupt', chatId: c.chatId }, (b && machineOfChat(c.chatId)) || undefined);
    }
    archiveConversation(c.chatId, true);
    const f = taskFiles.get(c.botId);
    if (f) {
        const work = { ...f.work };
        delete work[c.key];
        f.work = work;
    }
    refreshBoard();
}

/** To the task's chat: the page goes, as from the status page. @param {string} chatId @param {string} [at] an entry or an open card there */
function goToChat(chatId, at) {
    // the task's window lies over everything (body): left open it covered the chat and took every tap
    closeDetail();
    closeGitPage();
    openChat(chatId, at);
}

/** The card's task under each bot of its folder: whose list told of it varies. @param {Card} c */
const idsOf = (c) => c.bots.map((id) => `${id}|${c.key}`);

/** @param {Card} c */
function cardEl(c) {
    const id = `${c.botId}|${c.key}`;
    const li = node('li', `board-card col-${c.col}` + (rankOf(c.item) < 9 ? ` p${rankOf(c.item)}` : '') + (c.pending ? ' pending' : ''));
    li.dataset.task = c.key;
    li.dataset.bot = c.botId;
    if (c.archived) li.classList.add('archived');
    if (!c.pending && !c.archived) {
        li.draggable = true;
        li.addEventListener('dragstart', (ev) => {
            dragging = c;
            ev.dataTransfer?.setData('text/plain', id);
            li.classList.add('dragging');
        });
        li.addEventListener('dragend', () => {
            dragging = null;
            li.classList.remove('dragging');
            for (const x of el.tasksBody.querySelectorAll('.board-col.drop')) x.classList.remove('drop');
        });
    }
    // a tap opens the task's details as a window (on a phone a page of its own), the card itself stays as it is
    const head = button('', 'board-card-head', () => openDetail(c));
    head.setAttribute('aria-haspopup', 'dialog');
    const top = node('div', 'board-card-top');
    if (c.item.num) top.appendChild(node('span', 'task-num', `#${c.item.num}`));
    if (c.item.marks?.length) top.appendChild(node('span', 'task-marks', c.item.marks.join(' ')));
    if (c.item.tag) top.appendChild(node('span', 'task-tag', c.item.tag));
    if (c.archived) top.appendChild(node('span', 'task-archived', t('board.archived')));
    // only who is named in the file: in Review the user is assumed, a pale picture of them made those cards look
    // different from the others (wish of the user, 2026-12-14)
    const who = whoOf(c);
    if (who.names.length && !who.assumed) {
        const box = node('span', 'board-card-who');
        for (const n of who.names.slice(0, 3)) box.appendChild(personAvatar(n));
        box.title = `${t('board.assignee')}: ${who.names.join(', ')}`;
        top.appendChild(box);
    }
    head.appendChild(top);
    head.appendChild(node('div', 'board-card-title', c.item.title));
    const badges = taskBadges(c.item, c.block);
    if (view() === 'matrix') {
        // the place says the quadrant; what the columns of the board say stands on the card
        if (c.item.quadrant) badges.shift();
        if (c.col !== 'open') badges.unshift(node('span', 'task-badge', t(`board.col.${c.col}`)));
    }
    if (badges.length) {
        const row = node('div', 'board-card-badges');
        row.append(...badges);
        head.appendChild(row);
    }
    if (c.pending) head.appendChild(node('div', 'board-card-note', t('tasks.pending')));
    else if (c.note) {
        const note = node('div', 'board-card-note', c.note);
        if (c.col === 'work') note.prepend(node('i', 'board-pulse'));
        else if (c.col === 'review') note.prepend(node('i', 'board-waits'));
        head.appendChild(note);
    }
    // the bot at the foot of the card, as in the picker: avatar, name and role (not when the board shows one bot only)
    const named = !filter || c.bots.length > 1;
    if (named) {
        const foot = agentRow(bot(c.botId) || { id: c.botId, name: c.botId });
        foot.classList.add('board-card-agent');
        head.appendChild(foot);
    }
    li.appendChild(cardMain(head, c.botId, named));
    if (c.col === 'done') markJustDone(li, idsOf(c));
    return li;
}

// ---------------------------------------------------------------- The details of a task

/** The task whose details are open (bot|key), the window and what was typed in its fields. */
let detailId = '';
/** Descriptions sent to the bot and not yet in its file (bot|key → the text before and the new one). */
const sentTexts = new Map();
/** Whether the window shows "New task" instead of a card. */
let creating = false;
/** @type {HTMLElement | null} */
let detailBox = null;
/** @type {Element | null} */
let detailBefore = null;
/** Where the tasks page was scrolled to when the window opened: closing it goes back there (wish of the user, 2026-12-06). */
let detailScroll = 0;

/**
 * What a task's first line says after its title (`**Title** — text` or `Title — text`), without the markers the board
 * shows as properties (due date, people, "@du", the day it was ticked off); '' when the line is only the title. Mirrors
 * describe() in local/src/tasks-file.ts, which ends the title at its bold or else at the first dash.
 * @param {string} first @param {string} title
 */
function leadOf(first, title) {
    let s = first.replace(/^ ?[-*+]\s+\[[ xX/~]\]\s*/, '').replace(/<a\s+id="[^"]*"\s*>\s*<\/a>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
    s = s.replace(/(^|\s)@(?:du|you)(?=\s|$)/gi, ' ')
        .replace(/(\p{L}.*?)\s+🎯\s*[\p{L}\p{N}][\p{L}\p{N}_-]{0,23}(?:\s*,\s*[\p{L}\p{N}][\p{L}\p{N}_-]{0,23}){0,4}(?=\s*(?:$|📅|✅|👤|🧭|fällig\b|due\b|(?:—|--)\s))/iu, '$1 ')
        .replace(/(\p{L}.*?)\s+🧭\s*[A-D](?=\s*(?:$|📅|✅|👤|fällig\b|due\b|(?:—|--)\s))/iu, '$1 ')
        .replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/gu, ' ')
        .replace(/👤\s*[^📅✅<\n]+?\s*(?=📅|✅|<!--|$)/u, ' ')
        .replace(/(?:📅\s*|(?:fällig(?:\s+(?:bis|am))?|due(?:\s+(?:by|on))?)\s*:?\s*)(?:\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4})/iu, ' ');
    const plain = (x) => x.replace(/\*\*|__|`/g, '').replace(/^\[[^\]]{1,24}\](?!\()\s*/, '').trim();
    const head = title.slice(0, 40);
    // the bold that holds the title (a number "**#38**" in front is bold too)
    const bold = head ? [...s.matchAll(/\*\*(.+?)\*\*/g)].find((m) => plain(m[1]).startsWith(head)) : undefined;
    let rest = '';
    if (bold) rest = s.slice((bold.index ?? 0) + bold[0].length);
    else {
        const dash = s.match(/\s+(?:—|--)\s+/);
        if (dash) rest = s.slice((dash.index ?? 0) + dash[0].length);
    }
    return rest.replace(/^[\s—–:-]+/, '').replace(/\s{2,}/g, ' ').trim();
}

/**
 * The description of a task: what its first line says after the title, then the lines below it without their indent.
 * @param {string} text @param {string} title
 */
function descriptionOf(text, title) {
    const [first = '', ...lines] = text.split(/\r?\n/);
    const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => (l.match(/^ */) || [''])[0].length), 8);
    const below = lines.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join('\n').trim();
    return [leadOf(first, title), below].filter(Boolean).join('\n\n');
}

/**
 * The window of a task from outside the board (the panel's list, wish of the user 2026-12-07): the same as a tap on
 * its card, whatever the board filters. @param {string} botId @param {string} key
 */
export function openTaskCard(botId, key) {
    const c = unfiltered(() => cards().find((x) => !x.archived && x.key === key && x.bots.includes(botId)));
    if (c) openDetail(c);
}

/** Opens the details of a card. @param {Card} c */
function openDetail(c) {
    if (c.pending) return;
    detailId = `${c.archived ? 'archive:' : ''}${c.botId}|${c.key}`;
    if (!c.archived && taskText(c.botId, c.key) === undefined) requestText(c.botId, c.key);
    showOverlay();
    renderDetail(true);
}

/** The window over the page, made once: a tap beside it, Escape or a swipe to the right closes it. */
function showOverlay() {
    detailBefore = document.activeElement;
    detailScroll = el.tasksPage.scrollTop;
    if (!detailBox) {
        const overlay = node('div', 'overlay page board-detail-overlay');
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        let pressed = false;
        overlay.addEventListener('pointerdown', (ev) => { pressed = ev.target === overlay; });
        overlay.addEventListener('click', (ev) => { if (ev.target === overlay && pressed) closeDetail(); pressed = false; });
        // on a phone the window is a page: a swipe to the right goes back, as on the other pages
        swipeBack(overlay, {
            allowed: (ev) => !(ev.target instanceof Element && ev.target.closest('textarea, input, select')),
            moved: () => /** @type {HTMLElement} */ (overlay.querySelector('.board-detail') || overlay),
            close: closeDetail,
        });
        detailBox = overlay;
    }
    detailBox.replaceChildren();
    document.body.appendChild(detailBox);
    document.addEventListener('keydown', detailKey, true);
}

/**
 * "New task" in the window of a card (wish of the user, 2026-12-15): title and text on top, then bot, block and due
 * date with a label each, the same as when a card is opened; for the given bot, or one chosen here.
 * @param {string} [forBot]
 */
export function openNewTask(forBot = '') {
    const withFile = state.bots.filter((b) => taskFiles.get(b.id)?.file);
    let botId = forBot && taskFiles.get(forBot)?.file ? forBot : withFile[0]?.id || '';
    detailId = '';
    creating = true;
    showOverlay();
    const box = node('div', 'dialog board-detail board-new');
    const head = node('div', 'board-detail-head');
    const close = button('', 'icon-btn board-detail-close', closeDetail);
    close.setAttribute('aria-label', t('common.close'));
    close.title = t('common.close');
    close.innerHTML = '<svg class="x" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg><svg class="back" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
    const meta = node('div', 'board-detail-meta');
    meta.append(node('span', 'board-detail-col col-open', t('tasks.new')));
    head.append(meta, close);
    box.appendChild(head);
    detailBox?.appendChild(box);
    if (!botId) {
        box.appendChild(node('p', 'empty-small', t('board.noFiles')));
        close.focus();
        return;
    }
    const title = /** @type {HTMLInputElement} */ (document.createElement('input'));
    title.type = 'text';
    title.className = 'board-detail-title-field';
    title.maxLength = 200;
    title.placeholder = t('tasks.titlePlaceholder');
    title.setAttribute('aria-label', t('board.detailTitle'));
    const text = /** @type {HTMLTextAreaElement} */ (document.createElement('textarea'));
    text.className = 'board-detail-text';
    text.rows = 6;
    text.maxLength = 4000;
    text.placeholder = t('tasks.textPlaceholder');
    text.setAttribute('aria-label', t('board.detailText'));
    const grid = node('div', 'board-detail-props');
    const row = (label, control) => {
        const value = node('div', 'board-detail-value');
        value.appendChild(control);
        grid.append(node('span', 'board-detail-label', label), value);
    };
    const block = /** @type {HTMLSelectElement} */ (document.createElement('select'));
    block.setAttribute('aria-label', t('tasks.block'));
    const fillBlocks = () => {
        const f = taskFiles.get(botId);
        const open = (f?.blocks || []).filter((b) => !b.done);
        block.replaceChildren(...(open.length ? open : f?.blocks || []).map((b) => new Option(b.name || t('tasks.noBlock'), b.name)));
    };
    fillBlocks();
    if (!forBot && withFile.length > 1) {
        row(t('board.bot'), select(t('board.bot'), withFile.map((b) => /** @type {[string, string]} */ ([b.id, b.name])), botId, (v) => { botId = v; fillBlocks(); }));
    }
    row(t('tasks.block'), block);
    const due = /** @type {HTMLInputElement} */ (document.createElement('input'));
    due.type = 'date';
    due.className = 'board-due';
    due.setAttribute('aria-label', t('board.dueLabel'));
    row(t('board.dueLabel'), due);
    // on a board filtered to a goal the new task pays into it, unless changed here
    let goal = goalOptions().find(([k]) => k.toLowerCase() === goalFilter())?.[0] || '';
    const goalField = taskFiles.get(botId)?.goals ? goalSelect(goal ? [goal] : [], (v) => { goal = v[0] || ''; }) : null;
    if (goalField) row(t('goals.goal'), goalField);
    let quadrant = '';
    if (taskFiles.get(botId)?.goals) row(t('matrix.quadrant'), quadrantSelect('', (v) => { quadrant = v; }));
    const submit = () => {
        if (!title.value.trim()) { title.focus(); return; }
        askBot(botId, { action: 'add', title: title.value.trim(), ...(text.value.trim() ? { text: text.value.trim() } : {}), block: block.value, ...(due.value ? { due: due.value } : {}), ...(goal && taskFiles.get(botId)?.goals ? { goal } : {}), ...(quadrant && taskFiles.get(botId)?.goals ? { quadrant } : {}) });
        closeDetail();
        refreshBoard();
    };
    title.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); submit(); } });
    // the bar at the bottom, as in every dialog: Cancel, then the main button on the right
    const actions = node('div', 'actions');
    actions.append(button(t('common.cancel'), 'btn', closeDetail), button(t('tasks.submit'), 'primary', submit));
    box.append(title, text, grid, actions);
    title.focus();
}

/** Escape closes the window, wherever the focus is (a button it had may be drawn anew); not while a dialog asks above it. @param {KeyboardEvent} ev */
function detailKey(ev) {
    if (ev.key !== 'Escape' || document.querySelector('.overlay.ask')) return;
    ev.stopPropagation();
    ev.preventDefault();
    closeDetail();
}

export function closeDetail() {
    document.removeEventListener('keydown', detailKey, true);
    creating = false;
    if (!detailBox) return;
    detailBox.remove();
    const [botId, key] = detailId.replace(/^archive:/, '').split(/\|(.*)/s);
    detailId = '';
    // the card's button the focus came from may be drawn anew meanwhile: then the new one, without scrolling to it
    const back = detailBefore instanceof HTMLElement && detailBefore.isConnected ? detailBefore
        : /** @type {HTMLElement | null} */ (el.tasksBody.querySelector(`.board-card[data-bot="${CSS.escape(botId || '')}"][data-task="${CSS.escape(key || '')}"] .board-card-head`));
    back?.focus({ preventScroll: true });
    el.tasksPage.scrollTop = detailScroll;
}

/** The card of the open details as it is now; null when it is gone (deleted, filtered away). */
function detailCard() {
    if (!detailId) return null;
    return unfiltered(() => cards().find((x) => `${x.archived ? 'archive:' : ''}${x.botId}|${x.key}` === detailId || (!x.archived && x.bots.some((id) => `${id}|${x.key}` === detailId))) || null);
}

/**
 * The window: number, bot and column on top; title and description to change (each change goes to the bot when the
 * field is left, no save button), the badges, priority and due date, the steps and answer of a point, and the
 * buttons of its column. Drawn anew when something changes, unless a field in it is being typed in.
 * @param {boolean} [first]
 */
function renderDetail(first = false) {
    if (!detailBox || !detailBox.isConnected || creating) return;
    const active = document.activeElement;
    if (!first && active && detailBox.contains(active) && /^(TEXTAREA|INPUT|SELECT)$/.test(active.tagName)) {
        // a moment later, so a click that took the focus away (a button of the window) still lands on its button
        active.addEventListener('blur', () => setTimeout(renderDetail, 250), { once: true });
        return;
    }
    const c = detailCard();
    if (!c) {
        closeDetail();
        return;
    }
    // the head with the close button stays while the window is open, only its line of meta and the rest are drawn anew
    const old = /** @type {HTMLElement | null} */ (detailBox.querySelector('.board-detail'));
    const box = old || node('div', 'dialog board-detail');
    const keepHead = old?.querySelector('.board-detail-head');
    const head = node('div', 'board-detail-head');
    const close = button('', 'icon-btn board-detail-close', closeDetail);
    close.setAttribute('aria-label', t('common.close'));
    close.title = t('common.close');
    // a cross in the window, the back arrow where it is a page (phone)
    close.innerHTML = '<svg class="x" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg><svg class="back" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
    const meta = node('div', 'board-detail-meta');
    if (c.item.num) meta.appendChild(node('span', 'task-num', `#${c.item.num}`));
    const who = node('span', 'board-card-bot');
    if (bot(c.botId)) who.appendChild(avatarButton(c.botId, () => goToChat(c.botId)));
    who.appendChild(node('span', '', bot(c.botId)?.name || c.botId));
    meta.append(node('span', `board-detail-col col-${c.col}`, c.archived ? t('board.archived') : t(`board.col.${c.col}`)), who);
    head.append(meta, close);
    if (keepHead) {
        keepHead.querySelector('.board-detail-meta')?.replaceWith(meta);
        box.replaceChildren(keepHead);
    } else box.replaceChildren(head);
    const badges = taskBadges(c.item, c.block);
    // clearer when open (wish of the user, 2026-12-12): title and text, then the properties with a label each, then the
    // buttons, "Evaluate" with its note in a box of its own, "Delete" alone at the bottom
    // in Review as in the other columns (wish of the user, 2026-12-14): title, text and every property can be changed,
    // also on a card a point of ask_user hangs on; the point's question and answer come below the text
    const props = !c.pending && c.col !== 'done' && !c.archived ? propsOf(c) : null;
    const editable = c.col !== 'done' && !!state.online.length;
    const title = /** @type {HTMLInputElement} */ (document.createElement('input'));
    title.type = 'text';
    title.className = 'board-detail-title-field';
    title.maxLength = 200;
    title.value = c.item.title;
    title.readOnly = !editable;
    title.setAttribute('aria-label', t('board.detailTitle'));
    const text = /** @type {HTMLTextAreaElement} */ (document.createElement('textarea'));
    text.className = 'board-detail-text';
    text.rows = 6;
    text.maxLength = 4000;
    const full = c.archived ? (taskArchives.get(c.botId)?.texts[c.key] ?? '') : taskText(c.botId, c.key);
    text.value = full === undefined ? '' : descriptionOf(full, c.item.title);
    // an edit the bot has not written yet: shown instead of the old text until the file changes
    const sent = sentTexts.get(`${c.botId}|${c.key}`);
    if (sent && text.value === sent.from) text.value = sent.to;
    else if (sent && full !== undefined) sentTexts.delete(`${c.botId}|${c.key}`);
    text.placeholder = full === undefined ? t('board.loading') : t('tasks.textPlaceholder');
    text.readOnly = !editable || full === undefined;
    text.setAttribute('aria-label', t('board.detailText'));
    const was = { title: title.value, text: text.value };
    const save = () => {
        const newTitle = title.value.trim();
        const changedTitle = !!newTitle && newTitle !== was.title;
        const changedText = !text.readOnly && text.value.trim() !== was.text;
        if (!changedTitle && !changedText) return;
        askBot(c.botId, { action: 'edit', key: c.key, title: c.item.title, ...(changedTitle ? { newTitle } : {}), ...(changedText ? { text: text.value.trim() } : {}) });
        if (changedText) sentTexts.set(`${c.botId}|${c.key}`, { from: sentTexts.get(`${c.botId}|${c.key}`)?.from ?? was.text, to: text.value.trim() });
        if (changedTitle) was.title = newTitle;
        if (changedText) was.text = text.value.trim();
    };
    title.addEventListener('change', save);
    title.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') title.blur(); });
    text.addEventListener('change', save);
    // the hint as a tooltip of the fields, no line of its own
    if (editable) title.title = text.title = t('board.detailHint');
    // the description reads as rendered Markdown; a click on it (not on a link) turns it into the field to edit, leaving
    // the field shows it rendered again (wish of the user, 2026-12-22)
    const view = node('div', 'board-detail-text-view task-text');
    // stands in for the field once that is left: the check of its save shows here (field-saved.js)
    view.dataset.savedView = '';
    const showView = () => {
        const value = text.value.trim();
        view.classList.toggle('empty', !value);
        if (value) view.innerHTML = md(value);
        else view.textContent = text.placeholder;
        // nothing to show and nothing to add (a done card): no empty box
        view.hidden = !value && full !== undefined && !editable;
        text.hidden = true;
    };
    if (editable && full !== undefined) {
        view.tabIndex = 0;
        view.setAttribute('role', 'button');
        view.title = t('board.detailHint');
        const edit = () => {
            view.hidden = true;
            text.hidden = false;
            text.rows = Math.min(20, Math.max(6, text.value.split('\n').length + 1));
            text.focus();
        };
        view.addEventListener('click', (ev) => {
            if (ev.target instanceof Element && ev.target.closest('a')) return;
            if (getSelection()?.toString()) return;
            edit();
        });
        view.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); edit(); } });
        text.addEventListener('blur', showView);
    }
    showView();
    box.append(title, view, text);
    if (c.todo) {
        const body = node('div', 'board-todo');
        const go = () => goToChat(c.todo.chatId);
        body.append(headOf(c.todo.botId, undefined, { toBot: (id) => goToChat(id), ts: c.todo.createdAt }),
            ...pointTools(todoBody(c.todo, go), c.todo, { toChat: go, toCard: () => goToChat(c.todo.chatId, c.todo.id) }));
        box.appendChild(body);
    }
    // what the task's chat asks is answered here too, with the same card as there
    const go = () => goToChat(c.chatId);
    if (c.chatId && c.col !== 'done') for (const a of openApprovals(c.chatId, true)) if (a.kind === 'question') box.appendChild(questionCard(a, { toChat: go, answered: go, toBot: (id) => goToChat(id), toCard: () => goToChat(c.chatId, a.id) }));
    if (c.pending) box.appendChild(node('p', 'board-card-note', t('tasks.pending')));
    else if (c.note && !c.todo) box.appendChild(node('p', 'board-card-note', c.note));
    if (props) box.appendChild(props);
    else if (badges.length) {
        const row = node('div', 'board-card-badges');
        row.append(...badges);
        box.appendChild(row);
    }
    const [actions, evaluate] = actionsOf(c);
    if (actions.childElementCount) box.appendChild(actions);
    if (evaluate) box.appendChild(evaluate);
    if (!c.todo && !c.pending && !c.archived) {
        const foot = node('div', 'actions board-detail-foot');
        foot.appendChild(button(t('tasks.delete'), 'btn danger board-delete', async () => {
            if (!(await confirmDialog(t('tasks.deleteConfirm', { title: c.item.title }), { ok: t('tasks.delete') }))) return;
            askBot(c.botId, { action: 'delete', key: c.key, title: c.item.title });
            closeDetail();
        }));
        box.appendChild(foot);
    }
    if (!old) detailBox.replaceChildren(box);
    if (first) (/** @type {HTMLElement | null} */ (box.querySelector('.board-detail-close')))?.focus();
}

/**
 * The buttons of an opened card, by its column, and "Evaluate" with its note as a box of its own (null without it).
 * @param {Card} c @returns {[HTMLElement, HTMLElement | null]}
 */
function actionsOf(c) {
    const box = node('div', 'todo-actions board-actions');
    /** @type {HTMLElement | null} */
    let evaluateBox = null;
    // the button stands with the others; its note waits folded below until the first click (wish of the user, 2026-12-22)
    const withEvaluate = () => {
        const [note, btn] = evaluateOf(c);
        evaluateBox = node('div', 'board-actions board-detail-evaluate');
        evaluateBox.hidden = true;
        evaluateBox.append(note);
        box.append(btn);
    };
    if (c.col === 'open') {
        // "Evaluate" (wish of the user, 2026-12-05): the task's chat opens, the bot explains and weighs it, nothing is done
        // "Implement" goes straight into the task's new chat, like "Evaluate" (wish of the user, 2026-12-07)
        box.append(button(t('board.work'), 'primary small', () => { closeDetail(); workOn(c.botId, c.key); }));
        if (c.evaluating) box.append(button(t('todo.openChat'), 'btn small', () => goToChat(c.chatId)));
        else withEvaluate();
        box.append(button(t('board.markDoing'), 'btn small', () => markDoing(c, true)), button(t('tasks.done'), 'btn small', () => tick(c, true)));
    } else if (c.col === 'done') {
        if (!c.archived) box.append(button(t('tasks.reopen'), 'btn small', () => tick(c, false)));
    } else if (forYou(c)) {
        // a point is answered with its own buttons (todoBody) and has its ways to the chat (pointTools)
        // "Evaluate" also in progress and in review (wish of the user, 2026-12-11): the chat says where the task stands
        if (c.chatId && !c.todo) box.append(button(t('todo.openChat'), 'primary small', () => goToChat(c.chatId)));
        if (!c.todo) withEvaluate();
        if (!c.todo) box.append(button(t('tasks.done'), 'btn small', () => tick(c, true)));
    } else {
        // begun by hand, without a chat: implement it now; with a chat: open it. Either way evaluate it, tick it off or
        // back to open
        box.append(
            c.chatId ? button(t('todo.openChat'), 'primary small', () => goToChat(c.chatId))
                : button(t('board.work'), 'primary small', () => { closeDetail(); workOn(c.botId, c.key); }),
        );
        withEvaluate();
        box.append(
            button(t('tasks.done'), 'btn small', () => tick(c, true)),
            button(t('board.backToOpen'), 'btn small', () => void backToOpen(c)),
        );
    }
    return [box, evaluateBox];
}

/**
 * The properties of an opened card that is not done, a label each (wish of the user, 2026-12-12): priority, due date,
 * assigned to. @param {Card} c
 */
function propsOf(c) {
    const grid = node('div', 'board-detail-props');
    const row = (label, ...controls) => {
        const value = node('div', 'board-detail-value');
        value.append(...controls);
        grid.append(node('span', 'board-detail-label', label), value);
    };
    if (canSort(c)) row(t('matrix.quadrant'), quadrantSelect(c.item.quadrant || '', (v) => setQuadrant(c, v)));
    const levels = (taskFiles.get(c.botId)?.blocks || []).filter((b) => b.prio && !b.done);
    const now = c.block?.prio ? t(`board.prio${c.block.prio}`) : '';
    if (levels.length) {
        const options = /** @type {[string, string][]} */ ([...(c.block?.prio ? [] : [['', '–']]),
            ...levels.map((b) => [b.name, b.name === t(`board.prio${b.prio}`) ? b.name : `${t(`board.prio${b.prio}`)} · ${b.name}`])]);
        const s = select(t('board.prio'), options, c.block?.prio ? c.block.name : '', (v) => {
            if (v && v !== c.block?.name) askBot(c.botId, { action: 'move', key: c.key, title: c.item.title, block: v });
        });
        s.className = 'board-prio';
        row(t('board.prio'), s);
    } else if (now) row(t('board.prio'), node('span', '', now));
    if (c.item.quadrant && (levels.length || now)) grid.appendChild(node('p', 'board-prio-note', t('matrix.prioNote')));
    const due = /** @type {HTMLInputElement} */ (document.createElement('input'));
    due.type = 'date';
    due.className = 'board-due';
    due.value = c.item.due || '';
    due.setAttribute('aria-label', t('board.dueLabel'));
    due.addEventListener('change', () => {
        if (!due.value || due.value === c.item.due) return;
        due.blur();
        askBot(c.botId, { action: 'due', key: c.key, title: c.item.title, due: due.value });
    });
    /** @type {HTMLElement[]} */
    const dueControls = [due];
    if (c.item.due) {
        const clear = button('', 'icon-btn board-due-clear', () => askBot(c.botId, { action: 'due', key: c.key, title: c.item.title, due: '' }));
        clear.title = clear.ariaLabel = t('board.dueClear');
        clear.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
        dueControls.push(clear);
    }
    row(t('board.dueLabel'), ...dueControls);
    row(t('board.assignee'), assignOf(c));
    const goal = goalSelect(c.item.goals || [], (v) => {
        const b = bot(c.botId);
        if (b && state.online.length) send({ type: 'task_goals', botId: c.botId, key: c.key, goals: v }, responsibleMachine(b) || undefined);
    });
    // a backend that knows no goals cannot write them
    if (goal && taskFiles.get(c.botId)?.goals) row(t('goals.goal'), goal);
    return grid;
}

/** The quadrant of a task, or none. @param {string} now @param {(quadrant: string) => void} onChange */
function quadrantSelect(now, onChange) {
    const s = select(t('matrix.quadrant'), [['', t('matrix.none')], ...QUADRANTS.map((q) => /** @type {[string, string]} */ ([q, `${q} · ${t(`matrix.${q}`)}`]))], now, onChange);
    s.classList.add('board-quadrant');
    return s;
}

/**
 * The goal a task pays into; null while there are no goals. Several, written by hand, stand as one choice of their own.
 * @param {string[]} now @param {(goals: string[]) => void} onChange
 */
function goalSelect(now, onChange) {
    const goals = goalOptions();
    if (!goals.length) return null;
    const options = /** @type {[string, string][]} */ ([['', t('goals.none')], ...goals]);
    let value = now.join(', ');
    const same = now.length === 1 && goals.find(([k]) => k.toLowerCase() === now[0].toLowerCase());
    if (same) value = same[0];
    else if (value) options.push([value, value]);
    const s = select(t('goals.goal'), options, value, (v) => {
        if (v === value) return;
        value = v;
        onChange(v ? v.split(', ') : []);
    });
    s.classList.add('board-goal');
    return s;
}

/**
 * "Evaluate" with its optional note (wish of the user, 2026-12-07; Enter evaluates): an open task is weighed in a chat
 * of its own, one in progress or in review gets asked where it stands in the chat working on it. The first click
 * unfolds the note (its box is hidden until then), the second evaluates, with or without one.
 * @param {Card} c @returns {[HTMLTextAreaElement, HTMLButtonElement]}
 */
function evaluateOf(c) {
    const note = /** @type {HTMLTextAreaElement} */ (document.createElement('textarea'));
    note.className = 'board-evaluate-note';
    note.rows = 2;
    note.maxLength = 2000;
    note.placeholder = t('board.evaluateNote');
    note.setAttribute('aria-label', t('board.evaluateNote'));
    const run = () => { closeDetail(); workOn(c.botId, c.key, false, true, note.value); };
    note.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); run(); } });
    const btn = button(t('board.evaluate'), 'btn small board-evaluate', () => {
        const folded = note.parentElement;
        if (folded?.hidden) {
            folded.hidden = false;
            note.focus();
        } else run();
    });
    btn.title = t(c.col === 'open' ? 'board.evaluateHint' : 'board.evaluateProgressHint');
    return [note, btn];
}

/** "Assigned to": none or one of the people, written by the bot as "👤 …"; on every card not done. @param {Card} c */
function assignOf(c) {
    const now = c.item.who?.[0] || '';
    const names = peopleNames();
    if (now && !names.some((n) => n.toLowerCase() === now.toLowerCase())) names.push(now);
    const options = /** @type {[string, string][]} */ ([['', t(c.col === 'review' && !c.item.who?.length ? 'board.assignDefault' : 'board.assignNone')], ...names.map((n) => [n, n === myName() ? `${n} (${t('board.meRole')})` : n])]);
    const sel = select(t('board.assignee'), options, now, (v) => {
        askBot(c.botId, { action: 'assign', key: c.key, title: c.item.title, who: v ? [v] : [] });
    });
    sel.classList.add('board-assign');
    return sel;
}

/**
 * The list: per bot its tasks.md like the panel; sorted by priority or due date the open ones as one list, the done
 * ones folded below.
 */
function listOf() {
    const out = [...notes()];
    const how = boardSort();
    const goals = goalKeys();
    const narrowed = !!query.trim() || !!goalFilter();
    for (const ids of groups()) {
        const owner = ids.find((id) => taskFiles.get(id)?.file);
        const f = owner ? taskFiles.get(owner) : undefined;
        if (!f || !owner) continue;
        const section = node('section', 'tasks-list-bot');
        if (!filter) section.appendChild(node('h3', '', ids.map((id) => bot(id)?.name || id).join(', ')));
        if (how === 'file' && !narrowed) {
            const s = tasksSection(owner);
            if (s) section.appendChild(s);
        } else {
            const items = node('ul', 'task-items');
            const open = f.blocks.flatMap((b, bi) => b.done ? [] : b.tasks.filter((x) => !x.checked && matches(x, b, ids) && inGoal(x, goals)).map((x, i) => ({ b, x, index: bi * 10_000 + i })));
            const list = sorted(open.map((o) => /** @type {Card} */ ({ item: o.x, block: o.b, index: o.index })), how);
            for (const c of list) items.appendChild(itemOf(f, c.block, c.item, true));
            const box = node('div', 'tasks-file');
            box.appendChild(items);
            if (narrowed && !list.length) continue;
            if (!narrowed) for (const b of f.blocks) if (b.done) box.appendChild(blockOf(f, b));
            section.appendChild(box);
        }
        out.push(section);
    }
    // the plans of the folders below the tasks (wish of the user, 2026-12-10)
    const plans = goalFilter() ? [] : plansShown();
    if (plans.length) {
        const section = node('section', 'tasks-list-bot tasks-plans');
        section.appendChild(node('h3', '', t('board.col.plans')));
        const ul = node('ul', 'board-list');
        for (const p of plans) ul.appendChild(planCardEl(p));
        section.appendChild(ul);
        out.push(section);
    }
    if (!out.length) out.push(node('p', 'empty-small', t(query.trim() ? 'board.searchNone' : goalFilter() ? 'goals.noCards' : state.online.length ? 'board.empty' : 'board.offline')));
    return out;
}
