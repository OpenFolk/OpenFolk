// "For you to do": what a bot needs from the person (load an extension, enter a token, a review), made with the tool
// ask_user. Since 2026-12-04 (wish of the user: one place for every task) such a point is a task of the bot's tasks.md,
// marked "@du" / "@you", with what the backend needs to route the answer in an HTML comment the Markdown view hides:
//
//   - [ ] @you **Load the hub extension** <!-- todo:todo-1a2b3c4d bot:hub chat:hub~w2 at:2026-12-04T09:00:00.000Z waits -->
//     1. chrome://extensions
//     🔗 https://hub.example.com/ext
//
// The machine the bot runs on reads its points from the file; answering ticks the task (with the answer as a line
// below it), dropping takes it out. The file travels between machines with the repository like any other task, so
// there is no sync of its own; the old todos.json is moved into the files once (migrateTodos) and then put aside.

import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Bot, Todo } from '../../shared/protocol.ts';
import { findBot, loadBots } from './bots.ts';
import { config } from './config.ts';
import { t } from './i18n.ts';
import { accountPath, readJson } from './store.ts';
import { findTasksFile, parseTasks, readTasks, removeTaskFile, tickTaskFile, type TasksRead } from './tasks-file.ts';

export const TODOS_PER_BOT = 10;
export const TODOS_PER_ACCOUNT = 50;
export const TODO_LIMITS = { title: 160, steps: 4000, link: 500, answer: 500 };

/** The comment that makes a task a point of ask_user; group 1 the id, group 2 the rest. */
export const TODO_META = /<!--\s*todo:(\S+)([^>]*?)-->/;

interface Meta {
    id: string;
    bot?: string;
    chat?: string;
    at?: string;
    waits: boolean;
    from?: string;
}

function readMeta(line: string): Meta | null {
    const m = line.match(TODO_META);
    if (!m) return null;
    const out: Meta = { id: m[1], waits: false };
    for (const word of m[2].trim().split(/\s+/)) {
        const [k, ...v] = word.split(':');
        const val = v.join(':');
        if (k === 'waits') out.waits = true;
        else if (k === 'bot' || k === 'chat' || k === 'at' || k === 'from') out[k] = val;
    }
    return out;
}

/** Bots whose points this machine keeps: the ones placed here, and those without a machine yet. */
function botsHere(): Bot[] {
    return loadBots().filter((b) => !b.machine || b.machine === config.machine);
}

/** A task with the comment, turned into the point the apps know; null for any other task. */
function todoOf(bot: Bot, r: TasksRead, key: string, checked: boolean): Todo | null {
    const body = r.texts.get(key) ?? '';
    const [first = '', ...rest] = body.split(/\r?\n/);
    const meta = readMeta(first);
    if (!meta || (meta.bot && meta.bot !== bot.id)) return null;
    const lines = rest.map((l) => l.replace(/^ {1,4}/, ''));
    let link: string | undefined;
    let answer: string | undefined;
    const steps: string[] = [];
    for (const l of lines) {
        const ln = l.match(/^🔗\s*(\S+)\s*$/);
        const an = l.match(/^↳\s*[^:]{1,20}:\s*(.*)$/);
        if (ln && !link) link = ln[1];
        else if (an) answer = an[1];
        else steps.push(l);
    }
    const title = first.replace(TODO_META, '').replace(/(^|\s)@(?:du|you)(?=\s|$)/i, ' ').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
    const at = meta.at && !Number.isNaN(Date.parse(meta.at)) ? meta.at : new Date(0).toISOString();
    const [obot, ...ochat] = (meta.from ?? '').split('@');
    return {
        id: meta.id, botId: bot.id, chatId: meta.chat || bot.id, title, steps: steps.join('\n').trim(),
        ...(link ? { link } : {}), ...(meta.waits ? { blocks: true } : {}),
        ...(meta.from && obot && ochat.length ? { origin: { botId: obot, chatId: ochat.join('@') } } : {}),
        state: checked ? 'done' : 'open', ...(answer ? { answer } : {}), createdAt: at, updatedAt: at,
    };
}

/** Every point in the tasks.md of the bots kept here, open and answered ones, in the order they were made. */
export function allTodos(bots: Bot[] = botsHere()): Todo[] {
    const out: Todo[] = [];
    const seen = new Set<string>();
    for (const bot of bots) {
        let r: TasksRead;
        try {
            r = readTasks(bot);
        } catch {
            continue;
        }
        for (const b of r.blocks) for (const x of b.tasks) {
            if (!x.todo) continue;
            const todo = todoOf(bot, r, x.key, x.checked || b.done);
            if (todo && !seen.has(todo.id)) {
                seen.add(todo.id);
                out.push(todo);
            }
        }
    }
    return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** The open points, for the apps' list and the checks before ticking a task off. */
export function loadTodos(bots?: Bot[]): Todo[] {
    return allTodos(bots).filter((x) => x.state === 'open');
}

export class TodoError extends Error {}

/** Text for the file: no comment markers, which would end or open the hidden part. Repeated until nothing is left,
 *  since removing one marker can join the pieces around it into a new one ("<<!--!--"); "--!>" ends a comment too. */
export function plain(s: string): string {
    for (let prev = ''; prev !== s;) { prev = s; s = s.replace(/<!--|--!?>/g, ''); }
    return s;
}

/** The task's lines: marker, bold title, the comment, the steps and the link indented below. */
function linesOf(todo: Todo): string[] {
    const meta = [`todo:${todo.id}`, `bot:${todo.botId}`, `chat:${todo.chatId}`, `at:${todo.createdAt}`, ...(todo.blocks ? ['waits'] : []),
        ...(todo.origin ? [`from:${todo.origin.botId}@${todo.origin.chatId}`] : [])].join(' ');
    const title = plain(todo.title).replace(/\*/g, '');
    const out = [`- [ ] ${t('todos.marker')} **${title}** <!-- ${meta} -->`];
    for (const l of plain(todo.steps).split(/\r?\n/)) out.push(l.trim() ? `  ${l}` : '');
    while (out.length > 1 && out[out.length - 1] === '') out.pop();
    if (todo.link) out.push(`  🔗 ${todo.link}`);
    return out;
}

const TASK_LINE = /^ ?[-*+]\s+\[[ xX]\]/;
const HEADING = /^##\s+/;

/**
 * Puts the task's lines into the text: right below the task `after` (the task the asking chat works on), else at
 * the top of the first block that is not the done one, else into a new block at the end.
 */
export function insertTodo(text: string, lines: string[], after?: string): string {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const all = text.split(/\r?\n/);
    // a file without a final newline gets one, so the block ends cleanly
    if (all.length && all[all.length - 1] !== '') all.push('');
    let fence = false;
    const heads: { at: number; done: boolean }[] = [];
    all.forEach((line, i) => {
        if (/^\s*```/.test(line)) fence = !fence;
        if (fence) return;
        if (HEADING.test(line)) heads.push({ at: i, done: /erledigt|done|completed|✅/i.test(line) });
    });
    if (after) {
        const parsed = readTasksText(text);
        const item = parsed.find((x) => x.key === after);
        if (item) {
            let end = item.line;
            while (end < all.length && (all[end].trim() === '' || /^\s/.test(all[end])) && !TASK_LINE.test(all[end])) end++;
            while (end > item.line && all[end - 1].trim() === '') end--;
            all.splice(end, 0, ...lines);
            return all.join(nl);
        }
    }
    const open = heads.find((h) => !h.done);
    if (open) {
        const next = heads.find((h) => h.at > open.at)?.at ?? all.length;
        let i = open.at + 1;
        for (let j = open.at + 1; j < next; j++) if (TASK_LINE.test(all[j])) { i = j; break; }
        if (i === open.at + 1) {
            while (i < next && all[i].trim() === '') i++;
            if (i >= next || !TASK_LINE.test(all[i])) {
                // a block with text but no task yet: after its text
                i = next;
                while (i > open.at + 1 && all[i - 1].trim() === '') i--;
                all.splice(i, 0, '', ...lines);
                return all.join(nl);
            }
        }
        all.splice(i, 0, ...lines);
        return all.join(nl);
    }
    while (all.length && all[all.length - 1] === '') all.pop();
    all.push(...(all.length ? [''] : []), `## ${t('todos.openBlock')}`, '', ...lines, '');
    return all.join(nl);
}

/** The tasks of a text, flat. */
function readTasksText(text: string) {
    return parseTasks(text).blocks.flatMap((b) => b.tasks);
}

/** A new open point of a bot, written into its tasks.md (made with a heading if the folder has none); refused over the limits. */
export function addTodo(input: Omit<Todo, 'id' | 'state' | 'createdAt' | 'updatedAt'>, now = new Date()): Todo {
    const bot = findBot(input.botId);
    if (!bot) throw new TodoError(`No bot ${input.botId}.`);
    const open = loadTodos();
    if (open.filter((x) => x.botId === input.botId).length >= TODOS_PER_BOT) throw new TodoError(`You have ${TODOS_PER_BOT} open points already; wait until the user has dealt with them.`);
    if (open.length >= TODOS_PER_ACCOUNT) throw new TodoError('The list of the account is full; wait until the user has dealt with it.');
    let link = '';
    if (input.link) {
        let u: URL;
        try {
            u = new URL(input.link);
        } catch {
            throw new TodoError(`Not an address: ${input.link}`);
        }
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new TodoError(`Only http and https links: ${input.link}`);
        link = u.href.slice(0, TODO_LIMITS.link);
    }
    const at = now.toISOString();
    const todo: Todo = {
        id: `todo-${randomBytes(4).toString('hex')}`, botId: bot.id, chatId: input.chatId,
        title: input.title.replace(/\s+/g, ' ').trim().slice(0, TODO_LIMITS.title), steps: input.steps.trim().slice(0, TODO_LIMITS.steps),
        ...(link ? { link } : {}), ...(input.blocks ? { blocks: true } : {}), ...(input.origin ? { origin: input.origin } : {}),
        state: 'open', createdAt: at, updatedAt: at,
    };
    if (!todo.title) throw new TodoError('The title is empty.');
    // the chat that works on a task: the point goes right below that task
    const after = bot.conversations?.find((c) => `${bot.id}~${c.id}` === todo.chatId && !c.archived)?.task;
    writeTodo(bot, linesOf(todo), after);
    return todo;
}

function writeTodo(bot: Bot, lines: string[], after?: string): void {
    const name = findTasksFile(bot.folder);
    const abs = path.join(bot.folder, name ?? 'tasks.md');
    const text = name ? fs.readFileSync(abs, 'utf8') : `# ${t('todos.fileTitle')}\n`;
    const tmp = `${abs}.${randomBytes(3).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, insertTodo(text, lines, after));
    fs.renameSync(tmp, abs);
}

/** The bot and task key of an open point. */
function findOpen(id: string): { bot: Bot; key: string; todo: Todo } | null {
    for (const bot of botsHere()) {
        let r: TasksRead;
        try {
            r = readTasks(bot);
        } catch {
            continue;
        }
        for (const b of r.blocks) for (const x of b.tasks) {
            if (x.todo !== id || x.checked || b.done) continue;
            const todo = todoOf(bot, r, x.key, false);
            if (todo) return { bot, key: x.key, todo };
        }
    }
    return null;
}

/**
 * Done (the task is ticked, the answer a line below it) or dropped (the task leaves the file, the reason goes only to
 * the bot); null if there is no such open point here.
 */
export function resolveTodo(id: string, state: 'done' | 'dropped', answer: string): Todo | null {
    const found = findOpen(id);
    if (!found) return null;
    const now = new Date().toISOString();
    const said = answer.replace(/\s+/g, ' ').trim().slice(0, TODO_LIMITS.answer);
    if (state === 'dropped') {
        if (!removeTaskFile(found.bot, found.key)) return null;
    } else {
        if (said) {
            const name = findTasksFile(found.bot.folder)!;
            const abs = path.join(found.bot.folder, name);
            const text = fs.readFileSync(abs, 'utf8');
            const lines = text.split(/\r?\n/);
            const item = readTasksText(text).find((x) => x.key === found.key);
            if (item) {
                let end = item.line;
                while (end < lines.length && (lines[end].trim() === '' || /^\s/.test(lines[end])) && !TASK_LINE.test(lines[end])) end++;
                while (end > item.line && lines[end - 1].trim() === '') end--;
                lines.splice(end, 0, `  ↳ ${t('todos.answer')}: ${plain(said)}`);
                const tmp = `${abs}.${randomBytes(3).toString('hex')}.tmp`;
                fs.writeFileSync(tmp, lines.join(text.includes('\r\n') ? '\r\n' : '\n'));
                fs.renameSync(tmp, abs);
            }
        }
        if (!tickTaskFile(found.bot, found.key, true)) return null;
    }
    return { ...found.todo, state, updatedAt: now, resolvedAt: now, ...(said ? { answer: said } : {}) };
}

/**
 * Once per machine: the open points of the old todos.json go into the tasks.md of their bots kept here, answered ones
 * stay behind; the file is renamed to todos.migrated.json, so nothing is lost and it does not run twice. Points of
 * bots on another machine are left to that machine's own move (it has the same list by the old sync).
 */
export function migrateTodos(): number {
    const file = accountPath('todos.json');
    if (!fs.existsSync(file)) return 0;
    const old = readJson<Todo[]>('todos.json', []);
    const here = new Set(botsHere().map((b) => b.id));
    const have = new Set(allTodos().map((x) => x.id));
    let moved = 0;
    for (const x of Array.isArray(old) ? old : []) {
        if (!x || x.state !== 'open' || !here.has(x.botId) || have.has(x.id)) continue;
        const bot = findBot(x.botId);
        if (!bot || !fs.existsSync(bot.folder)) continue;
        try {
            const after = bot.conversations?.find((c) => `${bot.id}~${c.id}` === x.chatId && !c.archived)?.task;
            writeTodo(bot, linesOf({ ...x, botId: bot.id }), after);
            moved++;
        } catch (e) {
            console.error(`todos: ${x.id} of ${x.botId} not moved: ${(e as Error).message}`);
        }
    }
    fs.renameSync(file, accountPath('todos.migrated.json'));
    if (moved) console.log(`todos: ${moved} open point(s) moved into the tasks.md of their bots`);
    return moved;
}
