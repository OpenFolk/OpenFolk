/* OpenFolk web app: the row of buttons above a file shown large (wish of the user, 2026-12-16), in the style of the file
   page's head: the name, then copy, share, download and close. The picture and the video view (e2e.js, media.js) get it;
   what it acts on is the file as the view shows it (its object or data URL), so nothing is fetched again. Copying takes
   a picture (as PNG, the one kind every clipboard takes) or a text; a video has no copy. Imports only leaves of the
   module tree, so e2e.js and media.js may use it. */
import { t } from './i18n.js';
import { node, toast } from './core.js';
import { canShareFiles, saveFile, shareFileData } from './platform.js';

const ICONS = {
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
    share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
    download: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const LABELS = { copy: 'view.copy', share: 'files.share', download: 'files.download', close: 'common.close' };

/**
 * @typedef {object} ViewSource
 * @property {string} name
 * @property {string} url the object or data URL the view shows
 * @property {'image' | 'video'} kind
 */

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
    for (const act of /** @type {(keyof typeof ICONS)[]} */ (['copy', 'share', 'download', 'close'])) {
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
        if (!src?.url) return;
        const fail = (e) => toast(t('view.failed', { error: e?.message || String(e) }), 4000);
        if (b.dataset.act === 'copy') copyPicture(src.url).then(() => toast(t('view.copied')), fail);
        else if (b.dataset.act === 'share') fileOf(src).then(shareFileData).catch(fail);
        else if (b.dataset.act === 'download') fileOf(src).then(saveFile).catch(fail);
    });
    o.prepend(bar);
    return bar;
}

/** Sets what the bar of `o` acts on and shows its name; a video has no copy, sharing only where the device can. @param {HTMLElement} o @param {ViewSource} src */
export function setViewSource(o, src) {
    /** @type {any} */ (o).viewSource = src;
    const bar = o.querySelector(':scope > .view-bar');
    if (!bar) return;
    /** @type {HTMLElement} */ (bar.querySelector('.view-name')).textContent = src.name || '';
    /** @type {HTMLElement} */ (bar.querySelector('[data-act="copy"]')).hidden = src.kind !== 'image' || typeof ClipboardItem === 'undefined';
    /** @type {HTMLElement} */ (bar.querySelector('[data-act="share"]')).hidden = !canShareFiles();
    for (const b of bar.querySelectorAll('[data-act="copy"], [data-act="share"], [data-act="download"]')) /** @type {HTMLButtonElement} */ (b).disabled = !src.url;
}

/** The file of the view as { name, mime, data } in Base64, for saveFile and shareFileData. @param {ViewSource} src */
async function fileOf(src) {
    const blob = await (await fetch(src.url)).blob();
    return { name: src.name || 'file', mime: blob.type || 'application/octet-stream', data: await base64(blob) };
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

/** Puts the picture on the clipboard, as PNG: the clipboard of the browsers takes no other kind of picture. */
async function copyPicture(url) {
    // the clipboard gets a promise, so the click still counts as the user's while the picture is read
    const png = (async () => {
        const blob = await (await fetch(url)).blob();
        if (blob.type === 'image/png') return blob;
        const bitmap = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(bitmap, 0, 0);
        return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG'))), 'image/png'));
    })();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}
