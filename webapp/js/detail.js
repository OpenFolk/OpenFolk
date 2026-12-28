/* OpenFolk web app: the page of one card of the bot's page (wish of the user, 2026-12-14). Routines, skills and rules
   show as cards with a title and a line below it; a tap opens this page with the details, the card's actions and, where
   there is one, "Delete" with a tooltip that says what deleting means. A dialog on wide screens, a page with Back on the
   phone (.overlay.page). The knowledge keeps its own page, a form (#knowledge-editor), in the same look. */
import { t } from './i18n.js';
import { el } from './core.js';
import { focusFirst } from './platform.js';

/**
 * `actions`: the card's main buttons (Run, Approve), in the bar at the bottom after Close, which stays in view while
 * the page scrolls (wish of the user, 2026-12-22).
 * @typedef {{ label: string, action: string, tip?: string, primary?: boolean, run: () => void }} DetailAction
 * @typedef {{ key: string, title: string, sub?: string, fill: (body: HTMLElement) => void,
 *   actions?: DetailAction[], remove?: { tip: string, run: () => void } }} Detail
 */

/** What the page shows; null while it is closed. @type {Detail | null} */
let shown = null;

/** Opens the page of a card. `key` names it, so a list drawn again can refill it (refreshDetail). @param {Detail} d */
export function openDetail(d) {
    shown = d;
    draw();
    el.detail.hidden = false;
    focusFirst(/** @type {HTMLElement} */ (el.detail.querySelector('[data-close]')));
}

/** The card behind the page changed (its list came again): drawn anew, or closed when `d` is null (it is gone). */
export function refreshDetail(key, /** @type {Detail | null} */ d) {
    if (!shown || shown.key !== key || el.detail.hidden) return;
    if (!d) { closeDetail(); return; }
    shown = d;
    draw();
}

/** Whether the page shows the card of `key`. */
export const detailShows = (key) => Boolean(shown && shown.key === key && !el.detail.hidden);

export function closeDetail() {
    el.detail.hidden = true;
    shown = null;
}

function draw() {
    if (!shown) return;
    const d = shown;
    el.detailTitle.textContent = d.title;
    el.detailSub.textContent = d.sub || '';
    el.detailSub.hidden = !d.sub;
    el.detailBody.replaceChildren();
    d.fill(el.detailBody);
    el.detailDelete.hidden = !d.remove;
    el.detailDelete.title = d.remove ? d.remove.tip : '';
    el.detailDelete.setAttribute('aria-label', d.remove ? `${t('common.delete')}: ${d.remove.tip}` : t('common.delete'));
    const bar = /** @type {HTMLElement} */ (el.detailDelete.parentElement);
    for (const b of bar.querySelectorAll('[data-detail-action]')) b.remove();
    for (const a of d.actions || []) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = a.primary ? 'primary' : 'btn';
        b.textContent = a.label;
        b.dataset.action = a.action;
        b.dataset.detailAction = '';
        if (a.tip) b.title = a.tip;
        b.addEventListener('click', a.run);
        bar.append(b);
    }
}

/** Once at the start: "Delete" runs what the shown card gave it (it asks first itself). */
export function setupDetail() {
    el.detailDelete.addEventListener('click', () => shown?.remove?.run());
    // a card's page holds buttons, not a form to send
    el.detail.querySelector('form')?.addEventListener('submit', (ev) => ev.preventDefault());
}
