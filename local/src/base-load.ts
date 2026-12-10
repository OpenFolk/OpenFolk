// A bot's base load: what every turn carries before the bot does anything (plan 2026-12-10-token-management.md, A2).
// Measured where the engine tells: the context of the first model request of a fresh session (Claude without resume,
// a new Codex thread), which holds the system prompt, the tool descriptions, the folder's CLAUDE.md files and that
// first message. Kept per account in base-load.json, the latest value per bot, not a sum. Split up in characters of
// the parts OpenFolk itself puts together or knows of; characters are never turned into tokens (usage.ts: figures
// only as the engines report them).

import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJson } from './store.ts';
import { claudeInstructions } from './codex.ts';
import { claudeConfigDir } from './engine-home.ts';
import { knowledgeIndex } from './knowledge.ts';
import { rulesPrompt } from './rules.ts';
import { persona } from './session.ts';
import { vaultNames } from './vault.ts';
import { engineOf, type BaseLoad, type BasePart, type BasePreview, type Bot, type Engine } from '../../shared/protocol.ts';

const FILE = 'base-load.json';
/** Lines of MEMORY.md Claude Code puts into the prompt; the rest it reads only on demand. */
export const MEMORY_LINES = 200;

type Measured = NonNullable<BaseLoad['measured']>;

/** A fresh session's first request reported this context: kept as the bot's base load. */
export function recordBaseLoad(botId: string, tokens: number, model: string, now: Date = new Date()): void {
    if (!(tokens > 0)) return;
    const all = readJson<Record<string, Measured>>(FILE, {});
    all[botId] = { tokens, at: now.toISOString(), model };
    writeJson(FILE, all);
}

/** The last measurement of a bot, if any. */
export function measuredBaseLoad(botId: string): Measured | undefined {
    return readJson<Record<string, Measured>>(FILE, {})[botId];
}

/** A deleted bot leaves no measurement behind. */
export function forgetBaseLoad(botId: string): void {
    const all = readJson<Record<string, Measured>>(FILE, {});
    if (!all[botId]) return;
    delete all[botId];
    writeJson(FILE, all);
}

/** Claude Code's project folder for a working folder: every character but letters and digits becomes '-'. */
export function claudeProjectDir(folder: string, claudeDir = claudeConfigDir()): string {
    return path.join(claudeDir, 'projects', path.resolve(folder).replace(/[^A-Za-z0-9]/g, '-'));
}

/** The part of the folder's MEMORY.md Claude Code puts into the prompt, in characters (0 without one). */
export function memoryChars(folder: string, claudeDir = claudeConfigDir()): number {
    try {
        const text = fs.readFileSync(path.join(claudeProjectDir(folder, claudeDir), 'memory', 'MEMORY.md'), 'utf8');
        return text.split('\n').slice(0, MEMORY_LINES).join('\n').length;
    } catch {
        return 0;
    }
}

/**
 * The parts of the bot's system prompt as they stand now, in characters; `browser`: whether it gets the browser tools
 * (persona's paragraph about them).
 */
export function promptParts(bot: Bot, engine: Engine = engineOf(bot.model), browser = false): Partial<Record<BasePart, number>> {
    const rules = rulesPrompt(bot.folder).length;
    const tone = bot.tone.trim().length;
    const knowledge = knowledgeIndex(bot).trim().length;
    // persona without the knowledge, less the rules and the instructions it holds: OpenFolk's own lines (the blank
    // lines between the blocks count with them)
    const own = persona(bot, '', engine, vaultNames(bot.id, bot.folder), '', browser).length - rules - tone;
    const parts: Partial<Record<BasePart, number>> = { openfolk: Math.max(0, own), rules, tone, knowledge };
    let instructions = 0;
    try {
        instructions = bot.folder && fs.existsSync(bot.folder) ? claudeInstructions(bot.folder).length : 0;
    } catch {
        instructions = 0;
    }
    parts.instructions = instructions;
    if (engine === 'claude' && bot.folder) parts.memory = memoryChars(bot.folder);
    for (const k of Object.keys(parts) as BasePart[]) if (!parts[k]) delete parts[k];
    return parts;
}

/** At most this many characters of one part of the preview; the rest is cut with a note. */
const PREVIEW_MAX = 200_000;

/**
 * What the bot gets at the start of a session, as text (wish of the user, 2026-12-10): OpenFolk's part (role, house
 * rules, working instructions, the knowledge index; as the persona puts it together, without the line naming the chat),
 * the CLAUDE.md files and .claude/rules of its folder and the folders above (Claude Code loads them itself, the other
 * engines get them from OpenFolk) and, on Claude, the lines of MEMORY.md Claude Code puts in.
 */
export function promptPreview(bot: Bot, engine: Engine = engineOf(bot.model), browser = false): BasePreview[] {
    const cut = (text: string) => (text.length > PREVIEW_MAX ? `${text.slice(0, PREVIEW_MAX)}\n…` : text);
    const out: BasePreview[] = [{ part: 'openfolk', text: cut(persona(bot, knowledgeIndex(bot), engine, vaultNames(bot.id, bot.folder), '', browser)) }];
    try {
        const text = bot.folder && fs.existsSync(bot.folder) ? claudeInstructions(bot.folder) : '';
        if (text.trim()) out.push({ part: 'instructions', text: cut(text) });
    } catch {
        // a folder it cannot read: no part
    }
    if (engine === 'claude' && bot.folder) {
        try {
            const text = fs.readFileSync(path.join(claudeProjectDir(bot.folder), 'memory', 'MEMORY.md'), 'utf8').split('\n').slice(0, MEMORY_LINES).join('\n');
            if (text.trim()) out.push({ part: 'memory', text: cut(text) });
        } catch {
            // no memory yet
        }
    }
    return out;
}

/** The MCP servers of the bot's folder (.mcp.json), by name. */
export function folderServers(folder: string): string[] {
    try {
        const j = JSON.parse(fs.readFileSync(path.join(folder, '.mcp.json'), 'utf8')) as { mcpServers?: Record<string, unknown> };
        return Object.keys(j.mcpServers ?? {});
    } catch {
        return [];
    }
}

/** The base load of a bot of this machine: the parts now, its servers, the last measurement. */
export function baseLoadOf(bot: Bot, browserServers: string[] = []): BaseLoad {
    const engine = engineOf(bot.model);
    const measured = measuredBaseLoad(bot.id);
    return {
        engine,
        parts: promptParts(bot, engine, browserServers.length > 0),
        servers: [...new Set(['openfolk', ...browserServers, ...(bot.folder ? folderServers(bot.folder) : [])])],
        ...(measured ? { measured } : {}),
    };
}
