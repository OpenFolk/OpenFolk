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

/** Moves a conversation to a machine; '' sends it back to its bot; `left`: without the session of the machine it was on. Returns the new entry (for the sync). */
export function setChatHome(chatId: string, machine: string, left = false, now = new Date().toISOString()): ChatHome {
    const home: ChatHome = { id: chatId, machine, updatedAt: now, ...(left ? { left } : {}) };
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

/** The bot as a chat of it works on this machine: in the folder here, when the conversation was moved here. */
export function botOfChat(bot: Bot, chatId: string): Bot {
    const folder = folderOfChat(bot, chatId);
    return folder === bot.folder ? bot : { ...bot, folder };
}

/** The conversations of a bot living elsewhere that were moved to this machine and have their folder here. */
function guestChats(bot: Bot, homes: ChatHome[]): string[] {
    if (!bot.machine || bot.machine === config.machine) return [];
    return (bot.conversations ?? []).filter((c) => !c.archived).map((c) => `${bot.id}~${c.id}`)
        .filter((id) => chatHomeOf(bot, id, homes) === config.machine && folderOfChat(bot, id, homes));
}

/** The bot with its folder on this machine, also when only conversations of it work here; its files, terminal and git. */
export function botHere(bot: Bot): Bot {
    const [chat] = guestChats(bot, loadChatHomes());
    return chat ? botOfChat(bot, chat) : bot;
}

/** Bots of other machines with conversations working here, each with its folder here. */
export function guestBots(bots: Bot[]): Bot[] {
    const homes = loadChatHomes();
    return homes.length ? bots.filter((b) => guestChats(b, homes).length).map(botHere) : [];
}

/** A conversation made from another one works where that one does (a second opinion, a message out of the queue). */
export function stayWith(bot: Bot, from: string, to: string): void {
    if (chatHomeOf(bot, from) !== config.machine) return;
    setChatFolder(to, folderOfChat(bot, from));
    setChatHome(to, config.machine);
}
