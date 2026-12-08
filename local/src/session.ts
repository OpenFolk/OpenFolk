import { addUsage } from './usage.ts';
import { orgLine } from './org-chart.ts';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import {
    query,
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
import { accountAuth, claudeEnv, claudeSettings, engineAvailable } from './engine-home.ts';
import { DEMO_MODEL, isDemoAccount } from './demo-limits.ts';
import { readSessionId, roleLine, setSessionId } from './bots.ts';
import { ACP_AGENTS, AcpRun, acpModels, type AcpAgent } from './acp.ts';
import type { StdioMcp } from './browser-automation.ts';
import { claudeInstructions, CodexRun, codexBinary, codexModels, type CodexLimits, type EngineStart, type EngineTool, type EngineTarget } from './codex.ts';
import { t } from './i18n.ts';
import { knowledgeIndex } from './knowledge.ts';
import { ensureClaudeBridge } from './claude-md.ts';
import { packagePromptLines } from './package-source.ts';
import { personName } from './people.ts';
import { keyTurnCost } from './key-fallback.ts';
import { readMachineJson, writeMachineJson } from './store.ts';
import { engineEnabled } from './machine-settings.ts';
import { foreignMcp, guardrailWrite, needsApproval, rulesWrite, secretRead } from './policy.ts';
import { transcriptStoreError, transcriptPath } from './vscode.ts';
import { explainMode } from './settings.ts';
import { vaultEnv, vaultNames } from './vault.ts';
import { missionTempEnv } from './missions.ts';
import { carryOverText, clearMoved, movedFrom } from './carry-over.ts';
import { readVisible } from './history.ts';
import { senderName } from './history-tools.ts';
import { factOfPath, recordUse } from './knowledge-use.ts';
import { rulesPrompt } from './rules.ts';
import { hardRuleCheck } from './rules-hard.ts';
import { findTasksFile } from './tasks-file.ts';
import {
    ENGINE_NAMES, OTHER_ENGINES, engineModelId, engineOf, isGroup, type Attachment, type Bot, type BotState, type Engine, type EngineStatus, type EngineStatuses, type LiveTurn, type ModelInfo, type ModelWindow, type Usage, type UsageWindow,
    type Conversation, type JobOrigin, type ToolCall, type TurnUsage,
} from '../../shared/protocol.ts';

/** Engine of a stored session id: other engines carry their prefix ('codex:…', 'cursor:…'), Claude sessions none. */
function engineOfSession(id: string): Engine {
    return OTHER_ENGINES.find((m) => id.startsWith(`${m}:`)) ?? 'claude';
}

/** After this many minutes without a message the CLI process is stopped; the next message continues via `resume`. */
const IDLE_MINUTES = 15;
const MAX_RESULT = 4000;

/** The cost total the CLI last reported per session, a file of this machine (the transcripts are too). */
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
    onDone?: (e: TurnResult) => void;
}

export interface TurnResult {
    text: string;
    tools: ToolCall[];
    attachments: Attachment[];
    durationMs: number;
    /** 0 = the engine said nothing; a figure only from the engine itself. */
    costUsd: number;
    /** Tokens of the turn from the engine; missing when it reports none. */
    usage?: TurnUsage;
    /** The turn ran on the Claude subscription: costUsd is at API prices, not billed. */
    subscription?: boolean;
    error?: string;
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
    background(s: BotSession, tasks: { id: string; description: string }[]): void;
    /** New context size of the session (0 after "New session"); `max`: the model's context window, if known. */
    context(s: BotSession, tokens: number, max?: number): void;
    /** The bot starts with the job (not for turns the CLI starts by itself). */
    started(s: BotSession, turn: Turn): void;
    /** A message of the user went into the running turn (BotSession.fold) instead of the queue. */
    folded(s: BotSession, turn: Turn): void;
    /** Waiting jobs were discarded, the bot no longer gets them (abort, new session, sign-in error). */
    discarded(s: BotSession, turns: Turn[]): void;
    delta(s: BotSession, turn: Turn, text: string): void;
    tool(s: BotSession, turn: Turn, call: ToolCall): void;
    toolResult(s: BotSession, turn: Turn, call: ToolCall): void;
    done(s: BotSession, turn: Turn, e: TurnResult): void;
    state(s: BotSession, state: BotState, detail?: string): void;
    error(s: BotSession, turn: Turn | null, message: string): void;
    account(s: BotSession, info: AccountInfo): void;
    usage(info: RateLimitInfo): void;
    approval(s: BotSession, turn: Turn, tool: string, input: Record<string, unknown>, signal: AbortSignal, suggestions?: PermissionUpdate[]): Promise<PermissionResult>;
    tools(s: BotSession): McpServerConfig;
    /** The same tools for the other engines (Codex: dynamic tools, ACP: MCP over HTTP). */
    engineTools(s: BotSession): EngineTool[];
    codexLimits(l: CodexLimits): void;
    /** Claude's guess at the user's next message after a turn the user started in `chatId`. */
    suggestion?(s: BotSession, chatId: string, text: string): void;
}

/**
 * Models the CLIs offer, including what is behind 'default', and per engine whether it can run on this machine (the
 * setup checklist shows the engines that still need a sign-in). Starts the CLIs without a message (no tokens) and
 * stops them again. Engines switched off in the machine settings are not started and missing from both.
 */
export async function queryModels(): Promise<{ models: ModelInfo[]; engines: EngineStatuses }> {
    const on = (engine: Engine, status: () => Promise<EngineModels>) => (engineEnabled(engine) ? status() : Promise.resolve(null));
    const results = await Promise.all([
        on('claude', claudeModels),
        on('codex', codexStatus),
        // Engines another account cannot have a login of its own for are not even started for it (engine-home.ts)
        ...Object.values(ACP_AGENTS).map((a) => on(a.engine, () => (engineAvailable(a.engine) ? acpStatus(a) : Promise.resolve<EngineModels>({ engine: a.engine, models: [], status: 'missing' })))),
    ]);
    const all = results.filter((e): e is EngineModels => e !== null);
    return { models: all.flatMap((e) => e.models), engines: Object.fromEntries(all.map((e) => [e.engine, e.status])) };
}

type EngineModels = { engine: Engine; models: ModelInfo[]; status: EngineStatus };

/** Claude's models and whether the CLI is signed in: the subscription login, or the API key in the machine settings. */
export async function claudeModels(): Promise<EngineModels> {
    // A prompt that never arrives: the query only has to start the CLI so it reports its models
    // eslint-disable-next-line require-yield
    async function* noMessage(): AsyncGenerator<SDKUserMessage> {
        await new Promise<never>(() => undefined);
    }
    const q = query({ prompt: noMessage(), options: { settingSources: [], env: claudeEnv(), settings: claudeSettings() } });
    try {
        const [list, account] = await Promise.all([q.supportedModels(), q.accountInfo().catch(() => null)]);
        const signedIn = claudeSignedIn(accountAuth(), account);
        const models = list.map((m) => ({ value: m.value, resolvedModel: m.resolvedModel ?? m.value, displayName: m.displayName }));
        return { engine: 'claude', models, status: signedIn ? 'ready' : 'sign_in' };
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

/** Without installation or login the engine is simply missing from the model list. */
async function codexStatus(): Promise<EngineModels> {
    try {
        codexBinary();
    } catch {
        return { engine: 'codex', models: [], status: 'missing' };
    }
    try {
        const models = await codexModels();
        return { engine: 'codex', models, status: models.length ? 'ready' : 'sign_in' };
    } catch (e) {
        console.log(`codex-models: ${(e as Error).message}`);
        return { engine: 'codex', models: [], status: 'missing' };
    }
}

async function acpStatus(a: AcpAgent): Promise<EngineModels> {
    try {
        a.command();
    } catch {
        return { engine: a.engine, models: [], status: 'missing' };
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
    return { id: randomUUID(), chain: [], hop: 0, ...part };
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
    private tools: ToolCall[] = [];
    private toolStart = new Map<string, number>();
    private attachments: Attachment[] = [];
    private turnStart = 0;
    /** Tokens and cost the engine reported during the running turn. */
    private turnUsage: TurnUsage | undefined;
    private initReceived = false;
    /** The running CLI process continued a saved session (turnCost). */
    private resumed = false;
    private retried = false;
    /** The model the running CLI process was started with or last switched to (undefined = its default). */
    private processModel: string | undefined;
    /** The sign-in the running CLI process was started with ('both' in the settings switches between processes). */
    private auth: AuthMode = 'subscription';
    private keyRetried = false;
    /** The API refused the turn's sign-in (an expired OAuth session looks signed in at the start). */
    private signInFailed = false;
    private idleTimer: NodeJS.Timeout | null = null;
    private reloadNeeded = false;
    /** Running background tasks of the CLI (subagents, shells); they end with the process. */
    private background = new Map<string, string>();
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
    bot: Bot;
    private hooks: SessionHooks;
    readonly key: string;
    /** The conversation's title as the bot was last told it (system prompt or a rename note). */
    private toldTitle: string | undefined;
    constructor(bot: Bot, hooks: SessionHooks, key: string = bot.id) {
        this.bot = bot;
        this.hooks = hooks;
        this.key = key;
    }

    get currentTurn(): Turn | null {
        return this.active;
    }

    private get sessionId(): string | undefined {
        return this.key === this.bot.id ? this.bot.sessionId : readSessionId(this.key);
    }

    private set sessionId(id: string | undefined) {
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

    /** Running answer for browsers that open the chat right now. */
    live(chatId: string): LiveTurn | null {
        if (!this.active || this.active.chatId !== chatId) return null;
        return { botId: this.bot.id, text: this.answerText, tools: [...this.tools] };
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
        this.setContext(0, 0);
        this.setState('idle', t('session.newSession'));
    }

    /** Takes back a restart: the previous session goes on, as long as no new one has started. False if too late. */
    restore(id: string, tokens: number, max?: number): boolean {
        if (this.active || this.pending.length || this.sessionId) return false;
        this.close();
        this.sessionId = id;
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
        const notes = [this.renamedNote(), explainMode() ? t('prompt.explain') : ''].filter(Boolean).join('\n\n');
        if (notes) turn.content = typeof turn.content === 'string' ? `${notes}\n\n${turn.content}` : [{ type: 'text', text: notes }, ...turn.content];
        const engine = this.engine;
        if (!engineAvailable(engine)) {
            this.finishTurn({ error: t('engine.notForAccount', { name: ENGINE_NAMES[engine] }) });
            return;
        }
        const carried = this.carryOver(turn, engine);
        if (carried) turn.content = typeof turn.content === 'string' ? `${carried}

${turn.content}` : [{ type: 'text', text: carried }, ...turn.content];
        if (engine !== 'claude') {
            if (this.running) this.close();
            if (this.otherEngine !== engine) {
                this.other?.close();
                this.other = engine === 'codex' ? new CodexRun(this.engineTarget(engine)) : new AcpRun(ACP_AGENTS[engine], this.engineTarget(engine));
                this.otherEngine = engine;
            }
            void this.other!.send(turn.content, this.engineStart(engine));
            return;
        }
        if (this.other?.running) this.other.close();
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

    private beginTurn(turn: Turn, fromCli = false): void {
        this.active = turn;
        this.fromCli = fromCli;
        this.lastChat = turn.chatId;
        this.answerText = '';
        this.tools = [];
        this.toolStart.clear();
        this.attachments = [];
        this.turnStart = Date.now();
        this.turnUsage = undefined;
        this.retried = false;
        this.keyRetried = false;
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
     * title named there is kept: a rename later reaches the bot with its next message (renamedNote). Claude gets the
     * system prompt anew with every start of its process; an ACP agent keeps the instructions of the session's first
     * message, so for the other engines only the first title counts as told.
     */
    private whereLine(engine: Engine): string {
        const c = this.conversation;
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
        const choice = own && engineOf(own) === engineOf(chat) ? own : chat;
        if (engineOf(choice) !== 'claude' || engineEnabled('claude')) return choice;
        return OTHER_ENGINES.find((e) => engineEnabled(e)) ?? choice;
    }

    get engine(): Engine {
        return engineOf(this.modelChoice);
    }

    /**
     * Switch the model in the running process (applies from the next request); without a process it applies at the
     * next start. A change of engine (Claude, Codex, Cursor) stops the process; the next message starts a new session.
     * Returns true if the engine changed.
     */
    async switchModel(): Promise<boolean> {
        const before: Engine | null = this.running ? 'claude' : this.other?.running ? this.otherEngine : this.sessionId ? engineOfSession(this.sessionId) : null;
        if (before && before !== this.engine) {
            this.reload();
            this.setContext(0, 0);
            return true;
        }
        // The other engines get the model with every job
        if (this.engine === 'claude' && this.running) {
            this.processModel = this.model;
            await this.running.setModel(this.model);
        }
        return false;
    }

    private options(): Options {
        const auth = accountAuth();
        this.auth = auth;
        this.processModel = this.model;
        return {
            cwd: this.bot.folder,
            model: this.model,
            resume: this.claudeSessionId,
            // canUseTool decides approvals according to the bot's setting
            permissionMode: 'default',
            canUseTool: async (tool, input, opt) => {
                const turn = this.active;
                if (!turn) return { behavior: 'allow', updatedInput: input };
                return this.hooks.approval(this, turn, tool, input, opt.signal, opt.suggestions);
            },
            // Reads never reach canUseTool, and an allow rule in the user's settings lets a shell command skip it:
            // secrets are refused here (policy.ts)
            hooks: {
                PreToolUse: [{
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
                        const rules = rulesWrite(input.tool_name, tool);
                        return rules ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: rules } } : {};
                    }],
                }, {
                    // The head of the user's RULES.md (rules-hard.ts): reads skip canUseTool and an allow rule lets the
                    // rest skip it; a blocked path is refused here, the rest goes to canUseTool, which shows the card
                    matcher: 'Read|Grep|Glob|LS|NotebookRead|Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell|WebFetch|mcp__.*',
                    hooks: [async (input) => {
                        if (input.hook_event_name !== 'PreToolUse') return {};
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
                        const e = needsApproval(this.bot.approval, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>, this.bot.folder, this.bot.allowedTools);
                        return e.ask ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: e.reason ?? '' } } : {};
                    }],
                }],
            },
            // the browser automation under the names a hand-made entry in the user's settings had, which it replaces
            mcpServers: { 'openfolk': this.hooks.tools(this), ...Object.fromEntries((this.hooks.browserTools?.(this) ?? []).map((m) => [m.name, { type: 'stdio' as const, command: m.command, args: m.args, env: m.env }])) },
            includePartialMessages: true,
            // the predicted next prompt the IDE plugins show; rides on the turn's prompt cache. The option alone is
            // not enough: the CLI's feature flag keeps suggestions off for SDK callers unless the env var below says on
            promptSuggestions: true,
            settingSources: ['user', 'project', 'local'],
            systemPrompt: { type: 'preset', preset: 'claude_code', append: persona(this.bot, knowledgeIndex(this.bot), 'claude', vaultNames(this.bot.id, this.bot.folder), this.whereLine('claude'), Boolean(this.hooks.browserEnv?.(this).PLAYWRIGHT_MCP_CDP_ENDPOINT) || Boolean(this.hooks.browserTools?.(this).length)), snapshot: false },
            // the browser before the vault: an own PLAYWRIGHT_MCP_CDP_ENDPOINT there wins
            env: { ...claudeEnv(auth), CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION: 'true', ...this.hooks.browserEnv?.(this), ...vaultEnv(this.bot.id, this.bot.folder), ...this.hooks.hostingEnv?.(this), ...missionTempEnv(this.bot.id, this.bot.folder) },
            settings: claudeSettings(auth),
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
            threadId: this.otherSessionId(engine),
            instructions: [persona(this.bot, knowledgeIndex(this.bot), engine, vaultNames(this.bot.id, this.bot.folder), this.whereLine(engine), mcp.length > 0), instructions].filter(Boolean).join('\n\n'),
            tools: this.hooks.engineTools(this),
            mcp,
            env: { ...vaultEnv(this.bot.id, this.bot.folder), ...this.hooks.hostingEnv?.(this), ...missionTempEnv(this.bot.id, this.bot.folder) },
        };
    }

    private engineTarget(engine: Engine): EngineTarget {
        return {
            threadId: (id) => {
                if (this.sessionId !== `${engine}:${id}`) this.sessionId = `${engine}:${id}`;
            },
            account: (k) => this.hooks.account(this, { subscription: k.plan, model: k.model, version: k.version, apiKeySource: 'none', engine }),
            limits: (l) => this.hooks.codexLimits(l),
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
            },
            usage: (u) => { this.turnUsage = addUsage(this.turnUsage, u); },
            context: (tokens, max) => this.setContext(tokens, max),
            done: (error) => this.finishTurn({ error }),
            approval: (tool, input, signal, suggestions) => {
                const turn = this.active;
                if (!turn) return Promise.resolve({ behavior: 'allow', updatedInput: input });
                return this.hooks.approval(this, turn, tool, input, signal, suggestions);
            },
        };
    }

    private start(): void {
        this.initReceived = false;
        this.newInput();
    }

    private newInput(): void {
        this.resumed = Boolean(this.claudeSessionId);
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

    private finishTurn(extra: { error?: string; costUsd?: number; resultText?: string }): void {
        const turn = this.active;
        if (!turn) return;
        // after a stop the CLI's error (error_during_execution, process end) is only its consequence
        const stopped = this.stopped && !!extra.error;
        this.stopped = false;
        const result: TurnResult = {
            text: this.answerText || extra.resultText || '',
            tools: this.tools,
            attachments: this.attachments,
            durationMs: Date.now() - this.turnStart,
            costUsd: extra.costUsd ?? this.turnUsage?.costUsd ?? 0,
            ...(this.turnUsage ? { usage: this.turnUsage } : {}),
            ...(this.engine === 'claude' && this.auth === 'subscription' ? { subscription: true } : {}),
            error: stopped ? t('session.stoppedByUser') : extra.error,
            stopped: stopped || undefined,
        };
        this.active = null;
        this.ended = turn;
        this.folded = [];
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
                } else if (m.subtype === 'init' && !this.initReceived) {
                    this.initReceived = true;
                    if (m.session_id !== this.sessionId) this.sessionId = m.session_id;
                    let subscription: string | null = null;
                    try {
                        const account = (await q.accountInfo()) as { subscriptionType?: string };
                        subscription = account.subscriptionType ?? null;
                    } catch {
                        // account info is display only
                    }
                    this.hooks.account(this, { subscription, model: m.model, version: m.claude_code_version, apiKeySource: m.apiKeySource });
                    void this.reportModelWindows(q);
                    const wrong = checkSignIn(this.auth, m.apiKeySource);
                    if (wrong) {
                        this.hooks.error(this, turn, wrong);
                        this.discardQueue();
                        this.close();
                        this.finishTurn({ error: this.auth === 'subscription' ? t('session.noSubscriptionLogin') : t('session.apiKeyInactive') });
                    }
                } else if (m.subtype === 'api_retry') {
                    const rejected = keyRejected(this.auth, m.error_status, m.error);
                    if (rejected) {
                        this.hooks.error(this, turn, rejected);
                        this.discardQueue();
                        this.close();
                        this.finishTurn({ error: t('session.apiKeyRejected') });
                    }
                }
                break;

            case 'rate_limit_event':
                this.hooks.usage(m.rate_limit_info as RateLimitInfo);
                break;

            case 'stream_event':
                if (!turn || m.parent_tool_use_id) break; // do not pass on text of subagents
                if (m.event.type === 'content_block_delta' && m.event.delta.type === 'text_delta') {
                    this.answerText += m.event.delta.text;
                    this.hooks.delta(this, turn, m.event.delta.text);
                } else if (m.event.type === 'content_block_start' && m.event.content_block.type === 'text' && this.answerText && !this.answerText.endsWith('\n')) {
                    // new text block after a tool: insert a paragraph
                    this.answerText += '\n\n';
                    this.hooks.delta(this, turn, '\n\n');
                }
                break;

            case 'assistant':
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
                    if (block.type === 'tool_use') {
                        const call: ToolCall = { id: block.id, name: block.name, summary: toolSummary(block.name, block.input) };
                        this.tools.push(call);
                        this.toolStart.set(block.id, Date.now());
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
                    call.durationMs = Date.now() - (this.toolStart.get(call.id) ?? Date.now());
                    this.hooks.toolResult(this, turn, call);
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
                if (error && this.retryOnKey()) break;
                if (this.signInFailed) {
                    this.answerText = '';
                    this.finishTurn({ error: t(this.auth === 'apikey' ? 'session.keySignInFailed' : 'session.signInExpired', { machine: config.machine.toUpperCase() }), costUsd: turnCost(m.session_id, m.total_cost_usd, this.resumed) });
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

    /** Slash commands of the running Claude process (with the MCP servers' prompts); null without one. */
    commands(): Promise<SlashCommand[]> | null {
        return this.running ? this.running.supportedCommands() : null;
    }

    /** Running background tasks (subagents, shells), for the display and the restart protection. */
    get backgroundTasks(): { id: string; description: string }[] {
        return [...this.background].map(([id, description]) => ({ id, description }));
    }

    private setBackground(fresh: Map<string, string>): void {
        const same = fresh.size === this.background.size && [...fresh].every(([id, b]) => this.background.get(id) === b);
        this.background = fresh;
        if (!same) this.hooks.background(this, this.backgroundTasks);
    }

    /** Context size of the last model request: input plus cache read and newly written cache. */
    private contextFrom(u: { input_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | undefined): void {
        if (!u) return;
        const tokens = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
        if (tokens > 0) this.setContext(tokens);
    }

    /** 0 tokens clears the window as well (new session, other engine); a missing `max` keeps the known one. */
    private setContext(tokens: number, max = tokens ? this.contextMax : 0): void {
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
            : engine === 'copilot' || engine === 'antigravity' || engine === 'opencode' || engine === 'hermes'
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
    if (vault.length) lines.push('', t('persona.vault', { names: vault.join(', ') }));
    // the bot's own browser, which the user sees in the app (bot-browser.ts); Claude sessions only
    if (browser) lines.push('', t('persona.browser'));
    if (bot.cloudAgent) lines.push('', t('persona.cloudAgent', { skills: `${bot.folder.replace(/[\\/]+$/, '')}/.claude/skills` }));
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
        case 'Skill':
            return shorten(s('skill') || s('command'));
        case 'AskUserQuestion':
            return t('tools.questionToYou');
        case 'mcp__openfolk__message_bot':
            return shorten(t('tools.toBot', { bot: s('bot') || s('conversation'), text: s('text') }));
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
