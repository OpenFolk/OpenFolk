// What the user did with an open question besides answering it: put off until later, passed on for advice. The questions
// themselves stay where they are (late-questions.json for the ones asked in a chat, the tasks.md and todo-items.json for
// the points of ask_user, the chat for the cards of other people); this file only adds to them, by their id, so all three
// are put off and advised on the same way. An id nobody has any more is dropped after a while.

import { readJson, readJsonCached, writeJson } from './store.ts';
import type { AskAdvice, AskDeferred, Question, Todo } from '../../shared/protocol.ts';

const FILE = 'asks.json';
const KEEP_MS = 365 * 86_400_000;
export const ADVICE_MAX = 4000;

/** `info`: the background of a point without items, which has no other place outside the tasks.md. */
export interface AskState { at: string; deferred?: AskDeferred; advice?: AskAdvice[]; info?: string }
type Store = Record<string, AskState>;

/** What is kept for a question, as fields of its card. The caller must not change them. */
export function askExtras(id: string): Pick<AskState, 'deferred' | 'advice' | 'info'> {
    const all = readJsonCached<Store>(FILE, {});
    const x = Object.hasOwn(all, id) ? all[id] : undefined;
    return { ...(x?.deferred ? { deferred: x.deferred } : {}), ...(x?.advice?.length ? { advice: x.advice } : {}), ...(x?.info ? { info: x.info } : {}) };
}

function change(id: string, fn: (x: AskState) => void, now = new Date()): void {
    const all = readJson<Store>(FILE, {});
    for (const [k, x] of Object.entries(all)) if (k !== id && !x.deferred && now.getTime() - Date.parse(x.at) > KEEP_MS) delete all[k];
    const x: AskState = Object.hasOwn(all, id) ? all[id] : { at: '' };
    x.at = now.toISOString();
    fn(x);
    if (x.deferred || x.advice?.length || x.info) all[id] = x;
    else delete all[id];
    writeJson(FILE, all);
}

/** Puts a question off, or brings it back. */
export function deferAsk(id: string, on: boolean): void {
    change(id, (x) => {
        if (on) x.deferred = { at: new Date().toISOString() };
        else delete x.deferred;
    });
}

export const noteInfo = (id: string, info: string): void => change(id, (x) => { x.info = info; });

/** Advice asked for (`pending`), given, or, with null, not coming; one per adviser and question, the newest counts. */
export function putAdvice(id: string, a: AskAdvice): void {
    change(id, (x) => { x.advice = [...(x.advice ?? []).filter((y) => y.from !== a.from || y.question !== a.question), a]; });
}

export function dropAdvice(id: string, from: string, question: string): void {
    change(id, (x) => { x.advice = x.advice?.filter((y) => y.from !== from || y.question !== question); });
}

/** Answered or gone. */
export function forgetAsk(id: string): void {
    const all = readJson<Store>(FILE, {});
    if (!Object.hasOwn(all, id)) return;
    delete all[id];
    writeJson(FILE, all);
}

/** One question of a card in the form an adviser gets. `question`: which one, as the advice names it. */
export interface AskedFor { question: string; title: string; text: string; options: { id: string; label: string; hint?: string }[]; info: string }

const letter = (i: number): string => String.fromCharCode(65 + i);

export function askedInChat(questions: Question[], which: string): AskedFor | null {
    const q = questions.find((x) => x.question === which) ?? (which ? undefined : questions[0]);
    if (!q) return null;
    return { question: q.question, title: q.question, text: q.context ?? '', info: q.info ?? '', options: q.options.map((o, i) => ({ id: letter(i), label: o.label, ...(o.description ? { hint: o.description } : {}) })) };
}

/** A point without items has nothing to choose, so nothing to advise on. */
export function askedOnPoint(todo: Todo, which: string): AskedFor | null {
    const item = todo.items?.find((x) => x.id === which);
    if (!item) return null;
    return { question: item.id, title: item.title, text: [item.context, item.text].filter(Boolean).join('\n\n'), info: item.info ?? '', options: item.options ?? [] };
}

/** A question as text: what it is about, the background, its options. */
export function askedText(q: AskedFor): string {
    return [q.title, q.text, q.info, q.options.map((o) => `- ${o.id}: ${o.label}${o.hint ? ` (${o.hint})` : ''}`).join('\n')].filter(Boolean).join('\n\n');
}

/** The letter an adviser chose in the first line ("Option: B"), if it is one of the options. */
export function advisedOption(text: string, options: { id: string }[]): { option?: string; text: string } {
    const m = text.match(/^\s*\**\s*(?:option|empfehlung|recommendation)\s*:?\s*\**\s*:?\s*([A-Z])\b[).:*\s]*/i);
    const option = m?.[1].toUpperCase();
    if (!m || !options.some((o) => o.id === option)) return { text: text.trim() };
    return { option, text: text.slice(m[0].length).trim() };
}
