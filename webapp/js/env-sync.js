/* OpenFolk web app: the .env files kept alike on the machines (local/src/env-sync.ts; wish of the user, 2026-12-28).
   Setup › Vault › "Sync between machines": per machine whether it takes part, with which machines and folders, what
   waits for the user and what was written lately. Names and folders only: a value never reaches the app. */
import { el, node, state } from './core.js';
import { locale, t } from './i18n.js';
import { send } from './e2e.js';
import { confirmDialog } from './dialogs.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const select = (/** @type {string} */ id) => /** @type {HTMLSelectElement} */ (document.getElementById(id));

/** The last report of each machine. */
const views = new Map();
/** The connections already asked: a machine is asked once while it stays awake. */
const asked = new Set();
/** The machine the block shows. */
let shown = '';

const upper = (/** @type {string} */ m) => m.toUpperCase();

/** connection.js: a machine reports its .env sync. */
export function receiveEnvSync(f) {
    views.set(f.view.machine, f.view);
    renderEnvSync();
}

/** connection.js: the machine refused (what was shown is out of date): it is asked again. */
export function envSyncError(message) {
    const p = $('settings-env-sync-error');
    p.textContent = message;
    p.hidden = false;
    asked.clear();
    renderEnvSync();
}

/** connection.js: a secret was replaced in one folder and its old value stands elsewhere on that machine. */
export async function receiveEnvSame(f) {
    const places = f.places.map((x) => `${x.folder.replace(/\\/g, '/').split('/').slice(-2).join('/')}: ${x.name}`).join(', ');
    if (await confirmDialog(t('envSync.same', { name: f.name, n: String(f.places.length), places }))) send({ type: 'env_same_apply', id: f.id }, f.machine);
}

function save(change) {
    $('settings-env-sync-error').hidden = true;
    send({ type: 'env_sync_save', ...change }, shown);
}

/** A list of ticks; `change` gets the names ticked. */
function ticks(box, names, chosen, label, change) {
    box.replaceChildren(...names.map((name) => {
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = name;
        cb.checked = chosen.has(name);
        cb.addEventListener('change', () => change([...box.querySelectorAll('input:checked')].map((x) => /** @type {HTMLInputElement} */ (x).value)));
        l.append(cb, document.createTextNode(` ${label(name)}`));
        return l;
    }));
}

function button(text, act) {
    const b = node('button', 'btn small', text);
    b.type = 'button';
    b.addEventListener('click', () => { b.disabled = true; $('settings-env-sync-error').hidden = true; act(); });
    return b;
}

function row(name, detail, buttons) {
    const li = node('li');
    const text = node('div', 'd-text');
    text.append(node('strong', '', name), node('span', '', detail));
    const actions = node('div', 'account-actions');
    actions.append(...buttons);
    li.append(text, actions);
    return li;
}

export function renderEnvSync() {
    const block = $('settings-env-sync');
    if (!block) return;
    for (const m of asked) if (!state.online.includes(m)) { asked.delete(m); views.delete(m); }
    // of use from the second machine on
    block.hidden = el.vaultBlock.hidden || state.online.length + [...views.values()].flatMap((v) => v.peers).filter((m) => !state.online.includes(m)).length < 2;
    if (block.hidden) return;
    for (const m of state.online) if (!asked.has(m)) { asked.add(m); send({ type: 'env_sync' }, m); }
    if (!state.online.includes(shown)) shown = state.online[0] || '';
    const machine = select('settings-env-sync-machine');
    machine.replaceChildren(...state.online.map((m) => { const o = document.createElement('option'); o.value = m; o.textContent = upper(m); return o; }));
    machine.value = shown;
    const v = views.get(shown);
    $('settings-env-sync-body').hidden = !v;
    if (!v) return;
    const mode = select('settings-env-sync-mode');
    mode.value = v.mode;
    $('settings-env-sync-details').hidden = v.mode === 'off';
    const others = [...new Set([...state.online, ...v.peers])].filter((m) => m !== shown).sort();
    ticks($('settings-env-sync-peers'), others, new Set(v.peers), (m) => `${upper(m)} · ${peerState(v, m)}`, (peers) => save({ peers }));
    const off = new Set(v.off);
    ticks($('settings-env-sync-folders'), v.folders, new Set(v.folders.filter((f) => !off.has(f))), (f) => f,
        // folders left out that are not on this machine now stay left out
        (on) => save({ off: [...v.off.filter((f) => !v.folders.includes(f)), ...v.folders.filter((f) => !on.includes(f))] }));
    $('settings-env-sync-folders-title').textContent = t('envSync.folders', { on: String(v.folders.filter((f) => !off.has(f)).length), n: String(v.folders.length) });

    const issues = $('settings-env-sync-issues');
    const rank = { conflict: 0, failed: 1, pending: 2, missing: 3 };
    issues.replaceChildren(...[...v.issues].sort((a, b) => rank[a.kind] - rank[b.kind] || a.folder.localeCompare(b.folder)).map((i) => {
        const both = v.mode === 'on' && views.get(i.machine)?.mode === 'on';
        const take = (to, from) => () => send({ type: 'env_sync_take', from, folder: i.folder, name: i.name }, to);
        const buttons = !both ? [] : i.kind === 'conflict'
            ? [button(t('envSync.takeOf', { machine: upper(shown) }), take(i.machine, shown)), button(t('envSync.takeOf', { machine: upper(i.machine) }), take(shown, i.machine))]
            : i.kind === 'missing' ? [button(t('envSync.take'), take(shown, i.machine))] : [];
        return row(i.name, `${i.folder} · ${t(`envSync.kind.${i.kind}`, { machine: upper(i.machine) })}`, buttons);
    }));
    if (!v.issues.length) issues.replaceChildren(node('li', 'empty-small', t('envSync.noIssues')));

    const taken = $('settings-env-sync-taken');
    taken.replaceChildren(...v.taken.map((x) => row(x.name, `${x.folder} · ${upper(x.from)} · ${new Date(x.at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })}`,
        x.undo ? [button(t('envSync.undo'), async () => {
            if (await confirmDialog(t('envSync.undoConfirm', { name: x.name }))) send({ type: 'env_sync_undo', id: x.id }, v.machine);
            else renderEnvSync();
        })] : [])));
    $('settings-env-sync-taken-title').hidden = !v.taken.length;
}

/** What stands between this machine and another one, in words. */
function peerState(v, m) {
    if (!state.online.includes(m)) return t('envSync.peer.asleep');
    const other = views.get(m);
    if (!other) return t('envSync.peer.unknown');
    if (!v.peers.includes(m)) return t('envSync.peer.notHere');
    if (other.mode === 'off' || !other.peers.includes(shown)) return t('envSync.peer.notThere');
    return v.compared[m] ? t('envSync.peer.compared', { time: new Date(v.compared[m]).toLocaleTimeString(locale(), { timeStyle: 'short' }) }) : t('envSync.peer.waiting');
}

/** The block's controls (start.js). */
export function setupEnvSync() {
    select('settings-env-sync-machine').addEventListener('change', (ev) => { shown = /** @type {HTMLSelectElement} */ (ev.target).value; renderEnvSync(); });
    select('settings-env-sync-mode').addEventListener('change', (ev) => save({ mode: /** @type {HTMLSelectElement} */ (ev.target).value }));
}
