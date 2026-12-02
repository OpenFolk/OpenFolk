// The desktop app's update flow (desktop/updater.js, guardQuit in desktop/backend.js) with stand-ins for Electron and
// electron-updater: "Later" installs nothing, not even on quit; "Restart now" shows the "Installing …" window and then
// runs the installer not silently; the download's percentage reaches the page, the taskbar and the dialog; the dialog
// comes to the front of a visible window and has no parent while the window is hidden; a quit that is called off takes
// the install back. No browser is needed here.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export default async function ({ check }) {
    // The runner starts its own time limit after this function first waits; the fake timers must not catch it
    await new Promise((resolve) => setImmediate(resolve));
    const require = createRequire(import.meta.url);
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-update-flow-'));

    let appHandlers = {};
    let dialogs = [];
    let answers = [];
    let windows = [];
    let calls = [];
    let handlers = {};
    let found = { isUpdateAvailable: true, updateInfo: { version: '0.9.9' } };
    const updater = {
        on: (event, fn) => { handlers[event] = fn; },
        autoDownload: false,
        autoInstallOnAppQuit: true,
        setFeedURL: () => undefined,
        checkForUpdates: async () => found,
        quitAndInstall: (...a) => { calls.push(['quitAndInstall', ...a]); },
    };
    /** The main window as updater.js sees it. */
    const mainWindow = (visible = true, minimized = false) => ({
        isDestroyed: () => false, isVisible: () => visible, isMinimized: () => minimized,
        show: () => calls.push(['show']), focus: () => calls.push(['focus']), setProgressBar: (v) => calls.push(['bar', v]),
    });
    class FakeWindow {
        constructor(o) { this.o = o; this.destroyed = false; windows.push(this); }
        setMenu() {}
        on() {}
        loadURL(url) { this.url = url; return Promise.resolve(); }
        isDestroyed() { return this.destroyed; }
        destroy() { this.destroyed = true; }
    }
    const load = Module._load;
    Module._load = function (request, ...rest) {
        if (request === 'electron') {
            return {
                app: { isPackaged: true, getVersion: () => '0.9.0', getPath: () => userData, on: (e, fn) => { (appHandlers[e] = appHandlers[e] || []).push(fn); }, quit: () => calls.push(['app.quit']) },
                dialog: { showMessageBox: async (...a) => { dialogs.push({ parent: a.length > 1 ? a[0] : undefined, ...a[a.length - 1] }); return { response: answers.length ? answers.shift() : 0 }; } },
                BrowserWindow: FakeWindow,
                nativeTheme: { shouldUseDarkColors: true },
            };
        }
        if (request === 'electron-updater') return { autoUpdater: updater };
        return load.call(this, request, ...rest);
    };
    // Timers: never run by themselves (the automatic checks)
    const real = { setTimeout: global.setTimeout, setInterval: global.setInterval };
    const fakeTimer = () => ({ unref: () => undefined });
    global.setTimeout = fakeTimer;
    global.setInterval = fakeTimer;
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { value: 'win32' });
    const noUpdate = process.env.OPENFOLK_NO_UPDATE;
    const portable = process.env.PORTABLE_EXECUTABLE_DIR;
    delete process.env.OPENFOLK_NO_UPDATE;
    delete process.env.PORTABLE_EXECUTABLE_DIR;

    const T = {
        checkUpdates: 'Check', updateNone: 'Latest {version}', updateDownloading: 'Loading {version}', updateDownloadingPercent: 'Loading {version} ({percent} %)',
        installingTitle: 'Installing {version}', installingTextAdmin: 'Wait <b>', updateReadyText: 'Ready', updateReadyTextAdmin: 'Ready (admin)',
    };
    /** A fresh updater.js with its own state. */
    const fresh = (win) => {
        appHandlers = {}; handlers = {}; calls = []; dialogs = []; answers = []; windows = [];
        updater.autoInstallOnAppQuit = true;
        const file = path.join(ROOT, 'desktop', 'updater.js');
        delete require.cache[file];
        const updates = require(file);
        const seen = { change: 0, progress: 0, quit: 0 };
        updates.startUpdates({
            t: (k) => T[k] ?? k, quit: () => { seen.quit++; }, window: () => win, auto: () => true, setAuto: () => undefined,
            onChange: () => { seen.change++; }, onProgress: () => { seen.progress++; },
        });
        const willQuit = () => (appHandlers['will-quit'] || []).forEach((fn) => fn());
        const menu = (label) => updates.updateMenuItems().find((i) => i.label === label);
        return { updates, seen, willQuit, menu };
    };
    try {
        // ---- "Later": nothing installs on quit, the next start asks again
        const win = mainWindow();
        let u = fresh(win);
        check('update flow: nothing installs on quit by itself', updater.autoInstallOnAppQuit === false);
        u.menu('Check').click();
        await flush();
        check('update flow: a found update: the box says it is downloading', dialogs.length === 1 && dialogs[0].detail === 'Loading 0.9.9', dialogs);

        // ---- the download's percentage: page and taskbar, not the menus
        const before = { ...u.seen };
        handlers['download-progress']({ percent: 41.7 });
        handlers['download-progress']({ percent: 41.9 });
        check('update flow: a whole percent more goes to the page only (once), not to the menus', u.seen.progress === before.progress + 1 && u.seen.change === before.change, u.seen);
        check('update flow: the state carries the percent and the taskbar button shows it', u.updates.updateState().percent === 41 && calls.some((c) => c[0] === 'bar' && c[1] === 0.41), calls);
        dialogs = [];
        u.menu('Check').click();
        await flush();
        check('update flow: "Check for updates" while it downloads names the percent', dialogs.length === 1 && dialogs[0].detail === 'Loading 0.9.9 (41 %)', dialogs);
        check('update flow: a check does not reset the percent', u.updates.updateState().percent === 41);

        // ---- the download is done: the dialog comes to the front of a visible window; "Later" installs nothing
        calls = [];
        dialogs = [];
        answers = [1];
        handlers['update-downloaded']({ version: '0.9.9' });
        await flush();
        check('update flow: the taskbar bar is gone once the download is done', calls.some((c) => c[0] === 'bar' && c[1] === -1), calls);
        check('update flow: the dialog: the visible window is shown and focused first and is its parent', dialogs.length === 1 && dialogs[0].parent === win
            && calls.findIndex((c) => c[0] === 'show') >= 0 && calls.findIndex((c) => c[0] === 'focus') >= 0, { dialogs: dialogs.length, calls });
        check('update flow: the dialog uses the administrator text on Windows', dialogs[0].detail === 'Ready (admin)');
        calls = [];
        u.willQuit();
        check('update flow: "Later", then quitting: nothing is installed', !calls.some((c) => c[0] === 'quitAndInstall') && windows.length === 0, calls);

        // ---- "Restart now": the small window, then the installer, not silent
        dialogs = [];
        answers = [0];
        handlers['update-downloaded']({ version: '0.9.10' });
        await flush();
        check('update flow: "Restart now" quits the app and shows the "Installing …" window', u.seen.quit === 1 && windows.length === 1
            && windows[0].url.includes(encodeURIComponent('Installing 0.9.10')) && windows[0].url.includes(encodeURIComponent('Wait &lt;b&gt;')), { quit: u.seen.quit, windows: windows.length, url: windows[0]?.url });
        check('update flow: the window is plain: no node integration, sandboxed', windows[0].o.webPreferences.nodeIntegration === false && windows[0].o.webPreferences.sandbox === true);
        calls = [];
        u.willQuit();
        check('update flow: after the quit the installer runs, not silently, and starts the app again', calls.length === 1 && calls[0].join() === 'quitAndInstall,false,true', calls);

        // ---- a hidden or minimized main window: the dialog has no parent and the window stays where it is
        for (const [hidden, label] of [[mainWindow(false), 'hidden'], [mainWindow(true, true), 'minimized']]) {
            u = fresh(hidden);
            answers = [1];
            handlers['update-downloaded']({ version: '0.9.9' });
            await flush();
            check(`update flow: ${label} window: the dialog has no parent and the window is not shown`, dialogs.length === 1 && dialogs[0].parent === undefined && !calls.some((c) => c[0] === 'show'), { dialogs, calls });
        }

        // ---- the quit after "Restart now" is called off: no install on a later quit, the window goes
        u = fresh(mainWindow());
        answers = [0];
        handlers['update-downloaded']({ version: '0.9.9' });
        await flush();
        check('update flow: restarting is known while the quit runs', u.updates.restarting() === true && windows.length === 1);
        u.updates.abortRestart();
        calls = [];
        u.willQuit();
        check('update flow: called off: the window is closed, a later quit installs nothing', u.updates.restarting() === false && windows[0].destroyed && !calls.some((c) => c[0] === 'quitAndInstall'), calls);
        answers = [0];
        u.updates.updateMenuItems()[0].click();
        check('update flow: the menu entry restarts again afterwards', u.updates.restarting() === true && windows.length === 2);

        // ---- guardQuit: "cancel" while waiting for the backend
        const backendFile = path.join(ROOT, 'desktop', 'backend.js');
        delete require.cache[backendFile];
        const { guardQuit } = require(backendFile);
        const timers = [];
        global.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return fakeTimer(); };
        const stops = [];
        const backend = {
            child: {}, cancelled: 0, killed: 0,
            stop: () => new Promise((resolve) => stops.push(resolve)),
            kill: () => { backend.killed++; return Promise.resolve(); },
            cancelStop: () => { backend.cancelled++; },
        };
        appHandlers = {};
        calls = [];
        let answer = 'wait';
        let aborted = 0;
        guardQuit(() => backend, async () => answer, () => { aborted++; });
        const beforeQuit = () => { const e = { prevented: false, preventDefault() { e.prevented = true; } }; appHandlers['before-quit'].forEach((fn) => fn(e)); return e; };
        check('update flow: guardQuit holds the quit back while the backend ends', beforeQuit().prevented && stops.length === 1);
        answer = 'cancel';
        await timers.pop().fn();
        check('update flow: "cancel": the backend is told to go on, the caller is told, the quit does not follow', backend.cancelled === 1 && aborted === 1 && !calls.some((c) => c[0] === 'app.quit'), { backend, aborted });
        stops[0]();
        await flush();
        check('update flow: the backend ending later does not finish the quit that was called off', !calls.some((c) => c[0] === 'app.quit'), calls);
        check('update flow: a new quit starts again', beforeQuit().prevented && stops.length === 2);
        answer = 'now';
        await timers.pop().fn();
        await flush();
        check('update flow: "now" kills the backend and the quit follows', backend.killed === 1 && calls.some((c) => c[0] === 'app.quit'), { killed: backend.killed, calls });
    } finally {
        Object.assign(global, real);
        Module._load = load;
        Object.defineProperty(process, 'platform', platform);
        if (noUpdate === undefined) delete process.env.OPENFOLK_NO_UPDATE; else process.env.OPENFOLK_NO_UPDATE = noUpdate;
        if (portable !== undefined) process.env.PORTABLE_EXECUTABLE_DIR = portable;
        fs.rmSync(userData, { recursive: true, force: true });
    }

    // ---- the texts: both languages, same keys, and no longer "installed on quit"
    const main = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const keys = ['updateReadyText', 'updateReadyTextAdmin', 'updateReadyTextQuit', 'installingTextAdmin', 'updateDownloadingPercent', 'installingTitle', 'installingText', 'quitCancel', 'quitWaitUpdateText'];
    check('update flow: the new texts exist in English and German', keys.every((k) => (main.match(new RegExp(`^\\s{8}${k}: `, 'gm')) || []).length === 2));
    // Only macOS's text (updateReadyTextQuit) still says so: Squirrel.Mac installs on quit
    const quitInstalls = main.split('\n').filter((l) => /installed the next time you quit|beim nächsten Beenden installiert/.test(l));
    check('update flow: only the macOS text says that quitting installs', quitInstalls.length === 2 && quitInstalls.every((l) => /^\s{8}updateReadyTextQuit: /.test(l)), quitInstalls);
    const updaterSource = fs.readFileSync(path.join(ROOT, 'desktop', 'updater.js'), 'utf8');
    check('update flow: install on quit on macOS only', /const INSTALL_ON_QUIT = process\.platform === 'darwin';/.test(updaterSource) && /autoInstallOnAppQuit = INSTALL_ON_QUIT;/.test(updaterSource));
    check('update flow: German "asks whether to restart"', main.includes('Die App fragt, ob sie neu starten soll, sobald es fertig ist.'));
}
