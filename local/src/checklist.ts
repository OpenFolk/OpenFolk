// The checklist Claude keeps while it works (TaskCreate, TaskUpdate, TaskList; TodoWrite in older versions), followed
// from the results of its tool calls: the tools themselves only name the step they change. Codex sends its plan whole.

import type { ChecklistItem } from '../../shared/protocol.ts';

export const CHECKLIST_TOOLS: ReadonlySet<string> = new Set(['TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'TodoWrite']);

const MAX_ITEMS = 100;
const MAX_TEXT = 200;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : '');
const status = (v: unknown): ChecklistItem['status'] | undefined => (v === 'pending' || v === 'in_progress' || v === 'completed' ? v : undefined);

/** Codex's plan (turn/plan/updated) as a checklist. */
export function planChecklist(plan: unknown): ChecklistItem[] {
    if (!Array.isArray(plan)) return [];
    return plan.map(obj).flatMap((x, n): ChecklistItem[] => {
        const step = text(x.step);
        return step ? [{ id: String(n + 1), text: step, status: x.status === 'inProgress' ? 'in_progress' : status(x.status) ?? 'pending' }] : [];
    }).slice(0, MAX_ITEMS);
}

/** The list after a successful call; the same array when the call changed nothing. */
export function applyChecklist(list: ChecklistItem[], tool: string, input: unknown, result: unknown): ChecklistItem[] {
    const i = obj(input);
    if (tool === 'TaskCreate') {
        const task = obj(obj(result).task);
        const id = text(task.id);
        const subject = text(task.subject) || text(i.subject);
        if (!id || !subject) return list;
        // a finished list is over: the next step begins a new one; so does step 1, the first of a new session
        const rest = id === '1' || list.every((x) => x.status === 'completed') ? [] : list.filter((x) => x.id !== id);
        const active = text(i.activeForm);
        return [...rest, { id, text: subject, status: 'pending' as const, ...(active ? { active } : {}) }].slice(-MAX_ITEMS);
    }
    if (tool === 'TaskUpdate') {
        const id = text(i.taskId);
        if (obj(result).success === false || !list.some((x) => x.id === id)) return list;
        if (i.status === 'deleted') return list.filter((x) => x.id !== id);
        const to = status(i.status);
        const subject = text(i.subject);
        const active = text(i.activeForm);
        if (!to && !subject && !active) return list;
        return list.map((x) => (x.id === id ? { ...x, ...(to ? { status: to } : {}), ...(subject ? { text: subject } : {}), ...(active ? { active } : {}) } : x));
    }
    if (tool === 'TaskList') {
        const tasks = obj(result).tasks;
        if (!Array.isArray(tasks)) return list;
        // it also names the finished steps of earlier lists: of those only the ones still shown
        const known = new Map(list.map((x) => [x.id, x]));
        const next = tasks.map(obj).flatMap((x): ChecklistItem[] => {
            const id = text(x.id);
            const subject = text(x.subject);
            const to = status(x.status);
            const old = known.get(id);
            return id && subject && to && (old || to !== 'completed') ? [{ ...old, id, text: subject, status: to }] : [];
        }).slice(-MAX_ITEMS);
        return JSON.stringify(next) === JSON.stringify(list) ? list : next;
    }
    if (tool === 'TodoWrite' && Array.isArray(i.todos)) {
        return i.todos.map(obj).flatMap((x, n): ChecklistItem[] => {
            const subject = text(x.content);
            const active = text(x.activeForm);
            return subject ? [{ id: String(n + 1), text: subject, status: status(x.status) ?? 'pending', ...(active ? { active } : {}) }] : [];
        }).slice(0, MAX_ITEMS);
    }
    return list;
}
