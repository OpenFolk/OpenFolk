/* OpenFolk web app: hosting targets (local/src/hosting.ts). Where bots may put things online and with which limits;
   the token goes into the vault for the gate only, never to a bot. A new target is created with its button, an existing
   one saves every change by itself. Admins only, like the vault. */
import { noteField } from './field-saved.js';
import { node, state } from './core.js';
import { focusFirst } from './platform.js';
import { t, tn } from './i18n.js';
import { responsibleMachine, send } from './e2e.js';
import { openChat } from './chat.js';
import { confirmDialog } from './dialogs.js';
import { closeSettingsDialog, openSettingsDialog, rowButton } from './menus.js';

const $ = (id) => /** @type {any} */ (document.getElementById(id));
const f = {
    block: $('settings-hosting'), list: $('settings-hosting-list'), add: $('settings-hosting-add'), form: $('settings-hosting-form'),
    provider: $('hosting-provider'), label: $('hosting-label'), api: $('hosting-api'), apiRow: $('hosting-api-row'), token: $('hosting-token'),
    domain: $('hosting-domain'), bots: $('hosting-bots'), botList: $('hosting-bot-list'), paid: $('hosting-paid'), budget: $('hosting-budget'),
    del: $('hosting-delete-approval'), check: $('hosting-check'), checkLine: $('hosting-check-line'), orders: $('hosting-orders'),
    error: $('hosting-error'), cancel: $('hosting-cancel'), save: $('hosting-save'), remove: $('hosting-remove'),
    agent: $('hosting-agent'), agentHint: $('hosting-agent-hint'), agentActions: $('hosting-agent-actions'), agentChat: $('hosting-agent-chat'), agentSkills: $('hosting-agent-skills'),
};
/** Providers with an API address of their own; the others need one typed in. */
const OWN_API = new Set(['hetzner', 'github', 'hetzner-dns', 'cloudflare', 'allinkl']);

let editing = '';
let data = { targets: [], orders: [], costs: {} };

export function receiveHosting(frame) {
    data = { targets: frame.targets || [], orders: frame.orders || [], costs: frame.costs || {} };
    // the target this browser just created: its form stays, now saving by itself
    if (frame.created && !editing && !f.form.hidden) { editing = frame.created; showTarget(); }
    renderHosting();
    if (editing && !f.form.hidden) renderFacts();
}

/** The account's cloud agent, if a bot has the mark. */
export const cloudAgent = () => state.bots.find((b) => b.cloudAgent) || null;

/** The choice of the cloud agent: none, every bot, a new one; the current one chosen. */
function renderAgent() {
    const current = cloudAgent();
    const asleep = !state.online.length;
    f.agent.replaceChildren();
    const opt = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; f.agent.appendChild(o); };
    opt('', t('hosting.agentNone'));
    for (const b of state.bots) opt(b.id, `${b.name}${b.area || b.role ? ' – ' + (b.area || b.role) : ''}`);
    opt('__new', t('hosting.agentNew'));
    f.agent.value = current ? current.id : '';
    f.agent.disabled = asleep;
    const where = current ? responsibleMachine(current) : null;
    f.agentHint.textContent = current ? t('hosting.agentHintSet', { name: current.name, machine: (where || current.machine || '').toUpperCase() }) : t('hosting.agentHintNone');
    f.agentActions.hidden = !current;
    f.agentSkills.disabled = asleep || !where;
}

/** A choice: an existing bot gets the mark and the skills on its machine, "new" makes one on a machine awake. */
function chooseAgent() {
    const v = f.agent.value;
    const current = cloudAgent();
    if (!v || (current && v === current.id)) { renderAgent(); return; }
    if (v === '__new') { send({ type: 'hosting_agent', create: true }, state.online[0]); return; }
    const b = state.bots.find((x) => x.id === v);
    if (!b) return;
    const where = responsibleMachine(b);
    if (!where) { f.agentHint.textContent = t('hosting.agentAsleep', { name: b.name }); return; }
    send({ type: 'hosting_agent', botId: b.id }, where);
}

export function renderHosting() {
    const admin = !state.account || state.account.admin;
    f.block.hidden = !admin;
    if (!admin) return;
    renderAgent();
    f.add.disabled = !state.online.length;
    f.list.replaceChildren();
    if (!data.targets.length) f.list.appendChild(node('li', 'empty-small', t('hosting.none')));
    for (const x of data.targets) {
        const li = node('li');
        li.dataset.id = x.id;
        const text = node('div', 'd-text');
        const cost = data.costs[x.id];
        const facts = [t(`hosting.provider.${x.provider}`), x.check ? (x.check.ok ? `✓ ${x.check.detail}` : `✗ ${x.check.detail}`) : t('hosting.notChecked'), cost && cost.count ? t('hosting.running', { eur: cost.eur.toFixed(2) }) : ''];
        text.append(node('strong', '', x.label), node('span', '', facts.filter(Boolean).join(' · ')));
        const edit = rowButton('pencil', t('rowOpen.edit', { name: x.label }), 'hosting-edit');
        edit.addEventListener('click', () => openHosting(x.id));
        const actions = node('div', 'account-actions');
        actions.appendChild(edit);
        li.append(text, actions);
        f.list.appendChild(li);
    }
}

function botChoices(chosen) {
    const legend = f.botList.querySelector('legend');
    f.botList.replaceChildren(legend);
    for (const b of state.bots) {
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = b.id;
        cb.checked = !!chosen && chosen.includes(b.id);
        l.append(cb, document.createTextNode(` ${b.name}`));
        f.botList.appendChild(l);
    }
    f.botList.hidden = f.bots.value !== 'some';
}

/** The form for a new target or the one of `id`; the token field is empty, "stored" when there is one. */
export function openHosting(id = '') {
    editing = id;
    const x = data.targets.find((y) => y.id === id);
    f.provider.value = x ? x.provider : 'hetzner';
    f.provider.disabled = Boolean(x);
    f.label.value = x ? x.label : '';
    f.api.value = x && x.apiUrl ? x.apiUrl : '';
    f.token.value = '';
    f.domain.value = x && x.domain ? x.domain : '';
    f.bots.value = x && x.bots ? 'some' : 'all';
    botChoices(x ? x.bots : null);
    f.paid.value = x ? x.limits.paidOrders : 'ask';
    f.budget.value = x && x.limits.monthlyBudgetEur ? String(x.limits.monthlyBudgetEur) : '';
    f.del.checked = x ? x.limits.deleteNeedsApproval : true;
    error('');
    showTarget();
    openSettingsDialog(t(x ? 'hosting.editTitle' : 'hosting.addTitle'), f.form, true);
    lastSaved = snapshot();
    focusFirst(x ? f.label : f.provider);
}

/** What only an existing target shows: token state, check, orders, delete. */
function showTarget() {
    const x = data.targets.find((y) => y.id === editing);
    f.save.hidden = Boolean(x);
    f.remove.hidden = !x;
    f.check.hidden = !x;
    f.token.placeholder = t(x && x.vaultEntryId ? 'hosting.tokenStored' : 'hosting.tokenEnter');
    providerChanged();
    renderFacts();
}

export function providerChanged() {
    f.apiRow.hidden = OWN_API.has(f.provider.value);
    if (!f.label.value || f.label.dataset.auto === '1') { f.label.value = t(`hosting.provider.${f.provider.value}`); f.label.dataset.auto = '1'; }
}

function renderFacts() {
    const x = data.targets.find((y) => y.id === editing);
    f.checkLine.textContent = !x ? '' : x.check ? `${x.check.ok ? '✓' : '✗'} ${x.check.detail} · ${new Date(x.check.at).toLocaleString()}` : t('hosting.notChecked');
    f.token.placeholder = t(x && x.vaultEntryId ? 'hosting.tokenStored' : 'hosting.tokenEnter');
    f.orders.replaceChildren();
    const mine = x ? data.orders.filter((o) => o.targetId === x.id) : [];
    if (!x || !mine.length) return;
    const cost = data.costs[x.id];
    f.orders.appendChild(node('p', 'hint', t('hosting.ordersSum', { eur: cost.eur.toFixed(2), n: String(cost.count) }) + (cost.unknown ? ` ${tn('hosting.ordersUnknown', cost.unknown)}` : '')));
    const ul = node('ul', 'device-list');
    for (const o of mine) {
        const li = node('li', o.deletedAt ? 'ended' : '');
        li.appendChild(node('div', 'd-text', [o.resource, o.type, o.location, typeof o.monthlyEur === 'number' ? `${o.monthlyEur.toFixed(2)} €` : '', o.deletedAt ? t('hosting.ended') : '', new Date(o.at).toLocaleDateString()].filter(Boolean).join(' · ')));
        ul.appendChild(li);
    }
    f.orders.appendChild(ul);
}

export function closeHosting() {
    autoSave(true);
    closeSettingsDialog(f.form);
    f.form.hidden = true;
    f.token.value = '';
    editing = '';
}

function error(message) {
    f.error.textContent = message;
    f.error.hidden = !message;
}

/** Sends the target as the form holds it; false with the reason when incomplete. */
export function saveHosting(auto = false) {
    const label = f.label.value.trim();
    if (!label) { error(t('hosting.labelMissing')); if (!auto) f.label.focus(); return false; }
    const apiUrl = f.api.value.trim();
    if (!f.apiRow.hidden && !/^https?:\/\/\S+$/i.test(apiUrl)) { error(t('hosting.apiMissing')); if (!auto) f.api.focus(); return false; }
    const budget = Number(f.budget.value.replace(',', '.'));
    error('');
    const bots = f.bots.value === 'all' ? null : [...f.botList.querySelectorAll('input:checked')].map((cb) => cb.value);
    const token = f.token.value.trim();
    send({
        type: 'hosting_save',
        target: { id: editing, provider: f.provider.value, label, ...(apiUrl && !f.apiRow.hidden ? { apiUrl } : {}), bots, ...(f.domain.value.trim() ? { domain: f.domain.value.trim() } : {}),
            limits: { paidOrders: f.paid.value, ...(budget > 0 ? { monthlyBudgetEur: budget } : {}), deleteNeedsApproval: f.del.checked } },
        ...(token ? { token } : {}),
    });
    if (token) f.token.value = '';
    return true;
}

export function checkHosting() {
    if (!editing) return;
    f.checkLine.textContent = t('hosting.checking');
    send({ type: 'hosting_check', id: editing });
}

export async function removeHosting() {
    const x = data.targets.find((y) => y.id === editing);
    if (!x || !(await confirmDialog(t('hosting.deleteConfirm', { label: x.label })))) return;
    send({ type: 'hosting_delete', id: x.id });
    editing = '';
    closeHosting();
}

export function loadHosting() {
    renderHosting();
}

// An existing target saves every change by itself (no Save button in OpenFolk): typing after a short pause, a choice at once
let lastSaved = '';
let timer = 0;
let field = null;
const snapshot = () => JSON.stringify([...f.form.querySelectorAll('input, select')].map((x) => (x.type === 'checkbox' ? x.checked : x.value)));
function autoSave(now = false) {
    clearTimeout(timer);
    if (!editing) return;
    const go = () => {
        const snap = snapshot();
        if (snap === lastSaved) return;
        noteField(field);
        if (saveHosting(true) === false) return;
        lastSaved = snapshot();
    };
    if (now) go();
    else timer = setTimeout(go, 800);
}
f.form.addEventListener('input', (ev) => { field = ev.target; autoSave(ev.target.tagName === 'SELECT' || ev.target.type === 'checkbox'); });
f.form.addEventListener('change', (ev) => { field = ev.target; autoSave(true); });
f.add.addEventListener('click', () => openHosting());
f.agent.addEventListener('change', chooseAgent);
f.agentChat.addEventListener('click', () => { const b = cloudAgent(); if (b) openChat(b.id); });
f.agentSkills.addEventListener('click', () => { const b = cloudAgent(); if (b) send({ type: 'hosting_agent', botId: b.id }, responsibleMachine(b) || undefined); });
f.cancel.addEventListener('click', closeHosting);
f.save.addEventListener('click', () => saveHosting());
f.check.addEventListener('click', checkHosting);
f.remove.addEventListener('click', () => void removeHosting());
f.provider.addEventListener('change', providerChanged);
f.label.addEventListener('input', () => { f.label.dataset.auto = ''; });
f.bots.addEventListener('change', () => { f.botList.hidden = f.bots.value !== 'some'; });
