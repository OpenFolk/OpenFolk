/* OpenFolk web app: what looks after the vault (local/src/vault.ts), two pages of Setup › Vault. "History": values
   written over or deleted in the last 30 days, to bring back; names only, a value never reaches the app. "Key": whether
   the machine's operating system keeps the key the vault is encrypted with, the recovery key, and the way back into a
   vault that does not open. Both belong to one machine each. */
import { el, node, state, toast } from './core.js';
import { locale, t } from './i18n.js';
import { send } from './e2e.js';
import { confirmDialog } from './dialogs.js';
import { openSettingsDialog } from './menus.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const select = (/** @type {string} */ id) => /** @type {HTMLSelectElement} */ (document.getElementById(id));
const input = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id));

/** The last report of each machine. */
const histories = new Map();
const keys = new Map();
/** The machines already asked for their key's state: once while they stay awake. */
const asked = new Set();
/** The machine the pages show. */
let shown = '';

/** The choice of the machine on a page, only with more than one awake. */
function machines(id) {
    if (!state.online.includes(shown)) shown = state.online[0] || '';
    const s = select(id);
    s.replaceChildren(...state.online.map((m) => { const o = document.createElement('option'); o.value = m; o.textContent = m.toUpperCase(); return o; }));
    s.value = shown;
    /** @type {HTMLElement} */ (s.closest('label')).hidden = state.online.length < 2;
}

function button(text, act, cls = 'btn small') {
    const b = node('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', act);
    return b;
}

function error(id, message) {
    $(id).textContent = message;
    $(id).hidden = !message;
}

// ---- History

export function openVaultHistory(machine = '') {
    if (machine) shown = machine;
    error('vault-history-error', '');
    renderHistory();
    openSettingsDialog(t('vaultHistory.title'), $('vault-history-page'));
    send({ type: 'vault_history' }, shown);
}

/** connection.js: a machine reports its old values. */
export function receiveVaultHistory(f) {
    histories.set(f.machine, f.items);
    error('vault-history-error', '');
    renderHistory();
}

/** connection.js: bringing back was refused; the list may be out of date. */
export function vaultHistoryError(message) {
    error('vault-history-error', message);
    renderHistory();
}

function renderHistory() {
    machines('vault-history-machine');
    const items = histories.get(shown);
    const list = $('vault-history-list');
    $('vault-history-clear').hidden = !items?.length;
    if (!items?.length) {
        list.replaceChildren(node('li', 'empty-small', t(items ? 'vaultHistory.none' : 'files.loading')));
        return;
    }
    list.replaceChildren(...items.map((x) => {
        const li = node('li');
        const what = x.field ? `${x.title}: ${x.field}` : x.title;
        const who = x.by ? t('vaultHistory.byBot', { bot: state.bots.find((b) => b.id === x.by)?.name ?? x.by }) : x.sync ? t('vaultHistory.bySync') : '';
        const text = node('div', 'd-text');
        text.append(node('strong', '', what), node('span', '', [t(`vaultHistory.${x.kind}`), who,
            new Date(x.at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })].filter(Boolean).join(' · ')));
        const actions = node('div', 'account-actions');
        const forget = button(t('vaultHistory.forget'), async () => {
            if (await confirmDialog(t('vaultHistory.forgetConfirm', { what }))) send({ type: 'vault_history_delete', id: x.id }, shown);
        });
        const back = button(t('vaultHistory.restore'), async () => {
            if (await confirmDialog(t(x.kind === 'deleted' ? 'vaultHistory.restoreEntry' : 'vaultHistory.restoreValue', { what }))) send({ type: 'vault_history_restore', id: x.id }, shown);
        });
        actions.append(back, forget);
        li.append(text, actions);
        return li;
    }));
}

// ---- Key

/** vault.js: asks each machine once how it keeps the key, and says above the entries when a vault does not open. */
export function renderVaultCare() {
    for (const m of asked) if (!state.online.includes(m)) { asked.delete(m); keys.delete(m); histories.delete(m); }
    for (const m of state.online) if (!asked.has(m)) { asked.add(m); send({ type: 'vault_key' }, m); }
    const stuck = [...keys].find(([, s]) => s.locked);
    $('settings-vault-locked').hidden = !stuck;
    if (stuck) $('settings-vault-locked-text').textContent = t('vaultKey.lockedAt', { machine: stuck[0].toUpperCase() });
    $('settings-vault-locked-open').onclick = () => openVaultKey(stuck ? stuck[0] : '');
    for (const id of ['settings-vault-history', 'settings-vault-key']) /** @type {HTMLButtonElement} */ ($(id)).disabled = !state.online.length;
}

export function openVaultKey(machine = '') {
    if (machine) shown = machine;
    input('vault-key-typed').value = '';
    error('vault-key-error', '');
    hideKey();
    renderKey();
    openSettingsDialog(t('vaultKey.title'), $('vault-key-page'));
    send({ type: 'vault_key' }, shown);
}

/** connection.js: how a machine keeps the key; with the recovery key when this app asked for it. */
export function receiveVaultKey(f) {
    keys.set(f.machine, f.state);
    if (!el.vaultBlock.hidden) renderVaultCare();
    if (f.machine !== shown) return;
    error('vault-key-error', '');
    if (f.key && !$('vault-key-page').hidden) {
        input('vault-key-shown').value = f.key;
        $('vault-key-shown-row').hidden = false;
    }
    renderKey();
}

export function vaultKeyError(message) {
    error('vault-key-error', message);
    renderKey();
}

/** The recovery key stands in the page only while it is looked at. */
function hideKey() {
    input('vault-key-shown').value = '';
    $('vault-key-shown-row').hidden = true;
}

function renderKey() {
    machines('vault-key-machine');
    const s = keys.get(shown);
    const open = Boolean(s && !s.locked);
    $('vault-key-state').textContent = !s ? t('files.loading') : s.locked ? t(`vaultKey.locked.${s.locked}`)
        : t(s.protected ? `vaultKey.in.${s.store}` : s.store ? 'vaultKey.file' : 'vaultKey.noStore');
    // another admin account of the machine: the key is not its own, only a vault of its own that does not open
    $('vault-key-recovery').hidden = !open || !s.owner;
    $('vault-key-show').hidden = !$('vault-key-shown-row').hidden;
    $('vault-key-protect').hidden = !open || !s.owner || !s.store;
    $('vault-key-protect').textContent = t(s?.protected ? 'vaultKey.unprotect' : 'vaultKey.protect');
    $('vault-key-locked').hidden = !s?.locked || (s.locked === 'key' && !s.owner);
}

/** The controls of both pages (start.js). */
export function setupVaultCare() {
    $('settings-vault-history').addEventListener('click', () => openVaultHistory());
    $('settings-vault-key').addEventListener('click', () => openVaultKey());
    select('vault-history-machine').addEventListener('change', (ev) => openVaultHistory(/** @type {HTMLSelectElement} */ (ev.target).value));
    select('vault-key-machine').addEventListener('change', (ev) => openVaultKey(/** @type {HTMLSelectElement} */ (ev.target).value));
    $('vault-history-clear').addEventListener('click', async () => {
        if (await confirmDialog(t('vaultHistory.clearConfirm'))) send({ type: 'vault_history_delete' }, shown);
    });
    $('vault-key-show').addEventListener('click', () => send({ type: 'vault_key_show' }, shown));
    $('vault-key-copy').addEventListener('click', () => {
        const i = input('vault-key-shown');
        i.select();
        navigator.clipboard?.writeText(i.value).then(() => toast(t('code.copied')), () => undefined);
    });
    $('vault-key-protect').addEventListener('click', async () => {
        const on = !keys.get(shown)?.protected;
        if (await confirmDialog(t(on ? 'vaultKey.protectConfirm' : 'vaultKey.unprotectConfirm'))) send({ type: 'vault_key_protect', on }, shown);
    });
    $('vault-key-open').addEventListener('click', () => {
        const key = input('vault-key-typed').value.trim();
        if (key) send({ type: 'vault_key_restore', key }, shown);
        else input('vault-key-typed').focus();
    });
    input('vault-key-typed').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); $('vault-key-open').click(); } });
    $('vault-key-reset').addEventListener('click', async () => {
        if (await confirmDialog(t('vaultKey.resetConfirm'))) send({ type: 'vault_key_reset' }, shown);
    });
    new MutationObserver(() => {
        if (!$('vault-key-page').hidden) return;
        hideKey();
        input('vault-key-typed').value = '';
    }).observe($('vault-key-page'), { attributeFilter: ['hidden'] });
}
