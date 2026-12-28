/* OpenFolk web app: tokens and cost per bot and month (local/src/usage.ts). Every machine counts its own turns; the
   settings ask every machine awake and add their answers. Admins only, like the vault. Per bot a breakdown by what
   started the turns, by routine and by chat, and over all bots the costliest turns, each opening its answer in the
   chat (plan 2026-12-10-token-management.md, stage 1). Figures only as the engines reported them, never estimated. */
import { el, node, state } from './core.js';
import { locale, t, tn } from './i18n.js';
import { modelOf, modelsOfChat, responsibleMachine, send } from './e2e.js';
import { botHintBlock } from './model-hint.js';
import { baseTokens } from './base-tokens.js';
import { openChat } from './chat.js';
import { chatTitle } from './list.js';
import { engineOfModel, modelDisplay, smallerModel } from './menus.js';
import { openRoutineEditor, runTime, USAGE_WEEK_CHECK } from './editors.js';
import { openSettingsAt } from './settings.js';

/** machine -> its usage of the month asked for */
const perMachine = new Map();
/** bot -> its share of the current weekly quota per plan (plan-share.ts); a bot runs on one machine, the largest counts */
const weekShare = new Map();
/** bot -> its base load, from the machine it runs on (base-load.ts) */
const baseLoads = new Map();
let month = '';
/** Bots whose breakdown is open, kept over the re-renders while the machines answer. */
const open = new Set();

const SOURCES = ['user', 'routine', 'job', 'mission', 'resume'];
const SUM_KEYS = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'costUsd', 'turns'];
/** Months to choose from, the current one first. */
const MONTHS = 12;
/** Chats shown per bot, the costliest first. */
const CHATS_SHOWN = 5;
const TOP_SHOWN = 10;
/** The browser-tools hint wants this many turns of the month before it judges "not used". */
export const BROWSER_HINT_TURNS = 20;

/** "999", "12.3k", from a million on in the language's own words ("3.6B", "3,6 Mrd."): a month's sum has ten digits. */
const k = (n) => (n >= 1e6 ? n.toLocaleString(locale(), { notation: 'compact', maximumFractionDigits: 1 }) : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n || 0));

/** "12.3k in / 1.2k out" @param {{ inputTokens?: number, outputTokens?: number, cacheReadTokens?: number }} u */
export function tokensText(u) {
    return t('usage.tokens', { in: k((u.inputTokens || 0) + (u.cacheReadTokens || 0)), out: k(u.outputTokens || 0) });
}

/**
 * Whether the bot runs on a plan (Claude's or Codex's subscription) on its machine: then a turn costs a share of the
 * weekly quota, not money, and no dollars show (wish of the user, 2026-12-11).
 * @param {string} botId
 */
export function onPlan(botId) {
    const b = state.bots.find((x) => x.id === botId);
    if (!b) return false;
    const engine = engineOfModel(modelOf(botId));
    const host = responsibleMachine(b);
    const s = (host && state.machineSettings[host] && state.machineSettings[host].settings) || {};
    if (engine === 'claude') return s.claudeAuth !== 'apikey';
    if (engine === 'codex') return (s.engineAuth || {}).codex !== 'apikey';
    return false;
}

/** "about 2.4 %" of a share in percent: one place below 10. @param {number} pct */
export function pctText(pct) {
    return (pct >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10).toLocaleString(locale());
}

/** Jobs, tokens and, on an API key, the cost of one bot, as far as known. `plan`: no dollars. */
export function usageText(u, plan = false) {
    const parts = [tn('usage.turns', u.turns || 0)];
    if (u.inputTokens || u.outputTokens) parts.push(tokensText(u));
    if (u.costUsd && !plan) parts.push(`US$ ${u.costUsd.toFixed(2)}`);
    return parts.join(' · ');
}

/** How heavy a turn or sum was, to rank them: as weightOf in local/src/usage.ts. */
export function weightOf(u) {
    if (u.costUsd) return u.costUsd * 1_000_000;
    return (u.inputTokens || 0) + (u.outputTokens || 0) * 5 + (u.cacheWriteTokens || 0) * 2 + (u.cacheReadTokens || 0) * 0.1;
}

/** Adds sum `b` into `a` (both { inputTokens?, …, turns }). */
function addInto(a, b) {
    for (const key of SUM_KEYS) if (b && b[key]) a[key] = (a[key] || 0) + b[key];
    return a;
}

/** Adds a record of sums (by source, chat, routine) into another. */
function addRecord(into, from) {
    for (const [key, s] of Object.entries(from || {})) addInto((into[key] ||= { turns: 0 }), s);
}

const thisMonth = () => new Date().toISOString().slice(0, 7);

function monthLabel(m) {
    const [y, mo] = m.split('-').map(Number);
    return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** The month picker above the list, filled once. */
function monthPicker() {
    const pick = /** @type {HTMLSelectElement | null} */ (document.getElementById('usage-month'));
    if (!pick) return;
    if (!pick.options.length || pick.options[0].value !== thisMonth()) {
        const now = new Date();
        pick.replaceChildren(...Array.from({ length: MONTHS }, (_, i) => {
            const m = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 15)).toISOString().slice(0, 7);
            const o = node('option', '', monthLabel(m));
            o.value = m;
            return o;
        }));
        pick.onchange = () => ask(pick.value);
    }
    pick.value = month;
}

/** Asks every machine awake for the month. */
function ask(m) {
    perMachine.clear();
    baseLoads.clear();
    month = m;
    for (const machine of state.online) send({ type: 'usage_summary', month }, machine);
    renderUsage();
}

/** The bot whose base load "Optimize context" in a chat asked for: scrolled to once its figures came. */
let focusBot = '';

/**
 * "Optimize context" at the line of a new session (wish of the user, 2026-12-11): Setup at the usage, the bot's
 * breakdown open at its base load, where its parts and suggestions stand.
 * @param {string} botId
 */
export function openBaseLoad(botId) {
    focusBot = botId;
    open.add(botId);
    openSettingsAt(el.usageBlock);
    showFocusBot();
}

/** Scrolls to the base load of the bot asked for, once it is drawn. */
function showFocusBot() {
    if (!focusBot) return;
    const li = el.usageList.querySelector(`li[data-bot="${CSS.escape(focusBot)}"]`);
    const target = li && (li.querySelector('.usage-base') || li);
    if (!target) return;
    if (li.querySelector('.usage-base')) focusBot = '';
    target.scrollIntoView({ block: 'start' });
}

/** Asks every machine awake for this month. */
export function loadUsage() {
    const admin = !state.account || state.account.admin;
    el.usageBlock.hidden = !admin;
    if (!admin) return;
    ask(thisMonth());
}

export function receiveUsage(machine, m, usage, base, week) {
    if (m !== month || !usage) return;
    perMachine.set(machine || '?', usage);
    for (const [botId, shares] of Object.entries(week || {})) {
        const now = weekShare.get(botId) || {};
        for (const [engine, pct] of Object.entries(shares)) now[engine] = Math.max(now[engine] || 0, pct);
        weekShare.set(botId, now);
    }
    for (const [botId, b] of Object.entries(base || {})) baseLoads.set(botId, b);
    renderUsage();
}

/** The machines' answers added up per bot, breakdowns included; the costliest turns over all bots. */
export function sumUsage(machines) {
    const sum = {};
    let top = [];
    for (const u of machines) {
        for (const [botId, b] of Object.entries(u.bots || {})) {
            const s = addInto((sum[botId] ||= { turns: 0 }), b);
            for (const [model, x] of Object.entries(b.models || {})) {
                const m = ((s.models ||= {})[model] ||= { turns: 0, light: 0 });
                m.turns += x.turns || 0;
                m.light += x.light || 0;
            }
            for (const part of ['by', 'chats', 'routines']) if (b[part]) addRecord((s[part] ||= {}), b[part]);
            for (const [server, n] of Object.entries(b.servers || {})) (s.servers ||= {})[server] = (s.servers[server] || 0) + n;
            for (const x of b.top || []) top.push({ ...x, botId });
        }
    }
    top = top.sort((a, b) => weightOf(b.usage) - weightOf(a.usage)).slice(0, TOP_SHOWN);
    return { bots: sum, top };
}

/** "Input 2.1k new · 40k from the cache · 8k written to the cache · output 1.2k" */
function inputLine(u) {
    return t('usage.input', { fresh: k(u.inputTokens || 0), read: k(u.cacheReadTokens || 0), write: k(u.cacheWriteTokens || 0), out: k(u.outputTokens || 0) });
}

/** A small table of named sums: label, figures. */
function sumList(title, rows, plan = false, key = '') {
    const box = node('div', 'usage-part');
    box.appendChild(node('div', 'usage-part-title', title));
    const ul = node('ul', 'usage-rows');
    // each bot's table folds and opens on its own (clamp-list.js)
    ul.dataset.clampKey = `usage|${key}|${title}`;
    for (const [label, s] of rows) {
        const li = node('li');
        li.append(node('span', 'usage-row-name', label), node('span', 'usage-row-value', usageText(s, plan)));
        ul.appendChild(li);
    }
    box.appendChild(ul);
    return box;
}

/**
 * The browser tools a bot of enough turns this month did not use (plan 2026-12-10-token-management.md, B2): 'none' when
 * it used neither, 'playwright' when it used Playwright only and still has Chrome DevTools; null otherwise. Only the
 * running month and only with the backends' server counts (an older backend sends none, so no hint).
 */
export function browserHint(b, u, base) {
    if (!b || !state.manageBots || !base || !u.servers || (u.turns || 0) < BROWSER_HINT_TURNS || b.browserTools === 'none') return null;
    const has = (name) => (base.servers || []).includes(name);
    if (!has('playwright') && !has('chrome-devtools')) return null;
    const pw = u.servers.playwright || 0;
    const dt = u.servers['chrome-devtools'] || 0;
    if (!pw && !dt) return 'none';
    if (pw && !dt && has('chrome-devtools') && !b.browserTools) return 'playwright';
    return null;
}

/** The hint with its button; the bot keeps everything else as it is. */
function browserHintBlock(b, u, base) {
    const to = month === thisMonth() ? browserHint(b, u, base) : null;
    if (!to) return null;
    const box = node('div', 'usage-browser-hint');
    box.appendChild(node('span', '', t(to === 'none' ? 'usage.browserUnused' : 'usage.devtoolsUnused', { turns: u.turns })));
    const btn = node('button', 'btn small', t(to === 'none' ? 'usage.browserOff' : 'usage.browserPlaywright'));
    btn.type = 'button';
    btn.addEventListener('click', () => {
        btn.disabled = true;
        send({ type: 'bot_browser_tools', botId: b.id, tools: to }, responsibleMachine(b));
    });
    box.appendChild(btn);
    return box;
}

/** A file's path for a short line: its folder and name (C:\www\CLAUDE.md → www/CLAUDE.md). */
function shortPath(p) {
    const parts = String(p).split(/[\\/]+/).filter(Boolean);
    return parts.slice(-2).join('/');
}

/**
 * What the bot carries into every turn: the measured context of a fresh session's first request, and the parts of the
 * system prompt in tokens estimated from their characters (base-tokens.js), with the MCP servers whose tools weigh too.
 */
function baseBlock(base, b, u) {
    const box = node('div', 'usage-part usage-base');
    const title = node('div', 'usage-part-title', t('usage.base'));
    title.dataset.tip = t('usage.baseHint');
    box.appendChild(title);
    const m = base.measured;
    if (m) {
        const when = new Date(m.at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
        box.appendChild(node('p', 'usage-base-measured', t('usage.baseMeasured', { tokens: k(m.tokens), date: when, model: modelDisplay(m.model, undefined, true) })));
    } else {
        box.appendChild(node('p', 'usage-base-measured', t('usage.baseNotMeasured')));
    }
    // in tokens, estimated from the characters, with the rest of the measurement as the engine's own (wish of the user,
    // 2026-12-15)
    // the skill list as Claude counts it, out of the engine's rest (wish of the user, 2026-12-19)
    // the instruction files as Claude Code loaded and counted them, not their characters (plan
    // 2026-12-21-grundlast-verschlanken.md, 4)
    const parts = baseTokens(base.parts || {}, m?.tokens, m?.skills, m?.memoryFiles);
    const total = parts.reduce((n, r) => n + r.tokens, 0);
    if (parts.some((r) => r.part !== 'engine')) {
        const ul = node('ul', 'usage-base-parts');
        for (const { part: p, tokens } of parts) {
            const share = Math.round((tokens / total) * 100);
            const li = node('li');
            li.dataset.part = p;
            const track = node('span', 'track');
            const fill = node('span', 'fill');
            fill.style.width = `${Math.max(share, 1)}%`;
            track.appendChild(fill);
            li.append(node('span', 'usage-base-name', t(`usage.basePart.${p}`)), track, node('span', 'usage-base-value', t('usage.baseTokens', { n: k(tokens), share })));
            ul.appendChild(li);
        }
        box.appendChild(ul);
    }
    const top = Object.entries(m?.skills || {}).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]).slice(0, 5);
    if (top.length) box.appendChild(node('p', 'usage-base-servers usage-base-skills', t('usage.baseSkillsTop', { list: top.map(([name, n]) => `${name} ${k(n)}`).join(', ') })));
    // each file Claude Code loaded, the biggest first: where a bot gets lighter (a long CLAUDE.md above its folder)
    const files = (m?.memoryFiles || []).filter((f) => f.tokens > 0).sort((x, y) => y.tokens - x.tokens);
    if (files.length) {
        const p = node('p', 'usage-base-servers usage-base-files', t('usage.baseFiles', { list: files.map((f) => `${shortPath(f.path)} ${k(f.tokens)}`).join(', ') }));
        p.title = files.map((f) => `${f.path}: ${f.tokens.toLocaleString(locale())}`).join('\n');
        box.appendChild(p);
    }
    if (base.servers && base.servers.length) box.appendChild(node('p', 'usage-base-servers', t('usage.baseServers', { names: base.servers.join(', ') })));
    const hint = browserHintBlock(b, u, base);
    if (hint) box.appendChild(hint);
    return box;
}

/** The bot's breakdown, folded; null when the machines sent none (older backends). */
function breakdown(botId, u) {
    const base = baseLoads.get(botId);
    if (!u.by && !u.chats && !u.routines && !base) return null;
    const d = node('details', 'usage-detail');
    d.open = open.has(botId);
    d.addEventListener('toggle', () => (d.open ? open.add(botId) : open.delete(botId)));
    d.appendChild(node('summary', '', t('usage.details')));
    d.appendChild(node('p', 'usage-input', inputLine(u)));
    if (base) d.appendChild(baseBlock(base, state.bots.find((x) => x.id === botId), u));
    const by = SOURCES.filter((s) => u.by && u.by[s]).map((s) => [t(`usage.source.${s}`), u.by[s]]);
    const plan = onPlan(botId);
    if (by.length) d.appendChild(sumList(t('usage.bySource'), by, plan, botId));
    const routines = Object.entries(u.routines || {}).sort((a, b) => weightOf(b[1]) - weightOf(a[1]))
        .map(([id, s]) => [(state.routines.find((r) => r.id === id) || {}).name || t('usage.routineGone'), s]);
    if (routines.length) d.appendChild(sumList(t('usage.byRoutine'), routines, plan, botId));
    const chats = Object.entries(u.chats || {}).filter(([id]) => id !== '*').sort((a, b) => weightOf(b[1]) - weightOf(a[1]));
    const rest = { turns: 0 };
    addInto(rest, (u.chats || {})['*']);
    for (const [, s] of chats.slice(CHATS_SHOWN)) addInto(rest, s);
    const shown = chats.slice(0, CHATS_SHOWN).map(([id, s]) => [chatTitle(id), s]);
    if (rest.turns) shown.push([t('usage.otherChats'), rest]);
    if (shown.length) d.appendChild(sumList(t('usage.byChat'), shown, plan, botId));
    return d;
}

/** The costliest turns over all bots; a tap opens the answer in its chat. */
function renderTop(top) {
    const box = document.getElementById('settings-usage-top');
    if (!box) return;
    box.replaceChildren();
    box.hidden = !top.length;
    if (!top.length) return;
    box.append(node('h4', '', t('usage.top')), node('p', 'hint explain', t('usage.topHint')));
    const ol = node('ol', 'usage-top');
    for (const x of top) {
        const li = node('li');
        const b = state.bots.find((y) => y.id === x.botId);
        const when = new Date(x.ts).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        const head = [chatTitle(x.chatId) || (b || {}).name || x.botId, when, t(`usage.source.${x.source}`)].join(' · ');
        const facts = [tokensText(x.usage)];
        if (x.usage.cacheWriteTokens) facts.push(t('usage.cacheWrite', { n: k(x.usage.cacheWriteTokens) }));
        if (x.tools) facts.push(tn('usage.tools', x.tools));
        if (typeof x.quotaPct === 'number') facts.push(t('usage.quotaTurn', { pct: pctText(x.quotaPct), engine: x.plan === 'codex' ? 'Codex' : 'Claude' }));
        else if (x.usage.costUsd && !onPlan(x.botId)) facts.push(`US$ ${x.usage.costUsd.toFixed(2)}`);
        const btn = node('button', 'usage-top-open');
        btn.type = 'button';
        btn.append(node('strong', '', head), node('span', '', facts.join(' · ')));
        btn.addEventListener('click', () => openChat(x.chatId, x.entryId));
        li.appendChild(btn);
        ol.appendChild(li);
    }
    box.appendChild(ol);
}

function renderUsage() {
    monthPicker();
    const { bots: sum, top } = sumUsage(perMachine.values());
    el.usageList.replaceChildren();
    const rows = Object.entries(sum).sort((a, b) => (b[1].costUsd || 0) - (a[1].costUsd || 0) || (b[1].outputTokens || 0) - (a[1].outputTokens || 0));
    if (!rows.length) el.usageList.appendChild(node('li', 'empty-small', t('usage.none')));
    for (const [botId, u] of rows) {
        const li = node('li');
        li.dataset.bot = botId;
        const text = node('div', 'd-text');
        const b = state.bots.find((x) => x.id === botId);
        const plan = onPlan(botId);
        text.append(node('strong', '', (b || {}).name || botId), node('span', '', usageText(u, plan)));
        // this week's share of each plan's quota (the current window only, not the month)
        const shares = month === thisMonth() ? weekShare.get(botId) : null;
        for (const [engine, pct] of Object.entries(shares || {})) {
            text.append(node('span', 'usage-week-share', t('usage.weekShare', { pct: pctText(pct), engine: engine === 'codex' ? 'Codex' : 'Claude' })));
        }
        // the model hint judges the running month only
        const hint = b && month === thisMonth() ? botHintBlock(b, u) : null;
        if (hint) text.append(hint);
        const more = breakdown(botId, u);
        if (more) text.append(more);
        li.appendChild(text);
        el.usageList.appendChild(li);
    }
    renderTop(top);
    weekReport();
    showFocusBot();
}

/**
 * A small model for the weekly report: Claude's Haiku where the machine lists it, else one step smaller than the
 * bot's model; '' (as the bot) when its engine has no smaller one.
 * @param {string} botId
 */
function reportModel(botId) {
    const own = modelOf(botId);
    const models = modelsOfChat(botId);
    if (engineOfModel(own) === 'claude' && models.some((m) => m.value === 'haiku')) return 'haiku';
    return smallerModel(own, models) || '';
}

/**
 * "Set up the weekly report": the bots to choose from, and those that have it, each with its state and next run and a
 * tap opening it. Drawn again when the routines change, so a report just saved shows at once (wish of the user,
 * 2026-12-11); the button then says "Open" for a bot that has it.
 */
export function weekReport() {
    const pick = /** @type {HTMLSelectElement | null} */ (document.getElementById('usage-week-bot'));
    const go = document.getElementById('usage-week-setup');
    const has = document.getElementById('usage-week-has');
    if (!pick || !go || !has) return;
    const bots = [...state.bots].sort((a, b) => a.name.localeCompare(b.name, locale()));
    const chosen = pick.value;
    pick.replaceChildren(...bots.map((b) => {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', b.name));
        o.value = b.id;
        return o;
    }));
    if (bots.some((b) => b.id === chosen)) pick.value = chosen;
    const existing = state.routines.filter((r) => r.check === USAGE_WEEK_CHECK);
    // a bot that has it is the one chosen at first
    if (!chosen && existing.length && bots.some((b) => b.id === existing[0].botId)) pick.value = existing[0].botId;
    has.hidden = !existing.length;
    has.replaceChildren(...existing.map((r) => {
        const name = (state.bots.find((b) => b.id === r.botId) || {}).name || r.botId;
        const when = r.pending ? t(r.declined ? 'routine.declined' : 'routine.pending') : !r.enabled ? t('routine.paused') : r.nextRun ? t('routine.next', { time: runTime(r.nextRun) }) : '';
        const li = node('li');
        const k = node('button', 'link', t('usage.weekHas', { bot: name }));
        k.type = 'button';
        k.addEventListener('click', () => openRoutineEditor(r));
        li.append(k);
        if (when) li.append(node('span', 'hint', ` · ${when}`));
        return li;
    }));
    const label = () => { go.textContent = t(existing.some((r) => r.botId === pick.value) ? 'usage.weekOpen' : 'usage.weekSetup'); };
    label();
    pick.onchange = label;
    go.onclick = () => {
        const botId = pick.value;
        if (!botId) return;
        const mine = existing.find((r) => r.botId === botId);
        if (mine) return openRoutineEditor(mine);
        openRoutineEditor(null, false, {
            botId, name: t('usage.weekName'), cron: '0 8 * * 1', prompt: t('usage.weekPrompt'),
            check: USAGE_WEEK_CHECK, model: reportModel(botId),
        });
    };
}
