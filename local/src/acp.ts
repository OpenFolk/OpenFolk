// Connection to agents via the Agent Client Protocol (ACP, JSON-RPC over stdio): Cursor (`agent acp`), GitHub
// Copilot (`copilot --acp`), Google Antigravity, OpenCode (`opencode acp`), Hermes Agent (`hermes acp`), Qwen Code
// (`qwen --acp`) and Goose (`goose acp`). A bot runs with one of them if its model is 'cursor', 'copilot',
// 'antigravity', 'opencode', 'hermes', 'qwen', 'goose' or '<engine>:<model>'.
// Langdock's models besides Claude's run on OpenCode too, with Langdock as its only provider (langdock.ts).
// Sign-in via the respective CLI's login (subscription; OpenCode's free models need none; Hermes, Qwen Code and Goose their own setup) or,
// where the machine settings say so, the key stored there (Cursor, Copilot, Antigravity). Keys from the environment
// and own providers (BYOK) are never passed on.
//
// ACP has no system prompt: persona and CLAUDE.md rules go along with the first message of a new session.
// The agent gets the app's tools as an MCP server over HTTP (mcp-http.ts).

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import type { PermissionResult, PermissionUpdate, SlashCommand } from '@anthropic-ai/claude-agent-sdk';
import type { ModelInfo, ToolCall } from '../../shared/protocol.ts';
import { shellName, withoutShell, type EngineStart, type EngineTarget } from './codex.ts';
import { isCommand } from './commands.ts';
import { projectRoot } from './config.ts';
import { engineKeyFor, withoutBackendSecrets } from './engine-home.ts';
import { enginePackage, fetchedPackage, fetchingNow } from './engine-install.ts';
import { KEY_VAR as ENDPOINT_KEY_VAR, endpointConfig, endpointModels, endpointUrl, knownEndpoint } from './endpoint.ts';
import { KEY_VAR as LANGDOCK_KEY_VAR, knownModels as langdockKnown, langdockKey, langdockModels, opencodeConfig } from './langdock.ts';
import { t } from './i18n.ts';
import { toolAccess, type ToolAccess } from './mcp-http.ts';
import { removeTree } from './remove-tree.ts';
import { RpcProcess, type Params } from './rpc.ts';
import { toolSummary } from './session.ts';

const MAX_RESULT = 4000;

/** What differs per ACP agent. */
export interface AcpAgent {
    engine: 'cursor' | 'copilot' | 'antigravity' | 'opencode' | 'hermes' | 'qwen' | 'goose' | 'langdock' | 'endpoint';
    name: string;
    /** Program, arguments and environment for ACP mode */
    command(): { command: string; args: string[]; env: NodeJS.ProcessEnv };
    /** authMethods id that takes over the CLI's existing login; without it the agent takes it by itself */
    signIn?: string;
    /** Message for a missing login. */
    notSignedIn(): string;
    /** Checks the login beforehand: `authenticate` without a login would otherwise wait forever for a browser sign-in. */
    signedIn?(): Promise<boolean>;
    /** Display name of a model in the list (default: "<name> (<agent>)"). */
    modelLabel?(name: string, value: string): string;
    /** Takes MCP servers over HTTP without saying so in `mcpCapabilities` (Hermes 0.19). */
    httpMcp?: boolean;
    /** Its commands always run in this shell, whatever the machine (Hermes: Git Bash on Windows too). */
    shell?: 'Bash' | 'PowerShell';
    /** The agent's value for a model id of OpenFolk's (Langdock: 'gpt-5.2' → 'langdock/gpt-5.2'). */
    modelValue?(id: string): string;
    /**
     * Its "always allow" writes a rule into its own settings that outlives the session (Qwen Code, Goose): the card
     * offers no "always", which promises this session only.
     */
    alwaysForGood?: boolean;
    /** A tool call in the words of ACP where the agent says what it is in fields of its own. */
    precise?(x: AcpToolCall): AcpToolCall;
}

/** This long `authenticate` may take when the login is there. */
const SIGN_IN_MS = 30_000;
/** This long `initialize` may take (Antigravity unpacks a Python bundle at start, about 25 s). */
const START_MS = 90_000;

/** Variables through which Cursor would bill via a key the machine settings do not know of. */
const CURSOR_KEYS = ['CURSOR_API_KEY', 'CURSOR_AUTH_TOKEN', 'CURSOR_API_ENDPOINT'];

/**
 * The Cursor CLI lives under %LOCALAPPDATA%\cursor-agent (Windows) or ~/.local/share/cursor-agent; agent.cmd
 * starts `node.exe index.js` of the newest version via PowerShell. We call that directly, otherwise the node
 * process behind the wrapper would stay when stopping. CURSOR_AGENT_DIR overrides the folder.
 */
export function cursorDir(): string {
    if (process.env.CURSOR_AGENT_DIR?.trim()) return process.env.CURSOR_AGENT_DIR.trim();
    return process.platform === 'win32'
        ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'cursor-agent')
        : path.join(os.homedir(), '.local', 'share', 'cursor-agent');
}

/** Newest installed version (folders like 2026.10.01-e373342 or 2026.10.01-12-30-00-e373342). */
export function cursorVersion(dir = cursorDir()): { name: string; folder: string } | null {
    let names: string[];
    try {
        names = fs.readdirSync(path.join(dir, 'versions'));
    } catch {
        return null;
    }
    const number = (n: string) => {
        const [y, m, d] = n.split('-')[0].split('.');
        return Number(`${y}${m.padStart(2, '0')}${d.padStart(2, '0')}`);
    };
    const name = names.filter((n) => /^\d{4}\.\d{1,2}\.\d{1,2}(-\d{2}-\d{2}-\d{2})?-[a-f0-9]+$/.test(n)).sort((a, b) => number(b) - number(a) || b.localeCompare(a))[0];
    return name ? { name, folder: path.join(dir, 'versions', name) } : null;
}

export const CURSOR: AcpAgent = {
    engine: 'cursor',
    name: 'Cursor',
    signIn: 'cursor_login',
    notSignedIn: () => t('acp.cursorNotSignedIn'),
    command() {
        const v = cursorVersion();
        if (!v) throw new Error(t('acp.cursorMissing', { dir: cursorDir() }));
        // NO_OPEN_BROWSER: a missing login must not open a browser window on the machine
        const env: NodeJS.ProcessEnv = { ...withoutBackendSecrets(process.env), CURSOR_INVOKED_AS: 'agent', NO_OPEN_BROWSER: '1' };
        for (const k of CURSOR_KEYS) delete env[k];
        const key = engineKeyFor('cursor');
        if (key) env.CURSOR_API_KEY = key;
        env.NODE_COMPILE_CACHE ??= path.join(path.dirname(cursorDir()), 'cursor-compile-cache');
        const node = path.join(v.folder, process.platform === 'win32' ? 'node.exe' : 'node');
        return { command: node, args: [path.join(v.folder, 'index.js'), 'acp'], env };
    },
    async signedIn() {
        // `status` knows the stored login only; a wrong key shows when signing in
        if (engineKeyFor('cursor')) return true;
        const b = this.command();
        const { stdout } = await new Promise<{ stdout: string }>((ok, fail) => {
            execFile(b.command, [b.args[0], 'status', '--format', 'json'], { env: b.env, timeout: 20_000, windowsHide: true }, (e, out) => (e && !out ? fail(e) : ok({ stdout: out })));
        });
        return (JSON.parse(stdout) as { isAuthenticated?: boolean }).isAuthenticated === true;
    },
};

/**
 * Variables through which Copilot would work with an own provider (BYOK) or without questions, or with a token the
 * machine settings do not know of (they take precedence over the stored login).
 */
const COPILOT_FOREIGN = /^(COPILOT_(PROVIDER_|OFFLINE$|ALLOW_ALL$|GITHUB_TOKEN$)|GH_TOKEN$|GITHUB_TOKEN$)/;

/** Path to the Copilot CLI: COPILOT_BIN, otherwise the binary from the npm dependency @github/copilot. */
export function copilotBinary(): string {
    if (process.env.COPILOT_BIN?.trim()) return process.env.COPILOT_BIN.trim();
    // The platform package exports the binary itself ("." → copilot.exe), as npm-loader.js of @github/copilot finds it
    const require = createRequire(import.meta.url);
    const platforms = process.platform === 'linux' ? ['linux', 'linuxmusl'] : [process.platform];
    for (const p of platforms) {
        try {
            return require.resolve(`@github/copilot-${p}-${process.arch}`);
        } catch {
            // next variant
        }
    }
    // left out of the desktop app and with `npm install --omit=optional`: the sign-in fetches it (engine-install.ts)
    const fetched = fetchedPackage(enginePackage('copilot'));
    if (fetched) return path.join(fetched, (JSON.parse(fs.readFileSync(path.join(fetched, 'package.json'), 'utf8')) as { exports: { '.': string } }).exports['.']);
    throw new Error(t('acp.copilotMissing', { platform: `${process.platform}-${process.arch}` }));
}

export const COPILOT: AcpAgent = {
    engine: 'copilot',
    name: 'Copilot',
    // Copilot takes the stored login itself; without one session/new reports "Authentication required"
    notSignedIn: () => t('acp.copilotNotSignedIn'),
    command() {
        const env: NodeJS.ProcessEnv = withoutBackendSecrets(process.env);
        for (const k of Object.keys(env)) if (COPILOT_FOREIGN.test(k)) delete env[k];
        const key = engineKeyFor('copilot');
        if (key) env.COPILOT_GITHUB_TOKEN = key;
        // --no-auto-update: the version pinned in package.json runs, nothing downloaded later
        return { command: copilotBinary(), args: ['--acp', '--stdio', '--no-auto-update'], env };
    },
};

/**
 * Missing login as a clear message (Copilot: "Authentication required" on session/new; Hermes: "No LLM provider
 * configured" when its config names a provider whose key is missing; Goose: "Configuration value not found:
 * GOOSE_PROVIDER").
 */
function signInError(agent: AcpAgent, e: Error): Error {
    return /auth|no llm provider|GOOSE_(PROVIDER|MODEL)/i.test(e.message) ? new Error(`${agent.notSignedIn()} (${e.message})`) : e;
}

/**
 * Google Antigravity: the ACP server `agy_acp_server` comes as an archive from the ACP registry, installed by
 * `local/tools/acp-install.mjs antigravity-acp` into %LOCALAPPDATA%\antigravity-acp\<version>. It is a bundled
 * Python program and needs about 25 s to start. Sign-in with the Google account (oauth-personal, which is also the
 * way for Google AI Pro/Ultra; the credentials live in ~/.gemini/antigravity-acp) or with the Gemini API key of the
 * machine settings (gemini-api-key). Without a login `authenticate` would open a browser, so the credentials file is
 * checked beforehand. GEMINI_API_KEY and the like from the environment are removed so nothing is billed through them.
 */
export function antigravityDir(): string {
    if (process.env.ANTIGRAVITY_ACP_DIR?.trim()) return process.env.ANTIGRAVITY_ACP_DIR.trim();
    return process.platform === 'win32'
        ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'antigravity-acp')
        : path.join(os.homedir(), '.local', 'share', 'antigravity-acp');
}

/** Newest installed version (folders like 1.3.0). */
export function antigravityVersion(dir = antigravityDir()): { name: string; folder: string } | null {
    let names: string[];
    try {
        names = fs.readdirSync(dir);
    } catch {
        return null;
    }
    const parts = (n: string) => n.split('.').map(Number);
    const name = names.filter((n) => /^\d+(\.\d+)*$/.test(n)).sort((a, b) => {
        const x = parts(a), y = parts(b);
        for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
        return 0;
    })[0];
    return name ? { name, folder: path.join(dir, name) } : null;
}

/** Folder of the Antigravity ACP server's credentials (GEMINI_HOME, otherwise ~/.gemini). */
export function antigravityHome(): string {
    return path.join(process.env.GEMINI_HOME?.trim() || path.join(os.homedir(), '.gemini'), 'antigravity-acp');
}

const GEMINI_KEYS = /^(GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_CLOUD_PROJECT|GOOGLE_CLOUD_LOCATION|GOOGLE_APPLICATION_CREDENTIALS|AGY_LLM_GATEWAY_URL|AGY_ACP_ENABLE_OAUTH)$/;

export const ANTIGRAVITY: AcpAgent = {
    engine: 'antigravity',
    name: 'Antigravity',
    get signIn() {
        return engineKeyFor('antigravity') ? 'gemini-api-key' : 'oauth-personal';
    },
    notSignedIn: () => t('acp.antigravityNotSignedIn'),
    command() {
        const v = antigravityVersion();
        if (!v) throw new Error(t('acp.antigravityMissing', { dir: antigravityDir() }));
        const env: NodeJS.ProcessEnv = withoutBackendSecrets(process.env);
        for (const k of Object.keys(env)) if (GEMINI_KEYS.test(k)) delete env[k];
        const key = engineKeyFor('antigravity');
        if (key) env.GEMINI_API_KEY = key;
        return { command: path.join(v.folder, process.platform === 'win32' ? 'agy_acp_server.exe' : 'agy_acp_server.par'), args: [], env };
    },
    async signedIn() {
        if (engineKeyFor('antigravity')) return true;
        // After the login, the file with the OAuth credentials lies next to settings.json (auth.type)
        const home = antigravityHome();
        try {
            const s = JSON.parse(fs.readFileSync(path.join(home, 'settings.json'), 'utf8')) as { auth?: { type?: string } };
            if (s.auth?.type && s.auth.type !== 'oauth-personal') return false;
        } catch {
            return false;
        }
        return fs.readdirSync(home).some((n) => /oauth|cred|token/i.test(n) && n !== 'settings.json');
    },
};

/**
 * Variables through which OpenCode would pick a provider on its own: it reads every provider's API key from the
 * environment (GEMINI_API_KEY, ANTHROPIC_API_KEY, AWS_*, …) and would bill through it. Providers come only from its
 * own login (`opencode auth login`, ~/.local/share/opencode/auth.json) or its config. The backend's own secrets
 * (AGENT_TOKEN, E2E_KEY, …) go with them.
 */
const OPENCODE_FOREIGN = /(_API_KEY|_KEY|_TOKEN|_SECRET|_PASSWORD)$|^(AWS_|AZURE_|GOOGLE_|VERTEX|OPENROUTER_|OPENCODE_(CONFIG|API|SERVER))/i;

/**
 * OpenCode's permissions: every tool asks, so session/request_permission reaches the bot's approval rules (policy.ts)
 * like with the other engines; by default OpenCode would run everything without asking.
 */
const OPENCODE_PERMISSION = { permission: { edit: 'ask', bash: 'ask', webfetch: 'ask', external_directory: 'ask' } };
const OPENCODE_PERMISSIONS = JSON.stringify(OPENCODE_PERMISSION);

/** Path to OpenCode: OPENCODE_BIN, otherwise the binary from the npm dependency opencode-ai. */
export function opencodeBinary(): string {
    if (process.env.OPENCODE_BIN?.trim()) return process.env.OPENCODE_BIN.trim();
    const os_ = process.platform === 'win32' ? 'windows' : process.platform;
    const exe = process.platform === 'win32' ? 'opencode.exe' : 'opencode';
    const require = createRequire(import.meta.url);
    // baseline: builds for CPUs without AVX2; musl for Alpine. The plain build first, as npm-loader of opencode-ai does
    for (const variant of ['', '-baseline', '-musl', '-baseline-musl']) {
        try {
            return path.join(path.dirname(require.resolve(`opencode-${os_}-${process.arch}${variant}/package.json`)), 'bin', exe);
        } catch {
            // next variant
        }
    }
    // left out of the desktop app and with `npm install --omit=optional`: fetched once it is switched on (engine-install.ts)
    const fetched = fetchedPackage(enginePackage('opencode'));
    if (fetched) return path.join(fetched, 'bin', exe);
    throw new Error(t(fetchingNow('opencode') ? 'acp.opencodeFetching' : 'acp.opencodeMissing', { platform: `${process.platform}-${process.arch}` }));
}

/**
 * OpenCode: open source, its free models (OpenCode Zen, "… Free") need no login at all; the user decided on
 * 2026-10-17 that bots may use them, though the providers may train on what they receive. Other providers come from
 * `opencode auth login` (ChatGPT subscription, Copilot, local Ollama via its config). Never through API keys from
 * the environment.
 */
export const OPENCODE: AcpAgent = {
    engine: 'opencode',
    name: 'OpenCode',
    notSignedIn: () => t('acp.opencodeNotSignedIn'),
    command() {
        const env: NodeJS.ProcessEnv = {};
        for (const [k, v] of Object.entries(withoutBackendSecrets(process.env))) if (!OPENCODE_FOREIGN.test(k)) env[k] = v;
        env.OPENCODE_CONFIG_CONTENT = OPENCODE_PERMISSIONS;
        return { command: opencodeBinary(), args: ['acp'], env };
    },
    // "OpenCode/Big Pickle" → "Big Pickle"; the hint about training is in the settings where OpenCode is turned on
    modelLabel: (name) => name.replace(/^OpenCode\//, ''),
};

/**
 * Langdock's models besides Claude's: OpenCode with Langdock as its only provider (its config, langdock.ts), the key of
 * the machine settings in a variable of its own. Its own logins and the keys in the environment play no part.
 * `signedIn` fetches the model list first, which the config needs.
 */
export const LANGDOCK: AcpAgent = {
    engine: 'langdock',
    name: 'Langdock',
    notSignedIn: () => t('acp.langdockNotSignedIn'),
    command() {
        const env: NodeJS.ProcessEnv = {};
        for (const [k, v] of Object.entries(withoutBackendSecrets(process.env))) if (!OPENCODE_FOREIGN.test(k)) env[k] = v;
        env.OPENCODE_CONFIG_CONTENT = opencodeConfig(langdockKnown(), OPENCODE_PERMISSION);
        env[LANGDOCK_KEY_VAR] = langdockKey();
        return { command: opencodeBinary(), args: ['acp'], env };
    },
    async signedIn() {
        if (!langdockKey()) return false;
        await langdockModels();
        return true;
    },
    modelValue: (id) => `langdock/${id}`,
};

/** The user's own OpenAI-compatible endpoint: OpenCode with it as the only provider (endpoint.ts), as for Langdock. */
export const ENDPOINT: AcpAgent = {
    engine: 'endpoint',
    name: 'Endpoint',
    notSignedIn: () => t('acp.endpointNotSet'),
    command() {
        const env: NodeJS.ProcessEnv = {};
        for (const [k, v] of Object.entries(withoutBackendSecrets(process.env))) if (!OPENCODE_FOREIGN.test(k)) env[k] = v;
        const key = engineKeyFor('endpoint');
        env.OPENCODE_CONFIG_CONTENT = endpointConfig(knownEndpoint(), Boolean(key), OPENCODE_PERMISSION);
        if (key) env[ENDPOINT_KEY_VAR] = key;
        return { command: opencodeBinary(), args: ['acp'], env };
    },
    async signedIn() {
        if (!endpointUrl()) return false;
        await endpointModels();
        return true;
    },
    modelValue: (id) => `endpoint/${id}`,
};

/**
 * Hermes Agent (Nous Research): a Python program the user installs (`uv tool install "hermes-agent[acp,mcp]"`, not
 * npm, so not bundled). HERMES_BIN names it, otherwise `hermes` on the PATH or in ~/.local/bin (uv's and Hermes'
 * installer's place). Provider, model and key come from its own setup (`hermes setup` → ~/.hermes/config.yaml and
 * .env, or its sign-in to the ChatGPT subscription or the Nous Portal), never from keys in OpenFolk's environment.
 * It runs with the machine's ~/.hermes (HERMES_HOME), so its own memory and the skills it writes stay on the machine.
 */
export function hermesBinary(): string {
    if (process.env.HERMES_BIN?.trim()) return process.env.HERMES_BIN.trim();
    const names = process.platform === 'win32' ? ['hermes.exe', 'hermes.cmd'] : ['hermes'];
    const dirs = [...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean), path.join(os.homedir(), '.local', 'bin')];
    for (const dir of dirs) {
        for (const name of names) {
            const file = path.join(dir, name);
            if (fs.existsSync(file)) return file;
        }
    }
    throw new Error(t('acp.hermesMissing'));
}

/** Hermes' folder: config, keys, sessions, memory and skills. */
export function hermesHome(): string {
    return process.env.HERMES_HOME?.trim() || path.join(os.homedir(), '.hermes');
}

/**
 * Variables through which Hermes would pick a provider or a key on its own (it reads every provider's key from the
 * environment, OpenRouter, OpenAI, Anthropic, Gemini, …) or run without asking (HERMES_YOLO_MODE). Its own .env in
 * HERMES_HOME, which `hermes setup` writes, it reads itself. The backend's own secrets go with them, as for OpenCode.
 */
const HERMES_FOREIGN = /(_API_KEY|_KEY|_TOKEN|_SECRET|_PASSWORD)$|^(AWS_|AZURE_|GOOGLE_|VERTEX|OPENROUTER_|HERMES_(YOLO_MODE|ACCEPT_HOOKS|INFERENCE_|MODEL$))/i;

/** sitecustomize.py for Hermes' Python: no inherited stdin for child processes, approvals always "manual". */
export const HERMES_PATCH = path.join(projectRoot, 'local', 'tools', 'hermes');

export const HERMES: AcpAgent = {
    engine: 'hermes',
    name: 'Hermes',
    notSignedIn: () => t('acp.hermesNotSignedIn'),
    httpMcp: true,
    shell: 'Bash',
    command() {
        const env: NodeJS.ProcessEnv = {};
        for (const [k, v] of Object.entries(withoutBackendSecrets(process.env))) if (!HERMES_FOREIGN.test(k)) env[k] = v;
        env.PYTHONPATH = [HERMES_PATCH, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter);
        env.OPENFOLK_HERMES = '1';
        return { command: hermesBinary(), args: ['acp'], env };
    },
    async signedIn() {
        return hermesConfigured(hermesHome());
    },
};

/** Whether `hermes setup` chose a model: config.yaml names one under `model` (as `default`, or as a plain string). */
export function hermesConfigured(home: string): boolean {
    let yaml: string;
    try {
        // Hermes writes CRLF on Windows
        yaml = fs.readFileSync(path.join(home, 'config.yaml'), 'utf8').replace(/\r\n?/g, '\n');
    } catch {
        return false;
    }
    const plain = /^model:[ \t]*["']?([^"'\s#{[][^"'#\n]*)/m.exec(yaml);
    if (plain) return true;
    const block = /^model:[ \t]*(?:#.*)?\n((?:[ \t]+.*\n?|[ \t]*\n)*)/m.exec(yaml)?.[1] ?? '';
    return /^[ \t]+default:[ \t]*["']?[^"'\s#]/m.test(block);
}

/** The first of `names` in the folders of the PATH and in `more`. */
function onPath(names: string[], more: string[]): string | undefined {
    for (const dir of [...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean), ...more]) {
        for (const name of names) {
            const file = path.join(dir, name);
            if (fs.existsSync(file)) return file;
        }
    }
    return undefined;
}

/**
 * Variables through which Qwen Code or Goose would pick a provider, a key or a mode on their own; both read every
 * provider's key from the environment. Their own settings and stored keys they read themselves.
 */
const PROVIDER_KEYS = /(_API_KEY|_KEY|_TOKEN|_SECRET|_PASSWORD)$|^(AWS_|AZURE_|GOOGLE_|VERTEX|OPENROUTER_|OPENAI_|ANTHROPIC_|GEMINI_)/i;

function withoutProviders(own: RegExp): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(withoutBackendSecrets(process.env))) if (!PROVIDER_KEYS.test(k) && !own.test(k)) env[k] = v;
    return env;
}

/** The bin folder of Git for Windows, whose bash an agent can use; undefined where Git is not installed. */
function gitBashFolder(): string | undefined {
    const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')];
    return roots.filter((r) => !!r).map((r) => path.join(r!, 'Git', 'bin')).find((d) => fs.existsSync(path.join(d, 'bash.exe')));
}

/**
 * Qwen Code (Alibaba): an npm program the user installs (`npm install -g @qwen-code/qwen-code`, 170 MB, so not
 * bundled). QWEN_BIN names it, otherwise `qwen` on the PATH or in npm's global folder. On Windows npm leaves a
 * qwen.cmd there, which cannot be started without a shell: the script next to it runs with this Node instead.
 */
export function qwenCommand(): { command: string; script?: string } {
    const own = process.env.QWEN_BIN?.trim();
    const found = own || (process.platform === 'win32'
        ? onPath(['qwen.exe', 'qwen.cmd'], process.env.APPDATA ? [path.join(process.env.APPDATA, 'npm')] : [])
        : onPath(['qwen'], [path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin']));
    if (!found) throw new Error(t('acp.qwenMissing'));
    if (/\.[cm]?js$/i.test(found)) return { command: process.execPath, script: found };
    if (!/\.cmd$/i.test(found)) return { command: found };
    const script = path.join(path.dirname(found), 'node_modules', '@qwen-code', 'qwen-code', 'cli-entry.js');
    if (!fs.existsSync(script)) throw new Error(t('acp.qwenMissing'));
    return { command: process.execPath, script };
}

/**
 * Provider, model and key come from Qwen Code's own setup (`qwen`, then /auth → ~/.qwen/settings.json). It asks before
 * edits and commands whatever its settings say (--approval-mode), and never through a question tool of its own, whose
 * form ACP has no words for. Without a setup session/new answers "Authentication required".
 */
export const QWEN: AcpAgent = {
    engine: 'qwen',
    name: 'Qwen Code',
    notSignedIn: () => t('acp.qwenNotSignedIn'),
    alwaysForGood: true,
    get shell() {
        return process.platform === 'win32' && !gitBashFolder() ? 'PowerShell' : 'Bash';
    },
    command() {
        const { command, script } = qwenCommand();
        const env = withoutProviders(/^(QWEN_(SERVER|DAEMON|SANDBOX|SYSTEM|CODE_SERVE)|MSYSTEM$|TERM$)/i);
        if (process.platform === 'win32') {
            // It would take cmd.exe, where a single quote quotes nothing: "git log --grep='x & …'" runs a second command
            // that shell-policy.ts reads as text. So a shell it knows: Git Bash (first on the PATH, before WSL's), else PowerShell
            const bash = gitBashFolder();
            if (bash) {
                const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
                env[key] = [bash, env[key]].filter(Boolean).join(path.delimiter);
                env.MSYSTEM = 'MINGW64';
            } else {
                for (const k of Object.keys(env)) if (k.toLowerCase() === 'comspec') delete env[k];
                env.ComSpec = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
            }
        }
        if (script && process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';
        return { command, args: [...(script ? [script] : []), '--acp', '--approval-mode', 'default', '--exclude-tools', 'ask_user_question'], env };
    },
    precise(x) {
        const tool = text(x._meta?.toolName);
        const own = /^mcp__openfolk__(\w+)$/.exec(tool)?.[1];
        if (own) return { ...x, name: own, kind: 'other' };
        // the title of another server's tool is its bare name: it must not pass as one of OpenFolk's
        return tool.startsWith('mcp__') ? { ...x, name: tool, title: tool } : tool ? { ...x, name: tool } : x;
    },
};

/**
 * Goose (Agentic AI Foundation): a program the user installs. GOOSE_BIN names it, otherwise `goose` on the PATH or
 * where its installers put it.
 */
export function gooseBinary(): string {
    const own = process.env.GOOSE_BIN?.trim();
    const home = os.homedir();
    const found = own || onPath([process.platform === 'win32' ? 'goose.exe' : 'goose'], [path.join(home, '.local', 'bin'), path.join(home, 'goose'), '/opt/homebrew/bin', '/usr/local/bin']);
    if (!found) throw new Error(t('acp.gooseMissing'));
    return found;
}

/** What Goose's built-in extension "developer" does, in ACP's kinds; Goose itself sends none, or "other". */
const GOOSE_KINDS: Record<string, string> = { shell: 'execute', write: 'edit', edit: 'edit', tree: 'read', read_image: 'read', analyze: 'read' };

/**
 * Provider, model and key come from `goose configure`. Its own default runs everything without asking; GOOSE_MODE goes
 * before its config file, so with "approve" every tool call reaches the bot's approval rules.
 */
export const GOOSE: AcpAgent = {
    engine: 'goose',
    name: 'Goose',
    notSignedIn: () => t('acp.gooseNotSignedIn'),
    alwaysForGood: true,
    shell: process.platform === 'win32' ? 'PowerShell' : 'Bash',
    command() {
        const env = withoutProviders(/^GOOSE_(SHELL$|MODE|PROVIDER|MODEL|SERVER_|SUBAGENT_|ALLOWLIST|SYSTEM_PROMPT)/i);
        env.GOOSE_MODE = 'approve';
        // not cmd.exe, which shell-policy.ts cannot read (see QWEN)
        if (process.platform === 'win32') env.GOOSE_SHELL = 'powershell';
        // a title for its own session list would cost a request of its own
        env.GOOSE_DISABLE_SESSION_NAMING = 'true';
        return { command: gooseBinary(), args: ['acp'], env };
    },
    precise(x) {
        const call = (x._meta?.goose as { toolCall?: { toolName?: unknown; extensionName?: unknown } } | undefined)?.toolCall;
        const tool = text(call?.toolName);
        const extension = text(call?.extensionName);
        // a subagent's request says nothing about where its tool comes from: never one of OpenFolk's, so it is asked for
        if (!tool) return { ...x, title: `goose: ${x.title ?? ''}` };
        if (extension === 'openfolk') return { ...x, name: tool.replace(/^openfolk__/, ''), kind: 'other' };
        const kind = extension === 'developer' ? GOOSE_KINDS[tool] : undefined;
        // the title too, which may be the bare name: another extension's tool must not pass as one of OpenFolk's
        if (!kind) return { ...x, name: `${extension}_${tool}`, title: `${extension}_${tool}`, kind: 'other' };
        const raw = (x.rawInput && typeof x.rawInput === 'object' ? x.rawInput : {}) as Record<string, unknown>;
        const file = text(raw.path);
        if (kind !== 'edit' || !file) return { ...x, kind };
        return { ...x, kind, content: [{ type: 'diff', path: file, oldText: text(raw.before) || null, newText: text(raw.after) || text(raw.content) }, ...(x.content ?? [])] };
    },
};

/** ACP agents per engine. */
export const ACP_AGENTS: Record<AcpAgent['engine'], AcpAgent> = { cursor: CURSOR, copilot: COPILOT, antigravity: ANTIGRAVITY, opencode: OPENCODE, hermes: HERMES, qwen: QWEN, goose: GOOSE, langdock: LANGDOCK, endpoint: ENDPOINT };

// ------------------------------------------------------------------ Connection

interface Capabilities {
    loadSession?: boolean;
    mcpCapabilities?: { http?: boolean };
    promptCapabilities?: { image?: boolean };
}

/** An ACP agent in the background: initialize, then sign-in via the CLI's login. */
export class AcpConnection extends RpcProcess {
    version = '';
    capable: Capabilities = {};

    private agent: AcpAgent;
    /** `extra`: the bot's vault entries, mixed in after the agent's filters (they would drop names ending in _TOKEN or _KEY). */
    constructor(agent: AcpAgent, cwd?: string, extra: Record<string, string> = {}) {
        const b = agent.command();
        super(agent.name, b.command, b.args, { ...b.env, ...extra }, true, cwd);
        this.agent = agent;
    }

    async start(): Promise<void> {
        const r = await Promise.race([
            this.call<{ agentCapabilities?: Capabilities; agentInfo?: { version?: string }; authMethods?: { id: string }[] }>('initialize', {
                protocolVersion: 1,
                // The agent handles files and terminals itself
                clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
                clientInfo: { name: 'openfolk', title: 'OpenFolk', version: '1.8.0' },
            }),
            new Promise<never>((_, fail) => setTimeout(() => fail(new Error(t('acp.noAnswer', { name: this.agent.name, seconds: START_MS / 1000 }))), START_MS).unref()),
        ]);
        this.capable = r.agentCapabilities ?? {};
        this.version = r.agentInfo?.version ?? (this.agent.engine === 'cursor' ? cursorVersion()?.name.split('-')[0] ?? '' : '');
        if (!this.agent.signIn || !r.authMethods?.some((m) => m.id === this.agent.signIn)) return;
        if (this.agent.signedIn && !(await this.agent.signedIn())) throw new Error(this.agent.notSignedIn());
        try {
            await Promise.race([
                this.call('authenticate', { methodId: this.agent.signIn }),
                new Promise((_, fail) => setTimeout(() => fail(new Error(`no answer after ${SIGN_IN_MS / 1000} s`)), SIGN_IN_MS).unref()),
            ]);
        } catch (e) {
            throw new Error(`${this.agent.notSignedIn()} (${(e as Error).message})`, { cause: e });
        }
    }
}

// ------------------------------------------------------------------ Models

interface ConfigOption {
    id: string;
    name: string;
    category?: string | null;
    type: string;
    currentValue?: string | boolean;
    options?: ({ value: string; name: string } | { group: string; name: string; options: { value: string; name: string }[] })[];
}

/** ACP's older model selector (Hermes): the session's models and the current one, switched by session/set_model. */
interface ModelState {
    availableModels?: { modelId: string; name?: string | null }[];
    currentModelId?: string | null;
}

/** Answer of session/new and session/load: the model as a config option or, from agents without one, as a model state. */
interface SessionAnswer {
    configOptions?: ConfigOption[] | null;
    models?: ModelState | null;
}

/** Id of the model option made from a model state: switching goes through session/set_model then. */
const MODEL_STATE = 'acp:models';

/** The session's model choice: the config option of category "model", otherwise the model state as such an option. */
export function modelOption(r: SessionAnswer | null | undefined): ConfigOption | undefined {
    const option = r?.configOptions?.find((o) => o.category === 'model' && o.type === 'select');
    if (option) return option;
    const list = r?.models?.availableModels;
    if (!list?.length) return undefined;
    return {
        id: MODEL_STATE,
        name: 'Model',
        category: 'model',
        type: 'select',
        currentValue: r!.models!.currentModelId ?? list[0].modelId,
        options: list.map((m) => ({ value: m.modelId, name: m.name || m.modelId })),
    };
}

function choices(o: ConfigOption): { value: string; name: string }[] {
    return (o.options ?? []).flatMap((x) => ('group' in x ? x.options : [x]));
}

/**
 * Models of the agent from the model option of a fresh session (in an empty temp folder, without a message, so
 * without usage). None without installation or login.
 */
export async function acpModels(agent: AcpAgent): Promise<ModelInfo[]> {
    try {
        agent.command();
    } catch {
        return [];
    }
    // Without a login do not even start a process (Antigravity alone would need 25 s for it)
    if (agent.signedIn && !(await agent.signedIn())) throw new Error(agent.notSignedIn());
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-acp-'));
    const v = new AcpConnection(agent);
    try {
        await v.start();
        const r = await v.call<SessionAnswer>('session/new', { cwd: folder, mcpServers: [] }).catch((e: Error) => { throw signInError(agent, e); });
        const o = modelOption(r);
        const m = agent.engine;
        if (!o) return [{ value: m, resolvedModel: m, displayName: agent.name }];
        const list: ModelInfo[] = choices(o).map((x) => ({ value: `${m}:${x.value}`, resolvedModel: `${m}:${x.value}`, displayName: `${agent.modelLabel?.(x.name, x.value) ?? x.name} (${agent.name})` }));
        list.unshift({ value: m, resolvedModel: `${m}:${String(o.currentValue)}`, displayName: agent.name });
        return list;
    } finally {
        v.stop();
        // On Windows the agent that was just stopped still holds the folder briefly
        try {
            removeTree(folder, 5);
        } catch (e) {
            console.log(`${agent.engine}-models: ${folder} stays behind (${(e as Error).message})`);
        }
    }
}

// ------------------------------------------------------------------ Run of a bot session

/** Approval "always for this session": the agent remembers it itself (allow_always). */
const SESSION_ALWAYS: PermissionUpdate[] = [{ type: 'addRules', rules: [{ toolName: 'acp' }], behavior: 'allow', destination: 'session' }];

export interface AcpToolCall {
    toolCallId: string;
    title?: string | null;
    name?: string | null;
    kind?: string | null;
    status?: string | null;
    rawInput?: unknown;
    rawOutput?: unknown;
    locations?: { path: string }[] | null;
    _meta?: Record<string, unknown> | null;
    content?: ({ type: 'content'; content: { type: string; text?: string } } | { type: 'diff'; path: string; oldText?: string | null; newText: string } | { type: 'terminal'; terminalId: string })[] | null;
}

interface AcpQuestion {
    id: string;
    prompt: string;
    options: { id: string; label: string }[];
    allowMultiple?: boolean;
}

/**
 * Holds the agent process and the ACP session of a bot session. Jobs come one after another (the BotSession waits
 * for `done`); approvals go to the bot's approval rules.
 */
export class AcpRun {
    private v: AcpConnection | null = null;
    private starting: Promise<void> | null = null;
    private session: string | null = null;
    private access: ToolAccess | null = null;
    private models: ConfigOption | undefined;
    /** The session's model before OpenFolk chose one: a job without a model of its own goes back to it. */
    private defaultModel: string | undefined;
    private ownTools: string[] = [];
    /** New session: persona and rules go along with the first message. */
    private pendingInstructions: string | null = null;
    /** During session/load the agent replays the old history as updates; they do not belong in the chat. */
    private loading = false;
    private active = false;
    private lastKind: 'text' | 'tool' | null = null;
    private calls = new Map<string, AcpToolCall>();
    private toolStart = new Map<string, number>();
    /** Calls announced without their input yet. */
    private preparing = new Set<string>();
    private requests = new Map<string, AbortController>();
    /** The slash commands the agent announced for its session (available_commands_update); null before it did (#92). */
    commands: SlashCommand[] | null = null;

    private agent: AcpAgent;
    private z: EngineTarget;
    constructor(agent: AcpAgent, z: EngineTarget) {
        this.agent = agent;
        this.z = z;
    }

    get running(): boolean {
        return !!this.v?.running;
    }

    async send(content: string | Record<string, unknown>[], s: EngineStart): Promise<void> {
        this.active = true;
        this.lastKind = null;
        try {
            await this.ready(s);
            await this.setModel(s.model);
            const prompt = acpInput(content, this.v?.capable.promptCapabilities?.image !== false);
            if (this.pendingInstructions) {
                // a slash command must stay at the very start of the prompt for the agent to run it: the instructions follow it
                const first = prompt[0] as { type?: string; text?: string } | undefined;
                const block = { type: 'text', text: `<instructions>\n${this.pendingInstructions}\n</instructions>` };
                if (first?.type === 'text' && isCommand(first.text ?? '')) prompt.push(block);
                else prompt.unshift(block);
                this.pendingInstructions = null;
            }
            const r = await this.v!.call<{ stopReason: string }>('session/prompt', { sessionId: this.session, prompt });
            this.finish(stopReason(r.stopReason));
        } catch (e) {
            this.finish((e as Error).message);
        }
    }

    async interrupt(): Promise<void> {
        if (!this.v || !this.session || !this.active) return;
        // Open approvals are answered "cancelled" by the abort, as ACP requires after session/cancel
        for (const a of this.requests.values()) a.abort();
        this.v.notify('session/cancel', { sessionId: this.session });
    }

    close(): void {
        const v = this.v;
        this.v = null;
        this.starting = null;
        this.session = null;
        this.access?.close();
        this.access = null;
        for (const a of this.requests.values()) a.abort();
        this.requests.clear();
        v?.stop();
    }

    private finish(error?: string): void {
        if (!this.active) return;
        this.active = false;
        this.calls.clear();
        this.preparing.clear();
        this.toolStart.clear();
        this.z.done(error);
    }

    /** The session's cost so far as the engine reports it; a turn reports what it added. */
    private costSeen = -1;
    private costTotal(amount: number): void {
        if (this.costSeen >= 0 && amount > this.costSeen) this.z.usage?.({ costUsd: amount - this.costSeen });
        this.costSeen = amount;
    }

    private async ready(s: EngineStart): Promise<void> {
        if (this.v?.running && this.starting) return this.starting;
        this.close();
        // Without a login do not even start a process (Antigravity alone would need 25 s for it)
        if (this.agent.signedIn && !(await this.agent.signedIn())) throw new Error(this.agent.notSignedIn());
        const v = new AcpConnection(this.agent, s.folder, s.env);
        this.v = v;
        v.onNotification = (m, p) => this.notification(m, p);
        v.onRequest = (m, p, id) => this.request(m, p, id);
        v.onEnd = (error) => {
            if (this.v !== v) return;
            this.close();
            this.finish(error ?? t('engine.processEnded', { name: this.agent.name }));
        };
        this.starting = this.open(v, s).catch((e: Error) => {
            this.close();
            throw e;
        });
        return this.starting;
    }

    private async open(v: AcpConnection, s: EngineStart): Promise<void> {
        await v.start();
        this.ownTools = s.tools.map((w) => w.name);
        this.access = await toolAccess(s.tools);
        const own: object[] = v.capable.mcpCapabilities?.http || this.agent.httpMcp ? [{ type: 'http', name: 'openfolk', url: this.access.url, headers: [] }] : [];
        if (!own.length) this.z.notice(t('acp.noHttpMcp', { name: this.agent.name }));
        // stdio servers every ACP agent must take: the browser automation (browser-automation.ts)
        const mcpServers = [...own, ...(s.mcp ?? []).map((m) => ({ name: m.name, command: m.command, args: m.args, env: Object.entries(m.env).map(([name, value]) => ({ name, value })) }))];

        let options: SessionAnswer | undefined;
        if (s.threadId && v.capable.loadSession) {
            this.loading = true;
            try {
                options = await v.call<SessionAnswer>('session/load', { sessionId: s.threadId, cwd: s.folder, mcpServers });
                this.session = s.threadId;
            } catch (e) {
                console.log(`${this.agent.engine}: session ${s.threadId} cannot be resumed: ${(e as Error).message}`);
                this.z.notice(t('engine.resumeFailed', { name: this.agent.name }));
            } finally {
                this.loading = false;
            }
        }
        if (!this.session) {
            const r = await v.call<SessionAnswer & { sessionId: string }>('session/new', { cwd: s.folder, mcpServers }).catch((e: Error) => { throw signInError(this.agent, e); });
            this.session = r.sessionId;
            options = r;
            this.pendingInstructions = s.instructions;
        }
        this.models = modelOption(options);
        if (this.models && this.defaultModel === undefined) this.defaultModel = String(this.models.currentValue);
        this.z.threadId(this.session);
        this.reportAccount();
    }

    private reportAccount(): void {
        const current = this.models ? choices(this.models).find((x) => x.value === this.models?.currentValue)?.name ?? String(this.models.currentValue) : '';
        this.z.account({ plan: null, version: this.v?.version ?? '', model: current });
        this.z.model?.(this.models ? String(this.models.currentValue) : '');
    }

    /**
     * Switches the model if the job wants a specific one; undefined is the agent's default, which a job takes again
     * after one with a model of its own (a routine's).
     */
    private async setModel(wanted: string | undefined): Promise<void> {
        const model = wanted ? this.agent.modelValue?.(wanted) ?? wanted : this.defaultModel;
        if (!model || !this.v || !this.session) return;
        if (!this.models) {
            this.z.notice(t('acp.noModelChoice', { name: this.agent.name }));
            return;
        }
        if (this.models.currentValue === model) return;
        try {
            if (this.models.id === MODEL_STATE) {
                await this.v.call('session/set_model', { sessionId: this.session, modelId: model });
                this.models = { ...this.models, currentValue: model };
            } else {
                const r = await this.v.call<SessionAnswer>('session/set_config_option', { sessionId: this.session, configId: this.models.id, value: model });
                this.models = modelOption(r) ?? { ...this.models, currentValue: model };
            }
            this.reportAccount();
        } catch (e) {
            this.z.notice(t('acp.modelUnavailable', { model, error: (e as Error).message, current: String(this.models.currentValue) }));
        }
    }

    // ---------------------------------------------------------------- Notifications

    private notification(method: string, p: Params): void {
        if (method !== 'session/update') return;
        const u = p.update as AcpToolCall & { sessionUpdate: string; content?: unknown; used?: number; size?: number };
        // the commands also while the session loads or starts: the agent may announce them before its answer
        if (u?.sessionUpdate === 'available_commands_update' && (this.loading || !this.session || p.sessionId === this.session)) {
            this.commands = announcedCommands((u as { availableCommands?: unknown }).availableCommands);
            return;
        }
        if (this.loading || p.sessionId !== this.session) return;
        switch (u.sessionUpdate) {
            case 'agent_message_chunk': {
                const c = u.content as { type?: string; text?: string } | undefined;
                if (c?.type !== 'text' || !c.text) break;
                if (this.lastKind === 'tool') this.z.textStarts();
                this.lastKind = 'text';
                this.z.delta(c.text);
                break;
            }
            case 'tool_call':
                // Qwen Code announces a call while the model still writes its input: shown once that is there
                if (u._meta?.phase === 'preparing') {
                    this.calls.set(u.toolCallId, u);
                    this.preparing.add(u.toolCallId);
                } else this.toolStarts(u);
                break;
            case 'tool_call_update': {
                const x = merged(this.calls.get(u.toolCallId), u);
                if (!this.calls.has(u.toolCallId) || (this.preparing.has(u.toolCallId) && (u.rawInput || u.status === 'failed'))) this.toolStarts(x);
                this.calls.set(u.toolCallId, x);
                if (x.status === 'completed' || x.status === 'failed') this.toolDone(x);
                break;
            }
            case 'usage_update': {
                // `size`: the context window (ACP's UsageUpdate)
                if (typeof u.used === 'number' && u.used > 0) this.z.context(u.used, typeof u.size === 'number' && u.size > 0 ? u.size : undefined);
                // a cost only when the engine sends one in dollars; `amount` is the session's total so far
                const cost = (u as { cost?: { amount?: unknown; currency?: unknown } }).cost;
                if (cost && typeof cost.amount === 'number' && cost.currency === 'USD') this.costTotal(cost.amount);
                break;
            }
            default:
                break;
        }
    }

    /** The call as name and input (acpTool), after the agent's own fields were read. */
    private tool(x: AcpToolCall): ReturnType<typeof acpTool> {
        return acpTool(this.agent.precise?.(x) ?? x, this.ownTools, this.agent.shell);
    }

    private toolStarts(x: AcpToolCall): void {
        this.calls.set(x.toolCallId, x);
        this.preparing.delete(x.toolCallId);
        const a = this.tool(x);
        if (!a) return;
        this.lastKind = 'tool';
        this.toolStart.set(x.toolCallId, Date.now());
        this.z.tool(a.call);
    }

    private toolDone(x: AcpToolCall): void {
        const since = this.toolStart.get(x.toolCallId);
        if (since === undefined) return;
        this.toolStart.delete(x.toolCallId);
        this.z.toolResult(x.toolCallId, x.status === 'completed', truncate(acpResult(x)), Date.now() - since);
    }

    // ---------------------------------------------------------------- Requests of the agent

    private async request(method: string, p: Params, id: number | string): Promise<unknown> {
        const abort = new AbortController();
        this.requests.set(String(id), abort);
        try {
            switch (method) {
                case 'session/request_permission':
                    return await this.permission(p as { toolCall: AcpToolCall; options: { optionId: string; kind: string }[] }, abort.signal);
                case 'cursor/ask_question':
                    return await this.question(p as { title?: string; questions: AcpQuestion[] }, abort.signal);
                case 'cursor/create_plan': {
                    // Rare without plan mode; the plan appears in the chat and counts as accepted
                    const plan = p as { name?: string; plan?: string };
                    if (plan.plan) {
                        this.z.textStarts();
                        this.z.delta(`**Plan${plan.name ? `: ${plan.name}` : ''}**\n\n${plan.plan}\n\n`);
                    }
                    return { outcome: { outcome: 'accepted' } };
                }
                default:
                    throw new Error(`${method} is not supported by OpenFolk`);
            }
        } finally {
            this.requests.delete(String(id));
        }
    }

    private async permission(p: { toolCall: AcpToolCall; options: { optionId: string; kind: string }[] }, signal: AbortSignal): Promise<unknown> {
        const x = merged(this.calls.get(p.toolCall.toolCallId), p.toolCall);
        if (this.preparing.has(x.toolCallId)) this.toolStarts(x);
        const a = this.tool(x) ?? { name: 'mcp__acp__tool', input: { title: x.title ?? '' } };
        const r = await this.z.approval(a.name, a.input, signal, this.agent.alwaysForGood ? undefined : SESSION_ALWAYS);
        if (signal.aborted) return { outcome: { outcome: 'cancelled' } };
        const option = choose(this.agent.alwaysForGood ? p.options.filter((o) => !o.kind.endsWith('_always')) : p.options, r);
        return option ? { outcome: { outcome: 'selected', optionId: option } } : { outcome: { outcome: 'cancelled' } };
    }

    /** cursor/ask_question via the same question card as AskUserQuestion. */
    private async question(p: { title?: string; questions: AcpQuestion[] }, signal: AbortSignal): Promise<unknown> {
        const questions = p.questions.map((q) => ({
            question: q.prompt,
            header: (p.title || t('acp.questionHeader')).slice(0, 12),
            options: q.options.map((o) => ({ label: o.label, description: '' })),
            multiSelect: !!q.allowMultiple,
        }));
        const r = await this.z.approval('AskUserQuestion', { questions }, signal);
        if (signal.aborted) return { outcome: { outcome: 'cancelled' } };
        if (r.behavior !== 'allow') return { outcome: { outcome: 'skipped', reason: r.message } };
        const answers = (r.updatedInput?.answers ?? {}) as Record<string, string>;
        return { outcome: { outcome: 'answered', answers: questionAnswers(p.questions, answers) } };
    }
}

// ------------------------------------------------------------------ Mapping

/** Answers of the question card (per question the chosen label, several separated by commas) as option ids. */
export function questionAnswers(questions: AcpQuestion[], answers: Record<string, string>): { questionId: string; selectedOptionIds: string[] }[] {
    return questions.map((q) => {
        const chosen = (answers[q.prompt] ?? '').split(/,\s*/).map((s) => s.trim()).filter(Boolean);
        return { questionId: q.id, selectedOptionIds: q.options.filter((o) => chosen.includes(o.label)).map((o) => o.id) };
    });
}

/** Matching option of the permission request: "always" only if the user wanted it and the agent offers it. */
export function choose(options: { optionId: string; kind: string }[], r: PermissionResult): string | undefined {
    const first = (...kinds: string[]) => kinds.map((k) => options.find((o) => o.kind === k)).find(Boolean)?.optionId;
    if (r.behavior !== 'allow') return first('reject_once', 'reject_always');
    return r.updatedPermissions?.length ? first('allow_always', 'allow_once') : first('allow_once', 'allow_always');
}

function stopReason(reason: string): string | undefined {
    switch (reason) {
        case 'end_turn': return undefined;
        case 'cancelled': return t('engine.interrupted');
        case 'refusal': return t('acp.refusal');
        case 'max_tokens': return t('acp.maxTokens');
        case 'max_turn_requests': return t('acp.maxTurns');
        default: return undefined;
    }
}

function withoutEmpty<T extends object>(o: T): Partial<T> {
    return Object.fromEntries(Object.entries(o).filter(([, w]) => w !== null && w !== undefined)) as Partial<T>;
}

/** A call with an update's fields; `_meta` adds up, since some updates carry only a part of it. */
function merged(x: AcpToolCall | undefined, u: AcpToolCall): AcpToolCall {
    return { ...x, ...withoutEmpty(u), _meta: { ...x?._meta, ...u._meta } } as AcpToolCall;
}

function text(x: unknown): string {
    return typeof x === 'string' ? x : '';
}

/**
 * Tool call of the agent as name and input as in Claude Code, so display and approval rules (policy.ts) apply
 * the same way. null for pure thinking steps.
 */
export function acpTool(x: AcpToolCall, own: string[] = [], shell?: 'Bash' | 'PowerShell'): { call: ToolCall; name: string; input: Record<string, unknown> } | null {
    const raw = (x.rawInput && typeof x.rawInput === 'object' ? x.rawInput : {}) as Record<string, unknown>;
    const title = x.title ?? '';
    const paths = [...new Set([
        ...(x.locations ?? []).map((l) => l.path),
        ...(x.content ?? []).flatMap((c) => (c.type === 'diff' ? [c.path] : [])),
        ...[raw.path, raw.file_path, raw.filePath].map(text).filter(Boolean),
    ])];
    const make = (name: string, input: Record<string, unknown>) => ({ call: { id: x.toolCallId, name, summary: toolSummary(name, input) }, name, input });

    // OpenFolk's own tools pass without a question, so only a call without a concrete kind counts as one, and only by
    // its exact name or a title like "openfolk: send_file" (OpenCode: "openfolk_send_file"): a shell command or an edit
    // whose title merely mentions send_file must stay what it is
    const concrete = ['execute', 'edit', 'delete', 'move', 'read', 'search', 'fetch'].includes(x.kind ?? '');
    // (Hermes: "mcp__openfolk__send_file")
    const ownTool = concrete ? undefined : own.find((w) => x.name === w || title === w || new RegExp(`^(mcp__)?openfolk(\\W+|_+)${w}$`, 'i').test(title.trim()));
    if (ownTool) return make(`mcp__openfolk__${ownTool}`, raw);
    switch (x.kind) {
        case 'execute': {
            // Hermes titles a command "terminal: <command>" and sends it as rawInput only with the approval
            const label = title.replace(/^terminal:\s+/, '');
            const command = Array.isArray(raw.command) ? raw.command.map(String).join(' ') : text(raw.command) || text(raw.cmd) || label;
            return make(shell ?? shellName(command), { command: withoutShell(command), description: label !== command ? text(raw.description) || title : '' });
        }
        case 'edit':
        case 'delete':
        case 'move': {
            const diffs = (x.content ?? []).flatMap((c) => (c.type === 'diff' ? [`${c.path}\n${c.oldText ? `- ${c.oldText.slice(0, 600)}\n` : ''}+ ${c.newText.slice(0, 600)}`] : []));
            const r = make('Write', { file_path: paths.join(', ') || title, files: paths, ...(x.kind === 'edit' ? {} : { deleted: paths }), content: diffs.join('\n\n') || title });
            return { ...r, call: { ...r.call, name: 'Edit', summary: toolSummary('Edit', { file_path: paths.join(', ') || title }) } };
        }
        case 'read':
            return make('Read', { file_path: paths[0] ?? title });
        case 'search':
            return make('Grep', { pattern: text(raw.pattern) || text(raw.query) || title.replace(/^search:\s+/, '') });
        case 'fetch':
            return make('WebFetch', { url: text(raw.url) || text(raw.query) || title });
        case 'think':
        case 'switch_mode':
            return null;
        default: {
            // policy.ts asks for these in "risky": the name comes from a free-text title, not from a tool's real name
            const short = (x.name || title || 'tool').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'tool';
            return make(`mcp__acp__${short}`, raw);
        }
    }
}

export function acpResult(x: AcpToolCall): string {
    const parts = (x.content ?? []).map((c) => {
        if (c.type === 'content') return c.content.type === 'text' ? c.content.text ?? '' : c.content.type === 'image' ? '[Image]' : '';
        if (c.type === 'diff') return `${c.path}\n${c.newText}`;
        return '[Terminal]';
    }).filter(Boolean);
    if (!parts.length) {
        const r = x.rawOutput as { output?: unknown; stdout?: unknown; stderr?: unknown } | string | undefined;
        if (typeof r === 'string') parts.push(r);
        else if (r) parts.push([r.output, r.stdout, r.stderr].map(text).filter(Boolean).join('\n'));
    }
    return parts.join('\n');
}

/**
 * The commands of an ACP update `available_commands_update` (`{ name, description, input?: { hint } }`) as the picker
 * lists Claude's: names usable as "/name", at most 200, texts cut to a sane length.
 */
export function announcedCommands(list: unknown): SlashCommand[] {
    if (!Array.isArray(list)) return [];
    const out: SlashCommand[] = [];
    for (const c of list.slice(0, 200) as { name?: unknown; description?: unknown; input?: { hint?: unknown } | null }[]) {
        const name = typeof c?.name === 'string' ? c.name.replace(/^\//, '').trim() : '';
        // the whole name must be one command word ("/name"), as isCommand() reads the start of a message
        if (!/^[\p{L}\p{N}_][\p{L}\p{N}_:.-]*$/u.test(name)) continue;
        const hint = c.input && typeof c.input.hint === 'string' ? c.input.hint : '';
        out.push({ name: name.slice(0, 80), description: typeof c.description === 'string' ? c.description.slice(0, 300) : '', argumentHint: hint.slice(0, 120) });
    }
    return out;
}

/** Content of a job (text or Claude content blocks) as an ACP prompt; PDFs are available as a file. */
export function acpInput(content: string | Record<string, unknown>[], images = true): Record<string, unknown>[] {
    if (typeof content === 'string') return [{ type: 'text', text: content }];
    const r: Record<string, unknown>[] = [];
    for (const b of content) {
        const source = b.source as { type?: string; media_type?: string; data?: string } | undefined;
        if (b.type === 'text') r.push({ type: 'text', text: String(b.text ?? '') });
        else if (b.type === 'image' && images && source?.type === 'base64') r.push({ type: 'image', mimeType: source.media_type, data: source.data });
    }
    return r.length ? r : [{ type: 'text', text: '' }];
}

function truncate(s: string): string {
    return s.length > MAX_RESULT ? s.slice(0, MAX_RESULT) + '\n…' : s;
}
