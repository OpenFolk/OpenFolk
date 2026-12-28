/* OpenFolk web app: short moments of success (plan 2026-12-23-gamification.md, stage 1): a card that just got done
   lights up, "Review" says so when it was emptied, a mission that ended shows its result, a bot its milestone or new
   level. Only for a change this device
   sees happen: the first list after a (re)connect is the state to compare with, never a reason to celebrate. Each effect
   runs once and stops; no sound, no push. SharedSettings.celebrate switches all of it off. */
import { node, state } from './core.js';
import { markSvg } from './agent-figure.js';
import { t } from './i18n.js';
import { topNotice } from './top-notice.js';

/** How long a card that just got done lights up (chat.css board-just-done). */
const DONE_MS = 1800;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

export const celebrating = () => state.settings?.celebrate !== false;

/** @type {Map<string, Set<string>>} the open tasks per bot as last seen on this connection */
const openTasks = new Map();
/** @type {Map<string, string>} the missions' status as last seen on this connection */
const missionStatus = new Map();
/** Missions celebrated already: a machine that is behind may report the old status once more. @type {Set<string>} */
const celebrated = new Set();
/** @type {Map<string, number>} tasks that just got done (bot|key) and when */
const fresh = new Map();

/** A new connection: what changed in between is not celebrated afterwards. */
export function celebrateFromNow() {
    openTasks.clear();
    missionStatus.clear();
}

/** A bot's list of tasks came. @param {string} botId @param {{ done: boolean, tasks: { key: string, checked: boolean }[] }[]} blocks */
export function noteTasks(botId, blocks) {
    const before = openTasks.get(botId);
    const open = new Set();
    for (const b of blocks) for (const x of b.tasks) {
        if (!x.checked && !b.done) open.add(x.key);
        else if (before?.has(x.key) && celebrating()) fresh.set(`${botId}|${x.key}`, Date.now());
    }
    openTasks.set(botId, open);
}

/** How long ago the task got done while it still lights up; -1 otherwise. @param {string} id bot|key */
function doneFor(id) {
    const at = fresh.get(id);
    if (at === undefined) return -1;
    const ms = Date.now() - at;
    if (ms < DONE_MS) return ms;
    fresh.delete(id);
    return -1;
}

/** Whether any of these tasks just got done (the tab "Done" on a phone, where the card itself is out of sight). @param {string[]} ids */
export const anyJustDone = (ids) => ids.some((id) => doneFor(id) >= 0);

/** Lights up a card that just got done; one drawn anew meanwhile goes on where it was. @param {HTMLElement} li @param {string[]} ids */
export function markJustDone(li, ids) {
    const ms = Math.max(...ids.map(doneFor));
    if (ms < 0) return;
    li.classList.add('just-done');
    li.style.setProperty('--since', `-${ms}ms`);
    const check = node('span', 'just-done-check');
    check.innerHTML = CHECK;
    li.appendChild(check);
}

/** @type {{ view: string, waiting: boolean, cleared: boolean }} the column "Review" as drawn last */
let review = { view: '', waiting: false, cleared: false };

/**
 * Whether "Review" was emptied while the user looked at it; stays until something waits again or another filter shows.
 * @param {string} view what the board shows (filter and search) @param {number} waiting cards in the column
 */
export function reviewCleared(view, waiting) {
    const same = view === review.view;
    review = { view, waiting: waiting > 0, cleared: !waiting && same && (review.cleared || review.waiting) };
    return review.cleared && celebrating();
}

/** The line of an emptied "Review", with the folk of the logo. */
export function clearedLine() {
    const li = node('li', 'board-empty board-cleared');
    const mark = node('span', 'board-cleared-mark');
    mark.innerHTML = markSvg();
    li.append(mark, node('span', '', t('celebrate.reviewClear')));
    return li;
}

/**
 * The missions came: one that ended successfully shows its card.
 * @param {{ id: string, name: string, status: string, results?: { text: string }[] }[]} list @param {(id: string) => void} open
 */
export function noteMissions(list, open) {
    for (const m of list) {
        const was = missionStatus.get(m.id);
        missionStatus.set(m.id, m.status);
        if (m.status !== 'completed' || !was || was === 'completed' || celebrated.has(m.id)) continue;
        celebrated.add(m.id);
        if (celebrating()) missionCard(m, open);
    }
}

/**
 * A bot reached a milestone or a new level (career_news): its card, which leads to the bot's page with its CV.
 * @param {{ botId: string, level?: number, milestones?: string[] }} f @param {(id: string) => void} open
 */
export function receiveCareerNews(f, open) {
    const b = state.bots.find((x) => x.id === f.botId);
    if (!b || !celebrating()) return;
    const reached = (f.milestones || []).map((x) => t(`career.ms.${x}`)).join(' · ');
    if (!f.level && !reached) return;
    showCard(f.level ? t('celebrate.level', { name: b.name, level: t(`career.level.${f.level}`) }) : `${b.name}: ${reached}`, f.level ? reached : '', t('career.title'), () => open(b.id));
}

function missionCard(m, open) {
    showCard(t('celebrate.mission', { name: m.name }), m.results?.at(-1)?.text?.trim().split('\n')[0] || '', t('celebrate.show'), () => open(m.id));
}

/** A success in the panel at the top. @param {string} title @param {string} sub @param {string} label the button's text @param {() => void} run */
function showCard(title, sub, label, run) {
    topNotice({ title, sub, mark: markSvg(), festive: true, action: { label, run } });
}
