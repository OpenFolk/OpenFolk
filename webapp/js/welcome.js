/* OpenFolk web app: the sign-in to an AI provider in the start view, while no engine of a connected machine is ready. */
import { t } from './i18n.js';
import { el, node, state, toast } from './core.js';
import { knowsEngine, responsibleMachine, send, upper } from './e2e.js';
import { keyField, renderSettings } from './settings.js';
import { isNative } from './platform.js';
import { renderChatList } from './list.js';
import { openSignInBrowser } from './browser-view.js';
import { claudeTerminal } from './claude-terminal.js';
import { setupQuestionsCard } from './setup-questions.js';

/** Engines the web app can sign in with a device code (DEVICE_LOGIN_ENGINES in shared/protocol.ts). */
const DEVICE_LOGIN = ['codex', 'copilot'];
const ALL_ENGINES = ['claude', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'qwen', 'goose', 'langdock', 'endpoint'];
const ENGINE_NAMES = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', copilot: 'Copilot', antigravity: 'Antigravity', opencode: 'OpenCode', hermes: 'Hermes', qwen: 'Qwen Code', goose: 'Goose', langdock: 'Langdock', get endpoint() { return t('ai.endpointName'); } };
/** Where the Claude Console creates API keys. */
const CONSOLE_KEYS = 'https://platform.claude.com/settings/keys';
/** The engines ticked in the first steps, sent together with the button: one at a time would end the step at the first. */
const picked = new Set();
/** The Claude sign-in asked for on a machine: on its way, open in the browser or a terminal there, or why it failed. */
let terminal = /** @type {{ machine: string, state: 'opening' | 'browser' | 'view' | 'open' | 'failed', message?: string, email?: string, chat?: boolean } | null} */ (null);
/** The API key being typed: the list renders anew with every state that arrives, the field must not lose it. */
const keyDraft = { value: '', focused: false };

/**
 * The backend's answer to "claude_sign_in": the browser or the terminal is open, or why not.
 * @param {string} machine
 * @param {string} [message]
 * @param {'browser' | 'view'} [via] view: the machine has no desktop, its browser shows in the app
 */
export function signInTerminalAnswer(machine, message = '', via = undefined) {
    if (!terminal || terminal.machine !== machine) return;
    const { email, chat } = terminal;
    terminal = message ? { machine, state: 'failed', message, email } : { machine, state: via === 'browser' || via === 'view' ? via : 'open', email };
    if (via === 'view' && !message) openSignInBrowser(machine);
    // started from an error in a chat: neither the list nor the settings are in sight, the answer comes as a toast
    else if (chat) toast(message ? t('welcome.aiSignInFailed', { error: message }) : t(via === 'browser' ? 'chat.signInBrowser' : 'chat.signInTerminal', { machine: upper(machine) }), 8000);
    renderChatList();
    if (!el.settings.hidden) renderSettings();
}

/**
 * Starts the Claude sign-in on a machine (the first steps, or "Sign in with another account" in the settings). A tap
 * while it is opening does nothing: a second terminal must not open.
 * @param {string} machine
 * @param {boolean} [chat] from the error in a chat (chatSignInButton)
 */
export function startClaudeSignIn(machine, chat = false) {
    if (terminal?.machine === machine && terminal.state === 'opening') return;
    terminal = { machine, state: 'opening', email: state.setupPerMachine[machine]?.claudeEmail || '', ...(chat ? { chat } : {}) };
    send({ type: 'claude_sign_in' }, machine);
}

/**
 * The way to sign in again under a turn's error "the Claude sign-in on X expired" (HistoryEntry.signIn): Anthropic's
 * sign-in there, as in the first steps, or in a container the steps in its terminal. Null while the machine is away or
 * its owner's account is not this one (then the error's text says what to type).
 * @param {string} machine
 * @returns {HTMLElement | null}
 */
export function chatSignInButton(machine) {
    const s = state.setupPerMachine[machine];
    if (!s || !state.online.includes(machine) || (!s.claudeTerminal && !s.claudeLogin)) return null;
    const button = /** @type {HTMLButtonElement} */ (node('button', 'handover-link event-sign-in', t('chat.signInAgain')));
    button.type = 'button';
    button.addEventListener('click', () => {
        if (s.claudeLogin) {
            button.replaceWith(serverLogin(machine, s.claudeLogin));
            return;
        }
        startClaudeSignIn(machine, true);
        button.disabled = true;
        setTimeout(() => { button.disabled = false; }, 5000);
    });
    return button;
}

/**
 * Where the Claude sign-in on the machine stands, as a line for the settings ('' = none asked for).
 * @param {string} machine
 * @param {boolean} [again] signing in again after the sign-in expired, not with another account
 */
export function claudeSignInNote(machine, again = false) {
    if (terminal?.machine !== machine || terminal.state === 'opening') return '';
    // signed in with the other account: the line "signed in as" says it
    const now = state.setupPerMachine[machine]?.claudeEmail || '';
    if (!again && terminal.state !== 'failed' && now && now !== terminal.email) return '';
    if (terminal.state === 'failed') return t('welcome.aiSignInFailed', { error: terminal.message || '' });
    if (again) return t(terminal.state === 'browser' ? 'settings.claudeAgainBrowser' : terminal.state === 'view' ? 'settings.claudeAgainView' : 'settings.claudeAgainTerminal', { machine: upper(machine) });
    return t(terminal.state === 'browser' ? 'settings.claudeSwitchBrowser' : terminal.state === 'view' ? 'settings.claudeSwitchView' : 'settings.claudeSwitchTerminal', { machine: upper(machine) });
}

/**
 * @typedef {{ title?: string, done: boolean, lost?: boolean, text: string, code?: string, buttons?: { label: string, run: () => void, disabled?: boolean }[], extra?: HTMLElement }} Step
 */

/**
 * A new installation runs no engine until the user picks theirs. Only the main account receives and changes the
 * machine settings; another account waits for it.
 * @param {string} machine
 * @returns {Step}
 */
function chooseStep(machine) {
    if (!state.machineSettings[machine]) return { done: false, text: t('welcome.aiNoChoice', { machine: upper(machine) }) };
    const box = node('div', 'welcome-engines');
    // a backend from before an engine refuses its name
    const ENGINES = ALL_ENGINES.filter((e) => knowsEngine(state.machineSettings[machine].settings, e));
    const button = /** @type {HTMLButtonElement} */ (node('button', 'primary small', t('welcome.aiPick')));
    button.type = 'button';
    button.disabled = !picked.size;
    for (const engine of ENGINES) {
        const label = node('label', 'check');
        const tick = /** @type {HTMLInputElement} */ (node('input'));
        tick.type = 'checkbox';
        tick.checked = picked.has(engine);
        tick.dataset.engine = engine;
        tick.addEventListener('change', () => {
            if (tick.checked) picked.add(engine);
            else picked.delete(engine);
            button.disabled = !picked.size;
        });
        label.append(tick, node('span', '', ENGINE_NAMES[engine]));
        box.append(label);
    }
    button.addEventListener('click', () => send({ type: 'machine_settings_save', settings: { disabledEngines: ENGINES.filter((e) => !picked.has(e)) } }, machine));
    box.append(button);
    const extra = node('div', 'welcome-extra');
    extra.append(box, tryWithoutSignIn(machine, () => ENGINES.filter((e) => e !== 'opencode' && !picked.has(e))));
    return { done: false, text: t('welcome.aiChoose', { machine: upper(machine) }), extra };
}

/**
 * OpenCode's free models need no sign-in at all: a way to try OpenFolk without a subscription or a key, with what it
 * costs said next to it. Switches OpenCode on, besides what `off` leaves on.
 * @param {string} machine
 * @param {() => string[]} off the engines to stay off, at the time of the tap
 */
function tryWithoutSignIn(machine, off) {
    const box = node('div', 'welcome-try');
    const button = /** @type {HTMLButtonElement} */ (node('button', 'btn small', t('welcome.aiTry')));
    button.type = 'button';
    button.addEventListener('click', () => send({ type: 'machine_settings_save', settings: { disabledEngines: off() } }, machine));
    box.append(node('p', 'hint', t('welcome.aiTryHint')), button);
    return box;
}

/**
 * The sign-in step from the machines' setup_status: done once one machine has an engine that is ready. Backends from
 * before setup_status report nothing; then the step counts as done, as it did before it existed.
 * @returns {Step}
 */
function signInStep() {
    const known = state.online.filter((m) => state.setupPerMachine[m]);
    if (!known.length) return { done: true, text: t('welcome.aiDone') };
    const ready = (m) => Object.values(state.setupPerMachine[m].engines || {}).includes('ready');
    // A machine that runs bots and lost its sign-in (it expired, a token was revoked): named with its bots, also while
    // another machine is fine, since those bots answer nothing until it is signed in again
    const lost = known.find((m) => !ready(m) && Object.keys(state.setupPerMachine[m].engines || {}).length && botsOn(m).length);
    if (lost) {
        const step = machineStep(lost);
        if (claudeMissing(lost)) return { ...step, lost: true, title: t('welcome.aiMissingTitle', { machine: upper(lost) }) };
        return { ...step, lost: true, title: t('welcome.aiLostTitle', { machine: upper(lost) }), text: `${t('welcome.aiLost', { machine: upper(lost), bots: botsOn(lost).join(', ') })} ${step.text}` };
    }
    if (known.some(ready)) return { done: true, text: t('welcome.aiDone') };
    return machineStep(known[0]);
}

/** Names of the bots that run on a machine right now. */
function botsOn(machine) {
    return state.bots.filter((b) => responsibleMachine(b) === machine).map((b) => b.name);
}

/**
 * OpenFolk's own Claude Code is not installed on the machine (its backend says how to bring it, setup_status
 * claudeRepair): no sign-in helps there, so the step says what is missing instead of asking to sign in.
 * @param {string} machine
 */
function claudeMissing(machine) {
    const s = state.setupPerMachine[machine];
    return Boolean(s && s.engines?.claude === 'missing' && typeof s.claudeRepair === 'string');
}

/**
 * The step while OpenFolk's Claude Code is missing on the machine: the command in a working copy, otherwise to install
 * OpenFolk anew. It ticks itself off once the backend finds it (it looks every 30 seconds).
 * @param {string} machine
 * @returns {Step}
 */
function missingStep(machine) {
    const s = state.setupPerMachine[machine];
    const bots = botsOn(machine).join(', ');
    return s.claudeRepair
        ? { done: false, text: t('welcome.aiMissing', { machine: upper(machine), bots: bots || '–' }), code: s.claudeRepair }
        : { done: false, text: t('welcome.aiMissingApp', { machine: upper(machine), bots: bots || '–' }) };
}

/**
 * The sign-in on one machine, while none of its engines is ready.
 * @param {string} machine
 * @returns {Step}
 */
function machineStep(machine) {
    const s = state.setupPerMachine[machine];
    if (s.noEngine) return chooseStep(machine);
    const engines = s.engines || {};
    if (!Object.keys(engines).length) return { done: false, text: t('welcome.aiChecking', { machine: upper(machine) }) };
    if (claudeMissing(machine)) return missingStep(machine);
    // Without Claude among the engines picked: the others' sign-in, the commands are in the settings
    const claude = 'claude' in engines;
    // A server in a container: the sign-in in its terminal, in steps; claude.ai's check turns its own browser away
    if (claude && s.claudeLogin) return serverStep(machine, s.claudeLogin, engines);
    // The backend signs in itself, in the browser there or a terminal: the desktop apps bring Claude Code without a `claude` on the PATH
    const opens = claude && Boolean(s.claudeTerminal);
    /** @type {Step} */
    const step = {
        done: false,
        // in a container the button opens the browser of the server in the app (local/src/claude-view-login.ts)
        text: t(!claude ? 'welcome.aiOther' : opens ? (s.container ? 'welcome.aiView' : 'welcome.aiTerminal') : s.container ? 'welcome.aiContainer' : 'welcome.aiText', { machine: upper(machine) }),
        // Another account than the machine's owner signs in into a folder of its own; the backend knows which
        code: !claude || opens ? '' : s.claudeCommand || (s.container ? 'docker compose -f docker-compose.server.yml exec -u node local claude' : 'claude'),
        buttons: [
            ...(opens ? [{
                label: t('welcome.aiSignInButton'),
                disabled: terminal?.machine === machine && terminal.state === 'opening',
                run: () => {
                    // The list renders again only after the tap lock: a second tap before must not open a second terminal.
                    // A tap after the browser opened starts over there, for a tab closed too early.
                    startClaudeSignIn(machine);
                    renderChatList();
                },
            }] : []),
            // the view closed (another tab of the chat menu, the phone locked): the sign-in goes on there
            ...(opens && terminal?.machine === machine && terminal.state === 'view' ? [{
                label: t('welcome.aiViewShow'),
                run: () => openSignInBrowser(machine),
            }] : []),
            ...DEVICE_LOGIN.filter((e) => engines[e] === 'sign_in').map((e) => ({
                label: t(claude ? 'welcome.aiDevice' : 'welcome.aiDeviceOnly', { engine: ENGINE_NAMES[e] }),
                run: () => send({ type: 'engine_login', engine: e }, machine),
            })),
        ],
    };
    const extra = node('div', 'welcome-extra');
    if (opens && terminal?.machine === machine && terminal.state !== 'opening') {
        extra.append(terminal.state === 'failed' ? node('p', 'welcome-login error', t('welcome.aiSignInFailed', { error: terminal.message || '' }))
            : node('p', 'welcome-login', t(terminal.state === 'browser' ? 'welcome.aiBrowserOpen' : terminal.state === 'view' ? 'welcome.aiViewOpen' : 'welcome.aiTerminalOpen', { machine: upper(machine) })));
    }
    appendKeyAndLogins(extra, machine, claude);
    if (extra.childElementCount) step.extra = extra;
    return step;
}

/**
 * The sign-in on a server in a container: three steps in the terminal of the container, which Coolify and docker
 * compose open on any device, the iPad too. Anthropic's own flow in the user's own terminal; the app only says what
 * to type (local/src/claude-login-cli.ts). The API key and the other engines' codes below, as on any machine.
 * @param {string} machine @param {string} command @param {Record<string, string>} engines
 * @returns {Step}
 */
function serverStep(machine, command, engines) {
    const extra = node('div', 'welcome-extra');
    extra.append(serverLogin(machine, command));
    appendKeyAndLogins(extra, machine, true);
    return {
        done: false,
        text: t(state.setupPerMachine[machine]?.claudeTerminalLogin ? 'welcome.aiServerApp' : 'welcome.aiServer', { machine: upper(machine) }),
        buttons: DEVICE_LOGIN.filter((e) => engines[e] === 'sign_in').map((e) => ({
            label: t('welcome.aiDevice', { engine: ENGINE_NAMES[e] }),
            run: () => send({ type: 'engine_login', engine: e }, machine),
        })),
        extra,
    };
}

/**
 * The sign-in on a server: the terminal in the app where the backend offers it, the steps in the container's own
 * terminal folded below as the other way; from an older backend only those steps.
 * @param {string} machine @param {string} command
 * @returns {HTMLElement}
 */
export function serverLogin(machine, command) {
    if (!state.setupPerMachine[machine]?.claudeTerminalLogin) return terminalLoginSteps(command);
    const box = node('div', 'server-login');
    const other = node('details', 'server-login-other');
    other.append(node('summary', '', t('claudeTerminal.otherWay')), terminalLoginSteps(command));
    box.append(claudeTerminal(machine), other);
    return box;
}

/**
 * The steps of the sign-in in a container's terminal, with the command to copy; also for "Sign in with another
 * account" in the settings.
 * @param {string} command
 */
export function terminalLoginSteps(command) {
    const list = node('ol', 'terminal-login');
    const item = (title, hint, extra) => {
        const li = node('li');
        li.append(node('strong', '', title));
        if (extra) li.append(extra);
        if (hint) li.append(node('span', 'hint', hint));
        list.append(li);
    };
    item(t('welcome.aiServerOpen'), t('welcome.aiServerOpenHint'));
    const line = node('div', 'terminal-login-code');
    const copy = /** @type {HTMLButtonElement} */ (node('button', 'btn small', t('welcome.aiServerCopy')));
    copy.type = 'button';
    copy.addEventListener('click', () => {
        if (navigator.clipboard) navigator.clipboard.writeText(command).then(() => { copy.textContent = t('pair.copied'); }, () => undefined);
    });
    line.append(node('code', '', command), copy);
    item(t('welcome.aiServerType'), '', line);
    item(t('welcome.aiServerFollow'), t('welcome.aiServerFollowHint'));
    return list;
}

/**
 * Under the sign-in: the owner's API key instead, the way without any sign-in, and a device code on its way.
 * @param {HTMLElement} extra @param {string} machine @param {boolean} claude
 */
function appendKeyAndLogins(extra, machine, claude) {
    // The machine's owner may use an API key instead; the key is the owner's only, another account cannot use it
    if (claude && state.machineSettings[machine]) {
        const key = node('div', 'settings-key welcome-key');
        keyField(key, 'settings.engineKey.claude', Boolean(state.machineSettings[machine].anthropicKey), (v) => {
            keyDraft.value = '';
            send({ type: 'machine_settings_save', settings: { claudeAuth: v ? 'apikey' : 'subscription' }, anthropicKey: v }, machine);
        });
        const input = /** @type {HTMLInputElement} */ (key.querySelector('input'));
        input.value = keyDraft.value;
        input.addEventListener('input', () => { keyDraft.value = input.value; });
        input.addEventListener('focus', () => { keyDraft.focused = true; });
        // Taking the field off the page blurs it too; only a field still on the page lost the focus to the user
        input.addEventListener('blur', () => setTimeout(() => { if (input.isConnected) keyDraft.focused = false; }));
        if (isNative) {
            // The store apps neither link to the Console nor talk about its credit: Apple reads a way to buy outside
            // the app into both (guideline 3.1.1). The key works the same.
            extra.append(node('p', 'hint', t('welcome.aiKeyApp')), key);
        } else {
            const hint = node('p', 'hint', `${t('welcome.aiKey')} `);
            const link = /** @type {HTMLAnchorElement} */ (node('a', '', t('welcome.aiKeyLink')));
            link.href = CONSOLE_KEYS;
            link.target = '_blank';
            link.rel = 'noreferrer';
            hint.append(link);
            extra.append(hint, key, node('p', 'hint', t('welcome.aiKeyBilling')));
        }
        // Once the list has put the field on the page again
        if (keyDraft.focused) queueMicrotask(() => input.focus());
        // Neither a subscription nor a key at hand: OpenCode, if it is not on already (then it would be ready or missing)
        const disabled = state.machineSettings[machine].settings?.disabledEngines;
        if (Array.isArray(disabled) && disabled.includes('opencode')) extra.append(tryWithoutSignIn(machine, () => disabled.filter((e) => e !== 'opencode')));
    }
    // A device code on its way or shown: the link and the code to enter there, or why it failed
    const login = DEVICE_LOGIN.map((e) => state.engineLogin[`${machine}:${e}`]).find((l) => l && l.state !== 'done');
    if (login) {
        const box = node('div', 'welcome-login');
        if (login.state === 'code' && (login.url || '').startsWith('https://')) {
            const a = node('a', '', login.url);
            a.href = login.url;
            a.target = '_blank';
            a.rel = 'noreferrer';
            box.append(node('span', '', t('welcome.aiCode', { engine: ENGINE_NAMES[login.engine] })), a, node('code', '', login.code || ''));
        } else if (login.state === 'fetching') {
            box.append(node('span', '', t('welcome.aiFetching', { engine: ENGINE_NAMES[login.engine], percent: login.percent || 0 })));
        } else if (login.state === 'failed') {
            box.append(node('span', 'error', t('welcome.aiFailed', { engine: ENGINE_NAMES[login.engine], error: login.message || '' })));
        }
        extra.append(box);
    }
    // OpenCode switched on and not on the machine yet: the backend downloads it and reports it ready by itself
    if (state.setupPerMachine[machine]?.engines?.opencode === 'fetching') extra.append(node('p', 'welcome-login', t('welcome.aiFetchingFree')));
}

/**
 * The sign-in to an AI provider while a machine is connected and none of its engines is ready yet; null otherwise.
 * Shown in the start view next to the list (renderStartSetup) and, on a phone, where the start view is out of sight,
 * at the top of the list (list.js). Built anew with every render of the list, so it follows the sign-ins as they come.
 * @returns {HTMLElement | null}
 */
export function setupCard(lost = false) {
    // With bots there (from the list's cache at once) it is no new installation: no first steps, not even for the moment
    // in which only a machine without a sign-in has reported yet (wish of the user, 2026-12-25)
    if (!lost && state.bots.length) return null;
    // Still starting up (the bots not in yet, an engine check not answered): the list shows its loading bar
    // (setupLoading), no card that would vanish a moment later (wish of the user, 2026-12-21)
    if (setupLoading()) return null;
    const step = state.online.length ? signInStep() : null;
    // A machine that lost its sign-in is a matter of the status page (and the "!" on its tab), not of the chat list;
    // the list and the start view keep the first steps of a new installation
    if (!step || step.done || Boolean(step.lost) !== lost) return null;
    const body = node('div', 'welcome-body');
    body.append(node('strong', '', step.title || t('welcome.ai')), node('span', '', step.text));
    if (step.code) body.append(node('code', '', step.code));
    for (const button of step.buttons ?? []) {
        const b = /** @type {HTMLButtonElement} */ (node('button', 'primary small', button.label));
        b.type = 'button';
        b.disabled = Boolean(button.disabled);
        b.addEventListener('click', button.run);
        body.append(b);
    }
    if (step.extra) body.append(step.extra);
    return body;
}

/**
 * Whether the first steps cannot be told yet: a machine is connected but its bots have not come, or its backend has
 * not checked its engines yet (setup_status with no engines, the step "checking"). A machine that never sends
 * setup_status (an old backend) does not count, as in signInStep.
 */
export function setupLoading() {
    if (!state.online.length) return false;
    if (!state.botsKnown) return true;
    const checking = state.online.some((m) => {
        const s = state.setupPerMachine[m];
        return Boolean(s && !s.noEngine && !Object.keys(s.engines || {}).length);
    });
    if (!checking) return false;
    // A check that never answers (the models request keeps failing) gets its step "checking" after a while, as before
    const left = loadingSince + CHECK_GRACE_MS - Date.now();
    if (left <= 0) return false;
    checkTimer ??= setTimeout(() => renderChatList(), left + 50);
    return true;
}
/** How long after the page started an engine check not answered yet shows the loading bar instead of its step. */
const CHECK_GRACE_MS = 30_000;
const loadingSince = Date.now();
let checkTimer = null;

/** Whether a machine that runs bots lost its sign-in (the status page shows it, its tab gets a "!"). */
export function signInLost() {
    return state.online.length > 0 && Boolean(signInStep().lost);
}

/** The card of the first steps: the sign-in, then what the bots need besides (setup-questions.js); null when neither is open. */
export const startCard = () => setupCard() || (setupLoading() ? null : setupQuestionsCard());

/** The start view's copy of the first steps (startCard), or nothing. */
export function renderStartSetup() {
    const box = el.chatSetup;
    if (!box) return;
    const card = startCard();
    box.replaceChildren(...(card ? [card] : []));
    box.hidden = !card;
}
