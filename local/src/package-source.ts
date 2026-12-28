// Fetching an agent package without running any of it: the repository is cloned into a staging folder of the account
// (no hook templates, no hooks path, no submodules, no LFS smudge), the chosen tag is checked out, and the manifest,
// the knowledge files, the picture and the skills are read as data. What could run later on its own (Claude settings
// with hooks, .mcp.json, the other engines' configuration, editor tasks) is listed, so the preview can name it and
// the installer can disarm it. Nothing here starts a process but git.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { latestTag, MANIFEST_FILE, parseManifest, type Manifest } from './agent-package.ts';
import { git } from './git.ts';
import { removeTree } from './remove-tree.ts';
import { fileHelper } from './setups.ts';
import { accountPath, PRIVATE } from './store.ts';

const CLONE_TIMEOUT_MS = 10 * 60_000;
/** A staging clone nobody installed is removed after this long. */
const STAGING_TTL_MS = 60 * 60_000;
const MAX_KNOWLEDGE_BYTES = 16_000;
/** What one fact may hold (knowledge.ts MAX_TEXT). */
const MAX_FACT_TEXT = 4000;
const MAX_AVATAR_BYTES = 300_000;
const MAX_TEXT_SHOWN = 20_000;

/**
 * Files and folders that would act without being asked: hooks and permissions of Claude Code, MCP servers, the other
 * engines' and editors' configuration. Matched against paths relative to the package.
 */
export const ACTIVE_CONFIG = [
    '.claude/settings.json', '.claude/settings.local.json', '.mcp.json', '.codex', '.opencode', 'opencode.json', 'opencode.jsonc',
    '.cursor', '.vscode/tasks.json', '.vscode/settings.json', '.github/copilot-instructions.md', '.gitmodules',
] as const;

export interface PackageSkill {
    name: string;
    description: string;
    /** Files of the skill folder, relative to it. */
    files: string[];
    /** Listed in the manifest; a skill found in the folder but not listed is shown too. */
    declared: boolean;
}

export interface StagedPackage {
    stagingId: string;
    folder: string;
    url: string;
    /** The tag checked out, or '' for the branch's head (unpublished state). */
    ref: string;
    commit: string;
    tags: string[];
    manifest: Manifest;
    /** Knowledge texts by name, without a front matter of their own. */
    knowledge: Record<string, string>;
    /** data: URL, or '' */
    avatar: string;
    skills: PackageSkill[];
    /** Paths of ACTIVE_CONFIG that exist; disarmed at the installation. */
    activeConfig: string[];
    /** npm scripts that npm would run on its own (install hooks): shown, never run. */
    installScripts: string[];
    /** Whether a token was given for a private repository (its file lies in the account's data), and its user. */
    token: boolean;
    user: string;
    /** The catalog it came from at its checked commit (catalog.ts); missing for a free address. */
    curated?: { catalog: string };
}

export class PackageError extends Error {
    readonly errors: string[];
    constructor(message: string, errors: string[] = []) {
        super(message);
        this.errors = errors;
    }
}

const stagingRoot = () => accountPath('package-staging');
export const tokenFile = (name: string) => accountPath('package-git', `${name}.credentials`);

/** git with nothing of the user's that could run on content from elsewhere. */
export function quietGit(cwd: string, args: string[], extra: string[] = [], timeout = 60_000): Promise<string> {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_LFS_SKIP_SMUDGE: '1', GIT_TEMPLATE_DIR: '' };
    const noHooks = path.join(stagingRoot(), 'no-hooks');
    return git(cwd, ['-c', `core.hooksPath=${noHooks}`, '-c', 'submodule.recurse=false', '-c', 'core.fsmonitor=false', ...extra, ...args], timeout, env);
}

function credentialArgs(stagingId: string, user: string): string[] {
    return ['-c', 'credential.helper=', '-c', `credential.helper=${fileHelper(tokenFile(stagingId), user)}`];
}

/** Removes staging clones older than an hour (and with `all` every one), e.g. at the start and before a new one. */
export function cleanStaging(all = false, now = Date.now()): void {
    let entries: fs.Dirent[];
    try {
        entries = fs.readdirSync(stagingRoot(), { withFileTypes: true });
    } catch {
        return;
    }
    for (const e of entries) {
        if (!e.isDirectory() || e.name === 'no-hooks') continue;
        const p = path.join(stagingRoot(), e.name);
        if (all || now - fs.statSync(p).mtimeMs > STAGING_TTL_MS) {
            removeTree(p);
            fs.rmSync(tokenFile(e.name), { force: true });
        }
    }
}

export function stagingFolder(stagingId: string): string {
    if (!/^[a-f0-9]{16}$/.test(stagingId)) throw new PackageError('unknown package');
    return path.join(stagingRoot(), stagingId);
}

export function dropStaging(stagingId: string): void {
    const p = stagingFolder(stagingId);
    if (fs.existsSync(p)) removeTree(p);
    fs.rmSync(tokenFile(stagingId), { force: true });
}

/**
 * Clones `url` into a new staging folder and checks out `ref` (a tag; missing: the highest SemVer tag, else the
 * default branch's head) on the default branch, so that later tags arrive by fast-forward. `token`: for a private
 * repository, kept in a file of the account and handed to git by a credential helper, never in the address.
 */
/**
 * `commit`: the commit the catalog checked; the tag has to point to it, else the package is refused (a moved tag or
 * a changed repository is no longer what was checked).
 */
export async function stagePackage(input: { url: string; ref?: string; token?: string; user?: string; commit?: string }): Promise<StagedPackage> {
    cleanStaging();
    const stagingId = crypto.randomBytes(8).toString('hex');
    const folder = stagingFolder(stagingId);
    fs.mkdirSync(path.join(stagingRoot(), 'no-hooks'), { recursive: true });
    const creds: string[] = [];
    if (input.token) {
        fs.mkdirSync(path.dirname(tokenFile(stagingId)), { recursive: true, mode: 0o700 });
        fs.writeFileSync(tokenFile(stagingId), input.token, { mode: PRIVATE });
        creds.push(...credentialArgs(stagingId, input.user ?? ''));
    }
    try {
        await quietGit(stagingRoot(), ['clone', '--no-checkout', '--template=', '--', input.url.trim(), stagingId], creds, CLONE_TIMEOUT_MS);
        const tags = (await quietGit(folder, ['tag', '--list'])).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        const ref = input.ref?.trim() || latestTag(tags) || '';
        if (ref && !tags.includes(ref)) throw new PackageError(`no tag ${ref} in the repository`);
        const branch = (await quietGit(folder, ['symbolic-ref', '--short', 'HEAD'])).trim();
        await quietGit(folder, ref ? ['checkout', '-q', '-B', branch, `refs/tags/${ref}`] : ['checkout', '-q', branch]);
        const commit = (await quietGit(folder, ['rev-parse', 'HEAD'])).trim();
        if (input.commit && commit !== input.commit) throw new PackageError(`the tag ${ref} no longer points to the checked commit ${input.commit.slice(0, 7)} but to ${commit.slice(0, 7)}; it was not installed`);
        const read = readPackage(folder);
        return { stagingId, folder, url: input.url.trim(), ref, commit, tags, token: !!input.token, user: input.user ?? '', ...read };
    } catch (e) {
        dropStaging(stagingId);
        if (e instanceof PackageError) throw e;
        throw new PackageError((e as Error).message.replace(/\/\/[^@/\s]*@/g, '//…@'));
    }
}

/**
 * Stages files that come from a folder of this machine instead of a repository (the workshop, workshop.ts): `fill`
 * writes them, a repository of their own is made around them, so everything after goes as with a fetched package.
 */
export async function stageFiles(source: string, fill: (folder: string) => Promise<void>): Promise<StagedPackage> {
    cleanStaging();
    const stagingId = crypto.randomBytes(8).toString('hex');
    const folder = stagingFolder(stagingId);
    fs.mkdirSync(path.join(stagingRoot(), 'no-hooks'), { recursive: true });
    fs.mkdirSync(folder);
    try {
        await fill(folder);
        const read = readPackage(folder);
        await quietGit(folder, ['init', '--quiet', '--template=']);
        await quietGit(folder, ['add', '-A'], ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false']);
        await quietGit(folder, ['commit', '--quiet', '--no-gpg-sign', '-m', 'Test copy'], ['-c', 'user.name=OpenFolk', '-c', 'user.email=openfolk@localhost']);
        const commit = (await quietGit(folder, ['rev-parse', 'HEAD'])).trim();
        return { stagingId, folder, url: source, ref: '', commit, tags: [], token: false, user: '', ...read };
    } catch (e) {
        dropStaging(stagingId);
        throw e;
    }
}

/** Reads a package folder as data; throws a PackageError listing what is wrong with the manifest. */
export function readPackage(folder: string): Pick<StagedPackage, 'manifest' | 'knowledge' | 'avatar' | 'skills' | 'activeConfig' | 'installScripts'> {
    let text: string;
    try {
        text = fs.readFileSync(path.join(folder, MANIFEST_FILE), 'utf8');
    } catch {
        throw new PackageError(`no ${MANIFEST_FILE} in the repository`);
    }
    const r = parseManifest(text);
    if (!r.ok) throw new PackageError(`${MANIFEST_FILE} is not valid`, r.errors);
    const m = r.manifest;
    const errors: string[] = [];
    const knowledge: Record<string, string> = {};
    for (const k of m.knowledge) {
        const t = readInside(folder, k.file, MAX_KNOWLEDGE_BYTES);
        const text = t === null ? '' : withoutFrontMatter(t);
        if (t === null) errors.push(`knowledge.${k.name}: ${k.file} missing, outside the package or larger than ${MAX_KNOWLEDGE_BYTES} bytes`);
        else if (!text || text.length > MAX_FACT_TEXT) errors.push(`knowledge.${k.name}: ${k.file} is empty or longer than ${MAX_FACT_TEXT} characters`);
        else knowledge[k.name] = text;
    }
    let avatar = '';
    if (m.avatar) {
        avatar = pictureOf(folder, m.avatar);
        if (!avatar) errors.push(`avatar: ${m.avatar} is not a PNG, JPEG or WebP of at most ${MAX_AVATAR_BYTES / 1000} KB`);
    }
    const skills = skillsOf(folder, m.skills);
    for (const s of m.skills) if (!skills.some((x) => x.declared && x.name === s)) errors.push(`skills: .claude/skills/${s}/SKILL.md missing`);
    if (errors.length) throw new PackageError(`${MANIFEST_FILE} is not valid`, errors);
    return { manifest: m, knowledge, avatar, skills, activeConfig: ACTIVE_CONFIG.filter((p) => fs.existsSync(path.join(folder, p))), installScripts: installScripts(folder) };
}

/** A file inside `folder` (no symlink leading out), at most `max` bytes, as text; null otherwise. */
function readInside(folder: string, rel: string, max: number): string | null {
    const buf = readInsideRaw(folder, rel, max);
    return buf ? buf.toString('utf8') : null;
}

function readInsideRaw(folder: string, rel: string, max: number): Buffer | null {
    try {
        const root = fs.realpathSync(folder);
        const real = fs.realpathSync(path.join(folder, rel));
        if (!real.startsWith(root + path.sep)) return null;
        const st = fs.statSync(real);
        if (!st.isFile() || st.size > max) return null;
        return fs.readFileSync(real);
    } catch {
        return null;
    }
}

function withoutFrontMatter(text: string): string {
    return text.replace(/^﻿/, '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
}

/** By the file's own first bytes, not its name: never SVG (it can carry script). */
function pictureOf(folder: string, rel: string): string {
    const b = readInsideRaw(folder, rel, MAX_AVATAR_BYTES);
    if (!b) return '';
    const type = b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG' ? 'png'
        : b[0] === 0xff && b[1] === 0xd8 ? 'jpeg'
        : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : '';
    return type ? `data:image/${type};base64,${b.toString('base64')}` : '';
}

/**
 * The lines about a package bot's folder for its system prompt. Claude Code reads .claude/skills itself but not
 * AGENTS.md (the package's instructions for every engine); Codex reads AGENTS.md and only .agents/skills; the ACP
 * engines differ by version. So Claude is pointed to AGENTS.md when there is no CLAUDE.md, and every other engine
 * gets the skills with name, description and the path of their SKILL.md, to read when a task fits.
 */
export function packagePromptLines(folder: string, engine: string): { agentsMd: boolean; skills: { name: string; description: string; file: string }[] } {
    const has = (rel: string) => fs.existsSync(path.join(folder, rel));
    const agentsMd = engine === 'claude' && has('AGENTS.md') && !has('CLAUDE.md') && !has('.claude/CLAUDE.md');
    const skills = engine === 'claude' ? [] : skillsOf(folder, []).map((s) => ({ name: s.name, description: s.description, file: `${folder.replace(/[\\/]+$/, '')}/.claude/skills/${s.name}/SKILL.md` }));
    return { agentsMd, skills };
}

function skillsOf(folder: string, declared: string[]): PackageSkill[] {
    const dir = path.join(folder, '.claude', 'skills');
    let names: string[] = [];
    try {
        names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'SKILL.md'))).map((e) => e.name).sort();
    } catch { /* none */ }
    return names.map((name) => {
        const head = readInside(folder, `.claude/skills/${name}/SKILL.md`, 200_000)?.slice(0, 2000) ?? '';
        const description = /^description:\s*(.+)$/m.exec(head)?.[1].trim().replace(/^["']|["']$/g, '') ?? '';
        return { name, description, files: filesIn(path.join(dir, name)).slice(0, 100), declared: declared.includes(name) };
    });
}

function filesIn(dir: string, prefix = ''): string[] {
    let out: string[] = [];
    try {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const rel = prefix ? `${prefix}/${e.name}` : e.name;
            if (e.isDirectory()) out = out.concat(filesIn(path.join(dir, e.name), rel));
            else out.push(rel);
        }
    } catch { /* unreadable */ }
    return out.sort();
}

/** The npm lifecycle scripts that run by themselves on `npm install`, in package.json files up to two levels down. */
function installScripts(folder: string): string[] {
    const hooks = ['preinstall', 'install', 'postinstall', 'prepare'];
    const out: string[] = [];
    for (const rel of ['package.json', ...subPackageJsons(folder)]) {
        const t = readInside(folder, rel, 200_000);
        if (!t) continue;
        try {
            const scripts = (JSON.parse(t) as { scripts?: Record<string, string> }).scripts ?? {};
            for (const h of hooks) if (typeof scripts[h] === 'string') out.push(`${rel}: ${h}: ${scripts[h].slice(0, 200)}`);
        } catch { /* not JSON */ }
    }
    return out;
}

function subPackageJsons(folder: string): string[] {
    const out: string[] = [];
    try {
        for (const e of fs.readdirSync(folder, { withFileTypes: true })) {
            if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
            if (fs.existsSync(path.join(folder, e.name, 'package.json'))) out.push(`${e.name}/package.json`);
        }
    } catch { /* unreadable */ }
    return out;
}

/** Text for the preview, cut where it would get too long for a frame. */
export function shown(text: string): string {
    return text.length > MAX_TEXT_SHOWN ? text.slice(0, MAX_TEXT_SHOWN) + '\n…' : text;
}
