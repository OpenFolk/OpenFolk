// Settings shared by all devices and machines of an account: the language of the UI and the bots' answers, the image
// model for profile pictures, the language of voice messages, the git fast-forward, what app notifications show, the
// approval level of new bots, the explain mode of the bots' system prompt and the commands saved in the terminal.
// Stored in settings.json, synced in the snapshot; the newer `updatedAt` wins. The API keys for the image models
// live apart in api-keys.json: a browser only learns whether one is stored, and they travel to the other machines
// only in encrypted sync.

import { e2eEnabled } from './e2e.ts';
import { cleanTerms, DEFAULT_SPEECH_TERMS } from './speech-terms.ts';
import { setLanguageSource } from './i18n.ts';
import { currentAccount, readJson, writeJson } from './store.ts';
import { cleanCommands } from './terminal.ts';
import { MACHINE_NAME_MAX, MACHINE_ORDER_MAX, REGISTRATION_FIELDS, TERMINAL_COMMAND_MAX, TERMINAL_COMMANDS_MAX,
    APPROVALS, AVATAR_MODELS, LANGUAGES, PUSH_PREVIEWS, READ_ALOUD_VOICES, SHARED_API_KEYS, TALK_MODES, type AvatarModel, type Language, type PushPreview, type ReadAloudVoice, type SharedApiKey,
    type ApprovalPolicy, type TalkMode,
    type SharedSettings, type SharedSettingsInput, type Snapshot,
} from '../../shared/protocol.ts';

const FILE = 'settings.json';
const KEYS_FILE = 'api-keys.json';

type StoredKeys = NonNullable<Snapshot['apiKeys']>;

/** Per account; read on every translated text. */
const cache = new Map<string, SharedSettings>();

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v);

/** Only known fields with valid values; anything else falls back to the default (missing). */
function clean(s: Partial<SharedSettings>): SharedSettings {
    const r: SharedSettings = { language: isLanguage(s.language) ? s.language : 'en', updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : '' };
    if (oneOf(AVATAR_MODELS, s.avatarModel)) r.avatarModel = s.avatarModel;
    if (s.voiceLanguage === '' || isLanguage(s.voiceLanguage)) r.voiceLanguage = s.voiceLanguage;
    if (Array.isArray(s.speechTerms)) r.speechTerms = cleanTerms(s.speechTerms);
    if (typeof s.gitAutoPull === 'boolean') r.gitAutoPull = s.gitAutoPull;
    if (typeof s.gitHook === 'string' && GIT_HOOK_TOKEN.test(s.gitHook)) r.gitHook = s.gitHook;
    if (typeof s.tasksAutoTick === 'boolean') r.tasksAutoTick = s.tasksAutoTick;
    if (oneOf(PUSH_PREVIEWS, s.pushPreview)) r.pushPreview = s.pushPreview;
    if (oneOf(READ_ALOUD_VOICES, s.readAloud)) r.readAloud = s.readAloud;
    if (oneOf(TALK_MODES, s.talkMode)) r.talkMode = s.talkMode;
    if (oneOf(APPROVALS, s.botApproval)) r.botApproval = s.botApproval;
    if (typeof s.explain === 'boolean') r.explain = s.explain;
    if (typeof s.catalog === 'boolean') r.catalog = s.catalog;
    if (s.registrationProfile && typeof s.registrationProfile === 'object') {
        const p: Record<string, string> = {};
        for (const k of REGISTRATION_FIELDS) {
            const v = (s.registrationProfile as Record<string, unknown>)[k];
            if (typeof v === 'string' && v.trim()) p[k] = v.trim().slice(0, 500);
        }
        if (Object.keys(p).length) r.registrationProfile = p;
    }
    if (Array.isArray(s.terminalCommands)) r.terminalCommands = cleanCommands(s.terminalCommands, TERMINAL_COMMANDS_MAX, TERMINAL_COMMAND_MAX);
    if (Array.isArray(s.machineOrder)) r.machineOrder = cleanMachineOrder(s.machineOrder);
    // '' (removed) is kept as such: a missing field means a backend before it, whose state must not take the lead away
    if (typeof s.lead === 'string') r.lead = s.lead.trim().slice(0, 200);
    return r;
}

/** Machine names as the relay knows them (lower case), each once, in the order given. */
function cleanMachineOrder(list: unknown[]): string[] {
    const seen = new Set<string>();
    for (const v of list) {
        if (typeof v !== 'string') continue;
        const name = v.trim().toLowerCase();
        if (name && name.length <= MACHINE_NAME_MAX) seen.add(name);
        if (seen.size >= MACHINE_ORDER_MAX) break;
    }
    return [...seen];
}

export function loadSettings(): SharedSettings {
    const hit = cache.get(currentAccount());
    if (hit) return hit;
    const fresh = clean(readJson<Partial<SharedSettings>>(FILE, {}));
    cache.set(currentAccount(), fresh);
    return fresh;
}

function store(s: SharedSettings): void {
    writeJson(FILE, s);
    cache.set(currentAccount(), s);
}

export function isLanguage(l: unknown): l is Language {
    return oneOf(LANGUAGES, l);
}

export function saveLanguage(language: Language): SharedSettings {
    if (!isLanguage(language)) throw new Error(`Unknown language: ${String(language)}`);
    return saveSettings({ language });
}

/** A webhook token as hooks.ts makes them (base64url), the form the relay accepts. */
const GIT_HOOK_TOKEN = /^[A-Za-z0-9_-]{24,64}$/;

/** The account's webhook for pushes: a new token, or none (''). Not a field a browser sets: the backend makes it. */
export function saveGitHook(token: string): SharedSettings {
    const { gitHook: _old, ...rest } = loadSettings();
    const s = clean({ ...rest, ...(token ? { gitHook: token } : {}), updatedAt: new Date().toISOString() });
    store(s);
    return s;
}

/** Takes over the fields given (checked by frames.ts); the result has a new `updatedAt`. */
export function saveSettings(input: SharedSettingsInput): SharedSettings {
    const s = clean({ ...loadSettings(), ...input, updatedAt: new Date().toISOString() });
    store(s);
    return s;
}

/**
 * What a bot may change of the shared settings with set_settings: data it would otherwise have to ask the user to
 * type. Never API keys, approval levels or what decides what reaches other people (push preview, git fast-forward).
 */
export const BOT_SETTINGS = ['registration_profile', 'speech_terms'] as const;

/**
 * The settings_save input for set_settings and the fields it touches: registration fields merge into the current
 * profile ('' clears one), speech terms replace the list. A string = refused, nothing to save. Checked here and not
 * only by the tool's schema: the other engines hand the arguments over unparsed.
 */
export function botSettingsInput(args: Record<string, unknown>): { input: SharedSettingsInput; fields: (typeof BOT_SETTINGS)[number][] } | string {
    const unknown = Object.keys(args).filter((k) => args[k] !== undefined && !oneOf(BOT_SETTINGS, k));
    if (unknown.length) return `${unknown.join(', ')} cannot be set by a bot; only ${BOT_SETTINGS.join(' and ')}. The user changes everything else in the settings.`;
    const input: SharedSettingsInput = {};
    const fields: (typeof BOT_SETTINGS)[number][] = [];
    const profile = args.registration_profile;
    if (profile !== undefined) {
        if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return 'registration_profile must be an object of fields.';
        const given = profile as Record<string, unknown>;
        const wrong = Object.keys(given).filter((k) => !oneOf(REGISTRATION_FIELDS, k) || typeof given[k] !== 'string');
        if (wrong.length) return `Not a field of the registration profile, or not text: ${wrong.join(', ')}. Fields: ${REGISTRATION_FIELDS.join(', ')}.`;
        const p: Record<string, string> = { ...loadSettings().registrationProfile };
        for (const k of REGISTRATION_FIELDS) {
            if (!(k in given)) continue;
            const v = (given[k] as string).trim();
            if (v) p[k] = v.slice(0, 500);
            else delete p[k];
        }
        input.registrationProfile = p;
        fields.push('registration_profile');
    }
    if (args.speech_terms !== undefined) {
        if (!Array.isArray(args.speech_terms) || args.speech_terms.some((x) => typeof x !== 'string')) return 'speech_terms must be a list of words.';
        input.speechTerms = cleanTerms(args.speech_terms).slice(0, 40);
        fields.push('speech_terms');
    }
    if (!fields.length) return `Nothing to set: give ${BOT_SETTINGS.join(' or ')}.`;
    return { input, fields };
}

/** Take over the settings of another machine if they are newer; true = changed. */
export function mergeSettings(other: SharedSettings | undefined): boolean {
    if (!other || typeof other.updatedAt !== 'string' || !other.updatedAt || other.updatedAt <= loadSettings().updatedAt) return false;
    if (!isLanguage(other.language)) return false;
    const own = loadSettings().lead;
    store(clean(other.lead === undefined && own !== undefined ? { ...other, lead: own } : other));
    return true;
}

/** What browsers get: the settings and which API keys are stored. */
export function settingsForBrowser(): SharedSettings {
    const keys = storedKeys().keys;
    return { ...loadSettings(), apiKeys: Object.fromEntries(SHARED_API_KEYS.map((k) => [k, Boolean(keys[k])])) };
}

export const avatarModel = (): AvatarModel => loadSettings().avatarModel ?? 'gemini-3.1-flash-image';
export const voiceLanguage = (): '' | Language => loadSettings().voiceLanguage ?? '';
export const speechTerms = (): string[] => loadSettings().speechTerms ?? DEFAULT_SPEECH_TERMS;
export const talkMode = (): TalkMode => loadSettings().talkMode ?? 'app';
/** The approval level a new bot starts with. */
export const botApproval = (): ApprovalPolicy => loadSettings().botApproval ?? 'risky';
/** Explain mode: the bots' system prompt asks for plain-language notes before and after every change (off by default). */
export const explainMode = (): boolean => loadSettings().explain ?? false;
/** What of the settings goes into the bots' system prompt, as one string: when it changes, the sessions need a new prompt. */
export const promptSettings = (): string => `${loadSettings().language}${explainMode() ? ' explain' : ''}`;
export const gitAutoPull = (): boolean => loadSettings().gitAutoPull ?? true;
/** A task of the tasks.md is ticked off when the chat working on it ends with nothing open for the user (on by default). */
export const tasksAutoTick = (): boolean => loadSettings().tasksAutoTick ?? true;
export const pushPreview = (): PushPreview => loadSettings().pushPreview ?? 'title';
export const readAloudVoice = (): ReadAloudVoice => loadSettings().readAloud ?? 'auto';

// ------------------------------------------------------------------ API keys

function storedKeys(): StoredKeys {
    const k = readJson<Partial<StoredKeys>>(KEYS_FILE, {});
    const keys: StoredKeys['keys'] = {};
    for (const name of SHARED_API_KEYS) if (typeof k.keys?.[name] === 'string' && k.keys[name]) keys[name] = k.keys[name];
    return { keys, updatedAt: typeof k.updatedAt === 'string' ? k.updatedAt : '' };
}

export function apiKey(name: SharedApiKey): string {
    return storedKeys().keys[name] ?? '';
}

/** New keys ('' removes one); true = something changed. */
export function saveApiKeys(input: Partial<Record<SharedApiKey, string>>): boolean {
    const current = storedKeys();
    const keys = { ...current.keys };
    for (const name of SHARED_API_KEYS) {
        const v = input[name]?.trim();
        if (v === undefined) continue;
        if (v) keys[name] = v;
        else delete keys[name];
    }
    if (JSON.stringify(keys) === JSON.stringify(current.keys)) return false;
    writeJson(KEYS_FILE, { keys, updatedAt: new Date().toISOString() });
    return true;
}

/** The keys for the snapshot: only when the sync is encrypted, otherwise the relay could read them. */
export function keysForSync(): StoredKeys | undefined {
    if (!e2eEnabled) return undefined;
    const k = storedKeys();
    return k.updatedAt ? k : undefined;
}

/** Keys from another machine if they are newer; true = changed. */
export function mergeApiKeys(other: StoredKeys | undefined): boolean {
    if (!e2eEnabled || !other || typeof other.updatedAt !== 'string' || other.updatedAt <= storedKeys().updatedAt) return false;
    const keys: StoredKeys['keys'] = {};
    for (const name of SHARED_API_KEYS) if (typeof other.keys?.[name] === 'string' && other.keys[name]) keys[name] = other.keys[name];
    writeJson(KEYS_FILE, { keys, updatedAt: other.updatedAt });
    return true;
}

/** Forget the cached state (tests that switch DATA_DIR). */
export function resetSettingsCache(): void {
    cache.clear();
}

setLanguageSource(() => loadSettings().language);
