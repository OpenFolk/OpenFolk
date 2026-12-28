// Which microphone records (#129), set per device under Setup › Voice: the names only once the microphone was allowed, the
// choice goes into every recording as a wish, so an unplugged one falls back to the system's default.
export default async function ({ start, check }) {
    const h = await start({
        context: { isMobile: false, hasTouch: false },
        before: () => {
            Object.defineProperty(window, 'isSecureContext', { get: () => true });
            const w = /** @type {any} */ (window);
            w.asked = [];
            w.allowed = false;
            w.plugged = [['default', 'Default - Desk mic'], ['d1', 'Desk mic'], ['h1', 'Headset']];
            const media = new EventTarget();
            Object.assign(media, {
                getUserMedia: async (c) => {
                    w.asked.push(c.audio);
                    w.allowed = true;
                    return new AudioContext().createMediaStreamDestination().stream;
                },
                enumerateDevices: async () => [{ kind: 'videoinput', deviceId: 'c1', label: 'Camera' },
                    ...w.plugged.map(([deviceId, label]) => ({ kind: 'audioinput', deviceId: w.allowed ? deviceId : '', label: w.allowed ? label : '' }))],
            });
            Object.defineProperty(navigator, 'mediaDevices', { value: media });
        },
    });
    const p = h.page;
    const options = () => p.locator('#settings-microphone option').allTextContents();
    const record = async () => {
        await p.evaluate(() => { document.querySelector('[data-el=btn-mic]').click(); });
        await h.wait(300);
        await p.evaluate(() => { document.querySelector('[data-el=rec-discard], [data-el=rec-cancel]')?.click(); });
        return p.evaluate(() => /** @type {any} */ (window).asked.at(-1));
    };
    await p.evaluate(() => openVoiceSettings());
    await h.wait(300);
    check('before the first use: the default, and an entry that asks for the names', (await options()).join('|') === 'System default|Show the microphones …', await options());
    await p.selectOption('#settings-microphone', 'ask');
    await h.wait(300);
    check('asked: the microphones by name, the camera and the doubled default left out', (await options()).join('|') === 'System default|Desk mic|Headset', await options());
    check('… nothing chosen yet', (await p.inputValue('#settings-microphone')) === '');
    await p.selectOption('#settings-microphone', 'h1');
    await p.evaluate(() => openChat('pdf'));
    await h.wait(300);
    const c = await record();
    check('a recording asks for the chosen one, as a wish', JSON.stringify(c?.deviceId) === '{"ideal":"h1"}' && c.echoCancellation === true, c);

    await p.evaluate(() => openVoiceSettings());
    await h.wait(300);
    await p.evaluate(() => { /** @type {any} */ (window).plugged.pop(); navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
    await h.wait(300);
    check('unplugged: stays chosen and says so', (await p.locator('#settings-microphone option:checked').textContent()) === 'Headset (not connected)', await options());
    await p.selectOption('#settings-microphone', '');
    check('back to the default: no device asked for', await p.evaluate(() => localStorage.getItem('openfolk-microphone') || '') === '');
    check('no errors', h.errors.length === 0, h.errors);
}
