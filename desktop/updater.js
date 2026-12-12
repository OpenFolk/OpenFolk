// Updates of the desktop app from the GitHub releases (electron-updater, the latest*.yml files CI attaches): a check
// shortly after start and every six hours (unless switched off in the menu), the download in the background. Only
// "Restart now" (or the menu entry) installs; "Later" installs nothing, not even on quit, and the next start asks
// again (macOS excepted, see INSTALL_ON_QUIT). The install waits for guardQuit (backend.js) to let the backend end, so
// no working bot is cut off; a small window of the app says so meanwhile, then the installer shows its own. The feed comes through openfolk.app (update.php there), straight from GitHub when
// that does not answer. The first check of a UTC day says "X-OpenFolk-Active: <version>", which openfolk.app adds to a
// daily total per system, with "X-OpenFolk-New" on a profile's first count and "X-OpenFolk-Since" (the week of that
// first count) for new and returning installations; the menu switches that off (update-count.json in the profile).
'use strict';

const { app, dialog, BrowserWindow, nativeTheme } = require('electron');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const FIRST_CHECK = 30_000;
const EVERY = 6 * 60 * 60_000;
const FEED = { provider: 'generic', url: 'https://openfolk.app/update' };
const GITHUB = { provider: 'github', owner: 'OpenFolk', repo: 'OpenFolk' };
/** Switched on in the menu: the first check follows after a moment. */
const AFTER_SWITCH = 3_000;
/**
 * electron-updater hands a download to Squirrel.Mac only with autoInstallOnAppQuit; without it, quitAndInstall starts
 * that hand-over asynchronously in will-quit and the app is gone before it ends, so "Restart now" would install nothing.
 * On macOS the update therefore still installs on quit (silently, no administrator prompt); elsewhere "Later" means not
 * now (on quit Windows would ask for administrator rights, the .deb package pkexec for a password).
 */
const INSTALL_ON_QUIT = process.platform === 'darwin';

/** electron-updater's autoUpdater, or null where this build does not update itself. */
let updater = null;
/** Version downloaded and waiting for the install; '' while there is none. */
let ready = '';
let restartAfterQuit = false;
/** The small "Installing …" window from "Restart now" until the app has quit. */
let installWin = null;
let opts = { t: (k) => k, onChange: () => undefined, onProgress: () => undefined, quit: () => app.quit(), window: () => null, auto: () => true, setAuto: () => undefined };
/** The timers of the automatic checks; empty while they are off. */
let timers = [];
/**
 * Where the update stands, for the settings of the app's own page (updateState): checking, none (up to date), downloading
 * (`version`, `percent` of the download), ready (`version`, waits for the restart) or failed (`message`); idle before
 * the first check.
 * @type {{ phase: 'idle' | 'checking' | 'none' | 'downloading' | 'ready' | 'failed', version: string, message: string, percent: number }}
 */
let progress = { phase: 'idle', version: '', message: '', percent: 0 };
/** The download that runs: a check meanwhile (phase 'checking') must not lose its percentage. */
let download = { version: '', percent: 0 };

/** The progress bar of the taskbar button (the Dock on macOS) follows the download and is gone in every other state. */
function taskbar() {
    const w = opts.window();
    if (!w || w.isDestroyed()) return;
    const busy = progress.phase === 'downloading' || progress.phase === 'checking';
    w.setProgressBar(busy && download.percent > 0 ? download.percent / 100 : -1);
}

function setProgress(phase, version = '', message = '') {
    if (phase === 'downloading' && download.version !== version) download = { version, percent: 0 };
    else if (phase !== 'downloading' && phase !== 'checking') download = { version: '', percent: 0 };
    progress = { phase, version, message, percent: phase === 'downloading' ? download.percent : 0 };
    taskbar();
    opts.onChange();
}

/** electron-updater's download-progress: only a whole percent more is passed on, and only to the page and the taskbar. */
function setPercent(percent) {
    const whole = Math.max(0, Math.min(100, Math.floor(Number(percent) || 0)));
    if (progress.phase !== 'downloading' || whole === progress.percent) return;
    download.percent = whole;
    progress = { ...progress, percent: whole };
    taskbar();
    opts.onProgress();
}

/**
 * Squirrel.Mac installs only an app signed with a Developer ID; an unsigned or ad-hoc signed build would download
 * every update and then fail, so it does not check at all.
 */
function developerIdSigned() {
    // codesign -d writes its report to stderr, also when it succeeds; stdout stays empty
    const r = spawnSync('codesign', ['-dv', '--verbose=2', process.execPath], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return /Authority=Developer ID Application/.test(`${r.stdout || ''}${r.stderr || ''}`);
}

/** Not in development, not in tests (OPENFOLK_NO_UPDATE), not the portable Windows EXE, not an unsigned Mac app. */
function supported() {
    if (!app.isPackaged || process.env.OPENFOLK_NO_UPDATE || process.env.PORTABLE_EXECUTABLE_DIR) return false;
    if (process.platform === 'darwin') return developerIdSigned();
    if (process.platform === 'linux') return Boolean(process.env.APPIMAGE) || require('node:fs').existsSync('/opt/OpenFolk');
    return true;
}

const text = (key, version) => opts.t(key).replace('{version}', version || '');

const countFile = () => path.join(app.getPath('userData'), 'update-count.json');

/** { day: the UTC day last counted, off: counting switched off in the menu } */
function countState() {
    try {
        return JSON.parse(fs.readFileSync(countFile(), 'utf8'));
    } catch {
        return {};
    }
}

function saveCountState(state) {
    try {
        fs.writeFileSync(countFile(), JSON.stringify(state));
    } catch {
        // not counted again today at worst
    }
}

function setCounting(on) {
    saveCountState({ ...countState(), off: !on });
    opts.onChange();
}

/**
 * What went wrong, in one short line: electron-updater's messages carry the response headers (cookies included) and
 * the whole feed, which belong in no dialog.
 */
function reason(e) {
    const message = e instanceof Error ? e.message : String(e);
    const status = /(?:HttpError: |status(?:Code)?[ :=]+)(\d{3})\b/i.exec(message);
    if (status) return `HTTP ${status[1]}`;
    const line = message.split('\n').map((l) => l.trim()).find(Boolean) || '?';
    return line.length > 120 ? `${line.slice(0, 119)}…` : line;
}

/** Both sources failed; `feed` and `github` are their reasons. */
class CheckFailed extends Error {
    constructor(feed, github) {
        super(`openfolk.app: ${feed}; GitHub: ${github}`);
        this.feed = feed;
        this.github = github;
    }
}

/**
 * One check: openfolk.app first, with the active header on the first check of the day; GitHub when that fails.
 * Rejects only when both fail, with both reasons.
 */
async function check() {
    setProgress('checking');
    try {
        const result = await checkSources();
        // A download already done stays ready; otherwise the one found is on its way
        if (!ready) setProgress(result?.isUpdateAvailable ? 'downloading' : 'none', result?.isUpdateAvailable ? result.updateInfo.version : '');
        else setProgress('ready', ready);
        return result;
    } catch (e) {
        const both = e instanceof CheckFailed ? e : new CheckFailed(reason(e), reason(e));
        setProgress('failed', '', both.message);
        throw both;
    }
}

/** Monday (UTC) of the week of `day` (YYYY-MM-DD): the cohort an installation belongs to. */
function weekOf(day) {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
}

/**
 * The headers of a counted check: the version; on the very first count of this profile also "New"; and the week of
 * that first count, so openfolk.app can tell how many installations of a week are still in use (totals per week only,
 * no identifier). Installations counted before this existed have no week and send none.
 */
function countHeaders(state, today) {
    const headers = { 'X-OpenFolk-Active': app.getVersion() };
    if (!state.day) headers['X-OpenFolk-New'] = '1';
    const since = state.since || (state.day ? '' : weekOf(today));
    if (since) headers['X-OpenFolk-Since'] = since;
    return headers;
}

async function checkSources() {
    const today = new Date().toISOString().slice(0, 10);
    const state = countState();
    const count = !state.off && state.day !== today;
    const headers = count ? countHeaders(state, today) : null;
    updater.setFeedURL(FEED);
    updater.requestHeaders = headers;
    try {
        const result = await updater.checkForUpdates();
        if (count) saveCountState({ ...state, day: today, ...(headers['X-OpenFolk-Since'] ? { since: headers['X-OpenFolk-Since'] } : {}) });
        return result;
    } catch (first) {
        updater.requestHeaders = null;
        updater.setFeedURL(GITHUB);
        try {
            return await updater.checkForUpdates();
        } catch (second) {
            throw new CheckFailed(reason(first), reason(second));
        }
    } finally {
        updater.requestHeaders = null;
    }
}

/**
 * The window a dialog belongs to: the main window, brought to the front first, so the dialog does not end up behind
 * other windows. While it is hidden (closing only hides it) or minimized the dialog has no parent: it would be modal to
 * a window nobody can see, and the main window should not jump out of the tray on its own.
 */
function dialogParent() {
    const w = opts.window();
    if (!w || w.isDestroyed() || !w.isVisible() || w.isMinimized()) return undefined;
    w.show();
    w.focus();
    return w;
}

/** The "Update ready" dialog while it is open: the six-hourly checks and the menu must not stack a second one. */
let asking = false;

async function askRestart() {
    if (asking) return;
    asking = true;
    try {
        // The Windows installer is per machine and asks for administrator rights
        const key = process.platform === 'win32' ? 'updateReadyTextAdmin' : INSTALL_ON_QUIT ? 'updateReadyTextQuit' : 'updateReadyText';
        const { response } = await dialog.showMessageBox(dialogParent(), {
            type: 'info', title: 'OpenFolk', message: text('updateReadyTitle'), detail: text(key, ready),
            buttons: [text('updateRestart'), text('updateLater')], defaultId: 0, cancelId: 1,
        });
        if (response === 0) restart();
    } finally {
        asking = false;
    }
}

/** Quits like the user would (the backend ends first, bots finish), then installs and starts the new version. */
function restart() {
    if (!ready || restartAfterQuit) return;
    restartAfterQuit = true;
    showInstalling(ready);
    opts.quit();
}

/** The quit after "Restart now" was called off (guardQuit): no install on a later quit, the window goes. */
function abortRestart() {
    restartAfterQuit = false;
    closeInstalling();
}

const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The small window that says something is happening while the backend ends; the installer's own window follows it. */
function showInstalling(version) {
    closeInstalling();
    const [bg, fg, muted, track] = nativeTheme.shouldUseDarkColors ? ['#111b21', '#e9edef', '#aebac1', '#2a3942'] : ['#ffffff', '#111b21', '#54656f', '#e9edef'];
    installWin = new BrowserWindow({
        width: 440, height: 190, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
        title: 'OpenFolk', backgroundColor: bg, autoHideMenuBar: true,
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    installWin.setMenu(null);
    installWin.on('closed', () => { installWin = null; });
    const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>body{margin:0;padding:28px;font:14px system-ui,sans-serif;background:${bg};color:${fg}}h1{font-size:17px;margin:0 0 10px}p{margin:0 0 16px;color:${muted};line-height:1.4}
.bar{height:4px;background:${track};border-radius:2px;overflow:hidden}.bar i{display:block;width:35%;height:100%;background:#00a884;animation:go 1.4s ease-in-out infinite}
@keyframes go{from{margin-left:-35%}to{margin-left:100%}}</style>
<h1>${escapeHtml(text('installingTitle', version))}</h1><p>${escapeHtml(text(process.platform === 'win32' ? 'installingTextAdmin' : 'installingText'))}</p><div class="bar"><i></i></div>`;
    void installWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function closeInstalling() {
    if (installWin && !installWin.isDestroyed()) installWin.destroy();
    installWin = null;
}

/**
 * @param {{ t: (key: string) => string, onChange: () => void, onProgress: () => void, quit: () => void, window: () => Electron.BrowserWindow | null,
 *   auto: () => boolean, setAuto: (on: boolean) => void }} o
 *   auto: whether the automatic checks are switched on; setAuto: stores the choice of the menu entry
 */
function startUpdates(o) {
    opts = { ...opts, ...o };
    if (!supported()) return;
    ({ autoUpdater: updater } = require('electron-updater'));
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = INSTALL_ON_QUIT;
    updater.logger = null;
    // An automatic check stays quiet when it fails (offline, GitHub's rate limit); a check from the menu reports it.
    // A download that breaks off shows in the settings, the next check starts it again.
    updater.on('download-progress', (p) => setPercent(p?.percent));
    updater.on('error', (e) => { if (progress.phase === 'downloading') setProgress('failed', '', reason(e)); });
    // Asked once per version: a later check finds the same download again and stays quiet; the menu keeps the entry
    updater.on('update-downloaded', (info) => {
        const fresh = info.version !== ready;
        ready = info.version;
        setProgress('ready', ready);
        if (fresh) void askRestart();
    });
    schedule(FIRST_CHECK);
    // will-quit comes after guardQuit let the quit through, i.e. after the backend has ended
    app.on('will-quit', () => {
        // Not silent: the installer shows its own progress window (the app has already ended, nothing else is visible)
        if (restartAfterQuit && ready) updater.quitAndInstall(false, true);
    });
}

/** Starts or stops the automatic checks as the setting says; a check from the menu does not depend on them. */
function schedule(first) {
    for (const timer of timers) {
        clearTimeout(timer);
        clearInterval(timer);
    }
    timers = [];
    if (!updater || !opts.auto()) return;
    const quietCheck = () => check().catch(() => undefined);
    timers = [setTimeout(quietCheck, first), setInterval(quietCheck, EVERY)];
    for (const timer of timers) timer.unref();
}

/** The menu entry "Check for updates automatically" was switched: effective at once, no restart. */
function switchAuto(on) {
    opts.setAuto(on);
    schedule(AFTER_SWITCH);
    opts.onChange();
}

/** "Check for updates" in the menus: says what it found, unlike the automatic checks. */
async function checkNow() {
    const box = (detail, type = 'info') => dialog.showMessageBox(dialogParent(), { type, title: 'OpenFolk', message: text('checkUpdatesTitle'), detail });
    if (!updater) return box(text('updateNotHere', app.getVersion()));
    if (ready) return askRestart();
    try {
        const result = await check();
        if (ready) return askRestart();
        if (!result?.isUpdateAvailable) return box(text('updateNone', app.getVersion()));
        // A box does not update itself: the percentage is the one of the moment it opens
        const percent = progress.phase === 'downloading' ? progress.percent : 0;
        return box(text(percent ? 'updateDownloadingPercent' : 'updateDownloading', result.updateInfo.version).replace('{percent}', String(percent)));
    } catch (e) {
        const both = e instanceof CheckFailed ? e : new CheckFailed(reason(e), reason(e));
        return box(text('updateFailed').replace('{feed}', both.feed).replace('{github}', both.github), 'warning');
    }
}

/**
 * The update as the settings of the app's own page show it: whether this build updates itself, whether the automatic
 * checks are on (`forced`: switched off by OPENFOLK_NO_UPDATE), the running version (`current`) and where the update
 * stands (phase, the new `version`, the `percent` of a download, the reasons of a failed check in `message`);
 * `installOnQuit`: a downloaded update is installed on quit, too (macOS).
 */
function updateState() {
    return {
        supported: Boolean(updater), auto: Boolean(updater) && opts.auto(), forced: Boolean(process.env.OPENFOLK_NO_UPDATE),
        counting: Boolean(updater) && !countState().off, installOnQuit: INSTALL_ON_QUIT,
        current: app.getVersion(), ...(ready ? { phase: 'ready', version: ready, message: '', percent: 0 } : progress),
    };
}

/** "Check for updates" in the settings: no dialog, the page shows the state it gets back. */
async function checkFromApp() {
    if (updater && !ready && progress.phase !== 'checking') await check().catch(() => undefined);
    return updateState();
}

/** The switch for counting, in the settings' block "Privacy" only (no longer in the menus). */
function setCountingFromApp(on) {
    if (updater) setCounting(Boolean(on));
    return updateState();
}

/** The switch in the settings: like the menu entry. */
function setAutoFromApp(on) {
    if (updater && !process.env.OPENFOLK_NO_UPDATE) switchAuto(Boolean(on));
    return updateState();
}

/** The automatic checks as a menu entry: switched off by OPENFOLK_NO_UPDATE it is shown unchecked and disabled, saying so. */
function autoItem() {
    const forced = Boolean(process.env.OPENFOLK_NO_UPDATE);
    return { label: text(forced ? 'autoUpdateEnv' : 'autoUpdate'), type: 'checkbox', checked: Boolean(updater) && opts.auto(), enabled: Boolean(updater), click: (m) => switchAuto(m.checked) };
}

/** Menu entries: "Restart to update" once a version waits, always "Check for updates" and its automatic checks. */
function updateMenuItems() {
    return [
        ...(ready ? [{ label: text('updateReadyMenu', ready), click: restart }] : []),
        { label: text('checkUpdates'), click: () => void checkNow() },
        autoItem(),
    ];
}

module.exports = { startUpdates, updateMenuItems, updateState, checkFromApp, setAutoFromApp, setCountingFromApp, restartToUpdate: restart, restarting: () => restartAfterQuit, abortRestart };
