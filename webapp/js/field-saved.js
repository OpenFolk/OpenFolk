/* OpenFolk web app: "Saved" right at the field that was changed (wish of the user, 2026-12-10; everywhere since
   2026-12-28). Nothing in OpenFolk has a Save button; a change saves by itself. The field gets a green frame and a check
   for two seconds once its change is saved, "Saved" beside its label where it has one, so the eye finds it where it
   looked; refused, or without a connection, the same in red with "Not saved".
   A field needs nothing for it: send() (e2e.js) hands every frame to expectSaved(), which remembers the field changed
   just before, and connection.js hands every answer to saveAnswered(). A new kind of save gets a line in SAVES; one that
   only this device keeps calls showSaved(). */
import { node, toast } from './core.js';
import { t } from './i18n.js';

/** How long after its change a field still counts as the one just saved, when a save says so itself (showSaved). */
const RECENT_MS = 15_000;
/** How soon after its change a frame is that field's save: longer than every pause after typing. */
const SEND_MS = 3000;
/** An answer later than this belongs to something else. */
const ANSWER_MS = 20_000;
const SHOW_MS = 2200;
const FAILED_MS = 6000;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';

/**
 * The frames that save something, with the frame that answers them once it is stored. '' for the two whose answer
 * settings.js follows itself (settingsSaved, with a toast where no field was changed): here only their refusal counts.
 * @type {Record<string, string>}
 */
const SAVES = {
    settings_save: '', machine_settings_save: '',
    bot_save: 'bots', bot_skill: 'bots', bot_connectors: 'bots', group_save: 'bots', category_save: 'bots', conversation_rename: 'bots',
    routine_save: 'routines', knowledge_save: 'bot_info', task_change: 'tasks', file_write: 'file_written',
    mission_save: 'mission_saved', mission_task_save: 'missions',
    vault_save: 'vault', vault_folder_save: 'vault_folder', password_manager_save: 'password_managers', env_sync_save: 'env_sync', hosting_save: 'hosting',
    engine_default_model: 'machine_settings', engine_default_effort: 'machine_settings', claude_signins_save: 'claude_signins', codex_signins_save: 'codex_signins',
    account_update: 'accounts', account_folders_save: 'account_folders', setup_save: 'setups',
    contact_policy: 'contacts', federation_set: 'federation', mailbox_set: 'federation', push_settings: 'push_settings', mcp_toggle: 'context_detail',
};

/** @typedef {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} Field */
/**
 * A field and how to find it again: many lists are drawn anew with the very answer that says it is saved.
 * @typedef {{ field: Field, root: string, key: string, index: number, count: number }} Spot
 */

/** @type {{ field: Field, at: number } | null} */
let last = null;
/** Saves on their way. @type {{ request: string, answer: string, machine?: string, spot: Spot, at: number }[]} */
let waiting = [];
/** The mark shown now. @type {{ spot: Spot, failed: boolean, until: number, on: HTMLElement, mark: HTMLElement } | null} */
let shown = null;
let hideTimer = 0;

/** @param {EventTarget | null} f @returns {f is Field} */
const isField = (f) => f instanceof HTMLInputElement || f instanceof HTMLSelectElement || f instanceof HTMLTextAreaElement;

/**
 * Remembers the field a change came from; the whole document is listened to (setupFieldSaved). Called directly by a form
 * whose save waits for a pause (the field typed in, also after a tap elsewhere) or that passes a change on to another field.
 * @param {EventTarget | null | undefined} f
 */
export function noteField(f) {
    if (!f || !isField(f)) return;
    // searches and the composer are no settings
    if (f instanceof HTMLInputElement && (f.type === 'search' || f.type === 'file')) return;
    // nor is the name asked for at the mailbox: its own form says whether it was given (relay-chats.js)
    if (f.closest('.composer, .chat-search, .side-search, .palette, .mailbox-form')) return;
    last = { field: f, at: Date.now() };
}

export function setupFieldSaved() {
    // a click on something that is no field (a swatch, a button) makes its save no field's: a toast then
    document.addEventListener('pointerdown', (ev) => {
        if (!(ev.target instanceof Element) || !ev.target.closest('label, input, select, textarea')) last = null;
    }, true);
    document.addEventListener('input', (ev) => noteField(ev.target), true);
    document.addEventListener('change', (ev) => noteField(ev.target), true);
}

/** @param {Field} f @returns {HTMLElement | null} */
const labelOf = (f) => f.closest('label') || f.labels?.[0] || null;

/** What tells a field from the others around it: its kind and its name. @param {Field} f */
function keyOf(f) {
    let name = f.getAttribute('aria-label') || '';
    const label = name ? null : labelOf(f);
    if (label) {
        const copy = /** @type {HTMLElement} */ (label.cloneNode(true));
        for (const x of copy.querySelectorAll('.field-saved, select, textarea')) x.remove();
        name = (copy.textContent || '').trim();
    }
    return [f.tagName, f.type, name].join('|');
}

/** @param {ParentNode} root @param {string} key */
const alike = (root, key) => /** @type {Field[]} */ ([...root.querySelectorAll('input, select, textarea')]).filter((x) => keyOf(x) === key);

/** @param {Field} field @returns {Spot} */
function spotOf(field) {
    const root = field.parentElement?.closest('[id]');
    const key = keyOf(field);
    const list = alike(root || document, key);
    return { field, root: root?.id || '', key, index: list.indexOf(field), count: list.length };
}

/** The field now: itself, or the one drawn in its place. @param {Spot} s @returns {Field | null} */
function fieldAt(s) {
    if (s.field.isConnected) return s.field;
    const same = s.field.id ? document.getElementById(s.field.id) : null;
    if (same) return isField(same) ? same : null;
    const root = s.root ? document.getElementById(s.root) : document;
    const list = root ? alike(root, s.key) : [];
    // one more or less of them: which one it was is a guess
    return list.length === s.count ? list[s.index] || null : null;
}

const visible = (/** @type {Element | null | undefined} */ x) => Boolean(x && x.getClientRects().length);

function clearMark() {
    clearTimeout(hideTimer);
    if (!shown) return;
    shown.on.classList.remove('is-saved', 'is-not-saved');
    shown.mark.remove();
    shown = null;
}

/** Shows the mark at a field until `until`; false when it cannot be seen (gone, in a closed dialog). */
function showMark(/** @type {Spot} */ spot, /** @type {boolean} */ failed, /** @type {number} */ until) {
    const field = fieldAt(spot);
    if (!field) return false;
    // a field that shows its text rendered once it is left (the board's description): there
    const on = visible(field) ? field : /** @type {HTMLElement | null} */ (field.parentElement?.querySelector(':scope > [data-saved-view]') || null);
    if (!on || !visible(on)) return false;
    clearMark();
    const mark = node('span', `field-saved${failed ? ' failed' : ''}`);
    mark.setAttribute('role', 'status');
    mark.innerHTML = failed ? CROSS : CHECK;
    const says = t(failed ? 'editor.notSaved' : 'editor.saved');
    const label = labelOf(field);
    if (label && visible(label)) {
        // after the text of the label
        mark.append(says);
        const text = [...label.children].find((c) => c.tagName === 'SPAN' && !c.classList.contains('toggle-track') && c.textContent?.trim());
        (text || label).append(mark);
    } else {
        // no label to stand beside: a small round check on the corner, out of the flow so nothing moves
        mark.classList.add('at-corner');
        mark.setAttribute('aria-label', says);
        const box = /** @type {HTMLElement | null} */ (on.offsetParent);
        if (box) {
            mark.style.left = `${on.offsetLeft + on.offsetWidth}px`;
            mark.style.top = `${on.offsetTop}px`;
            box.append(mark);
        }
    }
    on.classList.add(failed ? 'is-not-saved' : 'is-saved');
    shown = { spot, failed, until, on, mark };
    hideTimer = window.setTimeout(clearMark, until - Date.now());
    return true;
}

/** Drawn anew while its mark was showing: the new field gets it for the rest of the time. */
function keepMark() {
    if (!shown || (shown.on.isConnected && shown.mark.isConnected)) return;
    const { spot, failed, until } = shown;
    if (until - Date.now() < 200 || !showMark(spot, failed, until)) clearMark();
}

function mark(/** @type {Spot} */ spot, failed = false) {
    const ok = showMark(spot, failed, Date.now() + (failed ? FAILED_MS : SHOW_MS));
    // views that draw a moment after their frame
    if (ok) for (const ms of [60, 250, 700]) setTimeout(keepMark, ms);
    return ok;
}

/** The save of a field was refused: its mark, and the form's own line (autosave.js, the bot editor) says it too. */
function refused(/** @type {string} */ request, /** @type {Spot} */ spot) {
    mark(spot, true);
    document.dispatchEvent(new CustomEvent('openfolk:not-saved', { detail: { request, field: fieldAt(spot) } }));
}

/**
 * e2e.js: a frame goes out. Is it the save of the field just changed, its answer will mark that field.
 * @param {{ type: string }} frame @param {string | undefined} machine @param {boolean} connected
 */
export function expectSaved(frame, machine, connected) {
    const answer = SAVES[frame.type];
    if (answer === undefined || !last || Date.now() - last.at > SEND_MS || !last.field.isConnected) return;
    const spot = spotOf(last.field);
    if (!connected) {
        refused(frame.type, spot);
        return;
    }
    waiting = waiting.filter((w) => Date.now() - w.at < ANSWER_MS && !(w.request === frame.type && w.machine === machine && w.spot.field === spot.field));
    waiting.push({ request: frame.type, answer, machine, spot, at: Date.now() });
}

/** connection.js: a frame came in and the page shows it. @param {any} f */
export function saveAnswered(f) {
    if (waiting.length) {
        const mine = waiting.filter((w) => (f.type === 'error' ? f.request === w.request : f.type === w.answer)
            && !(w.machine && f.machine && w.machine !== f.machine) && Date.now() - w.at < ANSWER_MS);
        if (mine.length) {
            waiting = waiting.filter((w) => !mine.includes(w));
            const w = mine[mine.length - 1];
            // some answers carry the refusal themselves
            if (f.type === 'error' || f.ok === false || (typeof f.error === 'string' && f.error)) refused(w.request, w.spot);
            else mark(w.spot);
        }
    }
    keepMark();
}

/** A change was saved: the mark at the field just changed, else a toast. */
export function showSaved() {
    if (last && Date.now() - last.at < RECENT_MS && mark(spotOf(last.field))) return;
    toast(t('settings.saved'));
}
