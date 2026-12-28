/*
 * OpenFolk web app: the routines of all bots as one plan, a tab of "Agents" next to the team map (wish of the user,
 * 2026-12-23). On a wide screen a timetable of the week: the days as columns, a row per hour in which something runs,
 * every run a chip with the bot's picture in the colour of the routine's state. On a phone the same as an agenda of
 * the next seven days. Routines that run many times a day stand once in a band of their own, so they do not flood the
 * plan; those without a schedule (a webhook, a trigger) under "On demand". A tap opens the routine's editor.
 *
 * The times are computed here from the cron expression, which is in the local time of the bot's machine: the plan
 * assumes this device is in the same time zone. "Up next" takes the backend's own `nextRun`.
 */
import { locale, t, tn } from './i18n.js';
import { $, node, state } from './core.js';
import { bot, fillAvatar } from './e2e.js';
import { showPage } from './menus.js';
import { RUN_STATUS, cronText, runTime, triggerText } from './editors.js';
import { openRoutine } from './list.js';

/** More runs than this on one day: the routine stands in the band "Throughout the day" instead of the hours. */
const FREQUENT = 4;
const UP_NEXT = 4;
const RANGES = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];

/** '' = every bot. */
let filter = '';
/** What the page showed when it was drawn last. */
let drawn = '';
let timer = 0;

const page = () => $('routines-page');
const isOpen = () => !$('git-page').hidden && $('git-page').dataset.page === 'routines';
const narrow = () => window.innerWidth <= 760;

// ---------------------------------------------------------------- Cron (as local/src/cron.ts)

/** One field as the set of its values; null when it is not valid. */
function cronField(text, min, max) {
    const values = new Set();
    for (const part of text.split(',')) {
        const [range, stepText] = part.split('/');
        const step = stepText ? Number(stepText) : 1;
        if (!Number.isInteger(step) || step < 1) return null;
        let from, to;
        if (range === '*') [from, to] = [min, max];
        else if (range.includes('-')) [from, to] = range.split('-').map(Number);
        else { from = Number(range); to = stepText ? max : from; }
        if (!Number.isInteger(from) || !Number.isInteger(to) || from < min || to > max || from > to) return null;
        for (let v = from; v <= to; v += step) values.add(v);
    }
    return values;
}

/**
 * The minutes of the day at which `cron` runs on `date`, ascending; null for an expression that is not valid.
 * @param {string} cron @param {Date} date @returns {number[] | null}
 */
export function cronTimes(cron, date) {
    const parts = cron.trim().split(/\s+/);
    if (parts.length !== 5) return null;
    const sets = parts.map((p, i) => cronField(p, RANGES[i][0], RANGES[i][1]));
    if (sets.some((s) => !s)) return null;
    const [min, hour, day, month, wday] = sets;
    if (wday.has(7)) wday.add(0);
    if (!month.has(date.getMonth() + 1)) return [];
    const dayAny = parts[2] === '*', wdayAny = parts[4] === '*';
    const dayOk = day.has(date.getDate()), wdayOk = wday.has(date.getDay());
    // as in classic cron: with both day and weekday restricted, one of them is enough
    if (!(dayAny && wdayAny ? true : dayAny ? wdayOk : wdayAny ? dayOk : dayOk || wdayOk)) return [];
    const times = [];
    for (const h of [...hour].sort((a, b) => a - b)) for (const m of [...min].sort((a, b) => a - b)) times.push(h * 60 + m);
    return times;
}

// ---------------------------------------------------------------- The model

/** The state a chip shows: waiting for approval and paused before what the last run said. */
function statusOf(r) {
    if (r.pending) return 'pending';
    if (!r.enabled) return 'paused';
    return r.lastStatus === 'error' ? 'error' : r.lastStatus === 'running' ? 'running' : r.lastStatus ? 'ok' : 'fresh';
}

const dayStart = (d, add = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add);

/**
 * The plan over `days`: per routine its runs on each day; `timed` in the hours, `frequent` in the band, `demand`
 * without a schedule (or with one this page cannot read).
 */
function planModel(routines, days) {
    const timed = [], frequent = [], demand = [];
    for (const r of routines) {
        const times = r.cron ? days.map((d) => cronTimes(r.cron, d)) : null;
        if (!times || times.includes(null)) demand.push({ r });
        else if (Math.max(...times.map((x) => x.length)) > FREQUENT) frequent.push({ r, times });
        else timed.push({ r, times });
    }
    return { timed, frequent, demand };
}

const shown = () => state.routines.filter((r) => bot(r.botId) && (!filter || r.botId === filter));

// ---------------------------------------------------------------- Drawing

const clock = (minutes) => new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

/** What a routine says about itself in a tooltip and under its name: bot, schedule in words, state, last run. */
function about(r) {
    const parts = [bot(r.botId)?.name || '', r.cron ? cronText(r.cron) : r.trigger ? triggerText(r.trigger) : t('routine.onlyHook')];
    if (r.pending) parts.push(t(r.declined ? 'routine.declined' : 'routine.pending'));
    else if (!r.enabled) parts.push(t('routine.paused'));
    if (r.lastRun) parts.push(`${t('routine.lastRun', { time: runTime(r.lastRun) })}${r.lastStatus ? ` (${t(RUN_STATUS[r.lastStatus] || r.lastStatus)})` : ''}`);
    return parts.filter(Boolean).join(' · ');
}

function avatarOf(r) {
    const a = node('span', 'avatar rp-avatar');
    fillAvatar(a, bot(r.botId), r.botId);
    return a;
}

/** A run in the timetable: picture, time, name. */
function chip(r, time = '', past = false) {
    const b = node('button', `rp-chip ${statusOf(r)}${past ? ' past' : ''}`);
    b.type = 'button';
    b.dataset.routine = r.id;
    b.title = `${r.name} · ${about(r)}`;
    b.append(avatarOf(r));
    if (time) b.append(node('span', 'rp-time', time));
    b.append(node('span', 'rp-name', r.name));
    return b;
}

/** A line of the agenda and of "Up next": time, picture, name with the bot below, the state as a dot. */
function row(r, time, sub, past = false) {
    const b = node('button', `rp-row ${statusOf(r)}${past ? ' past' : ''}`);
    b.type = 'button';
    b.dataset.routine = r.id;
    const text = node('span', 'rp-text');
    text.append(node('strong', '', r.name), node('span', 'rp-sub', sub));
    const dot = node('span', 'rp-dot');
    dot.title = t(statusLabel(statusOf(r)));
    b.append(node('span', 'rp-time', time), avatarOf(r), text, dot);
    return b;
}

const statusLabel = (s) => (s === 'pending' ? 'routine.pending' : s === 'paused' ? 'routine.paused' : s === 'fresh' ? 'rplan.fresh' : RUN_STATUS[s] || s);

function section(title, cls, ...content) {
    const s = node('section', `rp-section ${cls}`);
    s.append(node('h3', '', title), ...content);
    return s;
}

/** The numbers above the plan and the choice of one bot. */
function head(all) {
    const h = node('div', 'rp-head');
    const list = filter ? all.filter((r) => r.botId === filter) : all;
    const count = (f) => list.filter(f).length;
    const sum = node('div', 'rp-sum');
    sum.append(node('strong', '', tn('rplan.sum', list.length)));
    const add = (n, cls, text) => { if (n) sum.append(node('span', `rp-tag ${cls}`, text)); };
    add(count((r) => statusOf(r) === 'error'), 'error', tn('rplan.errors', count((r) => statusOf(r) === 'error')));
    add(count((r) => statusOf(r) === 'pending'), 'pending', t('rplan.pending', { n: count((r) => statusOf(r) === 'pending') }));
    add(count((r) => statusOf(r) === 'paused'), 'paused', t('rplan.paused', { n: count((r) => statusOf(r) === 'paused') }));
    h.append(sum);
    const bots = [...new Set(all.map((r) => r.botId))].map((id) => bot(id)).sort((a, b) => a.name.localeCompare(b.name));
    if (bots.length > 1 || filter) {
        const select = /** @type {HTMLSelectElement} */ (node('select', 'rp-filter'));
        select.id = 'routines-filter';
        select.ariaLabel = t('rplan.filter');
        select.append(new Option(t('rplan.allBots'), ''), ...bots.map((b) => new Option(`${b.name} (${all.filter((r) => r.botId === b.id).length})`, b.id)));
        select.value = filter;
        select.addEventListener('change', () => { filter = select.value; render(); });
        h.append(select);
    }
    return h;
}

/** The next runs as the backend computed them, soonest first. */
function upNext(list) {
    const next = list.filter((r) => r.enabled && !r.pending && r.nextRun).sort((a, b) => a.nextRun.localeCompare(b.nextRun)).slice(0, UP_NEXT);
    if (!next.length) return null;
    const box = node('div', 'rp-next');
    box.append(...next.map((r) => row(r, runTime(r.nextRun), bot(r.botId)?.name || '')));
    return section(t('rplan.next'), 'next', box);
}

const dayName = (d, now) => {
    const diff = Math.round((dayStart(d).getTime() - dayStart(now).getTime()) / 86400000);
    const date = d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });
    if (diff === 0) return `${t('rplan.today')}, ${date}`;
    if (diff === 1) return `${t('rplan.tomorrow')}, ${date}`;
    return d.toLocaleDateString(locale(), { weekday: 'long', day: '2-digit', month: '2-digit' });
};

/** The timetable: Monday to Sunday of this week, the band of the frequent ones, then a row per hour in use. */
function week(list, now) {
    const monday = dayStart(now, -((now.getDay() + 6) % 7));
    const days = Array.from({ length: 7 }, (_, i) => dayStart(monday, i));
    const model = planModel(list, days);
    const today = days.findIndex((d) => d.toDateString() === now.toDateString());
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const grid = node('div', 'rp-week');
    const cell = (cls, i) => node('div', `${cls}${i === today ? ' today' : ''}`);
    grid.append(node('div', 'rp-corner'));
    days.forEach((d, i) => {
        const h = cell('rp-day', i);
        h.append(node('strong', '', d.toLocaleDateString(locale(), { weekday: 'short' })), node('span', '', d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' })));
        grid.append(h);
    });
    if (model.frequent.length) {
        grid.append(node('div', 'rp-hour band', t('rplan.frequent')));
        days.forEach((_, i) => {
            const c = cell('rp-cell band', i);
            c.append(...model.frequent.filter((x) => x.times[i].length).map((x) => chip(x.r)));
            grid.append(c);
        });
    }
    const hours = [...new Set(model.timed.flatMap((x) => x.times.flat().map((m) => Math.floor(m / 60))))].sort((a, b) => a - b);
    let marked = today < 0;
    const mark = () => {
        marked = true;
        const line = node('div', 'rp-now');
        line.style.setProperty('--day', String(today));
        line.append(node('span', '', t('rplan.now', { time: clock(nowMin) })));
        grid.append(line);
    };
    for (const hour of hours) {
        // the line of "now" before the first hour that is still to come
        if (!marked && hour > now.getHours()) mark();
        grid.append(node('div', 'rp-hour', clock(hour * 60)));
        days.forEach((_, i) => {
            const c = cell('rp-cell', i);
            const runs = model.timed.flatMap((x) => x.times[i].filter((m) => Math.floor(m / 60) === hour).map((m) => ({ r: x.r, m })))
                .sort((a, b) => a.m - b.m || a.r.name.localeCompare(b.r.name));
            c.append(...runs.map((x) => chip(x.r, clock(x.m), i < today || (i === today && x.m < nowMin))));
            grid.append(c);
        });
    }
    if (!marked && hours.length) mark();
    const parts = [grid];
    if (!hours.length && !model.frequent.length) parts.push(node('p', 'empty-small', t('rplan.noSchedule')));
    return [section(t('rplan.week'), 'week', ...parts), demandSection(model.demand)];
}

/** The agenda of a phone: the frequent ones once, then the next seven days with their runs. */
function agenda(list, now) {
    const days = Array.from({ length: 7 }, (_, i) => dayStart(now, i));
    const model = planModel(list, days);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const out = [];
    if (model.frequent.length) {
        const box = node('div', 'rp-list');
        box.append(...model.frequent.map((x) => row(x.r, '', `${bot(x.r.botId)?.name || ''} · ${cronText(x.r.cron)}`)));
        out.push(section(t('rplan.frequent'), 'frequent', box));
    }
    days.forEach((d, i) => {
        const runs = model.timed.flatMap((x) => x.times[i].map((m) => ({ r: x.r, m }))).sort((a, b) => a.m - b.m || a.r.name.localeCompare(b.r.name));
        if (!runs.length) return;
        const box = node('div', 'rp-list');
        box.append(...runs.map((x) => row(x.r, clock(x.m), bot(x.r.botId)?.name || '', i === 0 && x.m < nowMin)));
        out.push(section(dayName(d, now), i === 0 ? 'day today' : 'day', box));
    });
    out.push(demandSection(model.demand));
    return out;
}

function demandSection(demand) {
    if (!demand.length) return null;
    const box = node('div', 'rp-list');
    box.append(...demand.map((x) => row(x.r, '', `${bot(x.r.botId)?.name || ''} · ${x.r.cron ? cronText(x.r.cron) : x.r.trigger ? triggerText(x.r.trigger) : t('routine.onlyHook')}`)));
    return section(t('rplan.onDemand'), 'demand', box);
}

function legend() {
    const l = node('div', 'rp-legend');
    for (const s of ['ok', 'error', 'running', 'paused', 'pending']) {
        const item = node('span', `rp-key ${s}`);
        item.append(node('span', 'rp-dot'), t(statusLabel(s)));
        l.append(item);
    }
    return l;
}

function render() {
    const all = state.routines.filter((r) => bot(r.botId));
    if (filter && !all.some((r) => r.botId === filter)) filter = '';
    const list = shown();
    const now = new Date();
    drawn = signature(now);
    const parts = [];
    if (!all.length) parts.push(node('p', 'empty-small', t('rplan.empty')));
    else parts.push(head(all), upNext(list), ...(narrow() ? agenda(list, now) : week(list, now)), legend());
    page().replaceChildren(...parts.filter(Boolean));
}

/** Everything the plan shows, to the minute: the page is drawn anew only when this changes. */
function signature(now) {
    const routines = state.routines.map((r) => [r.id, r.botId, r.name, r.cron, r.enabled, r.pending || '', r.lastStatus || '', r.lastRun || '', r.nextRun || '', r.trigger || '', !!r.hook]);
    const bots = state.bots.map((b) => [b.id, b.name, (b.avatar || '').length]);
    return JSON.stringify([routines, bots, filter, narrow(), locale(), Math.floor(now.getTime() / 60000)]);
}

/** The routines, the bots or the minute changed. */
export function refreshRoutinePlan() {
    if (!isOpen()) return;
    if (signature(new Date()) !== drawn) render();
}

/** The tab "Routines" of "Agents"; `botId` shows one bot's routines only (the clock on the team map). */
export function openRoutinesPage(botId = '') {
    filter = botId;
    showPage('routines', false);
    $('git-sub').textContent = '';
    render();
    page().scrollTop = 0;
    // the line of "now" and what is past follow the clock while the page is open, and only then
    clearInterval(timer);
    timer = window.setInterval(() => { if (isOpen()) refreshRoutinePlan(); else clearInterval(timer); }, 30000);
}

export function setupRoutinePlan() {
    page().addEventListener('click', (ev) => {
        const b = /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('[data-routine]') : null);
        const r = b && state.routines.find((x) => x.id === b.dataset.routine);
        if (r) openRoutine(r);
    });
    window.addEventListener('resize', refreshRoutinePlan);
}
