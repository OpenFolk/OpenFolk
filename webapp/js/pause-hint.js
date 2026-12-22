// A long chat after a pause (token management, 2026-12-10, plan B3): Claude keeps a conversation in its prompt cache
// only for a while; after that the next message pays for the whole context anew. When the cache has run out and the
// context is large, a line above the input offers to compact as soon as the chat is opened or its input is entered,
// before anything is typed (wish of the user, 2026-12-10: asking only on "send" came too late). Sending is never held
// up: without an answer the message goes out as it is. No pop-up, no block.
import { locale, t } from './i18n.js';
import { node, state } from './core.js';
import { bot, isGroup, isPerson, modelOf, responsibleMachine } from './e2e.js';
import { engineOfModel } from './menus.js';
import { chatStatus } from './list.js';

/**
 * How long Claude Code keeps the prompt cache: an hour on the subscription, five minutes on an API key (the default
 * of Anthropic's cache; Claude Code's own note on its sessions names the hour for the subscription).
 */
export const CACHE_MINUTES = { subscription: 60, apikey: 5 };
/**
 * From this many tokens of context a chat counts as long, unless the account sets its own (SharedSettings.pauseHintTokens,
 * 0 = never). Tokens only, no share of the window (wish of the user, 2026-12-11): re-reading costs by tokens, and with a
 * window of a million 11 % are already 110k.
 */
export const PAUSE_HINT_TOKENS = 100000;
/** The thresholds the setup offers. */
export const PAUSE_HINT_CHOICES = [0, 50000, 100000, 200000, 300000, 500000];

/** The account's threshold. */
export function pauseHintTokens() {
    const v = state.settings && state.settings.pauseHintTokens;
    return typeof v === 'number' ? v : PAUSE_HINT_TOKENS;
}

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
    const f = pauseFacts(chatId, now);
    if (!f || text.startsWith('/')) return false;
    const min = pauseHintTokens();
    if (!min || f.tokens < min) return false;
    return f.minutesAgo > f.cacheMinutes;
}

/**
 * Whether the conditions of the line hold now, for the note in the context ring's menu (wish of the user, 2026-12-19):
 * also once the line was shown or answered, and with the line switched off (Setup › Bots, "Never") by the default
 * threshold, so the menu still says why the next message costs more.
 * @param {string} chatId
 */
export function pauseHintApplies(chatId, now = Date.now()) {
    const f = pauseFacts(chatId, now);
    if (!f) return false;
    return f.tokens >= (pauseHintTokens() || PAUSE_HINT_TOKENS) && f.minutesAgo > f.cacheMinutes;
}

/**
 * The figures the line judges by, for its tooltip and pauseHintNeeded: the context as the ring shows it, minutes since
 * the chat last worked, how long the cache lasts. Null for a chat it never applies to.
 * @param {string} chatId
 * @returns {{ tokens: number, max: number, minutesAgo: number, lastActive: number, cacheMinutes: number, apikey: boolean } | null}
 */
export function pauseFacts(chatId, now = Date.now()) {
    const b = bot(chatId);
    if (!b || isGroup(chatId) || isPerson(chatId)) return null;
    if (engineOfModel(modelOf(chatId)) !== 'claude' || chatStatus(chatId).state !== 'idle') return null;
    const last = lastActive(chatId);
    if (!last) return null;
    const host = responsibleMachine(b);
    const apikey = !!(host && state.machineSettings[host] && state.machineSettings[host].settings.claudeAuth === 'apikey');
    return {
        tokens: state.context[chatId] || 0, max: state.contextMax[chatId] || 0, minutesAgo: Math.floor((now - last) / 60000), lastActive: last,
        cacheMinutes: apikey ? CACHE_MINUTES.apikey : CACHE_MINUTES.subscription, apikey,
    };
}

/**
 * The line's conditions with this chat's figures, as its tooltip (wish of the user, 2026-12-11): so it can be seen
 * why it came.
 * @param {string} chatId
 */
export function pauseHintTip(chatId) {
    const f = pauseFacts(chatId);
    if (!f) return '';
    const n = (x) => x.toLocaleString(locale());
    const context = f.max ? t('pauseHint.tipContextOf', { tokens: n(f.tokens), max: n(f.max), percent: String(Math.round(f.tokens / f.max * 100)) }) : t('pauseHint.tipContext', { tokens: n(f.tokens) });
    return [
        t('pauseHint.tipIntro'),
        t('pauseHint.tipLong', { min: n(pauseHintTokens() || PAUSE_HINT_TOKENS) }) + ' ' + context,
        t(f.apikey ? 'pauseHint.tipCacheKey' : 'pauseHint.tipCacheSub', { minutes: String(f.cacheMinutes) }) + ' ' + t('pauseHint.tipAgo', { minutes: n(f.minutesAgo) }),
        t('pauseHint.tipOnce'),
    ].join('\n');
}

/**
 * The note at the end of the chat, as the line "New session: … tokens loaded" with its link (wish of the user,
 * 2026-12-19/20): it scrolls with the messages, is not fixed above the input, and offers only "Compact" and "Clear",
 * named as in the context ring's menu (2026-12-14). Typing on or sending makes it go; "Never" under Setup › Bots
 * switches it off. `choose` gets the button's action, null hides the note.
 * @param {HTMLElement} box
 * @param {((action: 'compact' | 'clear') => void) | null} choose
 */
export function showPauseHint(box, choose, tip = '') {
    box.replaceChildren();
    box.hidden = !choose;
    if (!choose) return;
    const text = node('span', 'pause-hint-text', t('pauseHint.text'));
    if (tip) text.title = tip;
    const buttons = node('span', 'pause-hint-buttons');
    /** @type {['compact' | 'clear', string, string][]} */
    const choices = [['compact', 'menu.compactContext', ''], ['clear', 'menu.clearShort', 'pauseHint.clearTip']];
    for (const [action, key, title] of choices) {
        const k = node('button', 'handover-link', t(key));
        k.type = 'button';
        k.dataset.action = action;
        if (title) k.title = t(title);
        k.addEventListener('click', () => choose(action));
        buttons.appendChild(k);
    }
    box.append(text, buttons);
}
