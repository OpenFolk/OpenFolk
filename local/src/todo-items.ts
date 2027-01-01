// The items of a card of ask_user (wish of the user, 2026-12-28): one point "for you to do" can hold many things to
// decide one by one, a wording to release, change or drop, or a choice between options. The point itself stays a task of
// the tasks.md (todos.ts); its items and the decisions made so far are in the account's data folder instead, for two
// reasons: they hold messages in the user's name to other people, which must not go into a repository, and 25 full
// wordings would swell a file every bot of the folder reads. The task says `items:<count>` in its hidden comment, so a
// machine without the data (the bot moved meanwhile) still knows that there was something to decide.
//
// What this module guards: nothing counts as released that the user did not release. An item without a decision, with a
// decision that does not fit it, on a dropped card or without its data is reported as "unanswered".

import { t } from './i18n.ts';
import { readJson, readJsonCached, writeJson } from './store.ts';
import { TODO_ITEM_LIMITS, type Todo, type TodoItem, type TodoItemAnswer } from '../../shared/protocol.ts';

const FILE = 'todo-items.json';
/** Items whose point is gone without an answer (its task taken out of the file by hand) go after this time. */
const KEEP_MS = 30 * 86_400_000;

interface Stored {
    at: string;
    items: TodoItem[];
    answers: TodoItemAnswer[];
    /** The cards this one took the place of (Todo.replaced). */
    replaced?: string[];
}

type Store = Record<string, Stored>;

/** An item as a bot passes it to ask_user. */
export interface TodoItemInput {
    id?: string;
    title: string;
    context?: string;
    info?: string;
    text?: string;
    options?: { label: string; hint?: string }[];
    recommended?: string;
    multi?: boolean;
}

export class TodoItemError extends Error {}

const ITEM_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/;
const letter = (i: number): string => String.fromCharCode(65 + i);

/** The items as they are kept: numbered ids where the bot gave none, options with letters. Throws what is wrong. */
export function itemsOf(input: TodoItemInput[], redact: (s: string) => string = (s) => s): TodoItem[] {
    const L = TODO_ITEM_LIMITS;
    if (input.length > L.items) throw new TodoItemError(`At most ${L.items} items on a card, these are ${input.length}. Make a second card later.`);
    const seen = new Set<string>();
    let total = 0;
    const out = input.map((x, i): TodoItem => {
        const n = i + 1;
        const fail = (why: string): never => { throw new TodoItemError(`Item ${n}: ${why}`); };
        const id = x.id?.trim() || String(n);
        if (id.length > L.id || !ITEM_ID.test(id)) fail(`the id may have letters, digits and _ . : - only, at most ${L.id}.`);
        if (seen.has(id)) fail(`the id "${id}" is there twice.`);
        seen.add(id);
        const title = redact(x.title).replace(/\s+/g, ' ').trim();
        const context = redact(x.context ?? '').trim();
        const info = redact(x.info ?? '').trim();
        const text = redact(x.text ?? '').trim();
        if (!title) fail('the title is empty.');
        if (!!text === !!x.options?.length) fail('give either text (a wording to release) or options (a choice), not both and not neither.');
        for (const [name, value, max] of [['title', title, L.title], ['context', context, L.context], ['info', info, L.info], ['text', text, L.text]] as const) {
            if (value.length > max) fail(`${name} has ${value.length} characters, at most ${max}.`);
        }
        const options = x.options?.map((o, k) => {
            const label = redact(o.label).replace(/\s+/g, ' ').trim();
            const hint = redact(o.hint ?? '').replace(/\s+/g, ' ').trim();
            if (!label || label.length > L.option || hint.length > L.hint) fail(`option ${letter(k)} needs a label of at most ${L.option} characters and a hint of at most ${L.hint}.`);
            return { id: letter(k), label, ...(hint ? { hint } : {}) };
        });
        if (options && (options.length < 2 || options.length > L.options)) fail(`2 to ${L.options} options.`);
        const recommended = x.recommended?.trim().toUpperCase();
        if (recommended && !options?.some((o) => o.id === recommended)) fail('recommended is the letter of one of the options (A for the first).');
        total += title.length + context.length + info.length + text.length + (options ?? []).reduce((s, o) => s + o.label.length + (o.hint?.length ?? 0), 0);
        return { id, n, title, ...(context ? { context } : {}), ...(info ? { info } : {}), ...(text ? { text } : {}), ...(options ? { options } : {}), ...(recommended ? { recommended } : {}) };
    });
    if (total > L.total) throw new TodoItemError(`The items have ${total} characters together, at most ${L.total}. Shorten the contexts or put some on a later card.`);
    return out;
}

/** The items and decisions of a card; null where this machine does not have them. The caller must not change them. */
export function storedItems(todoId: string): Stored | null {
    const all = readJsonCached<Store>(FILE, {});
    return Object.hasOwn(all, todoId) ? all[todoId] : null;
}

/**
 * Keeps the items of a new card; `open`: the ids of the points still open, the leftovers of others go after a while.
 * `old`: the card it takes the place of. A decision made there goes along only where the whole item is the same: the
 * same text under another title or context may be for someone else, or answer something that is no longer so.
 */
export function keepItems(todoId: string, items: TodoItem[], open: Set<string>, now = new Date(), old?: string): void {
    const all = readJson<Store>(FILE, {});
    for (const [id, x] of Object.entries(all)) if (!open.has(id) && now.getTime() - Date.parse(x.at) > KEEP_MS) delete all[id];
    const before = old && Object.hasOwn(all, old) ? all[old] : undefined;
    const same = (x: TodoItem): string => JSON.stringify({ ...x, n: 0 });
    const known = new Map((before?.items ?? []).map((x) => [x.id, same(x)]));
    const answers = (before?.answers ?? []).filter((a) => items.some((x) => x.id === a.id && known.get(x.id) === same(x)));
    all[todoId] = { at: now.toISOString(), items, answers, ...(old ? { replaced: [...(before?.replaced ?? []), old] } : {}) };
    writeJson(FILE, all);
}

export function dropItems(todoId: string): void {
    const all = readJson<Store>(FILE, {});
    if (!Object.hasOwn(all, todoId)) return;
    delete all[todoId];
    writeJson(FILE, all);
}

/** Takes items off a card with their decisions; the ones left, null without the card's data here. The others keep id and number. */
export function withdrawItems(todoId: string, ids: string[]): TodoItem[] | null {
    const all = readJson<Store>(FILE, {});
    if (!Object.hasOwn(all, todoId)) return null;
    const card = all[todoId];
    card.items = card.items.filter((x) => !ids.includes(x.id));
    card.answers = card.answers.filter((x) => !ids.includes(x.id));
    writeJson(FILE, all);
    return card.items;
}

/** The decision if it fits the item, in its plain form; null otherwise: then the item stays undecided. */
export function fitting(item: TodoItem, a: TodoItemAnswer, redact: (s: string) => string = (s) => s): TodoItemAnswer | null {
    if (a.decision === 'chosen') return item.options?.some((o) => o.id === a.option) ? { id: item.id, decision: 'chosen', option: a.option } : null;
    if (!item.text) return null;
    if (a.decision === 'changed') {
        const text = redact(a.text ?? '').trim();
        if (!text) return null;
        return text === item.text ? { id: item.id, decision: 'approved' } : { id: item.id, decision: 'changed', text };
    }
    return a.decision === 'approved' || a.decision === 'dropped' ? { id: item.id, decision: a.decision } : null;
}

/** One decision made or, with null, taken back; the decisions as they are now, null without such a card or item. */
export function decideItem(todoId: string, itemId: string, answer: Omit<TodoItemAnswer, 'id'> | null, redact?: (s: string) => string): TodoItemAnswer[] | null {
    const all = readJson<Store>(FILE, {});
    const card = Object.hasOwn(all, todoId) ? all[todoId] : undefined;
    const item = card?.items.find((x) => x.id === itemId);
    if (!card || !item) return null;
    const next = answer && fitting(item, { ...answer, id: itemId }, redact);
    card.answers = [...card.answers.filter((x) => x.id !== itemId), ...(next ? [next] : [])];
    writeJson(FILE, all);
    return card.answers;
}

/** An item of the answer the bot gets; `text` is the wording to use, only on what the user released. */
export interface ItemResult {
    n: number;
    id: string;
    title: string;
    decision: TodoItemAnswer['decision'] | 'unanswered';
    option?: string;
    label?: string;
    text?: string;
}

/** What the user decided, item by item in the card's order; on a dropped card nothing is decided. */
export function resultsOf(items: TodoItem[], answers: TodoItemAnswer[], state: Todo['state'], redact?: (s: string) => string): ItemResult[] {
    return items.map((item) => {
        const given = state === 'done' ? answers.find((x) => x.id === item.id) : undefined;
        const a = given ? fitting(item, given, redact) : null;
        const base = { n: item.n, id: item.id, title: item.title };
        if (!a) return { ...base, decision: 'unanswered' };
        if (a.decision === 'chosen') return { ...base, decision: 'chosen', option: a.option, label: item.options?.find((o) => o.id === a.option)?.label };
        if (a.decision === 'dropped') return { ...base, decision: 'dropped' };
        return { ...base, decision: a.decision, text: a.decision === 'changed' ? a.text : item.text };
    });
}

/** "3 released, 1 changed, 2 undecided", without what there is none of. */
export function countText(results: ItemResult[]): string {
    return (['approved', 'changed', 'chosen', 'dropped', 'unanswered'] as const)
        .map((d) => [d, results.filter((x) => x.decision === d).length] as const)
        .filter(([, n]) => n > 0).map(([d, n]) => t(`todos.count.${d}`, { n: String(n) })).join(', ');
}

/** The decisions as lines for the chat, a changed wording in full below its line. */
export function resultLines(results: ItemResult[]): string {
    return results.map((r) => {
        const what = r.decision === 'chosen' ? `${r.option}, ${r.label}` : t(`todos.item.${r.decision}`);
        return `${r.n}. ${r.title}: ${what}${r.decision === 'changed' ? `\n${(r.text ?? '').split('\n').map((l) => `   > ${l}`).join('\n')}` : ''}`;
    }).join('\n');
}

/** The answer for the bot as JSON, an item per line. */
export function resultJson(todo: Todo, results: ItemResult[]): string {
    const head = { card: todo.id, state: todo.state, ...(todo.answer ? { note: todo.answer } : {}) };
    return `${JSON.stringify(head).slice(0, -1)},"items":[\n${results.map((r) => JSON.stringify(r)).join(',\n')}\n]}`;
}
