/* OpenFolk web app: the keyboard shortcuts as this device has them. Every command can get a key in Settings ›
   Keyboard shortcuts; the ones of the first version keep their keys, the others start without one (wish of the user,
   2026-12-01). palette.js runs the commands, the desktop app's menu "Go" shows the keys (desktop/main.js). */
import { t } from './i18n.js';
import { node, storage, toast } from './core.js';
import { appleKeys, browserOwnsKeys, desktopPageKeys } from './platform.js';
import { openSettingsDialog } from './menus.js';

/** A combination: modifiers (`mod` = Ctrl, Cmd on a Mac; `ctrl` = Control on a Mac; `alt`; `shift`) and one key. */
/** @typedef {string[]} Combo */

const STORE = 'openfolk-shortcuts';

/**
 * Every command, by group in the order of the settings and the overview. `keys`: the default, null = none.
 * @type {{ id: string, group: string, keys: Combo | null }[]}
 */
export const ACTIONS = [
    { group: 'general', id: 'palette', keys: ['mod', 'k'] },
    { group: 'general', id: 'shortcuts', keys: ['mod', '/'] },
    { group: 'general', id: 'settings', keys: ['mod', ','] },
    { group: 'general', id: 'sidebar', keys: ['mod', 'b'] },
    { group: 'general', id: 'newBot', keys: ['mod', 'n'] },
    { group: 'general', id: 'newGroup', keys: ['mod', 'shift', 'n'] },
    { group: 'general', id: 'status', keys: null },
    { group: 'general', id: 'tasks', keys: null },
    { group: 'general', id: 'autoRead', keys: null },
    { group: 'navigate', id: 'search', keys: ['mod', 'f'] },
    { group: 'navigate', id: 'previous', keys: ['alt', 'ArrowUp'] },
    { group: 'navigate', id: 'next', keys: ['alt', 'ArrowDown'] },
    { group: 'navigate', id: 'back', keys: ['mod', '['] },
    { group: 'navigate', id: 'forward', keys: ['mod', ']'] },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ group: 'navigate', id: 'chat' + n, keys: ['mod', String(n)] })),
    { group: 'chat', id: 'composer', keys: ['mod', 'i'] },
    { group: 'chat', id: 'send', keys: ['mod', 'Enter'] },
    { group: 'chat', id: 'mic', keys: null },
    { group: 'chat', id: 'micDiscard', keys: null },
    { group: 'chat', id: 'talk', keys: null },
    { group: 'chat', id: 'attach', keys: null },
    { group: 'chat', id: 'later', keys: null },
    { group: 'chat', id: 'stop', keys: null },
    { group: 'chat', id: 'readAloud', keys: null },
    { group: 'chat', id: 'newChat', keys: null },
    { group: 'chat', id: 'closeChat', keys: null },
    { group: 'chat', id: 'unread', keys: null },
    { group: 'chat', id: 'toBottom', keys: null },
    { group: 'chatMenu', id: 'chatMenu', keys: null },
    { group: 'chatMenu', id: 'botPage', keys: null },
    { group: 'chatMenu', id: 'files', keys: null },
    { group: 'chatMenu', id: 'todos', keys: null },
    { group: 'chatMenu', id: 'knowledge', keys: null },
    { group: 'chatMenu', id: 'changes', keys: null },
    { group: 'chatMenu', id: 'terminal', keys: null },
    { group: 'chatMenu', id: 'explain', keys: null },
    { group: 'chatMenu', id: 'model', keys: null },
    { group: 'chatMenu', id: 'machine', keys: null },
];

/** What the user changed: a combination per command, [] = taken away. */
let custom = /** @type {Record<string, Combo>} */ ({});
try {
    const saved = JSON.parse(storage.get(STORE) || '{}');
    if (saved && typeof saved === 'object') custom = saved;
} catch { /* an old value: the defaults */ }

const same = (a, b) => !!a && !!b && a.join(' ') === b.join(' ');

/** The keys of a command right now, or null. */
export function keysOf(id) {
    const c = custom[id];
    if (Array.isArray(c)) return c.length ? c : null;
    return ACTIONS.find((a) => a.id === id)?.keys || null;
}

/** The label of one key of a combination. */
function keyLabel(k) {
    if (k === 'mod') return appleKeys ? '⌘' : 'Ctrl';
    if (k === 'ctrl') return appleKeys ? '⌃' : 'Ctrl';
    if (k === 'alt') return appleKeys ? '⌥' : 'Alt';
    if (k === 'shift') return appleKeys ? '⇧' : t('keys.shift');
    if (k === 'Enter') return t('keys.enter');
    if (k === 'Space') return t('keys.space');
    const arrows = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
    if (arrows[k]) return arrows[k];
    return k.length === 1 ? k.toUpperCase() : k;
}

/** A combination as text ("Ctrl + K"), '' for none. */
export const comboText = (/** @type {Combo | null} */ c) => (c ? c.map(keyLabel).join(' + ') : '');

/** A combination as <kbd> elements. */
export function comboKbd(/** @type {Combo} */ c) {
    const box = document.createDocumentFragment();
    c.forEach((k, i) => {
        if (i) box.append(' + ');
        box.append(node('kbd', '', keyLabel(k)));
    });
    return box;
}

/**
 * The combination of a key press, or null (only a modifier, or a key no shortcut can take). Letters by what they type
 * (a German Z is a Z), digits, brackets and Space by their place; a sign that needs Shift on one keyboard and not on
 * another (/ is Shift+7 on a German one) counts without Shift. AltGr reports Ctrl and Alt and is never a shortcut.
 * @returns {Combo | null}
 */
export function comboOf(/** @type {KeyboardEvent} */ ev) {
    const code = ev.code || '';
    const key = ev.key || '';
    if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Dead', 'Unidentified', 'Process'].includes(key)) return null;
    let k;
    let sign = false;
    if (/^Key[A-Z]$/.test(code)) k = !ev.altKey && /^\p{L}$/u.test(key) ? key.toLowerCase() : code.slice(3).toLowerCase();
    else if (/^Digit[0-9]$/.test(code)) {
        if (ev.shiftKey && key.length === 1 && !/[\p{L}\d]/u.test(key)) { k = key; sign = true; } else k = code.slice(5);
    } else if (code === 'BracketLeft') k = '[';
    else if (code === 'BracketRight') k = ']';
    else if (code === 'Space') k = 'Space';
    else if (code === 'Enter' || code === 'NumpadEnter') k = 'Enter';
    else if (key.length > 1) k = key;
    else if (key.length === 1) { k = key; sign = !/[\p{L}\d]/u.test(key); }
    else return null;
    if (!appleKeys && ev.metaKey) return null;
    if (!appleKeys && ev.ctrlKey && ev.altKey) return null;
    const mods = [];
    if (appleKeys ? ev.metaKey : ev.ctrlKey) mods.push('mod');
    if (appleKeys && ev.ctrlKey) mods.push('ctrl');
    if (ev.altKey) mods.push('alt');
    if (ev.shiftKey && !sign) mods.push('shift');
    return [...mods, k];
}

/** Keys that stay the system's and the field's: copy, paste, undo, zoom, close, reload. */
const RESERVED = ['mod c', 'mod v', 'mod x', 'mod a', 'mod z', 'mod shift z', 'mod y', 'mod 0', 'mod +', 'mod -', 'mod =',
    'mod q', 'mod w', 'mod r', 'mod shift r', 'mod t', 'mod shift t', 'F5', 'F12'];

/** Why a combination cannot be a shortcut, as an i18n key, or '' if it can. */
function refusal(/** @type {Combo} */ c) {
    const k = c.at(-1);
    if (k === 'Escape' || k === 'Tab') return 'keys.reserved';
    if (RESERVED.includes(c.join(' '))) return 'keys.reserved';
    // without Ctrl, Cmd or Alt it would type: only the F keys go alone
    const strong = c.some((m) => m === 'mod' || m === 'ctrl' || m === 'alt');
    if (!strong && !/^F([1-9]|1\d|2[0-4])$/.test(k)) return 'keys.needsModifier';
    return '';
}

/** The command a key press means, or null. */
export function commandOfEvent(/** @type {KeyboardEvent} */ ev) {
    const c = comboOf(ev);
    if (!c) return null;
    return ACTIONS.find((a) => same(keysOf(a.id), c))?.id || null;
}

/** The keys of every command for the desktop app's menu. */
function tellDesktop() {
    desktopPageKeys(Object.fromEntries(ACTIONS.map((a) => [a.id, keysOf(a.id) || []])));
}

function save() {
    storage.set(STORE, JSON.stringify(custom));
    tellDesktop();
}

/** Gives a command its keys (null takes them away); another command with these keys loses them. Returns that one. */
export function setKeys(id, /** @type {Combo | null} */ c) {
    let taken = '';
    if (c) {
        for (const a of ACTIONS) {
            if (a.id !== id && same(keysOf(a.id), c)) { custom[a.id] = []; taken = a.id; }
        }
    }
    const fallback = ACTIONS.find((a) => a.id === id)?.keys || null;
    if (c ? same(c, fallback) : !fallback) delete custom[id];
    else custom[id] = c || [];
    save();
    return taken;
}

/** All back to the defaults. */
export function resetKeys() {
    custom = {};
    save();
}

/** The overview's rows: the commands with keys, Ctrl+1 … 9 as one row while all nine have their default. */
export function overviewRows() {
    const chatsDefault = [1, 2, 3, 4, 5, 6, 7, 8, 9].every((n) => same(keysOf('chat' + n), ['mod', String(n)]));
    /** @type {{ keys: Combo, text: string }[]} */
    const rows = [];
    for (const a of ACTIONS) {
        if (chatsDefault && /^chat[1-9]$/.test(a.id)) {
            if (a.id === 'chat1') rows.push({ keys: ['mod', '1 … 9'], text: t('shortcuts.chatN') });
            continue;
        }
        const c = keysOf(a.id);
        if (c) rows.push({ keys: c, text: t(`shortcuts.${a.id}`) });
    }
    rows.push({ keys: ['Enter'], text: t('shortcuts.recSend') }, { keys: ['Esc'], text: t('shortcuts.recDiscard') });
    rows.push({ keys: ['Esc'], text: t('shortcuts.close') });
    return rows;
}

// ---------------------------------------------------------------- Settings › Keyboard shortcuts

/** The command whose keys are being recorded. */
let recording = '';

/**
 * The block in the settings: one entry with how many commands have a key (wish of the user, 2026-12-10, like Mission
 * Control); its page in the settings dialog a row per command with its keys, a tap records new ones.
 */
export function renderKeySettings() {
    const box = document.getElementById('settings-keys-list');
    if (!box) return;
    // a device without keyboard has nothing to set
    const block = /** @type {HTMLElement} */ (document.getElementById('settings-keys'));
    block.hidden = !matchMedia('(any-pointer: fine)').matches;
    const note = document.getElementById('settings-keys-note');
    if (note) {
        note.textContent = t('shortcuts.browserNote', { mod: keyLabel('mod'), shift: keyLabel('shift') });
        note.hidden = !browserOwnsKeys;
    }
    const parts = [];
    let group = '';
    for (const a of ACTIONS) {
        if (a.group !== group) {
            group = a.group;
            parts.push(node('h4', '', t(`keys.group.${group}`)));
        }
        const row = node('div', 'key-row');
        row.dataset.action = a.id;
        const label = node('span', 'key-label', t(`shortcuts.${a.id}`));
        const chip = node('button', 'key-chip');
        chip.type = 'button';
        chip.dataset.keyEdit = a.id;
        const c = keysOf(a.id);
        if (recording === a.id) {
            chip.classList.add('recording');
            chip.textContent = t('keys.press');
        } else if (c) chip.append(comboKbd(c));
        else {
            chip.classList.add('none');
            chip.textContent = t('keys.none');
        }
        chip.setAttribute('aria-label', `${t(`shortcuts.${a.id}`)}: ${c ? comboText(c) : t('keys.none')}`);
        const clear = node('button', 'key-clear');
        clear.type = 'button';
        clear.dataset.keyClear = a.id;
        clear.hidden = !c;
        clear.title = t('keys.clear');
        clear.setAttribute('aria-label', t('keys.clear'));
        clear.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        row.append(label, chip, clear);
        parts.push(row);
    }
    box.replaceChildren(...parts);
    const sum = document.getElementById('settings-keys-sum');
    if (sum) {
        const set = ACTIONS.filter((a) => keysOf(a.id)).length;
        const changed = Object.keys(custom).filter((id) => ACTIONS.some((a) => a.id === id)).length;
        sum.textContent = t(changed ? 'keys.sumChanged' : 'keys.sum', { set, all: ACTIONS.length, changed });
    }
    if (recording) /** @type {HTMLElement | null} */ (box.querySelector(`[data-key-edit="${recording}"]`))?.focus();
}

function stopRecording() {
    if (!recording) return;
    recording = '';
    window.removeEventListener('keydown', onRecordKey, true);
    renderKeySettings();
}

/** While recording: the next combination becomes the command's; Esc cancels, Backspace takes the keys away. */
function onRecordKey(/** @type {KeyboardEvent} */ ev) {
    if (!recording || ev.isComposing) return;
    ev.preventDefault();
    ev.stopPropagation();
    const id = recording;
    const plain = !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.shiftKey;
    if (ev.key === 'Escape' && plain) { stopRecording(); return; }
    if ((ev.key === 'Backspace' || ev.key === 'Delete') && plain) {
        setKeys(id, null);
        stopRecording();
        return;
    }
    const c = comboOf(ev);
    if (!c) return;
    const why = refusal(c);
    if (why) { toast(t(why, { keys: comboText(c) })); return; }
    const taken = setKeys(id, c);
    stopRecording();
    if (taken) toast(t('keys.moved', { keys: comboText(c), action: t(`shortcuts.${taken}`) }), 4000);
}

/** The page of the shortcuts in the settings dialog (the entry in the settings, "Change" in the overview). */
export function openKeyPage() {
    renderKeySettings();
    openSettingsDialog(t('keys.title'), /** @type {HTMLElement} */ (document.getElementById('settings-keys-page')));
}

/** Taps in the block: a chip starts recording (a second tap stops), × takes the keys away, the button resets. */
export function setupKeySettings() {
    const box = document.getElementById('settings-keys-list');
    if (!box) return;
    box.addEventListener('click', (ev) => {
        const target = /** @type {HTMLElement} */ (ev.target);
        const edit = /** @type {HTMLElement | null} */ (target.closest('[data-key-edit]'));
        const clear = /** @type {HTMLElement | null} */ (target.closest('[data-key-clear]'));
        if (edit) {
            const id = edit.dataset.keyEdit || '';
            if (recording === id) { stopRecording(); return; }
            if (recording) window.removeEventListener('keydown', onRecordKey, true);
            recording = id;
            window.addEventListener('keydown', onRecordKey, true);
            renderKeySettings();
        } else if (clear) {
            stopRecording();
            setKeys(clear.dataset.keyClear, null);
            renderKeySettings();
        }
    });
    // leaving the chip ends the recording
    box.addEventListener('focusout', (ev) => {
        const left = /** @type {HTMLElement} */ (ev.target);
        if (recording && left.dataset.keyEdit === recording) {
            setTimeout(() => { if (/** @type {HTMLElement | null} */ (document.activeElement)?.dataset?.keyEdit !== recording) stopRecording(); }, 0);
        }
    });
    document.getElementById('settings-keys-open')?.addEventListener('click', openKeyPage);
    document.getElementById('settings-keys-reset')?.addEventListener('click', () => {
        stopRecording();
        resetKeys();
        renderKeySettings();
    });
    tellDesktop();
}

/** Whether a recording runs right now (no shortcut runs meanwhile). */
export const recordingKeys = () => Boolean(recording);
