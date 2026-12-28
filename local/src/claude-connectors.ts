// The connectors of a claude.ai account (Gmail, Drive, Spotify …), per bot: none unless named in Bot.connectors
// (decision of the user, 2026-12-27), and only while the machine's switch claudeAiConnectors lets any in.
// Two things keep the others out. Claude Code gets the known ones as deniedMcpServers (engine-home.ts claudeSettings), so
// they neither connect nor weigh on the context; and a PreToolUse hook refuses every call to one the bot does not have
// (session.ts), which also holds for a connector added to the account later. An allowlist would not do: it matches
// connectors by address only, and drops every other MCP server that is not on it (measured with Claude Code 2.1.358).

import fs from 'node:fs';

/** What Claude Code puts in front of a connector's name, as an MCP server and in its tools' names. */
const SERVER = 'claude.ai ';
const TOOL = 'mcp__claude_ai_';

/** A connector's name without Claude Code's prefix. */
export const connectorName = (name: string): string => name.trim().replace(/^claude\.ai\s+/i, '').trim();

export const connectorServer = (name: string): string => SERVER + connectorName(name);

/** The spelling in tool names: "Google Drive" -> google_drive. */
const key = (name: string): string => connectorName(name).toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

/** Each once, sorted, without empty ones. */
export function cleanConnectors(names: readonly string[]): string[] {
    const byKey = new Map(names.map((n) => [key(n), connectorName(n)] as const).filter(([k]) => k));
    return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

/** The connectors that ever connected with this login, by name: Claude Code keeps them in its user config. Names only. */
export function connectorsIn(file: string): string[] {
    try {
        const list = (JSON.parse(fs.readFileSync(file, 'utf8')) as { claudeAiMcpEverConnected?: unknown }).claudeAiMcpEverConnected;
        return Array.isArray(list) ? cleanConnectors(list.filter((x): x is string => typeof x === 'string')) : [];
    } catch {
        return [];
    }
}

/** The known connectors the bot does not have. */
export function deniedConnectors(known: readonly string[], allowed: readonly string[]): string[] {
    const has = new Set(allowed.map(key));
    return known.filter((n) => !has.has(key(n)));
}

/**
 * Why a call to a connector is refused; '' = none of the bot's business here. The resource tools reach every server:
 * they have to name one, or a connector the bot does not have would answer among the others.
 */
export function connectorRefusal(tool: string, input: Record<string, unknown>, allowed: readonly string[] = []): string {
    const has = new Set(allowed.map(key));
    const refuse = (name: string) => `The claude.ai connector "${name}" is not switched on for this bot. The user switches it on, on the bot's page under "Connectors".`;
    if (tool.toLowerCase().startsWith(TOOL)) {
        const server = tool.slice(TOOL.length).split('__')[0];
        return has.has(key(server)) ? '' : refuse(server.replace(/_/g, ' '));
    }
    if (tool === 'ListMcpResourcesTool' || tool === 'ReadMcpResourceTool') {
        const server = typeof input.server === 'string' ? input.server.trim() : '';
        if (!server) return has.size ? 'Name the server: this bot has only some of the claude.ai connectors.' : '';
        if (/^claude[._]ai[\s_]/i.test(server) && !has.has(key(server.replace(/^claude[._]ai[\s_]+/i, '')))) return refuse(connectorName(server));
    }
    return '';
}
