// "Pause music while I speak" (webapp/js/platform.js pauseMusic): one run of media.ps1 per window that records. Windows
// only: Linux and macOS have no such controls that work for every player without a further program or permission.
'use strict';

const { app } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

const script = () => path.join(app.isPackaged ? process.resourcesPath : __dirname, 'media.ps1');
const powershell = () => path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** webContents -> the run that paused the music for it */
const runs = new Map();
/** webContents whose end is watched already */
const watched = new WeakSet();

/** The end of its input lets the music go on; a run that hangs is ended. */
function resume(contents) {
    const child = runs.get(contents);
    if (!child) return;
    runs.delete(contents);
    child.stdin.end();
    setTimeout(() => child.kill(), 15_000).unref();
}

/** Pauses what plays (`on`) or lets it go on. @param {Electron.WebContents} contents the window that records */
function pauseMusic(contents, on) {
    if (process.platform !== 'win32') return;
    if (!on) return resume(contents);
    if (runs.has(contents)) return;
    if (!watched.has(contents)) {
        watched.add(contents);
        // The page is gone or loads anew, its recording with it, and nobody says "go on" any more
        for (const event of ['destroyed', 'render-process-gone', 'did-navigate']) contents.on(event, () => resume(contents));
    }
    const child = spawn(powershell(), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script()], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
    // Without PowerShell or the media controls the music plays on; the recording does not depend on it
    child.on('error', () => undefined);
    child.stdin.on('error', () => undefined);
    runs.set(contents, child);
}

module.exports = { pauseMusic };
