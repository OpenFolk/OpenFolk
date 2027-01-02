/* OpenFolk web app: the chat pane. The open chat lives in a pane cloned from #pane-template, one on every screen (the
   chats side by side of wide screens went on 2026-11-29, wish of the user: the column next to the chat, side.js, took
   their room). Since 2026-12-10 a tab's menu splits like VS Code: a second pane with a tab row of its own right next to
   the first, at most two, only where both have room (canSplit); a narrower window shows the active one only. A pane holds the UI state of its chat (follow, queue, uploads, reply, search, mention); frames find it
   by chat id.
   Imports only i18n.js and core.js, so every module may use it; the event wiring is delegated in start.js because
   panes appear after it ran. */
import { applyI18n } from './i18n.js';
import { $, PANES_KEY, el, storage } from './core.js';

/**
 * @typedef {object} PaneElements
 * @property {HTMLElement} chatAvatar
 * @property {HTMLButtonElement} chatTitle
 * @property {HTMLElement} chatName
 * @property {HTMLElement} chatSub
 * @property {HTMLButtonElement} btnStopTasks
 * @property {HTMLElement} convTabs
 * @property {HTMLButtonElement} chatSettings
 * @property {HTMLButtonElement} chatFind
 * @property {HTMLButtonElement} splitClose
 * @property {HTMLElement} splitEmpty
 * @property {HTMLButtonElement} splitEmptyClose
 * @property {HTMLButtonElement} chatRead
 * @property {HTMLButtonElement} chatMarks
 * @property {HTMLButtonElement} chatMenu
 * @property {HTMLButtonElement} chatFiles
 * @property {HTMLButtonElement} chatTodos
 * @property {HTMLButtonElement} chatModel
 * @property {HTMLButtonElement} contextRing
 * @property {HTMLButtonElement} chatMachine
 * @property {HTMLButtonElement} chatGit
 * @property {HTMLButtonElement} chatExplain
 * @property {HTMLElement} headerMenu
 * @property {HTMLButtonElement} btnBack
 * @property {HTMLButtonElement} chatPrev
 * @property {HTMLButtonElement} chatNext
 * @property {HTMLElement} backCount
 * @property {HTMLButtonElement} btnClose
 * @property {HTMLElement} chatSearch
 * @property {HTMLInputElement} csText
 * @property {HTMLElement} csCount
 * @property {HTMLButtonElement} csOlder
 * @property {HTMLButtonElement} csNewer
 * @property {HTMLButtonElement} csClose
 * @property {HTMLElement} pinnedBar
 * @property {HTMLElement} todoBar
 * @property {HTMLButtonElement} fxText
 * @property {HTMLButtonElement} fxUnpin
 * @property {HTMLElement} loadingBar
 * @property {HTMLElement} messages
 * @property {HTMLButtonElement} toBottom
 * @property {HTMLElement} jumpMarks
 * @property {HTMLElement} jumpPreview
 * @property {HTMLElement} working
 * @property {HTMLElement} workingStar
 * @property {HTMLElement} workingText
 * @property {HTMLButtonElement} btnStop
 * @property {HTMLElement} sleep
 * @property {HTMLElement} sleepText
 * @property {HTMLButtonElement} sleepWake
 * @property {HTMLElement} hereHint
 * @property {HTMLElement} hereText
 * @property {HTMLButtonElement} hereMove
 * @property {HTMLButtonElement} hereOff
 * @property {HTMLElement} mention
 * @property {HTMLElement} jobs
 * @property {HTMLElement} queue
 * @property {HTMLButtonElement} queueHead
 * @property {HTMLElement} queueList
 * @property {HTMLElement} members
 * @property {HTMLElement} attachments
 * @property {HTMLElement} replyBar
 * @property {HTMLElement} pauseHint
 * @property {HTMLElement} contactRequest
 * @property {HTMLElement} rbWho
 * @property {HTMLElement} rbText
 * @property {HTMLButtonElement} rbCancel
 * @property {HTMLFormElement} composer
 * @property {HTMLButtonElement} btnAttach
 * @property {HTMLInputElement} fileInput
 * @property {HTMLTextAreaElement} text
 * @property {HTMLButtonElement} btnSend
 * @property {HTMLButtonElement} btnMic
 * @property {HTMLButtonElement} btnTalk
 * @property {HTMLButtonElement} btnMictest
 * @property {HTMLButtonElement} btnLater
 * @property {HTMLButtonElement} btnSuggest
 * @property {HTMLElement} kept
 * @property {HTMLElement} recording
 * @property {HTMLButtonElement} recDiscard
 * @property {HTMLElement} recDot
 * @property {HTMLElement} recTime
 * @property {HTMLElement} recLevel
 * @property {HTMLButtonElement} recPause
 * @property {HTMLButtonElement} recSend
 * @property {HTMLButtonElement} recDone
 * @property {HTMLButtonElement} recAutoread
 */

/**
 * @typedef {object} Pane
 * @property {HTMLElement} root
 * @property {PaneElements} el
 * @property {string | null} chatId
 * @property {string | null} [emptyOf] the bot of an empty split side waiting for one of its tabs (chat.js openEmptySide)
 * @property {boolean} [talkOffered]  a long press on the microphone showed the voice conversation and the microphone test (touch screens)
 * @property {boolean} [later]       the next message goes after the running job, not into it
 * @property {boolean} follow          follows new content until the user scrolls up
 * @property {boolean} queueOpen
 * @property {boolean} jobsOpen        the bar of jobs given to other bots is unfolded
 * @property {any} queueSettle
 * @property {any[]} uploads           { name, type, size, data, thumb }
 * @property {any} replyTo             quote for the next message
 * @property {string | null} dictating id of the dictation whose text is awaited from the machine
 * @property {{ start: number, end: number, value: string } | null} caret  where the text field's cursor was when it lost the focus
 * @property {string | null} jumpTo    message to jump to once the history is there
 * @property {any} globalSearch        { word, target } from the search across all chats
 * @property {{ id: string | null, snapshot: string }} rendered
 * @property {number} fxIndex          pinned message shown in the bar
 * @property {{ hits: any[], index: number, timer: any }} cs
 * @property {{ start: number, hits: any[], active: number, kind: 'bot' | 'command' }} mention
 * @property {any} loadingTimer
 * @property {() => void} dispose
 */

/** Below this the phone layout: the list or a chat. */
export const NARROW_PX = 760;
/** The chat next to the docked column keeps at least this much. */
const MIN_CHAT_DOCKED_PX = 560;
/** The least width of each of two chats side by side (a split). */
const MIN_SPLIT_PX = 420;
/** At most this many chats side by side. */
export const MAX_PANES = 2;
export const SIDEBAR_PX = 360;
export const SIDEBAR_MIN_PX = 260;
export const SIDEBAR_MAX_PX = 640;
export const INFO_PX = 400;
/** The same panel unpinned, over the chat. */
export const PANEL_PX = 440;
const SIDE_MIN_PX = 300;
const SIDE_MAX_PX = 900;
/** The docked column's width: 400 px, or what the user dragged it to (desktop apps). */
let sidePx = INFO_PX;
let sidebarPx = SIDEBAR_PX;
/** Ctrl+B on a wide screen: the chats take the sidebar's room until it comes back. */
let sidebarHidden = false;
/** Width the sidebar takes from the panes. */
const sidebarSpace = () => (sidebarHidden && window.innerWidth > NARROW_PX ? 0 : sidebarPx);

/** Hides or shows the sidebar on a wide screen (a phone shows the list or a chat anyway); false where it does nothing. */
export function toggleSidebar() {
    if (window.innerWidth <= NARROW_PX) return false;
    sidebarHidden = !sidebarHidden;
    el.app.classList.toggle('sidebar-hidden', sidebarHidden);
    return true;
}

/** Sets the sidebar's width (the desktop apps let the user drag it) and returns the width it got. */
export function setSidebarWidth(px) {
    sidebarPx = Math.round(Math.min(SIDEBAR_MAX_PX, Math.max(SIDEBAR_MIN_PX, px)));
    el.app.style.setProperty('--sidebar-width', sidebarPx + 'px');
    return sidebarPx;
}

/** Data type of a chat dragged from the list onto a section of it. */
export const CHAT_DRAG = 'application/x-openfolk-chat';

/** @type {Pane[]} */
export const panes = [];
let active = null;

const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

/**
 * Marks what has been laid out once as `settled`: out of view the browser then skips it (chat.css content-visibility),
 * otherwise every key and every chunk of an answer costs a pass over the whole chat. Only once its size is known, so
 * nothing moves and the way to the end or to a message stays exact; after a change of the width it is measured anew.
 * A message waits for its pictures too: one that loads in a message just skipped kept the width 0 in Chromium.
 * @param {HTMLElement} messages @returns {() => void} stops it
 */
function settle(messages) {
    let width = 0;
    /** @param {Element} n a picture to come: without an address yet (media.js loadWhenVisible) or loading */
    const waits = (n) => [...n.querySelectorAll('img')].some((i) => !i.getAttribute('src') || !i.complete);
    const again = (/** @type {Element} */ n) => { n.classList.remove('settled'); sizes.unobserve(n); sizes.observe(n); };
    const sizes = new ResizeObserver((list) => {
        const done = list.filter((e) => e.target !== messages && e.contentRect.height > 0 && !waits(e.target)).map((e) => e.target);
        for (const n of done) sizes.unobserve(n);
        // the browser notes the size at the end of this frame
        if (done.length) requestAnimationFrame(() => { for (const n of done) if (waits(n)) sizes.observe(n); else n.classList.add('settled'); });
        const own = list.find((e) => e.target === messages)?.contentRect.width;
        if (!own || own === width) return;
        if (width) for (const n of messages.children) again(n);
        width = own;
    });
    sizes.observe(messages);
    const added = new MutationObserver((records) => {
        for (const r of records) {
            for (const n of r.addedNodes) if (n instanceof Element) sizes.observe(n);
            for (const n of r.removedNodes) if (n instanceof Element && !n.isConnected) sizes.unobserve(n);
        }
    });
    added.observe(messages, { childList: true });
    /** A picture is there, or will not come: its message is measured with it. @param {Event} e */
    const loaded = (e) => {
        let n = /** @type {Element | null} */ (e.target);
        while (n && n.parentElement !== messages) n = n.parentElement;
        if (n && e.target instanceof HTMLImageElement) again(n);
    };
    for (const event of ['load', 'error']) messages.addEventListener(event, loaded, true);
    return () => {
        sizes.disconnect();
        added.disconnect();
        for (const event of ['load', 'error']) messages.removeEventListener(event, loaded, true);
    };
}

/** @returns {Pane} */
export function createPane() {
    const template = /** @type {HTMLTemplateElement} */ ($('pane-template'));
    const root = /** @type {HTMLElement} */ (template.content.firstElementChild.cloneNode(true));
    const els = /** @type {PaneElements} */ ({});
    for (const n of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-el]'))) els[camel(n.dataset.el)] = n;
    applyI18n(root);
    /** @type {Pane} */
    const p = {
        root, el: els, chatId: null, follow: true, queueOpen: false, jobsOpen: false, queueSettle: null, uploads: [], replyTo: null, dictating: null, caret: null,
        jumpTo: null, globalSearch: null, rendered: { id: null, snapshot: '' }, fxIndex: 0,
        cs: { hits: [], index: 0, timer: null }, mention: { start: -1, hits: [], active: 0, kind: 'bot' }, loadingTimer: null,
        dispose: () => undefined,
    };
    // Every change in the history (text chunks, tool rows, cards), every resize (phone keyboard) and every image
    // that gets taller after inserting keeps a following pane at the bottom
    const m = els.messages;
    const stick = () => { if (p.follow) m.scrollTop = m.scrollHeight; };
    const mutations = new MutationObserver(stick);
    mutations.observe(m, { childList: true, subtree: true, characterData: true });
    const resize = new ResizeObserver(stick);
    resize.observe(m);
    m.addEventListener('load', stick, true);
    const unsettle = settle(m);
    p.dispose = () => { mutations.disconnect(); resize.disconnect(); unsettle(); };
    // the settings stay the first column (placeSettings)
    el.panes.appendChild(root);
    panes.push(p);
    if (!active) active = p;
    return p;
}

export function activePane() {
    return active;
}

/** @param {Pane} p */
export function setActivePane(p) {
    if (!p || p === active) return;
    active = p;
}

/** The pane showing this chat, or null. */
export function paneFor(chatId) {
    return (chatId && panes.find((p) => p.chatId === chatId)) || null;
}

/** The pane an event or element belongs to, or null. */
export function paneOf(target) {
    const t = target instanceof Event ? target.target : target;
    const root = t instanceof Element ? t.closest('.pane') : null;
    return (root && panes.find((p) => p.root === root)) || null;
}

/** Room for two chats side by side next to the sidebar (and the docked column, when one is open). */
export const canSplit = () => window.innerWidth > NARROW_PX && window.innerWidth >= sidebarSpace() + 2 * MIN_SPLIT_PX + (sideDocked() ? Math.min(sidePx, INFO_PX) : 0);
/** One of the panels docks as a column next to the chats right now. */
const sideDocked = () => [infoDocked, filesDocked, changesDocked, terminalDocked, browserDocked, dashboardDocked, knowledgeDocked, vaultDocked, chatsDocked, explainDocked, personDocked, todosDocked, setupDocked].some((f) => f());

/** Takes a pane away (closing a split); the other one becomes the active one. @param {Pane} p */
export function removePane(p) {
    if (panes.length < 2) return;
    p.dispose();
    p.root.remove();
    panes.splice(panes.indexOf(p), 1);
    if (active === p) active = panes[0];
}

/** The bot's page, its folder tree and its points dock as a column of their own when the chat still has room next to it. */
export const canDockInfo = () => window.innerWidth >= sidebarSpace() + MIN_CHAT_DOCKED_PX + Math.min(sidePx, INFO_PX);

/** Sets the docked column's width (the desktop apps let the user drag its left edge) and returns the width it got. */
export function setSideWidth(px, dragged = false) {
    // dragging, the chat keeps its least room next to it; a stored width is taken as it is (the window may still grow)
    const most = dragged ? Math.max(SIDE_MIN_PX, Math.min(SIDE_MAX_PX, window.innerWidth - sidebarSpace() - MIN_CHAT_DOCKED_PX)) : SIDE_MAX_PX;
    sidePx = Math.round(Math.min(most, Math.max(SIDE_MIN_PX, px)));
    el.app.style.setProperty('--side-width', sidePx + 'px');
    return sidePx;
}

/** Sets the width of the unpinned panel over the chat and returns the width it got; the style sheet keeps it inside the window. */
export function setPanelWidth(px, dragged = false) {
    const most = dragged ? Math.max(SIDE_MIN_PX, window.innerWidth - 80) : Infinity;
    const width = Math.round(Math.min(most, Math.max(SIDE_MIN_PX, px)));
    el.app.style.setProperty('--panel-width', width + 'px');
    return width;
}

/** Pinned by the user (side.js): only then the three dock; unpinned they are a panel over the chat. */
let sidePinned = false;
/** @param {boolean} on */
export function setSidePinned(on) {
    sidePinned = on;
}

function infoDocked() {
    return !el.info.hidden && sidePinned && canDockInfo();
}

/** The folder tree docks like the bot's page; files.js never opens both. */
function filesDocked() {
    return !el.files.hidden && sidePinned && canDockInfo();
}

/** The points "for you to do" dock the same way; todos.js keeps them from being open with the other two. */
function changesDocked() {
    return !el.changes.hidden && sidePinned && canDockInfo();
}

/** A bot's terminal (terminal.js) docks the same way. */
function terminalDocked() {
    return !el.terminal.hidden && sidePinned && canDockInfo();
}

/** A bot's browser (browser-view.js) docks the same way. */
function browserDocked() {
    return !el.browser.hidden && sidePinned && canDockInfo();
}

/** A bot's dashboard (dashboard.js) docks the same way. */
function dashboardDocked() {
    return !el.dashboard.hidden && sidePinned && canDockInfo();
}

/** A bot's knowledge (knowledge.js) docks the same way. */
function knowledgeDocked() {
    return !el.knowledge.hidden && sidePinned && canDockInfo();
}

/** The vault of a bot's folder (vault.js) docks the same way. */
function vaultDocked() {
    return !el.vaultSide.hidden && sidePinned && canDockInfo();
}

/** A bot's chats (chats.js) dock the same way. */
function chatsDocked() {
    return !el.chats.hidden && sidePinned && canDockInfo();
}

/** The notes of the explain mode (explain.js) dock the same way. */
function explainDocked() {
    return !el.explain.hidden && sidePinned && canDockInfo();
}

/** The person of a person chat (person-side.js) docks the same way. */
function personDocked() {
    return !el.personSide.hidden && sidePinned && canDockInfo();
}

/** Setup opened from the chat menu (settings.js openSettingsInSide) docks the same way. */
function setupDocked() {
    return !el.settings.hidden && el.settings.classList.contains('in-side') && sidePinned && canDockInfo();
}

function todosDocked() {
    return !el.todos.hidden && sidePinned && canDockInfo();
}

/**
 * On wide screens the settings are the first pane and the chats give way to them (parked, back when the settings
 * close); what opens from them (settings dialog) lies over them. On a phone a page over everything.
 */
function placeSettings() {
    // a panel of the chat menu (settings.js openSettingsInSide) stands where its other panels do
    if (el.settings.classList.contains('in-side')) {
        if (el.settings.parentElement !== el.app) el.app.appendChild(el.settings);
        // the handle of its left edge lies on it, as on the other panels
        if (el.settings.nextElementSibling !== el.sideResize) el.settings.after(el.sideResize);
        if (el.app.lastElementChild !== el.tabBar) el.app.appendChild(el.tabBar);
        return;
    }
    const wide = window.innerWidth > NARROW_PX;
    if (wide && el.panes.firstElementChild !== el.settings) el.panes.prepend(el.settings);
    if (!wide && el.settings.parentElement !== el.app) el.app.appendChild(el.settings);
    // Same z-index as the settings page on a phone: later in the DOM, the tabs stay on top of it
    if (el.app.lastElementChild !== el.tabBar) el.app.appendChild(el.tabBar);
}

/**
 * The tab of what the screen shows. The page of one bot's repos (`page` "bot") belongs to the status, but on a phone it
 * is a page under a chat with its own way back, without the tabs.
 */
function renderTabs() {
    const page = el.gitPage.hidden ? '' : el.gitPage.dataset.page || 'machines';
    // a file of a bot's folder (files.js) belongs to its chat, like the bot's repos: a page without the tabs
    // Mission Control opens from the settings (2026-12-06), a file belongs to its chat
    const ownPage = !el.settings.hidden && !el.settings.classList.contains('in-side');
    const tab = ownPage || page === 'missions' ? 'settings' : page === 'market' || page === 'routines' ? 'team' : page === 'bot' ? 'machines' : page === 'file' ? 'bots' : page || 'bots';
    for (const b of el.tabBar.querySelectorAll('.tab')) {
        const on = /** @type {HTMLElement} */ (b).dataset.tab === tab;
        b.classList.toggle('on', on);
        if (on) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
    }
    // a tab's own page keeps the tab bar below it: the status, the missions, the settings, the notifications
    el.app.classList.toggle('tab-page', ownPage || (page !== '' && page !== 'bot' && page !== 'file'));
}

/** Whether the settings take the room of a pane. */
const settingsInPanes = () => !el.settings.hidden && el.settings.parentElement === el.panes;

export function closeSettings() {
    el.settings.hidden = true;
    layoutPanes();
}

/** The pane on screen, if it shows a chat and no page or the settings cover it. */
export function visiblePanes() {
    if (!el.gitPage.hidden || settingsInPanes()) return [];
    // a split on a window that got too narrow: the active chat only, the other comes back with the room
    if (panes.length > 1 && !canSplit()) {
        const one = active?.chatId ? active : panes.find((p) => p.chatId);
        return one ? [one] : [];
    }
    // an empty side of a split shows too, it waits for a tab
    return panes.filter((p) => p.chatId || (p.emptyOf && panes.length > 1));
}

/** Chats the user sees right now; they count as read. */
export function visibleChats() {
    return visiblePanes().map((p) => p.chatId).filter(Boolean);
}

/** Called after every layout (side.js: the tabs of the docked column). */
let laidOut = () => {};
/** @param {() => void} f */
export function onLayout(f) {
    laidOut = f;
}

/**
 * Shows the pane or hides it behind a page and sets the layout classes: `multi` lifts the width cap of the browser
 * layout for the settings next to a chat, `info-docked` gives the info panel its own column.
 */
export function layoutPanes() {
    placeSettings();
    const settings = settingsInPanes();
    const shown = visiblePanes();
    for (const p of panes) {
        p.root.hidden = !shown.includes(p);
        p.root.classList.toggle('empty-side', !p.chatId && Boolean(p.emptyOf));
        // the x that closes the split, in the head of each pane while two stand side by side
        p.el.splitClose.hidden = shown.length < 2;
    }
    el.chatEmpty.hidden = !el.gitPage.hidden || !!panes[0].chatId || settings;
    // both are columns of equal width: left in place, the empty panes would push the hint out of the middle
    el.panes.hidden = !el.gitPage.hidden || !el.chatEmpty.hidden;
    el.app.classList.toggle('chat-open', !el.gitPage.hidden || !!(active && active.chatId));
    el.app.classList.toggle('multi', shown.length + (settings ? 1 : 0) > 1);
    el.app.classList.toggle('side-docked', sideDocked());
    el.app.classList.toggle('info-docked', infoDocked());
    el.app.classList.toggle('files-docked', filesDocked());
    el.app.classList.toggle('todos-docked', todosDocked());
    el.app.classList.toggle('changes-docked', changesDocked());
    el.app.classList.toggle('terminal-docked', terminalDocked());
    el.app.classList.toggle('browser-docked', browserDocked());
    el.app.classList.toggle('dashboard-docked', dashboardDocked());
    el.app.classList.toggle('vault-docked', vaultDocked());
    el.app.classList.toggle('knowledge-docked', knowledgeDocked());
    el.app.classList.toggle('explain-docked', explainDocked());
    el.app.classList.toggle('person-docked', personDocked());
    el.app.classList.toggle('chats-docked', chatsDocked());
    el.app.classList.toggle('setup-docked', setupDocked());
    renderTabs();
    laidOut();
}

/** Remembers the open chat on this device (restored after a reload where the column docks, as on a computer). */
export function savePanes() {
    if (!canDockInfo()) return;
    storage.set(PANES_KEY, JSON.stringify(panes.map((p) => p.chatId)));
}

/** The chats remembered by savePanes in their order (a split keeps both). @returns {string[]} */
export function rememberedChats() {
    try {
        const list = JSON.parse(storage.get(PANES_KEY) || '[]');
        return Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x) : [];
    } catch {
        return [];
    }
}

/** The chat remembered by savePanes, or ''; the list of several panes before 2026-11-29 gives its first. */
export function rememberedChat() {
    try {
        const list = JSON.parse(storage.get(PANES_KEY) || '[]');
        return (Array.isArray(list) && list.find((x) => typeof x === 'string')) || '';
    } catch {
        return '';
    }
}

