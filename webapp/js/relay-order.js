/* OpenFolk web app: booking a relay and going back from one. The backend that runs the relay itself orders at the
   relay shop ("relay_order"), the user pays in the shop's checkout in a browser, and the backend picks the relay up
   and claims it by itself; this block shows where the order stands (setup_status.relayOrder) and follows the pairing
   link once it is claimed. "relay_leave" goes back from a claimed relay to the embedded one. */
import { i18n, t } from './i18n.js';
import { node, state } from './core.js';
import { confirmDialog } from './dialogs.js';
import { send, upper } from './e2e.js';
import { bundled } from './platform.js';
import { embeddedMachine, followMove } from './relay-claim.js';
import { goToRelay } from './relays.js';

/** A request on its way to a machine ('order', 'cancel', 'leave'), and the error it came back with. */
let busy = /** @type {{ machine: string, what: string } | null} */ (null);
let failure = /** @type {{ machine: string, message: string } | null} */ (null);
let leaving = '';
/** Machines whose booking this page saw paid: their pairing link may come after the booking is gone already. */
const paidAt = new Set();

const places = new Set();
const rerender = () => { for (const render of places) render(); };

/** @param {string} label @param {string} cls @param {() => void} onClick */
function button(label, cls, onClick) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls, label));
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
}

/** A link that leaves the app (the desktop app hands it to the system browser). @param {string} label @param {string} href @param {string} [cls] */
function outLink(label, href, cls = '') {
    const a = /** @type {HTMLAnchorElement} */ (node('a', cls, label));
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
}

/** The shop's address as the backend sent it: https only, nothing else becomes a link. @param {unknown} url */
function shopBase(url) {
    try {
        const u = new URL(String(url));
        return u.protocol === 'https:' ? u.origin + u.pathname.replace(/\/+$/, '') : '';
    } catch {
        return '';
    }
}

/**
 * "Manage subscription" (the shop's /account, the payment provider's customer portal) and "Cancel contract" (its
 * cancellation page).
 * @param {string} account the shop's /account address
 */
function accountLinks(account) {
    const lang = i18n.language === 'de' ? 'de' : 'en';
    return [outLink(t('relayOrder.manage'), account, 'btn small'),
        outLink(t('relayOrder.cancelContract'), `${account.slice(0, -'/account'.length)}/cancel?lang=${lang}`, 'btn small')];
}

/** @param {string} machine @param {'start' | 'cancel' | 'forget'} action */
function order(machine, action) {
    busy = { machine, what: action };
    failure = null;
    send({ type: 'relay_order', action, ...(action === 'start' ? { locale: i18n.language === 'de' ? 'de' : 'en' } : {}) }, machine);
    rerender();
}

/**
 * The booking: offer, waiting for the payment, being set up, or ended. Null when no machine runs an embedded relay this
 * account may move, or it offers no booking.
 * @param {() => void} onChange renders the place again
 * @returns {HTMLElement | null}
 */
export function relayOrderBlock(onChange) {
    const machine = embeddedMachine();
    const setup = machine ? state.setupPerMachine[machine] : null;
    if (!setup || (!setup.relayShop && !setup.relayOrder && !setup.relayAccountKept)) return null;
    places.add(onChange);
    const box = node('div', 'relay-order');
    const o = setup.relayOrder;
    const waiting = busy?.machine === machine;
    const row = node('div', 'actions left');
    // Back from a booked relay: its subscription runs on until cancelled, so managing it stays here until hidden
    const kept = setup.relayAccountKept ? shopBase(setup.relayAccount) : '';
    if (kept.endsWith('/account')) {
        box.append(node('p', 'hint', t('relayOrder.keptHint')));
        const links = node('div', 'actions left');
        links.append(...accountLinks(kept), button(t('relayOrder.forget'), 'btn small', () => order(machine, 'forget')));
        box.append(links);
    }
    if (!o && !setup.relayShop) {
        // nothing to book here (RELAY_SHOP_URL off): only the subscription above
    } else if (!o) {
        box.append(node('p', 'hint', t('relayOrder.intro', { machine: upper(machine) })));
        box.append(node('p', 'hint', t('relayOrder.price')));
        const shop = shopBase(setup.relayShopUrl);
        if (shop) {
            const lang = i18n.language === 'de' ? 'de' : 'en';
            const legal = node('p', 'hint');
            ['terms', 'withdrawal', 'privacy'].forEach((doc, i) => {
                if (i) legal.append(' · ');
                legal.append(outLink(t(`relayOrder.${doc}`), `${shop}/${doc}?lang=${lang}`));
            });
            box.append(legal);
        }
        const book = button(t('relayOrder.book'), 'primary small', () => order(machine, 'start'));
        book.disabled = waiting;
        row.append(book);
    } else if (o.state === 'pending') {
        box.append(node('p', 'hint', t('relayOrder.pending')));
        // A link, not window.open: opened by the user's own click, no blocker stops it; the desktop app hands it to the
        // system browser
        if (o.checkoutUrl) {
            const pay = /** @type {HTMLAnchorElement} */ (node('a', 'btn primary small', t('relayOrder.pay')));
            pay.href = o.checkoutUrl;
            pay.target = '_blank';
            pay.rel = 'noopener noreferrer';
            row.append(pay);
        }
        const cancel = button(t('relayOrder.cancel'), 'btn small', () => order(machine, 'cancel'));
        cancel.disabled = waiting;
        row.append(cancel);
    } else if (o.state === 'paid' || o.state === 'claiming') {
        box.append(node('p', 'hint', t(o.state === 'paid' ? 'relayOrder.paid' : 'relayOrder.claiming')));
    } else {
        box.append(node('p', 'error', o.state === 'expired' ? t('relayOrder.expired') : o.message || t('relayOrder.failedShort')));
        if (o.state === 'expired') row.append(button(t('relayOrder.again'), 'primary small', () => order(machine, 'start')));
        row.append(button(t('relayOrder.dismiss'), 'btn small', () => order(machine, 'cancel')));
    }
    if (row.childElementCount) box.append(row);
    if (failure?.machine === machine) box.append(node('p', 'error', failure.message));
    return box;
}

/** A new setup_status of a machine: the request it answered is done. */
export function relayOrderState(machine) {
    if (busy?.machine === machine) busy = null;
    const o = state.setupPerMachine[machine]?.relayOrder;
    if (o?.state === 'paid' || o?.state === 'claiming') paidAt.add(machine);
    else if (o) paidAt.delete(machine);
    // an order that moved on makes a refusal of before stale (a refusal after it comes as its own frame)
    if (failure?.machine === machine && state.setupPerMachine[machine]?.relayOrder) failure = null;
    rerender();
}

/** @param {string} machine @param {string} message */
export function relayOrderFailed(machine, message) {
    busy = null;
    failure = { machine, message };
    rerender();
}

/** The machine whose relay was claimed from the app and that may go back to its embedded one; '' if none. */
export function leaveMachine() {
    return state.online.find((m) => state.setupPerMachine[m]?.relayLeave && state.machineSettings[m]) || '';
}

/**
 * "Back to the embedded relay", with what it costs. Null when no machine may go back.
 * @param {() => void} onChange
 * @returns {HTMLElement | null}
 */
export function relayLeaveBlock(onChange) {
    const machine = leaveMachine();
    if (!machine) return null;
    places.add(onChange);
    const box = node('div', 'relay-leave');
    const account = shopBase(state.setupPerMachine[machine]?.relayAccount);
    if (account && account.endsWith('/account')) {
        box.append(node('p', 'hint', t('relayOrder.booked')));
        const links = node('div', 'actions left');
        links.append(...accountLinks(account));
        box.append(links);
    }
    box.append(node('p', 'hint', t('relayLeave.intro', { machine: upper(machine) })));
    const b = button(t('relayLeave.button'), 'btn small', async () => {
        if (!(await confirmDialog(t('relayLeave.confirm', { machine: upper(machine) }), { ok: t('relayLeave.button') }))) return;
        leaving = machine;
        failure = null;
        send({ type: 'relay_leave' }, machine);
        rerender();
    });
    b.disabled = leaving === machine;
    box.append(b);
    if (leaving === machine) box.append(node('p', 'hint', t('relayLeave.moving')));
    if (failure?.machine === machine) box.append(node('p', 'error', failure.message));
    return box;
}

/**
 * The backend is back at its embedded relay: the link signs this device in there. Only a link to this computer: the
 * embedded relay listens on 127.0.0.1, and nothing else may take the page away.
 * @param {string} machine
 * @param {string} url
 */
export function relayLeft(machine, url) {
    if (leaving !== machine) return;
    let target;
    try {
        target = new URL(url);
    } catch {
        return;
    }
    if (target.protocol !== 'http:' || !/^(127\.0\.0\.1|localhost)$/.test(target.hostname)) return;
    leaving = '';
    rerender();
    setTimeout(() => { if (!bundled || !goToRelay(target.href)) location.assign(target.href); }, 1200);
}

/** @param {string} machine @param {string} message */
export function relayLeaveFailed(machine, message) {
    if (leaving === machine) leaving = '';
    failure = { machine, message };
    rerender();
}

/**
 * The backend claimed the relay it booked: follow the link like after a claim from the form. Only while a booking of
 * that machine was paid, and only to an https address.
 * @param {string} machine
 * @param {string} url
 * @returns {boolean} whether the link was taken
 */
export function bookedRelayClaimed(machine, url) {
    if (!paidAt.has(machine)) return false;
    let target;
    try {
        target = new URL(url);
    } catch {
        return false;
    }
    if (target.protocol !== 'https:') return false;
    paidAt.delete(machine);
    followMove(target);
    return true;
}
