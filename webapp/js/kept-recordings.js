/* OpenFolk web app: recordings that ended without being sent. While someone speaks, every second goes into a database on
   this device; whatever ends the recording except the send button and the bin (the chat closes, a call takes the
   microphone, the app reloads) leaves it here, and its chat offers it above the input field: listen, send, discard.
   Kept per relay and account like the chat list (list-cache.js), for a week at most; nothing goes to the relay. */
import { t } from './i18n.js';
import { DEVICE_KEY, node, storage, toast } from './core.js';
import { paneFor, panes } from './panes.js';
import { listCacheKey } from './list-cache.js';
import { chatTitle } from './list.js';
import { localPlayer, sendKept } from './voice.js';

/** @typedef {{ id: string, chatId: string, mime: string, dictate: boolean, length: number, chunks: Blob[] }} Kept */

const DB_NAME = 'openfolk-recordings';
const KEEP_MS = 7 * 24 * 3600 * 1000;
/** Written to this recently: another tab may still be recording it, looked at again a moment later. */
const FRESH_MS = 4000;
/** Found at the start and not older than this: said once, as the chat it waits in may not be open. */
const SAY_MS = 10 * 60 * 1000;

/** What waits, oldest first. @type {Kept[]} */
let kept = [];
/** Recordings begun on this page: they come from memory, never a second time from the database. */
const mine = new Set();

/** Whose recordings these are: the account of this device key on this relay. */
const owner = () => listCacheKey(storage.get(DEVICE_KEY));

function open() {
    return new Promise((resolve, reject) => {
        const r = indexedDB.open(DB_NAME, 1);
        r.onupgradeneeded = () => {
            r.result.createObjectStore('recordings', { keyPath: 'id' });
            r.result.createObjectStore('chunks');
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
    });
}

let db = null;
/** One after the other, so a late chunk never comes after its recording was dropped. */
let queue = Promise.resolve();

/** Runs `work` on both stores. Without a database (private mode, no room) recordings stay in memory only. */
function write(work, prepare = async () => undefined) {
    queue = queue.then(async () => {
        const value = await prepare();
        db ??= await open();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(['recordings', 'chunks'], 'readwrite');
            work(tx.objectStore('recordings'), tx.objectStore('chunks'), value);
            tx.oncomplete = resolve;
            tx.onerror = tx.onabort = () => reject(tx.error);
        });
    }).catch((e) => { console.warn('recording not kept on this device:', e); });
    return queue;
}

/** All chunks of a recording: their keys are [id, number]. */
const chunksOf = (id) => IDBKeyRange.bound([id, 0], [id, Infinity]);

/** A recording starts. @returns {string} its id */
export function beginKeeping() {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    mine.add(id);
    return id;
}

/** The next second of a recording. @param {Omit<Kept, 'chunks'>} r @param {number} n @param {Blob} blob */
export function keepChunk(r, n, blob) {
    const meta = { ...r, owner: owner(), at: Date.now() };
    // bytes instead of the blob: Safari loses blobs it stored
    void write((recordings, chunks, bytes) => {
        recordings.put(meta);
        chunks.put(bytes, [r.id, n]);
    }, () => blob.arrayBuffer());
}

/** Sent, turned into text or discarded: gone from this device. */
export function dropKept(id) {
    if (!id) return;
    const was = kept.find((k) => k.id === id);
    kept = kept.filter((k) => k.id !== id);
    if (was) renderKeptIn(was.chatId);
    void write((recordings, chunks) => { recordings.delete(id); chunks.delete(chunksOf(id)); });
}

/** The recording waits in its chat from now on. @param {Kept} k */
export function offerKept(k) {
    if (!kept.some((x) => x.id === k.id)) kept.push(k);
    renderKeptIn(k.chatId);
}

/** Taken out to be sent; in the database until dropKept(). */
function take(id) {
    const k = kept.find((x) => x.id === id);
    kept = kept.filter((x) => x.id !== id);
    if (k) renderKeptIn(k.chatId);
    return k;
}

export const hasKept = (chatId) => kept.some((k) => k.chatId === chatId);

/** An account leaves this device: its recordings go with it. */
export function dropKeptOf(device) {
    if (device) void removeWhere((r) => r.owner === listCacheKey(device));
}

function removeWhere(test) {
    return write((recordings, chunks) => {
        const all = recordings.getAll();
        all.onsuccess = () => {
            for (const r of all.result) if (test(r)) { recordings.delete(r.id); chunks.delete(chunksOf(r.id)); }
        };
    });
}

/** At the start: what an earlier page left behind. */
export async function loadKept() {
    await removeWhere((r) => Date.now() - r.at > KEEP_MS);
    if (!db) return;
    const me = owner();
    /** @type {any[]} */
    const found = [];
    let again = false;
    await write((recordings, chunks) => {
        const all = recordings.getAll();
        all.onsuccess = () => {
            for (const r of all.result) {
                if (r.owner !== me || mine.has(r.id) || kept.some((k) => k.id === r.id)) continue;
                if (Date.now() - r.at < FRESH_MS) { again = true; continue; }
                const parts = chunks.getAll(chunksOf(r.id));
                parts.onsuccess = () => found.push({ ...r, chunks: parts.result.map((b) => new Blob([b], { type: r.mime })) });
            }
        };
    });
    for (const r of found) {
        mine.add(r.id);
        offerKept({ id: r.id, chatId: r.chatId, mime: r.mime, dictate: r.dictate, length: r.length, chunks: r.chunks });
        if (Date.now() - r.at < SAY_MS && !paneFor(r.chatId)) toast(t('voice.keptIn', { chat: chatTitle(r.chatId) }), 6000);
    }
    if (again) setTimeout(() => void loadKept(), FRESH_MS + 500);
}

function renderKeptIn(chatId) {
    for (const p of panes) if (p.chatId === chatId) renderKept(p);
}

const ICON = {
    discard: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-2-7z"/></svg>',
    text: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

/** The recordings of the pane's chat that wait, above its input field. @param {import('./panes.js').Pane} p */
export function renderKept(p) {
    for (const a of p.el.kept.querySelectorAll('.voice-player')) /** @type {any} */ (a).audio?.pause();
    const list = kept.filter((k) => k.chatId === p.chatId);
    p.el.kept.hidden = !list.length;
    p.el.kept.replaceChildren(...list.map((k) => {
        const row = node('div', 'kept-recording');
        row.dataset.kept = k.id;
        const body = node('div', 'kept-body');
        body.append(node('span', 'kept-label', t('voice.kept')), localPlayer(new Blob(k.chunks, { type: k.mime }), k.length));
        const button = (icon, cls, label, run) => {
            const b = node('button', 'round ' + cls);
            b.type = 'button';
            b.title = label;
            b.setAttribute('aria-label', label);
            b.innerHTML = icon;
            b.addEventListener('click', run);
            return b;
        };
        row.append(
            button(ICON.discard, 'kept-discard', t('composer.discardLabel'), () => dropKept(k.id)),
            body,
            button(k.dictate ? ICON.text : ICON.send, 'send kept-send', t(k.dictate ? 'composer.transcribe' : 'composer.sendVoice'), () => {
                if (p.el.btnSend.disabled) { toast(t('voice.keptOffline'), 4000); return; }
                if (k.dictate && p.dictating) return;
                const taken = take(k.id);
                if (taken) void sendKept(p, taken);
            }),
        );
        return row;
    }));
}
