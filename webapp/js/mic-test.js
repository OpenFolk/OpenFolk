/* OpenFolk web app: the microphone test. A page that shows how loud this device records, and what the speech
   recognition of a bot's machine makes of a sentence. It records by itself (no pane, no chat): the recording goes out as
   a dictation does, for its text alone, and reaches neither a bot nor the history. */
import { t } from './i18n.js';
import { el, state } from './core.js';
import { bot, machineOfChat, upper } from './e2e.js';
import { chosenMicrophone, levelMeter, localPlayer, microphone, rec, recordingMime, transcribeOnly } from './voice.js';
import { speechLevel } from './talk.js';
import { stopReadAloud } from './read-aloud.js';
import { keepScreenOn } from './platform.js';

/** Longest sentence of the test; after it the check starts by itself. */
const MAX_MS = 30_000;
/** Shorter than this there is nothing to recognize. */
const MIN_MS = 600;
/** Below this level (0..1, voice.js) it is noise; the loud end of the speech under QUIET is too quiet for a safe text. */
const NOISE = 0.05;
const QUIET = 0.2;
/** Share of the samples at the very limit from which the recording counts as distorted. */
const CLIPPED = 0.02;

// phase: off, asking (the browser asks for the microphone), listening, checking, done. run: counts every start and end,
// so an answer of an earlier one is dropped.
const test = {
    phase: 'off', run: 0, chatId: '', stream: /** @type {MediaStream | null} */ (null), recorder: /** @type {MediaRecorder | null} */ (null),
    meter: /** @type {any} */ (null), timer: 0, since: 0, levels: /** @type {number[]} */ ([]), clipped: 0, chunks: /** @type {Blob[]} */ ([]), shown: '',
};

/** The bot whose machine transcribes: the chat's, else the first one whose machine is awake. */
function chatForTest(chatId) {
    if (chatId && bot(chatId)) return chatId;
    const b = state.bots.find((x) => state.online.includes(machineOfChat(x.id) || ''));
    return b ? b.id : '';
}

/** @param {string | null} [chatId] */
export function openMicTest(chatId = null) {
    if (test.phase !== 'off' || rec.recorder) return;
    test.chatId = chatForTest(chatId);
    el.mictest.hidden = false;
    void listen();
}

export function closeMicTest() {
    release();
    test.run++;
    test.phase = 'off';
    el.mictest.hidden = true;
    // a recording being played ends with the page
    /** @type {any} */ (el.mictestPlay.firstElementChild)?.audio?.pause();
    el.mictestPlay.replaceChildren();
}

/** The microphone goes off; what was recorded stays in `chunks`. */
function release() {
    clearInterval(test.timer);
    keepScreenOn('mictest', false);
    if (test.recorder && test.recorder.state !== 'inactive') test.recorder.stop();
    test.stream?.getTracks().forEach((track) => track.stop());
    test.meter?.close();
    Object.assign(test, { stream: null, recorder: null, meter: null });
}

async function listen() {
    const run = ++test.run;
    /** @type {any} */ (el.mictestPlay.firstElementChild)?.audio?.pause();
    stopReadAloud();
    Object.assign(test, { levels: [], clipped: 0, chunks: [], shown: '' });
    el.mictestPlay.replaceChildren();
    el.mictestHeard.textContent = '';
    el.mictestMic.textContent = chosenMicrophone()?.label || '';
    show('asking', t('mictest.asking'));
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: microphone() });
    } catch (e) {
        if (run === test.run) show('done', t('voice.noMicrophone', { error: /** @type {Error} */ (e).message }));
        return;
    }
    if (run !== test.run) { stream.getTracks().forEach((track) => track.stop()); return; }
    const mime = recordingMime();
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
    const chunks = test.chunks;
    recorder.ondataavailable = (ev) => { if (ev.data?.size) chunks.push(ev.data); };
    // the name the system gives it: says at once when a headset records instead of the phone
    el.mictestMic.textContent = stream.getAudioTracks()[0]?.label || el.mictestMic.textContent;
    Object.assign(test, { stream, recorder, meter: levelMeter(stream), since: Date.now() });
    recorder.start(1000);
    keepScreenOn('mictest', true);
    show('listening', t('mictest.speak'));
    test.timer = setInterval(tick, 100);
}

function tick() {
    const m = test.meter?.read();
    if (m) {
        test.levels.push(m.level);
        if (m.peak >= 0.99) test.clipped++;
        drawLevel(m.level, speechLevel(test.levels));
    }
    if (Date.now() - test.since >= MAX_MS) void check();
}

/** The bar, and the mark from which the voice conversation takes it for speech; written only when it changed. */
function drawLevel(level, mark) {
    const percent = Math.round(level * 100);
    const key = `${percent} ${Math.round(mark * 100)}`;
    if (key === test.shown) return;
    test.shown = key;
    el.mictestLevel.style.setProperty('--level', `${percent}%`);
    el.mictestLevel.style.setProperty('--mark', `${Math.round(mark * 100)}%`);
    el.mictestLevel.dataset.loud = String(level > mark);
    el.mictestPercent.textContent = `${percent} %`;
}

/** How loud the sentence was: the loud end of what is no noise. @returns {{ percent: number, verdict: string }} */
function loudness() {
    const speech = test.levels.filter((v) => v > NOISE).sort((a, b) => a - b);
    const value = speech[Math.floor(speech.length * 0.9)] || 0;
    const percent = Math.round(value * 100);
    // a click or two (200 ms) is no speech
    if (speech.length < 3) return { percent, verdict: t('mictest.nothing') };
    if (test.clipped / test.levels.length > CLIPPED) return { percent, verdict: t('mictest.tooLoud', { percent }) };
    return { percent, verdict: t(value < QUIET ? 'mictest.tooQuiet' : 'mictest.good', { percent }) };
}

/** Ends the sentence: the verdict on the volume at once, the text when the machine has it. */
async function check() {
    if (test.phase !== 'listening') return;
    const { run, recorder, chunks, chatId } = test;
    const length = Date.now() - test.since;
    const stopped = new Promise((resolve) => { if (recorder) recorder.onstop = resolve; else resolve(undefined); });
    const mime = ((recorder && recorder.mimeType) || 'audio/webm').split(';')[0];
    const { verdict } = loudness();
    show('checking', verdict);
    release();
    await stopped;
    if (run !== test.run) return;
    if (length < MIN_MS || !chunks.length) { show('done', t('voice.tooShort')); return; }
    el.mictestPlay.replaceChildren(localPlayer(new Blob(chunks, { type: mime }), length));
    const machine = chatId ? machineOfChat(chatId) : null;
    if (!machine || !state.agentOnline || !state.online.includes(machine)) {
        el.mictestHeard.textContent = t('mictest.noMachine');
        show('done', verdict);
        return;
    }
    el.mictestHeard.textContent = t('mictest.checking', { machine: upper(machine) });
    const since = Date.now();
    const r = await transcribeOnly(chatId, chunks, mime, length);
    if (run !== test.run) return;
    el.mictestHeard.textContent = !r.ok ? r.message
        : r.text ? t('mictest.heard', { text: r.text, seconds: ((Date.now() - since) / 1000).toFixed(1) }) : t('voice.nothingHeard');
    show('done', verdict);
}

/** The one button: ends the sentence, or starts another. */
export function micTestButton() {
    if (test.phase === 'listening') void check();
    else if (test.phase === 'done') void listen();
}

/** In the background phones take the microphone: the test ends, a tap starts another. */
export function micTestHidden() {
    if (test.phase !== 'listening' && test.phase !== 'asking') return;
    release();
    test.run++;
    show('done', t('mictest.interrupted'));
}

function show(phase, text) {
    test.phase = phase;
    el.mictest.dataset.phase = phase;
    el.mictestText.textContent = text;
    el.mictestButton.textContent = t(phase === 'done' ? 'mictest.again' : 'mictest.check');
    el.mictestButton.disabled = phase === 'asking' || phase === 'checking';
    // after the sentence the bar stays at how loud it was, the value the verdict names
    if (phase !== 'listening') drawLevel(loudness().percent / 100, speechLevel(test.levels));
}
