// @ts-check
/**
 * The marketplace's service as the machines see it (local/src/market.ts): which agents there are, what the account may
 * hire, codes and bookings. market.js draws the page; without an open marketplace it shows its examples instead.
 * Codes and bookings belong to the key of one machine, so everything goes to the machine that has one already.
 * The iOS and Android apps sell nothing and link to no checkout: they only say that booking is done on the PC.
 */
import { node, sortMachines, state, toast } from './core.js';
import { i18n, t } from './i18n.js';
import { send } from './e2e.js';
import { alertDialog } from './dialogs.js';
import { openChat } from './chat.js';
import { redrawMarket } from './market.js';
import { showStagedPreview } from './packages.js';
import { isNative } from './platform.js';

/** @typedef {import('../../shared/protocol.ts').MarketAgent} MarketAgent */
/** @typedef {import('../../shared/protocol.ts').MarketView} MarketView */

/** The last view of each machine that had one. @type {Map<string, MarketView>} */
const views = new Map();
/** What is on its way: '' or 'redeem', 'hire:<slug>', 'buy:<slug>'. */
let busy = '';
let code = '';
let codeError = '';
/** The checkout waiting to be opened. @type {{ agent: string, url: string } | null} */
let pay = null;
/** The checkout was opened: coming back to the app asks again. */
let away = false;

const machines = () => sortMachines(state.online.filter((m) => state.backendPerMachine[m]?.market));

/** The machine the marketplace is used on, with its view: one with the account's key first, then one where it is open. */
function current() {
    const all = machines().flatMap((m) => (views.has(m) ? [{ machine: m, view: /** @type {MarketView} */ (views.get(m)) }] : []));
    return all.find((x) => x.view.member) || all.find((x) => x.view.state === 'open') || all[0] || null;
}

export function askMarket(refresh = false) {
    for (const m of machines()) send({ type: 'market', ...(refresh ? { refresh: true } : {}) }, m);
}

/** The agents to hire, null while the marketplace is closed or cannot be reached. @returns {MarketAgent[] | null} */
export function marketAgents() {
    const c = current();
    return c && c.view.state === 'open' ? c.view.agents : null;
}

export function receiveMarket(f) {
    if (f.ok && f.view) views.set(f.machine, f.view);
    // out of reach: the examples, not what was there an hour ago
    else views.delete(f.machine);
    if (pay && marketAgents()?.find((a) => a.slug === pay?.agent)?.access.granted) {
        pay = null;
        away = false;
    }
    redrawMarket();
}

export function receiveMarketRedeemed(f) {
    if (busy === 'redeem') busy = '';
    codeError = f.ok ? '' : f.message || t('editor.noAnswer');
    if (f.ok) {
        code = '';
        toast(t('market.redeemed', { group: f.group }), 5000);
    }
    redrawMarket();
}

export function receiveMarketCheckout(f) {
    if (busy !== `buy:${f.agent}`) return;
    busy = '';
    if (f.ok && String(f.url).startsWith('https://')) pay = { agent: f.agent, url: f.url };
    else void alertDialog(f.message || t('editor.noAnswer'));
    redrawMarket();
}

export function receiveMarketStaged(f) {
    if (busy !== `hire:${f.agent}`) return;
    busy = '';
    redrawMarket();
    if (f.ok) showStagedPreview(f.preview, f.machine);
    else void alertDialog([f.message, ...(f.errors || [])].join('\n'));
}

// The payment reaches the service a moment after the user is back: ask at once, and once more
document.addEventListener('visibilitychange', () => {
    if (document.hidden || !away) return;
    askMarket(true);
    setTimeout(() => { if (away) askMarket(true); }, 6000);
});

/** @param {string} cls @param {string} label @param {() => void} onClick */
function button(cls, label, onClick) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls, label));
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
}

/** @param {string} cls @param {string} label @param {string} href */
function outLink(cls, label, href) {
    const a = /** @type {HTMLAnchorElement} */ (node('a', cls, label));
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
}

function start(what, frame) {
    const c = current();
    if (!c || busy) return;
    busy = what;
    send(frame, c.machine);
    redrawMarket();
}

const date = (iso) => new Date(iso).toLocaleDateString(i18n.language, { dateStyle: 'medium' });

/** @param {NonNullable<MarketAgent['price']>} p */
function price(p) {
    const whole = p.amount % 100 === 0;
    return new Intl.NumberFormat(i18n.language, { style: 'currency', currency: p.currency.toUpperCase(), minimumFractionDigits: whole ? 0 : 2 }).format(p.amount / 100);
}

/** How the account has or gets the agent, one line. @param {MarketAgent} a */
export function accessLine(a) {
    const x = a.access;
    if (x.granted) {
        const by = x.source === 'subscription' ? t('market.booked') : x.group ? t('market.byGroup', { group: x.group }) : t('market.open');
        return x.until ? `${by} · ${t(x.ending ? 'market.endsAt' : 'market.until', { date: date(x.until) })}` : by;
    }
    if (a.price && current()?.view.can.buy) return isNative ? t('market.bookable') : t('market.perMonth', { price: price(a.price) });
    return t('market.codeOnly');
}

/** "Redeem code", wherever the service takes codes, also while the marketplace is closed. */
export function codeForm() {
    const c = current();
    if (!c?.view.can.redeem || !state.manageBots) return [];
    const form = /** @type {HTMLFormElement} */ (node('form', 'market-code'));
    const field = /** @type {HTMLInputElement} */ (node('input'));
    field.type = 'text';
    field.id = 'market-code';
    field.autocomplete = 'off';
    field.spellcheck = false;
    field.maxLength = 60;
    field.placeholder = t('market.codePlaceholder');
    field.setAttribute('aria-label', t('market.code'));
    field.value = code;
    const go = /** @type {HTMLButtonElement} */ (node('button', 'btn', busy === 'redeem' ? t('market.working') : t('market.redeem')));
    go.type = 'submit';
    const able = () => { go.disabled = !!busy || code.trim().length < 4; };
    field.addEventListener('input', () => {
        code = field.value;
        able();
    });
    able();
    form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        codeError = '';
        if (code.trim().length >= 4) start('redeem', { type: 'market_redeem', code: code.trim() });
    });
    form.append(field, go);
    const groups = c.view.groups.length ? [node('p', 'hint', t('market.groups', { groups: c.view.groups.join(', ') }))] : [];
    return [form, ...(codeError ? [node('p', 'error', codeError)] : []), ...groups];
}

/** What can be done with an agent: open the bot, hire, book, or why not. @param {MarketAgent} a */
export function agentActions(a) {
    const c = current();
    if (!c) return [];
    const out = [];
    const web = c.view.web?.startsWith('https://') ? c.view.web : '';
    for (const b of state.bots.filter((x) => x.package?.source === `market:${a.slug}`)) {
        const open = button('btn', t('market.openBot', { name: b.name }), () => openChat(b.id));
        open.dataset.act = 'open';
        out.push(open);
    }
    if (a.access.granted) {
        const hire = button('primary', busy === `hire:${a.slug}` ? t('market.working') : t('market.hire', { name: a.name }), () => start(`hire:${a.slug}`, { type: 'market_preview', agent: a.slug }));
        hire.dataset.act = 'hire';
        hire.disabled = !!busy || !state.manageBots || !!c.view.needsVersion;
        out.push(hire);
        if (c.view.needsVersion) out.push(node('p', 'hint', t('market.needsVersion', { version: c.view.needsVersion })));
    } else if (a.price && c.view.can.buy) {
        if (isNative) out.push(node('p', 'hint', t('market.bookOnPc')));
        else if (pay?.agent === a.slug) {
            const link = outLink('btn primary', t('market.toCheckout'), pay.url);
            link.dataset.act = 'pay';
            link.addEventListener('click', () => { away = true; });
            out.push(link, node('p', 'hint', t('market.afterCheckout')));
        } else {
            const buy = button('primary', busy === `buy:${a.slug}` ? t('market.working') : t('market.book', { price: price(a.price) }),
                () => start(`buy:${a.slug}`, { type: 'market_checkout', agent: a.slug, locale: i18n.language === 'de' ? 'de' : 'en' }));
            buy.dataset.act = 'buy';
            buy.disabled = !!busy || !state.manageBots;
            out.push(buy);
        }
        if (web && !isNative) {
            const legal = node('p', 'hint market-legal');
            legal.append(outLink('', t('market.terms'), `${web}/terms`), ' · ', outLink('', t('market.privacy'), `${web}/privacy`));
            out.push(legal);
        }
    } else out.push(node('p', 'hint', t('market.codeOnlyHint')));
    if (a.access.source === 'subscription' && web && !isNative) out.push(outLink('btn', t('market.manage'), `${web}/account`));
    if (a.access.granted) out.push(node('p', 'hint', accessLine(a)));
    return out;
}
