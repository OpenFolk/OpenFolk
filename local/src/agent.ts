// Bot manager: holds the sessions, answers the web app's frames and connects approvals, groups, routines, push
// and the bots' own tools (bot-tools.ts). Answers go out via `send(frame, cid?)`: with cid only to that browser,
// without cid to all connected browsers.
//
// Several machines: every machine runs a backend with a copy of all bots (sync in sync.ts). A bot lives on exactly
// one machine, in a folder on that machine (see responsibleMachine()); jobs for a bot that lives elsewhere go via
// the relay to that machine's backend. Nothing moves on its own: while its machine sleeps, the bot sleeps too.

import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { forkSession, getSessionInfo, type McpServerConfig, type PermissionResult, type PermissionUpdate } from '@anthropic-ai/claude-agent-sdk';
import { AVATAR_MAX, botToolServer, engineToolsFor, foldersText, hookText, toolText, type AskUserArgs, type BotProfile, type HookToVault, type NewBot, type RoutineChange, type ToolHost, type ToolText, type VaultAdd } from './bot-tools.ts';
import { e2eEnabled, e2eKeyForLink } from './e2e.ts';
import { joinDone, joinPending } from './join.ts';
import { appUrl, newMachineInvite, newPairingLink, newSetupLink, pairingSvg, pairingUrl } from './pairing.ts';
import { applySetup, deleteSetup, freshen, loadSetups, saveSetup, setupMessage, setupPictures, setupViews } from './setups.ts';
import { claudeLoginStatus, expiryNotice, startClaudeLogin, startCodexHomeLogin, startDeviceLogin, stopCodexHomeLogin } from './engine-login.ts';
import { onEngineFetched } from './engine-install.ts';
import { SIGN_IN_VIEW, startViewLogin, viewLoginBrowser, viewLoginPossible } from './claude-view-login.ts';
import { startTerminalLogin, stopTerminalLogin, terminalLoginInput, terminalLoginState } from './claude-terminal-login.ts';
import { accountAuth, claudeSignInCommand, engineAvailable, engineEnv, engineKeyFor } from './engine-home.ts';
import { runTerminal, type TerminalRun } from './terminal.ts';
import { bringToFront, browserDownloads, browserOnDesktop, browserPages, browserRunning, browserSecret, endWhenUnused, findBrowser, needsHeadless, onBrowserExit, profileOfSecret, runningBrowsers, startBotBrowser, stopBotBrowser, takePages, windowsShown } from './bot-browser.ts';
import { openBrowserView, type BrowserView } from './browser-view.ts';
import { serveFolder, showWebsite, websiteOf } from './bot-website.ts';
import { DASHBOARD_SECRET, cleanDashboard, dashboardLink } from './bot-dashboard.ts';
import { connectCdp } from './cdp.ts';
import { SIGN_INS_MAX } from './signin-rotation.ts';
import { localPort, setBrowserSocket, setBrowserVersion } from './mcp-http.ts';
import { forgetTabs } from './browser-tabs.ts';
import { checkFolderDeletion, deleteBotFolder } from './folder-delete.ts';
import { botRoot, cloneRepository, createFolder, inspectFolder, listFolder, needsCredentials, originOf, placeOf, planMove, prepareMove, proposeFolder, reposIn, typedFolder } from './folders.ts';
import type { WarningCode } from './relay-client.ts';
import type { PersonInbox } from './accounts.ts';
import { RemoteChat } from './remote-chat.ts';
import { loadIdentity, publicIdentity } from './identity.ts';
import { isRemotePerson, parseContactLink } from '../../shared/address.ts';
import { PERSON_ASK_LIMITS, TODO_ITEM_LIMITS, type AskAdvice, type TodoItem, type Envelope, type PublicIdentity, type RemoteUser } from '../../shared/protocol.ts';
import type { Category } from '../../shared/protocol.ts';
import { seedDemoBot } from './demo-bot.ts';
import { botsFor, noPictures, SharedBots, type GivenPictures } from './bot-lists.ts';
import { demoDailyLimit, demoMessageAllowed, isDemoAccount } from './demo-limits.ts';
import { findContact, listContacts } from './remote-contacts.ts';
import { askDetail, askFields, askProblem, askText, cleanAsk, type AskInput } from './person-ask.ts';
import { addressFor, addressOf, isAddressOf, isMailboxAddress, remoteFilesMax, tellsKeys, allPeople, canReach, clearPersonChat, contactsOf, dropPersonCategory, isBlocked, keepPersonChat, loadPersonChats, mayManageBots, personName, setPersonCategory, setPersonFlag } from './people.ts';
import {
    archiveConversation, passTask, assistantConversation, openAssistantChat, routineConversation, setRoutineChatModel, routineOfChat, botSessionIds, clearMainChat, createConversation, jobConversation, createReviewConversation, isReviewConversation, isTalkConversation, talkConversation, tasksConversation, taskWorkConversation, deleteBot, deleteGroup, findBot, findConversation, findGroup, isMuted, isUnder, loadBots, loadGroups, mayMessage,
    readSessionId, refusalOf, removeConversation, renameConversation, roleLine, saveBot, duplicateBot, saveBots, saveGroup, saveCategory, deleteCategory, setCategory, loadCategories, categoryPath, parentCategory, orderCategories, allowTool, setFavorite, setModel, setMuted, planOf, setPlan, setTabOrder, setPlace, setSessionId, forgetSessionId, freshKey, isFreshKey, setEffort, setThrifty, underAllowedRoot,
    checkFolder, botHintOff, setBrowserTools, setConnectors, setSkillOff,
} from './bots.ts';
import { autologon, canAutologon, type AutologonState } from './autologon.ts';
import { BACKEND_VERSION, config, projectRoot, rootsChangeable, saveAllowedRoots } from './config.ts';
import { relayInfo, relayUpdateTo } from './relay-info.ts';
import { pin, pinnedForBrowser } from './pinned.ts';
import { applySeen, loadSeen, seenSince } from './seen.ts';
import { quietChats } from './quiet-chats.ts';
import { chatCommands, folderCommands, isCommand } from './commands.ts';
import { branchAction, commitAndPush, fastForward, listChanges, overlaps, pullRepo, pullRepos, pullText, pushAccess, RepoOverview, showCommit, vaultGitEnv, type PullOutcome } from './git.ts';
import { takeTouched, touchRoots } from './file-marks.ts';
import { changedSince, requestRestart, requested } from './restart.ts';
import { canRestart, canShutdown, shutdown } from './shutdown.ts';
import {
    appendEntry, changeAsk, countEntries, deleteHistory, dropUntil, markDeleted, eraseMessage, markDiscarded, markLiked, markMoved, markRead, markReadUntil, readEntry, readHistory, readVisible, searchHistory, setDelivery, setTranscript,
    toolOutput, withoutToolOutput,
} from './history.ts';
import { botImage, claudeMdExcerpt, FILE_PART, freshUploadPath, readFile, saveUploads, claudeAiConnectorList, connectorListFor, connectorsFor, deleteSkill, skillsFor, skillsOf, splitBase64 } from './files.ts';
import { createEntry, deleteEntry, findFiles, listDir, parentOf, readText, renameEntry, resolveIn, uploadFiles, writeText } from './file-tree.ts';
import { locale, t } from './i18n.ts';
import {
    allKnowledgeFolder, deleteFact, factName, isValidLocation, moveAllKnowledge, readFact, sameLocation, saveFact, sees,
} from './knowledge.ts';
import { importFacts } from './knowledge-import.ts';
import { renameLinks } from './knowledge-links.ts';
import { forgetUse, moveUse } from './knowledge-use.ts';
import { knowledgeView } from './knowledge-view.ts';
import { codexAccountIn, codexHome, codexWindows, type CodexLimits, type EngineTool } from './codex.ts';
import {
    activeCodexSignIn, addCodexSignIn, codexLimitedUntil, codexRotateOn, codexSignInInfo, codexSignInKnown, codexSignInLabel, codexSignInLimit, codexSignInList,
    onCodexSignInChange, ownCodexHome, pendingHome, removeCodexSignIn, removeStalePending, renameCodexSignIn, resumeCodexSignInTimers, setCodexRotate,
} from './codex-signins.ts';
import { removeTree } from './remove-tree.ts';
import { approvalRisk, approvalText, branchAsk, needsApproval, rememberable, reviewApproval, serverPattern } from './policy.ts';
import { catalogEntry, catalogUrl, loadCatalog } from './catalog.ts';
import { skillOfferAction, skillOffers } from './skill-offers.ts';
import { botEdit, botSettingsLine } from './bot-edit.ts';
import { botSettingsChange, isEngineKey, isSharedKey, secretValue, type SecretName, type SecretRef } from './settings-bot.ts';
import { apiKey, botApproval, closeQuietDays, gitAutoPull, jobQueue, loadSettings, saveGitHook, tasksAutoTick, promptSettings, saveApiKeys, saveLanguage, saveSettings, settingsForBrowser, speechTerms, talkMode, voiceLanguage } from './settings.ts';
import { explainMode } from './settings.ts';
import { takeChiefSetup } from './setup-bots.ts';
import { connectRealtime, realtimeSession } from './realtime.ts';
import { noteOverageCost, overageOf, overageReason } from './overage.ts';
import {
    accountAnthropicKey, accountKeyRules, activeSignIn, addSignIn, limitedUntil, onSignInChange, otherSignInFree, OWN_LOGIN, removeSignIn, renameSignIn, resumeSignInTimers,
    rotateOn, saveAccountAnthropicKey, saveAccountKeyRules, setRotate, signInLabel, signInLimit, signInList, type SignInChange,
} from './claude-signins.ts';
import { limitLogKey, noteFiveHour, noteLimitHit, windowOf, type LimitWindow } from './limit-log.ts';
import { claudeOnKey, keyFallbackOn, keyFallbackState, onKeyFallbackChange, resetKeyFallback, subscriptionLimit } from './key-fallback.ts';
import { checkAnthropicKey } from './anthropic-key.ts';
import { endpointModels, endpointUrl } from './endpoint.ts';
import { cleanEndpointUrl, sameServer } from './endpoint-url.ts';
import { fetchModels as fetchLangdockModels, LangdockKeyError } from './langdock.ts';
import {
    closeSetupQuestions,
    anthropicKey, applyGitPush, engineEnabled, engineKey, gitPushToken, machineSettings, noEngine, saveAnthropicKey, saveEngineKey, saveGitPushToken, saveMachineSettings,
} from './machine-settings.ts';
import { CodexWatcher, codexTitle, forkCodexThread, lastCodexEntries, listCodexSessions, stopCodexSessions } from './codex-sessions.ts';
import type { BrowserDownload, ChatHome, MoveAction, ClaudeSignIn, ClaudeSignInsChange, ClaudeSignInsState, CodexSignIn, CodexSignInsChange, CodexSignInsState, McpServersState, SkillEntry, TaskChange, VscodeSession } from '../../shared/protocol.ts';
import { botHere, botOfChat, chatHomeOf, folderOfChat, guestBots, loadChatFolders, loadChatHomes, setChatFolder, setChatHome, stayWith } from './chat-homes.ts';
import { archiveTasksFile, markPlanFile, readArchive, readPlans, readTasks, removeTaskFile, markDoingFile, setGoalsFile, setQuadrantFile, tasksMtime, tickTaskFile, today } from './tasks-file.ts';
import { GOALS_FILE, goalsMtime, readGoals } from './goals-file.ts';
import { checkClientFrame } from './frames.ts';
import { noteDeviceSeen } from './first-device.ts';
import {
    adoptVapid, attention, publicKey, pushChannels, pushService, pushServiceUrl, pushSettings, removeSubscriptions, savePushSettings, saveSubscription, sendPush, vapidKeys,
    type Presence, type PushMessage,
} from './push.ts';
import { CHECK_OUTPUT_MAX, CHECK_TIMEOUT_MS, runCheck, type CheckResult } from './routine-check.ts';
import { createRules, rulesFiles, rulesPlaces } from './rules.ts';
import { hardRulesOf } from './rules-hard.ts';
import { McpServers, type McpServersFrame } from './mcp-servers.ts';
import { accountFolders, rootsText, saveAccountFolders } from './account-folders.ts';
import { documentsCheck, documentsEnv, documentsProblem, documentsRoots, documentsState, withDocuments } from './documents.ts';
import { folderFence } from './folder-only.ts';
import { ROUTINES_FILE, syncRoutineFiles, type RoutineFilesResult } from './routines-file.ts';
import { RESUME_TRIES, dropResume, dueLimits, limitReached, queueResume, resumeOf } from './limits.ts';
import { approvalVersion, isDeclined, routineCard, untold } from './routine-cards.ts';
import { approveRoutine, declineRoutine, mayRun, copyRoutines, deleteBotRoutines, deleteRoutine, loadRoutines, routineHintOff, routinesWithNextRun, runChecked, runFinished, runModel, runRefused, missedRun, runMissed, runMoved, runResultFailed, runStarted, saveRoutine, startScheduler, wakeSchedule, type RunOrigin } from './routines.ts';
import { postResult, resultBody, resultTarget, type RunResult } from './routine-result.ts';
import { answerCall, assistantsView, connectorEntry, connectorUrl, decideRequest, removeAssistant, requestAsks, setMayApprove, switchConnector } from './remote-mcp.ts';
import { assistantTools, type AssistantToolHost } from './assistant-tools.ts';
import { botModels, modelsJson, type BotModels } from './model-status.ts';
import { callText, GIT_HOOK_ID, gitHookEntries, hookEntries, hookHash, HookQueue, hookUrl, newHookToken, refusal, type HookRun } from './hooks.ts';
import {
    BotSession, claudeModels, claudePlanUsage, newTurn, lookUpConnectors, queryModels, READ_ONLY_TOOLS, turnUuid, type AccountInfo, type RateLimitInfo, type SessionHooks, type Turn, type TurnResult,
} from './session.ts';
import { pendingTransfers, scheduleTransfer, TransferReceiver, transferParts, type PendingTransfer } from './session-transfer.ts';
import { carryOverText, markMovedSession } from './carry-over.ts';
import { applyWork, packWork, pendingWork, scheduleWork, stashWork, WorkReceiver, workParts } from './work-transfer.ts';
import { accountPath, bindAccount, currentAccount, DEFAULT_ACCOUNT, machineBinding, ownerAccount, PRIVATE, readJson, readMachineJson, writeJson, writeMachineJson } from './store.ts';
import { cleanResult, fallbackText, matchChecks } from './result-card.ts';
import { speechPrompt } from './speech-terms.ts';
import { noteWeek, planFiveHour, planRate, planTurn, weekShares, type PlanEngine } from './plan-share.ts';
import { storeNames, usageReport, USAGE_WEEK_CHECK, WEIGHT_NOTE, weekCompare } from './usage-report.ts';
import { monthOf, recordUsage, serverCalls, usageOf, usageSource, weightOf } from './usage.ts';
import { baseLoadOf, forgetBaseLoad, measuredBaseLoad, promptPreview, recordBaseLoad, recordBaseMemory, recordBaseSkills } from './base-load.ts';
import { claudeDefaultModel, claudeSettingsEffort, claudeSettingsEffortLevel, noteSeenEffort, setClaudeSettingsEffort, setCodexConfigEffort, seenEffort, codexConfigEffort, claudeSettingsModel, codexConfigModel, machineDefaultModel, planWithoutFable, resolveSettingsModel, withoutWindow, setClaudeSettingsModel, setCodexConfigModel } from './engine-default.ts';
import { mayGoOn, openTurns, turnEnded, turnStarted, type OpenTurn } from './interrupted.ts';
import { addTodo, droppedNote, loadTodos, migrateTodos, movedNote, routineNote, moveTodo, resolveTodo, withdrawTodo } from './todos.ts';
import { decideItem, itemsOf, resultJson, resultLines, countText } from './todo-items.ts';
import { ADVICE_MAX, advisedOption, askExtras, askedInChat, askedOnPoint, askedText, deferAsk, dropAdvice, forgetAsk, noteInfo, putAdvice, type AskedFor } from './asks.ts';
import { saveHandover } from './session-handover.ts';
import { installPackage, previewOf } from './package-install.ts';
import { cleanStaging, dropStaging, PackageError, stagePackage, type StagedPackage } from './package-source.ts';
import { planExport, scanPackage, writeExport } from './package-export.ts';
import { applyUpdate, findUpdate, planUpdate } from './package-update.ts';
import { checkAccess, checkoutUrl, fetchMarketVersion, fromMarket, marketUrl, marketView, pauseChanges, redeemCode, stageMarketAgent } from './market.ts';
import { decideWorkshop, listWorkshop, stageWorkshopAgent, workshopFolder } from './workshop.ts';
import { consent as packageConsent, forgetBot as forgetPackageBot, noteTurn as notePackageTurn, pendingEvents as pendingPackageEvents, recordInstall as recordPackageInstall, SEND as PACKAGE_SEND, setConsent as setPackageConsent, weekly as packageWeekly } from './package-telemetry.ts';
import { addNotification, loadNotifications, readNotifications } from './notifications.ts';
import { digestOf, inQuietHours, quietHoursEnded } from './routine-digest.ts';
import { apiOf, checkTarget, deleteTarget, findTarget, HostingError, loadOrders, loadTargets, mayUse, patchTarget, PROVIDERS, runningCost, saveTarget, variableOf } from './hosting.ts';
import { HostingGate } from './hosting-gate.ts';
import { installHostingSkills } from './hosting-skills.ts';
import { HistorySync } from './history-sync.ts';
import { merge, mergeChatHistory, snapshot } from './sync.ts';
import { EnvSync } from './env-sync.ts';
import { deleteFolderVar, envFile, envStamp, folderEnv, FolderVaultError, readFolderVars, setFolderSecret, setFolderVar } from './vault-folder.ts';
import { deleteVaultEntry, entryNames, copyItem, forgetOld, protectVaultKey, recoverVault, resetLockedVault, restoreOld, vaultHistory, vaultKeyState, vaultRecoveryKey, fieldsOf, importItems, isRef, itemTaken, linkedTo, usableFields, warmVaultRefs, findByName, missionEntries, nameProblem, ofMission, redact, redactor, saveVaultEntry, setMissionEntries, setVaultIcon, type VaultEntry, VaultError, vaultEntries, vaultEnv, vaultErrorText, vaultFor, vaultNames, vaultViews } from './vault.ts';
import { fetchFavicon } from './favicon.ts';
import { keywordTitle } from './title.ts';
import { avatarDataUrl, createImage, suggest, type ImageShape } from './suggestions.ts';
import { synthesize } from './speech.ts';
import { transcriber } from './voice.ts';
import { onVoiceStatusChange, setupVoice, voiceStatus } from './voice-setup.ts';
import { nodeStatus, setupNode } from './system-packages.ts';
import { automationServers, automationStatus, botBrowserServers, setupAutomation, userChromeServers, type StdioMcp } from './browser-automation.ts';
import { fillLogin, loginAllowed, loginValues, userChromeState, type LoginValues } from './user-chrome.ts';
import { isOtp, otpCode } from './otp.ts';
import { CLI as PASSWORD_MANAGER_CLI, listItems, oneTimeCode, passwordManagerStatus, readItem, savePasswordManager } from './password-managers.ts';
import { isInside, MAX_ENTRIES, MAX_LIST, projectDir, listMachineSessions, listVscodeSessions, showSessionToIde, transcriptStoreError, transcriptPath, Watcher } from './vscode.ts';
import { availableTemplate, claudeRepairCommand, desktopAppRunning, handOver, handoverIdeName, handoverTargets, hasDesktop, ideFromEnv, launchOnDesktop, openSignInTerminal, revealFile, revealTarget, signInCommand } from './handover.ts';
import { bookedRelayAccount, forgetRelayAccount, keepRelayAccount, keptRelayAccount, relayOrders, relayShopUrl } from './relay-order.ts';
import { claimRelay, leaveRelay, relayLeavable } from './relay-switch.ts';

import {
    botIdOf, isConversation, isGroup, isPerson, personOf, modelDisplayName, modelFullName, modelInPlan, engineOf, LIGHT_OUTPUT_TOKENS, OTHER_ENGINES, ENGINE_NAMES, KEY_ENGINES, SHARED_API_KEYS, MIN_CLIENT_PROTOCOL, PROTOCOL_VERSION, type ModelInfo, type ResultCard, type Todo, type TodoItemAnswer, type HostingTarget,
    FORWARD_TEXT_MAX, OPENFOLK_RULES, QUOTE_TEXT_MAX, REGISTRATION_FIELDS,
    type KnowledgeLocation, type BotInfo, type EngineStatuses, type HandoverTarget,
    type AgentFrame, type PackageInstallInput, type Approval, type ApprovalPolicy, type PushKind, type Attachment, type Bot, type BotState, type BrowserTab, type ClientFrame, type GitRepo, type Group,
    type HistoryEntry, type PersonAsk, type PushGap, type RelayOrderView, type LiveTurn, type NativePushSubscription, type PeerData, type Question, type Routine, type RoutineTrigger, type LimitEngine, type TurnSpec, type UploadInput, type Usage, type WakeEntry, type HookEntry, type McpAnswer, type McpCall, type McpEntry, type AgentInbound, type Quote, type ReportReason,
    gitHostOf, type JobOrigin, type TurnResultData, type BaseLoad, type BaseMemoryFile, type DefaultModelEngine, type EffortLevel,
} from '../../shared/protocol.ts';
import { addJob, closeJob, endedHere, keepResult, openJobs, dropResult, findJob, resultsFor, startedHere, takeInterrupted, updateJob, waitsForJob, type StoredJob } from './jobs.ts';
import { careerOf, countActivity, levels, loadActivity, noteTasks, takeCareerNews } from './activity.ts';
import { recapOf } from './recap.ts';
import { jobStats } from './job-stats.ts';
import { orgLine } from './org-chart.ts';
import { inTeam, MissionControl, type MissionHost } from './mission-control.ts';
import { accountHosts, accountStep, browserStep } from './mission-accounts.ts';
import { MAX_TEAM, propose } from './mission-builder.ts';
import {
    addMission, appendEvent, changeMission, cleanInput, cleanProfile, deleteMission, findMission, folderTaken, loadMissions, newId, readEvents, readMetrics, TERMINAL, withSchedule, writeGuardrails,
} from './missions.ts';
import type { Mission, MissionInput, MissionTeamInput } from '../../shared/protocol.ts';


export type Sender = (frame: AgentFrame, cid?: string) => void;
/**
 * Data to other backends: to one machine or (without `to`) to all others. `bulk`: may wait until the connection has
 * sent what it holds (history for a newly arrived machine), so pings and live frames are not stuck behind it.
 */
export type PeerSender = (data: PeerData, to?: string, bulk?: boolean) => void;
/** Wake schedule to the relay (runs of routines with `wake`). */
export type WakeScheduleSender = (schedule: WakeEntry[]) => void;
export type HooksSender = (hooks: HookEntry[]) => void;
/** The connector for voice assistants for the relay; null = off (remote-mcp.ts). */
export type ConnectorSender = (entry: McpEntry | null) => void;

const APPROVAL_TIMEOUT_MIN = 30;
/** Missed runs are looked for this long after the start or a gap: the relay is connected and the other machines' state is in. */
const MISSED_AFTER_MS = 60_000;
/** The digest of the quiet hours waits this long after their end and after a start (digestTick). */
const DIGEST_GRACE_MS = 2 * 60_000;
/** A failed run of a routine with `retry` is tried again after this. */
export const routineTiming = { retryMs: 5 * 60_000 };
/** How often chats quiet for too long are looked for (closeQuietChats); also the wait after a start, for the other machines' state. */
const QUIET_CHATS_EVERY_MS = 30 * 60_000;
/** How often the plan's limits are asked while no bot works (refreshPlanUsage). */
const PLAN_USAGE_IDLE_MS = 10 * 60_000;
/**
 * Questions past the time limit stay answerable (wish of the user, 2026-12-14): kept in the account's data, so a
 * restart does not lose them. A question is written here the moment it is asked, so a crash does not lose it either, and
 * goes only with the user's answer, their "Cancel" on the card, or its chat (wish of the user, 2026-12-26).
 */
const LATE_QUESTIONS_FILE = 'late-questions.json';
/** What a restart cut off goes on this long after the start. */
const GO_ON_DELAY_MS = 5_000;

function lateQuestions(): Approval[] {
    return readJson<Approval[]>(LATE_QUESTIONS_FILE, []);
}

function saveLateQuestions(list: Approval[]): void {
    writeJson(LATE_QUESTIONS_FILE, list);
}

function dropLateQuestions(gone: (a: Approval) => boolean): void {
    const list = lateQuestions();
    const kept = list.filter((a) => !gone(a));
    for (const a of list) if (!kept.includes(a)) forgetAsk(a.id);
    if (kept.length !== list.length) saveLateQuestions(kept);
}

/** The cards of other people waiting for an answer here: where to find them, their content stays in the chat. */
const PERSON_ASKS_FILE = 'person-asks.json';
/** A job that asks for advice on a question comes from no chat: `from.chatId` is this and the question's id. */
const ADVICE_FROM = 'ask:';

const BOT_ANSWER_TIMEOUT_MIN = 20;
/** How long a recording waits for another machine's graphics card before this machine transcribes it itself (#96). */
const VOICE_ELSEWHERE_TIMEOUT_MS = 120_000;
/** How often bots may pass on to each other with @ in a group. */
const MAX_GROUP_HOPS = 4;
/** A bot hands the same chat over at most this often. */
const HANDOVER_INTERVAL_MS = 5 * 60_000;
/** Length of the delegation chain with message_bot. */
const MAX_CHAIN = 4;
/** This many entries of an adopted VS Code session go into the conversation's history. */
const VSCODE_HISTORY = 40;
/** Repos of the bots are fetched and fast-forwarded at least this often (shared setting gitAutoPull). */
const PULL_EVERY_MS = 15 * 60_000;
/** Before a bot's turn: its repo at most this often, with a fetch that may take this long (the turn waits for it). */
const TURN_PULL_EVERY_MS = 3 * 60_000;
const TURN_FETCH_MS = 15_000;
/** The quarter-hourly round skips the fetch of a repo fetched this recently (by a turn). */
const ROUND_FETCH_AGE_MS = 5 * 60_000;
/**
 * The overview of open repos (checkGitStatus) runs at most this often, whatever asks for it: a full run starts one git
 * status per repo of every bot, and on Windows each process start costs the virus scanner too (measured 2026-12-21:
 * some 80 git starts in 40 s while bots worked and the app showed open changes). After a tool only the repos worked in
 * are asked (RepoOverview.some).
 */
const GIT_STATUS_GAP_MS = 10_000;
/** While nobody looks at the app, a bot's tools no longer start a run; the 2-minute round and the next look do. */
const GIT_STATUS_IDLE_MS = 120_000;
/** Per machine: the repos a notice already said are stuck, and how (noticeStuckRepo). */
const GIT_NOTICES = 'git-notices.json';

interface OpenApproval {
    approval: Approval;
    session: BotSession;
    input: Record<string, unknown>;
    suggestions?: PermissionUpdate[];
    /** `cancelled`: the user tapped "Cancel" on a question; every other end without an answer leaves its card open. */
    settle: (r: PermissionResult, text: string, cancelled?: boolean) => void;
}

/** Who runs a bot when this machine is not responsible: a job via the relay. */
interface RemoteJob {
    onDone: (e: TurnResult) => void;
    timer: NodeJS.Timeout;
}

/**
 * The machine a bot runs on: its own machine if it is awake, otherwise none. A bot without a machine (from before
 * 0.2) runs on the alphabetically first machine awake, which claims it (claimUnplacedBots). All backends and the
 * web app compute the same so routines run only once.
 */
export function responsibleMachine(bot: Pick<Bot, 'machine'>, online: string[]): string | null {
    if (!bot.machine) return [...online].sort()[0] ?? null;
    return online.includes(bot.machine) ? bot.machine : null;
}

/**
 * The machine a chat runs on: a conversation moved on its own (chat-homes.ts) runs there if it is awake, everything
 * else on the bot's machine (responsibleMachine). The web app computes the same (e2e.js).
 */
export function machineOfChat(bot: Pick<Bot, 'id' | 'machine' | 'conversations'>, chatId: string, online: string[], homes?: ChatHome[]): string | null {
    const home = chatHomeOf(bot, chatId, homes);
    if (!home) return responsibleMachine(bot, online);
    return online.includes(home) ? home : null;
}

/** Frames about the machine and its logins, which only its owner's account ('main') may send. */
const MAIN_ONLY = new Set<string>(['claude_sign_in', 'claude_terminal', 'relay_claim', 'relay_order', 'relay_leave', 'machine_shutdown', 'machine_autologon', 'machine_settings_save', 'account_folders', 'account_folders_save', 'voice_setup', 'browser_automation_setup', 'node_setup', 'machine_join_link', 'backend_restart', 'vscode_sessions', 'vscode_open', 'vscode_close', 'vscode_adopt', 'vscode_show', 'file_reveal', 'workshop', 'workshop_test', 'workshop_decide']);

/** Frames that create, copy, change, move or delete a bot: refused for an account without the right (Person.manageBots). */
const BOT_MANAGING = new Set<string>(['bot_save', 'bot_duplicate', 'bot_move', 'chat_move', 'bot_delete', 'bot_skill', 'bot_browser_tools', 'package_install', 'package_update', 'market_redeem', 'market_checkout', 'market_preview']);

/** How much of a liked answer the bot is reminded of with the like. */
const LIKE_EXCERPT = 300;

/** How long changes of a watched tasks.md are gathered before the file goes to the browsers once. */
const TASKS_WATCH_MS = 300;

/** At most this often the bots' numbers (activity.ts) go to the other machines. */
const ACTIVITY_SHARE_MS = 3600_000;

/** The tool name of the hosting gate's cards (hosting-gate.ts): always asks, never remembered. */
const GATE_TOOL = 'openfolk_hosting';
/** The card for a routine's check a bot sets: the command runs later without an approval, so the user approves it now. */
const ROUTINE_CHECK_TOOL = 'openfolk_routine_check';
/** Approvals the backend asks for itself, whatever the bot's level; their input carries summary and detail. */
/** The card of set_profile when it would replace working instructions the bot already has (#62): "Apply" / "Not now". */
const PROFILE_PROPOSAL_TOOL = 'openfolk_profile_proposal';
/** How many pictures make_image makes in one answer. */
const IMAGES_PER_TURN = 4;
/** The card of set_settings for what is not harmless (settings-bot.ts): "Apply" / "Not now". */
const SETTINGS_PROPOSAL_TOOL = 'openfolk_settings_proposal';
/** The card of message_person: a bot's message to another person, its full text approved before it goes. */
const PERSON_MESSAGE_TOOL = 'openfolk_person_message';
/** The card of create_account: the user's device makes the account at the relay when they apply it. */
const ACCOUNT_PROPOSAL_TOOL = 'openfolk_account_proposal';
/** The card of set_account: the user's device changes the name or picture of its own account when they apply it. */
const ACCOUNT_CHANGE_TOOL = 'openfolk_account_change';
/** The card of webhook_to_vault: which values of a routine go into which entry, for which bots; never the values. */
const HOOK_VAULT_TOOL = 'openfolk_hook_vault';
const OWN_CARDS = new Set([ACCOUNT_PROPOSAL_TOOL, ACCOUNT_CHANGE_TOOL, GATE_TOOL, ROUTINE_CHECK_TOOL, PROFILE_PROPOSAL_TOOL, SETTINGS_PROPOSAL_TOOL, PERSON_MESSAGE_TOOL, HOOK_VAULT_TOOL]);

/**
 * Time of a like given here: now, but always after the entry's last one, so taking a like back within the same
 * millisecond still counts (markLiked keeps the newer of two and drops an equal one).
 */
function likeStamp(e: HistoryEntry): string {
    const now = Date.now();
    const last = e.like ? Date.parse(e.like.at) : NaN;
    return new Date(Number.isNaN(last) || now > last ? now : last + 1).toISOString();
}

export class BotManager implements SessionHooks {
    private sessions = new Map<string, BotSession>();
    private approvals = new Map<string, OpenApproval>();
    /** Claude's prompt suggestion per chat, until the chat's next turn starts. */
    private suggestions = new Map<string, string>();
    /** The session a "Clear context" dropped, per session key, so the app can take it back (memory only). */
    private cleared = new Map<string, { sessionId: string; tokens: number; max?: number }>();
    private clients = new Map<string, Presence>();
    /** The bots' pictures each browser has already (bot-lists.ts). */
    private pictures = new Map<string, GivenPictures>();
    private sharedBots = new SharedBots();
    private claudeAccount: AccountInfo | null = null;
    /** machine_settings_save frames whose Anthropic key Anthropic accepted or could not judge. */
    private keysChecked = new WeakSet<ClientFrame>();
    private langdockChecked = new WeakSet<ClientFrame>();
    /** Accounts of the other engines (Codex, Cursor), once one of them ran */
    private otherAccounts = new Map<string, AccountInfo>();
    /** Which engines can run on this machine (setup checklist); from the last model query, kept across restarts. */
    private engines: EngineStatuses = readJson<EngineStatuses>('engines.json', {});
    private claudeHintShown = false;
    /** The e-mail of the Claude subscription login, as the last check found it ('' = none known) */
    private claudeEmail = '';
    /**
     * A turn failed on the Claude sign-in (TurnResult.signIn) while the check of the stored login still says ready: the
     * token behind it expired. Until a sign-in or a turn that works, Claude counts as signed out (setup_status).
     */
    private claudeExpired = false;
    /** When the stored Claude sign-in ends (ISO); '' = not known, or Claude does not sign in with the subscription. */
    private claudeExpires = '';
    private usageClaude: Usage | null = null;
    /** The last usage of each of the account's Claude sign-ins (claude-signins.ts); the bars show the active one's. */
    private usageBySignIn = new Map<string, Usage>();
    /** Per chat the sign-in its last Claude turn started on: a change is said in the chat (claude-signins.ts). */
    private chatSignIn = new Map<string, string>();
    private offSignIns?: () => void;
    private offFetched?: () => void;
    private usageCodex: Usage | null = null;
    /** The last usage of each of the account's Codex sign-ins (codex-signins.ts). */
    private usageCodexBySignIn = new Map<string, Usage>();
    /** Per chat the Codex sign-in its last turn started on: a change is said in the chat. */
    private chatCodexSignIn = new Map<string, string>();
    private offCodexSignIns?: () => void;
    /** A further Codex sign-in being added: its name, folder and the step of the device code. */
    private codexAdding: { label: string; home: string; state: NonNullable<CodexSignInsState['adding']> } | null = null;
    private limitReported = false;
    private limitReportedCodex = false;
    private scheduler: NodeJS.Timeout | null = null;
    /** Per group round the bots already prompted (prevents duplicate answers). */
    private rounds = new Map<string, Set<string>>();
    /** Machines awake according to the relay (including this one). */
    private online: string[] = [config.machine];
    private remoteJobs = new Map<string, RemoteJob>();
    /** Agent packages fetched for a preview and not installed yet, by staging id (package-source.ts). */
    private packages = new Map<string, StagedPackage>();
    private transferReceiver = new TransferReceiver();
    private workReceiver = new WorkReceiver();
    /** Folders whose arrived work is being applied (work-transfer.ts); the automatic pull leaves them alone. */
    private applyingWork = new Set<string>();
    /** Routines the relay woke this machine for; once all are done, it shuts down again. */
    private wakeRoutines = new Set<string>();
    private offTimer: NodeJS.Timeout | null = null;
    private autologonCache: { state: AutologonState; time: number } | null = null;
    /** VS Code sessions a browser is looking at right now. */
    private watcher: Watcher;
    private codexWatcher: CodexWatcher;
    /** Last finding about the transcript store, so every outage is reported only once. */
    private storeError: string | null = null;
    /** Open repos per bot of this machine, as last sent to the browsers (see checkGitStatus()). */
    private gitStatus: Record<string, GitRepo[]> = {};
    private gitStatusJson = '{}';
    private gitRun: Promise<void> | null = null;
    private gitAgain = false;
    private readonly gitOverview = new RepoOverview();
    /** The next run asks every repo; without it only those the bots worked in since the last run. */
    private gitFull = true;
    private gitTimer: NodeJS.Timeout | null = null;
    /** When the last overview run ended (GIT_STATUS_GAP_MS). */
    private gitLast = 0;
    /** Start of this backend; backend code changed later means "restart needed" (see sendBackendStatus()). */
    private readonly startedAt = Date.now();
    private backendStatusJson = '';
    /** Created in the context of its account (store.ts), so this is the account it serves. */
    private readonly accountId = currentAccount();
    /** What of the settings went into the sessions' system prompts (language, explain mode); other changes leave them alone. */
    private sessionPrompt = promptSettings();
    /** Repeating work of start(); close() ends it, an account can be deleted while the process runs. */
    private intervals: NodeJS.Timeout[] = [];
    private offKeyFallback: (() => void) | null = null;
    private offVoiceStatus: (() => void) | null = null;
    private offVoiceDevice: (() => void) | null = null;
    /** Machines of the account whose speech recognition runs on a graphics card (#96), as they last said. */
    private voiceGpu = new Set<string>();
    /** Bots whose missing browser automation was logged already (#115). */
    private toolsMissingLogged = new Set<string>();
    /** Recordings sent to such a machine, waiting for their text. */
    private voiceJobs = new Map<string, { resolve: (text: string) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
    /** Whether another account on this machine is busy or watched (accounts.ts); the machine is shared. */
    othersInUse: () => boolean = () => false;
    /** Another account's manager on this machine, for its half of a person chat (accounts.ts). */
    otherAccount: (account: string, fn: (m: PersonInbox) => void) => boolean = () => false;
    /** To an account on another machine through the relay (accounts.ts, person-route.ts). */
    toAccount: (account: string, data: PeerData, replace?: boolean) => void = () => undefined;
    /** Chats across relays (remote-chat.ts); accounts.ts sets these. */
    toRemote: (to: string, data: PeerData, replace?: boolean) => void = () => undefined;
    remoteLookup: (address: string) => Promise<RemoteUser | 'unknown' | 'unreachable' | 'unsupported'> = () => Promise.resolve('unsupported');
    remoteAck: (to: string, id: string) => void = () => undefined;
    remoteAcknowledged: (from: string, ids: string[]) => void = () => undefined;
    remoteRepeated: (id: string) => boolean = () => false;
    remoteForget: (to: string) => void = () => undefined;
    remoteRetry: (to: string) => void = () => undefined;
    toRelayIdentity: (identity: PublicIdentity) => void = () => undefined;

    private remote = new RemoteChat({
        address: () => addressOf(this.accountId),
        link: () => {
            const a = addressOf(this.accountId);
            if (!a) return null;
            // the contact page lives on the relay itself, whatever domain the address carries; for a name at the mailbox, there
            if (isMailboxAddress(this.accountId, a)) return `https://${a.split('@')[1]}/u/${a.split('@')[0]}`;
            return `${appUrl()}/u/${a.split('@')[0]}`;
        },
        mine: (address) => isAddressOf(this.accountId, address),
        atMailbox: (address) => isMailboxAddress(this.accountId, address),
        send: (frame, cid) => this.send(frame, cid),
        share: () => this.shareConfig(),
        lookup: (address) => this.remoteLookup(address),
        toRemote: (to, data, replace) => this.toRemote(to, data, replace),
        ack: (to, id) => this.remoteAck(to, id),
        acknowledged: (from, ids) => {
            this.remoteAcknowledged(from, ids);
            // the relay hands an acknowledgement to one machine; the message may wait in another one's outbox
            if (this.online.length > 1) this.peer({ kind: 'remote_ack', from, ids });
        },
        repeated: (id) => this.remoteRepeated(id),
        known: (address, entryId) => !!readEntry(`p:${address}`, entryId),
        forget: (to) => this.remoteForget(to),
        retry: (to) => this.remoteRetry(to),
        fromPerson: (from, entry, files, request) => this.fromPerson(from, entry, request ? 'request' : 'message', files),
        likeFromPerson: (from, entryId, on, at) => this.likeFromPerson(from, entryId, on, at),
        deleteFromPerson: (from, entryId) => this.deleteFromPerson(from, entryId),
        readByPerson: (from, until) => this.readByPerson(from, until),
        askAnswered: (from, entryId, option) => this.askAnswered(from, entryId, option),
        clearChat: (address) => this.emptyPersonChat(address),
    });

    private send: Sender;
    private peer: PeerSender;
    private sendWakeSchedule: WakeScheduleSender;
    private sendHooks: HooksSender;
    private sendConnector: ConnectorSender;
    /** Routines running now on this machine, for the webhook calls that wait for them. */
    private runningRoutines = new Set<string>();
    private hookQueue = new HookQueue({
        running: (id) => this.runningRoutines.has(id),
        lastStart: (id) => Date.parse(loadRoutines().find((r) => r.id === id)?.lastRun ?? '') || 0,
        start: (id, run) => {
            const r = loadRoutines().find((x) => x.id === id);
            if (r?.enabled && r.hook) this.runRoutine(r, run);
            else this.wakeRoutineDone(id);
        },
    });
    /** set_settings sends a frame like the app under a client id of its own; what answers it comes here, not to a browser. */
    private botClients = new Map<string, (frame: AgentFrame, toIt: boolean) => void>();
    constructor(send: Sender, peer: PeerSender = () => undefined, sendWakeSchedule: WakeScheduleSender = () => undefined, sendHooks: HooksSender = () => undefined, sendConnector: ConnectorSender = () => undefined) {
        this.send = (frame, cid) => {
            const own = cid ? this.botClients.get(cid) : undefined;
            if (own) return own(frame, true);
            for (const listen of this.botClients.values()) listen(frame, false);
            send(frame, cid);
        };
        this.peer = peer;
        this.sendWakeSchedule = sendWakeSchedule;
        this.sendHooks = sendHooks;
        this.sendConnector = sendConnector;
        this.watcher = new Watcher((part, cid) => this.send({ type: 'vscode_history', ...part }, cid));
        this.codexWatcher = new CodexWatcher((part, cid) => this.send({ type: 'vscode_history', ...part }, cid));
    }

    start(): void {
        this.ensureGate();
        // values behind references into a password manager, fetched ahead of the first session
        warmVaultRefs();
        if (this.accountId === ownerAccount()) {
            // The booked relay is claimed while nobody may look: every browser of the owner gets the link to follow
            const orders = relayOrders();
            orders.onChange = (_view, claimed) => {
                // The link first: the browsers take it only while they still know the booking as paid
                if (claimed) this.send({ type: 'relay_claimed', url: claimed.url });
                this.sendSetupStatus();
            };
            orders.resume();
        }
        this.startBrowsers();
        // Before the interrupted jobs: their results may belong to mission tasks
        this.missions.start();
        this.scheduler = startScheduler((r) => {
            // Only the responsible machine runs the routine
            const bot = findBot(r.botId);
            if (bot && responsibleMachine(bot, this.online) === config.machine) this.runRoutine(r);
        }, () => {
            this.routineFilesChanged(syncRoutineFiles());
            this.limitTick();
            this.digestTick();
            this.refreshRoutineCards();
            this.tellRoutineCards();
        }, () => this.missedSoon());
        this.missedSoon();
        // every save mirrors the routines into the folders' routines.md as well (routines-file.ts, in the saver's account)
        this.routineFilesChanged(syncRoutineFiles());
        this.refreshRoutineCards();
        this.reportWakeSchedule();
        this.refreshModels();
        this.seedDemoBot();
        this.rememberPlaces();
        this.interruptedJobs();
        this.goOnSoon();
        // Claude on subscription and key: sessions change sides on their next turn, the browsers see on which
        // Whisper found after all (a check that timed out at the start, a transcription that went through): the app's
        // microphone follows at once instead of after the next reconnect
        if (this.accountId === ownerAccount()) this.offVoiceStatus = onVoiceStatusChange(() => this.sendMachineSettings());
        // the graphics card found or gone: the other machines send their recordings here or no longer (#96)
        this.offVoiceDevice = transcriber.onDeviceChange(() => {
            if (this.online.length > 1) this.peer({ kind: 'voice_gpu', ready: transcriber.device === 'cuda' });
            this.sendMachineSettings();
        });
        // every account has its key fallback: the owner's on the machine's key, any other on its own (key-fallback.ts)
        this.offKeyFallback = onKeyFallbackChange((account) => {
            if (account !== this.accountId) return;
            console.log(`claude: ${claudeOnKey() ? 'on the API key' : 'back on the subscription'}`);
            for (const s of this.sessions.values()) s.reload();
            if (this.accountId === ownerAccount()) this.sendMachineSettings();
            this.sendSignIns();
        });
        this.offSignIns = onSignInChange((c) => {
            if (c.account === this.accountId) this.signInChanged(c);
        });
        resumeSignInTimers();
        this.offCodexSignIns = onCodexSignInChange((c) => {
            if (c.account === this.accountId) this.codexSignInChanged(c);
        });
        resumeCodexSignInTimers();
        removeStalePending();
        // OpenCode downloaded (or not): its status and models anew
        this.offFetched = onEngineFetched(() => { if (this.engines.opencode === 'fetching' || this.engines.endpoint === 'fetching') this.refreshModels(); });
        const every = (fn: () => void, ms: number) => this.intervals.push(setInterval(fn, ms).unref());
        // Someone signs in to Claude in a terminal while the app shows the step, or installs the missing Claude Code
        // (npm install): notice it without a restart
        let tick = 0;
        every(() => {
            tick++;
            // the user's own endpoint did not answer (a local server that was off): its models once it does
            if (this.engines.endpoint === 'missing' && endpointUrl()) endpointModels(true).then((m) => { if (m.models.length) this.refreshModels(); }, () => undefined);
            if (this.engines.claude === 'sign_in' || this.engines.claude === 'missing') {
                claudeModels().then((c) => { if (c.status === 'ready') this.refreshModels(); }, () => undefined);
                return;
            }
            // Another account signed in from outside (a terminal, a script swapping the login): every 2 minutes, so the
            // running processes do not go on with the old login and write it back when they refresh their token
            if (this.engines.claude !== 'ready' || !this.claudeEmail || tick % 4) return;
            // … or the same one with another plan: what it does not include is locked, an upgrade opens it
            claudeModels().then((c) => { if (c.email && (c.email !== this.claudeEmail || c.models.some((m) => m.locked) !== this.modelsLocked())) this.refreshModels(); }, () => undefined);
        }, 30_000);
        // The plan's limits while no bot works: the subscription is used elsewhere too (a terminal, the website), and
        // without this the first turn after a long pause would show that use as if OpenFolk caused it (wish of the
        // user, 2026-12-15); the usage endpoint costs no tokens
        if (this.accountId === ownerAccount()) every(() => {
            if (this.engines.claude !== 'ready' || claudeOnKey() || [...this.sessions.values()].some(working)) return;
            this.refreshPlanUsage();
        }, PLAN_USAGE_IDLE_MS);
        // The schedule reaches 14 days ahead; renewed hourly so it does not run out
        every(() => this.reportWakeSchedule(), 3600_000);
        this.checkTranscriptStore();
        every(() => this.checkTranscriptStore(), 300_000);
        // Changes from outside (VS Code, terminal, other machines) are only noticed this way; only while an app looks
        // (a page in the background or a sleeping phone still holds its connection): the next look asks at once
        every(() => { if (!this.someoneWatching()) return; this.gitFull = true; this.checkGitStatus(); }, GIT_STATUS_IDLE_MS);
        this.pullSoon('start', 20_000);
        // A gap between two ticks means the machine slept: fetch right away, otherwise every quarter hour
        every(() => {
            const now = Date.now();
            const slept = now - this.lastTick > 3 * 60_000;
            this.lastTick = now;
            if (slept || now - this.lastPull >= PULL_EVERY_MS) this.pullBotRepos(slept ? 'wake' : 'interval');
        }, 60_000);
        every(() => this.sendBackendStatus(), 30_000);
        every(() => this.closeQuietChats(), QUIET_CHATS_EVERY_MS);
        every(() => this.checkFolderEnvs(), 30_000);
        every(() => void this.envSyncTick().catch(this.envSyncLog), 30_000);
        every(() => this.checkDefaultModel(), 30_000);
        this.checkPushSoon(10_000);
        every(() => this.checkPushSoon(0), 3600_000);
        every(() => void this.checkClaudeExpiry(), 6 * 3600_000);
        // Agent packages: newer versions and the weekly measurement (only with consent), once a day
        this.intervals.push(setTimeout(() => void this.packagesDaily(), 5 * 60_000).unref());
        every(() => void this.packagesDaily(), 24 * 3600_000);
        // Bots from the marketplace: whether the account still has access to them
        this.intervals.push(setTimeout(() => void this.marketCheck(), 2 * 60_000).unref());
        every(() => void this.marketCheck(), 6 * 3600_000);
    }

    /**
     * After a new Claude sign-in: every session's process starts anew before its next message (a working one after its
     * job), resuming its session. The connectors of the claude.ai account come only with a process started signed in;
     * the old ones kept running without them until the backend restarted (#95).
     */
    private claudeSignedIn(): void {
        this.claudeExpired = false;
        let n = 0;
        for (const s of this.sessions.values()) {
            s.reload();
            n++;
        }
        if (n) console.log(`claude: signed in again, ${n} session(s) start anew`);
    }

    /** The default models the engines' own settings name here (engine-default.ts). */
    private engineDefaults(): Partial<Record<DefaultModelEngine, string>> {
        const claude = claudeSettingsModel();
        const codex = codexConfigModel(codexHome());
        return { ...(claude ? { claude } : {}), ...(codex ? { codex } : {}) };
    }

    /** Whether a bot of this machine runs on a plan (Claude's or Codex's subscription): no dollars for it then. */
    private onPlan(botId: string): boolean {
        const b = findBot(botId);
        if (!b) return false;
        const engine = engineOf(b.model ?? 'default');
        if (engine === 'claude') return machineSettings().claudeAuth !== 'apikey';
        if (engine === 'codex') return !engineKeyFor('codex');
        return false;
    }

    /** Per bot its share of the current weekly quota of each plan (plan-share.ts). */
    private weekShares(): Record<string, Partial<Record<PlanEngine, number>>> {
        return weekShares({ claude: this.usageClaude?.sevenDay, codex: this.usageCodex?.sevenDay });
    }

    /** The default efforts the engines' own settings name here (engine-default.ts). */
    private engineEfforts(): Partial<Record<DefaultModelEngine, EffortLevel>> {
        const claude = claudeSettingsEffortLevel();
        const codex = codexConfigEffort(codexHome());
        return { ...(claude ? { claude } : {}), ...(codex ? { codex } : {}) };
    }

    /** The engines' defaults as last seen, to notice a `/model` in a terminal or a change of config.toml. */
    private seenDefaultModel: string | undefined;
    /** config.toml's model_reasoning_effort at the last look (checkEfforts). */
    private seenCodexEffort: string | undefined;

    /**
     * The Claude settings name another model than before: the list's 'default' follows, and the sessions set to
     * 'default' start anew before their next message (resuming), as a terminal session started now would run on it.
     */
    private checkDefaultModel(): void {
        this.checkEfforts();
        const now = `${machineDefaultModel() ?? ''}|${codexConfigModel(codexHome()) ?? ''}`;
        // the first look only notes it: the list asked at the start has it already
        if (this.seenDefaultModel === undefined) this.seenDefaultModel = now;
        if (now === this.seenDefaultModel) return;
        const [claudeWas, codexWas] = this.seenDefaultModel.split('|');
        const [claude, codex] = now.split('|');
        console.log(`engines: default model now claude ${claude || 'built-in'}, codex ${codex || 'built-in'}`);
        this.seenDefaultModel = now;
        for (const s of this.sessions.values()) {
            if ((claude !== claudeWas && s.engine === 'claude' && !s.model) || (codex !== codexWas && s.engine === 'codex' && s.model === 'codex')) s.reload();
        }
        this.refreshModels();
        this.sendMachineSettings();
    }

    /**
     * The efforts the lists name as what really runs follow the engines' settings (an /effort in a terminal, an edited
     * config.toml), as checkDefaultModel does for the model: Claude's are worked out here, Codex's need its list again.
     */
    private checkEfforts(): void {
        const codex = codexConfigEffort(codexHome()) ?? '';
        const codexChanged = this.seenCodexEffort !== undefined && codex !== this.seenCodexEffort;
        this.seenCodexEffort = codex;
        if (codexChanged) {
            this.refreshModels();
            return;
        }
        const models = readJson<ModelInfo[]>('models.json', []);
        let changed = false;
        const next = models.map((m) => {
            if (!m.efforts?.length || engineOf(m.value) !== 'claude') return m;
            const own = seenEffort(m.resolvedModel);
            const effort = claudeSettingsEffort([m.value, m.resolvedModel]) ?? own;
            if (effort === m.effort && own === m.effortOwn) return m;
            changed = true;
            const { effort: _old, effortOwn: _own, ...rest } = m;
            return { ...rest, ...(effort ? { effort } : {}), ...(own ? { effortOwn: own } : {}) };
        });
        if (!changed) return;
        writeJson('models.json', next);
        this.send({ type: 'models', models: next });
    }

    /** Per session key: the model a session on 'default' reported against the settings, and what these said then. */
    private ranOnDefault = new Map<string, { model: string; settings: string | undefined }>();

    /**
     * What a session on 'default' says it runs on wins over what the settings let expect: a place not read here (managed
     * settings, a bot's vault) can name a model too, and the app showed Opus while Fable ran (report, 2026-12-30).
     */
    defaultModelSeen(s: BotSession, model: string): void {
        if (isFreshKey(s.key)) return;
        const settings = claudeDefaultModel(s.bot.folder);
        const models = readJson<ModelInfo[]>('models.json', []);
        const expected = settings ? resolveSettingsModel(models, settings) : models.find((m) => m.value === 'default')?.resolvedModel;
        const before = this.ranOnDefault.get(s.key)?.model;
        if (expected && withoutWindow(expected) === withoutWindow(model)) this.ranOnDefault.delete(s.key);
        else this.ranOnDefault.set(s.key, { model: withoutWindow(model), settings });
        if (this.ranOnDefault.get(s.key)?.model !== before) this.sendBots();
    }

    /**
     * What 'default' is where it is not the machine's: per bot whose folder's Claude settings name another model, and per
     * chat whose session reported another one, until the settings change.
     */
    private folderDefaultModels(): Record<string, string> {
        const machine = machineDefaultModel();
        const models = readJson<ModelInfo[]>('models.json', []);
        const out: Record<string, string> = {};
        for (const b of loadBots()) {
            if (b.machine !== config.machine || !b.folder) continue;
            const own = claudeDefaultModel(b.folder);
            if (own && own !== machine) out[b.id] = resolveSettingsModel(models, modelInPlan(own, models));
            for (const [key, ran] of this.ranOnDefault) if (botIdOf(key) === b.id && ran.settings === own) out[key] = ran.model;
        }
        return out;
    }

    /** Models and engine states again (on start, after a sign-in); to all browsers. */
    private refreshModels(): void {
        queryModels().then(
            ({ models, engines, claudeEmail = '' }) => {
                writeJson('models.json', models);
                this.send({ type: 'models', models });
                // Signed in again (in a terminal, noticed by the check every 30 s): the sessions start anew (#95)
                if (engines.claude === 'ready' && this.engines.claude && this.engines.claude !== 'ready') this.claudeSignedIn();
                // Signed in with another account while signed in: the same, or the sessions run on with the old one
                else if (engines.claude === 'ready' && claudeEmail && this.claudeEmail && claudeEmail !== this.claudeEmail) {
                    console.log('claude: another account signed in');
                    this.claudeSignedIn();
                }
                this.claudeEmail = claudeEmail;
                if (engines.claude === 'sign_in' && !this.claudeHintShown) {
                    this.claudeHintShown = true;
                    // Every account has a sign-in of its own: the log says whose is missing and how to make it
                    if (this.accountId !== ownerAccount()) console.log(t('setup.claudeSignInAccount', { account: this.accountId, command: claudeSignInCommand() ?? 'claude' }));
                    else console.log(t(process.env.OPENFOLK_CONTAINER === '1' ? 'setup.claudeContainer' : 'setup.claudeSignIn'));
                }
                if (engines.claude === 'missing' && this.engines.claude !== 'missing') {
                    const command = claudeRepairCommand();
                    console.log(command ? t('setup.claudeMissing', { command, folder: projectRoot }) : t('setup.claudeMissingApp'));
                }
                this.engines = engines;
                writeJson('engines.json', engines);
                this.sendSetupStatus();
                void this.checkClaudeExpiry();
                if (Object.values(engines).includes('ready')) this.startChiefSetup();
            },
            (e) => console.log(`models: ${(e as Error).message}`),
        );
    }

    /**
     * When the Claude sign-in here ends (#131): the settings show it in the last days, and a push says so 7, 3 and 1 day
     * before, each once per sign-in. OpenFolk cannot renew the login itself.
     */
    private async checkClaudeExpiry(): Promise<void> {
        const own = this.engines.claude === 'ready' && accountAuth() !== 'apikey';
        const expiresAt = (own ? (await claudeLoginStatus()).expiresAt : '') ?? '';
        if (expiresAt !== this.claudeExpires) {
            this.claudeExpires = expiresAt;
            this.sendSetupStatus();
        }
        if (!expiresAt) return;
        const notice = expiryNotice(expiresAt, readJson<{ expiresAt: string; stage: number } | null>('claude-expiry.json', null));
        if (!notice) return;
        writeJson('claude-expiry.json', { expiresAt, stage: notice.stage });
        const machine = config.machine.toUpperCase();
        console.log(`claude: the sign-in ends in ${notice.days} day(s)`);
        void sendPush({
            title: t('push.claudeExpiresTitle', { machine }),
            body: t(notice.days === 1 ? 'push.claudeExpiresTomorrow' : 'push.claudeExpiresBody', { days: notice.days }), url: '/', tag: 'claude-expiry',
        }, 'limit').catch((e) => console.log(`push: ${(e as Error).message}`));
    }

    private sendSetupStatus(cid?: string): void {
        this.send({
            type: 'setup_status', relay: config.relay.mode, container: process.env.OPENFOLK_CONTAINER === '1',
            engines: this.claudeExpired && this.engines.claude === 'ready' ? { ...this.engines, claude: 'sign_in' } : this.engines,
            ...(this.claudeExpired ? { claudeExpired: true } : {}),
            ...(this.claudeExpires && !this.claudeExpired ? { claudeExpires: this.claudeExpires } : {}),
            ...(this.engines.claude === 'missing' ? { claudeRepair: claudeRepairCommand() } : {}),
            ...(claudeSignInCommand() ? { claudeCommand: claudeSignInCommand() } : {}),
            ...(this.claudeEmail ? { claudeEmail: this.claudeEmail } : {}),
            // Another account signs in into a folder of its own, with the command; the browser and the terminal here are the owner's
            ...(this.accountId === ownerAccount() && (signInCommand() || viewLoginPossible()) ? { claudeTerminal: true } : {}),
            // claude.ai's check turns the browser of a server away; the terminal of the container works from any device
            ...(this.accountId === ownerAccount() && process.env.OPENFOLK_CONTAINER === '1' ? { claudeLogin: 'openfolk-login', claudeTerminalLogin: true } : {}),
            ...(noEngine() ? { noEngine: true } : {}),
            ...(this.pushGaps.length ? { push: this.pushGaps } : {}),
            ...(this.accountId === ownerAccount() ? this.relaySetup() : {}),
        }, cid);
    }

    /** Booking a relay and going back from a claimed one: the machine's owner only. */
    private relaySetup(): { relayShop?: true; relayShopUrl?: string; relayOrder?: RelayOrderView; relayLeave?: true; relayAccount?: string; relayAccountKept?: true } {
        const order = relayOrders().view();
        const shop = relayShopUrl();
        const account = bookedRelayAccount();
        // Back at the embedded relay from a booked one: its subscription runs on, so managing it stays on offer
        const kept = !account && config.relay.mode === 'embedded' ? keptRelayAccount() : '';
        return {
            ...(config.relay.mode === 'embedded' && shop ? { relayShop: true as const, relayShopUrl: shop } : {}),
            ...(account ? { relayAccount: account } : {}),
            ...(kept ? { relayAccount: kept, relayAccountKept: true as const } : {}),
            ...(order ? { relayOrder: order } : {}),
            ...(relayLeavable() ? { relayLeave: true as const } : {}),
        };
    }

    /**
     * For the tour through the news: what the lead asks first when the relay on a server of the user's own is older than
     * the news. '' for the embedded relay (comes with this backend) and a booked one (we update it).
     */
    private relayUpdateHint(version: string): string {
        if (config.relay.mode !== 'remote' || bookedRelayAccount()) return '';
        const target = relayUpdateTo(relayInfo.version, [version, BACKEND_VERSION]);
        if (!target) return '';
        const cloud = loadBots().find((b) => b.cloudAgent);
        return ` ${t('prompt.releaseTourRelay', {
            host: new URL(config.relay.url).host, current: relayInfo.version || '< 1.1.0', target,
            who: cloud ? t('prompt.releaseTourRelayCloud', { name: cloud.name }) : t('prompt.releaseTourRelayAny'),
        })}`;
    }

    /** Git hosts this machine's bots push to without credentials here; checked on start, hourly and after changes. */
    private pushGaps: PushGap[] = [];
    private pushTimer: NodeJS.Timeout | null = null;

    private checkPushSoon(ms = 3000): void {
        if (this.pushTimer) clearTimeout(this.pushTimer);
        this.pushTimer = setTimeout(() => {
            this.pushTimer = null;
            this.checkPushAccess().catch((e: Error) => console.log(`git: push access: ${e.message}`));
        }, ms);
        this.pushTimer.unref();
    }

    private async checkPushAccess(): Promise<void> {
        const hosts = new Map<string, { remote: string; folder: string; bots: string[] }>();
        for (const b of loadBots().filter((x) => x.machine === config.machine && fs.existsSync(x.folder))) {
            const remote = await originOf(b.folder);
            let host = '';
            try {
                host = remote ? new URL(remote).host : '';
            } catch {
                // SSH form (git@host:path): the keys live in an agent, nothing to check
            }
            if (!remote || !host) continue;
            // the bot's vault signs it in to this host (vault.ts vaultEnv, since 2026-12-17): nothing to warn about
            const vault = vaultEnv(b.id, b.folder);
            if (Object.keys(vaultGitEnv(vault)).length && gitHostOf(vault.GIT_PUSH_HOST || '') === host.toLowerCase()) continue;
            const h = hosts.get(host);
            if (h) h.bots.push(b.id);
            else hosts.set(host, { remote, folder: b.folder, bots: [b.id] });
        }
        const gaps: PushGap[] = [];
        for (const [host, h] of hosts) if (await pushAccess(h.remote, h.folder) === false) gaps.push({ host, bots: h.bots });
        if (JSON.stringify(gaps) === JSON.stringify(this.pushGaps)) return;
        this.pushGaps = gaps;
        for (const g of gaps) console.log(`git: no credentials to push to ${g.host} (bots ${g.bots.join(', ')}); add GIT_PUSH_HOST, GIT_PUSH_USER and GIT_PUSH_TOKEN to the vault or sign in to git once`);
        this.sendSetupStatus();
    }

    /** State of the backend to one browser (cid) or, if it changed, to all. */
    private sendBackendStatus(cid?: string): void {
        const w = requested();
        const status = {
            since: new Date(this.startedAt).toISOString(), changed: changedSince(this.startedAt),
            ...(w ? { requested: { reason: w.reason, since: w.since }, blockers: this.restartBlockers() } : {}),
            protocol: PROTOCOL_VERSION, minClientProtocol: MIN_CLIENT_PROTOCOL,
            handover: this.accountId === ownerAccount() ? handoverTargets() : [], ...(BACKEND_VERSION ? { version: BACKEND_VERSION } : {}),
            ...(relayInfo.version ? { relayVersion: relayInfo.version } : {}),
        };
        const ide = this.accountId === ownerAccount() ? handoverIdeName() : null;
        if (ide) Object.assign(status, { ide });
        const reveal = this.accountId === ownerAccount() ? revealTarget() : null;
        if (reveal) Object.assign(status, { reveal });
        if (marketUrl()) Object.assign(status, { market: true });
        if (this.accountId === ownerAccount() && workshopFolder()) Object.assign(status, { workshop: true });
        const json = JSON.stringify(status);
        if (!cid && json === this.backendStatusJson) return;
        if (!cid) this.backendStatusJson = json;
        this.send({ type: 'backend_status', ...status }, cid);
    }

    /** Reports once per outage via push if the CLI cannot store transcripts (otherwise every session is gone after a restart). */
    private checkTranscriptStore(): void {
        const error = transcriptStoreError();
        if (error === this.storeError) return;
        this.storeError = error;
        if (!error) {
            console.log('transcripts: store reachable again');
            return;
        }
        console.log(`transcripts: ${error}`);
        void sendPush({
            title: t('push.storeTitle', { machine: config.machine.toUpperCase() }),
            body: t('push.storeBody', { error }),
            url: '/', tag: `store-${config.machine}`,
        }).catch((e) => console.log(`push: ${(e as Error).message}`));
    }

    /** What the relay needs of the routines: the wake schedule and the webhooks. */
    private reportWakeSchedule(): void {
        try {
            const bots = loadBots();
            this.sendWakeSchedule(wakeSchedule(bots));
            this.sendHooks([...hookEntries(loadRoutines(), bots), ...gitHookEntries(loadSettings().gitHook)]);
            this.sendConnector(connectorEntry(findBot(loadSettings().lead || '')?.machine ?? ''));
        } catch (e) {
            console.log(`wake schedule: ${(e as Error).message}`);
        }
    }

    // ------------------------------------------------------------------ Sessions

    /**
     * Session for a chat: its own per conversation, otherwise (main chat, groups) the bot's. `key` names another one, as
     * the empty session of a routine run (freshKey).
     */
    private session(bot: Bot, chatId: string = bot.id, key: string = chatId.startsWith(`${bot.id}~`) ? chatId : bot.id): BotSession {
        let s = this.sessions.get(key);
        if (s) {
            s.bot = bot;
            return s;
        }
        s = new BotSession(bot, this, key);
        this.sessions.set(key, s);
        return s;
    }

    /** A bot with its folder on this machine, also when only conversations of it work here (chat-homes.ts). */
    private botHere(id: string): Bot | undefined {
        const bot = findBot(id);
        return bot && botHere(bot);
    }

    /** All sessions of a bot (main chat and conversations). */
    private sessionsOf(botId: string): BotSession[] {
        return [...this.sessions.values()].filter((s) => s.bot.id === botId);
    }

    private endSession(key: string): void {
        this.sessions.get(key)?.close();
        this.sessions.delete(key);
    }

    /** Ends the empty session of a routine run and forgets its id, so that the next run starts empty as well. */
    private endFresh(key: string): void {
        this.endSession(key);
        forgetSessionId(key);
    }

    /** What busy() sees, for the app while a restart waits: the bots working and the open approvals. */
    private restartBlockers(): string[] {
        const names = new Set<string>();
        for (const s of this.sessions.values()) if (working(s)) names.add(s.bot.name);
        const r = [...names];
        if (this.approvals.size) r.push(t('restart.approvalsOpen', { n: this.approvals.size }));
        return r;
    }

    /** Whether something is running that a restart would abort: jobs, queues, open approvals, background tasks. */
    busy(): boolean {
        if (this.approvals.size > 0) return true;
        for (const s of this.sessions.values()) if (working(s)) return true;
        return false;
    }

    /**
     * Names of the bots and routines at work, for a shutdown that waits for them. A bot that waits for the user does not
     * count: that may take until morning, and a question's card stays open over the shutdown.
     */
    workingNames(): string[] {
        const waiting = new Set([...this.approvals.values()].map((a) => a.session));
        const bots = [...this.sessions.values()].filter((s) => working(s) && !waiting.has(s)).map((s) => s.bot.name);
        const routines = loadRoutines().filter((r) => this.runningRoutines.has(r.id)).map((r) => r.name);
        return [...new Set([...bots, ...routines])];
    }

    // ------------------------------------------------------------------ Session transfer (session-transfer.ts)

    /**
     * On a bot's previous machine: send its Claude sessions to the scheduled target machine as soon as the bot rests
     * and the target is awake. The processes here are stopped first so the transcripts are complete and two machines
     * do not write into the same session. `botId` may be a conversation that moves on its own (chat_move).
     */
    private checkTransfer(botId: string): void {
        const pending = pendingTransfers()[botId];
        if (!pending) return;
        if (isConversation(botId)) { this.checkChatTransfer(botId, pending); return; }
        const target = pending.machine;
        const bot = findBot(botId);
        if (!bot || target === config.machine) { scheduleTransfer(botId, null); return; }
        if (!this.online.includes(target) || this.sessionsOf(botId).some(working)) return;
        scheduleTransfer(botId, null);
        let sessions = 0;
        let bytes = 0;
        let carried = 0;
        // a conversation with a machine of its own does not follow its bot
        for (const key of [bot.id, ...(bot.conversations ?? []).map((c) => `${bot.id}~${c.id}`).filter((id) => !chatHomeOf(bot, id))]) {
            const sent = this.sendSession(bot, key, pending.folder || bot.folder, target);
            if (sent === null) continue;
            bytes += sent;
            if (sent) sessions++;
            else carried++;
        }
        console.log(`transfer: ${bot.id} to ${target}, ${sessions} session(s), ${(bytes * 0.75 / 1024 / 1024).toFixed(1)} MB, ${carried} carried over`);
    }

    /** Sends the session of one chat; the bytes sent, 0 when the conversation is carried over instead, null without a session. */
    private sendSession(bot: Bot, key: string, folder: string, target: string): number | null {
        const sessionId = readSessionId(key);
        if (!sessionId) return null;
        this.endSession(key);
        const parts = transferParts(bot.id, folder, bot.folder, key, sessionId);
        for (const p of parts) this.peer(p, target);
        // Codex and the ACP engines keep their sessions in their own stores: the conversation goes along instead
        if (!parts.length) this.peer({ kind: 'session_moved', botId: bot.id, key, engine: OTHER_ENGINES.find((e) => sessionId.startsWith(`${e}:`)) ?? 'claude' }, target);
        return parts.reduce((n, p) => n + p.data.length, 0);
    }

    /** The same for a single conversation (chat_move): only its own session has to rest, the bot's other chats work on. */
    private checkChatTransfer(chatId: string, pending: PendingTransfer): void {
        const bot = findConversation(chatId)?.bot;
        const s = this.sessions.get(chatId);
        if (!bot || pending.machine === config.machine) { scheduleTransfer(chatId, null); return; }
        if (!this.online.includes(pending.machine) || (s && working(s))) return;
        scheduleTransfer(chatId, null);
        const sent = this.sendSession(bot, chatId, pending.folder || bot.folder, pending.machine);
        // gone from here: should the chat come back without a session, an old one must not go on
        forgetSessionId(chatId);
        console.log(`transfer: ${chatId} to ${pending.machine}, ${sent === null ? 'no session yet' : sent ? `${(sent * 0.75 / 1024 / 1024).toFixed(1)} MB` : 'carried over'}`);
    }

    /** A conversation got another machine (synced from there): if it worked here so far, its session follows it. */
    private chatMovedAway(chatId: string, from: string): void {
        const bot = findConversation(chatId)?.bot;
        if (!bot || (from || bot.machine) !== config.machine) return;
        const to = chatHomeOf(bot, chatId) ?? bot.machine;
        const folder = from ? loadChatFolders()[chatId] ?? '' : bot.folder;
        setChatFolder(chatId, null);
        // taken over while this machine was away: the chat has gone on without the session here
        if (loadChatHomes().find((h) => h.id === chatId)?.left) {
            scheduleTransfer(chatId, null);
            this.endSession(chatId);
            forgetSessionId(chatId);
            return;
        }
        scheduleTransfer(chatId, to && to !== config.machine ? { machine: to, folder } : null);
        this.checkTransfer(chatId);
    }

    /**
     * chat_move: this machine takes over a single conversation of a bot (or back, when the bot lives here). The folder
     * is the bot's place here, as when the whole bot moves; the code comes through git, so a bot without a repository
     * cannot be split. The machine it worked on learns it from the sync and sends the session (chatMovedAway). `leave`:
     * that machine sleeps or is gone for good, so the chat goes on without its session, with the conversation carried
     * over; the entry says so (ChatHome.left), and the machine keeps its session to itself should it come back.
     */
    private async moveChatHere(chatId: string, dryRun: boolean, leave = false): Promise<{ folder: string; action: MoveAction }> {
        const known = () => {
            const bot = findConversation(chatId)?.bot;
            const c = bot?.conversations?.find((x) => `${bot.id}~${x.id}` === chatId);
            if (!bot || !c || c.archived) throw new Error(t('errors.conversationGone'));
            if (c.talk || c.assistant || c.tasks || c.task || c.review || c.routine || c.job || loadMissions().some((m) => m.chatId === chatId || (!['completed', 'failed', 'cancelled'].includes(m.status) && (m.supervisor === bot.id || m.team.some((x) => x.botId === bot.id))))) throw new Error(t('chatMove.special'));
            const from = chatHomeOf(bot, chatId) ?? bot.machine;
            const gone = from !== config.machine && !this.online.includes(from);
            if (gone && !leave) throw new Error(t('chatMove.asleep', { machine: from.toUpperCase() }));
            return { bot, from, gone, engine: engineOf(c.model || bot.model) };
        };
        const { bot } = known();
        const home = bot.machine === config.machine;
        if (!home && !bot.place) throw new Error(t('folders.noPlace'));
        if (!home && !bot.place!.repo) throw new Error(t('chatMove.noRepo', { bot: bot.name }));
        const r = home ? { folder: bot.folder, action: 'use' as const } : await (dryRun ? planMove(bot.place!) : prepareMove(bot.place!));
        if (dryRun) return r;
        const { from, gone, engine } = known();
        if (from === config.machine) return r;
        setChatFolder(chatId, home ? null : r.folder);
        setChatHome(chatId, home ? '' : config.machine, gone);
        if (gone) {
            this.endSession(chatId);
            forgetSessionId(chatId);
            markMovedSession(chatId, engine);
        }
        console.log(`move: ${chatId} here into ${r.folder} (${r.action})`);
        this.entry(chatId, { role: 'event', text: t('events.machineMoved', { from: from.toUpperCase(), to: config.machine.toUpperCase() }), ts: new Date().toISOString() });
        this.sendBots();
        this.shareConfig();
        if (!home) this.pullSoon('chat moved here', 5000, [bot.id]);
        this.gitStatusSoon(1000);
        return r;
    }

    /**
     * On a bot's previous machine, after the user chose to take the work along: once the move has arrived here (the
     * synced bot names the target), the bot rests and the target is awake, pack what is not on the git server yet,
     * send it and set the uncommitted changes aside. Packing waits for the move so a save the new machine refused
     * sends nothing.
     */
    private checkWork(botId: string): void {
        const pending = pendingWork()[botId];
        if (!pending) return;
        const bot = findBot(botId);
        if (!bot) { scheduleWork(botId, null); return; }
        if (bot.machine !== pending.machine || !this.online.includes(pending.machine) || this.sessionsOf(botId).some(working)) return;
        scheduleWork(botId, null);
        const id = randomUUID();
        packWork(pending.folder).then(async (repos) => {
            if (!repos.length) return;
            const parts = workParts(botId, id, repos);
            for (const p of parts) this.peer(p, pending.machine);
            console.log(`work: ${botId} to ${pending.machine}, ${repos.map((r) => r.name).join(', ')}, ${(parts.reduce((n, p) => n + p.data.length, 0) * 0.75 / 1024).toFixed(0)} KB`);
            // Bots that stay here and share a repo with this one: their changes must not go into the stash
            const others = loadBots().filter((b) => b.id !== botId && b.folder && responsibleMachine(b, this.online) === config.machine);
            const kept = await stashWork(pending.folder, repos, pending.machine, others.map((b) => b.folder));
            if (kept.length) {
                const names = others.filter((b) => kept.some((k) => overlaps(b.folder, k.root))).map((b) => b.name);
                this.entry(botId, { role: 'event', text: t('work.keptShared', { repos: kept.map((k) => k.name).join(', '), machine: config.machine.toUpperCase(), bots: [...new Set(names)].join(', ') }), ts: new Date().toISOString() });
            }
            this.gitStatusSoon(0);
        }, (e: Error) => {
            console.log(`work: ${botId}: ${e.message}`);
            this.entry(botId, { role: 'event', text: e.message, ts: new Date().toISOString() });
        });
    }

    /**
     * A bot changed machines (saved here or on another machine): if it ran here so far, its sessions follow it, read
     * from its old folder here and stored under its folder there.
     */
    private movedAway(old: Bot, bot: Bot): void {
        if (responsibleMachine(old, this.online) !== config.machine) return;
        scheduleTransfer(bot.id, bot.machine !== config.machine ? { machine: bot.machine, folder: old.folder } : null);
        this.checkTransfer(bot.id);
    }

    /**
     * Writes down where the bots of this machine (or those named) live (Bot.place), so moving one to another machine
     * needs no folder. A folder that is missing right now keeps the place it had.
     */
    private rememberPlaces(ids?: string[]): void {
        const mine = loadBots().filter((b) => b.machine === config.machine && (!ids || ids.includes(b.id)) && fs.existsSync(b.folder));
        if (!mine.length) return;
        Promise.all(mine.map((b) => placeOf(b.folder).then((place) => setPlace(b.id, b.folder, place), () => false))).then((changed) => {
            if (!changed.some(Boolean)) return;
            this.sendBots();
            this.shareConfig();
        });
    }

    /**
     * A bot changed machines: a line in its main chat and in the conversation the user moved it from. Written by the
     * machine that saved the move, so it is there once and at once, also while the previous machine sleeps and its
     * sessions follow later (events.transferred).
     */
    private noteMove(old: Bot, bot: Bot, chatId?: string): void {
        const from = old.machine || responsibleMachine(old, this.online);
        if (!bot.machine || !from || from === bot.machine) return;
        const text = t('events.machineMoved', { from: from.toUpperCase(), to: bot.machine.toUpperCase() });
        const conversation = (bot.conversations ?? []).some((c) => `${bot.id}~${c.id}` === chatId);
        for (const id of conversation && chatId ? [bot.id, chatId] : [bot.id]) this.entry(id, { role: 'event', text, ts: new Date().toISOString() });
    }

    /** After a bot was saved here (bot_save, bot_move): sessions, repos and the other machines follow. `movedFrom`: the chat a move was made in. */
    private botSaved(old: Bot | undefined, bot: Bot, movedFrom?: string): void {
        if (old) this.noteMove(old, bot, movedFrom);
        // Machine changed and the bot ran here so far: take the sessions along (before the configuration sync)
        if (old && old.machine !== bot.machine) this.movedAway(old, bot);
        // conversations that worked on this machine already are at home with their bot now
        if (old && old.machine !== bot.machine) for (const h of loadChatHomes()) if (botIdOf(h.id) === bot.id && h.machine && h.machine === bot.machine) setChatHome(h.id, '');
        if (old && old.machine !== bot.machine && bot.machine === config.machine) this.pullSoon('bot moved here', 5000, [bot.id]);
        this.checkPushSoon();
        if (old) {
            for (const s of this.sessionsOf(bot.id)) {
                s.bot = bot;
                // Persona, folder or model changed: restart the process (context stays, except for another folder)
                if (old.folder !== bot.folder || old.model !== bot.model || old.tone !== bot.tone || old.name !== bot.name || old.area !== bot.area || old.role !== bot.role || old.cloudAgent !== bot.cloudAgent || old.browserTools !== bot.browserTools || old.allSkills !== bot.allSkills || old.documents !== bot.documents || (old.skillsOff ?? []).join() !== (bot.skillsOff ?? []).join()
                    || (old.connectors ?? []).join() !== (bot.connectors ?? []).join()
                    || old.ownBrowser !== bot.ownBrowser || old.userChrome !== bot.userChrome || (old.userChromeSites ?? []).join() !== (bot.userChromeSites ?? []).join()) s.reload();
            }
        }
        this.sendBots();
        this.shareConfig();
        if (bot.machine === config.machine) this.rememberPlaces([bot.id]);
    }

    private states(): Record<string, BotState> {
        const r: Record<string, BotState> = {};
        for (const [id, s] of this.sessions) r[id] = s.state;
        return r;
    }

    private activeChats(): Record<string, string> {
        const r: Record<string, string> = {};
        for (const [id, s] of this.sessions) if (s.currentTurn) r[id] = s.currentTurn.chatId;
        return r;
    }

    private activity(): Record<string, string> {
        const r: Record<string, string> = {};
        for (const [id, s] of this.sessions) if (s.activity) r[id] = s.activity;
        return r;
    }

    /** The pictures the set-up accounts show of this admin's bots, as last sent; null until the first look. */
    private sentPictures: Map<string, string> | null = null;

    /**
     * A bot whose picture a setup follows got a new one (the editor, set_avatar, another machine's sync): the setup goes
     * to that account again. Looked at with every list of bots; the first look after a start sends every setup that
     * follows pictures once, since one may have changed while this backend was off (the receiver takes it as often
     * as it comes).
     */
    private resendChangedPictures(): void {
        if (!this.isAdmin()) return;
        const now = setupPictures();
        const before = this.sentPictures ?? new Map<string, string>();
        this.sentPictures = now;
        for (const [account, pictures] of now) {
            if (before.get(account) === pictures) continue;
            const m = setupMessage(account);
            if (m) {
                console.log(`setup for ${account}: a picture changed, sent again`);
                this.toAccount(account, m, true);
            }
        }
    }

    /** The team map as the bots' prompts see it; null until the first look, which only takes note. */
    private orgSeen: { sig: string; lines: Map<string, string> } | null = null;

    /**
     * The team map changed (a lead, a section, a bot's section or name): the sessions of the bots that see themselves
     * otherwise now (org-chart.ts) get a new prompt once their turn is done.
     */
    private orgChanged(): void {
        const bots = loadBots();
        const sig = JSON.stringify([loadSettings().lead || '', loadCategories().map((c) => [c.id, c.name, c.lead || '', c.parent || '', c.order ?? '']), bots.map((b) => [b.id, b.name, b.category || ''])]);
        if (this.orgSeen?.sig === sig) return;
        const lines = new Map(bots.map((b) => [b.id, orgLine(b.id)]));
        if (this.orgSeen) for (const [id, line] of lines) if (this.orgSeen.lines.get(id) !== line) for (const s of this.sessionsOf(id)) s.reload();
        this.orgSeen = { sig, lines };
    }

    /** Every open card: approvals, questions (also those no bot waits for any more, with what the user did with them), routines. */
    private openCards(): Approval[] {
        return [
            ...[...this.approvals.values()].map((f) => f.approval), ...lateQuestions().filter((a) => !this.approvals.has(a.id)),
        ].map((a) => (a.kind === 'question' ? { ...a, ...askExtras(a.id) } : a)).concat([...this.routineCards.values()]);
    }

    private sendBots(cid?: string): void {
        if (!cid) {
            this.resendChangedPictures();
            this.orgChanged();
        }
        const bots = loadBots();
        const frame: AgentFrame = {
            type: 'bots', bots, chatHomes: loadChatHomes(), guestFolders: Object.fromEntries(guestBots(bots).map((b) => [b.id, b.folder])), groups: loadGroups(), categories: loadCategories(), states: this.states(), activity: this.activity(), activeChats: this.activeChats(),
            asks: true, askMove: true, approvals: this.openCards(), ...contextFrames(), defaultModels: this.folderDefaultModels(),
            background: Object.fromEntries([...this.sessions].filter(([, s]) => s.backgroundTasks.length).map(([k, s]) => [k, s.backgroundTasks])),
            queues: Object.fromEntries([...this.sessions].filter(([, s]) => s.waiting() > 0).map(([k, s]) => [k, s.waitingPerChat()])),
        };
        // To all at once only while no browser keeps its pictures: each may lack others
        if (!cid && [...this.pictures.values()].some((p) => p.keeps)) {
            for (const listen of this.botClients.values()) listen(frame, false);
            for (const [to, p] of this.pictures) this.send({ ...frame, bots: botsFor(p, bots) }, to);
            return;
        }
        this.send({ ...frame, bots: cid && this.pictures.has(cid) ? botsFor(this.pictures.get(cid)!, bots) : bots }, cid);
        if (!cid) for (const p of this.pictures.values()) botsFor(p, bots);
    }

    /** Name a conversation right away with the shortened first line, later with keywords from Claude if nobody renamed it by then. */
    private nameConversation(chatId: string, text: string, prefix = ''): void {
        const provisional = titleFrom(prefix + text);
        renameConversation(chatId, provisional);
        this.sendBots();
        this.shareConfig();
        keywordTitle(text).then((keywords) => {
            const c = findConversation(chatId);
            if (!keywords || !c || c.title !== provisional.trim().slice(0, 60)) return;
            renameConversation(chatId, prefix + keywords);
            this.sendBots();
            this.shareConfig();
        }, (e: Error) => console.log(`title for ${chatId}: ${e.message}`));
    }

    /**
     * What the look at the folders' routines.md brought in (routines-file.ts): changed routines go to the browsers and the
     * other machines, sections it could not take to the chat of the folder's bot, so the user learns why.
     */
    private routineFilesChanged(r: RoutineFilesResult): void {
        for (const p of r.problems) {
            const bot = findBot(p.botId);
            if (!bot) continue;
            this.entry(bot.id, { role: 'event', ts: new Date().toISOString(), text: t('events.routinesFileProblem', { file: ROUTINES_FILE, problems: p.texts.join('; ') }) });
        }
        if (!r.changed) return;
        this.sendRoutines();
        this.shareConfig();
    }

    private sendRoutines(cid?: string): void {
        this.careerNews();
        const base = appUrl();
        // a "no" to an older version counts no more: the app shows it as waiting again
        const shown = routinesWithNextRun().map((r) => (r.declined && !isDeclined(r) ? { ...r, declined: undefined } : r));
        this.send({ type: 'routines', routines: shown.map((r) => (r.hook ? { ...r, hookUrl: hookUrl(base, r.hook.token) } : r)) }, cid);
        if (!cid) this.refreshRoutineCards();
    }

    /** The cards of the routines waiting for the user on this machine, as last sent (routine-cards.ts). */
    private readonly routineCards = new Map<string, Approval>();

    /**
     * Brings the cards in line with the waiting routines: new ones appear, one whose routine was approved elsewhere,
     * changed or deleted goes. The first machine awake shows them all, as with the digest: every machine has the routines
     * and their approval is synced, so a card also comes for a bot whose machine sleeps, and there is one push.
     */
    private refreshRoutineCards(): void {
        const list = loadRoutines();
        const mine = [...this.online].sort()[0] === config.machine;
        const now = new Map<string, Approval>();
        for (const r of mine ? list : []) {
            const bot = r.pending ? findBot(r.botId) : undefined;
            if (!bot) continue;
            const card = routineCard(r, bot, config.machine, bot.machine || responsibleMachine(bot, this.online) || config.machine, redact);
            if (card) now.set(card.id, card);
        }
        let moved = false;
        for (const [id, card] of this.routineCards) {
            if (now.has(id)) continue;
            this.routineCards.delete(id);
            const r = list.find((x) => x.id === card.routineId);
            // another machine shows the cards now: its card stays
            if (r?.pending && !mine) {
                moved = true;
                continue;
            }
            const result = !r ? t('routineCard.deleted') : !r.pending ? t('approval.allowed') : isDeclined(r) ? t('approval.rejected') : t('routineCard.changed');
            this.send({ type: 'approval_done', id, chatId: card.chatId, result: `${card.summary}: ${result}` });
        }
        for (const [id, card] of now) {
            const known = this.routineCards.get(id);
            this.routineCards.set(id, card);
            if (known?.detail !== card.detail) this.send({ type: 'approval', approval: card });
        }
        if (moved) this.sendBots();
    }

    /** One push for all cards not told yet; after a start with some grace, for what the other machines know. */
    private tellRoutineCards(): void {
        if (Date.now() < this.digestFrom) return;
        const cards = untold([...this.routineCards.values()]);
        if (!cards.length) return;
        const [first] = cards;
        const names = cards.map((c) => `${findBot(c.botId)?.name ?? c.botId}: ${loadRoutines().find((r) => r.id === c.routineId)?.name ?? ''}`);
        this.pushRequest({
            title: cards.length === 1 ? t('routineCard.pushOne', { name: findBot(first.botId)?.name ?? first.botId }) : t('routineCard.pushSome', { n: String(cards.length) }),
            body: cards.length === 1 ? first.summary : names.join(', '),
            url: `/?chat=${encodeURIComponent(first.chatId)}`, tag: `approval-${first.id}`,
        }, 'approval', first.chatId, () => cards.some((c) => this.routineCards.has(c.id)));
    }

    /** The user's answer to such a card: only for the routine exactly as the card showed it. */
    private answerRoutineCard(id: string, allow: boolean): void {
        this.refreshRoutineCards();
        const card = this.routineCards.get(id);
        const r = card && loadRoutines().find((x) => x.id === card.routineId);
        if (!card || !r) throw new Error(t('routineCard.gone'));
        if (allow) this.routineApproved(r.id);
        else {
            declineRoutine(r.id, approvalVersion(r));
            this.record(card.chatId, { role: 'event', text: `✗ ${card.summary} – ${t('approval.rejected')}`, ts: new Date().toISOString() }, false);
            this.sendRoutines();
            this.shareConfig();
        }
    }

    /** Approved on the card or on the routine's page: it runs from now on, the card goes, the chat keeps a line. */
    private routineApproved(id: string): void {
        if (!approveRoutine(id)) throw new Error(t('errors.routineNotFound'));
        const r = loadRoutines().find((x) => x.id === id);
        if (r) this.record(r.botId, { role: 'event', text: `✓ ${t('routineCard.title', { name: r.name })} – ${t('approval.allowed')}`, ts: new Date().toISOString() }, false);
        this.sendRoutines();
        this.shareConfig();
        this.reportWakeSchedule();
    }

    private sendSettings(cid?: string): void {
        const s = settingsForBrowser();
        this.send({ type: 'settings', settings: s.gitHook ? { ...s, gitHookUrl: hookUrl(appUrl(), s.gitHook) } : s }, cid);
    }

    /** What this machine's settings allow the app (shut down, restart, autologon). */
    private sendCapabilities(cid?: string): void {
        const power = config.power;
        this.send({
            type: 'machine_capabilities', shutdown: canShutdown(), shutdownSeconds: power.shutdown.delaySeconds,
            cancelShutdown: canShutdown() && (power.shutdown.method !== 'command' || Boolean(power.shutdown.cancelCommand)),
            autologon: canAutologon(), restart: canRestart(), userChrome: userChromeState(), chatMove: true,
        }, cid);
    }

    /** The machine settings, to the main account's browsers only: other accounts do not change this machine. */
    private sendMachineSettings(cid?: string): void {
        if (this.accountId !== ownerAccount()) return;
        const available = config.power.shutdown.available;
        void voiceStatus().then((voice) => {
            const browser = findBrowser(process.env) !== null;
            closeSetupQuestions({ node: nodeStatus().state === 'ready', voice: voice.state === 'ready' || voice.state === 'unavailable', browser: !browser || automationStatus().state === 'ready' });
            this.send({
                type: 'machine_settings', settings: machineSettings(), anthropicKey: Boolean(anthropicKey()), gitPushToken: Boolean(gitPushToken()),
                engineKeys: Object.fromEntries(KEY_ENGINES.map((e) => [e, Boolean(engineKey(e))])), shutdownMethod: available,
                voice: voice.state === 'ready' && transcriber.device ? { ...voice, device: transcriber.device } : voice,
                engineDefaults: this.engineDefaults(),
                engineEfforts: this.engineEfforts(),
                browserAutomation: automationStatus(),
                node: nodeStatus(),
                roots: config.allowedRoots.map((r) => r.replace(/\\/g, '/')),
                documents: documentsState(),
                ...(machineSettings().claudeAuth === 'both' ? { keyFallback: keyFallbackState() } : {}),
                offers: {
                    shutdown: available !== 'none', ide: availableTemplate('ide') !== null, terminal: availableTemplate('terminal') !== null, desktop: availableTemplate('desktop') !== null,
                    voice: voice.state !== 'unavailable', ideFromEnv: ideFromEnv(), browser,
                },
            }, cid);
        });
    }

    // ------------------------------------------------------------------ Other machines

    /** Configuration (without history) to all other machines, after every local change. */
    private shareConfig(): void {
        this.reportWakeSchedule();
        if (this.online.length < 2) return;
        const s = snapshot(false);
        this.peer({ kind: 'snapshot', snapshot: { ...s, bots: this.sharedBots.changed(s.bots) } });
    }

    private historySync = new HistorySync((d, to, bulk) => this.peer(d, to, bulk));

    /** The .env files kept alike on the machines (env-sync.ts): only for the owner of this machine, whose files they are. */
    private envSync = new EnvSync({
        peer: (d, to) => this.peer(d, to), online: () => this.online,
        wrote: (folder) => this.folderEnvChanged(folder), changed: () => this.sendEnvSync(),
    });
    private mayEnvSync = () => this.accountId === ownerAccount() && this.mayVault();

    private sendEnvSync(cid?: string): void {
        if (this.mayEnvSync()) this.send({ type: 'env_sync', view: this.envSync.view() }, cid);
    }

    private async envSyncTick(): Promise<void> {
        if (!this.mayEnvSync()) return;
        await this.envSync.tick();
        // both machines see a conflict; one of them says so
        const due = this.envSync.dueIssues().filter((i) => config.machine < i.machine);
        if (!due.length) return;
        const machines = [...new Set(due.map((i) => i.machine.toUpperCase()))].join(', ');
        await sendPush({ title: t('envSync.conflictTitle'), body: t('envSync.conflictBody', { n: due.length, here: config.machine.toUpperCase(), there: machines }), url: '/', tag: 'env-sync' });
    }

    private envSyncLog = (e: unknown) => console.log(`env sync: ${(e as Error).message}`);
    /** After a secret was replaced: where else on this machine the old value stands, until the user answers. */
    private envSame = new Map<string, { old: string; value: string; places: { folder: string; name: string }[] }>();

    private handleEnvSync(frame: Extract<ClientFrame, { type: 'env_sync' | 'env_sync_save' | 'env_sync_take' | 'env_sync_undo' | 'env_same_apply' }>, cid: string): void {
        if (!this.mayEnvSync()) throw new Error(t('vault.adminOnly'));
        switch (frame.type) {
            case 'env_sync':
                this.sendEnvSync(cid);
                // the first look at the page: the folders to choose from
                if (!this.envSync.view().folders.length) void this.envSync.scan().then(() => this.sendEnvSync(cid)).catch(this.envSyncLog);
                return;
            case 'env_sync_save':
                this.envSync.save({ ...(frame.mode ? { mode: frame.mode } : {}), ...(frame.peers ? { peers: frame.peers } : {}), ...(frame.off ? { off: frame.off } : {}) });
                void this.envSync.tick().catch(this.envSyncLog);
                break;
            case 'env_sync_take':
                if (!this.envSync.choose(frame.from, frame.folder, frame.name)) throw new Error(t('envSync.gone'));
                return;
            case 'env_sync_undo':
                if (!this.envSync.undo(frame.id)) throw new Error(t('envSync.gone'));
                break;
            case 'env_same_apply': {
                const same = this.envSame.get(frame.id);
                this.envSame.delete(frame.id);
                if (!same) throw new Error(t('envSync.gone'));
                for (const p of same.places) {
                    if (readFolderVars(p.folder).vars.find((v) => v.name === p.name)?.value !== same.old) continue;
                    setFolderVar(p.folder, p.name, same.value);
                    console.log(`vault: ${p.name} set in ${envFile(p.folder)} as well`);
                    this.folderEnvChanged(p.folder);
                }
                void this.envSync.tick().catch(this.envSyncLog);
                break;
            }
        }
        this.sendEnvSync();
    }

    /** List of machines awake from the relay. Newly arrived ones get the full state including history. */
    updateAgents(online: string[], fromRelay = true): void {
        const before = new Set(this.online);
        this.online = online.includes(config.machine) ? online : [...online, config.machine];
        const arrived = this.online.filter((r) => r !== config.machine && !before.has(r));
        for (const r of before) if (!this.online.includes(r)) { this.historySync.left(r); this.envSync.left(r); }
        if (arrived.length) {
            // The configuration at once; of the history only what the other machine asks for (history-sync.ts)
            for (const r of arrived) {
                // it says again whether it has a graphics card for speech recognition, after a restart maybe not
                this.voiceGpu.delete(r);
                this.peer({ kind: 'snapshot', snapshot: { ...snapshot(false), activity: loadActivity() } }, r);
                this.historySync.arrived(r);
                if (this.mayEnvSync()) void this.envSync.arrived(r).catch(this.envSyncLog);
                if (transcriber.device === 'cuda') this.peer({ kind: 'voice_gpu', ready: true }, r);
            }
        }
        // Joined by invitation: the shared web push keys come from the machines already there, encrypted only
        if (this.accountId === DEFAULT_ACCOUNT && e2eEnabled && joinPending() && this.online.some((r) => r !== config.machine && !before.has(r))) {
            this.peer({ kind: 'keys_request' });
        }
        // Jobs to machines that left are lost
        if (online.length < before.size) this.sendBots();
        this.resumeJobs(this.online.filter((r) => r !== config.machine && !before.has(r)));
        for (const botId of Object.keys(pendingTransfers())) this.checkTransfer(botId);
        for (const botId of Object.keys(pendingWork())) this.checkWork(botId);
        // Bots may have changed machines
        this.gitStatusSoon(1000);
        // Only the relay's list says who else is awake; without it every machine would claim every bot
        if (fromRelay) {
            this.claimUnplacedBots();
            this.moveTodos();
        }
    }

    private todosMoved = false;

    /** Once: the open points of the old todos.json into the tasks.md of their bots here (todos.ts migrateTodos). */
    private moveTodos(): void {
        if (this.todosMoved) return;
        this.todosMoved = true;
        try {
            if (migrateTodos()) this.sendTodos();
        } catch (e) {
            console.error(`todos: moving the old list failed: ${(e as Error).message}`);
        }
    }

    /**
     * Bots without a machine (saved before 0.2) become bots of the machine that runs them now. Only that machine
     * claims them, the sync carries the change to the others.
     */
    private claimUnplacedBots(): void {
        const bots = loadBots();
        const claimed = bots.filter((b) => !b.machine && responsibleMachine(b, this.online) === config.machine);
        if (!claimed.length) return;
        const now = new Date().toISOString();
        for (const b of claimed) Object.assign(b, { machine: config.machine, machineOnly: true, updatedAt: now });
        saveBots(bots);
        console.log(`bots: ${claimed.map((b) => b.id).join(', ')} now live on ${config.machine}`);
        this.checkPushSoon();
        this.sendBots();
        this.shareConfig();
        this.rememberPlaces(claimed.map((b) => b.id));
    }

    /** Security warning of the relay (new device, rejected duplicate sign-in): always as push. */
    warning(code: WarningCode, params: Record<string, string>): void {
        const body = code === 'new_device'
            ? t('warning.newDevice', { name: params.name ?? '?', ip: params.ip ?? '?' })
            : code === 'duplicate_agent'
                ? t(params.host ? 'warning.duplicateHost' : 'warning.duplicateAgent', { machine: (params.machine ?? '?').toUpperCase(), ip: params.ip ?? '?', host: (params.host ?? '').toUpperCase() })
                : `${code} ${JSON.stringify(params)}`;
        console.log(`warning: ${code} ${JSON.stringify(params)}`);
        void sendPush({ title: t('warning.title'), body, url: '/', tag: `warning-${Date.now()}` })
            .catch((e) => console.log(`push: ${(e as Error).message}`));
    }

    /**
     * The relay reports: this machine was just woken, via the app or (with `routines`) for due routines. Then without
     * push: the routines run at their due time via the scheduler or are caught up if the machine only came up later;
     * once all are done, it shuts down again.
     */
    pushGone(gone: NativePushSubscription[]): void {
        const n = removeSubscriptions(gone);
        if (n) console.log(`push: ${n} app device token(s) dropped (reported by the relay)`);
    }

    /**
     * Pairing link for one more device: one-time token from the relay plus, with E2E_KEY, the end-to-end key. The
     * link only goes to the asking browser and only encrypted when there is a key, which is why the backend builds
     * it and not the relay.
     */
    private async pairLink(cid: string, invite?: { token: string; expiresAt?: string }): Promise<void> {
        const key = e2eKeyForLink();
        const { url, expiresAt, e2e } = invite
            ? { url: pairingUrl(appUrl(), invite.token, key), expiresAt: invite.expiresAt ?? '', e2e: !!key }
            : await newPairingLink(this.accountId);
        this.send({ type: 'pair_link', url, expiresAt, svg: await pairingSvg(url), e2e }, cid);
    }

    /**
     * A routine's webhook was called. Checked here, not at the relay: the token's hash, the routine active and on this
     * machine, the signature; then the queue decides when it runs. A refused call is kept as a failed run.
     */
    hook(f: Extract<AgentInbound, { type: 'hook' }>): void {
        if (f.routineId === GIT_HOOK_ID) {
            this.gitHookCalled(f.hash);
            return;
        }
        const r = loadRoutines().find((x) => x.id === f.routineId);
        const bot = r && findBot(r.botId);
        if (f.woken) this.wakeRoutines.add(f.routineId);
        const done = (why: string) => {
            console.log(`webhook ${f.routineId}: ${why}`);
            if (f.woken) this.wakeRoutineDone(f.routineId);
        };
        if (!r?.hook || hookHash(r.hook.token) !== f.hash) return done('unknown address, ignored');
        if (!r.enabled) return done('routine paused, ignored');
        if (r.pending) return done('routine waits for approval, ignored');
        if (bot?.package?.market?.paused) return done('bot pauses, ignored');
        if (!bot || (bot.machine && bot.machine !== config.machine)) return done(`bot is on ${bot?.machine ?? '?'}, ignored`);
        const refused = refusal(r.hook, f.call);
        if (refused) {
            runRefused(r.id, t(refused));
            this.sendRoutines();
            this.shareConfig();
            return done(refused);
        }
        const how = this.hookQueue.add(r.id, f.call);
        console.log(`routine ${r.name}: webhook called, ${how === 'started' ? 'started' : 'waits for the current run'}`);
    }

    // ------------------------------------------------------------------ Voice assistants outside OpenFolk (remote-mcp.ts)

    /** A call the relay passed on from a voice assistant. */
    assistantCall(hash: string, call: McpCall): Promise<McpAnswer> {
        return answerCall(hash, call, {
            base: appUrl(), machine: config.machine,
            tools: (a) => assistantTools(a, this.assistantHost),
            changed: () => this.assistantsChanged(),
        });
    }

    private readonly assistantHost: AssistantToolHost = {
        lead: () => findBot(loadSettings().lead || ''),
        bots: () => loadBots(),
        online: () => this.online,
        machine: config.machine,
        machineOf: (bot) => responsibleMachine(bot, this.online),
        busy: (chatId) => { const s = this.sessions.get(chatId); return (!!s && working(s)) || this.starting.has(chatId); },
        chat: () => { const lead = findBot(loadSettings().lead || ''); return (lead && openAssistantChat(lead)) || ''; },
        ask: (message, via) => new Promise((resolve) => {
            const lead = findBot(loadSettings().lead || '');
            if (!lead) return resolve({ error: t('bots.botNotFound') });
            this.messageFromUser(this.assistantChat(lead), message, [], undefined, undefined, true, false, undefined, undefined, { name: via, onDone: (e) => resolve(e.error ? { error: e.error } : {}) });
        }),
        waiting: () => this.openCards().filter((a) => !a.deferred),
        appOnly: (a) => a.tool === ACCOUNT_PROPOSAL_TOOL || a.tool === ACCOUNT_CHANGE_TOOL || a.tool === SETTINGS_PROPOSAL_TOOL,
        // never `always` or `remember`: by voice only this one step
        answer: (id, reply) => this.answerApproval({ type: 'approval_reply', id, ...reply }),
        todos: () => loadTodos().filter((x) => !x.deferred),
        resolveTodo: (id, state, answer) => this.resolveTodo(id, state, answer),
        stop: (chatId) => this.interruptLocally(chatId),
        note: (act, via, what, chatId) => {
            const lead = findBot(loadSettings().lead || '');
            this.entry(lead ? this.assistantChat(lead) : chatId, { role: 'event', text: redact(t(`assistants.did.${act}`, { name: via, what })), ts: new Date().toISOString() });
        },
        redact,
        models: (bot) => this.modelsOf(bot),
    };

    /** What a bot is set to and what its chats ran on (model-status.ts). */
    private modelsOf(bot: Bot): BotModels {
        const lead = loadSettings().lead;
        return botModels(bot, {
            list: readJson<ModelInfo[]>('models.json', []), here: bot.machine === config.machine, subscription: accountAuth() === 'subscription',
            ...(bot.id === lead ? { always: this.assistantHost.chat() } : {}),
            session: (chatId) => this.sessions.get(chatId), busy: this.assistantHost.busy,
        });
    }

    /** The lead's chat with the assistants, made on first use. */
    private assistantChat(lead: Bot): string {
        const known = openAssistantChat(lead);
        if (known) return known;
        const chatId = assistantConversation(lead.id, t('assistants.chatTitle'));
        this.sendBots();
        this.shareConfig();
        return chatId;
    }

    private sendAssistants(cid?: string): void {
        this.send({ type: 'assistants', view: assistantsView(appUrl(), relayInfo.assistants) }, cid);
    }

    private assistantsChanged(): void {
        this.sendAssistants();
        this.shareConfig();
    }

    /**
     * The account's webhook for pushes was called (GitHub, Forgejo …): this machine pulls its bots' repos at once and
     * tells the others, as after a push from the app. Several calls in a row make one run (pullSoon).
     */
    private gitHookCalled(hash: string): void {
        const token = loadSettings().gitHook;
        if (!token || hookHash(token) !== hash) {
            console.log('webhook for pushes: unknown address, ignored');
            return;
        }
        if (!gitAutoPull()) return;
        console.log('webhook for pushes: called, pulling');
        this.pullSoon('webhook', 1000);
        if (this.online.length > 1) this.peer({ kind: 'git_pushed' });
    }

    woken(routines?: { id: string; at: string }[]): void {
        if (routines?.length) {
            console.log(`${config.machine} was woken for ${routines.length} routine(s), shuts down again afterwards`);
            for (const r of routines) {
                this.wakeRoutines.add(r.id);
                const wait = Math.max(Date.parse(r.at) + 90_000 - Date.now(), 5_000);
                setTimeout(() => this.catchUpWakeRoutine(r.id, r.at), wait);
            }
            return;
        }
        console.log(`${config.machine} was woken via the app, sending push`);
        const n = { title: t('push.awakeTitle', { machine: config.machine.toUpperCase() }), body: t('push.awakeBody'), url: '/', tag: `awake-${config.machine}` };
        void sendPush(n, 'awake').catch((e) => console.log(`push: ${(e as Error).message}`));
    }

    peerInbound(from: string, d: PeerData): void {
        try {
            switch (d.kind) {
                case 'remote_ack': this.remoteAcknowledged(d.from, d.ids); break;
                case 'snapshot': {
                    const result = merge(d.snapshot);
                    for (const old of result.botsMoved) {
                        const bot = findBot(old.id);
                        if (bot) this.movedAway(old, bot);
                    }
                    for (const { chatId, from: before } of result.chatsMoved) this.chatMovedAway(chatId, before);
                    // Bots that now live here start with the remote's state of their repos
                    const arrived = result.botsMoved.map((o) => findBot(o.id)).filter((b) => b?.machine === config.machine).map((b) => b!.id);
                    if (arrived.length) this.pullSoon('bot moved here', 5000, arrived);
                    // a move waiting for its work to be sent may have arrived with this
                    for (const botId of Object.keys(pendingWork())) this.checkWork(botId);
                    for (const id of result.botsDeleted) for (const s of this.sessionsOf(id)) this.endSession(s.key);
                    for (const chatId of result.chatsDeleted) this.endSession(chatId);
                    for (const id of result.mainCleared) this.sendHistory(id);
                    this.reloadSessions(result.knowledge);
                    for (const id of result.botsChanged) {
                        const bot = findBot(id);
                        if (!bot) continue;
                        for (const s of this.sessionsOf(id)) {
                            s.bot = bot;
                            s.reload();
                        }
                    }
                    if (result.config) {
                        this.checkPushSoon();
                        this.sendBots();
                        this.sendRoutines();
                        this.reportWakeSchedule();
                    }
                    if (result.missions) this.sendMissions();
                    if (result.pushSettings) this.send({ type: 'push_settings', settings: pushSettings() });
                    if (result.settings) this.settingsChanged();
                    if (result.pinned) this.send({ type: 'pinned', all: pinnedForBrowser() });
                    if (result.seen) this.send({ type: 'seen', state: loadSeen() });
                    if (result.personChats) this.sendPeople();
                    if (result.identity) this.publishIdentity();
                    if (result.remoteContacts) this.remote.sendContacts();
                    if (result.todos) this.sendTodos();
                    if (result.notifications) this.sendNotifications();
                    if (result.hosting) this.hostingChanged(undefined, false);
                    if (result.vault) this.vaultChanged(false);
                    if (result.assistants) {
                        this.sendAssistants();
                        this.reportWakeSchedule();
                    }
                    if (result.config || result.history.length) console.log(`sync: from ${from}${result.config ? ', configuration' : ''}${result.history.length ? `, history of ${result.history.length} chats` : ''}`);
                    break;
                }
                case 'seen': {
                    const changed = applySeen(d.state);
                    if (Object.keys(changed).length) this.send({ type: 'seen', state: changed });
                    break;
                }
                case 'history':
                    mergeChatHistory(d.chatId, d.entries);
                    break;
                case 'env_offer':
                case 'env_want':
                case 'env_values':
                    if (this.mayEnvSync()) void this.envSync.receive(from, d).catch(this.envSyncLog);
                    break;
                case 'history_offer':
                    this.historySync.offered(from, d);
                    break;
                case 'history_want':
                    this.historySync.wanted(from, d);
                    break;
                case 'history_part':
                    if (d.entries.length) mergeChatHistory(d.chatId, d.entries);
                    this.historySync.received(from, d);
                    break;
                case 'job': {
                    const bot = findBot(d.botId);
                    const unknown = failed(t('errors.botUnknownOn', { bot: d.botId, machine: config.machine }));
                    // A job of another bot (message_bot): its result goes back with job_feedback, kept until confirmed
                    if (d.turn.job) {
                        if (bot) this.runJob(bot, d.turn);
                        else this.finishJob(d.turn.job, d.botId, d.turn.chatId, unknown);
                        break;
                    }
                    if (!bot) {
                        this.peer({ kind: 'job_done', id: d.id, result: unknown }, from);
                        break;
                    }
                    this.runHere(bot, d.turn, d.reply ? (e) => this.peer({ kind: 'job_done', id: d.id, result: e }, from) : undefined);
                    break;
                }
                case 'job_done': {
                    const f = this.remoteJobs.get(d.id);
                    if (!f) {
                        // A backend before job_feedback answered a job between bots
                        const job = findJob(d.id);
                        if (job) this.deliverFeedback(d.id, job.to.botId, d.result);
                        break;
                    }
                    clearTimeout(f.timer);
                    this.remoteJobs.delete(d.id);
                    f.onDone(d.result);
                    break;
                }
                case 'job_feedback':
                    this.deliverFeedback(d.id, d.botId, d.result, d.stopped, d.chatId);
                    this.peer({ kind: 'job_ack', id: d.id }, from);
                    break;
                case 'voice_gpu':
                    if (d.ready) this.voiceGpu.add(from);
                    else this.voiceGpu.delete(from);
                    break;
                case 'voice_warmup':
                    transcriber.warmUp();
                    break;
                case 'voice_transcribe':
                    void this.transcribeFor(from, d);
                    break;
                case 'voice_text': {
                    const job = this.voiceJobs.get(d.id);
                    if (!job) break;
                    clearTimeout(job.timer);
                    this.voiceJobs.delete(d.id);
                    if (d.ok) job.resolve(d.text ?? '');
                    else job.reject(new Error(d.message ?? 'failed'));
                    break;
                }
                case 'job_ack':
                    dropResult(d.id);
                    break;
                case 'job_cancel':
                    this.interruptLocally(d.chatId);
                    break;
                case 'restart':
                    this.restartLocally(d.botId);
                    break;
                case 'restart_undo':
                    // context figures come from the machine that holds the session; here only the id goes back
                    if (!readSessionId(d.botId)) {
                        const s = this.sessions.get(d.botId);
                        if (s) s.restore(d.sessionId, 0);
                        else setSessionId(d.botId, d.sessionId);
                    }
                    break;
                case 'git_pushed':
                    this.pullSoon(`push on ${from}`, 2000);
                    break;
                case 'keys_request':
                    // Never in the clear: without end-to-end encryption the relay would see the private key
                    if (this.accountId === DEFAULT_ACCOUNT && e2eEnabled) this.peer({ kind: 'keys', vapid: vapidKeys() }, from);
                    break;
                case 'keys':
                    if (this.accountId !== DEFAULT_ACCOUNT || !e2eEnabled || !joinPending()) break;
                    console.log(adoptVapid(d.vapid) ? `join: web push keys taken over from ${from}` : 'join: web push keys set in the .env, kept');
                    joinDone();
                    break;
                case 'work_transfer': {
                    const bot = findBot(d.botId);
                    if (!bot || bot.machine !== config.machine) throw new Error(`work for ${d.botId}, which does not live here`);
                    const repos = this.workReceiver.chunk(d);
                    if (!repos) break;
                    // git in the same repo at the same time would fail on its lock: after a running pull, and none meanwhile
                    this.applyingWork.add(bot.folder);
                    (this.pullRun ?? Promise.resolve()).then(() => applyWork(bot.folder, repos)).finally(() => this.applyingWork.delete(bot.folder)).then((lines) => {
                        console.log(`work: ${bot.id} from ${from}: ${lines.join(' | ')}`);
                        this.entry(bot.id, { role: 'event', text: [t('work.arrived', { machine: from.toUpperCase() }), ...lines.map((l) => `- ${l}`)].join('\n'), ts: new Date().toISOString() });
                        this.gitStatusSoon(0);
                    }, (e: Error) => console.log(`work: ${bot.id} from ${from}: ${e.message}`));
                    break;
                }
                case 'session_transfer': {
                    if (!/^[a-z0-9-]+(~[a-z0-9]+)?$/.test(d.key) || botIdOf(d.key) !== d.botId || !underAllowedRoot(path.resolve(d.folder))) {
                        throw new Error(`invalid transfer ${d.key} (${d.folder})`);
                    }
                    // a single conversation that moved here: only this machine knows its folder
                    const guest = findConversation(d.key)?.bot;
                    if (guest && chatHomeOf(guest, d.key) === config.machine) {
                        d.folder = folderOfChat(guest, d.key);
                        if (!d.folder) throw new Error(`no folder here for ${d.key}`);
                    }
                    if (!this.transferReceiver.chunk(d)) break;
                    this.endSession(d.key);
                    setSessionId(d.key, d.sessionId);
                    console.log(`transfer: ${d.key} taken over from ${from} (session ${d.sessionId})`);
                    this.entry(d.key, { role: 'event', text: t('events.transferred', { machine: from.toUpperCase() }), ts: new Date().toISOString() });
                    break;
                }
                case 'session_moved': {
                    if (!/^[a-z0-9-]+(~[a-z0-9]+)?$/.test(d.key) || botIdOf(d.key) !== d.botId || !(['claude', ...OTHER_ENGINES] as string[]).includes(d.engine)) {
                        throw new Error(`invalid move ${d.key} (${d.engine})`);
                    }
                    this.endSession(d.key);
                    setSessionId(d.key, undefined);
                    markMovedSession(d.key, d.engine);
                    console.log(`transfer: ${d.key} moved from ${from}, the conversation is carried over (${d.engine})`);
                    this.entry(d.key, { role: 'event', text: t('events.transferredCarry', { machine: from.toUpperCase() }), ts: new Date().toISOString() });
                    break;
                }
                case 'interrupt':
                    this.interruptLocally(d.chatId);
                    break;
            }
        } catch (e) {
            console.log(`sync: error with ${d.kind} from ${from}: ${(e as Error).message}`);
        }
    }

    /**
     * Starts a job for a bot on the responsible machine: here or via the relay.
     * `onDone` comes back with the result in both cases.
     */
    private startTurn(bot: Bot, spec: Omit<TurnSpec, 'chain' | 'hop'> & Partial<Pick<TurnSpec, 'chain' | 'hop'>>, onDone?: (e: TurnResult) => void): void {
        const target = machineOfChat(bot, spec.chatId, this.online);
        const turn: TurnSpec = { chain: [], hop: 0, ...spec };
        if (target === config.machine) {
            this.runHere(bot, turn, onDone);
            return;
        }
        if (!target) {
            const error = t('errors.machineAsleep', { bot: bot.name, machine: (chatHomeOf(bot, turn.chatId) ?? bot.machine).toUpperCase() });
            this.send({ type: 'error', chatId: turn.chatId, botId: bot.id, message: error });
            onDone?.({ text: '', tools: [], attachments: [], durationMs: 0, costUsd: 0, error });
            return;
        }
        const id = randomUUID();
        if (onDone) {
            const timer = setTimeout(() => {
                this.remoteJobs.delete(id);
                onDone({ text: '', tools: [], attachments: [], durationMs: 0, costUsd: 0, error: t('errors.noAnswerFrom', { machine: target.toUpperCase() }) });
            }, (BOT_ANSWER_TIMEOUT_MIN + 5) * 60_000);
            this.remoteJobs.set(id, { onDone, timer });
        }
        this.peer({ kind: 'job', id, botId: bot.id, turn, reply: !!onDone }, target);
    }

    /**
     * Runs a job on this machine. The bot's folder is checked against this machine's ALLOWED_ROOTS every time: bots
     * arrive by sync from machines that may allow more, and a folder can have become a link since.
     */
    private runHere(bot: Bot, turn: TurnSpec, onDone?: (e: TurnResult) => void): void {
        if (bot.package) notePackageTurn(bot.id);
        bot = botOfChat(bot, turn.chatId);
        if (bot.folder && !underAllowedRoot(bot.folder)) {
            const error = t('bots.folderNotAllowed', { roots: rootsText(), folder: bot.folder });
            this.send({ type: 'error', chatId: turn.chatId, botId: bot.id, message: error });
            onDone?.({ text: '', tools: [], attachments: [], durationMs: 0, costUsd: 0, error });
            return;
        }
        // Saved on another machine, or moved here without a folder of its own here
        if (!bot.folder || !fs.existsSync(bot.folder)) {
            const error = t('errors.folderMissingHere', { bot: bot.name, machine: config.machine.toUpperCase(), folder: bot.folder });
            this.send({ type: 'error', chatId: turn.chatId, botId: bot.id, message: error });
            onDone?.({ text: '', tools: [], attachments: [], durationMs: 0, costUsd: 0, error });
            return;
        }
        // From the marketplace without access: every job ends here, also a routine's or another bot's
        const paused = bot.package?.market?.paused;
        if (paused) {
            const text = t(`market.paused.${paused}`, { name: bot.name });
            this.entry(turn.chatId, { role: 'event', text, ts: new Date().toISOString() });
            onDone?.({ text: '', tools: [], attachments: [], durationMs: 0, costUsd: 0, error: text });
            return;
        }
        // A demo account of the stores' reviewers past its turns for the day (demo-limits.ts): every turn counts, also a
        // routine's or a job of another bot, so none of them empties the owner's key. The chat says so, nothing breaks.
        if (!demoMessageAllowed()) {
            const text = t('demo.limitReached', { limit: String(demoDailyLimit()) });
            this.entry(turn.chatId, { role: 'event', text, ts: new Date().toISOString() });
            onDone?.({ text: '', tools: [], attachments: [], durationMs: 0, costUsd: 0, error: text });
            return;
        }
        // A routine with `fresh` runs in an empty session of its own, which ends with the run: the next starts empty again
        // One with a chat of its own starts that chat's session anew instead, which stays for the user's reply; while the
        // user works there it runs beside it
        const own = turn.fresh && turn.routineId && routineOfChat(bot, turn.chatId) === turn.routineId;
        const there = own ? this.sessions.get(turn.chatId) : undefined;
        const beside = !!there && (working(there) || there.waiting() > 0);
        if (own && !beside) {
            this.endSession(turn.chatId);
            setSessionId(turn.chatId, undefined);
            this.storeContext(turn.chatId, 0);
        }
        const key = turn.fresh && turn.routineId && (!own || beside) ? freshKey(bot.id, turn.routineId) : undefined;
        // a run cut off by a restart left its id behind: the next one starts empty all the same
        if (key && !this.sessions.has(key)) forgetSessionId(key);
        const finish = key ? (e: TurnResult) => { this.endFresh(key); onDone?.(e); } : onDone;
        const past = turn.entryId ? readHistory(turn.chatId) : [];
        const note = turn.entryId ? [movedNote(past, turn.entryId), droppedNote(past, turn.entryId), routineNote(past, turn.entryId, loadRoutines().filter((r) => r.chat === turn.chatId))].filter(Boolean).join('\n\n') : '';
        if (note) turn = { ...turn, content: typeof turn.content === 'string' ? `${note}\n\n${turn.content}` : [{ type: 'text', text: note }, ...turn.content] };
        const go = () => {
            this.starting.delete(turn.chatId);
            this.noteSignIn(bot, turn.chatId);
            this.noteCodexSignIn(bot, turn.chatId);
            this.session(bot, turn.chatId, key).send(newTurn({ ...turn, onDone: finish }));
        };
        // The bot works on what is upstream (a support bot of a setup with its own rule, freshen); meanwhile the chat
        // counts as busy, so a second job does not take it for free (mainBusy)
        const pull = this.freshenBeforeTurn(bot, turn.chatId);
        if (pull) {
            this.starting.add(turn.chatId);
            void pull.then(go, go);
        } else go();
    }

    // ------------------------------------------------------------------ Browser

    /** Called when a browser connects. */
    greet(cid: string): void {
        // Not watching until it says so: the shared list's connections of other accounts (others.js) never send
        // presence, and a page that does sends it to every machine awake
        this.clients.set(cid, { visible: false, at: Date.now() });
        this.pictures.set(cid, noPictures());
        this.sendBots(cid);
        this.sendRoutines(cid);
        this.sendMissions(cid);
        this.sendSettings(cid);
        this.send({ type: 'push_settings', settings: pushSettings() }, cid);
        this.send({ type: 'pinned', all: pinnedForBrowser() }, cid);
        this.send({ type: 'seen', state: loadSeen(), all: true }, cid);
        this.sendPeople(cid);
        this.remote.sendContacts(cid);
        this.sendJobs(cid);
        if (this.claudeAccount) this.send({ type: 'account', ...this.claudeAccount }, cid);
        for (const k of this.otherAccounts.values()) this.send({ type: 'account', ...k }, cid);
        this.sendCapabilities(cid);
        this.sendMachineSettings(cid);
        this.sendAutologon(cid);
        this.send({ type: 'package_telemetry_state', consent: packageConsent(), send: PACKAGE_SEND, events: pendingPackageEvents() }, cid);
        const models = readJson<ModelInfo[]>('models.json', []);
        if (models.length) this.send({ type: 'models', models }, cid);
        if (this.usageClaude) this.send({ type: 'usage', usage: this.usageClaude }, cid);
        if (this.usageCodex) this.send({ type: 'usage', usage: this.usageCodex, engine: 'codex' }, cid);
        this.send({ type: 'git_status', status: this.gitStatus }, cid);
        this.gitStatusSoon(1000);
        this.sendBackendStatus(cid);
        this.sendSetupStatus(cid);
        this.sendVault(cid);
        this.sendTodos(cid);
        this.sendPersonAsks(cid);
        this.sendNotifications(cid);
        this.sendHosting(cid);
        try {
            this.send({ type: 'push_key', publicKey: publicKey(), channels: pushChannels() }, cid);
        } catch (e) {
            console.log(`push: no key (${(e as Error).message})`);
        }
    }

    /** Settings changed (here or on another machine): to all browsers; a new language or explain mode reaches the sessions' system prompt. */
    private settingsChanged(): void {
        this.sendSettings();
        // the lead of all bots is part of the bots' place in the team map
        this.orgChanged();
        this.missions.profileChanged();
        const prompt = promptSettings();
        if (prompt === this.sessionPrompt) return;
        this.sessionPrompt = prompt;
        for (const s of this.sessions.values()) s.reload();
    }

    /** State of the automatic sign-in to a browser; PowerShell query at most once per minute. */
    private sendAutologon(cid: string): void {
        if (!canAutologon()) return;
        const cached = this.autologonCache;
        const state = cached && Date.now() - cached.time < 60_000
            ? Promise.resolve(cached.state)
            : autologon().then((s) => { this.autologonCache = { state: s, time: Date.now() }; return s; });
        state.then(
            (s) => this.send({ type: 'machine_autologon_status', ok: true, ...s }, cid),
            (e) => console.log(`autologon: ${(e as Error).message}`),
        );
    }

    leave(cid: string): void {
        this.clients.delete(cid);
        this.pictures.delete(cid);
        for (const [key, v] of this.browserViews) if (key.startsWith(`${cid}\n`)) v.view.close();
        this.watcher.close(cid);
        this.codexWatcher.close(cid);
    }

    /** Determine the open repos of this machine's bots and send them to all browsers on a change; without browsers only at the next connect. */
    private checkGitStatus(): void {
        if (this.gitRun) {
            this.gitAgain = true;
            return;
        }
        if (!this.clients.size) return;
        // at most one run per GIT_STATUS_GAP_MS: a request meanwhile waits for the rest of the gap
        const wait = this.gitLast + GIT_STATUS_GAP_MS - Date.now();
        if (wait > 0) {
            if (!this.gitTimer) this.gitTimerIn(wait);
            return;
        }
        const full = this.gitFull;
        const touched = takeTouched();
        if (!full && !touched.size) return;
        this.gitFull = false;
        const run = full ? this.gitOverview.all([...loadBots().filter((b) => responsibleMachine(b, this.online) === config.machine), ...guestBots(loadBots())]) : this.gitOverview.some(touched);
        this.gitRun = run.then((status) => {
            const json = JSON.stringify(status);
            if (json === this.gitStatusJson) return;
            this.gitStatus = status;
            this.gitStatusJson = json;
            this.send({ type: 'git_status', status });
        }, (e: Error) => {
            this.gitFull = true;
            console.log(`git: ${e.message}`);
        }).finally(() => {
            this.gitRun = null;
            this.gitLast = Date.now();
            if (!this.gitAgain) return;
            this.gitAgain = false;
            this.checkGitStatus();
        });
    }

    private pullRun: Promise<void> | null = null;
    private pullAgain = false;
    private pullTimer: NodeJS.Timeout | null = null;
    private lastPull = 0;
    private lastTick = Date.now();

    /** Bots of the planned run; null = all. Planning again widens it, it never narrows a run already planned. */
    private pullPlanned: { reason: string; only: string[] | null } | null = null;

    private pullSoon(reason: string, ms: number, only?: string[]): void {
        const before = this.pullPlanned;
        this.pullPlanned = {
            reason: before ? `${before.reason}, ${reason}` : reason,
            only: (before && !before.only) || !only ? null : [...new Set([...(before?.only ?? []), ...only])],
        };
        if (this.pullTimer) clearTimeout(this.pullTimer);
        this.pullTimer = setTimeout(() => {
            const p = this.pullPlanned!;
            this.pullTimer = null;
            this.pullPlanned = null;
            this.pullBotRepos(p.reason, p.only ?? undefined);
        }, ms);
        this.pullTimer.unref();
    }

    /**
     * Bring the repos of this machine's bots (or of `only`) up to date with their remotes, see fastForward(). Repos a
     * working bot sits in stay as they are: files changing under a running job would confuse it. One run at a time; a
     * request meanwhile repeats the run for all bots afterwards.
     */
    private pullBotRepos(reason: string, only?: string[]): void {
        if (!gitAutoPull()) return;
        if (this.pullRun) {
            this.pullAgain = true;
            return;
        }
        // A bot of an agent package moves to a newer version only through its update check (package-update.ts), which
        // shows what changes and keeps files that would act on their own out; a pull would skip both
        const bots = [...loadBots().filter((b) => responsibleMachine(b, this.online) === config.machine), ...guestBots(loadBots())].filter((b) => !b.package && (!only || only.includes(b.id)));
        if (!bots.length) return;
        const busy = [...this.sessions.values()].filter(working).map((s) => s.bot.folder).concat([...this.applyingWork]);
        if (!only) this.lastPull = Date.now();
        // the quarter-hourly round leaves a repo a turn fetched in the last minutes; a push, the webhook, a wake or the
        // start fetch every one
        this.pullRun = pullRepos(bots, (root) => busy.some((f) => overlaps(f, root)), reason === 'interval' ? ROUND_FETCH_AGE_MS : 0).then((results) => {
            for (const r of results) {
                const o = r.outcome;
                this.noticeStuckRepo(r.root, r.name, o, bots);
                if (('pulled' in o && !o.pulled) || ('skipped' in o && o.skipped === 'no_upstream')) continue;
                console.log(`git (${reason}): ${pullText(r.name, o)}`);
            }
            // fetching changes the "behind" counts even where nothing was pulled
            if (results.length) this.gitStatusSoon(0);
        }, (e: Error) => console.log(`git (${reason}): ${e.message}`)).finally(() => {
            this.pullRun = null;
            if (!this.pullAgain) return;
            this.pullAgain = false;
            this.pullBotRepos(reason);
        });
    }

    /**
     * A repo the fast-forward has to leave (own commits beside new ones upstream, or open changes on the files they
     * touch) waits for a decision: one notice in the status tab, with the bot whose folder it is, when it gets stuck;
     * again only after it was current once more (wish of the user, 2026-12-07). The app offers to have the bot bring it
     * up to date. No push: nothing breaks while it waits. Kept per machine, so a restart does not repeat it.
     */
    private noticeStuckRepo(root: string, name: string, o: PullOutcome, bots: Bot[]): void {
        const stuck = 'skipped' in o && (o.skipped === 'diverged' || o.skipped === 'local_changes') ? { skipped: o.skipped, behind: o.behind } : null;
        const known = readMachineJson<Record<string, string>>(GIT_NOTICES, {});
        const key = path.resolve(root).toLowerCase();
        // an error (offline, no access) says nothing about the repo: leave the state as it was
        if ('error' in o || ('skipped' in o && o.skipped === 'no_upstream')) return;
        if (!stuck) {
            if (!(key in known)) return;
            delete known[key];
            writeMachineJson(GIT_NOTICES, known);
            return;
        }
        if (known[key] === stuck.skipped) return;
        known[key] = stuck.skipped;
        writeMachineJson(GIT_NOTICES, known);
        const bot = bots.find((b) => overlaps(b.folder, root));
        if (!bot) return;
        addNotification({
            kind: 'git', title: t('git.stuckTitle', { repo: name, bot: bot.name }), body: t(`git.stuck.${stuck.skipped}`, { n: stuck.behind }),
            url: `/?chat=${encodeURIComponent(bot.id)}`, chatId: bot.id, botId: bot.id, repo: root.replace(/\\/g, '/'),
        });
        this.sendNotifications();
    }

    /** When a bot's repo was last brought up to date before a turn, and the pulls running for that. */
    private turnPulls = new Map<string, number>();
    private turnPulling = new Map<string, Promise<void>>();

    /**
     * Before a bot's turn its repo is fetched and fast-forwarded (wish of the user, 2026-12-07), so it works on what is
     * upstream: at most every TURN_PULL_EVERY_MS, with a short fetch, and not while any session works in an overlapping
     * folder (its own included: files must not change under a running job). A support bot of a setup keeps its own
     * rule (freshen). Returns the pull to wait for, or null; a turn arriving meanwhile waits for the same one.
     */
    private freshenBeforeTurn(bot: Bot, chatId: string): Promise<void> | null {
        const setup = freshen(bot, (text) => console.log(text));
        if (setup) return setup;
        if (bot.package || !gitAutoPull()) return null;
        const running = this.turnPulling.get(bot.id);
        if (running) return running;
        if (Date.now() - (this.turnPulls.get(bot.id) ?? 0) < TURN_PULL_EVERY_MS) return null;
        const busy = [...this.sessions.values()].filter(working).map((s) => s.bot.folder).concat([...this.applyingWork]);
        if (busy.some((f) => overlaps(f, bot.folder))) return null;
        this.turnPulls.set(bot.id, Date.now());
        const p = fastForward(bot.folder, TURN_FETCH_MS).then((o) => {
            if (!('pulled' in o) || !o.pulled) return;
            const text = pullText(path.basename(bot.folder.replace(/[\\/]+$/, '')), o);
            console.log(`git (turn of ${bot.id}): ${text}`);
            // the chat says so: the bot's answer may rest on what just came in
            this.entry(chatId, { role: 'event', text, ts: new Date().toISOString() });
            this.gitStatusSoon(0);
        }, (e: Error) => console.log(`git (turn of ${bot.id}): ${e.message}`)).finally(() => this.turnPulling.delete(bot.id));
        this.turnPulling.set(bot.id, p);
        return p;
    }

    /** Several triggers shortly after each other (commits, a new connection) result in one query, of every repo. */
    private gitStatusSoon(ms: number): void {
        this.gitFull = true;
        this.gitTimerIn(ms);
    }

    private gitTimerIn(ms: number): void {
        if (this.gitTimer) clearTimeout(this.gitTimer);
        this.gitTimer = setTimeout(() => {
            this.gitTimer = null;
            this.checkGitStatus();
        }, ms);
        this.gitTimer.unref();
    }

    private someoneWatching(): boolean {
        for (const c of this.clients.values()) if (c.visible) return true;
        return false;
    }

    /** A bot of this account works, an approval is open or an app watches. */
    inUse(): boolean {
        return this.busy() || this.someoneWatching();
    }

    private sendNotifications(cid?: string): void {
        this.send({ type: 'notifications', list: loadNotifications() }, cid);
    }

    /** Push for an answer: not while someone is watching, and not for muted chats. */
    private push(n: PushMessage, kind: PushKind, chatId: string): void {
        if (isMuted(chatId)) return;
        const a = attention(this.clients.values());
        if (a.others) return;
        void sendPush(n, kind, { desk: a.desk }).catch((e) => console.log(`push: ${(e as Error).message}`));
    }

    /**
     * Push for a request (approval, hand-over), also for muted chats and while someone watches. While a desktop is in
     * use a phone gets it later, unless `pending` says it was answered or a device opened the chat meanwhile.
     */
    private pushRequest(n: PushMessage, kind: 'approval' | 'handover', chatId: string, pending: () => boolean = () => true): void {
        const since = new Date().toISOString();
        const due = () => pending() && !seenSince(chatId, since);
        void sendPush(n, kind, { desk: attention(this.clients.values()).desk, due }).catch((e) => console.log(`push: ${(e as Error).message}`));
    }

    handle(frame: ClientFrame, cid: string): void {
        // Unknown types reach the default branch below; malformed known ones stop here
        const checked = checkClientFrame(frame);
        if (!checked.ok && !checked.unknown) {
            console.log(`frame rejected: ${checked.problem}`);
            this.send({ type: 'error', request: checked.type, message: t('errors.invalidFrame', { machine: config.machine, request: checked.type, problem: checked.problem }) }, cid);
            return;
        }
        if (this.accountId === DEFAULT_ACCOUNT) noteDeviceSeen();
        // The machine itself and its logins belong to its owner: another account may not shut it down, sign its
        // engines in elsewhere or look at the VS Code sessions under its home folder
        if (this.accountId !== ownerAccount() && MAIN_ONLY.has(frame.type)) {
            this.send({ type: 'error', request: frame.type, message: t('errors.mainOnly', { machine: config.machine.toUpperCase() }) }, cid);
            return;
        }
        // An admin took the right away; the bots' tools and missions ask for themselves. Looking for an update changes nothing
        if (BOT_MANAGING.has(frame.type) && !(frame.type === 'package_update' && frame.dryRun) && !mayManageBots(this.accountId)) {
            this.send({ type: 'error', request: frame.type, message: t('bots.notAllowed') }, cid);
            return;
        }
        try {
            switch (frame.type) {
                case 'ping':
                    this.send({ type: 'pong' }, cid);
                    break;
                case 'careers_get':
                    this.send({ type: 'careers', levels: levels() }, cid);
                    break;
                case 'recap_get':
                    this.send({ type: 'recap', recap: recapOf(frame.period) }, cid);
                    break;
                case 'job_stats':
                    this.send({ type: 'job_stats', days: frame.days, counts: jobStats(frame.days) }, cid);
                    break;
                case 'usage_refresh':
                    this.refreshPlanUsage(cid);
                    break;
                case 'claude_signins':
                    this.sendSignIns(cid);
                    break;
                case 'claude_signins_save':
                    this.saveSignIns(frame.change);
                    break;
                case 'mcp_servers':
                    this.mcpServersFrame(frame, cid);
                    break;
                case 'codex_signins':
                    this.sendCodexSignIns(cid);
                    break;
                case 'codex_signins_save':
                    this.saveCodexSignIns(frame.change);
                    break;
                case 'presence': {
                    const was = this.someoneWatching();
                    this.clients.set(cid, { visible: frame.visible, desktop: frame.desktop, active: frame.active, at: Date.now() });
                    const pictures = this.pictures.get(cid);
                    if (pictures) pictures.keeps = frame.pictures === true;
                    // the first look after a while: the open changes as they are now (nothing ran while nobody looked)
                    if (!was && frame.visible) this.gitStatusSoon(0);
                    break;
                }
                case 'machine_shutdown': {
                    const cancel = Boolean(frame.cancel);
                    const restart = !cancel && Boolean(frame.restart);
                    const what = restart ? 'restart' : 'shutdown';
                    shutdown(cancel, frame.inSeconds, false, undefined, restart).then(
                        ({ at }) => {
                            console.log(cancel ? 'shutdown: cancelled' : `${what}: planned for ${at}`);
                            // to all browsers, so every device sees the countdown
                            this.send({ type: 'machine_shutdown_result', cancel, ok: true, at, restart });
                        },
                        (e) => {
                            const message = e instanceof Error ? e.message : String(e);
                            console.log(`${what}: error: ${message}`);
                            this.send({ type: 'machine_shutdown_result', cancel, ok: false, message, restart }, cid);
                        },
                    );
                    break;
                }
                case 'machine_autologon': {
                    const on = frame.on;
                    autologon(on).then(
                        (s) => {
                            if (on !== undefined) console.log(`autologon: ${s.on ? 'on' : 'off'}`);
                            this.autologonCache = { state: s, time: Date.now() };
                            this.send({ type: 'machine_autologon_status', ok: true, ...s });
                        },
                        (e) => {
                            const message = e instanceof Error ? e.message : String(e);
                            console.log(`autologon: error: ${message}`);
                            this.send({ type: 'machine_autologon_status', ok: false, message }, cid);
                        },
                    );
                    break;
                }
                case 'bots':
                    this.sendBots(cid);
                    break;
                case 'bot_save': {
                    const old = frame.bot.id ? findBot(frame.bot.id) : undefined;
                    // A bot of an admin's setup is changed by the admin, through the setup
                    if (old?.managed) throw new Error(t('setup.managedBot', { name: old.name }));
                    // The package a bot came from is the installer's and the update check's to write
                    const bot = saveBot({ ...frame.bot, package: undefined });
                    this.botSaved(old, bot);
                    if (!old && frame.setup) this.startSetup(bot);
                    break;
                }
                case 'bot_duplicate': {
                    const from = findBot(frame.botId);
                    if (!from) throw new Error(t('bots.botNotFound'));
                    if (from.managed) throw new Error(t('setup.managedBot', { name: from.name }));
                    const bot = duplicateBot(from, frame.name);
                    copyRoutines(from.id, bot.id);
                    this.botSaved(undefined, bot);
                    this.sendRoutines();
                    this.send({ type: 'bot_duplicated', botId: from.id, id: bot.id }, cid);
                    break;
                }
                case 'bot_move': {
                    // The bot comes here, into its place under this machine's folder for bots
                    const { botId, dryRun, chatId } = frame;
                    const answer = (r: Omit<Extract<AgentFrame, { type: 'bot_moved' }>, 'type' | 'botId' | 'dryRun'>) =>
                        this.send({ type: 'bot_moved', botId, ...(dryRun ? { dryRun } : {}), ...r }, cid);
                    const moving = findBot(botId);
                    if (!moving) throw new Error(t('bots.botNotFound'));
                    if (!moving.place) { answer({ ok: false, message: t('folders.noPlace') }); break; }
                    (dryRun ? planMove(moving.place) : prepareMove(moving.place)).then((r) => {
                        if (!dryRun) {
                            const old = findBot(botId);
                            if (!old) throw new Error(t('bots.botNotFound'));
                            console.log(`move: ${botId} here into ${r.folder} (${r.action})`);
                            this.botSaved(old, saveBot({ ...old, folder: r.folder, machine: config.machine }), chatId);
                        }
                        answer({ ok: true, ...r });
                    }).catch((e: Error) => answer({ ok: false, message: e.message, ...refusalOf(e) }));
                    break;
                }
                case 'chat_move': {
                    const { chatId, dryRun, leave } = frame;
                    const answer = (r: Omit<Extract<AgentFrame, { type: 'chat_moved' }>, 'type' | 'chatId' | 'dryRun'>) =>
                        this.send({ type: 'chat_moved', chatId, ...(dryRun ? { dryRun } : {}), ...r }, cid);
                    this.moveChatHere(chatId, dryRun === true, leave === true).then((r) => answer({ ok: true, ...r }), (e: Error) => answer({ ok: false, message: e.message, ...refusalOf(e) }));
                    break;
                }
                case 'folder_check': {
                    const asked = frame.folder;
                    inspectFolder(asked).then(
                        (r) => this.send({ type: 'folder_checked', asked, ok: true, ...r }, cid),
                        (e: Error) => this.send({ type: 'folder_checked', asked, ok: false, message: e.message, ...refusalOf(e) }, cid),
                    );
                    break;
                }
                case 'folder_repos': {
                    const asked = frame.folder;
                    reposIn(asked).then(
                        (repos) => this.send({ type: 'folder_repos_listed', asked, ok: true, repos }, cid),
                        (e: Error) => this.send({ type: 'folder_repos_listed', asked, ok: false, message: e.message }, cid),
                    );
                    break;
                }
                case 'folder_clone': {
                    const { url } = frame;
                    // An address may carry a token (https://user:token@host/…); the log gets it without
                    const shown = url.replace(/\/\/[^@/]*@/, '//…@');
                    cloneRepository(url, frame.folder).then(inspectFolder).then(
                        ({ folder, push }) => {
                            console.log(`clone: ${shown} into ${folder}`);
                            this.send({ type: 'folder_cloned', url, ok: true, folder, ...(push === false ? { push } : {}) }, cid);
                        },
                        (e: Error) => {
                            console.log(`clone: ${shown} failed: ${e.message}`);
                            this.send({ type: 'folder_cloned', url, ok: false, message: e.message, ...refusalOf(e), ...(needsCredentials(e.message) ? { credentials: true as const } : {}) }, cid);
                        },
                    );
                    break;
                }
                case 'package_preview':
                    void this.packagePreview(frame, cid);
                    break;
                case 'package_install':
                    void this.packageInstall(frame.install, cid);
                    break;
                case 'catalog': {
                    const skills = this.mayVault() ? { skills: skillOffers() } : {};
                    loadCatalog(frame.refresh === true).then(
                        (c) => this.send({ type: 'catalog_listed', ok: true, source: c.source, entries: c.entries, ...skills }, cid),
                        (e) => this.send({ type: 'catalog_listed', ok: false, ...(catalogUrl() ? { source: catalogUrl() } : {}), message: (e as Error).message, ...skills }, cid),
                    );
                    break;
                }
                case 'skill_offer':
                    try {
                        if (!this.mayVault()) throw new Error(t('skillOffers.adminOnly'));
                        // a session reads its skills as it starts: the open ones start anew, each after its running job
                        void skillOfferAction(frame.id, frame.action, () => this.send({ type: 'skill_offers', offers: skillOffers() }))
                            .then((changed) => { if (changed) for (const s of this.sessions.values()) s.reload(); });
                    } catch (e) {
                        this.send({ type: 'error', request: frame.type, message: (e as Error).message }, cid);
                    }
                    break;
                case 'market':
                    void this.sendMarket(frame.refresh === true, cid);
                    break;
                case 'market_redeem':
                    redeemCode(frame.code).then(
                        async (group) => {
                            this.send({ type: 'market_redeemed', ok: true, group }, cid);
                            await this.sendMarket(true, cid);
                        },
                        (e: Error) => this.send({ type: 'market_redeemed', ok: false, message: e.message }, cid),
                    );
                    break;
                case 'market_checkout':
                    checkoutUrl(frame.agent, frame.locale).then(
                        (url) => this.send({ type: 'market_checkout_ready', agent: frame.agent, ok: true, url }, cid),
                        (e: Error) => this.send({ type: 'market_checkout_ready', agent: frame.agent, ok: false, message: e.message }, cid),
                    );
                    break;
                case 'market_preview':
                    void this.marketPreview(frame.agent, cid);
                    break;
                case 'workshop':
                    void this.sendWorkshop(cid);
                    break;
                case 'workshop_test':
                    void this.workshopTest(frame.agent, cid);
                    break;
                case 'workshop_decide':
                    decideWorkshop(frame.agent, frame.decision, { fingerprint: frame.fingerprint, note: frame.note }).then(
                        () => {
                            console.log(`workshop: ${frame.agent}: ${frame.decision}`);
                            return this.sendWorkshop(cid);
                        },
                        (e: Error) => this.sendWorkshop(cid, e.message),
                    );
                    break;
                case 'package_cancel':
                    this.packages.delete(frame.stagingId);
                    dropStaging(frame.stagingId);
                    break;
                case 'package_export':
                    void this.packageExport(frame, cid);
                    break;
                case 'package_update':
                    void this.packageUpdate(frame, cid);
                    break;
                case 'package_telemetry':
                    if (frame.consent !== undefined) {
                        if (!this.mayVault()) throw new Error(t('package.adminOnly'));
                        setPackageConsent(frame.consent);
                    }
                    this.send({ type: 'package_telemetry_state', consent: packageConsent(), send: PACKAGE_SEND, events: pendingPackageEvents() }, cid);
                    break;
                case 'folder_propose': {
                    const { url } = frame;
                    proposeFolder(url).then(
                        (r) => this.send({ type: 'folder_proposed', url, ok: true, ...r }, cid),
                        (e: Error) => this.send({ type: 'folder_proposed', url, ok: false, message: e.message }, cid),
                    );
                    break;
                }
                case 'folder_list': {
                    const asked = frame.folder;
                    try {
                        this.send({ type: 'folder_listed', asked, ok: true, ...listFolder(asked) }, cid);
                    } catch (e) {
                        this.send({ type: 'folder_listed', asked, ok: false, message: (e as Error).message }, cid);
                    }
                    break;
                }
                case 'folder_create': {
                    const { name } = frame;
                    try {
                        const folder = createFolder(name, frame.parent, frame.nextFree);
                        console.log(`folder: created ${folder}`);
                        this.send({ type: 'folder_created', name, ok: true, folder }, cid);
                    } catch (e) {
                        this.send({ type: 'folder_created', name, ok: false, message: (e as Error).message, ...refusalOf(e) }, cid);
                    }
                    break;
                }
                case 'bot_suggest': {
                    const { what } = frame.request;
                    // a group's picture says so in the answer, so the web app puts it into the group's editor
                    const group = frame.request.group ? { group: true } : {};
                    const begin = Date.now();
                    const duration = () => `${((Date.now() - begin) / 1000).toFixed(1)} s`;
                    suggest(frame.request).then(
                        (result) => {
                            console.log(`suggestion ${what}: done after ${duration()} (${Math.round(JSON.stringify(result).length / 1024)} KB)`);
                            this.send({ type: 'bot_suggestion', what, result, ...group }, cid);
                        },
                        (e) => {
                            const message = e instanceof Error ? e.message : String(e);
                            console.log(`suggestion ${what}: error after ${duration()}: ${message}`);
                            this.send({ type: 'bot_suggestion', what, error: message, ...group }, cid);
                        },
                    );
                    break;
                }
                case 'bot_delete': {
                    const { botId } = frame;
                    const managed = findBot(botId);
                    if (managed?.managed) throw new Error(t('setup.managedBot', { name: managed.name }));
                    const deleteRest = () => this.removeBot(botId);
                    if (!frame.deleteFolder) {
                        for (const s of this.sessionsOf(botId)) this.endSession(s.key);
                        deleteRest();
                        break;
                    }
                    // With its folder: checked once more now; refused, the bot stays as it is
                    void checkFolderDeletion(botId).then((check) => {
                        if (!check.ok) throw new Error(check.message);
                        for (const s of this.sessionsOf(botId)) this.endSession(s.key);
                        return deleteBotFolder(botId);
                    }).then((folder) => {
                        console.log(`delete: ${botId} with its folder ${folder}`);
                        deleteRest();
                        this.send({ type: 'folder_deleted', botId, folder }, cid);
                    }, (e: Error) => this.send({ type: 'error', request: 'bot_delete', message: e.message }, cid));
                    break;
                }
                case 'folder_delete_check': {
                    const { botId } = frame;
                    void checkFolderDeletion(botId).then((r) => this.send({ type: 'folder_delete_checked', botId, ...r }, cid));
                    break;
                }
                case 'group_save':
                    saveGroup(frame.group);
                    this.sendBots();
                    this.shareConfig();
                    break;
                case 'mute':
                    if (isPerson(frame.chatId)) {
                        setPersonFlag(personOf(frame.chatId), 'muted', frame.on);
                        this.sendPeople();
                    } else {
                        setMuted(frame.chatId, frame.on);
                        this.sendBots();
                    }
                    this.shareConfig();
                    break;
                case 'push_settings':
                    this.send({ type: 'push_settings', settings: savePushSettings(frame.kinds ?? {}) });
                    this.shareConfig();
                    break;
                case 'language':
                    saveLanguage(frame.language);
                    console.log(`settings: language ${frame.language}`);
                    this.settingsChanged();
                    this.shareConfig();
                    break;
                case 'settings_save': {
                    const fields = Object.keys(frame.settings);
                    if (fields.length) saveSettings(frame.settings);
                    const keys = frame.apiKeys ? saveApiKeys(frame.apiKeys) : false;
                    if (!fields.length && !keys) break;
                    console.log(`settings: ${[...fields, ...(keys ? ['API keys'] : [])].join(', ')}`);
                    this.settingsChanged();
                    this.shareConfig();
                    if (fields.includes('gitAutoPull') && gitAutoPull()) this.pullBotRepos('settings');
                    break;
                }
                case 'assistants':
                    this.sendAssistants(cid);
                    break;
                case 'assistant_connector':
                    if (isDemoAccount()) throw new Error(t('assistants.demo'));
                    switchConnector(frame.on);
                    console.log(`settings: connector for voice assistants ${frame.on ? 'on' : 'off'}`);
                    this.assistantsChanged();
                    break;
                case 'assistant_remove':
                    removeAssistant(frame.id);
                    this.assistantsChanged();
                    break;
                case 'assistant_approvals':
                    setMayApprove(frame.id, frame.on);
                    this.assistantsChanged();
                    break;
                case 'assistant_request': {
                    const asks = requestAsks(frame.id);
                    this.send({ type: 'assistant_request', id: frame.id, ...(asks ? { asks } : {}) }, cid);
                    break;
                }
                case 'assistant_decide': {
                    const url = decideRequest(frame.id, frame.allow, connectorUrl(appUrl()) ?? '');
                    this.send({ type: 'assistant_decided', id: frame.id, ...(url ? { url } : {}) }, cid);
                    break;
                }
                case 'git_hook':
                    // "create" again is a new address: the old one stops working
                    saveGitHook(frame.action === 'create' ? newHookToken() : '');
                    console.log(`settings: webhook for pushes ${frame.action === 'create' ? 'made' : 'removed'}`);
                    this.settingsChanged();
                    this.shareConfig();
                    break;
                case 'account_folders':
                    this.send({ type: 'account_folders', account: frame.account, folders: accountFolders(frame.account) }, cid);
                    break;
                case 'account_folders_save': {
                    // answered with what is stored either way, so the app never shows a choice that was refused
                    try {
                        saveAccountFolders(frame.account, frame.folders);
                        console.log(`account ${frame.account}: ${frame.folders ? `limited to ${frame.folders.length} folder(s)` : 'every allowed folder'} on this machine`);
                    } catch (e) {
                        this.send({ type: 'error', request: frame.type, message: (e as Error).message }, cid);
                    }
                    this.send({ type: 'account_folders', account: frame.account, folders: accountFolders(frame.account) });
                    break;
                }
                case 'machine_settings_save': {
                    // The folder for bots: inside the allowed folders, created if missing, stored as an absolute path
                    if (frame.settings.botFolder) {
                        const wanted = path.resolve(frame.settings.botFolder);
                        if (!underAllowedRoot(wanted)) {
                            this.send({ type: 'error', request: frame.type, message: t('bots.folderNotAllowed', { roots: config.allowedRoots.join(', '), folder: wanted }) }, cid);
                            this.sendMachineSettings(cid);
                            break;
                        }
                        fs.mkdirSync(wanted, { recursive: true });
                        frame.settings.botFolder = wanted.replace(/\\/g, '/');
                    }
                    // The folder for the knowledge of all bots: an existing one inside the allowed folders (a repo of the user's)
                    if (frame.settings.knowledgeFolder) {
                        const wanted = path.resolve(frame.settings.knowledgeFolder);
                        const there = fs.statSync(wanted, { throwIfNoEntry: false })?.isDirectory();
                        if (!there || !underAllowedRoot(wanted)) {
                            const message = there ? t('bots.folderNotAllowed', { roots: config.allowedRoots.join(', '), folder: wanted }) : t('knowledge.folderGone', { folder: wanted });
                            this.send({ type: 'error', request: frame.type, message }, cid);
                            this.sendMachineSettings(cid);
                            break;
                        }
                        frame.settings.knowledgeFolder = wanted.replace(/\\/g, '/');
                    }
                    // The documents folder: there, and holding documents only (documents.ts)
                    if (frame.settings.documentsFolder) {
                        const problem = documentsProblem(frame.settings.documentsFolder);
                        if (problem) {
                            this.send({ type: 'error', request: frame.type, message: problem }, cid);
                            this.sendMachineSettings(cid);
                            break;
                        }
                        frame.settings.documentsFolder = path.resolve(frame.settings.documentsFolder.trim()).replace(/\\/g, '/');
                    }
                    // The user's own endpoint: a usable address; the key stored for one server never goes to another
                    if (frame.settings.endpointUrl !== undefined) {
                        const wanted = cleanEndpointUrl(frame.settings.endpointUrl);
                        if (!wanted && frame.settings.endpointUrl.trim()) {
                            this.send({ type: 'error', request: frame.type, message: t('endpoint.badUrl') }, cid);
                            this.sendMachineSettings(cid);
                            break;
                        }
                        frame.settings.endpointUrl = wanted;
                        if (engineKey('endpoint') && !frame.engineKeys?.endpoint && !sameServer(wanted, machineSettings().endpointUrl)) {
                            frame.engineKeys = { ...frame.engineKeys, endpoint: '' };
                        }
                    }
                    // A new Anthropic key is asked about first; the frame comes back here once Anthropic answered
                    if (frame.anthropicKey && !this.keysChecked.has(frame)) {
                        void checkAnthropicKey(frame.anthropicKey).then((result) => {
                            if (result === 'invalid' || result === 'forbidden') {
                                console.log(`machine settings: Anthropic refused the key (${result}), not stored`);
                                this.send({ type: 'error', request: frame.type, message: t(`settings.anthropicKey.${result}`) }, cid);
                                this.sendMachineSettings(cid);
                                return;
                            }
                            if (result === 'unknown') console.log('machine settings: the Anthropic key could not be checked, stored anyway');
                            this.keysChecked.add(frame);
                            this.handle(frame, cid);
                        });
                        break;
                    }
                    // A new Langdock key the same way: Langdock lists its models only for a key it takes
                    if (frame.engineKeys?.langdock && !this.langdockChecked.has(frame)) {
                        void fetchLangdockModels(frame.engineKeys.langdock).then(() => 'ok', (e: Error) => (e instanceof LangdockKeyError ? 'refused' : 'unknown')).then((result) => {
                            if (result === 'refused') {
                                console.log('machine settings: Langdock refused the key, not stored');
                                this.send({ type: 'error', request: frame.type, message: t('langdock.keyRefused') }, cid);
                                this.sendMachineSettings(cid);
                                return;
                            }
                            if (result === 'unknown') console.log('machine settings: the Langdock key could not be checked, stored anyway');
                            this.langdockChecked.add(frame);
                            this.handle(frame, cid);
                        });
                        break;
                    }
                    if (frame.anthropicKey !== undefined) saveAnthropicKey(frame.anthropicKey);
                    if (frame.gitPushToken !== undefined) saveGitPushToken(frame.gitPushToken);
                    const engineKeys = KEY_ENGINES.filter((e) => frame.engineKeys?.[e] !== undefined);
                    for (const e of engineKeys) saveEngineKey(e, frame.engineKeys?.[e] ?? '');
                    const before = machineSettings();
                    const wanted = { ...before, ...frame.settings };
                    const keyless = [
                        ...(wanted.claudeAuth !== 'subscription' && !anthropicKey() ? ['claude' as const] : []),
                        ...KEY_ENGINES.filter((e) => wanted.engineAuth[e] === 'apikey' && !engineKey(e)),
                    ][0];
                    if (keyless) {
                        this.send({ type: 'error', request: frame.type, message: t('settings.engineKeyMissing', { engine: ENGINE_NAMES[keyless] }) }, cid);
                        this.sendMachineSettings(cid);
                        break;
                    }
                    const after = saveMachineSettings(frame.settings);
                    if (after.claudeAuth !== 'both') resetKeyFallback();
                    const changed = (Object.keys(after) as (keyof typeof after)[]).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]));
                    const secrets = [
                        ...(frame.anthropicKey !== undefined ? ['Anthropic key'] : []), ...(frame.gitPushToken !== undefined ? ['git token'] : []),
                        ...engineKeys.map((e) => `${ENGINE_NAMES[e]} key`),
                    ];
                    console.log(`machine settings: ${[...changed, ...secrets].join(', ') || 'unchanged'}`);
                    // The speech model loads with these values: the next voice message starts it anew
                    if (changed.includes('voiceModel') || changed.includes('voiceDevice')) transcriber.stop();
                    if (changed.includes('voiceDevice')) transcriber.forgetDevice();
                    // sessions keep the browser address they started with until their next start
                    if (changed.includes('botBrowser') && !after.botBrowser) for (const v of this.browserViews.values()) v.view.close('browser');
                    if (changed.includes('botBrowserHidden') || changed.includes('botBrowserShared')) this.restartBrowsers();
                    // Kept loaded: load it now; no longer kept: the idle limit applies from here on
                    if (changed.includes('voicePreload')) {
                        if (after.voicePreload) transcriber.preload();
                        else transcriber.idleLater();
                    }
                    // Sessions pick up a new sign-in on their next turn; which engines are ready shows after a new query
                    const signIn = changed.includes('claudeAuth') || changed.includes('claudeKeyBudgetUsd') || changed.includes('claudeKeyBudgetMonthUsd') || changed.includes('engineAuth') || changed.includes('endpointUrl') || changed.includes('endpointModels') || frame.anthropicKey !== undefined || engineKeys.length > 0;
                    if (signIn || changed.includes('claudeAiConnectors')) for (const s of this.sessions.values()) s.reload();
                    if (signIn || changed.includes('disabledEngines')) this.refreshModels();
                    // The places of the bots here are relative to the folder for bots
                    if (changed.includes('botFolder')) this.rememberPlaces();
                    // The knowledge of all bots moves to its new place; every session sees it from its next start
                    if (changed.includes('knowledgeFolder')) {
                        const moved = moveAllKnowledge(allKnowledgeFolder(before.knowledgeFolder), allKnowledgeFolder());
                        console.log(`knowledge: knowledge of all bots now in ${allKnowledgeFolder() || 'the data folder'} (${moved} facts came over)`);
                        this.knowledgeChanged([{ scope: 'all', key: '' }]);
                    }
                    // Prompt and variable of the bots with a right to the documents name the folder: they start anew on their next turn
                    if (changed.includes('documentsFolder')) for (const s of this.sessions.values()) if (s.bot.documents) s.reload();
                    // The sessions get the git credentials through their environment, which a running one took at its start:
                    // each starts anew on its next turn, otherwise its pushes would fail until a restart of the backend.
                    // Whether pushing works now shows in "Open changes"
                    if (changed.includes('gitPushUser') || changed.includes('gitPushHost') || frame.gitPushToken !== undefined) {
                        applyGitPush();
                        if (!signIn) for (const s of this.sessions.values()) s.reload();
                        this.checkPushSoon(0);
                    }
                    this.sendMachineSettings();
                    this.sendCapabilities();
                    this.sendBackendStatus();
                    break;
                }
                case 'favorite':
                    if (isPerson(frame.chatId)) {
                        setPersonFlag(personOf(frame.chatId), 'favorite', frame.on);
                        this.sendPeople();
                    } else {
                        setFavorite(frame.chatId, frame.on);
                        this.sendBots();
                    }
                    this.shareConfig();
                    break;
                case 'people':
                    this.sendPeople(cid);
                    break;
                case 'contacts':
                    this.remote.sendContacts(cid);
                    break;
                case 'contact_add': {
                    // an address, or a contact link with the fingerprint in its fragment; the answer is "contact_added"
                    const link = parseContactLink(frame.address, true);
                    void this.remote.add(link?.address ?? frame.address, frame.fingerprint ?? link?.fingerprint, cid);
                    break;
                }
                case 'contact_reply':
                    // before the contact goes, so its chat never drops out of the list in between
                    if (frame.action === 'remove' && findContact(frame.address)) {
                        keepPersonChat(findContact(frame.address)!.address);
                        this.sendPeople();
                    }
                    this.remote.reply(frame.address, frame.action);
                    break;
                case 'contact_policy':
                    this.remote.setPolicy(frame.policy);
                    break;
                case 'person_chat_delete':
                    this.emptyPersonChat(frame.account);
                    this.shareConfig();
                    break;
                case 'person_block':
                    // on another relay: a state of the contact
                    if (frame.account.includes('@')) {
                        this.remote.reply(frame.account, frame.on ? 'block' : 'unblock');
                        break;
                    }
                    setPersonFlag(frame.account, 'blocked', frame.on);
                    this.sendPeople();
                    this.shareConfig();
                    break;
                case 'report': {
                    // The error goes to the report's page, which stays open with what the user typed
                    const { chatId, entryId } = frame;
                    this.report(chatId, entryId, frame.reason, frame.note?.trim() ?? '').then(
                        (admins) => this.send({ type: 'report_sent', chatId, entryId, admins }, cid),
                        (e: Error) => this.send({ type: 'error', request: 'report', message: e.message }, cid),
                    );
                    break;
                }
                case 'group_delete':
                    deleteGroup(frame.groupId);
                    dropLateQuestions((a) => a.chatId === `g:${frame.groupId}`);
                    deleteHistory(`g:${frame.groupId}`);
                    this.sendBots();
                    this.shareConfig();
                    break;
                case 'category_save':
                    saveCategory(frame.category, frame.chatId);
                    this.sendBots();
                    this.shareConfig();
                    break;
                case 'category_delete':
                    deleteCategory(frame.categoryId);
                    dropPersonCategory(frame.categoryId);
                    this.sendPeople();
                    this.sendBots();
                    this.shareConfig();
                    break;
                case 'category_assign':
                    if (isPerson(frame.chatId)) {
                        if (frame.categoryId && !loadCategories().some((c) => c.id === frame.categoryId)) throw new Error(t('bots.categoryNotFound'));
                        setPersonCategory(personOf(frame.chatId), frame.categoryId);
                        this.sendPeople();
                    } else setCategory(frame.chatId, frame.categoryId);
                    this.sendBots();
                    this.shareConfig();
                    break;
                case 'category_order':
                    orderCategories(frame.ids);
                    this.sendBots();
                    this.shareConfig();
                    break;
                case 'history':
                    this.send({ type: 'history', chatId: frame.chatId, entries: withoutToolOutput(readVisible(frame.chatId, frame.limit)), live: this.live(frame.chatId), ...this.suggestionOf(frame.chatId) }, cid);
                    break;
                case 'tool_output':
                    this.send({ ...frame, result: toolOutput(frame.chatId, frame.entryId, frame.toolId) }, cid);
                    break;
                case 'send': {
                    const uploads = frame.attachments ?? [];
                    // A person reads the message, no bot: voice messages go at once, each side transcribes its copy after
                    if (isPerson(frame.chatId)) {
                        this.messageToPerson(frame.chatId, frame.text, uploads, frame.replyTo);
                        break;
                    }
                    // Sent again by the app after a dropped connection: stored once, the copy only answered
                    if (frame.cid && this.knownMessage(frame.chatId, frame.cid)) break;
                    if (uploads.some((u) => u.type.startsWith('audio/'))) {
                        // Voice message: first turn it into text locally, then continue like a text message
                        void this.voiceMessage(frame.chatId, frame.text, uploads, frame.replyTo, frame.spoken === true, frame.later === true, frame.cid).catch((e: Error) => {
                            this.send({ type: 'error', chatId: frame.chatId, message: e.message });
                        });
                    } else {
                        this.messageFromUser(frame.chatId, frame.text, uploads, undefined, frame.replyTo, frame.spoken === true, frame.later === true, frame.cid, frame.tab);
                    }
                    break;
                }
                case 'voice_warmup': {
                    // the machine that will transcribe loads its model: a graphics card of the account, else this one
                    const gpu = this.voiceElsewhere();
                    if (gpu) this.peer({ kind: 'voice_warmup' }, gpu);
                    else transcriber.warmUp();
                    break;
                }
                case 'transcribe':
                    void this.dictation(frame.id, frame.chatId, frame.audio, cid);
                    break;
                case 'browser_automation_setup':
                    // every step to all browsers; sessions started afterwards get the tools
                    void setupAutomation(() => this.sendMachineSettings());
                    break;
                case 'node_setup':
                    void setupNode(() => this.sendMachineSettings());
                    break;
                case 'voice_setup':
                    // Every step to all browsers; once ready, the model loads as after a start
                    void setupVoice((s) => {
                        this.sendMachineSettings();
                        if (s.state === 'ready') transcriber.preload();
                    }, loadSettings().language);
                    break;
                case 'interrupt':
                    this.interruptLocally(frame.chatId);
                    this.peer({ kind: 'interrupt', chatId: frame.chatId });
                    break;
                case 'task_stop':
                    // The app sends it to the machine that reported the tasks; the session of that chat holds them
                    void this.sessions.get(frame.chatId)?.stopTasks(frame.taskIds);
                    break;
                case 'job_stop':
                    this.stopJob(frame.id, frame.cancel === true);
                    break;
                case 'restart': {
                    const bot = findBot(frame.botId);
                    if (!bot) break;
                    // Key of the session: the conversation, otherwise the main chat (peer 'restart' carries it in botId)
                    const key = frame.chatId?.startsWith(`${bot.id}~`) ? frame.chatId : bot.id;
                    const previous = readSessionId(key);
                    if (previous) {
                        const context = contextOf(readJson<Record<string, ContextEntry>>('context.json', {})[key]);
                        this.cleared.set(key, { sessionId: previous, tokens: context.tokens, max: context.max });
                    }
                    this.restartLocally(key);
                    this.peer({ kind: 'restart', botId: key });
                    // in the chat, not as a toast over the composer (wish of the user, 2026-12-05): the app offers "Undo"
                    // with it while nothing came after it
                    this.entry(key, { role: 'event', text: t(previous ? 'events.contextCleared' : 'events.newSession'), ts: new Date().toISOString(), ...(previous ? { undo: 'restart' as const } : {}) });
                    this.sendBots();
                    break;
                }
                case 'restart_undo': {
                    const bot = findBot(frame.botId);
                    if (!bot) break;
                    const key = frame.chatId?.startsWith(`${bot.id}~`) ? frame.chatId : bot.id;
                    const old = this.cleared.get(key);
                    this.cleared.delete(key);
                    if (!old || !this.restoreLocally(key, old)) {
                        this.send({ type: 'error', message: t('session.undoTooLate') }, cid);
                        break;
                    }
                    this.peer({ kind: 'restart_undo', botId: key, sessionId: old.sessionId });
                    this.entry(key, { role: 'event', text: t('events.sessionRestored'), ts: new Date().toISOString() });
                    this.sendBots();
                    break;
                }
                case 'talk_start': {
                    const chatId = this.startTalk(frame.botId);
                    this.send({ type: 'talk_started', botId: frame.botId, chatId }, cid);
                    break;
                }
                case 'talk_end':
                    this.endTalk(frame.chatId);
                    break;
                case 'conversation_new': {
                    const chatId = createConversation(frame.botId, frame.id);
                    this.sendBots();
                    // the app opens it with this answer: before sharing it with the other machines, not after
                    this.send({ type: 'conversation_created', chatId }, cid);
                    this.shareConfig();
                    break;
                }
                case 'main_to_conversation': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    this.mainToConversation(bot);
                    break;
                }
                case 'search':
                    this.send({
                        type: 'search_result', text: frame.text, chatId: frame.chatId, since: frame.since, files: frame.files,
                        hits: searchHistory(frame.text, frame.chatId ? 500 : 50, frame.chatId, { since: frame.since, files: frame.files }),
                    }, cid);
                    break;
                case 'queue_to_conversation': {
                    if (isGroup(frame.chatId)) throw new Error(t('errors.groupNoMove'));
                    const bot = findBot(botIdOf(frame.chatId));
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const turn = this.sessions.get(isConversation(frame.chatId) ? frame.chatId : bot.id)?.fromQueue(frame.entryId);
                    if (!turn) throw new Error(t('errors.notQueued'));
                    // New conversation with the text as title; the job starts there right away, in parallel to the running one
                    const to = createConversation(bot.id);
                    stayWith(bot, frame.chatId, to);
                    this.nameConversation(to, turn.text);
                    const old = markMoved(frame.chatId, frame.entryId, to);
                    this.send({ type: 'moved', chatId: frame.chatId, entryId: frame.entryId, to });
                    const { id: entryId } = this.record(to, {
                        role: 'user', text: turn.text, ts: new Date().toISOString(), from: 'me', voice: old?.voice, attachments: old?.attachments,
                    }, true);
                    this.session(bot, to).send(newTurn({ chatId: to, from: 'me', text: turn.text, content: turn.content, entryId }));
                    break;
                }
                case 'queue_fold': {
                    const bot = isGroup(frame.chatId) ? null : findBot(botIdOf(frame.chatId));
                    const s = bot ? this.sessions.get(isConversation(frame.chatId) ? frame.chatId : bot.id) : undefined;
                    if (!s?.stillWaits(frame.entryId)) throw new Error(t('errors.notQueued'));
                    if (!s.foldQueued(frame.entryId)) throw new Error(t('errors.notFoldable'));
                    break;
                }
                case 'queue_delete': {
                    // In groups the same job may wait with several members; take it out everywhere
                    let found = false;
                    for (const s of this.sessions.values()) if (s.fromQueue(frame.entryId)) found = true;
                    // Group jobs go to all machines; whoever does not have the message stays silent
                    if (!found && isGroup(frame.chatId)) break;
                    // No longer queued and never started (discarded, backend restarted): delete anyway
                    if (!found && readEntry(frame.chatId, frame.entryId)?.readAt) {
                        throw new Error(t('errors.notQueued'));
                    }
                    markDeleted(frame.chatId, frame.entryId, new Date().toISOString());
                    this.send({ type: 'deleted', chatId: frame.chatId, entryId: frame.entryId });
                    break;
                }
                case 'seen': {
                    // Only changes go on: to all browsers (also the reporting device, does no harm) and the other machines
                    const changed = applySeen(frame.state);
                    if (Object.keys(changed).length) {
                        this.send({ type: 'seen', state: changed });
                        if (this.online.length > 1) this.peer({ kind: 'seen', state: changed });
                    }
                    // A person chat opened here: the other side's ticks turn green (read receipt, as in WhatsApp)
                    for (const [chatId, s] of Object.entries(changed)) if (isPerson(chatId) && s.until && !s.unread) this.readPersonChat(chatId, s.until);
                    break;
                }
                case 'message_delete':
                    this.deleteMessage(frame.chatId, frame.entryId);
                    break;
                case 'like':
                    this.like(frame.chatId, frame.entryId, frame.on);
                    break;
                case 'person_ask_answer':
                    this.answerAsk(frame.chatId, frame.entryId, frame.option, frame.botId ?? '');
                    break;
                case 'person_ask_result':
                    this.releaseAskResult(frame.chatId, frame.entryId, frame.send);
                    break;
                case 'second_opinion':
                    this.secondOpinion(frame.chatId, frame.entryId, frame.model);
                    break;
                case 'pin': {
                    const entries = pin(frame.chatId, frame.entry, frame.on);
                    this.send({ type: 'pinned', chatId: frame.chatId, entries });
                    this.shareConfig();
                    break;
                }
                case 'conversation_rename':
                    renameConversation(frame.chatId, frame.title);
                    this.sendBots();
                    this.shareConfig();
                    break;
                case 'model': {
                    if (isGroup(frame.chatId)) throw new Error(t('errors.groupOwnModel'));
                    const old = loadBots().find((b) => b.id === botIdOf(frame.chatId));
                    const before = old ? engineOf(old.conversations?.find((c) => `${old.id}~${c.id}` === frame.chatId)?.model ?? old.model) : undefined;
                    let bot: Bot;
                    try {
                        this.checkInPlan(String(frame.model ?? ''));
                        bot = setModel(frame.chatId, String(frame.model ?? ''));
                    } catch (e) {
                        // Named, so the app puts the old model back in the picker (#103)
                        this.send({ type: 'error', request: 'model', chatId: frame.chatId, message: (e as Error).message }, cid);
                        break;
                    }
                    // Conversations without their own model follow the bot; the others keep theirs
                    for (const s of this.sessionsOf(bot.id)) {
                        s.bot = bot;
                        void s.switchModel().catch((e: Error) => console.log(`model ${s.key}: ${e.message}`));
                    }
                    const engine = engineOf(String(frame.model ?? ''));
                    const change = before && before !== engine ? t('events.engineChange', { engine: ENGINE_NAMES[engine] }) : '';
                    this.entry(frame.chatId, { role: 'event', text: t('events.model', { model: modelFullName(frame.model, readJson<ModelInfo[]>('models.json', [])), change }), ts: new Date().toISOString() });
                    this.sendBots();
                    this.shareConfig();
                    break;
                }
                case 'tab_order': {
                    const bot = setTabOrder(frame.botId, frame.ids);
                    for (const s of this.sessionsOf(bot.id)) s.bot = bot;
                    this.sendBots();
                    this.shareConfig();
                    break;
                }
                case 'thrifty_mode': {
                    if (isGroup(frame.chatId) || isPerson(frame.chatId)) throw new Error(t('errors.planBotsOnly'));
                    const bot = setThrifty(frame.chatId, frame.on);
                    for (const s of this.sessionsOf(bot.id)) {
                        s.bot = bot;
                        // its rules reach the bot with the next message (thriftyNote); the effort follows at once
                        if (s.key === frame.chatId) void s.applyEffort().catch((e: Error) => console.log(`thrifty ${s.key}: ${e.message}`));
                    }
                    this.entry(frame.chatId, { role: 'event', text: t(frame.on ? 'events.thriftyOn' : 'events.thriftyOff'), ts: new Date().toISOString() });
                    this.sendBots();
                    this.shareConfig();
                    break;
                }
                case 'handover': {
                    if (isGroup(frame.chatId) || isPerson(frame.chatId)) throw new Error(t('errors.planBotsOnly'));
                    const bot = findBot(botIdOf(frame.chatId));
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    this.handover(bot, frame.chatId);
                    break;
                }
                case 'chat_effort': {
                    if (isGroup(frame.chatId) || isPerson(frame.chatId)) throw new Error(t('errors.planBotsOnly'));
                    const bot = setEffort(frame.chatId, frame.effort);
                    for (const s of this.sessionsOf(bot.id)) {
                        s.bot = bot;
                        if (s.key === frame.chatId) void s.applyEffort().catch((e: Error) => console.log(`effort ${s.key}: ${e.message}`));
                    }
                    this.entry(frame.chatId, { role: 'event', text: frame.effort ? t('events.effortSet', { effort: frame.effort }) : t('events.effortOwn'), ts: new Date().toISOString() });
                    this.sendBots();
                    this.shareConfig();
                    break;
                }
                case 'rewind_files': {
                    if (isGroup(frame.chatId) || isPerson(frame.chatId)) throw new Error(t('errors.planBotsOnly'));
                    const bot = findBot(botIdOf(frame.chatId));
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const e = readEntry(frame.chatId, frame.entryId);
                    if (!e || e.role !== 'user') throw new Error(t('rewind.notFound'));
                    const { chatId, entryId, dryRun } = frame;
                    void this.session(bot, chatId).rewind(turnUuid(chatId, entryId), dryRun).then((result) => {
                        if (!dryRun && result.canRewind) {
                            this.entry(chatId, { role: 'event', text: t('events.filesRewound', { n: String(result.files?.length ?? 0) }), ts: new Date().toISOString() });
                        }
                        this.send({ type: 'rewind_result', chatId, entryId, dryRun, result }, cid);
                    });
                    break;
                }
                case 'context_detail':
                case 'mcp_toggle':
                case 'mcp_reconnect': {
                    const s = this.sessions.get(frame.chatId);
                    const { chatId } = frame;
                    void (async () => {
                        try {
                            if (frame.type === 'mcp_toggle') {
                                if (!s) throw new Error(t('context.noProcess'));
                                await s.toggleMcp(frame.server, frame.on);
                            } else if (frame.type === 'mcp_reconnect') {
                                if (!s) throw new Error(t('context.noProcess'));
                                await s.reconnectMcp(frame.server);
                            }
                            const detail = s ? await s.contextDetail() : null;
                            this.send({ type: 'context_detail', chatId, ...(detail ? { detail } : {}) }, cid);
                        } catch (e) {
                            const detail = await s?.contextDetail().catch(() => null);
                            this.send({ type: 'context_detail', chatId, ...(detail ? { detail } : {}), error: (e as Error).message }, cid);
                        }
                    })();
                    break;
                }
                case 'plan_mode': {
                    if (isGroup(frame.chatId) || isPerson(frame.chatId)) throw new Error(t('errors.planBotsOnly'));
                    const bot = setPlan(frame.chatId, frame.on);
                    for (const s of this.sessionsOf(bot.id)) {
                        s.bot = bot;
                        if (s.key === frame.chatId) void s.applyPlanMode().catch((e: Error) => console.log(`plan ${s.key}: ${e.message}`));
                    }
                    this.entry(frame.chatId, { role: 'event', text: t(frame.on ? 'events.planOn' : 'events.planOff'), ts: new Date().toISOString() });
                    this.sendBots();
                    this.shareConfig();
                    break;
                }
                case 'conversation_delete':
                    this.interruptLocally(frame.chatId);
                    this.endSession(frame.chatId);
                    removeConversation(frame.chatId);
                    dropLateQuestions((a) => a.chatId === frame.chatId);
                    deleteHistory(frame.chatId);
                    this.sendBots();
                    this.shareConfig();
                    break;
                case 'conversation_archive':
                    // archived nothing keeps running; restored, the session starts again with the next job
                    if (frame.on) {
                        this.interruptLocally(frame.chatId);
                        this.endSession(frame.chatId);
                    }
                    archiveConversation(frame.chatId, frame.on);
                    this.sendBots();
                    this.shareConfig();
                    break;
                case 'vscode_sessions': {
                    // Without a bot: every folder of the machine
                    const bot = frame.botId ? findBot(frame.botId) : null;
                    if (frame.botId && !bot) throw new Error(t('bots.botNotFound'));
                    const ids = botSessionIds();
                    const others = loadBots().map((b) => b.folder);
                    const claude = bot ? listVscodeSessions(bot.folder, ids, others) : listMachineSessions(ids);
                    withCodex(claude, ids, bot ? (cwd) => inBotFolder(cwd, bot.folder, others) : undefined).then(
                        (sessions) => this.send({ type: 'vscode_sessions', ...(bot ? { botId: bot.id } : {}), sessions }, cid),
                        (e) => this.send({ type: 'error', request: 'vscode_sessions', message: t('errors.vscodeSessions', { error: (e as Error).message }) }, cid),
                    );
                    break;
                }
                case 'backend_restart':
                    requestRestart(t('restart.fromApp'), frame.now === true);
                    console.log(`restart: requested from the app${frame.now ? ', at once' : ''}`);
                    this.sendBackendStatus();
                    break;
                case 'commands': {
                    const bot = this.botHere(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    // a running session also knows the MCP servers' prompts; otherwise a short start of the CLI. Another
                    // engine's commands come only from its running session (ACP announces them there, #92): none before
                    const running = this.sessionsOf(bot.id).map((s) => s.commands()).find((c) => c !== null);
                    const claude = engineOf(bot.model) === 'claude';
                    (running ?? (claude ? folderCommands(bot.folder) : Promise.resolve([]))).then(
                        (list) => this.send({ type: 'commands', botId: bot.id, commands: chatCommands(list) }, cid),
                        (e) => this.send({ type: 'error', request: 'commands', message: (e as Error).message }, cid),
                    );
                    break;
                }
                case 'git_changes': {
                    const bot = this.botHere(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    listChanges(bot.folder, !!bot.branches).then(
                        (repos) => this.send({ type: 'git_changes', botId: bot.id, repos }, cid),
                        (e) => this.send({ type: 'error', request: 'git_changes', message: t('errors.openChanges', { error: (e as Error).message }) }, cid),
                    );
                    // No overview run from here: the app asks for the list because an overview run showed a change, so
                    // one more run would only answer that again, and while a bot works the two kept starting each other
                    // (measured 2026-12-21); the next run triggered by the bot's tools or the round follows anyway
                    break;
                }
                case 'git_commit': {
                    const bot = this.botHere(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const repoPath = frame.path;
                    commitAndPush(bot.folder, repoPath, String(frame.message ?? ''))
                        .then((message) => ({ ok: true, message }), (e: Error) => ({ ok: false, message: e.message }))
                        .then(async (result) => {
                            console.log(`git: ${result.message}`);
                            if (result.ok && this.online.length > 1) this.peer({ kind: 'git_pushed' });
                            this.send({ type: 'git_commit', botId: bot.id, path: repoPath, ...result }, cid);
                            this.send({ type: 'git_changes', botId: bot.id, repos: await listChanges(bot.folder, !!bot.branches) }, cid);
                            this.gitStatusSoon(0);
                        })
                        .catch((e: Error) => this.send({ type: 'error', request: 'git_changes', message: t('errors.openChanges', { error: e.message }) }, cid));
                    break;
                }
                case 'work_take': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    if (!underAllowedRoot(path.resolve(frame.folder))) throw new Error(t('bots.folderNotAllowed', { roots: rootsText(), folder: frame.folder }));
                    if (frame.machine === config.machine) break;
                    scheduleWork(bot.id, { machine: frame.machine, folder: frame.folder, since: Date.now() });
                    this.checkWork(bot.id);
                    break;
                }
                case 'git_pull': {
                    const bot = this.botHere(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const repoPath = frame.path;
                    pullRepo(bot.folder, repoPath)
                        .catch((e: Error) => ({ ok: false, message: e.message }))
                        .then(async (result) => {
                            console.log(`git: ${result.message}`);
                            this.send({ type: 'git_pull', botId: bot.id, path: repoPath, ...result }, cid);
                            this.send({ type: 'git_changes', botId: bot.id, repos: await listChanges(bot.folder, !!bot.branches) }, cid);
                            this.gitStatusSoon(0);
                        })
                        .catch((e: Error) => this.send({ type: 'error', request: 'git_changes', message: t('errors.openChanges', { error: e.message }) }, cid));
                    break;
                }
                case 'git_show': {
                    const bot = this.botHere(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const { path: repoPath, commit, file } = frame;
                    showCommit(bot.folder, repoPath, commit, file)
                        .then((r) => ('diff' in r ? { ...r, diff: redact(r.diff) } : r), (e: Error) => ({ error: redact(e.message) }))
                        .then((r) => this.send({ type: 'git_show', botId: bot.id, path: repoPath, commit, ...(file === undefined ? {} : { file }), ...r }, cid));
                    break;
                }
                case 'git_branch': {
                    const bot = this.botHere(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const { path: repoPath, action } = frame;
                    // a branch switch changes the files under every bot working in the folder: not while one does
                    const busy = [...this.sessions.values()].filter(working).find((s) => overlaps(s.bot.folder, bot.folder));
                    const run = !bot.branches ? Promise.reject(new Error(t('git.branch.off', { name: bot.name })))
                        : busy ? Promise.reject(new Error(t('git.branch.busy', { name: busy.bot.name })))
                            : branchAction(bot.folder, repoPath, action, frame.name ?? '');
                    run.catch((e: Error) => ({ ok: false, message: e.message }))
                        .then(async (result) => {
                            console.log(`git: ${result.message}`);
                            if (result.ok && (action === 'merge' || action === 'discard') && this.online.length > 1) this.peer({ kind: 'git_pushed' });
                            this.send({ type: 'git_branch', botId: bot.id, path: repoPath, action, ...result }, cid);
                            this.send({ type: 'git_changes', botId: bot.id, repos: await listChanges(bot.folder, true) }, cid);
                            this.gitStatusSoon(0);
                        })
                        .catch((e: Error) => this.send({ type: 'error', request: 'git_changes', message: t('errors.openChanges', { error: e.message }) }, cid));
                    break;
                }
                case 'terminal_run':
                    this.terminalRun(frame, cid);
                    break;
                case 'browser_view_open':
                    void this.browserViewOpen(frame, cid);
                    break;
                case 'browser_show':
                    void this.browserShow(frame, cid);
                    break;
                case 'dashboard_open':
                    this.dashboardOpen(frame, cid);
                    break;
                case 'browser_open_file':
                    void this.browserOpenFile(frame, cid);
                    break;
                case 'browser_view_input':
                case 'browser_view_ack': {
                    const open = this.browserViews.get(`${cid}\n${frame.id}`);
                    if (!open) break;
                    open.idle.refresh();
                    // never logged: what the user types here is often a password
                    if (frame.type === 'browser_view_ack') open.view.ack(frame.seq);
                    // the button "Website": the folder's website in the current tab
                    else if (frame.input.kind === 'nav' && frame.input.action === 'home') { if (open.home) open.view.input({ kind: 'goto', url: open.home }); }
                    else open.view.input(frame.input);
                    break;
                }
                case 'browser_view_close':
                    this.browserViews.get(`${cid}\n${frame.id}`)?.view.close();
                    break;
                case 'terminal_stop':
                    this.terminals.get(`${cid}\n${frame.id}`)?.stop();
                    break;
                case 'vscode_open': {
                    const bot = frame.botId ? findBot(frame.botId) : null;
                    if (frame.botId && !bot) throw new Error(t('bots.botNotFound'));
                    try {
                        if (frame.engine === 'codex') {
                            void this.codexWatcher.openFor(cid, frame.sessionId, MAX_ENTRIES)
                                .catch((e: Error) => this.send({ type: 'error', request: 'vscode_open', message: e.message }, cid));
                            break;
                        }
                        // From the machine-wide list the session's own folder says where the transcript is
                        const folder = bot ? sessionFolderOf(bot, frame.folder) : frame.folder;
                        if (!folder) throw new Error(t('vscode.folderMissing'));
                        this.watcher.openFor(cid, transcriptPath(folder, frame.sessionId), frame.sessionId);
                    } catch (e) {
                        this.send({ type: 'error', request: 'vscode_open', message: (e as Error).message }, cid);
                    }
                    break;
                }
                case 'vscode_close':
                    this.watcher.close(cid, frame.sessionId);
                    this.codexWatcher.close(cid, frame.sessionId);
                    break;
                case 'vscode_adopt': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const adopt = frame.engine === 'codex' ? this.adoptCodex(bot, frame.sessionId, frame.folder, cid) : this.adoptVscode(bot, frame.sessionId, frame.folder, cid);
                    void adopt.catch((e: Error) => {
                        this.send({ type: 'error', request: 'vscode_adopt', message: t('errors.adoptFailed', { error: e.message }) }, cid);
                    });
                    break;
                }
                case 'vscode_show': {
                    const chatId = frame.chatId;
                    void this.handOver(chatId, frame.target ?? 'ide').then(
                        (message) => this.send({ type: 'vscode_shown', chatId, ok: true, message }, cid),
                        (e: Error) => this.send({ type: 'vscode_shown', chatId, ok: false, message: e.message }, cid),
                    );
                    break;
                }
                case 'approval_reply':
                    this.answerApproval(frame);
                    break;
                case 'missions':
                case 'mission_open':
                case 'mission_propose':
                case 'mission_save':
                case 'mission_control':
                case 'mission_approval_reply':
                case 'mission_task_save':
                case 'mission_delete':
                    this.handleMission(frame, cid);
                    break;
                case 'routines':
                    this.sendRoutines(cid);
                    break;
                case 'routine_save':
                    if (!findBot(frame.routine.botId)) throw new Error(t('bots.botNotFound'));
                    saveRoutine(frame.routine);
                    this.sendRoutines();
                    this.shareConfig();
                    break;
                case 'routine_delete':
                    this.hookQueue.drop(frame.id);
                    deleteRoutine(frame.id);
                    this.sendRoutines();
                    this.shareConfig();
                    break;
                case 'model_hint_off':
                    if (frame.routineId) {
                        routineHintOff(frame.routineId, frame.model);
                        this.sendRoutines();
                    } else {
                        botHintOff(frame.botId, frame.model);
                        this.sendBots();
                    }
                    this.shareConfig();
                    break;
                case 'engine_default_model': {
                    // the engines' settings of this machine belong to its owner's account
                    if (this.accountId !== ownerAccount() || !this.mayVault()) throw new Error(t('vault.adminOnly'));
                    if (frame.engine === 'claude') this.checkInPlan(frame.model);
                    if (frame.engine === 'claude') setClaudeSettingsModel(frame.model);
                    else setCodexConfigModel(codexHome(), frame.model);
                    console.log(`engines: default model of ${frame.engine} set to ${frame.model || 'its built-in one'}`);
                    this.checkDefaultModel();
                    this.sendMachineSettings(cid);
                    break;
                }
                case 'engine_default_effort': {
                    if (this.accountId !== ownerAccount() || !this.mayVault()) throw new Error(t('vault.adminOnly'));
                    if (frame.engine === 'claude') setClaudeSettingsEffort(frame.effort);
                    else setCodexConfigEffort(codexHome(), frame.effort);
                    console.log(`engines: default effort of ${frame.engine} set to ${frame.effort || 'the model’s own'}`);
                    // a running session read the settings at its start: those without a chat's own effort start anew
                    for (const s of this.sessions.values()) if (s.engine === frame.engine && !s.effort) s.reload();
                    if (frame.engine === 'claude') this.checkEfforts();
                    else this.refreshModels();
                    this.sendMachineSettings(cid);
                    break;
                }
                case 'bot_connectors':
                case 'bot_skill': {
                    const old = findBot(frame.botId);
                    if (!old) throw new Error(t('bots.botNotFound'));
                    try {
                        if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                        if (old.managed) throw new Error(t('setup.managedBot', { name: old.name }));
                        this.botSaved(old, frame.type === 'bot_connectors' ? setConnectors(frame.botId, frame.names) : setSkillOff(frame.botId, frame.name, frame.on));
                    } catch (e) {
                        this.send({ type: 'error', request: frame.type, message: (e as Error).message }, cid);
                        break;
                    }
                    const bot = findBot(frame.botId);
                    if (bot) this.send({ type: 'bot_info', botId: bot.id, info: this.botInfo(bot) });
                    break;
                }
                case 'bot_browser_tools': {
                    const old = findBot(frame.botId);
                    if (old?.managed) throw new Error(t('setup.managedBot', { name: old.name }));
                    this.botSaved(old, setBrowserTools(frame.botId, frame.tools));
                    break;
                }
                case 'routine_run': {
                    const r = loadRoutines().find((x) => x.id === frame.id);
                    if (!r) throw new Error(t('errors.routineNotFound'));
                    if (r.pending) throw new Error(t('routines.pendingNoRun'));
                    const held = findBot(r.botId);
                    if (held?.package?.market?.paused) throw new Error(t(`market.paused.${held.package.market.paused}`, { name: held.name }));
                    this.runRoutine(r);
                    break;
                }
                case 'routine_approve':
                    this.routineApproved(frame.id);
                    break;
                case 'limit_resume_cancel':
                    if (dropResume(frame.chatId)) this.entry(frame.chatId, { role: 'event', text: t('events.limitResumeCancelled'), ts: new Date().toISOString() });
                    break;
                case 'bot_info': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    this.send({ type: 'bot_info', botId: bot.id, info: this.botInfo(bot) }, cid);
                    this.lookForConnectors(bot);
                    break;
                }
                case 'bot_prompt': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const url = this.browserUrl(bot.id);
                    const browser = Boolean(url) && botBrowserServers(bot, automationServers(url, '')).length > 0;
                    this.send({ type: 'bot_prompt', botId: bot.id, engine: engineOf(bot.model), parts: promptPreview(bot, engineOf(bot.model), browser) }, cid);
                    break;
                }
                case 'knowledge_save':
                case 'knowledge_delete': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const changed: KnowledgeLocation[] = [frame.location];
                    try {
                        if (!isValidLocation(frame.location) || !sees(bot, frame.location)) throw new Error(t('errors.scopeNotVisible'));
                        if (frame.type === 'knowledge_delete') {
                            if (deleteFact(frame.location, frame.name)) forgetUse(frame.location, frame.name);
                        }
                        else {
                            const { oldName } = frame;
                            if (oldName !== frame.fact.name && readFact(frame.location, frame.fact.name)) throw new Error(t('errors.factExists', { name: frame.fact.name }));
                            // The facts naming the old name, found before it is gone
                            const naming = oldName && oldName !== frame.fact.name
                                ? knowledgeView(bot).find((s) => sameLocation(s.location, frame.location))?.facts.find((f) => f.name === oldName)?.backlinks ?? []
                                : [];
                            saveFact(frame.location, frame.fact);
                            if (oldName && oldName !== frame.fact.name) {
                                deleteFact(frame.location, oldName);
                                moveUse(frame.location, oldName, frame.fact.name);
                                for (const ref of naming) {
                                    const f = readFact(ref.location, ref.name);
                                    if (!f) continue;
                                    try {
                                        saveFact(ref.location, { ...f, text: renameLinks(f.text, oldName, frame.fact.name) });
                                        if (!changed.some((o) => sameLocation(o, ref.location))) changed.push(ref.location);
                                    } catch {
                                        // its folder is not on this machine: the link there stays as it was
                                    }
                                }
                            }
                        }
                    } catch (e) {
                        this.send({ type: 'error', request: frame.type, message: (e as Error).message }, cid);
                        break;
                    }
                    this.knowledgeChanged(changed);
                    this.send({ type: 'bot_info', botId: bot.id, info: this.botInfo(bot) });
                    break;
                }
                case 'knowledge_import': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const location: KnowledgeLocation = { scope: 'bot', key: bot.id };
                    const result = importFacts(location, frame.text);
                    this.send({ type: 'knowledge_imported', botId: bot.id, ...result }, cid);
                    if (result.saved.length) {
                        this.knowledgeChanged([location]);
                        this.send({ type: 'bot_info', botId: bot.id, info: this.botInfo(bot) });
                    }
                    break;
                }
                case 'skill_delete': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    try {
                        if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                        deleteSkill(bot.folder, engineOf(bot.model), frame.source, frame.from, frame.key, frame.kind);
                    } catch (e) {
                        this.send({ type: 'error', request: frame.type, message: (e as Error).message }, cid);
                        break;
                    }
                    this.send({ type: 'bot_info', botId: bot.id, info: this.botInfo(bot) });
                    break;
                }
                case 'rules_create': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    let dir: string;
                    try {
                        dir = path.dirname(createRules(bot.folder, frame.folder, frame.blocks, this.mayVault()));
                    } catch (e) {
                        this.send({ type: 'error', request: frame.type, message: (e as Error).message }, cid);
                        break;
                    }
                    // the rules stand in the prompt from a session's start: the open ones below the folder start anew
                    for (const s of this.sessions.values()) if (s.bot.folder && isUnder(s.bot.folder, dir)) s.reload();
                    this.send({ type: 'bot_info', botId: bot.id, info: this.botInfo(bot) });
                    break;
                }
                case 'files_list':
                case 'files_find':
                case 'file_read':
                case 'file_write':
                case 'file_create':
                case 'file_rename':
                case 'file_delete':
                case 'file_upload':
                    this.handleFiles(frame, cid);
                    break;
                case 'file_reveal': {
                    const bot = this.botHere(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    const abs = resolveIn(bot, frame.path);
                    void revealFile(abs).catch((e: Error) => this.send({ type: 'error', request: frame.type, message: e.message }, cid));
                    break;
                }
                case 'file_get': {
                    const d = readFile(frame.path);
                    // large files in pieces, so the app can show how far the download is (#wish 2026-12-09)
                    const parts = frame.parts ? splitBase64(d.data, FILE_PART) : [d.data];
                    for (const data of parts.slice(0, -1)) this.send({ type: 'file_part', path: frame.path, name: d.name, size: d.data.length, data }, cid);
                    this.send({ type: 'file', path: frame.path, name: d.name, mime: d.mime, data: parts.at(-1) ?? '', ...(parts.length > 1 ? { parts: true } : {}) }, cid);
                    break;
                }
                case 'speech_get':
                    synthesize(frame.text, frame.voice, frame.name).then(
                        (audio) => this.send({ type: 'speech', id: frame.id, ...audio }, cid),
                        (e: Error) => this.send({ type: 'speech', id: frame.id, error: e.message }, cid),
                    );
                    break;
                case 'talk_connect': {
                    const reply = (r: { sdp?: string; error?: string }) => this.send({ type: 'talk_answer', id: frame.id, ...r }, cid);
                    const mode = talkMode();
                    const bot = isGroup(frame.chatId) || isPerson(frame.chatId) ? undefined : findBot(botIdOf(frame.chatId));
                    if (!bot) { reply({ error: t('talk.notBot') }); break; }
                    // switched back to "in the app" meanwhile: the nearest hint is the missing key
                    if (mode === 'app') { reply({ error: t('talk.noKey') }); break; }
                    const session = realtimeSession(bot, { mode, voice: frame.voice ?? 'female', voiceId: bot.voices?.openai, language: loadSettings().language, transcribe: voiceLanguage() });
                    connectRealtime(frame.sdp, session, apiKey('openai')).then((sdp) => reply({ sdp }), (e: Error) => reply({ error: e.message }));
                    break;
                }
                case 'push_subscribe':
                    saveSubscription(frame.subscription, { form: frame.form, always: frame.always });
                    this.shareConfig();
                    break;
                case 'setups':
                    this.send({ type: 'setups', list: this.isAdmin() ? setupViews() : [] }, cid);
                    break;
                case 'vault':
                    this.sendVault(cid);
                    break;
                case 'hosting_save': {
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    let target: HostingTarget;
                    try {
                        target = saveTarget(frame.target);
                    } catch (e) {
                        throw new Error(e instanceof HostingError ? t('hosting.invalid', { what: e.message }) : (e as Error).message, { cause: e });
                    }
                    if (frame.token) this.storeHostingToken(target, frame.token);
                    else if (target.vaultEntryId) this.renameHostingToken(target);
                    console.log(`hosting: ${target.label} (${target.provider}) saved`);
                    this.hostingChanged(frame.target.id ? undefined : { cid, id: target.id });
                    break;
                }
                case 'hosting_delete': {
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    const gone = deleteTarget(frame.id);
                    if (gone?.vaultEntryId) deleteVaultEntry(gone.vaultEntryId);
                    this.hostingChanged();
                    break;
                }
                case 'hosting_agent': {
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    const bot = frame.create ? this.createCloudAgent() : findBot(frame.botId ?? '');
                    if (!bot) throw new Error(t('errors.botNotFoundId', { bot: frame.botId ?? '' }));
                    this.setCloudAgent(bot);
                    break;
                }
                case 'chief_setup': {
                    if (!this.mayVault()) throw new Error(t('chief.adminOnly'));
                    const bot = findBot(loadSettings().lead || '');
                    if (!bot) throw new Error(t('errors.botNotFoundId', { bot: loadSettings().lead || '' }));
                    this.chiefSetup(bot, true);
                    break;
                }
                case 'release_tour': {
                    // the lead may change settings on the way: admins only, like its setup
                    if (!this.mayVault()) throw new Error(t('chief.tourAdminOnly'));
                    const bot = findBot(loadSettings().lead || '');
                    if (!bot) throw new Error(t('errors.botNotFoundId', { bot: loadSettings().lead || '' }));
                    this.entry(bot.id, { role: 'event', text: t('events.releaseTour', { name: bot.name, version: frame.version }), ts: new Date().toISOString() });
                    const prompt = t('prompt.releaseTour', { version: frame.version, relay: this.relayUpdateHint(frame.version), notes: frame.notes.trim() });
                    this.startTurn(bot, { chatId: bot.id, from: 'me', text: prompt, content: prompt });
                    break;
                }
                case 'hosting_check': {
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    const target = findTarget(frame.id);
                    if (!target) throw new Error(t('hosting.invalid', { what: 'missing' }));
                    void this.checkHosting(target);
                    break;
                }
                case 'notification_read':
                    // The app sends it to every machine awake; each marks what it has, the sync carries it to the others
                    if (readNotifications({ ids: frame.ids, all: frame.all })) this.sendNotifications();
                    break;
                case 'ask_defer':
                    this.putOff(frame.id, frame.on);
                    break;
                case 'ask_more':
                    this.askMore(frame.id, redact(frame.text));
                    break;
                case 'ask_move':
                    this.askToNewChat(frame.id, cid);
                    break;
                case 'ask_pass':
                    this.passOn(frame.id, frame.question, frame.to);
                    break;
                case 'todo_resolve':
                    this.resolveTodo(frame.id, frame.state, frame.answer ?? '', frame.items);
                    break;
                case 'todo_item': {
                    const answers = decideItem(frame.id, frame.item, frame.answer, redact);
                    // answered or gone meanwhile: the browsers get the list as it is
                    if (answers) this.send({ type: 'todo_answers', id: frame.id, answers });
                    else this.sendTodos();
                    break;
                }
                case 'tasks_get':
                case 'task_detail':
                case 'tasks_archive_get':
                case 'plan_done':
                case 'task_change':
                case 'task_work':
                case 'task_doing':
                case 'task_goals':
                case 'task_quadrant':
                case 'task_tick': {
                    const bot = findBot(frame.botId);
                    if (!bot) throw new Error(t('bots.botNotFound'));
                    if (frame.type === 'tasks_get') this.sendTasks(bot, cid);
                    else if (frame.type === 'task_work') this.taskWork(bot, frame.key, cid, frame.evaluate === true, frame.note ?? '');
                    else if (frame.type === 'task_tick') {
                        // a point of ask_user ticked in the list or on the board is answered, so the bot hears of it
                        const point = frame.done ? this.pointOf(bot, frame.key) : undefined;
                        if (point) this.resolveTodo(point, 'done', '');
                        else if (!tickTaskFile(bot, frame.key, frame.done)) throw new Error(t('tasks.notFound'));
                        this.sendTasks(bot, undefined, true);
                    }
                    else if (frame.type === 'task_doing') {
                        if (!markDoingFile(bot, frame.key, frame.doing)) throw new Error(t('tasks.notFound'));
                        this.sendTasks(bot);
                    }
                    else if (frame.type === 'task_goals') {
                        if (!setGoalsFile(bot, frame.key, frame.goals)) throw new Error(t('tasks.notFound'));
                        this.sendTasks(bot);
                    }
                    else if (frame.type === 'task_quadrant') {
                        if (!setQuadrantFile(bot, frame.key, frame.quadrant)) throw new Error(t('tasks.notFound'));
                        this.sendTasks(bot);
                    }
                    else if (frame.type === 'plan_done') {
                        if (!markPlanFile(bot, frame.file, frame.done, { done: t('plans.doneMark', { date: today() }), open: t('plans.openMark') })) throw new Error(t('plans.notFound'));
                        this.sendTasks(bot);
                    }
                    else if (frame.type === 'tasks_archive_get') this.send({ type: 'tasks_archive', botId: bot.id, ...readArchive(bot) }, cid);
                    else if (frame.type === 'task_detail') this.send({ type: 'task_detail', botId: bot.id, key: frame.key, text: readTasks(bot).texts.get(frame.key) ?? '' }, cid);
                    else this.taskChange(bot, frame.change);
                    break;
                }
                case 'usage_summary': {
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    const month = frame.month ?? monthOf();
                    this.send({ type: 'usage_summary', month, usage: usageOf(month), base: this.baseLoads(), week: this.weekShares() }, cid);
                    break;
                }
                case 'vault_save': {
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    try {
                        const e = saveVaultEntry(frame.entry);
                        console.log(`vault: ${e.title || e.name} saved (${e.bots ? `${e.bots.length} bot(s)` : 'all bots'})`);
                        if (e.url && !e.icon) void this.fetchVaultIcon(e.id, e.url);
                    } catch (e) {
                        throw e instanceof VaultError ? new Error(vaultErrorText(e)) : e;
                    }
                    this.vaultChanged();
                    break;
                }
                case 'vault_folder':
                case 'vault_folder_save':
                case 'vault_folder_delete':
                    this.handleVaultFolder(frame, cid);
                    break;
                case 'vault_move':
                    this.vaultMove(frame, cid);
                    break;
                case 'env_sync':
                case 'env_sync_save':
                case 'env_sync_take':
                case 'env_sync_undo':
                case 'env_same_apply':
                    this.handleEnvSync(frame, cid);
                    break;
                case 'password_managers':
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    void this.sendPasswordManagers(cid);
                    break;
                case 'password_manager_save':
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    savePasswordManager(frame.manager, { secret: frame.secret, database: frame.database, keyFile: frame.keyFile });
                    console.log(`password manager: access of ${frame.manager} changed`);
                    // the bots get what can be read now with their next session
                    this.vaultChanged(false);
                    void this.sendPasswordManagers();
                    break;
                case 'password_manager_items':
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    void this.sendPasswordManagerItems(cid);
                    break;
                case 'password_manager_import':
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    void this.importPasswordManagerItems(frame.ids, frame.bots, frame.copy === true, cid);
                    break;
                case 'password_manager_setup': {
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    const bot = findBot(loadSettings().lead || '');
                    if (!bot) throw new Error(t('errors.botNotFoundId', { bot: loadSettings().lead || '' }));
                    const name = t(`passwordManager.${frame.manager}`);
                    this.entry(bot.id, { role: 'event', text: t('events.passwordManagerSetup', { name: bot.name, manager: name }), ts: new Date().toISOString() });
                    const prompt = t('prompt.passwordManagerSetup', { manager: name, machine: frame.machine.toUpperCase(), cli: PASSWORD_MANAGER_CLI[frame.manager], how: t(`prompt.passwordManager.${frame.manager}`) });
                    this.startTurn(bot, { chatId: bot.id, from: 'me', text: prompt, content: prompt });
                    break;
                }
                case 'vault_history':
                case 'vault_history_restore':
                case 'vault_history_delete':
                    this.handleVaultHistory(frame, cid);
                    break;
                case 'vault_key':
                case 'vault_key_protect':
                case 'vault_key_show':
                case 'vault_key_restore':
                case 'vault_key_reset':
                    this.handleVaultKey(frame, cid);
                    break;
                case 'routine_hook_vault':
                    this.hookToVault(frame, cid);
                    break;
                case 'vault_delete':
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    if (deleteVaultEntry(frame.id)) this.vaultChanged();
                    else this.sendVault(cid);
                    break;
                case 'user_chrome_check':
                    this.sendCapabilities(cid);
                    break;
                case 'vault_login': {
                    // "Sign in with the vault" from the browser extension: the values go from here into the user's
                    // Chrome on this machine, never back to the app (user-chrome.ts)
                    if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
                    const entry = vaultEntries().find((e) => e.id === frame.id);
                    const values = entry ? this.loginOf(entry) : null;
                    if (!entry || entry.gate || !values || !entry.url || !loginAllowed(entry.url, frame.url)) {
                        this.send({ type: 'vault_login', id: frame.id, result: 'not_allowed' }, cid);
                        break;
                    }
                    const { botId } = frame;
                    const url = entry.url;
                    // from the browser view: the bot's own browser, which that view shows
                    void (botId ? this.ownBrowserWs(botId) : Promise.resolve(undefined)).then((ws) => fillLogin(url, values, frame.url, ws)).then((r) => {
                        console.log(`vault: sign-in with ${entry.title || entry.name} in ${botId ? `the browser of ${botId}` : 'the user\'s Chrome'}: ${r.result}${r.code ? ' (one-time code)' : ''}`);
                        this.send({ type: 'vault_login', id: frame.id, ...r }, cid);
                    });
                    break;
                }
                case 'setup_save': {
                    if (!this.isAdmin()) throw new Error(t('setup.adminOnly'));
                    if (frame.setup.account === this.accountId) throw new Error(t('setup.adminOnly'));
                    const setup = saveSetup(frame.setup);
                    // sent below as it is now; no second send for its pictures on the next list of bots
                    this.sentPictures?.set(setup.account, setupPictures().get(setup.account) ?? '');
                    console.log(`setup for ${setup.account} saved (${setup.bots.length} bot(s))`);
                    this.send({ type: 'setups', list: setupViews() });
                    // To the account's machine now, or whenever it wakes (person-route.ts)
                    const m = setupMessage(setup.account);
                    if (m) this.toAccount(setup.account, m, true);
                    break;
                }
                case 'setup_delete':
                    if (!this.isAdmin()) throw new Error(t('setup.adminOnly'));
                    deleteSetup(frame.account);
                    this.send({ type: 'setups', list: setupViews() });
                    break;
                case 'setup_link': {
                    if (!this.isAdmin()) throw new Error(t('setup.adminOnly'));
                    const { account, revoke } = frame;
                    // The relay inside this backend answers on this computer only: nobody else could open the link
                    if (config.relay.mode === 'embedded') throw new Error(t('setup.needsServer'));
                    if (!revoke && !loadSetups().some((s) => s.account === account)) throw new Error(t('setup.saveFirst'));
                    newSetupLink(account, this.accountId, revoke === true).then(
                        (link) => this.send({ type: 'setup_link', account, ...link }, cid),
                        (e: Error) => this.send({ type: 'error', request: 'setup_link', message: t('setup.linkFailed', { error: e.message }) }, cid),
                    );
                    break;
                }
                case 'machine_join_link':
                    newMachineInvite().then(
                        (invite) => this.send({ type: 'machine_join_link', ...invite }, cid),
                        (e: Error) => this.send({ type: 'error', request: 'machine_join_link', message: t('errors.machineInvite', { error: e.message }) }, cid),
                    );
                    break;
                case 'pair_link':
                    this.pairLink(cid, frame.token ? { token: frame.token, expiresAt: frame.expiresAt } : undefined).catch((e: Error) => this.send({ type: 'error', request: 'pair_link', message: t('errors.pairLink', { error: e.message }) }, cid));
                    break;
                case 'engine_login': {
                    const engine = frame.engine;
                    if (!engineAvailable(engine)) {
                        this.send({ type: 'engine_login', engine, state: 'failed', message: t('engine.notForAccount', { name: ENGINE_NAMES[engine] }) }, cid);
                        break;
                    }
                    startDeviceLogin(engine, (r) => {
                        console.log(`${engine} sign-in: ${r.state}${r.state === 'failed' ? ` (${r.message})` : ''}`);
                        this.send({ type: 'engine_login', engine, ...r });
                        if (r.state === 'done') this.refreshModels();
                    });
                    break;
                }
                case 'relay_claim':
                    claimRelay(frame.address, frame.code).then(
                        ({ url }) => this.send({ type: 'relay_claimed', url }, cid),
                        (e: Error) => this.send({ type: 'error', request: 'relay_claim', message: e.message }, cid),
                    );
                    break;
                case 'relay_order': {
                    const orders = relayOrders();
                    const failed = (e: Error) => this.send({ type: 'error', request: 'relay_order', message: e.message }, cid);
                    if (frame.action === 'cancel') {
                        orders.cancel().catch(failed);
                        break;
                    }
                    if (frame.action === 'forget') {
                        forgetRelayAccount();
                        this.sendSetupStatus();
                        break;
                    }
                    orders.start(frame.locale ?? 'en').then(() => this.sendSetupStatus(), failed);
                    break;
                }
                case 'relay_leave': {
                    const booked = bookedRelayAccount();
                    leaveRelay().then(
                        ({ url }) => {
                            if (booked) keepRelayAccount(booked);
                            this.send({ type: 'relay_left', url }, cid);
                        },
                        (e: Error) => this.send({ type: 'error', request: 'relay_leave', message: e.message }, cid),
                    );
                    break;
                }
                case 'claude_terminal': {
                    // to every device of the account: the phone locked meanwhile comes back under another client id
                    if (frame.action === 'start') {
                        startTerminalLogin((r) => {
                            this.send({ type: 'claude_terminal', ...r });
                            if (r.state !== 'running') console.log(`claude sign-in in the app: ${r.state}`);
                            if (r.state === 'done') {
                                this.claudeSignedIn();
                                this.refreshModels();
                            }
                        });
                    } else if (frame.action === 'input') {
                        // the line is the code from Anthropic's page: into the CLI, nowhere else
                        if (!terminalLoginInput(frame.text ?? '')) this.send({ type: 'claude_terminal', state: 'idle', output: '' }, cid);
                    } else if (frame.action === 'stop') {
                        stopTerminalLogin();
                        this.send({ type: 'claude_terminal', state: 'idle', output: '' });
                    } else this.send({ type: 'claude_terminal', ...(terminalLoginState() ?? { state: 'idle', output: '' }) }, cid);
                    break;
                }
                case 'claude_sign_in': {
                    const failed = (e: Error) => this.send({ type: 'error', request: 'claude_sign_in', message: e.message }, cid);
                    // The browser has to appear where someone sees it; without a desktop the desktop app opens a terminal
                    hasDesktop().then((desktop) => {
                        // a server with a virtual display: the browser runs there, the app shows it as a browser view
                        if (!desktop && viewLoginPossible()) {
                            startViewLogin((r) => {
                                console.log(`claude sign-in: ${r.state}${r.state === 'failed' ? ` (${r.message})` : ''}`);
                                if (r.state === 'view') this.send({ type: 'claude_sign_in', via: 'view' }, cid);
                                else if (r.state === 'done') {
                                    this.claudeSignedIn();
                                    this.refreshModels();
                                } else failed(new Error(r.message));
                            });
                            return;
                        }
                        if (!desktop) {
                            return openSignInTerminal().then(() => {
                                console.log('claude: sign-in terminal opened');
                                this.send({ type: 'claude_sign_in' }, cid);
                            });
                        }
                        startClaudeLogin((r) => {
                            console.log(`claude sign-in: ${r.state}${r.state === 'failed' ? ` (${r.message})` : ''}`);
                            if (r.state === 'browser') this.send({ type: 'claude_sign_in', via: 'browser' }, cid);
                            else if (r.state === 'done') {
                                this.claudeSignedIn();
                                this.refreshModels();
                            } else if (r.state === 'failed') failed(new Error(r.message));
                        });
                    }).catch(failed);
                    break;
                }
                default: {
                    // Web app newer than the backend: report instead of silently ignoring
                    const request = String((frame as { type?: unknown }).type);
                    this.send({ type: 'error', request, message: t('errors.unknownFrame', { machine: config.machine, request }) }, cid);
                }
            }
        } catch (e) {
            this.send({ type: 'error', message: e instanceof Error ? e.message : String(e) }, cid);
        }
    }

    // ------------------------------------------------------------------ Messages

    /**
     * Store a history entry and pass it to the other machines; with `show` also to the browsers. A value of the vault
     * never gets in, whoever wrote it (vault.ts).
     */
    private record(chatId: string, e: HistoryEntry, show: boolean): HistoryEntry {
        if (e.text) e.text = redact(e.text);
        for (const c of e.tools ?? []) {
            c.summary = redact(c.summary);
            if (c.result) c.result = redact(c.result);
        }
        const stored = appendEntry(chatId, e);
        if (show) this.send({ type: 'user', chatId, entry: stored });
        if (this.online.length > 1) this.peer({ kind: 'history', chatId, entries: [stored] });
        return stored;
    }

    private entry(chatId: string, e: HistoryEntry): void {
        this.record(chatId, e, true);
    }

    // ------------------------------------------------------------------ Person chats (people.ts)

    /** Contacts of this account and its person chats, to one browser or all. */
    private sendPeople(cid?: string): void {
        this.send({ type: 'people', list: contactsOf(this.accountId), chats: loadPersonChats(), manageBots: mayManageBots(this.accountId) }, cid);
    }

    /** Tells the relay this account's public keys, once the relay has chats across relays and the account an address. */
    publishIdentity(): void {
        if (tellsKeys(this.accountId)) this.toRelayIdentity(publicIdentity(loadIdentity()));
    }

    /** The relay's address domain or the people changed: keys to the relay, the own address to the browsers. */
    addressChanged(): void {
        this.publishIdentity();
        this.remote.sendContacts();
    }

    /** An envelope from another relay for this account (accounts.ts). */
    remoteInbound(from: string, id: string, envelope: Envelope): void {
        void this.remote.inbound(from, id, envelope).catch((e: Error) => console.log(`chat across relays: envelope from ${from} not taken: ${e.message}`));
    }

    /** The remote outbox says what became of a message: arrived (`ok`) or given up. */
    remoteDelivered(to: string, data: PeerData, ok: boolean): void {
        if (data.kind !== 'person_message' || !data.entry.id) return;
        const chatId = `p:${to}`;
        const stored = setDelivery(chatId, data.entry.id, ok ? undefined : 'failed');
        if (!ok) this.remote.failed(to);
        if (!stored) return;
        this.send({ type: 'delivery', chatId, id: data.entry.id, state: ok ? 'sent' : 'failed' });
        if (this.online.length > 1) this.peer({ kind: 'history', chatId, entries: [stored] });
    }

    /** Deletes this account's half of a person chat; what came before stays away also from its other machines. */
    private emptyPersonChat(account: string): void {
        const chatId = `p:${account}`;
        clearPersonChat(account);
        deleteHistory(chatId);
        this.sendPeople();
        this.send({ type: 'history', chatId, entries: [], live: [] });
    }

    peopleChanged(): void {
        this.sendPeople();
        this.addressChanged();
        this.seedDemoBot();
    }

    /** A demo account of the stores' reviewers without a bot gets the one from DEMO_BOT (demo-bot.ts). */
    private seedDemoBot(): void {
        const bot = seedDemoBot(this.accountId);
        if (bot) this.botSaved(undefined, bot);
    }

    /**
     * A message to another account: into this account's half with from 'me', into the other one's with
     * 'person:<this account>' and the same id, so both machines' syncs and the read state agree on it.
     */
    private messageToPerson(chatId: string, text: string, uploads: UploadInput[], quote?: Quote): void {
        if (isRemotePerson(chatId)) {
            this.messageToRemote(chatId, text, uploads, quote);
            return;
        }
        const other = personOf(chatId);
        if (!canReach(this.accountId, other)) throw new Error(t('people.unreachable', { name: personName(other) }));
        if (isBlocked(other)) throw new Error(t('people.blockedSend', { name: personName(other) }));
        text = text.trim();
        const replyTo = storedQuote(quote);
        if (!text && !uploads.length && !replyTo?.forwarded) return;
        const attachments = uploads.length ? saveUploads(chatId, uploads).map((g) => g.attachment) : [];
        const stored = this.record(chatId, {
            role: 'user', text, ts: new Date().toISOString(), from: 'me', ...(attachments.length ? { attachments } : {}),
            ...(uploads.some((u) => u.type.startsWith('audio/')) ? { voice: true } : {}), ...(replyTo ? { replyTo } : {}),
        }, true);
        const me = this.accountId;
        // On another machine (an account set up with a setup link): through the relay, kept until it got there
        if (!this.otherAccount(other, (m) => m.fromPerson(me, stored))) this.toAccount(other, { kind: 'person_message', entry: stored, message: 'message', ...filesOf(stored) });
        this.transcribeLater(chatId, stored);
    }

    /** A message to a contact on another relay: this account's half here, the other half is written over there. */
    private messageToRemote(chatId: string, text: string, uploads: UploadInput[], quote?: Quote): void {
        const address = personOf(chatId);
        text = text.trim();
        const replyTo = storedQuote(quote);
        if (!text && !uploads.length && !replyTo?.forwarded) return;
        const problem = this.remote.mayWrite(address, text, uploads.length);
        if (problem) throw new Error(t(`contacts.${problem}`, { name: personName(address) }));
        if (uploads.reduce((sum, u) => sum + u.data.length * 3 / 4, 0) > remoteFilesMax()) throw new Error(t('contacts.filesTooLarge', { mb: String(remoteFilesMax() / 1024 / 1024) }));
        const attachments = uploads.length ? saveUploads(chatId, uploads).map((g) => g.attachment) : [];
        const stored = this.record(chatId, {
            role: 'user', text, ts: new Date().toISOString(), from: 'me', delivery: 'pending', ...(attachments.length ? { attachments } : {}),
            ...(uploads.some((u) => u.type.startsWith('audio/')) ? { voice: true } : {}), ...(replyTo ? { replyTo } : {}),
        }, true);
        // the other side needs no `delivery`: that is this side's view of the way
        const { delivery: _d, ...entry } = stored;
        this.remote.wrote(address, { kind: 'person_message', entry, message: 'message', ...filesOf(stored) });
        this.transcribeLater(chatId, stored);
    }

    /**
     * A voice message of a person chat as text, after it went: in each half on its own machine, so the receiver needs
     * no Whisper of the sender's and the message does not wait for it. Without Whisper it stays a recording.
     */
    private transcribeLater(chatId: string, e: HistoryEntry): void {
        const audio = e.voice && !e.text && e.id ? (e.attachments ?? []).filter((a) => a.type.startsWith('audio/') && (!a.machine || a.machine === config.machine)) : [];
        if (!audio.length) return;
        const id = e.id!;
        // the account's context carries over into the async work (store.ts), also when another account's manager called
        void (async () => {
            const parts: string[] = [];
            for (const a of audio) {
                const text = (await this.transcribe(a.path, chatId)).trim();
                if (text) parts.push(text);
            }
            const text = parts.join('\n\n');
            if (!text) return;
            const stored = setTranscript(chatId, id, text);
            if (!stored) return;
            this.send({ type: 'transcript', chatId, entryId: id, text });
            if (this.online.length > 1) this.peer({ kind: 'history', chatId, entries: [stored] });
        })().catch((err: Error) => console.log(`person chat: voice message not transcribed: ${err.message}`));
    }

    /**
     * This account read a person chat up to `until`: the other account's half marks what it wrote up to then as read,
     * directly on this machine or through the relay (the newest replaces an older one still on its way).
     */
    private readPersonChat(chatId: string, until: string): void {
        if (isRemotePerson(chatId)) {
            this.remote.wrote(personOf(chatId), { kind: 'person_read', until });
            return;
        }
        const other = personOf(chatId);
        if (!canReach(this.accountId, other) || isBlocked(other)) return;
        const me = this.accountId;
        if (!this.otherAccount(other, (m) => m.readByPerson(me, until))) this.toAccount(other, { kind: 'person_read', until }, true);
    }

    /** The other half of a read receipt, called in this account's context: what it wrote to `from` up to `until`. */
    readByPerson(from: string, until: string): void {
        if (isBlocked(from)) return;
        const chatId = `p:${from}`;
        // the devices' clocks: a few seconds ahead still count, a time far ahead not
        const now = new Date();
        const limit = new Date(Math.min(Date.parse(until) || 0, now.getTime()) + 10_000).toISOString();
        const ts = now.toISOString();
        const read = markReadUntil(chatId, limit, ts, (e) => e.role === 'user' && (e.from ?? 'me') === 'me');
        for (const e of read) this.send({ type: 'read', chatId, id: e.id!, ts });
        if (read.length && this.online.length > 1) this.peer({ kind: 'history', chatId, entries: read });
    }

    /**
     * The other half of a person chat, called in this account's context: the entry as the receiver sees it, its
     * files copied into this account's uploads (the sender's are out of reach of this account's devices), a push.
     */
    fromPerson(from: string, entry: HistoryEntry, kind: 'message' | 'handover' | 'request' = 'message', files?: Record<string, string>): void {
        // Blocked: dropped without a word, the sender's half keeps it as unread
        if (isBlocked(from)) return;
        const chatId = `p:${from}`;
        // this account as the sender names it: by its id, or on another relay by its address
        const contact = findContact(from);
        const mineAs = [`person:${this.accountId}`, `person:${addressOf(this.accountId) ?? this.accountId}`, ...(contact ? [`person:${addressFor(this.accountId, contact) ?? this.accountId}`] : [])];
        const flip = (who: string) => (who === 'me' ? `person:${from}` : mineAs.includes(who) ? 'me' : who);
        const attachments = entry.attachments?.map((a) => {
            // From another machine: its files came along (filesOf), or the attachment stays out of reach
            const data = files?.[a.path];
            if (!data && a.machine && a.machine !== config.machine) return a;
            try {
                const folder = accountPath('uploads', chatId.replace(/[^a-z0-9-]/gi, '_'));
                fs.mkdirSync(folder, { recursive: true });
                const target = path.join(folder, path.basename(a.path));
                if (data) fs.writeFileSync(target, Buffer.from(data, 'base64'));
                else fs.copyFileSync(a.path, target);
                fs.chmodSync(target, PRIVATE);
                return { ...a, path: target.replace(/\\/g, '/'), ...(data ? { machine: config.machine } : {}) };
            } catch (e) {
                console.log(`person chat: attachment ${a.name} not copied: ${(e as Error).message}`);
                return a;
            }
        });
        // of a card only its content: who answered it and what ran is each side's own (person-ask.ts)
        const { ask: _ask, askResult: _askResult, ...message } = entry;
        const card = askFields(entry);
        const mine: HistoryEntry = {
            ...message, ...card, ...(entry.role === 'user' ? { from: flip(entry.from ?? 'me') } : {}), ...(attachments ? { attachments } : {}),
            ...(entry.replyTo ? { replyTo: { ...entry.replyTo, from: flip(entry.replyTo.from) } } : {}),
        };
        const kept = this.record(chatId, mine, true);
        if (kept.ask) {
            writeJson(PERSON_ASKS_FILE, [...readJson<{ chatId: string; entryId: string }[]>(PERSON_ASKS_FILE, []), { chatId, entryId: kept.id! }]);
            this.sendPersonAsks();
        }
        this.transcribeLater(chatId, kept);
        if (kept.askResult) this.askResultArrived(from, kept);
        const body = card.ask?.title || entry.text || (entry.voice ? t('people.voiceMessage') : entry.attachments?.length ? t('people.attachment') : '');
        const n = { title: personName(from), body, url: `/?chat=${encodeURIComponent(chatId)}`, tag: chatId };
        // A hand-over is a request like an approval: it arrives also when the chat is muted
        if (kind === 'handover') this.pushRequest({ ...n, title: t('push.handover', { name: personName(from) }) }, 'handover', chatId);
        else this.push(kind === 'request' ? { ...n, title: t('push.contactRequest', { name: personName(from) }) } : n, 'message', chatId);
    }

    /**
     * A like, or taking it back. No push and no unread mark: the heart on the message is all there is to it for a
     * person; a bot hears of it with the user's next message in that chat (likeContext), not with a turn of its own.
     */
    private like(chatId: string, entryId: string, on: boolean): void {
        const e = readEntry(chatId, entryId);
        if (!isPerson(chatId)) {
            // Groups not: the next message there may go to another member than the one liked
            if (!e || e.deletedAt || e.role !== 'assistant' || isGroup(chatId)) throw new Error(t('errors.cannotLike'));
            if (this.liked(chatId, entryId, on, likeStamp(e))) this.noteLike(chatId, e, on);
            return;
        }
        // A person chat: in this account's half and, by the same entry id, in theirs
        const other = personOf(chatId);
        if (!e || e.deletedAt || e.role !== 'user' || e.from !== `person:${other}`) throw new Error(t('errors.cannotLike'));
        if (isRemotePerson(chatId)) {
            const at = likeStamp(e);
            this.liked(chatId, entryId, on, at);
            this.remote.wrote(other, { kind: 'person_like', entryId, on, at });
            return;
        }
        if (!canReach(this.accountId, other)) throw new Error(t('people.unreachable', { name: personName(other) }));
        if (isBlocked(other)) throw new Error(t('people.blockedSend', { name: personName(other) }));
        const at = likeStamp(e);
        this.liked(chatId, entryId, on, at);
        const me = this.accountId;
        if (!this.otherAccount(other, (m) => m.likeFromPerson(me, entryId, on, at))) this.toAccount(other, { kind: 'person_like', entryId, on, at });
    }

    /** Deletes a message the user wrote, for good; in a person chat also in the other half, by the same entry id. */
    private deleteMessage(chatId: string, entryId: string): void {
        const e = readEntry(chatId, entryId);
        // A group's message goes to all machines; whoever does not have it stays silent
        if (!e && isGroup(chatId)) return;
        // a card for a person has an answer and a run of its own (person-ask.ts)
        if (!e || e.role !== 'user' || (e.from ?? 'me') !== 'me' || e.ask) throw new Error(t('errors.cannotDelete'));
        for (const s of this.sessions.values()) s.fromQueue(entryId);
        this.erased(chatId, entryId);
        if (!isPerson(chatId)) return;
        const other = personOf(chatId);
        if (isRemotePerson(chatId)) {
            this.remote.wrote(other, { kind: 'person_delete', entryId });
            return;
        }
        const me = this.accountId;
        if (!this.otherAccount(other, (m) => m.deleteFromPerson(me, entryId))) this.toAccount(other, { kind: 'person_delete', entryId });
    }

    /** The other half of a deleted message, called in this account's context: only what `from` wrote. */
    deleteFromPerson(from: string, entryId: string): void {
        const chatId = `p:${from}`;
        const e = readEntry(chatId, entryId);
        if (e?.role === 'user' && e.from === `person:${from}` && !e.ask) this.erased(chatId, entryId);
    }

    /** Empties the message and takes it off the pins; the browsers and this account's other machines learn of it. */
    private erased(chatId: string, entryId: string): void {
        const e = eraseMessage(chatId, entryId, new Date().toISOString());
        const pinned = (pinnedForBrowser()[chatId] ?? []).find((x) => x.id === entryId);
        if (pinned) {
            this.send({ type: 'pinned', chatId, entries: pin(chatId, pinned, false) });
            this.shareConfig();
        }
        this.send({ type: 'deleted', chatId, entryId });
        if (e && this.online.length > 1) this.peer({ kind: 'history', chatId, entries: [e] });
    }

    /** Stores a like; the browsers and this account's other machines learn of it if it changed anything. */
    private liked(chatId: string, entryId: string, on: boolean, at: string): boolean {
        const e = markLiked(chatId, entryId, on, at);
        if (!e) return false;
        this.send({ type: 'liked', chatId, entryId, on });
        if (this.online.length > 1) this.peer({ kind: 'history', chatId, entries: [e] });
        return true;
    }

    /**
     * A bot's answer liked: kept for the chat's next message (like-notes.json, as the talk recaps), with a reminder of
     * the answer, so the bot knows which one; taken back before then, it is forgotten again.
     */
    private noteLike(chatId: string, e: HistoryEntry, on: boolean): void {
        const notes = readJson<Record<string, { id: string; text: string }[]>>('like-notes.json', {});
        const rest = (notes[chatId] ?? []).filter((n) => n.id !== e.id);
        const text = (e.text || (e.attachments ?? []).map((a) => a.name).join(', ')).replace(/\s+/g, ' ').trim();
        if (on) rest.push({ id: e.id!, text: text.length > LIKE_EXCERPT ? `${text.slice(0, LIKE_EXCERPT)} …` : text });
        if (rest.length) notes[chatId] = rest.slice(-10);
        else delete notes[chatId];
        writeJson('like-notes.json', notes);
    }

    /** What goes in front of the user's next message in a bot chat: the answers liked since the last one. */
    private likeContext(chatId: string): string {
        const notes = readJson<Record<string, { id: string; text: string }[]>>('like-notes.json', {});
        const liked = notes[chatId];
        if (!liked?.length) return '';
        delete notes[chatId];
        writeJson('like-notes.json', notes);
        return `${t('prompt.liked')}\n${liked.map((n) => `- "${n.text}"`).join('\n')}\n\n---\n\n`;
    }

    /** The other half of a like, called in this account's context: only on what this account wrote to `from`. */
    likeFromPerson(from: string, entryId: string, on: boolean, at: string): void {
        if (isBlocked(from)) return;
        const chatId = `p:${from}`;
        const e = readEntry(chatId, entryId);
        if (!e || e.role !== 'user' || (e.from ?? 'me') !== 'me') return;
        // A time ahead of this machine's clock would keep every later change away
        const now = new Date().toISOString();
        this.liked(chatId, entryId, on, at > now ? now : at);
    }

    /**
     * A report of a message (the stores' rules for AI answers and content of other people): a message quoting the
     * stored entry into the person chat with each admin this account reaches, so it arrives with a push on every
     * machine of the admin, and the admin can answer there. Returns the admins. Without another admin (a relay of one's
     * own) the report goes to the publisher of the store apps through the push service, and the answer names nobody.
     */
    private async report(chatId: string, entryId: string, reason: ReportReason, note: string): Promise<string[]> {
        const e = readEntry(chatId, entryId);
        if (!e || e.deletedAt || e.role === 'event') throw new Error(t('report.notFound'));
        const admins = contactsOf(this.accountId).filter((p) => p.admin && p.id !== this.accountId && !isBlocked(p.id)).map((p) => p.id);
        if (!admins.length) {
            const service = pushServiceUrl();
            if (!service) throw new Error(t('report.noAdmin'));
            const author = e.role === 'assistant' ? findBot(e.botId ?? botIdOf(chatId)) : undefined;
            const model = author ? modelDisplayName(author.model ?? 'default', readJson<ModelInfo[]>('models.json', [])) : '';
            const text = e.text || (e.attachments ?? []).map((a) => a.name).join(', ');
            // What the user chose to send: no names of bots, chats or people, no account
            await pushService.report(service, {
                reason, author: e.role === 'assistant' ? 'bot' : 'person', text, ...(note ? { note } : {}), ...(model ? { model } : {}),
                ...(BACKEND_VERSION ? { version: BACKEND_VERSION } : {}),
            }).catch((err: Error) => {
                console.log(`report to the publisher failed: ${err.message}`);
                throw new Error(t('report.publisherFailed'));
            });
            return [];
        }
        const b = isGroup(chatId) || isPerson(chatId) ? undefined : findBot(botIdOf(chatId));
        const where = isGroup(chatId) ? findGroup(chatId.slice(2))?.name ?? chatId
            : isPerson(chatId) ? personName(personOf(chatId))
                : isConversation(chatId) ? `${b?.name ?? chatId} · ${findConversation(chatId)?.title ?? ''}` : b?.name ?? chatId;
        // A name, not an id: the admin does not know this account's bots, and the quote shows `from` as it is then
        const author = e.role === 'assistant' ? findBot(e.botId ?? botIdOf(chatId)) : undefined;
        const from = e.role === 'assistant' ? author?.name ?? e.botId ?? botIdOf(chatId) : e.from ?? 'me';
        const model = author ? modelDisplayName(author.model ?? 'default', readJson<ModelInfo[]>('models.json', [])) : '';
        const text = [
            t('report.message', { reason: t(`report.reason.${reason}`) }),
            ...(model ? [t('report.model', { model })] : []),
            ...(note ? ['', note] : []),
        ].join('\n');
        const quote: Quote = { id: entryId, from, text: e.text || (e.attachments ?? []).map((a) => a.name).join(', '), forwarded: true, origin: where, originChat: chatId };
        for (const admin of admins) this.messageToPerson(`p:${admin}`, text, [], quote);
        return admins;
    }

    // ------------------------------------------------------------------ Cards in person chats (person-ask.ts)

    /** Throws, in the user's words, if nothing may go to this person now. */
    private assertWritable(other: string): void {
        const name = personName(other);
        if (isRemotePerson(`p:${other}`)) {
            const problem = this.remote.mayWrite(other, '', 0);
            if (problem) throw new Error(t(`contacts.${problem}`, { name }));
            return;
        }
        if (!canReach(this.accountId, other)) throw new Error(t('people.unreachable', { name }));
        if (isBlocked(other)) throw new Error(t('people.blockedSend', { name }));
    }

    /** A message a bot or a card writes into a person chat, on this relay or another: both halves, without files. */
    private postToPerson(other: string, e: Pick<HistoryEntry, 'text' | 'replyTo' | 'ask' | 'askResult'>): HistoryEntry {
        this.assertWritable(other);
        const chatId = `p:${other}`;
        const remote = isRemotePerson(chatId);
        const stored = this.record(chatId, { role: 'user', ts: new Date().toISOString(), from: 'me', ...(remote ? { delivery: 'pending' as const } : {}), ...e }, true);
        const { delivery: _d, ask: _a, askResult: _r, ...rest } = stored;
        const entry: HistoryEntry = { ...rest, ...askFields(stored) };
        const me = this.accountId;
        if (remote) this.remote.wrote(other, { kind: 'person_message', entry, message: 'message' });
        else if (!this.otherAccount(other, (m) => m.fromPerson(me, entry))) this.toAccount(other, { kind: 'person_message', entry, message: 'message' });
        return stored;
    }

    /** A card changed: this account's browsers and its other machines hear of it. */
    private shareAsk(chatId: string, e: HistoryEntry): void {
        if (!e.ask) return;
        this.send({ type: 'ask', chatId, entryId: e.id!, ask: e.ask });
        if (e.from && e.from !== 'me') this.sendPersonAsks();
        if (this.online.length > 1) this.peer({ kind: 'history', chatId, entries: [e] });
    }

    /**
     * The user answers a card of the other person (null = declines), once. Its instruction goes as a job to the bot the
     * user picked, which works under this account's own rules and approvals; the other side learns only the choice.
     */
    private answerAsk(chatId: string, entryId: string, option: string | null, botId: string): void {
        const other = isPerson(chatId) ? personOf(chatId) : '';
        const e = other ? readEntry(chatId, entryId) : undefined;
        if (!e?.ask || e.deletedAt || e.from !== `person:${other}`) throw new Error(t('ask.notFound'));
        if (e.ask.answer) throw new Error(t('ask.answered'));
        const chosen = option === null ? null : e.ask.options.find((o) => o.id === option);
        if (chosen === undefined) throw new Error(t('ask.notFound'));
        const bot = chosen?.instruction ? findBot(botId) : undefined;
        if (chosen?.instruction && !bot) throw new Error(t('ask.chooseBot'));
        this.assertWritable(other);
        const at = new Date().toISOString();
        const job = bot && chosen ? this.askJob(other, bot, chosen.instruction!) : undefined;
        const changed = changeAsk(chatId, entryId, (a) => {
            if (a.answer) return false;
            a.answer = { option, at };
            if (job) a.run = { botId: job.to.botId, chatId: job.to.chatId, job: job.id, state: 'working' };
            return true;
        });
        if (!changed) throw new Error(t('ask.answered'));
        this.shareAsk(chatId, changed);
        const me = this.accountId;
        if (isRemotePerson(chatId)) this.remote.wrote(other, { kind: 'person_ask_answer', entryId, option, at });
        else if (!this.otherAccount(other, (m) => m.askAnswered(me, entryId, option))) this.toAccount(other, { kind: 'person_ask_answer', entryId, option, at });
        if (!job) return;
        addJob(job);
        this.entry(job.to.chatId, { id: job.id, role: 'user', text: job.full, ts: job.ts, from: job.from.botId });
        this.dispatchJob(job);
        this.sendJobs();
    }

    /**
     * The instruction of a card as a job like one between bots (message_bot), so it waits for a machine that is asleep
     * and its result survives a restart. The source is the person chat; deliverFeedback brings the result to the card.
     */
    private askJob(other: string, bot: Bot, instruction: string): StoredJob {
        const name = personName(other);
        return this.jobFor(bot, { botId: `person:${other}`, chatId: `p:${other}` }, instruction, `${t('prompt.askInstruction', { name })}\n\n${instruction}`, `${name}: `);
    }

    /** A job for a bot that no bot's turn gave: into its main chat, or a conversation of its own while that is busy. */
    private jobFor(bot: Bot, from: { botId: string; chatId: string }, full: string, content: string, prefix: string): StoredJob {
        const id = randomUUID();
        const machine = machineOfChat(bot, bot.id, this.online);
        let chatId = bot.id;
        let routeOnArrival = !!machine && machine !== config.machine && !jobQueue();
        if (!jobQueue() && ((machine === config.machine && this.mainBusy(bot.id)) || waitsForJob(bot.id))) {
            routeOnArrival = false;
            chatId = jobConversation(bot.id, id);
            this.nameConversation(chatId, full, prefix);
        }
        return {
            ...(routeOnArrival ? { routeOnArrival: true } : {}),
            id, from: { id, machine: config.machine, ...from, chain: [], chats: [] },
            to: { machine: machine ?? chatHomeOf(bot, chatId) ?? bot.machine, botId: bot.id, chatId },
            text: full.replace(/\s+/g, ' ').trim().slice(0, 200), ts: new Date().toISOString(), state: 'queued', content, full,
        };
    }

    /** The bot working on a card's instruction is done: the result waits on the card until the user releases it. */
    private askRunEnded(job: StoredJob, r: TurnResultData, stopped?: boolean, answeredIn?: string): void {
        const { chatId } = job.from;
        const entry = readHistory(chatId, Number.MAX_SAFE_INTEGER).findLast((e) => e.ask?.run?.job === job.id);
        const failed = stopped || !!r.error;
        const changed = entry && changeAsk(chatId, entry.id!, (a) => {
            if (a.run?.job !== job.id || a.run.state !== 'working') return false;
            a.run = { ...a.run, ...(answeredIn ? { chatId: answeredIn } : {}), state: failed ? 'failed' : 'done', result: (r.error || (stopped ? '' : r.text || t('ask.noText'))).slice(0, PERSON_ASK_LIMITS.result) };
            return true;
        });
        if (!changed) return;
        this.shareAsk(chatId, changed);
        const name = findBot(job.to.botId)?.name ?? job.to.botId;
        this.push({
            title: changed.ask.title, body: t(failed ? 'push.askFailed' : 'push.askDone', { bot: name, name: personName(personOf(chatId)) }),
            url: `/?chat=${encodeURIComponent(chatId)}`, tag: `ask:${changed.id}`,
        }, 'done', chatId);
    }

    /** The user sends the result of a card's instruction to the person who asked, or keeps it. */
    private releaseAskResult(chatId: string, entryId: string, send: boolean): void {
        const other = isPerson(chatId) ? personOf(chatId) : '';
        const e = other ? readEntry(chatId, entryId) : undefined;
        if (!e?.ask || e.ask.run?.state !== 'done') throw new Error(t('ask.notFound'));
        if (send) this.assertWritable(other);
        const changed = changeAsk(chatId, entryId, (a) => {
            if (a.run?.state !== 'done') return false;
            a.run = { ...a.run, state: send ? 'sent' : 'kept' };
            return true;
        });
        if (!changed) return;
        this.shareAsk(chatId, changed);
        if (send) this.postToPerson(other, { text: e.ask.run.result ?? '', askResult: entryId, replyTo: { id: entryId, from: `person:${other}`, text: e.ask.title } });
    }

    /** The other half of an answer, called in this account's context: only to a card this account sent, and once. */
    askAnswered(from: string, entryId: string, option: string | null): void {
        if (isBlocked(from)) return;
        const chatId = `p:${from}`;
        const e = readEntry(chatId, entryId);
        if (!e?.ask || (e.from ?? 'me') !== 'me') return;
        const chosen = option === null ? null : e.ask.options.find((o) => o.id === option);
        if (chosen === undefined) return;
        const changed = changeAsk(chatId, entryId, (a) => {
            if (a.answer) return false;
            a.answer = { option, at: new Date().toISOString() };
            return true;
        });
        if (!changed) return;
        this.shareAsk(chatId, changed);
        const name = personName(from);
        const text = chosen ? t(chosen.instruction ? 'ask.choseRunning' : 'ask.chose', { name, option: `${chosen.id}: ${chosen.label}` }) : t('ask.declined', { name });
        const { card } = changed.ask.source ?? {};
        if (card) {
            this.adviceCame(card.id, { from: chatId, question: card.question, at: new Date().toISOString(), text, ...(chosen ? { option: chosen.id } : {}) }, name);
            return;
        }
        this.push({ title: changed.ask.title, body: text, url: `/?chat=${encodeURIComponent(chatId)}`, tag: `ask:${entryId}` }, 'message', chatId);
        this.tellAsker(from, changed.ask, text, t('prompt.askAnswered', { name, title: changed.ask.title }));
    }

    /** A message says it is the result of a card: counts for one this account sent whose chosen option had an instruction, once. */
    private askResultArrived(from: string, message: HistoryEntry): void {
        const chatId = `p:${from}`;
        const e = readEntry(chatId, message.askResult!);
        const chosen = e?.ask?.answer && e.ask.options.find((o) => o.id === e.ask!.answer!.option);
        if (!e?.ask || (e.from ?? 'me') !== 'me' || !chosen?.instruction) return;
        const changed = changeAsk(chatId, e.id!, (a) => {
            if (a.resultAt) return false;
            a.resultAt = new Date().toISOString();
            return true;
        });
        if (!changed) return;
        this.shareAsk(chatId, changed);
        this.tellAsker(from, changed.ask, message.text, t('prompt.askResult', { name: personName(from), title: changed.ask.title }));
    }

    /** What came back on a card goes on in the chat of the bot that made it; `note` tells it whose words these are. */
    private tellAsker(from: string, ask: PersonAsk, text: string, note: string): void {
        const bot = ask.source && findBot(ask.source.botId);
        const chatId = ask.source?.chatId ?? '';
        if (!bot || !(chatId === bot.id || (isGroup(chatId) && findGroup(chatId.slice(2))) || findConversation(chatId))) return;
        // closed meanwhile: the bot goes on there, so it opens again
        if (bot.conversations?.some((c) => c.archived && `${bot.id}~${c.id}` === chatId)) {
            archiveConversation(chatId, false);
            this.sendBots();
            this.shareConfig();
        }
        const who = `person:${from}`;
        const { id: entryId } = this.record(chatId, { role: 'user', text, ts: new Date().toISOString(), from: who }, true);
        this.startTurn(bot, { chatId, from: who, text, content: `${note}\n\n${text}`, entryId });
    }

    /** Person route: from account `from` on another machine (the relay checked who may reach whom). */
    personInbound(from: string, data: PeerData): void {
        switch (data.kind) {
            case 'person_message':
                if (!canReach(this.accountId, from)) {
                    console.log(`person chat: message from ${from}, which this account does not reach: dropped`);
                    return;
                }
                this.fromPerson(from, data.entry, data.message, data.files);
                return;
            case 'person_like':
                if (canReach(this.accountId, from)) this.likeFromPerson(from, data.entryId, data.on, data.at);
                return;
            case 'person_delete':
                if (canReach(this.accountId, from)) this.deleteFromPerson(from, data.entryId);
                return;
            case 'person_read':
                if (canReach(this.accountId, from)) this.readByPerson(from, data.until);
                return;
            case 'person_ask_answer':
                if (canReach(this.accountId, from)) this.askAnswered(from, data.entryId, data.option);
                return;
            case 'setup_request': {
                // The account set up asks its admin, this account, for its setup
                const m = this.isAdmin() ? setupMessage(from) : null;
                if (m) this.toAccount(from, m, true);
                return;
            }
            case 'setup':
                this.receiveSetup(from, data);
                return;
        }
    }

    /** Whether this account may manage others (an admin on the relay); only admins keep setups. */
    private isAdmin(): boolean {
        return allPeople().some((p) => p.id === this.accountId && p.admin);
    }

    // ------------------------------------------------------------------ tasks.md (local/src/tasks-file.ts)
    // The app reads a bot's tasks.md here; a change the user asks for goes to the bot as a job in a conversation of its
    // own, since only the bot knows the rules of that file. After each turn of a bot whose tasks a browser looked at,
    // the file's time is compared, and a changed file goes to every browser.

    /** Bots whose tasks a browser asked for, with the time of the files sent last (tasksTime). */
    private tasksSeen = new Map<string, string>();
    /** The time of the tasks.md and of the goals.md beside it: either one changed is sent again. */
    private tasksTime(bot: Bot): string {
        return `${tasksMtime(bot)}|${goalsMtime(bot)}`;
    }
    /** Chats asked by "Evaluate" where their task stands: the end of that turn ticks nothing off. */
    private evalTurns = new Set<string>();
    /** Changes asked for that the bot is still writing, per bot. */
    private tasksPending = new Map<string, TaskChange[]>();

    /** `byUser`: the user just ticked a task, so a bot working in the folder meanwhile did not do it. */
    private sendTasks(bot: Bot, cid?: string, byUser = false): void {
        this.archiveTasks(bot);
        this.countTasks(bot, byUser ? '' : this.workingIn(bot.folder));
        // the time before the reading: a write in between is sent once more, never missed
        this.tasksSeen.set(bot.id, this.tasksTime(bot));
        const r = readTasks(bot);
        const g = readGoals(bot);
        this.watchTasks(bot);
        const c = bot.conversations?.find((x) => x.tasks && !x.archived);
        const work = Object.fromEntries((bot.conversations ?? []).filter((x) => x.task && !x.archived).map((x) => [x.task, `${bot.id}~${x.id}`]));
        const evaluating = (bot.conversations ?? []).filter((x) => x.task && x.taskEval && !x.archived).map((x) => x.task as string);
        // the plans of the folder, where the folder is on this machine
        const plans = !bot.machine || bot.machine === config.machine ? readPlans(bot) : [];
        this.send({
            type: 'tasks', botId: bot.id, ...(r.file ? { file: r.file, mtime: r.mtime } : {}), blocks: r.blocks,
            pending: this.tasksPending.get(bot.id) ?? [], ...(c ? { chatId: `${bot.id}~${c.id}` } : {}), work, ...(evaluating.length ? { evaluating } : {}),
            ...(plans.length ? { plans } : {}), goals: g.goals, ...(g.file ? { goalsFile: g.file } : {}),
        }, cid);
    }

    /** The one bot at work in a folder right now; '' when none or several are. */
    private workingIn(folder: string): string {
        const ids = new Set([...this.sessions.values()].filter((s) => working(s) && s.bot.folder === folder).map((s) => s.bot.id));
        return ids.size === 1 ? [...ids][0] : '';
    }

    /** Tasks done since the last look go into the bots' numbers (activity.ts); never in the way of what the user waits for. */
    private countTasks(bot: Bot, by: string): void {
        try {
            noteTasks(bot, by);
        } catch (e) {
            console.error(`activity: ${bot.id} tasks not counted: ${(e as Error).message}`);
        }
        this.careerNews();
    }

    /** Milestones and levels the bots just reached, to whoever looks at the app right now; nobody hears of them later. */
    private careerNews(): void {
        for (const n of takeCareerNews()) this.send({ type: 'career_news', ...n });
    }

    private activityShared = 0;

    /** The numbers to the other machines, at most once an hour; one that arrives gets them at once (updateAgents). */
    private shareActivity(): void {
        if (this.online.length < 2 || Date.now() - this.activityShared < ACTIVITY_SHARE_MS) return;
        this.activityShared = Date.now();
        this.peer({ kind: 'snapshot', snapshot: { bots: [], groups: [], routines: [], deleted: {}, push: [], activity: loadActivity() } });
    }

    /** The day each bot's old ticked tasks were last moved to its tasks-done.md. */
    private tasksArchived = new Map<string, string>();

    /**
     * Once a day per bot, when its tasks are sent: the tasks ticked off 14 days ago or longer move to the tasks-done.md
     * (wish of the user, 2026-12-06). Not while a bot of that folder works, since it may be writing the file; the next
     * send tries again. Only bots of this machine.
     */
    private archiveTasks(bot: Bot): void {
        const day = today();
        if (this.tasksArchived.get(bot.id) === day || (bot.machine && bot.machine !== config.machine)) return;
        if ([...this.sessions.values()].some((s) => working(s) && s.bot.folder === bot.folder)) return;
        this.tasksArchived.set(bot.id, day);
        try {
            const n = archiveTasksFile(bot, { title: t('tasks.archiveTitle'), intro: t('tasks.archiveIntro') }, day);
            if (n) console.log(`tasks: ${bot.id} ${n} done task(s) moved to the tasks-done.md`);
        } catch (e) {
            console.error(`tasks: ${bot.id} archive failed: ${(e as Error).message}`);
        }
    }

    /**
     * "Implement" on a task: a new conversation of the bot with the task's full text as the job, so the main chat stays
     * free and several tasks can run side by side. A task already handed over leads to its conversation instead.
     */
    private taskWork(bot: Bot, key: string, cid: string, evaluate = false, note = ''): void {
        const r = readTasks(bot);
        const task = r.blocks.flatMap((b) => b.tasks).find((x) => x.key === key);
        if (!r.file || !task) throw new Error(t('tasks.notFound'));
        const label = task.num ? `#${task.num} ${task.title}` : task.title;
        const { chatId, made, evaluated, working } = taskWorkConversation(bot.id, key, label, evaluate);
        // "Evaluate" (wish of the user, 2026-12-05): the chat opens with the task explained and weighed, questions
        // welcome, nothing implemented; "Implement" later goes on in the same chat with what was said there
        const params = { file: r.file, task: label, line: task.line, text: r.texts.get(key) || task.title, review: t('tasks.review') };
        // a note of the user with "Evaluate" makes the evaluation concrete; asked again in a chat that has one, it goes there
        const ask = evaluate && note.trim() ? `

${t('tasks.evaluateNote', { note: note.trim() })}` : '';
        // "Evaluate" on a card in progress or in review (wish of the user, 2026-12-11): the chat implementing it says
        // where it stands; that turn ends without ticking the task off
        const progress = evaluate && working;
        if (progress) this.evalTurns.add(chatId);
        const text = made && evaluate ? t('tasks.evaluate', params) + ask
            : progress ? t('tasks.evaluateProgress', params) + ask
            : evaluate && ask ? ask.trim()
            : made ? t(tasksAutoTick() ? 'tasks.workAuto' : 'tasks.work', params)
            : evaluated ? t(tasksAutoTick() ? 'tasks.workAfterEvalAuto' : 'tasks.workAfterEval', params) : '';
        if (text) {
            const { id: entryId } = this.record(chatId, { role: 'user', text, ts: new Date().toISOString(), from: 'me' }, true);
            this.sendBots();
            this.shareConfig();
            this.startTurn(findBot(bot.id) ?? bot, { chatId, from: 'me', text, content: text, entryId });
        }
        this.send({ type: 'task_work', botId: bot.id, key, chatId }, cid);
        this.sendTasks(findBot(bot.id) ?? bot);
    }

    /**
     * The chat working on a task ("Implement", task_work) ended: with nothing open for the user (no error, no stop, no
     * approval, no point of ask_user from this chat) the task is ticked off like a tap on its box (wish of the user,
     * 2026-12-04). A review that matters the bot asks for with ask_user (tasks.work tells it when), which keeps the card
     * in "Review"; once the user answers, the bot wakes, and the end of that turn ticks it off. Ticked already (the bot
     * did it itself): nothing to do.
     */
    private autoTick(s: BotSession, chatId: string, e: TurnResult): void {
        if (this.evalTurns.delete(chatId)) return;
        if (e.error || e.stopped || !isConversation(chatId) || !tasksAutoTick()) return;
        const bot = findBot(s.bot.id) ?? s.bot;
        const conv = bot.conversations?.find((c) => `${bot.id}~${c.id}` === chatId && !c.archived);
        const key = conv?.task;
        // a chat that only evaluates the task leaves it open
        if (!key || conv?.taskEval) return;
        if (loadTodos().some((x) => x.chatId === chatId && x.state === 'open')) return;
        if ([...this.approvals.values()].some((a) => a.approval.chatId === chatId) || lateQuestions().some((a) => a.chatId === chatId)) return;
        const task = readTasks(bot).blocks.flatMap((b) => b.tasks).find((x) => x.key === key);
        if (!task || task.checked || !tickTaskFile(bot, key, true)) return;
        console.log(`tasks: ${bot.id} ${key} ticked off after its chat ended`);
        if (this.tasksSeen.has(bot.id)) this.sendTasks(bot);
    }

    /** The backend wrote the bot's tasks.md itself (a point of ask_user): to the browsers that look at it. */
    private tasksChanged(botId: string): void {
        const bot = findBot(botId);
        if (bot && this.tasksSeen.has(botId)) this.sendTasks(bot);
    }

    /** Watchers of the folders whose tasks.md a browser looks at, per bot, with the folder watched and a pending send. */
    private tasksWatch = new Map<string, { folder: string; watcher: fs.FSWatcher; timer?: NodeJS.Timeout }>();

    /**
     * Changes from outside (the file edited by hand, a git pull, another tool) reach the board at once (wish of the
     * user, 2026-12-05), not only after the bot's next turn. The folder is watched, not the file: writers replace the
     * file by renaming (tickTaskFile, editors), which ends a watcher on the file itself. A burst of events is sent once,
     * and only when the file's time differs from what was sent; only bots of this machine, whose folder is here.
     */
    private watchTasks(bot: Bot): void {
        const had = this.tasksWatch.get(bot.id);
        if (had?.folder === bot.folder) return;
        if (had) this.unwatchTasks(bot.id);
        if (bot.machine && bot.machine !== config.machine) return;
        let watcher: fs.FSWatcher;
        try {
            watcher = fs.watch(bot.folder, { persistent: false }, (_event, name) => {
                if (name && !['tasks.md', GOALS_FILE].includes(String(name).toLowerCase())) return;
                const w = this.tasksWatch.get(bot.id);
                if (!w) return;
                if (w.timer) clearTimeout(w.timer);
                w.timer = setTimeout(() => {
                    w.timer = undefined;
                    const now = findBot(bot.id);
                    if (!now || now.folder !== w.folder) return this.unwatchTasks(bot.id);
                    if (this.tasksTime(now) !== this.tasksSeen.get(bot.id)) this.sendTasks(now);
                }, TASKS_WATCH_MS);
            });
        } catch {
            return;
        }
        watcher.on('error', () => this.unwatchTasks(bot.id));
        this.tasksWatch.set(bot.id, { folder: bot.folder, watcher });
    }

    private unwatchTasks(botId: string): void {
        const w = this.tasksWatch.get(botId);
        if (!w) return;
        if (w.timer) clearTimeout(w.timer);
        try {
            w.watcher.close();
        } catch { /* gone already */ }
        this.tasksWatch.delete(botId);
    }

    /** Any turn of the bot may have changed the file (the main chat too): a changed one goes to the browsers. */
    private tasksAfterTurn(s: BotSession): void {
        const id = s.bot.id;
        // the bot's tasks.md is the one on its own machine
        if (chatHomeOf(s.bot, s.key)) return;
        this.countTasks(findBot(id) ?? s.bot, id);
        if (!this.tasksSeen.has(id) || this.tasksTime(s.bot) === this.tasksSeen.get(id)) return;
        const bot = findBot(id);
        if (bot) this.sendTasks(bot);
    }

    /** The id of the open point of ask_user that the task `key` stands for; undefined for any other task. */
    private pointOf(bot: Bot, key: string): string | undefined {
        const task = readTasks(bot).blocks.flatMap((b) => (b.done ? [] : b.tasks)).find((x) => x.key === key && !x.checked);
        return task?.todo && loadTodos([bot]).some((x) => x.id === task.todo) ? task.todo : undefined;
    }

    private taskChange(bot: Bot, change: TaskChange): void {
        const r = readTasks(bot);
        if (change.action !== 'create' && !r.file) throw new Error(t('tasks.noFile'));
        // deleting is done here at once, like ticking (wish of the user, 2026-12-04); the pending mark goes with the list
        if (change.action === 'delete') {
            const point = this.pointOf(bot, change.key);
            if (point) this.resolveTodo(point, 'dropped', '');
            else if (!removeTaskFile(bot, change.key)) throw new Error(t('tasks.notFound'));
            this.sendTasks(bot);
            return;
        }
        const file = r.file ?? 'tasks.md';
        const line = 'key' in change ? r.blocks.flatMap((b) => b.tasks).find((x) => x.key === change.key)?.line ?? 0 : 0;
        const at = line ? t('tasks.atLine', { line }) : '';
        const job = change.action === 'add'
            ? t('tasks.add', { file, block: change.block, title: change.title }) + (change.due ? ` ${t('tasks.addDue', { due: change.due })}` : '')
                + (change.goal ? ` ${t('tasks.addGoal', { goal: change.goal })}` : '')
                + (change.quadrant ? ` ${t('tasks.addQuadrant', { quadrant: change.quadrant })}` : '')
                + (change.text?.trim() ? `\n\n${t('tasks.description')}\n${change.text.trim()}` : '')
            : change.action === 'create' ? t('tasks.create')
            : change.action === 'due' ? t(change.due ? 'tasks.due' : 'tasks.dueClear', { file, title: change.title, at, due: change.due })
            : change.action === 'assign' ? t(change.who.length ? 'tasks.assign' : 'tasks.assignClear', { file, title: change.title, at, who: change.who.join(', ') })
            : change.action === 'edit' ? [t('tasks.edit', { file, title: change.title, at }),
                ...(change.newTitle && change.newTitle !== change.title ? [t('tasks.editTitle', { title: change.newTitle })] : []),
                ...(change.text !== undefined ? [change.text.trim() ? `${t('tasks.editText')}\n${change.text.trim()}` : t('tasks.editTextClear')] : [])].join('\n\n')
            : t('tasks.move', { file, title: change.title, at, block: change.block });
        const text = change.action === 'create' ? job : `${job}\n\n${t('tasks.rules')}`;
        const had = bot.conversations?.some((c) => c.tasks && !c.archived);
        const chatId = tasksConversation(bot.id, t('tasks.conversationTitle'));
        // every job with fresh context: the file is the state, an old conversation about it only costs
        const s = this.sessions.get(chatId);
        if (!s || !working(s)) {
            s?.restart();
            setSessionId(chatId, undefined);
        }
        this.tasksPending.set(bot.id, [...(this.tasksPending.get(bot.id) ?? []), change]);
        const { id: entryId } = this.record(chatId, { role: 'user', text, ts: new Date().toISOString(), from: 'me' }, true);
        const fresh = findBot(bot.id) ?? bot;
        this.startTurn(fresh, { chatId, from: 'me', text, content: text, entryId }, () => {
            // done or failed: the file shows what came of it
            const left = (this.tasksPending.get(bot.id) ?? []).filter((x) => x.id !== change.id);
            if (left.length) this.tasksPending.set(bot.id, left);
            else this.tasksPending.delete(bot.id);
            const now = findBot(bot.id);
            if (now) this.sendTasks(now);
        });
        if (!had) {
            this.sendBots();
            this.shareConfig();
        }
        this.sendTasks(fresh);
    }

    // ------------------------------------------------------------------ Voice conversation (webapp/js/talk.js)
    // It runs in a conversation of its own on a fast model, with fresh context each time: the first message gets the
    // last messages of the main chat, and heavy work goes to the main chat with message_bot, on the bot's own model
    // with all its context. When the dialog ends, what was said goes to the main chat with its next message.

    /** Talk conversations started here, with the time each dialog began; `seeded`: its first message had the context. */
    private talks = new Map<string, { since: string; seeded: boolean }>();

    /** The chat the voice conversation runs in; a new dialog in the talk conversation starts with fresh context. */
    private startTalk(botId: string): string {
        const bot = findBot(botId);
        if (!bot) throw new Error(t('errors.botNotFoundId', { bot: botId }));
        if (bot.talkFast === false || engineOf(bot.model) !== 'claude') return bot.id;
        const chatId = talkConversation(bot.id, t('talk.conversationTitle'));
        const s = this.sessions.get(chatId);
        if (!s || !working(s)) {
            s?.restart();
            setSessionId(chatId, undefined);
        }
        this.talks.set(chatId, { since: new Date().toISOString(), seeded: false });
        this.sendBots();
        this.shareConfig();
        return chatId;
    }

    /** What goes in front of a message: in a fresh dialog the main chat's last messages, in the main chat a dialog's recap. */
    private talkContext(bot: Bot, chatId: string): string {
        const talk = this.talks.get(chatId);
        if (talk && !talk.seeded) {
            talk.seeded = true;
            const excerpt = transcript(readHistory(bot.id, 12));
            return `${t('prompt.talkStart', { main: bot.id })}${excerpt ? `\n\n${t('prompt.talkMain')}\n${excerpt}` : ''}\n\n---\n\n`;
        }
        if (chatId !== bot.id) return '';
        const recaps = readJson<Record<string, string>>('talk-recaps.json', {});
        const recap = recaps[bot.id];
        if (!recap) return '';
        delete recaps[bot.id];
        writeJson('talk-recaps.json', recaps);
        return `${t('prompt.talkRecap')}\n${recap}\n\n---\n\n`;
    }

    /** The dialog ended: its messages wait for the main chat's next message, and the main chat says so. */
    private endTalk(chatId: string): void {
        // only a dialog started here: after a restart its beginning is unknown, and a second end must not repeat it
        const talk = this.talks.get(chatId);
        if (!talk || !isTalkConversation(chatId)) return;
        this.talks.delete(chatId);
        const said = readHistory(chatId, 80).filter((e) => e.ts >= talk.since && (e.role === 'user' || e.role === 'assistant') && e.text?.trim());
        if (!said.length) return;
        const botId = botIdOf(chatId);
        const recaps = readJson<Record<string, string>>('talk-recaps.json', {});
        recaps[botId] = [recaps[botId], transcript(said)].filter(Boolean).join('\n\n').slice(-12_000);
        writeJson('talk-recaps.json', recaps);
        this.entry(botId, { role: 'event', text: t('events.talkDone', { count: String(said.length) }), ts: new Date().toISOString() });
    }

    // ------------------------------------------------------------------ Hosting targets and the gate (hosting.ts, hosting-gate.ts)

    private readonly gate = new HostingGate({
        session: (key) => {
            const s = this.sessions.get(key);
            return s ? { botId: s.bot.id, chatId: s.currentTurn?.chatId ?? null } : null;
        },
        token: (target) => {
            const e = target.vaultEntryId ? vaultEntries().find((x) => x.id === target.vaultEntryId) : undefined;
            return e ? fieldsOf(e)[0]?.value ?? '' : '';
        },
        approve: async (key, summary, detail, signal) => {
            const s = this.sessions.get(key);
            const turn = s?.currentTurn;
            if (!s || !turn) return false;
            const r = await this.approval(s, turn, GATE_TOOL, { summary, detail }, signal);
            return r.behavior === 'allow';
        },
        note: (key, text) => {
            const s = this.sessions.get(key);
            const chatId = s?.currentTurn?.chatId;
            if (chatId) this.entry(chatId, { role: 'event', text, ts: new Date().toISOString() });
        },
        redact: (text) => redact(text),
        ordersChanged: () => {
            this.sendHosting();
            this.shareConfig();
        },
    });

    /** The gate runs while the account has a target; sessions started before it get its addresses with a reload. */
    private ensureGate(): void {
        if (!loadTargets().length || this.gate.port) return;
        this.gate.start().then(
            (port) => {
                console.log(`hosting: gate on 127.0.0.1:${port}`);
                for (const s of this.sessions.values()) s.reload();
            },
            (e: Error) => console.log(`hosting: gate does not start (${e.message})`),
        );
    }

    /** A new bot for the role, in the machine's folder for bots. */
    private createCloudAgent(): Bot {
        const name = t('hosting.agentName');
        const taken = loadBots().find((b) => b.name.toLowerCase() === name.toLowerCase());
        if (taken) return taken;
        const folder = createFolder('cloud-agent', undefined, true);
        const bot = saveBot({ id: '', name, area: t('hosting.agentArea'), role: t('hosting.agentRole'), folder, model: 'default', tone: t('hosting.agentTone'), avatar: '', approval: 'risky', machine: config.machine });
        this.botSaved(undefined, bot);
        return bot;
    }

    /**
     * Makes a bot the account's cloud agent: the mark moves to it, it may use every target with a list of bots, and the
     * hosting skills are copied into its folder (overwritten: an update of OpenFolk brings new ones). Its chat says so.
     */
    private setCloudAgent(bot: Bot): void {
        if (bot.machine !== config.machine) throw new Error(t('errors.runsElsewhere', { bot: bot.name, where: bot.machine.toUpperCase() }));
        const bots = loadBots();
        const now = new Date().toISOString();
        for (const b of bots) {
            if (b.id === bot.id ? b.cloudAgent : b.cloudAgent) {
                if (b.id !== bot.id) Object.assign(b, { cloudAgent: undefined, updatedAt: now });
            }
            if (b.id === bot.id) Object.assign(b, { cloudAgent: true, updatedAt: now });
        }
        saveBots(bots);
        let targets = 0;
        for (const x of loadTargets()) {
            if (x.bots && !x.bots.includes(bot.id)) { saveTarget({ ...x, bots: [...x.bots, bot.id] }); targets++; }
        }
        const skills = installHostingSkills(bot.folder);
        console.log(`hosting: ${bot.name} is the cloud agent (${skills.length} skills, allowed on ${targets} more target(s))`);
        this.entry(bot.id, { role: 'event', text: t('events.cloudAgent', { name: bot.name, skills: skills.join(', ') }), ts: now });
        for (const s of this.sessions.values()) if (s.bot.id === bot.id || s.bot.cloudAgent) { s.bot = findBot(s.bot.id) ?? s.bot; s.reload(); }
        this.sendBots();
        this.sendHosting();
        this.shareConfig();
    }

    /** hosting_targets: what the bot may use, with the gate's variable per target. */
    private hostingTargets(s: BotSession): ToolText {
        const mine = loadTargets().filter((x) => mayUse(x, s.bot.id));
        if (!mine.length) return toolText('You may use no hosting target. The user adds one under Setup > Hosting or allows you on an existing one; ask with ask_user.', true);
        const lines = mine.map((x) => {
            const cost = runningCost(x.id);
            const l = x.limits;
            return `- ${x.id} "${x.label}": ${x.kind}/${x.provider}${x.domain ? `, domain ${x.domain}` : ''}${x.parentId ? `, on ${x.parentId}` : ''}; orders that cost: ${l.paidOrders}${l.monthlyBudgetEur ? ` up to ${l.monthlyBudgetEur} €/month` : ''}; `
                + `delete ${l.deleteNeedsApproval ? 'asks' : 'free'}; running through OpenFolk ${cost.eur.toFixed(2)} €/month (${cost.count}); last check ${x.check ? `${x.check.ok ? 'ok' : 'failed'}: ${x.check.detail}` : 'none'}; `
                + (apiOf(x) ? `variable ${variableOf(x)} (API base, e.g. $${variableOf(x)}/servers)` : 'no API address');
        });
        return toolText(`Hosting targets you may use:\n${lines.join('\n')}\nThe variables are set in your process; a new target reaches you from your next turn on.`);
    }

    /** hosting_target_add: a target the cloud agent set up, its token from a file of the bot's folder, straight into the vault. */
    private hostingTargetAdd(s: BotSession, a: { label: string; provider: string; api_url?: string; token_from_file: string; parent?: string; domain?: string }): ToolText {
        if (!s.bot.cloudAgent) return toolText('Only the cloud agent registers hosting targets.', true);
        const file = path.resolve(s.bot.folder, a.token_from_file);
        if (!isUnder(file, s.bot.folder)) return toolText(`${a.token_from_file} is not inside your folder.`, true);
        let token: string;
        try {
            token = fs.readFileSync(file, 'utf8').trim();
        } catch {
            return toolText('That file does not exist.', true);
        }
        if (token.length < 6) return toolText('The file holds no token.', true);
        if (a.parent && !findTarget(a.parent)) return toolText(`There is no target ${a.parent}.`, true);
        let target: HostingTarget;
        try {
            target = saveTarget({ id: '', provider: a.provider as HostingTarget['provider'], label: a.label, ...(a.api_url ? { apiUrl: a.api_url } : {}), bots: [s.bot.id], ...(a.domain ? { domain: a.domain } : {}), ...(a.parent ? { parentId: a.parent } : {}), limits: { paidOrders: 'ask', deleteNeedsApproval: true } });
        } catch (e) {
            return toolText(e instanceof HostingError ? t('hosting.invalid', { what: e.message }) : (e as Error).message, true);
        }
        this.storeHostingToken(target, token);
        fs.rmSync(file, { force: true });
        console.log(`hosting: ${target.label} (${target.provider}) registered by ${s.bot.id}`);
        this.entry(s.currentTurn?.chatId ?? s.bot.id, { role: 'event', text: t('events.hostingAdded', { bot: s.bot.name, label: target.label }), ts: new Date().toISOString() });
        this.hostingChanged();
        void this.checkHosting(findTarget(target.id) ?? target);
        return toolText(`Registered "${target.label}" as ${target.id}; its token is in the vault and the file is deleted. From your next turn on its address is in ${variableOf(target)}; the user sees it under Setup > Hosting and may allow other bots.`);
    }

    /** The variables of the targets a session's bot may use: the gate's address per target. */
    hostingEnv(s: BotSession): Record<string, string> {
        if (!this.gate.port) return {};
        return Object.fromEntries(loadTargets().filter((x) => mayUse(x, s.bot.id) && apiOf(x)).map((x) => [variableOf(x), this.gate.urlOf(s.key, x.id)]));
    }

    private sendHosting(cid?: string, created?: string): void {
        const targets = this.mayVault() ? loadTargets() : [];
        const costs = Object.fromEntries(targets.map((x) => [x.id, runningCost(x.id)]));
        this.send({ type: 'hosting', targets, orders: this.mayVault() ? loadOrders() : [], costs, ...(created ? { created } : {}) }, cid);
    }

    /** Targets changed: the list to the browsers (the new id to the one that made it), the gate, the sessions' variables. */
    private hostingChanged(created?: { cid: string; id: string }, local = true): void {
        if (created) this.sendHosting(created.cid, created.id);
        this.sendHosting();
        this.ensureGate();
        for (const s of this.sessions.values()) s.reload();
        if (local) this.shareConfig();
    }

    /** The token of a target: a vault entry marked `gate`, for no bot (bots: [] for older backends). */
    private storeHostingToken(target: HostingTarget, token: string): void {
        const old = target.vaultEntryId ? vaultEntries().find((x) => x.id === target.vaultEntryId) : undefined;
        const saved = saveVaultEntry({
            id: old?.id ?? '', name: old?.name ?? `HOSTING_${target.id.toUpperCase()}_TOKEN`, note: t('hosting.tokenNote', { label: target.label }), bots: [],
            title: target.label, url: PROVIDERS[target.provider].site, value: token.trim(), gate: target.id,
        });
        if (saved.id !== target.vaultEntryId) patchTarget(target.id, { vaultEntryId: saved.id });
        this.vaultChanged();
    }

    /** A new label: the token's entry is called the same. */
    private renameHostingToken(target: HostingTarget): void {
        const old = vaultEntries().find((x) => x.id === target.vaultEntryId);
        if (!old || old.title === target.label) return;
        saveVaultEntry({ id: old.id, name: old.name, note: old.note, bots: [], title: target.label });
        this.vaultChanged();
    }

    /** "Check connection": the result on the target, for every browser; Hetzner also ends orders gone by hand. */
    private async checkHosting(target: HostingTarget): Promise<void> {
        const e = target.vaultEntryId ? vaultEntries().find((x) => x.id === target.vaultEntryId) : undefined;
        const token = e ? fieldsOf(e)[0]?.value ?? '' : '';
        const r = await checkTarget(target, token);
        if (r.ok && target.provider === 'hetzner') {
            const api = apiOf(target);
            await this.gate.reconcile(target, async (p) => (await fetch(api + p, { headers: { accept: 'application/json', ...PROVIDERS.hetzner.auth(token) }, signal: AbortSignal.timeout(15_000) })).json());
        }
        patchTarget(target.id, { check: { at: new Date().toISOString(), ok: r.ok, detail: redact(r.detail).slice(0, 200) } });
        console.log(`hosting: ${target.label} checked (${r.ok ? 'ok' : r.detail})`);
        this.sendHosting();
        this.shareConfig();
    }

    // ------------------------------------------------------------------ "For you to do" (todos.ts)

    private sendTodos(cid?: string): void {
        this.send({ type: 'todos', list: loadTodos() }, cid);
    }

    /** explain: a note of the explain mode as an event of the chat; the apps show it apart, older ones as a plain line. */
    private explain(s: BotSession, a: { text: string; when: 'before' | 'after' }): ToolText {
        if (!explainMode()) return toolText('The explain mode is off; just answer as usual.', true);
        const chatId = s.currentTurn?.chatId ?? s.key;
        this.record(chatId, { role: 'event', text: a.text.trim(), ts: new Date().toISOString(), botId: s.bot.id, explain: a.when }, true);
        return toolText('Shown to the user beside the chat. Go on; do not repeat it in your answer.');
    }

    /** ask_user: the point goes on the list, as a line in the chat and with a push while it is open. */
    private askUser(s: BotSession, a: AskUserArgs, signal?: AbortSignal): ToolText | Promise<ToolText> {
        const chatId = s.currentTurn?.chatId ?? s.key;
        if (a.wait) return this.askAndWait(s, a, signal);
        if (isGroup(chatId) || isPerson(chatId)) return toolText('In a group ask_user works with wait=true only, in a person chat not at all.', true);
        const job = s.currentTurn?.job;
        let todo: Todo;
        let quiet = false;
        try {
            const items = a.items?.length ? itemsOf(a.items, redact) : undefined;
            const old = a.replaces ? loadTodos().find((x) => x.id === a.replaces) : undefined;
            todo = addTodo({ botId: s.bot.id, chatId, title: redact(a.title), steps: redact(a.steps), ...(items ? { items } : {}), ...(a.link ? { link: a.link } : {}), ...(a.blocks ? { blocks: true } : {}), ...(job ? { origin: { botId: job.botId, chatId: job.chatId } } : {}) }, new Date(), a.replaces);
            if (a.info?.trim()) noteInfo(todo.id, redact(a.info).trim().slice(0, TODO_ITEM_LIMITS.info));
            // nothing new on it, only less: the user need not hear of it
            quiet = !!old?.items && !!todo.items && todo.items.every((x) => old.items?.some((y) => JSON.stringify({ ...y, n: 0 }) === JSON.stringify({ ...x, n: 0 })));
        } catch (e) {
            return toolText((e as Error).message, true);
        }
        console.log(`todo: ${todo.id} by ${s.bot.id}${todo.blocks ? ' (blocks)' : ''}${a.replaces ? ` instead of ${a.replaces}` : ''}`);
        if (a.replaces) this.send({ type: 'todo_gone', id: a.replaces });
        this.record(chatId, { role: 'event', text: t(a.replaces ? 'events.todoReplaced' : 'events.todoAsked', { bot: s.bot.name, title: todo.title }) + (todo.steps ? `\n\n${todo.steps}` : '') + (todo.link ? `\n\n${todo.link}` : ''), ts: todo.createdAt, todo: todo.id, ...(todo.items ? { todoItems: todo.items.length } : {}) }, true);
        this.sendTodos();
        this.tasksChanged(s.bot.id);
        if (!quiet) this.pushRequest({ title: t('push.todo', { bot: s.bot.name }), body: todo.title, url: `/?chat=${encodeURIComponent(chatId)}`, tag: todo.id }, 'approval', chatId, () => loadTodos().some((x) => x.id === todo.id && x.state === 'open'));
        return toolText(`On the user's list as ${todo.id}. ${todo.blocks
            ? 'This job waits for it: end your answer now and say in one sentence what you wait for; when the user answers, you get a new message here and go on.'
            : 'Go on with what you can do meanwhile; the answer comes as a new message here.'}${todo.items
            ? ` The answer lists every item as JSON with its decision; what is "unanswered" is not released.` : ''}${a.replaces
            ? ` ${a.replaces} is gone; what the user had decided there stays for items that are exactly the same.` : ''}`);
    }

    /**
     * ask_user with wait=true: the same card as the engines' own question tools (AskUserQuestion), with what those lack:
     * a word on what it is about and the background for whoever is unsure. Everything after the card is theirs too.
     */
    private async askAndWait(s: BotSession, a: AskUserArgs, signal?: AbortSignal): Promise<ToolText> {
        const turn = s.currentTurn;
        if (!turn || isPerson(turn.chatId)) return toolText('There is no turn to wait in here; ask without wait.', true);
        if (!a.items?.length || a.items.some((x) => !x.options?.length)) return toolText('wait=true needs items, each with options. A wording to release or something to do goes without wait.', true);
        let items: TodoItem[];
        try {
            items = itemsOf(a.items, redact);
        } catch (e) {
            return toolText((e as Error).message, true);
        }
        if (new Set(items.map((x) => x.title)).size < items.length) return toolText('Two items have the same title; the answers go by title, so make them different.', true);
        const { items: given } = a;
        const lead = [redact(a.steps).trim(), a.link ?? ''].filter(Boolean).join('\n\n');
        const info = redact(a.info ?? '').trim();
        const questions: Question[] = items.map((x, i) => ({
            question: x.title, header: '', multiSelect: given[i].multi === true,
            options: x.options!.map((o) => ({ label: o.label, description: o.hint ?? '' })),
            ...mapped('context', [i ? '' : lead, x.context]), ...mapped('info', [x.info, i ? '' : info]),
            ...(x.recommended ? { recommended: x.options!.find((o) => o.id === x.recommended)!.label } : {}),
        }));
        // Nobody waits any more once the turn is over or the engine gave up on the call (its own time limit): then the
        // question stays open like one answered late, and the answer comes as a new message instead of being lost
        const over = new AbortController();
        const stop = () => over.abort();
        signal?.addEventListener('abort', stop, { once: true });
        const watch = setInterval(() => { if (s.currentTurn !== turn) stop(); }, 1000);
        watch.unref();
        const r = await this.approval(s, turn, 'AskUserQuestion', { questions }, over.signal).finally(() => clearInterval(watch));
        if (r.behavior !== 'allow') return toolText(r.message || 'The user did not answer.', true);
        const answers = (r.updatedInput?.answers ?? {}) as Record<string, string>;
        return toolText(items.map((x) => `${x.id}. ${x.title}: ${answers[x.title] || '(no answer)'}`).join('\n'));
    }

    // ------------------------------------------------------------------ An open question: later, more about it, advice (asks.ts)

    /** The open question or point `id` with the bot that asked. */
    private openAsk(id: string): { bot: Bot; chatId: string; title: string; late?: Approval; todo?: Todo } {
        const late = lateQuestions().find((a) => a.id === id);
        const todo = late ? undefined : loadTodos().find((x) => x.id === id);
        const bot = findBot(late?.botId ?? todo?.botId ?? '');
        if (!bot || !(late || todo)) throw new Error(t('errors.approvalDone'));
        return { bot, chatId: (late ?? todo)!.chatId, title: late ? late.questions?.[0]?.question ?? '' : todo!.title, late, todo };
    }

    /** The card as it is now, to every browser. */
    private resendAsk(id: string): void {
        const late = lateQuestions().find((a) => a.id === id);
        if (!late) {
            this.sendTodos();
            return;
        }
        this.send({ type: 'approval', approval: { ...late, ...(this.approvals.has(id) ? { late: undefined } : {}), ...askExtras(id) } });
    }

    /** Off the user's way until they come back to it, without a reminder; the bot waiting for it goes on with what does not hang on it. */
    private putOff(id: string, on: boolean): void {
        if (id.startsWith('p:')) {
            deferAsk(id, on);
            this.sendPersonAsks();
            return;
        }
        this.openAsk(id);
        deferAsk(id, on);
        const waiting = this.approvals.get(id);
        if (!on || !waiting) {
            this.resendAsk(id);
            return;
        }
        waiting.settle({
            behavior: 'deny',
            message: 'The user put this question off until later. It stays open on their list, and the answer comes as a new message in this chat. Do not ask it again, do not decide it yourself '
                + 'and do nothing that hangs on it. Go on with everything that does not; if there is nothing left, end your turn and say in one sentence what waits.',
        }, t('asks.deferred'));
    }

    /** The user asks back: the bot explains in its chat, the card stays open meanwhile. */
    private askMore(id: string, text: string): void {
        const { bot, chatId, title } = this.openAsk(id);
        const said = t('asks.moreAbout', { title, text });
        const ts = new Date().toISOString();
        const { id: entryId } = this.record(chatId, { role: 'user', from: 'me', text: said, ts }, true);
        const waiting = this.approvals.get(id);
        if (waiting) {
            waiting.settle({
                behavior: 'deny',
                message: `The user asks back before answering: ${text}\n\nExplain it now in this chat, briefly and in plain words, then end your turn. The question stays open on their screen: do not ask it again and `
                    + 'do not act on any of the options; the answer comes as a new message.',
            }, t('asks.askedBack'));
            return;
        }
        this.reopen(bot, chatId);
        this.startTurn(bot, { chatId, from: 'me', text: said, content: `${said}\n\n${t('prompt.askMore', { id })}`, entryId });
    }

    /**
     * The card goes to a new chat of its bot (wish of the user, 2027-01-01). Nothing runs there until the user answers or
     * writes; the bot then gets what was asked and where (movedNote). A bot still waiting for the answer stops waiting.
     */
    private askToNewChat(id: string, cid: string): void {
        const { bot, chatId: from, title, late, todo } = this.openAsk(id);
        // tapped twice, or moved on another device meanwhile
        if ((late ?? todo)!.askedIn) {
            this.send({ type: 'ask_moved', id, chatId: from }, cid);
            return;
        }
        const old = readHistory(from, Number.MAX_SAFE_INTEGER);
        const entryId = (todo ? old.find((e) => e.todo === id) : old.findLast((e) => e.ts <= late!.ts))?.id;
        const about = todo ? [todo.title, todo.steps, todo.info].filter(Boolean).join('\n\n')
            : (late!.questions ?? []).map((q) => askedText(askedInChat([q], q.question)!)).join('\n\n');
        const to = createConversation(bot.id);
        stayWith(bot, from, to);
        renameConversation(to, titleFrom(title));
        this.approvals.get(id)?.settle({
            behavior: 'deny',
            message: 'The user took this question to a new chat of yours and answers it there; what hangs on it goes on there, not here. Do not ask it again, do not decide it yourself '
                + 'and do nothing that hangs on it. Go on with everything that does not; if there is nothing left, end your turn in one sentence.',
        }, t('asks.movedOut'));
        if (todo) moveTodo(id, to);
        else saveLateQuestions(lateQuestions().map((a) => (a.id === id ? { ...a, chatId: to, askedIn: from } : a)));
        // the work goes on where the answer comes, unless the old chat still waits for another one
        if (!lateQuestions().some((a) => a.chatId === from) && !loadTodos().some((x) => x.chatId === from)) passTask(from, to);
        const ts = new Date().toISOString();
        const name = findConversation(from)?.title || (isGroup(from) ? findGroup(from.slice(2))?.name : undefined) || bot.name;
        this.entry(to, { role: 'event', text: t('events.askFrom', { chat: name }), ts, askMoved: { from, ...(entryId ? { entryId } : {}), about } });
        if (todo) this.entry(to, { role: 'event', text: t('events.todoAsked', { bot: bot.name, title }) + (todo.steps ? `\n\n${todo.steps}` : '') + (todo.link ? `\n\n${todo.link}` : ''), ts, todo: id, ...(todo.items ? { todoItems: todo.items.length } : {}) });
        this.entry(from, { role: 'event', text: t('events.askMovedOut', { title }), ts, askMoved: { to } });
        console.log(`ask: ${id} goes on in ${to}`);
        this.sendBots();
        this.shareConfig();
        this.resendAsk(id);
        this.tasksChanged(bot.id);
        this.send({ type: 'ask_moved', id, chatId: to }, cid);
    }

    /** Asks the lead of the bots or a person for advice on one question; the answer lands on the card, the user decides. */
    private passOn(id: string, which: string, to: string): void {
        const { bot, chatId, late, todo } = this.openAsk(id);
        const q = late ? askedInChat(late.questions ?? [], which) : askedOnPoint(todo!, which);
        if (!q) throw new Error(t('asks.nothingToAdvise'));
        const at = new Date().toISOString();
        if (to !== 'lead') {
            if (!isPerson(to)) throw new Error(t('people.unreachable', { name: to }));
            // a wording has no options of its own: fine as it is, or not
            const options = q.options.length ? q.options : [{ id: 'A', label: t('asks.wordingYes') }, { id: 'B', label: t('asks.wordingNo') }];
            const long = q.title.length > PERSON_ASK_LIMITS.title;
            const ask = cleanAsk({ title: long ? `${q.title.slice(0, PERSON_ASK_LIMITS.title - 1)}…` : q.title, text: [long ? q.title : '', q.text].filter(Boolean).join('\n\n'), info: q.info, options });
            if (!ask) throw new Error(t('asks.nothingToAdvise'));
            this.postToPerson(personOf(to), { text: askText(ask), ask: { ...ask, source: { botId: bot.id, chatId, card: { id, question: q.question } } } });
            putAdvice(id, { from: to, question: q.question, pending: true, at });
            this.resendAsk(id);
            return;
        }
        const lead = findBot(loadSettings().lead || '');
        if (!lead || lead.id === bot.id) throw new Error(t('asks.noLead'));
        const full = [
            t('asks.passedOn', { bot: bot.name, title: q.title }), askedText({ ...q, title: '' }),
        ].filter(Boolean).join('\n\n');
        const job = this.jobFor(lead, { botId: bot.id, chatId: `${ADVICE_FROM}${id}` }, full, `${t('prompt.askAdvice', { bot: bot.name })}\n\n${full}`, `${bot.name}: `);
        putAdvice(id, { from: lead.id, question: q.question, pending: true, job: job.id, at });
        addJob(job);
        this.entry(job.to.chatId, { id: job.id, role: 'user', text: full, ts: job.ts, from: bot.id });
        this.dispatchJob(job);
        this.sendJobs();
        this.resendAsk(id);
    }

    private adviceFromBot(job: StoredJob, r: TurnResultData, stopped?: boolean): void {
        const id = job.from.chatId.slice(ADVICE_FROM.length);
        const asked = askExtras(id).advice?.find((x) => x.job === job.id);
        // answered meanwhile, or asked again: this advice is for nobody
        if (!asked) return;
        if (stopped || r.error || !r.text.trim()) {
            dropAdvice(id, asked.from, asked.question);
            this.resendAsk(id);
            return;
        }
        let options: AskedFor['options'] = [];
        try {
            const { late, todo } = this.openAsk(id);
            options = (late ? askedInChat(late.questions ?? [], asked.question) : askedOnPoint(todo!, asked.question))?.options ?? [];
        } catch {
            forgetAsk(id);
            return;
        }
        const { option, text } = advisedOption(r.text, options);
        this.adviceCame(id, { from: asked.from, question: asked.question, at: new Date().toISOString(), text: text.slice(0, ADVICE_MAX), ...(option ? { option } : {}) }, findBot(asked.from)?.name ?? asked.from);
    }

    private adviceCame(id: string, advice: AskAdvice, name: string): void {
        let ask: ReturnType<BotManager['openAsk']>;
        try {
            ask = this.openAsk(id);
        } catch {
            return;
        }
        putAdvice(id, advice);
        this.resendAsk(id);
        this.pushRequest({ title: t('push.askAdvice', { name }), body: ask.title, url: `/?chat=${encodeURIComponent(ask.chatId)}`, tag: ask.late ? `approval-${id}` : id }, 'approval', ask.chatId);
    }

    /** "Always decide like this": question and answer as a fact of the bot, to be seen and deleted on its page. */
    private keepDecisions(a: Approval, f: Extract<ClientFrame, { type: 'approval_reply' }>): boolean {
        let kept = false;
        for (const q of a.questions ?? []) {
            const answer = redact(f.answers?.[q.question] ?? '').trim();
            if (!answer || !f.keep?.includes(q.question)) continue;
            const location: KnowledgeLocation = { scope: 'bot', key: a.botId };
            const base = factName(`${t('asks.factName')} ${q.header || q.question}`);
            let name = base;
            // another question of a similar name keeps its own fact, the same one is replaced
            for (let n = 2; readFact(location, name) && !readFact(location, name)!.text.includes(q.question); n++) name = `${base}-${n}`;
            try {
                saveFact(location, { name, type: 'workstyle', description: t('asks.factAbout', { question: q.question, answer }), text: t('asks.factText', { question: q.question, answer, date: today() }) });
                kept = true;
            } catch (e) {
                console.log(`asks: decision of ${a.botId} not kept: ${(e as Error).message}`);
            }
        }
        if (kept) this.knowledgeChanged([{ scope: 'bot', key: a.botId }]);
        return kept;
    }

    /** The cards of other people not answered yet; one answered or deleted on any machine leaves the file here. */
    private sendPersonAsks(cid?: string): void {
        const known = readJson<{ chatId: string; entryId: string }[]>(PERSON_ASKS_FILE, []);
        const list = known.flatMap((x) => {
            const e = readEntry(x.chatId, x.entryId);
            return e?.ask && !e.ask.answer && !e.deletedAt ? [{ ...x, ts: e.ts, ask: e.ask, ...askExtras(`${x.chatId}/${x.entryId}`) }] : [];
        });
        if (list.length < known.length) {
            for (const x of known) if (!list.some((y) => y.entryId === x.entryId)) forgetAsk(`${x.chatId}/${x.entryId}`);
            writeJson(PERSON_ASKS_FILE, list.map(({ chatId, entryId }) => ({ chatId, entryId })));
        }
        this.send({ type: 'person_asks', list }, cid);
    }

    /** A chat closed meanwhile opens again when its bot goes on there. */
    private reopen(bot: Bot, chatId: string): void {
        if (!bot.conversations?.some((c) => c.archived && `${bot.id}~${c.id}` === chatId)) return;
        archiveConversation(chatId, false);
        this.sendBots();
        this.shareConfig();
    }

    /** ask_user_withdraw: an open card of the bot, or some items of it, is settled without the user; they see a line, no push. */
    private withdrawAsk(s: BotSession, a: { card: string; items?: string[]; reason?: string }): ToolText {
        let r: ReturnType<typeof withdrawTodo>;
        try {
            r = withdrawTodo(a.card.trim(), s.bot.id, a.items);
        } catch (e) {
            return toolText((e as Error).message, true);
        }
        console.log(`todo: ${r.todo.id} ${r.left ? `${r.items.length} item(s) withdrawn, ${r.left} left` : 'withdrawn'}`);
        const reason = redact(a.reason ?? '').replace(/\s+/g, ' ').trim();
        const text = t(r.left ? 'events.todoItemsWithdrawn' : 'events.todoWithdrawn', { bot: s.bot.name, title: r.todo.title, items: r.items.map((x) => `${x.n}. ${x.title}`).join('; ') });
        this.record(r.todo.chatId, { role: 'event', text: text + (reason ? ` – ${reason}` : ''), ts: new Date().toISOString() }, false);
        if (!r.left) this.send({ type: 'todo_gone', id: r.todo.id });
        this.sendTodos();
        this.tasksChanged(s.bot.id);
        return toolText(r.left ? `Withdrawn: ${r.items.map((x) => x.id).join(', ')}. ${r.left} item(s) left on ${r.todo.id}, with the decisions made so far.` : `${r.todo.id} is withdrawn; no answer to it will come.`);
    }

    /**
     * The person answered a point: a line in the bot's chat, and the bot (and a bot that gave it the job) wakes with it.
     * Dropped without a word and with no job waiting it wakes nobody: the line stays, the next message tells the bot.
     */
    private resolveTodo(id: string, state: 'done' | 'dropped', answer: string, items?: TodoItemAnswer[]): void {
        const todo = resolveTodo(id, state, redact(answer), items, redact);
        if (!todo) {
            this.send({ type: 'todo_gone', id });
            this.sendTodos();
            return;
        }
        const ts = new Date().toISOString();
        const head = t(state === 'done' ? 'events.todoDone' : 'events.todoDropped', { title: todo.title, id: todo.id }) + (todo.answer ? ` – ${todo.answer}` : '')
            + (todo.results ? `\n\n${countText(todo.results)}` : '');
        const said = head + (todo.results ? `\n\n${resultLines(todo.results)}` : '');
        // every item with its decision, exact enough to act on; without the items here nothing is released
        const each = todo.results ? `\n\n${t('prompt.todoItems')}\n\`\`\`json\n${resultJson(todo, todo.results)}\n\`\`\``
            : todo.itemCount ? `\n\n${t('prompt.todoItemsMissing', { n: String(todo.itemCount) })}` : '';
        console.log(`todo: ${todo.id} ${state}`);
        this.sendTodos();
        this.tasksChanged(todo.botId);
        if (state === 'dropped' && !todo.answer && !todo.blocks) {
            const quiet = { role: 'event' as const, ts, todo: todo.id, todoDropped: true };
            this.entry(todo.chatId, { ...quiet, text: head });
            if (todo.origin) this.entry(todo.origin.chatId, { ...quiet, text: `${t('events.todoForward', { bot: findBot(todo.botId)?.name ?? todo.botId })} ${head}` });
            return;
        }
        const prompt = `${head}\n\n${t(todo.blocks ? 'prompt.todoBlocked' : 'prompt.todoAnswered', { id: todo.id })}${each}`;
        const bot = findBot(todo.botId);
        if (bot) {
            const { id: entryId } = this.record(todo.chatId, { role: 'user', from: 'me', text: said, ts, todo: todo.id }, true);
            this.startTurn(bot, { chatId: todo.chatId, from: 'me', text: said, content: prompt, entryId });
        }
        const origin = todo.origin && findBot(todo.origin.botId);
        if (origin && todo.origin) {
            const from = t('events.todoForward', { bot: bot?.name ?? todo.botId });
            const text = `${from} ${said}`;
            const { id: entryId } = this.record(todo.origin.chatId, { role: 'user', from: todo.botId, text, ts, todo: todo.id }, true);
            this.startTurn(origin, { chatId: todo.origin.chatId, from: todo.botId, text, content: `${from} ${head}\n\n${t('prompt.todoAnswered', { id: todo.id })}${each}`, entryId });
        }
    }

    /**
     * A turn on a plan (Claude's or Codex's subscription) costs no money but a share of the weekly quota: counted in its
     * window, the share goes on the turn and the dollars at API prices go (wish of the user, 2026-12-11). Once per turn.
     */
    private planShare(s: BotSession, e: TurnResult): void {
        if (e.plan) return;
        const plan: PlanEngine | undefined = s.engine === 'claude' ? (e.subscription ? 'claude' : undefined) : s.engine === 'codex' && !engineKeyFor('codex') ? 'codex' : undefined;
        if (!plan) return;
        e.plan = plan;
        const limits = plan === 'claude' ? this.usageClaude : this.usageCodex;
        const window = limits?.sevenDay;
        const weight = weightOf({ ...e.usage, costUsd: undefined });
        const pct = planTurn(plan, s.bot.id, weight, window);
        planFiveHour(plan, weight, limits?.fiveHour);
        if (pct !== undefined) e.quotaPct = pct;
        e.costUsd = 0;
        if (e.usage?.costUsd !== undefined) {
            const { costUsd: _drop, ...rest } = e.usage;
            e.usage = rest;
        }
    }

    /** Result cards announced with send_result, per session key, until the turn's answer is stored. */
    private results = new Map<string, Omit<ResultCard, 'text'>>();

    /** The card with the checks matched to the turn's real commands, the cost and the full answer, all redacted. */
    private resultCard(c: Omit<ResultCard, 'text'>, e: TurnResult): ResultCard {
        const checks = matchChecks(c.checks, e.tools).map((x) => ({ ...x, name: redact(x.name), output: redact(x.output), ...(x.command ? { command: redact(x.command) } : {}) }));
        return {
            title: redact(c.title), links: c.links.map((l) => ({ label: redact(l.label), url: redact(l.url) })), checks,
            ...(e.costUsd ? { costUsd: Math.round(e.costUsd * 10_000) / 10_000 } : {}), ...(e.usage ? { usage: e.usage } : {}), ...(e.subscription ? { subscription: true } : {}),
            ...(e.plan ? { plan: e.plan } : {}), ...(e.quotaPct !== undefined ? { quotaPct: e.quotaPct } : {}),
            durationMs: e.durationMs, text: e.text,
        };
    }

    /** Admins manage the vault; 'main' is one on every relay, also on one without accounts (its people list is empty). */
    private mayVault(): boolean {
        return this.accountId === DEFAULT_ACCOUNT || this.isAdmin();
    }

    /** The MCP servers of the account's Claude Code (mcp-servers.ts); a changed set reaches the sessions as they start anew. */
    private mcpServers = new McpServers((state) => {
        // an account that is no admin does not manage them; what the owner does there is none of its app's frames
        if (this.mayVault()) this.send({ type: 'mcp_servers', state });
        this.mcpTell?.(state);
    }, () => {
        for (const s of this.sessions.values()) s.reload();
    });
    /** Where the machine's owner hears of this account's servers, once it asked for them. */
    private mcpTell: ((state: McpServersState) => void) | null = null;

    /** The machine's owner manages this account's servers (#122); runs in this account's context (accounts.ts). */
    mcpServersFor(frame: McpServersFrame, tell: (state: McpServersState) => void): void {
        this.mcpTell = tell;
        this.mcpServersAct(frame);
    }

    /** mcp_servers: a server's tools act for every bot of the account, so admins only, like the vault. */
    private mcpServersFrame(frame: McpServersFrame, cid: string): void {
        if (!this.mayVault()) {
            this.send({ type: 'error', request: 'mcp_servers', message: t('mcpServers.adminOnly') }, cid);
            return;
        }
        if (frame.botId) { this.botMcpServers(frame, frame.botId, cid); return; }
        const account = frame.account;
        if (account && account !== this.accountId) {
            // their Claude Code runs on this machine, so its owner manages it, not an admin who is a guest here
            if (this.accountId !== ownerAccount()) {
                this.send({ type: 'error', request: 'mcp_servers', message: t('errors.mainOnly', { machine: config.machine.toUpperCase() }) }, cid);
                return;
            }
            const tell = bindAccount((state: McpServersState) => this.send({ type: 'mcp_servers', account, state }));
            if (!this.otherAccount(account, (m) => m.mcpServersFor(frame, tell))) tell({ servers: [], error: t('mcpServers.notServed') });
            return;
        }
        this.mcpServersAct(frame);
    }

    /** The servers of bots' folders (.mcp.json), by bot, once their page asked (mcp-servers.ts). */
    private readonly folderServers = new Map<string, { folder: string; servers: McpServers }>();

    private botMcpServers(frame: McpServersFrame, botId: string, cid: string): void {
        const bot = this.botHere(botId);
        if (!bot) { this.send({ type: 'error', request: 'mcp_servers', message: t('bots.botNotFound') }, cid); return; }
        const folder = bot.folder;
        let known = this.folderServers.get(botId);
        if (known?.folder !== folder) {
            known?.servers.close();
            const servers = new McpServers((state) => this.send({ type: 'mcp_servers', botId, state }), () => {
                // every bot working in this folder has them
                for (const s of this.sessions.values()) if (s.bot.folder === folder) s.reload();
            }, { folder, env: () => vaultEnv(botId, folder) });
            this.folderServers.set(botId, known = { folder, servers });
        }
        this.mcpServersAct(frame, known.servers);
    }

    private mcpServersAct(frame: McpServersFrame, m = this.mcpServers): void {
        const name = frame.name ?? '';
        if (frame.action === 'cancel') m.cancel();
        else if (frame.action === 'callback') void m.callback(frame.callback ?? '');
        else if (frame.action === 'add') void m.add(name, frame.url ?? '');
        else if (frame.action === 'remove') void m.remove(name);
        else if (frame.action === 'sign_in') void m.startSignIn(name);
        else if (frame.action === 'sign_out') void m.signOut(name);
        else void m.list();
    }

    /** Running commands of the terminal, per browser and its run id. */
    private terminals = new Map<string, TerminalRun>();

    /**
     * terminal_run: a command in the bot's folder with the bot's environment (its vault entries included, so a command
     * works as it does for the bot), the output blacked out like everything else that reaches the app. A shell on the
     * machine is as much as the vault: admins only.
     */
    private terminalRun(frame: Extract<ClientFrame, { type: 'terminal_run' }>, cid: string): void {
        const fail = (message: string) => this.send({ type: 'error', request: 'terminal_run', message }, cid);
        if (!this.mayVault()) { fail(t('terminal.adminOnly')); return; }
        // a shell goes everywhere: not for an account limited to some folders of this machine
        if (accountFolders()) { fail(t('accountFolders.noTerminal', { machine: config.machine.toUpperCase() })); return; }
        const bot = this.botHere(frame.botId);
        if (!bot) { fail(t('bots.botNotFound')); return; }
        const key = `${cid}\n${frame.id}`;
        if (this.terminals.has(key)) return;
        if (this.terminals.size >= 8) { fail(t('terminal.tooMany')); return; }
        const env: NodeJS.ProcessEnv = engineEnv({ ...process.env }, { ...vaultEnv(bot.id, bot.folder), ...documentsEnv(bot) });
        // the machine's API key is the backend's, not the shell's (as for the engines, auth.ts)
        delete env.ANTHROPIC_API_KEY;
        const botId = bot.id;
        const id = frame.id;
        console.log(`terminal: ${bot.name}: ${frame.command.split('\n')[0].slice(0, 80)}`);
        this.terminals.set(key, runTerminal({
            command: frame.command, cwd: frame.cwd ?? '', folder: bot.folder, env, redact: redactor(),
            onOutput: (text) => this.send({ type: 'terminal_output', botId, id, text }, cid),
            onDone: (done) => {
                this.terminals.delete(key);
                this.send({ type: 'terminal_done', botId, id, ...done }, cid);
            },
        }));
    }

    /** Open browser views, per browser of the app and its view id. */
    private browserViews = new Map<string, { profile: string; view: BrowserView; idle: NodeJS.Timeout; home: string | null }>();
    /** Per profile: stops the watch that ends the bot's browser once nobody used it for a while (browserIdle). */
    private browserTimers = new Map<string, () => void>();
    /** The port of the local server where the bots' browser address lives; 0 until it runs. */
    private browserPort = 0;

    /** The profile of a bot's own browser on this machine, per account as the bot's other data; its browser address is named after it. */
    private ownProfile(botId: string): string {
        return path.join(config.dataDir, 'browser', this.accountId, botId);
    }

    /** The profile the bot's browser runs on: its own, or the one the bots of this machine share (browser-tabs.ts). */
    private browserProfile(botId: string): string {
        return profileFor(this.ownProfile(botId), findBot(botId));
    }

    /** The bots a browser works for: its own, or all that share it. */
    private browserBots(profile: string): string[] {
        if (!sharedProfile(profile)) return [path.basename(profile)];
        return loadBots().filter((b) => profileFor(this.ownProfile(b.id), b) === profile).map((b) => b.id);
    }

    /** Whether a view shows the browser or a session of one of its bots is at work. */
    private browserUsed(profile: string): boolean {
        return [...this.browserViews.values()].some((v) => v.profile === profile) || this.browserBots(profile).some((id) => this.sessionsOf(id).some(working));
    }

    /**
     * The DevTools address the backend itself asks for a bot: the browser's own, or in a browser several bots share
     * the filter's, which shows that bot's tabs only and lets the backend bring one to the front.
     */
    private browserWs(botId: string, b: { profile: string; wsUrl: string }): string {
        return sharedProfile(b.profile) ? `ws://127.0.0.1:${this.browserPort}/browser/${browserSecret(this.ownProfile(botId))}/cdp/${BROWSER_KEY}` : b.wsUrl;
    }

    /** What the bot's browser showed when it was ended (takePages); in a shared browser the bot's own pages only. */
    private lastPages(botId: string, profile: string): string[] {
        return takePages(profile, sharedProfile(profile) ? botId : undefined);
    }

    /**
     * The address the Playwright MCP of a Claude session attaches to (PLAYWRIGHT_MCP_CDP_ENDPOINT); the browser starts
     * on its first question. One the user set in the vault wins (session.ts puts this before the vault's variables).
     */
    browserEnv(s: BotSession): Record<string, string> {
        const url = s.bot.browserTools === 'none' ? '' : this.browserUrl(s.bot.id);
        return url ? { PLAYWRIGHT_MCP_CDP_ENDPOINT: url } : {};
    }

    /** The browser automation set up on this machine, for every engine, at the bot's own browser (browser-automation.ts). */
    browserTools(s: BotSession): StdioMcp[] {
        const url = this.browserUrl(s.bot.id);
        const own = url ? botBrowserServers(s.bot, automationServers(url, path.join(config.dataDir, 'browser-automation', 'output', this.accountId, s.bot.id))) : [];
        // chosen but not set up (#115): the bot gets none; said once per bot in the log, the bot's form says it too
        if (url && !own.length && s.bot.browserTools !== 'none' && automationStatus().state !== 'ready' && !this.toolsMissingLogged.has(s.bot.id)) {
            this.toolsMissingLogged.add(s.bot.id);
            console.log(`browser: ${s.bot.name}: browser tools chosen, but browser automation is not set up on this machine (machine settings: "Set up browser automation")`);
        }
        // the user's own Chrome on this machine (user-chrome.ts): only for a bot allowed it, and only where Chrome is
        return s.bot.userChrome && userChromeState() !== 'none' ? [...own, ...userChromeServers()] : own;
    }

    /** The address of a bot's browser for its tools; '' while the bots' browser is off or there is none. */
    private browserUrl(botId: string): string {
        if (!this.browserPort || !machineSettings().botBrowser || !findBrowser(process.env)) return '';
        return `http://127.0.0.1:${this.browserPort}/browser/${browserSecret(this.ownProfile(botId))}`;
    }

    /**
     * With or without a window (#120), one for all or one each: this account's browsers nobody uses right now end and
     * start the new way on their next use; one a working session or a view uses keeps its way until it ends.
     */
    private restartBrowsers(): void {
        const mine = path.join(config.dataDir, 'browser', this.accountId) + path.sep;
        for (const profile of runningBrowsers()) {
            if (!profile.startsWith(mine)) continue;
            if (this.browserUsed(profile)) continue;
            this.browserTimers.get(profile)?.();
            this.browserTimers.delete(profile);
            void stopBotBrowser(profile);
        }
    }

    /** Once in start(): the address answers, the browsers are watched. */
    private startBrowsers(): void {
        void localPort().then((port) => { this.browserPort = port; }, (e: Error) => console.log(`browser: no local address (${e.message})`));
        // per account: the address names the bot's profile, and that lies in its account's folder
        const version = bindAccount(async (secret: string, named: string) => {
            const exe = findBrowser(process.env);
            if (!exe || !machineSettings().botBrowser) return null;
            const botId = path.basename(named);
            const bot = findBot(botId);
            const profile = profileFor(named, bot);
            let b: Awaited<ReturnType<typeof startBrowser>>;
            try {
                b = await startBrowser(profile, exe);
            } catch (e) {
                console.log(`browser: ${path.basename(profile)}: could not start: ${(e as Error).message}`);
                throw e;
            }
            for (const l of browserUses) l(profile);
            // the bot goes where it wants to; what its last browser showed is for the user who comes back (browserPagesBack)
            this.lastPages(botId, profile);
            // before the tool attaches, so its first step is not overtaken by the website
            if (bot) await this.browserHome(bot, this.browserWs(botId, b));
            // in a browser several bots share, the tool reaches it through the filter: its own tabs only
            return { webSocketDebuggerUrl: sharedProfile(profile) ? `ws://127.0.0.1:${this.browserPort}/browser/${secret}/cdp` : b.wsUrl };
        });
        const socket = bindAccount(async (key: string, named: string) => {
            const profile = profileFor(named, findBot(path.basename(named)));
            if (!sharedProfile(profile) || !browserRunning(profile)) return null;
            const b = await startBrowser(profile, findBrowser(process.env) ?? '').catch(() => null);
            return b ? { browserUrl: b.wsUrl, profile, owner: path.basename(named), trusted: key === BROWSER_KEY } : null;
        });
        browserAnswers.set(this.accountId, { version, socket });
        const answers = (secret: string) => {
            const named = profileOfSecret(secret);
            const of = named ? browserAnswers.get(path.basename(path.dirname(named))) : undefined;
            return named && of ? { named, of } : null;
        };
        setBrowserVersion(async (secret) => {
            const to = answers(secret);
            return to ? to.of.version(secret, to.named) : null;
        });
        setBrowserSocket(async (secret, key) => {
            const to = answers(secret);
            return to ? to.of.socket(key, to.named) : null;
        });
        const mine = path.join(config.dataDir, 'browser', this.accountId) + path.sep;
        browserUses.push((profile) => { if (profile.startsWith(mine)) this.browserIdle(profile); });
        onBrowserExit((profile) => {
            for (const v of this.browserViews.values()) if (v.profile === profile) v.view.close('browser');
            if (sharedProfile(profile)) forgetTabs(profile);
        });
    }

    /**
     * The website of the bot's folder into its browser while that shows nothing (bot-website.ts); a page someone
     * opened stays. Never fails and waits at most a few seconds: the browser is usable without it.
     */
    private async browserHome(bot: Bot, wsUrl: string, url?: string | null): Promise<void> {
        const cdp = await connectCdp(wsUrl, 3000).catch(() => null);
        if (!cdp) return;
        const shown = showWebsite(cdp, url === undefined ? () => websiteOf(bot) : url)
            .then((yes) => { if (yes) console.log(`browser: ${bot.name}: website shown`); })
            .catch(() => undefined);
        await Promise.race([shown, new Promise((ok) => setTimeout(ok, 6000).unref())]);
        cdp.close();
    }

    /**
     * The pages the bot's browser showed when it was ended, back into an empty one the user opens: a bot leaves a page
     * open for them and they may come later than BROWSER_IDLE_MS or after a restart. A page already open stays.
     */
    private async browserPagesBack(bot: Bot, profile: string, wsUrl: string): Promise<void> {
        const [first, ...more] = this.lastPages(bot.id, profile);
        if (!first) return;
        const cdp = await connectCdp(wsUrl, 3000).catch(() => null);
        if (!cdp) return;
        try {
            if (!(await showWebsite(cdp, first))) return;
            for (const url of more) await cdp.call('Target.createTarget', { url });
            console.log(`browser: ${bot.name}: last pages shown again`);
        } catch (e) {
            console.log(`browser: ${bot.name}: last pages not shown: ${(e as Error).message}`);
        } finally {
            cdp.close();
        }
    }

    /**
     * A bot's browser ends when no view shows it and no session of its bot is at work for BROWSER_IDLE_MS; the profile
     * and its sign-ins stay. The bot's tool asks for the browser anew on its next use and so starts it again. A window
     * on the desktop that is not minimized stays: the user may be working in it.
     */
    private browserIdle(profile: string): void {
        this.browserTimers.get(profile)?.();
        const botId = path.basename(profile);
        this.browserTimers.set(profile, endWhenUnused({
            idleMs: BROWSER_IDLE_MS, checkMs: 30_000,
            used: () => this.browserUsed(profile),
            shown: async () => {
                if (!(await browserOnDesktop(profile))) return false;
                const b = await startBrowser(profile, findBrowser(process.env) ?? '').catch(() => null);
                return b ? windowsShown(b.wsUrl) : false;
            },
            end: () => {
                this.browserTimers.delete(profile);
                // closed by the user meanwhile: nothing to end
                if (!browserRunning(profile)) return;
                console.log(`browser: ${sharedProfile(profile) ? 'the shared one' : findBot(botId)?.name ?? botId}: ended, unused`);
                void stopBotBrowser(profile);
            },
        }));
    }

    /**
     * browser_show: the bot's browser as a window in front, for the desktop app on the bot's machine (wish of the user,
     * 2026-12-08). A browser started out of sight before the desktop app was there starts again as a window, unless the
     * bot or a view uses it; otherwise the answer says no window and the app shows the view.
     */
    /**
     * The address of a bot's dashboard for the app to load (bot-dashboard.ts). Admins only: with the secret of the
     * folder's vault the link signs in. The link is never logged, it is good for a sign-in until it is used.
     */
    private dashboardOpen(frame: Extract<ClientFrame, { type: 'dashboard_open' }>, cid: string): void {
        const fail = (message: string) => this.send({ type: 'error', request: 'dashboard_open', message }, cid);
        if (!this.mayVault()) { fail(t('dashboard.adminOnly')); return; }
        const bot = findBot(frame.botId);
        if (!bot) { fail(t('bots.botNotFound')); return; }
        const external = frame.external === true;
        const link = bot.dashboard ? dashboardLink(bot.dashboard, folderEnv(bot.folder)[DASHBOARD_SECRET], { frame: !external }) : null;
        if (!link) { fail(t('dashboard.none')); return; }
        console.log(`dashboard: ${bot.name}: opened${link.signedIn ? ', signed in' : ''}${external ? ' (own browser)' : ''}`);
        this.send({ type: 'dashboard_link', botId: bot.id, url: link.url, signedIn: link.signedIn, ...(external ? { external } : {}) }, cid);
    }

    private async browserShow(frame: Extract<ClientFrame, { type: 'browser_show' }>, cid: string): Promise<void> {
        const fail = (message: string) => this.send({ type: 'error', request: 'browser_show', message }, cid);
        if (!this.mayVault()) { fail(t('browser.adminOnly')); return; }
        const bot = findBot(frame.botId);
        if (!bot) { fail(t('bots.botNotFound')); return; }
        if (!machineSettings().botBrowser) { fail(t('browser.off')); return; }
        const exe = findBrowser(process.env);
        if (!exe) { fail(t('browser.none')); return; }
        const profile = this.browserProfile(bot.id);
        const noWindow = () => {
            console.log(`browser: ${bot.name}: no window, shown in the app`);
            this.send({ type: 'browser_shown', botId: bot.id, window: false }, cid);
        };
        try {
            let b = await startBrowser(profile, exe);
            // without a window by choice (#120): the app shows the view instead of a window popping up
            if (machineSettings().botBrowserHidden) { noWindow(); return; }
            if (!(await browserOnDesktop(profile))) {
                if (this.browserUsed(profile) || !(await desktopAppRunning())) { noWindow(); return; }
                // the pages open out of sight (an HTML file just opened, browser_open_file) come along into the window;
                // those of the other bots in a shared browser come back when their bot's browser is opened
                const pages = ((await browserPages(profile, (x) => this.browserWs(bot.id, x))) ?? []).filter((u) => /^https?:/i.test(u));
                await stopBotBrowser(profile);
                b = await startBrowser(profile, exe);
                if (!(await browserOnDesktop(profile))) { noWindow(); return; }
                if (pages.length) {
                    this.lastPages(bot.id, profile);
                    await this.browserTabs(this.browserWs(bot.id, b), pages);
                }
            }
            const ws = this.browserWs(bot.id, b);
            await this.browserPagesBack(bot, profile, ws);
            const home = await websiteOf(bot).catch(() => null);
            if (home) await this.browserHome(bot, ws, home);
            await bringToFront(ws);
            this.browserIdle(profile);
            console.log(`browser: ${bot.name}: window in front`);
            this.send({ type: 'browser_shown', botId: bot.id, window: true }, cid);
        } catch (e) {
            fail(t('browser.failed', { reason: (e as Error).message }));
        }
    }

    /**
     * browser_open_file: an HTML file of the bot's folder as a new tab of its browser (wish of the user, 2026-12-21). Served
     * from the folder's own static server (bot-website.ts), not file://: its scripts, styles and links work as on a
     * web server, hidden files stay out. The view or window the app opens next shows the new tab.
     */
    private async browserOpenFile(frame: Extract<ClientFrame, { type: 'browser_open_file' }>, cid: string): Promise<void> {
        const fail = (message: string) => this.send({ type: 'error', request: 'browser_open_file', message }, cid);
        try {
            if (!this.mayVault()) throw new Error(t('browser.adminOnly'));
            const bot = this.botHere(frame.botId);
            if (!bot) throw new Error(t('bots.botNotFound'));
            if (!machineSettings().botBrowser) throw new Error(t('browser.off'));
            const exe = findBrowser(process.env);
            if (!exe) throw new Error(t('browser.none'));
            const abs = resolveIn(bot, frame.path);
            if (!/\.html?$/i.test(abs) || !fs.statSync(abs).isFile()) throw new Error(t('browser.notHtml'));
            const rel = path.relative(bot.folder, abs).split(path.sep).map(encodeURIComponent).join('/');
            const url = (await serveFolder(bot.folder)) + rel;
            const b = await startBrowser(this.browserProfile(bot.id), exe);
            await this.browserTabs(this.browserWs(bot.id, b), [url]);
            this.browserIdle(this.browserProfile(bot.id));
            console.log(`browser: ${bot.name}: HTML file opened`);
            this.send({ type: 'browser_file_opened', botId: bot.id, path: frame.path }, cid);
        } catch (e) {
            fail((e as Error).message);
        }
    }

    /** Closes the tabs a bot has in the browser the bots share: to the filter, "close the browser" means those. */
    private async closeTabs(botId: string): Promise<void> {
        const profile = this.ownProfile(SHARED_BROWSER);
        if (!browserRunning(profile)) return;
        const b = await startBrowser(profile, findBrowser(process.env) ?? '').catch(() => null);
        const cdp = b ? await connectCdp(this.browserWs(botId, b), 3000).catch(() => null) : null;
        await cdp?.call('Browser.close').catch(() => undefined);
        cdp?.close();
    }

    /** Opens `urls` as new tabs of the browser at `wsUrl`. */
    private async browserTabs(wsUrl: string, urls: string[]): Promise<void> {
        const cdp = await connectCdp(wsUrl, 3000);
        try {
            for (const url of urls) await cdp.call('Target.createTarget', { url });
        } finally {
            cdp.close();
        }
    }

    /**
     * browser_view_open: the bot's browser shown in the app, to click and type in (a sign-in the bot cannot do).
     * Whoever uses it uses the bot's sign-ins: admins only, as the terminal. The picture cannot be blacked out like
     * text: what the page shows, the admin sees.
     */
    private async browserViewOpen(frame: Extract<ClientFrame, { type: 'browser_view_open' }>, cid: string): Promise<void> {
        const fail = (message: string) => this.send({ type: 'error', request: 'browser_view_open', message }, cid);
        if (!this.mayVault()) { fail(t('browser.adminOnly')); return; }
        if (frame.botId === SIGN_IN_VIEW) { await this.signInViewOpen(frame, cid, fail); return; }
        const bot = findBot(frame.botId);
        if (!bot) { fail(t('bots.botNotFound')); return; }
        if (!machineSettings().botBrowser) { fail(t('browser.off')); return; }
        const exe = findBrowser(process.env);
        if (!exe) { fail(t('browser.none')); return; }
        const key = `${cid}\n${frame.id}`;
        if (this.browserViews.has(key)) return;
        if (this.browserViews.size >= 4) { fail(t('browser.tooMany')); return; }
        const botId = bot.id;
        const id = frame.id;
        const profile = this.browserProfile(botId);
        try {
            const b = await startBrowser(profile, exe);
            // in a browser several bots share: this bot's tabs only
            const ws = this.browserWs(botId, b);
            await this.browserPagesBack(bot, profile, ws);
            // the website of the folder, for an empty browser and the button "Website"
            const home = await websiteOf(bot).catch(() => null);
            if (home) await this.browserHome(bot, ws, home);
            const cdp = await connectCdp(ws);
            // what the user picks for a file input and what the browser downloads: in this account's uploads, which the app may fetch
            const uploads = `browser-${botId}`;
            const saveFiles = bindAccount((files: UploadInput[]) => saveUploads(uploads, files).map((g) => g.attachment.path));
            const offer = bindAccount((file: string): BrowserDownload | null => {
                try {
                    const dir = accountPath('uploads', uploads);
                    fs.mkdirSync(dir, { recursive: true });
                    const target = freshUploadPath(dir, path.basename(file));
                    fs.copyFileSync(file, target);
                    fs.chmodSync(target, PRIVATE);
                    return { name: path.basename(file), path: target.replace(/\\/g, '/'), size: fs.statSync(target).size, machine: config.machine };
                } catch (e) {
                    console.log(`browser: download not kept: ${(e as Error).message}`);
                    return null;
                }
            });
            const view = await openBrowserView(cdp, {
                saveFiles, downloads: browserDownloads(profile), offer,
                width: frame.width, height: frame.height, shared: engineOf(bot.model) === 'claude' || automationStatus().state === 'ready',
                send: (f) => {
                    if (f.type === 'frame') this.send({ type: 'browser_view_frame', botId, id, seq: f.seq, data: f.data }, cid);
                    else if (f.type === 'state') this.send({ type: 'browser_view_state', botId, id, tabs: f.tabs, active: f.active, shared: f.shared, ...(home ? { home } : {}), ...(f.challenge ? { challenge: true } : {}) }, cid);
                    else if (f.type === 'focus') this.send({ type: 'browser_view_focus', botId, id, field: f.field }, cid);
                    else if (f.type === 'copied') this.send({ type: 'browser_view_copied', botId, id, text: f.text }, cid);
                    else if (f.type === 'fields') this.send({ type: 'browser_view_fields', botId, id, rects: f.rects, ...(f.signIn ? { signIn: true } : {}) }, cid);
                    else if (f.type === 'cursor') this.send({ type: 'browser_view_cursor', botId, id, cursor: f.cursor }, cid);
                    else if (f.type === 'chooser') this.send({ type: 'browser_view_chooser', botId, id, multiple: f.multiple }, cid);
                    else if (f.type === 'download') this.send({ type: 'browser_view_download', botId, id, file: f.file }, cid);
                    else {
                        const open = this.browserViews.get(key);
                        if (open) clearTimeout(open.idle);
                        this.browserViews.delete(key);
                        this.send({ type: 'browser_view_closed', botId, id, reason: f.reason }, cid);
                        this.browserIdle(profile);
                    }
                },
            });
            // the app left without saying so (a phone put away): the view ends, the browser stays
            const idle = setTimeout(() => view.close('idle'), BROWSER_VIEW_IDLE_MS);
            idle.unref();
            this.browserViews.set(key, { profile, view, idle, home });
            this.browserIdle(profile);
            console.log(`browser: ${bot.name}: view opened`);
        } catch (e) {
            fail(t('browser.failed', { reason: (e as Error).message }));
        }
    }

    /**
     * The browser of Claude's sign-in on a machine without a desktop (claude-view-login.ts), for the machine's owner:
     * the CLI started it, the view only shows it. It ends with the sign-in, which closes the view.
     */
    private async signInViewOpen(frame: Extract<ClientFrame, { type: 'browser_view_open' }>, cid: string, fail: (message: string) => void): Promise<void> {
        if (this.accountId !== ownerAccount()) { fail(t('browser.adminOnly')); return; }
        const b = viewLoginBrowser();
        if (!b) { fail(t('engine.signInOver')); return; }
        const key = `${cid}
${frame.id}`;
        if (this.browserViews.has(key)) return;
        if (this.browserViews.size >= 4) { fail(t('browser.tooMany')); return; }
        const { botId, id } = frame;
        try {
            const view = await openBrowserView(await connectCdp(b.wsUrl), {
                width: frame.width, height: frame.height, shared: false,
                send: (f) => {
                    if (f.type === 'frame') this.send({ type: 'browser_view_frame', botId, id, seq: f.seq, data: f.data }, cid);
                    else if (f.type === 'state') this.send({ type: 'browser_view_state', botId, id, tabs: f.tabs, active: f.active, shared: false, ...(f.challenge ? { challenge: true } : {}) }, cid);
                    else if (f.type === 'focus') this.send({ type: 'browser_view_focus', botId, id, field: f.field }, cid);
                    else if (f.type === 'copied') this.send({ type: 'browser_view_copied', botId, id, text: f.text }, cid);
                    else if (f.type === 'fields') this.send({ type: 'browser_view_fields', botId, id, rects: f.rects }, cid);
                    else if (f.type === 'cursor') this.send({ type: 'browser_view_cursor', botId, id, cursor: f.cursor }, cid);
                    else if (f.type === 'chooser') this.send({ type: 'browser_view_chooser', botId, id, multiple: f.multiple }, cid);
                    else if (f.type === 'download') this.send({ type: 'browser_view_download', botId, id, file: f.file }, cid);
                    else {
                        const open = this.browserViews.get(key);
                        if (open) clearTimeout(open.idle);
                        this.browserViews.delete(key);
                        this.send({ type: 'browser_view_closed', botId, id, reason: f.reason }, cid);
                    }
                },
            });
            const idle = setTimeout(() => view.close('idle'), BROWSER_VIEW_IDLE_MS);
            idle.unref();
            this.browserViews.set(key, { profile: b.profile, view, idle, home: null });
            console.log('claude sign-in: view opened');
        } catch (e) {
            fail(t('browser.failed', { reason: (e as Error).message }));
        }
    }

    /** An entry's values for a sign-in form; the one-time code comes from its one-time password or the password manager its fields refer to, only when a page asks. */
    private loginOf(entry: ReturnType<typeof vaultEntries>[number]): LoginValues | null {
        const fields = usableFields(entry);
        const otp = fields.find((f) => isOtp(f.value))?.value;
        const values = loginValues(fields.filter((f) => !isOtp(f.value))) ?? (otp ? { user: '', password: '' } : null);
        if (values && otp) return { ...values, code: () => Promise.resolve(otpCode(otp)) };
        const refs = fieldsOf(entry).filter((f) => isRef(f.value)).sort((a, b) => Number(b.secret) - Number(a.secret)).map((f) => f.value);
        return values && { ...values, ...(refs.length ? { code: () => oneTimeCode(refs) } : {}) };
    }

    /** The DevTools address of a bot's browser, started if needed; '' when it is off or does not answer. */
    private async ownBrowserWs(botId: string): Promise<string> {
        const url = this.browserUrl(botId);
        if (!url) return '';
        try {
            return String(((await (await fetch(`${url}/json/version/`, { signal: AbortSignal.timeout(20_000) })).json()) as { webSocketDebuggerUrl?: string }).webSocketDebuggerUrl ?? '');
        } catch {
            return '';
        }
    }

    /**
     * vault_login: types the user name and password of a vault entry the bot may use into the sign-in form of a page of
     * the entry's website, in the bot's own browser or the user's Chrome (user-chrome.ts). The values go from here into
     * the browser; the answer names only what happened.
     */
    private async vaultLogin(s: BotSession, a: { entry: string; browser?: 'own' | 'user'; page?: string }): Promise<ToolText> {
        const want = a.entry.trim().toLowerCase();
        const entry = vaultFor(s.bot.id).find((e) => !e.gate && (e.id === a.entry || (e.title ?? '').toLowerCase() === want || entryNames(e).some((n) => n.toLowerCase() === want)));
        if (!entry) return toolText(`You have no vault entry "${a.entry}". The entries you have are named in your instructions.`, true);
        if (!entry.url) return toolText(`The entry "${entry.title || entry.name}" has no website, so it is not typed into any page. The user can add the website in the vault.`, true);
        const values = this.loginOf(entry);
        if (!values) return toolText(`The entry "${entry.title || entry.name}" has no value yet.`, true);
        let ws = '';
        if (a.browser === 'user') {
            if (!s.bot.userChrome) return toolText('You may not work in the user\'s own Chrome (setting of the bot).', true);
        } else {
            if (!this.browserUrl(s.bot.id)) return toolText('Your browser is off on this machine.', true);
            ws = await this.ownBrowserWs(s.bot.id);
            if (!ws) return toolText('Your browser did not answer.', true);
        }
        const { result, code } = await fillLogin(entry.url, values, a.page ?? '', a.browser === 'user' ? undefined : ws);
        console.log(`vault: ${s.bot.id} signs in with ${entry.title || entry.name} (${a.browser ?? 'own'} browser): ${result}${code ? ' (one-time code)' : ''}`);
        const site = new URL(entry.url).host;
        if (code && result === 'filled') return toolText(`Typed the current one-time code of "${entry.title || entry.name}" into the page on ${site}. It is valid for seconds: submit the form with your browser tool at once and check that the sign-in worked. If the page refuses it, call vault_login once more for the next code.`);
        if (code) return toolText(`The page on ${site} asks for a one-time code, and there is none for "${entry.title || entry.name}": the entry has no one-time password, nor does a password manager item it points to. Ask the user for help in your browser; they can also add the one-time password to the entry under Setup > Vault.`, true);
        switch (result) {
            case 'filled': return toolText(`Typed the user name and password of "${entry.title || entry.name}" into the sign-in form on ${site}. Submit the form with your browser tool now and check that the sign-in worked.`);
            case 'off': return toolText('The user\'s Chrome cannot be reached: remote debugging is off there. Ask the user to turn it on in the OpenFolk side panel.', true);
            case 'no_page': return toolText(`No open page of ${site}. Open its sign-in page first (only that exact website counts), then call vault_login again.`, true);
            case 'no_form': return toolText(`The page on ${site} shows no sign-in form with a password field. Open the sign-in form first.`, true);
            default: return toolText('Typing into the page failed.', true);
        }
    }

    /**
     * vault_add: a bot puts a credential into the account's vault, for itself only; the admin shares it with other bots
     * in the app. The value comes from a .env key or a file in the bot's folder, read here, so it never passes the
     * model; the answer and the chat line name the entry, never the value.
     */
    private vaultAdd(s: BotSession, a: VaultAdd): ToolText {
        if (!this.mayVault()) return toolText('Only bots of an admin account put credentials into the vault.', true);
        const sources = [a.from_env, a.from_file, a.value].filter((x) => x !== undefined).length;
        if (sources > 1) return toolText('Give at most one of from_env, from_file or value.', true);
        // no value at all: the entry is prepared, the user types the value into the vault (never into the chat)
        const prepare = sources === 0;
        const inFolder = (p: string) => {
            const abs = path.resolve(s.bot.folder, p);
            if (!isUnder(abs, s.bot.folder)) throw new Error(`${p} is not inside your folder ${s.bot.folder}.`);
            return abs;
        };
        const rel = (abs: string) => path.relative(s.bot.folder, abs).split(path.sep).join('/');
        let value = a.value ?? '';
        let source = '';
        try {
            if (a.from_env) {
                const file = inFolder(a.from_env.file);
                const env = dotenv.parse(fs.readFileSync(file));
                if (!Object.hasOwn(env, a.from_env.key)) return toolText(`${a.from_env.key} is not set in ${a.from_env.file}.`, true);
                value = env[a.from_env.key];
                source = `${rel(file)} ${a.from_env.key}`;
            } else if (a.from_file) {
                const file = inFolder(a.from_file);
                value = fs.readFileSync(file, 'utf8').trim();
                source = rel(file);
            }
        } catch (e) {
            return toolText((e as NodeJS.ErrnoException).code === 'ENOENT' ? 'That file does not exist.' : (e as Error).message, true);
        }
        if (a.place === 'folder') return this.vaultAddToFolder(s, a.name.trim(), value, a.secret, prepare);
        const name = a.name.trim().toUpperCase();
        const existing = findByName(name);
        // preparing never takes a value away
        if (prepare && existing && fieldsOf(existing).some((f) => f.name === name && f.value !== '')) return toolText(`${name} is in the vault already and has a value; nothing changed.`);
        if (existing && existing.by !== s.bot.id) return toolText(`There is an entry ${name} already that you did not add; choose another name or ask the user.`, true);
        // A login of several values: a title joins the entry of that title (one of this bot's), or starts one
        const title = a.title?.trim() ?? '';
        const sameTitle = (e: { title?: string }) => (e.title ?? '').toLowerCase() === title.toLowerCase();
        // the value is in an entry of another title (or none): it moves into the login named, not stay apart from it
        const moving = existing && title && !sameTitle(existing) ? existing : undefined;
        const login = (!existing || moving) && title ? vaultEntries().find((e) => e !== moving && sameTitle(e)) : undefined;
        if (login && login.by !== s.bot.id) return toolText(`There is an entry "${login.title}" already that you did not add; choose another title or ask the user.`, true);
        const field = { id: '', label: (a.label ?? '').trim(), name, secret: a.secret !== false, value };
        let saved;
        try {
            if (moving) {
                const rest = fieldsOf(moving).filter((f) => f.name !== name).map(({ value: _v, ...f }) => f);
                if (rest.length) saveVaultEntry({ id: moving.id, name: rest[0].name, note: moving.note, bots: moving.bots, fields: rest }, { by: s.bot.id });
                else deleteVaultEntry(moving.id, s.bot.id);
            }
            if (existing && !moving) {
                // the same entry: the new value, and label and secret when given
                const fields = fieldsOf(existing).map(({ value: _v, ...f }) => (f.name === name
                    ? { ...f, value, ...(a.label !== undefined ? { label: a.label.trim() } : {}), ...(a.secret !== undefined ? { secret: a.secret !== false } : {}) }
                    : f));
                saved = saveVaultEntry({ id: existing.id, name, note: (a.note ?? existing.note ?? '').trim().slice(0, 200), bots: existing.bots, fields }, { by: s.bot.id, source });
            } else if (login) {
                const fields = [...(login.fields ?? [{ id: 'main', label: '', name: login.name, value: login.value, secret: true }]).map(({ value: _v, ...f }) => f), field];
                saved = saveVaultEntry({ id: login.id, name, note: (a.note ?? login.note).trim().slice(0, 200), bots: login.bots, ...(a.url ? { url: a.url } : {}), fields }, { by: s.bot.id, source });
            } else if (title || a.url || a.label || a.secret === false) {
                saved = saveVaultEntry({ id: '', name, note: (a.note ?? moving?.note ?? '').trim().slice(0, 200), bots: moving?.bots ?? [s.bot.id], title, url: a.url ?? '', fields: [field] }, { by: s.bot.id, source });
            } else {
                saved = saveVaultEntry({ id: '', name, note: (a.note ?? '').trim().slice(0, 200), bots: [s.bot.id], value }, { by: s.bot.id, source });
            }
        } catch (e) {
            return toolText(e instanceof VaultError ? vaultErrorText(e) : (e as Error).message, true);
        }
        if (saved.url && !saved.icon) void this.fetchVaultIcon(saved.id, saved.url);
        console.log(`vault: ${name} ${prepare ? 'prepared' : existing ? 'replaced' : 'added'} by ${s.bot.id}${source ? ` from ${source}` : ''}`);
        this.entry(s.currentTurn?.chatId ?? s.bot.id, { role: 'event', text: t(prepare ? 'events.vaultPrepared' : existing ? 'events.vaultReplaced' : 'events.vaultAdded', { bot: s.bot.name, name, entry: saved.title || name }), ts: new Date().toISOString() });
        this.vaultChanged();
        if (prepare) return toolText(`Prepared ${name} in the vault, without a value. Tell the user to type the value in under Setup > Vault, entry "${saved.title || name}"; never ask for it in the chat. You have it as the environment variable ${name} from the turn after that.`);
        return toolText(`${existing ? 'Replaced' : 'Added'} ${name} in the vault. You have it as the environment variable ${name} from your next turn on; the user shares it with other bots under Setup > Vault. Do not repeat the value anywhere.`);
    }

    /** vault_add with place "folder": the value goes into the .env of the bot's folder, the folder's vault. */
    private vaultAddToFolder(s: BotSession, name: string, value: string, secret: boolean | undefined, prepare = false): ToolText {
        if (nameProblem(name.toUpperCase()) === 'reserved') return toolText(`${name} is reserved for the engines' sign-in or the system; choose another name.`, true);
        const had = readFolderVars(s.bot.folder).vars.some((v) => v.name === name);
        // preparing never takes a value away: a line that is there stays as it is
        if (prepare && had) return toolText(`${name} is in the .env of your folder already; nothing changed.`);
        try {
            setFolderVar(s.bot.folder, name, value);
            if (secret !== undefined) setFolderSecret(s.bot.folder, name, secret);
        } catch (e) {
            return toolText(e instanceof FolderVaultError ? t(`vaultFolder.${e.code}`) : (e as Error).message, true);
        }
        console.log(`vault: ${name} ${prepare ? 'prepared' : had ? 'replaced' : 'added'} in ${envFile(s.bot.folder)} by ${s.bot.id}`);
        this.entry(s.currentTurn?.chatId ?? s.bot.id, { role: 'event', text: t(prepare ? 'events.vaultFolderPrepared' : had ? 'events.vaultFolderReplaced' : 'events.vaultFolderAdded', { bot: s.bot.name, name }), ts: new Date().toISOString() });
        this.folderEnvChanged(s.bot.folder);
        if (prepare) return toolText(`Prepared ${name} in the .env of your folder, without a value. Tell the user to type the value in under Setup > Vault, in the vault of your folder; never ask for it in the chat.`);
        return toolText(`${had ? 'Replaced' : 'Added'} ${name} in the .env of your folder, its vault. You have it as the environment variable ${name} from your next turn on; the project's scripts read it from the .env. Do not repeat the value anywhere.`);
    }

    /** The logo of an entry's website: fetched once after a save that set the website, then synced like the entry. */
    private async fetchVaultIcon(id: string, url: string): Promise<void> {
        const icon = await fetchFavicon(url);
        if (!icon) {
            console.log(`vault: no logo found at ${url}`);
            return;
        }
        if (!setVaultIcon(id, url, icon)) return;
        this.sendVault();
        this.shareConfig();
    }

    /** The vault's entries without their values; another account gets an empty list. */
    /** The password managers of this machine for Setup › Vault: installed, an access stored, whether it works. */
    private async sendPasswordManagers(cid?: string): Promise<void> {
        const managers = await passwordManagerStatus();
        if (this.mayVault()) this.send({ type: 'password_managers', managers }, cid);
    }

    /** The logins 1Password lets this machine read, without a value; which of them the vault points to already. */
    private async sendPasswordManagerItems(cid: string, added?: number, failed: string[] = []): Promise<void> {
        try {
            const items = (await listItems()).map((i) => (itemTaken(i) ? { ...i, taken: true, ...(linkedTo(i).length ? { linked: true } : {}) } : i));
            this.send({ type: 'password_manager_items', items, ...(added === undefined ? {} : { added }), ...(failed.length ? { failed } : {}) }, cid);
        } catch (e) {
            this.send({ type: 'password_manager_items', items: [], error: (e as Error).message.slice(0, 200) }, cid);
        }
    }

    /** Takes the chosen logins over; read anew here, so the app names ids only. */
    private async importPasswordManagerItems(ids: string[], bots: string[] | null, copy: boolean, cid: string): Promise<void> {
        try {
            const chosen = (await listItems()).filter((i) => ids.includes(i.id));
            if (copy) { await this.copyPasswordManagerItems(chosen, bots, cid); return; }
            const before = vaultEntries().length;
            try {
                for (const e of importItems(chosen, bots, { user: t('vault.fieldUser'), password: t('vault.fieldPassword') })) if (e.url) void this.fetchVaultIcon(e.id, e.url);
            } finally {
                // stopped in between (the vault is full): what came in so far stays and shows
                if (vaultEntries().length !== before) this.vaultChanged();
            }
            const added = vaultEntries().length - before;
            console.log(`vault: ${added} login(s) taken over from 1Password`);
            await this.sendPasswordManagerItems(cid, added);
        } catch (e) {
            this.send({ type: 'password_manager_items', items: [], error: e instanceof VaultError ? vaultErrorText(e) : (e as Error).message.slice(0, 200) }, cid);
        }
    }

    /** Copies logins into the vault with password and one-time password; one that does not work is named, the others go on. */
    private async copyPasswordManagerItems(chosen: Awaited<ReturnType<typeof listItems>>, bots: string[] | null, cid: string): Promise<void> {
        const labels = { user: t('vault.fieldUser'), password: t('vault.fieldPassword'), otp: t('vault.fieldOtp') };
        const failed: string[] = [];
        let added = 0;
        for (const i of chosen) {
            try {
                const values = await readItem(i);
                for (const e of copyItem(i, values, bots, labels)) if (e.url && !e.icon) void this.fetchVaultIcon(e.id, e.url);
                added++;
            } catch (e) {
                failed.push(i.title);
                console.log(`vault: ${i.title} not copied from 1Password (${(e as Error).message.slice(0, 200)})`);
            }
        }
        console.log(`vault: ${added} login(s) copied from 1Password`);
        if (added) this.vaultChanged();
        await this.sendPasswordManagerItems(cid, added, failed);
    }

    /** What the vault keeps of old values (vault.ts), without the values. */
    private handleVaultHistory(frame: Extract<ClientFrame, { type: 'vault_history' | 'vault_history_restore' | 'vault_history_delete' }>, cid: string): void {
        if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
        if (frame.type === 'vault_history_restore') {
            try {
                const e = restoreOld(frame.id);
                console.log(`vault: ${e.title || e.name}: an old value is back`);
            } catch (e) {
                throw e instanceof VaultError ? new Error(vaultErrorText(e)) : e;
            }
            this.vaultChanged();
        } else if (frame.type === 'vault_history_delete') forgetOld(frame.id);
        this.send({ type: 'vault_history', items: vaultHistory() }, frame.type === 'vault_history' ? cid : undefined);
    }

    /**
     * The key of the vault. It is this machine's, for all its accounts: only the owner's app protects or shows it.
     * Another admin account only gets its own vault open again while the key itself works.
     */
    private handleVaultKey(frame: Extract<ClientFrame, { type: 'vault_key' | 'vault_key_protect' | 'vault_key_show' | 'vault_key_restore' | 'vault_key_reset' }>, cid: string): void {
        if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
        const owner = this.accountId === ownerAccount();
        const state = () => ({ ...vaultKeyState(), owner });
        if (frame.type !== 'vault_key' && !owner && (frame.type === 'vault_key_protect' || frame.type === 'vault_key_show' || state().locked === 'key')) throw new Error(t('vaultKey.ownerOnly'));
        switch (frame.type) {
            case 'vault_key':
                break;
            case 'vault_key_show':
                // the key goes to the app of the owner only, end-to-end encrypted like the values the app sends
                if (!e2eEnabled) throw new Error(t('vaultKey.needsE2e'));
                if (state().locked) throw new Error(t('vault.locked'));
                console.log('vault: the recovery key was shown in the app');
                this.send({ type: 'vault_key', state: state(), key: vaultRecoveryKey() }, cid);
                return;
            case 'vault_key_protect':
                try {
                    protectVaultKey(frame.on);
                } catch (e) {
                    console.log(`vault: the key was not ${frame.on ? 'protected' : 'put back into its file'} (${(e as Error).message})`);
                    throw new Error(t('vaultKey.failed'), { cause: e });
                }
                console.log(`vault: the key is ${frame.on ? 'in the key store of the operating system' : 'a file in the data folder'}`);
                break;
            case 'vault_key_restore':
                if (!state().locked) break;
                if (!recoverVault(frame.key)) throw new Error(t('vaultKey.wrong'));
                console.log('vault: opened again with the recovery key');
                this.vaultChanged();
                break;
            case 'vault_key_reset':
                if (resetLockedVault()) console.log('vault: started anew, the files that did not open are kept');
                this.vaultChanged(false);
                break;
        }
        this.send({ type: 'vault_key', state: state() }, frame.type === 'vault_key' ? cid : undefined);
    }

    /**
     * A routine's webhook address and signing key into a vault entry (button beside them in the app), copied here so they
     * pass neither a chat, a log nor the clipboard. The routine itself stays as it is.
     */
    private hookToVault(f: Extract<ClientFrame, { type: 'routine_hook_vault' }>, cid?: string): void {
        try {
            const saved = this.saveHookToVault(f);
            this.send({ type: 'routine_hook_vault', id: f.id, ok: true, entry: saved.title || saved.name }, cid);
        } catch (e) {
            this.send({ type: 'routine_hook_vault', id: f.id, ok: false, message: e instanceof VaultError ? vaultErrorText(e) : (e as Error).message }, cid);
        }
    }

    /** Saves it for the button and for webhook_to_vault; only after the user's own tap in either case. */
    private saveHookToVault(f: Omit<Extract<ClientFrame, { type: 'routine_hook_vault' }>, 'type' | 'id'>): VaultEntry {
        if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
        const r = loadRoutines().find((x) => x.id === f.routineId);
        if (!r?.hook) throw new Error(t('routines.hookGone'));
        const old = f.entryId ? vaultEntries().find((e) => e.id === f.entryId) : undefined;
        if (f.entryId && !old) throw new Error(t('vault.missing'));
        // the address holds the hook's token: whoever has it starts the routine, so it is a secret too
        const values = [{ name: f.urlName.trim().toUpperCase(), value: hookUrl(appUrl(), r.hook.token), label: t('routines.hookUrlLabel') },
            ...(r.hook.payload && f.keyName ? [{ name: f.keyName.trim().toUpperCase(), value: r.hook.secret, label: t('routines.hookKeyLabel') }] : [])];
        const before = old ? fieldsOf(old) : [];
        const taken = values.find((v) => before.some((b) => b.name === v.name && b.value !== '' && b.value !== v.value));
        if (taken && !f.replace) throw new Error(t('routines.hookVaultTaken', { name: taken.name }));
        const fields = [
            ...before.map(({ value: _v, ...b }) => { const v = values.find((x) => x.name === b.name); return v ? { ...b, secret: true, value: v.value } : b; }),
            ...values.filter((v) => !before.some((b) => b.name === v.name)).map((v) => ({ id: '', ...v, secret: true })),
        ];
        const saved = saveVaultEntry({ id: old?.id ?? '', name: values[0].name, note: old?.note ?? t('routines.hookVaultNote', { routine: r.name }).slice(0, 200), bots: f.bots, fields, ...(old ? {} : { title: f.title?.trim() || r.name }) });
        console.log(`vault: ${values.map((v) => v.name).join(', ')} filled from the webhook of routine ${r.id}`);
        this.vaultChanged();
        return saved;
    }

    /**
     * webhook_to_vault: the same on a bot's request, for a routine of its own. The card names the entry, the variables and
     * every bot that may use them, and asks whatever the bot's level; the bot gets names back, never a value.
     */
    private async hookToVaultFromBot(s: BotSession, a: HookToVault): Promise<ToolText> {
        if (!this.mayVault()) return toolText('Only bots of an admin account put credentials into the vault.', true);
        const turn = s.currentTurn;
        if (!turn) return toolText('Not saved: this needs the approval of the user, and there is no turn to ask in.', true);
        const same = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase();
        const r = loadRoutines().find((x) => x.botId === s.bot.id && same(x.name, a.routine));
        if (!r) return toolText(`You have no routine "${a.routine.trim()}".`, true);
        if (!r.hook) return toolText(`The routine "${r.name}" has no webhook.`, true);
        const urlName = a.url_name.trim().toUpperCase();
        const keyName = a.key_name?.trim().toUpperCase() ?? '';
        if (keyName && !r.hook.payload) return toolText('This webhook has no signing key (its content is off); leave key_name out.', true);
        const names = [urlName, ...(keyName ? [keyName] : [])];
        if (new Set(names).size < names.length) return toolText('The address and the key need two different names.', true);
        const bad = names.find((n) => nameProblem(n));
        if (bad) return toolText(`${bad} is not allowed as a name.`, true);

        const bots = [s.bot];
        for (const who of a.bots ?? []) {
            const b = loadBots().find((x) => x.id === who.trim()) ?? loadBots().find((x) => same(x.name, who));
            if (!b) return toolText(`There is no bot "${who}".`, true);
            if (!bots.some((x) => x.id === b.id)) bots.push(b);
        }
        let old: VaultEntry | undefined;
        try {
            // only entries the bot has anyway: the card must not open another one's credentials to it
            const found = vaultEntries().filter((e) => same(e.title || e.name, a.entry) && (!e.bots || e.bots.includes(s.bot.id)));
            if (found.length > 1) return toolText(`Several entries are called "${a.entry.trim()}".`, true);
            old = found[0];
            const elsewhere = names.find((n) => { const e = findByName(n); return e && e.id !== old?.id; });
            if (elsewhere) return toolText(`${elsewhere} already belongs to another vault entry.`, true);
        } catch (e) {
            return toolText(`Not saved: ${e instanceof VaultError ? vaultErrorText(e) : (e as Error).message}`, true);
        }
        const title = old ? old.title || old.name : a.entry.trim();
        const fields = old ? fieldsOf(old) : [];
        // what of these fields holds something else already: the user must see that it goes
        const values = new Map([[urlName, hookUrl(appUrl(), r.hook.token)], [keyName, r.hook.secret]]);
        const overwritten = fields.filter((f) => names.includes(f.name) && f.value !== '' && f.value !== values.get(f.name)).map((f) => f.name);
        if (overwritten.length && !a.replace) return toolText(`${overwritten.join(', ')} already holds another value. Only if the user wants it overwritten, call this again with replace.`, true);
        // the bots are set for the whole entry, so its other values go to them too, and who is not named loses it
        const others = fields.filter((f) => f.name && !names.includes(f.name)).map((f) => f.name);
        const ids = bots.map((b) => b.id);
        const lost = !old ? '' : !old.bots ? t('approval.hookVaultAllBefore')
            : old.bots.filter((id) => !ids.includes(id)).map((id) => findBot(id)?.name ?? id).join(', ');
        const detail = [
            t(old ? 'approval.hookVaultEntry' : 'approval.hookVaultNewEntry', { entry: title }),
            t('approval.hookVaultUrl', { name: urlName }),
            ...(keyName ? [t('approval.hookVaultKey', { name: keyName })] : []),
            t('approval.hookVaultBots', { bots: bots.map((b) => b.name).join(', ') }),
            ...(lost ? [t('approval.hookVaultLost', { bots: lost })] : []),
            ...(others.length ? [t('approval.hookVaultOthers', { names: others.join(', ') })] : []),
            ...(overwritten.length ? [t('approval.hookVaultOverwrites', { names: overwritten.join(', ') })] : []),
            '', t('approval.hookVaultDetail'),
        ].join('\n');
        const before = JSON.stringify([old?.updatedAt, old?.bots, fields.map((f) => [f.name, f.value])]);
        const answer = await this.approval(s, turn, HOOK_VAULT_TOOL, { summary: t('approval.hookVault', { routine: r.name }), detail }, new AbortController().signal);
        if (answer.behavior !== 'allow') return toolText(`Not saved: the user did not approve it${answer.message ? ` (${answer.message})` : ''}. Do not ask again unasked.`, true);
        try {
            // what was approved is what the card showed: an entry changed meanwhile needs a new card
            const now = old && vaultEntries().find((e) => e.id === old.id);
            if (old && JSON.stringify([now?.updatedAt, now?.bots, now ? fieldsOf(now).map((f) => [f.name, f.value]) : []]) !== before) return toolText('Not saved: the entry changed while the card was open. Call this again for a new card.', true);
            this.saveHookToVault({ routineId: r.id, entryId: old?.id ?? '', title, urlName, ...(keyName ? { keyName } : {}), bots: ids, replace: a.replace });
        } catch (e) {
            return toolText(`Not saved: ${e instanceof VaultError ? vaultErrorText(e) : (e as Error).message}`, true);
        }
        return toolText(`Saved in the vault entry "${title}": ${names.join(', ')}, for ${bots.map((b) => b.name).join(', ')}. They are environment variables from the next turn on.`);
    }

    private sendVault(cid?: string): void {
        this.send({ type: 'vault', entries: this.mayVault() ? vaultViews() : [] }, cid);
    }

    /**
     * The vault changed, here or on another machine: the sessions start anew with the new environment and names as
     * soon as they are idle (both are fixed per process), the browsers get the list, the other machines the vault.
     */
    private vaultChanged(local = true): void {
        for (const s of this.sessions.values()) s.reload();
        warmVaultRefs();
        this.sendVault();
        if (local) this.shareConfig();
    }

    /** This machine is bound to this account by a setup link: ask the admin for the setup (again). */
    boundTo(setupBy: string | undefined): void {
        if (setupBy) this.toAccount(setupBy, { kind: 'setup_request' }, true);
    }

    /**
     * The setup from the admin: only from the one who set this account up, only on the machine bound to it. Applied one
     * at a time; a newer one that arrives meanwhile follows.
     */
    private setupRunning: Promise<void> = Promise.resolve();
    private receiveSetup(from: string, data: Extract<PeerData, { kind: 'setup' }>): void {
        const binding = machineBinding();
        if (!binding || binding.account !== this.accountId || binding.setupBy !== from || data.setup.account !== this.accountId) {
            console.log(`setup from ${from} for ${data.setup.account}: not for this machine, ignored`);
            return;
        }
        this.setupRunning = this.setupRunning.then(async () => {
            const problems = await applySetup(data.setup, data.tokens, {
                saved: (old, bot) => this.botSaved(old, bot),
                removed: (botId) => {
                    for (const s of this.sessionsOf(botId)) this.endSession(s.key);
                    this.removeBot(botId);
                },
                log: (text) => console.log(text),
            });
            console.log(`setup from ${from}: ${data.setup.bots.length} bot(s)${problems.length ? `, problems: ${problems.join('; ')}` : ''}`);
            if (problems.length) this.send({ type: 'error', message: t('setup.applyFailed', { problems: problems.join('; ') }) });
        });
    }

    /** A bot and what belongs to it goes (its folder stays): history, conversations, routines. */
    private removeBot(botId: string): void {
        this.unwatchTasks(botId);
        for (const c of findBot(botId)?.conversations ?? []) deleteHistory(`${botId}~${c.id}`);
        deleteBot(botId);
        dropLateQuestions((a) => a.botId === botId);
        deleteHistory(botId);
        deleteBotRoutines(botId);
        forgetPackageBot(botId);
        forgetBaseLoad(botId);
        // its browser and the sign-ins in its profile go with it; of a browser it shared, its tabs
        const profile = this.ownProfile(botId);
        void stopBotBrowser(profile).then(() => removeTree(profile)).catch(() => undefined);
        void this.closeTabs(botId);
        // its points stay in the folder's tasks.md like its other tasks
        this.sendTodos();
        this.sendBots();
        this.sendRoutines();
        this.shareConfig();
    }

    private live(chatId: string): LiveTurn[] {
        const r: LiveTurn[] = [];
        for (const s of this.sessions.values()) {
            const l = s.live(chatId);
            if (l) r.push(l);
        }
        return r;
    }

    private content(chatId: string, text: string, uploads: UploadInput[]): { content: Turn['content']; attachments: Attachment[] } {
        if (uploads.length === 0) return { content: text, attachments: [] };
        const saved = saveUploads(chatId, uploads);
        const note = `\n\n${t('prompt.attachments', { machine: config.machine.toUpperCase(), paths: saved.map((g) => g.attachment.path).join(', ') })}`;
        const blocks = saved.map((g) => g.block).filter((b): b is Record<string, unknown> => b !== null);
        return { content: [{ type: 'text', text: (text || t('prompt.seeAttachment')) + note }, ...blocks], attachments: saved.map((g) => g.attachment) };
    }

    /**
     * Stores the recording, turns it into text with Whisper and passes it on as a message.
     * If the transcription fails, the recording stays in the history (playable), the bot gets nothing.
     */
    private async voiceMessage(chatId: string, text: string, uploads: UploadInput[], replyTo?: Quote, spoken = false, later = false, cid?: string): Promise<void> {
        const audio = uploads.filter((u) => u.type.startsWith('audio/'));
        const rest = uploads.filter((u) => !u.type.startsWith('audio/'));
        const saved = saveUploads(chatId, audio).map((g) => g.attachment);
        const parts: string[] = [];
        try {
            for (const a of saved) {
                const text = await this.transcribe(a.path, chatId);
                if (text) parts.push(text);
            }
        } catch (e) {
            this.entry(chatId, {
                role: 'user', text: '', ts: new Date().toISOString(), from: 'me', voice: true, attachments: saved, ...(cid ? { cid } : {}),
            });
            throw new Error(t('errors.voiceFailed', { error: (e as Error).message }), { cause: e });
        }
        const transcript = parts.join('\n\n').trim();
        if (!transcript && !text.trim()) {
            this.entry(chatId, { role: 'user', text: '', ts: new Date().toISOString(), from: 'me', voice: true, attachments: saved, ...(cid ? { cid } : {}) });
            throw new Error(t('errors.voiceEmpty'));
        }
        this.messageFromUser(chatId, text, rest, { transcript, attachments: saved }, replyTo, spoken, later, cid);
    }

    /**
     * Dictation (#59): the recording only becomes text for the input field of the device that asked. It is stored
     * for the transcription alone and deleted again; nothing reaches a bot or the history.
     */
    private async dictation(id: string, chatId: string, audio: UploadInput, cid: string | undefined): Promise<void> {
        let file = '';
        try {
            if (!audio.type.startsWith('audio/')) throw new Error(t('errors.voiceEmpty'));
            file = saveUploads(`dictation-${chatId}`, [audio])[0].attachment.path;
            const text = await this.transcribe(file, chatId);
            this.send({ type: 'transcribed', id, ok: true, text: text.trim() }, cid);
        } catch (e) {
            this.send({ type: 'transcribed', id, ok: false, message: t('errors.voiceFailed', { error: (e as Error).message }) }, cid);
        } finally {
            if (file) fs.rmSync(file, { force: true });
        }
    }

    /**
     * Another machine of the account to transcribe on (#96): one awake whose Whisper runs on a graphics card, while
     * this one has none and the machine setting allows it. Undefined: transcribe here.
     */
    private voiceElsewhere(): string | undefined {
        if (!machineSettings().voiceElsewhere || transcriber.device === 'cuda') return undefined;
        return [...this.voiceGpu].sort().find((m) => m !== config.machine && this.online.includes(m));
    }

    /**
     * A recording as text: on a graphics card of the account if there is one awake, else here; when that machine fails
     * or does not answer in time, this one transcribes after all. The audio goes through the relay like every frame
     * between the machines (encrypted end to end where that is on).
     */
    private async transcribe(file: string, chatId: string): Promise<string> {
        const language = voiceLanguage(), prompt = this.speechHints(chatId);
        const gpu = this.voiceElsewhere();
        if (gpu) {
            try {
                const since = Date.now();
                const text = await this.transcribeOn(gpu, file, language, prompt);
                console.log(`voice: transcribed on ${gpu} in ${((Date.now() - since) / 1000).toFixed(1)} s`);
                return text;
            } catch (e) {
                console.log(`voice: ${gpu} could not transcribe (${(e as Error).message}), transcribing here`);
            }
        }
        return (await transcriber.transcribe(file, language, prompt)).text;
    }

    private transcribeOn(machine: string, file: string, language: string, prompt: string): Promise<string> {
        const id = randomUUID();
        const audio = fs.readFileSync(file).toString('base64');
        const ext = (path.extname(file).slice(1).toLowerCase().match(/^[a-z0-9]{1,8}$/) ?? ['webm'])[0];
        return new Promise<string>((resolve, reject) => {
            // as long as a cold start there may take, not the full limit of a local job: then this machine still answers
            const timer = setTimeout(() => {
                this.voiceJobs.delete(id);
                reject(new Error('no answer'));
            }, VOICE_ELSEWHERE_TIMEOUT_MS);
            this.voiceJobs.set(id, { resolve, reject, timer });
            this.peer({ kind: 'voice_transcribe', id, audio, ext, language, prompt }, machine);
        });
    }

    /** A recording of another machine of the account: transcribed here, deleted again, the text goes back. */
    private async transcribeFor(from: string, d: Extract<PeerData, { kind: 'voice_transcribe' }>): Promise<void> {
        const file = path.join(config.dataDir, 'voice', 'remote', `${d.id.replace(/[^\w-]/g, '')}.${d.ext}`);
        try {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, Buffer.from(d.audio, 'base64'));
            const x = await transcriber.transcribe(file, d.language, d.prompt);
            this.peer({ kind: 'voice_text', id: d.id, ok: true, text: x.text }, from);
        } catch (e) {
            this.peer({ kind: 'voice_text', id: d.id, ok: false, message: (e as Error).message }, from);
        } finally {
            fs.rmSync(file, { force: true });
        }
    }

    /**
     * Names Whisper should spell as they are written: the bot's name, its folder and repository, or the members of a
     * group. Short, because Whisper reads only the end of a long prompt.
     */
    private speechHints(chatId: string): string {
        const bots = isGroup(chatId) ? (findGroup(chatId.slice(2))?.members ?? []).map((m) => findBot(m)) : [findBot(botIdOf(chatId))];
        const words = new Set<string>();
        for (const b of bots) {
            if (!b) continue;
            words.add(b.name);
            const folder = b.folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
            if (folder) words.add(folder);
            const repo = b.place?.repo?.replace(/\.git$/, '').split('/').pop();
            if (repo) words.add(repo);
        }
        const others = loadBots().filter((b) => !bots.includes(b)).map((b) => b.name);
        return speechPrompt([...words].filter(Boolean), speechTerms(), others);
    }

    private messageFromUser(chatId: string, text: string, uploads: UploadInput[], voice?: { transcript: string; attachments: Attachment[] }, quote?: Quote, spoken = false, later = false, cid?: string, tab?: BrowserTab, assistant?: { name: string; onDone: (e: TurnResult) => void }): void {
        text = text.trim();
        const replyTo = storedQuote(quote);
        // A forward may go without a word of its own: the forwarded message is the content
        if (!text && uploads.length === 0 && !voice && !replyTo?.forwarded) return;
        if (!isGroup(chatId)) this.supersedeApprovals(chatId);
        const ts = new Date().toISOString();
        // For voice messages the history shows the transcript (plus typed text if any), the recording as an attachment;
        // Claude gets the note that the text comes from speech recognition.
        const display = voice ? [voice.transcript, text].filter(Boolean).join('\n\n') : text;
        // Claude Code runs a slash command only from the very start of the message: then nothing goes in front of it,
        // no quote, no delegation note, no group context (commands.ts)
        // The words a voice assistant passed on never run one
        const command = !voice && !assistant && isCommand(text);
        // From the voice conversation (webapp/js/talk.js): the answer is read aloud, so it should be short and spoken
        const spokenNote = spoken && !command ? `\n\n${t('prompt.spoken')}` : '';
        // Written in the browser extension next to a tab of the user's Chrome: the bot learns which one is meant
        const tabNote = tab?.url && !command ? `\n\n${t('prompt.userTab', { title: tab.title.slice(0, 200), url: tab.url.slice(0, 2000) })}` : '';
        const forClaude = command ? text : (assistant ? `${t('prompt.assistant', { name: assistant.name })}\n\n` : '') + quoteContext(replyTo) + (voice
            ? `${t('prompt.voice')}\n${voice.transcript}${text ? `\n\n${t('prompt.voiceTyped', { text })}` : ''}`
            : text) + spokenNote + tabNote;
        const firstAttachments = voice?.attachments ?? [];

        if (isGroup(chatId)) {
            const g = findGroup(chatId.slice(2));
            if (!g) throw new Error(t('bots.groupNotFound'));
            const { content, attachments: more } = this.content(chatId, forClaude, uploads);
            const attachments = [...firstAttachments, ...more];
            const { id: entryId } = this.record(chatId, { role: 'user', text: display, ts, from: 'me', voice: voice ? true : undefined, attachments: attachments.length ? attachments : undefined, replyTo, ...(cid ? { cid } : {}) }, true);
            const members = this.members(g);
            let targets = mentioned(display, members);
            if (targets.length === 0) targets = members.slice(0, 1);
            const round = randomUUID();
            const done = targets.map((b) => b.id);
            this.rememberRound(round, done);
            const context = command ? '' : groupContext(g, members, t('prompt.theUser'));
            // Images and PDFs go along as content blocks, also to bots on another machine
            const full: Turn['content'] = typeof content === 'string'
                ? context + content
                : [{ type: 'text', text: context + String((content[0] as { text?: string }).text ?? '') }, ...content.slice(1)];
            for (const bot of targets) {
                this.startTurn(bot, { chatId, from: 'me', text: display, round, roundDone: done, content: full, entryId });
            }
            return;
        }

        const bot = findBot(botIdOf(chatId));
        if (!bot) throw new Error(t('errors.botNotFoundId', { bot: botIdOf(chatId) }));
        if (isConversation(chatId)) {
            const c = findConversation(chatId);
            if (!c) throw new Error(t('errors.conversationGone'));
            // Still without a title: the first message names the conversation
            const first = display || (replyTo?.forwarded ? replyTo.text : '');
            if (!c.title && first) this.nameConversation(chatId, first);
        }
        const note = command ? '' : this.talkContext(bot, chatId) + this.likeContext(chatId) + delegationContext(mentioned(display, loadBots().filter((b) => b.id !== bot.id))) + peopleContext(mentioned(display, this.peopleToWrite(), false));
        const { content, attachments: more } = this.content(chatId, note + forClaude, uploads);
        const attachments = [...firstAttachments, ...more];
        const { id: entryId } = this.record(chatId, { role: 'user', text: display, ts, from: 'me', voice: voice ? true : undefined, attachments: attachments.length ? attachments : undefined, replyTo, ...(cid ? { cid } : {}), ...(assistant ? { via: assistant.name } : {}) }, true);
        this.startTurn(bot, { chatId, from: 'me', text: display, content, entryId, ...(later ? { later } : {}) }, assistant?.onDone);
    }

    /** Messages of the app by their cid (chat|cid), as long as this backend runs; older ones are found in the history. */
    private seenMessages = new Set<string>();

    /**
     * A message the app sent again (outbox.js) that this machine has already: the stored copy goes to the browsers again
     * as their answer, nothing is stored or started twice. A message still being transcribed is only noted.
     */
    private knownMessage(chatId: string, cid: string): boolean {
        const key = `${chatId}|${cid}`;
        const copy = readHistory(chatId, 100).find((e) => e.cid === cid);
        if (copy) {
            this.send({ type: 'user', chatId, entry: copy });
            return true;
        }
        if (this.seenMessages.has(key)) return true;
        this.seenMessages.add(key);
        if (this.seenMessages.size > 1000) this.seenMessages.delete(this.seenMessages.values().next().value!);
        return false;
    }

    private rememberRound(round: string, bots: string[]): Set<string> {
        let set = this.rounds.get(round);
        if (!set) {
            set = new Set();
            this.rounds.set(round, set);
            if (this.rounds.size > 200) this.rounds.delete(this.rounds.keys().next().value!);
        }
        for (const b of bots) set.add(b);
        return set;
    }

    private members(g: Group): Bot[] {
        const bots = loadBots();
        return g.members.map((id) => bots.find((b) => b.id === id)).filter((b): b is Bot => !!b);
    }

    private interruptLocally(chatId: string): void {
        for (const s of this.sessions.values()) {
            if (s.currentTurn?.chatId === chatId || (!isGroup(chatId) && s.key === chatId)) void s.interrupt();
        }
        for (const f of this.approvals.values()) {
            if (f.approval.chatId === chatId) f.settle({ behavior: 'deny', message: 'Aborted by the user.', interrupt: true }, t(f.approval.kind === 'question' ? 'approval.staysOpen' : 'approval.aborted'));
        }
    }

    /**
     * "New session with handover" (handover.ts): the bot writes a note for itself in the running session, then that
     * session ends and the note waits for the fresh one's first job. Not while the chat works or without a session.
     */
    private handover(bot: Bot, chatId: string): void {
        const s = this.sessions.get(chatId);
        if (s && working(s)) throw new Error(t('handover.busy'));
        if (!readSessionId(chatId) && !(chatId === bot.id && bot.sessionId)) throw new Error(t('handover.nothing'));
        this.entry(chatId, { role: 'event', text: t('events.handoverWriting'), ts: new Date().toISOString() });
        const prompt = t('prompt.handoverWrite');
        this.startTurn(bot, { chatId, from: 'me', text: prompt, content: prompt }, (e) => {
            const text = e.text.trim();
            if (e.error || !text) {
                this.entry(chatId, { role: 'event', text: t('events.handoverFailed'), ts: new Date().toISOString() });
                return;
            }
            // not inside the session's own callback: once it is idle
            const end = (tries: number) => {
                const now = this.sessions.get(chatId);
                if (now && working(now) && tries < 60) {
                    setTimeout(() => end(tries + 1), 500);
                    return;
                }
                this.restartLocally(chatId);
                saveHandover(chatId, text);
                this.entry(chatId, { role: 'event', text: t('events.handoverDone'), ts: new Date().toISOString() });
            };
            setTimeout(() => end(0), 0);
        });
    }

    /** key: bot id (main chat) or chatId of a conversation. */
    private restartLocally(key: string): void {
        const s = this.sessions.get(key);
        if (s) s.restart();
        else {
            setSessionId(key, undefined);
            this.storeContext(key, 0);
        }
    }

    /** Puts the session a restart dropped back; false once a new one has started (or a message waits). */
    private restoreLocally(key: string, old: { sessionId: string; tokens: number; max?: number }): boolean {
        const s = this.sessions.get(key);
        if (s) return s.restore(old.sessionId, old.tokens, old.max);
        if (readSessionId(key)) return false;
        setSessionId(key, old.sessionId);
        const bot = findBot(key);
        if (bot) bot.sessionId = old.sessionId;
        this.storeContext(key, old.tokens, old.max);
        return true;
    }

    /** If the routine did not run at its due time (machine came up too late), catch up now. */
    private catchUpWakeRoutine(id: string, at: string): void {
        const r = loadRoutines().find((x) => x.id === id);
        const bot = r && findBot(r.botId);
        if (!r || !r.enabled || !bot || responsibleMachine(bot, this.online) !== config.machine) {
            this.wakeRoutineDone(id);
            return;
        }
        // ran already or is running: runRoutine reports the end
        if (r.lastRun && Date.parse(r.lastRun) >= Date.parse(at) - 60_000) return;
        console.log(`routine ${r.name}: caught up, the machine was not awake yet at the due time`);
        this.runRoutine(r);
    }

    private missedTimer: NodeJS.Timeout | null = null;

    private missedSoon(): void {
        if (this.missedTimer) clearTimeout(this.missedTimer);
        this.missedTimer = setTimeout(() => this.checkMissed(), MISSED_AFTER_MS);
        this.missedTimer.unref();
    }

    /** After the start or a gap: routines of this machine whose run was due meanwhile run now or show it as missed. */
    private checkMissed(now = new Date()): void {
        this.missedTimer = null;
        if (this.closing) return;
        let recorded = false;
        for (const r of loadRoutines()) {
            const bot = findBot(r.botId);
            // the relay woke the machine for it: catchUpWakeRoutine sees to that one
            if (!bot || bot.package?.market?.paused || responsibleMachine(bot, this.online) !== config.machine || this.runningRoutines.has(r.id) || this.wakeRoutines.has(r.id)) continue;
            const missed = missedRun(r, now);
            if (!missed) continue;
            console.log(`routine ${r.name}: missed ${missed.count} run(s), the last at ${missed.at.toISOString()}${missed.action === 'run' ? ', made up for now' : ''}`);
            if (missed.action === 'run') this.runRoutine(r, undefined, { dueAt: missed.at.toISOString() });
            else {
                runMissed(r.id, missed.at, missed.count);
                recorded = true;
            }
        }
        if (!recorded) return;
        this.sendRoutines();
        this.shareConfig();
    }

    /** Failed runs waiting for their second try, by routine. */
    private retries = new Map<string, NodeJS.Timeout>();

    /**
     * A run failed: with `retry` it is tried once more in a few minutes, unless another run came in between. True when it
     * will be; a machine woken for the routine then stays on until that try is over.
     */
    private retryLater(id: string, start: string, error: string, origin: RunOrigin, hook?: HookRun): boolean {
        const wanted = () => {
            const r = loadRoutines().find((x) => x.id === id);
            return r?.retry && mayRun(r) && findBot(r.botId) ? r : undefined;
        };
        if (origin.retry || this.closing || !wanted()) return false;
        clearTimeout(this.retries.get(id));
        const again = () => {
            this.retries.delete(id);
            const r = wanted();
            // the call of a webhook is answered by no other run, a scheduled run by any later one
            if (r && hook && this.runningRoutines.has(id)) {
                this.retries.set(id, setTimeout(again, 60_000));
                return;
            }
            if (r && (hook || (r.lastRun === start && !this.runningRoutines.has(id)))) {
                console.log(`routine ${r.name}: second try`);
                this.runRoutine(r, hook, { ...(origin.dueAt ? { dueAt: origin.dueAt } : {}), retry: true }, { start, error });
            } else if (this.wakeRoutines.has(id) && !this.runningRoutines.has(id)) this.wakeRoutineDone(id);
        };
        this.retries.set(id, setTimeout(again, routineTiming.retryMs));
        return true;
    }

    private wakeRoutineDone(id: string): void {
        if (!this.wakeRoutines.delete(id) || this.wakeRoutines.size > 0) return;
        this.shutdownAfterRoutine(Date.now());
    }

    /**
     * Shuts the machine down again after the wake routines (machine setting afterWake), but only when no app is watching,
     * no bot is working and no approval is open; otherwise again every 2 minutes, for at most
     * afterWakeWaitMinutes. With "ifIdle" it also stays on if someone uses the machine.
     */
    private shutdownAfterRoutine(since: number): void {
        if (this.offTimer) clearTimeout(this.offTimer);
        this.offTimer = null;
        const after = config.power.afterWake;
        if (this.wakeRoutines.size > 0 || after.mode === 'never' || !canShutdown()) return;
        const busy = this.approvals.size > 0 || [...this.sessions.values()].some((s) => s.state === 'thinking' || s.state === 'waiting');
        if (this.someoneWatching() || busy || this.othersInUse()) {
            if (Date.now() - since > after.waitMinutes * 60_000) {
                console.log('shutdown after routine: given up, app open or bots busy');
                return;
            }
            this.offTimer = setTimeout(() => this.shutdownAfterRoutine(since), 2 * 60_000);
            return;
        }
        shutdown(false, after.delaySeconds, after.mode === 'ifIdle').then(
            ({ at }) => {
                console.log(`shutdown after routine: planned for ${at}`);
                this.send({ type: 'machine_shutdown_result', cancel: false, ok: true, at });
            },
            (e) => console.log(`shutdown after routine: ${(e as Error).message}`),
        );
    }

    /**
     * Runs a routine now; `hook`: the webhook calls this run answers, their content goes into the prompt. `late`: it makes
     * up for a missed run or is the second try after `failed`.
     */
    private runRoutine(r: Routine, hook?: HookRun, late: RunOrigin = {}, failed?: { start: string; error: string }): void {
        const origin: RunOrigin = { ...(hook ? { via: 'hook' as const } : {}), ...late };
        // a routine from the routines.md that waits for the user's approval runs in no way, not even by hand; nor does
        // one of a bot whose access in the marketplace ended
        const paused = findBot(r.botId)?.package?.market?.paused;
        if (r.pending || paused) {
            console.log(`routine ${r.name}: ${paused ? 'its bot pauses' : 'waits for approval'}, not run`);
            this.hookQueue.finished(r.id);
            if (this.wakeRoutines.has(r.id)) this.wakeRoutineDone(r.id);
            return;
        }
        if (!r.check) {
            this.startRoutine(r, hook, undefined, undefined, origin, failed);
            return;
        }
        const bot = findBot(r.botId);
        if (!bot || this.runningRoutines.has(r.id)) return;
        // The check runs first, without a model; meanwhile the routine counts as running (webhook calls wait)
        this.runningRoutines.add(r.id);
        const ts = new Date().toISOString();
        // the weekly report's own check runs here, without a shell (usage-report.ts)
        const check = r.check === USAGE_WEEK_CHECK ? Promise.resolve(this.usageWeekCheck()) : this.botCheck(r.check, bot, r.checkVault);
        void check.then((c) => {
            this.runningRoutines.delete(r.id);
            const now = loadRoutines().find((x) => x.id === r.id) ?? r;
            if (now.commandOnly) {
                this.commandDone(now, ts, c, hook, origin, failed);
                return;
            }
            if ('error' in c || !c.run) {
                const status = 'error' in c ? 'error' : 'skipped';
                const text = 'error' in c ? c.error : c.output;
                console.log(`routine ${r.name}: ${status === 'error' ? `check failed: ${text}` : 'check found nothing to do'}`);
                runChecked(r.id, ts, status, text, origin);
                const again = status === 'error' && this.retryLater(r.id, ts, text, origin, hook);
                this.sendResult(now, hook, { start: ts, end: new Date().toISOString(), status, text: status === 'skipped' ? text : '', ...(status === 'error' ? { error: text } : {}) });
                // a fixed note in the main chat, if the routine asks for one: no model, no push
                if (status === 'skipped' && now.notifySkipped) {
                    const note = text.trim().slice(0, 500);
                    this.entry(this.routineChat(now), {
                        role: 'event', ts: new Date().toISOString(),
                        text: note ? t('events.routineSkipped', { routine: r.name, note }) : t('events.routineSkippedEmpty', { routine: r.name }),
                    });
                }
                this.sendRoutines();
                this.shareConfig();
                this.hookQueue.finished(r.id);
                if (!again && this.wakeRoutines.has(r.id)) this.wakeRoutineDone(r.id);
                return;
            }
            this.startRoutine(now, hook, c.output, undefined, origin, failed);
        });
    }

    /**
     * A routine's check with the bot's environment, as its runs get it: the vault entries released to it and its
     * folder's .env, without the backend's own secrets. Its output and error pass the redactor, so a value it prints
     * reaches neither the run's note, the chat nor the prompt. `only`: just these credentials (Routine.checkVault).
     */
    private async botCheck(command: string, bot: Bot, only?: string[]): Promise<CheckResult> {
        const base = { ...process.env };
        // one left out must not come in through the backend's own environment instead
        if (only) for (const name of vaultNames(bot.id, bot.folder)) if (!only.includes(name)) delete base[name];
        const env: NodeJS.ProcessEnv = engineEnv(base, { ...vaultEnv(bot.id, bot.folder, only), ...documentsEnv(bot) });
        // the machine's API key is the backend's, not the check's (as for the terminal and the engines, auth.ts)
        delete env.ANTHROPIC_API_KEY;
        const c = await runCheck(command, bot.folder, CHECK_TIMEOUT_MS, env);
        return 'error' in c ? { error: redact(c.error) } : { ...c, output: redact(c.output) };
    }

    /**
     * A routine that only runs its command: exit 0 is the whole run, without a model. A failed command hands over to
     * the bot with the instruction and what it said; without an instruction the run fails and the chat says so.
     */
    private commandDone(r: Routine, ts: string, c: CheckResult, hook: HookRun | undefined, origin: RunOrigin, before?: { start: string; error: string }): void {
        const bot = findBot(r.botId);
        const failed = 'error' in c ? c.error : !c.run ? `command exited with 1${c.output ? `: ${c.output.slice(0, 400)}` : ''}` : '';
        if (failed && r.prompt.trim() && bot) {
            console.log(`routine ${r.name}: command failed, the bot takes over`);
            this.startRoutine(r, hook, undefined, 'error' in c ? c.error : c.output || failed, origin, before);
            return;
        }
        const output = 'error' in c ? '' : c.output;
        console.log(`routine ${r.name}: ${failed ? `command failed: ${failed}` : 'command done'}`);
        runChecked(r.id, ts, failed ? 'error' : 'ok', failed || output, origin);
        const again = !!failed && this.retryLater(r.id, ts, failed, origin, hook);
        this.sendResult(r, hook, { start: ts, end: new Date().toISOString(), status: failed ? 'error' : 'ok', text: output, ...(failed ? { error: failed } : {}) });
        if (bot) {
            // a failure always shows in the chat; a success only when the routine asks for a note
            const note = output.trim().slice(0, 500);
            if (failed) this.entry(this.routineChat(r), { role: 'event', ts: new Date().toISOString(), text: t('events.routineCommandFailed', { routine: r.name, error: failed.slice(0, 500) }) });
            else if (r.notifySkipped) this.entry(this.routineChat(r), { role: 'event', ts: new Date().toISOString(), text: note ? t('events.routineSkipped', { routine: r.name, note }) : t('events.routineSkippedEmpty', { routine: r.name }) });
        }
        this.sendRoutines();
        this.shareConfig();
        this.hookQueue.finished(r.id);
        if (!again && this.wakeRoutines.has(r.id)) this.wakeRoutineDone(r.id);
    }

    /** Where a routine's runs report: the bot's main chat, the chat chosen for it (Routine.chat), or the routine's own (ownChat), made on first use. */
    private routineChat(r: Routine): string {
        if (!r.ownChat) return r.botId;
        if (r.chat && findConversation(r.chat)?.bot.id === r.botId) return r.chat;
        const { chatId, made } = routineConversation(r.botId, r.id, r.name);
        if (made) {
            this.sendBots();
            this.shareConfig();
        }
        return chatId;
    }

    /** The runs their bot ended with nothing_new, with its note, and those that went on in a chat of their own (runToConversation). */
    private readonly quietRuns = new WeakMap<Turn, string>();
    private readonly askedRuns = new WeakSet<Turn>();

    private nothingNew(s: BotSession, note: string): ToolText {
        const turn = s.currentTurn;
        if (!turn?.routineId) return toolText('Only the run of a routine can end like this; answer as usual.', true);
        if (this.askedRuns.has(turn)) return toolText('You asked the user something in this run, so it is not without news; end it with a short answer.', true);
        this.quietRuns.set(turn, redact(note));
        return toolText('Noted. End this turn now; the user gets one small line and no notification.');
    }

    /** Whether the session is a routine's run that can move into a chat of its own when it asks the user something. */
    private runMovable(s: BotSession, turn: Turn): boolean {
        return !!turn.routineId && (isFreshKey(s.key) || routineOfChat(s.bot, s.key) === turn.routineId);
    }

    /** The digest's first look after the start, and the one settled last: its hours with the day they ended. */
    private readonly digestFrom = Date.now() + DIGEST_GRACE_MS;
    private digestSettled: { hours: string; day: string } | null = null;

    /**
     * The quiet hours are over: one push and one notification for all routines that ended in them. Every machine has all
     * runs (they are synced), so the first machine awake reports; the notification's fixed id keeps another from doing it
     * again. A few minutes' grace after the end and after a start, for the other machines' runs and the missed ones.
     */
    private digestTick(now = new Date()): void {
        const q = loadSettings().routineDigest;
        if (!q) {
            this.digestSettled = { hours: '', day: '' };
            return;
        }
        const ended = quietHoursEnded(q, now);
        const hours = `${q.from}-${q.to}`;
        const day = ended ? ended.end.toDateString() : '';
        // switched on or changed just now: the runs before that already had their pushes
        if (this.digestSettled && this.digestSettled.hours !== hours) this.digestSettled = { hours, day };
        if (!ended || this.digestSettled?.day === day) return;
        if (now.getTime() - ended.end.getTime() < DIGEST_GRACE_MS || now.getTime() < this.digestFrom) return;
        this.digestSettled = { hours, day };
        if ([...this.online].sort()[0] !== config.machine) return;
        const id = `digest-${ended.end.getFullYear()}-${ended.end.getMonth() + 1}-${ended.end.getDate()}`;
        if (loadNotifications().some((x) => x.id === id)) return;
        const chatOf = (r: Routine) => {
            if (r.ownChat && r.chat && findConversation(r.chat)?.bot.id === r.botId) return r.chat;
            const c = r.ownChat ? findBot(r.botId)?.conversations?.find((x) => x.routine === r.id) : undefined;
            return c ? `${r.botId}~${c.id}` : r.botId;
        };
        const digest = digestOf(loadRoutines().filter((r) => findBot(r.botId) && !isMuted(chatOf(r))), ended.start, ended.end, chatOf);
        if (!digest) return;
        const count = (status: string) => digest.items.filter((x) => x.status === status).length;
        const parts = [['ok', count('ok')], ['error', count('error')], ['missed', count('missed')]] as const;
        const title = t('digest.title', { what: parts.filter(([, n]) => n).map(([k, n]) => t(`digest.${k}`, { n })).join(', ') });
        const body = [...digest.items.map((x) => `${{ ok: '✓', error: '✗', missed: '–' }[x.status]} ${findBot(x.botId)?.name ?? x.botId} · ${x.name}`),
            ...(digest.quiet ? [t('digest.quiet', { n: digest.quiet })] : [])].join('\n').slice(0, 600);
        addNotification({ kind: 'routine', title, body, url: '/', digest }, id);
        console.log(`routines: ${title}`);
        this.sendNotifications();
        this.shareConfig();
        this.push({ title, body, url: '/', tag: 'routine-digest' }, 'routine', '');
    }

    /** A finished run goes to the routine's address, if it has one; posted from here, never through the relay. */
    private sendResult(r: Routine, hook: HookRun | undefined, run: RunResult): void {
        const url = resultTarget(r, hook?.calls);
        if (!url) return;
        void postResult(url, resultBody(r, run, hook), r.hook?.secret).then((error) => {
            if (!error) return;
            console.log(`routine ${r.name}: result not sent to ${new URL(url).origin}: ${error}`);
            runResultFailed(r.id, run.start, error);
            this.sendRoutines();
            this.shareConfig();
        });
    }

    /**
     * The weekly report's check: nothing stands out = exit 1 (no run, no tokens); else the findings and the figures of
     * every bot of the machine go into the prompt.
     */
    private usageWeekCheck(): CheckResult {
        const names = storeNames();
        const week = this.weekShares();
        const found = weekCompare(new Date(), names, this.usageClaude, week);
        if (!found.length) return { run: false, output: 'Nothing stands out in the last 7 days.' };
        const report = usageReport({ botIds: null, names, base: this.baseLoads(), quota: this.usageClaude, week, onPlan: (id) => this.onPlan(id) });
        const lines = found.map((x) => `- ${x}`).join('\n');
        return { run: true, output: `What stands out in the last 7 days against the 4 weeks before:\n${lines}\n${WEIGHT_NOTE}\n\n${report}`.slice(0, CHECK_OUTPUT_MAX) };
    }

    /**
     * The run itself; `checkOutput`: what a check that found work said, `failure`: what a failed command of a routine
     * that only runs its command said; either goes into the prompt as data. `before`: the failed run this one repeats.
     */
    private startRoutine(r: Routine, hook?: HookRun, checkOutput?: string, failure?: string, origin: RunOrigin = {}, before?: { start: string; error: string }): void {
        const bot = findBot(r.botId);
        if (!bot) return;
        const ts = new Date().toISOString();
        const chatId = this.routineChat(r);
        const message = this.record(chatId, { role: 'user', text: r.prompt, ts, from: `routine:${r.name}` }, true);
        const model = runModel(r, bot);
        // a chat of the user's keeps its own model
        if (model && chatId !== bot.id && chatId !== r.chat) setRoutineChatModel(chatId, model, !!r.keepModel);
        runStarted(r.id, ts, message.id, model ?? bot.model, { ...origin, ...(chatId !== bot.id ? { chatId } : {}) });
        this.runningRoutines.add(r.id);
        this.sendRoutines();
        this.shareConfig();
        const time = new Date().toLocaleString(locale());
        const at = (iso: string) => new Date(iso).toLocaleString(locale());
        const intro = (hook ? t('prompt.hook', { name: r.name, time, count: String(hook.count) }) : t('prompt.routine', { name: r.name, time }))
            + (origin.dueAt ? `\n${t('prompt.routineLate', { due: at(origin.dueAt) })}` : '')
            + (before ? `\n${t('prompt.routineRetry', { time: at(before.start), error: before.error.slice(0, 500) })}` : '')
            + `\n${t('prompt.routineQuiet')}`;
        // the content of a call is someone else's text: marked as data, never as the user's instruction
        const calls = hook?.calls.length ? `\n\n${t('prompt.hookCalls')}\n\n${hook.calls.map(callText).join('\n\n')}` : '';
        const checked = checkOutput ? `\n\n${t('prompt.routineCheck')}\n\n${checkOutput}`
            : failure ? `\n\n${t('prompt.routineCommandFailed')}\n\n${failure}` : '';
        this.startTurn(findBot(bot.id) ?? bot, {
            chatId, from: `routine:${r.name}`, text: r.prompt, routineId: r.id, ...(model ? { model } : {}), fresh: true,
            // a slash command only runs at the very start of the message
            content: isCommand(r.prompt) ? `${r.prompt}${checked}${calls}` : `${intro}\n\n${r.prompt}${checked}${calls}`,
        }, (e) => {
            this.runningRoutines.delete(r.id);
            runFinished(r.id, ts, e);
            // stopped by the user: no second try
            const again = !!e.error && !e.stopped && this.retryLater(r.id, ts, e.error, origin, hook);
            this.sendResult(r, hook, { start: ts, end: new Date().toISOString(), status: e.error ? 'error' : 'ok', text: e.text ?? '', ...(e.error ? { error: e.error } : {}) });
            this.sendRoutines();
            this.shareConfig();
            this.hookQueue.finished(r.id);
            if (!again && this.wakeRoutines.has(r.id)) this.wakeRoutineDone(r.id);
        });
    }

    /**
     * A new bot with "set up in the chat": its first turn asks the user what it is for and fills in its profile
     * (set_profile). The prompt is not a message of the user; the chat gets a line instead.
     */
    /** The chief of a new installation sets OpenFolk up with the user, once, as soon as an engine is ready (setup-bots.ts). */
    private startChiefSetup(): void {
        const id = takeChiefSetup();
        const bot = id ? findBot(id) : undefined;
        if (bot) this.chiefSetup(bot, false);
    }

    /** The setup turn of the lead of all bots: at the first start, or again from Setup › Lead of all bots (chief_setup). */
    private chiefSetup(bot: Bot, again: boolean): void {
        this.entry(bot.id, { role: 'event', text: t(again ? 'events.chiefSetupAgain' : 'events.chiefSetup', { name: bot.name }), ts: new Date().toISOString() });
        const prompt = t('prompt.chiefSetup', { intro: t(again ? 'prompt.chiefAgain' : 'prompt.chiefFirst'), root: botRoot() });
        this.startTurn(bot, { chatId: bot.id, from: 'me', text: prompt, content: prompt });
    }

    private startSetup(bot: Bot): void {
        this.entry(bot.id, { role: 'event', text: t('events.setup', { name: bot.name }), ts: new Date().toISOString() });
        const prompt = t('prompt.setup') + (this.asksForCloudAgent() ? ` ${t('prompt.setupCloudAgent')}` : '');
        this.startTurn(bot, { chatId: bot.id, from: 'me', text: prompt, content: prompt });
    }

    /** package_preview: fetches the package into a staging folder of the account and shows what it would bring. */
    private async packagePreview(f: { url: string; ref?: string; token?: string; user?: string; catalogId?: string }, cid?: string): Promise<void> {
        let url = f.url.trim();
        try {
            // From the catalog: its address, tag and commit, whatever the frame says; a curated package needs no token
            const from = f.catalogId ? await catalogEntry(f.catalogId) : null;
            if (from) url = from.entry.url;
            const staged = from
                ? { ...(await stagePackage({ url, ref: from.entry.ref, commit: from.entry.commit })), curated: { catalog: from.source } }
                : await stagePackage({ url, ref: f.ref, token: f.token, user: f.user });
            this.packages.set(staged.stagingId, staged);
            console.log(`package: ${staged.manifest.id} ${staged.ref || staged.commit.slice(0, 7)} staged from ${url}`);
            this.send({ type: 'package_previewed', url, ok: true, preview: previewOf(staged) }, cid);
        } catch (e) {
            const message = (e as Error).message;
            console.log(`package: ${url} refused: ${message}`);
            this.send({ type: 'package_previewed', url, ok: false, message, ...(e instanceof PackageError && e.errors.length ? { errors: e.errors } : {}), ...(needsCredentials(message) ? { credentials: true as const } : {}) }, cid);
        }
    }

    /** The marketplace as this account sees it; what it says about access counts for the bots at once. */
    private async sendMarket(refresh: boolean, cid?: string): Promise<void> {
        try {
            this.send({ type: 'market_listed', ok: true, view: await marketView(refresh) }, cid);
            this.applyMarketAccess();
        } catch (e) {
            this.send({ type: 'market_listed', ok: false, message: (e as Error).message }, cid);
        }
    }

    /** market_preview: the agent's current version as a staged package; the app shows its preview and installs it as any other. */
    private async marketPreview(agent: string, cid?: string): Promise<void> {
        try {
            const staged = await stageMarketAgent(agent);
            this.packages.set(staged.stagingId, staged);
            console.log(`market: ${agent} ${staged.ref} staged`);
            this.send({ type: 'market_staged', agent, ok: true, preview: previewOf(staged) }, cid);
        } catch (e) {
            console.log(`market: ${agent} refused: ${(e as Error).message}`);
            this.send({ type: 'market_staged', agent, ok: false, message: (e as Error).message, ...(e instanceof PackageError && e.errors.length ? { errors: e.errors } : {}) }, cid);
        }
    }

    /** Regularly: whether the account still has access to its bots from the marketplace. */
    private async marketCheck(): Promise<void> {
        if (!loadBots().some(fromMarket)) return;
        await checkAccess();
        this.applyMarketAccess();
    }

    /** Pauses the bots whose access ended and lets those with access again go on; the chat says so. */
    private applyMarketAccess(): void {
        for (const { bot, paused } of pauseChanges(loadBots())) {
            const { paused: _p, ...market } = bot.package!.market!;
            let saved: Bot;
            try {
                saved = saveBot({ ...bot, package: { ...bot.package!, market: { ...market, ...(paused ? { paused } : {}) } } });
            } catch (e) {
                // e.g. its folder is gone: it cannot run anyway
                console.log(`market: ${bot.id} not changed: ${(e as Error).message}`);
                continue;
            }
            console.log(`market: ${bot.id} ${paused ? `paused (${paused})` : 'goes on'}`);
            this.botSaved(bot, saved);
            this.entry(bot.id, { role: 'event', text: t(paused ? `market.paused.${paused}` : 'market.resumed', { name: bot.name }), ts: new Date().toISOString() });
        }
    }

    /** The workshop's agents; with `refused` why a decision was not taken, beside the list as it is. */
    private async sendWorkshop(cid?: string, refused?: string): Promise<void> {
        try {
            this.send({ type: 'workshop_listed', ok: !refused, ...(await listWorkshop()), ...(refused ? { message: refused } : {}) }, cid);
        } catch (e) {
            this.send({ type: 'workshop_listed', ok: false, message: refused ?? (e as Error).message }, cid);
        }
    }

    /** workshop_test: a copy of the agent as a staged package; the app shows its preview and installs it as any other. */
    private async workshopTest(agent: string, cid?: string): Promise<void> {
        try {
            const { staged, folder } = await stageWorkshopAgent(agent);
            this.packages.set(staged.stagingId, staged);
            console.log(`workshop: ${agent} staged for a test`);
            this.send({ type: 'workshop_staged', agent, ok: true, preview: { ...previewOf(staged), folder } }, cid);
        } catch (e) {
            this.send({ type: 'workshop_staged', agent, ok: false, message: (e as Error).message, ...(e instanceof PackageError && e.errors.length ? { errors: e.errors } : {}) }, cid);
        }
    }

    /** package_install: the bot of a previewed package; its setup chat starts with what is paused and missing. */
    private async packageInstall(input: PackageInstallInput, cid?: string): Promise<void> {
        const { stagingId } = input;
        const answer = (r: Omit<Extract<AgentFrame, { type: 'package_installed' }>, 'type' | 'stagingId'>) => this.send({ type: 'package_installed', stagingId, ...r }, cid);
        const staged = this.packages.get(stagingId);
        if (!staged) return answer({ ok: false, message: t('package.gone') });
        if ((Object.keys(input.secrets ?? {}).length || input.share?.length) && !this.mayVault()) return answer({ ok: false, message: t('vault.adminOnly') });
        try {
            const done = await installPackage(staged, input);
            this.packages.delete(stagingId);
            const { bot } = done;
            const m = staged.manifest;
            console.log(`package: ${m.id} ${staged.ref} installed as ${bot.id} in ${bot.folder} (${done.disabled.length} put aside, ${done.mcp.length} MCP, ${done.todo.length} secret(s) missing)`);
            this.botSaved(undefined, bot);
            this.sendRoutines();
            if (Object.keys(input.secrets ?? {}).length || input.share?.length) this.vaultChanged();
            if (done.todo.length) this.sendTodos();
            this.entry(bot.id, { role: 'event', text: t('events.packageInstalled', { name: bot.name, id: m.id, ref: staged.ref || staged.commit.slice(0, 7), publisher: m.publisher.name }), ts: new Date().toISOString() });
            const none = t('package.none');
            const prompt = t('prompt.packageSetup', {
                id: m.id, ref: staged.ref || staged.commit.slice(0, 7), routines: m.routines.map((r) => `${r.name} (${r.cron})`).join(', ') || none,
                missing: done.todo.join(', ') || none, disabled: done.disabled.join(', ') || none, setup: m.setup || none,
            });
            this.startTurn(bot, { chatId: bot.id, from: 'me', text: prompt, content: prompt });
            recordPackageInstall({ botId: bot.id, packageId: m.id, version: staged.ref, engine: engineOf(bot.model), openfolk: BACKEND_VERSION, people: allPeople().length });
            answer({ ok: true, botId: bot.id, ...(done.todo.length ? { todo: done.todo } : {}) });
        } catch (e) {
            console.log(`package: installing ${staged.manifest.id} failed: ${(e as Error).message}`);
            answer({ ok: false, message: (e as Error).message, ...refusalOf(e) });
        }
    }

    /**
     * package_export: writes the bot as an agent package into its folder (manifest, knowledge, picture). The dry run lists
     * the files, the facts (personal ones to pick) and the secret names; the real one refuses while the secret search
     * finds something.
     */
    private async packageExport(f: { botId: string; dryRun?: boolean; facts?: string[] }, cid?: string): Promise<void> {
        const { botId, dryRun } = f;
        const answer = (r: Omit<Extract<AgentFrame, { type: 'package_exported' }>, 'type' | 'botId' | 'dryRun'>) => this.send({ type: 'package_exported', botId, ...(dryRun ? { dryRun } : {}), ...r }, cid);
        const bot = findBot(botId);
        if (!bot) return answer({ ok: false, message: t('bots.botNotFound') });
        if (bot.machine !== config.machine) return answer({ ok: false, message: t('package.otherMachine', { machine: bot.machine.toUpperCase() }) });
        try {
            const plan = planExport(bot, f.facts);
            const findings = await scanPackage(bot.folder, plan.files);
            const files = Object.keys(plan.files).sort();
            if (dryRun || findings.length) return answer({ ok: !findings.length, files, facts: plan.facts, secrets: plan.secrets, ...(findings.length ? { findings, message: t('package.findings') } : {}) });
            const written = writeExport(bot.folder, plan);
            console.log(`package: ${bot.id} exported as ${plan.manifest.id} (${written.length} files)`);
            answer({ ok: true, files: written, facts: plan.facts, secrets: plan.secrets });
        } catch (e) {
            answer({ ok: false, message: (e as Error).message });
        }
    }

    /** The bot tool package_export: the same as the app's export, for the bot's own folder. */
    private async exportPackage(s: BotSession, a: { facts?: string[]; dry_run?: boolean }): Promise<ToolText> {
        const bot = findBot(s.bot.id) ?? s.bot;
        try {
            const plan = planExport(bot, a.facts);
            const findings = await scanPackage(bot.folder, plan.files);
            const personal = plan.facts.filter((f) => f.personal && !plan.manifest.knowledge.some((k) => k.name === f.name)).map((f) => f.name);
            const summary = [
                `Files: ${Object.keys(plan.files).sort().join(', ')}`,
                `Secrets by name: ${plan.secrets.join(', ') || 'none'}`,
                ...(personal.length ? [`Left out as personal (name them in facts to take them): ${personal.join(', ')}`] : []),
            ];
            if (findings.length) return toolText(['Not written: the secret search found', ...findings.map((f) => `- ${f}`), 'Remove these first (from the files and the git history if committed).'].join('\n'), true);
            if (a.dry_run) return toolText(['Would write:', ...summary].join('\n'));
            const written = writeExport(bot.folder, plan);
            console.log(`package: ${bot.id} exported itself as ${plan.manifest.id} (${written.length} files)`);
            return toolText([`Written into ${bot.folder}:`, ...summary, 'Check publisher, license and id in openfolk-agent.json; publishing is a commit and a tag (v1.0.0) the user decides on.'].join('\n'));
        } catch (e) {
            return toolText((e as Error).message, true);
        }
    }

    /** package_update: shows (dryRun) or takes over the newer version of a package bot, by fast-forward only. */
    private async packageUpdate(f: { botId: string; dryRun?: boolean }, cid?: string): Promise<void> {
        const { botId, dryRun } = f;
        const answer = (r: Omit<Extract<AgentFrame, { type: 'package_updated' }>, 'type' | 'botId' | 'dryRun'>) => this.send({ type: 'package_updated', botId, ...(dryRun ? { dryRun } : {}), ...r }, cid);
        const bot = findBot(botId);
        if (!bot?.package) return answer({ ok: false, message: t('bots.botNotFound') });
        if (bot.machine !== config.machine) return answer({ ok: false, message: t('package.otherMachine', { machine: bot.machine.toUpperCase() }) });
        try {
            let tag = fromMarket(bot) ? await findUpdate(bot) : bot.package.update ?? await findUpdate(bot);
            if (tag && fromMarket(bot)) tag = await fetchMarketVersion(bot, tag);
            if (!tag) return answer({ ok: true, from: bot.package.ref, changes: [] });
            const plan = await planUpdate(bot, tag);
            const shown = { from: plan.from, to: plan.to, changes: plan.changes, ...(plan.blocked ? { blocked: plan.blocked } : {}) };
            if (dryRun || plan.blocked) return answer({ ok: !plan.blocked, ...shown });
            if (this.sessionsOf(bot.id).some(working)) return answer({ ok: false, ...shown, message: t('package.busy', { name: bot.name }) });
            const done = await applyUpdate(bot, plan);
            const saved = saveBot(done.bot);
            console.log(`package: ${bot.id} updated ${plan.from} -> ${plan.to}`);
            this.botSaved(bot, saved);
            this.sendRoutines();
            if (done.todo.length) this.sendTodos();
            this.entry(bot.id, { role: 'event', text: t('events.packageUpdated', { name: bot.name, from: plan.from || '-', to: plan.to }), ts: new Date().toISOString() });
            answer({ ok: true, ...shown });
        } catch (e) {
            answer({ ok: false, message: (e as Error).message });
        }
    }

    /** Daily: notes a newer version at every package bot of this machine, and the weekly events of the measurement. */
    private async packagesDaily(): Promise<void> {
        cleanStaging();
        packageWeekly(allPeople().length);
        for (const bot of loadBots().filter((b) => b.package && b.machine === config.machine)) {
            const tag = await findUpdate(bot).catch((e: Error) => {
                console.log(`package: update check of ${bot.id} failed: ${e.message}`);
                return null;
            });
            const now = findBot(bot.id);
            if (!now?.package || (tag ?? undefined) === now.package.update) continue;
            if (tag) console.log(`package: ${bot.id} can go from ${now.package.ref} to ${tag}`);
            this.botSaved(now, saveBot({ ...now, package: { ...now.package, update: tag ?? undefined } }));
        }
    }

    /**
     * Whether this setup also asks for the account's cloud agent: only while there is none, and once per account (the
     * first of several bots created together asks, and a "not now" is not asked again with every new bot).
     */
    private asksForCloudAgent(): boolean {
        if (loadBots().some((b) => b.cloudAgent)) return false;
        const asked = readJson<{ cloudAgent?: string }>('setup-asked.json', {});
        if (asked.cloudAgent) return false;
        writeJson('setup-asked.json', { ...asked, cloudAgent: new Date().toISOString() });
        return true;
    }

    /**
     * set_cloud_agent: a bot names the account's cloud agent after the user agreed (the setup asks for it): an existing
     * bot by id or name, or a new one. Only while the account has none; moving the role stays with Setup > Hosting.
     */
    private cloudAgentFor(s: BotSession, a: { bot?: string; create?: boolean }): ToolText {
        const current = loadBots().find((b) => b.cloudAgent);
        if (current) return toolText(`"${current.name}" (${current.id}) is the cloud agent already; the user changes that under Setup > Hosting.`, true);
        const n = a.bot?.trim() ?? '';
        if (!n && !a.create) return toolText('Name a bot (id or name from list_bots) or set create.', true);
        let bot: Bot | undefined;
        try {
            bot = n ? loadBots().find((b) => b.id === n) ?? loadBots().find((b) => b.name.toLowerCase() === n.toLowerCase()) : this.createCloudAgent();
            if (!bot) return toolText(`There is no bot "${n}"; use an id or name from list_bots.`, true);
            this.setCloudAgent(bot);
        } catch (e) {
            return toolText((e as Error).message, true);
        }
        return toolText(`"${bot.name}" (${bot.id}) is the cloud agent now, the hosting skills are in ${bot.folder}/.claude/skills. `
            + 'It needs a hosting target to work with (a server provider, a Coolify, a DNS provider): the user adds one under Setup > Hosting; tell them so.');
    }

    // ------------------------------------------------------------------ Hooks of the sessions

    background(s: BotSession, tasks: { id: string; description: string; summary?: string }[]): void {
        // the empty session of a routine run ends with it; no chat shows its tasks
        if (isFreshKey(s.key)) return;
        this.send({ type: 'background', botId: s.key, tasks: tasks.map((x) => (x.summary ? { ...x, summary: redact(x.summary) } : x)) });
    }

    /**
     * The effort a Claude turn ran at without one of its chat's: with none in Claude's settings either, that is the
     * model's own, which no list names. Noted once per model; the lists of the browsers get it at once.
     */
    effortSeen(_s: BotSession, model: string, level: string): void {
        if (claudeSettingsEffort([model])) return;
        if (!noteSeenEffort(model, level)) return;
        const models = readJson<ModelInfo[]>('models.json', []);
        const seen = seenEffort(model);
        let changed = false;
        const next = models.map((m) => {
            if (m.resolvedModel !== model || !m.efforts?.length) return m;
            const effort = claudeSettingsEffort([m.value, m.resolvedModel]) ?? seen;
            if (m.effort === effort && m.effortOwn === seen) return m;
            changed = true;
            return { ...m, ...(effort ? { effort } : {}), ...(seen ? { effortOwn: seen } : {}) };
        });
        if (!changed) return;
        writeJson('models.json', next);
        this.send({ type: 'models', models: next });
    }

    /** The first request of a fresh session: the bot's base load (base-load.ts). */
    baseLoad(s: BotSession, tokens: number, model: string, max?: number): void {
        recordBaseLoad(s.bot.id, tokens, model);
        // a small line in the chat: what the new session loaded (wish of the user, 2026-12-11); not for a routine's
        // own run, whose answer goes into the main chat, and not in a group (one per member would pile up)
        if (isFreshKey(s.key) || s.currentTurn?.routineId || s.turnChat() !== s.key) return;
        // with the share of the window and what went in, listed under it (wish of the user, 2026-12-14)
        let baseOf: { parts: BaseLoad['parts']; servers: string[] } | undefined;
        try {
            const b = loadBots().find((x) => x.id === s.bot.id) ?? s.bot;
            const url = this.browserUrl(b.id);
            const load = baseLoadOf(b, url ? botBrowserServers(b, automationServers(url, '')).map((m) => m.name) : []);
            baseOf = { parts: load.parts, servers: load.servers };
        } catch (e) {
            console.log(`base load of ${s.bot.id}: ${(e as Error).message}`);
        }
        // on a plan: what a token of this first request costs of the 5-hour and the weekly window, about (wish of the
        // user, 2026-12-15); a new session writes its prompt into the cache, hence the weight of a cache write
        let basePlan: { fiveHour?: number; sevenDay?: number } | undefined;
        const engine = s.engine === 'claude' && !claudeOnKey() ? 'claude' : s.engine === 'codex' ? 'codex' : undefined;
        if (engine && this.onPlan(s.bot.id)) {
            const limits = engine === 'claude' ? this.usageClaude : this.usageCodex;
            const rate = planRate(engine, limits?.fiveHour, limits?.sevenDay);
            const perToken = weightOf({ cacheWriteTokens: 1 });
            if (rate.fiveHour !== undefined || rate.sevenDay !== undefined) basePlan = {
                ...(rate.fiveHour !== undefined ? { fiveHour: rate.fiveHour * perToken } : {}),
                ...(rate.sevenDay !== undefined ? { sevenDay: rate.sevenDay * perToken } : {}),
            };
        }
        this.entry(s.key, {
            role: 'event', text: t('events.baseLoad', { tokens: tokens.toLocaleString(locale()) }), ts: new Date().toISOString(), baseLoad: tokens,
            ...(max ? { baseMax: max } : {}), ...(baseOf ? { baseOf } : {}), ...(basePlan ? { basePlan } : {}),
        });
    }

    /** Right after baseLoad: the skill list's lines in tokens, kept with the measurement (Setup › Usage, the bot's page). */
    baseSkills(s: BotSession, skills: Record<string, number>): void {
        recordBaseSkills(s.bot.id, skills);
    }

    /** With baseSkills: the instruction files Claude Code really loaded, in tokens, kept with the measurement. */
    baseMemory(s: BotSession, files: BaseMemoryFile[]): void {
        recordBaseMemory(s.bot.id, files);
    }

    /** After a compaction: a small line in the chat with the context before and after (wish of the user, 2026-12-15). */
    compacted(s: BotSession, before: number, after: number, auto: boolean): void {
        if (isFreshKey(s.key) || s.turnChat() !== s.key) return;
        const n = (x: number) => x.toLocaleString(locale());
        this.entry(s.key, {
            role: 'event', text: t(auto ? 'events.compactedAuto' : 'events.compacted', { before: n(before), after: n(after) }), ts: new Date().toISOString(),
        });
    }

    /** The base load of the bots that run on this machine, for the usage overview. */
    private baseLoads(): Record<string, BaseLoad> {
        const out: Record<string, BaseLoad> = {};
        for (const b of loadBots()) {
            if (b.machine !== config.machine) continue;
            try {
                const url = this.browserUrl(b.id);
                out[b.id] = baseLoadOf(b, url ? botBrowserServers(b, automationServers(url, '')).map((m) => m.name) : []);
            } catch (e) {
                console.log(`base load of ${b.id}: ${(e as Error).message}`);
            }
        }
        return out;
    }

    /** Remember the context size per session on this machine (also across restarts) and pass it to the browsers. */
    context(s: BotSession, tokens: number, max?: number): void {
        // a routine run's own session: the ring of the main chat stays the main chat's
        if (isFreshKey(s.key)) return;
        // a new session: the guess belonged to the old one (the session key is the chat's id)
        if (!tokens && this.suggestions.delete(s.key)) this.send({ type: 'suggestion', chatId: s.key, text: '' });
        this.storeContext(s.key, tokens, max);
    }

    /** Without `max` the window known for the session stays (the first request after a restart reports none yet). */
    private storeContext(key: string, tokens: number, max?: number): void {
        const all = readJson<Record<string, ContextEntry>>('context.json', {});
        max ??= contextOf(all[key]).max;
        if (!tokens) delete all[key];
        else all[key] = max ? { tokens, max } : tokens;
        writeJson('context.json', all);
        this.send({ type: 'context', botId: key, tokens, ...(tokens && max ? { max } : {}) });
    }

    folded(s: BotSession, turn: Turn): void {
        this.record(turn.chatId, { role: 'event', text: t('events.folded', { bot: s.bot.name }), ts: new Date().toISOString() }, true);
    }

    /** Kept on this machine only until the next turn in the chat starts; a restart forgets it. */
    suggestion(_s: BotSession, chatId: string, text: string): void {
        this.suggestions.set(chatId, text);
        this.send({ type: 'suggestion', chatId, text });
    }

    started(s: BotSession, turn: Turn): void {
        if (turn.from === 'me' && !turn.job && !turn.routineId && s.key === turn.chatId) {
            turnStarted({ chatId: turn.chatId, botId: s.bot.id, ...(turn.entryId ? { entryId: turn.entryId } : {}), at: new Date().toISOString(), ...(this.goingOn.delete(turn.chatId) ? { again: true } : {}) });
        }
        if (this.suggestions.delete(turn.chatId)) this.send({ type: 'suggestion', chatId: turn.chatId, text: '' });
        if (!turn.entryId) return;
        const ts = new Date().toISOString();
        // Groups: the entry may live only on the machine that accepted the message; the app shows the ticks anyway
        if (markRead(turn.chatId, turn.entryId, ts) || isGroup(turn.chatId)) {
            this.send({ type: 'read', chatId: turn.chatId, id: turn.entryId, ts });
        }
    }

    discarded(_s: BotSession, turns: Turn[]): void {
        const ts = new Date().toISOString();
        const per = new Map<string, string[]>();
        for (const x of turns) {
            if (!x.entryId) continue;
            // Groups: if the same message still waits with another member, it is not discarded
            if ([...this.sessions.values()].some((s) => s.stillWaits(x.entryId!))) continue;
            if (!markDiscarded(x.chatId, x.entryId, ts) && !isGroup(x.chatId)) continue;
            per.set(x.chatId, [...(per.get(x.chatId) ?? []), x.entryId]);
        }
        for (const [chatId, entryIds] of per) this.send({ type: 'discarded', chatId, entryIds, ts });
    }

    // What the engine produces passes the vault's redaction before the app sees it (a value split over two deltas
    // shows until the finished answer replaces the live text); the tool calls are changed in place, so the finished
    // turn carries them redacted too.
    delta(s: BotSession, turn: Turn, text: string): void {
        this.send({ type: 'delta', chatId: turn.chatId, botId: s.bot.id, text: redact(text) });
    }

    tool(s: BotSession, turn: Turn, call: Parameters<SessionHooks['tool']>[2]): void {
        call.summary = redact(call.summary);
        this.send({ type: 'tool', chatId: turn.chatId, botId: s.bot.id, tool: call });
    }

    toolResult(s: BotSession, turn: Turn, call: Parameters<SessionHooks['toolResult']>[2]): void {
        if (call.result) call.result = redact(call.result);
        this.send({ type: 'tool_result', chatId: turn.chatId, botId: s.bot.id, id: call.id, ok: call.ok ?? true, result: call.result ?? '', durationMs: call.durationMs ?? 0 });
        // a command or a write may have changed files: the open changes follow within seconds, not only after the turn
        // (wish of the user, 2026-12-17); at most one query per few seconds while a turn runs many tools
        // only while an app looks (GIT_STATUS_IDLE_MS); the gap of checkGitStatus holds it to one run per 10 s
        // and it asks only the repos the tools worked in (file-marks.ts takeTouched), the 2-minute round all of them
        if (!READ_ONLY_TOOLS.has(call.name) && !this.gitTimer && this.someoneWatching()) this.gitTimerIn(3000);
    }

    toolProgress(s: BotSession, turn: Turn, call: Parameters<SessionHooks['toolResult']>[2]): void {
        if (!call.progress) return;
        call.progress = redact(call.progress);
        this.send({ type: 'tool_progress', chatId: turn.chatId, botId: s.bot.id, id: call.id, summary: call.progress });
    }

    checklist(s: BotSession, turn: Turn, items: Parameters<NonNullable<SessionHooks['checklist']>>[2]): void {
        // in place like the tool calls, so the finished turn carries them redacted too
        for (const x of items) {
            x.text = redact(x.text);
            if (x.active) x.active = redact(x.active);
        }
        this.send({ type: 'checklist', chatId: turn.chatId, botId: s.bot.id, items });
    }

    lastChecklist(s: BotSession, turn: Turn): NonNullable<HistoryEntry['checklist']> {
        return readHistory(turn.chatId).findLast((e) => e.checklist && e.botId === s.bot.id)?.checklist ?? [];
    }

    done(s: BotSession, turn: Turn, e: TurnResult): void {
        // cut off by the shutdown it stays on the list, for the next start
        if (s.key === turn.chatId && !(this.closing && e.error && !e.stopped)) turnEnded(turn.chatId);
        // a turn on the sign-in's usage credits costs money: its cost at API prices goes into the month's sum, before
        // planShare turns it into a share of the quota
        if (e.subscription && this.usageClaude?.overage?.active && e.costUsd > 0) {
            noteOverageCost(e.costUsd);
            this.usageClaude = { ...this.usageClaude, overage: overageOf({}, this.usageClaude.overage) };
            this.send({ type: 'usage', usage: this.usageClaude });
        }
        this.planShare(s, e);
        // the settings show the expired sign-in with the way to sign in again, until one works again
        const expired = e.signIn ? true : e.subscription && !e.error ? false : this.claudeExpired;
        if (expired !== this.claudeExpired) {
            this.claudeExpired = expired;
            this.sendSetupStatus();
        }
        e.text = redact(e.text);
        if (e.error) e.error = redact(e.error);
        const ts = new Date().toISOString();
        // send_result: the card goes on the entry; its fallback becomes the text, also for a job's feedback (onDone)
        // Routines and missions have hints of their own (or none): only the chat's work counts for the bot's model
        const own = !turn.routineId && !turn.from.startsWith('mission:') && !turn.from.startsWith('routine:');
        const light = !e.error && !e.stopped && !e.tools.length && e.usage?.outputTokens !== undefined && e.usage.outputTokens < LIGHT_OUTPUT_TOKENS;
        const pending = this.results.get(s.key);
        this.results.delete(s.key);
        const result = pending && !e.stopped ? this.resultCard(pending, e) : undefined;
        if (result) e.text = fallbackText(result);
        // a routine's run without news: a line in the chat instead of the routine's message and an answer
        const quiet = !e.error && !e.stopped && !result ? this.quietRuns.get(turn) : undefined;
        if (quiet !== undefined) {
            e.quiet = e.text = quiet;
            const r = loadRoutines().find((x) => x.id === turn.routineId);
            const message = r?.runs?.find((x) => x.status === 'running')?.entryId;
            if (message && markDeleted(turn.chatId, message, ts)) this.send({ type: 'deleted', chatId: turn.chatId, entryId: message });
            const name = r?.name ?? turn.from.replace(/^routine:/, '');
            e.entryId = this.record(turn.chatId, { role: 'event', ts, text: quiet ? t('events.routineSkipped', { routine: name, note: quiet }) : t('events.routineSkippedEmpty', { routine: name }) }, true).id;
        }
        let entry: HistoryEntry = {
            role: 'assistant', text: quiet === undefined ? e.text : '', ts, botId: s.bot.id,
            tools: quiet === undefined && e.tools.length ? e.tools : undefined,
            ...(e.checklist && quiet === undefined ? { checklist: e.checklist } : {}),
            attachments: quiet === undefined && e.attachments.length ? e.attachments : undefined,
            ...(result ? { result } : {}),
            // only a finished answer to another bot: one stopped or failed stays in sight, a second opinion is the user's
            ...(turn.job && turn.from === turn.job.botId && !isPerson(turn.job.chatId) && !e.stopped && !e.error && !isGroup(turn.chatId) ? { answerTo: { botId: turn.job.botId, chatId: turn.job.chatId } } : {}),
        };
        if (quiet === undefined && (e.text || e.tools.length || e.attachments.length)) {
            entry = this.record(turn.chatId, entry, false);
            e.entryId = entry.id;
        }
        // after the answer is stored: the costliest turns point at their entry
        recordUsage(s.bot.id, { ...e.usage, ...(e.costUsd ? { costUsd: e.costUsd } : {}) }, undefined, own ? { model: s.model ?? 'default', light } : undefined, {
            source: usageSource(turn), chatId: turn.chatId, ...(turn.routineId ? { routineId: turn.routineId } : {}), ...(e.entryId ? { entryId: e.entryId } : {}),
            model: turn.model ?? s.model ?? 'default', tools: e.tools.length, servers: serverCalls(e.tools.map((x) => x.name)),
            ...(e.plan ? { plan: e.plan } : {}), ...(e.quotaPct !== undefined ? { quotaPct: e.quotaPct } : {}),
        });
        if (e.stopped) this.record(turn.chatId, { role: 'event', text: isGroup(turn.chatId) ? t('events.botStopped', { bot: s.bot.name }) : t('events.stopped'), ts }, false);
        else if (e.error) this.record(turn.chatId, { role: 'event', text: t('events.botError', { bot: s.bot.name, error: e.error }), ts, ...(e.signIn ? { signIn: config.machine } : {}) }, false);
        this.send({ type: 'done', chatId: turn.chatId, botId: s.bot.id, entry, durationMs: e.durationMs });
        this.limitResume(s, turn, e);
        this.autoTick(s, turn.chatId, e);
        // a command of the turn may have settled a repo below the folder without naming it
        touchRoots(this.gitOverview.openIn(s.bot.folder));
        if (!this.gitTimer) this.gitTimerIn(3000);
        if (!e.stopped) {
            countActivity(s.bot.id, 'workMs', e.durationMs);
            if (turn.job && !e.error) countActivity(s.bot.id, 'jobs');
        }
        this.careerNews();
        this.shareActivity();

        // Notification: not for answers to other bots (the requester reports them), not after a stop
        const toBot = turn.from !== 'me' && !turn.from.startsWith('routine:') && !isGroup(turn.chatId);
        // a routine's chat the user closed opens again when there is something to read
        if (turn.routineId && quiet === undefined && findBot(s.bot.id)?.conversations?.some((c) => c.archived && `${s.bot.id}~${c.id}` === turn.chatId)) {
            archiveConversation(turn.chatId, false);
            this.sendBots();
            this.shareConfig();
        }
        // in the quiet hours a routine's end waits for the digest (digestTick)
        const hours = turn.routineId ? loadSettings().routineDigest : undefined;
        if (!toBot && !e.stopped && quiet === undefined && !(hours && inQuietHours(hours, new Date()))) {
            const group = isGroup(turn.chatId) ? findGroup(turn.chatId.slice(2)) : undefined;
            const routine = turn.from.startsWith('routine:') ? turn.from.slice(8) : '';
            const title = isConversation(turn.chatId) ? findConversation(turn.chatId)?.title : '';
            this.push({
                title: group ? t('push.inGroup', { bot: s.bot.name, group: group.name }) : routine ? `${s.bot.name} · ${routine}` : title ? `${s.bot.name} · ${title}` : s.bot.name,
                body: e.error ? t('push.error', { error: e.error }) : plain(e.text) || (e.attachments.length ? `📎 ${e.attachments.map((a) => a.name).join(', ')}` : t('push.done')),
                url: `/?chat=${encodeURIComponent(turn.chatId)}`,
                tag: turn.chatId,
            }, routine ? 'routine' : 'done', turn.chatId);
        }

        // Groups: bots addressed with @ in the answer are next
        if (isGroup(turn.chatId) && !e.error && e.text && turn.hop < MAX_GROUP_HOPS) {
            const g = findGroup(turn.chatId.slice(2));
            if (!g) return;
            const members = this.members(g);
            const round = turn.round ?? randomUUID();
            const done = this.rememberRound(round, turn.roundDone ?? []);
            for (const target of mentioned(e.text, members.filter((b) => b.id !== s.bot.id))) {
                // Already had a turn in this round (e.g. addressed directly by the user): not again
                if (done.has(target.id)) continue;
                done.add(target.id);
                this.startTurn(target, {
                    chatId: turn.chatId, from: s.bot.id, text: e.text, hop: turn.hop + 1, round, roundDone: [...done],
                    content: groupContext(g, members, `${s.bot.name} (@${s.bot.id})`) + e.text,
                });
            }
        }
    }

    // ------------------------------------------------------------------ The subscription's limit (limits.ts)

    /** The engine of the session's subscription when its turn `e` ended at that subscription's limit; else null. */
    private limitEngine(s: BotSession, e: TurnResult): LimitEngine | null {
        if (!e.error || e.stopped) return null;
        const engine = engineOf(s.model ?? s.bot.model);
        if (engine === 'claude') return e.subscription && this.usageClaude?.status === 'rejected' ? 'claude' : null;
        if (engine === 'codex') return this.usageCodex?.status === 'rejected' || /usage limit|rate limit|limit reached/i.test(e.error) ? 'codex' : null;
        return null;
    }

    /**
     * A turn of the user's ended at the subscription's limit: the chat goes on by itself after the reset (wish of the
     * user, 2026-12-10), with "Do not continue" on the line in the chat. Not for routines, missions, jobs of other bots
     * and groups: they have their own ways. A turn that got through ends the waiting.
     */
    private limitResume(s: BotSession, turn: Turn, e: TurnResult): void {
        const engine = this.limitEngine(s, e);
        if (!engine) {
            // got through, failed otherwise or was stopped: it no longer waits (nor tries again a day later)
            if (dropResume(turn.chatId)) console.log(`limit: ${turn.chatId} no longer waits for the reset`);
            return;
        }
        if (turn.from !== 'me' || turn.routineId || isGroup(turn.chatId)) return;
        const at = queueResume(turn.chatId, s.bot.id, engine);
        const ts = new Date().toISOString();
        if (at === null) {
            this.record(turn.chatId, { role: 'event', text: t('events.limitGivenUp', { tries: RESUME_TRIES }), ts }, true);
            return;
        }
        const when = new Date(at * 1000);
        const time = when.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
        const day = when.toDateString() === new Date().toDateString() ? time : when.toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
        console.log(`limit: ${turn.chatId} goes on at ${when.toISOString()}`);
        this.record(turn.chatId, { role: 'event', text: t('events.limitResume', { bot: s.bot.name, time: day }), ts, resume: 'limit' }, true);
    }

    /** The engine reached its limit (usage, codexLimits): the routines with the trigger "limit reached" start, once. */
    private limitHit(engine: LimitEngine, resetsAt: number | undefined, window: LimitWindow, logKey: string = engine): void {
        if (!limitReached(engine, resetsAt)) return;
        noteLimitHit(logKey, window);
        this.fireTrigger('limit', engine);
    }

    /** The scheduler's look: limits over now start their routines, chats due go on. */
    private limitTick(): void {
        const due = dueLimits();
        for (const engine of due.reset) {
            console.log(`limit: the ${engine} subscription is reset`);
            this.fireTrigger('reset', engine);
        }
        for (const c of due.resume) this.resumeAfterLimit(c.chatId, c.botId);
    }

    private fireTrigger(event: RoutineTrigger['event'], engine: LimitEngine): void {
        for (const r of loadRoutines()) {
            if (!mayRun(r) || r.trigger?.event !== event || r.trigger?.engine !== engine) continue;
            const bot = findBot(r.botId);
            if (!bot || responsibleMachine(bot, this.online) !== config.machine) continue;
            console.log(`routine ${r.name}: started, the ${engine} limit was ${event === 'limit' ? 'reached' : 'reset'}`);
            this.runRoutine(r);
        }
    }

    /** The chat goes on after the reset, with a message of the user's that says so; not when it is gone or busy. */
    private resumeAfterLimit(chatId: string, botId: string): void {
        const bot = findBot(botId);
        const gone = !bot || (isConversation(chatId) && !bot.conversations?.some((c) => `${bot.id}~${c.id}` === chatId && !c.archived));
        const s = this.sessions.get(chatId);
        if (gone || (s && working(s))) {
            dropResume(chatId);
            return;
        }
        const text = t('limit.resumeText');
        const { id: entryId } = this.record(chatId, { role: 'user', text, ts: new Date().toISOString(), from: 'me' }, true);
        console.log(`limit: ${chatId} goes on after the reset`);
        this.startTurn(bot, { chatId, from: 'me', text, content: text, entryId, resume: true });
    }

    state(s: BotSession, state: BotState, detail?: string): void {
        if (state === 'idle') this.tasksAfterTurn(s);
        // "Clear context" ends a turn without done()
        if (state === 'idle' && !this.closing) turnEnded(s.key);
        // a scheduled transfer waits until the bot is done; do not end it in the session's own callback
        if (state === 'idle' && pendingTransfers()[s.bot.id]) setTimeout(() => this.checkTransfer(s.bot.id), 1000);
        if (state === 'idle' && pendingTransfers()[s.key] && s.key !== s.bot.id) setTimeout(() => this.checkTransfer(s.key), 1000);
        if (state === 'idle' && pendingWork()[s.bot.id]) setTimeout(() => this.checkWork(s.bot.id), 1000);
        const shown = this.shownSession(s);
        if (shown === s) this.sendState(s, state, detail);
        else this.sendState(shown, shown.state);
    }

    /**
     * The session whose state the main chat shows: a routine run in an empty session of its own (freshKey) shows as the
     * bot working while its main chat is idle, and the main chat's own work goes first.
     */
    private shownSession(s: BotSession): BotSession {
        const main = this.sessions.get(s.bot.id);
        if (!isFreshKey(s.key) && s !== main) return s;
        if (main && working(main)) return main;
        return this.sessionsOf(s.bot.id).find((x) => isFreshKey(x.key) && working(x)) ?? main ?? s;
    }

    private sendState(s: BotSession, state: BotState, detail?: string): void {
        // botId is the session key here (as in states/activity/activeChats), for conversations their chatId; a routine
        // run's own session counts as the main chat
        const botId = isFreshKey(s.key) ? s.bot.id : s.key;
        this.send({ type: 'state', botId, state, detail: detail && redact(detail), activity: s.activity && redact(s.activity), chatId: s.currentTurn?.chatId, queue: s.waitingPerChat() });
    }

    error(s: BotSession, turn: Turn | null, message: string): void {
        this.send({ type: 'error', chatId: turn?.chatId, botId: s.bot.id, message: redact(message) });
    }

    account(_s: BotSession, info: AccountInfo): void {
        if (info.engine && info.engine !== 'claude') this.otherAccounts.set(info.engine, info);
        else {
            this.claudeAccount = info;
            // the session runs on another plan than the list was asked on (a further sign-in, an upgrade)
            if (info.subscription && planWithoutFable(info.subscription) !== this.modelsLocked()) this.refreshModels();
        }
        this.send({ type: 'account', ...info });
    }

    /** Whether the list as last asked locks models the plan does not include. */
    private modelsLocked(): boolean {
        return readJson<ModelInfo[]>('models.json', []).some((m) => m.locked);
    }

    /** Refuses a model the plan does not include: an app from before the lock still offers it. */
    private checkInPlan(model: string): void {
        if (modelInPlan(model, readJson<ModelInfo[]>('models.json', [])) !== model) throw new Error(t('bots.modelNotInPlan'));
    }

    /**
     * The Claude limits from the usage endpoint, asked by the status page (e.g. after a window reset while no session
     * ran). Takes the windows; the status follows from them only when the old one is over. Does not move the key
     * fallback: that stays with the turns' own reports. Without `cid` (the idle refresh) a failure stays in the log.
     */
    private refreshPlanUsage(cid?: string): void {
        const signIn = activeSignIn();
        claudePlanUsage().then((u) => {
            if (!u) {
                if (cid) this.send({ type: 'usage_refresh_failed', message: t('usage.refreshUnavailable') }, cid);
                return;
            }
            const nowS = Date.now() / 1000;
            const full = [u.fiveHour, u.sevenDay].filter((w) => w && w.utilization >= 1);
            const old = this.usageOfSignIn(signIn);
            const oldOver = !old || old.status !== 'rejected' || !old.resetsAt || old.resetsAt <= nowS;
            const status: Usage['status'] = full.length ? 'rejected' : oldOver
                ? (Math.max(u.fiveHour?.utilization ?? 0, u.sevenDay?.utilization ?? 0) >= 0.9 ? 'allowed_warning' : 'allowed')
                : old!.status;
            const next: Usage = {
                status,
                fiveHour: u.fiveHour ?? old?.fiveHour,
                sevenDay: u.sevenDay ?? old?.sevenDay,
                resetsAt: status === 'rejected' ? Math.max(...full.map((w) => w!.resetsAt ?? 0), 0) || old?.resetsAt : undefined,
                models: u.models ?? old?.models,
                ...(old?.overage ? { overage: old.overage } : {}),
                updatedAt: new Date().toISOString(),
            };
            this.usageBySignIn.set(signIn, next);
            if (status !== 'rejected') this.limitReported = false;
            this.showUsage();
            if (signIn === OWN_LOGIN) noteWeek('claude', next.sevenDay);
            noteFiveHour(limitLogKey(signIn), next.fiveHour);
        }, (e: unknown) => {
            console.log(`usage refresh: ${(e as Error).message}`);
            if (cid) this.send({ type: 'usage_refresh_failed', message: t('usage.refreshUnavailable') }, cid);
        });
    }

    /** The last usage of one of the account's sign-ins; the own login's is the one from before there were several. */
    private usageOfSignIn(id: string): Usage | undefined {
        return this.usageBySignIn.get(id) ?? (id === OWN_LOGIN && this.usageClaude ? { ...this.usageClaude, signIns: undefined } : undefined);
    }

    /** The bars show the active sign-in's usage; with further sign-ins all of them come along, apart. */
    private showUsage(): void {
        const active = activeSignIn();
        const list = signInList();
        // a sign-in just switched to has reported nothing yet: its bars wait, the list shows already
        const base = this.usageOfSignIn(active) ?? (list.length > 1 ? { status: 'allowed' as const, updatedAt: new Date().toISOString() } : undefined);
        if (!base) return;
        this.usageClaude = list.length > 1 ? { ...base, signIns: this.signInRows(), signIn: signInLabel(active, t('signIns.own')) } : { ...base, signIns: undefined, signIn: undefined };
        this.send({ type: 'usage', usage: this.usageClaude });
    }

    private signInRows(): ClaudeSignIn[] {
        const active = activeSignIn();
        return signInList().map((x) => {
            const until = limitedUntil(x.id);
            const u = this.usageBySignIn.get(x.id);
            return { id: x.id, label: x.label, active: x.id === active, ...(until ? { limitedUntil: Math.round(until) } : {}), ...(u ? { usage: { ...u, signIns: undefined } } : {}) };
        });
    }

    usage(info: RateLimitInfo): void {
        const signIn = info.signIn ?? OWN_LOGIN;
        const w = info.unifiedWindows ?? {};
        const prev = this.usageOfSignIn(signIn);
        const window = (key: 'five_hour' | 'seven_day', old?: Usage['fiveHour']) => {
            const u = w[key];
            if (u && typeof u.utilization === 'number') return { utilization: u.utilization, resetsAt: u.resetsAt };
            if (info.rateLimitType === key && typeof info.utilization === 'number') return { utilization: info.utilization, resetsAt: info.resetsAt };
            return old;
        };
        // The per-model windows arrive on their own (session start); they do not change the status of the plan
        if (info.modelWindows) {
            this.usageBySignIn.set(signIn, { ...(prev ?? { status: 'allowed', updatedAt: '' }), models: info.modelWindows, updatedAt: new Date().toISOString() });
            this.showUsage();
            return;
        }
        // the sign-in's usage credits (a Team seat): whether the turns go on on them, or why not (overage.ts)
        const overage = overageOf(info, prev?.overage);
        const next: Usage = {
            status: info.status,
            fiveHour: window('five_hour', prev?.fiveHour),
            sevenDay: window('seven_day', prev?.sevenDay),
            resetsAt: info.status === 'rejected' ? info.resetsAt : undefined,
            models: prev?.models,
            ...(overage ? { overage } : {}),
            updatedAt: new Date().toISOString(),
        };
        this.usageBySignIn.set(signIn, next);
        if (signIn === OWN_LOGIN) noteWeek('claude', next.sevenDay);
        noteFiveHour(limitLogKey(signIn), next.fiveHour);
        // 1. another own sign-in (claude-signins.ts): at the limit, or once this one goes on on paid credits while
        // another is free; the turn runs again there and the chat says so
        const onCredits = info.isUsingOverage === true || info.overageInUse === true;
        // on credits the seat's own window is full: the weekly one if that is, else the 5-hour one
        const resets = info.resetsAt ?? ((next.sevenDay?.utilization ?? 0) >= 1 ? next.sevenDay?.resetsAt : next.fiveHour?.resetsAt);
        const wasActive = activeSignIn() === signIn;
        if (rotateOn() && (info.status === 'rejected' || (onCredits && otherSignInFree(signIn)))) {
            if (info.status === 'rejected') noteLimitHit(limitLogKey(signIn), windowOf(info.rateLimitType));
            signInLimit(signIn, info.status === 'rejected' ? info.resetsAt : resets);
        }
        this.showUsage();
        // a report of a sign-in no longer active (a process still on it), or one the switch went past: not the plan's limit
        if (!wasActive || activeSignIn() !== signIn) {
            if (wasActive && info.chatId) this.saySignIn(info.chatId, signIn, activeSignIn(), onCredits && info.status !== 'rejected' ? 'credits' : 'limit');
            return;
        }
        // 2. the credits go on by themselves; 3. the key: the current account's (the machine's for its owner)
        subscriptionLimit(info.status, info.resetsAt);
        if (info.status === 'rejected') this.limitHit('claude', info.resetsAt, windowOf(info.rateLimitType), limitLogKey(signIn));
        if (info.status === 'rejected' && !this.limitReported) {
            this.limitReported = true;
            const until = info.resetsAt ? new Date(info.resetsAt * 1000).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : t('push.later');
            const reason = overageReason(overage);
            const why = reason ? ` ${t(reason === 'empty' ? 'push.limitOverageEmpty' : 'push.limitOverageOff')}` : '';
            const body = (claudeOnKey() ? t('push.limitBodyKey', { until }) : t('push.limitBody', { until })) + why;
            const n = { title: t('push.limitTitle'), body, url: '/', tag: 'limit' };
            void sendPush(n, 'limit').catch(() => undefined);
        } else if (info.status !== 'rejected') {
            this.limitReported = false;
        }
    }

    // ------------------------------------------------------------------ Several Claude sign-ins (claude-signins.ts)

    /** A line in the chat: Claude runs on another of the account's sign-ins now, and why. */
    private saySignIn(chatId: string, from: string, to: string, why: 'limit' | 'credits' | 'reset'): void {
        this.chatSignIn.set(chatId, to);
        const own = t('signIns.own');
        const until = limitedUntil(from);
        const text = why === 'reset' ? t('events.signInBack', { to: signInLabel(to, own) })
            : why === 'credits' ? t('events.signInCredits', { to: signInLabel(to, own), from: signInLabel(from, own) })
                : t('events.signInSwitched', { to: signInLabel(to, own), from: signInLabel(from, own),
                    until: until ? new Date(until * 1000).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : t('push.later') });
        this.entry(chatId, { role: 'event', text, ts: new Date().toISOString() });
    }

    /** Before a Claude turn: a chat whose last turn ran on another sign-in says which one runs now, and why. */
    private noteSignIn(bot: Bot, chatId: string): void {
        if (engineOf(bot.model) !== 'claude' || accountAuth() !== 'subscription') return;
        const now = activeSignIn();
        const last = this.chatSignIn.get(chatId);
        this.chatSignIn.set(chatId, now);
        if (!last || last === now || !rotateOn()) return;
        this.saySignIn(chatId, last, now, limitedUntil(last) ? 'limit' : 'reset');
    }

    /** The account's active sign-in changed: the sessions start anew on it (same session, other token). */
    private signInChanged(c: SignInChange): void {
        console.log(`claude: sign-in ${c.from ?? '?'} -> ${c.to} (${c.reason})`);
        for (const s of this.sessions.values()) s.reload();
        this.showUsage();
        this.sendSignIns();
    }

    private signInsState(): ClaudeSignInsState {
        const owner = this.accountId === ownerAccount();
        const k = accountKeyRules();
        return {
            rotate: rotateOn(),
            signIns: this.signInRows(),
            ...(owner ? {} : { ownKey: { stored: Boolean(accountAnthropicKey()), fallback: k.fallback, rule: k.rule, budgetDayUsd: k.budgetDayUsd, budgetMonthUsd: k.budgetMonthUsd, state: keyFallbackState() } }),
        };
    }

    private sendSignIns(cid?: string): void {
        this.send({ type: 'claude_signins', state: this.signInsState() }, cid);
    }

    /** A change from the setup; tokens and the key are written into the account's private files, never sent back. */
    private saveSignIns(c: ClaudeSignInsChange): void {
        if (c.add) {
            try {
                addSignIn(c.add.label, c.add.token);
            } catch (e) {
                const m = (e as Error).message;
                throw new Error(t(m.startsWith('at most') ? 'signIns.tooMany' : m.includes('there already') ? 'signIns.duplicate' : 'signIns.badToken'), { cause: e });
            }
        }
        if (c.remove) removeSignIn(c.remove);
        if (c.rename) renameSignIn(c.rename.id, c.rename.label);
        if (c.rotate !== undefined) setRotate(c.rotate);
        if (c.key) {
            // the owner's key and rules are the machine settings'; another account never reaches them
            if (this.accountId === ownerAccount()) throw new Error(t('signIns.ownerKey'));
            const { anthropicKey, fallback, rule, budgetDayUsd, budgetMonthUsd } = c.key;
            if (anthropicKey !== undefined) saveAccountAnthropicKey(anthropicKey);
            saveAccountKeyRules({ fallback, rule, budgetDayUsd, budgetMonthUsd });
            if (!keyFallbackOn()) resetKeyFallback();
            for (const s of this.sessions.values()) s.reload();
        }
        this.showUsage();
        this.sendSignIns();
    }

    /**
     * Limits of the ChatGPT subscription for Codex: the 5-hour window and the weekly one (codexWindows). `signIn` is
     * the account's sign-in the reporting process runs on (codex-signins.ts); at its limit, with `rotate` on, the
     * sessions move to the next free one and the turn runs again there (session.ts retryCodexOnSignIn).
     */
    codexLimits(l: CodexLimits, signIn: string = OWN_LOGIN): void {
        const window = (w: CodexLimits['primary']) => (w ? { utilization: w.usedPercent / 100, resetsAt: w.resetsAt ?? undefined } : undefined);
        const windows = codexWindows(l);
        const fiveHour = window(windows.fiveHour);
        const sevenDay = window(windows.week);
        const full = [fiveHour, sevenDay].filter((w) => w && w.utilization >= 1);
        const status: Usage['status'] = l.rateLimitReachedType || full.length ? 'rejected' : Math.max(fiveHour?.utilization ?? 0, sevenDay?.utilization ?? 0) >= 0.9 ? 'allowed_warning' : 'allowed';
        const resetsAt = status === 'rejected' ? Math.max(...full.map((w) => w!.resetsAt ?? 0), 0) || (fiveHour ?? sevenDay)?.resetsAt : undefined;
        const next: Usage = { status, fiveHour, sevenDay, resetsAt, updatedAt: new Date().toISOString() };
        this.usageCodexBySignIn.set(signIn, next);
        if (signIn === OWN_LOGIN) noteWeek('codex', sevenDay);
        noteFiveHour(signIn === OWN_LOGIN ? 'codex' : `codex:${signIn}`, fiveHour);
        const wasActive = activeCodexSignIn() === signIn;
        if (status === 'rejected' && codexRotateOn()) codexSignInLimit(signIn, resetsAt);
        this.showCodexUsage();
        // a report of a sign-in no longer active, or one the switch went past: not the plan's limit
        if (!wasActive || activeCodexSignIn() !== signIn) return;
        const window5 = fiveHour && fiveHour.utilization >= 1 ? 'five_hour' : sevenDay && sevenDay.utilization >= 1 ? 'seven_day' : 'other';
        if (status === 'rejected') this.limitHit('codex', resetsAt, window5, signIn === OWN_LOGIN ? 'codex' : `codex:${signIn}`);
        if (status === 'rejected' && !this.limitReportedCodex) {
            this.limitReportedCodex = true;
            const until = resetsAt ? new Date(resetsAt * 1000).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : t('push.later');
            const n = { title: t('push.codexLimitTitle'), body: t('push.codexLimitBody', { until }), url: '/', tag: 'limit-codex' };
            void sendPush(n, 'limit').catch(() => undefined);
        } else if (status !== 'rejected') {
            this.limitReportedCodex = false;
        }
    }

    // ------------------------------------------------------------------ Several Codex sign-ins (codex-signins.ts)

    /** The bars show the active Codex sign-in's usage; with further sign-ins all of them come along, apart. */
    private showCodexUsage(): void {
        const active = activeCodexSignIn();
        const several = codexSignInList().length > 1;
        const base = this.usageCodexBySignIn.get(active) ?? (several ? { status: 'allowed' as const, updatedAt: new Date().toISOString() } : undefined);
        if (!base) return;
        this.usageCodex = several ? { ...base, signIns: this.codexSignInRows(), signIn: codexSignInLabel(active, t('signIns.own')) } : { ...base, signIns: undefined, signIn: undefined };
        this.send({ type: 'usage', usage: this.usageCodex, engine: 'codex' });
    }

    private codexSignInRows(): CodexSignIn[] {
        const active = activeCodexSignIn();
        return codexSignInList().map((x) => {
            const until = codexLimitedUntil(x.id);
            const u = this.usageCodexBySignIn.get(x.id);
            return { id: x.id, label: x.label, active: x.id === active, ...codexSignInInfo(x.id), ...(until ? { limitedUntil: Math.round(until) } : {}), ...(u ? { usage: { ...u, signIns: undefined } } : {}) };
        });
    }

    private codexSignInsState(): CodexSignInsState {
        return {
            rotate: codexRotateOn(),
            signIns: this.codexSignInRows(),
            ...(engineKeyFor('codex') ? { onKey: true } : {}),
            ...(this.codexAdding ? { adding: this.codexAdding.state } : {}),
        };
    }

    private sendCodexSignIns(cid?: string): void {
        this.send({ type: 'codex_signins', state: this.codexSignInsState() }, cid);
    }

    /** A change from the setup. Adding runs Codex's device code in a fresh folder; the folder joins the list once signed in. */
    private saveCodexSignIns(c: CodexSignInsChange): void {
        if (c.cancelAdd) this.endCodexAdding();
        if (c.add && !this.codexAdding) this.startCodexAdding(c.add.label);
        if (c.remove) removeCodexSignIn(c.remove);
        if (c.rename) renameCodexSignIn(c.rename.id, c.rename.label);
        if (c.rotate !== undefined) setCodexRotate(c.rotate);
        this.showCodexUsage();
        this.sendCodexSignIns();
    }

    private startCodexAdding(label: string): void {
        if (codexSignInList().length - 1 >= SIGN_INS_MAX) {
            this.codexAdding = { label, home: '', state: { label, state: 'failed', message: t('signIns.tooMany') } };
            return;
        }
        const home = pendingHome();
        const adding = { label, home, state: { label, state: 'starting' } as NonNullable<CodexSignInsState['adding']> };
        this.codexAdding = adding;
        const failed = (message: string) => {
            if (this.codexAdding !== adding) return;
            try { removeTree(home, 5); } catch { /* removed on the next start */ }
            adding.home = '';
            adding.state = { label, state: 'failed', message };
            this.sendCodexSignIns();
        };
        startCodexHomeLogin(home, bindAccount((r) => {
            if (this.codexAdding !== adding) return;
            if (r.state === 'code') {
                adding.state = { label, state: 'code', url: r.url, code: r.code };
                this.sendCodexSignIns();
            } else if (r.state === 'failed') {
                failed(r.message);
            } else if (r.state === 'done') {
                void this.finishCodexAdding(adding).catch((e: Error) => failed(e.message));
            }
        }));
        this.sendCodexSignIns();
    }

    /** Signed in: whose it is (Codex says), refused if it is the own login's or one in the list already. */
    private async finishCodexAdding(adding: NonNullable<BotManager['codexAdding']>): Promise<void> {
        const account = await codexAccountIn(adding.home);
        if (this.codexAdding !== adding) return;
        if (!account) throw new Error(t('codex.notSignedIn'));
        const who = [account.email, account.workspace].filter(Boolean).join(' · ');
        const own = await codexAccountIn(ownCodexHome()).catch(() => null);
        const ownWho = own ? [own.email, own.workspace].filter(Boolean).join(' · ') : '';
        if (this.codexAdding !== adding) return;
        if (who && (who === ownWho || codexSignInKnown(who))) throw new Error(t('signIns.duplicate'));
        addCodexSignIn(adding.label, adding.home, { ...(who ? { who } : {}), ...(account.plan ? { plan: account.plan } : {}) });
        this.codexAdding = null;
        console.log('codex: a further sign-in was added');
        this.showCodexUsage();
        this.sendCodexSignIns();
    }

    /** Ends an adding: its sign-in process and its folder go. */
    private endCodexAdding(): void {
        const adding = this.codexAdding;
        if (!adding) return;
        this.codexAdding = null;
        stopCodexHomeLogin(this.accountId);
        if (adding.home) try { removeTree(adding.home, 5); } catch { /* removed on the next start */ }
    }

    /** Before a Codex turn: a chat whose last turn ran on another sign-in says which one runs now, and why. */
    private noteCodexSignIn(bot: Bot, chatId: string): void {
        if (engineOf(bot.model) !== 'codex' || engineKeyFor('codex')) return;
        const now = activeCodexSignIn();
        const last = this.chatCodexSignIn.get(chatId);
        this.chatCodexSignIn.set(chatId, now);
        if (!last || last === now || !codexRotateOn()) return;
        this.sayCodexSignIn(chatId, last, now);
    }

    codexSignInSwitch(chatId: string, from: string, to: string): void {
        this.sayCodexSignIn(chatId, from, to);
    }

    /** A line in the chat: Codex runs on another of the account's sign-ins now, and why. */
    private sayCodexSignIn(chatId: string, from: string, to: string): void {
        this.chatCodexSignIn.set(chatId, to);
        const own = t('signIns.own');
        const until = codexLimitedUntil(from);
        const text = until
            ? t('events.codexSignInSwitched', { to: codexSignInLabel(to, own), from: codexSignInLabel(from, own), until: new Date(until * 1000).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })
            : t('events.codexSignInBack', { to: codexSignInLabel(to, own) });
        this.entry(chatId, { role: 'event', text, ts: new Date().toISOString() });
    }

    /** The account's active Codex sign-in changed: the Codex processes start anew in its folder. */
    private codexSignInChanged(c: SignInChange): void {
        console.log(`codex: sign-in ${c.from ?? '?'} -> ${c.to} (${c.reason})`);
        for (const s of this.sessions.values()) if (s.engine === 'codex') s.reload();
        this.showCodexUsage();
        this.sendCodexSignIns();
    }

    // ------------------------------------------------------------------ Approvals

    approval(s: BotSession, turn: Turn, toolName: string, input: Record<string, unknown>, signal: AbortSignal, suggestions?: PermissionUpdate[]): Promise<PermissionResult> {
        // a chat in plan mode: the finished plan comes as a card to confirm, whatever the bot's level
        const planCard = toolName === 'ExitPlanMode' && planOf(s.bot, turn.chatId);
        const review = isReviewConversation(turn.chatId);
        // the hosting gate decides itself that a card is needed, whatever the bot's level
        const level = this.effectivePolicy(s.bot, turn);
        // a bot fenced into its folder, or an account limited to some folders: outside is refused whatever the level (folder-only.ts); the other engines' reads
        // come here when they ask, Claude's are refused in its PreToolUse hook already
        const fence = folderFence(s.bot, toolName, input);
        if (fence) return Promise.resolve({ behavior: 'deny', message: fence });
        // the documents folder: refused without the right, a delete asks whatever the level (documents.ts); a level that
        // only reads still refuses it below
        const docs = documentsCheck(s.bot, toolName, input);
        if (docs?.deny) return Promise.resolve({ behavior: 'deny', message: docs.reason ?? '' });
        const e = OWN_CARDS.has(toolName) || planCard ? { ask: true, deny: false, reason: '' }
            // a second opinion only reads, whatever the bot's level
            : review ? reviewApproval(toolName, input, s.bot.folder, vaultNames(s.bot.id, s.bot.folder))
                : branchAsk(s.bot, toolName, input, level) ?? withDocuments(docs, needsApproval(level, toolName, input, s.bot.folder, s.bot.allowedTools, vaultNames(s.bot.id, s.bot.folder), s.bot.userChromeSites, documentsRoots(s.bot, 'write')));
        if (e.deny) return Promise.resolve({ behavior: 'deny', message: e.reason ?? '' });
        if (!e.ask) return Promise.resolve({ behavior: 'allow', updatedInput: input });
        // a browser step in an account the bot's mission made itself (#71); every other card goes out at once
        if (!review && browserStep(toolName)) {
            return this.missionAccountStep(s, turn.chatId, toolName, input).then((ok): Promise<PermissionResult> => (ok ? Promise.resolve({ behavior: 'allow', updatedInput: input })
                : signal.aborted ? Promise.resolve({ behavior: 'deny', message: 'aborted' }) : this.approvalCard(s, turn, toolName, input, signal, suggestions, e, false)));
        }
        if (toolName === 'AskUserQuestion' && this.runMovable(s, turn)) this.runToConversation(s, turn);
        return this.approvalCard(s, turn, toolName, input, signal, suggestions, e, planCard);
    }

    /**
     * A routine's run asks the user something: from here on it is a conversation of its own (wish of the user,
     * 2026-12-26). In the main chat the question would mix with the bot's other work, and the run's empty session ends
     * with the run, so a later answer would reach a bot that knows nothing of it. The session goes along under the
     * conversation's key; the main chat keeps a line that leads there.
     */
    private runToConversation(s: BotSession, turn: Turn): void {
        const { key: from } = s;
        const main = turn.chatId;
        this.askedRuns.add(turn);
        this.quietRuns.delete(turn);
        const r = loadRoutines().find((x) => x.id === turn.routineId);
        const to = createConversation(s.bot.id);
        const day = new Date().toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });
        renameConversation(to, `${(r?.name ?? turn.from.replace(/^routine:/, '')).slice(0, 48)} · ${day}`);
        // the run itself ends on its own model (Turn.model); what the user writes afterwards goes to the bot's again
        if (turn.model && r?.keepModel) setModel(to, turn.model);
        s.bot = findBot(s.bot.id) ?? s.bot;
        s.moveTo(to);
        this.sessions.delete(from);
        this.sessions.set(to, s);
        forgetSessionId(from);
        this.gate.rekey(from, to);
        const result = this.results.get(from);
        if (result) {
            this.results.delete(from);
            this.results.set(to, result);
        }
        turn.chatId = to;
        const { id } = this.record(to, { role: 'user', text: turn.text, ts: new Date().toISOString(), from: turn.from }, true);
        const message = r?.runs?.find((x) => x.status === 'running')?.entryId;
        if (message) {
            markMoved(main, message, to);
            this.send({ type: 'moved', chatId: main, entryId: message, to });
        }
        if (r) runMoved(r.id, to, id);
        console.log(`routine ${r?.name ?? turn.routineId}: asks the user, goes on in ${to}`);
        this.sendBots();
        this.sendRoutines();
        this.shareConfig();
        // the running answer leaves the main chat for the new one
        this.sendHistory(main);
        this.sendHistory(to);
        const own = this.sessions.get(main);
        this.send({ type: 'state', botId: main, state: own?.state ?? 'idle', activity: own?.activity && redact(own.activity), chatId: own?.currentTurn?.chatId, queue: own?.waitingPerChat() ?? {} });
    }

    /**
     * The card for a step that needs the user: sent at once, settled by the user's answer, a new message, the time limit
     * or the turn's end. A question's card outlives all but the first: it stays open, and a later answer comes as a new message.
     */
    private approvalCard(s: BotSession, turn: Turn, toolName: string, input: Record<string, unknown>, signal: AbortSignal, suggestions: PermissionUpdate[] | undefined,
        e: { reason?: string }, planCard: boolean): Promise<PermissionResult> {
        const isQuestion = toolName === 'AskUserQuestion';
        const texts = planCard ? { summary: t('approval.planSummary'), detail: String(input.plan ?? '') }
            : OWN_CARDS.has(toolName) ? { summary: String(input.summary ?? ''), detail: String(input.detail ?? '') } : approvalText(toolName, input);
        texts.summary = redact(texts.summary);
        texts.detail = redact(texts.detail);
        const approval: Approval = {
            id: randomUUID().slice(0, 12),
            chatId: turn.chatId,
            botId: s.bot.id,
            kind: isQuestion ? 'question' : 'tool',
            tool: toolName,
            summary: isQuestion ? t('approval.question') : texts.summary,
            detail: isQuestion ? '' : `${e.reason ? `(${e.reason})\n` : ''}${texts.detail}`,
            questions: isQuestion ? questionsFrom(input) : undefined,
            ts: new Date().toISOString(),
            machine: config.machine,
            rememberable: !isQuestion && !planCard && rememberable(toolName) || undefined,
            risk: isQuestion || planCard || OWN_CARDS.has(toolName) ? undefined : approvalRisk(toolName, input, s.bot.folder),
            account: toolName === ACCOUNT_PROPOSAL_TOOL ? input.account as Approval['account'] : undefined,
            accountChange: toolName === ACCOUNT_CHANGE_TOOL ? input.accountChange as Approval['accountChange'] : undefined,
            jobChats: turn.job?.chats?.length ? turn.job.chats : undefined,
        };
        // where the user gets to by the notification: the chat that gathers the cards of its jobs, else the bot's own
        const shownIn = turn.job?.chats?.findLast((c) => findBot(botIdOf(c))?.gatherAsks) ?? turn.chatId;

        return new Promise<PermissionResult>((resolve) => {
            let finished = false;
            const timer = setTimeout(() => (isQuestion
                ? settle({ behavior: 'deny', message: `No answer from the user within ${APPROVAL_TIMEOUT_MIN} minutes. The question stays open on the user's screen; if they answer later, the answer comes as a new message in this chat. Do not act on any of the options now; end this turn briefly.` },
                    t('approval.lateOpen', { minutes: APPROVAL_TIMEOUT_MIN }))
                : settle({ behavior: 'deny', message: `No answer from the user within ${APPROVAL_TIMEOUT_MIN} minutes.` },
                    t('approval.expired', { minutes: APPROVAL_TIMEOUT_MIN }), false, true)), APPROVAL_TIMEOUT_MIN * 60_000);
            const settle = (r: PermissionResult, text: string, cancelled = false, expired = false) => {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                this.approvals.delete(approval.id);
                // an expired card of a tool that can be allowed for good keeps that choice for later (#58)
                if (expired && approval.rememberable) this.keepExpired(approval);
                if (isQuestion && r.behavior === 'deny' && !cancelled && lateQuestions().some((a) => a.id === approval.id)) {
                    // (gone from the list: its chat was deleted) the same card again, now marked: the web app draws it anew
                    this.send({ type: 'approval', approval: { ...approval, late: true, ...askExtras(approval.id) } });
                } else this.send({ type: 'approval_done', id: approval.id, chatId: approval.chatId, result: text, ...(expired ? { expired } : {}) });
                if (isQuestion && (r.behavior === 'allow' || cancelled)) dropLateQuestions((a) => a.id === approval.id);
                const symbol = r.behavior === 'allow' ? '✓' : '✗';
                this.record(approval.chatId, { role: 'event', text: `${symbol} ${s.bot.name}: ${approval.summary} – ${text}`, ts: new Date().toISOString() }, false);
                if (s.state === 'waiting') s.setState('thinking');
                resolve(r);
            };
            signal.addEventListener('abort', () => settle({ behavior: 'deny', message: 'aborted' }, t(isQuestion ? 'approval.staysOpen' : 'approval.aborted')), { once: true });
            if (isQuestion) saveLateQuestions([...lateQuestions(), { ...approval, late: true }]);
            this.approvals.set(approval.id, { approval, session: s, input, suggestions, settle });
            s.setState('waiting', isQuestion ? t('approval.waitingAnswer') : t('approval.waitingApproval'));
            this.send({ type: 'approval', approval });
            const group = isGroup(turn.chatId) ? findGroup(turn.chatId.slice(2)) : undefined;
            this.pushRequest({
                title: t(isQuestion ? 'push.asks' : 'push.needsApproval', { bot: `${s.bot.name}${group ? ` ${t('push.inGroupSuffix', { group: group.name })}` : ''}` }),
                body: isQuestion ? (approval.questions?.[0]?.question ?? t('approval.question')) : approval.summary,
                url: `/?chat=${encodeURIComponent(shownIn)}`,
                tag: `approval-${approval.id}`,
                ...(isQuestion ? { answers: pushAnswers(approval) } : {}),
            }, 'approval', turn.chatId, () => this.approvals.has(approval.id));
        });
    }

    /**
     * The user wrote in the chat instead of answering its open cards: the bot counts as redirected, nothing it asked
     * about happens, and the new message (queued behind the turn) is the instruction. Not in groups, where the message
     * may be meant for another member.
     */
    /**
     * The approval level a turn runs under: the bot's own, except on a turn for a mission at autonomy 3 or 4, which the
     * user chose so the team works without a card for each command, install or browser step. Secrets and the
     * guardrail file stay refused in every level, and a bot kept to reading stays there; the mission's own approval
     * rules (money, external, status) are a separate thing and keep asking.
     */
    private effectivePolicy(bot: Bot, turn: Pick<Turn, 'from' | 'job'>): ApprovalPolicy {
        if (bot.approval !== 'risky' && bot.approval !== 'write') return bot.approval;
        const m = this.missions.missionOfTurn(turn.from, turn.job?.id);
        return m && m.autonomy >= 3 && !m.killSwitch ? 'never' : bot.approval;
    }

    /** When a step in a mission's account was last written to the mission's log, per mission, bot, chat and account. */
    private accountLogged = new Map<string, number>();

    /**
     * #71: a browser step of a team member in an account its mission made (vault_store with the website) runs without a
     * card, in any chat and while the mission is paused; not after its end or with the kill switch on. Only on the
     * browser OpenFolk gives the bot, whose pages it can see; a bot kept to reading stays there. Written to the mission's
     * log and the chat, once per account and chat within half an hour.
     */
    private async missionAccountStep(s: BotSession, chatId: string, toolName: string, input: Record<string, unknown>): Promise<boolean> {
        const bot = s.bot;
        if ((bot.approval !== 'risky' && bot.approval !== 'write') || !browserStep(toolName) || !this.browserTools(s).length) return false;
        const missions = loadMissions().filter((m) => m.machine === config.machine && !TERMINAL.has(m.status) && !m.killSwitch && inTeam(m, bot.id));
        if (!missions.length) return false;
        const entries = vaultEntries();
        const accounts = missions.flatMap((m) => accountHosts(m, entries).map((host) => ({ m, host })));
        if (!accounts.length) return false;
        const pages = (await browserPages(this.browserProfile(bot.id), (b) => this.browserWs(bot.id, b))) ?? [];
        const host = accountStep(toolName, input, pages, accounts.map((a) => a.host));
        const m = host ? accounts.find((a) => a.host === host)?.m : undefined;
        if (!host || !m) return false;
        const key = `${m.id}\n${bot.id}\n${chatId}\n${host}`;
        const now = Date.now();
        if (now - (this.accountLogged.get(key) ?? 0) > 30 * 60_000) {
            this.accountLogged.set(key, now);
            const text = t(m.status === 'paused' ? 'missions.ev.accountStepPaused' : 'missions.ev.accountStep', { bot: bot.name, host });
            appendEvent(m.id, { kind: 'event', by: bot.id, text });
            this.record(chatId, { role: 'event', text, ts: new Date().toISOString() }, false);
        }
        console.log(`approval: ${bot.name}: ${toolName} on ${host} without a card (account of mission ${m.id})`);
        return true;
    }

    private supersedeApprovals(chatId: string): void {
        for (const open of this.approvals.values()) {
            if (open.approval.chatId !== chatId) continue;
            const question = open.approval.kind === 'question';
            open.settle({
                behavior: 'deny',
                message: 'The user did not answer this request and wrote a new message instead. Do not do what you asked about and do not try another way; end this turn briefly, the new message follows.'
                    + (question ? ' The question stays open on the user\'s screen; do not ask it again, a later answer comes as a new message.' : ''),
            }, t(question ? 'approval.staysOpen' : 'approval.superseded'));
        }
    }

    /** Expired cards of tools that can be allowed for good, by id: "next time allow always" still works on them. */
    private readonly expiredApprovals = new Map<string, Approval>();

    private keepExpired(approval: Approval): void {
        this.expiredApprovals.set(approval.id, approval);
        // a day is enough; the card itself only lives in the open page
        setTimeout(() => this.expiredApprovals.delete(approval.id), 24 * 3600_000).unref?.();
    }

    private answerApproval(f: Extract<ClientFrame, { type: 'approval_reply' }>): void {
        if (f.id.startsWith('routine:')) {
            this.answerRoutineCard(f.id, f.allow);
            return;
        }
        const open = this.approvals.get(f.id);
        const expired = open ? undefined : this.expiredApprovals.get(f.id);
        if (expired && f.allow && f.remember) {
            // nothing waits any more: only the choice for the next time
            this.expiredApprovals.delete(f.id);
            const bot = allowTool(expired.botId, f.server ? serverPattern(expired.tool) : expired.tool);
            for (const s of this.sessionsOf(bot.id)) s.bot = bot;
            this.sendBots();
            this.shareConfig();
            const text = t(f.server ? 'approval.nextTimeServer' : 'approval.nextTimeTool', { server: expired.tool.split('__')[1] ?? '' });
            this.send({ type: 'approval_done', id: expired.id, chatId: expired.chatId, result: text, expired: true });
            return;
        }
        if (!open) {
            const late = lateQuestions().find((a) => a.id === f.id);
            if (!late) throw new Error(t('errors.approvalDone'));
            this.answerLate(late, f);
            return;
        }
        const { approval, input, suggestions } = open;
        // "Cancel" on a question stops the asking bot's turn, as its stop button would (wish of the user, 2026-12-14):
        // otherwise the bot goes on without an answer and decides by itself. Only that bot, also in a group.
        if (!f.allow && approval.kind === 'question') {
            open.settle({ behavior: 'deny', message: 'The user cancelled the question and stopped this job.', interrupt: true }, t('approval.aborted'), true);
            void open.session.interrupt();
            return;
        }
        if (!f.allow) {
            const reason = f.message?.trim();
            open.settle({ behavior: 'deny', message: reason ? `Rejected: ${reason}` : 'The user rejected.' }, reason ? t('approval.rejectedWith', { reason }) : t('approval.rejected'));
            return;
        }
        if (approval.kind === 'question') {
            const answers = f.answers ?? {};
            this.keepDecisions(approval, f);
            open.settle({ behavior: 'allow', updatedInput: { ...input, answers } }, Object.values(answers).join(' · ') || t('approval.answered'));
            return;
        }
        const note = redact(f.message?.trim() ?? '');
        if (note) this.noteWithApproval(open, note);
        const allowed = (text: string) => (note ? t('approval.withNote', { result: text, note }) : text);
        // the plan confirmed: the chat leaves plan mode and the bot carries the plan out
        if (approval.tool === 'ExitPlanMode' && planOf(open.session.bot, approval.chatId)) {
            const bot = setPlan(approval.chatId, false);
            for (const s of this.sessionsOf(bot.id)) s.bot = bot;
            this.sendBots();
            this.shareConfig();
            open.settle({ behavior: 'allow', updatedInput: input, updatedPermissions: [{ type: 'setMode', mode: 'default', destination: 'session' }] }, allowed(t('approval.planAccepted')));
            return;
        }
        if (approval.tool === ACCOUNT_PROPOSAL_TOOL) {
            // without an id the app is from before create_account and only allowed the card: nothing was made
            const made = f.answers?.account ?? '';
            open.settle({ behavior: 'allow', updatedInput: { ...input, made } }, t(made ? 'approval.accountMade' : 'approval.accountOldApp'));
            return;
        }
        if (approval.tool === ACCOUNT_CHANGE_TOOL) {
            // the id comes from a device that changed the account; an older app only allows the card
            const changed = f.answers?.account === this.accountId;
            open.settle({ behavior: 'allow', updatedInput: { ...input, changed } }, t(changed ? 'approval.accountChanged' : 'approval.accountChangeOldApp'));
            return;
        }
        if (f.remember && approval.rememberable) {
            const bot = allowTool(approval.botId, f.server ? serverPattern(approval.tool) : approval.tool);
            for (const s of this.sessionsOf(bot.id)) s.bot = bot;
            this.sendBots();
            this.shareConfig();
            open.settle({ behavior: 'allow', updatedInput: input }, allowed(t(f.server ? 'approval.allowedServerForBot' : 'approval.allowedForBot', { server: approval.tool.split('__')[1] ?? '' })));
            return;
        }
        open.settle({
            behavior: 'allow', updatedInput: input,
            updatedPermissions: f.always && suggestions?.length ? suggestions : undefined,
        }, allowed(f.always ? t('approval.allowedAlways') : t('approval.allowed')));
    }

    /**
     * The user allowed a step and wrote something with it (#140). No engine takes text along with an approval: Claude
     * reads the note as a message in the running turn, right after the step; the others get it as the next message of
     * the same session.
     */
    private noteWithApproval(open: OpenApproval, note: string): void {
        const s = open.session;
        const values = { step: open.approval.summary, note };
        const said = t('approval.noteMessage', values);
        const spec = { from: 'me', text: said, content: t('prompt.approvalNote', values) };
        if (s.foldNote(newTurn({ ...spec, chatId: open.approval.chatId }))) return;
        // a routine's empty session ends with the run: as a conversation of its own it is still there for the note
        const turn = s.currentTurn;
        if (turn && this.runMovable(s, turn)) this.runToConversation(s, turn);
        const chatId = turn?.chatId ?? open.approval.chatId;
        const { id: entryId } = this.record(chatId, { role: 'user', from: 'me', text: said, ts: new Date().toISOString() }, true);
        s.send(newTurn({ ...spec, chatId, entryId }));
    }

    /**
     * The answer to a question the bot no longer waits for: the card closes, and the bot gets the question with the answer as
     * a new message from the user (like a point of "For you to do"). "Cancel" only closes the card.
     */
    private answerLate(late: Approval, f: Extract<ClientFrame, { type: 'approval_reply' }>): void {
        dropLateQuestions((a) => a.id === late.id);
        const bot = findBot(late.botId);
        const ts = new Date().toISOString();
        if (!f.allow || !bot) {
            const text = t('approval.rejected');
            this.send({ type: 'approval_done', id: late.id, chatId: late.chatId, result: text });
            this.record(late.chatId, { role: 'event', text: `✗ ${bot?.name ?? late.botId}: ${late.summary} – ${text}`, ts }, false);
            return;
        }
        const answers = f.answers ?? {};
        const kept = this.keepDecisions(late, f);
        const result = Object.values(answers).join(' · ') || t('approval.answered');
        this.send({ type: 'approval_done', id: late.id, chatId: late.chatId, result });
        const lines = (late.questions ?? []).map((q) => `${q.question}\n→ ${redact(answers[q.question] ?? '') || '–'}`);
        const said = [t('approval.lateAnswer'), ...lines, ...(kept ? [t('asks.kept')] : [])].join('\n\n');
        this.reopen(bot, late.chatId);
        console.log(`approval: late answer to ${late.id} for ${bot.name}`);
        const { id: entryId } = this.record(late.chatId, { role: 'user', from: 'me', text: said, ts }, true);
        this.startTurn(bot, { chatId: late.chatId, from: 'me', text: said, content: `${said}\n\n${t('prompt.lateAnswer')}`, entryId });
    }

    // ------------------------------------------------------------------ Tools of the bots (bot-tools.ts)

    tools(s: BotSession): McpServerConfig {
        return botToolServer(s, this.toolHost);
    }

    engineTools(s: BotSession): EngineTool[] {
        return engineToolsFor(s, this.toolHost);
    }

    private readonly toolHost: ToolHost = {
        online: () => this.online,
        machineOf: (bot) => responsibleMachine(bot, this.online),
        chatMachine: (bot, chatId) => ({ awake: machineOfChat(bot, chatId, this.online), lives: chatHomeOf(bot, chatId) ?? bot.machine }),
        send: (frame, cid) => this.send(frame, cid),
        messageBot: (s, target, job, wait, conversation, keep, sameTopic) => this.botMessage(s, target, job, wait, conversation, keep, sameTopic),
        busy: (chatId) => !!this.sessions.get(chatId)?.currentTurn,
        handOver: (s, summary) => this.handOverToPerson(s, summary),
        peopleToWrite: () => this.peopleToWrite(),
        messagePerson: (s, person, text) => this.messagePersonFromBot(s, person, text),
        askPerson: (s, person, card) => this.askPersonFromBot(s, person, card),
        setAvatar: (s, avatar) => this.setOwnAvatar(s, avatar),
        setProfile: (s, profile) => this.setOwnProfileProposed(s, profile),
        exportPackage: (s, a) => this.exportPackage(s, a),
        setSettings: (s, args) => this.setSharedSettings(s, args),
        getSettings: (s, bot) => this.settingsText(s, bot),
        setBotSettings: (s, args) => this.setBotSettings(s, args),
        usage: (s, a) => {
            if (a.all && !this.mayVault()) return toolText('Only an admin’s bots see every bot’s usage; without all you get your own.', true);
            const names = storeNames();
            const shares = this.weekShares();
            const text = usageReport({ botIds: a.all ? null : [s.bot.id], month: a.month, names, base: this.baseLoads(), quota: this.usageClaude, week: shares, onPlan: (id) => this.onPlan(id) });
            if (!a.week) return toolText(text);
            const week = weekCompare(new Date(), names, this.usageClaude, shares);
            const lines = week.length ? week.map((x) => `- ${x}`).join('\n') : '- nothing stands out';
            return toolText(`${text}\n\nLast 7 days against the 4 weeks before:\n${lines}${week.length ? `\n${WEIGHT_NOTE}` : ''}`);
        },
        setRoutine: (s, change) => (change.check !== undefined ? this.setOwnRoutineChecked(s, change) : this.setOwnRoutine(s, change)),
        createBot: (s, bot) => this.createBotFor(s, bot),
        createAccount: (s, a) => this.createAccountFor(s, a),
        setAccount: (s, a) => this.setOwnAccount(s, a),
        listFolders: () => toolText(foldersText()),
        setFolder: (s, folder, chats, parent) => this.setFolder(s, folder, chats, parent),
        makeAvatar: (s, wish) => this.makeOwnAvatar(s, wish),
        makeImage: (s, prompt, shape) => this.makeImage(s, prompt, shape),
        knowledgeChanged: (locations, by) => this.knowledgeChanged(locations, by),
        inMission: (botId) => this.missions.missionsOf(botId).length > 0,
        reaches: (s, to) => this.reaches(s, to),
        missionsExist: () => loadMissions().some((m) => !TERMINAL.has(m.status)),
        vaultAdd: (s, args) => this.vaultAdd(s, args),
        hookToVault: (s, args) => this.hookToVaultFromBot(s, args),
        vaultLogin: (s, args) => this.vaultLogin(s, args),
        hostingExists: () => loadTargets().length > 0,
        cloudAgentMissing: () => !loadBots().some((b) => b.cloudAgent),
        setCloudAgent: (s, args) => this.cloudAgentFor(s, args),
        hostingTargets: (s) => this.hostingTargets(s),
        hostingTargetAdd: (s, args) => this.hostingTargetAdd(s, args),
        askUser: (s, args, signal) => this.askUser(s, args, signal),
        withdrawAsk: (s, args) => this.withdrawAsk(s, args),
        explain: (s, args) => this.explain(s, args),
        nothingNew: (s, note) => this.nothingNew(s, note),
        setResult: (s, input) => {
            if (!s.currentTurn) return toolText('There is no running job to show a result for.', true);
            try {
                this.results.set(s.key, cleanResult(input));
            } catch (e) {
                return toolText((e as Error).message, true);
            }
            return toolText('The result card goes with your answer; finish the answer as usual.');
        },
        missionTool: (s, name, args) => {
            const r = this.missions.tool(s.bot.id, s.currentTurn?.chatId ?? s.key, name, args);
            return toolText(r.text, r.error);
        },
    };

    /** set_avatar: only the bot's own picture; the chat it works in says so, and the change goes to every machine. */
    private setOwnAvatar(s: BotSession, avatar: string): ToolText {
        if (!mayManageBots(this.accountId)) return toolText(t('bots.notAllowed'), true);
        const bots = loadBots();
        const b = bots.find((x) => x.id === s.bot.id);
        if (!b) return toolText(t('bots.botNotFound'), true);
        const now = new Date().toISOString();
        b.avatar = avatar;
        b.updatedAt = now;
        saveBots(bots);
        s.bot.avatar = avatar;
        this.entry(s.currentTurn?.chatId ?? b.id, { role: 'event', text: t('events.avatar', { name: b.name }), ts: now });
        this.sendBots();
        this.shareConfig();
        return toolText('Your profile picture is set; the user sees it at once.');
    }

    /** Pictures made per turn: each one costs, so a bot that keeps trying stops here. */
    private readonly imagesMade = new WeakMap<object, number>();

    /** make_image: a picture by the image model of the shared settings, attached to the answer like send_file. */
    private async makeImage(s: BotSession, prompt: string, shape: ImageShape): Promise<ToolText> {
        const turn = s.currentTurn;
        if (!turn) return toolText('No answer is running that the picture could go with.', true);
        const made = this.imagesMade.get(turn) ?? 0;
        if (made >= IMAGES_PER_TURN) return toolText(`At most ${IMAGES_PER_TURN} pictures per answer; ask the user before making more.`, true);
        this.imagesMade.set(turn, made + 1);
        try {
            const a = botImage(await createImage(prompt, shape), prompt, turn.chatId);
            s.addAttachment(a);
            this.send({ type: 'attachment', chatId: turn.chatId, botId: s.bot.id, attachment: a });
            return toolText(`${a.name} will be shown to the user with the answer. The file, if you need it elsewhere: ${a.path}`);
        } catch (e) {
            return toolText((e as Error).message, true);
        }
    }

    /**
     * make_avatar: the editor's generator for the bot itself, on the engine suggestions run on (suggestionEngine); the
     * picture is kept small because nothing shrinks it here.
     */
    private async makeOwnAvatar(s: BotSession, wish: string): Promise<ToolText> {
        if (!mayManageBots(this.accountId)) return toolText(t('bots.notAllowed'), true);
        const b = s.bot;
        try {
            const r = await suggest({
                what: 'avatar', folder: b.folder, name: b.name, area: b.area, role: b.role, tone: b.tone,
                model: b.model, wish: wish.trim() || undefined,
            }, true);
            const avatar = avatarDataUrl(r);
            if (avatar.length > AVATAR_MAX) return toolText(`The picture has ${Math.round(avatar.length / 1000)} KB, at most ${AVATAR_MAX / 1000} KB fit; it was not set.`, true);
            return this.setOwnAvatar(s, avatar);
        } catch (e) {
            return toolText((e as Error).message, true);
        }
    }

    /**
     * set_profile: only the bot's own name, field of work, role and working instructions; empty fields stay. Saved
     * like a save from the editor, so the sessions restart with the new persona after this turn.
     */
    /**
     * set_profile that would replace working instructions the bot already has: a proposal card first, whatever the
     * bot's level (#62, after Grok's suggestion card); "Apply" saves the whole call, "Not now" nothing. Setting up an
     * empty profile (a new bot's first start) and the other fields alone save at once, as before.
     */
    private async setOwnProfileProposed(s: BotSession, p: BotProfile): Promise<ToolText> {
        if (!mayManageBots(this.accountId)) return toolText(t('bots.notAllowed'), true);
        const b = loadBots().find((x) => x.id === s.bot.id);
        const tone = p.tone?.trim();
        if (!b || !tone || !b.tone?.trim() || tone === b.tone.trim()) return this.setOwnProfile(s, p);
        const turn = s.currentTurn;
        if (!turn) return toolText('Not set: new working instructions need the approval of the user, and there is no turn to ask in.', true);
        const r = await this.approval(s, turn, PROFILE_PROPOSAL_TOOL, {
            summary: t('approval.profileProposal', { name: b.name }),
            detail: tone,
        }, new AbortController().signal);
        if (r.behavior !== 'allow') return toolText(`Not set: the user kept your working instructions as they are${r.message ? ` (${r.message})` : ''}. Do not propose it again in this chat unless the user brings it up.`, true);
        return this.setOwnProfile(s, p);
    }

    private setOwnProfile(s: BotSession, p: BotProfile): ToolText {
        const bots = loadBots();
        const b = bots.find((x) => x.id === s.bot.id);
        if (!b) return toolText(t('bots.botNotFound'), true);
        const old = { ...b };
        const set: string[] = [];
        const name = p.name?.trim();
        if (name && name !== b.name) { b.name = name; set.push(name); }
        const area = p.area?.trim();
        if (area && area !== b.area) { b.area = area; set.push(area); }
        const role = p.role?.trim();
        if (role && role !== b.role) { b.role = role; set.push(role); }
        const tone = p.tone?.trim();
        if (tone && tone !== b.tone) { b.tone = tone; set.push(t('events.profileTone')); }
        // '' gives the detection back
        const website = p.website?.trim();
        if (website !== undefined && website !== (b.website ?? '')) { b.website = website || undefined; set.push(website || t('events.profileWebsiteAuto')); }
        // '' takes it away; anything but an https address is refused rather than dropped without a word
        if (p.dashboard !== undefined) {
            const dashboard = cleanDashboard(p.dashboard);
            if (p.dashboard.trim() && !dashboard) return toolText('dashboard must be an https address ("" = none).', true);
            if (dashboard !== (b.dashboard ?? '')) { b.dashboard = dashboard || undefined; set.push(dashboard || t('events.profileDashboardNone')); }
        }
        if (!set.length) return toolText('Nothing to set: every field was empty or unchanged.', true);
        const now = new Date().toISOString();
        b.updatedAt = now;
        saveBots(bots);
        this.entry(s.currentTurn?.chatId ?? b.id, { role: 'event', text: t('events.profile', { name: b.name, what: set.join(', ') }), ts: now });
        this.botSaved(old, b);
        return toolText(`Your profile is set (${set.join(', ')}); the user sees it at once. It applies from the next message on.`);
    }

    /**
     * A frame as if the app sent it, under a client id of the bot's (botClients): an error to it ends it, so does the
     * first frame `done` takes; without either it ends after `waitMs` (0: at once, for frames handled synchronously).
     */
    private asApp(frame: ClientFrame, done: (f: AgentFrame, toIt: boolean) => boolean, waitMs: number): Promise<{ error?: string; frame?: AgentFrame; timedOut?: boolean }> {
        const cid = `bot-settings-${randomUUID()}`;
        return new Promise((resolve) => {
            let over = false;
            let timer: NodeJS.Timeout | undefined;
            const finish = (r: { error?: string; frame?: AgentFrame; timedOut?: boolean }) => {
                if (over) return;
                over = true;
                clearTimeout(timer);
                this.botClients.delete(cid);
                resolve(r);
            };
            this.botClients.set(cid, (f, toIt) => {
                if (toIt && f.type === 'error') finish({ error: f.message });
                else if (done(f, toIt)) finish({ frame: f });
            });
            this.handle(frame, cid);
            if (!over) timer = setTimeout(() => finish({ timedOut: waitMs > 0 }), waitMs);
        });
    }

    /**
     * set_settings (settings-bot.ts): the account's settings, this machine's and its relay, each saved the way the app
     * saves it. What is not harmless waits for "Apply" on a card, never in a chat with a person outside the account.
     * Keys come from the bot's vault or folder and never pass the model; any other text is blacked out before it is
     * stored: the settings travel unencrypted and reach every browser.
     */
    private async setSharedSettings(s: BotSession, args: Record<string, unknown>): Promise<ToolText> {
        const change = botSettingsChange(args);
        if (typeof change === 'string') return toolText(change, true);
        if (change.roots) {
            if (this.accountId !== ownerAccount() || !this.mayVault()) return toolText('Not set: the allowed folders of this machine belong to the account that owns it.', true);
            if (!rootsChangeable()) return toolText('Not set: ALLOWED_ROOTS comes from the environment of this machine (a container\'s compose file or a system variable), which goes before the .env. It has to be changed there.', true);
            const out = loadBots().filter((b) => b.machine === config.machine && underAllowedRoot(b.folder) && !change.roots!.some((r) => isUnder(b.folder, r)));
            if (out.length) return toolText(`Not set: bots work in a folder that would no longer be allowed: ${out.map((b) => `${b.name} (${b.folder})`).join(', ')}.`, true);
        }
        const secrets: Partial<Record<SecretName, string>> = {};
        const vault = vaultEnv(s.bot.id, s.bot.folder);
        for (const [name, ref] of Object.entries(change.secrets) as [SecretName, SecretRef][]) {
            const r = secretValue(ref, s.bot.folder, vault);
            if ('error' in r) return toolText(`Nothing set: secrets.${name}: ${r.error}`, true);
            secrets[name] = r.value;
        }
        const turn = s.currentTurn;
        const chatId = turn?.chatId ?? s.bot.id;
        const { account } = change;
        if (account.registrationProfile) account.registrationProfile = Object.fromEntries(Object.entries(account.registrationProfile).map(([k, v]) => [k, redact(v)]));
        if (account.speechTerms) account.speechTerms = account.speechTerms.map(redact);
        if (account.terminalCommands) account.terminalCommands = account.terminalCommands.map(redact);
        if (account.terminalCommandsByBot) account.terminalCommandsByBot = Object.fromEntries(Object.entries(account.terminalCommandsByBot).map(([k, v]) => [k, v.map(redact)]));
        const shown = [
            ...change.lines.map(redact),
            ...(account.registrationProfile ? [`registrationProfile: ${REGISTRATION_FIELDS.filter((k) => account.registrationProfile![k]).map((k) => `${k} ${account.registrationProfile![k]}`).join(', ') || '""'}`] : []),
            ...(account.speechTerms ? [`speechTerms: ${account.speechTerms.join(', ') || '""'}`] : []),
        ];
        if (change.card) {
            if (!turn || isPerson(chatId)) return toolText('Not set: these settings need the approval of the user on a card, which only a chat with the user can show.', true);
            const r = await this.approval(s, turn, SETTINGS_PROPOSAL_TOOL, { summary: t('approval.settingsProposal', { name: s.bot.name }), detail: shown.join('\n') }, new AbortController().signal);
            if (r.behavior !== 'allow') return toolText(`Not set: the user did not apply it${r.message ? ` (${r.message})` : ''}. Do not propose it again in this chat unless the user brings it up.`, true);
        }
        const done: string[] = [];
        const failed: string[] = [];

        const apiKeys = Object.fromEntries((Object.keys(secrets) as SecretName[]).filter(isSharedKey).map((k) => [k, secrets[k]!]));
        if (Object.keys(account).length || Object.keys(apiKeys).length) {
            const r = await this.asApp({ type: 'settings_save', settings: account, ...(Object.keys(apiKeys).length ? { apiKeys } : {}) }, () => false, 0);
            if (r.error) failed.push(`account: ${r.error}`);
            else done.push('account');
        }
        // before the machine's settings: its folder for bots may lie in the folder just allowed
        if (change.roots) {
            try {
                saveAllowedRoots(change.roots);
                this.sendMachineSettings();
                done.push(`allowed folders of ${config.machine.toUpperCase()} now ${change.roots.join(', ')} (in its .env, in force at once, no restart needed)`);
            } catch (e) {
                failed.push(`allowed folders: ${(e as Error).message}`);
            }
        }
        const engineKeys = Object.fromEntries((Object.keys(secrets) as SecretName[]).filter(isEngineKey).map((k) => [k, secrets[k]!]));
        if (Object.keys(change.machine).length || secrets.anthropic !== undefined || secrets.git_push !== undefined || Object.keys(engineKeys).length) {
            const r = await this.asApp({
                type: 'machine_settings_save', settings: change.machine,
                ...(secrets.anthropic !== undefined ? { anthropicKey: secrets.anthropic } : {}),
                ...(secrets.git_push !== undefined ? { gitPushToken: secrets.git_push } : {}),
                ...(Object.keys(engineKeys).length ? { engineKeys } : {}),
            }, (f, toIt) => !toIt && f.type === 'machine_settings', 60_000);
            if (r.error) failed.push(`machine ${config.machine.toUpperCase()}: ${r.error}`);
            else if (r.timedOut) failed.push(`machine ${config.machine.toUpperCase()}: no answer within a minute; get_settings shows whether it was saved`);
            else done.push(`machine ${config.machine.toUpperCase()}`);
        }
        // the relay last: claiming or leaving moves this backend, the rest is saved by then
        if (change.relay && !failed.length) {
            const rel = change.relay;
            const r = rel.action === 'claim'
                ? await this.asApp({ type: 'relay_claim', address: rel.address, code: rel.code }, (f, toIt) => toIt && f.type === 'relay_claimed', 60_000)
                : rel.action === 'leave'
                    ? await this.asApp({ type: 'relay_leave' }, (f, toIt) => toIt && f.type === 'relay_left', 60_000)
                    : rel.action === 'order'
                        ? await this.asApp({ type: 'relay_order', action: 'start', locale: loadSettings().language }, (f, toIt) => !toIt && f.type === 'setup_status', 60_000)
                        : await this.asApp({ type: 'relay_order', action: 'cancel' }, () => false, 3000);
            // the pairing link at the new relay goes to the user's devices as from the app, never into the chat
            if (r.frame?.type === 'relay_claimed' || r.frame?.type === 'relay_left') this.send(r.frame);
            if (r.error) failed.push(`relay: ${r.error}`);
            else if (r.timedOut && rel.action !== 'cancel_order') failed.push('relay: no answer within a minute');
            else done.push(rel.action === 'claim' ? `relay ${rel.address} claimed; this machine moves there now, the app shows the link to sign the user's device in there`
                : rel.action === 'leave' ? 'relay left; this machine is back on the relay inside the backend, the app shows the link'
                    : rel.action === 'order' ? 'relay ordered; the app shows the user the checkout to pay, the relay is claimed by itself once paid'
                        : 'booking cancelled');
        }
        console.log(`settings by ${s.bot.name}: ${done.join(', ') || 'nothing'}${failed.length ? ` (failed: ${failed.length})` : ''}`);
        if (done.length) this.entry(chatId, { role: 'event', text: t('events.settingsByBot', { name: s.bot.name, what: shown.join('; ') }), ts: new Date().toISOString() });
        const saved = loadSettings();
        const profile = REGISTRATION_FIELDS.filter((k) => saved.registrationProfile?.[k]).map((k) => `${k}: ${saved.registrationProfile![k]}`);
        return toolText([
            ...(done.length ? [`Saved: ${done.join('; ')}.`] : []),
            ...failed.map((f) => `Not saved: ${f}`),
            ...(change.fields.includes('registration_profile') ? [`Registration profile now: ${profile.join('; ') || 'empty'}`] : []),
            ...(change.fields.includes('speech_terms') ? [`Speech terms now: ${saved.speechTerms?.join(', ') || 'none'}`] : []),
            ...(done.length ? ['The user sees it in the settings at once.'] : []),
        ].join('\n'), failed.length > 0 && !done.length);
    }

    /** A bot by id or name (case does not matter), for the tools that name one. */
    private botNamed(idOrName: string): Bot | undefined {
        const x = idOrName.trim().toLowerCase();
        const bots = loadBots();
        return bots.find((b) => b.id === x) ?? bots.find((b) => b.name.toLowerCase() === x);
    }

    /**
     * set_bot_settings (bot-edit.ts): a bot's settings, its own or those of a bot it may give jobs, saved through the
     * frames of the app (bot_save, chat_effort, thrifty_mode, favorite, mute). The approval level, tools allowed for
     * good, whom it may give jobs, the contact, replaced working instructions and the folder wait for "Apply" on a card.
     * Only in a chat with the user, only bots of this machine, never a bot of an admin's setup.
     */
    private async setBotSettings(s: BotSession, args: Record<string, unknown>): Promise<ToolText> {
        if (!mayManageBots(this.accountId)) return toolText(t('bots.notAllowed'), true);
        const turn = s.currentTurn;
        const chatId = turn?.chatId ?? s.bot.id;
        if (isPerson(chatId)) return toolText('Not set: a bot\'s settings are changed only in a chat with the user.', true);
        const asked = typeof args.bot === 'string' && args.bot.trim() ? args.bot : s.bot.id;
        const target = this.botNamed(asked);
        if (!target) return toolText(`There is no bot "${asked}" (list_bots shows them).`, true);
        const own = target.id === s.bot.id;
        if (!own && !this.reaches(s, target)) return toolText(`You may not change ${target.name}: it is not among the bots you may give jobs${turn && this.missions.missionOfTurn(turn.from, turn.job?.id) ? ' (a mission reaches its team only)' : ''}.`, true);
        if (target.managed) return toolText(t('setup.managedBot', { name: target.name }), true);
        if (target.machine !== config.machine) return toolText(`${target.name} lives on ${target.machine.toUpperCase()}; give a bot running there the job.`, true);
        const edit = botEdit(args, target, (x) => this.botNamed(x));
        if (typeof edit === 'string') return toolText(edit, true);
        if (edit.input.model) {
            const engine = engineOf(edit.input.model);
            if (!engineEnabled(engine)) return toolText(`Not set: the engine ${ENGINE_NAMES[engine] ?? engine} is switched off on this machine (set_settings machine.disabledEngines).`, true);
        }
        const shown = edit.lines.map(redact);
        if (edit.card) {
            if (!turn) return toolText('Not set: these settings need the approval of the user on a card, and there is no turn to ask in.', true);
            const r = await this.approval(s, turn, SETTINGS_PROPOSAL_TOOL, {
                summary: t('approval.botSettingsProposal', { name: s.bot.name, bot: target.name }), detail: shown.join('\n'),
            }, new AbortController().signal);
            if (r.behavior !== 'allow') return toolText(`Not set: the user did not apply it${r.message ? ` (${r.message})` : ''}. Do not propose it again in this chat unless the user brings it up.`, true);
        }
        const failed: string[] = [];
        const run = async (frame: ClientFrame, what: string) => {
            const r = await this.asApp(frame, () => false, 0);
            if (r.error) failed.push(`${what}: ${r.error}`);
        };
        if (Object.keys(edit.input).length) {
            const now = findBot(target.id) ?? target;
            if (edit.input.tone !== undefined) edit.input.tone = redact(edit.input.tone);
            await run({ type: 'bot_save', bot: { ...now, ...edit.input } as never }, 'bot');
        }
        if (edit.connectors) await run({ type: 'bot_connectors', botId: target.id, names: edit.connectors }, 'connectors');
        if (edit.effort !== undefined) await run({ type: 'chat_effort', chatId: target.id, effort: edit.effort }, 'effort');
        if (edit.thrifty !== undefined) await run({ type: 'thrifty_mode', chatId: target.id, on: edit.thrifty }, 'thrifty mode');
        if (edit.favorite !== undefined) await run({ type: 'favorite', chatId: target.id, on: edit.favorite }, 'favorite');
        if (edit.muted !== undefined) await run({ type: 'mute', chatId: target.id, on: edit.muted }, 'muted');
        const saved = findBot(target.id) ?? target;
        console.log(`bot settings of ${target.id} by ${s.bot.name}${failed.length ? ` (failed: ${failed.length})` : ''}`);
        if (failed.length < edit.lines.length) this.entry(chatId, { role: 'event', text: t('events.botSettingsByBot', { name: s.bot.name, bot: saved.name, what: shown.join('; ') }), ts: new Date().toISOString() });
        return toolText([
            ...failed.map((f) => `Not saved: ${f}`),
            ...(failed.length ? [] : [`Saved for ${saved.name}: ${shown.join('; ')}. The user sees it in the bot's settings at once; ${own ? 'it applies to you' : 'it applies'} from the next message on.`]),
            `Now: ${botSettingsLine(saved, (id) => findBot(id)?.name ?? id)}`,
        ].join('\n'), failed.length > 0);
    }

    /** get_settings: what set_settings can change, as it is now; of keys only whether one is stored. With bot: that bot's settings. */
    private settingsText(s: BotSession, bot?: string): ToolText {
        const nameOf = (id: string) => findBot(id)?.name ?? id;
        if (bot?.trim()) {
            const b = this.botNamed(bot);
            if (!b) return toolText(`There is no bot "${bot}" (list_bots shows them).`, true);
            if (b.id !== s.bot.id && !this.reaches(s, b)) return toolText(`You do not reach ${b.name}: it is not among the bots you may give jobs.`, true);
            return toolText(`Settings of ${b.name} (set_bot_settings changes them${b.machine !== config.machine ? `, but only a bot on ${b.machine.toUpperCase()}` : ''}${b.managed ? '; a bot of an admin\'s setup, which only the admin changes' : ''}): ${botSettingsLine(b, nameOf)}\n${this.modelsText(b)}`);
        }
        const a = settingsForBrowser();
        const { apiKeys, updatedAt: _u, gitHook, gitHookUrl: _h, ...account } = a;
        const main = this.accountId === ownerAccount();
        const m = machineSettings();
        return toolText([
            `Account (every machine): ${JSON.stringify(account)}`,
            `Webhook for pushes: ${gitHook ? 'set up' : 'none'} (the user makes it in the settings).`,
            `Keys of the account: ${SHARED_API_KEYS.map((k) => `${k} ${apiKeys?.[k] ? 'stored' : 'none'}`).join(', ')}`,
            ...(main ? [
                `Machine ${config.machine.toUpperCase()} (the one you run on): ${JSON.stringify(m)}`,
                `Allowed folders of this machine (set_settings allowed_folders, on a card): ${config.allowedRoots.join(', ')}${rootsChangeable() ? '' : ' (from its environment, not changeable here)'}`,
                `Keys of this machine: anthropic ${anthropicKey() ? 'stored' : 'none'}, git_push ${gitPushToken() ? 'stored' : 'none'}, ${KEY_ENGINES.map((e) => `${e} ${engineKey(e) ? 'stored' : 'none'}`).join(', ')}`,
                `Relay: ${config.relay.mode === 'remote' ? config.relayUrl : 'the one inside this backend'}${relayLeavable() ? ' (claimed from the app, can be left)' : ''}`,
            ] : ['This machine and its relay belong to another account of it; you cannot change them.']),
            'Directly saved: language, avatarModel, voiceLanguage, speechTerms, tasksAutoTick, routineDigest ({ from: "22:00", to: "07:00" }: routines finished in these hours are reported together at their end; null = off), celebrate (short effects when work gets done), jobQueue, closeQuietDays (further chats without a message for so many days close by themselves; 0 = never), readAloud, talkMode, explain, rulesOff (OpenFolk\'s recommended rules switched off: ' + OPENFOLK_RULES.join(', ') + '), catalog, registrationProfile, machineOrder, machineLabels (names the app shows for machines, by relay name), lead; '
            + 'on the machine idleMinutes, handover*, voice*, shutdownDelaySeconds, afterWakeSeconds, afterWakeWaitMinutes, botBrowser, botBrowserHidden. Everything else, keys and the relay need the user\'s "Apply" on a card.',
            'Settings of other machines: give a bot running there the job. A new account: create_account. The name and picture of this account: set_account. People, devices and the other accounts stay with the user.',
            `Your own bot settings (get_settings with bot shows another's, set_bot_settings changes them): ${botSettingsLine(findBot(s.bot.id) ?? s.bot, nameOf)}`,
            this.modelsText(findBot(s.bot.id) ?? s.bot),
        ].join('\n'));
    }

    private modelsText(b: Bot): string {
        return `AI model (configured: the setting; really_used: what the session itself reported since the backend started; never guess an "unknown"): ${redact(modelsJson(this.modelsOf(b)))}`;
    }

    /**
     * create_account (decided by the user on 2026-12-23): the backend has no right to make accounts at the relay and gets
     * none; the user's device makes it when they press "Apply", with its own admin right. Never an admin account.
     */
    private async createAccountFor(s: BotSession, a: { name: string; admins_only?: boolean; machines?: string[] }): Promise<ToolText> {
        const turn = s.currentTurn;
        if (!turn || isPerson(turn.chatId)) return toolText('Not created: a new account needs the approval of the user on a card, which only a chat with the user can show.', true);
        if (this.missions.missionOfTurn(turn.from, turn.job?.id)) return toolText('Not created: work for a mission makes no accounts.', true);
        if (!this.mayVault()) return toolText('Not created: only an admin makes accounts.', true);
        const name = redact(typeof a.name === 'string' ? a.name.trim() : '');
        if (!name || name.length > 60) return toolText('Not created: name must have 1 to 60 characters.', true);
        if (allPeople().some((p) => p.name.toLowerCase() === name.toLowerCase())) return toolText(`There is an account "${name}" already; choose another name.`, true);
        const machines = a.machines?.map((x) => x.trim().toLowerCase());
        if (machines && (!machines.length || machines.some((x) => !/^[a-z0-9-]{1,32}$/.test(x)))) return toolText('Not created: machines must be names of machines as list_bots shows them.', true);
        const r = await this.approval(s, turn, ACCOUNT_PROPOSAL_TOOL, {
            summary: t('approval.accountProposal', { name: s.bot.name, account: name }),
            detail: [t('approval.accountName', { name }), t('approval.accountMachines', { list: machines?.map((x) => x.toUpperCase()).join(', ') || t('approval.accountAllMachines') }),
                ...(a.admins_only ? [t('approval.accountAdminsOnly')] : [])].join('\n'),
            account: { name, ...(a.admins_only ? { reach: 'admins' } : {}), ...(machines ? { machines } : {}) },
        }, new AbortController().signal);
        if (r.behavior !== 'allow') return toolText(`Not created${r.message ? `: ${r.message}` : ''}. Unless the reason is one you can fix (a name that is taken), do not propose it again in this chat until the user brings it up.`, true);
        const made = String((r.updatedInput as { made?: unknown } | undefined)?.made ?? '');
        if (!made) return toolText('Not created: the app the user approved it in is older than create_account. They update or reload it, then you propose it again.', true);
        console.log(`account ${made} created on a card by ${s.bot.name}`);
        this.entry(turn.chatId, { role: 'event', text: t('events.accountCreated', { name: s.bot.name, account: name }), ts: new Date().toISOString() });
        return toolText(`Account "${name}" (${made}) created, no admin. Nobody is signed in to it yet: the user makes its invitation from its row under Setup, Accounts. Its bots, chats and knowledge are its own; you cannot reach them from here.`);
    }

    /**
     * set_account (wish of the user, 2026-12-31): name and picture of the account the bot works in, never another's. As
     * with create_account the backend has no right to it at the relay: the user's device sends the change on "Apply".
     */
    private async setOwnAccount(s: BotSession, a: { name?: string; avatar?: string }): Promise<ToolText> {
        const turn = s.currentTurn;
        if (!turn || isPerson(turn.chatId)) return toolText('Not changed: this needs the approval of the user on a card, which only a chat with the user can show.', true);
        if (this.missions.missionOfTurn(turn.from, turn.job?.id)) return toolText('Not changed: work for a mission does not touch the account.', true);
        const me = allPeople().find((p) => p.id === this.accountId);
        const name = redact(a.name?.trim() ?? '');
        if (name.length > 60) return toolText('Not changed: name must have at most 60 characters.', true);
        const change = {
            ...(name && name !== me?.name ? { name } : {}),
            ...(a.avatar !== undefined && a.avatar !== (me?.avatar ?? '') ? { avatar: a.avatar } : {}),
        };
        if (!Object.keys(change).length) return toolText('Nothing to change: the account has this name and picture already.', true);
        if (change.name && allPeople().some((p) => p.id !== this.accountId && p.name.toLowerCase() === name.toLowerCase())) return toolText(`There is another account "${name}" on this relay; choose another name.`, true);
        const what = [
            ...(change.name ? [me?.name ? t('approval.accountRename', { from: me.name, to: name }) : t('approval.accountName', { name })] : []),
            ...(change.avatar === undefined ? [] : [t(change.avatar ? 'approval.accountPicture' : 'approval.accountNoPicture')]),
        ];
        const r = await this.approval(s, turn, ACCOUNT_CHANGE_TOOL, {
            summary: t('approval.accountChange', { name: s.bot.name }), detail: what.join('\n'), accountChange: { id: this.accountId, ...change },
        }, new AbortController().signal);
        if (r.behavior !== 'allow') return toolText(`Not changed${r.message ? `: ${r.message}` : ''}. Unless the reason is one you can fix (a name that is taken), do not propose it again in this chat until the user brings it up.`, true);
        if ((r.updatedInput as { changed?: unknown } | undefined)?.changed !== true) return toolText('Not changed: the app the user approved it in is older than set_account. They update or reload it, then you propose it again.', true);
        console.log(`account ${this.accountId}: ${Object.keys(change).join(' and ')} changed on a card by ${s.bot.name}`);
        this.entry(turn.chatId, { role: 'event', text: t('events.accountChanged', { name: s.bot.name, what: what.join('; ') }), ts: new Date().toISOString() });
        return toolText(`Changed: ${what.join('; ')}. People on this relay see it at once, people on other relays when they next write to the user (their side asks at most once an hour). The user changes it back under Setup, Accounts.`);
    }

    /**
     * create_bot: a new bot of this account on this machine, saved and set up like one from "New bot" in the app (its
     * first turn asks the user and fills in its profile). Without a level it gets the one of the settings for new bots,
     * but never "never": that stays the user's.
     */
    /**
     * Whether a bot may give another one a job: its list of the settings, and on a turn for a mission the team only,
     * because a mission is a closed area even for a member the user added with "all bots" (its list stays the user's,
     * and its own chats keep it).
     */
    private reaches(s: BotSession, to: Bot): boolean {
        if (!mayMessage(s.bot, to)) return false;
        const turn = s.currentTurn;
        const m = turn ? this.missions.missionOfTurn(turn.from, turn.job?.id) : undefined;
        return !m || inTeam(m, to.id);
    }

    private createBotFor(s: BotSession, n: NewBot): ToolText {
        if (!mayManageBots(this.accountId)) return toolText(t('bots.notAllowed'), true);
        // A mission is a closed area: a bot made for it joins its team the way mission_add_member makes one (in its
        // folder and list folder, reaching the team only, under the rule 'team'), never one reaching every bot
        const turn = s.currentTurn;
        const m = turn ? this.missions.missionOfTurn(turn.from, turn.job?.id) : undefined;
        if (turn && m) {
            const r = this.missions.tool(s.bot.id, turn.chatId, 'mission_add_member', { mission: m.id, name: n.name, area: n.area, role: n.role, tone: n.tone });
            return toolText(`You work for the mission "${m.name}": a bot made here joins its team in the mission's folder, reaching the team only (folder, approval and folder_of_list of create_bot do not apply). ${r.text}`, r.error);
        }
        const name = n.name.trim();
        if (loadBots().some((b) => b.name.toLowerCase() === name.toLowerCase())) return toolText(`There is a bot "${name}" already; choose another name.`, true);
        let bot: Bot;
        try {
            // Without a folder: one of its own, named after it, like the editor's empty folder field (createOwnFolder)
            const folder = n.folder?.trim() || createFolder(name, undefined, true);
            bot = saveBot({
                id: '', name, folder, area: n.area?.trim() || undefined, role: n.role?.trim() ?? '', tone: n.tone?.trim() ?? '',
                model: 'default', avatar: '', approval: n.approval ?? botApproval(), machine: config.machine,
            });
        } catch (e) {
            return toolText((e as Error).message, true);
        }
        // The user asked this bot for the new one, usually to hand it something: a list of its own ("Selected bots") gets it (#126)
        const maker = findBot(s.bot.id);
        if (maker?.canMessage) {
            const linked = saveBot({ ...maker, canMessage: [...maker.canMessage, bot.id] });
            for (const x of this.sessionsOf(maker.id)) x.bot = linked;
        }
        this.botSaved(undefined, bot);
        const sorted = n.folder_of_list?.trim() ? this.setFolder(s, n.folder_of_list, [bot.id]) : undefined;
        this.entry(s.currentTurn?.chatId ?? s.bot.id, { role: 'event', text: t('events.botCreated', { name: s.bot.name, bot: bot.name }), ts: new Date().toISOString() });
        this.startSetup(bot);
        return toolText(`Bot "${bot.name}" (${bot.id}) created on ${config.machine.toUpperCase()} in ${bot.folder}; it sets itself up in its own chat now and asks the user there.${sorted?.isError ? ` Not sorted into a section: ${sorted.content[0]?.text ?? ''}` : ''}`);
    }

    /**
     * set_folder: bots and groups of this account into a folder of the chat list, by id or name; a folder by its name
     * (any case) or created. Every name is resolved first, so a typo changes nothing. `parent`: the folder it goes into,
     * '' the top level.
     */
    private setFolder(s: BotSession, folder: string, chats: string[], parent?: string): ToolText {
        const bots = loadBots();
        const groups = loadGroups();
        const ids: string[] = [];
        const unknown: string[] = [];
        for (const raw of chats) {
            const n = raw.trim();
            const lower = n.toLowerCase();
            const b = bots.find((x) => x.id === n) ?? bots.find((x) => x.name.toLowerCase() === lower);
            const g = n.startsWith('g:') ? groups.find((x) => x.id === n.slice(2)) : groups.find((x) => x.id === n || x.name.toLowerCase() === lower);
            const p = !b && !g ? contactsOf(this.accountId).find((x) => x.id === n.replace(/^p:/, '') || x.name.toLowerCase() === lower) : undefined;
            if (b) ids.push(b.id);
            else if (g) ids.push(`g:${g.id}`);
            else if (p) ids.push(`p:${p.id}`);
            else unknown.push(n);
        }
        if (unknown.length) return toolText(`Not found: ${unknown.join(', ')}. Use the ids or names from list_bots (groups by name or g:<id>); nothing was changed.`, true);
        const name = folder.trim();
        if (!name && parent !== undefined) return toolText('Name the section that goes into the other one; nothing was changed.', true);
        if (!chats.length && parent === undefined) return toolText('Name at least one chat; nothing was changed.', true);
        let target = '';
        let created = false;
        let moved = '';
        if (name) {
            const all = loadCategories();
            const find = (n: string): Category[] => all.filter((c) => [c.name, categoryPath(c, all)].some((x) => x.toLowerCase() === n.trim().toLowerCase()));
            const several = (n: string, hits: Category[]): ToolText => toolText(`Several sections are called "${n}": ${hits.map((c) => `"${categoryPath(c, all)}"`).join(', ')}. Name one as written here; nothing was changed.`, true);
            const over = parent?.trim() ? find(parent) : [];
            if (over.length > 1) return several(parent!.trim(), over);
            if (parent?.trim() && !over.length) return toolText(`There is no section "${parent.trim()}" to put it into; nothing was changed.`, true);
            const under = over[0]?.id ?? '';
            const aboveOf = (c: Category): string => parentCategory(c, all)?.id ?? '';
            // With `parent`: the one there already, else one of the name on the top level; another unit's section of
            // the same name stays with its unit, and a new one is made
            const hits = find(name);
            const existing = parent === undefined ? hits : [hits.filter((c) => aboveOf(c) === under), hits.filter((c) => !aboveOf(c) || !under), hits.filter((c) => categoryPath(c, all).toLowerCase() === name.toLowerCase())].find((x) => x.length) ?? [];
            if (existing.length > 1) return several(name, existing);
            if (!existing.length && name.length > 40) return toolText('The name of a new section has at most 40 characters; nothing was changed.', true);
            const place = parent === undefined ? {} : { parent: under };
            if (!existing.length) target = saveCategory({ id: '', name, ...place }).id;
            else {
                target = existing[0]!.id;
                if (parent !== undefined && aboveOf(existing[0]!) !== under) {
                    try {
                        saveCategory({ id: target, name: existing[0]!.name, ...place });
                    } catch (e) {
                        return toolText(`${(e as Error).message}; nothing was changed.`, true);
                    }
                    moved = under ? t('events.folderUnder', { name: s.bot.name, folder: existing[0]!.name, parent: categoryPath(over[0]!, all) }) : t('events.folderTop', { name: s.bot.name, folder: existing[0]!.name });
                }
            }
            created = !existing.length;
        }
        const unique = [...new Set(ids)];
        for (const id of unique) {
            if (isPerson(id)) setPersonCategory(personOf(id), target);
            else setCategory(id, target);
        }
        if (unique.some((id) => isPerson(id))) this.sendPeople();
        this.sendBots();
        this.shareConfig();
        const names = unique.map((id) => (id.startsWith('g:') ? groups.find((g) => `g:${g.id}` === id)?.name : isPerson(id) ? personName(personOf(id)) : bots.find((b) => b.id === id)?.name) ?? id);
        const all = loadCategories();
        const now = all.find((c) => c.id === target);
        const shown = target ? (now ? categoryPath(now, all) : name) : '';
        if (created && parent?.trim() && !unique.length) moved = t('events.folderUnder', { name: s.bot.name, folder: name, parent: parent.trim() });
        if (moved) this.entry(s.currentTurn?.chatId ?? s.bot.id, { role: 'event', ts: new Date().toISOString(), text: moved });
        if (!unique.length) return toolText(`The section is now "${shown}"${created ? ' (new)' : ''}.`);
        this.entry(s.currentTurn?.chatId ?? s.bot.id, {
            role: 'event', ts: new Date().toISOString(),
            text: shown ? t('events.folderSet', { name: s.bot.name, chats: names.join(', '), folder: shown }) : t('events.folderCleared', { name: s.bot.name, chats: names.join(', ') }),
        });
        return toolText(shown ? `${names.join(', ')} now in the folder "${shown}"${created ? ' (new)' : ''}.` : `${names.join(', ')} now in no folder.`);
    }

    /**
     * set_routine: only routines of the bot itself, found by name; a new one when none has the name. Saved like a save
     * from the routine editor; waking the machine stays with the user (a new routine does not wake it).
     */
    /**
     * set_routine with a check: the command runs later without any approval, so the user approves it on a card first
     * (whatever the bot's level); then the routine is saved as asked, otherwise nothing is saved.
     */
    private async setOwnRoutineChecked(s: BotSession, c: RoutineChange): Promise<ToolText> {
        const check = c.check?.trim() ?? '';
        const current = loadRoutines().find((r) => r.botId === s.bot.id && r.name.toLowerCase() === c.name.trim().toLowerCase());
        if (!check || check === current?.check) return this.setOwnRoutine(s, c);
        const turn = s.currentTurn;
        if (!turn) return toolText('Not saved: a check needs the approval of the user, and there is no turn to ask in.', true);
        const r = await this.approval(s, turn, ROUTINE_CHECK_TOOL, {
            summary: t('approval.routineCheck', { routine: c.name.trim() }),
            detail: `${check}

${t('approval.routineCheckDetail', { folder: s.bot.folder })}`,
        }, new AbortController().signal);
        if (r.behavior !== 'allow') return toolText(`Not saved: the user did not approve the check${r.message ? ` (${r.message})` : ''}.`, true);
        return this.setOwnRoutine(s, c, true);
    }

    private setOwnRoutine(s: BotSession, c: RoutineChange, checkApproved = false): ToolText {
        const own = loadRoutines().filter((r) => r.botId === s.bot.id);
        const name = c.name.trim();
        const r = own.find((x) => x.name === name) ?? own.find((x) => x.name.toLowerCase() === name.toLowerCase());
        const newName = c.new_name?.trim() || undefined;
        // '' = no schedule (a routine only its webhook starts)
        const cron = c.cron?.trim().replace(/\s+/g, ' ');
        const prompt = c.prompt?.trim() || undefined;
        const model = c.model?.trim();
        // a new command only with the user's approval (setOwnRoutineChecked); removing one needs none
        const asked = c.check?.trim();
        const check = asked === undefined || (asked && asked !== r?.check && !checkApproved) ? undefined : asked;
        const triggerAsked = c.trigger?.trim();
        const trigger = triggerAsked === undefined ? undefined : triggerAsked === '' ? null
            : (() => { const [engine, event] = triggerAsked.split('-'); return { engine, event } as RoutineTrigger; })();
        const resultUrl = c.result_url?.trim();
        if (!r && ((!cron && !c.webhook && !trigger) || (!prompt && !(c.command_only && check)))) {
            const names = own.map((x) => `"${x.name}"`).join(', ');
            return toolText(`You have no routine "${name}"${names ? ` (yours: ${names})` : ''}. A new one needs a prompt (or command_only with a check) and cron, webhook or trigger.`, true);
        }
        const hook = c.webhook === false ? null : c.webhook || (r?.hook && c.webhook_content !== undefined) ? { payload: c.webhook_content } : undefined;
        const what: string[] = [];
        if (r) {
            if (newName && newName !== r.name) what.push(t('events.routineRenamed', { name: newName }));
            if (cron !== undefined && cron !== r.cron) what.push(cron ? t('events.routineCron', { cron }) : t('events.routineNoSchedule'));
            if (hook && !r.hook) what.push(t('events.routineHookOn'));
            if (hook === null && r.hook) what.push(t('events.routineHookOff'));
            if (hook && r.hook && c.webhook_content !== undefined && c.webhook_content !== !!r.hook.payload) what.push(t(c.webhook_content ? 'events.routineHookContent' : 'events.routineHookBell'));
            if (prompt && prompt !== r.prompt) what.push(t('events.routinePrompt'));
            if (c.enabled !== undefined && c.enabled !== r.enabled) what.push(t(c.enabled ? 'events.routineResumed' : 'events.routinePaused'));
            if (model !== undefined && model !== (r.model ?? '')) what.push(model ? t('events.routineModel', { model }) : t('events.routineModelBot'));
            if (check !== undefined && check !== (r.check ?? '')) what.push(check ? t('events.routineCheck', { check }) : t('events.routineCheckOff'));
            if (c.notify_skipped !== undefined && c.notify_skipped !== !!r.notifySkipped) what.push(t(c.notify_skipped ? 'events.routineNotifyOn' : 'events.routineNotifyOff'));
            if (c.command_only !== undefined && c.command_only !== !!r.commandOnly) what.push(t(c.command_only ? 'events.routineCommandOnlyOn' : 'events.routineCommandOnlyOff'));
            if (c.catch_up !== undefined && c.catch_up !== !!r.catchUp) what.push(t(c.catch_up ? 'events.routineCatchUpOn' : 'events.routineCatchUpOff'));
            if (c.retry !== undefined && c.retry !== !!r.retry) what.push(t(c.retry ? 'events.routineRetryOn' : 'events.routineRetryOff'));
            if (!c.chat && c.own_chat !== undefined && (c.own_chat !== !!r.ownChat || r.chat)) what.push(t(c.own_chat ? 'events.routineOwnChatOn' : 'events.routineOwnChatOff'));
            if (c.chat && c.chat !== r.chat) what.push(t('events.routineChat', { chat: findConversation(c.chat)?.title || c.chat }));
            if (c.keep_model !== undefined && c.keep_model !== !!r.keepModel) what.push(t(c.keep_model ? 'events.routineKeepModelOn' : 'events.routineKeepModelOff'));
            if (resultUrl !== undefined && resultUrl !== (r.resultUrl ?? '')) what.push(resultUrl ? t('events.routineResultUrl', { url: resultUrl }) : t('events.routineResultUrlOff'));
            if (trigger !== undefined && JSON.stringify(trigger ?? null) !== JSON.stringify(r.trigger ? { engine: r.trigger.engine, event: r.trigger.event } : null)) what.push(trigger ? t('events.routineTrigger', { trigger: triggerAsked! }) : t('events.routineTriggerOff'));
            if (!what.length) return toolText('Nothing to set: every field was empty or unchanged.', true);
        }
        let saved: Routine;
        try {
            saved = saveRoutine({
                id: r?.id ?? '', botId: s.bot.id, name: newName ?? r?.name ?? name, cron: cron ?? r?.cron ?? '', prompt: prompt ?? r?.prompt ?? '',
                enabled: c.enabled ?? r?.enabled ?? true, wake: r?.wake, ...(model !== undefined ? { model } : {}), ...(hook !== undefined ? { hook } : {}),
                ...(check !== undefined ? { check } : {}),
                ...(trigger !== undefined ? { trigger } : {}),
                ...(c.notify_skipped !== undefined ? { notifySkipped: c.notify_skipped } : {}),
                ...(c.command_only !== undefined ? { commandOnly: c.command_only } : {}),
                ...(c.catch_up !== undefined ? { catchUp: c.catch_up } : {}),
                ...(c.retry !== undefined ? { retry: c.retry } : {}),
                // own_chat alone means the routine's own, also after a chosen one
                ...(c.chat ? { ownChat: true, chat: c.chat } : c.own_chat !== undefined ? { ownChat: c.own_chat, chat: '' } : {}),
                ...(c.keep_model !== undefined ? { keepModel: c.keep_model } : {}),
                ...(resultUrl !== undefined ? { resultUrl } : {}),
            });
        } catch (e) {
            return toolText(`Not saved: ${(e as Error).message}`, true);
        }
        const text = r
            ? t('events.routineChanged', { name: s.bot.name, routine: r.name, what: what.join(', ') })
            : t('events.routineCreated', { name: s.bot.name, routine: saved.name, cron: saved.cron });
        this.entry(s.currentTurn?.chatId ?? s.bot.id, { role: 'event', text, ts: new Date().toISOString() });
        this.sendRoutines();
        this.shareConfig();
        return toolText(`${r ? 'Changed' : 'Created'}: routine "${saved.name}" (cron ${saved.cron || 'none'}, ${saved.enabled ? 'active' : 'paused'}${saved.check ? `, check: ${saved.check}` : ''}). The user sees it on your page.${saved.hook ? `\n${hookText(saved.hook)}` : ''}`);
    }

    /**
     * Knowledge changed: pass it to the other machines and reload sessions that see it with the new index.
     * If a bot changes something itself (`by`), it stays for the next session; it and the others read it with
     * read_knowledge when needed, instead of every note restarting all processes.
     */
    private knowledgeChanged(locations: KnowledgeLocation[], by?: BotSession): void {
        if (!by) this.reloadSessions(locations);
        this.shareConfig();
    }

    private reloadSessions(locations: KnowledgeLocation[]): void {
        if (!locations.length) return;
        const groups = loadGroups();
        for (const s of this.sessions.values()) if (locations.some((o) => sees(s.bot, o, groups))) s.reload();
    }

    /**
     * The bot's skills for its page: each switched off for it marked (Bot.skillsOff), with the tokens its line weighed
     * at the last fresh Claude session (base-load.json; wish of the user, 2026-12-19).
     */
    private skillListOf(bot: Bot): SkillEntry[] {
        const off = new Set(bot.skillsOff ?? []);
        const tokens = measuredBaseLoad(bot.id)?.skills ?? {};
        return skillsOf(bot.folder, engineOf(bot.model)).map((s) => ({
            ...s, ...(s.option && off.has(s.option) ? { off: true as const } : {}), ...(s.option && tokens[s.option] !== undefined ? { tokens: tokens[s.option] } : {}),
        }));
    }

    private connectorsLooked = 0;

    /**
     * The names of the account's claude.ai connectors, asked anew when a bot's page opens, at most every 12 hours: only
     * Claude Code knows them, and a login no connector ever connected with has none on record. Only while the machine's
     * switch is on. The page gets them when something new came.
     */
    private lookForConnectors(bot: Bot): void {
        if (!machineSettings().claudeAiConnectors || engineOf(bot.model) !== 'claude' || accountAuth() === 'apikey' || Date.now() - this.connectorsLooked < 12 * 3600_000) return;
        this.connectorsLooked = Date.now();
        const before = JSON.stringify(claudeAiConnectorList(bot.connectors));
        lookUpConnectors().then(() => {
            const now = findBot(bot.id);
            if (now && JSON.stringify(claudeAiConnectorList(now.connectors)) !== before) this.send({ type: 'bot_info', botId: now.id, info: this.botInfo(now) });
        }, (e: Error) => console.log(`connectors: ${e.message}`));
    }

    private botInfo(bot: Bot): BotInfo {
        return {
            skills: skillsFor(bot.folder),
            skillList: this.skillListOf(bot),
            ...(this.mayVault() ? { skillOffers: skillOffers() } : {}),
            // the names for apps before the block "Connectors" (2026-12-16), the list with sources for it
            ...((o) => ({ connectors: connectorsFor(bot.folder, o), connectorList: connectorListFor(bot.folder, o) }))({ browser: Boolean(this.browserUrl(bot.id)), claudeAi: engineOf(bot.model) === 'claude' && accountAuth() !== 'apikey' ? claudeAiConnectorList(bot.connectors) : [] }),
            claudeMd: claudeMdExcerpt(bot.folder), rules: rulesFiles(bot.folder), rulesPlaces: rulesPlaces(bot.folder), ...hardRulesOf(bot.folder), knowledge: knowledgeView(bot),
            ...(usageOf().bots[bot.id] ? { usage: usageOf().bots[bot.id] } : {}), routines: loadRoutines().filter((r) => r.botId === bot.id), sessionId: bot.sessionId, messages: countEntries(bot.id), career: careerOf(bot),
        };
    }

    /** Tools waiting for the result of their job (message_bot with wait_for_reply), by job id; lost on a restart. */
    private jobWaiters = new Map<string, (r: TurnResultData, stopped?: boolean) => void>();

    /** Whether one of the two chats already gave the other a job: then a follow-up belongs there. */
    private workedTogether(a: string, b: string): boolean {
        const answered = (chat: string, by: string) => readHistory(chat).some((e) => e.fromChat === by);
        return answered(a, b) || answered(b, a)
            || openJobs().some((j) => (j.from.chatId === a && j.to.chatId === b) || (j.from.chatId === b && j.to.chatId === a));
    }

    /**
     * message_bot: a job for another bot, into its main chat (a conversation of its own while that is busy) or into
     * the conversation given, also another one of the same bot. The result comes back into the chat that gave the job
     * by itself (deliverFeedback); with `wait` the tool waits for it up to BOT_ANSWER_TIMEOUT_MIN.
     */
    private async botMessage(s: BotSession, target: string, job: string, wait: boolean, conversation = '', keep = false, sameTopic = false): Promise<ToolText> {
        const text = toolText;
        const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
        const turn = s.currentTurn;
        const here = turn?.chatId ?? s.key;
        let targetBot: Bot | undefined;
        let chatId = '';
        const wanted = conversation.trim();
        // "new": a fresh conversation of the bot named, or of the asking bot itself (a side job of its own)
        const fresh = wanted.toLowerCase() === 'new';
        if (fresh) {
            targetBot = target.trim() ? loadBots().find((b) => b.id === target || norm(b.name) === norm(target) || norm(b.id) === norm(target)) : s.bot;
            if (!targetBot) return text(`There is no bot "${target}". Use list_bots.`, true);
        } else if (wanted) {
            targetBot = findBot(botIdOf(wanted));
            if (!targetBot || (wanted !== targetBot.id && !findConversation(wanted))) return text(`There is no conversation "${wanted}". Use list_conversations.`, true);
            chatId = wanted;
        } else {
            targetBot = loadBots().find((b) => b.id === target || norm(b.name) === norm(target) || norm(b.id) === norm(target));
            if (!targetBot) return text(`There is no bot "${target}". Use list_bots.`, true);
            if (targetBot.id === s.bot.id) return text('You cannot give yourself a job in this chat. A conversation of yours takes one: conversation="new" opens a new one, conversation=<id> an existing one (list_conversations).', true);
        }
        if (chatId === here) return text('That is the conversation you are in.', true);
        if (targetBot.id !== s.bot.id && !this.reaches(s, targetBot)) {
            return text(mayMessage(s.bot, targetBot)
                ? `${targetBot.name} is not in the team of the mission you work for, which is a closed area: solve it within the team, or report the task as blocked.`
                : `You may not give ${targetBot.name} jobs; the user decides in your settings which bots you can reach. Solve the task yourself or tell the user.`, true);
        }
        const chain = [...(turn?.chain ?? []), s.bot.id];
        const chats = [...(turn?.chats ?? []), here];
        if (chain.length > MAX_CHAIN) return text('Too many hand-offs in a row.', true);
        // A chat waiting for the result of this very chain would wait for itself
        if (!fresh && chats.includes(chatId || targetBot.id)) {
            return text(`${targetBot.name} is itself waiting for the result of this job. Hand in your result; it then arrives at ${targetBot.name}.`, true);
        }

        // A further conversation has a topic of its own: a job lands there only on purpose, not because the chat was free
        // (wish of the user, 2026-12-28)
        if (!fresh && chatId && chatId !== targetBot.id && !sameTopic && !this.workedTogether(here, chatId)) {
            return text(`Not handed over: "${findConversation(chatId)?.title || chatId}" is a conversation with a topic of its own, and this chat has not worked with it yet. `
                + `${targetBot.id === s.bot.id ? 'Use conversation="new"' : `Use bot="${targetBot.id}" without a conversation (main chat, or a new conversation while that is busy), or conversation="new" with it`}. `
                + 'Only if the job continues exactly that conversation\'s topic, or the user named it, call again with same_topic=true.', true);
        }

        const machine = machineOfChat(targetBot, chatId, this.online);
        const lives = chatHomeOf(targetBot, chatId) ?? targetBot.machine;
        const id = randomUUID();
        let where = '';
        // whether the bot's machine decides main chat or a conversation of its own when the job arrives
        let routeOnArrival = false;
        if (fresh) {
            chatId = jobConversation(targetBot.id, id, keep);
            this.nameConversation(chatId, job, targetBot.id === s.bot.id ? '' : `${s.bot.name}: `);
            where = keep ? ` (in a new conversation, ${chatId}, which stays open for the user)`
                : ` (in a new conversation, ${chatId}, which closes by itself once the result is back)`;
        } else if (!chatId) {
            // A bot that works, has a queue or waits for a job of its own gets the job in a conversation of its own; with
            // the setting jobQueue it waits in the main chat instead and runs there with what the bot knows. Only this
            // machine sees its own sessions: for a bot elsewhere its machine decides on arrival
            chatId = targetBot.id;
            if (machine !== config.machine) routeOnArrival = !jobQueue();
            const busy = (machine === config.machine && this.mainBusy(targetBot.id)) || waitsForJob(targetBot.id);
            if (busy && jobQueue()) {
                where = ` (${targetBot.name} is busy; the job waits in its main chat and runs there once it is free)`;
            } else if (busy) {
                routeOnArrival = false;
                chatId = jobConversation(targetBot.id, id);
                this.nameConversation(chatId, job, `${s.bot.name}: `);
                where = ` (${targetBot.name} was busy, so in a conversation of its own, ${chatId})`;
            }
        } else if (machine === config.machine && this.sessions.get(chatId)?.currentTurn) {
            where = ' (that conversation is working; the job waits in its queue)';
        }
        const origin: JobOrigin = { id, machine: config.machine, botId: s.bot.id, chatId: here, chain, chats };
        const stored: StoredJob = {
            ...(routeOnArrival ? { routeOnArrival: true } : {}),
            id, from: origin, to: { machine: machine ?? lives, botId: targetBot.id, chatId },
            text: job.replace(/\s+/g, ' ').trim().slice(0, 200), ts: new Date().toISOString(), state: 'queued',
            content: `${t('prompt.jobFromBot', { from: chatLabel(s.bot, here) })}\n\n${job}`, full: job,
        };
        const back ='Its result comes into this conversation by itself as a new message, however long it takes; you can end your turn now.';
        // The waiter first: on this machine the result can come before dispatchJob returns
        const answer = wait && machine ? this.waitForJob(id, targetBot.name, where, back) : null;
        addJob(stored);
        // The job's id as the entry's, so the quote above its result leads to it
        this.entry(chatId, { id, role: 'user', text: job, ts: stored.ts, from: s.bot.id });
        if (machine) this.dispatchJob(stored);
        else this.sendJobs();
        if (!machine) return text(`${targetBot.name} lives on ${lives.toUpperCase()}, and that machine is asleep. The job waits and goes out once it is awake (the user can wake it in the app). ${back}`);
        return answer ?? text(`Job handed to ${targetBot.name}${where}. ${back}`);
    }

    /**
     * Second opinion on a bot's answer (message menu): a new conversation of the same bot on another model gets the
     * conversation so far, the work trail and the answer, reviews it reading only (reviewApproval) and hands its result
     * back into the chat like a job, where the bot weighs it.
     */
    private secondOpinion(chatId: string, entryId: string, model: string): void {
        if (isGroup(chatId) || isPerson(chatId)) throw new Error(t('secondOpinion.onlyBots'));
        const bot = findBot(botIdOf(chatId));
        if (!bot || (isConversation(chatId) && !findConversation(chatId))) throw new Error(t('bots.botNotFound'));
        if (isReviewConversation(chatId)) throw new Error(t('secondOpinion.notOfReview'));
        const entries = readVisible(chatId, 200);
        const at = entries.findIndex((e) => e.id === entryId);
        const answer = entries[at];
        if (!answer || answer.role !== 'assistant' || !answer.text.trim()) throw new Error(t('secondOpinion.noAnswer'));
        const models = readJson<ModelInfo[]>('models.json', []);
        const full = modelFullName(model, models);
        const reviewChat = createReviewConversation(bot.id, model, t('secondOpinion.title', { model: modelDisplayName(model, models) }), { chatId, entryId });
        stayWith(findBot(bot.id) ?? bot, chatId, reviewChat);
        // up to the answer itself: its tools are the newest part of the work trail
        const context = carryOverText(entries.slice(0, at + 1), {
            review: true,
            from: ENGINE_NAMES[engineOf(bot.conversations?.find((c) => `${bot.id}~${c.id}` === chatId)?.model ?? bot.model ?? 'default')],
            names: (from, botId, role) => (role === 'assistant' ? (findBot(botId ?? bot.id)?.name ?? bot.name) : from === 'me' || !from ? 'user' : from),
        });
        const job = [
            t('prompt.secondOpinion'),
            '',
            ...(context ? [context, ''] : []),
            t('prompt.secondOpinionAnswer'),
            '',
            answer.text.trim().slice(0, 16_000),
        ].join('\n');
        const id = randomUUID();
        const origin: JobOrigin = { id, machine: config.machine, botId: bot.id, chatId, chain: [bot.id], chats: [chatId] };
        const machine = machineOfChat(findBot(bot.id) ?? bot, reviewChat, this.online);
        const stored: StoredJob = {
            id, from: origin, to: { machine: machine ?? bot.machine, botId: bot.id, chatId: reviewChat },
            text: t('secondOpinion.job'), ts: new Date().toISOString(), state: 'queued', content: job, full: t('secondOpinion.job'),
        };
        addJob(stored);
        this.entry(reviewChat, { id, role: 'user', text: t('secondOpinion.job'), ts: stored.ts, from: 'me', replyTo: { id: entryId, from: bot.id, text: firstLine(answer.text) } });
        this.entry(chatId, { role: 'event', text: t('events.secondOpinion', { model: full }), ts: stored.ts });
        console.log(`second opinion: ${chatId} on ${model} in ${reviewChat}`);
        this.sendBots();
        this.shareConfig();
        if (machine) this.dispatchJob(stored);
        else this.sendJobs();
    }

    /** message_bot with wait_for_reply: the result as the tool's answer, up to BOT_ANSWER_TIMEOUT_MIN; then as a message. */
    private waitForJob(id: string, name: string, where: string, back: string): Promise<ToolText> {
        const text = toolText;
        return new Promise<ToolText>((resolve) => {
            const timer = setTimeout(() => {
                this.jobWaiters.delete(id);
                resolve(text(`${name} has not answered after ${BOT_ANSWER_TIMEOUT_MIN} minutes. ${back}`));
            }, BOT_ANSWER_TIMEOUT_MIN * 60_000);
            this.jobWaiters.set(id, (r, stopped) => {
                clearTimeout(timer);
                resolve(stopped ? text(`${name} was stopped before it answered.`, true)
                    : r.error ? text(`${name} reports an error: ${r.error}`, true) : text(`Answer from ${name}${where}:\n\n${r.text || '(no text answer)'}`));
            });
        });
    }

    /** The open jobs of this machine's bots, to one browser or all. */
    private sendJobs(cid?: string): void {
        this.send({ type: 'jobs', jobs: openJobs().map(({ content: _c, full: _f, ...job }) => job) }, cid);
    }

    /** Sends a job to the target's machine once that is awake; until then it stays queued. */
    private dispatchJob(job: StoredJob): void {
        const bot = findBot(job.to.botId);
        if (!bot) {
            this.deliverFeedback(job.id, job.to.botId, failed(t('bots.botNotFound')));
            return;
        }
        const machine = machineOfChat(bot, job.to.chatId, this.online);
        if (!machine) return;
        updateJob(job.id, { state: 'running', to: { ...job.to, machine } });
        this.sendJobs();
        const turn: TurnSpec = {
            chatId: job.to.chatId, from: job.from.botId, text: job.full, content: job.content, chain: job.from.chain, chats: job.from.chats, job: job.from, hop: 0,
            ...(job.routeOnArrival ? { routeOnArrival: true } : {}),
        };
        // reply: a backend before job_feedback answers with job_done, which counts as the result as well
        if (machine === config.machine) this.runJob(bot, turn);
        else this.peer({ kind: 'job', id: job.id, botId: bot.id, turn, reply: true }, machine);
    }

    /**
     * Whether a bot's main chat is busy on this machine: working, with a queue, or about to start (pulling first, see
     * runHere). A job for it then goes into a conversation of its own.
     */
    private mainBusy(botId: string): boolean {
        const main = this.sessions.get(botId);
        return (!!main && (!!main.currentTurn || main.waiting() > 0)) || this.starting.has(botId);
    }

    /** Chats whose turn is about to start: waiting for the pull before it (runHere). */
    private starting = new Set<string>();

    /**
     * A job whose giver could not see whether the bot is busy (another machine): decided here on arrival. Busy, it
     * moves from the main chat into a conversation of its own, as on the giver's machine (unless jobQueue).
     */
    private routeJob(bot: Bot, turn: TurnSpec): void {
        if (!turn.routeOnArrival || !turn.job || turn.chatId !== bot.id || jobQueue() || !this.mainBusy(bot.id)) return;
        const origin = turn.job;
        const to = jobConversation(bot.id, origin.id);
        this.nameConversation(to, turn.text, `${isPerson(origin.chatId) ? personName(personOf(origin.chatId)) : findBot(origin.botId)?.name ?? origin.botId}: `);
        const old = markMoved(bot.id, origin.id, to);
        this.send({ type: 'moved', chatId: bot.id, entryId: origin.id, to });
        this.record(to, { id: origin.id, role: 'user', text: turn.text, ts: old?.ts ?? new Date().toISOString(), from: origin.botId }, true);
        turn.chatId = to;
        console.log(`jobs: ${bot.name} is busy, the job of ${origin.botId} runs in ${to}`);
    }

    /** Whether something runs, waits or is still to come in a further chat of this machine: then it does not close by itself. */
    private chatInUse(chatId: string): boolean {
        const s = this.sessions.get(chatId);
        return (!!s && working(s)) || this.starting.has(chatId) || this.goingOn.has(chatId) || !!resumeOf(chatId)
            || openJobs().some((j) => j.to.chatId === chatId || j.from.chatId === chatId)
            || [...this.approvals.values()].some((a) => a.approval.chatId === chatId) || lateQuestions().some((a) => a.chatId === chatId)
            || loadTodos().some((x) => x.chatId === chatId && x.state === 'open');
    }

    /** Closes the chats of this machine that had no message for the days set in Setup (quiet-chats.ts). */
    private closeQuietChats(now = Date.now()): void {
        const days = closeQuietDays();
        if (!days) return;
        const closed: string[] = [];
        for (const bot of loadBots()) {
            // the machine a chat lives on decides: only there its session and its whole history are
            for (const chatId of quietChats(bot, days, now)) {
                if ((chatHomeOf(bot, chatId) ?? (bot.machine || config.machine)) !== config.machine || this.chatInUse(chatId)) continue;
                this.endSession(chatId);
                archiveConversation(chatId, true);
                closed.push(chatId);
            }
        }
        if (!closed.length) return;
        console.log(`chats: closed after ${days} quiet days: ${closed.join(', ')}`);
        this.sendBots();
        this.shareConfig();
    }

    /**
     * A conversation made for a job is archived once its result goes back (wish of the user, 2026-12-11), that of a
     * second opinion too (2026-12-31): it stays readable under "Archive". With follow-up jobs in it, once the last one is done. Not when the user wrote in it or
     * opened it again, or a question is still open.
     */
    private archiveJobConversation(chatId: string, jobId: string): void {
        const conv = () => findBot(botIdOf(chatId))?.conversations?.find((c) => `${botIdOf(chatId)}~${c.id}` === chatId);
        if (!isConversation(chatId) || !(conv()?.job || conv()?.review) || conv()?.reopened) return;
        const s = this.sessions.get(chatId);
        if (s && s.waiting() > 0) return;
        if (lateQuestions().some((a) => a.chatId === chatId)) return;
        // the task of a second opinion stands there as the user's own message, under the job's id
        if (readVisible(chatId, 200).some((x) => x.role === 'user' && x.id !== jobId && (x.from === 'me' || !x.from))) return;
        // after the turn has ended: its session may still close
        setTimeout(() => {
            const now = this.sessions.get(chatId);
            if (!conv() || conv()?.archived || now?.currentTurn || (now && now.waiting() > 0) || this.starting.has(chatId)) return;
            // a follow-up on its way: its end closes the chat
            if (openJobs().some((j) => j.id !== jobId && j.to.chatId === chatId)) return;
            this.endSession(chatId);
            archiveConversation(chatId, true);
            this.sendBots();
            this.shareConfig();
        }, 1000);
    }

    /** Runs a job of another bot here; its result goes back through finishJob. */
    private runJob(bot: Bot, turn: TurnSpec): void {
        this.routeJob(bot, turn);
        const origin = turn.job!;
        if (origin.machine !== config.machine) startedHere(origin, bot.id, turn.chatId);
        this.runHere(bot, turn, (e) => this.finishJob(origin, bot.id, turn.chatId, e));
    }

    /** A job ran here: its result to the source, kept until that machine confirms it when it lives elsewhere. */
    private finishJob(origin: JobOrigin, botId: string, chatId: string, e: TurnResultData & { stopped?: boolean }): void {
        this.archiveJobConversation(chatId, origin.id);
        // Shutting down ends every turn like a stop; the source would take that for the user's hand (a mission's
        // supervisor then waits for the user instead of giving the task again), so it is reported as the restart it is
        if (e.stopped && this.closing) e = failed(t('jobs.interrupted', { machine: config.machine.toUpperCase() }));
        const result: TurnResultData = { text: e.text, tools: [], attachments: e.attachments, durationMs: e.durationMs, costUsd: e.costUsd, ...(e.error ? { error: e.error } : {}) };
        const stopped = e.stopped ? true : undefined;
        if (origin.machine === config.machine) {
            this.deliverFeedback(origin.id, botId, result, stopped, chatId);
            return;
        }
        endedHere(origin.id);
        keepResult({ id: origin.id, to: origin.machine, botId, chatId, result, stopped });
        if (this.online.includes(origin.machine)) this.peer({ kind: 'job_feedback', id: origin.id, botId, chatId, result, stopped }, origin.machine);
    }

    /**
     * The result of a job a bot of this machine gave. A tool still waiting for it gets it as its answer; otherwise it
     * goes into the chat that gave the job, the bot there carries on with it, and the user gets a notification. Once
     * per job: a result of a job not open any more (delivered, the user stopped waiting) is dropped.
     */
    private deliverFeedback(id: string, targetBotId: string, r: TurnResultData, stopped?: boolean, answeredIn?: string): void {
        const job = closeJob(id);
        if (!job) return;
        this.sendJobs();
        const waiter = this.jobWaiters.get(id);
        if (waiter) {
            this.jobWaiters.delete(id);
            waiter(r, stopped);
            return;
        }
        if (isPerson(job.from.chatId)) {
            this.askRunEnded(job, r, stopped, answeredIn);
            return;
        }
        if (job.from.chatId.startsWith(ADVICE_FROM)) {
            this.adviceFromBot(job, r, stopped);
            return;
        }
        const source = findBot(job.from.botId);
        const target = findBot(targetBotId);
        const name = target?.name ?? targetBotId;
        const after = minutesSince(job.ts);
        // The chat that answered, and the job it answers quoted: several open jobs stay apart
        const fromChat = answeredIn || job.to.chatId || targetBotId;
        const answering = isConversation(fromChat) ? findConversation(fromChat)?.title : '';
        const shown = answering ? `${name} › ${answering}` : name;
        const reply = { fromChat, replyTo: { id: job.id, from: job.from.botId, text: firstLine(job.full ?? job.text) } };
        const outcome = stopped ? t('jobs.stopped', { bot: name }) : r.error ? t('jobs.failed', { bot: name, error: r.error }) : r.text || t('jobs.noText', { bot: name });
        const chatId = job.from.chatId;
        const there = Boolean(source && (chatId === source.id || isGroup(chatId) || findConversation(chatId)));
        // A task of a mission: the result goes into the mission's chat and on to the mission, whose next cycle carries on
        if (this.missions.ownsJob(id)) {
            if (source && there) {
                const ts = new Date().toISOString();
                this.entry(chatId, { role: 'event', text: t(stopped ? 'events.jobStopped' : r.error ? 'events.jobFailed' : 'events.jobAnswered', { bot: shown, after, error: r.error ?? '' }), ts });
                if (!stopped && !r.error && (r.text || r.attachments.length)) this.entry(chatId, { role: 'user', text: r.text, ts, from: targetBotId, ...reply, ...(r.attachments.length ? { attachments: r.attachments } : {}) });
            }
            this.missions.jobResult(id, targetBotId, r, stopped);
            return;
        }
        if (source) {
            const to = there ? chatId : source.id;
            this.push({ title: `${source.name} · ${t('push.jobFeedback', { bot: shown })}`, body: plain(outcome).slice(0, 300), url: `/?chat=${encodeURIComponent(to)}`, tag: `job:${id}` }, 'done', to);
        }
        if (!source || !there) return;
        const ts = new Date().toISOString();
        const event = stopped ? 'events.jobStopped' : r.error ? 'events.jobFailed' : 'events.jobAnswered';
        this.entry(chatId, { role: 'event', text: t(event, { bot: shown, after, error: r.error ?? '' }), ts });
        if (!stopped && !r.error && (r.text || r.attachments.length)) {
            this.entry(chatId, { role: 'user', text: r.text, ts, from: targetBotId, ...reply, ...(r.attachments.length ? { attachments: r.attachments } : {}) });
        }
        this.startTurn(source, {
            chatId, from: targetBotId, text: outcome, chain: job.from.chain.slice(0, -1), chats: job.from.chats.slice(0, -1),
            content: `${t(stopped || r.error ? 'prompt.jobFeedbackFailed' : 'prompt.jobFeedback', { from: target ? chatLabel(target, fromChat) : name, job: job.text, after })}\n\n${outcome}`,
        });
    }

    /** "Stop waiting" (and "Cancel the job") in the source chat. */
    private stopJob(id: string, cancel: boolean): void {
        const job = closeJob(id);
        if (!job) return;
        this.sendJobs();
        const name = findBot(job.to.botId)?.name ?? job.to.botId;
        this.jobWaiters.get(id)?.(failed(t('jobs.released')));
        this.jobWaiters.delete(id);
        if (isPerson(job.from.chatId)) this.askRunEnded(job, failed(''), true);
        else if (job.from.chatId.startsWith(ADVICE_FROM)) this.adviceFromBot(job, failed(''), true);
        else this.entry(job.from.chatId, { role: 'event', text: t(cancel ? 'events.jobCancelled' : 'events.jobReleased', { bot: name }), ts: new Date().toISOString() });
        this.missions.jobStopped(id);
        if (!cancel || job.state !== 'running') return;
        if (job.to.machine === config.machine) this.interruptLocally(job.to.chatId);
        else this.peer({ kind: 'job_cancel', id, chatId: job.to.chatId }, job.to.machine);
    }

    /** Queued jobs whose target is awake now go out; results kept for machines that are awake again are sent again. */
    private resumeJobs(cameOnline: string[]): void {
        for (const job of openJobs()) if (job.state === 'queued') this.dispatchJob(job);
        for (const m of cameOnline) {
            for (const o of resultsFor(m)) this.peer({ kind: 'job_feedback', id: o.id, botId: o.botId, chatId: o.chatId, result: o.result, stopped: o.stopped }, m);
        }
    }

    /** Chats about to go on after a restart, until their turn starts. */
    private goingOn = new Set<string>();
    private goOnTimer: NodeJS.Timeout | null = null;

    /** At start: the user's jobs the old process was working on go on, a moment later, when the relay is connected. */
    private goOnSoon(): void {
        const cut = openTurns();
        if (cut.length) this.goOnTimer = setTimeout(() => { for (const x of cut) this.goOn(x); }, GO_ON_DELAY_MS);
    }

    private goOn(x: OpenTurn): void {
        // the user was faster: the chat works on a new message already
        if (!openTurns().some((y) => y.chatId === x.chatId && y.at === x.at)) return;
        turnEnded(x.chatId);
        const bot = findBot(x.botId);
        const gone = !bot || (isConversation(x.chatId) && !bot.conversations?.some((c) => `${bot.id}~${c.id}` === x.chatId && !c.archived));
        if (gone || (chatHomeOf(bot, x.chatId) ?? (bot.machine || config.machine)) !== config.machine) return;
        // it waited for an answer: the question's card is still there, and the answer goes on from it
        if (lateQuestions().some((a) => a.chatId === x.chatId)) return;
        const text = (x.entryId && readEntry(x.chatId, x.entryId)?.text) || '';
        const on = mayGoOn(x) && !isCommand(text);
        console.log(`restart: ${x.chatId} was cut off${on ? ', goes on' : ''}`);
        this.entry(x.chatId, { role: 'event', text: t(on ? 'events.restartGoesOn' : 'events.restartCut', { bot: bot.name }), ts: new Date().toISOString() });
        if (!on) return;
        this.goingOn.add(x.chatId);
        const content = t('prompt.restartGoesOn', { text: text || '–' });
        this.runHere(bot, { chatId: x.chatId, from: 'me', text: content, content, chain: [], hop: 0 });
    }

    /** At start: jobs that were running here lost their turn with the old process; their sources hear so. */
    private interruptedJobs(): void {
        const error = failed(t('jobs.interrupted', { machine: config.machine.toUpperCase() }));
        for (const x of takeInterrupted()) this.finishJob(x.origin, x.botId, x.chatId, error);
        for (const job of openJobs()) if (job.state === 'running' && job.to.machine === config.machine) this.deliverFeedback(job.id, job.to.botId, error);
        this.resumeJobs([]);
    }

    /** Last hand-over per chat: a bot that calls hand_over in a loop would flood the contact with notifications. */
    private handovers = new Map<string, number>();

    /**
     * hand_over: an event with a link in the bot's chat, the summary in both halves of the person chat with the
     * bot's contact and a push of its own kind to them. The contact answers whenever they like; the bot does not wait.
     */
    private handOverToPerson(s: BotSession, summary: string): ToolText {
        const contact = s.bot.contact;
        const chatId = s.currentTurn?.chatId;
        if (!contact || !chatId) return toolText('There is no contact to hand over to.', true);
        if (isGroup(chatId) || isPerson(chatId)) return toolText('hand_over works in a chat with one user, not in a group.', true);
        const name = personName(contact);
        if (contact === this.accountId) return toolText(`${name} is the user you are talking to; there is nobody to hand over to.`, true);
        if (!canReach(this.accountId, contact)) return toolText(`${name} cannot be reached from this account. Tell the user.`, true);
        if (isBlocked(contact)) return toolText(`The user blocked ${name}; nothing goes to them. Tell the user.`, true);
        if (!summary.trim()) return toolText('The summary is empty.', true);
        const last = this.handovers.get(chatId) ?? 0;
        if (Date.now() - last < HANDOVER_INTERVAL_MS) return toolText(`${name} was told a moment ago already; do not call hand_over again now.`, true);
        this.handovers.set(chatId, Date.now());
        const ts = new Date().toISOString();
        this.entry(chatId, { role: 'event', text: t('people.handedOver', { name }), ts, from: s.bot.id, person: contact });
        const note = this.record(`p:${contact}`, { role: 'event', text: t('people.handoverSummary', { bot: s.bot.name, summary: summary.trim() }), ts, from: s.bot.id }, true);
        const me = this.accountId;
        if (!this.otherAccount(contact, (m) => m.fromPerson(me, note, 'handover'))) this.toAccount(contact, { kind: 'person_message', entry: note, message: 'handover' });
        console.log(`hand-over: ${s.bot.id} in ${chatId} to ${contact}`);
        return toolText(`${name} has your summary and a notification and continues with the user in their chat. Tell the user so; do not wait for an answer.`);
    }

    /** The people this account can write to: reachable, not itself, not blocked. */
    private peopleToWrite(): { id: string; name: string }[] {
        const here = contactsOf(this.accountId).filter((p) => p.id !== this.accountId && !isBlocked(p.id)).map((p) => ({ id: p.id, name: p.name }));
        // on other relays: who accepted this account and whose keys are the known ones
        const elsewhere = addressOf(this.accountId) ? listContacts().filter((c) => c.state === 'accepted' && !c.changed).map((c) => ({ id: c.address, name: c.name })) : [];
        return [...here, ...elsewhere];
    }

    /** The person a bot named, by id or by a name only one of them has; otherwise what to tell the bot. */
    private personToWrite(person: string): { id: string; name: string } | ToolText {
        const people = this.peopleToWrite();
        const q = person.trim().replace(/^p:/, '').toLowerCase();
        const named = people.filter((p) => p.name.trim().toLowerCase() === q);
        const target = people.find((p) => p.id.toLowerCase() === q) ?? (named.length === 1 ? named[0] : undefined);
        const list = people.map((p) => `${p.name} (${p.id})`).join(', ');
        return target ?? toolText(`${named.length > 1 ? `Several people are called "${person}"; name one by id.` : `Nobody "${person}" you can write to.`} You can write to: ${list || 'nobody'}.`, true);
    }

    /**
     * ask_person (wish of the user, 2026-12-28): a card with options to another person, whose options can carry
     * instructions for their bots. The user approves all of it first, as with message_person; decision and result come
     * back into this chat (tellAsker).
     */
    private async askPersonFromBot(s: BotSession, person: string, card: AskInput): Promise<ToolText> {
        const target = this.personToWrite(person);
        if ('content' in target) return target;
        const problem = askProblem(card);
        if (problem) return toolText(`Not sent: ${problem}`, true);
        const ask = cleanAsk({
            title: redact(card.title), text: redact(card.text ?? ''), info: redact(card.info ?? ''),
            options: card.options.map((o) => ({ label: redact(o.label), hint: redact(o.hint ?? ''), instruction: redact(o.instruction ?? ''), bot: redact(o.bot ?? '') })),
        });
        if (!ask) return toolText('Not sent: the card needs a title and 2 options with labels.', true);
        const turn = s.currentTurn;
        if (!turn) return toolText('Not sent: a card to a person needs the approval of the user, and there is no turn to ask in.', true);
        const r = await this.approval(s, turn, PERSON_MESSAGE_TOOL, { summary: t('approval.personAsk', { name: target.name }), detail: askDetail(ask) }, new AbortController().signal);
        if (r.behavior !== 'allow') return toolText(`Not sent: the user did not approve it${r.message ? ` (${r.message})` : ''}. Do not send it again unasked.`, true);
        try {
            this.postToPerson(target.id, { text: askText(ask), ask: { ...ask, source: { botId: s.bot.id, chatId: turn.chatId } } });
        } catch (e) {
            return toolText(`Not sent: ${(e as Error).message}`, true);
        }
        this.entry(turn.chatId, { role: 'event', text: t('ask.sentByBot', { bot: s.bot.name, name: target.name, title: ask.title }), ts: new Date().toISOString(), from: s.bot.id, person: target.id });
        console.log(`ask_person: ${s.bot.id} to ${target.id}`);
        return toolText(`Card sent to ${target.name}. The decision comes into this conversation by itself as a new message, however long it takes; you can end your turn now.`);
    }

    /**
     * message_person: a message of the bot to another person of the account (wish of the user, 2026-12-11), into the
     * user's person chat with them, marked as the bot's. It goes to another human, so the user approves its full text
     * on a card first, whatever the bot's level; their answer stays with the user.
     */
    private async messagePersonFromBot(s: BotSession, person: string, text: string): Promise<ToolText> {
        const target = this.personToWrite(person);
        if ('content' in target) return target;
        const body = text.trim();
        if (!body) return toolText('The text is empty.', true);
        const turn = s.currentTurn;
        if (!turn) return toolText('Not sent: a message to a person needs the approval of the user, and there is no turn to ask in.', true);
        const r = await this.approval(s, turn, PERSON_MESSAGE_TOOL, { summary: t('approval.personMessage', { name: target.name }), detail: body }, new AbortController().signal);
        if (r.behavior !== 'allow') return toolText(`Not sent: the user did not approve it${r.message ? ` (${r.message})` : ''}. Do not send it again unasked.`, true);
        const ts = new Date().toISOString();
        try {
            this.postToPerson(target.id, { text: t('people.fromBot', { bot: s.bot.name, text: body }) });
        } catch (e) {
            return toolText(`Not sent: ${(e as Error).message}`, true);
        }
        this.entry(turn.chatId, { role: 'event', text: t('people.sentByBot', { bot: s.bot.name, name: target.name }), ts, from: s.bot.id, person: target.id });
        console.log(`message_person: ${s.bot.id} to ${target.id}`);
        return toolText(`Sent to ${target.name}, in the user's chat with them. Their answer goes to the user, not to you.`);
    }

    // ------------------------------------------------------------------ VS Code sessions

    /**
     * Branches a session from VS Code (or the terminal) into a new conversation: forkSession copies the transcript
     * under a new id, the conversation continues there via resume. The session in VS Code stays as it is. The last
     * messages go into the conversation's history so one sees what it was about.
     */
    private async adoptVscode(bot: Bot, sessionId: string, folder: string | undefined, cid: string): Promise<void> {
        // The transcript only exists on this machine; resume only finds it here
        const where = responsibleMachine(bot, this.online);
        if (where !== config.machine) {
            throw new Error(t('errors.runsElsewhereSession', { bot: bot.name, where: where ? where.toUpperCase() : t('errors.noMachineAwake'), machine: config.machine.toUpperCase() }));
        }
        const dir = sessionFolderOf(bot, folder);
        const file = transcriptPath(dir, sessionId);
        const info = await getSessionInfo(sessionId, { dir });
        if (!info) throw new Error(t('vscode.sessionGone'));
        const title = titleFrom(info.customTitle || info.summary || info.firstPrompt || t('events.fromVscode'));
        const { sessionId: fresh } = await forkSession(sessionId, { dir, title: `${title} (OpenFolk)` });
        // From a subfolder: resume searches in the project folder of the bot folder, move the branch there
        if (path.resolve(dir) !== path.resolve(bot.folder)) {
            fs.mkdirSync(projectDir(bot.folder), { recursive: true });
            fs.renameSync(transcriptPath(dir, fresh), transcriptPath(bot.folder, fresh));
        }
        const chatId = createConversation(bot.id);
        renameConversation(chatId, title);
        // The branch is a Claude Code session; if the bot runs on another engine, this conversation stays with Claude
        if (engineOf(bot.model) !== 'claude') setModel(chatId, 'default');
        setSessionId(chatId, fresh);
        const now = new Date().toISOString();
        const entries = [
            ...Watcher.last(file, VSCODE_HISTORY).map((e) => appendEntry(chatId,
                e.role === 'assistant' ? { ...e, botId: bot.id } : e.role === 'user' ? { ...e, readAt: e.ts } : e)),
            appendEntry(chatId, { role: 'event', text: t('events.adoptedVscode'), ts: now }),
        ];
        if (this.online.length > 1) this.peer({ kind: 'history', chatId, entries });
        console.log(`vscode: ${sessionId} adopted as ${chatId} (new session ${fresh})`);
        this.sendBots();
        this.shareConfig();
        this.send({ type: 'conversation_created', chatId }, cid);
    }

    /**
     * The same for a Codex thread: the app-server forks it, the conversation runs on Codex and resumes the branch in
     * the bot's folder. The branch has none of OpenFolk's own tools: Codex gives a thread its tools when it starts.
     */
    private async adoptCodex(bot: Bot, threadId: string, folder: string | undefined, cid: string): Promise<void> {
        const where = responsibleMachine(bot, this.online);
        if (where !== config.machine) {
            throw new Error(t('errors.runsElsewhereSession', { bot: bot.name, where: where ? where.toUpperCase() : t('errors.noMachineAwake'), machine: config.machine.toUpperCase() }));
        }
        if (folder) sessionFolderOf(bot, folder);
        if (!engineEnabled('codex')) throw new Error(t('vscode.codexOff'));
        const title = titleFrom((await codexTitle(threadId)) || t('events.fromVscode'));
        const history = await lastCodexEntries(threadId, VSCODE_HISTORY);
        const fresh = await forkCodexThread(threadId);
        const chatId = createConversation(bot.id);
        renameConversation(chatId, title);
        if (engineOf(bot.model) !== 'codex') setModel(chatId, 'codex');
        setSessionId(chatId, `codex:${fresh}`);
        const now = new Date().toISOString();
        const entries = [
            ...history.map((e) => appendEntry(chatId, e.role === 'assistant' ? { ...e, botId: bot.id } : e.role === 'user' ? { ...e, readAt: e.ts } : e)),
            appendEntry(chatId, { role: 'event', text: t('events.adoptedVscode'), ts: now }),
        ];
        if (this.online.length > 1) this.peer({ kind: 'history', chatId, entries });
        console.log(`vscode: codex thread ${threadId} adopted as ${chatId} (new thread ${fresh})`);
        this.sendBots();
        this.shareConfig();
        this.send({ type: 'conversation_created', chatId }, cid);
    }

    /**
     * The main chat becomes a conversation: its history, session, context and read state move there, the main chat
     * starts empty with a new session. Only on the bot's machine, which holds the session, and not while it works.
     */
    private mainToConversation(bot: Bot): void {
        const where = responsibleMachine(bot, this.online);
        if (where !== config.machine) {
            throw new Error(t('errors.runsElsewhere', { bot: bot.name, where: where ? where.toUpperCase() : t('errors.noMachineAwake') }));
        }
        const s = this.sessions.get(bot.id);
        if (s && working(s)) throw new Error(t('errors.botWorkingMove', { bot: bot.name }));
        const entries = readHistory(bot.id, Number.MAX_SAFE_INTEGER);
        if (!entries.some((e) => e.role !== 'event')) throw new Error(t('errors.mainChatEmpty'));
        const chatId = createConversation(bot.id);
        for (const e of entries) appendEntry(chatId, e);
        // its open questions go along: the session that asked them does
        saveLateQuestions(lateQuestions().map((a) => (a.chatId === bot.id ? { ...a, chatId } : a)));
        const sessionId = readSessionId(bot.id);
        this.endSession(bot.id);
        if (sessionId) setSessionId(chatId, sessionId);
        setSessionId(bot.id, undefined);
        const context = contextOf(readJson<Record<string, ContextEntry>>('context.json', {})[bot.id]);
        this.storeContext(chatId, context.tokens, context.max);
        this.storeContext(bot.id, 0);
        const seen = loadSeen()[bot.id];
        const now = new Date().toISOString();
        if (seen) {
            const state = applySeen({ [chatId]: { ...seen, updatedAt: now } });
            this.send({ type: 'seen', state });
            if (this.online.length > 1) this.peer({ kind: 'seen', state });
        }
        clearMainChat(bot.id, now);
        dropUntil(bot.id, now);
        const note = appendEntry(chatId, { role: 'event', text: t('events.fromMainChat'), ts: now });
        if (this.online.length > 1) this.peer({ kind: 'history', chatId, entries: [...entries, note] });
        // The title from what was asked last, that is what the chat was about lately
        const asked = entries.filter((e) => e.role === 'user' && e.text).slice(-5).map((e) => e.text).join('\n');
        if (asked) this.nameConversation(chatId, asked);
        else renameConversation(chatId, t('events.mainChatTitle'));
        const title = findConversation(chatId)?.title ?? '';
        // a millisecond later, so the clearing on the other machines does not take the note along
        this.entry(bot.id, { role: 'event', text: t('events.movedToConversation', { title }), ts: new Date(Date.parse(now) + 1).toISOString() });
        this.sendHistory(bot.id);
        console.log(`main chat of ${bot.id} moved to ${chatId} (${entries.length} entries${sessionId ? `, session ${sessionId}` : ''})`);
        this.sendBots();
        this.shareConfig();
    }

    /** The visible history of a chat to all browsers, which replace theirs with it. */
    private sendHistory(chatId: string): void {
        this.send({ type: 'history', chatId, entries: withoutToolOutput(readVisible(chatId)), live: this.live(chatId), ...this.suggestionOf(chatId) });
    }

    private suggestionOf(chatId: string): { suggestion?: string } {
        const text = this.suggestions.get(chatId);
        return text ? { suggestion: text } : {};
    }

    /**
     * Hands a chat's session to the machine (handover.ts): stop the CLI process (otherwise two would write into the
     * same transcript), then open the session in an IDE or a terminal there. The next message in the chat continues
     * the same session, with everything that was added at the machine.
     */
    private async handOver(chatId: string, target: HandoverTarget): Promise<string> {
        const c = findConversation(chatId);
        const bot = c ? c.bot : findBot(chatId);
        if (!bot) throw new Error(t('bots.botNotFound'));
        const where = machineOfChat(bot, chatId, this.online);
        if (where !== config.machine) throw new Error(t('errors.runsElsewhere', { bot: bot.name, where: where ? where.toUpperCase() : t('errors.noMachineAwake') }));
        const key = c ? chatId : bot.id;
        const { folder } = botOfChat(bot, key);
        const s = this.sessions.get(key);
        if (s && (s.state === 'thinking' || s.state === 'waiting' || s.currentTurn || s.waiting() > 0 || s.backgroundTasks.length > 0)) {
            throw new Error(t('errors.botWorking', { bot: bot.name }));
        }
        const sessionId = readSessionId(key);
        if (!sessionId) throw new Error(t('errors.noSessionYet'));
        const foreign = OTHER_ENGINES.find((m) => sessionId.startsWith(`${m}:`));
        if (foreign) throw new Error(t('errors.handoverClaudeOnly', { engine: ENGINE_NAMES[foreign] }));
        if (!handoverTargets().includes(target)) throw new Error(t('handover.unavailable'));
        this.endSession(key);
        // The IDE extension would open an empty session for one a program started (vscode.ts)
        if (target === 'ide' && showSessionToIde(folder, sessionId)) console.log(`handover: ${key} (${sessionId}) made visible to the IDE`);
        const message = await handOver(target, folder, sessionId);
        console.log(`handover: ${key} (${sessionId}) opened at the machine (${target})`);
        return message;
    }

    // ------------------------------------------------------------------ Missions (mission-control.ts)

    private readonly missionHost: MissionHost = {
        machine: config.machine,
        bot: (id) => findBot(id),
        awake: (bot) => responsibleMachine(bot, this.online) === config.machine,
        // A cycle is a turn without a message of the user in the chat; from 'mission:<id>' keeps its answer from pushing
        runCycle: (m, bot, content, onDone) => this.startTurn(bot, { chatId: m.chatId, from: `mission:${m.id}`, text: m.name, content },
            (e) => onDone({ costUsd: e.costUsd, error: e.error, stopped: e.stopped })),
        delegate: (m, task, bot, text) => this.delegateTask(m, task.title, bot, text),
        cancelJob: (id) => this.stopJob(id, true),
        interrupt: (chatId) => this.interruptLocally(chatId),
        chatEvent: (chatId, text) => this.entry(chatId, { role: 'event', text, ts: new Date().toISOString() }),
        changed: () => {
            this.sendMissions();
            this.shareConfig();
        },
        // the link names the mission and the approval: the app opens the mission's page at its approvals (older apps the chat)
        approvalPush: (m, a) => {
            const n = {
                title: `${m.name} · ${t('missions.pushApproval')}`, body: a.title,
                url: `/?chat=${encodeURIComponent(m.chatId)}&mission=${encodeURIComponent(m.id)}&approval=${encodeURIComponent(a.id)}`, tag: `mission:${a.id}`,
            };
            this.push(n, 'approval', m.chatId);
        },
        reloadBots: (ids) => { for (const id of ids) for (const s of this.sessionsOf(id)) s.reload(); },
        storeCredential: (m, botId, name, value, note, url) => this.storeMissionCredential(m, botId, name, value, note, url),
        addMember: (m, member) => this.addTeamMember(m, member),
        botNamed: (name) => loadBots().some((b) => b.name.toLowerCase() === name.trim().toLowerCase()),
    };

    /**
     * vault_store: a credential a team bot obtained goes into the vault, attached to the mission, so the whole team has
     * it from its next turn on. Only the name is logged; the value never appears in a chat (the vault's redaction covers
     * it from now on). A name in use by an entry outside the mission is refused: a bot must not overwrite the user's.
     */
    private storeMissionCredential(m: Mission, botId: string, name: string, value: string, note: string, url = ''): { text: string; error?: boolean } {
        const upper = name.trim().toUpperCase();
        const existing = findByName(upper);
        if (existing && !ofMission(existing, m)) return { text: `There is an entry ${upper} already that does not belong to this mission; choose another name.`, error: true };
        if (existing && !inTeam(m, botId)) return { text: `${upper} is an entry of the mission already; only its team replaces values. Choose another name.`, error: true };
        // Made by the team, the entry names the bot (vault_add's `by`): its website is then an account of the mission's
        // own (#71). One the user made keeps having none, also once a team bot replaced its value; so does one vault_store
        // made before it kept its maker, as nothing tells it apart from the user's.
        const teamMade = !existing || (!!existing.by && inTeam(m, existing.by));
        try {
            saveVaultEntry({
                id: existing?.id ?? '', name: upper, note: note.trim(),
                // the bot that obtained it keeps it too, also after the mission (an entry for every bot stays one)
                bots: existing?.bots === null ? null : [...new Set([...(existing?.bots ?? []), botId])],
                missions: [...new Set([...(existing?.missions ?? []), m.id])], value,
                ...(url.trim() ? { url: url.trim() } : {}),
            }, teamMade ? { by: existing?.by ?? botId, source: existing?.source ?? '' } : undefined);
        } catch (e) {
            return { text: e instanceof VaultError ? vaultErrorText(e) : (e as Error).message, error: true };
        }
        appendEvent(m.id, { kind: 'event', by: botId, text: t(existing ? 'missions.ev.credentialReplaced' : 'missions.ev.credentialStored', { name: upper }) });
        console.log(`vault: ${upper} ${existing ? 'replaced' : 'stored'} by ${botId} for mission ${m.id}`);
        this.vaultChanged();
        this.sendMissions();
        return { text: `${existing ? 'Replaced' : 'Stored'} ${upper} in the vault for the team of "${m.name}": from the next turn on every team member has it as the environment variable ${upper}. Do not repeat the value anywhere.`
            + (teamMade && url.trim() ? ` Its website counts as an account of the mission: the team's browser steps there (signing in, settings, keys, limits) need no approval card; ordering and paying still do.` : '') };
    }
    private readonly missions = new MissionControl(this.missionHost);

    private sendMissions(cid?: string): void {
        this.careerNews();
        const now = new Date();
        this.send({ type: 'missions', missions: loadMissions().map((m) => withSchedule(m, config.machine, now)) }, cid);
    }

    private sendMissionDetail(id: string, cid: string): void {
        const m = findMission(id);
        if (!m) throw new Error(t('missions.notFound'));
        const { metrics, error } = m.machine === config.machine && m.folder ? readMetrics(m.folder) : { metrics: null };
        this.send({ type: 'mission_detail', id, events: readEvents(id, 300), metrics, ...(error ? { metricsError: error } : {}) }, cid);
    }

    /**
     * A task of a mission as a job between bots: into the assignee's main chat, where the user follows a bot's work
     * anyway (a busy main chat takes it into its queue), given by the supervisor from the mission's chat, so the
     * result comes back there like any job's (deliverFeedback) and on to the mission.
     */
    private delegateTask(m: Mission, title: string, bot: Bot, text: string): { jobId: string; chatId: string; send: () => void } | { error: string } {
        const supervisor = findBot(m.supervisor);
        if (!supervisor) return { error: t('bots.botNotFound') };
        const machine = responsibleMachine(bot, this.online);
        const chatId = bot.id;
        const id = randomUUID();
        const origin: JobOrigin = { id, machine: config.machine, botId: supervisor.id, chatId: m.chatId, chain: [supervisor.id], chats: [m.chatId] };
        const ts = new Date().toISOString();
        const stored: StoredJob = {
            id, from: origin, to: { machine: machine ?? bot.machine, botId: bot.id, chatId }, text: title.slice(0, 200), ts, state: 'queued',
            content: `${t('prompt.jobFromBot', { from: chatLabel(supervisor, m.chatId) })}\n\n${text}`, full: text,
        };
        return {
            jobId: id, chatId,
            send: () => {
                addJob(stored);
                this.entry(chatId, { id, role: 'user', text, ts, from: supervisor.id });
                if (machine) this.dispatchJob(stored);
                else this.sendJobs();
            },
        };
    }

    /**
     * mission_save: a new mission from the builder (its new bots made in the mission's folder, with portraits, in a
     * list folder of their own, allowed to reach each other) or the user's change of one. What the backend keeps
     * (status, spending, tasks, the log) is not taken from the frame; every change of a limit goes into the log.
     */
    private saveMission(input: MissionInput): Mission {
        const clean = cleanInput(input);
        const profile = cleanProfile(input.profile);
        const existing = input.id ? findMission(input.id) : undefined;
        if (input.id && !existing) throw new Error(t('missions.notFound'));
        if (existing && existing.machine !== config.machine) throw new Error(t('missions.otherMachine', { machine: existing.machine.toUpperCase() }));
        if (existing && TERMINAL.has(existing.status)) throw new Error(t('missions.over'));
        const draft = !existing || existing.status === 'draft';
        // before the folder is made: a team with new bots needs the right to create them
        if (input.team.some((x) => !x.botId && x.name.trim()) && !mayManageBots(this.accountId)) throw new Error(t('bots.notAllowed'));
        let folder = existing?.folder ?? '';
        if (draft) {
            const wanted = typedFolder(input.folder);
            if (!wanted) throw new Error(t('missions.folderMissing'));
            if (!fs.existsSync(wanted) && underAllowedRoot(path.resolve(wanted))) {
                fs.mkdirSync(wanted, { recursive: true });
                initRepository(wanted);
            }
            folder = checkFolder(wanted);
            const taken = folderTaken(folder, existing?.id);
            if (taken) throw new Error(t('missions.folderTaken', { name: taken.name }));
        }
        // The team: checked as a whole before anything is made
        const team = input.team.filter((x) => x.botId || x.name.trim()).slice(0, MAX_TEAM);
        if (!team.length) throw new Error(t('missions.teamMissing'));
        for (const x of team) {
            if (!x.botId) continue;
            const b = findBot(x.botId);
            if (!b) throw new Error(t('bots.botNotFound'));
            if (b.machine !== config.machine) throw new Error(t('missions.botElsewhere', { bot: b.name, machine: b.machine.toUpperCase() }));
        }
        const made: Bot[] = [];
        const members = team.map((x) => {
            if (x.botId) return { botId: x.botId, role: x.role.trim() || findBot(x.botId)!.role, supervisor: !!x.supervisor };
            const bot = this.makeTeamBot(folder, x);
            made.push(bot);
            return { botId: bot.id, role: bot.role, supervisor: !!x.supervisor };
        });
        const ids = [...new Set(members.map((x) => x.botId))];
        const supervisor = draft ? (members.find((x) => x.supervisor) ?? members[0]).botId : existing!.supervisor;
        if (!ids.includes(supervisor)) ids.unshift(supervisor);
        this.linkTeam(ids, made.map((b) => b.id));
        // Its own conversation of the supervisor for the cycles; a new one when a draft gets another supervisor
        let chatId = existing?.chatId ?? '';
        if (!existing || existing.supervisor !== supervisor) {
            chatId = createConversation(supervisor);
            renameConversation(chatId, clean.name);
        }
        let category = existing?.category;
        if (!existing && made.length) {
            category = saveCategory({ id: '', name: clean.name.slice(0, 40) }).id;
            for (const b of made) setCategory(b.id, category);
        }
        const now = new Date().toISOString();
        const milestones = input.milestones.filter((x) => x.title?.trim()).slice(0, 30).map((x) => {
            const old = x.id ? existing?.milestones.find((y) => y.id === x.id) : undefined;
            return { id: old?.id ?? newId(), title: x.title.trim().slice(0, 200), dueAt: x.dueAt?.slice(0, 10) || undefined, status: old?.status ?? 'open' as const, doneAt: old?.doneAt };
        });
        const mission: Mission = {
            ...clean, id: existing?.id ?? newId(), status: existing?.status ?? 'draft', progress: existing?.progress ?? 0,
            spent: existing?.spent ?? { costUsd: 0, turns: 0, day: '', turnsToday: 0 }, killSwitch: existing?.killSwitch ?? false,
            folder, machine: config.machine, supervisor, chatId, team: members.map(({ botId, role }) => ({ botId, role })).filter((x, i, l) => l.findIndex((y) => y.botId === x.botId) === i),
            milestones, tasks: existing?.tasks ?? [], approvals: existing?.approvals ?? [], results: existing?.results ?? [],
            loop: existing?.loop ?? { ticks: 0, errors: 0, pending: [] }, category, createdAt: existing?.createdAt ?? now, updatedAt: now,
        };
        // The registration profile: what the app sent, an older app keeps it; empty means none
        const kept = profile ?? existing?.profile;
        if (kept && Object.keys(kept).length) mission.profile = kept;
        // Off unless the user ticked it; an older app without the field keeps the choice
        const use = input.useProfile ?? existing?.useProfile;
        if (use) mission.useProfile = true;
        const purpose = (input.profilePurpose ?? existing?.profilePurpose ?? '').trim().slice(0, 1000);
        if (purpose) mission.profilePurpose = purpose;
        // Vault entries for the team: written onto the entries, the one place both the vault and this page edit; an older
        // app without the field keeps them, and what was attached here before moves onto the entries with this save
        const before = existing ? missionEntries(existing).flatMap(entryNames).sort() : [];
        const wanted = (input.vault ?? (existing ? missionEntries(existing).map((e) => e.id) : [])).filter((id) => vaultEntries().some((e) => e.id === id));
        delete mission.vault;
        addMission(mission);
        if (setMissionEntries(mission.id, wanted)) this.vaultChanged();
        writeGuardrails(mission);
        const changes = existing ? missionChanges(existing, mission) : [];
        const after = missionEntries(mission).flatMap(entryNames).sort();
        if (existing && before.join() !== after.join()) changes.push(`${t('missions.field.vault')}: ${before.join(', ') || '–'} → ${after.join(', ') || '–'}`);
        if (!existing) appendEvent(mission.id, { kind: 'status', by: 'user', text: t('missions.ev.created', { n: String(ids.length) }) });
        else if (changes.length) appendEvent(mission.id, { kind: 'user', by: 'user', text: t('missions.ev.changed'), data: changes.join('\n'), critical: changes.some((c) => c.startsWith('!')) });
        for (const b of made) this.botSaved(undefined, b);
        // The team's sessions start again with the mission tools after their turn
        this.missionHost.reloadBots(ids);
        this.sendBots();
        this.sendMissions();
        this.shareConfig();
        return mission;
    }

    /**
     * A new bot of a mission's team: in the mission's folder, at the level new bots get, with the automatic avatar (the
     * logo's agent in its own outfit; the set of drawn portraits is gone since 2026-12-10).
     */
    private makeTeamBot(folder: string, x: MissionTeamInput): Bot {
        if (!mayManageBots(this.accountId)) throw new Error(t('bots.notAllowed'));
        return saveBot({
            id: '', name: x.name.trim(), area: x.area?.trim() || undefined, role: x.role.trim(), tone: x.tone?.trim() ?? '', folder, model: 'default',
            avatar: '', approval: botApproval(), machine: config.machine, voice: x.voice,
        });
    }

    /**
     * The team may reach each other: a new member (`made`) reaches the team only, a member with a list of its own gets
     * the team added to it, and one that reaches everyone keeps that.
     */
    private linkTeam(ids: string[], made: string[]): void {
        const bots = loadBots();
        for (const b of bots) {
            if (!ids.includes(b.id)) continue;
            if (made.includes(b.id)) b.canMessage = ids.filter((id) => id !== b.id);
            else if (b.canMessage) {
                const wanted = [...new Set([...b.canMessage, ...ids.filter((id) => id !== b.id)])];
                if (wanted.length !== b.canMessage.length) Object.assign(b, { canMessage: wanted, updatedAt: new Date().toISOString() });
            }
        }
        saveBots(bots);
    }

    /**
     * mission_add_member: a bot the team adds for a need the work showed, made like the builder makes a team's bots and
     * put into the mission's list folder; the whole team's sessions start again with the new member among them.
     */
    private addTeamMember(m: Mission, x: MissionTeamInput): { botId: string; name: string } | { error: string } {
        const name = x.name.trim();
        if (loadBots().some((b) => b.name.toLowerCase() === name.toLowerCase())) return { error: `There is a bot "${name}" already; choose another name.` };
        let bot: Bot;
        try {
            bot = this.makeTeamBot(m.folder, x);
        } catch (e) {
            return { error: (e as Error).message };
        }
        if (m.category) setCategory(bot.id, m.category);
        const ids = [...new Set([m.supervisor, ...m.team.map((y) => y.botId), bot.id])];
        this.linkTeam(ids, [bot.id]);
        changeMission(m.id, (y) => { y.team = [...y.team, { botId: bot.id, role: bot.role }]; });
        this.botSaved(undefined, bot);
        this.missionHost.reloadBots(ids);
        this.sendBots();
        this.sendMissions();
        this.shareConfig();
        return { botId: bot.id, name: bot.name };
    }

    private deleteMission(id: string): void {
        const m = findMission(id);
        if (!m) throw new Error(t('missions.notFound'));
        if (m.machine !== config.machine) throw new Error(t('missions.otherMachine', { machine: m.machine.toUpperCase() }));
        if (!TERMINAL.has(m.status) && m.status !== 'draft') this.missions.control(id, 'cancel');
        deleteMission(id);
        if (setMissionEntries(id, [])) this.vaultChanged();
        this.missionHost.reloadBots([m.supervisor, ...m.team.map((x) => x.botId)]);
        this.sendMissions();
        this.shareConfig();
    }

    /**
     * The folder tree of a bot (webapp/js/files.js). An error goes back with the request's type, so the tree or the
     * file page shows it where it was asked. A change answers with the folder it happened in, to every browser, so
     * a second device with the tree open follows; a write too, for the new size.
     */
    private handleFiles(frame: Extract<ClientFrame, { type: 'files_list' | 'files_find' | 'file_read' | 'file_write' | 'file_create' | 'file_rename' | 'file_delete' | 'file_upload' }>, cid: string): void {
        try {
            const bot = this.botHere(frame.botId);
            if (!bot) throw new Error(t('bots.botNotFound'));
            const listed = (rel: string) => this.send({ type: 'files_listed', botId: bot.id, path: rel, ...listDir(bot, rel) });
            switch (frame.type) {
                case 'files_list':
                    this.send({ type: 'files_listed', botId: bot.id, path: frame.path, ...listDir(bot, frame.path) }, cid);
                    break;
                case 'files_find':
                    this.send({ type: 'files_found', botId: bot.id, text: frame.text, ...findFiles(bot, frame.text) }, cid);
                    break;
                case 'file_read':
                    this.send({ type: 'file_content', botId: bot.id, path: frame.path, ...readText(bot, frame.path) }, cid);
                    break;
                case 'file_write': {
                    const r = writeText(bot, frame.path, frame.text, frame.mtime, frame.force);
                    this.send({ type: 'file_written', botId: bot.id, path: frame.path, ...r }, cid);
                    if (r.ok) listed(parentOf(frame.path));
                    break;
                }
                case 'file_create':
                    listed(createEntry(bot, frame.path, frame.kind));
                    break;
                case 'file_rename':
                    listed(renameEntry(bot, frame.path, frame.name).parent);
                    break;
                case 'file_delete':
                    listed(deleteEntry(bot, frame.path));
                    break;
                case 'file_upload':
                    uploadFiles(bot, frame.path, frame.files, frame.overwrite);
                    listed(frame.path);
                    break;
            }
        } catch (e) {
            this.send({ type: 'error', request: frame.type, message: (e as Error).message }, cid);
        }
    }

    /**
     * The vault of a bot's folder, which is its .env (vault-folder.ts), for admins. A change goes to every browser and
     * restarts the sessions of the bots in that folder when they are idle: their environment is fixed per process.
     */
    private handleVaultFolder(frame: Extract<ClientFrame, { type: 'vault_folder' | 'vault_folder_save' | 'vault_folder_delete' }>, cid: string): void {
        try {
            if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
            const bot = findBot(frame.botId);
            if (!bot) throw new Error(t('bots.botNotFound'));
            if (frame.type === 'vault_folder') {
                this.sendVaultFolder(bot, cid);
                return;
            }
            const name = frame.name.trim();
            if (frame.type === 'vault_folder_delete') {
                if (deleteFolderVar(bot.folder, name)) console.log(`vault: ${name} removed from ${envFile(bot.folder)}`);
            } else {
                if (frame.value !== undefined) {
                    const old = readFolderVars(bot.folder).vars.find((v) => v.name === name);
                    const r = setFolderVar(bot.folder, name, frame.value);
                    const places = old?.secret && old.value !== frame.value && this.mayEnvSync() ? this.envSync.sameValue(old.value, bot.folder, name) : [];
                    if (places.length) {
                        const id = randomUUID();
                        this.envSame.clear();
                        this.envSame.set(id, { old: old!.value, value: frame.value, places });
                        this.send({ type: 'env_same', id, name, places }, cid);
                    }
                    console.log(`vault: ${name} set in ${envFile(bot.folder)}${r.created ? ' (file created)' : ''}${r.ignored ? ', .env added to the .gitignore' : ''}`);
                }
                if (frame.secret !== undefined) setFolderSecret(bot.folder, name, frame.secret);
            }
            this.folderEnvChanged(bot.folder);
        } catch (e) {
            const message = e instanceof FolderVaultError ? t(`vaultFolder.${e.code}`) : (e as Error).message;
            this.send({ type: 'error', request: frame.type, message }, cid);
        }
    }

    /**
     * vault_move: a credential from a bot folder's .env into the account's vault or back (wish of the user, 2026-12-15).
     * Into the vault: one entry of that variable for the bots of the folder, the line leaves the .env. Into the .env:
     * every field of the entry as a variable (secret as it was), then the entry is deleted. The value goes from file to
     * vault on this machine and never through the app. Written first, removed after, so a failure loses nothing.
     */
    private vaultMove(frame: Extract<ClientFrame, { type: 'vault_move' }>, cid: string): void {
        try {
            if (!this.mayVault()) throw new Error(t('vault.adminOnly'));
            const bot = findBot(frame.botId);
            if (!bot?.folder) throw new Error(t('bots.botNotFound'));
            if (frame.to === 'global') {
                const name = (frame.name ?? '').trim();
                const v = readFolderVars(bot.folder).vars.find((x) => x.name === name);
                if (!v) throw new Error(t('vaultMove.gone', { name }));
                if (v.reserved || nameProblem(name.toUpperCase())) throw new Error(t('vaultMove.reserved', { name }));
                const secret = v.secret;
                const bots = [...new Set(loadBots().filter((b) => b.folder && path.resolve(b.folder) === path.resolve(bot.folder)).map((b) => b.id))];
                const e = saveVaultEntry({ id: '', name: name.toUpperCase(), title: name.toUpperCase(), note: t('vaultMove.fromFolder', { folder: path.basename(bot.folder) }), bots,
                    fields: [{ id: '', label: '', name: name.toUpperCase(), secret, value: v.value }] });
                deleteFolderVar(bot.folder, name);
                console.log(`vault: ${name} moved from ${envFile(bot.folder)} into the vault (${e.id}, ${bots.length} bot(s))`);
            } else {
                const e = vaultEntries().find((x) => x.id === frame.entryId);
                if (!e || e.gate) throw new Error(t('vaultMove.gone', { name: frame.entryId ?? '' }));
                const fields = fieldsOf(e);
                // in a .env it would be a variable and lose its use
                if (fields.some((f) => isOtp(f.value))) throw new Error(t('vaultMove.otp', { name: e.title || e.name }));
                if (fields.some((f) => isRef(f.value))) throw new Error(t('vaultMove.ref', { name: e.title || e.name }));
                if (fields.some((f) => f.value === '')) throw new Error(t('vaultMove.missing', { name: e.title || e.name }));
                const there = new Set(readFolderVars(bot.folder).vars.map((x) => x.name));
                const clash = fields.find((f) => there.has(f.name));
                if (clash) throw new Error(t('vaultMove.taken', { name: clash.name }));
                for (const f of fields) {
                    setFolderVar(bot.folder, f.name, f.value);
                    setFolderSecret(bot.folder, f.name, f.secret);
                }
                deleteVaultEntry(e.id);
                console.log(`vault: ${e.title || e.name} moved from the vault into ${envFile(bot.folder)} (${fields.length} variable(s))`);
            }
            this.vaultChanged();
            this.folderEnvChanged(bot.folder);
        } catch (e) {
            const message = e instanceof FolderVaultError ? t(`vaultFolder.${e.code}`) : e instanceof VaultError ? vaultErrorText(e) : (e as Error).message;
            this.send({ type: 'error', request: frame.type, message }, cid);
        }
    }

    /** The vault of a bot's folder without the secret values. */
    private sendVaultFolder(bot: Bot, cid?: string): void {
        const { exists, vars } = readFolderVars(bot.folder);
        const template = fs.existsSync(path.join(bot.folder, '.env.tpl'));
        this.send({
            type: 'vault_folder', botId: bot.id, folder: bot.folder, exists, ...(template ? { template } : {}),
            vars: vars.map(({ value, reserved, ...v }) => ({ ...v, ...(v.secret ? {} : { value }), ...(reserved ? { reserved } : {}) })),
        }, cid);
    }

    /**
     * A folder's .env changed, here or outside: its bots' sessions start anew when idle, and every browser gets the
     * vault of the folder again (once per folder, by its first bot of this machine).
     */
    private folderEnvChanged(folder: string): void {
        this.envStamps.set(folder, envStamp(folder));
        for (const s of this.sessions.values()) if (s.bot.folder === folder) s.reload();
        const bot = loadBots().find((b) => b.folder === folder);
        if (bot && this.mayVault()) this.sendVaultFolder(bot);
    }

    /** The stamps of the .env of the folders with a session, to notice a change from outside (an editor, a pull). */
    private envStamps = new Map<string, string>();

    private checkFolderEnvs(): void {
        for (const folder of new Set([...this.sessions.values()].map((s) => s.bot.folder))) {
            const now = envStamp(folder);
            const before = this.envStamps.get(folder);
            this.envStamps.set(folder, now);
            if (before !== undefined && before !== now) {
                console.log(`vault: ${envFile(folder)} changed outside`);
                this.folderEnvChanged(folder);
            }
        }
    }

    /** The frames of Mission Control; an error goes back with the request's type, so the page shows it where it was asked. */
    private handleMission(frame: Extract<ClientFrame, { type: `mission${string}` }>, cid: string): void {
        const fail = (message: string) => this.send({ type: 'error', request: frame.type, message }, cid);
        try {
            switch (frame.type) {
                case 'missions':
                    this.sendMissions(cid);
                    break;
                case 'mission_open':
                    this.sendMissionDetail(frame.id, cid);
                    break;
                case 'mission_propose': {
                    const begin = Date.now();
                    propose(frame.text, frame.folder?.trim() ?? '').then(
                        (proposal) => {
                            console.log(`mission proposal: done after ${((Date.now() - begin) / 1000).toFixed(1)} s`);
                            // With an id to every page of the account: the asking one may have reloaded during the minute it takes
                            if (frame.id) this.send({ type: 'mission_proposal', proposal, id: frame.id });
                            else this.send({ type: 'mission_proposal', proposal }, cid);
                        },
                        (e: Error) => fail(e.message),
                    );
                    break;
                }
                case 'mission_save': {
                    const m = this.saveMission(frame.mission);
                    this.send({ type: 'mission_saved', id: m.id }, cid);
                    if (frame.start && m.status === 'draft') {
                        const error = this.missions.control(m.id, 'start');
                        if (error) fail(error);
                    }
                    break;
                }
                case 'mission_control': {
                    const error = this.missions.control(frame.id, frame.action);
                    if (error) fail(error);
                    break;
                }
                case 'mission_approval_reply': {
                    const error = this.missions.answer(frame.missionId, frame.id, frame.allow, frame.message ?? '');
                    if (error) fail(error);
                    break;
                }
                case 'mission_task_save': {
                    const error = this.missions.saveTask(frame.missionId, frame.task);
                    if (error) fail(error);
                    break;
                }
                case 'mission_delete':
                    this.deleteMission(frame.id);
                    break;
            }
        } catch (e) {
            fail(e instanceof Error ? e.message : String(e));
        }
    }

    /** Ends this account's sessions and timers; what the machine shares (voice, engine sign-ins) stops in index.ts. */
    /** Set while close() runs: turns ending now end because of the shutdown. */
    private closing = false;

    close(): void {
        this.closing = true;
        if (this.goOnTimer) clearTimeout(this.goOnTimer);
        this.missions.close();
        if (this.scheduler) clearInterval(this.scheduler);
        for (const timer of this.retries.values()) clearTimeout(timer);
        for (const i of this.intervals) clearInterval(i);
        this.offKeyFallback?.();
        this.offSignIns?.();
        this.offCodexSignIns?.();
        stopCodexHomeLogin(this.accountId);
        this.mcpServers.close();
        for (const f of this.folderServers.values()) f.servers.close();
        this.offFetched?.();
        this.offVoiceStatus?.();
        this.offVoiceDevice?.();
        for (const timer of [this.pushTimer, this.gitTimer, this.offTimer, this.pullTimer, this.missedTimer]) if (timer) clearTimeout(timer);
        for (const f of this.approvals.values()) f.settle({ behavior: 'deny', message: 'Backend is shutting down' }, t(f.approval.kind === 'question' ? 'approval.staysOpen' : 'approval.aborted'));
        for (const s of this.sessions.values()) s.close();
        for (const v of this.browserViews.values()) v.view.close();
        for (const stopWatching of this.browserTimers.values()) stopWatching();
        this.codexWatcher.stop();
        stopCodexSessions();
        for (const id of this.tasksWatch.keys()) this.unwatchTasks(id);
    }
}

/**
 * The Claude sessions of a list together with Codex's, newest first. Codex only when it is on for the machine; a
 * missing or broken Codex leaves the Claude list as it is.
 */
async function withCodex(claude: Promise<VscodeSession[]>, exclude: Set<string>, inFolder?: (cwd: string) => boolean): Promise<VscodeSession[]> {
    const codex = engineEnabled('codex')
        ? listCodexSessions(exclude, inFolder).catch((e: Error) => { console.log(`vscode: codex sessions: ${e.message}`); return [] as VscodeSession[]; })
        : Promise.resolve([] as VscodeSession[]);
    const [a, b] = await Promise.all([claude, codex]);
    return [...a, ...b].sort((x, y) => y.lastModified.localeCompare(x.lastModified)).slice(0, MAX_LIST);
}

/** A working folder belongs to the bot if it lies in its folder and not in one of another bot inside it. */
function inBotFolder(cwd: string, folder: string, otherBots: string[]): boolean {
    if (!isInside(cwd, folder)) return false;
    return !otherBots.some((b) => path.resolve(b) !== path.resolve(folder) && isInside(b, folder) && isInside(cwd, b));
}

// ------------------------------------------------------------------ Helpers

/**
 * A folder made for a mission starts as a git repository of its own, so the team's work has a history from the first
 * commit on. Not inside a repository that tracks the place (a mission as part of a project), but yes where an
 * enclosing repository ignores it (a workspace folder with one repository per subfolder). Without git: nothing.
 */
function initRepository(folder: string): void {
    const git = (args: string[], cwd: string) => spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, timeout: 15_000 });
    try {
        if (git(['--version'], folder).status !== 0) return;
        const top = git(['rev-parse', '--show-toplevel'], folder);
        if (top.status === 0 && top.stdout.trim()) {
            if (path.resolve(top.stdout.trim()) === path.resolve(folder)) return;
            // an enclosing repository: only when it ignores the folder is a repository of its own the right thing
            if (git(['check-ignore', '-q', folder], path.dirname(folder)).status !== 0) return;
        }
        if (git(['init', '-q'], folder).status === 0) console.log(`missions: git repository started in ${folder}`);
    } catch {
        // git missing or refusing: the team can still start one
    }
}

/**
 * What the user changed of a mission, one line each for its log; lines about limits (autonomy, budget, rules,
 * guardrails) start with "!" and mark the event as critical, since they decide what the team may do.
 */
export function missionChanges(before: Mission, after: Mission): string[] {
    const out: string[] = [];
    const show = (v: unknown) => (v === undefined || v === '' ? '–' : typeof v === 'object' ? JSON.stringify(v) : String(v));
    const field = (key: keyof Mission, label: string, limit = false) => {
        if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) out.push(`${limit ? '!' : ''}${label}: ${show(before[key])} → ${show(after[key])}`);
    };
    field('autonomy', t('missions.field.autonomy'), true);
    field('budget', t('missions.field.budget'), true);
    field('approvalRules', t('missions.field.rules'), true);
    field('guardrails', t('missions.field.guardrails'), true);
    field('profile', t('missions.field.profile'));
    field('useProfile', t('missions.field.useProfile'), true);
    field('profilePurpose', t('missions.field.profilePurpose'));
    field('cadence', t('missions.field.cadence'));
    field('goal', t('missions.field.goal'));
    field('successCriteria', t('missions.field.success'));
    field('abortCriteria', t('missions.field.abort'));
    field('name', t('missions.field.name'));
    field('priority', t('missions.field.priority'));
    field('dueAt', t('missions.field.due'));
    if (JSON.stringify(before.team.map((x) => x.botId)) !== JSON.stringify(after.team.map((x) => x.botId))) {
        out.push(`${t('missions.field.team')}: ${before.team.map((x) => x.botId).join(', ')} → ${after.team.map((x) => x.botId).join(', ')}`);
    }
    return out;
}

/** Bots or people addressed with @ (id or name, case-insensitive); @all (and the German @alle) hits everyone, unless `all` is off. */
export function mentioned<T extends { id: string; name: string }>(text: string, candidates: T[], all = true): T[] {
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
    const hits = new Set<string>();
    for (const m of text.matchAll(/@([\p{L}\p{N}_-]+)/gu)) {
        const n = norm(m[1]);
        if (all && (n === 'all' || n === 'alle')) candidates.forEach((b) => hits.add(b.id));
        const b = candidates.find((k) => norm(k.id) === n || norm(k.name) === n);
        if (b) hits.add(b.id);
    }
    return candidates.filter((b) => hits.has(b.id));
}

/** Note for Claude when the user replies to an earlier message (quote from the ⋯ menu). */
export function quoteContext(q: Quote | undefined): string {
    if (!q) return '';
    const who = q.from === 'me' ? t('prompt.quoteOfUser') : t('prompt.quoteOfBot', { name: findBot(q.from)?.name ?? q.from });
    // A forward is the content itself: whole, with its line breaks (code, lists), and the user's words after it
    if (q.forwarded) {
        // Where it came from, so the bot can read what was said around it with read_history
        const where = q.originChat ? `\n${t('prompt.forwardedRead', { chat: q.originChat, id: q.id })}` : '';
        return `${t(q.origin ? 'prompt.forwardedFrom' : 'prompt.forwarded', { who, origin: q.origin ?? '' })}\n"""\n${q.text.trim()}\n"""${where}\n\n`;
    }
    return `${t('prompt.quote', { who, text: q.text.replace(/\s+/g, ' ').trim() })}\n\n`;
}

/** The quote as it is stored with a message: only known fields, the text cut to what a reply or a forward keeps. */
export function storedQuote(q: Quote | undefined): Quote | undefined {
    if (!q?.id) return undefined;
    const forwarded = q.forwarded === true;
    return {
        id: String(q.id), from: String(q.from || 'me'), text: String(q.text || '').slice(0, forwarded ? FORWARD_TEXT_MAX : QUOTE_TEXT_MAX),
        ...(forwarded ? { forwarded: true } : {}), ...(forwarded && q.origin ? { origin: String(q.origin).slice(0, 120) } : {}),
        ...(forwarded && q.originChat ? { originChat: String(q.originChat).slice(0, 200) } : {}),
    };
}

/** Title of a conversation from its first message: first line, cut at a word boundary. */
export function titleFrom(text: string): string {
    const line = text.replace(/^🎤[^\n]*\n/, '').split('\n').find((z) => z.trim())?.trim() ?? '';
    // short like the keywords that replace it (wish of the user, 2026-11-30)
    if (line.length <= 30) return line;
    const short = line.slice(0, 30);
    const word = short.lastIndexOf(' ');
    return (word > 15 ? short.slice(0, word) : short).replace(/[\s,.;:–-]+$/, '') + ' …';
}

/** Note for single chats: bots mentioned with @ are the suggested helpers for message_bot. */
export function delegationContext(mentionedBots: Bot[]): string {
    if (mentionedBots.length === 0) return '';
    const list = mentionedBots.map((b) => `@${b.id} (${b.name}${roleLine(b) ? `, ${roleLine(b)}` : ''})`).join(', ');
    return `${t(mentionedBots.length === 1 ? 'prompt.delegationOne' : 'prompt.delegationMany', { list })}\n\n`;
}

/** Note for single chats: the people mentioned with @, so the bot does not take them for bots. */
export function peopleContext(people: { id: string; name: string }[]): string {
    return people.length ? `${t('prompt.mentionedPeople', { list: people.map((p) => `${p.name} (${p.id})`).join(', ') })}\n\n` : '';
}

/** Folder of a VS Code session: the bot's or a subfolder of it (from the session list). */
/** An entry of context.json: the tokens alone, or with the context window once an engine reported it. */
type ContextEntry = number | { tokens: number; max: number };

function contextOf(e: ContextEntry | undefined): { tokens: number; max?: number } {
    return typeof e === 'number' ? { tokens: e } : { tokens: e?.tokens ?? 0, max: e?.max };
}

/** For the bots frame: `context` stays numbers for web apps from before `contextMax`. */
export function contextFrames(): { context: Record<string, number>; contextMax: Record<string, number> } {
    const all = Object.entries(readJson<Record<string, ContextEntry>>('context.json', {})).map(([k, e]) => [k, contextOf(e)] as const);
    return {
        context: Object.fromEntries(all.map(([k, c]) => [k, c.tokens])),
        contextMax: Object.fromEntries(all.filter(([, c]) => c.max).map(([k, c]) => [k, c.max as number])),
    };
}

function sessionFolderOf(bot: Bot, folder?: string): string {
    if (!folder) return bot.folder;
    if (!isUnder(folder, bot.folder)) throw new Error(t('errors.notInBotFolder', { folder, bot: bot.name }));
    return folder;
}

/** Is a session working right now (job, queue, background task)? */
/** A browser view without input or acknowledged picture for this long ends; the app left without saying so. */
const BROWSER_VIEW_IDLE_MS = 10 * 60_000;
/** A bot's browser nobody shows and no working session needs ends after this long. */
const BROWSER_IDLE_MS = 15 * 60_000;
/** Every manager hears when a bot's tool asks for its browser; each keeps its own account's alive. */
const browserUses: ((profile: string) => void)[] = [];
/** Per account: what its manager answers at a bot's browser address (startBrowsers). */
const browserAnswers = new Map<string, {
    version: (secret: string, named: string) => Promise<{ webSocketDebuggerUrl: string } | null>;
    socket: (key: string, named: string) => Promise<{ browserUrl: string; profile: string; owner: string; trusted: boolean } | null>;
}>();

/** The folder of the profile the bots of a machine share (MachineSettings.botBrowserShared); no bot's id starts with "@". */
const SHARED_BROWSER = '@shared';
const sharedProfile = (profile: string) => path.basename(profile) === SHARED_BROWSER;
/** The profile a bot's browser runs on, from the profile of its own (`named`): the shared one next to it, unless the bot keeps its own. */
const profileFor = (named: string, bot: Pick<Bot, 'ownBrowser'> | undefined) => (machineSettings().botBrowserShared && !bot?.ownBrowser ? path.join(path.dirname(named), SHARED_BROWSER) : named);
/** Tells the filter of a shared browser (browser-tabs.ts) the backend's own connections from a bot's tool. */
const BROWSER_KEY = randomBytes(16).toString('hex');

/**
 * A bot's browser: as a window in the user's session through the desktop app where the backend has no desktop;
 * without a window where the machine settings ask for it (#120) or there is no display.
 */
function startBrowser(profile: string, exe: string) {
    const headless = needsHeadless() || machineSettings().botBrowserHidden;
    const started = startBotBrowser(profile, { exe, headless, launch: launchOnDesktop, desktop: hasDesktop });
    // Linux with a DISPLAY that does not work (a dead Xvfb in a container, #118): without a window it still starts
    if (headless || process.platform !== 'linux') return started;
    return started.catch((e: Error) => {
        console.log(`browser: ${path.basename(profile)}: no window (${e.message}), starting it headless`);
        return startBotBrowser(profile, { exe, headless: true });
    });
}

function working(s: BotSession): boolean {
    return s.state === 'thinking' || s.state === 'waiting' || Boolean(s.currentTurn) || s.waiting() > 0 || s.backgroundTasks.length > 0;
}

function groupContext(g: Group, members: Bot[], from: string): string {
    const list = members.map((b) => `@${b.id} (${b.name}${roleLine(b) ? `, ${roleLine(b)}` : ''})`).join(', ');
    return `${t('prompt.group', { name: g.name, list, from })}\n\n`;
}

/** The texts that are there, as one field; no field without any. */
function mapped<K extends string>(name: K, parts: unknown[]): { [k in K]?: string } {
    const text = parts.filter((x): x is string => typeof x === 'string' && !!x.trim()).join('\n\n');
    return (text ? { [name]: text } : {}) as { [k in K]?: string };
}

/** The choices a push can carry: one question with a single choice, answered with a tap on it. */
function pushAnswers(a: Approval): PushMessage['answers'] {
    const [q, more] = a.questions ?? [];
    if (!q || more || q.multiSelect || q.options.length < 2 || q.options.length > 4) return undefined;
    return { id: a.id, labels: q.options.map((o) => o.label) };
}

function questionsFrom(input: Record<string, unknown>): Question[] {
    const raw = Array.isArray(input.questions) ? (input.questions as Record<string, unknown>[]) : [];
    return raw.map((q) => ({
        question: String(q.question ?? ''),
        header: String(q.header ?? ''),
        multiSelect: q.multiSelect === true,
        options: (Array.isArray(q.options) ? (q.options as Record<string, unknown>[]) : [])
            .map((o) => ({ label: String(o.label ?? ''), description: String(o.description ?? ''), ...(typeof o.preview === 'string' && o.preview.trim() ? { preview: redact(o.preview) } : {}) })),
        ...mapped('context', [q.context]), ...mapped('info', [q.info]), ...(typeof q.recommended === 'string' ? { recommended: q.recommended } : {}),
    }));
}

/** A result that is only an error (a job that could not run, or was cut off). */
function failed(error: string): TurnResultData {
    return { text: '', tools: [], attachments: [], durationMs: 0, costUsd: 0, error };
}

/**
 * A bot's chat as another bot reads it in a job or a result: its main chat, one of its conversations or a group, so
 * the reader knows exactly which chat gave the job or answered it.
 */
function chatLabel(bot: Bot, chatId: string): string {
    const c = isConversation(chatId) ? findConversation(chatId) : undefined;
    if (c && c.bot.id === bot.id) return t('prompt.chatConversation', { name: bot.name, title: c.title, id: chatId });
    const g = isGroup(chatId) ? findGroup(chatId.slice(2)) : undefined;
    if (g) return t('prompt.chatGroup', { name: bot.name, group: g.name, id: chatId });
    return t('prompt.chatMain', { name: bot.name, id: bot.id });
}

/** The first line of a job, as the quote above its result. */
function firstLine(text: string): string {
    return (text.trim().split('\n')[0] ?? '').trim().slice(0, QUOTE_TEXT_MAX);
}

/** Whole minutes since `ts`, at least 1, for "answered after … min". */
function minutesSince(ts: string): number {
    return Math.max(1, Math.round((Date.now() - Date.parse(ts)) / 60_000));
}

function plain(text: string): string {
    return text.replace(/```[\s\S]*?```/g, ' [Code] ').replace(/[`*_#>|]+/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * The files of a person chat message's attachments for a machine of the other account, which cannot fetch them from
 * here: base64, together at most 20 MB (the relay passes 64 MB); what does not fit stays a reference.
 */
function filesOf(entry: HistoryEntry): { files?: Record<string, string> } {
    const files: Record<string, string> = {};
    let total = 0;
    for (const a of entry.attachments ?? []) {
        if (a.machine && a.machine !== config.machine) continue;
        try {
            const data = fs.readFileSync(a.path);
            if (total + data.length > 20 * 1024 * 1024) continue;
            total += data.length;
            files[a.path] = data.toString('base64');
        } catch {
            // gone meanwhile: the other side sees the attachment without its file
        }
    }
    return Object.keys(files).length ? { files } : {};
}

/** Messages as lines for a prompt: who and what, each shortened; the newest last. */
function transcript(entries: HistoryEntry[]): string {
    return entries.filter((e) => (e.role === 'user' || e.role === 'assistant') && e.text?.trim())
        .map((e) => `${e.role === 'assistant' ? 'You' : e.from === 'me' ? 'User' : e.from}: ${e.text.trim().replace(/\s+/g, ' ').slice(0, 600)}`)
        .join('\n');
}
