// The tasks.md in a bot's folder, read for the panel "For you to do" (webapp/js/todos.js). Changes go to the bot as a
// job (agent.ts taskChange), because every such file has rules of its own (numbers, an overview with counts, a block
// of done ones with dates) that a writer here would break. The one exception is ticking a task off and on again
// (tickTask): the user wanted it instant and without a turn, so it only moves the task's lines and flips the box,
// and leaves the rest (overview, counts) for the bot's next pass. The parser is lenient: every `## `
// heading starts a block in the order of the file, every `- [ ]` / `- [x]` line in it is a task, blocks without one
// (an overview, an introduction) are left out. `- [/]` (also read: `- [~]`) is a task begun and not finished, which
// the board shows under "In progress" without a chat of its own (wish of the user, 2026-12-06); `[/]` as in Obsidian's
// task lists, and any Markdown viewer shows the line as it is. Marking it so is the second write here (markDoing).

import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Bot, PlanItem, Quadrant, TaskBlock, TaskItem } from '../../shared/protocol.ts';
import { readJson, writeJson } from './store.ts';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_TASKS = 2000;
export const TASK_TEXT_MAX = 20_000;

/** The file's name in the folder in any case, `tasks.md` before others; null without one. */
export function findTasksFile(folder: string): string | null {
    let names: string[];
    try {
        names = fs.readdirSync(folder);
    } catch {
        return null;
    }
    const found = names.filter((n) => n.toLowerCase() === 'tasks.md').sort((a, b) => Number(b === 'tasks.md') - Number(a === 'tasks.md'));
    for (const n of found) if (fs.statSync(path.join(folder, n), { throwIfNoEntry: false })?.isFile()) return n;
    return null;
}

// at the margin; an indented checkbox is a step of the task above
const TASK = /^ ?[-*+]\s+\[([ xX/~])\]\s*(.*)$/;
/** The box of a task line, whatever it holds. */
const BOX = /\[[ xX/~]\]/;
const HEADING = /^##\s+(.*?)\s*#*\s*$/;
const ANCHOR = /<a\s+id="[^"]*"\s*>\s*<\/a>\s*/gi;

/** The heading without the emoji in front and without an anchor. */
function blockName(heading: string): string {
    return heading.replace(ANCHOR, '').replace(/^[^\p{L}\p{N}[(]+/u, '').trim();
}

/**
 * The priority a block's heading stands for, 1 (critical) to 4 (low), German or English, by word or by the coloured
 * circle in front; undefined for a block like "Plans" or "Later". The file keeps its own words: only the app shows
 * the level in the user's language.
 */
export function blockPrio(heading: string): number | undefined {
    const h = heading.replace(ANCHOR, '').toLowerCase();
    const p = h.match(/(?:^|[^\p{L}\p{N}])p([1-4])(?![\p{L}\p{N}])/u);
    if (p) return Number(p[1]);
    const word = (re: string) => new RegExp(`(?:^|[^\\p{L}])(?:${re})(?![\\p{L}])`, 'u').test(h);
    if (h.includes('🔴') || word('kritisch|critical|urgent|dringend|blocker')) return 1;
    if (h.includes('🟠') || word('hoch|high|wichtig|important')) return 2;
    if (h.includes('🟡') || word('mittel|medium|normal')) return 3;
    if (h.includes('🟢') || word('niedrig|low|gering')) return 4;
    return undefined;
}

const ISO = /(\d{4})-(\d{2})-(\d{2})/;
const DOTTED = /(\d{1,2})\.(\d{1,2})\.(\d{4})/;
// "📅 2026-12-20" is what the bots write; "fällig (bis|am)", "due (by|on)" and the dotted date are read too
const DUE = new RegExp(`(?:📅\\s*|(?:fällig(?:\\s+(?:bis|am))?|due(?:\\s+(?:by|on))?)\\s*:?\\s*)(${ISO.source}|${DOTTED.source})`, 'iu');

/** "✅ 2026-12-06": the day a task was ticked off (written by tickTask and archiveTasks, as Obsidian Tasks does). */
const DONE_AT = /\s*✅\s*(\d{4}-\d{2}-\d{2})/u;

/** "👤 Name[, Name]" up to a due date, a comment or the end of the line. */
const WHO = /👤\s*([^📅✅<\n]+?)\s*(?=📅|✅|<!--|$)/u;

/**
 * "🎯 key[, key]" after the title, up to another marker, a dash or the end of the line: the goals of a goals.md the task
 * pays into. A 🎯 in front of a title, or with other words behind it, stays what it is.
 */
const AFTER = String.raw`(?=\s*(?:$|<!--|📅|✅|👤|🎯|🧭|fällig\b|due\b|(?:—|--)\s))`;
const GOALS = new RegExp(String.raw`(?<=\S)\s+🎯\s*([\p{L}\p{N}][\p{L}\p{N}_-]{0,23}(?:\s*,\s*[\p{L}\p{N}][\p{L}\p{N}_-]{0,23}){0,4})` + AFTER, 'iu');

/**
 * "🧭 A" after the title like a goal: the quadrant of the Eisenhower matrix (wish of the user, 2026-12-30). A letter, not
 * "Q1", which the goals use for quarters.
 */
const QUADRANT = new RegExp(String.raw`(?<=\S)\s+🧭\s*([A-D])` + AFTER, 'iu');

/** The goals or quadrant marker of a task's first line; none where only a number stands before it: that sign belongs to the title. */
function markerIn(first: string, marker: RegExp): RegExpMatchArray | null {
    const m = first.match(marker);
    return m && /\p{L}/u.test(first.slice(0, m.index)) ? m : null;
}

/** A task's due date as `YYYY-MM-DD` from its first line; undefined without one or for a date that does not exist. */
export function dueOf(first: string): string | undefined {
    const m = first.match(DUE);
    if (!m) return undefined;
    const iso = m[1].match(ISO);
    const dot = iso ? null : m[1].match(DOTTED);
    const [y, mo, d] = iso ? [iso[1], iso[2], iso[3]] : dot ? [dot[3], dot[2].padStart(2, '0'), dot[1].padStart(2, '0')] : [];
    if (!y) return undefined;
    const date = `${y}-${mo}-${d}`;
    const back = new Date(`${date}T00:00:00Z`);
    return !Number.isNaN(back.getTime()) && back.toISOString().slice(0, 10) === date ? date : undefined;
}

/** Number, tag, markers, priority marker, due date and title from a task's first line. */
function describe(first: string): Pick<TaskItem, 'num' | 'tag' | 'marks' | 'title' | 'prio' | 'due' | 'you' | 'todo' | 'who' | 'goals' | 'quadrant' | 'doneAt'> {
    let s = first.replace(ANCHOR, '').trim();
    const out: Pick<TaskItem, 'num' | 'tag' | 'marks' | 'title' | 'prio' | 'due' | 'you' | 'todo' | 'who' | 'goals' | 'quadrant' | 'doneAt'> = { title: '' };
    // a point of ask_user (todos.ts): the id in a hidden comment; any other comment goes too
    const todo = s.match(/<!--\s*todo:(\S+)/);
    if (todo) out.todo = todo[1];
    s = s.replace(/<!--[\s\S]*?-->/g, ' ').replace(/\s{2,}/g, ' ').trim();
    // "@du" / "@you": the task waits for the person, not the bot
    if (/(^|\s)@(?:du|you)(?=\s|$)/i.test(s)) {
        out.you = true;
        s = s.replace(/(^|\s)@(?:du|you)(?=\s|$)/gi, ' ').replace(/\s{2,}/g, ' ').trim();
    }
    const goals = markerIn(s, GOALS);
    if (goals) {
        out.goals = [...new Set(goals[1].split(/\s*,\s*/))];
        s = s.replace(GOALS, ' ').replace(/\s{2,}/g, ' ').trim();
    }
    const quadrant = markerIn(s, QUADRANT);
    if (quadrant) {
        out.quadrant = quadrant[1].toUpperCase() as Quadrant;
        s = s.replace(QUADRANT, ' ').replace(/\s{2,}/g, ' ').trim();
    }
    const doneAt = s.match(DONE_AT);
    if (doneAt) {
        out.doneAt = doneAt[1];
        s = s.replace(DONE_AT, ' ').replace(/\s{2,}/g, ' ').trim();
    }
    const due = dueOf(s);
    if (due) {
        out.due = due;
        s = s.replace(DUE, '').replace(/\s{2,}/g, ' ').trim();
    }
    // the people it is assigned to: "👤 Sven" or "👤 Sven, Anna" (wish of the user, 2026-12-05)
    const who = s.match(WHO);
    if (who) {
        const names = who[1].split(/\s*[,;]\s*/).map((x) => x.replace(/\*\*|__|`/g, '').trim().slice(0, 40)).filter(Boolean).slice(0, 5);
        if (names.length) out.who = names;
        s = s.replace(WHO, ' ').replace(/\s{2,}/g, ' ').trim();
    }
    const num = s.match(/^\*{0,2}#(\d+)\*{0,2}\s*/);
    if (num) {
        out.num = Number(num[1]);
        s = s.slice(num[0].length);
    }
    // markers between number and title: 🔁 ⏸ ⏳ and whatever else a file uses (🙋)
    const marks = s.match(/^(?:\p{Extended_Pictographic}️?\s*)+/u);
    if (marks) {
        out.marks = [...marks[0].matchAll(/\p{Extended_Pictographic}/gu)].map((x) => x[0]);
        s = s.slice(marks[0].length);
    }
    // a priority of its own, "!1" or "P2" in front of the title, outvotes the block (files without blocks by priority)
    const prio = s.match(/^(?:!|\*{0,2}P)([1-4])\*{0,2}\s+/);
    if (prio) {
        out.prio = Number(prio[1]);
        s = s.slice(prio[0].length);
    }
    const bold = s.match(/^\*\*(.+?)\*\*/);
    let title = bold ? bold[1] : s.split(/\s+—\s+|\s+--\s+/)[0];
    // a tag in front, `[UI]`, but not a link `[text](url)`
    const tag = title.match(/^\[([^\]]{1,24})\](?!\()\s*/);
    if (tag) {
        out.tag = tag[1];
        title = title.slice(tag[0].length);
    }
    out.title = title.replace(/\*\*|__|`/g, '').trim().slice(0, 200) || s.slice(0, 200);
    return out;
}

export interface ParsedTasks {
    blocks: TaskBlock[];
    /** Full text of every task by key, Markdown without anchors. */
    texts: Map<string, string>;
}

export function parseTasks(text: string): ParsedTasks {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/);
    const blocks: TaskBlock[] = [];
    const texts = new Map<string, string>();
    const used = new Set<string>();
    let block: TaskBlock = { name: '', done: false, tasks: [] };
    let current: { item: TaskItem; body: string[] } | null = null;
    let count = 0;
    let fence = false;

    const finish = () => {
        if (!current) return;
        texts.set(current.item.key, current.body.join('\n').replace(ANCHOR, '').trim().slice(0, TASK_TEXT_MAX));
        current = null;
    };
    const close = () => {
        finish();
        if (block.tasks.length) {
            block.done = /erledigt|done|completed|✅/i.test(block.name) || block.tasks.every((x) => x.checked);
            blocks.push(block);
        }
    };

    lines.forEach((line, i) => {
        if (/^\s*```/.test(line)) fence = !fence;
        const h = !fence && line.match(HEADING);
        if (h) {
            close();
            const prio = blockPrio(h[1]);
            block = { name: blockName(h[1]), done: false, tasks: [], ...(prio ? { prio } : {}) };
            return;
        }
        const m = !fence && count < MAX_TASKS ? line.match(TASK) : null;
        if (m) {
            finish();
            const d = describe(m[2]);
            let key = d.num ? `#${d.num}` : createHash('sha1').update(d.title).digest('hex').slice(0, 10);
            for (let n = 2; used.has(key); n++) key = `${key.replace(/~\d+$/, '')}~${n}`;
            used.add(key);
            const prio = d.prio ?? block.prio;
            const doing = m[1] === '/' || m[1] === '~';
            const item: TaskItem = { key, line: i + 1, checked: m[1] === 'x' || m[1] === 'X', ...(doing ? { doing } : {}), ...d, ...(prio ? { prio } : {}) };
            block.tasks.push(item);
            current = { item, body: [m[2]] };
            count++;
            return;
        }
        if (!current) return;
        // indented lines and blank lines belong to the task; a line at the margin ends it
        if (fence || line.trim() === '' || /^\s/.test(line)) current.body.push(line);
        else finish();
    });
    close();
    return { blocks, texts };
}

const DONE_NAME = /erledigt|done|completed|✅/i;

/** The `## ` headings outside code blocks: index in `lines` and name. */
function headings(lines: string[]): { at: number; name: string }[] {
    const out: { at: number; name: string }[] = [];
    let fence = false;
    lines.forEach((line, i) => {
        if (/^\s*```/.test(line)) fence = !fence;
        const h = !fence && line.match(HEADING);
        if (h) out.push({ at: i, name: blockName(h[1]) });
    });
    return out;
}

/** Where a new first task of the block at heading `h` goes: before its first task, else after the heading's blank lines. */
function topOf(lines: string[], h: number): number {
    const next = headings(lines).find((x) => x.at > h)?.at ?? lines.length;
    for (let i = h + 1; i < next; i++) if (TASK.test(lines[i])) return i;
    let i = h + 1;
    while (i < next && lines[i].trim() === '') i++;
    return i;
}

/** The lines of the task starting at index `start`: its first line, its indented ones, no blank lines at the end. */
function spanOf(lines: string[], start: number): [number, number] {
    let end = start + 1;
    while (end < lines.length && (lines[end].trim() === '' || /^\s/.test(lines[end])) && !TASK.test(lines[end])) end++;
    while (end > start + 1 && lines[end - 1].trim() === '') end--;
    return [start, end];
}

/** Today on this machine as `YYYY-MM-DD`. */
export function today(now = new Date()): string {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** The first line of a task with "✅ day" at its end (before a hidden comment); one that has a date keeps it. */
function stamp(first: string, day: string): string {
    if (DONE_AT.test(first)) return first;
    const c = first.search(/\s*<!--/);
    return c < 0 ? `${first.trimEnd()} ✅ ${day}` : `${first.slice(0, c).trimEnd()} ✅ ${day}${first.slice(c)}`;
}

/**
 * Ticks the task `key` off (into the top of the block of done ones) or on again (into the top of `back`, the block it
 * came from, else the first open block). Without such a block the box flips where the task is. Returns the new text
 * and the block it left; null if there is no such task.
 */
export function tickTask(text: string, key: string, done: boolean, back = '', day = today()): { text: string; from: string } | null {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const parsed = parseTasks(text);
    const block = parsed.blocks.find((b) => b.tasks.some((x) => x.key === key));
    const item = block?.tasks.find((x) => x.key === key);
    if (!block || !item) return null;
    const [start, end] = spanOf(lines, item.line - 1);
    const task = lines.slice(start, end);
    task[0] = task[0].replace(BOX, done ? '[x]' : '[ ]');
    // the day it was ticked off, so it moves to the tasks-done.md after ARCHIVE_DAYS (wish of the user, 2026-12-06)
    task[0] = done ? stamp(task[0], day) : task[0].replace(DONE_AT, '');
    const all = headings(lines);
    const firstOpen = parsed.blocks.find((b) => !b.done)?.name;
    const target = done
        ? all.find((x) => DONE_NAME.test(x.name))
        : all.find((x) => x.name === back && !DONE_NAME.test(x.name)) ?? all.find((x) => firstOpen !== undefined && x.name === firstOpen);
    const owner = all.findLast((x) => x.at < start);
    if (!target || target.at === owner?.at) {
        lines.splice(start, end - start, ...task);
        return { text: lines.join(nl), from: block.name };
    }
    lines.splice(start, end - start);
    const h = headings(lines).find((x) => x.name === target.name && (target.at < start ? x.at === target.at : x.at === target.at - (end - start)));
    if (!h) return null;
    lines.splice(topOf(lines, h.at), 0, ...task);
    return { text: lines.join(nl), from: block.name };
}

/**
 * Marks the open task `key` as begun (`[/]`) or open again (`[ ]`), where it stands; the board's "In progress" without a
 * chat. Null if there is no such task or it is done.
 */
export function markDoing(text: string, key: string, doing: boolean): string | null {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const item = parseTasks(text).blocks.flatMap((b) => b.tasks).find((x) => x.key === key);
    if (!item || item.checked) return null;
    lines[item.line - 1] = lines[item.line - 1].replace(BOX, doing ? '[/]' : '[ ]');
    return lines.join(nl);
}

/**
 * Sets the goals of the task `key` ("🎯 key, key") where it stands, before its other markers; [] takes them away. Written
 * here like the box, not by the bot: it is one marker, and the rest of the line stays. Null if there is no such task.
 */
export function setGoals(text: string, key: string, goals: string[]): string | null {
    return setMarker(text, key, GOALS, goals.length ? `🎯 ${goals.join(', ')}` : '');
}

/** Sets the quadrant of the task `key` ("🧭 A"), '' takes it away; as setGoals. */
export function setQuadrant(text: string, key: string, quadrant: Quadrant | ''): string | null {
    return setMarker(text, key, QUADRANT, quadrant && `🧭 ${quadrant}`);
}

function setMarker(text: string, key: string, marker: RegExp, value: string): string | null {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const item = parseTasks(text).blocks.flatMap((b) => b.tasks).find((x) => x.key === key);
    if (!item) return null;
    const line = lines[item.line - 1];
    const box = line.match(/^ ?[-*+]\s+\[[^\]]\]\s*/)?.[0] ?? '';
    const rest = line.slice(box.length);
    const first = (markerIn(rest, marker) ? rest.replace(marker, '') : rest).trimEnd();
    if (!value) lines[item.line - 1] = box + first;
    else {
        // before the markers at the end of the line; one in front of the title or in its text is not such a place
        const at = first.match(/(?:\s*(?:📅\s*[\d.-]+|✅\s*[\d-]+|🧭\s*[A-D]|👤[^📅✅👤<]*|<!--(?:(?!-->)[\s\S])*-->))+$/iu)?.index ?? first.length;
        lines[item.line - 1] = `${box}${first.slice(0, at)} ${value}${first.slice(at)}`;
    }
    return lines.join(nl);
}

/**
 * Takes the task `key` out of the file with its indented lines (wish of the user, 2026-12-04: deleting needs no bot,
 * like ticking). An overview elsewhere in the file stays as it is. Null if there is no such task.
 */
export function removeTask(text: string, key: string): string | null {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const item = parseTasks(text).blocks.flatMap((b) => b.tasks).find((x) => x.key === key);
    if (!item) return null;
    const [start, end] = spanOf(lines, item.line - 1);
    lines.splice(start, end - start);
    // its line in an overview goes too ("- [**#6**](#t6) …"): a bot finding the task listed there but gone below took
    // it for lost and wrote it back (Dashboard Nick, 2026-12-07)
    if (item.num) {
        const listed = new RegExp(String.raw`^\s*[-*+]\s+\[\*{0,2}#${item.num}\*{0,2}\]\(#[^)]*\)`);
        for (let i = lines.length - 1; i >= 0; i--) if (listed.test(lines[i]) && !TASK.test(lines[i])) lines.splice(i, 1);
    }
    return lines.join(nl);
}

// ------------------------------------------------------------------ tasks-done.md
// Ticked tasks move out of the tasks.md once they are ARCHIVE_DAYS old (wish of the user, 2026-12-06), into a
// tasks-done.md beside it with a block per month, newest month first, so the tasks.md stays short and a bot reading it
// for a job reads no history. The backend moves them itself, like a tick; a ticked task without a date gets today's.

export const ARCHIVE_NAME = 'tasks-done.md';
export const ARCHIVE_DAYS = 14;

/** The day `days` before `day`, both `YYYY-MM-DD`. */
function daysBefore(day: string, days: number): string {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - days);
    return d.toISOString().slice(0, 10);
}

/** Words of a new tasks-done.md: its title and the line below it. */
export interface ArchiveWords {
    title: string;
    intro: string;
}

/**
 * Moves the ticked tasks of `text` that were ticked off `days` or more before `day` into `archive` (the tasks-done.md,
 * '' for a new one), with their indented lines; a ticked task without a date gets `day`. Null when nothing changes.
 */
export function archiveTasks(text: string, archive: string, day: string, words: ArchiveWords, days = ARCHIVE_DAYS): { text: string; archive: string; moved: number; stamped: number } | null {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    const cutoff = daysBefore(day, days);
    const ticked = parseTasks(text).blocks.flatMap((b) => b.tasks).filter((x) => x.checked).sort((a, b) => b.line - a.line);
    const moving: { lines: string[]; at: string }[] = [];
    let stamped = 0;
    // from the bottom, so the lines above keep their numbers
    for (const x of ticked) {
        const [start, end] = spanOf(lines, x.line - 1);
        if (!x.doneAt) {
            lines[start] = stamp(lines[start], day);
            stamped++;
        } else if (x.doneAt <= cutoff) {
            moving.unshift({ lines: lines.slice(start, end), at: x.doneAt });
            lines.splice(start, end - start);
            // no run of blank lines where it was
            while (start > 0 && start < lines.length && lines[start - 1].trim() === '' && lines[start].trim() === '') lines.splice(start, 1);
        }
    }
    if (!moving.length && !stamped) return null;
    return { text: lines.join(nl), archive: moving.length ? fileInto(archive, moving, words, nl) : archive, moved: moving.length, stamped };
}

/** The tasks into the tasks-done.md, each at the top of the block of its month (`## 2026-12`), made where missing. */
function fileInto(archive: string, moving: { lines: string[]; at: string }[], words: ArchiveWords, fallbackNl: string): string {
    const nl = archive.includes('\r\n') ? '\r\n' : archive ? '\n' : fallbackNl;
    const al = (archive.replace(/^\uFEFF/, '').trim() ? archive.replace(/^\uFEFF/, '') : `# ${words.title}${nl}${nl}${words.intro}${nl}`).split(/\r?\n/);
    const months = [...new Set(moving.map((m) => m.at.slice(0, 7)))];
    for (const month of months) {
        const tasks = moving.filter((m) => m.at.slice(0, 7) === month).flatMap((m) => m.lines);
        const h = headings(al).find((x) => x.name === month);
        if (h) {
            al.splice(topOf(al, h.at), 0, ...tasks);
            continue;
        }
        // a new month before the first older one, else at the end
        const later = headings(al).find((x) => /^\d{4}-\d{2}$/.test(x.name) && x.name < month);
        if (later) al.splice(later.at, 0, `## ${month}`, '', ...tasks, '');
        else {
            while (al.length && al[al.length - 1].trim() === '') al.pop();
            al.push('', `## ${month}`, '', ...tasks, '');
        }
    }
    return al.join(nl);
}

/** Writes a file whole and renames it into place, so a bot reading it meanwhile never sees half of it. */
function writeWhole(abs: string, text: string): void {
    const tmp = `${abs}.${randomBytes(3).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, abs);
}

/** The tasks-done.md beside the bot's tasks.md, in any case; null without one. */
function findArchive(folder: string): string | null {
    try {
        return fs.readdirSync(folder).find((n) => n.toLowerCase() === ARCHIVE_NAME) ?? null;
    } catch {
        return null;
    }
}

/** Moves the bot's old ticked tasks into its tasks-done.md (archiveTasks); the number moved, 0 when nothing changed. */
export function archiveTasksFile(bot: Bot, words: ArchiveWords, day = today()): number {
    const name = findTasksFile(bot.folder);
    if (!name) return 0;
    const abs = path.join(bot.folder, name);
    if (fs.statSync(abs).size > MAX_BYTES) return 0;
    const archiveAbs = path.join(bot.folder, findArchive(bot.folder) ?? ARCHIVE_NAME);
    const archive = fs.existsSync(archiveAbs) ? fs.readFileSync(archiveAbs, 'utf8') : '';
    const r = archiveTasks(fs.readFileSync(abs, 'utf8'), archive, day, words);
    if (!r) return 0;
    // the archive first: a crash in between leaves a task twice, never none
    if (r.moved) writeWhole(archiveAbs, r.archive);
    writeWhole(abs, r.text);
    return r.moved;
}

/** At most this many tasks of the tasks-done.md go to the app, the newest month first. */
const ARCHIVE_SHOWN = 500;
const ARCHIVE_TEXT_MAX = 2000;

/** The bot's tasks-done.md for the search: its tasks, newest month first, with their texts (shortened). */
export function readArchive(bot: Bot): { file?: string; tasks: TaskItem[]; texts: Record<string, string> } {
    const name = findArchive(bot.folder);
    if (!name) return { tasks: [], texts: {} };
    const abs = path.join(bot.folder, name);
    if ((fs.statSync(abs, { throwIfNoEntry: false })?.size ?? MAX_BYTES + 1) > MAX_BYTES) return { file: name, tasks: [], texts: {} };
    const parsed = parseTasks(fs.readFileSync(abs, 'utf8'));
    const tasks = parsed.blocks.flatMap((b) => b.tasks).slice(0, ARCHIVE_SHOWN);
    const texts = Object.fromEntries(tasks.map((x) => [x.key, (parsed.texts.get(x.key) ?? '').slice(0, ARCHIVE_TEXT_MAX)]));
    return { file: name, tasks, texts };
}

const ORIGIN = 'tasks-origin.json';

/** Deletes a task of the bot's tasks.md in the file itself, written whole like a tick. */
export function removeTaskFile(bot: Bot, key: string): boolean {
    const name = findTasksFile(bot.folder);
    if (!name) return false;
    const abs = path.join(bot.folder, name);
    const text = removeTask(fs.readFileSync(abs, 'utf8'), key);
    if (text === null) return false;
    writeWhole(abs, text);
    const origin = readJson<Record<string, string>>(ORIGIN, {});
    const id = `${bot.id}|${key}`;
    if (id in origin) {
        delete origin[id];
        writeJson(ORIGIN, origin);
    }
    return true;
}

/** Marks a task of the bot's tasks.md as begun or open again (markDoing); false if there is no such open task. */
export function markDoingFile(bot: Bot, key: string, doing: boolean): boolean {
    const name = findTasksFile(bot.folder);
    if (!name) return false;
    const abs = path.join(bot.folder, name);
    const r = markDoing(fs.readFileSync(abs, 'utf8'), key, doing);
    if (r === null) return false;
    writeWhole(abs, r);
    return true;
}

/** Sets the goals of a task of the bot's tasks.md (setGoals); false if there is no such task. */
export function setGoalsFile(bot: Bot, key: string, goals: string[]): boolean {
    return changeFile(bot, (text) => setGoals(text, key, goals));
}

/** Sets the quadrant of a task of the bot's tasks.md (setQuadrant); false if there is no such task. */
export function setQuadrantFile(bot: Bot, key: string, quadrant: Quadrant | ''): boolean {
    return changeFile(bot, (text) => setQuadrant(text, key, quadrant));
}

function changeFile(bot: Bot, change: (text: string) => string | null): boolean {
    const name = findTasksFile(bot.folder);
    if (!name) return false;
    const abs = path.join(bot.folder, name);
    const r = change(fs.readFileSync(abs, 'utf8'));
    if (r === null) return false;
    writeWhole(abs, r);
    return true;
}

/** Ticks a task of the bot's tasks.md in the file itself; remembers the block it left, so unticking finds it again. */
export function tickTaskFile(bot: Bot, key: string, done: boolean): boolean {
    const name = findTasksFile(bot.folder);
    if (!name) return false;
    const abs = path.join(bot.folder, name);
    const origin = readJson<Record<string, string>>(ORIGIN, {});
    const id = `${bot.id}|${key}`;
    const r = tickTask(fs.readFileSync(abs, 'utf8'), key, done, origin[id] ?? '');
    if (!r) return false;
    writeWhole(abs, r.text);
    if (done) origin[id] = r.from;
    else delete origin[id];
    writeJson(ORIGIN, origin);
    return true;
}

export interface TasksRead {
    /** The file's name in the folder; missing without a file. */
    file?: string;
    mtime?: string;
    blocks: TaskBlock[];
    texts: Map<string, string>;
}

/** The bot's tasks.md, parsed; empty without one or when it is too big. */
export function readTasks(bot: Bot): TasksRead {
    const name = findTasksFile(bot.folder);
    if (!name) return { blocks: [], texts: new Map() };
    const abs = path.join(bot.folder, name);
    const st = fs.statSync(abs);
    const mtime = st.mtime.toISOString();
    if (st.size > MAX_BYTES) return { file: name, mtime, blocks: [], texts: new Map() };
    const parsed = parseTasks(fs.readFileSync(abs, 'utf8'));
    // a task ticked off here keeps the priority of the block it came from, so the board can still sort it by that
    const origin = readJson<Record<string, string>>(ORIGIN, {});
    for (const b of parsed.blocks) {
        if (!b.done) continue;
        for (const x of b.tasks) {
            const from = x.prio ? undefined : origin[`${bot.id}|${x.key}`];
            const prio = from !== undefined ? blockPrio(from) : undefined;
            if (prio) x.prio = prio;
        }
    }
    return { file: name, mtime, ...parsed };
}

/** When the file changed last, without reading it; '' without one. */
export function tasksMtime(bot: Bot): string {
    const name = findTasksFile(bot.folder);
    if (!name) return '';
    return fs.statSync(path.join(bot.folder, name), { throwIfNoEntry: false })?.mtime.toISOString() ?? '';
}

// ------------------------------------------------------------------ plans (.claude/plans/)
// The plans of a bot's folder are listed under "Plans" in the tab "Tasks" (wish of the user, 2026-12-10), read from the
// folder, nothing written into the tasks.md. A plan counts as done when a "Status:" line near its top says so (done,
// erledigt, abgeschlossen ...); "Done" on the board writes that line. A plan that is a folder shows its main file.

const PLANS_DIR = '.claude/plans';
const PLANS_MAX = 300;
/** Lines read from a plan's top for its title and status. */
const PLAN_HEAD = 25;
const STATUS = /^\s*(?:[-*]\s*)?\**\s*status\s*\**\s*:\s*\**\s*(.*)$/i;
const STATUS_DONE = /^(?:done|completed|implemented|finished|closed|obsolete|superseded|dropped|erledigt|abgeschlossen|umgesetzt|fertig|verworfen|überholt)\b/i;

/** The main file of a plan that is a folder: README, plan, index, else its first `.md`; null without one. */
function planMain(dir: string): string | null {
    let names: string[];
    try {
        names = fs.readdirSync(dir).filter((n) => n.toLowerCase().endsWith('.md')).sort();
    } catch {
        return null;
    }
    return names.find((n) => /^(readme|plan|index)\.md$/i.test(n)) ?? names[0] ?? null;
}

/** Title and status from the top of a plan. */
export function planHead(text: string, name: string): { title: string; done: boolean } {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/).slice(0, PLAN_HEAD);
    const heading = lines.find((l) => /^#\s+\S/.test(l));
    const title = heading ? heading.replace(/^#\s+/, '').replace(/[*_`]/g, '').trim() : name.replace(/\.md$/i, '').replace(/^\d{4}-\d{2}-\d{2}-?/, '').replace(/-/g, ' ');
    let done = false;
    for (const l of lines) {
        const m = l.match(STATUS);
        if (m) {
            done = STATUS_DONE.test(m[1].replace(/[*_`]/g, '').trim());
            break;
        }
    }
    return { title: title.slice(0, 200) || name, done };
}

/** The plans of the bot's folder, newest first (by the date in the name, then the name). */
export function readPlans(bot: Bot): PlanItem[] {
    const dir = path.join(bot.folder, PLANS_DIR);
    let entries: fs.Dirent[];
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
        return [];
    }
    const out: PlanItem[] = [];
    for (const e of entries) {
        let rel = '';
        if (e.isFile() && e.name.toLowerCase().endsWith('.md')) rel = e.name;
        else if (e.isDirectory() && !e.name.startsWith('.')) {
            const main = planMain(path.join(dir, e.name));
            if (main) rel = `${e.name}/${main}`;
        }
        if (!rel) continue;
        let text = '';
        try {
            const fd = fs.openSync(path.join(dir, rel), 'r');
            const buf = Buffer.alloc(8192);
            const n = fs.readSync(fd, buf, 0, buf.length, 0);
            fs.closeSync(fd);
            text = buf.subarray(0, n).toString('utf8');
        } catch {
            continue;
        }
        const date = e.name.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
        out.push({ file: `${PLANS_DIR}/${rel}`, ...planHead(text, e.name), ...(date ? { date } : {}) });
    }
    return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.file.localeCompare(b.file)).slice(0, PLANS_MAX);
}

/** The plan's text with its "Status:" line set to `mark` (replaced near the top, else put below the title). */
export function markPlan(text: string, mark: string): string {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const at = lines.slice(0, PLAN_HEAD).findIndex((l) => STATUS.test(l));
    if (at >= 0) {
        lines[at] = mark;
        return lines.join(nl);
    }
    const h = lines.slice(0, PLAN_HEAD).findIndex((l) => /^#\s+\S/.test(l));
    if (h < 0) return [mark, '', ...lines].join(nl);
    lines.splice(h + 1, 0, '', mark);
    return lines.join(nl);
}

/** Marks a plan of the bot's folder done or open again; false when there is no such plan. */
export function markPlanFile(bot: Bot, file: string, done: boolean, marks: { done: string; open: string }): boolean {
    const plans = path.resolve(bot.folder, PLANS_DIR);
    const abs = path.resolve(bot.folder, file);
    if (!abs.startsWith(plans + path.sep) || !fs.existsSync(abs)) return false;
    writeWhole(abs, markPlan(fs.readFileSync(abs, 'utf8'), done ? marks.done : marks.open));
    return true;
}
