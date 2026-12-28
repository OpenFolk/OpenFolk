// Notifications of the account that need the user and belong to no message: since 2026-12-12 (wish of the user) only the
// repos a machine could not pull (kind 'git'), rows of the block "Approvals" on the tab "Tasks" until handled, and since 2026-12-27 what the routines
// did in the quiet hours (kind 'routine' with `digest`), the panel at the top of the app until closed. A
// mission's approval, a machine awake and a plan's limit are a push only; the approval itself waits in that block too.
// Bots make none directly. Synced like the other account data, the newer read wins
// (`updatedAt`); no tombstones, the age removes them: older than a week or beyond the last 200 they go.

import { randomBytes } from 'node:crypto';
import { readJson, writeJson } from './store.ts';
import type { AppNotification } from '../../shared/protocol.ts';

const FILE = 'notifications.json';
export const NOTIFICATIONS_MAX = 200;
export const NOTIFICATION_KEEP_MS = 7 * 24 * 3600_000;

function trim(list: AppNotification[], now: number): AppNotification[] {
    return list
        .filter((x) => x && typeof x.id === 'string' && now - Date.parse(x.ts) <= NOTIFICATION_KEEP_MS)
        .sort((a, b) => a.ts.localeCompare(b.ts))
        .slice(-NOTIFICATIONS_MAX);
}

/** The account's notifications, oldest first, without those past the limits. */
export function loadNotifications(now = Date.now()): AppNotification[] {
    return trim(readJson<AppNotification[]>(FILE, []), now);
}

export function saveNotifications(list: AppNotification[], now = Date.now()): void {
    writeJson(FILE, trim(list, now));
}

/** `id`: a fixed one, for what several machines could report. */
export function addNotification(input: Omit<AppNotification, 'id' | 'ts' | 'updatedAt' | 'readAt'>, id = `n-${randomBytes(5).toString('hex')}`): AppNotification {
    const ts = new Date().toISOString();
    const n: AppNotification = { ...input, id, ts, updatedAt: ts };
    saveNotifications([...loadNotifications(), n]);
    return n;
}

/** Marks the given ones (or all) read; true if any was unread. */
export function readNotifications(which: { ids?: string[]; all?: boolean }): boolean {
    const ids = new Set(which.ids ?? []);
    const now = new Date().toISOString();
    let changed = false;
    const list = loadNotifications().map((x) => {
        if (x.readAt || !(which.all || ids.has(x.id))) return x;
        changed = true;
        return { ...x, readAt: now, updatedAt: now };
    });
    if (changed) saveNotifications(list);
    return changed;
}
