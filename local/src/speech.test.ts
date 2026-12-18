// Tests for reading aloud with a cloud voice (providers stubbed):  node local/src/speech.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-speech-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
process.env.MACHINE_NAME = 'desk';
// Not the project's .env (a WHISPER_PYTHON there would run the real Piper); a container without Python instead: the
// machine cannot read aloud itself, so "auto" never picks it here
process.env.OPENFOLK_ENV_FILE = path.join(dir, '.env');
process.env.OPENFOLK_CONTAINER = '1';
delete process.env.WHISPER_PYTHON;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const settings = await import('./settings.ts');
const { pieces, speechProvider, synthesize } = await import('./speech.ts');
const { speaker } = await import('./speech-local.ts');
const { checkClientFrame } = await import('./frames.ts');

const has = (...keys: string[]) => (k: string) => keys.includes(k);
// OpenAI last since 2026-12-08 (#52): its speech models end on 2027-01-06
check('auto: Gemini before OpenAI, OpenAI alone still reads, else the device', speechProvider('auto', has('openai', 'gemini')) === 'gemini'
    && speechProvider('auto', has('openai')) === 'openai' && speechProvider('auto', has('gemini')) === 'gemini' && speechProvider('auto', has()) === null);
const after = Date.parse('2027-01-06T12:00:00Z');
check('from 2027-01-06: OpenAI reads nothing, "auto" passes it by', speechProvider('auto', has('openai'), false, after) === null
    && speechProvider('auto', has('openai'), true, after) === 'local' && speechProvider('auto', has('openai', 'inworld'), false, after) === 'inworld');
check('… and a choice of "OpenAI" counts as "auto"', speechProvider('openai', has('openai', 'gemini'), false, after) === 'gemini'
    && speechProvider('openai', has('openai'), true, after) === 'local' && speechProvider('openai', has('openai'), false, Date.parse('2027-01-05T23:00:00Z')) === 'openai');
check('auto: without a key the machine itself, when it speaks', speechProvider('auto', has(), true) === 'local' && speechProvider('auto', has('gemini'), true) === 'gemini');
check('a chosen provider without its key: the device', speechProvider('gemini', has('openai')) === null && speechProvider('openai', has('openai')) === 'openai');
check('the machine chosen: always asked, ready or not', speechProvider('local', has('openai'), false) === 'local');
check('auto: ElevenLabs after Gemini, Inworld last', speechProvider('auto', has('inworld', 'elevenlabs')) === 'elevenlabs' && speechProvider('auto', has('inworld'), true) === 'inworld'
    && speechProvider('inworld', has('inworld', 'openai')) === 'inworld' && speechProvider('elevenlabs', has('inworld')) === null);
check('device: never a cloud voice', speechProvider('device', has('openai', 'gemini'), true) === null);

// The machine's own voice: in a container without Python it says so; with Piper (stubbed) the WAV comes from the cache dir
settings.saveSettings({ language: 'de', readAloud: 'local' });
let localError = '';
await synthesize('Hello').catch((e: Error) => { localError = e.message; });
check('local in a container without Python: the message says voice messages are unavailable there', localError.includes('DESK') && localError.includes('-voice'), localError);
const spoken: { text: string; voice: string }[] = [];
speaker.speak = async (text: string, voice: string, file: string) => { spoken.push({ text, voice }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'RIFF' + text); return 1.5; };
const l = await synthesize('Guten Tag.', 'male');
check('local: Piper gets the text and the male German voice, the WAV comes back', spoken.length === 1 && spoken[0].voice === 'de_DE-thorsten-high' && spoken[0].text === 'Guten Tag.' && l.mime === 'audio/wav' && Buffer.from(l.data, 'base64').toString() === 'RIFFGuten Tag.', { spoken, l });
await synthesize('Guten Tag.', 'male');
check('local: the same text again comes from the cache', spoken.length === 1, spoken.length);
await synthesize('Guten Tag.', 'female');
check('local: the female German voice is Kerstin', spoken.length === 2 && spoken[1].voice === 'de_DE-kerstin-medium', spoken[1]);
settings.saveSettings({ language: 'en', readAloud: 'local' });
await synthesize('Good day.', 'female');
check('local: in English Lessac', spoken.at(-1)?.voice === 'en_US-lessac-high', spoken.at(-1));
settings.saveSettings({ language: 'en', readAloud: 'auto' });

const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
let answer: () => Response = () => new Response('no', { status: 500 });
globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return answer();
}) as typeof fetch;

let error = '';
await synthesize('Hello').catch((e: Error) => { error = e.message; });
check('without a key: an error, no request', error.includes('API key') && calls.length === 0, error);
check('frame: "local" is a valid choice', checkClientFrame({ type: 'settings_save', settings: { readAloud: 'local' } }).ok);

settings.saveApiKeys({ openai: 'sk-test', gemini: 'g-test' });
// OpenAI reads until 2027-01-06 (#52), and "auto" takes Gemini first: OpenAI chosen, on a day before the end
const realNow = Date.now;
Date.now = () => Date.parse('2026-12-08T12:00:00Z');
settings.saveSettings({ readAloud: 'openai' });
answer = () => new Response(Buffer.from('MP3DATA'));
const first = await synthesize('Hello there.');
const sent = calls[0];
check('OpenAI: speech endpoint, key, female voice, style with English terms', sent?.url === 'https://api.openai.com/v1/audio/speech' && sent.headers.authorization === 'Bearer sk-test'
    && sent.body.model === 'gpt-4o-mini-tts' && sent.body.voice === 'marin' && sent.body.input === 'Hello there.' && String(sent.body.instructions).includes('English words'), sent);
check('OpenAI: MP3 as base64', first.mime === 'audio/mpeg' && Buffer.from(first.data, 'base64').toString() === 'MP3DATA', first);
await synthesize('Hello there.');
check('the same text again comes from the cache', calls.length === 1, calls.length);
await synthesize('Hello there.', 'male');
check('OpenAI: a male voice is cedar, cached apart', calls.length === 2 && calls[1].body.voice === 'cedar', calls[1]?.body);

Date.now = realNow;
settings.saveSettings({ readAloud: 'gemini' });
answer = () => Response.json({ steps: [{ type: 'user_input' }, { type: 'model_output', content: [{ type: 'text', text: 'x' }, { type: 'audio', data: Buffer.from('WAVDATA').toString('base64') }] }] });
const g = await synthesize('Hello there.');
const gs = calls[2];
check('Gemini: interactions endpoint, key, female voice', gs?.url.endsWith('/v1beta/interactions') && gs.headers['x-goog-api-key'] === 'g-test'
    && JSON.stringify(gs.body).includes('"voice":"Kore"') && JSON.stringify(gs.body).includes('Hello there.'), gs);
await synthesize('Hello there.', 'male');
check('Gemini: a male voice is Charon', calls.length === 4 && JSON.stringify(calls[3].body).includes('"voice":"Charon"'), calls[3]?.body);
check('Gemini: WAV from the model output, cached apart from OpenAI', g.mime === 'audio/wav' && Buffer.from(g.data, 'base64').toString() === 'WAVDATA', g);

answer = () => Response.json({ error: { message: 'quota exceeded' } }, { status: 429 });
error = '';
await synthesize('Something new.').catch((e: Error) => { error = e.message; });
check('provider error comes back readable', error.includes('quota exceeded'), error);

settings.saveApiKeys({ elevenlabs: 'el-test', inworld: 'aW53b3JsZA==' });
settings.saveSettings({ readAloud: 'elevenlabs' });
answer = () => new Response(Buffer.from('ELMP3'));
const e1 = await synthesize('Hello there.', 'male');
const es = calls.at(-1);
check('ElevenLabs: voice in the path, MP3, key, multilingual model', es?.url === 'https://api.elevenlabs.io/v1/text-to-speech/6WwXjDDEMyNmFG95zycZ?output_format=mp3_44100_128'
    && es.headers['xi-api-key'] === 'el-test' && es.body.text === 'Hello there.' && es.body.model_id === 'eleven_multilingual_v2', es);
check('ElevenLabs: MP3 as base64', e1.mime === 'audio/mpeg' && Buffer.from(e1.data, 'base64').toString() === 'ELMP3', e1);
await synthesize('Hello again.', 'female', 'g7LVvkPWALzPxOQbF6OE');
check('ElevenLabs: the bot\'s own voice', calls.at(-1)?.url.includes('/g7LVvkPWALzPxOQbF6OE?') === true, calls.at(-1)?.url);
for (const [body, status, text] of [[{ detail: { code: 'voice_not_found', message: 'Voice not found' } }, 404, 'Voice not found'], [{ detail: [{ msg: 'field required' }] }, 422, 'field required']] as const) {
    answer = () => Response.json(body, { status });
    error = '';
    await synthesize(`New ${status}.`).catch((e: Error) => { error = e.message; });
    check(`ElevenLabs: error ${status} readable`, error.includes(text), error);
}

settings.saveSettings({ readAloud: 'inworld', language: 'de' });
answer = () => Response.json({ audioContent: Buffer.from('IWMP3').toString('base64'), usage: { processedCharactersCount: 9 } });
const i1 = await synthesize('Guten Tag.', 'female');
const is = calls.at(-1);
check('Inworld: endpoint, Basic key as stored, German female voice, model, MP3', is?.url === 'https://api.inworld.ai/tts/v1/voice' && is.headers.authorization === 'Basic aW53b3JsZA=='
    && is.body.voiceId === 'Johanna' && is.body.modelId === 'inworld-tts-2' && is.body.text === 'Guten Tag.' && JSON.stringify(is.body.audioConfig) === '{"audioEncoding":"MP3"}', is);
check('Inworld: MP3 from audioContent', i1.mime === 'audio/mpeg' && Buffer.from(i1.data, 'base64').toString() === 'IWMP3', i1);
settings.saveSettings({ language: 'en' });
await synthesize('Good day.', 'male', 'Johanna');
check('Inworld: in English Dennis; a German voice of a bot gives way there', calls.at(-1)?.body.voiceId === 'Dennis', calls.at(-1)?.body);
const before = calls.length;
const long = await synthesize(('A sentence of some length. ').repeat(120), 'male');
check('Inworld: a text over 2000 characters in two requests, the MP3s joined', calls.length === before + 2 && calls.slice(-2).every((c) => String(c.body.text).length <= 2000)
    && Buffer.from(long.data, 'base64').toString() === 'IWMP3IWMP3', calls.length - before);
answer = () => Response.json({ code: 5, message: 'Unknown voice: John not found!', details: [] }, { status: 404 });
error = '';
await synthesize('Another text.').catch((e: Error) => { error = e.message; });
check('Inworld: error readable', error.includes('Unknown voice'), error);
answer = () => Response.json({});
error = '';
await synthesize('Yet another text.').catch((e: Error) => { error = e.message; });
check('Inworld: an answer without audio is an error', error === 'The cloud voice returned no audio', error);

const cut = pieces('First sentence here. Second one follows now and goes on', 30);
check('pieces: cut after a sentence, nothing lost', cut[0] === 'First sentence here.' && cut.join(' ') === 'First sentence here. Second one follows now and goes on' && cut.every((p) => p.length <= 30), cut);
check('pieces: a word longer than the limit is cut hard', pieces('x'.repeat(25), 10).join('') === 'x'.repeat(25) && pieces('short', 10).length === 1);

check('frame: speech_get accepted, with a voice too', checkClientFrame({ type: 'speech_get', id: 'a1:0', text: 'Hello' }).ok && checkClientFrame({ type: 'speech_get', id: 'a1:0', text: 'Hello', voice: 'male' }).ok
    && !checkClientFrame({ type: 'speech_get', id: 'a1:0', text: 'Hello', voice: 'robot' }).ok);
check('frame: too long a text refused', !checkClientFrame({ type: 'speech_get', id: 'a1:0', text: 'x'.repeat(5000) }).ok);
check('frame: readAloud in the settings', checkClientFrame({ type: 'settings_save', settings: { readAloud: 'device' } }).ok
    && checkClientFrame({ type: 'settings_save', settings: { readAloud: 'inworld' } }).ok
    && !checkClientFrame({ type: 'settings_save', settings: { readAloud: 'robot' } }).ok);
check('frame: ElevenLabs and Inworld keys accepted', checkClientFrame({ type: 'settings_save', settings: {}, apiKeys: { elevenlabs: 'x', inworld: 'y' } }).ok);

fs.rmSync(dir, { recursive: true, force: true });
if (failures) process.exit(1);
