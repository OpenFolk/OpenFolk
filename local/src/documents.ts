// The documents folder (decided by the user on 2026-12-30): one folder per machine that the user's own cloud service
// keeps in sync (MachineSettings.documentsFolder), and per bot whether it may use it (Bot.documents: read, write;
// missing = no). OpenFolk knows only the folder, no service and no credentials.
// Without the right every call into it is refused; with "read" whatever changes something; with "write" the folder counts
// like the bot's own in the level "risky", but deleting asks in every level, "never" too: the service would carry the
// loss to every device.
// Best effort like folder-only.ts: a program of the bot's own reads and deletes where it likes, and read commands Codex
// runs without asking are not seen here.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { accountFolders, allowedRoots } from './account-folders.ts';
import { isUnder } from './bots.ts';
import { config, projectRoot } from './config.ts';
import { t } from './i18n.ts';
import { machineSettings } from './machine-settings.ts';
import type { Decision } from './policy.ts';
import { FILE_TOOLS, SEARCH_TOOLS } from './rules-hard.ts';
import { shellInFolder } from './shell-policy.ts';
import { dataPath } from './store.ts';
import type { Bot, DocumentsAccess, DocumentsState } from '../../shared/protocol.ts';

/** The variable a bot with the right gets; OPENFOLK_ names are reserved in the vault, so no entry can replace it. */
export const DOCUMENTS_VAR = 'OPENFOLK_DOCUMENTS';
const VARIABLE = /^(\$OPENFOLK_DOCUMENTS|\$\{OPENFOLK_DOCUMENTS\}|\$env:OPENFOLK_DOCUMENTS|\$\{env:OPENFOLK_DOCUMENTS\}|%OPENFOLK_DOCUMENTS%)(?=$|[\\/])/i;
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

type Holder = Pick<Bot, 'folder' | 'documents'>;

/** The documents folder of this machine, '' without one. */
export const documentsFolder = (): string => machineSettings().documentsFolder;

/** Whether the folder is there and can be listed: a drive not mounted, a folder renamed, a cloud app signed out. */
export function documentsState(folder = documentsFolder()): DocumentsState {
    if (!folder) return 'none';
    try {
        if (!fs.statSync(folder).isDirectory()) return 'missing';
        fs.accessSync(folder, fs.constants.R_OK);
        return 'ready';
    } catch (e) {
        return ['EACCES', 'EPERM'].includes((e as NodeJS.ErrnoException).code ?? '') ? 'unreadable' : 'missing';
    }
}

/** What a bot may do in the documents folder now; an account limited to some folders only where the folder lies in them. */
export function documentsAccess(bot: Holder): DocumentsAccess | undefined {
    const folder = documentsFolder();
    if (!folder || !bot.documents) return undefined;
    if (accountFolders() && !allowedRoots().some((r) => isUnder(folder, r))) return undefined;
    return bot.documents;
}

/**
 * Why a folder cannot be the documents folder, or null. It may lie outside the allowed folders, a cloud service keeps
 * its own under the user's home; but it must not take in more than documents, since a bot with "write" writes in it
 * without asking.
 */
export function documentsProblem(folder: string): string | null {
    if (/^[\\/]{2}/.test(folder.trim())) return t('documents.network');
    if (!path.isAbsolute(folder.trim())) return t('documents.notAbsolute');
    const abs = path.resolve(folder.trim());
    const state = documentsState(abs);
    if (state !== 'ready') return t(state === 'unreadable' ? 'documents.unreadable' : 'documents.missing', { folder: abs });
    const holds = [os.homedir(), dataPath(''), projectRoot, ...config.allowedRoots].some((p) => isUnder(p, abs));
    if (path.dirname(abs) === abs || holds || isUnder(abs, dataPath(''))) return t('documents.tooWide', { folder: abs });
    return null;
}

/** The bot's variable with the folder's path: only with the right and while the folder is there. */
export function documentsEnv(bot: Holder): Record<string, string> {
    return documentsAccess(bot) && documentsState() === 'ready' ? { [DOCUMENTS_VAR]: documentsFolder() } : {};
}

/** The paragraph of the prompt for a bot with the right, '' without. */
export function documentsPrompt(bot: Holder): string {
    const access = documentsAccess(bot);
    if (!access) return '';
    const folder = documentsFolder();
    if (documentsState() !== 'ready') return t('persona.documentsGone', { folder });
    return t(access === 'write' ? 'persona.documentsWrite' : 'persona.documentsRead', { folder, variable: DOCUMENTS_VAR });
}

/** The folder as a further one the bot may use (folder-only.ts, policy.ts): with any right, or only with "write". */
export function documentsRoots(bot: Holder, need: DocumentsAccess = 'read'): string[] {
    const access = documentsAccess(bot);
    return access && (need === 'read' || access === 'write') ? [documentsFolder()] : [];
}

/** Every text of a foreign tool's input that is an absolute path (a file to upload, a file to write). */
function pathsIn(input: Record<string, unknown>): string[] {
    return Object.values(input).flat().filter((v): v is string => typeof v === 'string' && v.length < 2000 && path.isAbsolute(v));
}

/** Text with its paths written one way, to find the folder inside a script line where no word shows it. */
const plain = (s: string) => {
    const p = s.replace(/\\+/g, '/').replace(/\/{2,}/g, '/');
    return process.platform === 'win32' ? p.replace(/(^|[\s"'=(])\/([a-z])\//gi, '$1$2:/').toLowerCase() : p;
};

/**
 * What the documents folder says about a tool call: refused, asked, or null (not touched, or free for this bot, then
 * its level decides). Goes before the level and in every one of them.
 */
export function documentsCheck(bot: Holder, tool: string, input: Record<string, unknown>): Decision | null {
    const root = documentsFolder();
    if (!root) return null;
    // a bot living inside the documents folder keeps its own
    const home = isUnder(bot.folder, root);
    const inside = (abs: string) => isUnder(abs, root) && !(home && isUnder(abs, bot.folder));
    const at = (p: string) => path.resolve(bot.folder, p);
    const access = documentsAccess(bot);
    let touches = false;
    let writes = false;
    let deletes = false;

    const files = Array.isArray(input.files) ? input.files.map(String) : (FILE_TOOLS[tool] ?? []).map((k) => String(input[k] ?? '')).filter(Boolean);
    if (files.some((f) => inside(at(f)))) {
        touches = true;
        writes = WRITE_TOOLS.has(tool);
    }
    // a patch of another engine names what it deletes (codex.ts)
    if (Array.isArray(input.deleted) && input.deleted.some((f) => inside(at(String(f))))) touches = writes = deletes = true;
    const key = SEARCH_TOOLS[tool];
    if (key) {
        const from = at(String(input[key] ?? '') || '.');
        const pattern = tool === 'Glob' && typeof input.pattern === 'string' ? input.pattern.replace(/\*.*$/, '') : '';
        // a search from above runs through the folder too; a listing shows only its name
        if (inside(from) || (pattern && inside(path.resolve(from, pattern)))) touches = true;
        else if (!access && !home && tool !== 'LS' && isUnder(root, path.resolve(from, pattern))) return { ask: false, deny: true, reason: t('policy.documentsSearch', { path: root }) };
    }
    if (tool === 'Bash' || tool === 'PowerShell') {
        const command = String(input.command ?? '');
        const named = command.includes(DOCUMENTS_VAR) || (!home && plain(command).split(plain(root)).slice(1).some((after) => /^([/"'`),;]|$)/.test(after)));
        ({ touches, writes, deletes } = shellInFolder(command, bot.folder, tool === 'Bash', root, inside, (w) => w.replace(VARIABLE, () => root), named));
    }
    if (tool.startsWith('mcp__') && pathsIn(input).some((p) => inside(p))) touches = true;

    if (!touches) return null;
    if (!access) return { ask: false, deny: true, reason: t('policy.documentsNone', { path: root }) };
    if (documentsState() !== 'ready') return { ask: false, deny: true, reason: t('policy.documentsGone', { path: root }) };
    if (access === 'read' && writes) return { ask: false, deny: true, reason: t('policy.documentsRead', { path: root }) };
    return deletes ? { ask: true, reason: t('policy.documentsDelete', { path: root }) } : null;
}

/** The level's decision with the folder's: a refusal of the level stays, otherwise a delete in the folder asks. */
export const withDocuments = (docs: Decision | null, level: Decision): Decision => (docs?.ask && !level.deny ? docs : level);
