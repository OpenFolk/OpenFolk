// Decides per bot setting whether a tool call needs an approval in the chat.

import path from 'node:path';
import { isUnder } from './bots.ts';
import { hardRuleCheck } from './rules-hard.ts';
import { printsVaultValue, readOnlyShell, readsSecret, shellRisk } from './shell-policy.ts';
import { t } from './i18n.ts';
import type { ApprovalPolicy, ApprovalRisk } from '../../shared/protocol.ts';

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

/** The user's rules (rules.ts): RULES.md by its name, wherever it lies. */
const RULES_FILE_NAME = /(^|[\\/])RULES\.md$/i;
const RULES_IN_COMMAND = /(^|[\s\\/"'=])RULES\.md\b/i;
const REDIRECT_INTO_RULES = />>?\s*["']?[^\s"'|;&]*RULES\.md/i;
const GIT_CHANGES_FILE = /\bgit\s+(checkout|restore|rm|mv)\b/i;

/**
 * Reason to ask before a bot changes, moves or deletes a RULES.md, in every approval level ("never" too): the user's
 * rules bind every bot below them, and a bot that could rewrite them unseen could lift its own limits. Asking, not
 * refusing as with a mission's guardrails: the user may well want a bot to write down a rule. A program the bot runs
 * gets around this, as with the guardrails; the prompt says it changes the file only when asked.
 */
export function rulesWrite(tool: string, input: Record<string, unknown>): string | null {
    if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
        const files = Array.isArray(input.files) ? input.files.map(String) : [String(input.file_path ?? input.notebook_path ?? '')];
        if (files.some((f) => RULES_FILE_NAME.test(f))) return t('policy.rulesFile');
    }
    if (tool === 'Bash' || tool === 'PowerShell') {
        const command = String(input.command ?? '');
        if (REDIRECT_INTO_RULES.test(command) || (RULES_IN_COMMAND.test(command) && (WRITES_IN_COMMAND.test(command) || GIT_CHANGES_FILE.test(command)))) return t('policy.rulesFile');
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
    // the head of the user's RULES.md (rules-hard.ts): a blocked path is refused in every level, the rest asks in every one
    const hard = hardRuleCheck(tool, input, folder);
    if (hard?.deny) return { ask: false, deny: true, reason: hard.deny };
    const writing = WRITING.has(tool) || foreignMcp(tool);
    // Reading only: whatever writes, runs commands or reaches a foreign service is refused without a card. Also a tool
    // the user allowed for good: the level was chosen by whoever set the bot up.
    if (policy === 'read') {
        if (!READ_ONLY.has(tool) && writing) return { ask: false, deny: true, reason: t('policy.readOnly') };
        return hard?.ask ? { ask: true, reason: hard.ask } : { ask: false };
    }
    const rules = rulesWrite(tool, input);
    if (rules) return { ask: true, reason: rules };
    if (hard?.ask) return { ask: true, reason: hard.ask };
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

/** Commands whose effect cannot be undone: deleting, resetting, overwriting history. */
const IRREVERSIBLE = [
    /\bgit\s+(reset\s+--hard|clean|checkout\s+--|branch\s+-D|stash\s+(drop|clear)|filter-branch|push\s+.*(--force|-f)\b)/i,
    /\b(drop|truncate)\s+(table|database|schema)\b/i, /\bdelete\s+from\b/i,
    /\bdocker\s+(rm|rmi|system\s+prune|volume\s+rm)\b/i, /\bformat\b/i,
    /(^|[\s;|&(])(rm|rmdir|del|erase|rd|Remove-Item)\b/i,
];
/** Commands that reach beyond this machine: pushing, publishing, deploying, sending, remote shells. */
const LEAVES = [
    /\bgit\s+push\b/i, /\b(npm|pnpm|yarn)\s+publish\b/i, /\bdeploy/i, /\bgh\s+(pr|issue|release|repo)\s+(create|comment|merge|edit|delete)\b/i,
    /\bcurl\b.*\s(-X\s*(POST|PUT|PATCH|DELETE)|-d\b|--data\b|-F\b|--form\b)/i, /\bInvoke-(RestMethod|WebRequest)\b.*-Method\s+(Post|Put|Patch|Delete)/i,
    /\bssh\s/i, /\bscp\s/i, /\brsync\s/i, /\bSend-MailMessage\b/i,
];
/** Commands that change sign-in, rights or the machine's security. */
const SECURITY = [
    /\bSet-ItemProperty\b.*HKLM/i, /\breg\s+(add|delete)\b/i, /\bchmod\b/i, /\bchown\b/i, /\bicacls\b/i, /\btakeown\b/i,
    /\bschtasks\s+\/(create|delete|change)/i, /\b(Register|Unregister)-ScheduledTask\b/i, /\bnet\s+(user|localgroup)\b/i,
    /\bnetsh\s+advfirewall\b/i, /\b(Set|New|Remove)-NetFirewallRule\b/i, /\bssh-keygen\b/i, /\b(gpg|git\s+config)\b.*\b(signingkey|credential)/i,
];

/**
 * The kind of risk an approval card warns about in one line (wish of the user, #58): cannot be undone, leaves this
 * machine, changes sign-in or security. Undefined when none of them fits; the card then has no warning.
 */
export function approvalRisk(tool: string, input: Record<string, unknown>, folder: string): ApprovalRisk | undefined {
    if (foreignMcp(tool)) return 'leaves';
    if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
        const files = Array.isArray(input.files) ? input.files.map(String) : [String(input.file_path ?? input.notebook_path ?? '')];
        return files.some((f) => SENSITIVE.test(f) && !TEMPLATE.test(f)) ? 'security' : undefined;
    }
    if (tool !== 'Bash' && tool !== 'PowerShell') return undefined;
    const command = String(input.command ?? '');
    const shell = shellRisk(command, folder);
    if (shell === 'sensitiveFile' || shell === 'elevation' || shell === 'envDump' || SECURITY.some((r) => r.test(command))) return 'security';
    if (shell === 'deleteOutside' || IRREVERSIBLE.some((r) => r.test(command))) return 'irreversible';
    if (shell === 'remoteCode' || LEAVES.some((r) => r.test(command))) return 'leaves';
    return undefined;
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
