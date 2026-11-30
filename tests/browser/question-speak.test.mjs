// A bot's question with an own answer: the microphone next to the field records, the machine's transcript goes into
// the field (not into the composer, not out as a voice message), and "Answer" sends it.
export default async function ({ start, check }) {
    const h = await start({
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
    await h.openChat('PDF');
    const chatId = await p.evaluate(() => window.activePane().chatId);
    await h.push({ type: 'approval', machine: 'desk', approval: {
        id: 'q1', chatId, botId: chatId, kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: new Date().toISOString(),
        questions: [{ question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Red', description: '' }, { label: 'Blue', description: '' }] }],
    } });
    await h.wait(300);
    const mic = '.approval[data-approval=q1] .free-mic';
    const field = '.approval[data-approval=q1] input.free';
    check('the own answer has a microphone next to it', await p.isVisible(mic) && (await p.getAttribute(mic, 'title')) === 'Speak the answer');
    await p.click(mic);
    await h.wait(900);
    check('it records: the microphone is marked, the composer shows the recording as dictation',
        await p.$eval(mic, (k) => k.classList.contains('on')) && await p.evaluate(() => !document.querySelector('.pane:not([hidden]) [data-el=recording]').hidden));
    await p.click(mic);
    await h.wait(600);
    const asked = h.sent.findLast((f) => f.type === 'transcribe');
    check('a second tap ends it: the machine is asked for the text, no voice message goes out',
        asked && !h.sent.some((f) => f.type === 'send') && !(await p.$eval(mic, (k) => k.classList.contains('on'))), asked);
    await h.push({ type: 'transcribed', machine: 'desk', id: asked.id, ok: true, text: 'dark green' });
    await h.wait(200);
    check('the text goes into the answer, not into the composer', (await p.inputValue(field)) === 'dark green' && (await p.inputValue('.pane:not([hidden]) [data-el=text]')) === '',
        [await p.inputValue(field), await p.inputValue('.pane:not([hidden]) [data-el=text]')]);
    await p.click('.approval[data-approval=q1] .actions .primary');
    await h.wait(200);
    const reply = h.sent.findLast((f) => f.type === 'approval_reply');
    check('"Answer" sends the spoken answer', reply && reply.id === 'q1' && reply.allow === true && reply.answers['Which colour?'] === 'dark green', reply);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
