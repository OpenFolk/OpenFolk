// The tasks.md in a bot's folder, read for the panel "For you to do" (webapp/js/todos.js). Changes go to the bot as a
// job (agent.ts taskChange), because every such file has rules of its own (numbers, an overview with counts, a block
// of done ones with dates) that a writer here would break. The one exception is ticking a task off and on again
// (tickTask): the user wanted it instant and without a turn, so it only moves the task's lines and flips the box,
// and leaves the rest (overview, counts) for the bot's next pass. The parser is lenient: every `## `
// heading starts a block in the order of the file, every `- [ ]` / `- [x]` line in it is a task, blocks without one
// (an overview, an introduction) are left out.

import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Bot, TaskBlock, TaskItem } from '../../shared/protocol.ts';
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
const TASK = /^ ?[-*+]\s+\[([ xX])\]\s*(.*)$/;
const HEADING = /^##\s+(.*?)\s*#*\s*$/;
const ANCHOR = /<a\s+id="[^"]*"\s*>\s*<\/a>\s*/gi;

/** The heading without the emoji in front and without an anchor. */
function blockName(heading: string): string {
    return heading.replace(ANCHOR, '').replace(/^[^\p{L}\p{N}[(]+/u, '').trim();
}

/** Number, tag, markers and title from a task's first line. */
function describe(first: string): Pick<TaskItem, 'num' | 'tag' | 'marks' | 'title'> {
    let s = first.replace(ANCHOR, '').trim();
    const out: Pick<TaskItem, 'num' | 'tag' | 'marks' | 'title'> = { title: '' };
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
            block = { name: blockName(h[1]), done: false, tasks: [] };
            return;
        }
        const m = !fence && count < MAX_TASKS ? line.match(TASK) : null;
        if (m) {
            finish();
            const d = describe(m[2]);
            let key = d.num ? `#${d.num}` : createHash('sha1').update(d.title).digest('hex').slice(0, 10);
            for (let n = 2; used.has(key); n++) key = `${key.replace(/~\d+$/, '')}~${n}`;
            used.add(key);
            const item: TaskItem = { key, line: i + 1, checked: m[1] !== ' ', ...d };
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

/**
 * Ticks the task `key` off (into the top of the block of done ones) or on again (into the top of `back`, the block it
 * came from, else the first open block). Without such a block the box flips where the task is. Returns the new text
 * and the block it left; null if there is no such task.
 */
export function tickTask(text: string, key: string, done: boolean, back = ''): { text: string; from: string } | null {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const parsed = parseTasks(text);
    const block = parsed.blocks.find((b) => b.tasks.some((x) => x.key === key));
    const item = block?.tasks.find((x) => x.key === key);
    if (!block || !item) return null;
    const start = item.line - 1;
    let end = start + 1;
    while (end < lines.length && (lines[end].trim() === '' || /^\s/.test(lines[end])) && !TASK.test(lines[end])) end++;
    while (end > start + 1 && lines[end - 1].trim() === '') end--;
    const task = lines.slice(start, end);
    task[0] = task[0].replace(/\[[ xX]\]/, done ? '[x]' : '[ ]');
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

const ORIGIN = 'tasks-origin.json';

/** Ticks a task of the bot's tasks.md in the file itself; remembers the block it left, so unticking finds it again. */
export function tickTaskFile(bot: Bot, key: string, done: boolean): boolean {
    const name = findTasksFile(bot.folder);
    if (!name) return false;
    const abs = path.join(bot.folder, name);
    const origin = readJson<Record<string, string>>(ORIGIN, {});
    const id = `${bot.id}|${key}`;
    const r = tickTask(fs.readFileSync(abs, 'utf8'), key, done, origin[id] ?? '');
    if (!r) return false;
    // written whole and renamed into place, so a bot reading it meanwhile never sees half a file
    const tmp = `${abs}.${randomBytes(3).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, r.text);
    fs.renameSync(tmp, abs);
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
    return { file: name, mtime, ...parseTasks(fs.readFileSync(abs, 'utf8')) };
}

/** When the file changed last, without reading it; '' without one. */
export function tasksMtime(bot: Bot): string {
    const name = findTasksFile(bot.folder);
    if (!name) return '';
    return fs.statSync(path.join(bot.folder, name), { throwIfNoEntry: false })?.mtime.toISOString() ?? '';
}
