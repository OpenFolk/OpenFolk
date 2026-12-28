// The hint to a bot about to change a file that another chat left uncommitted. Its edit is held once with the reason,
// the only way a hook reaches the model before the change; repeating the call goes through.

import path from 'node:path';
import { findBot, findConversation, findGroup } from './bots.ts';
import { foreignFiles } from './git.ts';
import { t } from './i18n.ts';
import { openfolkRules } from './settings.ts';
import { currentAccount } from './store.ts';
import { OTHER_ACCOUNT_CHAT } from '../../shared/protocol.ts';

const MAX_LISTED = 15;

/** Per account's chat what it was told already ("root\npath\nother chat"); gone with a restart, then it hears it once more. */
const told = new Map<string, Set<string>>();

function chatName(chatId: string): string {
    if (chatId === OTHER_ACCOUNT_CHAT) return t('parallel.otherAccount');
    if (chatId.startsWith('g:')) return findGroup(chatId.slice(2))?.name ?? chatId;
    const c = findConversation(chatId);
    if (c) return `${c.bot.name} · ${c.title}`;
    return findBot(chatId)?.name ?? chatId;
}

/** The reason to hold this edit, or null. Files named in it are not held again for this chat. */
export async function otherChatsWarning(file: string, chat: string): Promise<string | null> {
    if (!file || !openfolkRules().includes('parallelWork')) return null;
    const files = await foreignFiles(file, chat).catch(() => []);
    if (!files.length) return null;
    const id = `${currentAccount()}\n${chat}`;
    const known = told.get(id) ?? new Set<string>();
    told.set(id, known);
    const keys = (f: { root: string; path: string; chats: string[] }) => f.chats.map((c) => `${f.root}\n${f.path}\n${c}`);
    const [own, ...rest] = files;
    if (keys(own).every((k) => known.has(k))) return null;
    const others = rest.filter((f) => !keys(f).every((k) => known.has(k)));
    const listed = others.slice(0, MAX_LISTED);
    for (const f of [own, ...listed]) for (const k of keys(f)) known.add(k);
    const line = (f: { path: string; chats: string[] }) => `- ${f.path} (${f.chats.map(chatName).join(', ')})`;
    return [
        t('parallel.held', { file: own.path, chats: own.chats.map(chatName).join(', ') }),
        ...(listed.length ? ['', t('parallel.others', { folder: path.basename(own.root) }), ...listed.map(line)] : []),
        ...(others.length > listed.length ? [t('parallel.more', { n: others.length - listed.length })] : []),
    ].join('\n');
}
