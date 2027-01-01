/* OpenFolk web app: accounts – everything that is a sign-in. Where this device is signed in (accounts and relays, one
   list), adding one with any link or an address, switching, one's own account, and managing the accounts of the relay. */
import { presentationReady, presenting } from './presentation.js';
import { locale, t } from './i18n.js';
import { ACCOUNTS_KEY, DEVICE_KEY, SIGNED_OUT_KEY, deviceAccounts, deviceRelays, el, loadedAccount, node, relayEntry, state, storage, toast } from './core.js';
import { dropListCache } from './list-cache.js';
import { dropKeptOf } from './kept-recordings.js';
import { adoptPairingLink, clockTime, fillAvatar, send, upper } from './e2e.js';
import { ICONS, askText, closeSettingsDialog, menuButton, openSettingsDialog } from './menus.js';
import { connect, showLogin } from './connection.js';
import { openSettingsAt, renderPairLink } from './settings.js';
import { closeSettings } from './panes.js';
import { bundled, canScanQr, desktopNewWindow, desktopUpdates, focusFirst, parsePairingLink, scanQrCode } from './platform.js';
import { currentRelayName, goToRelay, isCurrentRelay, otherRelays, ownRelayAddress, removeRelay, renameRelay, switchRelay } from './relays.js';
import { accountsOf, openOtherChat, showAllAccounts } from './others.js';
import { confirmDialog } from './dialogs.js';
import { accountAvatarField, hasSetup, inviteWithSetup, machinePicker, needsSetup, openSetup, setupAccountsChanged, takeSetupLink } from './setups.js';
import { renderPersonSide } from './person-side.js';
import { atMailbox, hostOf } from './contacts.js';
import { approvalFor, approvalLink, scanForAccount, startApproval, takeApproval } from './qr-login.js';
import { chooseMethod, focusMethod } from './login-method.js';

/** The machines ticked in the form for a new account (`value`: null = all of them). @type {{ box: HTMLElement, value: () => string[] | null } | null} */
let newMachines = null;

/** Passwords of accounts other than main; the relay requires as many characters. */
const MIN_PASSWORD = 16;

/** @param {{ id: string, name: string, admin: boolean, device: string }[]} list */
function save(list) {
    storage.set(ACCOUNTS_KEY, JSON.stringify(list));
}

/**
 * After a sign-in: remember the account with this device's key for it. True when it is another account than the
 * page was loaded for; then the page loads again, so everything it keeps per account belongs to the new one.
 * @param {{ id: string, name: string, admin: boolean } | undefined} account missing for a relay without accounts
 */
export function rememberAccount(account) {
    // 'auth' names the account without its picture: the one known stays over a reconnect until 'accounts' answers
    state.account = account ? { ...(state.account?.id === account.id ? state.account : {}), ...account } : null;
    state.stashedDevice = '';
    el.loginCancel.hidden = true;
    storage.remove(SIGNED_OUT_KEY);
    const device = storage.get(DEVICE_KEY);
    if (account && device) {
        const known = deviceAccounts();
        const at = known.findIndex((a) => a.id === account.id || a.device === device);
        const list = known.filter((a) => a.id !== account.id && a.device !== device);
        // In its place, so the order in the menu does not change with every sign-in
        list.splice(at < 0 ? list.length : at, 0, { id: account.id, name: account.name, admin: account.admin, device, used: Date.now() });
        save(list);
    }
    renderAccountSwitch();
    return !!account && account.id !== loadedAccount;
}

/** The current account's key no longer works (device logged out, account deleted): on to another one, if any. */
export function dropCurrentAccount() {
    const device = storage.get(DEVICE_KEY);
    const rest = deviceAccounts().filter((a) => a.device !== device);
    save(rest);
    storage.remove(DEVICE_KEY);
    const next = rest.find((a) => a.device);
    if (!next) return false;
    storage.set(DEVICE_KEY, next.device);
    location.reload();
    return true;
}

/** Another account's key no longer works (others.js), or the user removes it here: it leaves this device's list. */
/** Accounts whose deletion this device sent and the relay has not confirmed yet (renderAccounts). */
const deleting = new Set();

/** The deletion of `id` is sent: its row says so until the relay's list no longer has it. */
function markDeleting(id) {
    deleting.add(id);
    renderAccountList();
}

export function forgetAccount(id) {
    for (const a of deviceAccounts()) if (a.id === id && a.device !== storage.get(DEVICE_KEY)) { dropListCache(a.device); dropKeptOf(a.device); }
    save(deviceAccounts().filter((a) => a.id !== id || a.device === storage.get(DEVICE_KEY)));
    renderAccountSwitch();
    renderAccountList();
}

/** @param {string} id */
export function switchAccount(id) {
    const a = deviceAccounts().find((x) => x.id === id);
    if (!a || (a.device && a.device === storage.get(DEVICE_KEY))) return;
    // Its key expired: the start page with the form for it
    if (!a.device) {
        storage.set(SIGNED_OUT_KEY, '1');
        sessionSet(LOGIN_FOR_KEY, a.id);
    } else {
        storage.set(DEVICE_KEY, a.device);
    }
    location.reload();
}

// ---------------------------------------------------------------- Signing out, and the choice of accounts

/** The account the form is for after a tap on one whose key expired; survives the load in between. */
const LOGIN_FOR_KEY = 'openfolk-login-for';
const sessionGet = (k) => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
const sessionSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } };
const sessionRemove = (k) => { try { sessionStorage.removeItem(k); } catch { /* ignore */ } };

/** The form instead of the choice: "Sign in to another account", or an account whose key expired. */
let formWanted = false;

/** Back to the choice of accounts; the keys stay, a tap on an account signs in again. */
export function signOut() {
    storage.set(SIGNED_OUT_KEY, '1');
    location.reload();
}

/** Whether the start page shows the accounts of this device rather than the form. */
function choosing() {
    if (formWanted || state.stashedDevice || state.pairToken) return false;
    return deviceAccounts().length > 0 && (!!storage.get(SIGNED_OUT_KEY) || !storage.get(DEVICE_KEY));
}

/** The start page's choice (connection.js showLogin): a row per account, its "…" menu, new account, another account. */
export function renderChooser() {
    const wanted = sessionGet(LOGIN_FOR_KEY);
    sessionRemove(LOGIN_FOR_KEY);
    const pending = wanted && deviceAccounts().find((a) => a.id === wanted);
    if (pending) {
        loginFor(pending);
        return;
    }
    const show = choosing();
    el.loginChoose.hidden = !show;
    el.loginForm.classList.toggle('choosing', show);
    el.loginChooseBack.hidden = show || !formWanted || !deviceAccounts().length;
    if (!show) return;
    el.loginIntro.textContent = '';
    const list = deviceAccounts();
    el.loginAccounts.replaceChildren(...list.map((a) => {
        const li = node('li');
        const pick = node('button', 'login-pick');
        pick.type = 'button';
        pick.dataset.account = a.id;
        pick.append(node('strong', '', a.name || 'Main'), node('span', '', a.device ? (a.admin ? t('accounts.admin') : '') : t('login.choosePassword')));
        pick.addEventListener('click', () => pickAccount(a));
        const more = node('button', 'login-more');
        more.type = 'button';
        more.title = t('login.chooseMore');
        more.setAttribute('aria-label', t('login.chooseMore'));
        more.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>';
        const menu = node('div', 'menu login-account-menu');
        menu.hidden = true;
        const forget = node('button', 'danger');
        forget.type = 'button';
        forget.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.delete}</svg>`;
        forget.appendChild(node('span', '', t('login.forget')));
        forget.addEventListener('click', () => void forgetOnDevice(a));
        menu.appendChild(forget);
        more.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const open = menu.hidden;
            closeChooserMenus();
            menu.hidden = !open;
        });
        li.append(pick, more, menu);
        return li;
    }));
}

export function closeChooserMenus() {
    for (const m of el.loginAccounts.querySelectorAll('.login-account-menu')) /** @type {HTMLElement} */ (m).hidden = true;
}

/** @param {{ id: string, name: string, device: string }} a */
function pickAccount(a) {
    if (!a.device) {
        loginFor(a);
        return;
    }
    storage.remove(SIGNED_OUT_KEY);
    storage.set(DEVICE_KEY, a.device);
    location.reload();
}

/**
 * The form for one account whose key expired, its name filled in (main: the relay's password, no name).
 * @param {{ id: string, name: string }} a
 */
function loginFor(a) {
    formWanted = true;
    renderChooser();
    el.loginIntro.textContent = t('login.chooseExpired', { name: a.name || 'Main' });
    chooseMethod('password');
    if (a.id !== 'main') showAccountField();
    el.loginAccount.value = a.id === 'main' ? '' : a.name;
    el.loginToken.focus();
}

/** "Sign in to another account": the form as it always was. */
export function showLoginForm() {
    formWanted = true;
    el.loginAccount.value = '';
    renderChooser();
    el.loginIntro.textContent = '';
    focusMethod();
}

/** "Back to the accounts" below the form. */
export function backToChooser() {
    formWanted = false;
    el.loginError.hidden = true;
    renderChooser();
}

/**
 * "Forget account" in a row's menu: the entry and its key leave this device. The key stays valid on the relay until it
 * expires there; signing it out would need a connection with it.
 * @param {{ id: string, name: string, device: string }} a
 */
async function forgetOnDevice(a) {
    closeChooserMenus();
    if (!(await confirmDialog(t('accounts.forgetConfirm', { name: a.name || 'Main' })))) return;
    const rest = deviceAccounts().filter((x) => x.id !== a.id);
    save(rest);
    dropListCache(a.device);
    dropKeptOf(a.device);
    if (a.device && a.device === storage.get(DEVICE_KEY)) storage.remove(DEVICE_KEY);
    if (!rest.length) {
        storage.remove(SIGNED_OUT_KEY);
        showLoginForm();
        return;
    }
    renderChooser();
}

/** A new account of this relay, this device signed in to it at once; only an admin may create one. */
export function newAccount() {
    askText({
        title: t('login.newTitle'), hint: t('login.newHint'), submit: t('login.newButton'), maxLength: 60,
        done: (name) => {
            if (state.signedIn && state.account && state.account.admin) createForThisDevice(name);
        },
    });
}

/** The invitation of the account being created goes to this device, not on display (receiveInvite). */
let selfInvite = false;

/** @param {string} name */
function createForThisDevice(name) {
    selfInvite = true;
    send({ type: 'account_create', name, admin: false });
}

/** The account a bot proposed on a card (create_account), until the relay answers. @type {((r: { id: string } | { error: string }) => void) | null} */
let cardAccount = null;

/**
 * "Apply" on the card of create_account: this device makes the account, with its own right as an admin.
 * @param {{ name: string, reach?: string, machines?: string[] }} account
 * @param {(r: { id: string } | { error: string }) => void} done
 */
export function createForCard(account, done) {
    if (!state.account?.admin) return done({ error: t('accounts.cardNoAdmin') });
    if (cardAccount) return done({ error: t('accounts.cardNoAnswer') });
    const timer = window.setTimeout(() => cardAccount?.({ error: t('accounts.cardNoAnswer') }), 15_000);
    cardAccount = (r) => {
        clearTimeout(timer);
        cardAccount = null;
        if ('error' in r) toast(r.error);
        done(r);
    };
    send({ type: 'account_create', name: account.name, admin: false, ...(account.reach ? { reach: account.reach } : {}), ...(account.machines ? { machines: account.machines } : {}) });
}

/**
 * "Apply" on that card as the answer to the backend: with the new account's id, or refused with the relay's reason.
 * @param {{ id: string, account: { name: string, reach?: string, machines?: string[] } }} a
 * @param {(frame: object) => void} answer
 */
export function applyAccountCard(a, answer) {
    createForCard(a.account, (r) => answer({ type: 'approval_reply', id: a.id, ...('id' in r ? { allow: true, answers: { account: r.id } } : { allow: false, message: r.error }) }));
}

/** The change of this account a bot proposed on a card (set_account), until the relay answers. @type {{ change: { name?: string, avatar?: string }, done: (error?: string) => void } | null} */
let cardChange = null;

/**
 * "Apply" on the card of set_account: this device changes the account it is signed in to, never another one, and
 * answers the backend once the relay has it.
 * @param {{ id: string, accountChange: { id: string, name?: string, avatar?: string } }} a
 * @param {(frame: object) => void} answer
 */
export function applyAccountChange(a, answer) {
    const { id, name, avatar } = a.accountChange;
    const done = (/** @type {string | undefined} */ error) => {
        clearTimeout(timer);
        cardChange = null;
        if (error) toast(error);
        answer({ type: 'approval_reply', id: a.id, ...(error ? { allow: false, message: error } : { allow: true, answers: { account: id } }) });
    };
    /** @type {number | undefined} */
    let timer;
    if (id !== state.account?.id) return done(t('accounts.cardOtherAccount'));
    if (cardChange) cardChange.done(t('accounts.cardChangeNoAnswer'));
    timer = window.setTimeout(() => done(t('accounts.cardChangeNoAnswer')), 15_000);
    cardChange = { change: { ...(name ? { name } : {}), ...(avatar === undefined ? {} : { avatar }) }, done };
    send({ type: 'account_update', id, ...(name ? { name } : {}), ...(avatar === undefined ? {} : { avatar: avatar || null }) });
}

/** The relay refused an account_update: whether it was the one of that card. @param {string} message */
export function cardChangeFailed(message) {
    if (!cardChange) return false;
    cardChange.done(message);
    return true;
}

/**
 * A refused account_create of createForThisDevice: a toast, since the settings' error line may not be in sight.
 * @param {string} message
 */
export function newAccountFailed(message) {
    if (cardAccount) {
        cardAccount({ error: message });
        return true;
    }
    if (!selfInvite) return false;
    selfInvite = false;
    toast(message);
    return true;
}

/**
 * Sign in to one more account (name and password, or its invitation link); the current one stays signed in. Its key
 * stays stored and is only skipped meanwhile, so going back, a reload or closing the app all end up in it again.
 */
export function addAccount() {
    state.stashedDevice = storage.get(DEVICE_KEY);
    const ws = state.ws;
    state.ws = null;
    state.signedIn = false;
    if (ws) ws.close();
    closeSettings();
    showLogin();
    el.loginCancel.hidden = false;
    // An address alone: the account and its password
    chooseMethod('password');
    showAccountField();
}

/** The account field of the login, which stays hidden as long as main is all there is. */
export function showAccountField() {
    el.loginAccount.hidden = false;
    el.loginOtherAccount.hidden = true;
    el.loginAccount.focus();
}

export function cancelAddAccount() {
    location.reload();
}

// ---------------------------------------------------------------- "Add": any link, or an address

/**
 * What the user was given: an invitation into another account of this relay, a pairing link of another relay, a setup
 * link for this computer, or just an address. The link decides; an address alone asks for account and password.
 * @param {string} text
 */
async function takeAny(text) {
    if (takeSetupLink(text)) {
        closeSettingsDialog();
        return;
    }
    const link = parsePairingLink(text);
    if (!link) {
        accountError(t('login.relayInvalid'));
        return;
    }
    // The form sits in the settings dialog: out of the way before the login or the other relay's page
    closeSettingsDialog();
    // The code on a new device's sign-in (`#approve=…`): that device joins this account, this one stays signed in.
    // Taken as an address it would have sent this device to the sign-in of another account.
    if (link.params.get('approve')) {
        if (link.address !== ownRelayAddress() || !takeApproval(link.params)) accountError(t('qr.otherRelay'));
        else startApproval();
        return;
    }
    if (link.address !== ownRelayAddress()) {
        goToRelay(text);
        return;
    }
    if (!link.params.get('pair')) {
        addAccount();
        return;
    }
    // An invitation into another account of this relay: the token signs in, the account so far stays (credentials())
    closeSettings();
    await adoptPairingLink(link.params);
    if (state.ws) state.ws.close(); else connect();
}

/** "Add account": the page with the ways in (a link or address, a scanned code; for an admin also a new person on this relay). */
export function joinAny() {
    accountError('');
    showNewAccountForm(true);
}

/** The link field of the form. */
export function redeemLink() {
    const text = el.accountsLink.value.trim();
    if (!text) {
        el.accountsLink.focus();
        return;
    }
    el.accountsLink.value = '';
    void takeAny(text);
}

export async function scanAny() {
    accountError('');
    const text = await scanQrCode(t('accounts.scanHint'));
    if (text) await takeAny(text);
}

// ---------------------------------------------------------------- The one list: relays, and the accounts on them

/** What the relay last answered to "accounts": all of them for an admin, otherwise the own one; [] before or without accounts. */
let relayAccounts = [];

/** The relay's accounts as last listed (the person's panel takes its account's settings from them). */
export const listedAccounts = () => relayAccounts;

/**
 * Rows grouped by relay: a head per relay, then its accounts. On the page's own relay every account this device is
 * signed in to or the relay listed (an admin sees them all), elsewhere only the accounts of this device. The browser's
 * page belongs to its relay; other relays are links there.
 */
function accountRows() {
    const device = storage.get(DEVICE_KEY);
    const current = state.account ? state.account.id : 'main';
    const admin = !!state.account && state.account.admin;
    // The browser's page keeps its own relay in the list too, so the links of other relays have something to sit next to
    const here = relayEntry(ownRelayAddress());
    const relays = deviceRelays();
    const rows = [];
    const head = (r) => rows.push({ head: true, relay: r, current: isCurrentRelay(r) });
    head(here);
    const signedIn = new Map(deviceAccounts().map((a) => [a.id, a]));
    const known = new Map(relayAccounts.map((a) => [a.id, a]));
    // A relay without accounts answers nothing: the device key alone, as main
    if (!signedIn.size && !known.size) signedIn.set('main', { id: 'main', name: state.account ? state.account.name : 'Main', admin: true, device });
    // The sign-ins of this device first, in their order, then the rest the relay lists
    for (const id of new Set([...signedIn.keys(), ...known.keys()])) {
        const a = known.get(id) || signedIn.get(id);
        const d = signedIn.get(id);
        rows.push({
            head: false, relay: here, own: true, id, name: a.name, admin: !!a.admin, created: known.get(id)?.created, reach: known.get(id)?.reach,
            setupBy: known.get(id)?.setupBy, machines: known.get(id)?.machines, avatar: known.get(id)?.avatar,
            signedIn: !!d, current: !!d && !!d.device && d.device === device, manageable: admin && id !== current && id !== 'main',
        });
    }
    for (const r of relays) {
        if (isCurrentRelay(r)) continue;
        head(r);
        // In the browser the other relays are links, nothing of their accounts is stored here
        if (bundled) for (const a of accountsOf(r)) rows.push({ head: false, relay: r, own: false, id: a.id, name: a.name, admin: !!a.admin, signedIn: true, current: false, manageable: false });
    }
    return rows;
}

/** The list with its buttons, the switch for the shared list below it. */
export function renderAccountList() {
    const rows = accountRows();
    const several = deviceRelays().length > 1;
    el.settingsAllAccountsField.hidden = rows.filter((r) => !r.head && r.signedIn).length < 2;
    el.settingsAllAccounts.checked = showAllAccounts();
    el.accountsList.replaceChildren();
    for (const r of rows) {
        const li = node('li', r.head ? 'relay-head' : r.current ? 'current-device' : '');
        const text = node('div', 'd-text');
        const actions = node('div', 'account-actions');
        const button = (label, cls, run) => {
            const b = node('button', `btn small${cls}`, label);
            b.type = 'button';
            b.addEventListener('click', run);
            actions.appendChild(b);
        };
        if (r.head) {
            text.append(node('strong', '', r.relay.name), node('span', '', r.relay.url));
            if (!r.current && !bundled) button(t('relays.open'), '', () => switchRelay(r.relay.url));
            if (several || !bundled) button(t('relays.rename'), '', () => renameRelay(r.relay.url));
            if (!r.current) button(t('relays.remove'), ' danger', () => void removeRelay(r.relay.url));
        } else {
            // The picture, or the initials as everywhere else
            const av = node('div', 'avatar account-row-avatar');
            fillAvatar(av, { name: r.name, avatar: r.avatar }, r.id);
            li.appendChild(av);
            const name = node('strong', '', r.name);
            if (r.admin && r.own) name.appendChild(node('span', 'tag', t('accounts.admin')));
            if (!r.admin && r.own && r.reach === 'admins') name.appendChild(node('span', 'tag', t('accounts.customer')));
            if (!r.admin && r.own && r.reach === 'listed') name.appendChild(node('span', 'tag', t('accounts.listed')));
            if (r.own && r.setupBy) name.appendChild(node('span', 'tag', t('accounts.setUpTag')));
            if (r.current) name.appendChild(node('span', 'tag', t('accounts.current')));
            const sub = r.id === 'main' ? t('accounts.mainAccount')
                : r.created ? t('accounts.created', { date: new Date(r.created).toLocaleDateString(locale()) }) : '';
            text.append(name, node('span', '', [sub, r.signedIn || r.current ? '' : t('accounts.notHere')].filter(Boolean).join(' · ')));
            // The way in (switch, or the invitation when not signed in here, as a link or by scanning the person's code)
            // and the settings of the account ("Edit": name, admin, reach, delete and the bots on the person's own
            // computer, setups.js)
            const gone = deleting.has(r.id);
            if (!gone && !r.current && r.signedIn) button(t('relays.switch'), '', () => (r.own ? switchAccount(r.id) : openOtherChat(r.relay, r.id)));
            // An account with a setup is invited by its setup link: it runs on the person's computer only
            if (!gone && r.manageable && !r.signedIn) button(t('accounts.invite'), '', () => {
                accountError('');
                if (hasSetup(r.id) || needsSetup(r)) inviteWithSetup(r);
                else send({ type: 'account_invite', id: r.id });
            });
            if (!gone && r.manageable && !r.signedIn && r.own && canScanQr()) button(t('accounts.scanInvite'), '', () => void scanForAccount(r));
            // The own account: its name, and its password unless it is main (that one is the relay's setup)
            if (r.current && state.account) button(t('accounts.edit'), '', () => openOwnAccount());
            // Deleted, the relay has not confirmed it yet: no buttons, the row says so (#105)
            if (gone) {
                li.classList.add('account-deleting');
                text.lastElementChild.textContent = t('accounts.deleting');
            } else if (r.manageable) button(t('accounts.edit'), '', () => {
                const account = relayAccounts.find((a) => a.id === r.id);
                const forget = !r.current && r.signedIn && r.own ? () => forgetAccount(r.id) : undefined;
                // Signed in here, but the relay no longer lists it: say so instead of doing nothing (#105)
                if (!account) void confirmDialog(t('accounts.notAtRelay', { name: r.name })).then((ok) => { if (ok && forget) forget(); });
                else openSetup(account, relayAccounts, state.account ? state.account.id : 'main', { forget, deleting: () => markDeleting(r.id) });
            });
            // "Remove" forgets the sign-in on this device (for an account managed here it sits in "Edit"). The current
            // sign-in has none: signing out is at the bottom of the settings.
            else if (!r.current && r.signedIn && r.own) button(t('relays.remove'), ' danger', async () => { if (await confirmDialog(t('accounts.forgetConfirm', { name: r.name }))) forgetAccount(r.id); });
        }
        li.append(text, actions);
        el.accountsList.appendChild(li);
    }
}

// ---------------------------------------------------------------- Switching in the sidebar

/** The relay's and the account's name after "OpenFolk"; only when there is more than one relay or more than main to tell apart. */
export function renderAccountSwitch() {
    const current = state.account;
    const relay = currentRelayName();
    // With accounts on the relay always: the brand's menu is where one switches (signing out is at the bottom of the settings)
    const name = [relay, current ? current.name : ''].filter(Boolean).join(' · ');
    el.brandAccount.hidden = !name;
    el.brandAccount.textContent = name;
    el.brand.title = name ? t(relay ? 'relays.switchTitle' : 'accounts.switchTitle', { name }) : t('accounts.title');
}

/**
 * The same rows as the list in the settings, what "+ New" starts, and "Accounts …" to get to the settings.
 * @param {HTMLElement[]} [starters] the entries of the "+" menu (start.js newEntries)
 */
export function openAccountMenu(starters = []) {
    const device = storage.get(DEVICE_KEY);
    const entries = deviceAccounts().map((a) => {
        const current = !!a.device && a.device === device;
        const b = menuButton(current ? 'check' : 'person', a.device ? a.name : `${a.name} · ${t('login.choosePassword')}`, current ? 'current' : undefined);
        b.dataset.account = a.id;
        return b;
    });
    // The other relays below the accounts of this one: a tap loads the page for that relay
    for (const r of otherRelays()) {
        const b = menuButton('monitor', r.name);
        b.dataset.relay = r.url;
        entries.push(b);
    }
    const manage = menuButton('sliders', t('accounts.menu'));
    manage.dataset.accountAction = 'manage';
    const extra = [];
    if (state.account && state.account.admin) {
        const add = menuButton('add', t('login.newTitle'));
        add.dataset.accountAction = 'new';
        extra.push(add);
    }
    // One more device for this account: show a code, scan the new device's code or send a link (settings-devices)
    if (state.signedIn) {
        const pairEntry = menuButton('add', t('accounts.pairTitle'));
        pairEntry.dataset.accountAction = 'device';
        extra.push(pairEntry);
    }
    // On and off from here once something is chosen in Setup
    if (presentationReady()) {
        const b = menuButton('monitor', t(presenting() ? 'presentation.end' : 'presentation.start'));
        b.dataset.accountAction = 'presentation';
        extra.push(b);
    }
    const groups = [entries, starters, [...extra, manage], desktopEntries()].filter((g) => g.length);
    el.accountMenu.replaceChildren(...groups.flatMap((g, i) => (i ? [menuLine(), ...g] : g)));
    el.accountMenu.hidden = false;
}

/** The line between two groups of the logo's menu. */
function menuLine() {
    const line = node('div', 'menu-sep');
    line.setAttribute('role', 'separator');
    return line;
}

/** The desktop app's update as it last reported it, for the logo's menu; null until it has answered. */
let appUpdate = /** @type {import('./platform.js').DesktopUpdate | null} */ (null);
if (desktopUpdates) {
    desktopUpdates.changes((s) => { appUpdate = s; });
    void desktopUpdates.state().then((s) => { if (s) appUpdate = s; });
}

/**
 * Below a line, in the desktop app only (wish of the user, 2026-12-10): "New window" and the app's update, "Check
 * for updates" or, once a version is downloaded, "Restart and update".
 */
function desktopEntries() {
    const items = [];
    if (desktopNewWindow) {
        const b = menuButton('windowNew', t('desktop.newWindow'));
        b.dataset.accountAction = 'window';
        items.push(b);
    }
    const s = appUpdate;
    if (desktopUpdates && (!s || s.supported)) {
        const ready = s?.phase === 'ready';
        const busy = s?.phase === 'checking' || s?.phase === 'downloading';
        const b = menuButton(ready ? 'restart' : 'download', ready ? t('desktop.updateRestart', { version: s.version }) : busy ? t(s.phase === 'checking' ? 'about.updateChecking' : 'about.updateDownloading', { version: s.version }) : t('about.updateCheck'));
        b.dataset.accountAction = ready ? 'update-restart' : 'update-check';
        b.disabled = busy;
        items.push(b);
    }
    return items;
}

/** An entry of desktopEntries chosen; false when the action is none of them. */
export function desktopMenuAction(/** @type {string | undefined} */ action) {
    if (action === 'window' && desktopNewWindow) desktopNewWindow();
    else if (action === 'update-restart' && desktopUpdates) desktopUpdates.restart();
    else if (action === 'update-check' && desktopUpdates) {
        toast(t('about.updateChecking'));
        void desktopUpdates.check().then((s) => {
            if (!s) return;
            appUpdate = s;
            const line = {
                none: t('about.updateNone', { version: s.current }),
                downloading: t('about.updateDownloading', { version: s.version }),
                ready: t('about.updateReady', { version: s.version }),
                failed: t('about.updateFailed', { reason: s.message }),
            }[s.phase];
            if (s.phase === 'ready') toast(line, 8000, { label: t('about.updateRestart'), run: () => desktopUpdates.restart() });
            else if (line) toast(line, s.phase === 'failed' ? 6000 : 3500);
        });
    } else return false;
    return true;
}

// ---------------------------------------------------------------- Managing (the accounts block of the settings)

/** The token of the invitation being made: the link a backend sends back must carry it. */
let pendingInvite = null;

export function openAccounts() {
    openSettingsAt(el.settingsAccounts);
}

/** The accounts block, its fields emptied and the list fresh from the relay (relays without accounts know no account frames). */
export function loadAccounts() {
    el.accountsError.hidden = true;
    el.inviteBox.hidden = true;
    el.inviteBox.replaceChildren();
    el.accountsPassword.value = '';
    el.accountsNewName.value = '';
    el.accountsNewAdmin.checked = false;
    el.accountsNewCustomer.checked = false;
    el.accountsLink.value = '';
    showNewAccountForm(false);
    el.accountsOwnName.value = state.account ? state.account.name : '';
    el.settingsSignOut.hidden = !state.account;
    renderSignedIn();
    relayAccounts = [];
    showCustomerChoice();
    renderAccountList();
    if (state.account) send({ type: 'accounts' });
    // The setups decide what an invitation is (inviteWithSetup)
    if (state.account?.admin) send({ type: 'setups' });
}

/** Above "Sign out": which account this device is signed in to, and on which relay when there are several. */
function renderSignedIn() {
    if (!state.account) return;
    const relay = currentRelayName();
    el.settingsSignedIn.textContent = relay
        ? t('accounts.signedInAt', { name: state.account.name, relay })
        : t('accounts.signedIn', { name: state.account.name });
}

/**
 * The relay's answer "accounts": all of them for an admin, otherwise the own one.
 * @param {{ id: string, name: string, admin: boolean, created: string, reach?: string, setupBy?: string, avatar?: string, handle?: string, demo?: boolean }[]} list
 * @param {string} current
 */
export function renderAccounts(list, current) {
    const own = list.find((a) => a.id === current);
    if (own) {
        // setupBy: the account runs on its own computer only (a setup link), which the empty list then speaks of
        // avatar: the own picture, shown wherever "you" appear (team map, missions, tasks), like a bot's
        const pictureBefore = state.account?.avatar || '';
        state.account = { id: own.id, name: own.name, admin: own.admin, ...(own.setupBy ? { setupBy: own.setupBy } : {}), ...(own.avatar ? { avatar: own.avatar } : {}) };
        if ((own.avatar || '') !== pictureBefore) document.dispatchEvent(new CustomEvent('own-picture'));
        // The name may have changed: also in the list of this device's accounts
        save(deviceAccounts().map((a) => (a.id === own.id ? { ...a, name: own.name, admin: own.admin } : a)));
        renderAccountSwitch();
        if (document.activeElement !== el.accountsOwnName) el.accountsOwnName.value = own.name;
        // a list asked for before the change does not have it yet
        const c = cardChange?.change;
        if (c && (c.name === undefined || c.name === own.name) && (c.avatar === undefined || c.avatar === (own.avatar || ''))) cardChange?.done();
    }
    el.settingsSignOut.hidden = false;
    renderSignedIn();
    // A deletion the relay has carried out: the sign-in stored on this device goes too, so the row and the entry in
    // the account menu go at once, not only when that account's connection closes (#105)
    for (const id of deleting) {
        if (list.some((a) => a.id === id)) continue;
        deleting.delete(id);
        if (deviceAccounts().some((a) => a.id === id)) forgetAccount(id);
    }
    relayAccounts = list;
    // a relay that names the user names knows chats across relays: its settings, and this account's name at the mailbox (relay-chats.js)
    if (own?.handle) send({ type: 'federation' });
    if (own?.handle && document.activeElement !== el.accountsOwnHandle) el.accountsOwnHandle.value = own.handle;
    showHandle(own);
    showCustomerChoice();
    renderAccountList();
    setupAccountsChanged(list);
    renderPersonSide();
}

/**
 * "Customer" only on a relay that names the reach: one from before person chats drops it silently, and after its
 * update the account would reach everyone.
 */
function showCustomerChoice() {
    const known = relayAccounts.some((a) => a.reach !== undefined);
    /** @type {HTMLElement} */ (el.accountsNewCustomer.closest('label')).hidden = !known;
    if (!known) el.accountsNewCustomer.checked = false;
}

/** @param {string} message */
export function accountError(message) {
    el.accountsError.textContent = message;
    el.accountsError.hidden = !message;
    // A dialog over the settings covers the error line
    if (message && !el.settingsDialog.hidden) toast(message, 5000);
}

/**
 * Under the own user name: the address people on other relays write to, and what changing it means for them.
 * @param {{ handle?: string, demo?: boolean } | undefined} own
 */
function showHandle(own) {
    el.accountsHandleField.hidden = !own?.handle;
    el.accountsOwnHandle.readOnly = !!own?.demo;
    const address = own?.handle ? addressWith(own.handle) : '';
    el.accountsHandleHint.hidden = !address;
    el.accountsHandleHint.textContent = address ? t('accounts.addressLine', { address }) : '';
}

/**
 * The address a user name makes on this relay, or '' if it makes none. An address at the mailbox has a name of its own,
 * so its domain says nothing about this one. @param {string} handle
 */
export function addressWith(handle) {
    const own = state.myAddress && !atMailbox(state.myAddress.address) ? hostOf(state.myAddress.address) : '';
    const domain = own || (state.myAddress && (state.federation?.domain || state.federation?.host)) || '';
    return domain ? `${handle}@${domain}` : '';
}

/** What is typed into a user name field, as the relay takes it (shared/address.ts isHandle), or '' if it is none. @param {string} text */
export function handleTyped(text) {
    const h = text.trim().toLowerCase();
    return /^[a-z0-9](?:[a-z0-9._-]{0,30}[a-z0-9])?$/.test(h) ? h : '';
}

function openOwnAccount() {
    if (!state.account) return;
    accountError('');
    // A demo account of the stores' reviewers keeps its name and password (the relay refuses changes)
    const demo = !!relayAccounts.find((a) => a.id === state.account.id)?.demo;
    el.accountsOwnName.value = state.account.name;
    el.accountsOwnName.readOnly = demo;
    el.accountsPassword.value = '';
    el.accountsPasswordField.hidden = state.account.id === 'main' || demo;
    // 'main' owns the relay and cannot go; everyone else deletes their own account here
    el.accountsDeleteOwnRow.hidden = state.account.id === 'main';
    el.accountsDeleteOwnHint.hidden = state.account.id === 'main';
    // The own picture: every account sets its own (the relay's list carries it)
    const own = relayAccounts.find((a) => a.id === state.account.id) || { ...state.account };
    el.accountsOwnHandle.value = own.handle || '';
    showHandle(own);
    el.accountsOwnAvatar.replaceChildren(accountAvatarField(own));
    openSettingsDialog(t('setup.title', { name: state.account.name }), el.accountsOwn, true);
    focusFirst(el.accountsOwnName);
}

export function saveOwnAccount() {
    if (!state.account) return;
    accountError('');
    const name = el.accountsOwnName.value.trim();
    const password = el.accountsPassword.value;
    if (password && password.length < MIN_PASSWORD) {
        accountError(t('accounts.passwordShort', { count: MIN_PASSWORD }));
        return;
    }
    if (!name) el.accountsOwnName.value = state.account.name;
    const change = {};
    if (name && name !== state.account.name) change.name = name;
    if (password && state.account.id !== 'main') change.password = password;
    const handleNow = relayAccounts.find((a) => a.id === state.account.id)?.handle;
    if (handleNow) {
        const typed = el.accountsOwnHandle.value.trim();
        const handle = handleTyped(typed);
        if (!typed) el.accountsOwnHandle.value = handleNow;
        else if (!handle) {
            accountError(t('accounts.handleInvalid'));
            return;
        } else if (handle !== handleNow) change.handle = handle;
    }
    if (!Object.keys(change).length) return;
    send({ type: 'account_update', id: state.account.id, ...change });
    el.accountsPassword.value = '';
}

/** Deletes the signed-in account after asking twice; the relay closes its connections, and the app goes to the next account or the sign-in. */
export async function deleteOwnAccount() {
    const a = state.account;
    if (!a || a.id === 'main') return;
    if (!(await confirmDialog(t('accounts.deleteOwnConfirm', { name: a.name })))) return;
    if (!(await confirmDialog(t('accounts.deleteOwnFinal')))) return;
    accountError('');
    send({ type: 'account_delete', id: a.id });
}

/** The admin's form behind "Add" (a link to redeem, a new person) in the settings dialog; an invitation on display goes away with it. */
export function showNewAccountForm(on) {
    if (!on) {
        closeSettingsDialog(el.accountsNewForm);
        return;
    }
    el.inviteBox.hidden = true;
    el.inviteBox.replaceChildren();
    const admin = !!state.account && state.account.admin;
    el.accountsNewPerson.hidden = !admin;
    el.accountsScan.hidden = !canScanQr();
    // On which machines the new account runs: none until the admin ticks some, so access is given on purpose (#133)
    newMachines = admin ? machinePicker([], () => undefined) : null;
    el.accountsNewMachines.replaceChildren(...(newMachines ? [node('h4', '', t('machines.pickTitle')), node('p', 'hint explain', t('machines.pickHintNew')), newMachines.box] : []));
    openSettingsDialog(t('accounts.joinTitle'), el.accountsNewForm, true);
    focusFirst(admin ? el.accountsNewName : el.accountsLink);
}

export function createAccount() {
    accountError('');
    const name = el.accountsNewName.value.trim();
    if (!name) {
        el.accountsNewName.focus();
        return;
    }
    el.accountsCreate.disabled = true;
    const machines = newMachines?.value();
    send({ type: 'account_create', name, admin: el.accountsNewAdmin.checked, ...(el.accountsNewCustomer.checked ? { reach: 'admins' } : {}), ...(machines ? { machines } : {}) });
}

/**
 * "account_created" and "account_invite": a backend wraps the token with the end-to-end key and the QR code (the key
 * never leaves the backends and paired devices, this page cannot export it).
 * @param {{ type: string, account: { id: string, name: string }, pair: { token: string, expiresAt: string } }} f
 */
export function receiveAccountCreated(f) {
    if (f.type === 'account_created' && cardAccount) {
        toast(t('accounts.createdToast', { name: f.account.name }));
        send({ type: 'accounts' });
        cardAccount({ id: f.account.id });
        return;
    }
    el.accountsCreate.disabled = false;
    el.accountsNewName.value = '';
    el.accountsNewAdmin.checked = false;
    el.accountsNewCustomer.checked = false;
    showNewAccountForm(false);
    // Created for someone else: only the list; the invitation link is made from the account's row when it is needed
    // (a setup link replaces it for a person set up on their own computer)
    if (f.type === 'account_created' && !selfInvite) {
        toast(t('accounts.createdToast', { name: f.account.name }));
        send({ type: 'accounts' });
        return;
    }
    pendingInvite = { token: f.pair.token, name: f.account.name, self: selfInvite, approval: approvalFor(f.account.id) };
    selfInvite = false;
    send({ type: 'pair_link', token: f.pair.token, expiresAt: f.pair.expiresAt });
}

/**
 * A pairing link from a backend: the invitation, if one is being made. A backend from before accounts ignores the
 * token and sends a link to the main account instead; that one must not go to someone else.
 * @param {{ url: string, expiresAt: string, svg: string, e2e: boolean, machine?: string }} link
 * @returns {boolean} whether it was the invitation
 */
export function receiveInvite(link) {
    if (!pendingInvite) return false;
    const invite = pendingInvite;
    pendingInvite = null;
    if (!link.url.includes(`pair=${invite.token}`)) {
        if (invite.self) toast(t('accounts.inviteOld', { machine: upper(link.machine || '') }));
        else accountError(t('accounts.inviteOld', { machine: upper(link.machine || '') }));
        return true;
    }
    // Asked for by a scanned code in the account's row: sealed for that device instead of shown
    if (invite.approval) {
        approvalLink(link);
        return true;
    }
    // Created for this device: it redeems the invitation itself (with the end-to-end key) and loads in the new account
    if (invite.self) {
        const parsed = parsePairingLink(link.url);
        if (parsed && parsed.params.get('pair')) void adoptPairingLink(parsed.params).then(connect);
        return true;
    }
    renderPairLink(link, el.inviteBox, t('accounts.inviteHint', { name: invite.name, until: clockTime(link.expiresAt) }));
    openSettingsDialog(t('accounts.inviteTitle', { name: invite.name }), el.inviteBox);
    send({ type: 'accounts' });
    return true;
}
