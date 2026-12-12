// The search fields of the chat menu's panels (wish of the user, 2026-12-07). Always shown at the top of the panel,
// on the phone too (wish of the user, 2026-12-12: no more folding away until pulled down). Panels whose list has no
// search of its own (Changes) filter their rows here.

import { el } from './core.js';

/** Marks the field `box` as a panel's search (field-saved.js leaves it out). @param {HTMLElement} box */
function markSearch(box) {
    box.classList.add('side-search');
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
