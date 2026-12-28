// The search fields of the chat menu's panels (wish of the user, 2026-12-07). They show once the magnifier at the top right
// of the chat menu's head is pressed (wish of the user, 2026-12-26; until then always there), on every screen. Panels whose
// list has no search of its own (Changes) filter their rows here.

import { el } from './core.js';

/** Marks the field `box` as a panel's search (field-saved.js leaves it out). @param {HTMLElement} box */
function markSearch(box) {
    box.classList.add('side-search');
}

/** The search of the panel that shows, and which panel of which chat that is. @type {HTMLElement | null} */
let current = null;
let currentKey = '';

const fieldOf = (/** @type {HTMLElement} */ box) => /** @type {HTMLInputElement} */ (box.querySelector('input'));

/** Shows or folds a panel's search; folded, it is emptied, so no filter stays that nobody sees. @param {HTMLElement} box */
function setOpen(box, on) {
    box.classList.toggle('open', on);
    if (box === current) el.sideFind.setAttribute('aria-pressed', String(on));
    const field = fieldOf(box);
    if (on) {
        // the files' search scrolls with its panel: up to it, else the magnifier would open it out of sight
        const panel = box.closest('.dialog.panel');
        if (panel && !box.closest('.panel-top')) panel.scrollTop = 0;
        field.focus({ preventScroll: true });
    } else if (field.value) {
        field.value = '';
        field.dispatchEvent(new Event('input', { bubbles: true }));
    }
}

/** The search of a panel is done (a hit was opened). @param {HTMLInputElement} field */
export function foldPanelFind(field) {
    const box = /** @type {HTMLElement | null} */ (field.closest('.panel-find'));
    if (box?.classList.contains('open')) setOpen(box, false);
}

/**
 * After every layout (side.js): the magnifier for the panel the chat menu shows, none where it has no search. Another
 * panel or another bot starts with its search folded. @param {HTMLElement | null} panel @param {string} key
 */
export function showPanelFind(panel, key) {
    const box = /** @type {HTMLElement | null} */ (panel?.querySelector('.panel-find') || null);
    el.sideFind.hidden = !box;
    if (box === current && key === currentKey) return;
    const before = current;
    current = box;
    currentKey = key;
    for (const x of [before, box]) if (x?.classList.contains('open')) setOpen(x, false);
    el.sideFind.setAttribute('aria-pressed', 'false');
}

/** Every word of the field in the text. */
const hit = (words, text) => words.every((w) => text.includes(w));

/**
 * The open changes: a file stays when its path or its repository's name has every word; a repository without such a
 * file goes, with its error line and its "and n more". Drawn anew by menus.js, so it filters again after every drawing.
 */
function filterChanges(list, input) {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const g of list.querySelectorAll('.git-list')) {
        /** @type {{ repo: HTMLElement, rows: HTMLElement[] } | null} */
        let group = null;
        const groups = [];
        for (const c of /** @type {HTMLCollectionOf<HTMLElement>} */ (g.children)) {
            if (c.classList.contains('git-repo')) groups.push(group = { repo: c, rows: [] });
            else if (group) group.rows.push(c);
        }
        for (const x of groups) {
            const repoHit = hit(words, (x.repo.querySelector('strong')?.textContent || '').toLowerCase());
            let any = repoHit;
            for (const r of x.rows) {
                const show = !words.length || repoHit || (!r.classList.contains('git-meta') && hit(words, (r.textContent || '').toLowerCase()));
                r.hidden = !show;
                any ||= show;
            }
            x.repo.hidden = !any;
        }
    }
}

export function setupSideSearch() {
    el.sideFind.addEventListener('click', () => { if (current) setOpen(current, !current.classList.contains('open')); });
    for (const box of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.panel-find'))) {
        // Escape empties the field, then folds the search; the panel closes on the next one. Before the field's own keys
        box.addEventListener('keydown', (ev) => {
            if (ev.key !== 'Escape' || !box.classList.contains('open')) return;
            ev.preventDefault();
            ev.stopPropagation();
            const field = fieldOf(box);
            if (field.value) {
                field.value = '';
                field.dispatchEvent(new Event('input', { bubbles: true }));
            } else {
                setOpen(box, false);
                el.sideFind.focus();
            }
        }, true);
    }
    markSearch(/** @type {HTMLElement} */ (el.chatsSearch.closest('.field-x')));
    markSearch(/** @type {HTMLElement} */ (el.filesSearch.closest('.field-x')));
    const changes = /** @type {HTMLInputElement | null} */ (document.getElementById('changes-search'));
    const list = document.getElementById('changes-list');
    if (changes && list) {
        markSearch(/** @type {HTMLElement} */ (changes.closest('.field-x')));
        changes.addEventListener('input', () => filterChanges(list, changes));
        new MutationObserver(() => { if (changes.value) filterChanges(list, changes); }).observe(list, { childList: true, subtree: true });
    }
}
