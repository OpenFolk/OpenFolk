// "For you to do": what a bot needs from the person (load an extension, enter a token), made with the tool ask_user.
// Per account in todos.json, synced like the other account data (newer updatedAt wins, tombstones 'todo:<id>').
// Only bots make them; a done or dropped one goes after a week on every machine, so the list stays short and is no
// third task list to keep.

import { randomBytes } from 'node:crypto';
import { readJson, setTombstone, writeJson } from './store.ts';
import type { Todo } from '../../shared/protocol.ts';

const FILE = 'todos.json';
export const TODO_KEEP_MS = 7 * 24 * 3600_000;
export const TODOS_PER_BOT = 10;
export const TODOS_PER_ACCOUNT = 50;
export const TODO_LIMITS = { title: 160, steps: 4000, link: 500, answer: 500 };

const gone = (x: Todo, now: number) => x.state !== 'open' && !!x.resolvedAt && now - Date.parse(x.resolvedAt) > TODO_KEEP_MS;

/** The account's points, without those resolved more than a week ago. */
export function loadTodos(now = Date.now()): Todo[] {
    return readJson<Todo[]>(FILE, []).filter((x) => !gone(x, now));
}

export function saveTodos(list: Todo[], now = Date.now()): void {
    writeJson(FILE, list.filter((x) => !gone(x, now)));
}

export class TodoError extends Error {}

/** A new open point of a bot; refused over the limits. */
export function addTodo(input: Omit<Todo, 'id' | 'state' | 'createdAt' | 'updatedAt'>): Todo {
    const list = loadTodos();
    const open = list.filter((x) => x.state === 'open');
    if (open.filter((x) => x.botId === input.botId).length >= TODOS_PER_BOT) throw new TodoError(`You have ${TODOS_PER_BOT} open points already; wait until the user has dealt with them.`);
    if (open.length >= TODOS_PER_ACCOUNT) throw new TodoError('The list of the account is full; wait until the user has dealt with it.');
    const now = new Date().toISOString();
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
    const todo: Todo = {
        id: `todo-${randomBytes(4).toString('hex')}`, botId: input.botId, chatId: input.chatId,
        title: input.title.replace(/\s+/g, ' ').trim().slice(0, TODO_LIMITS.title), steps: input.steps.trim().slice(0, TODO_LIMITS.steps),
        ...(link ? { link } : {}), ...(input.blocks ? { blocks: true } : {}), ...(input.origin ? { origin: input.origin } : {}),
        state: 'open', createdAt: now, updatedAt: now,
    };
    if (!todo.title) throw new TodoError('The title is empty.');
    saveTodos([...list, todo]);
    return todo;
}

/** Done or dropped, with the person's answer or reason; null if there is no such open point. */
export function resolveTodo(id: string, state: 'done' | 'dropped', answer: string): Todo | null {
    const list = loadTodos();
    const at = list.findIndex((x) => x.id === id && x.state === 'open');
    if (at < 0) return null;
    const now = new Date().toISOString();
    const t: Todo = { ...list[at], state, updatedAt: now, resolvedAt: now, ...(answer.trim() ? { answer: answer.trim().slice(0, TODO_LIMITS.answer) } : {}) };
    list[at] = t;
    saveTodos(list);
    return t;
}

/** A deleted bot takes its points along. */
export function dropBotTodos(botId: string): boolean {
    const list = loadTodos();
    const mine = list.filter((x) => x.botId === botId);
    if (!mine.length) return false;
    for (const x of mine) setTombstone(`todo:${x.id}`);
    saveTodos(list.filter((x) => x.botId !== botId));
    return true;
}
