/* OpenFolk web app: a bot's browser (wish of the user, 2026-12-05), a part of the column next to the chat after the
   terminal (side.js): a page on the phone, a panel over the chat on a tablet, a column on wide screens. The bot's
   machine runs the browser (local/src/bot-browser.ts) and sends pictures of the page (browser_view_frame); clicks,
   keys and text go back (browser_view_input), so the user signs in where the bot cannot. One view at a time: leaving
   the tab ends it on the machine, the browser and its sign-ins stay. Admins only, as the backend checks. Every picture
   is acknowledged; the machine sends the next one only then. */
import { el, node, state, toast } from './core.js';
import { t } from './i18n.js';
import { bot, responsibleMachine, send } from './e2e.js';
import { layoutPanes, panes } from './panes.js';
import { closeSideExcept, setPanelFoot } from './side.js';
import { hereMachine } from './chat.js';
import { terminalAllowed } from './terminal.js';

/**
 * @typedef {{ id: string, title: string, url: string }} BrowserTab
 * @typedef {{ botId: string, id: string, machine: string, tabs: BrowserTab[], active: string, live: boolean }} View
 */

/** @type {View | null} */
let view = null;
/** The picture fits the panel; off: the page's own size, the panel scrolls. */
let fit = true;
/** Mouse moves go out at most this often. */
const MOVE_MS = 60;
let lastMove = 0;
/** As BROWSER_TEXT_MAX in shared/protocol.ts. */
const TEXT_MAX = 4000;

/**
 * The browser of a sign-in to Claude on a machine without a desktop (welcome.js, local/src/claude-view-login.ts): no
 * bot's, the machine's own while the sign-in runs. Its botId as the backend's; the machine is kept here.
 */
export const SIGN_IN_VIEW = '@claude-sign-in';
let signInMachine = '';

/** The same people as the terminal: the backend lets admins (and 'main') only. */
export const browserAllowed = () => terminalAllowed();

/** Whether the panel shows this chat's bot. @param {string | null | undefined} chatId */
export const browserOpenFor = (chatId) => !el.browser.hidden && Boolean(chatId) && state.browserBot === bot(chatId)?.id;

export function openBrowser(chatId) {
    const b = bot(chatId);
    if (!b) return;
    closeSideExcept('browser');
    const same = state.browserBot === b.id && view;
    state.browserBot = b.id;
    el.browser.hidden = false;
    renderFoot();
    layoutPanes();
    if (!same) connect();
}

/** welcome.js: shows the sign-in to Claude running on `machine`. @param {string} machine */
export function openSignInBrowser(machine) {
    closeSideExcept('browser');
    const same = state.browserBot === SIGN_IN_VIEW && signInMachine === machine && view;
    signInMachine = machine;
    state.browserBot = SIGN_IN_VIEW;
    el.browser.hidden = false;
    renderFoot();
    layoutPanes();
    if (!same) connect();
}

/**
 * The link a bot writes when it needs the user in its browser (local/src/i18n.ts persona.browser, wish of the user,
 * 2026-12-06): `[Open the browser](#browser)`. A fragment, because the sanitizer keeps no scheme of our own; a click
 * opens the chat menu on the browser of the bot that wrote it. Marked per message here, so a group chat knows whose.
 */
const LINK = 'a[href="#browser"]';

/** chat-features.js: the bot behind each browser link of a message. @param {HTMLElement} content @param {string | null} botId */
export function browserLinks(content, botId) {
    if (!botId) return;
    for (const a of content.querySelectorAll(LINK)) /** @type {HTMLElement} */ (a).dataset.browserBot = botId;
}

/** A "browser_show" on its way: the chat it came from and the time limit. */
let showing = /** @type {{ botId: string, chatId: string, timer: ReturnType<typeof setTimeout> } | null} */ (null);
/** Starting the browser through the desktop app takes a few seconds; a backend from before "browser_show" never answers. */
const SHOW_WAIT_MS = 25_000;

/**
 * Opens a bot's browser: from a link in a message or an approval card. In the desktop app on the bot's own computer
 * as a window of its own in front (wish of the user, 2026-12-08), elsewhere in the chat menu.
 * @param {string} chatId
 */
export function showBrowserOf(chatId) {
    const b = chatId ? bot(chatId) : null;
    if (!b) return;
    if (!browserAllowed()) {
        toast(t('browser.adminOnly'));
        return;
    }
    const machine = responsibleMachine(b);
    if (machine && machine === hereMachine()) {
        if (showing) clearTimeout(showing.timer);
        showing = { botId: b.id, chatId, timer: setTimeout(() => { showing = null; openBrowser(chatId); }, SHOW_WAIT_MS) };
        toast(t('browser.connecting', { name: b.name }));
        send({ type: 'browser_show', botId: b.id }, machine);
        return;
    }
    openBrowser(chatId);
}

/** The answer to "browser_show": in front as a window, or the view when it cannot be one. @param {{ botId: string, window: boolean }} f */
export function browserShown(f) {
    if (showing?.botId !== f.botId) return;
    clearTimeout(showing.timer);
    const { chatId } = showing;
    showing = null;
    if (f.window) toast(t('browser.window', { name: bot(chatId)?.name || '' }));
    else openBrowser(chatId);
}

/** "browser_show" refused. @param {string} message */
export function browserShowFailed(message) {
    if (!showing) return;
    clearTimeout(showing.timer);
    showing = null;
    toast(message);
}

/** Closes the panel (closeDialog(el.browser) lands here) and ends the view on the machine; the browser goes on. */
export function closeBrowser() {
    disconnect();
    el.browser.hidden = true;
    state.browserBot = null;
    layoutPanes();
}

/**
 * A line in place of the picture; empty shows the picture.
 * @param {string} text @param {{ again?: boolean, over?: boolean }} [o] again: offer "Connect again"; over: the picture stays
 */
function note(text, o = {}) {
    el.browserNote.textContent = text;
    el.browserNote.hidden = !text;
    el.browserNote.classList.toggle('over', Boolean(o.over));
    el.browserReconnect.hidden = !o.again;
    el.browserPic.hidden = Boolean(text) && !o.over;
}

function connect() {
    const signIn = state.browserBot === SIGN_IN_VIEW;
    const found = signIn ? null : bot(state.browserBot);
    const b = signIn ? { id: SIGN_IN_VIEW, name: 'Claude' } : found;
    if (!b) return;
    disconnect();
    const machine = signIn ? signInMachine : found ? responsibleMachine(found) : null;
    el.browserTabs.hidden = true;
    el.browserUrl.value = '';
    el.browserPic.removeAttribute('src');
    if (!machine) {
        note(t('bot.sleepsNoMachine', { name: b.name }) + '.', { again: true });
        return;
    }
    const box = el.browserStage.getBoundingClientRect();
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    view = { botId: b.id, id, machine, tabs: [], active: '', live: false };
    shownSeq = 0;
    note(t('browser.connecting', { name: b.name }));
    send({ type: 'browser_view_open', botId: b.id, id, width: Math.max(200, Math.min(4000, Math.round(box.width))), height: Math.max(200, Math.min(4000, Math.round(box.height))) }, machine);
    // a backend from before this view never answers
    setTimeout(() => {
        if (view?.id === id && !view.live) {
            view = null;
            note(t('browser.noAnswer'), { again: true });
        }
    }, 20_000);
}

function disconnect() {
    if (!view) return;
    send({ type: 'browser_view_close', botId: view.botId, id: view.id }, view.machine);
    view = null;
}

/** @param {object} input */
function input(input) {
    if (view?.live) send({ type: 'browser_view_input', botId: view.botId, id: view.id, input }, view.machine);
}

function renderFoot() {
    /** @type {HTMLElement} */ (el.browserFit.querySelector('span')).textContent = t(fit ? 'browser.original' : 'browser.fit');
    el.browserStage.classList.toggle('fit', fit);
    setPanelFoot(el.browser, [el.browserFit, el.browserDisconnect]);
}

function renderTabs() {
    const v = view;
    if (!v) return;
    el.browserTabs.hidden = v.tabs.length < 2;
    el.browserTabs.replaceChildren(...v.tabs.map((tab) => {
        const chip = node('button', 'browser-tab' + (tab.id === v.active ? ' active' : ''), tab.title || tab.url || t('browser.emptyTab'));
        chip.type = 'button';
        chip.title = tab.url;
        chip.addEventListener('click', () => input({ kind: 'tab', tabId: tab.id }));
        return chip;
    }));
    const shown = v.tabs.find((x) => x.id === v.active);
    if (shown && document.activeElement !== el.browserUrl) el.browserUrl.value = shown.url === 'about:blank' ? '' : shown.url;
}

/** connection.js: the tabs and which one shows. */
export function browserState(f) {
    if (!view || f.id !== view.id) return;
    view.tabs = f.tabs;
    view.active = f.active;
    // the button "Website" only where the machine found one for the folder
    el.browserHome.hidden = !f.home;
    el.browserHome.title = f.home ? t('browser.homeTitle', { url: f.home }) : '';
    if (!view.live) {
        view.live = true;
        if (f.shared || view.botId === SIGN_IN_VIEW) note('');
        else {
            // only a hint: it fades and leaves the picture
            const id = view.id;
            note(t('browser.notShared'), { over: true });
            setTimeout(() => { if (view?.id === id && el.browserNote.classList.contains('over')) note(''); }, 6000);
        }
    }
    renderTabs();
    // a white page with nothing to show: say why and where to set it, over the picture
    const shown = f.tabs.find((x) => x.id === f.active);
    const blank = !shown || !shown.url || shown.url === 'about:blank' || /^(chrome|edge):\/\/new/.test(shown.url);
    if (blank && !f.home && f.shared) note(t('browser.noWebsite'), { over: true });
    else if (el.browserNote.textContent === t('browser.noWebsite')) note('');
}

/** connection.js: a picture of the page. */
export function browserFrame(f) {
    if (!view || f.id !== view.id) return;
    const { botId, id, machine } = view;
    const src = 'data:image/jpeg;base64,' + f.data;
    // Decoded off screen first, then swapped in: a new src on the visible picture shows nothing for a moment in
    // WebKit (the phone apps), which flickers on every frame. An older frame decoded late is not shown over a newer one.
    const next = new Image();
    next.src = src;
    next.decode().catch(() => undefined).finally(() => {
        if (view?.id !== id) return;
        if (f.seq > shownSeq) {
            shownSeq = f.seq;
            el.browserPic.src = src;
            if (el.browserPic.hidden && !el.browserNote.textContent) el.browserPic.hidden = false;
        }
        // drawn, the next may come
        send({ type: 'browser_view_ack', botId, id, seq: f.seq }, machine);
    });
}

/** The newest frame on the picture; a new view starts again at 0. */
let shownSeq = 0;

/** connection.js: the machine ended the view. */
export function browserClosed(f) {
    if (!view || f.id !== view.id) return;
    const signIn = view.botId === SIGN_IN_VIEW;
    view = null;
    // the sign-in's browser ends with the sign-in: nothing to connect to again
    if (signIn && f.reason === 'browser') note(t('browser.signInEnded'));
    else note(t(f.reason === 'idle' ? 'browser.paused' : f.reason === 'browser' ? 'browser.ended' : 'browser.disconnected'), { again: true });
}

/** connection.js: the machine refused the view (not an admin, no browser, switched off). */
export function browserError(message) {
    if (!view || view.live) return;
    view = null;
    note(message, { again: true });
}

/** Where on the picture, as shares of its size. @param {{ clientX: number, clientY: number }} ev */
function at(ev) {
    const r = el.browserPic.getBoundingClientRect();
    const clamp = (v) => Math.max(0, Math.min(1, v));
    return { x: clamp((ev.clientX - r.left) / (r.width || 1)), y: clamp((ev.clientY - r.top) / (r.height || 1)) };
}

/** @param {KeyboardEvent} ev */
const modifiers = (ev) => (ev.altKey ? 1 : 0) | (ev.ctrlKey ? 2 : 0) | (ev.metaKey ? 4 : 0) | (ev.shiftKey ? 8 : 0);
const BUTTONS = ['left', 'middle', 'right'];

/** Text of the field first, then the key. @param {string} name */
function typeAndPress(name) {
    const text = el.browserText.value;
    el.browserText.value = '';
    if (text) input({ kind: 'text', text: text.slice(0, TEXT_MAX) });
    input({ kind: 'key', action: 'down', key: name, code: name });
    input({ kind: 'key', action: 'up', key: name, code: name });
}

export function setupBrowser() {
    // before the link opens a new tab (the sanitizer gives every link target=_blank): also while an answer streams in,
    // where it is not marked yet and the chat's own bot is meant
    document.addEventListener('click', (ev) => {
        const a = ev.target instanceof Element ? /** @type {HTMLElement | null} */ (ev.target.closest(LINK)) : null;
        if (!a) return;
        ev.preventDefault();
        ev.stopPropagation();
        const p = panes.find((x) => x.el.messages.contains(a));
        showBrowserOf(a.dataset.browserBot || (p?.chatId && bot(p.chatId) ? p.chatId : ''));
    }, true);
    const pic = el.browserPic;
    pic.tabIndex = 0;
    /** @type {{ x: number, y: number, moved: boolean } | null} a finger on the picture */
    let touch = null;
    pic.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        pic.focus({ preventScroll: true });
        if (ev.pointerType === 'touch') {
            touch = { x: ev.clientX, y: ev.clientY, moved: false };
            return;
        }
        pic.setPointerCapture(ev.pointerId);
        input({ kind: 'mouse', action: 'down', ...at(ev), button: BUTTONS[ev.button] || 'left' });
    });
    pic.addEventListener('pointermove', (ev) => {
        if (ev.pointerType === 'touch') {
            // a moving finger scrolls the page; at the original size the panel scrolls itself (touch-action, chat.css)
            if (!touch || !fit) return;
            const dx = touch.x - ev.clientX;
            const dy = touch.y - ev.clientY;
            if (!touch.moved && Math.abs(dx) + Math.abs(dy) < 8) return;
            touch = { x: ev.clientX, y: ev.clientY, moved: true };
            // the picture is smaller than the page: a finger's way counts for more there
            const r = pic.getBoundingClientRect();
            const scale = (pic.naturalWidth || r.width) / (r.width || 1);
            input({ kind: 'wheel', ...at(ev), dx: Math.round(dx * scale), dy: Math.round(dy * scale) });
            return;
        }
        if (Date.now() - lastMove < MOVE_MS) return;
        lastMove = Date.now();
        input({ kind: 'mouse', action: 'move', ...at(ev) });
    });
    pic.addEventListener('pointerup', (ev) => {
        if (ev.pointerType === 'touch') {
            if (touch && !touch.moved) {
                input({ kind: 'mouse', action: 'down', ...at(ev) });
                input({ kind: 'mouse', action: 'up', ...at(ev) });
            }
            touch = null;
            return;
        }
        input({ kind: 'mouse', action: 'up', ...at(ev), button: BUTTONS[ev.button] || 'left' });
    });
    pic.addEventListener('pointercancel', () => { touch = null; });
    pic.addEventListener('contextmenu', (ev) => ev.preventDefault());
    pic.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        input({ kind: 'wheel', ...at(ev), dx: Math.round(ev.deltaX), dy: Math.round(ev.deltaY) });
    }, { passive: false });

    // with a keyboard: keys go to the page while the picture has the focus
    for (const action of ['down', 'up']) {
        pic.addEventListener('key' + action, (/** @type {KeyboardEvent} */ ev) => {
            // the app's own Escape (closes the panel on a phone) and lone modifiers stay the app's
            if (ev.key === 'Escape' || ev.isComposing || ['Control', 'Shift', 'Alt', 'Meta'].includes(ev.key)) return;
            // paste goes as text below
            if (action === 'down' && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'v') return;
            ev.preventDefault();
            ev.stopPropagation();
            input({ kind: 'key', action, key: ev.key.slice(0, 32), code: ev.code.slice(0, 32), modifiers: modifiers(ev) });
        });
    }
    pic.addEventListener('paste', (ev) => {
        const text = ev.clipboardData?.getData('text') || '';
        ev.preventDefault();
        if (text) input({ kind: 'text', text: text.slice(0, TEXT_MAX) });
    });

    el.browserType.addEventListener('submit', (ev) => {
        ev.preventDefault();
        typeAndPress('Enter');
    });
    for (const b of el.browserType.querySelectorAll('[data-key]')) {
        b.addEventListener('click', () => {
            typeAndPress(/** @type {HTMLElement} */ (b).dataset.key || '');
            el.browserText.focus({ preventScroll: true });
        });
    }
    el.browserBar.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const url = el.browserUrl.value.trim();
        if (url) input({ kind: 'goto', url: url.slice(0, 2000) });
        el.browserUrl.blur();
    });
    el.browserBack.addEventListener('click', () => input({ kind: 'nav', action: 'back' }));
    el.browserForward.addEventListener('click', () => input({ kind: 'nav', action: 'forward' }));
    el.browserReload.addEventListener('click', () => input({ kind: 'nav', action: 'reload' }));
    el.browserHome.addEventListener('click', () => input({ kind: 'nav', action: 'home' }));
    el.browserReconnect.addEventListener('click', () => connect());
    el.browserFit.addEventListener('click', () => {
        fit = !fit;
        renderFoot();
    });
    el.browserDisconnect.addEventListener('click', () => {
        disconnect();
        note(t('browser.disconnected'), { again: true });
    });
    // a page in the background (phone locked, another app) needs no pictures
    document.addEventListener('visibilitychange', () => {
        if (el.browser.hidden || !document.hidden || !view) return;
        disconnect();
        note(t('browser.paused'), { again: true });
    });
}
