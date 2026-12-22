// Setup › AI services › Codex › Change (in the engine's dialog since 2026-12-22, wish of the user): the Codex sign-ins of the signed-in account per machine (local/src/codex-signins.ts, wish of the
// user, 2026-12-21). The own ChatGPT login and further plans of the same person, each signed in by Codex's device code
// into a folder of its own on the machine (nothing to paste here), and the switch "go on on the next own sign-in at a
// limit" (off by default). Every change saves at once.
import { t } from './i18n.js';
import { node, state } from './core.js';
import { clockTime, send } from './e2e.js';

/** host → CodexSignInsState, from the frame codex_signins. */
export const codexSignInStates = Object.create(null);
/** Hosts whose add form is open. */
const adding = new Set();

/** Asks every machine awake for the account's Codex sign-ins (when Setup opens). */
export function askCodexSignIns() {
    for (const h of state.online) send({ type: 'codex_signins' }, h);
}

/** The frame from a backend. @param {string} host @param {any} s */
export function takeCodexSignIns(host, s) {
    codexSignInStates[host] = s;
    if (s.adding) adding.delete(host);
    renderCodexSignIns();
}

const save = (host, change) => send({ type: 'codex_signins_save', change }, host);
const pct = (w) => (w && typeof w.utilization === 'number' ? `${Math.round(w.utilization * 100)} %` : '–');

/** One row: the sign-in, whose it is, whether it runs, its limit, its windows; a further one can be removed. */
function row(host, x) {
    const li = node('li', 'signin-row' + (x.active ? ' active' : ''));
    li.dataset.signin = x.id;
    const status = x.limitedUntil ? t('signIns.limited', { time: clockTime(x.limitedUntil * 1000) }) : x.active ? t('signIns.active') : t('signIns.free');
    const text = node('span', 'd-text');
    text.append(node('strong', '', x.id === 'main' ? t('signIns.own') : x.label), node('span', 'settings-hint', status));
    const who = [x.who, x.plan && x.plan.charAt(0).toUpperCase() + x.plan.slice(1)].filter(Boolean).join(' · ');
    if (who) text.append(node('span', 'settings-hint codex-signin-who', who));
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

/** The form for a further sign-in: a name, then the device code on the machine. */
function addForm(host) {
    const box = node('div', 'settings-form signin-add codex-signin-add');
    const name = /** @type {HTMLInputElement} */ (node('input'));
    name.type = 'text';
    name.maxLength = 80;
    name.placeholder = t('codexSignIns.namePlaceholder');
    const l1 = node('label', '');
    l1.append(node('span', '', t('signIns.name')), name);
    const actions = node('div', 'actions left');
    const cancel = node('button', 'btn', t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => { adding.delete(host); renderCodexSignIns(); });
    const ok = node('button', 'primary codex-signin-start', t('codexSignIns.start'));
    ok.type = 'button';
    ok.addEventListener('click', () => save(host, { add: { label: name.value.trim() } }));
    actions.append(cancel, ok);
    box.append(l1, node('p', 'hint explain', t('codexSignIns.how')), actions);
    queueMicrotask(() => name.focus());
    return box;
}

/** A sign-in on its way: the link and the code to enter there, or why it failed. */
function pending(host, a) {
    const box = node('div', 'settings-form codex-signin-pending');
    if (a.state === 'code' && (a.url || '').startsWith('https://')) {
        const link = /** @type {HTMLAnchorElement} */ (node('a', '', a.url));
        link.href = a.url;
        link.target = '_blank';
        link.rel = 'noreferrer';
        box.append(node('p', '', t('codexSignIns.code')), link, node('code', 'codex-signin-code', a.code || ''), node('p', 'hint', t('codexSignIns.codeHint')));
    } else if (a.state === 'failed') {
        box.append(node('p', 'error', t('codexSignIns.failed', { error: a.message || '' })));
    } else {
        box.append(node('p', 'hint', t('codexSignIns.starting')));
    }
    const actions = node('div', 'actions left');
    const end = node('button', 'btn codex-signin-cancel', t(a.state === 'failed' ? 'common.close' : 'common.cancel'));
    end.type = 'button';
    end.addEventListener('click', () => save(host, { cancelAdd: true }));
    actions.appendChild(end);
    box.appendChild(actions);
    return box;
}

/** How many ChatGPT sign-ins a machine has, for the line of Codex's row in Setup (0 before its answer). @param {string} host */
export const codexSignInCount = (host) => (state.online.includes(host) && codexSignInStates[host]?.signIns?.length) || 0;

/**
 * The ChatGPT sign-ins of one machine as a part of Codex's dialog in Setup. Hidden until the machine answered;
 * renderCodexSignIns draws it anew in place.
 * @param {string} host
 * @returns {HTMLElement}
 */
export function codexSignInsPart(host) {
    const part = node('div', 'signin-machine codex-signins');
    part.dataset.host = host;
    const s = state.online.includes(host) ? codexSignInStates[host] : null;
    part.hidden = !s;
    if (s) {
        const title = node('h4', '', t('codexSignIns.title'));
        title.dataset.tip = t('codexSignIns.tip');
        part.appendChild(title);
        if (s.onKey) part.appendChild(node('p', 'hint codex-signin-onkey', t('codexSignIns.onKey')));
        const list = node('ul', 'device-list signin-list');
        for (const x of s.signIns) list.appendChild(row(host, x));
        part.appendChild(list);
        if (s.adding) part.appendChild(pending(host, s.adding));
        else if (adding.has(host)) part.appendChild(addForm(host));
        else {
            const add = node('button', 'btn codex-signin-add-open', t('codexSignIns.addOpen'));
            add.type = 'button';
            add.addEventListener('click', () => { adding.add(host); renderCodexSignIns(); });
            const actions = node('div', 'actions left');
            actions.appendChild(add);
            part.appendChild(actions);
        }
        const rotate = node('label', 'check');
        const box = /** @type {HTMLInputElement} */ (node('input'));
        box.type = 'checkbox';
        box.className = 'codex-signin-rotate';
        box.checked = s.rotate;
        box.disabled = s.signIns.length < 2;
        box.addEventListener('change', () => save(host, { rotate: box.checked }));
        rotate.append(box, node('span', '', t('signIns.rotate')));
        part.append(rotate, node('p', 'hint signin-own-only', t('codexSignIns.ownOnly')));
    }
    return part;
}

/** A new state or an open form: the parts shown (in the engine's dialog) are drawn anew, nothing else of the dialog. */
export function renderCodexSignIns() {
    for (const old of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.codex-signins[data-host]'))) old.replaceWith(codexSignInsPart(old.dataset.host || ''));
}
