/* OpenFolk web app: basics: DOM elements, state, Markdown, storage and small helpers. */
import { bundled, relayAddress, setRelayAddress } from './platform.js';

/** @param {string} id */
export const $ = (id) => document.getElementById(id);

/**
 * Version of the messages this web app speaks, and the oldest backend version it still works with. Same meaning as
 * PROTOCOL_VERSION in shared/protocol.ts (a test keeps both equal); backends report theirs in "backend_status".
 */
export const PROTOCOL_VERSION = 2;
export const MIN_BACKEND_PROTOCOL = 0;
export const el = {
    app: $('app'), login: $('login'), loginForm: /** @type {HTMLFormElement} */ ($('login-form')), loginToken: /** @type {HTMLInputElement} */ ($('login-token')), loginRelay: /** @type {HTMLInputElement} */ ($('login-relay')), loginError: $('login-error'),
    loginTotp: /** @type {HTMLInputElement} */ ($('login-totp')), loginTotpField: $('login-totp-field'), loginName: /** @type {HTMLInputElement} */ ($('login-name')), loginIntro: $('login-intro'),
    aboutList: $('about-list'), aboutUpdate: $('about-update'), settingsPrivacy: $('settings-privacy'), privacyCount: $('privacy-count'), releaseNotes: $('release-notes'), brandVersion: $('brand-version'), settingsDevices: $('settings-devices'), deviceList: $('device-list'), e2eStatus: $('e2e-status'), relayClaimBox: $('relay-claim-box'), relayOrderBox: $('relay-order-box'), relayLeaveBox: $('relay-leave-box'),
    loginAccount: /** @type {HTMLInputElement} */ ($('login-account')), loginOtherAccount: $('login-other-account'), loginCancel: /** @type {HTMLButtonElement} */ ($('login-cancel')),
    brand: $('brand'), brandAccount: $('brand-account'), accountMenu: $('account-menu'), planMeter: /** @type {HTMLButtonElement} */ ($('plan-meter')),
    loginChoose: $('login-choose'), loginAccounts: $('login-accounts'),
    loginChooseOther: /** @type {HTMLButtonElement} */ ($('login-choose-other')), loginChooseBack: /** @type {HTMLButtonElement} */ ($('login-choose-back')),
    accountsSignOut: /** @type {HTMLButtonElement} */ ($('accounts-sign-out')),
    settingsSignOut: /** @type {HTMLElement} */ ($('settings-sign-out')),
    settingsSignedIn: /** @type {HTMLElement} */ ($('settings-signed-in')),
    settingsRelayChats: $('settings-relay-chats'), relayChatsCard: $('relay-chats-card'), assistantsCard: $('assistants-card'),
    accountsOwnHandle: /** @type {HTMLInputElement} */ ($('accounts-own-handle')), accountsHandleField: $('accounts-handle-field'), accountsHandleHint: $('accounts-handle-hint'),
    settingsAccounts: $('settings-accounts'), accountsOwnName: /** @type {HTMLInputElement} */ ($('accounts-own-name')), accountsOwnAvatar: $('accounts-own-avatar'), accountsPassword: /** @type {HTMLInputElement} */ ($('accounts-password')),
    accountsList: $('accounts-list'), accountsNewName: /** @type {HTMLInputElement} */ ($('accounts-new-name')),
    accountsNewAdmin: /** @type {HTMLInputElement} */ ($('accounts-new-admin')), accountsNewCustomer: /** @type {HTMLInputElement} */ ($('accounts-new-customer')), accountsCreate: /** @type {HTMLButtonElement} */ ($('accounts-create')),
    accountsNewForm: $('accounts-new-form'), accountsNewPerson: $('accounts-new-person'), accountsNewMachines: $('accounts-new-machines'), accountsNewCancel: /** @type {HTMLButtonElement} */ ($('accounts-new-cancel')),
    accountsLink: /** @type {HTMLInputElement} */ ($('accounts-link')), accountsLinkGo: /** @type {HTMLButtonElement} */ ($('accounts-link-go')),
    inviteBox: $('invite-box'), setupBox: $('setup-box'), accountsError: $('accounts-error'),
    accountsJoin: /** @type {HTMLButtonElement} */ ($('accounts-join')), accountsScan: /** @type {HTMLButtonElement} */ ($('accounts-scan')), accountsOwn: $('accounts-own'), devicesPairHint: $('devices-pair-hint'), accountsDeleteOwn: /** @type {HTMLButtonElement} */ ($('accounts-delete-own')), accountsDeleteOwnRow: $('accounts-delete-own-row'), accountsDeleteOwnHint: $('accounts-delete-own-hint'), accountsPasswordField: $('accounts-password-field'),
    settingsAllAccounts: /** @type {HTMLInputElement} */ ($('settings-all-accounts')), settingsAllAccountsField: $('settings-all-accounts-field'),
    e2eEnter: /** @type {HTMLButtonElement} */ ($('e2e-enter')), e2eDelete: /** @type {HTMLButtonElement} */ ($('e2e-delete')),
    pairCreate: /** @type {HTMLButtonElement} */ ($('pair-create')), pairSend: /** @type {HTMLButtonElement} */ ($('pair-send')), devicesPair: $('devices-pair'), pairBox: $('pair-box'), totpTitle: $('totp-title'), totpBox: $('totp-box'),
    loginMethod: /** @type {HTMLSelectElement} */ ($('login-method')), loginInvite: /** @type {HTMLInputElement} */ ($('login-invite-link')), loginInviteGo: $('login-invite-go'),
    loginQr: $('login-qr'), loginQrCode: $('login-qr-code'), loginQrRenew: $('login-qr-renew'), loginFirst: $('login-first'),
    loginFirstCode: /** @type {HTMLInputElement} */ ($('login-first-code')), loginFirstSend: /** @type {HTMLButtonElement} */ ($('login-first-send')), loginScan: /** @type {HTMLButtonElement} */ ($('login-scan')),
    devicesScan: /** @type {HTMLButtonElement} */ ($('devices-scan')),
    settingsPush: $('settings-push'), pushStatus: $('push-status'), pushEnable: /** @type {HTMLButtonElement} */ ($('push-enable')),
    presentationOn: /** @type {HTMLInputElement} */ ($('presentation-on')), presentationChoice: $('presentation-choice'),
    presentationList: $('presentation-list'), presentationChats: $('presentation-chats'),
    pushKinds: $('push-kinds'), pushMutedRow: $('push-muted-row'), pushMuted: $('push-muted'), pushAlwaysRow: $('push-always-row'), pushAlways: /** @type {HTMLInputElement} */ ($('push-always')),
    settings: $('settings'), settingsTabs: $('settings-tabs'), settingsAgents: $('settings-agents'), settingsPlanMeter: $('settings-plan-meter'), settingsPlanMeterNone: $('settings-plan-meter-none'),settingsTheme: /** @type {HTMLSelectElement} */ ($('settings-theme')), settingsBubble: $('settings-bubble'), settingsAutoRead: /** @type {HTMLInputElement} */ ($('settings-auto-read')), settingsDictation: /** @type {HTMLInputElement} */ ($('settings-dictation')), settingsPauseMusic: /** @type {HTMLInputElement} */ ($('settings-pause-music')), settingsLanguage: /** @type {HTMLSelectElement} */ ($('settings-language')),
    settingsMachines: $('settings-machines'), machineAddRow: $('machine-add-row'), machineAdd: /** @type {HTMLButtonElement} */ ($('machine-add')),
    machineJoin: $('machine-join'), settingsBots: $('settings-bots'), settingsBotsAsleep: $('settings-bots-asleep'),
    engineForm: $('settings-engine-form'), machineForm: $('settings-machine-form'), totpSetup: $('totp-setup'), relayClaimForm: $('relay-claim-form'), relayClaimOpen: $('relay-claim-open'),
    settingsAiAsleep: $('settings-ai-asleep'), aiList: $('settings-tools-list'), aiAddRow: $('settings-ai-add-row'), aiAdd: /** @type {HTMLButtonElement} */ ($('settings-ai-add')),
    aiForm: $('settings-ai-form'), aiProvider: /** @type {HTMLSelectElement} */ ($('settings-ai-provider')), aiKey: /** @type {HTMLInputElement} */ ($('settings-ai-key')),
    aiSave: /** @type {HTMLButtonElement} */ ($('settings-ai-save')), aiCancel: /** @type {HTMLButtonElement} */ ($('settings-ai-cancel')),
    tabBots: $('tab-bots'), tabBotsBadge: $('tab-bots-badge'), tabTasks: $('tab-tasks'), tabTasksBadge: $('tab-tasks-badge'),
    todos: $('todos'), todosTitle: $('todos-title'), todoList: $('todo-list'), tasksPage: $('tasks-page'), tasksTools: $('tasks-tools'), tasksBody: $('tasks-body'), goalsBlock: $('goals-block'), approvalBlock: $('approval-block'),
    noticeTodoHead: $('notice-todo-head'), noticeTodoList: $('notice-todo-list'), usageBlock: $('settings-usage'), usageList: $('settings-usage-list'), vaultBlock: $('settings-vault'), vaultAsleep: $('settings-vault-asleep'), vaultList: $('settings-vault-list'), vaultAdd: /** @type {HTMLButtonElement} */ ($('settings-vault-add')),
    vaultForm: $('settings-vault-form'), vaultTitle: /** @type {HTMLInputElement} */ ($('settings-vault-title')), vaultUrl: /** @type {HTMLInputElement} */ ($('settings-vault-url')),
    vaultFields: $('settings-vault-fields'), vaultFieldAdd: /** @type {HTMLButtonElement} */ ($('settings-vault-field-add')), vaultOtpAdd: /** @type {HTMLButtonElement} */ ($('settings-vault-otp-add')), vaultNote: /** @type {HTMLInputElement} */ ($('settings-vault-note')),
    vaultBots: /** @type {HTMLSelectElement} */ ($('settings-vault-bots')), vaultBotList: $('settings-vault-bot-list'), vaultMissionList: $('settings-vault-mission-list'),
    vaultError: $('settings-vault-error'), vaultSave: /** @type {HTMLButtonElement} */ ($('settings-vault-save')), vaultCancel: /** @type {HTMLButtonElement} */ ($('settings-vault-cancel')),
    vaultFolders: $('settings-vault-folders'), vaultSide: $('vault-side'), vaultFolderPage: $('vault-folder-page'), vaultFolderPath: $('vault-folder-path'), vaultFolderHead: $('vault-folder-head'),
    vaultSideGlobal: $('vault-side-global'), vaultSideGlobalHint: $('vault-side-global-hint'), vaultSideGlobalList: $('vault-side-global-list'),vaultFolderSearch: /** @type {HTMLInputElement} */ ($('vault-folder-search')),
    vaultFolderVars: $('vault-folder-vars'), vaultFolderName: /** @type {HTMLInputElement} */ ($('vault-folder-name')), vaultFolderValue: /** @type {HTMLInputElement} */ ($('vault-folder-value')),
    vaultFolderSecret: /** @type {HTMLInputElement} */ ($('vault-folder-secret')), vaultFolderError: $('vault-folder-error'), vaultFolderAdd: /** @type {HTMLButtonElement} */ ($('vault-folder-add')),
    settingsVoiceLanguage: /** @type {HTMLSelectElement} */ ($('settings-voice-language')), settingsMicrophone: /** @type {HTMLSelectElement} */ ($('settings-microphone')), settingsMicrophoneRow: $('settings-microphone-row'), settingsSpeechTerms: /** @type {HTMLTextAreaElement} */ ($('settings-speech-terms')),
    settingsBotApproval: /** @type {HTMLSelectElement} */ ($('settings-bot-approval')), settingsLead: /** @type {HTMLSelectElement} */ ($('settings-lead')),settingsRegistrationFields: $('settings-registration-fields'),
    settingsDigest: /** @type {HTMLInputElement} */ ($('settings-digest')), settingsDigestTimes: $('settings-digest-times'),
    settingsDigestFrom: /** @type {HTMLInputElement} */ ($('settings-digest-from')), settingsDigestTo: /** @type {HTMLInputElement} */ ($('settings-digest-to')),
    settingsPushPreview: /** @type {HTMLSelectElement} */ ($('settings-push-preview')), settingsReadAloud: /** @type {HTMLSelectElement} */ ($('settings-read-aloud')), settingsTalkMode: /** @type {HTMLSelectElement} */ ($('settings-talk-mode')), settingsGitPull: /** @type {HTMLInputElement} */ ($('settings-git-pull')), settingsGitHook: $('settings-git-hook'), settingsTasksAutoTick: /** @type {HTMLInputElement} */ ($('settings-tasks-auto-tick')), settingsCelebrate: /** @type {HTMLInputElement} */ ($('settings-celebrate')), settingsJobQueue: /** @type {HTMLInputElement} */ ($('settings-job-queue')), settingsExplain: /** @type {HTMLInputElement} */ ($('settings-explain')),
    keyDialog: $('key-dialog'), keyForm: /** @type {HTMLFormElement} */ ($('key-form')), keyInput: /** @type {HTMLInputElement} */ ($('key-input')), keyText: $('key-text'), keyError: $('key-error'),
    settingsDialog: $('settings-dialog'), settingsDialogTitle: $('settings-dialog-title'), settingsDialogBody: $('settings-dialog-body'), settingsDialogActions: $('settings-dialog-actions'),
    textDialog: $('text-dialog'), textForm: /** @type {HTMLFormElement} */ ($('text-form')), textInput: /** @type {HTMLInputElement} */ ($('text-input')),
    textTitle: $('text-title'), textHint: $('text-hint'), textSubmit: /** @type {HTMLButtonElement} */ ($('text-submit')),
    agentStatus: $('agent-status'), chatList: $('chat-list'), account: $('account'), usage: $('usage'),
    newBar: $('new-bar'), listNew: $('list-new'), newMenu: $('new-menu'), btnFold: /** @type {HTMLButtonElement} */ ($('btn-fold')), searchBox: $('search-box'), search: /** @type {HTMLInputElement} */ ($('search')), searchResults: $('search-results'),
    listTools: $('list-tools'), listSort: $('list-sort'), listFilter: $('list-filter'), listUnread: $('list-unread'), listFlagged: $('list-flagged'),listWaiting: $('list-waiting'), palette: $('palette'), paletteInput: /** @type {HTMLInputElement} */ ($('palette-input')), paletteList: $('palette-list'), paletteHint: $('palette-hint'),
    docView: $('doc-view'), docTitle: $('doc-title'), docContent: $('doc-content'), docCopy: /** @type {HTMLButtonElement} */ ($('doc-copy')), docShare: /** @type {HTMLButtonElement} */ ($('doc-share')), docSave: /** @type {HTMLButtonElement} */ ($('doc-save')),
    docFiles: /** @type {HTMLButtonElement} */ ($('doc-files')), docBrowser: /** @type {HTMLButtonElement} */ ($('doc-browser')), docFrame: /** @type {HTMLIFrameElement} */ ($('doc-frame')),
    shortcuts: $('shortcuts'), shortcutsList: $('shortcuts-list'), shortcutsNote: $('shortcuts-note'),
    chatEmpty: $('chat-empty'), chatSetup: $('chat-setup'), panes: $('panes'), sideTabs: $('side-tabs'), sideTools: $('side-tools'), sideResize: $('side-resize'), sideTitle: $('side-title'), sideFind: /** @type {HTMLButtonElement} */ ($('side-find')), sidebarResize: $('sidebar-resize'),
    messageMenu: $('message-menu'),
    speechBar: $('speech-bar'), speechBarAuto: /** @type {HTMLButtonElement} */ ($('speech-bar-auto')), speechBarOpen: $('speech-bar-open'), speechBarWho: $('speech-bar-who'), speechBarText: $('speech-bar-text'), speechBarStop: $('speech-bar-stop'),
    speechBarPlay: $('speech-bar-play'), speechBarSeek: /** @type {HTMLInputElement} */ ($('speech-bar-seek')), speechBarElapsed: $('speech-bar-elapsed'), speechBarTotal: $('speech-bar-total'),
    editor: $('editor'), editorForm: /** @type {HTMLFormElement} */ ($('editor-form')), editorTitle: $('editor-title'), editorSaved: $('editor-saved'), editorRoleSuggestions: $('editor-role-suggestions'),
    editorMachineField: $('editor-machine-field'), editorAvatar: $('editor-avatar'), editorImage: /** @type {HTMLInputElement} */ ($('editor-image')), editorAvatarChoose: /** @type {HTMLButtonElement} */ ($('editor-avatar-choose')), editorAvatarHint: $('editor-avatar-hint'),
    editorAvatarAi: /** @type {HTMLButtonElement} */ ($('editor-avatar-ai')), avatarPicker: $('avatar-picker'), avatarGrid: $('avatar-grid'), avatarError: $('avatar-error'), editorNameSuggest: /** @type {HTMLButtonElement} */ ($('editor-name-suggest')), editorNameSuggestions: $('editor-name-suggestions'),
    editorRoleSuggest: /** @type {HTMLButtonElement} */ ($('editor-role-suggest')),
    editorName: /** @type {HTMLInputElement} */ ($('editor-name')), editorArea: /** @type {HTMLInputElement} */ ($('editor-area')), editorRole: /** @type {HTMLInputElement} */ ($('editor-role')), editorFolder: /** @type {HTMLInputElement} */ ($('editor-folder')), editorRepo: /** @type {HTMLInputElement} */ ($('editor-repo')), editorRepoHint: $('editor-repo-hint'),editorModel: /** @type {HTMLSelectElement} */ ($('editor-model')),
    editorModelCustom: /** @type {HTMLInputElement} */ ($('editor-model-custom')), editorApproval: /** @type {HTMLSelectElement} */ ($('editor-approval')), editorTone: /** @type {HTMLTextAreaElement} */ ($('editor-tone')), editorVoice: /** @type {HTMLSelectElement} */ ($('editor-voice')), editorTalkFast: /** @type {HTMLInputElement} */ ($('editor-talk-fast')), editorWebsite: /** @type {HTMLInputElement} */ ($('editor-website')), editorDashboard: /** @type {HTMLInputElement} */ ($('editor-dashboard')), editorBrowserTools: /** @type {HTMLSelectElement} */ ($('editor-browser-tools')), editorVoiceChoice: $('editor-voice-choice'), editorVoiceWhere: $('editor-voice-where'),
    editorVoiceName: /** @type {HTMLSelectElement} */ ($('editor-voice-name')), editorVoiceListen: /** @type {HTMLButtonElement} */ ($('editor-voice-listen')), editorVoiceHint: $('editor-voice-hint'), editorVoiceTalkRow: $('editor-voice-talk-row'), editorVoiceTalk: /** @type {HTMLSelectElement} */ ($('editor-voice-talk')), editorCategory: /** @type {HTMLSelectElement} */ ($('editor-category')),
    editorContact: /** @type {HTMLSelectElement} */ ($('editor-contact')), editorContactBlock: $('editor-contact-block'),
    editorCanMessage: /** @type {HTMLSelectElement} */ ($('editor-can-message')), editorCanMessageBots: $('editor-can-message-bots'), editorAllowedTools: $('editor-allowed-tools'), editorError: $('editor-error'),
    editorMachine: /** @type {HTMLSelectElement} */ ($('editor-machine')), editorFolderHint: $('editor-folder-hint'), editorRepoBots: $('editor-repo-bots'), editorRepoBotsOn: /** @type {HTMLInputElement} */ ($('editor-repo-bots-on')), editorRepoBotsLabel: $('editor-repo-bots-label'), editorRepoBotsList: $('editor-repo-bots-list'),editorFolderBrowse: /** @type {HTMLButtonElement} */ ($('editor-folder-browse')),
    folderPicker: $('folder-picker'), pickerPath: $('picker-path'), pickerList: $('picker-list'), pickerError: $('picker-error'), pickerChoose: /** @type {HTMLButtonElement} */ ($('picker-choose')),
    pickerNewName: /** @type {HTMLInputElement} */ ($('picker-new-name')), pickerCreate: /** @type {HTMLButtonElement} */ ($('picker-create')),
    gEditor: $('group-editor'), gForm: /** @type {HTMLFormElement} */ ($('group-form')), gTitle: $('group-title'), gAvatar: $('group-avatar'), gImage: /** @type {HTMLInputElement} */ ($('group-image')),
    gName: /** @type {HTMLInputElement} */ ($('group-name')), gCategory: /** @type {HTMLSelectElement} */ ($('group-category')), gMembers: $('group-members'), gError: $('group-error'),
    info: $('info'), infoAvatar: $('info-avatar'), infoName: $('info-name'), infoArea: $('info-area'), infoRole: $('info-role'), infoFacts: $('info-facts'),
    infoRoutines: $('info-routines'), routineTools: $('routine-tools'), routineSort: /** @type {HTMLSelectElement} */ ($('routine-sort')),
    routineSearchButton: /** @type {HTMLButtonElement} */ ($('routine-search-button')), routineSearchBox: $('routine-search-box'), routineSearch: /** @type {HTMLInputElement} */ ($('routine-search')),
    infoRoutineNew: /** @type {HTMLButtonElement} */ ($('info-routine-new')), infoHookNew: /** @type {HTMLButtonElement} */ ($('info-hook-new')),
    knowledge: $('knowledge'), knowledgeList: $('knowledge-list'),
    knowledgeSearch: /** @type {HTMLInputElement} */ ($('knowledge-search')), knowledgeSort: /** @type {HTMLSelectElement} */ ($('knowledge-sort')), knowledgeSortBox: $('knowledge-sort-box'),
    knowledgeSearchButton: /** @type {HTMLButtonElement} */ ($('knowledge-search-button')), knowledgeSearchBox: $('knowledge-search-box'),
    skillSearchButton: /** @type {HTMLButtonElement} */ ($('skill-search-button')), skillSearchBox: $('skill-search-box'), skillSearch: /** @type {HTMLInputElement} */ ($('skill-search')),
    infoSwitches: $('info-switches'), infoActions: $('info-actions'), infoDanger: $('info-danger'),
    gActions: $('group-actions'),
    infoSkills: $('info-skills'), infoSkillList: $('info-skill-list'), infoConnectorsBlock: $('info-connectors-block'), infoCareer: $('info-career'), infoCareerCard: $('info-career-card'), teamRecap: $('team-recap'), infoConnectorList: $('info-connector-list'),
    connectorSearchButton: /** @type {HTMLButtonElement} */ ($('connector-search-button')), connectorSearchBox: $('connector-search-box'), connectorSearch: /** @type {HTMLInputElement} */ ($('connector-search')), infoRulesBlock: $('info-rules-block'), infoRules: $('info-rules'),infoEdit: $('info-edit'), infoSettingsTitle: $('info-settings-title'),
    changes: $('changes'), changesList: $('changes-list'),
    terminal: $('terminal'), terminalOut: $('terminal-out'), terminalSaved: $('terminal-saved'), terminalCwd: $('terminal-cwd'),
    terminalForm: /** @type {HTMLFormElement} */ ($('terminal-form')), terminalInput: /** @type {HTMLInputElement} */ ($('terminal-input')),
    terminalRun: /** @type {HTMLButtonElement} */ ($('terminal-run')), terminalStop: /** @type {HTMLButtonElement} */ ($('terminal-stop')),
    terminalSave: /** @type {HTMLButtonElement} */ ($('terminal-save')), terminalClear: /** @type {HTMLButtonElement} */ ($('terminal-clear')),
    dashboard: $('dashboard'), dashboardFrame: /** @type {HTMLIFrameElement} */ ($('dashboard-frame')), dashboardHint: $('dashboard-hint'), dashboardHost: $('dashboard-host'), dashboardReload: $('dashboard-reload'), dashboardExternal: $('dashboard-external'),
    browser: $('browser'), browserBar: /** @type {HTMLFormElement} */ ($('browser-bar')), browserUrl: /** @type {HTMLInputElement} */ ($('browser-url')),
    browserBack: /** @type {HTMLButtonElement} */ ($('browser-back')), browserForward: /** @type {HTMLButtonElement} */ ($('browser-forward')),
    browserReload: /** @type {HTMLButtonElement} */ ($('browser-reload')), browserHome: /** @type {HTMLButtonElement} */ ($('browser-home')), browserTabs: $('browser-tabs'), browserStage: $('browser-stage'),
    browserNote: $('browser-note'), browserReconnect: /** @type {HTMLButtonElement} */ ($('browser-reconnect')), browserPic: /** @type {HTMLImageElement} */ ($('browser-pic')),
    browserType: /** @type {HTMLFormElement} */ ($('browser-type')), browserText: /** @type {HTMLInputElement} */ ($('browser-text')),
    browserFit: /** @type {HTMLButtonElement} */ ($('browser-fit')), browserDone: /** @type {HTMLButtonElement} */ ($('browser-done')), browserHint: $('browser-hint'), browserLogin: $('browser-login'), browserAsk: $('browser-ask'), browserPick: /** @type {HTMLButtonElement} */ ($('browser-pick')), browserFile: /** @type {HTMLInputElement} */ ($('browser-file')), browserDownloads: $('browser-downloads'), browserPaste: /** @type {HTMLButtonElement} */ ($('browser-paste')), browserCopy: /** @type {HTMLButtonElement} */ ($('browser-copy')), browserDisconnect: /** @type {HTMLButtonElement} */ ($('browser-disconnect')),
    explain: $('explain'), explainList: $('explain-list'), explainPanel: $('explain-panel'),
    personSide: $('person-side'), personAvatar: $('person-avatar'), personName: $('person-name'), personRole: $('person-role'), personFacts: $('person-facts'),
    personActions: $('person-actions'), personAccountBlock: $('person-account-block'), personAccount: $('person-account'), personDanger: $('person-danger'),
    chats: $('chats'), chatsList: $('chats-list'), chatsSearch: /** @type {HTMLInputElement} */ ($('chats-search')),
    chatsSort: /** @type {HTMLSelectElement} */ ($('chats-sort')),
    files: $('files'), filesPanel: $('files-panel'), filesFolder: $('files-folder'),
    filesNewFile: /** @type {HTMLButtonElement} */ ($('files-new-file')), filesNewFolder: /** @type {HTMLButtonElement} */ ($('files-new-folder')),
    filesUploadButton: /** @type {HTMLButtonElement} */ ($('files-upload-button')), filesUpload: /** @type {HTMLInputElement} */ ($('files-upload')),
    filesRefresh: /** @type {HTMLButtonElement} */ ($('files-refresh')), filesTree: $('files-tree'), filesSearch: /** @type {HTMLInputElement} */ ($('files-search')),
    filePage: $('file-page'), filePath: $('file-path'), fileTreeButton: /** @type {HTMLButtonElement} */ ($('file-tree-button')), fileEdit: /** @type {HTMLButtonElement} */ ($('file-edit')),
    fileName: $('file-name'), fileDir: $('file-dir'), fileReload: /** @type {HTMLButtonElement} */ ($('file-reload')), fileCopy: /** @type {HTMLButtonElement} */ ($('file-copy')), fileShare: /** @type {HTMLButtonElement} */ ($('file-share')), fileReveal: /** @type {HTMLButtonElement} */ ($('file-reveal')),
    fileDownload: /** @type {HTMLButtonElement} */ ($('file-download')), fileClose: /** @type {HTMLButtonElement} */ ($('file-close')), fileBody: $('file-body'), fileEditor: /** @type {HTMLTextAreaElement} */ ($('file-editor')),
    fileRendered: $('file-rendered'), fileRenderedWrap: $('file-rendered-wrap'), fileImage: /** @type {HTMLImageElement} */ ($('file-image')),
    fileFrame: /** @type {HTMLIFrameElement} */ ($('file-frame')), fileVideo: /** @type {HTMLVideoElement} */ ($('file-video')), fileAudio: /** @type {HTMLAudioElement} */ ($('file-audio')),
fileNotice: $('file-notice'), fileStatus: $('file-status'),
    hookVault: $('hook-vault'), rEditor: $('routine-editor'), rForm: /** @type {HTMLFormElement} */ ($('routine-form')), rTitle: $('routine-title'), rName: /** @type {HTMLInputElement} */ ($('routine-name')), rKind: /** @type {HTMLSelectElement} */ ($('routine-kind')),
    rTimeField: $('routine-time-field'), rTime: /** @type {HTMLInputElement} */ ($('routine-time')), rDayField: $('routine-day-field'), rDay: /** @type {HTMLSelectElement} */ ($('routine-day')),
    rCronField: $('routine-cron-field'), rCron: /** @type {HTMLInputElement} */ ($('routine-cron')), rPrompt: /** @type {HTMLTextAreaElement} */ ($('routine-prompt')), rEnabled: /** @type {HTMLInputElement} */ ($('routine-enabled')), rWake: /** @type {HTMLInputElement} */ ($('routine-wake')),
    rHook: /** @type {HTMLInputElement} */ ($('routine-hook')), rHookBox: $('routine-hook-box'), rHookAddress: $('routine-hook-address'),
    rHookPayload: /** @type {HTMLInputElement} */ ($('routine-hook-payload')), rHookSigned: /** @type {HTMLInputElement} */ ($('routine-hook-signed')), rHookSignedField: $('routine-hook-signed-field'),
    rModelField: $('routine-model-field'), rModel: /** @type {HTMLSelectElement} */ ($('routine-model')), rModelBackField: $('routine-model-back-field'), rModelBack: /** @type {HTMLInputElement} */ ($('routine-model-back')), rCheck: /** @type {HTMLInputElement} */ ($('routine-check')), rVaultField: $('routine-vault-field'), rVault: /** @type {HTMLSelectElement} */ ($('routine-vault')), rVaultList: $('routine-vault-list'), rNotify: /** @type {HTMLInputElement} */ ($('routine-notify')), rNotifyField: $('routine-notify-field'), rCatchUp: /** @type {HTMLInputElement} */ ($('routine-catch-up')), rRetry: /** @type {HTMLInputElement} */ ($('routine-retry')), rChat: /** @type {HTMLSelectElement} */ ($('routine-chat')), rChatOpen: /** @type {HTMLButtonElement} */ ($('routine-chat-open')), rCommandOnly: /** @type {HTMLInputElement} */ ($('routine-command-only')), rCommandField: $('routine-command-field'), rResultUrl: /** @type {HTMLInputElement} */ ($('routine-result-url')), rTrigger: /** @type {HTMLSelectElement} */ ($('routine-trigger')),
    rError: $('routine-error'), rDelete: /** @type {HTMLButtonElement} */ ($('routine-delete')),
    detail: $('detail-dialog'), detailTitle: $('detail-title'), detailSub: $('detail-sub'), detailBody: $('detail-body'), detailDelete: /** @type {HTMLButtonElement} */ ($('detail-delete')),
    kEditor: $('knowledge-editor'), kForm: /** @type {HTMLFormElement} */ ($('knowledge-form')), kTitle: $('knowledge-title'), kLocation: $('knowledge-location'), kName: /** @type {HTMLInputElement} */ ($('knowledge-name')),
    kType: /** @type {HTMLSelectElement} */ ($('knowledge-type')), kDescription: /** @type {HTMLInputElement} */ ($('knowledge-description')), kText: /** @type {HTMLTextAreaElement} */ ($('knowledge-text')), kError: $('knowledge-error'), kDelete: /** @type {HTMLButtonElement} */ ($('knowledge-delete')),
    kLinks: $('knowledge-links'), kLinksList: $('knowledge-links-list'), kBacklinks: $('knowledge-backlinks'), kBacklinksList: $('knowledge-backlinks-list'), kUse: $('knowledge-use'), kUseBody: $('knowledge-use-body'),
    kImport: $('knowledge-import'), kImportForm: /** @type {HTMLFormElement} */ ($('knowledge-import-form')), kImportPrompt: /** @type {HTMLTextAreaElement} */ ($('knowledge-import-prompt')),
    kImportText: /** @type {HTMLTextAreaElement} */ ($('knowledge-import-text')), kImportResult: $('knowledge-import-result'),
    machines: $('machines'), machinesNone: $('machines-none'), usageNone: $('usage-none'), usageRefresh: $('usage-refresh'), usageStand: $('usage-stand'), usageRefreshBtn: /** @type {HTMLButtonElement} */ ($('usage-refresh-btn')), machinesPage: $('machines-page'),
    missionsPage: $('missions-page'), teamPage: $('team-page'), teamViewport: $('team-viewport'), teamSizer: $('team-sizer'), teamCanvas: $('team-canvas'), teamJobsSpan: $('team-jobs-span'), settingsMissionsOpen: $('settings-missions-open'), settingsMissionsSum: $('settings-missions-sum'), settingsMissionsBadge: $('settings-missions-badge'), missionsTabs: $('missions-tabs'), statusTabs: $('status-tabs'),
    tabBar: $('tab-bar'), tabStatus: /** @type {HTMLElement} */ ($('tab-bar').querySelector('[data-tab=machines]')), tabStatusBadge: $('tab-status-badge'), statusRepos: $('status-repos'), machinesSignin: $('machines-signin'), machinesRelay: $('machines-relay'),
    gitPage: $('git-page'), gitPageContent: $('git-page-content'), gitBack: /** @type {HTMLButtonElement} */ ($('git-back')), gitTitle: $('git-title'), gitSub: $('git-sub'),
    report: $('report'), reportForm: /** @type {HTMLFormElement} */ ($('report-form')), reportQuote: $('report-quote'), reportReason: /** @type {HTMLSelectElement} */ ($('report-reason')),
    reportNote: /** @type {HTMLTextAreaElement} */ ($('report-note')), reportTo: $('report-to'), reportError: $('report-error'), reportMail: /** @type {HTMLAnchorElement} */ ($('report-mail')),
    reportSend: /** @type {HTMLButtonElement} */ ($('report-send')),
    forward: $('forward'), forwardSub: $('forward-sub'), forwardSearch: /** @type {HTMLInputElement} */ ($('forward-search')), forwardList: $('forward-list'),
    secondOpinion: $('second-opinion'), secondOpinionSub: $('second-opinion-sub'), secondOpinionList: $('second-opinion-list'),
    vscode: $('vscode'), vsBack: /** @type {HTMLButtonElement} */ ($('vs-back')), vsTitle: $('vs-title'), vsSub: $('vs-sub'), vsList: $('vs-list'), vsShow: $('vs-show'), vsTerminal: $('vs-terminal'), vsDesktop: $('vs-desktop'),
    mictest: $('mictest'), mictestMic: $('mictest-mic'), mictestLevel: $('mictest-level'), mictestPercent: $('mictest-percent'), mictestText: $('mictest-text'),
    mictestHeard: $('mictest-heard'), mictestPlay: $('mictest-play'), mictestButton: /** @type {HTMLButtonElement} */ ($('mictest-button')), settingsMictest: $('settings-mictest'), settingsMictestRow: $('settings-mictest-row'),
    talk: $('talk'), talkAvatar: $('talk-avatar'), talkAvatarButton: /** @type {HTMLButtonElement} */ ($('talk-avatar-button')), talkName: $('talk-name'), talkPhase: $('talk-phase'),
    talkHeard: $('talk-heard'), talkAnswer: $('talk-answer'), talkError: $('talk-error'), talkMic: /** @type {HTMLButtonElement} */ ($('talk-mic')), talkEnd: /** @type {HTMLButtonElement} */ ($('talk-end')),
    vsHistory: $('vs-history'), vsError: $('vs-error'), vsFooter: $('vs-footer'), vsHint: $('vs-hint'), vsAdopt: /** @type {HTMLButtonElement} */ ($('vs-adopt')),
};

/** Bot templates for the editor; texts are dictionary keys, the folder is left to the user. */
// The role chips of a new bot (editors.js): a tap takes the role and, unseen, working instructions (the approval level
// is the one of the settings); whatever stays open the bot asks in its chat
// the CEO first, then the roles of a small company's team (wish of the user, 2026-12-10)
export const TEMPLATES = [
    { id: 'chief', name: 'template.chief.name', role: 'template.chief.role', tone: 'template.chief.tone' },
    { id: 'developer', name: 'template.developer.name', role: 'template.developer.role', tone: 'template.developer.tone' },
    { id: 'infra', name: 'template.infra.name', role: 'template.infra.role', tone: 'template.infra.tone' },
    { id: 'sales', name: 'template.sales.name', role: 'template.sales.role', tone: 'template.sales.tone' },
    { id: 'support', name: 'template.support.name', role: 'template.support.role', tone: 'template.support.tone' },
    { id: 'finance', name: 'template.finance.name', role: 'template.finance.role', tone: 'template.finance.tone' },
    { id: 'mail', name: 'template.mail.name', role: 'template.mail.role', tone: 'template.mail.tone' },
    { id: 'social', name: 'template.social.name', role: 'template.social.role', tone: 'template.social.tone' },
    { id: 'landing', name: 'template.landing.name', role: 'template.landing.role', tone: 'template.landing.tone' },
    { id: 'app', name: 'template.app.name', role: 'template.app.role', tone: 'template.app.tone' },
    { id: 'research', name: 'template.research.name', role: 'template.research.role', tone: 'template.research.tone' },
    { id: 'product', name: 'template.product.name', role: 'template.product.role', tone: 'template.product.tone' },
    { id: 'community', name: 'template.community.name', role: 'template.community.role', tone: 'template.community.tone' },
];

export const COLORS = ['#d97757', '#0f9d8a', '#7c5cff', '#e0a800', '#3b82f6', '#e5487c', '#16a34a', '#a16207'];
// Stored edge length of avatars: large enough for the zoomed view, about 30-60 KB as JPEG
export const AVATAR_EDGE = 512;

/**
 * Parameters behind '#' in the address the page was opened with (`#pair=…&e2e=…` from a pairing link). They never
 * reach a server; the app reads them once here and removes them from the address bar and the history.
 */
export const startParams = (() => {
    const params = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (location.hash) {
        try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
    }
    return params;
})();

// Maps two levels deep keyed by ids from frames have no prototype: an id '__proto__' must not reach Object.prototype
export const state = {
    ws: null, signedIn: false, agentOnline: false,
    pairToken: startParams.get('pair') || '',  // one-time token of a pairing link, used instead of the password once
    account: null,           // { id, name, admin, setupBy?, avatar? } of the signed-in account, from the relay; null for a relay without accounts
    stashedDevice: '',       // while adding an account: the current account's key, not used for signing in meanwhile
    online: [],              // machines that are awake (backends at the relay)
    /** @type {Record<string, number>} the bots' levels (career.js): the highest any machine knows */
    levels: {},
    /** @type {import('../../shared/protocol.ts').MachineClash[]} computers the relay turns away under a connected machine's name */
    clashes: [],
    seenKnown: false,       // the machines' read state has come (per connection); before that none is sent
    onlineKnown: false,      // "online" is reliable only after the relay's machine list (per connection)
    /** @type {number | null} since when the relay's machine list is missing (page start, a dropped connection); null while it is there */
    offlineSince: Date.now(),
    botsKnown: false,        // a backend has sent its bots: before that an empty list means "still loading", not "no bots"
    pinned: {},              // chatId -> pinned messages [{ id, text, ts, from }]
    perMachine: Object.create(null), // machine -> { states, activity, activeChats, queues } according to its backend
    pushKeys: {},            // machine -> public VAPID key
    pushChannels: {},        // machine -> push channels its backend can send to ('web', 'apns', 'fcm')
    pushSettings: null,      // { kinds: { done: 'normal', … }, updatedAt } for all devices
    settings: null,          // shared settings { language, avatarModel, …, apiKeys, updatedAt }, the newest any backend reported
    todos: [],               // points "for you to do" of the account (todos.js), every machine's list united by id
    todosBy: Object.create(null), // machine -> its list of those points, as it reported them last
    notifications: Object.create(null), // machine -> its notifications of the account (todos.js unites them by id)
    vault: null,             // the vault's entries without values [{ id, name, note, bots, createdAt, updatedAt }], admins only; null = not yet reported
    machineSettings: {},     // host -> { settings, anthropicKey, gitPushToken, engineKeys, keyFallback, offers, shutdownMethod, voice }
    machineTokens: null,     // machines joined by invitation [{ machine, created }]; null = not the main account or an older relay from its backend (main account only)
    machineStatus: null,     // last answer to wake_status
    waking: {},              // host -> time since it is being woken
    shuttingDown: {},        // host -> time (ms) when it shuts down
    restarting: {},          // host -> true if what is planned in shuttingDown is a restart
    goneSince: {},           // host -> time (ms) since it is no longer connected
    shutdownPlanned: {},     // host -> true if it was about to shut down when it disconnected
    autologon: {},           // host -> { on, password } according to its backend (automatic Windows sign-in)
    capabilities: {},        // host -> { shutdown, shutdownSeconds, cancelShutdown, autologon, restart, userChrome } from its settings
    bots: [], groups: [], categories: [], states: {}, activity: {}, activeChats: {}, approvals: {}, routines: [],
    missions: [],            // the account's missions (Mission in shared/protocol.ts), from the backends
    missionDetail: {},       // mission id -> { events, metrics, metricsError } from its machine (mission_open)
    jobs: {},                // host -> the open jobs its bots gave other bots (Job in shared/protocol.ts)
    people: [],              // whom this account can chat with [{ id, name, admin, reach }], from the backends
    peopleByMachine: {},     // machine → its last 'people' list; a picture counts if any backend knows it
    manageBots: true,        // whether this account may create, change and delete bots ("people" of its backend)
    personChats: [],         // favorite, mute and deletion of the person chats [{ id, favorite, muted, cleared, updatedAt }]
    contacts: [],            // people on other relays (RemoteContactView in shared/protocol.ts), see contacts.js
    myAddress: null,         // this account's { address, link, fingerprint, policy } for chats across relays; null = it has none
    federation: null,        // the relay's settings for chats across relays { enabled, host, domain, blocked, mailbox }; null = not known
    usage: null, pushKey: '',
    models: [],              // models of the CLI [{ value, resolvedModel, displayName }], 'default' points to the real one; the last machine's
    modelsPerMachine: {},    // machine -> its models (engines differ per machine, #63); modelsOf() in e2e.js picks
    history: {},             // chatId -> HistoryEntry[]
    voicePending: {},        // chatId -> { length (ms), since (ms) } of the sent recording until its transcript arrives
    historyLoaded: new Set(), // chats whose history came from the machine (not only single new messages)
    historyFrom: {},         // chatId -> machine that sent the history (tool outputs are requested there)
    last: {},                // chatId -> preview text
    lastTs: {},              // chatId -> time of the last message (sorting and time in the overview)
    incoming: {},            // chatId -> time of the last incoming message (bot, job from a bot)
    context: {},             // session key (bot id or conversation chatId) -> tokens in context
    chatHomes: {}, // chat id -> { machine, updatedAt }: where a further chat was moved to ('' = back with its bot)
    guestFolders: {}, // machine -> bot id -> the folder its moved chats work in there
    defaultModelsPerMachine: {}, // machine -> bot id or chat id -> what 'default' resolves to there, where the folder's Claude settings or the running session name another model
    contextMax: {},          // session key -> the model's context window, where the engine reported it
    suggestions: {},         // chatId -> Claude's guess at the user's next message (greyed in the empty box)
    /** "Keep its bots in the folder" just set, until the machine answered: { id, stay, until } (connection.js) */
    categoryStayPending: null,
    /** The same for a folder just put into another: { id, parent, until } (connection.js) */
    categoryParentPending: null,
    backgroundPerMachine: Object.create(null), // machine -> { session key -> [{ id, description }] } running background tasks
    gitPerMachine: {},       // machine -> { bot id -> open repos } for the bots running there (git_status)
    backendPerMachine: {},   // machine -> { since, changed, requested } according to its backend (backend_status)
    setupPerMachine: {},     // machine -> { relay, container, engines } for the first steps (setup_status)
    engineLogin: {},         // 'machine:engine' -> { state, percent, url, code, message } of a sign-in with a device code
    live: Object.create(null), // chatId -> { botId -> { wrap, bubble, content, text, tools: Map, rows: Map, timer } }
    editorBot: null, editorAvatar: '', editorRemote: '', // origin of the edited bot's folder, offered for cloning
    openNewBot: null,        // { known: bot ids before the save, until } of a bot just created: its chat opens once it is listed
    groupEditorGroup: null, groupAvatarData: '',
    infoBot: null, infoChat: null, changesBot: null, terminalBot: null, browserBot: null, dashboardBot: null, knowledgeBot: null, explainChat: null, chatsBot: null, routineEdit: null,
    retryDelay: 1000,
    lastReceived: 0,         // time of the last frame from the relay (sign of life of the connection)
    catchUp: false,          // after signing in: fetch history and previews again as soon as machines are there
};

marked.setOptions({ breaks: true, gfm: true });
// Links in messages always open in a new tab, without access of the target page to this window
// The fence's language (class="language-js") goes as lang="js", for the bar above a code block (code-blocks.js)
DOMPurify.addHook('uponSanitizeAttribute', (node, data) => {
    const language = data.attrName === 'class' && node.tagName === 'CODE' && /^language-([\w+#.-]{1,20})$/.exec(data.attrValue);
    if (language) node.setAttribute('lang', language[1]);
});
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.hasAttribute('href')) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
        // where it leads, on hover (#114); a title of the bot's own could name another target than the real one
        node.setAttribute('title', node.getAttribute('href'));
    }
});
// Bot text keeps no class, id, style or data-* attribute: the app's handlers key on data-el and data-close, and with
// classes a bot could draw its text as the user's own bubble, an event or an approval card
const PURIFY = { USE_PROFILES: { html: true }, ALLOW_DATA_ATTR: false, FORBID_ATTR: ['class', 'id', 'style'] };
export const md = (text) => DOMPurify.sanitize(marked.parse(text || ''), PURIFY);

// Finished answers cached per text: marked and DOMPurify are the biggest cost when rendering a history
// (on the iPad every chat switch stalled). Not for running answers, their text grows with every chunk.
const mdCache = new Map();
/**
 * The people of a 'people' frame, with the pictures any backend knows: a backend from before profile pictures sends the
 * people without them, so the backend that answered last must not wipe a picture (removed, it is gone everywhere).
 * @param {Record<string, any[]>} byMachine each machine's last list, updated here
 * @param {{ machine?: string, list?: any[] }} f
 */
export function peopleWithPictures(byMachine, f) {
    const list = f.list || [];
    if (f.machine) byMachine[f.machine] = list;
    const pictures = new Map();
    for (const l of Object.values(byMachine)) for (const p of l) if (p.avatar && !pictures.has(p.id)) pictures.set(p.id, p.avatar);
    return list.map((p) => (p.avatar || !pictures.has(p.id) ? p : { ...p, avatar: pictures.get(p.id) }));
}

export function mdCached(text) {
    let html = mdCache.get(text);
    if (html === undefined) {
        html = md(text);
        if (mdCache.size >= 3000) mdCache.delete(mdCache.keys().next().value);
    } else {
        mdCache.delete(text);
    }
    mdCache.set(text, html);
    return html;
}

// ================================================================ Helpers

export const storage = {
    get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
    remove: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
/**
 * The relays this device knows, [{ url, name, scope }]: an app can be signed in to several, e.g. one per customer.
 * `scope` is appended to the names of what this device keeps per relay (device key, accounts, end-to-end key, what
 * was seen): '' for the first one, so the names from before stay valid, '@<n>' for the ones added later. It never
 * changes, so removing a relay leaves the others' data in place. The browser loads the web app from its relay and
 * knows only that one; the list stays empty there.
 */
export const RELAYS_KEY = 'openfolk-relays';
/** Base names of what this device keeps per relay; core.js appends the relay's scope (and the account's). */
export const RELAY_KEYS = ['openfolk-token', 'openfolk-device', 'openfolk-accounts', 'openfolk-signed-out', 'openfolk-collapsed', 'openfolk-seen', 'openfolk-panes'];

/** @returns {{ url: string, name: string, scope: string }[]} */
export function deviceRelays() {
    try {
        const list = JSON.parse(storage.get(RELAYS_KEY) || '[]');
        return Array.isArray(list) ? list.filter((r) => r && typeof r.url === 'string' && typeof r.scope === 'string') : [];
    } catch {
        return [];
    }
}

/** @param {{ url: string, name: string, scope: string }[]} list */
export function saveRelays(list) {
    storage.set(RELAYS_KEY, JSON.stringify(list));
}

/** The entry of the relay at `url`, added to the list with a scope of its own if it is new. */
export function relayEntry(url) {
    const list = deviceRelays();
    const known = list.find((r) => r.url === url);
    if (known) return known;
    const used = new Set(list.map((r) => r.scope));
    let scope = '';
    for (let n = 2; used.has(scope); n++) scope = `@${n}`;
    const entry = { url, name: new URL(url).host, scope };
    saveRelays([...list, entry]);
    return entry;
}

// The relay switch and notifications open the page with ?relay=<address>: that relay, if this device knows it. Here,
// before anything reads a key, like ?account= below.
const wantedRelay = deviceRelays().find((r) => r.url === new URLSearchParams(location.search).get('relay'));
if (bundled && wantedRelay) setRelayAddress(wantedRelay.url);
// The desktop app opens its page with #relay=<address>, next to a pairing link's #pair= and #e2e=: that relay, new or known
const startRelay = bundled ? startParams.get('relay') : null;
if (startRelay && setRelayAddress(startRelay)) relayEntry(relayAddress());

/** The scope of the relay the page was loaded for (RELAYS_KEY). */
export const relayScope = bundled && relayAddress() ? relayEntry(relayAddress()).scope : '';
/** Slot of the relay's end-to-end key in IndexedDB or the Keychain/Keystore. */
export const E2E_SLOT = 'e2e' + relayScope;

/** Used to hold the password; it is exchanged for a device key on the first connection. */
export const TOKEN_KEY = 'openfolk-token' + relayScope;
export const DEVICE_KEY = 'openfolk-device' + relayScope;
export const THEME_KEY = 'openfolk-theme';
/** The span of the team map's job lines on this device: '0' off, '7' or '30' days. */
export const TEAM_JOBS_KEY = 'openfolk-team-jobs';
export const SIDEBAR_WIDTH_KEY = 'openfolk-sidebar-width';
/** The width of the docked column next to the chat, dragged in the desktop apps. */
export const SIDE_WIDTH_KEY = 'openfolk-side-width';
/** The width of the same panels unpinned, over the chat. */
export const PANEL_WIDTH_KEY = 'openfolk-panel-width';
/** Kind and order chosen in the tab "Knowledge" of the chat menu (knowledge.js). */
export const KNOWLEDGE_KEY = 'openfolk-knowledge';
/** The order of the routines on a bot's page, kept on this device. */
export const ROUTINE_SORT_KEY = 'openfolk-routine-sort';
/** The order of the chats on a bot's page, kept on this device. */
export const CHATS_SORT_KEY = 'openfolk-chats-sort';
/** Color of the own messages (a name of the palette in chat.css); missing = the default. */
export const BUBBLE_KEY = 'openfolk-bubble';
export const BUBBLE_DEFAULT = 'green';
/**
 * The accounts this device is signed in to on the current relay, [{ id, name, admin, device }] with each one's device
 * key. The current one is the account of DEVICE_KEY; switching sets that key and loads the page again.
 */
export const ACCOUNTS_KEY = 'openfolk-accounts' + relayScope;

/**
 * "Signed out": the device keeps its accounts' keys, but the page uses none of them and shows the choice of accounts
 * instead (accounts.js). A sign-in ends it.
 */
export const SIGNED_OUT_KEY = 'openfolk-signed-out' + relayScope;
/**
 * An account not used as the active one for this long loses its key on this device and asks for its password again.
 * Counted here, not by the relay: the connections of the shared list (others.js) keep every key in use there.
 */
export const ACCOUNT_IDLE_MS = 30 * 24 * 60 * 60_000;

/**
 * The accounts of the current relay, or with `scope` those of another one this device knows. `device` is empty for an
 * account whose key expired (ACCOUNT_IDLE_MS); `used` is when it last signed in as the active account.
 * @returns {{ id: string, name: string, admin: boolean, device: string, used?: number }[]}
 */
export function deviceAccounts(scope = relayScope) {
    try {
        const list = JSON.parse(storage.get('openfolk-accounts' + scope) || '[]');
        return Array.isArray(list) ? list.filter((a) => a && typeof a.id === 'string' && typeof a.device === 'string') : [];
    } catch {
        return [];
    }
}

/**
 * Drops the keys of accounts idle for ACCOUNT_IDLE_MS; their entries stay, so the choice still names them. Accounts
 * stored before this rule start counting now.
 * @param {string} [scope]
 */
export function expireAccounts(scope = relayScope, now = Date.now()) {
    const list = deviceAccounts(scope);
    if (!list.length) return;
    const deviceKey = 'openfolk-device' + scope;
    let changed = false;
    for (const a of list) {
        if (!a.device) continue;
        if (typeof a.used !== 'number') {
            a.used = now;
            changed = true;
        } else if (now - a.used > ACCOUNT_IDLE_MS) {
            if (storage.get(deviceKey) === a.device) storage.remove(deviceKey);
            a.device = '';
            changed = true;
        }
    }
    if (changed) storage.set('openfolk-accounts' + scope, JSON.stringify(list));
}
expireAccounts();

// A notification of another account opens the page with ?account=<id>: that one, if this device is signed in to it.
// Here, before anything reads the key, so it needs no second load.
const wantedAccount = deviceAccounts().find((a) => a.device && a.id === new URLSearchParams(location.search).get('account'));
if (wantedAccount) storage.set(DEVICE_KEY, wantedAccount.device);
{
    // Gone from the address, or switching later (a reload) would land in this relay and account again
    const rest = new URLSearchParams(location.search);
    if (rest.has('account') || rest.has('relay')) {
        rest.delete('account');
        rest.delete('relay');
        try { history.replaceState(null, '', location.pathname + (rest.size ? `?${rest}` : '') + location.hash); } catch { /* ignore */ }
    }
}

/** The account the page was loaded for ('main' on a relay or device without accounts). */
export const loadedAccount = deviceAccounts().find((a) => a.device && a.device === storage.get(DEVICE_KEY))?.id || 'main';
/** Name suffix of what this device remembers per relay and account: two of them can have a bot with the same id. */
export const accountScopeOf = (id, scope = relayScope) => scope + (id === 'main' ? '' : `:${id}`);
const accountScope = accountScopeOf(loadedAccount);
export const COLLAPSED_KEY = 'openfolk-collapsed' + accountScope;
/** The order of a bot's chat tabs the user dragged them into, per bot (chat.js). */
export const TAB_ORDER_KEY = 'openfolk-tab-order' + accountScope;
/** The files a bot has open as tabs next to its chats, per bot (files.js). */
export const FILE_TABS_KEY = 'openfolk-file-tabs' + accountScope;
export const SEEN_KEY = 'openfolk-seen' + accountScope;
export const PANES_KEY = 'openfolk-panes' + accountScope;
/** The tabs that stand in the right pane of a split (chat.js). */
export const SPLIT_TABS_KEY = 'openfolk-split-tabs' + accountScope;
/** What the column next to the chat shows on wide screens and whether it is folded away (side.js). */
export const SIDE_KEY = 'openfolk-side';
/** How this device sorts the chat list: 'sections' (default) or 'recent' (list.js). */
export const LIST_SORT_KEY = 'openfolk-list-sort';
/** Whether this device shows only the chats with something unread: '1' or nothing (list.js). */
export const LIST_UNREAD_KEY = 'openfolk-list-unread';

/** Contact of the app's publisher (stores: support URL, reports without an admin on the relay). */
export const SUPPORT_MAIL = 'support@openfolk.app';

// ================================================================ DOM

/**
 * The element under the event that matches the selector (event delegation); null if there is none or the target is
 * not an element.
 * @param {Event} ev
 * @param {string} selector
 * @returns {HTMLElement | null}
 */
export function closest(ev, selector) {
    return ev.target instanceof Element ? /** @type {HTMLElement | null} */ (ev.target.closest(selector)) : null;
}

/** Like closest, for the app's own controls: inside rendered bot text (.content) nothing is one, whatever its attributes say. */
export function control(ev, selector) {
    const hit = closest(ev, selector);
    return hit && hit.parentElement && hit.parentElement.closest('.content') ? null : hit;
}

/**
 * Machines in the order the user dragged them into in the settings (shared setting machineOrder, wish of the user,
 * 2026-12-06), for every list of machines; those not in it follow by name. A new array.
 * @param {Iterable<string>} hosts @returns {string[]}
 */
export function sortMachines(hosts) {
    const order = state.settings?.machineOrder || [];
    const at = (h) => { const i = order.indexOf(h.toLowerCase()); return i < 0 ? Infinity : i; };
    return [...hosts].sort((a, b) => (at(a) - at(b)) || (a < b ? -1 : a > b ? 1 : 0));
}

export function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
}

const WEB_ADDRESS = /(?<![\w@/.-])(?:https?:\/\/|www\.(?=[^\s.]+\.))[^\s<>"„“”]+/gi;

/**
 * Text as it was typed, no Markdown, with its web addresses as links (the user's own messages to a bot).
 * @param {string} cls @param {string} text
 */
export function linkedText(cls, text) {
    const n = node('div', cls);
    let pos = 0;
    for (const m of text.matchAll(WEB_ADDRESS)) {
        // the end of the sentence and a bracket opened before the address are not part of it
        let url = m[0];
        for (;;) {
            const last = url.at(-1) || '';
            const pair = { ')': '(', ']': '[', '}': '{' }[last];
            if (pair ? url.split(last).length > url.split(pair).length : /[.,;:!?'’‘*_~`|…«»]/.test(last)) url = url.slice(0, -1);
            else break;
        }
        const href = /^www\./i.test(url) ? `https://${url}` : url;
        if (!URL.canParse(href)) continue;
        const a = /** @type {HTMLAnchorElement} */ (node('a', '', url));
        a.href = a.title = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        n.append(text.slice(pos, m.index), a);
        pos = m.index + url.length;
    }
    n.append(text.slice(pos));
    return n;
}

let toastTimer = 0;

/**
 * A short message at the bottom of the window, gone after a moment (`ms`); a new one replaces it. `action` adds a
 * button (e.g. "Undo"); a click on it runs it and closes the message.
 * @param {string} text @param {number} [ms] @param {{ label: string, run: () => void }} [action]
 */
export function toast(text, ms = 2500, action) {
    let box = $('toast');
    if (!box) {
        box = node('div', 'toast');
        box.id = 'toast';
        box.setAttribute('role', 'status');
        document.body.appendChild(box);
    }
    box.textContent = text;
    box.classList.toggle('with-action', !!action);
    if (action) {
        const k = node('button', 'toast-action', action.label);
        k.type = 'button';
        k.addEventListener('click', (ev) => {
            ev.stopPropagation();
            clearTimeout(toastTimer);
            box.hidden = true;
            action.run();
        });
        box.appendChild(k);
    }
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { if (box) box.hidden = true; }, ms);
}
