/* OpenFolk web app: the terminal of the Claude sign-in on a server (frame "claude_terminal", local/src/claude-terminal-login.ts).
   The backend runs Anthropic's `claude auth login` there; this shows its output and types the code into it. */
import { t } from './i18n.js';
import { node } from './core.js';
import { send } from './e2e.js';

/** By machine: where its sign-in stands, from the backend's last frame. */
const states = new Map();
/** By machine: the code being pasted; the list renders anew with every state that arrives, the field must not lose it. */
const drafts = new Map();
/** Machines asked once where their sign-in stands (one started on another device, or before a reload). */
const asked = new Set();

/**
 * The output with its links tappable (Anthropic's page opens in a tab of its own, the code is copied from there).
 * @param {HTMLElement} pre @param {string} output
 */
function fillOutput(pre, output) {
    pre.replaceChildren();
    for (const part of output.split(/(https:\/\/[^\s'"<>]+)/)) {
        if (!part.startsWith('https://')) {
            if (part) pre.append(part);
            continue;
        }
        const a = /** @type {HTMLAnchorElement} */ (node('a', '', part));
        a.href = part;
        a.target = '_blank';
        a.rel = 'noreferrer';
        pre.append(a);
    }
}

/** @param {HTMLElement} box @param {string} machine */
function update(box, machine) {
    const s = states.get(machine) || { state: 'idle', output: '' };
    const running = s.state === 'running' || s.state === 'starting';
    const pre = /** @type {HTMLElement} */ (box.querySelector('.claude-terminal-output'));
    pre.hidden = s.state === 'idle';
    fillOutput(pre, s.output || (s.state === 'starting' ? t('claudeTerminal.starting') : ''));
    pre.scrollTop = pre.scrollHeight;
    /** @type {HTMLFormElement} */ (box.querySelector('form')).hidden = s.state !== 'running';
    const start = /** @type {HTMLButtonElement} */ (box.querySelector('.claude-terminal-start'));
    start.textContent = t(s.state === 'idle' ? 'claudeTerminal.start' : 'claudeTerminal.again');
    start.disabled = s.state === 'starting';
    /** @type {HTMLButtonElement} */ (box.querySelector('.claude-terminal-stop')).hidden = !running;
    const note = /** @type {HTMLElement} */ (box.querySelector('.claude-terminal-note'));
    note.textContent = s.state === 'done' ? t('claudeTerminal.done') : s.state === 'failed' ? t('claudeTerminal.failed') : running ? t('claudeTerminal.how') : '';
    note.classList.toggle('error', s.state === 'failed');
}

/** @param {string} machine */
function updateAll(machine) {
    for (const box of document.querySelectorAll('.claude-terminal')) {
        if (/** @type {HTMLElement} */ (box).dataset.machine === machine) update(/** @type {HTMLElement} */ (box), machine);
    }
}

/**
 * The backend's frame "claude_terminal".
 * @param {string} machine @param {{ state: 'idle' | 'running' | 'done' | 'failed', output: string }} f
 */
export function claudeTerminalFrame(machine, f) {
    states.set(machine, { state: f.state, output: f.output || '' });
    updateAll(machine);
}

/**
 * The terminal of the sign-in on the machine: a button that starts it, then the CLI's output and a line for the code.
 * @param {string} machine
 * @returns {HTMLElement}
 */
export function claudeTerminal(machine) {
    const box = node('div', 'claude-terminal');
    box.dataset.machine = machine;
    const actions = node('div', 'claude-terminal-actions');
    const start = /** @type {HTMLButtonElement} */ (node('button', 'primary small claude-terminal-start'));
    start.type = 'button';
    start.addEventListener('click', () => {
        states.set(machine, { state: 'starting', output: '' });
        updateAll(machine);
        send({ type: 'claude_terminal', action: 'start' }, machine);
    });
    const stop = /** @type {HTMLButtonElement} */ (node('button', 'btn small claude-terminal-stop', t('claudeTerminal.stop')));
    stop.type = 'button';
    stop.addEventListener('click', () => send({ type: 'claude_terminal', action: 'stop' }, machine));
    actions.append(start, stop);
    const pre = node('pre', 'claude-terminal-output');
    const form = /** @type {HTMLFormElement} */ (node('form', 'claude-terminal-input'));
    const input = /** @type {HTMLInputElement} */ (node('input'));
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.placeholder = t('claudeTerminal.placeholder');
    input.maxLength = 2000;
    const draft = drafts.get(machine) || { value: '', focused: false };
    drafts.set(machine, draft);
    input.value = draft.value;
    input.addEventListener('input', () => { draft.value = input.value; });
    input.addEventListener('focus', () => { draft.focused = true; });
    // taking the field off the page blurs it too; only a field still on the page lost the focus to the user
    input.addEventListener('blur', () => setTimeout(() => { if (input.isConnected) draft.focused = false; }));
    const enter = /** @type {HTMLButtonElement} */ (node('button', 'btn small', t('claudeTerminal.enter')));
    enter.type = 'submit';
    form.append(node('span', 'claude-terminal-prompt', '>'), input, enter);
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        // the code is not kept here either: gone from the field once it is sent
        input.value = '';
        draft.value = '';
        send({ type: 'claude_terminal', action: 'input', text }, machine);
    });
    box.append(actions, pre, form, node('p', 'hint claude-terminal-note'));
    update(box, machine);
    if (draft.focused) queueMicrotask(() => { if (input.isConnected) input.focus(); });
    if (!asked.has(machine)) {
        asked.add(machine);
        send({ type: 'claude_terminal', action: 'show' }, machine);
    }
    return box;
}
