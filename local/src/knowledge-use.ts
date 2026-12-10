// Which bot read which fact, counted by the backend: read_knowledge with a name (every engine), and a Claude session
// reading a fact's file in its folder's knowledge/ with Read (AGENTS.md sends it there; the other engines do not report
// their reads in a form we see). The index in the prompt is no read. Per account in knowledge-use.json by fact key;
// like usage.ts every machine counts its own and nothing is synced, so the app shows the numbers of the bot's machine.

import path from 'node:path';
import { factKey, folderKey, knowledgeDir, readFact } from './knowledge.ts';
import { readJson, writeJson } from './store.ts';
import type { Bot, KnowledgeLocation, KnowledgeRef, KnowledgeUse } from '../../shared/protocol.ts';

// the same file knowledge.ts reads for the order of the index
const FILE = 'knowledge-use.json';
/** This many of the latest reads are kept per fact. */
export const RECENT = 10;

type Stored = Record<string, KnowledgeUse>;

export function recordUse(o: KnowledgeLocation, name: string, botId: string, chatId: string, now: Date = new Date()): void {
    const all = readJson<Stored>(FILE, {});
    const k = factKey(o, name);
    const use = all[k] ?? { count: 0, last: '', bots: {}, recent: [] };
    const at = now.toISOString();
    all[k] = {
        count: use.count + 1, last: at,
        bots: { ...use.bots, [botId]: (use.bots[botId] ?? 0) + 1 },
        recent: [{ at, botId, chatId }, ...use.recent].slice(0, RECENT),
    };
    writeJson(FILE, all);
}

export function useOf(o: KnowledgeLocation, name: string): KnowledgeUse | undefined {
    return readJson<Stored>(FILE, {})[factKey(o, name)];
}

/** Every count by fact key, for a view over many facts. */
export function allUse(): Record<string, KnowledgeUse> {
    return readJson<Stored>(FILE, {});
}

export function forgetUse(o: KnowledgeLocation, name: string): void {
    const all = readJson<Stored>(FILE, {});
    if (!(factKey(o, name) in all)) return;
    delete all[factKey(o, name)];
    writeJson(FILE, all);
}

/** A renamed fact keeps what was counted under its old name. */
export function moveUse(o: KnowledgeLocation, from: string, to: string): void {
    const all = readJson<Stored>(FILE, {});
    const use = all[factKey(o, from)];
    if (!use) return;
    delete all[factKey(o, from)];
    all[factKey(o, to)] = use;
    writeJson(FILE, all);
}

/** The folder fact a path names (absolute or relative to the bot's folder), for an engine reading the file itself. */
export function factOfPath(bot: Bot, file: string): KnowledgeRef | null {
    if (!bot.folder || !file || !file.toLowerCase().endsWith('.md')) return null;
    const norm = (p: string) => {
        const full = path.resolve(bot.folder, p).replace(/\\/g, '/');
        return process.platform === 'win32' ? full.toLowerCase() : full;
    };
    const dir = norm(knowledgeDir(bot.folder));
    const full = norm(file);
    if (!full.startsWith(dir + '/')) return null;
    // Fact names are lower case; readFact turns away INDEX, subfolders and anything else that is no fact
    const name = full.slice(dir.length + 1, -3).toLowerCase();
    const location: KnowledgeLocation = { scope: 'folder', key: folderKey(bot.folder) };
    return readFact(location, name) ? { location, name } : null;
}
