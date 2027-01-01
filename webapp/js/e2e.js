/* OpenFolk web app: end-to-end encryption, chat helpers and sending. */
import { dateFormat, t } from './i18n.js';
import { expectSaved } from './field-saved.js';
import { COLORS, E2E_SLOT, el, node, startParams, state } from './core.js';
import { connect } from './connection.js';
import { desktopMachine, relayAddress, secureStore } from './platform.js';
import { startApproval, takeApproval } from './qr-login.js';
import { alertDialog } from './dialogs.js';
import { avatarSvg, femaleName, outfitOf } from './agent-figure.js';
import { objectUrl, revokeObjectUrl, setViewSource, viewBar } from './view-bar.js';

// ================================================================ End-to-end encryption

/**
 * AES-256-GCM with the backends' key (E2E_KEY). It is taken over once via the pairing link
 * (#e2e=…, never sent to the server) or by entering it, and stored as a non-extractable key
 * in IndexedDB; the apps keep it in the Keychain/Keystore (platform.js). The relay then only sees routing information.
 */
export const e2e = { key: null, seenActive: false };
const RELAY_TYPES = new Set(['wake_status', 'wake', 'devices', 'device_logout', 'accounts', 'account_create', 'account_update', 'account_delete', 'account_invite', 'pair_request', 'pair_approve', 'totp_status', 'totp_begin', 'totp_confirm', 'totp_off', 'machine_tokens', 'machine_token_remove', 'machine_own', 'federation', 'federation_set', 'mailbox_set']);
const textEnc = new TextEncoder();
/**
 * Additional authenticated data that binds a frame to its direction (client to backend, backend to client). Browsers
 * and backends must use exactly these bytes, otherwise no frame can be decrypted.
 */
const AAD_TO_BACKEND = textEnc.encode('openfolk:c2b');
const AAD_FROM_BACKEND = textEnc.encode('openfolk:b2c');
const IDB_NAME = 'openfolk';

function b64(bytes) {
    let s = '';
    for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
    return btoa(s);
}

function unb64(text) {
    const s = text.trim().replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

/** Opens the database with the store 'kv'. */
function idb() {
    return new Promise((resolve, reject) => {
        const r = indexedDB.open(IDB_NAME, 1);
        r.onupgradeneeded = () => {
            r.result.createObjectStore('kv');
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
    });
}

export async function idbSet(k, v) {
    const db = await idb();
    await new Promise((resolve, reject) => {
        const tx = db.transaction('kv', 'readwrite');
        if (v === undefined) tx.objectStore('kv').delete(k); else tx.objectStore('kv').put(v, k);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
    });
}

async function idbGet(k, db) {
    db = db || await idb();
    return new Promise((resolve, reject) => {
        const r = db.transaction('kv').objectStore('kv').get(k);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
    });
}

/**
 * Take over the key from what the user entered: the key itself or a pairing link (`…/#e2e=<key>` or
 * `…/#pair=<token>&e2e=<key>`). Only the key is read; the link's token is not used here. Links carry the key as
 * base64url without padding, never percent-encoded, so there is nothing to decode.
 */
export async function adoptKey(text) {
    const link = text.match(/[#&]e2e=([^&\s]+)/);
    const raw = unb64(link ? link[1] : text);
    if (raw.length !== 32) throw new Error(t('e2e.keyLength'));
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    // The desktop app keeps it for the backend it starts on this computer; the page itself cannot read it back later
    if (desktopMachine) desktopMachine.key(relayAddress(), b64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
    if (secureStore) await secureStore.set(E2E_SLOT, b64(raw));
    else {
        try { await idbSet(E2E_SLOT, key); } catch { /* without IndexedDB only for this session */ }
    }
    e2e.key = key;
}

/** Delete the key on this device: the current relay's, or the one in `slot` (a relay that is removed, relays.js). */
export async function forgetKey(slot = E2E_SLOT) {
    if (secureStore) await secureStore.set(slot, '').catch(() => undefined);
    try { await idbSet(slot, undefined); } catch { /* ignore */ }
    if (slot === E2E_SLOT) e2e.key = null;
}

/** The key in `slot`: the current relay's, or another relay's for the shared list (others.js). */
export async function loadKey(slot = E2E_SLOT) {
    if (secureStore) {
        const raw = await secureStore.get(slot);
        return raw ? crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']) : null;
    }
    return (await idbGet(slot)) || null;
}

/**
 * Take over what a pairing link carries (`#pair=…` signs the device in once, `#e2e=…` is the key); true if there
 * was anything. `params`: the link's part behind '#'.
 * @param {URLSearchParams} params
 */
export async function adoptPairingLink(params) {
    const pair = params.get('pair');
    const key = params.get('e2e');
    if (pair) state.pairToken = pair;
    if (key) {
        try { await adoptKey(key); } catch (e) { void alertDialog(t('e2e.pairingFailed', { error: e.message })); }
    }
    return !!(pair || key);
}

export async function e2eStart() {
    if (!window.crypto || !crypto.subtle) return;
    try { e2e.key = await loadKey(); } catch { e2e.key = null; }
    await adoptPairingLink(startParams);
    // A new device's QR code, scanned with the camera app: approved once this device is signed in
    takeApproval(startParams);
    // Link pasted into a tab that is already open: the page does not reload, only the # part changes
    window.addEventListener('hashchange', async () => {
        const params = new URLSearchParams(location.hash.replace(/^#/, ''));
        try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
        if (takeApproval(params)) {
            startApproval();
            return;
        }
        if (!(await adoptPairingLink(params))) return;
        el.keyDialog.hidden = true;
        // reconnect so the backends send everything again (encrypted)
        if (state.ws) state.ws.close(); else connect();
    });
}

/**
 * Replay protection (ReplayGuard in shared/protocol.ts): every encrypted frame carries this page's sender id, a
 * growing counter and the time; a frame the relay delivers a second time, or one older than ten minutes, is dropped.
 */
const REPLAY_WINDOW_MS = 10 * 60_000;
/**
 * Replay guard of one connection to the relay: its own sender id and counter, and the highest counter seen per
 * backend sender. Each connection needs its own (the shared chat list opens one per account, others.js): a backend
 * numbers all its frames in one sequence, and frames of two sockets may arrive interleaved, so one shared guard
 * would drop valid frames as repeated, here and in the backend.
 * @returns {{ sender: string, counter: number, seen: Map<string, number>, chain: Promise<void> }}
 */
export function newChannel() {
    return { sender: Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join(''), counter: 0, seen: new Map(), chain: Promise.resolve() };
}
const mainChannel = newChannel();

async function encrypt(frame, ch = mainChannel, key = e2e.key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const guarded = Object.assign({}, frame, { _r: { t: Date.now(), s: ch.sender, n: ++ch.counter } });
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD_TO_BACKEND }, key, textEnc.encode(JSON.stringify(guarded)));
    return { type: 'e2e', iv: b64(iv), data: b64(data) };
}

/**
 * The frame, or null when it is a replay. Backends before protocol version 2 send no guard; their frames pass. `key`:
 * another relay's, for a connection of the shared list.
 */
export async function decrypt(f, ch = mainChannel, key = e2e.key) {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv), additionalData: AAD_FROM_BACKEND }, key, unb64(f.data));
    const { _r: r, ...frame } = JSON.parse(new TextDecoder().decode(plain));
    if (r && typeof r.s === 'string' && typeof r.n === 'number') {
        if (Math.abs(Date.now() - r.t) > REPLAY_WINDOW_MS || r.n <= (ch.seen.get(r.s) || 0)) {
            console.warn('E2E: frame rejected (repeated or too old)');
            return null;
        }
        ch.seen.set(r.s, r.n);
    }
    return frame;
}

export function askForKey(hint) {
    if (!el.keyDialog.hidden) return;
    el.keyError.hidden = !hint;
    el.keyError.textContent = hint || '';
    el.keyInput.value = '';
    el.keyDialog.hidden = false;
    el.keyInput.focus();
}

export const isGroup = (chatId) => typeof chatId === 'string' && chatId.startsWith('g:');
// Conversations: chatId `<bot id>~<id>` next to the main chat `<bot id>`; bot() returns the bot for both
export const botIdOf = (chatId) => String(chatId || '').split('~')[0];
export const isConversation = (chatId) => !isGroup(chatId || '') && String(chatId || '').includes('~');
export const bot = (id) => state.bots.find((b) => b.id === botIdOf(id));
export const conversation = (chatId) => {
    const b = isConversation(chatId) ? bot(chatId) : null;
    return b && (b.conversations || []).find((c) => `${b.id}~${c.id}` === chatId);
};
/** Whether a bot's chat is in plan mode (plan_mode; Claude only): the bot reads and plans, its plan comes as a card. */
export const planOf = (chatId) => Boolean(isConversation(chatId) ? (conversation(chatId) || {}).plan : (bot(chatId) || {}).plan);
/** Whether a bot's chat is in thrifty mode (thrifty_mode). */
export const thriftyOf = (chatId) => Boolean(isConversation(chatId) ? (conversation(chatId) || {}).thrifty : (bot(chatId) || {}).thrifty);
/** The thinking effort a bot's chat chose (chat_effort); '' = the engine's own. */
export const effortOf = (chatId) => (isConversation(chatId) ? (conversation(chatId) || {}).effort : (bot(chatId) || {}).effort) || '';

/**
 * What a chat's model takes and runs at: the levels it offers, the chat's own choice and the one it really runs at
 * (its own, else low in thrifty mode, else what the engine's settings or the model's own say; '' while not known yet).
 * `own` is what the default chip names: low in thrifty mode.
 * @returns {{ efforts: string[], chosen: string, own: string, running: string, thrifty: boolean }}
 */
export function effortInfo(chatId, models = modelsOfChat(chatId)) {
    const value = modelOf(chatId);
    const m = models.find((x) => x.value === value) || models.find((x) => x.resolvedModel === value);
    const efforts = (m && m.efforts) || [];
    // thrifty mode runs at low unless the chat chose a level (decided by the user, 2026-12-10)
    const thrifty = thriftyOf(chatId) && efforts.includes('low');
    const own = thrifty ? 'low' : (m && m.effort) || '';
    const chosen = efforts.length ? effortOf(chatId) : '';
    return { efforts, chosen, own, running: chosen || own, thrifty };
}
export const conversationTitle = (chatId) => (conversation(chatId) || {}).title || t('conversation.new');
/**
 * Whether a machine's backend knows an engine: one from before the user's own endpoint sends no address for it, one
 * from before Qwen Code and Goose no `handoverDesktop`, which came with them. It would refuse the name.
 */
export const knowsEngine = (settings, engine) => (engine === 'endpoint' ? typeof settings?.endpointUrl === 'string'
    : engine === 'qwen' || engine === 'goose' ? typeof settings?.handoverDesktop === 'boolean' : true);
const OTHER_ENGINES = ['codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'qwen', 'goose', 'langdock', 'endpoint'];
/**
 * Model of a chat: the conversation's, otherwise the bot's ('default' = default of the CLI). With Claude switched off
 * on the bot's machine a chat set to Claude runs on the first engine that is on (BotSession.modelChoice): that one.
 * One the plan does not include runs on Opus (modelInPlan).
 */
export function modelOf(chatId) {
    const b = bot(chatId);
    const model = (conversation(chatId) || {}).model || (b || {}).model || 'default';
    if (OTHER_ENGINES.some((e) => model === e || model.startsWith(e + ':'))) return model;
    const machine = b && machineOfChat(chatId);
    const off = (machine && state.machineSettings[machine]?.settings?.disabledEngines) || [];
    return (off.includes('claude') && OTHER_ENGINES.find((e) => !off.includes(e))) || modelInPlan(model, modelsOf(machine));
}

/** The Claude model a setting runs on under the plan, as modelInPlan() in shared/protocol.ts: on Pro Opus instead of Fable. */
function modelInPlan(model, list) {
    if (!list.some((m) => m.locked)) return model;
    return /fable/i.test((list.find((m) => m.value === model) || {}).resolvedModel || model) ? 'opus' : model;
}
export const group = (chatId) => state.groups.find((g) => 'g:' + g.id === chatId);
/** The pictures each machine sent, by bot: once per connection (presence.pictures), then only named as kept. */
const picturesOf = /** @type {Record<string, Map<string, string>>} */ ({});
/** Puts the kept pictures back into a "bots" frame, before anything reads it. @param {{ bots: any[], machine?: string }} f */
export function fillKeptPictures(f) {
    const had = picturesOf[f.machine || ''] || new Map();
    for (const b of f.bots) {
        if (!b.avatarKept) continue;
        b.avatar = had.get(b.id) || '';
        if (!b.avatar) b.avatarPending = true;
        delete b.avatarKept;
    }
    picturesOf[f.machine || ''] = new Map(f.bots.filter((b) => b.avatar).map((b) => [b.id, b.avatar]));
}
/** A chat with another person on the relay: `p:<their account id>`. */
export const isPerson = (chatId) => typeof chatId === 'string' && chatId.startsWith('p:');
/** A person chat with someone on another relay: 'p:<handle>@<domain>' (shared/address.ts). */
export const isRemotePerson = (chatId) => isPerson(chatId) && chatId.includes('@');
/** The other person of a person chat; one this account no longer reaches keeps a chat with the id as name. */
export const person = (chatId) => {
    const id = String(chatId).slice(2);
    if (id.includes('@')) {
        const c = state.contacts.find((x) => x.address === id);
        // a contact has no role on this relay: no admin, no reach; `remote` tells the places that show one
        return c ? { id, name: c.name, avatar: c.avatar, remote: true, contact: c } : { id, name: id, remote: true, gone: true };
    }
    return state.people.find((p) => p.id === id) || { id, name: id, gone: true };
};

export function clockTime(ts) {
    const d = ts ? new Date(ts) : new Date();
    const today = new Date().toDateString() === d.toDateString();
    const time = dateFormat({ hour: '2-digit', minute: '2-digit' }).format(d);
    return today ? time : dateFormat({ day: '2-digit', month: '2-digit' }).format(d) + ' ' + time;
}

/**
 * The time of a message (#116): "today 22:24", another day of this year "12.12. 22:24", an earlier year with the year.
 * @param {string} ts
 */
export function messageTime(ts) {
    const d = new Date(ts);
    const now = new Date();
    const time = dateFormat({ hour: '2-digit', minute: '2-digit' }).format(d);
    if (now.toDateString() === d.toDateString()) return t('time.today', { time });
    const date = dateFormat({ day: '2-digit', month: '2-digit', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }).format(d);
    return `${date} ${time}`;
}

/** Weekday and full date for the tooltip of a message's time: "Friday, 12.12.2026, 22:24". @param {string} ts */
export function fullTime(ts) {
    return dateFormat({ weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
}

/** The time of a message as a span with its full date in the tooltip. @param {string} ts */
export function timeStamp(ts) {
    const s = document.createElement('span');
    s.className = 'stamp';
    s.textContent = messageTime(ts);
    s.title = fullTime(ts);
    return s;
}

/**
 * When a question or an approval was asked, with the day also today: its card stays as drawn past midnight.
 * @param {string} ts
 */
export function askedAt(ts) {
    const s = document.createElement('time');
    s.className = 'asked-at';
    const d = new Date(ts);
    if (isNaN(d.getTime())) return s;
    const year = d.getFullYear() !== new Date().getFullYear();
    s.dateTime = d.toISOString();
    s.textContent = dateFormat({ day: '2-digit', month: '2-digit', ...(year ? { year: 'numeric' } : {}), hour: '2-digit', minute: '2-digit' }).format(d);
    s.title = fullTime(ts);
    return s;
}

export function duration(ms) {
    if (!ms && ms !== 0) return '';
    return ms < 1000 ? `${ms} ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60000)} min`;
}

export function fileSize(b) {
    return b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`;
}

function initials(name) {
    return (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
}

export function colorOf(id) {
    let h = 0;
    for (const c of id || '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return COLORS[h % COLORS.length];
}

/**
 * A profile picture as the backends store it: a data URL of an image (uploads, the set, the image model, set_avatar)
 * or an object URL. Anything else, such as a link a foreign backend or an old record carries, shows the initials
 * (a bot: the agent figure).
 */
export function pictureUrl(src) {
    return typeof src === 'string' && /^(data:image\/[a-z0-9.+-]+[;,]|blob:)/i.test(src) ? src : '';
}

/**
 * What fillAvatar(container, obj, id) would draw as an agent figure, as a short key; '' when it draws something else
 * (a picture, initials). Two circles with the same key show the same figure: the chat list copies its figure from the
 * row on screen instead of having the SVG drawn and parsed again on every drawing (2026-12-21).
 */
export function figureKey(obj, id) {
    if (!obj || pictureUrl(obj.avatar) || obj.avatarPending || !(obj.agent || state.bots.includes(obj))) return '';
    const key = id || obj.id || '';
    return JSON.stringify([colorOf(key), outfitOf(obj), femaleName(obj.name)]);
}

/**
 * The frame a bot's picture wears from its second level on (chat.css .avatar[data-level]). The circle remembers whose
 * picture it is, so a level that comes later reaches it without drawing anew. @param {HTMLElement} container
 */
function wearLevel(container, obj) {
    const id = obj && state.bots.includes(obj) ? obj.id : '';
    if (id) container.dataset.levelOf = id;
    else delete container.dataset.levelOf;
    const level = id && state.settings?.celebrate !== false ? state.levels[id] || 0 : 0;
    if (level > 1) container.dataset.level = String(level);
    else delete container.dataset.level;
}

/** The levels or the switch "Show when something gets done" changed: every picture on the page follows. */
export function wearLevels() {
    for (const x of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-level-of]'))) wearLevel(x, state.bots.find((b) => b.id === x.dataset.levelOf));
}

/** Counts the pictures fillAvatar puts in, so a late load knows whether its circle still wants it. */
let pictureToken = 0;
// Which fill a circle waits for and which fill a picture belongs to. Not in the DOM: a number that differs on every
// fill made every row with a picture look changed to the chat list, which then replaced them all on every drawing.
// A circle still waiting for its picture says so in the DOM instead (data-picture-loading, the same for the same
// picture): the list must not take it for the row on screen that shows the initials for good.
/** @type {WeakMap<Element, number>} */
const pictureFor = new WeakMap();

/** A short mark of a picture's address (mostly a long data URL). @param {string} src */
function pictureMark(src) {
    let h = 5381;
    for (let i = 0; i < src.length; i++) h = ((h << 5) + h + src.charCodeAt(i)) | 0;
    return `${src.length}-${h >>> 0}`;
}

// zoom: a click shows the picture large (only where the avatar has no other job)
export function fillAvatar(container, obj, id, zoom = false) {
    const src = pictureUrl(obj && obj.avatar);
    container.innerHTML = '';
    const color = colorOf(id || (obj && obj.id) || '');
    // a picture covers the color; a chosen person is a PNG with a transparent background, nothing may show behind it
    container.style.background = src ? 'transparent' : color;
    container.classList.toggle('zoomable', Boolean(zoom && src));
    container.classList.remove('figure');
    container.onclick = null;
    wearLevel(container, obj);
    // a picture of an earlier fill that loads only now must not cover this one
    pictureFor.delete(container);
    delete container.dataset.pictureLoading;
    if (src) {
        const img = document.createElement('img');
        img.alt = '';
        img.src = src;
        // until the picture is decoded the circle shows the initials in the color, not an empty spot (wish of the user,
        // 2026-12-19); a picture that does not load leaves them
        const show = () => {
            if (pictureFor.get(img) !== pictureFor.get(container)) return;
            container.style.background = 'transparent';
            delete container.dataset.pictureLoading;
            container.replaceChildren(img);
        };
        const token = ++pictureToken;
        pictureFor.set(img, token);
        pictureFor.set(container, token);
        if (img.complete && img.naturalWidth) show();
        else {
            container.style.background = color;
            container.textContent = initials(obj ? obj.name : '');
            container.dataset.pictureLoading = pictureMark(src);
            img.addEventListener('load', show, { once: true });
        }
        if (zoom) container.onclick = (ev) => { ev.stopPropagation(); showImageLarge(src, obj.name); };
    } else if (obj && obj.avatarPending) {
        // the list from this device's cache, whose picture was too large for it: the initials until the frame brings it
        container.textContent = initials(obj.name);
    } else if (obj && (obj.agent || state.bots.includes(obj))) {
        // A bot without a picture is a person in its color, dressed for its role, on a pale circle of it
        container.classList.add('figure');
        container.style.background = '';
        container.style.setProperty('--figure', color);
        container.innerHTML = avatarSvg({ bg: color, ...outfitOf(obj), female: femaleName(obj.name) });
    } else {
        container.textContent = initials(obj ? obj.name : '');
    }
}

/**
 * Several pictures of one message (wish of the user, 2026-12-06): the large view pages through them, by swiping on a
 * touch screen, with the arrows beside the picture or the arrow keys. open(i) shows picture i (and calls
 * showImageLarge with the gallery again).
 * @typedef {{ index: number, count: number, open: (i: number) => void }} ImageGallery
 */
/** @type {ImageGallery | null} */
let imageGallery = null;

/** One picture back (-1) or on (1); false at the first or last. */
export function pageImage(delta) {
    const o = document.getElementById('image-view');
    const g = imageGallery;
    if (!o || o.hidden || !g) return false;
    const i = g.index + delta;
    if (i < 0 || i >= g.count) return false;
    g.open(i);
    return true;
}

function renderGallery(o) {
    const g = imageGallery;
    const several = !!g && g.count > 1;
    const prev = /** @type {HTMLElement} */ (o.querySelector('.image-nav.prev'));
    const next = /** @type {HTMLElement} */ (o.querySelector('.image-nav.next'));
    const count = /** @type {HTMLElement} */ (o.querySelector('.image-count'));
    prev.hidden = !several || g.index === 0;
    next.hidden = !several || g.index === g.count - 1;
    count.hidden = !several;
    count.textContent = several ? `${g.index + 1} / ${g.count}` : '';
}

// path: image attachment whose original still comes from the machine (then replaces the preview); '' for a picture
// without one (pasted into the composer, a preview only): shown whole as well. Left out: a profile picture, cropped square
// gallery: the pictures of the same message; left out, a fresh view has none and an open one keeps its own
/** @param {string} src @param {string} name @param {string} [path] @param {ImageGallery | null} [gallery] */
export function showImageLarge(src, name, path = undefined, gallery = undefined) {
    const whole = path !== undefined;
    path ??= '';
    let o = document.getElementById('image-view');
    if (!o) {
        o = node('div', 'overlay image-view');
        o.id = 'image-view';
        const picture = document.createElement('img');
        // moving a zoomed picture must not start the browser's own image drag
        picture.draggable = false;
        // the picture's own proportions let the photo fill the window in width or height, whichever ends first (#108)
        picture.addEventListener('load', () => {
            if (picture.naturalWidth && picture.naturalHeight) picture.style.setProperty('--ratio', String(picture.naturalWidth / picture.naturalHeight));
        });
        o.appendChild(picture);
        for (const [cls, delta, d] of [['prev', -1, 'M15 18l-6-6 6-6'], ['next', 1, 'M9 18l6-6-6-6']]) {
            const b = node('button', `image-nav ${cls}`);
            b.type = 'button';
            b.setAttribute('aria-label', t(cls === 'prev' ? 'image.previous' : 'image.next'));
            b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
            b.addEventListener('click', (ev) => { ev.stopPropagation(); pageImage(/** @type {number} */ (delta)); });
            // a press on an arrow is no start of a swipe or a move of the picture
            b.addEventListener('pointerdown', (ev) => ev.stopPropagation());
            o.appendChild(b);
        }
        o.appendChild(node('div', 'image-count'));
        const close = () => {
            o.hidden = true;
            o.dataset.path = '';
        };
        o.addEventListener('click', (ev) => {
            // the end of moving a zoomed picture is no click that closes it
            if (imageZoom.moved) { imageZoom.moved = false; return; }
            if (imageZoom.lastPointer !== 'touch') { close(); return; }
            // touch: a second tap right after the first zooms in (or back out) like a phone's photo view,
            // a single tap closes once the wait for the second one is over
            if (imageZoom.tapTimer) {
                clearTimeout(imageZoom.tapTimer);
                imageZoom.tapTimer = 0;
                toggleImageZoom(o, ev.clientX, ev.clientY);
                return;
            }
            imageZoom.tapTimer = window.setTimeout(() => { imageZoom.tapTimer = 0; close(); }, 280);
        });
        setupImageZoom(o);
        // the row of buttons above it: copy, share, download, close (wish of the user, 2026-12-16)
        viewBar(o, close);
        document.body.appendChild(o);
    }
    const img = o.querySelector('img');
    if (gallery !== undefined) imageGallery = gallery;
    else if (o.hidden) imageGallery = null;
    renderGallery(o);
    // a new picture starts unzoomed; the original replacing its preview keeps the zoom
    if (o.hidden || o.dataset.path !== path || !path) resetImageZoom(img);
    o.classList.toggle('photo', whole);
    o.dataset.path = path;
    // Only the view's own original goes: a picture shown from the bubble's cache (media.js) is still needed there
    if (img.dataset.owned && img.src.startsWith('blob:')) revokeObjectUrl(img.src);
    delete img.dataset.owned;
    // only a picture's own data or an object URL: no address to load from or to run (code scanning)
    src = pictureUrl(src);
    if (src) img.src = src;
    else img.removeAttribute('src');
    img.alt = name || '';
    setViewSource(o, { name: name || '', url: src, kind: 'image', path });
    o.hidden = false;
}

/**
 * Zoom of the large picture (wishes of the user, 2026-12-04 and 2026-12-06): the mouse wheel zooms in and out
 * towards the pointer (1× to 8×); zoomed in, the picture moves with the pressed mouse. On a touch screen two fingers
 * pinch towards their midpoint, one finger moves the zoomed picture and a double tap zooms in or back out, as in a
 * phone's photo view (the page itself forbids the browser's own zoom, index.html viewport).
 */
const imageZoom = {
    scale: 1, x: 0, y: 0, moved: false, lastPointer: '', tapTimer: 0,
    drag: /** @type {{ x: number, y: number, ox: number, oy: number } | null} */ (null),
    pinch: /** @type {{ dist: number, scale: number, mx: number, my: number, cx: number, cy: number, tx: number, ty: number } | null} */ (null),
    // one finger on an unzoomed picture of several: it follows sideways, far enough it pages on
    swipe: /** @type {{ x: number, y: number, dx: number, dy: number } | null} */ (null),
    /** @type {Map<number, { x: number, y: number }>} */
    touches: new Map(),
};
const ZOOM_MAX = 8;
const DOUBLE_TAP_SCALE = 2.5;

function applyImageZoom(img) {
    img.style.transform = imageZoom.scale === 1 ? '' : `translate(${imageZoom.x}px, ${imageZoom.y}px) scale(${imageZoom.scale})`;
    img.classList.toggle('zoomed', imageZoom.scale > 1);
}

function resetImageZoom(img) {
    Object.assign(imageZoom, { scale: 1, x: 0, y: 0, moved: false, drag: null, pinch: null, swipe: null });
    imageZoom.touches.clear();
    applyImageZoom(img);
}

/** Sets the scale so that the picture point under (px, py) stays there. */
function zoomImageAt(img, after, px, py) {
    const before = imageZoom.scale;
    if (after === before) return;
    if (after === 1) { resetImageZoom(img); return; }
    // the point stays where it is: the picture's centre moves away from it with the scale
    const r = img.getBoundingClientRect();
    imageZoom.x += (px - (r.left + r.width / 2)) * (1 - after / before);
    imageZoom.y += (py - (r.top + r.height / 2)) * (1 - after / before);
    imageZoom.scale = after;
    applyImageZoom(img);
}

function toggleImageZoom(o, px, py) {
    const img = o.querySelector('img');
    if (!img) return;
    if (imageZoom.scale > 1) resetImageZoom(img);
    else zoomImageAt(img, DOUBLE_TAP_SCALE, px, py);
}

function startPinch(img) {
    const [a, b] = [...imageZoom.touches.values()];
    const r = img.getBoundingClientRect();
    imageZoom.pinch = {
        dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        scale: imageZoom.scale,
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2,
        // centre of the untransformed picture: the scale about the centre keeps it, the translation moves it
        cx: r.left + r.width / 2 - imageZoom.x,
        cy: r.top + r.height / 2 - imageZoom.y,
        tx: imageZoom.x,
        ty: imageZoom.y,
    };
    imageZoom.drag = null;
}

function setupImageZoom(o) {
    o.addEventListener('pointerdown', (ev) => {
        imageZoom.lastPointer = ev.pointerType;
        if (ev.pointerType !== 'touch') return;
        const img = o.querySelector('img');
        if (!img) return;
        imageZoom.touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (imageZoom.touches.size === 1) imageZoom.moved = false;
        if (imageZoom.touches.size === 2) {
            if (imageZoom.swipe) { imageZoom.swipe = null; img.style.transform = ''; }
            startPinch(img);
            imageZoom.moved = true;
        } else if (imageZoom.touches.size === 1 && imageZoom.scale > 1) {
            imageZoom.drag = { x: ev.clientX, y: ev.clientY, ox: imageZoom.x, oy: imageZoom.y };
        } else if (imageZoom.touches.size === 1 && imageGallery && imageGallery.count > 1) {
            imageZoom.swipe = { x: ev.clientX, y: ev.clientY, dx: 0, dy: 0 };
        }
    });
    o.addEventListener('pointermove', (ev) => {
        if (ev.pointerType !== 'touch' || !imageZoom.touches.has(ev.pointerId)) return;
        imageZoom.touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        const p = imageZoom.pinch;
        const img = o.querySelector('img');
        const sw = imageZoom.swipe;
        if (sw && img && imageZoom.touches.size === 1) {
            sw.dx = ev.clientX - sw.x;
            sw.dy = ev.clientY - sw.y;
            if (Math.hypot(sw.dx, sw.dy) > 8) imageZoom.moved = true;
            // at the first or last picture it gives way only a little
            const g = imageGallery;
            const end = !g || (sw.dx > 0 ? g.index === 0 : g.index === g.count - 1);
            img.style.transform = `translateX(${end ? sw.dx / 4 : sw.dx}px)`;
            return;
        }
        if (!p || !img || imageZoom.touches.size < 2) return;
        const [a, b] = [...imageZoom.touches.values()];
        const s = Math.min(ZOOM_MAX, Math.max(0.6, p.scale * Math.hypot(a.x - b.x, a.y - b.y) / p.dist));
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        // the picture point under the first midpoint follows the fingers' midpoint
        const f = s / p.scale;
        imageZoom.x = mx - p.cx - f * (p.mx - p.cx - p.tx);
        imageZoom.y = my - p.cy - f * (p.my - p.cy - p.ty);
        imageZoom.scale = s;
        img.style.transform = `translate(${imageZoom.x}px, ${imageZoom.y}px) scale(${s})`;
        img.classList.toggle('zoomed', s > 1);
    });
    const touchEnd = (ev) => {
        if (ev.pointerType !== 'touch' || !imageZoom.touches.delete(ev.pointerId)) return;
        const img = o.querySelector('img');
        if (!img) return;
        const sw = imageZoom.swipe;
        if (sw && !imageZoom.touches.size) {
            imageZoom.swipe = null;
            img.style.transform = '';
            // far enough and more sideways than up or down: the next or previous picture
            if (ev.type === 'pointerup' && Math.abs(sw.dx) > 50 && Math.abs(sw.dx) > Math.abs(sw.dy) * 1.5) pageImage(sw.dx < 0 ? 1 : -1);
            // the new picture starts unzoomed (which forgets the move): the click ending the swipe still closes nothing
            if (Math.hypot(sw.dx, sw.dy) > 8) imageZoom.moved = true;
            return;
        }
        if (imageZoom.pinch && imageZoom.touches.size < 2) {
            imageZoom.pinch = null;
            // pinched below the normal size: back to it, as the photo view of a phone does
            if (imageZoom.scale <= 1.02) { resetImageZoom(img); imageZoom.moved = true; return; }
            // the finger left on the screen goes on moving the picture
            const [rest] = [...imageZoom.touches.values()];
            if (rest) imageZoom.drag = { x: rest.x, y: rest.y, ox: imageZoom.x, oy: imageZoom.y };
        }
        if (!imageZoom.touches.size) imageZoom.drag = null;
    };
    for (const type of ['pointerup', 'pointercancel']) o.addEventListener(type, touchEnd);
    o.addEventListener('wheel', (ev) => {
        const img = o.querySelector('img');
        if (!img || o.hidden) return;
        ev.preventDefault();
        const before = imageZoom.scale;
        const after = Math.min(ZOOM_MAX, Math.max(1, before * Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0015))));
        zoomImageAt(img, after, ev.clientX, ev.clientY);
    }, { passive: false });
    o.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType !== 'mouse' || ev.button !== 0 || imageZoom.scale === 1) return;
        ev.preventDefault();
        imageZoom.drag = { x: ev.clientX, y: ev.clientY, ox: imageZoom.x, oy: imageZoom.y };
        imageZoom.moved = false;
    });
    o.addEventListener('pointermove', (ev) => {
        const d = imageZoom.drag;
        const img = o.querySelector('img');
        if (!d || !img || imageZoom.pinch) return;
        const dx = ev.clientX - d.x;
        const dy = ev.clientY - d.y;
        if (Math.hypot(dx, dy) > 4) imageZoom.moved = true;
        imageZoom.x = d.ox + dx;
        imageZoom.y = d.oy + dy;
        applyImageZoom(img);
    });
    for (const type of ['pointerup', 'pointercancel']) {
        o.addEventListener(type, (ev) => { if (ev.pointerType !== 'touch') imageZoom.drag = null; });
    }
}

/** Original of an image attachment arrived: only use it if the large view still shows exactly this picture. */
export function imageOriginal(f) {
    const o = document.getElementById('image-view');
    if (!o || o.hidden || o.dataset.path !== f.path) return;
    const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
    showImageLarge(objectUrl(new Blob([bytes], { type: f.mime })), f.name, f.path);
    /** @type {HTMLImageElement} */ (o.querySelector('img')).dataset.owned = '1';
}

export function shortFolder(folder) {
    return (folder || '').replace(/^[A-Za-z]:\/www\/?/, 'www/').replace(/^[A-Za-z]:\//, '');
}

export function plain(text) {
    return (text || '').replace(/```[\s\S]*?```/g, ` [${t('preview.code')}] `).replace(/[`*_#>|]+/g, '').replace(/\s+/g, ' ').trim();
}

export function senderName(from) {
    if (!from || from === 'me') return t('sender.me');
    if (from.startsWith('routine:')) return '⏰ ' + from.slice(8);
    if (from.startsWith('person:')) return person('p:' + from.slice(7)).name;
    return (bot(from) || {}).name || from;
}

/**
 * Asks for a chat's history: a bot's chat from the machine it runs on, which marks its messages read; the copy on
 * another machine learns that only with the next sync, and its old state showed done messages as waiting.
 * Groups and people from any machine, as before. @param {string} chatId @param {number} [limit]
 */
export function askHistory(chatId, limit) {
    const b = isGroup(chatId) || isPerson(chatId) ? null : bot(botIdOf(chatId));
    const depth = Math.max(limit || 0, historyDepth.get(chatId) || HISTORY_STEPS[0]);
    historyDepth.set(chatId, depth);
    send({ type: 'history', chatId, limit: depth }, (b && machineOfChat(chatId)) || undefined);
}

/**
 * How many of a chat's last messages the app asks for: few when the chat opens, more once the user scrolls to the top
 * of them (askOlderHistory), in these steps. Until 2027-01-01 a chat opened with its last 200, and drawing them all held
 * up a phone for seconds at every opening; what was older than those was not reached by scrolling at all. What a chat
 * reached stays for it (this session), so drawing it anew does not cut off what is on screen.
 */
export const HISTORY_STEPS = [60, 200, 1000, 5000];
/** @type {Map<string, number>} */
const historyDepth = new Map();
/** The chats whose older messages are asked for and not here yet. @type {Set<string>} */
const olderAsked = new Set();

/**
 * The user is at the top of the messages the app has: asks for the next step, unless the chat has no more, the last
 * step is reached or the answer is still on its way. Whether it asked.
 * @param {string} chatId
 */
export function askOlderHistory(chatId) {
    const depth = historyDepth.get(chatId) || HISTORY_STEPS[0];
    const next = HISTORY_STEPS.find((n) => n > depth);
    if (!next || olderAsked.has(chatId) || (state.history[chatId] || []).length < depth) return false;
    olderAsked.add(chatId);
    askHistory(chatId, next);
    return true;
}

/** A chat's history arrived: the next step may be asked for. @param {string} chatId */
export function historyArrived(chatId) {
    olderAsked.delete(chatId);
}

/** Frames to the backends go out encrypted when there is a key (in order); relay requests in plain text. */
export function send(frame, machine) {
    // the save of a field: its answer marks the field, without a connection it says so at once (field-saved.js)
    expectSaved(frame, machine, state.ws?.readyState === WebSocket.OPEN);
    // every file from a machine comes in pieces where it is large, so the app can show the download (download-progress.js)
    sendOn(state.ws, mainChannel, frame.type === 'file_get' ? { ...frame, parts: true } : frame, machine);
}

/** Like send(), over another connection with its own replay guard and, for another relay, its key (others.js). */
export function sendOn(ws, ch, frame, machine, key = e2e.key) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (RELAY_TYPES.has(frame.type) || !key) {
        ws.send(JSON.stringify(machine ? Object.assign({}, frame, { machine }) : frame));
        return;
    }
    ch.chain = ch.chain.then(async () => {
        const v = await encrypt(frame, ch, key);
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(machine ? Object.assign(v, { machine }) : v));
    }).catch((e) => console.warn('Encrypt:', e));
}

/**
 * Machine a bot runs on (same rule as in the backend, tests/browser/shared-rules.test.mjs): its own if it is awake,
 * otherwise none. One not placed yet (saved before 0.2) runs on the first machine awake, which claims it.
 */
/** The models and engines of a machine; until it has sent its list, the last list any machine sent (#63). */
export function modelsOf(machine) {
    return (machine && state.modelsPerMachine[machine]) || state.models;
}

/** The models of the machine a chat works on. */
export function modelsOfChat(chatId) {
    const b = bot(chatId);
    const machine = machineOfChat(chatId);
    const list = modelsOf(machine);
    // 'default' is another one here: the chat's session reported it, or the bot's folder names it (settings.json there)
    const others = (machine && state.defaultModelsPerMachine[machine]) || {};
    const own = b && (others[chatId] || others[b.id]);
    return own ? list.map((m) => (m.value === 'default' ? { ...m, resolvedModel: own } : m)) : list;
}

export function responsibleMachine(b, online = state.online) {
    if (!b.machine) return [...online].sort()[0] || null;
    return online.includes(b.machine) ? b.machine : null;
}

/** The machine a further chat was moved to on its own (chat_move), or '' while it follows its bot, as in the backend. */
export function chatHomeOf(chatId) {
    const c = conversation(chatId);
    const machine = c && state.chatHomes[chatId]?.machine;
    return machine && machine !== bot(chatId)?.machine ? machine : '';
}

/**
 * The bot as a chat of it works: on the chat's machine and in the folder there when that chat was moved, otherwise the
 * bot itself. Also for a place (botPlace). A copy then, only to read: changes go to bot().
 */
export function botAt(chat) {
    const [id, there] = String(chat || '').split('@');
    const b = bot(id);
    const machine = b && (there || chatHomeOf(id));
    return machine ? { ...b, machine, folder: state.guestFolders[machine]?.[b.id] || '' } : b;
}

/** The machine that runs a chat of a bot, if it is awake (same rule as machineOfChat in the backend). */
export function machineOfChat(chatId, online = state.online) {
    const b = botAt(chatId);
    return b ? responsibleMachine(b, online) : null;
}

/**
 * Where a chat's bot works, as a key for what is shown per bot and machine (its files, terminal, changes, browser):
 * the bot's id, for a moved chat with the machine: `bot@machine`.
 */
export function botPlace(chatId) {
    const home = chatHomeOf(chatId);
    return botIdOf(chatId) + (home ? '@' + home : '');
}

/** The place a machine's answer about a bot belongs to. @param {{ botId: string, machine?: string }} f */
export function placeOfFrame(f) {
    const b = bot(f.botId);
    return f.botId + (b?.machine && f.machine && f.machine !== b.machine ? '@' + f.machine : '');
}

/** The other places of a bot: the machines its moved chats work on. */
export const guestPlaces = (b) => [...new Set((b.conversations || []).filter((c) => !c.archived).map((c) => botPlace(`${b.id}~${c.id}`)))].filter((x) => x !== b.id);

/** A chat that works at a place, to open that place's files from elsewhere: the bot's main chat, or a moved one. */
export function chatAt(place) {
    if (!place.includes('@')) return place;
    const b = bot(place.split('@')[0]);
    return (b?.conversations || []).map((c) => `${b.id}~${c.id}`).find((id) => botPlace(id) === place) || botIdOf(place.split('@')[0]);
}

/**
 * A machine as the app shows it: the name the user gave it in its settings (shared setting machineLabels, wish of the
 * user, 2026-12-15), otherwise its relay name in capitals.
 */
export const upper = (r) => state.settings?.machineLabels?.[(r || '').toLowerCase()] || (r || '').toUpperCase();

/** Merge the states of all machines into one picture: a working bot wins over "idle". */
export function mergeStates() {
    state.states = {};
    state.activity = {};
    state.activeChats = {};
    for (const j of Object.values(state.perMachine)) {
        for (const [botId, st] of Object.entries(j.states || {})) {
            const before = state.states[botId];
            if (before && before !== 'idle') continue;
            state.states[botId] = st;
            if (j.activity && j.activity[botId]) state.activity[botId] = j.activity[botId];
            if (j.activeChats && j.activeChats[botId]) state.activeChats[botId] = j.activeChats[botId];
        }
    }
}

/** The states of a mission that is over: its approvals no longer wait. */
export const MISSION_OVER = ['completed', 'failed', 'cancelled'];

/** An approval of a mission as a card of its supervisor. @param {any} m @param {any} a */
export const missionApproval = (m, a) => ({
    id: a.id, machine: m.machine, missionId: m.id, chatId: m.chatId, botId: m.supervisor, kind: 'mission', tool: '',
    // a team member asked, the supervisor brings it to the user
    from: a.requestedBy !== 'system' && a.requestedBy !== m.supervisor ? a.requestedBy : '',
    summary: a.title, detail: a.detail, ts: a.createdAt,
});

/**
 * The open approvals of the missions as cards of the supervisor in the mission's chat (wish of the user, 2026-12-26).
 * Like a bot's own approvals they are there only while the machine that takes the answer is.
 */
export function missionApprovals() {
    return (state.missions || []).filter((m) => m.chatId && !MISSION_OVER.includes(m.status) && state.online.includes(m.machine))
        .flatMap((m) => (m.approvals || []).map((a) => missionApproval(m, a)));
}

/** The chat that shows an approval asked during a job besides the bot's own: the nearest giver that gathers (Bot.gatherAsks); '' = none. */
export function gathererOf(a) {
    return (a.jobChats || []).findLast((/** @type {string} */ c) => c !== a.chatId && !isGroup(c) && !isPerson(c) && bot(botIdOf(c))?.gatherAsks) || '';
}

/** What the bots working on this chat's jobs ask, shown here too. @param {string} chatId @param {boolean} [putOff] */
export function gatheredApprovals(chatId, putOff = false) {
    return Object.values(state.approvals).filter((a) => (putOff || !a.deferred) && gathererOf(a) === chatId);
}

/** What a chat waits for; a question put off does not count, unless asked for. @param {string} chatId @param {boolean} [putOff] */
export function openApprovals(chatId, putOff = false) {
    return [...Object.values(state.approvals), ...missionApprovals()].filter((a) => a.chatId === chatId && (putOff || !a.deferred));
}
