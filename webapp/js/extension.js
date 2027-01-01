/* OpenFolk web app: what only the browser extension (extension/) shows, in Chrome's side panel or a tab of its own
   (plan .claude/plans/2026-12-12-browser-extension.md). Elsewhere every function here does nothing.
   - What the context menu sent ("Send to OpenFolk": a page, a selection, a link, an image) goes into the open chat's
     message box; sending stays with the user.
   - "Attach this page" next to the message box: the active tab's address, title and text.
   - A bar above the message box: for a bot that may drive the user's Chrome (Bot.userChrome) the state of Chrome's
     remote debugging switch on the bot's machine, with a button that opens Chrome's page for it, and while the bot
     works a line that it may be driving the browser, with Stop; for a page of a vault entry "Sign in with the vault",
     which the machine types into the page itself (vault_login, local/src/user-chrome.ts). */
import { t } from './i18n.js';
import { state, toast } from './core.js';
import { extension } from './platform.js';
import { activePane, paneOf, panes } from './panes.js';
import { addFiles } from './voice.js';
import { bot, responsibleMachine, send, machineOfChat } from './e2e.js';

/** @typedef {import('./panes.js').Pane} Pane */

/** The active tab while the extension may see it ({url, title}), else null. */
let tab = /** @type {{ url: string, title: string } | null} */ (null);
/** What the context menu sent and no chat took yet. */
let pending = /** @type {{ text: string, files: File[] } | null} */ (null);
let pendingTimer = 0;
/** The vault entry whose sign-in is under way (vault_login), so a second tap waits. */
let signingIn = '';

/** The user's active tab for a message to a bot that may drive Chrome (queue.js); undefined outside the extension. */
export function currentTab() {
    return extension && tab && tab.url ? { url: tab.url.slice(0, 4000), title: tab.title.slice(0, 500) } : undefined;
}

/** The pane a share goes to: the active one, if it shows a chat. */
function targetPane() {
    const p = activePane();
    return p && p.chatId ? p : null;
}

/** Puts text and files into a pane's message box, after what is there already. @param {Pane} p */
async function fill(p, text, files) {
    const box = p.el.text;
    if (text) {
        box.value = box.value.trim() ? `${box.value.trim()}\n\n${text}` : text;
        box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (files.length) await addFiles(p, files);
    box.focus();
}

/** Hands what the context menu sent to the open chat, or waits for one to be opened. */
async function deliver() {
    if (!pending) return;
    const p = targetPane();
    if (!p) {
        if (!pendingTimer) {
            toast(t('extension.chooseChat'), 4000);
            pendingTimer = window.setInterval(() => { if (targetPane()) void deliver(); }, 800);
        }
        return;
    }
    const share = pending;
    pending = null;
    clearInterval(pendingTimer);
    pendingTimer = 0;
    await fill(p, share.text, share.files);
}

async function takeShare() {
    const got = await extension?.takeShare();
    if (!got) return;
    pending = pending ? { text: [pending.text, got.text].filter(Boolean).join('\n\n'), files: [...pending.files, ...got.files] } : got;
    await deliver();
}

/** "Attach this page": the active tab's address and title in the box, its text as an attachment. @param {Pane} p */
async function attachPage(p) {
    const page = await extension?.readPage();
    if (!page) { toast(t('extension.noAccess'), 5000); return; }
    const head = [page.title, page.url].filter(Boolean).join('\n');
    const name = `${(page.title || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'page'}.txt`;
    const files = page.text ? [new File([`${head}\n\n${page.text}`], name, { type: 'text/plain' })] : [];
    await fill(p, head, files);
}

async function refreshTab() {
    const got = await extension?.activeTab();
    tab = got && got.url ? { url: got.url, title: got.title } : null;
    renderExtension();
}

/** The origin of an address, '' for none. */
function originOf(url) {
    try {
        const u = new URL(url);
        return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
    } catch { return ''; }
}

/** Vault entries for a page's website (same origin), admins only (only they get the vault). @param {string} url */
export function entriesFor(url) {
    const here = originOf(url);
    if (!here) return [];
    return (state.vault || []).filter((e) => !e.gate && e.url && originOf(e.url) === here);
}

/** A machine whose Chrome can be driven: the bot's own if it can, else the first awake one that can. */
function chromeMachine(b) {
    const can = (m) => state.capabilities[m]?.userChrome === 'on';
    const own = b ? responsibleMachine(b) : null;
    if (own && can(own)) return own;
    return state.online.find(can) || null;
}

/** "Sign in with the vault": asks the machine to type the entry into the page; it answers with vault_login. */
function signIn(entry, machine) {
    if (!tab || signingIn) return;
    signingIn = entry.id;
    send({ type: 'vault_login', id: entry.id, url: tab.url }, machine);
    renderExtension();
}

/** How a sign-in with the vault went, in words; `code`: the page asked for a one-time code. @param {string} result @param {boolean} [code] */
export function loginText(result, code) {
    if (code && result === 'filled') return t('extension.login.code');
    return t(code && result === 'no_form' ? 'extension.login.noCode' : `extension.login.${result}`);
}

/** The machine's answer to vault_login (connection.js). @param {string} id @param {string} result @param {boolean} [code] */
export function vaultLoginDone(id, result, code) {
    if (signingIn === id) signingIn = '';
    toast(loginText(result, code), result === 'filled' ? 3000 : 6000);
    renderExtension();
}

/** A button of the bar. */
function barButton(label, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
}

/** The bar above one pane's message box. @param {Pane} p */
function renderBar(p) {
    const bar = p.root.querySelector('[data-el="ext-bar"]');
    if (!(bar instanceof HTMLElement)) return;
    bar.textContent = '';
    const b = p.chatId ? bot(p.chatId) : null;
    const rows = [];
    if (b && b.userChrome) {
        const machine = machineOfChat(p.chatId);
        const switchState = machine ? state.capabilities[machine]?.userChrome : undefined;
        const working = !p.el.working.hidden;
        if (switchState === 'off') {
            const row = document.createElement('div');
            row.className = 'ext-row warn';
            const text = document.createElement('span');
            text.textContent = t('extension.switchOff', { name: b.name });
            row.append(text,
                barButton(t('extension.switchOn'), 'btn small primary', () => extension?.openDebugSwitch()),
                barButton(t('extension.switchCheck'), 'btn small', () => { if (machine) send({ type: 'user_chrome_check' }, machine); }));
            rows.push(row);
        } else if (switchState === 'none') {
            const row = document.createElement('div');
            row.className = 'ext-row';
            row.textContent = t('extension.noChrome', { name: b.name, machine: machine || '?' });
            rows.push(row);
        } else if (switchState === 'on' && working) {
            const row = document.createElement('div');
            row.className = 'ext-row active';
            const text = document.createElement('span');
            text.textContent = t('extension.driving', { name: b.name });
            row.append(text, barButton(t('chat.stop'), 'btn small', () => send({ type: 'interrupt', chatId: p.chatId }, machine || undefined)));
            rows.push(row);
        }
    }
    const entries = entriesFor(tab ? tab.url : '');
    const machine = entries.length ? chromeMachine(b) : null;
    for (const e of entries.slice(0, 3)) {
        const row = document.createElement('div');
        row.className = 'ext-row';
        const label = t('extension.signIn', { name: e.title || e.name });
        if (machine) row.append(barButton(signingIn === e.id ? t('extension.signingIn') : label, 'btn small', () => signIn(e, machine)));
        else {
            const text = document.createElement('span');
            text.textContent = t('extension.signInNeedsSwitch', { name: e.title || e.name });
            row.append(text, barButton(t('extension.switchOn'), 'btn small', () => extension?.openDebugSwitch()));
        }
        rows.push(row);
    }
    bar.append(...rows);
    bar.hidden = rows.length === 0;
}

/** Draws the bar of every pane again (a chat opened, a machine's switch changed, the tab changed). */
export function renderExtension() {
    if (!extension) return;
    for (const p of panes) renderBar(p);
}

/** Once at start (start.js). */
export function setupExtension() {
    if (!extension) return;
    document.addEventListener('click', (ev) => {
        const button = ev.target instanceof Element ? ev.target.closest('[data-el="btn-page"]') : null;
        const p = button ? paneOf(button) : null;
        if (p) void attachPage(p);
    });
    extension.onShare(() => void takeShare());
    extension.onTabChange(() => void refreshTab());
    void takeShare();
    void refreshTab();
    // a chat opened, a bot started or stopped working: the bar follows (cheap, the side panel holds one chat)
    setInterval(renderExtension, 1500);
    window.addEventListener('focus', () => {
        void refreshTab();
        // the user may have turned the switch on in Chrome meanwhile
        for (const m of state.online) send({ type: 'user_chrome_check' }, m);
    });
}
