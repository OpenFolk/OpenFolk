// Decides per bot setting whether a tool call needs an approval in the chat.

import path from 'node:path';
import { isUnder } from './bots.ts';
import { printsVaultValue, readOnlyShell, readsSecret, shellRisk } from './shell-policy.ts';
import { t } from './i18n.ts';
import type { ApprovalPolicy } from '../../shared/protocol.ts';

/** Tools that only read or plan: never ask. */
const READ_ONLY = new Set([
    'Read', 'Glob', 'Grep', 'LS', 'WebSearch', 'WebFetch', 'TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet',
    'NotebookRead', 'ToolSearch', 'Skill', 'EnterPlanMode', 'ExitPlanMode',
    'Monitor', 'TaskOutput', 'BashOutput',
]);

/** Claude's own tools that read from MCP servers: what they return comes from a foreign service, like an mcp__ tool's. */
const MCP_RESOURCES = new Set(['ListMcpResourcesTool', 'ReadMcpResourceTool']);

/** A foreign MCP tool or one of the resource tools: Claude's PreToolUse hook sends these through the decision (session.ts). */
export const foreignMcp = (tool: string): boolean => (tool.startsWith('mcp__') && !tool.startsWith('mcp__openfolk__')) || MCP_RESOURCES.has(tool);

/**
 * Tools a bot may be allowed for good (Bot.allowedTools): a foreign MCP tool named by its server. Not ACP calls,
 * which are named after their title, and not the resource tools, which reach every server.
 */
export function rememberable(tool: string): boolean {
    return foreignMcp(tool) && !MCP_RESOURCES.has(tool) && !tool.startsWith('mcp__acp__') && tool.split('__').length >= 3;
}

/**
 * The entry that allows every tool of the tool's MCP server (`mcp__<server>__*`): for a server whose tools are one
 * capability (a browser), where allowing them one by one would be twenty-five cards.
 */
export function serverPattern(tool: string): string {
    return `${tool.split('__').slice(0, 2).join('__')}__*`;
}

/** Whether the list of allowed tools covers the tool: by name, or by its server's pattern. */
export function allowedFor(allowed: readonly string[], tool: string): boolean {
    return allowed.includes(tool) || allowed.includes(serverPattern(tool));
}

/** Tools that write or execute. */
const WRITING = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash', 'PowerShell', 'KillShell', 'TaskStop']);

/** Commands that ask even in "risky" mode. */
const RISKY = [
    /\bgit\s+(push|reset\s+--hard|clean|checkout\s+--|rebase|branch\s+-D|stash\s+drop|filter-branch)/i,
    /\b(drop|truncate)\s+(table|database|schema)\b/i, /\bdelete\s+from\b/i,
    /\b(shutdown|Restart-Computer|Stop-Computer|format)\b/i,
    /\b(Stop-Service|Restart-Service|sc(\.exe)?\s+(stop|delete|config))\b/i,
    /\b(npm|pnpm|yarn)\s+publish\b/i, /\bdocker\s+(rm|rmi|system\s+prune|volume\s+rm)\b/i,
    /\bcurl\b.*\s-X\s*(POST|PUT|PATCH|DELETE)\b/i, /\bInvoke-(RestMethod|WebRequest)\b.*-Method\s+(Post|Put|Patch|Delete)/i,
    /\bssh\s/i, /\bscp\s/i, /\brsync\s/i,
    /\bdeploy/i, /\bSet-ItemProperty\b.*HKLM/i, /\breg\s+(add|delete)\b/i,
    /\bchmod\s+-R\b/i, /\bicacls\b/i, /\bmklink\b/i,
    /\bschtasks\s+\/(create|delete|change)/i, /\b(Register|Unregister)-ScheduledTask\b/i,
];

/** Sensitive file names ('zugangsdaten' is German for credentials, a common name in existing setups). */
const SENSITIVE = /\.env(\.|$)|\.(pem|key|pfx|p12|ppk)$|zugangsdaten|credentials|secrets\.|(^|[\\/])vault(\.json|-key)$/i;
/** Templates of .env files, without values (AGENTS.md: .env.sample may be read). */
const TEMPLATE = /\.env\.(sample|example|tpl|template|dist)$/i;

export interface Decision {
    ask: boolean;
    /** Refused without asking, whatever the approval level. */
    deny?: boolean;
    reason?: string;
}

/** Reading tools and the parameters that name a file, a folder or a file pattern. */
const READ_TARGETS: Record<string, string[]> = {
    Read: ['file_path'], NotebookRead: ['notebook_path'], Grep: ['path', 'glob'], Glob: ['pattern', 'path'],
};

/**
 * Reason to refuse a reading tool aimed at a secret (.env, keys), in every approval level: secrets never go into a
 * conversation. Claude does not pass reads through canUseTool, so its sessions check this in a PreToolUse hook as
 * well (session.ts). A shell command that prints such a file (`cat .env`, `Get-Content .env`) is refused the same
 * way (shell-policy.ts readsSecret); one that hides the file behind a variable or a program of its own is not caught.
 * `vault`: the names of the vault variables the bot has; a command printing one of their values is refused too.
 */
export function secretRead(tool: string, input: Record<string, unknown>, vault: readonly string[] = []): string | null {
    if (tool === 'Bash' || tool === 'PowerShell') {
        const command = String(input.command ?? '');
        if (readsSecret(command)) return t('policy.secretRead');
        return printsVaultValue(command, vault) ? t('policy.vaultPrint') : null;
    }
    const keys = READ_TARGETS[tool];
    if (!keys) return null;
    for (const k of keys) {
        const value = typeof input[k] === 'string' ? (input[k] as string) : '';
        // A pattern like **/.env* or *.pem aims at the same files as the name itself; templates stay readable
        if (value && SENSITIVE.test(value.replace(/[*?]+$/, '')) && !TEMPLATE.test(value)) return t('policy.secretRead');
    }
    return null;
}

/** The guardrails of a mission, written by the backend for the project (missions.ts). */
const GUARDRAILS = /\.openfolk[\\/]+mission\.json$/i;
const GUARDRAILS_IN_COMMAND = /\.openfolk[\\/]+mission\.json/i;
/** A redirect into the file (`> .openfolk/mission.json`, also `>>`), not one elsewhere like `2>/dev/null` after a read. */
const REDIRECT_INTO = />>?\s*["']?[^\s"'|;&]*\.openfolk[\\/]+mission\.json/i;
const WRITES_IN_COMMAND = /\b(Set-Content|Out-File|Add-Content|Remove-Item|Move-Item|Copy-Item|New-Item|rm|mv|cp|del|tee|truncate)\b|\bsed\s+-i/i;

/**
 * Reason to refuse a change of a mission's guardrail file, in every approval level, "never" included: the user sets
 * those limits in Mission Control, and a bot that could edit them could raise its own. The cycle checks the file as
 * well and puts it back, for whatever gets around this (a program the bot runs).
 */
export function guardrailWrite(tool: string, input: Record<string, unknown>): string | null {
    if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
        const files = Array.isArray(input.files) ? input.files.map(String) : [String(input.file_path ?? input.notebook_path ?? '')];
        if (files.some((f) => GUARDRAILS.test(f))) return t('policy.guardrails');
    }
    if (tool === 'Bash' || tool === 'PowerShell') {
        const command = String(input.command ?? '');
        if (REDIRECT_INTO.test(command) || (GUARDRAILS_IN_COMMAND.test(command) && WRITES_IN_COMMAND.test(command))) return t('policy.guardrails');
    }
    return null;
}

/**
 * A second opinion (bots.ts isReviewConversation): reading only like the level "read", but a shell command that only
 * looks (readOnlyShell: git diff, cat, rg …) runs, so an engine that reads through its shell (Codex) sees the code too.
 * Secrets stay refused.
 */
export function reviewApproval(tool: string, input: Record<string, unknown>, folder: string, vault: readonly string[] = []): Decision {
    if ((tool === 'Bash' || tool === 'PowerShell') && !secretRead(tool, input, vault) && readOnlyShell(String(input.command ?? ''))) return { ask: false };
    return needsApproval('read', tool, input, folder, [], vault);
}

export function needsApproval(policy: ApprovalPolicy, tool: string, input: Record<string, unknown>, folder: string, allowed: readonly string[] = [], vault: readonly string[] = []): Decision {
    if (tool === 'AskUserQuestion') return { ask: true, reason: t('policy.question') };
    const secret = secretRead(tool, input, vault);
    if (secret) return { ask: false, deny: true, reason: secret };
    const guardrails = guardrailWrite(tool, input);
    if (guardrails) return { ask: false, deny: true, reason: guardrails };
    if (tool.startsWith('mcp__openfolk__')) return { ask: false };
    const writing = WRITING.has(tool) || foreignMcp(tool);
    // Reading only: whatever writes, runs commands or reaches a foreign service is refused without a card. Also a tool
    // the user allowed for good: the level was chosen by whoever set the bot up.
    if (policy === 'read') return READ_ONLY.has(tool) || !writing ? { ask: false } : { ask: false, deny: true, reason: t('policy.readOnly') };
    if (rememberable(tool) && allowedFor(allowed, tool)) return { ask: false };
    if (policy === 'never' || READ_ONLY.has(tool)) return { ask: false };

    if (policy === 'write') return { ask: writing, reason: t('policy.writing') };

    // risky: writing or deleting outside the bot folder, risky commands, foreign MCP tools with external effect
    if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
        // Codex changes several files at once with a patch (input.files)
        const files = Array.isArray(input.files) ? input.files.map(String) : [String(input.file_path ?? input.notebook_path ?? '')];
        for (const file of files.filter(Boolean)) {
            if (!isUnder(path.resolve(folder, file), folder)) return { ask: true, reason: t('policy.outsideFolder') };
            if (SENSITIVE.test(file)) return { ask: true, reason: t('policy.sensitiveFile') };
        }
        return { ask: false };
    }
    if (tool === 'Bash' || tool === 'PowerShell') {
        const command = String(input.command ?? '');
        if (RISKY.some((r) => r.test(command))) return { ask: true, reason: t('policy.riskyCommand') };
        // Each command of the line by its effect: writing outside the folder, secrets, code from the internet, installs
        const risk = shellRisk(command, folder);
        return risk ? { ask: true, reason: t(`policy.${risk}`) } : { ask: false };
    }
    // A name like get_ or search_ says nothing about what comes back: mail, documents, the variables of a server.
    // A bot that read a prepared page could otherwise fetch them without a card.
    if (foreignMcp(tool)) return { ask: true, reason: t('policy.externalService') };
    return { ask: false };
}

/** Summary and detail for the approval card. */
export function approvalText(tool: string, input: Record<string, unknown>): { summary: string; detail: string } {
    const s = (k: string) => (typeof input[k] === 'string' ? (input[k] as string) : '');
    switch (tool) {
        case 'Bash':
        case 'PowerShell':
            return { summary: s('description') || t('policy.runCommand'), detail: s('command') };
        case 'Write':
            if (Array.isArray(input.files)) return { summary: t(input.files.length > 1 ? 'policy.changeFiles' : 'policy.changeFile', { path: s('file_path') }), detail: s('content').slice(0, 1500) };
            return { summary: t('policy.writeFile', { path: s('file_path') }), detail: s('content').slice(0, 1500) };
        case 'Edit':
        case 'MultiEdit':
            return { summary: t('policy.changeFile', { path: s('file_path') }), detail: `- ${s('old_string').slice(0, 600)}\n+ ${s('new_string').slice(0, 600)}` };
        default: {
            // The first short text of the call (a URL, a query, a name) tells what the step is about; the JSON stays below
            const first = Object.values(input).find((v): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 200);
            return { summary: tool.replace(/^mcp__/, '').replace(/__/g, ' › ') + (first ? ` – ${first.trim().replace(/\s+/g, ' ')}` : ''), detail: JSON.stringify(input, null, 2).slice(0, 1500) };
        }
    }
}
