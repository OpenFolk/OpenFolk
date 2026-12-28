/* OpenFolk web app: forms that save by themselves. There is no Save button in OpenFolk (decision of the user): editing
   something that exists saves every change, typing after a short pause, a choice at once, a change still waiting when
   the form closes; a line in the form says "Saving …" and "Saved". Creating something new keeps its button. The bot
   editor and a mission's settings have their own (editors.js, missions.js); the other forms use this. */
import { t } from './i18n.js';
import { node } from './core.js';
import { noteField } from './field-saved.js';

const PAUSE_MS = 800;
/** Pending changes by the element whose closing saves them (an overlay, a form shown in the settings dialog). */
const flushers = new Map();

/** The forms that save by themselves, by name; their editors call reset() when they open (start.js sets them up). */
export const autosaved = {};

/**
 * Makes `form` save by itself while `enabled()` (editing, not creating). `snapshot()` is what counts as a change,
 * `save()` sends it and returns false when the form is incomplete or invalid (it shows why itself). `closer` is the
 * element whose closing saves a waiting change; `observe` an element whose rows come and go (fields added, removed).
 * @param {HTMLFormElement | HTMLElement} form
 * @param {{ enabled: () => boolean, snapshot: () => string, save: () => boolean | void, closer: HTMLElement, observe?: HTMLElement, pause?: number }} o
 */
export function autosave(form, o) {
    const line = node('p', 'hint editor-saved autosave-line', '');
    line.setAttribute('aria-live', 'polite');
    const all = form.querySelectorAll(':scope > .actions');
    form.insertBefore(line, all[all.length - 1] || null);
    let timer = null;
    let last = '';
    /** The field changed last: the save after the pause is its own, whatever was tapped meanwhile. */
    let field = null;
    /** The last save was refused: leaving the field unchanged does not make it "Saved". */
    let refused = false;
    const fire = () => {
        timer = null;
        if (!o.enabled()) return;
        const now = o.snapshot();
        if (now !== last) {
            noteField(field);
            refused = false;
            if (o.save() === false) {
                line.textContent = '';
                line.classList.remove('done');
                return;
            }
            last = now;
            // without a connection the refusal is here already
            if (refused) return;
        }
        else if (refused) {
            showRefused();
            return;
        }
        line.textContent = t('editor.saved');
        line.classList.add('done');
    };
    const changed = (ev) => {
        if (!o.enabled()) return;
        const target = /** @type {HTMLInputElement | null} */ (ev?.target ?? null);
        // a select or a box reports input and change: the change saves (at once)
        if (ev?.type === 'input' && target && (target.tagName === 'SELECT' || target.type === 'checkbox' || target.type === 'radio')) return;
        clearTimeout(timer);
        field = target;
        line.textContent = t('editor.saving');
        line.classList.remove('done', 'failed');
        timer = setTimeout(fire, ev?.type === 'input' ? o.pause ?? PAUSE_MS : 0);
    };
    form.addEventListener('input', changed);
    form.addEventListener('change', changed);
    if (o.observe) new MutationObserver(() => changed({ type: 'change' })).observe(o.observe, { childList: true });
    const flush = () => {
        if (!timer) return;
        clearTimeout(timer);
        fire();
    };
    flushers.set(o.closer, flush);
    const showRefused = () => {
        line.textContent = t('editor.notSaved');
        line.classList.remove('done');
        line.classList.add('failed');
    };
    // refused after all: the line says so too
    document.addEventListener('openfolk:not-saved', (ev) => {
        if (!form.contains(/** @type {CustomEvent} */ (ev).detail.field)) return;
        refused = true;
        showRefused();
    });
    return {
        /** The form was filled anew (opened): what it holds now is saved; no Save button while editing. */
        reset() {
            clearTimeout(timer);
            timer = null;
            refused = false;
            last = o.enabled() ? o.snapshot() : '';
            line.textContent = '';
            line.classList.remove('done', 'failed');
            const on = o.enabled();
            o.closer.classList.toggle('autosave', on);
            for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (form.querySelectorAll(':scope > .actions [type=submit], :scope > .actions .autosave-submit'))) b.hidden = on;
            for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (form.querySelectorAll(':scope > .actions [data-close], :scope > .actions .autosave-cancel'))) {
                b.dataset.label ??= b.textContent;
                b.textContent = on ? t('common.close') : b.dataset.label;
            }
        },
        /** Something changed without an event (a picture, a suggestion taken). */
        touch: () => changed({ type: 'change' }),
        flush,
        /** A refused text was saved another way (a file overwritten on purpose). */
        saved() {
            if (!refused) return;
            refused = false;
            line.textContent = t('editor.saved');
            line.classList.remove('failed');
            line.classList.add('done');
        },
    };
}

/** closeDialog and closeSettingsDialog: a change of the form in `closer` still in its pause goes out first. */
export function flushAutosave(closer) {
    if (closer && !closer.hidden) flushers.get(closer)?.();
}
