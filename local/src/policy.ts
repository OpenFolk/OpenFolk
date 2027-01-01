// Decides per bot setting whether a tool call needs an approval in the chat.

import path from 'node:path';
import { isUnder } from './bots.ts';
import { hardRuleCheck } from './rules-hard.ts';
import { acting, printsVaultValue, plainLook, readOnlyShell, readsSecret, shellRisk } from './shell-policy.ts';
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

/** A bot's scratch folder inside its working folder (missions.ts TMP_DIR, the mission team's TEMP). */
const OWN_TMP = '.openfolk/tmp';

/**
 * Whether a file lies in the bot's own scratch folder: resolved against the folder, junctions and symlinks followed
 * (isUnder), and without a `..` anywhere, so neither the path nor a tool that resolves it elsewhere leads out of it.
 */
export function inOwnTmp(file: string, folder: string): boolean {
    if (!file || file.split(/[\\/]+/).includes('..')) return false;
    return isUnder(path.resolve(folder, file), path.join(folder, OWN_TMP));
}

/**
 * Tools of the bot's own browser (browser-automation.ts) that only look at the page: no click, no typing, no address.
 * Some write what they saw into a file (`filename`, `filePath`); that is free only into the bot's scratch folder (#72).
 */
const BROWSER_LOOK = new Set([
    'mcp__playwright__browser_snapshot', 'mcp__playwright__browser_take_screenshot', 'mcp__playwright__browser_console_messages',
    'mcp__playwright__browser_network_requests', 'mcp__playwright__browser_wait_for',
    'mcp__chrome-devtools__take_snapshot', 'mcp__chrome-devtools__take_screenshot', 'mcp__chrome-devtools__list_console_messages',
    'mcp__chrome-devtools__get_console_message', 'mcp__chrome-devtools__list_network_requests', 'mcp__chrome-devtools__list_pages',
    'mcp__chrome-devtools__wait_for',
]);
const BROWSER_FILE_KEYS = ['filename', 'filePath'];

/** A look at the bot's own browser whose file, if any, goes into its scratch folder. */
function browserLook(tool: string, input: Record<string, unknown>, folder: string): boolean {
    if (!BROWSER_LOOK.has(tool)) return false;
    return BROWSER_FILE_KEYS.every((k) => input[k] === undefined || input[k] === '' || (typeof input[k] === 'string' && inOwnTmp(input[k] as string, folder)));
}

/** The tools of the user's own Chrome (browser-automation.ts userChromeServers). */
const USER_CHROME = 'mcp__user-chrome__';
/** Payment, banking and broker sites: never opened by a bot in the user's own Chrome, where the user is signed in. */
const MONEY_HOST = /(^|\.)(paypal\.[a-z.]+|stripe\.com|klarna\.[a-z.]+|wise\.com|revolut\.com|n26\.com|comdirect\.de|consorsbank\.de|dkb\.de|ing\.(de|com)|postbank\.de|commerzbank\.de|deutsche-bank\.de|sparkasse\.de|volksbank[a-z-]*\.de|vr\.de|hypovereinsbank\.de|targobank\.de|traderepublic\.com|scalable\.capital|coinbase\.com|binance\.com|kraken\.com)$/i;
const MONEY_WORD = /(^|[.-])(bank|banking|sparkasse|volksbank|raiffeisen|onlinebanking|paypal|checkout|wallet)([.-]|$)/i;

/** Whether a host is one of a bot's websites for the user's Chrome (Bot.userChromeSites; "*.example.com" with its subdomains). */
export function siteListed(host: string, sites: readonly string[]): boolean {
    const h = host.toLowerCase().replace(/\.$/, '');
    return sites.some((s) => (s.startsWith('*.') ? h === s.slice(2) || h.endsWith(s.slice(1)) : h === s));
}

/**
 * A step in the user's own Chrome that opens an address: a payment or banking site is refused in every level, any
 * other site outside the bot's list asks in every level that lets the bot act at all (the list empty: every site asks).
 * Null for every other tool and step; those follow the bot's level like any foreign tool.
 */
export function userChromeCheck(tool: string, input: Record<string, unknown>, sites: readonly string[]): Decision | null {
    if (!tool.startsWith(USER_CHROME)) return null;
    const url = typeof input.url === 'string' ? input.url : '';
    if (!url) return null;
    let host = '';
    try { host = new URL(url).hostname; } catch { /* not an address: ask below */ }
    if (host && (MONEY_HOST.test(host) || MONEY_WORD.test(host))) return { ask: false, deny: true, reason: t('policy.userChromeMoney') };
    if (host && siteListed(host, sites)) return { ask: false };
    return { ask: true, reason: t('policy.userChromeSite', { host: host || url.slice(0, 80) }) };
}

/** A file tool that writes only into the bot's scratch folder. */
function tmpWrite(tool: string, input: Record<string, unknown>, folder: string): boolean {
    if (tool !== 'Write' && tool !== 'Edit' && tool !== 'MultiEdit') return false;
    const files = Array.isArray(input.files) ? input.files.map(String) : [String(input.file_path ?? '')];
    return files.length > 0 && files.every((f) => inOwnTmp(f, folder) && !SENSITIVE.test(f));
}

/** Tools that write or execute. */
const WRITING = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash', 'PowerShell', 'KillShell', 'TaskStop']);

/** Formatting a drive (`format C:`, Format-Volume); PowerShell's Format-Table and its like only lay out what is shown. */
const FORMATS = /\bformat\b(?!-(table|list|wide|custom|hex)\b)/i;

/** Data that is gone afterwards: Docker's volumes and containers, databases, a whole WSL distribution. */
const DESTROYS = [
    /\bdocker\s+(rm|rmi)\b/i, /\bdocker\s+(system|volume|image|container)\s+(prune|rm)\b/i,
    /\bdocker(-compose|\s+compose)\b[^|;&\n]*\sdown\b[^|;&\n]*\s(-v|--volumes)\b/i,
    /\b(drop|truncate)\s+(table|database|schema)\b/i, /\bdelete\s+from\b/i, /\bdropdb\b/i, /\bmysqladmin\b.*\sdrop\b/i, /\bflush(all|db)\b/i,
    /\bwsl(\.exe)?\s+--unregister\b/i,
];

/** Commands that ask even in "risky" mode; deploying is judged by what runs, not by the word (shell-policy.ts acting). */
const RISKY = [
    FORMATS, ...DESTROYS,
    /\bgit\s+(push|reset\s+--hard|clean|checkout\s+--|rebase|branch\s+-D|stash\s+drop|filter-branch)/i,
    /\b(shutdown|Restart-Computer|Stop-Computer)\b/i,
    /\b(Stop-Service|Restart-Service|sc(\.exe)?\s+(stop|delete|config))\b/i,
    /\b(npm|pnpm|yarn)\s+publish\b/i,
    /\bcurl\b.*\s-X\s*(POST|PUT|PATCH|DELETE)\b/i, /\bInvoke-(RestMethod|WebRequest)\b.*-Method\s+(Post|Put|Patch|Delete)/i,
    /\bssh\s/i, /\bscp\s/i, /\brsync\s/i,
    /\bSet-ItemProperty\b.*HKLM/i, /\breg\s+(add|delete)\b/i,
    /\bchmod\s+-R\b/i, /\bicacls\b/i, /\bmklink\b/i,
    /\bschtasks\s+\/(create|delete|change)/i, /\b(Register|Unregister)-ScheduledTask\b/i,
];

/** Sensitive file names ('zugangsdaten' is German for credentials, a common name in existing setups). */
const SENSITIVE = /\.env(\.|$)|\.(pem|key|pfx|p12|ppk)$|zugangsdaten|credentials|secrets\.|(^|[\\/])vault(-history)?(-locked-\d+)?\.json$|(^|[\\/])vault-key(\.tmp|-locked-\d+)?$|(^|[\\/])password-manager-(1password|bitwarden|keepassxc)$/i;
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
 * Shell commands that switch, merge, rebase or delete branches. Undoing a stopped merge or rebase is not one of them.
 * `git checkout -- file` restores files and is not one either; `git checkout file` cannot be told from a branch and asks.
 */
export function branchCommand(command: string): boolean {
    return /\bgit\s+(switch\b|checkout\s+(?!--(\s|$))\S|branch\s+(-[dDmMcCf]\b|--delete\b|--move\b|--force\b)|merge\s+(?!--abort\b)|rebase\s+(?!--abort\b))/i.test(command);
}

/**
 * A bot working with branches (Bot.branches, wish of the user 2026-12-12) leaves switching and merging them to the
 * user's buttons: such a shell command asks in every level that lets it act, "never" included (a switch changes the
 * files under every bot in the folder). Null for everything else, which follows the level as before.
 */
export function branchAsk(bot: { branches?: boolean }, tool: string, input: Record<string, unknown>, level: ApprovalPolicy): Decision | null {
    if (!bot.branches || level === 'read' || (tool !== 'Bash' && tool !== 'PowerShell')) return null;
    return branchCommand(String(input.command ?? '')) ? { ask: true, reason: t('policy.branchCommand') } : null;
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

/**
 * `chromeSites`: the bot's websites for the user's own Chrome (Bot.userChromeSites, userChromeCheck). `also`: folders
 * besides its own it may write into without a card in "risky" (the documents folder, documents.ts).
 */
export function needsApproval(policy: ApprovalPolicy, tool: string, input: Record<string, unknown>, folder: string, allowed: readonly string[] = [], vault: readonly string[] = [], chromeSites: readonly string[] = [], also: readonly string[] = []): Decision {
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
    // an address in the user's own Chrome: refused or asked whatever the level and the tools allowed for good
    const chrome = userChromeCheck(tool, input, chromeSites);
    if (chrome && (chrome.deny || chrome.ask)) return chrome;
    // scratch files and looks at the bot's own browser ask in no level that lets it write (wish of the user, #72)
    if (browserLook(tool, input, folder) || tmpWrite(tool, input, folder)) return { ask: false };
    if (rememberable(tool) && allowedFor(allowed, tool)) return { ask: false };
    if (policy === 'never' || READ_ONLY.has(tool)) return { ask: false };

    if (policy === 'write') {
        // a command that only looks changes nothing: free like the reading tools
        const command = tool === 'Bash' || tool === 'PowerShell' ? String(input.command ?? '') : '';
        if (command && plainLook(command) && !shellRisk(command, folder, tool === 'Bash', also)) return { ask: false };
        return { ask: writing, reason: t('policy.writing') };
    }

    // risky: writing or deleting outside the bot folder, risky commands, foreign MCP tools with external effect
    if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
        // Codex changes several files at once with a patch (input.files)
        const files = Array.isArray(input.files) ? input.files.map(String) : [String(input.file_path ?? input.notebook_path ?? '')];
        for (const file of files.filter(Boolean)) {
            const abs = path.resolve(folder, file);
            if (!isUnder(abs, folder) && !also.some((a) => isUnder(abs, a))) return { ask: true, reason: t('policy.outsideFolder') };
            if (SENSITIVE.test(file)) return { ask: true, reason: t('policy.sensitiveFile') };
        }
        return { ask: false };
    }
    if (tool === 'Bash' || tool === 'PowerShell') {
        const command = String(input.command ?? '');
        // a word of the list in a command that only looks (`git log --format`, `ls deploy`) or in a commit message is no act
        const act = acting(command);
        if (act.deploys || RISKY.some((r) => r.test(act.text))) return { ask: true, reason: t('policy.riskyCommand') };
        // Each command of the line by its effect: writing outside the folder, secrets, code from the internet, installs
        const risk = shellRisk(command, folder, tool === 'Bash', also);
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
    ...DESTROYS, FORMATS,
    /(^|[\s;|&(])(rm|rmdir|del|erase|rd|Remove-Item)\b/i,
];
/** Commands that reach beyond this machine: pushing, publishing, deploying, sending, remote shells. */
const LEAVES = [
    /\bgit\s+push\b/i, /\b(npm|pnpm|yarn)\s+publish\b/i, /\bgh\s+(pr|issue|release|repo)\s+(create|comment|merge|edit|delete)\b/i,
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
    const act = acting(command);
    const shell = shellRisk(command, folder, tool === 'Bash');
    if (shell === 'sensitiveFile' || shell === 'elevation' || shell === 'envDump' || SECURITY.some((r) => r.test(act.text))) return 'security';
    if (shell === 'deleteOutside' || IRREVERSIBLE.some((r) => r.test(act.text))) return 'irreversible';
    if (shell === 'remoteCode' || act.deploys || LEAVES.some((r) => r.test(act.text))) return 'leaves';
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
