/* OpenFolk web app: platform layer. Everything that differs between the browser (PWA), the desktop apps (Electron)
   and the mobile apps (Capacitor, mobile/) goes through here; the rest of the app does not ask where it runs.
   Imports only i18n.js, so every module may use it. */
import { readSetting, t, writeSetting } from './i18n.js';
import { alertDialog } from './dialogs.js';

/** Capacitor's bridge, injected by the iOS and Android apps before the page loads. */
const cap = /** @type {any} */ (window).Capacitor;
/** true in the iOS and Android apps. */
export const isNative = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
/** The browser extension (extension/): the web app it brings along, in Chrome's side panel or a tab of its own. */
const inExtension = location.protocol === 'chrome-extension:';
/** 'web' | 'desktop' | 'ios' | 'android' | 'extension' */
export const platformKind = isNative ? cap.getPlatform() : /\bElectron\//.test(navigator.userAgent) ? 'desktop' : inExtension ? 'extension' : 'web';
/** The desktop app's version: Electron puts "OpenFolk/<version>" into its user agent. '' in the browser and the mobile apps. */
export const desktopVersion = platformKind === 'desktop' ? /\bOpenFolk\/([\w.+-]+)/.exec(navigator.userAgent)?.[1] ?? '' : '';
/**
 * true in the desktop app when it runs the backend itself ("on this computer"); the app marks its user agent then. Only
 * this app has the menu "Allowed folders …"; a browser or a display-only window has none.
 */
export const desktopLocal = platformKind === 'desktop' && /OpenFolkLocal/.test(navigator.userAgent);
// For CSS, e.g. the desktop apps fill the whole window instead of capping the layout width
document.documentElement.dataset.platform = platformKind;

/**
 * 'desktop' for the desktop app and a browser with a mouse on a wide screen, 'phone' for the mobile apps and every
 * other browser (phones, tablets). The backends keep a phone quiet while a desktop is in use (docs/internals/push.md).
 * The screen, not the window: a narrow window on a monitor is still a desktop.
 * @returns {'desktop' | 'phone'}
 */
export function deviceForm() {
    if (platformKind === 'desktop') return 'desktop';
    if (platformKind !== 'web' && platformKind !== 'extension') return 'phone';
    const wide = Math.max(screen.width, screen.height) > 1000;
    return wide && matchMedia('(pointer: fine)').matches ? 'desktop' : 'phone';
}
/**
 * The page brings the web app along instead of being served by a relay: the mobile apps, and the desktop app, which
 * serves it under its own scheme (desktop/main.js). Such a page asks for the relay's address and may know several
 * relays (relays.js); the browser's page belongs to the relay it came from.
 */
export const bundled = isNative || location.protocol === 'openfolk:' || inExtension;

/**
 * The desktop app's bridge for setting up the computer the window runs on (desktop/preload.js, main.js): after a
 * sign-in at a relay the app asks whether this computer still has no backend there (`wanted`), learns the end-to-end
 * key the page takes over (`key`, so the backend it starts reads what the account's other devices read) and gets the
 * relay's invitation for this computer (`offer`). While the app signs this page in out of sight (desktop/main.js
 * signInAway), `none` says there is nothing to set up and `needed` that the user has to sign in: the window then shows
 * the web app itself. Null everywhere else.
 * @type {{ wanted: (relay: string) => Promise<{ wanted: boolean, key: boolean }>, key: (relay: string, key: string) => void, offer: (o: { relay: string, kind: string, token: string }) => void, none: () => void, needed: (message?: string, code?: string) => void } | null}
 */
export const desktopMachine = (() => {
    const d = /** @type {any} */ (window).openfolkDesktop;
    if (!bundled || !d || typeof d.machineWanted !== 'function') return null;
    return {
        wanted: (relay) => d.machineWanted(relay).then((r) => ({ wanted: !!(r && r.wanted), key: !!(r && r.key) }), () => ({ wanted: false, key: false })),
        key: (relay, key) => { void d.machineKey(relay, key); },
        offer: (o) => { void d.machineOffer(o); },
        none: () => { if (typeof d.machineNone === 'function') void d.machineNone(); },
        needed: (message = '', code = '') => { if (typeof d.signInNeeded === 'function') void d.signInNeeded(String(message), String(code)); },
    };
})();

/**
 * @typedef {{ supported: boolean, auto: boolean, forced: boolean, counting?: boolean, current: string, phase: 'idle' | 'checking' | 'none' | 'downloading' | 'ready' | 'failed', version: string, message: string, percent?: number, installOnQuit?: boolean }} DesktopUpdate
 */
/**
 * The desktop app's own update (desktop/updater.js) for the settings: its state, a check, the switch for the automatic
 * checks, the restart into a downloaded version, and `changes` for the states that follow (a download done). Only the
 * app's own page gets it (desktop/preload.js); null in the browser, the mobile apps and a desktop app before 0.7.2.
 * @type {{ state: () => Promise<DesktopUpdate | null>, check: () => Promise<DesktopUpdate | null>, auto: (on: boolean) => Promise<DesktopUpdate | null>, count: ((on: boolean) => Promise<DesktopUpdate | null>) | null, restart: () => void, changes: (handler: (s: DesktopUpdate) => void) => void } | null}
 */
export const desktopUpdates = (() => {
    const d = /** @type {any} */ (window).openfolkDesktop;
    if (platformKind !== 'desktop' || !d || typeof d.updateState !== 'function') return null;
    const safe = (p) => Promise.resolve(p).then((r) => r || null, () => null);
    return {
        state: () => safe(d.updateState()),
        check: () => safe(d.updateCheck()),
        auto: (on) => safe(d.updateAuto(on)),
        // The anonymous count of active installations; absent before this version of the desktop app
        count: typeof d.updateCount === 'function' ? (on) => safe(d.updateCount(on)) : null,
        restart: () => { void d.updateRestart(); },
        changes: (handler) => { if (typeof d.onUpdateState === 'function') d.onUpdateState(handler); },
    };
})();

/**
 * Opens a further window of the desktop app with the same web app (desktop/main.js newWindow); null in the browser,
 * the mobile apps and a desktop app before this version.
 * @type {(() => void) | null}
 */
export const desktopNewWindow = (() => {
    const d = /** @type {any} */ (window).openfolkDesktop;
    if (platformKind !== 'desktop' || !d || typeof d.newWindow !== 'function') return null;
    return () => { void Promise.resolve(d.newWindow()).catch(() => {}); };
})();

/**
 * The names the computer the desktop app runs on may have at a relay (desktop/backend.js machineNames), best first;
 * [] in the browser, the mobile apps and a desktop app without the bridge.
 * @type {Promise<string[]>}
 */
export const desktopMachineNames = (() => {
    const d = /** @type {any} */ (window).openfolkDesktop;
    if (platformKind !== 'desktop' || !d || typeof d.machineNames !== 'function') return Promise.resolve([]);
    return Promise.resolve(d.machineNames()).then((r) => (Array.isArray(r) ? r.filter((s) => typeof s === 'string') : []), () => []);
})();

/**
 * Pauses what plays on the computer the desktop app runs on, or lets it go on (desktop/media.js); null in the browser,
 * the mobile apps, on Linux and macOS and in a desktop app before this bridge.
 * @type {((on: boolean) => void) | null}
 */
export const desktopPauseMusic = (() => {
    const d = /** @type {any} */ (window).openfolkDesktop;
    if (platformKind !== 'desktop' || !d || typeof d.pauseMusic !== 'function') return null;
    return (on) => { void Promise.resolve(d.pauseMusic(on)).catch(() => {}); };
})();

/** Tells the desktop app the keys of the commands, for its menu "Go" (desktop/preload.js); nothing elsewhere. */
export function desktopPageKeys(/** @type {Record<string, string[]>} */ map) {
    const d = /** @type {any} */ (window).openfolkDesktop;
    if (platformKind === 'desktop' && d && typeof d.pageKeys === 'function') Promise.resolve(d.pageKeys(map)).catch(() => undefined);
}

/**
 * Allows a folder for the bots of the backend the desktop app runs itself (desktop/main.js 'folder-allow'): the app
 * asks the user in a dialog of its own, adds the folder to its list and restarts the backend, at once ('restarted')
 * or once no bot is working ('waiting'). Null where the folders are changed at the machine: the browser, the mobile
 * apps, a display-only window and a desktop app before this bridge.
 * @type {((folder: string) => Promise<{ state?: 'restarted' | 'waiting' | 'saved', cancelled?: boolean, error?: string }>) | null}
 */
export const desktopAllowFolder = (() => {
    const d = /** @type {any} */ (window).openfolkDesktop;
    if (!desktopLocal || !d || typeof d.allowFolder !== 'function') return null;
    return (folder) => Promise.resolve(d.allowFolder(folder)).then((r) => r || { error: '' }, (e) => ({ error: String(e?.message || e) }));
})();

/**
 * The system's folder dialog of the desktop app (desktop/main.js 'folder-pick'), for a folder on the computer the app
 * runs on; resolves to the folder with '/' or '' when cancelled. Null in the browser, the mobile apps and a desktop app
 * before this bridge: there the web app's own picker lists the machine's folders.
 * @type {((start: string) => Promise<string>) | null}
 */
export const desktopPickFolder = (() => {
    const d = /** @type {any} */ (window).openfolkDesktop;
    if (platformKind !== 'desktop' || !d || typeof d.pickFolder !== 'function' || typeof d.machineNames !== 'function') return null;
    return (start) => Promise.resolve(d.pickFolder(start)).then((r) => (typeof r === 'string' ? r.replaceAll('\\', '/') : ''), () => '');
})();

/** An Apple keyboard: the shortcuts take Cmd instead of Ctrl, and the overview shows the keys' symbols. */
export const appleKeys = /Mac|iPhone|iPad/.test(/** @type {any} */ (navigator).userAgentData?.platform || navigator.platform || '');
/** The key of the shortcuts held alone: Cmd on a Mac, Ctrl elsewhere (AltGr reports Ctrl and Alt, and is no shortcut). */
export const shortcutKey = (/** @type {KeyboardEvent} */ ev) => (appleKeys ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey) && !ev.altKey;
/**
 * A browser tab keeps some keys for itself (Ctrl+N, Ctrl+Shift+N, Ctrl+1 to 9 never reach the page); the desktop app
 * and the mobile apps get every key.
 */
export const browserOwnsKeys = platformKind === 'web' || platformKind === 'extension';

/** The plugins asked for so far: Capacitor registers each name once and warns at every further registerPlugin. */
const plugins = new Map();

/** A native plugin of the mobile app, or null (browser, desktop, plugin not built into the app). */
function plugin(name) {
    if (!isNative) return null;
    if (plugins.has(name)) return plugins.get(name);
    // Without Capacitor's runtime (vendor/capacitor.js, mobile/scripts/copy-web.mjs) the bridge has neither
    // Capacitor.Plugins nor registerPlugin: the app runs on without the plugin instead of failing to load
    let found = null;
    try {
        if (cap.isPluginAvailable(name)) found = cap.registerPlugin(name);
    } catch (e) {
        console.warn(`Plugin ${name}:`, e);
    }
    plugins.set(name, found);
    return found;
}

// ================================================================ Relay address

const RELAY_KEY = 'openfolk-relay';

/**
 * Base address of the relay (https://…). The browser loads the web app from the relay, so it is the page's own
 * origin; the apps bring the web app along and ask for the address once.
 */
export function relayAddress() {
    return bundled ? readSetting(RELAY_KEY) : location.origin;
}

/**
 * Where this device is connected, for the status lines: ' · local' for the relay on this computer (the desktop app's own,
 * 127.0.0.1), ' · via <host>' for a relay elsewhere; '' while there is no address.
 */
export function connectionVia() {
    const r = relayHost();
    return r ? ' · ' + (r.local ? t('status.viaLocal') : t('status.viaRelay', { host: r.host })) : '';
}

/** Host name of the relay this device uses and whether that is the relay on this computer; null while there is no address. */
export function relayHost() {
    let host = '';
    try { host = new URL(relayAddress()).hostname; } catch { return null; }
    if (!host) return null;
    return { host, local: host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '[::1]' };
}

/** The app has no relay address yet; the login form asks for it. */
export const needsRelayAddress = () => bundled && !relayAddress();

/**
 * https, and http only in the browser and the desktop app (a relay on this computer): iOS (App Transport Security)
 * and Android (no cleartext traffic) refuse plain http, the app would only fail to connect.
 * @param {URL} url
 */
function usableProtocol(url) {
    return url.protocol === 'https:' || (url.protocol === 'http:' && !isNative);
}

/**
 * Normalizes and stores the address typed into the login form; returns it, or '' if it is no http(s) address.
 * "relay.example.com" becomes "https://relay.example.com".
 * @param {string} text
 */
export function setRelayAddress(text) {
    const value = text.trim();
    let url;
    try { url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`); } catch { return ''; }
    if (!usableProtocol(url)) return '';
    const address = url.origin;
    writeSetting(RELAY_KEY, address);
    return address;
}

/**
 * Splits a pasted pairing link (`https://relay/#pair=…&e2e=…`) into the relay address and what is behind '#'. A
 * plain address gives empty params. Null if it is no http(s) address.
 * @param {string} text
 * @returns {{ address: string, params: URLSearchParams } | null}
 */
export function parsePairingLink(text) {
    const value = text.trim();
    let url;
    try { url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`); } catch { return null; }
    if (!usableProtocol(url)) return null;
    return { address: url.origin, params: new URLSearchParams(url.hash.replace(/^#/, '')) };
}

// ================================================================ QR codes

const scannerPlugin = () => plugin('CapacitorBarcodeScanner');

/** getUserMedia exists only in secure contexts (https, localhost) and only with camera=(self) in the relay's policy. */
const webCamera = () => !isNative && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

/** The apps have a native scanner; the browser and the desktop app read the camera themselves (webScan). */
export const canScanQr = () => !!scannerPlugin() || webCamera();

/**
 * Scans one QR code with the camera; its text, or '' when cancelled or refused.
 * @param {string} instructions
 */
export async function scanQrCode(instructions) {
    const scanner = scannerPlugin();
    if (!scanner) return webCamera() ? webScan(instructions) : '';
    try {
        // hint 0 = QR_CODE (Html5QrcodeSupportedFormats). Android scans with ZXing, not ML Kit, which the plugin links
        // too: ML Kit may send usage metrics to Google, which Play's data safety form would have to declare.
        // cameraDirection 1 = back, scanOrientation 3 = adaptive: the plugin's own JS wrapper would fill them in, but the
        // app calls the native side directly, and iOS refuses the call without them.
        const r = await scanner.scanBarcode({ hint: 0, scanInstructions: instructions, scanButton: false, cameraDirection: 1, scanOrientation: 3, android: { scanningLibrary: 'zxing' } });
        return String((r && r.ScanResult) || '');
    } catch (e) {
        console.warn('QR scan:', e);
        // The plugin's codes: 6 = cancelled by the user, 7 = no access to the camera
        const code = String((e && e.code) || '');
        if (code.endsWith('-0007')) void alertDialog(t('qr.cameraDeniedApp'));
        else if (!code.endsWith('-0006')) void alertDialog(t('qr.scanFailed', { error: String((e && e.message) || e) }));
        return '';
    }
}

/** jsQR (vendor/jsQR.js, about 250 KB) only once somebody scans: most page loads never need it. */
let jsQrLoaded = null;
function loadJsQr() {
    jsQrLoaded ??= new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'vendor/jsQR.js';
        s.onload = () => resolve(/** @type {any} */ (window).jsQR);
        s.onerror = () => { jsQrLoaded = null; reject(new Error('vendor/jsQR.js')); };
        document.head.appendChild(s);
    });
    return jsQrLoaded;
}

/** The camera in an overlay until a QR code is read, the user cancels (button, Escape) or the camera fails. */
async function webScan(instructions) {
    let stream;
    let decode;
    try {
        // the decoder first: a camera opened before a failed load would stay on
        decode = await loadJsQr();
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (e) {
        console.warn('QR scan:', e);
        void alertDialog(t(e && e.name === 'NotAllowedError' ? 'qr.cameraDenied' : 'qr.cameraFailed'));
        return '';
    }
    const overlay = document.createElement('div');
    overlay.className = 'overlay qr-scan';
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    const hint = document.createElement('p');
    hint.textContent = instructions;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn';
    cancel.textContent = t('common.cancel');
    overlay.append(video, hint, cancel);
    document.body.appendChild(overlay);
    void video.play().catch(() => undefined);
    const canvas = document.createElement('canvas');
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }));
    return new Promise((resolve) => {
        let timer = 0;
        const done = (text) => {
            clearTimeout(timer);
            document.removeEventListener('keydown', onKey, true);
            for (const track of stream.getTracks()) track.stop();
            overlay.remove();
            resolve(text);
        };
        const onKey = (ev) => {
            if (ev.key !== 'Escape') return;
            ev.stopPropagation();
            done('');
        };
        document.addEventListener('keydown', onKey, true);
        cancel.addEventListener('click', () => done(''));
        // a few frames a second at most 640 pixels wide: enough for a code held up to the camera, light on a phone
        const tick = () => {
            if (video.videoWidth) {
                const scale = Math.min(1, 640 / video.videoWidth);
                canvas.width = Math.round(video.videoWidth * scale);
                canvas.height = Math.round(video.videoHeight * scale);
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const code = decode(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
                if (code && code.data) return done(code.data);
            }
            timer = setTimeout(tick, 150);
        };
        tick();
    });
}

/** WebSocket address of a relay path, e.g. '/ws/client'; `base`: another relay than the page's (the shared list). */
export function socketUrl(path, base = relayAddress()) {
    const url = new URL(path, base);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return url.href;
}

/** A device that types on a screen keyboard: no hover, a finger as pointer (phone, tablet). */
const touchOnly = window.matchMedia('(hover: none) and (pointer: coarse)');

/**
 * The first field of a form or page that just opened: focused where there is a hardware keyboard, left alone on a
 * phone or tablet, where the focus would push the screen keyboard over the form before anything was read. Prompts
 * that exist only to be typed into (search, rename) focus as before.
 * @param {HTMLElement | null | undefined} field
 */
/** Whether a real keyboard is at hand: no touch screen alone, where a focused field would pull up the on-screen keyboard. */
export const keyboardAtHand = () => !touchOnly.matches;

export function focusFirst(field) {
    if (!field) return;
    if (touchOnly.matches) {
        // a field focused before (the chat's input) would keep its keyboard open over the form
        /** @type {HTMLElement | null} */ (document.activeElement)?.blur();
        return;
    }
    field.focus();
}

/** An iPhone or iPad (iPadOS reports a Mac with a touch screen). */
const iosDevice = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * iOS keeps the layout full height while the keyboard is open (it ignores interactive-widget=resizes-content) and
 * scrolls the whole window up instead, which jumps back with every redraw. There the app takes the height of what the
 * keyboard leaves visible (--app-height) and the window stays where it is.
 */
export function fitToKeyboard() {
    const vv = window.visualViewport;
    if (!vv || isNative || !iosDevice()) return;
    const root = document.documentElement;
    const fit = () => {
        root.style.setProperty('--app-height', `${Math.round(vv.height)}px`);
        if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    fit();
}

/**
 * An iPhone or iPad in a Safari tab: not the app of the home screen (it has storage of its own, so the device has to be
 * paired there again, and only it can receive Web Push) and not the native app. iPadOS reports a Mac with a touch screen.
 */
export function iosBrowserTab() {
    if (isNative) return false;
    return iosDevice() && !(/** @type {any} */ (navigator).standalone === true || matchMedia('(display-mode: standalone)').matches);
}

// ================================================================ Push notifications

const pushPlugin = () => plugin('PushNotifications');

/** Web Push needs a service worker, the Push API and a secure page (on iPhone only the installed PWA has those). */
const webPushPossible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;

/** How this device receives push: 'web' (Web Push/VAPID), 'apns' (iOS app), 'fcm' (Android app) or '' (not at all). */
export function pushChannel() {
    if (isNative) return pushPlugin() ? (platformKind === 'ios' ? 'apns' : 'fcm') : '';
    // an extension page cannot register the web app's service worker; the extension has its own (extension/background.js)
    if (inExtension) return '';
    return webPushPossible() ? 'web' : '';
}

/** @returns {Promise<'granted' | 'denied' | 'default' | 'impossible'>} */
export async function pushPermission() {
    const channel = pushChannel();
    if (!channel) return 'impossible';
    if (channel === 'web') return /** @type {any} */ (Notification.permission);
    const { receive } = await pushPlugin().checkPermissions();
    return receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'default';
}

/** Asks the user (system dialog); returns the new state. */
export async function requestPushPermission() {
    const channel = pushChannel();
    if (!channel) return 'impossible';
    if (channel === 'web') return /** @type {any} */ (await Notification.requestPermission());
    const { receive } = await pushPlugin().requestPermissions();
    return receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'default';
}

function base64ToBytes(text) {
    const pad = '='.repeat((4 - (text.length % 4)) % 4);
    const raw = atob((text + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Device token of the native push service (promise); registering again returns the current one. */
let nativeToken = null;
/** Waiting registration: settled by the next 'registration' or 'registrationError' event. */
let nativeWaiting = null;
let nativeListening = false;

function nativeRegister() {
    if (nativeToken) return nativeToken;
    const push = pushPlugin();
    if (!nativeListening) {
        nativeListening = true;
        // The system may hand out a new token while the app runs; the next push_subscribe then carries it
        push.addListener('registration', (t) => {
            nativeToken = Promise.resolve(t.value);
            if (nativeWaiting) nativeWaiting.resolve(t.value);
            nativeWaiting = null;
        });
        push.addListener('registrationError', (e) => {
            if (nativeWaiting) nativeWaiting.reject(new Error(e.error || 'push registration failed'));
            nativeWaiting = null;
        });
    }
    let entry;
    const waiting = new Promise((resolve, reject) => { entry = { resolve, reject }; });
    nativeWaiting = entry;
    nativeToken = waiting;
    const fail = (e) => {
        if (nativeWaiting !== entry) return;
        nativeWaiting = null;
        entry.reject(e);
    };
    push.register().catch(fail);
    setTimeout(() => fail(new Error('push registration timed out')), 20000);
    waiting.catch(() => { if (nativeToken === waiting) nativeToken = null; });
    return waiting;
}

/**
 * Registers this device for push after permission was granted; returns what goes into the 'push_subscribe' frame.
 * Web Push: the browser subscription (endpoint and keys), needs the backends' VAPID key.
 * Apps: { channel: 'apns' | 'fcm', token, app }.
 * @param {string} vapidKey
 */
export async function pushSubscription(vapidKey) {
    const channel = pushChannel();
    if (channel === 'web') {
        if (!vapidKey) return null;
        const reg = await navigator.serviceWorker.register('sw.js');
        await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(vapidKey) });
        return sub.toJSON();
    }
    if (channel === 'apns' || channel === 'fcm') {
        const token = await nativeRegister();
        const app = plugin('App');
        const info = app ? await app.getInfo().catch(() => null) : null;
        return { channel, token, app: info ? info.id : '' };
    }
    return null;
}

/**
 * Tapping a notification: `open(url)` with its relative link (e.g. /?chat=cloud). Web: message of the service worker;
 * apps: the push plugin.
 * @param {(url: string) => void} open
 */
export function onNotificationOpen(open) {
    if (isNative) {
        const push = pushPlugin();
        if (push) push.addListener('pushNotificationActionPerformed', (a) => {
            const data = (a && a.notification && a.notification.data) || {};
            if (data.url) open(String(data.url));
        });
        return;
    }
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', (ev) => {
            if (ev.data && ev.data.type === 'open') open(ev.data.url);
        });
    }
}

/** The apps' own plugin (mobile/plugin/): Keychain/Keystore, the icon badge and the screen that stays on. */
const ownPlugin = () => plugin('OpenFolk');

let lastBadge = -1;

/** Number on the app icon (unread chats); 0 removes it. Not every platform has one (Android: launcher decides). */
export function setBadge(count) {
    if (count === lastBadge) return;
    lastBadge = count;
    const own = ownPlugin();
    if (own) {
        own.setBadge({ count }).catch(() => undefined);
        return;
    }
    const nav = /** @type {any} */ (navigator);
    if (typeof nav.setAppBadge !== 'function') return;
    (count ? nav.setAppBadge(count) : nav.clearAppBadge()).catch(() => undefined);
}

// ================================================================ Screen stays on

/** Who needs the screen on right now ('recording', 'talk'): when it goes off, phones take the microphone from the app. */
const screenHolders = new Set();
/** The browser's wake lock, and whether one is being asked for. */
let screenLock = /** @type {any} */ (null);
let screenAsking = false;

/**
 * Keeps the screen on while at least one holder needs it: the apps through their own plugin, everything else through
 * the browser's wake lock, where there is one.
 * @param {string} who @param {boolean} on
 */
export function keepScreenOn(who, on) {
    const before = screenHolders.size > 0;
    if (on) screenHolders.add(who); else screenHolders.delete(who);
    const now = screenHolders.size > 0;
    const own = ownPlugin();
    if (own) {
        if (now !== before) own.keepScreenOn({ on: now }).catch(() => undefined);
        return;
    }
    if (now) void lockScreenOn();
    else if (screenLock) {
        screenLock.release().catch(() => undefined);
        screenLock = null;
    }
}

async function lockScreenOn() {
    const wakeLock = /** @type {any} */ (navigator).wakeLock;
    if (!wakeLock || screenLock || screenAsking || document.hidden) return;
    screenAsking = true;
    try {
        const lock = await wakeLock.request('screen');
        // no longer needed by the time it came
        if (!screenHolders.size) { lock.release().catch(() => undefined); return; }
        screenLock = lock;
        lock.addEventListener('release', () => { if (screenLock === lock) screenLock = null; });
    } catch { /* refused, e.g. to save power: the screen goes off as usual */ } finally { screenAsking = false; }
}

// The app keeps its setting when the page loads anew, the recording it was for is gone then
void ownPlugin()?.keepScreenOn?.({ on: false })?.catch(() => undefined);
// The browser drops the lock when the page hides
document.addEventListener('visibilitychange', () => { if (!document.hidden && screenHolders.size && !ownPlugin()) void lockScreenOn(); });

// ================================================================ Secure storage

/**
 * The apps keep the end-to-end key in the iOS Keychain or the Android Keystore, because the system may clear a web
 * view's storage when space runs low. Null in the browser: there e2e.js keeps a non-extractable key in IndexedDB.
 */
export const secureStore = (() => {
    const own = ownPlugin();
    if (!own) return null;
    return {
        /** @param {string} key */
        async get(key) {
            try { return (await own.secureGet({ key })).value || ''; } catch { return ''; }
        },
        /** @param {string} key @param {string} value ('' removes it) */
        async set(key, value) {
            if (value) await own.secureSet({ key, value });
            else await own.secureRemove({ key }).catch(() => undefined);
        },
    };
})();

// ================================================================ Files

// ================================================================ Browser extension

/** Chrome's extension API, only on the extension's own pages. */
const chromeApi = inExtension ? /** @type {any} */ (window).chrome : null;
/** Where extension/background.js leaves what was sent from a page's context menu until the web app takes it. */
const SHARE_KEY = 'openfolk-share';

/** A file the background script kept as Base64, back as a File for addFiles. */
function shareFile(f) {
    const bytes = Uint8Array.from(atob(String(f.data || '')), (c) => c.charCodeAt(0));
    return new File([bytes], String(f.name || 'file'), { type: String(f.type || 'application/octet-stream') });
}

/**
 * The extension's bridge to the browser it runs in; null everywhere else. Only what the extension's permissions allow
 * (extension/manifest.json): the tab the user invoked it on (activeTab), its side panel and storage. Driving the
 * user's Chrome is not done here but by the backend on the same computer (local/src/user-chrome.ts).
 */
export const extension = chromeApi ? {
    /**
     * The active tab of the window: its address and title only while the extension may see it (the user clicked its
     * icon, its shortcut or its context menu on that tab); else the address is ''.
     * @returns {Promise<{ id: number, url: string, title: string } | null>}
     */
    async activeTab() {
        try {
            const [tab] = await chromeApi.tabs.query({ active: true, lastFocusedWindow: true });
            return tab ? { id: tab.id, url: tab.url || '', title: tab.title || '' } : null;
        } catch { return null; }
    },
    /**
     * The readable text of the active tab, once, under activeTab; null when the extension may not see the tab.
     * @returns {Promise<{ url: string, title: string, text: string } | null>}
     */
    async readPage() {
        const tab = await this.activeTab();
        if (!tab || !tab.url) return null;
        try {
            const [r] = await chromeApi.scripting.executeScript({
                target: { tabId: tab.id },
                func: () => ({ url: location.href, title: document.title, text: (document.body?.innerText || '').slice(0, 200000) }),
            });
            return r?.result || null;
        } catch { return null; }
    },
    /**
     * What the context menu sent (a page, a selection, a link, an image), taken once: text and files.
     * @returns {Promise<{ text: string, files: File[] } | null>}
     */
    async takeShare() {
        try {
            const got = await chromeApi.storage.session.get(SHARE_KEY);
            const s = got && got[SHARE_KEY];
            if (!s) return null;
            await chromeApi.storage.session.remove(SHARE_KEY);
            return { text: String(s.text || ''), files: Array.isArray(s.files) ? s.files.map(shareFile) : [] };
        } catch { return null; }
    },
    /** @param {() => void} cb called when the context menu left something new */
    onShare(cb) {
        chromeApi.storage.onChanged.addListener((changes, area) => { if (area === 'session' && changes[SHARE_KEY]?.newValue) cb(); });
    },
    /** @param {() => void} cb called when the active tab changes or navigates */
    onTabChange(cb) {
        chromeApi.tabs.onActivated.addListener(() => cb());
        chromeApi.tabs.onUpdated.addListener((_id, info) => { if (info.url || info.title || info.status === 'complete') cb(); });
    },
    /** Opens Chrome's page with the switch for remote debugging (the user turns it on there, nobody else can). */
    openDebugSwitch() {
        void Promise.resolve(chromeApi.tabs.create({ url: 'chrome://inspect/#remote-debugging' })).catch(() => undefined);
    },
} : null;

/**
 * Hands a file to the user: download in the browser, the share sheet in the apps (save to Files, send, open in …).
 * @param {{ name: string, mime: string, data: string }} f data as Base64
 */
export async function saveFile(f) {
    const fs = plugin('Filesystem');
    const share = plugin('Share');
    if (fs && share) {
        const name = f.name.replace(/[\\/:*?"<>|]+/g, '_') || 'file';
        const { uri } = await fs.writeFile({ path: name, data: f.data, directory: 'CACHE' });
        await share.share({ title: name, files: [uri] });
        return;
    }
    const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: f.mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Whether a PDF shows in a frame of the page: Android's WebView has no PDF viewer, there the file goes to another app. */
export const canShowPdf = platformKind !== 'android';

/** Whether this device can hand a file to other apps: the apps' share sheet, or the browser's (Web Share). */
export function canShareFiles() {
    return Boolean(plugin('Filesystem') && plugin('Share')) || typeof navigator.share === 'function';
}

/**
 * Hands a file ({ name, mime, data } in Base64) to the share sheet (wish of the user, 2026-12-16). In the apps saveFile
 * already shares; a browser that refuses the file (no Web Share for files, or the click is too long ago) saves it.
 */
export async function shareFileData(f) {
    if (plugin('Filesystem') && plugin('Share')) return saveFile(f);
    const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
    const file = new File([bytes], f.name || 'file', { type: f.mime || 'application/octet-stream' });
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: file.name });
            return;
        } catch (e) {
            if (/** @type {Error} */ (e)?.name === 'AbortError') return;
        }
    }
    return saveFile(f);
}
