// Setup › AI services › Claude › Change (in the engine's dialog since 2026-12-22, wish of the user): the Claude sign-ins of the signed-in account per machine (local/src/claude-signins.ts,
// decided by the user, 2026-12-17). The own login and further sign-ins of the same person (a token of
// `claude setup-token`), the switch "go on on the next own sign-in at a limit" (off by default) with the note that
// every sign-in must be the person's own, and for an account that is not the machine's owner its own API key with
// its fallback and caps. Tokens and keys go to the machine once and never come back; every change saves at once.
import { locale, t } from './i18n.js';
import { node, state } from './core.js';
import { clockTime, send } from './e2e.js';

/** host → ClaudeSignInsState, from the frame claude_signins. */
export const signInStates = Object.create(null);
/** Hosts whose add form is open. */
const adding = new Set();

/** Asks every machine awake for the account's sign-ins (when Setup opens). */
export function askSignIns() {
    for (const h of state.online) send({ type: 'claude_signins' }, h);
}

/** The frame from a backend. @param {string} host @param {any} s */
export function takeSignIns(host, s) {
    signInStates[host] = s;
    renderSignIns();
}

const save = (host, change) => send({ type: 'claude_signins_save', change }, host);
const pct = (w) => (w && typeof w.utilization === 'number' ? `${Math.round(w.utilization * 100)} %` : '–');
const money = (n) => (n || 0).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** One row: the sign-in, whether it runs, its limit, its windows; a further one can be removed. */
function row(host, x) {
    const li = node('li', 'signin-row' + (x.active ? ' active' : ''));
    li.dataset.signin = x.id;
    const name = x.id === 'main' ? t('signIns.own') : x.label;
    const status = x.limitedUntil ? t('signIns.limited', { time: clockTime(x.limitedUntil * 1000) }) : x.active ? t('signIns.active') : t('signIns.free');
    const text = node('span', 'd-text');
    text.append(node('strong', '', name), node('span', 'settings-hint', status));
    if (x.usage) text.append(node('span', 'settings-hint signin-usage', t('signIns.windows', { five: pct(x.usage.fiveHour), week: pct(x.usage.sevenDay) })));
    li.appendChild(text);
    if (x.id !== 'main') {
        const remove = node('button', 'btn small signin-remove', t('signIns.remove'));
        remove.type = 'button';
        remove.addEventListener('click', () => save(host, { remove: x.id }));
        li.appendChild(remove);
    }
    return li;
}

/** The form for a further sign-in: a name and the token `claude setup-token` printed. */
function addForm(host) {
    const box = node('div', 'settings-form signin-add');
    const name = /** @type {HTMLInputElement} */ (node('input'));
    name.type = 'text';
    name.maxLength = 80;
    name.placeholder = t('signIns.namePlaceholder');
    const token = /** @type {HTMLInputElement} */ (node('input'));
    token.type = 'password';
    token.autocomplete = 'off';
    token.placeholder = t('signIns.tokenPlaceholder');
    const l1 = node('label', '');
    l1.append(node('span', '', t('signIns.name')), name);
    const l2 = node('label', '');
    l2.append(node('span', '', t('signIns.token')), token);
    const how = node('p', 'hint explain', t('signIns.how'));
    const actions = node('div', 'actions left');
    const cancel = node('button', 'btn', t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => { adding.delete(host); renderSignIns(); });
    const ok = node('button', 'primary signin-add-save', t('signIns.add'));
    ok.type = 'button';
    ok.addEventListener('click', () => {
        if (!token.value.trim()) return token.focus();
        save(host, { add: { label: name.value.trim(), token: token.value.trim() } });
        token.value = '';
        adding.delete(host);
        renderSignIns();
    });
    actions.append(cancel, ok);
    box.append(l1, l2, how, actions);
    return box;
}

/** The account's own key (not the machine's owner): stored or not, the fallback, its rule and caps. */
function ownKey(host, k) {
    const box = node('div', 'signin-key');
    box.appendChild(node('h5', '', t('signIns.keyTitle')));
    const keyLabel = node('label', '');
    const key = /** @type {HTMLInputElement} */ (node('input'));
    key.type = 'password';
    key.autocomplete = 'off';
    key.placeholder = t(k.stored ? 'signIns.keyStored' : 'settings.keyEnter');
    key.addEventListener('change', () => { if (key.value.trim()) save(host, { key: { anthropicKey: key.value.trim() } }); key.value = ''; });
    keyLabel.append(node('span', '', t('signIns.key')), key);
    box.appendChild(keyLabel);
    if (k.stored) {
        const remove = node('button', 'btn small signin-key-remove', t('signIns.keyRemove'));
        remove.type = 'button';
        remove.addEventListener('click', () => save(host, { key: { anthropicKey: '', fallback: false } }));
        box.appendChild(remove);
    }
    const on = node('label', 'check');
    const box2 = /** @type {HTMLInputElement} */ (node('input'));
    box2.type = 'checkbox';
    box2.className = 'signin-key-fallback';
    box2.checked = k.fallback;
    box2.disabled = !k.stored;
    box2.addEventListener('change', () => save(host, { key: { fallback: box2.checked } }));
    on.append(box2, node('span', '', t('signIns.keyFallback')));
    box.appendChild(on);
    if (k.fallback) {
        const rule = /** @type {HTMLSelectElement} */ (node('select'));
        for (const [v, key2] of [['limit', 'settings.fallbackLimit'], ['warning', 'settings.fallbackWarning']]) {
            const o = /** @type {HTMLOptionElement} */ (node('option', '', t(key2)));
            o.value = v;
            o.selected = k.rule === v;
            rule.appendChild(o);
        }
        rule.addEventListener('change', () => save(host, { key: { rule: rule.value } }));
        const r = node('label', '');
        r.append(node('span', '', t('settings.fallbackWhen')), rule);
        box.appendChild(r);
        /** @type {[string, string, number][]} */
        const caps = [['budgetDayUsd', 'settings.keyBudget', 10000], ['budgetMonthUsd', 'settings.keyBudgetMonth', 100000]];
        for (const [field, label, max] of caps) {
            const input = /** @type {HTMLInputElement} */ (node('input'));
            input.type = 'number';
            input.min = '0';
            input.max = String(max);
            input.step = '1';
            input.value = String(k[field]);
            input.className = `signin-${field}`;
            input.addEventListener('change', () => {
                const n = Number(input.value);
                if (Number.isInteger(n) && n >= 0 && n <= max) save(host, { key: { [field]: n } });
                else input.value = String(k[field]);
            });
            const l = node('label', 'settings-number');
            l.append(node('span', '', t(label)), input);
            box.appendChild(l);
        }
        const f = k.state;
        if (f) {
            const usd = money(f.spentUsd);
            const month = money(f.spentMonthUsd);
            box.appendChild(node('p', 'settings-fallback-now', f.budgetReached ? t('settings.fallbackBudget', { usd, month })
                : f.active ? t('settings.fallbackOnKey', { until: clockTime((f.until || 0) * 1000), usd, month }) : t('settings.fallbackOnSubscription', { usd, month })));
        }
    }
    return box;
}

/** How many sign-ins a machine has, for the line of Claude's row in Setup (0 before its answer). @param {string} host */
export const signInCount = (host) => (state.online.includes(host) && signInStates[host]?.signIns?.length) || 0;

/**
 * The sign-ins of one machine as a part of Claude's dialog in Setup: a heading, the list, adding one, the switch and
 * the own key. Hidden until the machine answered; renderSignIns draws it anew in place.
 * @param {string} host
 * @returns {HTMLElement}
 */
export function signInsPart(host) {
    const part = node('div', 'signin-machine claude-signins');
    part.dataset.host = host;
    const s = state.online.includes(host) ? signInStates[host] : null;
    part.hidden = !s;
    if (s) {
        const title = node('h4', '', t('signIns.title'));
        title.dataset.tip = t('signIns.tip');
        part.appendChild(title);
        const list = node('ul', 'device-list signin-list');
        for (const x of s.signIns) list.appendChild(row(host, x));
        part.appendChild(list);
        if (adding.has(host)) part.appendChild(addForm(host));
        else {
            const add = node('button', 'btn signin-add-open', t('signIns.addOpen'));
            add.type = 'button';
            add.addEventListener('click', () => { adding.add(host); renderSignIns(); });
            const actions = node('div', 'actions left');
            actions.appendChild(add);
            part.appendChild(actions);
        }
        const rotate = node('label', 'check');
        const box = /** @type {HTMLInputElement} */ (node('input'));
        box.type = 'checkbox';
        box.className = 'signin-rotate';
        box.checked = s.rotate;
        box.disabled = s.signIns.length < 2;
        box.addEventListener('change', () => save(host, { rotate: box.checked }));
        rotate.append(box, node('span', '', t('signIns.rotate')));
        part.append(rotate, node('p', 'hint signin-own-only', t('signIns.ownOnly')));
        if (s.ownKey) part.appendChild(ownKey(host, s.ownKey));
    }
    return part;
}

/** A new state or an open form: the parts shown (in the engine's dialog) are drawn anew, nothing else of the dialog. */
export function renderSignIns() {
    for (const old of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.claude-signins[data-host]'))) old.replaceWith(signInsPart(old.dataset.host || ''));
}
