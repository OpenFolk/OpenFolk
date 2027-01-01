/* OpenFolk web app: answers to approval cards on their way to the bot's machine. A phone often holds a connection the relay
   dropped long ago: an answer sent into it is gone, and the card stayed dimmed without a word (reported by the user,
   2026-12-26). So an answer stays here until the machine closes its card: without that the connection is checked, then made
   anew, and the machine's fresh list decides: a card it no longer has was answered, one it still lists gets the answer again.
   Sending again blindly over the same connection would come to a card already closed, an error in the chat. */
import { t } from './i18n.js';
import { node, state } from './core.js';
import { missionApprovals, send } from './e2e.js';
import { checkConnection, connect, reconnectNow } from './connection.js';
import { renderTodos } from './todos.js';

/** No answer this long: ask whether the connection still lives (it is made anew if nothing comes back). */
const CHECK_MS = 3_000;
/** Still none: a new connection in any case, once per tap. */
const RECONNECT_MS = 12_000;
/** The card says that the answer did not arrive, with "Send again". */
const FAILED_MS = 25_000;

/** @typedef {{ frame: any, machine: string | undefined, card: HTMLElement | null, ws: WebSocket | null, at: number, failed: boolean, timers: any[] }} Answer */
/** By the id of the approval. @type {Map<string, Answer>} */
const waiting = new Map();

/** The connection an answer can go out on; before the sign-in the relay takes nothing. */
const liveSocket = () => (state.signedIn && state.ws?.readyState === WebSocket.OPEN ? state.ws : null);

/** Sends the answer to an approval and dims its card, if it has one, until the machine closes it. @param {HTMLElement | null} [card] */
export function answerApproval(frame, machine, card = null) {
    forget(frame.id);
    /** @type {Answer} */
    const x = { frame, machine, card, ws: null, at: 0, failed: false, timers: [] };
    waiting.set(frame.id, x);
    transmit(x);
    watch(x);
}

/** Whether an answer to this approval is on its way (not one given up). */
export const isAnswering = (id) => waiting.get(id)?.failed === false;

/** The card an answer was given on, kept with what was picked while the chat is drawn anew. @returns {HTMLElement | null} */
export const answeredCard = (id) => waiting.get(id)?.card || null;

/** The machine closed the card. */
export function forget(id) {
    waiting.get(id)?.timers.forEach(clearTimeout);
    waiting.delete(id);
}

/**
 * A machine sent its open approvals (state.approvals, or with `missions` its missions, which come in a frame of their
 * own): an answered one that is gone arrived, one still there gets its answer again.
 */
export function checkAnswers(machine, missions = false) {
    for (const [id, x] of waiting) {
        if (x.machine !== machine || (x.frame.type === 'mission_approval_reply') !== missions) continue;
        if (missions ? !missionApprovals().some((a) => a.id === id) : !state.approvals[id]) forget(id);
        else if (x.ws !== liveSocket() || Date.now() - x.at > CHECK_MS) transmit(x);
    }
}

/** @param {Answer} x */
function transmit(x) {
    x.ws = liveSocket();
    x.at = Date.now();
    send(x.frame, x.machine);
}

/** @param {Answer} x */
function watch(x) {
    x.failed = false;
    show(x);
    x.timers.forEach(clearTimeout);
    x.timers = [
        setTimeout(checkConnection, CHECK_MS),
        // without a connection the app is already trying (connection.js)
        setTimeout(() => { if (state.ws && state.ws === x.ws) connect(); }, RECONNECT_MS),
        setTimeout(() => { x.failed = true; show(x); renderTodos(); }, FAILED_MS),
    ];
}

/** The line on every copy of the card: "Sending …", or that it did not arrive. @param {Answer} x */
function show(x) {
    const cards = new Set([...(x.card ? [x.card] : []), .../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(`.approval[data-approval="${CSS.escape(x.frame.id)}"]`))]);
    for (const k of cards) mark(x, k);
}

/** A copy of an answered card drawn later gets its line too. @param {string} id @param {HTMLElement} k */
export function showAnswer(id, k) {
    const x = waiting.get(id);
    if (x) mark(x, k);
}

/** @param {Answer} x @param {HTMLElement} k */
function mark(x, k) {
    k.classList.add('sent');
    k.querySelector('.approval-sending')?.remove();
    const line = node('div', `approval-sending${x.failed ? ' failed' : ''}`, t(x.failed ? 'outbox.failed' : 'outbox.sending'));
    line.setAttribute('role', 'status');
    if (x.failed) {
        const again = node('button', 'btn small', t('outbox.retry'));
        again.type = 'button';
        // a new connection, not the same answer once more: the machine's list then says whether it is still needed
        again.addEventListener('click', () => { watch(x); reconnectNow(); });
        line.append(again);
    }
    k.appendChild(line);
}
