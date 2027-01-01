/* OpenFolk web app: the chat list as last seen, kept on this device per relay and account. A start (a reload, the
   desktop app, the phone app) draws it at once from here, before the relay and the machines answer; their frames then
   replace it. Only what the list shows: bots, team chats, sections, the last message of each chat and its time, and
   the plans' quota of the head (with the subscription, which picks its bars). */
import { presenting } from './presentation.js';
import { DEVICE_KEY, SIGNED_OUT_KEY, relayScope, state, storage } from './core.js';

/** Small pictures stay in the cache; one larger than this is left out (the list shows the initial until the frame). */
const AVATAR_MAX = 60000;
/** The whole entry stays well below the 5 MB a browser gives a page; without pictures if it would be larger. */
const CACHE_MAX = 2500000;

/** A short, stable name for an account's device key: the key itself goes into no name of the storage. */
function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(36);
}

/** The storage name for the account of a device key on this relay. */
export const listCacheKey = (device) => `openfolk-list${relayScope}-${hash(device)}`;

/** The Claude subscription as last seen, until the machine's account frame comes (list.js picks the bars by it). */
export let cachedSubscription = '';

/** Chats whose last message came from the cache: the first bot list asks their machines once more. */
export const cachedLast = new Set();

/** Fills the state from the cache, if this device is signed in; true when there was one. */
export function loadListCache() {
    const device = storage.get(DEVICE_KEY);
    // the cache holds the whole list, also what the presentation mode hides
    if (!device || storage.get(SIGNED_OUT_KEY) || presenting()) return false;
    let c = null;
    try { c = JSON.parse(storage.get(listCacheKey(device)) || 'null'); } catch { /* an old or broken entry: none */ }
    if (!c || !Array.isArray(c.bots)) return false;
    state.bots = c.bots;
    state.groups = Array.isArray(c.groups) ? c.groups : [];
    state.categories = Array.isArray(c.categories) ? c.categories : [];
    Object.assign(state.last, c.last || {});
    Object.assign(state.lastTs, c.lastTs || {});
    for (const id of Object.keys(c.last || {})) cachedLast.add(id);
    if (c.usage) state.usage = c.usage;
    if (c.usageCodex) state.usageCodex = c.usageCodex;
    // not as an account frame: the account line on the status page waits for the real one
    if (c.subscription) cachedSubscription = c.subscription;
    return true;
}

let timer = 0;

/** Keeps the list as it is now, a moment later (bots, previews and times change in bursts). */
export function saveListCache() {
    if (timer) return;
    timer = window.setTimeout(() => {
        timer = 0;
        const device = storage.get(DEVICE_KEY);
        if (!device || !state.botsKnown || presenting()) return;
        // avatarPending: the list shows the initials, not the drawn figure of a bot without a picture
        const small = (b) => (b.avatar && b.avatar.length > AVATAR_MAX ? { ...b, avatar: '', avatarPending: true } : b);
        const entry = {
            bots: state.bots.map(small), groups: state.groups.map(small), categories: state.categories, last: state.last, lastTs: state.lastTs,
            usage: state.usage || null, usageCodex: state.usageCodex || null, subscription: state.accounts?.claude?.subscription || cachedSubscription || null,
        };
        let text = JSON.stringify(entry);
        if (text.length > CACHE_MAX) text = JSON.stringify({ ...entry, bots: state.bots.map((b) => ({ ...b, avatar: '', avatarPending: Boolean(b.avatar) })), groups: state.groups.map((g) => ({ ...g, avatar: '', avatarPending: Boolean(g.avatar) })) });
        if (text.length <= CACHE_MAX) storage.set(listCacheKey(device), text);
    }, 2000);
}

/** An account leaves this device: its list goes with it. */
export function dropListCache(device) {
    if (device) storage.remove(listCacheKey(device));
}
