/* OpenFolk web app: the presentation mode (#86, GitHub #121): chosen sections, single bots and group chats, and the
   people, are not to be seen on this device, for screen recordings. What is hidden is taken out of the frames as they
   arrive (connection.js receive), so no page has to know about it: for the app these bots do not exist. Switching
   loads the page again, so nothing drawn before stays. Only what other bots write in their chats can still name them. */
import { t } from './i18n.js';
import { el, node, state, storage } from './core.js';
import { categoryPath, sortedCategories } from './connection.js';

const KEY = 'openfolk-presentation';

/**
 * `sections`: category ids, '' = chats in no section; `chats`: bot ids and 'g:<id>'; `ids`: the bots and groups that were
 * hidden when it was last known, so frames arriving before the first bot list are held back as well.
 * @typedef {{ on: boolean, sections: string[], chats: string[], people: boolean, ids: string[] }} Choice
 */

/** @returns {Choice} */
function load() {
    let c = null;
    try { c = JSON.parse(storage.get(KEY) || 'null'); } catch { /* broken: nothing chosen */ }
    const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
    return { on: c?.on === true, sections: list(c?.sections), chats: list(c?.chats), people: c?.people === true, ids: list(c?.ids) };
}

const choice = load();
const save = () => storage.set(KEY, JSON.stringify(choice));
/** Everything hidden on this page; it only grows until the page loads again, a machine with an older copy changes nothing. */
const hidden = new Set(choice.on ? [...choice.ids, ...choice.chats] : []);

export const presenting = () => choice.on;
/** Whether anything is chosen to be hidden. */
export const presentationReady = () => choice.sections.length + choice.chats.length > 0 || choice.people;

/** A bot, one of its conversations, a group chat ('g:<id>') or a person ('p:<id>') is not to be seen. @param {unknown} id */
export function isHidden(id) {
    if (!choice.on || typeof id !== 'string') return false;
    if (id.startsWith('p:')) return choice.people;
    return hidden.has(id.split('~')[0]);
}

/** The chosen sections and those inside them. */
function hiddenSections(categories) {
    const ids = new Set(choice.sections);
    for (let more = true; more;) {
        more = false;
        for (const c of categories) if (c.parent && ids.has(c.parent) && !ids.has(c.id)) { ids.add(c.id); more = true; }
    }
    return ids;
}

/** The bots and groups the choice hides in this list. */
function collect(bots, groups, categories) {
    const sections = hiddenSections(categories);
    const known = new Set(categories.map((c) => c.id));
    const inHidden = (o) => sections.has(known.has(o.category) ? o.category : '');
    const ids = new Set([...choice.chats, ...bots.filter(inHidden).map((b) => b.id)]);
    // a group names its members, so one hidden member hides it
    for (const g of groups) if (inHidden(g) || g.members.some((m) => ids.has(m))) ids.add('g:' + g.id);
    return { ids, sections };
}

/** An entry that belongs to something hidden: by its bot or chat, a job also by its two ends, a mission by its team. */
function belongsToHidden(x) {
    if (!x || typeof x !== 'object') return false;
    return isHidden(x.botId) || isHidden(x.chatId) || isHidden(x.supervisor)
        || [x.from, x.to].some((end) => end && typeof end === 'object' && (isHidden(end.botId) || isHidden(end.chatId)))
        || (Array.isArray(x.team) && x.team.some(belongsToHidden));
}

/** Takes the entries of hidden bots out of lists and out of maps kept by their ids ('a>b' in the counts of the jobs). */
function scrub(v) {
    if (Array.isArray(v)) return v.filter((x) => !belongsToHidden(x)).map(scrub);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).filter(([k]) => !k.split('>').some(isHidden)).map(([k, x]) => [k, scrub(x)]));
}

/** The frame as this device may show it; null = not at all. @param {any} f */
export function presentable(f) {
    if (!choice.on) return f;
    if (isHidden(f.chatId) || isHidden(f.botId)) return null;
    // a chat that is shown stays as it is
    if (f.chatId) return f;
    if (f.type === 'bots') {
        const { ids, sections } = collect(f.bots, f.groups, f.categories || []);
        for (const id of ids) hidden.add(id);
        choice.ids = [...hidden];
        save();
        f = { ...f, bots: f.bots.filter((b) => !isHidden(b.id)), groups: f.groups.filter((g) => !isHidden('g:' + g.id)), categories: (f.categories || []).filter((c) => !sections.has(c.id)) };
    }
    if (choice.people && f.type === 'people') f = { ...f, list: [], chats: [] };
    if (choice.people && f.type === 'contacts') f = { ...f, list: [] };
    return scrub(f);
}

/** Switches it on or off; without anything chosen there is nothing to switch on. @param {boolean} on */
export function setPresenting(on) {
    if (on === choice.on || (on && !presentationReady())) return;
    if (on) choice.ids = [...collect(state.bots, state.groups, state.categories).ids];
    choice.on = on;
    save();
    location.reload();
}

/** Ids a list of bots to tick does not show but has to keep when it is saved. @param {string[] | null | undefined} ids */
export const hiddenTicks = (ids) => (ids || []).filter((id) => isHidden(id)).map((id) => {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = id;
    cb.checked = true;
    cb.hidden = true;
    return cb;
});

// ---------------------------------------------------------------- Setup

/** What to hide, in Setup; while it is on only the way back, without the names. */
export function renderPresentation() {
    el.presentationOn.checked = choice.on;
    el.presentationOn.disabled = !choice.on && !presentationReady();
    el.presentationChoice.hidden = choice.on;
    if (choice.on) { el.presentationList.replaceChildren(); el.presentationChats.replaceChildren(); return; }
    const box = (text, checked, change) => {
        const l = node('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.addEventListener('change', () => { change(cb.checked); save(); el.presentationOn.disabled = !presentationReady(); });
        l.append(cb, document.createTextNode(' ' + text));
        return l;
    };
    const entry = (list, id, text) => box(text, list.includes(id), (on) => {
        if (on) list.push(id);
        else list.splice(list.indexOf(id), 1);
    });
    el.presentationList.replaceChildren(
        ...sortedCategories().map((c) => entry(choice.sections, c.id, categoryPath(c))),
        ...(state.categories.length ? [entry(choice.sections, '', t('list.unfiled'))] : []),
        box(t('list.people'), choice.people, (on) => { choice.people = on; }),
    );
    el.presentationChats.replaceChildren(...[...state.bots.map((b) => [b.id, b.name]), ...state.groups.map((g) => ['g:' + g.id, g.name])]
        .sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => entry(choice.chats, id, name)));
}
