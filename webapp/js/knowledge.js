/* OpenFolk web app: the block "Knowledge" of the bot's page (Obsidian as the model, 2026-12-08). Since 2026-12-10 (wish
   of the user) one list of everything the bot gets, grouped by who sees it, without tabs and kind chips; searched over
   all of it, sorted by change or by use; the page of a fact shows its [[links]], the facts naming it and which bot read it when. Links and use are
   worked out by the backend (knowledge-view.ts); an older backend sends neither, and the list goes without them. */
import { locale, t, tn } from './i18n.js';
import { focusFirst } from './platform.js';
import { KNOWLEDGE_KEY, el, node, state, storage } from './core.js';
import { layoutPanes } from './panes.js';
import { openInfo } from './editors.js';
import { bot, group } from './e2e.js';
import { openChat } from './chat.js';
import { closeDialog } from './menus.js';
import { alertDialog } from './dialogs.js';
import { autosaved, flushAutosave } from './autosave.js';

/** The heading of each group: who sees what stands below it. */
const HEADS = { bot: 'knowledge.head.bot', folder: 'knowledge.head.folder', group: 'knowledge.head.group', all: 'knowledge.head.all' };
const HINTS = { bot: 'knowledge.hint.bot', folder: 'knowledge.hint.folder', group: 'knowledge.hint.group', all: 'knowledge.hint.all' };
const TYPES = { user: 'knowledge.type.user', workstyle: 'knowledge.type.workstyle', project: 'knowledge.type.project', reference: 'knowledge.type.reference', note: 'knowledge.type.note' };
const SORTS = ['changed', 'used', 'most', 'never'];
/** At most this many of the latest reads on a fact's page. */
const RECENT_SHOWN = 5;

/** The scopes of the bot the tab shows, as its machine sent them; null while they load. */
let sections = null;
/** What the search field holds; not kept on the device. */
let query = '';

/** The order chosen, kept on this device. @returns {{ sort: string }} */
function choice() {
    try {
        const c = JSON.parse(storage.get(KNOWLEDGE_KEY) || '{}');
        return { sort: SORTS.includes(c.sort) ? c.sort : 'changed' };
    } catch {
        return { sort: 'changed' };
    }
}

function choose(/** @type {{ sort?: string }} */ change) {
    storage.set(KNOWLEDGE_KEY, JSON.stringify({ ...choice(), ...change }));
    renderKnowledge();
}

const keyOf = (location) => `${location.scope}/${location.key}`;
const typeText = (type) => (TYPES[type] ? t(TYPES[type]) : type);

/** The bot whose knowledge the tab or the fact's page shows. */
export function knowledgeBot() {
    return bot(state.knowledgeBot || '');
}

/** Where a new fact goes unless its form says otherwise: the bot's own scope, else the first. */
export function knowledgeSection() {
    const list = sections || [];
    return list.find((s) => s.location.scope === 'bot') || list[0] || null;
}

/** Whether the bot's page shows the knowledge of this chat's bot. */
export function knowledgeOpenFor(chatId) {
    const b = bot(chatId);
    return Boolean(b) && !el.info.hidden && state.knowledgeBot === b.id;
}

/**
 * The bot's page opened (editors.js openInfo): its block "Knowledge" shows this bot, loading until its machine
 * answers the page's bot_info.
 */
export function showKnowledgeOf(botId) {
    if (state.knowledgeBot !== botId) {
        sections = null;
        query = '';
        el.knowledgeSearch.value = '';
        el.knowledgeSearchBox.hidden = true;
        el.knowledgeSearchButton.setAttribute('aria-pressed', 'false');
    }
    state.knowledgeBot = botId;
    renderKnowledge();
}

/** The knowledge of a chat's bot: its page, scrolled to the block (the palette, the shortcut). */
export function openKnowledge(chatId) {
    const b = bot(chatId);
    if (!b) return;
    openInfo(chatId);
    document.getElementById('info-knowledge')?.scrollIntoView({ block: 'start' });
}

/** Nothing of its own to close any more: the bot's page closes as a whole. */
export function closeKnowledge() {
    el.knowledge.hidden = true;
    layoutPanes();
}

/**
 * The bot info of a machine: the tab and the fact's page take its knowledge. A change saved from the fact's page comes
 * back this way; a new fact or a deletion closes the page then (it waited for the answer).
 */
export function receiveKnowledge(botId, list) {
    if (botId !== state.knowledgeBot || !list) return;
    sections = list;
    if (state.knowledgeWaiting) {
        state.knowledgeWaiting = false;
        closeDialog(el.kEditor);
    } else if (!el.kEditor.hidden && state.knowledgeFact) fillLinks(state.knowledgeFact.name);
    renderKnowledge();
}

/** Whether the backend works out links and use (every fact carries `links` then). */
function knowsUse() {
    return (sections || []).some((s) => s.facts.some((f) => Array.isArray(f.links)));
}

/**
 * What the list shows: every scope, each word of the search must occur, sorted as chosen within each scope. 'never' is
 * a filter too: only facts nobody read, the oldest first.
 * @param {any[]} all @param {{ query: string, sort: string }} o
 * @returns {{ section: any, facts: any[] }[]}
 */
export function knowledgeGroups(all, o) {
    const words = o.query.toLowerCase().split(/\s+/).filter(Boolean);
    const last = (f) => (f.use ? f.use.last : '');
    return all.map((section) => {
        let facts = section.facts.filter((f) => words.every((w) => `${f.name}\n${f.description}\n${f.text}`.toLowerCase().includes(w)));
        if (o.sort === 'never') facts = facts.filter((f) => !f.use).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
        else if (o.sort === 'used') facts = [...facts].sort((a, b) => last(b).localeCompare(last(a)));
        else if (o.sort === 'most') facts = [...facts].sort((a, b) => (b.use?.count ?? 0) - (a.use?.count ?? 0));
        return { section, facts };
    }).filter((g) => g.facts.length);
}

function shortDate(iso) {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' });
}

/** The heading of a scope: who sees it; a team chat by its name. */
export function scopeHead(s) {
    const name = s.location.scope === 'group' ? (group('g:' + s.location.key) || {}).name || s.title : '';
    return t(HEADS[s.location.scope] || s.location.scope, { name });
}

export function renderKnowledge() {
    el.knowledgeList.replaceChildren();
    // "New fact" below the list, once the knowledge is there (a button of the block, set up once)
    const newFact = /** @type {HTMLButtonElement} */ (document.getElementById('knowledge-new'));
    newFact.hidden = !sections;
    /** @type {HTMLButtonElement} */ (document.getElementById('knowledge-import-open')).hidden = !sections;
    if (!newFact.dataset.ready) {
        newFact.dataset.ready = '1';
        newFact.addEventListener('click', () => openKnowledgeEditor(knowledgeSection(), null));
    }
    if (!sections) {
        el.knowledgeList.appendChild(node('li', 'empty-small', t('common.loading')));
        return;
    }
    const searching = query.trim() !== '';
    // a search shows every hit, the long groups fold again after it
    el.knowledgeList.toggleAttribute('data-clamp-off', searching);
    const use = knowsUse();
    const sort = use ? choice().sort : 'changed';
    el.knowledgeSortBox.hidden = !use;
    el.knowledgeSort.value = sort;

    const groups = knowledgeGroups(sections, { query, sort });
    if (!groups.length) el.knowledgeList.appendChild(node('li', 'empty-small', searching || sort === 'never' ? t('knowledge.noHits') : t('knowledge.empty')));
    for (const { section, facts } of groups) {
        // a heading per scope: who sees it, the explanation in its tooltip (the bot also learns by itself in its own)
        const head = node('li', 'k-section');
        head.append(node('span', '', scopeHead(section)), node('span', 'k-count', String(facts.length)));
        head.title = t(HINTS[section.location.scope]) + (section.location.scope === 'bot' ? ' ' + t('knowledge.hint.botLearns') : '');
        el.knowledgeList.appendChild(head);
        for (const f of facts) {
            const li = node('li', 'card');
            const text = node('button', 'r-text');
            text.type = 'button';
            const top = node('span', 'k-head');
            top.append(node('strong', '', f.name));
            if (use) {
                if (f.backlinks?.length) {
                    const back = node('span', 'k-back', `↩ ${f.backlinks.length}`);
                    back.title = `${t('knowledge.mentionedIn')}: ${f.backlinks.map((b) => b.name).join(', ')}`;
                    top.append(back);
                }
                top.append(node('span', 'k-use' + (f.use ? '' : ' never'), f.use ? t('knowledge.times', { count: f.use.count }) : t('knowledge.never')));
            }
            text.append(top, node('span', '', `${typeText(f.type)} · ${shortDate(f.updatedAt)} · ${f.description}`));
            text.addEventListener('click', () => openKnowledgeEditor(section, f));
            // a card like the routines and skills: the text in its head, the fact's page on a tap
            const head = node('div', 'r-head');
            head.append(text);
            li.append(head);
            el.knowledgeList.appendChild(li);
        }
    }
}

/** The search: the list follows every key, nothing goes to the machine (it sent every text with the bot info). */
export function searchKnowledge(value) {
    query = value;
    renderKnowledge();
}

export function sortKnowledge(value) {
    choose({ sort: SORTS.includes(value) ? value : 'changed' });
}

/**
 * The page of a fact (a dialog on wide screens): new in `section` with `preset` (a name taken from a link that has no
 * fact yet), or an existing one. Below the text its links, the facts naming it and its use, where there are any.
 * @param {any} section @param {any} f @param {{ name?: string }} [preset]
 */
export function openKnowledgeEditor(section, f, preset = {}) {
    if (!section) return;
    state.knowledgeSection = section;
    state.knowledgeFact = f || null;
    el.kTitle.textContent = f ? t('knowledge.editFact') : t('knowledge.newFact');
    el.kLocation.textContent = `${scopeHead(section)}: ${t(HINTS[section.location.scope])}`;
    // a new fact: who sees it is chosen here, as the list has no tabs any more (wish of the user, 2026-12-10)
    const scope = /** @type {HTMLSelectElement} */ (document.getElementById('knowledge-scope'));
    const pick = /** @type {HTMLElement} */ (scope.closest('label'));
    pick.hidden = Boolean(f) || (sections || []).length < 2;
    el.kLocation.hidden = !pick.hidden;
    scope.replaceChildren(...(sections || []).map((s) => new Option(scopeHead(s), keyOf(s.location), false, s === section)));
    scope.onchange = () => {
        const s = (sections || []).find((x) => keyOf(x.location) === scope.value);
        if (s) state.knowledgeSection = s;
    };
    el.kName.value = f ? f.name : preset.name || '';
    el.kType.value = f ? f.type : 'note';
    el.kDescription.value = f ? f.description : '';
    el.kText.value = f ? f.text : '';
    el.kDelete.hidden = !f;
    // what deleting means, as for every card of the bot's page: gone for everyone who sees this scope
    el.kDelete.title = t('knowledge.deleteTip', { who: scopeHead(section) });
    el.kError.hidden = true;
    el.kEditor.hidden = false;
    fillLinks(f ? f.name : '');
    autosaved.knowledge?.reset();
    focusFirst(f ? el.kText : preset.name ? el.kText : el.kName);
}

/** The fact of a name in a scope, as the tab has it now. */
function findFact(location, name) {
    const s = (sections || []).find((x) => keyOf(x.location) === keyOf(location));
    const f = s?.facts.find((x) => x.name === name);
    return s && f ? { section: s, fact: f } : null;
}

/** Goes from the open fact to another one; a change still waiting is saved first. */
function goTo(location, name) {
    flushAutosave(el.kEditor);
    const hit = location ? findFact(location, name) : null;
    if (hit) openKnowledgeEditor(hit.section, hit.fact);
    else openKnowledgeEditor(state.knowledgeSection, null, { name });
}

function chipTo(location, name, missing) {
    const b = node('button', 'k-chip' + (missing ? ' missing' : ''), missing ? `${name} (${t('knowledge.missing')})` : name);
    b.type = 'button';
    b.addEventListener('click', () => goTo(location, name));
    return b;
}

/** The three blocks under the text: links, the facts naming it, its use; each only where it shows something. */
function fillLinks(name) {
    const hit = name && state.knowledgeSection ? findFact(state.knowledgeSection.location, name) : null;
    const f = hit?.fact;
    el.kLinksList.replaceChildren(...(f?.links || []).map((l) => chipTo(l.location, l.name, !l.location)));
    el.kLinks.hidden = !f?.links?.length;
    el.kBacklinksList.replaceChildren(...(f?.backlinks || []).map((r) => chipTo(r.location, r.name, false)));
    el.kBacklinks.hidden = !f?.backlinks?.length;
    el.kUse.hidden = !f?.use;
    el.kUseBody.replaceChildren();
    if (!f?.use) return;
    const u = f.use;
    const nameOf = (id) => bot(id)?.name || id;
    const byBot = Object.entries(u.bots).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${nameOf(id)} ${n}`).join(', ');
    el.kUseBody.append(node('p', 'k-use-line', `${t('knowledge.usedLine', { count: u.count, date: shortDate(u.last) })} · ${byBot}`));
    const list = node('ul', 'k-recent');
    for (const r of u.recent.slice(0, RECENT_SHOWN)) {
        const li = node('li');
        const label = `${shortDate(r.at)} ${nameOf(r.botId)}`;
        if (bot(r.chatId) || group(r.chatId)) {
            const open = node('button', 'link', label);
            open.type = 'button';
            open.addEventListener('click', () => {
                flushAutosave(el.kEditor);
                closeDialog(el.kEditor);
                openChat(r.chatId);
            });
            li.append(open);
        } else li.append(node('span', '', label));
        list.append(li);
    }
    el.kUseBody.append(list);
}

/** Why the backend left an imported fact out (KnowledgeImportSkip). */
const SKIPS = { exists: 'knowledge.skip.exists', secret: 'knowledge.skip.secret', invalid: 'knowledge.skip.invalid', full: 'knowledge.skip.full' };

/** "Import memory": the prompt to copy into another assistant and a field for its answer (a page on the phone). */
export function openKnowledgeImport() {
    el.kImportPrompt.value = t('knowledge.importPrompt');
    /** @type {HTMLElement} */ (document.getElementById('knowledge-import-copy')).textContent = t('knowledge.importCopy');
    el.kImportText.value = '';
    importWaiting(false);
    el.kImportResult.hidden = true;
    el.kImport.hidden = false;
    focusFirst(el.kImportText);
}

/** While the bot's machine reads the answer, the button waits. */
export function importWaiting(on) {
    /** @type {HTMLButtonElement} */ (el.kImportForm.querySelector('button[type=submit]')).disabled = on;
}

/** @param {string[]} lines */
function importResult(lines) {
    el.kImportResult.replaceChildren(...lines.map((l) => node('div', '', l)));
    el.kImportResult.hidden = false;
}

/** The answer of "knowledge_import": how many facts came over, which stayed out and why; the field empties on success. */
export function receiveImported(f) {
    if (f.botId !== state.knowledgeBot || el.kImport.hidden) return;
    importWaiting(false);
    if (!f.saved.length && !f.skipped.length) { importResult([t('knowledge.importNone')]); return; }
    const lines = f.saved.length ? [tn('knowledge.imported', f.saved.length)] : [];
    for (const [reason, key] of Object.entries(SKIPS)) {
        const names = f.skipped.filter((s) => s.reason === reason).map((s) => s.name);
        if (names.length) lines.push(`${t(key)}: ${names.join(', ')}`);
    }
    importResult(lines);
    if (f.saved.length) el.kImportText.value = '';
}

/** A refused import (an older backend does not know it, the text is too long). */
export function importError(text) {
    importWaiting(false);
    if (el.kImport.hidden) { void alertDialog(text); return; }
    importResult([text]);
}

export function knowledgeError(text) {
    if (el.kEditor.hidden) { void alertDialog(text); return; }
    el.kError.textContent = text;
    el.kError.hidden = false;
}
