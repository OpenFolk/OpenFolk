/* OpenFolk web app: a bot's browser (wish of the user, 2026-12-05), a part of the column next to the chat after the
   terminal (side.js): a page on the phone, a panel over the chat on a tablet, a column on wide screens. The bot's
   machine runs the browser (local/src/bot-browser.ts) and sends pictures of the page (browser_view_frame); clicks,
   keys and text go back (browser_view_input), so the user signs in where the bot cannot. One view at a time: leaving
   the tab ends it on the machine, the browser and its sign-ins stay. Admins only, as the backend checks. Every picture
   is acknowledged; the machine sends the next one only then. */
import { el, node, state, toast } from './core.js';
import { t } from './i18n.js';
import { bot, isGroup, responsibleMachine, send, botAt, chatAt, botPlace, machineOfChat } from './e2e.js';
import { sendTracked } from './outbox.js';
import { layoutPanes, panes } from './panes.js';
import { closeSideExcept, setPanelFoot } from './side.js';
import { hereMachine } from './chat.js';
import { terminalAllowed } from './terminal.js';
import { entriesFor, loginText } from './extension.js';

/**
 * @typedef {{ id: string, title: string, url: string }} BrowserTab
 * @typedef {{ botId: string, id: string, machine: string, tabs: BrowserTab[], active: string, live: boolean, ws: WebSocket | null, tab: string }} View
 *   ws: the connection it was opened over, the machine ends it with that one; tab: the tab to show again after a pause
 */

/** @type {View | null} */
let view = null;
/** The view ended without the user asking for it (app in the background, long quiet): the tab that showed. @type {{ tab: string } | null} */
let paused = null;
/** So long in the background the view stays, enough to fetch a code from another app. */
const BACKGROUND_MS = 60_000;
/** Since when the app is in the background with a view open; 0: it is not. */
let hiddenAt = 0;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let hiddenTimer;
/** The picture fits the panel; off: the page's own size, the panel scrolls. */
let fit = true;
/** Mouse moves go out at most this often. */
const MOVE_MS = 60;
let lastMove = 0;
/** As BROWSER_TEXT_MAX in shared/protocol.ts. */
const TEXT_MAX = 4000;
/** The chat the browser was opened from: "Done" tells the bot there. */
let browserChat = '';
/** The last tap on the picture was a finger: a field of the page that takes text then opens the keyboard here. */
let byTouch = false;
/** "Copy" waits for the selected text of the page. @type {((text: string | null) => void) | null} */
let copyWait = null;
/** Where the page has fields to type into, [x, y, w, h] as shares of the picture (browser_view_fields). @type {number[][]} */
let fieldRects = [];
/** The page shows the fields of a sign-in (browser_view_fields). */
let signInPage = false;
/** The vault entry being typed into the page (vault_login), until the machine answers or for a while. */
let signingIn = '';
/** The last press, to count double and triple clicks. */
let lastPress = { t: 0, x: 0, y: 0, n: 0 };
/** As MAX_FILE in local/src/files.ts. */
const FILE_MAX = 20 * 1024 * 1024;

/** 1, 2 or 3: a press close in time and place to the one before counts on. @param {{ clientX: number, clientY: number }} ev */
function clickCount(ev) {
    const now = Date.now();
    const n = now - lastPress.t < 450 && Math.hypot(ev.clientX - lastPress.x, ev.clientY - lastPress.y) < 8 ? Math.min(3, lastPress.n + 1) : 1;
    lastPress = { t: now, x: ev.clientX, y: ev.clientY, n };
    return n;
}

/** Whether a point of the picture lies on a field of the page to type into. @param {{ x: number, y: number }} p */
const onField = (p) => fieldRects.some(([x, y, w, h]) => p.x >= x - 0.01 && p.x <= x + w + 0.01 && p.y >= y - 0.01 && p.y <= y + h + 0.01);

/**
 * The browser of a sign-in to Claude on a machine without a desktop (welcome.js, local/src/claude-view-login.ts): no
 * bot's, the machine's own while the sign-in runs. Its botId as the backend's; the machine is kept here.
 */
export const SIGN_IN_VIEW = '@claude-sign-in';
let signInMachine = '';

/** The same people as the terminal: the backend lets admins (and 'main') only. */
export const browserAllowed = () => terminalAllowed();

/** Whether the panel shows this chat's bot. @param {string | null | undefined} chatId */
export const browserOpenFor = (chatId) => !el.browser.hidden && Boolean(chatId) && state.browserBot === botPlace(chatId);

export function openBrowser(chatId) {
    const b = bot(chatId);
    if (!b) return;
    closeSideExcept('browser');
    const same = state.browserBot === botPlace(chatId) && view;
    state.browserBot = botPlace(chatId);
    browserChat = chatId;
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
    const name = bot(botId)?.name || '';
    for (const a of content.querySelectorAll(LINK)) {
        /** @type {HTMLElement} */ (a).dataset.browserBot = botId;
        // not an address: say what it opens (#114)
        /** @type {HTMLElement} */ (a).title = t('browser.linkTip', { name });
    }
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
    const b = chatId ? botAt(chatId) : null;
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

/** An HTML file on its way into the bot's browser (browser_open_file): its bot and the chat to show the browser for. */
let opening = /** @type {{ botId: string, chatId: string } | null} */ (null);

/** Whether an HTML file opens in the bot's browser instead of as text: only admins have the browser. @param {string} name */
export const opensInBrowser = (name) => /\.html?$/i.test(name) && browserAllowed();

/**
 * An HTML page always opens in the browser (wish of the user, 2026-12-21): a file of the bot's folder (`rel`) as a new
 * tab of the bot's browser, then the browser in front, as a window on its own computer or in the chat menu.
 * @param {string} chat the bot, or a chat of it moved to another machine @param {string} rel
 */
export function openHtmlInBrowser(chat, rel) {
    const b = botAt(chat);
    if (!b) return;
    const machine = responsibleMachine(b);
    if (!machine) { toast(t('files.asleep')); return; }
    opening = { botId: b.id, chatId: state.browserBot === botPlace(chat) && browserChat ? browserChat : chat };
    toast(t('browser.connecting', { name: b.name }));
    send({ type: 'browser_open_file', botId: b.id, path: rel }, machine);
}

/** The tab is open: the browser in front. @param {{ botId: string }} f */
export function browserFileOpened(f) {
    if (opening?.botId !== f.botId) return;
    const { chatId } = opening;
    opening = null;
    showBrowserOf(chatId);
}

/** "browser_open_file" refused. @param {string} message */
export function browserFileFailed(message) {
    opening = null;
    toast(message, 5000);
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
    const found = signIn ? null : botAt(state.browserBot);
    const b = signIn ? { id: SIGN_IN_VIEW, name: 'Claude' } : found;
    if (!b) return;
    const tab = view?.active || view?.tab || paused?.tab || '';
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
    view = { botId: b.id, id, machine, tabs: [], active: '', live: false, ws: state.ws, tab };
    fieldRects = [];
    signInPage = false;
    signingIn = '';
    renderLogin();
    el.browserAsk.hidden = true;
    el.browserDownloads.replaceChildren();
    el.browserDownloads.hidden = true;
    el.browserPic.style.cursor = '';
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
    paused = null;
    if (!view) return;
    send({ type: 'browser_view_close', botId: view.botId, id: view.id }, view.machine);
    view = null;
    renderLogin();
}

/** Ends the view for now; the last picture stays under the note, a tap on it or coming back goes on. */
function pause() {
    const tab = view?.active || view?.tab || '';
    disconnect();
    paused = { tab };
    const picture = el.browserPic.hasAttribute('src');
    note(t(picture ? 'browser.pausedTap' : 'browser.paused'), { again: !picture, over: picture });
}

/** Opens a paused view again, once its machine can be reached; until then the pause stays. */
function resume() {
    if (!paused || el.browser.hidden || document.hidden || !state.signedIn) return;
    const b = state.browserBot === SIGN_IN_VIEW ? null : botAt(state.browserBot);
    const machine = b ? responsibleMachine(b) : signInMachine;
    if (machine && state.online.includes(machine)) connect();
}

/** connection.js: the machines awake are known, also after a reconnect, which ended the view of the old connection. */
export function browserOnline() {
    if (view && view.ws !== state.ws) pause();
    resume();
}

/** @param {object} input */
function input(input) {
    if (view?.live) send({ type: 'browser_view_input', botId: view.botId, id: view.id, input }, view.machine);
}

function renderFoot() {
    /** @type {HTMLElement} */ (el.browserFit.querySelector('span')).textContent = t(fit ? 'browser.original' : 'browser.fit');
    el.browserStage.classList.toggle('fit', fit);
    // "Done" only for a bot's browser, not for the machine's sign-in
    const b = state.browserBot === SIGN_IN_VIEW ? null : botAt(state.browserBot);
    el.browserDone.hidden = !b;
    el.browserDone.title = b ? t('browser.doneTitle', { name: b.name }) : '';
    setPanelFoot(el.browser, [el.browserDone, el.browserFit, el.browserDisconnect]);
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
        // after a pause the machine shows its last tab, not the one the user was on
        if (view.tab && view.tab !== f.active && f.tabs.some((x) => x.id === view?.tab)) input({ kind: 'tab', tabId: view.tab });
        if (f.shared || view.botId === SIGN_IN_VIEW) note('');
        else {
            // only a hint: it fades and leaves the picture
            const id = view.id;
            note(t('browser.notShared'), { over: true });
            setTimeout(() => { if (view?.id === id && el.browserNote.classList.contains('over')) note(''); }, 6000);
        }
    }
    renderTabs();
    renderLogin();
    // a check whether a human is there: say at once that it may fail here, and the way out
    el.browserHint.textContent = f.challenge ? t(view.botId === SIGN_IN_VIEW ? 'browser.challengeSignIn' : 'browser.challenge') : '';
    el.browserHint.hidden = !f.challenge;
    // a white page with nothing to show: say why and where to set it, over the picture
    const shown = f.tabs.find((x) => x.id === f.active);
    const blank = !shown || !shown.url || shown.url === 'about:blank' || /^(chrome|edge):\/\/new/.test(shown.url);
    if (blank && !f.home && f.shared) note(t('browser.noWebsite'), { over: true });
    else if (el.browserNote.textContent === t('browser.noWebsite')) note('');
}

/**
 * connection.js: after a click or Tab, what the page's focused element takes. The field below is where to type then;
 * after a tap with a finger it takes the focus, so the phone's keyboard opens (where the system lets a page do that).
 * @param {{ id: string, field: '' | 'text' | 'password' }} f
 */
export function browserFocus(f) {
    if (!view || f.id !== view.id) return;
    el.browserType.classList.toggle('wants', Boolean(f.field));
    el.browserText.placeholder = t(f.field === 'password' ? 'browser.typePassword' : 'browser.typeHere');
    if (f.field && byTouch) el.browserText.focus({ preventScroll: true });
}

/** connection.js: where the page has fields to type into. @param {{ id: string, rects: number[][], signIn?: boolean }} f */
export function browserFields(f) {
    if (!view || f.id !== view.id) return;
    fieldRects = f.rects;
    if (signInPage === Boolean(f.signIn)) return;
    signInPage = Boolean(f.signIn);
    renderLogin();
}

/**
 * "Sign in with the vault" over a sign-in page that belongs to a vault entry: the bot's machine types user name and
 * password, or the current one-time code, into the page; no value comes here.
 */
function renderLogin() {
    const v = view;
    const url = v?.tabs.find((x) => x.id === v.active)?.url || '';
    const entries = v && v.live && signInPage && v.botId !== SIGN_IN_VIEW ? entriesFor(url).slice(0, 3) : [];
    el.browserLogin.hidden = !entries.length;
    el.browserLogin.replaceChildren(...entries.map((e) => {
        const b = node('button', 'btn', signingIn === e.id ? t('extension.signingIn') : t('extension.signIn', { name: e.title || e.name }));
        b.type = 'button';
        b.disabled = Boolean(signingIn);
        b.addEventListener('click', () => {
            if (!view || signingIn) return;
            signingIn = e.id;
            send({ type: 'vault_login', id: e.id, url, botId: view.botId }, view.machine);
            renderLogin();
            // the password manager may take its time; without any answer the button comes back
            setTimeout(() => { if (signingIn === e.id) { signingIn = ''; renderLogin(); } }, 40_000);
        });
        return b;
    }));
}

/** connection.js: how "Sign in with the vault" went; false when it was not asked for here. @param {{ id: string, result: string, code?: boolean }} f */
export function browserLoginDone(f) {
    if (!signingIn || signingIn !== f.id) return false;
    signingIn = '';
    renderLogin();
    // "off" speaks of the user's own Chrome
    toast(loginText(f.result === 'off' ? 'failed' : f.result, f.code), f.result === 'filled' ? 4000 : 6000);
    return true;
}

/** connection.js: the pointer's shape over the page. @param {{ id: string, cursor: string }} f */
export function browserCursor(f) {
    if (view && f.id === view.id) el.browserPic.style.cursor = /^[a-z-]{1,20}$/.test(f.cursor) ? f.cursor : '';
}

/** connection.js: the page asks for a file; the user picks it here (iOS opens the picker only from a tap). @param {{ id: string, multiple: boolean }} f */
export function browserChooser(f) {
    if (!view || f.id !== view.id) return;
    el.browserFile.multiple = f.multiple;
    el.browserFile.value = '';
    el.browserAsk.hidden = false;
}

/** @param {number} n */
const sizeText = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** connection.js: a download of the bot's browser, offered to fetch. @param {{ id: string, file: { name: string, path: string, size: number, machine: string } }} f */
export function browserDownload(f) {
    if (!view || f.id !== view.id) return;
    const { file } = f;
    const b = node('button', 'btn', file.name);
    b.type = 'button';
    b.title = t('browser.downloadTitle', { name: file.name, size: sizeText(file.size) });
    b.addEventListener('click', () => send({ type: 'file_get', path: file.path }, file.machine));
    el.browserDownloads.prepend(b);
    while (el.browserDownloads.children.length > 5) el.browserDownloads.lastElementChild?.remove();
    el.browserDownloads.hidden = false;
    toast(t('browser.downloaded', { name: file.name }));
}

/** The files picked for the page's file input, to the machine. */
async function sendPicked() {
    const list = [...(el.browserFile.files || [])];
    if (!list.length) return;
    const big = list.find((x) => x.size > FILE_MAX);
    if (big) { toast(t('browser.fileTooLarge', { name: big.name })); return; }
    const files = await Promise.all(list.slice(0, 10).map((x) => new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve({ name: x.name, type: x.type || 'application/octet-stream', data: String(r.result).replace(/^data:[^,]*,/, '') });
        r.onerror = () => reject(r.error);
        r.readAsDataURL(x);
    })));
    el.browserAsk.hidden = true;
    input({ kind: 'files', files });
}

/** connection.js: the text selected on the page, for "Copy". @param {{ id: string, text: string }} f */
export function browserCopied(f) {
    if (!view || f.id !== view.id || !copyWait) return;
    copyWait(f.text);
}

/** Puts the page's selected text on the clipboard; asked for inside the click, as Safari wants. */
async function copySelection() {
    if (!view?.live) return;
    if (copyWait) copyWait(null);
    const text = new Promise((resolve) => {
        const timer = setTimeout(() => { copyWait = null; resolve(null); }, 5000);
        copyWait = (x) => { clearTimeout(timer); copyWait = null; resolve(x); };
    });
    input({ kind: 'copy' });
    const short = (x) => (x.length > 60 ? `${x.slice(0, 60)} …` : x);
    try {
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
            const blob = text.then((x) => {
                if (!x) throw new Error('empty');
                return new Blob([x], { type: 'text/plain' });
            });
            await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
        } else {
            const x = await text;
            if (!x) throw new Error('empty');
            await navigator.clipboard.writeText(x);
        }
        toast(t('browser.copied', { text: short(/** @type {string} */ (await text)) }));
    } catch {
        const x = await text;
        toast(x ? t('browser.copyFailed', { text: short(x) }) : t('browser.nothingSelected'));
    }
}

/** Puts the clipboard into the page's focused field. */
async function pasteClipboard() {
    try {
        const text = await navigator.clipboard.readText();
        if (text) input({ kind: 'text', text: text.slice(0, TEXT_MAX) });
    } catch {
        toast(t('browser.pasteFailed'));
    }
}

/** Tells the bot in the chat the browser came from that what it waited for is done here. */
function tellDone() {
    const b = state.browserBot === SIGN_IN_VIEW ? null : botAt(state.browserBot);
    if (!b) return;
    const chatId = browserChat && (bot(browserChat)?.id === b.id || isGroup(browserChat)) ? browserChat : chatAt(state.browserBot || b.id);
    const text = `${isGroup(chatId) ? `@${b.id} ` : ''}${t('browser.doneMessage')}`;
    sendTracked({ type: 'send', chatId, text }, isGroup(chatId) ? undefined : machineOfChat(chatId) || undefined);
    toast(t('browser.doneSent', { name: b.name }));
}

/** Text typed in the field goes to the page at once; the field stays empty. @param {string} text */
function typeNow(text) {
    if (text) input({ kind: 'text', text: text.slice(0, TEXT_MAX) });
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
    if (f.reason === 'idle') { pause(); return; }
    view = null;
    renderLogin();
    // the sign-in's browser ends with the sign-in: nothing to connect to again
    if (signIn && f.reason === 'browser') note(t('browser.signInEnded'));
    else note(t(f.reason === 'browser' ? 'browser.ended' : 'browser.disconnected'), { again: true });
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

/**
 * A character typed with Option (Mac, iPad) or AltGr (Windows, Linux), such as "@" on a German layout: text, not a
 * shortcut. Sent as a key with Alt the page got no character, so no "@" in a sign-in form. Told apart from a shortcut
 * by the character differing from the key's own letter or digit (Option+L gives "@", Alt+L gives "l").
 * @param {KeyboardEvent} ev
 */
export function altText(ev) {
    if (ev.key.length !== 1 || ev.metaKey || !(ev.altKey || ev.getModifierState?.('AltGraph'))) return false;
    const base = /^(?:Key([A-Z])|Digit(\d))$/.exec(ev.code);
    return !base || ev.key.toLowerCase() !== (base[1] || base[2]).toLowerCase();
}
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
    /** The clicks of the press going on, for its release. */
    let pressClicks = 1;
    /** A finger tap ended on the picture: where, for the keyboard (touchend). @type {{ x: number, y: number } | null} */
    let tapAt = null;
    pic.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        byTouch = ev.pointerType === 'touch' || ev.pointerType === 'pen';
        pic.focus({ preventScroll: true });
        // this tap only wakes the view: the page may look different by now
        if (paused) { resume(); return; }
        if (ev.pointerType === 'touch') {
            touch = { x: ev.clientX, y: ev.clientY, moved: false };
            return;
        }
        pic.setPointerCapture(ev.pointerId);
        pressClicks = ev.button === 0 ? clickCount(ev) : 1;
        input({ kind: 'mouse', action: 'down', ...at(ev), button: BUTTONS[ev.button] || 'left', ...(pressClicks > 1 ? { clicks: pressClicks } : {}) });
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
                const n = clickCount(ev);
                const clicks = n > 1 ? { clicks: n } : {};
                input({ kind: 'mouse', action: 'down', ...at(ev), ...clicks });
                input({ kind: 'mouse', action: 'up', ...at(ev), ...clicks });
                tapAt = at(ev);
            }
            touch = null;
            return;
        }
        input({ kind: 'mouse', action: 'up', ...at(ev), button: BUTTONS[ev.button] || 'left', ...(pressClicks > 1 ? { clicks: pressClicks } : {}) });
    });
    // iOS opens the keyboard only for a focus inside the tap itself: a tap on a field of the page focuses the field
    // below at once (where the fields are, the machine said before); a tap elsewhere puts the keyboard away
    pic.addEventListener('touchend', () => {
        const p = tapAt;
        tapAt = null;
        if (!p) return;
        if (onField(p)) el.browserText.focus({ preventScroll: true });
        else if (document.activeElement === el.browserText) el.browserText.blur();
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
            if (paused) { if (action === 'down') resume(); return; }
            // "@", "€", "{" … with Option or AltGr: the character itself, once
            if (altText(ev)) {
                if (action === 'down') input({ kind: 'text', text: ev.key });
                return;
            }
            input({ kind: 'key', action, key: ev.key.slice(0, 32), code: ev.code.slice(0, 32), modifiers: modifiers(ev) });
        });
    }
    pic.addEventListener('paste', (ev) => {
        const text = ev.clipboardData?.getData('text') || '';
        ev.preventDefault();
        if (text) input({ kind: 'text', text: text.slice(0, TEXT_MAX) });
    });

    // the field below: every character to the page at once (phone keyboards, dictation, an "@" with Option)
    let composing = false;
    el.browserText.addEventListener('compositionstart', () => { composing = true; });
    el.browserText.addEventListener('compositionend', () => {
        composing = false;
        const v = el.browserText.value;
        el.browserText.value = '';
        typeNow(v);
    });
    el.browserText.addEventListener('beforeinput', (/** @type {InputEvent} */ ev) => {
        if (composing || ev.isComposing) return;
        if (['insertText', 'insertReplacementText', 'insertFromPaste', 'insertFromDrop'].includes(ev.inputType)) {
            const text = ev.data ?? ev.dataTransfer?.getData('text') ?? '';
            if (!text) return;
            ev.preventDefault();
            typeNow(text);
        }
    });
    // what got in anyway (autofill, a test's fill): as a whole
    el.browserText.addEventListener('input', () => {
        if (composing) return;
        const v = el.browserText.value;
        el.browserText.value = '';
        typeNow(v);
    });
    // deleting in the empty field deletes on the page
    el.browserText.addEventListener('keydown', (ev) => {
        if (el.browserText.value || composing || !['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key)) return;
        ev.preventDefault();
        input({ kind: 'key', action: 'down', key: ev.key, code: ev.code || ev.key });
        input({ kind: 'key', action: 'up', key: ev.key, code: ev.code || ev.key });
    });
    el.browserPaste.addEventListener('click', () => void pasteClipboard());
    el.browserCopy.addEventListener('click', () => void copySelection());
    el.browserDone.addEventListener('click', tellDone);
    el.browserPick.addEventListener('click', () => el.browserFile.click());
    el.browserFile.addEventListener('change', () => void sendPicked().catch((e) => toast(String(e?.message || e))));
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
    // a page in the background (phone locked, another app) needs no pictures, but a short look elsewhere keeps the view
    document.addEventListener('visibilitychange', () => {
        clearTimeout(hiddenTimer);
        if (document.hidden) {
            hiddenAt = Date.now();
            hiddenTimer = setTimeout(() => { if (view && !el.browser.hidden) pause(); }, BACKGROUND_MS);
            return;
        }
        // a phone stops the timer along with the app
        if (view && !el.browser.hidden && hiddenAt && Date.now() - hiddenAt >= BACKGROUND_MS) pause();
        hiddenAt = 0;
        resume();
    });
}
