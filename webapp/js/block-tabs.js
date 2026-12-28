/* OpenFolk web app: a row of tabs for the blocks of a panel of the chat menu (wish of the user, 2026-12-15), like the
   one Setup has: right below the chat menu's tabs (side.js renderSideTabs keeps it there), one tab per heading the panel
   shows, a tap scrolls to it, the block at the top is marked. Fewer than two blocks, no row. */
import { node } from './core.js';

/**
 * @typedef {{ overlay: HTMLElement, heads: string, label?: (h: HTMLElement) => string }} BlockTabsSpec
 * `heads`: the selector of the blocks' headings inside the panel; `label`: a tab's text, else the heading's
 */

/** The text of a heading without the number in brackets some carry ("Closed (3)"). @param {HTMLElement} h */
const plainLabel = (h) => (h.textContent || '').replace(/\s*\(\d+\)\s*$/, '').trim();

/** @param {BlockTabsSpec} spec */
export function watchBlockTabs({ overlay, heads, label = plainLabel }) {
    const panel = /** @type {HTMLElement} */ (overlay.querySelector('.dialog.panel'));
    const top = /** @type {HTMLElement} */ (panel.querySelector('.panel-top'));
    const row = /** @type {HTMLElement} */ (node('nav', 'conv-tabs block-tabs'));
    row.hidden = true;
    top.appendChild(row);
    /** @type {HTMLElement[]} */
    let shown = [];
    /** The block a tab jumped to: marked until the user scrolls, a short last block never reaches the top. */
    let jumpedTo = null;
    let frame = 0;
    /** The block marked last: the row only moves to its tab when that changes, not on every redraw of the panel. */
    let marked = null;

    const render = () => {
        frame = 0;
        if (overlay.hidden) return;
        // only what the panel shows: not in a hidden part, not hidden by a rule of the style sheet
        const list = /** @type {HTMLElement[]} */ ([...panel.querySelectorAll(heads)]).filter((h) => !top.contains(h) && h.getClientRects().length > 0);
        const labels = list.map(label);
        const same = list.length === shown.length && list.every((h, i) => h === shown[i] && row.children[i]?.textContent === labels[i]);
        if (!same) {
            shown = list;
            marked = null;
            row.replaceChildren(...list.map((h, i) => {
                const b = /** @type {HTMLButtonElement} */ (node('button', 'conv-tab', labels[i]));
                b.type = 'button';
                b.addEventListener('click', () => {
                    jumpedTo = h;
                    panel.scrollTop += h.getBoundingClientRect().top - top.getBoundingClientRect().bottom - 8;
                    mark();
                });
                return b;
            }));
        }
        row.hidden = list.length < 2;
        mark();
    };

    /**
     * Marks the tab of the block at the top, at the end of the panel the last one (a panel that
     * does not scroll is at its start), and brings it into sight in the row
     * when the mark moves; a row the user scrolled sideways stays where it is while the panel only redraws.
     */
    const mark = () => {
        if (row.hidden) return;
        const edge = top.getBoundingClientRect().bottom + 24;
        let on = shown[0];
        if (jumpedTo && shown.includes(jumpedTo)) on = jumpedTo;
        else if (panel.scrollHeight > panel.clientHeight + 2 && panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 2) on = shown.at(-1);
        else for (const h of shown) if (h.getBoundingClientRect().top <= edge) on = h;
        const moved = on !== marked;
        marked = on;
        shown.forEach((h, i) => {
            const b = /** @type {HTMLElement} */ (row.children[i]);
            b.classList.toggle('on', h === on);
            if (h === on && moved && (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
        });
    };

    const later = () => { frame ||= requestAnimationFrame(render); };
    // the blocks come and go with the answers of the machines, the search and folding; the panel opens and closes
    new MutationObserver((records) => { if (records.some((r) => !row.contains(r.target))) later(); })
        .observe(panel, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(later).observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
    panel.addEventListener('scroll', () => { frame ||= requestAnimationFrame(() => { frame = 0; mark(); }); }, { passive: true });
    // the user scrolls by hand: the block at the top counts again
    for (const type of ['wheel', 'touchstart', 'keydown']) panel.addEventListener(type, () => { jumpedTo = null; }, { passive: true });
}
