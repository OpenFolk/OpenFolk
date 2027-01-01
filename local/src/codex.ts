// Connection to OpenAI Codex via `codex app-server` (JSON-RPC over stdio), as a second engine next to Claude Code.
// A bot runs with Codex if its model is 'codex' or 'codex:<model>'. Sign-in through the ChatGPT subscription (login
// of the Codex CLI or app in ~/.codex), or, if the machine settings say so, the OpenAI API key stored there. Keys from
// the environment are never used.

import type { TurnUsage } from '../../shared/protocol.ts';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import type { PermissionResult, PermissionUpdate } from '@anthropic-ai/claude-agent-sdk';
import type { StdioMcp } from './browser-automation.ts';
import { claudeConfigDir, engineEnv, engineKeyFor } from './engine-home.ts';
import { fetchedPackage } from './engine-install.ts';
import { t } from './i18n.ts';
import { codexConfigEffort, codexConfigModel, codexEfforts, withCodexDefault } from './engine-default.ts';
import { activeCodexHome, activeCodexSignIn, OWN_LOGIN } from './codex-signins.ts';
import { dataPath } from './store.ts';
import { planChecklist } from './checklist.ts';
import type { EffortLevel, ModelInfo, ChecklistItem, ToolCall } from '../../shared/protocol.ts';
import { RpcProcess, type Params } from './rpc.ts';
import { toolSummary } from './session.ts';

const MAX_RESULT = 4000;

/** Variables through which Codex would bill via an API key the machine settings do not know of. */
const API_KEYS = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'OPENAI_BASE_URL'];

const PACKAGES: Record<string, [string, string]> = {
    'win32-x64': ['@openai/codex-win32-x64', 'x86_64-pc-windows-msvc'],
    'win32-arm64': ['@openai/codex-win32-arm64', 'aarch64-pc-windows-msvc'],
    'darwin-x64': ['@openai/codex-darwin-x64', 'x86_64-apple-darwin'],
    'darwin-arm64': ['@openai/codex-darwin-arm64', 'aarch64-apple-darwin'],
    'linux-x64': ['@openai/codex-linux-x64', 'x86_64-unknown-linux-musl'],
    'linux-arm64': ['@openai/codex-linux-arm64', 'aarch64-unknown-linux-musl'],
};

/** Path to the Codex CLI: CODEX_BIN, otherwise the binary from the npm dependency @openai/codex. */
export function codexBinary(): string {
    if (process.env.CODEX_BIN?.trim()) return process.env.CODEX_BIN.trim();
    const pkg = PACKAGES[`${process.platform}-${process.arch}`];
    if (!pkg) throw new Error(`Codex is not available for ${process.platform}-${process.arch}`);
    const require = createRequire(import.meta.url);
    let root: string;
    try {
        root = path.dirname(require.resolve(`${pkg[0]}/package.json`));
    } catch {
        // optional dependency, left out of the desktop app and with `npm install --omit=optional`: the sign-in fetches it
        const fetched = fetchedPackage(pkg[0]);
        if (!fetched) throw new Error(t('engine.codexMissing'));
        root = fetched;
    }
    return path.join(root, 'vendor', pkg[1], 'bin', process.platform === 'win32' ? 'codex.exe' : 'codex');
}

/**
 * Without API keys and with the account's CODEX_HOME (engine-home.ts). The app-server ignores keys in the environment
 * and keeps a key login in place of the ChatGPT one, so a key gets a folder of its own (CodexConnection.start signs in
 * there): ~/.codex keeps the subscription login for switching back. Threads stay in the folder they were started in.
 * On the subscription a further sign-in of the account's (codex-signins.ts, `signIns`) runs in its own folder.
 */
export function codexEnv(base: NodeJS.ProcessEnv = process.env, keyHome = true, extra: Record<string, string> = {}, signIns = true): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = engineEnv({ ...base, CODEX_MANAGED_BY_NPM: '1' }, extra);
    for (const k of API_KEYS) delete env[k];
    if (keyHome && engineKeyFor('codex')) {
        env.CODEX_HOME = dataPath('codex-apikey');
        fs.mkdirSync(env.CODEX_HOME, { recursive: true });
    } else if (keyHome && signIns) {
        const home = activeCodexHome();
        if (home) env.CODEX_HOME = home;
    }
    return env;
}

/** The sign-in a Codex process started now runs on: a further one of the account's only on the subscription. */
export function codexSignInNow(): string {
    return engineKeyFor('codex') ? OWN_LOGIN : activeCodexSignIn();
}

/**
 * The CODEX_HOME whose config.toml the settings read and write (the key's own folder with a key, else the account's or
 * ~/.codex); a further sign-in gets a copy of it before every start (codex-signins.ts).
 */
export function codexHome(): string {
    return codexEnv(process.env, true, {}, false).CODEX_HOME || path.join(os.homedir(), '.codex');
}

/**
 * Tool servers for Codex as `-c` overrides of its config.toml (mcp_servers.<name>): the values are TOML, and a JSON
 * string or array of strings is valid TOML too.
 */
export function codexMcpConfig(mcp: StdioMcp[]): string[] {
    return mcp.flatMap((m) => {
        const key = `mcp_servers.${m.name.replace(/[^\w-]/g, '_')}`;
        const env = Object.entries(m.env).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ');
        return ['-c', `${key}.command=${JSON.stringify(m.command)}`, '-c', `${key}.args=${JSON.stringify(m.args)}`, ...(env ? ['-c', `${key}.env={ ${env} }`] : [])];
    });
}

// ------------------------------------------------------------------ JSON-RPC

/** A `codex app-server` process with requests in both directions. */
export class CodexConnection extends RpcProcess {
    version = '';

    /** The OpenAI API key this connection signs in with, '' = the ChatGPT subscription. */
    readonly key: string;

    constructor(env: NodeJS.ProcessEnv = codexEnv(), key = engineKeyFor('codex'), mcp: StdioMcp[] = []) {
        super('Codex', codexBinary(), ['app-server', ...codexMcpConfig(mcp)], env);
        this.key = key;
    }

    /** The account type a session needs: the key's, or the ChatGPT subscription. */
    get account(): string {
        return this.key ? 'apiKey' : 'chatgpt';
    }

    async start(): Promise<void> {
        const r = await this.call<{ userAgent: string }>('initialize', {
            clientInfo: { name: 'openfolk', title: 'OpenFolk', version: '1.7.0' },
            // dynamic tools (thread/start.dynamicTools) are still experimental
            capabilities: { experimentalApi: true },
        });
        this.version = /\/(\d[^\s(]*)/.exec(r.userAgent)?.[1] ?? r.userAgent;
        this.notify('initialized');
        if (this.key) await this.call('account/login/start', { type: 'apiKey', apiKey: this.key });
    }
}

/** The ChatGPT account signed in in a Codex folder, as Codex reports it (account/read); null = none or not ChatGPT. */
export async function codexAccountIn(home: string): Promise<{ email: string; plan: string; workspace: string } | null> {
    const v = new CodexConnection({ ...codexEnv(process.env, false), CODEX_HOME: home }, '');
    try {
        await v.start();
        const r = await v.call<{ account: { type: string; email?: string | null; planType?: string; workspaceName?: string | null } | null }>('account/read', { refreshToken: false });
        const a = r.account;
        return a?.type === 'chatgpt' ? { email: a.email ?? '', plan: a.planType ?? '', workspace: a.workspaceName ?? '' } : null;
    } finally {
        v.stop();
    }
}

// ------------------------------------------------------------------ Models

/** Models Codex offers; 'codex' stands for Codex's default. None without the login the machine settings ask for. */
export async function codexModels(): Promise<ModelInfo[]> {
    const v = new CodexConnection();
    try {
        await v.start();
        const account = await v.call<{ account: { type: string } | null }>('account/read', { refreshToken: false });
        if (account.account?.type !== v.account) return [];
        const r = await v.call<{ data: { id: string; displayName: string; hidden: boolean; isDefault: boolean; supportedReasoningEfforts?: unknown; defaultReasoningEffort?: unknown }[] }>('model/list', {});
        const visible = r.data.filter((m) => !m.hidden);
        const fallback = visible.find((m) => m.isDefault) ?? visible[0];
        // the efforts each model takes; without one of the chat it runs at config.toml's, else at the model's default
        const configured = codexConfigEffort(codexHome());
        const efforts = (m: (typeof visible)[number]): Pick<ModelInfo, 'efforts' | 'effort'> => {
            const list = codexEfforts(m.supportedReasoningEfforts);
            if (!list.length) return {};
            const own = codexEfforts([m.defaultReasoningEffort])[0];
            const effort = configured && list.includes(configured) ? configured : own;
            return { efforts: list, ...(effort ? { effort } : {}), ...(own ? { effortOwn: own } : {}) };
        };
        const list: ModelInfo[] = visible.map((m) => ({ value: `codex:${m.id}`, resolvedModel: `codex:${m.id}`, displayName: `${m.displayName} (Codex)`, ...efforts(m) }));
        if (fallback) list.unshift({ value: 'codex', resolvedModel: `codex:${fallback.id}`, displayName: 'Codex' });
        // 'codex' as the sessions really start: the model of its config.toml, if it names one (engine-default.ts)
        const out = withCodexDefault(list, codexConfigModel(codexHome()));
        // 'codex' takes the efforts of the model it points at
        return out.map((m) => {
            if (m.value !== 'codex') return m;
            const target = out.find((x) => x.value === m.resolvedModel);
            return target?.efforts ? { ...m, efforts: target.efforts, ...(target.effort ? { effort: target.effort } : {}), ...(target.effortOwn ? { effortOwn: target.effortOwn } : {}) } : m;
        });
    } finally {
        v.stop();
    }
}

// ------------------------------------------------------------------ Instructions

/**
 * Codex does not read CLAUDE.md. So a Codex bot follows the same rules as Claude Code, the CLAUDE.md files are
 * added the way Claude Code loads them: the global one from ~/.claude, then per folder from the root down to the
 * working folder, with included @ files. `withMemory`: the index of Claude Code's notes of the folder as well (the base
 * load of a Claude bot counts MEMORY.md as a part of its own, base-load.ts).
 */
export function claudeInstructions(folder: string, claudeDir = claudeConfigDir(), withMemory = true): string {
    const files = [path.join(claudeDir, 'CLAUDE.md')];
    const parts = path.resolve(folder).split(path.sep);
    for (let i = 1; i <= parts.length; i++) {
        const dir = parts.slice(0, i).join(path.sep) || path.sep;
        const d = /^[A-Za-z]:$/.test(dir) ? dir + path.sep : dir;
        files.push(path.join(d, 'CLAUDE.md'), path.join(d, '.claude', 'CLAUDE.md'), path.join(d, 'CLAUDE.local.md'));
    }
    const seen = new Set<string>();
    const blocks: string[] = [];
    for (const file of files) {
        const content = withImports(file, os.homedir(), seen, 0);
        if (content?.trim()) blocks.push(`Content of ${file}:\n\n${content.trim()}`);
    }
    // .claude/rules the way Claude Code knows them: the global ones, then per folder from the root down
    const ruleDirs = [path.join(claudeDir, 'rules')];
    for (let i = 1; i <= parts.length; i++) {
        const dir = parts.slice(0, i).join(path.sep) || path.sep;
        ruleDirs.push(path.join(/^[A-Za-z]:$/.test(dir) ? dir + path.sep : dir, '.claude', 'rules'));
    }
    // a folder below the home directory would meet ~/.claude/rules a second time
    const rules = [...new Map(ruleDirs.map((d) => [path.resolve(d).toLowerCase(), d])).values()].flatMap((d) => ruleFiles(d));
    const always = rules.filter((r) => !r.paths.length);
    const scoped = rules.filter((r) => r.paths.length);
    for (const r of always) blocks.push(`Content of ${r.file}:\n\n${r.body}`);
    if (scoped.length) {
        blocks.push(['Further rules, each for certain files only (patterns relative to the folder that holds the .claude directory). Before you read or change a file matching one of the patterns, read that rule file and follow it:',
            ...scoped.map((r) => `- ${r.file} (${r.paths.join(', ')})`)].join('\n'));
    }
    const memory = withMemory ? claudeMemoryIndex(folder, claudeDir) : null;
    if (memory) {
        blocks.push(`Notes kept from earlier sessions in this folder (index ${memory.file}; each line points to a file in that directory with the full note, read it when the line matters):\n\n${memory.text}`);
    }
    return blocks.join('\n\n');
}

interface RuleFile {
    file: string;
    /** Glob patterns of the frontmatter's `paths`; none = the rule always applies. */
    paths: string[];
    body: string;
}

/** The rule files of a .claude/rules directory, also in its subdirectories, with the patterns of their frontmatter. */
function ruleFiles(dir: string, depth = 0): RuleFile[] {
    let entries: fs.Dirent[];
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
        return [];
    }
    const out: RuleFile[] = [];
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        const file = path.join(dir, e.name);
        if (e.isDirectory() && depth < 3) out.push(...ruleFiles(file, depth + 1));
        if (!e.isFile() || !e.name.toLowerCase().endsWith('.md')) continue;
        let text: string;
        try {
            text = fs.readFileSync(file, 'utf8');
        } catch {
            continue;
        }
        const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
        const paths: string[] = [];
        if (front) {
            const block = /^paths:[ \t]*(.*)$((?:\r?\n[ \t]+-.*)*)/m.exec(front[1]);
            if (block) {
                const inline = block[1].trim().replace(/^\[|\]$/g, '');
                if (inline) paths.push(...inline.split(',').map((p) => p.trim().replace(/^["']|["']$/g, '')).filter(Boolean));
                for (const m of block[2].matchAll(/^[ \t]+-\s*(.+?)\s*$/gm)) paths.push(m[1].replace(/^["']|["']$/g, ''));
            }
        }
        const body = (front ? text.slice(front[0].length) : text).trim();
        if (body) out.push({ file, paths, body });
    }
    return out;
}

/**
 * The index of Claude Code's memory for a folder (`<claude>/projects/<folder with - for every other character>/memory/MEMORY.md`),
 * so notes and corrections the user gave Claude hold for the other engines too. Only the index: the notes themselves
 * are read on demand, like Claude Code does.
 */
export function claudeMemoryIndex(folder: string, claudeDir = claudeConfigDir()): { file: string; text: string } | null {
    const slug = path.resolve(folder).replace(/[^A-Za-z0-9]/g, '-');
    const projects = path.join(claudeDir, 'projects');
    let names: string[];
    try {
        names = fs.readdirSync(projects);
    } catch {
        return null;
    }
    // Windows: the drive letter appears in either case (C-- and c--)
    const name = names.find((n) => n === slug) ?? (process.platform === 'win32' ? names.find((n) => n.toLowerCase() === slug.toLowerCase()) : undefined);
    if (!name) return null;
    const file = path.join(projects, name, 'memory', 'MEMORY.md');
    try {
        const text = fs.readFileSync(file, 'utf8').trim();
        return text ? { file, text: text.slice(0, 12000) } : null;
    } catch {
        return null;
    }
}

function withImports(file: string, home: string, seen: Set<string>, depth: number): string | null {
    const key = path.resolve(file).toLowerCase();
    if (seen.has(key) || depth > 4) return null;
    let text: string;
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch {
        return null;
    }
    seen.add(key);
    let inCode = false;
    return text.split('\n').map((line) => {
        if (/^\s*```/.test(line)) inCode = !inCode;
        const m = inCode ? null : /^\s*@(\S+)\s*$/.exec(line);
        if (!m) return line;
        const target = m[1].startsWith('~/') ? path.join(home, m[1].slice(2)) : path.resolve(path.dirname(file), m[1]);
        return withImports(target, home, seen, depth + 1) ?? line;
    }).join('\n');
}

// ------------------------------------------------------------------ Run of a bot session

export interface EngineAccount {
    plan: string | null;
    version: string;
    model: string;
}

export interface CodexLimit {
    usedPercent: number;
    windowDurationMins: number | null;
    resetsAt: number | null;
}

export interface CodexLimits {
    primary: CodexLimit | null;
    secondary: CodexLimit | null;
    rateLimitReachedType: string | null;
    /** The bucket these windows belong to: 'codex', or a model's own one on the bigger plans. */
    limitId?: string | null;
}

/**
 * The 5-hour and the weekly window of a report, told by their length: a plan without a 5-hour limit reports the week as
 * `primary`. Without a length by position, as Codex used to order them.
 */
export function codexWindows(l: CodexLimits): { fiveHour: CodexLimit | null; week: CodexLimit | null } {
    const out: { fiveHour: CodexLimit | null; week: CodexLimit | null } = { fiveHour: null, week: null };
    for (const [w, position] of [[l.primary, 'fiveHour'], [l.secondary, 'week']] as const) {
        if (!w) continue;
        const slot = w.windowDurationMins ? (w.windowDurationMins >= 24 * 60 ? 'week' : 'fiveHour') : position;
        if (!out[slot] || w.usedPercent > out[slot].usedPercent) out[slot] = w;
    }
    return out;
}

/**
 * A rolling update (account/rateLimits/updated) is sparse: a window it leaves out keeps its last value until it resets.
 * null = nothing to report: another bucket's update, whose figures are not the plan's; its reached limit still counts.
 */
export function mergeCodexLimits(old: CodexLimits | null, l: CodexLimits, now = Date.now() / 1000): CodexLimits | null {
    if (l.limitId && l.limitId !== 'codex') return l.rateLimitReachedType ? l : null;
    const had = old && (!old.limitId || old.limitId === 'codex') ? codexWindows(old) : { fiveHour: null, week: null };
    const got = codexWindows(l);
    const kept = (w: CodexLimit | null) => (w && (!w.resetsAt || w.resetsAt > now) ? w : null);
    return { ...l, primary: got.fiveHour ?? kept(had.fiveHour), secondary: got.week ?? kept(had.week) };
}

/** A tool of the backend that another engine can call (for Codex a dynamic tool, for ACP via MCP). */
export interface EngineTool {
    name: string;
    description: string;
    schema: Record<string, unknown>;
    /** MCP hints for a client that asks before some tools (remote-mcp.ts). */
    annotations?: Record<string, unknown>;
    /** `signal`: the engine waits no longer for the result. */
    run(args: Record<string, unknown>, signal?: AbortSignal): Promise<{ text: string; error?: boolean }>;
}

/** Feedback of another engine (Codex, ACP) to the BotSession. */
export interface EngineTarget {
    threadId(id: string): void;
    account(k: EngineAccount): void;
    /** The id of the model the engine says it runs on ('' = not told); `insteadOf`: it fell back from that one. */
    model?(id: string, insteadOf?: string): void;
    /** `signIn`: the account's sign-in the process runs on (codex-signins.ts). */
    limits(l: CodexLimits, signIn: string): void;
    notice(text: string): void;
    textStarts(): void;
    delta(text: string): void;
    tool(call: ToolCall): void;
    toolResult(id: string, ok: boolean, result: string, durationMs?: number): void;
    /** The engine's plan for the turn, whole, after every change; Codex only. */
    checklist?(items: ChecklistItem[]): void;
    /** `max`: the model's context window, if the engine reports it. */
    context(tokens: number, max?: number): void;
    /** Tokens or cost the engine reports during the turn, added up by the session. */
    usage?(u: TurnUsage): void;
    done(error?: string): void;
    approval(tool: string, input: Record<string, unknown>, signal: AbortSignal, suggestions?: PermissionUpdate[]): Promise<PermissionResult>;
}

export interface EngineStart {
    folder: string;
    /** Model id without the engine prefix; undefined = its default */
    model?: string;
    /** The chat's thinking effort (Codex: per job); undefined = the engine's own. The ACP engines take none. */
    effort?: EffortLevel;
    /** Stored thread or session id to continue */
    threadId?: string;
    instructions: string;
    tools: EngineTool[];
    /** Tool servers the engine starts itself (the browser automation, browser-automation.ts); missing = none. */
    mcp?: StdioMcp[];
    /** The bot's vault entries (vault.ts), on top of the engine's own environment, after its filters. */
    env?: Record<string, string>;
}

/** Approval "always for this session": Codex remembers it itself (acceptForSession). */
const SESSION_ALWAYS: PermissionUpdate[] = [{ type: 'addRules', rules: [{ toolName: 'codex' }], behavior: 'allow', destination: 'session' }];

const QUESTION_SCHEMA = {
    type: 'object',
    properties: {
        questions: {
            type: 'array',
            description: '1 to 4 questions',
            items: {
                type: 'object',
                properties: {
                    question: { type: 'string', description: 'The question, fully phrased' },
                    header: { type: 'string', description: 'Short label, at most 12 characters' },
                    options: {
                        type: 'array',
                        description: '2 to 4 possible answers',
                        items: { type: 'object', properties: { label: { type: 'string' }, description: { type: 'string' } }, required: ['label', 'description'] },
                    },
                    multiSelect: { type: 'boolean' },
                    info: { type: 'string', description: 'Background and what each option leads to, for whoever is unsure; folded away, Markdown' },
                    recommended: { type: 'string', description: 'The label of the option you recommend' },
                },
                required: ['question', 'header', 'options'],
            },
        },
    },
    required: ['questions'],
};

/**
 * Holds the app-server process and the thread of a bot session. Jobs come one after another (the BotSession
 * waits for `done`); approvals for commands and file changes go to the bot's approval rules.
 */
export class CodexRun {
    private v: CodexConnection | null = null;
    private starting: Promise<void> | null = null;
    private thread: string | null = null;
    private turnId: string | null = null;
    /** The thread's model as Codex reports it, and whether the running turn was moved to another one. */
    private threadModel = '';
    private rerouted = false;
    private errorMessage: string | null = null;
    private changes = new Map<string, { path: string; diff: string; gone: boolean }[]>();
    private toolStart = new Map<string, number>();
    private requests = new Map<string, AbortController>();
    private tools = new Map<string, EngineTool>();
    private lastLimits: CodexLimits | null = null;
    /** The account's sign-in the process started on (codex-signins.ts). */
    signIn = OWN_LOGIN;

    private z: EngineTarget;
    constructor(z: EngineTarget) {
        this.z = z;
    }

    get running(): boolean {
        return !!this.v?.running;
    }

    async send(content: string | Record<string, unknown>[], s: EngineStart): Promise<void> {
        try {
            await this.ready(s);
            this.errorMessage = null;
            const r = await this.v!.call<{ turn: { id: string } }>('turn/start', {
                threadId: this.thread,
                input: codexInput(content),
                model: s.model ?? null,
                // Codex knows no 'max'; a level the model does not take the chat cannot choose (ModelInfo.efforts)
                effort: s.effort && s.effort !== 'max' ? s.effort : null,
            });
            this.turnId = r.turn.id;
        } catch (e) {
            this.z.done((e as Error).message);
        }
    }

    async interrupt(): Promise<void> {
        if (!this.v || !this.thread || !this.turnId) return;
        await this.v.call('turn/interrupt', { threadId: this.thread, turnId: this.turnId }).catch(() => undefined);
    }

    close(): void {
        const v = this.v;
        this.v = null;
        this.starting = null;
        this.thread = null;
        this.turnId = null;
        for (const a of this.requests.values()) a.abort();
        this.requests.clear();
        v?.stop();
    }

    private ready(s: EngineStart): Promise<void> {
        if (this.v?.running && this.starting) return this.starting;
        this.close();
        this.signIn = codexSignInNow();
        const v = new CodexConnection(codexEnv(process.env, true, s.env), engineKeyFor('codex'), s.mcp);
        this.v = v;
        v.onNotification = (m, p) => this.notification(m, p);
        v.onRequest = (m, p, id) => this.request(m, p, id);
        v.onEnd = (error) => {
            if (this.v !== v) return;
            this.v = null;
            this.starting = null;
            this.thread = null;
            for (const a of this.requests.values()) a.abort();
            this.requests.clear();
            if (this.turnId) {
                this.turnId = null;
                this.z.done(error ?? t('engine.processEnded', { name: 'Codex' }));
            }
        };
        this.starting = this.open(v, s).catch((e: Error) => {
            this.close();
            throw e;
        });
        return this.starting;
    }

    private async open(v: CodexConnection, s: EngineStart): Promise<void> {
        await v.start();
        const account = await v.call<{ account: { type: string; planType?: string } | null }>('account/read', { refreshToken: false });
        if (account.account?.type !== v.account) {
            throw new Error(account.account
                ? t('codex.wrongAccount', { type: account.account.type })
                : t('codex.notSignedIn'));
        }
        if (!v.key) void v.call<{ rateLimits: CodexLimits }>('account/rateLimits/read').then((r) => this.reportLimits(r.rateLimits), () => undefined);

        this.tools = new Map(s.tools.map((w) => [w.name, w]));
        const thread = {
            cwd: s.folder,
            model: s.model ?? null,
            // No sandbox, as with Claude Code: what a bot may do is decided by the approvals in the app
            // ('untrusted' asks for everything except harmless read commands). workspace-write was tried on Windows
            // on 2026-10-15 (Codex 0.162.1): no command starts at all ("helper_unknown_error: setup refresh had
            // errors"), not even one inside the folder.
            approvalPolicy: 'untrusted',
            sandbox: 'danger-full-access',
            developerInstructions: s.instructions,
            // the newer models get the plan's tool (the checklist in the chat) only with this setting (Codex 0.180.0, 2026-12-27)
            config: { 'tools.update_plan.enabled': true },
        };
        type Answer = { thread: { id: string }; model: string };
        let r: Answer | null = null;
        if (s.threadId) {
            try {
                r = await v.call<Answer>('thread/resume', { ...thread, threadId: s.threadId, excludeTurns: true });
            } catch (e) {
                console.log(`codex: thread ${s.threadId} cannot be resumed: ${(e as Error).message}`);
                this.z.notice(t('engine.resumeFailed', { name: 'Codex' }));
            }
        }
        // Tools only exist when creating; a resumed thread keeps the ones from back then
        if (!r) r = await v.call<Answer>('thread/start', {
            ...thread,
            dynamicTools: [
                ...s.tools.map((w) => ({ type: 'function', name: w.name, description: w.description, inputSchema: w.schema })),
                { type: 'function', name: 'AskUserQuestion', description: 'Asks the user a question with possible answers and waits for the choice.', inputSchema: QUESTION_SCHEMA },
            ],
        });
        this.thread = r.thread.id;
        this.z.threadId(r.thread.id);
        this.z.account({ plan: account.account.planType ?? null, version: v.version, model: r.model });
        this.threadModel = r.model;
        this.rerouted = false;
        this.z.model?.(r.model);
    }

    private reportLimits(l: CodexLimits | undefined): void {
        if (!l) return;
        this.lastLimits = l;
        this.z.limits(l, this.signIn);
    }

    // ---------------------------------------------------------------- Notifications

    private notification(method: string, p: Params): void {
        if (p.threadId && p.threadId !== this.thread) return;
        switch (method) {
            case 'turn/started':
                this.turnId = (p.turn as { id: string }).id;
                // a move to another model holds for its turn only
                if (this.rerouted) this.z.model?.(this.threadModel);
                this.rerouted = false;
                break;
            case 'thread/settings/updated': {
                const model = (p.threadSettings as { model?: string } | undefined)?.model;
                if (!model) break;
                this.threadModel = model;
                if (!this.rerouted) this.z.model?.(model);
                break;
            }
            case 'model/rerouted':
                this.rerouted = true;
                this.z.model?.(String(p.toModel ?? ''), String(p.fromModel ?? ''));
                break;
            case 'item/agentMessage/delta':
                this.z.delta(String(p.delta ?? ''));
                break;
            case 'item/started':
                this.itemStarts(p.item as Item);
                break;
            case 'item/completed':
                this.itemDone(p.item as Item);
                break;
            case 'turn/plan/updated':
                this.z.checklist?.(planChecklist(p.plan));
                break;
            case 'thread/tokenUsage/updated': {
                const tu = p.tokenUsage as { last?: { inputTokens?: number; outputTokens?: number; cachedInputTokens?: number }; modelContextWindow?: number | null };
                const last = tu.last;
                if (last?.inputTokens) this.z.context(last.inputTokens, tu.modelContextWindow || undefined);
                // `last` is the latest model request; the session adds them up over the turn
                if (last) this.z.usage?.({ inputTokens: last.inputTokens ?? 0, outputTokens: last.outputTokens ?? 0, ...(last.cachedInputTokens ? { cacheReadTokens: last.cachedInputTokens } : {}) });
                break;
            }
            case 'account/rateLimits/updated':
                if (p.rateLimits) this.reportLimits(mergeCodexLimits(this.lastLimits, p.rateLimits as CodexLimits) ?? undefined);
                break;
            case 'error': {
                const e = p as { error?: { message?: string }; willRetry?: boolean };
                if (!e.willRetry && e.error?.message) this.errorMessage = e.error.message;
                break;
            }
            case 'serverRequest/resolved':
                this.requests.get(String(p.requestId))?.abort();
                break;
            case 'turn/completed': {
                const x = p.turn as { id: string; status: string; error: { message: string } | null };
                if (this.turnId && x.id !== this.turnId) break;
                this.turnId = null;
                this.changes.clear();
                this.toolStart.clear();
                // the limit first: the switch to another sign-in and the waiting for the reset look at it with the end
                if (this.lastLimits?.rateLimitReachedType) this.reportLimits(this.lastLimits);
                if (x.status === 'completed') this.z.done();
                else if (x.status === 'interrupted') this.z.done(t('engine.interrupted'));
                else this.z.done(x.error?.message ?? this.errorMessage ?? `Codex turn ${x.status}`);
                break;
            }
            default:
                break;
        }
    }

    private itemStarts(item: Item): void {
        if (item.type === 'agentMessage') {
            this.z.textStarts();
            return;
        }
        if (item.type === 'fileChange') this.changes.set(item.id, (item.changes ?? []).map((c) => ({ path: c.path, diff: c.diff, gone: goneBy(c) })));
        const call = toolFrom(item);
        if (!call) return;
        this.toolStart.set(item.id, Date.now());
        this.z.tool(call);
    }

    private itemDone(item: Item): void {
        if (!this.toolStart.has(item.id)) return;
        const duration = Date.now() - (this.toolStart.get(item.id) ?? Date.now());
        this.toolStart.delete(item.id);
        const { ok, text } = resultFrom(item);
        this.z.toolResult(item.id, ok, truncate(text), item.durationMs ?? duration);
    }

    // ---------------------------------------------------------------- Requests of the server

    private async request(method: string, p: Params, id: number | string): Promise<unknown> {
        const abort = new AbortController();
        this.requests.set(String(id), abort);
        try {
            switch (method) {
                case 'item/commandExecution/requestApproval': {
                    const command = withoutShell(String(p.command ?? ''));
                    const r = await this.z.approval(shellName(String(p.command ?? '')), { command, description: p.reason ? String(p.reason) : '' }, abort.signal, SESSION_ALWAYS);
                    return { decision: decision(r) };
                }
                case 'item/fileChange/requestApproval': {
                    const changes = this.changes.get(String(p.itemId)) ?? [];
                    const files = changes.map((a) => a.path);
                    const r = await this.z.approval('Write', {
                        file_path: files.join(', ') || String(p.grantRoot ?? ''),
                        files,
                        ...(changes.some((a) => a.gone) ? { deleted: changes.filter((a) => a.gone).map((a) => a.path) } : {}),
                        content: changes.map((a) => `${a.path}\n${a.diff}`).join('\n\n'),
                    }, abort.signal, SESSION_ALWAYS);
                    return { decision: decision(r) };
                }
                case 'item/tool/call':
                    return await this.toolCall(String(p.tool), (p.arguments ?? {}) as Record<string, unknown>, abort.signal);
                case 'item/tool/requestUserInput':
                    return await this.userInput(p.questions as InputQuestion[], abort.signal);
                case 'mcpServer/elicitation/request':
                    return await this.elicitation(p, abort.signal);
                default:
                    throw new Error(`${method} is not supported by OpenFolk`);
            }
        } finally {
            this.requests.delete(String(id));
        }
    }

    private async toolCall(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<unknown> {
        const answer = (text: string, ok = true) => ({ success: ok, contentItems: [{ type: 'inputText', text }] });
        if (name === 'AskUserQuestion') {
            const r = await this.z.approval('AskUserQuestion', args, signal);
            if (r.behavior !== 'allow') return answer(r.message || 'The user did not answer.', false);
            const answers = (r.updatedInput?.answers ?? {}) as Record<string, string>;
            return answer(Object.entries(answers).map(([q, a]) => `"${q}": ${a}`).join('\n') || 'No answer');
        }
        const w = this.tools.get(name);
        if (!w) return answer(`Tool ${name} does not exist.`, false);
        try {
            const r = await w.run(args, signal);
            return answer(r.text, !r.error);
        } catch (e) {
            return answer((e as Error).message, false);
        }
    }

    /**
     * An MCP server asks the user through Codex (mcpServer/elicitation/request): Codex's approval of an MCP tool call
     * comes this way too. Until 1.1.0 it was declined unseen, so such a call always failed with "user rejected MCP tool
     * call" (report of a user, 2026-12-08). Now it is an approval card of the bot, under the bot's approval rules like
     * any tool: allowed, a form without fields is accepted empty, fields get their defaults; a form whose required
     * fields have no default, or a link to open, cannot be answered from a card and is declined with the card's answer.
     */
    private async elicitation(p: Params, signal: AbortSignal): Promise<unknown> {
        const server = String(p.serverName ?? 'mcp');
        const message = String(p.message ?? '');
        const schema = (p.requestedSchema && typeof p.requestedSchema === 'object' ? p.requestedSchema : {}) as { properties?: Record<string, { default?: unknown }>; required?: string[] | null };
        const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
        const content: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(props)) if (v && v.default !== undefined && v.default !== null) content[k] = v.default;
        const answerable = p.mode !== 'url' && (schema.required ?? []).every((k) => k in content);
        const r = await this.z.approval(`mcp__${server.replace(/[^\w-]/g, '_')}`, {
            description: message, server, ...(p.mode === 'url' && p.url ? { url: String(p.url) } : {}),
        }, signal);
        if (r.behavior !== 'allow') return { action: 'decline', content: null, _meta: null };
        if (!answerable) return { action: 'decline', content: null, _meta: null };
        return { action: 'accept', content, _meta: null };
    }

    /** request_user_input of Codex (e.g. in plan mode) via the same question card as AskUserQuestion. */
    private async userInput(questions: InputQuestion[], signal: AbortSignal): Promise<unknown> {
        const list = questions.map((f) => ({ question: f.question, header: f.header, options: f.options ?? [], multiSelect: false }));
        const r = await this.z.approval('AskUserQuestion', { questions: list }, signal);
        const answers = r.behavior === 'allow' ? (r.updatedInput?.answers ?? {}) as Record<string, string> : {};
        return { answers: Object.fromEntries(questions.map((f) => [f.id, { answers: answers[f.question] ? [answers[f.question]] : [] }])) };
    }
}

// ------------------------------------------------------------------ Mapping the items

/** Whether a change of a patch takes the file away from its path: deleted or moved. */
const goneBy = (c: { kind?: string | { type?: string; move_path?: string | null } }): boolean =>
    (typeof c.kind === 'string' ? c.kind === 'delete' : c.kind?.type === 'delete' || Boolean(c.kind?.move_path));

export interface Item {
    type: string;
    id: string;
    command?: string;
    aggregatedOutput?: string | null;
    exitCode?: number | null;
    status?: string;
    durationMs?: number | null;
    /** `kind`: add, delete or update, with move_path where the file goes elsewhere. */
    changes?: { path: string; diff: string; kind?: string | { type?: string; move_path?: string | null } }[];
    server?: string;
    tool?: string;
    arguments?: unknown;
    result?: { content?: unknown[] } | null;
    error?: { message: string } | null;
    contentItems?: { type: string; text?: string }[] | null;
    success?: boolean | null;
    query?: string;
    path?: string;
    prompt?: string | null;
}

interface InputQuestion {
    id: string;
    header: string;
    question: string;
    options: { label: string; description: string }[] | null;
}

/** Program path, also in quotes with spaces (e.g. "C:\Program Files\Git\usr\bin\bash.exe"). */
const program = (names: string) => `(?:"[^"]*?(?:${names})(?:\\.exe)?"|\\S*?(?:${names})(?:\\.exe)?)`;
const POWERSHELL = new RegExp(`^${program('powershell|pwsh')}\\s+(?:-NoProfile\\s+|-NoLogo\\s+|-NonInteractive\\s+)*-Command\\s+"([\\s\\S]*)"\\s*$`, 'i');
const BASH = new RegExp(`^${program('bash|zsh|sh')}\\s+-l?c\\s+'([\\s\\S]*)'\\s*$`, 'i');

/** Codex starts commands as `"…\powershell.exe" -Command "…"` or `bash -lc '…'`; only the command is shown. */
export function withoutShell(command: string): string {
    return (POWERSHELL.exec(command) ?? BASH.exec(command))?.[1] ?? command;
}

/** Tool name as in Claude Code, so display and approval rules apply the same way. */
export function shellName(command: string): string {
    if (BASH.test(command)) return 'Bash';
    return POWERSHELL.test(command) || process.platform === 'win32' ? 'PowerShell' : 'Bash';
}

export function toolFrom(item: Item): ToolCall | null {
    const call = (name: string, input: Record<string, unknown>): ToolCall => ({ id: item.id, name, summary: toolSummary(name, input) });
    switch (item.type) {
        case 'commandExecution':
            return call(shellName(item.command ?? ''), { command: withoutShell(item.command ?? '') });
        case 'fileChange': {
            const paths = (item.changes ?? []).map((c) => c.path);
            return { id: item.id, name: 'Edit', summary: toolSummary('Edit', { file_path: paths.join(', ') }) };
        }
        case 'mcpToolCall':
            return call(`mcp__${item.server}__${item.tool}`, (item.arguments ?? {}) as Record<string, unknown>);
        case 'dynamicToolCall':
            return call(item.tool === 'AskUserQuestion' ? 'AskUserQuestion' : `mcp__openfolk__${item.tool}`, (item.arguments ?? {}) as Record<string, unknown>);
        case 'webSearch':
            return call('WebSearch', { query: item.query ?? '' });
        case 'imageView':
            return call('Read', { file_path: item.path ?? '' });
        case 'collabAgentToolCall':
            return call('Agent', { prompt: item.prompt ?? '' });
        default:
            return null;
    }
}

export function resultFrom(item: Item): { ok: boolean; text: string } {
    switch (item.type) {
        case 'commandExecution':
            return { ok: item.status === 'completed' && (item.exitCode ?? 0) === 0, text: item.status === 'declined' ? t('engine.declined') : item.aggregatedOutput ?? '' };
        case 'fileChange':
            return { ok: item.status === 'completed', text: item.status === 'declined' ? t('engine.declined') : (item.changes ?? []).map((c) => `${c.path}\n${c.diff}`).join('\n\n') };
        case 'mcpToolCall':
            return {
                ok: !item.error,
                text: item.error?.message ?? (item.result?.content ?? []).map((c) => {
                    const b = c as { type?: string; text?: string };
                    return b.type === 'text' ? b.text ?? '' : b.type === 'image' ? '[Image]' : '';
                }).join('\n'),
            };
        case 'dynamicToolCall':
            return { ok: item.success !== false, text: (item.contentItems ?? []).map((c) => c.text ?? '').join('\n') };
        default:
            return { ok: item.status !== 'failed', text: '' };
    }
}

function decision(r: PermissionResult): string {
    if (r.behavior !== 'allow') return 'decline';
    return r.updatedPermissions?.length ? 'acceptForSession' : 'accept';
}

/** Content of a job (text or Claude content blocks) as input for Codex; PDFs are available as a file. */
export function codexInput(content: string | Record<string, unknown>[]): Record<string, unknown>[] {
    const text = (x: string) => ({ type: 'text', text: x, text_elements: [] });
    if (typeof content === 'string') return [text(content)];
    const r: Record<string, unknown>[] = [];
    for (const b of content) {
        const source = b.source as { type?: string; media_type?: string; data?: string } | undefined;
        if (b.type === 'text') r.push(text(String(b.text ?? '')));
        else if (b.type === 'image' && source?.type === 'base64') r.push({ type: 'image', url: `data:${source.media_type};base64,${source.data}` });
    }
    return r.length ? r : [text('')];
}

export function truncate(text: string): string {
    return text.length > MAX_RESULT ? text.slice(0, MAX_RESULT) + '\n…' : text;
}
