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
export type ModelChoice = 'default' | 'opus' | 'sonnet' | 'haiku' | 'codex' | 'cursor' | 'copilot' | 'antigravity' | 'opencode' | string;

/** What a session runs on: Claude Code, OpenAI Codex (app-server), Cursor, GitHub Copilot, Google Antigravity or OpenCode (all ACP). */
export type Engine = 'claude' | 'codex' | 'cursor' | 'copilot' | 'antigravity' | 'opencode';

/** Engines besides Claude, in display order. */
export const OTHER_ENGINES = ['codex', 'cursor', 'copilot', 'antigravity', 'opencode'] as const;

export const ENGINE_NAMES: Record<Engine, string> = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', copilot: 'Copilot', antigravity: 'Antigravity', opencode: 'OpenCode' };

/** A git host the bots of a machine push to, without credentials there (setup_status). */
export interface PushGap {
    host: string;
    /** Ids of the bots on that machine whose folder is a repository on this host */
    bots: string[];
}

/** Whether an engine can run on a machine: ready, installed but not signed in, or not installed. */
export type EngineStatus = 'ready' | 'sign_in' | 'missing';
export type EngineStatuses = Partial<Record<Engine, EngineStatus>>;
/** Engines whose sign-in the web app can start (device code: a link and a code, no terminal). */
export const DEVICE_LOGIN_ENGINES = ['codex', 'copilot'] as const;
export type DeviceLoginEngine = typeof DEVICE_LOGIN_ENGINES[number];

/** Where a chat's session can be handed over to on its machine: an IDE window or a terminal. */
export const HANDOVER_TARGETS = ['ide', 'terminal'] as const;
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
    /** The account's cloud agent (hosting.ts): puts things online with the hosting skills; at most one per account. */
    cloudAgent?: boolean;
    /** Session id of the CLI on this machine (not synced; sessions are per machine). */
    sessionId?: string;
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
    /** Archived since: hidden from the overview; history and session stay for restoring. */
    archived?: string;
    /** The bot's voice conversation (talk_start): one per bot, on TALK_MODEL, every dialog starts with fresh context. */
    talk?: boolean;
    /** The conversation the bot writes the user's changes of its tasks.md in (task_change): one per bot, each job with fresh context. */
    tasks?: boolean;
    /** Started with "Implement" on a task of the tasks.md (task_work): the task's key; the panel leads here instead of starting it again. */
    task?: string;
    /** A second opinion (second_opinion): the answer it reviews; such a conversation only reads (policy.ts reviewApproval). */
    review?: { chatId: string; entryId: string };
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

export type BotInput = Omit<Bot, 'sessionId' | 'createdAt' | 'updatedAt' | 'conversations' | 'canMessage' | 'allowedTools' | 'contact' | 'place' | 'managed'> & { canMessage?: string[] | null; allowedTools?: string[]; /** '' = none */ contact?: string | null };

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
}

export type CategoryInput = Pick<Category, 'id' | 'name'> & Partial<Pick<Category, 'stay'>>;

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
export const SHARED_API_KEYS = ['gemini', 'openai'] as const;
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
export interface VaultFieldView {
    id: string;
    label: string;
    name: string;
    secret: boolean;
    /** Only for a field that is no secret */
    value?: string;
}
/** A field of a changed entry; `value` missing keeps the stored one. */
export interface VaultFieldInput {
    id: string;
    label: string;
    name: string;
    secret: boolean;
    value?: string;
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
/** Voice for reading messages aloud: the first cloud voice with a key (else the machine's own), the device's own, the
 *  bot's machine (Piper), or one provider. */
export const READ_ALOUD_VOICES = ['auto', 'device', 'local', 'openai', 'gemini'] as const;
export type ReadAloudVoice = (typeof READ_ALOUD_VOICES)[number];
/** Providers of a voice of the backend; a bot can choose one voice per provider (`Bot.voices`). */
export const VOICE_PROVIDERS = ['openai', 'gemini', 'local'] as const;
export type VoiceProvider = (typeof VOICE_PROVIDERS)[number];
/** One voice of a provider: its id there, the kind it reads as ('' = neither), and for Piper its language. */
export interface VoiceInfo { id: string; kind: '' | BotVoice; lang?: Language }
/**
 * The voices the editor offers (webapp/js/voices.js shows the same list, voices.test.ts keeps both equal). OpenAI's 13
 * of gpt-4o-mini-tts (kinds by ear, its docs give none); Gemini's 30 with the kinds Google's Cloud TTS page states;
 * Piper's German and English voices worth hearing (the "x_low" and "low" ones only where there is nothing better).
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
    /** The official catalog of checked agents in "Install from a package" (default true; catalog.ts). */
    catalog?: boolean;
    /** The business identity for registrations (REGISTRATION_FIELDS); a mission's own fields go over it. */
    registrationProfile?: Record<string, string>;
    /** Commands saved in the terminal of the column next to the chat, for every bot (at most TERMINAL_COMMANDS_MAX). */
    terminalCommands?: string[];
    /** Which API keys are stored (only in what goes to browsers). */
    apiKeys?: Partial<Record<SharedApiKey, boolean>>;
    updatedAt: string;
}

/** What a browser may change of the shared settings. */
export type SharedSettingsInput = Partial<Pick<SharedSettings, 'language' | 'avatarModel' | 'voiceLanguage' | 'speechTerms' | 'gitAutoPull' | 'pushPreview' | 'readAloud' | 'talkMode' | 'botApproval' | 'explain' | 'catalog' | 'registrationProfile' | 'terminalCommands'>>;

/** How many commands the terminal keeps, and the longest one (also of "terminal_run"). */
export const TERMINAL_COMMANDS_MAX = 50;
export const TERMINAL_COMMAND_MAX = 2000;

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
 * API key, Copilot: a GitHub token with Copilot access, Antigravity: a Gemini API key). OpenCode is not among them:
 * it never takes keys (acp.ts).
 */
export const KEY_ENGINES = ['codex', 'cursor', 'copilot', 'antigravity'] as const;
export type KeyEngine = (typeof KEY_ENGINES)[number];

/** Settings of one machine, kept by its backend and not synced; changed by the main account only. */
export interface MachineSettings {
    /** Sign-in of the Claude sessions: the Claude Code login, the API key stored on this machine, or both by rules. */
    claudeAuth: ClaudeAuth;
    claudeFallback: ClaudeFallback;
    /** With 'both': at most this much (US dollars per day) through the key, then the sessions wait for the subscription; 0 = no cap. */
    claudeKeyBudgetUsd: number;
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
    /** Offer "Open in the IDE" and "Open in a terminal" for this machine. */
    handoverIde: boolean;
    handoverTerminal: boolean;
    /** Which IDE "Open in the IDE" opens; an own HANDOVER_IDE in the .env wins over it. Missing from older backends. */
    handoverIdeApp: HandoverIde;
    voiceModel: VoiceModel;
    voiceDevice: VoiceDevice;
    /** Load the speech model when the backend starts and keep it loaded; off: loaded on demand, stopped after 30 idle minutes. */
    voicePreload: boolean;
    /**
     * Pushing without the credential manager (a task without a signed-in user, a container): the user and the git host
     * the token applies to, e.g. git.example.com; the token itself is stored apart. Empty: push as usual.
     */
    gitPushUser: string;
    gitPushHost: string;
    /**
     * The connectors of the claude.ai account Claude Code is signed in with (Gmail, Drive …) reach the bots' sessions.
     * Off by default: a bot that reads a prepared page must not find the user's mail among its tools. Missing from older backends.
     */
    claudeAiConnectors: boolean;
    /**
     * Where bots go on this machine: a bot moving here gets the folder at its place under this one, a repository from
     * the bot editor is cloned into it. Inside the allowed folders; '' = the first of them. Missing from older backends.
     */
    botFolder: string;
}

/**
 * The git host of the push credentials as typed: an address (https://user@git.example.com:8443/team/repo.git, also
 * git@git.example.com:team/repo.git) gives its host and port, lower case; anything else is checked by the caller.
 */
export function gitHostOf(text: string): string {
    return text.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^[^@/]*@/, '').replace(/[/?#].*$/, '').replace(/:(?!\d+$).*$/, '').toLowerCase();
}

export const MACHINE_SETTINGS_DEFAULT: MachineSettings = {
    claudeAuth: 'subscription', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, engineAuth: {}, disabledEngines: [], shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300,
    afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, handoverIdeApp: 'vscode', voiceModel: '', voiceDevice: 'auto',
    voicePreload: true, gitPushUser: '', gitPushHost: '', claudeAiConnectors: false, botFolder: '',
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
}

export type MoveAction = 'use' | 'clone' | 'create';

/** Upper limits of the numbers in MachineSettings. */
export const MACHINE_SETTINGS_MAX = {
    shutdownDelaySeconds: 3600, afterWakeSeconds: 3600, afterWakeWaitMinutes: 24 * 60, idleMinutes: 24 * 60, claudeKeyBudgetUsd: 10_000,
} as const;

/** Claude with 'both': whether the sessions run on the key right now, until when, and what the key cost today. */
export interface KeyFallbackState {
    active: boolean;
    /** Unix seconds: back to the subscription. */
    until?: number;
    spentUsd: number;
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
    role: 'user' | 'assistant' | 'event';
    text: string;
    ts: string;
    /** assistant: which bot speaks (matters in groups). */
    botId?: string;
    /** user: sender – 'me', a bot id, 'routine:<name>' or 'person:<account id>'; event of a hand-over: the bot's id. */
    from?: string;
    tools?: ToolCall[];
    attachments?: Attachment[];
    /** true = voice message; `text` is the transcript, the recording is in `attachments`. */
    voice?: boolean;
    /** user: the app's id of the message (`send` cid), so a copy sent again after a dropped connection is known. */
    cid?: string;
    /** user: when a bot started working on the message (blue ticks). */
    readAt?: string;
    /** user: moved from the queue into this conversation (chatId); runs there instead. */
    movedTo?: string;
    /** user: deleted from the queue before the bot read it; kept as a marker for syncing, not shown. */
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
    /** event of a hand-over in the bot's chat: the account whose person chat continues it (a link there). */
    person?: string;
    /**
     * The reader of this message likes it. Person chats: the other person for one of 'me', this account for one of
     * theirs; both halves carry it. Bot chats: the user, on a bot's answer; the bot hears of it with the next message.
     * A like taken back stays with `on` false, so the newer `at` wins between machines.
     */
    like?: { on: boolean; at: string };
    /**
     * assistant: the result card of a job (send_result, local/src/result-card.ts); `text` then is its plain fallback
     * with everything in it, for apps and machines that do not know the card.
     */
    result?: ResultCard;
    /** event: a point "for you to do" was made or answered (its id; the text is the plain fallback). */
    todo?: string;
    /** event: a note of the explain mode (tool explain), before or after a change; `botId` wrote it, the apps show it apart from the chat. */
    explain?: 'before' | 'after';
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

/** One month of one machine (local/src/usage.ts): per bot the sums and the turns counted. */
export interface UsageMonth {
    bots: Record<string, TurnUsage & { turns: number; models?: Record<string, ModelTurns> }>;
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
    num?: number;
    /** `[UI]` in front of the title, without brackets. */
    tag?: string;
    /** Emoji markers between number and title (🔁 ⏸ ⏳ ...). */
    marks?: string[];
    title: string;
}

/** A `## ` block of the tasks.md, in the order of the file; `done` for the block of finished ones. */
export interface TaskBlock {
    name: string;
    done: boolean;
    tasks: TaskItem[];
}

/** A change the user asked for; the bot writes it into the file in a conversation of its own. */
export type TaskChange = { id: string } & (
    | { action: 'add'; title: string; text?: string; block: string }
    | { action: 'delete'; key: string; title: string }
    | { action: 'move'; key: string; title: string; block: string }
    | { action: 'create' }
);

/** A point a bot needs the person to do (ask_user, local/src/todos.ts). */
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
    /** Made in a job of another bot: that bot hears of the answer too. */
    origin?: { botId: string; chatId: string };
    state: 'open' | 'done' | 'dropped';
    /** The person's short answer (done) or reason (dropped). */
    answer?: string;
    createdAt: string;
    updatedAt: string;
    resolvedAt?: string;
}

/**
 * A notification of the panel "Notifications" (local/src/notifications.ts): every push the backend sends, kept per
 * account whether a device got it or not. `updatedAt` is `ts`, after reading `readAt`, so the newer read wins in sync.
 */
export interface AppNotification {
    id: string;
    kind: PushKind;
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
}

export interface Question {
    question: string;
    header: string;
    multiSelect: boolean;
    options: QuestionOption[];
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
}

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
    updatedAt: string;
}

export interface ModelWindow extends UsageWindow {
    name: string;
}

export interface Routine {
    id: string;
    botId: string;
    name: string;
    /** Cron expression with 5 fields (minute hour day month weekday), local time of the machine. */
    cron: string;
    prompt: string;
    enabled: boolean;
    /** If no suitable machine is awake, the relay wakes one; it shuts down again afterwards. */
    wake?: boolean;
    /**
     * Model for this routine's runs only, of the bot's engine; missing = the bot's model. A model of another engine
     * (the bot changed engines since) is ignored, the run takes the bot's.
     */
    model?: string;
    /** "Do not suggest again" for the model the routine ran on (as Bot.modelHintOff). */
    modelHintOff?: string;
    lastRun?: string;
    lastStatus?: 'ok' | 'error' | 'running';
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
    status: 'ok' | 'error' | 'running';
    error?: string;
    /** History entry in the bot's main chat: the answer, or the routine's message while there is none. */
    entryId?: string;
    /** The model the run was started with ('default' = the engine's own); missing on older runs. */
    model?: string;
    /** Tokens and cost as the engine reported them, the number of tool calls; missing = not reported. */
    usage?: TurnUsage;
    /** The run was on the Claude subscription: its cost is at API prices, not billed. */
    subscription?: boolean;
    tools?: number;
}

export type RoutineInput = Omit<Routine, 'lastRun' | 'lastStatus' | 'runs' | 'nextRun' | 'updatedAt'>;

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

export interface KnowledgeFact {
    /** Slug a-z0-9-, also the file name */
    name: string;
    /** One line; listed in the index in the system prompt */
    description: string;
    type: KnowledgeType;
    text: string;
    updatedAt: string;
}

/** A scope as the bot info shows it. */
export interface KnowledgeSection {
    location: KnowledgeLocation;
    /** Display name, e.g. "Folder /home/me/x" or "Group Website team" */
    title: string;
    facts: KnowledgeFact[];
}

export interface BotInfo {
    skills: string[];
    claudeMd: string;
    /** Knowledge the bot sees: its own, folder, groups, all */
    knowledge: KnowledgeSection[];
    routines: Routine[];
    sessionId?: string;
    messages: number;
    /** This month's tokens and cost of the bot on its machine (usage.ts); missing from older backends or without any. */
    usage?: TurnUsage & { turns: number };
}

/** A session running on the machine in VS Code or in the terminal (not from a bot). */
export interface VscodeSession {
    id: string;
    /** Missing = Claude Code; 'codex' = a thread of Codex (VS Code extension or CLI). */
    engine?: 'codex';
    /** Custom title, summary or first message */
    title: string;
    firstPrompt: string;
    /** The last message of the user or of Claude, cut short, for a preview (missing where unknown, Codex). */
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

/** A git repo in a bot's folder with its uncommitted files. */
export interface GitRepo {
    name: string;
    /** Relative to the bot's folder ('' = the folder itself or the repo it lives in) */
    path: string;
    branch: string;
    /** Commits not yet pushed or not yet pulled */
    ahead: number;
    behind: number;
    /** Status as in `git status --porcelain` (e.g. ' M', 'A ', '??') and path in the repo */
    files: { status: string; path: string }[];
    /** Further files not in the list */
    more: number;
    /**
     * Since when something is open (ISO): the newest change of the listed files, for a repo with only unpushed
     * commits the time of the last commit. Taken from the files, not from now, so an unchanged state stays the same
     * JSON. Missing from older backends and for a repo with nothing to date.
     */
    since?: string;
    error?: string;
    /** The backend that sends this runs from this repo (the web app offers its restart there). */
    backend?: boolean;
}

/** A model as the CLI offers it (supportedModels); 'default' shows via resolvedModel what is behind it. */
export interface ModelInfo {
    value: string;
    resolvedModel: string;
    displayName: string;
}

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
     * Answer: "bot_moved", then "bots".
     */
    | { type: 'bot_move'; botId: string; dryRun?: boolean }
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
        cid?: string }
    | { type: 'interrupt'; chatId: string }
    /** Stops background tasks of a chat's session (shells, subagents) by their ids, as `background` named them. To their machine. */
    | { type: 'task_stop'; chatId: string; taskIds: string[] }
    /** A job between bots (Job): stop waiting for its result, with `cancel` also stop it at the target. To its source's machine. */
    | { type: 'job_stop'; id: string; cancel?: boolean }
    /** New session; with chatId only for that conversation, otherwise for the main chat. */
    | { type: 'restart'; botId: string; chatId?: string }
    | { type: 'conversation_new'; botId: string }
    /** The main chat with its history and session becomes a conversation; the main chat starts empty. */
    | { type: 'main_to_conversation'; botId: string }
    | { type: 'conversation_rename'; chatId: string; title: string }
    /** Switch model, context stays: in the main chat the bot's, in a conversation only there. */
    | { type: 'model'; chatId: string; model: ModelChoice }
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
    /** Put a waiting message into the bot's running turn after all (Claude, the user's own chat); answer an error if not. */
    | { type: 'queue_fold'; chatId: string; entryId: string }
    /**
     * Like a message of the other person in a person chat or a bot's answer in a bot chat (on), or take the like back;
     * answer "liked" to all browsers. Bot chats: to the bot's machine, which tells the bot with the next message.
     */
    | { type: 'like'; chatId: string; entryId: string; on: boolean }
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
    /** Fetch this repo and fast-forward it if that is safe (no local changes, no own commits); answers "git_pull", then "git_changes". */
    | { type: 'git_pull'; botId: string; path: string }
    /**
     * Run a shell command in the bot's folder, or in `cwd` (where the last one ended); admins only. `id` is the
     * browser's own; answers "terminal_output" while it runs and "terminal_done" once.
     */
    | { type: 'terminal_run'; botId: string; id: string; command: string; cwd?: string }
    /** Stop a running command of "terminal_run"; its "terminal_done" follows. */
    | { type: 'terminal_stop'; botId: string; id: string }
    /** Restart this machine's backend once no bot is working; answer "backend_status". `now`: at once, aborting what runs. */
    | { type: 'backend_restart'; now?: boolean }
    /** `remember`: the tool for this bot for good (Bot.allowedTools); with `server` every tool of its MCP server (`mcp__<server>__*`). */
    | { type: 'approval_reply'; id: string; allow: boolean; always?: boolean; remember?: boolean; server?: boolean; answers?: Record<string, string>; message?: string }
    | { type: 'routines' }
    | { type: 'routine_save'; routine: RoutineInput }
    | { type: 'routine_delete'; id: string }
    | { type: 'routine_run'; id: string }
    /** "Do not suggest again" a smaller model for the bot (or its routine) on `model`; answer "bots" or "routines". */
    | { type: 'model_hint_off'; botId: string; routineId?: string; model: string }
    | { type: 'bot_info'; botId: string }
    /** Create or change a fact; `oldName` when renaming. Answer: new "bot_info" to all browsers. */
    | { type: 'knowledge_save'; botId: string; location: KnowledgeLocation; fact: Omit<KnowledgeFact, 'updatedAt'>; oldName?: string }
    | { type: 'knowledge_delete'; botId: string; location: KnowledgeLocation; name: string }
    | { type: 'file_get'; path: string }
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
     * Claim a relay of one's own on a server with the setup code from its log and move this backend there (main account,
     * embedded relay only); answers "relay_claimed" with a pairing link at that relay, or an error.
     */
    | { type: 'relay_claim'; address: string; code: string }
    /**
     * Whether the page is visible, sent to every machine awake. Newer clients add `desktop` (the device's form) and,
     * on a desktop, `active`: visible with input in the last two minutes, sent again at most once a minute while it lasts.
     */
    | { type: 'presence'; visible: boolean; desktop?: boolean; active?: boolean }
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
    | { type: 'machine_settings_save'; settings: Partial<MachineSettings>; anthropicKey?: string; gitPushToken?: string; engineKeys?: Partial<Record<KeyEngine, string>> }
    /** Set up voice messages on the machine (`machine`): Python environment and packages; progress in "machine_settings". */
    | { type: 'voice_setup' }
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
    /** Answer a point "for you to do": done (with a short answer) or dropped (with a reason); answer "todos" to all browsers. */
    | { type: 'todo_resolve'; id: string; state: 'done' | 'dropped'; answer?: string }
    /** The tasks.md of a bot's folder, to the bot's machine; answer "tasks". */
    | { type: 'tasks_get'; botId: string }
    /** The full text of one task; answer "task_detail". */
    | { type: 'task_detail'; botId: string; key: string }
    /** A change for the bot to write into its tasks.md; answer "tasks" to every browser, with the change pending. */
    | { type: 'task_change'; botId: string; change: TaskChange }
    /** Tick a task of the tasks.md off (into the block of done ones) or on again, written by the backend itself; answer "tasks" to every browser. */
    | { type: 'task_tick'; botId: string; key: string; done: boolean }
    /** Hand a task of the tasks.md to its bot to implement, in a new conversation; answer "task_work" to this browser. */
    | { type: 'task_work'; botId: string; key: string }
    /** Mark notifications read, by id or all of them; answer "notifications" to all browsers. Sent to every machine awake. */
    | { type: 'notification_read'; ids?: string[]; all?: boolean }
    /** The vault's entries without their values (admins only); answer "vault". */
    | { type: 'vault' }
    /** Create or change a vault entry (admins only); answer "vault" to all browsers of the account, an error to the asking one. */
    | { type: 'vault_save'; entry: VaultEntryInput }
    /** Delete a vault entry; answer "vault". */
    | { type: 'vault_delete'; id: string }
    /** The vault of a bot's folder, its .env (admins only), to the bot's machine; answer "vault_folder". */
    | { type: 'vault_folder'; botId: string }
    /**
     * Set a variable of the folder's .env (`value`, the file is created when missing) and/or whether it is a secret;
     * answer "vault_folder" to all browsers of the account.
     */
    | { type: 'vault_folder_save'; botId: string; name: string; value?: string; secret?: boolean }
    /** Remove a variable from the folder's .env; answer "vault_folder". */
    | { type: 'vault_folder_delete'; botId: string; name: string }
    | { type: 'ping' }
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
        /** profile picture (isAccountAvatar), null removes it; one's own, or any account for an admin */ avatar?: string | null }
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
    /** Profile picture as a small image data URL (isAccountAvatar); missing = initials. */
    avatar?: string;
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
    /** RelayAccount.demo: the backend gives it the demo bot (DEMO_BOT). */
    demo?: boolean;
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
    | 'account_name_taken';

// ---- Backend -> web app ----

export type AgentFrame =
    | { type: 'bots'; bots: Bot[]; groups: Group[]; states: Record<string, BotState>; activity: Record<string, string>; activeChats: Record<string, string>; approvals: Approval[];
        /** The folders of the chat list; missing from backends before them */
        categories?: Category[];
        /** Context size in tokens per session key (bot id or conversation chatId), on this machine */
        context?: Record<string, number>;
        /** The model's context window per session key, where the engine reported it; missing from backends before it */
        contextMax?: Record<string, number>;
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
    /** Output of a running "terminal_run", stdout and stderr together, vault values blacked out. */
    | { type: 'terminal_output'; botId: string; id: string; text: string }
    /** The end of a "terminal_run": exit code (null = stopped), the folder it ended in. */
    | { type: 'terminal_done'; botId: string; id: string; code: number | null; cwd: string; stopped?: boolean; truncated?: boolean; error?: string }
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
    /** Read state: changed chats, all on connect (`all`). */
    | { type: 'seen'; state: Record<string, SeenEntry>; all?: boolean }
    /** Shared settings (language), on connect and after every change. */
    | { type: 'settings'; settings: SharedSettings }
    | { type: 'delta'; chatId: string; botId: string; text: string }
    | { type: 'tool'; chatId: string; botId: string; tool: ToolCall }
    | { type: 'tool_result'; chatId: string; botId: string; id: string; ok: boolean; result: string; durationMs: number }
    | { type: 'attachment'; chatId: string; botId: string; attachment: Attachment }
    | { type: 'done'; chatId: string; botId: string; entry: HistoryEntry; durationMs: number }
    /** botId: session key as in `bots.states` (bot id or conversation chatId). */
    | { type: 'state'; botId: string; state: BotState; detail?: string; activity?: string; /** chat of the running job */ chatId?: string;
        /** Waiting jobs of this session per chat (empty if none) */ queue?: Record<string, number> }
    | { type: 'approval'; approval: Approval }
    /** The open jobs this machine's bots gave other bots (all of them, on every change and to a new browser). */
    | { type: 'jobs'; jobs: Job[] }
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
    | { type: 'routines'; routines: Routine[] }
    | { type: 'bot_info'; botId: string; info: BotInfo }
    | { type: 'bot_suggestion'; what: SuggestionRequest['what']; result?: SuggestionResult; error?: string }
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
    | { type: 'catalog_listed'; ok: boolean; source?: string; entries?: CatalogEntry[]; message?: string }
    | { type: 'package_previewed'; url: string; ok: boolean; preview?: PackagePreview; message?: string; errors?: string[]; credentials?: true }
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
    | { type: 'bot_moved'; botId: string; ok: boolean; dryRun?: boolean; folder?: string; action?: MoveAction; message?: string; refused?: FolderRefusal }
    | { type: 'file'; path: string; name: string; mime: string; data: string }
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
    | { type: 'machine_capabilities'; shutdown: boolean; shutdownSeconds: number; cancelShutdown: boolean; autologon: boolean; restart?: boolean }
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
    /** This machine's usage of a month (usage.ts); the app adds the machines' answers. */
    | { type: 'usage_summary'; month: string; usage: UsageMonth }
    /** The hosting targets, their orders and running costs (admins only; others get empty lists). `created`: the id a hosting_save of this browser made. */
    | { type: 'hosting'; targets: HostingTarget[]; orders: HostingOrder[]; costs: Record<string, { eur: number; unknown: number; count: number }>; created?: string }
    /** The account's points "for you to do" (open ones and those answered in the last week), on connect and after every change. */
    | { type: 'todos'; list: Todo[] }
    /**
     * A bot's tasks.md, on tasks_get and when the file or the pending changes change. `file` missing: there is none.
     * `pending`: changes asked for that the bot is still writing; `chatId`: the conversation it writes them in.
     */
    | { type: 'tasks'; botId: string; file?: string; mtime?: string; blocks: TaskBlock[]; pending: TaskChange[]; chatId?: string;
        /** Tasks being implemented: key -> the conversation of that job. Missing from the first version. */
        work?: Record<string, string> }
    /** The conversation a task_work of this browser started (or the one that had it already). */
    | { type: 'task_work'; botId: string; key: string; chatId: string }
    | { type: 'task_detail'; botId: string; key: string; text: string }
    /** This machine's notifications of the account (the last week, at most 200), on connect and after every change. */
    | { type: 'notifications'; list: AppNotification[] }
    /** The vault of a bot's folder (its .env) without the secret values; `error` when the machine could not read or write it. */
    | ({ type: 'vault_folder'; error?: string } & VaultFolderView)
    /** The vault's entries without their values, to the admin's browsers on connect and after every change. */
    | { type: 'vault'; entries: VaultEntryView[] }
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
        }; shutdownMethod: string;
        /** Missing from backends before the setup button. */
        voice?: VoiceSetup;
        /** Missing from backends before keys for the other engines. */
        engineKeys?: Partial<Record<KeyEngine, boolean>>;
        /** The allowed folders (ALLOWED_ROOTS); the first is the folder for bots while botFolder is ''. Missing from older backends. */
        roots?: string[];
        /** Claude with 'both' only. */
        keyFallback?: KeyFallbackState;
    }
    | { type: 'pong' }
    /**
     * The people this account can chat with (from the relay, filtered by reach) and its person chats; on connect and
     * after every change. Empty list: a relay without person chats or nobody else on it.
     */
    | { type: 'people'; list: Person[]; chats: PersonChat[] }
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
        /** The backend can sign in to Claude Code here ("claude_sign_in"): in the browser on this machine, or in a terminal */
        claudeTerminal?: boolean;
        /** Every engine is switched off here (a new installation): the main account picks first */
        noEngine?: boolean;
        /** Git hosts of this machine's bots' repositories that git here cannot push to without asking */
        push?: PushGap[] }
    /**
     * Sign-in with a device code: `code` with the link and the code to enter there, then `done` or `failed`. To all
     * browsers, so the one that started it sees the outcome even after a reconnect.
     */
    | { type: 'engine_login'; engine: DeviceLoginEngine; state: 'code' | 'done' | 'failed'; url?: string; code?: string; message?: string }
    /**
     * The sign-in to Claude Code runs on the machine (to the asking browser only): `browser` = `claude auth login` has
     * opened the browser there and the backend notices the outcome itself, missing = a terminal is open (no desktop of
     * its own, or a backend from before). A failure comes later as an error with request "claude_sign_in".
     */
    | { type: 'claude_sign_in'; via?: 'browser' }
    /** The relay is claimed; `url` signs the asking device in there. The backend moves over a moment later. */
    | { type: 'relay_claimed'; url: string }
    | E2eFrame
    /** Backend with E2E_KEY received an unencrypted frame: the browser needs the key. */
    | { type: 'e2e_required' };

// ---- Relay -> web app (produced by the relay itself) ----

export interface MachineStatus {
    active?: boolean;
    speed?: number | null;
    error?: string;
}

export type RelayFrame =
    /** `gone`: machines not connected, with the time (ISO) their backend was last connected. */
    | { type: 'agents'; online: string[]; gone?: Record<string, string> }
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
    /** "For you to do" (todos.ts); tombstones 'todo:<id>'. Missing from older backends. */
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

/** Task a bot runs in the background (sub-agent, shell); ends with its process. */
export interface BackgroundTask {
    id: string;
    description: string;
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
    updatedAt: string;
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
    /** Person route, admin -> account set up: its setup with the token per bot key; the account's machine applies it. */
    | { kind: 'setup'; setup: AccountSetup; tokens: Record<string, string> }
    /** Person route, account set up -> its admin: send my setup (on connecting). */
    | { kind: 'setup_request' }
    | { kind: 'e2e'; iv: string; data: string };

/**
 * Relay -> backend. `account`: the account a browser or sync belongs to; missing = 'main'. The relay sends other
 * accounts only to backends that sign in with the header X-Accounts: 1, older ones would take them for 'main'.
 */
export type AgentInbound =
    | { cid: string; frame: ClientFrame | E2eFrame; account?: string }
    | { type: 'client_open' | 'client_close'; cid: string; account?: string }
    | { type: 'agents'; online: string[] }
    | { type: 'peer'; from: string; data: PeerData; account?: string }
    /** This machine was just woken; with `routines` for these due routines (shuts down again afterwards). */
    | { type: 'woken'; routines?: { id: string; at: string }[] }
    /** Security warning of the relay (new device, rejected duplicate sign-in): pass on as push. */
    | { type: 'warning'; code: 'new_device' | 'duplicate_agent'; params: Record<string, string>; account?: string }
    /** First message after connecting: what the relay can do for this backend. Older relays send none. */
    | { type: 'relay_hello'; /** app push channels the relay can deliver to (APNS_* / FCM_* set on the relay) */ pushChannels: NativePushChannel[];
        /** the version of OpenFolk the relay runs (relay/package.json); missing = relay before 1.1.0 */
        version?: string;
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
    | { frame: AgentFrame; cid?: string; account?: string }
    | { peer: PeerData; to?: string; account?: string }
    /** To one awake machine of account `to` (person chats, setups across machines); answered by "person_result". */
    | { person: PeerData; from: string; to: string; id: string }
    /** Planned runs of routines with `wake` (replaces the relay's previous schedule). */
    | { wakeSchedule: WakeEntry[] }
    /**
     * Deliver a notification to apps through the relay's APNs/FCM credentials (a backend without its own). The relay
     * forwards it as it is and stores nothing; it sees what Apple and Google see.
     */
    | { push: { subscriptions: NativePushSubscription[]; message: NativePushMessage } }
    /** Answer to "first_device": the sealed pairing link, or why there is none (no code on this backend). */
    | { firstDevice: { id: string; box?: PairBox; error?: 'off' } };
