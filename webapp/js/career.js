/* OpenFolk web app: a bot's CV from the work it got done (plan 2026-12-23-gamification.md, stage 2): the block on its
   page with level, numbers and milestones, and the levels as dots in the team map. The backend counts and decides
   (local/src/career.ts); here it is only shown. */
import { el, node, state } from './core.js';
import { locale, t, tn } from './i18n.js';
import { send, upper, wearLevels } from './e2e.js';

/** @typedef {{ tasks?: number, routinesOk?: number, routinesFailed?: number, routinesSkipped?: number, missions?: number, milestones?: number, facts?: number, jobs?: number, workMs?: number }} Counts */
/** @typedef {{ since?: string, level: number, progress?: number, counts: Counts, bestStreak?: number, milestones: { id: string, at?: string }[], next?: { id: string, value: number, goal: number }, days?: Day[], machines?: string[] }} Career */
/** @typedef {{ day: string, points: number, counts: Counts }} Day */

export const LEVEL_MAX = 5;
export const levelName = (/** @type {number} */ n) => t(`career.level.${Math.min(LEVEL_MAX, Math.max(1, n))}`);
const day = (/** @type {string} */ iso) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

/** The level as five dots, named in the tooltip. @param {number} level */
export function levelDots(level) {
    const s = node('span', 'level-dots');
    s.title = levelName(level);
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', levelName(level));
    for (let i = 1; i <= LEVEL_MAX; i++) s.appendChild(node('i', i <= level ? 'on' : ''));
    return s;
}

/** Another bot's page opens: the block goes until its answer is there (a backend before it sends none). */
export function hideCareer() {
    el.infoSwitches.before(el.infoFacts);
    el.infoCareer.hidden = true;
    el.infoCareerCard.replaceChildren();
}

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/** A thin bar filled to a share. @param {number} pct */
function track(pct) {
    const bar = node('span', 'career-track');
    const fill = node('span');
    fill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    bar.append(fill);
    return bar;
}

/** What got done, as number and name; nothing for what did not happen. @param {Counts} n @returns {[string, number][]} */
const figuresOf = (n) => /** @type {[string, number][]} */ ([['tasks', n.tasks || 0], ['routines', n.routinesOk || 0], ['missions', n.missions || 0], ['facts', n.facts || 0], ['jobs', n.jobs || 0]]);

const CALENDAR_WEEKS = 9;

/**
 * The last weeks as squares, a column per week from Monday on, the darker the more got done, measured by the bot's own
 * best day. A tap on a day says what it was; without one the best day stands there.
 * @param {Day[]} days
 */
function calendar(days) {
    const byDay = new Map(days.map((d) => [d.day, d]));
    const at = new Date();
    at.setHours(12, 0, 0, 0);
    const today = at.toLocaleDateString('sv');
    at.setDate(at.getDate() - (at.getDay() + 6) % 7 - (CALENDAR_WEEKS - 1) * 7);
    /** @type {string[]} */
    const shown = [];
    for (; at.toLocaleDateString('sv') <= today; at.setDate(at.getDate() + 1)) shown.push(at.toLocaleDateString('sv'));
    const active = shown.flatMap((iso) => byDay.get(iso) || []);
    const best = active.reduce((/** @type {Day | undefined} */ a, d) => (!a || d.points > a.points ? d : a), undefined);

    const box = node('div', 'career-calendar');
    const grid = node('div', 'career-days');
    const summary = tn('career.activeDays', active.length, { weeks: CALENDAR_WEEKS });
    grid.setAttribute('role', 'img');
    grid.setAttribute('aria-label', summary);
    const said = node('div', 'career-day');
    said.setAttribute('aria-live', 'polite');
    const what = (/** @type {string} */ iso) => {
        const d = byDay.get(iso);
        return d ? figuresOf(d.counts).filter(([, v]) => v).map(([k, v]) => `${v.toLocaleString(locale())} ${tn(`career.n.${k}`, v)}`).join(', ') || t('career.dayMission') : t('career.dayNone');
    };
    const say = (/** @type {string} */ iso, /** @type {string} */ label) => said.replaceChildren(node('strong', '', label), node('span', 'hint', what(iso)));
    for (const iso of shown) {
        const cell = node('i');
        cell.dataset.day = iso;
        const d = byDay.get(iso);
        if (d && best) cell.dataset.much = String(Math.ceil(d.points / best.points * 4));
        cell.title = `${day(iso)}: ${what(iso)}`;
        grid.append(cell);
    }
    grid.addEventListener('click', (ev) => {
        const cell = /** @type {HTMLElement} */ (ev.target);
        if (!cell.dataset.day) return;
        grid.querySelector('.on')?.classList.remove('on');
        cell.classList.add('on');
        say(cell.dataset.day, day(cell.dataset.day));
    });
    if (best) say(best.day, t('career.bestDay', { date: day(best.day) }));
    const side = node('div', 'career-calendar-text');
    side.append(node('span', 'hint', summary), said);
    box.append(grid, side);
    return box;
}

/** @param {Career | undefined} c */
export function renderCareer(c) {
    el.infoCareer.hidden = !c;
    if (!c) return;
    // the level as a number in a ring that fills on the way to the next one; full at the last
    const head = node('div', 'career-head');
    const ring = node('span', 'career-ring');
    ring.style.setProperty('--pct', String(c.progress ?? 100));
    ring.title = `${t('career.level')} ${c.level}. ${t('career.frame')}`;
    ring.append(node('span', '', String(c.level)));
    const who = node('div', 'career-who');
    const name = node('div', 'career-level');
    name.append(node('strong', '', levelName(c.level)), levelDots(c.level));
    who.append(name);
    if (c.progress !== undefined) {
        const to = node('span', 'hint', t('career.toNext', { pct: c.progress, level: levelName(c.level + 1) }));
        to.title = t('career.pointsTip');
        who.append(to);
    }
    if (c.since) who.append(node('span', 'hint', t('career.since', { date: day(c.since) })));
    head.append(ring, who);
    const out = [head];
    const n = c.counts;
    const hours = Math.floor((n.workMs || 0) / 3600_000);
    /** @type {[string, number][]} */
    const figures = [...figuresOf(n), ['hours', hours]];
    const grid = node('dl', 'career-figures');
    for (const [k, v] of figures) {
        // tasks always, so a new bot's block is not empty
        if (!v && k !== 'tasks') continue;
        const cell = node('div');
        cell.append(node('dd', '', v.toLocaleString(locale())), node('dt', '', tn(`career.n.${k}`, v)));
        grid.append(cell);
    }
    out.push(grid);
    // a backend before it sends no days
    if (c.days) out.push(calendar(c.days));
    if (c.milestones.length) {
        const ul = node('ul', 'career-milestones');
        ul.setAttribute('aria-label', t('career.milestones'));
        // the latest first; those without a day after them
        for (const m of [...c.milestones].sort((a, b) => (b.at || '').localeCompare(a.at || ''))) {
            const li = node('li');
            const mark = node('i');
            mark.innerHTML = CHECK;
            li.append(node('span', '', t(`career.ms.${m.id}`)), mark);
            if (m.at) li.title = day(m.at);
            ul.append(li);
        }
        out.push(ul);
    }
    if (c.next) {
        const next = node('div', 'career-next');
        next.append(node('span', 'hint', t('career.next', { what: t(`career.ms.${c.next.id}`), value: c.next.value.toLocaleString(locale()), goal: c.next.goal.toLocaleString(locale()) })), track(c.next.goal ? c.next.value / c.next.goal * 100 : 0));
        out.push(next);
    }
    const asleep = (c.machines || []).filter((m) => !state.online.includes(m));
    if (asleep.length) out.push(node('p', 'hint', t('career.asleep', { machines: asleep.map(upper).join(', ') })));
    // machine, session, messages and usage close the card (wish of the user, 2026-12-28); without a CV they stay below the head
    out.push(el.infoFacts);
    el.infoCareerCard.replaceChildren(...out);
}

// ---------------------------------------------------------------- The levels in the team map and as a frame of the pictures

/** The highest level any machine knows for a bot (state.levels): one may not have heard of the latest work. */
export const levelsShown = () => state.levels;

export function askCareers() {
    for (const m of state.online) send({ type: 'careers_get' }, m);
}

/** @type {Set<string>} the machines asked on this connection */
const asked = new Set();

/** A new connection: every machine is asked again. */
export const careersFromNow = () => asked.clear();

/** A machine is awake: its levels once per connection, for the frames of the pictures. @param {string} [machine] */
export function askCareersOf(machine) {
    if (!machine || asked.has(machine)) return;
    asked.add(machine);
    send({ type: 'careers_get' }, machine);
}

/** @param {{ levels?: Record<string, number> }} f @returns {boolean} whether a level changed */
export function receiveCareers(f) {
    const before = JSON.stringify(state.levels);
    const levels = { ...state.levels };
    for (const [id, n] of Object.entries(f.levels || {})) if (Number.isInteger(n)) levels[id] = Math.max(levels[id] || 0, n);
    state.levels = levels;
    const changed = JSON.stringify(levels) !== before;
    if (changed) wearLevels();
    return changed;
}
