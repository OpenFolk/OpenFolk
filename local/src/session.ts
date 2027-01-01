import { addUsage } from './usage.ts';
import { orgLine } from './org-chart.ts';
import { ensureHostingSkills } from './hosting-skills.ts';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
    query,
    type HookInput,
    type McpServerConfig,
    type ModelUsage,
    type Options,
    type PermissionResult,
    type PermissionUpdate,
    type Query,
    type SDKMessage,
    type SDKRateLimitInfo,
    type SDKUserMessage,
    type SlashCommand,
} from '@anthropic-ai/claude-agent-sdk';
import { checkSignIn, claudeSignedIn, keyRejected, type AuthMode } from './auth.ts';
import { config } from './config.ts';
import { botOfChat } from './chat-homes.ts';
import { accountAuth, claudeConfigDir, claudeEnv, claudeSettings, engineAvailable, engineHome } from './engine-home.ts';
import { activeSignIn, OWN_LOGIN } from './claude-signins.ts';
import { DEMO_MODEL, isDemoAccount } from './demo-limits.ts';
import { effortOf, isFreshKey, planOf, readSessionId, roleLine, setSessionId, thriftyOf } from './bots.ts';
import { ACP_AGENTS, AcpRun, acpModels, opencodeBinary, type AcpAgent } from './acp.ts';
import { applyChecklist, CHECKLIST_TOOLS } from './checklist.ts';
import { endpointModels, endpointUrl, EndpointKeyError } from './endpoint.ts';
import { claudeEnvFor as langdockClaudeEnv, defaultModel as langdockDefault, langdockModels, LangdockKeyError } from './langdock.ts';
import type { StdioMcp } from './browser-automation.ts';
import { activeCodexSignIn, codexRotateOn, codexSignInLimit } from './codex-signins.ts';
import { claudeInstructions, CodexRun, codexBinary, codexModels, type CodexLimits, type EngineStart, type EngineTool, type EngineTarget } from './codex.ts';
import { t } from './i18n.ts';
import { knowledgeIndex } from './knowledge.ts';
import { ownSkillNames, skillTokens } from './files.ts';
import { promptChange, readRecord, recordOf, saveRecord, type PromptChange, type PromptState } from './prompt-record.ts';
import { claudeDefaultModel, machineDefaultModel, withClaudeEfforts, withDefaultModel, withPlan } from './engine-default.ts';
import { fetchable, fetchEngine, fetchingNow } from './engine-install.ts';
import { ensureClaudeBridge } from './claude-md.ts';
import { packagePromptLines } from './package-source.ts';
import { personName } from './people.ts';
import { keyTurnCost } from './key-fallback.ts';
import { claudeEngineOf, type RanModel } from './model-status.ts';
import { readJson, readMachineJson, writeMachineJson } from './store.ts';
import { engineEnabled } from './machine-settings.ts';
import { branchAsk, foreignMcp, guardrailWrite, needsApproval, rulesWrite, secretRead } from './policy.ts';
import { transcriptStoreError, transcriptPath } from './vscode.ts';
import { accountFolders } from './account-folders.ts';
import { documentsCheck, documentsEnv, documentsPrompt } from './documents.ts';
import { folderFence } from './folder-only.ts';
import { isCommand } from './commands.ts';
import { explainMode, openfolkRules } from './settings.ts';
import { vaultEnv, vaultNames } from './vault.ts';
import { missionTempEnv } from './missions.ts';
import { carryOverText, clearMoved, movedFrom } from './carry-over.ts';
import { takeHandover } from './session-handover.ts';
import { readVisible } from './history.ts';
import { senderName } from './history-tools.ts';
import { connectorRefusal } from './claude-connectors.ts';
import { markFile, noteRun } from './file-marks.ts';
import { otherChatsWarning } from './parallel-work.ts';
import { factOfPath, recordUse } from './knowledge-use.ts';
import { rulesPrompt } from './rules.ts';
import { hardRuleCheck } from './rules-hard.ts';
import { findTasksFile } from './tasks-file.ts';
import { bundledClaude } from './handover.ts';
import {
    ENGINE_NAMES, OTHER_ENGINES, PLAN_MODEL, engineModelId, engineOf, isGroup, langdockOnClaude, modelInPlan, runtimeOf, type Attachment, type Bot, type BotState, type Engine, type EngineStatus, type EngineStatuses, type LiveTurn, type ModelInfo, type ModelWindow, type Usage, type UsageWindow,
    type Conversation, type EffortLevel, type JobOrigin, type ChecklistItem, type ToolCall, type TurnUsage, type ContextDetail, type RewindResult, type BaseMemoryFile,
} from '../../shared/protocol.ts';

/** Engine of a stored session id: other engines carry their prefix ('codex:…', 'cursor:…'), Claude sessions none. */
function engineOfSession(id: string): Engine {
    return OTHER_ENGINES.find((m) => id.startsWith(`${m}:`)) ?? 'claude';
}

/** After this many minutes without a message the CLI process is stopped; the next message continues via `resume`. */
const IDLE_MINUTES = 15;
/**
 * Tools of Claude Code a bot does not get (decision of the user, 2026-12-15): their descriptions went into every
 * request, some 5,300 tokens of a fresh session (measured), and OpenFolk has its own way for each: jobs between bots
 * and routines instead of workflows and self-paced loops, list_bots instead of the list of other sessions; the list
 * of review findings is drawn by no client.
 */
export const UNUSED_TOOLS: readonly string[] = ['Workflow', 'ReportFindings', 'ScheduleWakeup', 'ListAgents'];
const MAX_RESULT = 4000;

/** The cost total the CLI last reported per session, a file of this machine (the transcripts are too). */
/** Tools that only read: after them nobody looks for changed files (agent.ts toolResult, noteRun). */
export const READ_ONLY_TOOLS = new Set(['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch', 'ToolSearch', 'TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'AskUserQuestion', 'Skill', 'Monitor', 'read_file', 'list_dir', 'grep', 'web_search']);
const commandOf = (input: unknown): string | undefined => {
    const c = (input as { command?: unknown } | null)?.command;
    return typeof c === 'string' ? c : undefined;
};
/** Claude's tools that change files: the edits name theirs, the others leave a span of time (file-marks.ts). */
const CHANGING_TOOLS = 'Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell|mcp__openfolk__(remember_fact|remember_note|forget_fact|set_routine)';
const COSTS = 'session-costs.json';
const COSTS_KEPT = 500;

/**
 * What a turn cost. A result's total_cost_usd is cumulative: over the turns of one CLI process, and a resumed session
 * starts from the total its transcript saved. Taken as the turn's cost, a daily routine in a long chat (its process
 * stopped after IDLE_MINUTES, so every run resumes) booked the whole chat's cost again each day. A total never seen
 * before is the turn's cost only in a new session; after a resume it says nothing about the turn (the session came
 * from another machine, or before this file). A smaller total than before: /clear started it afresh.
 */
export function turnCost(sessionId: string | undefined, total: number | undefined, resumed: boolean): number | undefined {
    if (total === undefined || !sessionId) return resumed ? undefined : total;
    const seen = readMachineJson<Record<string, number>>(COSTS, {});
    const before = seen[sessionId];
    // the newest last, so the oldest go first when there are too many
    delete seen[sessionId];
    seen[sessionId] = total;
    const ids = Object.keys(seen);
    for (const id of ids.slice(0, Math.max(0, ids.length - COSTS_KEPT))) delete seen[id];
    writeMachineJson(COSTS, seen);
    if (before === undefined) return resumed ? undefined : total;
    return total >= before ? total - before : total;
}

/** The file an edit tool of Claude names, absolute; '' for every other tool. */
function editedFile(input: unknown, folder: string): string {
    const i = (input ?? {}) as { file_path?: unknown; notebook_path?: unknown };
    const file = i.file_path ?? i.notebook_path;
    return typeof file === 'string' && file ? path.resolve(folder, file) : '';
}

/** A job for the bot: a message with its origin and target chat. */
export interface Turn {
    id: string;
    /** Chat in which the answer appears (bot id or 'g:<group>'). */
    chatId: string;
    /** Content for Claude: text or content blocks (text, images, PDF). */
    content: string | Record<string, unknown>[];
    /** Plain text of the message (logs, push, repetition). */
    text: string;
    /** 'me', bot id or 'routine:<name>' */
    from: string;
    /** Bot ids of the delegation chain, prevents cycles with bot-to-bot messages. */
    chain: string[];
    /** Chats along the chain waiting for a job's result (TurnSpec.chats). */
    chats?: string[];
    /** A job of another bot this turn works on (TurnSpec.job). */
    job?: JobOrigin;
    /** Forwards within a group. */
    hop: number;
    /** Round of a group conversation (one message of the user and everything passed on from it). */
    round?: string;
    /** Bots already prompted in this round (travels along when the round changes machines). */
    roundDone?: string[];
    routineId?: string;
    /** History entry of the message (for the blue ticks). */
    entryId?: string;
    /** The user wants it after the running job, not folded into it (TurnSpec.later). */
    later?: boolean;
    /** Model for this turn only (TurnSpec.model); the chat's model applies again to the next. */
    model?: string;
    /** Going on after the subscription's limit (TurnSpec.resume). */
    resume?: boolean;
    onDone?: (e: TurnResult) => void;
}

export interface TurnResult {
    text: string;
    /** Set by the backend: a routine's run the bot ended with nothing_new, with its note ('' without one). */
    quiet?: string;
    tools: ToolCall[];
    /** The checklist at the end, when the turn worked on one. */
    checklist?: ChecklistItem[];
    attachments: Attachment[];
    durationMs: number;
    /** 0 = the engine said nothing; a figure only from the engine itself. */
    costUsd: number;
    /** Tokens of the turn from the engine; missing when it reports none. */
    usage?: TurnUsage;
    /** The turn ran on the Claude subscription: costUsd is at API prices, not billed. */
    subscription?: boolean;
    /** Set by the backend when the turn ends on a plan: its share of the weekly quota (plan-share.ts); costUsd is 0 then. */
    quotaPct?: number;
    plan?: 'claude' | 'codex';
    error?: string;
    /** The error is the machine's missing or expired Claude sign-in: the chat offers to sign in again there. */
    signIn?: boolean;
    /** Stopped by the user: no error in the chat; requesters (bots, routines) see it as not done via `error`. */
    stopped?: boolean;
    /** The answer's history entry; the bot manager sets it when it records the answer, before `onDone`. */
    entryId?: string;
}

export interface AccountInfo {
    subscription: string | null;
    model: string;
    version: string;
    apiKeySource: string;
    /** missing = Claude Code */
    engine?: Engine;
}

export type RateLimitInfo = SDKRateLimitInfo & {
    unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }>;
    /** The account's sign-in the reporting process runs on (claude-signins.ts); missing = its own login. */
    signIn?: string;
    /** The chat of the turn it came in, if any. */
    chatId?: string;
    /** Weekly windows per model (Fable) from the usage endpoint; only the start of a session asks for them. */
    modelWindows?: ModelWindow[];
};

/** Feedback of the session to the bot manager. */
export interface SessionHooks {
    /** The gate's addresses of the hosting targets this session's bot may use (hosting-gate.ts). */
    hostingEnv?(s: BotSession): Record<string, string>;
    /** The address of the bot's own browser for its Playwright MCP (bot-browser.ts); Claude sessions only. */
    browserEnv?(s: BotSession): Record<string, string>;
    /**
     * The browser automation set up on this machine (browser-automation.ts), attached to the bot's own browser; for
     * every engine. Empty while it is not set up or the bots' browser is off.
     */
    browserTools?(s: BotSession): StdioMcp[];
    /** Running background tasks changed (empty = none left). */
    background(s: BotSession, tasks: { id: string; description: string; summary?: string }[]): void;
    /** New context size of the session (0 after "New session"); `max`: the model's context window, if known. */
    context(s: BotSession, tokens: number, max?: number): void;
    /**
     * The first model request of a fresh session (Claude without resume, a new Codex thread): its context is what every
     * turn carries before the bot does anything, plus that first message (base-load.ts). `model` as the session runs it.
     */
    baseLoad?(s: BotSession, tokens: number, model: string, max?: number): void;
    /** Claude, right after baseLoad: the tokens of each line of the skill list, by SkillEntry.option. */
    baseSkills?(s: BotSession, skills: Record<string, number>): void;
    /** Claude, with baseSkills: the instruction files Claude Code loaded (CLAUDE.md, imports, rules, MEMORY.md) in tokens. */
    baseMemory?(s: BotSession, files: BaseMemoryFile[]): void;
    /** A compaction (/compact or automatic) shrank the context from `before` to `after` tokens. */
    compacted?(s: BotSession, before: number, after: number, auto: boolean): void;
    /** The bot starts with the job (not for turns the CLI starts by itself). */
    started(s: BotSession, turn: Turn): void;
    /** A message of the user went into the running turn (BotSession.fold) instead of the queue. */
    folded(s: BotSession, turn: Turn): void;
    /** Waiting jobs were discarded, the bot no longer gets them (abort, new session, sign-in error). */
    discarded(s: BotSession, turns: Turn[]): void;
    delta(s: BotSession, turn: Turn, text: string): void;
    tool(s: BotSession, turn: Turn, call: ToolCall): void;
    toolResult(s: BotSession, turn: Turn, call: ToolCall): void;
    /** A subagent the tool call started says in one line what it does now (agentProgressSummaries); Claude only. */
    toolProgress?(s: BotSession, turn: Turn, call: ToolCall): void;
    /** The turn's checklist changed (checklist.ts); Claude and Codex. */
    checklist?(s: BotSession, turn: Turn, items: ChecklistItem[]): void;
    /** The checklist of the chat's last answer that had one: after a restart of the backend the session goes on with it. */
    lastChecklist?(s: BotSession, turn: Turn): ChecklistItem[];
    done(s: BotSession, turn: Turn, e: TurnResult): void;
    state(s: BotSession, state: BotState, detail?: string): void;
    error(s: BotSession, turn: Turn | null, message: string): void;
    account(s: BotSession, info: AccountInfo): void;
    usage(info: RateLimitInfo): void;
    approval(s: BotSession, turn: Turn, tool: string, input: Record<string, unknown>, signal: AbortSignal, suggestions?: PermissionUpdate[]): Promise<PermissionResult>;
    tools(s: BotSession): McpServerConfig;
    /** The same tools for the other engines (Codex: dynamic tools, ACP: MCP over HTTP). */
    engineTools(s: BotSession): EngineTool[];
    /** `signIn`: the account's Codex sign-in the reporting process runs on (codex-signins.ts). */
    codexLimits(l: CodexLimits, signIn: string): void;
    /** A Codex turn at its sign-in's limit runs again on another own sign-in: a line in the chat says so. */
    codexSignInSwitch?(chatId: string, from: string, to: string): void;
    /** Claude's guess at the user's next message after a turn the user started in `chatId`. */
    suggestion?(s: BotSession, chatId: string, text: string): void;
    /** The effort a Claude turn without one of the chat's ran at (from its hooks), for the model the process started on. */
    effortSeen?(s: BotSession, model: string, level: string): void;
    /** A Claude session started without a model of its own: the one it says it runs on. */
    defaultModelSeen?(s: BotSession, model: string): void;
}

/**
 * Models the CLIs offer, including what is behind 'default', and per engine whether it can run on this machine (the
 * setup checklist shows the engines that still need a sign-in). Starts the CLIs without a message (no tokens) and
 * stops them again. Engines switched off in the machine settings are not started and missing from both.
 */
export async function queryModels(): Promise<{ models: ModelInfo[]; engines: EngineStatuses; claudeEmail?: string }> {
    const on = (engine: Engine, status: () => Promise<EngineModels>) => (engineEnabled(engine) ? status() : Promise.resolve(null));
    const results = await Promise.all([
        on('claude', claudeModels),
        on('codex', codexStatus),
        // Engines another account cannot have a login of its own for are not even started for it (engine-home.ts)
        ...Object.values(ACP_AGENTS).filter((a) => a.engine !== 'langdock' && a.engine !== 'endpoint').map((a) => on(a.engine, () => (engineAvailable(a.engine) ? acpStatus(a) : Promise.resolve<EngineModels>({ engine: a.engine, models: [], status: 'missing' })))),
        on('langdock', langdockStatus),
        on('endpoint', endpointStatus),
    ]);
    const all = results.filter((e): e is EngineModels => e !== null);
    const claudeEmail = all.find((e) => e.engine === 'claude')?.email;
    return { models: all.flatMap((e) => e.models), engines: Object.fromEntries(all.map((e) => [e.engine, e.status])), ...(claudeEmail ? { claudeEmail } : {}) };
}

/** email: Claude only, the account of the subscription login */
type EngineModels = { engine: Engine; models: ModelInfo[]; status: EngineStatus; email?: string };

/** Claude's models and whether the CLI is signed in: the subscription login, or the API key in the machine settings. */
export async function claudeModels(): Promise<EngineModels> {
    // Without the SDK's own Claude Code nothing starts: 'missing', not 'sign_in', or the app asks for a sign-in that cannot help
    if (!bundledClaude()) return { engine: 'claude', models: [], status: 'missing' };
    // A prompt that never arrives: the query only has to start the CLI so it reports its models
    // eslint-disable-next-line require-yield
    async function* noMessage(): AsyncGenerator<SDKUserMessage> {
        await new Promise<never>(() => undefined);
    }
    const q = query({ prompt: noMessage(), options: { settingSources: [], env: claudeEnv(), settings: claudeSettings() } });
    try {
        const [list, account] = await Promise.all([q.supportedModels(), q.accountInfo().catch(() => null)]);
        const signedIn = claudeSignedIn(accountAuth(), account);
        // 'default' as the sessions really start: the model of the machine's Claude settings, if they name one (engine-default.ts)
        const models = withDefaultModel(list.map((m) => ({ value: m.value, resolvedModel: m.resolvedModel ?? m.value, displayName: m.displayName })), machineDefaultModel());
        const inPlan = accountAuth() === 'subscription' ? withPlan(models, account?.subscriptionType) : models;
        // the efforts each model takes, and the one a chat without its own really runs at
        const supported = Object.fromEntries(list.map((m) => [m.value, m.supportsEffort ? m.supportedEffortLevels : undefined]));
        // the e-mail of the subscription login: the settings show it, and a change from outside restarts the sessions
        const email = signedIn && accountAuth() !== 'apikey' && account?.email ? account.email : undefined;
        return { engine: 'claude', models: withClaudeEfforts(inPlan, supported), status: signedIn ? 'ready' : 'sign_in', ...(email ? { email } : {}) };
    } finally {
        q.close();
    }
}

/** How long the claude.ai connectors get to connect; Claude Code notes each one's name in its user config then. */
const CONNECTORS_MS = 10_000;

/** Lets every claude.ai connector of the login connect once, without a message or a call, so its name is known (claudeUserFile). */
export async function lookUpConnectors(): Promise<void> {
    if (!bundledClaude()) return;
    // eslint-disable-next-line require-yield
    async function* noMessage(): AsyncGenerator<SDKUserMessage> {
        await new Promise<never>(() => undefined);
    }
    const { disableClaudeAiConnectors: _off, ...settings } = claudeSettings();
    const q = query({ prompt: noMessage(), options: { settingSources: [], env: claudeEnv(), settings } });
    try {
        await q.supportedModels();
        const until = Date.now() + CONNECTORS_MS;
        // they are fetched in the background, so an empty list at first says nothing
        do {
            await new Promise((r) => setTimeout(r, 1000));
            const servers = await q.mcpServerStatus();
            if (servers.length && servers.every((s) => s.status !== 'pending')) break;
        } while (Date.now() < until);
    } finally {
        q.close();
    }
}

/**
 * The plan's limits from the usage endpoint, without a turn: starts the CLI without a message (no tokens), asks and
 * stops it again. Null when the plan's limits do not apply (API key) or are not known.
 */
export async function claudePlanUsage(): Promise<Pick<Usage, 'fiveHour' | 'sevenDay' | 'models'> | null> {
    // eslint-disable-next-line require-yield
    async function* noMessage(): AsyncGenerator<SDKUserMessage> {
        await new Promise<never>(() => undefined);
    }
    const q = query({ prompt: noMessage(), options: { settingSources: [], env: claudeEnv(), settings: claudeSettings() } });
    try {
        const r = await q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true });
        const l = r.rate_limits;
        if (!r.rate_limits_available || !l) return null;
        const seconds = (iso: string | null | undefined) => (iso ? Math.floor(Date.parse(iso) / 1000) : undefined);
        // null = no window running (none started since the last reset): nothing used; missing = not known
        const win = (w: { utilization: number | null; resets_at: string | null } | null | undefined): UsageWindow | undefined =>
            w === null ? { utilization: 0 } : w && typeof w.utilization === 'number' ? { utilization: w.utilization / 100, resetsAt: seconds(w.resets_at) } : undefined;
        const models = l.model_scoped
            ?.filter((w) => typeof w.utilization === 'number')
            .map((w) => ({ name: w.display_name, utilization: w.utilization! / 100, resetsAt: seconds(w.resets_at) }));
        return { fiveHour: win(l.five_hour), sevenDay: win(l.seven_day), models };
    } finally {
        q.close();
    }
}

/**
 * Langdock's models from its API, not from a CLI: without a key or with one Langdock refuses, the engine waits for a
 * key ('sign_in'). Claude Code and OpenCode must be there to run them, and both come with OpenFolk.
 */
async function langdockStatus(): Promise<EngineModels> {
    try {
        const m = await langdockModels(true);
        const first = langdockDefault(m);
        const models: ModelInfo[] = m.models.map((x) => ({ value: `langdock:${x.id}`, resolvedModel: `langdock:${x.id}`, displayName: `${x.name} (Langdock)` }));
        if (first) models.unshift({ value: 'langdock', resolvedModel: `langdock:${first}`, displayName: 'Langdock' });
        if (models.length) fetchOpencode();
        return { engine: 'langdock', models, status: models.length ? 'ready' : 'sign_in' };
    } catch (e) {
        if (!(e instanceof LangdockKeyError)) console.log(`langdock-models: ${(e as Error).message}`);
        return { engine: 'langdock', models: [], status: 'sign_in' };
    }
}

/**
 * The user's own endpoint: its models by its API. 'sign_in' = no address yet, or it wants a key; 'missing' = it does not
 * answer (a local server that is off) or has no models.
 */
async function endpointStatus(): Promise<EngineModels> {
    if (!endpointUrl()) return { engine: 'endpoint', models: [], status: 'sign_in' };
    try {
        const list = (await endpointModels(true)).models;
        if (!list.length) return { engine: 'endpoint', models: [], status: 'missing' };
        if (fetchOpencode()) return { engine: 'endpoint', models: [], status: 'fetching' };
        const models: ModelInfo[] = list.map((x) => ({ value: `endpoint:${x.id}`, resolvedModel: `endpoint:${x.id}`, displayName: `${x.name} (Endpoint)` }));
        return { engine: 'endpoint', models: [{ value: 'endpoint', resolvedModel: `endpoint:${list[0].id}`, displayName: 'Endpoint' }, ...models], status: 'ready' };
    } catch (e) {
        console.log(`endpoint-models: ${(e as Error).message}`);
        return { engine: 'endpoint', models: [], status: e instanceof EndpointKeyError ? 'sign_in' : 'missing' };
    }
}

/** Without installation or login the engine is simply missing from the model list. */
async function codexStatus(): Promise<EngineModels> {
    try {
        codexBinary();
    } catch {
        // not here yet, but the sign-in fetches it (engine-install.ts): offered like an installed one
        return { engine: 'codex', models: [], status: fetchable('codex') ? 'sign_in' : 'missing' };
    }
    try {
        const models = await codexModels();
        return { engine: 'codex', models, status: models.length ? 'ready' : 'sign_in' };
    } catch (e) {
        console.log(`codex-models: ${(e as Error).message}`);
        return { engine: 'codex', models: [], status: 'missing' };
    }
}

/**
 * OpenCode switched on (or Langdock, whose other models run on it) but not on the machine: fetched in the background,
 * it needs no sign-in to hang the download on. The bot managers ask again when it is there (onEngineFetched). False =
 * it is there, or cannot be fetched here.
 */
function fetchOpencode(): boolean {
    try {
        opencodeBinary();
        return false;
    } catch {
        if (!fetchable('opencode')) return false;
    }
    if (!fetchingNow('opencode')) fetchEngine('opencode').then(() => console.log('opencode: fetched'), (e: Error) => console.log(`opencode: ${e.message}`));
    return true;
}

async function acpStatus(a: AcpAgent): Promise<EngineModels> {
    try {
        a.command();
    } catch {
        if (a.engine === 'opencode' && fetchOpencode()) return { engine: a.engine, models: [], status: 'fetching' };
        return { engine: a.engine, models: [], status: a.engine === 'copilot' && fetchable('copilot') ? 'sign_in' : 'missing' };
    }
    try {
        const models = await acpModels(a);
        return { engine: a.engine, models, status: models.length ? 'ready' : 'missing' };
    } catch (e) {
        // Not signed in is a state the first steps show, not an error: on a machine that never uses the engine it
        // would fill every start's log
        const signIn = (e as Error).message.startsWith(a.notSignedIn());
        if (!signIn) console.log(`${a.engine}-models: ${(e as Error).message}`);
        return { engine: a.engine, models: [], status: signIn ? 'sign_in' : 'missing' };
    }
}

export function newTurn(part: Omit<Turn, 'id' | 'chain' | 'hop'> & Partial<Pick<Turn, 'chain' | 'hop'>>): Turn {
    return { id: part.entryId ? turnUuid(part.chatId, part.entryId) : randomUUID(), chain: [], hop: 0, ...part };
}

/**
 * The uuid a message goes to the CLI under, from its chat and history entry: a rewind of the files to before that
 * message (rewindFiles) finds it from the entry alone, nothing has to be stored for it.
 */
export function turnUuid(chatId: string, entryId: string): string {
    const h = createHash('sha256').update(`${chatId}\n${entryId}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * A continuous Claude Code session for a bot.
 *
 * Streaming input mode: one `query()` call gets messages from a queue, so the context is kept. Jobs run one after
 * another: the next starts only when the previous one has a result. The session id is stored so `resume` can
 * continue after a restart.
 *
 * If the session runs on another engine (Codex, Cursor, …), the jobs go to a `CodexRun` or `AcpRun` instead;
 * queue, stop and feedback stay the same.
 */
export class BotSession {
    private running: Query | null = null;
    private other: CodexRun | AcpRun | null = null;
    private otherEngine: Engine | null = null;
    private inbox: SDKUserMessage[] = [];
    private wake: (() => void) | null = null;
    private generatorNr = 0;
    private pending: Turn[] = [];
    private active: Turn | null = null;
    /** The turn that ended last: Claude's prompt suggestion arrives after its result. */
    private ended: Turn | null = null;
    /** The user's messages folded into the running turn (fold()); its answer answers them too. */
    private folded: Turn[] = [];
    private answerText = '';
    /** Length of answerText at the last question let through (askNeedsText). */
    private askMark = 0;
    /** Questions without text before them sent back since askMark (askGate lets one through after ASK_REFUSALS). */
    private askRefused = 0;
    /** The bot's last thinking before a question: an explanation it wrote there instead of the chat (askGate). */
    private askThinking = '';
    /** The turn's thinking came as stream deltas; then the full blocks of its messages are not added again. */
    private thinkingStreamed = false;
    private tools: ToolCall[] = [];
    private toolStart = new Map<string, number>();
    /** The checklist, Claude's kept over the turns of its session; null = not known yet since the backend started. */
    private checklist: ChecklistItem[] | null = null;
    /** The running turn worked on the checklist: only then its answer shows it. */
    private checklistUsed = false;
    /** Input of the running calls that keep the checklist, by call id. */
    private checklistCalls = new Map<string, unknown>();
    private attachments: Attachment[] = [];
    private turnStart = 0;
    /** Tokens and cost the engine reported during the running turn. */
    private turnUsage: TurnUsage | undefined;
    private initReceived = false;
    /** The model the Claude process started on (init), while no switch changed it: whose own effort the hooks show. */
    private effortModel: string | undefined;
    /** The running CLI process continued a saved session (turnCost). */
    private resumed = false;
    /** The model the engine last said this chat runs on (model-status.ts); null = not said since the start or a switch. */
    ran: RanModel | null = null;
    /** The next context report is the first of a fresh session: the base load (SessionHooks.baseLoad). */
    private baseOpen = false;
    private retried = false;
    /** The model the running CLI process was started with or last switched to (undefined = its default). */
    private processModel: string | undefined;
    /** The sign-in the running CLI process was started with ('both' in the settings switches between processes). */
    /** How the running Claude process signs in: 'langdock' = a Langdock model with Langdock's address and key. */
    private auth: AuthMode | 'langdock' = 'subscription';
    /** The account's sign-in the Claude process started on (claude-signins.ts). */
    private signIn = OWN_LOGIN;
    private signInRetried = false;
    /** The Codex turn ran again on another own sign-in already (codex-signins.ts). */
    private codexSignInRetried = false;
    private keyRetried = false;
    /** The API refused the turn's sign-in (an expired OAuth session looks signed in at the start). */
    private signInFailed = false;
    private idleTimer: NodeJS.Timeout | null = null;
    private reloadNeeded = false;
    /** Running background tasks of the CLI (subagents, shells); they end with the process. */
    private background = new Map<string, string>();
    /** The last progress line of a background task (task_progress), by task id. */
    private backgroundSummary = new Map<string, string>();
    /** The active turn came from the CLI itself (report of a background task), not from `inbox`. */
    private fromCli = false;
    /** The running job was interrupted by stop; the CLI then reports it as error_during_execution. */
    private stopped = false;
    private lastChat = '';
    /** Tokens in the context of the last model request (0 = unknown or new session). */
    private context = 0;
    /** The model's context window as the engine reported it (0 = not reported yet). */
    private contextMax = 0;
    state: BotState = 'idle';
    activity = '';

    /** key: bot id (main chat, also groups) or chatId of a conversation; the session id is stored under it. */
    private record!: Bot;
    private hooks: SessionHooks;
    key: string;
    /** The conversation's title as the bot was last told it (system prompt or a rename note). */
    private toldTitle: string | undefined;
    /** Whether the bot was last told thrifty mode is on (system prompt or a note before a message), as toldTitle. */
    private toldThrifty: boolean | undefined;
    /** OpenFolk's part of the prompt the running Claude process was started with: what a compaction records anew. */
    private launched: PromptState | null = null;
    constructor(bot: Bot, hooks: SessionHooks, key: string = bot.id) {
        this.hooks = hooks;
        this.key = key;
        this.bot = bot;
    }

    /** The bot, with the folder this chat works in here (a conversation moved to this machine: chat-homes.ts). */
    get bot(): Bot {
        return this.record;
    }

    set bot(bot: Bot) {
        this.record = botOfChat(bot, this.key);
    }

    /** The session goes on as another chat (a routine's run that asks the user something): its id is stored there now. */
    moveTo(key: string): void {
        const id = this.sessionId;
        this.key = key;
        this.lastChat = key;
        if (id) this.sessionId = id;
    }

    get currentTurn(): Turn | null {
        return this.active;
    }

    private get sessionId(): string | undefined {
        return this.key === this.bot.id ? this.bot.sessionId : readSessionId(this.key);
    }

    private set sessionId(id: string | undefined) {
        // the steps belong to Claude's session, which counts them from 1 again
        if (!id) this.checklist = [];
        if (this.key === this.bot.id) this.bot.sessionId = id;
        setSessionId(this.key, id);
        // a new session, or the user started afresh: a move from another machine carries nothing more
        clearMoved(this.key);
    }

    private get claudeSessionId(): string | undefined {
        const id = this.sessionId;
        return id && engineOfSession(id) === 'claude' ? id : undefined;
    }

    /** Thread or session id of another engine without the prefix. */
    private otherSessionId(engine: Engine): string | undefined {
        const id = this.sessionId;
        return id && engineOfSession(id) === engine ? id.slice(engine.length + 1) : undefined;
    }

    /** The chat of the running turn, if any. */
    turnChat(): string | undefined {
        return this.active?.chatId;
    }

    /** Running answer for browsers that open the chat right now. */
    live(chatId: string): LiveTurn | null {
        if (!this.active || this.active.chatId !== chatId) return null;
        return { botId: this.bot.id, text: this.answerText, tools: [...this.tools], ...(this.checklistUsed && this.checklist?.length ? { checklist: this.checklist } : {}) };
    }

    waiting(): number {
        return this.pending.length;
    }

    /** Waiting jobs per chat (in groups they are in the members' sessions). */
    waitingPerChat(): Record<string, number> {
        const r: Record<string, number> = {};
        for (const x of this.pending) r[x.chatId] = (r[x.chatId] ?? 0) + 1;
        return r;
    }

    send(turn: Turn): void {
        if (this.canFold(turn)) {
            this.fold(turn);
            return;
        }
        this.pending.push(turn);
        this.stopIdle();
        if (!this.active) this.next();
        else this.hooks.state(this, this.state, t('session.queued', { count: this.pending.length }));
    }

    /**
     * A message of the user to a Claude bot at work goes into the running turn, as in the terminal: the CLI reads it at
     * the next step (after the running tool) and folds it into the turn, whose result then names its uuid too. Not for
     * jobs of other bots, routines or groups (their answers go elsewhere), not on the other engines, not with `later`.
     */
    private canFold(turn: Turn): boolean {
        const a = this.active;
        return !!a && !!this.running && !this.other?.running && !this.fromCli && !this.stopped && !turn.later
            && turn.from === 'me' && a.from === 'me' && turn.chatId === a.chatId && !turn.chatId.startsWith('g:')
            && !turn.job && !a.job && !turn.onDone && !a.onDone;
    }

    private fold(turn: Turn): void {
        this.stopIdle();
        this.folded.push(turn);
        this.inbox.push({ ...this.message(turn), priority: 'next' });
        this.wake?.();
        this.hooks.started(this, turn);
        this.hooks.folded(this, turn);
    }

    /**
     * What the user wrote with an approval (#140), into the running Claude turn: read with the result of the step just
     * allowed. Unlike a message in the chat it belongs to this very turn, so also to another bot's job, a routine or a
     * group. As a message of the user, not as a hook's additionalContext: Claude takes that for text of the tool's
     * output and ignores it (tried 2026-12-27). False where no Claude turn runs: the caller queues it.
     */
    foldNote(turn: Turn): boolean {
        if (!this.active || !this.running || this.other?.running || this.stopped) return false;
        this.folded.push(turn);
        this.inbox.push({ ...this.message(turn), priority: 'next' });
        this.wake?.();
        return true;
    }

    /**
     * A waiting message into the running turn after all (wish of the user, 2026-12-01: "Add now" in the queue): as if it
     * had been sent without "Afterwards"; false where the running turn cannot take it (another engine, a job, a group).
     */
    foldQueued(entryId: string): boolean {
        const i = this.pending.findIndex((x) => x.entryId === entryId);
        if (i < 0) return false;
        const turn = { ...this.pending[i], later: false };
        if (!this.canFold(turn)) return false;
        this.pending.splice(i, 1);
        this.fold(turn);
        this.hooks.state(this, this.state, this.pending.length ? t('session.queued', { count: this.pending.length }) : undefined);
        return true;
    }

    stillWaits(entryId: string): boolean {
        return this.pending.some((x) => x.entryId === entryId);
    }

    /** Takes a waiting job out of the queue (e.g. to start it in a conversation of its own). */
    fromQueue(entryId: string): Turn | undefined {
        const i = this.pending.findIndex((x) => x.entryId === entryId);
        if (i < 0) return undefined;
        const [turn] = this.pending.splice(i, 1);
        this.hooks.state(this, this.state, this.pending.length ? t('session.queued', { count: this.pending.length }) : undefined);
        return turn;
    }

    /** Attachment the bot sends with its answer via a tool. */
    addAttachment(a: Attachment): void {
        this.attachments.push(a);
    }

    /** Stops background tasks of this session (shells, subagents); the CLI reports the rest with background_tasks_changed. */
    async stopTasks(ids: string[]): Promise<void> {
        const q = this.running;
        if (!q) return;
        for (const id of ids) {
            if (!this.background.has(id)) continue;
            await q.stopTask(id).catch((e: Error) => console.log(`${this.key}: background task ${id} not stopped: ${e.message}`));
        }
    }

    /**
     * The files the bot changed with its edit tools back to how they were before the message with this uuid
     * (turnUuid). Claude only, and not while the bot works. Without a running process a short one resumes the session
     * just for it: the checkpoints live with the transcript, not with the process.
     */
    async rewind(uuid: string, dryRun: boolean): Promise<RewindResult> {
        const sessionId = this.claudeSessionId;
        if (this.runtime !== 'claude' || !sessionId) return { canRewind: false, error: t('rewind.notClaude') };
        if (this.active || this.pending.length) return { canRewind: false, error: t('rewind.busy') };
        const own = this.running;
        let q = own;
        if (!q) {
            const auth = this.claudeAuth();
            // a prompt that never arrives: the process only has to resume the session for the rewind
            // eslint-disable-next-line require-yield
            async function* noMessage(): AsyncGenerator<SDKUserMessage> {
                await new Promise<never>(() => undefined);
            }
            q = query({
                prompt: noMessage(),
                options: {
                    cwd: this.bot.folder, resume: sessionId, enableFileCheckpointing: true, settingSources: [], strictMcpConfig: true, mcpServers: {},
                    env: auth === 'langdock' ? langdockClaudeEnv(this.model ?? '') : claudeEnv(auth),
                    settings: auth === 'langdock' ? { disableClaudeAiConnectors: true } : claudeSettings(auth),
                },
            });
        }
        try {
            const r = await q.rewindFiles(uuid, { dryRun });
            const files = (r.filesChanged ?? []).map((f) => (f.startsWith(this.bot.folder) ? f.slice(this.bot.folder.length).replace(/^[\\/]+/, '') : f));
            return { canRewind: r.canRewind, ...(r.error ? { error: r.error } : {}), files, insertions: r.insertions ?? 0, deletions: r.deletions ?? 0 };
        } catch (e) {
            return { canRewind: false, error: (e as Error).message };
        } finally {
            if (!own) q.close();
        }
    }

    /** MCP servers the user switched off for this chat; the next process of the chat switches them off again. */
    private mcpOff = new Set<string>();

    /** The running Claude process's context by category and its MCP servers; null without a running process. */
    async contextDetail(): Promise<ContextDetail | null> {
        const q = this.runtime === 'claude' ? this.running : null;
        if (!q) return null;
        const [usage, servers] = await Promise.all([q.getContextUsage({ detail: 'summary' }), q.mcpServerStatus()]);
        const perServer = new Map<string, number>();
        for (const tool of usage.mcpTools ?? []) if (tool.isLoaded !== false) perServer.set(tool.serverName, (perServer.get(tool.serverName) ?? 0) + tool.tokens);
        for (const x of usage.mcpInstructions ?? []) perServer.set(x.serverName, (perServer.get(x.serverName) ?? 0) + x.tokens);
        // mcpTools names the server normalized (no dots, spaces …), the status list as configured
        const norm = (name: string) => name.replace(/[^a-zA-Z0-9_-]/g, '_');
        return {
            totalTokens: usage.totalTokens,
            maxTokens: usage.maxTokens,
            categories: usage.categories.filter((c) => c.tokens > 0).map((c) => ({ ...(c.id ? { id: c.id } : {}), name: c.name, tokens: c.tokens, kind: c.kind }))
                .sort((a, b) => Number(a.kind !== 'used') - Number(b.kind !== 'used') || b.tokens - a.tokens),
            mcp: servers.map((s) => ({
                name: s.name, status: s.status, tokens: perServer.get(s.name) ?? perServer.get(norm(s.name)) ?? 0,
                ...(this.mcpOff.has(s.name) ? { off: true } : {}), ...(s.error ? { error: s.error } : {}),
            })),
        };
    }

    /**
     * What each line of the skill list weighs, as Claude Code counts it (wish of the user, 2026-12-19): asked once per
     * fresh session, right after its first request; 'summary' answers from local estimates, without extra API calls.
     */
    private measureSkills(): void {
        const q = this.runtime === 'claude' ? this.running : null;
        if (!q || (!this.hooks.baseSkills && !this.hooks.baseMemory)) return;
        q.getContextUsage({ detail: 'summary' }).then((u) => {
            const list = u.skills?.skillFrontmatter ?? [];
            if (this.running !== q) return;
            this.hooks.baseSkills?.(this, skillTokens(list));
            // and the instruction files as Claude Code loaded them (plan 2026-12-21-grundlast-verschlanken.md, 4)
            this.hooks.baseMemory?.(this, (u.memoryFiles ?? []).map((f) => ({ path: f.path, type: f.type, tokens: f.tokens })));
        }, () => { /* no breakdown this time */ });
    }

    /** An MCP server off or on again for this chat: at once in a running process, else from its next start. */
    async toggleMcp(server: string, on: boolean): Promise<void> {
        if (on) this.mcpOff.delete(server);
        else this.mcpOff.add(server);
        if (this.runtime === 'claude' && this.running) await this.running.toggleMcpServer(server, on);
    }

    async reconnectMcp(server: string): Promise<void> {
        if (this.runtime !== 'claude' || !this.running) throw new Error(t('context.noProcess'));
        await this.running.reconnectMcpServer(server);
    }

    async interrupt(): Promise<void> {
        if (this.active) this.stopped = true;
        this.discardQueue();
        await this.running?.interrupt();
        await this.other?.interrupt();
    }

    private discardQueue(): void {
        const gone = this.pending;
        this.pending = [];
        if (gone.length) this.hooks.discarded(this, gone);
    }

    /** Stops the CLI process; the session id stays. */
    close(): void {
        this.stopIdle();
        const q = this.running;
        this.running = null;
        this.generatorNr++;
        this.setBackground(new Map());
        this.wake?.();
        q?.close();
        this.other?.close();
    }

    /** Profile changed: restart the CLI process as soon as the running job is done. */
    reload(): void {
        if (this.active) this.reloadNeeded = true;
        else this.close();
    }

    /** Discards the context: the next message starts a new session. */
    restart(): void {
        this.close();
        this.discardQueue();
        this.active = null;
        this.sessionId = undefined;
        this.ran = null;
        this.mcpOff.clear();
        this.setContext(0, 0);
        this.setState('idle', t('session.newSession'));
    }

    /** Takes back a restart: the previous session goes on, as long as no new one has started. False if too late. */
    restore(id: string, tokens: number, max?: number): boolean {
        if (this.active || this.pending.length || this.sessionId) return false;
        this.close();
        this.sessionId = id;
        this.checklist = null;
        this.setContext(tokens, max ?? 0);
        return true;
    }

    setState(state: BotState, detail?: string): void {
        this.state = state;
        if (state === 'idle' || state === 'error') this.activity = '';
        this.hooks.state(this, state, detail);
    }

    private next(): void {
        if (this.reloadNeeded) {
            this.reloadNeeded = false;
            this.close();
        }
        const turn = this.pending.shift();
        if (!turn) {
            this.active = null;
            this.planIdle();
            return;
        }
        this.beginTurn(turn);
        this.hooks.started(this, turn);
        // the explain mode once more with every message: a single paragraph of the system prompt fades over a long session
        // Claude keeps the system prompt it recorded (promptNote); the other engines the instructions of their first message
        const recorded = this.runtime === 'claude';
        // a slash command runs only from the very start of the message (#143): the notes wait for the next message, and
        // asking for them counts them as told, so they are not even asked for
        const notes = commandTurn(turn) ? '' : [recorded ? this.promptNote() : '', recorded ? '' : this.renamedNote(), recorded ? '' : this.thriftyNote(), explainMode() ? t('prompt.explain') : ''].filter(Boolean).join('\n\n');
        if (notes) turn.content = typeof turn.content === 'string' ? `${notes}\n\n${turn.content}` : [{ type: 'text', text: notes }, ...turn.content];
        const engine = this.engine;
        if (!engineAvailable(engine)) {
            this.finishTurn({ error: t('engine.notForAccount', { name: ENGINE_NAMES[engine] }) });
            return;
        }
        const runtime = this.runtime;
        // a fresh session after "New session with handover": the note the old one wrote goes in front (session-handover.ts)
        const handed = this.sessionId ? '' : takeHandover(this.key);
        if (handed) turn.content = typeof turn.content === 'string' ? `${t('prompt.handoverCarried', { text: handed })}

${turn.content}` : [{ type: 'text', text: t('prompt.handoverCarried', { text: handed }) }, ...turn.content];
        const carried = handed ? '' : this.carryOver(turn, runtime);
        if (carried) turn.content = typeof turn.content === 'string' ? `${carried}

${turn.content}` : [{ type: 'text', text: carried }, ...turn.content];
        if (runtime !== 'claude') {
            if (this.running) this.close();
            if (this.otherEngine !== runtime) {
                this.other?.close();
                this.other = runtime === 'codex' ? new CodexRun(this.engineTarget(runtime)) : new AcpRun(ACP_AGENTS[runtime], this.engineTarget(runtime));
                this.otherEngine = runtime;
            }
            // a new Codex thread: its first request is the base load; the ACP engines report their context too late for it
            this.baseOpen = runtime === 'codex' && !this.otherSessionId(runtime);
            void this.other!.send(turn.content, this.engineStart(runtime));
            return;
        }
        if (this.other?.running) this.other.close();
        // Between Langdock and Anthropic the process needs another address and sign-in: it starts anew, the session goes on
        if (this.running && this.claudeAuth() !== this.auth) this.close();
        const message = this.message(turn);
        const model = this.model;
        if (!this.running || model === this.processModel) {
            this.inbox.push(message);
            if (this.running) this.wake?.();
            else this.start();
            return;
        }
        // A routine's own model, or the chat's again after one: switched before the message, so it already answers
        this.processModel = model;
        void this.running.setModel(model)
            .catch((e: Error) => console.log(`${this.key}: model ${model ?? 'default'} not set: ${e.message}`))
            .finally(() => {
                this.inbox.push(message);
                if (this.running) this.wake?.();
                else this.start();
            });
    }

    /**
     * A question with no text before it (since the turn began or the last question) goes back once with the request to
     * explain first: the card alone does not say what it is about, e.g. "the post above" with no post in the chat
     * (wish of the user, 2026-12-15). After ASK_REFUSALS in a row without text it goes through, so a bot never loops.
     * Did the bot explain it in its thinking right before, that text goes into the chat above the card instead.
     */
    askNeedsText(): string | null {
        const r = askGate(this.answerText, this.askMark, this.askRefused, this.askThinking);
        this.askRefused = r.refused;
        if (r.promote && this.active) {
            // the explanation the bot wrote into its thinking goes into the chat above the card (askGate)
            const add = `${this.answerText && !this.answerText.endsWith('\n') ? '\n\n' : ''}${r.promote}\n\n`;
            this.answerText += add;
            this.hooks.delta(this, this.active, add);
            r.mark = this.answerText.length;
        }
        this.askMark = r.mark;
        if (r.message === null) this.askThinking = '';
        return r.message;
    }

    private beginTurn(turn: Turn, fromCli = false): void {
        this.active = turn;
        this.fromCli = fromCli;
        this.lastChat = turn.chatId;
        this.answerText = '';
        this.askMark = 0;
        this.askRefused = 0;
        this.askThinking = '';
        this.thinkingStreamed = false;
        this.tools = [];
        this.toolStart.clear();
        this.checklistUsed = false;
        this.checklistCalls.clear();
        this.attachments = [];
        this.turnStart = Date.now();
        this.turnUsage = undefined;
        this.retried = false;
        this.keyRetried = false;
        this.signInRetried = false;
        this.codexSignInRetried = false;
        this.signInFailed = false;
        this.stopped = false;
        this.activity = t('session.thinking');
        this.setState('thinking');
    }

    /** The turn id goes along as uuid; the CLI names it in the result, so the result can be matched. */
    private message(turn: Turn): SDKUserMessage {
        return { type: 'user', message: { role: 'user', content: turn.content as never }, parent_tool_use_id: null, uuid: turn.id as SDKUserMessage['uuid'] };
    }

    /**
     * When a background task reports its end, the CLI starts a turn by itself. Without a user turn it gets one of its
     * own, so the answer appears in the chat instead of getting lost.
     */
    private cliTurn(): Turn | null {
        if (this.active) return this.active;
        if (!this.running) return null;
        const turn = newTurn({ chatId: this.lastChat || this.key, from: 'me', text: '', content: '' });
        this.stopIdle();
        this.beginTurn(turn, true);
        return turn;
    }

    private async *input(nr: number): AsyncGenerator<SDKUserMessage> {
        while (this.generatorNr === nr) {
            const msg = this.inbox.shift();
            if (msg) {
                yield msg;
                continue;
            }
            await new Promise<void>((resolve) => { this.wake = resolve; });
            this.wake = null;
        }
    }

    /** The further conversation this session is; undefined for the main chat. */
    private get conversation(): Conversation | undefined {
        return this.key === this.bot.id ? undefined : this.bot.conversations?.find((x) => `${this.bot.id}~${x.id}` === this.key);
    }

    /**
     * Which chat this is, for the system prompt, so the bot does not guess it from what it reads in the history. The
     * title named there is kept: a rename later reaches the bot with its next message (renamedNote; Claude: promptNote,
     * whose record says what its recorded prompt named). An ACP agent keeps the instructions of the session's first
     * message, so for the other engines only the first title counts as told.
     */
    private whereLine(engine: Engine): string {
        const c = this.conversation;
        if (isFreshKey(this.key)) return t('persona.routineRun', { id: this.bot.id });
        if (!c) return t('persona.mainChat', { id: this.key });
        if (engine === 'claude') this.toldTitle = c.title;
        else this.toldTitle ??= c.title;
        return t('persona.conversation', { title: c.title, id: this.key });
    }

    /**
     * The stored session belongs to another engine (the model was switched from Claude to Codex or back): the new
     * session starts empty, so the conversation so far goes in front of its first job (carry-over.ts). Once the new
     * engine has a session, its id replaces the old one and nothing more is carried. '' otherwise.
     */
    private carryOver(turn: Turn, engine: Engine): string {
        const id = this.sessionId;
        // moved here from another machine without its session (agent.ts, 'session_moved')
        const moved = id ? undefined : movedFrom(this.key);
        if (!id && !moved) return '';
        const before = moved ?? engineOfSession(id!);
        if (!moved && before === engine) return '';
        const text = carryOverText(readVisible(this.key, 200), {
            current: turn.entryId,
            from: ENGINE_NAMES[before],
            moved: Boolean(moved),
            names: (from, botId, role) => role === 'assistant' ? senderName(botId ?? this.bot.id) : senderName(from ?? 'me'),
        });
        if (text) console.log(`carry-over: ${this.key} from ${before}${moved ? ' on another machine' : ''} to ${engine}`);
        return text;
    }

    /** The conversation was renamed since the bot was told its name: a line in front of the next message. */
    private renamedNote(): string {
        const title = this.conversation?.title;
        if (this.toldTitle === undefined || title === undefined || title === this.toldTitle) return '';
        this.toldTitle = title;
        return t('prompt.renamed', { title });
    }

    /** Model of this session: the conversation's, otherwise the bot's; undefined = the CLI's default. */
    get model(): string | undefined {
        const m = this.modelChoice;
        if (langdockOnClaude(m)) return engineModelId(m);
        // a model the plan does not include (Fable on Pro), chosen before or named by Claude's settings: Opus instead
        if (engineOf(m) === 'claude' && accountAuth() === 'subscription') {
            const wanted = m === 'default' ? claudeDefaultModel(this.bot.folder) : m;
            const list = readJson<ModelInfo[]>('models.json', []);
            if (wanted && modelInPlan(wanted, list) !== wanted) return PLAN_MODEL;
        }
        return m === 'default' ? undefined : m;
    }

    /**
     * What the chat is set to; with Claude switched off on this machine, a chat set to Claude (a new bot's 'default')
     * runs on the first engine that is on instead of starting a CLI nobody signed in to ("Not logged in").
     */
    private get modelChoice(): string {
        // A demo account of the stores' reviewers runs on the owner's key: always on Haiku (demo-limits.ts)
        if (isDemoAccount() && engineEnabled('claude')) return DEMO_MODEL;
        const chat = this.conversation?.model ?? this.bot.model;
        // A turn's own model (a routine's) only within the chat's engine: another would need a session of its own
        const own = this.active?.model;
        const picked = own && engineOf(own) === engineOf(chat) ? own : chat;
        // plain "Langdock": its first Claude model, once the list is known, so it runs where that model runs
        const first = picked === 'langdock' ? langdockDefault() : undefined;
        const choice = first ? `langdock:${first}` : picked;
        if (engineOf(choice) !== 'claude' || engineEnabled('claude')) return choice;
        return OTHER_ENGINES.find((e) => engineEnabled(e)) ?? choice;
    }

    get engine(): Engine {
        return engineOf(this.modelChoice);
    }

    /** What the session runs on: the engine, or Claude Code for a Langdock model of Anthropic's (runtimeOf). */
    private get runtime(): Engine {
        return runtimeOf(this.modelChoice);
    }

    /** The sign-in a Claude process for the chat's model needs now. */
    private claudeAuth(): AuthMode | 'langdock' {
        return langdockOnClaude(this.modelChoice) ? 'langdock' : accountAuth();
    }

    /**
     * Switch the model in the running process (applies from the next request); without a process it applies at the
     * next start. A change of engine (Claude, Codex, Cursor) stops the process; the next message starts a new session.
     * Returns true if the engine changed.
     */
    async switchModel(): Promise<boolean> {
        this.ran = null;
        const before: Engine | null = this.running ? 'claude' : this.other?.running ? this.otherEngine : this.sessionId ? engineOfSession(this.sessionId) : null;
        if (before && before !== this.runtime) {
            this.reload();
            this.setContext(0, 0);
            return true;
        }
        // The other engines get the model with every job; Claude between Langdock and Anthropic starts anew
        if (this.runtime === 'claude' && this.running && this.claudeAuth() !== this.auth) {
            this.reload();
            return false;
        }
        if (this.runtime === 'claude' && this.running) {
            this.processModel = this.model;
            // the hooks' effort no longer belongs to the model the process started on
            this.effortModel = undefined;
            await this.running.setModel(this.model);
        }
        return false;
    }

    /** The chat is in plan mode (plan_mode); Claude only, the other engines run as before. */
    get planning(): boolean {
        return planOf(this.bot, this.key);
    }

    /**
     * The chat's thinking effort (chat_effort); thrifty mode makes it low unless the chat chose one (decided by the user,
     * 2026-12-10); undefined = the engine's own.
     */
    get effort(): EffortLevel | undefined {
        return effortOf(this.bot, this.key) ?? (this.thrifty ? 'low' : undefined);
    }

    /** The chat is in thrifty mode (thrifty_mode); every engine. A routine's run in its own session has none. */
    get thrifty(): boolean {
        return !isFreshKey(this.key) && thriftyOf(this.bot, this.key);
    }

    /**
     * The chat's lines of the system prompt: which chat it is, and the thrifty rules while the mode is on (only then:
     * the block costs base load itself). Claude gets them anew with every start of its process, an ACP agent and
     * Codex keep those of their first message, so there only the first counts as told.
     */
    private chatLines(engine: Engine): string {
        const thrifty = this.thrifty;
        if (engine === 'claude') this.toldThrifty = thrifty;
        else this.toldThrifty ??= thrifty;
        return [this.whereLine(engine), thrifty ? t('persona.thrifty') : ''].filter(Boolean).join('\n\n');
    }

    /** Thrifty mode switched since the bot was told: once in front of the next message, not before every one. */
    private thriftyNote(): string {
        const now = this.thrifty;
        if (this.toldThrifty === undefined || now === this.toldThrifty) return '';
        this.toldThrifty = now;
        return now ? `${t('prompt.thriftyOn')}

${t('persona.thrifty')}` : t('prompt.thriftyOff');
    }

    /** Whether the bot gets the browser tools and the paragraph about them. */
    private get browserOn(): boolean {
        return Boolean(this.hooks.browserEnv?.(this).PLAYWRIGHT_MCP_CDP_ENDPOINT) || Boolean(this.hooks.browserTools?.(this).length);
    }

    /** OpenFolk's part of a Claude prompt as it stands now, split as prompt-record.ts compares it. */
    private promptState(auth: AuthMode | 'langdock'): PromptState {
        return {
            base: `${persona(this.bot, '', 'claude', vaultNames(this.bot.id, this.bot.folder), '', this.browserOn)}\n\n${signInLine(auth)}`,
            knowledge: knowledgeIndex(this.bot),
            title: isFreshKey(this.key) ? undefined : this.conversation?.title,
            thrifty: this.thrifty,
        };
    }

    /**
     * The text Claude's prompt gets appended. Claude Code records the prompt on a conversation's first request and keeps
     * that record until a compaction (snapshot, decided 2026-12-15): a prompt changed between two starts of the process
     * no longer makes the whole conversation be written to the cache anew. The lines of the chat come last, so the
     * chats of a bot share the longest possible beginning. A new session is recorded as it starts; a resumed one keeps
     * its record, which tells what the bot was told (promptNote).
     */
    private claudeAppend(auth: AuthMode | 'langdock'): string {
        const state = this.promptState(auth);
        this.launched = state;
        const append = [persona(this.bot, state.knowledge, 'claude', vaultNames(this.bot.id, this.bot.folder), '', this.browserOn), signInLine(auth), this.chatLines('claude')].join('\n\n');
        const record = this.claudeSessionId ? readRecord(this.key) : undefined;
        if (record) {
            if (record.title !== undefined) this.toldTitle = record.title;
            this.toldThrifty = record.thrifty;
        } else {
            saveRecord(this.key, recordOf(state));
        }
        return append;
    }

    /**
     * What changed in OpenFolk's part of the prompt since the conversation's record (instructions, rules, settings,
     * knowledge, the chat's title, thrifty mode): once in front of the next message, then it is the record. '' for a new
     * session, which gets the prompt as it is.
     */
    private promptNote(): string {
        if (!this.claudeSessionId) return '';
        const record = readRecord(this.key);
        if (!record) return '';
        const state = this.promptState(this.claudeAuth());
        const change = promptChange(record, state);
        if (!change) return '';
        saveRecord(this.key, recordOf(state));
        if (change.title !== undefined) this.toldTitle = change.title;
        if (change.thrifty !== undefined) this.toldThrifty = change.thrifty;
        return promptChangeText(change);
    }

    /** The effort switched: the running Claude process follows from its next request; Codex gets it with every job. */
    async applyEffort(): Promise<void> {
        if (this.runtime === 'claude' && this.running) await this.running.applyFlagSettings({ effortLevel: claudeEffort(this.effort) ?? null });
    }

    /** Plan mode switched (or ended by a confirmed plan): the running process follows from its next step. */
    async applyPlanMode(): Promise<void> {
        if (this.runtime === 'claude' && this.running) await this.running.setPermissionMode(this.planning ? 'plan' : 'default');
    }

    private options(): Options {
        const auth = this.claudeAuth();
        this.auth = auth;
        this.signIn = auth === 'subscription' ? activeSignIn() : OWN_LOGIN;
        const model = this.model;
        this.processModel = this.model;
        return {
            cwd: this.bot.folder,
            model: this.model,
            resume: this.claudeSessionId,
            // canUseTool decides approvals according to the bot's setting; a chat in plan mode only reads and plans
            permissionMode: this.planning ? 'plan' : 'default',
            ...(claudeEffort(this.effort) ? { effort: claudeEffort(this.effort) } : {}),
            canUseTool: async (tool, input, opt) => {
                const turn = this.active;
                if (!turn) return { behavior: 'allow', updatedInput: input };
                if (tool === 'AskUserQuestion') {
                    const refused = this.askNeedsText();
                    if (refused) return { behavior: 'deny', message: refused };
                }
                return this.hooks.approval(this, turn, tool, input, opt.signal, opt.suggestions);
            },
            // Reads never reach canUseTool, and an allow rule in the user's settings lets a shell command skip it:
            // secrets are refused here (policy.ts)
            hooks: {
                PreToolUse: [{
                    // the effort the turn really runs at: no list names the model's own (engine-default.ts)
                    hooks: [async (input) => {
                        const level = (input as { effort?: { level?: string } }).effort?.level;
                        if (level && !this.effort && this.effortModel) this.hooks.effortSeen?.(this, this.effortModel, level);
                        return {};
                    }],
                }, {
                    matcher: 'Read|Grep|Glob|NotebookRead|Bash|PowerShell',
                    hooks: [async (input) => {
                        if (input.hook_event_name !== 'PreToolUse') return {};
                        const reason = secretRead(input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>, vaultNames(this.bot.id, this.bot.folder));
                        return reason ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } } : {};
                    }],
                }, {
                    // An allow rule in the user's settings skips canUseTool: a mission's guardrails are refused here too,
                    // a change of a RULES.md asks
                    matcher: 'Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell',
                    hooks: [async (input) => {
                        if (input.hook_event_name !== 'PreToolUse') return {};
                        const tool = (input.tool_input ?? {}) as Record<string, unknown>;
                        const reason = guardrailWrite(input.tool_name, tool);
                        if (reason) return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } };
                        // the user's RULES.md: 'ask' sends the call to canUseTool, which shows the card (policy.ts)
                        const rules = rulesWrite(input.tool_name, tool) ?? branchAsk(this.bot, input.tool_name, tool, this.bot.approval)?.reason;
                        return rules ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: rules } } : {};
                    }],
                }, {
                    // The head of the user's RULES.md (rules-hard.ts): reads skip canUseTool and an allow rule lets the
                    // rest skip it; a blocked path is refused here, the rest goes to canUseTool, which shows the card
                    matcher: 'Read|Grep|Glob|LS|NotebookRead|Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell|WebFetch|mcp__.*',
                    hooks: [async (input) => {
                        if (input.hook_event_name !== 'PreToolUse') return {};
                        // a bot fenced into its folder, or its account into some folders (folder-only.ts)
                        const fence = folderFence(this.bot, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>);
                        if (fence) return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: fence } };
                        // the documents folder (documents.ts): the bot's right, and a card for every delete there
                        const docs = documentsCheck(this.bot, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>);
                        if (docs) return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: docs.deny ? 'deny' : 'ask', permissionDecisionReason: docs.reason ?? '' } };
                        const hard = hardRuleCheck(input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>, this.bot.folder);
                        if (hard?.deny) return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: hard.deny } };
                        return hard?.ask ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: hard.ask } } : {};
                    }],
                }, {
                    // The resource tools skip canUseTool like reads, and an allow rule in the user's settings lets any
                    // MCP tool skip it; 'ask' sends them to canUseTool, which decides by the bot's setting
                    matcher: 'mcp__.*|ListMcpResourcesTool|ReadMcpResourceTool',
                    hooks: [async (input) => {
                        if (input.hook_event_name !== 'PreToolUse' || !foreignMcp(input.tool_name)) return {};
                        // a claude.ai connector the bot does not have, also one added to the account since (Bot.connectors)
                        const connector = connectorRefusal(input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>, this.bot.connectors);
                        if (connector) return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: connector } };
                        const e = needsApproval(this.bot.approval, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>, this.bot.folder, this.bot.allowedTools, [], this.bot.userChromeSites);
                        return e.ask ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: e.reason ?? '' } } : {};
                    }],
                }, {
                    // a file another chat left uncommitted: held once, so the bot knows whose lines it is about to touch
                    matcher: 'Write|Edit|MultiEdit|NotebookEdit',
                    hooks: [async (input) => {
                        if (input.hook_event_name !== 'PreToolUse') return {};
                        const warning = await otherChatsWarning(editedFile(input.tool_input, this.bot.folder), this.chatNow());
                        return warning ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: warning } } : {};
                    }],
                }],
                // which chat changed which file (file-marks.ts); here, not at the tool results, so subagents count too
                PostToolUse: [{ matcher: CHANGING_TOOLS, hooks: [async (input) => this.noteChange(input)] }],
                // a command that failed may still have changed files
                PostToolUseFailure: [{ matcher: 'Bash|PowerShell', hooks: [async (input) => this.noteChange(input)] }],
            },
            // the browser automation under the names a hand-made entry in the user's settings had, which it replaces
            mcpServers: { 'openfolk': this.hooks.tools(this), ...Object.fromEntries((this.hooks.browserTools?.(this) ?? []).map((m) => [m.name, { type: 'stdio' as const, command: m.command, args: m.args, env: m.env }])) },
            includePartialMessages: true,
            // the predicted next prompt the IDE plugins show; rides on the turn's prompt cache. The option alone is
            // not enough: the CLI's feature flag keeps suggestions off for SDK callers unless the env var below says on
            // not in a routine's own empty session: nobody types a next message there, the suggestion would be a request for
            // nothing (2026-12-15)
            promptSuggestions: !isFreshKey(this.key),
            // a subagent's one-line status every ~30 s; forks on its prompt cache, so it costs little (taskProgress)
            agentProgressSummaries: true,
            // backups of the files the edit tools change, so the app can rewind them to before a message (rewind)
            enableFileCheckpointing: true,
            settingSources: ['user', 'project', 'local'],
            // only the bot's own skills in the list every request carries, unless it gets all (Bot.allSkills); the ones
            // switched off for it left out (Bot.skillsOff)
            ...(this.bot.allSkills ? {} : { skills: ownSkillNames(this.bot.folder, this.bot.skillsOff) }),
            disallowedTools: [...UNUSED_TOOLS],
            systemPrompt: { type: 'preset', preset: 'claude_code', append: this.claudeAppend(auth), snapshot: true },
            // the newer models get the checklist's tools (checklist.ts) only with this variable; some 30 tokens a request
            // (measured 2026-12-26), as they are loaded on demand
            // the browser before the vault: an own PLAYWRIGHT_MCP_CDP_ENDPOINT there wins
            env: { ...(auth === 'langdock' ? langdockClaudeEnv(model ?? '') : claudeEnv(auth, this.signIn)), CLAUDE_CODE_ENABLE_TODO_TOOLS: '1', ...(isFreshKey(this.key) ? {} : { CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION: 'true' }), ...this.hooks.browserEnv?.(this), ...vaultEnv(this.bot.id, this.bot.folder), ...documentsEnv(this.bot), ...this.hooks.hostingEnv?.(this), ...missionTempEnv(this.bot.id, this.bot.folder) },
            // Langdock: no apiKeyHelper (its key would go as x-api-key besides the bearer token) and no claude.ai connectors
            settings: auth === 'langdock' ? { disableClaudeAiConnectors: true } : claudeSettings(auth, this.bot.connectors),
            stderr: (line) => {
                if (process.env.OPENFOLK_DEBUG) process.stderr.write(`[cli ${this.bot.id}] ${line}`);
            },
        };
    }

    private engineStart(engine: Engine): EngineStart {
        const instructions = claudeInstructions(this.bot.folder);
        const mcp = this.hooks.browserTools?.(this) ?? [];
        return {
            folder: this.bot.folder,
            model: engineModelId(this.modelChoice),
            ...(this.effort ? { effort: this.effort } : {}),
            threadId: this.otherSessionId(engine),
            instructions: [persona(this.bot, knowledgeIndex(this.bot), engine, vaultNames(this.bot.id, this.bot.folder), this.chatLines(engine), mcp.length > 0), instructions].filter(Boolean).join('\n\n'),
            tools: this.hooks.engineTools(this),
            mcp,
            env: { ...vaultEnv(this.bot.id, this.bot.folder), ...documentsEnv(this.bot), ...this.hooks.hostingEnv?.(this), ...missionTempEnv(this.bot.id, this.bot.folder) },
        };
    }

    private engineTarget(engine: Engine): EngineTarget {
        return {
            threadId: (id) => {
                if (this.sessionId !== `${engine}:${id}`) this.sessionId = `${engine}:${id}`;
            },
            account: (k) => this.hooks.account(this, { subscription: k.plan, model: k.model, version: k.version, apiKeySource: 'none', engine }),
            model: (id, insteadOf) => { this.ran = id ? { engine, id, ...(insteadOf ? { insteadOf } : {}) } : null; },
            limits: (l, signIn) => this.hooks.codexLimits(l, signIn),
            notice: (text) => this.hooks.state(this, this.state, text),
            textStarts: () => {
                if (!this.active || !this.answerText || this.answerText.endsWith('\n')) return;
                this.answerText += '\n\n';
                this.hooks.delta(this, this.active, '\n\n');
            },
            delta: (text) => {
                if (!this.active) return;
                this.answerText += text;
                this.hooks.delta(this, this.active, text);
            },
            tool: (call) => {
                if (!this.active) return;
                this.tools.push(call);
                this.toolStart.set(call.id, Date.now());
                this.activity = `${displayName(call.name)}: ${call.summary}`;
                this.hooks.tool(this, this.active, call);
                this.hooks.state(this, this.state);
            },
            toolResult: (id, ok, result, durationMs) => {
                const call = this.tools.find((x) => x.id === id);
                if (!call || !this.active) return;
                call.ok = ok;
                call.result = result;
                call.durationMs = durationMs ?? Date.now() - (this.toolStart.get(id) ?? Date.now());
                this.hooks.toolResult(this, this.active, call);
                if (!READ_ONLY_TOOLS.has(call.name)) noteRun(this.bot.folder, this.active.chatId, call.durationMs);
            },
            checklist: (items) => {
                if (!this.active) return;
                this.checklist = items;
                this.checklistUsed = true;
                this.hooks.checklist?.(this, this.active, items);
            },
            usage: (u) => { this.turnUsage = addUsage(this.turnUsage, u); },
            context: (tokens, max) => this.setContext(tokens, max),
            done: (error) => {
                if (error && this.retryCodexOnSignIn(error)) return;
                this.finishTurn({ error });
            },
            approval: (tool, input, signal, suggestions) => {
                const turn = this.active;
                if (!turn) return Promise.resolve({ behavior: 'allow', updatedInput: input });
                return this.hooks.approval(this, turn, tool, input, signal, suggestions);
            },
        };
    }

    /** The chat the session works for: the running turn's, else the last one's (a background task goes on after it). */
    private chatNow(): string {
        return this.active?.chatId || this.lastChat || this.key;
    }

    private noteChange(input: HookInput): Record<string, never> {
        if (input.hook_event_name !== 'PostToolUse' && input.hook_event_name !== 'PostToolUseFailure') return {};
        const chat = this.chatNow();
        const file = editedFile(input.tool_input, this.bot.folder);
        if (file) markFile(file, chat);
        else noteRun(this.bot.folder, chat, input.duration_ms ?? 0, input.cwd, commandOf(input.tool_input));
        return {};
    }

    private start(): void {
        this.initReceived = false;
        this.newInput();
    }

    private newInput(): void {
        this.resumed = Boolean(this.claudeSessionId);
        this.baseOpen = !this.resumed;
        ensureClaudeBridge(this.bot.folder);
        const q = query({ prompt: this.input(++this.generatorNr), options: this.options() });
        this.running = q;
        void this.run(q);
    }

    private async run(q: Query): Promise<void> {
        let error: string | null = null;
        try {
            for await (const msg of q) {
                await this.handle(q, msg);
            }
        } catch (e) {
            error = e instanceof Error ? e.message : String(e);
        } finally {
            if (this.running === q) {
                this.running = null;
                this.generatorNr++;
                this.setBackground(new Map());
            }
        }
        if (error && this.retryWithoutSession(error)) return;
        if (this.active && this.running === null) {
            // Process ended in the middle of a job
            this.finishTurn({ error: error ?? t('engine.processEnded', { name: 'Claude' }) });
        } else if (error) {
            this.hooks.error(this, null, error);
        }
    }

    /**
     * The stored session could not be continued (transcript deleted, other machine, store not reachable): drop the
     * session id and ask the running job again in a new session.
     */
    private retryWithoutSession(error: string): boolean {
        if (this.initReceived || !this.claudeSessionId || !this.active || this.retried || this.stopped) return false;
        const reason = this.resumeFailure(this.claudeSessionId);
        console.log(`${this.key}: session ${this.claudeSessionId} cannot be resumed (${reason}): ${error.split('\n')[0].slice(0, 300)}`);
        this.retried = true;
        this.sessionId = undefined;
        const q = this.running;
        this.running = null;
        this.generatorNr++;
        this.wake?.();
        q?.close();
        this.hooks.state(this, 'thinking', t('session.retryNew', { reason: `${reason[0].toUpperCase()}${reason.slice(1)}` }));
        this.inbox = [this.message(this.active), ...this.folded.map((x) => ({ ...this.message(x), priority: 'next' as const }))];
        this.start();
        return true;
    }

    /**
     * The subscription reached its limit in this turn and the rules ('both') moved Claude to the key since: ask the same
     * again on the key, in the same session. The limit comes as rate_limit_event before the turn's error.
     */
    private retryOnKey(): boolean {
        if (this.auth !== 'subscription' || accountAuth() !== 'apikey' || !this.active || this.keyRetried || this.stopped) return false;
        console.log(`${this.key}: subscription at its limit, the turn runs again on the API key`);
        this.keyRetried = true;
        const q = this.running;
        this.running = null;
        this.generatorNr++;
        this.wake?.();
        q?.close();
        this.hooks.state(this, 'thinking', t('session.keyFallback'));
        this.inbox = [this.message(this.active), ...this.folded.map((x) => ({ ...this.message(x), priority: 'next' as const }))];
        this.start();
        return true;
    }

    /**
     * The sign-in this turn ran on reached its limit and the account moved to another own sign-in since
     * (claude-signins.ts): ask the same again there, in the same session (the transcript stays in the account's folder,
     * only the token changes).
     */
    private retryOnSignIn(): boolean {
        if (this.auth !== 'subscription' || accountAuth() !== 'subscription' || !this.active || this.signInRetried || this.stopped) return false;
        if (activeSignIn() === this.signIn) return false;
        console.log(`${this.key}: sign-in at its limit, the turn runs again on another own sign-in`);
        this.signInRetried = true;
        const q = this.running;
        this.running = null;
        this.generatorNr++;
        this.wake?.();
        q?.close();
        this.hooks.state(this, 'thinking', t('session.signInSwitch'));
        this.inbox = [this.message(this.active), ...this.folded.map((x) => ({ ...this.message(x), priority: 'next' as const }))];
        this.start();
        return true;
    }

    /**
     * A Codex turn ended at its sign-in's limit and the account has another own sign-in free (codex-signins.ts, with
     * `rotate` on): the same again there, once, in the same thread (the further sign-in's folder shares `sessions`).
     */
    private retryCodexOnSignIn(error: string): boolean {
        const run = this.other;
        if (this.runtime !== 'codex' || !(run instanceof CodexRun) || !this.active || this.codexSignInRetried || this.stopped || !codexRotateOn()) return false;
        const was = run.signIn;
        // a limit the turn's rate limit report did not carry: its error says so
        if (activeCodexSignIn() === was && /usage limit|rate limit|limit reached/i.test(error)) codexSignInLimit(was, undefined);
        const now = activeCodexSignIn();
        if (now === was) return false;
        console.log(`${this.key}: Codex sign-in at its limit, the turn runs again on another own sign-in`);
        this.codexSignInRetried = true;
        run.close();
        this.hooks.codexSignInSwitch?.(this.active.chatId, was, now);
        this.hooks.state(this, 'thinking', t('session.signInSwitch'));
        void run.send(this.active.content, this.engineStart('codex'));
        return true;
    }

    /**
     * The plan's weekly windows per model (Fable) come only from the usage endpoint, not with the rate_limit_event of a
     * turn. Asked once per CLI start; the answer arrives as a usage report of its own and keeps the turn's windows.
     */
    private async reportModelWindows(q: Query): Promise<void> {
        try {
            const r = await q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true });
            const rows = r.rate_limits?.model_scoped;
            if (!rows) return;
            const modelWindows = rows.filter((w) => typeof w.utilization === 'number').map((w) => ({
                name: w.display_name, utilization: w.utilization! / 100,
                resetsAt: w.resets_at ? Math.floor(Date.parse(w.resets_at) / 1000) : undefined,
            }));
            this.hooks.usage({ status: 'allowed', modelWindows });
        } catch {
            // older CLI, API key or a profile without the scope: no per-model windows
        }
    }

    /** Short reason for the display why `resume` failed before the CLI started. */
    private resumeFailure(sessionId: string): string {
        const store = transcriptStoreError();
        if (store) return t('session.oldUnreachable', { reason: store });
        try {
            if (!fs.existsSync(transcriptPath(this.bot.folder, sessionId))) return t('session.oldNotFound');
        } catch {
            return t('session.oldNotFound');
        }
        return t('session.oldNotResumable');
    }

    private finishTurn(extra: { error?: string; costUsd?: number; resultText?: string; signIn?: boolean }): void {
        const turn = this.active;
        if (!turn) return;
        // after a stop the CLI's error (error_during_execution, process end) is only its consequence
        const stopped = this.stopped && !!extra.error;
        this.stopped = false;
        const result: TurnResult = {
            text: this.answerText || extra.resultText || '',
            tools: this.tools,
            ...(this.checklistUsed && this.checklist?.length ? { checklist: this.checklist } : {}),
            attachments: this.attachments,
            durationMs: Date.now() - this.turnStart,
            costUsd: extra.costUsd ?? this.turnUsage?.costUsd ?? 0,
            ...(this.turnUsage ? { usage: this.turnUsage } : {}),
            ...(this.engine === 'claude' && this.auth === 'subscription' ? { subscription: true } : {}),
            error: stopped ? t('session.stoppedByUser') : extra.error,
            stopped: stopped || undefined,
            ...(extra.signIn && !stopped ? { signIn: true } : {}),
        };
        this.active = null;
        this.ended = turn;
        // messages folded into a turn that failed (an expired sign-in, an error of the CLI) were never answered: they
        // go back to the front of the queue instead of getting lost (2026-12-17, five of them vanished so); after a
        // stop they go, as the queue does
        const unanswered = extra.error && !stopped ? this.folded : [];
        this.folded = [];
        if (unanswered.length) {
            console.log(`${this.key}: ${unanswered.length} message(s) folded into a failed turn go back to the queue`);
            this.pending.unshift(...unanswered);
        }
        if (this.auth === 'apikey') keyTurnCost(result.costUsd);
        if (extra.error && !stopped) this.setState('error', extra.error);
        else this.setState('idle');
        this.hooks.done(this, turn, result);
        try {
            turn.onDone?.(result);
        } catch {
            // the callback must not disturb the session
        }
        this.next();
    }

    private async handle(q: Query, m: SDKMessage): Promise<void> {
        const turn = (m.type === 'stream_event' || m.type === 'assistant') && !m.parent_tool_use_id ? this.cliTurn() : this.active;
        switch (m.type) {
            case 'system':
                if (m.subtype === 'background_tasks_changed') {
                    this.setBackground(new Map(m.tasks.filter((x) => !x.ambient).map((x) => [x.task_id, x.description])));
                } else if (m.subtype === 'task_notification') {
                    const rest = new Map(this.background);
                    rest.delete(m.task_id);
                    this.setBackground(rest);
                } else if (m.subtype === 'task_progress') {
                    this.taskProgress(m.task_id, m.tool_use_id, m.summary?.trim());
                } else if (m.subtype === 'compact_boundary') {
                    // a compaction records the prompt anew, with what this process was started with
                    if (this.launched && this.claudeSessionId) {
                        saveRecord(this.key, recordOf(this.launched));
                        if (this.launched.title !== undefined) this.toldTitle = this.launched.title;
                        this.toldThrifty = this.launched.thrifty;
                    }
                    this.afterCompact(m.compact_metadata.post_tokens, m.compact_metadata.pre_tokens, m.compact_metadata.trigger === 'auto');
                } else if (m.subtype === 'init' && !this.initReceived) {
                    this.initReceived = true;
                    this.effortModel = m.model;
                    this.ran = { engine: claudeEngineOf(this.modelChoice), id: m.model };
                    if (!this.model && this.auth !== 'langdock') this.hooks.defaultModelSeen?.(this, m.model);
                    if (m.session_id !== this.sessionId) this.sessionId = m.session_id;
                    for (const server of this.mcpOff) void q.toggleMcpServer(server, false).catch((e: Error) => console.log(`${this.key}: MCP server ${server} not switched off: ${e.message}`));
                    let subscription: string | null = null;
                    try {
                        const account = (await q.accountInfo()) as { subscriptionType?: string };
                        subscription = account.subscriptionType ?? null;
                    } catch {
                        // account info is display only
                    }
                    // on Langdock: its own account line, and no plan windows of Anthropic's to ask for
                    this.hooks.account(this, { subscription: this.auth === 'langdock' ? null : subscription, model: m.model, version: m.claude_code_version, apiKeySource: m.apiKeySource, ...(this.auth === 'langdock' ? { engine: 'langdock' as const } : {}) });
                    if (this.auth !== 'langdock') void this.reportModelWindows(q);
                    // Langdock's token is no API key source of the CLI's (apiKeySource 'none')
                    const wrong = this.auth === 'langdock' ? null : checkSignIn(this.auth, m.apiKeySource);
                    if (wrong) {
                        this.hooks.error(this, turn, wrong);
                        this.discardQueue();
                        this.close();
                        this.finishTurn({ error: this.auth === 'subscription' ? t('session.noSubscriptionLogin') : t('session.apiKeyInactive'), signIn: this.auth === 'subscription' });
                    }
                } else if (m.subtype === 'model_refusal_fallback') {
                    // 'local': only a subagent's answer came from the other model
                    if (m.scope !== 'local') this.ran = { engine: claudeEngineOf(this.modelChoice), id: m.fallback_model, insteadOf: m.original_model };
                } else if (m.subtype === 'api_retry') {
                    const rejected = this.auth === 'langdock' ? keyRejected('apikey', m.error_status, m.error) && t('langdock.keyRefused') : keyRejected(this.auth, m.error_status, m.error);
                    if (rejected) {
                        this.hooks.error(this, turn, rejected);
                        this.discardQueue();
                        this.close();
                        this.finishTurn({ error: this.auth === 'langdock' ? rejected : t('session.apiKeyRejected') });
                    }
                }
                break;

            case 'rate_limit_event':
                this.hooks.usage({ ...(m.rate_limit_info as RateLimitInfo), ...(this.signIn !== OWN_LOGIN ? { signIn: this.signIn } : {}), ...(this.active ? { chatId: this.active.chatId } : {}) });
                break;

            case 'stream_event':
                if (!turn || m.parent_tool_use_id) break; // do not pass on text of subagents
                if (m.event.type === 'content_block_delta' && m.event.delta.type === 'text_delta') {
                    this.answerText += m.event.delta.text;
                    this.hooks.delta(this, turn, m.event.delta.text);
                } else if (m.event.type === 'content_block_delta' && m.event.delta.type === 'thinking_delta') {
                    this.thinkingStreamed = true;
                    this.askThinking += m.event.delta.thinking;
                } else if (m.event.type === 'content_block_start' && m.event.content_block.type === 'thinking') {
                    // only the last thinking before a question counts as its explanation
                    this.askThinking = '';
                } else if (m.event.type === 'content_block_start' && m.event.content_block.type === 'text' && this.answerText && !this.answerText.endsWith('\n')) {
                    // new text block after a tool: insert a paragraph
                    this.answerText += '\n\n';
                    this.hooks.delta(this, turn, '\n\n');
                }
                break;

            case 'assistant':
                // the CLI's own texts carry '<synthetic>'
                if (!m.parent_tool_use_id && m.message.model && !m.message.model.startsWith('<') && m.message.model !== this.ran?.id) this.ran = { engine: claudeEngineOf(this.modelChoice), id: m.message.model };
                if (!turn || m.parent_tool_use_id) break;
                // The CLI's text of a refused sign-in ("Failed to authenticate …") is no answer of the bot: the turn
                // ends with one message that says what to do
                if (m.error === 'authentication_failed') {
                    this.signInFailed = true;
                    this.answerText = '';
                    break;
                }
                if (m.error) this.hooks.error(this, turn, t('session.answerError', { error: m.error }));
                this.contextFrom(m.message.usage);
                for (const block of m.message.content) {
                    // thinking that came whole, not as deltas (a summarized display)
                    if (block.type === 'thinking' && !this.thinkingStreamed && block.thinking.trim()) {
                        this.askThinking = block.thinking.trim();
                    }
                    if (block.type === 'tool_use') {
                        // thinking followed by another tool was about that tool, not an explanation of a question
                        if (block.name !== 'AskUserQuestion') this.askThinking = '';
                        const call: ToolCall = { id: block.id, name: block.name, summary: toolSummary(block.name, block.input) };
                        this.tools.push(call);
                        this.toolStart.set(block.id, Date.now());
                        if (CHECKLIST_TOOLS.has(block.name)) this.checklistCalls.set(block.id, block.input);
                        // A fact's file read directly is a use of that fact, as read_knowledge is (AGENTS.md sends Claude there)
                        if (block.name === 'Read') {
                            const ref = factOfPath(this.bot, String((block.input as { file_path?: unknown } | null)?.file_path ?? ''));
                            if (ref) recordUse(ref.location, ref.name, this.bot.id, turn.chatId);
                        }
                        this.activity = `${displayName(block.name)}: ${call.summary}`;
                        this.hooks.tool(this, turn, call);
                        this.hooks.state(this, this.state);
                    }
                }
                break;

            case 'user': {
                if (!turn || m.parent_tool_use_id) break;
                const content = m.message.content;
                if (!Array.isArray(content)) break;
                for (const block of content as unknown as Record<string, unknown>[]) {
                    if (block.type !== 'tool_result') continue;
                    const call = this.tools.find((x) => x.id === block.tool_use_id);
                    if (!call) continue;
                    call.ok = block.is_error !== true;
                    call.result = resultText(block.content);
                    // the subagent's last progress line only stands for the running call
                    delete call.progress;
                    call.durationMs = Date.now() - (this.toolStart.get(call.id) ?? Date.now());
                    this.hooks.toolResult(this, turn, call);
                    if (this.checklistCalls.has(call.id)) this.followChecklist(turn, call, m.tool_use_result);
                }
                break;
            }

            case 'result': {
                // Result of a turn the CLI started by itself (report of a background task) while the user's job is
                // still running: it must not end that job.
                const echo = m.user_message_uuids ?? (m.user_message_uuid ? [m.user_message_uuid] : undefined);
                if (turn && !this.fromCli && echo && !echo.includes(turn.id)) {
                    console.log(`${this.bot.id}: result of another turn skipped (${echo.join(', ') || 'without message'})`);
                    break;
                }
                const resultText = m.subtype === 'success' ? m.result : '';
                const error = m.is_error ? (resultText || m.subtype) : undefined;
                if (error && (this.retryOnKey() || this.retryOnSignIn())) break;
                if (this.signInFailed) {
                    // the process ran without a valid sign-in: after the next one it must start anew, else it keeps
                    // working without the claude.ai account's connectors (#95)
                    this.reloadNeeded = true;
                    this.answerText = '';
                    this.finishTurn({ error: this.auth === 'langdock' ? t('langdock.keyRefused') : t(this.auth === 'apikey' ? 'session.keySignInFailed' : 'session.signInExpired', { machine: config.machine.toUpperCase() }), costUsd: turnCost(m.session_id, m.total_cost_usd, this.resumed), signIn: this.auth === 'subscription' });
                    break;
                }
                if (error && this.retryWithoutSession(m.subtype === 'success' ? error : [m.subtype, ...(m.errors ?? [])].join(': '))) break;
                const u = m.usage as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } | undefined;
                if (u) this.turnUsage = addUsage(this.turnUsage, { inputTokens: u.input_tokens ?? 0, outputTokens: u.output_tokens ?? 0, ...(u.cache_read_input_tokens ? { cacheReadTokens: u.cache_read_input_tokens } : {}), ...(u.cache_creation_input_tokens ? { cacheWriteTokens: u.cache_creation_input_tokens } : {}) });
                const max = contextWindow(m.modelUsage);
                if (max && this.context) this.setContext(this.context, max);
                this.finishTurn({ error, costUsd: turnCost(m.session_id, m.total_cost_usd, this.resumed), resultText });
                break;
            }

            case 'prompt_suggestion': {
                // Only for the user's own message in a bot's chat, and only while nothing else has started since:
                // a routine, another bot's job or a group round has nobody to type the next message
                const last = this.ended;
                const text = m.suggestion.trim();
                if (!text || this.active || this.pending.length || !last || last.from !== 'me' || isGroup(last.chatId)) break;
                this.hooks.suggestion?.(this, last.chatId, text);
                break;
            }

            default:
                break;
        }
    }

    /**
     * Slash commands of the running Claude process (with the MCP servers' prompts), or those an ACP agent announced for
     * its session (#92); null without either.
     */
    commands(): Promise<SlashCommand[]> | null {
        if (this.running) return this.running.supportedCommands();
        const announced = this.other instanceof AcpRun ? this.other.commands : null;
        return announced ? Promise.resolve(announced) : null;
    }

    /** Running background tasks (subagents, shells), for the display and the restart protection. */
    get backgroundTasks(): { id: string; description: string; summary?: string }[] {
        return [...this.background].map(([id, description]) => {
            const summary = this.backgroundSummary.get(id);
            return summary ? { id, description, summary } : { id, description };
        });
    }

    private setBackground(fresh: Map<string, string>): void {
        const same = fresh.size === this.background.size && [...fresh].every(([id, b]) => this.background.get(id) === b);
        this.background = fresh;
        for (const id of this.backgroundSummary.keys()) if (!fresh.has(id)) this.backgroundSummary.delete(id);
        if (!same) this.hooks.background(this, this.backgroundTasks);
    }

    /**
     * A subagent's one-line progress (agentProgressSummaries, about every 30 s): onto the row of the tool call that
     * started it while the turn runs, onto the line of a background task otherwise. Without a summary nothing changes.
     */
    private taskProgress(taskId: string, toolUseId: string | undefined, summary: string | undefined): void {
        if (!summary) return;
        if (this.background.has(taskId)) {
            if (this.backgroundSummary.get(taskId) === summary) return;
            this.backgroundSummary.set(taskId, summary);
            this.hooks.background(this, this.backgroundTasks);
            return;
        }
        const turn = this.active;
        const call = toolUseId ? this.tools.find((x) => x.id === toolUseId) : undefined;
        if (!turn || !call || call.ok !== undefined || call.progress === summary) return;
        call.progress = summary;
        this.activity = `${displayName(call.name)}: ${summary}`;
        this.hooks.toolProgress?.(this, turn, call);
        this.hooks.state(this, this.state);
    }

    /** A finished call of the tools that keep the checklist: the list after it goes to the app. */
    private followChecklist(turn: Turn, call: ToolCall, result: unknown): void {
        const input = this.checklistCalls.get(call.id);
        this.checklistCalls.delete(call.id);
        if (!call.ok) return;
        const before = this.checklist ?? this.hooks.lastChecklist?.(this, turn) ?? [];
        this.checklist = applyChecklist(before, call.name, input, result);
        if (this.checklist === before) return;
        this.checklistUsed = true;
        this.hooks.checklist?.(this, turn, this.checklist);
    }

    /**
     * After a compaction (/compact or automatic) the context shrinks at once, not only with the next answer: the size
     * the boundary names, else the one the process reports now.
     */
    private afterCompact(postTokens: number | undefined, preTokens?: number, auto = false): void {
        const report = (after: number) => {
            if (preTokens && preTokens > 0) this.hooks.compacted?.(this, preTokens, after, auto);
        };
        if (postTokens && postTokens > 0) {
            this.setContext(postTokens);
            report(postTokens);
            return;
        }
        const q = this.runtime === 'claude' ? this.running : null;
        q?.getContextUsage({ detail: 'summary' }).then((u) => {
            if (this.running === q && u.totalTokens > 0) {
                this.setContext(u.totalTokens, u.maxTokens || undefined);
                report(u.totalTokens);
            }
        }, () => { /* the next answer brings the size */ });
    }

    /** Context size of the last model request: input plus cache read and newly written cache. */
    private contextFrom(u: { input_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | undefined): void {
        if (!u) return;
        const tokens = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
        if (tokens > 0) this.setContext(tokens);
    }

    /** 0 tokens clears the window as well (new session, other engine); a missing `max` keeps the known one. */
    private setContext(tokens: number, max = tokens ? this.contextMax : 0): void {
        if (this.baseOpen && tokens > 0) {
            this.baseOpen = false;
            this.hooks.baseLoad?.(this, tokens, this.model ?? 'default', max || undefined);
            this.measureSkills();
        }
        if (tokens && tokens === this.context && max === this.contextMax) return;
        this.context = tokens;
        this.contextMax = max;
        this.hooks.context(this, tokens, max || undefined);
    }

    private planIdle(): void {
        this.stopIdle();
        this.idleTimer = setTimeout(() => {
            // Background agents would die with the process; close only once they are done
            if (this.background.size > 0) this.planIdle();
            else if (!this.active) this.close();
        }, IDLE_MINUTES * 60_000);
    }

    private stopIdle(): void {
        if (this.idleTimer) clearTimeout(this.idleTimer);
        this.idleTimer = null;
    }
}


/** The note in front of a message that tells a Claude bot what changed in its prompt since the conversation's record. */
export function promptChangeText(change: PromptChange): string {
    const parts: string[] = [];
    if (change.title !== undefined) parts.push(t('prompt.renamed', { title: change.title }));
    if (change.thrifty !== undefined) parts.push(change.thrifty ? `${t('prompt.thriftyOn')}\n\n${t('persona.thrifty')}` : t('prompt.thriftyOff'));
    if (change.blocks.length) parts.push([t('prompt.instructionsChanged'), ...change.blocks].join('\n\n'));
    else if (change.gone) parts.push(t('prompt.instructionsRemoved'));
    if (change.facts.length) parts.push([t('prompt.knowledgeAdded'), ...change.facts].join('\n'));
    return parts.join('\n\n');
}

/**
 * What a Claude process signs in with, said in the prompt: asked about a sign-out, a bot named the cause wrongly by
 * guessing (2026-12-10). With the folder of the machine's sign-in where it is the machine's own.
 */
export function signInLine(auth: AuthMode | 'langdock'): string {
    if (auth === 'langdock') return t('persona.authLangdock');
    if (auth === 'apikey') return t('persona.authKey');
    if (engineHome('claude')) return t('persona.authOwn');
    return t('persona.authSubscription', { dir: claudeConfigDir().replace(/\\/g, '/') });
}

/**
 * The part of the system prompt with the bot's persona, its tools and knowledge, in the language chosen in the app;
 * the bot is told to answer in that language. With the explain mode on, a paragraph asks for plain-language notes
 * before and after every change.
 */
export function persona(bot: Bot, knowledge: string, engine: Engine = 'claude', vault: string[] = [], where = '', browser = false): string {
    const org = orgLine(bot.id);
    const lines = [
        t('persona.intro', { name: bot.name, role: roleLine(bot) ? ` (${roleLine(bot)})` : '', folder: bot.folder }),
        ...(where ? [where] : []),
        t('persona.language'),
        t('persona.style'),
        engine === 'cursor'
            ? t('persona.decisionCursor')
            : engine === 'copilot' || engine === 'antigravity' || engine === 'opencode' || engine === 'hermes' || engine === 'qwen' || engine === 'goose' || engine === 'langdock' || engine === 'endpoint'
                ? t('persona.decisionText')
                : t('persona.decisionAsk'),
        engine === 'codex' ? t('persona.toolsCodex') : t('persona.toolsServer'),
        t('persona.toolsMore'),
        t('persona.history'),
        // the bot's place in the user's team map: whom it leads, who leads it (org-chart.ts)
        ...(org ? ['', org] : []),
        // Off: not one character more, the prompt is as it always was
        ...(explainMode() ? ['', t('persona.explain')] : []),
        '',
        t('persona.knowledge'),
        // Claude keeps corrections in its own memory (MEMORY.md); the other engines have only this
        ...(engine === 'claude' ? [] : [t('persona.knowledgeNoMemory')]),
    ];
    if (bot.contact) lines.push('', t('persona.handover', { name: personName(bot.contact) }));
    // the marks of the task list the app's board reads, so a bot writes "begun" the way the board knows (2026-12-06)
    const tasks = bot.folder ? findTasksFile(bot.folder) : null;
    if (tasks) lines.push('', t('persona.tasksFile', { file: tasks }));
    // its routines stand in the folder's routines.md too (routines-file.ts, 2026-12-10)
    if (bot.folder && fs.existsSync(`${bot.folder}/routines.md`)) lines.push('', t('persona.routinesFile', { file: 'routines.md' }));
    // its plans stand in the tab "Tasks" too, open until their top says done (2026-12-10); also before the first plan,
    // so the bot names the path of the plan it writes (the app links it to the file)
    if (bot.folder) lines.push('', t('persona.plans'));
    // OpenFolk's recommended ways of working, each switched off in Setup (wish of the user, 2026-12-12); the one about
    // the task list only where there is one
    const recommended = openfolkRules().filter((r) => r !== 'tasksCrossTick' || tasks);
    if (recommended.length) lines.push('', t('persona.openfolkRules'), ...recommended.map((r) => `- ${t(`persona.rule.${r}`)}`));
    if (vault.length) lines.push('', t('persona.vault', { names: vault.join(', ') }));
    // the bot's own browser, which the user sees in the app (bot-browser.ts); Claude sessions only
    if (browser) lines.push('', t('persona.browser'));
    // the user's own Chrome on its machine (user-chrome.ts), every engine: the tools named user-chrome
    if (bot.userChrome) lines.push('', t('persona.userChrome'));
    // branches by the user's buttons (git.ts branchAction); the bot only commits on the branch that is checked out
    if (bot.branches) lines.push('', t('persona.branches'));
    // fenced into its folder (folder-only.ts): said up front, so it does not try one path after another
    const limits = bot.ownFolderOnly ? null : accountFolders();
    if (bot.ownFolderOnly) lines.push('', t('persona.ownFolderOnly'));
    else if (limits) lines.push('', t('persona.accountFolders', { folders: limits.join(', ') }));
    // the user's documents, for a bot with a right to them (documents.ts)
    const documents = documentsPrompt(bot);
    if (documents) lines.push('', documents);
    if (bot.cloudAgent) {
        // the skills the prompt names are put back where they are missing (a moved folder, another machine; 2026-12-10)
        if (bot.folder && fs.existsSync(bot.folder)) ensureHostingSkills(bot.folder);
        lines.push('', t('persona.cloudAgent', { skills: `${bot.folder.replace(/[\\/]+$/, '')}/.claude/skills` }));
    }
    if (bot.package) {
        const p = packagePromptLines(bot.folder, engine);
        if (p.agentsMd) lines.push('', t('persona.packageAgentsMd'));
        if (p.skills.length) lines.push('', t('persona.packageSkills'), ...p.skills.map((s) => `- ${s.name}${s.description ? `: ${s.description}` : ''} (${s.file})`));
    }
    // the user's RULES.md of the folder and those above it, before the bot's own instructions (rules.ts)
    lines.push('', rulesPrompt(bot.folder));
    if (bot.tone.trim()) lines.push('', bot.tone.trim());
    if (knowledge.trim()) lines.push('', knowledge.trim());
    return lines.join('\n');
}

function displayName(name: string): string {
    return name.startsWith('mcp__') ? name.split('__').slice(1).join(' › ') : name;
}

/** Characters of text (without blanks) a bot writes before a question for it to count as explained. */
const ASK_TEXT_MIN = 20;

/**
 * Questions without text sent back in a row before one goes through anyway, so a bot never loops on it. Once was not
 * enough: bots wrote the explanation into their thinking, which the user does not see, and asked again (2026-12-20).
 */
const ASK_REFUSALS = 2;

/** Longer thinking is a train of thought, not an explanation for the user: then the question goes back as before. */
const ASK_THINKING_MAX = 3000;

/**
 * Whether a question may go out (Session.askNeedsText): `text` is the turn's answer so far, `mark` its length at the
 * last question let through, `refused` how many were sent back since, `thinking` the bot's thinking since then. Gives
 * the new mark and count, the message for the bot when the question goes back, and `promote`: text to put into the
 * chat above the card. Bots wrote their explanation into their thinking again and again, and after two refusals
 * asked in plain text, claiming the card would not open (2026-12-21); that explanation is now shown instead.
 */
export function askGate(text: string, mark: number, refused: number, thinking = ''): { message: string | null; mark: number; refused: number; promote?: string } {
    const from = text.length < mark ? 0 : mark;
    const said = text.slice(from).replace(/\s+/g, '').length >= ASK_TEXT_MIN;
    if (said || refused >= ASK_REFUSALS) return { message: null, mark: text.length, refused: 0 };
    const thought = thinking.replace(/\s+/g, '').length;
    if (thought >= ASK_TEXT_MIN && thinking.length <= ASK_THINKING_MAX) return { message: null, mark: text.length, refused: 0, promote: thinking.trim() };
    return {
        message: `Not shown to the user: you wrote no text before this question, and the card alone does not explain it.${refused ? ' Your thinking is not shown to the user either: what you put there is not in the chat.' : ''} First write a normal reply text in the chat (not in your thinking), in a few sentences: what you found and what the question is about; show there what it refers to (a draft, a post or a plan the question mentions: its full text, not only a file path). Only after that text, ask the same question again.`,
        mark: from,
        refused: refused + 1,
    };
}

function shorten(s: string, max = 90): string {
    const line = s.replace(/\s+/g, ' ').trim();
    return line.length > max ? line.slice(0, max - 1) + '…' : line;
}

/**
 * The context window of the session's model from the result's `modelUsage`, which also lists the models of subagents
 * and auxiliary calls: the main loop's model is the one with the most input, as the counts add up over the query.
 */
export function contextWindow(usage: Record<string, ModelUsage> | undefined): number {
    let best: ModelUsage | undefined;
    const input = (u: ModelUsage) => u.inputTokens + u.cacheReadInputTokens + u.cacheCreationInputTokens;
    for (const u of Object.values(usage ?? {})) if (u.contextWindow > 0 && (!best || input(u) > input(best))) best = u;
    return best?.contextWindow ?? 0;
}

/** Whether the engine gets a slash command: what it reads first starts with "/name". */
function commandTurn(turn: Turn): boolean {
    const first = typeof turn.content === 'string' ? turn.content : turn.content[0]?.text;
    return typeof first === 'string' && isCommand(first);
}

function resultText(content: unknown): string {
    let text = '';
    if (typeof content === 'string') text = content;
    else if (Array.isArray(content)) {
        text = content.map((c: Record<string, unknown>) => (c.type === 'text' ? String(c.text) : c.type === 'image' ? '[Image]' : '')).join('\n');
    }
    return text.length > MAX_RESULT ? text.slice(0, MAX_RESULT) + '\n…' : text;
}

export function toolSummary(name: string, input: unknown): string {
    const i = (input ?? {}) as Record<string, unknown>;
    const s = (k: string) => (typeof i[k] === 'string' ? (i[k] as string) : '');
    switch (name) {
        case 'Read': case 'Write': case 'Edit': case 'MultiEdit': case 'NotebookEdit':
            return shorten(s('file_path') || s('notebook_path'));
        case 'Bash': case 'PowerShell':
            return shorten(s('description') || s('command'));
        case 'Grep': case 'Glob':
            return shorten(s('pattern') + (s('path') ? ` in ${s('path')}` : ''));
        case 'WebFetch': case 'WebSearch':
            return shorten(s('url') || s('query'));
        case 'Agent': case 'Task':
            return shorten(s('description') || s('prompt'));
        case 'TodoWrite':
            return t('tools.todoUpdated');
        case 'TaskCreate':
            return shorten(s('subject'));
        case 'TaskUpdate':
            return shorten([`#${s('taskId')}`, s('status'), s('subject')].filter(Boolean).join(' · '));
        case 'Skill':
            return shorten(s('skill') || s('command'));
        case 'AskUserQuestion':
            return t('tools.questionToYou');
        case 'mcp__openfolk__message_bot':
            return shorten(t('tools.toBot', { bot: s('bot') || s('conversation'), text: s('text') }));
        case 'mcp__openfolk__make_image':
            return shorten(s('prompt'));
        case 'mcp__openfolk__send_file': case 'mcp__openfolk__set_avatar':
            return shorten(s('path'));
        case 'mcp__openfolk__remember_note':
            return shorten(s('note'));
        case 'mcp__openfolk__remember_fact':
            return shorten(`${s('scope') && s('scope') !== 'bot' ? `[${s('scope')}] ` : ''}${s('name')}: ${s('description') || s('text')}`);
        case 'mcp__openfolk__read_knowledge': case 'mcp__openfolk__forget_fact':
            return shorten(s('name') || t('tools.overview'));
        case 'mcp__openfolk__search_history':
            return shorten(`${s('query')}${s('chat') ? ` · ${s('chat')}` : ''}${s('since') ? ` · ${s('since')}` : ''}`);
        case 'mcp__openfolk__read_history':
            return shorten(s('chat'));
        case 'mcp__openfolk__hand_over':
            return shorten(s('summary'));
        case 'mcp__openfolk__set_routine':
            return shorten(s('name'));
        // the value stays out of every summary; after the call the vault's redaction covers it anyway
        case 'mcp__openfolk__vault_store':
            return shorten(s('name'));
        case 'mcp__openfolk__send_result':
        case 'mcp__openfolk__ask_user':
            return shorten(s('title'));
        case 'mcp__openfolk__ask_user_withdraw':
            return shorten(`${s('card')}${Array.isArray(i.items) && i.items.length ? `: ${(i.items as unknown[]).join(', ')}` : ''}`);
        case 'mcp__openfolk__vault_add': {
            const env = i.from_env as { file?: string; key?: string } | undefined;
            return shorten(`${s('name')}${env ? ` ← ${env.file ?? ''} ${env.key ?? ''}` : s('from_file') ? ` ← ${s('from_file')}` : i.value === undefined ? ` (${t('tools.vaultPrepare')})` : ''}`);
        }
        case 'mcp__openfolk__set_folder':
            return shorten(`${s('folder') || '–'}: ${Array.isArray(i.chats) ? (i.chats as unknown[]).join(', ') : ''}`);
        default:
            return shorten(JSON.stringify(i));
    }
}

/** The levels Claude takes; Codex's 'none' and 'minimal' are none of them. */
function claudeEffort(e: EffortLevel | undefined): 'low' | 'medium' | 'high' | 'xhigh' | 'max' | undefined {
    return e === 'low' || e === 'medium' || e === 'high' || e === 'xhigh' || e === 'max' ? e : undefined;
}
