// Checks the frames of web apps and mobile apps before the backend acts on them.
// Clients update at their own pace (app stores), so a frame may come from an older or newer client or be malformed;
// it is answered with a clear error instead of failing somewhere inside. Valid frames are passed on unchanged
// (unknown extra fields are kept), so newer clients may add optional fields.

import { z } from 'zod';
import { CONTACT_ACTIONS, CONTACT_POLICIES,
    AFTER_WAKE, AVATAR_MODELS, BOT_BROWSER_TOOLS, DEFAULT_MODEL_ENGINES, EFFORT_LEVELS, BOT_VOICES, CLAUDE_AUTH_MODES, CLAUDE_FALLBACK, CLAUDE_TERMINAL_INPUT_MAX, DEVICE_LOGIN_ENGINES, ENGINE_AUTH_MODES, HANDOVER_IDES, HANDOVER_TARGETS, KEY_ENGINES, MISSION_ACTIONS, MISSION_AUTONOMY, MISSION_PRIORITIES, MISSION_RISK_LEVELS, KNOWLEDGE_IMPORT_MAX, KNOWLEDGE_TYPES, LANGUAGES, RULES_BLOCKS,MACHINE_SETTINGS_MAX, SETUP_QUESTIONS,
    APPROVALS, BROWSER_TEXT_MAX, DOCUMENTS_ACCESS, USER_CHROME_SITES_MAX, LIMIT_ENGINES, JOB_STATS_DAYS, RECAP_PERIODS, HOSTING_PROVIDERS, MACHINE_LABEL_MAX, MACHINE_NAME_MAX, MACHINE_ORDER_MAX, OPENFOLK_RULES, OTHER_ENGINES, PASSWORD_MANAGERS, PUSH_PREVIEWS, READ_ALOUD_VOICES, REPORT_NOTE_MAX, REPORT_REASONS, SPEECH_TEXT_MAX, TALK_MODES, TALK_SDP_MAX, TERMINAL_COMMAND_MAX, TERMINAL_COMMANDS_MAX, TODO_ITEM_LIMITS, TONE_MAX, VAULT_ENTRIES_MAX, VAULT_FIELDS_MAX, VAULT_LABEL_MAX, VAULT_NOTE_MAX, VAULT_TITLE_MAX, VAULT_URL_MAX, VAULT_VALUE_MAX, VAULT_VALUE_MIN, VOICE_DEVICES, VOICE_MODELS, gitHostOf,
    type ClientFrame, type PeerData,
    QUADRANTS,
} from '../../shared/protocol.ts';

const str = z.string();
const id = z.string().min(1).max(200);
const loose = z.looseObject;
/** A goal's key (goals-file.ts), safe inside a line of the tasks.md. */
const goalKey = z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,23}$/u);

const pushKind = z.enum(['done', 'routine', 'approval', 'awake', 'limit', 'message', 'handover']);
const pushPriority = z.enum(['off', 'quiet', 'normal', 'high']);
const knowledgeLocation = loose({ scope: z.enum(['bot', 'folder', 'group', 'all']), key: str });
const quote = loose({ id: str, from: str, text: str });
const upload = loose({ name: str, type: str, data: str, thumb: str.optional(), durationMs: z.number().optional() });
const pinnedEntry = loose({ id, text: str, ts: str, from: str });
const messageMark = loose({ state: z.enum(['open', 'done']), ts: str, text: str.optional() });
const seenEntry = loose({ until: str.nullish(), unread: z.boolean().optional(), flagged: z.boolean().optional(), marks: z.record(str, messageMark).optional(), updatedAt: str });

/** `id` is empty for a new bot or group. */
/** A voice id of the catalog (shared/protocol.ts); the backend uses only ids it knows. */
const voiceName = z.string().max(60).regex(/^[A-Za-z0-9_-]+$/);
const botInput = loose({
    id: str, name: str, area: str.optional(), role: str.optional(), folder: str, model: str.optional(), tone: str.optional(), avatar: str.nullish(),
    approval: z.enum(APPROVALS).optional(), favorite: z.boolean().optional(), muted: z.boolean().optional(),
    voice: z.enum(['', ...BOT_VOICES]).optional(), voices: loose({ openai: voiceName.optional(), gemini: voiceName.optional(), elevenlabs: voiceName.optional(), inworld: voiceName.optional(), local: voiceName.optional() }).optional(), category: str.max(200).optional(), machine: str.optional(), machineOnly: z.boolean().optional(), canMessage: z.array(str).nullish(),
    allowedTools: z.array(str).max(500).optional(), contact: z.string().max(64).nullish(), talkFast: z.boolean().optional(), branches: z.boolean().optional(), gatherAsks: z.boolean().optional(), allSkills: z.boolean().optional(), skillsOff: z.array(z.string().min(1).max(200)).max(500).optional(), ownFolderOnly: z.boolean().optional(), documents: z.enum(['', ...DOCUMENTS_ACCESS]).optional(), cloudAgent: z.boolean().optional(),
    website: z.string().max(2000).optional(), dashboard: z.string().max(2000).optional(), browserTools: z.enum(['', ...BOT_BROWSER_TOOLS]).optional(),
    ownBrowser: z.boolean().optional(), userChrome: z.boolean().optional(), userChromeSites: z.array(z.string().max(253)).max(USER_CHROME_SITES_MAX).optional(),
});
/** The user's tab next to a message from the browser extension. */
const browserTab = loose({ url: z.string().max(4000), title: z.string().max(500) });
const groupInput = loose({ id: str, name: str, avatar: str.nullish(), members: z.array(str), favorite: z.boolean().optional(), muted: z.boolean().optional(), category: str.max(200).optional() });
/** A bot of a setup (SetupBot); the key becomes part of a bot id and a file name on the account's machine. */
const setupKey = z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/);
const setupBot = loose({
    key: setupKey, name: z.string().trim().min(1).max(60), role: z.string().max(200), tone: z.string().max(TONE_MAX), approval: z.enum(APPROVALS),
    repo: z.string().max(1000).regex(/^https:\/\/[^\s@]+$/), gitUser: z.string().max(200), model: z.string().max(200).optional(),
    avatarFrom: z.string().max(200).optional(),
});
const todoItemId = z.string().min(1).max(TODO_ITEM_LIMITS.id);
/** A decision on an item of a card (ask_user); whether it fits the item is checked in todo-items.ts. */
const todoAnswer = loose({ id: todoItemId, decision: z.enum(['approved', 'changed', 'dropped', 'chosen']), text: z.string().max(TODO_ITEM_LIMITS.text).optional(), option: z.string().max(4).optional() });
const accountId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
const routineHook = loose({ payload: z.boolean().optional(), signed: z.boolean().optional(), renew: z.boolean().optional() });
const routineInput = loose({
    id: str, botId: id, name: str, cron: str, prompt: str, enabled: z.boolean(), wake: z.boolean().optional(), model: z.string().max(80).optional(),
    check: z.string().max(1000).optional(), hook: routineHook.nullable().optional(),
    commandOnly: z.boolean().optional(), resultUrl: z.string().max(2000).optional(), notifySkipped: z.boolean().optional(),
    catchUp: z.boolean().optional(), retry: z.boolean().optional(), ownChat: z.boolean().optional(), chat: z.string().max(200).optional(), keepModel: z.boolean().optional(),
    checkVault: z.array(z.string().max(128)).max(500).nullable().optional(),
    /** ignored (every routine runs in an empty session of its own); older apps still send it */
    fresh: z.boolean().optional(),
    trigger: loose({ event: z.enum(['limit', 'reset']), engine: z.enum(LIMIT_ENGINES) }).nullable().optional(),
});
const suggestion = loose({
    what: z.enum(['name', 'role', 'avatar']), folder: str, name: str, area: str.optional(), role: str, tone: str, model: str, previous: z.array(str).optional(),
    wish: str.max(600).optional(),
    group: loose({ members: z.array(loose({ name: str.max(80), role: str.max(200) })).max(100) }).optional(),
});
const fact = loose({ name: str, description: str, type: z.enum(KNOWLEDGE_TYPES), text: str });
/** Web Push subscription of a browser, or the device token of an app (APNs on iOS, FCM on Android). */
const pushSubscription = z.union([
    loose({ endpoint: str, keys: loose({ p256dh: str, auth: str }) }),
    loose({ channel: z.enum(['apns', 'fcm']), token: z.string().min(8).max(4096), app: str.optional() }),
]);

/** An API key as typed in; '' removes the stored one. */
const apiKey = z.string().max(500);
const upTo = (max: number) => z.number().int().min(0).max(max);
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const sharedSettings = loose({
    language: z.enum(LANGUAGES).optional(), avatarModel: z.enum(AVATAR_MODELS).optional(), voiceLanguage: z.enum(['', ...LANGUAGES]).optional(), speechTerms: z.array(z.string().max(40)).max(40).optional(),
    gitAutoPull: z.boolean().optional(), tasksAutoTick: z.boolean().optional(), celebrate: z.boolean().optional(), jobQueue: z.boolean().optional(), closeQuietDays: z.number().int().min(0).max(365).optional(), restStay: z.boolean().optional(), pauseHintTokens: z.number().int().min(0).max(2_000_000).optional(), pushPreview: z.enum(PUSH_PREVIEWS).optional(), readAloud: z.enum(READ_ALOUD_VOICES).optional(),
    talkMode: z.enum(TALK_MODES).optional(), botApproval: z.enum(APPROVALS).optional(), explain: z.boolean().optional(), catalog: z.boolean().optional(),
    rulesOff: z.array(z.enum(OPENFOLK_RULES)).max(OPENFOLK_RULES.length).optional(),
    registrationProfile: z.record(z.string().max(60), z.string().max(500)).optional(),
    terminalCommands: z.array(z.string().max(TERMINAL_COMMAND_MAX)).max(TERMINAL_COMMANDS_MAX).optional(),
    terminalCommandsByBot: z.record(z.string().max(200), z.array(z.string().max(TERMINAL_COMMAND_MAX)).max(TERMINAL_COMMANDS_MAX)).optional(),
    machineOrder: z.array(z.string().max(MACHINE_NAME_MAX)).max(MACHINE_ORDER_MAX).optional(),
    machineLabels: z.record(z.string().max(MACHINE_NAME_MAX), z.string().max(MACHINE_LABEL_MAX)).optional(),
    lead: z.string().max(200).optional(),
    routineDigest: loose({ from: z.string().regex(CLOCK), to: z.string().regex(CLOCK) }).nullable().optional(),
});
/** One optional value per engine that can run on a key. */
const perKeyEngine = <T extends z.ZodType>(value: T) => loose(Object.fromEntries(KEY_ENGINES.map((e) => [e, value.optional()])) as Record<(typeof KEY_ENGINES)[number], z.ZodOptional<T>>);
const machineSettings = loose({
    claudeAuth: z.enum(CLAUDE_AUTH_MODES).optional(), engineAuth: perKeyEngine(z.enum(ENGINE_AUTH_MODES)).optional(),
    claudeFallback: z.enum(CLAUDE_FALLBACK).optional(), claudeKeyBudgetUsd: upTo(MACHINE_SETTINGS_MAX.claudeKeyBudgetUsd).optional(),
    claudeKeyBudgetMonthUsd: upTo(MACHINE_SETTINGS_MAX.claudeKeyBudgetMonthUsd).optional(),
    disabledEngines: z.array(z.enum(['claude', ...OTHER_ENGINES])).max(OTHER_ENGINES.length + 1).optional(), shutdown: z.boolean().optional(),
    shutdownDelaySeconds: upTo(MACHINE_SETTINGS_MAX.shutdownDelaySeconds).optional(), afterWake: z.enum(AFTER_WAKE).optional(),
    afterWakeSeconds: upTo(MACHINE_SETTINGS_MAX.afterWakeSeconds).optional(), afterWakeWaitMinutes: upTo(MACHINE_SETTINGS_MAX.afterWakeWaitMinutes).optional(),
    idleMinutes: upTo(MACHINE_SETTINGS_MAX.idleMinutes).optional(), handoverIde: z.boolean().optional(), handoverTerminal: z.boolean().optional(), handoverDesktop: z.boolean().optional(),
    handoverIdeApp: z.enum(HANDOVER_IDES).optional(),
    voiceModel: z.enum(VOICE_MODELS).optional(), voiceDevice: z.enum(VOICE_DEVICES).optional(), voicePreload: z.boolean().optional(), voiceElsewhere: z.boolean().optional(),
    gitPushUser: z.string().max(200).optional(), gitPushHost: z.preprocess((v) => (typeof v === 'string' ? gitHostOf(v) : v), z.string().max(253).regex(/^[a-z0-9.:-]*$/i)).optional(),
    claudeAiConnectors: z.boolean().optional(), botFolder: z.string().max(1000).optional(), botBrowser: z.boolean().optional(), botBrowserHidden: z.boolean().optional(), botBrowserShared: z.boolean().optional(), knowledgeFolder: z.string().max(1000).optional(), documentsFolder: z.string().max(1000).optional(),
    endpointUrl: z.string().max(500).optional(), endpointModels: z.string().max(4000).optional(),
    setupQuestions: z.array(z.enum(SETUP_QUESTIONS)).max(SETUP_QUESTIONS.length).optional(),
});

/** The browser view (browser-view.ts): positions as shares of the picture, nothing that runs code in the page. */
const viewId = z.string().min(1).max(64);
const share = z.number().min(0).max(1);
const browserInput = z.discriminatedUnion('kind', [
    loose({ kind: z.literal('mouse'), action: z.enum(['down', 'up', 'move']), x: share, y: share, button: z.enum(['left', 'right', 'middle']).optional(), clicks: z.number().int().min(1).max(3).optional() }),
    loose({ kind: z.literal('wheel'), x: share, y: share, dx: z.number().min(-5000).max(5000), dy: z.number().min(-5000).max(5000) }),
    loose({ kind: z.literal('key'), action: z.enum(['down', 'up']), key: z.string().min(1).max(32), code: z.string().max(32), modifiers: z.number().int().min(0).max(15).optional() }),
    loose({ kind: z.literal('text'), text: z.string().min(1).max(BROWSER_TEXT_MAX) }),
    loose({ kind: z.literal('nav'), action: z.enum(['back', 'forward', 'reload', 'home']) }),
    loose({ kind: z.literal('goto'), url: z.string().min(1).max(2000) }),
    loose({ kind: z.literal('tab'), tabId: z.string().min(1).max(64) }),
    loose({ kind: z.literal('copy') }),
    loose({ kind: z.literal('files'), files: z.array(upload).min(1).max(10) }),
]);

/** What the user edits of a mission (MissionInput); missions.ts cleans the values further. */
const short = z.string().max(500);
const money = z.number().nonnegative().max(1e12);
const autonomy = z.union(MISSION_AUTONOMY.map((n) => z.literal(n)));
const missionInput = loose({
    id: z.string().max(40), name: z.string().max(200), description: z.string().max(4000), type: z.string().max(80), goal: z.string().max(4000),
    successCriteria: z.array(short).max(30), abortCriteria: z.array(short).max(30),
    risks: z.array(loose({ text: short, level: z.enum(MISSION_RISK_LEVELS), mitigation: short.optional() })).max(30),
    priority: z.enum(MISSION_PRIORITIES), startAt: z.string().max(40).optional(), dueAt: z.string().max(40).optional(), autonomy,
    approvalRules: z.array(loose({ kind: z.string().max(40), label: z.string().max(200), upTo: autonomy })).max(30),
    budget: loose({ costUsd: money.optional(), turns: money.optional(), turnsPerDay: money.optional(), money: loose({ amount: money, currency: z.string().max(8) }).optional() }),
    cadence: z.string().max(100), guardrails: z.record(z.string().max(60), z.union([z.string().max(500), z.number(), z.boolean()])),
    profile: z.record(z.string().max(60), z.string().max(500)).optional(), useProfile: z.boolean().optional(), profilePurpose: z.string().max(1000).optional(),
    folder: z.string().max(1000),
    team: z.array(loose({
        botId: z.string().max(200).optional(), name: z.string().max(60), area: z.string().max(60).optional(), role: z.string().max(200),
        tone: z.string().max(TONE_MAX).optional(), voice: z.enum(BOT_VOICES).optional(), supervisor: z.boolean().optional(),
    })).min(1).max(8),
    milestones: z.array(loose({ id: z.string().max(40).optional(), title: z.string().max(200), dueAt: z.string().max(40).optional() })).max(30),
    vault: z.array(z.string().max(40)).max(100).optional(),
});

const frame = <T extends string, S extends z.core.$ZodLooseShape>(type: T, shape: S = {} as S) => loose({ type: z.literal(type), ...shape });

/** One schema per frame type; the compiler checks that the list matches ClientFrame exactly. */
const SCHEMAS = {
    bots: frame('bots'),
    bot_save: frame('bot_save', { bot: botInput, setup: z.boolean().optional() }),
    bot_delete: frame('bot_delete', { botId: id, deleteFolder: z.boolean().optional() }),
    bot_duplicate: frame('bot_duplicate', { botId: id, name: z.string().trim().min(1).max(60) }),
    folder_delete_check: frame('folder_delete_check', { botId: id }),
    bot_suggest: frame('bot_suggest', { request: suggestion }),
    folder_check: frame('folder_check', { folder: z.string().min(1).max(1000) }),
    folder_repos: frame('folder_repos', { folder: z.string().min(1).max(1000) }),
    folder_clone: frame('folder_clone', { url: z.string().min(1).max(1000), folder: z.string().min(1).max(1000).optional() }),
    folder_propose: frame('folder_propose', { url: z.string().min(1).max(1000) }),
    // https only: a package from a local path or another protocol is not offered (file://, ext::, ssh options)
    package_preview: frame('package_preview', {
        url: z.string().max(1000).regex(/^https:\/\/[^\s@]+$/), ref: z.string().max(100).regex(/^[\w.+-]+$/).optional(),
        token: z.string().min(1).max(VAULT_VALUE_MAX).optional(), user: z.string().max(200).optional(),
        catalogId: z.string().max(100).optional(),
    }),
    catalog: frame('catalog', { refresh: z.boolean().optional() }),
    skill_offer: frame('skill_offer', { id: z.string().min(1).max(64), action: z.enum(['install', 'update', 'remove']) }),
    package_install: frame('package_install', {
        install: loose({
            stagingId: z.string().regex(/^[a-f0-9]{16}$/), folder: z.string().min(1).max(1000).optional(), approval: z.enum(APPROVALS), model: z.string().max(200).optional(),
            secrets: z.record(z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/), z.string().min(1).max(VAULT_VALUE_MAX)).optional(),
            share: z.array(z.string().max(64)).max(30).optional(), mcp: z.array(z.string().max(64)).max(20).optional(),
        }),
    }),
    market: frame('market', { refresh: z.boolean().optional() }),
    market_redeem: frame('market_redeem', { code: z.string().trim().min(4).max(60) }),
    market_checkout: frame('market_checkout', { agent: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/), locale: z.enum(['de', 'en']) }),
    market_preview: frame('market_preview', { agent: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/) }),
    workshop: frame('workshop', {}),
    workshop_test: frame('workshop_test', { agent: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/) }),
    workshop_decide: frame('workshop_decide', {
        agent: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/), decision: z.enum(['approve', 'return', 'withdraw']),
        fingerprint: z.string().max(64).optional(), note: z.string().max(4000).optional(),
    }),
    package_cancel: frame('package_cancel', { stagingId: z.string().regex(/^[a-f0-9]{16}$/) }),
    package_export: frame('package_export', { botId: id, dryRun: z.boolean().optional(), facts: z.array(z.string().max(64)).max(200).optional() }),
    package_update: frame('package_update', { botId: id, dryRun: z.boolean().optional() }),
    package_telemetry: frame('package_telemetry', { consent: z.boolean().optional() }),
    account_folders: frame('account_folders', { account: z.string().min(1).max(40) }),
    account_folders_save: frame('account_folders_save', { account: z.string().min(1).max(40), folders: z.array(z.string().min(1).max(1000)).max(50).nullable() }),
    folder_list: frame('folder_list', { folder: z.string().max(1000) }),
    folder_create: frame('folder_create', { name: z.string().min(1).max(255), parent: z.string().max(1000).optional(), nextFree: z.boolean().optional() }),
    bot_move: frame('bot_move', { botId: id, dryRun: z.boolean().optional(), chatId: id.optional() }),
    chat_move: frame('chat_move', { chatId: id, dryRun: z.boolean().optional(), leave: z.boolean().optional() }),
    group_save: frame('group_save', { group: groupInput }),
    group_delete: frame('group_delete', { groupId: id }),
    category_save: frame('category_save', { category: loose({ id: str.max(200), name: z.string().trim().min(1).max(40), stay: z.boolean().optional(), lead: z.string().max(200).optional(), parent: z.string().max(200).optional() }), chatId: id.optional() }),
    category_delete: frame('category_delete', { categoryId: id }),
    category_assign: frame('category_assign', { chatId: id, categoryId: z.string().max(200) }),
    category_order: frame('category_order', { ids: z.array(id).max(500) }),
    favorite: frame('favorite', { chatId: id, on: z.boolean() }),
    mute: frame('mute', { chatId: id, on: z.boolean() }),
    push_settings: frame('push_settings', { kinds: z.partialRecord(pushKind, pushPriority) }),
    language: frame('language', { language: z.enum(LANGUAGES) }),
    settings_save: frame('settings_save', { settings: sharedSettings, apiKeys: loose({ gemini: apiKey.optional(), openai: apiKey.optional(), elevenlabs: apiKey.optional(), inworld: apiKey.optional() }).optional() }),
    history: frame('history', { chatId: id, limit: z.number().int().positive().optional() }),
    tool_output: frame('tool_output', { chatId: id, entryId: str, toolId: str }),
    task_stop: frame('task_stop', { chatId: id, taskIds: z.array(z.string().max(200)).min(1).max(50) }),
    send: frame('send', { chatId: id, text: str, attachments: z.array(upload).optional(), replyTo: quote.optional(), spoken: z.boolean().optional(), later: z.boolean().optional(), cid: z.string().max(64).optional(), tab: browserTab.optional() }),
    interrupt: frame('interrupt', { chatId: id }),
    job_stop: frame('job_stop', { id, cancel: z.boolean().optional() }),
    restart: frame('restart', { botId: id, chatId: id.optional() }),
    restart_undo: frame('restart_undo', { botId: id, chatId: id.optional() }),
    conversation_new: frame('conversation_new', { botId: id, id: z.string().regex(/^[0-9a-f]{8}$/).optional() }),
    main_to_conversation: frame('main_to_conversation', { botId: id }),
    conversation_rename: frame('conversation_rename', { chatId: id, title: str }),
    model: frame('model', { chatId: id, model: str }),
    plan_mode: frame('plan_mode', { chatId: id, on: z.boolean() }),
    handover: frame('handover', { chatId: id }),
    thrifty_mode: frame('thrifty_mode', { chatId: id, on: z.boolean() }),
    chat_effort: frame('chat_effort', { chatId: id, effort: z.enum(['', ...EFFORT_LEVELS]) }),
    rewind_files: frame('rewind_files', { chatId: id, entryId: id, dryRun: z.boolean() }),
    context_detail: frame('context_detail', { chatId: id }),
    mcp_toggle: frame('mcp_toggle', { chatId: id, server: id, on: z.boolean() }),
    mcp_reconnect: frame('mcp_reconnect', { chatId: id, server: id }),
    tab_order: frame('tab_order', { botId: id, ids: z.array(id).max(500) }),
    conversation_delete: frame('conversation_delete', { chatId: id }),
    conversation_archive: frame('conversation_archive', { chatId: id, on: z.boolean() }),
    search: frame('search', { text: str, chatId: id.optional(), since: str.max(40).optional(), files: z.boolean().optional() }),
    queue_to_conversation: frame('queue_to_conversation', { chatId: id, entryId: str }),
    queue_delete: frame('queue_delete', { chatId: id, entryId: str }),
    message_delete: frame('message_delete', { chatId: id, entryId: id }),
    queue_fold: frame('queue_fold', { chatId: id, entryId: str }),
    like: frame('like', { chatId: id, entryId: id, on: z.boolean() }),
    person_ask_answer: frame('person_ask_answer', { chatId: id, entryId: id, option: z.string().min(1).max(4).nullable(), botId: id.optional() }),
    person_ask_result: frame('person_ask_result', { chatId: id, entryId: id, send: z.boolean() }),
    second_opinion: frame('second_opinion', { chatId: id, entryId: id, model: z.string().min(1).max(200) }),
    pin: frame('pin', { chatId: id, entry: pinnedEntry, on: z.boolean() }),
    seen: frame('seen', { state: z.record(str, seenEntry) }),
    vscode_sessions: frame('vscode_sessions', { botId: id.optional() }),
    vscode_open: frame('vscode_open', { botId: id.optional(), sessionId: id, folder: str.optional(), engine: z.literal('codex').optional() }),
    vscode_close: frame('vscode_close', { sessionId: id }),
    vscode_adopt: frame('vscode_adopt', { botId: id, sessionId: id, folder: str.optional(), engine: z.literal('codex').optional() }),
    vscode_show: frame('vscode_show', { chatId: id, target: z.enum(HANDOVER_TARGETS).optional() }),
    commands: frame('commands', { botId: id }),
    git_changes: frame('git_changes', { botId: id }),
    git_commit: frame('git_commit', { botId: id, path: str, message: str }),
    git_pull: frame('git_pull', { botId: id, path: str }),
    git_branch: frame('git_branch', { botId: id, path: str, action: z.enum(['create', 'update', 'merge', 'leave', 'discard']), name: z.string().max(100).optional() }),
    git_show: frame('git_show', { botId: id, path: str, commit: z.string().regex(/^[0-9a-f]{40,64}$/), file: str.optional() }),
    git_hook: frame('git_hook', { action: z.enum(['create', 'remove']) }),
    assistants: frame('assistants'),
    assistant_connector: frame('assistant_connector', { on: z.boolean() }),
    assistant_remove: frame('assistant_remove', { id: z.string().regex(/^[0-9a-f]{12}$/) }),
    assistant_approvals: frame('assistant_approvals', { id: z.string().regex(/^[0-9a-f]{12}$/), on: z.boolean() }),
    assistant_request: frame('assistant_request', { id: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/) }),
    assistant_decide: frame('assistant_decide', { id: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/), allow: z.boolean() }),
    terminal_run: frame('terminal_run', { botId: id, id: z.string().min(1).max(64), command: z.string().trim().min(1).max(TERMINAL_COMMAND_MAX), cwd: z.string().max(1000).optional() }),
    terminal_stop: frame('terminal_stop', { botId: id, id: z.string().min(1).max(64) }),
    browser_view_open: frame('browser_view_open', { botId: id, id: viewId, width: z.number().int().min(100).max(4000), height: z.number().int().min(100).max(4000) }),
    browser_view_input: frame('browser_view_input', { botId: id, id: viewId, input: browserInput }),
    browser_view_ack: frame('browser_view_ack', { botId: id, id: viewId, seq: z.number().int().min(0) }),
    browser_view_close: frame('browser_view_close', { botId: id, id: viewId }),
    browser_show: frame('browser_show', { botId: id }),
    dashboard_open: frame('dashboard_open', { botId: id, external: z.boolean().optional() }),
    browser_open_file: frame('browser_open_file', { botId: id, path: z.string().min(1).max(4000) }),
    work_take: frame('work_take', { botId: id, machine: id, folder: str }),
    backend_restart: frame('backend_restart', { now: z.boolean().optional() }),
    approval_reply: frame('approval_reply', {
        id, allow: z.boolean(), always: z.boolean().optional(), remember: z.boolean().optional(), server: z.boolean().optional(), answers: z.record(str, str).optional(), message: str.optional(), keep: z.array(str).max(20).optional(),
    }),
    ask_defer: frame('ask_defer', { id: z.string().min(1).max(300), on: z.boolean() }),
    ask_more: frame('ask_more', { id: z.string().min(1).max(60), text: z.string().trim().min(1).max(2000) }),
    ask_move: frame('ask_move', { id: z.string().min(1).max(60) }),
    ask_pass: frame('ask_pass', { id: z.string().min(1).max(60), question: z.string().max(4000), to: z.string().min(1).max(300) }),
    routines: frame('routines'),
    routine_save: frame('routine_save', { routine: routineInput }),
    routine_delete: frame('routine_delete', { id }),
    routine_run: frame('routine_run', { id }),
    routine_approve: frame('routine_approve', { id }),
    limit_resume_cancel: frame('limit_resume_cancel', { chatId: id }),
    model_hint_off: frame('model_hint_off', { botId: id, routineId: id.optional(), model: z.string().min(1).max(80) }),
    engine_default_model: frame('engine_default_model', { engine: z.enum(DEFAULT_MODEL_ENGINES), model: z.string().max(100).regex(/^[\w.:/[\]-]*$/) }),
    engine_default_effort: frame('engine_default_effort', { engine: z.enum(DEFAULT_MODEL_ENGINES), effort: z.enum([...EFFORT_LEVELS, '']) }),
    bot_browser_tools: frame('bot_browser_tools', { botId: id, tools: z.enum(['', ...BOT_BROWSER_TOOLS]) }),
    bot_connectors: frame('bot_connectors', { botId: id, names: z.array(z.string().min(1).max(200)).max(200) }),
    bot_skill: frame('bot_skill', { botId: id, name: z.string().min(1).max(200), on: z.boolean() }),
    bot_info: frame('bot_info', { botId: id }),
    bot_prompt: frame('bot_prompt', { botId: id }),
    knowledge_save: frame('knowledge_save', { botId: id, location: knowledgeLocation, fact, oldName: str.optional() }),
    knowledge_delete: frame('knowledge_delete', { botId: id, location: knowledgeLocation, name: str }),
    knowledge_import: frame('knowledge_import', { botId: id, text: z.string().trim().min(1).max(KNOWLEDGE_IMPORT_MAX) }),
    rules_create: frame('rules_create', { botId: id, folder: z.string().min(1).max(1000), blocks: z.array(z.enum(RULES_BLOCKS)).min(1).max(RULES_BLOCKS.length) }),
    file_get: frame('file_get', { path: z.string().min(1), parts: z.boolean().optional() }),
    files_list: frame('files_list', { botId: id, path: z.string().max(1000) }),
    files_find: frame('files_find', { botId: id, text: z.string().trim().min(1).max(200) }),
    file_read: frame('file_read', { botId: id, path: z.string().min(1).max(1000) }),
    file_write: frame('file_write', { botId: id, path: z.string().min(1).max(1000), text: z.string().max(1024 * 1024), mtime: z.number().optional(), force: z.boolean().optional() }),
    file_create: frame('file_create', { botId: id, path: z.string().min(1).max(1000), kind: z.enum(['file', 'dir']) }),
    file_rename: frame('file_rename', { botId: id, path: z.string().min(1).max(1000), name: z.string().trim().min(1).max(255) }),
    file_delete: frame('file_delete', { botId: id, path: z.string().min(1).max(1000) }),
    file_reveal: frame('file_reveal', { botId: id, path: z.string().min(1).max(1000) }),
    skill_delete: frame('skill_delete', { botId: id, source: z.enum(['folder', 'parent', 'user']), from: z.string().max(1000).optional(), key: z.string().min(1).max(400), kind: z.enum(['skill', 'command']).optional() }),
    file_upload: frame('file_upload', { botId: id, path: z.string().max(1000), files: z.array(upload).min(1).max(20), overwrite: z.boolean().optional() }),
    speech_get: frame('speech_get', { id, text: z.string().min(1).max(SPEECH_TEXT_MAX), voice: z.enum(BOT_VOICES).optional(), name: voiceName.optional() }),
    talk_connect: frame('talk_connect', { id, chatId: id, sdp: z.string().min(1).max(TALK_SDP_MAX), voice: z.enum(BOT_VOICES).optional() }),
    push_subscribe: frame('push_subscribe', { subscription: pushSubscription, form: z.enum(['desktop', 'phone']).optional(), always: z.boolean().optional() }),
    people: frame('people'),
    person_chat_delete: frame('person_chat_delete', { account: z.string().min(1).max(300) }),
    person_block: frame('person_block', { account: z.string().min(1).max(300), on: z.boolean() }),
    contacts: frame('contacts'),
    contact_add: frame('contact_add', { address: z.string().min(3).max(600), fingerprint: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/).optional() }),
    contact_reply: frame('contact_reply', { address: z.string().min(3).max(300), action: z.enum(CONTACT_ACTIONS) }),
    contact_policy: frame('contact_policy', { policy: z.enum(CONTACT_POLICIES) }),
    report: frame('report', { chatId: id, entryId: id, reason: z.enum(REPORT_REASONS), note: z.string().max(REPORT_NOTE_MAX).optional() }),
    pair_link: frame('pair_link', { token: str.max(200).optional(), expiresAt: str.max(40).optional() }),
    engine_login: frame('engine_login', { engine: z.enum(DEVICE_LOGIN_ENGINES) }),
    claude_sign_in: frame('claude_sign_in'),
    claude_terminal: frame('claude_terminal', { action: z.enum(['start', 'input', 'stop', 'show']), text: z.string().max(CLAUDE_TERMINAL_INPUT_MAX).optional() }),
    relay_claim: frame('relay_claim', { address: z.string().min(1).max(300), code: z.string().min(1).max(100) }),
    relay_order: frame('relay_order', { action: z.enum(['start', 'cancel', 'forget']), locale: z.string().max(10).optional() }),
    relay_leave: frame('relay_leave'),
    presence: frame('presence', { visible: z.boolean(), desktop: z.boolean().optional(), active: z.boolean().optional(), pictures: z.boolean().optional() }),
    voice_warmup: frame('voice_warmup'),
    transcribe: frame('transcribe', { id, chatId: id, audio: upload }),
    machine_shutdown: frame('machine_shutdown', { cancel: z.boolean().optional(), inSeconds: z.number().nonnegative().optional(), restart: z.boolean().optional() }),
    machine_autologon: frame('machine_autologon', { on: z.boolean().optional() }),
    voice_setup: frame('voice_setup'),
    browser_automation_setup: frame('browser_automation_setup'),
    node_setup: frame('node_setup'),
    machine_join_link: frame('machine_join_link'),
    setups: frame('setups'),
    setup_save: frame('setup_save', {
        setup: loose({
            account: accountId, handover: z.union([z.literal(''), accountId]),
            bots: z.array(setupBot.extend({ token: z.string().max(500) })).max(10).refine((l) => new Set(l.map((b) => b.key)).size === l.length, 'keys must differ'),
        }),
    }),
    setup_delete: frame('setup_delete', { account: accountId }),
    setup_link: frame('setup_link', { account: accountId, revoke: z.boolean().optional() }),
    talk_start: frame('talk_start', { botId: id }),
    talk_end: frame('talk_end', { chatId: id }),
    usage_summary: frame('usage_summary', { month: z.string().regex(/^\d{4}-\d{2}$/).optional() }),
    hosting_save: frame('hosting_save', {
        target: loose({
            id: z.string().max(40), provider: z.enum(HOSTING_PROVIDERS), label: z.string().max(60), apiUrl: z.string().max(500).optional(), bots: z.array(id).max(500).nullable(),
            domain: z.string().max(253).optional(), parentId: z.string().max(40).optional(),
            limits: loose({ paidOrders: z.enum(['ask', 'allow', 'never']).optional(), monthlyBudgetEur: z.number().min(0).max(1_000_000).optional(), deleteNeedsApproval: z.boolean().optional() }).optional(),
        }),
        token: z.string().max(4000).optional(),
    }),
    hosting_delete: frame('hosting_delete', { id: z.string().min(1).max(40) }),
    hosting_check: frame('hosting_check', { id: z.string().min(1).max(40) }),
    hosting_agent: frame('hosting_agent', { botId: id.optional(), create: z.boolean().optional() }),
    chief_setup: frame('chief_setup', {}),
    release_tour: frame('release_tour', { version: z.string().regex(/^[\w.+-]{1,30}$/), notes: z.string().max(60_000) }),
    todo_resolve: frame('todo_resolve', { id: z.string().min(1).max(40), state: z.enum(['done', 'dropped']), answer: z.string().max(TODO_ITEM_LIMITS.note).optional(), items: z.array(todoAnswer).max(TODO_ITEM_LIMITS.items).optional() }),
    todo_item: frame('todo_item', { id: z.string().min(1).max(40), item: todoItemId, answer: todoAnswer.omit({ id: true }).nullable() }),
    tasks_get: frame('tasks_get', { botId: id }),
    task_detail: frame('task_detail', { botId: id, key: z.string().min(1).max(40) }),
    tasks_archive_get: frame('tasks_archive_get', { botId: id }),
    plan_done: frame('plan_done', { botId: id, file: z.string().min(1).max(300).regex(/^\.claude\/plans\/(?!.*\.\.)[^\\:<>|"?*]+\.md$/i), done: z.boolean() }),
    task_work: frame('task_work', { botId: id, key: z.string().min(1).max(40), evaluate: z.boolean().optional(), note: z.string().trim().max(2000).optional() }),
    task_tick: frame('task_tick', { botId: id, key: z.string().min(1).max(40), done: z.boolean() }),
    task_doing: frame('task_doing', { botId: id, key: z.string().min(1).max(40), doing: z.boolean() }),
    task_goals: frame('task_goals', { botId: id, key: z.string().min(1).max(40), goals: z.array(goalKey).max(5) }),
    task_quadrant: frame('task_quadrant', { botId: id, key: z.string().min(1).max(40), quadrant: z.enum(['', ...QUADRANTS]) }),
    task_change: frame('task_change', {
        botId: id,
        change: z.discriminatedUnion('action', [
            z.object({ id: z.string().min(1).max(40), action: z.literal('add'), title: z.string().trim().min(1).max(200), text: z.string().max(4000).optional(), block: z.string().max(200), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), goal: goalKey.optional(), quadrant: z.enum(QUADRANTS).optional() }),
            z.object({ id: z.string().min(1).max(40), action: z.literal('delete'), key: z.string().min(1).max(40), title: z.string().max(200) }),
            z.object({ id: z.string().min(1).max(40), action: z.literal('move'), key: z.string().min(1).max(40), title: z.string().max(200), block: z.string().max(200) }),
            z.object({ id: z.string().min(1).max(40), action: z.literal('due'), key: z.string().min(1).max(40), title: z.string().max(200), due: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]) }),
            z.object({ id: z.string().min(1).max(40), action: z.literal('assign'), key: z.string().min(1).max(40), title: z.string().max(200), who: z.array(z.string().trim().min(1).max(40).regex(/^[^,;<>\n📅👤]+$/u)).max(5) }),
            z.object({ id: z.string().min(1).max(40), action: z.literal('edit'), key: z.string().min(1).max(40), title: z.string().max(200), newTitle: z.string().trim().min(1).max(200).optional(), text: z.string().max(4000).optional() }),
            z.object({ id: z.string().min(1).max(40), action: z.literal('create') }),
        ]),
    }),
    notification_read: frame('notification_read', { ids: z.array(z.string().min(1).max(40)).max(200).optional(), all: z.boolean().optional() }),
    vault: frame('vault'),
    vault_save: frame('vault_save', {
        entry: loose({
            id: z.string().max(40), name: z.string().trim().min(2).max(64), note: z.string().max(VAULT_NOTE_MAX), bots: z.array(id).max(500).nullable(),
            title: z.string().max(VAULT_TITLE_MAX).optional(), url: z.string().max(VAULT_URL_MAX).optional(),
            fields: z.array(loose({
                id: z.string().max(40), label: z.string().max(VAULT_LABEL_MAX), name: z.string().trim().min(2).max(64), secret: z.boolean(),
                value: z.string().min(1).max(VAULT_VALUE_MAX).optional(), otp: z.boolean().optional(),
            })).min(1).max(VAULT_FIELDS_MAX).optional(),
            missions: z.array(z.string().max(40)).max(100).optional(),
            value: z.string().min(VAULT_VALUE_MIN).max(VAULT_VALUE_MAX).optional(),
        }),
    }),
    routine_hook_vault: frame('routine_hook_vault', {
        id: z.string().min(1).max(40), routineId: z.string().min(1).max(40), entryId: z.string().max(40), title: z.string().max(VAULT_TITLE_MAX).optional(),
        urlName: z.string().trim().min(2).max(64), keyName: z.string().trim().min(2).max(64).optional(), bots: z.array(id).max(500).nullable(), replace: z.boolean().optional(),
    }),
    vault_delete: frame('vault_delete', { id: z.string().min(1).max(40) }),
    vault_history: frame('vault_history'),
    vault_history_restore: frame('vault_history_restore', { id: z.string().min(1).max(40) }),
    vault_history_delete: frame('vault_history_delete', { id: z.string().min(1).max(40).optional() }),
    vault_key: frame('vault_key'),
    vault_key_protect: frame('vault_key_protect', { on: z.boolean() }),
    vault_key_show: frame('vault_key_show'),
    vault_key_restore: frame('vault_key_restore', { key: z.string().min(1).max(200) }),
    vault_key_reset: frame('vault_key_reset'),
    vault_login: frame('vault_login', { id: z.string().min(1).max(40), url: z.string().max(4000), botId: id.optional() }),
    user_chrome_check: frame('user_chrome_check'),
    vault_folder: frame('vault_folder', { botId: id }),
    vault_folder_save: frame('vault_folder_save', {
        botId: id, name: z.string().min(1).max(128), value: z.string().max(VAULT_VALUE_MAX).optional(), secret: z.boolean().optional(),
    }),
    vault_folder_delete: frame('vault_folder_delete', { botId: id, name: z.string().min(1).max(128) }),
    env_sync: frame('env_sync'),
    env_sync_save: frame('env_sync_save', {
        mode: z.enum(['off', 'preview', 'on']).optional(), peers: z.array(id).max(50).optional(), off: z.array(z.string().min(1).max(500)).max(1000).optional(),
    }),
    env_sync_take: frame('env_sync_take', { from: id, folder: z.string().min(1).max(500), name: z.string().min(1).max(128) }),
    env_sync_undo: frame('env_sync_undo', { id: z.string().min(1).max(40) }),
    env_same_apply: frame('env_same_apply', { id: z.string().min(1).max(40) }),
    vault_move: frame('vault_move', { botId: id, to: z.enum(['global', 'folder']), name: z.string().min(1).max(128).optional(), entryId: z.string().min(1).max(40).optional() }),
    password_managers: frame('password_managers'),
    password_manager_save: frame('password_manager_save', {
        manager: z.enum(PASSWORD_MANAGERS), secret: z.string().max(VAULT_VALUE_MAX).optional(), database: z.string().max(500).optional(), keyFile: z.string().max(500).optional(),
    }),
    password_manager_setup: frame('password_manager_setup', { manager: z.enum(PASSWORD_MANAGERS), machine: z.string().min(1).max(100) }),
    password_manager_items: frame('password_manager_items'),
    password_manager_import: frame('password_manager_import', { ids: z.array(z.string().min(1).max(60)).min(1).max(VAULT_ENTRIES_MAX), bots: z.array(id).max(500).nullable(), copy: z.boolean().optional() }),
    machine_settings_save: frame('machine_settings_save', {
        settings: machineSettings, anthropicKey: apiKey.optional(), gitPushToken: apiKey.optional(), engineKeys: perKeyEngine(apiKey).optional(),
    }),
    ping: frame('ping'),
    usage_refresh: frame('usage_refresh'),
    claude_signins: frame('claude_signins'),
    claude_signins_save: frame('claude_signins_save', {
        change: loose({
            rotate: z.boolean().optional(),
            add: loose({ label: str.max(80), token: str.min(20).max(4000) }).optional(),
            remove: str.max(40).optional(),
            rename: loose({ id: str.max(40), label: str.max(80) }).optional(),
            key: loose({
                anthropicKey: str.max(400).optional(), fallback: z.boolean().optional(), rule: z.enum(CLAUDE_FALLBACK).optional(),
                budgetDayUsd: upTo(MACHINE_SETTINGS_MAX.claudeKeyBudgetUsd).optional(), budgetMonthUsd: upTo(MACHINE_SETTINGS_MAX.claudeKeyBudgetMonthUsd).optional(),
            }).optional(),
        }),
    }),
    codex_signins: frame('codex_signins'),
    mcp_servers: frame('mcp_servers', {
        account: z.string().min(1).max(40).optional(), botId: id.optional(),
        action: z.enum(['list', 'add', 'remove', 'sign_in', 'callback', 'cancel', 'sign_out']), name: z.string().max(100).optional(), url: z.string().max(2000).optional(), callback: z.string().max(8000).optional(),
    }),
    codex_signins_save: frame('codex_signins_save', {
        change: loose({
            rotate: z.boolean().optional(),
            add: loose({ label: str.max(80) }).optional(),
            cancelAdd: z.boolean().optional(),
            remove: str.max(40).optional(),
            rename: loose({ id: str.max(40), label: str.max(80) }).optional(),
        }),
    }),
    job_stats: frame('job_stats', { days: z.number().int().min(1).max(JOB_STATS_DAYS) }),
    careers_get: frame('careers_get'),
    recap_get: frame('recap_get', { period: z.enum(RECAP_PERIODS) }),
    missions: frame('missions'),
    mission_open: frame('mission_open', { id }),
    mission_propose: frame('mission_propose', { text: z.string().trim().min(1).max(4000), folder: z.string().max(1000).optional(), id: z.string().max(40).optional() }),
    mission_save: frame('mission_save', { mission: missionInput, start: z.boolean().optional() }),
    mission_control: frame('mission_control', { id, action: z.enum(MISSION_ACTIONS) }),
    mission_approval_reply: frame('mission_approval_reply', { missionId: id, id, allow: z.boolean(), message: z.string().max(1000).optional() }),
    mission_task_save: frame('mission_task_save', {
        missionId: id,
        task: loose({
            id: z.string().max(40), title: z.string().max(200), detail: z.string().max(4000), assignee: z.string().max(200), milestoneId: z.string().max(40).optional(),
            dependsOn: z.array(z.string().max(40)).max(20).optional(), status: z.enum(['open', 'cancelled']).optional(),
        }),
    }),
    mission_delete: frame('mission_delete', { id }),
} satisfies { [K in ClientFrame['type']]: z.ZodType };

export type FrameCheck = { ok: true; frame: ClientFrame } | { ok: false; type: string; unknown: boolean; problem: string };

/** Checks a decrypted frame of a browser or app. */
export function checkClientFrame(input: unknown): FrameCheck {
    const type = typeof input === 'object' && input !== null && typeof (input as { type?: unknown }).type === 'string'
        ? (input as { type: string }).type : '';
    const schema = Object.hasOwn(SCHEMAS, type) ? SCHEMAS[type as keyof typeof SCHEMAS] : undefined;
    if (!schema) return { ok: false, type, unknown: true, problem: type ? 'unknown frame type' : 'no frame type' };
    const r = schema.safeParse(input);
    if (r.success) return { ok: true, frame: input as ClientFrame };
    const issue = r.error.issues[0];
    return { ok: false, type, unknown: false, problem: `${issue.path.join('.') || type}: ${issue.message}` };
}

// ------------------------------------------------------------------ Between backends

// Peer data comes from another backend of the same user, which may run older or newer code; a malformed snapshot or
// job must not end up in bots.json or start a session. The schemas check what the receiver relies on and keep the rest.
const toolCall = loose({ id: str, name: str });
const attachment = loose({ name: str, type: str, size: z.number(), path: str });
const historyEntry = loose({ id: str.optional(), role: z.enum(['user', 'assistant', 'event']), text: str, ts: str, fromChat: id.optional(), answerTo: loose({ botId: id, chatId: id }).optional() });
const record = loose({ id, updatedAt: str.optional() });
const peerBot = loose({ id, name: str, folder: str, updatedAt: str.optional() });
const jobOrigin = loose({ id, machine: id, botId: id, chatId: id, chain: z.array(str), chats: z.array(str) });
const turnSpec = loose({
    chatId: id, content: z.union([str, z.array(loose({}))]), text: str, from: str, chain: z.array(str), hop: z.number().int().min(0),
    chats: z.array(str).optional(), job: jobOrigin.optional(),
});
const turnResult = loose({ text: str, tools: z.array(toolCall), attachments: z.array(attachment), durationMs: z.number(), costUsd: z.number(), error: str.optional() });
const peer = <K extends string, S extends z.core.$ZodLooseShape>(kind: K, shape: S = {} as S) => loose({ kind: z.literal(kind), ...shape });

const PEER_SCHEMAS = {
    snapshot: peer('snapshot', {
        snapshot: loose({
            bots: z.array(peerBot), groups: z.array(record), routines: z.array(record), deleted: z.record(str, str), push: z.array(z.unknown()),
            knowledge: z.record(str, loose({})).optional(), history: z.record(str, z.array(historyEntry)).optional(),
            pinned: z.record(str, loose({ entries: z.array(pinnedEntry), updatedAt: str })).optional(), seen: z.record(str, seenEntry).optional(),
            apiKeys: loose({ keys: z.record(str, str), updatedAt: str }).optional(),
            personChats: z.array(loose({ id, updatedAt: str })).optional(),
            missions: z.array(loose({ id, name: str, machine: str, folder: str, status: str, updatedAt: str })).optional(),
        }),
    }),
    history: peer('history', { chatId: id, entries: z.array(historyEntry) }),
    history_offer: peer('history_offer', { chats: z.record(str, loose({ hash: str, since: str })) }),
    history_want: peer('history_want', { chatId: id.optional(), have: z.record(str, str).optional(), after: str.optional() }),
    history_part: peer('history_part', { chatId: id, entries: z.array(historyEntry), next: str.optional() }),
    job: peer('job', { id, botId: id, turn: turnSpec, reply: z.boolean() }),
    job_done: peer('job_done', { id, result: turnResult }),
    job_feedback: peer('job_feedback', { id, botId: id, chatId: id, result: turnResult, stopped: z.boolean().optional() }),
    job_ack: peer('job_ack', { id }),
    job_cancel: peer('job_cancel', { id, chatId: id }),
    restart: peer('restart', { botId: id }),
    restart_undo: peer('restart_undo', { botId: id, sessionId: id }),
    session_transfer: peer('session_transfer', {
        botId: id, folder: str, key: id, sessionId: id, part: z.number().int().min(0), parts: z.number().int().positive(), data: str,
    }),
    session_moved: peer('session_moved', { botId: id, key: id, engine: z.enum(['claude', ...OTHER_ENGINES]) }),
    seen: peer('seen', { state: z.record(str, seenEntry) }),
    interrupt: peer('interrupt', { chatId: id }),
    git_pushed: peer('git_pushed'),
    env_offer: peer('env_offer', { folders: z.record(str, z.record(str, str)), ask: z.boolean().optional() }),
    env_want: peer('env_want', { folders: z.record(str, z.array(str)) }),
    env_values: peer('env_values', { folders: z.record(str, z.record(str, str)) }),
    work_transfer: peer('work_transfer', { botId: id, id, part: z.number().int().min(0), parts: z.number().int().positive(), data: str }),
    keys_request: peer('keys_request'),
    keys: peer('keys', { vapid: loose({ publicKey: z.string().min(20).max(200), privateKey: z.string().min(20).max(200) }) }),
    person_message: peer('person_message', { entry: historyEntry.extend({ id }), message: z.enum(['message', 'handover']), files: z.record(str, str).optional() }),
    person_delete: peer('person_delete', { entryId: id }),
    person_like: peer('person_like', { entryId: id, on: z.boolean(), at: z.string().min(1).max(40) }),
    person_ask_answer: peer('person_ask_answer', { entryId: id, option: z.string().min(1).max(4).nullable(), at: z.string().min(1).max(40) }),
    person_read: peer('person_read', { until: z.string().min(1).max(40) }),
    setup: peer('setup', {
        setup: loose({ account: accountId, bots: z.array(setupBot).max(10), handover: z.union([z.literal(''), accountId]), updatedAt: str }),
        tokens: z.record(setupKey, z.string().max(500)),
    }),
    setup_request: peer('setup_request'),
    person_ack: peer('person_ack', { ids: z.array(z.string().min(1).max(64)).min(1).max(100) }),
    contact_accept: peer('contact_accept'),
    remote_ack: peer('remote_ack', { from: z.string().min(3).max(300), ids: z.array(z.string().min(1).max(64)).min(1).max(100) }),
    voice_gpu: peer('voice_gpu', { ready: z.boolean() }),
    voice_warmup: peer('voice_warmup'),
    // a recording of up to 15 minutes, as the app's limit, base64
    voice_transcribe: peer('voice_transcribe', {
        id, audio: z.string().min(1).max(60 * 1024 * 1024), ext: z.string().regex(/^[a-z0-9]{1,8}$/), language: z.string().max(10), prompt: z.string().max(4000),
    }),
    voice_text: peer('voice_text', { id, ok: z.boolean(), text: z.string().max(200_000).optional(), message: z.string().max(2000).optional() }),
    e2e: peer('e2e', { iv: str, data: str }),
} satisfies { [K in PeerData['kind']]: z.ZodType };

export type PeerCheck = { ok: true; data: PeerData } | { ok: false; kind: string; problem: string };

/** Check of peer data from another backend (after decrypting and migrating); valid data is passed on unchanged. */
export function checkPeerData(input: unknown): PeerCheck {
    const kind = typeof input === 'object' && input !== null && typeof (input as { kind?: unknown }).kind === 'string'
        ? (input as { kind: string }).kind : '';
    const schema = Object.hasOwn(PEER_SCHEMAS, kind) ? PEER_SCHEMAS[kind as keyof typeof PEER_SCHEMAS] : undefined;
    if (!schema) return { ok: false, kind, problem: kind ? 'unknown kind' : 'no kind' };
    const r = schema.safeParse(input);
    if (r.success) return { ok: true, data: input as PeerData };
    const issue = r.error.issues[0];
    return { ok: false, kind, problem: `${issue.path.join('.') || kind}: ${issue.message}` };
}
