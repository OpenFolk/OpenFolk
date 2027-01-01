// The screen stays on while a voice message or a dictation records: a phone that switches it off takes the microphone
// away. The browser through its wake lock (dropped whenever the page hides), the mobile apps through their own plugin.
function fakes(native) {
    window.__locks = 0;
    window.__screen = [];
    Object.defineProperty(window, 'isSecureContext', { get: () => true });
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
        const ctx = new AudioContext();
        const tone = ctx.createOscillator();
        const target = ctx.createMediaStreamDestination();
        tone.connect(target);
        tone.start();
        return target.stream;
    } } });
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
        const lock = new EventTarget();
        window.__locks++;
        let held = true;
        /** @type {any} */ (lock).release = async () => { if (!held) return; held = false; window.__locks--; lock.dispatchEvent(new Event('release')); };
        window.__lock = lock;
        await new Promise((r) => setTimeout(r, 20));
        return lock;
    } } });
    window.__hide = (hidden) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
        if (hidden && window.__lock) window.__lock.release();
        document.dispatchEvent(new Event('visibilitychange'));
    };
    if (!native) return;
    const own = {
        secureGet: async () => ({ value: '' }), secureSet: async () => {}, secureRemove: async () => {}, setBadge: async () => {},
        keepScreenOn: async ({ on }) => { window.__screen.push(on); },
    };
    localStorage.setItem('openfolk-relay', 'https://test.local');
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n === 'OpenFolk', registerPlugin: () => own };
}

export default async function ({ start, check }) {
    const h = await start({ before: `(${fakes})(false)` });
    const p = h.page;
    const locks = () => p.evaluate(() => window.__locks);
    await h.openChat('PDF');
    check('no lock without a recording', await locks() === 0);
    await p.click('[data-el=btn-mic]');
    await h.wait(400);
    check('recording: the screen is kept on', await locks() === 1, await locks());
    await p.evaluate(() => window.__hide(true));
    check('hidden: the browser drops the lock', await locks() === 0);
    await p.evaluate(() => window.__hide(false));
    await h.wait(100);
    check('back while recording: kept on again', await locks() === 1, await locks());
    await p.click('[data-el=rec-pause]');
    await h.wait(100);
    check('paused: may go off', await locks() === 0, await locks());
    await p.click('[data-el=rec-pause]');
    await h.wait(100);
    check('resumed: kept on', await locks() === 1, await locks());
    await p.click('[data-el=rec-send]');
    await h.wait(300);
    check('sent: may go off', await locks() === 0, await locks());
    await p.evaluate(() => { window.__hide(true); window.__hide(false); });
    await h.wait(100);
    check('back without a recording: no lock', await locks() === 0);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    const app = await start({ before: `(${fakes})(true)` });
    const screen = () => app.page.evaluate(() => window.__screen.join());
    await app.openChat('PDF');
    check('app: a fresh page lets the screen go off', await screen() === 'false', await screen());
    await app.page.click('[data-el=btn-mic]');
    await app.wait(400);
    check('app: the plugin keeps the screen on', await screen() === 'false,true', await screen());
    await app.page.click('[data-el=rec-discard]');
    await app.wait(200);
    check('app: discarded, may go off', await screen() === 'false,true,false', await screen());
    check('app: the browser lock is not used', await app.page.evaluate(() => window.__locks) === 0);
    check('app: no errors', app.errors.length === 0, app.errors);
}
