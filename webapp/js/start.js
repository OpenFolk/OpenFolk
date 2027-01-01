/* OpenFolk web app: wire up events, devices and keys, light/dark, language, start. */
import { saveHookVault } from './hook-vault.js';
import { setupDetail } from './detail.js';
import { setupFieldSaved, showSaved } from './field-saved.js';
import { setupTodosSearch, toggleTodos } from './todos.js';
import { openTasksPage } from './board.js';
import { toggleExplain } from './explain.js';
import { setupPersonSide } from './person-side.js';
import { applyI18n, t } from './i18n.js';
import { $, AVATAR_EDGE, deviceAccounts, deviceRelays, loadedAccount, relayEntry, relayScope, PANEL_WIDTH_KEY, SIDE_WIDTH_KEY, SIDEBAR_WIDTH_KEY, THEME_KEY, el, node, state, storage, closest, control, toast } from './core.js';
import { askOlderHistory, adoptKey, adoptPairingLink, askForKey, bot, e2eStart, fillAvatar, forgetKey, group, isConversation, isGroup, isPerson, pageImage, responsibleMachine, send, botPlace } from './e2e.js';
import { allChats, checkConnection, checkTotp, connect, credentials, renderAccount, setAgentStatus, showLogin } from './connection.js';
import { takePushAnswer } from './push-answer.js';
import { bundled, desktopMachineNames, fitToKeyboard, platformKind, onNotificationOpen, parsePairingLink, relayAddress, requestPushPermission, setRelayAddress } from './platform.js';
import { INFO_PX, PANEL_PX, SIDEBAR_PX, activePane, canSplit, closeSettings, createPane, layoutPanes, paneOf, panes, setActivePane, setPanelWidth, setSideWidth, setSidebarWidth, visibleChats } from './panes.js';
import { watchJumpMarks } from './jump-marks.js';
import { setupSideSearch } from './side-search.js';
import { closeChatSearch, listTap, openChatSearch, onChatSearchInput, onSearchInput, openRowMenu, renderChatList, rowHead, showRowMenu, renderUsage, refreshUsage, savePlanMeterChoice, setupFolderDrop, setupListLongPress, setupListSwipe, stepChatSearch, stepChat } from './list.js';
import { loadListCache } from './list-cache.js';
import { loadKept } from './kept-recordings.js';
import { addContact, contactOf, contactsToWrite, relayLabel, shortAddress } from './contacts.js';
import { renderAssistants } from './assistants.js';
import { copyContactLink, mailboxParts, renderRelayChats } from './relay-chats.js';
import { noteSide, openSideFor, setupSide } from './side.js';
import { setupScrollRows } from './scroll-rows.js';
import { setupTerminal } from './terminal.js';
import { importWaiting, knowledgeBot, openKnowledgeImport, renderKnowledge, searchKnowledge, sortKnowledge } from './knowledge.js';
import { openHtmlInBrowser, opensInBrowser, setupBrowser } from './browser-view.js';
import { setupDashboard } from './dashboard.js';
import { setupTooltips } from './tooltip.js';
import { setupClampLists } from './clamp-list.js';
import { loadingBar, closeChat, endSplit, paneBot, toggleTaskLine, splitChat, hereMove, hereOff, openChat, renderConversationTabs, renderHeaders, setHereNames, setupTabDrag, startTouchDrag, moveTouchDrag, endTouchDrag, startConversation, paneActivated, renderChatHeader, setupSwipeBack, stopBackground, swipeBack } from './chat.js';
import { renderMachines, wake } from './machines.js';
import { checkMention, closeMention, isFlagged, isUnread, markSeen, openMarksMenu, setMarksAuto, setMarksOn, renderReadDots, toggleUnread, mentionKey, renderForwardList, renderHistory, renderPinned, scroll, setReply, setupMessageMenu, setupReport, tapPinned, toggleFlag, unpinShown } from './chat-features.js';
import { acceptSuggestion, composerButtons, keepDrafts, offerPauseHint, renderQueue, saveDraft, sendMessage, setupQueueSwipe, textHeight } from './queue.js';
import { autoReadOn, setAutoRead, primeReadAloud, readWaitingAnswer, setupSpeechBar } from './read-aloud.js';
import { addFiles, finishDictation, pauseRecording, rec, setDictation, setPauseMusic, shrinkImage, startRecording, stopRecording, voiceBlocked } from './voice.js';
import { closeMicTest, micTestButton, micTestHidden, openMicTest } from './mic-test.js';
import { endTalk, startTalk, talkVisibility, tapTalk, toggleTalkMic } from './talk.js';
import {
    ICONS, closeConversations, chatMenuAction, chatMenuButtons, closeAllMenus, closeDialog, closeSettingsDialog, closeGitPage, openSettingsDialog, infoAction, menuButton, newCategory, openMachinesPage, openMissionsPage,
    saveConversationTitle, renderGitTotal, renderPageTitle, submitText, toggleHeaderSwitch,
} from './menus.js';
import { adoptVscodeSession, ideHandoverLabel, openVscode, renderVscodeAdoptButton, renderVscodeSub, showInVscode, showVscodeList, vs } from './vscode.js';
import {
    canMessageChanged, chooseFolder, createPickerFolder, folderChanged, folderTyped, machineChanged, newGroup, openEditor, openFolderPicker, openGroupEditor,
    openAvatarPicker, createAvatarWithAi, openImageModelSetup, openBotChanges, openInfo, setupInfoFind, editorChanged, openRoutineEditor, renderEditorAvatar, renderRoutines,
    editorInline, repoBotsToggled, repoChanged, repoTyped, requestSuggestion, roleChanged, renderNameChips, routineCron, routineFields, routineFromForm, routineVaultChoice, submitEditor, renderVoiceChoice, chooseTalkVoice, chooseVoiceName, listenToVoice,
    searchConnectors, searchRoutines, searchSkills, sortRoutines, syncUserChromeSites, browserToolsMissing, documentsMissing, botNotSaved,
} from './editors.js';
import { createGroupAvatarWithAi, groupMemberIds } from './group-members.js';
import { setupExtension } from './extension.js';
import { checkPush, renderPushSettings, setPushAlways, subscribePush } from './push.js';
import { noteInput, reportPresence } from './activity.js';
import { setupSettingsSearch } from './settings-search.js';
import { saveDigest, askMachineJoin, chooseAllAccounts, chooseBubble, chooseLanguage, chooseShared, saveSpeechTerms, aiPickChanged, closeAiForm, openAiForm, openReleaseNotes, openSettings, openVoiceMachines, openVoiceSettings, microphoneChosen, renderAiServices, renderMicrophones, renderSettings, requestPairLink, saveAiKey, showE2eStatus, watchSettingsTabs } from './settings.js';
import { setBotAccent } from './bot-accent.js';
import { presenting, setPresenting } from './presentation.js';
import {
    backToChooser, cancelAddAccount, deleteOwnAccount, closeChooserMenus, createAccount, desktopMenuAction, joinAny, newAccount, openAccountMenu, openAccounts, redeemLink, saveOwnAccount, scanAny, showAccountField, showLoginForm,
    showNewAccountForm, signOut, switchAccount,
} from './accounts.js';
import { openRelay, switchRelay } from './relays.js';
import { renewQrLogin, scanToApprove, scanToSignIn, showScanButtons, signInWithLink, startQrLogin, stopQrLogin } from './qr-login.js';
import { VERSION } from './release.js';
import { alertDialog, confirmDialog } from './dialogs.js';
import { showSetupLanding, takeSetupLink } from './setups.js';
import { setupPasswordManagers } from './password-managers.js';
import { setupEnvSync } from './env-sync.js';
import { setupVaultCare } from './vault-care.js';
import { addFolderVar, addVaultField, addVaultOtp, closeVaultForm, folderSecretChanged, openVaultForm, searchFolderVars, renderVault, saveVaultEntry, vaultBotsChanged } from './vault.js';
import { applyMethod, focusMethod } from './login-method.js';
import { editShortcuts, onShortcutKey, runCommand, setupPalette } from './palette.js';
import { comboText, keysOf, setupKeySettings } from './shortcuts.js';
import { closeVideo } from './media.js';
import { missionsBack, openMissionApproval, watchMissionTabs } from './missions.js';
import { marketBack, openMarketPage } from './market.js';
import { openSkillOffers } from './skill-offers.js';
import { openTeamPage, setupTeamMap } from './team-map.js';
import { openRoutinesPage, setupRoutinePlan } from './routine-plan.js';
import { watchStatusTabs } from './status-tabs.js';
import { closeFilePage, closeFileTab, copyOpenFile, downloadOpenFile, reloadOpenFile, fileShownIn, newEntry, openFileOf, openFileTabMenu, showFileTab, pickUploads, refreshTree, revealOpenFile, setupFilesPage, shareOpenFile, setupTreeGestures, showTreeFromPage, toggleFileMode, toggleFiles, treeClick, uploadChosen } from './files.js';
import { setupPackagePage } from './packages.js';
import { locateFile } from './file-links.js';
import { setBrowserOpener, setFileOpener } from './view-bar.js';
import { autosave, autosaved } from './autosave.js';
// iOS: the app above the keyboard instead of a window that jumps
fitToKeyboard();
// The desktop app's computer: the composer hints when a bot works on another machine
void desktopMachineNames.then((names) => { setHereNames(names); if (names.length) renderHeaders(); });

// The first pane exists from the start; on phones and laptops it stays the only one
watchJumpMarks(createPane());

// ================================================================ Events

/**
 * The address typed into the app's start page. Another relay than the page was loaded for keeps what this device
 * stored for the previous one (relays.js) and loads the page for the new one, with the rest of a pairing link in
 * `params`; then null.
 * @param {string} text
 * @param {URLSearchParams} [params]
 */
function useRelayAddress(text, params) {
    const address = setRelayAddress(text);
    if (address && relayEntry(address).scope !== relayScope) {
        openRelay(params);
        return null;
    }
    return address;
}

el.loginForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    // Enter in the field "Invitation link" (the form's own button is for the password)
    if (el.loginMethod.value === 'invite' && el.loginInvite.value.trim()) {
        await signInWithLink(el.loginInvite.value);
        return;
    }
    if (bundled) {
        // A setup link is no sign-in: it sets this computer up (setups.js)
        if (takeSetupLink(el.loginRelay.value)) return;
        // The field takes the relay's address or a whole pairing link (address, one-time sign-in, end-to-end key)
        const link = parsePairingLink(el.loginRelay.value);
        const address = link ? useRelayAddress(link.address, link.params) : '';
        if (address === null) return;
        if (!address) {
            showLogin(t('login.relayInvalid'));
            el.loginRelay.focus();
            return;
        }
        el.loginRelay.value = address;
        await adoptPairingLink(link.params);
    }
    const token = el.loginToken.value.trim();
    // The password, unless a pairing link (address field of the app, or the page's address) signs the device in
    if (!token && !state.pairToken) {
        el.loginToken.focus();
        return;
    }
    // Only in memory for this one attempt; afterwards the device key is stored
    state.loginAttempt = token ? { token, totp: el.loginTotp.value.trim(), name: el.loginName.value.trim(), account: el.loginAccount.value.trim() } : null;
    state.loginName = el.loginName.value.trim();
    el.loginError.hidden = true;
    el.login.hidden = true;
    if (state.ws) state.ws.close();
    connect();
});

el.pairCreate.addEventListener('click', () => requestPairLink('qr'));
el.pairSend.addEventListener('click', () => requestPairLink('link'));
el.e2eEnter.addEventListener('click', () => { closeSettings(); askForKey(''); });

// QR codes: the app scans them itself; with a server address the start page shows its own code
el.loginMethod.addEventListener('change', () => {
    el.loginError.hidden = true;
    applyMethod();
    focusMethod();
});
el.loginScan.addEventListener('click', () => void scanToSignIn());
el.loginQrRenew.addEventListener('click', renewQrLogin);
el.loginInviteGo.addEventListener('click', () => void signInWithLink(el.loginInvite.value));
el.devicesScan.addEventListener('click', () => { closeSettingsDialog(el.devicesPair); void scanToApprove(); });
el.usageRefreshBtn.addEventListener('click', refreshUsage);
el.loginRelay.addEventListener('change', () => {
    if (!bundled) return;
    void checkTotp(true);
    const link = parsePairingLink(el.loginRelay.value);
    if (!link || link.params.get('pair') || link.params.get('setup')) return;
    const before = relayAddress();
    if (!useRelayAddress(link.address, link.params)) return;
    if (relayAddress() !== before) stopQrLogin();
    void startQrLogin();
});

// Accounts: switching in the sidebar, managing them in the settings
// Logo and name: the accounts; the version in it keeps its own click
const toggleAccountMenu = (/** @type {Event} */ ev) => {
    if (closest(ev, '#brand-version')) return;
    ev.stopPropagation();
    const open = !el.accountMenu.hidden;
    closeAllMenus();
    if (!open) openAccountMenu(newEntries('contacts.addPerson'));
};
el.brand.addEventListener('click', toggleAccountMenu);
el.brand.addEventListener('keydown', (ev) => {
    if (ev.target !== el.brand || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    toggleAccountMenu(ev);
});
el.planMeter.addEventListener('click', (ev) => {
    ev.stopPropagation();
    closeAllMenus();
    openMachinesPage();
});
el.accountMenu.addEventListener('click', (ev) => {
    const b = closest(ev, '[data-account], [data-relay], [data-account-action], [data-new]');
    if (!b) return;
    el.accountMenu.hidden = true;
    if (b.dataset.account) switchAccount(b.dataset.account);
    else if (b.dataset.relay) switchRelay(b.dataset.relay);
    else if (b.dataset.new) startNew(ev, el.brand);
    else if (b.dataset.accountAction === 'presentation') setPresenting(!presenting());
    else if (b.dataset.accountAction === 'new') newAccount();
    else if (b.dataset.accountAction === 'device') openSettingsDialog(t('accounts.pairTitle'), el.devicesPair, true);
    else if (!desktopMenuAction(b.dataset.accountAction)) openAccounts();
});
el.accountsSignOut.addEventListener('click', signOut);
// The start page's choice of accounts
el.loginChooseOther.addEventListener('click', showLoginForm);
el.loginChooseBack.addEventListener('click', backToChooser);
el.login.addEventListener('click', closeChooserMenus);
el.accountsJoin.addEventListener('click', joinAny);
el.accountsScan.addEventListener('click', () => void scanAny());
// The own account saves as a field is left; Enter leaves it
for (const field of [el.accountsOwnName, el.accountsOwnHandle, el.accountsPassword]) {
    field.addEventListener('change', saveOwnAccount);
    field.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') field.blur(); });
}
el.accountsDeleteOwn.addEventListener('click', () => void deleteOwnAccount());
// One more device from the own account's dialog: the same ways as in "Devices"
el.accountsCreate.addEventListener('click', createAccount);
el.accountsLinkGo.addEventListener('click', redeemLink);
el.accountsLink.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); redeemLink(); } });
el.accountsNewCancel.addEventListener('click', () => showNewAccountForm(false));
el.loginCancel.addEventListener('click', cancelAddAccount);
el.loginOtherAccount.addEventListener('click', showAccountField);
el.settingsAllAccounts.addEventListener('change', chooseAllAccounts);
el.e2eDelete.addEventListener('click', async () => {
    if (!(await confirmDialog(t('e2e.deleteConfirm')))) return;
    await forgetKey();
    showE2eStatus();
    if (state.ws) state.ws.close();
});
el.keyForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
        await adoptKey(el.keyInput.value);
    } catch (e) {
        el.keyError.textContent = t('e2e.invalid', { error: e.message });
        el.keyError.hidden = false;
        return;
    }
    el.keyInput.value = '';
    el.keyDialog.hidden = true;
    // reconnect so the backends send everything again (encrypted)
    if (state.ws) state.ws.close();
    else connect();
});

// One "+ New" button at the end of the list; a tap opens a small menu with the things to start (wish of the user,
// 2026-11-30: the bar of buttons was too cramped). "Chat" and "Person" then ask with whom in the same menu.
const NEW_ENTRIES = [['conversation', 'conversation', 'newBar.conversation', 'conversation.new'], ['bot', 'bot', 'newBar.bot', 'editor.newBot'],
    ['group', 'group', 'newBar.group', 'group.new'], ['category', 'folder', 'newBar.category', 'category.new'], ['vscode', 'monitor', 'newBar.vscode', 'newMenu.vscode']];

/** The button anew after a language change. */
function buildNewMenu() {
    const add = /** @type {HTMLButtonElement} */ (node('button', 'btn'));
    add.type = 'button';
    add.dataset.new = 'menu';
    // the shortcut for a new bot in its tooltip (#91), read when the mouse comes, so a changed one shows too
    const title = () => {
        const keys = comboText(keysOf('newBot'));
        add.title = keys ? `${t('newMenu.title')} (${t('newBar.bot')}: ${keys})` : t('newMenu.title');
    };
    title();
    add.addEventListener('pointerenter', title);
    add.setAttribute('aria-haspopup', 'menu');
    add.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.add}</svg>`;
    add.appendChild(node('span', '', t('newBar.new')));
    el.newBar.replaceChildren(add);
}

/** What "+ New" and the logo's menu start: chat, bot, team, section, sessions, person. @param {string} [personLabel] */
function newEntries(personLabel = 'people.new') {
    const entries = [...NEW_ENTRIES.filter(([kind]) => kind !== 'bot' || state.manageBots), ['person', 'person', 'newBar.person', personLabel]];
    return entries.map(([kind, icon, , title]) => {
        const k = menuButton(icon, t(title));
        k.dataset.new = kind;
        return k;
    });
}

/** The menu of a choice (which bot, which person) above the button it belongs to; below it when the list is short. */
function placeNewMenu(anchor) {
    el.newMenu.hidden = false;
    // measured with the whole width free: at its last place a wide choice would be squeezed and grow over the edge
    el.newMenu.style.left = '0px';
    const r = anchor.getBoundingClientRect();
    el.newMenu.style.left = `${Math.round(Math.min(r.left, window.innerWidth - el.newMenu.offsetWidth - 8))}px`;
    const above = r.top - el.newMenu.offsetHeight - 6 >= 8;
    el.newMenu.style.bottom = above ? `${Math.round(window.innerHeight - r.top + 6)}px` : 'auto';
    el.newMenu.style.top = above ? 'auto' : `${Math.round(r.bottom + 6)}px`;
}

/** "Person": whom this account can chat with, a field for someone's address on another relay, the own one to pass on. */
function choosePerson() {
    const info = node('div', 'menu-info');
    info.append(node('strong', '', t('people.new')), node('span', '', t(state.myAddress ? 'contacts.explain' : 'people.explain')));
    const noAddress = state.myAddress ? [] : mailboxParts();
    // nobody here: the user name to choose explains itself, and without one to have the menu says why it is empty
    if (!state.myAddress && !state.people.length) {
        if (noAddress.length) info.lastElementChild?.remove();
        else info.lastElementChild?.replaceWith(node('span', '', t('contacts.noAddress')));
    }
    const choice = (id, name) => {
        const k = menuButton('person', name);
        k.dataset.new = 'person_with';
        k.dataset.person = id;
        return k;
    };
    const buttons = [...state.people.map((p) => choice(p.id, p.name)), ...contactsToWrite().map((c) => choice(c.address, `${c.name} · ${relayLabel(c.address)}`))];
    el.newMenu.replaceChildren(info, ...(state.myAddress ? addressParts() : []), ...buttons, ...noAddress);
}

/** The field for an address or a contact link with its button, and the own address, which copies the contact link. */
function addressParts() {
    const row = node('form', 'menu-address');
    const field = /** @type {HTMLInputElement} */ (node('input'));
    Object.assign(field, { type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, placeholder: t('contacts.addressPlaceholder') });
    field.enterKeyHint = 'go';
    field.dataset.el = 'contact-address';
    field.setAttribute('aria-label', t('contacts.addressLabel'));
    const add = /** @type {HTMLButtonElement} */ (node('button', 'primary small', t('contacts.add')));
    add.type = 'submit';
    row.append(field, add);
    row.addEventListener('submit', (ev) => {
        ev.preventDefault();
        if (!field.value.trim()) { field.focus(); return; }
        addContact(field.value);
        el.newMenu.hidden = true;
        // the other relay is asked first, which may take a few seconds
        toast(t('contacts.adding'), 4000);
    });
    // the menu closes on a tap anywhere else; in here the field keeps it
    row.addEventListener('click', (ev) => ev.stopPropagation());
    const mine = menuButton('copy', t('contacts.myAddress', { address: shortAddress(state.myAddress.address) }));
    mine.dataset.el = 'my-address';
    mine.title = t('contacts.copyLink');
    mine.addEventListener('click', () => copyContactLink());
    return [row, mine];
}

/** "New conversation": the "+" menu shows the bots; sleeping ones (no responsible machine awake) are disabled. */
function chooseNewConversation() {
    const info = node('div', 'menu-info');
    info.append(node('strong', '', t('conversation.new')), node('span', '', t('newMenu.explain')), node('span', '', t('newMenu.whichBot')));
    const buttons = state.bots.map((b) => {
        const awake = Boolean(responsibleMachine(b));
        const k = menuButton('bot', awake ? b.name : `${b.name} · ${t('machine.asleep')}`);
        k.dataset.new = 'conversation_with';
        k.dataset.bot = b.id;
        k.disabled = !awake;
        return k;
    });
    el.newMenu.replaceChildren(info, ...(buttons.length ? buttons : [node('div', 'menu-info', t('newMenu.noBot'))]));
}

/**
 * A button of the bar, an entry of the choice above it or of the logo's menu.
 * @param {MouseEvent} ev
 * @param {HTMLElement} [anchor] where a further choice opens; the "+" button without it
 */
function startNew(ev, anchor) {
    const k = closest(ev, '[data-new]');
    const kind = k && k.dataset.new;
    if (!kind) return;
    if (kind === 'menu') {
        ev.stopPropagation();
        if (!el.newMenu.hidden) { el.newMenu.hidden = true; return; }
        el.newMenu.dataset.for = kind;
        el.newMenu.replaceChildren(...newEntries());
        placeNewMenu(k);
        return;
    }
    if (kind === 'conversation' || kind === 'person') {
        // the choice opens above the button; the click must not close it via the document. A second tap closes it.
        ev.stopPropagation();
        if (!el.newMenu.hidden && el.newMenu.dataset.for === kind) { el.newMenu.hidden = true; return; }
        el.newMenu.dataset.for = kind;
        if (kind === 'conversation') chooseNewConversation();
        else choosePerson();
        // the choice takes the place of the menu it was chosen in, at the "+" button or the logo
        placeNewMenu(anchor || /** @type {HTMLElement} */ (el.newBar.querySelector('[data-new="menu"]') || k));
        return;
    }
    el.newMenu.hidden = true;
    if (kind === 'category') newCategory();
    if (kind === 'vscode') openVscode(null);
    if (kind === 'person_with') openChat('p:' + k.dataset.person);
    if (kind === 'conversation_with') {
        const b = bot(k.dataset.bot);
        // The machine answers with conversation_created; then the new conversation opens
        if (b && responsibleMachine(b)) startConversation(b);
    }
    if (kind === 'bot') openEditor(null);
    if (kind === 'group') newGroup();
}
el.newBar.addEventListener('click', (ev) => startNew(ev));
el.newMenu.addEventListener('click', (ev) => startNew(ev));
// the answer to a name asked for in the open choice, or the address it made
document.addEventListener('openfolk:mailbox', () => {
    if (!el.newMenu.hidden && el.newMenu.dataset.for === 'person') choosePerson();
});
el.search.addEventListener('input', onSearchInput);
// The command palette and the keyboard shortcuts (palette.js); the desktop app's menu sends the same commands
setupPalette();
document.addEventListener('keydown', onShortcutKey);
setupKeySettings();
document.getElementById('shortcuts-edit')?.addEventListener('click', editShortcuts);
document.addEventListener('openfolk:command', (ev) => {
    const command = /** @type {CustomEvent} */ (ev).detail;
    if (state.signedIn && typeof command === 'string') runCommand(command);
});
el.forwardSearch.addEventListener('input', renderForwardList);
// Enter in the forward search takes the first chat found
el.forwardSearch.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    const first = /** @type {HTMLButtonElement | null} */ (el.forwardList.querySelector('button'));
    if (first) first.click();
});
// × in a search field (sidebar or chat search of a pane): clear the text, the field stays open and focused
document.addEventListener('pointerdown', (ev) => { if (closest(ev, '.field-clear')) ev.preventDefault(); });
document.addEventListener('click', (ev) => {
    const button = closest(ev, '.field-clear');
    if (!button) return;
    const field = /** @type {HTMLInputElement} */ (button.previousElementSibling);
    field.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
});
setupListSwipe();
setupListLongPress();
setupTeamMap();
setupRoutinePlan();
setupFolderDrop();
setupQueueSwipe();
setupSideSearch();
setupMessageMenu();
setupReport();
setupSpeechBar();
setupSide();
setupPersonSide();
setupScrollRows();
setupTerminal();
setupBrowser();
setupDashboard();
// the browser extension's own parts (extension/): nothing anywhere else
setupExtension();
setupTooltips();
setupClampLists(el.settings);
setupClampLists(el.info);
setupClampLists(el.chats);
// the folder's vault: one page, in the column next to the chat or in the settings dialog (vault.js)
setupClampLists(el.vaultFolderPage);
setupTabDrag();
const releaseList = (ms) => {
    clearTimeout(listTap.timer);
    listTap.timer = setTimeout(() => {
        listTap.active = false;
        if (listTap.pending) {
            listTap.pending = false;
            renderChatList();
        }
    }, ms);
};
let listPressed = false;
el.chatList.addEventListener('pointerdown', () => {
    listTap.active = true;
    listPressed = true;
    releaseList(5000); // if pointerup does not come, the list does not freeze
});
// only after the click that follows pointerup; anywhere on the page, since a right click on Linux and macOS opens the menu
// on pressing and is lifted on the menu. Only this press: the next one, on the menu, must not hold the list any longer
for (const kind of ['pointerup', 'pointercancel']) document.addEventListener(kind, () => {
    if (!listPressed) return;
    listPressed = false;
    releaseList(350);
}, true);
// Tabs: the list, the status (machines and the repos of all bots), the missions, the settings. Without stopPropagation the click catcher of the
// menus would close the long-press menu's git list right away.
el.tabBar.addEventListener('click', (ev) => {
    const tab = closest(ev, '.tab')?.dataset.tab;
    if (!tab) return;
    ev.stopPropagation();
    closeAllMenus();
    // the tasks of the bots' tasks.md as a board, a page of the frame like the status, which shows the alerts on top
    if (tab === 'tasks') return openTasksPage();
    if (tab === 'machines') return openMachinesPage();
    if (tab === 'team') return openTeamPage();
    // On wide screens the settings are a pane, and the panes hide behind the page
    if (!el.gitPage.hidden) closeGitPage();
    if (tab === 'settings') openSettings();
    else if (!el.settings.hidden) closeSettings();
});
// In Mission Control "back" goes from a mission or the builder to the overview first
// the file page leads back to the tree on the phone (files.js)
el.gitBack.addEventListener('click', () => { if (!missionsBack() && !marketBack()) closeGitPage(); });
setupSwipeBack();
document.addEventListener('click', closeAllMenus);
// No zooming with a two-finger gesture: Safari on iPhone/iPad ignores user-scalable=no in the viewport
for (const kind of ['gesturestart', 'gesturechange']) document.addEventListener(kind, (ev) => ev.preventDefault(), { passive: false });

// ---------------------------------------------------------------- Panes
// Panes are cloned later than this code runs, so their events are delegated on the container: every handler
// finds its pane from the event target. The element a click means is found by its data-el name.

/** Clicking or typing in a pane makes it the active one (keyboard target, address, mark in the list). */
for (const kind of ['pointerdown', 'focusin']) {
    el.panes.addEventListener(kind, (ev) => {
        const p = paneOf(ev);
        if (p && p !== activePane()) {
            setActivePane(p);
            paneActivated();
        }
    });
}

/** The header and its gear: a group's editor, a person's menu (no page of its own), otherwise the bot's page. */
function openChatSettings(p, ev) {
    if (isGroup(p.chatId)) openGroupEditor(group(p.chatId));
    else if (isPerson(p.chatId)) openRowMenu(p.chatId, ev.clientX, ev.clientY);
    // a second tap closes the bot's page again, as the folder and the list icon do with theirs (the panels have no ×)
    else if (!el.info.hidden && state.infoChat === bot(p.chatId)?.id) closeDialog(el.info);
    else openInfo(p.chatId);
}

/** @type {Record<string, (p: import('./panes.js').Pane, ev: MouseEvent) => void>} */
const PANE_CLICKS = {
    'working-text': (p) => toggleTaskLine(p),
    'btn-back': (p) => closeChat(p),
    'chat-prev': (p) => stepChat(p, -1),
    'chat-next': (p) => stepChat(p, 1),
    'chat-read': (p) => { if (p.chatId) { toggleUnread(p.chatId); renderReadDots(); } },
    'chat-marks': (p) => { const r = p.el.chatMarks.getBoundingClientRect(); openMarksMenu(p, r.right, r.bottom + 4); },
    'btn-close': (p) => closeChat(p),
    // the header leads to the bot's page, which also holds what the chat's menu did (a group: its editor)
    'chat-settings': (p, ev) => openChatSettings(p, ev),
    // the chat's search bar; a second tap closes it
    'split-close': (p) => endSplit(p),
    // the empty side of a split (chat.js openEmptySide)
    'split-empty-close': (p) => endSplit(p),
    'chat-find': (p) => { if (p.el.chatSearch.hidden) openChatSearch(p); else closeChatSearch(p); },
    'chat-files': (p) => toggleFiles(p.chatId),
    // the only button of the head that opens a page (the title does not, wish of the user, 2026-12-01); a person's chat
    // opens the person's panel (wish of the user, 2026-12-17)
    'chat-menu': (p) => { openSideFor(p.chatId); },
    'chat-todos': (p) => toggleTodos(p.chatId || ''),
    'chat-model': (p, ev) => { ev.stopPropagation(); toggleHeaderSwitch(p, 'model'); },
    'chat-machine': (p, ev) => { ev.stopPropagation(); toggleHeaderSwitch(p, 'machine'); },
    'context-ring': (p, ev) => { ev.stopPropagation(); toggleHeaderSwitch(p, 'context'); },
    // a second tap closes them again, as the other icons of the head do with theirs
    'chat-explain': (p, ev) => { ev.stopPropagation(); toggleExplain(p.chatId || ''); },
    'chat-git': (p, ev) => { ev.stopPropagation(); if (!el.changes.hidden && state.changesBot === botPlace(p.chatId)) closeDialog(el.changes); else openBotChanges(p.chatId); },
    'rb-cancel': (p) => setReply(p, null),
    'cs-older': (p) => stepChatSearch(p, 1),
    'cs-newer': (p) => stepChatSearch(p, -1),
    'cs-close': (p) => closeChatSearch(p),
    'fx-text': (p) => tapPinned(p),
    'fx-unpin': (p) => unpinShown(p),
    'queue-head': (p) => { p.queueOpen = !p.queueOpen; renderQueue(p); },
    'btn-mic': (p) => {
        // the tap that ended a long press only showed the voice conversation
        if (micHeld) { micHeld = false; return; }
        const blocked = voiceBlocked(p.chatId);
        if (blocked) openVoiceSettings(blocked.machine);
        else void startRecording(p);
    },
    'rec-discard': () => { stopRecording(false); },
    'rec-pause': () => pauseRecording(),
    // unlocking the sound needs this tap; the answer may come minutes later
    'rec-autoread': () => setAutoRead(!autoReadOn()),
    'rec-send': () => { primeReadAloud(); stopRecording(true); },
    'rec-done': () => { void finishDictation(); },
    'btn-talk': (p) => startTalk(p),
    'btn-mictest': (p) => openMicTest(p.chatId),
    'btn-later': (p) => { p.later = !p.later; composerButtons(p); },
    'btn-suggest': (p) => acceptSuggestion(p),
    'btn-stop': (p) => { if (p.chatId) send({ type: 'interrupt', chatId: p.chatId }); },
    'btn-stop-tasks': (p) => { if (p.chatId) void stopBackground(p.chatId); },
    'btn-attach': (p) => p.el.fileInput.click(),
    'to-bottom': (p) => scroll(p, true),
    'sleep-wake': (p) => wake(p.el.sleepWake.dataset.host),
    'here-move': (p) => hereMove(p),
    'here-off': (p) => hereOff(p),
};

/**
 * A long press on the microphone (touch screens): the voice conversation and the microphone test appear beside it, the tap that
 * ends the press records nothing (wish of the user, 2026-12-02). It goes again once the box changes (text, recording).
 */
let micHeld = false;
let micTimer = null;
el.panes.addEventListener('pointerdown', (ev) => {
    const mic = /** @type {HTMLButtonElement | null} */ (closest(ev, '[data-el="btn-mic"]'));
    const p = mic && paneOf(ev);
    micHeld = false;
    clearTimeout(micTimer);
    if (!p || ev.pointerType === 'mouse' || mic.disabled) return;
    micTimer = setTimeout(() => {
        micHeld = true;
        p.talkOffered = true;
        composerButtons(p);
        if (p.el.btnMictest.hidden) micHeld = false;
        else navigator.vibrate?.(15);
    }, 450);
});
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) el.panes.addEventListener(type, () => clearTimeout(micTimer));
// the long press must not open the phone's own menu over the button
el.panes.addEventListener('contextmenu', (ev) => { if (closest(ev, '[data-el="btn-mic"]')) ev.preventDefault(); });

const SIDE_CLICKS = ['chat-settings', 'chat-files', 'chat-todos', 'chat-git', 'chat-explain'];

const PANE_CLICK_TARGETS = Object.keys(PANE_CLICKS).map((k) => `[data-el="${k}"]`).join(', ');

el.panes.addEventListener('click', (ev) => {
    const p = paneOf(ev);
    if (!p) return;
    if (closest(ev, '.pane-empty-close')) { closeChat(p); return; }
    // A tab above a bot's chat: that chat in this pane, "+" a new conversation (it opens once the machine made it)
    const tab = /** @type {HTMLButtonElement | null} */ (closest(ev, '.conv-tab'));
    if (tab) {
        // the tap that ended a long press (renaming) opens nothing
        if (tabHeld) { tabHeld = false; return; }
        // its x closes the conversation: to the archive, the main chat takes its place when it was open
        const x = /** @type {HTMLElement | null} */ (closest(ev, '.conv-close'));
        if (x?.dataset.closeFile !== undefined) { closeFileTab(paneBot(p)?.id || '', x.dataset.closeFile); return; }
        if (x) { void closeConversations([x.dataset.close]); return; }
        if (tab.dataset.new) startConversation(bot(tab.dataset.new));
        // a file's tab shows it in this pane (files.js); the chat's own tab leads back from a file
        else if (tab.dataset.file !== undefined) showFileTab(p, tab.dataset.file);
        else if (tab.dataset.chat && (tab.dataset.chat !== p.chatId || fileShownIn(p))) openChat(tab.dataset.chat, undefined, undefined, p);
        return;
    }
    // the innermost element with a handler: a tap on the name in the title means the title button
    const target = control(ev, PANE_CLICK_TARGETS);
    const handler = target && PANE_CLICKS[target.dataset.el];
    if (!handler) return;
    handler(p, /** @type {MouseEvent} */ (ev));
    // the gear, the folder and the list icon switch the column next to the chat on wide screens
    if (SIDE_CLICKS.includes(target.dataset.el)) noteSide();
});
// With a mouse (desktop app and browser): a double click on a conversation's tab makes its name a field right in the tab,
// no dialog (wishes of the user, 2026-11-30 and 2026-12-10). The first click may have drawn the tabs anew (it opened
// the chat), so the pane is found by the chat it shows now as well.
el.panes.addEventListener('dblclick', (ev) => {
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const chatId = /** @type {HTMLElement | null} */ (closest(ev, '.conv-tab[data-chat]'))?.dataset.chat;
    const p = paneOf(ev) || panes.find((x) => x.chatId === chatId);
    if (!chatId || !p || !isConversation(chatId)) return;
    ev.preventDefault();
    editTabTitle(p, chatId);
});

/** A conversation's name as a field in its tab: Enter or leaving the field saves, Escape keeps the old name. */
function editTabTitle(p, chatId) {
    // a click before (the double click's first) may have drawn the tabs anew: the tab on screen now
    const k = /** @type {HTMLElement | null} */ (p.el.convTabs.querySelector(`.conv-tab[data-chat="${CSS.escape(chatId)}"]`));
    if (!k || k.querySelector('input')) return;
    const label = /** @type {HTMLElement | null} */ (k.querySelector('.conv-label'));
    const old = label ? label.textContent || '' : '';
    const field = /** @type {HTMLInputElement} */ (node('input', 'conv-rename'));
    field.value = old;
    field.maxLength = 60;
    field.setAttribute('aria-label', t('menu.renameConversation'));
    // the tab is as wide as its name: while renaming it widens with the text, so the whole name stays in sight
    const fit = () => { field.style.width = `${Math.min(Math.max(field.value.length, 8) + 1, 40)}ch`; };
    fit();
    field.addEventListener('input', fit);
    k.classList.add('renaming');
    if (label) label.replaceWith(field);
    else k.prepend(field);
    field.focus();
    field.select();
    let done = false;
    const finish = (save) => {
        if (done) return;
        done = true;
        const title = field.value.replace(/\s+/g, ' ').trim();
        field.replaceWith(label || document.createTextNode(old));
        k.classList.remove('renaming');
        if (save && title && title !== old) saveConversationTitle(chatId, title);
        // what changed meanwhile (state, order) shows now
        renderConversationTabs(p);
    };
    field.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    field.addEventListener('blur', () => finish(true));
    // typing in the field is no click on the tab
    field.addEventListener('click', (e) => e.stopPropagation());
}

/**
 * The menu of a tab (right click, long press; wish of the user, 2026-11-30): mark it
 * read or unread (2026-12-10, instead of a dot on hover), rename it right in the tab, close it,
 * close the chats right of it, close all chats (the main chat's tab only). Closing sends a chat to the archive; the
 * main chat never closes. Deleting for good is no longer here (wish of the user, 2026-12-20): a closed chat is deleted in the block "Chats" of the bot's page.
 */
function openTabMenu(p, chatId, x, y) {
    const shown = [...p.el.convTabs.querySelectorAll('.conv-tab[data-chat]')].map((k) => /** @type {string} */ (/** @type {HTMLElement} */ (k).dataset.chat));
    const all = shown.filter((c) => isConversation(c));
    const right = all.filter((c) => shown.indexOf(c) > shown.indexOf(chatId));
    const own = isConversation(chatId);
    const ide = ideHandoverLabel(chatId);
    const entries = /** @type {[string, string, string, string?][]} */ ([
        isUnread(chatId) ? ['read', 'check', t('list.markRead')] : ['read', 'unread', t('list.markUnread')],
        ['flag', 'flag', t(isFlagged(chatId) ? 'list.unflag' : 'list.flag')],
        // side by side like VS Code (2026-12-10): into the other pane, made where there is none; and back to one
        canSplit() && ['split', 'split', t(panes.length > 1 ? 'conversation.toOtherSide' : 'conversation.split')],
        panes.length > 1 && ['unsplit', 'close', t('conversation.closeSplit')],
        own && ['rename', 'pencil', t('menu.renameConversation')],
        // the chat into the IDE of its machine, when one is set up there (wish of the user, 2026-12-10)
        ide && ['ide', 'monitor', ide],
        own && ['close', 'close', t('conversation.close')],
        right.length && ['close-right', 'close', t('conversation.closeRight')],
        // only on the main chat's tab, which stays open itself (wish of the user, 2026-12-25)
        !own && all.length && ['close-all', 'close', t('conversation.closeAll')],
    ].filter(Boolean));
    if (!entries.length) return;
    const buttons = entries.map(([action, icon, text, cls]) => {
        const b = menuButton(icon, text, cls);
        b.dataset.action = action;
        return b;
    });
    showRowMenu(() => rowHead(chatId), x, y, buttons, (action) => {
        if (action === 'read') { toggleUnread(chatId); renderReadDots(); }
        else if (action === 'flag') toggleFlag(chatId);
        else if (action === 'split') splitChat(chatId, p);
        else if (action === 'unsplit') endSplit(p);
        else if (action === 'rename') editTabTitle(p, chatId);
        else if (action === 'ide') void showInVscode(chatId, 'ide');
        else void closeConversations(action === 'close' ? [chatId] : action === 'close-right' ? right : all);
    }, true);
}

// A long press on a tab opens its menu as the finger lifts; the tap that ends it opens nothing
let tabHeld = false;
let tabPress = null;
let tabPointer = 'mouse';
el.panes.addEventListener('pointerdown', (ev) => { tabPointer = ev.pointerType; }, true);
el.panes.addEventListener('touchstart', (ev) => {
    clearTimeout(tabPress?.timer);
    tabPress = null;
    tabHeld = false;
    const k = /** @type {HTMLElement | null} */ (closest(ev, '.conv-tab[data-chat]'));
    const p = paneOf(ev);
    if (!k || !p || ev.touches.length !== 1) return;
    const touch = ev.touches[0];
    tabPress = { x: touch.clientX, y: touch.clientY, chat: /** @type {string} */ (k.dataset.chat), p, timer: setTimeout(() => { tabHeld = true; if (navigator.vibrate) navigator.vibrate(15); }, 500) };
}, { passive: true });
// held and then moved: the tab is dragged (chat.js), the strip does not scroll under the finger meanwhile
let tabDragging = false;
el.panes.addEventListener('touchmove', (ev) => {
    const touch = ev.touches[0];
    if (!tabPress) return;
    const moved = Math.abs(touch.clientX - tabPress.x) > 10 || Math.abs(touch.clientY - tabPress.y) > 10;
    if (tabHeld && !tabDragging && moved) tabDragging = startTouchDrag(tabPress.p, tabPress.chat);
    if (tabDragging) {
        if (ev.cancelable) ev.preventDefault();
        moveTouchDrag(touch.clientX);
        return;
    }
    if (moved) { clearTimeout(tabPress.timer); tabPress = null; }
}, { passive: false });
el.panes.addEventListener('touchend', (ev) => {
    clearTimeout(tabPress?.timer);
    if (tabDragging) {
        tabDragging = false;
        tabHeld = false;
        if (ev.cancelable) ev.preventDefault();
        endTouchDrag();
    } else if (tabPress && tabHeld) {
        // no click follows (prevented), so the mark goes here
        if (ev.cancelable) { ev.preventDefault(); tabHeld = false; }
        openTabMenu(tabPress.p, tabPress.chat, tabPress.x, tabPress.y);
    }
    setTimeout(() => { tabPress = null; }, 0);
});
// iOS may still cancel the touch of a long press: the menu opens all the same
el.panes.addEventListener('touchcancel', () => {
    clearTimeout(tabPress?.timer);
    if (tabDragging) { tabDragging = false; endTouchDrag(); }
    else if (tabPress && tabHeld) openTabMenu(tabPress.p, tabPress.chat, tabPress.x, tabPress.y);
    tabPress = null;
    tabHeld = false;
});
el.panes.addEventListener('contextmenu', (ev) => {
    const p = paneOf(ev);
    // a file's tab has its own menu (files.js)
    const fileTab = /** @type {HTMLElement | null} */ (closest(ev, '.conv-tab[data-file]'));
    if (fileTab && p) {
        ev.preventDefault();
        const m = /** @type {MouseEvent} */ (ev);
        openFileTabMenu(p, /** @type {string} */ (fileTab.dataset.file), m.clientX, m.clientY);
        return;
    }
    const k = /** @type {HTMLElement | null} */ (closest(ev, '.conv-tab[data-chat]'));
    if (!k || !p) return;
    ev.preventDefault();
    // a finger on it: lifting it opens the menu (touchend above); the long press reported as contextmenu (Android,
    // iPadOS) would open it a second time
    const m = /** @type {MouseEvent} */ (ev);
    if (!tabPress && !tabHeld && tabPointer !== 'touch') openTabMenu(p, /** @type {string} */ (k.dataset.chat), m.clientX, m.clientY);
});
el.panes.addEventListener('submit', (ev) => {
    const p = paneOf(ev);
    if (!p || ev.target !== p.el.composer) return;
    ev.preventDefault();
    sendMessage(p);
});
el.panes.addEventListener('input', (ev) => {
    const p = paneOf(ev);
    if (!p) return;
    if (ev.target === p.el.text) { textHeight(p); checkMention(p); saveDraft(p); }
    if (ev.target === p.el.csText) onChatSearchInput(p);
});
el.panes.addEventListener('click', (ev) => {
    const p = paneOf(ev);
    if (p && ev.target === p.el.text) checkMention(p);
});
// a chat left open through a long pause: offered on entering its input (pause-hint.js)
el.panes.addEventListener('focusin', (ev) => {
    const p = paneOf(ev);
    if (p && ev.target === p.el.text) offerPauseHint(p);
});
// blur does not bubble
el.panes.addEventListener('focusout', (ev) => {
    const p = paneOf(ev);
    if (!p || ev.target !== p.el.text) return;
    closeMention(p);
    // Dictated text goes where the cursor was, also after a tap on the checkmark took the focus
    p.caret = { start: p.el.text.selectionStart, end: p.el.text.selectionEnd, value: p.el.text.value };
});
el.panes.addEventListener('keydown', (ev) => {
    const p = paneOf(ev);
    if (!p) return;
    if (ev.target === p.el.text) {
        if (mentionKey(p, ev)) return;
        // Tab in the empty box takes Claude's guess for the next message, as in the Claude Code plugins
        if (ev.key === 'Tab' && !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey && acceptSuggestion(p)) { ev.preventDefault(); return; }
        // Escape in the field ends a dictation without text, as in Claude Code
        if (ev.key === 'Escape' && rec.pane === p && rec.recorder && rec.dictate) { ev.preventDefault(); ev.stopPropagation(); void stopRecording(false); return; }
        if (ev.key === 'Enter' && !ev.shiftKey && window.innerWidth > 760) { ev.preventDefault(); sendMessage(p); }
    }
    if (ev.target === p.el.csText) {
        if (ev.key === 'Enter') { ev.preventDefault(); stepChatSearch(p, 1); }
        if (ev.key === 'Escape') closeChatSearch(p);
    }
});
el.panes.addEventListener('paste', (ev) => {
    const p = paneOf(ev);
    if (!p || ev.target !== p.el.text) return;
    const files = [...(ev.clipboardData ? ev.clipboardData.files : [])];
    if (files.length) { ev.preventDefault(); addFiles(p, files); }
});
el.panes.addEventListener('change', (ev) => {
    const p = paneOf(ev);
    if (!p || ev.target !== p.el.fileInput) return;
    addFiles(p, [...p.el.fileInput.files]);
    p.el.fileInput.value = '';
});
// scroll does not bubble: catch it on the way down
el.panes.addEventListener('scroll', (ev) => {
    const p = paneOf(ev);
    if (!p || ev.target !== p.el.messages) return;
    const n = p.el.messages;
    p.follow = n.scrollHeight - n.scrollTop - n.clientHeight < 60;
    p.el.toBottom.hidden = p.follow;
    // within a screen of the top of what the app has of this chat: the older messages (e2e.js askOlderHistory)
    if (p.chatId && n.scrollTop < n.clientHeight && askOlderHistory(p.chatId)) loadingBar(p, true);
}, { capture: true, passive: true });
// Dropping files: they go to the chat of the pane
el.panes.addEventListener('dragover', (ev) => {
    if (paneOf(ev)) ev.preventDefault();
});
el.panes.addEventListener('drop', (ev) => {
    const p = paneOf(ev);
    if (!p) return;
    ev.preventDefault();
    if (p.chatId) addFiles(p, [...ev.dataTransfer.files]);
});
// The column next to the chat docks or gives way after resizing the window or the sidebar; at most once per frame
let layoutFrame = 0;
function relayout() {
    if (layoutFrame) return;
    layoutFrame = requestAnimationFrame(() => {
        layoutFrame = 0;
        paneActivated();
    });
}
window.addEventListener('resize', relayout);

// The desktop apps: the sidebar's right edge changes its width (CSS shows the handle only there)
function resizeSidebar(px) {
    const width = setSidebarWidth(px);
    if (width === SIDEBAR_PX) storage.remove(SIDEBAR_WIDTH_KEY);
    else storage.set(SIDEBAR_WIDTH_KEY, String(width));
    relayout();
}
el.sidebarResize.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const handle = el.sidebarResize;
    const left = el.app.getBoundingClientRect().left;
    handle.setPointerCapture(ev.pointerId);
    handle.classList.add('dragging');
    el.app.classList.add('sidebar-resizing');
    const move = (/** @type {PointerEvent} */ e) => resizeSidebar(e.clientX - left);
    const end = () => {
        handle.classList.remove('dragging');
        el.app.classList.remove('sidebar-resizing');
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
});
el.sidebarResize.addEventListener('dblclick', () => resizeSidebar(SIDEBAR_PX));
// The left edge of the column next to the chat changes its width the same way, a double click restores it. Pinned and
// over the chat it has a width each: over the chat it may be wider than the chat beside it would allow
const sidePinnedNow = () => el.app.classList.contains('side-docked');
function resizeSide(px) {
    const docked = sidePinnedNow();
    const width = docked ? setSideWidth(px, true) : setPanelWidth(px, true);
    const key = docked ? SIDE_WIDTH_KEY : PANEL_WIDTH_KEY;
    if (width === (docked ? INFO_PX : PANEL_PX)) storage.remove(key);
    else storage.set(key, String(width));
}
el.sideResize.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const handle = el.sideResize;
    const right = el.app.getBoundingClientRect().right;
    handle.setPointerCapture(ev.pointerId);
    handle.classList.add('dragging');
    el.app.classList.add('sidebar-resizing');
    const move = (/** @type {PointerEvent} */ e) => resizeSide(right - e.clientX);
    const end = () => {
        handle.classList.remove('dragging');
        el.app.classList.remove('sidebar-resizing');
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        relayout();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
});
el.sideResize.addEventListener('dblclick', () => resizeSide(sidePinnedNow() ? INFO_PX : PANEL_PX));
el.sideResize.addEventListener('keydown', (ev) => {
    const step = ev.key === 'ArrowLeft' ? 20 : ev.key === 'ArrowRight' ? -20 : 0;
    if (!step) return;
    ev.preventDefault();
    resizeSide(el.app.getBoundingClientRect().right - el.sideResize.getBoundingClientRect().left - 4 + step);
});
el.sidebarResize.addEventListener('keydown', (ev) => {
    const step = ev.key === 'ArrowLeft' ? -20 : ev.key === 'ArrowRight' ? 20 : 0;
    if (!step) return;
    ev.preventDefault();
    resizeSidebar(el.sidebarResize.parentElement.getBoundingClientRect().width + step);
});

// Dialogs: "Cancel"/"×", Escape and a click on the backdrop close them. The backdrop only counts if the pointer
// was also pressed there – otherwise selecting text that ends outside would close it.
for (const o of [el.editor, el.folderPicker, el.avatarPicker, el.gEditor, el.info, el.files, el.changes, el.terminal, el.browser, el.dashboard, el.vaultSide, el.knowledge, el.explain, el.personSide, el.chats, el.hookVault, el.rEditor, el.kEditor, el.detail, el.kImport, el.keyDialog, el.vscode, el.forward, el.secondOpinion, el.todos, el.report, el.textDialog, el.settingsDialog, el.settings, el.palette, el.shortcuts, el.docView]) {
    let pressedOnBackdrop = false;
    o.addEventListener('pointerdown', (ev) => { pressedOnBackdrop = ev.target === o; });
    o.addEventListener('click', (ev) => {
        const backdrop = ev.target === o && pressedOnBackdrop;
        pressedOnBackdrop = false;
        if (!backdrop && !control(ev, '[data-close]')) return;
        closeDialog(o);
    });
}
document.addEventListener('keydown', (ev) => {
    // the large view of several pictures of a message: the arrow keys page through them
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && pageImage(ev.key === 'ArrowLeft' ? -1 : 1)) { ev.preventDefault(); return; }
    if (ev.key !== 'Escape') return;
    if (!el.talk.hidden) { endTalk(); return; }
    if (!el.mictest.hidden) { closeMicTest(); return; }
    const large = document.getElementById('image-view');
    if (large && !large.hidden) { large.hidden = true; return; }
    if (closeVideo()) return;
    // the docked column is no dialog: its × folds it away, Escape leaves it
    const docked = el.app.classList.contains('info-docked');
    const filesDocked = el.app.classList.contains('files-docked');
    const todosDocked = el.app.classList.contains('todos-docked');
    const changesDocked = el.app.classList.contains('changes-docked');
    const explainDocked = el.app.classList.contains('explain-docked');
    const terminalDocked = el.app.classList.contains('terminal-docked');
    const browserDocked = el.app.classList.contains('browser-docked');
    const dashboardDocked = el.app.classList.contains('dashboard-docked');
    const chatsDocked = el.app.classList.contains('chats-docked');
    const vaultDocked = el.app.classList.contains('vault-docked');
    const knowledgeDocked = el.app.classList.contains('knowledge-docked');
    const personDocked = el.app.classList.contains('person-docked');
    for (const o of [el.docView, el.palette, el.shortcuts, el.textDialog, el.keyDialog, el.settingsDialog, el.settings, el.hookVault, el.rEditor, el.kEditor, el.kImport, el.detail, el.folderPicker, el.avatarPicker, el.editor, el.gEditor, el.info, el.files, el.changes, el.terminal, el.browser, el.dashboard, el.vaultSide, el.knowledge, el.explain, el.personSide, el.chats, el.vscode, el.forward, el.secondOpinion, el.todos, el.report]) {
        if ((o === el.todos && todosDocked) || (o === el.changes && changesDocked) || (o === el.explain && explainDocked) || (o === el.terminal && terminalDocked) || (o === el.browser && browserDocked) || (o === el.dashboard && dashboardDocked) || (o === el.chats && chatsDocked) || (o === el.vaultSide && vaultDocked) || (o === el.knowledge && knowledgeDocked) || (o === el.personSide && personDocked)) continue;
        // the bot's settings on its page go with the page
        if (o.hidden || (o === el.info && docked) || (o === el.files && filesDocked) || (o === el.editor && editorInline())) continue;
        closeDialog(o);
        return;
    }
});
// Phone: the detail dialogs are pages; back (arrow or swipe to the right) leaves the VS Code history for its list first.
// The settings are a tab like the repos and the status: the arrow leads back, a swipe does not.
for (const o of document.querySelectorAll('.overlay.page')) {
    const back = () => {
        if (o === el.talk) endTalk();
        else if (o === el.vscode && !el.vsBack.hidden) showVscodeList();
        else closeDialog(o);
    };
    // the empty #knowledge (its content is a block of the bot's page since 2026-12-10) has no back of its own
    o.querySelector('[data-page-back]')?.addEventListener('click', back);
    if (o === el.settings) continue;
    swipeBack(/** @type {HTMLElement} */ (o), {
        allowed: (ev) => !closest(ev, 'textarea, input, select, pre, table') && !(o === el.editor && editorInline()),
        // the pages lie on a backdrop, only their card moves
        moved: () => /** @type {HTMLElement} */ (o.querySelector('.dialog')),
        close: back,
    });
}
// The folder tree (files.js): the tools act on the selected folder, a row unfolds or opens, ⋯ and a long press open
// the row menu; the file page's buttons and the autosave of its text field
el.filesTree.addEventListener('click', treeClick);
setupTreeGestures();
el.filesNewFile.addEventListener('click', () => newEntry('file'));
el.filesNewFolder.addEventListener('click', () => newEntry('dir'));
el.filesUploadButton.addEventListener('click', () => pickUploads());
el.filesUpload.addEventListener('change', () => { void uploadChosen(el.filesUpload.files || []); });
el.filesRefresh.addEventListener('click', () => refreshTree());
el.fileTreeButton.addEventListener('click', showTreeFromPage);
el.fileEdit.addEventListener('click', toggleFileMode);
el.fileDownload.addEventListener('click', downloadOpenFile);
el.fileReload.addEventListener('click', reloadOpenFile);
el.fileCopy.addEventListener('click', copyOpenFile);
el.fileShare.addEventListener('click', shareOpenFile);
el.fileReveal.addEventListener('click', revealOpenFile);
el.fileClose.addEventListener('click', () => closeFilePage());
setupFilesPage();
// "Open in files" above a file shown large: the file in its bot's file manager, as if opened there
setFileOpener((path) => {
    const at = locateFile(path);
    return at && (() => openFileOf(at.botId, at.rel));
});
// "Open in the bot's browser" above an HTML page of a bot's folder (admins only, as the browser)
setBrowserOpener((path) => {
    const at = opensInBrowser(path) ? locateFile(path) : null;
    return at && (() => openHtmlInBrowser(at.botId, at.rel));
});
setupPackagePage();
// Entries of the chat's menu on the bot's page and in the group editor; closest: the tap can land on the icon or the label
for (const box of [el.infoActions, el.infoDanger]) {
    box.addEventListener('click', (ev) => {
        const k = closest(ev, '[data-action]');
        if (k) infoAction(k.dataset.action);
    });
}
// "New conversation", "Move to a conversation" and "Rename conversation" stand above the switches (the switches handle
// their own taps)
el.infoSwitches.addEventListener('click', (ev) => {
    const k = closest(ev, '[data-action="conversation_new"], [data-action="main_to_conversation"], [data-action="rename"], [data-action="restart"]');
    if (k) infoAction(k.dataset.action);
});
el.gActions.addEventListener('click', async (ev) => {
    const k = closest(ev, '[data-action]');
    const g = state.groupEditorGroup;
    if (!k || !g) return;
    if (!(await chatMenuAction('g:' + g.id, k.dataset.action, el.gActions))) return;
    if (k.dataset.action === 'favorite' || k.dataset.action === 'mute') el.gActions.replaceChildren(...chatMenuButtons('g:' + g.id, true));
    else closeDialog(el.gEditor);
});
el.textForm.addEventListener('submit', (ev) => { ev.preventDefault(); submitText(); });
// a click in the dialog must not close a menu below it: the git list waits there for the commit
el.textDialog.addEventListener('click', (ev) => ev.stopPropagation());
el.vsBack.addEventListener('click', showVscodeList);
el.vsAdopt.addEventListener('click', adoptVscodeSession);
el.vsShow.addEventListener('click', async () => { if (await showInVscode(vs.chatId, 'ide')) closeDialog(el.vscode); });
el.vsTerminal.addEventListener('click', async () => { if (await showInVscode(vs.chatId, 'terminal')) closeDialog(el.vscode); });
el.vsDesktop.addEventListener('click', async () => { if (await showInVscode(vs.chatId, 'desktop')) closeDialog(el.vscode); });

// Bot editor
el.editorRole.addEventListener('input', roleChanged);
el.editorArea.addEventListener('input', () => renderNameChips());
el.editorCanMessage.addEventListener('change', canMessageChanged);
el.editorModel.addEventListener('change', () => { el.editorModelCustom.hidden = el.editorModel.value !== 'custom'; if (!el.editorModelCustom.hidden) el.editorModelCustom.focus(); });
el.editorName.addEventListener('input', renderEditorAvatar);
for (const field of [el.editorArea, el.editorRole]) field.addEventListener('input', renderEditorAvatar);
el.editorImage.addEventListener('change', async () => {
    const d = el.editorImage.files && el.editorImage.files[0];
    if (!d) return;
    try { state.editorAvatar = await shrinkImage(d, AVATAR_EDGE, true); renderEditorAvatar(); editorChanged(); } catch (e) { el.editorError.textContent = e.message; el.editorError.hidden = false; }
    el.editorImage.value = '';
});
el.editorNameSuggest.addEventListener('click', () => requestSuggestion('name'));
el.editorRoleSuggest.addEventListener('click', () => requestSuggestion('role'));
el.editorAvatarChoose.addEventListener('click', () => openAvatarPicker());
el.editorAvatarAi.addEventListener('click', () => createAvatarWithAi());
document.getElementById('editor-avatar-setup')?.addEventListener('click', (ev) => { ev.preventDefault(); openImageModelSetup(); });
// Editing a bot saves every change by itself (editors.js editorChanged)
el.editorForm.addEventListener('input', editorChanged);
el.editorForm.addEventListener('change', editorChanged);
document.getElementById('editor-user-chrome')?.addEventListener('change', syncUserChromeSites);
el.editorForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitEditor();
});
el.editorMachine.addEventListener('change', () => { machineChanged(); renderVoiceChoice(); browserToolsMissing(); documentsMissing(); });
el.editorBrowserTools.addEventListener('change', browserToolsMissing);
document.getElementById('editor-documents')?.addEventListener('change', documentsMissing);
// The voice: the list follows the provider reading for the machine; the kind shows in its first entry
el.editorVoice.addEventListener('change', renderVoiceChoice);
el.editorVoiceName.addEventListener('change', chooseVoiceName);
el.editorVoiceTalk.addEventListener('change', chooseTalkVoice);
el.editorVoiceListen.addEventListener('click', listenToVoice);
el.editorFolder.addEventListener('input', folderTyped);
el.editorFolder.addEventListener('change', folderChanged);
el.editorRepoBotsOn.addEventListener('change', repoBotsToggled);
el.editorRepo.addEventListener('input', repoTyped);
el.editorRepo.addEventListener('change', repoChanged);
el.editorFolderBrowse.addEventListener('click', openFolderPicker);
el.pickerChoose.addEventListener('click', chooseFolder);
el.pickerCreate.addEventListener('click', createPickerFolder);
el.pickerNewName.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); createPickerFolder(); } });

// Group editor
el.gImage.addEventListener('change', async () => {
    const d = el.gImage.files && el.gImage.files[0];
    if (!d) return;
    try { state.groupAvatarData = await shrinkImage(d, AVATAR_EDGE, true); } catch { /* ignore */ }
    fillAvatar(el.gAvatar, { name: el.gName.value || 'G', avatar: state.groupAvatarData }, 'group');
    autosaved.group?.touch();
    el.gImage.value = '';
});
document.getElementById('group-avatar-ai')?.addEventListener('click', createGroupAvatarWithAi);
document.getElementById('group-avatar-setup')?.addEventListener('click', (ev) => { ev.preventDefault(); openImageModelSetup(); });
/** Sends the group as the editor holds it; false (with the reason shown) when it is not complete. */
function saveGroup() {
    const members = groupMemberIds();
    if (members.length < 2) { el.gError.textContent = t('group.chooseTwoBots'); el.gError.hidden = false; return false; }
    if (!el.gName.value.trim()) return false;
    el.gError.hidden = true;
    send({ type: 'group_save', group: { id: state.groupEditorGroup ? state.groupEditorGroup.id : '', name: el.gName.value.trim(), avatar: state.groupAvatarData, members, category: el.gCategory.value } });
    return true;
}
el.gForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (saveGroup()) closeDialog(el.gEditor);
});
// An existing group saves every change by itself; a new one is created with the button
autosaved.group = autosave(el.gForm, {
    closer: el.gEditor, enabled: () => !!state.groupEditorGroup, save: saveGroup,
    snapshot: () => JSON.stringify([el.gName.value.trim(), el.gCategory.value, state.groupAvatarData, groupMemberIds()]),
});

// Info panel
el.infoRoutineNew.addEventListener('click', () => openRoutineEditor(null));
// the same editor, already set to "only by webhook": a webhook is a routine that starts from outside
el.infoHookNew.addEventListener('click', () => openRoutineEditor(null, true));

// The version next to the name in the sidebar: what is new in it
el.brandVersion.textContent = VERSION;
el.brandVersion.addEventListener('click', openReleaseNotes);

// Routine editor
el.rKind.addEventListener('change', routineFields);
el.rModel.addEventListener('change', routineFields);
el.rChat.addEventListener('change', routineFields);
el.rHook.addEventListener('change', routineFields);
$('hook-vault-form').addEventListener('submit', (ev) => { ev.preventDefault(); saveHookVault(); });
el.rHookPayload.addEventListener('change', routineFields);
el.rTrigger.addEventListener('change', routineFields);
el.rCheck.addEventListener('input', routineFields);
el.rCommandOnly.addEventListener('change', routineFields);
el.rVault.addEventListener('change', routineFields);
/** Sends the routine as the editor holds it; false when it is not complete or its schedule not valid. */
function saveRoutineForm() {
    const routine = routineFromForm();
    if (typeof routine === 'string') {
        if (routine) { el.rError.textContent = routine; el.rError.hidden = false; }
        return false;
    }
    el.rError.hidden = true;
    send({ type: 'routine_save', routine });
    return true;
}
el.rForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (saveRoutineForm()) closeDialog(el.rEditor);
});
autosaved.routine = autosave(el.rForm, {
    closer: el.rEditor, enabled: () => !!state.routineEdit, save: saveRoutineForm,
    snapshot: () => JSON.stringify([el.rName.value.trim(), routineCron(), el.rPrompt.value.trim(), el.rEnabled.checked, el.rWake.checked, el.rModel.value, el.rModelBack.checked, el.rCheck.value.trim(), routineVaultChoice(), el.rNotify.checked, el.rCatchUp.checked, el.rRetry.checked, el.rChat.value, el.rCommandOnly.checked, el.rResultUrl.value.trim(), el.rTrigger.value, el.rHook.checked, el.rHookPayload.checked, el.rHookSigned.checked]),
});
el.rDelete.addEventListener('click', async () => {
    if (state.routineEdit && await confirmDialog(t('routine.deleteConfirm', { name: state.routineEdit.name }))) {
        send({ type: 'routine_delete', id: state.routineEdit.id });
        closeDialog(el.rEditor);
    }
});

// Knowledge: the dialog only closes when the backend answers with the new state; it shows errors itself
function sendKnowledge(frame) {
    const b = knowledgeBot();
    if (!b || !state.knowledgeSection) return;
    el.kError.hidden = true;
    state.knowledgeWaiting = true;
    send({ ...frame, botId: b.id, location: state.knowledgeSection.location }, responsibleMachine(b) || undefined);
}
el.kName.addEventListener('input', () => {
    // slug a-z0-9-; German umlauts are spelled out as usual (ä → ae)
    const s = el.kName.value.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9-]+/g, '-');
    if (s !== el.kName.value) el.kName.value = s;
});
const knowledgeFact = () => ({ name: el.kName.value.replace(/^-+|-+$/g, ''), type: el.kType.value, description: el.kDescription.value.trim(), text: el.kText.value.trim() });
el.kForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    sendKnowledge({ type: 'knowledge_save', fact: knowledgeFact(), oldName: state.knowledgeFact ? state.knowledgeFact.name : undefined });
});
// An existing fact saves every change by itself; the dialog stays (sendKnowledge would close it on the answer)
autosaved.knowledge = autosave(el.kForm, {
    closer: el.kEditor, enabled: () => !!state.knowledgeFact,
    snapshot: () => JSON.stringify(knowledgeFact()),
    save: () => {
        const fact = knowledgeFact();
        const b = knowledgeBot();
        if (!fact.name || !fact.text || !b || !state.knowledgeSection) return false;
        el.kError.hidden = true;
        send({ type: 'knowledge_save', fact, oldName: state.knowledgeFact.name, botId: b.id, location: state.knowledgeSection.location }, responsibleMachine(b) || undefined);
        // a renamed fact is that name from now on
        state.knowledgeFact = { ...state.knowledgeFact, ...fact };
        return true;
    },
});
el.kDelete.addEventListener('click', async () => {
    if (state.knowledgeFact && await confirmDialog(t('knowledge.forgetConfirm', { name: state.knowledgeFact.name }))) sendKnowledge({ type: 'knowledge_delete', name: state.knowledgeFact.name });
});

// "Import memory": an explicit action on a pasted text, not a setting, so it has its button; the bot's machine reads it
document.getElementById('knowledge-import-open').addEventListener('click', openKnowledgeImport);
document.getElementById('knowledge-import-copy').addEventListener('click', (ev) => {
    const button = /** @type {HTMLButtonElement} */ (ev.currentTarget);
    if (navigator.clipboard) navigator.clipboard.writeText(el.kImportPrompt.value).then(() => { button.textContent = t('pair.copied'); }, () => undefined);
    else el.kImportPrompt.select();
});
el.kImportForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const b = knowledgeBot();
    const text = el.kImportText.value.trim();
    if (!b || !text) return;
    importWaiting(true);
    send({ type: 'knowledge_import', botId: b.id, text }, responsibleMachine(b) || undefined);
});

// The tab "Knowledge": the search follows every key, the order is kept on this device
el.knowledgeSearch.addEventListener('input', () => searchKnowledge(el.knowledgeSearch.value));
el.knowledgeSort.addEventListener('change', () => sortKnowledge(el.knowledgeSort.value));
// The magnifiers in the heads of the blocks "Knowledge" and "Skills" (wish of the user, 2026-12-16): they show the search
// field and focus it; again, or Escape in an empty field, hides it and ends the search
for (const [button, box, input, search] of /** @type {[HTMLButtonElement, HTMLElement, HTMLInputElement, (v: string) => void][]} */ ([
    [el.knowledgeSearchButton, el.knowledgeSearchBox, el.knowledgeSearch, searchKnowledge],
    [el.skillSearchButton, el.skillSearchBox, el.skillSearch, searchSkills],
    [el.connectorSearchButton, el.connectorSearchBox, el.connectorSearch, searchConnectors],
    [el.routineSearchButton, el.routineSearchBox, el.routineSearch, searchRoutines],
])) {
    const show = (on) => {
        box.hidden = !on;
        button.setAttribute('aria-pressed', String(on));
        if (on) input.focus();
        else if (input.value) { input.value = ''; search(''); }
    };
    button.addEventListener('click', () => show(box.hidden));
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !input.value) { e.stopPropagation(); show(false); button.focus(); } });
}
el.skillSearch.addEventListener('input', () => searchSkills(el.skillSearch.value));
$('skill-add').addEventListener('click', openSkillOffers);
el.connectorSearch.addEventListener('input', () => searchConnectors(el.connectorSearch.value));
el.routineSearch.addEventListener('input', () => searchRoutines(el.routineSearch.value));
el.routineSort.addEventListener('change', () => sortRoutines(el.routineSort.value));

// Settings, with the blocks for notifications, devices and accounts
el.machineAdd.addEventListener('click', askMachineJoin);
el.settingsPlanMeter.addEventListener('change', savePlanMeterChoice);
watchSettingsTabs();
setupSettingsSearch();
setupInfoFind();
setupDetail();
setupTodosSearch();
setupFieldSaved();
document.addEventListener('openfolk:not-saved', (ev) => { if (/** @type {CustomEvent} */ (ev).detail.request === 'bot_save') botNotSaved(); });
watchMissionTabs();
watchStatusTabs();
el.settingsAutoRead.addEventListener('change', () => { setAutoRead(el.settingsAutoRead.checked); showSaved(); });
el.settingsDictation.addEventListener('change', () => { setDictation(el.settingsDictation.checked); showSaved(); });
el.settingsPauseMusic.addEventListener('change', () => { setPauseMusic(el.settingsPauseMusic.checked); showSaved(); });
el.settingsMicrophone.addEventListener('change', microphoneChosen);
el.settingsMictest.addEventListener('click', () => openMicTest());
el.mictestButton.addEventListener('click', micTestButton);
// one plugged in or out while the settings are open
navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (!el.settings.hidden) void renderMicrophones(); });
el.speechBarAuto.addEventListener('click', () => setAutoRead(!autoReadOn()));
el.pushAlways.addEventListener('change', () => { setPushAlways(el.pushAlways.checked); showSaved(); });
el.settingsTheme.addEventListener('change', () => {
    if (el.settingsTheme.value === 'auto') storage.remove(THEME_KEY);
    else storage.set(THEME_KEY, el.settingsTheme.value);
    applyTheme(el.settingsTheme.value);
    showSaved();
});
el.settingsBubble.addEventListener('click', (ev) => { const k = closest(ev, '.swatch'); if (k) chooseBubble(k.dataset.bubble); });
// the accent line per bot (#62): per device, saved at once
document.getElementById('settings-bot-accent')?.addEventListener('change', (ev) => { setBotAccent(/** @type {HTMLInputElement} */ (ev.target).checked); showSaved(); });
// hiding sections and bots for recordings (presentation.js); the page loads again
el.presentationOn.addEventListener('change', () => setPresenting(el.presentationOn.checked));
// marking single answers open or done (#117): per device, saved at once; "start open" only while marking is on
document.getElementById('settings-marks')?.addEventListener('change', (ev) => {
    const on = /** @type {HTMLInputElement} */ (ev.target).checked;
    setMarksOn(on);
    /** @type {HTMLInputElement} */ (document.getElementById('settings-marks-auto')).disabled = !on;
    showSaved();
});
document.getElementById('settings-marks-auto')?.addEventListener('change', (ev) => { setMarksAuto(/** @type {HTMLInputElement} */ (ev.target).checked); showSaved(); });
el.settingsLanguage.addEventListener('change', () => chooseLanguage(el.settingsLanguage.value));
el.settingsReadAloud.addEventListener('change', () => {
    chooseShared('readAloud', el.settingsReadAloud.value);
    renderAiServices();
});
el.settingsTalkMode.addEventListener('change', () => {
    chooseShared('talkMode', el.settingsTalkMode.value);
    renderAiServices();
});
// The voice conversation: the picture sends or stops, the microphone button holds, the end button ends
el.talkAvatarButton.addEventListener('click', tapTalk);
el.talkMic.addEventListener('click', toggleTalkMic);
el.talkEnd.addEventListener('click', () => endTalk());
el.aiAdd.addEventListener('click', () => openAiForm());
el.aiCancel.addEventListener('click', closeAiForm);
el.aiSave.addEventListener('click', saveAiKey);
el.aiProvider.addEventListener('change', aiPickChanged);
el.aiKey.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); saveAiKey(); } });
setupEnvSync();
setupVaultCare();
// The vault: a form per entry with its fields; "Add field" adds one more
el.vaultAdd.addEventListener('click', () => openVaultForm());
setupPasswordManagers();
el.vaultCancel.addEventListener('click', closeVaultForm);
el.vaultSave.addEventListener('click', () => saveVaultEntry());
el.vaultBots.addEventListener('change', vaultBotsChanged);
el.vaultFieldAdd.addEventListener('click', () => addVaultField());
el.vaultOtpAdd.addEventListener('click', addVaultOtp);
// The vault of a folder (its .env): a new variable with the button or Enter in its value
el.vaultFolderAdd.addEventListener('click', addFolderVar);
el.vaultFolderValue.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addFolderVar(); } });
el.vaultFolderSecret.addEventListener('change', folderSecretChanged);
el.vaultFolderSearch.addEventListener('input', searchFolderVars);
el.settingsVoiceLanguage.addEventListener('change', () => chooseShared('voiceLanguage', el.settingsVoiceLanguage.value));
el.settingsSpeechTerms.addEventListener('change', saveSpeechTerms);
el.settingsBotApproval.addEventListener('change', () => chooseShared('botApproval', el.settingsBotApproval.value));
el.settingsMissionsOpen.addEventListener('click', openMissionsPage);
// The tabs of "Agents": the team map, the routines and the marketplace
$('agents-tabs').addEventListener('click', (ev) => {
    const to = closest(ev, '[data-agents]')?.dataset.agents;
    if (to === 'team') openTeamPage();
    else if (to === 'routines') openRoutinesPage();
    else if (to === 'market') openMarketPage();
});
el.settingsLead.addEventListener('change', () => { chooseShared('lead', el.settingsLead.value); $('settings-lead-actions').hidden = !el.settingsLead.value; });
/** The lead of all bots chosen in Setup, if it is still there. */
const leadBot = () => state.bots.find((b) => b.id === el.settingsLead.value);
$('settings-lead-chat').addEventListener('click', () => { const b = leadBot(); if (b) openChat(b.id); });
// The setup of the first start once more: the lead's chat opens and its turn starts there (chief_setup)
$('settings-lead-setup').addEventListener('click', async () => {
    const b = leadBot();
    if (!b) return;
    const where = responsibleMachine(b);
    if (!where) { void alertDialog(t('settings.leadAsleep', { name: b.name })); return; }
    if (!(await confirmDialog(t('settings.leadSetupConfirm', { name: b.name })))) return;
    send({ type: 'chief_setup' }, where);
    openChat(b.id);
});
el.settingsExplain.addEventListener('change', () => chooseShared('explain', el.settingsExplain.checked));
document.getElementById('settings-voice-machines')?.addEventListener('click', openVoiceMachines);
for (const x of [el.settingsDigest, el.settingsDigestFrom, el.settingsDigestTo]) x.addEventListener('change', saveDigest);
el.settingsPushPreview.addEventListener('change', () => chooseShared('pushPreview', el.settingsPushPreview.value));
el.settingsGitPull.addEventListener('change', () => chooseShared('gitAutoPull', el.settingsGitPull.checked));
el.settingsTasksAutoTick.addEventListener('change', () => chooseShared('tasksAutoTick', el.settingsTasksAutoTick.checked));
el.settingsCelebrate.addEventListener('change', () => chooseShared('celebrate', el.settingsCelebrate.checked));
el.settingsJobQueue.addEventListener('change', () => chooseShared('jobQueue', el.settingsJobQueue.checked));

// Push
el.pushEnable.addEventListener('click', async () => {
    try {
        const permission = await requestPushPermission();
        if (permission === 'granted') await subscribePush();
        checkPush();
        renderPushSettings();
    } catch (e) {
        void alertDialog(t('push.enableFailed', { error: e.message }));
    }
});
takePushAnswer(location.href);
onNotificationOpen((url) => {
    const params = new URL(url, location.href).searchParams;
    // From another relay or account this device is signed in to: load the page in that one (core.js picks both)
    const relay = params.get('relay');
    const account = params.get('account') || 'main';
    if (relay && relay !== relayAddress() && deviceRelays().some((r) => r.url === relay)) {
        location.href = url;
        return;
    }
    if (account !== loadedAccount && deviceAccounts().some((a) => a.id === account)) {
        location.href = url;
        return;
    }
    takePushAnswer(url);
    const chat = params.get('chat');
    // a mission's approval: its page at the approval, once the missions are known (otherwise its chat, as before)
    const mission = params.get('mission');
    if (mission && state.missions.some((m) => m.id === mission)) return openMissionApproval(mission, params.get('approval') || '');
    if (!chat) return;
    // App started by tapping the notification: the bots are not there yet, the chat opens once they are
    // (a contact request is no chat of the list, but opens with its answers)
    if (allChats().includes(chat) || contactOf(chat)) openChat(chat);
    else state.openAfterBots = chat;
});


// ================================================================ Light / dark

// Light, dark or as the system: chosen under Settings › Appearance (settings-theme)
const THEMES = ['auto', 'light', 'dark'];
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme(value) {
    const theme = THEMES.includes(value) ? value : 'auto';
    if (theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    // color of the browser/status bar matching the actual appearance
    const dark = theme === 'dark' || (theme === 'auto' && systemDark.matches);
    document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#111b21' : '#f6f8fa');
}

systemDark.addEventListener('change', () => applyTheme(storage.get(THEME_KEY) || 'auto'));

// ================================================================ Language

// ================================================================ Language

/** Everything with text again in the new language: static HTML, menus, lists, the open chat and open dialogs. */
function rerenderLanguage() {
    applyI18n();
    applyTheme(storage.get(THEME_KEY) || 'auto');
    buildNewMenu();
    renderPageTitle();
    if (state.onlineKnown) setAgentStatus(state.online.length > 0);
    else el.agentStatus.querySelector('span').textContent = t(state.ws ? 'status.connecting' : 'status.disconnected');
    renderChatList();
    renderMachines();
    renderUsage();
    renderAccount();
    renderRelayChats();
    renderAssistants();
    renderGitTotal();
    for (const p of panes) {
        if (!p.chatId) continue;
        renderChatHeader(p);
        renderPinned(p);
        if (state.history[p.chatId]) renderHistory(p, []);
    }
    if (!el.settings.hidden) {
        renderSettings();
        renderPushSettings();
        renderVault();
        showE2eStatus();
    }
    showScanButtons();
    if (!el.info.hidden && state.infoBot) renderRoutines();
    if (!el.knowledge.hidden) renderKnowledge();
    if (!el.vscode.hidden) { if (vs.session) { renderVscodeSub(); renderVscodeAdoptButton(); } else showVscodeList(); }
}
document.addEventListener('openfolk:language', rerenderLanguage);

// ================================================================ Start

/** After this time in the background, coming back checks whether the connection is still alive. */
const HIDDEN_CHECK_MS = 20000;
let hiddenSince = document.hidden ? Date.now() : 0;
window.addEventListener('online', checkConnection);
// what was typed last is written after a pause (queue.js): a page hidden or left writes it now
window.addEventListener('pagehide', keepDrafts);
document.addEventListener('visibilitychange', () => {
    if (document.hidden) keepDrafts();
    if (document.hidden) hiddenSince = Date.now();
    else if (hiddenSince && Date.now() - hiddenSince >= HIDDEN_CHECK_MS) checkConnection();
    if (!document.hidden) hiddenSince = 0;
    reportPresence();
    if (!document.hidden) readWaitingAnswer();
    talkVisibility(document.hidden);
    if (document.hidden) micTestHidden();
    if (!document.hidden && state.signedIn) send({ type: 'wake_status' });
    if (!document.hidden && !state.ws && !state.rejected && credentials()) connect();
    // back in the app with open chats: they count as seen now
    if (!document.hidden && visibleChats().length) {
        for (const id of visibleChats()) markSeen(id);
        renderChatList();
    }
});

// Whether a desktop is in use (activity.js); passive and cheap, most events only record a time
for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) window.addEventListener(type, noteInput, { capture: true, passive: true });

applyI18n();
// the app is up: boot.js no longer reloads the page
window.openfolkStarted = true;
applyTheme(storage.get(THEME_KEY) || 'auto');
showScanButtons();
// the widths dragged with a mouse: the desktop apps and the web app with a mouse (wish of the user, 2026-11-30)
if (platformKind === 'desktop' || window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    setSidebarWidth(Number(storage.get(SIDEBAR_WIDTH_KEY)) || SIDEBAR_PX);
    setSideWidth(Number(storage.get(SIDE_WIDTH_KEY)) || INFO_PX);
    setPanelWidth(Number(storage.get(PANEL_WIDTH_KEY)) || PANEL_PX);
}
// not paneActivated(): that would drop ?chat= from the address before the panes are restored
layoutPanes();
buildNewMenu();
el.agentStatus.querySelector('span').textContent = t('status.connecting');
// The list as last seen on this device, at once; until the machines and their bots are there, without one it says it is loading
// the plans' bars in the head too (list.js renderUsage draws them)
if (loadListCache()) renderUsage();
renderChatList();
// voice messages an earlier page could not finish
void loadKept();
// A setup link is for the desktop app: its page hands the link over instead of signing in
if (!showSetupLanding()) e2eStart().finally(connect);

