/* OpenFolk web app: connection to the relay and handling of incoming frames. */
import { hookVaultDone } from './hook-vault.js';
import { t, tn } from './i18n.js';
import { receivePackageExported, receivePackageInstalled, receiveCatalog, receivePackagePreviewed, receivePackageTelemetry, receivePackageUpdated } from './packages.js';
import { saveAnswered } from './field-saved.js';
import { COLLAPSED_KEY, DEVICE_KEY, SIGNED_OUT_KEY, TOKEN_KEY, el, peopleWithPictures, state, storage, toast } from './core.js';
import { activePane, canDockInfo, canSplit, paneFor, panes, rememberedChat, rememberedChats, visibleChats } from './panes.js';
import { askForKey, askHistory, askOlderHistory, historyArrived, bot, botIdOf, decrypt, e2e, fillKeptPictures, gathererOf, group, imageOriginal, isGroup, isPerson, isRemotePerson, mergeStates, plain, send, senderName, upper } from './e2e.js';
import { jumpToEntry, listTap, renderChatList, renderSearchResult, scheduleChatList, renderPlanMeter, renderUsage, setSearchMarks, usageRefreshDone } from './list.js';
import { cachedLast, saveListCache } from './list-cache.js';
import { presentable, presenting } from './presentation.js';
import { BRIEFLY_GONE_MS, closeChat, splitChat, conversationCreated, keepNewChats, loadingBar, openChat, renderChatHeader, renderHeaders, updateSendAllowed } from './chat.js';
import { BACKEND_GONE_MS, refreshMachinesPage, renderMachines, scheduleWakePoll } from './machines.js';
import { renderExtension, vaultLoginDone } from './extension.js';
import { renderPersonSide } from './person-side.js';
import { syncSide } from './side.js';
import { contactListed, contactOf, contactRequests, contactsArrived, remoteChatIds } from './contacts.js';
import { receiveAsk } from './person-ask.js';
import { noteAskMove, noteAskTools } from './ask-tools.js';
import { answerFromPush } from './push-answer.js';
import { assistantAsks, assistantDecided, receiveAssistants, takeAssistantLink } from './assistants.js';
import { federationArrived, renderRelayChats } from './relay-chats.js';
import { topNotice } from './top-notice.js';
import { autoMarkOpen, historyUnchanged, markSeen, receiveCommands, noteIncoming, receiveRewindResult, receiveSeen, renderEntry, renderHistory, renderPinned, reportFailed, reportSent, scroll, setDelivery, setLike, setRead, setTranscript } from './chat-features.js';
import { receiveContextDetail } from './context-detail.js';
import { takeSignIns } from './claude-signins.js';
import { accountFoldersFailed, takeAccountFolders } from './account-folders.js';
import { takeCodexSignIns } from './codex-signins.js';
import { takeMcpServers } from './mcp-servers.js';
import { receiveSkillOffers } from './skill-offers.js';
import { showLiveChecklist } from './checklist.js';
import { approvalsToBottom, attachmentBar, composerButtons, dropStaleLive, expireApprovalCard, finishLiveText, getLive, isQueued, dropPauseHint, offerPauseHint, liveWrap, receiveToolOutput, renderApprovals, renderJobs, renderLiveText, renderQueue, setDeleted, setDiscarded, setMoved, setSuggestion, showEvent, toolRow } from './queue.js';
import { dictationDone, dictationRefused, imageRequested, playback, rec, removeVoicePending, startPlayback } from './voice.js';
import { mediaArrived } from './media.js';
import { fileDone, filePart } from './download-progress.js';
import { bundled, connectionVia, desktopMachine, needsRelayAddress, relayAddress, saveFile, socketUrl } from './platform.js';
import { answerFolderAsk, closeDialog, contextShare, gitAllResume, gitError, listContextLevel, modelRefused, receiveDuplicated, receiveGitBranch, receiveGitChanges, receiveGitCommit, receiveGitShow, receiveGitStatus, keepArchiving, renderGitTotal, renderInfoChat } from './menus.js';
import { previewCame, receiveChatsSessions } from './chats.js';
import { importError, knowledgeError, receiveImported, receiveKnowledge } from './knowledge.js';
import { receiveVscodeHistory, receiveVscodeSessions, vs, vscodeError, vscodeReconnected, vscodeShown } from './vscode.js';
import {
    continueMove, fillInfo, folderRequestUnknown, moveRequestFailed, openInfo, pickerFailed, receiveCloned, receiveFolderChecked, receiveFolderCreated, receiveFolderListed, receiveFolderProposed, receiveFolderReposListed, receiveMoved, refreshInfo, rulesError,
    receiveSuggestion, refreshRoutineEditor, renderRoutines, suggestButton, browserToolsMissing, documentsMissing,
    refreshBotSettings, chatMoveFailed, receiveChatMoved,
} from './editors.js';
import { groupAvatarPending, receiveGroupAvatar } from './group-members.js';
import { checkPush, renderPushSettings } from './push.js';
import { focusMethod, renderMethods, takeDesktopPassword } from './login-method.js';
import { presenceToNewMachines, presenceUnknown } from './activity.js';
import {
    autologonReported, machineJoinError, settingsSaveFailed, settingsSaved, receiveMachineTokens, receiveSettings, renderDevices, renderMachineJoin, refreshAgentLines, renderAbout, renderPairLink, renderSettings, renderTotp,
    renderTotpSetup, showNotesAfterUpdate, totpError,
} from './settings.js';
import { accountError, cardChangeFailed, dropCurrentAccount, newAccountFailed, receiveAccountCreated, receiveInvite, rememberAccount, renderAccountList, renderAccounts, renderChooser } from './accounts.js';
import { receiveSetupLink, receiveSetups, setRelayMachines } from './setups.js';
import { receivePasswordManagerItems, receivePasswordManagers } from './password-managers.js';
import { envSyncError, receiveEnvSame, receiveEnvSync } from './env-sync.js';
import { receiveVaultHistory, receiveVaultKey, vaultHistoryError, vaultKeyError } from './vault-care.js';
import { receiveVault, receiveVaultFolder, renderVault, vaultError, vaultFolderError } from './vault.js';
import { receiveUsage, weekReport } from './usage.js';
import { receiveAskMoved, receiveNotifications, receivePersonAsks, receiveTaskDetail, receiveTaskWork, receiveTasks, receiveTasksArchive, receiveTodos, renderTodos } from './todos.js';
import { receiveTodoAnswers, receiveTodoGone } from './todo-items.js';
import { dropDraft } from './ask-card.js';
import { dropNote } from './approval-card.js';
import { receiveHosting, renderHosting } from './hosting.js';
import { connectOthers } from './others.js';
import { signInTerminalAnswer } from './welcome.js';
import { claudeTerminalFrame } from './claude-terminal.js';
import { receiveWorkshop, receiveWorkshopStaged } from './workshop.js';
import { receiveMarket, receiveMarketCheckout, receiveMarketRedeemed, receiveMarketStaged } from './market-live.js';
import { announceMove, relayClaimed, relayClaimFailed } from './relay-claim.js';
import { bookedRelayClaimed, relayLeaveFailed, relayLeft, relayOrderFailed, relayOrderState } from './relay-order.js';
import { approvalError, approvalLink, approvalWaiting, receivePairApproved, receivePairRequest, startApproval, startQrLogin, stopQrLogin } from './qr-login.js';
import { answerDone, speechAudio } from './read-aloud.js';
import { alertDialog } from './dialogs.js';
import { talkAnswer, talkDelta, talkError, talkHeard, talkInterim, talkStarted } from './talk.js';
import { talkAnswerSdp, talkRefused } from './talk-realtime.js';
import { celebrateFromNow, receiveCareerNews } from './celebrate.js';
import { askCareersOf, careersFromNow, receiveCareers } from './career.js';
import { receiveRecap } from './recap.js';
import { missionError, missionSaved, receiveMissionDetail, receiveMissions, receiveProposal, refreshMissionsPage } from './missions.js';
import { receiveJobStats, refreshJobLines, refreshTeamMap } from './team-map.js';
import { refreshRoutinePlan } from './routine-plan.js';
import { refused, resendWaiting, stored } from './outbox.js';
import { checkAnswers, forget } from './answers.js';
import { filesAfterTurn, filesBotsChanged, fileForShare, filesError, receiveFileContent, receiveFilesFound, receiveFilesListed, receiveFileWritten } from './files.js';
import { terminalDone, terminalError, terminalOutput } from './terminal.js';
import { browserChooser, browserClosed, browserCopied, browserCursor, browserDownload, browserFields, browserFocus, browserLoginDone, browserError, browserFileFailed, browserFileOpened, browserFrame, browserOnline, browserShowFailed, browserShown, browserState } from './browser-view.js';
import { dashboardFailed, dashboardLink } from './dashboard.js';

// ================================================================ Connection

// Whether the relay wants the code from the authenticator app: from its /health, or from a refused sign-in (relays
// from before /health said so)
let totpActive = false;

/**
 * Asks the relay at the address in the form whether it wants a code, and shows the field accordingly. `other`: the
 * app's address changed, what the previous relay said no longer counts.
 */
export async function checkTotp(other = false) {
    if (other) totpActive = false;
    el.loginTotpField.hidden = !totpActive;
    let base;
    try {
        base = new URL('/health', bundled ? el.loginRelay.value.trim() : location.origin);
    } catch {
        return;
    }
    try {
        const health = await (await fetch(base, { cache: 'no-store' })).json();
        if (health && health.totp) totpActive = true;
    } catch { /* no answer: the field appears if the relay asks for a code */ }
    el.loginTotpField.hidden = !totpActive;
}

export function showLogin(message, code = '') {
    // Signed in out of sight by the desktop app: a refusal goes back to its setup page, a question (a TOTP code) to
    // the user in the window
    if (message && desktopMachine) desktopMachine.needed(message, code);
    el.login.hidden = false;
    el.loginError.textContent = message || '';
    el.loginError.hidden = !message;
    // The apps bring the web app along and need the relay's address; the browser's page is served by the relay, so
    // there the field only shows where this page comes from
    el.loginIntro.textContent = '';
    const relayLabel = /** @type {HTMLElement} */ (el.loginRelay.previousElementSibling);
    relayLabel.dataset.i18n = bundled ? 'login.relay' : 'login.server';
    relayLabel.textContent = t(relayLabel.dataset.i18n);
    el.loginRelay.readOnly = !bundled;
    el.loginRelay.tabIndex = bundled ? 0 : -1;
    if (!bundled || !el.loginRelay.value) el.loginRelay.value = relayAddress();
    renderMethods();
    focusMethod();
    void takeDesktopPassword();
    void checkTotp();
    // A scanned QR code of a new device: this one has to be signed in before it can approve it
    if (!message && approvalWaiting()) {
        el.loginError.textContent = t('qr.signInFirst');
        el.loginError.hidden = false;
    }
    void startQrLogin();
    renderChooser();
}

/**
 * Asked once per page, and once more after the end-to-end key came in later (typed in, so the app knows it now): the
 * desktop app sets up the computer it runs on (wish of the user, 2026-12-04: a desktop app is always a machine too).
 * '' not yet, 'nokey' asked without the key, 'key' asked with it.
 */
let machineAsked = '';
let machineAsking = false;

/**
 * The desktop app signed in at a relay and this computer runs no backend there yet: ask the relay for this computer's
 * invitation ("machine_own"), which the app redeems in its step "Set up this computer". Only when the backend can get
 * the right end-to-end key: the app knows it, or nothing here is encrypted yet (no key, no machine awake).
 */
function offerOwnMachine() {
    if (!desktopMachine || machineAsked === 'key' || machineAsking) return;
    const again = machineAsked === 'nokey';
    machineAsking = true;
    // The machines awake and a first encrypted frame arrive right after the sign-in
    setTimeout(async () => {
        const { wanted, key } = await desktopMachine.wanted(relayAddress());
        machineAsking = false;
        // a second time only with the key, which the first time lacked
        if (again && !key) return;
        machineAsked = key ? 'key' : 'nokey';
        const fresh = !e2e.key && !e2e.seenActive && state.online.length === 0;
        if (wanted && state.signedIn && (key || fresh)) send({ type: 'machine_own' });
        else desktopMachine.none();
    }, 1500);
}

/** Sign-in: a pairing link once, otherwise the device key, otherwise once the password (from the form or stored). */
export function credentials() {
    // One-time token of a pairing link: signs this device in without the password; on a device already signed in
    // it adds the account of the link, the one so far stays in the list (accounts.js)
    if (state.pairToken) return { type: 'auth', pair: state.pairToken, name: state.loginName || undefined };
    const device = storage.get(DEVICE_KEY);
    // While another account is being added, the current one's key waits; signed out, every key waits (accounts.js)
    if (device && !state.stashedDevice && !storage.get(SIGNED_OUT_KEY)) return { type: 'auth', device };
    const v = state.loginAttempt;
    if (v) return { type: 'auth', token: v.token, totp: v.totp || undefined, name: v.name || undefined, account: v.account || undefined };
    const old = storage.get(TOKEN_KEY);
    if (old && !storage.get(SIGNED_OUT_KEY)) return { type: 'auth', token: old };
    return null;
}

/** Texts the relay or a backend produce with a MessageCode, in the user's language; otherwise their English message. */
const MESSAGE_CODES = {
    device_logged_out: 'code.deviceLoggedOut',
    pairing_invalid: 'code.pairingInvalid',
    too_many_attempts: 'code.tooManyAttempts',
    totp_required: 'code.totpRequired',
    totp_wrong_code: 'code.totpWrongCode',
    wake_not_configured: 'code.wakeNotConfigured',
    unknown_machine: 'code.unknownMachine',
    machine_not_connected: 'code.machineNotConnected',
    no_machine_connected: 'code.noMachineConnected',
    machine_outdated: 'code.machineOutdated',
    not_allowed: 'code.notAllowed',
    account_name_taken: 'code.accountNameTaken',
    account_handle_taken: 'code.accountHandleTaken',
};

function messageText(f) {
    if (f.code === 'wrong_password') return t(f.totp ? 'code.wrongPasswordOrCode' : 'code.wrongPassword');
    const key = MESSAGE_CODES[f.code];
    return key ? t(key, { machine: upper(f.machine || '') }) : f.message || '';
}

// Only one connection may live: two in parallel (back from the background during a planned retry,
// new sign-in) show every message twice and mix streamed text.
let retryTimer = null;

/**
 * How long the list may say "Loading chats …" without the relay's machine list before it says that there is no
 * connection (Google Play rejected the app on 2026-12-21: a reviewer saw only the loading bar and took it for frozen).
 */
export const OFFLINE_GRACE_MS = 12_000;
let stuckTimer = null;

/**
 * True once the relay's machine list has been missing for OFFLINE_GRACE_MS (no connection, or no answer after the
 * sign-in); until then it renders the list once more when the time is up. Not while the sign-in page is up.
 */
export function connectionStuck() {
    if (state.offlineSince === null || state.rejected || !el.login.hidden) return false;
    const left = state.offlineSince + OFFLINE_GRACE_MS - Date.now();
    if (left <= 0) return true;
    stuckTimer ??= setTimeout(() => { stuckTimer = null; renderChatList(); }, left + 50);
    return false;
}

/** "Connect again" in the list: at once, and the next tries from a short wait again. */
export function reconnectNow() {
    state.retryDelay = 1000;
    state.offlineSince = Date.now();
    connect();
    // after the tap: while a tap on the list runs, the list holds its drawing (listTap)
    setTimeout(renderChatList, 0);
}

export function connect() {
    clearTimeout(retryTimer);
    retryTimer = null;
    const auth = credentials();
    if (!auth || needsRelayAddress()) {
        showLogin();
        return;
    }
    state.rejected = false;
    const old = state.ws;
    state.ws = null;
    if (old && old.readyState <= WebSocket.OPEN) old.close();
    const ws = new WebSocket(socketUrl('/ws/client'));
    state.ws = ws;
    let inbox = Promise.resolve();
    ws.onopen = () => {
        celebrateFromNow();
        careersFromNow();
        ws.send(JSON.stringify(auth));
    };
    ws.onmessage = (ev) => {
        if (state.ws !== ws) return;
        state.lastReceived = Date.now();
        let frame;
        try { frame = JSON.parse(ev.data); } catch { return; }
        // one after the other, because decrypting is asynchronous and the order matters
        inbox = inbox.then(() => handleIncoming(frame)).catch((e) => console.warn('Receive:', e));
    };
    ws.onclose = (ev) => {
        if (state.ws !== ws) return;
        state.ws = null;
        state.signedIn = false;
        state.onlineKnown = false;
        state.offlineSince ??= Date.now();
        renderHeaders();
        // the list says so after a while instead of loading for good (connectionStuck)
        if (!allChats().length) renderChatList();
        setAgentStatus(false, t('status.disconnected'));
        if (ev.code === 4004) {
            if (dropCurrentAccount()) return;
            showLogin(t('login.loggedOut'));
            return;
        }
        if (state.rejected || !credentials()) return;
        // 1012: the relay restarts (deploy); the new container is there in a moment
        if (ev.code === 1012) {
            state.retryDelay = 1000;
            setAgentStatus(false, t('status.relayRestarting'));
        }
        retryTimer = setTimeout(connect, state.retryDelay);
        state.retryDelay = Math.min(state.retryDelay * 2, 15000);
    };
}

/**
 * After a longer pause (phone locked, laptop asleep) the browser often still thinks the connection is open,
 * although the relay dropped it long ago; then nothing would arrive. If a ping gets no answer, reconnect.
 */
const ALIVE_TIMEOUT_MS = 6000;
export function checkConnection() {
    const ws = state.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN || !state.signedIn) return;
    const since = Date.now();
    // the relay answers wake_status itself, the backends answer ping; any answer counts
    send({ type: 'wake_status' });
    send({ type: 'ping' });
    setTimeout(() => {
        if (state.ws !== ws || (state.lastReceived || 0) >= since) return;
        console.warn('Connection does not answer, reconnecting');
        connect();
    }, ALIVE_TIMEOUT_MS);
}

/**
 * Frames that arrive unencrypted even with end-to-end encryption: the relay's own (RelayFrame) and errors. pair_wait and
 * pair_first are RelayFrames too, but they only reach the sign-in page (qr-login.js), which has its own socket.
 */
const PLAIN_TYPES = new Set(['agents', 'auth', 'devices', 'accounts', 'account_created', 'account_invite', 'pair_request', 'pair_approved', 'machine_status', 'wake_result', 'machine_tokens', 'machine_own', 'totp', 'totp_setup', 'federation', 'error']);
let plainWarned = false;

async function handleIncoming(f) {
    if (f.type === 'e2e') {
        e2e.seenActive = true;
        if (!e2e.key) {
            askForKey();
            return;
        }
        let inner;
        try {
            inner = await decrypt(f);
        } catch {
            askForKey(t('e2e.keyMismatch'));
            return;
        }
        if (!inner) return;
        if (f.machine) inner.machine = f.machine;
        receive(inner);
        saveAnswered(inner);
        return;
    }
    if (f.type === 'e2e_required') {
        e2e.seenActive = true;
        askForKey(e2e.key ? t('e2e.keyMismatch') : '');
        return;
    }
    // With a key, backend frames only count when encrypted: the relay could otherwise inject bots, history or
    // approvals. What the relay produces itself, and the backends' plain errors about the key, stay readable.
    if (e2e.key && !PLAIN_TYPES.has(f.type)) {
        console.warn(`E2E: unencrypted ${f.type} from ${f.machine || 'the relay'} ignored`);
        // Once per page load: that machine's bots stay invisible until it has the key; more would let a relay nag
        if (f.machine && !plainWarned) {
            plainWarned = true;
            void alertDialog(t('e2e.plainDropped', { machine: String(f.machine).toUpperCase() }));
        }
        return;
    }
    receive(f);
    saveAnswered(f);
}

export function setAgentStatus(online, text) {
    state.agentOnline = online;
    el.agentStatus.className = 'status ' + (online ? 'online' : 'offline');
    el.agentStatus.querySelector('span').textContent = text || (online ? t('status.connected', { machines: state.online.map(upper).join(', ') }) + connectionVia() : t('status.allOff'));
    updateSendAllowed();
}

function receive(f) {
    f = presentable(f);
    if (!f) return;
    switch (f.type) {
        case 'auth':
            if (f.ok) {
                if (f.device) {
                    // From now on only the device key; the password is stored nowhere
                    storage.set(DEVICE_KEY, f.device.token);
                    storage.remove(TOKEN_KEY);
                }
                state.pairToken = '';
                if (rememberAccount(f.account)) {
                    location.reload();
                    break;
                }
                connectOthers();
                state.loginAttempt = null;
                state.pairToken = '';
                el.loginToken.value = '';
                el.loginTotp.value = '';
                state.signedIn = true;
                state.seenKnown = false;
                announceMove();
                state.catchUp = true;
                state.retryDelay = 1000;
                el.login.hidden = true;
                stopQrLogin();
                // The machines awake follow ('agents') and get the presence then
                presenceUnknown();
                send({ type: 'wake_status' });
                // The own picture (team map, tasks, missions) comes only with this answer, not with 'auth'
                if (state.account) send({ type: 'accounts' });
                scheduleWakePoll();
                startApproval();
                offerOwnMachine();
            } else {
                const paired = !!state.pairToken;
                state.rejected = true;
                storage.remove(TOKEN_KEY);
                state.loginAttempt = null;
                // A pairing token works once; after a refusal the password is the way in
                state.pairToken = '';
                // A link that no longer works on a device already signed in: say so and stay in the account
                if (paired && storage.get(DEVICE_KEY)) {
                    state.rejected = false;
                    void alertDialog(messageText(f) || t('login.failed'));
                    connect();
                    break;
                }
                if (f.loggedOut && dropCurrentAccount()) break;
                if (f.totp) totpActive = true;
                showLogin(messageText(f) || t('login.failed'), f.code || '');
            }
            break;
        case 'devices':
            renderDevices(f.list, f.current);
            break;
        case 'totp':
            renderTotp(f);
            break;
        case 'machine_tokens':
            receiveMachineTokens(f.list);
            break;
        case 'setups':
            receiveSetups(f.list);
            renderAccountList();
            break;
        case 'hosting':
            receiveHosting(f);
            break;
        case 'todos':
            receiveTodos(f.list, f.machine);
            break;
        case 'todo_answers':
            receiveTodoAnswers(f);
            break;
        case 'ask_moved':
            receiveAskMoved(f);
            break;
        case 'todo_gone':
            receiveTodoGone(f);
            break;
        case 'tasks':
            receiveTasks(f);
            break;
        case 'task_detail':
            receiveTaskDetail(f);
            break;
        case 'tasks_archive':
            receiveTasksArchive(f);
            break;
        case 'task_work':
            receiveTaskWork(f);
            break;
        case 'notifications':
            receiveNotifications(f.list, f.machine);
            break;
        case 'usage_summary':
            receiveUsage(f.machine, f.month, f.usage, f.base, f.week);
            break;
        case 'talk_started':
            talkStarted(f);
            break;
        case 'vault':
            receiveVault(f.entries);
            break;
        case 'routine_hook_vault':
            hookVaultDone(f);
            break;
        case 'vault_history':
            receiveVaultHistory(f);
            break;
        case 'vault_key':
            receiveVaultKey(f);
            break;
        case 'vault_folder':
            receiveVaultFolder(f);
            break;
        case 'env_sync':
            receiveEnvSync(f);
            break;
        case 'env_same':
            void receiveEnvSame(f);
            break;
        case 'password_managers':
            receivePasswordManagers(f);
            break;
        case 'password_manager_items':
            receivePasswordManagerItems(f);
            break;
        case 'setup_link':
            receiveSetupLink(f);
            break;
        case 'machine_join_link':
            if (!approvalLink(f)) renderMachineJoin(f);
            break;
        case 'totp_setup':
            renderTotpSetup(f);
            break;
        case 'accounts':
            setRelayMachines(f.machines);
            renderAccounts(f.list, f.current);
            // an account on its own computer only: the empty list says so (noMachineStart)
            if (!state.online.length) renderChatList();
            break;
        case 'machine_own':
            if (desktopMachine && /^(join|setup)$/.test(f.kind) && typeof f.token === 'string') desktopMachine.offer({ relay: relayAddress(), kind: f.kind, token: f.token });
            break;
        case 'account_created':
        case 'account_invite':
            receiveAccountCreated(f);
            break;
        case 'pair_link':
            if (!receiveInvite(f) && !approvalLink(f)) renderPairLink(f);
            break;
        case 'pair_request':
            receivePairRequest(f);
            break;
        case 'pair_approved':
            receivePairApproved();
            break;
        case 'agents': {
            const before = state.online;
            state.online = f.online;
            // the bots' levels, for the frames of their pictures
            for (const m of f.online) askCareersOf(m);
            state.clashes = Array.isArray(f.clashes) ? f.clashes : [];
            resendWaiting();
            state.onlineKnown = true;
            state.offlineSince = null;
            presenceToNewMachines();
            startApproval();
            for (const r of before) if (!f.online.includes(r)) state.goneSince[r] = Date.now();
            for (const r of f.online) delete state.goneSince[r];
            // The relay knows even after a reload of the app since when a backend is gone
            for (const [r, ts] of Object.entries(f.gone || {})) if (!f.online.includes(r) && Date.parse(ts)) state.goneSince[r] = Date.parse(ts);
            // after the grace period check whether the machine is really gone
            if (before.some((r) => !f.online.includes(r))) setTimeout(renderHeaders, BRIEFLY_GONE_MS + 500);
            // drop states and approvals of machines that left
            for (const r of Object.keys(state.perMachine)) if (!f.online.includes(r)) delete state.perMachine[r];
            for (const r of Object.keys(state.gitPerMachine)) if (!f.online.includes(r)) delete state.gitPerMachine[r];
            for (const r of Object.keys(state.backendPerMachine)) if (!f.online.includes(r)) delete state.backendPerMachine[r];
            renderGitTotal();
            continueMove();
            if (!el.settings.hidden) renderVault();
            // The first steps (empty list) show which machines are connected
            if (!allChats().length) renderChatList();
            // A backend that never sends its bots must not leave the list loading for good
            if (f.online.length && !state.botsKnown) setTimeout(() => { if (!state.botsKnown) { state.botsKnown = true; renderChatList(); } }, 5000);
            for (const [id, a] of Object.entries(state.approvals)) if (a.machine && !f.online.includes(a.machine)) delete state.approvals[id];
            renderTodos();
            mergeStates();
            for (const r of Object.keys(state.shuttingDown)) {
                if (f.online.includes(r)) continue;
                // a restarting machine comes back by itself; if it does not, "backend gone" is the right text
                if (!state.restarting[r]) state.shutdownPlanned[r] = true;
                delete state.shuttingDown[r];
                delete state.restarting[r];
            }
            for (const r of f.online) delete state.shutdownPlanned[r];
            // If a backend does not come back although the machine runs, point it out after the waiting time
            if (before.some((r) => !f.online.includes(r))) setTimeout(renderMachines, BACKEND_GONE_MS + 500);
            for (const r of f.online) {
                if (!before.includes(r) && state.waking[r]) {
                    delete state.waking[r];
                    showEvent(t('machine.awake', { machine: upper(r) }));
                }
            }
            setAgentStatus(f.online.length > 0);
            browserOnline();
            const open = openChats();
            if (f.online.length && open.length && !before.length) for (const id of open) askHistory(id);
            // Reconnected while machines stayed awake: what happened in the pause is missing otherwise in the open chats
            // and in the previews (unread) of the others
            else if (f.online.length && state.catchUp) {
                for (const id of open) askHistory(id);
                for (const id of allChats()) if (!open.includes(id)) send({ type: 'history', chatId: id, limit: 1 });
            }
            if (f.online.length) state.catchUp = false;
            vscodeReconnected(f.online);
            renderChatList();
            renderMachines();
            renderHeaders();
            checkPush();
            break;
        }
        case 'machine_status':
            state.machineStatus = f;
            renderMachines();
            renderHeaders();
            break;
        case 'machine_shutdown_result': {
            const r = f.machine || '?';
            if (!f.ok) void alertDialog(t(f.cancel ? 'machine.cancelFailed' : f.restart ? 'machine.restartFailed' : 'machine.shutdownFailed', { machine: upper(r), error: f.message || t('error.unknown') }));
            else if (f.cancel) { delete state.shuttingDown[r]; delete state.restarting[r]; }
            else {
                state.shuttingDown[r] = Date.parse(f.at) || Date.now() + 60000;
                if (f.restart) state.restarting[r] = true;
                else delete state.restarting[r];
            }
            renderMachines();
            break;
        }
        case 'machine_capabilities': {
            const r = f.machine || '?';
            state.capabilities[r] = { shutdown: f.shutdown, shutdownSeconds: f.shutdownSeconds, cancelShutdown: f.cancelShutdown, autologon: f.autologon, restart: f.restart, userChrome: f.userChrome, chatMove: f.chatMove };
            // Setup opened before the machine reported what it can (right after a reload): ask now, only if it can (#112)
            if (f.autologon && !el.settings.hidden && !state.autologon[r]) send({ type: 'machine_autologon' }, r);
            renderMachines();
            // the browser extension's hint about the switch for the user's Chrome (extension.js)
            renderExtension();
            break;
        }
        case 'vault_login':
            if (!browserLoginDone(f)) vaultLoginDone(f.id, f.result, f.code);
            break;
        case 'claude_signins':
            takeSignIns(f.machine || '?', f.state);
            refreshAgentLines();
            break;
        case 'mcp_servers':
            takeMcpServers(f.machine || '?', f.state, f.account, f.botId);
            break;
        case 'codex_signins':
            takeCodexSignIns(f.machine || '?', f.state);
            refreshAgentLines();
            break;
        case 'machine_settings': {
            const r = f.machine || '?';
            const asked = state.machineSettings[r]?.settings?.setupQuestions?.length;
            state.machineSettings[r] = {
                settings: f.settings, anthropicKey: f.anthropicKey, gitPushToken: f.gitPushToken, engineKeys: f.engineKeys, keyFallback: f.keyFallback, offers: f.offers, shutdownMethod: f.shutdownMethod, voice: f.voice,
                roots: f.roots, documents: f.documents, browserAutomation: f.browserAutomation, node: f.node, engineDefaults: f.engineDefaults, engineEfforts: f.engineEfforts,
            };
            settingsSaved(r);
            if (!el.settings.hidden) renderSettings();
            // the status page has the machine's voice setup too
            refreshMachinesPage();
            // The microphone follows the machine's voice setup (#75)
            for (const x of panes) composerButtons(x);
            // the bot's form warns while its machine has no browser automation (#115)
            browserToolsMissing();
            documentsMissing();
            // The first steps offer the choice of engines only to whoever receives the machine settings
            // and its questions what else to set up stay there with bots too (setup-questions.js)
            if (!state.bots.length || asked || f.settings?.setupQuestions?.length) renderChatList();
            break;
        }
        case 'machine_autologon_status': {
            const r = f.machine || '?';
            if (f.ok) state.autologon[r] = { on: f.on, password: f.password };
            // Only a switch the user started gets a message; a failed query of the state is none (#112)
            if (autologonReported(r, f.ok) && !f.ok) void alertDialog(t('machine.autologonFailed', { machine: upper(r), error: f.message || t('error.unknown') }));
            renderMachines();
            break;
        }
        case 'wake_result':
            if (f.ok) state.waking[f.host] = Date.now();
            else void alertDialog(t('machine.wakeFailed', { machine: upper(f.host), error: messageText(f) || t('error.unknown') }));
            renderMachines();
            renderHeaders();
            scheduleWakePoll();
            break;
        case 'bots':
            state.botsKnown = true;
            fillKeptPictures(f);
            // The desktop app's first start after an update: the notes of the new version, once
            window.setTimeout(showNotesAfterUpdate, 600);
            keepArchiving(f.bots);
            keepNewChats(f.bots);
            state.bots = keepNewerBots(f.bots, f.machine);
            state.groups = f.groups;
            // "Keep its bots in the folder" just set, and the machine's answer does not carry it: its backend predates it
            const stayAsked = state.categoryStayPending;
            if (stayAsked && Date.now() < stayAsked.until) {
                const back = (f.categories || []).find((c) => c.id === stayAsked.id);
                if (back && Boolean(back.stay) !== stayAsked.stay) toast(t('category.stayNeedsBackend', { machine: upper(f.machine || '') }), 6000);
                if (back) state.categoryStayPending = null;
            }
            const parentAsked = state.categoryParentPending;
            if (parentAsked && Date.now() < parentAsked.until) {
                const back = (f.categories || []).find((c) => c.id === parentAsked.id);
                if (back && (back.parent || '') !== parentAsked.parent) toast(t('category.stayNeedsBackend', { machine: upper(f.machine || '') }), 6000);
                if (back) state.categoryParentPending = null;
            }
            noteAskTools(f.machine, f.asks);
            noteAskMove(f.machine, f.askMove);
            state.categories = f.categories || [];
            Object.assign(state.context, f.context || {});
            Object.assign(state.contextMax, f.contextMax || {});
            const homesMoved = takeChatHomes(f);
            if (f.machine) state.defaultModelsPerMachine[f.machine] = f.defaultModels || {};
            if (f.machine) state.backgroundPerMachine[f.machine] = f.background || {};
            if (f.machine) {
                state.perMachine[f.machine] = { states: f.states || {}, activity: f.activity || {}, activeChats: f.activeChats || {}, queues: f.queues || {} };
                for (const [id, a] of Object.entries(state.approvals)) if (a.machine === f.machine) delete state.approvals[id];
            }
            mergeStates();
            for (const a of f.approvals || []) state.approvals[a.id] = Object.assign({ machine: f.machine }, a);
            checkAnswers(f.machine);
            answerFromPush();
            renderTodos();
            // a preview from the cache (list-cache.js) is asked for once more, it may be old
            for (const id of allChats()) if (!(id in state.last) || cachedLast.delete(id)) send({ type: 'history', chatId: id, limit: 1 });
            if (!el.settings.hidden) renderHosting();
            renderChatList();
            saveListCache();
            renderGitTotal();
            refreshInfo();
            filesBotsChanged();
            if (homesMoved) syncSide();
            if (state.openNewBot) {
                // A bot just created in the editor: its chat, where it asks its setup questions
                const created = state.openNewBot.until > Date.now() ? f.bots.find((x) => !state.openNewBot.known.includes(x.id)) : null;
                if (created || state.openNewBot.until <= Date.now()) state.openNewBot = null;
                if (created) state.openAfterBots = created.id;
            }
            if (state.openAfterBots && allChats().includes(state.openAfterBots)) {
                openChat(state.openAfterBots);
                state.openAfterBots = null;
            } else if (!openChats().length && !state.panesRestored) {
                restorePanes();
            } else {
                // chats that disappeared (bot or group deleted, conversation archived on another device)
                // (not under a recording: a list that lacks the bot for a moment would end it, the next one decides)
                for (const p of panes.filter((x) => x.chatId && !allChats().includes(x.chatId) && rec.pane !== x)) closeChat(p);
                for (const p of panes) {
                    if (!p.chatId) continue;
                    renderChatHeader(p);
                    renderApprovals(p);
                }
            }
            break;
        case 'report_sent':
            reportSent(f);
            break;
        case 'people': {
            state.people = peopleWithPictures(state.peopleByMachine, f);
            state.personChats = f.chats || [];
            // an admin may have given or taken the right to manage bots; a backend from before it says nothing
            if (typeof f.manageBots === 'boolean' && f.manageBots !== state.manageBots) {
                state.manageBots = f.manageBots;
                refreshBotSettings();
                refreshTeamMap();
            }
            for (const id of personChatIds()) if (!(id in state.last)) send({ type: 'history', chatId: id, limit: 1 });
            renderChatList();
            for (const p of panes) if (p.chatId && isPerson(p.chatId)) renderChatHeader(p);
            renderPersonSide();
            if (state.openAfterBots && allChats().includes(state.openAfterBots)) {
                openChat(state.openAfterBots);
                state.openAfterBots = null;
            }
            break;
        }
        case 'contacts': {
            contactsArrived(f);
            const chats = [...remoteChatIds(state.personChats.map((c) => c.id)), ...contactRequests().map((c) => 'p:' + c.address)];
            for (const id of chats) if (!(id in state.last)) send({ type: 'history', chatId: id, limit: 1 });
            renderChatList();
            for (const p of panes) if (p.chatId && isRemotePerson(p.chatId)) renderChatHeader(p);
            renderPersonSide();
            renderRelayChats();
            document.dispatchEvent(new CustomEvent('openfolk:mailbox'));
            // a tapped notification: a request opens too, its answers stand above the composer
            if (state.openAfterBots && contactOf(state.openAfterBots)) {
                openChat(state.openAfterBots);
                state.openAfterBots = null;
            }
            break;
        }
        case 'contact_added':
            if (f.error) topNotice({ title: t('contacts.addFailed'), sub: t(`contacts.addError.${f.error}`, { address: f.address }) });
            else openChat('p:' + f.address);
            break;
        case 'delivery':
            setDelivery(f.chatId, f.id, f.state);
            break;
        case 'assistants':
            receiveAssistants(f);
            break;
        case 'assistant_request':
            void assistantAsks(f);
            break;
        case 'assistant_decided':
            assistantDecided(f);
            break;
        case 'federation':
            federationArrived(f);
            break;
        case 'history': {
            const last = f.entries[f.entries.length - 1];
            setLast(f.chatId, last);
            previewCame(f.chatId);
            noteIncoming(f.chatId, f.entries);
            dropStaleLive(f.chatId, f.live, f.machine);
            setSuggestion(f.chatId, f.suggestion || '');
            // a preview (limit 1) must not replace the full history of an open chat
            const p = paneFor(f.chatId);
            if (p && (f.entries.length > 1 || f.live.length || !state.history[f.chatId] || f.entries.length === 0)) {
                state.historyLoaded.add(f.chatId);
                if (f.machine) state.historyFrom[f.chatId] = f.machine;
                if (!historyUnchanged(p, f.chatId, f.entries, f.live)) {
                    state.history[f.chatId] = f.entries;
                    renderHistory(p, f.live);
                }
                loadingBar(p, false);
                // with the history known: a long chat after a pause offers compacting (pause-hint.js)
                offerPauseHint(p);
                // History re-rendered: set the marks of the chat search or of the global search again
                if (!p.el.chatSearch.hidden || p.globalSearch) setSearchMarks(p);
                if (p.jumpTo) jumpToEntry(p);
                // so few messages that there is nothing to scroll to their top: the older ones at once
                historyArrived(f.chatId);
                if (p.el.messages.scrollHeight < p.el.messages.clientHeight * 2 && askOlderHistory(f.chatId)) loadingBar(p, true);
            }
            // the previews of all chats come one frame each after connecting: one drawing for the burst, not one each
            if (p) renderChatList();
            else scheduleChatList();
            break;
        }
        case 'user':
            stored(f.chatId, f.entry);
            // a message sent again after a dropped connection: the machine names the copy it has (outbox.js)
            if (f.entry.id && (state.history[f.chatId] || []).some((e) => e.id === f.entry.id)) break;
            if (f.entry.voice) {
                removeVoicePending(f.chatId);
                talkHeard(f.chatId, f.entry);
            }
            setLast(f.chatId, f.entry);
            noteIncoming(f.chatId, [f.entry]);
            // the chat goes on: a line offering to compact after the pause is over (sent from another device, say)
            if (f.entry.from === 'me') dropPauseHint(f.chatId);
            if (!document.hidden && visibleChats().includes(f.chatId)) markSeen(f.chatId);
            (state.history[f.chatId] = state.history[f.chatId] || []).push(f.entry);
            const p = paneFor(f.chatId);
            if (p) {
                if (isQueued(f.entry, f.chatId)) {
                    renderQueue(p);
                } else {
                    renderEntry(p, f.entry);
                    approvalsToBottom(p);
                    // only the user's own message goes to the end; another bot's answer to a job, arriving while the
                    // user scrolled up to read, leaves the view where it is (#104)
                    scroll(p, f.entry.from === 'me');
                }
            }
            renderChatList();
            break;
        case 'read':
            setRead(f.chatId, f.id, f.ts);
            break;
        case 'transcript':
            setTranscript(f.chatId, f.entryId, f.text);
            break;
        case 'ask':
            receiveAsk(f);
            break;
        case 'person_asks':
            receivePersonAsks(f);
            break;
        case 'liked':
            setLike(f.chatId, f.entryId, f.on);
            break;
        case 'seen':
            receiveSeen(f);
            break;
        case 'pinned':
            if (f.all) state.pinned = f.all;
            else if (f.chatId) state.pinned[f.chatId] = f.entries || [];
            for (const p of panes) renderPinned(p);
            break;
        case 'moved':
            setMoved(f);
            break;
        case 'deleted':
            setDeleted(f);
            break;
        case 'discarded':
            setDiscarded(f);
            break;
        case 'search_result':
            renderSearchResult(f);
            break;
        case 'suggestion':
            setSuggestion(f.chatId, f.text);
            break;
        case 'context': {
            const shown = () => (listContextLevel(f.botId) ? Math.round((contextShare(f.botId) ?? 0) * 100) : null);
            const before = shown();
            state.context[f.botId] = f.tokens;
            if (f.max) state.contextMax[f.botId] = f.max;
            else delete state.contextMax[f.botId];
            if (paneFor(f.botId)) {
                renderChatHeader(paneFor(f.botId));
                offerPauseHint(paneFor(f.botId));
            }
            renderInfoChat();
            // the list's figure of the context (from 60 %): drawn anew only when it comes, goes or changes
            if (before !== shown()) scheduleChatList();
            break;
        }
        case 'background': {
            const perSession = (state.backgroundPerMachine[f.machine || '?'] = state.backgroundPerMachine[f.machine || '?'] || {});
            if (f.tasks.length) perSession[f.botId] = f.tasks;
            else delete perSession[f.botId];
            scheduleChatList();
            renderHeaders();
            break;
        }
        case 'vscode_sessions':
            receiveVscodeSessions(f);
            receiveChatsSessions(f);
            break;
        case 'vscode_history':
            receiveVscodeHistory(f);
            break;
        case 'vscode_shown':
            vscodeShown(f);
            break;
        case 'commands':
            receiveCommands(f);
            break;
        case 'git_changes':
            receiveGitChanges(f);
            break;
        case 'git_commit':
        case 'git_pull':
            receiveGitCommit(f);
            break;
        case 'git_branch':
            receiveGitBranch(f);
            break;
        case 'git_show':
            receiveGitShow(f);
            break;
        case 'git_status':
            receiveGitStatus(f);
            break;
        case 'terminal_output':
            terminalOutput(f);
            break;
        case 'terminal_done':
            terminalDone(f);
            break;
        case 'browser_view_frame':
            browserFrame(f);
            break;
        case 'browser_view_state':
            browserState(f);
            break;
        case 'browser_view_closed':
            browserClosed(f);
            break;
        case 'browser_view_focus':
            browserFocus(f);
            break;
        case 'browser_view_copied':
            browserCopied(f);
            break;
        case 'browser_view_fields':
            browserFields(f);
            break;
        case 'browser_view_cursor':
            browserCursor(f);
            break;
        case 'browser_view_chooser':
            browserChooser(f);
            break;
        case 'browser_view_download':
            browserDownload(f);
            break;
        case 'browser_shown':
            browserShown(f);
            break;
        case 'dashboard_link':
            dashboardLink(f);
            break;
        case 'browser_file_opened':
            browserFileOpened(f);
            break;
        case 'backend_status':
            state.backendPerMachine[f.machine || '?'] = f;
            gitAllResume(f.machine);
            if (!el.settings.hidden) renderAbout();
            renderGitTotal();
            refreshMachinesPage();
            // a restart due counts in the badges of the bots whose repo that backend runs from
            renderChatList();
            renderHeaders();
            break;
        case 'setup_status':
            state.setupPerMachine[f.machine || '?'] = f;
            relayOrderState(f.machine || '?');
            renderChatList();
            // the engines' states in the machine settings
            if (!el.settings.hidden) renderSettings();
            renderGitTotal();
            refreshMachinesPage();
            break;
        case 'engine_login':
            state.engineLogin[`${f.machine || '?'}:${f.engine}`] = f;
            renderChatList();
            break;
        case 'claude_sign_in':
            signInTerminalAnswer(f.machine || '?', '', f.via);
            break;
        case 'claude_terminal':
            claudeTerminalFrame(f.machine || '?', f);
            break;
        case 'relay_claimed':
            if (!bookedRelayClaimed(f.machine || '?', f.url)) relayClaimed(f.machine || '?', f.url);
            break;
        case 'relay_left':
            relayLeft(f.machine || '?', f.url);
            break;
        case 'conversation_created':
            // made here under the app's own id and opened right away: the user may have gone on meanwhile
            if (conversationCreated(f.chatId) || paneFor(f.chatId)) {
                if (vs.adopting) {
                    vs.adopting = false;
                    closeDialog(el.vscode);
                }
                break;
            }
            if (vs.adopting) {
                vs.adopting = false;
                closeDialog(el.vscode);
            }
            // The bot list with the new conversation comes first; to be safe only open it once it is known
            if (allChats().includes(f.chatId)) openChat(f.chatId);
            else state.openAfterBots = f.chatId;
            break;
        case 'settings':
            receiveSettings(f.settings, f.machine);
            settingsSaved('*');
            break;
        case 'delta': {
            const l = getLive(f.chatId, f.botId);
            l.text += f.text;
            if (paneFor(f.chatId)) renderLiveText(f.chatId, f.botId);
            talkDelta(f.chatId, f.botId, l.text);
            break;
        }
        case 'tool': {
            const l = getLive(f.chatId, f.botId);
            l.tools.set(f.tool.id, f.tool);
            const p = paneFor(f.chatId);
            if (p) {
                finishLiveText(l);
                talkInterim(f.chatId, f.botId, l.text);
                const row = toolRow(f.tool);
                l.rows.set(f.tool.id, row);
                liveWrap(f.chatId, f.botId).appendChild(row);
                l.bubble = null;
                l.text = '';
                scroll(p);
            }
            break;
        }
        case 'tool_result': {
            const l = getLive(f.chatId, f.botId);
            const tool = l.tools.get(f.id);
            if (tool) Object.assign(tool, { ok: f.ok, result: f.result, durationMs: f.durationMs });
            const row = l.rows.get(f.id);
            if (row && row.isConnected && tool) {
                const fresh = toolRow(tool);
                fresh.open = row.open;
                l.rows.set(f.id, fresh);
                row.replaceWith(fresh);
            }
            break;
        }
        case 'tool_progress': {
            // a subagent's line about what it does now: into the row of the call that runs it
            const l = getLive(f.chatId, f.botId);
            const tool = l.tools.get(f.id);
            if (!tool || tool.ok !== undefined) break;
            tool.progress = f.summary;
            const row = l.rows.get(f.id);
            if (row && row.isConnected) {
                const fresh = toolRow(tool);
                fresh.open = row.open;
                l.rows.set(f.id, fresh);
                row.replaceWith(fresh);
            }
            break;
        }
        case 'checklist': {
            const l = getLive(f.chatId, f.botId);
            l.checklist = f.items;
            const p = paneFor(f.chatId);
            if (p) {
                showLiveChecklist(liveWrap(f.chatId, f.botId), f.items);
                scroll(p);
            }
            break;
        }
        case 'rewind_result':
            void receiveRewindResult(f);
            break;
        case 'context_detail':
            receiveContextDetail(f);
            break;
        case 'tool_output':
            receiveToolOutput(f);
            break;
        case 'attachment':
            if (paneFor(f.chatId)) {
                liveWrap(f.chatId, f.botId).appendChild(attachmentBar([f.attachment]));
                scroll(paneFor(f.chatId));
            }
            break;
        case 'done': {
            const chat = state.live[f.chatId];
            const l = chat && chat[f.botId];
            if (l) {
                if (l.timer) clearTimeout(l.timer);
                if (l.wrap) l.wrap.remove();
                delete chat[f.botId];
            }
            const e = f.entry;
            talkAnswer(f.chatId, e);
            if (e.text || (e.tools && e.tools.length) || (e.attachments && e.attachments.length)) {
                (state.history[f.chatId] = state.history[f.chatId] || []).push(e);
                setLast(f.chatId, e);
                noteIncoming(f.chatId, [e]);
                autoMarkOpen(f.chatId, e);
                const p = paneFor(f.chatId);
                if (p) {
                    renderEntry(p, e);
                    approvalsToBottom(p);
                    scroll(p);
                }
            }
            renderQueue(paneFor(f.chatId));
            // open and visible: counts as seen
            if (!document.hidden && visibleChats().includes(f.chatId)) markSeen(f.chatId);
            scheduleChatList();
            // the bot may have changed its files: its tree and open file follow (a group's turn counts too)
            filesAfterTurn(f.botId);
            answerDone(f.chatId, e);
            break;
        }
        case 'state':
            {
                const r = f.machine || '?';
                const j = (state.perMachine[r] = state.perMachine[r] || { states: {}, activity: {}, activeChats: {}, queues: {} });
                j.states[f.botId] = f.state;
                if (f.chatId && f.state !== 'idle' && f.state !== 'error') j.activeChats[f.botId] = f.chatId;
                else delete j.activeChats[f.botId];
                j.queues = j.queues || {};
                if (f.queue && Object.keys(f.queue).length) j.queues[f.botId] = f.queue;
                else delete j.queues[f.botId];
                if (f.activity) j.activity[f.botId] = f.activity;
                else delete j.activity[f.botId];
                mergeStates();
            }
            scheduleChatList();
            refreshMachinesPage();
            refreshMissionsPage();
            for (const p of panes) {
                if (!p.chatId) continue;
                renderChatHeader(p);
                renderQueue(p);
                composerButtons(p);
                // The queue shows as the bar above the input field, not as a message in the history
                if (f.detail && f.state !== 'waiting' && !/queue|Warteschlange/i.test(f.detail) && concerns(p.chatId, f.botId)) showEvent(f.detail, false, p.chatId);
            }
            break;
        case 'approval':
            state.approvals[f.approval.id] = Object.assign({ machine: f.machine }, f.approval);
            checkAnswers(f.machine);
            // Seen on screen: the backend need not remind a phone of it later
            if (!document.hidden && visibleChats().includes(f.approval.chatId)) markSeen(f.approval.chatId);
            renderChatList();
            for (const p of panes) if (p.chatId === f.approval.chatId || p.chatId === gathererOf(f.approval)) renderApprovals(p);
            // put off, the chat waits for the user no more
            for (const p of panes) if (p.chatId === f.approval.chatId) { renderChatHeader(p); renderQueue(p); }
            renderTodos();
            break;
        case 'approval_done': {
            const done = state.approvals[f.id];
            delete state.approvals[f.id];
            forget(f.id);
            // the card in the chat; copies in the lists go with the lists (renderTodos)
            const cards = document.querySelectorAll(`.messages [data-approval="${f.id}"]`);
            dropDraft(f.id);
            dropNote(f.id);
            // Expired: the card stays where the user would look for it, without its buttons, saying nothing happened
            if (cards.length && f.expired) cards.forEach((card) => expireApprovalCard(card, f.result, done));
            else {
                cards.forEach((card) => card.remove());
                showEvent(`${f.result}`, false, f.chatId);
            }
            renderChatList();
            renderTodos();
            break;
        }
        case 'error': {
            const message = messageText(f);
            // the machine answered a message with an error: nothing to send again
            if (f.chatId && !f.request) refused(f.chatId);
            // a model the machine did not take: the picker goes back to the old one, the message below says why
            if (f.request === 'model') modelRefused(f.chatId);
            if (f.request === 'report' && reportFailed(message)) break;
            if (f.request === 'settings_save' || f.request === 'machine_settings_save') settingsSaveFailed();
            if (f.request === 'vault_save' || f.request === 'vault_delete') {
                vaultError(message);
                break;
            }
            if (f.request === 'vault_folder' || f.request === 'vault_folder_save' || f.request === 'vault_folder_delete' || f.request === 'vault_move') {
                vaultFolderError(message);
                break;
            }
            if (typeof f.request === 'string' && f.request.startsWith('vault_history')) {
                vaultHistoryError(message);
                break;
            }
            if (typeof f.request === 'string' && f.request.startsWith('vault_key')) {
                vaultKeyError(message);
                break;
            }
            if (typeof f.request === 'string' && f.request.startsWith('env_s')) {
                envSyncError(message);
                break;
            }
            // in the terminal, under the command it refused
            if (f.request === 'terminal_run') {
                terminalError(message);
                break;
            }
            // in the browser panel, in place of the picture
            if (f.request === 'browser_view_open') {
                browserError(message);
                break;
            }
            if (f.request === 'browser_show') {
                browserShowFailed(message);
                break;
            }
            // in the dashboard panel, in place of the page
            if (f.request === 'dashboard_open') {
                dashboardFailed(message);
                break;
            }
            if (f.request === 'browser_open_file') {
                browserFileFailed(message);
                break;
            }
            if (f.request && /^missions?(_|$)/.test(f.request)) {
                missionError(message);
                break;
            }
            if (['pair_request', 'pair_approve', 'pair_link', 'machine_join_link'].includes(f.request) && approvalError(message)) break;
            if (f.request && f.request.startsWith('totp_')) {
                totpError(message);
                break;
            }
            // Another account, or a relay from before invitations: no "Add machine"
            if (f.request === 'machine_tokens') break;
            // A relay from before chats across relays passes the question on to a backend
            if (f.request === 'federation' || f.request === 'federation_set' || f.request === 'mailbox_set') break;
            if (f.request === 'machine_join_link' || f.request === 'machine_token_remove') {
                machineJoinError(message);
                break;
            }
            // A backend from before the limits: the account's dialog goes on without them
            // … and Claude's dialog without its MCP servers (also for an account that is no admin)
            if (f.request === 'account_folders' || f.request === 'mcp_servers') break;
            if (f.request === 'account_folders_save') {
                accountFoldersFailed(message);
                break;
            }
            if (f.request && f.request.startsWith('account_')) {
                if (f.request === 'account_update' && cardChangeFailed(message)) break;
                el.accountsCreate.disabled = false;
                if (!newAccountFailed(message)) accountError(message);
                break;
            }
            // Warming up is only a speed-up; an older backend does not know it
            if (f.request === 'voice_warmup') break;
            if (f.request === 'transcribe') {
                dictationRefused(message);
                break;
            }
            // The command list is a help while typing: without one (older backend, folder missing) there is simply none
            if (f.request === 'commands') break;
            if (f.request === 'claude_sign_in') {
                signInTerminalAnswer(f.machine || '?', message);
                break;
            }
            if (f.request === 'relay_claim') {
                relayClaimFailed(f.machine || '?', message);
                break;
            }
            if (f.request === 'relay_order') {
                relayOrderFailed(f.machine || '?', message);
                break;
            }
            if (f.request === 'relay_leave') {
                relayLeaveFailed(f.machine || '?', message);
                break;
            }
            if (f.request && f.request.startsWith('vscode_')) {
                vscodeError(f, message);
                break;
            }
            if (f.request === 'folder_check' || f.request === 'folder_clone' || f.request === 'folder_propose' || f.request === 'folder_create') {
                folderRequestUnknown(f.request, message);
                break;
            }
            // A backend before one bot per repo: the new bot's page goes on without the box
            if (f.request === 'folder_repos') break;
            if (f.request === 'folder_list') {
                pickerFailed(message);
                break;
            }
            // A backend before the question: the dialog goes on without the box
            if (f.request === 'folder_delete_check') {
                answerFolderAsk(null, null);
                break;
            }
            // Deleting with the folder was refused at the last moment: nothing was deleted
            if (f.request === 'bot_delete') {
                void alertDialog(message);
                break;
            }
            if (f.request === 'bot_move') {
                moveRequestFailed();
                break;
            }
            if (f.request === 'chat_move') {
                chatMoveFailed(message);
                break;
            }
            if (f.request === 'backend_restart') {
                void alertDialog(message);
                break;
            }
            // git_pull: a backend from before the button does not know it
            if (f.request === 'git_changes' || f.request === 'git_pull' || f.request === 'git_commit') {
                gitError(message, f.request);
                break;
            }
            if (['files_list', 'file_read', 'file_write', 'file_create', 'file_rename', 'file_delete', 'file_upload', 'file_reveal'].includes(f.request)) {
                filesError(f.request, message);
                break;
            }
            if (f.request === 'rules_create') {
                rulesError(message);
                break;
            }
            if (f.request === 'knowledge_save' || f.request === 'knowledge_delete') {
                state.knowledgeWaiting = false;
                knowledgeError(message);
                break;
            }
            if (f.request === 'knowledge_import') {
                importError(message);
                break;
            }
            if (f.request === 'bot_suggest') {
                if (groupAvatarPending()) void receiveGroupAvatar({ error: message });
                for (const what of Object.keys(suggestButton)) if (suggestButton[what]().disabled) receiveSuggestion({ what, error: message });
                break;
            }
            // an old backend does not know the voice conversation over OpenAI
            if (f.request === 'talk_connect') {
                talkRefused(message);
                break;
            }
            if (f.chatId) {
                removeVoicePending(f.chatId);
                talkError(f.chatId, message);
            }
            showEvent(message, true, f.chatId || null);
            break;
        }
        case 'bot_suggestion':
            if (f.group || groupAvatarPending()) void receiveGroupAvatar(f);
            else receiveSuggestion(f);
            break;
        case 'folder_checked':
            receiveFolderChecked(f);
            break;
        case 'folder_cloned':
            receiveCloned(f);
            break;
        case 'package_previewed':
            receivePackagePreviewed(f);
            break;
        case 'market_listed':
            receiveMarket(f);
            break;
        case 'market_redeemed':
            receiveMarketRedeemed(f);
            break;
        case 'market_checkout_ready':
            receiveMarketCheckout(f);
            break;
        case 'market_staged':
            receiveMarketStaged(f);
            break;
        case 'workshop_listed':
            receiveWorkshop(f);
            break;
        case 'workshop_staged':
            receiveWorkshopStaged(f);
            break;
        case 'catalog_listed':
            receiveCatalog(f);
            break;
        case 'skill_offers':
            receiveSkillOffers(f.machine || '', f.offers);
            break;
        case 'package_installed':
            receivePackageInstalled(f);
            break;
        case 'package_telemetry_state':
            receivePackageTelemetry(f);
            break;
        case 'package_exported':
            void receivePackageExported(f);
            break;
        case 'package_updated':
            void receivePackageUpdated(f);
            break;
        case 'folder_proposed':
            receiveFolderProposed(f);
            break;
        case 'folder_repos_listed':
            receiveFolderReposListed(f);
            break;
        case 'bot_moved':
            receiveMoved(f);
            break;
        case 'chat_moved':
            receiveChatMoved(f);
            break;
        case 'bot_duplicated':
            receiveDuplicated(f);
            break;
        case 'account_folders':
            takeAccountFolders(f.machine || '?', f.account, f.folders);
            break;
        case 'folder_listed':
            receiveFolderListed(f);
            break;
        case 'files_listed':
            receiveFilesListed(f);
            break;
        case 'files_found':
            receiveFilesFound(f);
            break;
        case 'file_content':
            receiveFileContent(f);
            break;
        case 'file_written':
            receiveFileWritten(f);
            break;
        case 'jobs':
            state.jobs[f.machine] = f.jobs || [];
            for (const p of panes) renderJobs(p);
            // a chat waiting on another bot's answer says so in the list (#58)
            scheduleChatList();
            // a running job is a dot on its line in the team map
            refreshJobLines();
            break;
        case 'careers':
            if (receiveCareers(f)) refreshTeamMap();
            break;
        case 'recap':
            receiveRecap(f);
            break;
        case 'career_news':
            // its page, if open, and the team map follow
            if (state.infoBot === f.botId && !el.info.hidden) send({ type: 'bot_info', botId: f.botId }, f.machine);
            if (receiveCareers({ levels: f.level ? { [f.botId]: f.level } : {} })) refreshTeamMap();
            receiveCareerNews(f, openInfo);
            break;
        case 'job_stats':
            receiveJobStats(f);
            break;
        case 'folder_created':
            receiveFolderCreated(f);
            break;
        case 'folder_delete_checked':
            answerFolderAsk(f.botId, f);
            break;
        case 'folder_deleted':
            toast(t('danger.botFolderDeleted', { folder: f.folder }), 4000);
            break;
        case 'transcribed':
            dictationDone(f.id, f.ok, f.text || '', f.message || '');
            break;
        case 'models':
            state.models = f.models || [];
            if (f.machine) state.modelsPerMachine[f.machine] = state.models;
            renderHeaders();
            renderChatList();
            break;
        case 'account':
            // Every engine reports its account separately; Codex, Cursor, Copilot, Antigravity, OpenCode, Hermes, Qwen Code, Goose and Langdock appear once a bot ran with them
            (state.accounts ||= {})[f.engine || 'claude'] = f;
            renderAccount();
            // the subscription decides which limits the head shows by default
            renderPlanMeter();
            break;
        case 'usage':
            if (f.engine === 'codex') state.usageCodex = f.usage;
            else state.usage = f.usage;
            renderUsage();
            if (f.engine !== 'codex') usageRefreshDone();
            saveListCache();
            break;
        case 'usage_refresh_failed':
            usageRefreshDone(f.message);
            break;
        case 'routines':
            state.routines = f.routines;
            if (state.infoBot) renderRoutines();
            // the plan of all routines and the clocks on the team map
            refreshRoutinePlan();
            refreshTeamMap();
            refreshRoutineEditor();
            weekReport();
            break;
        case 'missions':
            receiveMissions(f.missions, f.machine);
            break;
        case 'mission_detail':
            receiveMissionDetail(f);
            break;
        case 'mission_proposal':
            receiveProposal(f.proposal, f.id);
            break;
        case 'mission_saved':
            missionSaved(f.id);
            break;
        case 'bot_info':
            // the tab "Knowledge" and the fact's page (knowledge.js), the bot's page: whichever shows this bot
            receiveKnowledge(f.botId, f.info.knowledge);
            if (state.infoBot === f.botId) fillInfo(f.info);
            break;
        case 'knowledge_imported':
            receiveImported(f);
            break;
        case 'speech':
            speechAudio(f);
            break;
        case 'talk_answer':
            talkAnswerSdp(f);
            break;
        case 'file_part':
            filePart(f);
            break;
        case 'file':
            // the last piece of a file sent in pieces: the whole text from here on
            f = fileDone(f);
            if (mediaArrived(f)) break;
            if (fileForShare(f)) break;
            if (playback.has(f.path)) startPlayback(f);
            else if (imageRequested.delete(f.path)) imageOriginal(f);
            else saveFile(f).catch((e) => showEvent(t('file.saveFailed', { error: e.message }), true));
            break;
        case 'push_key':
            if (f.machine) {
                state.pushKeys[f.machine] = f.publicKey;
                // Backends from before the apps only know Web Push
                state.pushChannels[f.machine] = f.channels || ['web'];
            }
            checkPush();
            break;
        case 'push_settings':
            // several machines report their settings; the newest wins
            if (!state.pushSettings || (f.settings.updatedAt || '') >= (state.pushSettings.updatedAt || '')) {
                state.pushSettings = f.settings;
                if (!el.settings.hidden) renderPushSettings();
            }
            break;
        default:
            break;
    }
}

/** Account line on the machines page: one part per engine that reported. */
export function renderAccount() {
    const a = state.accounts || {};
    el.account.textContent = [
        a.claude && `${a.claude.apiKeySource !== 'none' ? t('account.apiKey') : a.claude.subscription || t('account.unknownPlan')} · Claude Code ${a.claude.version}`,
        a.codex && `ChatGPT ${a.codex.subscription || ''} · Codex ${a.codex.version}`,
        a.cursor && `Cursor ${a.cursor.version}`,
        a.copilot && `Copilot ${a.copilot.version}`,
        a.antigravity && `Antigravity ${a.antigravity.version}`,
        a.opencode && `OpenCode ${a.opencode.version}`,
        a.hermes && `Hermes ${a.hermes.version}`,
        a.qwen && `Qwen Code ${a.qwen.version}`,
        a.goose && `Goose ${a.goose.version}`,
        a.langdock && `Langdock · Claude Code ${a.langdock.version}`,
        a.endpoint && `${t('ai.endpointName')} · OpenCode ${a.endpoint.version}`,
    ].filter(Boolean).join(' | ');
}

/** What carries favorite and mute of a chat: its bot, its group, or the record of a person chat (made on first use). */
function flagsOf(chatId) {
    if (isGroup(chatId)) return group(chatId);
    if (!isPerson(chatId)) return bot(chatId);
    const id = chatId.slice(2);
    let c = state.personChats.find((x) => x.id === id);
    if (!c) state.personChats.push(c = { id, updatedAt: '' });
    return c;
}

/** Whether this account blocked the person of a person chat. */
export function isBlocked(chatId) {
    if (isRemotePerson(chatId)) return contactOf(chatId)?.state === 'blocked';
    return isPerson(chatId) && state.personChats.some((c) => 'p:' + c.id === chatId && c.blocked);
}

export function isFavorite(chatId) {
    const o = flagsOf(chatId);
    return !!(o && o.favorite);
}

/** Toggle the favorite in the list right away; the backend stores it and syncs it with the other machines. */
export function toggleFavorite(chatId) {
    const o = flagsOf(chatId);
    if (!o) return;
    o.favorite = !o.favorite;
    send({ type: 'favorite', chatId, on: o.favorite });
    renderChatList();
}

export function isMuted(chatId) {
    const o = flagsOf(chatId);
    return !!(o && o.muted);
}

export function toggleMuted(chatId) {
    const o = flagsOf(chatId);
    if (!o) return;
    o.muted = !o.muted;
    send({ type: 'mute', chatId, on: o.muted });
    renderChatList();
}

/** Person chats there can be: one per person and contact, and those with someone this account no longer reaches. */
export function personChatIds() {
    const kept = state.personChats.filter((c) => !c.cleared || state.lastTs['p:' + c.id]).map((c) => c.id);
    return [...new Set([...state.people.map((p) => p.id), ...kept.filter((id) => !id.includes('@'))])].map((id) => 'p:' + id).concat(remoteChatIds(kept));
}

/**
 * Main chats of the bots and groups (without further conversations), and the person chats with something in them. An
 * invited account lists everyone it may write to from the start (its invitation names them); the main account, which
 * reaches every account, only those it writes with.
 */
export function baseChats() {
    const contactsListed = state.account && state.account.id !== 'main';
    const people = new Set(state.people.map((p) => 'p:' + p.id));
    return [...state.bots.map((b) => b.id), ...state.groups.map((g) => 'g:' + g.id),
        ...personChatIds().filter((id) => state.lastTs[id] || isFavorite(id) || paneFor(id) || (contactsListed && people.has(id)) || contactListed(id))];
}

export function conversationsOf(b) {
    return (b.conversations || []).filter((c) => !c.archived).map((c) => `${b.id}~${c.id}`);
}

/** The machine whose list a bot's shown state came from. @type {Map<string, string>} */
const botSource = new Map();

/** Where moved chats run: the newest entry per chat, as between the machines. Whether one changed. @param {{ chatHomes?: { id: string, machine: string, updatedAt: string }[], guestFolders?: Record<string, string>, machine?: string }} f */
function takeChatHomes(f) {
    if (f.machine) state.guestFolders[f.machine] = f.guestFolders || {};
    let moved = false;
    for (const h of f.chatHomes || []) {
        const known = state.chatHomes[h.id];
        if (known && known.updatedAt >= h.updatedAt) continue;
        if ((known?.machine || '') !== h.machine) moved = true;
        state.chatHomes[h.id] = { machine: h.machine, updatedAt: h.updatedAt };
    }
    return moved;
}

/**
 * Every machine awake reports its own copy of all bots. One that has not synced yet has an older copy, in which a
 * conversation just made is missing: taken as it is, the window of that chat would close. So another machine's copy
 * counts only from the same updatedAt on, as between the machines (mergeById in sync.ts); the machine the shown state
 * is from is believed always, e.g. after a restored backup.
 */
function keepNewerBots(bots, machine = '') {
    return bots.map((b) => {
        const known = state.bots.find((x) => x.id === b.id);
        const source = botSource.get(b.id);
        if (known && source !== undefined && source !== machine && state.online.includes(source) && (known.updatedAt || '') > (b.updatedAt || '')) return known;
        botSource.set(b.id, machine);
        return b;
    });
}

/** Archived conversations of a bot, most recently archived first. */
export function archivedOf(b) {
    return (b.conversations || []).filter((c) => c.archived)
        .sort((x, y) => y.archived.localeCompare(x.archived)).map((c) => `${b.id}~${c.id}`);
}

// What is collapsed in the overview (remembered per device): a bot's further conversations by its id, a folder by
// 'c:<id>', a built-in heading ("Running now" …) by 's:<name>'
export const collapsed = new Set((() => { try { return JSON.parse(storage.get(COLLAPSED_KEY) || '[]'); } catch { return []; } })());

export function toggleConversations(botId) {
    toggleCollapsed(botId);
}

/** Folds all these entries of the overview; null unfolds everything, also what is not listed right now. @param {string[] | null} keys */
export function foldAll(keys) {
    if (keys) for (const k of keys) collapsed.add(k);
    else collapsed.clear();
    storage.set(COLLAPSED_KEY, JSON.stringify([...collapsed]));
    listTap.active = false;
    renderChatList();
}

/** Folds or unfolds an entry of the overview (its key in `collapsed`). */
export function toggleCollapsed(key) {
    if (!collapsed.delete(key)) collapsed.add(key);
    storage.set(COLLAPSED_KEY, JSON.stringify([...collapsed]));
    listTap.active = false; // the tap is handled; render right away instead of after the tap lock
    renderChatList();
}

/** The folder this one is part of (#139); undefined at the top, also when the stored one is gone or closes a circle. */
export function parentCategory(c) {
    const up = (x) => (x.parent ? state.categories.find((y) => y.id === x.parent) : undefined);
    const seen = new Set();
    for (let x = up(c); x && !seen.has(x.id); x = up(x)) {
        if (x.id === c.id) return undefined;
        seen.add(x.id);
    }
    return up(c);
}

/** The folders above this one, the next first. */
export function categoriesAbove(c) {
    const above = [];
    for (let x = parentCategory(c); x; x = parentCategory(x)) above.push(x);
    return above;
}

/** "Holding › HR", where a folder is chosen: two units may both have an "HR". */
export function categoryPath(c) {
    return [c, ...categoriesAbove(c)].toReversed().map((x) => x.name).join(' › ');
}

/** The folders right inside one ('' = the top level): by their place (moved by the user), the rest by name after them. */
export function categoriesIn(id) {
    return state.categories.filter((c) => (parentCategory(c)?.id || '') === id)
        .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.name.localeCompare(b.name));
}

/** The folders as the list shows them: every one followed by those in it. */
export function sortedCategories(id = '') {
    return categoriesIn(id).flatMap((c) => [c, ...sortedCategories(c.id)]);
}

/** Puts a folder into another ('' = the top level); shown at once, the backend stores it. */
export function setCategoryParent(id, parent) {
    const c = state.categories.find((x) => x.id === id);
    if (!c || (parentCategory(c)?.id || '') === parent) return;
    c.parent = parent || undefined;
    // an older backend drops the field and sends the folder back without it: then the app says so
    state.categoryParentPending = { id, parent, until: Date.now() + 15_000 };
    send({ type: 'category_save', category: { id, name: c.name, parent } });
    renderChatList();
}

/** Moves a folder to `index` among the folders (drag and drop, or up/down in its menu); shown at once. */
export function moveCategory(id, index) {
    // the order is sent as a whole, and the presentation mode leaves sections out of it
    if (presenting()) return;
    const ids = sortedCategories().map((c) => c.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(index, ids.length)), 0, id);
    ids.forEach((x, order) => { const c = state.categories.find((y) => y.id === x); if (c) c.order = order; });
    send({ type: 'category_order', ids });
}

/**
 * The user's own section for people, by its id (made from its first name, so it survives renaming) or its name; '' = none.
 * The backend finds it the same way (peopleCategory in bots.ts).
 */
export function peopleCategory() {
    const named = (/** @type {string} */ x) => ['personen', 'people'].includes(x.trim().toLowerCase());
    return (state.categories.find((c) => named(c.name)) || state.categories.find((c) => named(c.id)))?.id || '';
}

/**
 * The folder of a chat in the list ('' = none, or one that no longer exists). A person chat put nowhere else is in the
 * section for people (wish of the user, 2026-12-31).
 */
export function categoryOf(chatId) {
    const o = flagsOf(chatId);
    const id = o && o.category;
    if (id && state.categories.some((c) => c.id === id)) return id;
    return isPerson(chatId) && chatId.length > 2 ? peopleCategory() : '';
}

/** Into a folder ('' = out of it) in the list right away; the backend stores it and syncs it with the other machines. */
export function setCategory(chatId, categoryId) {
    const o = flagsOf(chatId);
    if (!o) return;
    o.category = categoryId || undefined;
    send({ type: 'category_assign', chatId, categoryId });
    renderChatList();
}

export function allChats() {
    return [...state.bots.flatMap((b) => [b.id, ...conversationsOf(b)]), ...state.groups.map((g) => 'g:' + g.id), ...personChatIds()];
}

/** Whether a bot's status line belongs into a chat: its own chat, or a group it is answering in right now. */
function concerns(chatId, botId) {
    if (chatId === botId) return true;
    const g = group(chatId);
    return !!g && g.members.includes(botId) && !!(state.live[chatId] && state.live[chatId][botId]);
}

/** Chats shown in a pane (visible or parked). */
export function openChats() {
    return panes.map((p) => p.chatId).filter(Boolean);
}

/**
 * After the first bot list: the chat of the address (?chat=), without one on a wide screen the chat of the last visit
 * on this device.
 */
function restorePanes() {
    state.panesRestored = true;
    takeAssistantLink();
    const param = new URLSearchParams(location.search);
    const wanted = param.get('chat');
    const remembered = canDockInfo() ? rememberedChat() : '';
    // The people come in a frame of their own, maybe after the bots
    if (wanted && isPerson(wanted) && !allChats().includes(wanted)) state.openAfterBots = wanted;
    // a split of the last visit comes back where it has room, also when the address names one of its two chats
    const split = canDockInfo() ? rememberedChats().filter((c) => allChats().includes(c)) : [];
    // a split shows one bot's chats only (2026-12-16): one remembered from before with two bots opens the first alone
    if (split.length > 1 && canSplit() && (!wanted || split.includes(wanted)) && bot(split[0]) && !isGroup(split[0]) && !isPerson(split[0])
        && bot(split[0]) === bot(split[1]) && !isGroup(split[1]) && !isPerson(split[1])) {
        openChat(split[0]);
        splitChat(split[1], activePane(), true);
        if (wanted) openChat(wanted);
        return;
    }
    if (wanted && allChats().includes(wanted)) {
        openChat(wanted);
        // Direct link ?chat=<id>&info=1 also opens the bot info
        if (param.get('info') === '1' && !isGroup(wanted)) openInfo(botIdOf(wanted));
    } else if (remembered && allChats().includes(remembered)) openChat(remembered);
}

/** Preview and time of the last message of a chat for the overview (without entry: empty). */
export function setLast(chatId, e) {
    state.last[chatId] = e ? preview(chatId, e) : '';
    saveListCache();
    if (e && e.ts) state.lastTs[chatId] = e.ts;
    else if (!e) delete state.lastTs[chatId];
}

/** The line under a chat's name; `nameOf` names senders (another account's bots in others.js). */
export function preview(chatId, e, nameOf = senderName) {
    if (e.role === 'event') return e.text;
    if (e.voice) return '🎤 ' + (plain(e.text) || t('voice.message'));
    const att = e.attachments && e.attachments.length ? '📎 ' : '';
    const text = plain(e.text) || (e.attachments && e.attachments.length ? e.attachments.map((a) => a.name).join(', ') : (e.tools && e.tools.length ? `⚙ ${tn('tools.count', e.tools.length)}` : ''));
    if (e.role === 'user' && e.from && e.from !== 'me') return `${nameOf(e.from)}: ${att}${text}`;
    if (e.role === 'assistant' && e.botId && isGroup(chatId)) return `${nameOf(e.botId)}: ${att}${text}`;
    return att + text;
}
