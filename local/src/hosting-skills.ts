// The hosting skills ship with OpenFolk (local/skills/hosting/<skill>/SKILL.md + scripts) and are copied into the cloud
// agent's folder under .claude/skills/<skill>/, where Claude Code finds them and the other engines read them by the
// path the system prompt names. Copied anew whenever a bot is made the cloud agent, so an update of OpenFolk reaches it.

import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './restart.ts';

export const SKILLS_DIR = path.join(REPO, 'local', 'skills', 'hosting');

/** The skills shipped: the folders with a SKILL.md. */
export function shippedSkills(dir = SKILLS_DIR): string[] {
    try {
        return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'SKILL.md'))).map((e) => e.name).sort();
    } catch {
        return [];
    }
}

/** Copies every shipped skill into the bot's folder; returns their names. Existing files are replaced, others kept. */
export function installHostingSkills(folder: string, dir = SKILLS_DIR): string[] {
    const names = shippedSkills(dir);
    for (const name of names) {
        const to = path.join(folder, '.claude', 'skills', name);
        fs.mkdirSync(to, { recursive: true });
        for (const f of fs.readdirSync(path.join(dir, name))) fs.copyFileSync(path.join(dir, name, f), path.join(to, f));
    }
    return names;
}

/**
 * Puts back the shipped skills the folder lacks; those there stay as they are (the bot or the user may have changed
 * them). For the cloud agent at the start of every session: its folder may have moved, or it runs on another machine
 * now, and the prompt names the skills as being there (a bot found none, 2026-12-10). Returns the names put back.
 */
export function ensureHostingSkills(folder: string, dir = SKILLS_DIR): string[] {
    const missing = shippedSkills(dir).filter((name) => !fs.existsSync(path.join(folder, '.claude', 'skills', name, 'SKILL.md')));
    for (const name of missing) {
        try {
            const to = path.join(folder, '.claude', 'skills', name);
            fs.mkdirSync(to, { recursive: true });
            for (const f of fs.readdirSync(path.join(dir, name))) {
                if (!fs.existsSync(path.join(to, f))) fs.copyFileSync(path.join(dir, name, f), path.join(to, f));
            }
        } catch (err) {
            console.warn(`hosting: skill ${name} not put into ${folder}: ${(err as Error).message}`);
        }
    }
    return missing;
}
