// The commits a push would send (wish of the user, 2026-12-27: bots commit on their own, the user pushes and wants to
// see what goes out): under a repo of the open changes one row per commit, its files on a tap, a file's diff on another.
import { t, tn } from './i18n.js';
import { node } from './core.js';
import { clockTime, responsibleMachine, send } from './e2e.js';

const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

/** What is unfolded, by bot, repo, commit and file: the answer of the machine, null while it is on its way. */
const unfolded = new Map();
const keyOf = (botId, path, commit, file) => JSON.stringify([botId, path, commit, file ?? null]);

/** Another list opens: everything folded again. */
export const foldCommits = () => unfolded.clear();

/** Take an answer over; false when it was folded again meanwhile. */
export function takeCommit(f) {
    const key = keyOf(f.botId, f.path, f.commit, f.file);
    if (!unfolded.has(key)) return false;
    unfolded.set(key, f);
    return true;
}

function toggle(b, r, commit, file, redraw) {
    const key = keyOf(b.id, r.path, commit, file);
    if (!unfolded.delete(key)) {
        const machine = responsibleMachine(b);
        if (!machine) return;
        unfolded.set(key, null);
        send({ type: 'git_show', botId: b.id, path: r.path, commit, ...(file === undefined ? {} : { file }) }, machine);
    }
    redraw();
}

/** The heading and a row per commit; nothing without commits (or with a backend that does not name them). */
export function commitRows(b, r, redraw) {
    if (!r.commits?.length) return [];
    const head = node('div', 'git-chat git-push-head');
    head.append(node('span', '', t('git.willPush')), node('span', 'git-meta', tn('git.commits', r.ahead)));
    const rows = [head, ...r.commits.flatMap((c) => commitRow(b, r, c, redraw))];
    if (r.ahead > r.commits.length) rows.push(node('div', 'git-file git-meta', t('git.andMore', { n: r.ahead - r.commits.length })));
    return rows;
}

function commitRow(b, r, c, redraw) {
    const key = keyOf(b.id, r.path, c.hash);
    const row = node('button', 'git-open git-commit');
    row.type = 'button';
    row.title = c.hash.slice(0, 7);
    row.setAttribute('aria-expanded', String(unfolded.has(key)));
    row.innerHTML = CHEVRON;
    row.append(node('span', 'git-subject', c.subject), node('span', 'git-meta', `${clockTime(c.at)} · ${tn('git.files', c.files)}`));
    row.addEventListener('click', () => toggle(b, r, c.hash, undefined, redraw));
    if (!unfolded.has(key)) return [row];
    const f = unfolded.get(key);
    if (!f || f.error) return [row, note(f)];
    return [row, ...f.files.flatMap((d) => fileOfCommit(b, r, c, d, redraw)), ...(f.more ? [node('div', 'git-file git-of-commit git-meta', t('git.andMore', { n: f.more }))] : [])];
}

/** Stands in for what is not there: still loading, or why it failed. */
const note = (f) => node('div', 'git-file git-of-commit ' + (f ? 'git-error' : 'git-meta'), f ? f.error : t('tools.running'));

function fileOfCommit(b, r, c, d, redraw) {
    const key = keyOf(b.id, r.path, c.hash, d.path);
    const row = node('div', 'git-file git-of-commit');
    const name = node('button', 'git-path git-open', d.path);
    name.type = 'button';
    name.title = t('git.showDiff');
    name.setAttribute('aria-expanded', String(unfolded.has(key)));
    name.addEventListener('click', () => toggle(b, r, c.hash, d.path, redraw));
    row.append(node('span', `git-code git-${d.status[0]}`, d.status[0]), name);
    if (!unfolded.has(key)) return [row];
    const f = unfolded.get(key);
    return [row, !f || f.error ? note(f) : diffBox(f)];
}

function diffBox(f) {
    const box = node('div', 'git-diff');
    for (const line of f.diff.replace(/\n$/, '').split('\n')) box.append(node('div', line[0] === '+' ? 'add' : line[0] === '-' ? 'del' : line.startsWith('@@') ? 'hunk' : '', line || ' '));
    if (!f.diff.trim()) box.replaceChildren(node('div', 'hunk', t('git.diffEmpty')));
    if (f.cut) box.append(node('div', 'hunk', t('git.diffCut')));
    return box;
}

/** For the question before a push: the commits by their message, one per line. */
export function commitLines(r) {
    if (!r.commits?.length) return '';
    const more = r.ahead - r.commits.length;
    return '\n\n' + r.commits.map((c) => `• ${c.subject} (${tn('git.files', c.files)})`).join('\n') + (more > 0 ? '\n' + t('git.andMore', { n: more }) : '');
}
