/* OpenFolk web app: the column next to the chat on wide screens (wishes of the user, 2026-11-29). The bot's page, its
   folder tree and its points "for you to do" open with the icons in the chat's head as a panel over the chat, as on a
   tablet: a click beside it closes it. Where there is room (panes.js canDockInfo) the pin at its top left pins it: then
   it is a column of its own that stays for the open chat, follows the chat that opens and is switched by the tabs on its
   top; a click beside it leaves it, its × folds it away until an icon opens it again, the pin unpins it. Pin, part and
   fold stay on this device. Narrower, the three stay what they were: a page on the phone, a panel on a tablet. */
import { t } from './i18n.js';
import { SIDE_KEY, closest, el, node, state, storage } from './core.js';
import { NARROW_PX, activePane, canDockInfo, closeSettings, layoutPanes, onLayout, panes, setSidePinned } from './panes.js';
import { bot, group, isGroup, isPerson, botPlace } from './e2e.js';
import { closeChanges, openBotChanges, openGroupEditor, openInfo } from './editors.js';
import { closeFiles, filesOpenFor, openFiles } from './files.js';
import { closeTodos, openTodos } from './todos.js';
import { closeExplain, explainOpenFor, hasExplain, openExplain } from './explain.js';
import { closeTerminal, openTerminal, terminalAllowed, terminalOpenFor } from './terminal.js';
import { browserAllowed, browserOpenFor, closeBrowser, openBrowser } from './browser-view.js';
import { closeDashboard, dashboardAllowed, dashboardOpenFor, openDashboard } from './dashboard.js';
import { chatsOpenFor, closeChats, openChatsPanel } from './chats.js';
import { closeDialog } from './menus.js';
import { closeVaultSide, mayManageVault, openVaultSide, vaultSideOpenFor } from './vault.js';
import { conversationsOf } from './connection.js';
import { openSettingsInSide, settingsInSide } from './settings.js';
import { isUnread } from './chat-features.js';
import { showPanelFind } from './side-search.js';
import { watchBlockTabs } from './block-tabs.js';
import { closePersonSide, openPersonSide, personSideOpenFor } from './person-side.js';

/** @typedef {'chats' | 'info' | 'files' | 'vault' | 'todos' | 'changes' | 'terminal' | 'browser' | 'dashboard' | 'explain' | 'setup' | 'person'} SideView */

/** @type {SideView[]} */
/** In the order of the icons in the chat's head; the bot's page last (wish of the user, 2026-11-29), the terminal after
    the open changes (wish of the user, 2026-11-30; it has no icon in the head, only its tab). The bot's chats first
    (wish of the user, 2026-11-30), only a tab as well: the tabs above the chat lead to the open ones. The vault of the
    folder after its files (wish of the user, 2026-11-30), a tab only and for those who manage the vault. The bot's
    browser after the terminal (wish of the user, 2026-12-05), a tab only, for the same people. The bot's knowledge is a
    block of the bot's page again (wish of the user, 2026-12-10; 2026-12-08 to then a tab of its own). */
// The bot's chats have their tab again (wish of the user, 2026-12-28; from 2026-12-17 a block of the bot's page). The
// terminal and the browser stay two parts but share the tab "Tools" (same day), with a row below it to switch; a
// bot's dashboard is the third part there (wish of the user, 2026-12-30), only for a bot that names one
const VIEWS = ['chats', 'files', 'vault', 'todos', 'changes', 'terminal', 'browser', 'dashboard', 'explain', 'info', 'setup'];
// Setup right of the bot's settings (wish of the user, 2026-12-10): the whole of Setup as a panel of the column

/** The parts behind the tab "Tools". @type {SideView[]} */
const TOOLS = ['terminal', 'browser', 'dashboard'];

/** `tool`: the part of "Tools" shown last. @returns {{ view: SideView, pinned: boolean, folded: boolean, tool: SideView }} */
function load() {
    try {
        const v = JSON.parse(storage.get(SIDE_KEY) || '{}');
        return { view: [...VIEWS, 'person'].includes(v.view) ? v.view : 'info', pinned: v.pinned === true, folded: v.folded === true, tool: TOOLS.includes(v.tool) ? v.tool : 'terminal' };
    } catch {
        return { view: 'info', pinned: false, folded: false, tool: 'terminal' };
    }
}

const side = load();
setSidePinned(side.pinned);
const save = () => storage.set(SIDE_KEY, JSON.stringify(side));
/** Whether the column was docked at the last look: going narrower, what it showed gives way instead of covering the chat. */
let wasDocked = false;
/** syncSide opens panels, which lay out again: no second round from inside the first. */
let syncing = false;
/** Whether a page or the settings had the whole width at the last layout. */
let covered = false;

/** Whether the pinned column stands next to the chat right now. */
const pinnedHere = () => side.pinned && canDockInfo();

/** A page of the frame (status, notifications, missions; not a file of the tree, which stays next to it) or the settings. */
function pageCovers() {
    const page = el.gitPage.hidden ? '' : el.gitPage.dataset.page;
    return (Boolean(page) && page !== 'file') || (!el.settings.hidden && !settingsInSide());
}

/**
 * What the column can show for a chat: a bot's chats the first four, a group its members' points, a person their panel;
 * the notes of the explain mode wherever the chat has some, but not on the phone (wish of the user, 2026-12-02).
 * @returns {SideView[]}
 */
function viewsOf(chatId) {
    if (!chatId) return [];
    const phone = window.innerWidth <= NARROW_PX;
    const own = /** @type {SideView[]} */ (isGroup(chatId) ? ['todos', 'explain', 'setup'] : bot(chatId) ? VIEWS : isPerson(chatId) ? ['person'] : ['explain']);
    return own.filter((v) => (v !== 'explain' || (hasExplain(chatId) && !phone))
        && (v !== 'terminal' || terminalAllowed()) && (v !== 'browser' || browserAllowed()) && (v !== 'dashboard' || dashboardAllowed(chatId)) && (v !== 'vault' || mayManageVault()));
}

/** Which of the three shows this chat's part right now, or null. @returns {SideView | null} */
function shownFor(chatId) {
    if (chatId && settingsInSide() && viewsOf(chatId).includes('setup')) return 'setup';
    const b = bot(chatId);
    if (b && !el.info.hidden && state.infoChat === b.id) return 'info';
    if (chatsOpenFor(chatId)) return 'chats';
    if (filesOpenFor(chatId)) return 'files';
    if (vaultSideOpenFor(chatId)) return 'vault';
    if (!el.todos.hidden && el.todos.dataset.scope === chatId) return 'todos';
    if (b && !el.changes.hidden && state.changesBot === botPlace(chatId)) return 'changes';
    if (terminalOpenFor(chatId)) return 'terminal';
    if (browserOpenFor(chatId)) return 'browser';
    if (dashboardOpenFor(chatId)) return 'dashboard';
    if (explainOpenFor(chatId)) return 'explain';
    if (personSideOpenFor(chatId)) return 'person';
    return null;
}

/** @param {SideView} view */
function show(view, chatId) {
    if (view === 'info') openInfo(chatId);
    else if (view === 'chats') openChatsPanel(chatId);
    else if (view === 'files') openFiles(chatId);
    else if (view === 'vault') openVaultSide(chatId);
    else if (view === 'changes') openBotChanges(chatId);
    else if (view === 'terminal') openTerminal(chatId);
    else if (view === 'browser') openBrowser(chatId);
    else if (view === 'dashboard') openDashboard(chatId);
    else if (view === 'explain') openExplain(chatId);
    else if (view === 'person') openPersonSide(chatId);
    else if (view === 'setup') { closeSideExcept('setup'); openSettingsInSide(); }
    else openTodos(chatId);
}

/** The panels of the column: its element and how it closes. A further one adds itself here and to VIEWS. */
const PANELS = {
    chats: { node: () => el.chats, close: () => closeChats() },
    info: { node: () => el.info, close: () => closeDialog(el.info) },
    files: { node: () => el.files, close: () => closeFiles() },
    vault: { node: () => el.vaultSide, close: () => closeVaultSide() },
    todos: { node: () => el.todos, close: () => closeTodos() },
    changes: { node: () => el.changes, close: () => closeChanges() },
    terminal: { node: () => el.terminal, close: () => closeTerminal() },
    browser: { node: () => el.browser, close: () => closeBrowser() },
    dashboard: { node: () => el.dashboard, close: () => closeDashboard() },
    explain: { node: () => el.explain, close: () => closeExplain() },
    person: { node: () => el.personSide, close: () => closePersonSide() },
    // Setup's own page (from the tab bar) is no panel: only the one opened from the chat menu closes with them
    setup: { node: () => el.settings, close: () => { if (settingsInSide()) closeSettings(); } },
};

/**
 * One column on the right: whatever opens one of the panels closes the others first, on every screen (on the phone
 * and the tablet they would cover each other). @param {SideView | ''} view
 */
export function closeSideExcept(view) {
    for (const [name, panel] of Object.entries(PANELS)) {
        if (name !== view && !panel.node().hidden) panel.close();
        // a panel opening anew slides in again, whatever a switch of tabs left on it
        if (name !== view || panel.node().hidden) panel.node().classList.remove('no-slide');
    }
}

/**
 * The bar of buttons at the bottom of a panel of the column (wish of the user, 2026-11-29: the same in every panel):
 * it stays in view while the panel scrolls. Every panel puts its actions there through this function; no parts, no
 * bar. @param {HTMLElement} overlay #info, #files, #todos, #changes @param {Node[]} parts
 */
export function setPanelFoot(overlay, parts) {
    const panel = /** @type {HTMLElement} */ (overlay.querySelector('.dialog.panel'));
    let foot = /** @type {HTMLElement | null} */ (panel.querySelector(':scope > .panel-foot'));
    if (!parts.length) {
        foot?.remove();
        return;
    }
    if (!foot) foot = node('div', 'panel-foot');
    // always the last child, whatever was drawn into the panel meanwhile
    if (panel.lastElementChild !== foot) panel.appendChild(foot);
    if (parts.some((x, i) => foot.childNodes[i] !== x) || foot.childNodes.length !== parts.length) foot.replaceChildren(...parts);
}

/** Closes whichever of them is open. */
function closeAll() {
    closeSideExcept('');
}

/**
 * After the chat changed, the window was resized or a page came or went: the pinned column shows the chosen part of
 * the open chat, unless it is folded away; a chat without one (a person, none) leaves it empty. A page of the frame
 * (status, notifications, missions; not a file of the tree) and the settings take the whole width, the column comes
 * back after them. Unpinned, the panel is the user's alone (it leaves by itself when the chat is left).
 */
export function syncSide() {
    if (syncing) return;
    syncing = true;
    try {
        sync();
    } finally {
        syncing = false;
    }
}

function sync() {
    if (!pinnedHere()) {
        if (wasDocked) closeAll();
        wasDocked = false;
        return;
    }
    wasDocked = true;
    covered = pageCovers();
    if (covered) { closeAll(); return; }
    const chatId = activePane()?.chatId || null;
    const views = viewsOf(chatId);
    if (!views.length) { closeAll(); return; }
    if (side.folded) return;
    // the part chosen last, else the bot's page (last in the order, but the home of the column), else what there is
    const want = views.includes(side.view) ? side.view : views.includes('info') ? 'info' : views[0];
    if (shownFor(chatId) !== want) show(want, chatId);
}

/** After the user opened, switched or closed one of the three while pinned: that is what the column keeps. */
export function noteSide() {
    if (!pinnedHere()) return;
    const chatId = activePane()?.chatId;
    if (!chatId || !viewsOf(chatId).length) return;
    const shown = shownFor(chatId);
    side.folded = !shown;
    if (shown) side.view = shown;
    save();
}

/** Pins the open panel as a column of its own; unpinning closes it (wish of the user, 2026-11-29). */
function togglePin() {
    side.pinned = !side.pinned;
    setSidePinned(side.pinned);
    const shown = shownFor(activePane()?.chatId);
    if (side.pinned) {
        side.folded = false;
        if (shown) side.view = shown;
        save();
        layoutPanes();
        return;
    }
    wasDocked = false;
    save();
    closeAll();
    layoutPanes();
}

/** The part of the column shown last, for the phone's menu button. @type {SideView | null} */
let lastShown = null;

/**
 * The menu button of a chat's head: the chat menu with the part shown last, else the bot's page; a second tap, while
 * it shows this chat's part, closes it (pinned: folds it away, as the icons it replaced did).
 */
export function openSideFor(chatId) {
    if (!chatId) return false;
    if (shownFor(chatId)) {
        closeAll();
        noteSide();
        layoutPanes();
        return true;
    }
    const views = viewsOf(chatId);
    if (!views.length) return false;
    const view = lastShown && views.includes(lastShown) ? lastShown : views.includes('info') ? 'info' : views[0];
    show(view, chatId);
    return true;
}

/** @param {HTMLElement} badge @param {number} n */
function setBadge(badge, n) {
    badge.textContent = String(n);
    badge.hidden = n === 0;
}

/**
 * What waits in the parts of the chat menu (wish of the user, 2026-12-01: a badge wherever a part has a number): the
 * bot's other chats with something unread, the open tasks and the repos with open changes.
 * @param {import('./panes.js').Pane} p @returns {{ chats: number, todos: number, changes: number }}
 */
function countsOf(p) {
    // the buttons of the head, not its pane: a chat being opened draws its head before the pane shows
    const count = (b) => (b && !b.hidden ? Number(b.querySelector('.badge:not([hidden])')?.textContent || 0) : 0);
    const b = p.chatId ? bot(p.chatId) : null;
    const chats = b ? [b.id, ...conversationsOf(b)].filter((cid) => cid !== p.chatId && isUnread(cid)).length : 0;
    return { chats, todos: count(p.el.chatTodos), changes: count(p.el.chatGit) };
}

/** The badges on the tabs of the chat menu, for the open chat. */
function renderTabBadges() {
    const p = activePane();
    const n = p ? countsOf(p) : { chats: 0, todos: 0, changes: 0 };
    for (const [view, k] of Object.entries(n)) {
        const badge = /** @type {HTMLElement | null} */ (el.sideTabs.querySelector(`[data-side="${view}"] > .badge`));
        if (badge) setBadge(badge, k);
    }
}

/**
 * The badge of the phone's menu button: the sum of the badges on the tabs of the chat menu it opens (wish of the user,
 * 2026-11-30).
 * @param {import('./panes.js').Pane} p
 */
export function renderSideButton(p) {
    const k = p.el.chatMenu;
    if (!k) return;
    // a person's chat: the button opens the person's panel
    k.hidden = !p.chatId || !viewsOf(p.chatId).length;
    k.setAttribute('aria-pressed', String(Boolean(p.chatId) && Boolean(shownFor(p.chatId))));
    const n = countsOf(p);
    setBadge(/** @type {HTMLElement} */ (k.querySelector('.badge')), n.chats + n.todos + n.changes);
    if (p === activePane() && !el.sideTabs.hidden) renderTabBadges();
}

/** The pin and the tabs on top of the panel the open chat shows; the tabs only where there is more than one to choose. */
function renderSideTabs() {
    const chatId = activePane()?.chatId || null;
    // on every screen: the phone and the tablet show the same head and tabs, only the pin needs room for a column
    const shown = chatId ? shownFor(chatId) : null;
    if (shown) lastShown = shown;
    const views = viewsOf(chatId);
    el.sideTabs.hidden = !shown;
    const tool = shown && TOOLS.includes(shown) ? shown : null;
    el.sideTools.hidden = !tool;
    if (tool && side.tool !== tool) { side.tool = tool; save(); }
    showPanelFind(shown ? PANELS[shown].node() : null, `${bot(chatId)?.id || chatId} ${shown}`);
    if (el.sideTabs.hidden) return;
    el.sideTabs.classList.toggle('single', views.length + (isGroup(chatId) ? 1 : 0) < 2);
    // one label for every panel, from the one key per part (wish of the user, 2026-11-29)
    el.sideTitle.textContent = t(`side.title.${shown}`);
    const top = PANELS[shown].node().querySelector('.panel-top');
    // below the phone's back arrow, which leads the panel's top
    const back = top?.querySelector(':scope > [data-page-back]');
    const before = back ? back.nextSibling : top?.firstChild;
    if (top && (el.sideTabs.parentElement !== top || el.sideTabs.previousSibling !== (back || null))) top.insertBefore(el.sideTabs, before ?? null);
    // the panel's tabs to its blocks right below, joined to them (block-tabs.js; Setup's by the style sheet)
    if (tool && el.sideTools.parentElement !== top) el.sideTabs.after(el.sideTools);
    for (const b of /** @type {NodeListOf<HTMLElement>} */ (el.sideTools.querySelectorAll('[data-tool]'))) {
        // a part this chat does not have (a dashboard) leaves the row
        b.hidden = !views.includes(/** @type {SideView} */ (b.dataset.tool));
        b.classList.toggle('on', b.dataset.tool === tool);
        b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    }
    const blocks = top?.querySelector(':scope > .block-tabs');
    if (blocks && el.sideTabs.nextElementSibling !== blocks) el.sideTabs.after(blocks);
    const pin = /** @type {HTMLElement} */ (el.sideTabs.querySelector('[data-side-pin]'));
    pin.hidden = !canDockInfo();
    pin.classList.toggle('on', side.pinned);
    pin.setAttribute('aria-pressed', String(side.pinned));
    const groupChat = isGroup(chatId);
    // a bot's page leads the row (wish of the user, 2026-12-14); a team chat's settings stay its last tab, before Setup
    const row = /** @type {HTMLElement} */ (el.sideTabs.querySelector('.side-tab-row'));
    const infoTab = /** @type {HTMLElement} */ (row.querySelector('[data-side=info]'));
    const infoBefore = groupChat ? row.querySelector('[data-side=setup]') : row.firstElementChild;
    if (infoTab !== infoBefore && infoTab.nextElementSibling !== infoBefore) row.insertBefore(infoTab, infoBefore);
    for (const b of /** @type {NodeListOf<HTMLElement>} */ (el.sideTabs.querySelectorAll('[data-side]'))) {
        const tools = b.dataset.side === 'tools';
        const on = tools ? Boolean(tool) : b.dataset.side === shown;
        // a team chat's settings: the last tab, opening its editor (the title no longer does, wish of the user, 2026-12-01)
        const groupSettings = groupChat && b.dataset.side === 'info';
        b.hidden = !(tools ? TOOLS.some((v) => views.includes(v)) : views.includes(/** @type {SideView} */ (b.dataset.side))) && !groupSettings;
        if (b.dataset.side === 'info') /** @type {HTMLElement} */ (b.querySelector('span')).textContent = t(groupChat ? 'side.groupInfo' : 'side.info');
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
    }
    renderTabBadges();
}

/**
 * A tab of the chat menu was tapped. From one to the next the page does not slide in again, it only changes (wish of the
 * user, 2026-12-01); the mark goes when the panel closes, taken off while shown the slide would start then.
 * @param {SideView} view @param {string} chatId
 */
function switchTo(view, chatId) {
    show(view, chatId);
    PANELS[view].node().classList.add('no-slide');
    noteSide();
}

export function setupSide() {
    // the panels with several blocks get a row of tabs to them below the chat menu's tabs (wish of the user, 2026-12-15);
    // Setup has its own (settings.js), the files, the terminal, the browser and the notes are one block each
    const text = (/** @type {Element | null} */ k) => (k?.textContent || '').trim();
    watchBlockTabs({ overlay: el.info, heads: '.info-block > h3', label: (h) => text(h.querySelector('span') || h) });
    watchBlockTabs({ overlay: el.chats, heads: '.chats-section' });
    watchBlockTabs({ overlay: el.todos, heads: '.task-block-head', label: (h) => text(h.querySelector('.task-block-name')) });
    watchBlockTabs({ overlay: el.changes, heads: '.git-repo > strong' });
    watchBlockTabs({ overlay: el.vaultSide, heads: '.vault-side-head' });
    // Only a page coming or going matters here: every other layout follows a tap that chose what the column shows
    onLayout(() => {
        if (!syncing && pinnedHere() && pageCovers() !== covered) syncSide();
        renderSideTabs();
        // the menu buttons show whether the chat menu is open for their chat
        for (const p of panes) renderSideButton(p);
    });
    el.sideTabs.addEventListener('click', (ev) => {
        const chatId = activePane()?.chatId;
        if (closest(ev, '[data-side-pin]')) { togglePin(); return; }
        const tab = /** @type {HTMLElement | null} */ (closest(ev, '[data-side]'));
        if (!tab || !chatId) return;
        if (tab.dataset.side === 'info' && isGroup(chatId)) { openGroupEditor(group(chatId)); return; }
        // the part of "Tools" shown last, or the first this chat has (the last may have been another bot's dashboard)
        const views = viewsOf(chatId);
        const tool = views.includes(side.tool) ? side.tool : TOOLS.find((v) => views.includes(v)) || side.tool;
        switchTo(tab.dataset.side === 'tools' ? tool : /** @type {SideView} */ (tab.dataset.side), chatId);
    });
    el.sideTools.addEventListener('click', (ev) => {
        const chatId = activePane()?.chatId;
        const tab = /** @type {HTMLElement | null} */ (closest(ev, '[data-tool]'));
        if (tab && chatId) switchTo(/** @type {SideView} */ (tab.dataset.tool), chatId);
    });
}
