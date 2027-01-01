/* OpenFolk web app: the row of buttons above a file shown large (wish of the user, 2026-12-16), in the style of the file
   page's head: the name, then open in the bot's file manager (2026-12-21), copy, share, download and close. The picture and the video view (e2e.js, media.js) get it;
   what it acts on is the file as the view shows it (its object or data URL), so nothing is fetched again. Copying takes
   a picture (as PNG, the one kind every clipboard takes) or a text; a video has no copy. Imports only leaves of the
   module tree, so e2e.js and media.js may use it. */
import { t } from './i18n.js';
import { node, toast } from './core.js';
import { canShareFiles, saveFile, shareFileData } from './platform.js';

const ICONS = {
    files: '<path d="M3 18V6a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v3"/><path d="M3 18l3-7h16l-3 7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
    share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
    download: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const LABELS = { files: 'view.openInFiles', copy: 'view.copy', share: 'files.share', download: 'files.download', close: 'common.close' };

/**
 * @typedef {object} ViewSource
 * @property {string} name
 * @property {string} url the object or data URL the view shows
 * @property {'image' | 'video' | 'audio'} kind
 * @property {string} [path] where the file lies on its machine, for "Open in files"
 */

/** @type {(path: string) => (() => void) | null} start.js: how a file at a path opens in its bot's file manager, if it lies in a bot's folder */
let fileOpener = () => null;

/** start.js: sets fileOpener (files.js imports far more than a leaf may). @param {typeof fileOpener} fn */
export function setFileOpener(fn) {
    fileOpener = fn;
}

/** What opens the file at `path` in its bot's file manager, or null (no path, or outside every bot's folder). @param {string | undefined} path */
export const openerOf = (path) => (path ? fileOpener(path) : null);

/** @type {(path: string) => (() => void) | null} start.js: how an HTML page at a path opens in its bot's browser (admins, a bot's folder) */
let browserOpener = () => null;

/** start.js: sets browserOpener. @param {typeof browserOpener} fn */
export function setBrowserOpener(fn) {
    browserOpener = fn;
}

/** What opens the HTML page at `path` in its bot's browser, or null. @param {string | undefined} path */
export const browserOpenerOf = (path) => (path ? browserOpener(path) : null);

/**
 * Makes the bar of view `o` (once) and returns it; `close` closes the view. Its buttons stop their clicks, so a click
 * on the bar neither closes the view nor starts moving a zoomed picture.
 * @param {HTMLElement} o @param {() => void} close
 */
export function viewBar(o, close) {
    let bar = /** @type {HTMLElement | null} */ (o.querySelector(':scope > .view-bar'));
    if (bar) return bar;
    bar = node('div', 'view-bar');
    bar.appendChild(node('span', 'view-name'));
    for (const act of /** @type {(keyof typeof ICONS)[]} */ (['files', 'copy', 'share', 'download', 'close'])) {
        const b = node('button', 'round');
        b.type = 'button';
        b.dataset.act = act;
        b.title = t(LABELS[act]);
        b.setAttribute('aria-label', b.title);
        b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[act]}</svg>`;
        bar.appendChild(b);
    }
    for (const type of ['pointerdown', 'wheel', 'dblclick']) bar.addEventListener(type, (ev) => ev.stopPropagation());
    bar.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const b = ev.target instanceof Element ? /** @type {HTMLElement | null} */ (ev.target.closest('button[data-act]')) : null;
        const src = /** @type {ViewSource | undefined} */ (/** @type {any} */ (o).viewSource);
        if (!b) return;
        if (b.dataset.act === 'close') { close(); return; }
        if (b.dataset.act === 'files') {
            const open = openerOf(src?.path);
            if (open) { close(); open(); }
            return;
        }
        if (!src?.url) return;
        const fail = (e) => toast(t('view.failed', { error: e?.message || String(e) }), 4000);
        if (b.dataset.act === 'copy') copyPicture(src.url).then(() => toast(t('view.copied')), fail);
        else if (b.dataset.act === 'share') fileOf(src).then(shareFileData).catch(fail);
        else if (b.dataset.act === 'download') fileOf(src).then(saveFile).catch(fail);
    });
    o.prepend(bar);
    return bar;
}

/** Sets what the bar of `o` acts on and shows its name; a video or a recording has no copy, sharing only where the device can. @param {HTMLElement} o @param {ViewSource} src */
export function setViewSource(o, src) {
    /** @type {any} */ (o).viewSource = src;
    const bar = o.querySelector(':scope > .view-bar');
    if (!bar) return;
    /** @type {HTMLElement} */ (bar.querySelector('.view-name')).textContent = src.name || '';
    /** @type {HTMLElement} */ (bar.querySelector('[data-act="files"]')).hidden = !openerOf(src.path);
    /** @type {HTMLElement} */ (bar.querySelector('[data-act="copy"]')).hidden = src.kind !== 'image' || typeof ClipboardItem === 'undefined';
    /** @type {HTMLElement} */ (bar.querySelector('[data-act="share"]')).hidden = !canShareFiles();
    for (const b of bar.querySelectorAll('[data-act="copy"], [data-act="share"], [data-act="download"]')) /** @type {HTMLButtonElement} */ (b).disabled = !src.url;
}

/** The files behind the object URLs made with objectUrl, so the bar reads them without fetch. */
const files = new Map();

/** An object URL of `blob` whose file the bar can read again (copy, share, download). @param {Blob} blob */
export function objectUrl(blob) {
    const url = URL.createObjectURL(blob);
    files.set(url, blob);
    return url;
}

/** Revokes an object URL made with objectUrl. @param {string} url */
export function revokeObjectUrl(url) {
    files.delete(url);
    URL.revokeObjectURL(url);
}

/**
 * The file behind the view's URL, without fetch: the Content Security Policy (connect-src 'self' on the relay, no
 * blob:/data: in the desktop app either) blocks fetch on blob: and data: URLs ("Failed to fetch", Safari "Load failed").
 * @param {string} url @returns {Promise<Blob>}
 */
async function blobOf(url) {
    const known = files.get(url);
    if (known) return known;
    const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
    if (m) {
        if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type: m[1] || 'text/plain' });
        return new Blob([Uint8Array.from(atob(m[3]), (c) => c.charCodeAt(0))], { type: m[1] || 'application/octet-stream' });
    }
    return (await fetch(url)).blob();
}

/** The file of the view as { name, mime, data } in Base64, for saveFile and shareFileData. @param {ViewSource} src */
async function fileOf(src) {
    const blob = await blobOf(src.url);
    const mime = blob.type || 'application/octet-stream';
    return { name: withExtension(src.name || 'file', mime), mime, data: await base64(blob) };
}

/** A name without an extension (a profile picture is named after its bot) gets one from the kind of file. */
function withExtension(name, mime) {
    if (/\.[a-z0-9]{2,5}$/i.test(name)) return name;
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }[mime];
    return ext ? `${name}.${ext}` : name;
}

/** @param {Blob} blob @returns {Promise<string>} */
export function base64(blob) {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);
    });
}

/**
 * Puts the picture itself on the clipboard (its data, not a link), so it pastes into another app as a picture; as PNG,
 * the one kind of picture every browser's clipboard takes.
 */
async function copyPicture(url) {
    // the clipboard gets a promise, so the click still counts as the user's while the picture is read
    const png = (async () => {
        const blob = await blobOf(url);
        if (blob.type === 'image/png') return blob;
        const canvas = document.createElement('canvas');
        const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
        let bitmap = null;
        try { bitmap = await createImageBitmap(blob); } catch { /* an SVG: through an <img> below */ }
        if (bitmap) {
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            ctx.drawImage(bitmap, 0, 0);
            bitmap.close();
        } else {
            const img = new Image();
            img.src = url;
            await img.decode();
            canvas.width = img.naturalWidth || 1024;
            canvas.height = img.naturalHeight || 1024;
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
        return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG'))), 'image/png'));
    })();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}
