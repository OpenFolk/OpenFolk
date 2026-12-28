// The routines of the quiet hours in one message (wish of the user, 2026-12-27): with SharedSettings.routineDigest a
// routine that ends in those hours makes no push of its own; at their end one push and the panel at the top of the app
// say what ran, failed or was missed. Approvals and questions are no results: they go out at once as always.
import type { DigestItem, QuietHours, Routine, RoutineDigest } from '../../shared/protocol.ts';

const minutes = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/** Whether `now` lies in the quiet hours; the same time twice means the whole day. */
export function inQuietHours(q: QuietHours, now: Date): boolean {
    const from = minutes(q.from), to = minutes(q.to), at = now.getHours() * 60 + now.getMinutes();
    if (from === to) return true;
    return from < to ? at >= from && at < to : at >= from || at < to;
}

/** The quiet hours that ended today, null while today's end is still to come. */
export function quietHoursEnded(q: QuietHours, now: Date): { start: Date; end: Date } | null {
    const end = new Date(now);
    end.setHours(Number(q.to.slice(0, 2)), Number(q.to.slice(3)), 0, 0);
    if (now < end) return null;
    // by the calendar, not by a number of hours: a night with a clock change is an hour shorter or longer
    const start = new Date(end);
    start.setHours(Number(q.from.slice(0, 2)), Number(q.from.slice(3)), 0, 0);
    if (start >= end) start.setDate(start.getDate() - 1);
    return { start, end };
}

/** What the routines did between `start` and `end`, one item per routine by its last run; null when there is nothing to say. */
export function digestOf(routines: Routine[], start: Date, end: Date, chatOf: (r: Routine) => string): RoutineDigest | null {
    const items: DigestItem[] = [];
    let quiet = 0;
    for (const r of routines) {
        // newest first; a run counts when it ended, since that is when its push would have come
        const run = (r.runs ?? []).filter((x) => x.status !== 'running' && x.status !== 'skipped').find((x) => {
            const at = Date.parse(x.end ?? x.start);
            return at >= start.getTime() && at < end.getTime();
        });
        if (!run) continue;
        if (run.quiet) {
            quiet++;
            continue;
        }
        items.push({
            routineId: r.id, botId: r.botId, name: r.name, status: run.status as DigestItem['status'], chatId: run.chatId ?? chatOf(r),
            ...(run.error ? { error: run.error.slice(0, 200) } : {}), ...(run.entryId ? { entryId: run.entryId } : {}),
        });
    }
    if (!items.length) return null;
    const rank = { error: 0, missed: 1, ok: 2 };
    items.sort((a, b) => rank[a.status] - rank[b.status]);
    return { items, quiet };
}
