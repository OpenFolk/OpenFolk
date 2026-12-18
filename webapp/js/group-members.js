// The group editor's participants and its picture by the image model (wish of the user, 2026-12-15, like a new group in
// WhatsApp). The participants are grouped by the sections of the chat list like the agent filter of the tasks: a
// section's box ticks all of its bots and shows a dash while only some are ticked. The order in which bots were ticked
// stays: the first one answers without @.

import { AVATAR_EDGE, el, node, state } from './core.js';
import { t } from './i18n.js';
import { bot, fillAvatar, send } from './e2e.js';
import { categoryOf, sortedCategories } from './connection.js';
import { shrinkImage } from './voice.js';
import { autosaved } from './autosave.js';
import { dataUrlToBlob, imageModelKnown } from './editors.js';

/** The ticked bots in the order they joined. */
let order = /** @type {string[]} */ ([]);

/** The ids of the participants, the one answering without @ first. */
export const groupMemberIds = () => order.slice();

/** Fills the list for the editor: `members` the group's, [] for a new one. @param {string[]} members */
export function renderGroupMembers(members) {
    order = members.filter((id) => bot(id));
    const box = el.gMembers;
    const legend = box.querySelector('legend');
    box.replaceChildren(...(legend ? [legend] : []));
    const sections = sortedCategories()
        .map((c) => ({ title: c.name, bots: state.bots.filter((b) => categoryOf(b.id) === c.id) }))
        .filter((s) => s.bots.length);
    const rest = state.bots.filter((b) => !categoryOf(b.id));
    if (rest.length) sections.push({ title: sections.length ? t('list.unfiled') : '', bots: rest });
    box.classList.toggle('sectioned', sections.some((s) => s.title));
    for (const s of sections) {
        if (s.title) box.appendChild(sectionRow(s.title, s.bots.map((b) => b.id)));
        for (const b of s.bots) box.appendChild(botRow(b));
    }
    sync();
}

/** A section's heading with its box for all of its bots. @param {string} title @param {string[]} ids */
function sectionRow(title, ids) {
    const l = node('label', 'check member-head');
    const cb = /** @type {HTMLInputElement} */ (document.createElement('input'));
    cb.type = 'checkbox';
    cb.className = 'member-all';
    cb.dataset.ids = ids.join(',');
    cb.setAttribute('aria-label', t('board.pickAlso', { name: title }));
    cb.addEventListener('change', () => pick(ids, cb.checked));
    l.append(cb, node('span', '', title));
    return l;
}

/** A bot's row: box, avatar, name, field of work or role, and the hint at the first one. @param {any} b */
function botRow(b) {
    const l = node('label', 'check member-row');
    const cb = /** @type {HTMLInputElement} */ (document.createElement('input'));
    cb.type = 'checkbox';
    cb.className = 'member-one';
    cb.value = b.id;
    cb.addEventListener('change', () => pick([b.id], cb.checked));
    const row = node('span', 'agent-row');
    const av = node('span', 'avatar agent-avatar');
    fillAvatar(av, b, b.id);
    const text = node('span', 'agent-text');
    text.appendChild(node('span', 'agent-name', b.name));
    const role = b.area || b.role || '';
    if (role) text.appendChild(node('span', 'agent-role', role));
    row.append(av, text);
    const first = node('span', 'member-first', t('group.firstAnswers'));
    first.hidden = true;
    l.append(cb, row, first);
    return l;
}

/** Adds bots to the end of the order or takes them out. @param {string[]} ids @param {boolean} on */
function pick(ids, on) {
    order = on ? [...order, ...ids.filter((id) => !order.includes(id))] : order.filter((id) => !ids.includes(id));
    sync();
}

/** The boxes, the sections' dashes and the hint at the first one as the order says. */
function sync() {
    for (const cb of /** @type {NodeListOf<HTMLInputElement>} */ (el.gMembers.querySelectorAll('input.member-one'))) {
        cb.checked = order.includes(cb.value);
        const first = /** @type {HTMLElement | null} */ (cb.parentElement?.querySelector('.member-first'));
        if (first) first.hidden = order[0] !== cb.value || order.length < 2;
    }
    for (const cb of /** @type {NodeListOf<HTMLInputElement>} */ (el.gMembers.querySelectorAll('input.member-all'))) {
        const ids = (cb.dataset.ids || '').split(',');
        const n = ids.filter((id) => order.includes(id)).length;
        cb.checked = n === ids.length;
        cb.indeterminate = n > 0 && n < ids.length;
    }
}

// ---------------------------------------------------------------- The picture by the image model

/** Motifs asked for before, so the next one differs. */
let shown = 0;
let timer = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined);
const aiButton = () => /** @type {HTMLButtonElement} */ (document.getElementById('group-avatar-ai'));

/** Whether a group's picture is on its way (an older backend does not say so in its answer). */
export const groupAvatarPending = () => Boolean(aiButton()?.disabled);

/** "Create with AI" in the group's editor: a symbolic picture from its name and its participants' fields of work. */
export function createGroupAvatarWithAi() {
    const button = aiButton();
    if (!button || button.disabled) return;
    const hint = document.getElementById('group-avatar-hint');
    const missing = !imageModelKnown();
    if (hint) hint.hidden = !missing;
    if (missing) return;
    const name = el.gName.value.trim();
    if (!name && !order.length) { showError(t('group.aiNeedsName')); return; }
    if (!state.online.length) { showError(t('editor.suggestOffline')); return; }
    el.gError.hidden = true;
    button.disabled = true;
    button.dataset.label = button.textContent || '';
    button.textContent = t('editor.thinking');
    clearTimeout(timer);
    timer = setTimeout(() => { if (button.disabled) void receiveGroupAvatar({ error: t('editor.noAnswer') }); }, 120000);
    const members = order.map((id) => bot(id)).filter(Boolean).map((b) => ({ name: b.name, role: [b.area, b.role].filter(Boolean).join(' – ') }));
    send({
        type: 'bot_suggest',
        request: { what: 'avatar', folder: '', name, role: '', tone: '', model: 'default', previous: shown ? ['x'] : [], group: { members } },
    });
}

/** The answer to it: the picture into the editor, shrunk like an uploaded one. @param {{ result?: any, error?: string }} f */
export async function receiveGroupAvatar(f) {
    const button = aiButton();
    clearTimeout(timer);
    if (button) { button.disabled = false; button.textContent = button.dataset.label || button.textContent; }
    if (el.gEditor.hidden) return;
    if (f.error || !f.result?.image) { showError(f.error || t('editor.noSuggestion')); return; }
    shown++;
    try {
        state.groupAvatarData = await shrinkImage(dataUrlToBlob(f.result.image), AVATAR_EDGE, true);
        fillAvatar(el.gAvatar, { name: el.gName.value || 'G', avatar: state.groupAvatarData }, 'group');
        autosaved.group?.touch();
    } catch (err) { showError(t('editor.imageFailed', { error: /** @type {Error} */ (err).message })); }
}

/** @param {string} text */
function showError(text) {
    el.gError.textContent = text;
    el.gError.hidden = false;
}
