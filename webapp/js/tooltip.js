/* OpenFolk web app: the explanations on mouse-over (wish of the user, 2026-12-01). With a mouse every `title` shows as
   a tooltip of the app's own design instead of the browser's: while the pointer rests on an element its title moves to
   a data attribute (the browser would show its own as well) and comes back when the pointer leaves, so code that sets
   or reads `title` keeps working. Touch screens have no mouse-over and keep everything as it is. */

const DELAY_MS = 450;
/** Moving on from one tooltip to the next element shows the next at once, as on the desktop. */
const QUICK_MS = 300;

/** @type {HTMLElement | null} */
let tip = null;
/** @type {HTMLElement | null} */
let target = null;
let timer = /** @type {any} */ (null);
let hiddenAt = 0;

function tipNode() {
    if (!tip) {
        tip = document.createElement('div');
        tip.className = 'tooltip';
        tip.setAttribute('role', 'tooltip');
        tip.hidden = true;
        document.body.appendChild(tip);
    }
    return tip;
}

/** Below the element, centred; above it where there is no room below; always inside the window. */
function place(k) {
    const t = tipNode();
    const r = k.getBoundingClientRect();
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    const gap = 6;
    let top = r.bottom + gap;
    if (top + h > window.innerHeight - 4) top = r.top - gap - h;
    const left = Math.min(Math.max(4, r.left + r.width / 2 - w / 2), window.innerWidth - w - 4);
    t.style.top = `${Math.max(4, top)}px`;
    t.style.left = `${left}px`;
}

function show(k) {
    const text = k.dataset.tipText || '';
    if (!text || !k.isConnected) return;
    const t = tipNode();
    t.textContent = text;
    t.hidden = false;
    place(k);
}

/** Gives the element its title back (unless code set a new one meanwhile) and hides the tooltip. */
function leave() {
    clearTimeout(timer);
    if (target) {
        if (!target.hasAttribute('title') && target.dataset.tipText) target.setAttribute('title', target.dataset.tipText);
        delete target.dataset.tipText;
        target = null;
    }
    if (tip && !tip.hidden) {
        tip.hidden = true;
        hiddenAt = Date.now();
    }
}

/** @param {MouseEvent} ev */
function over(ev) {
    const k = /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('[title]') : null);
    if (k === target) return;
    leave();
    if (!k) return;
    const text = k.getAttribute('title') || '';
    if (!text.trim()) return;
    target = k;
    k.dataset.tipText = text;
    // the name stays for screen readers, the browser's own tooltip goes
    if (!k.hasAttribute('aria-label') && !k.textContent?.trim()) k.setAttribute('aria-label', text);
    k.removeAttribute('title');
    timer = setTimeout(() => show(k), Date.now() - hiddenAt < QUICK_MS ? 0 : DELAY_MS);
}

export function setupTooltips() {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    document.addEventListener('mouseover', over);
    // leaving the window, a click, a key or scrolling ends it, as with the browser's own
    document.addEventListener('mouseout', (ev) => { if (!ev.relatedTarget) leave(); });
    document.addEventListener('pointerdown', leave, true);
    document.addEventListener('keydown', leave, true);
    document.addEventListener('scroll', leave, true);
    window.addEventListener('blur', leave);
}
