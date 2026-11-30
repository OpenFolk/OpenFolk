// With text in the field the microphone stays, even with dictation off: what is spoken goes into the field at the cursor
// (or at the end), as text, not as a voice message. An empty field keeps the voice message.
export default async function ({ start, check }) {
    // with a mouse: a touch screen hides the microphone once there is text (phone-head.test.mjs)
    const h = await start({
        context: { isMobile: false, hasTouch: false },
        // test.local is no secure context: replace the microphone with a silent tone from the AudioContext
        before: () => {
            localStorage.removeItem('openfolk-dictation');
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
    const shown = (name) => p.evaluate((name) => !document.querySelector(`.pane:not([hidden]) [data-el=${name}]`).hidden, name);
    await h.openChat('PDF');
    check('empty field: the microphone records a voice message', await shown('btn-mic') && !(await shown('btn-send')));

    await p.fill('[data-el=text]', 'Look at  please');
    await p.evaluate(() => { const f = document.querySelector('.pane:not([hidden]) [data-el=text]'); f.focus(); f.setSelectionRange(8, 8); });
    check('with text: send and the microphone', await shown('btn-mic') && await shown('btn-send'));
    await p.click('[data-el=btn-mic]');
    await h.wait(900);
    check('it dictates: the field stays usable, the checkmark instead of send', await shown('text') && await shown('rec-done') && !(await shown('rec-send')));
    await p.click('[data-el=rec-done]');
    await h.wait(600);
    const asked = h.sent.findLast((f) => f.type === 'transcribe');
    check('the machine is asked for the text alone, no voice message', asked && !h.sent.some((f) => f.type === 'send'), asked);
    await h.push({ type: 'transcribed', machine: 'desk', id: asked.id, ok: true, text: 'the chart' });
    await h.wait(200);
    check('the text goes in at the cursor', (await p.inputValue('[data-el=text]')) === 'Look at the chart please', await p.inputValue('[data-el=text]'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
