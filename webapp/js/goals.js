/* OpenFolk web app: the goals above the board of the tab "Tasks" (board.js; wish of the user, 2026-12-30). They come from
   the goals.md of the bots' folders with each `tasks` frame (local/src/goals-file.ts); the app only shows them. A tap on
   a goal filters the board to the cards that pay into it ("🎯 key" in the tasks.md) and unfolds its quarters; "Without a
   goal" shows the cards that pay into none. */
import { el, node, state, storage } from './core.js';
import { locale, t, tn } from './i18n.js';
import { openFileOf } from './files.js';
import { bot } from './e2e.js';
import { closeGitPage } from './menus.js';
import { taskFiles } from './todos.js';

/** @typedef {{ target?: number, actual?: number }} GoalValue */
/** @typedef {GoalValue & { key: string, name: string, year?: number, unit?: string, atMost?: boolean, quarters: GoalValue[], asOf?: string, note?: string, problems?: string[] }} Goal */
/** @typedef {{ botId: string, file: string, goal: Goal }} GoalOf */

const FOLD_KEY = 'openfolk.goalsFolded';
/** The filter "Without a goal"; no key looks like that. */
export const NO_GOAL = '-';

/** The goal the board is filtered to: its key in lower case, NO_GOAL, or '' for every card; for this page load. */
let filter = '';
export const goalFilter = () => filter;
/** @param {string} key */
export function setGoalFilter(key) { filter = key.toLowerCase(); }

/** Runs fn without the filter by goal. @template T @param {() => T} fn @returns {T} */
export function withoutGoal(fn) {
    const keep = filter;
    filter = '';
    try {
        return fn();
    } finally {
        filter = keep;
    }
}

/**
 * Every goal of all folders, in the order of the bots and files. Bots of one folder share its file, also from two
 * machines that both have it: there the one with the later day counts. A past year goes once there is a newer one.
 * @returns {GoalOf[]}
 */
export function allGoals() {
    /** @type {Map<string, GoalOf>} */
    const by = new Map();
    for (const b of state.bots) {
        const f = taskFiles.get(b.id);
        for (const goal of f?.goals || []) {
            const id = `${String(b.folder || b.id).toLowerCase().replace(/[\\/]+$/, '')}|${goal.key.toLowerCase()}|${goal.year || ''}`;
            const had = by.get(id);
            if (!had || (goal.asOf || '') > (had.goal.asOf || '')) by.set(id, { botId: b.id, file: f?.goalsFile || '', goal });
        }
    }
    const all = [...by.values()];
    const now = new Date().getFullYear();
    const current = all.filter((g) => !g.goal.year || g.goal.year >= now);
    return current.length ? current : all;
}

/** The goals to choose from for a task, one per key; the key as its goals.md writes it. @returns {[string, string][]} */
export function goalOptions() {
    /** @type {Map<string, [string, string]>} */
    const by = new Map();
    for (const { goal } of allGoals()) if (!by.has(goal.key.toLowerCase())) by.set(goal.key.toLowerCase(), [goal.key, goal.name]);
    return [...by.values()];
}

/** The goals of a task that exist; a key no goals.md knows pays into nothing. @param {{ goals?: string[] }} item @param {Set<string>} known */
const paysInto = (item, known) => (item.goals || []).map((k) => k.toLowerCase()).filter((k) => known.has(k));

/** The known keys, lower case. */
export const goalKeys = () => new Set(allGoals().map((g) => g.goal.key.toLowerCase()));

/**
 * Whether a task passes the filter. A point of ask_user is a question of a bot, no work of its own: it is not among
 * the ones without a goal. @param {{ goals?: string[], todo?: string }} item @param {Set<string>} known goalKeys()
 */
export function inGoal(item, known) {
    if (!filter) return true;
    if (filter === NO_GOAL) return !item.todo && !paysInto(item, known).length;
    return paysInto(item, known).includes(filter);
}

/** The quarter to show, 0 to 3: today's, before the goal's year its first, after it its last. @param {number} [year] */
function quarterOf(year) {
    const now = new Date();
    if (year && now.getFullYear() < year) return 0;
    if (year && now.getFullYear() > year) return 3;
    return Math.floor(now.getMonth() / 3);
}

/** @param {number | undefined} n */
const num = (n) => (n === undefined ? '–' : n.toLocaleString(locale(), { maximumFractionDigits: 2 }));

/** One line: label, bar and "actual / target unit"; null without either value. @param {string} label @param {GoalValue} v @param {Goal} goal */
function line(label, v, goal) {
    if (v.target === undefined && v.actual === undefined) return null;
    const row = node('span', 'goal-line');
    row.appendChild(node('span', 'goal-label', label));
    const bar = node('span', 'goal-bar');
    bar.setAttribute('aria-hidden', 'true');
    const both = v.target !== undefined && v.actual !== undefined;
    if (both) {
        const { target = 0, actual = 0 } = v;
        const share = target > 0 ? actual / target : goal.atMost ? (actual > target ? 1 : 0) : 1;
        const fill = node('i', goal.atMost && actual > target ? 'over' : goal.atMost || actual >= target ? 'reached' : '');
        fill.style.width = `${Math.max(0, Math.min(1, share)) * 100}%`;
        bar.appendChild(fill);
        if (!goal.atMost && target > 0) row.title = `${Math.floor(share * 100)} %`;
    }
    const unit = goal.unit ? ` ${goal.unit}` : '';
    const text = v.target === undefined ? num(v.actual) : `${num(v.actual)} / ${goal.atMost ? '≤ ' : ''}${num(v.target)}`;
    row.append(bar, node('span', 'goal-value', text + unit));
    return row;
}

/** @param {string} day */
const dayText = (day) => new Date(`${day}T00:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', year: 'numeric' });

/** @param {string} cls @param {boolean} on @param {string} key @param {() => void} changed */
function pick(cls, on, key, changed) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls + (on ? ' on' : '')));
    b.type = 'button';
    b.dataset.goal = key;
    b.setAttribute('aria-pressed', String(on));
    b.addEventListener('click', () => {
        setGoalFilter(on ? '' : key);
        changed();
    });
    return b;
}

/** @param {GoalOf} g @param {number} open its open cards @param {() => void} changed */
function goalCard({ goal }, open, changed) {
    const card = pick('goal-card', filter === goal.key.toLowerCase(), goal.key, changed);
    const top = node('span', 'goal-top');
    top.append(node('span', 'goal-name', goal.name), node('span', 'task-badge goal', goal.key));
    card.appendChild(top);
    const q = quarterOf(goal.year);
    for (const l of [line(goal.year ? String(goal.year) : t('goals.year'), goal, goal), line(`Q${q + 1}`, goal.quarters[q] || {}, goal)]) if (l) card.appendChild(l);
    if (goal.problems?.length) card.appendChild(node('span', 'goal-problem', t('goals.unreadable', { fields: goal.problems.join(', ') })));
    const foot = node('span', 'goal-foot');
    foot.append(node('span', '', goal.asOf ? t('goals.asOf', { date: dayText(goal.asOf) }) : t(goal.actual === undefined ? 'goals.noValue' : 'goals.noDate')), node('span', '', tn('goals.open', open)));
    card.appendChild(foot);
    return card;
}

/** Under the goals: the quarters and the note of the one picked, and its file. @param {GoalOf} g */
function detail({ botId, file, goal }) {
    const box = node('div', 'goal-detail');
    box.appendChild(node('strong', '', goal.name));
    goal.quarters.forEach((v, i) => {
        const l = line(`Q${i + 1}`, v, goal);
        if (l) box.appendChild(l);
    });
    if (goal.note) box.appendChild(node('p', '', goal.note));
    const open = /** @type {HTMLButtonElement} */ (node('button', 'link goal-file', t('goals.openFile', { file, bot: bot(botId)?.name || botId })));
    open.type = 'button';
    open.addEventListener('click', () => {
        closeGitPage();
        openFileOf(botId, file);
    });
    box.appendChild(open);
    return box;
}

/**
 * Draws the block above the board; hidden without a goals.md. On a phone it starts folded, so the board stays in
 * sight; folded, its head still names the filter.
 * @param {{ col: string, item: { goals?: string[], todo?: string } }[]} cards the board's cards without the filter by goal
 * @param {() => void} changed after a tap on a goal
 */
export function renderGoals(cards, changed) {
    const goals = allGoals();
    el.goalsBlock.hidden = !goals.length;
    if (!goals.length) {
        el.goalsBlock.replaceChildren();
        return;
    }
    const known = goalKeys();
    const open = cards.filter((c) => c.col !== 'done');
    const saved = storage.get(FOLD_KEY);
    const phone = matchMedia('(max-width: 760px)').matches;
    const folded = saved ? saved === '1' : phone;
    const active = document.activeElement instanceof HTMLElement && el.goalsBlock.contains(document.activeElement) ? document.activeElement.dataset.goal : undefined;
    const scroll = el.goalsBlock.querySelector('.goals-body')?.scrollTop || 0;

    const head = node('div', 'goals-head');
    const fold = /** @type {HTMLButtonElement} */ (node('button', 'task-block-head'));
    fold.type = 'button';
    fold.dataset.goal = '#fold';
    fold.setAttribute('aria-expanded', String(!folded));
    const years = [...new Set(goals.map((g) => g.goal.year).filter(Boolean))];
    fold.append(node('span', 'task-block-name', years.length === 1 ? `${t('goals.title')} ${years[0]}` : t('goals.title')), node('span', 'task-block-count', String(goals.length)));
    fold.insertAdjacentHTML('beforeend', '<svg class="agent-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');
    fold.addEventListener('click', () => {
        storage.set(FOLD_KEY, folded ? '0' : '1');
        changed();
    });
    head.appendChild(fold);
    const picked = goals.find((g) => g.goal.key.toLowerCase() === filter);
    if (filter) {
        const name = picked ? picked.goal.name : t('goals.none');
        const clear = /** @type {HTMLButtonElement} */ (node('button', 'goal-clear', name));
        clear.type = 'button';
        clear.title = t('goals.clear');
        clear.setAttribute('aria-label', `${name}: ${t('goals.clear')}`);
        clear.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>');
        clear.addEventListener('click', () => {
            setGoalFilter('');
            changed();
        });
        head.appendChild(clear);
    }
    const parts = [head];
    if (!folded) {
        const body = node('div', 'goals-body');
        const grid = node('div', 'goals-grid');
        // on a phone only the picked one stays, so its cards come right below it; the cross brings the others back
        const only = phone && !!filter;
        for (const g of goals) if (!only || g === picked) grid.appendChild(goalCard(g, open.filter((c) => paysInto(c.item, known).includes(g.goal.key.toLowerCase())).length, changed));
        const none = pick('goal-card goal-none', filter === NO_GOAL, NO_GOAL, changed);
        none.append(node('span', 'goal-name', t('goals.none')), node('span', 'goal-foot', tn('goals.open', open.filter((c) => !c.item.todo && !paysInto(c.item, known).length).length)));
        if (!only || !picked) grid.appendChild(none);
        body.appendChild(grid);
        if (picked) body.appendChild(detail(picked));
        parts.push(body);
    }
    el.goalsBlock.replaceChildren(...parts);
    const body = el.goalsBlock.querySelector('.goals-body');
    if (body) body.scrollTop = scroll;
    if (active) (/** @type {HTMLElement | null} */ (el.goalsBlock.querySelector(`[data-goal="${CSS.escape(active)}"]`)))?.focus({ preventScroll: true });
}

/** The goals a card pays into, as badges; one no goals.md knows is marked. @param {{ goals?: string[] }} item */
export function goalBadges(item) {
    if (!item.goals?.length) return [];
    const names = new Map(goalOptions().map(([k, name]) => [k.toLowerCase(), [k, name]]));
    return item.goals.map((k) => {
        const goal = names.get(k.toLowerCase());
        const badge = node('span', 'task-badge goal' + (goal ? '' : ' unknown'), goal ? goal[0] : k);
        badge.title = goal ? t('goals.paysInto', { goal: goal[1] }) : t('goals.unknown', { key: k });
        return badge;
    });
}
