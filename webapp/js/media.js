/* OpenFolk web app: images, videos, recordings, Markdown, PDF and HTML files of attachments shown in the app, fetched from the machine that holds them. */
import { t } from './i18n.js';
import { el, md, node, toast } from './core.js';
import { canShareFiles, canShowPdf, shareFileData } from './platform.js';
import { codeBlocks } from './code-blocks.js';
import { responsibleMachine, send, botAt } from './e2e.js';
import { base64, browserOpenerOf, objectUrl, openerOf, revokeObjectUrl, setViewSource, viewBar } from './view-bar.js';

/** Object URLs of files fetched for display, by path; kept for the page's life so a re-render does not fetch again. */
const cache = new Map();
/** The files themselves by path, to read a text without fetching its object URL (Safari refuses that: "Load failed"). */
const blobs = new Map();
/** Fetches under way: path → waiting callers. */
const waiting = new Map();
const TIMEOUT_MS = 90_000;

/** An image without a preview (a bot's send_file) up to this size is fetched for the bubble itself. */
export const INLINE_IMAGE_MAX = 8 * 1024 * 1024;

/** An MP3 or another recording a bot sent: played in the app, as iOS makes no player of a download. */
export const isAudio = (a) => (a.type || '').startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i.test(a.name || '');

export const isVideo = (a) => !isAudio(a) && (/^video\/(mp4|webm|quicktime)$/.test(a.type || '') || /\.(mp4|webm|mov|m4v)$/i.test(a.name || ''));

/**
 * The file of an attachment as an object URL, from the machine it lives on (file_get); one request per path.
 * @param {{ path: string, machine?: string, type?: string }} a
 * @returns {Promise<string>}
 */
export function fileUrl(a) {
    const known = cache.get(a.path);
    if (known) return Promise.resolve(known);
    return new Promise((resolve, reject) => {
        const list = waiting.get(a.path);
        const entry = { resolve, reject, timer: setTimeout(() => fail(a.path, new Error(t('media.timeout'))), TIMEOUT_MS) };
        if (list) { list.push(entry); return; }
        waiting.set(a.path, [entry]);
        send({ type: 'file_get', path: a.path }, a.machine);
    });
}

function fail(path, e) {
    const list = waiting.get(path) || [];
    waiting.delete(path);
    for (const w of list) { clearTimeout(w.timer); w.reject(e); }
}

/** connection.js: a "file" frame; true when it was fetched for display here. */
export function mediaArrived(f) {
    const list = waiting.get(f.path);
    if (!list) return false;
    waiting.delete(f.path);
    const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: f.mime });
    const url = objectUrl(blob);
    cache.set(f.path, url);
    blobs.set(f.path, blob);
    for (const w of list) { clearTimeout(w.timer); w.resolve(url); }
    return true;
}

/** A Markdown file (plans, notes, READMEs): read in the app instead of downloaded. */
export const isMarkdown = (a) => /^text\/(markdown|x-markdown)$/.test(a.type || '') || /\.(md|markdown)$/i.test(a.name || '');

/** A PDF: shown in the same view as a Markdown file, in the browser's own PDF viewer (wish of the user, 2026-12-21). */
export const isPdf = (a) => a.type === 'application/pdf' || /\.pdf$/i.test(a.name || '');

/** An HTML page (a bot's send_file in place of Claude's artifacts): shown in the same view, as a page (wish of the user, 2026-12-21). */
export const isHtml = (a) => a.type === 'text/html' || /\.html?$/i.test(a.name || '');

/** The object URL the PDF frame shows, given back when the next document opens. */
let frameUrl = '';
/** The HTML page waiting for its frame to be ready (html-frame.html says so by postMessage). */
let framePage = '';

/**
 * An HTML page runs in webapp/html-frame.html, sandboxed without allow-same-origin: an opaque origin, so its scripts
 * reach neither the app's page, its storage nor its keys. Not a blob: or srcdoc frame: those inherit the app's strict
 * Content Security Policy, and the inline scripts and styles such pages are made of would not run. Forms, dialogs and
 * new windows the page opens are let through; navigating the app is not.
 */
const HTML_SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups';

addEventListener('message', (e) => {
    if (e.data !== 'openfolk-html-frame-ready' || !framePage || e.source !== el.docFrame.contentWindow) return;
    el.docFrame.contentWindow?.postMessage(framePage, '*');
    framePage = '';
});

/**
 * Shows a Markdown attachment formatted, like a bot's answer, or a PDF in the browser's viewer; "Save" still hands
 * over the file, "Open in files" opens it in its bot's file manager when it lies in a bot's folder.
 * @param {{ path: string, name: string, machine?: string, type?: string }} a
 */
export async function showDocument(a) {
    const html = isHtml(a);
    // a page of a bot's folder changes while the bot works on it: fetched anew each time
    if (html && cache.has(a.path)) { cache.delete(a.path); blobs.delete(a.path); }
    await fileUrl(a);
    const file = /** @type {Blob} */ (blobs.get(a.path));
    const pdf = isPdf(a);
    const text = pdf ? '' : await file.text();
    if (frameUrl) { revokeObjectUrl(frameUrl); frameUrl = ''; }
    const framed = html || (pdf && canShowPdf);
    el.docTitle.textContent = a.name;
    el.docFrame.removeAttribute('src');
    // the sandbox before the frame loads: it takes effect on the next navigation; the PDF viewer needs none
    if (html) el.docFrame.setAttribute('sandbox', HTML_SANDBOX);
    else el.docFrame.removeAttribute('sandbox');
    el.docView.classList.toggle('wide', html);
    el.docFrame.hidden = !framed;
    el.docContent.parentElement.hidden = framed;
    framePage = '';
    if (html) {
        framePage = text;
        el.docFrame.title = a.name;
        el.docFrame.src = 'html-frame.html';
    } else if (pdf && canShowPdf) {
        // its own object URL with the type set: the viewer takes the file only as application/pdf
        frameUrl = objectUrl(new Blob([file], { type: 'application/pdf' }));
        el.docFrame.title = a.name;
        el.docFrame.src = frameUrl;
    } else if (pdf) {
        el.docContent.replaceChildren(node('p', 'file-notice', t('doc.pdfElsewhere')));
    } else {
        el.docContent.innerHTML = md(text);
        codeBlocks(el.docContent);
    }
    el.docSave.onclick = () => send({ type: 'file_get', path: a.path }, a.machine);
    el.docCopy.hidden = pdf;
    el.docCopy.onclick = () => navigator.clipboard?.writeText(text).then(() => toast(t('files.copied')), (e) => toast(t('view.failed', { error: e.message }), 4000));
    el.docShare.hidden = !canShareFiles();
    el.docShare.onclick = () => {
        void base64(file).then((data) => shareFileData({ name: a.name, mime: file.type || (pdf ? 'application/pdf' : html ? 'text/html' : 'text/markdown'), data })).catch((e) => toast(t('view.failed', { error: e.message }), 4000));
    };
    // a page of a bot's folder also in the bot's browser, where its own scripts, styles and links load as on a server
    const inBrowser = html ? browserOpenerOf(a.path) : null;
    el.docBrowser.hidden = !inBrowser;
    el.docBrowser.onclick = () => {
        el.docView.hidden = true;
        inBrowser?.();
    };
    const open = openerOf(a.path);
    el.docFiles.hidden = !open;
    el.docFiles.onclick = () => {
        el.docView.hidden = true;
        open?.();
    };
    el.docView.hidden = false;
    el.docContent.parentElement.scrollTop = 0;
}

/**
 * An HTML file of a bot's folder (a file link in an answer, a row of the file tree) shown as a page in the view.
 * @param {string} chatId the bot, or a chat of it moved to another machine @param {string} rel the path inside the bot's folder
 */
export function showHtmlOf(chatId, rel) {
    const b = botAt(chatId);
    const machine = b ? responsibleMachine(b) : null;
    if (!b?.folder) return;
    if (!machine) { toast(t('files.asleep')); return; }
    const name = rel.split('/').pop() || rel;
    showDocument({ path: `${b.folder.replace(/\\/g, '/').replace(/\/+$/, '')}/${rel}`, name, machine, type: 'text/html' })
        .catch((e) => toast(t('view.failed', { error: e.message }), 4000));
}

/** The URL if the file is here already (no request). */
export const cachedUrl = (path) => cache.get(path) || '';

/** Loads `img` from the machine once it scrolls into view, so a long history does not fetch every picture at once. */
export function loadWhenVisible(img, a) {
    const load = () => fileUrl(a).then((url) => { img.src = url; }, () => img.closest('.attachment')?.classList.add('failed'));
    if (cachedUrl(a.path)) { img.src = cachedUrl(a.path); return; }
    if (!('IntersectionObserver' in window)) { void load(); return; }
    const io = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void load();
    }, { rootMargin: '200px' });
    io.observe(img);
}

/** The large player over the page, for a video or a recording (`audio`); a tap beside it or Escape closes it and stops it. */
export function showVideo(url, name, path = '', audio = false) {
    let o = document.getElementById('video-view');
    if (!o) {
        o = node('div', 'overlay image-view video-view');
        o.id = 'video-view';
        const video = /** @type {HTMLVideoElement} */ (document.createElement('video'));
        video.controls = true;
        video.playsInline = true;
        const sound = document.createElement('audio');
        sound.controls = true;
        o.append(video, sound);
        o.addEventListener('click', (ev) => { if (ev.target === o) closeVideo(); });
        // the row of buttons above it as over a picture (wish of the user, 2026-12-16): share, download, close
        viewBar(o, () => { closeVideo(); });
        document.body.appendChild(o);
    }
    const video = /** @type {HTMLVideoElement} */ (o.querySelector('video'));
    const sound = /** @type {HTMLAudioElement} */ (o.querySelector('audio'));
    video.hidden = audio;
    sound.hidden = !audio;
    const player = audio ? sound : video;
    player.src = url;
    player.title = name || '';
    setViewSource(o, { name: name || '', url, kind: audio ? 'audio' : 'video', path });
    o.hidden = false;
    // iOS may refuse to start by itself after the fetch: the controls are there for a tap
    void player.play().catch(() => undefined);
}

/** Closes the player; returns whether it was open. */
export function closeVideo() {
    const o = document.getElementById('video-view');
    if (!o || o.hidden) return false;
    for (const m of o.querySelectorAll('video, audio')) /** @type {HTMLMediaElement} */ (m).pause();
    o.hidden = true;
    return true;
}
