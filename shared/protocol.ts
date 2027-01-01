// Messages between web app, relay and local backend.
// Every frame is a JSON object with a `type` field (peer data between backends: `kind`).
//
// A chat is a bot's main chat (chatId = bot id), a further conversation with a bot
// (chatId = bot id + '~' + conversation id) or a group chat (chatId = 'g:' + group id).
// Every conversation has its own session; a bot answering in a group uses the session of
// its main chat.

/**
 * Version of these messages. Raise it with every change that the other side cannot ignore (a new required field, a
 * changed meaning); a new optional field or frame type is no such change. Backends report it in "backend_status",
 * the web app carries its own copy (PROTOCOL_VERSION in webapp/js/core.js, kept equal by a test) and compares, because
 * the mobile apps update through the stores at their own pace.
 */
export const PROTOCOL_VERSION = 2;
/**
 * Oldest web app or app this backend still serves; raise it when it drops support for an old frame. 2: encrypted
 * frames carry a ReplayGuard, without it the backend drops them.
 */
export const MIN_CLIENT_PROTOCOL = 2;

/** UI and bot language; the backends follow the language chosen in the web app. */
export type Language = 'en' | 'de';
export const LANGUAGES: readonly Language[] = ['en', 'de'];

/**
 * Claude models ('default', alias or full id) or another engine: '<engine>' = its default,
 * '<engine>:<model id>' = a specific model (e.g. 'codex', 'cursor:gpt-6').
 */
export type ModelChoice = 'default' | 'opus' | 'sonnet' | 'haiku' | 'codex' | 'cursor' | 'copilot' | 'antigravity' | 'opencode' | 'hermes' | 'qwen' | 'goose' | 'langdock' | 'endpoint' | string;

/**
 * What a session runs on: Claude Code, OpenAI Codex (app-server), Cursor, GitHub Copilot, Google Antigravity, OpenCode or
 * Hermes Agent, Qwen Code or Goose (all ACP), or Langdock: the models of a Langdock workspace through its API, Claude models on Claude Code,
 * the others on OpenCode (runtimeOf), or an OpenAI-compatible endpoint of the user's own, on OpenCode.
 */
export type Engine = 'claude' | 'codex' | 'cursor' | 'copilot' | 'antigravity' | 'opencode' | 'hermes' | 'qwen' | 'goose' | 'langdock' | 'endpoint';

/** Engines besides Claude, in display order. */
export const OTHER_ENGINES = ['codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'qwen', 'goose', 'langdock', 'endpoint'] as const;

export const ENGINE_NAMES: Record<Engine, string> = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', copilot: 'Copilot', antigravity: 'Antigravity', opencode: 'OpenCode', hermes: 'Hermes', qwen: 'Qwen Code', goose: 'Goose', langdock: 'Langdock', endpoint: 'Endpoint' };

/** A git host the bots of a machine push to, without credentials there (setup_status). */
export interface PushGap {
    host: string;
    /** Ids of the bots on that machine whose folder is a repository on this host */
    bots: string[];
}

/**
 * A relay booked from the app (setup_status): waiting for the payment in the shop's checkout (`checkoutUrl` opens it
 * again), paid and waiting for the relay, claiming it, or ended without one (`message` says why).
 */
export interface RelayOrderView {
    state: 'pending' | 'paid' | 'claiming' | 'expired' | 'failed';
    checkoutUrl?: string;
    message?: string;
}

/** Whether an engine can run on a machine: ready, installed but not signed in, or not installed. */
/** `fetching`: OpenCode is being downloaded to the machine (local/src/engine-install.ts); a web app from before shows it as not checked yet. */
export type EngineStatus = 'ready' | 'sign_in' | 'missing' | 'fetching';
export type EngineStatuses = Partial<Record<Engine, EngineStatus>>;
/** Engines whose sign-in the web app can start (device code: a link and a code, no terminal). */
export const DEVICE_LOGIN_ENGINES = ['codex', 'copilot'] as const;
export type DeviceLoginEngine = typeof DEVICE_LOGIN_ENGINES[number];

/** The file manager of a machine that shows a file of a bot's folder (wish of the user, 2026-12-16). */
export type RevealTarget = 'explorer' | 'finder' | 'files';

/** Where a chat's session can be handed over to on its machine: an IDE window, a terminal or the Claude Desktop app. */
export const HANDOVER_TARGETS = ['ide', 'terminal', 'desktop'] as const;
export type HandoverTarget = typeof HANDOVER_TARGETS[number];
/**
 * IDEs that run Claude Code's extension and take a session by URI (`<scheme>://anthropic.claude-code/open`); the
 * machine setting `handoverIdeApp` picks one, the command lines for them live in local/src/handover.ts. The list is
 * fixed on purpose: a paired device chooses among them and never writes a command of its own.
 */
export const HANDOVER_IDES = ['vscode', 'cursor', 'windsurf', 'vscode-insiders', 'vscodium'] as const;
export type HandoverIde = typeof HANDOVER_IDES[number];
export const HANDOVER_IDE_NAMES: Record<HandoverIde, string> = {
    vscode: 'VS Code', cursor: 'Cursor', windsurf: 'Windsurf', 'vscode-insiders': 'VS Code Insiders', vscodium: 'VSCodium',
};

export function engineOf(model: string | undefined): Engine {
    return OTHER_ENGINES.find((e) => model === e || model?.startsWith(`${e}:`)) ?? 'claude';
}

/** Model id for another engine ('cursor:gpt-x' → 'gpt-x'); undefined = its default (or Claude). */
export function engineModelId(model: string | undefined): string | undefined {
    const engine = engineOf(model);
    return engine !== 'claude' && model?.startsWith(`${engine}:`) ? model.slice(engine.length + 1) : undefined;
}

/** A Langdock model that runs on Claude Code (Anthropic's Messages API); the others run on OpenCode. */
export function langdockOnClaude(model: string | undefined): boolean {
    return engineOf(model) === 'langdock' && /^(anthropic\/)?claude/i.test(engineModelId(model) ?? '');
}

/**
 * The runtime a model runs on: its engine, except a Langdock model of Anthropic's, which runs on Claude Code (with
 * Langdock's address and key). Sessions of one runtime continue each other; a change of runtime starts a new one.
 */
export function runtimeOf(model: string | undefined): Engine {
    return langdockOnClaude(model) ? 'claude' : engineOf(model);
}

/** Model id for Codex ('codex:gpt-x' → 'gpt-x'); undefined = Codex default. */
export function codexModelId(model: string | undefined): string | undefined {
    return engineOf(model) === 'codex' ? engineModelId(model) : undefined;
}

/** When a bot asks before acting. 'read': never writes or runs commands, refused without asking (a support bot). */
export const APPROVALS = ['never', 'risky', 'write', 'read'] as const;
export type ApprovalPolicy = (typeof APPROVALS)[number];

/** The voice that reads a bot's answers aloud. */
export const BOT_VOICES = ['female', 'male'] as const;
export type BotVoice = (typeof BOT_VOICES)[number];

export interface Bot {
    id: string;
    name: string;
    /** Field of work shown with the name, e.g. "Research" for "Rudolf"; missing for bots saved before it existed. */
    area?: string;
    /** Short role for the list, e.g. "Infrastructure and deployments". */
    role: string;
    /** Working directory of the session, absolute path with /. */
    folder: string;
    model: ModelChoice;
    /** Free-text instructions on tone and way of working; part of the system prompt. */
    tone: string;
    /** Avatar as data URL or empty. */
    avatar: string;
    /** Only in "bots" to a client that keeps the pictures: `avatar` is empty because it has this one already. */
    avatarKept?: true;
    /** Voice for reading aloud; missing = the web app guesses from the name. */
    voice?: BotVoice;
    /** A voice of its own per provider (ids of VOICE_CATALOG); a provider without one reads with `voice`'s kind. */
    voices?: Partial<Record<VoiceProvider, string>>;
    /** Folder of the chat list (a Category id); missing = none. */
    category?: string;
    approval: ApprovalPolicy;
    /** Foreign MCP tools (`mcp__server__tool`, or every tool of a server as `mcp__server__*`) the user allowed for this bot for good: they no longer ask. */
    allowedTools?: string[];
    /**
     * Bots this bot may give jobs with message_bot (and sees in list_bots); missing = all, empty = none. Group chats
     * are not limited by it: their members are what the user chose there.
     */
    canMessage?: string[];
    /** Pinned to the top of the list (synced across machines). */
    favorite?: boolean;
    /** "Do not suggest again": the model a smaller one was declined for; another model of the bot suggests again. */
    modelHintOff?: string;
    /** No push for answers and routines of this chat; approvals still arrive. */
    muted?: boolean;
    /**
     * The machine the bot lives on (e.g. 'workstation'); its folder is a folder there. While that machine sleeps,
     * the bot sleeps. Empty only for bots saved before 0.2, until a machine claims them.
     */
    machine: string;
    /** Always true when `machine` is set; only for apps before 0.2, which let bots move to any machine awake. */
    machineOnly?: boolean;
    /** false: the voice conversation runs in the chat itself on the bot's model; missing = in a fast conversation of its own. */
    talkFast?: boolean;
    /**
     * Works with git branches (wish of the user, 2026-12-12): the branch buttons in "Open changes" (a branch of its own,
     * catch up with the main branch, merge, back, discard), and its shell commands that switch or merge branches ask.
     */
    branches?: boolean;
    /**
     * What the bots working on its jobs ask the user (approvals and questions) shows in its chat as well (wish of a user,
     * 2026-12-31: one place per project). The user answers there; this bot neither sees nor answers the cards.
     */
    gatherAsks?: boolean;
    /**
     * Works in its own folder only (wish of the user, 2026-12-14, e.g. a bot in an Obsidian vault): file tools,
     * searches and paths in shell commands outside the folder are refused in every level (folder-only.ts).
     */
    ownFolderOnly?: boolean;
    /**
     * What it may do in the machine's documents folder (MachineSettings.documentsFolder, documents.ts): read, or write too;
     * missing = nothing, a call into it is refused. Deleting there asks in every level.
     */
    documents?: DocumentsAccess;
    /** The account's cloud agent (hosting.ts): puts things online with the hosting skills; at most one per account. */
    cloudAgent?: boolean;
    /**
     * The website its browser shows when empty: an http(s) address, or a folder or HTML file relative to `folder`;
     * missing = found by itself (a dev server of the folder, a built site; bot-website.ts).
     */
    website?: string;
    /**
     * Its dashboard: an https address the app shows in a frame, the part "Dashboard" of the tab "Tools"
     * (bot-dashboard.ts); missing = none, and no such part.
     */
    dashboard?: string;
    /**
     * Which browser tools it gets (plan 2026-12-10-token-management.md, B2): 'playwright' only Playwright, 'none' none
     * (and no paragraph about them in its prompt); missing = what the machine has set up. Their tool descriptions
     * weigh on every turn; its browser in the app stays either way.
     */
    browserTools?: BotBrowserTools;
    /**
     * Claude only: gets every skill Claude Code finds, also the ones it brings along and the ones synced from the user's
     * claude.ai account. Off when missing (decision of the user, 2026-12-15): then only its own, the ones its page
     * lists (its folder, the folders above, the user's folder, plugins; files.ts ownSkillNames). The list of skills
     * weighs on every turn.
     */
    allSkills?: boolean;
    /**
     * Skills and commands switched off for this bot (wish of the user, 2026-12-19), by the names Claude Code's `skills`
     * option takes (SkillEntry.option): left out of the list its Claude sessions get, without deleting them; shared
     * ones stay for the other bots. Not with allSkills, and not for other engines (they list their whole user folder).
     */
    skillsOff?: string[];
    /**
     * Claude only: the connectors of the claude.ai account (Gmail, Drive, Spotify …) this bot has, by name without
     * Claude Code's "claude.ai " (decision of the user, 2026-12-27). None when missing; they reach it only while the
     * machine setting `claudeAiConnectors` is on too. Set with `bot_connectors` by admins, never with `bot_save`.
     */
    connectors?: string[];
    /**
     * Keeps a browser of its own, with its own sign-ins, on a machine whose bots share one browser
     * (MachineSettings.botBrowserShared): for a bot whose sign-ins no other bot may use. Off when missing.
     */
    ownBrowser?: boolean;
    /**
     * May drive the user's own Chrome on its machine (plan 2026-12-12-browser-extension.md, local/src/user-chrome.ts):
     * gets the tool server "user-chrome", which attaches while remote debugging is on in that Chrome. Off when missing.
     */
    userChrome?: boolean;
    /**
     * The websites it may open in the user's Chrome without a card (host names, a leading "*." for subdomains); missing
     * or empty = every navigation asks. Payment and banking sites stay refused either way (policy.ts).
     */
    userChromeSites?: string[];
    /** Session id of the CLI on this machine (not synced; sessions are per machine). */
    sessionId?: string;
    /** The order of its further chats in the tabs (tab_order), by conversation id; missing = the order they were made in. Shared by every device. */
    tabOrder?: string[];
    /** The main chat is in plan mode (plan_mode): the bot only reads and plans; its plan comes as a card to confirm. Claude only. */
    plan?: boolean;
    /** The main chat's thinking effort (chat_effort); missing = the engine's own. Claude and Codex. */
    effort?: EffortLevel;
    /** The main chat is in thrifty mode (thrifty_mode): rules that spare tokens, and low effort unless one is chosen. Every engine. */
    thrifty?: boolean;
    /** Further conversations besides the main chat, each with its own session. */
    conversations?: Conversation[];
    /**
     * When the main chat was moved into a conversation (main_to_conversation): every machine drops the main chat's
     * entries up to then and keeps those of other machines away that still arrive.
     */
    mainClearedAt?: string;
    /** Account the bot hands a conversation over to (hand_over, person chats); missing = it cannot hand over. */
    contact?: string;
    /**
     * Where the bot lives, in terms another machine can follow: its machine writes it down whenever the folder changes,
     * and a move (bot_move) puts the bot at the same place under the new machine's folder for bots. Missing when the
     * folder lies outside the allowed folders or in a repository without an origin; a move then asks for the folder.
     */
    place?: BotPlace;
    /**
     * Comes from an admin's setup of this account (AccountSetup): the admin changes it, the account cannot change or
     * delete it. The setup's key ('support', 'dev' …).
     */
    managed?: string;
    /** Installed from an agent package (package-install.ts): where from and which version, for the update check. */
    package?: BotPackage;
    createdAt: string;
    updatedAt: string;
}

/** The agent package a bot was installed from. */
export interface BotPackage {
    /** publisher/name of the manifest */
    id: string;
    /** Repository address, without a token */
    source: string;
    /** Tag installed, '' = a branch's head */
    ref: string;
    commit: string;
    installedAt: string;
    /** Publisher as the manifest names it, shown on the bot's page. */
    publisher: { name: string; url?: string };
    homepage?: string;
    license: string;
    /** A newer tag found by the update check, until it is taken over or the package changes. */
    update?: string;
    /**
     * From the marketplace (local/src/market.ts): the machine whose key has the access, and why the bot pauses: access
     * ended, or could not be checked for too long. A paused bot takes no jobs and runs no routines.
     */
    market?: { machine: string; paused?: 'ended' | 'unchecked' };
}

/**
 * What the app shows before an agent package is installed (package_previewed): everything that decides whether to
 * trust it. Texts are the package's own, shown as plain text.
 */
export interface PackagePreview {
    stagingId: string;
    id: string;
    url: string;
    ref: string;
    commit: string;
    tags: string[];
    name: string;
    area?: string;
    role: string;
    tone: string;
    avatar: string;
    homepage?: string;
    publisher: { name: string; url?: string };
    author?: { name: string; url?: string };
    license: string;
    engines: { recommended: Engine; supported: Engine[]; model?: string };
    /** Proposed by the package; the user can only choose a stricter one. */
    approval: ApprovalPolicy;
    /** What the app preselects: the proposal, for a source not of this account at least 'write'. */
    approvalDefault: ApprovalPolicy;
    /** The source is none of the account's own (no bot of it has a folder from the same host and owner). */
    foreign: boolean;
    knowledge: { name: string; description: string; type: KnowledgeType; text: string }[];
    routines: { name: string; cron: string; prompt: string }[];
    secrets: { name: string; title?: string; label?: string; url?: string; help?: string; required: boolean; secret: boolean; /** an entry of this name is in the vault already */ exists?: boolean }[];
    skills: { name: string; description: string; files: string[]; declared: boolean }[];
    mcp: { name: string; summary: string; secrets: string[] }[];
    permissions: { network?: string[]; shell?: boolean; writesOutsideFolder?: boolean };
    /** Files that would act on their own and are put aside at the installation. */
    activeConfig: string[];
    /** npm install hooks found: never run. */
    installScripts: string[];
    setup?: string;
    /** Where it would go on this machine. */
    folder: string;
    /** From the catalog at its checked commit (catalog.ts); missing = a free address, not checked by anyone. */
    curated?: { catalog: string };
}

/** An agent being built in the workshop folder of a machine (local/src/workshop.ts), for the machine's owner. */
export interface WorkshopAgent {
    /** Its folder's name in the workshop. */
    id: string;
    /** `planned`: no folder yet; `review`: waits for the user; `approved`: by the user, for exactly the files there now. */
    stage: 'planned' | 'building' | 'review' | 'approved';
    name: string;
    role: string;
    area?: string;
    avatar?: string;
    license?: string;
    engines?: Engine[];
    skills?: string[];
    setup?: string;
    note?: string;
    steps: { title: string; done: boolean }[];
    /** What the user should try. */
    tests: string[];
    /** What is wrong with the package, and what the secret search found: both keep it from being approved. */
    errors: string[];
    findings: string[];
    /** The user's last note to the building bot. */
    feedback?: { text: string; at: string };
    /** Names the state of the files; an approval counts for this one only. */
    fingerprint?: string;
    approvedAt?: string;
    /** Approved once, changed since. */
    changed?: true;
    updatedAt?: string;
}

/**
 * One agent of the catalog (catalog.ts): a package checked at exactly this tag and commit. The app lists these and
 * installs one through package_preview with `catalogId`; the backend refuses when the tag points elsewhere now.
 */
export interface CatalogEntry {
    id: string;
    url: string;
    ref: string;
    commit: string;
    name: string;
    area?: string;
    role: string;
    summary: string;
    category?: string;
    publisher: { name: string; url?: string };
    license: string;
    engines: Engine[];
}

/** The texts of an agent's CV in the marketplace, in one language. */
export interface MarketText {
    category: string;
    role: string;
    headline: string;
    letter: string[];
    tasks: string[];
    /** What it needs to start, and what for. */
    needs: [string, string][];
    tools: string[];
}

/** An agent of the marketplace (local/src/market.ts). */
export interface MarketAgent {
    slug: string;
    id: string;
    name: string;
    version: string;
    /** data: URL, or '' */
    avatar: string;
    publisher: string;
    license: string;
    engines: Engine[];
    /** Net per month, in cents; null = only with a code. */
    price: { amount: number; currency: string } | null;
    de: MarketText;
    en: MarketText;
    access: { granted: boolean; source?: 'code' | 'subscription'; group?: string; /** ISO */ until?: string; /** The booking is cancelled and runs out at `until`. */ ending?: true };
}

/** The marketplace as the account sees it on one machine. */
export interface MarketView {
    /** `closed`: the app shows its preview of examples. */
    state: 'open' | 'closed';
    can: { redeem: boolean; buy: boolean };
    /** The groups whose codes the account redeemed. */
    groups: string[];
    agents: MarketAgent[];
    /** The service's address, for its pages (terms, privacy, the customer's account). */
    web?: string;
    /** This machine has the account's key: codes and bookings belong to it. */
    member?: true;
    /** The agents need this version of OpenFolk, which this machine does not have yet. */
    needsVersion?: string;
}

export interface PackageInstallInput {
    stagingId: string;
    folder?: string;
    approval: ApprovalPolicy;
    model?: string;
    /** Values for the secrets by name; one left out becomes a "for you to do" point. Only to the backend, never back. */
    secrets?: Record<string, string>;
    /** Secrets of the vault (by name) this bot may use as well, confirmed by the user. */
    share?: string[];
    /** MCP servers of the manifest the user confirmed one by one; only these go into .mcp.json. */
    mcp?: string[];
}

/**
 * A bot of an account set up by an admin: what the admin chooses; the account's machine clones the repository with the
 * token and keeps the bot as a managed one (Bot.managed = key).
 */
export interface SetupBot {
    /** a-z0-9-, unique in the setup; the bot's id on the account's machine is `setup-<key>` */
    key: string;
    name: string;
    role: string;
    tone: string;
    approval: ApprovalPolicy;
    /** https address of the repository */
    repo: string;
    /** User name for the token (Forgejo, GitHub); '' = 'git' */
    gitUser: string;
    model?: ModelChoice;
    /** One of the admin's own bots whose profile picture this bot shows; a new picture there reaches the account. */
    avatarFrom?: string;
    /** That picture (a data URL), filled in by the admin's backend when it sends the setup; not stored with it. */
    avatar?: string;
}

/**
 * An admin's setup of another account: kept in the admin's account, sent to the account's machine (bound to it) when it
 * changes and whenever that machine asks. Tokens per bot travel only end-to-end encrypted.
 */
export interface AccountSetup {
    /** The account set up */
    account: string;
    bots: SetupBot[];
    /** Account the bots hand over to; '' = none */
    handover: string;
    updatedAt: string;
}

/** A setup as the admin's browser sees it: per bot only whether a token is stored. */
export type AccountSetupView = Omit<AccountSetup, 'bots'> & { bots: (SetupBot & { token: boolean })[] };

/** A setup as the admin's browser saves it: `token` per bot, '' keeps the stored one. */
export type AccountSetupInput = Omit<AccountSetup, 'updatedAt' | 'bots'> & { bots: (SetupBot & { token: string })[] };

export interface Conversation {
    /** Short, a-z0-9 only; chatId is `<bot id>~<id>`. */
    id: string;
    /** Empty until the first message provides one. */
    title: string;
    /** Model of this conversation; missing = the bot's. */
    model?: ModelChoice;
    /** In plan mode (plan_mode), like Bot.plan for the main chat; each chat has its own. */
    plan?: boolean;
    /** Thinking effort (chat_effort), like Bot.effort for the main chat. */
    effort?: EffortLevel;
    /** Thrifty mode (thrifty_mode), like Bot.thrifty for the main chat. */
    thrifty?: boolean;
    /** Archived since: hidden from the overview; history and session stay for restoring. */
    archived?: string;
    /** Opened again since: such a chat is the user's, a finished job does not close it, and its quiet time starts anew. */
    reopened?: string;
    /** The bot's voice conversation (talk_start): one per bot, on TALK_MODEL, every dialog starts with fresh context. */
    talk?: boolean;
    /** The conversation the bot writes the user's changes of its tasks.md in (task_change): one per bot, each job with fresh context. */
    tasks?: boolean;
    /** Started with "Implement" on a task of the tasks.md (task_work): the task's key; the panel leads here instead of starting it again. */
    task?: string;
    /** Opened with "Evaluate" (task_work evaluate): the bot explains and weighs the task and answers questions, nothing is
     * implemented until "Implement" in this chat starts it; never ticked off on its own meanwhile. */
    taskEval?: boolean;
    /** A second opinion (second_opinion): the answer it reviews; such a conversation only reads (policy.ts reviewApproval) and
     * is archived by itself like one made for a job. */
    review?: { chatId: string; entryId: string };
    /** The chat of a routine with `ownChat`: the routine's id. */
    routine?: string;
    /** The lead's chat with the user's voice assistants outside OpenFolk (local/src/remote-mcp.ts): one per bot. */
    assistant?: boolean;
    /** Made for a job of another bot (message_bot): archived by itself once the last job in it is done, unless the user wrote in it. */
    job?: string;
    createdAt: string;
}

/** The fast model of the voice conversation's own conversation; heavy work goes to the main chat (message_bot). */
export const TALK_MODEL = 'sonnet';

/** `canMessage`: null = all bots; missing (apps before it existed) keeps what the bot has. */
/** A bot's folder relative to its machine's folder for bots (MachineSettings.botFolder), with '/' between the parts. */
export interface BotPlace {
    /** The bot's folder ('' = the folder for bots itself). */
    path: string;
    /** The origin of the repository the folder lies in, if it is one. */
    repo?: string;
    /** The root of that repository when it is a parent of `path`; missing = `path` itself. */
    repoPath?: string;
}

export const BOT_BROWSER_TOOLS = ['playwright', 'none'] as const;
export type BotBrowserTools = (typeof BOT_BROWSER_TOOLS)[number];
/** Whether a bot can drive the user's Chrome on a machine: switch on, off (or Chrome closed), no Chrome there. */
export type UserChromeState = 'on' | 'off' | 'none';
/** At most this many websites per bot in Bot.userChromeSites. */
/** Longest working instructions (Bot.tone) a bot, a package, a setup or a mission may give; the app's own field has no limit. */
export const TONE_MAX = 12_000;
export const USER_CHROME_SITES_MAX = 50;
/** The tab of the user's Chrome a message from the browser extension was written next to. */
export interface BrowserTab {
    url: string;
    title: string;
}
/** How "Sign in with the vault" went (vault_login). */
export type VaultLoginResult = 'filled' | 'off' | 'no_page' | 'no_form' | 'failed' | 'not_allowed';

export type BotInput = Omit<Bot, 'sessionId' | 'createdAt' | 'updatedAt' | 'conversations' | 'canMessage' | 'allowedTools' | 'contact' | 'place' | 'managed' | 'browserTools' | 'connectors' | 'documents'> & { /** '' = nothing */ documents?: DocumentsAccess | ''; canMessage?: string[] | null; allowedTools?: string[]; /** '' = none */ contact?: string | null; /** '' = what the machine has */ browserTools?: BotBrowserTools | '' };

/** Bot id for a chatId (main chat or conversation). */
export function botIdOf(chatId: string): string {
    return chatId.split('~')[0];
}

export function isConversation(chatId: string): boolean {
    return !chatId.startsWith('g:') && chatId.includes('~');
}

export const isGroup = (chatId: string): boolean => chatId.startsWith('g:');

/** A chat with another person on the relay: `p:<their account id>`, seen from each side as the other one. */
export const isPerson = (chatId: string): boolean => chatId.startsWith('p:');
export const personOf = (chatId: string): string => chatId.slice(2);

/** What one account keeps about its chat with a person (synced like bots); history lives as for every chat. */
export interface PersonChat {
    /** The other person's account id */
    id: string;
    favorite?: boolean;
    muted?: boolean;
    /** Folder of the chat list the chat is in (Category.id); missing = none. */
    category?: string;
    /** Deleted here at this time: entries up to it stay away, also when another machine still has them. */
    cleared?: string;
    /** Blocked by this account: their messages and hand-overs are dropped, nothing goes to them. */
    blocked?: boolean;
    updatedAt: string;
}

/**
 * Why a message is reported (the app stores' rules for AI content and content of other people). The report goes as
 * a message into the person chat with each admin of the relay; without one, the app offers the support address.
 */
export const REPORT_REASONS = ['offensive', 'harmful', 'sexual', 'false', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_NOTE_MAX = 1000;
/** A line typed into the terminal of the Claude sign-in (claude_terminal): the code is about 100 characters. */
export const CLAUDE_TERMINAL_INPUT_MAX = 2000;

export interface Group {
    id: string;
    name: string;
    avatar: string;
    /** Bot ids; the first one answers when nobody is addressed with @. */
    members: string[];
    favorite?: boolean;
    muted?: boolean;
    /** Folder of the chat list (a Category id); missing = none. */
    category?: string;
    createdAt: string;
    updatedAt: string;
}

export type GroupInput = Omit<Group, 'createdAt' | 'updatedAt'>;

/**
 * A folder of the chat list the user sorts bots and groups into (the user sees "folder"; a bot's `folder` is its
 * working directory). Synced like groups; `category` on a bot or group names one.
 */
export interface Category {
    id: string;
    name: string;
    createdAt: string;
    updatedAt: string;
    /** Place in the list, set by moving folders; missing = after the placed ones, by name. Missing from older backends. */
    order?: number;
    /**
     * Its bots stay in the folder while they work or have something unread, instead of moving up to "Running now" and
     * "Done, unread" (missing = they move up, as before).
     */
    stay?: boolean;
    /** Bot id of the folder's lead, drawn above its bots in the team map; missing = none. Missing from older backends. */
    lead?: string;
    /**
     * Id of the section this one is part of (#139); missing = at the top. Two machines changed at once can leave a
     * section that is gone or a circle here: readers take both as "at the top". Missing from older backends.
     */
    parent?: string;
}

/** `lead`, `parent`: '' removes it, missing keeps it. */
export type CategoryInput = Pick<Category, 'id' | 'name'> & Partial<Pick<Category, 'stay' | 'lead' | 'parent'>>;

/** Kinds of push notification; security warnings always arrive and cannot be configured. */
export type PushKind = 'done' | 'routine' | 'approval' | 'awake' | 'limit' | 'message' | 'handover';
/** off = no push; quiet = silent, low urgency; high = stays visible, delivered with priority. */
export type PushPriority = 'off' | 'quiet' | 'normal' | 'high';

/** Settings for all devices, synced between machines (newer wins). */
export interface PushSettings {
    kinds: Record<PushKind, PushPriority>;
    updatedAt: string;
}

/**
 * How a device takes part in the rule "the phone stays quiet while a desktop is in use" (docs/internals/push.md):
 * `desktop` for the desktop app and a browser with a mouse on a wide screen, `phone` for everything else.
 */
export type DeviceForm = 'desktop' | 'phone';

/** Image models for profile pictures as photos; gpt-image-1 needs the OpenAI key, the others the Gemini key. */
export const AVATAR_MODELS = ['gemini-3.1-flash-image', 'gemini-3-pro-image', 'gpt-image-1'] as const;
export type AvatarModel = (typeof AVATAR_MODELS)[number];
/** What Apple and Google see of an app notification: the title, title and text, or only "OpenFolk". */
export const PUSH_PREVIEWS = ['title', 'full', 'none'] as const;
export type PushPreview = (typeof PUSH_PREVIEWS)[number];
/** API keys kept in the shared settings; the keys themselves never reach a browser. */
export const SHARED_API_KEYS = ['gemini', 'openai', 'elevenlabs', 'inworld'] as const;
export type SharedApiKey = (typeof SHARED_API_KEYS)[number];

// ---- The vault: credentials for the bots' work (vault.ts), kept per account, managed by admins only

/** A vault entry's name is the environment variable the bots see it as. */
export const VAULT_NAME = /^[A-Z][A-Z0-9_]{1,63}$/;
export const VAULT_NOTE_MAX = 200;
/** Shorter values are not kept: the redaction of the bots' output would mangle ordinary text. */
export const VAULT_VALUE_MIN = 6;
export const VAULT_VALUE_MAX = 4000;
export const VAULT_ENTRIES_MAX = 200;
export const VAULT_TITLE_MAX = 80;
export const VAULT_LABEL_MAX = 40;
export const VAULT_URL_MAX = 500;
export const VAULT_FIELDS_MAX = 12;
/**
 * One field of an entry, as a browser sees it: a secret one (a password, a token) without its value, any other (a user
 * name, an account number) with it. Each field is an environment variable of the bots that may use the entry.
 */
/**
 * Password managers a machine can fetch a field's value from (local/src/password-managers.ts): the field then holds a
 * reference in place of the value, which every machine resolves with its own access.
 */
export const PASSWORD_MANAGERS = ['1password', 'bitwarden', 'keepassxc'] as const;
export type PasswordManager = typeof PASSWORD_MANAGERS[number];
const PASSWORD_MANAGER_REF: Record<PasswordManager, RegExp> = {
    '1password': /^op:\/\/[^/\s]+\/[^/\s][^\n]*\/[^/\n]+$/,
    bitwarden: /^bws:\/\/[0-9a-f-]{36}$/i,
    keepassxc: /^keepass:\/\/[^\n]+\/[^/\n]+$/,
};
/** The password manager a value refers to; null for an ordinary value. */
export function refManager(value: string): PasswordManager | null {
    return PASSWORD_MANAGERS.find((m) => PASSWORD_MANAGER_REF[m].test(value)) ?? null;
}
/** Where a machine's operating system keeps the vault's key: Windows' DPAPI or the Mac's keychain. */
export type VaultKeyStore = 'dpapi' | 'keychain';

/** How a machine keeps the key its vault is encrypted with (key-store.ts). */
export interface VaultKeyState {
    /** What its operating system offers; null = the key stays a file in the data folder */
    store: VaultKeyStore | null;
    protected: boolean;
    /** The vault does not open: this machine's key does not (`key`), or the vault was encrypted with another one (`vault`) */
    locked?: 'key' | 'vault';
    /** The key is the whole machine's: only the owner's app protects and shows it */
    owner: boolean;
}

/** A value of the vault that was written over or deleted, kept for 30 days on the machine; never the value itself. */
export interface VaultOldValue {
    id: string;
    at: string;
    kind: 'replaced' | 'removed' | 'deleted';
    /** The entry's title, or its variable */
    title: string;
    /** Label or variable of the field; missing = the whole entry was deleted */
    field?: string;
    /** The bot that did it; missing = the user, or with `sync` another machine */
    by?: string;
    sync?: true;
}

/** A login of 1Password that can be taken over into the vault: what its list shows, never the password. */
export interface PasswordManagerItem {
    id: string;
    vaultId: string;
    /** The name of its 1Password vault */
    vault: string;
    title: string;
    /** '' = none, then nobody can sign in with it */
    url: string;
    user: string;
    /** It is in the vault already */
    taken?: boolean;
    /** ... as a reference: it can still be copied in with its values */
    linked?: boolean;
}
/** A password manager on one machine, for Setup › Vault. */
export interface PasswordManagerStatus {
    id: PasswordManager;
    /** Its command line is there */
    installed: boolean;
    version?: string;
    /** An access is stored on the machine or in the backend's environment (a token, KeePassXC's password) */
    hasSecret: boolean;
    /** The access works */
    connected: boolean;
    /** Why not, in the command's words */
    error?: string;
    /** KeePassXC: the database file and its key file on that machine */
    database?: string;
    keyFile?: string;
}

export interface VaultFieldView {
    id: string;
    label: string;
    name: string;
    secret: boolean;
    /** The value is fetched from a password manager: the reference (no secret), also for a secret field */
    ref?: string;
    /** Only for a field that is no secret */
    value?: string;
    /** A one-time password: its setup secret (local/src/otp.ts), from which the backend works out the codes; no variable of the bots */
    otp?: true;
    /** No value yet: a bot prepared the field (vault_add without a value), the user types the value in */
    missing?: true;
}
/** A field of a changed entry; `value` missing keeps the stored one. */
export interface VaultFieldInput {
    id: string;
    label: string;
    name: string;
    secret: boolean;
    value?: string;
    /** `value` is the setup secret of a one-time password, as the website shows it */
    otp?: boolean;
}
/**
 * What a browser learns of an entry: everything but the secret values. An entry is a login as in a password manager:
 * a title, a website (its logo as `icon`) and fields; `name` is its main secret field (older apps and backends know
 * only that one). `bots`: null = every bot of the account.
 */
export interface VaultEntryView {
    id: string;
    name: string;
    /** Missing: an entry of one field from before, shown by its name */
    /** The token of a hosting target (hosting.ts): no bot gets it, only the gate puts it into requests. */
    gate?: string;
    title?: string;
    /** The website the login belongs to */
    url?: string;
    /** The website's logo as a data URL, fetched by the backend */
    icon?: string;
    /** Every field, the main one included; missing = the one field `name` (an entry from before) */
    fields?: VaultFieldView[];
    /** An entry of one field from before whose value is fetched from a password manager: the reference */
    ref?: string;
    note: string;
    bots: string[] | null;
    /** Missions whose whole team may use the entry, set in the vault or in a mission's settings; missing = none */
    missions?: string[];
    /** The bot that put it there with vault_add; missing = the user in the app */
    by?: string;
    /** Where that bot took the value from (a .env file and key, a file), never the value; missing = typed in */
    source?: string;
    createdAt: string;
    updatedAt: string;
}
/**
 * A new or changed entry; `id` empty for a new one, `value` missing keeps the stored one. With `fields` the entry is
 * those fields and `name`/`value` are ignored; without (an older app, a bot's vault_add) `name`/`value` change the field
 * of that name, else the main one.
 */
export interface VaultEntryInput {
    id: string;
    /** The token of a hosting target: only the gate uses it (set by the backend). */
    gate?: string;
    name: string;
    title?: string;
    url?: string;
    fields?: VaultFieldInput[];
    note: string;
    bots: string[] | null;
    /** Missions of the entry; missing (older app) keeps them */
    missions?: string[];
    value?: string;
}
/**
 * A variable of a folder's vault, which is the .env in the folder (vault-folder.ts). A browser gets `value` only for one
 * that is no secret. `reserved`: a name of the engines' sign-in or the system, kept in the file but given to no bot.
 */
export interface VaultFolderVar {
    name: string;
    value?: string;
    secret: boolean;
    reserved?: boolean;
}
/** The vault of a bot's folder as its machine sees it. */
export interface VaultFolderView {
    botId: string;
    folder: string;
    /** Whether the .env exists; the first variable saved creates it */
    exists: boolean;
    vars: VaultFolderVar[];
    /** A .env.tpl lies beside it: the file is made from a password manager, which a change here does not reach */
    template?: boolean;
}
/** The .env files kept alike on the machines (local/src/env-sync.ts): 'preview' compares and shows, writes nothing. */
export type EnvSyncMode = 'off' | 'preview' | 'on';
/**
 * A variable that waits for the user: 'conflict' changed on both machines, 'missing' only on the other one from the
 * start, 'pending' would be taken were it no preview, 'failed' could not be written. `folder` as the machines name it.
 */
export interface EnvSyncIssue { kind: 'conflict' | 'missing' | 'pending' | 'failed'; machine: string; folder: string; name: string }
/** The state on one machine; names and folders only, never a value. */
export interface EnvSyncView {
    machine: string;
    mode: EnvSyncMode;
    /** Machines it exchanges with */
    peers: string[];
    /** Folders left out */
    off: string[];
    /** Every folder with a .env found here */
    folders: string[];
    issues: EnvSyncIssue[];
    /** When it was last compared with each machine (ISO) */
    compared: Record<string, string>;
    /** Values written lately, newest first; `undo`: the one before can be put back */
    taken: { id: string; folder: string; name: string; from: string; at: string; undo: boolean }[];
    encrypted: boolean;
}
/** Voice for reading messages aloud: the first cloud voice with a key (else the machine's own), the device's own, the
 *  bot's machine (Piper), or one provider. 'openai' only from older apps and settings: it counts as 'auto'. */
export const READ_ALOUD_VOICES = ['auto', 'device', 'local', 'openai', 'gemini', 'elevenlabs', 'inworld'] as const;
export type ReadAloudVoice = (typeof READ_ALOUD_VOICES)[number];
/** Providers of a voice; a bot can choose one per provider (`Bot.voices`). OpenAI's speaks only in the voice
 *  conversation (realtime.ts), the others read aloud. */
export const VOICE_PROVIDERS = ['openai', 'gemini', 'elevenlabs', 'inworld', 'local'] as const;
export type VoiceProvider = (typeof VOICE_PROVIDERS)[number];
/** One voice of a provider: its id there, the kind it reads as ('' = neither), the language it is made for (only
 *  where the voices are per language), and the name to show where the id is none. */
export interface VoiceInfo { id: string; kind: '' | BotVoice; lang?: Language; name?: string }
/**
 * The voices the editor offers (webapp/js/voices.js shows the same list, voices.test.ts keeps both equal). OpenAI's 13
 * (kinds by ear, its docs give none; the voice conversation knows 10 of them, REALTIME_VOICES); Gemini's 30 with the kinds Google's Cloud TTS page states;
 * ElevenLabs' "Infinity" voices, which replace its default voices (gone on 2026-12-31) in every account and read any
 * language; Inworld's German and English voices (kinds by name); Piper's German and English voices worth hearing (the
 * "x_low" and "low" ones only where there is nothing better).
 */
export const VOICE_CATALOG: Record<VoiceProvider, VoiceInfo[]> = {
    openai: [
        { id: 'marin', kind: 'female' }, { id: 'cedar', kind: 'male' }, { id: 'coral', kind: 'female' }, { id: 'nova', kind: 'female' },
        { id: 'sage', kind: 'female' }, { id: 'shimmer', kind: 'female' }, { id: 'ash', kind: 'male' }, { id: 'ballad', kind: 'male' },
        { id: 'echo', kind: 'male' }, { id: 'fable', kind: 'male' }, { id: 'onyx', kind: 'male' }, { id: 'verse', kind: 'male' },
        { id: 'alloy', kind: '' },
    ],
    gemini: [
        { id: 'Kore', kind: 'female' }, { id: 'Zephyr', kind: 'female' }, { id: 'Leda', kind: 'female' }, { id: 'Aoede', kind: 'female' },
        { id: 'Callirrhoe', kind: 'female' }, { id: 'Autonoe', kind: 'female' }, { id: 'Despina', kind: 'female' }, { id: 'Erinome', kind: 'female' },
        { id: 'Laomedeia', kind: 'female' }, { id: 'Achernar', kind: 'female' }, { id: 'Gacrux', kind: 'female' }, { id: 'Pulcherrima', kind: 'female' },
        { id: 'Vindemiatrix', kind: 'female' }, { id: 'Sulafat', kind: 'female' },
        { id: 'Charon', kind: 'male' }, { id: 'Puck', kind: 'male' }, { id: 'Fenrir', kind: 'male' }, { id: 'Orus', kind: 'male' },
        { id: 'Enceladus', kind: 'male' }, { id: 'Iapetus', kind: 'male' }, { id: 'Umbriel', kind: 'male' }, { id: 'Algieba', kind: 'male' },
        { id: 'Algenib', kind: 'male' }, { id: 'Rasalgethi', kind: 'male' }, { id: 'Alnilam', kind: 'male' }, { id: 'Schedar', kind: 'male' },
        { id: 'Achird', kind: 'male' }, { id: 'Zubenelgenubi', kind: 'male' }, { id: 'Sadachbia', kind: 'male' }, { id: 'Sadaltager', kind: 'male' },
    ],
    elevenlabs: [
        { id: 'OZ0L6eISlOejga3XjDFt', kind: 'female', name: 'Talia' }, { id: 'WQP7cQUF5aAS6Axh5yaa', kind: 'female', name: 'Elara' },
        { id: 'BFd5oBc2DDna33pSi4Gf', kind: 'female', name: 'Alicia' }, { id: 'QtY3JBOUKEB5xzrRfOKc', kind: 'female', name: 'Maisie' },
        { id: 'g7LVvkPWALzPxOQbF6OE', kind: 'female', name: 'Jade' }, { id: '22N9cF8z0o7y23njdyaY', kind: 'female', name: 'Florence' },
        { id: '6WwXjDDEMyNmFG95zycZ', kind: 'male', name: 'Eldrin' }, { id: 'gOupLcAkjEnguROwi4oS', kind: 'male', name: 'Darian' },
        { id: 'jSuBIjxMKhqIfb0wCK1F', kind: 'male', name: 'Baxter' }, { id: 'fs2OqxduwXgp9foh2xjK', kind: 'male', name: 'Callum' },
        { id: 'ktkP7Nsj67dw2zcplQYt', kind: 'male', name: 'Lawrence' }, { id: '7QN34D2r3hCNwbOYIeK0', kind: 'male', name: 'Warren' },
        { id: 'l7kNoIfnJKPg7779LI2t', kind: 'male', name: 'Eddie' }, { id: 'AaOhDHYJ1XLZk74lXhdE', kind: 'male', name: 'Caleb' },
        { id: '8dEUmyPMdDdK91vboYih', kind: 'male', name: 'Sawyer' }, { id: 'FrS6cKLB1wg4WYgPa9GW', kind: 'male', name: 'Wyatt' },
        { id: 'dvbL7qkNGZY1IqPGZAjM', kind: '', name: 'Elowen' }, { id: '10NkTYmU7tSz3Kkl3Lex', kind: '', name: 'Kaelen' },
        { id: 'fnYMz3F5gMEDGMWcH1ex', kind: '', name: 'Finley' },
    ],
    inworld: [
        { id: 'Johanna', kind: 'female', lang: 'de' }, { id: 'Annika', kind: 'female', lang: 'de' }, { id: 'Birgit', kind: 'female', lang: 'de' },
        { id: 'Carina', kind: 'female', lang: 'de' }, { id: 'Franziska', kind: 'female', lang: 'de' }, { id: 'Heidi', kind: 'female', lang: 'de' },
        { id: 'Heike', kind: 'female', lang: 'de' }, { id: 'Miriam', kind: 'female', lang: 'de' }, { id: 'Sabine', kind: 'female', lang: 'de' },
        { id: 'Steffi', kind: 'female', lang: 'de' },
        { id: 'Josef', kind: 'male', lang: 'de' }, { id: 'Bastian', kind: 'male', lang: 'de' }, { id: 'Fabian', kind: 'male', lang: 'de' },
        { id: 'Florian', kind: 'male', lang: 'de' }, { id: 'Hendrik', kind: 'male', lang: 'de' }, { id: 'Jannik', kind: 'male', lang: 'de' },
        { id: 'Kilian', kind: 'male', lang: 'de' }, { id: 'Matthias', kind: 'male', lang: 'de' }, { id: 'Reinhard', kind: 'male', lang: 'de' },
        { id: 'Tobias', kind: 'male', lang: 'de' },
        { id: 'Ashley', kind: 'female', lang: 'en' }, { id: 'Deborah', kind: 'female', lang: 'en' }, { id: 'Elizabeth', kind: 'female', lang: 'en' },
        { id: 'Julia', kind: 'female', lang: 'en' }, { id: 'Olivia', kind: 'female', lang: 'en' }, { id: 'Priya', kind: 'female', lang: 'en' },
        { id: 'Sarah', kind: 'female', lang: 'en' }, { id: 'Wendy', kind: 'female', lang: 'en' }, { id: 'Luna', kind: 'female', lang: 'en' },
        { id: 'Dennis', kind: 'male', lang: 'en' }, { id: 'Alex', kind: 'male', lang: 'en' }, { id: 'Craig', kind: 'male', lang: 'en' },
        { id: 'Edward', kind: 'male', lang: 'en' }, { id: 'Mark', kind: 'male', lang: 'en' }, { id: 'Ronald', kind: 'male', lang: 'en' },
        { id: 'Shaun', kind: 'male', lang: 'en' }, { id: 'Theodore', kind: 'male', lang: 'en' }, { id: 'Timothy', kind: 'male', lang: 'en' },
    ],
    local: [
        { id: 'de_DE-kerstin-medium', kind: 'female', lang: 'de' }, { id: 'de_DE-ramona-low', kind: 'female', lang: 'de' },
        { id: 'de_DE-eva_k-x_low', kind: 'female', lang: 'de' }, { id: 'de_DE-thorsten-high', kind: 'male', lang: 'de' },
        { id: 'de_DE-karlsson-low', kind: 'male', lang: 'de' }, { id: 'de_DE-pavoque-low', kind: 'male', lang: 'de' },
        { id: 'en_US-lessac-high', kind: 'female', lang: 'en' }, { id: 'en_US-amy-medium', kind: 'female', lang: 'en' },
        { id: 'en_US-kristin-medium', kind: 'female', lang: 'en' }, { id: 'en_GB-cori-high', kind: 'female', lang: 'en' },
        { id: 'en_US-ryan-high', kind: 'male', lang: 'en' }, { id: 'en_US-joe-medium', kind: 'male', lang: 'en' },
        { id: 'en_US-john-medium', kind: 'male', lang: 'en' }, { id: 'en_GB-alan-medium', kind: 'male', lang: 'en' },
    ],
};

/** The chosen voice if the catalog has it for this provider (and, for Piper, this language); else null. */
export function catalogVoice(provider: VoiceProvider, id: string | undefined, language: Language): string | null {
    const v = id ? VOICE_CATALOG[provider].find((x) => x.id === id) : undefined;
    return v && (!v.lang || v.lang === language) ? v.id : null;
}

/** How the voice conversation runs: in the app (local Whisper and the read-aloud voice) or over OpenAI Realtime. */
export const TALK_MODES = ['app', 'openai', 'openai-mini'] as const;
export type TalkMode = (typeof TALK_MODES)[number];
/**
 * OpenFolk's recommended ways of working, a block of every bot's system prompt; each can be switched off for the
 * account (SharedSettings.rulesOff). Not the user's house rules (RULES.md, rules.ts): those the user writes.
 */
export const OPENFOLK_RULES = ['tasksCrossTick', 'checkFirst', 'parallelWork', 'aiEffort'] as const;
export type OpenFolkRule = (typeof OPENFOLK_RULES)[number];
/** Longest SDP offer of "talk_connect"; a browser's offer with audio and a data channel is a few KB. */
export const TALK_SDP_MAX = 20_000;
/** Longest text of one "speech_get"; OpenAI takes 4096 characters at a time. */
export const SPEECH_TEXT_MAX = 4000;

/**
 * Settings shared by all devices and machines of an account (newer wins). Missing optional fields mean the default;
 * a backend from before they existed simply leaves them out.
 */
export interface SharedSettings {
    language: Language;
    /** Image model for profile pictures (default gemini-3.1-flash-image). */
    avatarModel?: AvatarModel;
    /** Language of voice messages ('' or missing = detect). */
    voiceLanguage?: '' | Language;
    /** Words local Whisper spells as written besides the bots' names (missing = the start list, speech-terms.ts). */
    speechTerms?: string[];
    /** Fast-forward the bots' repos on every machine (default true). */
    gitAutoPull?: boolean;
    /**
     * The token of the account's webhook for pushes ('' or missing = none): a call to `<relay>/hook/<token>` (GitHub,
     * Forgejo …) makes the machine it reaches pull at once and tell the others. Made by the backend (git_hook).
     */
    gitHook?: string;
    /** Its address at the relay (only in what goes to browsers). */
    gitHookUrl?: string;
    /** Tick a task of the tasks.md off when the chat working on it ends without anything open for the user (default true). */
    tasksAutoTick?: boolean;
    /** Routines finished in these hours are reported together at their end (routine-digest.ts); missing = each on its own. */
    routineDigest?: QuietHours;
    /** Short effects when a task gets done, a mission ends or nothing waits any more (webapp/js/celebrate.js; default true). */
    celebrate?: boolean;
    /**
     * A job of one bot for another that is busy waits in that bot's main chat and runs there with what it knows, instead
     * of starting in a new conversation of its own without it (wish of a user, 2026-12-10); default false.
     */
    jobQueue?: boolean;
    /** Further chats without a message for this many days close by themselves (quiet-chats.ts); 0 = never, the default. */
    closeQuietDays?: number;
    /** "No section" keeps its bots in place, as a section with `stay` does (#113); default false. */
    restStay?: boolean;
    /**
     * From how many tokens of context a Claude chat offers to compact after a pause (pause-hint.js); 0 = never.
     * Default 100,000 (PAUSE_HINT_TOKENS in webapp/js/pause-hint.js). Tokens, not a share of the window: re-reading costs by tokens (wish of the user, 2026-12-11).
     */
    pauseHintTokens?: number;
    /** What Apple and Google see of an app notification (default 'title'). */
    pushPreview?: PushPreview;
    /** Voice for reading aloud (default 'auto'). */
    readAloud?: ReadAloudVoice;
    /** How the voice conversation runs (default 'app'). */
    talkMode?: TalkMode;
    /** Approval level every new bot starts with (default 'risky'). */
    botApproval?: ApprovalPolicy;
    /** Explain mode: every bot says in plain words what it is about to change and why, afterwards what is different (default false). */
    explain?: boolean;
    /** OpenFolk's recommended rules switched off for the account (OPENFOLK_RULES); missing = all on (wish of the user, 2026-12-12). */
    rulesOff?: OpenFolkRule[];
    /** The official catalog of checked agents in "Install from a package" (default true; catalog.ts). */
    catalog?: boolean;
    /** The business identity for registrations (REGISTRATION_FIELDS); a mission's own fields go over it. */
    registrationProfile?: Record<string, string>;
    /**
     * Bot id that leads all bots, drawn under the user in the team map ('' = none). Missions have their own lead
     * (Mission.supervisor). Missing = a backend before it: the lead known elsewhere stays (mergeSettings, receiveSettings).
     */
    lead?: string;
    /**
     * Commands saved in the terminal before they were kept per bot (2026-12-10): the starting list of a bot without a
     * list of its own in terminalCommandsByBot (at most TERMINAL_COMMANDS_MAX).
     */
    terminalCommands?: string[];
    /** Commands saved in the terminal of the column next to the chat, per bot id (wish of the user, 2026-12-10). */
    terminalCommandsByBot?: Record<string, string[]>;
    /** The machines in the order the user dragged them into (settings), for every list of machines; the ones missing
        follow by name (at most MACHINE_ORDER_MAX). */
    machineOrder?: string[];
    /**
     * Names the app shows for machines instead of their relay name in capitals, by relay name (wish of the user,
     * 2026-12-15): only a label, the machine keeps its name at the relay, in bots, chats and waking.
     */
    machineLabels?: Record<string, string>;
    /** Which API keys are stored (only in what goes to browsers). */
    apiKeys?: Partial<Record<SharedApiKey, boolean>>;
    updatedAt: string;
}

/** What a browser may change of the shared settings. */
export type SharedSettingsInput = Partial<Pick<SharedSettings, 'language' | 'avatarModel' | 'voiceLanguage' | 'speechTerms' | 'gitAutoPull' | 'tasksAutoTick' | 'celebrate' | 'jobQueue' | 'closeQuietDays' | 'restStay' | 'pauseHintTokens' | 'pushPreview' | 'readAloud' | 'talkMode' | 'botApproval' | 'explain' | 'rulesOff' | 'catalog' | 'registrationProfile' | 'terminalCommands' | 'terminalCommandsByBot' | 'machineOrder' | 'machineLabels' | 'lead'>> & { routineDigest?: QuietHours | null };

/** How many commands the terminal keeps, and the longest one (also of "terminal_run"). */
export const TERMINAL_COMMANDS_MAX = 50;
/** How many bots keep saved commands of their own. */
export const TERMINAL_BOTS_MAX = 500;
export const TERMINAL_COMMAND_MAX = 2000;
/** How many machines the order keeps, and the longest name. */
export const MACHINE_ORDER_MAX = 100;
export const MACHINE_NAME_MAX = 100;
/** The longest name the app shows for a machine (SharedSettings.machineLabels). */
export const MACHINE_LABEL_MAX = 40;

/** The fields of a registration profile, in the order the forms show them. */
export const REGISTRATION_FIELDS = ['company', 'contact', 'email', 'phone', 'street', 'postcode', 'city', 'state', 'country', 'vat_id', 'website'] as const;

/** Faster-whisper models for voice messages; '' = automatic (large-v3-turbo, small without a graphics card). */
export const VOICE_MODELS = ['', 'large-v3-turbo', 'medium', 'small', 'base'] as const;
export type VoiceModel = (typeof VOICE_MODELS)[number];
export const VOICE_DEVICES = ['auto', 'cuda', 'cpu'] as const;
export type VoiceDevice = (typeof VOICE_DEVICES)[number];
export const AFTER_WAKE = ['ifIdle', 'always', 'never'] as const;
export type AfterWake = (typeof AFTER_WAKE)[number];
/** How an engine signs in on a machine: its subscription login, or a key stored on that machine. */
export const ENGINE_AUTH_MODES = ['subscription', 'apikey'] as const;
export type EngineAuth = (typeof ENGINE_AUTH_MODES)[number];
/**
 * Claude also knows 'both': the subscription first, the API key by the rules of the machine settings (claudeFallback,
 * claudeKeyBudgetUsd) once the subscription is at its limit. Only Claude reports its limit before the turn it ends, so
 * only Claude can switch without losing the session.
 */
export const CLAUDE_AUTH_MODES = [...ENGINE_AUTH_MODES, 'both'] as const;
export type ClaudeAuth = (typeof CLAUDE_AUTH_MODES)[number];
/** With 'both': switch to the key when the subscription's limit is reached, or already at Anthropic's warning before it. */
export const CLAUDE_FALLBACK = ['limit', 'warning'] as const;
export type ClaudeFallback = (typeof CLAUDE_FALLBACK)[number];
/**
 * Engines besides Claude that can run on a key instead of the subscription (Codex: an OpenAI API key, Cursor: a Cursor
 * API key, Copilot: a GitHub token with Copilot access, Antigravity: a Gemini API key). Langdock runs on its key only
 * (mode 'apikey'); an endpoint of one's own uses its key when one is stored, without a mode. OpenCode, Hermes, Qwen Code and Goose are not among them: they never take keys from OpenFolk, their providers come from
 * their own setup (acp.ts).
 */
export const KEY_ENGINES = ['codex', 'cursor', 'copilot', 'antigravity', 'langdock', 'endpoint'] as const;
export type KeyEngine = (typeof KEY_ENGINES)[number];

/** Settings of one machine, kept by its backend and not synced; changed by the main account only. */
export interface MachineSettings {
    /** Sign-in of the Claude sessions: the Claude Code login, the API key stored on this machine, or both by rules. */
    claudeAuth: ClaudeAuth;
    claudeFallback: ClaudeFallback;
    /** With 'both': at most this much (US dollars per day) through the key, then the sessions wait for the subscription; 0 = no cap. */
    claudeKeyBudgetUsd: number;
    /**
     * The same per calendar month, e.g. the monthly API credit of a Claude Team plan; 0 = no cap. Missing from backends
     * before 1.5 (the app then shows no field).
     */
    claudeKeyBudgetMonthUsd: number;
    /** The same for the other engines that take a key; a missing engine signs in with its subscription. */
    engineAuth: Partial<Record<KeyEngine, EngineAuth>>;
    /**
     * Engines switched off on this machine: not started, not offered in the model choice. A new installation starts
     * with all of them until the user picks. Missing from older backends.
     */
    disabledEngines: Engine[];
    /** The app may shut this machine down and restart it (where it knows how). */
    shutdown: boolean;
    /** Countdown of a shutdown or restart from the app (seconds). */
    shutdownDelaySeconds: number;
    /** After routines the relay woke this machine for: shut down if nobody uses it, always, or never. */
    afterWake: AfterWake;
    afterWakeSeconds: number;
    afterWakeWaitMinutes: number;
    /** A signed-in session counts as unused after this many minutes without input. */
    idleMinutes: number;
    /** Offer "Open in the IDE", "Open in a terminal" and "Open in Claude Desktop" for this machine. */
    handoverIde: boolean;
    handoverTerminal: boolean;
    /** Missing from backends before Qwen Code, Goose and this target. */
    handoverDesktop: boolean;
    /** Which IDE "Open in the IDE" opens; an own HANDOVER_IDE in the .env wins over it. Missing from older backends. */
    handoverIdeApp: HandoverIde;
    voiceModel: VoiceModel;
    voiceDevice: VoiceDevice;
    /** Load the speech model when the backend starts and keep it loaded; off: loaded on demand, stopped after 30 idle minutes. */
    voicePreload: boolean;
    /**
     * Send recordings of this machine's bots to another machine of the account whose speech recognition runs on a
     * graphics card, while it is awake (#96); this machine transcribes itself when there is none or it fails.
     * Missing from older backends (counts as on).
     */
    voiceElsewhere: boolean;
    /**
     * Pushing without the credential manager (a task without a signed-in user, a container): the user and the git host
     * the token applies to, e.g. git.example.com; the token itself is stored apart. Empty: push as usual.
     */
    gitPushUser: string;
    gitPushHost: string;
    /**
     * The connectors of the claude.ai account Claude Code is signed in with (Gmail, Drive …) may reach the bots' sessions:
     * each bot then gets the ones switched on for it (Bot.connectors), none otherwise.
     * Off by default: a bot that reads a prepared page must not find the user's mail among its tools. Missing from older backends.
     */
    claudeAiConnectors: boolean;
    /**
     * Where bots go on this machine: a bot moving here gets the folder at its place under this one, a repository from
     * the bot editor is cloned into it. Inside the allowed folders; '' = the first of them. Missing from older backends.
     */
    botFolder: string;
    /**
     * Each bot gets a browser of its own on this machine: its Claude sessions' Playwright MCP attaches to it and the
     * tab "Browser" shows it (local/src/bot-browser.ts). Off: the browser tool starts its own as before. Missing from older backends.
     */
    botBrowser: boolean;
    /**
     * The bots' browser runs without a window (headless) on a machine with a desktop too (#120): the bots keep their
     * browser tools, the tab "Browser" shows the page as for a container backend. Missing from older backends.
     */
    botBrowserHidden: boolean;
    /**
     * One browser for the bots of this machine instead of one each (wish of the user, 2026-12-28): a single window
     * where every bot works in its own tabs and sees only those (local/src/browser-tabs.ts). They share the profile,
     * so a sign-in holds for all of them; a bot with Bot.ownBrowser keeps its own. On by
     * default (decision of the user, 2026-12-28). Missing from older backends.
     */
    botBrowserShared: boolean;
    /**
     * The folder whose knowledge/ holds the knowledge of all bots of the main account, as Markdown in the user's repo
     * (local/src/knowledge.ts allKnowledgeFolder); the backends sync it as before. '' = the data folder. Inside the
     * allowed folders. Missing from older backends.
     */
    knowledgeFolder: string;
    /**
     * The user's documents on this machine: a local folder their own cloud service keeps in sync, '' = none. Only bots with
     * the right (Bot.documents) reach it. May lie outside the allowed folders. Missing from older backends.
     */
    documentsFolder: string;
    /**
     * The engine 'endpoint': base address of an OpenAI-compatible API (Ollama, LiteLLM, DeepSeek …), '' = none; plain
     * http only to a private host. Its key is stored apart (KEY_ENGINES). Missing from older backends.
     */
    endpointUrl: string;
    /** Its models by name, separated by commas; '' = the ones it lists itself. */
    endpointModels: string;
    /**
     * What the first steps of a new installation still ask to set up, until it is there or the user says "Later". Empty
     * on machines from before the question. Missing from older backends.
     */
    setupQuestions: SetupQuestion[];
}

/** A bot's right in the documents folder of its machine. */
export const DOCUMENTS_ACCESS = ['read', 'write'] as const;
export type DocumentsAccess = (typeof DOCUMENTS_ACCESS)[number];
/** The documents folder now: none set, there, gone (renamed, a drive not mounted), or there without the right to read it. */
export type DocumentsState = 'none' | 'ready' | 'missing' | 'unreadable';

/** The questions of the first steps: Node.js with npm, voice messages, the bots' browser automation. */
export const SETUP_QUESTIONS = ['node', 'voice', 'browser'] as const;
export type SetupQuestion = (typeof SETUP_QUESTIONS)[number];

/** Longest text of one "browser_view_input" (a pasted password, a URL). */
export const BROWSER_TEXT_MAX = 4000;

/** What the user does in the browser view; x and y are 0..1 of the picture, so no side needs the other's pixels. */
export type BrowserInput =
    /** clicks: 2 or 3 for a double or triple click (selects a word or a line); missing = 1. */
    | { kind: 'mouse'; action: 'down' | 'up' | 'move'; x: number; y: number; button?: 'left' | 'right' | 'middle'; clicks?: number }
    | { kind: 'wheel'; x: number; y: number; dx: number; dy: number }
    /** A key as the DOM names it (KeyboardEvent.key / .code); modifiers: 1 alt, 2 ctrl, 4 meta, 8 shift (as CDP). */
    | { kind: 'key'; action: 'down' | 'up'; key: string; code: string; modifiers?: number }
    /** Text as a whole (phone keyboards, paste): typed into the focused field. */
    | { kind: 'text'; text: string }
    /** home: the website of the bot's folder (only when "browser_view_state" named one). */
    | { kind: 'nav'; action: 'back' | 'forward' | 'reload' | 'home' }
    | { kind: 'goto'; url: string }
    | { kind: 'tab'; tabId: string }
    /** The text selected on the page; answered with "browser_view_copied". */
    | { kind: 'copy' }
    /** Files picked on the user's device for the file input that asked ("browser_view_chooser"). */
    | { kind: 'files'; files: UploadInput[] };

/** A file the bot's browser downloaded, kept in the uploads of the machine for the app to fetch (file_get). */
export interface BrowserDownload {
    name: string;
    path: string;
    size: number;
    machine: string;
}

/** What the focused element of a page in the browser view takes: '' nothing to type into. */
export type BrowserField = '' | 'text' | 'password';

export interface BrowserTab {
    id: string;
    title: string;
    url: string;
}

/**
 * The git host of the push credentials as typed: an address (https://user@git.example.com:8443/team/repo.git, also
 * git@git.example.com:team/repo.git) gives its host and port, lower case; anything else is checked by the caller.
 */
export function gitHostOf(text: string): string {
    return text.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^[^@/]*@/, '').replace(/[/?#].*$/, '').replace(/:(?!\d+$).*$/, '').toLowerCase();
}

export const MACHINE_SETTINGS_DEFAULT: MachineSettings = {
    claudeAuth: 'subscription', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, claudeKeyBudgetMonthUsd: 0, engineAuth: {}, disabledEngines: [], shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300,
    afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, handoverDesktop: true, handoverIdeApp: 'vscode', voiceModel: '', voiceDevice: 'auto',
    voicePreload: true, voiceElsewhere: true, gitPushUser: '', gitPushHost: '', claudeAiConnectors: false, botFolder: '', botBrowser: true, botBrowserHidden: false, botBrowserShared: true, knowledgeFolder: '', documentsFolder: '', endpointUrl: '', endpointModels: '', setupQuestions: [],
};

/**
 * Voice messages on a machine: `ready` (faster-whisper loads), `missing` (not set up), `installing` (detail: python,
 * packages), `failed` (detail: no_python or the last line of the error), `unavailable` (a container, no Python).
 */
/**
 * A folder outside the machine's allowed folders (ALLOWED_ROOTS): the refused folder and the allowed ones, next to the
 * message, so the app need not read them out of the text. Missing from backends before 0.2.1.
 */
export interface FolderRefusal {
    folder: string;
    roots: string[];
}

export interface VoiceSetup {
    state: 'ready' | 'missing' | 'installing' | 'failed' | 'unavailable';
    detail?: string;
    /** Ready: whether the machine can also read aloud itself (piper-tts in the voice messages' Python). */
    speech?: boolean;
    /** Ready and the model loaded: where it runs. Missing from older backends and while not loaded (#96). */
    device?: 'cuda' | 'cpu';
}

/**
 * Browser automation of the bots on a machine (browser-automation.ts): Playwright MCP and Chrome DevTools MCP,
 * installed into the data folder by the setup button; both attach to the bot's own browser (bot-browser.ts).
 * detail of 'failed': the error, 'no_npm' = no npm on the machine; versions: of the installed packages.
 */
export interface BrowserAutomationSetup {
    state: 'ready' | 'missing' | 'installing' | 'failed';
    detail?: string;
    versions?: { playwright: string; devtools: string };
}

/**
 * Node.js with npm on a machine (local/src/system-packages.ts). detail of 'failed': 'no_manager' = no winget or Homebrew
 * there to install it with, else the last line of the error.
 */
export interface NodeSetup {
    state: 'ready' | 'missing' | 'installing' | 'failed';
    detail?: string;
}

export type MoveAction = 'use' | 'clone' | 'create';

/** Upper limits of the numbers in MachineSettings. */
export const MACHINE_SETTINGS_MAX = {
    shutdownDelaySeconds: 3600, afterWakeSeconds: 3600, afterWakeWaitMinutes: 24 * 60, idleMinutes: 24 * 60, claudeKeyBudgetUsd: 10_000,
    claudeKeyBudgetMonthUsd: 100_000,
} as const;

/**
 * One Claude sign-in of an account on a machine (local/src/claude-signins.ts): its own login ('main', the CLI's) or a
 * further one of the same person, by a token of `claude setup-token`. Never shared between accounts.
 */
export interface ClaudeSignIn {
    /** 'main' = the account's own login, else the id of a further sign-in. */
    id: string;
    /** The name the user gave it ('' for the own login: the app names it). */
    label: string;
    /** The sessions run on it right now. */
    active: boolean;
    /** At its limit until then (Unix seconds); missing = free. */
    limitedUntil?: number;
    /** What it reported last: its windows, apart from the others'. */
    usage?: Usage;
}

/** The ways on of an account when Claude reaches a limit, as the setup shows them (claude_signins). */
export interface ClaudeSignInsState {
    signIns: ClaudeSignIn[];
    /** At the active sign-in's limit go on on the next own one; off by default, switched on by the user. */
    rotate: boolean;
    /**
     * The account's own API key and its fallback; missing for the machine's owner, whose key and rules are the machine
     * settings' (claudeAuth 'both'). The key itself never leaves the machine, only whether one is stored.
     */
    ownKey?: { stored: boolean; fallback: boolean; rule: ClaudeFallback; budgetDayUsd: number; budgetMonthUsd: number; state: KeyFallbackState };
}

/**
 * One ChatGPT sign-in of an account for Codex on a machine (local/src/codex-signins.ts): its own login ('main') or a
 * further one of the same person, signed in by Codex's device code into a folder of its own.
 */
export interface CodexSignIn extends ClaudeSignIn {
    /** E-mail and workspace of a further sign-in's ChatGPT account, as Codex reported them. */
    who?: string;
    /** Its plan as Codex names it (plus, pro, team, …). */
    plan?: string;
}

/** The account's Codex sign-ins on a machine, as the setup shows them (codex_signins). */
export interface CodexSignInsState {
    signIns: CodexSignIn[];
    /** At the active sign-in's limit go on on the next own one; off by default. */
    rotate: boolean;
    /** Codex runs on the machine's OpenAI key: the sign-ins wait until it is back on the subscription. */
    onKey?: boolean;
    /** A further sign-in being added: the device code to enter, or why it failed. */
    adding?: { label: string; state: 'starting' | 'code' | 'failed'; url?: string; code?: string; message?: string };
}

/** An MCP server of the account's Claude Code on a machine (local/src/mcp-servers.ts); `url` without its query. */
export interface McpServerRow {
    name: string;
    /** connected, needs-auth, failed, pending or disabled, as Claude Code says it. */
    status: string;
    url?: string;
    error?: string;
    /** connected: how many tools it offers. */
    tools?: number;
}

export interface McpServersState {
    servers: McpServerRow[];
    /** A change is on its way; the state after it follows. */
    busy?: boolean;
    /** Why the last change failed. */
    error?: string;
    /** A sign-in waits for the user: the service's page. */
    signIn?: { name: string; url: string };
}

/** A change of the Codex sign-ins (codex_signins_save). */
export interface CodexSignInsChange {
    rotate?: boolean;
    /** Starts the device-code sign-in of a further ChatGPT plan of the same person. */
    add?: { label: string };
    /** Ends a sign-in being added, or takes its failure away. */
    cancelAdd?: boolean;
    remove?: string;
    rename?: { id: string; label: string };
}

/** A change of the ways on (claude_signins_save); the key and a token are written, never sent back. */
export interface ClaudeSignInsChange {
    rotate?: boolean;
    /** A further sign-in of the same person: a name and the token `claude setup-token` printed. */
    add?: { label: string; token: string };
    remove?: string;
    rename?: { id: string; label: string };
    /** Not the owner: the account's own key ('' removes it) and its rules. */
    key?: { anthropicKey?: string; fallback?: boolean; rule?: ClaudeFallback; budgetDayUsd?: number; budgetMonthUsd?: number };
}

/** Claude with 'both': whether the sessions run on the key right now, until when, and what the key cost today. */
export interface KeyFallbackState {
    active: boolean;
    /** Unix seconds: back to the subscription. */
    until?: number;
    spentUsd: number;
    /** What the key cost this calendar month (claudeKeyBudgetMonthUsd); missing from backends before 1.5. */
    spentMonthUsd?: number;
    /** The daily or the monthly cap is reached: the sessions wait for the subscription. */
    budgetReached: boolean;
}

export interface ToolCall {
    id: string;
    name: string;
    summary: string;
    ok?: boolean;
    /** Truncated tool output. */
    result?: string;
    /** Sent in the history without `result`: the browser fetches the output when expanded (tool_output). */
    deferred?: boolean;
    durationMs?: number;
    /** While it runs: what the subagent it started does now, in one line (tool_progress); Claude only. */
    progress?: string;
}

/** One step of the checklist a bot keeps while it works; Claude and Codex. */
export interface ChecklistItem {
    id: string;
    text: string;
    status: 'pending' | 'in_progress' | 'completed';
    /** What it does during the step ("Running tests"). */
    active?: string;
}

export interface Attachment {
    name: string;
    type: string;
    size: number;
    /** Path on the machine that has the file (download via file_get). */
    path: string;
    /** Machine the file lives on. */
    machine?: string;
    /** Small preview (data URL) for images. */
    thumb?: string;
    /** Length of a voice recording in milliseconds. */
    durationMs?: number;
}

export interface HistoryEntry {
    /** Unique per entry; machines sync their history by it. */
    id?: string;
    /** A message to someone on another relay: on its way, or given up; missing = arrived (or a chat on this relay). */
    delivery?: 'pending' | 'failed';
    role: 'user' | 'assistant' | 'event';
    text: string;
    ts: string;
    /** assistant: which bot speaks (matters in groups). */
    botId?: string;
    /** user: sender – 'me', a bot id, 'routine:<name>' or 'person:<account id>'; event of a hand-over: the bot's id. */
    from?: string;
    tools?: ToolCall[];
    /** assistant: the checklist as it stood at the end, when the turn worked on one. */
    checklist?: ChecklistItem[];
    attachments?: Attachment[];
    /** true = voice message; `text` is the transcript, the recording is in `attachments`. */
    voice?: boolean;
    /** user: said to this voice assistant outside OpenFolk (Claude, ChatGPT), which passed it on in its own words. */
    via?: string;
    /** user: the app's id of the message (`send` cid), so a copy sent again after a dropped connection is known. */
    cid?: string;
    /** user: when a bot started working on the message (blue ticks). */
    readAt?: string;
    /** user: moved from the queue into this conversation (chatId); runs there instead. */
    movedTo?: string;
    /**
     * user: deleted from the queue before the bot read it, or deleted for good by `message_delete` (then without text and
     * files); kept as a marker for syncing, not shown.
     */
    deletedAt?: string;
    /** user: still waiting when the queue was cleared (stop, new session); the bot never got it. */
    discardedAt?: string;
    /**
     * user: reply to an earlier message of this chat (quote at the top of the bubble). The result of a job quotes the
     * job instead, whose entry is in the chat that answered (`fromChat`).
     */
    replyTo?: Quote;
    /** user, the result of a job: the chat that answered it (a bot's main chat or one of its conversations). */
    fromChat?: string;
    /**
     * assistant, in the chat that worked on another bot's job: the answer went to that bot, into its chat `chatId`; the
     * app folds it into a line like the job (wish of the user, 2026-12-27). Missing on answers from before.
     */
    answerTo?: { botId: string; chatId: string };
    /** event of a hand-over in the bot's chat: the account whose person chat continues it (a link there). */
    person?: string;
    /**
     * The reader of this message likes it. Person chats: the other person for one of 'me', this account for one of
     * theirs; both halves carry it. Bot chats: the user, on a bot's answer; the bot hears of it with the next message.
     * A like taken back stays with `on` false, so the newer `at` wins between machines.
     */
    like?: { on: boolean; at: string };
    /** user, person chats: a card with options from a bot of the sender (ask_person); `text` is its plain fallback. */
    ask?: PersonAsk;
    /** user, person chats: this message is the result of the card with this entry id, released by who chose the option. */
    askResult?: string;
    /**
     * assistant: the result card of a job (send_result, local/src/result-card.ts); `text` then is its plain fallback
     * with everything in it, for apps and machines that do not know the card.
     */
    result?: ResultCard;
    /** event: a point "for you to do" was made or answered (its id; the text is the plain fallback). */
    todo?: string;
    /**
     * event: an open question was taken to a chat of its own (ask_move). In the chat it left: where `to`; in the new one:
     * the chat and entry it comes `from` and what it is `about`, which the bot gets with the first message there.
     */
    askMoved?: { to: string } | { from: string; entryId?: string; about: string };
    /** event: the point has this many items to decide one by one; the app offers to open the card. */
    todoItems?: number;
    /** event: the point `todo` was dropped without a word and woke no bot; the chat's next message tells it (local/src/todos.ts droppedNote). */
    todoDropped?: boolean;
    /** event: a note of the explain mode (tool explain), before or after a change; `botId` wrote it, the apps show it apart from the chat. */
    explain?: 'before' | 'after';
    /** event: "context cleared"; while it is the chat's last entry the app offers to undo it (restart_undo). */
    undo?: 'restart';
    /**
     * event: the turn ended at the subscription's limit and the chat goes on by itself after its reset; while it is the
     * chat's last entry the app offers "Do not continue" (limit_resume_cancel).
     */
    resume?: 'limit';
    /**
     * event: the turn failed because the Claude sign-in on this machine is missing or expired; the app offers to sign
     * in again there (claude_sign_in) right under the error (wish of the user, 2026-12-17).
     */
    signIn?: string;
    /**
     * event: a fresh session of the chat began with this many tokens of context (the bot's base load with the first
     * message, base-load.ts); the app shows it as a small line with "Optimize context" (wish of the user, 2026-12-11).
     */
    baseLoad?: number;
    /**
     * event with baseLoad on a plan: the share (0..1) of the 5-hour and the weekly window one token of that first request
     * cost, about (plan-share.ts planRate); missing while a window has no turns counted (wish of the user, 2026-12-15).
     */
    basePlan?: { fiveHour?: number; sevenDay?: number };
    /** event with baseLoad: the context window then, for the share of it the session starts with. */
    baseMax?: number;
    /**
     * event with baseLoad: what OpenFolk knows the session loaded, listed under the line (wish of the user, 2026-12-14):
     * the parts of the system prompt in characters and the MCP servers (BaseLoad without the measurement).
     */
    baseOf?: { parts: Partial<Record<BasePart, number>>; servers: string[] };
}

/** Tokens and cost of a turn as the engine reports them; a field it does not report stays missing (never estimated). */
export interface TurnUsage {
    inputTokens?: number;
    outputTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    costUsd?: number;
}

/**
 * A bot's turns on one model ('default' = the engine's own): `light` ones had no tool call, a short answer (output
 * reported and under LIGHT_OUTPUT_TOKENS) and no error. Routines and missions are not counted here.
 */
export interface ModelTurns {
    turns: number;
    light: number;
}

/** A turn with less output than this, without tools and error, is "light": a smaller model would likely do. */
export const LIGHT_OUTPUT_TOKENS = 800;

/**
 * What started a turn: the user ('user', also the setup prompts in their name), a routine, a job of another bot
 * ('job', also a group's forward), a mission's cycle, or the chat going on by itself after the subscription's limit.
 */
export const USAGE_SOURCES = ['user', 'routine', 'job', 'mission', 'resume'] as const;
export type UsageSource = (typeof USAGE_SOURCES)[number];

/** Tokens and cost of some turns, and how many. */
export type UsageSum = TurnUsage & { turns: number };

/** One of the costliest turns of a bot in the month (local/src/usage.ts keeps USAGE_TOP of them). */
export interface UsageTop {
    ts: string;
    chatId: string;
    /** The answer's history entry; missing when the turn left none (an error without text). */
    entryId?: string;
    source: UsageSource;
    model?: string;
    usage: TurnUsage;
    /** Number of tool calls. */
    tools: number;
    /**
     * On a subscription (Claude, Codex): its share of the plan's weekly quota in percent, the window's reported fill
     * spread over the turns by weight (plan-share.ts); no dollars then. Missing = not on a plan or window unknown.
     */
    quotaPct?: number;
    /** The engine whose plan it ran on. */
    plan?: 'claude' | 'codex';
}

/** Chats per bot and month kept apart; the smaller ones beyond add up under '*'. */
export const USAGE_CHATS = 50;
/** Costliest turns kept per bot and month. */
export const USAGE_TOP = 10;

/** One bot's month on one machine. The breakdowns are missing on backends before them (2026-12-10). */
export type BotUsageMonth = UsageSum & {
    models?: Record<string, ModelTurns>;
    /** By what started the turns. */
    by?: Partial<Record<UsageSource, UsageSum>>;
    /** By day of the month ('01'…'31', UTC like the month). */
    days?: Record<string, UsageSum>;
    /** By chat (at most USAGE_CHATS, the rest under '*'). */
    chats?: Record<string, UsageSum>;
    /** By routine id. */
    routines?: Record<string, UsageSum>;
    /** The costliest turns, costliest first. */
    top?: UsageTop[];
    /** Tool calls per MCP server (`mcp__<server>__…`): whether the browser tools are used at all. */
    servers?: Record<string, number>;
};

/**
 * The parts of a bot's system prompt OpenFolk knows the size of (local/src/base-load.ts): its own lines ('openfolk'),
 * the house rules, the bot's working instructions, the knowledge index, the folder's CLAUDE.md files with their imports
 * and .claude/rules ('instructions'), Claude Code's memory of the folder (MEMORY.md, Claude only).
 */
export const BASE_PARTS = ['openfolk', 'rules', 'tone', 'knowledge', 'instructions', 'memory'] as const;
export type BasePart = (typeof BASE_PARTS)[number];

/** One instruction file Claude Code loaded into a session, as its getContextUsage names it ('Project', 'User', 'AutoMem' …). */
export interface BaseMemoryFile {
    path: string;
    type: string;
    tokens: number;
}

/** One part of what a bot gets at a session's start, as text (bot_prompt; wish of the user, 2026-12-10). */
export interface BasePreview {
    part: BasePart;
    text: string;
}

/**
 * What a bot carries into every turn before it does anything (plan 2026-12-10-token-management.md, A2). `parts`: in
 * characters, as the prompt stands now, never turned into tokens; `servers`: the MCP servers it gets, whose tool
 * descriptions weigh too; `measured`: the context of the first request of its last fresh session (Claude, Codex),
 * which holds that first message as well.
 */
export interface BaseLoad {
    engine: Engine;
    parts: Partial<Record<BasePart, number>>;
    servers: string[];
    measured?: {
        tokens: number; at: string; model: string;
        /** Claude: the tokens of each line of the skill list in that session (getContextUsage), by SkillEntry.option. */
        skills?: Record<string, number>;
        /**
         * Claude: the instruction files Claude Code really loaded in that session (getContextUsage memoryFiles: CLAUDE.md
         * files, their imports, rules, MEMORY.md) with their tokens; counted, so they replace the estimate of the parts
         * 'instructions' and 'memory' (plan 2026-12-21-grundlast-verschlanken.md, 4).
         */
        memoryFiles?: BaseMemoryFile[];
    };
}

/** Engines whose default model OpenFolk sets in their own settings (local/src/engine-default.ts). */
export const DEFAULT_MODEL_ENGINES = ['claude', 'codex'] as const;
export type DefaultModelEngine = (typeof DEFAULT_MODEL_ENGINES)[number];

/** One month of one machine (local/src/usage.ts): per bot the sums and the turns counted. */
export interface UsageMonth {
    bots: Record<string, BotUsageMonth>;
}

export const HOSTING_PROVIDERS = ['hetzner', 'coolify', 'allinkl', 'github', 'forgejo', 'hetzner-dns', 'cloudflare', 'other'] as const;
export type HostingProvider = (typeof HOSTING_PROVIDERS)[number];

/** Where bots may put things online and with which limits (plan 2026-11-27-hosting-ziele.md). */
export interface HostingTarget {
    id: string;
    kind: 'server' | 'paas' | 'webspace' | 'git' | 'dns';
    provider: HostingProvider;
    label: string;
    /** The provider's API address; only for Coolify, Forgejo and "other" needed, the others have theirs. */
    apiUrl?: string;
    /** The vault entry with the token (marked `gate`, given to no bot). */
    vaultEntryId?: string;
    /** Bots that may use it through the gate; null = all. */
    bots: string[] | null;
    domain?: string;
    parentId?: string;
    limits: {
        /** never: orders that cost are refused; ask: a card each time; allow: free up to the budget. */
        paidOrders: 'ask' | 'allow' | 'never';
        /** The most the orders through OpenFolk may cost per month, EUR. */
        monthlyBudgetEur?: number;
        deleteNeedsApproval: boolean;
    };
    check?: { at: string; ok: boolean; detail: string };
    updatedAt: string;
}

export type HostingTargetInput = Omit<HostingTarget, 'kind' | 'vaultEntryId' | 'check' | 'updatedAt' | 'limits'> & { limits?: Partial<HostingTarget['limits']> };

/** Something ordered through the gate: what, its price per month when ordered, and when it ended. */
export interface HostingOrder {
    id: string;
    targetId: string;
    resource: string;
    resourceId: string;
    type?: string;
    location?: string;
    monthlyEur?: number;
    at: string;
    botId: string;
    deletedAt?: string;
    updatedAt: string;
}

/** A task of the tasks.md in a bot's folder (local/src/tasks-file.ts); the file is the source, the app only reads it. */
export interface TaskItem {
    /** `#<number>` where the file numbers its tasks, otherwise a hash of the title. */
    key: string;
    /** Line in the file, 1-based. */
    line: number;
    checked: boolean;
    /** `- [/]` (or `- [~]`): begun and not finished; the board shows it under "In progress". */
    doing?: boolean;
    num?: number;
    /** `[UI]` in front of the title, without brackets. */
    tag?: string;
    /** Emoji markers between number and title (🔁 ⏸ ⏳ ...). */
    marks?: string[];
    title: string;
    /** 1 critical, 2 high, 3 medium, 4 low: a marker of its own ("!2", "P2"), else the block's; done ones keep the block they came from. */
    prio?: number;
    /** Due date `YYYY-MM-DD` from the task's first line ("📅 2026-12-20"). */
    due?: string;
    /** Marked "@du" / "@you": it waits for the person. */
    you?: boolean;
    /** The people it is assigned to, by name ("👤 Sven, Anna" in its first line). */
    who?: string[];
    /** The goals it pays into, by the key in a goals.md ("🎯 SaaS" or "🎯 SaaS, Reach" after the title). */
    goals?: string[];
    /** Its quadrant of the Eisenhower matrix ("🧭 A" after the title); missing: not sorted in. Where set, it outranks `prio`. */
    quadrant?: Quadrant;
    /** A point of ask_user: the id of its Todo (in a hidden comment of the line). */
    todo?: string;
    /** The day it was ticked off, `YYYY-MM-DD` ("✅ 2026-12-06"); after 14 days it moves to the tasks-done.md. */
    doneAt?: string;
}

/** A `## ` block of the tasks.md, in the order of the file; `done` for the block of finished ones. */
/** A plan of the bot's folder (`.claude/plans/`, wish of the user 2026-12-10): listed under "Plans" in the tab "Tasks". */
export interface PlanItem {
    /** Path in the bot's folder, `.claude/plans/…` (a plan that is a folder: its main file). */
    file: string;
    /** Its first `# ` heading, else the name without the date. */
    title: string;
    /** `YYYY-MM-DD` from the start of its name. */
    date?: string;
    /** Marked "Status: done" / "Status: erledigt" near its top. */
    done: boolean;
}

/** A important and urgent, B important, C urgent, D neither. */
export const QUADRANTS = ['A', 'B', 'C', 'D'] as const;
export type Quadrant = (typeof QUADRANTS)[number];

/** What a goal aims at and where it stands, for the year or one quarter alone; missing: not given. */
export interface GoalValue {
    target?: number;
    actual?: number;
}

/** A goal of the goals.md in a bot's folder (local/src/goals-file.ts), above the tasks on the tab "Tasks". */
export interface GoalItem extends GoalValue {
    /** One word; a task names it with "🎯 key", upper and lower case alike. */
    key: string;
    name: string;
    year?: number;
    unit?: string;
    /** Less is better: reached while the actual value is not above the target. */
    atMost?: boolean;
    /** Q1 to Q4. */
    quarters: GoalValue[];
    /** The day the actual values are from, `YYYY-MM-DD`. */
    asOf?: string;
    note?: string;
    /** Labels of fields whose value could not be read. */
    problems?: string[];
}

export interface TaskBlock {
    name: string;
    done: boolean;
    /** The priority its heading stands for (Critical/Kritisch … Low/Niedrig); missing for "Plans", "Later" and the like. */
    prio?: number;
    tasks: TaskItem[];
}

/** A change the user asked for; the bot writes it into the file in a conversation of its own. */
export type TaskChange = { id: string } & (
    | { action: 'add'; title: string; text?: string; block: string; /** `YYYY-MM-DD` */ due?: string; /** Key of a goal it pays into. */ goal?: string; quadrant?: Quadrant }
    | { action: 'delete'; key: string; title: string }
    | { action: 'move'; key: string; title: string; block: string }
    /** Set the due date (`YYYY-MM-DD`) or, with '', take it away. */
    | { action: 'due'; key: string; title: string; due: string }
    /** Assign it to these people by name ("👤 …"); [] takes the assignment away. */
    | { action: 'assign'; key: string; title: string; who: string[] }
    /** A new title and/or description (Markdown, '' takes it away). */
    | { action: 'edit'; key: string; title: string; newTitle?: string; text?: string }
    | { action: 'create' }
);

/** Bounds of a card with items (ask_user): characters each, `total` for all items of a card together. */
export const PERSON_ASK_LIMITS = { title: 200, text: 2000, info: 4000, options: 6, label: 200, hint: 300, instruction: 4000, bot: 60, result: 20_000 };

export interface PersonAskOption {
    /** A, B, C … */
    id: string;
    label: string;
    hint?: string;
    /** What one of the receiver's bots does if they choose this option and a bot for it. */
    instruction?: string;
    /** The bot the sender suggests for it, by name or field; the sender does not know the receiver's bots. */
    bot?: string;
}

/**
 * A card in a person chat (ask_person, local/src/person-ask.ts). Title, text and options travel; everything below
 * belongs to one side and never leaves it, except the answer, which goes back as `person_ask_answer`.
 */
export interface PersonAsk {
    title: string;
    text?: string;
    /** Background for whoever is unsure, folded away; travels like the text. */
    info?: string;
    options: PersonAskOption[];
    /** Once only; `option` null = declined. */
    answer?: { option: string | null; at: string };
    /** Receiver: the bot working on the chosen instruction. `done`: its `result` waits for the receiver's release. */
    run?: { botId: string; chatId: string; job: string; state: 'working' | 'done' | 'sent' | 'kept' | 'failed'; result?: string };
    /** Sender: the bot's chat the card came from; answer and result go on there. `card`: the user passed on a question, the answer is advice on it. */
    source?: { botId: string; chatId: string; card?: { id: string; question: string } };
    /** Sender: when the result came. */
    resultAt?: string;
    /** The last change of the fields above; between an account's machines the newer one wins. */
    at?: string;
}

export const TODO_ITEM_LIMITS = { items: 40, id: 60, title: 200, context: 2000, info: 4000, text: 5000, options: 6, option: 200, hint: 300, total: 100_000, note: 2000 };

/** One thing to decide on a card of ask_user: a wording to release (`text`) or a choice (`options`), never both. */
export interface TodoItem {
    /** The bot's own id, or the item's number on the card. */
    id: string;
    /** Its number on the card, kept when others are withdrawn. */
    n: number;
    title: string;
    /** What it is about and what the bot recommends (Markdown). */
    context?: string;
    /** The exact wording to release, plain text. */
    text?: string;
    /** `id`: A, B, C … */
    options?: { id: string; label: string; hint?: string }[];
    /** The option the bot recommends. */
    recommended?: string;
    /** Background and consequences for whoever is unsure, folded away (Markdown). */
    info?: string;
}

/** The person's decision on an item: `text` with "changed" (the whole new wording), `option` with "chosen". */
export interface TodoItemAnswer {
    id: string;
    decision: 'approved' | 'changed' | 'dropped' | 'chosen';
    text?: string;
    option?: string;
}

/** A point a bot needs the person to do (ask_user, local/src/todos.ts): a task "@du" / "@you" of its tasks.md. */
export interface Todo {
    id: string;
    botId: string;
    /** The chat it came from; the answer wakes the bot there. */
    chatId: string;
    title: string;
    /** What to do, step by step (Markdown). */
    steps: string;
    link?: string;
    /** The job that made it waits for it and goes on once it is done. */
    blocks?: boolean;
    /** The chat that asked, once the user took the card to a chat of its own (ask_move); `chatId` is that one then. */
    askedIn?: string;
    /** Made in a job of another bot: that bot hears of the answer too. */
    origin?: { botId: string; chatId: string };
    state: 'open' | 'done' | 'dropped';
    /** The person's short answer (done) or reason (dropped). */
    answer?: string;
    /** Things to decide one by one, and the decisions so far (local/src/todo-items.ts). */
    items?: TodoItem[];
    answers?: TodoItemAnswer[];
    /** How many items the card was made with; set without `items` where the bot's machine does not have them. */
    itemCount?: number;
    /** The ids of the bot's earlier cards this one took the place of: an app showing one of them goes on here. */
    replaced?: string[];
    /** Background for whoever is unsure, folded away (Markdown); only on the machine that made the point. */
    info?: string;
    deferred?: AskDeferred;
    advice?: AskAdvice[];
    createdAt: string;
    updatedAt: string;
    resolvedAt?: string;
}

/**
 * A notification of the panel "Notifications" (local/src/notifications.ts): every push the backend sends, kept per
 * account whether a device got it or not. `updatedAt` is `ts`, after reading `readAt`, so the newer read wins in sync.
 */
/** Hours in which a finished routine makes no push of its own, as "HH:MM"; at `to` one push names them all. */
export interface QuietHours { from: string; to: string }
/** One routine in the digest, with how its last run in those hours ended. */
export interface DigestItem { routineId: string; botId: string; name: string; status: 'ok' | 'error' | 'missed'; error?: string; chatId: string; entryId?: string }
export interface RoutineDigest {
    /** Failed and missed ones first. */
    items: DigestItem[];
    /** Routines that ran and had nothing to report. */
    quiet: number;
}

export interface AppNotification {
    id: string;
    /** 'git': a repo the fast-forward had to leave (diverged, or open changes on the incoming files); never a push. */
    kind: PushKind | 'git';
    /** kind 'routine': what the routines did in the quiet hours (routine-digest.ts), for the panel at the top of the app. */
    digest?: RoutineDigest;
    /** kind 'git': the repo's folder, for the job "bring it up to date" the app prepares in the bot's chat. */
    repo?: string;
    title: string;
    body: string;
    /** Relative link as in the push, e.g. /?chat=hub */
    url: string;
    chatId?: string;
    botId?: string;
    /** The message the push was about (an answer), to jump to. */
    entryId?: string;
    ts: string;
    readAt?: string;
    updatedAt: string;
}

/** One check of a result card; `ran`: its command ran in that turn and `output` is that call's real output. */
export interface ResultCheck {
    name: string;
    command?: string;
    output: string;
    ok: boolean;
    ran: boolean;
}

export interface ResultCard {
    title: string;
    links: { label: string; url: string }[];
    checks: ResultCheck[];
    /** What the turn cost, from the engine; missing when it does not say. */
    costUsd?: number;
    /** Tokens of the turn, from the engine; missing when it does not say. */
    usage?: TurnUsage;
    /** Claude on its subscription: the cost is the engine's figure at API prices, not a bill. */
    subscription?: boolean;
    /**
     * On a subscription (Claude, Codex): its share of the plan's weekly quota in percent, the window's reported fill
     * spread over the turns by weight (plan-share.ts); no dollars then. Missing = not on a plan or window unknown.
     */
    quotaPct?: number;
    /** The engine whose plan it ran on. */
    plan?: 'claude' | 'codex';
    durationMs?: number;
    /** The bot's full answer, shown unfolded on request. */
    text: string;
}

/** Quoted message: copy of sender and (truncated) text, so the quote stays readable without the message. */
export interface Quote {
    id: string;
    /** 'me' or bot id */
    from: string;
    text: string;
    /** Forwarded from another chat: the text stays whole (up to FORWARD_TEXT_MAX), the bot reads it as content. */
    forwarded?: boolean;
    /** Forwarded: title of the chat it came from, as shown at the time. */
    origin?: string;
    /** Forwarded: id of that chat, so a tap on the quote opens it at the message (not sent into a person chat). */
    originChat?: string;
}

/** A reply quotes a reminder of the message; a forward carries the message itself. */
export const QUOTE_TEXT_MAX = 300;
export const FORWARD_TEXT_MAX = 20000;

export interface QuestionOption {
    label: string;
    description: string;
    /** What the choice would look like (Markdown), below "More". */
    preview?: string;
}

export interface Question {
    question: string;
    header: string;
    multiSelect: boolean;
    options: QuestionOption[];
    /** What it is about, shown with the question (Markdown). */
    context?: string;
    /** Background and consequences for whoever is unsure, folded away (Markdown). */
    info?: string;
    /** The label of the option the bot recommends. */
    recommended?: string;
}

/** An open question the user put off (local/src/asks.ts); nothing reminds of it. */
export interface AskDeferred { at: string }

/** Advice on an open question the user passed on; only they decide. */
export interface AskAdvice {
    /** A bot's id or a person chat (`p:<id>`). */
    from: string;
    /** Which question of the card: its text, or the id of an item. */
    question: string;
    /** Asked, no answer yet. */
    pending?: boolean;
    /** The job of the bot asked. */
    job?: string;
    text?: string;
    /** The letter of the option advised. */
    option?: string;
    at: string;
}

/** Open request of a bot: tool approval or multiple-choice questions. */
export interface Approval {
    id: string;
    chatId: string;
    botId: string;
    kind: 'tool' | 'question';
    tool: string;
    summary: string;
    /** Details (command, path, diff excerpt) for the approval card. */
    detail: string;
    questions?: Question[];
    ts: string;
    /** Machine the bot waits on (the answer must go there). */
    machine?: string;
    /** The card may offer "always for this bot" (a foreign MCP tool, Bot.allowedTools). */
    rememberable?: boolean;
    /** A warning line on the card (policy.ts approvalRisk); absent for none, and from older backends. */
    risk?: ApprovalRisk;
    /**
     * A bot proposes a new account (create_account): "Apply" makes it with "account_create" from the user's own device,
     * since only an admin's device may, and the answer carries its id as `answers.account`.
     */
    account?: { name: string; reach?: Reach; machines?: string[] };
    /**
     * A bot proposes a new name or picture ('' = none) for the account it works in (set_account): "Apply" sends
     * "account_update" from the user's own device, and the answer carries the account's id as `answers.account`. Not
     * in `account`, from which an older app would make a new account.
     */
    accountChange?: { id: string; name?: string; avatar?: string };
    /**
     * A question the bot no longer waits for (time limit, stop, a new message, a restart): the card stays open until the
     * user answers or cancels it (wish of the user, 2026-12-14 and 2026-12-26); an answer then reaches the bot as a new message.
     */
    late?: boolean;
    /** The card of a routine that waits for approval (Routine.pending), for its schedule in words. */
    routineId?: string;
    /** Asked during a job of another bot: the chats waiting for it, the first giver first (JobOrigin.chats; Bot.gatherAsks). */
    jobChats?: string[];
    /** Questions only: as on Todo. */
    askedIn?: string;
    /** Questions only (local/src/asks.ts). */
    deferred?: AskDeferred;
    advice?: AskAdvice[];
}

/** What an approval card warns about: cannot be undone, leaves this machine, changes sign-in or security. */
export type ApprovalRisk = 'irreversible' | 'leaves' | 'security';

export interface UsageWindow {
    /** Utilization 0..1 */
    utilization: number;
    /** Unix seconds */
    resetsAt?: number;
}

export interface Usage {
    status: 'allowed' | 'allowed_warning' | 'rejected';
    fiveHour?: UsageWindow;
    sevenDay?: UsageWindow;
    /** With status 'rejected': when it continues (Unix seconds). */
    resetsAt?: number;
    /** Weekly windows of single models the plan limits separately (e.g. Fable), as the server names them; Claude only. */
    models?: ModelWindow[];
    /** The usage credits (extra usage) of the sign-in, as far as Claude reports them; missing = nothing reported. */
    overage?: UsageOverage;
    /** Claude or Codex with several sign-ins of the account (ClaudeSignIn, CodexSignIn): which runs now ('' = the own login) and all of them, each with its own windows. */
    signIn?: string;
    signIns?: ClaudeSignIn[];
    updatedAt: string;
}

/**
 * Usage credits of a Claude sign-in (Team and Enterprise seats, Anthropic's "extra usage"): bought in advance at API
 * prices, used by Claude Code once the seat's limit is reached, in the same session. Claude only (local/src/overage.ts).
 */
export interface UsageOverage {
    /** The turns run on the credits right now (the seat's own limit is reached). */
    active: boolean;
    /** Whether the credits may be used: 'rejected' = no (see disabledReason), 'allowed_warning' = nearly used up. */
    status?: 'allowed' | 'allowed_warning' | 'rejected';
    /** Anthropic's reason why the credits cannot be used, e.g. out_of_credits, member_zero_credit_limit. */
    disabledReason?: string;
    /**
     * The reason in short where it is worth telling: 'empty' (used up), 'off' (not allowed for this seat or member);
     * missing for a plan without credits (a personal plan).
     */
    reason?: 'empty' | 'off';
    /** Unix seconds: when the credits' own limit resets. */
    resetsAt?: number;
    /** What the turns on the credits cost this calendar month, at API prices as the engine reports them (an estimate of the bill). */
    spentMonthUsd?: number;
}

export interface ModelWindow extends UsageWindow {
    name: string;
}

export interface Routine {
    id: string;
    botId: string;
    name: string;
    /**
     * Cron expression with 5 fields (minute hour day month weekday), local time of the machine; empty = no schedule,
     * only for a routine with `hook` (it runs when called from outside).
     */
    cron: string;
    prompt: string;
    enabled: boolean;
    /** If no suitable machine is awake, the relay wakes one; it shuts down again afterwards. */
    wake?: boolean;
    /** Started from outside by a call to its webhook address (hooks.ts); missing = only by schedule and by hand. */
    hook?: RoutineHook;
    /** The webhook's address, computed by the backend when it sends the list (the relay's public one); never stored. */
    hookUrl?: string;
    /**
     * Started when an engine's subscription reaches its limit or when that limit is reset again (local/src/limits.ts),
     * on the machine whose subscription it is; missing = not.
     */
    trigger?: RoutineTrigger;
    /**
     * Model for this routine's runs only, of the bot's engine; missing = the bot's model. A model of another engine
     * (the bot changed engines since) is ignored, the run takes the bot's.
     */
    model?: string;
    /**
     * With `model`: the chat a run leaves behind (its own after a question, or that of `ownChat`) stays on the routine's
     * model. Missing = it goes on with the bot's model after the run (wish of the user, 2027-01-01). Never the main chat's.
     */
    keepModel?: boolean;
    /**
     * Command run in the bot's folder before each run, without a model (local/src/routine-check.ts): exit 0 = run, its
     * output goes into the prompt; exit 1 = nothing to do, no run; else an error. A bot sets it only after an approval card.
     */
    check?: string;
    /**
     * The credentials the check gets, by name (vault entries and the folder's .env); empty = none, missing = all the
     * bot's. Only for the check's command: the bot itself keeps all of them.
     */
    checkVault?: string[];
    /**
     * When the check finds nothing to do (exit 1), a short fixed note goes into the bot's main chat: the routine's name
     * and what the check said, without a model and without a push. Missing = silent (the default).
     */
    notifySkipped?: boolean;
    /**
     * Only the command (`check`) runs, no model: exit 0 = done. When it fails (another exit code, a timeout), the bot
     * takes over with the instruction and what the command said; without an instruction the run only fails.
     */
    commandOnly?: boolean;
    /**
     * A run missed because the backend was not running (machine off, asleep, a restart) is made up for once when it is
     * back, the same day and only when the next run is further away (missedRun in local/src/routines.ts). Missing = not:
     * a routine that shuts the machine down in the evening must not run when it is switched on again.
     */
    catchUp?: boolean;
    /**
     * The runs' messages go into a chat of the routine's own (Conversation.routine) instead of the main chat (wish of the
     * user, 2026-12-27). Each run starts that chat's session anew, so a message there goes on from the last run.
     */
    ownChat?: boolean;
    /**
     * With `ownChat`: an existing chat of the bot (chatId) the runs report in instead of one made for the routine (wish of
     * the user, 2027-01-01). Its session is the user's: each run works beside it, and the next message there brings the
     * last report along (routineNote). Deleted, the routine makes a chat of its own. '' in a routine_save = none.
     */
    chat?: string;
    /** A failed run is tried once more after a few minutes. Missing = not: a run may have done half of its work. */
    retry?: boolean;
    /**
     * Every finished run is posted there as JSON by the backend itself (routine-result.ts), not through the relay; a
     * webhook call's `callback` query parameter replaces it for its run when it has the same origin.
     */
    resultUrl?: string;
    /** "Do not suggest again" for the model the routine ran on (as Bot.modelHintOff). */
    modelHintOff?: string;
    /**
     * Each run starts an empty session of its own instead of the bot's main chat with its whole history (token
     * management, 2026-12-10); the messages still show in the main chat. Ignored since 2026-12-17: every routine runs
     * so (decided by the user), the field only remains in routines saved before.
     */
    fresh?: boolean;
    /**
     * Came from the folder's routines.md as a new routine ('new') or with a new check ('check') and waits for the user's
     * approval in the app (routine_approve); until then it runs neither by schedule, webhook, wake nor by hand.
     */
    pending?: 'new' | 'check';
    /** The user declined the card of the waiting routine: the fingerprint of what they saw (local/src/routine-cards.ts); a change asks again. */
    declined?: string;
    lastRun?: string;
    lastStatus?: 'ok' | 'error' | 'running' | 'skipped';
    /** The last runs, newest first (at most 20); travels with the routine to the other machines. */
    runs?: RoutineRun[];
    /** Next due time (ISO) of an active routine, computed by the backend when it sends the list; never stored. */
    nextRun?: string;
    updatedAt: string;
}

export interface RoutineRun {
    start: string;
    /** Missing while it runs. */
    end?: string;
    /**
     * 'skipped': the routine's check found nothing to do, no model ran. 'missed': the backend was not running at the due
     * time (`start`) and the run was not made up for.
     */
    status: 'ok' | 'error' | 'running' | 'skipped' | 'missed';
    /** For 'missed': how many runs in a row, `start` being the last; missing = one. */
    missed?: number;
    /** The run made up for one missed at this time (Routine.catchUp). */
    dueAt?: string;
    /** The second try after a failed run (Routine.retry). */
    retry?: boolean;
    error?: string;
    /** What the check said when it skipped the run (shortened), or the bot's note on a `quiet` one. */
    note?: string;
    /** The bot ended the run with nothing_new: a line in the chat instead of an answer, no push. */
    quiet?: boolean;
    /** History entry in the bot's main chat (or `chatId`): the answer, or the routine's message while there is none. */
    entryId?: string;
    /** The conversation the run went on in because it asked the user something; missing = the main chat. */
    chatId?: string;
    /** The model the run was started with ('default' = the engine's own); missing on older runs. */
    model?: string;
    /** Tokens and cost as the engine reported them, the number of tool calls; missing = not reported. */
    usage?: TurnUsage;
    /** The run was on the Claude subscription: its cost is at API prices, not billed. */
    subscription?: boolean;
    /**
     * On a subscription (Claude, Codex): its share of the plan's weekly quota in percent, the window's reported fill
     * spread over the turns by weight (plan-share.ts); no dollars then. Missing = not on a plan or window unknown.
     */
    quotaPct?: number;
    /** The engine whose plan it ran on. */
    plan?: 'claude' | 'codex';
    tools?: number;
    /** Started by a call to the routine's webhook; missing = by schedule or by hand. */
    via?: 'hook';
    /** Posting the result to the routine's `resultUrl` failed, with why; missing = sent or nothing to send. */
    resultError?: string;
}

/**
 * A routine's webhook. The address `<relay>/hook/<token>` starts it; the relay knows only the token's hash. Without
 * `payload` the relay passes on only that it was called, with it the call itself (method, a few headers, body), which
 * the relay then sees: the one case in which content from outside crosses the relay in the clear (AGENTS.md, rule 1).
 */
export interface RoutineHook {
    token: string;
    /** Pass the call's content to the bot; otherwise the bot only learns that it came and fetches details itself. */
    payload?: boolean;
    /** Key of the signature GitHub, Forgejo and Gitea send (HMAC-SHA256 of the body); never leaves the backends. */
    secret: string;
    /** Only signed calls start the routine (needs `payload`, the signature covers the body). */
    signed?: boolean;
}

/** What the editor asks for: missing = unchanged, null = no webhook, `renew` = a new address and key. */
export interface RoutineHookInput {
    payload?: boolean;
    signed?: boolean;
    renew?: boolean;
}

/** The engines whose subscription has limits OpenFolk learns of (5-hour and weekly windows). */
export const LIMIT_ENGINES = ['claude', 'codex'] as const;
export type LimitEngine = (typeof LIMIT_ENGINES)[number];

/** A routine's trigger: the limit of `engine`'s subscription reached ('limit') or reset again ('reset'). */
export interface RoutineTrigger {
    event: 'limit' | 'reset';
    engine: LimitEngine;
}

/** `check`: '' removes it, missing leaves it as it is; `trigger` the same with null. */
export type RoutineInput = Omit<Routine, 'lastRun' | 'lastStatus' | 'runs' | 'nextRun' | 'updatedAt' | 'hook' | 'hookUrl' | 'trigger' | 'pending' | 'declined' | 'checkVault'> & { hook?: RoutineHookInput | null; trigger?: RoutineTrigger | null; /** null = all the bot's again, missing = unchanged */ checkVault?: string[] | null };

/** A routine's webhook as the backends report it to the relay: the token only as its hash, no prompt. */
export interface HookEntry {
    /** SHA-256 of the token, hex. */
    hash: string;
    routineId: string;
    /** The bot's machine; empty = any awake machine of the account. */
    machine: string;
    /** Wake the machine when it is off (the routine's `wake`). */
    wake: boolean;
    /** The relay passes the call on (method, some headers, body); otherwise only that it came. */
    payload: boolean;
}

/** A webhook call as the relay passes it on (only for a hook with `payload` or `signed`). */
export interface HookCall {
    method: string;
    /** The query string without '?', may be empty. */
    query: string;
    /** Lower-case names, only those that say what came and who signed it (relay/src/hooks.ts). */
    headers: Record<string, string>;
    /** UTF-8, at most HOOK_BODY_MAX bytes. */
    body: string;
}

/**
 * The account's connector for voice assistants (Claude, ChatGPT) as a backend reports it to the relay: the address
 * `<relay>/mcp/<token>` only as the token's hash, and the machine of the lead of all bots ('' = any awake one).
 */
export interface McpEntry {
    hash: string;
    machine: string;
}

/** What of the connector is called: the MCP server itself, a step of its OAuth sign-in, or one of its two descriptions. */
export type McpPart = 'mcp' | 'authorize' | 'token' | 'register' | 'resource' | 'server';

/** A call to the connector as the relay passes it on; the relay sees it in the clear and keeps nothing (docs/internals/remote-mcp.md). */
export interface McpCall {
    part: McpPart;
    method: string;
    /** Without the "?". */
    query: string;
    /** Lower-case names, only the ones the backend needs (relay/src/assistants.ts). */
    headers: Record<string, string>;
    body: string;
}

/** The backend's answer; the relay passes on only the headers it knows. */
export interface McpAnswer {
    status: number;
    headers: Record<string, string>;
    body: string;
}

/** Largest body the relay takes for a call to the connector. */
export const MCP_BODY_MAX = 128 * 1024;

/** A voice assistant connected to the account, without its tokens. */
export interface AssistantView {
    id: string;
    /** What it calls itself; `host` is where its sign-in went, which it cannot make up. */
    name: string;
    host: string;
    createdAt: string;
    lastUsed?: string;
    /** May answer approval cards; missing = yes. */
    approvals?: boolean;
}

/** Setup › App › "OpenFolk as an MCP server". `reach`: 'local' = the relay cannot be reached from the internet, 'old' = it does not know connectors yet. */
export interface AssistantsView {
    /** The connector's address; missing = switched off. */
    url?: string;
    reach: 'ok' | 'local' | 'old';
    list: AssistantView[];
}

/** Largest body the relay takes for a webhook. */
export const HOOK_BODY_MAX = 64 * 1024;

/**
 * A planned run of a routine with `wake`, as the backends report it to the relay. The relay only knows time and
 * machine, not the prompt; it wakes the machine shortly before if it is off.
 */
export interface WakeEntry {
    routineId: string;
    /** Due time (ISO, UTC); the backends convert the routine's local time. */
    at: string;
    /** The bot's machine; empty for a bot not placed yet = the alphabetically first one the wake service knows. */
    machine: string;
    /** Wake `machine` even if another machine is awake; true whenever `machine` is set. */
    machineOnly: boolean;
}

// ---- Knowledge: facts that bots and users keep permanently ----

/** Who sees the knowledge: one bot, all bots of a working folder, the members of a group or everyone. */
export type KnowledgeScope = 'bot' | 'folder' | 'group' | 'all';

export const KNOWLEDGE_TYPES = ['user', 'workstyle', 'project', 'reference', 'note'] as const;
export type KnowledgeType = (typeof KNOWLEDGE_TYPES)[number];

/** Storage of a scope; `key` = bot id, folder key or group id, empty for 'all'. */
export interface KnowledgeLocation {
    scope: KnowledgeScope;
    key: string;
}

/** A fact as another one names it. */
export interface KnowledgeRef {
    location: KnowledgeLocation;
    name: string;
}

/** A [[name]] in a fact's text; without `location` no fact of that name is in sight. */
export interface KnowledgeLink {
    name: string;
    location?: KnowledgeLocation;
}

/** How often bots read a fact, counted on the bot's machine (knowledge-use.ts); machines count for themselves. */
export interface KnowledgeUse {
    count: number;
    /** ISO time of the last read */
    last: string;
    /** reads per bot id */
    bots: Record<string, number>;
    /** the latest reads, newest first */
    recent: { at: string; botId: string; chatId: string }[];
}

export interface KnowledgeFact {
    /** Slug a-z0-9-, also the file name */
    name: string;
    /** One line; listed in the index in the system prompt */
    description: string;
    type: KnowledgeType;
    text: string;
    updatedAt: string;
    /** Worked out for the bot info, never stored or synced: the [[links]] of the text, the facts naming this one, its use. */
    links?: KnowledgeLink[];
    backlinks?: KnowledgeRef[];
    use?: KnowledgeUse;
}

/** A scope as the bot info shows it. */
export interface KnowledgeSection {
    location: KnowledgeLocation;
    /** Display name, e.g. "Folder /home/me/x" or "Group Website team" */
    title: string;
    facts: KnowledgeFact[];
}

/** At most this many characters of a pasted "Import memory" answer; the frame check refuses more. */
export const KNOWLEDGE_IMPORT_MAX = 100_000;
/** Why an imported fact was left out: its name is taken, it looks like a key, it is malformed, the scope is full. */
export type KnowledgeImportSkip = 'exists' | 'secret' | 'invalid' | 'full';

/** The templates a new RULES.md is made of (local/src/rules.ts). */
export const RULES_BLOCKS = ['security', 'privacy', 'outside', 'ai'] as const;
export type RulesBlock = typeof RULES_BLOCKS[number];

/** A skill of the bot's page; `from` is the folder above or the plugin, `engine` the one whose user folder holds it. */
export interface SkillEntry {
    name: string;
    description: string;
    source: 'folder' | 'parent' | 'user' | 'plugin';
    from?: string;
    engine?: Engine;
    /** The skill's own folder name in its skills folder, which skill_delete names; a plugin's skills have none (not deletable). */
    key?: string;
    /** 'command': a slash command of Claude Code (.claude/commands, key = its file below that folder); missing: a skill. */
    kind?: 'command';
    /** What a new chat gets to run it (files.ts runText): "/name" for Claude, a sentence for other engines. */
    run?: string;
    /** Its name in Claude Code's `skills` option and in Bot.skillsOff: the name, a plugin's as "plugin:name". */
    option?: string;
    /** Switched off for this bot (Bot.skillsOff). */
    off?: true;
    /** Tokens its line in the skill list weighed at the bot's last fresh Claude session, as Claude Code counted it. */
    tokens?: number;
}

/** What the app asks of a skill of the catalog; `install` also completes one that lacks a part. */
export type SkillOfferAction = 'install' | 'update' | 'remove';

/**
 * A skill of the catalog (local/src/skill-catalog.ts) and where it stands for the account on one machine. It is
 * installed for every bot of the account there, per engine in its user folder.
 */
export interface SkillOffer {
    id: string;
    texts: Record<Language, { title: string; summary: string }>;
    license: string;
    /** Page of the checked state on GitHub, and its commit. */
    source: string;
    commit: string;
    /**
     * available: nowhere yet; incomplete: ours, but an engine or the Python environment is missing; update: ours in an
     * older state; changed: ours, changed by somebody and therefore left alone; taken: another skill has the name.
     */
    state: 'available' | 'working' | 'installed' | 'incomplete' | 'update' | 'changed' | 'taken';
    /** What runs right now (working). */
    step?: 'python' | 'packages' | 'files' | 'remove';
    /** Why the last action failed, until the next one. */
    error?: string;
    /** Per engine: free, ours, ours but changed, or another skill of that name (`path`). */
    places: { engine: 'claude' | 'codex'; state: 'free' | 'ours' | 'changed' | 'other'; path: string }[];
    /** Whether the skills' own Python environment is set up. */
    python: boolean;
    /** Programs that add something, with the command that installs each on this machine. */
    programs: { name: 'tesseract' | 'poppler'; found: boolean; command: string }[];
}

/**
 * A connector (MCP server) of a bot's Claude sessions with where it comes from (files.ts connectorListFor): OpenFolk's
 * own tools, the bot's browser, the folder's .mcp.json, Claude Code's user config for this folder or for every folder,
 * and the claude.ai connectors of the signed-in account, one entry each with whether the bot has it (Bot.connectors;
 * before 2026-12-27 one entry for all of them, without `on`).
 */
export interface ConnectorEntry {
    name: string;
    source: 'openfolk' | 'browser' | 'folder' | 'userProject' | 'user' | 'claudeAi';
    /** A claude.ai connector: whether the bot has it. */
    on?: boolean;
    /** … but the machine's switch for all of them is off, so it reaches the bot only once that is on. */
    waiting?: true;
}

export interface BotInfo {
    skills: string[];
    /**
     * The skills one per row with where each comes from (files.ts skillsOf; wish of the user, 2026-12-10): the bot's
     * folder, a folder above it (Claude Code reads them up to the repository's root), the engine's user folder or a
     * plugin. Missing before 2026-12-10, then `skills` alone.
     */
    skillList?: SkillEntry[];
    /** The skills of the catalog for "Add skill" (admins only); missing from older backends. */
    skillOffers?: SkillOffer[];
    /** The connectors (MCP servers) its Claude sessions get, by name (files.ts connectorsFor); missing before 2026-12-10. */
    connectors?: string[];
    /** The same with their sources, for the block "Connectors" of the bot's page (2026-12-16); missing before, then `connectors`. */
    connectorList?: ConnectorEntry[];
    claudeMd: string;
    /**
     * The user's RULES.md files that hold for the bot's folder, the outermost first, as they stand in its prompt
     * (rules.ts); empty = OpenFolk's basic rules hold. Missing from backends before 2026-12-08.
     */
    rules?: { path: string; text: string; cut: boolean }[];
    /** Folders where "rules_create" may write a RULES.md: the bot's own and those above it without one, innermost first. */
    rulesPlaces?: string[];
    /** What the heads of those files enforce (rules-hard.ts); missing without any. */
    rulesHard?: { denyPaths: string[]; alwaysAsk: string[]; allowedHosts: string[] | null };
    /** Knowledge the bot sees: its own, folder, groups, all */
    knowledge: KnowledgeSection[];
    routines: Routine[];
    sessionId?: string;
    messages: number;
    /** This month's tokens and cost of the bot on its machine (usage.ts); missing from older backends or without any. */
    usage?: TurnUsage & { turns: number };
    /** Its CV (career.ts); missing from older backends. */
    career?: Career;
}

/** A session running on the machine in VS Code or in the terminal (not from a bot). */
export interface VscodeSession {
    id: string;
    /** Missing = Claude Code; 'codex' = a thread of Codex (VS Code extension or CLI). */
    engine?: 'codex';
    /** Custom title, summary or first message */
    title: string;
    firstPrompt: string;
    /** The last message of the user or of Claude with its line breaks, up to 4000 characters, for a preview (missing where unknown, Codex). */
    last?: string;
    /** Last change (ISO) */
    lastModified: string;
    /** Transcript size in bytes */
    size: number;
    origin: 'vscode' | 'terminal';
    /**
     * Subfolder of the bot in which the session was started; missing = the bot's folder. In the machine-wide list
     * always the working folder.
     */
    folder?: string;
    /** A Claude process has the session open right now (VS Code starts it with --resume=<id>). */
    open: boolean;
    /** Claude is in the middle of an answer according to the transcript. */
    working: boolean;
    branch?: string;
}

/** A slash command Claude Code offers in a bot's folder: the user's, the project's, a plugin's or a chosen built-in one. */
export interface BotCommand {
    /** Without the leading slash, e.g. 'release' or 'plugin:skill'. */
    name: string;
    description: string;
    /** e.g. '<version>'; '' = no arguments named */
    argumentHint: string;
}

/** Stands for any chat of another account of the machine in GitRepo's `chats`. */
export const OTHER_ACCOUNT_CHAT = '*';

/** A commit not pushed yet. */
export interface GitCommit {
    hash: string;
    /** First line of its message */
    subject: string;
    /** ISO */
    at: string;
    /** How many files it changes */
    files: number;
}

/** A git repo in a bot's folder with its uncommitted files. */
export interface GitRepo {
    name: string;
    /** Relative to the bot's folder ('' = the folder itself or the repo it lives in) */
    path: string;
    branch: string;
    /** Commits not yet pushed or not yet pulled */
    ahead: number;
    behind: number;
    /** The newest of the commits a push would send, newest first; `ahead` counts them all. Missing from older backends. */
    commits?: GitCommit[];
    /** Status as in `git status --porcelain` (e.g. ' M', 'A ', '??') and path in the repo */
    files: {
        status: string;
        path: string;
        /** The chats on this machine that changed it, as far as known; OTHER_ACCOUNT_CHAT for those of other accounts */
        chats?: string[];
    }[];
    /** Further files not in the list */
    more: number;
    /** The chats of all its open files, also of those only counted in `more` */
    chats?: string[];
    /**
     * Since when something is open (ISO): the newest change of the listed files, for a repo with only unpushed
     * commits the time of the last commit. Taken from the files, not from now, so an unchanged state stays the same
     * JSON. Missing from older backends and for a repo with nothing to date.
     */
    since?: string;
    error?: string;
    /** The backend that sends this runs from this repo (the web app offers its restart there). */
    backend?: boolean;
    /** With Bot.branches, in "git_changes" only: the repo's main branch. */
    main?: string;
    /** With Bot.branches, on another branch than `main`: commits of the main branch missing here, and the branch's own. */
    behindMain?: number;
    aheadMain?: number;
    /** In "git_changes" only, when more than one: the people who committed to the main branch in the last two weeks. */
    people?: number;
}

/** A model as the CLI offers it (supportedModels); 'default' shows via resolvedModel what is behind it. */
export interface ModelInfo {
    value: string;
    resolvedModel: string;
    displayName: string;
    /** The thinking efforts the model takes (Claude, Codex); missing = none to choose. */
    efforts?: EffortLevel[];
    /**
     * The effort it really runs at when a chat chooses none: the engine's settings (Claude's settings.json, Codex's
     * config.toml), else the model's own as the engine reported it; missing = not known yet.
     */
    effort?: EffortLevel;
    /**
     * The level it runs at without any setting, the model's own (Claude: as a turn reported it; Codex: its list's
     * default); for the setup's "As Claude Code (medium)". Missing = not known yet.
     */
    effortOwn?: EffortLevel;
    /** The plan of the machine's Claude sign-in does not include the model: shown, not to be chosen (modelInPlan). */
    locked?: 'pro';
}

/** What a Claude model the plan does not include runs on instead. */
export const PLAN_MODEL = 'opus';

/**
 * The model a setting really runs on under the plan: Anthropic's Pro plan has no Fable, only on paid usage credits, and
 * the user decided to lock it there altogether (2026-12-30). A version of it the list does not name counts too.
 */
export function modelInPlan(model: string, list: ModelInfo[]): string {
    if (engineOf(model) !== 'claude' || !list.some((m) => m.locked)) return model;
    return /fable/i.test(list.find((m) => m.value === model)?.resolvedModel ?? model) ? PLAN_MODEL : model;
}

/**
 * Thinking effort of a chat (token management, 2026-12-10): Claude takes low … max, Codex none … xhigh; each model names
 * those it takes (ModelInfo.efforts).
 */
export const EFFORT_LEVELS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];

/** Display name of the model that really runs behind a setting ('default' → e.g. "Opus"), without its version. */
export function modelDisplayName(model: string, list: ModelInfo[]): string {
    const entry = list.find((m) => m.value === model);
    const target = entry?.resolvedModel ?? model;
    // 'default', 'codex' and 'cursor' are only pointers; show the model behind them
    const alias = list.find((m) => m.value !== 'default' && !(OTHER_ENGINES as readonly string[]).includes(m.value) && m.resolvedModel === target);
    return withoutVersion((alias ?? entry)?.displayName ?? model);
}

/**
 * Full name with provider and version for the chat's event of a model change: "Claude Opus 5.5", "GPT-6.1 Sol",
 * "Auto (Cursor)". The head of the chat keeps the short name (decision of the user, 2026-11-28).
 */
export function modelFullName(model: string, list: ModelInfo[]): string {
    const entry = list.find((m) => m.value === model);
    const target = entry?.resolvedModel ?? model;
    const alias = list.find((m) => m.value !== 'default' && !(OTHER_ENGINES as readonly string[]).includes(m.value) && m.resolvedModel === target);
    const name = (alias ?? entry)?.displayName ?? target;
    if (/^(?:claude-|default$|fable$|opus$|sonnet$|haiku$)/i.test(target)) return /^Claude\b/i.test(name) ? name : `Claude ${name}`;
    if (target.startsWith('codex:')) return name.replace(/ \(Codex\)$/, '').replace(/^(GPT-[\d.]+)-/i, '$1 ');
    // "DeepSeek V4.1 Flash Free (OpenCode)"; older backends had a hint about training after a comma
    if (target.startsWith('opencode:')) return name.replace(/,[^()]*(?= \(OpenCode\)$)/, '');
    return name;
}

/**
 * A model's name without its version: "Opus 5.5" → "Opus", "GPT-6.1 Sol (Codex)" → "GPT Sol (Codex)",
 * "claude-haiku-4-5-20251001" → "claude-haiku". The app names models by family only (decision of the user,
 * 2026-11-16); the CLI's names carry the version. webapp/js/menus.js has the same rule.
 */
export function withoutVersion(name: string): string {
    const short = name.replace(/[\s-]+v?\d+(?:[.-]\d+)*(?![\w.])/gi, '').replace(/\s{2,}/g, ' ').trim();
    return short || name;
}

/** Running answer of a bot (for browsers that open in the middle of an answer). */
export interface LiveTurn {
    botId: string;
    text: string;
    tools: ToolCall[];
    checklist?: ChecklistItem[];
}

export type BotState = 'idle' | 'thinking' | 'waiting' | 'error';

export interface UploadInput {
    name: string;
    type: string;
    /** Base64 without data: prefix */
    data: string;
    thumb?: string;
    /** For voice recordings: length in milliseconds. */
    durationMs?: number;
}

/** A hit of files_find: the path relative to the bot's folder with '/'. */
export interface FileHit {
    path: string;
    kind: 'dir' | 'file';
    secret?: boolean;
}

/** One entry of a bot's folder as the tree shows it (files_listed); size and mtime for files only. */
export interface FileEntry {
    name: string;
    kind: 'dir' | 'file';
    /** A file with credentials (.env, keys): listed so the user sees it, never read or written through the app. */
    secret?: boolean;
    size?: number;
    /** Last change, ms since the epoch, rounded; the app sends it back with file_write to detect a change meanwhile. */
    mtime?: number;
}

/** Suggestion for the bot editor: the model proposes names, a role or a profile picture. */
export interface SuggestionRequest {
    what: 'name' | 'role' | 'avatar';
    folder: string;
    name: string;
    area?: string;
    role: string;
    tone: string;
    model: ModelChoice;
    /** Suggestions already shown that should not come again. */
    previous?: string[];
    /** Profile picture: what it should show beyond name and role (a bot's make_avatar). */
    wish?: string;
    /**
     * The picture of a group instead of a bot's (what 'avatar', `name` the group's): a symbolic motif from the members'
     * fields of work and roles, no person. Older backends ignore it and make a portrait.
     */
    group?: { members: { name: string; role: string }[] };
}

export type SuggestionResult =
    /** `areas[i]` is the field of work for `names[i]`, `voices[i]` the voice it calls for; missing from backends before the fields existed. */
    | { what: 'name'; names: string[]; areas?: string[]; voices?: BotVoice[] }
    | { what: 'role'; role: string }
    /** Profile picture: `image` is a finished photo as data URL (image model, if a key is set), otherwise `svg` markup. */
    | { what: 'avatar'; image?: string; svg?: string };

// ---- Web app -> backend (the relay only passes these frames through) ----

export type ClientFrame =
    | { type: 'bots' }
    /** `setup`: a new bot sets itself up in its chat: it asks the user a few questions and fills in its profile. */
    | { type: 'bot_save'; bot: BotInput; setup?: boolean }
    /**
     * `deleteFolder`: the bot's machine deletes its working folder too, after the check of "folder_delete_check"; if
     * that fails now, nothing is deleted and an error answers. Sent to the bot's machine only then.
     */
    | { type: 'bot_delete'; botId: string; deleteFolder?: boolean }
    /**
     * A new bot with `name` and the profile of `botId` (role, tone, model, approval, folder, picture) and copies of its
     * routines, paused; history, knowledge and conversations stay with the original. Sent to the bot's machine;
     * answer "bots", "routines", then "bot_duplicated".
     */
    | { type: 'bot_duplicate'; botId: string; name: string }
    /** Whether the bot's working folder may be deleted with it (folder_delete_checked); asked of the bot's machine. */
    | { type: 'folder_delete_check'; botId: string }
    | { type: 'bot_suggest'; request: SuggestionRequest }
    /** Check a folder on this machine before a bot is saved with it (folder_checked) */
    | { type: 'folder_check'; folder: string }
    /** The git repos in the subfolders of a folder on this machine (folder_repos_listed), for one bot per repo */
    | { type: 'folder_repos'; folder: string }
    /**
     * Clone a repository on this machine (folder_cloned): into `folder` if given (new or empty, inside the allowed
     * folders), otherwise into a new folder named after the repository
     */
    | { type: 'folder_clone'; url: string; folder?: string }
    /**
     * Fetch an agent package (package_previewed) without running anything of it. `token`/`user`: for a private
     * repository; the token stays on the machine for this bot's clone.
     */
    | { type: 'package_preview'; url: string; ref?: string; token?: string; user?: string;
        /** An entry of the catalog: its address, tag and commit count, `url` and `ref` are ignored. */
        catalogId?: string }
    /** The agents of the catalog (catalog_listed); `refresh` skips the cache of an hour. */
    | { type: 'catalog'; refresh?: boolean }
    /** Installs, updates, completes or removes a skill of the catalog on this machine (admins only); answered with skill_offers. */
    | { type: 'skill_offer'; id: string; action: SkillOfferAction }
    /** The marketplace (market_listed); `refresh` skips the cache of an hour. */
    | { type: 'market'; refresh?: boolean }
    /** Redeem a code of a community (market_redeemed); the first step that needs one makes the account's key. */
    | { type: 'market_redeem'; code: string }
    /** Ask for the checkout of an agent (market_checkout_ready). */
    | { type: 'market_checkout'; agent: string; locale: 'de' | 'en' }
    /** Fetch an agent the account has access to (market_staged), installed with package_install. */
    | { type: 'market_preview'; agent: string }
    /** The agents of this machine's workshop (workshop_listed); the machine's owner only, as the two below. */
    | { type: 'workshop' }
    /** Stage a copy of an agent of the workshop for a test bot (workshop_staged), installed with package_install. */
    | { type: 'workshop_test'; agent: string }
    /** Approve an agent (with the fingerprint shown), send it back with a note or take an approval back (workshop_listed). */
    | { type: 'workshop_decide'; agent: string; decision: 'approve' | 'return' | 'withdraw'; fingerprint?: string; note?: string }
    /** Install a previewed package (package_installed) */
    | { type: 'package_install'; install: PackageInstallInput }
    /** Drop a previewed package that is not installed */
    | { type: 'package_cancel'; stagingId: string }
    /** Write the bot's agent package into its folder (package_exported); `dryRun` only lists what would be written. */
    | { type: 'package_export'; botId: string; dryRun?: boolean; facts?: string[] }
    /** Take over a newer tag of the bot's package (package_updated), only by fast-forward. */
    | { type: 'package_update'; botId: string; dryRun?: boolean }
    /** The measurement of agent packages (package_telemetry_state); `consent` switches it on or off (off deletes what was kept). */
    | { type: 'package_telemetry'; consent?: boolean }
    /** Where a repository would go on this machine (folder_proposed), for the bot editor's folder field */
    | { type: 'folder_propose'; url: string }
    /** The subfolders of a folder on this machine (folder_listed), for the bot editor's folder picker; '' = the allowed roots */
    | { type: 'folder_list'; folder: string }
    /** The folders of this machine another account is limited to (account_folders); the machine's owner only */
    | { type: 'account_folders'; account: string }
    /** Limit another account to these folders of this machine, inside the allowed ones; null = all of them. The machine's owner only */
    | { type: 'account_folders_save'; account: string; folders: string[] | null }
    /**
     * Create a folder on this machine (folder_created): `name` below `parent`, without one below the folder for bots.
     * For the picker, and for a bot saved without a folder or repository, which gets one named after it. A name that
     * is taken by something else is refused, or with `nextFree` gets a number (name-2 …); an empty folder of that
     * name is used as it is.
     */
    | { type: 'folder_create'; name: string; parent?: string; nextFree?: boolean }
    /**
     * Move the bot to this machine, into its place (Bot.place) under this machine's folder for bots: clone the
     * repository or create the folder where needed, then save the bot here. `dryRun`: only say what would happen.
     * `chatId`: the conversation the user moved it from; it gets the line about the move as well as the main chat.
     * Answer: "bot_moved", then "bots".
     */
    | { type: 'bot_move'; botId: string; dryRun?: boolean; chatId?: string }
    /**
     * Move a single conversation of a bot to this machine (sent to the bot's own machine: back to the bot). It works in
     * the bot's place here (Bot.place), which must be a repository with an origin; the bot, its main chat and its
     * routines stay where they are. `dryRun`: only say what would happen. `leave`: go on although the machine it is on
     * sleeps, without its session there; the conversation is carried over. Answer: "chat_moved", then "bots".
     */
    | { type: 'chat_move'; chatId: string; dryRun?: boolean; leave?: boolean }
    | { type: 'group_save'; group: GroupInput }
    | { type: 'group_delete'; groupId: string }
    /** Create (empty id) or rename a folder of the chat list; `chatId`: a bot or group that goes into the new one. Answer "bots". */
    | { type: 'category_save'; category: CategoryInput; chatId?: string }
    /** Delete a folder; the bots and groups in it stay, without one. */
    | { type: 'category_delete'; categoryId: string }
    /** Put a bot or group ('g:<id>') into a folder; '' takes it out. */
    | { type: 'category_assign'; chatId: string; categoryId: string }
    /** The folders in this order (moved by drag and drop or in a folder's menu); folders not named keep theirs after them. */
    | { type: 'category_order'; ids: string[] }
    | { type: 'favorite'; chatId: string; on: boolean }
    | { type: 'mute'; chatId: string; on: boolean }
    | { type: 'push_settings'; kinds: Partial<Record<PushKind, PushPriority>> }
    /** Language for all devices and the bots' answers; answer: "settings" to all browsers. */
    | { type: 'language'; language: Language }
    /**
     * Change shared settings (only the fields given). `apiKeys`: a new key, '' removes it. Answer: "settings" to all
     * browsers; the change reaches the other machines through the sync.
     */
    | { type: 'settings_save'; settings: SharedSettingsInput; apiKeys?: Partial<Record<SharedApiKey, string>> }
    | { type: 'history'; chatId: string; limit?: number }
    /** Output of a tool from the history (sent there as `deferred` without output); answer "tool_output". */
    | { type: 'tool_output'; chatId: string; entryId: string; toolId: string }
    | { type: 'send'; chatId: string; text: string; attachments?: UploadInput[]; replyTo?: Quote;
        /** From the voice conversation (webapp/js/talk.js): the bot gets the note to answer briefly, for being read aloud. */
        spoken?: boolean;
        /** While the bot works: after its job instead of folded into it (the composer's "Afterwards"). */
        later?: boolean;
        /** The app's id of the message: sent again after a dropped connection, the machine stores it only once. */
        cid?: string;
        /** From the browser extension, to a bot with userChrome: the user's active tab, named to the bot with the message. */
        tab?: BrowserTab }
    | { type: 'interrupt'; chatId: string }
    /** Stops background tasks of a chat's session (shells, subagents) by their ids, as `background` named them. To their machine. */
    | { type: 'task_stop'; chatId: string; taskIds: string[] }
    /** A job between bots (Job): stop waiting for its result, with `cancel` also stop it at the target. To its source's machine. */
    | { type: 'job_stop'; id: string; cancel?: boolean }
    /** New session; with chatId only for that conversation, otherwise for the main chat. */
    | { type: 'restart'; botId: string; chatId?: string }
    /** Takes back the last "Clear context" of the chat while no new session has started (this machine only knows it). */
    | { type: 'restart_undo'; botId: string; chatId?: string }
    /** `id`: chosen by the app (8 hex digits), which opens the chat at once; older apps leave it out. */
    | { type: 'conversation_new'; botId: string; id?: string }
    /** The main chat with its history and session becomes a conversation; the main chat starts empty. */
    | { type: 'main_to_conversation'; botId: string }
    | { type: 'conversation_rename'; chatId: string; title: string }
    /** Switch model, context stays: in the main chat the bot's, in a conversation only there. */
    | { type: 'model'; chatId: string; model: ModelChoice }
    /** The order of a bot's further chats in its tabs (dragged on one device, the same on every other). */
    | { type: 'tab_order'; botId: string; ids: string[] }
    /** Plan mode of a bot's chat on or off (Claude only): the bot reads and plans, its plan comes as a card to confirm. */
    | { type: 'plan_mode'; chatId: string; on: boolean }
    /** Thrifty mode of a bot's chat on or off (token management, plan C1). */
    | { type: 'thrifty_mode'; chatId: string; on: boolean }
    /** A new session with a handover: the bot writes a note for itself, the session ends, the next job starts with it. */
    | { type: 'handover'; chatId: string }
    /** Thinking effort of a bot's chat; '' = the engine's own again. */
    | { type: 'chat_effort'; chatId: string; effort: EffortLevel | '' }
    /**
     * The files the bot changed with its edit tools back to how they were before one of the user's messages (Claude
     * only); `dryRun` only says what would change. Answer "rewind_result".
     */
    | { type: 'rewind_files'; chatId: string; entryId: string; dryRun: boolean }
    /** The context of a chat's running Claude process by category, with its MCP servers; answer "context_detail". */
    | { type: 'context_detail'; chatId: string }
    /** An MCP server off or on again for this chat's Claude process (until the chat starts afresh); answer "context_detail". */
    | { type: 'mcp_toggle'; chatId: string; server: string; on: boolean }
    /** A failed MCP server of a chat's Claude process connected anew; answer "context_detail". */
    | { type: 'mcp_reconnect'; chatId: string; server: string }
    | { type: 'conversation_delete'; chatId: string }
    | { type: 'conversation_archive'; chatId: string; on: boolean }
    /**
     * Full-text search over all chats (from 2 characters), with chatId only in that chat; answer "search_result".
     * `since` (ISO time) keeps to newer messages, `files` matches the names of attached files instead of the text.
     */
    | { type: 'search'; text: string; chatId?: string; since?: string; files?: boolean }
    /** Move a waiting message from the queue into a new conversation with the bot and start it there. */
    | { type: 'queue_to_conversation'; chatId: string; entryId: string }
    /** Delete a waiting message from the queue (only while the bot has not started it). */
    | { type: 'queue_delete'; chatId: string; entryId: string }
    /**
     * Delete a message of the user for good, also one already read: text, files, quotes and pin go, in a person chat on
     * the other side too. What a bot has read stays in its session. Answer "deleted" to all browsers.
     */
    | { type: 'message_delete'; chatId: string; entryId: string }
    /** Put a waiting message into the bot's running turn after all (Claude, the user's own chat); answer an error if not. */
    | { type: 'queue_fold'; chatId: string; entryId: string }
    /**
     * Like a message of the other person in a person chat or a bot's answer in a bot chat (on), or take the like back;
     * answer "liked" to all browsers. Bot chats: to the bot's machine, which tells the bot with the next message.
     */
    | { type: 'like'; chatId: string; entryId: string; on: boolean }
    /**
     * Answers a card of the other person in a person chat, once: `option` null declines; `botId` is the bot that gets the
     * option's instruction, required if it has one. Answer "ask" to all browsers.
     */
    | { type: 'person_ask_answer'; chatId: string; entryId: string; option: string | null; botId?: string }
    /** The result of the instruction of a card: send it to the person who asked, or keep it. Answer "ask" to all browsers. */
    | { type: 'person_ask_result'; chatId: string; entryId: string; send: boolean }
    /** Second opinion on a bot's answer: a new conversation of the bot on `model` reviews it, reading only; its result comes back into the chat. */
    | { type: 'second_opinion'; chatId: string; entryId: string; model: string }
    /** Pin a message at the top of the chat (on) or unpin it. */
    | { type: 'pin'; chatId: string; entry: PinnedEntry; on: boolean }
    /** Read state of changed chats from this device (applies to all devices). */
    | { type: 'seen'; state: Record<string, SeenEntry> }
    /**
     * Sessions from VS Code and terminal on the target machine: in the bot's folder, or without `botId` in every
     * folder of the machine (the "+" menu); answer "vscode_sessions".
     */
    | { type: 'vscode_sessions'; botId?: string }
    /**
     * Read and follow one of these sessions; answers "vscode_history" until vscode_close. Without `botId` (the
     * machine-wide list) `folder` is the session's working folder and required.
     */
    | { type: 'vscode_open'; botId?: string; sessionId: string; folder?: string; engine?: 'codex' }
    | { type: 'vscode_close'; sessionId: string }
    /** Adopt as a branch into a new conversation (the session in VS Code stays unchanged). */
    | { type: 'vscode_adopt'; botId: string; sessionId: string; folder?: string; engine?: 'codex' }
    /**
     * Hand this chat's session over to the machine: the bot ends its process, the machine opens the session in an
     * IDE window or a terminal. Missing target = 'ide' (clients from before). Answer "vscode_shown".
     */
    | { type: 'vscode_show'; chatId: string; target?: HandoverTarget }
    /** Slash commands of the bot's folder for the picker in the input field; answer "commands". */
    | { type: 'commands'; botId: string }
    /** Uncommitted files of the git repos in the bot's folder; answer "git_changes". */
    | { type: 'git_changes'; botId: string }
    /** Commit and push everything in this repo (path as in GitRepo), push only without open files; answers "git_commit", then "git_changes". */
    | { type: 'git_commit'; botId: string; path: string; message: string }
    /**
     * To the machine a bot is leaving, sent with the move: once the move arrives there, pack what is not on the git
     * server yet in `folder` (the bot's folder there) and send it to `machine`. No answer.
     */
    | { type: 'work_take'; botId: string; machine: string; folder: string }
    /** Fetch this repo and fast-forward it if that is safe (no own commits, no open changes on the incoming files); answers "git_pull", then "git_changes". */
    | { type: 'git_pull'; botId: string; path: string }
    /** A branch button on this repo (Bot.branches; `name`: the topic of a new branch); answers "git_branch", then "git_changes". */
    | { type: 'git_branch'; botId: string; path: string; action: 'create' | 'update' | 'merge' | 'leave' | 'discard'; name?: string }
    /** What a commit of this repo changes: its files, with `file` the diff of that one; answers "git_show". */
    | { type: 'git_show'; botId: string; path: string; commit: string; file?: string }
    /** The account's webhook for pushes (SharedSettings.gitHook): make one, a new address, or remove it; answers "settings". */
    | { type: 'git_hook'; action: 'create' | 'remove' }
    /** The connector for voice assistants (local/src/remote-mcp.ts): what is set up; every one of these answers "assistants". */
    | { type: 'assistants' }
    /** Switch the connector on (a new address) or off, which signs every assistant out. */
    | { type: 'assistant_connector'; on: boolean }
    /** Sign one assistant out. */
    | { type: 'assistant_remove'; id: string }
    /** Whether one assistant may answer approval cards. */
    | { type: 'assistant_approvals'; id: string; on: boolean }
    /** Who asks to be let in (the page was opened with ?assistant=<id>); answers "assistant_request". */
    | { type: 'assistant_request'; id: string }
    /** The user's answer to that; answers "assistant_decided" with the address to go back to. */
    | { type: 'assistant_decide'; id: string; allow: boolean }
    /**
     * Run a shell command in the bot's folder, or in `cwd` (where the last one ended); admins only. `id` is the
     * browser's own; answers "terminal_output" while it runs and "terminal_done" once.
     */
    | { type: 'terminal_run'; botId: string; id: string; command: string; cwd?: string }
    /** Stop a running command of "terminal_run"; its "terminal_done" follows. */
    | { type: 'terminal_stop'; botId: string; id: string }
    /**
     * Open the view of a bot's browser on its machine (admins only); `id` is the browser's own, width and height the
     * panel's in CSS pixels. Starts the bot's browser if needed. Answers "browser_view_state", then
     * "browser_view_frame" until "browser_view_closed". botId "@claude-sign-in" shows the browser of a running sign-in
     * to Claude instead (see "claude_sign_in" with via `view`).
     */
    | { type: 'browser_view_open'; botId: string; id: string; width: number; height: number }
    | { type: 'browser_view_input'; botId: string; id: string; input: BrowserInput }
    /** The picture `seq` is drawn: the next one may come. */
    | { type: 'browser_view_ack'; botId: string; id: string; seq: number }
    | { type: 'browser_view_close'; botId: string; id: string }
    /**
     * The bot's browser as a window on its machine's desktop, brought to the front (the desktop app on that computer,
     * admins only); starts it if needed. Answer "browser_shown".
     */
    | { type: 'browser_show'; botId: string }
    /**
     * The address of the bot's dashboard to open now (admins only), signed for one use where the folder's vault holds
     * the dashboard's secret. `external`: for the device's own browser, not the app's frame. Answer "dashboard_link".
     */
    | { type: 'dashboard_open'; botId: string; external?: boolean }
    /**
     * An HTML file of the bot's folder (`path` relative to it) as a new tab of the bot's browser, served from the folder
     * on 127.0.0.1 (wish of the user, 2026-12-21: an HTML page always opens in the browser); starts the browser if
     * needed, admins only. Answer "browser_file_opened"; the app then shows the browser (view or window).
     */
    | { type: 'browser_open_file'; botId: string; path: string }
    /** Restart this machine's backend once no bot is working; answer "backend_status". `now`: at once, aborting what runs. */
    | { type: 'backend_restart'; now?: boolean }
    /** `remember`: the tool for this bot for good (Bot.allowedTools); with `server` every tool of its MCP server (`mcp__<server>__*`). */
    | { type: 'approval_reply'; id: string; allow: boolean; always?: boolean; remember?: boolean; server?: boolean; answers?: Record<string, string>; message?: string;
        /** The questions whose answer the bot keeps as a decision for good (a fact of its own). */ keep?: string[] }
    /** Puts an open question (of a chat, a point, or `p:<id>/<entry id>` a card of a person) off, or brings it back. */
    | { type: 'ask_defer'; id: string; on: boolean }
    /** The user wants to know more before answering: the bot explains in its chat, the question stays open. */
    | { type: 'ask_more'; id: string; text: string }
    /** Asks the lead of the bots ('lead') or a person (`p:<id>`) for advice on one question of a card. */
    | { type: 'ask_pass'; id: string; question: string; to: string }
    /** Takes an open question or point to a new chat of its bot, which starts only with the answer; answered with "ask_moved". */
    | { type: 'ask_move'; id: string }
    | { type: 'routines' }
    | { type: 'routine_save'; routine: RoutineInput }
    | { type: 'routine_delete'; id: string }
    | { type: 'routine_run'; id: string }
    | { type: 'routine_approve'; id: string }
    | { type: 'limit_resume_cancel'; chatId: string }
    /** "Do not suggest again" a smaller model for the bot (or its routine) on `model`; answer "bots" or "routines". */
    | { type: 'model_hint_off'; botId: string; routineId?: string; model: string }
    /** The browser tools a bot gets (Bot.browserTools; '' = what the machine has), from the usage's hint; answer "bots". */
    | { type: 'bot_browser_tools'; botId: string; tools: BotBrowserTools | '' }
    /** The claude.ai connectors a bot has (Bot.connectors), the whole list, admins only; answered with bot_info. */
    | { type: 'bot_connectors'; botId: string; names: string[] }
    /** A skill or command off or on again for one bot (Bot.skillsOff), admins only; answered with bot_info. */
    | { type: 'bot_skill'; botId: string; name: string; on: boolean }
    | { type: 'bot_info'; botId: string }
    /** Create or change a fact; `oldName` when renaming. Answer: new "bot_info" to all browsers. */
    | { type: 'knowledge_save'; botId: string; location: KnowledgeLocation; fact: Omit<KnowledgeFact, 'updatedAt'>; oldName?: string }
    /**
     * Write a RULES.md from OpenFolk's templates into the bot's folder or a folder above it (one of
     * `BotInfo.rulesPlaces`; above the bot's own folder admins only). Never overwrites. Answer: new "bot_info".
     */
    | { type: 'rules_create'; botId: string; folder: string; blocks: RulesBlock[] }
    | { type: 'knowledge_delete'; botId: string; location: KnowledgeLocation; name: string }
    /**
     * "Import memory": the answer of another assistant (ChatGPT, Claude) to the prompt of the bot's page, pasted as it
     * came; the backend reads the facts out of its JSON (knowledge-import.ts) into the bot's own scope, never runs it.
     * Answer: "knowledge_imported" to the sender, a new "bot_info" to all browsers.
     */
    | { type: 'knowledge_import'; botId: string; text: string }
    /** `parts`: the app takes a large file in pieces ("file_part", then "file" with the last one) and shows its progress. */
    | { type: 'file_get'; path: string; parts?: boolean }
    /**
     * The folder tree of a bot (files.js): `path` is relative to the bot's folder with '/', '' is the root. The backend
     * keeps every path inside the folder and hides `.git`, `node_modules` and secret files. Answer "files_listed";
     * the four changing frames answer with a "files_listed" of the folder that changed, to all browsers.
     */
    | { type: 'files_list'; botId: string; path: string }
    /** Entries of the bot's folder whose name holds every word of `text`, the tree's rules apply; answer "files_found". */
    | { type: 'files_find'; botId: string; text: string }
    | { type: 'file_read'; botId: string; path: string }
    /** `mtime`: what the app read; differs the file's, the write is refused as a conflict unless `force`. */
    | { type: 'file_write'; botId: string; path: string; text: string; mtime?: number; force?: boolean }
    | { type: 'file_create'; botId: string; path: string; kind: 'file' | 'dir' }
    /** Rename within the same folder; `name` is the new name. */
    | { type: 'file_rename'; botId: string; path: string; name: string }
    | { type: 'file_delete'; botId: string; path: string }
    /** Shows the file in the machine's file manager (Explorer, Finder), selected; the account of the machine only. An error comes back as "error". */
    | { type: 'file_reveal'; botId: string; path: string }
    /** What the bot gets at the start of a session, as text: the answer is bot_prompt with its parts. */
    | { type: 'bot_prompt'; botId: string }
    /** Deletes one skill of the bot's list (its folder in .claude/skills), admins only (wish of the user, 2026-12-10). */
    | { type: 'skill_delete'; botId: string; source: 'folder' | 'parent' | 'user'; from?: string; key: string; kind?: 'skill' | 'command' }
    /** `path`: the folder the files go into; a name that exists is refused unless `overwrite`. */
    | { type: 'file_upload'; botId: string; path: string; files: UploadInput[]; overwrite?: boolean }
    /** Part of a message to read aloud with the cloud voice of the shared settings; answer "speech" with the same `id`. */
    | { type: 'speech_get'; id: string; text: string; voice?: BotVoice; /** A voice of the catalog for the provider reading; unknown there = `voice`'s kind */ name?: string }
    /** Voice conversation over OpenAI Realtime: the backend sends the browser's SDP offer to OpenAI with the stored key
     *  and the session for this chat's bot; the answer comes as "talk_answer". */
    | { type: 'talk_connect'; id: string; chatId: string; sdp: string; voice?: BotVoice }
    /**
     * `form` and `always` (newer clients) are stored with the subscription: a phone that is not set to `always`
     * stays quiet while a desktop is in use. Missing: pushed as before.
     */
    | { type: 'push_subscribe'; subscription: unknown; form?: DeviceForm; always?: boolean }
    /** The people this account can chat with and its person chats again; answer "people". */
    | { type: 'people' }
    /** Deletes this account's half of a person chat (the other person keeps theirs); answer "people" to all browsers. */
    | { type: 'person_chat_delete'; account: string }
    /** Blocks or unblocks a person for this account (PersonChat.blocked); answer "people" to all browsers. */
    | { type: 'person_block'; account: string; on: boolean }
    /** Contacts on other relays: the list again; answer "contacts". */
    | { type: 'contacts' }
    /** Adds someone on another relay by address; `fingerprint` from a contact link. Answer "contact_added", then "contacts". */
    | { type: 'contact_add'; address: string; fingerprint?: string }
    /** Answers a request or changes a contact; answer "contacts". */
    | { type: 'contact_reply'; address: string; action: ContactAction }
    | { type: 'contact_policy'; policy: ContactPolicy }
    /**
     * Reports a message of a chat (a bot's answer, a person's message) to the admins of the relay: the backend quotes
     * the stored entry into the person chat with each admin it reaches. Answer "report_sent", or an error.
     */
    | { type: 'report'; chatId: string; entryId: string; reason: ReportReason; note?: string }
    /**
     * A link that signs in one more device without the password: the backend has the relay mint a one-time token
     * and adds the end-to-end key when it has one. Answer "pair_link" (only to the asking browser). With `token`: the
     * invitation to another account, a token the relay gave an admin in "account_created"; the backend only adds the key
     * and the QR code, it never mints a token for another account (it does not know who may).
     */
    | { type: 'pair_link'; token?: string; expiresAt?: string }
    /** Sign this machine in to an engine with a device code; answers "engine_login" with the link and the code. */
    | { type: 'engine_login'; engine: DeviceLoginEngine }
    /** Sign in to Claude Code on this machine, in its browser or a terminal (main account); answers "claude_sign_in" or an error. */
    | { type: 'claude_sign_in' }
    /**
     * The terminal of the sign-in in the app (main account, setup_status.claudeTerminalLogin): `start` runs Anthropic's
     * `claude auth login` on the machine anew, `input` types a line into it (the code from Anthropic's page), `stop` ends
     * it, `show` only asks where it stands. Answers "claude_terminal" to every device of the account.
     */
    | { type: 'claude_terminal'; action: 'start' | 'input' | 'stop' | 'show'; text?: string }
    /**
     * Claim a relay of one's own on a server with the setup code from its log and move this backend there (main account,
     * embedded relay only); answers "relay_claimed" with a pairing link at that relay, or an error.
     */
    | { type: 'relay_claim'; address: string; code: string }
    /**
     * Book a relay (main account, embedded relay only): `start` orders at the relay shop and answers with setup_status
     * carrying `relayOrder` (the checkout to open); once paid, the backend claims the relay itself and sends
     * "relay_claimed" to every browser of the main account. `cancel` drops an order that is not paid, or one that ended; `forget` hides the
     * subscription of a booked relay this backend went back from (relayAccountKept).
     */
    | { type: 'relay_order'; action: 'start' | 'cancel' | 'forget'; locale?: string }
    /**
     * Go back from a relay claimed from the app to the one embedded in the backend (main account); answers "relay_left"
     * with a pairing link there (on that computer only), or an error.
     */
    | { type: 'relay_leave' }
    /**
     * Whether the page is visible, sent to every machine awake. Newer clients add `desktop` (the device's form) and,
     * on a desktop, `active`: visible with input in the last two minutes, sent again at most once a minute while it lasts.
     * `pictures`: it keeps the bots' pictures while connected, "bots" then sends each only once (`avatarKept`).
     */
    | { type: 'presence'; visible: boolean; desktop?: boolean; active?: boolean; pictures?: boolean }
    /** Recording in progress: load the speech model already so the transcription starts warm. */
    | { type: 'voice_warmup' }
    /**
     * Dictation: turn the recording into text for the input field of `chatId`; nothing goes to a bot or into the
     * history. Answer "transcribed" with the same `id`; an older backend answers with an error for the request.
     */
    | { type: 'transcribe'; id: string; chatId: string; audio: UploadInput }
    /** Shut down or (`restart`) restart the machine the frame goes to (`machine`), or cancel the planned shutdown or restart. */
    | { type: 'machine_shutdown'; cancel?: boolean; inSeconds?: number; restart?: boolean }
    /** Toggle automatic Windows sign-in of the machine (`machine`); without `on` only query. */
    | { type: 'machine_autologon'; on?: boolean }
    /**
     * Change the settings of the machine (`machine`), only the fields given; `anthropicKey`, `gitPushToken`, `engineKeys`:
     * a new secret, '' removes it. Answer: "machine_settings" to all browsers, an error only to the asking one.
     */
    /** The default model of an engine on this machine, written into its own settings ('' = its built-in one); admins only; answer "machine_settings". */
    | { type: 'engine_default_model'; engine: DefaultModelEngine; model: string }
    /** The default thinking effort written into the engine's settings ('' removes it: the model's own). Admins only. */
    | { type: 'engine_default_effort'; engine: DefaultModelEngine; effort: EffortLevel | '' }
    /** The account's Claude sign-ins and key fallback on this machine; answer "claude_signins". */
    | { type: 'claude_signins' }
    | { type: 'claude_signins_save'; change: ClaudeSignInsChange }
    /** The account's Codex sign-ins on this machine; answer "codex_signins". */
    | { type: 'codex_signins' }
    | { type: 'codex_signins_save'; change: CodexSignInsChange }
    /**
     * The MCP servers of the account's Claude Code on this machine (admins only; answered with mcp_servers): list, add by
     * name and address, remove, open a sign-in, finish it with the address its page ended at (`callback`), cancel, sign out.
     * `account`: another account this machine serves instead of the own one; the machine's owner only.
     * `botId`: the servers of this bot's folder instead (.mcp.json and Claude Code's user config for the folder); their
     * files stay as they are, so only list, sign_in, callback, cancel and sign_out.
     */
    | { type: 'mcp_servers'; account?: string; botId?: string; action: 'list' | 'add' | 'remove' | 'sign_in' | 'callback' | 'cancel' | 'sign_out'; name?: string; url?: string; callback?: string }
    | { type: 'machine_settings_save'; settings: Partial<MachineSettings>; anthropicKey?: string; gitPushToken?: string; engineKeys?: Partial<Record<KeyEngine, string>> }
    /** Set up voice messages on the machine (`machine`): Python environment and packages; progress in "machine_settings". */
    | { type: 'voice_setup' }
    /** Installs the browser automation of the bots on this machine (MachineSettings' page, main account only). */
    | { type: 'browser_automation_setup' }
    /** Install Node.js with npm on the machine (main account only); the steps come as machine_settings. */
    | { type: 'node_setup' }
    /** An invitation for one more machine (npm run join); answer "machine_join_link" to the asking browser only. */
    | { type: 'machine_join_link' }
    /** The setups of accounts this admin account set up; answer "setups". */
    | { type: 'setups' }
    /** Create or change a setup (admins only); it goes to the account's machine. Answer "setups" to all browsers. */
    | { type: 'setup_save'; setup: AccountSetupInput }
    /** Forget a setup (the account stays); answer "setups". */
    | { type: 'setup_delete'; account: string }
    /**
     * A setup link for the account (valid 7 days, once; a new one replaces the old) or, with `revoke`, none any more.
     * Answer "setup_link" to the asking browser.
     */
    | { type: 'setup_link'; account: string; revoke?: boolean }
    /**
     * The voice conversation starts (webapp/js/talk.js): the bot's talk conversation with fresh context on TALK_MODEL,
     * or its main chat when the bot wants it there or runs on another engine. Answer "talk_started" to the asking browser.
     */
    | { type: 'talk_start'; botId: string }
    /** The voice conversation in `chatId` ended: what was said goes to the main chat with its next message. */
    | { type: 'talk_end'; chatId: string }
    /** This machine's usage of the month (`month` YYYY-MM, default the current one; admins only); answer "usage_summary". */
    | { type: 'usage_summary'; month?: string }
    /** Create (`target.id` empty) or change a hosting target; `token` a new token for it ('' keeps it). Admins only; answer "hosting". */
    | { type: 'hosting_save'; target: HostingTargetInput; token?: string }
    | { type: 'hosting_delete'; id: string }
    /** "Check connection": one harmless request to the provider with the token; answer "hosting" with the result. */
    | { type: 'hosting_check'; id: string }
    /**
     * The cloud agent: `botId` makes that bot the account's one (the previous loses the mark) and gives it the hosting
     * skills, `create` makes a new bot for it on this machine. To the bot's machine. Answer "bots" and "hosting".
     */
    | { type: 'hosting_agent'; botId?: string; create?: boolean }
    /** Starts the setup turn of the lead of all bots (settings.lead) again, as at the first start; admins only. */
    | { type: 'chief_setup' }
    /**
     * "Try what is new" in the release notes: the lead of all bots (settings.lead) goes through the news of `version`
     * with the user in its chat. `notes`: the highlights and notes the web app shows, in the user's language. Admins only.
     */
    | { type: 'release_tour'; version: string; notes: string }
    /** Answer a point "for you to do": done (with a short answer) or dropped (with a reason); answer "todos" to all browsers. */
    /** `items`: the decisions as the app shows them, instead of the ones kept so far; an item not among them is undecided. */
    | { type: 'todo_resolve'; id: string; state: 'done' | 'dropped'; answer?: string; items?: TodoItemAnswer[] }
    /** A decision on one item of a card, kept until the card is sent; null takes it back. Answer "todo_answers" to all browsers. */
    | { type: 'todo_item'; id: string; item: string; answer: Omit<TodoItemAnswer, 'id'> | null }
    /** The tasks.md of a bot's folder, to the bot's machine; answer "tasks". */
    | { type: 'tasks_get'; botId: string }
    /** The full text of one task; answer "task_detail". */
    | { type: 'task_detail'; botId: string; key: string }
    /** The tasks-done.md beside the tasks.md (the ticked tasks older than 14 days), for the search; answer "tasks_archive". */
    | { type: 'tasks_archive_get'; botId: string }
    /** Marks a plan of the bot's folder done or open again (a "Status:" line near its top); answer "tasks". */
    | { type: 'plan_done'; botId: string; file: string; done: boolean }
    /** A change for the bot to write into its tasks.md; answer "tasks" to every browser, with the change pending. */
    | { type: 'task_change'; botId: string; change: TaskChange }
    /** Tick a task of the tasks.md off (into the block of done ones) or on again, written by the backend itself; answer "tasks" to every browser. */
    | { type: 'task_tick'; botId: string; key: string; done: boolean }
    /** Marks an open task as begun (`[/]`) or open again (`[ ]`) in the file itself. */
    | { type: 'task_doing'; botId: string; key: string; doing: boolean }
    /** Sets the goals a task pays into ("🎯 key" in its first line), written by the backend itself; [] takes them away. */
    | { type: 'task_goals'; botId: string; key: string; goals: string[] }
    /** Sets a task's quadrant ("🧭 A" in its first line), written by the backend itself; '' takes it away. */
    | { type: 'task_quadrant'; botId: string; key: string; quadrant: Quadrant | '' }
    /** Hand a task of the tasks.md to its bot to implement, in a new conversation; answer "task_work" to this browser. */
    | { type: 'task_work'; botId: string; key: string; /** Only explain and weigh it, in that conversation; no implementing yet. */ evaluate?: boolean;
        /** With evaluate: what the user wants looked at, added to the job (wish of the user, 2026-12-07). */ note?: string }
    /** Mark notifications read, by id or all of them; answer "notifications" to all browsers. Sent to every machine awake. */
    | { type: 'notification_read'; ids?: string[]; all?: boolean }
    /** The vault's entries without their values (admins only); answer "vault". */
    | { type: 'vault' }
    /** Create or change a vault entry (admins only); answer "vault" to all browsers of the account, an error to the asking one. */
    | { type: 'vault_save'; entry: VaultEntryInput }
    /**
     * A routine's webhook address and, with content, its signing key go into a vault entry (admins only). The backend copies
     * them, the frame only names where: `entryId` '' makes an entry called `title`. A field of the entry with that name is
     * filled, a missing one added; one that holds another value is only written over with `replace`. Answer of the same type
     * to the asking browser, "vault" to all.
     */
    | { type: 'routine_hook_vault'; id: string; routineId: string; entryId: string; title?: string; urlName: string; keyName?: string; bots: string[] | null; replace?: boolean }
    /** Delete a vault entry; answer "vault". */
    | { type: 'vault_delete'; id: string }
    /** What a machine keeps of values written over or deleted (admins only), to that machine; answer "vault_history". */
    | { type: 'vault_history' }
    /** Bring one back; answer "vault" and "vault_history". */
    | { type: 'vault_history_restore'; id: string }
    /** Delete one for good, without `id` all; answer "vault_history". */
    | { type: 'vault_history_delete'; id?: string }
    /** How a machine keeps the vault's key, to that machine; answer "vault_key". */
    | { type: 'vault_key' }
    /** Put the key into the key store of the operating system, or back into the file; answer "vault_key". */
    | { type: 'vault_key_protect'; on: boolean }
    /** The recovery key, to the asking browser only; answer "vault_key" with `key`. */
    | { type: 'vault_key_show' }
    /** Open a locked vault with the recovery key; answer "vault" and "vault_key". */
    | { type: 'vault_key_restore'; key: string }
    /** Start a locked vault anew, empty; the old files are kept. Answer "vault" and "vault_key". */
    | { type: 'vault_key_reset' }
    /**
     * "Sign in with the vault" from the browser extension (admins only), to the machine the browser runs on: types the
     * entry's user name and password into the sign-in form of the user's Chrome tab at `url`, only when that address
     * has the entry's origin (user-chrome.ts). With `botId` from the browser view: into the browser of that bot instead.
     * A page that asks for a one-time code gets the current one of the entry's password manager. The values stay on the
     * machine. Answer "vault_login".
     */
    | { type: 'vault_login'; id: string; url: string; botId?: string }
    /** Asks the machine again whether its Chrome can be driven (the switch may have changed); answer "machine_capabilities". */
    | { type: 'user_chrome_check' }
    /** The vault of a bot's folder, its .env (admins only), to the bot's machine; answer "vault_folder". */
    | { type: 'vault_folder'; botId: string }
    /**
     * Set a variable of the folder's .env (`value`, the file is created when missing) and/or whether it is a secret;
     * answer "vault_folder" to all browsers of the account.
     */
    | { type: 'vault_folder_save'; botId: string; name: string; value?: string; secret?: boolean }
    /** Remove a variable from the folder's .env; answer "vault_folder". */
    | { type: 'vault_folder_delete'; botId: string; name: string }
    /** The .env files kept alike on the machines, to one machine (admins of its owner); answer "env_sync". */
    | { type: 'env_sync' }
    | { type: 'env_sync_save'; mode?: EnvSyncMode; peers?: string[]; off?: string[] }
    /** This machine takes the value of machine `from` for a variable of its "issues". */
    | { type: 'env_sync_take'; from: string; folder: string; name: string }
    /** Put back the value a sync wrote over (an entry of "taken"). */
    | { type: 'env_sync_undo'; id: string }
    /** Write the value just saved into the other places the "env_same" with this id named. */
    | { type: 'env_same_apply'; id: string }
    /**
     * Moves a credential between a bot folder's .env and the account's vault (admins only), to the bot's machine:
     * `to: 'global'` takes the variable `name` out of the .env into a new entry for the bots of that folder, `to: 'folder'`
     * writes every field of the entry `entryId` into the .env and deletes the entry. Answer "vault" and "vault_folder".
     */
    | { type: 'vault_move'; botId: string; to: 'global' | 'folder'; name?: string; entryId?: string }
    /** The password managers of a machine (admins only), to that machine; answer "password_managers". */
    | { type: 'password_managers' }
    /**
     * The access of a password manager on a machine: `secret` (a token, KeePassXC's password; '' removes it) and
     * KeePassXC's files. Write-only like the API keys; answer "password_managers".
     */
    | { type: 'password_manager_save'; manager: PasswordManager; secret?: string; database?: string; keyFile?: string }
    /** The lead of all bots sets a password manager up with the user in its chat, to the lead's machine. */
    | { type: 'password_manager_setup'; manager: PasswordManager; machine: string }
    /** The logins 1Password lets a machine read (admins only), to that machine; answer "password_manager_items". */
    | { type: 'password_manager_items' }
    /**
     * Take logins of 1Password over into the vault, by their ids: each becomes an entry with its website, the user name
     * and a reference to its password. With `copy` password and one-time password are copied into the vault instead, and
     * entries that refer to such a login get the values in place of their references (their `bots` stay). `bots` as in
     * an entry. Answer "vault" and "password_manager_items".
     */
    | { type: 'password_manager_import'; ids: string[]; bots: string[] | null; copy?: boolean }
    | { type: 'ping' }
    /** Ask the plan's usage endpoint for the Claude limits now, without a turn; answer "usage" or "usage_refresh_failed". */
    | { type: 'usage_refresh' }
    /** How often the bots of this machine gave each other jobs over the last `days` days (team map); answer "job_stats". */
    | { type: 'job_stats'; days: number }
    /** The levels of all bots for the team map; answer "careers". */
    | { type: 'careers_get' }
    /** The team's review of a period; every machine awake answers with "recap". */
    | { type: 'recap_get'; period: RecapPeriod }
    // Missions (local/src/missions.ts): every frame about one mission goes to the mission's machine (Mission.machine)
    | { type: 'missions' }
    /** The events and the project's metrics of one mission; answered with mission_detail. */
    | { type: 'mission_open'; id: string }
    /** The Mission Builder: a goal in plain words becomes a proposal (mission_proposal). */
    /** `id`: names the request; the proposal goes to every page of the account, and a page reloaded meanwhile takes it by this id. */
    | { type: 'mission_propose'; text: string; folder?: string; id?: string }
    /** A new mission (id '') or the user's change of one; `start` starts it right after saving. */
    | { type: 'mission_save'; mission: MissionInput; start?: boolean }
    | { type: 'mission_control'; id: string; action: MissionAction }
    | { type: 'mission_approval_reply'; missionId: string; id: string; allow: boolean; message?: string }
    /** A task the user adds or changes (id '' = new); status 'cancelled' takes it off the plan. */
    | { type: 'mission_task_save'; missionId: string; task: MissionTaskInput }
    | { type: 'mission_delete'; id: string };

/** What the browser sends: frame plus optionally the target machine (without: the first machine awake). */
export type ClientMessage = (ClientFrame | E2eFrame) & { machine?: string };

/**
 * End-to-end encrypted frame (AES-256-GCM, key only in browsers and backends).
 * `data` = Base64 of ciphertext plus 16-byte tag, `iv` = Base64 of 12 bytes. Inside is a ClientFrame,
 * AgentFrame or PeerData; the direction is bound as additional authenticated data.
 */
/**
 * Inside every encrypted frame (field `_r` next to the frame's own fields, since protocol version 2): sender id per
 * process or page load, a counter that only grows and the sending time. The receiver rejects a frame whose counter it
 * has seen from that sender or whose time lies more than ten minutes off, so a relay that records frames cannot deliver
 * them again.
 */
export interface ReplayGuard {
    t: number;
    s: string;
    n: number;
}

export interface E2eFrame {
    type: 'e2e';
    iv: string;
    data: string;
}

/**
 * Frames the relay answers itself (waking via the wake service, devices, accounts). Devices are those of the
 * signed-in account; creating, changing others and deleting accounts needs an account with `admin`.
 */
export type RelayRequest =
    /** Chats across relays: the relay's settings (admins also the block list). */
    | { type: 'federation' }
    /** An admin changes them; `domain`: null takes the domain away. */
    | { type: 'federation_set'; enabled?: boolean; domain?: string | null; blocked?: string[] }
    /** The own account's name at the mailbox (relay/src/mailbox-client.ts): take one, `recovery` for one of a former computer, or switch it. */
    | { type: 'mailbox_set'; name?: string; recovery?: string; on?: boolean }
    | { type: 'wake_status' }
    | { type: 'wake'; host: string }
    | { type: 'devices' }
    | { type: 'device_logout'; id: string }
    | { type: 'accounts' }
    /** Answers "account_created" with a pairing token for the new account's first device. */
    | { type: 'account_create'; name: string; admin?: boolean; reach?: Reach; /** see RelayAccount.machines; missing = all */ machines?: string[] }
    /** `password`: own account only; `admin` and `reach`: not for one's own account. */
    | { type: 'account_update'; id: string; name?: string; password?: string; admin?: boolean; reach?: Reach; /** with reach 'listed' */ contacts?: string[];
        /** the relay's machines it runs on, null = all of them (RelayAccount.machines) */ machines?: string[] | null;
        /** profile picture (isAccountAvatar), null removes it; one's own, or any account for an admin */ avatar?: string | null;
        /** the user name (RelayAccount.handle); one's own, or any account for an admin */ handle?: string;
        /** RelayAccount.manageBots; an admin's to set, not for one's own account */ manageBots?: boolean }
    /** Removes the account, its devices and, on every machine, its data; not for 'main'. */
    | { type: 'account_delete'; id: string }
    /** A new invitation for another account (the last one expired); answers "account_invite". Not for 'main'. */
    | { type: 'account_invite'; id: string }
    /** Who is waiting behind the QR code of a new device ("pair_wait"); answers "pair_request". */
    | { type: 'pair_request'; id: string }
    /** Signs that device in: `box` holds its pairing link, sealed for its key; answers "pair_approved". */
    | { type: 'pair_approve'; id: string; box: PairBox }
    /** The second factor of 'main' (answers "totp"); other accounts only learn that it is not theirs to set. */
    | { type: 'totp_status' }
    /** A new secret to scan (answers "totp_setup"); it counts only once confirmed. `label`: names the relay in the app. */
    | { type: 'totp_begin'; label?: string }
    /** Confirms the new secret with a code from the authenticator app; answers "totp" or error totp_wrong_code. */
    | { type: 'totp_confirm'; code: string }
    /** Switches the second factor off, with a current code; answers "totp" or error totp_wrong_code. */
    | { type: 'totp_off'; code: string }
    /** The machines joined by invitation; answers "machine_tokens". Only 'main'. */
    | { type: 'machine_tokens' }
    /** Logs a joined machine out: its token is gone and its backend disconnected; answers "machine_tokens". */
    | { type: 'machine_token_remove'; machine: string }
    /**
     * An invitation for the computer this device sits at (the desktop app after its sign-in); answers "machine_own".
     * Every account may ask: 'main' gets a machine of the relay, another account a machine bound to it.
     */
    | { type: 'machine_own' };

/**
 * The part behind '#' of a pairing link (`pair=…&e2e=…`), sealed for a device that shows a QR code: ECDH P-256 of
 * `pk` (the approving device's one-time key) with the waiting device's key, HKDF-SHA-256, AES-256-GCM with the request
 * id as additional data. Its key travels only in the QR code, so the relay can neither read nor swap the link.
 */
export interface PairBox {
    pk: string;
    iv: string;
    data: string;
}

/** An account on the relay: a person or role with its own bots, chats and devices. 'main' is the relay's owner. */
export interface RelayAccount {
    id: string;
    name: string;
    /** May create, change and delete accounts. */
    admin: boolean;
    created: string;
    /** Whom the account can chat with; missing = relay from before person chats, which counts as 'all'. */
    reach?: Reach;
    /** With reach 'listed': the accounts it can chat with. */
    contacts?: string[];
    /**
     * Set up by this admin account with a setup link: its bots run only on machines bound to it, which serve nothing
     * else, and the admin's backend keeps its setup.
     */
    setupBy?: string;
    /**
     * The relay's own machines (not bound to an account) the account runs on; missing = all of them, also those to come
     * (an account with `setupBy` from before the choice: none). 'main' runs on all.
     */
    machines?: string[];
    /**
     * Whether it may create, copy, change and delete bots (an admin sets it; an admin always may). Missing = relay from
     * before this right, where every account may.
     */
    manageBots?: boolean;
    /** Profile picture as a small image data URL (isAccountAvatar); missing = initials. */
    avatar?: string;
    /**
     * The user name: at the sign-in and in the account's address for chats across relays (shared/address.ts); unique on
     * the relay. Missing = relay from before user names.
     */
    handle?: string;
    /**
     * An account for the app stores' reviewers (DEMO_ACCOUNTS on the relay): its name and password are fixed, and the
     * relay creates it again after it was deleted.
     */
    demo?: boolean;
}

/** Longest profile picture of an account the relay keeps (a 256 px JPEG is about 20,000 characters). */
export const ACCOUNT_AVATAR_MAX = 150_000;

/** A profile picture an account may carry: a PNG, JPEG or WebP data URL of at most ACCOUNT_AVATAR_MAX characters. */
export function isAccountAvatar(x: unknown): x is string {
    return typeof x === 'string' && x.length <= ACCOUNT_AVATAR_MAX && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(x);
}

/**
 * 'all': every account that reaches all (a team member); 'admins': only the admins (a customer); 'listed': only the
 * accounts in `contacts`. Admins reach everyone except a 'listed' account that does not list them.
 */
export const REACHES = ['all', 'admins', 'listed'] as const;
export type Reach = (typeof REACHES)[number];

/**
 * The public half of an account's keys for chats across relays (local/src/identity.ts): `sign` an Ed25519 key,
 * `agree` an X25519 key, each the base64 of its DER form (SPKI). The relay hands it out with the account's address.
 */
export interface PublicIdentity {
    v: 1;
    sign: string;
    agree: string;
}

export function isPublicIdentity(x: unknown): x is PublicIdentity {
    const p = x as PublicIdentity | null;
    const key = (k: unknown) => typeof k === 'string' && k.length >= 40 && k.length <= 200 && /^[A-Za-z0-9+/]+=*$/.test(k);
    return !!p && typeof p === 'object' && p.v === 1 && key(p.sign) && key(p.agree);
}

/**
 * An account's whole identity with the private keys. Lives in the account's data on its machines and travels only in
 * the encrypted sync between them (Snapshot.identity); never in a frame to a browser, the relay or a bot.
 */
export interface AccountIdentity {
    v: 1;
    /** Two machines that made one each keep the older one. */
    createdAt: string;
    sign: { publicKey: string; privateKey: string };
    agree: { publicKey: string; privateKey: string };
}

/**
 * One message between two accounts on different relays, sealed by the sending machine for the receiving account
 * (local/src/identity.ts `seal`). The relays see `from`, `to`, `id`, `ts` and the size, never the content. `v` names
 * the way it is sealed, so a later one (ratcheting keys, group keys) can sit next to this one.
 */
export interface Envelope {
    v: 1;
    /** Addresses (shared/address.ts) */
    from: string;
    to: string;
    /** The sender's id of the message: one sent again keeps it, the receiver takes it once. */
    id: string;
    ts: string;
    iv: string;
    /** AES-256-GCM of the content's JSON, the tag at the end, base64 */
    data: string;
    /** Ed25519 over the other fields, base64 */
    sig: string;
}

export function isEnvelope(x: unknown): x is Envelope {
    const e = x as Envelope | null;
    const s = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;
    return !!e && typeof e === 'object' && e.v === 1 && s(e.from, 300) && s(e.to, 300) && s(e.id, 64) && s(e.ts, 40) && s(e.iv, 24) && typeof e.data === 'string' && s(e.sig, 120);
}

/** What a relay says about itself to other relays (GET /.well-known/openfolk/relay). */
export interface RelayDocument {
    /** Versions of the protocol between relays it speaks; the highest both know is used. */
    v: number[];
    /** Its public host name: where other relays send to. */
    host: string;
    /** A domain whose addresses it serves (https://<domain>/.well-known/openfolk names this relay). */
    domain?: string;
    /** Its Ed25519 key, base64 of the DER form: every call between relays is signed with it. */
    key: string;
    software: string;
}

/** A person on another relay, as that relay hands them out (GET /.well-known/openfolk/user/<handle>). */
export interface RemoteUser {
    address: string;
    name: string;
    avatar?: string;
    identity: PublicIdentity;
}

/**
 * What became of an envelope: handed to a machine of the receiver, none of them awake (the other relay calls back
 * when one is), refused (unknown address, blocked, over a limit; trying again is no use), the other relay not
 * reachable, or one that does not know chats across relays yet.
 */
export type DeliverResult = 'delivered' | 'asleep' | 'refused' | 'unreachable' | 'unsupported';

/**
 * A contact on another relay, per account: 'asked' this account wrote first and waits for the answer, 'request' they
 * wrote first and this account has not answered, 'accepted' both write, 'declined' a request turned down (a new one
 * is ignored until `until`), 'blocked' nothing from them and nothing to them, 'removed' taken off the list (kept as
 * a mark so another machine's older copy does not bring it back).
 */
export type RemoteContactState = 'asked' | 'request' | 'accepted' | 'declined' | 'blocked' | 'removed';
export const REMOTE_CONTACT_STATES: readonly RemoteContactState[] = ['asked', 'request', 'accepted', 'declined', 'blocked', 'removed'];

/** What an account keeps about a contact on another relay (remote-contacts.json, synced like person chats). */
export interface RemoteContact {
    address: string;
    name: string;
    avatar?: string;
    /** The keys this account took for the contact; envelopes are sealed for them and checked against them. */
    identity: PublicIdentity;
    state: RemoteContactState;
    /** The user compared the safety number, or the contact came from a contact link with its fingerprint. */
    verified?: boolean;
    /** The contact's relay now names other keys: nothing goes out until the user takes them. */
    changed?: PublicIdentity;
    /** 'asked': the one message of the request went out. */
    requestSent?: boolean;
    /** 'declined': a new request counts again after this time. */
    until?: string;
    /** This account's address the contact knows, if it is one at the mailbox; missing = the one of the relay. */
    me?: string;
    updatedAt: string;
}

/** A contact as a browser sees it: no keys, the safety number instead. */
export interface RemoteContactView {
    address: string;
    name: string;
    avatar?: string;
    state: Exclude<RemoteContactState, 'removed'>;
    verified: boolean;
    keyChanged: boolean;
    requestSent: boolean;
    safetyNumber: string;
}

/** Who may write to this account from other relays: everyone with a request first, only its contacts, nobody. */
export type ContactPolicy = 'requests' | 'contacts' | 'nobody';
export const CONTACT_POLICIES: readonly ContactPolicy[] = ['requests', 'contacts', 'nobody'];

export type ContactAction = 'accept' | 'decline' | 'block' | 'unblock' | 'remove' | 'verify' | 'unverify' | 'trust_key';
export const CONTACT_ACTIONS: readonly ContactAction[] = ['accept', 'decline', 'block', 'unblock', 'remove', 'verify', 'unverify', 'trust_key'];

/** The text of a contact request (the first message to someone who does not know the sender). */
export const REQUEST_TEXT_MAX = 1000;
/** All files of one message to another relay together (no splitting yet). */
export const REMOTE_FILES_MAX = 12 * 1024 * 1024;

/** Why a name at the mailbox was not given. */
export type MailboxError = 'invalid' | 'reserved' | 'taken' | 'limit' | 'recovery' | 'offline' | 'not_ready' | 'unavailable';

/** The signed-in account and the mailbox, which gives addresses to relays nobody can reach from outside. */
export interface MailboxState {
    /** What stands behind the @ of its addresses. */
    host: string;
    /** Whether this account may take a name there. */
    available: boolean;
    name?: string;
    /** Brings the name back on another computer. */
    recovery?: string;
    on: boolean;
    connected: boolean;
    error?: MailboxError;
}

/** An account as a contact for person chats: what the relay tells backends and backends tell browsers. */
export interface Person {
    id: string;
    name: string;
    admin: boolean;
    reach: Reach;
    /** With reach 'listed' */
    contacts?: string[];
    /** Profile picture (RelayAccount.avatar); missing = initials. */
    avatar?: string;
    /** RelayAccount.handle */
    handle?: string;
    /** RelayAccount.demo: the backend gives it the demo bot (DEMO_BOT). */
    demo?: boolean;
    /** false: an admin took the right to create, change and delete bots away (RelayAccount.manageBots). */
    manageBots?: false;
}

/** May account `a` chat with account `b`? Symmetric; a 'listed' account on either side has to name the other. */
export function reaches(a: Person, b: Person): boolean {
    if (a.id === b.id) return false;
    if (a.reach === 'listed' || b.reach === 'listed') {
        const names = (x: Person, y: Person) => x.reach !== 'listed' || (x.contacts ?? []).includes(y.id);
        return names(a, b) && names(b, a);
    }
    return a.admin || b.admin || (a.reach === 'all' && b.reach === 'all');
}

/**
 * First message of the browser: device key, a one-time pairing token from a pairing link (see "pair_link"), or
 * (once per device) password, optionally with TOTP code.
 */
export type AuthRequest =
    | { type: 'auth'; device: string }
    | { type: 'auth'; pair: string; name?: string }
    /** `account`: id or name; missing = 'main'. */
    | { type: 'auth'; token: string; name?: string; totp?: string; account?: string }
    /**
     * Sign-in by QR code: instead of signing in, the connection waits (answer "pair_wait" with an id for the QR code)
     * until a signed-in device approves it ("pair_box") or the request expires (closed with 4005).
     */
    | { type: 'pair_wait'; name?: string };

export interface DeviceInfo {
    id: string;
    name: string;
    created: string;
    lastSeen: string;
    ip: string;
}

/**
 * Codes for texts the relay or a backend produces without knowing the user's language; the web app translates
 * them (`message` stays as English fallback).
 */
export type MessageCode =
    | 'device_logged_out'
    | 'too_many_attempts'
    | 'totp_required'
    | 'totp_wrong_code'
    | 'wrong_password'
    | 'pairing_invalid'
    | 'wake_not_configured'
    | 'unknown_machine'
    | 'wake_failed'
    | 'machine_not_connected'
    | 'no_machine_connected'
    /** The machine runs a backend without accounts; it serves 'main' only. */
    | 'machine_outdated'
    | 'not_allowed'
    | 'account_name_taken'
    | 'account_handle_taken';

// ---- Backend -> web app ----

export type AgentFrame =
    | { type: 'bots'; bots: Bot[]; groups: Group[]; states: Record<string, BotState>; activity: Record<string, string>; activeChats: Record<string, string>; approvals: Approval[];
        /** This backend knows ask_defer, ask_more and ask_pass; missing from backends before them */
        asks?: boolean;
        /** This backend knows ask_move */
        askMove?: boolean;
        /** Conversations that run on another machine than their bot, also those back home (newest per chat wins); missing from backends before chat_move */
        chatHomes?: ChatHome[];
        /** By bot of another machine with conversations working here: its folder on this machine */
        guestFolders?: Record<string, string>;
        /** The folders of the chat list; missing from backends before them */
        categories?: Category[];
        /** Context size in tokens per session key (bot id or conversation chatId), on this machine */
        context?: Record<string, number>;
        /** The model's context window per session key, where the engine reported it; missing from backends before it */
        contextMax?: Record<string, number>;
        /**
         * Per bot of this machine whose folder's Claude settings name a model of their own: what its 'default' resolves
         * to there, instead of the machine's (local/src/engine-default.ts); missing from backends before it. Also per
         * session key, where a running session reported another model than the settings let expect
         */
        defaultModels?: Record<string, string>;
        /** Waiting jobs per session key and chat, on this machine */
        queues?: Record<string, Record<string, number>>;
        /** Running background tasks per session key */
        background?: Record<string, BackgroundTask[]> }
    /** Running background tasks of a session (botId = session key); empty = none left. */
    | { type: 'background'; botId: string; tasks: BackgroundTask[] }
    /** New context size of a session (botId = session key); 0 after "New session". `max`: the context window, if known. */
    | { type: 'context'; botId: string; tokens: number; max?: number }
    /** `suggestion`: Claude's guess at the user's next message (see the frame 'suggestion'); missing from older backends. */
    | { type: 'history'; chatId: string; entries: HistoryEntry[]; live: LiveTurn[]; suggestion?: string }
    /** Claude's guess at the user's next message in a bot's chat, shown greyed in the empty box; '' = gone. */
    | { type: 'suggestion'; chatId: string; text: string }
    /** `result` is missing if the entry or tool is unknown. */
    | { type: 'tool_output'; chatId: string; entryId: string; toolId: string; result?: string }
    | { type: 'user'; chatId: string; entry: HistoryEntry }
    | { type: 'read'; chatId: string; id: string; ts: string }
    /** A voice message's text, turned into text after it was stored (person chats: each side transcribes its own copy). */
    | { type: 'transcript'; chatId: string; entryId: string; text: string }
    /** `since` and `files` as asked, so the web app can tell the answers to its searches apart. */
    | { type: 'search_result'; text: string; chatId?: string; since?: string; files?: boolean; hits: SearchHit[] }
    /** A waiting message was moved into the conversation `to`. */
    | { type: 'moved'; chatId: string; entryId: string; to: string }
    /** A waiting message was deleted from the queue. */
    | { type: 'deleted'; chatId: string; entryId: string }
    /** Waiting messages were discarded (stop, new session); the bot will not get them. */
    | { type: 'discarded'; chatId: string; entryIds: string[]; ts: string }
    /** `botId` missing: the sessions of every folder on the machine. */
    | { type: 'vscode_sessions'; botId?: string; sessions: VscodeSession[] }
    | { type: 'vscode_shown'; chatId: string; ok: boolean; message: string }
    | { type: 'commands'; botId: string; commands: BotCommand[] }
    | { type: 'git_changes'; botId: string; repos: GitRepo[] }
    | { type: 'git_commit'; botId: string; path: string; ok: boolean; message: string }
    | { type: 'git_pull'; botId: string; path: string; ok: boolean; message: string }
    /** `conflict`: git could not merge on its own; the merge is undone, the web app offers the bot the job. */
    | { type: 'git_branch'; botId: string; path: string; action: string; ok: boolean; message: string; conflict?: boolean }
    /** `files` with `more` left out, or for one `file` its `diff` (vault values blacked out, `cut`: only its start). */
    | { type: 'git_show'; botId: string; path: string; commit: string; file?: string; files?: { status: string; path: string }[]; more?: number; diff?: string; cut?: boolean; error?: string }
    /** Output of a running "terminal_run", stdout and stderr together, vault values blacked out. */
    | { type: 'terminal_output'; botId: string; id: string; text: string }
    /** The end of a "terminal_run": exit code (null = stopped), the folder it ended in. */
    | { type: 'terminal_done'; botId: string; id: string; code: number | null; cwd: string; stopped?: boolean; truncated?: boolean; error?: string }
    /** One picture of a bot's browser (JPEG, base64); the next comes after "browser_view_ack". */
    | { type: 'browser_view_frame'; botId: string; id: string; seq: number; data: string }
    /** The tabs and which one shows, on open and on every change. `shared`: the bot's own browser tool uses this browser. `home`: the website of the bot's folder (bot-website.ts), missing = none found. */
    | { type: 'browser_view_state'; botId: string; id: string; tabs: BrowserTab[]; active: string; shared: boolean; home?: string;
        /** A check whether a human is there shows (Cloudflare Turnstile, hCaptcha, reCAPTCHA): often failing for a driven browser. */
        challenge?: boolean }
    /** After a click or Tab in the view: what the page's focused element takes, so a phone can open its keyboard. */
    | { type: 'browser_view_focus'; botId: string; id: string; field: BrowserField }
    /** Answer to the input "copy": the text selected on the page ('' = none). */
    | { type: 'browser_view_copied'; botId: string; id: string; text: string }
    /** Where the page has fields to type into, [x, y, width, height] as shares of the picture: a tap there opens the keyboard at once (iOS wants that inside the tap). */
    | { type: 'browser_view_fields'; botId: string; id: string; rects: number[][];
        /** Among them those of a sign-in: "Sign in with the vault" is offered. */
        signIn?: boolean }
    /** The mouse pointer's shape over the page (a CSS cursor name). */
    | { type: 'browser_view_cursor'; botId: string; id: string; cursor: string }
    /** The page asks for a file: the app offers to pick one on the device, sent back as the input "files". */
    | { type: 'browser_view_chooser'; botId: string; id: string; multiple: boolean }
    /** The browser finished a download, ready to fetch with file_get. */
    | { type: 'browser_view_download'; botId: string; id: string; file: BrowserDownload }
    /** The view ended on the machine: closed, the browser ended, or nothing came from the app for too long. */
    | { type: 'browser_view_closed'; botId: string; id: string; reason: 'closed' | 'browser' | 'idle' }
    /**
     * Answer to "browser_show". `window: false`: it cannot be a window there (no desktop app in the user's session, or
     * the bot is at work in a browser it started out of sight); the app shows the view instead.
     */
    | { type: 'browser_shown'; botId: string; window: boolean }
    /**
     * Answer to "dashboard_open": the address to load, good for a minute and once when `signedIn` (it then carries a
     * token that signs the user in; without, the dashboard asks for its own sign-in).
     */
    | { type: 'dashboard_link'; botId: string; url: string; signedIn: boolean; external?: boolean }
    /** Answer to "browser_open_file": the tab is open. */
    | { type: 'browser_file_opened'; botId: string; path: string }
    /** Open repos per bot, for all bots running on this machine (replaces the machine's previous state); sent on every change. */
    | { type: 'git_status'; status: Record<string, GitRepo[]> }
    /**
     * Backend state: start time, backend code changed since (not empty = restart needed) and a requested restart
     * that is still waiting. Sent on connect and on every change.
     */
    | { type: 'backend_status'; since: string; changed: string[]; requested?: { reason: string; since: string };
        /** While a restart waits: what holds it up (bots working, open approvals); missing = backend from before. */
        blockers?: string[];
        /** PROTOCOL_VERSION and MIN_CLIENT_PROTOCOL of the backend; missing = backend from before (version 0). */
        protocol?: number; minClientProtocol?: number;
        /** Handover targets this machine offers the account; missing = backend from before, which knows only 'ide'. */
        handover?: HandoverTarget[];
        /** Name of the IDE "Open in the IDE" opens (the machine setting); missing when the .env sets its own command or from older backends. */
        ide?: string;
        /** The file manager "Show in folder" opens on this machine, for the account of the machine; missing where there is none. */
        reveal?: RevealTarget;
        /** This machine can ask the marketplace (`market`); missing = switched off or an older backend. */
        market?: true;
        /** This machine has a workshop (WorkshopAgent) and the account is its owner. */
        workshop?: true;
        /** Version of OpenFolk the backend runs (local/package.json); missing = backend before 0.2.1. */
        version?: string;
        /** Version of the relay this backend is connected to, from its relay_hello; missing = relay before 1.1.0 or backend before it. */
        relayVersion?: string }
    /**
     * History of a VS Code session: `from` is the index of the first entry; from there the browser replaces its
     * state (everything on open, afterwards only the changed end).
     */
    | { type: 'vscode_history'; sessionId: string; from: number; entries: HistoryEntry[]; working: boolean }
    /** Answer to conversation_new to the requesting browser, which then opens it. */
    | { type: 'conversation_created'; chatId: string }
    /** Pinned messages: one chat after a change, all on connect (chatId missing). */
    | { type: 'pinned'; chatId?: string; entries?: PinnedEntry[]; all?: Record<string, PinnedEntry[]> }
    /** A message was liked or the like taken back: by this account, or in a person chat by the other person. */
    | { type: 'liked'; chatId: string; entryId: string; on: boolean }
    /** A card in a person chat changed: answered, its bot is done, its result went or came. */
    | { type: 'ask'; chatId: string; entryId: string; ask: PersonAsk }
    /** Read state: changed chats, all on connect (`all`). */
    | { type: 'seen'; state: Record<string, SeenEntry>; all?: boolean }
    /** Shared settings (language), on connect and after every change. */
    | { type: 'settings'; settings: SharedSettings }
    | { type: 'delta'; chatId: string; botId: string; text: string }
    | { type: 'tool'; chatId: string; botId: string; tool: ToolCall }
    | { type: 'tool_result'; chatId: string; botId: string; id: string; ok: boolean; result: string; durationMs: number }
    | { type: 'tool_progress'; chatId: string; botId: string; id: string; summary: string }
    /** The running turn's checklist, whole, after every change. */
    | { type: 'checklist'; chatId: string; botId: string; items: ChecklistItem[] }
    /** Answer to rewind_files: the preview (dryRun) or what was rewound. */
    | { type: 'rewind_result'; chatId: string; entryId: string; dryRun: boolean; result: RewindResult }
    /** Answer to context_detail, mcp_toggle and mcp_reconnect; `detail` missing: no Claude process runs for the chat. */
    | { type: 'context_detail'; chatId: string; detail?: ContextDetail; error?: string }
    | { type: 'attachment'; chatId: string; botId: string; attachment: Attachment }
    | { type: 'done'; chatId: string; botId: string; entry: HistoryEntry; durationMs: number }
    /** botId: session key as in `bots.states` (bot id or conversation chatId). */
    | { type: 'state'; botId: string; state: BotState; detail?: string; activity?: string; /** chat of the running job */ chatId?: string;
        /** Waiting jobs of this session per chat (empty if none) */ queue?: Record<string, number> }
    | { type: 'approval'; approval: Approval }
    /** The open jobs this machine's bots gave other bots (all of them, on every change and to a new browser). */
    | { type: 'jobs'; jobs: Job[] }
    /** Jobs this machine's bots gave other bots, per pair 'from>to', over the last `days` days (local/src/job-stats.ts). */
    | { type: 'job_stats'; days: number; counts: Record<string, number> }
    /** Bot id -> level (1 to 5), as this machine knows the numbers. */
    | { type: 'careers'; levels: Record<string, number> }
    | { type: 'recap'; recap: Recap }
    /** A bot just reached milestones or a new level, for the moment of success (webapp/js/celebrate.js). */
    | { type: 'career_news'; botId: string; level?: number; milestones: MilestoneId[] }
    /** All missions of the account, after every change (from the mission's machine) and on request. */
    | { type: 'missions'; missions: Mission[] }
    /** `metricsError`: the project's metrics.json exists but cannot be read. */
    | { type: 'mission_detail'; id: string; events: MissionEvent[]; metrics: MissionMetrics | null; metricsError?: string }
    | { type: 'mission_proposal'; proposal: MissionProposal; id?: string }
    /** Answer to mission_save: the mission's id, also for a new one. */
    | { type: 'mission_saved'; id: string }
    /** `expired`: nobody answered in time; the web app leaves the card in place, marked, until the chat is drawn anew. */
    | { type: 'approval_done'; id: string; chatId: string; result: string; expired?: boolean }
    /** The answer to "transcribe": the text, or why there is none. */
    | { type: 'transcribed'; id: string; ok: boolean; text?: string; message?: string }
    | { type: 'error'; chatId?: string; botId?: string; message: string; /** for an unknown request its type */ request?: string; code?: MessageCode }
    | { type: 'account'; subscription: string | null; model: string; version: string; apiKeySource: string; /** missing = Claude Code */ engine?: Engine }
    /** Models of the CLI on this machine (queried and stored when the backend starts). */
    | { type: 'models'; models: ModelInfo[] }
    | { type: 'usage'; usage: Usage; /** missing = Claude subscription */ engine?: Engine }
    /** The usage endpoint could not be asked (API key, not signed in, older CLI). */
    | { type: 'usage_refresh_failed'; message: string }
    /** The account's Claude sign-ins on this machine (machine set by the relay), after claude_signins and every change. */
    | { type: 'claude_signins'; state: ClaudeSignInsState }
    /** The account's Codex sign-ins on this machine, after codex_signins, every change and every step of an adding. */
    | { type: 'codex_signins'; state: CodexSignInsState }
    | { type: 'routines'; routines: Routine[] }
    | { type: 'bot_info'; botId: string; info: BotInfo }
    | { type: 'bot_prompt'; botId: string; engine: Engine; parts: BasePreview[] }
    /** What a "knowledge_import" kept (names of the facts) and left out, with why; both empty: no facts found. */
    | { type: 'knowledge_imported'; botId: string; saved: string[]; skipped: { name: string; reason: KnowledgeImportSkip }[] }
    | { type: 'bot_suggestion'; what: SuggestionRequest['what']; result?: SuggestionResult; error?: string; /** for a group's picture */ group?: boolean }
    /**
     * `asked`: the folder as sent; `folder`: as this machine stores it; `remote`: its repository's origin; `push`
     * false: git here has no credentials to push there
     */
    | { type: 'folder_checked'; asked: string; ok: boolean; folder?: string; remote?: string; push?: false; message?: string; refused?: FolderRefusal }
    /** `asked`: the folder as sent; `repos`: the repos below it (up to three levels, as this machine stores them) */
    | { type: 'folder_repos_listed'; asked: string; ok: boolean; repos?: string[]; message?: string }
    /** `credentials`: git refused the clone for want of credentials (a private repository); the app points to the git token. */
    | { type: 'folder_cloned'; url: string; ok: boolean; folder?: string; push?: false; message?: string; refused?: FolderRefusal; credentials?: true }
    /** `errors`: what is wrong with the manifest, one line each; `credentials`: a private repository wants a token. */
    /** The catalog's agents; `source` names it, missing when this machine has no catalog set (CATALOG_URL). */
    | { type: 'catalog_listed'; ok: boolean; source?: string; entries?: CatalogEntry[]; message?: string; /** The checked skills that ship with OpenFolk, for admins; there with ok false too */ skills?: SkillOffer[] }
    /** The skills of the catalog after a change, to every app of the account. */
    | { type: 'skill_offers'; offers: SkillOffer[] }
    | { type: 'package_previewed'; url: string; ok: boolean; preview?: PackagePreview; message?: string; errors?: string[]; credentials?: true }
    /** `view` missing: the service is switched off or cannot be reached (`message`). */
    | { type: 'market_listed'; ok: boolean; view?: MarketView; message?: string }
    | { type: 'market_redeemed'; ok: boolean; group?: string; message?: string }
    | { type: 'market_checkout_ready'; agent: string; ok: boolean; url?: string; message?: string }
    | { type: 'market_staged'; agent: string; ok: boolean; preview?: PackagePreview; message?: string; errors?: string[] }
    /** `message`: why the workshop cannot be shown, or why a decision was not taken. */
    | { type: 'workshop_listed'; ok: boolean; folder?: string; agents?: WorkshopAgent[]; message?: string }
    | { type: 'workshop_staged'; agent: string; ok: boolean; preview?: PackagePreview; message?: string; errors?: string[] }
    /** `todo`: secrets left empty, now points on the user's list. */
    | { type: 'package_installed'; stagingId: string; ok: boolean; botId?: string; todo?: string[]; message?: string; refused?: FolderRefusal }
    /** `files`: written (or with dryRun: would be); `facts`: the bot's facts, for the user to choose; `secrets`: names only. */
    | { type: 'package_exported'; botId: string; ok: boolean; dryRun?: boolean; files?: string[]; facts?: { name: string; description: string; personal: boolean }[]; secrets?: string[]; findings?: string[]; message?: string }
    /** `changes`: what the newer version changes in what the bot may do; `blocked`: why it cannot be taken over here. */
    | { type: 'package_updated'; botId: string; ok: boolean; dryRun?: boolean; from?: string; to?: string; changes?: string[]; blocked?: string; message?: string }
    /** `events`: what is kept on this machine and would be sent (`send` false: nothing is sent yet). */
    | { type: 'package_telemetry_state'; consent: boolean; send: boolean; events: Record<string, string | number | boolean>[] }
    /** `folder`: where the repository goes; `existing`: a clone of it is there already, saving uses it as it is. */
    | { type: 'folder_proposed'; url: string; ok: boolean; folder?: string; existing?: boolean; message?: string }
    /**
     * `folder`: the folder listed ('' = the list of allowed roots), the nearest existing one inside the roots when the
     * asked one is missing; `parent`: one level up ('' = the list of roots, missing at the top); `folders`: full paths.
     */
    | { type: 'folder_listed'; asked: string; ok: boolean; folder?: string; parent?: string; folders?: string[]; message?: string }
    /** `account`: whose servers, when the machine's owner asked for another account's. `botId`: those of its folder. */
    | { type: 'mcp_servers'; account?: string; botId?: string; state: McpServersState }
    /** The folders of the machine that sends it an account is limited to; null = every allowed one. */
    | { type: 'account_folders'; account: string; folders: string[] | null }
    /** `folder`: the folder created (or the empty one of that name that was there), as this machine stores it. */
    | { type: 'folder_created'; name: string; ok: boolean; folder?: string; message?: string; refused?: FolderRefusal }
    /** `message`: why the folder stays (shared with other bots, open git work, protected, missing). */
    | { type: 'folder_delete_checked'; botId: string; ok: boolean; folder?: string; message?: string }
    /** The working folder of a deleted bot was deleted with it. */
    | { type: 'folder_deleted'; botId: string; folder: string }
    /**
     * `folder`: the bot's folder on this machine; `action`: it is there (`use`), the repository is cloned (`clone`) or
     * the folder is created (`create`). Not ok: the bot has no place or it is taken; the app asks for the folder then.
     */
    /** The copy of "bot_duplicate": `id` is the new bot. */
    | { type: 'bot_duplicated'; botId: string; id: string }
    /** The answer to 'chat_move', as 'bot_moved'. */
    | { type: 'chat_moved'; chatId: string; ok: boolean; dryRun?: boolean; folder?: string; action?: MoveAction; message?: string; refused?: FolderRefusal }
    | { type: 'bot_moved'; botId: string; ok: boolean; dryRun?: boolean; folder?: string; action?: MoveAction; message?: string; refused?: FolderRefusal }
    /**
     * A file the app asked for. In pieces (file_get with `parts`): "file_part" frames first, each a slice of the Base64
     * text cut at a multiple of 4 so the slices simply join, `size` the length of the whole text; then "file" with the
     * last slice and `parts: true`.
     */
    | { type: 'file'; path: string; name: string; mime: string; data: string; parts?: boolean }
    | { type: 'file_part'; path: string; name: string; size: number; data: string }
    /** One level of a bot's folder; `truncated`: how many entries beyond the first 500 were left out. */
    | { type: 'files_listed'; botId: string; path: string; entries: FileEntry[]; truncated?: number }
    /** The hits of "files_find", shallow ones first; `truncated`: the search stopped at its limit, there may be more. */
    | { type: 'files_found'; botId: string; text: string; hits: FileHit[]; truncated?: boolean }
    /**
     * A file for the file page: `text` for text files (UTF-8, without BOM; the first MiB when `truncated`), nothing
     * for `binary` (the app shows images and offers downloads through file_get).
     */
    | { type: 'file_content'; botId: string; path: string; mime: string; size: number; mtime: number; kind: 'text' | 'binary'; text?: string; truncated?: boolean }
    /** `conflict`: the file changed since the app read it (its `mtime` given), nothing was written. */
    | { type: 'file_written'; botId: string; path: string; ok: boolean; mtime?: number; size?: number; conflict?: boolean }
    /** The audio for "speech_get" (base64), or why there is none; the web app then reads with the device's voice. */
    | { type: 'speech'; id: string; mime?: string; data?: string; error?: string }
    /** OpenAI's SDP answer to "talk_connect", or why there is none. */
    | { type: 'talk_answer'; id: string; sdp?: string; error?: string }
    /** VAPID key for Web Push and the channels this backend can send to ('web', 'apns', 'fcm'; missing = only 'web'). */
    | { type: 'push_key'; publicKey: string; channels?: ('web' | 'apns' | 'fcm')[] }
    | { type: 'push_settings'; settings: PushSettings }
    /** Result of machine_shutdown, to all browsers; `at` = planned time (ISO) when it shuts down or restarts. */
    | { type: 'machine_shutdown_result'; cancel: boolean; ok: boolean; at?: string; message?: string; restart?: boolean }
    /**
     * State of the automatic Windows sign-in, on connect and after every change to all browsers; an error while
     * toggling only to the requesting one. `password`: stored, otherwise it cannot be switched on.
     */
    | { type: 'machine_autologon_status'; ok: boolean; on?: boolean; password?: boolean; message?: string }
    /**
     * What this machine's settings allow (machine settings, AUTOLOGON_METHOD); on every connect of a browser.
     * `restart` missing = older backend, which would shut down instead of restarting.
     */
    | { type: 'machine_capabilities'; shutdown: boolean; shutdownSeconds: number; cancelShutdown: boolean; autologon: boolean; restart?: boolean;
        /** Whether a bot here can drive the user's Chrome (user-chrome.ts). Missing from older backends. */
        userChrome?: UserChromeState;
        /** Takes over single conversations (chat_move); missing from older backends */
        chatMove?: boolean }
    /** How "Sign in with the vault" went (vault_login); `id` the entry. */
    | { type: 'vault_login'; id: string; result: VaultLoginResult;
        /** The page asked for a one-time code: typed in ("filled"), or the entry has none ("no_form"). */
        code?: boolean }
    /**
     * The invitation for one more machine: the link (relay, one-time token, end-to-end key behind '#') and the command
     * to run there. Carries the key, so it only travels encrypted, like "pair_link".
     */
    | { type: 'machine_join_link'; url: string; command: string; expiresAt: string; e2e: boolean }
    /** The setups this admin account made (tokens only as "stored"). */
    | { type: 'setups'; list: AccountSetupView[] }
    /**
     * A setup link (`<relay>/#setup=<token>&e2e=<key>`) for the account, or none after `revoke`. Carries the key, so it
     * only travels encrypted.
     */
    | { type: 'setup_link'; account: string; url?: string; expiresAt?: string }
    /**
     * This machine's usage of a month (usage.ts); the app adds the machines' answers. `base`: the base load of the bots
     * that run here (base-load.ts), missing from backends before it.
     */
    | {
        type: 'usage_summary'; month: string; usage: UsageMonth; base?: Record<string, BaseLoad>;
        /** Per bot its share in percent of the current weekly quota of each plan (plan-share.ts); missing from older backends. */
        week?: Record<string, Partial<Record<'claude' | 'codex', number>>>;
    }
    /** The hosting targets, their orders and running costs (admins only; others get empty lists). `created`: the id a hosting_save of this browser made. */
    | { type: 'hosting'; targets: HostingTarget[]; orders: HostingOrder[]; costs: Record<string, { eur: number; unknown: number; count: number }>; created?: string }
    /** The account's points "for you to do" (open ones and those answered in the last week), on connect and after every change. */
    | { type: 'todos'; list: Todo[] }
    /** The decisions kept for a card with items, after one changed. */
    | { type: 'todo_answers'; id: string; answers: TodoItemAnswer[] }
    /** The card is not open any more, without what an app may have sent just now: withdrawn, replaced or answered before. */
    | { type: 'todo_gone'; id: string }
    /** Answer to ask_move to the requesting browser: the chat the card is in now. */
    | { type: 'ask_moved'; id: string; chatId: string }
    /** The cards of other people this account has not answered yet, for the list of questions. */
    | { type: 'person_asks'; list: { chatId: string; entryId: string; ts: string; ask: PersonAsk; deferred?: AskDeferred }[] }
    /**
     * A bot's tasks.md, on tasks_get and when the file or the pending changes change. `file` missing: there is none.
     * `pending`: changes asked for that the bot is still writing; `chatId`: the conversation it writes them in.
     */
    | { type: 'tasks'; botId: string; file?: string; mtime?: string; blocks: TaskBlock[]; pending: TaskChange[]; chatId?: string;
        /** Tasks being implemented: key -> the conversation of that job. Missing from the first version. */
        work?: Record<string, string>;
        /** Keys of `work` whose conversation only evaluates the task so far ("Evaluate"). */
        evaluating?: string[];
        /** The plans of the bot's folder, newest first; missing where the bot runs on another machine or has none. */
        plans?: PlanItem[];
        /** The goals of the folder's goals.md in its order, [] without any; missing from a backend that knows no goals. */
        goals?: GoalItem[];
        goalsFile?: string }
    /** The conversation a task_work of this browser started (or the one that had it already). */
    | { type: 'task_work'; botId: string; key: string; chatId: string }
    | { type: 'task_detail'; botId: string; key: string; text: string }
    /** A bot's tasks-done.md: its tasks (newest month first, at most 500) and their texts by key; `file` missing: none. */
    | { type: 'tasks_archive'; botId: string; file?: string; tasks: TaskItem[]; texts: Record<string, string> }
    /** This machine's notifications of the account (the last week, at most 200), on connect and after every change. */
    | { type: 'notifications'; list: AppNotification[] }
    /** The vault of a bot's folder (its .env) without the secret values; `error` when the machine could not read or write it. */
    | ({ type: 'vault_folder'; error?: string } & VaultFolderView)
    /** The .env sync of the sending machine, asked for or after a change, to the admin's browsers. */
    | { type: 'env_sync'; view: EnvSyncView }
    | { type: 'assistants'; view: AssistantsView }
    /** `asks` missing: the request is unknown or too old. */
    | { type: 'assistant_request'; id: string; asks?: { name: string; host: string } }
    | { type: 'assistant_decided'; id: string; url?: string }
    /** After a secret of a folder was replaced: these places on the machine still hold the value it had. */
    | { type: 'env_same'; id: string; name: string; places: { folder: string; name: string }[] }
    /** The vault's entries without their values, to the admin's browsers on connect and after every change. */
    | { type: 'vault'; entries: VaultEntryView[] }
    /** Answer to routine_hook_vault: saved as this entry, or why not. */
    | { type: 'routine_hook_vault'; id: string; ok: boolean; entry?: string; message?: string }
    /** Values of the vault written over or deleted on the sending machine, newest first, without the values. */
    | { type: 'vault_history'; items: VaultOldValue[] }
    /** `key`: the recovery key, only as the answer to "vault_key_show" and only to the browser that asked. */
    | { type: 'vault_key'; state: VaultKeyState; key?: string }
    /** The password managers of the sending machine, asked for or after a change, to the admin's browsers. */
    | { type: 'password_managers'; managers: PasswordManagerStatus[] }
    /** The logins of 1Password on the sending machine; `added`: so many were just taken over, `error`: why there is no list. */
    | { type: 'password_manager_items'; items: PasswordManagerItem[]; added?: number; error?: string;
        /** Titles of the logins that could not be taken over (no password, too short) */
        failed?: string[] }
    /** The chat the voice conversation runs in (talk_start). */
    | { type: 'talk_started'; botId: string; chatId: string }
    /**
     * Settings of this machine, to the main account's browsers on connect and after every change. `anthropicKey`,
     * `gitPushToken`, `engineKeys`: such a secret is stored. `offers`: what this machine can do at all, whatever the settings say (the settings page greys out
     * the rest); `shutdownMethod`: how it shuts down, from the .env.
     */
    | {
        type: 'machine_settings'; settings: MachineSettings; anthropicKey: boolean; gitPushToken: boolean;
        offers: {
            shutdown: boolean; ide: boolean; terminal: boolean; voice: boolean;
            /** The .env of this machine sets its own IDE command (HANDOVER_IDE): the IDE choice does not apply. Missing from older backends. */
            ideFromEnv?: boolean;
            /** A browser for the bots is found on this machine (bot-browser.ts findBrowser). Missing from older backends. */
            browser?: boolean;
            /** The Claude Desktop app was used on this machine (handover.ts). Missing from older backends. */
            desktop?: boolean;
        }; shutdownMethod: string;
        /** Whether the documents folder can be reached. Missing from backends before it. */
        documents?: DocumentsState;
        /** Missing from backends before the setup button. */
        voice?: VoiceSetup;
        /** Missing from backends before the setup of the browser automation. */
        browserAutomation?: BrowserAutomationSetup;
        /** Missing from backends before the setup of Node.js. */
        node?: NodeSetup;
        /** Missing from backends before keys for the other engines. */
        engineKeys?: Partial<Record<KeyEngine, boolean>>;
        /**
         * The default model the engines' own settings name on this machine (Claude's settings.json, Codex's config.toml);
         * missing = their built-in one. Missing from backends before it (2026-12-10).
         */
        engineDefaults?: Partial<Record<DefaultModelEngine, string>>;
        /**
         * The default thinking effort the engines' settings name here (Claude's settings.json `effortLevel`, Codex's
         * config.toml `model_reasoning_effort`); missing = the model's own. Missing from backends before it (2026-12-10).
         */
        engineEfforts?: Partial<Record<DefaultModelEngine, EffortLevel>>;
        /** The allowed folders (ALLOWED_ROOTS); the first is the folder for bots while botFolder is ''. Missing from older backends. */
        roots?: string[];
        /** Claude with 'both' only. */
        keyFallback?: KeyFallbackState;
    }
    | { type: 'pong' }
    /**
     * The people this account can chat with (from the relay, filtered by reach) and its person chats; on connect and
     * after every change. Empty list: a relay without person chats or nobody else on it. `manageBots`: whether this
     * account may create, change and delete bots (RelayAccount.manageBots); missing = backend from before this right.
     */
    | { type: 'people'; list: Person[]; chats: PersonChat[]; manageBots?: boolean }
    /** This account's contacts on other relays and its own address; `address` null = this relay has no chats across relays. */
    | { type: 'contacts'; list: RemoteContactView[]; me: { address: string | null; link: string | null; fingerprint: string | null; policy: ContactPolicy } }
    | { type: 'contact_added'; address: string; error?: 'invalid' | 'self' | 'unknown' | 'unreachable' | 'unsupported' | 'fingerprint' | 'off' }
    /** A message to another relay arrived there ('sent') or was given up after a week ('failed'). */
    | { type: 'delivery'; chatId: string; id: string; state: 'sent' | 'failed' }
    /** A report went out (ClientFrame `report`): the admins (account ids) whose person chat it is in. */
    | { type: 'report_sent'; chatId: string; entryId: string; admins: string[] }
    /**
     * Pairing link for a new device (`<relay>/#pair=<token>&e2e=<key>`), valid until `expiresAt`, with the QR code
     * as SVG. The link carries the end-to-end key, so it only ever travels encrypted.
     */
    | { type: 'pair_link'; url: string; expiresAt: string; svg: string; /** the link includes the end-to-end key */ e2e: boolean }
    /**
     * What the setup checklist needs from this machine: how it reaches the relay (embedded: only this computer, a
     * phone needs a relay on a server), whether it runs in a container (other commands) and which engines can run here. Sent
     * on connect and on every change.
     */
    | { type: 'setup_status'; relay: 'embedded' | 'remote'; container: boolean; engines: EngineStatuses;
        /** How this account signs in to Claude Code on this machine; missing = the plain `claude` (the machine's owner) */
        claudeCommand?: string;
        /** The account (e-mail) Claude Code's subscription login runs on here; missing = not signed in, on the key, or not known */
        claudeEmail?: string;
        /** The backend can sign in to Claude Code here ("claude_sign_in"): in the browser on this machine, or in a terminal */
        claudeTerminal?: boolean;
        /**
         * A container: the owner signs in to Claude with this command, typed in a terminal of the container (Coolify's
         * terminal, docker compose exec), also from a phone or tablet. The web app shows it in steps instead of the
         * button. Missing from older backends and for other accounts.
         */
        claudeLogin?: string;
        /** The owner can sign in to Claude in a terminal inside the app ("claude_terminal"); missing from older backends. */
        claudeTerminalLogin?: boolean;
        /**
         * A turn failed on the Claude sign-in although the stored login looks fine (its token expired or was revoked):
         * `engines.claude` is 'sign_in' then and the settings offer to sign in again. Gone after a sign-in or a turn
         * that works.
         */
        claudeExpired?: boolean;
        /** When Claude's subscription sign-in here ends (ISO); missing = not known (older CLI or backend), or not on it. */
        claudeExpires?: string;
        /**
         * `engines.claude` is 'missing' and OpenFolk's own Claude Code is not installed here: the command that brings it
         * (a checkout whose npm left out the optional package), '' where none helps (desktop app, container: install anew)
         */
        claudeRepair?: string;
        /** Every engine is switched off here (a new installation): the main account picks first */
        noEngine?: boolean;
        /** Git hosts of this machine's bots' repositories that git here cannot push to without asking */
        push?: PushGap[];
        /** Main account, embedded relay: a relay can be booked here (RELAY_SHOP_URL not off) */
        relayShop?: true;
        /** With relayShop: the shop's address; its /terms, /withdrawal and /privacy lead to the legal texts */
        relayShopUrl?: string;
        /** Main account, a relay booked at the shop is in use: the shop's page to manage the subscription (/account) */
        relayAccount?: string;
        /** Main account, back at the embedded relay from a booked one: relayAccount is kept for its running subscription; "relay_order" forget hides it */
        relayAccountKept?: true;
        /** Main account: the booking of a relay that runs or ended (relay_order) */
        relayOrder?: RelayOrderView;
        /** Main account: the relay in use was claimed from the app, "relay_leave" goes back to the embedded one */
        relayLeave?: true }
    /**
     * Sign-in with a device code: `code` with the link and the code to enter there, then `done` or `failed`. To all
     * browsers, so the one that started it sees the outcome even after a reconnect.
     */
    | { type: 'engine_login'; engine: DeviceLoginEngine; state: 'fetching' | 'code' | 'done' | 'failed'; percent?: number; url?: string; code?: string; message?: string }
    /**
     * The sign-in to Claude Code runs on the machine (to the asking browser only): `browser` = `claude auth login` has
     * opened the browser there and the backend notices the outcome itself; `view` = a machine without a desktop (a server
     * with a virtual display) shows Anthropic's page in a browser of its own, which the app opens as a browser view with
     * botId "@claude-sign-in" (owner only, ends with the sign-in); missing = a terminal is open (no desktop of its own,
     * or a backend from before). A failure comes later as an error with request "claude_sign_in".
     */
    | { type: 'claude_sign_in'; via?: 'browser' | 'view' }
    /**
     * Where the terminal of the sign-in stands (to every device of the owner's account): the CLI's output so far, colors
     * removed, never a line typed; `idle` = none runs. After `done` the backend notices the login itself.
     */
    | { type: 'claude_terminal'; state: 'idle' | 'running' | 'done' | 'failed'; output: string }
    /** The relay is claimed; `url` signs the asking device in there. The backend moves over a moment later. */
    | { type: 'relay_claimed'; url: string }
    /** Back at the embedded relay; `url` signs the asking device in there (http://127.0.0.1). The backend moves a moment later. */
    | { type: 'relay_left'; url: string }
    | E2eFrame
    /** Backend with E2E_KEY received an unencrypted frame: the browser needs the key. */
    | { type: 'e2e_required' };

// ---- Relay -> web app (produced by the relay itself) ----

export interface MachineStatus {
    active?: boolean;
    speed?: number | null;
    error?: string;
}

/** A backend turned away under the name of a connected machine (RelayFrame 'agents'). */
export interface MachineClash {
    /** the name it signed in with, the one already connected */
    machine: string;
    /** its own computer name (header X-Host) */
    host: string;
    /** ISO time of its last attempt */
    at: string;
}

export type RelayFrame =
    | { type: 'federation'; enabled: boolean; host: string | null; domain: string | null; /** admins only */ blocked?: string[];
        /** why a change was not taken */ error?: 'invalid' | 'domain_unverified';
        /** Missing on relays before the mailbox or with MAILBOX_HOST=off. */ mailbox?: MailboxState }
    /**
     * `gone`: machines not connected, with the time (ISO) their backend was last connected. `clashes`: computers whose
     * backend the relay turns away because it signs in under the name of a machine already connected (a .env copied
     * with MACHINE_NAME), with the time of the last attempt; missing with relays before it.
     */
    | { type: 'agents'; online: string[]; gone?: Record<string, string>; clashes?: MachineClash[] }
    | { type: 'auth'; ok: boolean; message?: string; code?: MessageCode; /** TOTP code needed */ totp?: boolean; /** device logged out, key deleted */ loggedOut?: boolean;
        /** new device key after password login */ device?: { id: string; token: string; name: string };
        /** the account this device belongs to; missing = relay without accounts */ account?: { id: string; name: string; admin: boolean } }
    | { type: 'devices'; list: DeviceInfo[]; current: string }
    /** Whether the second factor is on; `available`: this account may set it (only 'main'). */
    | { type: 'totp'; active: boolean; available: boolean }
    /** The secret being set up, as text and as the address for the QR code. */
    | { type: 'totp_setup'; secret: string; uri: string }
    /**
     * The invitation "machine_own" asked for, valid 15 minutes: `kind` says how it is redeemed, as the `#join=` of
     * "Add machine" or as the `#setup=` of a setup link (bound to the asking account).
     */
    | { type: 'machine_own'; kind: 'join' | 'setup'; token: string; expiresAt: string }
    /** Machines with a token of their own (joined by invitation). */
    | { type: 'machine_tokens'; list: { machine: string; created: string; /** bound to this account by a setup link */ account?: string }[] }
    /** All accounts for an admin, otherwise only one's own. */
    | { type: 'accounts'; list: RelayAccount[]; current: string;
        /** for an admin: the machines the relay knows, awake or not, those bound to an account with it */ machines?: { name: string; account?: string }[] }
    | { type: 'account_created'; account: RelayAccount; pair: { token: string; expiresAt: string } }
    | { type: 'account_invite'; account: RelayAccount; pair: { token: string; expiresAt: string } }
    /**
     * To a device waiting for approval: the id for its QR code, then (with `box`) its sealed pairing link. `first`: the
     * main account has no device yet, so a backend that shows a code in its log may sign this one in ("pair_first").
     */
    | { type: 'pair_wait'; id?: string; expiresAt?: string; box?: PairBox; first?: boolean }
    /**
     * The first device could not be asked for: no device of the main account may exist (`not_first`), a backend of it
     * must be connected (`no_backend`) and show a code (`off`), and one request runs at a time (`busy`).
     */
    | { type: 'pair_first'; ok: false; reason: 'not_first' | 'no_backend' | 'off' | 'busy' }
    /** To the approving device: the waiting device as the relay sees it (name, address, since when). */
    | { type: 'pair_request'; id: string; name: string; ip: string; since: string }
    | { type: 'pair_approved'; id: string }
    | { type: 'machine_status'; configured: boolean; hosts: Record<string, MachineStatus>; at: string; error?: string }
    | { type: 'wake_result'; host: string; ok: boolean; message?: string; code?: MessageCode };

/** Frames from a backend carry the machine name, inserted by the relay. */
export type ServerFrame = (AgentFrame & { machine?: string }) | RelayFrame;

// ---- Backend <-> relay <-> backend (sync and jobs between machines) ----

/** A job for a bot in transferable form (without callback). */
/**
 * Where a job given with message_bot came from, so its result finds the way back (local/src/jobs.ts): the source's
 * machine, bot and chat, and the chain the source was in (bots and chats waiting for this job, against loops).
 */
/** The days the team map's job lines look back at most. */
export const JOB_STATS_DAYS = 30;

export interface JobOrigin {
    id: string;
    machine: string;
    botId: string;
    chatId: string;
    chain: string[];
    chats: string[];
}

/**
 * An open job between bots as the source's backend keeps it (`jobs.json`) and the app shows it in the source chat.
 * `queued`: the target's machine is asleep, the job goes out once it wakes; `running`: the target works on it.
 */
export interface Job {
    id: string;
    from: JobOrigin;
    to: { machine: string; botId: string; chatId: string };
    /** The job, cut to a line for the app */
    text: string;
    ts: string;
    state: 'queued' | 'running';
    /** The tool waits for the answer itself (wait_for_reply) while this backend runs; nothing is delivered then */
    waited?: boolean;
}

export interface TurnSpec {
    chatId: string;
    content: string | Record<string, unknown>[];
    text: string;
    from: string;
    chain: string[];
    /** The chats waiting along the chain (sources of jobs); a job into one of them would be a loop */
    chats?: string[];
    /** The turn works on a job of another bot: its result goes back there (local/src/jobs.ts) */
    job?: JobOrigin;
    /**
     * A job for a bot's main chat whose giver could not see whether the bot is busy (it lives on another machine): the
     * bot's machine decides on arrival, a conversation of its own when busy (unless jobQueue).
     */
    routeOnArrival?: boolean;
    hop: number;
    round?: string;
    roundDone?: string[];
    routineId?: string;
    /** History entry of the message, marked as read when the job starts. */
    entryId?: string;
    /** After the running job instead of folded into it (the composer's "Afterwards"). */
    later?: boolean;
    /** Model for this turn only (a routine's own), of the session's engine; another engine's is ignored. */
    model?: string;
    /** The chat goes on by itself after the subscription's limit (limits.ts); counted apart in the usage. */
    resume?: boolean;
    /** A routine with `fresh`: runs in an empty session of its own, its messages go into `chatId` (the main chat). */
    fresh?: boolean;
}

export interface TurnResultData {
    text: string;
    tools: ToolCall[];
    attachments: Attachment[];
    durationMs: number;
    costUsd: number;
    error?: string;
    /** The answer's history entry; missing from backends before it and when there was no answer. */
    entryId?: string;
}

export interface Snapshot {
    /** The account's keys for chats across relays (local/src/identity.ts); missing from backends before them or without any. */
    identity?: AccountIdentity;
    bots: Bot[];
    groups: Group[];
    /** The folders of the chat list; missing from backends before them */
    categories?: Category[];
    routines: Routine[];
    /** Knowledge: fact key '<location>/<name>' (see KnowledgeLocation) -> fact */
    knowledge?: Record<string, KnowledgeFact>;
    /** Deleted items: 'bot:<id>', 'group:<id>', 'category:<id>', 'routine:<id>', 'knowledge:<location>/<name>' -> time */
    deleted: Record<string, string>;
    push: unknown[];
    pushSettings?: PushSettings;
    settings?: SharedSettings;
    /** The connector for voice assistants (local/src/remote-mcp.ts); only in encrypted sync (E2E). Missing from backends before it. */
    assistants?: unknown;
    /** The shared API keys; only in encrypted sync (E2E), never otherwise. */
    apiKeys?: { keys: Partial<Record<SharedApiKey, string>>; updatedAt: string };
    /** History per chat (the last entries); missing for pure configuration changes */
    history?: Record<string, HistoryEntry[]>;
    /** Pinned messages per chat */
    pinned?: Record<string, { entries: PinnedEntry[]; updatedAt: string }>;
    /** Read state per chat */
    seen?: Record<string, SeenEntry>;
    /** Favorite, mute and deletion of the person chats */
    personChats?: PersonChat[];
    /** Contacts on other relays and who may write from there; missing from backends before them. */
    remoteContacts?: RemoteContact[];
    contactPolicy?: { policy: ContactPolicy; updatedAt: string };
    /** "For you to do" of backends before 2026-12-04 (todos.json); newer ones keep the points in the tasks.md and leave this out. */
    todos?: Todo[];
    /** Notifications (notifications.ts), the newer read wins; no tombstones, age removes them. Missing from older backends. */
    notifications?: AppNotification[];
    /** Hosting targets (hosting.ts); tombstones 'hosting:<id>'. Missing from older backends. */
    hosting?: HostingTarget[];
    /** Orders made through the gate (E5), for the budget; tombstones 'hosting-order:<id>'. */
    hostingOrders?: HostingOrder[];
    /** The vault with its values; only in encrypted sync (E2E), never otherwise. Tombstones 'vault:<id>'. */
    vault?: { entries: (Omit<VaultEntryView, 'fields'> & { value: string; fields?: (VaultFieldInput & { value: string })[] })[]; updatedAt: string };
    /** Missions; missing from backends before them. Tombstones 'mission:<id>'. */
    missions?: Mission[];
    /** Conversations that run on another machine than their bot; missing from backends before them. */
    chatHomes?: ChatHome[];
    /** What the bots got done, per machine (activity.ts); the higher number wins. Missing from backends before it. */
    activity?: ActivityStore;
}

/** What the backends count of a bot's work (local/src/activity.ts); `workMs` is the time its turns took. */
export const ACTIVITY_KINDS = ['tasks', 'routinesOk', 'routinesFailed', 'routinesSkipped', 'missions', 'milestones', 'facts', 'jobs', 'workMs'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export type ActivityCounts = Partial<Record<ActivityKind, number>>;

/** One bot's work on one machine: days as YYYY-MM-DD and months as YYYY-MM in that machine's local time. */
export interface BotActivity {
    total: ActivityCounts;
    days: Record<string, ActivityCounts>;
    months: Record<string, ActivityCounts>;
    /** Routine runs without an error in a row, now and at best. */
    streak?: number;
    bestStreak?: number;
    /** The day this machine saw the bot reach a milestone. */
    reached?: Partial<Record<MilestoneId, string>>;
}

/** Milestones of a bot's CV, in the order shown (local/src/career.ts); the texts are the web app's (`career.ms.<id>`). */
export const MILESTONES = ['tasks1', 'tasks10', 'tasks100', 'tasks500', 'missions1', 'streak30', 'streak100', 'facts10', 'facts50', 'year1'] as const;
export type MilestoneId = (typeof MILESTONES)[number];

/** A bot's CV on its page: what it got done over all machines. */
export interface Career {
    /** With the team since (Bot.createdAt). */
    since?: string;
    /** 1 to 5. */
    level: number;
    /** Percent of the way to the next level; missing on the highest. */
    progress?: number;
    counts: ActivityCounts;
    bestStreak?: number;
    /** Reached ones, with the day where it is known. */
    milestones: { id: MilestoneId; at?: string }[];
    next?: { id: MilestoneId; value: number; goal: number };
    /** The last weeks' days on which something got done, oldest first; `points` as for the level. */
    days?: { day: string; points: number; counts: ActivityCounts }[];
    /** The machines whose numbers are in it; one asleep is as of its last exchange. */
    machines?: string[];
}

export const RECAP_PERIODS = ['week', 'last_week', 'month', 'last_month', 'year', 'last_year'] as const;
export type RecapPeriod = (typeof RECAP_PERIODS)[number];

/** The team's review of a period as one machine knows it (local/src/recap.ts). */
export interface Recap {
    period: RecapPeriod;
    /** First and last day, YYYY-MM-DD. */
    from: string;
    to: string;
    /** Machine -> bot id -> its work there in the period. */
    machines: Record<string, Record<string, ActivityCounts>>;
    /** Milestones reached in the period, per bot. */
    reached: Record<string, MilestoneId[]>;
    /** Routine runs in a row without an error as of now; empty for a period that is over. */
    streaks: Record<string, number>;
}

/** Machine -> bot id -> its work there. */
export type ActivityStore = Record<string, Record<string, BotActivity>>;

/**
 * A conversation (`<bot>~<id>`) that runs on another machine than its bot. Kept apart from the bot record, whose
 * `conversations` are merged as a whole, so a concurrent edit of the bot does not undo a move; newest per chat wins.
 * `machine: ''` = back with the bot (kept, so it wins over the older entry).
 */
export interface ChatHome {
    /** The chat id */
    id: string;
    machine: string;
    updatedAt: string;
    /** Taken over while the machine it was on slept: that one's session is not sent after it */
    left?: boolean;
}

// ------------------------------------------------------------------ Missions

/**
 * A mission: a long-term goal a team of bots pursues on its own, led by one of them (the supervisor). OpenFolk knows
 * no field of work: what a mission does lies in its folder (the project) and in its bots; `type` is a label only.
 */
export const MISSION_STATUSES = ['draft', 'planning', 'running', 'waiting_approval', 'paused', 'blocked', 'completed', 'failed', 'cancelled'] as const;
export type MissionStatus = (typeof MISSION_STATUSES)[number];
/** 1 assisted, 2 supervised, 3 autonomous, 4 continuous. */
export const MISSION_AUTONOMY = [1, 2, 3, 4] as const;
export type MissionAutonomy = (typeof MISSION_AUTONOMY)[number];
export const MISSION_PRIORITIES = ['low', 'normal', 'high'] as const;
export type MissionPriority = (typeof MISSION_PRIORITIES)[number];
export const MISSION_ACTIONS = ['start', 'pause', 'resume', 'cancel', 'complete', 'kill', 'tick'] as const;
export type MissionAction = (typeof MISSION_ACTIONS)[number];
export const MISSION_TASK_STATUSES = ['open', 'delegated', 'running', 'blocked', 'done', 'failed', 'cancelled'] as const;
export type MissionTaskStatus = (typeof MISSION_TASK_STATUSES)[number];
export const MISSION_RISK_LEVELS = ['low', 'medium', 'high'] as const;

export interface MissionRisk {
    text: string;
    level: (typeof MISSION_RISK_LEVELS)[number];
    mitigation?: string;
}

/**
 * Which kind of action needs the user's approval: while the mission's autonomy is at most `upTo`. The backend enforces
 * 'delegate' and 'status' itself; other kinds ('external', 'money', 'limit' …) are for the bots and the project.
 */
export interface MissionApprovalRule {
    kind: string;
    label: string;
    upTo: MissionAutonomy;
}

export interface MissionMilestone {
    id: string;
    title: string;
    dueAt?: string;
    status: 'open' | 'done';
    doneAt?: string;
}

export interface MissionTask {
    id: string;
    title: string;
    detail: string;
    /** Bot id of a team member; '' = nobody yet */
    assignee: string;
    milestoneId?: string;
    /** Tasks that must be done first */
    dependsOn: string[];
    status: MissionTaskStatus;
    /** The job between bots it was delegated with (jobs.ts) and the conversation it runs in */
    jobId?: string;
    chatId?: string;
    /** The result, or why it failed; a note while it runs */
    result?: string;
    createdBy: 'supervisor' | 'user';
    createdAt: string;
    updatedAt: string;
}

/** A request for the user's decision; open ones stay in the mission and survive restarts. */
export interface MissionApproval {
    id: string;
    /** 'delegate', 'budget', 'status' or a kind a bot names ('external', 'money' …) */
    kind: string;
    title: string;
    detail: string;
    /** Bot id, or 'system' for the backend's own (budget) */
    requestedBy: string;
    createdAt: string;
    /** What happens on "allow" for the kinds the backend carries out */
    taskId?: string;
    action?: Exclude<MissionAction, 'tick' | 'start' | 'resume' | 'kill'> | 'fail';
    /** kind 'change': the frame the team proposes; "allow" applies it as it stands */
    change?: MissionChange;
    /** kind 'team': the bot the supervisor wants to add; "allow" makes it */
    member?: MissionTeamInput;
    /** kind 'tools': the MCP server a team member wants in the project; "allow" writes it */
    mcp?: MissionMcpServer;
}

/**
 * An MCP server a team adds to its project (`.mcp.json` in the folder, which the team's sessions read): a program to
 * run, or an http or sse address. `env` may reference the vault as `${NAME}`; a value of the vault itself is refused.
 */
export interface MissionMcpServer {
    name: string;
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    url?: string;
    type?: 'http' | 'sse';
    /** Takes the server out instead */
    remove?: boolean;
}

/**
 * A change of the mission's frame the team proposes (mission_propose_change): what its findings say should be
 * different. Nothing of it takes effect before the user allows; autonomy and the approval rules are not proposable.
 */
export interface MissionChange {
    goal?: string;
    successCriteria?: string[];
    abortCriteria?: string[];
    /** A value replaces or adds a guardrail, null removes one */
    guardrails?: Record<string, string | number | boolean | null>;
    budget?: Partial<Pick<MissionBudget, 'costUsd' | 'turns' | 'turnsPerDay'>>;
    cadence?: string;
}

/**
 * Limits of what the mission may use; missing = no limit. `costUsd`, `turns` and `turnsPerDay` are the token budget:
 * the team's model usage at API prices as Claude Code reports it, a charge only on an API key, otherwise quota.
 */
export interface MissionBudget {
    costUsd?: number;
    turns?: number;
    turnsPerDay?: number;
    /**
     * Real money the project may work with (capital, ad budget): a guardrail for the project, not booked by OpenFolk; the
     * project reports what it spent as the kpi `money_spent` in metrics.json, which the mission page sets against it.
     */
    money?: { amount: number; currency: string };
}

export interface MissionSpent {
    costUsd: number;
    turns: number;
    /** The day turnsToday counts for (YYYY-MM-DD, local time of the mission's machine) */
    day: string;
    turnsToday: number;
}

export interface MissionHold {
    by: string;
    at: string;
    reason: string;
}

export interface MissionLoop {
    ticks: number;
    /** Failed cycles in a row; three block the mission */
    errors: number;
    lastTick?: string;
    /** Start of the cycle running now */
    running?: string;
    /** Why a cycle is due, collected while one runs or the pause between two lasts */
    pending: string[];
}

export interface Mission {
    id: string;
    name: string;
    description: string;
    /** A label (e.g. "Trading", "SaaS launch"); OpenFolk has no code per type */
    type: string;
    goal: string;
    successCriteria: string[];
    abortCriteria: string[];
    risks: MissionRisk[];
    priority: MissionPriority;
    startAt?: string;
    dueAt?: string;
    status: MissionStatus;
    /** 0 to 100 */
    progress: number;
    autonomy: MissionAutonomy;
    approvalRules: MissionApprovalRule[];
    budget: MissionBudget;
    spent: MissionSpent;
    /** Cron (5 fields, local time of the machine) for scheduled cycles; '' = only on events */
    cadence: string;
    /** From the mission's machine only, never stored: its time zone (IANA), in which the cadence runs */
    timeZone?: string;
    /** From the mission's machine only, never stored: the next scheduled cycle while the mission runs (ISO) */
    nextCycle?: string;
    /** The project's limits as key and value; only the user changes them */
    guardrails: Record<string, string | number | boolean>;
    /**
     * What the team may give to services when it registers (company, address, contact, phone, VAT id): the only
     * identity it uses, set by the user; anything not here (private data, ID documents, payment) is the user's step.
     */
    profile?: Record<string, string>;
    /** The user allowed the team to register with the profile; off (missing) = it registers nowhere on its own */
    useProfile?: boolean;
    /** What the profile is for in this mission (which services, why), so the team uses it only there */
    profilePurpose?: string;
    /** Set: nothing of the mission runs until the user resumes it */
    killSwitch: boolean;
    /**
     * Why the mission stands still (paused, blocked, ended): who stopped it ('user', 'system' or a bot id), when, and the
     * reason; gone once it runs again. Missing from backends before it.
     */
    hold?: MissionHold;
    /** The project folder on `machine`; the mission runs only there */
    folder: string;
    machine: string;
    /** Bot id of the supervisor and the chat its cycles run in (a conversation of its own) */
    supervisor: string;
    chatId: string;
    team: { botId: string; role: string }[];
    milestones: MissionMilestone[];
    tasks: MissionTask[];
    approvals: MissionApproval[];
    results: { ts: string; botId: string; text: string; file?: string }[];
    loop: MissionLoop;
    /** List folder of the team in the chat list (a Category id) */
    category?: string;
    /**
     * Vault entries attached before the assignment moved to the entry (VaultEntryView.missions); still honoured, and
     * moved onto the entries by the mission's next save.
     */
    vault?: string[];
    createdAt: string;
    updatedAt: string;
}

export const MISSION_EVENT_KINDS = ['status', 'tick', 'decision', 'plan', 'task', 'delegation', 'feedback', 'approval', 'budget', 'result', 'error', 'user', 'event'] as const;
export type MissionEventKind = (typeof MISSION_EVENT_KINDS)[number];

/** One line of the mission's log (decision history included); kept on the mission's machine. */
export interface MissionEvent {
    id: string;
    ts: string;
    kind: MissionEventKind;
    /** Bot id, 'user' or 'system' */
    by: string;
    text: string;
    /** What a decision was based on, a task id, numbers */
    data?: string;
    /** Shown as critical in Mission Control */
    critical?: boolean;
}

/** What the project writes into <folder>/.openfolk/metrics.json; Mission Control shows it without knowing it. */
export interface MissionMetrics {
    updatedAt?: string;
    kpis?: Record<string, { label: string; value: number | string; unit?: string; target?: number; good?: 'up' | 'down' }>;
    series?: Record<string, { label: string; unit?: string; points: [string, number][] }>;
    tables?: Record<string, { label: string; columns: string[]; rows: (string | number)[][] }>;
}

/** A team member in the builder: an existing bot of the mission's machine, or a new one made from the fields. */
export interface MissionTeamInput {
    botId?: string;
    name: string;
    area?: string;
    role: string;
    tone?: string;
    voice?: BotVoice;
    supervisor?: boolean;
}

/** What the user edits of a mission; status, spending, tasks and the log stay the backend's. */
export interface MissionInput {
    id: string;
    name: string;
    description: string;
    type: string;
    goal: string;
    successCriteria: string[];
    abortCriteria: string[];
    risks: MissionRisk[];
    priority: MissionPriority;
    startAt?: string;
    dueAt?: string;
    autonomy: MissionAutonomy;
    approvalRules: MissionApprovalRule[];
    budget: MissionBudget;
    cadence: string;
    guardrails: Record<string, string | number | boolean>;
    /** The registration profile; missing (older app) keeps it */
    profile?: Record<string, string>;
    useProfile?: boolean;
    profilePurpose?: string;
    folder: string;
    team: MissionTeamInput[];
    milestones: { id?: string; title: string; dueAt?: string }[];
    /** Vault entries for the team, written onto the entries (VaultEntryView.missions); missing (older app) keeps them */
    vault?: string[];
}

/** The builder's proposal: a mission without folder, for the user to edit. */
export type MissionProposal = Omit<MissionInput, 'id' | 'folder'> & { folder?: string };

export interface MissionTaskInput {
    id: string;
    title: string;
    detail: string;
    assignee: string;
    milestoneId?: string;
    dependsOn?: string[];
    status?: 'open' | 'cancelled';
}

/** What rewinding a chat's files to before one of the user's messages does or did (rewind_files); Claude only. */
export interface RewindResult {
    /** false: nothing to rewind to (an older message, a session without checkpoints, the bot at work) */
    canRewind: boolean;
    error?: string;
    /** Paths relative to the bot's folder where possible */
    files?: string[];
    insertions?: number;
    deletions?: number;
}

/** The context of a chat's running Claude process by category, and its MCP servers (context_detail). */
export interface ContextDetail {
    totalTokens: number;
    maxTokens: number;
    /** Rows that take room, largest first; the free space and the reserve for compacting come as their own rows */
    categories: { id?: string; name: string; tokens: number; kind: 'used' | 'free' | 'buffer' | 'deferred' }[];
    mcp: ContextMcpServer[];
}

export interface ContextMcpServer {
    name: string;
    /** As the CLI reports it: connected, failed, needs-auth, pending, disabled */
    status: string;
    /** Tokens its tool descriptions and instructions take in every request */
    tokens: number;
    /** Off for this chat (mcp_toggle) */
    off?: boolean;
    error?: string;
}

/** Task a bot runs in the background (sub-agent, shell); ends with its process. */
export interface BackgroundTask {
    id: string;
    description: string;
    /** What a background subagent does now, in one line (its progress summary); Claude only. */
    summary?: string;
}

/** Hit of the search over all chats. */
export interface SearchHit {
    chatId: string;
    /** Id of the history entry (to jump there) */
    id: string;
    ts: string;
    /** 'me', bot id or 'routine:<name>' */
    from: string;
    /** Text around the hit, truncated */
    excerpt: string;
}

/** Read state of a chat: seen until `until`, or marked unread by hand; newer `updatedAt` wins. */
export interface SeenEntry {
    until?: string;
    unread?: boolean;
    /** Flagged by hand, as in a mail program: stays when the chat is read, until the user takes it away. */
    flagged?: boolean;
    /** Single messages marked open or done by hand (#117), by entry id; only for the user, never shown to a bot. */
    marks?: Record<string, MessageMark>;
    updatedAt: string;
}

/** A message marked by hand: open still has its excerpt, so the list of open ones needs no loaded history. */
export interface MessageMark {
    state: 'open' | 'done';
    /** Time of the message */
    ts: string;
    /** Excerpt of an open message */
    text?: string;
}

/** A pinned message: copy of text and sender, so the bar can show it without a loaded history. */
export interface PinnedEntry {
    /** Id of the history entry */
    id: string;
    text: string;
    ts: string;
    /** 'me' or bot id */
    from: string;
}

export type PeerData =
    | { kind: 'snapshot'; snapshot: Snapshot }
    | { kind: 'history'; chatId: string; entries: HistoryEntry[] }
    /** To a machine that connected: a digest of the last entries per chat and the time of the oldest (history-sync.ts). */
    | { kind: 'history_offer'; chats: Record<string, { hash: string; since: string }> }
    /** The answer to an offer (without `chatId`), then one request at a time: what is there (`have`: entry id to state). */
    | { kind: 'history_want'; chatId?: string; have?: Record<string, string>; after?: string }
    /** What the asking machine lacks; `next`: there is more, ask again with it as `after`. */
    | { kind: 'history_part'; chatId: string; entries: HistoryEntry[]; next?: string }
    | { kind: 'job'; id: string; botId: string; turn: TurnSpec; reply: boolean }
    | { kind: 'job_done'; id: string; result: TurnResultData }
    /**
     * The result of a job between bots (TurnSpec.job) from the target's machine to the source's, sent again each time the
     * source wakes until it answers "job_ack"; `stopped`: the target was stopped.
     */
    | { kind: 'job_feedback'; id: string; botId: string; chatId: string; result: TurnResultData; stopped?: boolean }
    | { kind: 'job_ack'; id: string }
    /** "Cancel the job" from the source: the target's machine stops that chat. */
    | { kind: 'job_cancel'; id: string; chatId: string }
    | { kind: 'restart'; botId: string }
    | { kind: 'restart_undo'; botId: string; sessionId: string }
    /** Transcript of a Claude session when switching machines, in chunks (base64); `key` = bot id or conversation chatId. */
    | { kind: 'session_transfer'; botId: string; folder: string; key: string; sessionId: string; part: number; parts: number; data: string }
    /** When switching machines: a session that cannot follow (Codex, ACP engines, a Claude session without transcript); the new machine carries the conversation over (carry-over.ts). */
    | { kind: 'session_moved'; botId: string; key: string; engine: Engine }
    | { kind: 'seen'; state: Record<string, SeenEntry> }
    | { kind: 'interrupt'; chatId: string }
    /** A backend pushed commits from the app; the others fetch and fast-forward the repos of their bots. */
    | { kind: 'git_pushed' }
    /** Work not on the git server yet when a bot changes machines (work-transfer.ts), JSON in chunks (base64). */
    | { kind: 'work_transfer'; botId: string; id: string; part: number; parts: number; data: string }
    /** A machine joined by invitation asks for the keys the machines share (local/src/join.ts). */
    | { kind: 'keys_request' }
    /** The shared web push key pair; sent only through encrypted sync. */
    | { kind: 'keys'; vapid: { publicKey: string; privateKey: string } }
    /** Person route (AgentOutbound `person`): a message of a person chat or a hand-over, into the other account's half. */
    | { kind: 'person_message'; entry: HistoryEntry; message: 'message' | 'handover';
        /** The attachments' files (path on the sending machine -> base64), which the other machine cannot fetch */
        files?: Record<string, string> }
    /** Person route: account `from` likes a message this account wrote to it (the same entry id in both halves), or no longer. */
    | { kind: 'person_like'; entryId: string; on: boolean; at: string }
    /** Person route: account `from` deleted a message it wrote to this account (the same entry id in both halves). */
    | { kind: 'person_delete'; entryId: string }
    /** Person route: account `from` answered the card this account sent it (the same entry id in both halves); null = declined. */
    | { kind: 'person_ask_answer'; entryId: string; option: string | null; at: string }
    /** Person route: account `from` opened the chat and has read what this account wrote to it up to `until` (ISO). */
    | { kind: 'person_read'; until: string }
    /** Person route, admin -> account set up: its setup with the token per bot key; the account's machine applies it. */
    | { kind: 'setup'; setup: AccountSetup; tokens: Record<string, string> }
    /** Person route, account set up -> its admin: send my setup (on connecting). */
    | { kind: 'setup_request' }
    /**
     * Person route: account `from` took in the messages with these ids (the sender's `id` of `person`), also a copy it
     * had already; the sender drops them from its outbox (local/src/person-route.ts). Goes with `all`.
     */
    | { kind: 'person_ack'; ids: string[] }
    /** Across relays: this account accepts the other one's contact request. */
    | { kind: 'contact_accept' }
    /** Between an account's machines: the contact `from` on another relay took in these messages; the relay hands an acknowledgement to one machine, the outbox may be on another. */
    | { kind: 'remote_ack'; from: string; ids: string[] }
    /**
     * Speech recognition for the other machines (#96): a backend whose Whisper runs on a graphics card says so to every
     * machine arriving and whenever it changes; the others send it their recordings while it is awake.
     */
    | { kind: 'voice_gpu'; ready: boolean }
    /** A recording is being made: load the model already. */
    | { kind: 'voice_warmup' }
    /** A recording to transcribe (base64, `ext` its file ending); answered by "voice_text" with the same id. */
    | { kind: 'voice_transcribe'; id: string; audio: string; ext: string; language: string; prompt: string }
    | { kind: 'voice_text'; id: string; ok: boolean; text?: string; message?: string }
    /**
     * The .env sync (local/src/env-sync.ts): the fingerprints of the sender's variables by folder and name; `ask`: it has
     * none of the receiver yet. The receiver asks for what changed only there and gets the values, encrypted sync only.
     */
    | { kind: 'env_offer'; folders: Record<string, Record<string, string>>; ask?: boolean }
    | { kind: 'env_want'; folders: Record<string, string[]> }
    | { kind: 'env_values'; folders: Record<string, Record<string, string>> }
    | { kind: 'e2e'; iv: string; data: string };

/**
 * Relay -> backend. `account`: the account a browser or sync belongs to; missing = 'main'. The relay sends other
 * accounts only to backends that sign in with the header X-Accounts: 1, older ones would take them for 'main'.
 */
export type AgentInbound =
    /** An envelope from the address `from` on another relay for account `to` here; the other relay signed for the sender's domain. */
    | { type: 'remote'; from: string; to: string; id: string; envelope: Envelope }
    /** Answer to `remote`. */
    | { type: 'remote_result'; id: string; result: DeliverResult }
    /** Answer to `remoteLookup`: the person, or why not. */
    | { type: 'remote_user'; id: string; user?: RemoteUser; error?: 'unknown' | 'unreachable' | 'unsupported' }
    /** The relay `host` has a machine awake again: what waits for its addresses goes out again. */
    | { type: 'remote_awake'; host: string }
    /** What stands behind the @ of this relay's addresses; null = no chats across relays here. Sent after the hello and when it changes. */
    | {
        type: 'federation'; domain: string | null;
        /** Addresses at the mailbox by account; they go before the one of this relay. */
        addresses?: Record<string, string>;
        /** Files of one message through the mailbox together; missing = REMOTE_FILES_MAX. */
        filesMax?: number;
        /** This relay can get addresses at a mailbox: the backend tells its accounts' keys although they have none yet. */
        mailbox?: boolean;
    }
    | { cid: string; frame: ClientFrame | E2eFrame; account?: string }
    | { type: 'client_open' | 'client_close'; cid: string; account?: string }
    | { type: 'agents'; online: string[] }
    | { type: 'peer'; from: string; data: PeerData; account?: string }
    /** This machine was just woken; with `routines` for these due routines (shuts down again afterwards). */
    | { type: 'woken'; routines?: { id: string; at: string }[] }
    /**
     * A routine's webhook was called (`at`): start it. `hash` is the token's, for the backend to check; `call` only for a
     * hook with `payload`. `woken`: the relay woke this machine for the call, it shuts down again afterwards.
     */
    | { type: 'hook'; routineId: string; hash: string; at: string; call?: HookCall; woken?: boolean; account?: string }
    /** A call to the account's connector for voice assistants, answered by `mcpAnswer` with the same id. */
    | { type: 'mcp'; id: string; hash: string; call: McpCall; account?: string }
    /** Security warning of the relay (new device, rejected duplicate sign-in): pass on as push. */
    | { type: 'warning'; code: 'new_device' | 'duplicate_agent'; params: Record<string, string>; account?: string }
    /** First message after connecting: what the relay can do for this backend. Older relays send none. */
    | { type: 'relay_hello'; /** app push channels the relay can deliver to (APNS_* / FCM_* set on the relay) */ pushChannels: NativePushChannel[];
        /** the version of OpenFolk the relay runs (relay/package.json); missing = relay before 1.1.0 */
        version?: string;
        /** the relay passes calls of voice assistants on (`mcp`); missing = relay from before them */
        assistants?: boolean;
        /** the accounts there are and the ones deleted (their data goes); missing = relay without accounts, only 'main' */
        accounts?: string[]; deletedAccounts?: string[];
        /** the accounts with name and reach, for person chats; missing = relay from before them */
        people?: Person[];
        /** this machine joined by a setup link and serves only this account */
        bound?: string;
        /** with `bound`: the admin who set the account up (asked for the setup) */
        setupBy?: string }
    /**
     * Person route: `data` from account `from` (on another machine) for account `to` here. The relay checked that the
     * sender serves `from` and that `from` may reach `to`. `id` is the sender's: a message sent again keeps it, so the
     * receiver takes it once.
     */
    | { type: 'person'; from: string; to: string; id?: string; data: PeerData }
    /** Answer to a `person` with `id`: delivered to a machine of the account, or none was awake (`ok` false). */
    | { type: 'person_result'; id: string; ok: boolean }
    /** The accounts changed (created, renamed, reach, deleted): the full list again. */
    | { type: 'people'; list: Person[] }
    /** An account was deleted: the backend stops its bots and removes its data. */
    | { type: 'account_deleted'; account: string }
    /** An account was created or now runs on this machine (an admin ticked it); the backend starts serving it. */
    | { type: 'account_added'; account: string }
    /** The account no longer runs on this machine (an admin chose others, a setup link): this backend stops serving it and keeps what it has. */
    | { type: 'account_released'; account: string }
    /** Answer to `push`: device tokens the push service no longer knows (app uninstalled); the backend drops them. */
    | { type: 'push_result'; gone: NativePushSubscription[] }
    /**
     * A waiting device (QR sign-in) asks to be the main account's first device, with its public key. The backend
     * answers with the pairing link sealed for that key and the code from its log (first-device.ts), or `error`.
     */
    | { type: 'first_device'; id: string; pk: string };

export type NativePushChannel = 'apns' | 'fcm';

/** Device token of an app installation, as the app registers it with "push_subscribe". */
export interface NativePushSubscription {
    channel: NativePushChannel;
    token: string;
    /** App id (iOS bundle id / Android application id). */
    app?: string;
    /** APNs only: 'sandbox' once production rejected the token (development builds). */
    env?: 'sandbox';
}

/** A notification for the apps, already reduced to what the push service may see (shared setting pushPreview). */
export interface NativePushMessage {
    title: string;
    body: string;
    /** Relative link that opens the chat, e.g. /?chat=cloud */
    url: string;
    tag?: string;
    priority: Exclude<PushPriority, 'off'>;
    ttlSeconds: number;
}

/** Backend -> relay. `account`: missing = 'main'; a frame without `cid` goes to every browser of that account. */
export type AgentOutbound =
    /** The account's public keys for chats across relays (local/src/identity.ts); the relay hands them out with the address. */
    | { identity: PublicIdentity; account?: string }
    /**
     * An envelope from this relay's account `from` to an address on another relay; answered by "remote_result". The
     * relay sets the sender's address itself and keeps nothing.
     */
    | { remote: Envelope; from: string; to: string; id: string }
    /** Who is behind an address on another relay (adding a contact, a first message); answered by "remote_user". */
    | { remoteLookup: string; id: string }
    | { frame: AgentFrame; cid?: string; account?: string }
    | { peer: PeerData; to?: string; account?: string }
    /**
     * To one awake machine of account `to` (person chats, setups across machines); answered by "person_result". `all`:
     * to every awake machine of it (an acknowledgement, which the machine that sent the message waits for); older
     * relays ignore it and pick one.
     */
    | { person: PeerData; from: string; to: string; id: string; all?: boolean }
    /** Planned runs of routines with `wake` (replaces the relay's previous schedule). */
    | { wakeSchedule: WakeEntry[] }
    /** The webhooks of an account's routines (replaces the relay's previous list for that account). */
    | { hooks: HookEntry[]; account?: string }
    /** The account's connector for voice assistants (null = off), and the answer to a call of one. */
    | { mcp: McpEntry | null; account?: string }
    | { mcpAnswer: McpAnswer; id: string }
    /**
     * Deliver a notification to apps through the relay's APNs/FCM credentials (a backend without its own). The relay
     * forwards it as it is and stores nothing; it sees what Apple and Google see.
     */
    | { push: { subscriptions: NativePushSubscription[]; message: NativePushMessage } }
    /** Answer to "first_device": the sealed pairing link, or why there is none (no code on this backend). */
    | { firstDevice: { id: string; box?: PairBox; error?: 'off' } };
