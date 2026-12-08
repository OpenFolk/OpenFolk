/* OpenFolk web app: a list sorted by dragging (wish of the user, 2026-12-06, first for the machines in the settings).
   Each item has a grip ([data-sort-handle]); pressing it and moving moves the item, with a mouse, a pen or a finger
   alike (pointer events, the grip takes no scrolling: touch-action none in chat.css). The arrow keys on the focused
   grip move it one step. What the list holds is the caller's: at the end it gets the items' keys in the new order. */

/** @typedef {{ item: string, key: (item: HTMLElement) => string, onEnd: (order: string[] | null, moved?: string) => void }} SortOptions */

/** The list being dragged in, if any: a render in between would pull the item away under the finger. */
let active = /** @type {HTMLElement | null} */ (null);

/** @param {HTMLElement} list */
export function sorting(list) {
    return active === list;
}

/** @param {HTMLElement} list @param {SortOptions} o */
export function makeSortable(list, o) {
    if (list.dataset.sortable) return;
    list.dataset.sortable = '1';
    const items = () => /** @type {HTMLElement[]} */ ([...list.querySelectorAll(`:scope > ${o.item}`)]);
    const keys = () => items().map(o.key);

    list.addEventListener('pointerdown', (ev) => {
        const grip = ev.target instanceof Element ? /** @type {HTMLElement | null} */ (ev.target.closest('[data-sort-handle]')) : null;
        if (!grip || ev.button !== 0) return;
        const item = /** @type {HTMLElement | null} */ (grip.closest(o.item));
        if (!item || item.parentElement !== list) return;
        ev.preventDefault();
        const before = keys().join('\n');
        const grabbed = ev.clientY - item.getBoundingClientRect().top;
        let started = false;
        grip.setPointerCapture?.(ev.pointerId);
        const move = (/** @type {PointerEvent} */ e) => {
            if (e.pointerId !== ev.pointerId) return;
            if (!started) {
                // a press without moving stays a press (focus, tooltip)
                if (Math.abs(e.clientY - ev.clientY) < 4) return;
                started = true;
                active = list;
                item.classList.add('sorting');
                list.classList.add('sorting-list');
            }
            const top = e.clientY - grabbed;
            const mid = top + item.offsetHeight / 2;
            // past the middle of a neighbour: the item takes its place
            const prev = /** @type {HTMLElement | null} */ (item.previousElementSibling);
            const next = /** @type {HTMLElement | null} */ (item.nextElementSibling);
            if (prev && prev.matches(o.item) && mid < prev.getBoundingClientRect().top + prev.offsetHeight / 2) list.insertBefore(item, prev);
            else if (next && next.matches(o.item) && mid > next.getBoundingClientRect().top + next.offsetHeight / 2) list.insertBefore(next, item);
            // where it would stand without the shift, then shifted under the pointer
            item.style.transform = '';
            item.style.transform = `translateY(${top - item.getBoundingClientRect().top}px)`;
        };
        const end = (/** @type {PointerEvent} */ e) => {
            if (e.pointerId !== ev.pointerId) return;
            grip.removeEventListener('pointermove', move);
            grip.removeEventListener('pointerup', end);
            grip.removeEventListener('pointercancel', end);
            if (!started) return;
            active = null;
            item.classList.remove('sorting');
            list.classList.remove('sorting-list');
            item.style.transform = '';
            const now = keys();
            o.onEnd(e.type === 'pointerup' && now.join('\n') !== before ? now : null, o.key(item));
        };
        grip.addEventListener('pointermove', move);
        grip.addEventListener('pointerup', end);
        grip.addEventListener('pointercancel', end);
    });

    list.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
        const grip = ev.target instanceof Element ? ev.target.closest('[data-sort-handle]') : null;
        const item = /** @type {HTMLElement | null} */ (grip?.closest(o.item) ?? null);
        if (!grip || !item) return;
        ev.preventDefault();
        const order = keys();
        const at = order.indexOf(o.key(item));
        const to = at + (ev.key === 'ArrowUp' ? -1 : 1);
        if (to < 0 || to >= order.length) return;
        order.splice(to, 0, ...order.splice(at, 1));
        const moved = o.key(item);
        o.onEnd(order, moved);
        // the list is drawn anew: the focus stays on the grip of the item moved
        const again = items().find((i) => o.key(i) === moved);
        /** @type {HTMLElement | null} */ (again?.querySelector('[data-sort-handle]') ?? null)?.focus();
    });
}
