// Speech recognition on another machine of the account with a graphics card (#96):  node local/src/voice-elsewhere.test.ts
// A machine without one sends its recordings there while it is awake, transcribes itself when it fails or the machine
// setting forbids it, and a machine with one says so to every machine arriving and transcribes for them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-voice-elsewhere-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = path.resolve(import.meta.dirname, '..', '..');
process.env.MACHINE_NAME = 'desk';
const bots = await import('./bots.ts');
const { saveMachineSettings } = await import('./machine-settings.ts');
const { transcriber } = await import('./voice.ts');
const { checkPeerData } = await import('./frames.ts');
const { BotManager } = await import('./agent.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

saveMachineSettings({ voicePreload: false });
const folder = path.resolve(import.meta.dirname, '..', '..');
bots.saveBot({ id: 'ada', name: 'Ada', role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never', machine: 'desk' });

// Without Python: this machine's Whisper answers "local", its device is set by the test
let device: 'cuda' | 'cpu' | null = 'cpu';
Object.defineProperty(transcriber, 'device', { get: () => device });
const local: string[] = [];
transcriber.transcribe = async (file: string) => {
    local.push(fs.readFileSync(file, 'utf8'));
    return { text: 'local', language: 'en', duration: 1 };
};
let warmed = 0;
transcriber.warmUp = () => { warmed++; };

type Peer = { to?: string; d: { kind: string; id?: string; audio?: string; ok?: boolean; text?: string; ready?: boolean; prompt?: string } };
type Inner = { peerInbound: (from: string, d: unknown) => void; handle: (frame: unknown, cid: string) => void; updateAgents: (online: string[]) => void };
const frames: { type: string; id?: string; ok?: boolean; text?: string }[] = [];
const peers: Peer[] = [];
const m = new BotManager((f) => frames.push(f as never), (d, to) => peers.push({ to, d: d as never })) as unknown as Inner;
const wait = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const audio = (text: string) => ({ name: 'rec.webm', type: 'audio/webm', data: Buffer.from(text).toString('base64') });
const dictate = async (id: string, text: string) => {
    m.handle({ type: 'transcribe', id, chatId: 'ada', audio: audio(text) }, 'c1');
    await wait();
    return peers.filter((p) => p.d.kind === 'voice_transcribe').at(-1);
};
const answer = (id: string) => frames.find((f) => f.type === 'transcribed' && f.id === id);

m.updateAgents(['desk', 'gpu']);
// ---- no machine with a graphics card known: here
await dictate('t0', 'first');
check('no graphics card known: transcribed here', answer('t0')?.text === 'local' && local.at(-1) === 'first' && !peers.some((p) => p.d.kind === 'voice_transcribe'), answer('t0'));

// ---- the other machine says it has one: the recording goes there, its text comes back
m.peerInbound('gpu', { kind: 'voice_gpu', ready: true });
const sent = await dictate('t1', 'second');
check('sent to the machine with the graphics card, with the audio and the names to spell', sent?.to === 'gpu' && Buffer.from(sent.d.audio ?? '', 'base64').toString() === 'second' && Boolean(sent.d.prompt?.includes('Ada')), sent);
check('… valid for the receiver\'s check', checkPeerData(sent?.d).ok, checkPeerData(sent?.d));
check('… nothing transcribed here meanwhile', local.length === 1 && !answer('t1'));
m.peerInbound('gpu', { kind: 'voice_text', id: sent!.d.id, ok: true, text: 'from the gpu' });
await wait();
check('its text goes to the device that dictated', answer('t1')?.ok === true && answer('t1')?.text === 'from the gpu', answer('t1'));

// ---- it fails: this machine transcribes after all
const failed = await dictate('t2', 'third');
m.peerInbound('gpu', { kind: 'voice_text', id: failed!.d.id, ok: false, message: 'CUDA out of memory' });
await wait();
check('the other machine fails: transcribed here after all', answer('t2')?.text === 'local' && local.at(-1) === 'third', answer('t2'));

// ---- the warm-up goes to the machine that will transcribe
m.handle({ type: 'voice_warmup' }, 'c1');
check('the warm-up goes to the graphics card, not here', peers.at(-1)?.d.kind === 'voice_warmup' && peers.at(-1)?.to === 'gpu' && warmed === 0, peers.at(-1));

// ---- asleep: here
m.updateAgents(['desk']);
const before = peers.length;
await dictate('t3', 'fourth');
check('the machine with the graphics card asleep: here', answer('t3')?.text === 'local' && !peers.slice(before).some((p) => p.d.kind === 'voice_transcribe'));

// ---- the machine setting forbids it: here
m.updateAgents(['desk', 'gpu']);
m.peerInbound('gpu', { kind: 'voice_gpu', ready: true });
saveMachineSettings({ voiceElsewhere: false });
const before2 = peers.length;
await dictate('t4', 'fifth');
check('switched off in the machine settings: here', answer('t4')?.text === 'local' && !peers.slice(before2).some((p) => p.d.kind === 'voice_transcribe'));
saveMachineSettings({ voiceElsewhere: true });

// ---- this machine has a graphics card itself: here, and it says so to a machine arriving
device = 'cuda';
const before3 = peers.length;
await dictate('t5', 'sixth');
check('a graphics card here: transcribed here', answer('t5')?.text === 'local' && !peers.slice(before3).some((p) => p.d.kind === 'voice_transcribe'));
m.updateAgents(['desk', 'gpu', 'laptop']);
check('a machine arriving hears of the graphics card here', peers.some((p) => p.d.kind === 'voice_gpu' && p.d.ready === true && p.to === 'laptop'));

// ---- a recording of another machine: transcribed here, the text back, the file gone
m.peerInbound('laptop', { kind: 'voice_transcribe', id: 'r1', audio: Buffer.from('seventh').toString('base64'), ext: 'webm', language: 'en', prompt: 'Ada' });
await wait();
const back = peers.find((p) => p.d.kind === 'voice_text' && p.d.id === 'r1');
check('transcribed for the other machine, the text goes back to it', back?.to === 'laptop' && back.d.ok === true && back.d.text === 'local' && local.at(-1) === 'seventh', back);
const remote = path.join(process.env.DATA_DIR, 'voice', 'remote');
check('… the recording deleted here afterwards', !fs.existsSync(remote) || fs.readdirSync(remote).length === 0);
check('a file ending that is no file ending is refused', !checkPeerData({ kind: 'voice_transcribe', id: 'r2', audio: 'eA==', ext: '../x', language: '', prompt: '' }).ok);

if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
