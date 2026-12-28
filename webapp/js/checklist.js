// The checklist a bot keeps while it works (frame `checklist`, HistoryEntry.checklist): open below the running answer,
// folded above the finished one.
import { node } from './core.js';
import { t } from './i18n.js';

/** Calls that only keep the list; their rows would repeat what it shows. */
const TOOLS = new Set(['TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'TodoWrite']);

/** A failed call stays visible: the list does not show it. */
export const keepsChecklist = (tool) => TOOLS.has(tool.name) && tool.ok !== false;

const MARKS = { pending: '○', in_progress: '◐', completed: '✓' };

/** @param {import('../../shared/protocol.ts').ChecklistItem[]} items */
export function checklistNode(items, open = false) {
    const d = /** @type {HTMLDetailsElement} */ (node('details', 'checklist'));
    d.open = open;
    const done = items.filter((x) => x.status === 'completed').length;
    const now = items.find((x) => x.status === 'in_progress');
    const s = node('summary');
    s.append(node('b', '', t('checklist.title')), node('span', 'count', t('checklist.count', { done, total: items.length })));
    // folded, the head alone says what runs
    if (now) s.append(node('span', 'now', now.active || now.text));
    const list = node('ul');
    for (const x of items) {
        const li = node('li', x.status);
        const mark = node('span', 'mark', MARKS[x.status] || MARKS.pending);
        mark.setAttribute('role', 'img');
        mark.setAttribute('aria-label', t(`checklist.${x.status}`));
        li.append(mark, node('span', 'step', x.text));
        list.append(li);
    }
    d.append(s, list);
    return d;
}

/** Puts the running answer's list into its wrap, or takes it out when it is empty; folded by the user, it stays so. */
export function showLiveChecklist(wrap, items) {
    const old = /** @type {HTMLDetailsElement | null} */ (wrap.querySelector(':scope > .checklist'));
    if (!items || !items.length) { if (old) old.remove(); return; }
    const fresh = checklistNode(items, old ? old.open : true);
    if (old) old.replaceWith(fresh);
    else wrap.append(fresh);
}
