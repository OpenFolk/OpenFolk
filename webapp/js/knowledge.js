/* OpenFolk web app: the tab "Knowledge" of the chat menu (wish of the user, 2026-12-08, Obsidian as the model; until
   then a block of the bot's page). A bot's facts by scope, searched over all scopes, filtered by kind, sorted by change
   or by use; the page of a fact shows its [[links]], the facts naming it and which bot read it when. Links and use are
   worked out by the backend (knowledge-view.ts); an older backend sends neither, and the list goes without them. */
import { locale, t } from './i18n.js';
import { focusFirst } from './platform.js';
import { KNOWLEDGE_KEY, el, node, state, storage } from './core.js';
import { layoutPanes } from './panes.js';
import { bot, group, responsibleMachine, send } from './e2e.js';
import { openChat } from './chat.js';
import { closeDialog } from './menus.js';
import { closeSideExcept, setPanelFoot } from './side.js';
import { alertDialog } from './dialogs.js';
import { autosaved, flushAutosave } from './autosave.js';

const TABS = { bot: 'knowledge.tab.bot', folder: 'knowledge.tab.folder', group: 'knowledge.tab.group', all: 'knowledge.tab.all' };
const HINTS = { bot: 'knowledge.hint.bot', folder: 'knowledge.hint.folder', group: 'knowledge.hint.group', all: 'knowledge.hint.all' };
const TYPES = { user: 'knowledge.type.user', workstyle: 'knowledge.type.workstyle', project: 'knowledge.type.project', reference: 'knowledge.type.reference', note: 'knowledge.type.note' };
const SORTS = ['changed', 'used', 'most', 'never'];
/** At most this many of the latest reads on a fact's page. */
const RECENT_SHOWN = 5;

/** The scopes of the bot the tab shows, as its machine sent them; null while they load. */
let sections = null;
/** The scope chosen, 'scope/key'. */
let tab = '';
/** What the search field holds; not kept on the device. */
let query = '';

/** Kind and order chosen, kept on this device. @returns {{ type: string, sort: string }} */
function choice() {
    try {
        const c = JSON.parse(storage.get(KNOWLEDGE_KEY) || '{}');
        return { type: typeof c.type === 'string' && TYPES[c.type] ? c.type : '', sort: SORTS.includes(c.sort) ? c.sort : 'changed' };
    } catch {
        return { type: '', sort: 'changed' };
    }
}

function choose(change) {
    storage.set(KNOWLEDGE_KEY, JSON.stringify({ ...choice(), ...change }));
    renderKnowledge();
}

const keyOf = (location) => `${location.scope}/${location.key}`;
const typeText = (type) => (TYPES[type] ? t(TYPES[type]) : type);

/** The bot whose knowledge the tab or the fact's page shows. */
export function knowledgeBot() {
    return bot(state.knowledgeBot || '');
}

/** The chosen scope, else the first. */
export function knowledgeSection() {
    const list = sections || [];
    return list.find((s) => keyOf(s.location) === tab) || list[0] || null;
}

/** Whether the tab shows the knowledge of this chat's bot. */
export function knowledgeOpenFor(chatId) {
    const b = bot(chatId);
    return Boolean(b) && !el.knowledge.hidden && state.knowledgeBot === b.id;
}

/** Opens the tab for a chat's bot and asks its machine for the knowledge as it is. */
export function openKnowledge(chatId) {
    const b = bot(chatId);
    if (!b) return;
    closeSideExcept('knowledge');
    if (state.knowledgeBot !== b.id) {
        sections = null;
        tab = '';
        query = '';
        el.knowledgeSearch.value = '';
    }
    state.knowledgeBot = b.id;
    el.knowledge.hidden = false;
    renderKnowledge();
    send({ type: 'bot_info', botId: b.id }, responsibleMachine(b) || undefined);
    layoutPanes();
}

/** Closes the tab (closeDialog(el.knowledge) lands here). */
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
 * What the list shows: every scope while searching (each word must occur), else the chosen one; filtered by kind and
 * sorted as chosen. 'never' is a filter too: only facts nobody read, the oldest first.
 * @param {any[]} all @param {any} active @param {{ query: string, type: string, sort: string }} o
 * @returns {{ section: any, fact: any }[]}
 */
export function knowledgeRows(all, active, o) {
    const words = o.query.toLowerCase().split(/\s+/).filter(Boolean);
    let rows = (words.length ? all : active ? [active] : []).flatMap((s) => s.facts.map((f) => ({ section: s, fact: f })));
    if (words.length) rows = rows.filter(({ fact: f }) => words.every((w) => `${f.name}\n${f.description}\n${f.text}`.toLowerCase().includes(w)));
    if (o.type) rows = rows.filter(({ fact }) => fact.type === o.type);
    const last = (f) => (f.use ? f.use.last : '');
    if (o.sort === 'never') rows = rows.filter(({ fact }) => !fact.use).sort((a, b) => a.fact.updatedAt.localeCompare(b.fact.updatedAt));
    else if (o.sort === 'used') rows.sort((a, b) => last(b.fact).localeCompare(last(a.fact)));
    else if (o.sort === 'most') rows.sort((a, b) => (b.fact.use?.count ?? 0) - (a.fact.use?.count ?? 0));
    return rows;
}

function shortDate(iso) {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' });
}

/** The tab of a scope carries the group's name for a team chat, else the kind of scope. */
function tabName(s) {
    return s.location.scope === 'group' ? (group('g:' + s.location.key) || {}).name || s.title : t(TABS[s.location.scope] || s.location.scope);
}

export function renderKnowledge() {
    el.knowledgeTabs.replaceChildren();
    el.knowledgeTypes.replaceChildren();
    el.knowledgeList.replaceChildren();
    el.knowledgeHint.textContent = '';
    const newFact = node('button', 'btn', t('info.addFact'));
    newFact.type = 'button';
    newFact.id = 'knowledge-new';
    newFact.addEventListener('click', () => openKnowledgeEditor(knowledgeSection(), null));
    setPanelFoot(el.knowledge, sections ? [newFact] : []);
    if (!sections) {
        el.knowledgeList.appendChild(node('li', 'empty-small', t('common.loading')));
        return;
    }
    const active = knowledgeSection();
    if (!active) return;
    tab = keyOf(active.location);
    const searching = query.trim() !== '';
    for (const s of sections) {
        const k = node('button', 'tab' + (s === active && !searching ? ' on' : ''), `${tabName(s)}${s.facts.length ? ` ${s.facts.length}` : ''}`);
        k.type = 'button';
        k.setAttribute('role', 'tab');
        k.setAttribute('aria-selected', String(s === active));
        k.title = s.title;
        k.addEventListener('click', () => {
            tab = keyOf(s.location);
            query = '';
            el.knowledgeSearch.value = '';
            renderKnowledge();
        });
        el.knowledgeTabs.appendChild(k);
    }
    el.knowledgeTabs.classList.toggle('dim', searching);
    el.knowledgeHint.textContent = searching ? '' : t(HINTS[active.location.scope]) + (active.location.scope === 'bot' ? ' ' + t('knowledge.hint.botLearns') : '');

    const use = knowsUse();
    const c = choice();
    const sort = use ? c.sort : 'changed';
    el.knowledgeSortBox.hidden = !use;
    el.knowledgeSort.value = sort;
    // the kinds there are in what the list draws from; a kind chosen elsewhere that is missing here does not hide all
    const kinds = Object.keys(TYPES).filter((type) => (searching ? sections : [active]).some((s) => s.facts.some((f) => f.type === type)));
    const type = kinds.includes(c.type) ? c.type : '';
    if (kinds.length > 1) {
        for (const k of ['', ...kinds]) {
            const chip = node('button', 'k-chip' + (k === type ? ' on' : ''), k ? typeText(k) : t('knowledge.typeAll'));
            chip.type = 'button';
            chip.setAttribute('aria-pressed', String(k === type));
            chip.addEventListener('click', () => choose({ type: k }));
            el.knowledgeTypes.appendChild(chip);
        }
    }

    const rows = knowledgeRows(sections, active, { query, type, sort });
    if (!rows.length) el.knowledgeList.appendChild(node('li', 'empty-small', searching || type || sort === 'never' ? t('knowledge.noHits') : t('knowledge.empty')));
    for (const { section, fact: f } of rows) {
        const li = node('li');
        const text = node('button', 'r-text');
        text.type = 'button';
        const head = node('span', 'k-head');
        head.append(node('strong', '', f.name));
        if (use) {
            if (f.backlinks?.length) {
                const back = node('span', 'k-back', `↩ ${f.backlinks.length}`);
                back.title = `${t('knowledge.mentionedIn')}: ${f.backlinks.map((b) => b.name).join(', ')}`;
                head.append(back);
            }
            head.append(node('span', 'k-use' + (f.use ? '' : ' never'), f.use ? t('knowledge.times', { count: f.use.count }) : t('knowledge.never')));
        }
        const where = searching ? `${tabName(section)} · ` : '';
        text.append(head, node('span', '', `${where}${typeText(f.type)} · ${shortDate(f.updatedAt)} · ${f.description}`));
        text.addEventListener('click', () => openKnowledgeEditor(section, f));
        li.append(text);
        el.knowledgeList.appendChild(li);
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
    el.kLocation.textContent = `${section.title}: ${t(HINTS[section.location.scope])}`;
    el.kName.value = f ? f.name : preset.name || '';
    el.kType.value = f ? f.type : 'note';
    el.kDescription.value = f ? f.description : '';
    el.kText.value = f ? f.text : '';
    el.kDelete.hidden = !f;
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

export function knowledgeError(text) {
    if (el.kEditor.hidden) { void alertDialog(text); return; }
    el.kError.textContent = text;
    el.kError.hidden = false;
}
