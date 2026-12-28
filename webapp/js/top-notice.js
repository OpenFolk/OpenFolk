/* OpenFolk web app: the panel at the top edge for messages that matter (a success, something to look at), away from the
   composer. A short confirmation ("Saved") stays a toast (core.js). It takes neither the focus nor a tap elsewhere. */
import { node } from './core.js';
import { t } from './i18n.js';

const NOTICE_MS = 12_000;
/** How far up a finger pushes the panel to put it away. */
const SWIPE_PX = 24;

let timer = 0;

/** Puts the panel away. */
export function closeTopNotice() {
    clearTimeout(timer);
    document.getElementById('top-notice')?.remove();
}

/**
 * Shows a message in the panel; a new one replaces it. It goes by itself, with ×, by its button or pushed up.
 * @param {{ title: string, sub?: string, mark?: string, festive?: boolean, action?: { label: string, run: () => void }, ms?: number,
 *   rows?: { text: string, sub?: string, state?: string, run: () => void }[], onClose?: () => void }} o
 *   ms: 0 keeps it until the user puts it away; rows: lines to tap below the text; onClose: the user put it away or tapped a row
 *   mark: an SVG of our own in front of the text; festive: a handful of dots in the logo's colors, once
 */
export function topNotice({ title, sub, mark, festive, action, ms = NOTICE_MS, rows, onClose }) {
    closeTopNotice();
    const away = () => { closeTopNotice(); onClose?.(); };
    const panel = node('div', 'top-notice');
    panel.id = 'top-notice';
    panel.setAttribute('role', 'status');
    if (festive) {
        const dots = node('span', 'top-notice-dots');
        dots.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < 9; i++) dots.appendChild(node('i'));
        panel.append(dots);
    }
    if (mark) {
        const m = node('span', 'top-notice-mark');
        m.innerHTML = mark;
        panel.append(m);
    }
    const text = node('div', 'top-notice-text');
    text.append(node('strong', '', title));
    if (sub) text.append(node('span', 'top-notice-sub', sub));
    if (rows?.length) {
        panel.classList.add('with-rows');
        const list = node('div', 'top-notice-rows');
        for (const r of rows) {
            const b = node('button', 'top-notice-row' + (r.state ? ` st-${r.state}` : ''));
            b.type = 'button';
            b.append(node('span', '', r.text));
            if (r.sub) b.append(node('span', 'top-notice-sub', r.sub));
            b.addEventListener('click', () => { away(); r.run(); });
            list.append(b);
        }
        text.append(list);
    }
    panel.append(text);
    if (action) {
        const b = node('button', 'btn small', action.label);
        b.type = 'button';
        b.addEventListener('click', () => { closeTopNotice(); action.run(); });
        panel.append(b);
    }
    const x = node('button', 'top-notice-close', '×');
    x.type = 'button';
    x.setAttribute('aria-label', t('common.close'));
    x.addEventListener('click', away);
    panel.append(x);

    let from = NaN;
    panel.addEventListener('pointerdown', (ev) => { from = ev.clientY; });
    panel.addEventListener('pointermove', (ev) => { if (from - ev.clientY > SWIPE_PX) { from = NaN; away(); } });
    panel.addEventListener('pointerup', () => { from = NaN; });
    panel.addEventListener('pointerleave', () => { from = NaN; });

    document.body.appendChild(panel);
    if (ms) timer = window.setTimeout(closeTopNotice, ms);
}
