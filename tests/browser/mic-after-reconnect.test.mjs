// The microphone follows the send button: locked while no machine is connected, free again as soon as one is back,
// without typing first (it stayed locked after a reconnect).
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna')],
        before: () => {
            Object.defineProperty(window, 'isSecureContext', { get: () => true });
            Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => new MediaStream() } });
        },
    });
    const p = h.page;
    await h.openChat('Anna');
    await h.wait(300);
    const mic = () => p.$eval('.pane:not([hidden]) [data-el=btn-mic]', (b) => ({ hidden: b.hidden, disabled: b.disabled }));
    check('connected: the microphone is free', !(await mic()).hidden && !(await mic()).disabled, await mic());
    await h.push({ type: 'agents', online: [] });
    await h.wait(300);
    check('no machine: locked', (await mic()).disabled, await mic());
    await h.push({ type: 'agents', online: ['desk'] });
    await h.wait(300);
    check('the machine is back: free again without typing', !(await mic()).disabled, await mic());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
