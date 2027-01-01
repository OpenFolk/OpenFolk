// A bot that works in its own folder only (Bot.ownFolderOnly, wish of the user 2026-12-14, for a folder such as an
// Obsidian vault on a disk with other private files): its file tools, its searches and the paths its shell commands
// name stay inside the folder; anything outside is refused in every approval level, not asked. Inside is judged after
// links are followed (isUnder), so a junction in the folder pointing elsewhere is outside.
// Best effort like rules-hard.ts: a program of the bot's own reads where it likes, a path built in a variable is not
// seen, and an engine that runs read commands without asking anyone (Codex: cat, rg) is checked only where its calls
// reach the approval.

import path from 'node:path';
import { accountFolders, allowedRoots } from './account-folders.ts';
import { isUnder } from './bots.ts';
import { documentsRoots } from './documents.ts';
import { engineHome } from './engine-home.ts';
import { t } from './i18n.ts';
import { FILE_TOOLS, pathWords, SEARCH_TOOLS } from './rules-hard.ts';
import { accountPath } from './store.ts';
import { projectDir } from './vscode.ts';
import type { Bot } from '../../shared/protocol.ts';

const WINDOWS = process.platform === 'win32';
/** The home folder and the usual variables for places outside: the check cannot resolve them, so they count as outside. */
const HOME_WORD = /^(~|\$HOME\b|\$\{HOME\}|\$env:(USERPROFILE|HOME|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|PUBLIC|ONEDRIVE\w*|SYSTEMDRIVE|TEMP|TMP)\b|%(USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|PUBLIC|ONEDRIVE\w*|SYSTEMDRIVE|TEMP|TMP)%)/i;
/** Redirect targets that are no file. */
const DEVICE = /^(\/dev\/(null|stdout|stderr|tty)|nul|\$null)$/i;
/** On Windows a word like /s or /i is a flag; a leading slash names a place only as Git Bash's drives and roots. */
const BASH_ROOT = /^\/(tmp|etc|usr|home|mnt|var|opt|root|proc|dev)(\/|$)/i;

/** Whether a word of a shell command names a place outside: an absolute path, one going up with .., or the home folder. */
function outsideWord(w: string, folder: string, outside: (abs: string) => boolean): boolean {
    if (!w || DEVICE.test(w)) return false;
    if (HOME_WORD.test(w)) return true;
    const drive = WINDOWS && /^\/([a-z])(\/.*)$/i.exec(w);
    const p = drive ? `${drive[1]}:${drive[2]}` : w;
    const absolute = /^[A-Za-z]:[\\/]/.test(p) || /^[\\/]{2}[^\\/]/.test(p) || (p.length > 1 && p.startsWith('/') && (!WINDOWS || BASH_ROOT.test(p)));
    if (!absolute && !p.split(/[\\/]+/).includes('..')) return false;
    return outside(path.resolve(folder, p));
}

/**
 * Why a tool call leaves the bot's folder, or null. `also`: places outside the folder that still belong to the bot
 * (Claude Code's project folder with its memory).
 */
export function folderOnlyCheck(tool: string, input: Record<string, unknown>, folder: string, also: readonly string[] = [], reason: 'policy.ownFolderOnly' | 'policy.accountFolders' = 'policy.ownFolderOnly'): string | null {
    const outside = (abs: string) => !isUnder(abs, folder) && !also.some((a) => isUnder(abs, a));
    const at = (p: string) => path.resolve(folder, p);
    const refuse = (p: string) => t(reason, { path: p });

    const files = Array.isArray(input.files) ? input.files.map(String) : (FILE_TOOLS[tool] ?? []).map((k) => String(input[k] ?? '')).filter(Boolean);
    const file = files.find((f) => outside(at(f)));
    if (file) return refuse(file);

    const key = SEARCH_TOOLS[tool];
    if (key) {
        const root = at(String(input[key] ?? '') || '.');
        if (outside(root)) return refuse(root);
        // a glob pattern with a path of its own ("../notes/**", "C:/Users/**")
        const pattern = tool === 'Glob' && typeof input.pattern === 'string' ? input.pattern.replace(/\*.*$/, '') : '';
        if (pattern && outside(path.resolve(root, pattern))) return refuse(input.pattern as string);
    }

    if (tool === 'Bash' || tool === 'PowerShell') {
        const word = pathWords(String(input.command ?? '')).find((w) => outsideWord(w, folder, outside));
        if (word) return refuse(word);
    }
    return null;
}

/**
 * Why a call of this bot is refused, or null: outside its own folder when it is fenced into it, otherwise outside the
 * folders its account is limited to on this machine (account-folders.ts). What belongs to the account itself stays
 * free: its uploads, its engine folders and Claude Code's project folder of the bot (its memory). The documents folder
 * belongs to a bot with a right to it (documents.ts, which checks what it does there).
 */
export function folderFence(bot: Pick<Bot, 'folder' | 'ownFolderOnly' | 'documents'>, tool: string, input: Record<string, unknown>): string | null {
    if (bot.ownFolderOnly) return folderOnlyCheck(tool, input, bot.folder, [projectDir(bot.folder), ...documentsRoots(bot)]);
    if (!accountFolders()) return null;
    const own = [engineHome('claude'), engineHome('codex')].filter((d): d is string => Boolean(d));
    return folderOnlyCheck(tool, input, bot.folder, [...allowedRoots(), projectDir(bot.folder), accountPath('uploads'), ...own], 'policy.accountFolders');
}
