/* OpenFolk web app: what waits for the user and the points "for you to do". On top of the tab "Tasks" (board.js): the
   open questions of every bot as cards (ask-card.js: what it asked in a chat and its points of ask_user), then the block
   "Approvals" (the approvals of missions and bots as cards too, approval-card.js, and the repos a machine could not pull,
   from local/src/notifications.ts); all of it counts in the tab's badge. Until
   2026-12-12 these were alerts on the status page (wish of the user: no badge on "Setup", no alerts page); what happens
   in a chat is its unread mark and the number on the tab "Bots" (list.js). The list icon in a chat header counts only the open points
   (ask_user, local/src/todos.ts) of that chat's bot (a group: of its members) and opens them in a panel (#todos): a page on the phone, a side panel over the chat on a tablet, a column of
   its own on wide screens (.app.todos-docked), taking turns with the bot's page and the folder tree. An open point is also a card above the bot's
   chat; done or dropped, either with an optional short answer, the bot's machine wakes the bot with it.
   Opening a chat reads its notifications (markSeen in chat-features.js), opening the panel reads nothing.
   For a bot's chat the panel also shows the tasks.md of its folder (local/src/tasks-file.ts), read each time it opens,
   in the file's blocks. Done, back to open (task_tick) and deleting (task_change "delete") the machine writes itself at
   once; a new task and a move go to the bot as a job (task_change), which writes them in the file's own format; until
   then they show as being entered. */
import { noteTasks } from './celebrate.js';
import { el, md, node, state, storage } from './core.js';
import { locale, t, tn } from './i18n.js';
import { MISSION_OVER, askedAt, missionApproval, bot, person, botIdOf, group, isGroup, isPerson, chatHomeOf, machineOfChat, responsibleMachine, send, senderName } from './e2e.js';
import { layoutPanes, panes, visibleChats } from './panes.js';
import { openChat } from './chat.js';
import { allChats } from './connection.js';
import { closeSideExcept, renderSideButton, setPanelFoot } from './side.js';
import { closeGitPage } from './menus.js';
import { closeDetail, openCardsOf, openNewTask, openTaskCard, openTasksPage, refreshBoard, renderTasksBadge } from './board.js';
import { renderStatusBadge } from './machines.js';
import { openFileOf } from './files.js';
import { openMissionApproval } from './missions.js';
import { closeTopNotice, topNotice } from './top-notice.js';
import { itemsChanged } from './todo-items.js';
import { approvalCard, approvalLooks } from './approval-card.js';
import { goalBadges } from './goals.js';
import { headOf, questionCard, questionLooks, refreshPlaces, todoCard, todoLooks } from './ask-card.js';
import { askCard, entryOf, personAsks, takePersonAsks } from './person-ask.js';

/** @typedef {{ id: string, botId: string, chatId: string, title: string, steps: string, link?: string, blocks?: boolean, state: string, answer?: string, createdAt: string, items?: import('../../shared/protocol.ts').TodoItem[], answers?: import('../../shared/protocol.ts').TodoItemAnswer[], itemCount?: number, replaced?: string[], info?: string, deferred?: { at: string }, advice?: import('../../shared/protocol.ts').AskAdvice[], extrasFrom?: string, askedIn?: string }} Todo */
/** @typedef {{ id: string, kind: string, title: string, body: string, url: string, chatId?: string, botId?: string, entryId?: string, repo?: string, digest?: import('../../shared/protocol.ts').RoutineDigest, ts: string, readAt?: string, updatedAt: string }} Notice */

/** @returns {Todo[]} */
export const open = () => (state.todos || []).filter((x) => x.state === 'open');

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
 * A point that a loaded tasks.md shows as its task "@you"/"@du" (since 2026-12-04 every point is one); the others (a
 * file not loaded yet, a machine with an older backend) still show as a list of their own.
 * @param {Todo} x
 */
export const inFile = (x) => [...taskFiles.values()].some((f) => f.blocks.some((b) => b.tasks.some((y) => y.todo === x.id)));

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
    itemsChanged();
}

function unite() {
    /** @type {Map<string, Todo & { updatedAt?: string }>} */
    const all = new Map();
    // what was noted on a point (put off, advice, background) is only on the machine that keeps it (local/src/asks.ts)
    /** @type {Map<string, any>} */
    const extras = new Map();
    for (const [machine, list] of Object.entries(state.todosBy)) {
        for (const x of list) {
            if (x.info || x.deferred || x.advice) extras.set(x.id, { info: x.info, deferred: x.deferred, advice: x.advice, extrasFrom: machine });
            const had = all.get(x.id);
            const a = had?.updatedAt || '', b = /** @type {any} */ (x).updatedAt || '';
            if (!had || b > a || (b === a && had.state === 'open' && x.state !== 'open')) all.set(x.id, x);
        }
    }
    state.todos = [...all.values()].map((x) => (extras.has(x.id) ? { ...x, ...extras.get(x.id) } : x)).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id));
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
 * unread mark. Backends before that decision also stored the pushes of chats: those stay away here. A stuck repo names
 * the bot whose folder it is, but is about the folder, not a message in the chat: it stays.
 * @param {Notice} x
 */
const withoutChat = (x) => !x.chatId || x.kind === 'git' || new URL(x.url || '/', location.href).searchParams.has('mission');

const unread = () => notices().filter((x) => !x.readAt);

/** The repos a machine could not simply pull (kind 'git'), unread: rows of the block "Approvals" until handled. */
export const stuckRepos = () => unread().filter((x) => x.kind === 'git');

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
    showDigest();
}

/** The digest in the panel at the top right now, and those this page has shown. */
let digestShown = '';
const digestsSeen = new Set();
const DIGEST_ROWS = 8;

/** What the routines did in the quiet hours, once per page until it is read, here or on another device. */
function showDigest() {
    const x = unread().find((n) => n.digest);
    if (digestShown && !unread().some((n) => n.id === digestShown)) {
        if (document.querySelector('#top-notice.with-rows')) closeTopNotice();
        digestShown = '';
    }
    if (!x || digestsSeen.has(x.id)) return;
    digestsSeen.add(x.id);
    digestShown = x.id;
    const items = x.digest.items || [];
    const rest = [
        ...(items.length > DIGEST_ROWS ? [t('digest.more', { n: items.length - DIGEST_ROWS })] : []),
        ...(x.digest.quiet ? [t('digest.quiet', { n: x.digest.quiet })] : []),
    ].join(' · ');
    topNotice({
        title: x.title, sub: rest, ms: 0, onClose: () => readNotices([x.id]),
        rows: items.slice(0, DIGEST_ROWS).map((i) => ({
            text: `${senderName(i.botId)} · ${i.name}`, state: i.status,
            sub: i.status === 'ok' ? '' : i.error || t(`routine.status.${i.status}`), run: () => openChat(i.chatId, i.entryId),
        })),
    });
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

/** Everything that shows points: the badges, the icons, the pages and the panel if open. */
export function renderTodos() {
    refreshPlaces();
    markButtons();
    for (const p of panes) renderTodoBar(p);
    if (!el.todos.hidden) renderTodoPage();
    if (pageShown('tasks')) {
        renderApprovalBlock();
        renderNoticeTodos();
        refreshBoard();
    }
}

/** @param {string} page */
const pageShown = (page) => !el.gitPage.hidden && el.gitPage.dataset.page === page;

/**
 * What waits for the user's decision, with what it belongs to: the approvals of running missions and the approvals and
 * questions bots wait for in their chats, oldest first.
 */
export function pendingApprovals() {
    const missions = (state.missions || []).filter((m) => !MISSION_OVER.includes(m.status))
        .flatMap((m) => (m.approvals || []).map((a) => ({ mission: m, a, ts: a.createdAt || '' })));
    const chats = Object.values(state.approvals).map((a) => ({ mission: null, a, ts: a.ts || '' }));
    return [...missions, ...chats].sort((x, y) => x.ts.localeCompare(y.ts));
}

/** An approval of a list, told apart by `g`. @param {{ mission: any, a: any, ts: string }} x @returns {Ask} */
function askOfGrant({ mission, a, ts }) {
    const g = mission ? { ...missionApproval(mission, a), mission: a.requestedBy === 'system' ? `${mission.name} · ${t('approvals.system')}` : mission.name } : a;
    return { id: a.id, botId: g.botId, chatId: g.chatId, ts, title: g.summary || '', blocks: false, g };
}

/**
 * The block "Approvals" on top of the tab "Tasks" (wish of the user, 2026-12-12): the approvals as cards, the same as in
 * the chat (wish of the user, 2026-12-30; the bots' questions are cards of their own above it, renderNoticeTodos), and the
 * repos a machine could not pull with the way to let the bot bring them up to date. Nothing waiting, no block. Only what
 * changed is drawn anew: a note being typed on a card keeps its focus.
 */
export function renderApprovalBlock() {
    const list = pendingApprovals().filter((x) => x.mission || x.a.kind !== 'question').map(askOfGrant);
    const repos = stuckRepos();
    const box = el.approvalBlock;
    box.hidden = !list.length && !repos.length;
    if (box.hidden) {
        box.replaceChildren();
        return;
    }
    let block = /** @type {HTMLElement | null} */ (box.querySelector(':scope > .task-block'));
    if (!block) box.replaceChildren(block = node('div', 'task-block'));
    const folded = todosFolded.has('approvals');
    const head = button('', 'task-block-head', () => {
        if (folded) todosFolded.delete('approvals');
        else todosFolded.add('approvals');
        renderApprovalBlock();
    });
    head.setAttribute('aria-expanded', String(!folded));
    head.append(node('span', 'task-block-name', t('approvals.title')), node('span', 'task-block-count', String(list.length + repos.length)));
    block.querySelector(':scope > .task-block-head')?.remove();
    block.prepend(head);
    let cards = /** @type {HTMLElement | null} */ (block.querySelector(':scope > .ask-list'));
    if (folded || !list.length) cards?.remove();
    else {
        if (!cards) head.after(cards = node('ul', 'task-items ask-list'));
        fillAsks(cards, list, renderApprovalBlock);
    }
    block.querySelector(':scope > .repo-list')?.remove();
    if (folded || !repos.length) return;
    const rows = node('ul', 'task-items repo-list');
    for (const x of repos) rows.appendChild(repoRow(x));
    block.appendChild(rows);
}

/** A repo the machine could not simply pull: the bot brings it up to date from a job the user sees before sending. */
function repoRow(x) {
    const li = node('li', 'task-item approval-item');
    li.dataset.notice = x.id;
    const open = button('', 'task-row', () => goTo(x));
    open.append(node('span', 'task-tag', t('approvals.repo')), node('span', 'task-title', x.title));
    const line = node('div', 'task-line');
    line.appendChild(open);
    if (x.repo && x.chatId && bot(x.chatId)) {
        line.appendChild(button(t('notify.gitMerge'), 'btn small primary notice-action', () => {
            goTo(x);
            const p = panes.find((y) => y.chatId === x.chatId);
            if (!p) return;
            p.el.text.value = t('notify.gitMergeText', { repo: x.repo });
            p.el.text.dispatchEvent(new Event('input', { bubbles: true }));
            p.el.text.focus();
        }));
    }
    line.appendChild(button(t('approvals.dismiss'), 'btn small', () => readNotices([x.id])));
    li.appendChild(line);
    if (x.body) li.appendChild(node('div', 'approval-detail', x.body));
    return li;
}

/** Which lists of tasks are folded ('notices', 'panel') and which questions below the first ones are unfolded (for this page load). */
const todosFolded = new Set();
const questionsOpen = new Set();

/** So many questions of a list stand there as cards, the others as rows that unfold: a long list keeps the board in reach. */
const CARDS_SHOWN = 3;

/** One of `a` (asked in a chat), `x` (a point), `p` (the card of a person) and `g` (an approval). @typedef {{ id: string, botId: string, chatId: string, ts: string, title: string, blocks: boolean, deferred?: { at: string }, a?: any, x?: Todo, p?: ReturnType<typeof personAsks>[number], g?: any }} Ask */

/** @param {any} a a question (Approval) @returns {Ask} */
const askOfApproval = (a) => ({ id: a.id, botId: a.botId, chatId: a.chatId, ts: a.ts || '', title: a.questions?.[0]?.question || '', blocks: !a.late, deferred: a.deferred, a });

/** @param {Todo} x @returns {Ask} */
const askOfTodo = (x) => ({ id: x.id, botId: x.botId, chatId: x.chatId, ts: x.createdAt || '', title: x.title, blocks: !!x.blocks, deferred: x.deferred, x });

/** @param {ReturnType<typeof personAsks>[number]} p @returns {Ask} */
const askOfPerson = (p) => ({ id: p.entryId, botId: '', chatId: p.chatId, ts: p.ts || '', title: p.ask.title, blocks: false, deferred: p.deferred, p });

/** The one a bot waits for first, then the oldest. @param {Ask[]} list */
const inTurn = (list) => list.sort((p, q) => Number(q.blocks) - Number(p.blocks) || p.ts.localeCompare(q.ts));

/** Every open question: the ones the bots asked in their chats, their points of ask_user and the cards of people. @returns {Ask[]} */
export const openAsks = () => inTurn([...Object.values(state.approvals).filter((a) => a.kind === 'question').map(askOfApproval), ...open().map(askOfTodo), ...personAsks().map(askOfPerson)]);

/** @param {{ machine?: string, list: any[] }} f */
export function receivePersonAsks(f) {
    takePersonAsks(f);
    renderTodos();
}

/** The questions of a list as cards, the same as in the chat (wish of the user, 2026-12-30). @param {Ask[]} list @param {string} key @param {() => void} redraw */
function askBlock(list, key, redraw) {
    const box = node('div', 'task-block');
    const folded = todosFolded.has(key);
    const head = button('', 'task-block-head', () => {
        if (folded) todosFolded.delete(key);
        else todosFolded.add(key);
        redraw();
    });
    head.setAttribute('aria-expanded', String(!folded));
    head.append(node('span', 'task-block-name', t('question.title')), node('span', 'task-block-count', String(list.length)));
    box.appendChild(head);
    if (folded) return box;
    const items = node('ul', 'task-items ask-list');
    fillAsks(items, list, redraw);
    box.appendChild(items);
    return box;
}

/**
 * The cards of a list, kept where nothing on them changed: a card being answered keeps its focus and what is typed.
 * @param {HTMLElement} box @param {Ask[]} list @param {() => void} redraw @param {number} [cards] so many stand there unfolded
 */
function fillAsks(box, list, redraw, cards = CARDS_SHOWN) {
    const had = new Map(/** @type {HTMLElement[]} */ ([...box.children]).map((li) => [li.dataset.ask, li]));
    const rows = list.map((x, i) => {
        const shown = i < cards || questionsOpen.has(x.id);
        const looks = JSON.stringify([shown, x.title, x.blocks, x.deferred, x.g ? approvalLooks(x.g) : x.a ? questionLooks(x.a) : x.x ? todoLooks(x.x) : x.p?.ask]);
        const old = had.get(x.id);
        if (old && old.dataset.looks === looks) return old;
        const li = askRow(x, shown, redraw);
        li.dataset.ask = x.id;
        if (x.x) li.dataset.todo = x.id;
        li.dataset.looks = looks;
        return li;
    });
    for (const li of box.querySelectorAll(':scope > li')) if (!rows.includes(/** @type {HTMLElement} */ (li))) li.remove();
    rows.forEach((li, i) => { if (box.children[i] !== li) box.insertBefore(li, box.children[i] || null); });
}

/** @param {Ask} x @param {boolean} shown @param {() => void} redraw */
function askRow(x, shown, redraw) {
    const li = node('li', `task-item ask-item${shown ? ' shown' : ''}`);
    const toChat = () => { leaveTodos(); openChat(x.chatId); };
    // the place of the card in its chat, not just its end
    const toCard = () => { leaveTodos(); openChat(x.chatId, x.id); };
    // the picture leads to the bot itself, the button to the chat that asked (wish of the user, 2027-01-01)
    const toBot = (/** @type {string} */ id) => { leaveTodos(); openChat(id); };
    // an answer leads to the chat that goes on with it (wish of the user, 2027-01-01); "Go through" stays for the next one
    const answered = () => { if (!walking()) toChat(); };
    if (shown && x.p) {
        // the card as in the chat with the person, with who sent it and the way there
        const k = node('div', 'approval person-card');
        k.append(headOf(x.chatId, undefined, { toBot, ts: x.ts }), askCard(x.chatId, (state.history[x.chatId] || []).find((e) => e.id === x.id) || entryOf(x.p), toCard));
        li.appendChild(k);
        return li;
    }
    if (shown && x.g) {
        const { missionId } = x.g;
        li.appendChild(approvalCard(x.g, { toChat: missionId ? () => openMissionApproval(missionId, x.id) : toCard, toBot }));
        return li;
    }
    if (shown) {
        li.appendChild(x.a ? questionCard(x.a, { toChat, answered, toBot, toCard }) : todoCard(/** @type {Todo} */ (x.x), { toChat, answered, toBot, toCard }));
        return li;
    }
    const row = button('', 'task-row', () => { questionsOpen.add(x.id); redraw(); });
    row.setAttribute('aria-expanded', 'false');
    row.append(node('span', 'task-tag', x.p ? person(x.chatId).name : senderName(x.botId)), node('span', 'task-title', x.title));
    if (x.ts) row.appendChild(askedAt(x.ts));
    if (x.deferred) row.appendChild(node('span', 'task-state', t('question.off')));
    else if (x.blocks) row.appendChild(node('span', 'task-state', t('todo.blocks')));
    li.appendChild(row);
    return li;
}

/** "In a new chat": the machine made it, with nothing but the card. @param {{ chatId: string }} f */
export function receiveAskMoved(f) {
    if (document.querySelector('.board-detail')) closeDetail();
    leaveTodos();
    // the list with the new chat comes first; to be safe only open it once it is known
    if (allChats().includes(f.chatId)) openChat(f.chatId);
    else state.openAfterBots = f.chatId;
}

/** "Go through": one question after the other, the bots that wait first; what was skipped, by id. @type {Set<string> | null} */
let walk = null;

/** Whether "Go through" is on: an answer then brings up the next question instead of its chat. */
export const walking = () => !!walk;

/** @param {Ask[]} active */
function walkFoot(active) {
    const left = active.filter((x) => !walk?.has(x.id));
    const row = node('div', 'ask-walk');
    row.append(node('span', 'ask-walk-left', tn('question.left', left.length)),
        button(t('question.skip'), 'btn small', () => { walk?.add(left[0].id); if (left.length < 2) walk = null; renderNoticeTodos(); }),
        button(t('question.stop'), 'btn small', () => { walk = null; renderNoticeTodos(); }));
    return row;
}

/**
 * The open questions on top of the tab "Tasks" (wishes of the user, 2026-11-29 and 2026-12-30), to be answered right
 * there: those of the bots and of other people. A point a loaded tasks.md shows is on the board below, with the same
 * card, and only "Go through" brings it up here. The ones put off stand in a list of their own, folded. None, no heading.
 */
export function renderNoticeTodos() {
    const all = openAsks();
    const active = all.filter((x) => !x.deferred);
    const later = all.filter((x) => x.deferred);
    if (walk && !active.some((x) => !walk?.has(x.id))) walk = null;
    const list = walk ? active.filter((x) => !walk?.has(x.id)).slice(0, 1) : active.filter((x) => !x.x || !inFile(x.x));
    const canWalk = active.length > 1;
    const folded = todosFolded.has('notices') && !walk;
    el.noticeTodoHead.hidden = !list.length && !canWalk;
    el.noticeTodoList.hidden = (!list.length || folded) && !later.length;
    // the head alone from the block, so the cards on screen stay where they are
    el.noticeTodoHead.replaceChildren();
    if (!el.noticeTodoHead.hidden) {
        const head = /** @type {HTMLElement} */ (askBlock([], 'notices', renderNoticeTodos).firstChild);
        /** @type {HTMLElement} */ (head.querySelector('.task-block-count')).textContent = String(active.length);
        el.noticeTodoHead.append(head, ...(canWalk && !walk ? [button(t('question.walk'), 'btn small ask-walk-start', () => { walk = new Set(); renderNoticeTodos(); })] : []));
    }
    let items = /** @type {HTMLElement | null} */ (el.noticeTodoList.querySelector(':scope > .ask-list'));
    if (folded || !list.length) items?.remove();
    else {
        if (!items) el.noticeTodoList.prepend(items = node('ul', 'task-items ask-list'));
        fillAsks(items, list, renderNoticeTodos);
    }
    el.noticeTodoList.querySelector(':scope > .ask-walk')?.remove();
    if (walk) items?.after(walkFoot(active));
    renderLater(later);
}

/** The questions put off, below the open ones; folded until asked for. @param {Ask[]} list */
function renderLater(list) {
    let box = /** @type {HTMLElement | null} */ (el.noticeTodoList.querySelector(':scope > .ask-later'));
    if (!list.length) {
        box?.remove();
        return;
    }
    if (!box) el.noticeTodoList.append(box = node('div', 'task-block ask-later'));
    const shown = questionsOpen.has('later');
    const head = button('', 'task-block-head', () => {
        if (shown) questionsOpen.delete('later');
        else questionsOpen.add('later');
        renderNoticeTodos();
    });
    head.setAttribute('aria-expanded', String(shown));
    head.append(node('span', 'task-block-name', t('question.offTitle')), node('span', 'task-block-count', String(list.length)));
    box.querySelector('.task-block-head')?.remove();
    box.prepend(head);
    let items = /** @type {HTMLElement | null} */ (box.querySelector('.ask-list'));
    if (!shown) items?.remove();
    else {
        if (!items) box.append(items = node('ul', 'task-items ask-list'));
        fillAsks(items, list, renderNoticeTodos, 0);
    }
}

/** The badges of the tab bar: the repos on "Status", what waits for the user on "Tasks". */
function renderBell() {
    renderStatusBadge();
    renderTasksBadge();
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
    const n = chatId ? openOf(chatId).filter((x) => !x.deferred).length : 0;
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
 * A tap on a card or a notification leads to the chat: the status or the tasks page goes, the panel too on the phone
 * and the tablet, a docked column stays.
 */
export function leaveTodos() {
    if (pageShown('machines') || pageShown('tasks')) closeGitPage();
    if (!el.todos.hidden && !el.app.classList.contains('todos-docked')) closeTodos();
}

/** The search at the top of the panel (wish of the user, 2026-12-10): words that all have to occur in a task. */
let panelQuery = '';

/** Whether a text holds every word of the panel's search. @param {string} text */
function panelMatch(text) {
    const words = panelQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = text.toLowerCase();
    return words.every((w) => hay.includes(w));
}

/** Once at the start: the panel's search filters its points and tasks as one types. */
export function setupTodosSearch() {
    const field = /** @type {HTMLInputElement} */ (document.getElementById('todos-search'));
    field.addEventListener('input', () => { panelQuery = field.value.trim(); renderTodoPage(); });
}

function renderTodoPage() {
    const name = isGroup(scope) ? group(scope)?.name || '' : bot(scope)?.name || botIdOf(scope);
    el.todosTitle.textContent = t('todo.forBot', { bot: name });
    // a card being answered or a task being written keeps what is typed in it while other things change
    const active = document.activeElement;
    if (active && /^(TEXTAREA|INPUT|SELECT)$/.test(active.tagName) && el.todoList.contains(active) && active.checkVisibility()) return;
    // the points for the user as a list to tick off, like the tasks.md below it (wish of the user, 2026-12-02)
    const file = isGroup(scope) || isPerson(scope) ? null : tasksSection(botIdOf(scope), true);
    const mine = openOf(scope).filter((x) => (!file || !inFile(x)) && panelMatch(`${x.title} ${x.steps}`)).map(askOfTodo);
    el.todoList.replaceChildren(...(mine.length ? [askBlock(mine, 'panel', renderTodoPage)] : []));
    if (!mine.length && !file) el.todoList.appendChild(node('p', 'empty-small', t(panelQuery ? 'todo.noHits' : 'todo.none')));
    // the tasks belong to the bot, also in a chat moved on its own
    if (file && chatHomeOf(scope)) el.todoList.prepend(node('p', 'empty-small', t('todo.staysWithBot', { name })));
    if (file) el.todoList.appendChild(file);
    setPanelFoot(el.todos, isGroup(scope) || isPerson(scope) ? [] : tasksFoot(botIdOf(scope)));
}

// ---------------------------------------------------------------- tasks.md

/**
 * @typedef {{ key: string, line: number, checked: boolean, num?: number, tag?: string, marks?: string[], title: string, prio?: number, due?: string, you?: boolean, todo?: string, who?: string[], goals?: string[], quadrant?: string, doneAt?: string }} TaskItem
 * @typedef {{ name: string, done: boolean, prio?: number, tasks: TaskItem[] }} TaskBlock
 * @typedef {{ id: string, action: string, key?: string, title?: string, block?: string, text?: string, due?: string, newTitle?: string, who?: string[], goal?: string, quadrant?: string }} TaskChange
 * @typedef {{ botId: string, file?: string, blocks: TaskBlock[], pending: TaskChange[], chatId?: string, work: Record<string, string>, evaluating?: string[], plans?: { file: string, title: string, date?: string, done: boolean }[], goals?: import('./goals.js').Goal[], goalsFile?: string }} TasksFile
 */

/** @type {Map<string, TasksFile>} the last answer per bot (also the board's, board.js) */
export const taskFiles = new Map();
/** @type {Map<string, string>} full texts by bot and key, as the backend sent them */
const taskTexts = new Map();
/** Blocks folded or unfolded against their default (bot|name). */
const blockToggled = new Set();

/** Asks the bot's machine for its tasks.md; the answer renders. */
export function loadTasks(botId) {
    const b = bot(botId);
    if (!b || !state.online.length) return;
    send({ type: 'tasks_get', botId }, responsibleMachine(b) || undefined);
}

export function receiveTasks(f) {
    if (!f || typeof f.botId !== 'string') return;
    taskFiles.set(f.botId, { botId: f.botId, file: f.file, blocks: Array.isArray(f.blocks) ? f.blocks : [], pending: Array.isArray(f.pending) ? f.pending : [], chatId: f.chatId, work: f.work && typeof f.work === 'object' ? f.work : {}, evaluating: Array.isArray(f.evaluating) ? f.evaluating : [], plans: Array.isArray(f.plans) ? f.plans : [], ...(Array.isArray(f.goals) ? { goals: f.goals, goalsFile: f.goalsFile } : {}) });
    noteTasks(f.botId, Array.isArray(f.blocks) ? f.blocks : []);
    for (const k of taskTexts.keys()) if (k.startsWith(f.botId + '|')) taskTexts.delete(k);
    if (!el.todos.hidden && !isGroup(scope) && botIdOf(scope) === f.botId) renderTodoPage();
    refreshBoard();
}

export function receiveTaskDetail(f) {
    if (!f || typeof f.botId !== 'string') return;
    taskTexts.set(`${f.botId}|${f.key}`, String(f.text || ''));
    // the panel's and the board's open task
    for (const box of document.querySelectorAll(`.task-text[data-key="${CSS.escape(`${f.botId}|${f.key}`)}"]`)) box.innerHTML = md(String(f.text || ''));
    // the board's window of the task fills its description
    refreshBoard();
}

/** @type {Map<string, { tasks: TaskItem[], texts: Record<string, string> }>} each bot's tasks-done.md, once asked for (board.js) */
export const taskArchives = new Map();

/** Asks the bot's machine for its tasks-done.md (the ticked tasks older than 14 days), for the board's search. @param {string} botId */
export function loadArchive(botId) {
    const b = bot(botId);
    if (!b || !state.online.length) return;
    send({ type: 'tasks_archive_get', botId }, responsibleMachine(b) || undefined);
}

export function receiveTasksArchive(f) {
    if (!f || typeof f.botId !== 'string') return;
    taskArchives.set(f.botId, { tasks: Array.isArray(f.tasks) ? f.tasks : [], texts: f.texts && typeof f.texts === 'object' ? f.texts : {} });
    refreshBoard();
}

/** The full text of a task as far as it came (board.js). @param {string} botId @param {string} key */
export const taskText = (botId, key) => taskTexts.get(`${botId}|${key}`);

/** Tasks handed over from the board: their chat starts without leaving the board, the card moves on. */
const stayOnBoard = new Set();

/** The conversation a task_work started: the panel gives way (a docked column stays) and the chat opens. */
export function receiveTaskWork(f) {
    if (!f || typeof f.chatId !== 'string') return;
    const file = taskFiles.get(f.botId);
    if (file) file.work = { ...file.work, [f.key]: f.chatId };
    if (stayOnBoard.delete(`${f.botId}|${f.key}`)) {
        refreshBoard();
        return;
    }
    leaveTodos();
    openChat(f.chatId);
}

/**
 * "Implement": to the bot's machine, which starts a conversation for it; one already running is opened. From the board
 * (`stay`) the chat starts without leaving it.
 */
export function workOn(botId, key, stay = false, evaluate = false, note = '') {
    const f = taskFiles.get(botId);
    const running = f?.work[key];
    // a chat that only evaluated the task: "Implement" starts the work there (the backend sends the job)
    const evaluated = !!running && !evaluate && !!f?.evaluating?.includes(key);
    // "Evaluate" always goes to the backend: in the chat implementing it, it asks where the task stands
    if (running && !evaluated && !evaluate) {
        leaveTodos();
        openChat(running);
        return;
    }
    const b = bot(botId);
    if (!b || !state.online.length) return;
    if (stay) stayOnBoard.add(`${botId}|${key}`);
    if (evaluated && f) f.evaluating = (f.evaluating || []).filter((k) => k !== key);
    send({ type: 'task_work', botId, key, ...(evaluate ? { evaluate: true } : {}), ...(evaluate && note.trim() ? { note: note.trim() } : {}) }, responsibleMachine(b) || undefined);
}

export function requestText(botId, key) {
    const b = bot(botId);
    if (b) send({ type: 'task_detail', botId, key }, responsibleMachine(b) || undefined);
}

/** The panel and the board after a change of the tasks here. */
function redrawTasks() {
    if (!el.todos.hidden) renderTodoPage();
    refreshBoard();
}

/** A change for the bot to write; shown as pending at once. @param {string} botId @param {Omit<TaskChange, 'id'>} change */
export function askBot(botId, change) {
    const b = bot(botId);
    if (!b || !state.online.length) return false;
    const full = { id: `tc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...change };
    send({ type: 'task_change', botId, change: full }, responsibleMachine(b) || undefined);
    const f = taskFiles.get(botId);
    if (f) f.pending = [...f.pending, /** @type {TaskChange} */ (full)];
    redrawTasks();
    return true;
}

/** @param {string} label @param {string} cls @param {() => void} onClick */
function button(label, cls, onClick) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls, label));
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
}

/**
 * The section of the bot's tasks.md below its points; null before the first answer (an older backend never answers).
 * In the panel (`panel`, with its search) the plans come first and only what is open shows, no done tasks or blocks
 * (wish of the user, 2026-12-15); the board's list keeps the whole file.
 */
export function tasksSection(botId, panel = false) {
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
    if (panel) {
        panelTasks(f, box);
        return box;
    }
    for (const b of f.blocks) box.appendChild(blockOf(f, b));
    if (!f.blocks.length) box.appendChild(node('p', 'empty-small', t('tasks.empty')));
    const plans = plansBlock(f, '');
    if (plans) box.appendChild(plans);
    return box;
}

/** How the panel groups the open tasks: by their column on the board, or by the priority of their block. */
const PANEL_GROUP_KEY = 'openfolk.panelTaskGroups';
const panelGroups = () => storage.get(PANEL_GROUP_KEY) === 'prio' ? 'prio' : 'status';

/**
 * The panel's tasks (wish of the user, 2026-12-15): on top the switch between "Status" and "Priority", then the open
 * plans, then only what is not done: by status the groups "Review", "In progress", "Open", each task with its
 * priority as a badge; by priority the blocks of the file, most urgent first. A search unfolds every group and keeps
 * its hits. @param {TasksFile} f @param {HTMLElement} box
 */
function panelTasks(f, box) {
    const how = panelGroups();
    const seg = node('div', 'segmented tasks-group');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', t('tasks.groupBy'));
    for (const [v, label] of [['status', t('tasks.byStatus')], ['prio', t('board.prio')]]) {
        const b = button(label, 'seg' + (how === v ? ' on' : ''), () => { storage.set(PANEL_GROUP_KEY, v); redrawTasks(); });
        b.setAttribute('aria-pressed', String(how === v));
        seg.appendChild(b);
    }
    box.appendChild(seg);
    const q = panelQuery;
    const plans = plansBlock(f, q);
    if (plans) box.appendChild(plans);
    let shown = 0;
    if (how === 'status') {
        const cards = openCardsOf(f.botId).filter((c) => !q || taskMatch(c.item, c.block));
        const adds = q ? [] : f.pending.filter((c) => c.action === 'add');
        for (const col of ['review', 'work', 'open']) {
            const list = cards.filter((c) => c.col === col).sort((a, b) => rankOf(a.item) - rankOf(b.item) || (a.item.prio || 9) - (b.item.prio || 9) || a.index - b.index);
            const pending = col === 'open' ? adds : [];
            if (!list.length && !pending.length) continue;
            shown++;
            box.appendChild(groupOf(f, `#col-${col}`, t(`board.col.${col}`), [...pending.map(pendingItem), ...list.map((c) => itemOf(f, c.block, c.item, true))], !q));
        }
    } else {
        /** @type {(x: TaskItem, b: TaskBlock) => boolean} */
        const shows = (x, b) => !x.checked && (!q || taskMatch(x, b));
        const adding = (b) => !q && f.pending.some((c) => c.action === 'add' && c.block === b.name);
        const blocks = f.blocks.filter((b) => !b.done && (b.tasks.some((x) => shows(x, b)) || adding(b)))
            .map((b, i) => ({ b, i })).sort((x, y) => (x.b.prio || 9) - (y.b.prio || 9) || x.i - y.i).map((x) => x.b);
        for (const b of blocks) box.appendChild(blockOf(f, b, (x) => shows(x, b), !q));
        shown = blocks.length;
    }
    if (!shown) box.appendChild(node('p', 'empty-small', t(q ? 'todo.noHits' : 'tasks.empty')));
}

/**
 * A group of the panel like a block of the file: its name and count, folded by a tap.
 * @param {TasksFile} f @param {string} key @param {string} name @param {HTMLElement[]} items @param {boolean} foldable
 */
function groupOf(f, key, name, items, foldable) {
    const id = `${f.botId}|${key}`;
    const folded = foldable && blockToggled.has(id);
    const box = node('div', 'task-block task-group');
    box.dataset.group = key.slice(1);
    const head = button('', 'task-block-head', () => {
        if (blockToggled.has(id)) blockToggled.delete(id);
        else blockToggled.add(id);
        redrawTasks();
    });
    head.setAttribute('aria-expanded', String(!folded));
    head.append(node('span', 'task-block-name', name), node('span', 'task-block-count', String(items.length)));
    box.appendChild(head);
    if (folded) return box;
    const list = node('ul', 'task-items');
    list.append(...items);
    box.appendChild(list);
    return box;
}

/** Plan blocks showing all their plans (for this page load). */
const plansAll = new Set();
/** How many open plans a block shows before "More". */
const PLANS_SHOWN = 10;

/**
 * The open plans of the folder (.claude/plans/) as a block "Plans" below the tasks, as on the board (wish of the user,
 * 2026-12-10): newest first, a tap opens the plan's file. @param {TasksFile} f @param {string} q the panel's search
 */
function plansBlock(f, q) {
    const open = (f.plans || []).filter((p) => !p.done && (!q || panelMatch(`${p.title} ${p.file} ${p.date || ''}`)));
    if (!open.length) return null;
    const id = `${f.botId}|#plans`;
    const folded = !q && blockToggled.has(id);
    const box = node('div', 'task-block task-plans');
    const head = button('', 'task-block-head', () => {
        if (blockToggled.has(id)) blockToggled.delete(id);
        else blockToggled.add(id);
        redrawTasks();
    });
    head.setAttribute('aria-expanded', String(!folded));
    head.append(node('span', 'task-block-name', t('board.col.plans')), node('span', 'task-block-count', String(open.length)));
    box.appendChild(head);
    if (folded) return box;
    const list = node('ul', 'task-items');
    const cut = q || plansAll.has(f.botId) ? open : open.slice(0, PLANS_SHOWN);
    for (const p of cut) {
        const li = node('li', 'task-item plan-item');
        li.dataset.plan = p.file;
        const row = button('', 'task-row', () => {
            leaveTodos();
            closeGitPage();
            openFileOf(f.botId, p.file);
        });
        row.title = p.file;
        if (p.date) {
            const d = new Date(`${p.date}T00:00:00`);
            row.appendChild(node('span', 'task-num', d.toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })));
        }
        row.appendChild(node('span', 'task-title', p.title));
        li.appendChild(row);
        list.appendChild(li);
    }
    box.appendChild(list);
    if (open.length > cut.length) box.appendChild(button(t('board.more', { n: open.length - cut.length }), 'link board-more', () => { plansAll.add(f.botId); redrawTasks(); }));
    return box;
}

/** "New task" in the bar at the bottom of the panel, while the file is there and its form is not open. */
function tasksFoot(botId) {
    const f = taskFiles.get(botId);
    if (!f || !f.file) return [];
    // the window of a card, as on the board (wish of the user, 2026-12-15)
    const b = button('', 'btn small tasks-new', () => openNewTask(botId));
    // an icon and a short label, as every button of the bar (wish of the user, 2026-11-29)
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    b.appendChild(node('span', '', t('tasks.foot.new')));
    b.title = t('tasks.new');
    // the same tasks as a board (tab "Tasks"), filtered to this bot
    const board = button('', 'btn small tasks-board', () => { closeTodos(); openTasksPage(botId); });
    board.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/></svg>';
    board.appendChild(node('span', '', t('board.title')));
    board.title = t('board.open');
    return [b, board];
}

/** A task of the panel's search: number, title, tag, block, due date. @param {TaskItem} x @param {TaskBlock} b */
const taskMatch = (x, b) => panelMatch([x.num ? `#${x.num}` : '', x.title, x.tag || '', b.name, x.due || ''].join(' '));

/**
 * One block of the file: its name with the number of open tasks, folded for the block of done ones; with `only` (a
 * search) unfolded and only the tasks it lets through, unless `foldable` (the panel's open tasks without a search).
 * @param {TasksFile} f @param {TaskBlock} b @param {(x: TaskItem) => boolean} [only] @param {boolean} [foldable]
 */
export function blockOf(f, b, only, foldable = false) {
    const id = `${f.botId}|${b.name}`;
    const folded = (!only || foldable) && b.done !== blockToggled.has(id);
    const box = node('div', 'task-block' + (b.done ? ' done' : ''));
    const open = b.tasks.filter((x) => !x.checked).length;
    const head = button('', 'task-block-head', () => {
        if (blockToggled.has(id)) blockToggled.delete(id);
        else blockToggled.add(id);
        redrawTasks();
    });
    head.setAttribute('aria-expanded', String(!folded));
    head.append(node('span', 'task-block-name', b.name || t('tasks.noBlock')), node('span', 'task-block-count', String(b.done ? b.tasks.length : open)));
    box.appendChild(head);
    if (folded) return box;
    const list = node('ul', 'task-items');
    for (const c of f.pending) {
        if (c.action === 'add' && c.block === b.name && (!only || panelMatch(c.title || ''))) list.appendChild(pendingItem(c));
    }
    for (const x of b.tasks) if (!only || only(x)) list.appendChild(itemOf(f, b, x));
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

/**
 * One task as a plain row: no box and no buttons, a tap opens the same window as its card on the board, where it goes
 * on (wish of the user, 2026-12-07). `flat`: in a list sorted across the blocks (board.js), with the priority as a
 * badge, which a block names otherwise.
 * @param {TasksFile} f @param {TaskBlock} b @param {TaskItem} x @param {boolean} [flat]
 */
export function itemOf(f, b, x, flat = false) {
    const change = f.pending.find((c) => c.key === x.key);
    const li = node('li', 'task-item' + (x.checked || b.done ? ' checked' : '') + (change ? ' pending' : ''));
    li.dataset.task = x.key;
    const row = button('', 'task-row', () => openTaskCard(f.botId, x.key));
    row.disabled = !!change;
    if (x.num) row.appendChild(node('span', 'task-num', `#${x.num}`));
    if (x.marks?.length) row.appendChild(node('span', 'task-marks', x.marks.join(' ')));
    if (x.tag) row.appendChild(node('span', 'task-tag', x.tag));
    row.appendChild(node('span', 'task-title', x.title));
    row.append(...taskBadges(x, b, flat));
    if (change) row.appendChild(node('span', 'task-state', t('tasks.pending')));
    const line = node('div', 'task-line');
    line.appendChild(row);
    li.appendChild(line);
    return li;
}

/** The Eisenhower quadrants, most pressing first. */
export const QUADRANTS = ['A', 'B', 'C', 'D'];
/** How pressing a task is, 1 to 4, 9 without either: its quadrant, else its priority. @param {{ quadrant?: string, prio?: number }} x */
export const rankOf = (x) => (x.quadrant ? QUADRANTS.indexOf(x.quadrant) + 1 : x.prio || 9);

/**
 * The badges of a task: its quadrant or else its priority (or, without one, its block's name) where no block names it, and its due date,
 * red when it is over, orange within three days.
 * @param {TaskItem} x @param {TaskBlock | undefined} b @param {boolean} [prio]
 */
export function taskBadges(x, b, prio = true) {
    const out = [];
    // the quadrant instead of the priority, never both: two answers could contradict each other
    if (x.quadrant) out.push(node('span', `task-badge quadrant p${rankOf(x)}`, t(`matrix.${x.quadrant}`)));
    else if (prio && x.prio) out.push(node('span', `task-badge prio p${x.prio}`, t(`board.prio${x.prio}`)));
    else if (prio && b && b.name && !b.done) out.push(node('span', 'task-badge block', b.name));
    out.push(...goalBadges(x));
    if (x.due && !x.checked) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const d = new Date(`${x.due}T00:00:00`);
        const days = Math.round((d.getTime() - today.getTime()) / 86_400_000);
        const text = days === 0 ? t('board.today') : days === 1 ? t('board.tomorrow')
            : d.toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
        const badge = node('span', 'task-badge due' + (days < 0 ? ' over' : days <= 3 ? ' soon' : ''), text);
        badge.title = t(days < 0 ? 'board.overdue' : 'board.due', { date: d.toLocaleDateString(locale()) });
        out.push(badge);
    }
    // the day it was ticked off ("✅ 2026-12-06"); after 14 days it moves to the tasks-done.md
    if (x.checked && x.doneAt) {
        const d = new Date(`${x.doneAt}T00:00:00`);
        const badge = node('span', 'task-badge done-at', d.toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }));
        badge.title = t('board.doneOn', { date: d.toLocaleDateString(locale()) });
        out.push(badge);
    }
    return out;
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

/** To the bot's machine, which wakes it; shown as answered at once, the backend's list follows. */
export function resolve(x, how, answer, hint) {
    const b = bot(x.botId);
    // the file of the machine its chat works on (todos.ts pointHere)
    const where = machineOfChat(x.chatId) || (b ? responsibleMachine(b) : undefined);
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
