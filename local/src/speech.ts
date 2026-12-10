// Reading messages aloud with a voice of the backend: the web app splits the text into parts and asks for each one; the
// backend has the provider of the shared settings turn it into audio, a cloud voice with the key stored for it
// (OpenAI, Gemini, ElevenLabs or Inworld) or Piper on this machine (speech-local.ts). The result is kept per account for a while, so
// reading a message again costs nothing. Without any of them the web app keeps to the device's own voice, which is
// why "auto" is resolved the same way there (webapp/js/read-aloud.js).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { t } from './i18n.ts';
import { apiKey, loadSettings, readAloudVoice } from './settings.ts';
import { localVoiceReady, speaker } from './speech-local.ts';
import { accountPath } from './store.ts';
import { LOCAL_VOICES } from './voice-setup.ts';
import { catalogVoice, type BotVoice, type ReadAloudVoice, type SharedApiKey } from '../../shared/protocol.ts';

type CloudProvider = Extract<SharedApiKey, 'openai' | 'gemini' | 'elevenlabs' | 'inworld'>;
type Provider = CloudProvider | 'local';
/**
 * The cloud voices in the order "auto" takes them (CLOUD_VOICES in webapp/js/read-aloud.js). OpenAI last since
 * 2026-12-08: its speech models end on OPENAI_SPEECH_END (#52).
 */
const CLOUD_VOICES: CloudProvider[] = ['gemini', 'elevenlabs', 'inworld', 'openai'];
/**
 * OpenAI shuts gpt-4o-mini-tts, tts-1 and tts-1-hd down on 2027-01-06 (deprecations page, notice of 2026-10-01). The
 * named successor gpt-realtime-2.1-mini runs only over the Realtime API, not /v1/audio/speech, so from that day OpenAI
 * reads nothing: "auto" passes it by and a choice of "OpenAI" counts as "auto". Same day in webapp/js/read-aloud.js.
 */
export const OPENAI_SPEECH_END = Date.parse('2027-01-06T00:00:00Z');

// marin and cedar are OpenAI's recommended voices for gpt-4o-mini-tts; without a style instruction the English-centred
// voices read German with an accent (found in the Skool project's voice tests), with it they read English words
// inside German text the German way, hence the second sentence.
const OPENAI = { model: 'gpt-4o-mini-tts', voices: { female: 'marin', male: 'cedar' } };
const GEMINI = { model: 'gemini-3.8-flash-tts', voices: { female: 'Kore', male: 'Charon' } };
// Infinity voices (VOICE_CATALOG): the default voices they replace are gone on 2026-12-31. multilingual_v2 is the model
// ElevenLabs calls the steadiest over long texts, in 29 languages.
const ELEVENLABS = { model: 'eleven_multilingual_v2', voices: { female: 'OZ0L6eISlOejga3XjDFt', male: '6WwXjDDEMyNmFG95zycZ' } };
// Inworld's voices are made per language (they can read others, with less of their own sound).
const INWORLD = { model: 'inworld-tts-2', voices: { de: { female: 'Johanna', male: 'Josef' }, en: { female: 'Ashley', male: 'Dennis' } } };
/** Inworld takes at most 2000 characters per request. */
const INWORLD_TEXT_MAX = 2000;
const STYLE = 'Read in the language of the text with the natural pronunciation of a native speaker, without a foreign accent. '
    + 'Pronounce English words, names and technical terms inside a German text the English way, as a German software developer would. '
    + 'Calm and friendly, at a medium pace, like reading a message to a colleague.';
const TIMEOUT_MS = 60_000;
/** Audio is kept this long after its last use. */
const KEEP_MS = 30 * 24 * 3600_000;
const PRUNE_EVERY_MS = 3600_000;
let lastPrune = 0;

/**
 * The provider that reads: the chosen one if its key is stored, the machine's own if chosen (whether it is set up
 * shows when it speaks), with "auto" the first stored key, else the machine's own if `local` says it is ready; else none.
 */
export function speechProvider(choice: ReadAloudVoice = readAloudVoice(), has: (k: CloudProvider) => boolean = (k) => Boolean(apiKey(k)), local = false, now = Date.now()): Provider | null {
    const usable = (k: CloudProvider) => has(k) && (k !== 'openai' || now < OPENAI_SPEECH_END);
    if (choice === 'device') return null;
    if (choice === 'local') return 'local';
    if (choice === 'auto' || (choice === 'openai' && now >= OPENAI_SPEECH_END)) return CLOUD_VOICES.find(usable) ?? (local ? 'local' : null);
    return usable(choice) ? choice : null;
}

/** The cache file, as audio in base64; null when it is not there yet. */
function cached(file: string): string | null {
    try {
        const data = fs.readFileSync(file);
        const now = new Date();
        fs.utimesSync(file, now, now);
        return data.toString('base64');
    } catch {
        return null;
    }
}

const cacheFile = (key: unknown[], ext: string): string => accountPath('speech', crypto.createHash('sha256').update(JSON.stringify(key)).digest('hex') + ext);

/** Audio for one part of a text in the bot's voice, from the cache or the provider. `name`: the bot's own voice for
 *  this provider (Bot.voices); one the catalog does not have there gives way to the kind. */
export async function synthesize(text: string, who: BotVoice = 'female', name?: string): Promise<{ mime: string; data: string }> {
    const provider = speechProvider(readAloudVoice(), (k) => Boolean(apiKey(k)), await localVoiceReady());
    if (!provider) throw new Error(t('speech.noVoice'));
    if (provider === 'local') return local(text, who, name);
    const language = loadSettings().language;
    const { model, voice: fallback, read } = {
        openai: { ...OPENAI, voice: OPENAI.voices[who], read: openai },
        gemini: { ...GEMINI, voice: GEMINI.voices[who], read: gemini },
        elevenlabs: { ...ELEVENLABS, voice: ELEVENLABS.voices[who], read: elevenlabs },
        inworld: { ...INWORLD, voice: INWORLD.voices[language][who], read: inworld },
    }[provider];
    const voice = catalogVoice(provider, name, language) ?? fallback;
    const mime = provider === 'gemini' ? 'audio/wav' : 'audio/mpeg';
    // only OpenAI and Gemini read with the style instruction
    const file = cacheFile([provider, model, voice, STYLE, text], provider === 'gemini' ? '.wav' : '.mp3');
    const hit = cached(file);
    if (hit) return { mime, data: hit };
    const audio = await read(text, voice);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, audio);
    prune(path.dirname(file));
    return { mime, data: audio.toString('base64') };
}

/** Piper on this machine writes the WAV straight into the cache; the voice follows the language of the settings. */
async function local(text: string, who: BotVoice, name?: string): Promise<{ mime: string; data: string }> {
    const language = loadSettings().language;
    const voice = catalogVoice('local', name, language) ?? LOCAL_VOICES[language][who];
    const file = cacheFile(['local', voice, text], '.wav');
    const hit = cached(file);
    if (hit) return { mime: 'audio/wav', data: hit };
    await speaker.speak(text, voice, file);
    prune(path.dirname(file));
    return { mime: 'audio/wav', data: fs.readFileSync(file).toString('base64') };
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<Response> {
    const response = await fetch(url, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((e: Error) => { throw new Error(t('speech.unreachable', { error: e.name === 'TimeoutError' ? 'timeout' : e.message })); });
    if (!response.ok) {
        throw new Error(t('speech.failed', { error: errorText(await response.json().catch(() => ({}))) || `HTTP ${response.status}` }));
    }
    return response;
}

/** The provider's message in an error answer: OpenAI and Gemini { error: { message } }, Inworld { message },
 *  ElevenLabs { detail: { message } } or, for a request it cannot parse, { detail: [{ msg }] }. */
function errorText(json: unknown): string {
    const j = json as { error?: { message?: string }; message?: string; detail?: { message?: string } | { msg?: string }[] | string };
    if (Array.isArray(j.detail)) return j.detail.map((d) => d.msg).filter(Boolean).join('; ');
    if (typeof j.detail === 'string') return j.detail;
    return j.error?.message || j.detail?.message || (typeof j.message === 'string' ? j.message : '');
}

/** OpenAI's speech endpoint answers with the MP3 itself. */
async function openai(text: string, voice: string): Promise<Buffer> {
    const response = await post('https://api.openai.com/v1/audio/speech', { authorization: `Bearer ${apiKey('openai')}` },
        { model: OPENAI.model, voice, input: text, instructions: STYLE, response_format: 'mp3' });
    return Buffer.from(await response.arrayBuffer());
}

/** Gemini's Interactions API: a WAV (24 kHz, 16 bit, mono) as base64 in the last audio content of the model output. */
async function gemini(text: string, voice: string): Promise<Buffer> {
    const response = await post('https://generativelanguage.googleapis.com/v1beta/interactions', { 'x-goog-api-key': apiKey('gemini') }, {
        model: GEMINI.model,
        input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: STYLE }] }] }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice }] },
    });
    type Content = { type?: string; data?: string };
    const json = await response.json().catch(() => ({})) as { steps?: { type?: string; content?: Content[] }[] };
    const audio = (json.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []).findLast((c) => c.type === 'audio' && c.data);
    if (!audio?.data) throw new Error(t('speech.noAudio'));
    return Buffer.from(audio.data, 'base64');
}

/** ElevenLabs answers with the MP3 itself. */
async function elevenlabs(text: string, voice: string): Promise<Buffer> {
    const response = await post(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, { 'xi-api-key': apiKey('elevenlabs') },
        { text, model_id: ELEVENLABS.model });
    return Buffer.from(await response.arrayBuffer());
}

/** Inworld answers with the MP3 as base64; a text over its limit goes in pieces, whose MP3s simply follow each other.
 *  The key from Inworld's portal is already the Base64 of the Basic scheme. */
async function inworld(text: string, voice: string): Promise<Buffer> {
    const audio: Buffer[] = [];
    for (const piece of pieces(text, INWORLD_TEXT_MAX)) {
        const response = await post('https://api.inworld.ai/tts/v1/voice', { authorization: `Basic ${apiKey('inworld')}` },
            { text: piece, voiceId: voice, modelId: INWORLD.model, audioConfig: { audioEncoding: 'MP3' } });
        const json = await response.json().catch(() => ({})) as { audioContent?: string };
        if (!json.audioContent) throw new Error(t('speech.noAudio'));
        audio.push(Buffer.from(json.audioContent, 'base64'));
    }
    return Buffer.concat(audio);
}

/** The text in pieces of at most `max` characters, cut after a sentence or at a space where one is near the end. */
export function pieces(text: string, max: number): string[] {
    const out: string[] = [];
    let rest = text;
    while (rest.length > max) {
        const head = rest.slice(0, max);
        const sentence = head.search(/[.!?…]\s[^.!?…]*$/) + 1;
        const space = head.lastIndexOf(' ');
        const at = sentence > max / 2 ? sentence : space > max / 2 ? space : max;
        out.push(rest.slice(0, at).trim());
        rest = rest.slice(at);
    }
    if (rest.trim()) out.push(rest.trim());
    return out;
}

/** Removes audio not used for KEEP_MS, at most once an hour. */
function prune(dir: string): void {
    if (Date.now() - lastPrune < PRUNE_EVERY_MS) return;
    lastPrune = Date.now();
    for (const name of fs.readdirSync(dir)) {
        const file = path.join(dir, name);
        try {
            if (Date.now() - fs.statSync(file).mtimeMs > KEEP_MS) fs.rmSync(file);
        } catch { /* gone meanwhile */ }
    }
}
