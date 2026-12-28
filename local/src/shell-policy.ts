// How the approval level "risky" reads a shell command (Bash or PowerShell): split into the commands it runs, each
// judged by what it does. One pattern over the whole line missed `echo x > C:\elsewhere\file`, `curl … | sh` and
// `cat .env`, and anything hidden behind `&&` or `|`. This stays a best effort on purpose: whoever wants every command
// confirmed uses the level "write"; a list of allowed commands would ask on nearly every step of a bot.

import os from 'node:os';
import path from 'node:path';
import { isUnder } from './bots.ts';

/** Why a command asks; the keys are i18n keys `policy.<risk>`. */
export type ShellRisk = 'outsideFolder' | 'deleteOutside' | 'sensitiveFile' | 'remoteCode' | 'install' | 'elevation' | 'envDump';

/** Sensitive file names ('zugangsdaten' is German for credentials); templates of .env files stay free. */
const SENSITIVE = /(^|[\\/])\.env(\.[\w-]+)?$|\.(pem|key|pfx|p12|ppk)$|(^|[\\/])id_(rsa|ed25519|ecdsa)$|zugangsdaten|credentials|(^|[\\/])secrets\.|(^|[\\/])vault(\.json|-key)$|(^|[\\/])password-manager-(1password|bitwarden|keepassxc)$/i;
/** PowerShell commands that list the environment drive. */
const PS_LISTERS = new Set(['get-childitem', 'gci', 'ls', 'dir', 'get-item', 'gi', 'get-variable', 'gv']);

/** A command that prints the whole environment, where the vault's values would show (vault.ts). */
function dumpsEnv(name: string, args: string[]): boolean {
    if (name === 'printenv') return true;
    if ((name === 'env' || name === 'set' || name === 'export') && (!args.length || (name === 'export' && args[0] === '-p'))) return true;
    return PS_LISTERS.has(name) && args.some((a) => /^env:/i.test(a));
}
const TEMPLATE = /\.env\.(sample|example|tpl|template|dist)$/i;

/**
 * The statements of a command: split at `;`, newlines, `&&` and `||` outside quotes, pipes kept. A pipeline is judged
 * as a whole where what comes after a command decides what it prints (an environment listing cut to the names).
 */
function statements(command: string): string[] {
    const out: string[] = [];
    let cur = '';
    let quote: string | null = null;
    for (let i = 0; i < command.length; i++) {
        const c = command[i];
        if (quote) {
            if (c === quote) quote = null;
            cur += c;
            continue;
        }
        if (c === '"' || c === "'") quote = c;
        const double = (c === '&' || c === '|') && command[i + 1] === c;
        const redirect = c === '&' && (command[i - 1] === '>' || command[i + 1] === '>');
        if (c === ';' || c === '\n' || (double && !redirect)) {
            if (cur.trim()) out.push(cur.trim());
            cur = '';
            if (double) i++;
            continue;
        }
        cur += c;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
}

/**
 * An environment listing that keeps the names only: the pipeline projects to Name (PowerShell) or cuts each line at
 * `=` (Unix) and touches no value beyond its length. The names stand in the bot's system prompt anyway; only the
 * values are what the vault keeps out of a chat, so such a listing runs without a card.
 */
function namesOnly(pipeline: string): boolean {
    const p = pipeline.toLowerCase();
    const projects = /\b(select-object|select|format-table|ft|format-list|fl|format-wide|fw|foreach-object|foreach|%)\b[^|]*\bname\b/.test(p)
        || /\bcut\b(?=[^|]*-d\s*['"]?=)(?=[^|]*-f\s*['"]?1(?![\d,-]))/.test(p)
        || /\bawk\b[^|]*-f\s*['"]?=[^|]*\$1\b/.test(p)
        || /\bsed\b[^|]*=\.\*/.test(p)
        || /\bgrep\b[^|]*-o[^|]*\^\[\^=\]\*/.test(p)
        || /\bcompgen\s+-e\b/.test(p);
    if (!projects) return false;
    // a value read beyond its length, or a second field of the line
    const touchesValue = /\.value\b(?!\.(length|count)\b)/.test(p)
        || /\b(select-object|select|format-table|ft|format-list|fl|format-wide|fw)\b[^|]*\bvalue\b/.test(p)
        || /\$[02-9]\b|-f\s*['"]?([2-9]|1[-,])/.test(p);
    return !touchesValue;
}

/** Commands that read a file's content (or copy it somewhere). */
const READERS = new Set([
    'cat', 'type', 'more', 'less', 'head', 'tail', 'bat', 'nl', 'xxd', 'od', 'strings', 'base64', 'certutil', 'gc',
    'get-content', 'select-string', 'sls', 'findstr', 'grep', 'rg', 'awk', 'sed', 'cut', 'sort', 'cp', 'copy', 'copy-item',
    'cpi', 'scp', 'curl', 'source', '.', 'import-csv', 'get-filehash',
]);
const COPIERS = new Set(['cp', 'mv', 'copy', 'move', 'xcopy', 'install', 'ln', 'rename-item', 'ren']);
const PS_COPIERS = new Set(['copy-item', 'move-item', 'cpi', 'mi', 'cpp']);
const WRITERS = new Set(['set-content', 'add-content', 'out-file', 'new-item', 'tee', 'tee-object', 'sc', 'ac', 'ni', 'touch', 'mkdir', 'md']);
const INTERPRETERS = 'sh|bash|zsh|dash|ksh|python3?|py|node|deno|bun|perl|ruby|php|pwsh|powershell|cmd';
const DOWNLOADERS = 'curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod';

/** Splits a line of words at blanks outside quotes and drops the quotes. */
export function words(text: string): string[] {
    const out: string[] = [];
    let cur = '';
    let quote: string | null = null;
    let any = false;
    for (const c of text) {
        if (quote) {
            if (c === quote) quote = null;
            else cur += c;
        } else if (c === '"' || c === "'") {
            quote = c;
            any = true;
        } else if (/\s/.test(c)) {
            if (cur || any) out.push(cur);
            cur = '';
            any = false;
        } else {
            cur += c;
        }
    }
    if (cur || any) out.push(cur);
    return out;
}

/**
 * The commands a line runs: split at `;`, `&&`, `||`, `|`, `&` and line breaks outside quotes; the contents of `$( )`,
 * `<( )` and backticks become commands of their own (also inside double quotes, where the shell runs them too).
 */
export function shellParts(command: string): string[] {
    const parts: string[] = [];
    let cur = '';
    let quote: string | null = null;
    for (let i = 0; i < command.length; i++) {
        const c = command[i];
        if (quote) {
            if (c === quote) quote = null;
            cur += c;
            continue;
        }
        if (c === '"' || c === "'") {
            quote = c;
            cur += c;
            continue;
        }
        // 2>&1, &>file and >&2 are redirects, not separators
        const redirect = c === '&' && (command[i - 1] === '>' || command[i + 1] === '>');
        if (!redirect && (c === ';' || c === '\n' || c === '|' || c === '&')) {
            if (cur.trim()) parts.push(cur.trim());
            cur = '';
            continue;
        }
        cur += c;
    }
    if (cur.trim()) parts.push(cur.trim());
    for (const m of command.matchAll(/\$\(([^()]*)\)|<\(([^()]*)\)|`([^`\n]*)`/g)) {
        const inner = (m[1] ?? m[2] ?? m[3] ?? '').trim();
        if (inner) parts.push(...shellParts(inner));
    }
    return parts;
}

/** Name of a command without path and .exe, lower case (`C:\bin\Curl.exe` → `curl`). */
function commandName(word: string | undefined): string {
    return path.basename(word ?? '').replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();
}

/**
 * A path as the shell would see it: home and temp variables expanded; null if it holds another variable. `bash`: the
 * command runs in Git Bash on Windows, where /tmp is the user's temp folder; PowerShell takes it for C:\tmp.
 */
function expand(target: string, bash: boolean): string | null {
    let p = target
        .replace(/^~(?=$|[\\/])/, os.homedir())
        .replace(/^(\$HOME|\$env:USERPROFILE|%USERPROFILE%)(?=$|[\\/])/i, os.homedir())
        .replace(/^(\$TMPDIR|\$env:TEMP|\$env:TMP|%TEMP%|%TMP%)(?=$|[\\/])/i, os.tmpdir());
    if (/[$%]/.test(p)) return null;
    // Git Bash writes C:\ as /c/
    if (process.platform === 'win32') p = p.replace(/^\/([a-z])(?=\/|$)/i, '$1:');
    if (process.platform === 'win32' && bash) p = p.replace(/^\/tmp(?=\/|$)/, () => os.tmpdir());
    return p;
}

/** True if a write to `target` (relative to `cwd`) leaves the bot folder; the temp folder is allowed. */
function outside(target: string, cwd: string, folder: string, bash: boolean): boolean {
    const p = expand(target, bash);
    if (p === null || !p.trim()) return false;
    if (/^(nul|\$null|\/dev\/(null|stdout|stderr|tty))$/i.test(p) || /^&\d$/.test(p)) return false;
    const abs = path.resolve(cwd, p);
    if (isUnder(abs, folder) || isUnder(abs, os.tmpdir())) return false;
    return !(process.platform !== 'win32' && isUnder(abs, '/tmp'));
}

/** Value of a PowerShell parameter (`-Destination x`, `-Path:x`), case-insensitive, by any of its names. */
function param(args: string[], names: string[]): string | undefined {
    for (let i = 0; i < args.length; i++) {
        const [flag, inline] = args[i].split(/:(.*)/s);
        if (names.some((n) => flag.toLowerCase() === `-${n}`)) return inline || args[i + 1];
    }
    return undefined;
}

const positional = (args: string[]) => args.filter((a) => !a.startsWith('-'));

/** Files a command writes to: redirects, copy and move targets, writing cmdlets. */
function writeTargets(part: string, name: string, args: string[]): string[] {
    const targets: string[] = [];
    for (const m of part.matchAll(/(?:^|[^\d&>])(?:\d|&)?>>?\s*("[^"]*"|'[^']*'|[^\s;|&<>]+)/g)) targets.push(m[1].replace(/^["']|["']$/g, ''));
    const pos = positional(args);
    if (COPIERS.has(name) && pos.length >= 2) targets.push(pos[pos.length - 1]);
    if (name === 'robocopy' && pos.length >= 2) targets.push(pos[1]);
    if (PS_COPIERS.has(name)) {
        const dest = param(args, ['destination', 'dest']) ?? (pos.length >= 2 ? pos[pos.length - 1] : undefined);
        if (dest) targets.push(dest);
    }
    if (WRITERS.has(name)) {
        const named = param(args, ['path', 'filepath', 'literalpath']);
        if (named) targets.push(named);
        else if (['tee', 'touch', 'mkdir', 'md'].includes(name)) targets.push(...pos);
        else if (pos[0]) targets.push(pos[0]);
    }
    return targets;
}

/** Package installs: they run code of the package (install scripts) and change the project or the machine. */
function installs(name: string, args: string[]): boolean {
    const pos = positional(args);
    const verb = (pos[0] ?? '').toLowerCase();
    if (['npm', 'pnpm', 'yarn', 'bun'].includes(name)) {
        if (args.some((a) => a === '-g' || a === '--global')) return ['i', 'install', 'add'].includes(verb);
        if (['add'].includes(verb)) return true;
        return ['i', 'install'].includes(verb) && pos.length > 1;
    }
    if (['npx', 'pnpx', 'bunx'].includes(name)) {
        return args.some((a) => ['-y', '--yes', '-p', '--package'].includes(a) || a.startsWith('--package=')) || /^[^@\s]+@|^@[^/]+\/[^@]+@/.test(pos[0] ?? '');
    }
    if (['pip', 'pip3', 'pipx', 'gem', 'cargo', 'go', 'winget', 'choco', 'scoop', 'brew', 'apt', 'apt-get', 'dnf', 'yum', 'pacman', 'snap', 'conda'].includes(name)) {
        return verb === 'install' || (name === 'pacman' && args.some((a) => a.startsWith('-S')));
    }
    if (['python', 'python3', 'py'].includes(name)) return /(^|\s)-m\s+pip\s+install\b/i.test(args.join(' '));
    if (name === 'uv') return /^(pip|tool)$/.test(verb) && (pos[1] ?? '').toLowerCase() === 'install' || verb === 'add';
    return false;
}

/**
 * Commands that delete files. Deleting inside the bot folder is the bot's everyday work (build output, scratch files)
 * and runs without a card; a target outside the folder, the folder itself or one the rule cannot tell (a variable) asks.
 */
const DELETERS = new Set(['rm', 'rmdir', 'del', 'erase', 'rd', 'remove-item', 'ri', 'unlink', 'shred', 'trash']);

/** What a delete command removes: PowerShell's -Path/-LiteralPath, else the positional words (cmd switches /s /q dropped). */
function deleteTargets(args: string[]): string[] {
    const named = param(args, ['path', 'literalpath']);
    if (named) return named.split(',').map((x) => x.trim()).filter(Boolean);
    return positional(args).filter((a) => !/^\/[a-z]$/i.test(a));
}

/** The temp folder as a whole (`/tmp`, `/tmp/*`): other programs keep their files there too. */
function wholeTemp(target: string, cwd: string, bash: boolean): boolean {
    const p = expand(target, bash);
    return !!p?.trim() && path.relative(os.tmpdir(), path.resolve(cwd, p).replace(/[\\/]\*$/, '')) === '';
}

/** A delete target that leaves the bot folder, is the folder itself or the whole temp folder, or cannot be told: asked about. */
function deletesOutside(target: string, cwd: string, folder: string, bash: boolean): boolean {
    const p = expand(target, bash);
    if (p === null) return true;
    if (!p.trim()) return false;
    if (path.relative(path.resolve(folder), path.resolve(cwd, p)) === '') return true;
    return wholeTemp(target, cwd, bash) || outside(target, cwd, folder, bash);
}

/**
 * Whether a command reads a secret's content into the conversation: a reading command with a sensitive file as its
 * argument or `< file`. Refused in every approval level (policy.ts secretRead), like the Read tool on such a file.
 * Copy targets do not count (`cp .env.sample .env` writes a secret, it shows nothing); a program that reads the file
 * itself (`php bin/x.php` with its .env) does not either: that is how the scripts get their access.
 */
export function readsSecret(command: string): boolean {
    const sensitive = (a: string) => SENSITIVE.test(a) && !TEMPLATE.test(a);
    for (const part of shellParts(command)) {
        let args = words(part);
        while (args.length && (args[0] === '&' || /^[A-Za-z_][A-Za-z0-9_]*=/.test(args[0]))) args = args.slice(1);
        let name = commandName(args[0]);
        args = args.slice(1);
        if (['sudo', 'doas', 'env', 'command', 'exec'].includes(name)) {
            name = commandName(args[0]);
            args = args.slice(1);
        }
        if ([...part.matchAll(/(?:^|[^<])<\s*("[^"]*"|'[^']*'|[^\s;|&<>(]+)/g)].some((m) => sensitive(m[1].replace(/^["']|["']$/g, '')))) return true;
        if (!READERS.has(name)) continue;
        let sources = args;
        if (COPIERS.has(name) || PS_COPIERS.has(name) || name === 'scp') {
            const dest = param(args, ['destination', 'dest']);
            const pos = positional(args);
            sources = dest ? args.filter((a) => a !== dest) : pos.slice(0, -1);
        }
        // -Path x / -LiteralPath:x and plain words alike
        if (sources.some((a) => sensitive(a.replace(/^-\w+:/, '')))) return true;
    }
    return false;
}

/** Commands that only look: list, read, search, compare. Their output is all they do. */
const LOOKERS = new Set([
    'cat', 'type', 'gc', 'get-content', 'ls', 'dir', 'gci', 'get-childitem', 'rg', 'grep', 'select-string', 'sls', 'findstr',
    'head', 'tail', 'wc', 'pwd', 'get-location', 'tree', 'sort', 'uniq', 'diff', 'fc', 'stat', 'get-item', 'gi', 'test-path',
    'resolve-path', 'which', 'where', 'get-command', 'measure-object', 'select-object', 'select', 'where-object', '?',
    'format-table', 'ft', 'format-list', 'fl', 'out-string', 'find',
]);
/** git commands that change nothing. */
const GIT_LOOKERS = new Set(['status', 'diff', 'log', 'show', 'blame', 'ls-files', 'grep', 'rev-parse', 'branch', 'remote', 'describe', 'shortlog', 'cat-file', 'ls-tree']);

/**
 * Whether a command only looks at the folder (a second opinion, which may not change anything, uses it to read the code
 * and the uncommitted changes): every part a looking command or a git command that changes nothing, no redirect into a
 * file, no command substitution. Unknown commands count as changing.
 */
export function readOnlyShell(command: string): boolean {
    if (/\$\(|`|<\(/.test(command)) return false;
    for (const part of shellParts(command)) {
        let args = words(part);
        if (args[0] === '&') args = args.slice(1);
        const name = commandName(args[0]);
        const rest = args.slice(1);
        if (['cd', 'set-location', 'sl', 'pushd', 'popd'].includes(name)) continue;
        if (writeTargets(part, name, rest).some((x) => !/^(nul|\$null|\/dev\/null)$/i.test(x))) return false;
        if (name === 'git') {
            // global options before the command: -C <dir>, --no-pager, -c key=value
            let i = 0;
            while (i < rest.length && rest[i].startsWith('-')) i += ['-C', '-c'].includes(rest[i]) ? 2 : 1;
            const sub = (rest[i] ?? '').toLowerCase();
            if (!GIT_LOOKERS.has(sub)) return false;
            const opts = rest.slice(i + 1);
            if (sub === 'branch' && opts.some((a) => /^-[dDmMcC]$|^--(delete|move|copy|set-upstream|unset-upstream|edit-description)/.test(a) || !a.startsWith('-'))) return false;
            if (sub === 'remote' && opts.some((a) => !a.startsWith('-'))) return false;
            if (opts.some((a) => a.startsWith('--out')) || (sub === 'grep' && opts.some((a) => /^(-O|--op)/.test(a)))) return false;
            continue;
        }
        if (name === 'find' && rest.some((a) => /^-(delete|exec|ok|fprint|fls)/.test(a))) return false;
        // options that write a file or start a program
        if (name === 'sort' && rest.some((a) => /^-[bdfgihMnRrVcCmsuz]*o|^--(o|co)/.test(a))) return false;
        if (name === 'rg' && rest.some((a) => /^--(pre|hostname-bin)(=|$)/.test(a))) return false;
        if (name === 'tree' && rest.includes('-o')) return false;
        if (name === 'uniq' && positional(rest).length > 1) return false;
        if (!LOOKERS.has(name)) return false;
    }
    return true;
}

/**
 * Whether a command only looks and is written so plainly that this reader cannot have misread it. The level "risky" lets
 * such a command pass its word list (`git log --format`, `ls deploy`, `rg ssh`), so doubt counts as no: escaped or
 * typographic quotes, here-documents and comments over several lines (they shift where a quote ends), PowerShell's
 * script blocks and brackets, and git options that name a program to run.
 */
export function plainLook(command: string): boolean {
    if (/\\["']|<<|[\u2018-\u201f]/.test(command) || (/[\r\n]/.test(command) && command.includes('#'))) return false;
    const bare = command.replace(/"[^"]*"|'[^']*'/g, '').replace(/@\{[\w-]+\}|\{[^{}\s]*,[^{}\s]*\}/g, '');
    if (/[({]/.test(bare)) return false;
    if (shellParts(command).some((part) => words(part).some((a) => /^(-c|--config-env|--exec-path)(=|$)/.test(a)))) return false;
    return readOnlyShell(command);
}

/** Commands that print their arguments, and those that print a variable named as an argument. */
const PRINTERS = new Set(['echo', 'printf', 'print', 'write-output', 'write-host', 'write', 'write-information', 'out-host', 'out-string']);
const PRINT_BY_NAME = new Set(['printenv', 'set', 'get-childitem', 'gci', 'ls', 'dir', 'get-item', 'gi', 'get-variable', 'gv']);

/**
 * Whether a command prints the value of one of the vault's variables (vault.ts): `echo $TOKEN`, `Write-Output
 * $env:TOKEN`, `$env:TOKEN` on its own, `printenv TOKEN`, `[Environment]::GetEnvironmentVariable('TOKEN')`. The output
 * would reach the model in clear; redact() only covers the way to the app. Using the value stays free (`curl -H
 * "Authorization: Bearer $TOKEN"`), as does printing into a file (`echo "KEY=$TOKEN" >> .env`). A program that prints
 * the value itself is not caught.
 */
export function printsVaultValue(command: string, names: readonly string[]): boolean {
    if (!names.length) return false;
    const alt = names.map((n) => n.replace(/[^A-Za-z0-9_]/g, '')).filter(Boolean).join('|');
    if (!alt) return false;
    const ref = new RegExp(`\\$\\{?(?:env:)?(${alt})\\b|%(${alt})%|\\benv:(${alt})\\b`, 'i');
    const getter = new RegExp(`GetEnvironmentVariable\\(\\s*["'](${alt})["']`, 'i');
    for (const part of shellParts(command)) {
        // stdout into a file: the value goes there, not into the conversation
        if (/(?:^|[^\d&>])1?>>?\s*(?!&)[^\s&|]/.test(part.replace(/2>>?\s*\S+/g, ''))) continue;
        const args = words(part);
        const name = commandName(args[0]);
        const rest = args.slice(1);
        if (getter.test(part)) return true;
        if (PRINTERS.has(name) && rest.some((a) => ref.test(a))) return true;
        if (PRINT_BY_NAME.has(name) && rest.some((a) => ref.test(a) || new RegExp(`^(${alt})$`, 'i').test(a))) return true;
        // a variable as the whole statement prints its value in PowerShell
        if (args.length === 1 && new RegExp(`^\\$\\{?(env:)?(${alt})\\}?$`, 'i').test(args[0])) return true;
    }
    return false;
}

/** The first reason for a question in "risky", or null when the command may run without one. `bash`: see expand(). */
export function shellRisk(command: string, folder: string, bash = false): ShellRisk | null {
    const line = command.toLowerCase();
    if (new RegExp(`\\b(${DOWNLOADERS})\\b[^|\\n]*\\|\\s*(sudo\\s+)?(${INTERPRETERS})\\b`, 'i').test(command)
        || new RegExp(`\\b(${INTERPRETERS}|source)\\s+<\\(\\s*(${DOWNLOADERS})\\b`, 'i').test(command)
        || /(^|[\s;|&(])(iex|invoke-expression)\b/i.test(line)) return 'remoteCode';

    let cwd = folder;
    for (const part of shellParts(command)) {
        let args = words(part);
        // PowerShell's call operator and a leading environment assignment (FOO=1 cmd) do not name the command
        while (args.length && (args[0] === '&' || /^[A-Za-z_][A-Za-z0-9_]*=/.test(args[0]))) args = args.slice(1);
        let name = commandName(args[0]);
        if (['sudo', 'doas', 'runas', 'gsudo'].includes(name) || (name === 'start-process' && /-verb\s+runas\b/i.test(part))) return 'elevation';
        args = args.slice(1);
        if (['cd', 'set-location', 'sl', 'pushd', 'chdir'].includes(name)) {
            const to = expand(positional(args)[0] ?? param(args, ['path', 'literalpath']) ?? '', bash);
            if (to) cwd = path.resolve(cwd, to);
            continue;
        }
        if (dumpsEnv(name, args) && !statements(command).some((s) => s.includes(part) && namesOnly(s))) return 'envDump';
        if (name === 'env' || name === 'command' || name === 'exec') {
            name = commandName(args[0]);
            args = args.slice(1);
        }
        if (installs(name, args)) return 'install';
        const sensitive = (a: string) => SENSITIVE.test(a) && !TEMPLATE.test(a);
        if ((READERS.has(name) && args.some(sensitive)) || [...part.matchAll(/<\s*("[^"]*"|'[^']*'|[^\s;|&<>]+)/g)].some((m) => sensitive(m[1].replace(/^["']|["']$/g, '')))) {
            return 'sensitiveFile';
        }
        if (DELETERS.has(name) && deleteTargets(args).some((target) => deletesOutside(target, cwd, folder, bash))) return 'deleteOutside';
        // find deletes below its root: the root counts, inside the folder it is free
        if (name === 'find' && /\s-delete\b|\s-exec\s+rm\b/.test(part)) {
            const root = positional(args)[0] ?? '.';
            if (wholeTemp(root, cwd, bash) || outside(root, cwd, folder, bash)) return 'deleteOutside';
        }
        if (writeTargets(part, name, args).some((target) => outside(target, cwd, folder, bash))) return 'outsideFolder';
    }
    return null;
}
