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
import { MACHINE_LABEL_MAX, MACHINE_NAME_MAX, MACHINE_ORDER_MAX, REGISTRATION_FIELDS, TERMINAL_BOTS_MAX, TERMINAL_COMMAND_MAX, TERMINAL_COMMANDS_MAX,
    APPROVALS, AVATAR_MODELS, LANGUAGES, OPENFOLK_RULES, PUSH_PREVIEWS, READ_ALOUD_VOICES, SHARED_API_KEYS, TALK_MODES, type AvatarModel, type Language, type PushPreview, type ReadAloudVoice, type SharedApiKey,
    type ApprovalPolicy, type OpenFolkRule, type TalkMode,
    type SharedSettings, type SharedSettingsInput, type Snapshot,
} from '../../shared/protocol.ts';

const FILE = 'settings.json';
const KEYS_FILE = 'api-keys.json';

type StoredKeys = NonNullable<Snapshot['apiKeys']>;

/** Per account; read on every translated text. */
const cache = new Map<string, SharedSettings>();

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v);

/** Only known fields with valid values; anything else falls back to the default (missing). */
function clean(s: Omit<Partial<SharedSettings>, 'routineDigest'> & Pick<SharedSettingsInput, 'routineDigest'>): SharedSettings {
    const r: SharedSettings = { language: isLanguage(s.language) ? s.language : 'en', updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : '' };
    if (oneOf(AVATAR_MODELS, s.avatarModel)) r.avatarModel = s.avatarModel;
    if (s.voiceLanguage === '' || isLanguage(s.voiceLanguage)) r.voiceLanguage = s.voiceLanguage;
    if (Array.isArray(s.speechTerms)) r.speechTerms = cleanTerms(s.speechTerms);
    if (typeof s.gitAutoPull === 'boolean') r.gitAutoPull = s.gitAutoPull;
    if (typeof s.gitHook === 'string' && GIT_HOOK_TOKEN.test(s.gitHook)) r.gitHook = s.gitHook;
    if (typeof s.tasksAutoTick === 'boolean') r.tasksAutoTick = s.tasksAutoTick;
    // null (switched off in the app) drops it
    const clock = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    if (clock(s.routineDigest?.from) && clock(s.routineDigest?.to)) r.routineDigest = { from: s.routineDigest.from, to: s.routineDigest.to };
    if (typeof s.celebrate === 'boolean') r.celebrate = s.celebrate;
    if (typeof s.jobQueue === 'boolean') r.jobQueue = s.jobQueue;
    if (typeof s.closeQuietDays === 'number' && Number.isInteger(s.closeQuietDays) && s.closeQuietDays >= 0 && s.closeQuietDays <= 365) r.closeQuietDays = s.closeQuietDays;
    if (typeof s.restStay === 'boolean') r.restStay = s.restStay;
    if (typeof s.pauseHintTokens === 'number' && Number.isInteger(s.pauseHintTokens) && s.pauseHintTokens >= 0 && s.pauseHintTokens <= 2_000_000) r.pauseHintTokens = s.pauseHintTokens;
    if (oneOf(PUSH_PREVIEWS, s.pushPreview)) r.pushPreview = s.pushPreview;
    // OpenAI does not read any more (speech.ts): an earlier choice, or one of an older app, is "auto"
    if (oneOf(READ_ALOUD_VOICES, s.readAloud)) r.readAloud = s.readAloud === 'openai' ? 'auto' : s.readAloud;
    if (oneOf(TALK_MODES, s.talkMode)) r.talkMode = s.talkMode;
    if (oneOf(APPROVALS, s.botApproval)) r.botApproval = s.botApproval;
    if (typeof s.explain === 'boolean') r.explain = s.explain;
    // known names only, each once, in OpenFolk's order: the same choice gives the same prompt (promptSettings)
    if (Array.isArray(s.rulesOff)) r.rulesOff = OPENFOLK_RULES.filter((x) => s.rulesOff!.includes(x));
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
    if (s.terminalCommandsByBot && typeof s.terminalCommandsByBot === 'object') r.terminalCommandsByBot = cleanCommandsByBot(s.terminalCommandsByBot);
    if (Array.isArray(s.machineOrder)) r.machineOrder = cleanMachineOrder(s.machineOrder);
    if (s.machineLabels && typeof s.machineLabels === 'object' && !Array.isArray(s.machineLabels)) r.machineLabels = cleanMachineLabels(s.machineLabels);
    // '' (removed) is kept as such: a missing field means a backend before it, whose state must not take the lead away
    if (typeof s.lead === 'string') r.lead = s.lead.trim().slice(0, 200);
    return r;
}

/** The saved commands per bot: an empty list stays (the bot removed the starting list), at most TERMINAL_BOTS_MAX bots. */
function cleanCommandsByBot(map: object): Record<string, string[]> {
    const r: Record<string, string[]> = {};
    for (const [id, list] of Object.entries(map).slice(0, TERMINAL_BOTS_MAX)) {
        if (id && id.length <= 200 && Array.isArray(list)) r[id] = cleanCommands(list, TERMINAL_COMMANDS_MAX, TERMINAL_COMMAND_MAX);
    }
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

/** Shown names by relay name (lower case): trimmed, empty ones dropped (back to the relay name), at most MACHINE_ORDER_MAX. */
function cleanMachineLabels(map: object): Record<string, string> {
    const r: Record<string, string> = {};
    for (const [key, v] of Object.entries(map)) {
        const name = key.trim().toLowerCase();
        const label = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MACHINE_LABEL_MAX) : '';
        if (name && name.length <= MACHINE_NAME_MAX && label) r[name] = label;
        if (Object.keys(r).length >= MACHINE_ORDER_MAX) break;
    }
    return r;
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

/**
 * The language this machine is set to; null where it has none to tell (a container, a service without a locale). The
 * desktop app names its own in OPENFOLK_LANGUAGE: an app started from the Dock has no LANG, and Node then says English.
 */
export function machineLanguage(env: NodeJS.ProcessEnv = process.env, platform = process.platform): Language | null {
    const own = env.OPENFOLK_LANGUAGE || (platform === 'win32' ? Intl.DateTimeFormat().resolvedOptions().locale : env.LC_ALL || env.LC_MESSAGES || env.LANG || '');
    if (!own || /^(c|posix)\b/i.test(own)) return null;
    return /^de\b|^de_/i.test(own) ? 'de' : 'en';
}

/**
 * The first settings of a new installation, before any browser was there. With the machine's language they count as
 * chosen; without one they stay without a time, so the first browser gives its language (webapp receiveSettings).
 */
export function saveFirstSettings(input: SharedSettingsInput, language = machineLanguage()): void {
    if (language) saveSettings({ ...input, language });
    else store(clean({ ...loadSettings(), ...input }));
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
/** OpenFolk's recommended rules still on for the account (all unless switched off in Setup). */
export const openfolkRules = (): OpenFolkRule[] => OPENFOLK_RULES.filter((x) => !loadSettings().rulesOff?.includes(x));
/** What of the settings goes into the bots' system prompt, as one string: when it changes, the sessions need a new prompt. */
export const promptSettings = (): string => {
    const off = loadSettings().rulesOff ?? [];
    return `${loadSettings().language}${explainMode() ? ' explain' : ''}${off.length ? ` off:${off.join(',')}` : ''}`;
};
export const gitAutoPull = (): boolean => loadSettings().gitAutoPull ?? true;
/** A task of the tasks.md is ticked off when the chat working on it ends with nothing open for the user (on by default). */
export const tasksAutoTick = (): boolean => loadSettings().tasksAutoTick ?? true;
/** A job for a busy bot waits in its main chat instead of a new conversation (SharedSettings.jobQueue). */
export const jobQueue = (): boolean => loadSettings().jobQueue ?? false;
/** After how many days without a message further chats close by themselves; 0 = never (SharedSettings.closeQuietDays). */
export const closeQuietDays = (): number => loadSettings().closeQuietDays ?? 0;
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
