// The vault (local/src/vault.ts): credentials for the bots' work, shown like a password manager. An entry is a login
// with a title, a website (the backend fetches its logo) and fields, each an environment variable of the bots; a secret
// field's value is write-only, as the API keys are: typed in, sent to a backend that is awake, never shown again. A
// user name stays readable. A backend answers every change with the list again; the form closes when it arrives.
import { hiddenTicks } from './presentation.js';
import { showSaved } from './field-saved.js';
import { el, node, state, toast } from './core.js';
import { focusFirst } from './platform.js';
import { locale, t } from './i18n.js';
import { bot, responsibleMachine, send } from './e2e.js';
import { layoutPanes } from './panes.js';
import { closeSideExcept, setPanelFoot } from './side.js';
import { confirmDialog } from './dialogs.js';
import { closeSettingsDialog, openSettingsDialog, rowButton } from './menus.js';
import { autosave, autosaved } from './autosave.js';
import { renderRoutineVault } from './editors.js';
import { refManagerName, renderPasswordManagers } from './password-managers.js';
import { renderEnvSync } from './env-sync.js';
import { renderVaultCare } from './vault-care.js';
import { resetClampLists } from './clamp-list.js';

/** The name as the backend takes it: an environment variable. */
const NAME = /^[A-Z][A-Z0-9_]{1,63}$/;
const VALUE_MIN = 6;

/** A round trash button to delete `what` (wish of the user, 2026-12-01: an icon, no word). */
function trashButton(what) {
    const b = node('button', 'round chats-close vault-trash', '');
    b.type = 'button';
    b.title = t('vault.deleteTitle', { name: what });
    b.setAttribute('aria-label', b.title);
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
    return b;
}

/**
 * A round button that moves a credential between the folder's .env and the global vault (wish of the user,
 * 2026-12-15); the arrow points where it goes. @param {string} title
 */
function moveButton(title) {
    const b = node('button', 'round chats-close vault-move', '');
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h11l-3-3M17 17H6l3 3"/></svg>';
    return b;
}

/** Id of the entry in the form, '' for a new one. */
let editing = '';
/** A save is on its way: the next list closes the form. */
let saving = false;

/** On a relay without accounts there is only the one person; otherwise the admins manage the vault. */
export const mayManageVault = () => !state.account || state.account.admin;

export function receiveVault(entries) {
    state.vault = entries;
    renderVault();
    if (saving) {
        saving = false;
        closeVaultForm();
        showSaved();
    }
}

/** An error of a vault request: shown in the form, which stays open. */
export function vaultError(message) {
    saving = false;
    el.vaultSave.disabled = false;
    el.vaultError.textContent = message;
    el.vaultError.hidden = !message;
}

function botsText(bots, e) {
    const missions = entryMissions(e).map((id) => state.missions.find((m) => m.id === id)?.name).filter(Boolean).map((n) => t('vault.missionNamed', { name: n }));
    if (!bots) return [t('vault.allBots'), ...missions].join(', ');
    const names = bots.map((id) => state.bots.find((b) => b.id === id)?.name ?? id);
    return [...names, ...missions].join(', ') || t('vault.noBot');
}

/** The fields of an entry as the app shows them; an entry from before is its one secret. */
const fieldsOf = (e) => (e.fields && e.fields.length ? e.fields : [{ id: 'main', label: '', name: e.name, secret: true, ...(e.ref ? { ref: e.ref } : {}) }]);

/** The website's host for the list ("kas.all-inkl.com"). */
function hostOf(url) {
    try { return new URL(url).host.replace(/^www\./, ''); } catch { return ''; }
}

/** The website's logo, or the title's first letter in its place. */
function logo(e) {
    if (e.icon && e.icon.startsWith('data:image/')) {
        const img = document.createElement('img');
        img.className = 'vault-logo';
        img.src = e.icon;
        img.alt = '';
        return img;
    }
    return node('span', 'vault-logo', (e.title || e.name || '?').trim().charAt(0).toUpperCase());
}

export function renderVault() {
    el.vaultBlock.hidden = !mayManageVault();
    if (el.vaultBlock.hidden) { renderEnvSync(); return; }
    const asleep = !state.online.length;
    el.vaultAsleep.hidden = !asleep;
    el.vaultAdd.disabled = asleep;
    el.vaultList.replaceChildren();
    const entries = sortedEntries();
    if (!entries.length) el.vaultList.appendChild(node('li', 'empty-small', t('vault.none')));
    for (const e of entries) el.vaultList.appendChild(entryRow(e, asleep, true));
    renderFolderList();
    renderSideGlobal();
    renderPasswordManagers();
    renderEnvSync();
    renderVaultCare();
}

const sortedEntries = () => [...(state.vault || [])].sort((a, b) => (a.title || a.name).localeCompare(b.title || b.name, locale()));

/** One entry of the global vault in a list: logo, title, website, fields, who may use it; "Edit" and, with `remove`, delete. */
function entryRow(e, asleep, withRemove) {
    const li = node('li');
    li.dataset.id = e.id;
    const text = node('div', 'd-text');
    const when = e.updatedAt ? new Date(e.updatedAt).toLocaleDateString(locale()) : '';
    // put there by a bot (vault_add): who, and where it took the value from
    const by = e.by ? t('vault.byBot', { bot: state.bots.find((b) => b.id === e.by)?.name ?? e.by }) + (e.source ? ` (${e.source})` : '') : '';
    const fields = fieldsOf(e);
    // the login's user name where there is one, the fields by their labels (or variables)
    const user = fields.find((x) => !x.secret && x.value);
    // an entry from before is shown by its one name already
    const what = fields.length > 1 || e.title ? fields.map((x) => x.label || x.name).join(', ') : '';
    // prepared by a bot (vault_add without a value): which values the user still has to type in
    const missing = fields.filter((x) => x.missing);
    // values fetched from a password manager: which one
    const from = [...new Set([e.ref, ...fields.map((x) => x.ref)].filter(Boolean).map(refManagerName))].map((name) => t('pm.from', { name })).join(', ');
    text.append(node('strong', '', e.title || e.name),
        node('span', '', [hostOf(e.url || ''), user ? user.value : '', what].filter(Boolean).join(' · ')),
        ...(missing.length ? [node('span', 'vault-missing', t('vault.valueMissing', { fields: missing.map((x) => x.label || x.name).join(', ') }))] : []),
        node('span', '', [e.note, from, botsText(e.bots, e), by, when].filter(Boolean).join(' · ')));
    const actions = node('div', 'account-actions');
    const edit = rowButton('pencil', t('rowOpen.edit', { name: e.title || e.name }), 'vault-edit');
    edit.disabled = asleep;
    edit.addEventListener('click', () => openVaultForm(e));
    actions.append(edit);
    if (withRemove) {
        const remove = trashButton(e.title || e.name);
        remove.disabled = asleep;
        remove.addEventListener('click', async () => {
            if (await confirmDialog(t('vault.deleteConfirm', { name: e.title || e.name }))) send({ type: 'vault_delete', id: e.id });
        });
        actions.append(remove);
    }
    li.append(logo(e), text, actions);
    return li;
}

/**
 * Whether a bot gets an entry, as the backend decides (vaultFor in local/src/vault.ts): every bot, the bot named, or a
 * mission not over that it leads or works in; the token of a hosting target goes to no bot.
 */
function botMayUse(e, botId) {
    if (e.gate) return false;
    if (e.bots === null || e.bots === undefined || e.bots.includes(botId)) return true;
    const mine = entryMissions(e);
    return (state.missions || []).some((m) => mine.includes(m.id) && !['completed', 'failed', 'cancelled'].includes(m.status)
        && (m.supervisor === botId || (m.team || []).some((x) => x.botId === botId)));
}

/** The panel's second part: the entries of the global vault the open bot may use, filtered by the search above. */
function renderSideGlobal() {
    if (!sideBot || el.vaultSide.hidden) return;
    const b = state.bots.find((x) => x.id === sideBot);
    if (!b) return;
    el.vaultSideGlobalHint.textContent = t('vaultSide.globalHint', { name: b.name });
    const words = el.vaultFolderSearch.value.toLowerCase().split(/\s+/).filter(Boolean);
    const mine = sortedEntries().filter((e) => botMayUse(e, b.id));
    // by title, website and the fields' labels and variables, never a value
    const hits = mine.filter((e) => words.every((w) => [e.title, e.name, e.url, e.note, ...fieldsOf(e).flatMap((x) => [x.label, x.name])]
        .some((s) => (s || '').toLowerCase().includes(w))));
    el.vaultSideGlobalList.replaceChildren();
    if (!mine.length) el.vaultSideGlobalList.appendChild(node('li', 'empty-small', t('vaultSide.globalNone')));
    else if (!hits.length) el.vaultSideGlobalList.appendChild(node('li', 'empty-small', t('vaultSide.globalNoHit')));
    const asleep = !state.online.length;
    for (const e of hits) {
        const row = entryRow(e, asleep, false);
        // into the .env of this bot's folder: the entry's fields become its variables, the entry leaves the vault
        const fromPm = [e.ref, ...fieldsOf(e).map((x) => x.ref || x.otp)].some(Boolean);
        if (b.folder && !e.gate && !fromPm) {
            const move = moveButton(t('vaultMove.toFolderTitle'));
            move.disabled = asleep;
            move.addEventListener('click', async () => {
                const others = e.bots === null ? t('vault.allBots') : (e.bots || []).filter((id) => state.bots.find((x) => x.id === id)?.folder !== b.folder).map((id) => state.bots.find((x) => x.id === id)?.name ?? id).join(', ');
                const ok = await confirmDialog(t('vaultMove.toFolderConfirm', { name: e.title || e.name, file: `${baseName(b.folder)}/.env`, vars: fieldsOf(e).map((x) => x.name).join(', ') })
                    + (others ? ` ${t('vaultMove.othersLose', { bots: others })}` : ''));
                if (ok) sendMove({ to: 'folder', entryId: e.id });
            });
            row.querySelector('.account-actions')?.append(move);
        }
        el.vaultSideGlobalList.appendChild(row);
    }
}

// ---- The vault of a folder: its .env, on the folder's machine (local/src/vault-folder.ts). There is no copy: the page
// shows the file as the machine reads it now and every change is written into the file at once.

/** The folder whose page is open: a bot working in it names it to its machine. */
let folderOpen = /** @type {{ botId: string, folder: string, machine: string } | null} */ (null);
/** The last report of each folder's vault, by machine and folder. */
const folderViews = new Map();
const folderKey = (machine, folder) => `${machine}|${folder}`;
const baseName = (folder) => folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || folder;

/** The bots' folders, each once per machine, with the bots working there. */
function botFolders() {
    const groups = new Map();
    for (const b of state.bots) {
        if (!b.folder) continue;
        const key = folderKey(b.machine || '', b.folder);
        const g = groups.get(key) || { folder: b.folder, machine: b.machine || '', bots: [] };
        g.bots.push(b);
        groups.set(key, g);
    }
    return [...groups.values()].sort((a, b) => baseName(a.folder).localeCompare(baseName(b.folder), locale()));
}

/** The folders under the vault's entries; one opens its page. A folder whose machine sleeps cannot be read. */
function renderFolderList() {
    el.vaultFolders.replaceChildren();
    const list = botFolders();
    if (!list.length) el.vaultFolders.appendChild(node('li', 'empty-small', t('vaultFolder.none')));
    for (const g of list) {
        const li = node('li');
        const awake = g.bots.map((b) => responsibleMachine(b)).find(Boolean);
        const text = node('div', 'd-text');
        const seen = folderViews.get(folderKey(g.machine, g.folder));
        const count = seen ? (seen.exists ? t('vaultFolder.count', { n: String(seen.vars.length) }) : t('vaultFolder.noFile')) : '';
        text.append(node('strong', '', baseName(g.folder)),
            node('span', '', [g.folder, g.machine ? g.machine.toUpperCase() : '', count].filter(Boolean).join(' · ')),
            node('span', '', g.bots.map((b) => b.name).join(', ')));
        const open = rowButton('key', awake ? t('rowOpen.folderVault', { name: baseName(g.folder) }) : t('files.asleep'), 'vault-folder-open');
        open.disabled = !awake;
        open.addEventListener('click', () => openFolderVault(g.bots[0].id));
        const actions = node('div', 'account-actions');
        actions.append(open);
        li.append(text, actions);
        el.vaultFolders.appendChild(li);
    }
}

/** Where "Create" stands in the settings; in the chat menu it goes to the bar at the bottom like every panel's actions. */
const addHome = el.vaultFolderAdd.parentElement;

/** @param {boolean} inPanel */
function placeAdd(inPanel) {
    el.vaultFolderAdd.className = inPanel ? 'btn' : 'primary';
    // the headings and the global vault only in the column: the settings list the global entries on their own page
    el.vaultFolderHead.hidden = !inPanel;
    el.vaultSideGlobal.hidden = !inPanel;
    if (inPanel) setPanelFoot(el.vaultSide, [el.vaultFolderAdd]);
    else {
        setPanelFoot(el.vaultSide, []);
        addHome?.appendChild(el.vaultFolderAdd);
    }
}

/** Opens the vault of a bot's folder as a page of its own; its machine answers with the file as it is. */
export function openFolderVault(botId) {
    const b = state.bots.find((x) => x.id === botId);
    if (!b) return;
    // one page, two places: it leaves the column for the settings
    if (!el.vaultSide.hidden) closeVaultSide();
    placeAdd(false);
    loadFolder(b);
    openSettingsDialog(t('vaultFolder.pageTitle', { name: baseName(b.folder) }), el.vaultFolderPage, true);
}

/** The bot whose folder the column's panel shows; null while it is closed. */
let sideBot = /** @type {string | null} */ (null);

/** Whether the column's panel shows this chat's folder (side.js). @param {string | null | undefined} chatId */
export const vaultSideOpenFor = (chatId) => !el.vaultSide.hidden && Boolean(chatId) && sideBot === bot(chatId)?.id;

/** The tab "Vault" of the column next to the chat: the vault of the open bot's folder (wish of the user, 2026-11-30). */
export function openVaultSide(chatId) {
    const b = bot(chatId);
    if (!b) return;
    closeSideExcept('vault');
    // shown in the settings right now: it comes back into the panel
    closeSettingsDialog(el.vaultFolderPage);
    sideBot = b.id;
    el.vaultSide.hidden = false;
    el.vaultFolderPage.hidden = false;
    placeAdd(true);
    loadFolder(b);
    renderSideGlobal();
    layoutPanes();
}

/** Closes the panel (closeDialog(el.vaultSide) lands here). */
export function closeVaultSide() {
    el.vaultSide.hidden = true;
    sideBot = null;
    folderOpen = null;
    layoutPanes();
}

/** Fills the page for a bot's folder and asks its machine for the .env as it is. */
function loadFolder(b) {
    const botId = b.id;
    const machine = responsibleMachine(b);
    folderOpen = { botId, folder: b.folder, machine: machine || '' };
    openVars.clear();
    // another folder (or the page opened anew): its lists fold again
    resetClampLists(el.vaultFolderPage);
    // the file the values are: the folder's .env (wish of the user, 2026-12-01)
    el.vaultFolderPath.textContent = [`${b.folder.replace(/[\\/]+$/, '')}/.env`, b.machine ? b.machine.toUpperCase() : ''].filter(Boolean).join(' · ');
    el.vaultFolderSearch.value = '';
    el.vaultFolderName.value = '';
    el.vaultFolderValue.value = '';
    el.vaultFolderSecret.checked = true;
    el.vaultFolderValue.type = 'password';
    folderError(machine ? '' : t('files.asleep'));
    el.vaultFolderVars.replaceChildren(node('li', 'empty-small', t('files.loading')));
    if (machine) send({ type: 'vault_folder', botId }, machine);
}

function folderError(message) {
    el.vaultFolderError.textContent = message;
    el.vaultFolderError.hidden = !message;
}

/** connection.js: an error of a request about a folder's vault, shown on its page. */
export function vaultFolderError(message) {
    if (folderOpen) folderError(message);
    else toast(message);
}

/** connection.js: a machine reports a folder's vault, asked for or after a change (from any device or a bot). */
export function receiveVaultFolder(f) {
    const b = state.bots.find((x) => x.id === f.botId);
    folderViews.set(folderKey(b ? b.machine || '' : '', f.folder), f);
    if (!el.vaultBlock.hidden) renderFolderList();
    renderRoutineVault();
    if (folderOpen && folderOpen.folder === f.folder && !el.vaultFolderPage.hidden) renderFolderPage(f);
}

/** Asks the machine of a bot for its folder's .env, so credentialsOf knows its variables. */
export function askFolderVars(b) {
    const machine = responsibleMachine(b);
    if (machine) send({ type: 'vault_folder', botId: b.id }, machine);
}

/**
 * The names of the credentials a bot gets, as its backend picks them (vaultEnv in local/src/vault.ts): the vault entries
 * for it, those of its missions, and the variables of its folder's .env as far as its machine has told them.
 */
export function credentialsOf(b) {
    const mine = (state.missions || []).filter((m) => !['completed', 'failed', 'cancelled'].includes(m.status) && (m.supervisor === b.id || (m.team || []).some((x) => x.botId === b.id))).map((m) => m.id);
    const entries = (state.vault || []).filter((e) => !e.gate && (!e.bots || e.bots.includes(b.id) || entryMissions(e).some((id) => mine.includes(id))));
    const vars = folderViews.get(folderKey(b.machine || '', b.folder))?.vars || [];
    return [...new Set([...entries.flatMap((e) => (e.fields || [{ name: e.name }]).map((f) => f.name)), ...vars.filter((v) => !v.reserved).map((v) => v.name)])].sort();
}

/** vault_move to the machine of the open folder; it answers with the vault and the folder's .env. */
function sendMove(frame) {
    sendFolder({ type: 'vault_move', ...frame });
}

function sendFolder(frame) {
    if (!folderOpen) return;
    if (!folderOpen.machine) { folderError(t('files.asleep')); return; }
    folderError('');
    send({ ...frame, botId: folderOpen.botId }, folderOpen.machine);
}

/** The last report the page drew, to filter it again while the search is typed. */
let shownFolder = null;

/** The search above the variables. */
export function searchFolderVars() {
    if (shownFolder) renderFolderPage(shownFolder);
    renderSideGlobal();
}

/** The variables whose card is open for editing, by name; they stay open when the machine reports the file again. */
const openVars = new Set();

/**
 * One card per variable, like an entry of the global vault (wish of the user, 2026-12-15): the name, its value (a
 * secret only as dots, never shown), "Edit" and delete. "Edit" opens the card: the value to type, "Save", "secret".
 */
function renderFolderPage(f) {
    // the row in use keeps the focus and what is typed in it but not yet sent
    const active = /** @type {HTMLInputElement | null} */ (el.vaultFolderVars.contains(document.activeElement) ? document.activeElement : null);
    const kept = active && { name: /** @type {HTMLElement} */ (active.closest('li')).dataset.name, value: active.className === 'vf-value' ? active.value : null, cls: active.className };
    el.vaultFolderVars.replaceChildren();
    shownFolder = f;
    const words = el.vaultFolderSearch.value.toLowerCase().split(/\s+/).filter(Boolean);
    // three rows and "Show N more" like every list (clamp-list.js); a search shows every hit
    el.vaultFolderVars.toggleAttribute('data-clamp-off', words.length > 0);
    // by name, and by value where it is shown (a host, a port), never a secret's
    const vars = f.vars.filter((x) => words.every((w) => x.name.toLowerCase().includes(w) || (!x.secret && (x.value || '').toLowerCase().includes(w))));
    if (!f.vars.length) el.vaultFolderVars.appendChild(node('li', 'empty-small', t(f.exists ? 'vaultFolder.empty' : 'vaultFolder.noFileYet')));
    else if (!vars.length) el.vaultFolderVars.appendChild(node('li', 'empty-small', t('vaultFolder.noHit')));
    for (const v of vars) {
        const li = node('li', 'vault-folder-var');
        li.dataset.name = v.name;
        const field = node('label', 'vault-folder-field');
        const head = node('strong', '', v.name);
        const shown = node('span', 'vault-folder-shown', v.secret ? `${t('vaultFolder.secret')} · ••••••••` : v.value || '–');
        const text = node('div', 'd-text');
        text.append(head, shown);
        if (v.reserved) {
            const tag = node('span', 'vault-tag', t('vaultFolder.reserved'));
            tag.title = t('vaultFolder.reservedTitle');
            head.append(' ', tag);
        }
        const value = document.createElement('input');
        value.type = v.secret ? 'password' : 'text';
        value.className = 'vf-value';
        value.autocomplete = 'off';
        value.spellcheck = false;
        value.maxLength = 4000;
        value.setAttribute('aria-label', t('vaultFolder.value'));
        if (v.secret) value.placeholder = '••••••••';
        else value.value = v.value ?? '';
        // a button "Save" while the value differs from the stored one (wish of the user, 2026-12-01: a secret typed blind
        // wants a clear end); Enter does the same, leaving the field too; a secret left empty stays as it is
        const save = node('button', 'btn small vf-save', t('common.save'));
        save.type = 'button';
        save.hidden = true;
        let sent = v.secret ? '' : v.value ?? '';
        const dirty = () => (v.secret ? value.value !== '' : value.value !== (v.value ?? '')) && value.value !== sent;
        const commit = () => {
            if (!dirty()) return;
            sent = value.value;
            save.hidden = true;
            sendFolder({ type: 'vault_folder_save', name: v.name, value: value.value });
        };
        value.addEventListener('input', () => { save.hidden = !dirty(); });
        value.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); commit(); } });
        value.addEventListener('change', commit);
        // the field's blur would come first and hide the button under the pointer: the press keeps the focus
        save.addEventListener('pointerdown', (ev) => ev.preventDefault());
        save.addEventListener('click', commit);
        const check = node('label', 'check');
        const secret = document.createElement('input');
        secret.type = 'checkbox';
        secret.checked = v.secret;
        secret.addEventListener('change', () => sendFolder({ type: 'vault_folder_save', name: v.name, secret: secret.checked }));
        check.append(secret, document.createTextNode(` ${t('vaultFolder.secret')}`));
        const remove = trashButton(v.name);
        remove.addEventListener('click', async () => {
            if (await confirmDialog(t('vaultFolder.deleteConfirm', { name: v.name }))) sendFolder({ type: 'vault_folder_delete', name: v.name });
        });
        field.append(value);
        // open: one line of value, "Save" and "secret" below the card's head
        const row = node('div', 'vault-folder-input');
        row.append(field, save, check);
        const open = () => openVars.has(v.name);
        const edit = node('button', 'btn small vf-edit', '');
        edit.type = 'button';
        const show = () => {
            row.hidden = !open();
            li.classList.toggle('open', open());
            edit.textContent = t(open() ? 'common.close' : 'vault.edit');
            edit.setAttribute('aria-expanded', String(open()));
        };
        edit.addEventListener('click', () => {
            if (open()) openVars.delete(v.name);
            else openVars.add(v.name);
            show();
            if (open()) value.focus();
        });
        show();
        const actions = node('div', 'account-actions');
        actions.append(edit);
        // into the global vault, for the bots of this folder; only in the column, where both stand side by side
        if (!v.reserved && sideBot) {
            const move = moveButton(t('vaultMove.toGlobalTitle'));
            move.addEventListener('click', async () => {
                const bots = state.bots.filter((x) => x.folder === f.folder).map((x) => x.name).join(', ');
                const ok = await confirmDialog(t('vaultMove.toGlobalConfirm', { name: v.name, bots }) + (f.template ? ` ${t('vaultMove.template')}` : ''));
                if (ok) sendMove({ to: 'global', name: v.name });
            });
            actions.append(move);
        }
        actions.append(remove);
        const top = node('div', 'vault-folder-head');
        top.append(text, actions);
        li.append(top, row);
        el.vaultFolderVars.appendChild(li);
        if (kept && kept.name === v.name) {
            if (kept.value !== null) { value.value = kept.value; save.hidden = !dirty(); }
            /** @type {HTMLElement | null} */ (kept.cls === 'vf-value' ? value : kept.cls.includes('vault-trash') ? remove : kept.cls.includes('vf-edit') ? edit : secret)?.focus();
        }
    }
}

/** The new variable of the page: added to the .env (which the machine creates when there is none). */
export function addFolderVar() {
    const name = el.vaultFolderName.value.trim();
    if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(name)) {
        folderError(t('vaultFolder.nameInvalid'));
        el.vaultFolderName.focus();
        return;
    }
    const value = el.vaultFolderValue.value;
    sendFolder({ type: 'vault_folder_save', name, value, secret: el.vaultFolderSecret.checked });
    el.vaultFolderName.value = '';
    el.vaultFolderValue.value = '';
    el.vaultFolderName.focus();
}

/** "Secret" of the new variable: a password field while it is one. */
export function folderSecretChanged() {
    el.vaultFolderValue.type = el.vaultFolderSecret.checked ? 'password' : 'text';
}

/** The bots to tick: every bot of the account, the ones of the entry ticked. */
function botChoices(chosen) {
    const legend = el.vaultBotList.querySelector('legend');
    el.vaultBotList.replaceChildren(legend);
    for (const b of state.bots) {
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = b.id;
        cb.checked = !!chosen && chosen.includes(b.id);
        l.append(cb, document.createTextNode(` ${b.name}${b.area || b.role ? ' – ' + (b.area || b.role) : ''}`));
        el.vaultBotList.appendChild(l);
    }
    el.vaultBotList.append(...hiddenTicks(chosen));
}

/** Missions that are not over, the entry's ticked; their whole team may use it. Hidden without missions. */
function missionChoices(chosen) {
    const legend = el.vaultMissionList.querySelector('legend');
    el.vaultMissionList.replaceChildren(legend);
    const list = (state.missions || []).filter((m) => !['completed', 'failed', 'cancelled'].includes(m.status) || (chosen || []).includes(m.id));
    for (const m of list) {
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = m.id;
        cb.checked = (chosen || []).includes(m.id);
        l.append(cb, document.createTextNode(` ${m.name}`));
        el.vaultMissionList.appendChild(l);
    }
    el.vaultMissionList.hidden = !list.length;
}

/** The missions of an entry: named on it, or attached by a mission from before (Mission.vault). */
export function entryMissions(e) {
    return (state.missions || []).filter((m) => (e.missions || []).includes(m.id) || (m.vault || []).includes(e.id)).map((m) => m.id);
}

export function vaultBotsChanged() {
    el.vaultBotList.hidden = el.vaultBots.value !== 'some';
}

/** The variable a field gets from the entry's title and its label, until one is typed: "All-Inkl" + "Passwort" → ALL_INKL_PASSWORD. */
const LABEL_WORDS = { benutzername: 'USER', username: 'USER', 'user name': 'USER', benutzer: 'USER', user: 'USER', login: 'LOGIN', passwort: 'PASSWORD', password: 'PASSWORD', einmalpasswort: 'OTP', 'one-time password': 'OTP', kennwort: 'PASSWORD', 'api-key': 'API_KEY', 'api-token': 'API_TOKEN', token: 'TOKEN', 'e-mail': 'EMAIL', email: 'EMAIL' };
const toName = (text) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
function suggestedName(label) {
    const base = toName(el.vaultTitle.value);
    const part = LABEL_WORDS[label.trim().toLowerCase()] || toName(label);
    const name = [base, part].filter(Boolean).join('_');
    return /^[0-9]/.test(name) ? `X_${name}` : name.slice(0, 64);
}

/** Per field row of the form: fills its variable from title and label until one is typed. */
const followers = new WeakMap();

/** The field for the one-time password (2FA) of the entry, once; the codes are the backend's work (local/src/otp.ts). */
export function addVaultOtp() {
    addVaultField({ id: '', label: t('vault.fieldOtp'), name: suggestedName(t('vault.fieldOtp')), secret: true, otp: true, missing: true }).querySelector('input.vf-value')?.focus();
}

/** Offered while the form has none. */
const renderOtpAdd = () => { el.vaultOtpAdd.hidden = Boolean(el.vaultFields.querySelector('.vault-field.otp')); };

/** One field of the form: label, value (a password field for a secret), the variable and the switch "secret". */
export function addVaultField(field = null, focus = true) {
    const row = node('div', 'vault-field');
    row.dataset.id = field ? field.id : '';
    const input = (cls, type, attrs = {}) => {
        const i = document.createElement('input');
        i.type = type;
        i.className = cls;
        i.autocomplete = 'off';
        Object.assign(i, attrs);
        return i;
    };
    const labelled = (key, i, cls = '') => {
        const l = node('label', cls);
        l.append(node('span', '', t(key)), i);
        return l;
    };
    const label = input('vf-label', 'text', { maxLength: 40, value: field ? field.label : '' });
    const secret = input('vf-secret', 'checkbox', { checked: field ? field.secret : true });
    // a stored secret is never shown: left empty it stays as it is; a reference into a password manager is no secret
    const value = input('vf-value', secret.checked && !(field && field.ref) ? 'password' : 'text', { value: field ? field.ref || (field.secret ? '' : field.value || '') : '' });
    if (field && field.missing) value.placeholder = t('vault.valueEnter');
    else if (field && field.secret) value.placeholder = t('vault.valueKeep');
    const name = input('vf-name', 'text', { maxLength: 64, spellcheck: false, value: field ? field.name : '' });
    name.autocapitalize = 'characters';
    // the variable follows title and label until one is typed in
    let typed = Boolean(field && field.name && field.id);
    const follow = () => { if (!typed) name.value = suggestedName(label.value); };
    label.addEventListener('input', follow);
    name.addEventListener('input', () => { typed = true; });
    followers.set(row, follow);
    secret.addEventListener('change', () => { value.type = secret.checked ? 'password' : 'text'; });
    // the trash can, like deleting an entry: a cross read as "clear the value" and took fields away (2026-12-07)
    const remove = trashButton('');
    remove.title = t('vault.fieldRemove');
    remove.setAttribute('aria-label', remove.title);
    remove.addEventListener('click', () => { row.remove(); renderOtpAdd(); });
    const check = node('label', 'check');
    check.append(secret, document.createTextNode(` ${t('vault.fieldSecret')}`));
    row.append(labelled('vault.fieldLabel', label), labelled('vault.fieldValue', value, 'vault-field-value'), remove, labelled('vault.fieldName', name, 'vault-field-name'), check);
    el.vaultFields.appendChild(row);
    if (focus && !field) label.focus();
    if (field && field.missing) row.classList.add('missing');
    if (field && field.otp) {
        // no variable for the bots and always a secret: only what the website shows is asked for
        row.classList.add('otp');
        check.hidden = true;
        const nameRow = /** @type {HTMLElement | null} */ (row.querySelector('.vault-field-name'));
        if (nameRow) nameRow.hidden = true;
        value.placeholder = t(field.missing ? 'vault.otpEnter' : 'vault.valueKeep');
        row.append(node('p', 'hint vault-otp-hint', t('vault.otpHint')));
    }
    renderOtpAdd();
    return row;
}

/** The form for a new entry (user name and password to start with), or for `entry`: a secret stays unless a new one is typed. */
export function openVaultForm(entry = null) {
    editing = entry ? entry.id : '';
    el.vaultTitle.value = entry ? entry.title || '' : '';
    el.vaultUrl.value = entry ? entry.url || '' : '';
    el.vaultNote.value = entry ? entry.note : '';
    el.vaultFields.replaceChildren();
    if (entry) for (const f of fieldsOf(entry)) addVaultField(f, false);
    else {
        const user = addVaultField(null, false);
        user.querySelector('.vf-label').value = t('vault.fieldUser');
        user.querySelector('.vf-secret').checked = false;
        user.querySelector('.vf-value').type = 'text';
        addVaultField(null, false).querySelector('.vf-label').value = t('vault.fieldPassword');
    }
    // a new entry: the variables follow the title as it is typed
    el.vaultTitle.oninput = () => { for (const r of el.vaultFields.children) followers.get(r)?.(); };
    el.vaultBots.value = entry && entry.bots ? 'some' : 'all';
    botChoices(entry ? entry.bots : null);
    missionChoices(entry ? entryMissions(entry) : []);
    vaultBotsChanged();
    vaultError('');
    openSettingsDialog(t(entry ? 'vault.editTitle' : 'vault.addTitle'), el.vaultForm, true);
    autosaved.vault?.reset();
    // a prepared entry is opened to type its value in
    focusFirst(/** @type {HTMLElement | null} */ (el.vaultFields.querySelector('.vault-field.missing .vf-value')) ?? el.vaultTitle);
}

export function closeVaultForm() {
    closeSettingsDialog(el.vaultForm);
    el.vaultForm.hidden = true;
    el.vaultFields.replaceChildren();
    el.vaultSave.disabled = false;
    editing = '';
}

/** Sends the entry as the form holds it; false with the reason when it is not complete. `auto`: saved by itself, the form stays. */
export function saveVaultEntry(auto = false) {
    const fail = (key, input, params) => { vaultError(t(key, params)); if (!auto) input?.focus(); return false; };
    const title = el.vaultTitle.value.trim();
    if (!title) return fail('vault.titleMissing', el.vaultTitle);
    let url = el.vaultUrl.value.trim();
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (url && !URL.canParse(url)) return fail('vault.urlInvalid', el.vaultUrl);
    const old = editing ? (state.vault || []).find((e) => e.id === editing) : null;
    const stored = old ? fieldsOf(old) : [];
    const fields = [];
    for (const row of el.vaultFields.children) {
        const get = (cls) => /** @type {HTMLInputElement} */ (row.querySelector(cls));
        const label = get('.vf-label').value.trim();
        const value = get('.vf-value').value;
        const secret = get('.vf-secret').checked;
        const name = get('.vf-name').value.trim().toUpperCase();
        get('.vf-name').value = name;
        const id = /** @type {HTMLElement} */ (row).dataset.id || '';
        const had = stored.find((f) => f.id === id);
        // a row left empty is dropped; a stored secret left empty keeps its value, a prepared field stays prepared
        if (!value && !(had && (had.missing || (had.secret && secret)))) {
            // a one-time password not pasted yet does not hold up the rest
            if ((!name && !label) || (!had && row.classList.contains('otp'))) continue;
            if (!had) return fail('vault.fieldsMissing', get('.vf-value'));
        }
        if (!NAME.test(name)) return fail('vault.nameInvalid', get('.vf-name'));
        if (secret && value && value.length < VALUE_MIN) return fail('vault.valueShort', get('.vf-value'), { min: String(VALUE_MIN) });
        fields.push({ id, label, name, secret, ...(value ? { value, ...(row.classList.contains('otp') ? { otp: true } : {}) } : {}) });
    }
    if (!fields.length) return fail('vault.fieldsMissing');
    if (new Set(fields.map((f) => f.name)).size !== fields.length) return fail('vault.nameDouble');
    const bots = el.vaultBots.value === 'all' ? null : [...el.vaultBotList.querySelectorAll('input:checked')].map((cb) => /** @type {HTMLInputElement} */ (cb).value);
    vaultError('');
    // saved by itself: the form stays open, the list that comes back redraws only the list
    if (!auto) {
        saving = true;
        el.vaultSave.disabled = true;
    }
    // Only with a choice shown: an entry saved without one keeps its missions
    const missions = el.vaultMissionList.hidden ? undefined : [...el.vaultMissionList.querySelectorAll('input:checked')].map((cb) => /** @type {HTMLInputElement} */ (cb).value);
    const main = fields.find((f) => f.secret) || fields[0];
    send({ type: 'vault_save', entry: { id: editing, name: main.name, title, url, fields, note: el.vaultNote.value.trim(), bots, ...(missions ? { missions } : {}) } });
    return true;
}

// An entry that exists saves every change by itself; a new one is created with the button
autosaved.vault = autosave(el.vaultForm, {
    closer: el.vaultForm, enabled: () => Boolean(editing), observe: el.vaultFields, save: () => saveVaultEntry(true),
    snapshot: () => JSON.stringify([...el.vaultForm.querySelectorAll('input, select, textarea')].map((x) => {
        const i = /** @type {HTMLInputElement} */ (x);
        return i.type === 'checkbox' ? i.checked : i.value;
    })),
});
