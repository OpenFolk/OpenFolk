/* OpenFolk web app: password managers behind the vault (local/src/password-managers.ts; wish of the user, 2026-12-15).
   Setup › Vault › Tools lists those of 1Password, Bitwarden Secrets Manager and KeePassXC that are set up (since
   2026-12-22; "Add" there offers the others, beside the API keys) with what each machine awake reports: its command
   line installed, an access stored, whether it works. A manager's page shows how to set it up, takes the access
   (write-only, like the API keys: typed in, sent to that machine, never shown again) and lets the lead of all bots do
   the setup with the user in its chat. A vault field then holds a reference in place of its value. */
import { el, node, state } from './core.js';
import { t } from './i18n.js';
import { responsibleMachine, send } from './e2e.js';
import { alertDialog } from './dialogs.js';
import { openSettingsDialog, rowButton } from './menus.js';
import { openChat } from './chat.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const input = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id));

/** @typedef {'1password' | 'bitwarden' | 'keepassxc'} Manager */
/** @type {Manager[]} */
const MANAGERS = ['1password', 'bitwarden', 'keepassxc'];
/** The reference as it looks, per manager; also how the vault's form recognises one (shared/protocol.ts refManager). */
const REF = { '1password': /^op:\/\/[^/\s]+\/[^/\s][^\n]*\/[^/\n]+$/, bitwarden: /^bws:\/\/[0-9a-f-]{36}$/i, keepassxc: /^keepass:\/\/[^\n]+\/[^/\n]+$/ };
const STEPS = { '1password': 3, bitwarden: 3, keepassxc: 3 };

/** The manager a value refers to, '' for an ordinary value. @param {string} value */
export const refManager = (value) => MANAGERS.find((m) => REF[m].test(value || '')) || '';
/** @param {string} value */
export const refManagerName = (value) => { const m = refManager(value); return m ? t(`pm.name.${m}`) : ''; };

/** What each machine reported, by its name. */
const byMachine = new Map();
/** When each machine was asked last: not with every redraw. */
const asked = new Map();
/** The manager whose page is open, and the machine it shows. */
let open = /** @type {{ manager: Manager, machine: string } | null} */ (null);

const upper = (/** @type {string} */ m) => m.toUpperCase();
const statusOf = (/** @type {string} */ machine, /** @type {Manager} */ m) => (byMachine.get(machine) || []).find((x) => x.id === m);

/** @param {{ installed: boolean, connected: boolean } | undefined} s */
function stateText(s) {
    if (!s) return t('pm.state.unknown');
    return t(s.connected ? 'pm.state.connected' : s.installed ? 'pm.state.installed' : 'pm.state.missing');
}

function ask(force = false) {
    for (const machine of state.online) {
        if (!force && Date.now() - (asked.get(machine) || 0) < 60_000) continue;
        asked.set(machine, Date.now());
        send({ type: 'password_managers' }, machine);
    }
}

/** connection.js: a machine reports its password managers. */
export function receivePasswordManagers(f) {
    byMachine.set(f.machine || '', f.managers || []);
    renderPasswordManagers(false);
    if (open) renderPage();
}

/** Managers chosen with "Add" in this session: listed while being set up, before a machine reports them so. */
const added = new Set();

/** Whether this account may set up password managers: the one who manages the vault (vault.js). */
const allowed = () => !el.vaultBlock.hidden;

/** Set up on some machine awake: connected, an access stored or (KeePassXC) its database named. @param {Manager} m */
const setUp = (m) => state.online.some((machine) => { const s = statusOf(machine, m); return Boolean(s && (s.connected || s.hasSecret || s.database)); });

/** The managers "Add" in Tools offers: those not listed yet. */
/** @returns {string[]} */
export const managersToAdd = () => (allowed() ? MANAGERS.filter((m) => !setUp(m) && !added.has(m)) : []);

/** "Add" chose a manager: listed from now on, its page opens. @param {string} m */
export function addPasswordManager(m) {
    const manager = MANAGERS.find((x) => x === m);
    if (!manager) return;
    added.add(manager);
    renderPasswordManagers(false);
    openPage(manager);
}

/** The list of Setup › Vault › Tools holds nothing at all: its line "none yet". @param {HTMLElement} list */
export function toolsEmptyLine(list) {
    list.querySelector(':scope > .empty-small')?.remove();
    if (!list.querySelector(':scope > li[data-provider], :scope > li[data-manager]')) list.appendChild(node('li', 'empty-small', t('tools.none')));
}

/** The managers set up (or being set up) in Setup › Vault › Tools, each with its state on every machine awake, after the API keys. */
export function renderPasswordManagers(mayAsk = true) {
    const list = el.aiList;
    if (!list) return;
    for (const li of list.querySelectorAll(':scope > li[data-manager]')) li.remove();
    if (allowed() && mayAsk) ask();
    for (const m of allowed() ? MANAGERS.filter((x) => setUp(x) || added.has(x)) : []) {
        const li = node('li');
        li.dataset.manager = m;
        const text = node('div', 'd-text');
        const states = state.online.map((machine) => `${upper(machine)}: ${stateText(statusOf(machine, m))}`);
        text.append(node('strong', '', t(`pm.name.${m}`)), node('span', '', states.join(' · ') || t('settings.botsAsleep')));
        const connected = state.online.some((machine) => statusOf(machine, m)?.connected);
        const edit = rowButton('sliders', t(connected ? 'rowOpen.settingsOf' : 'rowOpen.setUp', { name: t(`pm.name.${m}`) }), 'pm-open');
        edit.disabled = !state.online.length;
        edit.addEventListener('click', () => openPage(m));
        const actions = node('div', 'account-actions');
        actions.append(edit);
        li.append(node('span', 'vault-logo', t(`pm.name.${m}`).charAt(0)), text, actions);
        list.appendChild(li);
    }
    toolsEmptyLine(list);
    // what "Add" offers changed with it
    const addRow = document.getElementById('settings-ai-add-row');
    if (addRow) addRow.hidden = !managersToAdd().length && !addRow.dataset.keysFree;
}

/** @param {Manager} manager */
function openPage(manager) {
    const machine = open && state.online.includes(open.machine) ? open.machine : state.online[0] || '';
    open = { manager, machine };
    const select = /** @type {HTMLSelectElement} */ ($('settings-pm-machine'));
    select.replaceChildren(...state.online.map((m) => { const o = document.createElement('option'); o.value = m; o.textContent = upper(m); return o; }));
    select.value = machine;
    $('settings-pm-machine-row').hidden = state.online.length < 2;
    input('settings-pm-secret').value = '';
    $('settings-pm-steps').replaceChildren(...Array.from({ length: STEPS[manager] }, (_, i) => node('li', '', t(`pm.steps.${manager}.${i + 1}`))));
    $('settings-pm-ref').textContent = t(`pm.ref.${manager}`);
    $('settings-pm-secret-label').textContent = t(`pm.secret.${manager}`);
    const keepass = manager === 'keepassxc';
    $('settings-pm-database-row').hidden = !keepass;
    $('settings-pm-keyfile-row').hidden = !keepass;
    $('settings-pm-items').hidden = true;
    items = null;
    // no bot at first: every bot allowed gets the login as environment variables too
    $('settings-pm-items-bots').replaceChildren(...[['', t('vault.noBot')], ['*', t('vault.allBots')], ...state.bots.map((b) => [b.id, b.name])]
        .map(([value, label]) => { const o = document.createElement('option'); o.value = value; o.textContent = label; return o; }));
    renderPage(true);
    ask(true);
    openSettingsDialog(t(`pm.name.${manager}`), $('settings-pm-page'));
}

/** The state of the open manager on the chosen machine. `fill`: also the fields (not while the user types in them). */
function renderPage(fill = false) {
    if (!open) return;
    const s = statusOf(open.machine, open.manager);
    const line = [`${upper(open.machine)}: ${stateText(s)}`, s?.version || '', s && !s.connected && s.error ? s.error : ''].filter(Boolean).join(' · ');
    const status = $('settings-pm-status');
    status.textContent = line;
    status.classList.toggle('pm-ok', Boolean(s?.connected));
    const secret = input('settings-pm-secret');
    secret.placeholder = s?.hasSecret ? t('vault.valueKeep') : t('vault.valueEnter');
    $('settings-pm-remove').hidden = !s?.hasSecret;
    const typing = document.activeElement === input('settings-pm-database') || document.activeElement === input('settings-pm-keyfile');
    if (fill || !typing) {
        input('settings-pm-database').value = s?.database || '';
        input('settings-pm-keyfile').value = s?.keyFile || '';
    }
    $('settings-pm-items-open').hidden = open.manager !== '1password' || !s?.connected;
    const lead = state.bots.find((b) => b.id === el.settingsLead.value);
    const button = $('settings-pm-lead');
    button.hidden = !lead;
    if (lead) button.textContent = t('pm.byLead', { name: lead.name });
}

// ---- 1Password: its logins, to take over into the vault. The list has titles, websites and user names, never a password.

/** The list the open page shows; null: not asked for yet. */
let items = /** @type {{ id: string, title: string, vault: string, url: string, user: string, taken?: boolean, linked?: boolean }[] | null} */ (null);
/** Copied with password and one-time password, or as references. */
const copying = () => /** @type {HTMLSelectElement} */ ($('settings-pm-items-how')).value === 'copy';
/** Whether a login can be taken over: one the vault only refers to can still be copied in. @param {{ taken?: boolean, linked?: boolean }} i */
const isFree = (i) => !i.taken || (copying() && Boolean(i.linked));
/** The ids ticked. */
const chosen = new Set();

function askItems() {
    if (!open) return;
    items = null;
    chosen.clear();
    $('settings-pm-items').hidden = false;
    $('settings-pm-items-note').textContent = t('files.loading');
    input('settings-pm-items-search').value = '';
    renderItems();
    send({ type: 'password_manager_items' }, open.machine);
}

/** connection.js: the logins of 1Password on a machine. */
export function receivePasswordManagerItems(f) {
    if (!open || open.manager !== '1password' || f.machine !== open.machine) return;
    chosen.clear();
    items = f.items;
    const free = f.items.some(isFree);
    const done = f.added !== undefined ? [t('pm.items.added', { n: String(f.added) }), f.failed?.length ? t('pm.items.failed', { names: f.failed.join(', ') }) : ''].filter(Boolean).join(' ') : '';
    $('settings-pm-items-note').textContent = f.error || done || t(f.items.length ? free ? 'pm.items.hint' : 'pm.items.allTaken' : 'pm.items.none');
    renderItems();
}

/** The logins the search shows. */
function shownItems() {
    const words = input('settings-pm-items-search').value.toLowerCase().split(/\s+/).filter(Boolean);
    return (items || []).filter((i) => words.every((w) => [i.title, i.user, i.url, i.vault].some((s) => s.toLowerCase().includes(w))));
}

function renderItems() {
    const list = items || [];
    const hits = shownItems();
    input('settings-pm-items-search').hidden = list.length < 8;
    $('settings-pm-item-list').replaceChildren(...hits.map((i) => {
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = i.id;
        cb.disabled = !isFree(i);
        cb.checked = !isFree(i) || chosen.has(i.id);
        cb.addEventListener('change', () => {
            if (cb.checked) chosen.add(i.id); else chosen.delete(i.id);
            renderTake();
        });
        const text = node('span', 'd-text');
        const host = URL.canParse(i.url) ? new URL(i.url).host : t('pm.items.noSite');
        text.append(node('strong', '', i.title), node('span', 'hint', [host, i.user, i.vault, i.taken ? t(i.linked ? 'pm.items.linked' : 'pm.items.taken') : ''].filter(Boolean).join(' · ')));
        l.append(cb, text);
        return l;
    }));
    renderTake();
}

/** Who may use them and the button, only while there is something to take over. */
function renderTake() {
    const free = (items || []).some(isFree);
    $('settings-pm-items-how-row').hidden = !(items || []).some((i) => !i.taken || i.linked);
    // an entry that is there keeps who may use it
    $('settings-pm-items-bots-row').hidden = !(items || []).some((i) => !i.taken);
    const tickable = shownItems().filter(isFree);
    $('settings-pm-items-all-row').hidden = tickable.length < 2;
    input('settings-pm-items-all').checked = tickable.length > 0 && tickable.every((i) => chosen.has(i.id));
    const take = /** @type {HTMLButtonElement} */ ($('settings-pm-items-take'));
    take.hidden = !free;
    take.disabled = !chosen.size;
    take.textContent = t('pm.items.take', { n: String(chosen.size) });
}

/** Sends what changed on the page to the chosen machine; it answers with its state again. */
function save(change) {
    if (!open || !open.machine) return;
    send({ type: 'password_manager_save', manager: open.manager, ...change }, open.machine);
}

/** The page's controls (start.js). */
export function setupPasswordManagers() {
    $('settings-pm-machine').addEventListener('change', (ev) => {
        if (!open) return;
        open.machine = /** @type {HTMLSelectElement} */ (ev.target).value;
        $('settings-pm-items').hidden = true;
        renderPage(true);
    });
    const secret = input('settings-pm-secret');
    // a secret typed blind: saved when the field is left or with Enter, then empty again
    const commit = () => {
        if (!secret.value.trim()) return;
        save({ secret: secret.value });
        secret.value = '';
    };
    secret.addEventListener('change', commit);
    secret.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); commit(); } });
    input('settings-pm-database').addEventListener('change', (ev) => save({ database: /** @type {HTMLInputElement} */ (ev.target).value }));
    input('settings-pm-keyfile').addEventListener('change', (ev) => save({ keyFile: /** @type {HTMLInputElement} */ (ev.target).value }));
    $('settings-pm-remove').addEventListener('click', () => save({ secret: '' }));
    $('settings-pm-check').addEventListener('click', () => {
        $('settings-pm-status').textContent = t('files.loading');
        ask(true);
    });
    $('settings-pm-items-open').addEventListener('click', askItems);
    $('settings-pm-items-search').addEventListener('input', renderItems);
    // all that the search shows
    $('settings-pm-items-all').addEventListener('change', () => {
        for (const i of shownItems().filter(isFree)) if (input('settings-pm-items-all').checked) chosen.add(i.id); else chosen.delete(i.id);
        renderItems();
    });
    $('settings-pm-items-how').addEventListener('change', () => {
        for (const i of items || []) if (!isFree(i)) chosen.delete(i.id);
        renderItems();
    });
    $('settings-pm-items-take').addEventListener('click', () => {
        if (!open || !chosen.size) return;
        const bots = /** @type {HTMLSelectElement} */ ($('settings-pm-items-bots')).value;
        /** @type {HTMLButtonElement} */ ($('settings-pm-items-take')).disabled = true;
        $('settings-pm-items-note').textContent = t('files.loading');
        send({ type: 'password_manager_import', ids: [...chosen], bots: bots === '*' ? null : bots ? [bots] : [], ...(copying() ? { copy: true } : {}) }, open.machine);
    });
    // the lead of all bots sets it up with the user: its chat opens and its turn starts there
    $('settings-pm-lead').addEventListener('click', () => {
        const lead = state.bots.find((b) => b.id === el.settingsLead.value);
        if (!lead || !open) return;
        const where = responsibleMachine(lead);
        if (!where) { void alertDialog(t('settings.leadAsleep', { name: lead.name })); return; }
        send({ type: 'password_manager_setup', manager: open.manager, machine: open.machine }, where);
        openChat(lead.id);
    });
}
