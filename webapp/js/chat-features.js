/* OpenFolk web app: @ mentions, / commands, history rendering, unread, pinned messages, replies (quote). */
import { openBaseLoad, pctText, tokensText } from './usage.js';
import { i18n, locale, readSetting, t, tn, writeSetting } from './i18n.js';
import { SEEN_KEY, SUPPORT_MAIL, el, linkedText, mdCached, node, state, storage, closest, toast } from './core.js';
import { codeBlocks } from './code-blocks.js';
import { baseTokens } from './base-tokens.js';
import { fileLinks } from './file-links.js';
import { browserLinks } from './browser-view.js';
import { paneFor, paneOf, panes, visibleChats } from './panes.js';
import { bot, botIdOf, colorOf, timeStamp, conversationTitle, duration, fillAvatar, group, isConversation, isGroup, isPerson, modelOf, person, plain, responsibleMachine, send, senderName, upper, machineOfChat, botPlace, placeOfFrame, botAt } from './e2e.js';
import { jumpToEntry, jumpToMessage, listTap, renderChatList } from './list.js';
import { openChat } from './chat.js';
import { allChats, isBlocked } from './connection.js';
import { contactsToWrite, relayLabel } from './contacts.js';
import { foldJob } from './job-fold.js';
import { checklistNode, keepsChecklist, showLiveChecklist } from './checklist.js';
import { attachmentBar, composerButtons, displayTime, getLive, isQueued, liveWrap, renderApprovals, renderLiveText, renderQueue, renderTools, speaker, textHeight, titleFrom, toolRow } from './queue.js';
import { renderVoicePending, voicePlayer } from './voice.js';
import { ICONS, engineOfModel, menuButton, secondOpinionModels } from './menus.js';
import { isReading, readAloud, speakButton } from './read-aloud.js';
import { markAccent } from './bot-accent.js';
import { alertDialog, confirmDialog } from './dialogs.js';
import { renderOutbox } from './outbox.js';
import { isNative } from './platform.js';
import { readChatNotices } from './todos.js';
import { openItems } from './todo-items.js';
import { todoPlace } from './ask-card.js';
import { askCard } from './person-ask.js';
import { explainChanged, explainLine, openExplain } from './explain.js';
import { noteSide, renderSideButton } from './side.js';
import { chatSignInButton } from './welcome.js';

/** @typedef {import('./panes.js').Pane} Pane */

// ---------------------------------------------------------- @ mentions
// Typing "@" suggests bots: in groups the members, in a single chat all other bots
// (which the backend names to the bot as helpers for message_bot) and the people one can write to, in a person chat
// those first (wish of the user, 2026-12-31).

/** People as candidates, by their chat id: an account may be called like a bot. */
function peopleCandidates() {
    return [...state.people.map((x) => ({ ...x, id: 'p:' + x.id, role: t('people.badge') })),
        ...contactsToWrite().map((c) => ({ id: 'p:' + c.address, name: c.name, avatar: c.avatar, role: relayLabel(c.address) }))]
        .filter((x) => !isBlocked(x.id));
}

function mentionCandidates(chatId) {
    const g = group(chatId);
    if (g) return [...g.members.map(bot).filter(Boolean), { id: 'all', name: t('mention.everyone'), role: '' }];
    if (isPerson(chatId)) return [...peopleCandidates(), ...state.bots];
    return [...state.bots.filter((b) => b.id !== botIdOf(chatId)), ...peopleCandidates()];
}

/** The id as typed after the at sign. */
const mentionId = (b) => (isPerson(b.id) ? b.id.slice(2) : b.id);

const startsWith = (b, query) => mentionId(b).toLowerCase().startsWith(query) || (b.name || '').toLowerCase().startsWith(query);

/** What a chosen bot is inserted as: its first name when that is one word no other candidate shares (the backend
 *  matches name and id alike, mentioned() in agent.ts), else its id. A person's name goes in without its spaces: their
 *  id says nothing to a reader ("main"). @param {{ id: string, name?: string }} b */
function mentionWord(b, candidates) {
    const name = isPerson(b.id) ? (b.name || '').replace(/[^\p{L}\p{N}_-]/gu, '') : b.name || '';
    const norm = (x) => x.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
    if (!/^[\p{L}\p{N}_-]+$/u.test(name) || b.id === 'all') return mentionId(b);
    const n = norm(name);
    return candidates.some((c) => c.id !== b.id && (norm(c.name || '') === n || norm(mentionId(c)) === n)) ? mentionId(b) : name;
}

/** @param {Pane} p */
export function checkMention(p) {
    const text = p.el.text;
    const pos = text.selectionStart;
    const before = text.selectionEnd === pos ? text.value.slice(0, pos) : '';
    const c = /^\/([\p{L}\p{N}_:.-]*)$/u.exec(before);
    if (c && p.chatId) return checkCommand(p, c[1]);
    const m = /(?:^|\s)@([\p{L}\p{N}_-]*)$/u.exec(before);
    if (!m || !p.chatId) return closeMention(p);
    const query = m[1].toLowerCase();
    const hits = mentionCandidates(p.chatId)
        .filter((b) => !query || mentionId(b).toLowerCase().includes(query) || (b.name || '').toLowerCase().includes(query))
        .sort((a, b) => Number(!startsWith(a, query)) - Number(!startsWith(b, query)));
    if (hits.length === 0) return closeMention(p);
    p.mention.kind = 'bot';
    p.mention.start = pos - m[1].length - 1;
    p.mention.hits = hits;
    p.mention.active = Math.min(p.mention.active, hits.length - 1);
    renderMention(p);
}

/** @param {Pane} p */
function renderMention(p) {
    const list = p.el.mention;
    list.innerHTML = '';
    const commands = p.mention.kind === 'command';
    list.setAttribute('aria-label', t(commands ? 'commands.label' : 'mention.label'));
    p.mention.hits.forEach((b, i) => {
        const row = node('div', 'match' + (i === p.mention.active ? ' active' : ''));
        row.setAttribute('role', 'option');
        // mousedown instead of click: the input keeps the focus, the keyboard on the phone stays open
        row.addEventListener('mousedown', (ev) => { ev.preventDefault(); chooseMention(p, i); });
        list.appendChild(row);
        if (commands) {
            const who = node('div', 'who');
            const name = node('span', '', '/' + b.name);
            if (b.argumentHint) name.appendChild(node('span', 'hint', ' ' + b.argumentHint));
            who.appendChild(name);
            if (b.description) who.appendChild(node('span', 'role', b.description));
            row.appendChild(who);
            return;
        }
        const av = node('div', 'avatar');
        fillAvatar(av, b, b.id);
        const who = node('div', 'who');
        who.appendChild(node('span', '', isPerson(b.id) ? b.name : `${b.name} · @${b.id}`));
        if (b.area || b.role) who.appendChild(node('span', 'role', b.area || b.role));
        row.append(av, who);
    });
    list.hidden = false;
    const active = list.children[p.mention.active];
    if (active) active.scrollIntoView({ block: 'nearest' });
}

/** @param {Pane} p */
function chooseMention(p, i) {
    const b = p.mention.hits[i];
    if (!b) return;
    const text = p.el.text;
    const v = text.value;
    const before = v.slice(0, p.mention.start) + (p.mention.kind === 'command' ? '/' + b.name : '@' + mentionWord(b, mentionCandidates(p.chatId))) + ' ';
    text.value = before + v.slice(text.selectionStart).replace(/^\S*\s?/, '');
    text.setSelectionRange(before.length, before.length);
    closeMention(p);
    text.focus();
    textHeight(p);
}

/** @param {Pane} p */
export function closeMention(p) {
    p.mention.kind = 'bot';
    p.mention.start = -1;
    p.mention.hits = [];
    p.mention.active = 0;
    p.el.mention.hidden = true;
    p.el.mention.innerHTML = '';
}

/** Arrow keys, Enter/Tab and Escape operate the list while it is open. @param {Pane} p */
export function mentionKey(p, ev) {
    if (p.el.mention.hidden) return false;
    const m = p.mention;
    const n = m.hits.length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        m.active = (m.active + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n;
        renderMention(p);
    } else if ((ev.key === 'Enter' && !ev.shiftKey) || ev.key === 'Tab') {
        chooseMention(p, m.active);
    } else if (ev.key === 'Escape') {
        closeMention(p);
    } else {
        return false;
    }
    ev.preventDefault();
    return true;
}

// ---------------------------------------------------------- / commands
// "/" at the start of a message in a bot's chat suggests the slash commands Claude Code offers in the bot's folder:
// the user's, the project's, plugins' and a few built-in ones. The machine reports them on request (commands.ts); kept
// here for a few minutes per bot. Engines on ACP (Cursor and others) list what their agent announced for the running
// session (#92), none before one runs; Codex and groups get none. The list shares the element, keys and choosing with
// the @ mentions.

const COMMANDS_FRESH_MS = 5 * 60_000;
/** An empty list asks again soon: an ACP agent announces its commands only once its session runs. */
const EMPTY_FRESH_MS = 20_000;
const NO_COMMANDS = ['codex'];
/** @type {Map<string, { list: any[] | null, at: number }>} */
const commandLists = new Map();

/** The bot whose commands fit the chat, null in groups, chats with people and chats on another engine. */
function commandBot(chatId) {
    if (isGroup(chatId) || isPerson(chatId)) return null;
    const model = String(modelOf(chatId));
    if (NO_COMMANDS.some((e) => model === e || model.startsWith(e + ':'))) return null;
    return bot(botIdOf(chatId)) || null;
}

/** The known list (null = none yet); asks the bot's machine when there is none or it has grown old. */
function commandsOf(b, chatId) {
    const place = botPlace(chatId);
    const known = commandLists.get(place);
    if (!known || Date.now() - known.at > (known.list && !known.list.length ? EMPTY_FRESH_MS : COMMANDS_FRESH_MS)) {
        const r = responsibleMachine(botAt(place));
        if (r) {
            send({ type: 'commands', botId: b.id }, r);
            commandLists.set(place, { list: known ? known.list : null, at: Date.now() });
        }
    }
    return known ? known.list : null;
}

/** @param {Pane} p @param {string} query typed after the "/" */
function checkCommand(p, query) {
    const b = commandBot(p.chatId);
    const list = b && commandsOf(b, isGroup(p.chatId) ? b.id : p.chatId);
    const q = query.toLowerCase();
    const hits = (list || [])
        .filter((c) => c.name.toLowerCase().includes(q))
        .sort((x, y) => Number(!x.name.toLowerCase().startsWith(q)) - Number(!y.name.toLowerCase().startsWith(q)));
    if (hits.length === 0) return closeMention(p);
    if (p.mention.kind !== 'command') p.mention.active = 0;
    p.mention.kind = 'command';
    p.mention.start = 0;
    p.mention.hits = hits;
    p.mention.active = Math.min(p.mention.active, hits.length - 1);
    renderMention(p);
}

/** The machine's answer; an input still waiting for it gets the list right away. */
export function receiveCommands(f) {
    commandLists.set(placeOfFrame(f), { list: f.commands || [], at: Date.now() });
    for (const p of panes) {
        if (p.chatId && botIdOf(p.chatId) === f.botId && document.activeElement === p.el.text) checkMention(p);
    }
}

// When opening, the chat first renders the remembered history, then the fresh one from the machine. Mostly both
// are the same; the second rendering froze the iPad briefly with long chats and is skipped then (`rendered` of
// the pane holds what was drawn last).

function historySnapshot(entries) {
    return JSON.stringify(entries, (k, v) => (k === 'result' || k === 'deferred' ? undefined : v));
}

/** @param {Pane} p */
export function historyUnchanged(p, chatId, entries, live) {
    return p.rendered.id === chatId && !live.length && !Object.keys(state.live[chatId] || {}).length
        && p.rendered.snapshot === historySnapshot(entries);
}

/** Where the user was reading in a chat left scrolled up (#123), for this session. @type {Map<string, Place>} */
const places = new Map();
/** The first message on screen and how far its top is from the list's, or the plain position without one.
 * @typedef {{ eid: string, offset: number, top: number }} Place */

/** @param {Pane} p @returns {Place} */
function placeOf(p) {
    const m = p.el.messages;
    const edge = m.getBoundingClientRect().top;
    for (const n of /** @type {NodeListOf<HTMLElement>} */ (m.querySelectorAll('[data-eid], [data-id]'))) {
        const r = n.getBoundingClientRect();
        if (r.height && r.bottom > edge) return { eid: n.dataset.eid || n.dataset.id || '', offset: r.top - edge, top: m.scrollTop };
    }
    return { eid: '', offset: 0, top: m.scrollTop };
}

/** @param {Pane} p @param {Place} place */
function goToPlace(p, place) {
    const m = p.el.messages;
    const id = CSS.escape(place.eid);
    const n = place.eid ? m.querySelector(`[data-eid="${id}"], [data-id="${id}"]`) : null;
    if (n) m.scrollTop += n.getBoundingClientRect().top - m.getBoundingClientRect().top - place.offset;
    else m.scrollTop = place.top;
}

/** The pane leaves its chat: scrolled up, the place is kept; at the end the chat opens at the end again. @param {Pane} p */
export function keepPlace(p) {
    if (!p.chatId || p.rendered.id !== p.chatId) return;
    if (p.follow || !p.el.messages.clientHeight) places.delete(p.chatId);
    else places.set(p.chatId, placeOf(p));
}

/** @param {Pane} p */
export function renderHistory(p, live) {
    const id = p.chatId;
    // the same chat drawn anew (its history from the machine, a reconnect): where the user scrolled up, it stays (#104);
    // back in a chat left scrolled up: the place from then (#123), unless a message to jump to was asked for
    const again = p.rendered.id === id;
    const kept = again ? (p.follow ? null : placeOf(p)) : p.jumpTo ? null : places.get(id) ?? null;
    if (!again) places.delete(id);
    p.rendered = { id, snapshot: historySnapshot(state.history[id] || []) };
    const entries = (state.history[id] || []).map((e, i) => ({ e, i, ts: displayTime(e) }))
        .sort((a, b) => a.ts.localeCompare(b.ts) || a.i - b.i).map((x) => x.e);
    p.el.messages.innerHTML = '';
    for (const e of entries) if (!isQueued(e, id) && !e.deletedAt) renderEntry(p, e);
    // the note on a long chat after a pause stands at the end of the chat (queue.js offerPauseHint)
    if (!p.el.pauseHint.hidden) p.el.messages.appendChild(p.el.pauseHint);
    // the head's button and the column's tab go with whether this chat has notes of the explain mode
    explainChanged();
    // A conversation without a message yet says what it is for; the style hides it as soon as anything else is in the list
    if (isConversation(id) && state.history[id] && !entries.length) p.el.messages.append(node('p', 'conversation-hint', t('conversation.emptyHint', { name: (bot(botIdOf(id)) || {}).name || '' })));
    // running answers (also those that started before opening)
    for (const lt of live || []) {
        const l = getLive(id, lt.botId);
        l.text = lt.text;
        l.tools = new Map(lt.tools.map((tool) => [tool.id, tool]));
        l.checklist = lt.checklist || null;
    }
    for (const [botId, l] of Object.entries(state.live[id] || {})) {
        l.wrap = null;
        l.bubble = null;
        l.rows = new Map();
        for (const tool of l.tools.values()) {
            const row = toolRow(tool);
            l.rows.set(tool.id, row);
            liveWrap(id, botId).appendChild(row);
        }
        if (l.text) renderLiveText(id, botId, true);
        else liveWrap(id, botId);
        showLiveChecklist(liveWrap(id, botId), l.checklist);
    }
    renderVoicePending(p);
    renderOutbox(p.chatId);
    renderApprovals(p);
    renderQueue(p);
    if (kept === null) scroll(p, true);
    else {
        p.follow = false;
        goToPlace(p, kept);
        scroll(p);
    }
}

// Follow: a pane follows every new content as long as the user has not scrolled up himself (`follow` of the pane).
// Whether it follows is decided by the last scroll movement, not by the distance after inserting – otherwise
// following stopped with large blocks (code, tables).

/** @param {Pane} p */
export function scroll(p, now = false) {
    if (!p) return;
    if (now) p.follow = true;
    if (p.follow) p.el.messages.scrollTop = p.el.messages.scrollHeight;
    p.el.toBottom.hidden = p.follow;
}

/** @param {Pane} p */
export function renderEntry(p, e) {
    const messages = p.el.messages;
    const chatId = p.chatId;
    // "Undo" of a cleared context only while that is the chat's last entry: anything after it takes it away
    for (const k of messages.querySelectorAll('.event-undo')) k.remove();
    // "Do not continue" after the limit likewise: a later entry means the chat went on (or the user wrote)
    for (const k of messages.querySelectorAll('.event-resume')) k.remove();
    // A note of the explain mode: a small line here, the note itself in its panel (explain.js)
    if (e.role === 'event' && e.explain) {
        messages.appendChild(explainLine(e, chatId, (id, entryId) => { openExplain(id, entryId); noteSide(); }));
        explainChanged();
        return;
    }
    if (e.role === 'event') {
        const ev = node('div', 'event' + (e.person || e.from ? ' handover' : ''), typeof e.baseLoad === 'number'
            ? t('chat.baseLoad', { tokens: e.baseLoad.toLocaleString(locale()) }) + (e.baseMax ? ` · ${t('chat.baseShare', { percent: pctText((e.baseLoad / e.baseMax) * 100) })}` : '') : e.text);
        ev.dataset.ts = e.ts;
        // what went in, for everyone: the parts of the prompt OpenFolk knows and the MCP servers (wish of the user, 2026-12-14)
        if (typeof e.baseLoad === 'number' && e.baseOf) ev.appendChild(baseParts(e.baseOf, e.baseLoad, e.baseMax, e.basePlan));
        // a new session began: what it loaded, and the way to the bot's base load (wish of the user, 2026-12-11);
        // the usage is for admins only
        const lb = typeof e.baseLoad === 'number' && chatId && (!state.account || state.account.admin) ? bot(chatId) : null;
        if (lb) {
            ev.classList.add('event-base-load');
            ev.title = t('chat.baseLoadTip');
            const go = node('button', 'handover-link event-base-load-open', t('chat.baseLoadOpen'));
            go.type = 'button';
            go.addEventListener('click', () => openBaseLoad(lb.id));
            ev.appendChild(go);
        }
        // a card with items to decide one by one (ask_user): straight to its page
        if (e.todo && e.todoItems) {
            const id = e.todo;
            const go = node('button', 'handover-link', t('todoItems.open'));
            go.type = 'button';
            go.addEventListener('click', () => openItems(id));
            ev.appendChild(go);
        }
        // A bot handed the chat over to a person: the way to the chat with them
        if (e.person) {
            const go = node('button', 'handover-link', t('people.continueWith', { name: person('p:' + e.person).name }));
            go.type = 'button';
            go.addEventListener('click', () => openChat('p:' + e.person, undefined, undefined, p));
            ev.appendChild(go);
        }
        // a question taken to a chat of its own: from either chat to the other
        const other = e.askMoved && (e.askMoved.to || e.askMoved.from);
        if (other && allChats().includes(other)) {
            const go = node('button', 'handover-link', t('chat.openOther'));
            go.type = 'button';
            go.addEventListener('click', () => openChat(other, e.askMoved.entryId, undefined, p));
            ev.appendChild(go);
        }
        // the context was cleared (menu "Clear context"): undo right here in the chat (wish of the user, 2026-12-05)
        const b = e.undo === 'restart' && chatId ? bot(chatId) : null;
        if (b) {
            const undo = node('button', 'handover-link event-undo', t('menu.undo'));
            undo.type = 'button';
            undo.addEventListener('click', () => {
                undo.remove();
                send({ type: 'restart_undo', botId: b.id, chatId }, machineOfChat(chatId) || undefined);
            });
            ev.appendChild(undo);
        }
        // the turn ended at the subscription's limit and goes on after the reset by itself (local/src/limits.ts)
        const rb = e.resume === 'limit' && chatId ? bot(chatId) : null;
        if (rb) {
            const cancel = node('button', 'handover-link event-resume', t('chat.limitResumeCancel'));
            cancel.type = 'button';
            cancel.addEventListener('click', () => {
                cancel.remove();
                send({ type: 'limit_resume_cancel', chatId }, machineOfChat(chatId) || undefined);
            });
            ev.appendChild(cancel);
        }
        // the Claude sign-in on the machine expired: sign in again right here (wish of the user, 2026-12-17)
        const again = e.signIn ? chatSignInButton(e.signIn) : null;
        if (again) ev.appendChild(again);
        // a point of ask_user: its card stands here while it is open (wish of the user, 2026-12-30)
        messages.appendChild(e.todo && !e.todoDropped ? todoPlace(ev, e.todo, chatId) : ev);
        return;
    }
    if (e.role === 'user' && e.movedTo) {
        // moved from the queue into a conversation of its own: hint with link instead of a bubble
        const h = node('div', 'event moved', e.movedTo === 'pending'
            ? '↗ ' + t('queue.moving')
            : '↗ ' + t('queue.movedTo', { title: titleFrom(e.text) }));
        if (e.id) h.dataset.id = e.id;
        if (e.movedTo !== 'pending') h.addEventListener('click', () => openChat(e.movedTo, undefined, undefined, p));
        messages.appendChild(h);
        return;
    }
    if (e.role === 'user') {
        const fromMe = !e.from || e.from === 'me';
        const routine = e.from && e.from.startsWith('routine:');
        // The other person writes like the user does, from the other side; in a chat of two no name above it
        const human = !fromMe && e.from.startsWith('person:');
        const b = node('div', 'bubble ' + (fromMe ? 'me' : routine ? 'me routine job' : human ? 'bot person' : 'bot job'));
        // The result of a job: who answered in which chat; its button opens that chat at the job it answers
        const answered = !fromMe && !human && !routine && e.fromChat;
        const there = Boolean(answered && allChats().includes(e.fromChat));
        let who = '';
        // in a bot's chat: an instruction or an answer of another person, through a card (person-ask.js)
        if (human && !isPerson(chatId)) b.appendChild(node('div', 'sender', t('ask.from', { name: senderName(e.from) })));
        if (!fromMe && !human) {
            who = routine ? senderName(e.from)
                : answered ? t('chat.replyFrom', { name: senderName(e.from), chat: isConversation(e.fromChat) ? conversationTitle(e.fromChat) : t('chat.replyMainChat') })
                    : t('chat.jobFrom', { name: senderName(e.from) });
            const head = node('div', 'sender', who);
            if (!routine) head.style.color = colorOf(e.from);
            b.appendChild(head);
        }
        // said to a voice assistant outside OpenFolk, which wrote it down in its own words
        if (fromMe && e.via) b.appendChild(node('div', 'sender', t('chat.via', { name: e.via })));
        // The job's entry is in the answering chat, not in this one
        if (e.replyTo) b.appendChild(quoteNode(p, e.replyTo, Boolean(answered)));
        let attachments = e.attachments || [];
        if (e.ask && isPerson(chatId)) {
            b.classList.add('ask');
            b.appendChild(askCard(chatId, e));
        } else if (e.voice) {
            // voice message: player, below it the transcript
            b.classList.add('voice');
            for (const a of attachments.filter((x) => x.type.startsWith('audio/'))) b.appendChild(voicePlayer(a));
            attachments = attachments.filter((x) => !x.type.startsWith('audio/'));
            b.appendChild(linkedText('transcript', e.text || t('voice.notTranscribed')));
        } else if (e.text && ((!fromMe && !routine) || isPerson(chatId))) {
            // a job or an answer of another bot: written as Markdown like every answer of a bot, so shown as one; in a
            // person chat both sides too, as texts there often come from a bot (wish of the user, 2026-12-21)
            const content = node('div', 'text content');
            content.innerHTML = mdCached(e.text);
            codeBlocks(content);
            b.appendChild(content);
        } else if (e.text) {
            b.appendChild(linkedText('text', e.text));
        }
        if (attachments.length) b.appendChild(attachmentBar(attachments));
        if (there) b.appendChild(otherChatButton(t('chat.openReply'), () => openChat(e.fromChat, e.replyTo && e.replyTo.id, undefined, p)));
        const time = node('span', 'time');
        time.appendChild(timeStamp(e.ts));
        if (e.id && likeable(chatId, e, entryFrom(chatId, e))) time.prepend(likeButton(e, chatId));
        // own messages: "Copy" only in the message menu, not in the time line (wish of the user, 2026-12-07)
        if (e.text && e.id && !fromMe) time.prepend(copyButton(e));
        if (e.id) time.prepend(moreButton());
        if (markable(chatId, e)) time.prepend(markButton(chatId, e));
        if (fromMe) {
            b.dataset.id = e.id || '';
            time.appendChild(e.delivery ? deliveryMark(e.delivery) : ticks(isRead(e)));
        }
        b.appendChild(time);
        if (e.id) b.dataset.eid = e.id;
        markBubble(b, chatId, e);
        showLike(b, e, chatId);
        // between bots: one line per job, the message on a tap (#124); a routine's instruction too (wish of the user, 2026-12-28)
        if (!fromMe && !human) foldJob(b, e, who, routine ? '' : colorOf(e.from), routine ? null : messages.lastElementChild);
        messages.appendChild(b);
        return;
    }
    // assistant
    const wrap = node('div', 'answer');
    markAccent(wrap, e.botId || (isGroup(chatId) ? '' : botIdOf(chatId)));
    if (isGroup(chatId) && e.botId) wrap.appendChild(speaker(e.botId));
    const list = e.checklist && e.checklist.length ? e.checklist : null;
    renderTools(wrap, (e.tools || []).filter((tool) => !list || !keepsChecklist(tool)), { chatId, entryId: e.id });
    if (list) wrap.appendChild(checklistNode(list));
    if (e.text || (e.attachments && e.attachments.length)) {
        // the answer to another bot's job looks like the job itself; its button opens the chat that asked
        const to = e.answerTo;
        const b = node('div', 'bubble bot' + (e.result ? ' result' : '') + (to ? ' job' : ''));
        const who = to ? t('chat.answerTo', { name: senderName(to.botId) }) : '';
        if (to) {
            const head = node('div', 'sender', who);
            head.style.color = colorOf(to.botId);
            b.appendChild(head);
        }
        if (e.result) b.appendChild(resultCard(e.result, e.attachments || []));
        else if (e.text) {
            const content = node('div', 'content');
            content.innerHTML = mdCached(e.text);
            commandButtons(content, chatId, e.botId || (isGroup(chatId) ? null : botIdOf(chatId)));
            codeBlocks(content);
            fileLinks(content, isGroup(chatId) ? e.botId : chatId);
            browserLinks(content, e.botId || (isGroup(chatId) ? null : chatId));
            b.appendChild(content);
        }
        if (!e.result && e.attachments && e.attachments.length) b.appendChild(attachmentBar(e.attachments));
        if (to && allChats().includes(to.chatId)) b.appendChild(otherChatButton(t('chat.openAsking'), () => openChat(to.chatId, undefined, undefined, p)));
        const time = node('span', 'time');
        if (e.id) time.appendChild(moreButton());
        if (markable(chatId, e)) time.appendChild(markButton(chatId, e));
        if (e.text && e.id) time.appendChild(speakButton(e, chatId));
        if (e.id && likeable(chatId, e, entryFrom(chatId, e))) time.appendChild(likeButton(e, chatId));
        if (e.text && e.id) time.appendChild(copyButton(e));
        time.appendChild(timeStamp(e.ts));
        b.appendChild(time);
        if (e.id) b.dataset.eid = e.id;
        markBubble(b, chatId, e);
        showLike(b, e, chatId);
        if (to) foldJob(b, e, who, colorOf(to.botId), null);
        wrap.appendChild(b);
    }
    messages.appendChild(wrap);
}

// ---------------------------------------------------------- Result card (send_result, local/src/result-card.ts)
// The result in one line, links, the first image, the checks with their evidence (run in the job, or only stated),
// cost and duration; the bot's full answer below it, always shown (wish of the user, 2026-12-07). Older apps show the entry's text, a plain fallback.

/** @param {any} r @param {any[]} attachments */
function resultCard(r, attachments) {
    const card = node('div', 'result-card');
    card.appendChild(node('div', 'result-title', r.title));
    if (r.links && r.links.length) {
        const links = node('div', 'result-links');
        for (const l of r.links) {
            let url;
            try { url = new URL(l.url); } catch { continue; }
            if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
            const a = /** @type {HTMLAnchorElement} */ (node('a', '', l.label || url.host));
            a.href = url.href;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            links.appendChild(a);
        }
        card.appendChild(links);
    }
    const shot = attachments.find((a) => a.type && a.type.startsWith('image/'));
    if (shot) card.appendChild(attachmentBar([shot]));
    if (r.checks && r.checks.length) {
        const list = node('ul', 'result-checks');
        for (const c of r.checks) {
            const li = node('li', c.ok ? 'ok' : 'failed');
            li.appendChild(node('span', 'result-mark', c.ok ? '✓' : '✗'));
            const body = node('div', 'result-check');
            const head = node('div', 'result-check-name', c.name);
            head.appendChild(node('span', 'result-source' + (c.ran ? ' ran' : ''), t(c.ran ? 'result.ran' : 'result.stated')));
            body.appendChild(head);
            if (c.command) body.appendChild(node('code', 'result-command', c.command));
            if (c.output) body.appendChild(node('pre', 'result-output', c.output));
            li.appendChild(body);
            list.appendChild(li);
        }
        card.appendChild(list);
    }
    const facts = [];
    // on a plan its share of the weekly quota, never dollars (wish of the user, 2026-12-11); older cards on the
    // subscription keep their tokens only
    if (typeof r.quotaPct === 'number') facts.push(t('result.quota', { pct: pctText(r.quotaPct), engine: r.plan === 'codex' ? 'Codex' : 'Claude' }));
    else if (typeof r.costUsd === 'number' && r.costUsd > 0 && !r.subscription) facts.push(t('result.cost', { cost: r.costUsd.toFixed(2) }));
    if (r.usage && (r.usage.inputTokens || r.usage.outputTokens)) facts.push(tokensText(r.usage));
    if (r.durationMs) facts.push(duration(r.durationMs));
    if (facts.length) card.appendChild(node('div', 'result-facts', facts.join(' · ')));
    if (r.text && r.text.trim()) {
        const more = node('div', 'result-text');
        const content = node('div', 'content');
        content.innerHTML = mdCached(r.text);
        codeBlocks(content);
        more.appendChild(content);
        card.appendChild(more);
    }
    const rest = attachments.filter((a) => a !== shot);
    if (rest.length) card.appendChild(attachmentBar(rest));
    return card;
}

// ---------------------------------------------------------- Let commands run
// If a bot names a command as code (`npm run restart -w local -- reason`), ▶ follows it. A tap sends it, after asking,
// as a message to exactly this bot, which runs it in its folder and reports the result; its approval rules apply as
// usual. Only single-line commands of known tools.
const COMMAND = /^(npm|npx|pnpm|yarn|node|php|composer|git|python|py|pip|tsx)\s+\S/;

function commandButtons(content, chatId, botId) {
    if (!botId) return;
    for (const code of content.querySelectorAll('code')) {
        const command = code.textContent.trim();
        if (command.includes('\n') || command.length > 300 || !COMMAND.test(command)) continue;
        const k = node('button', 'command-run', '▶');
        k.type = 'button';
        k.title = t('command.run');
        k.setAttribute('aria-label', t('command.runLabel', { command }));
        k.addEventListener('click', (ev) => { ev.stopPropagation(); runCommand(chatId, botId, command); });
        // code block: button in the corner of the block; otherwise right behind the code in the text
        const block = code.parentElement && code.parentElement.tagName === 'PRE' ? code.parentElement : null;
        if (block) { block.classList.add('with-command'); block.appendChild(k); } else code.after(k);
    }
}

async function runCommand(chatId, botId, command) {
    const b = bot(botId);
    if (!b || !chatId) return;
    const where = isGroup(chatId) ? responsibleMachine(b) : machineOfChat(chatId);
    if (!where || !state.agentOnline) { void alertDialog(t('bot.sleepsNoMachine', { name: b.name }) + '.'); return; }
    if (!(await confirmDialog(t('command.confirm', { name: b.name, command, machine: upper(where) })))) return;
    // in groups addressed to the bot that named the command
    const text = `${isGroup(chatId) ? `@${b.id} ` : ''}${t('command.request', { command: '`' + command + '`' })}`;
    send({ type: 'send', chatId, text }, isGroup(chatId) ? undefined : where);
}

// ---------------------------------------------------------- Unread
// Until when a chat was seen applies to all devices: every change goes to the machines, which pass it on to all
// devices ({ until, unread, updatedAt } per chat, the newer state wins). The browser storage holds the state as long
// as no machine is awake; on the next connection newer entries are sent. Newer incoming messages show an orange dot
// in the overview. On the very first start everything up to now counts as seen (`_since`).
// `marksAt` (this device only, never sent): the state the entry's flag and marks come from. Reading carries them over
// from what this device knows, so a newer read time alone says nothing about them (#136).
const seen = (() => {
    let s = null;
    try { s = JSON.parse(storage.get(SEEN_KEY) || 'null'); } catch { /* create new */ }
    return s && typeof s === 'object' ? s : { _since: new Date().toISOString() };
})();
if (!seen._since) seen._since = new Date().toISOString();
storage.set(SEEN_KEY, JSON.stringify(seen));

function isIncoming(e) {
    // a hand-over is an event someone sent (a bot), unlike the app's own notes
    return e.role === 'assistant' || (e.role === 'user' && e.from && e.from !== 'me' && !e.from.startsWith('routine:')) || (e.role === 'event' && !!e.from);
}

export function noteIncoming(chatId, entries) {
    for (const e of entries) if (e && e.ts && isIncoming(e) && (!state.incoming[chatId] || e.ts > state.incoming[chatId])) state.incoming[chatId] = e.ts;
}

/** Collect changed chats and send them bundled to the machines (with the chat open every answer comes on its own). */
const seenPending = {};
let seenTimer = null;
function rememberSeen(chatId, entry) {
    seen[chatId] = entry;
    storage.set(SEEN_KEY, JSON.stringify(seen));
    seenPending[chatId] = entry;
    clearTimeout(seenTimer);
    seenTimer = setTimeout(sendSeen, 800);
}

function sendSeen() {
    const changed = Object.assign({}, seenPending);
    // not before the machines' state has come: until then this device may not know the marks set elsewhere (#136)
    if (!Object.keys(changed).length || !state.signedIn || !state.agentOnline || !state.seenKnown) return;
    for (const id of Object.keys(changed)) {
        delete seenPending[id];
        const { marksAt: _marksAt, ...entry } = changed[id];
        changed[id] = entry;
    }
    send({ type: 'seen', state: changed });
}

export function markSeen(chatId) {
    if (!chatId) return;
    // reading a chat leaves its flag (flagged) and its marked messages as they are
    rememberSeen(chatId, { until: new Date().toISOString(), updatedAt: new Date().toISOString(), ...kept(chatId) });
    // seen means its notifications are read too
    readChatNotices(chatId);
}

/** State from the machines: take over newer entries; on connecting (all) send what is newer here. */
export function receiveSeen(f) {
    let changed = false;
    for (const [id, e] of Object.entries(f.state || {})) {
        const here = seen[id];
        if (here && typeof here === 'object' && here.updatedAt >= e.updatedAt) {
            // read here since, without knowing this flag and these marks: the read time stays, they are taken over
            if ((here.marksAt ?? here.updatedAt) >= e.updatedAt) continue;
            const { flagged: _flagged, marks: _marks, ...read } = here;
            seen[id] = { ...read, ...carried(e), marksAt: e.updatedAt };
            if (seenPending[id]) seenPending[id] = seen[id];
        } else seen[id] = e;
        changed = true;
    }
    if (f.all) {
        state.seenKnown = true;
        for (const [id, e] of Object.entries(seen)) {
            if (id.startsWith('_') || !e || typeof e !== 'object') continue;
            const there = f.state && f.state[id];
            if (!there || there.updatedAt < e.updatedAt) seenPending[id] = e;
        }
        clearTimeout(seenTimer);
        seenTimer = setTimeout(sendSeen, 300);
    }
    if (!changed) return;
    storage.set(SEEN_KEY, JSON.stringify(seen));
    renderChatList();
    // marks set on another device
    for (const id of new Set(panes.map((p) => p.chatId))) if (id && f.state && f.state[id]) paintMarks(id);
}

export function isUnread(chatId) {
    const e = seen[chatId];
    // marked unread by the user: so it is, the open chat too (wish of the user, 2026-11-30)
    if (e && e.unread) return true;
    if (!document.hidden && visibleChats().includes(chatId)) return false;
    const incoming = state.incoming[chatId];
    return !!incoming && incoming > ((e && e.until) || seen._since);
}

/**
 * The dot in each pane's head: orange while the chat counts as unread, a light one once it is read; a tap switches it
 * (wish of the user, 2026-11-30).
 */
export function renderReadDots() {
    for (const p of panes) {
        renderMarksChip(p);
        const k = p.el.chatRead;
        if (!k) continue;
        k.hidden = !p.chatId;
        if (!p.chatId) continue;
        const unread = isUnread(p.chatId);
        const dot = /** @type {HTMLElement} */ (k.firstElementChild);
        dot.className = 'dot ' + (unread ? 'new' : 'read');
        k.title = t(unread ? 'list.markRead' : 'list.markUnread');
        k.setAttribute('aria-label', k.title);
        k.setAttribute('aria-pressed', String(unread));
        // the chat menu counts the bot's other chats with something unread
        renderSideButton(p);
    }
}

export function toggleUnread(chatId) {
    if (isUnread(chatId)) markSeen(chatId);
    else {
        const e = seen[chatId];
        rememberSeen(chatId, { until: e && e.until, unread: true, updatedAt: new Date().toISOString(), ...kept(chatId) });
    }
    listTap.active = false;
    renderChatList();
}

/**
 * A chat flagged by hand, as in a mail program (wish of the user, 2026-12-12): it keeps the flag until the user takes
 * it away, reading does not; it travels with the read state to every device.
 */
export function isFlagged(chatId) {
    const e = seen[chatId];
    return !!(e && typeof e === 'object' && e.flagged) || openMarks(chatId).length > 0;
}

/** "Remove flag" means the chat is dealt with: the hand flag goes and its open messages count as done. */
export function toggleFlag(chatId) {
    const on = isFlagged(chatId);
    const { flagged: _flagged, marks, marksAt: _marksAt, ...rest } = seenOf(chatId);
    const next = on && marks ? Object.fromEntries(Object.entries(marks).map(([id, m]) => [id, m.state === 'open' ? { state: 'done', ts: m.ts } : m])) : marks;
    rememberSeen(chatId, { ...rest, ...(on ? {} : { flagged: true }), ...(next ? { marks: next } : {}), updatedAt: new Date().toISOString() });
    listTap.active = false;
    renderChatList();
    paintMarks(chatId);
}

/** The chat's read state as stored, an empty object if none. @returns {Record<string, any>} */
function seenOf(chatId) {
    const e = seen[chatId];
    return e && typeof e === 'object' ? e : {};
}

/** What a new read state of the chat carries over from the old one: the hand flag and the marked messages. */
function kept(chatId) {
    const e = seenOf(chatId);
    return { ...carried(e), marksAt: e.marksAt ?? e.updatedAt ?? '' };
}

/** The hand flag and the marked messages of a read state. @param {Record<string, any>} e */
function carried({ flagged, marks }) {
    return { ...(flagged ? { flagged: true } : {}), ...(marks && Object.keys(marks).length ? { marks } : {}) };
}

// ---------------------------------------------------------- Marked messages (#117)
// A single answer marked open or done by hand, for the user only: it travels with the read state to every device
// (SeenEntry.marks) and never reaches the bot, unlike the like, which the bot hears as praise. Open answers count as the
// chat's flag (decision of the user, 2026-12-21: one sign, one filter), "Remove flag" sets them done. Per device the
// marking can be switched off, and new answers can start open on their own.

const MARKS_KEY = 'openfolk-message-marks';
const MARKS_AUTO_KEY = 'openfolk-message-marks-auto';

/** Whether this device shows the marks (on unless switched off). */
export const marksOn = () => storage.get(MARKS_KEY) !== 'off';
/** Whether new answers start open on this device (off unless switched on). */
export const marksAutoOn = () => marksOn() && storage.get(MARKS_AUTO_KEY) === 'on';

/** Switches the marks on or off for this device; off hides buttons, marks and their part of the flag. @param {boolean} on */
export function setMarksOn(on) {
    if (on) {
        storage.remove(MARKS_KEY);
        delete document.documentElement.dataset.marks;
    } else {
        storage.set(MARKS_KEY, 'off');
        document.documentElement.dataset.marks = 'off';
    }
    renderChatList();
    renderReadDots();
}

/** @param {boolean} on */
export function setMarksAuto(on) {
    if (on) storage.set(MARKS_AUTO_KEY, 'on');
    else storage.remove(MARKS_AUTO_KEY);
}

/** Whether a message can be marked: a bot's answer or what a person wrote. */
function markable(chatId, e) {
    return !!e.id && (e.role === 'assistant' || entryFrom(chatId, e).startsWith('person:'));
}

/** 'open', 'done' or null. @returns {'open' | 'done' | null} */
function markOf(chatId, eid) {
    const m = (seenOf(chatId).marks || {})[eid];
    return m ? m.state : null;
}

/** The open messages of a chat, oldest first, as [id, mark]; none while the marks are off. */
export function openMarks(chatId) {
    if (!marksOn()) return [];
    return Object.entries(seenOf(chatId).marks || {}).filter(([, m]) => m && m.state === 'open').sort((a, b) => a[1].ts.localeCompare(b[1].ts));
}

/** Marks a message open or done, or takes the mark away (null). @param {'open' | 'done' | null} mark */
function setMark(chatId, e, mark) {
    const { marks: old, marksAt: _marksAt, ...rest } = seenOf(chatId);
    const marks = { ...old };
    if (!mark) delete marks[e.id];
    else if (mark === 'open') marks[e.id] = { state: 'open', ts: e.ts, text: markText(e) };
    else marks[e.id] = { state: 'done', ts: e.ts };
    rememberSeen(chatId, { ...rest, ...(Object.keys(marks).length ? { marks } : {}), updatedAt: new Date().toISOString() });
    renderChatList();
    paintMarks(chatId);
}

/** The excerpt an open mark keeps for the list of open ones. */
function markText(e) {
    return (plain(e.text || '') || (e.attachments || []).map((a) => a.name).join(', ')).slice(0, 200);
}

/** The next state of the button in the time line: none, open, done, and back (with "start open" back to open). */
function nextMark(state) {
    return state === null ? 'open' : state === 'open' ? 'done' : marksAutoOn() ? 'open' : null;
}

/** A new answer that has just come, on a device where answers start open. */
export function autoMarkOpen(chatId, e) {
    if (e && e.text && marksAutoOn() && markable(chatId, e) && markOf(chatId, e.id) === null) setMark(chatId, e, 'open');
}

/** The mark button in a message's time line. */
function markButton(chatId, e) {
    const k = node('button', 'mark-btn');
    k.type = 'button';
    k.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setMark(chatId, entryById(chatId, e.id) || e, nextMark(markOf(chatId, e.id)));
    });
    paintMark(k, markOf(chatId, e.id));
    return k;
}

/** @param {HTMLElement} k @param {'open' | 'done' | null} state */
function paintMark(k, state) {
    k.className = 'mark-btn' + (state ? ' ' + state : '');
    const icon = state === 'done' ? ICONS.check : ICONS.flag;
    k.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>` + (state ? `<span>${t(state === 'open' ? 'marks.open' : 'marks.done')}</span>` : '');
    k.title = t(state === null ? 'marks.markOpen' : state === 'open' ? 'marks.markDone' : nextMark(state) ? 'marks.markOpen' : 'marks.clear');
    k.setAttribute('aria-label', k.title);
    const b = k.closest('.bubble');
    if (b) {
        b.classList.toggle('marked-open', state === 'open');
        b.classList.toggle('marked-done', state === 'done');
    }
}

/** A new bubble shows its mark (a stroke when open, paler when done). @param {HTMLElement} b */
function markBubble(b, chatId, e) {
    const state = e.id ? markOf(chatId, e.id) : null;
    b.classList.toggle('marked-open', state === 'open');
    b.classList.toggle('marked-done', state === 'done');
}

/** Paints the marks of a chat again in every pane showing it, and the head's count. */
function paintMarks(chatId) {
    for (const p of panes) {
        if (p.chatId !== chatId) continue;
        for (const k of /** @type {NodeListOf<HTMLElement>} */ (p.el.messages.querySelectorAll('.bubble[data-eid] .mark-btn'))) {
            const b = /** @type {HTMLElement} */ (k.closest('.bubble'));
            paintMark(k, markOf(chatId, b.dataset.eid || ''));
        }
    }
    renderReadDots();
}

/** The flag with the number of open messages in a pane's head; hidden without one. @param {Pane} p */
function renderMarksChip(p) {
    const k = p.el.chatMarks;
    if (!k) return;
    const n = p.chatId ? openMarks(p.chatId).length : 0;
    k.hidden = !n;
    if (!n) return;
    k.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.flag}</svg><span>${n}</span>`;
    k.title = tn('marks.openCount', n);
    k.setAttribute('aria-label', k.title);
}

/** The list of open messages under the head's flag: a tap jumps there, the last entry sets them all done. @param {Pane} p */
export function openMarksMenu(p, x, y) {
    const chatId = p.chatId;
    if (!chatId) return;
    const m = el.messageMenu;
    m.innerHTML = '';
    for (const [id, mark] of openMarks(chatId)) {
        const k = menuButton('flag', '');
        k.classList.add('mark-item');
        const label = /** @type {HTMLElement} */ (k.lastElementChild);
        label.textContent = '';
        label.append(node('span', 'mark-text', mark.text || t('marks.noText')), timeStamp(mark.ts));
        k.addEventListener('click', (ev) => { ev.stopPropagation(); m.hidden = true; if (p.chatId === chatId) jumpToMessage(p, id); });
        m.appendChild(k);
    }
    const all = menuButton('check', t('marks.allDone'));
    all.addEventListener('click', (ev) => {
        ev.stopPropagation();
        m.hidden = true;
        const { marks, marksAt: _marksAt, ...rest } = seenOf(chatId);
        const next = Object.fromEntries(Object.entries(marks || {}).map(([id, mk]) => [id, mk.state === 'open' ? { state: 'done', ts: mk.ts } : mk]));
        rememberSeen(chatId, { ...rest, ...(Object.keys(next).length ? { marks: next } : {}), updatedAt: new Date().toISOString() });
        renderChatList();
        paintMarks(chatId);
    });
    m.appendChild(all);
    m.hidden = false;
    fx.openSince = Date.now();
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(x - r.width, window.innerWidth - r.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
}

/** The button at the end of the chat list (wish of the user, 2026-12-05): every own chat with something unread is read. */
export function markAllRead(chatIds) {
    for (const id of chatIds) if (isUnread(id)) markSeen(id);
    listTap.active = false;
    renderChatList();
    renderReadDots();
}

function moreButton() {
    const k = node('button', 'more', '⋯');
    k.type = 'button';
    k.title = t('message.moreTitle');
    k.setAttribute('aria-label', t('message.moreLabel'));
    return k;
}

// ---------------------------------------------------------- Likes
// In a chat with a person, each side can like what the other wrote; both see the thumb at the message. In a bot's
// chat the user can like an answer; the bot hears of it with the next message (not in groups: that may go to another).

/** Whether the message menu offers a like for this entry. */
function likeable(chatId, e, from) {
    return isPerson(chatId) ? from.startsWith('person:') : e.role === 'assistant' && !isGroup(chatId);
}

/** Who wrote the entry, as the like and the menu name it. */
function entryFrom(chatId, e) {
    return e.role === 'user' ? (e.from || 'me') : (e.botId || botIdOf(chatId));
}

/** Likes the message or takes the like back; a bot's like goes to its machine, which tells the bot with the next message. */
function toggleLike(chatId, e) {
    const liked = !!e.like && e.like.on;
    const b = isPerson(chatId) ? null : bot(chatId);
    send({ type: 'like', chatId, entryId: e.id, on: !liked }, (b && machineOfChat(chatId)) || undefined);
}

// a thumb up (wish of the user, 2026-12-05; a heart until then), Lucide's shape
const LIKE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>';

/** Deletes the user's own message for good, after asking; the "deleted" of the backend takes it off the page. */
async function deleteMessage(chatId, entryId) {
    const person = isPerson(chatId);
    if (!(await confirmDialog(t(person ? 'message.deletePerson' : 'message.deleteBot')))) return;
    const machine = person || isGroup(chatId) ? null : machineOfChat(chatId);
    send({ type: 'message_delete', chatId, entryId }, machine || undefined);
}

/** Copies a message's text and says so. */
function copyText(text) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast(t('message.linkCopied')), () => undefined);
}

/** "Copy" in the time line next to read aloud (wish of the user, 2026-12-05), also kept in the message menu. */
function copyButton(e) {
    const k = node('button', 'copy-btn');
    k.type = 'button';
    k.title = t('message.copy');
    k.setAttribute('aria-label', k.title);
    k.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.copy}</svg>`;
    k.addEventListener('click', (ev) => { ev.stopPropagation(); copyText(e.text || ''); });
    return k;
}

/** The like button in the time line, next to read aloud: always visible, filled once liked. */
function likeButton(e, chatId) {
    const k = node('button', 'like-btn');
    k.type = 'button';
    k.innerHTML = LIKE_SVG;
    k.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const cur = entryById(chatId, e.id) || e;
        toggleLike(chatId, cur);
    });
    paintLikeButton(k, !!e.like && e.like.on, chatId);
    return k;
}

/** The title says what a like does (wish of the user, 2026-12-27), for a bot and a person each; the label names the action. */
function paintLikeButton(k, on, chatId) {
    k.classList.toggle('on', on);
    const name = (isPerson(chatId) ? person(chatId).name : bot(chatId)?.name) || '';
    if (isPerson(chatId)) k.title = on ? t('message.likedByMe') : t('message.likePersonTip', { name });
    else k.title = t(on ? 'message.likedBot' : 'message.likeBotTip', { name });
    k.setAttribute('aria-label', t(on ? 'message.unlike' : 'message.like'));
    k.setAttribute('aria-pressed', String(on));
}

/** Puts the thumb at a liked message's bubble, or takes it away. */
function showLike(bubble, e, chatId) {
    const old = bubble.querySelector('.like-mark');
    if (old) old.remove();
    const on = !isGroup(chatId) && !!e.like && e.like.on;
    bubble.classList.toggle('liked', on);
    // With the like button in the time line the button shows it; the mark stays for likes of others on own messages
    const btn = bubble.querySelector('.like-btn');
    if (btn) {
        paintLikeButton(btn, on, chatId);
        bubble.classList.remove('liked');
        return;
    }
    if (!on) return;
    const s = node('span', 'like-mark');
    s.title = !isPerson(chatId) ? t('message.likedBot', { name: (bot(chatId) || {}).name || '' })
        : e.role === 'user' && (!e.from || e.from === 'me') ? t('message.likedBy', { name: person(chatId).name }) : t('message.likedByMe');
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', s.title);
    s.innerHTML = LIKE_SVG;
    bubble.appendChild(s);
}

/** The backend's "liked": this account or the other person liked a message, or took the like back. */
export function setLike(chatId, id, on) {
    const e = (state.history[chatId] || []).find((x) => x.id === id);
    if (!e) return;
    e.like = { ...e.like, on };
    const p = paneFor(chatId);
    const b = p && p.el.messages.querySelector(`.bubble[data-eid="${CSS.escape(id)}"]`);
    if (!b) return;
    showLike(b, e, chatId);
    scroll(p);
}

// ---------------------------------------------------------- Pinned messages
// The "⋯" button on a message (or a right click) opens its menu: pin/unpin, read aloud, copy.
// The bar below the header shows a pinned message; a tap jumps there, with several in turn (fxIndex of the pane).
const fx = { openSince: 0 };

function entryById(chatId, eid) {
    return (state.history[chatId] || []).find((x) => x.id === eid);
}

function pinnedOf(chatId) {
    return (state.pinned && state.pinned[chatId]) || [];
}

/** @param {Pane} p */
export function renderPinned(p) {
    if (!p) return;
    const list = p.chatId ? pinnedOf(p.chatId) : [];
    p.el.pinnedBar.hidden = list.length === 0;
    p.el.pinnedBar.classList.remove('open');
    if (!list.length) return;
    if (p.fxIndex >= list.length) p.fxIndex = 0;
    const pin = list[p.fxIndex];
    p.el.fxText.innerHTML = '';
    const who = isGroup(p.chatId) || pin.from !== 'me' ? `${senderName(pin.from)}: ` : '';
    p.el.fxText.append(node('span', 'fx-content', '📌 ' + who + (plain(pin.text) || t('message.noText'))));
    if (list.length > 1) p.el.fxText.append(node('span', 'fx-count', `${p.fxIndex + 1}/${list.length}`));
}

/** @param {Pane} p */
export function tapPinned(p) {
    const list = pinnedOf(p.chatId);
    const pin = list[p.fxIndex];
    if (!pin) return;
    const bubble = /** @type {HTMLElement | null} */ (p.el.messages.querySelector(`.bubble[data-eid="${CSS.escape(pin.id)}"]`));
    if (bubble) {
        p.follow = false;
        bubble.scrollIntoView({ block: 'center', behavior: 'smooth' });
        bubble.classList.remove('highlighted');
        void bubble.offsetWidth;
        bubble.classList.add('highlighted');
        p.el.toBottom.hidden = false;
        // the next tap shows the next pinned message
        if (list.length > 1) { p.fxIndex = (p.fxIndex + 1) % list.length; renderPinned(p); }
    } else {
        // not in the loaded history: expand the text in the bar
        p.el.pinnedBar.classList.toggle('open');
    }
}

/** ✕ in the bar: unpin the message shown there. @param {Pane} p */
export function unpinShown(p) {
    const pin = pinnedOf(p.chatId)[p.fxIndex];
    if (pin) sendPin(p.chatId, pin, false);
}

function sendPin(chatId, entry, on) {
    const list = pinnedOf(chatId).filter((x) => x.id !== entry.id);
    state.pinned[chatId] = on ? [entry, ...list].slice(0, 3) : list;
    const p = paneFor(chatId);
    if (p && on) p.fxIndex = 0;
    renderPinned(p);
    send({ type: 'pin', chatId, entry, on });
}

// ---------------------------------------------------------- Replies (quote)
function quoteText(e) {
    return (plain(e.text) || (e.attachments || []).map((a) => a.name).join(', ') || t('message.noText')).slice(0, 300);
}

/** Who a quote is from, for a forward with the word "Forwarded" in front. */
function quoteHead(q) {
    return q.forwarded ? t('forward.from', { name: senderName(q.from) }) : senderName(q.from);
}

/**
 * The text of a quote: a forward is a whole message and shows rendered like one, not with its Markdown marks (bug
 * report of the user, 2026-12-20); a reply's quote is a short plain line already.
 */
function quoteBody(span, q) {
    if (q.forwarded) span.innerHTML = mdCached(q.text);
    else span.textContent = q.text;
    span.classList.toggle('quote-md', Boolean(q.forwarded));
}

/** Set the quote above the input field of a pane (or remove it with null); it goes out with the next message. */
export function setReply(p, q) {
    p.replyTo = q;
    p.el.replyBar.hidden = !q;
    p.el.replyBar.classList.toggle('forwarded', Boolean(q && q.forwarded));
    p.el.replyBar.classList.remove('open');
    // Above the input too, a tap shows the whole forwarded text before it goes out
    /** @type {HTMLElement} */ (p.el.replyBar.querySelector('.quote')).onclick = q && q.forwarded ? () => p.el.replyBar.classList.toggle('open') : null;
    // a forward goes without words of its own: the send button shows instead of the microphone
    composerButtons(p);
    if (!q) return;
    p.el.rbWho.textContent = quoteHead(q);
    quoteBody(p.el.rbText, q);
    p.el.text.focus();
}

/**
 * The way from a job or its result to the other chat: only this button leaves the chat, as a tap on the head or the
 * quote opened it by accident (wish of the user, 2026-12-27).
 * @param {string} title @param {() => void} open
 */
function otherChatButton(title, open) {
    const go = node('button', 'open-other-chat', t('chat.openOther'));
    go.type = 'button';
    go.title = title;
    go.addEventListener('click', (ev) => { ev.stopPropagation(); open(); });
    return go;
}

/** @param {Pane} p @param {any} q @param {boolean} [elsewhere] the quoted message is in another chat: a tap does nothing */
function quoteNode(p, q, elsewhere) {
    const k = node('div', 'quote' + (q.forwarded ? ' forwarded' : '') + (elsewhere ? ' elsewhere' : ''));
    const body = node('span');
    quoteBody(body, q);
    if (q.id && !q.originChat) k.dataset.quotes = q.id;
    k.append(node('strong', '', quoteHead(q)), body);
    if (q.forwarded && q.origin) {
        // The line naming the origin leads to that chat at the message, while the chat is still there
        const there = Boolean(q.originChat && allChats().includes(q.originChat));
        const origin = node(there ? 'button' : 'small', there ? 'quote-origin' : '', t('forward.origin', { chat: q.origin }));
        if (there) {
            /** @type {HTMLButtonElement} */ (origin).type = 'button';
            origin.title = t('forward.openOrigin');
            origin.addEventListener('click', (ev) => { ev.stopPropagation(); openChat(q.originChat, q.id); });
        }
        k.append(origin);
    }
    if (elsewhere) return k;
    k.addEventListener('click', (ev) => {
        ev.stopPropagation();
        // A forward opens to its full text and closes again; the text stays selectable while open
        if (q.forwarded) {
            if (window.getSelection().toString()) return;
            k.classList.toggle('open');
            k.setAttribute('aria-expanded', String(k.classList.contains('open')));
            return;
        }
        // jumps to the quoted message if it is in the loaded history
        p.jumpTo = q.id;
        jumpToEntry(p);
    });
    return k;
}

// ---------------------------------------------------------- Forwarding
// "Forward" in a message's menu: a page with the chats to pick from; the chosen one opens with the message above its
// input field, where the user adds words of their own (or none) and sends it.

/** As FORWARD_TEXT_MAX in shared/protocol.ts: the backend keeps no more of a forwarded text. */
const FORWARD_TEXT_MAX = 20000;

/** The message waiting for its target while the page is open. */
let forwarding = null;

/** A chat's name as the list shows it: a conversation with its bot in front. */
function chatName(id) {
    if (isGroup(id)) return (group(id) || {}).name || id;
    if (isPerson(id)) return (person(id) || {}).name || id;
    const b = bot(id);
    if (!b) return id;
    return isConversation(id) ? `${b.name} · ${conversationTitle(id)}` : b.name;
}

function openForward(chatId, e, from) {
    const text = (e.text || (e.attachments || []).map((a) => a.name).join(', ') || t('message.noText')).slice(0, FORWARD_TEXT_MAX);
    forwarding = { id: e.id, from, text, forwarded: true, origin: chatName(chatId), originChat: chatId };
    el.forwardSub.textContent = plain(text).slice(0, 120);
    el.forwardSearch.value = '';
    renderForwardList();
    el.forward.hidden = false;
    // on the phone the keyboard would cover half of the list; there the list comes first
    if (window.innerWidth > 760) el.forwardSearch.focus();
}

/**
 * Second opinion on a bot's answer: the page with the models to pick from (the other engines first). The pick sends
 * the job; the bot's machine opens a conversation on that model, which reviews the answer reading only, and its result
 * comes back into this chat.
 */
function openSecondOpinion(chatId, e) {
    const groups = secondOpinionModels(chatId);
    el.secondOpinionSub.textContent = plain(e.text).slice(0, 120);
    el.secondOpinionList.replaceChildren(...groups.flatMap((g) => [
        node('div', 'model-group-title', g.title),
        ...g.models.map((m) => {
            const k = node('button', 'forward-target');
            k.type = 'button';
            k.append(node('span', '', m.fullName && m.fullName !== m.text ? `${m.text} · ${m.fullName}` : m.text));
            k.addEventListener('click', (ev) => {
                ev.stopPropagation();
                el.secondOpinion.hidden = true;
                const b = bot(botIdOf(chatId));
                send({ type: 'second_opinion', chatId, entryId: e.id, model: m.value }, (b && machineOfChat(chatId)) || undefined);
                toast(t('secondOpinion.started', { model: m.text }));
            });
            return k;
        }),
    ]));
    if (!groups.length) el.secondOpinionList.append(node('p', 'hint', t('secondOpinion.none')));
    el.secondOpinion.hidden = false;
}

/** The chats to forward to, newest first, filtered by the search field; the chat the message is in is left out. */
export function renderForwardList() {
    if (!forwarding) return;
    const word = el.forwardSearch.value.trim().toLowerCase();
    const ids = allChats()
        .filter((id) => id !== forwarding.originChat && (!word || chatName(id).toLowerCase().includes(word)))
        .map((id, i) => ({ id, i, ts: state.lastTs[id] || '' }))
        .sort((x, y) => y.ts.localeCompare(x.ts) || x.i - y.i);
    el.forwardList.replaceChildren(...ids.map(({ id }) => {
        const k = node('button', 'forward-target');
        k.type = 'button';
        const av = node('div', 'avatar' + (isGroup(id) ? ' group' : isPerson(id) ? ' person' : ''));
        fillAvatar(av, group(id) || bot(id) || person(id), isConversation(id) ? botIdOf(id) : id);
        k.append(av, node('span', '', chatName(id)));
        k.addEventListener('click', (ev) => { ev.stopPropagation(); forwardTo(id); });
        return k;
    }));
    if (!ids.length) el.forwardList.append(node('p', 'hint', t('forward.none')));
}

/** Opens the chosen chat with the forwarded message above its input field. */
function forwardTo(id) {
    const q = forwarding;
    forwarding = null;
    el.forward.hidden = true;
    if (!q) return;
    openChat(id);
    const p = paneFor(id);
    if (!p) return;
    // Another person sees neither the names of the user's chats nor can open them
    setReply(p, isPerson(id) ? { id: q.id, from: q.from, text: q.text, forwarded: true } : q);
}

// ---------------------------------------------------------- Terms for chats with people
// Apple wants users of an app with content from other people to agree to terms that tolerate no objectionable content
// or abuse (guideline 1.2). The store apps ask once per device, before the first message to a person; the browser and
// the desktop apps, which reach their own relay, do not.

const TERMS_KEY = 'openfolk-terms-accepted';

/** Whether a message to this chat has to wait for the terms: one to a person, in a store app, before they were accepted. */
export const termsNeeded = (chatId) => isNative && isPerson(chatId) && !readSetting(TERMS_KEY);

/** Whether a message may go to this chat, asking for the terms first where they are needed. */
export async function termsAccepted(chatId) {
    if (!termsNeeded(chatId)) return true;
    const yes = await confirmDialog(t('terms.ask'), {
        ok: t('terms.accept'),
        link: { href: `https://openfolk.app/${i18n.language === 'de' ? 'de' : 'en'}/terms`, text: t('terms.link') },
    });
    if (yes) writeSetting(TERMS_KEY, new Date().toISOString());
    return yes;
}

// ---------------------------------------------------------- Reporting
// "Report" in the menu of a bot's answer or a person's message (the app stores' rules for AI content and content of
// other people): the backend quotes the stored message into the person chat with each admin of the relay, who gets a
// push and can answer there. Without an admin (a relay of one's own) it goes to the publisher of the app, the OpenFolk
// team, through the push service of openfolk.app; the mail to the support address is the second way in both cases.

/** The message being reported while the page is open. */
let reporting = null;

/** The admins a report reaches: the people this account can chat with, except itself and those it blocked. */
function reportAdmins() {
    const me = state.account ? state.account.id : 'main';
    return state.people.filter((x) => x.admin && x.id !== me && !isBlocked('p:' + x.id));
}

function openReport(chatId, e, from) {
    const text = e.text || (e.attachments || []).map((a) => a.name).join(', ') || t('message.noText');
    reporting = { chatId, id: e.id, from, text };
    el.reportQuote.textContent = plain(text).slice(0, 600);
    el.reportReason.value = 'offensive';
    el.reportNote.value = '';
    el.reportError.hidden = true;
    el.reportSend.disabled = false;
    const admins = reportAdmins();
    el.reportTo.textContent = admins.length
        ? t('report.toAdmins', { names: admins.map((x) => x.name).join(', '), mail: SUPPORT_MAIL })
        : t('report.toSupport', { mail: SUPPORT_MAIL });
    el.report.hidden = false;
}

/** The mail to the support address with what the page holds; made on the tap, so it has the reason and note chosen. */
function reportMailHref() {
    const r = reporting;
    if (!r) return `mailto:${SUPPORT_MAIL}`;
    const model = !isGroup(r.chatId) && !isPerson(r.chatId) ? modelOf(r.chatId) : '';
    const body = [
        t('report.mailReason', { reason: t(`report.reason.${el.reportReason.value}`) }),
        t('report.mailFrom', { name: senderName(r.from), chat: chatName(r.chatId) }),
        ...(model ? [t('report.mailModel', { model })] : []),
        '', el.reportNote.value.trim(), '', '> ' + plain(r.text).slice(0, 1500).replace(/\n/g, '\n> '),
    ].join('\n');
    return `mailto:${SUPPORT_MAIL}?subject=${encodeURIComponent(t('report.mailSubject'))}&body=${encodeURIComponent(body)}`;
}

export function setupReport() {
    el.reportMail.addEventListener('click', () => { el.reportMail.href = reportMailHref(); });
    el.reportForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        if (!reporting) return;
        el.reportError.hidden = true;
        el.reportSend.disabled = true;
        const note = el.reportNote.value.trim();
        send({ type: 'report', chatId: reporting.chatId, entryId: reporting.id, reason: /** @type {any} */ (el.reportReason.value), ...(note ? { note } : {}) });
    });
}

/** The backend's answer: the report is in the chats with these admins. */
export function reportSent(f) {
    if (!reporting || reporting.id !== f.entryId) return;
    reporting = null;
    el.report.hidden = true;
    const names = (f.admins || []).map((id) => (person('p:' + id) || {}).name || id).join(', ');
    toast(names ? t('report.sent', { names }) : t('report.sentPublisher'));
}

export function reportFailed(message) {
    if (el.report.hidden) return false;
    el.reportSend.disabled = false;
    el.reportError.textContent = message;
    el.reportError.hidden = false;
    return true;
}

/** Asks the bot's machine what rewinding the files to before this message would change (dryRun) or rewinds them. */
function askRewind(chatId, entryId, real) {
    send({ type: 'rewind_files', chatId, entryId, dryRun: !real }, machineOfChat(chatId) || undefined);
}

/** The machine's answer to rewind_files: the preview asks first, the real run reports. */
export async function receiveRewindResult(f) {
    const r = f.result || {};
    if (!f.dryRun) {
        if (r.canRewind) toast(t('rewind.done', { n: (r.files || []).length }));
        else alertDialog(r.error || t('rewind.failed'));
        return;
    }
    if (!r.canRewind) return alertDialog(r.error || t('rewind.nothing'));
    const files = r.files || [];
    if (!files.length) return alertDialog(t('rewind.noChanges'));
    const shown = files.slice(0, 8).map((x) => `• ${x}`).join('\n') + (files.length > 8 ? `\n${t('rewind.more', { n: files.length - 8 })}` : '');
    const ok = await confirmDialog(`${t('rewind.ask', { n: files.length, plus: r.insertions || 0, minus: r.deletions || 0 })}\n\n${shown}\n\n${t('rewind.hint')}`, { ok: t('rewind.ok') });
    if (ok) askRewind(f.chatId, f.entryId, true);
}

/** @param {Pane} p */
function openMessageMenu(p, bubble, x, y, link = '') {
    const chatId = p.chatId;
    const e = entryById(chatId, bubble.dataset.eid);
    if (!e) return;
    const pinned = pinnedOf(chatId).some((x) => x.id === e.id);
    const m = el.messageMenu;
    m.innerHTML = '';
    const item = (icon, text, action) => {
        const k = menuButton(icon, text);
        k.addEventListener('click', (ev) => { ev.stopPropagation(); m.hidden = true; action(); });
        m.appendChild(k);
    };
    const from = entryFrom(chatId, e);
    // The pane may show another chat by the time the entry is chosen
    item('reply', t('message.reply'), () => { if (p.chatId === chatId) setReply(p, { id: e.id, from, text: quoteText(e) }); });
    // Liking: a button in the time line (likeButton) and here as well (wish of the user, 2026-12-05)
    if (e.id && likeable(chatId, e, from)) {
        const liked = !!e.like && e.like.on;
        item(liked ? 'unlike' : 'like', t(liked ? 'message.unlike' : 'message.like'), () => toggleLike(chatId, entryById(chatId, e.id) || e));
    }
    item(pinned ? 'unpin' : 'pin', pinned ? t('message.unpin') : t('message.pin'), () => sendPin(chatId, {
        id: e.id, text: e.text || (e.attachments || []).map((a) => a.name).join(', '), ts: e.ts, from,
    }, !pinned));
    if (e.text) item(isReading(e.id) ? 'stop' : 'speaker', isReading(e.id) ? t('message.stopReading') : t('message.readAloud'), () => readAloud(e, chatId));
    if (e.text) item('copy', t('message.copy'), () => copyText(e.text));
    // The links of the message: the system's long press on a link is off (chat.css), copying them goes from here
    const links = [...new Set([...bubble.querySelectorAll(MESSAGE_LINKS)].map((x) => /** @type {HTMLAnchorElement} */ (x).href).filter((h) => /^https?:/.test(h)))];
    const copyLinks = (list) => { if (navigator.clipboard) navigator.clipboard.writeText(list.join('\n')).then(() => toast(t('message.linkCopied')), () => undefined); };
    // a right click on a link: that one first (#119), all of them below when there are more
    if (link) item('link', t('message.copyLink'), () => copyLinks([link]));
    if (links.length && !(link && links.length === 1)) item('link', t(links.length > 1 ? 'message.copyLinks' : 'message.copyLink'), () => copyLinks(links));
    item('forward', t('message.forward'), () => openForward(chatId, e, from));
    // marked open or done, for the user only (#117)
    if (marksOn() && markable(chatId, e)) {
        const mark = markOf(chatId, e.id);
        // one step at a time, as the button in the time line goes: open, done, back
        if (mark === 'open') item('check', t('marks.markDone'), () => setMark(chatId, e, 'done'));
        else item('flag', t('marks.markOpen'), () => setMark(chatId, e, 'open'));
        if (mark === 'done' && !marksAutoOn()) item('close', t('marks.clear'), () => setMark(chatId, e, null));
    }
    // the chat unread again from here: it moves up in the list and keeps its dot until it is read
    if (!isUnread(chatId)) item('unread', t('list.markUnread'), () => toggleUnread(chatId));
    // A bot's answer in its chat or a conversation (not in a team chat, not a second opinion itself)
    const reviewed = isConversation(chatId) && ((bot(botIdOf(chatId)) || {}).conversations || []).some((c) => `${botIdOf(chatId)}~${c.id}` === chatId && c.review);
    if (e.role === 'assistant' && e.text && !isGroup(chatId) && !isPerson(chatId) && !reviewed) item('opinion', t('message.secondOpinion'), () => openSecondOpinion(chatId, e));
    // What others wrote: a bot's answer, a person's message; not the user's own
    if (e.role === 'assistant' || from.startsWith('person:')) item('flag', t('message.report'), () => openReport(chatId, e, from));
    // The user's own message in a Claude bot's chat: the files its edit tools changed since, back (rewind_files)
    if (e.id && e.role === 'user' && from === 'me' && !isGroup(chatId) && !isPerson(chatId) && engineOfModel(modelOf(chatId)) === 'claude') {
        item('rewind', t('rewind.menu'), () => askRewind(chatId, e.id, false));
    }
    if (e.id && e.role === 'user' && from === 'me' && !e.ask) item('delete', t('message.delete'), () => void deleteMessage(chatId, e.id));
    m.hidden = false;
    fx.openSince = Date.now();
    // at the finger or mouse pointer, but inside the window
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
    bubble.classList.remove('highlighted');
    void bubble.offsetWidth;
    bubble.classList.add('highlighted');
}

/** The links in what a message says, a bot's answer or the user's own text. */
const MESSAGE_LINKS = ':is(.content, .text, .transcript) a[href]';

/** Message menu for all panes, delegated on their container (panes come and go). */
export function setupMessageMenu() {
    const bubbleOf = (ev) => ev.target.closest && ev.target.closest('.messages .bubble[data-eid]');
    // A long press on the phone stays with text selection (select and copy sentences); the menu opens there via
    // the "⋯" button on the message. A right click with the mouse opens it directly.
    let pointer = 'mouse';
    el.panes.addEventListener('pointerdown', (ev) => { pointer = ev.pointerType; }, true);
    el.panes.addEventListener('contextmenu', (ev) => {
        const b = bubbleOf(ev);
        const p = paneOf(ev);
        if (!b || !p || pointer === 'touch' || window.getSelection().toString()) return;
        ev.preventDefault();
        const a = /** @type {HTMLAnchorElement | null} */ (/** @type {HTMLElement} */ (ev.target).closest(MESSAGE_LINKS));
        openMessageMenu(p, b, ev.clientX, ev.clientY, a && /^https?:/.test(a.href) ? a.href : '');
    });
    el.panes.addEventListener('click', (ev) => {
        const k = closest(ev, '.messages .more');
        const b = k && bubbleOf(ev);
        const p = paneOf(ev);
        if (!b || !p) return;
        ev.stopPropagation();
        const r = k.getBoundingClientRect();
        openMessageMenu(p, b, r.left - 150, r.bottom + 4);
    });
    // The click that opened the menu must not close it right away
    document.addEventListener('click', (ev) => {
        if (!el.messageMenu.contains(/** @type {Node} */ (ev.target)) && Date.now() - (fx.openSince || 0) > 600) el.messageMenu.hidden = true;
    });
}

// Ticks as in a messenger: one = stored on the machine, two blue = a bot started on it.
// Messages from before the ticks count as read.
const TICKS_SINCE = '2026-10-07T10:30:00Z';

export function isRead(e) {
    return Boolean(e.readAt) || e.ts < TICKS_SINCE;
}

function ticks(read) {
    const s = node('span', 'read-ticks' + (read ? ' read' : ''));
    s.title = read ? t('message.read') : t('message.sent');
    s.innerHTML = '<svg viewBox="0 0 18 11" aria-hidden="true"><path d="M1 6l3.5 3.5L11 2"/><path class="second" d="M7 9.5L14.5 2"/></svg>';
    return s;
}

/** Own message to another relay that is not there yet (HistoryEntry.delivery): a small clock, or that it was given up. */
function deliveryMark(state) {
    const failed = state === 'failed';
    const d = node('span', 'delivery' + (failed ? ' failed' : ''), failed ? t('contacts.failed') : '');
    d.dataset.el = 'delivery';
    d.dataset.state = state;
    d.title = t(failed ? 'contacts.failedTitle' : 'contacts.pendingTitle');
    if (!failed) d.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    return d;
}

/** The backend says what became of a message to another relay: arrived, or given up after a week. */
export function setDelivery(chatId, id, state_) {
    const e = (state.history[chatId] || []).find((x) => x.id === id);
    if (e && state_ === 'failed') e.delivery = 'failed';
    else if (e) delete e.delivery;
    const p = paneFor(chatId);
    const mark = p && p.el.messages.querySelector(`.bubble[data-id="${CSS.escape(id)}"] [data-el=delivery]`);
    if (mark) mark.replaceWith(state_ === 'failed' ? deliveryMark('failed') : ticks(Boolean(e && isRead(e))));
}

export function setRead(chatId, id, ts) {
    const e = (state.history[chatId] || []).find((x) => x.id === id);
    if (e) {
        e.readAt = ts;
        // read over there means it arrived
        delete e.delivery;
    }
    const p = paneFor(chatId);
    if (!p) return;
    const b = p.el.messages.querySelector(`.bubble[data-id="${CSS.escape(id)}"] :is(.read-ticks, [data-el=delivery])`);
    if (b) b.replaceWith(ticks(true));
    renderQueue(p);
}

/** A voice message's text, turned into text after it was shown (person chats): in place of "(not transcribed)". */
export function setTranscript(chatId, id, text) {
    const e = (state.history[chatId] || []).find((x) => x.id === id);
    if (e) e.text = text;
    const p = paneFor(chatId);
    const shown = p && p.el.messages.querySelector(`.bubble[data-eid="${CSS.escape(id)}"] .transcript`);
    if (shown) shown.textContent = text;
    renderChatList();
}

/** '1' while the user keeps the base load tables open (baseParts). */
const BASE_TABLE_KEY = 'openfolk.baseTableOpen';

/**
 * Under "New session: … loaded": what went in as a small table in tokens, each with its share of the context window in
 * brackets (wish of the user, 2026-12-15). The engines count only the whole, so the parts are estimated from their
 * characters; what is left of the whole is the engine's own prompt and tools with the first message, and the sum is
 * the measured total.
 * @param {{ parts: Record<string, number>, servers: string[] }} of
 * @param {number} total tokens of the first request
 * @param {number} [max] the context window
 * @param {{ fiveHour?: number, sevenDay?: number }} [plan] share of the plan's windows per token
 */
function baseParts(of, total, max, plan) {
    const n = (x) => x.toLocaleString(locale());
    const box = node('div', 'event-base-parts');
    // the biggest part on top, like the breakdown in Setup › Usage (wish of the user, 2026-12-15)
    const rows = baseTokens(of.parts, total).map((r) => ({ label: t(r.part === 'engine' ? 'chat.baseEngine' : `usage.basePart.${r.part}`), tokens: r.tokens }));
    if (rows.some((r) => r.label !== t('chat.baseEngine'))) {
        // on a plan: the share of the 5-hour and the weekly window in columns of their own, else of the context window
        // in brackets (wishes of the user, 2026-12-15)
        const windows = plan ? /** @type {const} */ (['fiveHour', 'sevenDay']).filter((k) => typeof plan[k] === 'number') : [];
        // a new session is often a few hundredths of a week: two significant digits there, not a rounded 0
        const small = (v) => (v > 0 && v < 0.1 ? v.toLocaleString(locale(), { maximumSignificantDigits: 2 }) : pctText(v));
        const quota = (x, k) => node('td', 'num', `${small(x * /** @type {number} */ (plan?.[k]) * 100)} %`);
        const cells = (x) => windows.length
            ? [node('td', 'num', n(x)), ...windows.map((k) => quota(x, k))]
            : [node('td', 'num', n(x) + (max ? ` (${pctText((x / max) * 100)} %)` : ''))];
        const table = node('table', 'event-base-table');
        const head = node('tr');
        head.append(node('th', '', t('chat.basePartsHead')), node('th', 'num', windows.length || !max ? 'Tokens' : t('chat.baseTokensShare')),
            ...windows.map((k) => node('th', 'num', t(k === 'fiveHour' ? 'chat.baseFiveHour' : 'chat.baseWeek'))));
        const body = node('tbody');
        for (const r of rows) {
            const tr = node('tr');
            tr.append(node('td', '', r.label), ...cells(r.tokens));
            body.append(tr);
        }
        const sum = node('tr');
        sum.append(node('td', '', t('chat.baseSum')), ...cells(total));
        const thead = node('thead');
        thead.append(head);
        const tfoot = node('tfoot');
        tfoot.append(sum);
        table.append(thead, body, tfoot);
        // folded to its biggest part; open or closed as the user last left it, for every such table (wish of the user,
        // 2026-12-17)
        const details = node('details', 'event-base-details');
        details.open = readSetting(BASE_TABLE_KEY) === '1';
        details.append(node('summary', '', t('chat.baseTeaser', { part: rows[0].label, tokens: n(rows[0].tokens) })), table,
            node('p', '', t(windows.length ? 'chat.baseEstimatePlan' : 'chat.baseEstimate')));
        details.addEventListener('toggle', () => {
            if ((readSetting(BASE_TABLE_KEY) === '1') === details.open) return;
            writeSetting(BASE_TABLE_KEY, details.open ? '1' : '');
            for (const d of document.querySelectorAll('.event-base-details')) if (d !== details) /** @type {HTMLDetailsElement} */ (d).open = details.open;
        });
        box.append(details);
    } else box.append(node('p', '', t('chat.baseEngine')));
    // no MCP servers here: the engine loads their tools mostly by name only, the rest on demand (decision of the user,
    // 2026-12-15); Setup › Usage still names them
    return box;
}
