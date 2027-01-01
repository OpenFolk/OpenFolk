// What a chat set to an engine's default really runs on, and setting that default. OpenFolk starts such a session
// without a model, and the engine takes the model of its own settings before its built-in default. Claude:
// ANTHROPIC_MODEL (also from the `env` of its settings), then `model` in the folder's .claude/settings.local.json and .claude/settings.json, then in the
// user's settings.json (which `/model` in a terminal writes). Codex: `model` at the top of its config.toml. The model
// lists of both do not say so: their default entry always points at the built-in default, so the app named one model
// while another one ran (report of a user, 2026-12-10). Here the same order is read, the lists' default is pointed at
// the configured model, and a bot folder that names another one is reported per bot.

import fs from 'node:fs';
import path from 'node:path';
import { claudeConfigDir } from './engine-home.ts';
import { readJson, writeJson } from './store.ts';
import { EFFORT_LEVELS, PLAN_MODEL, type EffortLevel, type ModelInfo } from '../../shared/protocol.ts';

/** The non-empty text, trimmed; undefined for anything else. */
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** What a settings file says about the model: its `model` and `env.ANTHROPIC_MODEL` ('' = emptied there, null = not named). */
function settingsModel(file: string): { model?: string; env: string | null } {
    const s = settingsJson(file);
    const env = (s?.env && typeof s.env === 'object' ? s.env : {}) as Record<string, unknown>;
    return { model: text(s?.model), env: typeof env.ANTHROPIC_MODEL === 'string' ? env.ANTHROPIC_MODEL.trim() : null };
}

/**
 * The model of settings files (the strongest first) as Claude Code takes it (tried out, 2026-12-30): the `env` of
 * any of them goes over the process's environment, an emptied one too, and ANTHROPIC_MODEL over every `model`.
 */
function modelOf(files: string[], env: NodeJS.ProcessEnv): string | undefined {
    const said = files.map(settingsModel);
    const inSettings = said.find((s) => s.env !== null)?.env;
    return text(inSettings ?? env.ANTHROPIC_MODEL) ?? said.find((s) => s.model)?.model;
}

/** The model the machine's Claude settings name for every folder: the environment, then the user's settings. */
export function machineDefaultModel(env: NodeJS.ProcessEnv = process.env, claudeDir = claudeConfigDir()): string | undefined {
    return modelOf([path.join(claudeDir, 'settings.json')], env);
}

/** The model a session in `folder` set to 'default' starts on; undefined = the CLI's built-in default. */
export function claudeDefaultModel(folder: string, env: NodeJS.ProcessEnv = process.env, claudeDir = claudeConfigDir()): string | undefined {
    const own = folder ? ['settings.local.json', 'settings.json'].map((f) => path.join(folder, '.claude', f)) : [];
    return modelOf([...own, path.join(claudeDir, 'settings.json')], env);
}

/** A model name without the mark of the large context window: a session on 'fable[1m]' reports plain Fable. */
export const withoutWindow = (model: string): string => model.replace(/\[1m\]$/i, '');

/** What a model named in the settings resolves to: the list's entry of that name (an alias like 'fable'), else itself. */
export function resolveSettingsModel(models: ModelInfo[], model: string): string {
    const plain = withoutWindow(model);
    return (models.find((m) => m.value === model) ?? models.find((m) => m.value === plain))?.resolvedModel ?? plain;
}

/** The list with 'default' pointing at `model` (a settings model); unchanged without one or without a 'default' entry. */
export function withDefaultModel(models: ModelInfo[], model: string | undefined): ModelInfo[] {
    if (!model) return models;
    const resolvedModel = resolveSettingsModel(models, model);
    return models.map((m) => (m.value === 'default' ? { ...m, resolvedModel } : m));
}

/** Whether a subscription as Claude Code names it ("pro", "Claude Pro") is the plan without Fable. A Team seat's kind is not told. */
export const planWithoutFable = (subscription: string | null | undefined): boolean => /\bpro\b/i.test(subscription ?? '');

/**
 * The list on that plan: every Fable locked, and a 'default' the settings point at Fable on Opus, as the sessions
 * start it (session.ts). Claude's own settings stay as they are.
 */
export function withPlan(models: ModelInfo[], subscription: string | null | undefined): ModelInfo[] {
    if (!planWithoutFable(subscription)) return models;
    const instead = models.find((m) => m.value === PLAN_MODEL)?.resolvedModel ?? PLAN_MODEL;
    return models.map((m) => (!/fable/i.test(m.resolvedModel) ? m : m.value === 'default' ? { ...m, resolvedModel: instead } : { ...m, locked: 'pro' as const }));
}

// ---- Setting it (Setup › AI providers, decided by the user on 2026-12-10): written into the engine's own settings,
// so a terminal session of the same engine on this machine starts on it too.

/** Model names an engine's settings may hold: letters, digits and . _ : / - only (no quotes, no line breaks). */
const MODEL_NAME = /^[\w.:/[\]-]{1,100}$/;

/**
 * Sets `model` in Claude's user settings ('' removes it); the file's other keys stay. A broken file is not overwritten.
 * An ANTHROPIC_MODEL in the file's `env` goes: it would win over the model just chosen, which then did nothing.
 */
export function setClaudeSettingsModel(model: string, claudeDir = claudeConfigDir()): void {
    if (model && !MODEL_NAME.test(model)) throw new Error(`Not a model name: ${model}`);
    const file = path.join(claudeDir, 'settings.json');
    let settings: Record<string, unknown> = {};
    if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${file} holds no settings object`);
        settings = parsed as Record<string, unknown>;
    }
    if (model) settings.model = model;
    else delete settings.model;
    if (settings.env && typeof settings.env === 'object') delete (settings.env as Record<string, unknown>).ANTHROPIC_MODEL;
    fs.mkdirSync(claudeDir, { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
}

/** The model in the user settings of Claude only (not the environment), for the choice in the setup. */
export function claudeSettingsModel(claudeDir = claudeConfigDir()): string | undefined {
    const s = settingsModel(path.join(claudeDir, 'settings.json'));
    return s.env || s.model;
}

/** The lines of a config.toml up to its first table: there `model = "…"` is a top-level key. */
function topLevelEnd(lines: string[]): number {
    const i = lines.findIndex((l) => /^\s*\[/.test(l));
    return i === -1 ? lines.length : i;
}

const MODEL_LINE = /^\s*model\s*=\s*(["'])(.*?)\1\s*(#.*)?$/;

/** The model Codex's config.toml names at its top level; undefined without the file or the key. */
export function codexConfigModel(home: string): string | undefined {
    try {
        const lines = fs.readFileSync(path.join(home, 'config.toml'), 'utf8').split(/\r?\n/);
        for (const l of lines.slice(0, topLevelEnd(lines))) {
            const m = MODEL_LINE.exec(l);
            if (m) return m[2].trim() || undefined;
        }
    } catch {
        // no config
    }
    return undefined;
}

/** Sets the top-level `model` of Codex's config.toml ('' removes it); every other line stays as it is. */
export function setCodexConfigModel(home: string, model: string): void {
    if (model && !MODEL_NAME.test(model)) throw new Error(`Not a model name: ${model}`);
    const file = path.join(home, 'config.toml');
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text ? text.split(/\r?\n/) : [];
    const end = topLevelEnd(lines);
    const at = lines.slice(0, end).findIndex((l) => MODEL_LINE.test(l) || /^\s*model\s*=/.test(l));
    if (model) {
        if (at === -1) lines.unshift(`model = "${model}"`);
        else lines[at] = `model = "${model}"`;
    } else if (at !== -1) {
        lines.splice(at, 1);
    }
    fs.mkdirSync(home, { recursive: true });
    const out = lines.join(eol);
    fs.writeFileSync(file, !out || out.endsWith(eol) ? out : out + eol);
}

/** Codex's list with 'codex' (its default) pointing at the model of its config.toml, if that names one. */
export function withCodexDefault(models: ModelInfo[], model: string | undefined): ModelInfo[] {
    if (!model) return models;
    return models.map((m) => (m.value === 'codex' ? { ...m, resolvedModel: `codex:${model}` } : m));
}

// ---- Thinking effort (token management, 2026-12-10). A chat without its own runs at the engine's: Claude takes
// CLAUDE_CODE_EFFORT_LEVEL, then `modelSettings.<model>.effortLevel` and `effortLevel` of its settings, capped by
// `maxEffortLevel`, else the model's own, which no list names: it shows only in the hooks of a running turn
// (`effort.level`), so the backend notes it per model the first time it sees it (EFFORT_SEEN). Codex takes
// `model_reasoning_effort` of its config.toml, else the model's default its model list names. Shown as what really
// runs, not as a bare "default" (wish of the user, 2026-12-10).

/** Claude's levels from low to high; a cap keeps a level at most this high. */
const CLAUDE_EFFORTS: EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const asEffort = (v: unknown): EffortLevel | undefined => (typeof v === 'string' && (EFFORT_LEVELS as readonly string[]).includes(v.trim()) ? (v.trim() as EffortLevel) : undefined);

function settingsJson(file: string): Record<string, unknown> | undefined {
    try {
        const s = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
        return s && typeof s === 'object' && !Array.isArray(s) ? (s as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
}

/**
 * The effort Claude's settings set for a model (its names: the alias and the resolved id), capped; undefined = none
 * set, the model's own applies.
 */
export function claudeSettingsEffort(names: string[], env: NodeJS.ProcessEnv = process.env, claudeDir = claudeConfigDir()): EffortLevel | undefined {
    const s = settingsJson(path.join(claudeDir, 'settings.json')) ?? {};
    const perModel = (s.modelSettings && typeof s.modelSettings === 'object' ? s.modelSettings : {}) as Record<string, Record<string, unknown> | undefined>;
    const own = names.map((n) => perModel[n]).find((x) => x && typeof x === 'object');
    const level = asEffort(env.CLAUDE_CODE_EFFORT_LEVEL) ?? asEffort(own?.effortLevel) ?? asEffort(s.effortLevel);
    const cap = asEffort(own?.maxEffortLevel) ?? asEffort(s.maxEffortLevel);
    if (!level || !cap) return level;
    return CLAUDE_EFFORTS.indexOf(level) > CLAUDE_EFFORTS.indexOf(cap) ? cap : level;
}

const EFFORT_SEEN = 'effort-seen.json';

/** The model's own effort as a turn without one of its own reported it; per resolved model id, this machine only. */
export function seenEffort(model: string): EffortLevel | undefined {
    return asEffort(readJson<Record<string, string>>(EFFORT_SEEN, {})[model]);
}

/** Notes the level a turn ran at without an effort of its own or of the settings; true if it is new for the model. */
export function noteSeenEffort(model: string, level: unknown): boolean {
    const e = asEffort(level);
    if (!e || !model) return false;
    const all = readJson<Record<string, string>>(EFFORT_SEEN, {});
    if (all[model] === e) return false;
    all[model] = e;
    writeJson(EFFORT_SEEN, all);
    return true;
}

/** Claude's list with the efforts each model takes and the one it runs at without a chat's own. */
export function withClaudeEfforts(models: ModelInfo[], supported: Record<string, EffortLevel[] | undefined>, env: NodeJS.ProcessEnv = process.env, claudeDir = claudeConfigDir()): ModelInfo[] {
    return models.map((m) => {
        const efforts = supported[m.value];
        if (!efforts?.length) return m;
        const own = seenEffort(m.resolvedModel);
        const effort = claudeSettingsEffort([m.value, m.resolvedModel], env, claudeDir) ?? own;
        return { ...m, efforts, ...(effort ? { effort } : {}), ...(own ? { effortOwn: own } : {}) };
    });
}

const EFFORT_LINE = /^\s*model_reasoning_effort\s*=\s*(["'])(.*?)\1\s*(#.*)?$/;

/** `model_reasoning_effort` at the top of Codex's config.toml; undefined without it. */
export function codexConfigEffort(home: string): EffortLevel | undefined {
    try {
        const lines = fs.readFileSync(path.join(home, 'config.toml'), 'utf8').split(/\r?\n/);
        for (const l of lines.slice(0, topLevelEnd(lines))) {
            const m = EFFORT_LINE.exec(l);
            if (m) return asEffort(m[2]);
        }
    } catch {
        // no config
    }
    return undefined;
}

/** `effortLevel` of Claude's user settings only (not the environment or a model's own), for the choice in the setup. */
export function claudeSettingsEffortLevel(claudeDir = claudeConfigDir()): EffortLevel | undefined {
    return asEffort(settingsJson(path.join(claudeDir, 'settings.json'))?.effortLevel);
}

/** Sets `effortLevel` in Claude's user settings ('' removes it), like `/effort` in a terminal; the other keys stay. */
export function setClaudeSettingsEffort(effort: EffortLevel | '', claudeDir = claudeConfigDir()): void {
    const file = path.join(claudeDir, 'settings.json');
    let settings: Record<string, unknown> = {};
    if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${file} holds no settings object`);
        settings = parsed as Record<string, unknown>;
    }
    if (effort) settings.effortLevel = effort;
    else delete settings.effortLevel;
    fs.mkdirSync(claudeDir, { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
}

/** Sets the top-level `model_reasoning_effort` of Codex's config.toml ('' removes it); every other line stays. */
export function setCodexConfigEffort(home: string, effort: EffortLevel | ''): void {
    const file = path.join(home, 'config.toml');
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text ? text.split(/\r?\n/) : [];
    const at = lines.slice(0, topLevelEnd(lines)).findIndex((l) => /^\s*model_reasoning_effort\s*=/.test(l));
    if (effort) {
        if (at === -1) lines.unshift(`model_reasoning_effort = "${effort}"`);
        else lines[at] = `model_reasoning_effort = "${effort}"`;
    } else if (at !== -1) {
        lines.splice(at, 1);
    }
    fs.mkdirSync(home, { recursive: true });
    const out = lines.join(eol);
    fs.writeFileSync(file, !out || out.endsWith(eol) ? out : out + eol);
}

/** The efforts of one model of Codex's list: entries as strings or as { reasoningEffort }. */
export function codexEfforts(supported: unknown): EffortLevel[] {
    if (!Array.isArray(supported)) return [];
    return supported.map((x) => asEffort(typeof x === 'string' ? x : (x as { reasoningEffort?: unknown } | null)?.reasoningEffort)).filter((x): x is EffortLevel => !!x);
}
