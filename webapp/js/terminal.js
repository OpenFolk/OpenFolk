/* OpenFolk web app: the terminal of a bot (wish of the user, 2026-11-30), a part of the column next to the chat between
   the open changes and the bot's page (side.js): a page on the phone, a panel over the chat on a tablet, a column on wide
   screens. A command runs in the bot's folder on its machine (terminal_run, local/src/terminal.ts), one at a time per
   bot; a cd carries over to the next. Saved commands are chips above the field, kept per bot (wish of the user,
   2026-12-10) in the account's shared settings (terminalCommandsByBot), so every device and machine has them; a bot
   without a list of its own starts from the list saved for all bots before. A tap puts one into the field, nothing
   runs by itself.
   Admins only, as the backend checks. What a bot's terminal showed stays while the page lives, not on the machine. */
import { el, node, state, toast } from './core.js';
import { t } from './i18n.js';
import { bot, responsibleMachine, send, botAt, botPlace, placeOfFrame } from './e2e.js';
import { layoutPanes } from './panes.js';
import { closeSideExcept, setPanelFoot } from './side.js';
import { chooseShared } from './settings.js';

/** Text kept per bot; older output gives way. */
const KEEP_CHARS = 200_000;
/** As TERMINAL_COMMANDS_MAX in shared/protocol.ts. */
const SAVED_MAX = 50;

/**
 * @typedef {{ cls: string, text: string, color?: string }} TermPiece
 * @typedef {{ fg: string, bold: boolean, dim: boolean, italic: boolean, underline: boolean }} AnsiState
 * @typedef {{ log: TermPiece[], size: number, cwd: string, run: { id: string, since: number } | null, ansi: AnsiState }} TermSession
 */

// ---- Colors: the escape codes programs write (the backend asks them to, local/src/terminal.ts COLOR_ENV) become
// colored text. Only the look of the text: background colors, cursor moves and window titles are dropped.

/** @returns {AnsiState} */
const plainAnsi = () => ({ fg: '', bold: false, dim: false, italic: false, underline: false });
// CSI (colors, cursor), OSC (titles, links), the short two-character escapes and every \r (Windows line ends; a
// progress bar that redraws its line becomes one long line instead)
// eslint-disable-next-line no-control-regex
const ESCAPES = /\x1b\[([0-9;?]*)([ -/]*[@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[@-Z\\-_]|\r/g;

/** One of the 256 colors past the first 16, as #rrggbb. */
function xterm256(n) {
    const hex = (v) => v.toString(16).padStart(2, '0');
    if (n >= 232) return '#' + hex(8 + (n - 232) * 10).repeat(3);
    const i = n - 16;
    const level = (v) => (v ? 55 + v * 40 : 0);
    return '#' + [Math.floor(i / 36), Math.floor(i / 6) % 6, i % 6].map((v) => hex(level(v))).join('');
}

/** A color of 38;5;n or 38;2;r;g;b from position i; returns the color and how many numbers it took. */
function extended(nums, i) {
    if (nums[i + 1] === 5) {
        const n = nums[i + 2] ?? 0;
        return { color: n < 16 ? 'c' + n : xterm256(n), used: 2 };
    }
    if (nums[i + 1] === 2) {
        const [r, g, b] = [nums[i + 2], nums[i + 3], nums[i + 4]].map((v) => Math.max(0, Math.min(255, v || 0)).toString(16).padStart(2, '0'));
        return { color: `#${r}${g}${b}`, used: 4 };
    }
    return { color: '', used: 0 };
}

/** Applies one "ESC [ … m". @param {AnsiState} st @param {string} params */
function sgr(st, params) {
    const nums = (params || '0').split(';').map((x) => Number(x) || 0);
    for (let i = 0; i < nums.length; i++) {
        const n = nums[i];
        if (n === 0) Object.assign(st, plainAnsi());
        else if (n === 1) st.bold = true;
        else if (n === 2) st.dim = true;
        else if (n === 3) st.italic = true;
        else if (n === 4) st.underline = true;
        else if (n === 22) st.bold = st.dim = false;
        else if (n === 23) st.italic = false;
        else if (n === 24) st.underline = false;
        else if (n >= 30 && n <= 37) st.fg = 'c' + (n - 30);
        else if (n >= 90 && n <= 97) st.fg = 'c' + (n - 82);
        else if (n === 39) st.fg = '';
        else if (n === 38) { const x = extended(nums, i); st.fg = x.color; i += x.used; }
        else if (n === 48) i += extended(nums, i).used;
    }
}

/**
 * Text with escape codes into pieces of one look each; the state goes on from one chunk to the next.
 * @param {string} text @param {AnsiState} st @returns {{ text: string, cls: string, color: string }[]}
 */
function ansiPieces(text, st) {
    /** @type {{ text: string, cls: string, color: string }[]} */
    const out = [];
    const push = (part) => {
        if (!part) return;
        const cls = [st.fg.startsWith('c') ? 'ansi-' + st.fg : '', st.bold ? 'ansi-b' : '', st.dim ? 'ansi-d' : '', st.italic ? 'ansi-i' : '', st.underline ? 'ansi-u' : ''].filter(Boolean).join(' ');
        out.push({ text: part, cls, color: st.fg.startsWith('#') ? st.fg : '' });
    };
    let at = 0;
    for (const m of text.matchAll(ESCAPES)) {
        push(text.slice(at, m.index));
        at = (m.index ?? 0) + m[0].length;
        if (m[2] === 'm') sgr(st, m[1]);
    }
    push(text.slice(at));
    return out;
}

/** @param {TermPiece} p */
function pieceNode(p) {
    const n = node('span', p.cls, p.text);
    if (p.color) {
        n.style.color = p.color;
        n.dataset.color = p.color;
    }
    return n;
}

/** @type {Map<string, TermSession>} place (e2e.js botPlace: the bot, a moved chat with its machine) → its terminal */
const sessions = new Map();
/** Commands typed on this device, newest last, for the arrow keys. */
const typed = [];
let typedAt = -1;
/** The bot whose run was asked last: an error frame names no bot. */
let lastRunBot = '';

/** Whether this account may run commands: the backend lets admins (and 'main') only. */
export const terminalAllowed = () => !state.account || state.account.admin === true || state.account.id === 'main';

/** Whether the panel shows this chat's bot. @param {string | null | undefined} chatId */
export const terminalOpenFor = (chatId) => !el.terminal.hidden && Boolean(chatId) && state.terminalBot === botPlace(chatId);

/** @param {string} botId @returns {TermSession} */
function sessionOf(botId) {
    let s = sessions.get(botId);
    if (!s) {
        s = { log: [], size: 0, cwd: '', run: null, ansi: plainAnsi() };
        sessions.set(botId, s);
    }
    return s;
}

export function openTerminal(chatId) {
    const b = bot(chatId);
    if (!b) return;
    closeSideExcept('terminal');
    state.terminalBot = botPlace(chatId);
    el.terminal.hidden = false;
    renderTerminal();
    layoutPanes();
}

/** Closes the panel (closeDialog(el.terminal) lands here); a running command goes on. */
export function closeTerminal() {
    el.terminal.hidden = true;
    state.terminalBot = null;
    layoutPanes();
}

/**
 * Appends to a bot's log, and to the panel if it shows that bot.
 * @param {string} botId @param {string} cls @param {string} text @param {string} [color] #rrggbb of a 256 or RGB color
 */
function add(botId, cls, text, color = '') {
    if (!text) return;
    const s = sessionOf(botId);
    const last = s.log.at(-1);
    if (last && last.cls === cls && (last.color || '') === color) last.text += text;
    else s.log.push(color ? { cls, text, color } : { cls, text });
    s.size += text.length;
    while (s.size > KEEP_CHARS && s.log.length > 1) s.size -= /** @type {TermPiece} */ (s.log.shift()).text.length;
    if (el.terminal.hidden || state.terminalBot !== botId) return;
    const out = el.terminalOut;
    const atEnd = out.scrollHeight - out.scrollTop - out.clientHeight < 40;
    const tail = /** @type {HTMLElement | null} */ (out.lastElementChild);
    if (tail && tail.className === cls && (tail.dataset.color || '') === color) tail.textContent += text;
    else out.appendChild(pieceNode({ cls, text, color }));
    if (atEnd) out.scrollTop = out.scrollHeight;
}

/** The folder shown above the field: relative to the bot's folder where it lies inside. */
function cwdLabel(b, cwd) {
    const folder = (b.folder || '').replace(/[\\/]+$/, '');
    if (!cwd || cwd === folder) return folder || '';
    return cwd.startsWith(folder) && /[\\/]/.test(cwd.charAt(folder.length)) ? '.' + cwd.slice(folder.length).replace(/\\/g, '/') : cwd;
}

function renderTerminal() {
    const b = botAt(state.terminalBot);
    if (!b) return;
    const s = sessionOf(state.terminalBot);
    el.terminalOut.replaceChildren(...s.log.map(pieceNode));
    if (!s.log.length) el.terminalOut.appendChild(node('span', 'term-note', t('terminal.empty', { folder: b.folder || '' }) + '\n'));
    el.terminalOut.scrollTop = el.terminalOut.scrollHeight;
    el.terminalCwd.textContent = cwdLabel(b, s.cwd);
    el.terminalCwd.title = s.cwd || b.folder || '';
    renderSaved();
    renderFoot();
}

/** The commands saved for the bot of the panel; without a list of its own the one of all bots from before. */
function savedOf(botId = bot(state.terminalBot?.split('@')[0])?.id) {
    return (botId && state.settings?.terminalCommandsByBot?.[botId]) || state.settings?.terminalCommands || [];
}

/** The saved commands as chips: a tap fills the field, × removes one. */
function renderSaved() {
    const list = savedOf();
    el.terminalSaved.hidden = !list.length;
    el.terminalSaved.replaceChildren(...list.map((c) => {
        const chip = node('span', 'term-chip');
        const use = node('button', 'term-chip-use', c.split('\n')[0]);
        use.type = 'button';
        use.title = c;
        use.addEventListener('click', () => {
            el.terminalInput.value = c;
            el.terminalInput.focus();
            renderFoot();
        });
        const x = node('button', 'term-chip-x');
        x.type = 'button';
        x.title = x.ariaLabel = t('terminal.forget', { command: c });
        x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
        x.addEventListener('click', () => saveList(list.filter((y) => y !== c)));
        chip.append(use, x);
        return chip;
    }));
}

/** Run or stop, save, clear: in the bar at the bottom like every panel of the column. */
function renderFoot() {
    const s = state.terminalBot ? sessionOf(state.terminalBot) : null;
    const running = Boolean(s?.run);
    const cmd = el.terminalInput.value.trim();
    const saved = savedOf().includes(cmd);
    el.terminalRun.hidden = running;
    el.terminalRun.disabled = !cmd;
    el.terminalStop.hidden = !running;
    el.terminalSave.disabled = !cmd || saved;
    el.terminalInput.disabled = running;
    setPanelFoot(el.terminal, [el.terminalRun, el.terminalStop, el.terminalSave, el.terminalClear]);
}

/** @param {string[]} list */
function saveList(list) {
    const botId = state.terminalBot?.split('@')[0];
    if (!botId) return;
    // at once here, the machines answer with the settings; only this bot's list changes
    const byBot = { ...state.settings?.terminalCommandsByBot, [botId]: list };
    state.settings = { ...state.settings, terminalCommandsByBot: byBot };
    chooseShared('terminalCommandsByBot', byBot);
    renderSaved();
    renderFoot();
}

function saveCommand() {
    const cmd = el.terminalInput.value.trim();
    const list = savedOf();
    if (!cmd || list.includes(cmd)) return;
    if (!state.online.length) { toast(t('terminal.asleep')); return; }
    if (list.length >= SAVED_MAX) { toast(t('terminal.full', { n: SAVED_MAX })); return; }
    saveList([...list, cmd]);
}

function runCommand() {
    const place = state.terminalBot;
    const b = botAt(place);
    const command = el.terminalInput.value.trim();
    if (!b || !command) return;
    const s = sessionOf(place);
    if (s.run) return;
    const machine = responsibleMachine(b);
    add(place, 'term-cmd', `${cwdLabel(b, s.cwd)}> ${command}\n`);
    if (!machine) {
        add(place, 'term-err', t('bot.sleepsNoMachine', { name: b.name }) + '.\n');
        return;
    }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    s.run = { id, since: Date.now() };
    // a color left on by the last command does not bleed into this one
    s.ansi = plainAnsi();
    lastRunBot = place;
    if (typed.at(-1) !== command) typed.push(command);
    typedAt = -1;
    el.terminalInput.value = '';
    send({ type: 'terminal_run', botId: b.id, id, command, ...(s.cwd ? { cwd: s.cwd } : {}) }, machine);
    renderFoot();
}

function stopCommand() {
    const place = state.terminalBot;
    const b = botAt(place);
    const s = b ? sessionOf(place) : null;
    if (!b || !s?.run) return;
    const { id } = s.run;
    const machine = responsibleMachine(b);
    if (machine) send({ type: 'terminal_stop', botId: b.id, id }, machine);
    // a machine gone meanwhile never answers: the field comes back anyway
    setTimeout(() => {
        if (s.run?.id !== id) return;
        s.run = null;
        add(place, 'term-note', t('terminal.lost') + '\n');
        if (state.terminalBot === place) renderFoot();
    }, 5000);
}

/** connection.js: output of a running command. */
export function terminalOutput(f) {
    const place = placeOfFrame(f);
    const s = sessions.get(place);
    if (!s?.run || s.run.id !== f.id) return;
    for (const piece of ansiPieces(f.text, s.ansi)) add(place, piece.cls ? 'term-text ' + piece.cls : 'term-text', piece.text, piece.color);
}

/** connection.js: the command ended. */
export function terminalDone(f) {
    const place = placeOfFrame(f);
    const s = sessions.get(place);
    if (!s?.run || s.run.id !== f.id) return;
    s.run = null;
    if (f.cwd) s.cwd = f.cwd;
    const last = s.log.at(-1);
    if (last && !last.text.endsWith('\n')) add(place, last.cls, '\n', last.color);
    if (f.truncated) add(place, 'term-note', t('terminal.truncated') + '\n');
    if (f.error) add(place, 'term-err', f.error + '\n');
    else if (f.stopped) add(place, 'term-note', t('terminal.stopped') + '\n');
    else if (f.code) add(place, 'term-err', t('terminal.exit', { code: f.code }) + '\n');
    if (state.terminalBot === place) {
        const b = botAt(place);
        el.terminalCwd.textContent = cwdLabel(b, s.cwd);
        el.terminalCwd.title = s.cwd;
        renderFoot();
        el.terminalInput.focus();
    }
}

/** connection.js: the machine refused the command (not an admin, too many running). */
export function terminalError(message) {
    const s = sessions.get(lastRunBot);
    if (!s) return;
    s.run = null;
    add(lastRunBot, 'term-err', message + '\n');
    if (state.terminalBot === lastRunBot) renderFoot();
}

/** settings.js: the saved commands may have changed on another device. */
export function terminalSettingsChanged() {
    if (el.terminal.hidden) return;
    renderSaved();
    renderFoot();
}

export function setupTerminal() {
    el.terminalForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        runCommand();
    });
    el.terminalInput.addEventListener('input', () => renderFoot());
    el.terminalInput.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
        if (!typed.length) return;
        ev.preventDefault();
        if (ev.key === 'ArrowUp') typedAt = typedAt < 0 ? typed.length - 1 : Math.max(0, typedAt - 1);
        else typedAt = typedAt < 0 || typedAt >= typed.length - 1 ? -1 : typedAt + 1;
        el.terminalInput.value = typedAt < 0 ? '' : typed[typedAt];
        renderFoot();
    });
    el.terminalRun.addEventListener('click', () => runCommand());
    el.terminalStop.addEventListener('click', () => stopCommand());
    el.terminalSave.addEventListener('click', () => saveCommand());
    el.terminalClear.addEventListener('click', () => {
        const s = state.terminalBot ? sessions.get(state.terminalBot) : null;
        if (s) { s.log = []; s.size = 0; }
        renderTerminal();
    });
}
