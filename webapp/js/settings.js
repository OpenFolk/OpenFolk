/* OpenFolk web app: settings (appearance, language, autologin per machine, entry to notifications and devices). */
import { noteField, showSaved } from './field-saved.js';
import { resetSettingsSearch } from './settings-search.js';
import { BACKEND_LANGUAGE_KEY, LANGUAGE_KEY, i18n, isLanguage, locale, readSetting, resolveLanguage, setLanguage, t, tn, writeSetting } from './i18n.js';
import { renderKeySettings } from './shortcuts.js';
import { PAUSE_HINT_CHOICES, PAUSE_HINT_TOKENS } from './pause-hint.js';
import { $, BUBBLE_DEFAULT, BUBBLE_KEY, PROTOCOL_VERSION, SUPPORT_MAIL, THEME_KEY, el, md, node, sortMachines, state, storage, toast } from './core.js';
import { botAccentOn } from './bot-accent.js';
import { renderPresentation } from './presentation.js';
import { marksAutoOn, marksOn } from './chat-features.js';
import { clockTime, e2e, knowsEngine, modelsOf, responsibleMachine, send, upper, wearLevels } from './e2e.js';
import { openChat } from './chat.js';
import { RELAY_VERSION_SINCE, askAutologon, clashText, machineCan, relayStatus, renderMachines, strayClashes } from './machines.js';
import { makeSortable, sorting } from './sortable.js';
import { setShowAllAccounts } from './others.js';
import { qrSvg } from './qr-login.js';
import { addPasswordManager, managersToAdd, toolsEmptyLine } from './password-managers.js';
import { askSignIns, renderSignIns, signInCount, signInsPart } from './claude-signins.js';
import { mcpServersPart } from './mcp-servers.js';
import { askCodexSignIns, codexSignInCount, codexSignInsPart, renderCodexSignIns } from './codex-signins.js';
import { layoutPanes } from './panes.js';
import { desktopPauseMusic, desktopUpdates, desktopVersion, focusFirst, iosBrowserTab, platformKind, relayAddress, relayHost } from './platform.js';
import { loadPushSettings } from './push.js';
import { loadAccounts } from './accounts.js';
import { relayClaimForm } from './relay-claim.js';
import { relayLeaveBlock, relayOrderBlock } from './relay-order.js';
import { askAssistants, renderAssistants } from './assistants.js';
import { closeSettingsDialog, openSettingsDialog, rowButton, rowTrash, withoutVersion } from './menus.js';
import { copyRow, pickFolderOn } from './editors.js';
import { autoReadOn, cloudProvider, readAloudChoice } from './read-aloud.js';
import { canRecord, chosenMicrophone, dictationOn, microphones, pauseMusicOn, setMicrophone } from './voice.js';
import { VERSION } from './release.js';
import { alertDialog, confirmDialog } from './dialogs.js';
import { renderVault } from './vault.js';
import { loadUsage } from './usage.js';
import { loadHosting } from './hosting.js';
import { renderPlanMeterChoice } from './list.js';
import { refreshTeamMap } from './team-map.js';
import { explainChanged } from './explain.js';
import { foldListsNow, resetClampLists } from './clamp-list.js';
import { terminalSettingsChanged } from './terminal.js';
import { claudeSignInNote, serverLogin, startClaudeSignIn } from './welcome.js';

// ================================================================ Settings

/** Machines whose autologin is being switched (until their backend reports the new state). */
const autologonPending = new Set();

/** Saves waiting for their backend's answer: machine names, '*' for the shared settings; the answer shows a toast. */
const savePending = new Set();

/** A backend answered with its settings: if this page asked for the change, it is saved. */
export function settingsSaved(key) {
    if (savePending.delete(key)) showSaved();
}

/** A save was refused (the error says why): no toast for it. */
export function settingsSaveFailed() {
    savePending.clear();
}

/** The swatch of the color in use is marked. */
function renderBubbleChoice() {
    const current = document.documentElement.dataset.bubble || BUBBLE_DEFAULT;
    for (const k of el.settingsBubble.querySelectorAll('.swatch')) k.setAttribute('aria-checked', String(/** @type {HTMLElement} */ (k).dataset.bubble === current));
}

/** Color of the own messages: per device, in the browser's storage only. */
export function chooseBubble(name) {
    if (!name || name === BUBBLE_DEFAULT) {
        delete document.documentElement.dataset.bubble;
        storage.remove(BUBBLE_KEY);
    } else {
        document.documentElement.dataset.bubble = name;
        storage.set(BUBBLE_KEY, name);
    }
    renderBubbleChoice();
    showSaved();
}

/**
 * Setup as a panel of the chat menu (its tab "Setup", wish of the user, 2026-12-10): the same page, only in the column
 * next to the chat (pinned) or as a panel over it, with the chat menu's tabs on top; on the phone a page with "Back".
 */
export function openSettingsInSide() {
    inSideNext = true;
    openSettings();
}

/** Set by openSettingsInSide for the one call of openSettings that follows. */
let inSideNext = false;

/** Whether Setup is open as a panel of the chat menu. */
export const settingsInSide = () => !el.settings.hidden && el.settings.classList.contains('in-side');

export function openSettings() {
    // from the tab bar, the palette or a link: the page of its own, also when the chat menu showed it before
    el.settings.classList.toggle('in-side', inSideNext);
    inSideNext = false;
    // Only an iPhone or iPad in a Safari tab needs the notes on the home screen app
    for (const note of el.settings.querySelectorAll('.ios-hint')) /** @type {HTMLElement} */ (note).hidden = !iosBrowserTab();
    renderBubbleChoice();
    renderPresentation();
    /** @type {HTMLInputElement} */ (document.getElementById('settings-bot-accent')).checked = botAccentOn();
    /** @type {HTMLInputElement} */ (document.getElementById('settings-marks')).checked = marksOn();
    const auto = /** @type {HTMLInputElement} */ (document.getElementById('settings-marks-auto'));
    auto.checked = marksAutoOn();
    auto.disabled = !marksOn();
    renderPlanMeterChoice();
    renderKeySettings();
    askAssistants();
    el.settingsTheme.value = storage.get(THEME_KEY) || 'auto';
    el.settingsAutoRead.checked = autoReadOn();
    el.settingsDictation.checked = dictationOn();
    el.settingsPauseMusic.checked = pauseMusicOn();
    /** @type {HTMLElement} */ (document.getElementById('settings-pause-music-row')).hidden = !desktopPauseMusic;
    void renderMicrophones();
    el.settingsLanguage.value = readSetting(LANGUAGE_KEY);
    // Query the state fresh: the backend caches it for up to a minute, a password stored just now would be missing
    // Only machines that reported they can: an unknown one is asked once it reports (connection.js, #112)
    for (const h of state.online) if (state.capabilities[h]?.autologon === true) send({ type: 'machine_autologon' }, h);
    // Answered for the main account only; then "Add machine" and "Log out" for joined machines appear
    send({ type: 'machine_tokens' });
    askSignIns();
    askCodexSignIns();
    renderMachineJoin(null);
    renderSettings();
    renderVault();
    loadUsage();
    loadHosting();
    loadPushSettings();
    loadDevices();
    loadAccounts();
    jumpedTo = null;
    resetSettingsSearch();
    resetClampLists();
    el.settings.hidden = false;
    layoutPanes();
}

// ---------------------------------------------------------------- Tabs: anchors to the blocks

/** The headings of the groups and blocks this device shows; the palette's hits lead to them. */
export function settingsHeadings() {
    return /** @type {HTMLElement[]} */ ([...el.settings.querySelectorAll('.dialog h2, .dialog h3')])
        .filter((h) => !h.parentElement.closest('[hidden]:not(#settings)'));
}

/**
 * The headings of the groups shown, one tab each (wish of the user, 2026-12-17: seven groups instead of fifteen blocks);
 * a group whose blocks are all hidden on this device has none.
 */
function groupHeadings() {
    return /** @type {HTMLElement[]} */ ([...el.settings.querySelectorAll('.dialog .settings-group h2')])
        .filter((h) => !h.parentElement.closest('[hidden]:not(#settings)') && groupShows(/** @type {HTMLElement} */ (h.parentElement)));
}

/** Whether a group has something shown besides its heading. @param {HTMLElement} group */
const groupShows = (group) => [...group.children].some((c) => c.tagName !== 'H2' && !(/** @type {HTMLElement} */ (c).hidden));

/** The headings behind the tabs, in their order. */
let tabHeads = [];
/** The block a tab jumped to: marked until the user scrolls, because a short last block never reaches the top. */
let jumpedTo = null;
let tabsFrame = 0;

/** Tabs for the blocks shown right now; blocks appear and go with the answers of the backends and the relay. */
function renderSettingsTabs() {
    tabsFrame = 0;
    if (el.settings.hidden) return;
    const heads = groupHeadings();
    // a group without anything shown hides its heading as well
    for (const g of /** @type {NodeListOf<HTMLElement>} */ (el.settings.querySelectorAll('.dialog .settings-group'))) g.classList.toggle('settings-group-empty', !groupShows(g));
    const same = heads.length === tabHeads.length && heads.every((h, i) => h === tabHeads[i] && h.textContent === el.settingsTabs.children[i]?.textContent);
    if (!same) {
        tabHeads = heads;
        el.settingsTabs.replaceChildren(...heads.map((h) => {
            const b = node('button', 'conv-tab', h.textContent);
            b.type = 'button';
            b.addEventListener('click', () => {
                jumpedTo = h;
                h.scrollIntoView({ block: 'start' });
                markSettingsTab();
            });
            return b;
        }));
    }
    markSettingsTab();
}

/** Marks the tab of the block at the top, at the end of the page the last one; keeps it in sight in the tab row. */
function markSettingsTab() {
    const box = /** @type {HTMLElement} */ (el.settings.querySelector('.dialog'));
    const top = box.getBoundingClientRect().top;
    let on = tabHeads[0];
    if (jumpedTo && tabHeads.includes(jumpedTo)) on = jumpedTo;
    else if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2) on = tabHeads.at(-1);
    else for (const h of tabHeads) if (h.getBoundingClientRect().top - top <= 48) on = h;
    const row = el.settingsTabs;
    tabHeads.forEach((h, i) => {
        const b = /** @type {HTMLElement} */ (row.children[i]);
        b.classList.toggle('on', h === on);
        if (h !== on) return;
        if (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
    });
}

/** Once at the start: the tabs follow the blocks shown and the scrolling. */
export function watchSettingsTabs() {
    const later = () => { tabsFrame ||= requestAnimationFrame(renderSettingsTabs); };
    new MutationObserver(later).observe(el.settings, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    const box = /** @type {HTMLElement} */ (el.settings.querySelector('.dialog'));
    box.addEventListener('scroll', () => { if (!tabsFrame) tabsFrame = requestAnimationFrame(() => { tabsFrame = 0; markSettingsTab(); }); }, { passive: true });
    // the user scrolls by hand: the block at the top counts again
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) box.addEventListener(type, () => { jumpedTo = null; }, { passive: true });
}

/** The settings, scrolled to one of their blocks (notifications, devices, accounts). */
export function openSettingsAt(block) {
    // Setup open in the chat menu stays there
    if (!settingsInSide()) openSettings();
    block.scrollIntoView({ block: 'start' });
}

/** The settings of one machine, opened at one of its blocks (in the settings dialog while the machine is awake). */
function openMachineSettingsAt(host, selector) {
    openSettingsAt(el.settingsMachines);
    if (!state.online.includes(host) || !state.machineSettings[host]) return;
    openMachineForm(host);
    el.machineForm.querySelector(selector)?.scrollIntoView({ block: 'start' });
}

/** The machine whose settings the dialog shows; '' while closed. */
let machineOpen = '';

/**
 * "Settings of this machine" in the settings dialog (wish of the user, 2026-12-10: what opens from the settings is a
 * pop-up, on the phone a page; until then a fold inside the list of machines).
 */
function openMachineForm(host) {
    machineOpen = host;
    fillMachineForm();
    openSettingsDialog(`${t('settings.machineMore')} · ${upper(host)}`, el.machineForm);
}

function fillMachineForm() {
    const ms = state.machineSettings[machineOpen];
    if (ms) el.machineForm.replaceChildren(machineForm(machineOpen, ms));
    // a new name for the machine shows in the title at once
    if (!el.machineForm.hidden) el.settingsDialogTitle.textContent = `${t('settings.machineMore')} · ${upper(machineOpen)}`;
}

/** A new state of the machines: the open dialog follows; a machine gone asleep closes it, a closed one is forgotten. */
function refreshMachineForm() {
    if (!machineOpen) return;
    if (el.machineForm.hidden || !state.online.includes(machineOpen) || !state.machineSettings[machineOpen]) {
        if (!el.machineForm.hidden) closeSettingsDialog(el.machineForm);
        machineOpen = '';
        return;
    }
    fillMachineForm();
}

/** At "Pushing with git" (a clone that lacked credentials leads here). */
export const openGitSettings = (host) => openMachineSettingsAt(host, '.settings-git');

/**
 * The microphones of this device (#129). Their names are only known once the microphone was allowed: until then the
 * list offers to ask for it. A chosen one that is not plugged in stays chosen and says so.
 */
export async function renderMicrophones(ask = false) {
    el.settingsMicrophoneRow.hidden = el.settingsMictestRow.hidden = !canRecord();
    if (!canRecord()) return;
    let list = [];
    try {
        list = await microphones(ask);
    } catch (e) {
        if (ask) toast(t('voice.noMicrophone', { error: /** @type {Error} */ (e).message }), 5000);
    }
    const chosen = chosenMicrophone();
    const select = el.settingsMicrophone;
    const option = (value, label) => {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', label));
        o.value = value;
        select.appendChild(o);
    };
    select.replaceChildren();
    option('', t('settings.microphoneDefault'));
    for (const m of list) option(m.id, m.label);
    if (chosen && !list.some((m) => m.id === chosen.id)) option(chosen.id, list.length ? t('settings.microphoneGone', { name: chosen.label }) : chosen.label);
    if (!list.length) option(ASK_MICROPHONES, t('settings.microphoneAsk'));
    select.value = chosen?.id ?? '';
}

/** The entry of the list that asks for the microphone, to learn the names. */
const ASK_MICROPHONES = 'ask';

/** A choice in the list of microphones. */
export function microphoneChosen() {
    const o = el.settingsMicrophone.selectedOptions[0];
    if (!o || o.value === ASK_MICROPHONES) {
        void renderMicrophones(true);
        return;
    }
    // the name without "(not connected)" stays the stored one
    if (o.value !== chosenMicrophone()?.id) setMicrophone(o.value ? { id: o.value, label: o.textContent || '' } : null);
    showSaved();
}

/** At the voice setup (the microphone of a bot whose machine cannot transcribe leads here, #75). */
export const openVoiceSettings = (host) => openMachineSettingsAt(host, '.settings-voice-setup');

/** "Speech recognition per machine" in the group Voice: the one machine awake at its voice part, else the list of machines. */
export function openVoiceMachines() {
    const awake = state.online.filter((h) => state.machineSettings[h]);
    if (awake.length === 1) openVoiceSettings(awake[0]);
    else openSettingsAt(el.settingsMachines);
}

/** The devices block: the list, the end-to-end key and the second factor, fresh from the relay. */
function loadDevices() {
    el.deviceList.replaceChildren(node('li', 'empty-small', t('common.loading')));
    showE2eStatus();
    renderPairLink(null);
    el.totpTitle.hidden = el.totpBox.hidden = true;
    send({ type: 'devices' });
    send({ type: 'totp_status' });
}

/**
 * Moving from the relay embedded in a backend to one on a server (booked, or one's own with its setup code), only while
 * a machine runs it, and the way back from a claimed one.
 */
function renderRelayClaim() {
    const form = relayClaimForm(renderRelayClaim);
    el.relayClaimBox.hidden = !form;
    // the form lives in the settings dialog; its button in the block opens it
    el.relayClaimForm.replaceChildren(...(form ? [form] : []));
    if (!form && !el.relayClaimForm.hidden) closeSettingsDialog(el.relayClaimForm);
    el.relayClaimOpen.onclick = () => openSettingsDialog(t('relayClaim.title'), el.relayClaimForm);
    for (const [box, block] of /** @type {const} */ ([[el.relayOrderBox, relayOrderBlock(renderRelayClaim)], [el.relayLeaveBox, relayLeaveBlock(renderRelayClaim)]])) {
        box.hidden = !block;
        box.querySelector('.relay-order, .relay-leave')?.remove();
        if (block) box.append(block);
    }
}

/**
 * Draws a part of Setup anew without moving what the user is looking at: a machine that comes or goes adds or removes
 * its rows further up, and iOS does not hold the place by itself.
 * @param {() => void} draw
 */
function keepingPlace(draw) {
    const box = /** @type {HTMLElement} */ (el.settings.querySelector('.dialog'));
    if (el.settings.hidden || !box.scrollTop) return draw();
    const top = box.getBoundingClientRect().top;
    // the machine's entry at the upper edge first, then what follows below the edge
    const marks = /** @type {HTMLElement[]} */ ([...box.querySelectorAll('h2, h3, .settings-group > *, [id] > [data-host]')])
        .map((e) => ({ e, list: e.dataset.host ? e.parentElement?.id : '', host: e.dataset.host, r: e.getBoundingClientRect() }))
        .filter(({ host, r }) => r.height && (r.top >= top || (host && r.bottom > top)))
        .sort((a, b) => a.r.top - b.r.top);
    draw();
    // a long list drawn anew is whole until its observer folds it: fold it before measuring, or the page moves by the
    // folded rows with every drawing (more than four machines, a browser that does not hold the place itself)
    foldListsNow(el.settings);
    for (const { e, list, host, r } of marks) {
        // the entries of the machines are new elements after drawing
        const now = e.isConnected ? e : list ? [...(document.getElementById(list)?.children || [])].find((c) => /** @type {HTMLElement} */ (c).dataset.host === host) : null;
        const after = now?.getBoundingClientRect();
        if (!after?.height) continue;
        const moved = after.top - r.top;
        // only when needed: setting it ends the momentum of a swipe
        if (Math.abs(moved) >= 1) box.scrollTop += moved;
        return;
    }
}

export const renderSettings = () => keepingPlace(drawSettings);

function drawSettings() {
    // while a machine is dragged, a new state of the machines waits for the drop (which draws it all anew)
    if (sorting(el.settingsMachines)) return;
    renderSignIns();
    renderCodexSignIns();
    const st = state.machineStatus;
    // A machine bound to an account by a setup link is that person's: it leaves with the account, not from this list
    const joined = (state.machineTokens || []).filter((x) => !x.account).map((x) => x.machine);
    const known = new Set([...state.online, ...(st ? Object.keys(st.hosts || {}) : []), ...joined]);
    const hosts = sortMachines(new Set([...known, ...strayClashes(known)]));
    el.machineAddRow.hidden = !state.machineTokens || !state.online.length;
    el.settingsMachines.innerHTML = '';
    if (!hosts.length) el.settingsMachines.appendChild(node('li', 'empty-small', t('settings.noMachine')));
    // the order is a shared setting: a backend must be awake to take it
    const movable = hosts.length > 1 && state.online.length > 0;
    el.settingsMachines.classList.toggle('movable', movable);
    if (movable) makeSortable(el.settingsMachines, { item: 'li[data-host]', key: (li) => li.dataset.host || '', onEnd: saveMachineOrder });
    for (const h of hosts) {
        const connected = state.online.includes(h);
        const available = machineCan(h, 'autologon');
        const auto = connected && available ? state.autologon[h] : null;
        const pending = autologonPending.has(h);
        const li = node('li', '');
        li.dataset.host = h;
        if (movable) li.appendChild(machineGrip(h));
        const label = document.createElement('label');
        label.className = 'check';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = Boolean(auto && auto.on);
        // Switching off always works, switching on only with a stored password
        box.disabled = !auto || pending || Boolean(state.shuttingDown[h]) || (!auto.on && !auto.password);
        box.addEventListener('change', async () => {
            const on = box.checked;
            box.checked = !on;
            if (!(await askAutologon(h, on))) return;
            autologonPending.add(h);
            renderSettings();
        });
        label.append(box, node('strong', '', upper(h)), node('span', '', t('settings.autologon')));
        const clash = connected ? '' : clashText(h);
        if (clash) li.classList.add('machine-clash');
        // turned away under another machine's name: why it is away and the way out, instead of "asleep"
        const hint = clash ? clash
            : !connected ? t('settings.autologonAsleep')
            : !available ? t('settings.autologonUnavailable')
            : pending ? t('settings.autologonSwitching')
                : !auto ? t('settings.autologonQuerying')
                    : !auto.on && !auto.password ? t('settings.autologonNoPassword')
                        : auto.on ? t('settings.autologonOn') : t('settings.autologonOff');
        li.append(label, node('span', 'settings-hint', hint));
        if (joined.includes(h)) li.appendChild(machineLogout(h));
        const ms = connected ? state.machineSettings[h] : null;
        if (ms) {
            const open = rowButton('sliders', t('rowOpen.settingsOf', { name: upper(h) }), 'settings-machine-open');
            open.dataset.host = h;
            open.addEventListener('click', () => openMachineForm(h));
            li.appendChild(open);
        }
        el.settingsMachines.appendChild(li);
    }
    refreshMachineForm();
    renderAgents(hosts);
    renderSharedSettings();
    renderRelayClaim();
    renderAbout();
}

/** The grip a machine is dragged by (sortable.js); the arrow keys move it too. */
function machineGrip(host) {
    const grip = node('button', 'round machine-grip');
    grip.type = 'button';
    grip.dataset.sortHandle = '';
    grip.title = t('settings.machineMove');
    grip.setAttribute('aria-label', t('settings.machineMoveOne', { machine: upper(host) }));
    grip.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/></svg>';
    return grip;
}

/**
 * A machine dropped in a new place: the order goes to every machine awake as a shared setting and applies to every
 * list of machines at once. Machines not shown here keep their place behind the ones shown.
 * @param {string[] | null} order
 */
function saveMachineOrder(order) {
    if (order) {
        const rest = (state.settings?.machineOrder || []).filter((h) => !order.includes(h));
        const machineOrder = [...order, ...rest];
        state.settings = { ...state.settings, machineOrder };
        chooseShared('machineOrder', machineOrder);
    }
    renderMachines();
}

/**
 * The coding agents of every machine that is awake, first in "AI services", shown like the API keys below them (wish
 * of the user, 2026-12-10): a row per engine switched on with its sign-in and state, "Change" opens its settings in the
 * settings dialog, "Remove" switches it off, "Add" switches on another. The machine's name only with several.
 */
function renderAgents(hosts) {
    const awake = hosts.filter((h) => state.online.includes(h) && state.machineSettings[h]);
    el.settingsAgents.replaceChildren();
    if (!awake.length) el.settingsAgents.appendChild(node('p', 'hint', t('ai.agentsAsleep')));
    for (const h of awake) {
        const box = node('div', 'settings-agents-machine');
        box.dataset.host = h;
        if (awake.length > 1) box.appendChild(node('strong', 'settings-agents-name', upper(h)));
        agentsList(h, state.machineSettings[h], box);
        el.settingsAgents.appendChild(box);
    }
    refreshEngineForm();
}

/** Backends before the choice report neither `disabledEngines` nor `engineKeys`: then Claude alone, nothing to add or remove. */
const engineChoice = (ms) => Array.isArray(ms.settings.disabledEngines) && Boolean(ms.engineKeys);

/** The engines a machine's backend knows. */
const enginesOf = (ms) => ENGINES.filter((e) => knowsEngine(ms.settings, e));

/** The engines switched on on a machine, in the order of the settings. */
const enginesOn = (ms) => (engineChoice(ms) ? enginesOf(ms).filter((e) => !ms.settings.disabledEngines.includes(e)) : ['claude']);

/** How the user's own endpoint stands: the engines' words, but for what they would say wrongly about a server. */
function endpointState(s, status) {
    if (!s.endpointUrl) return t('settings.endpointNoUrl');
    return t(status === 'ready' ? 'settings.engineReady' : status === 'sign_in' ? 'settings.endpointKey' : status === 'missing' ? 'settings.endpointGone'
        : status === 'fetching' ? 'settings.engineFetching' : 'settings.engineChecking');
}

/** The second line of an engine's row: how it signs in, and whether it is ready. */
function engineLine(host, ms, engine) {
    const s = ms.settings;
    const status = ((state.setupPerMachine[host] || {}).engines || {})[engine];
    const ready = t(status === 'ready' ? 'settings.engineReady' : status === 'sign_in' ? (claudeExpired(host, engine) ? 'settings.engineExpired' : 'settings.engineSignIn')
        : status === 'missing' ? 'settings.engineMissing' : status === 'fetching' ? 'settings.engineFetching' : 'settings.engineChecking');
    if (engine === 'opencode') return `${t('ai.engineFree')} · ${ready}`;
    if (OWN_SETUP[engine]) return `${t('ai.engineOwnSetup')} · ${ready}`;
    if (engine === 'endpoint') return s.endpointUrl ? `${s.endpointUrl.replace(/^https?:\/\//, '')} · ${endpointState(s, status)}` : endpointState(s, status);
    const claude = engine === 'claude';
    const stored = engine === 'langdock' ? Boolean(ms.engineKeys?.langdock) : claude ? ms.anthropicKey : Boolean(ms.engineKeys?.[engine]);
    const auth = engine === 'langdock' ? 'apikey' : (claude ? s.claudeAuth : (s.engineAuth || {})[engine]) || 'subscription';
    const how = t(auth === 'both' ? 'ai.authBoth' : auth === 'apikey' ? 'ai.authKey' : 'ai.authSubscription');
    // several own sign-ins (their list is in the engine's dialog): how many, so the row shows there are more
    const count = claude ? signInCount(host) : engine === 'codex' ? codexSignInCount(host) : 0;
    const days = claude && status === 'ready' && auth !== 'apikey' ? claudeEndsIn(host) : 0;
    const more = (count > 1 ? ` · ${t('ai.signInsCount', { n: count })}` : '') + (days ? ` · ${tn('settings.engineEnds', days)}` : '');
    return auth !== 'subscription' && !stored ? `${how} · ${t('ai.keyMissing')}` : `${how} · ${ready}${more}`;
}

/**
 * The second lines of the engines' rows anew (a new list of sign-ins changes their count), without drawing the page or
 * the open dialog anew: a form being filled in there keeps what was typed.
 */
export function refreshAgentLines() {
    for (const li of /** @type {NodeListOf<HTMLElement>} */ (el.settingsAgents.querySelectorAll('.settings-agents-machine[data-host] li[data-engine]'))) {
        const host = /** @type {HTMLElement} */ (li.closest('[data-host]')).dataset.host || '';
        const ms = state.machineSettings[host];
        const line = li.querySelector('.settings-engine-line');
        if (ms && line) line.textContent = engineLine(host, ms, li.dataset.engine || '');
    }
}

/** Days until Claude's sign-in on the machine ends, in its last week (#131); 0 = longer, over or not known. */
function claudeEndsIn(host) {
    const ends = Date.parse(state.setupPerMachine[host]?.claudeExpires || '');
    const days = Math.ceil((ends - Date.now()) / 86400000);
    return days > 0 && days <= 7 ? days : 0;
}

/** Claude's sign-in on the machine expired: a turn failed on it although the stored login looked fine. */
const claudeExpired = (host, engine) => engine === 'claude' && Boolean(state.setupPerMachine[host]?.claudeExpired);

/**
 * "Sign in again" in Claude's row while its sign-in is missing (wish of the user, 2026-12-17): Anthropic's sign-in on
 * the machine as in the first steps; in a container, and where the app cannot open it, the engine's dialog with the
 * steps or the command. Null while the subscription is not the way Claude signs in there.
 */
function signInAgainButton(host, ms, engine) {
    const status = ((state.setupPerMachine[host] || {}).engines || {})[engine];
    // in its last days too, before the bots stop (#131)
    if (engine !== 'claude' || (status !== 'sign_in' && !(status === 'ready' && claudeEndsIn(host))) || (ms.settings.claudeAuth || 'subscription') === 'apikey') return null;
    const setup = state.setupPerMachine[host] || {};
    const button = node('button', 'primary small settings-engine-sign-in', t('chat.signInAgain'));
    button.type = 'button';
    button.addEventListener('click', () => {
        if (setup.claudeTerminal && !setup.claudeLogin) {
            startClaudeSignIn(host);
            renderSettings();
        } else openEngineForm(host, engine);
    });
    return button;
}

/** The logo files of the engines and AI providers (icons/brands, fetched once from their websites like a vault logo). */
const BRAND_LOGOS = {
    claude: 'claude.png', codex: 'openai.png', openai: 'openai.png', cursor: 'cursor.png', copilot: 'copilot.png', antigravity: 'antigravity.png',
    opencode: 'opencode.png', hermes: 'hermes.png', qwen: 'qwen.png', goose: 'goose.png', langdock: 'langdock.png', endpoint: 'endpoint.svg', gemini: 'gemini.png', elevenlabs: 'elevenlabs.ico', inworld: 'inworld.png',
};

/** An engine's or provider's logo in front of its row, in the frame of the vault's logos. */
function brandLogo(key) {
    const img = /** @type {HTMLImageElement} */ (node('img', 'brand-logo'));
    img.src = `icons/brands/${BRAND_LOGOS[key]}`;
    img.alt = '';
    img.width = 32;
    img.height = 32;
    return img;
}

/** One machine's engines as a list with "Change" and "Remove" per row, "Add" below it. */
function agentsList(host, ms, box) {
    const choice = engineChoice(ms);
    const on = enginesOn(ms);
    const list = node('ul', 'device-list settings-agents-list');
    if (!on.length) list.appendChild(node('li', 'empty-small', t('settings.providersNone')));
    for (const engine of on) {
        const li = node('li');
        li.dataset.engine = engine;
        const text = node('div', 'd-text');
        text.append(node('strong', '', ENGINE_NAMES[engine]), node('span', 'settings-engine-line', engineLine(host, ms, engine)));
        const actions = node('div', 'account-actions');
        const again = signInAgainButton(host, ms, engine);
        if (again) {
            actions.appendChild(again);
            const note = claudeSignInNote(host, true);
            if (note) text.appendChild(node('span', 'hint', note));
        }
        const change = rowButton('sliders', t('rowOpen.settingsOf', { name: ENGINE_NAMES[engine] }), 'settings-engine-change');
        change.addEventListener('click', () => openEngineForm(host, engine));
        actions.appendChild(change);
        if (choice) {
            const remove = rowTrash(t('rowOpen.removeEngine', { name: ENGINE_NAMES[engine] }), 'settings-engine-remove');
            remove.addEventListener('click', () => sendMachine(host, { disabledEngines: [...ms.settings.disabledEngines, engine] }));
            actions.appendChild(remove);
        }
        li.append(brandLogo(engine), text, actions);
        list.appendChild(li);
    }
    box.appendChild(list);
    if (choice && on.length < enginesOf(ms).length) {
        const row = node('div', 'actions left');
        const add = node('button', 'btn settings-engine-add', t('ai.add'));
        add.type = 'button';
        add.addEventListener('click', () => openEngineForm(host, ''));
        row.appendChild(add);
        box.appendChild(row);
    }
}

/** The engine whose settings the dialog shows ('' = the choice of one to add), on which machine; null while closed. */
let engineOpen = /** @type {{ host: string, engine: string } | null} */ (null);

/** Opens the settings dialog for one engine of a machine, or with an empty `engine` the choice of one to switch on. */
function openEngineForm(host, engine) {
    engineOpen = { host, engine };
    fillEngineForm();
    const several = Object.keys(state.machineSettings).filter((h) => state.online.includes(h)).length > 1;
    const name = engine ? ENGINE_NAMES[engine] : t('ai.agentAdd');
    openSettingsDialog(several ? `${name} · ${upper(host)}` : name, el.engineForm);
}

/** A new state of the machines: the open dialog follows; closed (its content hidden again), it is forgotten. */
function refreshEngineForm() {
    if (!engineOpen) return;
    if (el.engineForm.hidden || !state.machineSettings[engineOpen.host] || !state.online.includes(engineOpen.host)) {
        if (!el.engineForm.hidden) closeSettingsDialog(el.engineForm);
        engineOpen = null;
        return;
    }
    fillEngineForm();
}

function fillEngineForm() {
    if (!engineOpen) return;
    const { host, engine } = engineOpen;
    const ms = state.machineSettings[host];
    if (!ms) return;
    if (engine) {
        // a new state of the machine comes while a field is being filled in: what was typed stays
        const inputs = () => /** @type {HTMLInputElement[]} */ ([...el.engineForm.querySelectorAll(`.settings-engine[data-engine="${engine}"] input:is([type=text], [type=password])`)]);
        const typed = inputs().map((i) => ({ value: i.value, keep: i === document.activeElement || (i.type === 'password' && Boolean(i.value)), at: i.selectionStart, focus: i === document.activeElement }));
        el.engineForm.replaceChildren(enginePart(host, ms, engine));
        const now = inputs();
        if (now.length === typed.length) now.forEach((i, n) => {
            if (!typed[n].keep) return;
            i.value = typed[n].value;
            if (typed[n].focus) { i.focus(); i.setSelectionRange(typed[n].at, typed[n].at); }
        });
        return;
    }
    // the choice of an engine to switch on: the ones off, then its settings in the same dialog
    const off = enginesOf(ms).filter((e) => !enginesOn(ms).includes(e));
    const label = node('label', '');
    const select = /** @type {HTMLSelectElement} */ (node('select', 'settings-engine-pick'));
    for (const e of off) {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', ENGINE_NAMES[e]));
        o.value = e;
        select.appendChild(o);
    }
    label.append(node('span', '', t('ai.agent')), select);
    const actions = node('div', 'actions left');
    const add = node('button', 'primary settings-engine-confirm', t('ai.add'));
    add.type = 'button';
    add.disabled = !off.length;
    add.addEventListener('click', () => {
        const e = select.value;
        if (!e) return;
        sendMachine(host, { disabledEngines: ms.settings.disabledEngines.filter((x) => x !== e) });
        engineOpen = { host, engine: e };
        el.settingsDialogTitle.textContent = ENGINE_NAMES[e];
        fillEngineForm();
    });
    actions.appendChild(add);
    el.engineForm.replaceChildren(label, actions);
}

/**
 * "About": the versions the app really knows. The backends send their version and protocol version in backend_status,
 * with the version of the relay they are connected to (relayVersion, from the relay's own hello); the desktop app is
 * named in its user agent.
 */
export function renderAbout() {
    const rows = [];
    // The version in every app; a click shows what is new in it
    const version = node('button', 'link about-version', t('about.versionLink', { version: VERSION }));
    version.type = 'button';
    version.addEventListener('click', openReleaseNotes);
    rows.push([t('about.openfolk'), version]);
    if (desktopVersion) rows.push([t('about.desktop'), desktopVersion]);
    rows.push([t('about.webapp'), t('about.protocol', { n: PROTOCOL_VERSION })]);
    const relay = relayStatus();
    const via = relayHost();
    if (relay && via) rows.push([t('about.relay'), `${relay.version || t('status.relayUnknown', { since: RELAY_VERSION_SINCE })} · ${via.local ? t('status.viaLocal') : via.host}`]);
    const machines = sortMachines(Object.keys(state.backendPerMachine).filter((m) => state.online.includes(m)));
    for (const machine of machines) {
        const st = state.backendPerMachine[machine];
        const protocol = st.protocol ? t('about.protocol', { n: st.protocol }) : t('about.protocolOld');
        rows.push([t('about.backend', { machine: upper(machine) }), `${st.version ? `${st.version} · ` : ''}${protocol} · ${t('about.since', { time: clockTime(st.since) })}`]);
    }
    if (!machines.length) rows.push([t('about.backendNone'), '']);
    const mail = node('a', '', SUPPORT_MAIL);
    mail.href = `mailto:${SUPPORT_MAIL}`;
    rows.push([t('about.support'), mail]);
    // The app stores want both reachable from inside the app; the site has them in English and German
    const site = `https://openfolk.app/${i18n.language === 'de' ? 'de' : 'en'}`;
    for (const [label, page] of [['about.privacy', 'privacy'], ['about.deletion', 'delete-account']]) {
        const a = node('a', '', t(`${label}Link`));
        a.href = `${site}/${page}`;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        rows.push([t(label), a]);
    }
    el.aboutList.replaceChildren(...rows.flatMap(([label, value]) => {
        const dd = node('dd', '');
        dd.append(value);
        return [node('dt', '', label), dd];
    }));
    renderUpdate();
}

/** The desktop app's update as it last reported it (desktop/updater.js updateState); null until it has answered. */
let update = /** @type {import('./platform.js').DesktopUpdate | null} */ (null);
let updateWatched = false;

/** Takes a state the app sent or answered with and shows it. */
function showUpdate(s) {
    if (!s) return;
    update = s;
    renderUpdate();
}

/**
 * Below the versions, in the desktop app's own page only: where its update stands, "Check for updates" or, once a
 * version is downloaded, "Restart now", and the switch for the automatic checks (the same as in the app's menus).
 */
function renderUpdate() {
    const box = el.aboutUpdate;
    box.hidden = !desktopUpdates;
    if (!desktopUpdates) return;
    if (!updateWatched) {
        updateWatched = true;
        desktopUpdates.changes(showUpdate);
        void desktopUpdates.state().then(showUpdate);
    }
    const parts = [node('h4', '', t('about.updates'))];
    const s = update;
    if (s && !s.supported) parts.push(node('p', 'hint', t('about.updateNotHere')));
    else if (s) {
        const line = {
            checking: t('about.updateChecking'),
            none: t('about.updateNone', { version: s.current }),
            downloading: s.percent ? t('about.updateDownloadingPercent', { version: s.version, percent: s.percent }) : t('about.updateDownloading', { version: s.version }),
            ready: t('about.updateReady', { version: s.version }),
            failed: t('about.updateFailed', { reason: s.message }),
        }[s.phase];
        if (line) parts.push(node('p', s.phase === 'failed' ? 'error about-update-state' : 'hint about-update-state', line));
        if (s.phase === 'downloading' && s.percent) {
            const bar = /** @type {HTMLProgressElement} */ (node('progress', 'about-update-progress'));
            bar.max = 100;
            bar.value = s.percent;
            parts.push(bar);
        }
        const actions = node('div', 'actions left');
        if (s.phase === 'ready') {
            const restart = node('button', 'btn primary about-update-restart', t('about.updateRestart'));
            restart.type = 'button';
            restart.addEventListener('click', () => desktopUpdates.restart());
            actions.append(restart);
        } else {
            const check = /** @type {HTMLButtonElement} */ (node('button', 'btn about-update-check', t('about.updateCheck')));
            check.type = 'button';
            check.disabled = s.phase === 'checking' || s.phase === 'downloading';
            check.addEventListener('click', () => {
                showUpdate({ ...s, phase: 'checking', message: '' });
                void desktopUpdates.check().then(showUpdate);
            });
            actions.append(check);
        }
        parts.push(actions);
        if (s.phase === 'ready') parts.push(node('p', 'hint', t(s.installOnQuit ? 'about.updateRestartHintQuit' : 'about.updateRestartHint')));
        const label = node('label', 'check');
        const auto = /** @type {HTMLInputElement} */ (node('input', 'about-update-auto'));
        auto.type = 'checkbox';
        auto.checked = s.auto;
        auto.disabled = s.forced;
        auto.addEventListener('change', () => void desktopUpdates.auto(auto.checked).then((s) => { showUpdate(s); showSaved(); }));
        label.append(auto, ' ', node('span', '', t('about.updateAuto')));
        parts.push(label);
        if (s.forced) parts.push(node('p', 'hint', t('about.updateForced')));
    }
    box.replaceChildren(...parts);
    renderPrivacy();
}

/** The part "Privacy" under the versions (desktop app only): the switch for the anonymous count of active installations. */
function renderPrivacy() {
    const s = update;
    const count = desktopUpdates?.count;
    el.settingsPrivacy.hidden = !count || !s?.supported;
    if (el.settingsPrivacy.hidden) return;
    const box = /** @type {HTMLInputElement} */ (el.privacyCount);
    box.checked = Boolean(s.counting);
    box.onchange = () => void count(box.checked).then((x) => { showUpdate(x); showSaved(); });
}

const RELEASES_URL = 'https://github.com/OpenFolk/OpenFolk/releases';
/** The author's profile on GitHub, linked under the call to join in */
const AUTHOR_URL = 'https://github.com/marco-berlin';
const REPO_URL = 'https://github.com/OpenFolk/OpenFolk';
const COMMUNITY_URL = 'https://www.skool.com/experten-1561';
const SITE_URL = 'https://openfolk.app';
/** The last version whose notes this device has shown after an update (showNotesAfterUpdate). */
const NOTES_SEEN_KEY = 'openfolk-notes-seen';

/** @typedef {{ version: string, date: string, notes: string, notesDe?: string, highlights?: { title: string, text: string }[], highlightsDe?: { title: string, text: string }[] }} Release */

/** A link that opens outside the app (the desktop app hands it to the system's browser). */
function outLink(cls, text, href) {
    const a = /** @type {HTMLAnchorElement} */ (node('a', cls, text));
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
}

/**
 * The end of the notes: the community, recommending OpenFolk, a star on GitHub and the author (wish of the user, 2026-12-10).
 * "Recommend" shares the site where the system can, otherwise it copies the link.
 */
function releaseNotesCta() {
    const box = node('div', 'release-cta');
    // The one large button: the lead of all bots goes through the news (wish of the user, 2026-12-28); shown by showReleaseTour
    const tour = node('div', 'release-cta-tour');
    const start = /** @type {HTMLButtonElement} */ (node('button', 'primary release-cta-try', t('about.ctaTry')));
    start.type = 'button';
    tour.append(start, node('p', 'release-cta-try-hint'));
    tour.hidden = true;
    box.append(tour);
    box.append(node('p', 'release-cta-title', t('about.ctaTitle')), node('p', 'release-cta-text', t('about.ctaText')));
    const row = node('div', 'release-cta-actions');
    const share = /** @type {HTMLButtonElement} */ (node('button', 'btn release-cta-share', t('about.ctaShare')));
    share.type = 'button';
    share.addEventListener('click', async () => {
        const data = { title: 'OpenFolk', text: t('about.ctaShareText'), url: SITE_URL };
        if (typeof navigator.share === 'function') {
            try { await navigator.share(data); return; } catch (e) { if (/** @type {Error} */ (e)?.name === 'AbortError') return; }
        }
        try {
            await navigator.clipboard.writeText(`${data.text} ${data.url}`);
            toast(t('about.ctaCopied'));
        } catch {
            toast(SITE_URL, 5000);
        }
    });
    row.append(outLink('btn release-cta-community', t('about.ctaCommunity'), COMMUNITY_URL), share, outLink('btn release-cta-star', t('about.ctaStar'), REPO_URL));
    box.append(row);
    // Who makes it, under the buttons (wish of the user, 2026-12-10: his public name)
    const author = node('p', 'release-cta-author');
    const [before, after = ''] = t('about.ctaAuthor').split('{name}');
    author.append(before, outLink('', 'Marco Berlin', AUTHOR_URL), after);
    box.append(author);
    return box;
}

/** The lead of all bots, if this user may start its tour through the news: admins only, as the lead may change settings. */
function tourLead() {
    if (state.account && !state.account.admin) return undefined;
    return state.bots.find((b) => b.id === state.settings?.lead);
}

/** What the lead gets of a version: its highlights and its full notes, as the pop-up shows them. @param {Release} r @param {boolean} german */
function tourNotes(r, german) {
    const highlights = (german && r.highlightsDe) || r.highlights || [];
    const text = (german && r.notesDe) || r.notes;
    return [...(highlights.length ? [`## Highlights\n${highlights.map((h) => `- **${h.title}**: ${h.text}`).join('\n')}`] : []), text].join('\n\n').slice(0, 60_000);
}

/** The version the open notes show; undefined: one without notes, which has nothing to go through. @type {Release | undefined} */
let tourRelease;

/**
 * "Try what is new" in the open notes: there with a lead of all bots and a version that has notes. The settings can
 * arrive after the notes opened by themselves, so they call this too.
 */
export function showReleaseTour() {
    const tour = /** @type {HTMLElement | null} */ (el.releaseNotes.querySelector('.release-cta-tour'));
    if (!tour) return;
    const lead = tourRelease ? tourLead() : undefined;
    tour.hidden = !lead;
    if (lead) /** @type {HTMLElement} */ (tour.lastElementChild).textContent = t('about.ctaTryHint', { name: lead.name });
}

/** Starts the tour: the lead's turn on its machine, and its chat instead of the notes. */
function startReleaseTour() {
    const lead = tourLead();
    const r = tourRelease;
    if (!lead || !r) return;
    const where = responsibleMachine(lead);
    if (!where) { void alertDialog(t('settings.leadAsleep', { name: lead.name })); return; }
    send({ type: 'release_tour', version: r.version, notes: tourNotes(r, locale().startsWith('de')) }, where);
    closeSettingsDialog(el.releaseNotes);
    openChat(lead.id);
}

/**
 * The notes of a version: large on top with its date, its highlights as cards, the full notes from the CHANGELOG folded
 * below them (or open without highlights), the link to all versions. The title holds an unobtrusive list of the
 * versions: another one replaces the whole content (wish of the user, 2026-12-10). The call to join in stays at the
 * bottom of the pop-up, whichever version is shown.
 */
export async function openReleaseNotes() {
    const box = el.releaseNotes;
    const RELEASES = await releases();
    const current = RELEASES.find((r) => r.version === VERSION);
    /** @param {string} date */
    const day = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale());
    // German from docs/CHANGELOG.de.md; a version without it shows the English notes, and the page says so
    const german = locale().startsWith('de');
    /** @param {Release} r */
    const textOf = (r) => (german && r.notesDe) || r.notes;
    /** @param {Release} r */
    const highlightsOf = (r) => (german && r.highlightsDe) || r.highlights || [];
    const content = node('div', 'release-notes-content');
    const cta = releaseNotesCta();
    cta.querySelector('.release-cta-try')?.addEventListener('click', startReleaseTour);
    /** @param {Release | undefined} r  undefined: this version, which has no notes (a build between releases) */
    const render = (r) => {
        tourRelease = r;
        const parts = [];
        const head = node('div', 'release-hero');
        head.append(node('span', 'release-hero-version', r ? r.version : VERSION));
        if (r?.date) head.append(node('span', 'release-hero-date', t('about.released', { date: day(r.date) })));
        parts.push(head);
        if (!r) parts.push(node('p', 'hint', t('about.noNotes')));
        else {
            if (german && !r.notesDe && t('about.notesLanguage')) parts.push(node('p', 'hint', t('about.notesLanguage')));
            const now = node('div', 'release-notes-current');
            const text = node('div', 'release-notes-text');
            text.innerHTML = md(textOf(r));
            now.append(text);
            const highlights = highlightsOf(r);
            if (highlights.length) {
                const cards = node('div', 'release-highlights');
                for (const h of highlights) {
                    const card = node('div', 'release-highlight');
                    const body = node('p', 'release-highlight-text');
                    body.innerHTML = md(h.text);
                    card.append(node('p', 'release-highlight-title', h.title), body);
                    cards.append(card);
                }
                parts.push(cards);
                // The full notes, for whoever wants every change
                const all = node('details', 'release-notes-details');
                all.append(node('summary', '', t('about.allChanges')), now);
                parts.push(all);
            } else parts.push(now);
        }
        const footer = node('p', '');
        footer.append(outLink('release-notes-all', t('about.allReleases'), RELEASES_URL));
        parts.push(footer);
        content.replaceChildren(...parts);
        showReleaseTour();
    };
    box.replaceChildren(content, cta);
    render(current);
    // the call to join in is the bar at the bottom; no Close row under it (the X, on the phone Back)
    openSettingsDialog(t('about.notesTitle', { version: VERSION }), box, true);
    // The title: "New in OpenFolk" and the versions to choose from, this one chosen
    const pick = /** @type {HTMLSelectElement} */ (node('select', 'release-pick'));
    pick.setAttribute('aria-label', t('about.pickVersion'));
    for (const v of [...(current ? [] : [VERSION]), ...RELEASES.map((r) => r.version)]) pick.append(new Option(v, v));
    pick.value = VERSION;
    pick.addEventListener('change', () => {
        render(RELEASES.find((r) => r.version === pick.value));
        el.settingsDialogBody.closest('.dialog')?.scrollTo({ top: 0 });
    });
    el.settingsDialogTitle.replaceChildren(`${t('about.notesTitleShort')} `, pick);
}

/** "1.10.0" after "1.9.2": compares the numbers, not the text. */
function newer(a, b) {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
}

let notesChecked = false;

/**
 * The notes of all versions (release-notes.js, generated): loaded when someone opens them, not with the app, which
 * needs only its version (release.js); they are several hundred KB that every start downloaded and parsed.
 * @returns {Promise<Release[]>}
 */
async function releases() {
    return (await import('./release-notes.js')).RELEASES;
}

/**
 * The desktop app's first start after an update shows the notes of the new version by themselves, once per version
 * (wish of the user, 2026-12-10). A new installation shows nothing, it only remembers its version: being signed in says
 * nothing about an update, a new one is signed in too by the time this runs. Called once the app has its bots.
 */
export function showNotesAfterUpdate() {
    if (notesChecked || platformKind !== 'desktop') return;
    notesChecked = true;
    const seen = storage.get(NOTES_SEEN_KEY);
    storage.set(NOTES_SEEN_KEY, VERSION);
    if (!seen || !newer(VERSION, seen)) return;
    void releases().then((all) => {
        // Not over a dialog or a page the user has already opened
        if (!all.some((r) => r.version === VERSION) || !el.settingsDialog.hidden) return;
        void openReleaseNotes();
    });
}

// ---------------------------------------------------------------- Machines joined by invitation

/** A joined machine: log it out at the relay (its token is gone, its backend disconnected). */
function machineLogout(host) {
    const row = node('div', 'settings-machine-joined');
    row.appendChild(node('span', 'settings-hint', t('machines.joined')));
    const b = node('button', 'btn small danger', t('machines.logout'));
    b.type = 'button';
    b.addEventListener('click', async () => {
        if (await confirmDialog(t('machines.logoutConfirm', { machine: upper(host) }))) send({ type: 'machine_token_remove', machine: host });
    });
    row.appendChild(b);
    return row;
}

/** From the relay ("machine_tokens"): the main account may add and log out machines. */
export function receiveMachineTokens(list) {
    state.machineTokens = list;
    if (!el.settings.hidden) renderSettings();
}

/** "Add machine": a backend that is awake builds the invitation (it has the end-to-end key). */
export function askMachineJoin() {
    const machine = state.online[0];
    if (!machine) return;
    el.machineAdd.disabled = true;
    send({ type: 'machine_join_link' }, machine);
}

/**
 * The invitation from a backend ("machine_join_link"): the command to run on the new machine, to copy, and until when
 * it works. `null` clears the box.
 * @param {{ url: string, command: string, expiresAt: string, e2e: boolean } | null} invite
 */
export function renderMachineJoin(invite) {
    el.machineAdd.disabled = false;
    el.machineJoin.replaceChildren();
    if (!invite) {
        closeSettingsDialog(el.machineJoin);
        el.machineJoin.hidden = true;
        return;
    }
    openSettingsDialog(t('machines.add'), el.machineJoin);
    // The desktop app's setup takes the link, a checkout the command; each field copies exactly what it shows
    const copyRow = (value, label) => {
        const field = /** @type {HTMLInputElement} */ (node('input'));
        field.type = 'text';
        field.readOnly = true;
        field.value = value;
        field.addEventListener('focus', () => field.select());
        const copy = node('button', 'btn small', t(label));
        copy.type = 'button';
        copy.addEventListener('click', () => {
            if (navigator.clipboard) navigator.clipboard.writeText(value).then(() => { copy.textContent = t('pair.copied'); }, () => undefined);
        });
        const row = node('div', 'pair-url');
        row.append(field, copy);
        return row;
    };
    el.machineJoin.append(node('p', '', t('machines.joinIntro')), copyRow(invite.url, 'pair.copy'),
        node('p', '', t('machines.joinCommandIntro')), copyRow(invite.command, 'machines.copyCommand'),
        node('p', 'hint', t(invite.e2e ? 'machines.joinHint' : 'machines.joinHintNoKey', { until: clockTime(invite.expiresAt) })));
}

export function machineJoinError(message) {
    el.machineAdd.disabled = false;
    void alertDialog(message);
}

// ---------------------------------------------------------------- Settings of one machine


/** @param {{ anthropicKey?: string, gitPushToken?: string, engineKeys?: Record<string, string> }} [secrets] */
function sendMachine(host, settings, secrets = {}) {
    savePending.add(host);
    send({ type: 'machine_settings_save', settings, ...secrets }, host);
}

/** A labelled select; `options`: [value, text key]. */
function selectField(textKey, value, options, onChange, disabled = false) {
    const label = node('label', '');
    const select = /** @type {HTMLSelectElement} */ (node('select'));
    for (const [v, k] of options) {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', t(k)));
        o.value = v;
        select.appendChild(o);
    }
    select.value = value;
    select.disabled = disabled;
    select.addEventListener('change', () => onChange(select.value));
    label.append(node('span', '', t(textKey)), select);
    return label;
}

function checkField(textKey, checked, onChange, disabled = false) {
    const label = node('label', 'check');
    const box = /** @type {HTMLInputElement} */ (node('input'));
    box.type = 'checkbox';
    box.checked = checked;
    box.disabled = disabled;
    box.addEventListener('change', () => onChange(box.checked));
    label.append(box, node('span', '', t(textKey)));
    return label;
}

/** A text field, sent when it is left with a changed value. */
function textField(textKey, value, onChange, placeholderKey = '') {
    const label = node('label', '');
    const input = /** @type {HTMLInputElement} */ (node('input'));
    input.type = 'text';
    input.value = value;
    input.placeholder = placeholderKey ? t(placeholderKey) : '';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.addEventListener('change', () => { if (input.value.trim() !== value) onChange(input.value.trim()); });
    label.append(node('span', '', t(textKey)), input);
    return label;
}

function numberField(textKey, value, max, onChange, disabled = false) {
    const label = node('label', 'settings-number');
    const input = /** @type {HTMLInputElement} */ (node('input'));
    input.type = 'number';
    input.min = '0';
    input.max = String(max);
    input.step = '1';
    input.value = String(value);
    input.disabled = disabled;
    input.addEventListener('change', () => {
        const n = Number(input.value);
        if (Number.isInteger(n) && n >= 0 && n <= max) onChange(n);
        else input.value = String(value);
    });
    label.append(node('span', '', t(textKey)), input);
    return label;
}

/**
 * An API key: whether one is stored, a field for a new one and, if stored, a button to remove it. The key itself
 * never comes back from a backend.
 */
export function keyField(box, textKey, stored, onSave, disabled = false) {
    box.replaceChildren();
    const head = node('div', 'settings-key-head');
    head.append(node('strong', '', t(textKey)), node('span', 'settings-hint', t(stored ? 'settings.keyStored' : 'settings.keyMissing')));
    const row = node('div', 'settings-key-row');
    const input = /** @type {HTMLInputElement} */ (node('input'));
    input.type = 'password';
    input.autocomplete = 'off';
    input.placeholder = t(stored ? 'settings.keyReplace' : 'settings.keyEnter');
    input.disabled = disabled;
    const save = node('button', 'btn small', t('settings.keySave'));
    save.type = 'button';
    save.disabled = disabled;
    save.addEventListener('click', () => {
        const v = input.value.trim();
        if (!v) return;
        input.value = '';
        onSave(v);
    });
    row.append(input, save);
    if (stored) {
        const remove = node('button', 'btn small danger', t('settings.keyRemove'));
        remove.type = 'button';
        remove.disabled = disabled;
        remove.addEventListener('click', async () => { if (await confirmDialog(t('settings.keyRemoveConfirm'))) onSave(''); });
        row.appendChild(remove);
    }
    box.append(head, row);
}

/** The engines in the order of the settings, with ENGINE_NAMES of shared/protocol.ts. */
const ENGINES = ['claude', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'qwen', 'goose', 'langdock', 'endpoint'];
const ENGINE_NAMES = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', copilot: 'Copilot', antigravity: 'Antigravity', opencode: 'OpenCode', hermes: 'Hermes', qwen: 'Qwen Code', goose: 'Goose', langdock: 'Langdock', get endpoint() { return t('ai.endpointName'); } };
/** How to sign in to the subscription on the machine itself. */
const SIGN_IN_COMMANDS = {
    claude: 'claude', codex: 'codex login', cursor: 'agent login', copilot: 'npx copilot login', antigravity: 'npm run acp-login -w local -- antigravity',
};

/** Programs the user installs and sets up on the machine; OpenFolk does not bring them, and hands them no key. */
const OWN_SETUP = {
    hermes: { install: 'uv tool install "hermes-agent[acp,mcp]"', setup: 'hermes setup' },
    qwen: { install: 'npm install -g @qwen-code/qwen-code', setup: 'qwen' },
    goose: { install: 'https://goose-docs.ai/docs/getting-started/installation', setup: 'goose configure' },
};

/**
 * `<machine>:<engine>` → the mode picked ("key", "both") while no key is stored yet: the field shows, saving sends key
 * and choice together.
 */
const keyWanted = new Map();

/** Claude on subscription and key: when to switch, the daily cap for the key, and where the sessions run right now. */
function fallbackRules(host, ms) {
    const s = ms.settings;
    const box = node('div', 'settings-fallback');
    box.appendChild(selectField('settings.fallbackWhen', s.claudeFallback, [['limit', 'settings.fallbackLimit'], ['warning', 'settings.fallbackWarning']],
        (v) => sendMachine(host, { claudeFallback: v })));
    box.appendChild(numberField('settings.keyBudget', s.claudeKeyBudgetUsd, 10000, (v) => sendMachine(host, { claudeKeyBudgetUsd: v })));
    // a backend before 1.5 knows no monthly cap: no field
    if (typeof s.claudeKeyBudgetMonthUsd === 'number') {
        box.appendChild(numberField('settings.keyBudgetMonth', s.claudeKeyBudgetMonthUsd, 100000, (v) => sendMachine(host, { claudeKeyBudgetMonthUsd: v })));
    }
    const f = ms.keyFallback;
    if (f) {
        const money = (n) => n.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const usd = money(f.spentUsd);
        const month = money(f.spentMonthUsd ?? f.spentUsd);
        const now = f.budgetReached ? t('settings.fallbackBudget', { usd, month })
            : f.active ? t('settings.fallbackOnKey', { until: clockTime(new Date((f.until || 0) * 1000).toISOString()), usd, month })
                : t('settings.fallbackOnSubscription', { usd, month });
        box.appendChild(node('p', 'settings-fallback-now', now));
    }
    return box;
}

/**
 * The settings of one engine of a machine, in the settings dialog: subscription or key, the key field only for the
 * key, how to sign in where it is missing.
 */
function enginePart(host, ms, engine) {
    const s = ms.settings;
    const statuses = (state.setupPerMachine[host] || {}).engines || {};
    const part = node('div', 'settings-engine');
    part.dataset.engine = engine;
    const status = statuses[engine];
    part.appendChild(node('span', 'settings-hint', engine === 'endpoint' ? endpointState(s, status) : t(status === 'ready' ? 'settings.engineReady' : status === 'sign_in' ? 'settings.engineSignIn'
        : status === 'missing' ? 'settings.engineMissing' : status === 'fetching' ? 'settings.engineFetching' : 'settings.engineChecking')));
    if (engine === 'opencode') {
        part.appendChild(node('p', 'hint explain', t('settings.opencodeTraining')));
        return part;
    }
    if (engine === 'langdock') {
        // Langdock runs on its API key only: no subscription to choose, the key field always (langdock.ts)
        const stored = Boolean(ms.engineKeys && ms.engineKeys.langdock);
        part.appendChild(node('p', 'hint explain', t('settings.langdockHint')));
        const key = node('div', 'settings-key');
        keyField(key, 'settings.engineKey.langdock', stored, (v) => sendMachine(host, { engineAuth: { ...s.engineAuth, langdock: v ? 'apikey' : undefined } }, { engineKeys: { langdock: v } }));
        part.appendChild(key);
        return part;
    }
    if (engine === 'endpoint') {
        // An address, the models where its own list does not do, and a key only where the server wants one (endpoint.ts)
        const stored = Boolean(ms.engineKeys && ms.engineKeys.endpoint);
        const url = textField('settings.endpointUrl', s.endpointUrl, (v) => sendMachine(host, { endpointUrl: v }), 'settings.endpointUrlExample');
        const models = textField('settings.endpointModels', s.endpointModels, (v) => sendMachine(host, { endpointModels: v }), 'settings.endpointModelsAll');
        /** @type {HTMLInputElement} */ (url.querySelector('input')).inputMode = 'url';
        const key = node('div', 'settings-key');
        keyField(key, 'settings.engineKey.endpoint', stored, (v) => sendMachine(host, {}, { engineKeys: { endpoint: v } }));
        part.append(node('p', 'hint explain', t('settings.endpointHint')), url, models, key, node('p', 'hint explain', t('settings.endpointKeyHint')));
        return part;
    }
    const own = OWN_SETUP[engine];
    if (own) {
        // No subscription or key of OpenFolk's: the program brings its own setup (acp.ts)
        part.appendChild(node('p', 'hint explain', t(`settings.${engine}Hint`)));
        if (status === 'missing' || status === 'sign_in') {
            const how = node('p', 'hint', `${t(`settings.${engine}${status === 'missing' ? 'Install' : 'Setup'}`)} `);
            if (status === 'missing') how.append(node('code', '', own.install), ' ');
            how.appendChild(node('code', '', own.setup));
            part.appendChild(how);
        }
        return part;
    }
    const claude = engine === 'claude';
    const stored = claude ? ms.anthropicKey : Boolean(ms.engineKeys && ms.engineKeys[engine]);
    const auth = (claude ? s.claudeAuth : (s.engineAuth || {})[engine]) || 'subscription';
    const wanted = `${host}:${engine}`;
    const mode = keyWanted.get(wanted) || auth;
    /** The sign-in as a settings patch. */
    const authPatch = (v) => (claude ? { claudeAuth: v } : { engineAuth: { ...s.engineAuth, [engine]: v } });
    /** A key as the frame wants it ('' removes). */
    const keyPatch = (v) => (claude ? { anthropicKey: v } : { engineKeys: { [engine]: v } });
    const modes = [['subscription', `settings.authSubscription.${engine}`], ['apikey', `settings.authKey.${engine}`]];
    // Subscription and key by rules: Claude only, from backends that know the rules
    if (claude && typeof s.claudeKeyBudgetUsd === 'number') modes.push(['both', 'settings.authBoth']);
    part.appendChild(selectField('settings.engineAuth', mode, modes, (v) => {
        if (v !== 'subscription' && !stored) {
            // The backend switches to a key only once one is stored: first the field, then both at once
            keyWanted.set(wanted, v);
            renderSettings();
            return;
        }
        keyWanted.delete(wanted);
        if (v === auth) renderSettings();
        else sendMachine(host, authPatch(v));
    }));
    if (mode !== 'subscription') {
        const key = node('div', 'settings-key');
        keyField(key, `settings.engineKey.${engine}`, stored, (v) => {
            keyWanted.delete(wanted);
            // A key on its way switches over; without a key the machine goes back to the subscription
            sendMachine(host, authPatch(v ? mode : 'subscription'), keyPatch(v));
        });
        part.append(key);
        if (claude && auth === 'both') part.appendChild(fallbackRules(host, ms));
    } else if (claude && status === 'sign_in') {
        part.appendChild(claudeAccountPart(host, true));
    } else if (status === 'sign_in' || status === 'missing') {
        const how = node('p', 'hint', t('settings.engineHow') + ' ');
        how.appendChild(node('code', '', SIGN_IN_COMMANDS[engine]));
        part.appendChild(how);
    } else if (claude && status === 'ready') part.appendChild(claudeAccountPart(host));
    const choice = defaultModelField(host, ms, engine);
    if (choice) part.appendChild(choice);
    // the account's own sign-ins of this engine and switching between them at a limit (until 2026-12-22 blocks of their own)
    if (claude) part.append(signInsPart(host), mcpServersPart(host));
    else if (engine === 'codex') part.appendChild(codexSignInsPart(host));
    return part;
}

/**
 * The Claude account the machine's subscription login runs on, and switching to another one through Anthropic's own
 * sign-in there (`claude auth login`, the same as in the first steps). The backend notices a login swapped from outside
 * too and starts its sessions anew, so none goes on with the old account.
 */
function claudeAccountPart(host, again = false) {
    const setup = state.setupPerMachine[host] || {};
    const box = node('div', 'settings-claude-account');
    if (setup.claudeEmail) box.appendChild(node('p', 'hint', t('settings.claudeAccount', { email: setup.claudeEmail })));
    if (again && setup.claudeExpired) box.appendChild(node('p', 'hint', t('settings.claudeExpired')));
    // a server in a container: in its terminal, as in the first steps (claude.ai's check turns its browser away)
    if (setup.claudeLogin) {
        box.append(node('p', 'hint', t(again ? 'settings.claudeAgainServer' : 'settings.claudeSwitchServer')), serverLogin(host, setup.claudeLogin));
    } else if (setup.claudeTerminal) {
        const button = node('button', again ? 'primary small settings-claude-switch' : 'btn small settings-claude-switch', t(again ? 'chat.signInAgain' : 'settings.claudeSwitch'));
        button.type = 'button';
        button.addEventListener('click', () => {
            startClaudeSignIn(host);
            renderSettings();
        });
        box.appendChild(button);
        const note = claudeSignInNote(host, again);
        if (note) box.appendChild(node('p', 'hint', note));
    } else {
        const how = node('p', 'hint', t(again ? 'settings.engineHow' : 'settings.claudeSwitchHow') + ' ');
        const claude = setup.claudeCommand || (setup.container ? 'docker compose -f docker-compose.server.yml exec -u node local claude' : 'claude');
        how.appendChild(node('code', '', `${claude} auth login`));
        box.appendChild(how);
    }
    return box;
}

/**
 * The engine's default model and thinking effort on the machine (Claude, Codex): written into the engine's own settings,
 * so the chats on "default" and a terminal session there start on them (decided by the user, 2026-12-10). Claude offers
 * only its names without a version (opus, sonnet …), which follow the newest model after an update; without a model
 * in its settings the field shows the one Claude Code runs. Codex has no such names: "As Codex" is its own default.
 * Null for other engines, for backends before it, and while the machine has no models of the engine yet.
 */
function defaultModelField(host, ms, engine) {
    if ((engine !== 'claude' && engine !== 'codex') || !ms.engineDefaults) return null;
    const models = modelsOf(host);
    const list = models.filter((m) => (engine === 'claude' ? !m.value.includes(':') && m.value !== 'default' && !ENGINE_NAMES[m.value] : m.value.startsWith('codex:')));
    if (!list.length) return null;
    const own = models.find((m) => m.value === (engine === 'claude' ? 'default' : 'codex'));
    const value = (m) => (engine === 'codex' ? m.value.slice('codex:'.length) : m.value);
    const options = list.map((m) => [value(m), m.displayName.replace(/ \(Codex\)$/, '')]);
    let current = ms.engineDefaults[engine] || '';
    if (engine === 'claude' && !current) {
        // nothing in the settings: the name Claude Code's own default runs on (wish of the user, 2026-12-10)
        current = list.find((m) => own && m.resolvedModel === own.resolvedModel)?.value || '';
        if (!current) options.unshift(['', t('settings.defaultModelOwn.claude')]);
    }
    if (engine === 'codex') {
        const now = !current && own ? list.find((m) => m.value === own.resolvedModel) : null;
        options.unshift(['', now ? t('settings.defaultModelOwnNow.codex', { model: now.displayName.replace(/ \(Codex\)$/, '') }) : t('settings.defaultModelOwn.codex')]);
    }
    if (current && !options.some(([v]) => v === current)) options.push([current, current]);
    const select = selectOf(options, current);
    // the plan does not include it: named, not to be chosen; one Claude's settings hold already stays shown
    for (const o of select.options) {
        if (!list.some((m) => m.locked && value(m) === o.value)) continue;
        o.disabled = true;
        o.textContent = t('model.lockedOption', { name: o.textContent });
    }
    select.addEventListener('change', () => send({ type: 'engine_default_model', engine, model: select.value }, host));
    const label = node('label', 'settings-default-model');
    label.append(node('span', '', t('settings.defaultModel')), select);
    const box = node('div', 'settings-default-model-box');
    box.append(label, node('p', 'hint explain', t(`settings.defaultModelHint.${engine}`)));
    const effort = defaultEffortField(host, ms, engine, models, engine === 'claude' ? current || 'default' : 'codex');
    if (effort) box.append(effort);
    return box;
}

/**
 * The default thinking effort beside it: the levels of the default model, the one it runs at without a setting chosen
 * (wishes of the user, 2026-12-10).
 * @param {string} host @param {any} ms @param {'claude' | 'codex'} engine @param {any[]} models @param {string} model the default model's entry
 */
function defaultEffortField(host, ms, engine, models, model) {
    if (!ms.engineEfforts) return null;
    const entry = models.find((m) => m.value === model) || models.find((m) => m.value === (engine === 'claude' ? 'default' : 'codex'));
    const levels = (entry && entry.efforts) || [];
    if (!levels.length) return null;
    let current = ms.engineEfforts[engine] || '';
    const level = (l) => t(`model.effortLevel.${l}`);
    // nothing set: the level the engine runs at is shown chosen, no "As Claude Code" entry (wish of the user,
    // 2026-12-10); only when the machine does not know that level the entry stays
    if (!current && entry.effortOwn && levels.includes(entry.effortOwn)) current = entry.effortOwn;
    const options = levels.map((l) => [l, level(l)]);
    if (!current) options.unshift(['', t(`settings.defaultModelOwn.${engine}`)]);
    if (current && !levels.includes(current)) options.push([current, level(current)]);
    const select = selectOf(options, current);
    select.addEventListener('change', () => send({ type: 'engine_default_effort', engine, effort: select.value }, host));
    const label = node('label', 'settings-default-effort');
    label.append(node('span', '', t('settings.defaultEffort')), select);
    const box = node('div', 'settings-default-effort-box');
    box.append(label, node('p', 'hint explain', t(`settings.defaultEffortHint.${engine}`)));
    return box;
}

/** A select of [value, text] pairs with one chosen. @param {[string, string][]} options @param {string} value */
function selectOf(options, value) {
    const select = /** @type {HTMLSelectElement} */ (node('select'));
    for (const [v, text] of options) {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', text));
        o.value = v;
        select.appendChild(o);
    }
    select.value = value;
    return select;
}

/**
 * A heading with its explanation as a tooltip (the "i" of tooltip.js, wish of the user, 2026-12-10).
 * @param {string} tag @param {string} textKey @param {string} tipKey
 */
function tipHead(tag, textKey, tipKey) {
    const h = node(tag, '', t(textKey));
    h.dataset.tip = t(tipKey);
    return h;
}

/** A field made by the helpers above with an explanation on its label's words. @param {HTMLElement} field @param {string} tipKey */
function withTip(field, tipKey) {
    const words = /** @type {HTMLElement | null} */ (field.querySelector(':scope > span'));
    if (words) words.dataset.tip = t(tipKey);
    return field;
}

/** Shutting down, handing chats over, the git token and voice messages of one machine; its coding agents are on top (renderAgents). */
function machineForm(host, ms) {
    const s = ms.settings;
    const set = (patch) => sendMachine(host, patch);
    const details = node('div', 'settings-machine');
    details.dataset.host = host;

    // The name the app shows for the machine, first (wish of the user, 2026-12-15): only a label, shared by the
    // account; the machine keeps its name at the relay, in bots, chats and waking. Empty = back to the relay name
    details.appendChild(tipHead('h4', 'settings.machineLabel', 'settings.machineLabelTip'));
    const labelField = textField('settings.machineLabelField', state.settings?.machineLabels?.[host] || '', (v) => saveMachineLabel(host, v));
    const labelInput = /** @type {HTMLInputElement} */ (labelField.querySelector('input'));
    labelInput.placeholder = host.toUpperCase();
    labelInput.maxLength = MACHINE_LABEL_MAX;
    labelField.classList.add('settings-machine-label');
    details.appendChild(labelField);

    // Older backends do not know the folder for bots. The allowed folders are only shown: they change at the machine
    // itself (the desktop app's tray, ALLOWED_ROOTS), the default folder for new bots is one inside them (#62).
    if ('botFolder' in s) {
        details.appendChild(tipHead('h4', 'settings.botFolder', 'settings.botFolderTip'));
        if (ms.roots?.length) {
            const roots = node('div', 'settings-roots');
            const words = node('span', '', t('settings.allowedFolders'));
            // how they change, as its tooltip (wish of the user, 2026-12-10: no hint text in the machine's settings)
            words.dataset.tip = t('settings.allowedFoldersHow');
            roots.append(words, ...ms.roots.map((r) => node('code', '', r)));
            details.appendChild(roots);
        }
        const folderField = textField('settings.botFolderField', s.botFolder, (v) => set({ botFolder: v }));
        /** @type {HTMLInputElement} */ (folderField.querySelector('input')).placeholder = ms.roots?.[0] || '';
        const choose = node('button', 'btn small', t('settings.botFolderChoose'));
        choose.type = 'button';
        choose.disabled = !state.online.includes(host);
        choose.addEventListener('click', () => pickFolderOn(host, s.botFolder || '', (folder) => { if (folder !== s.botFolder) set({ botFolder: folder }); }));
        const row = node('div', 'settings-folder');
        row.append(folderField, choose);
        details.appendChild(row);
    }

    // The knowledge of all bots as Markdown in a repo of the user's (knowledge.ts allKnowledgeFolder); older backends lack it
    if ('knowledgeFolder' in s) {
        details.append(node('h4', '', t('settings.knowledgeFolder')), node('p', 'hint explain', t('settings.knowledgeFolderHint')));
        const field = textField('settings.knowledgeFolderField', s.knowledgeFolder, (v) => set({ knowledgeFolder: v }));
        /** @type {HTMLInputElement} */ (field.querySelector('input')).placeholder = t('settings.knowledgeFolderNone');
        const choose = node('button', 'btn small', t('settings.botFolderChoose'));
        choose.type = 'button';
        choose.disabled = !state.online.includes(host);
        choose.addEventListener('click', () => pickFolderOn(host, s.knowledgeFolder || ms.roots?.[0] || '', (folder) => { if (folder !== s.knowledgeFolder) set({ knowledgeFolder: folder }); }));
        const row = node('div', 'settings-folder settings-knowledge-folder');
        row.append(field, choose);
        details.appendChild(row);
    }

    // The user's documents, a folder their cloud service keeps in sync (documents.ts); older backends lack it. What makes a
    // cloud service a safe one and where read documents go stands there in the open, not behind a tooltip.
    if ('documentsFolder' in s) {
        details.append(tipHead('h4', 'settings.documentsFolder', 'settings.documentsFolderTip'), node('p', 'hint', t('settings.documentsCloud')));
        const field = textField('settings.documentsFolderField', s.documentsFolder, (v) => set({ documentsFolder: v }));
        /** @type {HTMLInputElement} */ (field.querySelector('input')).placeholder = t('settings.documentsFolderNone');
        const choose = node('button', 'btn small', t('settings.botFolderChoose'));
        choose.type = 'button';
        choose.disabled = !state.online.includes(host);
        choose.addEventListener('click', () => pickFolderOn(host, s.documentsFolder || ms.roots?.[0] || '', (folder) => { if (folder !== s.documentsFolder) set({ documentsFolder: folder }); }));
        const row = node('div', 'settings-folder settings-documents-folder');
        row.append(field, choose);
        details.appendChild(row);
        if (ms.documents === 'missing' || ms.documents === 'unreadable') details.appendChild(node('p', 'hint warn settings-documents-gone', t(`settings.documents.${ms.documents}`, { folder: s.documentsFolder })));
        details.appendChild(node('p', 'hint', t('settings.documentsProvider')));
    }

    details.appendChild(tipHead('h4', 'settings.shutdown', 'settings.shutdownTip'));
    const noShutdown = !ms.offers.shutdown;
    details.appendChild(checkField('settings.shutdownAllowed', s.shutdown && !noShutdown, (v) => set({ shutdown: v }), noShutdown));
    if (noShutdown) details.appendChild(node('p', 'hint explain', t('settings.shutdownUnavailable')));
    const off = noShutdown || !s.shutdown;
    details.appendChild(withTip(selectField('settings.afterWake', s.afterWake, [['ifIdle', 'settings.afterWakeIfIdle'], ['always', 'settings.afterWakeAlways'], ['never', 'settings.afterWakeNever']],
        (v) => set({ afterWake: v }), off), 'settings.afterWakeTip'));
    const afterOff = off || s.afterWake === 'never';
    // the times, rarely changed, folded (wish of the user, 2026-12-17); how long after waking (afterWakeSeconds,
    // afterWakeWaitMinutes) has no field since 2026-12-28: the defaults, unless a bot or the .env set others
    details.appendChild(moreFold('settings.shutdownTimes', [
        numberField('settings.shutdownDelay', s.shutdownDelaySeconds, 3600, (v) => set({ shutdownDelaySeconds: v }), off),
        numberField('settings.idleMinutes', s.idleMinutes, 1440, (v) => set({ idleMinutes: v }), afterOff || s.afterWake !== 'ifIdle'),
    ]));

    // Node.js with npm for the bots and the browser automation below; missing from older backends
    if (ms.node) {
        details.appendChild(tipHead('h4', 'settings.node', 'settings.nodeTip'));
        details.appendChild(nodeSetupRow(host, ms.node));
    }

    // The bots' browser (tab "Browser"): only where the backend knows it; locked without a browser on the machine
    if ('botBrowser' in s) {
        details.appendChild(node('h4', '', t('browser.title')));
        details.appendChild(checkField('settings.botBrowser', s.botBrowser && ms.offers.browser !== false, (v) => set({ botBrowser: v }), ms.offers.browser === false));
        details.appendChild(node('p', ms.offers.browser === false ? 'hint' : 'hint explain', t(ms.offers.browser === false ? 'browser.noneHere' : 'settings.botBrowserHint')));
        // without a window (#120): the bots keep their browser tools; missing from older backends
        if (s.botBrowserHidden !== undefined && ms.offers.browser !== false) {
            details.appendChild(withTip(checkField('settings.botBrowserHidden', s.botBrowserHidden, (v) => set({ botBrowserHidden: v }), !s.botBrowser), 'settings.botBrowserHiddenTip'));
        }
        // one window with a tab per bot instead of a window each (wish of the user, 2026-12-28); missing from older backends
        if (s.botBrowserShared !== undefined && ms.offers.browser !== false) {
            details.appendChild(withTip(checkField('settings.botBrowserShared', s.botBrowserShared, (v) => set({ botBrowserShared: v }), !s.botBrowser), 'settings.botBrowserSharedTip'));
        }
        // Playwright and Chrome DevTools for every engine, set up like the voice messages (wish of the user, 2026-12-06)
        if (ms.browserAutomation && ms.offers.browser !== false) details.appendChild(automationSetupRow(host, ms.browserAutomation, Boolean(s.botBrowser)));
    }

    details.appendChild(tipHead('h4', 'settings.voice', 'settings.voiceTip'));
    if (ms.voice) details.appendChild(voiceSetupRow(host, ms.voice));
    details.appendChild(withTip(selectField('settings.voiceModel', s.voiceModel, [['', 'settings.voiceModelAuto'], ['large-v3-turbo', 'settings.voiceModelLarge'],
        ['medium', 'settings.voiceModelMedium'], ['small', 'settings.voiceModelSmall'], ['base', 'settings.voiceModelBase']], (v) => set({ voiceModel: v })), 'settings.voiceModelTip'));
    const device = selectField('settings.voiceDevice', s.voiceDevice, [['auto', 'settings.voiceDeviceAuto'], ['cuda', 'settings.voiceDeviceCuda'], ['cpu', 'settings.voiceDeviceCpu']],
        (v) => set({ voiceDevice: v }));
    const preload = withTip(checkField('settings.voicePreload', s.voicePreload, (v) => set({ voicePreload: v })), 'settings.voicePreloadTip');
    // missing from older backends, which do not send elsewhere (#96)
    if (s.voiceElsewhere !== undefined) details.appendChild(withTip(checkField('settings.voiceElsewhere', s.voiceElsewhere, (v) => set({ voiceElsewhere: v })), 'settings.voiceElsewhereTip'));
    details.appendChild(moreFold('settings.more', [device, preload]));
    // Git sign-in for pushes comes from the vault since 2026-12-17 (vault.ts vaultEnv); what this machine still has
    // keeps working and is shown, with a way to remove it
    if (s.gitPushHost || ms.gitPushToken) {
        details.appendChild(tipHead('h4', 'settings.git', 'settings.gitTip')).classList.add('settings-git');
        details.appendChild(node('p', 'hint', t('settings.gitMachineOld', { host: s.gitPushHost || '?' })));
        const drop = node('button', 'btn small', t('settings.gitMachineRemove'));
        drop.type = 'button';
        drop.addEventListener('click', () => sendMachine(host, { gitPushHost: '', gitPushUser: '' }, { gitPushToken: '' }));
        details.appendChild(drop);
    }
    /** @type {HTMLElement[]} */
    const more = [];
    // Older backends do not know the switch; their sessions get the connectors anyway
    if ('claudeAiConnectors' in s) {
        more.push(tipHead('h4', 'settings.connectors', 'settings.connectorsTip'));
        more.push(checkField('settings.claudeAiConnectors', s.claudeAiConnectors, (v) => set({ claudeAiConnectors: v })));
    }
    more.push(tipHead('h4', 'settings.handover', 'settings.handoverTip'));
    more.push(checkField('settings.handoverIde', s.handoverIde && ms.offers.ide, (v) => set({ handoverIde: v }), !ms.offers.ide));
    // Which IDE: a choice among the ones the backend knows; older backends do not know it. An own command in the
    // .env wins, then the choice is shown locked with the reason
    if ('handoverIdeApp' in s) {
        const fromEnv = Boolean(ms.offers.ideFromEnv);
        more.push(selectField('settings.handoverIdeApp', s.handoverIdeApp, HANDOVER_IDES.map((ide) => [ide, `settings.ide.${ide}`]),
            (v) => set({ handoverIdeApp: v }), !ms.offers.ide || !s.handoverIde || fromEnv));
        if (fromEnv) more.push(node('p', 'hint explain', t('settings.handoverIdeFromEnv')));
    }
    more.push(checkField('settings.handoverTerminal', s.handoverTerminal && ms.offers.terminal, (v) => set({ handoverTerminal: v }), !ms.offers.terminal));
    // older backends do not know the target
    if ('handoverDesktop' in s) more.push(checkField('settings.handoverDesktop', s.handoverDesktop && Boolean(ms.offers.desktop), (v) => set({ handoverDesktop: v }), !ms.offers.desktop));

    if (more.length) details.appendChild(moreFold('settings.more', more));
    return details;
}

/**
 * A fold for the rarely changed (wish of the user, 2026-12-17): closed, the search of the settings opens it.
 * @param {string} key the summary's text @param {HTMLElement[]} parts
 */
function moreFold(key, parts) {
    const fold = node('details', 'settings-more');
    const body = node('div', 'settings-more-body');
    body.append(...parts);
    fold.append(node('summary', '', t(key)), body);
    return fold;
}

/** The IDEs of the machine setting, as HANDOVER_IDES in shared/protocol.ts; their names are i18n keys settings.ide.<id>. */
const HANDOVER_IDES = ['vscode', 'cursor', 'windsurf', 'vscode-insiders', 'vscodium'];

/** Download sizes of the speech models, for the setup's progress line. */
const MODEL_SIZES = { 'large-v3-turbo': '1.6 GB', medium: '1.5 GB', small: '0.5 GB', base: '0.15 GB' };

/** @param {{ state: string, detail?: string }} n where Node.js with npm stands on a machine, as a line */
export const nodeText = (n) => (n.state === 'ready' ? t('settings.nodeReady') : n.state === 'installing' ? t('settings.nodeInstalling')
    : n.state === 'failed' ? (n.detail === 'no_manager' ? t('settings.nodeNoManager') : t('settings.nodeFailed', { error: n.detail || '' })) : t('settings.nodeMissing'));

/** Whether Node.js with npm is on the machine, and the button that installs it. */
function nodeSetupRow(host, n) {
    const row = node('div', 'settings-voice-setup settings-node-setup');
    row.appendChild(node('span', 'settings-hint', nodeText(n)));
    if (n.state === 'missing' || n.state === 'failed') {
        const b = node('button', 'btn small', t(n.state === 'failed' ? 'settings.voiceRetry' : 'settings.nodeSetup'));
        b.type = 'button';
        b.addEventListener('click', () => {
            b.disabled = true;
            send({ type: 'node_setup' }, host);
        });
        row.appendChild(b);
    }
    return row;
}

/** @param {{ state: string, detail?: string, versions?: { playwright: string, devtools: string } }} a */
export const automationText = (a) => (a.state === 'ready' ? t('settings.automationReady', { playwright: a.versions?.playwright || '?', devtools: a.versions?.devtools || '?' })
    : a.state === 'installing' ? t('settings.automationInstalling')
        : a.state === 'failed' ? (a.detail === 'no_npm' ? t('settings.automationNoNpm') : t('settings.automationFailed', { error: a.detail || '' }))
            : t('settings.automationMissing'));

/**
 * Whether the browser automation (Playwright MCP, Chrome DevTools MCP) is set up on the machine, and the button that
 * sets it up or brings it to the newest versions. It works only while the bots' browser is on.
 * @param {string} host
 * @param {{ state: string, detail?: string, versions?: { playwright: string, devtools: string } }} a
 * @param {boolean} browserOn
 */
function automationSetupRow(host, a, browserOn) {
    const box = node('div', 'settings-automation');
    box.appendChild(tipHead('h5', 'settings.automation', 'settings.automationTip'));
    const row = node('div', 'settings-voice-setup settings-automation-setup');
    row.appendChild(node('span', 'settings-hint', automationText(a)));
    if (a.state !== 'installing') {
        const label = a.state === 'ready' ? 'settings.automationUpdate' : a.state === 'failed' ? 'settings.voiceRetry' : 'settings.automationSetup';
        const b = node('button', 'btn small', t(label));
        b.type = 'button';
        b.addEventListener('click', () => {
            b.disabled = true;
            send({ type: 'browser_automation_setup' }, host);
        });
        row.appendChild(b);
    }
    box.appendChild(row);
    if (a.state === 'ready' && !browserOn) box.appendChild(node('p', 'hint explain', t('settings.automationBrowserOff')));
    return box;
}

/** @param {{ state: string, detail?: string, speech?: boolean }} voice where the voice messages stand on a machine, as a line */
export function voiceText(voice) {
    const detail = voice.detail === 'no_python' ? t('settings.voiceNoPython') : voice.detail || '';
    const model = voice.state === 'installing' && voice.detail?.startsWith('model:') ? voice.detail.slice(6) : '';
    // ready without `speech`: an environment from before the voice for reading aloud, or a Python of one's own without it
    return voice.state === 'ready' ? t(voice.speech === false ? 'settings.voiceReadyNoSpeech' : 'settings.voiceReady')
        : model ? t('settings.voiceInstallingModel', { model: withoutVersion(model), size: MODEL_SIZES[model] || '?' })
        : voice.state === 'installing' ? t(voice.detail === 'packages' ? 'settings.voiceInstallingPackages' : voice.detail === 'voices' ? 'settings.voiceInstallingVoices' : 'settings.voiceInstalling')
            : voice.state === 'failed' ? t('settings.voiceFailed', { error: detail })
                : voice.state === 'unavailable' ? t('settings.voiceUnavailable') : t('settings.voiceMissing');
}

/** Whether voice messages work on the machine, and the button that sets them up. */
function voiceSetupRow(host, voice) {
    const row = node('div', 'settings-voice-setup');
    row.appendChild(node('span', 'settings-hint', voiceText(voice)));
    if (voice.state === 'missing' || voice.state === 'failed') {
        const b = node('button', 'btn small', t(voice.state === 'failed' ? 'settings.voiceRetry' : 'settings.voiceSetup'));
        b.type = 'button';
        b.addEventListener('click', () => {
            b.disabled = true;
            send({ type: 'voice_setup' }, host);
        });
        row.appendChild(b);
    }
    return row;
}

// ---------------------------------------------------------------- Settings shared by the bots

/** Like the language, to every machine that is awake: each stores them, the sync settles the rest. */
function sendShared(settings, apiKeys) {
    if (state.online.length) savePending.add('*');
    for (const machine of state.online) send({ type: 'settings_save', settings, ...(apiKeys ? { apiKeys } : {}) }, machine);
}

export function renderSharedSettings() {
    const s = state.settings || {};
    const asleep = !state.online.length;
    el.settingsBotsAsleep.hidden = !asleep;
    el.settingsAiAsleep.hidden = !asleep;
    for (const c of [el.settingsReadAloud, el.settingsVoiceLanguage, el.settingsSpeechTerms, el.settingsBotApproval, el.settingsLead, el.settingsExplain, el.settingsPushPreview, el.settingsGitPull, el.settingsTasksAutoTick, el.settingsCelebrate]) c.disabled = asleep;
    el.settingsReadAloud.value = readAloudChoice(s);
    el.settingsTalkMode.value = s.talkMode || 'app';
    el.settingsVoiceLanguage.value = s.voiceLanguage || '';
    // the start list until the user keeps one of their own (local/src/speech-terms.ts); not while typing in it
    if (document.activeElement !== el.settingsSpeechTerms) el.settingsSpeechTerms.value = (s.speechTerms || SPEECH_TERMS_START).join(', ');
    el.settingsBotApproval.value = s.botApproval || 'risky';
    renderLeadChoice(s.lead || '');
    refreshTeamMap();
    el.settingsExplain.checked = s.explain === true;
    renderOpenfolkRules(s.rulesOff || [], asleep);
    el.settingsPushPreview.value = s.pushPreview || 'title';
    el.settingsDigest.checked = !!s.routineDigest;
    el.settingsDigestTimes.hidden = !s.routineDigest;
    // not under the user's hands: a time field reports every digit
    for (const [x, v] of /** @type {const} */ ([[el.settingsDigestFrom, s.routineDigest?.from || '22:00'], [el.settingsDigestTo, s.routineDigest?.to || '07:00']])) {
        if (document.activeElement !== x) x.value = v;
    }
    for (const x of [el.settingsDigest, el.settingsDigestFrom, el.settingsDigestTo]) x.disabled = asleep;
    el.settingsGitPull.checked = s.gitAutoPull !== false;
    el.settingsTasksAutoTick.checked = s.tasksAutoTick !== false;
    el.settingsCelebrate.checked = s.celebrate !== false;
    el.settingsJobQueue.checked = s.jobQueue === true;
    renderCloseQuietChoice(s.closeQuietDays ?? 0, asleep);
    renderPauseHintChoice(s.pauseHintTokens ?? PAUSE_HINT_TOKENS);
    renderGitHook(s, asleep);
    renderAssistants();
    renderRegistration(s.registrationProfile || {}, asleep);
    renderAiServices();
}

/** OpenFolk's recommended rules in the order of OPENFOLK_RULES in shared/protocol.ts. */
export const OPENFOLK_RULES = ['tasksCrossTick', 'checkFirst', 'parallelWork', 'aiEffort'];

/**
 * OpenFolk's recommended rules, a switch each (wish of the user, 2026-12-12): all on until switched off; the account
 * keeps the ones switched off (rulesOff), every bot's system prompt carries the others.
 * @param {string[]} off
 * @param {boolean} asleep
 */
function renderOpenfolkRules(off, asleep) {
    const list = document.getElementById('settings-openfolk-rules-list');
    if (!list) return;
    list.replaceChildren(...OPENFOLK_RULES.map((rule) => {
        const box = /** @type {HTMLInputElement} */ (node('input'));
        box.type = 'checkbox';
        box.dataset.rule = rule;
        box.checked = !off.includes(rule);
        box.disabled = asleep;
        box.addEventListener('change', () => {
            const now = [...list.querySelectorAll('input[data-rule]')].filter((x) => !(/** @type {HTMLInputElement} */ (x)).checked).map((x) => /** @type {HTMLElement} */ (x).dataset.rule);
            chooseShared('rulesOff', now);
        });
        const label = node('label', 'check');
        label.append(box, ' ', node('span', '', t(`settings.rule.${rule}`)));
        return label;
    }));
}

/**
 * The account's webhook for pushes (wish of the user, 2026-12-07): its address to copy for GitHub, Forgejo or GitLab,
 * a new one or none. Only while the repos are kept up to date; the machines make it, so not while all sleep.
 */
function renderGitHook(s, asleep) {
    const box = el.settingsGitHook;
    box.hidden = s.gitAutoPull === false;
    if (box.hidden) return;
    const act = (/** @type {'create' | 'remove'} */ action) => {
        // one machine makes it, the sync takes it to the others; a second token from another machine would only win or lose
        const m = state.online[0];
        if (m) send({ type: 'git_hook', action }, m);
    };
    const head = node('div', 'git-hook-head');
    head.appendChild(node('span', '', t('settings.gitHook')));
    const out = [head];
    if (s.gitHookUrl) {
        out.push(copyRow(s.gitHookUrl, 'settings.gitHookCopy'), node('p', 'hint explain', t('settings.gitHookHint')));
        const actions = node('div', 'todo-actions');
        const renew = node('button', 'btn small', t('settings.gitHookRenew'));
        const remove = node('button', 'btn small danger', t('settings.gitHookRemove'));
        for (const b of [renew, remove]) /** @type {HTMLButtonElement} */ (b).type = 'button';
        /** @type {HTMLButtonElement} */ (renew).disabled = asleep;
        /** @type {HTMLButtonElement} */ (remove).disabled = asleep;
        renew.addEventListener('click', () => act('create'));
        remove.addEventListener('click', () => act('remove'));
        actions.append(renew, remove);
        out.push(actions);
    } else {
        const create = node('button', 'btn small', t('settings.gitHookCreate'));
        /** @type {HTMLButtonElement} */ (create).type = 'button';
        /** @type {HTMLButtonElement} */ (create).disabled = asleep;
        create.addEventListener('click', () => act('create'));
        out.push(create);
    }
    box.replaceChildren(...out);
}

/** The lead of all bots: none or one of the bots by name; a lead whose bot is gone shows as none. */
function renderLeadChoice(lead) {
    const bots = [...state.bots].sort((a, b) => a.name.localeCompare(b.name));
    el.settingsLead.replaceChildren(new Option(t('team.noLead'), ''), ...bots.map((b) => new Option(b.area ? `${b.name} – ${b.area}` : b.name, b.id)));
    el.settingsLead.value = bots.some((b) => b.id === lead) ? lead : '';
    // its chat and its setup once more, for admins and only with a lead chosen
    $('settings-lead-actions').hidden = !el.settingsLead.value || !(!state.account || state.account.admin);
}

/** The fields of a registration profile, in the order the forms show them (REGISTRATION_FIELDS in shared/protocol.ts). */
export const REGISTRATION_FIELDS = ['company', 'contact', 'email', 'phone', 'street', 'postcode', 'city', 'state', 'country', 'vat_id', 'website'];
const REGISTRATION_TEXT = {
    company: 'registration.company', contact: 'registration.contact', email: 'registration.email', phone: 'registration.phone', street: 'registration.street',
    postcode: 'registration.postcode', city: 'registration.city', state: 'registration.state', country: 'registration.country', vat_id: 'registration.vatId', website: 'registration.website',
};
export const registrationLabel = (k) => t(REGISTRATION_TEXT[k] || k);
let registrationTimer = null;

/** The central registration profile: saves itself after a pause; not redrawn while one of its fields is being typed in. */
function renderRegistration(profile, asleep) {
    const box = el.settingsRegistrationFields;
    // the entry in Setup: the company (or contact) and how many fields are filled in
    const filled = REGISTRATION_FIELDS.filter((k) => profile[k]);
    const sum = document.getElementById('settings-registration-sum');
    if (sum) sum.textContent = filled.length ? t('settings.registrationSum', { name: profile.company || profile.contact || '', n: filled.length, all: REGISTRATION_FIELDS.length }).replace(/^ · /, '') : t('settings.registrationEmpty');
    const open = /** @type {HTMLButtonElement | null} */ (document.getElementById('settings-registration-open'));
    if (open) open.onclick = () => openSettingsDialog(t('settings.registration'), /** @type {HTMLElement} */ (document.getElementById('settings-registration-page')));
    if (box.contains(document.activeElement)) return;
    box.replaceChildren(...REGISTRATION_FIELDS.map((k) => {
        const l = node('label');
        const i = /** @type {HTMLInputElement} */ (node('input'));
        i.dataset.field = k;
        i.value = profile[k] || '';
        i.disabled = asleep;
        i.addEventListener('input', () => {
            clearTimeout(registrationTimer);
            registrationTimer = setTimeout(() => {
                const p = {};
                noteField(i);
                for (const f of box.querySelectorAll('input')) if (/** @type {HTMLInputElement} */ (f).value.trim()) p[/** @type {HTMLInputElement} */ (f).dataset.field] = /** @type {HTMLInputElement} */ (f).value.trim();
                sendShared({ registrationProfile: p });
            }, 800);
        });
        l.append(node('span', '', registrationLabel(k)), i);
        return l;
    }));
}

// ---------------------------------------------------------------- AI services (the shared API keys)
// A list of the providers with a key and what each is used for right now; "add" opens one form for the next one.

/** In the order the list and the form show them. */
const AI_PROVIDERS = ['openai', 'gemini', 'elevenlabs', 'inworld'];

/** Whose key makes the pictures, as photoModel() in local/src/suggestions.ts resolves it: Google, or OpenAI when only its key is stored. */
function pictureProvider(keys) {
    const chosen = state.settings?.avatarModel === 'gpt-image-1' ? 'openai' : 'gemini';
    return keys[chosen] ? chosen : chosen === 'openai' ? 'gemini' : 'openai';
}

/** What a provider is used for: pictures, the voice (as speechProvider() in local/src/speech.ts resolves it), the voice dialog. */
function aiUses(name, keys) {
    const uses = [];
    if (pictureProvider(keys) === name) uses.push(t('ai.useAvatar'));
    if (cloudProvider(el.settingsReadAloud.value, keys) === name) uses.push(t('ai.useVoice'));
    if (name === 'openai' && el.settingsTalkMode.value !== 'app') uses.push(t('ai.useTalk'));
    return uses.length ? uses.join(', ') : t('ai.unused');
}

/** The list and the "add" button; the choices of the voice apply here at once, before the answer. */
export function renderAiServices() {
    const keys = (state.settings || {}).apiKeys || {};
    const asleep = !state.online.length;
    const stored = AI_PROVIDERS.filter((k) => keys[k]);
    // one list with the password managers (Setup › Vault › Tools): only the keys' rows are drawn anew, before theirs
    for (const li of el.aiList.querySelectorAll(':scope > li[data-provider]')) li.remove();
    const before = el.aiList.querySelector(':scope > li[data-manager], :scope > .empty-small');
    for (const name of stored) {
        const li = node('li');
        li.dataset.provider = name;
        const text = node('div', 'd-text');
        text.append(node('strong', '', t(`ai.${name}`)), node('span', '', t('ai.stored', { uses: aiUses(name, keys) })));
        const actions = node('div', 'account-actions');
        const replace = rowButton('key', t('rowOpen.replaceKey', { name: t(`ai.${name}`) }), 'settings-ai-replace');
        replace.disabled = asleep;
        replace.addEventListener('click', () => openAiForm(name));
        const remove = rowTrash(t('rowOpen.removeKey', { name: t(`ai.${name}`) }), 'settings-ai-remove');
        remove.disabled = asleep;
        remove.addEventListener('click', async () => { if (await confirmDialog(t('settings.keyRemoveConfirm'))) sendShared({}, { [name]: '' }); });
        actions.append(replace, remove);
        li.append(brandLogo(name), text, actions);
        el.aiList.insertBefore(li, before);
    }
    toolsEmptyLine(el.aiList);
    const free = AI_PROVIDERS.filter((k) => !keys[k]);
    if (free.length) el.aiAddRow.dataset.keysFree = '1';
    else delete el.aiAddRow.dataset.keysFree;
    el.aiAddRow.hidden = !free.length && !managersToAdd().length;
    el.aiAdd.disabled = asleep;
    // the key just saved arrived: the form for it is done
    if (!el.aiForm.hidden && !el.aiProvider.disabled && !free.includes(el.aiProvider.value)) closeAiForm();
}

/**
 * "Add" in Tools: a key for a provider without one or a password manager not set up, both in one choice (wish of the
 * user, 2026-12-22); with `name` the form to replace that provider's key.
 */
export function openAiForm(name = '') {
    const keys = (state.settings || {}).apiKeys || {};
    const managers = name ? [] : managersToAdd();
    for (const o of el.aiProvider.options) o.hidden = o.value.startsWith('pm:') ? !managers.includes(o.value.slice(3)) : name ? o.value !== name : Boolean(keys[o.value]);
    const pmGroup = /** @type {HTMLOptGroupElement | null} */ (document.getElementById('settings-ai-pm-group'));
    if (pmGroup) pmGroup.hidden = !managers.length;
    el.aiProvider.value = name || AI_PROVIDERS.find((k) => !keys[k]) || (managers[0] ? `pm:${managers[0]}` : AI_PROVIDERS[0]);
    el.aiProvider.disabled = Boolean(name);
    el.aiKey.value = '';
    aiPickChanged();
    openSettingsDialog(name ? t(`ai.${name}`) : t('tools.add'), el.aiForm, true);
    focusFirst(el.aiProvider.disabled ? el.aiKey : el.aiProvider);
}

/** A password manager chosen: no key field here, "Next" leads to its own page. */
export function aiPickChanged() {
    const pm = el.aiProvider.value.startsWith('pm:');
    const row = document.getElementById('settings-ai-key-row');
    if (row) row.hidden = pm;
    el.aiSave.textContent = t(pm ? 'tools.next' : 'settings.keySave');
}

export function closeAiForm() {
    closeSettingsDialog(el.aiForm);
    el.aiForm.hidden = true;
    el.aiKey.value = '';
}

export function saveAiKey() {
    if (el.aiProvider.value.startsWith('pm:')) {
        const manager = el.aiProvider.value.slice(3);
        closeAiForm();
        addPasswordManager(manager);
        return;
    }
    const v = el.aiKey.value.trim();
    if (!v) { el.aiKey.focus(); return; }
    sendShared({}, { [el.aiProvider.value]: v });
    closeAiForm();
}

/** A change on the settings page (start.js wires the fields). */
/** The same start list as local/src/speech-terms.ts, shown until the user keeps one of their own. */
const SPEECH_TERMS_START = ['OpenFolk', 'Claude Code', 'Codex', 'Cursor', 'Copilot', 'GitHub', 'Coolify', 'Whisper'];

/** The words for voice messages as typed: comma or line separated. */
export function saveSpeechTerms() {
    const terms = [...new Set(el.settingsSpeechTerms.value.split(/[,\n;]/).map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean))].slice(0, 40);
    sendShared({ speechTerms: terms });
}

/** After how many quiet days further chats close by themselves (SharedSettings.closeQuietDays); 0 = never. */
const CLOSE_QUIET_CHOICES = [0, 7, 14, 30];

/** "Close quiet chats": never or after how many days. @param {number} value @param {boolean} asleep */
function renderCloseQuietChoice(value, asleep) {
    const pick = /** @type {HTMLSelectElement | null} */ (document.getElementById('settings-close-quiet'));
    if (!pick) return;
    // a bot may have set another number of days
    const values = [...new Set([...CLOSE_QUIET_CHOICES, value])].sort((a, b) => a - b);
    pick.replaceChildren(...values.map((v) => {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', v ? tn('settings.closeQuietAfter', v) : t('settings.closeQuietOff')));
        o.value = String(v);
        return o;
    }));
    pick.value = String(value);
    pick.disabled = asleep;
    pick.onchange = () => chooseShared('closeQuietDays', Number(pick.value));
}

/** "Offer to compact after a pause": off or from how many tokens of context. @param {number} value */
function renderPauseHintChoice(value) {
    const pick = /** @type {HTMLSelectElement | null} */ (document.getElementById('settings-pause-hint'));
    if (!pick) return;
    const values = PAUSE_HINT_CHOICES.includes(value) ? [...PAUSE_HINT_CHOICES] : [...PAUSE_HINT_CHOICES, value];
    pick.replaceChildren(...values.map((v) => {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', v ? t('settings.pauseHintFrom', { tokens: v.toLocaleString(locale()) }) : t('settings.pauseHintOff')));
        o.value = String(v);
        return o;
    }));
    pick.value = String(value);
    pick.onchange = () => chooseShared('pauseHintTokens', Number(pick.value));
}

export function chooseShared(field, value) {
    sendShared({ [field]: value });
}

/** The quiet hours of the routines as chosen; null switches them off. A time field left empty saves nothing. */
export function saveDigest() {
    const on = el.settingsDigest.checked;
    el.settingsDigestTimes.hidden = !on;
    const from = el.settingsDigestFrom.value, to = el.settingsDigestTo.value;
    if (on && (!from || !to)) return;
    chooseShared('routineDigest', on ? { from, to } : null);
}

/** The longest name shown for a machine (shared/protocol.ts MACHINE_LABEL_MAX). */
const MACHINE_LABEL_MAX = 40;

/** A machine's shown name, shared by the account ('' = its relay name again); every place that shows it follows. */
function saveMachineLabel(host, label) {
    const machineLabels = { ...state.settings?.machineLabels };
    const clean = label.replace(/\s+/g, ' ').trim().slice(0, MACHINE_LABEL_MAX);
    if (clean && clean !== host.toUpperCase()) machineLabels[host] = clean;
    else delete machineLabels[host];
    state.settings = { ...state.settings, machineLabels };
    chooseShared('machineLabels', machineLabels);
    machineLabelsChanged();
}

/** Machine names appear in nearly every view: they all draw anew, as after a change of language. */
const machineLabelsChanged = () => document.dispatchEvent(new Event('openfolk:language'));

/** New state from a backend (or an error): switching is finished for this machine. True when the user had started a switch. */
export function autologonReported(host, ok = false) {
    const switching = autologonPending.delete(host);
    if (switching && ok) showSaved();
    if (!el.settings.hidden) renderSettings();
    return switching;
}

/** The shared chat list of all accounts this device is signed in to, on or off (others.js). */
export function chooseAllAccounts() {
    setShowAllAccounts(el.settingsAllAccounts.checked);
    showSaved();
}

// ---------------------------------------------------------------- Language

/** Machines this page has already told the browser language (once per page, see receiveSettings). */
const languageOffered = new Set();

/** Choice in the settings: '' = automatic, otherwise the language for this device and, shared, for the bots. */
export function chooseLanguage(value) {
    writeSetting(LANGUAGE_KEY, isLanguage(value) ? value : '');
    if (isLanguage(value)) for (const machine of state.online) send({ type: 'language', language: value }, machine);
    if (setLanguage(resolveLanguage())) document.dispatchEvent(new Event('openfolk:language'));
    showSaved();
}

/**
 * Shared settings from a backend (the newest wins). The language applies here unless this device chose its own.
 * A backend whose language was never chosen (no `updatedAt`) gets this page's language once, so the bots answer
 * in the language of the first browser without anybody having to pick it.
 */
export function receiveSettings(settings, machine) {
    if (!settings) return;
    if (!settings.updatedAt) {
        if (machine && !languageOffered.has(machine)) {
            languageOffered.add(machine);
            send({ type: 'language', language: i18n.language }, machine);
        }
        return;
    }
    if (state.settings && (state.settings.updatedAt || '') > settings.updatedAt) return;
    const reordered = (state.settings?.machineOrder || []).join() !== (settings.machineOrder || []).join();
    const relabeled = JSON.stringify(state.settings?.machineLabels || {}) !== JSON.stringify(settings.machineLabels || {});
    // a backend before the lead of all bots leaves it out: that is no removal ('' is)
    if (!('lead' in settings) && state.settings?.lead !== undefined) settings = { ...settings, lead: state.settings.lead };
    state.settings = settings;
    showReleaseTour();
    if (!el.settings.hidden) renderSharedSettings();
    // "Show when something gets done" switched: the frames of the pictures follow
    wearLevels();
    // another device moved the machines: every list of them follows
    if (reordered) renderMachines();
    // another device renamed a machine: every place that shows it follows
    if (relabeled) machineLabelsChanged();
    // the explain mode puts its button into every bot's head
    explainChanged();
    terminalSettingsChanged();
    if (!isLanguage(settings.language)) return;
    writeSetting(BACKEND_LANGUAGE_KEY, settings.language);
    if (!readSetting(LANGUAGE_KEY) && setLanguage(settings.language)) document.dispatchEvent(new Event('openfolk:language'));
}

// ================================================================ Devices and keys

export function renderDevices(list, current) {
    el.deviceList.innerHTML = '';
    for (const d of list) {
        const li = node('li', d.id === current ? 'current-device' : '');
        const text = node('div', 'd-text');
        const name = node('strong', '', d.name);
        if (d.id === current) name.appendChild(node('span', 'tag', t('devices.thisDevice')));
        text.append(name, node('span', '', t('devices.meta', { lastSeen: clockTime(d.lastSeen), ip: d.ip, created: new Date(d.created).toLocaleDateString(locale()) })));
        const logout = node('button', 'btn small danger', t('devices.logout'));
        logout.type = 'button';
        logout.addEventListener('click', async () => {
            const question = d.id === current ? t('devices.logoutThisConfirm') : t('devices.logoutConfirm', { name: d.name });
            if (await confirmDialog(question)) send({ type: 'device_logout', id: d.id });
        });
        li.append(text, logout);
        el.deviceList.appendChild(li);
    }
    if (!list.length) el.deviceList.appendChild(node('li', 'empty-small', t('devices.none')));
}

/** How the next pairing link is shown: as a QR code to scan ("Show QR code") or as a link to send ("Send link"). */
let pairMode = /** @type {'qr' | 'link'} */ ('qr');

/** Asks a backend for a pairing link for one more device of this account; renderPairLink shows it. */
export function requestPairLink(/** @type {'qr' | 'link'} */ mode) {
    pairMode = mode;
    el.pairCreate.disabled = true;
    el.pairSend.disabled = true;
    send({ type: 'pair_link' });
}

/**
 * Pairing link for one more device (from a backend, "pair_link"): the link to copy, the QR code and until when it
 * works; asked for as a link to send, the link alone with "Share" where the system can. `null` clears the box; the button is usable again once a backend answered or on opening the dialog. The
 * invitation to a new account (accounts.js) shows the same in its own box with its own hint.
 * @param {{ url: string, expiresAt: string, svg: string, e2e: boolean } | null} link
 * @param {HTMLElement} [box]
 * @param {string} [hint]
 */
export function renderPairLink(link, box = el.pairBox, hint) {
    const own = box === el.pairBox;
    if (own) el.pairCreate.disabled = el.pairSend.disabled = false;
    box.replaceChildren();
    if (!link) {
        closeSettingsDialog(box);
        box.hidden = true;
        return;
    }
    const asLink = own && pairMode === 'link';
    if (own) openSettingsDialog(t(asLink ? 'pair.send' : 'accounts.pairTitle'), box);
    else box.hidden = false;
    const qr = node('div', 'pair-qr');
    // SVG from the backend (qrcode library), sanitized like everything else that arrives as markup
    qr.innerHTML = DOMPurify.sanitize(link.svg, { USE_PROFILES: { svg: true } });
    const url = /** @type {HTMLInputElement} */ (node('input'));
    url.type = 'text';
    url.readOnly = true;
    url.value = link.url;
    url.addEventListener('focus', () => url.select());
    const copy = node('button', 'btn small', t('pair.copy'));
    copy.type = 'button';
    copy.addEventListener('click', () => {
        if (navigator.clipboard) navigator.clipboard.writeText(link.url).then(() => { copy.textContent = t('pair.copied'); }, () => undefined);
    });
    const row = node('div', 'pair-url');
    row.append(url, copy);
    if (asLink) {
        // Sent to the new device (a message to oneself, AirDrop, mail); the share sheet needs this tap, not the reply's
        if (typeof navigator.share === 'function') {
            const share = node('button', 'btn small', t('pair.share'));
            share.type = 'button';
            share.addEventListener('click', () => void navigator.share({ url: link.url }).catch(() => undefined));
            row.append(share);
        }
        box.append(row, node('p', 'hint', t('pair.sendHint', { until: clockTime(link.expiresAt) })));
        return;
    }
    box.append(qr, row, node('p', 'hint', hint || t(link.e2e ? 'pair.hintWithKey' : 'pair.hint', { until: clockTime(link.expiresAt) })));
}

// ---------------------------------------------------------------- Second factor

/** A code field and a button; the code goes to the relay with `type`. */
function totpCodeRow(buttonKey, type, danger = false) {
    const row = node('div', 'totp-row');
    const input = /** @type {HTMLInputElement} */ (node('input'));
    input.inputMode = 'numeric';
    input.autocomplete = 'one-time-code';
    // room for the space many authenticator apps show in the middle
    input.maxLength = 7;
    input.placeholder = t('totp.codePlaceholder');
    const b = node('button', danger ? 'btn danger' : 'btn', t(buttonKey));
    b.type = 'button';
    const go = () => {
        const code = input.value.replace(/\s/g, '');
        if (!/^\d{6}$/.test(code)) return totpError(t('totp.sixDigits'));
        totpHome().querySelector('.error')?.remove();
        send({ type, code });
    };
    b.addEventListener('click', go);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    row.append(input, b);
    return row;
}

/** Where the code field is right now: the setup in the settings dialog, or the block in the settings. */
const totpHome = () => (el.totpSetup.hidden ? el.totpBox : el.totpSetup);

/** State from the relay ("totp"): set up or not; nothing at all for an account that may not set it. A setup open in the dialog is done. */
export function renderTotp(status) {
    if (!el.totpSetup.hidden) closeSettingsDialog(el.totpSetup);
    el.totpSetup.replaceChildren();
    el.totpTitle.hidden = el.totpBox.hidden = !status.available;
    el.totpBox.replaceChildren();
    if (!status.available) return;
    if (status.active) {
        el.totpBox.append(node('p', '', t('totp.on')), node('p', 'hint', t('totp.offHint')), totpCodeRow('totp.switchOff', 'totp_off', true));
        return;
    }
    const start = node('button', 'btn', t('totp.setUp'));
    start.type = 'button';
    start.addEventListener('click', () => {
        let label = 'OpenFolk';
        try { label = new URL(relayAddress()).host || label; } catch { /* keep the default */ }
        send({ type: 'totp_begin', label });
    });
    const actions = node('div', 'actions left');
    actions.appendChild(start);
    el.totpBox.append(node('p', '', t('totp.offText')), actions);
}

/**
 * The new secret, in the settings dialog (wish of the user, 2026-12-10; until then inside the block): QR code for the
 * authenticator app, the key to type in, and the confirmation with a code. Closing the dialog cancels nothing on the
 * relay: the secret only counts once confirmed.
 */
export function renderTotpSetup(setup) {
    const box = el.totpSetup;
    box.replaceChildren();
    const qr = node('div', 'pair-qr');
    if (typeof (/** @type {any} */ (window).qrcode) === 'function') qr.appendChild(qrSvg(setup.uri));
    const key = node('code', 'totp-secret', setup.secret.replace(/(.{4})/g, '$1 ').trim());
    const cancel = node('button', 'btn small', t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => send({ type: 'totp_status' }));
    box.append(node('p', '', t('totp.scan')), qr, node('p', 'hint', t('totp.typeKey')), key, node('p', '', t('totp.confirmText')),
        totpCodeRow('totp.confirm', 'totp_confirm'), cancel);
    // only asked for from the open settings
    if (el.settings.hidden) return;
    openSettingsDialog(t('totp.title'), box, true);
    focusFirst(/** @type {HTMLInputElement | null} */ (box.querySelector('input')));
}

export function totpError(message) {
    const home = totpHome();
    home.querySelector('.error')?.remove();
    const p = node('p', 'error', message);
    const row = home.querySelector('.totp-row');
    if (row) row.after(p);
    else home.appendChild(p);
}

export function showE2eStatus() {
    el.e2eStatus.textContent = e2e.key
        ? '🔒 ' + t('e2e.statusOn')
        : e2e.seenActive ? t('e2e.statusMissing') : t('e2e.statusOff');
    el.e2eDelete.hidden = !e2e.key;
}
