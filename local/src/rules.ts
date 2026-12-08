// House rules of the user (security, privacy, legal): RULES.md files in the working folder and in every folder above
// it, put into the system prompt in full for every engine. They are plain files of the repos, so git carries them
// between machines and they read the same outside OpenFolk (decided by the user on 2026-12-08). The engines load
// AGENTS.md and CLAUDE.md each in their own way and mostly not above the repo; these are read here instead, so a rule
// in C:\www reaches a Codex bot in C:\www\apps\x as well. Where no file is found the prompt carries a short block of
// OpenFolk's own.

import fs from 'node:fs';
import path from 'node:path';
import { isUnder, underAllowedRoot } from './bots.ts';
import { t } from './i18n.ts';
import type { RulesBlock } from '../../shared/protocol.ts';

export const RULES_FILE = 'RULES.md';
/** Characters of one file that reach the prompt; the rest is cut and the file reported as `cut`. */
export const MAX_RULES = 8000;
/** Folders looked at above the working folder; no real path is this deep, a loop of links would be. */
const MAX_DEPTH = 40;

export interface RulesFile {
    /** Absolute path with forward slashes. */
    path: string;
    text: string;
    cut: boolean;
}

/** The RULES.md files that hold for a working folder, whole, the outermost first; empty files are left out. */
export function rulesSources(folder: string): { path: string; text: string }[] {
    if (!folder) return [];
    const found: { path: string; text: string }[] = [];
    let dir = path.resolve(folder);
    for (let i = 0; i < MAX_DEPTH; i++) {
        const file = path.join(dir, RULES_FILE);
        try {
            if (fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
                const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim();
                if (text) found.unshift({ path: file.replace(/\\/g, '/'), text });
            }
        } catch {
            // unreadable (rights, a folder of that name): as if it were not there
        }
        const up = path.dirname(dir);
        if (up === dir) break;
        dir = up;
    }
    return found;
}

/** The RULES.md files as they go into the prompt: each cut at MAX_RULES. */
export function rulesFiles(folder: string): RulesFile[] {
    return rulesSources(folder).map((f) => ({ path: f.path, text: f.text.slice(0, MAX_RULES), cut: f.text.length > MAX_RULES }));
}

/**
 * Where a new RULES.md may go for a bot: its folder and every folder above it inside the allowed roots, without one
 * already, innermost first. Above the allowed roots nothing: there the backend may not create anything else either.
 */
export function rulesPlaces(folder: string): string[] {
    if (!folder) return [];
    const places: string[] = [];
    let dir = path.resolve(folder);
    for (let i = 0; i < MAX_DEPTH && underAllowedRoot(dir); i++) {
        if (!fs.existsSync(path.join(dir, RULES_FILE))) places.push(dir.replace(/\\/g, '/'));
        const up = path.dirname(dir);
        if (up === dir) break;
        dir = up;
    }
    return places;
}

/** A new RULES.md from OpenFolk's templates, in the app's language: a head and one section per block chosen. */
export function rulesTemplate(blocks: readonly RulesBlock[]): string {
    return [t('rules.template.head'), ...blocks.map((b) => t(`rules.template.${b}`))].join('\n\n') + '\n';
}

/**
 * Writes a RULES.md from the templates into `target`, which must be one of the bot's places (rulesPlaces); a folder
 * above the bot's own only for admins, as it binds every bot below it. Never overwrites a file that is there by now.
 * Returns the file's path.
 */
export function createRules(botFolder: string, target: string, blocks: readonly RulesBlock[], admin: boolean): string {
    const dir = path.resolve(target);
    if (!rulesPlaces(botFolder).some((p) => path.resolve(p) === dir)) throw new Error(t('rules.notAPlace'));
    if (!admin && !isUnder(dir, botFolder)) throw new Error(t('rules.adminOnly'));
    const file = path.join(dir, RULES_FILE);
    try {
        fs.writeFileSync(file, rulesTemplate(blocks), { flag: 'wx' });
    } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(t('rules.exists'), { cause: e });
        throw e;
    }
    return file.replace(/\\/g, '/');
}

/** The rules as a block of the system prompt: the files in full, or OpenFolk's minimum where there is none. */
export function rulesPrompt(folder: string): string {
    const files = rulesFiles(folder);
    if (!files.length) return t('rules.minimum');
    const lines = [t('rules.heading')];
    // a head with deny_paths, always_ask or allowed_hosts is enforced (rules-hard.ts): the bot learns it is no wish
    if (files.some((f) => /^---[ \t]*\r?\n/.test(f.text))) lines.push(t('rules.hard'));
    for (const f of files) lines.push('', t('rules.file', { path: f.path }), f.text, ...(f.cut ? [t('rules.cut', { path: f.path })] : []));
    return lines.join('\n');
}
