// Hard rules of the user: a head (front matter) of a RULES.md that the backend enforces, not only the prompt
// (decided by the user on 2026-12-08). Three keys, each a list:
//   deny_paths     files and folders a bot never reads or writes (relative to the RULES.md, or absolute; * and **)
//   always_ask     shell commands (words or /regex/) and tool names (mcp__server__tool, * allowed) that always ask
//   allowed_hosts  the only hosts a bot reaches with a download tool or WebFetch without asking (sub.domain included)
// The heads of all files that hold for a folder add up: paths and commands are joined, the hosts intersect, so a
// folder further down can tighten the rules above it, never loosen them. Unknown keys are ignored.
// Best effort like shell-policy.ts: a program of the bot's own gets around them, and Codex runs harmless read commands
// (cat, rg) without asking anyone, so a blocked path holds there for its file tools and every other command.

import path from 'node:path';
import { t } from './i18n.ts';
import { rulesSources } from './rules.ts';
import { shellParts, words } from './shell-policy.ts';

export interface HardRules {
    /** Absolute, with forward slashes, lower case on Windows; patterns with * stay patterns. */
    denyPaths: string[];
    alwaysAsk: string[];
    /** null: no file names hosts, every host is fine. */
    allowedHosts: string[] | null;
}

const WINDOWS = process.platform === 'win32';
const norm = (p: string) => {
    const s = p.replace(/\\/g, '/').replace(/\/+$/, '');
    return WINDOWS ? s.toLowerCase() : s;
};

/** The head of a RULES.md: `---`, lines `key:` with `- item` below or `key: [a, b]`, `---`. */
export function frontMatter(text: string): Record<string, string[]> {
    const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(text);
    const out: Record<string, string[]> = {};
    if (!m) return out;
    const unquote = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, '$2');
    let key = '';
    for (const line of m[1].split(/\r?\n/)) {
        if (!line.trim() || line.trim().startsWith('#')) continue;
        const k = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
        if (k && !/^\s/.test(line)) {
            key = k[1].toLowerCase().replace(/-/g, '_');
            out[key] ??= [];
            const v = k[2].trim();
            if (v.startsWith('[') && v.endsWith(']')) out[key].push(...v.slice(1, -1).split(',').map(unquote).filter(Boolean));
            else if (v) out[key].push(unquote(v));
            continue;
        }
        const item = /^\s*-\s+(.*)$/.exec(line);
        if (item && key) out[key].push(unquote(item[1]));
    }
    return out;
}

/**
 * The hard rules for a working folder, from every RULES.md that holds for it. Read on every call: a handful of stats
 * and small files per tool call, and a change of the file holds at once.
 */
export function hardRules(folder: string): HardRules {
    const rules: HardRules = { denyPaths: [], alwaysAsk: [], allowedHosts: null };
    for (const f of rulesSources(folder)) {
        const head = frontMatter(f.text);
        const dir = path.dirname(f.path);
        for (const p of head.deny_paths ?? []) rules.denyPaths.push(norm(path.isAbsolute(p) ? p : path.join(dir, p)));
        rules.alwaysAsk.push(...(head.always_ask ?? []));
        if (head.allowed_hosts) {
            const hosts = head.allowed_hosts.map((h) => h.toLowerCase().replace(/^\*\./, ''));
            rules.allowedHosts = rules.allowedHosts ? rules.allowedHosts.filter((h) => hosts.some((x) => h === x || h.endsWith(`.${x}`))) : hosts;
        }
    }
    return rules;
}

// A path pattern as a regex: "**" and a slash for any folders or none, "**" anything, "*" anything within one name.
/** The hard rules for the bot's page (BotInfo.rulesHard); nothing without any. */
export function hardRulesOf(folder: string): { rulesHard?: HardRules } {
    const r = hardRules(folder);
    return r.denyPaths.length || r.alwaysAsk.length || r.allowedHosts ? { rulesHard: r } : {};
}

const globRegex = (pattern: string) => new RegExp(`^${pattern.split(/(\*\*\/|\*\*|\*)/).map((s) => (s === '**/' ? '(.*/)?' : s === '**' ? '.*' : s === '*' ? '[^/]*' : s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))).join('')}(/.*)?$`);

/** The blocked entry a path lies in, or null. */
function blockedBy(abs: string, rules: HardRules): string | null {
    const p = norm(abs);
    for (const d of rules.denyPaths) {
        if (d.includes('*') ? globRegex(d).test(p) : p === d || p.startsWith(`${d}/`)) return d;
    }
    return null;
}

/** A blocked entry inside a folder a search runs over (Grep, Glob without a narrower path). */
function blockedBelow(abs: string, rules: HardRules): string | null {
    const p = norm(abs);
    return rules.denyPaths.find((d) => d.startsWith(`${p}/`)) ?? null;
}

export const FILE_TOOLS: Record<string, string[]> = {
    Read: ['file_path'], NotebookRead: ['notebook_path'], Write: ['file_path'], Edit: ['file_path'], MultiEdit: ['file_path'], NotebookEdit: ['notebook_path'],
};
export const SEARCH_TOOLS: Record<string, string> = { Grep: 'path', Glob: 'path', LS: 'path' };
const DOWNLOADERS = /^(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|scp|sftp|ftp|rsync|ssh|nc|ncat)(\.exe)?$/i;
const URL_HOST = /\b(?:https?|ftp|wss?):\/\/(?:[^@/\s"']*@)?([^/\s"':?#]+)/gi;
/** scp/rsync `user@host:path` and `host.tld:path`, ssh `user@host`. */
const SSH_HOST = /^(?:[\w.-]+@)?([\w-]+(?:\.[\w-]+)+):|^[\w.-]+@([\w.-]+)$/;

function hostAllowed(host: string, allowed: string[]): boolean {
    const h = host.toLowerCase();
    return allowed.some((a) => h === a || h.endsWith(`.${a}`));
}

/** Words of a command that may name a file: the word, a value after `=` or `:` of a flag, without a leading redirect. */
export function pathWords(command: string): string[] {
    const out: string[] = [];
    for (const part of shellParts(command)) {
        for (let w of words(part)) {
            w = w.replace(/^\d?>>?|^</, '');
            if (!w || /^https?:/i.test(w)) continue;
            out.push(w);
            const v = /^-{1,2}[\w-]+[=:](.+)$/.exec(w);
            if (v) out.push(v[1]);
        }
    }
    return out;
}

function askMatches(entry: string, tool: string, command: string): boolean {
    const e = entry.trim();
    if (!e) return false;
    // a tool by its name: mcp__server__tool, Write, WebFetch …; * for any part
    if (/^[A-Za-z_][\w*]*$/.test(e) && (e.startsWith('mcp__') || /^[A-Z]/.test(e))) return new RegExp(`^${e.replace(/\*/g, '.*')}$`).test(tool);
    if (!command) return false;
    const re = /^\/(.+)\/$/.exec(e);
    if (re) {
        try {
            return new RegExp(re[1], 'i').test(command);
        } catch {
            return false;
        }
    }
    const text = e.replace(/[.+?^${}()|[\]\\*]/g, '\\$&').replace(/\s+/g, '\\s+');
    return new RegExp(`(^|[^\\w-])${text}($|[^\\w-])`, 'i').test(command);
}

/**
 * What the hard rules say about a tool call in a bot's folder: `deny` with a reason (a blocked path), `ask` with a
 * reason (always_ask, a host not allowed), or null.
 */
export function hardRuleCheck(tool: string, input: Record<string, unknown>, folder: string): { deny?: string; ask?: string } | null {
    const rules = hardRules(folder);
    if (!rules.denyPaths.length && !rules.alwaysAsk.length && !rules.allowedHosts) return null;
    const at = (p: string) => path.resolve(folder, p);
    const command = tool === 'Bash' || tool === 'PowerShell' ? String(input.command ?? '') : '';

    if (rules.denyPaths.length) {
        const files = Array.isArray(input.files) ? input.files.map(String) : (FILE_TOOLS[tool] ?? []).map((k) => String(input[k] ?? '')).filter(Boolean);
        for (const f of files) {
            const d = blockedBy(at(f), rules);
            if (d) return { deny: t('policy.blockedPath', { path: d }) };
        }
        const key = SEARCH_TOOLS[tool];
        if (key) {
            const root = at(String(input[key] ?? '') || '.');
            const d = blockedBy(root, rules) ?? blockedBelow(root, rules);
            if (d) return { deny: t('policy.blockedSearch', { path: d }) };
            // a glob pattern with a path of its own (Glob pattern "secret/**")
            const pattern = typeof input.pattern === 'string' && tool === 'Glob' ? input.pattern.replace(/\*.*$/, '') : '';
            const g = pattern ? blockedBy(path.resolve(root, pattern), rules) : null;
            if (g) return { deny: t('policy.blockedPath', { path: g }) };
        }
        if (command) {
            for (const w of pathWords(command)) {
                const d = blockedBy(at(w), rules);
                if (d) return { deny: t('policy.blockedPath', { path: d }) };
            }
        }
    }

    const asked = rules.alwaysAsk.find((e) => askMatches(e, tool, command));
    if (asked) return { ask: t('policy.alwaysAsk', { rule: asked }) };

    if (rules.allowedHosts) {
        const allowed = rules.allowedHosts;
        if (tool === 'WebFetch') {
            let host = '';
            try {
                host = new URL(String(input.url ?? '')).hostname;
            } catch {
                // no address: asks below like an unknown host
            }
            if (!host || !hostAllowed(host, allowed)) return { ask: t('policy.hostNotAllowed', { host: host || '?' }) };
        }
        if (command) {
            for (const part of shellParts(command)) {
                const w = words(part);
                if (!w.length || !DOWNLOADERS.test(w[0])) continue;
                const hosts = [...part.matchAll(URL_HOST)].map((m) => m[1]);
                for (const x of w.slice(1)) {
                    const ssh = SSH_HOST.exec(x);
                    if (ssh) hosts.push(ssh[1] ?? ssh[2]);
                }
                if (!hosts.length) return { ask: t('policy.hostUnknown') };
                const other = hosts.find((h) => !hostAllowed(h, allowed));
                if (other) return { ask: t('policy.hostNotAllowed', { host: other }) };
            }
        }
    }
    return null;
}
