/* OpenFolk web app: long lists show their first three rows and a button "Show N more" (wish of the user, 2026-12-11; on
   the bot page too since 2026-12-12, a bot's chats, each section on its own, since 2026-12-17). Works on every list matching LISTS inside a watched page (Setup, bot page, the panel "Chats"),
   however it is drawn: an observer applies it after each render, so the renderers need no code of their own. A list of
   four still shows all; once opened, a list stays open until its page closes or shows another bot. A list with group
   heads (li.k-section, the knowledge by scope) folds each group on its own, the heads always show, the button is a row
   at the end of its group. An opened row (li.open) and a routine waiting for approval (li.pending) never fold. A list marked data-clamp-off (a search running in it) shows every row. The page searches
   still find a folded row and open its list (openListOf). */
import { t } from './i18n.js';
import { node } from './core.js';

// the usage's costliest turns, its breakdowns per bot, the bots with a weekly report and the bot page's connectors
// since 2026-12-19, the folder's vault since 2026-12-22 (wish of the user)
const LISTS = '#vault-folder-vars, ul.device-list, #settings-machines, #info-routines, #info-skill-list, #info-connector-list, #knowledge-list, ul.rules-files, #chats-list > .chats-list, ol.usage-top, ul.usage-rows, #usage-week-has';
const SHOWN = 3;
/** A list stays whole up to this many rows: a button for a single row would take as much room as the row. */
const MAX_WHOLE = 4;
const HEAD = '.k-section';
/** Rows that never fold: an opened one (a chat's card with its preview unfolded below it), a routine waiting for
 * approval, the chat open beside the page. */
const KEEP = '.open, .pending, .chats-row.on, .chats-row:has(+ .chats-unfold)';

/** The lists (or groups of a list) the user opened, by their key; emptied when their page closes. */
const opened = new Set();

/** A list's key: its id or data-clamp-key (several lists of one class, the chats' sections), else the machine its box
 * belongs to plus its class. @param {HTMLElement} list */
function keyOf(list) {
    if (list.id) return list.id;
    if (list.dataset.clampKey) return list.dataset.clampKey;
    const host = /** @type {HTMLElement | null} */ (list.closest('[data-host]'))?.dataset.host || '';
    return `${host}|${list.className}`;
}

/** A group's key: its list's plus the name of its head (not the count beside it). @param {HTMLElement} list @param {Element | null} head */
const groupKey = (list, head) => head ? `${keyOf(list)}|${head.firstElementChild?.textContent || head.textContent}` : keyOf(list);

/** Whether a row counts: shown, not the "none yet" line, a head, a button row or the preview below a chat's card. @param {Element} r */
const counts = (r) => !r.hasAttribute('hidden') && !r.matches(`.empty-small, ${HEAD}, .list-more-row, .chats-unfold`);

/** The list's groups: its rows after each head, or all of them under none. @param {HTMLElement} list */
function groupsOf(list) {
    /** @type {{ head: Element | null, rows: HTMLElement[], last: Element | null }[]} */
    const groups = [{ head: null, rows: [], last: null }];
    for (const r of list.children) {
        if (r.matches(HEAD)) groups.push({ head: r, rows: [], last: r });
        else if (counts(r)) {
            const g = groups[groups.length - 1];
            g.rows.push(/** @type {HTMLElement} */ (r));
            g.last = r;
        }
    }
    return groups.filter((g) => g.head || g.rows.length);
}

/** The button of a list or group, made once. @param {() => string} key @param {HTMLElement} list */
function moreButton(key, list) {
    const more = /** @type {HTMLButtonElement} */ (node('button', 'btn small list-more'));
    more.type = 'button';
    more.addEventListener('click', () => {
        const k = key();
        if (opened.has(k)) opened.delete(k);
        else opened.add(k);
        apply(list);
    });
    return more;
}

/** Sets a button's text and state, touching the page only when it changes. @param {HTMLButtonElement} more @param {boolean} open @param {number} hidden */
function label(more, open, hidden) {
    const text = open ? t('list.showLess') : t('list.showMore', { n: hidden });
    if (more.textContent !== text) more.textContent = text;
    if (more.getAttribute('aria-expanded') !== String(open)) more.setAttribute('aria-expanded', String(open));
}

/** Folds the rows after the first three of each group, with the button after them; idempotent. @param {HTMLElement} list */
function apply(list) {
    const off = list.hasAttribute('data-clamp-off');
    const groups = groupsOf(list);
    const headed = groups.some((g) => g.head);
    const keep = new Set();
    for (const r of list.children) if (!counts(r)) r.classList.remove('clamp-out');
    for (const g of groups) {
        const key = groupKey(list, g.head);
        const open = opened.has(key);
        const fold = !off && g.rows.length > MAX_WHOLE;
        let folded = 0;
        g.rows.forEach((r, i) => {
            const out = fold && i >= SHOWN && !r.matches(KEEP);
            if (out) folded++;
            r.classList.toggle('clamp-out', out && !open);
        });
        if (!fold || !folded || !headed) continue;
        // in a list with heads the button is a row of the list, at the end of its group
        let row = g.last?.nextElementSibling?.matches('.list-more-row') ? g.last.nextElementSibling : null;
        if (!row) {
            row = node('li', 'list-more-row');
            row.append(moreButton(() => groupKey(list, g.head), list));
            g.last?.after(row);
        }
        keep.add(row);
        label(/** @type {HTMLButtonElement} */ (row.firstElementChild), open, folded);
    }
    for (const r of list.querySelectorAll(':scope > .list-more-row')) if (!keep.has(r)) r.remove();
    // a list without heads: the button after the list
    let more = list.nextElementSibling?.matches('.list-more') ? /** @type {HTMLButtonElement} */ (list.nextElementSibling) : null;
    const whole = groups[0] && !headed ? groups[0] : null;
    const folded = whole ? whole.rows.filter((r, i) => i >= SHOWN && !r.matches(KEEP)).length : 0;
    if (!whole || off || whole.rows.length <= MAX_WHOLE || !folded) {
        more?.remove();
        return;
    }
    if (!more) {
        more = moreButton(() => keyOf(list), list);
        list.after(more);
    }
    label(more, opened.has(keyOf(list)), folded);
}

/** Opens the list a row belongs to, when the row is folded (the settings search jumps there). @param {Element} x */
export function openListOf(x) {
    const row = x.closest('.clamp-out');
    const list = /** @type {HTMLElement | null} */ (row?.parentElement || null);
    if (!list || !row) return;
    let head = row.previousElementSibling;
    while (head && !head.matches(HEAD)) head = head.previousElementSibling;
    opened.add(groupKey(list, head));
    apply(list);
}

/** Every list of a page folds again (the page closed or shows another bot). @param {HTMLElement} [root] the page, else Setup */
export function resetClampLists(root = /** @type {HTMLElement} */ (document.getElementById('settings'))) {
    const lists = [...root.querySelectorAll(LISTS)].map((l) => /** @type {HTMLElement} */ (l));
    for (const k of opened) if (lists.some((l) => k === keyOf(l) || k.startsWith(keyOf(l) + '|'))) opened.delete(k);
    for (const list of lists) apply(list);
}

/**
 * Folds every list of a page right now. The observer below folds a list drawn anew only after the code that drew it;
 * who measures the page in between (Setup keeps its place while drawing) sees the list whole otherwise.
 * @param {HTMLElement} root
 */
export function foldListsNow(root) {
    for (const list of root.querySelectorAll(LISTS)) apply(/** @type {HTMLElement} */ (list));
}

/** Watches a page (Setup, bot page): every list drawn or redrawn there is folded before it shows. @param {HTMLElement} root */
export function setupClampLists(root) {
    const all = () => { for (const list of root.querySelectorAll(LISTS)) apply(/** @type {HTMLElement} */ (list)); };
    new MutationObserver((records) => {
        const lists = new Set();
        for (const m of records) {
            const tgt = m.target instanceof HTMLElement ? m.target : null;
            if (!tgt) continue;
            const own = tgt.closest(LISTS);
            if (own) lists.add(own);
            for (const n of m.addedNodes) if (n instanceof HTMLElement) for (const l of n.matches(LISTS) ? [n] : n.querySelectorAll(LISTS)) lists.add(l);
            // a row shown or hidden ([hidden] toggled) changes the count too
            if (m.type === 'attributes' && tgt.parentElement?.matches(LISTS)) lists.add(tgt.parentElement);
            if (m.type === 'attributes' && tgt.matches(LISTS)) lists.add(tgt);
        }
        for (const l of lists) if (root.contains(l)) apply(/** @type {HTMLElement} */ (l));
    }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-clamp-off'] });
    all();
}
