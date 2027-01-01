/* OpenFolk web app: menus, git changes and dialogs. */
import { renderMissionsPage, showMissionList } from './missions.js';
import { renderMarketPage } from './market.js';
import { checkPackageUpdate } from './packages.js';
import { sendTracked } from './outbox.js';
import { locale, t, tn } from './i18n.js';
import { $, MIN_BACKEND_PROTOCOL, PROTOCOL_VERSION, el, node, sortMachines, state, toast } from './core.js';
import { activePane, layoutPanes, paneFor, panes } from './panes.js';
import { bot, clockTime, conversation, conversationTitle, group, isConversation, isGroup, isPerson, modelOf, modelsOfChat, person, planOf, effortOf, effortInfo, thriftyOf, responsibleMachine, send, upper, machineOfChat, botAt, placeOfFrame, chatAt, guestPlaces, chatHomeOf } from './e2e.js';
import { archivedOf, isBlocked, isFavorite, isMuted, toggleFavorite, toggleMuted, categoryOf, categoryPath, parentCategory, peopleCategory, setCategory, sortedCategories } from './connection.js';
import { chatStatus, chatTitle, isBusy, listTap, renderChatList, rowMenu } from './list.js';
import { isFlagged, isUnread, toggleFlag, toggleUnread } from './chat-features.js';
import { closeChat, closeSplit, endSplit, openChat, sideAlternative, startConversation, paneActivated, renderChatHeader, renderHeaders } from './chat.js';
import { refreshMachinesPage, renderMachines, renderStatusBadge, wake } from './machines.js';
import { closeVscodeSession, ideHandoverLabel, openVscode, showInVscode } from './vscode.js';
import { closeChanges, editorDialogClosed, editorInline, flushEditor, moveBot, openBotSettings, openGroupEditor, openInfo, startChatMove } from './editors.js';
import { closeExplain } from './explain.js';
import { closePersonSide } from './person-side.js';
import { closeChats } from './chats.js';
import { closeTerminal } from './terminal.js';
import { closeKnowledge } from './knowledge.js';
import { closeDetail } from './detail.js';
import { closeBrowser } from './browser-view.js';
import { closeDashboard } from './dashboard.js';
import { closeVaultSide } from './vault.js';
import { alertDialog, confirmDialog, dangerDialog } from './dialogs.js';
import { commitLines, commitRows, foldCommits, takeCommit } from './git-commits.js';
import { closePalette } from './palette.js';
import { closeMicTest } from './mic-test.js';
import { autosave, autosaved, flushAutosave } from './autosave.js';
import { closeFiles, leaveFilePage, openFileOf } from './files.js';
import { closeTodos } from './todos.js';
import { openContextDetail } from './context-detail.js';
import { contactOf, replyContact } from './contacts.js';
import { pauseFacts, pauseHintApplies, pauseHintTip } from './pause-hint.js';

// ================================================================ Menus

/** From this context size the menu recommends a new conversation (every message sends everything along). */
const CONTEXT_LARGE = 300000;

export function tokensShort(n) {
    return n >= 1e6 ? t('tokens.millions', { n: (n / 1e6).toLocaleString(locale(), { maximumFractionDigits: 1 }) }) : `${Math.max(1, Math.round(n / 1000))}k`;
}

/** How full a session's context is, 0 to 1; null while its engine has not reported the model's window. */
export function contextShare(id) {
    const tokens = state.context[id], max = state.contextMax[id];
    return tokens && max ? Math.min(1, tokens / max) : null;
}

/**
 * The share as a figure in the chat list: amber from 60 %, red from 80 %; below, nothing, so the list stays calm (#91:
 * no ring around every avatar, the fill is too technical a figure for every row). Null for no figure.
 */
export function listContextLevel(id) {
    const share = contextShare(id) ?? 0;
    return share >= 0.8 ? 'critical' : share >= 0.6 ? 'warning' : null;
}

/** The three steps of the bar; red from 80 %, where a compaction is near. */
export function contextLevel(share) {
    return share >= 0.8 ? 'critical' : share >= 0.4 ? 'warning' : 'ok';
}

export function percent(share) {
    return share.toLocaleString(locale(), { style: 'percent', maximumFractionDigits: 0 });
}

/** "588,000 of 1,000,000 tokens (59%)" */
export function contextFigures(id) {
    const share = contextShare(id);
    return share === null ? '' : t('chat.contextOf', { tokens: state.context[id].toLocaleString(locale()), max: state.contextMax[id].toLocaleString(locale()), percent: percent(share) });
}

/**
 * How long Claude's prompt cache of the chat lasts (wish of the user, 2026-12-17): the minutes left and until when, or
 * since when it ran out, so a long pause can be seen coming. Empty for a chat without a cache to judge (not Claude,
 * at work, nothing sent yet). @param {string} id
 */
export function cacheLine(id, now = Date.now()) {
    const f = pauseFacts(id, now);
    if (!f) return '';
    const end = f.lastActive + f.cacheMinutes * 60000;
    if (end <= now) return t('chat.cacheGone', { minutes: String(Math.floor((now - end) / 60000)) });
    return t('chat.cacheLeft', { minutes: String(Math.ceil((end - now) / 60000)), time: clockTime(new Date(end).toISOString()) });
}

/** Engines other than Claude may report no figures at all (Cursor over ACP): their ring and menu show anyway, so
 *  "Clear context" stays reachable (#92). Claude always reports, so there no figure means no session yet. */
const ringWithoutFigures = (id) => Boolean(bot(id)) && engineOfModel(modelOf(id)) !== 'claude';

/**
 * The ring next to the composer's plus (wish of the user, 2026-12-02): filled clockwise by the context's share, the
 * percentage inside, the exact figures in its tooltip. Without a known window an empty ring with the tokens used;
 * without anything known it hides, except for an engine that may report nothing (an empty ring with a dash).
 * @param {HTMLElement} ring @param {string} id
 */
export function fillContextRing(ring, id) {
    const share = contextShare(id);
    const tokens = state.context[id];
    ring.hidden = share === null && !tokens && !ringWithoutFigures(id);
    if (ring.hidden) return;
    const r = 13;
    const length = 2 * Math.PI * r;
    const filled = share === null ? 0 : Math.min(1, share) * length;
    ring.className = 'context-ring' + (share === null ? '' : ' ' + contextLevel(share));
    const figures = share !== null ? contextFigures(id) : tokens ? t('chat.context', { tokens: tokensShort(tokens) }) : t('chat.contextNone');
    const title = () => [figures, cacheLine(id)].filter(Boolean).join('\n');
    ring.title = title();
    ring.setAttribute('aria-label', ring.title);
    // the time left of the prompt cache runs on while the ring stands: its tooltip is reckoned again on pointing at it
    ring.onpointerenter = () => { ring.title = title(); };
    const label = share !== null ? String(Math.round(share * 100)) + '%' : tokens ? tokensShort(tokens) : '–';
    ring.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle class="track" cx="16" cy="16" r="${r}"/>`
        + (filled ? `<circle class="fill" cx="16" cy="16" r="${r}" stroke-dasharray="${filled.toFixed(2)} ${length.toFixed(2)}"/>` : '') + '</svg>';
    ring.appendChild(node('span', 'value', label));
}

// Menu icons: lines 24×24 like the other icons of the app (stroke in text color, see svg in chat.css)
export const ICONS = {
    unread: '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 20 12z"/><circle cx="18" cy="6" r="3" fill="currentColor"/>',
    moveTo: '<path d="M4 12h11m0 0l-4-4m4 4l-4 4"/><path d="M19 5v14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    conversation: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/><path d="M12 9v6M9 12h6"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    close: '<path d="M7 7l10 10M17 7L7 17"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
    starOff: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/><path d="M3 3l18 18"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    bellOff: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/><path d="M3 3l18 18"/>',
    restart: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
    rewind: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    delete: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
    group: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.5 13h.01M14.5 13h.01"/>',
    reply: '<path d="M9 15l-5-5 5-5"/><path d="M4 10h10a6 6 0 0 1 6 6v4"/>',
    like: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
    unlike: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/><path d="M3 3l18 18"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
    unpin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7M3 3l18 18"/>',
    speaker: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
    block: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    forward: '<path d="M15 5l5 5-5 5"/><path d="M20 10H10a6 6 0 0 0-6 6v4"/>',
    // two speech bubbles: a second voice on the answer
    opinion: '<path d="M4 5h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H9l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M16 9h4a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-1v3l-4-3h-4a1 1 0 0 1-1-1v-1"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    file: '<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>',
    upload: '<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>',
    split: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
    // a window in front of another: "New window" of the desktop app
    windowNew: '<rect x="8" y="8" width="13" height="11" rx="2"/><path d="M16 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h1"/>',
    download: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>',
    share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
    // an open folder: the file in Explorer or Finder
    reveal: '<path d="M3 18V6a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v3"/><path d="M3 18l3-7h16l-3 7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>',
    git: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 8.5v7M18 10.5c0 4-6 3-11 5.5"/>',
};

/**
 * The button of a list row that opens its details (settings, edit form) in a pop-up, the same everywhere in Setup and on
 * the bot page (wish of the user, 2026-12-22): round, an icon fitting what opens, its words as tooltip and label;
 * removing beside it is the trash icon of rowTrash.
 * @param {'sliders' | 'pencil' | 'key'} icon @param {string} label @param {string} [cls]
 */
export function rowButton(icon, label, cls = '') {
    const b = /** @type {HTMLButtonElement} */ (node('button', `round chats-close row-open ${cls}`.trim()));
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>`;
    return b;
}

/** Removing a list row, beside its rowButton: the trash icon with its words as tooltip. @param {string} label @param {string} [cls] */
export function rowTrash(label, cls = '') {
    const b = /** @type {HTMLButtonElement} */ (node('button', `round chats-close row-trash ${cls}`.trim()));
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.delete}</svg>`;
    return b;
}

/** Uniform menu entry: first the icon, then the label. */
export function menuButton(icon, text, cls) {
    const b = node('button', cls || '');
    b.type = 'button';
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon] || ''}</svg>`;
    b.appendChild(node('span', '', text));
    return b;
}

/** The entries of a contact on another relay: compared or not, a changed key accepted, removing it. */
function contactEntries(id) {
    const c = contactOf(id);
    if (!c || c.state === 'request' || c.state === 'declined') return [];
    return [...(c.keyChanged ? [['contact_trust_key', 'check', t('contacts.trustKey')]]
        : [c.verified ? ['contact_unverify', 'check', t('contacts.unmarkVerified')] : ['contact_verify', 'check', t('contacts.markVerified')]]),
    ['contact_remove', 'delete', t('contacts.remove'), 'danger']];
}

/**
 * The entries of a chat's menu as buttons with `data-action` (handled by chatMenuAction). `onPage`: for the bot's page
 * (info) and the group editor, which are the info or the editor. Open changes and the search are not among them: the
 * chat's head has a button for each (wish of the user, 2026-11-30).
 */
export function chatMenuButtons(id, onPage = false) {
    const b = isGroup(id) ? null : bot(id);
    // Without an awake machine nobody answers a new conversation
    const asleep = Boolean(b) && !machineOfChat(id);
    const fav = isFavorite(id) ? ['favorite', 'starOff', t('menu.unfavorite')] : ['favorite', 'star', t('menu.favorite')];
    // No notification for answers and routines of this chat; approvals and questions still come (every device)
    const mute = isMuted(id) ? ['mute', 'bell', t('menu.unmute')] : ['mute', 'bellOff', t('menu.mute')];
    // read or unread by hand (the list's menu; the page of the bot is opened from the chat, so it has none)
    // a flag as in a mail program (wish of the user, 2026-12-12): the chat stands in the list's block "Flagged" until taken away
    const flag = onPage ? [] : [isFlagged(id) ? ['flag', 'flag', t('list.unflag')] : ['flag', 'flag', t('list.flag')]];
    const read = onPage ? [] : [isUnread(id) ? ['unread', 'check', t('list.markRead')] : ['unread', 'unread', t('list.markUnread')], ...flag];
    const conversationNew = ['conversation_new', 'conversation', t('conversation.new'), '', asleep];
    // the main chat with its context into a conversation; the bot's machine holds the session
    const mainMove = ['main_to_conversation', 'moveTo', t('menu.mainToConversation'), '', asleep];
    const vscode = ['vscode', 'monitor', t('menu.vscode')];
    // the chat straight into the IDE of its machine, when one is set up (wish of the user, 2026-12-10)
    const ideLabel = onPage ? null : ideHandoverLabel(id);
    const ide = ideLabel ? [['ide', 'monitor', ideLabel]] : [];
    // "New session" is not among the entries: chatSwitches puts it below the context at the top
    // without the right to manage bots their settings, copies and removal are not offered (Person.manageBots)
    const editBot = state.manageBots ? [['edit', 'pencil', t('menu.editBot')]] : [];
    // The bot's machine makes the copy (its folder is there); a bot of an admin's setup is not the account's to copy
    const duplicate = b && !b.managed && state.manageBots ? [['duplicate', 'copy', t('menu.duplicateBot'), '', asleep]] : [];
    // A bot from an agent package shows its version and looks for a newer one. Writing one as a package is no menu
    // entry any more: the bot's settings show it greyed out as "Offer in the agent marketplace" (wish of the user, 2026-12-10)
    const pkg = !b || b.managed || !b.package || !state.manageBots ? []
        : [['package_update', 'upload', b.package.update ? t('package.updateTo', { version: b.package.update }) : t('package.version', { id: b.package.id, version: b.package.ref || '–' }), '', asleep]];
    // The folder of the list the chat is in; conversations follow their bot, the group editor has a field of its own
    const cat = categoryOf(id);
    const catName = cat ? (state.categories.find((c) => c.id === cat) || {}).name : '';
    const folder = ['category', 'folder', catName ? t('menu.categoryIn', { name: catName }) : t('menu.category')];
    const entries = isPerson(id)
        ? [...read, fav, mute, folder, ...contactEntries(id), isBlocked(id) ? ['person_block', 'block', t('people.unblock')] : ['person_block', 'block', t('people.block'), 'danger'],
            ['person_delete', 'delete', t('people.deleteChat'), 'danger']]
        : !b
        ? [...(onPage ? [] : [['group', 'group', t('menu.editGroup')]]), ...read, fav, mute, ...(onPage ? [] : [folder]), ['group_delete', 'delete', t('menu.deleteGroup'), 'danger']]
        : isConversation(id)
            // renaming is the tab's (a double click, a long press) and the list's, not the page's (wish of the user, 2026-12-01)
            ? [...(onPage ? [] : [conversationNew, ['rename', 'pencil', t('menu.renameConversation')]]),
                // the main chat is the bot's row and the first tab: not in the context menu (wish of the user, 2026-11-30)
                // "To the main chat" is in the tab's menu (wish of the user, 2026-12-01)
                // read or unread and the flag here too: the row has no buttons on hover any more (2026-12-17)
                ...(onPage ? [] : [...ide, vscode, ...editBot]), ...read,
                // the bot's page has no "Close": the x on the tab and this menu do that (wish of the user, 2026-11-30)
                ...(onPage ? [] : [['to_archive', 'archive', t('menu.toArchive')]]),
                // deleting in the tab's menu and the panel "Chats", not in the list's menu (wish of the user, 2026-11-30)
                ]
            : onPage
                // the page is the bot's, the same from each of its chats (wish of the user, 2026-12-10)
                // no "New chat" on the bot's page: the "+" of the tabs and the panel "Chats" do that (wish of the user, 2026-11-30)
                // the sessions on the machine are the last section of the panel "Chats" (wish of the user, 2026-12-01)
                // no "Move to a chat of its own" on the page, only in the list's menu (wish of the user, 2026-12-10)
                ? [...duplicate, ...pkg, ...read, fav, mute, folder, ...(state.manageBots ? [['delete', 'delete', t('menu.deleteBot'), 'danger']] : [])]
                // no "Edit bot" on a bot's row: "Info, routines" opens the same page with its settings (wish of the user, 2026-12-10)
                : [conversationNew, mainMove, ...ide, vscode, ['info', 'info', t('menu.info')], ...duplicate, ...pkg, ...read, fav, mute, folder];
    return entries.map(([action, icon, text, cls, disabled]) => {
        const k = menuButton(icon, text, cls);
        k.dataset.action = action;
        k.disabled = Boolean(disabled);
        if (action === 'conversation_new') k.title = t('conversation.explain');
        if (action === 'main_to_conversation') k.title = t('menu.mainToConversationExplain');
        return k;
    });
}

/**
 * The menu of the context ring in the composer (wish of the user, 2026-12-02), opened like the model's: the figures, a
 * hint when the context is large, "Compact" (Claude only: its /compact sums the conversation up and goes on with the
 * summary), "New session with handover" (every engine: the bot writes a note, the next message starts afresh with
 * it) and "Clear context" (a new session). The bot's page no longer shows the context.
 * @param {string} id @param {() => void} picked
 */
function contextSwitch(id, picked) {
    const b = bot(id);
    const tokens = b ? state.context[id] || 0 : 0;
    if (!b || (!tokens && !ringWithoutFigures(id))) return null;
    const box = node('div', 'context-switch');
    const info = node('div', 'menu-info' + (tokens >= CONTEXT_LARGE ? ' large' : ''));
    info.append(node('strong', '', !tokens ? t('menu.contextNone') : contextShare(id) === null ? t('menu.contextTokens', { tokens: tokens.toLocaleString(locale()) }) : t('menu.contextOf', { figures: contextFigures(id) })));
    if (tokens >= CONTEXT_LARGE) info.append(node('span', '', t('menu.contextLarge')));
    // a long chat after a pause (wish of the user, 2026-12-19): the same note as the line above the input, here too
    // once it was answered or switched off, with its conditions as the tooltip
    if (pauseHintApplies(id)) {
        const pause = node('span', 'menu-pause', t('menu.contextPause'));
        pause.title = pauseHintTip(id);
        info.append(pause);
    }
    const buttons = node('div', 'context-actions');
    const chip = (action, text, title, run) => {
        const k = node('button', 'chip', text);
        k.type = 'button';
        k.dataset.action = action;
        k.title = title;
        k.addEventListener('click', (ev) => { ev.stopPropagation(); picked(); run(); });
        buttons.appendChild(k);
    };
    // one word each (wish of the user, 2026-12-14); what they do is explained on "Details"
    const claude = engineOfModel(modelOf(id)) === 'claude';
    if (claude) {
        chip('compact', t('menu.compactContext'), t('menu.compactExplain'), () => {
            sendTracked({ type: 'send', chatId: id, text: '/compact' }, machineOfChat(id) || undefined);
        });
    }
    // every engine: the bot writes a note for itself, the next message starts a fresh session with it (plan B6)
    if (tokens) {
        chip('handover', t('menu.handoverShort'), t('menu.handoverExplain'), () => {
            send({ type: 'handover', chatId: id }, machineOfChat(id) || undefined);
        });
    }
    // what clearing costs in the tooltip: the bot's base load comes again (2026-12-15)
    chip('restart', t('menu.clearShort'), `${t('menu.newSession')}. ${t('menu.clearCost')}`, () => { void chatMenuAction(id, 'restart', box); });
    // last (wish of the user, 2026-12-14), every engine: what the buttons do; with Claude also what fills the context
    // and the MCP servers to switch off for this chat (getContextUsage, toggleMcpServer)
    chip('context_detail', t('context.open'), t('context.openExplain'), () => openContextDetail(id, claude));
    box.append(info, buttons);
    return box;
}

/**
 * Model and machine switch of a chat. `picked` runs after a choice: the menu closes, the bot's page shows the new
 * state. `onPage`: the bot's page, without the model (the composer's chip has it).
 */
export function chatSwitches(id, picked, onPage = false) {
    const b = isGroup(id) ? null : bot(id);
    const parts = [];
    // the bot's page leaves the model to the chip in the composer (wish of the user, 2026-11-29)
    if (b && !onPage) parts.push(modelSwitch(id, picked));
    // the machine too sits in the composer now, next to the model (wish of the user, 2026-11-29)
    const machineRow = onPage ? null : machineSwitch(b, picked, id);
    if (machineRow) parts.push(machineRow);
    return parts;
}

/**
 * The menu of a chat on a long press or right click in the list: only its entries, led by "New conversation" and
 * "Move to a conversation" (chatMenuButtons puts them first). Model and machine are the chips in the composer, the
 * context size is on the bot's page (wish of the user, 2026-11-30).
 */
export function fillChatMenu(menu, id) {
    delete menu.dataset.view;
    menu.replaceChildren(...chatMenuButtons(id));
}

// Model switch at the top of the chat menu: takes effect right away, the context stays (in the main chat for the bot,
// in a conversation only for it). Names and what is behind 'default' come from the CLI of the bot's machine (modelsOfChat);
// always the model that really runs is shown, never "Default".
const MODEL_SHORT = ['fable', 'opus', 'sonnet', 'haiku'];
const CODEX_FAMILIES = ['astra', 'sol', 'terra', 'luna'];
// OpenCode's free models (Zen), strongest first: its list names no size, so the order is ours, by family so a new
// version keeps its place. From the tiers and SWE-bench scores of github.com/vava-nessa/free-coding-models (2026-11-29,
// mostly self-reported); a model not named here follows in OpenCode's order. Zen's free offer changes: revisit then.
const OPENCODE_RANK = [/\/beam/, /\/flint/, /\/nemotron.*super/, /\/big-pickle/, /\/deepseek.*flash/, /\/mimo.*flash/, /\/nemotron.*lightning/, /\/tidepool/, /\/iceman/, /\/hy\d*-flash/];
// Other engines: in the switch by their name as soon as the machine offers them (login present)
const ENGINES = { codex: 'Codex', cursor: 'Cursor', copilot: 'Copilot', antigravity: 'Antigravity', opencode: 'OpenCode', hermes: 'Hermes', qwen: 'Qwen Code', goose: 'Goose', langdock: 'Langdock', get endpoint() { return t('ai.endpointName'); } };

/**
 * Short name that really runs: 'default' → 'opus' as long as the CLI takes Opus as default, an engine on its own
 * ('opencode') → the model it takes ('opencode:opencode/big-pickle').
 */
function actualModel(model, list = state.models) {
    const target = (list.find((m) => m.value === model) || {}).resolvedModel || model;
    const alias = list.find((m) => (MODEL_SHORT.includes(m.value) || (ENGINES[model] && m.value.startsWith(model + ':'))) && m.resolvedModel === target);
    return alias ? alias.value : model;
}

/**
 * A model's name without its version, as withoutVersion() in shared/protocol.ts: "Opus 5.5" → "Opus". The app names
 * models by family only (decision of the user, 2026-11-16).
 */
export function withoutVersion(name) {
    const short = name.replace(/[\s-]+v?\d+(?:[.-]\d+)*(?![\w.])/gi, '').replace(/\s{2,}/g, ' ').trim();
    return short || name;
}

/**
 * An OpenCode model by its family, like Sol for Codex: "DeepSeek V4.1 Flash Free (OpenCode)" → "DeepSeek Flash".
 * All of OpenCode's own models are free, so "Free" says nothing; the hint about training is in the settings.
 * Older backends put the hint into the name (", gratis, …"), which goes too.
 */
function opencodeShort(name) {
    return withoutVersion(opencodeFull(name).replace(/\s+Free$/i, ''));
}

/** An OpenCode model's name with version, without the engine and an older backend's hint: "DeepSeek V4.1 Flash Free". */
function opencodeFull(name) {
    return name.replace(/ \(OpenCode\)$/, '').replace(/,.*$/, '').trim();
}

/** A Codex model by its family, with the version after it: "GPT-6.1-Sol (Codex)" → "Sol" or "Sol 6.1". */
function codexName(name, withVersion) {
    return name.replace(/ \(Codex\)$/, '').replace(/^GPT-([\d.]+)[\s-]+(\S+)$/i, withVersion ? '$2 $1' : '$2');
}

/**
 * Short name, e.g. "Opus" or "Sol", for the list and texts; `withVersion` for the composer and the switch, where
 * there is room: "Opus 5.5", "Sol 6.1" (wish of the user, 2026-11-29). The chat's event of a model change has the
 * full name too (modelFullName() in shared/protocol.ts).
 */
export function modelDisplay(model, list = state.models, withVersion = false) {
    const entry = list.find((m) => m.value === model);
    const target = entry ? entry.resolvedModel : model;
    const alias = list.find((m) => m.value !== 'default' && !ENGINES[m.value] && m.resolvedModel === target);
    const name = (alias || entry || {}).displayName;
    if (name && target.startsWith('codex:')) return codexName(name, withVersion);
    if (name && target.startsWith('opencode:')) return withVersion ? opencodeFull(name).replace(/\s+Free$/i, '') : opencodeShort(name);
    if (name) return withVersion ? name : withoutVersion(name);
    // list from the machine not there yet
    return model === 'default' ? t('model.default') : withoutVersion(model.charAt(0).toUpperCase() + model.slice(1));
}

// Only compare explicit GPT versions within the same named family; unknown model names stay available.
function latestCodexModels(models) {
    const latest = new Map();
    for (const model of models) {
        if (!model.value.startsWith('codex:')) continue;
        const match = /^GPT-([\d.]+)[\s-]+(\S+)\s*\(Codex\)$/i.exec(model.displayName);
        if (!match) continue;
        const family = match[2].toLowerCase();
        const previous = latest.get(family);
        if (!previous || match[1].localeCompare(previous.version, undefined, { numeric: true }) > 0) latest.set(family, { version: match[1], value: model.value });
    }
    return new Set([...latest.values()].map((model) => model.value));
}

/** The engine a model value belongs to, as engineOf() in shared/protocol.ts. */
export function engineOfModel(value) {
    return Object.keys(ENGINES).find((name) => value === name || value.startsWith(name + ':')) || 'claude';
}

/**
 * The models of the switch per engine, in its order, each with the text of its chip and the full name: the machine's
 * list without older Codex versions and without an engine's own entry ("OpenCode") once it lists models of its own: that
 * entry only follows the engine's default, which is one of them (decision of the user, 2026-11-29). Plus `current` if
 * the list lacks it.
 * `locked`: the plan does not include it, shown but not to be chosen.
 * @returns {Map<string, { value: string, text: string, fullName: string, locked?: boolean }[]>}
 */
function modelGroups(models, current) {
    const latest = latestCodexModels(models);
    const olderCodex = new Set(models.filter((m) => m.value.startsWith('codex:') && /^GPT-[\d.]+[\s-]+\S+\s*\(Codex\)$/i.test(m.displayName) && !latest.has(m.value)).map((m) => m.value));
    const values = models.length ? models.map((m) => m.value).filter((v) => !olderCodex.has(v) && !(ENGINES[v] && models.some((m) => m.value.startsWith(v + ':'))) && (MODEL_SHORT.includes(v) || ENGINES[v] || Object.keys(ENGINES).some((engine) => v.startsWith(engine + ':')))) : [...MODEL_SHORT];
    if (current && !values.includes(current) && !olderCodex.has(current)) values.push(current);
    const byEngine = new Map();
    for (const value of values) {
        const engine = engineOfModel(value);
        if (!byEngine.has(engine)) byEngine.set(engine, []);
        byEngine.get(engine).push(value);
    }
    const groups = new Map();
    for (const engine of ['claude', ...Object.keys(ENGINES)]) {
        const entries = byEngine.get(engine);
        if (!entries) continue;
        if (engine === 'claude') entries.sort((a, b) => (MODEL_SHORT.indexOf(a) < 0 ? 99 : MODEL_SHORT.indexOf(a)) - (MODEL_SHORT.indexOf(b) < 0 ? 99 : MODEL_SHORT.indexOf(b)));
        if (engine === 'codex') {
            const rank = (value) => {
                const name = models.find((m) => m.value === value)?.displayName || '';
                const family = /^GPT-[\d.]+[\s-]+(\S+)\s*\(Codex\)$/i.exec(name)?.[1].toLowerCase();
                const index = family ? CODEX_FAMILIES.indexOf(family) : -1;
                return index < 0 ? CODEX_FAMILIES.length : index;
            };
            entries.sort((a, b) => rank(a) - rank(b));
        }
        if (engine === 'opencode') {
            const rank = (value) => {
                const index = OPENCODE_RANK.findIndex((family) => family.test(value));
                return index < 0 ? OPENCODE_RANK.length : index;
            };
            entries.sort((a, b) => rank(a) - rank(b));
        }
        groups.set(engine, entries.map((value) => {
            const entry = models.find((m) => m.value === value);
            let text = ENGINES[value] || (MODEL_SHORT.includes(value) ? value.charAt(0).toUpperCase() + value.slice(1) : (entry?.displayName || value).replace(/ \((Codex|Cursor|Copilot|Antigravity|OpenCode|Hermes|Qwen Code|Goose|Langdock|Endpoint)\)$/, ''));
            let fullName = text;
            // with the version where the machine names it ("Opus 5.5", "Sol 6.1"); the name alone until its list is there
            if ((entry || (engine === 'claude' && !MODEL_SHORT.includes(value))) && ['claude', 'codex', 'opencode'].includes(engine) && value !== 'codex' && value !== 'opencode') text = modelDisplay(value, models, true);
            if (engine === 'opencode' && value !== 'opencode') fullName = opencodeFull(fullName);
            if (engine === 'claude' && !MODEL_SHORT.includes(value) && entries.some((v) => MODEL_SHORT.includes(v) && modelDisplay(v, models, true) === text)) text = t('model.pinned', { name: text });
            return { value, text, fullName, ...(entry?.locked ? { locked: true } : {}) };
        }));
    }
    return groups;
}

/**
 * One step smaller within the engine, or null: Claude Fable and Opus → Sonnet → Haiku; Codex only to a "-mini" of the
 * same model the machine lists. Other engines and unknown models get none: their lists carry no size to go by.
 */
export function smallerModel(value, models = state.models) {
    if (!value) return null;
    const entry = models.find((m) => m.value === value);
    const target = String((entry && entry.resolvedModel) || value).toLowerCase();
    const engine = engineOfModel(value);
    if (engine === 'claude') {
        const next = { fable: 'sonnet', opus: 'sonnet', sonnet: 'haiku' }[MODEL_SHORT.find((f) => target.includes(f))];
        return next && (!models.length || models.some((m) => m.value === next)) ? next : null;
    }
    if (engine === 'codex' && target.startsWith('codex:') && !target.endsWith('-mini')) {
        const mini = models.find((m) => m.value === `${target}-mini`);
        return mini ? mini.value : null;
    }
    return null;
}

/** The models a routine of the bot may take: those of the switch within the bot's engine (a routine keeps its session). */
export function routineModels(botId, own) {
    const models = modelsOfChat(botId);
    const engine = engineOfModel(modelOf(botId));
    return (modelGroups(models, own && engineOfModel(own) === engine ? own : '').get(engine) || []);
}

/**
 * The models a second opinion on an answer in `chatId` may take: all of the switch but the one the chat runs on, the
 * other engines first (a different model family catches different mistakes), each group in its order.
 * @returns {{ engine: string, title: string, models: { value: string, text: string, fullName: string }[] }[]}
 */
export function secondOpinionModels(chatId) {
    const models = modelsOfChat(chatId);
    const current = actualModel(modelOf(chatId), models);
    const own = engineOfModel(current);
    const groups = [...modelGroups(models, '')]
        .map(([engine, list]) => ({ engine, title: engine === 'claude' ? 'Claude' : ENGINES[engine], models: list.filter((m) => m.value !== current && !(m.value === own) && !m.locked) }))
        .filter((g) => g.models.length);
    return [...groups.filter((g) => g.engine !== own), ...groups.filter((g) => g.engine === own)];
}

function modelSwitch(chatId, picked) {
    const models = modelsOfChat(chatId);
    const current = actualModel(modelOf(chatId), models);
    const row = node('div', 'model-switch');
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', t('model.label'));
    // at the top one line of buttons: thinking effort, plan mode, thrifty mode (wish of the user, 2026-12-11: the
    // effort as one button left of "Plan", not a row of levels)
    const toggles = node('div', 'model-toggles');
    row.appendChild(toggles);
    const effort = effortSwitch(chatId, models, picked);
    if (effort) toggles.appendChild(effort);
    // plan mode, for a chat on Claude (the other engines have none to switch on)
    if (engineOfModel(current) === 'claude') {
        const on = planOf(chatId);
        const plan = node('button', 'chip model-plan' + (on ? ' on' : ''));
        plan.type = 'button';
        plan.setAttribute('aria-pressed', String(on));
        // a clipboard with a list: a plan to look at first (2026-12-10; the bare list did not fit)
        plan.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01"/></svg>';
        plan.appendChild(node('span', '', t('model.planMode')));
        plan.title = t(on ? 'model.planOff' : 'model.planHint');
        plan.addEventListener('click', (ev) => {
            ev.stopPropagation();
            setPlanMode(chatId, !on);
            picked();
        });
        toggles.appendChild(plan);
    }
    // thrifty mode next to it, for every engine: rules that spare tokens, and low effort unless one is chosen
    const thrifty = thriftyOf(chatId);
    const saver = node('button', 'chip model-thrifty' + (thrifty ? ' on' : ''));
    saver.type = 'button';
    saver.setAttribute('aria-pressed', String(thrifty));
    // a leaf: lighter work
    saver.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>';
    saver.appendChild(node('span', '', t('model.thrifty')));
    saver.title = t(thrifty ? 'model.thriftyOff' : 'model.thriftyHint');
    saver.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setThriftyMode(chatId, !thrifty);
        picked();
    });
    toggles.appendChild(saver);
    for (const [engine, entries] of modelGroups(models, current)) {
        const group = node('div', 'model-group');
        group.appendChild(node('div', 'model-group-title', engine === 'claude' ? 'Claude' : ENGINES[engine]));
        const buttons = node('div', 'model-group-buttons');
        for (const { value, text, fullName, locked } of entries) {
            const k = node('button', 'chip' + (value === current ? ' on' : ''), text);
            k.type = 'button';
            if (text !== fullName && (engine === 'codex' || engine === 'opencode')) k.title = fullName;
            k.setAttribute('role', 'radio');
            k.setAttribute('aria-checked', String(value === current));
            if (locked) {
                k.disabled = true;
                k.title = t('model.lockedHint');
            }
            k.addEventListener('click', (ev) => {
                ev.stopPropagation();
                chooseModel(chatId, value);
                picked();
            });
            buttons.appendChild(k);
        }
        group.appendChild(buttons);
        // in words below: a phone shows no tooltip
        if (entries.some((m) => m.locked)) group.appendChild(node('p', 'hint model-locked', t('model.lockedHint')));
        row.appendChild(group);
    }
    return row;
}

/**
 * The thinking effort of the chat's model (Claude, Codex) as one button: a gauge and the level that runs, a tap opens
 * the levels (a select: the phone's own picker). No entry "Default" when the level it runs at is known (wishes of the
 * user, 2026-12-10); choosing that level takes the chat's own away again. Marked while the chat has a level of its
 * own. Null for a model without levels.
 */
function effortSwitch(chatId, models, picked) {
    const { efforts, chosen, own, thrifty } = effortInfo(chatId, models);
    if (!efforts.length) return null;
    const known = Boolean(own && efforts.includes(own));
    const shown = chosen || (known ? own : '');
    const k = node('label', 'chip model-effort' + (chosen ? ' on' : ''));
    k.title = chosen ? t('model.effort') : t(thrifty ? 'model.thrifty' : 'model.effortDefaultHint');
    // a gauge: how hard it thinks
    k.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>';
    const select = /** @type {HTMLSelectElement} */ (node('select'));
    select.setAttribute('aria-label', t('model.effort'));
    for (const value of [...(known ? [] : ['']), ...efforts]) {
        const level = value ? t(`model.effortLevel.${value}`) : '';
        const text = t('model.effortChip', { effort: value ? level : thrifty && own ? t('model.effortThriftyIs', { effort: t(`model.effortLevel.${own}`) }) : t('model.effortDefault') });
        const o = /** @type {HTMLOptionElement} */ (node('option', '', text));
        o.value = value;
        select.appendChild(o);
    }
    select.value = shown;
    select.addEventListener('click', (ev) => ev.stopPropagation());
    select.addEventListener('change', () => {
        const value = select.value;
        // the level it runs at anyway takes the chat's own away, so it follows the default again
        const next = known && value === own ? '' : value;
        if (next !== chosen) setChatEffort(chatId, next);
        picked();
    });
    k.addEventListener('click', (ev) => ev.stopPropagation());
    k.appendChild(select);
    return k;
}

/** Thrifty mode of a bot's chat on or off; shown at once, the bot list from the backend confirms it. */
export function setThriftyMode(chatId, on) {
    const b = bot(chatId);
    if (!b) return;
    const target = conversation(chatId) || b;
    if (on) target.thrifty = true;
    else delete target.thrifty;
    renderHeaders();
    send({ type: 'thrifty_mode', chatId, on }, machineOfChat(chatId) || undefined);
}

/** A chat's thinking effort; shown at once, the bot list from the backend confirms it. */
export function setChatEffort(chatId, effort) {
    const b = bot(chatId);
    if (!b || effort === effortOf(chatId)) return;
    const target = conversation(chatId) || b;
    if (effort) target.effort = effort;
    else delete target.effort;
    renderHeaders();
    send({ type: 'chat_effort', chatId, effort }, machineOfChat(chatId) || undefined);
}

/** Plan mode of a bot's chat on or off; shown at once, the bot list from the backend confirms it. */
export function setPlanMode(chatId, on) {
    const b = bot(chatId);
    if (!b) return;
    const target = conversation(chatId) || b;
    if (on) target.plan = true;
    else delete target.plan;
    renderHeaders();
    send({ type: 'plan_mode', chatId, on }, machineOfChat(chatId) || undefined);
}

function chooseModel(chatId, model) {
    const b = bot(chatId);
    if (!b || model === actualModel(modelOf(chatId), modelsOfChat(chatId))) return;
    // show right away; the bot list from the backend confirms it, a refusal puts the old one back (modelRefused)
    const c = conversation(chatId);
    modelBefore.set(chatId, c ? c.model : b.model);
    if (c) c.model = model;
    else b.model = model;
    renderHeaders();
    renderChatList();
    send({ type: 'model', chatId, model }, machineOfChat(chatId) || undefined);
}

/** The model a chat had before a change still waiting for its machine's answer. */
const modelBefore = new Map();

/** The machine refused a model change (#103): the picker shows the old model again; the message says why. */
export function modelRefused(chatId) {
    if (!chatId || !modelBefore.has(chatId)) return;
    const before = modelBefore.get(chatId);
    modelBefore.delete(chatId);
    const c = conversation(chatId);
    const b = bot(chatId);
    if (c) c.model = before;
    else if (b) b.model = before;
    renderHeaders();
    renderChatList();
}

// Machine switch below: active is the machine the bot lives on. A tap on another one opens the bot editor to move it
// there, because the bot needs a folder on that machine (chosen or cloned); a sleeping one is woken for that once
// the user confirms it.
// Applies to the whole bot including conversations; the Claude sessions follow it, the history is shared.
/** The machines a bot or its chat can move to: the awake ones, the known ones, its own and the chat's. */
export function machineHosts(b, chatId = b.id) {
    const st = state.machineStatus;
    return sortMachines(new Set([...state.online, ...(st ? Object.keys(st.hosts || {}) : []), ...[b.machine, chatHomeOf(chatId)].filter(Boolean)]));
}

/** Conversations that belong to the bot itself (its tasks, a routine, a voice conversation, a job) stay with it. */
export function canMoveChat(chatId) {
    const c = conversation(chatId);
    return Boolean(c) && !(c.archived || c.talk || c.tasks || c.task || c.review || c.routine || c.job);
}

/**
 * The machines to choose from. In a further chat a row above says what moves: only this chat (the default, decision of
 * the user, 2026-12-06) or the whole bot; the main chat goes with the bot always.
 */
function machineSwitch(b, picked, chatId) {
    if (!b || machineHosts(b, chatId).length < 2) return null;
    if (!canMoveChat(chatId)) return machineRow(b, picked, chatId, false);
    const box = node('div', 'machine-choice');
    const draw = (only) => {
        const scope = node('div', 'model-switch machine-scope');
        scope.setAttribute('role', 'radiogroup');
        scope.setAttribute('aria-label', t('machine.scope'));
        for (const [value, label] of /** @type {[boolean, string][]} */ ([[true, t('machine.onlyChat')], [false, t('machine.wholeBot')]])) {
            const k = node('button', 'chip' + (value === only ? ' on' : ''), label);
            k.type = 'button';
            k.setAttribute('role', 'radio');
            k.setAttribute('aria-checked', String(value === only));
            k.addEventListener('click', (ev) => { ev.stopPropagation(); draw(value); });
            scope.appendChild(k);
        }
        box.replaceChildren(scope, machineRow(b, picked, chatId, only), ...(only ? [] : [node('div', 'menu-info', t('machine.wholeBotHint', { name: b.name }))]));
    };
    draw(true);
    return box;
}

/** `only`: the chips move this chat alone, else the bot. */
function machineRow(b, picked, chatId, only) {
    const hosts = machineHosts(b, chatId);
    const current = (only && chatHomeOf(chatId)) || b.machine || responsibleMachine(b);
    const row = node('div', 'model-switch machine-switch');
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', t('machine.label'));
    for (const h of hosts) {
        const awake = state.online.includes(h);
        const k = node('button', 'chip' + (h === current ? ' on' : '') + (awake ? '' : ' sleeping'), upper(h) + (awake ? '' : ' · ' + t('machine.asleep')));
        k.type = 'button';
        k.setAttribute('role', 'radio');
        k.setAttribute('aria-checked', String(h === current));
        k.addEventListener('click', (ev) => {
            ev.stopPropagation();
            picked();
            if (only) void moveChat(chatId, h);
            else chooseMachine(b, h, chatId);
        });
        row.appendChild(k);
    }
    return row;
}

/**
 * Moves a single further chat to a machine (chat_move); the bot, its main chat and its routines stay. Files not
 * committed stay behind (decision of the user, 2026-12-06): said before, with their number.
 */
export async function moveChat(chatId, host) {
    const b = bot(chatId);
    const current = b && (chatHomeOf(chatId) || b.machine || responsibleMachine(b));
    if (!b || host === current) return;
    if (!state.manageBots) { toast(t('bots.notAllowed'), 5000); return; }
    if (chatStatus(chatId).state !== 'idle') { void alertDialog(t('machine.moveChatBusy')); return; }
    const old = [current, host, b.machine].find((m) => m && state.online.includes(m) && !state.capabilities[m]?.chatMove);
    if (old) { void alertDialog(t('machine.moveChatOld', { machine: upper(old) })); return; }
    const leave = Boolean(current) && !state.online.includes(current);
    if (leave && !(await confirmDialog(t('machine.moveChatLeave', { from: upper(current), to: upper(host) }), { ok: t('machine.moveChatLeaveOk') }))) return;
    const { files } = gitCountOf(botAt(chatId));
    if (!leave && files && !(await confirmDialog(t('machine.moveChatFiles', { from: upper(current), to: upper(host), files: tn('git.files', files) }), { ok: t('machine.moveChatOk') }))) return;
    if (!state.online.includes(host) && !state.waking[host]) wake(host);
    startChatMove(chatId, host, leave);
}

export function chooseMachine(b, host, chatId = b.id) {
    if (host === (b.machine || responsibleMachine(b))) return;
    // The sessions move along; a running job would be cut off
    const working = Object.entries(state.states).some(([cid, s]) => bot(cid) === b && (s === 'thinking' || s === 'waiting'));
    if (working) { void alertDialog(t('machine.moveBusy', { name: b.name })); return; }
    // Only an awake machine can check or clone the folder there: a sleeping one is woken, the move goes on once it is
    if (!state.online.includes(host) && !state.waking[host]) wake(host);
    moveBot(b, host, chatId);
}

/**
 * An entry of a chat's menu; the chat need not be open (long press in the list, the bot's page). The caller closes its
 * menu first; `show` puts follow-up content (the sections to choose from) into it. False if a question was answered with no.
 * @returns {Promise<boolean>}
 */
export async function chatMenuAction(id, action, menu, show = (...k) => { menu.replaceChildren(...k); menu.hidden = false; }) {
    const p = paneFor(id);
    const b = bot(id);
    const g = group(id);
    if (action === 'favorite') toggleFavorite(id);
    if (action === 'category' && (b || g || isPerson(id))) {
        // continue in the same menu: the folders to choose from; on the bot's page the entries come back afterwards
        const done = () => { if (menu === el.infoActions) renderInfoChat(true); else menu.hidden = true; };
        show(node('div', 'menu-info', t('category.choose')), ...categoryButtons(id, done));
    }
    if (action === 'mute') toggleMuted(id);
    if (action === 'unread') toggleUnread(id);
    if (action === 'flag') toggleFlag(id);
    if (action === 'info' && b) openInfo(id);
    if (action === 'edit' && b) openBotSettings(id);
    if (action === 'duplicate' && b) duplicateBot(b);
    if (action === 'package_update' && b) checkPackageUpdate(b);
    if (action === 'restart' && b) {
        // No question (wish of the user, 2026-12-04): it clears at once; "Undo" stands at the event in the chat. Both frames
        // go to the machine that holds the session; only it knows the dropped session for the undo.
        const machine = machineOfChat(id) || undefined;
        send({ type: 'restart', botId: b.id, chatId: id }, machine);
        // The context is gone with the session: show it right away, the machine's context frame confirms it
        state.context[id] = 0;
        renderHeaders();
        // the chat shows "Context cleared" with "Undo" (chat-features.js renderEntry), no toast over the composer
    }
    if (action === 'delete' && b) {
        const folder = await askFolderDeletion(b);
        const option = folderOption(b, folder);
        if (!(await confirmDeleteBot(b, option))) return false;
        // With its folder only the bot's machine deletes it; it hands the deletion on to the others like any change
        if (option?.checked) send({ type: 'bot_delete', botId: b.id, deleteFolder: true }, responsibleMachine(b));
        else send({ type: 'bot_delete', botId: b.id });
        if (p) closeChat(p);
    }
    if (action === 'conversation_new' && b) startConversation(b);
    if (action === 'main_to_conversation' && b) {
        if (!(await confirmDialog(t('menu.mainToConversationConfirm', { name: b.name })))) return false;
        send({ type: 'main_to_conversation', botId: b.id }, responsibleMachine(b) || undefined);
    }
    if (action === 'main_chat' && b) openChat(b.id, undefined, undefined, p || undefined);
    if (action === 'vscode' && b) openVscode(b.id, id);
    if (action === 'ide') void showInVscode(id, 'ide');
    if (action === 'rename' && b) renameConversation(id);
    if (action === 'to_archive' && b) await closeConversations([id]);
    if (action === 'conversation_delete' && b) return await deleteConversation(id);
    if (action === 'person_delete' && isPerson(id)) {
        if (!(await confirmDialog(t('people.deleteChatConfirm', { name: person(id).name })))) return false;
        send({ type: 'person_chat_delete', account: id.slice(2) });
        if (p) closeChat(p);
    }
    if (action === 'contact_verify' || action === 'contact_unverify') replyContact(id.slice(2), action === 'contact_verify' ? 'verify' : 'unverify');
    if (action === 'contact_trust_key' || action === 'contact_remove') {
        const trust = action === 'contact_trust_key';
        if (!(await confirmDialog(t(trust ? 'contacts.trustKeyConfirm' : 'contacts.removeConfirm', { name: person(id).name })))) return false;
        replyContact(id.slice(2), trust ? 'trust_key' : 'remove');
    }
    if (action === 'person_block' && isPerson(id)) {
        const on = !isBlocked(id);
        if (on && !(await confirmDialog(t('people.blockConfirm', { name: person(id).name })))) return false;
        send({ type: 'person_block', account: id.slice(2), on });
    }
    if (action === 'group' && g) openGroupEditor(g);
    if (action === 'group_delete' && g) {
        if (!(await confirmDeleteGroup(g))) return false;
        send({ type: 'group_delete', groupId: g.id });
        if (p) closeChat(p);
    }
    return true;
}

// ================================================================ The bot's page (info)

/** What renderInfoChat last drew; the page is drawn anew only when that changes, so a tap never hits a replaced button. */
let infoShown = '';

/**
 * The upper part of the bot's page (state.infoChat, always the bot's id since 2026-12-10, from whichever of its chats): the conversation's title,
 * context, model and machine, the entries of the chat's menu (the archive behind one of them). The open changes below come from
 * showGitChanges when the page opens.
 */
export function renderInfoChat(force = false) {
    const id = state.infoChat;
    const b = id ? bot(id) : null;
    if (!b || el.info.hidden) return;
    const conv = isConversation(id) ? conversation(id) : null;
    const archived = conv ? [] : archivedOf(b);
    const key = JSON.stringify([id, locale(), conv && conv.title, modelOf(id), b.machine, machineOfChat(id), state.online, state.machineStatus && Object.keys(state.machineStatus.hosts || {}),
        modelsOfChat(id).map((m) => m.value + (m.locked ? '!' : '')), state.context[id], isFavorite(id), isMuted(id), categoryOf(id), archived]);
    if (!force && key === infoShown) return;
    infoShown = key;
    // no head with the chat's title and "Further chat; the facts below belong to the bot": the tab names the chat
    // (wish of the user, 2026-12-10)
    const parts = chatSwitches(id, () => renderInfoChat(), true);
    // The entries below the switches, "New conversation" and "Move to a conversation" at their top
    el.infoSwitches.replaceChildren(...parts);
    // deleting goes to the very end of the page, the critical one apart from the rest (wish of the user, 2026-11-30)
    const buttons = chatMenuButtons(id, true);
    const danger = buttons.filter((k) => k.classList.contains('danger'));
    // the section is a field of the settings on the page (its block "Profile"); a bot of a setup keeps the entry
    const inSettings = (k) => k.dataset.action === 'category' && !b.managed;
    el.infoActions.replaceChildren(...buttons.filter((k) => !danger.includes(k) && !inSettings(k)));
    el.infoDanger.replaceChildren(...danger);
}

/** The info covers the chat on the phone and as an overlay: whatever leads to the chat leaves it; docked it stays. */
export function leaveInfo() {
    // the page of a card goes with it: what was chosen there leads elsewhere
    closeDetail();
    if (!el.app.classList.contains('info-docked')) closeDialog(el.info);
}

/** An entry on the bot's page. */
export async function infoAction(action) {
    const id = state.infoChat;
    // the folders to choose from take the entries' place until one is picked
    if (action === 'category') { chatMenuAction(id, action, el.infoActions); return; }
    if (!(await chatMenuAction(id, action, el.infoActions)) || ['favorite', 'mute', 'rename', 'restart', 'package_update'].includes(action)) {
        renderInfoChat(true);
        return;
    }
    // the bot or the conversation is gone: its page too
    if (['delete', 'conversation_delete', 'to_archive'].includes(action)) closeDialog(el.info);
    else leaveInfo();
}

// ---------------------------------------------------------------- Folders of the chat list

/**
 * The folders to choose from for a chat: a check on the current one, none, and a new one. A person in none is in the
 * section for people: the user's own is among the folders, otherwise the built-in one takes the place of "none".
 */
export function categoryButtons(chatId, done) {
    const current = categoryOf(chatId);
    const entry = (icon, text, pick) => {
        const k = menuButton(icon, text);
        k.addEventListener('click', (ev) => { ev.stopPropagation(); pick(); done(); });
        return k;
    };
    const none = !isPerson(chatId) || !state.categories.length ? t('category.none') : peopleCategory() ? '' : t('list.people');
    return [
        ...(none ? [entry(current ? 'folder' : 'check', none, () => setCategory(chatId, ''))] : []),
        ...sortedCategories().map((c) => entry(c.id === current ? 'check' : 'folder', categoryPath(c), () => setCategory(chatId, c.id))),
        entry('add', t('category.createNew'), () => newCategory(chatId)),
    ];
}

/** A new folder by name ("+" menu, the chooser); the backend makes the id and answers with the list; `chatId` goes into it. */
export function newCategory(chatId, parent = '') {
    askText({
        title: t(parent ? 'category.newSub' : 'category.new'), hint: t('category.newHint'), maxLength: 40, submit: t('editor.create'),
        done: (name) => send({ type: 'category_save', category: { id: '', name, ...(parent ? { parent } : {}) }, ...(chatId ? { chatId } : {}) }),
    });
}

/** A folder keeps its bots in place, or lets them move up while busy again (its menu); shown right away. */
export function toggleCategoryStay(id) {
    const c = state.categories.find((x) => x.id === id);
    if (!c) return;
    c.stay = !c.stay;
    // an older backend drops the field and sends the folder back without it: then the app says so (connection.js)
    state.categoryStayPending = { id, stay: c.stay, until: Date.now() + 15_000 };
    renderChatList();
    send({ type: 'category_save', category: { id, name: c.name, stay: c.stay } });
}

/** "No section" keeps its bots in place or no longer (#113): a setting of the account, to every machine awake. */
export function toggleRestStay() {
    const restStay = !state.settings?.restStay;
    state.settings = { ...state.settings, restStay };
    renderChatList();
    for (const machine of state.online) send({ type: 'settings_save', settings: { restStay } }, machine);
}

/** Rename (long press on the heading); shown right away, the backend confirms it. */
export function renameCategory(id) {
    const c = state.categories.find((x) => x.id === id);
    if (!c) return;
    askText({
        title: t('category.rename'), value: c.name, maxLength: 40,
        done: (name) => {
            c.name = name;
            renderChatList();
            send({ type: 'category_save', category: { id, name } });
        },
    });
}

/** Delete (long press on the heading); the bots and groups in it stay, without a folder, the folders in it move up. */
export async function deleteCategory(id) {
    const c = state.categories.find((x) => x.id === id);
    const inside = (/** @type {any} */ x) => parentCategory(x)?.id === id;
    if (!c || !(await confirmDialog(t(state.categories.some(inside) ? 'category.deleteConfirmSubs' : 'category.deleteConfirm', { name: c.name })))) return;
    if (!state.categories.some((x) => x.id === id)) return;
    const above = parentCategory(c)?.id;
    for (const x of state.categories.filter(inside)) x.parent = above;
    state.categories = state.categories.filter((x) => x.id !== id);
    for (const o of [...state.bots, ...state.groups]) if (o.category === id) delete o.category;
    renderChatList();
    send({ type: 'category_delete', categoryId: id });
}

/** A copy of the bot under a new name: its machine makes it and answers "bot_duplicated" (receiveDuplicated). */
function duplicateBot(b) {
    askText({
        title: t('menu.duplicateBot'), hint: t('menu.duplicateHint'), value: t('menu.duplicateName', { name: b.name }),
        submit: t('menu.duplicateSubmit'), maxLength: 60,
        done: (name) => send({ type: 'bot_duplicate', botId: b.id, name }, responsibleMachine(b) || undefined),
    });
}

/** The copy is there: its page opens, so it can be adjusted right away; paused routines are named. */
export function receiveDuplicated(f) {
    const copy = bot(f.id);
    if (!copy) return;
    openInfo(copy.id);
    const routines = state.routines.filter((r) => r.botId === copy.id).length;
    toast(routines ? tn('menu.duplicatedRoutines', routines, { name: copy.name }) : t('menu.duplicated', { name: copy.name }), 5000);
}

/** What the open text dialog does with the text once it is submitted. */
let textDone = null;

/** askText for a name: saves by itself (autosaved.text), from what was there when it opened. */
let textAuto = false;
let textStart = '';
autosaved.text = autosave(el.textForm, {
    closer: el.textDialog, enabled: () => textAuto, pause: 1200,
    snapshot: () => el.textInput.value.trim(),
    save: () => {
        const text = el.textInput.value.trim();
        if (!text) return false;
        if (text !== textStart) textDone?.(text);
        textStart = text;
        return true;
    },
});

/**
 * One line of text instead of prompt(): a page on the phone, a dialog on the PC. The value is fully selected, typing
 * replaces it; `done` gets the trimmed text, never an empty one. `noFocus`: the field waits for a tap (a suggestion
 * that is usually taken as it is, no keyboard over it on the phone).
 * @param {{ title: string, hint?: string, value?: string, submit?: string, maxLength?: number, noFocus?: boolean, done: (text: string) => void }} o
 */
export function askText(o) {
    textDone = o.done;
    // Changing a name (a value given, no button named): saved by itself while typing and on closing
    textAuto = Boolean(o.value) && !o.submit;
    textStart = o.value || '';
    el.textTitle.textContent = o.title;
    el.textHint.textContent = o.hint || '';
    el.textHint.hidden = !o.hint;
    el.textSubmit.textContent = o.submit || t('common.save');
    if (o.maxLength) el.textInput.maxLength = o.maxLength;
    else el.textInput.removeAttribute('maxlength');
    el.textInput.value = o.value || '';
    el.textDialog.hidden = false;
    autosaved.text?.reset();
    if (o.noFocus) {
        // nothing focused inside: a field focused before (the chat's input) would keep its keyboard
        /** @type {HTMLElement | null} */ (document.activeElement)?.blur();
        return;
    }
    // focus within the same tap, otherwise iOS does not open the keyboard; select() alone selects nothing there
    el.textInput.focus();
    el.textInput.setSelectionRange(0, el.textInput.value.length);
}

export function submitText() {
    // Enter in a dialog that saves by itself: what is typed goes now, the dialog closes
    if (textAuto) {
        closeDialog(el.textDialog);
        return;
    }
    const text = el.textInput.value.trim();
    const done = textDone;
    textDone = null;
    el.textDialog.hidden = true;
    if (text && done) done(text);
}

/** Rename (chat menu, long press in the overview); shown right away, the backend confirms it. */
export function renameConversation(chatId) {
    const c = conversation(chatId);
    if (!bot(chatId) || !c) return;
    askText({ title: t('menu.renameConversation'), value: c.title || '', maxLength: 60, done: (title) => saveConversationTitle(chatId, title) });
}

/** A conversation's new title: shown at once, sent to the bot's machine (the dialog and the tab's own field). */
export function saveConversationTitle(chatId, title) {
    const c = conversation(chatId);
    const b = bot(chatId);
    if (!b || !c || !title || title === c.title) return;
    c.title = title;
    const p = paneFor(chatId);
    if (p) renderChatHeader(p);
    listTap.active = false;
    renderChatList();
    send({ type: 'conversation_rename', chatId, title }, machineOfChat(chatId) || undefined);
}

/**
 * Archived or brought back here and not yet confirmed: chat id → { archived, until }. A bot list sent before the
 * change reached its machine (or by another machine not synced yet) would bring the conversation back for a moment.
 */
const archivePending = new Map();
const ARCHIVE_PENDING_MS = 20_000;

/** connection.js: a bot list from a machine keeps the archiving done here until a list confirms it. */
export function keepArchiving(bots) {
    const now = Date.now();
    for (const [chatId, p] of archivePending) {
        if (now > p.until) { archivePending.delete(chatId); continue; }
        const [botId, id] = chatId.split('~');
        const c = bots.find((b) => b.id === botId)?.conversations?.find((x) => x.id === id);
        if (!c) continue;
        if (Boolean(c.archived) === Boolean(p.archived)) { archivePending.delete(chatId); continue; }
        if (p.archived) c.archived = p.archived;
        else delete c.archived;
    }
}

/**
 * The user closes chats (x, menu, swipe): asks once first when any of them still works or waits for an answer, since
 * closing breaks that off (wish of the user, 2026-12-28). "Cancel" closes none.
 * @param {string[]} chatIds
 */
export async function closeConversations(chatIds) {
    const busy = chatIds.filter(isBusy);
    if (busy.length && !(await confirmDialog(tn('conversation.closeBusy', busy.length, { title: conversationTitle(busy[0]) }), { ok: t('conversation.closeBusyOk') }))) return;
    for (const c of chatIds) archiveConversation(c, true);
}

/** Into the archive or back (archive in the bot's menu), without a question; brought back it opens. */
export function archiveConversation(chatId, on) {
    const b = bot(chatId);
    const c = conversation(chatId);
    if (!b || !c) return;
    // show right away; the bot list from the backend confirms it
    if (on) c.archived = new Date().toISOString();
    else delete c.archived;
    archivePending.set(chatId, { archived: c.archived || '', until: Date.now() + ARCHIVE_PENDING_MS });
    send({ type: 'conversation_archive', chatId, on }, machineOfChat(chatId) || undefined);
    listTap.active = false;
    if (!on) openChat(chatId);
    else if (paneFor(chatId)) toMainChat(paneFor(chatId), b);
    else renderChatList();
}

/**
 * A pane whose conversation goes away shows the bot's main chat instead, in a split another chat of its side; with none
 * left there the split closes (the other pane has the main chat), else the pane.
 */
function toMainChat(p, b) {
    // next to an empty side of a split that side goes first, this pane goes on alone
    if (panes.length > 1 && panes.some((x) => x !== p && !x.chatId)) endSplit(p);
    const alt = panes.length > 1 ? sideAlternative(p, p.chatId || '') : paneFor(b.id) ? '' : b.id;
    if (alt) openChat(alt, undefined, undefined, p);
    else if (panes.length > 1) closeSplit(p);
    else closeChat(p);
}

// Open changes: uncommitted files of the git repos in the bot's folder, according to the machine it runs on.
// The list fills the git page or the panel next to the chat; the answer comes later, `show` puts it in.
// Per repo a button commits and pushes everything (without open files only push); `busy` is "bot id:path" of the repo at work.
// `botId` is the place (e2e.js botPlace: the bot, a moved chat with its machine), '*' the total list from git_status: the open repos of all bots, without a request of its own.
const gitView = { botId: null, menu: null, show: null, repos: [], busy: null, message: null, all: null, conflict: null };

/** @param {string} place the bot, or a moved chat's bot on its machine (e2e.js botPlace) */
export function showGitChanges(place, menu, show) {
    const b = botAt(place);
    if (!b) return;
    const r = responsibleMachine(b);
    foldCommits();
    Object.assign(gitView, { botId: place, menu, show, repos: [], busy: gitView.all ? gitView.busy : null, message: null, conflict: null });
    gitShow(node('div', 'menu-info', r ? t('git.loading') : t('bot.sleepsNoMachine', { name: b.name }) + '.'));
    if (r) send({ type: 'git_changes', botId: b.id }, r);
}

/** Put into the page or panel and mark it as git list (another page removes the mark). */
function gitShow(...parts) {
    gitView.show(...parts);
    gitView.menu.dataset.view = 'git';
}

/** Take over an answer or error only as long as the menu still shows this list. */
function gitViewOpen(botId) {
    const m = gitView.menu;
    return m && !m.hidden && !(m === el.changesList && el.changes.hidden) && m.dataset.view === 'git' && (!botId || gitView.botId === botId);
}

const GIT_STATUS = { M: 'git.status.modified', A: 'git.status.added', D: 'git.status.deleted', R: 'git.status.renamed', C: 'git.status.copied', U: 'git.status.untracked', T: 'git.status.typeChanged' };

export function receiveGitShow(f) {
    if (takeCommit(f) && gitViewOpen(gitView.botId)) renderGitList();
}

export function receiveGitChanges(f) {
    if (!gitViewOpen(placeOfFrame(f))) return;
    gitView.repos = f.repos;
    renderGitList();
}

function renderGitList() {
    const total = gitView.botId === '*';
    const b = total ? null : botAt(gitView.botId);
    const all = total ? gitOpenAll() : gitView.repos;
    const open = all.filter(gitIsOpen);
    // a bot working with branches lists its clean repos too, for their branch buttons; so does a repo two people share
    const shown = total ? open : all.filter((r) => gitIsOpen(r) || (b && !r.error && (b.branches || r.people > 1)));
    if (!total) shown.sort((x, y) => (x.path === '' ? -1 : y.path === '' ? 1 : x.name.localeCompare(y.name)));
    const clean = all.length - open.length;
    const head = node('div', 'menu-info');
    const bots = new Set(open.map((r) => r.botId?.split('@')[0])).size;
    // the panel next to the chat shows the repos without the count above them (wish of the user, 2026-11-29); only
    // when none is open it says so
    const inPanel = gitView.menu === el.changesList;
    if (!inPanel || !open.length) head.append(node('span', '', total ? (open.length ? t('git.reposAtBots', { repos: repoCount(open.length), bots: tn('list.bots', bots) }) : t('git.allClean'))
        : !all.length ? t('git.noRepo')
            : !open.length ? t('git.allCleanCount', { repos: repoCount(all.length) })
                : t('git.openOf', { n: open.length, total: all.length }) + (clean ? ', ' + t('git.cleanCount', { n: clean }) : '')));
    if (gitView.message) head.append(node('span', 'git-message' + (gitView.message.ok ? ' ok' : ' error'), gitView.message.text));
    const job = !total && conflictJobButton();
    if (job) head.append(job);
    const doable = open.map((r) => ({ b: total ? botAt(r.botId) : b, r })).filter(({ b: rb, r }) => rb && (r.files.length || r.ahead) && !r.error);
    if (doable.length > 1 || gitView.all) head.append(gitAllButton(doable));
    const inRows = restartInRows(open.map((r) => ({ b: total ? botAt(r.botId) : b, r })));
    // restart hints: all machines; for one bot its machine, and the restart only when the backend runs from one of its
    // repos (another bot of the machine has nothing to do with it)
    const hints = total ? backendHints(null, inRows) : backendHints((b && responsibleMachine(b)) || '-', inRows, b?.id, all.some((r) => r.backend));
    const list = node('div', 'git-list');
    // tapping into the list does not close the menu
    list.addEventListener('click', (ev) => ev.stopPropagation());
    for (const r of shown) {
        const rb = total ? botAt(r.botId) : b;
        const repo = node('div', 'git-repo');
        repo.append(node('strong', '', r.name));
        const where = total && rb && state.online.length > 1 ? responsibleMachine(rb) : null;
        const meta = [total && rb ? rb.name + (where ? ` (${upper(where)})` : '') : '', r.branch, r.ahead ? t('git.notPushed', { n: r.ahead }) : '', r.behind ? t('git.notPulled', { n: r.behind }) : '',
            r.since ? t('git.since', { time: clockTime(r.since) }) : '']
            .filter(Boolean).join(' · ');
        if (meta) repo.append(node('span', 'git-meta', meta));
        if (r.files.length || r.ahead) repo.append(gitButton(rb, r));
        else if (r.behind && !r.error) repo.append(pullButton(rb, r));
        const m = r.backend && rb && responsibleMachine(rb);
        if (m && inRows.has(m) && outdatedBackends().includes(m)) repo.append(Object.assign(restartButton(m), { className: 'git-button git-restart' }));
        list.appendChild(repo);
        if (!total && rb) list.append(...branchRows(rb, r));
        if (r.error) list.appendChild(node('div', 'git-file git-error', r.error));
        list.append(...fileRows(rb && { ...rb, place: total ? r.botId : gitView.botId }, r));
        if (r.more) list.appendChild(node('div', 'git-file git-meta', t('git.andMore', { n: r.more })));
        if (rb) list.append(...commitRows(rb, r, renderGitList));
    }
    gitShow(...(head.childNodes.length ? [head] : []), ...hints, ...(shown.length ? [list] : []));
}

/** Stands for the chats of other accounts in a repo's `chats` (shared/protocol.ts OTHER_ACCOUNT_CHAT). */
const OTHER_ACCOUNT_CHAT = '*';
const markedChatName = (id) => (id === OTHER_ACCOUNT_CHAT ? t('git.otherAccount') : chatTitle(id));

/**
 * The files of a repo by the chat that changed them, then those of several chats (named at the file) and those nobody
 * is known for. Without any known chat (an older backend, changes by hand) they stand as one list.
 */
function fileRows(b, r) {
    if (!r.files.some((d) => d.chats?.length)) return r.files.map((d) => fileRow(b, r, d));
    const groups = new Map();
    for (const d of r.files) {
        const key = !d.chats?.length ? '' : d.chats.length > 1 ? '+' : d.chats[0];
        groups.set(key, [...(groups.get(key) || []), d]);
    }
    const rank = (key) => (key === '' ? 3 : key === '+' ? 2 : key === OTHER_ACCOUNT_CHAT ? 1 : 0);
    return [...groups].sort(([x], [y]) => rank(x) - rank(y) || markedChatName(x).localeCompare(markedChatName(y))).flatMap(([key, files]) => {
        const known = key && key !== '+' && key !== OTHER_ACCOUNT_CHAT;
        const head = node('div', 'git-chat');
        const name = node(known ? 'button' : 'span', known ? 'git-open' : '', key === '' ? t('git.noChat') : key === '+' ? t('git.severalChats') : markedChatName(key));
        if (known) {
            name.type = 'button';
            name.title = t('git.openChat');
            name.addEventListener('click', () => openChat(key));
        }
        head.append(name, node('span', 'git-meta', tn('git.files', files.length) + (known && isBusy(key) ? ' · ' + t('git.chatWorking') : '')));
        return [head, ...files.map((d) => fileRow(b, r, d, key === '+' ? d.chats.map(markedChatName).join(', ') : ''))];
    });
}

/** One file with its status letter; `by`: the chats that changed it, where the heading does not say so. */
function fileRow(rb, r, d, by = '') {
    const code = d.status === '??' ? 'U' : /U|AA|DD/.test(d.status) ? '!' : (d.status[0] !== ' ' ? d.status[0] : d.status[1]);
    const z = node('div', 'git-file');
    const mark = node('span', `git-code git-${code === '!' ? 'conflict' : code}`, code);
    mark.title = code === '!' ? t('git.status.conflict') : GIT_STATUS[code] ? t(GIT_STATUS[code]) : d.status;
    // a file that is still there opens in the bot's files (wish of the user, 2026-11-30); a deleted one or a
    // new folder stays text
    const path = d.path.includes(' -> ') ? d.path.split(' -> ').pop() : d.path;
    const rel = (r.path ? r.path.replace(/\/+$/, '') + '/' : '') + path;
    if (rb && code !== 'D' && !path.endsWith('/')) {
        const k = node('button', 'git-path git-open', d.path);
        k.type = 'button';
        k.title = t('files.openInTree', { path: rel });
        k.addEventListener('click', () => openFileOf(chatAt(rb.place), rel));
        z.append(mark, k);
    } else z.append(mark, node('span', 'git-path', d.path));
    if (by) z.append(node('span', 'git-meta', by));
    return z;
}

/**
 * The chats at work in a repo: those with open files in it, and the chats of the bot whose own folder it is (it may
 * be about to write its first file). A bot above many repos counts only where it changed something.
 */
function workingIn(b, r) {
    const own = b && r.path === '' ? [b.id, ...(b.conversations || []).map((c) => `${b.id}~${c.id}`)].filter((id) => botAt(id)?.machine === b.machine) : [];
    return [...new Set([...(r.chats || []).filter((c) => c !== OTHER_ACCOUNT_CHAT), ...own])].filter(isBusy);
}

/**
 * The branch rows under a repo (wish of the user, 2026-12-12): the hint when several people commit to it, and with
 * Bot.branches the buttons: on the main branch "Branch of my own", on another branch where it stands against the main
 * branch, "Catch up", "Merge", "Back to main" and "Discard". Each asks the bot's machine (git_branch).
 */
function branchRows(b, r) {
    const rows = [];
    const onMain = !r.main || r.branch === r.main;
    if (r.people > 1 && onMain) rows.push(node('div', 'git-file git-meta git-branch-hint', t('git.branch.people', { n: r.people }) + (b.branches ? '' : ' ' + t('git.branch.switchOn'))));
    if (!b.branches || !r.main || r.error) return rows;
    const row = node('div', 'git-branch');
    if (onMain) {
        row.append(branchButton(b, r, 'create', t('git.branch.create'), () => new Promise((done) => askText({
            title: t('git.branch.create'), hint: t('git.branch.createHint', { main: r.main }), value: '', submit: t('git.branch.createSubmit'), noFocus: false,
            done: (name) => done(name.trim() ? { name: name.trim() } : null),
        }))));
    } else {
        row.append(node('span', 'git-meta', [t('git.branch.from', { main: r.main }), r.behindMain ? t('git.branch.behind', { n: r.behindMain, main: r.main }) : '', r.aheadMain ? tn('git.branch.own', r.aheadMain) : ''].filter(Boolean).join(' · ')));
        if (r.behindMain) row.append(branchButton(b, r, 'update', t('git.branch.update', { main: r.main })));
        if (r.aheadMain) {
            const k = branchButton(b, r, 'merge', t('git.branch.merge'), () => confirmDialog(t('git.branch.mergeConfirm', { branch: r.branch, main: r.main, commits: tn('git.commits', r.aheadMain) })).then((yes) => (yes ? {} : null)));
            // the backend refuses open files too; here the button says why at once
            if (r.files.length || r.more) {
                k.disabled = true;
                k.title = t('git.branch.commitFirst');
            }
            row.append(k);
        }
        row.append(branchButton(b, r, 'leave', t('git.branch.leave', { main: r.main })));
        row.append(branchButton(b, r, 'discard', t('git.branch.discard'), () => confirmDialog(r.aheadMain ? t('git.branch.discardConfirmLoss', { branch: r.branch, commits: tn('git.commits', r.aheadMain) }) : t('git.branch.discardConfirm', { branch: r.branch })).then((yes) => (yes ? {} : null))));
    }
    rows.push(row);
    return rows;
}

/** One branch button; `ask` may settle what goes along (the name of a new branch) or null to leave it. */
function branchButton(b, r, action, label, ask = () => Promise.resolve({})) {
    const key = `${b.id}:${r.path}`;
    const k = node('button', 'git-button', gitView.busy === key + ':' + action ? t('tools.running') : label);
    k.type = 'button';
    k.disabled = gitView.busy !== null || !responsibleMachine(b);
    k.addEventListener('click', async () => {
        const extra = await ask();
        if (!extra) return;
        gitView.busy = key + ':' + action;
        gitView.message = null;
        gitView.conflict = null;
        renderGitList();
        send({ type: 'git_branch', botId: b.id, path: r.path, action, ...extra }, responsibleMachine(b));
    });
    return k;
}

/** The answer to a branch button; a conflict offers the bot the job, in its input field for the user to send. */
export function receiveGitBranch(f) {
    if (gitView.botId !== placeOfFrame(f)) return;
    gitView.busy = null;
    gitView.message = { ok: f.ok, text: f.message };
    gitView.conflict = f.conflict ? { botId: placeOfFrame(f), path: f.path } : null;
    if (gitViewOpen(gitView.botId)) renderGitList();
    else if (!f.ok) void alertDialog(f.message);
}

/** After a conflict: the button that puts the job into the bot's input field (the user sends it). */
function conflictJobButton() {
    const c = gitView.conflict;
    const b = c && botAt(c.botId);
    const repo = c && gitView.repos.find((x) => x.path === c.path);
    if (!b || !repo) return null;
    const k = node('button', 'git-button git-branch-job', t('notify.gitMerge'));
    k.type = 'button';
    k.addEventListener('click', () => {
        const chatId = chatAt(c.botId);
        openChat(chatId);
        const p = paneFor(chatId);
        if (!p) return;
        p.el.text.value = t('git.branch.conflictJob', { repo: repo.name, main: repo.main || 'main', branch: repo.branch });
        p.el.text.dispatchEvent(new Event('input', { bubbles: true }));
        p.el.text.focus();
    });
    return k;
}

/** "Commit & push" (asks for the message, suggested from the file names) or "Push" (asks to confirm). */
function gitButton(b, r) {
    const key = `${b ? b.id : ''}:${r.path}`;
    const k = node('button', 'git-button', gitView.busy === key ? t('tools.running') : r.files.length ? t('git.commitPush') : t('git.push'));
    k.type = 'button';
    k.disabled = gitView.busy !== null || !b || !responsibleMachine(b);
    const run = (message) => {
        gitView.busy = key;
        gitView.message = null;
        renderGitList();
        send({ type: 'git_commit', botId: b.id, path: r.path, message }, responsibleMachine(b));
    };
    k.addEventListener('click', () => {
        if (r.files.length) {
            const working = workingIn(b, r).map(chatTitle).join(', ');
            askText({ title: r.name, hint: tn('git.commitPrompt', r.files.length + r.more, { repo: r.name }) + (working ? ' ' + t('git.stillWorking', { chats: working }) : ''), value: gitSuggestion(r), submit: t('git.commitPush'), noFocus: true, done: run });
        } else {
            void confirmDialog(t('git.pushConfirm', { commits: tn('git.commits', r.ahead), repo: r.name }) + commitLines(r)).then((yes) => { if (yes) run(''); });
        }
    });
    return k;
}

/** "Pull": fetch and fast-forward on the bot's machine; the backend refuses whatever would need a merge and says why. */
function pullButton(b, r) {
    const key = `${b ? b.id : ''}:${r.path}`;
    const k = node('button', 'git-button', gitView.busy === key ? t('tools.running') : t('git.pull'));
    k.type = 'button';
    k.disabled = gitView.busy !== null || !b || !responsibleMachine(b);
    k.addEventListener('click', () => {
        gitView.busy = key;
        gitView.message = null;
        renderGitList();
        send({ type: 'git_pull', botId: b.id, path: r.path }, responsibleMachine(b));
    });
    return k;
}

/** Commit message from the file names, e.g. "Update a.ts, b.md and 3 more". */
function gitSuggestion(r) {
    const count = r.files.length + r.more;
    const names = r.files.map((d) => d.path.replace(/\/$/, '').split('/').pop());
    return t(count > 3 ? 'git.suggestionMore' : 'git.suggestion', { files: names.slice(0, 3).join(', '), n: count - 3 });
}

/**
 * "Commit & push all": after asking, one repo after the other, messages from the file names. Repos with an
 * error stay out, and those with open files a chat is still working on (decision of the user, 2026-12-27): a commit
 * there would take half-finished work along. `gitView.all` holds the remaining jobs and the results until all are through.
 */
function gitAllButton(doable) {
    const a = gitView.all;
    const k = node('button', 'git-button git-all', a ? t('git.allRunning', { n: a.done.length + 1, total: a.total }) : t('git.commitPushAll', { n: doable.length }));
    k.type = 'button';
    k.disabled = !!a || gitView.busy !== null || doable.some(({ b }) => !responsibleMachine(b));
    k.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const busy = doable.filter(({ b, r }) => r.files.length && workingIn(b, r).length);
        const free = doable.filter((x) => !busy.includes(x));
        const skipped = busy.length ? t('git.allSkipped', { repos: busy.map(({ b, r }) => `${r.name} (${workingIn(b, r).map(chatTitle).join(', ')})`).join(', ') }) : '';
        if (!free.length) return void alertDialog(skipped);
        const files = free.reduce((n, { r }) => n + r.files.length + r.more, 0);
        if (!(await confirmDialog([t(files ? 'git.allConfirmFiles' : 'git.allConfirm', { repos: repoCount(free.length), files: tn('git.files', files) }), skipped].filter(Boolean).join('\n\n')))) return;
        gitView.all = {
            total: free.length, done: [],
            rest: free.map(({ b, r }) => ({ botId: placeIn(b), path: r.path, name: r.name, message: r.files.length ? gitSuggestion(r) : '' })),
        };
        gitView.message = null;
        gitAllNext();
    });
    return k;
}

/**
 * How long one repo of "commit & push all" may take before the next one goes: the backend gives up after its git
 * timeouts (status, commit 60 s, push 120 s), so past this its answer is lost, e.g. on a reconnect of a phone.
 */
const GIT_ALL_STEP_MS = 4 * 60_000;
/** A machine that left during the run gets this long to come back: its backend restarts, or the relay does. */
const GIT_ALL_BACK_MS = 90_000;
let gitAllTimer = 0;

/** The place a bot as botAt gave it stands for. */
const placeIn = (b) => (b.machine && b.machine !== bot(b.id)?.machine ? `${b.id}@${b.machine}` : b.id);

/** Next repo in line to its machine; at the end one message with all errors. */
function gitAllNext() {
    clearTimeout(gitAllTimer);
    const a = gitView.all;
    if (!a) return;
    const n = a.rest.shift();
    const b = n && botAt(n.botId);
    if (n && (!b || (!responsibleMachine(b) && a.gone?.includes(b.machine)))) {
        a.done.push({ ok: false, message: t('git.machineAsleep', { repo: n.name }) });
        return gitAllNext();
    }
    if (!n) {
        const errors = a.done.filter((e) => !e.ok);
        gitView.all = null;
        gitView.busy = null;
        gitView.message = { ok: !errors.length, text: t('git.pushedOf', { n: a.done.length - errors.length, repos: repoCount(a.total) }) + (errors.length ? ' ' + errors.map((e) => e.message).join(' · ') : '') };
        if (gitViewOpen(gitView.botId)) renderGitList();
        else if (errors.length) void alertDialog(gitView.message.text);
        return;
    }
    a.current = n;
    gitView.busy = `${n.botId}:${n.path}`;
    if (gitViewOpen(gitView.botId)) renderGitList();
    gitAllSend();
}

/** Sends the current repo of "commit & push all"; with its machine away it waits for gitAllResume. */
function gitAllSend() {
    clearTimeout(gitAllTimer);
    const a = gitView.all;
    const n = a.current;
    const b = botAt(n.botId);
    const machine = b && responsibleMachine(b);
    a.link = machine ? gitAllLink(machine) : null;
    gitAllTimer = window.setTimeout(() => {
        if (gitView.all !== a || a.current !== n) return;
        const now = b && responsibleMachine(b);
        // the other repos of a machine that stays away do not wait again
        if (b && !now) a.gone = [...(a.gone || []), b.machine];
        a.done.push({ ok: false, message: t(now ? 'git.noAnswer' : 'git.machineAsleep', { repo: n.name }) });
        gitAllNext();
        // what really happened there shows in the list again
        if (now && gitView.botId === n.botId) send({ type: 'git_changes', botId: b.id }, now);
    }, machine ? GIT_ALL_STEP_MS : GIT_ALL_BACK_MS);
    if (machine) send({ type: 'git_commit', botId: b.id, path: n.path, message: n.message }, machine);
}

/** What an answer needs to arrive: this connection to the relay and this run of the machine's backend. */
const gitAllLink = (machine) => ({ ws: state.ws, since: state.backendPerMachine[machine]?.since });

/**
 * A machine reports in ("backend_status"): when its backend or the relay restarted since the current repo was sent, the
 * request or its answer is lost, so it goes again. Pushing OpenFolk itself restarts the relay in the middle of a run.
 * Twice does no harm: the backend joins a commit still at work, and a finished one leaves nothing to push.
 */
export function gitAllResume(machine) {
    const n = gitView.all?.current;
    const b = n && botAt(n.botId);
    if (!b || responsibleMachine(b) !== machine) return;
    const link = gitView.all.link;
    const now = gitAllLink(machine);
    if (!link || link.ws !== now.ws || link.since !== now.since) gitAllSend();
}

export function receiveGitCommit(f) {
    const a = gitView.all;
    if (a && a.current && a.current.botId === placeOfFrame(f) && a.current.path === f.path) {
        a.done.push({ ok: f.ok, message: f.message });
        gitAllNext();
        return;
    }
    // the second answer for a repo sent twice (gitAllResume)
    if (a) return;
    if (gitView.botId !== placeOfFrame(f) && gitView.botId !== '*') return;
    gitView.busy = null;
    gitView.message = { ok: f.ok, text: f.message };
    // menu already closed: still show an error; the new list follows right after
    if (gitViewOpen(gitView.botId)) renderGitList();
    else if (!f.ok) void alertDialog(f.message);
}

const repoCount = (n) => tn('git.repos', n);
const gitIsOpen = (r) => r.files.length || r.more || r.ahead || r.behind || r.error;

/** Open repos of a bot according to the machine it runs on. */
export function gitOpenOf(b) {
    const r = responsibleMachine(b);
    return ((r && state.gitPerMachine[r] && state.gitPerMachine[r][b.id]) || []).filter(gitIsOpen);
}

/**
 * What waits in a bot's open changes, for its badges (wish of the user, 2026-12-02): the changed files of its repos (a
 * repo with commits only to push counts one), plus one when its machine's backend runs from one of its repos and waits
 * for a restart. `files` and `restart` for the label.
 */
export function gitCountOf(b) {
    const open = gitOpenOf(b);
    const files = open.reduce((n, r) => n + (r.files.length + (r.more || 0) || (r.ahead || r.behind ? 1 : 0)), 0);
    const m = responsibleMachine(b);
    const all = (m && state.gitPerMachine[m] && state.gitPerMachine[m][b.id]) || [];
    const restart = Boolean(m) && all.some((r) => r.backend) && outdatedBackends().includes(m);
    return { count: files + (restart ? 1 : 0), files, restart, repos: open.length };
}

/** The label of those badges: the files, the restart, or "Open changes". */
export function gitCountLabel(c) {
    return [c.files ? tn('git.files', c.files) : '', c.restart ? t('git.restartDue') : ''].filter(Boolean).join(' · ') || t('git.openChanges');
}

/** Open repos of all bots, each with `botId`, in the order of the bots. */
function gitOpenAll() {
    return state.bots.flatMap((b) => [b.id, ...guestPlaces(b)].flatMap((place) => gitOpenOf(botAt(place)).map((r) => Object.assign({ botId: place }, r))));
}

export function receiveGitStatus(f) {
    const machine = f.machine || '?';
    const shownBot = gitViewOpen() && gitView.botId !== '*' ? gitView.botId : null;
    const before = shownBot ? JSON.stringify(state.gitPerMachine[machine]?.[shownBot.split('@')[0]] || []) : '';
    state.gitPerMachine[machine] = f.status || {};
    // an open list of a bot follows its changes at once, also those its bot makes while it works (wish of the user,
    // 2026-12-17); the panel keeps what it shows until the new answer comes
    const b = shownBot ? botAt(shownBot) : null;
    if (b && responsibleMachine(b) === machine && JSON.stringify(state.gitPerMachine[machine][b.id] || []) !== before && !gitView.busy) send({ type: 'git_changes', botId: b.id }, machine);
    renderChatList();
    // the headers show the open changes of their bot too
    renderHeaders();
    renderGitTotal();
    refreshMachinesPage();
}

/** What the open changes add to the status tab's badge (machines.js renderStatusBadge). */
export const reposBadge = { count: 0, hint: false, title: '' };

/**
 * The open changes on the tab "Status": the number of repos with open changes for its badge, "!" when there are only
 * hints (versions, restart, push access); the summary is its title. Keeps an open total list current.
 */
export function renderGitTotal() {
    const open = gitOpenAll();
    const inRows = restartInRows(open.map((r) => ({ b: botAt(r.botId), r })));
    const old = outdatedBackends().filter((m) => !inRows.has(m));
    const mismatch = protocolMismatches();
    const noPush = pushGaps();
    const parts = [
        mismatch.length ? t('protocol.notice', { machines: mismatch.map((m) => upper(m.machine)).join(', ') }) : '',
        open.length ? tn('git.reposWithChanges', open.length) : '',
        old.length ? t('backend.restartNeeded', { machines: old.map(upper).join(', ') }) : '',
        noPush.length ? t('git.noPushNotice', { machines: [...new Set(noPush.map((g) => upper(g.machine)))].join(', ') }) : '',
    ].filter(Boolean);
    const hints = mismatch.length || outdatedBackends().length || noPush.length;
    Object.assign(reposBadge, { count: open.length, hint: Boolean(hints), title: parts.join(' · ') });
    renderStatusBadge();
    if (gitViewOpen()) renderGitList();
}

/**
 * Machines awake whose backend does not fit this web app: 'app' = the app is too old for the backend, 'backend' = the
 * backend is too old for the app. Backends from before the version report none (0).
 */
export function protocolMismatches() {
    const result = [];
    for (const r of sortMachines(Object.keys(state.backendPerMachine).filter((m) => state.online.includes(m)))) {
        const st = state.backendPerMachine[r];
        if (PROTOCOL_VERSION < (st.minClientProtocol || 0)) result.push({ machine: r, side: 'app' });
        else if ((st.protocol || 0) < MIN_BACKEND_PROTOCOL) result.push({ machine: r, side: 'backend' });
    }
    return result;
}

/** Git hosts the bots of a machine awake push to, without credentials on that machine (setup_status). */
function pushGaps() {
    return sortMachines(state.online.filter((m) => state.setupPerMachine[m]?.push))
        .flatMap((m) => state.setupPerMachine[m].push.map((g) => ({ machine: m, host: g.host, bots: g.bots })));
}

/** Machines awake whose backend runs with old code (files changed since the start). */
function outdatedBackends() {
    return sortMachines(Object.keys(state.backendPerMachine).filter((r) => state.online.includes(r) && (state.backendPerMachine[r].changed || []).length));
}

/** Machines whose backend runs from one of these open repos (each with its bot): the restart button goes into that row. */
function restartInRows(rows) {
    return new Set(rows.filter(({ b, r }) => r.backend && b).map(({ b }) => responsibleMachine(b)).filter(Boolean));
}

/** Gentle restart of a machine's backend; waits until no bot is working. While it waits: "Restart now", aborting what runs. */
function restartButton(machine) {
    const st = state.backendPerMachine[machine];
    if (st.requested) {
        const now = node('button', 'git-button', t('backend.restartNow'));
        now.type = 'button';
        now.title = t('backend.requested', { time: clockTime(st.requested.since) });
        now.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            const list = (st.blockers || []).join(', ') || t('backend.restartNowNothing');
            if (!(await confirmDialog(t('backend.restartNowConfirm', { machine: upper(machine), list })))) return;
            send({ type: 'backend_restart', now: true }, machine);
        });
        return now;
    }
    const k = node('button', 'git-button', t('backend.restart'));
    k.type = 'button';
    const names = st.changed.map((d) => d.split('/').pop());
    k.title = t('backend.runningSince', { time: clockTime(st.since), files: names.slice(0, 4).join(', ') + (names.length > 4 ? ' ' + t('common.andMore', { n: names.length - 4 }) : '') });
    k.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        if (!(await confirmDialog(t('backend.restartConfirm', { machine: upper(machine) })))) return;
        send({ type: 'backend_restart' }, machine);
    });
    return k;
}

/**
 * Hint per outdated backend above the repos, with a button for the gentle restart; `only`: only this machine.
 * Machines in `inRows` get no hint, their button sits in the row of the backend's repo. For one bot (`botId`): the
 * missing push access only where it pushes, the restart only with `restart` (the backend runs from one of its repos).
 */
function backendHints(only, inRows = new Set(), botId = null, restart = true) {
    const versions = protocolMismatches().filter((m) => !only || m.machine === only).map((m) => {
        const box = node('div', 'backend-hint');
        const text = node('div', 'backend-text');
        text.append(
            node('strong', '', t(m.side === 'app' ? 'protocol.appTooOld' : 'protocol.backendTooOld', { machine: upper(m.machine) })),
            node('span', '', t(m.side === 'app' ? 'protocol.updateApp' : 'protocol.updateBackend')),
        );
        box.append(text);
        return box;
    });
    const noPush = pushGaps().filter((g) => (!only || g.machine === only) && (!botId || g.bots.includes(botId))).map((g) => {
        const box = node('div', 'backend-hint');
        const text = node('div', 'backend-text');
        const names = g.bots.map((id) => bot(id)?.name || id).join(', ');
        const container = state.setupPerMachine[g.machine]?.container;
        text.append(
            node('strong', '', t('git.noPushTitle', { machine: upper(g.machine), host: g.host })),
            node('span', '', t(container ? 'git.noPushContainer' : 'git.noPushText', { machine: upper(g.machine), host: g.host, bots: names })),
        );
        box.append(text);
        return box;
    });
    return versions.concat(noPush, outdatedBackends().filter((r) => restart && (!only || r === only) && !inRows.has(r)).map((r) => {
        const st = state.backendPerMachine[r];
        const box = node('div', 'backend-hint');
        const text = node('div', 'backend-text');
        text.append(node('strong', '', t('backend.restartTitle', { machine: upper(r) })));
        const names = st.changed.map((d) => d.split('/').pop());
        text.append(node('span', '', t('backend.runningSince', { time: clockTime(st.since), files: names.slice(0, 4).join(', ') + (names.length > 4 ? ' ' + t('common.andMore', { n: names.length - 4 }) : '') })));
        if (st.requested) text.append(node('span', 'backend-waiting', t('backend.requested', { time: clockTime(st.requested.since) })
            + (st.blockers?.length ? ' ' + t('backend.blockers', { list: st.blockers.join(', ') }) : '')));
        box.append(text, restartButton(r));
        return box;
    }));
}

let gitFromChat = false;

/** Whether "back" from the git page returns to the chat instead of the list (phone). */
export const gitPageFromChat = () => gitFromChat && !el.gitPage.hidden;

/**
 * Page of its own over the panes: all bots (without `b`) or one bot; back at the top left or swipe to the right.
 * The panes stay as they are underneath; "Back" shows them again on the PC, on the phone the list (or the chat the
 * page was opened from).
 */
export function openGitPage(b, fromChat = false) {
    // all bots' open changes are part of the status page
    if (!b) return openMachinesPage();
    showPage('bot', fromChat);
    el.gitSub.textContent = b ? b.name : t('git.allBots');
    const show = (...parts) => el.gitPageContent.replaceChildren(...parts);
    showGitChanges(b.id, el.gitPage, show);
}

/**
 * The tab "Status": the alerts (todos.js), the machines with waking and shutting down, the open changes of all bots'
 * repos, the plans' quota and the engines' versions.
 */
export function openMachinesPage() {
    showPage('machines', false);
    if (!el.todos.hidden) closeTodos();
    el.gitSub.textContent = '';
    renderMachines();
    const show = (...parts) => el.statusRepos.replaceChildren(...parts);
    foldCommits();
    Object.assign(gitView, { botId: '*', menu: el.gitPage, show, repos: [], busy: gitView.all ? gitView.busy : null, message: null });
    el.gitPage.dataset.view = 'git';
    renderGitList();
}

/** Mission Control (its entry in the settings): the overview of the missions, from there one mission or the builder (missions.js). */
export function openMissionsPage() {
    // First: showPage draws the page (renderPageTitle), which must know whether a builder is resumed
    showMissionList();
    showPage('missions', false);
}

/**
 * The page frame over the panes, with the repos of one bot, the status (alerts, machines and all repos), the tasks
 * (board.js), the missions or a file of a bot's folder (files.js draws that one itself).
 */
export function showPage(page, fromChat) {
    gitFromChat = fromChat;
    rowMenu.hidden = true;
    el.settings.hidden = true;
    // a file left for another page: a change still in its pause goes out first
    if (!el.gitPage.hidden && el.gitPage.dataset.page === 'file' && page !== 'file') leaveFilePage();
    el.gitPage.hidden = false;
    el.gitPage.dataset.page = page;
    // a git answer arriving later must not fill the page while it shows the machines
    if (page === 'missions' || page === 'file' || page === 'tasks' || page === 'team' || page === 'market' || page === 'routines') delete el.gitPage.dataset.view;
    el.gitPageContent.hidden = page === 'machines' || page === 'missions' || page === 'file' || page === 'tasks' || page === 'team' || page === 'market' || page === 'routines';
    $('market-page').hidden = page !== 'market';
    $('routines-page').hidden = page !== 'routines';
    // the tab "Agents": the team map, the routines and the marketplace as tabs of one page
    $('agents-tabs').hidden = page !== 'team' && page !== 'market' && page !== 'routines';
    for (const b of $('agents-tabs').querySelectorAll('[data-agents]')) b.classList.toggle('on', /** @type {HTMLElement} */ (b).dataset.agents === page);
    el.teamPage.hidden = page !== 'team';
    el.tasksPage.hidden = page !== 'tasks';
    el.machinesPage.hidden = page !== 'machines';
    el.missionsPage.hidden = page !== 'missions';
    el.filePage.hidden = page !== 'file';
    // the missions page shows its tabs itself, for an open mission only
    if (page !== 'missions') el.missionsTabs.hidden = true;
    renderPageTitle();
    layoutPanes();
}

/** The page's title, also after a change of language. */
export function renderPageTitle() {
    if (el.gitPage.dataset.page === 'missions') return renderMissionsPage();
    if (el.gitPage.dataset.page === 'market') return renderMarketPage();
    // the file page's title is the file's name (files.js)
    if (el.gitPage.dataset.page === 'file') return;
    const page = el.gitPage.dataset.page;
    el.gitTitle.textContent = t(page === 'machines' ? 'tabs.status' : page === 'tasks' ? 'tabs.tasks' : page === 'team' || page === 'routines' ? 'tabs.agents' : 'git.openChanges');
}

export function closeGitPage() {
    if (!el.gitPage.hidden && el.gitPage.dataset.page === 'file') leaveFilePage();
    el.gitPage.hidden = true;
    delete el.gitPage.dataset.view;
    if (window.innerWidth <= 760 && activePane().chatId && !gitFromChat) closeChat();
    else paneActivated();
}

/** @param {string} message @param {string} [request] the frame the error answers */
export function gitError(message, request = '') {
    // during "commit & push all" only the answer to the commit moves on; a list that failed to load in between
    // (git_changes after each commit) is no step of its own
    if (gitView.all && gitView.all.current) {
        if (request !== 'git_commit') return;
        gitView.all.done.push({ ok: false, message: `${gitView.all.current.name}: ${message}` });
        gitAllNext();
        return;
    }
    gitView.busy = null;
    if (gitViewOpen()) gitShow(node('div', 'menu-info', message));
}

/**
 * The questions before something is deleted for good. Only what this page knows is listed; the backend decides what
 * goes. A bot's working folder is not deleted. A bot or group is confirmed by typing its name; one conversation is a
 * smaller loss, and its title is often just "New conversation", so there the button is enough.
 */
function confirmDeleteBot(b, option) {
    const items = [t('danger.history')];
    const conversations = (b.conversations || []).length;
    const routines = state.routines.filter((r) => r.botId === b.id).length;
    const groups = state.groups.filter((g) => g.members.includes(b.id)).length;
    if (conversations) items.push(tn('danger.conversations', conversations));
    if (routines) items.push(tn('danger.routines', routines));
    if (groups) items.push(tn('danger.groups', groups));
    const notes = b.folder && !option ? [t('danger.botFolder', { folder: b.folder })] : [];
    return dangerDialog({ title: t('danger.botTitle', { name: b.name }), items, notes, action: t('menu.deleteBot'), ...(option ? { option } : {}) });
}

/** The answer of the bot's machine to "folder_delete_check" while the delete dialog waits for it. */
let folderAsk = null;

/**
 * Whether the bot's machine lets its working folder go with it: the answer, or null when that machine is asleep or
 * too old to know the question (then the folder stays, as before).
 */
function askFolderDeletion(b) {
    const machine = responsibleMachine(b);
    if (!b.folder || !machine || !state.online.includes(machine)) return Promise.resolve(null);
    if (folderAsk) folderAsk.resolve(null);
    return new Promise((resolve) => {
        const timer = setTimeout(() => answerFolderAsk(b.id, null), 5000);
        folderAsk = { botId: b.id, resolve: (r) => { clearTimeout(timer); folderAsk = null; resolve(r); } };
        send({ type: 'folder_delete_check', botId: b.id }, machine);
    });
}

/**
 * connection.js: "folder_delete_checked", or null for an error (a backend before the question); an error names no
 * bot (`botId` null) and answers whichever question waits.
 */
export function answerFolderAsk(botId, f) {
    if (folderAsk && (botId === null || folderAsk.botId === botId)) folderAsk.resolve(f);
}

/** The box "Also delete the working folder" of the delete dialog; ticked off with the reason when the folder stays. */
function folderOption(b, f) {
    if (!f) return null;
    const folder = f.folder || b.folder;
    return f.ok ? { label: t('danger.botFolderDelete', { folder }), hint: t('danger.botFolderDeleteHint') } : { label: t('danger.botFolderDelete', { folder }), hint: f.message, disabled: true };
}

function confirmDeleteGroup(g) {
    return dangerDialog({ title: t('danger.groupTitle', { name: g.name }), items: [t('danger.history')], notes: [t('danger.groupBots')], action: t('menu.deleteGroup') });
}

function confirmDeleteConversation(chatId) {
    return dangerDialog({ title: t('danger.conversationTitle', { title: conversationTitle(chatId) }), items: [t('danger.history')], notes: [t('danger.archiveKeeps')], action: t('danger.deleteConversation') });
}

/** Delete permanently after asking (chat menu, the panel "Chats"); if it was open, go to the main chat. */
export async function deleteConversation(chatId) {
    const b = bot(chatId);
    if (!b || !(await confirmDeleteConversation(chatId))) return false;
    send({ type: 'conversation_delete', chatId }, machineOfChat(chatId) || undefined);
    // gone here at once: leaving its pane must not delete it a second time as an empty chat (chat.js dropIfEmpty)
    b.conversations = (b.conversations || []).filter((c) => `${b.id}~${c.id}` !== chatId);
    const p = paneFor(chatId);
    if (p) toMainChat(p, b);
    return true;
}

export function closeAllMenus() {
    el.newMenu.hidden = true;
    el.accountMenu.hidden = true;
    for (const m of document.querySelectorAll('.header-menu')) /** @type {HTMLElement} */ (m).hidden = true;
}

/**
 * A tap on the model or the machine in a chat's composer: the switch right above it. A second tap closes it.
 * @param {import('./panes.js').Pane} p
 * @param {'model' | 'machine' | 'context'} kind
 */
export function toggleHeaderSwitch(p, kind) {
    const menu = p.el.headerMenu;
    const open = !menu.hidden && menu.dataset.kind === kind;
    closeAllMenus();
    const b = bot(p.chatId);
    if (open || !b) return;
    const close = () => { menu.hidden = true; };
    const row = kind === 'machine' ? machineSwitch(b, close, p.chatId) : kind === 'context' ? contextSwitch(p.chatId, close) : modelSwitch(p.chatId, close);
    if (!row) return;
    menu.replaceChildren(row);
    menu.dataset.kind = kind;
    menu.hidden = false;
}

// ================================================================ Dialogs

/** Closes a dialog right away, changes or not; true, for callers that go on afterwards. */
/** What the settings dialog holds right now and where it came from. @type {{ content: HTMLElement, parent: HTMLElement, next: Node | null } | null} */
let settingsDialogHome = null;

/**
 * Adding something in the settings: `content` (a form or a result box of a block) moves into the small dialog and
 * shows there; closing hides it and puts it back. On the PC it is a dialog over the settings, on the phone a page of
 * its own with "Back"; until 2026-12-08 it stood as a pane next to the settings where two columns fit, which the user
 * found confusing. `ownActions`: the content brings its own buttons, no "Close" row.
 * @param {string} title
 * @param {HTMLElement} content
 */
export function openSettingsDialog(title, content, ownActions = false) {
    if (settingsDialogHome && settingsDialogHome.content !== content) closeSettingsDialog();
    if (!settingsDialogHome) settingsDialogHome = { content, parent: /** @type {HTMLElement} */ (content.parentElement), next: content.nextSibling };
    el.settingsDialogTitle.textContent = title;
    el.settingsDialogBody.replaceChildren(content);
    content.hidden = false;
    el.settingsDialogActions.hidden = ownActions;
    el.settingsDialog.hidden = false;
}

/** Closes the settings dialog, with `content` only if that is what it holds. @param {HTMLElement} [content] */
export function closeSettingsDialog(content) {
    const home = settingsDialogHome;
    if (!home || (content && home.content !== content)) return;
    flushAutosave(home.content);
    settingsDialogHome = null;
    home.content.hidden = true;
    home.parent.insertBefore(home.content, home.next);
    el.settingsDialog.hidden = true;
}

export function closeDialog(o) {
    if (o === el.settingsDialog) { closeSettingsDialog(); return true; }
    if (o === el.palette) { closePalette(); return true; }
    if (o === el.mictest) { closeMicTest(); return true; }
    if (o === el.files) { closeFiles(); return true; }
    if (o === el.todos) { closeTodos(); return true; }
    if (o === el.changes) { closeChanges(); return true; }
    if (o === el.explain) { closeExplain(); return true; }
    if (o === el.personSide) { closePersonSide(); return true; }
    if (o === el.chats) { closeChats(); return true; }
    if (o === el.terminal) { closeTerminal(); return true; }
    if (o === el.browser) { closeBrowser(); return true; }
    if (o === el.dashboard) { closeDashboard(); return true; }
    if (o === el.vaultSide) { closeVaultSide(); return true; }
    if (o === el.knowledge) { closeKnowledge(); return true; }
    if (o === el.detail) { closeDetail(); return true; }
    // a change of the bot editor still in its pause is saved before it goes
    if (o === el.editor && !o.hidden) flushEditor();
    // the bot's settings are part of its page: they go with the page, not on their own
    if (o === el.editor && editorInline()) return true;
    if (o === el.info) closeDetail();
    if (o === el.info && editorInline() && !el.editor.hidden) {
        flushEditor();
        el.editor.hidden = true;
    }
    flushAutosave(o);
    o.hidden = true;
    if (o === el.editor) editorDialogClosed();
    if (o === el.info) { state.infoBot = null; state.infoChat = null; infoShown = ''; layoutPanes(); }
    if (o === el.settings) layoutPanes();
    if (o === el.kEditor) state.knowledgeWaiting = false;
    if (o === el.vscode) closeVscodeSession();
    return true;
}
