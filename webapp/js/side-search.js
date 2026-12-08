// The search fields of the chat menu's panels (wish of the user, 2026-12-07). On a phone a field stays folded away
// until the panel is pulled down at its top, as the chat list's search does (list.js setupSearchBox); scrolling down
// with an empty field folds it again, and every opening of the panel starts folded. With a mouse it is always there
// (CSS, hover). Panels whose list has no search of its own (Changes) filter their rows here.

import { el } from './core.js';

const PULL_OPEN_PX = 50;

/** Whether every scrolling box between the touch and the panel is at its top: only then a pull opens the search. */
function atTop(target, panel) {
    for (let e = target instanceof Element ? target : null; e && e !== panel.parentElement; e = e.parentElement) {
        if (e.scrollHeight > e.clientHeight + 1 && e.scrollTop > 0) return false;
    }
    return true;
}

/**
 * The field `box` (with its input) in the panel `overlay` (an .overlay.side): folded until pulled down at the top.
 * @param {HTMLElement} overlay @param {HTMLElement} box @param {HTMLInputElement} input
 */
export function pullToSearch(overlay, box, input) {
    const panel = /** @type {HTMLElement} */ (overlay.querySelector('.dialog.panel'));
    box.classList.add('side-search', 'closed');
    const fold = () => { if (!input.value && document.activeElement !== input) box.classList.add('closed'); };
    let start = null;
    panel.addEventListener('touchstart', (ev) => {
        start = box.classList.contains('closed') && ev.touches.length === 1 && atTop(ev.target, panel)
            ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null;
    }, { passive: true });
    panel.addEventListener('touchmove', (ev) => {
        if (!start) return;
        const dy = ev.touches[0].clientY - start.y;
        const dx = Math.abs(ev.touches[0].clientX - start.x);
        if (dy > PULL_OPEN_PX && dy > dx * 1.5) {
            box.classList.remove('closed');
            start = null;
        }
    }, { passive: true });
    // scroll does not bubble: caught on the way down to whichever box scrolls
    panel.addEventListener('scroll', (ev) => {
        const s = /** @type {HTMLElement} */ (ev.target);
        if (s.scrollTop > 60) fold();
    }, true);
    input.addEventListener('blur', () => { if (!atTop(input, panel) || !input.value) setTimeout(fold, 0); });
    // every opening starts folded, unless something is searched
    new MutationObserver(() => { if (!overlay.hidden) fold(); }).observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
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
    pullToSearch(el.chats, /** @type {HTMLElement} */ (el.chatsSearch.closest('.field-x')), el.chatsSearch);
    pullToSearch(el.files, /** @type {HTMLElement} */ (el.filesSearch.closest('.field-x')), el.filesSearch);
    const changes = /** @type {HTMLInputElement | null} */ (document.getElementById('changes-search'));
    const list = document.getElementById('changes-list');
    if (changes && list) {
        pullToSearch(el.changes, /** @type {HTMLElement} */ (changes.closest('.field-x')), changes);
        changes.addEventListener('input', () => filterChanges(list, changes));
        new MutationObserver(() => { if (changes.value) filterChanges(list, changes); }).observe(list, { childList: true, subtree: true });
    }
}
