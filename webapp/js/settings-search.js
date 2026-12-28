/* OpenFolk web app: the search of the settings (wish of the user, 2026-12-09; since 2026-12-10 like the search in a chat:
   hidden until the magnifier in the head opens its bar, × or Escape closes it). It looks through what the page
   shows right now: the headings of the blocks, the names of fields, switches and choices, the folded machine sections
   and the hints under them (also those folded into a tooltip). A hit names its block; a tap closes the search, opens a
   folded section on the way and scrolls to the place, which lights up for a moment.
   The same search runs on the bot's page (wish of the user, 2026-12-10): makePageFind. In the chat menu the magnifier
   in its head opens and closes both (side-search.js). */
import { openListOf } from './clamp-list.js';
import { t } from './i18n.js';
import { el, node } from './core.js';
import { foldPanelFind } from './side-search.js';

/** Where a hit can be: headings, labels of fields and switches, legends, the summary of a folded section. */
const PLACES = 'h2, h3, h4, h5, legend, summary, label';
const MAX_HITS = 30;

/** Words without case and accents, so "geraet" finds nothing odd and "Gerät" finds "gerät". @param {string} s */
const fold = (s) => s.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** The visible name of a place: a label's own words (not the options of its select), the others their text. @param {Element} x */
function nameOf(x) {
    if (x.matches('label')) {
        const own = x.querySelector(':scope > span:not(.hint):not(.settings-hint)');
        return (own?.textContent || [...x.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(' ')).trim();
    }
    return (x.textContent || '').trim();
}

/** The hints that belong to a place: those right after it (or inside its label). @param {Element} x */
function hintsOf(x) {
    const out = [...x.querySelectorAll(':scope > .hint, :scope > .settings-hint')].map((h) => h.textContent || '');
    // a block's heading stands above its card: the hints at the top of the card are its own
    const next = x.nextElementSibling;
    const first = x.matches('h2, h3') && next?.matches('.info-card') ? next.firstElementChild : next;
    for (let n = first; n && n.matches('.hint, .settings-hint'); n = n.nextElementSibling) out.push(n.textContent || '');
    // a tooltip of its own (data-tip), on the place or its label's words
    for (const n of [x, ...x.querySelectorAll(':scope > [data-tip]')]) if (n instanceof HTMLElement && n.dataset.tip) out.push(n.dataset.tip);
    return out.join(' ');
}

/**
 * A search through a page: a field, the list of hits below it, the box it looks through. With a bar and a toggle it
 * is hidden until the toggle opens it (the settings page); without, the page shows and hides it (the bot's page).
 * @param {{ field: HTMLInputElement, list: HTMLElement, box: () => Element | null, places?: string, own?: string, bar?: HTMLElement, toggle?: HTMLElement }} o
 *   own: the element whose own [hidden] does not count (the page itself may be hidden while closed)
 */
export function makePageFind(o) {
    const { field, list } = o;
    const where = o.places || PLACES;
    let active = 0;
    /** The places of the hits shown, for Enter. @type {Element[]} */
    let hitsNow = [];
    /** Shown on this device: not inside a hidden part of the page (a folded <details> counts as shown, it is opened). */
    const shown = (/** @type {Element} */ x) => !x.closest(o.own ? `[hidden]:not(${o.own})` : '[hidden]') && !x.closest('.page-find, .settings-search');

    /** Everything the search can find, in the order of the page, with the group or block (the h2 or h3 above) it belongs to. */
    function places() {
        const box = o.box();
        if (!box) return [];
        let block = '';
        const out = [];
        for (const x of box.querySelectorAll(where)) {
            if (!shown(x)) continue;
            const name = nameOf(x);
            if (!name) continue;
            if (x.matches('h2, h3')) block = name;
            out.push({ x, name, block: x.matches('h2, h3') ? '' : block, words: fold(`${name} ${hintsOf(x)}`) });
        }
        return out;
    }

    function render() {
        const q = fold(field.value.trim());
        if (!q) {
            list.hidden = true;
            list.replaceChildren();
            field.setAttribute('aria-expanded', 'false');
            hitsNow = [];
            return;
        }
        const parts = q.split(/\s+/);
        const all = places().filter((p) => parts.every((w) => p.words.includes(w)));
        // a hit in the name before one only in the hint
        const hits = [...all.filter((p) => parts.every((w) => fold(p.name).includes(w))), ...all.filter((p) => !parts.every((w) => fold(p.name).includes(w)))].slice(0, MAX_HITS);
        active = 0;
        list.replaceChildren(...(hits.length ? hits.map((p, i) => {
            const li = node('li', 'settings-hit' + (i === 0 ? ' on' : ''));
            li.setAttribute('role', 'option');
            li.append(node('span', 'settings-hit-name', p.name));
            if (p.block && p.block !== p.name) li.append(node('span', 'settings-hit-block', p.block));
            li.addEventListener('pointerdown', (ev) => ev.preventDefault());
            li.addEventListener('click', () => go(p.x));
            return li;
        }) : [node('li', 'settings-hit none', t('settings.searchNone'))]));
        list.hidden = false;
        field.setAttribute('aria-expanded', 'true');
        hitsNow = hits.map((p) => p.x);
    }

    /** Closes the search and goes to a place: folded sections on the way open, the place lights up. @param {Element} x */
    function go(x) {
        close();
        openListOf(x);
        for (let d = x.closest('details'); d; d = d.parentElement?.closest('details') || null) /** @type {HTMLDetailsElement} */ (d).open = true;
        // a label's field is where the user acts; the summary or heading itself otherwise
        const target = /** @type {HTMLElement} */ (x.matches('summary') ? x.parentElement : x);
        target.scrollIntoView({ block: 'center' });
        target.classList.remove('settings-found');
        void target.offsetWidth;
        target.classList.add('settings-found');
        setTimeout(() => target.classList.remove('settings-found'), 1800);
        const input = x.matches('label') ? /** @type {HTMLElement | null} */ (x.querySelector('input:not([type=checkbox]):not([type=radio]), select, textarea')) : null;
        input?.focus({ preventScroll: true });
    }

    /** @param {number} step */
    function move(step) {
        const items = [...list.querySelectorAll('.settings-hit:not(.none)')];
        if (!items.length) return;
        active = (active + step + items.length) % items.length;
        items.forEach((li, i) => li.classList.toggle('on', i === active));
        items[active].scrollIntoView({ block: 'nearest' });
    }

    /** Opens the bar with an empty field and the cursor in it. */
    function open() {
        if (o.bar) o.bar.hidden = false;
        o.toggle?.setAttribute('aria-pressed', 'true');
        field.value = '';
        render();
        field.focus();
    }

    /** Empties the field; a bar of its own closes, in the chat menu the search folds away. */
    function close() {
        field.value = '';
        render();
        field.blur();
        if (o.bar) o.bar.hidden = true;
        o.toggle?.setAttribute('aria-pressed', 'false');
        foldPanelFind(field);
    }

    o.toggle?.addEventListener('click', () => { if (o.bar?.hidden) open(); else close(); });
    field.addEventListener('input', render);
    field.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); move(ev.key === 'ArrowDown' ? 1 : -1); return; }
        if (ev.key === 'Enter' && hitsNow[active]) { ev.preventDefault(); go(hitsNow[active]); return; }
        // Escape empties the field first, then closes the bar; the page closes on the next one
        if (ev.key === 'Escape' && (field.value || o.bar)) { ev.preventDefault(); ev.stopPropagation(); if (field.value) { field.value = ''; render(); } else close(); }
    });
    field.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== field) list.hidden = true; }, 150); });
    field.addEventListener('focus', () => { if (field.value.trim()) render(); });
    return { close };
}

/** @type {{ close: () => void } | null} */
let settingsFind = null;

/** Once at the start. */
export function setupSettingsSearch() {
    const field = /** @type {HTMLInputElement} */ (document.getElementById('settings-search'));
    settingsFind = makePageFind({
        field,
        list: /** @type {HTMLElement} */ (document.getElementById('settings-search-hits')),
        bar: /** @type {HTMLElement} */ (field.closest('.settings-search')),
        toggle: /** @type {HTMLElement} */ (document.getElementById('settings-find')),
        own: '#settings',
        box: () => el.settings.querySelector('.dialog'),
    });
    document.getElementById('settings-search-close')?.addEventListener('click', () => settingsFind?.close());
}

/** The settings open: the bar closed (a search of last time does not stay). */
export function resetSettingsSearch() {
    settingsFind?.close();
}
