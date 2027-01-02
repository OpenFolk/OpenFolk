// "Pause music while I speak": the web app tells the desktop app when a recording or the voice conversation starts and
// ends, and desktop/media.js holds one run of media.ps1 for that long, also when the page goes away in between.
import path from 'node:path';
import { EventEmitter } from 'node:events';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const MEDIA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'desktop', 'media.js');

function fakes(bridge) {
    window.__music = [];
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 OpenFolk/1.2.0 Electron/44' });
    /** @type {any} */ (window).openfolkDesktop = bridge ? { pauseMusic: async (on) => { window.__music.push(on); } } : {};
    Object.defineProperty(window, 'isSecureContext', { get: () => true });
    Object.defineProperty(navigator, 'mediaDevices', { value: { enumerateDevices: async () => [], getUserMedia: async () => {
        const ctx = new AudioContext();
        const tone = ctx.createOscillator();
        const target = ctx.createMediaStreamDestination();
        tone.connect(target);
        tone.start();
        return target.stream;
    } } });
}

/** media.js with stand-ins for Electron and the PowerShell run. */
function loadMedia(runs) {
    const load = Module._load;
    Module._load = function (request, ...rest) {
        if (request === 'electron') return { app: { isPackaged: false } };
        if (request === 'node:child_process') {
            return { spawn: () => {
                const run = Object.assign(new EventEmitter(), { ended: false, kill: () => undefined, stdin: Object.assign(new EventEmitter(), { end: () => { run.ended = true; } }) });
                runs.push(run);
                return run;
            } };
        }
        return load.call(this, request, ...rest);
    };
    const require = createRequire(import.meta.url);
    // the tests of the desktop app's main process loaded it before, with their own stand-ins
    delete require.cache[MEDIA];
    try { return require(MEDIA); } finally { Module._load = load; }
}

export default async function ({ start, check }) {
    const h = await start({ before: `(${fakes})(true)` });
    const p = h.page;
    const music = () => p.evaluate(() => window.__music.join());
    const setting = (on) => p.evaluate((v) => { const box = /** @type {HTMLInputElement} */ (document.getElementById('settings-pause-music')); box.checked = v; box.dispatchEvent(new Event('change')); }, on);
    const record = async (end) => {
        await p.click('[data-el=btn-mic]');
        await h.wait(400);
        const during = await music();
        await p.click(end);
        await h.wait(300);
        return during;
    };
    await h.openChat('PDF');
    await record('[data-el=rec-discard]');
    check('off by default: the music plays on', await music() === '', await music());
    await setting(true);
    const during = await record('[data-el=rec-discard]');
    check('switched on: paused while recording', during === 'true', during);
    check('discarded: goes on', await music() === 'true,false', await music());
    await record('[data-el=rec-send]');
    check('sent: goes on', await music() === 'true,false,true,false', await music());
    // the voice conversation holds it across its recordings
    await p.evaluate(async () => {
        window.__music = [];
        const { quietMusic } = await import('./js/voice.js');
        quietMusic('talk', true);
        quietMusic('recording', true);
        quietMusic('recording', false);
    });
    check('voice conversation: quiet between its recordings', await music() === 'true', await music());
    // switched off meanwhile: what was paused still goes on
    await setting(false);
    await p.evaluate(async () => (await import('./js/voice.js')).quietMusic('talk', false));
    check('switched off meanwhile: goes on all the same', await music() === 'true,false', await music());
    await p.evaluate(async () => (await import('./js/settings.js')).openSettings?.());
    await h.wait(200);
    check('the switch is there in the desktop app', await p.evaluate(() => !document.getElementById('settings-pause-music-row').hidden));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    const without = await start({ before: `(${fakes})(false)` });
    await without.page.evaluate(async () => (await import('./js/settings.js')).openSettings?.());
    await without.wait(200);
    check('no switch where the app cannot pause', await without.page.evaluate(() => document.getElementById('settings-pause-music-row').hidden));
    await without.close();

    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    try {
        const runs = [];
        const { pauseMusic } = loadMedia(runs);
        const page = new EventEmitter();
        pauseMusic(page, true);
        pauseMusic(page, true);
        check('main: one run per window', runs.length === 1 && !runs[0].ended, runs.length);
        pauseMusic(page, false);
        check('main: the end of the recording ends its input', runs[0].ended);
        pauseMusic(page, true);
        page.emit('did-navigate');
        check('main: a page that loads anew lets the music go on', runs.length === 2 && runs[1].ended);
        pauseMusic(page, false);
        check('main: nothing paused, nothing to do', runs.length === 2);
    } finally {
        Object.defineProperty(process, 'platform', platform);
    }
}
