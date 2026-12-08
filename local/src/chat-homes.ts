// Single conversations of a bot on another machine (plan .claude/plans/2026-12-06-einzelne-chats-umziehen.md). Where a
// conversation runs is synced (chat-homes.json, newest per chat wins, sync.ts); the folder it works in there is known
// only to that machine (chat-folders.json), which found it from the bot's place when the conversation moved, the same
// way a moving bot's folder is found (folders.ts planMove). Without an entry everything follows the bot as before.

import { config } from './config.ts';
import { readJson, writeJson } from './store.ts';
import type { Bot, ChatHome } from '../../shared/protocol.ts';

const HOMES = 'chat-homes.json';
const FOLDERS = 'chat-folders.json';

export function loadChatHomes(): ChatHome[] {
    return readJson<ChatHome[]>(HOMES, []).filter((h) => h && typeof h.id === 'string' && typeof h.machine === 'string');
}

export function saveChatHomes(list: ChatHome[]): void {
    writeJson(HOMES, list);
}

/** Moves a conversation to a machine; '' sends it back to its bot. Returns the new entry (for the sync). */
export function setChatHome(chatId: string, machine: string, now = new Date().toISOString()): ChatHome {
    const home: ChatHome = { id: chatId, machine, updatedAt: now };
    saveChatHomes([...loadChatHomes().filter((h) => h.id !== chatId), home]);
    return home;
}

/**
 * The machine a chat of this bot belongs to by its own entry, or null when it follows the bot: the main chat, a chat
 * that is no conversation of the bot (any more), an entry back home or one naming the bot's own machine.
 */
export function chatHomeOf(bot: Pick<Bot, 'id' | 'machine' | 'conversations'>, chatId: string, homes: ChatHome[] = loadChatHomes()): string | null {
    if (!chatId.startsWith(`${bot.id}~`)) return null;
    const id = chatId.slice(bot.id.length + 1);
    if (!(bot.conversations ?? []).some((c) => c.id === id)) return null;
    const machine = homes.find((h) => h.id === chatId)?.machine;
    return machine && machine !== bot.machine ? machine : null;
}

export function loadChatFolders(): Record<string, string> {
    return readJson<Record<string, string>>(FOLDERS, {});
}

/** The folder a conversation moved here works in; null forgets it. */
export function setChatFolder(chatId: string, folder: string | null): void {
    const all = loadChatFolders();
    if (folder) all[chatId] = folder;
    else delete all[chatId];
    writeJson(FOLDERS, all);
}

/**
 * The folder a chat works in on this machine: the bot's, or for a conversation moved here the folder found for it
 * then. '' when it was moved here but its folder is unknown (lost data): the run is refused instead of working in a
 * folder of the bot's machine.
 */
export function folderOfChat(bot: Pick<Bot, 'id' | 'machine' | 'conversations' | 'folder'>, chatId: string, homes?: ChatHome[]): string {
    const home = chatHomeOf(bot, chatId, homes);
    if (!home) return bot.folder;
    return home === config.machine ? loadChatFolders()[chatId] ?? '' : bot.folder;
}
