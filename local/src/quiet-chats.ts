// Closing chats by themselves after a time without a message (SharedSettings.closeQuietDays, decided by the user on
// 2026-12-29; off by default). This file says which of a bot's further chats have been quiet long enough by what is
// stored: its history, its read state. What runs or waits there right now only the BotManager knows (closeQuietChats).

import { readHistory } from './history.ts';
import { loadSeen, type SeenState } from './seen.ts';
import type { Bot, HistoryEntry } from '../../shared/protocol.ts';

const DAY_MS = 86_400_000;

/** What makes a chat unread, as the web app counts it (chat-features.js isIncoming). */
const incoming = (e: HistoryEntry): boolean => e.role === 'assistant'
    || (e.role === 'user' && !!e.from && e.from !== 'me' && !e.from.startsWith('routine:')) || (e.role === 'event' && !!e.from);

/** The open further chats of a bot without a message for `days`, neither flagged nor unread. */
export function quietChats(bot: Bot, days: number, now = Date.now(), seen: SeenState = loadSeen()): string[] {
    if (!days) return [];
    const before = now - days * DAY_MS;
    return (bot.conversations ?? []).filter((c) => !c.archived && !c.assistant).filter((c) => {
        const chatId = `${bot.id}~${c.id}`;
        const read = seen[chatId];
        if (read?.flagged || read?.unread) return false;
        // opened again by hand counts like a message: otherwise it would close at the next look
        if (Date.parse(c.reopened ?? '') > before) return false;
        const entries = readHistory(chatId);
        const last = Date.parse(entries.at(-1)?.ts || c.createdAt);
        if (isNaN(last) || last > before) return false;
        const news = entries.findLast(incoming)?.ts ?? '';
        return !news || news <= (read?.until ?? '');
    }).map((c) => `${bot.id}~${c.id}`);
}
