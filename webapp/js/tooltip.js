/* OpenFolk web app: the explanations on mouse-over (wish of the user, 2026-12-01). With a mouse every `title` shows as
   a tooltip of the app's own design instead of the browser's: while the pointer rests on an element its title moves to
   a data attribute (the browser would show its own as well) and comes back when the pointer leaves, so code that sets
   or reads `title` keeps working. Touch screens have no mouse-over: titles stay as they are there.
   Two more sources with a mouse (wish of the user, 2026-12-09: cleaner pages, the help still there): an icon button
   without text shows its `aria-label`, and an explaining hint (`.hint.explain`, `.settings-hint.explain`) folds away
   into a small "i" after the heading or label above it, whose tooltip is the hint's text. Where no heading or label
   stands above it, the hint stays as it is. A heading or label with `data-tip` (wish of the user, 2026-12-10) gets the
   same "i" with that text, without a hint of its own. Touch screens (wish of the user, 2026-12-12) fold the hints the
   same way and show the "i" too: a tap on it shows the text, the next tap anywhere hides it.
   Checked on 2026-12-16 (wish of the user: every mouse-over in the app's design): an empty title (a status ring without
   a state) no longer hides the title of the element around it, and an SVG shape with a <title> (the lines of the team
   map) shows it in the app's design too, its <title> set aside while the pointer rests on it. */

const DELAY_MS = 450;
/** Moving on from one tooltip to the next element shows the next at once, as on the desktop. */
const QUICK_MS = 300;

/** @type {HTMLElement | null} */
let tip = null;
/** @type {HTMLElement | null} */
let target = null;
let timer = /** @type {any} */ (null);
let hiddenAt = 0;
/** The heading or label explaining hints folded into → those hints (their text is read live, a language switch follows). */
const folded = new WeakMap();
/** An element with a title that says something; an empty one leaves the word to the element around it. */
const TITLED = '[title]:not([title=""]), .tip-anchor, [data-tip]';
/** SVG shapes whose <title> child was set aside while shown → that <title>, put back when the pointer leaves. */
const svgTitles = new WeakMap();
/** Buttons and links that show their `aria-label` when they have no text of their own. */
const ICON_BUTTON = 'button[aria-label], a[aria-label], [role="button"][aria-label]';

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

/** The text of an element's tooltip: its title (moved aside while shown), a folded hint, or an icon button's label. */
function textOf(k) {
    if (k.dataset.tipText) return k.dataset.tipText;
    const hints = folded.get(k);
    const hint = hints && hints.length ? hints : null;
    // several hints may fold into one heading (Setup, since 2026-12-19): each shown one, in order
    const hintText = (hints || []).filter((h) => h.isConnected && !h.hidden).map((h) => (h.textContent || '').trim()).filter(Boolean).join('\n\n');
    // a heading with a tip of its own and a hint folded into it: both, the tip first
    if (k.dataset.tip) return hintText ? `${k.dataset.tip}\n\n${hintText}` : k.dataset.tip;
    if (hint) return hintText;
    return k.getAttribute('aria-label') || '';
}

function show(k) {
    const text = textOf(k);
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
        const svgTitle = svgTitles.get(target);
        if (svgTitle) {
            if (!svgTitle.isConnected && target.isConnected) target.prepend(svgTitle);
            svgTitles.delete(target);
        } else if (!target.hasAttribute('title') && target.dataset.tipText) target.setAttribute('title', target.dataset.tipText);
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
    const el = ev.target instanceof Element ? ev.target : null;
    let k = /** @type {HTMLElement | null} */ (el?.closest(TITLED) || null);
    // an SVG shape with a <title> child (a line of the team map): its text, the <title> aside so the browser shows none
    const shape = !k && el instanceof SVGElement ? svgTitled(el) : null;
    if (shape) {
        if (/** @type {Element} */ (shape.el) === target) return;
        leave();
        const text = (shape.title.textContent || '').trim();
        if (!text) return;
        target = /** @type {HTMLElement} */ (/** @type {unknown} */ (shape.el));
        target.dataset.tipText = text;
        svgTitles.set(target, shape.title);
        shape.title.remove();
        timer = setTimeout(() => show(/** @type {HTMLElement} */ (target)), Date.now() - hiddenAt < QUICK_MS ? 0 : DELAY_MS);
        return;
    }
    // an icon button without a title: its label, as long as it shows no text of its own
    if (!k) {
        const b = /** @type {HTMLElement | null} */ (el?.closest(ICON_BUTTON) || null);
        if (b && !b.textContent?.trim()) k = b;
    }
    if (k === target) return;
    leave();
    if (!k) return;
    if (!k.hasAttribute('title')) {
        if (!textOf(k)) return;
        target = k;
        timer = setTimeout(() => show(k), Date.now() - hiddenAt < QUICK_MS ? 0 : DELAY_MS);
        return;
    }
    const text = k.getAttribute('title') || '';
    if (!text.trim()) return;
    target = k;
    k.dataset.tipText = text;
    // the name stays for screen readers, the browser's own tooltip goes
    if (!k.hasAttribute('aria-label') && !k.textContent?.trim()) k.setAttribute('aria-label', text);
    k.removeAttribute('title');
    timer = setTimeout(() => show(k), Date.now() - hiddenAt < QUICK_MS ? 0 : DELAY_MS);
}

/** The nearest SVG element from `el` up that has a <title> child (or had it, while its tooltip shows). @param {Element} el */
function svgTitled(el) {
    for (let x = /** @type {Element | null} */ (el); x instanceof SVGElement; x = x.parentElement) {
        const title = svgTitles.get(x) || [...x.children].find((c) => c.tagName.toLowerCase() === 'title');
        if (title) return { el: x, title };
    }
    return null;
}

/** The heading or label an explaining hint belongs to: the nearest shown one above it, else none. @param {HTMLElement} hint */
function anchorOf(hint) {
    const labelText = (/** @type {Element} */ l) => l.querySelector(':scope > span:not(.hint):not(.settings-hint)') || null;
    let x = hint.previousElementSibling;
    while (x && (x.hasAttribute('hidden') || x.matches('.hint, .settings-hint, .error'))) x = x.previousElementSibling;
    if (!x) {
        const up = hint.parentElement;
        if (up?.matches('label')) return labelText(up);
        if (up?.matches('fieldset')) return up.querySelector(':scope > legend');
        if (up?.matches('details')) return up.querySelector(':scope > summary');
        // first in a block's card: the block's heading above the card
        const head = up?.matches('.info-card') ? up.previousElementSibling : null;
        if (head?.matches('h2, h3')) return head;
        return inSetup(hint) ? nearestHead(hint) : null;
    }
    if (x.matches('h2, h3, h4, h5, legend, summary, strong')) return x;
    if (x.matches('label')) return labelText(x);
    // a field made by a helper: its label inside a wrapper
    const inner = x.matches('div, span') && x.children.length <= 3 ? x.querySelector(':scope > label') : null;
    if (inner) return labelText(inner);
    return inSetup(hint) ? nearestHead(hint) : null;
}

/** Setup shows no help as text at all (wish of the user, 2026-12-19): there a hint without a label right above it
 * folds into the nearest heading. @param {HTMLElement} hint */
const inSetup = (hint) => Boolean(hint.closest('#settings'));

/** The nearest shown heading above a hint: among the earlier siblings of the hint and its wrappers, the summary of a
 * details around it, at last the heading of its block above the card. @param {HTMLElement} hint */
function nearestHead(hint) {
    for (let x = /** @type {Element | null} */ (hint); x && !x.matches('#settings, .settings-group'); x = x.parentElement) {
        for (let s = x.previousElementSibling; s; s = s.previousElementSibling) {
            if (s.hasAttribute('hidden')) continue;
            if (s.matches('h2, h3, h4, h5, legend, .field-row-label')) return s;
        }
        const up = x.parentElement;
        if (up?.matches('details')) return up.querySelector(':scope > summary');
        if (up?.matches('.info-card') && up.previousElementSibling?.matches('h2, h3')) return up.previousElementSibling;
    }
    return null;
}

/** Folds the explaining hints in `root` into the "i" after their heading or label. @param {ParentNode} root */
function foldHints(root) {
    const hints = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('.hint.explain:not(.folded), .settings-hint.explain:not(.folded)')]);
    if (root instanceof HTMLElement && root.matches('.explain:not(.folded)')) hints.push(root);
    for (const hint of hints) {
        const a = /** @type {HTMLElement | null} */ (anchorOf(hint));
        if (!a) continue;
        hint.classList.add('folded');
        a.classList.add('tip-anchor');
        const list = folded.get(a) || [];
        // a heading drawn again keeps its element, its old hints leave with their page
        folded.set(a, [...list.filter((h) => h.isConnected), hint]);
    }
}

/** What carries an "i": a heading or label a hint folded into, or one with a `data-tip` of its own. */
const TIP_ANCHOR = '.tip-anchor, [data-tip]:not([data-tip=""])';

/** Whether a tap at (x, y) hit the "i" drawn after the anchor's text (a pseudo-element, so measured). @param {HTMLElement} k */
function onIcon(k, x, y) {
    const range = document.createRange();
    range.selectNodeContents(k);
    const rects = range.getClientRects();
    const last = rects.length ? rects[rects.length - 1] : k.getBoundingClientRect();
    return x >= last.right - 8 && x <= last.right + 36 && y >= last.top - 12 && y <= last.bottom + 12;
}

/** Touch: a tap on the "i" shows its text until the next tap; on a heading the whole heading counts. @param {MouseEvent} ev */
function tap(ev) {
    const el = ev.target instanceof Element ? ev.target : null;
    const k = /** @type {HTMLElement | null} */ (el?.closest(TIP_ANCHOR) || null);
    const whole = k?.matches('h2, h3, h4, h5, legend') && !k.closest('button, a, summary, [role="button"]');
    const hit = k && textOf(k) && (whole || onIcon(k, ev.clientX, ev.clientY));
    if (!hit) {
        leave();
        return;
    }
    // the "i" sits in a label or summary: the tap shows the help instead of ticking or folding
    ev.preventDefault();
    ev.stopPropagation();
    if (target === k) {
        leave();
        return;
    }
    leave();
    target = k;
    show(k);
}

export function setupTooltips() {
    const mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    document.documentElement.classList.add('fold-hints');
    if (!mouse) document.documentElement.classList.add('touch-tips');
    foldHints(document);
    // hints drawn later (settings, editors, missions …): folded in the same frame, before they show
    new MutationObserver((list) => {
        for (const m of list) for (const n of m.addedNodes) if (n instanceof HTMLElement) foldHints(n);
    }).observe(document.body, { childList: true, subtree: true });
    if (!mouse) {
        document.addEventListener('click', tap, true);
        document.addEventListener('scroll', leave, true);
        window.addEventListener('resize', leave);
        return;
    }
    document.addEventListener('mouseover', over);
    // leaving the window, a click, a key or scrolling ends it, as with the browser's own
    document.addEventListener('mouseout', (ev) => { if (!ev.relatedTarget) leave(); });
    document.addEventListener('pointerdown', leave, true);
    document.addEventListener('keydown', leave, true);
    document.addEventListener('scroll', leave, true);
    window.addEventListener('blur', leave);
}
