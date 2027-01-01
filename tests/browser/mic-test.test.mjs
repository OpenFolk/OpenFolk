// The microphone test: a long press on the microphone offers it beside the voice conversation. It shows the level, judges
// the volume and shows what the machine understood; no message leaves. The microphone is a tone with a volume (talk.test.mjs).
import { bot, holdMic } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader')],
        before: () => {
            Object.defineProperty(window, 'isSecureContext', { get: () => true });
            window.__stopped = 0;
            Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
                const ctx = new AudioContext();
                const tone = ctx.createOscillator();
                const gain = ctx.createGain();
                gain.gain.value = window.__volume ?? 0;
                const target = ctx.createMediaStreamDestination();
                tone.connect(gain);
                gain.connect(target);
                tone.start();
                const track = target.stream.getAudioTracks()[0];
                const stop = track.stop.bind(track);
                track.stop = () => { window.__stopped++; stop(); };
                return target.stream;
            } } });
        },
    });
    const p = h.page;
    const text = (id) => p.evaluate((x) => document.getElementById(x).textContent, id);
    const shown = (name) => p.evaluate((x) => !document.querySelector(`[data-el=${x}]`).hidden, name);
    const transcribes = () => h.sent.filter((f) => f.type === 'transcribe');
    const answer = (more) => h.push({ type: 'transcribed', machine: 'desk', id: transcribes().at(-1).id, ...more });
    const volume = (v) => p.evaluate((x) => { window.__volume = x; }, v);

    await h.openChat('PDF');
    check('hidden until a long press', !(await shown('btn-mictest')));
    await holdMic(p);
    check('a long press offers both: conversation and test', await shown('btn-talk') && await shown('btn-mictest'));
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-composer.png` });

    await volume(0.4);
    await p.click('[data-el=btn-mictest]');
    await h.wait(1300);
    const live = await p.evaluate(() => { const l = document.getElementById('mictest-level'); return { level: l.style.getPropertyValue('--level'), loud: l.dataset.loud }; });
    check('the level is shown live', parseInt(live.level, 10) > 50 && live.loud === 'true', live);
    await p.click('#mictest-button');
    await h.wait(400);
    check('the recording goes to the machine for its text alone', transcribes().length === 1 && transcribes()[0].audio.type.startsWith('audio/') && !h.sent.some((f) => f.type === 'send'));
    check('the volume is judged at once, the microphone is off', (await text('mictest-text')).startsWith('Good volume') && await p.evaluate(() => window.__stopped > 0), await text('mictest-text'));
    await answer({ ok: true, text: 'Hello there.' });
    await h.wait(100);
    check('the bar stays at the volume the verdict names', (await text('mictest-text')).includes(`(${await text('mictest-percent')})`), await text('mictest-percent'));
    check('what was understood, with the recording', (await text('mictest-heard')).includes('Hello there.') && await p.evaluate(() => !!document.querySelector('#mictest-play .voice-player')), await text('mictest-heard'));
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-page.png` });

    await volume(0.04);
    await p.click('#mictest-button');
    await h.wait(1000);
    await p.click('#mictest-button');
    await h.wait(300);
    check('a quiet voice: too quiet', (await text('mictest-text')).startsWith('Too quiet'), await text('mictest-text'));
    await answer({ ok: false, message: 'Whisper is missing' });
    await h.wait(100);
    check('a failure is said', (await text('mictest-heard')) === 'Whisper is missing', await text('mictest-heard'));

    await volume(1);
    await p.click('#mictest-button');
    await h.wait(1000);
    await p.click('#mictest-button');
    await h.wait(300);
    check('at the limit: too loud', (await text('mictest-text')).startsWith('Too loud'), await text('mictest-text'));
    await answer({ ok: true, text: '' });
    await h.wait(100);

    await volume(0);
    await p.click('#mictest-button');
    await h.wait(900);
    const before = await p.evaluate(() => window.__stopped);
    await p.click('#mictest [data-page-back]');
    await h.wait(200);
    check('back: page gone, microphone off, nothing sent', await p.evaluate((n) => document.getElementById('mictest').hidden && window.__stopped > n, before) && transcribes().length === 3);
    // with a mouse: from the settings, without a chat; the machine of a bot that is awake transcribes
    await p.evaluate(() => document.getElementById('settings-mictest').click());
    await h.wait(900);
    await p.click('#mictest-button');
    await h.wait(300);
    check('from the settings: a bot\'s machine transcribes', transcribes().length === 4 && transcribes()[3].chatId === 'pdf', transcribes().length);
    check('silence: nothing was heard', (await text('mictest-text')).startsWith('Nothing was heard'), await text('mictest-text'));
    await p.keyboard.press('Escape');
    await h.wait(200);
    check('Escape closes it', await p.evaluate(() => document.getElementById('mictest').hidden));
    check('no message left', !h.sent.some((f) => f.type === 'send'));
}
