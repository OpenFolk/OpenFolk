// A long chat after a pause (token management, 2026-12-10, plan B3): Claude keeps a conversation in its prompt cache
// only for a while; after that the next message pays for the whole context anew. When the cache has run out and the
// context is large, a line above the input offers to compact as soon as the chat is opened or its input is entered,
// before anything is typed (wish of the user, 2026-12-10: asking only on "send" came too late). Sending is never held
// up: without an answer the message goes out as it is. No pop-up, no block.
import { t } from './i18n.js';
import { node, state } from './core.js';
import { bot, isGroup, isPerson, modelOf, responsibleMachine } from './e2e.js';
import { engineOfModel } from './menus.js';
import { chatStatus } from './list.js';

/**
 * How long Claude Code keeps the prompt cache: an hour on the subscription, five minutes on an API key (the default
 * of Anthropic's cache; Claude Code's own note on its sessions names the hour for the subscription).
 */
export const CACHE_MINUTES = { subscription: 60, apikey: 5 };
/** A context this large counts as long: 100k tokens, or 60 % of the model's window. */
export const LONG_TOKENS = 100000;
export const LONG_SHARE = 0.6;

/** chat -> the last activity its line was shown for: shown once per pause, not again on every visit. */
const offered = new Map();

/** Whether the line was shown already for the chat's current pause. @param {string} chatId */
export function pauseHintShown(chatId) {
    return offered.get(chatId) === lastActive(chatId);
}

/** Notes that the line was shown for the chat's current pause. @param {string} chatId */
export function notePauseHint(chatId) {
    offered.set(chatId, lastActive(chatId));
}

/** When the chat last worked: the newest entry of its history that is not a line of the app. */
function lastActive(chatId) {
    const list = state.history[chatId] || [];
    for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i];
        if (e.role !== 'event' && e.ts) return Date.parse(e.ts);
    }
    return 0;
}

/**
 * Whether sending into the chat now would pay for a long context anew: a bot's chat on Claude, idle, with a large
 * context, last active longer ago than the cache lasts. Not for a slash command (`/compact` itself).
 * @param {string} chatId
 * @param {string} text
 */
export function pauseHintNeeded(chatId, text, now = Date.now()) {
    const b = bot(chatId);
    if (!b || isGroup(chatId) || isPerson(chatId) || text.startsWith('/')) return false;
    if (engineOfModel(modelOf(chatId)) !== 'claude' || chatStatus(chatId).state !== 'idle') return false;
    const tokens = state.context[chatId] || 0, max = state.contextMax[chatId] || 0;
    if (tokens < LONG_TOKENS && !(max && tokens / max >= LONG_SHARE)) return false;
    const last = lastActive(chatId);
    if (!last) return false;
    const host = responsibleMachine(b);
    const auth = host && state.machineSettings[host] ? state.machineSettings[host].settings.claudeAuth : 'subscription';
    const minutes = auth === 'apikey' ? CACHE_MINUTES.apikey : CACHE_MINUTES.subscription;
    return now - last > minutes * 60000;
}

/**
 * The line above the input: "Compact now" or "Not needed"; `choose` gets true for compacting, null hides it.
 * @param {HTMLElement} box
 * @param {((compact: boolean) => void) | null} choose
 */
export function showPauseHint(box, choose) {
    box.replaceChildren();
    box.hidden = !choose;
    if (!choose) return;
    box.appendChild(node('span', 'pause-hint-text', t('pauseHint.text')));
    const buttons = node('span', 'pause-hint-buttons');
    for (const [key, compact] of /** @type {[string, boolean][]} */ ([['pauseHint.compactNow', true], ['pauseHint.notNeeded', false]])) {
        const k = node('button', compact ? 'btn small primary' : 'btn small', t(key));
        k.type = 'button';
        k.dataset.compact = String(compact);
        k.addEventListener('click', () => choose(compact));
        buttons.appendChild(k);
    }
    box.appendChild(buttons);
}
