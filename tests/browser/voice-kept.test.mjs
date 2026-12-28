// A voice message that ends without the send button or the bin is not lost (kept-recordings.js): the chat closes, the
// system takes the microphone or the page reloads, and the recording waits in its chat to be sent or discarded. A swipe
// does not close the chat while recording.
export default async function ({ start, check }) {
    const h = await start({
        // test.local is no secure context: replace the microphone with a silent tone from the AudioContext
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
    const open = () => p.evaluate(() => document.getElementById('app').classList.contains('chat-open'));
    const waiting = () => p.locator('[data-el=kept] .kept-recording').count();
    const recording = () => p.evaluate(() => !!window.rec.recorder);
    const stored = () => p.evaluate(() => new Promise((resolve, reject) => {
        const r = indexedDB.open('openfolk-recordings', 1);
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
            const tx = r.result.transaction(['recordings', 'chunks']);
            const a = tx.objectStore('recordings').count();
            const b = tx.objectStore('chunks').count();
            tx.oncomplete = () => { r.result.close(); resolve({ recordings: a.result, chunks: b.result }); };
        };
    }));
    const record = async (ms) => { await p.click('[data-el=btn-mic]'); await h.wait(ms); };
    const voices = () => h.sent.filter((f) => f.type === 'send');

    await h.openChat('PDF');
    await record(1600);
    await h.swipe(80, 450, 330, 460, 12, 40);
    check('a swipe while recording leaves the chat open', await open() && await recording());
    await p.click('[data-el=btn-back]');
    await h.wait(400);
    check('back closes the chat and ends the recording', !(await open()) && !(await recording()));
    check('it says that the recording is still there', (await p.textContent('body')).includes('it waits in the chat'));
    await h.openChat('PDF');
    check('the chat offers the recording', await waiting() === 1);

    // listening to it, then sending it: gone from the device once the machine stored the message
    await p.click('.kept-recording .voice-button');
    await h.wait(200);
    check('it can be listened to', await p.evaluate(() => !!(/** @type {any} */ (document.querySelector('.kept-recording .voice-player')).audio)));
    await p.click('.kept-send');
    await h.wait(400);
    const sent = voices().at(-1);
    check('it goes out as a voice message of its chat', sent?.chatId === 'pdf' && sent.attachments[0].type.startsWith('audio/') && sent.attachments[0].data.length > 0 && sent.attachments[0].durationMs > 1000, sent && { chat: sent.chatId, ms: sent.attachments[0]?.durationMs });
    check('no longer offered', await waiting() === 0);
    check('on the device until the machine has it', (await stored()).recordings === 1, await stored());
    await h.push({ type: 'user', machine: 'desk', chatId: 'pdf', entry: { id: 'v1', cid: sent?.cid, role: 'user', from: 'me', voice: true, text: 'Hello', ts: new Date().toISOString() } });
    await h.wait(400);
    let left = await stored();
    check('then nothing of it stays', left.recordings === 0 && left.chunks === 0, left);

    // the bin discards for good
    await record(1300);
    await p.click('[data-el=rec-discard]');
    await h.wait(400);
    left = await stored();
    check('the bin leaves nothing', await waiting() === 0 && left.recordings === 0 && left.chunks === 0, left);

    // the system silences the microphone, then takes it
    await record(1200);
    await p.evaluate(() => {
        const track = window.rec.stream.getAudioTracks()[0];
        Object.defineProperty(track, 'muted', { value: true });
        track.dispatchEvent(new Event('mute'));
    });
    await h.wait(1200);
    check('silenced by the system: paused', await p.evaluate(() => !!window.rec.pausedSince && document.querySelector('[data-el=rec-dot]').classList.contains('paused')));
    await p.click('[data-el=rec-pause]');
    check('and goes on with a tap', await p.evaluate(() => !window.rec.pausedSince));
    // stop() on the tracks ends the recorder by itself, as an unplugged microphone does
    await p.evaluate(() => window.rec.stream.getTracks().forEach((x) => x.stop()));
    await h.wait(600);
    check('the microphone taken away: the recording waits in the chat', !(await recording()) && await waiting() === 1);
    await p.click('.kept-discard');
    await h.wait(300);
    left = await stored();
    check('discarded there, nothing stays', await waiting() === 0 && left.chunks === 0, left);

    // the page goes away in the middle of a recording
    await record(2600);
    const before = voices().length;
    await p.reload();
    await h.wait(6000);
    if (!(await open())) await h.openChat('PDF');
    check('after a reload the chat offers what was recorded', await waiting() === 1, await stored());
    await p.click('.kept-send');
    await h.wait(400);
    check('and it can be sent', voices().length === before + 1 && voices().at(-1).attachments[0].data.length > 0);
    check('no errors', h.errors.length === 0, h.errors);
}
