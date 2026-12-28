/* OpenFolk web app: the jump marks at the left edge of a chat (wish of the user, 2026-12-23, as in Codex): one short line
   per message of the user, dark for the turns on screen. Pointing at one shows the message and how its answer begins, a
   click goes there. Only with a mouse and room for the gutter (chat.css); touch screens have neither.
   Everything is read from the drawn history, so whatever draws or removes a message needs to know nothing of the marks. */
import { node } from './core.js';
import { t } from './i18n.js';
import { jumpToEntry } from './list.js';

/** @typedef {import('./panes.js').Pane} Pane */

/** A routine's prompt stands on the user's side but is none of their messages. */
const OWN = ':scope > .bubble.me:not(.routine)[data-eid]';
/** Enough for the lines the preview shows; the rest is cut by CSS. */
const PREVIEW_CHARS = 300;

const short = (/** @type {Element | null | undefined} */ k) => (k?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, PREVIEW_CHARS);

/** @param {Element} bubble */
const messageText = (bubble) => short(bubble.querySelector(':scope > .text, :scope > .transcript')) || t('chat.jumpAttachment');

/** How the last answer before the user's next message begins. @param {Element} bubble */
function answerText(bubble) {
    let text = '';
    for (let k = bubble.nextElementSibling; k && !k.matches('.bubble.me'); k = k.nextElementSibling) {
        if (k.matches('.answer')) text = short(k.querySelector('.result-title, .bubble .content')) || text;
    }
    return text;
}

/** Keeps the marks of a new pane in step with its history. @param {Pane} p */
export function watchJumpMarks(p) {
    const { messages, jumpMarks: rail, jumpPreview: preview } = p.el;
    /** @type {HTMLElement[]} the user's messages, in the order of the marks */
    let own = [];
    let frame = 0;

    const hidePreview = () => { preview.hidden = true; };

    /** Dark: every turn (a message up to the next one) that is partly on screen. */
    function paint() {
        frame = 0;
        const view = messages.getBoundingClientRect();
        if (rail.hidden || !view.height) return;
        const tops = own.map((b) => b.getBoundingClientRect().top);
        /** @type {HTMLElement | null} */
        let first = null;
        own.forEach((_, i) => {
            const on = tops[i] < view.bottom && (i + 1 === own.length || tops[i + 1] > view.top + 1);
            const mark = /** @type {HTMLElement} */ (rail.children[i]);
            mark.classList.toggle('on', on);
            if (on && !first) first = mark;
        });
        // more marks than fit: the rail scrolls along, but not away under the pointer
        if (first && rail.scrollHeight > rail.clientHeight && !rail.matches(':hover')) {
            rail.scrollTop = /** @type {HTMLElement} */ (first).offsetTop - rail.clientHeight / 2;
        }
    }
    const schedule = () => { frame = frame || requestAnimationFrame(paint); };

    function rebuild() {
        const now = /** @type {HTMLElement[]} */ ([...messages.querySelectorAll(OWN)]);
        if (now.length !== own.length || now.some((b, i) => b !== own[i])) {
            own = now;
            hidePreview();
            rail.replaceChildren(...own.map((b) => {
                // the text is for screen readers (chat.css hides it); no tab stops, a long chat would have hundreds
                const mark = /** @type {HTMLButtonElement} */ (node('button', 'jump-mark', messageText(b)));
                mark.type = 'button';
                mark.tabIndex = -1;
                return mark;
            }));
            // one message is no place to jump to
            rail.hidden = own.length < 2;
        }
        schedule();
    }

    /** @param {Event} ev */
    const messageOf = (ev) => {
        const mark = ev.target instanceof Element ? ev.target.closest('.jump-mark') : null;
        return mark ? { mark, bubble: own[[...rail.children].indexOf(mark)] } : null;
    };
    rail.addEventListener('mouseover', (ev) => {
        const at = messageOf(ev);
        if (!at?.bubble) return hidePreview();
        const answer = answerText(at.bubble);
        preview.replaceChildren(node('div', 'jump-preview-text', messageText(at.bubble)));
        if (answer) preview.append(node('div', 'jump-preview-answer', answer));
        preview.hidden = false;
        const box = messages.getBoundingClientRect();
        const r = at.mark.getBoundingClientRect();
        const top = r.top + r.height / 2 - box.top - preview.offsetHeight / 2;
        preview.style.top = `${Math.max(8, Math.min(top, box.height - preview.offsetHeight - 8))}px`;
    });
    rail.addEventListener('mouseleave', hidePreview);
    rail.addEventListener('click', (ev) => {
        const id = messageOf(ev)?.bubble?.dataset.eid;
        if (!id) return;
        p.jumpTo = id;
        // the message on top, its answer below it
        jumpToEntry(p, 'start');
    });

    new MutationObserver(rebuild).observe(messages, { childList: true });
    new ResizeObserver(schedule).observe(messages);
    messages.addEventListener('scroll', schedule, { passive: true });
}
