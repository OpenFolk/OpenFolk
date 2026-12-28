/* OpenFolk web app: queue, running answers, approvals and questions, sending and attachments. */
import { readSetting, t, tn, writeSetting } from './i18n.js';
import { el, md, node, state, closest, toast } from './core.js';
import { codeBlocks } from './code-blocks.js';
import { keepsChecklist } from './checklist.js';
import { fileLinks } from './file-links.js';
import { browserAllowed, showBrowserOf } from './browser-view.js';
import { activePane, paneFor, paneOf, panes } from './panes.js';
import { bot, botIdOf, clockTime, colorOf, timeStamp, conversationTitle, duration, fileSize, fillAvatar, isGroup, isPerson, isRemotePerson, openApprovals, pictureUrl, send, senderName, showImageLarge, upper, machineOfChat } from './e2e.js';
import { setLast } from './connection.js';
import { chatStatus, renderChatList } from './list.js';
import { machineToWake, openChat } from './chat.js';
import { isRead, renderEntry, scroll, setReply, termsAccepted, termsNeeded } from './chat-features.js';

/** @typedef {import('./panes.js').Pane} Pane */
import { composerState, requestNext, requestProblem } from './contacts.js';
import { canRecord, dictates, dictationOn, finishDictation, imageRequested, rec, renderUploads, startRecording, voiceBlocked } from './voice.js';
import { dropExpected } from './read-aloud.js';
import { sendTracked } from './outbox.js';
import { answerApproval, answeredCard } from './answers.js';
import { notePauseHint, pauseHintNeeded, pauseHintShown, pauseHintTip, showPauseHint } from './pause-hint.js';
import { markAccent } from './bot-accent.js';
import { INLINE_IMAGE_MAX, cachedUrl, fileUrl, isHtml, isMarkdown, isPdf, isVideo, loadWhenVisible, showDocument, showVideo } from './media.js';
import { currentTab } from './extension.js';
import { applyAccountCard } from './accounts.js';
import { cronText } from './editors.js';

// ---------------------------------------------------------- Queue
// Own messages that arrive while the bot is still working are not in the history, but collapsed above the
// input field. They move into the history as soon as the bot starts on them (read) or nothing runs any more
// (e.g. after stopping, then with a grey tick). Open or not is per pane (`queueOpen`).

function ownUnread(e) {
    return e.role === 'user' && (!e.from || e.from === 'me') && !isRead(e) && !e.movedTo && !e.discardedAt;
}

/** The queue runs in order: if the bot has already read a later own message, this one no longer waits, even if it was
 *  never marked as read or discarded (stopped before the mark, restart of the backend). */
function overtaken(e, chatId) {
    return (state.history[chatId] || []).some((x) => x.ts > e.ts && x.role === 'user' && (!x.from || x.from === 'me') && x.readAt && !x.deletedAt);
}

export function isQueued(e, chatId) {
    if (!ownUnread(e) || overtaken(e, chatId)) return false;
    const { state: s, turn } = chatStatus(chatId);
    return s === 'thinking' || (s === 'waiting' && turn !== false) || Object.keys(state.live[chatId] || {}).length > 0;
}

/** Position in the history: a message stands where the bot read it, not where it was sent. */
export function displayTime(e) {
    return e.role === 'user' && e.readAt ? e.readAt : e.ts;
}

/**
 * The jobs this chat gave other bots and waits for (message_bot): who works on it since when, a tap opens that chat,
 * and the user can stop waiting or cancel the job. Their results come into the chat by themselves. @param {Pane} p
 */
export function renderJobs(p) {
    if (!p) return;
    const jobs = Object.entries(state.jobs).flatMap(([machine, list]) => list.map((j) => ({ ...j, machine }))).filter((j) => j.from.chatId === p.chatId);
    p.el.jobs.hidden = jobs.length === 0;
    if (jobs.length < 2) p.jobsOpen = false;
    const rows = jobs.map((j) => {
        const target = bot(j.to.botId);
        const name = (target ? target.name : j.to.botId) + (j.to.chatId !== j.to.botId ? ` · ${conversationTitle(j.to.chatId)}` : '');
        const row = node('div', 'job');
        row.dataset.job = j.id;
        const open = node('button', 'job-text', '⏳ ' + (j.state === 'queued' ? t('jobs.queued', { bot: name, machine: upper(j.to.machine), time: clockTime(j.ts) }) : t('jobs.waiting', { bot: name, time: clockTime(j.ts) })));
        open.type = 'button';
        open.title = j.text;
        open.addEventListener('click', () => openChat(j.to.chatId));
        const stop = node('button', 'job-stop', t('jobs.stopWaiting'));
        stop.type = 'button';
        stop.title = t('jobs.stopWaitingTitle');
        stop.addEventListener('click', () => send({ type: 'job_stop', id: j.id }, j.machine));
        const cancel = node('button', 'job-stop job-cancel', t('jobs.cancel'));
        cancel.type = 'button';
        cancel.addEventListener('click', () => send({ type: 'job_stop', id: j.id, cancel: true }, j.machine));
        const actions = node('span', 'job-actions');
        actions.append(stop, cancel);
        row.append(open, actions);
        return row;
    });
    if (rows.length < 2) { p.el.jobs.replaceChildren(...rows); return; }
    // several: one line that unfolds, or they take the chat's place on a phone (wish of the user, 2026-12-23)
    const bots = new Set(jobs.map((j) => j.to.botId)).size;
    const head = node('button', 'queue-head jobs-head', '⏳ ' + (bots > 1 ? t('jobs.waitingBots', { n: bots }) : t('jobs.waitingJobs', { n: jobs.length, bot: senderName(jobs[0].to.botId) })));
    head.type = 'button';
    head.setAttribute('aria-expanded', String(p.jobsOpen));
    head.addEventListener('click', () => {
        p.jobsOpen = !p.jobsOpen;
        renderJobs(p);
        /** @type {HTMLElement | null} */ (p.el.jobs.querySelector('.jobs-head'))?.focus();
    });
    const list = node('div', 'jobs-list');
    list.hidden = !p.jobsOpen;
    list.append(...rows);
    p.el.jobs.replaceChildren(head, list);
}

/** Re-render the bar and append messages that no longer wait to the end of the history. @param {Pane} p */
export function renderQueue(p, settled = false) {
    if (!p) return;
    renderJobs(p);
    const id = p.chatId;
    const entries = id ? state.history[id] || [] : [];
    const waiting = [];
    let later = false;
    for (const e of entries) {
        if (e.deletedAt) continue;
        if (isQueued(e, id)) {
            waiting.push(e);
        } else if (e.role === 'user' && e.id && (!e.from || e.from === 'me') && !p.el.messages.querySelector(`[data-id="${CSS.escape(e.id)}"]`)) {
            // Unread and the bot is free right now: between two jobs it is "idle" for a moment, right after that
            // the next one comes. Only move it up once it really does nothing for a second (e.g. after stopping).
            // Moved ones stand in the history as a hint right away.
            if (isRead(e) || e.movedTo || e.discardedAt || settled || overtaken(e, id)) appendEntry(p, e);
            else { waiting.push(e); later = true; }
        }
    }
    clearTimeout(p.queueSettle);
    p.queueSettle = later ? setTimeout(() => { if (p.chatId === id) renderQueue(p, true); }, 1000) : null;
    p.el.queue.hidden = waiting.length === 0;
    if (waiting.length === 0) p.queueOpen = false;
    p.el.queueHead.textContent = '⏳ ' + tn('queue.waiting', waiting.length);
    p.el.queueHead.setAttribute('aria-expanded', String(p.queueOpen));
    p.el.queueList.hidden = !p.queueOpen;
    p.el.queueList.innerHTML = '';
    for (const e of waiting) {
        const li = node('li');
        li.appendChild(node('div', 'queue-text', (e.voice ? '🎤 ' : '') + (e.text || (e.attachments && e.attachments.length ? '📎 ' + e.attachments.map((a) => a.name).join(', ') : ''))));
        const footer = node('div', 'queue-footer');
        // Work in parallel: from the queue into a new conversation with the bot (not in groups);
        // on the phone swipe to the right, the button only on the PC
        if (!isGroup(id) && e.id) {
            const k = node('button', 'queue-parallel', '↗ ' + t('queue.toConversation'));
            k.type = 'button';
            k.title = t('queue.toConversationTitle');
            k.addEventListener('click', () => moveToConversation(id, e));
            footer.appendChild(k);
            li.dataset.parallel = '1';
        }
        // while the bot works: into its running turn right away, as a message sent without "Afterwards" (wish of the
        // user, 2026-12-01); the machine refuses where it cannot (another engine than Claude)
        if (!isGroup(id) && e.id && chatStatus(id).state === 'thinking') {
            const k = node('button', 'queue-fold', '⤵ ' + t('queue.fold'));
            k.type = 'button';
            k.title = t('queue.foldTitle');
            k.addEventListener('click', () => {
                const b = bot(id);
                if (b) send({ type: 'queue_fold', chatId: id, entryId: e.id }, machineOfChat(id) || undefined);
            });
            footer.appendChild(k);
        }
        if (e.id) {
            const remove = node('button', 'queue-delete', t('common.delete'));
            remove.type = 'button';
            remove.title = t('queue.deleteTitle');
            remove.addEventListener('click', () => deleteFromQueue(id, e));
            footer.appendChild(remove);
            li.dataset.id = e.id;
        }
        const time = node('span', 'time');
        time.appendChild(timeStamp(e.ts));
        footer.appendChild(time);
        li.appendChild(footer);
        p.el.queueList.appendChild(li);
    }
}

// Swipe a waiting message: to the left "Delete" appears underneath, to the right "To new conversation";
// from 90 px releasing does it
const SWIPE_DELETE_PX = 90;

export function setupQueueSwipe() {
    let g = null;
    el.panes.addEventListener('touchstart', (ev) => {
        const li = closest(ev, '.queue-list li[data-id]');
        const p = li && paneOf(li);
        g = p && ev.touches.length === 1 ? { p, li, x: ev.touches[0].clientX, y: ev.touches[0].clientY, dx: 0, horizontal: null, strip: null } : null;
    }, { passive: true });
    el.panes.addEventListener('touchmove', (ev) => {
        if (!g) return;
        const dx = ev.touches[0].clientX - g.x;
        const dy = ev.touches[0].clientY - g.y;
        if (g.horizontal === null) {
            if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
            g.horizontal = Math.abs(dx) > Math.abs(dy) * 1.5 && (dx < 0 || !!g.li.dataset.parallel);
            if (!g.horizontal) { g = null; return; }
            g.right = dx > 0;
            // strip behind the row, same height and position
            g.strip = g.right ? node('div', 'swipe-delete swipe-parallel', '↗ ' + t('queue.toConversation')) : node('div', 'swipe-delete', t('common.delete'));
            g.strip.style.top = g.li.offsetTop + 'px';
            g.strip.style.height = g.li.offsetHeight + 'px';
            g.p.el.queueList.appendChild(g.strip);
            g.li.classList.add('swiped');
            g.li.style.transition = 'none';
        }
        g.dx = g.right ? Math.max(0, Math.min(200, dx)) : Math.max(-200, Math.min(0, dx));
        g.li.style.transform = `translateX(${g.dx}px)`;
        g.strip.classList.toggle('ready', Math.abs(g.dx) >= SWIPE_DELETE_PX);
    }, { passive: true });
    const end = () => {
        if (!g || !g.horizontal) { g = null; return; }
        const { p, li, strip, dx, right } = g;
        g = null;
        if (Math.abs(dx) >= SWIPE_DELETE_PX) {
            const id = p.chatId;
            const e = (state.history[id] || []).find((x) => x.id === li.dataset.id);
            if (e) {
                strip.remove();
                if (right) moveToConversation(id, e);
                else deleteFromQueue(id, e);
                return;
            }
        }
        li.style.transition = 'transform .18s ease-out';
        li.style.transform = '';
        setTimeout(() => { li.classList.remove('swiped'); li.style.transition = ''; strip.remove(); }, 180);
    };
    el.panes.addEventListener('touchend', end);
    el.panes.addEventListener('touchcancel', end);
}

function deleteFromQueue(chatId, e) {
    e.deletedAt = 'pending';
    renderQueue(paneFor(chatId));
    const b = isGroup(chatId) ? null : bot(botIdOf(chatId));
    send({ type: 'queue_delete', chatId, entryId: e.id }, (b && machineOfChat(chatId)) || undefined);
    // If the bot started on it meanwhile, the backend refuses: then show it again
    setTimeout(() => {
        if (e.deletedAt !== 'pending') return;
        delete e.deletedAt;
        renderQueue(paneFor(chatId));
    }, 6000);
}

export function setDeleted(f) {
    const list = state.history[f.chatId];
    if (!list) return;
    const i = list.findIndex((x) => x.id === f.entryId);
    if (i >= 0) list.splice(i, 1);
    const last = list[list.length - 1];
    setLast(f.chatId, last);
    renderQueue(paneFor(f.chatId));
    renderChatList();
}

/** The backend emptied the queue (stop, new session): the messages move into the history with a grey tick. */
export function setDiscarded(f) {
    for (const e of state.history[f.chatId] || []) if (f.entryIds.includes(e.id)) e.discardedAt = f.ts;
    renderQueue(paneFor(f.chatId));
}

function moveToConversation(chatId, e) {
    const b = bot(chatId);
    if (!b) return;
    e.movedTo = 'pending';
    renderQueue(paneFor(chatId));
    send({ type: 'queue_to_conversation', chatId, entryId: e.id }, machineOfChat(chatId) || undefined);
    // If the bot started on it meanwhile, the backend refuses (error message): then back into the queue
    setTimeout(() => {
        if (e.movedTo !== 'pending') return;
        delete e.movedTo;
        const p = paneFor(chatId);
        if (!p) return;
        const h = p.el.messages.querySelector(`.event[data-id="${CSS.escape(e.id)}"]`);
        if (h) h.remove();
        renderQueue(p);
    }, 6000);
}

export function setMoved(f) {
    const e = (state.history[f.chatId] || []).find((x) => x.id === f.entryId);
    if (e) e.movedTo = f.to;
    const p = paneFor(f.chatId);
    if (!p) return;
    const h = p.el.messages.querySelector(`[data-id="${CSS.escape(f.entryId)}"]`);
    if (h) h.remove();
    renderQueue(p);
}

/** Short title as in the backend: first line, cut at a word boundary. */
export function titleFrom(text) {
    // Same rule as titleFrom in local/src/agent.ts (tests/browser/shared-rules.test.mjs); a voice message's first line
    // is the recording's label, not its content
    const line = (String(text || '').replace(/^🎤[^\n]*\n/, '').split('\n').find((z) => z.trim()) || '').trim();
    if (line.length <= 30) return line;
    const short = line.slice(0, 30);
    const word = short.lastIndexOf(' ');
    return (word > 15 ? short.slice(0, word) : short).replace(/[\s,.;:–-]+$/, '') + ' …';
}

/** @param {Pane} p */
function appendEntry(p, e) {
    const messages = p.el.messages;
    renderEntry(p, e);
    // before running answers, so the message stands above the answer it triggers
    const bubble = messages.lastElementChild;
    const live = messages.querySelector('.answer.live');
    if (live && bubble !== live) messages.insertBefore(bubble, live);
    approvalsToBottom(p);
    // a message the bot just read leaves the queue: followed at the end, not forced there while the user reads (#104)
    scroll(p);
}

export function speaker(botId) {
    const s = node('div', 'speaker');
    const av = node('div', 'avatar mini');
    fillAvatar(av, bot(botId), botId, true);
    const n = node('span', '', senderName(botId));
    n.style.color = colorOf(botId);
    s.append(av, n);
    return s;
}

/** entry: { chatId, entryId } for tools from the history; their output only comes from the machine when expanded. */
export function toolRow(tool, finished = false, entry = null) {
    const running = tool.ok === undefined && !finished;
    const d = node('details', 'tool' + (tool.ok === false ? ' failed' : running ? ' running' : '') + (keepsChecklist(tool) ? ' checklist-tool' : ''));
    const s = node('summary');
    const name = tool.name.startsWith('mcp__') ? tool.name.split('__').slice(1).join(' › ') : tool.name;
    s.append(node('b', '', name), node('span', 'what', tool.summary));
    // what the subagent of a running call does now (tool_progress)
    if (running && tool.progress) s.append(node('span', 'progress', tool.progress));
    if (tool.durationMs !== undefined && tool.ok !== undefined) s.append(node('span', 'duration', duration(tool.durationMs)));
    d.appendChild(s);
    // Insert the output only when expanded: long histories have hundreds of tools, almost all stay closed
    let filled = false;
    d.addEventListener('toggle', () => {
        if (!d.open || filled) return;
        filled = true;
        if (tool.result) d.appendChild(node('pre', '', tool.result));
        else if (tool.deferred && entry) d.appendChild(fetchToolOutput(entry, tool));
        else if (running) d.appendChild(node('pre', '', t('tools.running')));
    });
    return d;
}

/**
 * Tools of a finished answer: from two on as one collapsed row ("⚙ 5 tools · Grep, Read …"),
 * the single rows only appear when expanded. During the answer they stand one by one.
 */
export function renderTools(target, tools, entry = null) {
    // the explain mode's notes have a panel of their own (explain.js), not a row among the tools
    tools = tools.filter((tool) => tool.name !== 'mcp__openfolk__explain' && tool.name !== 'explain');
    if (tools.length < 2) {
        for (const tool of tools) target.appendChild(toolRow(tool, true, entry));
        return;
    }
    const failed = tools.filter((tool) => tool.ok === false).length;
    const d = node('details', 'tool tools' + (failed ? ' with-errors' : ''));
    const s = node('summary');
    const names = [...new Set(tools.map((tool) => (tool.name.startsWith('mcp__') ? tool.name.split('__').pop() : tool.name)))];
    s.append(node('b', '', tn('tools.count', tools.length)),
        node('span', 'what', names.slice(0, 4).join(', ') + (names.length > 4 ? ' …' : '') + (failed ? ` · ${t('tools.failed', { n: failed })}` : '')));
    const ms = tools.reduce((n, tool) => n + (tool.durationMs || 0), 0);
    if (ms) s.append(node('span', 'duration', duration(ms)));
    d.appendChild(s);
    const list = node('div', 'tool-list');
    d.appendChild(list);
    d.addEventListener('toggle', () => {
        if (d.open && !list.childElementCount) for (const tool of tools) list.appendChild(toolRow(tool, true, entry));
    });
    target.appendChild(d);
}

const toolRequests = new Map();

function fetchToolOutput({ chatId, entryId }, tool) {
    const pre = node('pre', 'loading', t('common.loading'));
    const key = `${chatId}|${entryId}|${tool.id}`;
    const open = toolRequests.get(key);
    if (open) open.pres.push(pre);
    else {
        toolRequests.set(key, { tool, pres: [pre] });
        const r = state.historyFrom[chatId];
        send({ type: 'tool_output', chatId, entryId, toolId: tool.id }, r && state.online.includes(r) ? r : undefined);
    }
    return pre;
}

export function receiveToolOutput(f) {
    const key = `${f.chatId}|${f.entryId}|${f.toolId}`;
    const open = toolRequests.get(key);
    if (!open) return;
    toolRequests.delete(key);
    if (typeof f.result === 'string') {
        open.tool.result = f.result;
        delete open.tool.deferred;
    }
    for (const pre of open.pres) {
        pre.classList.remove('loading');
        pre.textContent = f.result ?? t('tools.outputNotFound');
    }
}

/** An image attachment that can be shown large: in the bubble's cache, with a preview, or its machine is there. */
function showable(a) {
    const isImage = (a.type || '').startsWith('image/') || Boolean(a.thumb);
    return isImage && (Boolean(cachedUrl(a.path)) || Boolean(a.thumb) || !a.machine || state.online.includes(a.machine));
}

/**
 * Shows image attachment `a` large, the bubble's copy at once or the preview while the original comes from its machine.
 * gallery: the message's other pictures, to page through in the large view.
 */
function openImageLarge(a, gallery) {
    const here = cachedUrl(a.path);
    if (here) { showImageLarge(here, a.name, a.path, gallery); return; }
    const reachable = !a.machine || state.online.includes(a.machine);
    showImageLarge(pictureUrl(a.thumb), a.name, reachable ? a.path : '', gallery);
    if (!reachable) return;
    imageRequested.add(a.path);
    send({ type: 'file_get', path: a.path }, a.machine);
}

/** The pictures of one message as a gallery, opened at `a`. */
function openFromGallery(list, a) {
    const images = list.filter(showable);
    const open = (i) => openImageLarge(images[i], images.length > 1 ? { index: i, count: images.length, open } : null);
    open(Math.max(0, images.indexOf(a)));
}

export function attachmentBar(list) {
    const bar = node('div', 'attachment-bar');
    for (const a of list) {
        const k = node('button', 'attachment');
        k.type = 'button';
        const isImage = (a.type || '').startsWith('image/') || Boolean(a.thumb);
        const video = !isImage && isVideo(a);
        const reachable = !a.machine || state.online.includes(a.machine);
        k.title = t(isImage ? 'attachment.view' : video ? 'attachment.play' : 'attachment.download', { name: a.name });
        // An image without a preview (a bot's send_file) loads from its machine into the bubble, if not too large;
        // SVG stays a file: as a picture from a blob it would be shown, but it is a document of its own
        const fetchInline = isImage && !a.thumb && reachable && a.type !== 'image/svg+xml' && (!a.size || a.size <= INLINE_IMAGE_MAX);
        if (a.thumb || fetchInline) {
            const img = document.createElement('img');
            img.alt = a.name;
            // only a picture's own data: a preview from another device is no address to load from (code scanning)
            if (a.thumb) img.src = pictureUrl(a.thumb);
            else loadWhenVisible(img, a);
            k.classList.add('image');
            k.appendChild(img);
        } else if (video) {
            k.classList.add('video');
            const play = node('span', 'symbol play');
            play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>';
            k.append(play, node('span', 'name', a.name), node('span', 'size', fileSize(a.size)));
        } else {
            k.append(node('span', 'symbol', '📄'), node('span', 'name', a.name), node('span', 'size', fileSize(a.size)));
        }
        // an HTML page (a bot's send_file in place of Claude's artifacts) shows as a page in the same view (2026-12-21)
        const doc = !isImage && !video && (isMarkdown(a) || isPdf(a) || isHtml(a));
        if (doc) k.title = t('attachment.read', { name: a.name });
        k.addEventListener('click', () => {
            // A Markdown file opens to read in the app, formatted, a PDF or an HTML page in the same view; saving it is a button there
            if (doc) {
                if (!reachable) { showEvent(t('attachment.machineOff', { name: a.name, machine: upper(a.machine) }), true); return; }
                k.classList.add('loading');
                showDocument(a).catch((e) => showEvent(e.message, true)).finally(() => k.classList.remove('loading'));
                return;
            }
            // A video plays in the app: fetched from the machine once, then from memory
            if (video) {
                if (!reachable) { showEvent(t('attachment.machineOff', { name: a.name, machine: upper(a.machine) }), true); return; }
                k.classList.add('loading');
                fileUrl(a).then((url) => showVideo(url, a.name, a.path), (e) => showEvent(e.message, true)).finally(() => k.classList.remove('loading'));
                return;
            }
            // Show images large instead of downloading (iOS ignores downloads in the home screen app): the bubble's
            // copy at once, else first the preview and the original follows from the machine; the message's other
            // pictures page on from there
            if (showable(a)) { openFromGallery(list, a); return; }
            if (!reachable) {
                showEvent(t('attachment.machineOff', { name: a.name, machine: upper(a.machine) }), true);
                return;
            }
            send({ type: 'file_get', path: a.path }, a.machine);
        });
        bar.appendChild(k);
    }
    return bar;
}

/** A line in the history of the pane showing `chatId` (none open: nothing); without chat id in the active pane. */
export function showEvent(text, error = false, chatId = null) {
    const p = chatId ? paneFor(chatId) : activePane();
    if (!p || !p.chatId) return;
    p.el.messages.appendChild(node('div', 'event' + (error ? ' error' : ''), text));
    approvalsToBottom(p);
    scroll(p);
}

// ---------------------------------------------------------------- Running answers

export function getLive(chatId, botId) {
    const chat = (state.live[chatId] = state.live[chatId] || Object.create(null));
    if (!chat[botId]) chat[botId] = { wrap: null, bubble: null, content: null, text: '', tools: new Map(), checklist: null, rows: new Map(), timer: null };
    return chat[botId];
}

/**
 * Drop running answers the backend no longer reports: their `done` got lost while the connection was down, and the
 * relay does not replay it. A backend only knows its own sessions, so only its bots' answers are dropped.
 */
export function dropStaleLive(chatId, live, machine) {
    const chat = state.live[chatId];
    if (!chat) return;
    const running = new Set((live || []).map((lt) => lt.botId));
    for (const [botId, l] of Object.entries(chat)) {
        if (running.has(botId)) continue;
        const bot = state.bots.find((b) => b.id === botId);
        if (machine && bot && bot.machine && bot.machine !== machine) continue;
        if (l.timer) clearTimeout(l.timer);
        if (l.wrap) l.wrap.remove();
        delete chat[botId];
    }
}

export function liveWrap(chatId, botId) {
    const l = getLive(chatId, botId);
    if (!l.wrap || !l.wrap.isConnected) {
        l.wrap = node('div', 'answer live');
        markAccent(l.wrap, botId);
        if (isGroup(chatId)) l.wrap.appendChild(speaker(botId));
        const p = paneFor(chatId);
        if (p) {
            p.el.messages.appendChild(l.wrap);
            approvalsToBottom(p);
        }
    }
    return l.wrap;
}

/**
 * Render the text of the running answer; throttled so Markdown does not render again on every character. Every
 * render parses the whole text, so the pause grows with it (10 000 characters: about 0.2 s, at most 1 s): otherwise a
 * long answer costs more with every chunk.
 */
export function renderLiveText(chatId, botId, now = false) {
    const l = getLive(chatId, botId);
    if (!l.bubble || !l.bubble.isConnected) {
        l.bubble = node('div', 'bubble bot streaming');
        l.content = node('div', 'content');
        l.bubble.appendChild(l.content);
        liveWrap(chatId, botId).appendChild(l.bubble);
    }
    const render = () => {
        l.timer = null;
        if (l.content) { l.content.innerHTML = md(l.text); codeBlocks(l.content); fileLinks(l.content, isGroup(chatId) ? botId : chatId); }
        l.botId = isGroup(chatId) ? botId : chatId;
        scroll(paneFor(chatId));
    };
    if (now) render();
    else if (!l.timer) l.timer = setTimeout(render, Math.min(1000, 90 + l.text.length / 100));
}

export function finishLiveText(l) {
    if (l.timer) {
        clearTimeout(l.timer);
        l.timer = null;
        if (l.content) { l.content.innerHTML = md(l.text); codeBlocks(l.content); fileLinks(l.content, l.botId); }
    }
    if (l.bubble) l.bubble.classList.remove('streaming');
}

// ---------------------------------------------------------------- Approvals and questions

/** @param {Pane} p */
export function renderApprovals(p) {
    if (!p) return;
    const messages = p.el.messages;
    const open = openApprovals(p.chatId);
    const ids = new Set(open.map((a) => a.id));
    /** @type {Map<string, HTMLElement>} */
    const shown = new Map();
    messages.querySelectorAll('.approval:not(.expired)').forEach((k) => {
        const el = /** @type {HTMLElement} */ (k);
        if (ids.has(el.dataset.approval || '')) shown.set(el.dataset.approval || '', el);
        else el.remove();
    });
    // A card already on screen stays as it is: every list of bots redraws this, and a new card would lose the options
    // picked and the text typed so far (and the focus of a field being typed into)
    for (const a of open) {
        // answered but not closed yet: the same card again, with its picks and its line (answers.js)
        const k = shown.get(a.id) || answeredCard(a.id);
        if (k && !messages.contains(k)) messages.appendChild(k);
        if (!k) messages.appendChild(approvalCard(a));
        else {
            if (a.late && !k.classList.contains('late')) markLate(k, a);
        }
    }
    scroll(p);
}

/** @param {Pane} p */
export function approvalsToBottom(p) {
    if (!p) return;
    const messages = p.el.messages;
    messages.querySelectorAll('.approval').forEach((k) => messages.appendChild(k));
}

/**
 * A card nobody answered in time: no more buttons or fields, the backend's word that nothing happened. A foreign MCP
 * tool (`a.rememberable`) keeps "next time allow always" (#58), for the tool or its whole server; the backend's answer
 * to it comes as a second "approval_done" and replaces the line.
 */
export function expireApprovalCard(k, result, a = undefined) {
    const again = k.classList.contains('expired');
    k.classList.add('expired');
    k.classList.remove('sent');
    k.querySelectorAll('.actions, .free-row, .free, .options, .approval-expired, .approval-sending').forEach((x) => x.remove());
    k.appendChild(node('p', 'approval-expired', result));
    if (again || !a?.rememberable) return;
    const server = a.tool.split('__')[1] || '';
    const actions = node('div', 'actions');
    const button = (text, frame) => {
        const b = node('button', 'btn', text);
        b.type = 'button';
        b.addEventListener('click', () => {
            send({ type: 'approval_reply', id: a.id, allow: true, remember: true, ...frame }, a.machine);
            k.classList.add('sent');
        });
        return b;
    };
    actions.append(button(t('approval.nextTimeTool'), {}), button(t('approval.nextTimeServer', { server }), { server: true }));
    k.appendChild(actions);
}

/**
 * The own answer to a question can be spoken (wish of the user, 2026-11-30): the microphone next to the field records
 * like the composer's and the machine's transcript goes into the field; a second tap ends the recording.
 * @param {HTMLInputElement} field
 */
function speakable(field) {
    const row = node('div', 'free-row');
    const mic = node('button', 'round free-mic');
    mic.type = 'button';
    mic.title = mic.ariaLabel = t('approval.speakAnswer');
    mic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
    mic.addEventListener('click', async () => {
        if (rec.recorder) {
            if (rec.target === field) await finishDictation();
            return;
        }
        const p = panes.find((x) => x.el.messages.contains(field));
        if (!p) return;
        await startRecording(p, false, field);
        mic.classList.toggle('on', rec.target === field);
    });
    row.append(field, mic);
    return row;
}

/** A question past the time limit: marked, with the note right under the head (also on a card already shown). */
function markLate(k, a) {
    k.classList.add('late');
    k.querySelector('.approval-head')?.after(node('p', 'approval-late', t('approval.lateNote', { name: senderName(a.botId) })));
}

function approvalCard(a) {
    const k = node('div', 'approval');
    k.dataset.approval = a.id;
    markAccent(k, a.botId);
    const head = node('div', 'approval-head');
    const av = node('div', 'avatar mini');
    fillAvatar(av, bot(a.botId), a.botId);
    head.append(av, node('strong', '', t(a.kind === 'question' || a.missionId ? 'approval.asks' : 'approval.wants', { name: senderName(a.botId) })));
    k.appendChild(head);

    if (a.kind === 'question') {
        // past the time limit: still answerable, the answer goes to the bot as a new message (wish of the user, 2026-12-14)
        if (a.late) markLate(k, a);
        const choice = {};
        for (const q of a.questions || []) {
            const block = node('div', 'question');
            block.appendChild(node('p', 'question-text', q.question));
            const options = node('div', 'options');
            choice[q.question] = new Set();
            for (const o of q.options) {
                const b = node('button', 'option');
                b.type = 'button';
                b.append(node('strong', '', o.label));
                if (o.description) b.append(node('span', '', o.description));
                b.addEventListener('click', () => {
                    const set = choice[q.question];
                    if (q.multiSelect) {
                        if (set.has(o.label)) set.delete(o.label); else set.add(o.label);
                    } else {
                        set.clear();
                        set.add(o.label);
                        options.querySelectorAll('.option').forEach((x) => x.classList.remove('selected'));
                    }
                    b.classList.toggle('selected', set.has(o.label));
                    // single question with single choice: send right away
                    if (!q.multiSelect && (a.questions || []).length === 1) submit();
                });
                options.appendChild(b);
            }
            block.appendChild(options);
            const free = /** @type {HTMLInputElement} */ (node('input', 'free'));
            free.placeholder = t('approval.ownAnswer');
            free.dataset.question = q.question;
            // Enter goes on like a tap on "next" (wish of the user, 2026-12-17): to the next question, after the last one it answers
            free.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' || e.isComposing || e.shiftKey) return;
                e.preventDefault();
                const fields = [...k.querySelectorAll('input.free[data-question]')];
                const next = fields[fields.indexOf(free) + 1];
                if (next) next.focus(); else submit();
            });
            block.appendChild(canRecord() ? speakable(free) : free);
            k.appendChild(block);
        }
        const submit = () => {
            const answers = {};
            for (const q of a.questions || []) {
                const free = k.querySelector(`input[data-question="${CSS.escape(q.question)}"]`);
                const text = free && free.value.trim();
                answers[q.question] = text || [...choice[q.question]].join(', ');
            }
            answerApproval({ type: 'approval_reply', id: a.id, allow: true, answers }, a.machine, k);
        };
        const actions = node('div', 'actions');
        const cancel = node('button', 'btn', t('common.cancel'));
        cancel.type = 'button';
        cancel.addEventListener('click', () => answerApproval({ type: 'approval_reply', id: a.id, allow: false, message: t('approval.declineQuestion') }, a.machine, k));
        const ok = node('button', 'primary', t('approval.answer'));
        ok.type = 'button';
        ok.addEventListener('click', submit);
        actions.append(cancel, ok);
        k.appendChild(actions);
        return k;
    }

    k.appendChild(node('p', 'approval-what', a.summary));
    // a routine that waits (routine-cards.ts): when it runs, in words
    const routine = a.routineId && state.routines.find((r) => r.id === a.routineId);
    if (routine?.cron && cronText(routine.cron) !== routine.cron) k.appendChild(node('p', 'approval-late', cronText(routine.cron)));
    if (a.from) k.appendChild(node('p', 'approval-late', t('approval.askedBy', { name: senderName(a.from) })));
    // one warning line for the kind of risk (#58): cannot be undone, leaves this machine, changes sign-in or security
    if (a.risk === 'irreversible' || a.risk === 'leaves' || a.risk === 'security') {
        const warn = node('p', `approval-risk ${a.risk}`);
        warn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/></svg>';
        warn.append(node('span', '', t(`approval.risk.${a.risk}`)));
        k.appendChild(warn);
    }
    // a message or a card to a person: prose to read to the end, not a command line
    if (a.tool === 'openfolk_person_message') k.classList.add('prose');
    if (a.detail) k.appendChild(node('pre', '', a.detail));
    // the bot's browser tool waits: a look at the page before deciding, or the step done by hand (wish of the user, 2026-12-06)
    if (typeof a.tool === 'string' && a.tool.startsWith('mcp__playwright__') && browserAllowed()) {
        const look = node('button', 'btn approval-browser', t('browser.look'));
        look.type = 'button';
        look.addEventListener('click', () => showBrowserOf(isGroup(a.chatId) ? a.botId : a.chatId || a.botId));
        k.appendChild(look);
    }
    // A bot proposing new working instructions (#62) or settings it may not change alone: the text in full, "Not now"
    // or "Apply", nothing to remember
    const proposal = a.tool === 'openfolk_profile_proposal' || a.tool === 'openfolk_settings_proposal' || a.tool === 'openfolk_account_proposal';
    // a mission's detail is prose too, but it is allowed or denied with a note for the team
    if (proposal || a.missionId || a.routineId) k.classList.add('proposal');
    const reason = node('input', 'free');
    reason.placeholder = t(a.missionId ? 'missions.approvalNote' : 'approval.reason');
    if (a.missionId) reason.maxLength = 1000;
    if (!proposal && !a.routineId) k.appendChild(reason);
    // an approval cannot carry the note into the step itself (#140): said once something is typed
    if (!proposal && !a.missionId && !a.routineId) {
        const after = node('p', 'approval-late', t('approval.noteAfter', { name: senderName(a.botId) }));
        after.hidden = true;
        reason.addEventListener('input', () => { after.hidden = !reason.value.trim(); });
        k.appendChild(after);
    }
    const actions = node('div', 'actions');
    const button = (text, cls, frame) => {
        const b = node('button', cls, text);
        b.type = 'button';
        b.addEventListener('click', () => {
            if (a.account && frame.allow) {
                k.classList.add('sent');
                applyAccountCard(a, (f) => answerApproval(f, a.machine, k));
                return;
            }
            answerApproval(Object.assign({ ...(a.missionId ? { type: 'mission_approval_reply', missionId: a.missionId } : { type: 'approval_reply' }), id: a.id, message: reason.value.trim() || undefined }, frame), a.machine, k);
        });
        return b;
    };
    // A foreign MCP tool asks through the backend's policy, which only Bot.allowedTools satisfies: a rule of Claude Code
    // ("Always allow") would not stop the next card, so the choices are the tool or its whole server for this bot
    const server = a.rememberable ? (a.tool.split('__')[1] || '') : '';
    if (proposal) {
        actions.append(button(t('approval.notNow'), 'btn', { allow: false }), button(t('approval.apply'), 'primary', { allow: true }));
        k.appendChild(actions);
        return k;
    }
    actions.append(
        button(t('approval.deny'), 'btn danger', { allow: false }),
        ...(a.rememberable ? [
            button(t('approval.alwaysBot'), 'btn', { allow: true, remember: true }),
            button(t('approval.alwaysServer', { server }), 'btn', { allow: true, remember: true, server: true }),
        // OpenFolk's own cards (hosting, a routine's check) and a mission's ask every time: nothing to allow for good
        ] : a.missionId || a.tool.startsWith('openfolk_') ? [] : [button(t('approval.alwaysAllow'), 'btn', { allow: true, always: true })]),
        button(t('approval.allow'), 'primary', { allow: true }),
    );
    k.appendChild(actions);
    return k;
}

// ---------------------------------------------------------------- Drafts
// What was typed into a chat and not sent stays with that chat when the pane shows another one, also across a reload
// of the page (this device only); the list shows it as "Draft: …", also for the open chat, and moves the chat up from
// the moment the typing began (wish of the user, 2026-12-06), as a new message would.
const DRAFTS_KEY = 'openfolk.drafts';
const DRAFT_SINCE_KEY = 'openfolk.drafts-since';
/** @param {string} key @returns {Record<string, string>} */
const readMap = (key) => {
    try { return JSON.parse(readSetting(key) || '{}'); } catch { return {}; }
};
/** @type {Record<string, string>} */
const drafts = readMap(DRAFTS_KEY);
/** When each draft began (ISO); drafts from before have none and keep the chat's place. */
const draftsSince = readMap(DRAFT_SINCE_KEY);

const keepDrafts = () => {
    writeSetting(DRAFTS_KEY, Object.keys(drafts).length ? JSON.stringify(drafts) : '');
    writeSetting(DRAFT_SINCE_KEY, Object.keys(draftsSince).length ? JSON.stringify(draftsSince) : '');
};

/** The draft of a chat ('' if none). */
export const draftOf = (chatId) => (chatId && drafts[chatId]) || '';

/** When the draft of a chat began (ISO, '' = no draft). */
export const draftSince = (chatId) => (chatId && drafts[chatId] && draftsSince[chatId]) || '';

let listTimer = 0;

/** Notes the text of the pane's input as the draft of the chat it shows (an empty one removes it). @param {Pane} p */
export function saveDraft(p) {
    if (!p.chatId) return;
    const text = p.el.text.value;
    const had = p.chatId in drafts;
    if (text.trim()) drafts[p.chatId] = text;
    else if (!had) return;
    else delete drafts[p.chatId];
    if (!had) draftsSince[p.chatId] = new Date().toISOString();
    else if (!text.trim()) delete draftsSince[p.chatId];
    keepDrafts();
    // begun or gone: the chat moves at once; further typing only changes the line of its row, drawn after a pause
    clearTimeout(listTimer);
    if (had !== Boolean(text.trim())) renderChatList();
    else listTimer = window.setTimeout(renderChatList, 400);
}

/** Puts the draft of the chat the pane shows now into its input, or empties it. @param {Pane} p */
export function loadDraft(p) {
    showPauseHint(p.el.pauseHint, null);
    p.el.text.value = draftOf(p.chatId);
    textHeight(p);
    offerPauseHint(p);
}

/**
 * A long chat after a pause: offers compacting before anything is typed, once per pause (pause-hint.js), on opening
 * the chat and on entering its input (a chat left open through the pause). "Compact" sends `/compact` at once;
 * the next message waits for it. "Clear context" starts a new session, as in the menu of the context ring.
 * @param {Pane} p
 */
export function offerPauseHint(p) {
    const chatId = p.chatId;
    if (!chatId || !p.el.pauseHint.hidden || pauseHintShown(chatId) || !pauseHintNeeded(chatId, '')) return;
    notePauseHint(chatId);
    // a new pause: a compaction of before is long over
    compacting.delete(chatId);
    showPauseHint(p.el.pauseHint, (action) => {
        showPauseHint(p.el.pauseHint, null);
        if (p.chatId !== chatId) return;
        const b = bot(chatId);
        if (action === 'clear') {
            // as "Clear context" in the menu of the context ring (menus.js chatMenuAction): a new session at once,
            // "Undo" stands at the event in the chat
            if (b) send({ type: 'restart', botId: b.id, chatId }, machineOfChat(chatId) || undefined);
            state.context[chatId] = 0;
            return;
        }
        sendTracked({ type: 'send', chatId, text: '/compact' }, b ? machineOfChat(chatId) : undefined);
        compacting.set(chatId, Date.now());
    }, pauseHintTip(chatId));
    // at the end of the chat, scrolling with it (wish of the user, 2026-12-20); renderHistory puts it back after a redraw
    p.el.messages.appendChild(p.el.pauseHint);
    scroll(p);
}

/**
 * The chat goes on anyway (wish of the user, 2026-12-11): the line goes away at once, in every pane showing the chat,
 * and stays away for this pause. Called on sending by any way (typed, spoken, from another device as its echo).
 * @param {string} chatId
 */
export function dropPauseHint(chatId) {
    notePauseHint(chatId);
    for (const p of panes) if (p.chatId === chatId) showPauseHint(p.el.pauseHint, null);
}

/** chat -> when "Compact" sent `/compact`: a message typed meanwhile comes after it, not folded into it. */
const compacting = new Map();
/** How long after sending the compaction counts as running before the chat reports it is working. */
const COMPACT_GRACE_MS = 10000;

/** Whether the chat's compaction from the line is still to come or running. @param {string} chatId */
function stillCompacting(chatId) {
    const at = compacting.get(chatId);
    if (!at) return false;
    if (Date.now() - at < COMPACT_GRACE_MS || chatStatus(chatId).state !== 'idle') return true;
    compacting.delete(chatId);
    return false;
}

// ---------------------------------------------------------------- Sending, attachments

/** @param {Pane} p */
export function sendMessage(p) {
    const text = p.el.text.value.trim();
    const chatId = p.chatId;
    if ((!text && p.uploads.length === 0 && !(p.replyTo && p.replyTo.forwarded)) || !chatId || !state.agentOnline || machineToWake(chatId)) return;
    // To another relay: not while nothing may be written, and a contact request is one short text; what was typed stays
    if (isRemotePerson(chatId)) {
        if (composerState(chatId)) return;
        const problem = requestProblem(chatId, text, p.uploads.length);
        if (problem) { toast(problem, 5000); return; }
    }
    // A store app asks for the terms before the first message to a person; accepted, it sends what is still there
    if (termsNeeded(chatId)) {
        void termsAccepted(chatId).then((yes) => { if (yes && p.chatId === chatId) sendAccepted(p); });
        return;
    }
    sendAccepted(p);
}

/** @param {Pane} p */
function sendAccepted(p) {
    const text = p.el.text.value.trim();
    const chatId = p.chatId;
    if ((!text && p.uploads.length === 0 && !(p.replyTo && p.replyTo.forwarded)) || !chatId) return;
    // Single chat directly to the bot's machine (the attachments land there too); groups to the first one awake
    const b = bot(chatId);
    // sending is never held up (wish of the user, 2026-12-10): the offer to compact came on opening (offerPauseHint);
    // sent without it, it is over for this pause
    dropPauseHint(chatId);
    // to a bot or group: kept until its machine stored it, sent again after a dropped connection (outbox.js)
    (isPerson(chatId) ? send : sendTracked)({
        type: 'send', chatId, text,
        attachments: p.uploads.length ? p.uploads.map((u) => ({ name: u.name, type: u.type, data: u.data, thumb: u.thumb })) : undefined,
        replyTo: p.replyTo || undefined,
        later: p.later || stillCompacting(chatId) || undefined,
        // the browser extension, to a bot that may work in the user's Chrome: the tab the message was written next to
        tab: (b && b.userChrome && !isGroup(chatId) && currentTab()) || undefined,
    }, b ? machineOfChat(chatId) : undefined);
    p.later = false;
    dropExpected(chatId);
    setReply(p, null);
    // the guess is used up, also while the message waits for a sleeping machine
    delete state.suggestions[chatId];
    p.el.text.value = '';
    saveDraft(p);
    p.uploads = [];
    renderUploads(p);
    textHeight(p);
}

/** @param {Pane} p */
export function textHeight(p) {
    const text = p.el.text;
    text.style.height = 'auto';
    // Empty, or measured while hidden (recording, a parked pane: scrollHeight 0): the height of one line from the CSS.
    // A height taken then stayed and squeezed the empty field to a sliver with the placeholder cut off.
    if (text.value && text.scrollHeight) text.style.height = Math.min(text.scrollHeight, window.innerHeight * 0.4) + 'px';
    else text.style.height = '';
    composerButtons(p);
}

/** As in a messenger: an empty input shows the microphone, text the send button; with an attachment and no text
 *  both (the voice message takes the attachments along). There is one microphone: while a pane records, the others
 *  keep their microphone, but disabled. The voice conversation (talk.js) is offered in bot chats only: a group has
 *  several voices, a person none of ours. @param {Pane} p */
/** A touch screen without a mouse (phone, tablet). */
const TOUCH = window.matchMedia('(hover: none) and (pointer: coarse)');

export function composerButtons(p) {
    const e = p.el;
    const noText = !e.text.value.trim();
    // a forwarded message goes out without words of its own too
    const empty = noText && p.uploads.length === 0 && !(p.replyTo && p.replyTo.forwarded);
    const recording = !!rec.recorder && rec.pane === p;
    // Dictation (a setting of this device, #59, or text already in the field): the field stays usable and the
    // microphone dictates more into it, at the cursor or at the end
    const dictate = dictates(p) && !(recording && rec.talk);
    // a touch screen with text in the field: the send button alone, the microphone gives way (wish of the user,
    // 2026-11-30); a mouse keeps dictating into the text
    // a contact request to another relay is text only: no voice message, dictating into the field still goes
    const textOnly = requestNext(p.chatId) && !dictationOn() && noText;
    e.btnMic.hidden = recording || textOnly || !canRecord() || (!noText && TOUCH.matches);
    // the voice conversation: a touch screen shows it only after a long press on the microphone, to save room in the
    // box (wish of the user, 2026-12-02); a mouse keeps it beside the microphone
    e.btnTalk.hidden = !empty || recording || !canRecord() || !p.chatId || isGroup(p.chatId) || isPerson(p.chatId) || (TOUCH.matches && !p.talkOffered);
    if (e.btnTalk.hidden) p.talkOffered = false;
    e.btnSend.hidden = (empty && canRecord() && !textOnly) || recording;
    e.recording.hidden = !recording;
    e.recording.classList.toggle('dictate', dictate);
    e.text.hidden = recording && !dictate;
    e.btnAttach.hidden = recording && !dictate;
    e.recSend.hidden = e.recAutoread.hidden = dictate;
    // a dictation pauses only when the system takes the microphone; then it needs the way on
    e.recPause.hidden = dictate && !(recording && rec.pausedSince);
    e.recDone.hidden = !dictate;
    // A machine that cannot transcribe says so before anyone speaks; a tap leads to its voice setup (start.js)
    const blocked = voiceBlocked(p.chatId);
    e.btnMic.classList.toggle('unready', !!blocked);
    const micLabel = blocked ? t(blocked.state === 'installing' ? 'composer.voiceInstalling' : 'composer.voiceNotSetUp', { machine: upper(blocked.machine) })
        : t(dictate ? 'composer.dictate' : 'composer.record');
    e.btnMic.title = micLabel;
    e.btnMic.setAttribute('aria-label', micLabel);
    e.recDiscard.setAttribute('aria-label', t(dictate ? 'composer.discardDictation' : 'composer.discardLabel'));
    e.btnMic.disabled = e.btnSend.disabled || (!!rec.recorder && !recording) || !!p.dictating;
    e.btnMic.classList.toggle('busy', !!p.dictating);
    e.btnTalk.disabled = e.btnMic.disabled;
    // While the bot works a message goes into its running job (session.ts fold); "Afterwards" queues it behind
    const working = !!p.chatId && !isGroup(p.chatId) && !isPerson(p.chatId) && chatStatus(p.chatId).state === 'thinking';
    if (!working) p.later = false;
    e.btnLater.hidden = !working || (recording && !!rec.talk);
    e.btnLater.setAttribute('aria-pressed', String(!!p.later));
    e.btnLater.classList.toggle('on', !!p.later);
    renderSuggestion(p, recording);
}

/** Claude's guess at the next message of a chat ('' = none); the backend sends it after a turn and drops it at the next. */
export function setSuggestion(chatId, text) {
    if ((state.suggestions[chatId] || '') === text) return;
    if (text) state.suggestions[chatId] = text;
    else delete state.suggestions[chatId];
    const p = paneFor(chatId);
    if (p) renderSuggestion(p);
}

/** The guess the pane shows: only in the empty box, not while recording. @param {Pane} p */
function suggestionOf(p, recording = !!rec.recorder && rec.pane === p) {
    return (p.chatId && !p.el.text.value && !recording && state.suggestions[p.chatId]) || '';
}

/**
 * As in the Claude Code plugins: the guess stands greyed in the empty box as its placeholder, Tab or the arrow takes
 * it. The chat's own placeholder waits in data-plain (renderChatHeader). @param {Pane} p
 */
function renderSuggestion(p, recording = !!rec.recorder && rec.pane === p) {
    const e = p.el;
    const guess = suggestionOf(p, recording);
    e.text.placeholder = guess || e.text.dataset.plain || e.text.placeholder;
    e.text.classList.toggle('suggested', !!guess);
    e.text.title = guess;
    e.btnSuggest.hidden = !guess;
}

/** Puts the guess into the box to be changed or sent; false without one. @param {Pane} p */
export function acceptSuggestion(p) {
    const guess = suggestionOf(p);
    if (!guess) return false;
    p.el.text.value = guess;
    p.el.text.focus();
    p.el.text.setSelectionRange(guess.length, guess.length);
    textHeight(p);
    saveDraft(p);
    return true;
}
