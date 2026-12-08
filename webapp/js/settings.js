/* OpenFolk web app: settings (appearance, language, autologin per machine, entry to notifications and devices). */
import { BACKEND_LANGUAGE_KEY, LANGUAGE_KEY, i18n, isLanguage, locale, readSetting, resolveLanguage, setLanguage, t, writeSetting } from './i18n.js';
import { renderKeySettings } from './shortcuts.js';
import { BUBBLE_DEFAULT, BUBBLE_KEY, PROTOCOL_VERSION, SUPPORT_MAIL, THEME_KEY, el, md, node, sortMachines, state, storage, toast } from './core.js';
import { clockTime, e2e, send, upper } from './e2e.js';
import { RELAY_VERSION_SINCE, askAutologon, machineCan, relayStatus, renderMachines } from './machines.js';
import { makeSortable, sorting } from './sortable.js';
import { setShowAllAccounts } from './others.js';
import { qrSvg } from './qr-login.js';
import { layoutPanes } from './panes.js';
import { desktopUpdates, desktopVersion, focusFirst, iosBrowserTab, relayAddress, relayHost } from './platform.js';
import { loadPushSettings } from './push.js';
import { loadAccounts } from './accounts.js';
import { relayClaimForm } from './relay-claim.js';
import { relayLeaveBlock, relayOrderBlock } from './relay-order.js';
import { closeSettingsDialog, openSettingsDialog, withoutVersion } from './menus.js';
import { copyRow, pickFolderOn } from './editors.js';
import { autoReadOn } from './read-aloud.js';
import { dictationOn } from './voice.js';
import { RELEASES, VERSION } from './release.js';
import { alertDialog, confirmDialog } from './dialogs.js';
import { renderVault } from './vault.js';
import { loadUsage } from './usage.js';
import { loadHosting } from './hosting.js';
import { renderPlanMeterChoice } from './list.js';
import { refreshTeamMap } from './team-map.js';
import { explainChanged } from './explain.js';
import { terminalSettingsChanged } from './terminal.js';
import { markInfo, refreshSettingsSide } from './settings-side.js';

// ================================================================ Settings

/** Machines whose autologin is being switched (until their backend reports the new state). */
const autologonPending = new Set();

/** Saves waiting for their backend's answer: machine names, '*' for the shared settings; the answer shows a toast. */
const savePending = new Set();

/** A backend answered with its settings: if this page asked for the change, it is saved. */
export function settingsSaved(key) {
    if (savePending.delete(key)) toast(t('settings.saved'));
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
    toast(t('settings.saved'));
}

export function openSettings() {
    // Only an iPhone or iPad in a Safari tab needs the notes on the home screen app
    for (const note of el.settings.querySelectorAll('.ios-hint')) /** @type {HTMLElement} */ (note).hidden = !iosBrowserTab();
    renderBubbleChoice();
    renderPlanMeterChoice();
    renderKeySettings();
    el.settingsTheme.value = storage.get(THEME_KEY) || 'auto';
    el.settingsAutoRead.checked = autoReadOn();
    el.settingsDictation.checked = dictationOn();
    el.settingsLanguage.value = readSetting(LANGUAGE_KEY);
    // Query the state fresh: the backend caches it for up to a minute, a password stored just now would be missing
    for (const h of state.online) if (machineCan(h, 'autologon')) send({ type: 'machine_autologon' }, h);
    // Answered for the main account only; then "Add machine" and "Log out" for joined machines appear
    send({ type: 'machine_tokens' });
    renderMachineJoin(null);
    renderSettings();
    renderVault();
    loadUsage();
    loadHosting();
    loadPushSettings();
    loadDevices();
    loadAccounts();
    jumpedTo = null;
    el.settings.hidden = false;
    layoutPanes();
    refreshSettingsSide();
}

// ---------------------------------------------------------------- Tabs: anchors to the blocks

/** The headings of the blocks this device shows; the tabs and the palette's hits lead to them. */
export function settingsHeadings() {
    return /** @type {HTMLElement[]} */ ([...el.settings.querySelectorAll('.dialog h3')])
        .filter((h) => !h.parentElement.closest('[hidden]:not(#settings)'));
}

/** The headings behind the tabs, in their order. */
let tabHeads = [];
/** The block a tab jumped to: marked until the user scrolls, because a short last block never reaches the top. */
let jumpedTo = null;
let tabsFrame = 0;

/** Tabs for the blocks shown right now; blocks appear and go with the answers of the backends and the relay. */
function renderSettingsTabs() {
    tabsFrame = 0;
    if (el.settings.hidden) return;
    const heads = settingsHeadings();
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
    // the explanation of that block in the column next to the settings
    markInfo(on?.dataset.i18n || '');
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
    openSettings();
    block.scrollIntoView({ block: 'start' });
}

/** The settings of one machine, opened at one of its blocks. */
function openMachineSettingsAt(host, selector) {
    openMachines.add(host);
    openSettings();
    const at = el.settingsMachines.querySelector(`details.settings-machine[data-host="${CSS.escape(host)}"] ${selector}`);
    (at || el.settingsMachines).scrollIntoView({ block: 'start' });
}

/** At "Pushing with git" (a clone that lacked credentials leads here). */
export const openGitSettings = (host) => openMachineSettingsAt(host, '.settings-git');

/** At the voice setup (the microphone of a bot whose machine cannot transcribe leads here, #75). */
export const openVoiceSettings = (host) => openMachineSettingsAt(host, '.settings-voice-setup');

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
    el.relayClaimBox.querySelector('form')?.remove();
    if (form) el.relayClaimBox.append(form);
    for (const [box, block] of /** @type {const} */ ([[el.relayOrderBox, relayOrderBlock(renderRelayClaim)], [el.relayLeaveBox, relayLeaveBlock(renderRelayClaim)]])) {
        box.hidden = !block;
        box.querySelector('.relay-order, .relay-leave')?.remove();
        if (block) box.append(block);
    }
}

export function renderSettings() {
    // while a machine is dragged, a new state of the machines waits for the drop (which draws it all anew)
    if (sorting(el.settingsMachines)) return;
    const st = state.machineStatus;
    // A machine bound to an account by a setup link is that person's: it leaves with the account, not from this list
    const joined = (state.machineTokens || []).filter((x) => !x.account).map((x) => x.machine);
    const hosts = sortMachines(new Set([...state.online, ...(st ? Object.keys(st.hosts || {}) : []), ...joined]));
    el.machineAddRow.hidden = !state.machineTokens || !state.online.length;
    // A click opens <details> at once but fires 'toggle' a task later; a render in between would close it again
    for (const d of el.settingsMachines.querySelectorAll('details.settings-machine')) {
        const host = /** @type {HTMLDetailsElement} */ (d).dataset.host ?? '';
        if (/** @type {HTMLDetailsElement} */ (d).open) openMachines.add(host);
        else openMachines.delete(host);
    }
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
        const hint = !connected ? t('settings.autologonAsleep')
            : !available ? t('settings.autologonUnavailable')
            : pending ? t('settings.autologonSwitching')
                : !auto ? t('settings.autologonQuerying')
                    : !auto.on && !auto.password ? t('settings.autologonNoPassword')
                        : auto.on ? t('settings.autologonOn') : t('settings.autologonOff');
        li.append(label, node('span', 'settings-hint', hint));
        if (joined.includes(h)) li.appendChild(machineLogout(h));
        const ms = connected ? state.machineSettings[h] : null;
        if (ms) li.appendChild(machineForm(h, ms));
        el.settingsMachines.appendChild(li);
    }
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

/** The coding agents of every machine that is awake, first in "AI services"; the machine's name only with several. */
function renderAgents(hosts) {
    const awake = hosts.filter((h) => state.online.includes(h) && state.machineSettings[h]);
    el.settingsAgents.replaceChildren();
    if (!awake.length) el.settingsAgents.appendChild(node('p', 'hint', t('ai.agentsAsleep')));
    for (const h of awake) {
        const box = node('div', 'settings-agents-machine');
        box.dataset.host = h;
        if (awake.length > 1) box.appendChild(node('strong', 'settings-agents-name', upper(h)));
        providersForm(h, state.machineSettings[h], box);
        el.settingsAgents.appendChild(box);
    }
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
        auto.addEventListener('change', () => void desktopUpdates.auto(auto.checked).then(showUpdate));
        label.append(auto, ' ', node('span', '', t('about.updateAuto')));
        parts.push(label);
        if (s.forced) parts.push(node('p', 'hint', t('about.updateForced')));
    }
    box.replaceChildren(...parts);
    renderPrivacy();
}

/** The block "Privacy" (desktop app only): the switch for the anonymous count of active installations. */
function renderPrivacy() {
    const s = update;
    const count = desktopUpdates?.count;
    el.settingsPrivacy.hidden = !count || !s?.supported;
    if (el.settingsPrivacy.hidden) return;
    const box = /** @type {HTMLInputElement} */ (el.privacyCount);
    box.checked = Boolean(s.counting);
    box.onchange = () => void count(box.checked).then(showUpdate);
}

const RELEASES_URL = 'https://github.com/OpenFolk/OpenFolk/releases';

/** The notes of this version from the CHANGELOG in the app's language where there are any, the older ones folded below it. */
export function openReleaseNotes() {
    const box = el.releaseNotes;
    const current = RELEASES.find((r) => r.version === VERSION);
    const older = RELEASES.filter((r) => r !== current);
    /** @param {string} date */
    const day = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale());
    // German from docs/CHANGELOG.de.md; a version without it shows the English notes, and the page says so once
    const german = locale().startsWith('de');
    /** @param {{ version: string, date: string, notes: string, notesDe?: string }} r */
    const textOf = (r) => (german && r.notesDe) || r.notes;
    /** @param {{ version: string, date: string, notes: string, notesDe?: string }} r @param {HTMLElement} into */
    const notes = (r, into) => {
        const text = node('div', 'release-notes-text');
        text.innerHTML = md(textOf(r));
        into.append(text);
    };
    const parts = [];
    if (german && RELEASES.some((r) => !r.notesDe) && t('about.notesLanguage')) parts.push(node('p', 'hint', t('about.notesLanguage')));
    if (current) {
        if (current.date) parts.push(node('p', 'hint', t('about.released', { date: day(current.date) })));
        const now = node('div', 'release-notes-current');
        notes(current, now);
        parts.push(now);
    } else {
        parts.push(node('p', 'hint', t('about.noNotes')));
    }
    if (older.length) {
        parts.push(node('h4', '', t('about.older')));
        for (const r of older) {
            const fold = node('details', 'release-notes-older');
            fold.append(node('summary', '', r.date ? `${r.version} · ${day(r.date)}` : r.version));
            notes(r, fold);
            parts.push(fold);
        }
    }
    const all = node('a', 'release-notes-all', t('about.allReleases'));
    all.href = RELEASES_URL;
    all.target = '_blank';
    all.rel = 'noopener noreferrer';
    const footer = node('p', '');
    footer.append(all);
    parts.push(footer);
    box.replaceChildren(...parts);
    openSettingsDialog(t('about.notesTitle', { version: VERSION }), box);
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

/** Machines whose settings are unfolded, so a new state from the backend does not fold them again. */
const openMachines = new Set();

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
/** The host of an address typed as the git host (gitHostOf in shared/protocol.ts). */
const gitHostOf = (text) => text.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^[^@/]*@/, '').replace(/[/?#].*$/, '').replace(/:(?!\d+$).*$/, '').toLowerCase();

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
const ENGINES = ['claude', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes'];
const ENGINE_NAMES = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', copilot: 'Copilot', antigravity: 'Antigravity', opencode: 'OpenCode', hermes: 'Hermes' };
/** How to sign in to the subscription on the machine itself. */
const SIGN_IN_COMMANDS = {
    claude: 'claude', codex: 'codex login', cursor: 'agent login', copilot: 'npx copilot login', antigravity: 'npm run acp-login -w local -- antigravity',
};

/** Hermes Agent is a Python program the user installs on the machine; OpenFolk does not bring it. */
const HERMES_INSTALL = 'uv tool install "hermes-agent[acp,mcp]"';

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
    const f = ms.keyFallback;
    if (f) {
        const usd = f.spentUsd.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const now = f.budgetReached ? t('settings.fallbackBudget', { usd })
            : f.active ? t('settings.fallbackOnKey', { until: clockTime(new Date((f.until || 0) * 1000).toISOString()), usd })
                : t('settings.fallbackOnSubscription', { usd });
        box.appendChild(node('p', 'settings-fallback-now', now));
    }
    return box;
}

/**
 * The AI providers of one machine: which engines run there and, per engine, subscription or key; the key field only
 * for the key. Backends before the choice report neither `disabledEngines` nor `engineKeys`: then Claude alone.
 */
function providersForm(host, ms, details) {
    const s = ms.settings;
    const choice = Array.isArray(s.disabledEngines) && Boolean(ms.engineKeys);
    const off = choice ? s.disabledEngines : [];
    const statuses = (state.setupPerMachine[host] || {}).engines || {};
    if (choice && off.length === ENGINES.length) details.appendChild(node('p', 'hint', t('settings.providersNone')));
    for (const engine of choice ? ENGINES : ['claude']) {
        const on = !off.includes(engine);
        if (choice) {
            const label = node('label', 'check settings-engine-switch');
            const box = /** @type {HTMLInputElement} */ (node('input'));
            box.type = 'checkbox';
            box.checked = on;
            box.dataset.engine = engine;
            box.addEventListener('change', () => sendMachine(host, { disabledEngines: box.checked ? off.filter((e) => e !== engine) : [...off, engine] }));
            label.append(box, node('strong', '', ENGINE_NAMES[engine]));
            details.appendChild(label);
        } else {
            details.appendChild(node('strong', '', ENGINE_NAMES[engine]));
        }
        if (!on) continue;
        const part = node('div', 'settings-engine');
        part.dataset.engine = engine;
        const status = statuses[engine];
        part.appendChild(node('span', 'settings-hint', t(status === 'ready' ? 'settings.engineReady' : status === 'sign_in' ? 'settings.engineSignIn'
            : status === 'missing' ? 'settings.engineMissing' : 'settings.engineChecking')));
        if (engine === 'opencode') {
            part.appendChild(node('p', 'hint', t('settings.opencodeTraining')));
            details.appendChild(part);
            continue;
        }
        if (engine === 'hermes') {
            // No subscription or key of OpenFolk's: Hermes brings its own setup (acp.ts)
            part.appendChild(node('p', 'hint', t('settings.hermesHint')));
            if (status === 'missing' || status === 'sign_in') {
                const how = node('p', 'hint', `${t(status === 'missing' ? 'settings.hermesInstall' : 'settings.hermesSetup')} `);
                if (status === 'missing') how.append(node('code', '', HERMES_INSTALL), ' ');
                how.appendChild(node('code', '', 'hermes setup'));
                part.appendChild(how);
            }
            details.appendChild(part);
            continue;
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
        } else if (status === 'sign_in' || status === 'missing') {
            const how = node('p', 'hint', t('settings.engineHow') + ' ');
            how.appendChild(node('code', '', SIGN_IN_COMMANDS[engine]));
            part.appendChild(how);
        }
        details.appendChild(part);
    }
}

/** Shutting down, handing chats over, the git token and voice messages of one machine; its coding agents are on top (renderAgents). */
function machineForm(host, ms) {
    const s = ms.settings;
    const set = (patch) => sendMachine(host, patch);
    const details = /** @type {HTMLDetailsElement} */ (node('details', 'settings-machine'));
    details.dataset.host = host;
    details.open = openMachines.has(host);
    details.addEventListener('toggle', () => { if (details.open) openMachines.add(host); else openMachines.delete(host); });
    details.appendChild(node('summary', '', t('settings.machineMore')));

    // Older backends do not know the folder for bots. The allowed folders are only shown: they change at the machine
    // itself (the desktop app's tray, ALLOWED_ROOTS), the default folder for new bots is one inside them (#62).
    if ('botFolder' in s) {
        details.appendChild(node('h4', '', t('settings.botFolder')));
        if (ms.roots?.length) {
            const roots = node('div', 'settings-roots');
            roots.append(node('span', '', t('settings.allowedFolders')), ...ms.roots.map((r) => node('code', '', r)));
            details.append(roots, node('p', 'hint', t('settings.allowedFoldersHow')));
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
        details.append(node('h4', '', t('settings.knowledgeFolder')), node('p', 'hint', t('settings.knowledgeFolderHint')));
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

    details.appendChild(node('h4', '', t('settings.shutdown')));
    const noShutdown = !ms.offers.shutdown;
    details.appendChild(checkField('settings.shutdownAllowed', s.shutdown && !noShutdown, (v) => set({ shutdown: v }), noShutdown));
    if (noShutdown) details.appendChild(node('p', 'hint', t('settings.shutdownUnavailable')));
    const off = noShutdown || !s.shutdown;
    details.appendChild(numberField('settings.shutdownDelay', s.shutdownDelaySeconds, 3600, (v) => set({ shutdownDelaySeconds: v }), off));
    details.appendChild(selectField('settings.afterWake', s.afterWake, [['ifIdle', 'settings.afterWakeIfIdle'], ['always', 'settings.afterWakeAlways'], ['never', 'settings.afterWakeNever']],
        (v) => set({ afterWake: v }), off));
    const afterOff = off || s.afterWake === 'never';
    details.appendChild(numberField('settings.afterWakeSeconds', s.afterWakeSeconds, 3600, (v) => set({ afterWakeSeconds: v }), afterOff));
    details.appendChild(numberField('settings.afterWakeWait', s.afterWakeWaitMinutes, 1440, (v) => set({ afterWakeWaitMinutes: v }), afterOff));
    details.appendChild(numberField('settings.idleMinutes', s.idleMinutes, 1440, (v) => set({ idleMinutes: v }), afterOff || s.afterWake !== 'ifIdle'));

    // Older backends do not know the switch; their sessions get the connectors anyway
    if ('claudeAiConnectors' in s) {
        details.appendChild(node('h4', '', t('settings.connectors')));
        details.appendChild(checkField('settings.claudeAiConnectors', s.claudeAiConnectors, (v) => set({ claudeAiConnectors: v })));
    }
    // The bots' browser (tab "Browser"): only where the backend knows it; locked without a browser on the machine
    if ('botBrowser' in s) {
        details.appendChild(node('h4', '', t('browser.title')));
        details.appendChild(checkField('settings.botBrowser', s.botBrowser && ms.offers.browser !== false, (v) => set({ botBrowser: v }), ms.offers.browser === false));
        details.appendChild(node('p', 'hint', t(ms.offers.browser === false ? 'browser.noneHere' : 'settings.botBrowserHint')));
        // Playwright and Chrome DevTools for every engine, set up like the voice messages (wish of the user, 2026-12-06)
        if (ms.browserAutomation && ms.offers.browser !== false) details.appendChild(automationSetupRow(host, ms.browserAutomation, Boolean(s.botBrowser)));
    }

    details.appendChild(node('h4', '', t('settings.handover')));
    details.appendChild(checkField('settings.handoverIde', s.handoverIde && ms.offers.ide, (v) => set({ handoverIde: v }), !ms.offers.ide));
    // Which IDE: a choice among the ones the backend knows; older backends do not know it. An own command in the
    // .env wins, then the choice is shown locked with the reason
    if ('handoverIdeApp' in s) {
        const fromEnv = Boolean(ms.offers.ideFromEnv);
        details.appendChild(selectField('settings.handoverIdeApp', s.handoverIdeApp, HANDOVER_IDES.map((ide) => [ide, `settings.ide.${ide}`]),
            (v) => set({ handoverIdeApp: v }), !ms.offers.ide || !s.handoverIde || fromEnv));
        if (fromEnv) details.appendChild(node('p', 'hint', t('settings.handoverIdeFromEnv')));
    }
    details.appendChild(checkField('settings.handoverTerminal', s.handoverTerminal && ms.offers.terminal, (v) => set({ handoverTerminal: v }), !ms.offers.terminal));

    details.appendChild(node('h4', 'settings-git', t('settings.git')));
    // An address is cut down to its host here already: older backends refuse anything else
    const hostField = textField('settings.gitPushHost', s.gitPushHost, (v) => {
        const host = gitHostOf(v);
        /** @type {HTMLInputElement} */ (hostField.querySelector('input')).value = host;
        if (host !== s.gitPushHost) set({ gitPushHost: host });
    }, 'settings.gitPushHostExample');
    details.appendChild(hostField);
    details.appendChild(textField('settings.gitPushUser', s.gitPushUser, (v) => set({ gitPushUser: v })));
    const gitKey = node('div', 'settings-key');
    keyField(gitKey, 'settings.gitPushToken', ms.gitPushToken, (v) => sendMachine(host, {}, { gitPushToken: v }));
    details.appendChild(gitKey);

    details.appendChild(node('h4', '', t('settings.voice')));
    if (ms.voice) details.appendChild(voiceSetupRow(host, ms.voice));
    details.appendChild(selectField('settings.voiceModel', s.voiceModel, [['', 'settings.voiceModelAuto'], ['large-v3-turbo', 'settings.voiceModelLarge'],
        ['medium', 'settings.voiceModelMedium'], ['small', 'settings.voiceModelSmall'], ['base', 'settings.voiceModelBase']], (v) => set({ voiceModel: v })));
    details.appendChild(selectField('settings.voiceDevice', s.voiceDevice, [['auto', 'settings.voiceDeviceAuto'], ['cuda', 'settings.voiceDeviceCuda'], ['cpu', 'settings.voiceDeviceCpu']],
        (v) => set({ voiceDevice: v })));
    details.appendChild(checkField('settings.voicePreload', s.voicePreload, (v) => set({ voicePreload: v })));
    return details;
}

/** The IDEs of the machine setting, as HANDOVER_IDES in shared/protocol.ts; their names are i18n keys settings.ide.<id>. */
const HANDOVER_IDES = ['vscode', 'cursor', 'windsurf', 'vscode-insiders', 'vscodium'];

/** Download sizes of the speech models, for the setup's progress line. */
const MODEL_SIZES = { 'large-v3-turbo': '1.6 GB', medium: '1.5 GB', small: '0.5 GB', base: '0.15 GB' };

/**
 * Whether the browser automation (Playwright MCP, Chrome DevTools MCP) is set up on the machine, and the button that
 * sets it up or brings it to the newest versions. It works only while the bots' browser is on.
 * @param {string} host
 * @param {{ state: string, detail?: string, versions?: { playwright: string, devtools: string } }} a
 * @param {boolean} browserOn
 */
function automationSetupRow(host, a, browserOn) {
    const box = node('div', 'settings-automation');
    box.appendChild(node('h5', '', t('settings.automation')));
    const row = node('div', 'settings-voice-setup settings-automation-setup');
    const text = a.state === 'ready' ? t('settings.automationReady', { playwright: a.versions?.playwright || '?', devtools: a.versions?.devtools || '?' })
        : a.state === 'installing' ? t('settings.automationInstalling')
            : a.state === 'failed' ? (a.detail === 'no_npm' ? t('settings.automationNoNpm') : t('settings.automationFailed', { error: a.detail || '' }))
                : t('settings.automationMissing');
    row.appendChild(node('span', 'settings-hint', text));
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
    if (a.state === 'ready' && !browserOn) box.appendChild(node('p', 'hint', t('settings.automationBrowserOff')));
    return box;
}

/** Whether voice messages work on the machine, and the button that sets them up. */
function voiceSetupRow(host, voice) {
    const row = node('div', 'settings-voice-setup');
    const detail = voice.detail === 'no_python' ? t('settings.voiceNoPython') : voice.detail || '';
    const model = voice.state === 'installing' && voice.detail?.startsWith('model:') ? voice.detail.slice(6) : '';
    // ready without `speech`: an environment from before the voice for reading aloud, or a Python of one's own without it
    const text = voice.state === 'ready' ? t(voice.speech === false ? 'settings.voiceReadyNoSpeech' : 'settings.voiceReady')
        : model ? t('settings.voiceInstallingModel', { model: withoutVersion(model), size: MODEL_SIZES[model] || '?' })
        : voice.state === 'installing' ? t(voice.detail === 'packages' ? 'settings.voiceInstallingPackages' : voice.detail === 'voices' ? 'settings.voiceInstallingVoices' : 'settings.voiceInstalling')
            : voice.state === 'failed' ? t('settings.voiceFailed', { error: detail })
                : voice.state === 'unavailable' ? t('settings.voiceUnavailable') : t('settings.voiceMissing');
    row.appendChild(node('span', 'settings-hint', text));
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
    for (const c of [el.settingsAvatarModel, el.settingsReadAloud, el.settingsVoiceLanguage, el.settingsSpeechTerms, el.settingsBotApproval, el.settingsLead, el.settingsExplain, el.settingsCatalog, el.settingsPushPreview, el.settingsGitPull, el.settingsTasksAutoTick]) c.disabled = asleep;
    el.settingsAvatarModel.value = s.avatarModel || 'gemini-3.1-flash-image';
    el.settingsReadAloud.value = s.readAloud || 'auto';
    el.settingsTalkMode.value = s.talkMode || 'app';
    el.settingsVoiceLanguage.value = s.voiceLanguage || '';
    // the start list until the user keeps one of their own (local/src/speech-terms.ts); not while typing in it
    if (document.activeElement !== el.settingsSpeechTerms) el.settingsSpeechTerms.value = (s.speechTerms || SPEECH_TERMS_START).join(', ');
    el.settingsBotApproval.value = s.botApproval || 'risky';
    renderLeadChoice(s.lead || '');
    refreshTeamMap();
    el.settingsExplain.checked = s.explain === true;
    el.settingsCatalog.checked = s.catalog !== false;
    el.settingsPushPreview.value = s.pushPreview || 'title';
    el.settingsGitPull.checked = s.gitAutoPull !== false;
    el.settingsTasksAutoTick.checked = s.tasksAutoTick !== false;
    renderGitHook(s, asleep);
    renderRegistration(s.registrationProfile || {}, asleep);
    renderAiServices();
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
        out.push(copyRow(s.gitHookUrl, 'settings.gitHookCopy'), node('p', 'hint', t('settings.gitHookHint')));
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

/** In the order "auto" takes them for reading aloud (CLOUD_VOICES in local/src/speech.ts). */
const AI_PROVIDERS = ['openai', 'gemini', 'elevenlabs', 'inworld'];

/** What the choices above use a provider for: the image model's provider, the voice (as speechProvider() in local/src/speech.ts resolves it). */
function aiUses(name, keys) {
    const uses = [];
    if ((el.settingsAvatarModel.value === 'gpt-image-1' ? 'openai' : 'gemini') === name) uses.push(t('ai.useAvatar'));
    const choice = el.settingsReadAloud.value;
    const voice = choice === 'auto' ? AI_PROVIDERS.find((k) => keys[k]) || '' : choice;
    if (voice === name) uses.push(t('ai.useVoice'));
    if (name === 'openai' && el.settingsTalkMode.value !== 'app') uses.push(t('ai.useTalk'));
    return uses.length ? uses.join(', ') : t('ai.unused');
}

/** The list and the "add" button; the choices of image model and voice apply here at once, before the answer. */
export function renderAiServices() {
    const keys = (state.settings || {}).apiKeys || {};
    const asleep = !state.online.length;
    const stored = AI_PROVIDERS.filter((k) => keys[k]);
    el.aiList.replaceChildren();
    if (!stored.length) el.aiList.appendChild(node('li', 'empty-small', t('ai.none')));
    for (const name of stored) {
        const li = node('li');
        li.dataset.provider = name;
        const text = node('div', 'd-text');
        text.append(node('strong', '', t(`ai.${name}`)), node('span', '', t('ai.stored', { uses: aiUses(name, keys) })));
        const actions = node('div', 'account-actions');
        const replace = node('button', 'btn small', t('ai.replace'));
        replace.type = 'button';
        replace.disabled = asleep;
        replace.addEventListener('click', () => openAiForm(name));
        const remove = node('button', 'btn small danger', t('ai.remove'));
        remove.type = 'button';
        remove.disabled = asleep;
        remove.addEventListener('click', async () => { if (await confirmDialog(t('settings.keyRemoveConfirm'))) sendShared({}, { [name]: '' }); });
        actions.append(replace, remove);
        li.append(text, actions);
        el.aiList.appendChild(li);
    }
    const free = AI_PROVIDERS.filter((k) => !keys[k]);
    el.aiAddRow.hidden = !free.length;
    el.aiAdd.disabled = asleep;
    // the key just saved arrived: the form for it is done
    if (!el.aiForm.hidden && !el.aiProvider.disabled && !free.includes(el.aiProvider.value)) closeAiForm();
}

/** The form for one key: for a new provider (those without a key to choose from) or to replace the key of `name`. */
export function openAiForm(name = '') {
    const keys = (state.settings || {}).apiKeys || {};
    for (const o of el.aiProvider.options) o.hidden = name ? o.value !== name : Boolean(keys[o.value]);
    el.aiProvider.value = name || AI_PROVIDERS.find((k) => !keys[k]) || AI_PROVIDERS[0];
    el.aiProvider.disabled = Boolean(name);
    el.aiKey.value = '';
    openSettingsDialog(t('ai.title'), el.aiForm, true);
    focusFirst(el.aiKey);
}

export function closeAiForm() {
    closeSettingsDialog(el.aiForm);
    el.aiForm.hidden = true;
    el.aiKey.value = '';
}

export function saveAiKey() {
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

export function chooseShared(field, value) {
    sendShared({ [field]: value });
}

/** New state from a backend (or an error): switching is finished for this machine. */
export function autologonReported(host, ok = false) {
    if (autologonPending.delete(host) && ok) toast(t('settings.saved'));
    if (!el.settings.hidden) renderSettings();
}

/** The shared chat list of all accounts this device is signed in to, on or off (others.js). */
export function chooseAllAccounts() {
    setShowAllAccounts(el.settingsAllAccounts.checked);
    toast(t('settings.saved'));
}

// ---------------------------------------------------------------- Language

/** Machines this page has already told the browser language (once per page, see receiveSettings). */
const languageOffered = new Set();

/** Choice in the settings: '' = automatic, otherwise the language for this device and, shared, for the bots. */
export function chooseLanguage(value) {
    writeSetting(LANGUAGE_KEY, isLanguage(value) ? value : '');
    if (isLanguage(value)) for (const machine of state.online) send({ type: 'language', language: value }, machine);
    if (setLanguage(resolveLanguage())) document.dispatchEvent(new Event('openfolk:language'));
    toast(t('settings.saved'));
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
    // a backend before the lead of all bots leaves it out: that is no removal ('' is)
    if (!('lead' in settings) && state.settings?.lead !== undefined) settings = { ...settings, lead: state.settings.lead };
    state.settings = settings;
    if (!el.settings.hidden) renderSharedSettings();
    // another device moved the machines: every list of them follows
    if (reordered) renderMachines();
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

/**
 * Pairing link for one more device (from a backend, "pair_link"): the link to copy, the QR code and until when it
 * works. `null` clears the box; the button is usable again once a backend answered or on opening the dialog. The
 * invitation to a new account (accounts.js) shows the same in its own box with its own hint.
 * @param {{ url: string, expiresAt: string, svg: string, e2e: boolean } | null} link
 * @param {HTMLElement} [box]
 * @param {string} [hint]
 */
export function renderPairLink(link, box = el.pairBox, hint) {
    if (box === el.pairBox) el.pairCreate.disabled = false;
    box.replaceChildren();
    if (!link) {
        closeSettingsDialog(box);
        box.hidden = true;
        return;
    }
    if (box === el.pairBox) openSettingsDialog(t('pair.create'), box);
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
        el.totpBox.querySelector('.error')?.remove();
        send({ type, code });
    };
    b.addEventListener('click', go);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    row.append(input, b);
    return row;
}

/** State from the relay ("totp"): set up or not; nothing at all for an account that may not set it. */
export function renderTotp(status) {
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

/** The new secret: QR code for the authenticator app, the key to type in, and the confirmation with a code. */
export function renderTotpSetup(setup) {
    el.totpBox.replaceChildren();
    const qr = node('div', 'pair-qr');
    if (typeof (/** @type {any} */ (window).qrcode) === 'function') qr.appendChild(qrSvg(setup.uri));
    const key = node('code', 'totp-secret', setup.secret.replace(/(.{4})/g, '$1 ').trim());
    const cancel = node('button', 'btn small', t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => send({ type: 'totp_status' }));
    el.totpBox.append(node('p', '', t('totp.scan')), qr, node('p', 'hint', t('totp.typeKey')), key, node('p', '', t('totp.confirmText')),
        totpCodeRow('totp.confirm', 'totp_confirm'), cancel);
    /** @type {HTMLInputElement | null} */ (el.totpBox.querySelector('input'))?.focus();
}

export function totpError(message) {
    el.totpBox.querySelector('.error')?.remove();
    const p = node('p', 'error', message);
    const row = el.totpBox.querySelector('.totp-row');
    if (row) row.after(p);
    else el.totpBox.appendChild(p);
}

export function showE2eStatus() {
    el.e2eStatus.textContent = e2e.key
        ? '🔒 ' + t('e2e.statusOn')
        : e2e.seenActive ? t('e2e.statusMissing') : t('e2e.statusOff');
    el.e2eDelete.hidden = !e2e.key;
}
