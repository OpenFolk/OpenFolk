// The view of a bot's browser in the app (webapp/js/browser-view.js): pictures of one tab through the screencast of
// the DevTools protocol, the user's clicks and keys back into the page. A second client next to the bot's own browser
// tool: both act on the same pages. Pictures go out only as fast as the app acknowledges them; a phone on a slow
// line would otherwise fill the relay's buffer until the relay drops it (relay/src/bridge.ts MAX_BUFFERED).

import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_TEXT_MAX, type BrowserDownload, type BrowserField, type BrowserInput, type BrowserTab, type UploadInput } from '../../shared/protocol.ts';
import type { Cdp } from './cdp.ts';
import { SIGN_IN_SCRIPT } from './user-chrome.ts';

export type BrowserViewEnd = 'closed' | 'browser' | 'idle';

export type ViewOut =
    | { type: 'frame'; seq: number; data: string }
    | { type: 'state'; tabs: BrowserTab[]; active: string; shared: boolean; challenge?: boolean }
    /** After a click or Tab: what the page's focused element is ('' = nothing to type into), so a phone opens its keyboard. */
    | { type: 'focus'; field: BrowserField }
    /** The text selected on the page, for "Copy". */
    | { type: 'copied'; text: string }
    /** Where the page has fields to type into, as [x, y, width, height] shares of the picture: a tap there opens the keyboard. */
    | { type: 'fields'; rects: number[][]; signIn?: boolean }
    /** The mouse pointer's shape over the page (CSS cursor). */
    | { type: 'cursor'; cursor: string }
    /** The page asks for a file (a file input): the app lets the user pick one on their device. */
    | { type: 'chooser'; multiple: boolean }
    /** The browser finished a download; the file waits for the app (file_get). */
    | { type: 'download'; file: BrowserDownload }
    | { type: 'closed'; reason: BrowserViewEnd };

export interface BrowserView {
    input(input: BrowserInput): void;
    ack(seq: number): void;
    close(reason?: BrowserViewEnd): void;
}

interface TargetInfo {
    targetId: string;
    type: string;
    title: string;
    url: string;
}

/** Keys that are not a character: their Windows virtual key code, and the text Enter produces. */
const KEYS: Record<string, { vk: number; text?: string }> = {
    Enter: { vk: 13, text: '\r' }, Tab: { vk: 9 }, Backspace: { vk: 8 }, Delete: { vk: 46 }, Escape: { vk: 27 },
    ArrowLeft: { vk: 37 }, ArrowUp: { vk: 38 }, ArrowRight: { vk: 39 }, ArrowDown: { vk: 40 },
    Home: { vk: 36 }, End: { vk: 35 }, PageUp: { vk: 33 }, PageDown: { vk: 34 }, ' ': { vk: 32, text: ' ' },
};
const BUTTONS = { left: 1, right: 2, middle: 4 } as const;

/**
 * Frames of a check whether a human is there (Cloudflare Turnstile, hCaptcha, reCAPTCHA) and the title of Cloudflare's
 * waiting page: a browser driven from a server often fails them, the app says so instead of leaving the user clicking.
 * Only noticed, never worked around.
 */
const CHALLENGE_URL = /^https:\/\/(challenges\.cloudflare\.com|[a-z0-9.-]*hcaptcha\.com|www\.google\.com\/recaptcha|www\.recaptcha\.net)\//i;
const CHALLENGE_TITLE = /^(just a moment|einen moment|nur einen moment|attention required|un instant|un momento)\b/i;

/** What the focused element of the page takes: '' nothing, 'text' or 'password'. Runs in the page, reads only. */
const FOCUS_SCRIPT = `(() => {
    let e = document.activeElement;
    for (let i = 0; i < 10 && e; i++) {
        if (e.shadowRoot && e.shadowRoot.activeElement) { e = e.shadowRoot.activeElement; continue; }
        if (e.tagName === 'IFRAME') { try { const d = e.contentDocument; if (d && d.activeElement) { e = d.activeElement; continue; } } catch {} return ''; }
        break;
    }
    if (!e) return '';
    if (e.isContentEditable || e.tagName === 'TEXTAREA') return 'text';
    if (e.tagName !== 'INPUT' || e.disabled || e.readOnly) return '';
    const type = (e.getAttribute('type') || 'text').toLowerCase();
    if (type === 'password') return 'password';
    return ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color', 'hidden'].includes(type) ? '' : 'text';
})()`;

/** The fields to type into in view, as shares of the window (at most 60). Reads only. */
const FIELDS_SCRIPT = `(() => {
    const out = [];
    const w = innerWidth, h = innerHeight;
    for (const e of document.querySelectorAll('input, textarea, [contenteditable=""], [contenteditable="true"]')) {
        if (out.length >= 60) break;
        if (e.tagName === 'INPUT' && ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color', 'hidden'].includes((e.getAttribute('type') || 'text').toLowerCase())) continue;
        if (e.disabled || e.readOnly) continue;
        const r = e.getBoundingClientRect();
        if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > h || r.left > w) continue;
        const st = getComputedStyle(e);
        if (st.visibility === 'hidden' || st.display === 'none') continue;
        out.push([r.left / w, r.top / h, r.width / w, r.height / h].map((x) => Math.round(x * 1000) / 1000));
    }
    return out;
})()`;

/** The pointer's shape at a point of the window (CSS pixels): the page's own, else what a browser would show. Reads only. */
const cursorScript = (x: number, y: number) => `((x, y) => {
    const e = document.elementFromPoint(x, y);
    if (!e) return 'default';
    const c = getComputedStyle(e).cursor;
    if (c && c !== 'auto') return c;
    if (e.closest('a[href], button, [role=button], label, select, summary')) return 'pointer';
    if (e.closest('input, textarea, [contenteditable=""], [contenteditable="true"]')) return 'text';
    return 'default';
})(${Math.round(x)}, ${Math.round(y)})`;
/** Shapes the app takes over; url() and anything else stays the arrow. */
const CURSOR = /^(default|pointer|text|move|grab|grabbing|not-allowed|crosshair|wait|progress|help|copy|cell|zoom-in|zoom-out|(?:[nsew]{1,2}|col|row|ew|ns|nesw|nwse)-resize)$/;

/** Picture quality: better on a quick line, worse on a slow one (time from a picture to its ack). */
const QUALITY = { low: 50, normal: 70, high: 85 } as const;

/** The selected text of the page, also inside a focused field. Reads only. */
const SELECTION_SCRIPT = `(() => {
    const e = document.activeElement;
    if (e && (e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && e.type !== 'password')) && typeof e.selectionStart === 'number' && e.selectionEnd > e.selectionStart) {
        return e.value.slice(e.selectionStart, e.selectionEnd);
    }
    return String(getSelection() || '');
})()`;

/** What the address field opens: http and https only; file: and chrome: would show the machine itself. */
export function browserUrl(typed: string): string | null {
    const t = typed.trim();
    const url = /^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^:/]+:\d+(\/|$)/.test(t) ? t : 'https://' + t;
    try {
        const u = new URL(url);
        return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
    } catch {
        return null;
    }
}

export async function openBrowserView(cdp: Cdp, opts: {
    width: number;
    height: number;
    shared: boolean;
    send: (f: ViewOut) => void;
    ackTimeoutMs?: number;
    /** Stores files the user picked for the page's file input; their paths on this machine. Missing: no file input. */
    saveFiles?: (files: UploadInput[]) => string[];
    /** The browser's downloads folder: a new file there is offered to the app through `offer`. */
    downloads?: string;
    offer?: (file: string) => BrowserDownload | null;
}): Promise<BrowserView> {
    const ackTimeout = opts.ackTimeoutMs ?? 2000;
    const tabs = new Map<string, TargetInfo>();
    let active = '';
    let session = '';
    let size = { w: 1280, h: 900 };
    let seq = 0;
    let latest: string | null = null;
    let waiting: ReturnType<typeof setTimeout> | null = null;
    let pressed = 0;
    let ended = false;
    /** The tab asked for last; an older show() that finishes later gives way. */
    let showing = '';
    /** Tabs in the order they were shown, the last one last: a closed tab gives way to the one before it. */
    const shown: string[] = [];

    /** Frames of a human check now open, by target id (OOPIFs, which discovery reports with their address). */
    const checks = new Set<string>();
    let quality: number = QUALITY.normal;
    let sentAt = 0;
    const lags: number[] = [];
    let lastFields = '';
    let fieldsTimer: ReturnType<typeof setTimeout> | null = null;
    let cursor = '';
    let cursorBusy = false;
    /** A file input of the page waits for files. */
    let chooser: { backendNodeId: number } | null = null;
    let watcher: fs.FSWatcher | null = null;
    const quiet = (p: Promise<unknown>) => { p.catch(() => undefined); };
    const state = () => {
        if (ended) return;
        const challenge = checks.size > 0 || CHALLENGE_TITLE.test(tabs.get(active)?.title ?? '');
        opts.send({ type: 'state', tabs: [...tabs.values()].map((x) => ({ id: x.targetId, title: x.title, url: x.url })), active, shared: opts.shared, ...(challenge ? { challenge } : {}) });
    };
    let focusTimer: ReturnType<typeof setTimeout> | null = null;
    /** Where the fields to type into are, a moment after anything that may move them; sent when it changed. */
    const lookAtFields = (delay = 250) => {
        if (fieldsTimer) return;
        fieldsTimer = setTimeout(() => {
            fieldsTimer = null;
            if (ended || !session) return;
            quiet(cdp.call<{ result?: { value?: unknown } }>('Runtime.evaluate', { expression: `({ rects: ${FIELDS_SCRIPT}, signIn: ${SIGN_IN_SCRIPT} })`, returnByValue: true }, session).then((r) => {
                const found = r.result?.value as { rects?: number[][]; signIn?: boolean } | undefined;
                const rects = Array.isArray(found?.rects) ? found.rects : [];
                const signIn = found?.signIn === true;
                const json = JSON.stringify([rects, signIn]);
                if (ended || json === lastFields) return;
                lastFields = json;
                opts.send({ type: 'fields', rects, ...(signIn ? { signIn } : {}) });
            }));
        }, delay);
    };
    const pollFields = setInterval(() => lookAtFields(0), 1500);
    pollFields.unref?.();
    const lookAtCursor = (x: number, y: number) => {
        if (cursorBusy || !session) return;
        cursorBusy = true;
        quiet(cdp.call<{ result?: { value?: unknown } }>('Runtime.evaluate', { expression: cursorScript(x, y), returnByValue: true }, session).then((r) => {
            const v = String(r.result?.value ?? '');
            const c = CURSOR.test(v) ? v : 'default';
            if (!ended && c !== cursor) {
                cursor = c;
                opts.send({ type: 'cursor', cursor: c });
            }
        }).finally(() => { cursorBusy = false; }));
    };
    const castParams = () => ({
        format: 'jpeg', quality, everyNthFrame: 1,
        maxWidth: Math.min(1920, Math.round(opts.width * 2)), maxHeight: Math.min(1920, Math.round(opts.height * 2)),
    });
    /** After an ack: the quality follows how fast the app takes the pictures. */
    const adapt = (lag: number) => {
        lags.push(lag);
        if (lags.length > 8) lags.shift();
        if (lags.length < 6) return;
        const avg = lags.reduce((a, b) => a + b, 0) / lags.length;
        const next = avg < 150 ? QUALITY.high : avg > 600 ? QUALITY.low : quality;
        if (next === quality || !session) return;
        quality = next;
        lags.length = 0;
        const s = session;
        quiet(cdp.call('Page.stopScreencast', {}, s).then(() => (s === session && !ended ? cdp.call('Page.startScreencast', castParams(), s) : undefined)));
    };
    /** A moment after a click or Tab, when the page moved its focus: what the focused element takes. */
    const lookAtFocus = () => {
        if (focusTimer) clearTimeout(focusTimer);
        focusTimer = setTimeout(() => {
            focusTimer = null;
            if (ended || !session) return;
            quiet(cdp.call<{ result?: { value?: unknown } }>('Runtime.evaluate', { expression: FOCUS_SCRIPT, returnByValue: true }, session).then((r) => {
                const v = r.result?.value;
                if (!ended) opts.send({ type: 'focus', field: v === 'text' || v === 'password' ? v : '' });
            }));
        }, 200);
    };

    const pump = () => {
        if (ended || waiting || latest === null) return;
        const data = latest;
        latest = null;
        opts.send({ type: 'frame', seq: ++seq, data });
        sentAt = Date.now();
        waiting = setTimeout(() => {
            waiting = null;
            pump();
        }, ackTimeout);
    };

    const show = async (targetId: string) => {
        showing = targetId;
        shown.splice(0, shown.length, ...shown.filter((x) => x !== targetId), targetId);
        if (session) {
            quiet(cdp.call('Page.stopScreencast', {}, session));
            quiet(cdp.call('Target.detachFromTarget', { sessionId: session }));
            session = '';
        }
        active = targetId;
        // a tab in the background does not paint
        await cdp.call('Target.activateTarget', { targetId }).catch(() => undefined);
        const s = (await cdp.call<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })).sessionId;
        if (ended || showing !== targetId) {
            quiet(cdp.call('Target.detachFromTarget', { sessionId: s }));
            return;
        }
        session = s;
        latest = null;
        await cdp.call('Page.enable', {}, s);
        // a file input of the page asks the app instead of a dialog on the machine nobody sees
        if (opts.saveFiles) await cdp.call('Page.setInterceptFileChooserDialog', { enabled: true }, s).catch(() => undefined);
        chooser = null;
        // twice the app's size for sharp text on a phone, never more than a desktop page
        await cdp.call('Page.startScreencast', castParams(), s);
        state();
        lastFields = '';
        lookAtFields();
    };

    cdp.on((method, params, sessionId) => {
        if (ended) return;
        if (method === 'Page.screencastFrame') {
            // every picture is acknowledged to the browser at once, or it sends no more; the app's pace is ours to keep
            quiet(cdp.call('Page.screencastFrameAck', { sessionId: params.sessionId }, sessionId));
            if (sessionId !== session) return;
            const meta = params.metadata as { deviceWidth?: number; deviceHeight?: number } | undefined;
            if (meta?.deviceWidth && meta.deviceHeight) size = { w: meta.deviceWidth, h: meta.deviceHeight };
            latest = String(params.data);
            pump();
        } else if (method === 'Page.fileChooserOpened' && sessionId === session && opts.saveFiles) {
            chooser = { backendNodeId: Number(params.backendNodeId) };
            opts.send({ type: 'chooser', multiple: params.mode === 'selectMultiple' });
        } else if ((method === 'Page.loadEventFired' || method === 'Page.frameNavigated') && sessionId === session) {
            lookAtFields(400);
        } else if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged') {
            const info = params.targetInfo as TargetInfo;
            if (info.type === 'iframe') {
                const had = checks.has(info.targetId);
                if (CHALLENGE_URL.test(info.url)) checks.add(info.targetId);
                else checks.delete(info.targetId);
                if (had !== checks.has(info.targetId)) state();
                return;
            }
            if (info.type !== 'page') return;
            const isNew = !tabs.has(info.targetId);
            tabs.set(info.targetId, info);
            // a page the bot or a link opens is where the work goes on
            if (isNew) quiet(show(info.targetId));
            else state();
        } else if (method === 'Target.targetDestroyed') {
            const id = String(params.targetId);
            if (checks.delete(id)) state();
            if (!tabs.delete(id)) return;
            const rest = shown.findLast((x) => tabs.has(x)) ?? [...tabs.keys()].at(-1);
            if (id === active && rest) quiet(show(rest));
            else {
                if (id === active) {
                    active = '';
                    session = '';
                }
                state();
            }
        }
    });

    const point = (x: number, y: number) => ({ x: Math.round(Math.max(0, Math.min(1, x)) * size.w), y: Math.round(Math.max(0, Math.min(1, y)) * size.h) });

    const view: BrowserView = {
        input(input) {
            if (ended) return;
            if (input.kind === 'goto' && !session) {
                const url = browserUrl(input.url);
                if (url) quiet(cdp.call('Target.createTarget', { url }));
                return;
            }
            if (!session) return;
            switch (input.kind) {
                case 'mouse': {
                    const button = input.button ?? 'left';
                    if (input.action === 'down') pressed |= BUTTONS[button];
                    if (input.action === 'up') pressed &= ~BUTTONS[button];
                    quiet(cdp.call('Input.dispatchMouseEvent', {
                        type: input.action === 'down' ? 'mousePressed' : input.action === 'up' ? 'mouseReleased' : 'mouseMoved',
                        ...point(input.x, input.y), button: input.action === 'move' && !pressed ? 'none' : button, buttons: pressed,
                        ...(input.action === 'move' ? {} : { clickCount: input.clicks ?? 1 }),
                    }, session));
                    if (input.action === 'up') {
                        lookAtFocus();
                        lookAtFields();
                    }
                    if (input.action === 'move') {
                        const p = point(input.x, input.y);
                        lookAtCursor(p.x, p.y);
                    }
                    break;
                }
                case 'wheel':
                    quiet(cdp.call('Input.dispatchMouseEvent', { type: 'mouseWheel', ...point(input.x, input.y), deltaX: input.dx, deltaY: input.dy }, session));
                    lookAtFields();
                    break;
                case 'files': {
                    const c = chooser;
                    if (!c || !opts.saveFiles) break;
                    chooser = null;
                    try {
                        const files = opts.saveFiles(input.files);
                        quiet(cdp.call('DOM.setFileInputFiles', { files, backendNodeId: c.backendNodeId }, session));
                    } catch (e) {
                        console.log(`browser view: files not taken: ${(e as Error).message}`);
                    }
                    break;
                }
                case 'text':
                    quiet(cdp.call('Input.insertText', { text: input.text }, session));
                    break;
                case 'key': {
                    const known = KEYS[input.key];
                    const mods = input.modifiers ?? 0;
                    // with Ctrl, Alt or Meta a letter is a shortcut, not text
                    const char = input.key.length === 1 && !(mods & 7) ? input.key : known?.text;
                    quiet(cdp.call('Input.dispatchKeyEvent', {
                        type: input.action === 'up' ? 'keyUp' : char ? 'keyDown' : 'rawKeyDown',
                        key: input.key, code: input.code, modifiers: mods,
                        windowsVirtualKeyCode: known?.vk ?? (input.key.length === 1 ? input.key.toUpperCase().charCodeAt(0) : 0),
                        ...(char && input.action === 'down' ? { text: char } : {}),
                    }, session));
                    if (input.action === 'up' && input.key === 'Tab') lookAtFocus();
                    break;
                }
                case 'goto': {
                    const url = browserUrl(input.url);
                    if (url) quiet(cdp.call('Page.navigate', { url }, session));
                    break;
                }
                case 'nav':
                    if (input.action === 'reload') quiet(cdp.call('Page.reload', {}, session));
                    // "home" is the backend's (agent.ts: the folder's website)
                    else if (input.action !== 'home') {
                        const s = session;
                        quiet(cdp.call<{ currentIndex: number; entries: { id: number }[] }>('Page.getNavigationHistory', {}, s).then((h) => {
                            const entry = h.entries[h.currentIndex + (input.action === 'back' ? -1 : 1)];
                            return entry ? cdp.call('Page.navigateToHistoryEntry', { entryId: entry.id }, s) : undefined;
                        }));
                    }
                    break;
                case 'tab':
                    if (tabs.has(input.tabId) && input.tabId !== active) quiet(show(input.tabId));
                    break;
                case 'copy': {
                    const s = session;
                    quiet(cdp.call<{ result?: { value?: unknown } }>('Runtime.evaluate', { expression: SELECTION_SCRIPT, returnByValue: true }, s).then((r) => {
                        if (!ended) opts.send({ type: 'copied', text: String(r.result?.value ?? '').slice(0, BROWSER_TEXT_MAX) });
                    }));
                    break;
                }
            }
        },
        ack(n) {
            if (n !== seq || !waiting) return;
            adapt(Date.now() - sentAt);
            clearTimeout(waiting);
            waiting = null;
            pump();
        },
        close(reason = 'closed') {
            if (ended) return;
            ended = true;
            if (waiting) clearTimeout(waiting);
            if (focusTimer) clearTimeout(focusTimer);
            if (fieldsTimer) clearTimeout(fieldsTimer);
            clearInterval(pollFields);
            watcher?.close();
            if (session && reason !== 'browser') {
                quiet(cdp.call('Page.stopScreencast', {}, session));
                quiet(cdp.call('Target.detachFromTarget', { sessionId: session }));
            }
            opts.send({ type: 'closed', reason });
            // the calls above go out before the socket closes
            setTimeout(() => cdp.close(), 100);
        },
    };
    cdp.onClose(() => view.close('browser'));

    // downloads: what appears in the browser's folder while the view is open (Chrome names it only once it is complete)
    if (opts.downloads && opts.offer) {
        const dir = opts.downloads;
        const offer = opts.offer;
        const known = new Set<string>();
        try {
            fs.mkdirSync(dir, { recursive: true });
            for (const n of fs.readdirSync(dir)) known.add(n);
            let scan: ReturnType<typeof setTimeout> | null = null;
            watcher = fs.watch(dir, () => {
                if (scan) return;
                scan = setTimeout(() => {
                    scan = null;
                    if (ended) return;
                    let names: string[] = [];
                    try {
                        names = fs.readdirSync(dir);
                    } catch {
                        return;
                    }
                    for (const n of names) {
                        if (known.has(n) || n.startsWith('.') || /\.(crdownload|tmp|part)$/i.test(n) || n.startsWith('Unconfirmed ')) continue;
                        const full = path.join(dir, n);
                        try {
                            if (!fs.statSync(full).isFile()) continue;
                        } catch {
                            continue;
                        }
                        known.add(n);
                        const file = offer(full);
                        if (file) opts.send({ type: 'download', file });
                    }
                }, 500);
            });
            watcher.on('error', () => undefined);
        } catch (e) {
            console.log(`browser view: downloads not watched: ${(e as Error).message}`);
        }
    }

    const { targetInfos } = await cdp.call<{ targetInfos: TargetInfo[] }>('Target.getTargets');
    for (const info of targetInfos) if (info.type === 'page') tabs.set(info.targetId, info);
    await cdp.call('Target.setDiscoverTargets', { discover: true });
    let first = [...tabs.keys()].at(-1);
    if (!first) {
        first = (await cdp.call<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })).targetId;
        if (!tabs.has(first)) tabs.set(first, { targetId: first, type: 'page', title: '', url: 'about:blank' });
    }
    if (!showing) await show(first);
    return view;
}
