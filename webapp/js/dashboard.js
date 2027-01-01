/* OpenFolk web app: a bot's dashboard (wish of the user, 2026-12-30), the third part of the tab "Tools". The bot names
   an https address (Bot.dashboard); the page loads straight from its server into a frame of this panel, not through
   the machine or the relay. The bot's machine only hands out the address to open: with the secret of the folder's
   vault it carries a token that signs the user in once (docs/internals/dashboard.md). Such an address works a single
   time, so the frame is loaded once per bot and kept while the panel is closed; "Reload" asks for a new one. */
import { el, state } from './core.js';
import { t } from './i18n.js';
import { bot, botPlace, responsibleMachine, send } from './e2e.js';
import { layoutPanes } from './panes.js';
import { closeSideExcept } from './side.js';
import { terminalAllowed } from './terminal.js';

/** The bot whose dashboard the frame holds, '' while it is empty. */
let loaded = '';
/** The bot a link was asked for and has not come yet. */
let waiting = '';
/** The bot the panel shows, '' while it is closed. */
let shown = '';

/** Admins only, as for the browser: the link signs in. @param {string | null | undefined} chatId */
export const dashboardAllowed = (chatId) => terminalAllowed() && Boolean(chatId && bot(chatId)?.dashboard);

/** Whether the panel shows this chat's bot. @param {string | null | undefined} chatId */
export const dashboardOpenFor = (chatId) => !el.dashboard.hidden && Boolean(chatId) && state.dashboardBot === botPlace(chatId);

/** A line above the frame; empty hides it. @param {string} text @param {string} [link] an address to offer below it */
function note(text, link = '') {
    el.dashboardHint.replaceChildren(text);
    if (link) {
        const a = document.createElement('a');
        a.href = link;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = t('dashboard.openLink');
        el.dashboardHint.append(' ', a);
    }
    el.dashboardHint.hidden = !text;
}

/** Asks the bot's machine for the address. @param {string} botId @param {boolean} external for this device's own browser */
function ask(botId, external) {
    const b = bot(botId);
    const machine = b ? responsibleMachine(b) : null;
    if (!b || !machine) {
        note(t('dashboard.offline'));
        return;
    }
    if (!external) {
        waiting = botId;
        note(t('dashboard.loading'));
    }
    send({ type: 'dashboard_open', botId: b.id, ...(external ? { external: true } : {}) }, machine);
}

function clear() {
    loaded = '';
    waiting = '';
    el.dashboardFrame.hidden = true;
    el.dashboardFrame.removeAttribute('src');
}

export function openDashboard(chatId) {
    const b = bot(chatId);
    if (!b) return;
    closeSideExcept('dashboard');
    state.dashboardBot = botPlace(chatId);
    shown = b.id;
    el.dashboard.hidden = false;
    let host = '';
    try {
        host = new URL(b.dashboard || '').host;
    } catch {
        // an address that is none: the machine says so
    }
    el.dashboardHost.textContent = host;
    layoutPanes();
    if (loaded === b.id || waiting === b.id) return;
    clear();
    ask(b.id, false);
}

/** Closes the panel (closeDialog(el.dashboard) lands here); the page stays loaded for the next look. */
export function closeDashboard() {
    el.dashboard.hidden = true;
    state.dashboardBot = null;
    shown = '';
    layoutPanes();
}

/** The answer to "dashboard_open". @param {{ botId: string, url: string, signedIn: boolean, external?: boolean }} f */
export function dashboardLink(f) {
    if (!/^https:\/\//i.test(f.url)) return;
    if (f.external) {
        // a window opened this long after the tap may be refused: then the link itself, to tap
        const w = window.open(f.url, '_blank');
        if (w) w.opener = null;
        else if (shown === f.botId) note(t('dashboard.blocked'), f.url);
        return;
    }
    if (waiting !== f.botId) return;
    waiting = '';
    loaded = f.botId;
    el.dashboardFrame.title = bot(f.botId)?.name || '';
    el.dashboardFrame.src = f.url;
    el.dashboardFrame.hidden = false;
    note(f.signedIn ? '' : t('dashboard.noSignIn'));
}

/** The machine refused (no admin, no dashboard). @param {string} message */
export function dashboardFailed(message) {
    waiting = '';
    note(message);
}

export function setupDashboard() {
    el.dashboardReload.addEventListener('click', () => {
        if (!shown) return;
        clear();
        ask(shown, false);
    });
    el.dashboardExternal.addEventListener('click', () => {
        if (shown) ask(shown, true);
    });
}
