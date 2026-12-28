/* OpenFolk web app: jobs between bots, their results and the instructions of routines take one line each in the chat (#124): who, how it begins, when.
   A tap on the line shows the whole message, one more on its head folds it again. Nothing of the message leaves the bubble, it is
   only hidden (chat.css .job-folded), so search, marks and the message menu find it as before. */
import { node } from './core.js';
import { timeStamp } from './e2e.js';
import { t } from './i18n.js';

/** Entries the user opened: they stay open when the chat is drawn anew. @type {Set<string>} */
const opened = new Set();
/** Enough for the widest line; the rest is cut by CSS. */
const SNIPPET_CHARS = 200;

/** How a message begins, without the signs of Markdown. @param {any} e */
function snippet(e) {
    const line = String(e.text || '').split('\n').map((l) => l.replace(/[*`_]{1,3}(\S(?:.*?\S)?)[*`_]{1,3}/g, '$1').replace(/^[\s#>*\-|]+/, '').trim()).find(Boolean);
    return (line || (e.attachments || []).map((a) => a.name).filter(Boolean).join(', ')).slice(0, SNIPPET_CHARS);
}

/** @param {HTMLElement} b @param {boolean} open */
function setOpen(b, open) {
    b.classList.toggle('job-folded', !open);
    const line = /** @type {HTMLElement | null} */ (b.querySelector(':scope > .job-line'));
    if (!line) return;
    line.setAttribute('aria-expanded', String(open));
    line.title = t(open ? 'chat.jobFold' : 'chat.jobUnfold');
    const id = b.dataset.eid;
    if (id && open) opened.add(id);
    else if (id) opened.delete(id);
}

/**
 * Folds the finished bubble of a job or a result into its line. The event "X answered the job after 3 min." written
 * right before a result moves into the bubble: one line per job.
 * @param {HTMLElement} b @param {any} e @param {string} who the head's text @param {string} color @param {Element | null} before the last line of the chat
 */
export function foldJob(b, e, who, color, before) {
    const line = /** @type {HTMLButtonElement} */ (node('button', 'job-line'));
    line.type = 'button';
    const name = node('span', 'job-line-who', who);
    name.style.color = color;
    const when = node('span', 'job-line-time');
    when.appendChild(timeStamp(e.ts));
    line.append(node('span', 'job-line-arrow'), name, node('span', 'job-line-text', snippet(e)), when);
    const toggle = (/** @type {Event} */ ev) => { ev.stopPropagation(); setOpen(b, b.classList.contains('job-folded')); };
    line.addEventListener('click', toggle);
    // the head stands where the line was: a second tap there folds
    b.querySelector(':scope > .sender')?.addEventListener('click', toggle);
    b.prepend(line);
    if (e.fromChat && before instanceof HTMLElement && before.classList.contains('event') && before.dataset.ts === e.ts) {
        before.remove();
        line.after(node('div', 'job-event', before.textContent || ''));
    }
    setOpen(b, Boolean(e.id && opened.has(e.id)));
}

/** A message jumped to is shown in full. @param {HTMLElement} b */
export function unfoldJob(b) {
    if (b.classList.contains('job-folded')) setOpen(b, true);
}
