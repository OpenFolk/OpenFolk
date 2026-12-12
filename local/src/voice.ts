// Turn voice messages into text, locally with faster-whisper (local/tools/transcribe.py).
// With the machine setting voicePreload (the default) the Python service starts with the backend and keeps the model
// loaded for good: a cold start costs far longer than the transcription itself. Without it the service starts with the
// first voice message (or the start of a recording) and is stopped after a longer idle time, freeing the memory.

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { LANGUAGES } from '../../shared/protocol.ts';
import { config, projectRoot } from './config.ts';
import { t } from './i18n.ts';
import { machineSettings } from './machine-settings.ts';
import { voicePython, voiceStatus, voiceWorked } from './voice-setup.ts';

const SCRIPT = path.join(projectRoot, 'local', 'tools', 'transcribe.py');
const IDLE_MIN = 30;
/**
 * Right after a machine starts or wakes, loading Python, the CUDA libraries and 1.6 GB of model from a cold disk takes
 * minutes; with three, the first voice message after waking failed while Whisper was still loading.
 */
const START_TIMEOUT_S = 10 * 60;
/** A preload that failed (often the graphics card not ready yet after waking) is tried again this often, this far apart. */
const PRELOAD_RETRIES = 3;
const PRELOAD_RETRY_S = 90;
/** A model not on the machine yet is downloaded at the start (up to 1.6 GB); transcribe.py says so first. */
const DOWNLOAD_TIMEOUT_S = 30 * 60;
const JOB_TIMEOUT_S = 180;

export interface Transcript {
    text: string;
    language: string;
    duration: number;
}

interface Pending {
    resolve: (t: Transcript) => void;
    reject: (e: Error) => void;
    timer: NodeJS.Timeout;
}

function python(): string {
    return voicePython() ?? 'python';
}

/**
 * Environment of the Python service: model and device from the machine settings, nothing from the backend's own
 * environment. Without a model it picks large-v3-turbo, or small without a graphics card.
 */
function whisperEnv(): NodeJS.ProcessEnv {
    const { WHISPER_MODEL: _m, WHISPER_DEVICE: _d, WHISPER_LANGUAGE: _l, ...env } = process.env;
    const s = machineSettings();
    return { ...env, PYTHONIOENCODING: 'utf-8', WHISPER_DEVICE: s.voiceDevice, ...(s.voiceModel ? { WHISPER_MODEL: s.voiceModel } : {}) };
}

function log(text: string): void {
    console.log(`${new Date().toTimeString().slice(0, 8)} voice: ${text}`);
}

const seconds = (ms: number): string => (ms / 1000).toFixed(1);

class Transcriber {
    private proc: ChildProcessWithoutNullStreams | null = null;
    private ready: Promise<void> | null = null;
    private pending = new Map<string, Pending>();
    private buffer = '';
    private idle: NodeJS.Timeout | null = null;
    private loadedOn: 'cuda' | 'cpu' | null = null;
    private deviceListeners = new Set<() => void>();

    /**
     * Where the model ran when it last loaded, kept while the service sleeps (no voicePreload), so the other machines
     * can count on a graphics card here (#96); null until it has loaded once or after the device setting changed.
     */
    get device(): 'cuda' | 'cpu' | null {
        return this.loadedOn;
    }

    onDeviceChange(fn: () => void): () => void {
        this.deviceListeners.add(fn);
        return () => this.deviceListeners.delete(fn);
    }

    /** The device setting changed: the next load tells again. */
    forgetDevice(): void {
        this.setDevice(null);
    }

    private setDevice(d: 'cuda' | 'cpu' | null): void {
        if (d === this.loadedOn) return;
        this.loadedOn = d;
        for (const fn of this.deviceListeners) fn();
    }

    private start(): Promise<void> {
        if (this.ready) return this.ready;
        const since = Date.now();
        this.ready = new Promise<void>((resolve, reject) => {
            const proc = spawn(python(), ['-u', SCRIPT], { env: whisperEnv(), windowsHide: true });
            this.proc = proc;
            let startTimer = setTimeout(() => reject(new Error(t('voice.startTimeout'))), START_TIMEOUT_S * 1000);
            let errorText = '';
            proc.stderr.on('data', (d: Buffer) => { errorText = (errorText + d.toString()).slice(-2000); });
            proc.stdout.on('data', (d: Buffer) => {
                this.buffer += d.toString('utf8');
                let i: number;
                while ((i = this.buffer.indexOf('\n')) >= 0) {
                    const line = this.buffer.slice(0, i).trim();
                    this.buffer = this.buffer.slice(i + 1);
                    if (!line) continue;
                    let m: Record<string, unknown>;
                    try {
                        m = JSON.parse(line) as Record<string, unknown>;
                    } catch {
                        continue;
                    }
                    if ('downloading' in m) {
                        clearTimeout(startTimer);
                        startTimer = setTimeout(() => reject(new Error(t('voice.downloadTimeout', { model: String(m.downloading) }))), DOWNLOAD_TIMEOUT_S * 1000);
                        log(`downloading the speech model ${String(m.downloading)} first (up to 1.6 GB)`);
                        continue;
                    }
                    if ('ready' in m) {
                        clearTimeout(startTimer);
                        if (m.ready) {
                            log(`Whisper ready (${String(m.model)} on ${String(m.device)}) after ${seconds(Date.now() - since)} s`);
                            this.setDevice(String(m.device).startsWith('cuda') ? 'cuda' : 'cpu');
                            if (m.note) log(String(m.note));
                            resolve();
                        } else {
                            reject(new Error(`${String(m.error ?? 'Whisper cannot be loaded')} (Python: ${python()})`));
                        }
                        continue;
                    }
                    const o = this.pending.get(String(m.id));
                    if (!o) continue;
                    clearTimeout(o.timer);
                    this.pending.delete(String(m.id));
                    if (m.error) o.reject(new Error(String(m.error)));
                    else o.resolve({ text: String(m.text ?? ''), language: String(m.language ?? ''), duration: Number(m.duration ?? 0) });
                }
            });
            proc.on('error', (e) => {
                clearTimeout(startTimer);
                reject(new Error(t('voice.pythonFailed', { python: python(), error: e.message })));
            });
            proc.on('exit', (code) => {
                clearTimeout(startTimer);
                const reason = new Error(`Whisper exited (code ${code})${errorText ? `: ${errorText.trim().split('\n').pop()}` : ''}`);
                reject(reason);
                for (const o of this.pending.values()) {
                    clearTimeout(o.timer);
                    o.reject(reason);
                }
                this.pending.clear();
                this.proc = null;
                this.ready = null;
                this.buffer = '';
            });
        });
        // Failed start: start again on the next attempt
        this.ready.catch(() => { this.ready = null; this.proc?.kill(); });
        return this.ready;
    }

    /** Loads the model while recording is still in progress; without a following voice message the idle limit applies. */
    warmUp(): void {
        this.idleLater();
        this.start().catch(() => { /* the transcription reports the error itself */ });
    }

    private retry: NodeJS.Timeout | null = null;

    /** Loads the model for good (voicePreload); a failed start is tried again a few times, the reason in the log. */
    private keepLoaded(left = PRELOAD_RETRIES): void {
        this.idleLater();
        this.start().catch((e: Error) => {
            if (!machineSettings().voicePreload || left <= 0) {
                log(`Whisper not loaded: ${e.message}`);
                return;
            }
            log(`Whisper not loaded (${e.message}), trying again in ${PRELOAD_RETRY_S} s`);
            if (this.retry) clearTimeout(this.retry);
            this.retry = setTimeout(() => { this.retry = null; if (!this.ready) this.keepLoaded(left - 1); }, PRELOAD_RETRY_S * 1000);
        });
    }

    /** Stops the service after IDLE_MIN without work, unless the machine keeps the model loaded (voicePreload). */
    idleLater(): void {
        if (this.idle) clearTimeout(this.idle);
        this.idle = machineSettings().voicePreload ? null : setTimeout(() => this.stop(), IDLE_MIN * 60_000);
    }

    /**
     * At the start of the backend: load the model right away where Whisper is set up (own Python environment or
     * WHISPER_PYTHON), so the first voice message after waking the machine does not wait for the cold start.
     * Switched off in the machine settings (machines that need the graphics memory otherwise, tests).
     */
    preload(): void {
        if (!machineSettings().voicePreload) return;
        // voiceStatus() also finds a Python of the system that has faster-whisper
        void voiceStatus().then((s) => {
            if (s.state !== 'ready') return;
            log('loading Whisper at start');
            this.keepLoaded();
        });
    }

    /** `language`: en, de, or '' to detect it. `prompt`: names and terms Whisper should spell as written. */
    async transcribe(file: string, language = '', prompt = ''): Promise<Transcript> {
        if (this.idle) clearTimeout(this.idle);
        const since = Date.now();
        const cold = !this.ready;
        // Not set up: say so at once instead of starting some Python and waiting minutes for it
        if (!this.ready) {
            const s = await voiceStatus();
            if (s.state === 'unavailable') throw new Error(t('voice.unavailable', { machine: config.machine.toUpperCase() }));
            if (s.state === 'installing') throw new Error(t('voice.installing', { machine: config.machine.toUpperCase() }));
            if (!voicePython()) throw new Error(t('voice.notSetUp', { machine: config.machine.toUpperCase() }));
        }
        await this.start();
        const waited = Date.now() - since;
        const id = randomUUID();
        const result = new Promise<Transcript>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(id);
                reject(new Error(t('voice.tooSlow')));
            }, JOB_TIMEOUT_S * 1000);
            this.pending.set(id, { resolve, reject, timer });
        });
        // Detected automatically, Whisper picks only among the app's languages: a short recording was taken for French
        // now and then and came out translated ("Oui, elle est close")
        const languages = language ? {} : { languages: LANGUAGES };
        this.proc!.stdin.write(JSON.stringify({ id, path: file, language, ...languages, ...(prompt ? { prompt } : {}) }) + '\n');
        try {
            const x = await result;
            const model = waited >= 100 ? `, ${seconds(waited)} s of it waiting for the model${cold ? ' (cold start)' : ''}` : '';
            log(`${seconds(x.duration * 1000)} s of audio transcribed in ${seconds(Date.now() - since)} s${model}`);
            // whatever an earlier check found: it works, the app's microphone is free
            voiceWorked();
            return x;
        } finally {
            this.idleLater();
        }
    }

    stop(): void {
        if (this.idle) clearTimeout(this.idle);
        this.idle = null;
        if (this.retry) clearTimeout(this.retry);
        this.retry = null;
        this.proc?.stdin.end();
        this.proc?.kill();
    }
}

export const transcriber = new Transcriber();
