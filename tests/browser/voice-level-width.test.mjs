// While recording a voice message the level fills the room between the time and the buttons, on a tablet as on the
// phone: as many bars as fit, not a fixed number that ends after a third of the composer.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader')],
        // test.local is no secure context: replace the microphone with a tone from the AudioContext
        before: () => {
            Object.defineProperty(window, 'isSecureContext', { get: () => true });
            Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
                const ctx = new AudioContext();
                const tone = ctx.createOscillator();
                const target = ctx.createMediaStreamDestination();
                tone.connect(target);
                tone.start();
                return target.stream;
            } } });
        },
    });
    const p = h.page;
    const filled = () => p.evaluate(() => {
        const z = document.querySelector('.pane:not([hidden]) [data-el=rec-level]');
        const bars = [...z.children];
        const box = z.getBoundingClientRect();
        const right = bars.length ? bars.at(-1).getBoundingClientRect().right : box.left;
        return { width: Math.round(box.width), gap: Math.round(box.right - right), bars: bars.length };
    });
    await h.openChat('PDF');
    for (const [name, width, height] of [['tablet', 1024, 768], ['phone', 390, 844]]) {
        await p.setViewportSize({ width, height });
        await h.wait(200);
        await p.locator('.pane:not([hidden]) [data-el=btn-mic]').click();
        await h.wait(700);
        const r = await filled();
        check(`${name}: the level reaches the end of its room`, r.width > 100 && r.gap <= 8, r);
        await p.locator('.pane:not([hidden]) [data-el=rec-discard]').click();
        await h.wait(200);
    }
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
