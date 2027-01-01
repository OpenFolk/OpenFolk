// Settings of this machine that the app changes (settings page, main account only): the engines and their sign-in, shutting down,
// handing chats over, voice messages, the git token for pushing. Stored in machine-settings.json at the root of the
// data folder and not synced: each machine has its own. The engines' keys and the git token live apart
// (anthropic-key, engine-key-<engine>, git-push-token) and never leave this machine. What runs commands or draws a security line (scripts,
// commands, allowed folders) stays in the .env, so no frame of a paired device changes it; a bot adds an allowed folder
// with set_settings, behind a card (decided by the user on 2026-12-23, settings-bot.ts).

import fs from 'node:fs';
import { cleanEndpointUrl } from './endpoint-url.ts';
import { gitPushCredentials } from './git.ts';
import { dataPath, PRIVATE, readMachineJson, secureDataDir, writeMachineJson } from './store.ts';
import {
    AFTER_WAKE, CLAUDE_AUTH_MODES, CLAUDE_FALLBACK, ENGINE_AUTH_MODES, HANDOVER_IDES, KEY_ENGINES, MACHINE_SETTINGS_DEFAULT, MACHINE_SETTINGS_MAX, OTHER_ENGINES, SETUP_QUESTIONS, VOICE_DEVICES, VOICE_MODELS,
    gitHostOf, type Engine, type KeyEngine, type MachineSettings, type SetupQuestion,
} from '../../shared/protocol.ts';

const FILE = 'machine-settings.json';
const KEY_FILE = 'anthropic-key';
const GIT_TOKEN_FILE = 'git-push-token';

let cached: MachineSettings | null = null;

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v);

const ENGINES: readonly Engine[] = ['claude', ...OTHER_ENGINES];

/** Known engines once each; all of them switched off is a new installation before the user picks. */
function cleanDisabled(v: unknown): Engine[] {
    if (!Array.isArray(v)) return [];
    return ENGINES.filter((e) => v.includes(e));
}

function cleanEngineAuth(v: unknown): MachineSettings['engineAuth'] {
    if (!v || typeof v !== 'object') return {};
    const r = v as Record<string, unknown>;
    return Object.fromEntries(KEY_ENGINES.filter((e) => oneOf(ENGINE_AUTH_MODES, r[e])).map((e) => [e, r[e]]));
}

/** Only known fields with valid values; anything else is the default. */
export function cleanMachineSettings(s: Partial<Record<keyof MachineSettings, unknown>>): MachineSettings {
    const d = MACHINE_SETTINGS_DEFAULT;
    const bool = (k: keyof MachineSettings) => (typeof s[k] === 'boolean' ? s[k] : d[k]) as boolean;
    const num = (k: keyof typeof MACHINE_SETTINGS_MAX) => {
        const v = s[k];
        return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MACHINE_SETTINGS_MAX[k] ? v : d[k];
    };
    return {
        claudeAuth: oneOf(CLAUDE_AUTH_MODES, s.claudeAuth) ? s.claudeAuth : d.claudeAuth,
        claudeFallback: oneOf(CLAUDE_FALLBACK, s.claudeFallback) ? s.claudeFallback : d.claudeFallback,
        claudeKeyBudgetUsd: num('claudeKeyBudgetUsd'),
        claudeKeyBudgetMonthUsd: num('claudeKeyBudgetMonthUsd'),
        engineAuth: cleanEngineAuth(s.engineAuth),
        disabledEngines: cleanDisabled(s.disabledEngines),
        shutdown: bool('shutdown'),
        shutdownDelaySeconds: num('shutdownDelaySeconds'),
        afterWake: oneOf(AFTER_WAKE, s.afterWake) ? s.afterWake : d.afterWake,
        afterWakeSeconds: num('afterWakeSeconds'),
        afterWakeWaitMinutes: num('afterWakeWaitMinutes'),
        idleMinutes: num('idleMinutes'),
        handoverIde: bool('handoverIde'),
        handoverTerminal: bool('handoverTerminal'),
        handoverDesktop: bool('handoverDesktop'),
        handoverIdeApp: oneOf(HANDOVER_IDES, s.handoverIdeApp) ? s.handoverIdeApp : d.handoverIdeApp,
        voiceModel: oneOf(VOICE_MODELS, s.voiceModel) ? s.voiceModel : d.voiceModel,
        voiceDevice: oneOf(VOICE_DEVICES, s.voiceDevice) ? s.voiceDevice : d.voiceDevice,
        voicePreload: bool('voicePreload'),
        voiceElsewhere: bool('voiceElsewhere'),
        gitPushUser: typeof s.gitPushUser === 'string' ? s.gitPushUser.trim() : d.gitPushUser,
        gitPushHost: typeof s.gitPushHost === 'string' && /^[a-z0-9.:-]*$/i.test(gitHostOf(s.gitPushHost)) ? gitHostOf(s.gitPushHost) : d.gitPushHost,
        claudeAiConnectors: bool('claudeAiConnectors'),
        botFolder: typeof s.botFolder === 'string' ? s.botFolder.trim().replace(/\\/g, '/') : d.botFolder,
        botBrowser: bool('botBrowser'),
        botBrowserHidden: bool('botBrowserHidden'),
        botBrowserShared: bool('botBrowserShared'),
        knowledgeFolder: typeof s.knowledgeFolder === 'string' ? s.knowledgeFolder.trim().replace(/\\/g, '/') : d.knowledgeFolder,
        documentsFolder: typeof s.documentsFolder === 'string' ? s.documentsFolder.trim().replace(/\\/g, '/') : d.documentsFolder,
        endpointUrl: typeof s.endpointUrl === 'string' ? cleanEndpointUrl(s.endpointUrl) : d.endpointUrl,
        endpointModels: typeof s.endpointModels === 'string' ? s.endpointModels.trim() : d.endpointModels,
        setupQuestions: Array.isArray(s.setupQuestions) ? SETUP_QUESTIONS.filter((q) => (s.setupQuestions as unknown[]).includes(q)) : d.setupQuestions,
    };
}

/** The engines OpenFolk knew of before machine-settings.json noted them (`knownEngines`, since Hermes). */
const ENGINES_BEFORE_NOTED: readonly Engine[] = ['claude', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode'];

/**
 * An engine added after a machine stored its choice starts off there: the user switched on what there was, and a
 * machine still waiting for the choice (all off) must keep waiting. The file notes the engines known at each save.
 */
export function withNewEnginesOff(raw: Partial<Record<keyof MachineSettings | 'knownEngines', unknown>>): Partial<Record<keyof MachineSettings, unknown>> {
    if (!Array.isArray(raw.disabledEngines)) return raw;
    const known = Array.isArray(raw.knownEngines) ? raw.knownEngines : ENGINES_BEFORE_NOTED;
    const added = ENGINES.filter((e) => !known.includes(e));
    return added.length ? { ...raw, disabledEngines: [...raw.disabledEngines, ...added] } : raw;
}

export function machineSettings(): MachineSettings {
    cached ??= cleanMachineSettings(withNewEnginesOff(readMachineJson<Partial<Record<keyof MachineSettings | 'knownEngines', unknown>>>(FILE, {})));
    return cached;
}

/** Takes over the fields given (checked by frames.ts). */
export function saveMachineSettings(input: Partial<MachineSettings>): MachineSettings {
    const s = cleanMachineSettings({ ...machineSettings(), ...input });
    writeMachineJson(FILE, { ...s, knownEngines: ENGINES });
    cached = s;
    return s;
}

function readSecret(file: string): string {
    try {
        return fs.readFileSync(dataPath(file), 'utf8').trim();
    } catch {
        return '';
    }
}

function saveSecret(file: string, value: string): void {
    const v = value.trim();
    if (!v) {
        fs.rmSync(dataPath(file), { force: true });
        return;
    }
    secureDataDir();
    fs.writeFileSync(dataPath(file), v, { mode: PRIVATE });
}

/** The API key for the Claude sessions ('' = none). */
export const anthropicKey = (): string => readSecret(KEY_FILE);
/** Stores a new key, '' removes it. */
export const saveAnthropicKey = (key: string): void => saveSecret(KEY_FILE, key);

/** The key an engine besides Claude runs on in 'apikey' mode ('' = none). */
export const engineKey = (engine: KeyEngine): string => readSecret(`engine-key-${engine}`);
export const saveEngineKey = (engine: KeyEngine, key: string): void => saveSecret(`engine-key-${engine}`, key);

export const engineEnabled = (engine: Engine): boolean => !machineSettings().disabledEngines.includes(engine);
/** Every engine switched off: the machine waits for the user's choice. */
export const noEngine = (): boolean => machineSettings().disabledEngines.length === ENGINES.length;

/**
 * A new data folder starts with every engine off, so the user switches on only their own. The default stays "all on":
 * machines from before the choice have no machine-settings.json and must not lose their engines. Claude Code already
 * signed in on this computer is a choice made: then Claude alone is on and the first steps skip the question.
 * Either way the first steps ask for what the bots need besides (setupQuestions). Returns whether Claude was on.
 */
export async function startWithoutEngines(claudeSignedIn: () => Promise<boolean> = async () => false): Promise<boolean> {
    if (fs.existsSync(dataPath(FILE))) return false;
    const claude = await claudeSignedIn().catch(() => false);
    saveMachineSettings({ disabledEngines: ENGINES.filter((e) => !claude || e !== 'claude'), setupQuestions: [...SETUP_QUESTIONS] });
    return claude;
}

/** Ends the first steps' questions once everything they still ask for is there (`done`), so none comes back later. */
export function closeSetupQuestions(done: Record<SetupQuestion, boolean>): void {
    const open = machineSettings().setupQuestions;
    if (open.length && open.every((q) => done[q])) saveMachineSettings({ setupQuestions: [] });
}

/** The token for pushing to gitPushHost ('' = none). */
export const gitPushToken = (): string => readSecret(GIT_TOKEN_FILE);
export const saveGitPushToken = (token: string): void => saveSecret(GIT_TOKEN_FILE, token);

/** Puts the git token into this process's environment (at start and after a change); sessions started later inherit it. */
export function applyGitPush(): boolean {
    const s = machineSettings();
    return gitPushCredentials(process.env, { user: s.gitPushUser, host: s.gitPushHost, token: gitPushToken() });
}

/** Forget the cached state (tests that switch DATA_DIR). */
export function resetMachineSettingsCache(): void {
    cached = null;
}
