/* OpenFolk web app: bot, group and routine editors, info panel. */
import { hiddenTicks } from './presentation.js';
import { hideCareer, renderCareer } from './career.js';
import { makePageFind } from './settings-search.js';
import { noteField } from './field-saved.js';
import { onPlan, pctText, tokensText, usageText } from './usage.js';
import { botHintBlock, routineHintBlock } from './model-hint.js';
import { locale, t, tn } from './i18n.js';
import { desktopAllowFolder, desktopLocal, desktopPickFolder, focusFirst } from './platform.js';
import { AVATAR_EDGE, COLORS, ROUTINE_SORT_KEY, TEMPLATES, el, node, sortMachines, state, storage, toast } from './core.js';
import { avatarGround, avatarSvg, femaleName } from './agent-figure.js';
import { initialOf, namesWith } from './names.js';
import { activePane, layoutPanes, paneFor, panes } from './panes.js';
import { bot, clockTime, colorOf, conversation, conversationTitle, duration, fillAvatar, knowsEngine, modelOf, modelsOf, modelsOfChat, responsibleMachine, send, upper, botAt, botPlace } from './e2e.js';
import { hereMachine, openChat, startConversation } from './chat.js';
import { sendMessage } from './queue.js';
import { shrinkImage } from './voice.js';
import { backendVoice, guessVoice, previewVoice, stopPreview } from './read-aloud.js';
import { TALK_VOICES, VOICE_CATALOG } from './voices.js';
import { realtimeOn } from './talk-realtime.js';
import { chatMenuButtons, closeDialog, engineOfModel, gitOpenOf, leaveInfo, menuButton, modelDisplay, renderInfoChat, routineModels, showGitChanges } from './menus.js';
import { closeSideExcept } from './side.js';
import { categoryPath, sortedCategories } from './connection.js';
import { alertDialog, confirmDialog, dangerDialog } from './dialogs.js';
import { showSkillAdd } from './skill-offers.js';
import { askFolderVars, credentialsOf, mayManageVault } from './vault.js';
import { openGitSettings, openSettingsAt } from './settings.js';
import { autosaved } from './autosave.js';
import { openFileOf } from './files.js';
import { showKnowledgeOf } from './knowledge.js';
import { resetClampLists } from './clamp-list.js';
import { openHookVault } from './hook-vault.js';
import { closeDetail, openDetail, refreshDetail } from './detail.js';
import { botMcpPart } from './mcp-servers.js';
import { renderGroupMembers } from './group-members.js';

/** The check of the weekly token report, run by the backend without a command (local/src/usage-report.ts). */
export const USAGE_WEEK_CHECK = 'openfolk:usage-week';

// ================================================================ Bot editor

/** Where the editor lives when it is a dialog; as a bot's settings its form moves onto the bot's page. */
const editorHome = { parent: el.editor.parentElement, next: el.editor.nextSibling };

/**
 * On the bot's page the line "Saved" and a save's error go into the page's top, which stays in view while the
 * settings scroll (at the end of the form they were out of sight); in a dialog (a new bot, a move) they stay in the form,
 * above its buttons.
 */
function placeSaveState(inline) {
    const top = el.info.querySelector('.panel-top');
    if (inline && top) {
        if (el.editorSaved.parentElement !== top) top.append(el.editorSaved);
        if (el.editorError.parentElement !== top) top.append(el.editorError);
        return;
    }
    const actions = el.editorForm.querySelector(':scope > .actions');
    if (el.editorError.parentElement !== el.editorForm) el.editorForm.insertBefore(el.editorError, actions);
    if (el.editorSaved.parentElement !== el.editorForm) el.editorForm.insertBefore(el.editorSaved, actions);
}

/** The form's own order, to give it back when it leaves the bot's page. */
const formOrder = [...el.editorForm.children];

/**
 * The bot's settings on its page in blocks with a heading and a card each (wish of the user, 2026-12-01); as a dialog
 * (a new bot, a move) the form is one column as before. A block takes the form's children that hold the named fields;
 * the fields of its third list fold behind "More" at the end of its card (the page search opens it).
 * The profile comes last (order of the user, 2026-12-05): set once, rarely touched again. Two blocks since 2026-12-17
 * (wish of the user, the page had grown full): whom the bot may give jobs to belongs to the way it works, the voice to
 * its profile, and what is rarely changed in the way of working is folded.
 */
/** @type {[string, string[], string[]?][]} */
const PAGE_BLOCKS = [
    ['info.blockWork', ['editor-approval', 'editor-folder', 'editor-repo', 'editor-repo-hint', 'editor-folder-hint', 'editor-own-folder-field', 'editor-own-folder-hint', 'editor-documents', 'editor-documents-hint', 'editor-documents-missing', 'editor-can-message', 'editor-can-message-bots', 'editor-gather-asks-field', 'editor-gather-asks-hint', 'editor-contact-block', 'editor-browser-tools-missing'],
        ['editor-website', 'editor-dashboard', 'editor-browser-tools', 'editor-browser-tools-hint', 'editor-all-skills-field', 'editor-all-skills-hint', 'editor-own-browser', 'editor-own-browser-hint', 'editor-user-chrome', 'editor-user-chrome-sites', 'editor-user-chrome-hint', 'editor-branches-field', 'editor-branches-hint', 'editor-allowed-tools']],
    ['info.blockProfile', ['.avatar-picker', 'editor-name', 'editor-name-suggestions', 'editor-area', 'editor-role', 'editor-role-suggestions', 'editor-category', 'editor-tone', 'editor-tone-hint', 'editor-voice', 'editor-talk-fast', 'editor-voice-choice', 'editor-voice-hint', 'editor-voice-talk', 'editor-market']],
];
/** Whether "More" of the way of working is unfolded: kept while the app runs, the page regroups the form often. */
let moreOpen = false;

/** The switch "keeps a browser of its own" where the bots of a machine share one (Bot.ownBrowser). */
const ownBrowserField = () => /** @type {HTMLInputElement} */ (document.getElementById('editor-own-browser'));
/** The switch "may drive the user's own Chrome" and its list of websites (Bot.userChrome, Bot.userChromeSites). */
const userChromeField = () => /** @type {HTMLInputElement} */ (document.getElementById('editor-user-chrome'));
const branchesField = () => /** @type {HTMLInputElement} */ (document.getElementById('editor-branches'));
const ownFolderField = () => /** @type {HTMLInputElement} */ (document.getElementById('editor-own-folder'));
const documentsField = () => /** @type {HTMLSelectElement} */ (document.getElementById('editor-documents'));
const gatherAsksField = () => /** @type {HTMLInputElement} */ (document.getElementById('editor-gather-asks'));
const allSkillsField = () => /** @type {HTMLInputElement} */ (document.getElementById('editor-all-skills'));
const userChromeSitesField = () => /** @type {HTMLTextAreaElement} */ (document.getElementById('editor-user-chrome-sites'));
/** The list of websites shows only while the switch is on. */
export function syncUserChromeSites() {
    const box = document.getElementById('editor-user-chrome-sites-field');
    if (box) box.hidden = !userChromeField().checked;
}
/** The websites as typed: one per line or separated by commas and spaces; the machine cleans them (bots.ts cleanSites). */
function userChromeSitesInput() {
    return userChromeSitesField().value.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 50);
}

function groupForPage(inline) {
    const form = el.editorForm;
    for (const b of form.querySelectorAll(':scope > .info-block')) b.remove();
    // back into the form's own order, the blocks' wrappers gone
    for (const k of formOrder) form.appendChild(k);
    if (!inline) return;
    const top = (k) => { let n = k; while (n && n.parentElement !== form) n = n.parentElement; return n; };
    let at = /** @type {Element | null} */ (form.firstElementChild);
    /** Moves the form's children that hold the named fields into a box. */
    const take = (fields, box) => {
        for (const f of fields) {
            const k = f.startsWith('.') ? form.querySelector(f) : document.getElementById(f);
            const child = k && top(k);
            if (child && child.parentElement === form) box.appendChild(child);
        }
    };
    for (const [title, fields, rare] of PAGE_BLOCKS) {
        const card = node('div', 'info-card');
        take(fields, card);
        if (rare) {
            const fold = /** @type {HTMLDetailsElement} */ (node('details', 'settings-more'));
            const body = node('div', 'settings-more-body');
            take(rare, body);
            fold.append(node('summary', '', t('settings.more')), body);
            fold.open = moreOpen;
            fold.addEventListener('toggle', () => { moreOpen = fold.open; });
            if (body.children.length) card.appendChild(fold);
        }
        const block = node('section', 'info-block');
        block.append(node('h3', '', t(title)), card);
        form.insertBefore(block, at);
        at = block.nextElementSibling;
    }
}

/**
 * `machine`: move the bot there (the machine switch): a small dialog with folder and repository only, both filled
 * in from the bot's repository where that works; the rest of the bot stays as it is.
 * `inline`: the bot's settings as a block of its page (embedBotSettings), not a dialog.
 */
export function openEditor(b, machine, inline = false) {
    if (!state.manageBots) {
        toast(t('bots.notAllowed'), 5000);
        return;
    }
    // A bot of an admin's setup changes through the setup; its machine refuses the save anyway
    if (b && b.managed) {
        toast(t('setup.managedBot', { name: b.name }), 5000);
        return;
    }
    // the hint about the image model's key belongs to the last tap on "Create with AI"
    el.editorAvatarHint.hidden = true;
    // a change of the bot shown before still waiting for its pause goes first
    if (!el.editor.hidden) flushEditor();
    state.editorBot = b || null;
    moving = Boolean(b && machine);
    inline = Boolean(inline && b && !moving);
    if (inline) el.infoEdit.appendChild(el.editor);
    else if (el.editor.parentElement !== editorHome.parent) editorHome.parent.insertBefore(el.editor, editorHome.next);
    groupForPage(inline);
    placeSaveState(inline);
    // on the bot's page its instructions are a card of the block "Instructions" (renderRules), not a field of the profile
    const toneLabel = el.editorTone.closest('label');
    if (toneLabel) toneLabel.hidden = inline;
    const toneHint = document.getElementById('editor-tone-hint');
    if (toneHint) toneHint.hidden = inline;
    autosaving = false;
    clearTimeout(autoTimer);
    autoTimer = null;
    savedLine('');
    savedSnapshot = '';
    // Editing saves every change by itself: no Save and Cancel (editorChanged)
    el.editor.classList.toggle('autosave', Boolean(b) && !moving);
    el.editor.classList.toggle('inline', inline);
    el.editor.classList.toggle('moving', moving);
    el.editor.classList.toggle('page', !moving && !inline);
    // A new bot: the short page (role, name, folder, repository); the rest it asks in its chat or waits in its settings
    el.editor.classList.toggle('new', !b);
    const sectionLine = document.getElementById('editor-new-section');
    if (sectionLine) sectionLine.hidden = true;
    state.editorAvatar = b ? b.avatar : '';
    // The repository the bot's machine wrote down; the folder check below brings it too, if that machine is awake
    state.editorRemote = b?.place?.repo || '';
    el.editorRepo.value = '';
    filled.folder = filled.repo = false;
    folderAsked = '';
    hideRepoBots();
    el.editorMachine.value = '';
    el.editorTitle.textContent = moving ? t('editor.moveTitle', { name: b.name, machine: upper(machine) }) : b ? t('editor.editBot') : t('editor.newBot');
    editorValues(b || blankBot());
    // The machine only where there is a choice; a new bot starts on the first machine awake
    el.editorMachineField.hidden = !b && el.editorMachine.options.length < 2;
    el.editorError.hidden = true;
    el.editorNameSuggestions.hidden = true;
    for (const k of Object.keys(suggestionsShown)) suggestionsShown[k] = [];
    pickedTemplate = null;
    nameInitial = '';
    el.editorRoleSuggestions.hidden = !!b;
    if (!b) renderRoleChips();
    renderEditorAvatar();
    setSaving(false);
    // The folder's repository, for when the bot gets a folder on another machine
    if (b && responsibleMachine(b)) send({ type: 'folder_check', folder: b.folder }, responsibleMachine(b));
    if (machine && machine !== el.editorMachine.value) {
        machineOptions(machine);
        machineChanged();
    }
    syncRepoLock();
    el.editor.hidden = false;
    if (b && !moving) savedSnapshot = editorSnapshot();
    // On the bot's page the settings are looked at first, not typed into: no field takes the focus (no keyboard on a phone)
    if (!inline) focusFirst(moving ? el.editorFolder : b ? el.editorName : el.editorRole);
}

/** A new bot before anything is typed. */
/**
 * "New bot" from a section (its menu in the list, its "+" in the team map, #90): the new-bot page with that section
 * chosen ('' = none). The field stays hidden on the short page; a line names the section, the save takes it along.
 * @param {string} categoryId
 */
export function openNewBotIn(categoryId) {
    openEditor(null);
    const c = state.categories.find((x) => x.id === categoryId);
    el.editorCategory.value = c ? c.id : '';
    const line = /** @type {HTMLElement} */ (document.getElementById('editor-new-section'));
    line.textContent = c ? t('editor.newInSection', { name: c.name }) : '';
    line.hidden = !c;
}

const blankBot = () => ({ name: '', role: '', tone: '', folder: '', approval: newApproval(), machine: '' });

/** The approval level a new bot starts with: the one of the settings (Settings › Bots). */
const newApproval = () => state.settings?.botApproval || 'risky';

// ---------------------------------------------------------------- A new bot: role and name chips
// The templates stand behind the role chips: a tap takes the role and, unseen on this page, the template's working
// instructions, which a role typed over it drops again; the approval level stays the one of the settings. The names come from names.js.
let pickedTemplate = null;
/** The initial the shown names share; the chips are drawn anew only when it changes (or on "Others"). */
let nameInitial = '';

function renderRoleChips() {
    el.editorRoleSuggestions.replaceChildren(...TEMPLATES.map((tpl) => {
        const chip = node('button', 'chip', t(tpl.name));
        chip.type = 'button';
        chip.title = t(tpl.role);
        chip.addEventListener('click', () => {
            pickedTemplate = tpl;
            el.editorRole.value = t(tpl.role);
            el.editorTone.value = t(tpl.tone);
            renderNameChips();
        });
        return chip;
    }));
    el.editorRoleSuggestions.hidden = false;
}

/** The role typed (new bot only): a template's presets stay only while its role does; the names follow the initial. */
export function roleChanged() {
    if (state.editorBot) return;
    if (pickedTemplate && el.editorRole.value.trim() !== t(pickedTemplate.role)) {
        pickedTemplate = null;
        el.editorTone.value = '';
    }
    renderNameChips();
}

/**
 * Three names alliterating with the field of work, else with the role (wish of the user, 2026-12-14: the field of work
 * set leads), and "Others" for three more; none without either.
 */
export function renderNameChips(again = false) {
    if (state.editorBot && !again) return;
    const initial = initialOf(el.editorArea.value) || initialOf(el.editorRole.value);
    if (initial === nameInitial && !again) return;
    nameInitial = initial;
    const shown = again ? [...el.editorNameSuggestions.querySelectorAll('.chip')].map((c) => c.textContent) : [];
    const names = namesWith(initial, 3, shown);
    el.editorNameSuggestions.replaceChildren(...names.map((n) => {
        const chip = node('button', 'chip', n);
        chip.type = 'button';
        chip.addEventListener('click', () => { el.editorName.value = n; renderEditorAvatar(); });
        return chip;
    }));
    if (names.length) {
        const more = node('button', 'chip', t('editor.otherNames'));
        more.type = 'button';
        more.addEventListener('click', () => renderNameChips(true));
        el.editorNameSuggestions.appendChild(more);
    }
    el.editorNameSuggestions.hidden = !names.length;
}

export function editorValues(v) {
    el.editorName.value = v.name || '';
    el.editorArea.value = v.area || '';
    el.editorRole.value = v.role || '';
    el.editorFolder.value = v.folder || '';
    const known = ['default', 'fable', 'opus', 'sonnet', 'haiku', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'qwen', 'goose', 'langdock', 'endpoint'];
    // A new bot starts on the first machine awake
    const machine = v.machine || (v.id ? responsibleMachine(v) : '') || el.editorMachine.value || [...state.online].sort()[0] || '';
    const model = v.model || (v.id ? 'default' : newBotModel(machine));
    el.editorModel.value = known.includes(model) ? model : 'custom';
    el.editorModelCustom.value = known.includes(model) ? '' : model;
    el.editorModelCustom.hidden = el.editorModel.value !== 'custom';
    el.editorApproval.value = v.approval || 'risky';
    el.editorTone.value = v.tone || '';
    el.editorVoice.value = v.voice || '';
    el.editorTalkFast.checked = v.talkFast !== false;
    el.editorWebsite.value = v.website || '';
    el.editorDashboard.value = v.dashboard || '';
    el.editorBrowserTools.value = v.browserTools || '';
    ownBrowserField().checked = v.ownBrowser === true;
    userChromeField().checked = v.userChrome === true;
    branchesField().checked = v.branches === true;
    gatherAsksField().checked = v.gatherAsks === true;
    ownFolderField().checked = v.ownFolderOnly === true;
    documentsField().value = v.documents || '';
    allSkillsField().checked = v.allSkills === true;
    userChromeSitesField().value = (v.userChromeSites || []).join('\n');
    syncUserChromeSites();
    editorVoices = { ...v.voices };
    fillCategoryOptions(el.editorCategory, v.category);
    canMessageValues(v);
    contactValues(v);
    allowedToolValues(v);
    machineOptions(machine);
    engineOptions(model);
    renderVoiceChoice();
    browserToolsMissing();
    documentsMissing();
}

/**
 * Browser tools chosen, but the bot's machine has no browser automation set up (#115): the bot gets none, so the form
 * says so. Unknown (an older backend, no machine settings): nothing.
 */
export function browserToolsMissing() {
    const box = document.getElementById('editor-browser-tools-missing');
    if (!box) return;
    const machine = el.editorMachine.value;
    const setup = machine && state.machineSettings[machine]?.browserAutomation;
    const missing = Boolean(setup) && setup.state !== 'ready' && setup.state !== 'installing' && el.editorBrowserTools.value !== 'none';
    box.hidden = !missing;
    box.textContent = missing ? t('editor.browserToolsMissing', { machine: upper(machine) }) : '';
}

/**
 * A right to the documents, but the bot's machine has no documents folder or cannot reach it: the form says so. Unknown
 * (an older backend, no machine settings): nothing.
 */
export function documentsMissing() {
    const box = document.getElementById('editor-documents-missing');
    if (!box) return;
    const machine = el.editorMachine.value;
    const there = machine && state.machineSettings[machine]?.documents;
    const missing = Boolean(there) && there !== 'ready' && documentsField().value !== '';
    box.hidden = !missing;
    box.textContent = missing ? t(there === 'none' ? 'editor.documentsNoFolder' : 'editor.documentsGone', { machine: upper(machine) }) : '';
}

/**
 * A new bot runs on Claude, unless its machine has Claude not ready but OpenCode's free models (the first steps' "try
 * without signing in"): a first bot that cannot answer would be a worse start than one on a free model.
 */
function newBotModel(machine) {
    const engines = state.setupPerMachine[machine]?.engines || {};
    // Claude switched off on that machine: the first engine that is on
    const settings = state.machineSettings[machine]?.settings;
    // the endpoint of one's own only with an address (a backend from before it knows neither)
    const off = [...(settings?.disabledEngines || []), ...(settings?.endpointUrl ? [] : ['endpoint']), ...['qwen', 'goose'].filter((e) => !knowsEngine(settings, e))];
    const on = off.includes('claude') && ['codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'qwen', 'goose', 'langdock', 'endpoint'].find((e) => !off.includes(e));
    if (on) return on;
    return engines.claude !== 'ready' && engines.opencode === 'ready' ? 'opencode' : 'default';
}

/** The folders of the list to choose from ('' = none); a folder that no longer exists counts as none. */
export function fillCategoryOptions(select, current) {
    const none = node('option', '', t('category.none'));
    none.value = '';
    select.replaceChildren(none, ...sortedCategories().map((c) => { const o = node('option', '', categoryPath(c)); o.value = c.id; return o; }));
    select.value = current && state.categories.some((c) => c.id === current) ? current : '';
}

/** Which bots this one may give jobs: all (no list), none (empty list) or the ones ticked. */
function canMessageValues(v) {
    const list = v.canMessage;
    el.editorCanMessage.value = !list ? 'all' : list.length ? 'some' : 'none';
    const legend = el.editorCanMessageBots.querySelector('legend');
    el.editorCanMessageBots.replaceChildren(legend);
    for (const b of state.bots) {
        if (b.id === v.id) continue;
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = b.id;
        cb.checked = !!list && list.includes(b.id);
        l.append(cb, document.createTextNode(` ${b.name}${b.area || b.role ? ' – ' + (b.area || b.role) : ''}`));
        el.editorCanMessageBots.appendChild(l);
    }
    el.editorCanMessageBots.append(...hiddenTicks(list));
    canMessageChanged();
}

export function canMessageChanged() {
    el.editorCanMessageBots.hidden = el.editorCanMessage.value !== 'some';
}

/** Whom the bot hands a chat over to (hand_over): a person on the relay; shown only when there is one. */
function contactValues(v) {
    const current = v.contact || '';
    const choices = [...state.people];
    if (current && !choices.some((p) => p.id === current)) choices.push({ id: current, name: current });
    const none = document.createElement('option');
    none.value = '';
    none.textContent = t('editor.contactNone');
    el.editorContact.replaceChildren(none, ...choices.map((p) => {
        const o = document.createElement('option');
        o.value = p.id;
        o.textContent = p.name;
        return o;
    }));
    el.editorContact.value = current;
    el.editorContactBlock.hidden = choices.length === 0;
}

/** undefined (unchanged) while the field is hidden, '' takes the contact off. */
function contactInput() {
    return el.editorContactBlock.hidden ? undefined : el.editorContact.value;
}

/** The MCP tools allowed for good on an approval card; unticking one takes it off when saving. */
function allowedToolValues(v) {
    const list = v.id ? v.allowedTools || [] : [];
    const legend = el.editorAllowedTools.querySelector('legend');
    el.editorAllowedTools.replaceChildren(legend);
    for (const tool of list) {
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = tool;
        cb.checked = true;
        l.append(cb, document.createTextNode(` ${tool.endsWith('__*') ? t('editor.allowedServer', { server: tool.split('__')[1] }) : tool.replace(/^mcp__/, '').replace(/__/g, ' › ')}`));
        el.editorAllowedTools.appendChild(l);
    }
    el.editorAllowedTools.hidden = list.length === 0;
}

/** undefined (unchanged) unless the bot has tools on the list. */
function allowedToolsInput() {
    if (el.editorAllowedTools.hidden) return undefined;
    return [...el.editorAllowedTools.querySelectorAll('input:checked')].map((cb) => /** @type {HTMLInputElement} */ (cb).value);
}

/** null = all bots, as the backend stores it. */
function canMessageInput() {
    if (el.editorCanMessage.value === 'all') return null;
    if (el.editorCanMessage.value === 'none') return [];
    return [...el.editorCanMessageBots.querySelectorAll('input:checked')].map((cb) => /** @type {HTMLInputElement} */ (cb).value);
}

/** Choice of machines: all known ones (awake or known to the wake service) plus the stored one. */
function machineOptions(value) {
    const st = state.machineStatus;
    const hosts = new Set([...state.online, ...(st ? Object.keys(st.hosts || {}) : []), ...(value ? [value] : [])]);
    el.editorMachine.innerHTML = '';
    for (const h of sortMachines(hosts)) {
        const o = document.createElement('option');
        o.value = h;
        o.textContent = upper(h) + (state.online.includes(h) ? ' ' + t('editor.machineAwake') : '');
        el.editorMachine.appendChild(o);
    }
    el.editorMachine.value = value;
    folderHint();
}

/** Other engines only if the chosen machine offers them (login present) or the bot already uses them (#63). */
function engineOptions(model = state.editorBot?.model || 'default') {
    const models = modelsOf(el.editorMachine.value);
    for (const engine of ['codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'qwen', 'goose', 'langdock', 'endpoint']) {
        const option = /** @type {HTMLOptionElement | null} */ (el.editorModel.querySelector(`option[value="${engine}"]`));
        if (option) option.hidden = models.length > 0 && !models.some((m) => m.value === engine) && model !== engine;
    }
    const fable = /** @type {HTMLOptionElement | null} */ (el.editorModel.querySelector('option[value="fable"]'));
    if (fable) {
        fable.disabled = models.some((m) => m.value === 'fable' && m.locked);
        fable.textContent = fable.disabled ? t('model.lockedOption', { name: 'Fable' }) : 'Fable';
    }
}

/** The general explanation of the folder (class about: not on the bot's page); what a check found replaces it. */
function folderHint() {
    el.editorFolderHint.textContent = t('editor.folderHint', { machine: upper(el.editorMachine.value) || '–' });
    el.editorFolderHint.classList.add('about');
}

/**
 * A repository instead of a folder: an address git clones from (https, ssh, git) or the scp form `git@host:team/repo`.
 * A folder path never looks like this, not even on Windows (`C:/…` has no '@' before the colon).
 */
export const isRepository = (text) => /^(https?|ssh|git):\/\/\S+$|^[\w.-]+@[\w.-]+:\S+$/.test(text.trim());

// ---------------------------------------------------------------- Folder and repository

/** Where the bot lives: its stored machine, or for a bot without one the machine that runs it. */
const homeOf = (b) => b.machine || responsibleMachine(b);

/** Which field the other one filled in; what the user typed is never overwritten. */
const filled = { folder: false, repo: false };

/** The bot's repository goes into its field, unless the user typed another one there. */
function fillRepo(remote) {
    if (el.editorRepo.value.trim() && !filled.repo) { syncRepoLock(); return; }
    el.editorRepo.value = remote;
    filled.repo = Boolean(remote);
    syncRepoLock();
}

/**
 * The folder of the bot, on its own machine, is a repository already: the address in the field is that folder's origin.
 * Nothing here can change it (a cleared field would not unlink anything, the address would be back on the next
 * opening), so the field only shows it, with a note where it is changed. Editable are the cases where the address is
 * used: a new bot, a move, another folder or machine than the bot's own, a folder without a repository.
 */
function syncRepoLock() {
    const b = state.editorBot;
    const machine = el.editorMachine.value;
    const locked = Boolean(b) && !moving && machine === homeOf(b) && el.editorFolder.value.trim() === b.folder
        && Boolean(state.editorRemote) && el.editorRepo.value.trim() === state.editorRemote;
    el.editorRepo.readOnly = locked;
    el.editorRepoHint.hidden = !locked;
    el.editorRepoHint.textContent = locked ? t('editor.repoFromFolder', { machine: upper(machine) }) : '';
    // on the bot's page the line is gone (an explanation): the field says it on mouse-over
    el.editorRepo.title = el.editorRepoHint.textContent;
}

/** Asks the machine about the folder shortly after typing stops, not only when the field is left. */
let folderTimer = null;

/** The folder field typed in: an address there belongs into the repository field. */
export function folderTyped() {
    filled.folder = false;
    syncRepoLock();
    clearTimeout(folderTimer);
    const v = el.editorFolder.value.trim();
    if (!v && !state.editorBot) hideRepoBots();
    if (!isRepository(v)) {
        folderTimer = setTimeout(folderChanged, 600);
        return;
    }
    el.editorFolder.value = '';
    el.editorRepo.value = v;
    filled.repo = false;
    repoChanged();
}

export function repoTyped() {
    filled.repo = false;
}

/** The folder last asked about, so leaving the field after the pause does not ask twice. */
let folderAsked = '';

/** A folder: its machine says whether it is a repository and where from. */
export function folderChanged() {
    clearTimeout(folderTimer);
    const folder = el.editorFolder.value.trim();
    const machine = el.editorMachine.value;
    if (!folder || filled.folder || !state.online.includes(machine) || `${machine}|${folder}` === folderAsked) return;
    folderAsked = `${machine}|${folder}`;
    send({ type: 'folder_check', folder }, machine);
    if (!state.editorBot) askRepoBots(machine, folder);
}

// ---------------------------------------------------------------- A new bot: one more bot per repo in its folder
// A new bot's folder with git repos below it (up to three levels): a box offers one bot per repo besides it, a list
// of suggestions all ticked; the folder's own bot becomes the Chief of Staff that hands them work. Each new bot sets
// itself up in its own chat, as one created alone does.

/** The folder and machine the repos were asked for, and the repos found there (as that machine stores them). */
const repoBots = { asked: '', repos: /** @type {string[]} */ ([]) };

const sameFolder = (a, b) => a.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === b.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

function hideRepoBots() {
    repoBots.asked = '';
    repoBots.repos = [];
    el.editorRepoBots.hidden = true;
    el.editorRepoBotsOn.checked = false;
    el.editorRepoBotsList.hidden = true;
    el.editorRepoBotsList.replaceChildren();
}

function askRepoBots(machine, folder) {
    const key = `${machine}|${folder}`;
    if (repoBots.asked === key) return;
    hideRepoBots();
    repoBots.asked = key;
    send({ type: 'folder_repos', folder }, machine);
}

/** The repos below the folder: the box with the list, or nothing; a bot already in a repo's folder is shown, not offered. */
export function receiveFolderReposListed(f) {
    const machine = el.editorMachine.value;
    if (el.editor.hidden || state.editorBot || repoBots.asked !== `${machine}|${f.asked}`) return;
    const folder = el.editorFolder.value.trim();
    const repos = f.ok ? (f.repos || []).filter((r) => !sameFolder(r, folder)) : [];
    repoBots.repos = repos;
    el.editorRepoBots.hidden = !repos.length;
    if (!repos.length) return;
    el.editorRepoBotsLabel.textContent = tn('editor.repoBots', repos.length);
    const base = folder.replace(/\\/g, '/').replace(/\/+$/, '');
    el.editorRepoBotsList.replaceChildren(...repos.map((repo) => {
        const taken = state.bots.find((b) => homeOf(b) === machine && sameFolder(b.folder, repo));
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = repo;
        cb.checked = !taken;
        cb.disabled = Boolean(taken);
        const shown = repo.toLowerCase().startsWith(base.toLowerCase() + '/') ? repo.slice(base.length + 1) : repo;
        l.append(cb, document.createTextNode(` ${shown}`));
        if (taken) l.append(node('span', 'hint', ` – ${t('editor.repoBotTaken', { name: taken.name })}`));
        return l;
    }));
    el.editorRepoBotsList.hidden = !el.editorRepoBotsOn.checked;
}

/** The box ticked: the list shows and the folder's own bot becomes the CEO; unticked, it drops it again. */
export function repoBotsToggled() {
    const on = el.editorRepoBotsOn.checked;
    el.editorRepoBotsList.hidden = !on;
    const chief = TEMPLATES.find((x) => x.id === 'chief');
    if (!chief) return;
    if (on) {
        pickedTemplate = chief;
        el.editorRole.value = t(chief.role);
        el.editorTone.value = t(chief.tone);
        renderNameChips();
    } else if (pickedTemplate === chief) {
        pickedTemplate = null;
        el.editorRole.value = '';
        el.editorTone.value = '';
        renderNameChips();
    }
}

/** The repos still ticked in the list, when the box is. */
const repoBotsChosen = () => !el.editorRepoBots.hidden && el.editorRepoBotsOn.checked
    ? [.../** @type {NodeListOf<HTMLInputElement>} */ (el.editorRepoBotsList.querySelectorAll('input:checked:not(:disabled)'))].map((x) => x.value)
    : [];

/** One new bot per chosen repo, named after its folder; it asks the rest in its own setup chat. */
function saveRepoBots(model, to) {
    const repos = repoBotsChosen();
    for (const folder of repos) {
        send({
            type: 'bot_save', setup: true,
            bot: { id: '', name: folder.split('/').findLast(Boolean) || folder, role: '', folder, model, tone: '', avatar: '', approval: el.editorApproval.value, machine: el.editorMachine.value, category: el.editorCategory.value },
        }, to);
    }
    if (repos.length) toast(tn('editor.repoBotsCreated', repos.length), 5000);
}

/** A repository: its machine says which folder it goes into (or already lies in). */
export function repoChanged() {
    const url = el.editorRepo.value.trim();
    const machine = el.editorMachine.value;
    folderHint();
    if (!isRepository(url) || (el.editorFolder.value.trim() && !filled.folder) || !state.online.includes(machine)) return;
    send({ type: 'folder_propose', url }, machine);
}

export function receiveFolderProposed(f) {
    if (el.editor.hidden || f.url !== el.editorRepo.value.trim() || !f.ok || (el.editorFolder.value.trim() && !filled.folder)) return;
    el.editorFolder.value = f.folder;
    filled.folder = true;
    el.editorFolderHint.classList.remove('about');
    el.editorFolderHint.textContent = t(f.existing ? 'editor.repoThere' : 'editor.repoClone', { machine: upper(el.editorMachine.value), folder: f.folder });
}

/** The bot moves to a machine where its folder is not yet: its repository stays, the folder there comes from it. */
function offerRemote() {
    const b = state.editorBot;
    if (!b || !state.editorRemote || el.editorMachine.value === homeOf(b)) return;
    fillRepo(state.editorRemote);
    if (el.editorFolder.value.trim() === b.folder) {
        el.editorFolder.value = '';
        filled.folder = true;
    }
    repoChanged();
}

export function machineChanged() {
    syncRepoLock();
    folderHint();
    // A new bot's repos are those of the folder on the machine now chosen
    if (!state.editorBot && repoBots.asked) { hideRepoBots(); folderAsked = ''; folderChanged(); }
    engineOptions();
    const b = state.editorBot;
    // A folder derived from the repository is the one on the previous machine: derive it there again
    if (filled.folder) repoChanged();
    if (!b || el.editorMachine.value === homeOf(b)) return;
    offerRemote();
    if (!state.online.includes(el.editorMachine.value)) showEditorError(t('editor.machineAsleep', { machine: upper(el.editorMachine.value) }));
}

// ---------------------------------------------------------------- Folder picker

/**
 * The folder the picker shows ('' = the allowed roots), the machine it lists, the folder still awaited and the name
 * of a new folder still being created.
 */
const picker = { folder: '', machine: '', asked: null, creating: null, onChoose: /** @type {((folder: string) => void) | null} */ (null) };

export function openFolderPicker() {
    const machine = el.editorMachine.value;
    if (!state.online.includes(machine)) { showEditorError(t('editor.machineAsleep', { machine: upper(machine) })); return; }
    showPicker(machine, el.editorFolder.value.trim(), null);
}

/** The picker outside the bot editor (the default folder in a machine's settings); the machine must be awake. */
export function pickFolderOn(machine, folder, onChoose) {
    showPicker(machine, folder, onChoose);
}

function showPicker(machine, folder, onChoose) {
    // the desktop app on the bot's own machine: the system's dialog (wish of the user, 2026-12-09); the own picker only
    // where the folders lie on another machine (browser, phone, a bot on another computer)
    if (desktopPickFolder && machine && machine === hereMachine()) {
        void desktopPickFolder(folder).then((picked) => { if (picked) applyFolder(picked, onChoose); });
        return;
    }
    picker.machine = machine;
    picker.creating = null;
    picker.onChoose = onChoose;
    el.pickerPath.textContent = '';
    el.pickerNewName.value = '';
    el.folderPicker.hidden = false;
    listPicker(folder);
}

function listPicker(folder) {
    picker.asked = folder;
    el.pickerError.hidden = true;
    el.pickerChoose.disabled = true;
    el.pickerList.replaceChildren(node('p', 'empty-small', t('common.loading')));
    send({ type: 'folder_list', folder }, picker.machine);
}

function pickerEntry(icon, text, folder) {
    const k = menuButton(icon, text);
    k.addEventListener('click', () => listPicker(folder));
    return k;
}

export function receiveFolderListed(f) {
    if (el.folderPicker.hidden || f.asked !== picker.asked) return;
    picker.asked = null;
    if (!f.ok) { pickerFailed(f.message); return; }
    picker.folder = f.folder;
    const machine = upper(picker.machine);
    el.pickerPath.textContent = f.folder ? t('picker.where', { folder: f.folder, machine }) : t('picker.roots', { machine });
    const entries = f.parent !== undefined ? [pickerEntry('back', t('picker.up'), f.parent)] : [];
    // The roots by their full path, folders inside one by name
    for (const p of f.folders) entries.push(pickerEntry('folder', f.folder ? p.split('/').pop() : p, p));
    if (!f.folders.length) entries.push(node('p', 'empty-small', t('picker.empty')));
    el.pickerList.replaceChildren(...entries);
    el.pickerChoose.disabled = !f.folder;
    // A new folder goes below the one shown, not next to the roots
    el.pickerNewName.disabled = el.pickerCreate.disabled = !f.folder;
}

/** "New folder" in the picker: the machine creates it below the folder shown, and the picker goes into it. */
export function createPickerFolder() {
    const name = el.pickerNewName.value.trim();
    if (!name || !picker.folder || picker.creating) return;
    picker.creating = name;
    el.pickerError.hidden = true;
    el.pickerCreate.disabled = true;
    send({ type: 'folder_create', name, parent: picker.folder }, picker.machine);
}

/** A folder created for a save (createOwnFolder) or from the picker (createPickerFolder). */
export function receiveFolderCreated(f) {
    if (creating && f.name === creating.name) {
        setSaving(false);
        if (el.editor.hidden) return;
        if (!f.ok) { showEditorError(f.message || t('editor.noAnswer'), f.refused); return; }
        el.editorFolder.value = f.folder;
        filled.folder = false;
        checkThenSave(f.folder);
        return;
    }
    if (el.folderPicker.hidden || f.name !== picker.creating) return;
    picker.creating = null;
    el.pickerCreate.disabled = false;
    if (!f.ok) {
        el.pickerError.textContent = f.message || t('editor.noAnswer');
        el.pickerError.hidden = false;
        return;
    }
    el.pickerNewName.value = '';
    listPicker(f.folder);
}

/** Also for a backend from before the picker, which does not know folder_list. */
export function pickerFailed(message) {
    picker.asked = null;
    el.pickerList.replaceChildren();
    el.pickerError.textContent = message || t('editor.noAnswer');
    el.pickerError.hidden = false;
}

export function chooseFolder() {
    if (!picker.folder) return;
    closeDialog(el.folderPicker);
    applyFolder(picker.folder, picker.onChoose);
}

/** A folder chosen in either picker: to its caller, or into the bot editor's field. @param {string} folder @param {((folder: string) => void) | null} onChoose */
function applyFolder(folder, onChoose) {
    if (onChoose) {
        onChoose(folder);
        return;
    }
    el.editorFolder.value = folder;
    queueMicrotask(() => editorChanged());
    filled.folder = false;
    syncRepoLock();
    folderChanged();
}

/** The editor is the small move dialog (openEditor with a machine). */
let moving = false;

/**
 * A save waiting for the bot's machine: `saving` to check the folder, `cloning` to clone the repository first,
 * `creating` to create the bot's own folder first.
 */
let saving = null;
let cloning = null;
let creating = null;

function setSaving(on, label = t('editor.checkingFolder')) {
    const button = /** @type {HTMLButtonElement} */ (el.editorForm.querySelector('button[type="submit"]'));
    button.disabled = on;
    button.textContent = on ? label : t(moving ? 'editor.move' : state.editorBot ? 'common.save' : 'editor.create');
    if (!on && saving) { clearTimeout(saving.timer); saving = null; }
    if (!on && cloning) { clearTimeout(cloning.timer); cloning = null; }
    if (!on && creating) { clearTimeout(creating.timer); creating = null; }
}

/** Work to take along on this save: the bot's previous machine and its folder there (work-transfer.ts in the backend). */
let takeWork = null;

function saveBot(folder, to) {
    const b = state.editorBot;
    const model = el.editorModel.value === 'custom' ? el.editorModelCustom.value.trim() || 'default' : el.editorModel.value;
    // Only now that the new machine took the folder: the previous one packs once the move reaches it
    if (b && takeWork && takeWork.botId === b.id) {
        send({ type: 'work_take', botId: b.id, machine: el.editorMachine.value, folder: takeWork.folder }, takeWork.from);
        toast(t('move.workAlong', { from: upper(takeWork.from), repos: takeWork.repos }), 5000);
    }
    takeWork = null;
    if (!b) state.openNewBot = { known: state.bots.map((x) => x.id), until: Date.now() + 60_000 };
    send({
        type: 'bot_save',
        // Every new bot sets itself up in its chat (a template only fills in a part): its machine starts the setup
        // conversation once it is saved, and that chat opens here as soon as the bot list names the new bot
        ...(!b ? { setup: true } : {}),
        bot: {
            id: b ? b.id : '',
            name: el.editorName.value.trim(), area: el.editorArea.value.trim(), role: el.editorRole.value.trim(), folder,
            model, tone: el.editorTone.value.trim(), avatar: state.editorAvatar, approval: el.editorApproval.value, machine: el.editorMachine.value,
            voice: el.editorVoice.value, voices: { ...editorVoices }, talkFast: el.editorTalkFast.checked, website: el.editorWebsite.value.trim(), dashboard: el.editorDashboard.value.trim(), browserTools: el.editorBrowserTools.value, ownBrowser: ownBrowserField().checked, userChrome: userChromeField().checked, userChromeSites: userChromeSitesInput(), branches: branchesField().checked, gatherAsks: gatherAsksField().checked, ownFolderOnly: ownFolderField().checked, documents: documentsField().value, allSkills: allSkillsField().checked, category: el.editorCategory.value, canMessage: canMessageInput(), allowedTools: allowedToolsInput(), contact: contactInput(),
        },
    }, to);
    if (!b) saveRepoBots(model, to);
    setSaving(false);
    if (autosaving) {
        autosaving = false;
        el.editorError.hidden = true;
        // without a connection send() said so already (botNotSaved)
        if (!refusedSnapshot) savedLine('saved');
        return;
    }
    closeDialog(el.editor);
}

// ---------------------------------------------------------------- Editing a bot saves by itself
// No Save button while editing: every change goes to the bot's machine on its own, typing after a short pause, a
// choice at once. Folder, repository and machine only once they are left (each step would check a folder), and only a
// bot with a name and a folder; the checks (folder, clone, move) run as on a save, and the editor stays open.
let autosaving = false;
let autoTimer = null;
/** The field changed last: the save after the pause is its own (field-saved.js). */
let autoField = null;
const AUTOSAVE_MS = 800;
const AT_LEAVING = new Set(['editor-folder', 'editor-repo', 'editor-machine']);

/** The check mark before "Saved" (an icon, no emoji). */
const SAVED_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
let savedTimer = null;

/**
 * The line that tells what became of a change: 'saving', 'saved' (fades after two seconds), 'failed' (stays until a
 * save works) or '' for nothing. The text stays in the line while it fades, so a screen reader hears it once.
 */
function savedLine(kind) {
    clearTimeout(savedTimer);
    const line = el.editorSaved;
    line.className = `hint editor-saved${kind ? ' ' + kind : ''}`;
    line.dataset.state = kind;
    line.textContent = kind ? t({ saving: 'editor.saving', saved: 'editor.saved', failed: 'editor.notSaved' }[kind]) : '';
    if (kind !== 'saved') return;
    line.insertAdjacentHTML('afterbegin', SAVED_ICON);
    savedTimer = setTimeout(() => {
        line.classList.add('fading');
        savedTimer = setTimeout(() => savedLine(''), 400);
    }, 2000);
}

/** A field of the editor changed (input, change), or a picture or a suggestion was taken (no event). */
export function editorChanged(ev) {
    const b = state.editorBot;
    if (!b || moving || el.editor.hidden) return;
    const id = ev && ev.target && /** @type {HTMLElement} */ (ev.target).id;
    if (ev && ev.type === 'input' && AT_LEAVING.has(id)) return;
    // a select or a box reports input and change: the change saves (at once)
    const target = /** @type {HTMLInputElement | null} */ (ev && ev.target);
    if (ev && ev.type === 'input' && target && (target.tagName === 'SELECT' || target.type === 'checkbox' || target.type === 'radio')) return;
    clearTimeout(autoTimer);
    autoField = target;
    savedLine('saving');
    autoTimer = setTimeout(autosave, ev && ev.type === 'input' ? AUTOSAVE_MS : 0);
}

/** What the editor holds right now, to save only what really changed (leaving a field reports a change too). */
const editorSnapshot = () => JSON.stringify([
    [...el.editorForm.elements].map((x) => (/** @type {HTMLInputElement} */ (x).type === 'checkbox' ? /** @type {HTMLInputElement} */ (x).checked : /** @type {HTMLInputElement} */ (x).value)),
    state.editorAvatar, editorVoices,
]);
let savedSnapshot = '';
/** What was refused last: leaving the field unchanged does not make it "Saved". */
let refusedSnapshot = '';

function autosave() {
    autoTimer = null;
    if (el.editor.hidden || !state.editorBot || !el.editorName.value.trim() || (!el.editorFolder.value.trim() && !el.editorRepo.value.trim())) {
        savedLine('');
        return;
    }
    const now = editorSnapshot();
    if (now === savedSnapshot) {
        // a folder check or a clone of this very change is still under way: it says itself how it ended
        if (!saving && !cloning) savedLine(now === refusedSnapshot ? 'failed' : 'saved');
        return;
    }
    savedSnapshot = now;
    refusedSnapshot = '';
    autosaving = true;
    noteField(autoField);
    void submitEditor();
}

/** start.js: the machine refused a change of the bot, or there is no connection; the next change sends everything again. */
export function botNotSaved() {
    if (el.editor.hidden || !state.editorBot) return;
    refusedSnapshot = savedSnapshot;
    savedLine('failed');
}

/** Leaving the editor with a change still waiting for its pause: saved now. */
export function flushEditor() {
    if (!autoTimer) return;
    clearTimeout(autoTimer);
    autoTimer = null;
    if (el.editorSaved.dataset.state === 'saving') autosave();
}

/**
 * Saving a bot: only its machine can check the folder, so the folder goes there first and the bot is saved with the
 * folder as that machine stores it. Is the folder not there yet but a repository given, it is cloned into it (without
 * a folder: into a new one named after the repository). Without both, the machine creates a folder named after the
 * bot under its folder for bots. A bot whose machine sleeps can still be renamed and the like, as long as machine and
 * folder stay.
 */
export async function submitEditor() {
    const b = state.editorBot;
    const machine = el.editorMachine.value;
    const asked = el.editorFolder.value.trim();
    const repo = el.editorRepo.value.trim();
    el.editorError.hidden = true;
    if (repo && !isRepository(repo)) { showEditorError(t('editor.repoInvalid')); el.editorRepo.focus(); return; }
    // Its sessions follow the bot to the new machine, and so does what is not on the git server yet
    takeWork = b && b.machine && b.machine !== machine ? workToTake(b) : null;
    // A change saved by itself with folder and machine as they were: nothing to check, straight to the machine (also
    // when the editor closes right after, which would drop the folder check's answer)
    if (autosaving && b && b.folder === asked && (b.machine || '') === machine && !repo) { saveBot(asked, state.online.includes(machine) ? machine : undefined); return; }
    if (!state.online.includes(machine)) {
        if (b && b.machine === machine && b.folder === asked && state.online.length) { saveBot(asked, undefined); return; }
        showEditorError(t('editor.machineAsleep', { machine: upper(machine) }));
        return;
    }
    if (!asked && !repo) { createOwnFolder(el.editorName.value.trim()); return; }
    if (!asked) { startClone(repo, ''); return; }
    checkThenSave(asked, repo);
}

/** Neither folder nor repository: a folder named after the bot under the machine's folder for bots, the next free name. */
function createOwnFolder(name) {
    setSaving(true, t('editor.creatingFolder'));
    creating = { name, timer: setTimeout(() => receiveFolderCreated({ name, ok: false, message: t('editor.noAnswer') }), 20_000) };
    send({ type: 'folder_create', name, nextFree: true }, el.editorMachine.value);
}

function startClone(url, folder) {
    const machine = el.editorMachine.value;
    setSaving(true, t('editor.cloning'));
    // A large repository takes a while; the backend gives up after ten minutes
    cloning = { url, timer: setTimeout(() => receiveCloned({ url, ok: false, message: t('editor.noAnswer') }), 11 * 60_000) };
    send({ type: 'folder_clone', url, ...(folder ? { folder } : {}) }, machine);
}

/** The same repository, with or without ".git" and a trailing slash (sameRepo in local/src/folders.ts). */
const sameRepository = (a, b) => Boolean(a) && a.trim().replace(/(\.git)?\/*$/, '') === b.trim().replace(/(\.git)?\/*$/, '');

/** `repo`: cloned into the folder when the folder is not there. */
function checkThenSave(asked, repo = '') {
    const machine = el.editorMachine.value;
    setSaving(true);
    saving = { asked, repo, save: (folder) => saveBot(folder, machine), timer: setTimeout(() => { setSaving(false); showEditorError(t('editor.noAnswer')); }, 20_000) };
    send({ type: 'folder_check', folder: asked }, machine);
}

/** The clone of a save: its folder goes into the field and the save goes on; without push access the user reads why first. */
export function receiveCloned(f) {
    if (!cloning || f.url !== cloning.url) return;
    setSaving(false);
    if (el.editor.hidden) return;
    if (!f.ok) {
        showEditorError(f.message || t('editor.noAnswer'), f.refused);
        if (f.credentials) credentialsHint(el.editorMachine.value, f.url);
        return;
    }
    el.editorFolder.value = f.folder;
    if (f.push === false) {
        let host = '';
        try { host = new URL(f.url).host; } catch { /* SSH form: never reported without push */ }
        el.editorFolderHint.classList.remove('about');
        el.editorFolderHint.textContent = t('editor.noPush', { machine: upper(el.editorMachine.value), host });
        return;
    }
    checkThenSave(f.folder);
}

/**
 * A clone that git refused for want of credentials: where the token goes, and a button there. The settings are a page
 * below the editor, so the editor closes; the bot is saved again once the token is in.
 */
function credentialsHint(machine, url) {
    let host = '';
    try { host = new URL(url).host; } catch { /* SSH form: a key of the machine, not a token */ }
    el.editorError.append(node('span', 'error-hint', t(host ? 'editor.cloneCredentials' : 'editor.cloneCredentialsSsh', { machine: upper(machine), host })));
    const go = node('button', 'btn small', t('editor.openGitSettings', { machine: upper(machine) }));
    go.type = 'button';
    go.addEventListener('click', () => {
        closeDialog(el.editor);
        openGitSettings(machine);
    });
    el.editorError.append(go);
}

export function receiveFolderChecked(f) {
    if (f.ok && f.remote && state.editorBot && f.asked === state.editorBot.folder) {
        state.editorRemote = f.remote;
        // Also for a bot without a stored machine: the one that runs it answered
        if (!el.editor.hidden && el.editorMachine.value === homeOf(state.editorBot)) fillRepo(f.remote);
        offerRemote();
    }
    syncRepoLock();
    if (!saving || f.asked !== saving.asked) {
        // A folder typed in: its repository goes into the other field
        if (!el.editor.hidden && f.ok && f.asked === el.editorFolder.value.trim() && !filled.folder) fillRepo(f.remote || '');
        return;
    }
    const s = saving;
    if (!f.ok && s.repo) { setSaving(false); startClone(s.repo, s.asked); return; }
    // The folder is there but no clone of the repository given (empty, say, after a clone that failed): the backend
    // clones into it if it is empty and refuses otherwise, instead of the bot being saved without its repository
    if (f.ok && s.repo && !sameRepository(f.remote, s.repo)) { setSaving(false); startClone(s.repo, s.asked); return; }
    if (!f.ok) { setSaving(false); showEditorError(f.message || t('editor.noAnswer'), f.refused); return; }
    s.save(f.folder);
}

// ---------------------------------------------------------------- Moving a bot without the dialog

/** A move in progress: the bot, the machine, whether it waits for that machine to wake, the work to take along. */
let move = null;

/** Open files, unpushed or unpulled commits in the bot's repos: they are not on the git server yet. */
const unpushedOf = (b) => gitOpenOf(b).filter((r) => r.files.length || r.more || r.ahead);

/**
 * Work not on the git server yet goes along to the new machine (work-transfer.ts in the backend): the bot's machine,
 * its folder there and the repos concerned; null when everything is on the server.
 */
function workToTake(b) {
    const unpushed = b.machine ? unpushedOf(b) : [];
    return unpushed.length ? { botId: b.id, from: b.machine, folder: b.folder, repos: unpushed.map((r) => r.name).join(', ') } : null;
}

/**
 * Moving a bot to `host` without a question: the machine there puts it at its place (Bot.place) under its folder for
 * bots, clones or creates what is missing and saves the bot there; work not on the git server yet comes along. Without
 * a place, with a place that is taken there or with a backend before bot_move, the small move dialog asks for folder
 * and repository as before. `chatId`: the chat it was moved from, which gets the line about the move too.
 */
export function moveBot(b, host, chatId = b.id) {
    if (!state.manageBots) { toast(t('bots.notAllowed'), 5000); return; }
    if (!b.place) { openEditor(b, host); return; }
    move = { botId: b.id, chatId, host, waiting: !state.online.includes(host), work: workToTake(b) };
    if (move.waiting) { toast(t('move.waiting', { machine: upper(host) }), 4000); return; }
    toast(t('move.started', { name: b.name, machine: upper(host) }), 4000);
    send({ type: 'bot_move', botId: b.id, chatId }, host);
}

/** The machine of a move woke up: move the bot there now. */
export function continueMove() {
    if (chatMove?.waiting && state.online.includes(chatMove.host)) {
        chatMove.waiting = false;
        sendChatMove();
    }
    if (!move || !move.waiting || !state.online.includes(move.host)) return;
    move.waiting = false;
    const b = bot(move.botId);
    if (b) toast(t('move.started', { name: b.name, machine: upper(move.host) }), 4000);
    send({ type: 'bot_move', botId: move.botId, chatId: move.chatId }, move.host);
}

// ---- A single further chat on another machine (chat_move; menus.js moveChat asked before)

/** The chat on its way; `waiting` until the machine woken for it is there. @type {{ chatId: string, host: string, leave: boolean, waiting: boolean } | null} */
let chatMove = null;

export function startChatMove(chatId, host, leave) {
    chatMove = { chatId, host, leave, waiting: !state.online.includes(host) };
    if (chatMove.waiting) { toast(t('move.waiting', { machine: upper(host) }), 4000); return; }
    sendChatMove();
}

function sendChatMove() {
    if (!chatMove) return;
    const { chatId, host, leave } = chatMove;
    toast(t('move.chatStarted', { machine: upper(host) }), 4000);
    send({ type: 'chat_move', chatId, ...(leave ? { leave } : {}) }, host);
}

/** connection.js: the machine took the chat over, or says why not. */
export function receiveChatMoved(f) {
    if (!chatMove || f.chatId !== chatMove.chatId) return;
    const { host } = chatMove;
    chatMove = null;
    if (f.ok) toast(t('move.chatDone', { machine: upper(host), folder: f.folder || '' }), 5000);
    else void alertDialog(f.message || t('error.unknown'));
}

/** The request came back as an error (a backend from before chat_move). */
export function chatMoveFailed(message) {
    chatMove = null;
    void alertDialog(message);
}

function moveByDialog(message, refused) {
    const b = move && bot(move.botId);
    const host = move?.host;
    move = null;
    if (!b) return;
    openEditor(b, host);
    if (message) showEditorError(message, refused);
}

export function receiveMoved(f) {
    if (!move || f.botId !== move.botId) return;
    const b = bot(f.botId);
    const { host, work } = move;
    if (!b) { move = null; return; }
    if (!f.ok) { moveByDialog(f.message, f.refused); return; }
    // Only now that the new machine took the bot: the previous one packs once the move reaches it
    if (work) send({ type: 'work_take', botId: b.id, machine: host, folder: work.folder }, work.from);
    move = null;
    const done = t('move.done', { name: b.name, machine: upper(host), folder: f.folder });
    toast(work ? `${done} ${t('move.workAlong', { from: upper(work.from), repos: work.repos })}` : done, work ? 6000 : 4000);
}

/** A backend before bot_move, or a bot it does not know: the dialog asks instead. */
export function moveRequestFailed() {
    moveByDialog('');
}

/**
 * A backend before 0.2 does not know folder_check and folder_clone: it checks the folder itself when saving. One
 * before folder_create cannot give a bot a folder of its own; the user enters one.
 */
export function folderRequestUnknown(request, message) {
    if (request === 'folder_clone') { if (cloning) receiveCloned({ url: cloning.url, ok: false, message }); return; }
    if (request === 'folder_create') {
        if (creating) receiveFolderCreated({ name: creating.name, ok: false, message: t('editor.folderOld', { machine: upper(el.editorMachine.value) }) });
        else if (picker.creating) receiveFolderCreated({ name: picker.creating, ok: false, message });
        return;
    }
    // Only a help for filling in the folder
    if (request === 'folder_propose') return;
    if (saving) saving.save(saving.asked);
}

export function renderEditorAvatar() {
    fillAvatar(el.editorAvatar, { name: el.editorName.value || '?', avatar: state.editorAvatar, agent: true, area: el.editorArea.value, role: el.editorRole.value }, state.editorBot?.id || el.editorName.value);
}

// ---------------------------------------------------------------- Choosing a profile picture
// Three ways (wish of the user, 2026-12-10): upload one, choose a person drawn like the logo, or let the image model make a
// photo. The choice has the colors on top (the bots' colors and any other) and shows every outfit once as a woman and
// once as a man (2026-12-14), in the color chosen; "Automatic" first is the person in the bot's own color and outfit, i.e. no picture of its own. Without an image
// model's key the third way says where to add one instead of drawing.

/** The outfits of the people: first those the roles call for (agent-figure.js outfitOf), then more to choose from. */
const OUTFITS = /** @type {const} */ ([
    ['fedora', 'vneck'], ['fedora', 'tie'], ['cap', 'hoodie'], ['hardhat', 'vest'], ['headset', 'crew'], ['grad', 'vneck'], ['beret', 'turtle'],
    ['bare', 'crew'], ['bare', 'labcoat'], ['beanie', 'scarf'], ['beanie', 'hoodie'], ['bowler', 'bowtie'], ['tophat', 'bowtie'], ['chef', 'crew'],
    ['headphones', 'hoodie'], ['fedora', 'scarf'],
]);

/** The color the choice draws the people in; on opening the bot's own. */
let pickerColor = '';

export function openAvatarPicker() {
    el.avatarError.hidden = true;
    el.avatarPicker.hidden = false;
    pickerColor = colorOf(state.editorBot?.id || el.editorName.value);
    drawAvatarChoice();
}

/** The colors on top, then "Automatic" and every outfit as a woman and a man in what is chosen. */
function drawAvatarChoice() {
    const tile = (/** @type {string} */ svg, /** @type {() => void} */ pick, /** @type {string} */ label) => {
        const k = node('button', 'avatar-choice');
        k.type = 'button';
        k.title = label;
        k.setAttribute('aria-label', label);
        k.innerHTML = svg;
        k.addEventListener('click', pick);
        return k;
    };
    const colors = node('div', 'swatches avatar-colors');
    colors.setAttribute('role', 'radiogroup');
    colors.setAttribute('aria-label', t('avatars.color'));
    const choose = (/** @type {string} */ c) => { pickerColor = c; drawAvatarChoice(); };
    for (const c of COLORS) {
        const k = node('button', 'swatch');
        k.type = 'button';
        k.setAttribute('role', 'radio');
        k.setAttribute('aria-checked', String(c === pickerColor));
        k.setAttribute('aria-label', c);
        k.dataset.color = c;
        k.style.background = c;
        k.addEventListener('click', () => choose(c));
        colors.appendChild(k);
    }
    // any other color: the system's color picker behind a swatch of its own, marked while its color is the one chosen
    const own = /** @type {HTMLLabelElement} */ (node('label', 'swatch own'));
    own.title = t('avatars.customColor');
    own.setAttribute('aria-checked', String(!COLORS.includes(pickerColor)));
    const input = /** @type {HTMLInputElement} */ (node('input'));
    input.type = 'color';
    input.value = pickerColor;
    input.setAttribute('aria-label', t('avatars.customColor'));
    input.addEventListener('change', () => choose(input.value));
    own.style.background = COLORS.includes(pickerColor) ? '' : pickerColor;
    own.appendChild(input);
    colors.appendChild(own);

    // "Automatic": the person as the list shows it while the bot has no picture of its own
    const auto = node('div', 'avatar large');
    fillAvatar(auto, { name: el.editorName.value || '?', agent: true, area: el.editorArea.value, role: el.editorRole.value }, state.editorBot?.id || el.editorName.value);
    const autoTile = tile(auto.innerHTML, () => pickAvatar(''), t('avatars.auto'));
    autoTile.classList.add('auto');
    autoTile.dataset.auto = '1';
    autoTile.style.setProperty('--figure', auto.style.getPropertyValue('--figure'));
    const grid = node('div', 'avatar-grid');
    grid.appendChild(autoTile);
    const woman = femaleName(el.editorName.value);
    for (const [hat, clothes] of OUTFITS) {
        for (const female of [woman, !woman]) {
            const draw = () => avatarSvg({ bg: pickerColor, hat, clothes, female });
            const k = tile(draw(), () => pickAvatar(draw()), t('avatars.agent'));
            k.dataset.outfit = `${hat}-${clothes}`;
            k.dataset.female = String(female);
            k.style.setProperty('--figure', pickerColor);
            grid.appendChild(k);
        }
    }
    el.avatarGrid.replaceChildren(colors, grid);
}

/** A drawing as a PNG on a circle of a pale tone of `color`, transparent around it (a JPEG would fill the corners black). @param {string} svg @param {string} color */
function svgToPng(svg, color, edge = 256) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
        img.onload = () => {
            const c = document.createElement('canvas');
            c.width = c.height = edge;
            const ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
            ctx.beginPath();
            ctx.arc(edge / 2, edge / 2, edge / 2, 0, Math.PI * 2);
            ctx.fillStyle = avatarGround(color);
            ctx.fill();
            ctx.clip();
            ctx.drawImage(img, 0, 0, edge, edge);
            URL.revokeObjectURL(url);
            resolve(c.toDataURL('image/png'));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(t('file.imageUnreadable'))); };
        img.src = url;
    });
}

/** Takes a person over as the bot's picture (drawn to an image like an upload, so it is stored the same way); '' = automatic. @param {string} svg */
async function pickAvatar(svg) {
    try {
        state.editorAvatar = svg ? await svgToPng(svg, pickerColor) : '';
        renderEditorAvatar();
        editorChanged();
        closeDialog(el.avatarPicker);
    } catch (e) {
        el.avatarError.textContent = t('editor.imageFailed', { error: e.message });
        el.avatarError.hidden = false;
    }
}

/** Whether a key of an image model is stored (unknown while no backend has reported its settings: then it asks). */
export function imageModelKnown() {
    const s = state.settings;
    if (!s) return true;
    const keys = s.apiKeys || {};
    return Boolean(keys.gemini || keys.openai);
}

/** "Create with AI": the image model makes a photo; without its key a hint with the way to Setup › AI services. */
export function createAvatarWithAi() {
    const missing = !imageModelKnown();
    el.editorAvatarHint.hidden = !missing;
    if (!missing) requestSuggestion('avatar');
}

/** The hint's link: Setup at its tools (the API keys since 2026-12-22). */
export function openImageModelSetup() {
    const block = document.getElementById('settings-tools');
    if (block) openSettingsAt(block);
}

// Suggestions from the model: names with field of work as chips, role straight into the field, avatar as photo (data URL) or SVG portrait.
export const suggestButton = { name: () => el.editorNameSuggest, role: () => el.editorRoleSuggest, avatar: () => el.editorAvatarAi };
const suggestionsShown = { name: [], role: [], avatar: [] };

export function requestSuggestion(what) {
    const button = suggestButton[what]();
    if (button.disabled) return;
    if (!state.online.length) { showEditorError(t('editor.suggestOffline')); return; }
    button.disabled = true;
    button.dataset.label = button.textContent;
    button.textContent = t('editor.thinking');
    el.editorError.hidden = true;
    // If the answer does not come (old backend, connection gone), release the button again
    clearTimeout(button.timeout);
    button.timeout = setTimeout(() => { if (button.disabled) receiveSuggestion({ what, error: t('editor.noAnswer') }); }, 120000);
    const model = el.editorModel.value === 'custom' ? el.editorModelCustom.value.trim() || 'default' : el.editorModel.value;
    send({
        type: 'bot_suggest',
        request: {
            what, folder: el.editorFolder.value.trim(), name: el.editorName.value.trim(), area: el.editorArea.value.trim(),
            role: el.editorRole.value.trim(),
            tone: el.editorTone.value.trim(), model, previous: suggestionsShown[what].slice(-9),
        },
    }, el.editorMachine.value || undefined);
}

export async function receiveSuggestion(f) {
    const button = Object.hasOwn(suggestButton, f.what) && suggestButton[f.what]();
    if (button) { button.disabled = false; button.textContent = button.dataset.label || button.textContent; }
    if (el.editor.hidden) return;
    if (f.error || !f.result) { showEditorError(f.error || t('editor.noSuggestion')); return; }
    const r = f.result;
    if (r.what === 'name') {
        el.editorNameSuggestions.innerHTML = '';
        r.names.forEach((n, i) => {
            const area = r.areas ? r.areas[i] || '' : null;
            suggestionsShown.name.push(area ? `${n} (${area})` : n);
            const chip = node('button', 'chip', area ? `${n} · ${area}` : n);
            chip.type = 'button';
            chip.addEventListener('click', () => {
                el.editorName.value = n;
                // Backends before the field of work send names only; then the field stays as it is
                if (area !== null) el.editorArea.value = area;
                if (r.voices && r.voices[i]) el.editorVoice.value = r.voices[i];
                renderEditorAvatar();
                el.editorNameSuggestions.hidden = true;
                el.editorName.focus();
                editorChanged();
            });
            el.editorNameSuggestions.appendChild(chip);
        });
        el.editorNameSuggestions.hidden = false;
    } else if (r.what === 'role') {
        suggestionsShown.role.push(r.role);
        el.editorRole.value = r.role;
        editorChanged();
    } else if (r.what === 'avatar') {
        suggestionsShown.avatar.push('x');
        try {
            const source = r.image ? dataUrlToBlob(r.image) : new Blob([r.svg], { type: 'image/svg+xml' });
            state.editorAvatar = await shrinkImage(source, AVATAR_EDGE, true);
            renderEditorAvatar();
            editorChanged();
        } catch (err) { showEditorError(t('editor.imageFailed', { error: err.message })); }
    }
}

/** Without fetch: the Content Security Policy (connect-src 'self') blocks fetch on data: URLs, Safari reports "Load failed". */
export function dataUrlToBlob(url) {
    const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
    if (!m) throw new Error(t('editor.unknownImageFormat'));
    if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type: m[1] || 'text/plain' });
    const raw = atob(m[3]);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Blob([bytes], { type: m[1] || 'application/octet-stream' });
}

/**
 * A folder outside the backend's ALLOWED_ROOTS: since 0.2.1 the answer names folder and allowed folders in `refused`;
 * a backend before that sends only the message (bots.folderNotAllowed in local/src/i18n.ts, English or German by its
 * language), so there the text is what tells it apart.
 */
const folderNotAllowed = (text) => /not\s+under|nicht\s+unter/i.test(text);

/**
 * The refusal reads "Folder is not under {roots}: {folder}", which puts the refused folder right behind the list and
 * looks like one more allowed folder. Split at the last ": " (the folders are joined with ", ") into two parts;
 * null when the text does not have that shape.
 * @param {string} text
 */
function splitFolderRefusal(text) {
    const m = /^(?:Folder is not under|Ordner liegt nicht unter)\s+(.+): (.+)$/s.exec(text.trim());
    if (!m) return null;
    const roots = m[1].split(', ').map((r) => r.trim()).filter(Boolean);
    return roots.length ? { roots, folder: m[2].trim() } : null;
}

/** @param {string} text @param {{ folder: string, roots: string[] }} [refused] from the backend's answer */
/** An error of the editor; a change saved by itself is not saved then. */
function showEditorError(text, refused) {
    // A save that did not go through stays red until the next one works; other errors (a suggestion, a picture) leave
    // the line alone, so a change still waiting for its pause is still saved on closing (flushEditor)
    if (autosaving) savedLine('failed');
    autosaving = false;
    savedSnapshot = '';
    showEditorErrorShown(text, refused);
}

function showEditorErrorShown(text, refused) {
    const parts = refused?.folder && Array.isArray(refused.roots) ? refused : folderNotAllowed(text) ? splitFolderRefusal(text) : null;
    el.editorError.textContent = parts ? t('editor.folderNotAllowed', { folder: parts.folder }) : text;
    if (parts) el.editorError.append(node('span', 'error-roots', t('editor.allowedFolders') + '\n' + parts.roots.join('\n')));
    // The desktop app that runs the backend allows the folder itself, after asking; the editor then saves again
    if (parts && desktopAllowFolder) el.editorError.append(allowFolderButton(parts.folder));
    // … or has at least a menu for it; the .env and the variable stay as the second way
    else if (refused || folderNotAllowed(text)) el.editorError.append(node('span', 'error-hint', (desktopLocal ? t('editor.folderNotAllowedMenu') + '\n' : '') + t('editor.folderNotAllowedHint')));
    el.editorError.hidden = false;
}

/** The folder allowed a moment ago that the backend does not know yet, and the timer that waits for it. */
let allowing = /** @type {{ folder: string, machine: string, timer: ReturnType<typeof setInterval> } | null} */ (null);

function stopAllowing() {
    if (allowing) clearInterval(allowing.timer);
    allowing = null;
}

/** `folder` is one of `roots` or lies below one; Windows folders compare without case, as the backend does there. */
function underRoots(folder, roots) {
    const plain = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    return roots.some((r) => plain(folder) === plain(r) || plain(folder).startsWith(plain(r) + '/'));
}

/**
 * "Allow this folder" below a refusal, in the desktop app that runs the backend: the app asks, adds the folder to its
 * list and restarts the backend (once no bot is working). The machine's settings name the allowed folders again after
 * that; as soon as they hold this one, the editor saves once more, so nobody has to press "Create" twice.
 * @param {string} folder the refused folder
 */
function allowFolderButton(folder) {
    const box = node('span', 'error-allow');
    const button = /** @type {HTMLButtonElement} */ (node('button', 'primary small', t('editor.allowFolder')));
    const status = node('span', 'error-hint');
    status.hidden = true;
    button.type = 'button';
    button.addEventListener('click', async () => {
        if (!desktopAllowFolder) return;
        button.disabled = true;
        status.hidden = true;
        const r = await desktopAllowFolder(folder);
        if (r.cancelled) { button.disabled = false; return; }
        status.hidden = false;
        if (r.error !== undefined) {
            button.disabled = false;
            status.textContent = r.error || t('editor.noAnswer');
            return;
        }
        status.textContent = t(r.state === 'waiting' ? 'editor.allowFolderWaiting' : 'editor.allowFolderRestarting');
        stopAllowing();
        const machine = el.editorMachine.value;
        const until = Date.now() + 15 * 60_000;
        allowing = {
            folder, machine,
            timer: setInterval(() => {
                // Closed, another folder typed or another machine chosen: nothing to save again
                if (el.editor.hidden || el.editorError.hidden || !box.isConnected || el.editorMachine.value !== machine || Date.now() > until) { stopAllowing(); return; }
                if (!state.online.includes(machine) || !underRoots(folder, state.machineSettings[machine]?.roots || [])) return;
                stopAllowing();
                void submitEditor();
            }, 500),
        };
    });
    box.append(button, status);
    return box;
}

// ================================================================ Group editor

/** "New group chat" from the "+" menu, the palette or Ctrl+Shift+N: a group needs two bots. */
export function newGroup() {
    if (state.bots.length < 2) { void alertDialog(t('group.needTwoBots')); return; }
    openGroupEditor(null);
}

export function openGroupEditor(g) {
    state.groupEditorGroup = g || null;
    state.groupAvatarData = g ? g.avatar : '';
    el.gTitle.textContent = g ? t('menu.editGroup') : t('group.new');
    el.gName.value = g ? g.name : '';
    fillCategoryOptions(el.gCategory, g ? g.category : '');
    el.gError.hidden = true;
    // what the ⋮ menu of the group held: search, favorite, delete
    el.gActions.hidden = !g;
    el.gActions.replaceChildren(...(g ? chatMenuButtons('g:' + g.id, true) : []));
    renderGroupMembers(g ? g.members : []);
    const hint = document.getElementById('group-avatar-hint');
    if (hint) hint.hidden = true;
    fillAvatar(el.gAvatar, { name: el.gName.value || 'G', avatar: state.groupAvatarData }, 'group');
    el.gEditor.hidden = false;
    autosaved.group?.reset();
    focusFirst(el.gName);
}

// ================================================================ Info panel

const APPROVAL_LABELS = { never: 'approval.policy.never', risky: 'approval.policy.risky', write: 'approval.policy.write', read: 'approval.policy.read' };

/** The search at the top of the bot's page (wish of the user, 2026-12-10): headings, fields, facts, routines and skills. */
let infoFind = /** @type {{ close: () => void } | null} */ (null);

/** Once at the start. */
export function setupInfoFind() {
    infoFind = makePageFind({
        field: /** @type {HTMLInputElement} */ (document.getElementById('info-find')),
        list: /** @type {HTMLElement} */ (document.getElementById('info-find-hits')),
        own: '#info',
        places: 'h3, h4, h5, legend, summary, label, dt, .routine .r-text > strong',
        box: () => document.getElementById('info-panel'),
    });
}

/**
 * The bot's page: on top what the ⋮ menu held (model, machine, open changes, actions) for its main chat or for the
 * conversation `chatId` names, below it the bot's facts, routines and knowledge.
 */
export function openInfo(chatId) {
    const b = bot(chatId);
    if (!b) return;
    const botId = b.id;
    // another bot's page: a search of last time does not stay
    if (state.infoBot !== botId) {
        infoFind?.close();
        closeDetail();
        resetClampLists(el.info);
    }
    state.infoBot = botId;
    // the same page from the main chat and from each of the bot's chats (wish of the user, 2026-12-10): it is the bot's
    state.infoChat = botId;
    infoDrawn = infoFields(b);
    fillAvatar(el.infoAvatar, b, b.id, true);
    el.infoName.textContent = b.name;
    el.infoArea.textContent = b.area || '';
    el.infoArea.hidden = !b.area;
    el.infoRole.textContent = b.role || '';
    el.infoFacts.innerHTML = '';
    const fact = (k, v) => { el.infoFacts.append(node('dt', '', k), node('dd', '', v)); };
    // folder and approvals are fields of the settings below; a bot of a setup has none, its page names them here
    if (b.managed || !state.manageBots) {
        fact(t('info.folder'), b.folder);
        fact(t('info.approvals'), APPROVAL_LABELS[b.approval] ? t(APPROVAL_LABELS[b.approval]) : b.approval);
    }
    state.infoKnowledge = null;
    showKnowledgeOf(botId);
    el.infoSkills.textContent = t('common.loading');
    // another bot's page starts without a search in its skills
    if (skillSearchBot !== botId) {
        skillSearchBot = botId;
        skillQuery = connectorQuery = '';
        showSkillAdd(undefined);
        for (const [input, box, button] of /** @type {[HTMLInputElement, HTMLElement, HTMLButtonElement][]} */ ([[el.skillSearch, el.skillSearchBox, el.skillSearchButton], [el.connectorSearch, el.connectorSearchBox, el.connectorSearchButton]])) {
            input.value = '';
            box.hidden = true;
            button.setAttribute('aria-pressed', 'false');
        }
    }
    // a backend that sends none hides the block; it shows again with its answer
    el.infoConnectorsBlock.hidden = true;
    hideCareer();
    el.infoRulesBlock.hidden = true;
    el.infoRules.replaceChildren();
    renderRoutines();
    // the next runs as of now; the list in hand may be hours old
    send({ type: 'routines' }, responsibleMachine(b) || undefined);
    // The machine, as a fact: it is switched at the chip in the composer, next to the model
    fact(t('info.machine'), upper(b.machine || responsibleMachine(b)) || '–');
    closeSideExcept('info');
    el.info.hidden = false;
    layoutPanes();
    renderInfoChat(true);
    embedBotSettings(b);
    send({ type: 'bot_info', botId }, responsibleMachine(b) || undefined);
}

/**
 * The open changes of a bot (the git badge in the chat's header and in the list): a panel of their own (#changes) like
 * the bot's page, a page on the phone, a panel on a tablet, a tab of the column next to the chat (side.js).
 */
export function openBotChanges(chatId) {
    const b = botAt(chatId);
    if (!b) return;
    closeSideExcept('changes');
    state.changesBot = botPlace(chatId);
    el.changes.hidden = false;
    layoutPanes();
    markChangesButtons();
    showGitChanges(state.changesBot, el.changesList, (...parts) => el.changesList.replaceChildren(...parts));
}

/** Closes the open changes (closeDialog(el.changes) lands here). */
export function closeChanges() {
    el.changes.hidden = true;
    state.changesBot = null;
    layoutPanes();
    markChangesButtons();
}

/** The git icon in the heads shows whether its bot's changes are open, like the folder and the list icon. */
function markChangesButtons() {
    for (const p of panes) p.el.chatGit.setAttribute('aria-pressed', String(!el.changes.hidden && Boolean(p.chatId) && state.changesBot === botPlace(p.chatId)));
}

/**
 * The bot's settings on its page: the editor's form, saving every change by itself. Filled anew when the page is
 * redrawn (a save, a move, a change on another device), but not while a field of it has the focus or a change waits
 * for its pause: that typing stays. A bot of an admin's setup has none here, nor any bot without the right to manage bots.
 */
function embedBotSettings(b) {
    const managed = Boolean(b.managed) || !state.manageBots;
    el.infoSettingsTitle.hidden = el.infoEdit.hidden = managed;
    if (managed) {
        // the head of the page does not keep what became of the last bot's change
        if (editorInline()) { savedLine(''); el.editorError.hidden = true; }
        return;
    }
    const busy = editorInline() && !el.editor.hidden && state.editorBot?.id === b.id && (Boolean(autoTimer) || el.editor.contains(document.activeElement));
    if (!busy) openEditor(b, undefined, true);
}

/** Whether the editor is the settings block of the bot's page. */
export const editorInline = () => el.editor.classList.contains('inline');

/** The bot's settings: its page, scrolled to them ("Edit bot" of the menus). */
export function openBotSettings(chatId) {
    const b = bot(chatId);
    if (!b) return;
    if (!state.manageBots) {
        toast(t('bots.notAllowed'), 5000);
        return;
    }
    if (b.managed) {
        toast(t('setup.managedBot', { name: b.name }), 5000);
        return;
    }
    if (el.info.hidden || state.infoChat !== b.id) openInfo(chatId);
    scrollToSettings();
}

/** Brings the settings block of the bot's page to the top, below the page's head that stays in view. */
export function scrollToSettings() {
    const panel = /** @type {HTMLElement} */ (el.infoEdit.closest('.panel'));
    const head = /** @type {HTMLElement | null} */ (panel?.querySelector('.panel-top'));
    if (panel) panel.scrollTop += el.infoEdit.getBoundingClientRect().top - panel.getBoundingClientRect().top - (head ? head.offsetHeight : 0);
}

/** The settings block of the open bot page again: this account's right to manage bots changed. */
export function refreshBotSettings() {
    const b = bot(state.infoBot);
    if (b && !el.info.hidden) openInfo(state.infoChat || b.id);
}

/** A dialog of the editor (a new bot, a move) closed while the bot's page is open: the settings go back onto it. */
export function editorDialogClosed() {
    const b = bot(state.infoBot);
    if (b && !el.info.hidden) embedBotSettings(b);
}

/** What the top of the bot's page shows of the bot; the page is drawn again when it changes. */
const infoFields = (b) => JSON.stringify([b.name, b.area, b.role, b.folder, b.approval, b.avatar, b.machine]);
let infoDrawn = '';

/**
 * The bot's page keeps what openInfo drew: after the bot changed (saved in its settings, or on another device) it is
 * drawn again, unless the editor is open over it as a dialog.
 */
export function refreshInfo() {
    const b = bot(state.infoBot);
    if (!b || el.info.hidden || (!el.editor.hidden && !editorInline()) || infoFields(b) === infoDrawn) return;
    openInfo(state.infoChat || b.id);
}

/** The engines whose user folders hold skills. */
const SKILL_ENGINES = { claude: 'Claude', codex: 'Codex' };

/** Where a skill comes from, in words: the folder, a folder above (which), the engine's user folder, a plugin. */
function skillSource(s) {
    const engine = s.engine ? SKILL_ENGINES[s.engine] || s.engine : '';
    if (s.source === 'folder') return t('info.skillFolder');
    if (s.source === 'parent') return t('info.skillParent', { folder: s.from || '' });
    if (s.source === 'plugin') return t('info.skillPlugin', { plugin: s.from || '', engine });
    return t('info.skillUser', { engine });
}

/**
 * The skills as cards like the routines (wish of the user, 2026-12-10, cards since 2026-12-14): the name, below it where
 * it comes from and what it is for; a tap opens its page with Run and Delete. A backend from before sends no list:
 * the line of names stays.
 */
function renderSkillList(list) {
    el.infoSkillList.hidden = !list;
    el.infoSkills.hidden = Boolean(list);
    if (!list) return;
    const shown = list.filter((s) => matches(skillQuery, s.name, s.description, skillSource(s), s.kind === 'command' ? `/${s.name} ${t('info.command')}` : ''));
    el.infoSkillList.replaceChildren(...(shown.length ? shown.map((s) => {
        const d = skillDetail(s);
        const tokens = typeof s.tokens === 'number' ? ` · ${t('info.skillTokens', { n: s.tokens.toLocaleString(locale()) })}` : '';
        const sw = skillSwitch(s);
        const trash = d.remove ? skillTrash(d.remove) : null;
        let extra;
        if (sw && trash) { extra = node('span', 'card-tools'); extra.append(trash, sw); } else extra = sw || trash || undefined;
        return infoCard('skill' + (s.off ? ' off' : ''), d.title, d.sub + tokens + (s.description ? ` · ${s.description}` : ''), () => openDetail(d), extra);
    }) : [node('li', 'empty-small', t(list.length ? 'knowledge.noHits' : 'info.none'))]));
    for (const s of list) refreshDetail(skillKey(s), skillDetail(s));
}

/**
 * On or off for this bot (Bot.skillsOff; wish of the user, 2026-12-19): switching off instead of deleting, so a shared
 * skill stays for the other bots and comes back with a tap. Claude bots only (a skill with an option name), admins only;
 * with "all skills" the switch does not hold, so it shows greyed.
 * @returns {HTMLInputElement | null}
 */
function skillSwitch(s) {
    const b = bot(state.infoBot || '');
    if (!s.option || !b || !mayManageVault()) return null;
    const sw = /** @type {HTMLInputElement} */ (node('input', 'switch skill-switch'));
    sw.type = 'checkbox';
    sw.checked = !s.off;
    sw.setAttribute('role', 'switch');
    sw.disabled = b.allSkills === true;
    sw.title = t(b.allSkills ? 'info.skillSwitchAll' : s.off ? 'info.skillSwitchOff' : 'info.skillSwitchOn');
    sw.setAttribute('aria-label', t('info.skillSwitch', { name: s.kind === 'command' ? `/${s.name}` : s.name }));
    sw.addEventListener('click', (ev) => ev.stopPropagation());
    sw.addEventListener('change', () => send({ type: 'bot_skill', botId: b.id, name: s.option, on: sw.checked }, responsibleMachine(b) || undefined));
    return sw;
}

/**
 * Delete right on the card, without opening its page first (wish of the user, 2026-12-17): a trash icon like the
 * vault's, shown on hover where there is a mouse; it asks first like Delete on the page.
 * @param {{ tip: string, run: () => void }} remove
 */
function skillTrash(remove) {
    const b = node('button', 'round chats-close vault-trash skill-trash', '');
    b.type = 'button';
    b.title = remove.tip;
    b.setAttribute('aria-label', remove.tip);
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
    b.addEventListener('click', (ev) => { ev.stopPropagation(); remove.run(); });
    return b;
}

// ---- The searches of the blocks "Skills & commands" and "Connectors" (wish of the user, 2026-12-16): shown by their
// magnifiers, they narrow the skills and commands (also the plain line of names of an older backend) and the connectors
let skillQuery = '';
let connectorQuery = '';
let skillSearchBot = '';
/** What the blocks show, kept for searching in them: from the page's bot_info. */
const skillInfo = {
    list: /** @type {any[] | undefined} */ (undefined), names: /** @type {string[]} */ ([]),
    /** @type {{ name: string, source?: string, on?: boolean, waiting?: boolean }[] | undefined} */ connectors: undefined,
};

/** Whether every word of `query` stands in one of the texts. */
function matches(query, ...texts) {
    const hay = texts.filter(Boolean).join(' ').toLowerCase();
    return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

function renderSkills() {
    const names = skillInfo.names.filter((n) => matches(skillQuery, n));
    el.infoSkills.textContent = names.length ? names.join(' · ') : t(skillInfo.names.length ? 'knowledge.noHits' : 'info.none');
    renderSkillList(skillInfo.list);
}

/**
 * The block "Connectors" (a block of its own since 2026-12-16, wish of the user): a card each with where it comes from,
 * a tap opens what that means. A backend before 2026-12-16 sends the names only, a backend before 2026-12-10 none.
 */
function renderConnectors() {
    const all = skillInfo.connectors;
    el.infoConnectorsBlock.hidden = !all;
    if (!all) return;
    const where = (c) => (c.source ? t(`info.connector.${c.source}`) + (c.on && c.waiting ? ` · ${t('info.connectorWaiting')}` : '') : '');
    const shown = all.filter((c) => matches(connectorQuery, c.name, where(c)));
    // a search shows every hit (clamp-list.js)
    el.infoConnectorList.toggleAttribute('data-clamp-off', connectorQuery.trim() !== '');
    el.infoConnectorList.replaceChildren(...(shown.length ? shown.map((c) => infoCard('connector' + (c.on === false ? ' off' : ''), c.name, where(c), () => openDetail({
        key: `connector:${c.source || ''}:${c.name}`, title: c.name, sub: where(c),
        fill: (body) => {
            body.append(node('p', 'r-prompt', c.source ? t(`info.connectorAbout.${c.source}`) : c.name));
            // a server of the bot's folder is signed in to here; those for every folder in the setup (mcp-servers.js)
            const host = state.infoBot && responsibleMachine(state.infoBot);
            if (host && (c.source === 'folder' || c.source === 'userProject') && mayManageVault()) body.append(botMcpPart(host, state.infoBot, c.name));
        },
    }), connectorSwitch(c, all))) : [node('li', 'empty-small', t(all.length ? 'knowledge.noHits' : 'info.none'))]));
}

/**
 * On or off for this bot: a claude.ai connector (Bot.connectors, 2026-12-27), admins only. A backend before that names
 * them all in one entry without `on`: no switch.
 * @returns {HTMLInputElement | undefined}
 */
function connectorSwitch(c, all) {
    const b = bot(state.infoBot || '');
    if (c.on === undefined || !b || b.managed || !mayManageVault()) return undefined;
    const sw = /** @type {HTMLInputElement} */ (node('input', 'switch skill-switch'));
    sw.type = 'checkbox';
    sw.checked = c.on;
    sw.setAttribute('role', 'switch');
    sw.title = t(c.waiting ? 'info.connectorSwitchWaiting' : c.on ? 'info.connectorSwitchOn' : 'info.connectorSwitchOff');
    sw.setAttribute('aria-label', t('info.skillSwitch', { name: c.name }));
    sw.addEventListener('click', (ev) => ev.stopPropagation());
    sw.addEventListener('change', () => {
        c.on = sw.checked;
        send({ type: 'bot_connectors', botId: b.id, names: all.filter((x) => x.on).map((x) => x.name) }, responsibleMachine(b) || undefined);
    });
    return sw;
}

/** start.js: the search field of a block changed. */
export function searchSkills(value) {
    skillQuery = value;
    renderSkills();
}

export function searchConnectors(value) {
    connectorQuery = value;
    renderConnectors();
}

const skillKey = (s) => `skill:${s.kind || 'skill'}:${s.source}:${s.from || ''}:${s.key || s.name}`;

/** What the page of a skill or command shows: what it is for, Run (a new chat starting with it), Delete. */
function skillDetail(s) {
    // a command with its slash and the word for it in front of where it comes from (wish of the user, 2026-12-10)
    const where = s.kind === 'command' ? `${t('info.command')} · ${skillSource(s)}` : skillSource(s);
    const name = s.kind === 'command' ? `/${s.name}` : s.name;
    const shared = s.source === 'parent' || s.source === 'user';
    /** @type {import('./detail.js').Detail} */
    const d = {
        key: skillKey(s), title: name, sub: where,
        fill: (body) => body.append(node('p', 'r-prompt', s.description || t('info.skillNoDescription'))),
        ...(s.run ? { actions: [{ label: t('info.skillRunButton'), action: 'run', tip: t('info.skillRun', { name }), primary: true, run: () => runSkill(s) }] } : {}),
    };
    // not a plugin's (its plugin brings it back), admins only
    if (s.key && s.source !== 'plugin' && mayManageVault()) {
        d.remove = {
            tip: t(s.kind === 'command' ? 'info.commandDeleteTip' : 'info.skillDeleteTip') + (shared ? ' ' + t('info.skillDeleteTipShared', { where: skillSource(s) }) : ''),
            run: () => void deleteSkillOf(s, where),
        };
    }
    return d;
}

/** Runs a skill or command in a new chat of the bot: the chat opens and gets its run text as the first message. */
function runSkill(s) {
    const b = bot(state.infoBot || '');
    if (!b || !s.run || !responsibleMachine(b)) return;
    leaveInfo();
    startConversation(b);
    const p = activePane();
    if (!p || !p.chatId?.startsWith(`${b.id}~`)) return;
    p.el.text.value = s.run;
    sendMessage(p);
}

/** Asks, then has the bot's machine delete the skill's folder; its answer (bot_info) redraws the list. */
async function deleteSkillOf(s, where) {
    const botId = state.infoBot;
    if (!botId) return;
    const shared = s.source === 'parent' || s.source === 'user';
    const ok = await dangerDialog({
        title: t(s.kind === 'command' ? 'info.commandDeleteTitle' : 'info.skillDeleteTitle', { name: s.kind === 'command' ? `/${s.name}` : s.name }), items: [`${s.kind === 'command' ? '/' : ''}${s.name} (${where})`],
        notes: shared ? [t('info.skillDeleteShared')] : [], action: t('info.skillDeleteAction'),
    });
    if (!ok || state.infoBot !== botId) return;
    closeDetail();
    send({ type: 'skill_delete', botId, source: s.source, ...(s.from ? { from: s.from } : {}), key: s.key, ...(s.kind === 'command' ? { kind: 'command' } : {}) }, responsibleMachine(botId) || undefined);
}

export function fillInfo(info) {
    // Comes again after every change to the knowledge: append session and messages only once
    const first = !state.infoKnowledge;
    state.infoKnowledge = info.knowledge || [];
    renderRules(info);
    renderCareer(info.career);
    // the skills again too: after one was deleted
    skillInfo.list = info.skillList;
    showSkillAdd(info.skillOffers);
    // the connectors too: after one was switched on or off
    skillInfo.connectors = info.connectorList || info.connectors?.map((name) => ({ name }));
    renderConnectors();
    if (!first) { renderSkillList(info.skillList); return; }
    skillInfo.names = info.skills;
    renderSkills();
    el.infoFacts.append(node('dt', '', t('info.session')), node('dd', '', info.sessionId ? info.sessionId.slice(0, 8) + '…' : t('info.noSessionYet')));
    el.infoFacts.append(node('dt', '', t('info.messages')), node('dd', '', String(info.messages)));
    if (info.usage) el.infoFacts.append(node('dt', '', t('usage.thisMonth')), node('dd', '', usageText(info.usage, onPlan(state.infoBot || ''))));
    // the hint only for admins, like the usage in the settings; from this machine's month
    const b = bot(state.infoBot);
    const hint = b && info.usage && (!state.account || state.account.admin) ? botHintBlock(b, info.usage) : null;
    if (hint) {
        const dd = node('dd', 'model-hint-dd');
        dd.append(hint);
        el.infoFacts.append(node('dt', '', t('modelHint.title')), dd);
    }
}

// ================================================================ Rules

/** The templates of a new RULES.md, as the backend knows them (shared/protocol.ts RULES_BLOCKS); the first three ticked. */
/** @type {[string, boolean][]} */
const RULES_BLOCKS = [['security', true], ['privacy', true], ['outside', true], ['ai', false]];
const slashPath = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '');

/**
 * The bot's rules on its page: each RULES.md that holds for it, folded, with "Edit" where it lies in the bot's own
 * folder (the file page reaches only that); "Create rules" opens a form with the templates where a folder may get one.
 * An older backend names no rules: the block stays away.
 */
/** The bot's own instructions (Bot.tone): from the editor while it holds this bot, else from the bot. */
function toneOf(b) {
    return (state.editorBot?.id === b.id ? el.editorTone.value : b.tone || '').trim();
}

/** The card of the bot's own instructions: its first line, or that there are none. */
const toneSub = (b) => toneOf(b).split('\n').find((x) => x.trim()) || t('info.instructionsNone');

/**
 * The page of the bot's own instructions: a field that writes into the editor's (it saves by itself, editorChanged), with
 * what the field is for. Only while the editor holds this bot (a bot of an admin's setup does not open it): else read only.
 */
function toneDetail(b) {
    /** @type {import('./detail.js').Detail} */
    return {
        key: `tone:${b.id}`, title: t('info.instructionsOwn'), sub: t('info.instructionsOwnSub'),
        fill: (body) => {
            const area = /** @type {HTMLTextAreaElement} */ (node('textarea', 'tone-text'));
            area.rows = 8;
            area.value = toneOf(b);
            area.placeholder = t('editor.tonePlaceholder');
            area.setAttribute('aria-label', t('info.instructionsOwn'));
            const editable = state.editorBot?.id === b.id;
            area.readOnly = !editable;
            const pass = (type) => {
                if (state.editorBot?.id !== b.id) return;
                el.editorTone.value = area.value;
                el.editorTone.dispatchEvent(new Event(type, { bubbles: true }));
                // the check belongs here, not at the hidden field of the editor
                autoField = area;
                const sub = el.infoRules.querySelector('.tone-card .r-text span');
                if (sub) sub.textContent = toneSub(b);
            };
            const count = node('p', 'hint tone-count');
            const showCount = () => { count.textContent = t('info.instructionsLength', { count: area.value.trim().length.toLocaleString(locale()) }); };
            showCount();
            area.addEventListener('input', () => { pass('input'); showCount(); });
            area.addEventListener('change', () => pass('change'));
            body.append(area, count, node('p', 'hint', t('editor.toneHint')));
        },
    };
}

function renderRules(info) {
    const b = bot(state.infoBot);
    el.infoRulesBlock.hidden = !b;
    if (!b) return;
    const box = el.infoRules;
    box.replaceChildren();
    const own = slashPath(b.folder).toLowerCase();
    // a card per file like routines and skills (wish of the user, 2026-12-14): the folder, below it whose it is; a tap
    // shows the text, with "Edit" where it lies in the bot's own folder. First the bot's own instructions (Bot.tone):
    // the block is all the bot is told how to work, its own and the folder's (wish of the user, 2026-12-14)
    const files = node('ul', 'routines rules-files');
    // (its open page is not drawn again: that would take the cursor out of the field)
    files.append(infoCard('tone-card', t('info.instructionsOwn'), toneSub(b), () => openDetail(toneDetail(b))));
    box.append(files);
    if (!info.rules) return;
    for (const r of info.rules) {
        const mine = slashPath(r.path).toLowerCase() === `${own}/rules.md`;
        const folder = slashPath(r.path).replace(/\/RULES\.md$/i, '');
        const sub = (mine ? t('info.rulesMine') : t('info.rulesAbove')) + (r.cut ? ` ${t('info.rulesCut')}` : '');
        /** @type {import('./detail.js').Detail} */
        const d = {
            key: `rules:${r.path}`, title: folder, sub,
            fill: (body) => {
                body.append(node('pre', 'rules-text', r.text));
                if (!mine) { body.append(node('p', 'hint', t('info.rulesNotHere'))); return; }
                const actions = node('div', 'r-actions');
                const edit = node('button', 'btn small', t('info.rulesEdit'));
                edit.type = 'button';
                edit.addEventListener('click', () => { closeDetail(); openFileOf(b.id, 'RULES.md'); });
                actions.append(edit);
                body.append(actions);
            },
        };
        files.append(infoCard('rules-file', folder, sub, () => openDetail(d)));
        refreshDetail(d.key, d);
    }
    if (!info.rules.length) box.append(node('p', 'hint', t('info.noRules')));
    // what the heads enforce (rules-hard.ts), in a few lines; Codex runs harmless read commands without asking anyone
    const hard = info.rulesHard;
    if (hard) {
        const dl = node('dl', 'facts rules-hard');
        const row = (label, values) => { if (values.length) dl.append(node('dt', '', label), node('dd', '', values.join(' · '))); };
        row(t('info.rulesDeny'), hard.denyPaths);
        row(t('info.rulesAsk'), hard.alwaysAsk);
        if (hard.allowedHosts) row(t('info.rulesHosts'), hard.allowedHosts.length ? hard.allowedHosts : [t('info.rulesNoHost')]);
        box.append(dl);
        if (engineOfModel(b.model || '') === 'codex' && hard.denyPaths.length) box.append(node('p', 'hint', t('info.rulesCodex')));
    }
    // above its own folder only an admin may write (rules.ts createRules); the device's account says whether that is us
    const admin = !state.account || state.account.admin;
    const places = (info.rulesPlaces || []).filter((p) => admin || slashPath(p).toLowerCase() === own);
    if (!places.length) return;
    const form = node('form', 'rules-form');
    form.hidden = true;
    const open = node('button', 'btn', t('info.rulesCreate'));
    open.type = 'button';
    open.addEventListener('click', () => { form.hidden = false; open.hidden = true; });
    const where = /** @type {HTMLSelectElement} */ (node('select', ''));
    for (const p of places) {
        const o = node('option', '', slashPath(p).toLowerCase() === own ? t('info.rulesHere', { path: p }) : p);
        o.value = p;
        where.append(o);
    }
    const whereLabel = node('label', '');
    whereLabel.append(node('span', '', t('info.rulesWhere')), where);
    form.append(whereLabel, node('p', 'hint explain', t('info.rulesTemplates')));
    for (const [key, on] of RULES_BLOCKS) {
        const label = node('label', 'check');
        const input = /** @type {HTMLInputElement} */ (node('input', ''));
        input.type = 'checkbox';
        input.name = 'block';
        input.value = key;
        input.checked = on;
        label.append(input, ' ',node('span', '', t(`info.rulesBlock.${key}`)));
        form.append(label);
    }
    const error = node('p', 'error rules-error');
    error.hidden = true;
    const actions = node('div', 'actions');
    const cancel = node('button', 'btn', t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => { form.hidden = true; open.hidden = false; error.hidden = true; });
    const submit = node('button', 'primary', t('editor.create'));
    submit.type = 'submit';
    actions.append(cancel, submit);
    form.append(error, actions);
    form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const blocks = [...form.querySelectorAll('input[name=block]:checked')].map((x) => /** @type {HTMLInputElement} */ (x).value);
        if (!blocks.length) {
            error.textContent = t('info.rulesNoBlock');
            error.hidden = false;
            return;
        }
        error.hidden = true;
        submit.disabled = true;
        send({ type: 'rules_create', botId: b.id, folder: where.value, blocks }, responsibleMachine(b) || undefined);
    });
    box.append(open, form);
}

/** The backend refused to create the rules: the reason under the form, which stays open. */
export function rulesError(text) {
    const error = /** @type {HTMLElement | null} */ (el.infoRules.querySelector('.rules-error'));
    const submit = /** @type {HTMLButtonElement | null} */ (el.infoRules.querySelector('.rules-form button[type=submit]'));
    if (!error || el.infoRulesBlock.hidden) { void alertDialog(text); return; }
    if (submit) submit.disabled = false;
    error.textContent = text;
    error.hidden = false;
}

// ================================================================ Routines

const WEEKDAYS = ['routine.day.sun', 'routine.day.mon', 'routine.day.tue', 'routine.day.wed', 'routine.day.thu', 'routine.day.fri', 'routine.day.sat'];

/** The weekday field in words; '' for every day, null for what has no short form. */
function cronDays(field) {
    if (field === '*') return '';
    if (field === '1-5') return t('routine.days.weekdays');
    if (field === '0,6' || field === '6,0' || field === '6,7' || field === '6-7') return t('routine.days.weekends');
    const day = (d) => t(WEEKDAYS[Number(d) % 7]);
    const parts = field.split(',').map((p) => {
        const m = /^([0-7])(?:-([0-7]))?$/.exec(p);
        if (!m) return null;
        return m[2] ? `${day(m[1])}–${day(m[2])}` : day(m[1]);
    });
    return parts.includes(null) ? null : parts.join(', ');
}

/**
 * A cron expression in words ("weekdays 8:00", "every 2 hours"), in the forms the editor and bots write; anything
 * else stays the expression itself.
 */
export function cronText(cron) {
    const f = cron.trim().split(/\s+/);
    if (f.length !== 5 || f[3] !== '*') return cron;
    const [min, hour, dom, , dow] = f;
    const days = cronDays(dow);
    if (days === null || (dom !== '*' && dow !== '*')) return cron;
    const num = /^\d+$/;
    // fixed times: one or a few hours at one minute
    if (num.test(min) && /^\d+(,\d+)*$/.test(hour)) {
        const time = hour.split(',').map((h) => `${Number(h)}:${min.padStart(2, '0')}`).join(', ');
        if (num.test(dom)) return t('routine.monthly', { day: Number(dom), time });
        if (dom !== '*') return cron;
        return `${days || t('routine.days.daily')} ${time}`;
    }
    if (dom !== '*') return cron;
    let every = '';
    const hourStep = /^(\*|(\d+)-(\d+))(?:\/(\d+))?$/.exec(hour);
    const minStep = /^\*\/(\d+)$/.exec(min);
    if (num.test(min) && hourStep) {
        const n = Number(hourStep[4] || 1);
        every = n === 1 && Number(min) ? t('routine.hourlyAt', { minute: min.padStart(2, '0') }) : tn('routine.everyHours', n);
    } else if ((min === '*' || minStep) && hourStep && !hourStep[4]) {
        every = tn('routine.everyMinutes', minStep ? Number(minStep[1]) : 1);
    } else {
        return cron;
    }
    if (hourStep[2] !== undefined) every += ' ' + t('routine.hoursRange', { from: Number(hourStep[2]), to: Number(hourStep[3]) });
    return days ? `${days}, ${every}` : every;
}

/** Date and time of a run or the next one: today only the time, otherwise with weekday and date. */
export function runTime(iso) {
    const d = new Date(iso);
    if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleString(locale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export const RUN_STATUS = { ok: 'routine.status.ok', error: 'routine.status.error', running: 'routine.status.running', skipped: 'routine.status.skipped', missed: 'routine.status.missed' };

/** The line below a routine's name: when in words, its state, the last run. */
function routineWhen(r) {
    const status = r.lastStatus === 'error' ? ' ✗' : r.lastStatus === 'running' ? ' …' : r.lastStatus === 'skipped' ? ' –' : ' ✓';
    const when = [r.cron ? cronText(r.cron) : r.trigger ? triggerText(r.trigger) : t('routine.onlyHook')];
    if (r.trigger && r.cron) when.push(triggerText(r.trigger));
    if (r.hook && (r.cron || r.trigger)) when.push(t('routine.withHook'));
    if (r.pending) when.push(t(r.declined ? 'routine.declined' : 'routine.pending'));
    else if (!r.enabled) when.push(t('routine.paused'));
    else if (r.nextRun) when.push(t('routine.next', { time: runTime(r.nextRun) }));
    if (r.lastRun) when.push(t('routine.lastRun', { time: clockTime(r.lastRun) }) + status);
    return when.join(' · ');
}

/**
 * A card of the bot's page (wish of the user, 2026-12-14, the same for routines, skills, rules and knowledge): the
 * name, a line below it, a tap opens its page (detail.js). `extra` goes at the right, beside the text (a switch).
 * @param {string} cls @param {string} title @param {string} sub @param {() => void} open @param {HTMLElement} [extra]
 */
export function infoCard(cls, title, sub, open, extra) {
    const li = node('li', `card ${cls}`.trim());
    const head = node('div', 'r-head');
    const text = node('button', 'r-text');
    text.type = 'button';
    text.title = sub ? `${title}\n${sub}` : title;
    text.append(node('strong', '', title));
    if (sub) text.append(node('span', '', sub));
    text.addEventListener('click', open);
    head.append(text);
    if (extra) head.append(extra);
    li.append(head);
    return li;
}

/**
 * The bot's routines on its page: a card each with name, when in words, next run and a switch active/paused; a tap on
 * the card opens its page with the instruction, the actions, the last runs and Delete.
 */
// ---- Order and search of the block "Routines" (wish of the user, 2026-12-17), like the knowledge's: the order kept on
// this device, the search shown by the magnifier and not kept
const ROUTINE_SORTS = ['next', 'last', 'name'];
let routineQuery = '';
let routineSearchBot = '';

/** The order chosen for the routines, kept on this device; "next run" by default. */
function routineSort() {
    const v = storage.get(ROUTINE_SORT_KEY) || '';
    return ROUTINE_SORTS.includes(v) ? v : 'next';
}

/**
 * The routines in the order chosen: by the next run (one without one, paused or waiting, after them), by the last run
 * (the latest first, never run last) or by name. One waiting for approval always comes first: it is the thing to do.
 * @param {any[]} list @param {string} sort
 */
export function routineOrder(list, sort) {
    const by = {
        next: (a, b) => (a.nextRun && b.nextRun ? a.nextRun.localeCompare(b.nextRun) : a.nextRun ? -1 : b.nextRun ? 1 : a.name.localeCompare(b.name)),
        last: (a, b) => (b.lastRun || '').localeCompare(a.lastRun || '') || a.name.localeCompare(b.name),
        name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    }[sort] || (() => 0);
    return [...list].sort((a, b) => Number(!!b.pending) - Number(!!a.pending) || by(a, b));
}

/** The search field of the block: narrows the routines by name, instruction and schedule. @param {string} value */
export function searchRoutines(value) {
    routineQuery = value;
    renderRoutines();
}

/** @param {string} value */
export function sortRoutines(value) {
    storage.set(ROUTINE_SORT_KEY, ROUTINE_SORTS.includes(value) ? value : 'next');
    renderRoutines();
}

export function renderRoutines() {
    el.infoRoutines.innerHTML = '';
    // another bot's page starts without a search in its routines
    if (routineSearchBot !== state.infoBot) {
        routineSearchBot = state.infoBot || '';
        routineQuery = '';
        el.routineSearch.value = '';
        el.routineSearchBox.hidden = true;
        el.routineSearchButton.setAttribute('aria-pressed', 'false');
    }
    const all = state.routines.filter((r) => r.botId === state.infoBot);
    // the order and the magnifier in the block's head (wish of the user, 2026-12-17), from two routines on
    el.routineTools.hidden = all.length < 2;
    const sort = routineSort();
    el.routineSort.value = sort;
    const list = routineOrder(all.filter((r) => matches(routineQuery, r.name, r.prompt, routineWhen(r))), sort);
    // a search shows every hit, the long list folds again after it
    el.infoRoutines.toggleAttribute('data-clamp-off', routineQuery.trim() !== '');
    if (all.length === 0) el.infoRoutines.appendChild(node('li', 'empty-small', t('routine.none')));
    else if (list.length === 0) el.infoRoutines.appendChild(node('li', 'empty-small', t('routine.noHits')));
    for (const r of list) {
        const active = /** @type {HTMLInputElement} */ (node('input', 'switch'));
        active.type = 'checkbox';
        active.checked = r.enabled;
        active.setAttribute('role', 'switch');
        active.title = t(r.enabled ? 'routine.activeOn' : 'routine.activeOff');
        active.setAttribute('aria-label', t('routine.activeSwitch', { name: r.name }));
        active.addEventListener('change', () => send({
            type: 'routine_save',
            routine: { id: r.id, botId: r.botId, name: r.name, cron: r.cron, prompt: r.prompt, enabled: active.checked, wake: !!r.wake },
        }));
        // one waiting for approval stands out and never folds away: the approval is the thing to do with it
        const li = infoCard('routine' + (r.enabled && !r.pending ? '' : ' off') + (r.pending ? ' pending' : ''), r.name, routineWhen(r), () => openDetail(routineDetail(r)), active);
        li.dataset.id = r.id;
        el.infoRoutines.appendChild(li);
    }
    // its page shows the routine as the list has it now, or closes when it is gone
    for (const r of state.routines) refreshDetail(`routine:${r.id}`, r.botId === state.infoBot ? routineDetail(r) : null);
}

/** What the page of a routine shows. @returns {import('./detail.js').Detail} */
function routineDetail(r) {
    return {
        key: `routine:${r.id}`, title: r.name, sub: routineWhen(r),
        fill: (body) => body.append(routineDetails(r)),
        // Run now, or Approve while it waits, in the bar at the bottom like a skill's Run (wish of the user, 2026-12-22)
        actions: [r.pending
            ? { label: t('routine.approve'), action: 'approve', primary: true, run: () => send({ type: 'routine_approve', id: r.id }) }
            : { label: t('routine.runNow'), action: 'run', primary: true, run: () => send({ type: 'routine_run', id: r.id }) }],
        remove: {
            tip: t('routine.deleteTip'),
            run: async () => {
                if (!(await confirmDialog(t('routine.deleteConfirm', { name: r.name })))) return;
                send({ type: 'routine_delete', id: r.id });
                closeDetail();
            },
        },
    };
}

/** "after the Claude limit is reset" and the like, for the routine's row. */
export const triggerText = (tr) => t(`routine.trigger.${tr.engine}${tr.event === 'reset' ? 'Reset' : 'Limit'}`);

/** The chat a routine reports in besides the main chat: the chosen one, else its own once a run made it; '' = none yet. */
function routineChatOf(r) {
    if (!r?.ownChat) return '';
    if (r.chat && conversation(r.chat)) return r.chat;
    const own = (bot(r.botId)?.conversations || []).find((c) => c.routine === r.id);
    return own ? `${r.botId}~${own.id}` : '';
}

function openRoutineChat(chatId) {
    leaveInfo();
    openChat(chatId);
}

/** What an opened routine shows: instruction, actions, the last runs. */
function routineDetails(r) {
    const body = node('div', 'r-body');
    if (r.prompt) body.append(node('div', 'r-label', t(r.commandOnly ? 'routine.promptOnFailure' : 'routine.instruction')), node('p', 'r-prompt', r.prompt));
    if (r.check) body.append(node('div', 'r-label', t(r.commandOnly ? 'routine.commandOnlyLabel' : 'routine.check')), node('p', 'r-prompt r-check', r.check));
    if (r.check && r.checkVault) body.append(node('p', 'hint', t('routine.vaultOnly', { names: r.checkVault.join(', ') || t('routine.vaultNone') })));
    if (r.resultUrl) body.append(node('div', 'r-label', t('routine.resultUrl')), node('p', 'r-prompt r-check', r.resultUrl));
    if (r.wake) body.append(node('p', 'hint', t('routine.wakesMachine')));
    if (r.catchUp) body.append(node('p', 'hint', t('routine.catchUpOn')));
    if (r.retry) body.append(node('p', 'hint', t('routine.retryOn')));
    if (r.ownChat) {
        const chatId = routineChatOf(r);
        const line = node('p', 'hint', chatId ? `${t('routine.reportsIn')} ` : t('routine.ownChatOn'));
        if (chatId) {
            const go = node('button', 'link', conversationTitle(chatId));
            go.type = 'button';
            go.dataset.action = 'routine-chat';
            go.addEventListener('click', () => openRoutineChat(chatId));
            line.append(go);
        }
        body.append(line);
    }
    if (r.model && r.keepModel) body.append(node('p', 'hint', t('routine.keepModelOn')));
    if (r.hook) body.append(node('div', 'r-label', t('routine.hookTitle')), ...hookAddress(r));
    const actions = node('div', 'r-actions');
    const button = (text, run) => {
        const k = node('button', 'btn small', text);
        k.type = 'button';
        k.addEventListener('click', run);
        actions.append(k);
        return k;
    };
    if (r.pending) body.insertBefore(node('p', 'hint r-pending', t(r.pending === 'check' ? 'routine.pendingCheck' : 'routine.pendingNew')), body.firstChild);
    button(t('routine.edit'), () => openRoutineEditor(r)).dataset.action = 'edit';
    button(t('routine.editInChat'), () => editRoutineInChat(r)).dataset.action = 'chat';
    body.append(actions);
    const b = bot(r.botId);
    const hint = b ? routineHintBlock(r, b) : null;
    if (hint) body.append(hint);
    body.append(node('div', 'r-label', t('routine.history')));
    const runs = r.runs || [];
    if (!runs.length) {
        body.append(node('p', 'hint', t('routine.noRuns')));
        return body;
    }
    const ul = node('ul', 'r-runs');
    for (const x of runs) {
        const li = node('li', 'r-run st-' + x.status);
        const took = x.end && x.status !== 'missed' ? duration(new Date(x.end).getTime() - new Date(x.start).getTime()) : '';
        li.append(node('span', 'r-when', runTime(x.start)), node('span', 'r-took', took), node('span', 'r-status', t(x.quiet ? 'routine.status.quiet' : RUN_STATUS[x.status] || x.status)));
        if (x.via === 'hook') li.append(node('span', 'r-via', t('routine.viaHook')));
        if (x.dueAt) li.append(node('span', 'r-via', t('routine.madeUpFor', { time: runTime(x.dueAt) })));
        if (x.retry) li.append(node('span', 'r-via', t('routine.secondTry')));
        if (x.entryId) {
            const go = node('button', 'link', t('routine.toAnswer'));
            go.type = 'button';
            go.addEventListener('click', () => {
                leaveInfo();
                openChat(x.chatId || r.botId, x.entryId);
            });
            li.append(go);
        }
        const cost = runCost(x, r.botId);
        if (cost) li.append(node('div', 'r-cost', cost));
        if (x.error) li.append(node('div', 'r-error', x.error));
        if (x.note) li.append(node('div', 'r-cost', x.note));
        if (x.missed) li.append(node('div', 'r-cost', t('routine.missedMany', { n: x.missed })));
        if (x.resultError) li.append(node('div', 'r-error', t('routine.resultFailed', { error: x.resultError })));
        ul.append(li);
    }
    body.append(ul);
    return body;
}

/** "Sonnet · 12.3k in / 1.2k out · US$ 0.04": the run's model and what it cost, as far as the engine reported it. */
function runCost(x, botId) {
    const parts = [];
    if (x.model) parts.push(modelDisplay(x.model, modelsOfChat(botId)));
    const u = x.usage || {};
    if (u.inputTokens || u.outputTokens) parts.push(tokensText(u));
    if (typeof x.quotaPct === 'number') parts.push(t('result.quota', { pct: pctText(x.quotaPct), engine: x.plan === 'codex' ? 'Codex' : 'Claude' }));
    else if (u.costUsd && !x.subscription) parts.push(t('result.cost', { cost: u.costUsd.toFixed(2) }));
    return parts.length > 1 ? parts.join(' · ') : '';
}

/** "Edit in chat": the composer of the bot's chat gets the start of the request, the bot changes it (set_routine). */
function editRoutineInChat(r) {
    const chatId = state.infoChat || r.botId;
    leaveInfo();
    openChat(chatId);
    const p = paneFor(chatId);
    if (!p) return;
    const text = p.el.text;
    const start = t('routine.editInChatText', { name: r.name });
    // a draft stays; the request starts on a line of its own after it
    text.value = text.value.trim() ? `${text.value.trimEnd()}\n${start}` : start;
    text.dispatchEvent(new Event('input', { bubbles: true }));
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
}

// ================================================================ Routine editor

/** The bot a routine in the editor belongs to: its own, a template's, else the bot whose page is open. */
let routineBot = '';

/**
 * Opens the routine editor: `r` to change one, none for a new one; `hook`: a new routine started only by its webhook
 * (the page's "Add webhook"). `template` fills a new one in advance (the
 * weekly token report of the usage overview), for the bot it names.
 * @param {import('../../shared/protocol').Routine | null} r
 * @param {{ botId: string, name: string, cron: string, prompt: string, check?: string, fresh?: boolean, model?: string } | null} [template]
 */
export function openRoutineEditor(r, hook = false, template = null) {
    state.routineEdit = r || null;
    routineBot = r ? r.botId : template ? template.botId : state.infoBot;
    el.rTitle.textContent = r ? t('routine.editTitle') : t(hook ? 'routine.newHookTitle' : 'routine.newTitle');
    el.rName.value = r ? r.name : template ? template.name : '';
    el.rPrompt.value = r ? r.prompt : template ? template.prompt : '';
    el.rEnabled.checked = r ? r.enabled : true;
    el.rWake.checked = !!(r && r.wake);
    el.rCheck.value = (r && r.check) || template?.check || '';
    routineVault = new Set(r?.checkVault || []);
    routineVaultAsked = false;
    el.rVault.value = r?.checkVault ? 'some' : 'all';
    el.rNotify.checked = !!r?.notifySkipped;
    el.rCatchUp.checked = !!r?.catchUp;
    el.rRetry.checked = !!r?.retry;
    fillRoutineChats(r);
    el.rModelBack.checked = !r?.keepModel;
    el.rCommandOnly.checked = !!r?.commandOnly;
    el.rResultUrl.value = r?.resultUrl || '';
    el.rTrigger.value = r && r.trigger ? `${r.trigger.engine}-${r.trigger.event}` : '';
    el.rHook.checked = r ? !!r.hook : hook;
    el.rHookPayload.checked = !!(r && r.hook && r.hook.payload);
    el.rHookSigned.checked = !!(r && r.hook && r.hook.signed);
    fillRoutineModels(r, template?.model);
    el.rDelete.hidden = !r;
    el.rError.hidden = true;
    const cron = r ? r.cron : template ? template.cron : hook ? '' : '30 7 * * 1-5';
    const m = /^(\d+) (\d+) \* \* (\*|1-5|[0-6])$/.exec(cron);
    if (m) {
        el.rKind.value = m[3] === '*' ? 'daily' : m[3] === '1-5' ? 'weekdays' : 'weekly';
        el.rTime.value = `${m[2].padStart(2, '0')}:${m[1].padStart(2, '0')}`;
        if (/^[0-6]$/.test(m[3])) el.rDay.value = m[3];
    } else if (cron === '0 * * * *') {
        el.rKind.value = 'hourly';
    } else if (!cron) {
        el.rKind.value = 'none';
    } else {
        el.rKind.value = 'cron';
    }
    el.rCron.value = cron;
    routineFields();
    el.rEditor.hidden = false;
    renderRoutineVault();
    autosaved.routine?.reset();
    focusFirst(el.rName);
}

/** The credentials ticked for the check of the routine in the editor, and whether its folder's .env was asked for. */
let routineVault = /** @type {Set<string>} */ (new Set());
let routineVaultAsked = false;

/** The bot's credentials to tick, once "Only chosen ones" is set; a chosen name that no longer exists stays to untick. */
export function renderRoutineVault() {
    const b = bot(routineBot);
    el.rVaultList.hidden = el.rVaultField.hidden || el.rVault.value !== 'some' || !b;
    if (el.rEditor.hidden || el.rVaultList.hidden) return;
    if (!routineVaultAsked) {
        routineVaultAsked = true;
        askFolderVars(b);
    }
    const names = [...new Set([...credentialsOf(b), ...routineVault])].sort();
    const legend = el.rVaultList.querySelector('legend');
    el.rVaultList.replaceChildren(legend, ...names.map((name) => {
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = name;
        cb.checked = routineVault.has(name);
        cb.addEventListener('change', () => { if (cb.checked) routineVault.add(name); else routineVault.delete(name); });
        l.append(cb, document.createTextNode(` ${name}`));
        return l;
    }));
    if (!names.length) el.rVaultList.append(node('p', 'hint', t('routine.vaultEmpty')));
}

/** The choice as routine_save takes it: null = all, undefined = not to be seen here and left as it is. */
export const routineVaultChoice = () => (el.rVaultField.hidden ? undefined : el.rVault.value === 'some' ? [...routineVault].sort() : null);

/**
 * Where the runs report: 'main', 'own' (with the chat's name once it exists) or one of the bot's further chats. Chats that
 * are there for something else are left out, as in the backend (takesRoutine).
 */
function fillRoutineChats(r) {
    const b = bot(routineBot);
    const own = (b?.conversations || []).find((c) => r && c.routine === r.id);
    const chosen = r?.ownChat && r.chat && conversation(r.chat) ? r.chat : '';
    const option = (value, text) => {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', text));
        o.value = value;
        return o;
    };
    const others = (b?.conversations || []).map((c) => ({ c, id: `${b.id}~${c.id}` }))
        .filter(({ c, id }) => id === chosen || !(c.archived || c.talk || c.assistant || c.tasks || c.task || c.review || c.job || c.routine));
    const group = document.createElement('optgroup');
    group.label = t('routine.chatExisting');
    group.append(...others.map(({ id }) => option(id, conversationTitle(id))));
    el.rChat.replaceChildren(option('main', t('routine.chatMain')),
        option('own', own ? t('routine.chatOwnNamed', { chat: conversationTitle(`${b.id}~${own.id}`) }) : t('routine.chatOwn')), ...(others.length ? [group] : []));
    el.rChat.value = !r?.ownChat ? 'main' : chosen || 'own';
}

/** The link under the choice that opens the chosen chat; none for the main chat or one the first run has yet to make. */
function renderRoutineChatLink() {
    const v = el.rChat.value;
    const chatId = v === 'main' ? '' : routineChatOf({ id: state.routineEdit?.id, botId: routineBot, ownChat: true, chat: v === 'own' ? '' : v });
    el.rChatOpen.hidden = !chatId;
    el.rChatOpen.textContent = chatId ? t('routine.chatOpen', { chat: conversationTitle(chatId) }) : '';
    el.rChatOpen.onclick = () => {
        closeDialog(el.rEditor);
        openRoutineChat(chatId);
    };
}

/** The models of the bot's engine, "as the bot" first; a routine's model the machine does not list stays choosable. */
function fillRoutineModels(r, preset = '') {
    const botId = routineBot;
    const own = (r && r.model) || preset || '';
    const options = [['', t('routine.modelBot', { model: modelDisplay(modelOf(botId), modelsOfChat(botId), true) })],
        ...routineModels(botId, own).map((m) => [m.value, m.locked ? t('model.lockedOption', { name: m.text }) : m.text, m.locked ? 'locked' : ''])];
    el.rModel.replaceChildren(...options.map(([value, text, locked]) => {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', text));
        o.value = value;
        o.disabled = Boolean(locked);
        return o;
    }));
    el.rModel.value = options.some(([value]) => value === own) ? own : '';
}

export function routineFields() {
    const kind = el.rKind.value;
    // the built-in check of the weekly token report needs no command in the folder (usage-report.ts)
    const builtIn = el.rCheck.value.trim() === USAGE_WEEK_CHECK;
    const checkHint = el.rCheck.parentElement?.querySelector('small');
    if (checkHint) checkHint.textContent = t(builtIn ? 'routine.checkUsageWeek' : 'routine.checkHint');
    el.rModelBackField.hidden = !el.rModel.value;
    renderRoutineChatLink();
    // the note and "only the command" only matter with a check
    const checkOn = !!el.rCheck.value.trim();
    el.rNotifyField.hidden = !checkOn;
    el.rVaultField.hidden = !checkOn || builtIn || !mayManageVault();
    renderRoutineVault();
    el.rCommandField.hidden = !checkOn;
    const commandOnly = checkOn && el.rCommandOnly.checked;
    // only the command: the instruction is what the bot does when it fails, and may stay empty
    el.rPrompt.required = !commandOnly;
    const promptLabel = el.rPrompt.parentElement?.querySelector('span');
    if (promptLabel) promptLabel.textContent = t(commandOnly ? 'routine.promptOnFailure' : 'routine.prompt');
    el.rPrompt.placeholder = t(commandOnly ? 'routine.promptOnFailurePlaceholder' : 'routine.promptPlaceholder');
    const checkLabel = el.rCheck.parentElement?.querySelector('span');
    if (checkLabel) checkLabel.textContent = t(commandOnly ? 'routine.commandOnlyLabel' : 'routine.check');
    const notifyLabel = el.rNotifyField.querySelector('span');
    if (notifyLabel) notifyLabel.textContent = t(commandOnly ? 'routine.notifyDone' : 'routine.notifySkipped');
    el.rTimeField.hidden = kind === 'hourly' || kind === 'cron' || kind === 'none';
    el.rDayField.hidden = kind !== 'weekly';
    el.rCronField.hidden = kind !== 'cron';
    el.rHookBox.hidden = !el.rHook.checked;
    el.rHookSignedField.hidden = !el.rHookPayload.checked;
    renderHookAddress();
}

/**
 * The routine as the editor holds it, for routine_save; a string (the reason) when it is not complete or its schedule
 * not valid. `renew`: a new webhook address and key.
 */
export function routineFromForm(renew = false) {
    const cron = routineCron();
    if (!cron && !el.rHook.checked && !el.rTrigger.value) return t('routine.scheduleOrHook');
    if (cron && cron.split(/\s+/).length !== 5) return t('routine.cronFields');
    const commandOnly = el.rCommandOnly.checked && !!el.rCheck.value.trim();
    if (!el.rName.value.trim() || (!el.rPrompt.value.trim() && !commandOnly)) return '';
    const resultUrl = el.rResultUrl.value.trim();
    if (resultUrl && !/^https?:\/\/[^/\s]/i.test(resultUrl)) return t('routine.resultUrlInvalid');
    const payload = el.rHookPayload.checked;
    return {
        id: state.routineEdit ? state.routineEdit.id : '', botId: routineBot, name: el.rName.value.trim(), cron, prompt: el.rPrompt.value.trim(),
        enabled: el.rEnabled.checked, wake: el.rWake.checked, model: el.rModel.value, check: el.rCheck.value.trim(), notifySkipped: el.rNotify.checked,
        commandOnly, resultUrl, catchUp: el.rCatchUp.checked, retry: el.rRetry.checked, ownChat: el.rChat.value !== 'main', chat: ['main', 'own'].includes(el.rChat.value) ? '' : el.rChat.value, keepModel: !el.rModelBack.checked,
        ...(routineVaultChoice() !== undefined ? { checkVault: routineVaultChoice() } : {}),
        hook: el.rHook.checked ? { payload, signed: payload && el.rHookSigned.checked, ...(renew ? { renew: true } : {}) } : null,
        trigger: el.rTrigger.value ? { engine: el.rTrigger.value.split('-')[0], event: el.rTrigger.value.split('-')[1] } : null,
    };
}

/** The routine's list came again: the editor shows the webhook's current address (a new one after "renew"). */
export function refreshRoutineEditor() {
    if (el.rEditor.hidden || !state.routineEdit) return;
    const fresh = state.routines.find((r) => r.id === state.routineEdit.id);
    if (!fresh) return;
    state.routineEdit = fresh;
    renderHookAddress();
}

/** A read-only field with its copy button (also the settings' webhook for pushes). */
export function copyRow(value, label) {
    const field = /** @type {HTMLInputElement} */ (node('input'));
    field.type = 'text';
    field.readOnly = true;
    field.spellcheck = false;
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
}

/** Address of a routine's webhook to copy, the key with content, and a warning when it only works on this computer. */
function hookAddress(r) {
    if (!r.hook || !r.hookUrl) return [node('p', 'hint', t('routine.hookAfterSave'))];
    const out = [copyRow(r.hookUrl, 'routine.copyUrl')];
    let local = false;
    try { local = /^(localhost|127\.|\[::1\])/.test(new URL(r.hookUrl).hostname); } catch { /* no address */ }
    if (local) out.push(node('p', 'hint warn', t('routine.hookLocal')));
    if (r.hook.payload) out.push(node('div', 'r-label', t('routine.hookSecret')), copyRow(r.hook.secret, 'routine.copySecret'));
    if (mayManageVault()) {
        const keep = node('button', 'btn small', t('routine.hookVault'));
        keep.type = 'button';
        keep.dataset.action = 'hook-vault';
        keep.addEventListener('click', () => openHookVault(r));
        out.push(keep);
    }
    out.push(node('p', 'hint', t(r.hook.payload ? 'routine.hookHowContent' : 'routine.hookHowBell')));
    return out;
}

/** The webhook part of the editor: the address once the routine has one, and "new address". */
function renderHookAddress() {
    const r = state.routineEdit;
    const saved = r && r.hook && r.hookUrl && el.rHook.checked;
    const parts = saved ? hookAddress({ ...r, hook: { ...r.hook, payload: el.rHookPayload.checked && r.hook.payload } }) : [node('p', 'hint', t('routine.hookAfterSave'))];
    if (saved) {
        const renew = node('button', 'btn small', t('routine.hookRenew'));
        renew.type = 'button';
        renew.dataset.action = 'renew';
        renew.addEventListener('click', async () => {
            if (!await confirmDialog(t('routine.hookRenewConfirm'))) return;
            const routine = routineFromForm(true);
            if (typeof routine === 'object') send({ type: 'routine_save', routine });
        });
        parts.push(renew);
    }
    el.rHookAddress.replaceChildren(...parts);
}

export function routineCron() {
    const [h, m] = (el.rTime.value || '07:30').split(':').map(Number);
    switch (el.rKind.value) {
        case 'daily': return `${m} ${h} * * *`;
        case 'weekdays': return `${m} ${h} * * 1-5`;
        case 'weekly': return `${m} ${h} * * ${el.rDay.value}`;
        case 'hourly': return '0 * * * *';
        case 'none': return '';
        default: return el.rCron.value.trim();
    }
}

// ================================================================ The bot's voice

/** The bot's own voice per provider while the editor is open; saved with the bot. */
let editorVoices = {};

/** The bot the editor shows, as far as the voice needs it: its machine (also a new one's) and name. */
function editedBot() {
    const b = state.editorBot;
    return { ...b, machine: el.editorMachine.value || (b && b.machine) || '', name: el.editorName.value.trim() };
}

/**
 * The voices of the provider that reads for this bot right now, with "as the kind above" first. Without a voice of
 * the backend (no key, no machine that reads aloud) only a hint: the device reads and has nothing to choose.
 */
export function renderVoiceChoice() {
    stopPreview();
    renderTalkVoice();
    const where = backendVoice(editedBot());
    el.editorVoiceChoice.hidden = !where;
    el.editorVoiceHint.hidden = Boolean(where);
    el.editorVoiceHint.textContent = where ? '' : t('editor.voiceDeviceOnly');
    if (!where) return;
    el.editorVoiceWhere.textContent = t(`editor.voiceWhere.${where.provider}`, { machine: upper(where.machine) });
    const language = (state.settings && state.settings.language) || 'en';
    const options = [['', voiceDefault()]];
    for (const v of VOICE_CATALOG[where.provider]) {
        if (v.lang && v.lang !== language) continue;
        const name = v.name || (where.provider === 'local' ? v.id.split('-')[1].replace(/_/g, ' ') : v.id);
        options.push([v.id, voiceLabel(name, v.kind)]);
    }
    fillVoices(el.editorVoiceName, options, editorVoices[where.provider]);
}

const voiceKindText = (k) => (k ? t(k === 'male' ? 'editor.voiceKindMale' : 'editor.voiceKindFemale') : '');
const voiceLabel = (name, kind) => `${name[0].toUpperCase()}${name.slice(1)}${kind ? ` · ${voiceKindText(kind)}` : ''}`;
const voiceDefault = () => t('editor.voiceOwnDefault', { voice: voiceKindText(el.editorVoice.value || guessVoice(el.editorName.value)) });

function fillVoices(select, options, chosen = '') {
    select.replaceChildren(...options.map(([value, text]) => {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', text));
        o.value = value;
        return o;
    }));
    select.value = options.some(([value]) => value === chosen) ? chosen : '';
}

/** The bot's voice in the voice conversation over OpenAI Realtime; only there while the conversation runs that way. */
function renderTalkVoice() {
    el.editorVoiceTalkRow.hidden = !realtimeOn();
    fillVoices(el.editorVoiceTalk, [['', voiceDefault()], ...VOICE_CATALOG.openai.filter((v) => TALK_VOICES.has(v.id)).map((v) => [v.id, voiceLabel(v.id, v.kind)])], editorVoices.openai);
}

export function chooseTalkVoice() {
    if (el.editorVoiceTalk.value) editorVoices.openai = el.editorVoiceTalk.value;
    else delete editorVoices.openai;
}

/** A voice chosen: kept for this provider; its kind becomes the bot's kind, so the other voices match it. */
export function chooseVoiceName() {
    const where = backendVoice(editedBot());
    if (!where) return;
    const id = el.editorVoiceName.value;
    if (id) editorVoices[where.provider] = id;
    else delete editorVoices[where.provider];
    const v = VOICE_CATALOG[where.provider].find((x) => x.id === id);
    if (v && v.kind) el.editorVoice.value = v.kind;
    renderVoiceChoice();
}

/** "Listen": a sample sentence in the chosen voice, or in the kind's when none is chosen. */
export function listenToVoice() {
    const where = backendVoice(editedBot());
    if (!where) return;
    const button = el.editorVoiceListen;
    button.disabled = true;
    const kind = el.editorVoice.value || guessVoice(el.editorName.value);
    previewVoice(where, el.editorVoiceName.value, /** @type {'female' | 'male'} */ (kind), (error) => {
        button.disabled = false;
        if (error) toast(t('editor.voiceListenFailed', { error }));
    });
}
