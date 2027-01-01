/* OpenFolk web app: voice messages, files and images. */
import { t } from './i18n.js';
import { node, state, storage, toast } from './core.js';
import { paneFor, panes } from './panes.js';
import { bot, isPerson, send, showImageLarge, upper, machineOfChat } from './e2e.js';
import { scroll, setReply, termsAccepted } from './chat-features.js';
import { approvalsToBottom, composerButtons, dropPauseHint, showEvent, textHeight } from './queue.js';
import { expectAnswer, primeReadAloud, readWaitingAnswer, renderAutoRead, stopReadAloud } from './read-aloud.js';
import { alertDialog } from './dialogs.js';
import { sendTracked } from './outbox.js';
import { objectUrl } from './view-bar.js';
import { desktopPauseMusic, keepScreenOn } from './platform.js';
import { beginKeeping, dropKept, keepChunk, offerKept } from './kept-recordings.js';

/** @typedef {import('./panes.js').Pane} Pane */

// ---------------------------------------------------------------- Voice messages
// One microphone, one recording: it belongs to the pane and the chat it was started in (`pane`, `chatId`).

// talk: the recording is the voice conversation's (talk.js), which sends it as a voice message itself; id: under which
// it is kept on this device (kept-recordings.js), none for the voice conversation; stopped: resolves once the recorder
// has stopped, whoever stopped it; ending: the end under way
export const rec = { target: /** @type {HTMLInputElement | null} */ (null), pane: null, chatId: null, recorder: null, stream: null, meter: /** @type {any} */ (null), chunks: [], mime: '', start: 0, pausedSince: 0, paused: 0, timer: null, levels: [], talk: false, dictate: false, id: '', stopped: null, ending: null };
const MAX_RECORDING_MS = 15 * 60 * 1000;

export const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && window.isSecureContext);

/**
 * The machine that would transcribe a voice message of the chat, when it reports that it cannot (#75): not set up,
 * failed, being set up or not possible there. Null when it can or nobody knows (groups, people, no machine settings:
 * an older backend or another account than the main one), and when it may send the recording to a machine awake
 * whose speech recognition runs on a graphics card (#96).
 * @returns {{ machine: string, state: string } | null}
 */
export function voiceBlocked(chatId) {
    const b = chatId ? bot(chatId) : null;
    const machine = b ? machineOfChat(chatId) : null;
    const ms = machine && state.machineSettings[machine];
    const v = ms && ms.voice;
    if (!v || v.state === 'ready') return null;
    const elsewhere = ms.settings && ms.settings.voiceElsewhere !== false
        && state.online.some((m) => m !== machine && state.machineSettings[m]?.voice?.state === 'ready' && state.machineSettings[m].voice.device === 'cuda');
    return elsewhere ? null : { machine, state: v.state };
}

// The composer's microphone sends a voice message (the default) or, set on this device, dictates into the field (#59)
const DICTATION_KEY = 'openfolk-dictation';

/**
 * Whether the recording of this pane dictates into the field: set on this device, or text is already in the field (the
 * spoken words go in at the cursor, wish of the user, 2026-11-30). Decided when it starts, so emptying the field
 * meanwhile does not turn it into a voice message. @param {any} p
 */
export const dictates = (p) => (rec.recorder && rec.pane === p ? rec.dictate : dictationOn() || Boolean(p.el.text.value.trim()));

export function dictationOn() {
    return storage.get(DICTATION_KEY) === 'on';
}

export function setDictation(on) {
    storage.set(DICTATION_KEY, on ? 'on' : 'off');
    for (const x of panes) composerButtons(x);
}

// Music on this computer pauses while the user speaks, set per device (desktop app on Windows)
const PAUSE_MUSIC_KEY = 'openfolk-pause-music';
/** Who needs it quiet: the voice conversation holds it across its recordings, so no music comes in between. */
const quietFor = new Set();

export function pauseMusicOn() {
    return storage.get(PAUSE_MUSIC_KEY) === 'on';
}

export function setPauseMusic(on) {
    storage.set(PAUSE_MUSIC_KEY, on ? 'on' : 'off');
}

/** @param {'recording' | 'talk'} who @param {boolean} on */
export function quietMusic(who, on) {
    if (!desktopPauseMusic || (on && !pauseMusicOn())) return;
    const before = quietFor.size > 0;
    if (on) quietFor.add(who); else quietFor.delete(who);
    const now = quietFor.size > 0;
    if (now !== before) desktopPauseMusic(now);
}

function durationText(ms) {
    const s = Math.max(0, Math.round((ms || 0) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function recordingDuration() {
    if (!rec.start) return 0;
    return (rec.pausedSince || Date.now()) - rec.start - rec.paused;
}

// Which microphone records, set per device (#129): id and name of the one chosen, nothing = the system's default
const MICROPHONE_KEY = 'openfolk-microphone';

/** @returns {{ id: string, label: string } | null} */
export function chosenMicrophone() {
    try {
        const m = JSON.parse(storage.get(MICROPHONE_KEY) || 'null');
        return m && typeof m.id === 'string' && m.id ? { id: m.id, label: String(m.label || '') } : null;
    } catch { return null; }
}

/** @param {{ id: string, label: string } | null} m */
export function setMicrophone(m) {
    storage.set(MICROPHONE_KEY, m ? JSON.stringify(m) : '');
}

/** What every recording asks the browser for. The chosen device is a wish (`ideal`): unplugged, the default records. */
export function microphone() {
    const m = chosenMicrophone();
    return { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(m ? { deviceId: { ideal: m.id } } : {}) };
}

/**
 * The microphones by name; empty while the browser keeps the names back (before the first use of the microphone).
 * With `ask` it asks for the microphone first; a refusal throws.
 */
export async function microphones(ask = false) {
    if (ask) (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((track) => track.stop());
    const all = await navigator.mediaDevices.enumerateDevices();
    // Chrome lists the default a second time under an id of its own
    return all.filter((d) => d.kind === 'audioinput' && d.label && d.deviceId && !['default', 'communications'].includes(d.deviceId))
        .map((d) => ({ id: d.deviceId, label: d.label }));
}

/** Chrome/Android: WebM/Opus, Safari/iOS: MP4/AAC – the backend decodes both; '' = the browser's own choice. */
export function recordingMime() {
    return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

/**
 * Reads how loud a stream is right now: `level` 0..1 as the bars show it, `peak` the largest sample (1 = at the limit).
 * Null where the browser has no audio context. @param {MediaStream} stream
 */
export function levelMeter(stream) {
    try {
        const ctx = new (window.AudioContext || /** @type {any} */ (window).webkitAudioContext)();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(512);
        return {
            read() {
                analyser.getByteTimeDomainData(data);
                let sum = 0;
                let peak = 0;
                for (const v of data) {
                    const x = (v - 128) / 128;
                    sum += x ** 2;
                    peak = Math.max(peak, Math.abs(x));
                }
                return { level: Math.min(1, Math.sqrt(sum / data.length) * 4), peak };
            },
            close() { ctx.close().catch(() => undefined); },
        };
    } catch { return null; }
}

/**
 * @param {Pane} p @param {boolean} [talk] from the voice conversation
 * @param {HTMLInputElement | null} [target] a field of a card in the chat (the own answer to a question, queue.js): the
 *   recording is dictated into it instead of the composer, whatever the device's setting
 */
export async function startRecording(p, talk = false, target = null) {
    if (rec.recorder || !p.chatId) return;
    const chatId = p.chatId;
    // whoever speaks now does not want to hear an answer meanwhile
    stopReadAloud();
    renderAutoRead();
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: microphone() });
    } catch (e) {
        void alertDialog(t('voice.noMicrophone', { error: e.message }));
        return;
    }
    // the pane may have switched chats while the browser asked for the microphone
    if (p.chatId !== chatId || rec.recorder) {
        stream.getTracks().forEach((track) => track.stop());
        return;
    }
    const mime = recordingMime();
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
    Object.assign(rec, { pane: p, chatId, recorder, stream, chunks: [], mime: recorder.mimeType || mime, start: Date.now(), pausedSince: 0, paused: 0, levels: [], talk, target, dictate: !talk && (Boolean(target) || dictationOn() || Boolean(p.el.text.value.trim())) });
    const id = talk ? '' : beginKeeping();
    rec.id = id;
    rec.ending = null;
    recorder.ondataavailable = (ev) => {
        if (!ev.data || !ev.data.size) return;
        rec.chunks.push(ev.data);
        if (id) keepChunk({ id, chatId, mime: rec.mime, dictate: rec.dictate, length: recordingDuration() }, rec.chunks.length, ev.data);
    };
    rec.stopped = new Promise((resolve) => {
        recorder.onstop = () => {
            resolve(undefined);
            interrupted(recorder);
        };
    });
    watchMicrophone(stream, recorder);
    recorder.start(1000);
    keepScreenOn('recording', true);
    quietMusic('recording', true);
    // load the speech model on the machine while speaking (saves the cold start afterwards)
    const b = bot(chatId);
    send({ type: 'voice_warmup' }, b ? machineOfChat(chatId) : undefined);
    // live level for the bars
    rec.meter = levelMeter(stream);
    rec.timer = setInterval(() => {
        if (!rec.pausedSince && rec.meter) {
            rec.levels = [...rec.levels.slice(-(MAX_BARS - 1)), rec.meter.read().level];
            renderLevels(p);
        }
        p.el.recTime.textContent = durationText(recordingDuration());
        if (recordingDuration() > MAX_RECORDING_MS) void (rec.dictate ? finishDictation() : stopRecording(true));
    }, 100);
    p.el.recDot.classList.remove('paused');
    p.el.recTime.textContent = '0:00';
    p.el.recLevel.innerHTML = '';
    for (const x of panes) composerButtons(x);
}

/** Bars of the level at most: enough for a tablet's or a PC's composer. */
const MAX_BARS = 240;

/** As many bars as fit (4px and the gap of 2px each, chat.css), so the track fills the composer on a tablet too. @param {Pane} p */
function renderLevels(p) {
    const z = p.el.recLevel;
    const count = Math.min(MAX_BARS, Math.max(1, Math.floor((z.clientWidth + 2) / 6)));
    while (z.children.length < count) z.appendChild(document.createElement('i'));
    while (z.children.length > count) z.lastElementChild.remove();
    const levels = rec.levels;
    [.../** @type {HTMLCollectionOf<HTMLElement>} */ (z.children)].forEach((bar, i) => {
        const value = levels[levels.length - count + i] || 0;
        bar.style.height = `${Math.max(8, Math.round(value * 100))}%`;
    });
}

/** How long the system may silence the microphone before the recording pauses: a headset switching over is no call. */
const MUTED_MS = 1000;

/** The system takes the microphone (a call, another app, a headset unplugged): said, instead of recording silence. */
function watchMicrophone(stream, recorder) {
    const track = stream.getAudioTracks()[0];
    if (!track) return;
    track.addEventListener('ended', () => interrupted(recorder));
    track.addEventListener('mute', () => setTimeout(() => {
        if (!track.muted || rec.recorder !== recorder || rec.ending || rec.talk || rec.pausedSince || recorder.state !== 'recording') return;
        pauseRecording();
        toast(t('voice.pausedBySystem'), 6000);
    }, MUTED_MS));
}

/** The recorder stopped and nobody here asked for it: what was said so far waits in the chat. */
function interrupted(recorder) {
    if (rec.recorder !== recorder || rec.ending || rec.talk) return;
    void keepRecording(t('voice.interrupted'));
}

export function pauseRecording() {
    const recorder = rec.recorder;
    if (!recorder) return;
    if (rec.pausedSince) {
        rec.paused += Date.now() - rec.pausedSince;
        rec.pausedSince = 0;
        recorder.resume();
    } else {
        rec.pausedSince = Date.now();
        recorder.pause();
    }
    // a pause somebody forgot must not keep the screen on for good
    keepScreenOn('recording', !rec.pausedSince);
    rec.pane.el.recDot.classList.toggle('paused', !!rec.pausedSince);
    rec.pane.el.recPause.title = rec.pausedSince ? t('voice.resume') : t('voice.pause');
    // a dictation has the button only while paused
    composerButtons(rec.pane);
}

/** Stops the microphone; resolves to what was recorded, with the pane and chat it belongs to. */
function endRecording() {
    return (rec.ending = finishRecording());
}

async function finishRecording() {
    const recorder = rec.recorder;
    const length = recordingDuration();
    clearInterval(rec.timer);
    keepScreenOn('recording', false);
    if (recorder.state !== 'inactive') recorder.stop();
    await rec.stopped;
    rec.stream.getTracks().forEach((track) => track.stop());
    quietMusic('recording', false);
    rec.meter?.close();
    // however it ends (the card's microphone, the composer's buttons, the time limit): the card's microphone is off again
    rec.target?.parentElement?.querySelector('.free-mic')?.classList.remove('on');
    const ended = { id: rec.id, dictate: rec.dictate, p: rec.pane, chatId: rec.chatId, chunks: rec.chunks, mime: (rec.mime || 'audio/webm').split(';')[0], length, target: rec.target || null };
    Object.assign(rec, { pane: null, chatId: null, recorder: null, stream: null, meter: null, chunks: [], start: 0, pausedSince: 0, paused: 0, timer: null, talk: false, target: null, id: '', stopped: null, ending: null });
    for (const x of panes) composerButtons(x);
    return ended;
}

/** The recording as an upload of the send and transcribe frames. */
async function recordingUpload(chunks, mime, length) {
    const ext = mime === 'audio/mp4' ? 'm4a' : mime === 'audio/ogg' ? 'ogg' : 'webm';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    return { name: `voice-message-${stamp}.${ext}`, type: mime, data: await readFile(new Blob(chunks, { type: mime })), durationMs: Math.round(length) };
}

/** Ends the recording; with `submit` it goes out as a voice message, otherwise it is discarded. `spoken`: from the
 *  voice conversation (talk.js), which reads the answer itself and asks the bot for a short one. Resolves to whether it
 *  went out. */
export async function stopRecording(submit, spoken = false) {
    if (!rec.recorder) return false;
    if (rec.ending) { await rec.ending; return false; }
    const ended = await endRecording();
    const { id, p, chatId, chunks, length } = ended;
    if (!submit) {
        dropKept(id);
        // discarded: an answer that arrived while recording is read now
        readWaitingAnswer();
        return false;
    }
    if (length < 600 || chunks.length === 0) {
        dropKept(id);
        if (paneFor(chatId) === p) showEvent(t('voice.tooShort'), true, chatId);
        return false;
    }
    // its pane has closed or switched chats meanwhile
    if (!panes.includes(p) || p.chatId !== chatId) {
        if (id) offerKept(ended);
        return false;
    }
    return sendRecording(p, ended, spoken);
}

/** Shorter than this, a recording nobody sent is not worth keeping. */
const KEEP_FROM_MS = 1000;

/** Ends the recording without sending or discarding it: it waits in its chat (kept-recordings.js). @param {string} [note] */
export async function keepRecording(note = t('voice.keptLeft')) {
    if (!rec.recorder) return;
    // the voice conversation starts afresh, there is nothing to keep
    if (rec.talk) { await stopRecording(false); return; }
    if (rec.ending) return;
    const ended = await endRecording();
    if (ended.length < KEEP_FROM_MS || !ended.chunks.length) dropKept(ended.id);
    else {
        offerKept(ended);
        toast(note, 5000);
    }
    readWaitingAnswer();
}

/** A kept recording goes out after all, a dictation as text into the field. @param {Pane} p @param {import('./kept-recordings.js').Kept} k */
export async function sendKept(p, k) {
    if (k.dictate) { await transcribe(p, k, null); return; }
    primeReadAloud();
    await sendRecording(p, k);
}

/** @param {Pane} p @param {import('./kept-recordings.js').Kept} recording */
async function sendRecording(p, recording, spoken = false) {
    const { id, chatId, chunks, mime, length } = recording;
    if (!(await termsAccepted(chatId))) {
        if (id) offerKept(recording);
        return false;
    }
    const audio = await recordingUpload(chunks, mime, length);
    dropPauseHint(chatId);
    const b = bot(chatId);
    // Pasted images and files go along; the backend only transcribes the recording
    const more = p.uploads.map((u) => ({ name: u.name, type: u.type, data: u.data, thumb: u.thumb }));
    const frame = {
        type: 'send', chatId, text: p.el.text.value.trim(),
        attachments: [audio, ...more],
        replyTo: p.replyTo || undefined,
        spoken: spoken || undefined,
        later: p.later || undefined,
    };
    const machine = b ? machineOfChat(chatId) : undefined;
    // on the device until the bot's machine has it: a reload in between offers it again
    if (isPerson(chatId)) { send(frame, machine); dropKept(id); } else sendTracked(frame, machine, () => dropKept(id));
    p.later = false;
    setReply(p, null);
    p.uploads = [];
    renderUploads(p);
    p.el.text.value = '';
    textHeight(p);
    showVoicePending(chatId, length);
    if (!spoken) expectAnswer(chatId);
    return true;
}

// ---------------------------------------------------------------- Dictation (#59)
// With dictation on, the checkmark ends the recording and asks the chat's machine for the text alone; it goes into the
// input field at the cursor, and the message leaves only with the send button, as text: no recording in the chat, no
// answer read aloud.

const DICTATION_TIMEOUT_MS = 3 * 60 * 1000;
/** id -> { p, chatId, timer, target, recording } of a dictation whose text is awaited */
const dictations = new Map();

export async function finishDictation() {
    if (!rec.recorder || rec.ending) return;
    const ended = await endRecording();
    const { p, chatId } = ended;
    if (ended.length < 600 || ended.chunks.length === 0) {
        dropKept(ended.id);
        if (paneFor(chatId) === p) showEvent(t('voice.tooShort'), true, chatId);
        return;
    }
    if (!panes.includes(p) || p.chatId !== chatId) { offerKept(ended); return; }
    await transcribe(p, ended, ended.target);
}

/** Asks the chat's machine for the text of a recording. @param {Pane} p @param {import('./kept-recordings.js').Kept} recording @param {HTMLInputElement | null} target */
async function transcribe(p, recording, target) {
    const { chatId, chunks, mime, length } = recording;
    // randomUUID needs a secure context, getRandomValues does not
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    const timer = setTimeout(() => dictationDone(id, false, '', t('voice.dictationNoAnswer')), DICTATION_TIMEOUT_MS);
    dictations.set(id, { p, chatId, timer, target, recording });
    target?.classList.add('dictating');
    p.dictating = id;
    composerButtons(p);
    const b = bot(chatId);
    send({ type: 'transcribe', id, chatId, audio: await recordingUpload(chunks, mime, length) }, b ? machineOfChat(chatId) : undefined);
}

/** id -> resolve of a recording that is only to become text (transcribeOnly) */
const textOnly = new Map();

/** The text of a recording from the chat's machine, for the microphone test: no field, nothing kept, never rejects.
 *  @returns {Promise<{ ok: boolean, text: string, message: string }>} */
export async function transcribeOnly(chatId, chunks, mime, length) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    const audio = await recordingUpload(chunks, mime, length);
    return new Promise((resolve) => {
        textOnly.set(id, resolve);
        setTimeout(() => dictationDone(id, false, '', t('voice.dictationNoAnswer')), DICTATION_TIMEOUT_MS);
        send({ type: 'transcribe', id, chatId, audio }, machineOfChat(chatId) || undefined);
    });
}

/** The machine's answer, or a failure with its `message`. */
export function dictationDone(id, ok, text, message = '') {
    const only = textOnly.get(id);
    if (only) {
        textOnly.delete(id);
        only({ ok, text: text.trim(), message: message || t('voice.dictationFailed') });
        return;
    }
    const d = dictations.get(id);
    if (!d) return;
    dictations.delete(id);
    clearTimeout(d.timer);
    const p = d.p;
    if (p.dictating === id) p.dictating = null;
    d.target?.classList.remove('dictating');
    if (panes.includes(p)) composerButtons(p);
    // failed, or the chat was left before the text came: the recording waits there for another try
    const left = !panes.includes(p) || p.chatId !== d.chatId;
    if (left || !ok) offerKept({ ...d.recording, dictate: true }); else dropKept(d.recording.id);
    if (left) return;
    if (!ok) { void alertDialog(message || t('voice.dictationFailed')); return; }
    if (!text) { showEvent(t('voice.nothingHeard'), true, d.chatId); return; }
    // the field of a card that is still there (not answered or expired meanwhile); otherwise the composer keeps the words
    if (d.target?.isConnected) {
        d.target.value = [d.target.value.trim(), text].filter(Boolean).join(' ');
        d.target.dispatchEvent(new Event('input', { bubbles: true }));
        d.target.focus();
        return;
    }
    insertAtCaret(p, text);
}

/** An older backend answers the frame with an error for the request. */
export function dictationRefused(message) {
    for (const id of [...dictations.keys(), ...textOnly.keys()]) dictationDone(id, false, '', t('voice.dictationOld', { error: message }));
}

/** Puts dictated text where the cursor was (the end if the field changed since or never had the focus), with spaces. */
function insertAtCaret(p, text) {
    const field = p.el.text;
    const value = field.value;
    const focused = document.activeElement === field;
    const c = focused ? { start: field.selectionStart, end: field.selectionEnd } : p.caret && p.caret.value === value ? p.caret : { start: value.length, end: value.length };
    const before = value.slice(0, c.start);
    const after = value.slice(c.end);
    const lead = before && !/\s$/.test(before) ? ' ' : '';
    const trail = after && !/^\s/.test(after) ? ' ' : '';
    field.value = before + lead + text + trail + after;
    const caret = (before + lead + text).length;
    field.focus();
    field.setSelectionRange(caret, caret);
    p.caret = null;
    field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Placeholder until the transcript comes back from the machine. */
function showVoicePending(chatId, length) {
    state.voicePending[chatId] = { length, since: Date.now() };
    const pane = paneFor(chatId);
    if (!pane) return;
    renderVoicePending(pane);
    approvalsToBottom(pane);
    scroll(pane, true);
}

/** Puts the placeholder back after the history was redrawn (it lives in the state, not only in the DOM). @param {Pane} pane */
export function renderVoicePending(pane) {
    const chatId = pane.chatId;
    const v = state.voicePending[chatId];
    if (!v) return;
    // the transcribed message came with the history instead of its own frame (a few seconds of clock difference allowed)
    if ((state.history[chatId] || []).some((e) => e.voice && e.from === 'me' && Date.parse(e.ts) > v.since - 5000)) {
        delete state.voicePending[chatId];
        return;
    }
    if (pane.el.messages.querySelector(`[data-voice-pending="${CSS.escape(chatId)}"]`)) return;
    const p = node('div', 'bubble me voice pending', '🎤 ' + t('voice.transcribing', { duration: durationText(v.length) }));
    p.dataset.voicePending = chatId;
    pane.el.messages.appendChild(p);
}

export function removeVoicePending(chatId) {
    delete state.voicePending[chatId];
    const pane = paneFor(chatId);
    const p = pane && pane.el.messages.querySelector(`[data-voice-pending="${CSS.escape(chatId)}"]`);
    if (p) p.remove();
}

// Playback: the recording is on the machine and is fetched on the first tap
export const playback = new Map();
/** Image attachments whose original is requested for the large view (instead of a download). */
export const imageRequested = new Set();

export function voicePlayer(a) {
    const w = node('div', 'voice-player');
    const button = node('button', 'voice-button', '▶');
    button.type = 'button';
    button.setAttribute('aria-label', t('voice.play'));
    const track = node('span', 'voice-track');
    const fill = node('span', 'voice-fill');
    track.appendChild(fill);
    const time = node('span', 'voice-time', a.durationMs ? durationText(a.durationMs) : '');
    w.append(button, track, time);
    button.addEventListener('click', () => {
        if (w.audio) {
            if (w.audio.paused) w.audio.play(); else w.audio.pause();
            return;
        }
        if (a.blob) { play(w, a.blob); return; }
        if (a.machine && !state.online.includes(a.machine)) {
            showEvent(t('voice.machineOff', { machine: upper(a.machine) }), true);
            return;
        }
        button.textContent = '…';
        playback.set(a.path, w);
        send({ type: 'file_get', path: a.path }, a.machine);
    });
    w.parts = { button, fill, time, length: a.durationMs };
    return w;
}

export function startPlayback(f) {
    const w = playback.get(f.path);
    playback.delete(f.path);
    const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
    play(w, new Blob([bytes], { type: f.mime }));
}

/** The player of a recording that is still on this device. @param {Blob} blob @param {number} length */
export function localPlayer(blob, length) {
    const w = voicePlayer({ durationMs: length, blob });
    return w;
}

function play(w, blob) {
    const audio = new Audio(URL.createObjectURL(blob));
    const { button, fill, time, length } = w.parts;
    w.audio = audio;
    audio.addEventListener('play', () => { button.textContent = '⏸'; });
    audio.addEventListener('pause', () => { button.textContent = '▶'; });
    audio.addEventListener('ended', () => { button.textContent = '▶'; fill.style.width = '0'; time.textContent = durationText(length); });
    audio.addEventListener('timeupdate', () => {
        const total = (isFinite(audio.duration) ? audio.duration * 1000 : length) || 1;
        fill.style.width = `${Math.min(100, (audio.currentTime * 1000 / total) * 100)}%`;
        time.textContent = durationText(audio.currentTime * 1000);
    });
    audio.play().catch(() => { button.textContent = '▶'; });
}

/** A File of the browser as base64 without the data: prefix (uploads of the composer and of the files tree). */
export function readFile(file) {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(',')[1] || '');
        r.onerror = () => reject(new Error(t('file.unreadable')));
        r.readAsDataURL(file);
    });
}

/** Shrink an image to an edge length, as JPEG data URL. Cropped square if `square`. */
export function shrinkImage(file, edge, square) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(file);
        img.onload = () => {
            const c = document.createElement('canvas');
            const ctx = c.getContext('2d');
            if (square) {
                c.width = c.height = edge;
                const s = Math.min(img.width, img.height);
                ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, edge, edge);
            } else {
                const f = Math.min(1, edge / Math.max(img.width, img.height));
                c.width = Math.round(img.width * f);
                c.height = Math.round(img.height * f);
                ctx.drawImage(img, 0, 0, c.width, c.height);
            }
            URL.revokeObjectURL(url);
            resolve(c.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(t('file.imageUnreadable'))); };
        img.src = url;
    });
}

const MB = 1024 * 1024;
/** One file at most */
const ATTACHMENT_MAX = 20 * MB;
/** All attachments of one message together: they travel Base64 in one frame, end-to-end encrypted and Base64 again
 *  (about 1.8 times their size), and the relay takes 64 MB per frame at most (relay.ts, maxPayload) */
export const ATTACHMENTS_TOTAL_MAX = 30 * MB;
/** Attachments per message at most */
export const ATTACHMENTS_MAX = 20;

/** Megabytes for a message, one decimal in the UI's language */
function mb(bytes) {
    return (bytes / MB).toLocaleString(document.documentElement.lang || undefined, { maximumFractionDigits: 1 });
}

/** @param {Pane} p */
export async function addFiles(p, list) {
    let total = p.uploads.reduce((sum, u) => sum + (u.size || 0), 0);
    // what did not fit: by count, by the total size (with the sum all of it would have come to)
    let overCount = 0;
    let overSize = 0;
    let wanted = total;
    for (const d of list) {
        if (d.size > ATTACHMENT_MAX) {
            showEvent(t('file.tooLarge', { name: d.name }), true, p.chatId);
            continue;
        }
        if (p.uploads.length >= ATTACHMENTS_MAX) { overCount++; continue; }
        wanted += d.size;
        if (total + d.size > ATTACHMENTS_TOTAL_MAX) { overSize++; continue; }
        const u = { name: d.name, type: d.type || 'application/octet-stream', size: d.size, data: await readFile(d), thumb: '' };
        if (u.type.startsWith('image/')) {
            try { u.thumb = await shrinkImage(d, 240, false); } catch { /* without preview */ }
        }
        p.uploads.push(u);
        total += d.size;
    }
    if (overCount) showEvent(t(overCount === 1 ? 'file.tooManyOne' : 'file.tooMany', { count: overCount, max: ATTACHMENTS_MAX }), true, p.chatId);
    if (overSize) {
        showEvent(t(overSize === 1 ? 'file.tooMuchOne' : 'file.tooMuch', { count: overSize, max: mb(ATTACHMENTS_TOTAL_MAX), total: mb(wanted), over: mb(wanted - ATTACHMENTS_TOTAL_MAX) }), true, p.chatId);
    }
    renderUploads(p);
}

/** @param {Pane} p */
export function renderUploads(p) {
    composerButtons(p);
    const bar = p.el.attachments;
    bar.innerHTML = '';
    bar.hidden = p.uploads.length === 0;
    p.uploads.forEach((u, i) => {
        const chip = node('div', 'upload');
        if (u.thumb) {
            const img = document.createElement('img');
            img.src = u.thumb;
            img.alt = '';
            chip.appendChild(img);
            // tap on the preview: the pasted image in full size
            chip.classList.add('image');
            chip.title = t('file.showLarge');
            chip.addEventListener('click', () => {
                const bytes = Uint8Array.from(atob(u.data), (c) => c.charCodeAt(0));
                u.viewUrl ||= objectUrl(new Blob([bytes], { type: u.type }));
                // whole, not cropped square (#94)
                showImageLarge(u.viewUrl, u.name, '');
            });
        } else chip.appendChild(node('span', 'symbol', '📄'));
        chip.appendChild(node('span', 'name', u.name));
        const remove = node('button', 'remove', '×');
        remove.type = 'button';
        remove.title = t('file.remove');
        remove.addEventListener('click', (ev) => { ev.stopPropagation(); p.uploads.splice(i, 1); renderUploads(p); });
        chip.appendChild(remove);
        bar.appendChild(chip);
    });
}
