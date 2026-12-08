/* The tabs of the status page (wish of the user, 2026-12-04, like the settings): one tab per block shown (alerts,
   machines, quota, open changes), a tap scrolls to it, the block at the top is marked. */
import { el, node } from './core.js';

/** The headings behind the tabs, in their order. */
let heads = /** @type {HTMLElement[]} */ ([]);
/** The block a tab jumped to: marked until the user scrolls, because a short last block never reaches the top. */
let jumpedTo = /** @type {HTMLElement | null} */ (null);
let frame = 0;

const shown = () => !el.gitPage.hidden && el.gitPage.dataset.page === 'machines';

/** The headings of the blocks the page shows right now. */
function statusHeadings() {
    return /** @type {HTMLElement[]} */ ([...el.machinesPage.querySelectorAll('h3')])
        .filter((h) => !h.closest('[hidden]') && h.textContent);
}

function renderStatusTabs() {
    frame = 0;
    el.statusTabs.hidden = !shown();
    if (!shown()) return;
    const now = statusHeadings();
    const same = now.length === heads.length && now.every((h, i) => h === heads[i] && h.textContent === el.statusTabs.children[i]?.textContent);
    if (!same) {
        heads = now;
        el.statusTabs.replaceChildren(...now.map((h) => {
            const b = node('button', 'conv-tab', h.textContent || '');
            b.type = 'button';
            b.addEventListener('click', () => {
                jumpedTo = h;
                h.scrollIntoView({ block: 'start' });
                markStatusTab();
            });
            return b;
        }));
    }
    if (jumpedTo && !heads.includes(jumpedTo)) jumpedTo = null;
    markStatusTab();
}

/** Marks the tab of the block at the top, at the end of the page the last one; keeps it in sight in the tab row. */
function markStatusTab() {
    if (!heads.length) return;
    const box = el.machinesPage;
    const top = box.getBoundingClientRect().top;
    let on = heads[0];
    if (jumpedTo) on = jumpedTo;
    // scrolled to the end: the last block, which never reaches the top; a page that fits keeps the first
    else if (box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 2) on = heads.at(-1);
    else for (const h of heads) if (h.getBoundingClientRect().top - top <= 48) on = h;
    const row = el.statusTabs;
    heads.forEach((h, i) => {
        const b = /** @type {HTMLElement} */ (row.children[i]);
        if (!b) return;
        b.classList.toggle('on', h === on);
        if (h === on && (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
    });
}

/** Once at the start: the tabs follow the blocks shown, the page shown and the scrolling. */
export function watchStatusTabs() {
    const later = () => { frame ||= requestAnimationFrame(renderStatusTabs); };
    new MutationObserver(later).observe(el.machinesPage, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(later).observe(el.gitPage, { attributes: true, attributeFilter: ['hidden', 'data-page'] });
    const box = el.machinesPage;
    box.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; markStatusTab(); }); }, { passive: true });
    // the user scrolls by hand: the block at the top counts again
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) box.addEventListener(type, () => { jumpedTo = null; }, { passive: true });
}
