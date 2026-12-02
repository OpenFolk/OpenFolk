/* OpenFolk web app: alerts and the points "for you to do". The bell in the tab bar opens the page "Alerts" (#notices-page,
   a page of the frame like the status): the unread alerts (local/src/notifications.ts), only what belongs to no chat (a
   mission's approval, a machine awake, a plan's limit), their number as the bell's badge; what happens in a chat is its
   unread mark and the number on the tab "Bots" (list.js). The list icon in a chat header counts only the open points
   (ask_user, local/src/todos.ts) of that chat's bot (a group: of its members) and opens them in a panel (#todos): a page on the phone, a side panel over the chat on a tablet, a column of
   its own on wide screens (.app.todos-docked), taking turns with the bot's page and the folder tree. An open point is also a card above the bot's
   chat; done with an optional short answer or dropped with a reason, the bot's machine wakes the bot with it.
   Opening a chat reads its notifications (markSeen in chat-features.js), opening the panel reads nothing.
   For a bot's chat the panel also shows the tasks.md of its folder (local/src/tasks-file.ts), read each time it opens,
   in the file's blocks. A new task, done, back to open and a move go to the bot as a job (task_change), which writes
   them in the file's own format; until then they show as being entered. */
import { el, md, node, state } from './core.js';
import { locale, t, tn } from './i18n.js';
import { bot, botIdOf, group, isGroup, isPerson, responsibleMachine, send, senderName } from './e2e.js';
import { layoutPanes, panes, visibleChats } from './panes.js';
import { openChat } from './chat.js';
import { closeSideExcept, renderSideButton, setPanelFoot } from './side.js';
import { closeGitPage, showPage } from './menus.js';
import { openMissionApproval } from './missions.js';
import { confirmDialog } from './dialogs.js';

/** @typedef {{ id: string, botId: string, chatId: string, title: string, steps: string, link?: string, blocks?: boolean, state: string, answer?: string, createdAt: string }} Todo */
/** @typedef {{ id: string, kind: string, title: string, body: string, url: string, chatId?: string, botId?: string, entryId?: string, ts: string, readAt?: string, updatedAt: string }} Notice */

/** @returns {Todo[]} */
const open = () => (state.todos || []).filter((x) => x.state === 'open');

/** What the panel shows: '' everything (the bell), otherwise a chat id: the open points of its bot or group members. */
let scope = '';

/** The bots whose points a chat's icon counts; none for a person chat. @param {string} chatId */
function botsOf(chatId) {
    if (isPerson(chatId)) return [];
    if (isGroup(chatId)) return (group(chatId)?.members || []).map(String);
    return [botIdOf(chatId)];
}

/** @param {string} chatId */
const openOf = (chatId) => { const ids = botsOf(chatId); return open().filter((x) => ids.includes(x.botId)); };

/**
 * A machine's list (on connect and after every change). Every machine keeps a copy of the account's points and they
 * reach each other by sync, so for a moment one may still report a point as open that another already has as done, or
 * miss a new one: the lists are united by id, the newer updatedAt wins (on a tie the answered one), in the order they
 * were made. Replacing the whole list with the last one to arrive let a point come back or vanish and the order flip.
 * @param {Todo[]} list @param {string} [machine]
 */
export function receiveTodos(list, machine) {
    state.todosBy[machine || '?'] = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.id === 'string');
    unite();
    renderTodos();
}

function unite() {
    /** @type {Map<string, Todo & { updatedAt?: string }>} */
    const all = new Map();
    for (const list of Object.values(state.todosBy)) {
        for (const x of list) {
            const had = all.get(x.id);
            const a = had?.updatedAt || '', b = /** @type {any} */ (x).updatedAt || '';
            if (!had || b > a || (b === a && had.state === 'open' && x.state !== 'open')) all.set(x.id, x);
        }
    }
    state.todos = [...all.values()].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------- Notifications

/** Read here (this page) since it loaded: a machine that comes back with one of them unread hears of it again. */
const readHere = new Set();

/** All machines' notifications as one list, newest first; one read anywhere counts as read. @returns {Notice[]} */
function notices() {
    /** @type {Map<string, Notice>} */
    const all = new Map();
    for (const list of Object.values(state.notifications)) {
        for (const x of list) {
            const had = all.get(x.id);
            if (!had || (!had.readAt && x.readAt)) all.set(x.id, x);
        }
    }
    return [...all.values()].filter(withoutChat).sort((a, b) => b.ts.localeCompare(a.ts));
}

/**
 * Alerts are what belongs to no chat (a mission's approval, the machine awake, the plan's limit); a chat shows its own
 * unread mark. Backends before that decision also stored the pushes of chats: those stay away here.
 * @param {Notice} x
 */
const withoutChat = (x) => !x.chatId || new URL(x.url || '/', location.href).searchParams.has('mission');

const unread = () => notices().filter((x) => !x.readAt);

/** The alerts page lists every unread alert. */
const fresh = unread;

/** A machine's list (on connect and after every change). A notification of a chat on screen counts as read at once. */
export function receiveNotifications(list, machine) {
    const from = machine || '?';
    const known = new Set(notices().filter((x) => x.readAt).map((x) => x.id));
    /** @type {Notice[]} */
    const items = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.id === 'string' && typeof x.ts === 'string');
    const resend = items.filter((x) => !x.readAt && (known.has(x.id) || readHere.has(x.id))).map((x) => x.id);
    const now = new Date().toISOString();
    for (const x of items) if (resend.includes(x.id)) x.readAt = now;
    state.notifications[from] = items;
    if (resend.length && machine) sendRead(resend, [machine]);
    const shown = !document.hidden ? visibleChats() : [];
    const onScreen = unread().filter((x) => x.chatId && shown.includes(x.chatId)).map((x) => x.id);
    if (onScreen.length) readNotices(onScreen);
    else renderTodos();
}

/** To every machine awake: a frame without a machine reaches only the first one, and each keeps its own. */
function sendRead(ids, machines = state.online) {
    for (let i = 0; i < ids.length; i += 200) {
        for (const m of machines) send({ type: 'notification_read', ids: ids.slice(i, i + 200) }, m);
    }
}

/** Marks these read here at once and on the machines. @param {string[]} ids */
function readNotices(ids) {
    const now = new Date().toISOString();
    const todo = new Set(ids);
    let changed = false;
    for (const list of Object.values(state.notifications)) {
        for (const x of list) {
            if (!todo.has(x.id) || x.readAt) continue;
            x.readAt = now;
            changed = true;
        }
    }
    for (const id of ids) readHere.add(id);
    if (!changed) return;
    sendRead(ids);
    renderTodos();
}

/** The chat was opened or is on screen (markSeen): its notifications are read. */
export function readChatNotices(chatId) {
    const ids = unread().filter((x) => x.chatId === chatId).map((x) => x.id);
    if (ids.length) readNotices(ids);
}

/** "Mark all read": what the list shows, by id, so one arriving meanwhile is not read unseen. */
export function readAllNotices() {
    readNotices(fresh().map((x) => x.id));
}

/** Everything that shows points: the bell, the icons, the page and the panel if open, the card of every open chat. */
export function renderTodos() {
    markButtons();
    for (const p of panes) renderTodoBar(p);
    if (!el.todos.hidden) renderTodoPage();
    if (noticesShown()) renderNoticesPage();
}

const noticesShown = () => !el.gitPage.hidden && el.gitPage.dataset.page === 'notices';

/** The bell's tab: the notifications as a page of the frame, like the status (menus.js showPage). */
export function openNoticesPage() {
    if (!el.todos.hidden) closeTodos();
    showPage('notices', false);
    renderNoticesPage();
}

/** The page "Alerts": the unread notifications; the points "for you to do" live in the chats' panel, not here. */
function renderNoticesPage() {
    renderNoticeTodos();
    renderNoticeList();
}

/** Which lists of tasks are folded ('notices', 'panel') and which tasks are unfolded (for this page load). */
const todosFolded = new Set();
const noticeTodoOpen = new Set();

/**
 * The open tasks as a list like a block of the tasks.md (wish of the user, 2026-12-02): a head with their number that
 * folds it, a row per task with a checkbox (done), the bot and the title; a tap on the row shows the steps, the link and
 * the answer with "Done" and "Drop". @param {Todo[]} list @param {string} key @param {() => void} redraw
 */
function todoBlock(list, key, redraw) {
    const box = node('div', 'task-block');
    const folded = todosFolded.has(key);
    const head = button('', 'task-block-head', () => {
        if (folded) todosFolded.delete(key);
        else todosFolded.add(key);
        redraw();
    });
    head.setAttribute('aria-expanded', String(!folded));
    head.append(node('span', 'task-block-name', t('notify.todo')), node('span', 'task-block-count', String(list.length)));
    box.appendChild(head);
    if (folded) return box;
    const items = node('ul', 'task-items');
    for (const x of list) items.appendChild(noticeTodoItem(x, redraw));
    box.appendChild(items);
    return box;
}

/**
 * The open tasks of every bot on top of the alerts (wish of the user, 2026-11-29), as a list like the tasks.md's: a head
 * with their number that folds it, a row per task with a checkbox (done), the bot and the title; a tap on the row shows
 * the steps, the link and the answer with "Done" and "Drop". None, no heading.
 */
function renderNoticeTodos() {
    // a task being answered keeps what is typed in it while other things change
    const active = document.activeElement;
    if (active && active.tagName === 'TEXTAREA' && el.noticeTodoList.contains(active)) return;
    const list = open();
    el.noticeTodoHead.hidden = list.length === 0;
    el.noticeTodoList.hidden = list.length === 0;
    el.noticeTodoHead.replaceChildren();
    if (!list.length) {
        el.noticeTodoList.replaceChildren();
        return;
    }
    const block = todoBlock(list, 'notices', renderNoticeTodos);
    el.noticeTodoHead.appendChild(/** @type {Node} */ (block.firstChild));
    el.noticeTodoList.replaceChildren(...block.childNodes);
}

/** One task of a list: checkbox, bot, title; unfolded its steps and the answer. @param {Todo} x @param {() => void} redraw */
function noticeTodoItem(x, redraw) {
    const li = node('li', 'task-item' + (x.blocks ? ' blocks' : ''));
    li.dataset.todo = x.id;
    const unfolded = noticeTodoOpen.has(x.id);
    const hint = node('p', 'error', '');
    hint.hidden = true;
    const tick = /** @type {HTMLInputElement} */ (document.createElement('input'));
    tick.type = 'checkbox';
    tick.className = 'task-check';
    tick.setAttribute('aria-label', t('todo.done'));
    tick.addEventListener('change', () => {
        tick.blur();
        if (!state.online.length) {
            tick.checked = false;
            hint.textContent = t('todo.asleep');
            hint.hidden = false;
            return;
        }
        resolve(x, 'done', '', hint);
    });
    const row = button('', 'task-row', () => {
        if (unfolded) noticeTodoOpen.delete(x.id);
        else noticeTodoOpen.add(x.id);
        redraw();
    });
    row.setAttribute('aria-expanded', String(unfolded));
    row.appendChild(node('span', 'task-tag', senderName(x.botId)));
    row.appendChild(node('span', 'task-title', x.title));
    if (x.blocks) row.appendChild(node('span', 'task-state', t('todo.blocks')));
    const chat = button('', 'task-work', () => { leaveTodos(); openChat(x.chatId); });
    chat.title = t('todo.openChat');
    chat.setAttribute('aria-label', chat.title);
    chat.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
    const line = node('div', 'task-line');
    line.append(tick, row, chat);
    li.append(line, hint);
    if (!unfolded) return li;
    const body = node('div', 'task-text');
    body.append(...todoBody(x));
    li.appendChild(body);
    return li;
}

/**
 * The bell in the tab bar: the unread notifications and the open tasks, which its page lists on top (wish of the user,
 * 2026-12-02), as one badge; its label names both.
 */
function renderBell() {
    const news = fresh().length;
    const tasks = open().length;
    const k = news + tasks;
    el.tabNoticeBadge.textContent = String(k);
    el.tabNoticeBadge.hidden = k === 0;
    el.tabNotices.title = k ? [news ? tn('notify.newCount', news) : '', tasks ? tn('todo.count', tasks) : ''].filter(Boolean).join(' · ') : t('notify.title');
}

/**
 * The icon in a chat header: the open points of the chat's bot (a group: its members) as a badge (none without; the
 * icon stays, so it can be found), pressed while the panel shows them; none in a person chat. Called for a pane's
 * header as it renders (chat.js) and for all when a list or the panel changes.
 * @param {HTMLButtonElement} button
 */
export function renderTodoButton(button) {
    const p = panes.find((x) => x.el.chatTodos === button);
    const chatId = (p && p.chatId) || '';
    button.hidden = !chatId || isPerson(chatId);
    const n = chatId ? openOf(chatId).length : 0;
    const badge = /** @type {HTMLElement} */ (button.querySelector('.badge'));
    badge.textContent = String(n);
    badge.hidden = n === 0;
    button.title = n ? tn('todo.count', n) : t('todo.kicker');
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(!el.todos.hidden && scope === chatId));
    if (p) renderSideButton(p);
}

/** Every icon shows whether the panel is open with what it stands for. */
function markButtons() {
    renderBell();
    for (const p of panes) renderTodoButton(p.el.chatTodos);
}

/** The open points of this chat above its messages. @param {import('./panes.js').Pane} p */
export function renderTodoBar(p) {
    // no cards above the chat any more: the open points are in the panel "Tasks", the icon in the head counts them
    // (wish of the user, 2026-11-29)
    if (!p || !p.el.todoBar) return;
    p.el.todoBar.replaceChildren();
    p.el.todoBar.hidden = true;
}

/** Opens the panel with the open points of a chat's bot (its header's icon). */
export function openTodos(chatId) {
    closeSideExcept('todos');
    scope = chatId;
    if (!isGroup(chatId) && !isPerson(chatId)) loadTasks(botIdOf(chatId));
    // side.js reads which chat's points the column shows
    el.todos.dataset.scope = chatId;
    renderTodoPage();
    el.todos.hidden = false;
    layoutPanes();
    markButtons();
}

/** Closes the panel (closeDialog(el.todos) lands here). */
export function closeTodos() {
    el.todos.hidden = true;
    layoutPanes();
    markButtons();
}

/** A chat's icon: a tap opens the panel with its bot's points, the next one closes it. */
export function toggleTodos(chatId) {
    if (!el.todos.hidden && scope === chatId) closeTodos();
    else openTodos(chatId);
}

/**
 * A tap on a card or a notification leads to the chat: the bell's page goes (as a status page does), the panel too on
 * the phone and the tablet, a docked column stays.
 */
function leaveTodos() {
    if (noticesShown()) closeGitPage();
    if (!el.todos.hidden && !el.app.classList.contains('todos-docked')) closeTodos();
}

function renderTodoPage() {
    const name = isGroup(scope) ? group(scope)?.name || '' : bot(scope)?.name || botIdOf(scope);
    el.todosTitle.textContent = t('todo.forBot', { bot: name });
    // a card being answered or a task being written keeps what is typed in it while other things change
    const active = document.activeElement;
    if (active && /^(TEXTAREA|INPUT|SELECT)$/.test(active.tagName) && el.todoList.contains(active)) return;
    // the points for the user as a list to tick off, like the tasks.md below it (wish of the user, 2026-12-02)
    const mine = openOf(scope);
    const file = isGroup(scope) || isPerson(scope) ? null : tasksSection(botIdOf(scope));
    el.todoList.replaceChildren(...(mine.length ? [todoBlock(mine, 'panel', renderTodoPage)] : []));
    if (!mine.length && !file) el.todoList.appendChild(node('p', 'empty-small', t('todo.none')));
    if (file) el.todoList.appendChild(file);
    setPanelFoot(el.todos, isGroup(scope) || isPerson(scope) ? [] : tasksFoot(botIdOf(scope)));
}

// ---------------------------------------------------------------- tasks.md

/**
 * @typedef {{ key: string, line: number, checked: boolean, num?: number, tag?: string, marks?: string[], title: string }} TaskItem
 * @typedef {{ name: string, done: boolean, tasks: TaskItem[] }} TaskBlock
 * @typedef {{ id: string, action: string, key?: string, title?: string, block?: string, text?: string }} TaskChange
 * @typedef {{ botId: string, file?: string, blocks: TaskBlock[], pending: TaskChange[], chatId?: string, work: Record<string, string> }} TasksFile
 */

/** @type {Map<string, TasksFile>} the last answer per bot */
const taskFiles = new Map();
/** @type {Map<string, string>} full texts by bot and key, as the backend sent them */
const taskTexts = new Map();
/** Open tasks (bot|key), blocks folded or unfolded against their default (bot|name), the bot whose form is open. */
const taskOpen = new Set();
const blockToggled = new Set();
let taskForm = '';

/** Asks the bot's machine for its tasks.md; the answer renders. */
function loadTasks(botId) {
    const b = bot(botId);
    if (!b || !state.online.length) return;
    send({ type: 'tasks_get', botId }, responsibleMachine(b) || undefined);
}

export function receiveTasks(f) {
    if (!f || typeof f.botId !== 'string') return;
    taskFiles.set(f.botId, { botId: f.botId, file: f.file, blocks: Array.isArray(f.blocks) ? f.blocks : [], pending: Array.isArray(f.pending) ? f.pending : [], chatId: f.chatId, work: f.work && typeof f.work === 'object' ? f.work : {} });
    for (const k of taskTexts.keys()) if (k.startsWith(f.botId + '|')) taskTexts.delete(k);
    if (!el.todos.hidden && !isGroup(scope) && botIdOf(scope) === f.botId) {
        renderTodoPage();
        // texts of open tasks again, the file may have changed
        for (const id of taskOpen) if (id.startsWith(f.botId + '|')) requestText(f.botId, id.slice(f.botId.length + 1));
    }
}

export function receiveTaskDetail(f) {
    if (!f || typeof f.botId !== 'string') return;
    taskTexts.set(`${f.botId}|${f.key}`, String(f.text || ''));
    const box = el.todoList.querySelector(`.task-text[data-key="${CSS.escape(`${f.botId}|${f.key}`)}"]`);
    if (box) box.innerHTML = md(String(f.text || ''));
}

/** The conversation a task_work started: the panel gives way (a docked column stays) and the chat opens. */
export function receiveTaskWork(f) {
    if (!f || typeof f.chatId !== 'string') return;
    const file = taskFiles.get(f.botId);
    if (file) file.work = { ...file.work, [f.key]: f.chatId };
    leaveTodos();
    openChat(f.chatId);
}

/** "Implement": to the bot's machine, which starts a conversation for it; one already running is opened. */
function workOn(botId, key) {
    const running = taskFiles.get(botId)?.work[key];
    if (running) {
        leaveTodos();
        openChat(running);
        return;
    }
    const b = bot(botId);
    if (!b || !state.online.length) return;
    send({ type: 'task_work', botId, key }, responsibleMachine(b) || undefined);
}

function requestText(botId, key) {
    const b = bot(botId);
    if (b) send({ type: 'task_detail', botId, key }, responsibleMachine(b) || undefined);
}

/** A change for the bot to write; shown as pending at once. @param {string} botId @param {Omit<TaskChange, 'id'>} change */
function askBot(botId, change) {
    const b = bot(botId);
    if (!b || !state.online.length) return false;
    const full = { id: `tc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...change };
    send({ type: 'task_change', botId, change: full }, responsibleMachine(b) || undefined);
    const f = taskFiles.get(botId);
    if (f) f.pending = [...f.pending, /** @type {TaskChange} */ (full)];
    renderTodoPage();
    return true;
}

/** @param {string} label @param {string} cls @param {() => void} onClick */
function button(label, cls, onClick) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls, label));
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
}

/** The section of the bot's tasks.md below its points; null before the first answer (an older backend never answers). */
function tasksSection(botId) {
    const f = taskFiles.get(botId);
    if (!f) return null;
    const box = node('section', 'tasks-file');
    // no heading with the file's name (wish of the user, 2026-11-29); only what the bot is still entering
    if (f.pending.length && f.chatId) {
        const chat = f.chatId;
        const head = node('div', 'tasks-head');
        head.appendChild(button(tn('tasks.pendingCount', f.pending.length), 'link tasks-pending-link', () => { leaveTodos(); openChat(chat); }));
        box.appendChild(head);
    }
    if (!f.file) {
        const creating = f.pending.some((x) => x.action === 'create');
        box.appendChild(node('p', 'empty-small', t(creating ? 'tasks.creating' : 'tasks.noFile')));
        if (!creating) box.appendChild(button(t('tasks.create'), 'btn small', () => askBot(botId, { action: 'create' })));
        return box;
    }
    const open = f.blocks.filter((b) => !b.done);
    if (taskForm === botId) box.appendChild(taskFormOf(botId, open.length ? open : f.blocks));
    for (const b of f.blocks) box.appendChild(blockOf(f, b));
    if (!f.blocks.length) box.appendChild(node('p', 'empty-small', t('tasks.empty')));
    return box;
}

/** "New task" in the bar at the bottom of the panel, while the file is there and its form is not open. */
function tasksFoot(botId) {
    const f = taskFiles.get(botId);
    if (!f || !f.file || taskForm === botId) return [];
    const b = button('', 'btn small tasks-new', () => {
        taskForm = botId;
        renderTodoPage();
        /** @type {HTMLInputElement | null} */ (el.todoList.querySelector('.task-form input'))?.focus();
    });
    // an icon and a short label, as every button of the bar (wish of the user, 2026-11-29)
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    b.appendChild(node('span', '', t('tasks.foot.new')));
    b.title = t('tasks.new');
    return [b];
}

/** The form of "New task": a title, a description and the block. @param {TaskBlock[]} blocks */
function taskFormOf(botId, blocks) {
    const form = node('div', 'task-form');
    const title = /** @type {HTMLInputElement} */ (document.createElement('input'));
    title.type = 'text';
    title.maxLength = 200;
    title.placeholder = t('tasks.titlePlaceholder');
    const text = /** @type {HTMLTextAreaElement} */ (document.createElement('textarea'));
    text.rows = 2;
    text.maxLength = 4000;
    text.placeholder = t('tasks.textPlaceholder');
    const block = /** @type {HTMLSelectElement} */ (document.createElement('select'));
    block.setAttribute('aria-label', t('tasks.block'));
    for (const b of blocks) block.appendChild(new Option(b.name || t('tasks.noBlock'), b.name));
    const actions = node('div', 'todo-actions');
    actions.append(
        button(t('tasks.submit'), 'primary small', () => {
            if (!title.value.trim()) { title.focus(); return; }
            const change = { action: 'add', title: title.value.trim(), ...(text.value.trim() ? { text: text.value.trim() } : {}), block: block.value };
            taskForm = '';
            /** @type {HTMLElement} */ (document.activeElement)?.blur?.();
            if (!askBot(botId, change)) renderTodoPage();
        }),
        button(t('common.cancel'), 'btn small', () => { taskForm = ''; renderTodoPage(); }),
    );
    form.append(title, text, block, actions);
    return form;
}

/** One block of the file: its name with the number of open tasks, folded for the block of done ones. @param {TasksFile} f @param {TaskBlock} b */
function blockOf(f, b) {
    const id = `${f.botId}|${b.name}`;
    const folded = b.done !== blockToggled.has(id);
    const box = node('div', 'task-block' + (b.done ? ' done' : ''));
    const open = b.tasks.filter((x) => !x.checked).length;
    const head = button('', 'task-block-head', () => {
        if (blockToggled.has(id)) blockToggled.delete(id);
        else blockToggled.add(id);
        renderTodoPage();
    });
    head.setAttribute('aria-expanded', String(!folded));
    head.append(node('span', 'task-block-name', b.name || t('tasks.noBlock')), node('span', 'task-block-count', String(b.done ? b.tasks.length : open)));
    box.appendChild(head);
    if (folded) return box;
    const list = node('ul', 'task-items');
    for (const c of f.pending) {
        if (c.action === 'add' && c.block === b.name) list.appendChild(pendingItem(c));
    }
    for (const x of b.tasks) list.appendChild(itemOf(f, b, x));
    box.appendChild(list);
    return box;
}

/** A new task the bot is still entering. @param {TaskChange} c */
function pendingItem(c) {
    const li = node('li', 'task-item pending');
    const row = node('div', 'task-row');
    row.append(node('span', 'task-title', c.title || ''), node('span', 'task-state', t('tasks.pending')));
    li.appendChild(row);
    return li;
}

/** @param {TasksFile} f @param {TaskBlock} b @param {TaskItem} x */
function itemOf(f, b, x) {
    const id = `${f.botId}|${x.key}`;
    const change = f.pending.find((c) => c.key === x.key);
    const li = node('li', 'task-item' + (x.checked ? ' checked' : '') + (change ? ' pending' : ''));
    li.dataset.task = x.key;
    const row = button('', 'task-row', () => {
        if (taskOpen.has(id)) taskOpen.delete(id);
        else {
            taskOpen.add(id);
            if (!taskTexts.has(id)) requestText(f.botId, x.key);
        }
        renderTodoPage();
    });
    row.setAttribute('aria-expanded', String(taskOpen.has(id)));
    if (x.num) row.appendChild(node('span', 'task-num', `#${x.num}`));
    if (x.marks?.length) row.appendChild(node('span', 'task-marks', x.marks.join(' ')));
    if (x.tag) row.appendChild(node('span', 'task-tag', x.tag));
    row.appendChild(node('span', 'task-title', x.title));
    if (change) row.appendChild(node('span', 'task-state', t('tasks.pending')));
    const line = node('div', 'task-line');
    // ticking it off: the backend moves it to the top of the done ones itself, unticking back up; no job for the bot
    const tick = /** @type {HTMLInputElement} */ (document.createElement('input'));
    tick.type = 'checkbox';
    tick.className = 'task-check';
    tick.checked = x.checked;
    tick.disabled = !!change;
    tick.setAttribute('aria-label', t(x.checked ? 'tasks.reopen' : 'tasks.done'));
    tick.addEventListener('change', () => {
        // a focused field inside the list holds the rendering back (renderTodoPage)
        tick.blur();
        const b = bot(f.botId);
        if (!b || !state.online.length) { tick.checked = x.checked; return; }
        send({ type: 'task_tick', botId: f.botId, key: x.key, done: !x.checked }, responsibleMachine(b) || undefined);
    });
    line.append(tick, row);
    if (!x.checked && !change) {
        const running = !!f.work[x.key];
        const go = button('', 'task-work' + (running ? ' running' : ''), () => workOn(f.botId, x.key));
        go.title = t(running ? 'tasks.workOpen' : 'tasks.work');
        go.setAttribute('aria-label', go.title);
        go.innerHTML = running
            ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>'
            : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>';
        line.appendChild(go);
    }
    if (!change) {
        const del = button('', 'task-delete', async () => {
            if (!(await confirmDialog(t('tasks.deleteConfirm', { title: x.title }), { ok: t('tasks.delete') }))) return;
            askBot(f.botId, { action: 'delete', key: x.key, title: x.title });
        });
        del.title = t('tasks.delete');
        del.setAttribute('aria-label', del.title);
        del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
        line.appendChild(del);
    }
    li.appendChild(line);
    if (!taskOpen.has(id)) return li;
    const text = node('div', 'task-text content');
    text.dataset.key = id;
    text.innerHTML = taskTexts.has(id) ? md(taskTexts.get(id) || '') : '';
    li.appendChild(text);
    const others = f.blocks.filter((o) => o !== b && !o.done);
    if (change || !others.length || x.checked) return li;
    const actions = node('div', 'todo-actions');
    const move = /** @type {HTMLSelectElement} */ (document.createElement('select'));
    move.className = 'task-move';
    move.setAttribute('aria-label', t('tasks.move'));
    move.appendChild(new Option(t('tasks.move'), ''));
    for (const o of others) move.appendChild(new Option(o.name || t('tasks.noBlock'), o.name));
    move.addEventListener('change', () => {
        if (!move.value) return;
        const to = move.value;
        move.blur();
        askBot(f.botId, { action: 'move', key: x.key, title: x.title, block: to });
    });
    actions.appendChild(move);
    li.appendChild(actions);
    return li;
}

/** The alerts: a tap leads to the chat and the message (a point's alert to the chat with its card), and reads it. */
function renderNoticeList() {
    const list = fresh();
    el.noticeList.replaceChildren();
    el.noticeAllRead.hidden = list.length === 0;
    if (!list.length) el.noticeList.appendChild(node('li', 'empty-small', t('notify.none')));
    for (const x of list) el.noticeList.appendChild(noticeRow(x));
    // the read ones of the last week stay, folded behind a button at the end
    const read = notices().filter((x) => x.readAt);
    el.noticeReadToggle.hidden = read.length === 0;
    el.noticeReadToggle.textContent = t(showRead ? 'notify.hideRead' : 'notify.showRead', { n: read.length });
    el.noticeReadToggle.setAttribute('aria-expanded', String(showRead && read.length > 0));
    el.noticeReadList.hidden = !showRead || read.length === 0;
    el.noticeReadList.replaceChildren(...(showRead ? read.map(noticeRow) : []));
}

/** Whether the read alerts are unfolded (for this page load). */
let showRead = false;

export function toggleReadNotices() {
    showRead = !showRead;
    renderNoticeList();
}

/** One alert: title, time, text; a tap leads to its chat and reads it. @param {Notice} x */
function noticeRow(x) {
    const li = node('li', 'notice' + (x.readAt ? ' read' : ''));
    li.dataset.notice = x.id;
    const b = node('button', 'notice-open');
    /** @type {HTMLButtonElement} */ (b).type = 'button';
    const head = node('div', 'notice-head');
    head.append(node('strong', 'notice-title', x.title), node('span', 'notice-time', noticeTime(x.ts)));
    b.appendChild(head);
    if (x.body) b.appendChild(node('div', 'notice-body', x.body));
    b.addEventListener('click', () => goTo(x));
    li.appendChild(b);
    return li;
}

/** Today the time, otherwise day and time. */
function noticeTime(ts) {
    const d = new Date(ts);
    const today = d.toDateString() === new Date().toDateString();
    return today ? d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
        : d.toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/**
 * To the notification's chat and message, a mission's approval to that approval on the mission's page; read either way
 * (a machine's notice without a chat has nowhere to lead).
 */
function goTo(x) {
    readNotices([x.id]);
    const link = new URL(x.url || '/', location.href).searchParams;
    if (link.get('mission')) {
        openMissionApproval(link.get('mission'), link.get('approval') || '');
        return;
    }
    if (!x.chatId) return;
    leaveTodos();
    openChat(x.chatId, x.entryId);
}

/** What a task says and the way to answer it: its steps, its link, a short answer with "Done" and "Drop". @param {Todo} x */
function todoBody(x) {
    const out = [];
    if (x.steps) {
        const steps = node('div', 'todo-steps content');
        steps.innerHTML = md(x.steps);
        out.push(steps);
    }
    if (x.link) {
        try {
            const u = new URL(x.link);
            if (u.protocol === 'https:' || u.protocol === 'http:') {
                const a = /** @type {HTMLAnchorElement} */ (node('a', 'todo-link', u.host + u.pathname.replace(/\/$/, '')));
                a.href = u.href;
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                out.push(a);
            }
        } catch { /* not shown */ }
    }
    const answer = /** @type {HTMLTextAreaElement} */ (document.createElement('textarea'));
    answer.className = 'todo-answer';
    answer.rows = 1;
    answer.maxLength = 500;
    answer.placeholder = t('todo.answerPlaceholder');
    const hint = node('p', 'error', '');
    hint.hidden = true;
    const done = node('button', 'primary small', t('todo.done'));
    done.type = 'button';
    done.addEventListener('click', () => resolve(x, 'done', answer.value, hint));
    const drop = node('button', 'btn small', t('todo.drop'));
    drop.type = 'button';
    drop.addEventListener('click', () => {
        if (!answer.value.trim()) {
            hint.textContent = t('todo.dropReason');
            hint.hidden = false;
            answer.focus();
            return;
        }
        resolve(x, 'dropped', answer.value, hint);
    });
    const actions = node('div', 'todo-actions');
    actions.append(done, drop);
    out.push(answer, hint, actions);
    return out;
}

/** To the bot's machine, which wakes it; shown as answered at once, the backend's list follows. */
function resolve(x, how, answer, hint) {
    const b = bot(x.botId);
    const where = b ? responsibleMachine(b) : undefined;
    if (!state.online.length) {
        hint.textContent = t('todo.asleep');
        hint.hidden = false;
        return;
    }
    send({ type: 'todo_resolve', id: x.id, state: how, ...(answer.trim() ? { answer: answer.trim() } : {}) }, where || undefined);
    // in every machine's copy, so another machine's list arriving before the sync does not bring it back
    for (const list of Object.values(state.todosBy)) for (const y of list) if (y.id === x.id) y.state = how;
    x.state = how;
    unite();
    renderTodos();
}
