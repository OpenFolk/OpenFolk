/* OpenFolk web app: rows of tabs that scroll sideways (the chat menu's tabs, the tabs to a panel's blocks, Setup's and
   the other pages' rows) follow the mouse too (wish of the user, 2026-12-17): the wheel moves them sideways, and held
   down and dragged they follow the mouse like a finger. A finger scrolls them by itself. The chat's own tabs are left
   out: there a held mouse moves a tab (chat.js). */

const ROWS = '.conv-tabs:not([data-el=conv-tabs]), .side-tab-row';
/** How far the mouse moves before a press becomes a drag and no longer a tap. */
const SLOP = 5;

/** The row under the event that can scroll sideways, if any. @param {Event} ev */
function rowOf(ev) {
    const row = ev.target instanceof Element ? /** @type {HTMLElement | null} */ (ev.target.closest(ROWS)) : null;
    return row && row.scrollWidth > row.clientWidth + 1 ? row : null;
}

export function setupScrollRows() {
    // the wheel: up and down move the row sideways; a wheel or pad that scrolls sideways itself is left to the browser
    document.addEventListener('wheel', (ev) => {
        if (ev.ctrlKey || Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
        const row = rowOf(ev);
        if (!row) return;
        ev.preventDefault();
        row.scrollLeft += ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? row.clientWidth : 1);
    }, { passive: false });

    // held down and dragged: the row follows; the tap that ends a drag does not open a tab
    /** @type {{ row: HTMLElement, x: number, left: number, id: number, moved: boolean } | null} */
    let drag = null;
    document.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType !== 'mouse' || ev.button !== 0) return;
        const row = rowOf(ev);
        drag = row ? { row, x: ev.clientX, left: row.scrollLeft, id: ev.pointerId, moved: false } : null;
    });
    document.addEventListener('pointermove', (ev) => {
        if (!drag || ev.pointerId !== drag.id) return;
        const dx = ev.clientX - drag.x;
        if (!drag.moved) {
            if (Math.abs(dx) < SLOP) return;
            drag.moved = true;
            drag.row.classList.add('row-dragging');
            drag.row.setPointerCapture(ev.pointerId);
        }
        drag.row.scrollLeft = drag.left - dx;
    });
    const end = (/** @type {PointerEvent} */ ev) => {
        if (!drag || ev.pointerId !== drag.id) return;
        const { row, moved } = drag;
        drag = null;
        if (!moved) return;
        row.classList.remove('row-dragging');
        // the click that follows the release belongs to the drag
        const swallow = (/** @type {MouseEvent} */ e) => { e.stopPropagation(); e.preventDefault(); };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    };
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
}
