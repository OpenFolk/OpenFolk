/* OpenFolk web app: "Saved" right at the field that was changed (wish of the user, 2026-12-10). Nothing in OpenFolk has a
   Save button; a change saves by itself. A small green check with "Saved" shows next to the field's label for two
   seconds once its change is saved, so the eye finds it where it looked. Without a field changed shortly before
   (a swatch, a drag) a toast says it as before. */
import { node, toast } from './core.js';
import { t } from './i18n.js';

/** How long after its change a field still counts as the one just saved. */
const RECENT_MS = 15_000;
const SHOW_MS = 2200;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/** @type {{ field: HTMLElement, at: number } | null} */
let last = null;

/** Remembers the field a change came from; start.js listens on the whole document. */
function noteField(ev) {
    const f = ev.target;
    if (!(f instanceof HTMLInputElement || f instanceof HTMLSelectElement || f instanceof HTMLTextAreaElement)) return;
    // searches and the composer are no settings
    if (f instanceof HTMLInputElement && (f.type === 'search' || f.type === 'file')) return;
    if (f.closest('.composer, .chat-search, .side-search, .palette')) return;
    last = { field: f, at: Date.now() };
}

export function setupFieldSaved() {
    // a click on something that is no field (a swatch, a button) makes its save no field's: a toast then
    document.addEventListener('pointerdown', (ev) => {
        if (!(ev.target instanceof Element) || !ev.target.closest('label, input, select, textarea')) last = null;
    }, true);
    document.addEventListener('input', noteField, true);
    document.addEventListener('change', noteField, true);
}

/** Where the mark goes: after the text of the field's label, else right after the field. */
function anchorOf(field) {
    const label = field.closest('label');
    if (label) {
        const text = [...label.children].find((c) => c.tagName === 'SPAN' && !c.classList.contains('toggle-track') && c.textContent?.trim());
        return { parent: text || label, before: null };
    }
    return { parent: /** @type {HTMLElement} */ (field.parentElement), before: field.nextSibling };
}

/** Shows the mark at the field; returns false when there is none (gone, hidden). */
export function markFieldSaved(field) {
    if (!field || !field.isConnected || !field.getClientRects().length) return false;
    const { parent, before } = anchorOf(field);
    parent.querySelector(':scope > .field-saved')?.remove();
    const mark = node('span', 'field-saved');
    mark.setAttribute('role', 'status');
    mark.innerHTML = CHECK;
    mark.append(t('editor.saved'));
    parent.insertBefore(mark, before && before.parentNode === parent ? before : null);
    setTimeout(() => mark.remove(), SHOW_MS);
    return true;
}

/** A change was saved: the mark at the field just changed, else a toast. */
export function showSaved() {
    const recent = last && Date.now() - last.at < RECENT_MS ? last.field : null;
    if (recent && markFieldSaved(recent)) return;
    toast(t('settings.saved'));
}

/** For the bot editor, whose own line says it too: only the mark, never a toast. */
export function markLastField() {
    if (last && Date.now() - last.at < RECENT_MS) markFieldSaved(last.field);
}
