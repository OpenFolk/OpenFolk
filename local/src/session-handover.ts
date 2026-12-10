// A new session with a handover (token management, 2026-12-10, plan B6): instead of carrying a long context on, the bot
// writes a short note for itself (goal, state, open points, files), the chat's session ends, and the next job of the
// fresh session starts with that note in front. For every engine; the history stays visible in the chat. The note
// waits here per session key until the fresh session's first job takes it. (handover.ts is another thing: a chat's
// session opened in the IDE or a terminal.)

import { readJson, writeJson } from './store.ts';

const FILE = 'handovers.json';
/** A note longer than this is cut; the bot is asked for about 40 lines. */
const MAX = 20_000;

export function saveHandover(key: string, text: string): void {
    const all = readJson<Record<string, string>>(FILE, {});
    all[key] = text.length > MAX ? `${text.slice(0, MAX)}\n…` : text;
    writeJson(FILE, all);
}

/** The note for the session `key`, once: it is gone afterwards. '' without one. */
export function takeHandover(key: string): string {
    const all = readJson<Record<string, string>>(FILE, {});
    if (!(key in all)) return '';
    const text = all[key];
    delete all[key];
    writeJson(FILE, all);
    return text;
}
