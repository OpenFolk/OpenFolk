// Store attachments from the phone, read files for download, collect bot info.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from './config.ts';
import { cleanConnectors, connectorsIn, deniedConnectors } from './claude-connectors.ts';
import { claudeConfigDir, claudeUserFile, engineHome } from './engine-home.ts';
import { machineSettings } from './machine-settings.ts';
import { t } from './i18n.ts';
import { accountPath, PRIVATE } from './store.ts';
import { accountFolders } from './account-folders.ts';
import { isUnder, loadBots, realPath, underAllowedRoot } from './bots.ts';
import type { Attachment, ConnectorEntry, Engine, SkillEntry, UploadInput } from '../../shared/protocol.ts';

export const MAX_FILE = 20 * 1024 * 1024;
/** Size of one piece of a download in Base64 characters (768 KiB of the file): small enough for a bar that moves on a phone. */
export const FILE_PART = 1024 * 1024;

/** Cuts a Base64 text into slices of at most `size` characters at multiples of 4, so the slices join to the whole. */
export function splitBase64(data: string, size: number): string[] {
    const step = Math.max(4, size - (size % 4));
    const out: string[] = [];
    for (let i = 0; i < data.length; i += step) out.push(data.slice(i, i + step));
    return out.length ? out : [''];
}

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

const MIME: Record<string, string> = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
    '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/markdown',
    '.json': 'application/json', '.csv': 'text/csv', '.html': 'text/html', '.zip': 'application/zip',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac',
    '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
};

export function mimeOf(file: string): string {
    return MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}

function safeName(name: string): string {
    return name.replace(/[^\w.\- äöüÄÖÜß]+/g, '_').slice(-120) || 'file';
}

export interface Saved {
    attachment: Attachment;
    /** Content block for Claude (image or PDF), otherwise null */
    block: Record<string, unknown> | null;
}

/** A preview only as a picture's own data (data:image/…), never an address the apps would load from elsewhere. */
export function previewOf(thumb: unknown): string | undefined {
    return typeof thumb === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(thumb) ? thumb : undefined;
}

/**
 * A path for a kept file in `dir` that no other file has: the time to the second, then the name; a second file of the
 * same name in the same second (two pasted "image.png") gets "-2", "-3" … instead of overwriting the first (#100).
 */
export function freshUploadPath(dir: string, name: string): string {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safe = safeName(name);
    const dot = safe.lastIndexOf('.');
    const [base, ext] = dot > 0 ? [safe.slice(0, dot), safe.slice(dot)] : [safe, ''];
    for (let n = 1; ; n++) {
        const p = path.join(dir, `${stamp}-${n === 1 ? safe : `${base}-${n}${ext}`}`);
        if (!fs.existsSync(p)) return p;
    }
}

/** Stores uploads under the account's uploads/<chat>/ and builds matching content blocks. */
export function saveUploads(chatId: string, uploads: UploadInput[]): Saved[] {
    const folder = accountPath('uploads', chatId.replace(/[^a-z0-9-]/gi, '_'));
    fs.mkdirSync(folder, { recursive: true });
    return uploads.map((u) => {
        const data = Buffer.from(u.data, 'base64');
        if (data.length > MAX_FILE) throw new Error(t('files.uploadTooLarge', { name: u.name }));
        const p = freshUploadPath(folder, u.name);
        fs.writeFileSync(p, data, { mode: PRIVATE });
        const type = u.type || mimeOf(u.name);
        const attachment: Attachment = { name: u.name, type, size: data.length, path: p.replace(/\\/g, '/'), thumb: previewOf(u.thumb), machine: config.machine,
            durationMs: typeof u.durationMs === 'number' ? Math.round(u.durationMs) : undefined };
        let block: Record<string, unknown> | null = null;
        if (IMAGE_TYPES.has(type) && data.length <= 5 * 1024 * 1024) {
            block = { type: 'image', source: { type: 'base64', media_type: type, data: u.data } };
        } else if (type === 'application/pdf' && data.length <= 20 * 1024 * 1024) {
            block = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: u.data }, title: u.name };
        }
        return { attachment, block };
    });
}

/** File names that are never handed out ('zugangsdaten' is German for credentials, common in existing setups). */
export const SECRET = /\.env(\.|$)|\.(pem|key|pfx|p12|ppk)$|^id_(rsa|ed25519|ecdsa)|zugangsdaten|credentials|secrets\./i;

/**
 * Dot folders and app data directly under the user's home: the logins of the CLIs (~/.claude, ~/.codex, ~/.gemini,
 * ~/.ssh), browser profiles and the transcripts of every session live there.
 */
function homeConfig(abs: string): boolean {
    const home = realPath(os.homedir());
    if (!isUnder(abs, home)) return false;
    const first = path.relative(home, realPath(abs)).split(path.sep)[0] ?? '';
    return first.startsWith('.') || /^(AppData|Library)$/i.test(first);
}

/**
 * Secrets, the backend's own data (push keys, bots, history; uploads excepted) and the CLIs' logins under home.
 * `owner`: a bot's folder; lies it in such a dot folder itself (~/.claude/skills), its files are not "logins".
 */
export function fileBlocked(abs: string, owner?: string): boolean {
    if (SECRET.test(path.basename(abs)) || /zugangsdaten/i.test(abs)) return true;
    if (isUnder(abs, accountPath('uploads'))) return false;
    if (isUnder(abs, config.dataDir)) return true;
    return homeConfig(abs) && !(owner && homeConfig(owner) && isUnder(abs, owner));
}

/**
 * Files are handed out only from a bot's folder (any bot's, groups mix them) and from the uploads, not from
 * everything under ALLOWED_ROOTS: a paired device must not be able to fetch the rest of the disk. A bot folder that
 * itself lies in a dot folder under home (e.g. one for ~/.claude/skills) keeps working.
 */
function checkAccess(p: string): string {
    const abs = realPath(p);
    if (fileBlocked(abs)) throw new Error(t('files.blocked'));
    if (isUnder(abs, accountPath('uploads'))) return abs;
    // an account limited to some folders (account-folders.ts) reads no bot folder outside them either
    const limited = accountFolders() !== null;
    const owners = loadBots().map((b) => b.folder).filter((f) => isUnder(abs, f) && (!limited || underAllowedRoot(f)));
    if (!owners.length) throw new Error(t('files.outsideAllowed'));
    if (homeConfig(abs) && !owners.some(homeConfig)) throw new Error(t('files.blocked'));
    return abs;
}

/** Read a file for download; only from bot folders or the upload folder. */
export function readFile(p: string): { name: string; mime: string; data: string } {
    const abs = checkAccess(p);
    // gone meanwhile (deleted, moved): said in words instead of the raw "ENOENT: no such file or directory, stat …"
    if (!fs.existsSync(abs)) throw new Error(t('files.gone', { name: path.basename(abs) }));
    const st = fs.statSync(abs);
    if (!st.isFile()) throw new Error(t('files.notAFile'));
    if (st.size > MAX_FILE) throw new Error(t('files.tooLarge'));
    return { name: path.basename(abs), mime: mimeOf(abs), data: fs.readFileSync(abs).toString('base64') };
}

/**
 * Checks a file a bot wants to send and describes it as an attachment. With `chatId` the file is copied into the
 * chat's uploads at once and the attachment points to the copy: a bot often sends a screenshot or an export and
 * deletes it right afterwards, and the app then found nothing to open (ENOENT, 2026-12-05).
 */
export function botFile(folder: string, p: string, chatId?: string): Attachment {
    const shown = path.resolve(folder, p);
    const abs = checkAccess(shown);
    const st = fs.statSync(abs);
    if (!st.isFile()) throw new Error(t('files.notAFile'));
    if (st.size > MAX_FILE) throw new Error(t('files.tooLarge'));
    const name = path.basename(shown);
    let kept = shown;
    if (chatId) {
        const dir = accountPath('uploads', chatId.replace(/[^a-z0-9-]/gi, '_'));
        fs.mkdirSync(dir, { recursive: true });
        kept = freshUploadPath(dir, name);
        fs.copyFileSync(abs, kept);
        fs.chmodSync(kept, PRIVATE);
    }
    return { name, type: mimeOf(shown), size: st.size, path: kept.replace(/\\/g, '/'), machine: config.machine };
}

/** A picture made for a chat (make_image) as an attachment: kept in the chat's uploads, named after its prompt. */
export function botImage(dataUrl: string, title: string, chatId: string): Attachment {
    const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/s.exec(dataUrl);
    if (!m) throw new Error(t('files.notAFile'));
    const words = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    const name = `${words || 'image'}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    const dir = accountPath('uploads', chatId.replace(/[^a-z0-9-]/gi, '_'));
    fs.mkdirSync(dir, { recursive: true });
    const kept = freshUploadPath(dir, name);
    const bytes = Buffer.from(m[2], 'base64');
    fs.writeFileSync(kept, bytes, { mode: PRIVATE });
    return { name, type: `image/${m[1]}`, size: bytes.length, path: kept.replace(/\\/g, '/'), machine: config.machine };
}

// ---- Bot info ----

function skillName(file: string, fallback: string): string {
    try {
        const head = fs.readFileSync(file, 'utf8').slice(0, 600);
        return /^name:\s*(.+)$/m.exec(head)?.[1].trim() ?? fallback;
    } catch {
        return fallback;
    }
}

function skillsIn(folder: string): string[] {
    try {
        return fs.readdirSync(folder, { withFileTypes: true })
            .filter((e) => e.isDirectory() && fs.existsSync(path.join(folder, e.name, 'SKILL.md')))
            .map((e) => skillName(path.join(folder, e.name, 'SKILL.md'), e.name));
    } catch {
        return [];
    }
}

/** Name and description from the head of a SKILL.md, the folder's name when it has none. */
function skillHead(file: string, fallback: string): { name: string; description: string } {
    try {
        const head = fs.readFileSync(file, 'utf8').slice(0, 1500);
        const name = /^name:\s*(.+)$/m.exec(head)?.[1].trim() || fallback;
        const description = (/^description:\s*(.+)$/m.exec(head)?.[1].trim() || '').replace(/^["']|["']$/g, '');
        return { name, description };
    } catch {
        return { name: fallback, description: '' };
    }
}

/** The skills of one skills folder, each with its source. */
function skillEntries(dir: string, entry: Omit<SkillEntry, 'name' | 'description'>): SkillEntry[] {
    try {
        return fs.readdirSync(dir, { withFileTypes: true })
            .filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'SKILL.md')))
            .map((e) => ({ ...skillHead(path.join(dir, e.name, 'SKILL.md'), e.name), ...entry, ...(entry.source === 'plugin' ? {} : { key: e.name }) }));
    } catch {
        return [];
    }
}

/**
 * What a new chat gets to run a skill or command (wish of the user, 2026-12-10): for Claude the slash command, which
 * Claude Code runs from the start of the message (a plugin's with its name in front), for Codex a sentence naming the
 * skill, which Codex then loads.
 */
function runText(s: SkillEntry, engine: Engine): string {
    if (engine !== 'claude') return t('files.skillRun', { name: s.name });
    return `/${s.source === 'plugin' && s.from ? `${s.from}:` : ''}${s.name}`;
}

/** Description of a command file: its "description:" in the head, else its first line of text (as Claude Code shows it). */
function commandHead(file: string): string {
    try {
        const text = fs.readFileSync(file, 'utf8').slice(0, 1500).replace(/\r\n/g, '\n');
        const front = /^---\n([\s\S]*?)\n---\n?/.exec(text);
        const described = front && /^description:\s*(.+)$/m.exec(front[1])?.[1].trim().replace(/^["']|["']$/g, '');
        if (described) return described;
        const body = front ? text.slice(front[0].length) : text;
        return (body.split('\n').find((l) => l.trim()) ?? '').replace(/^#+\s*/, '').trim().slice(0, 200);
    } catch {
        return '';
    }
}

/**
 * The slash commands of one commands folder of Claude Code (.claude/commands): one .md file each, also in subfolders
 * (which only sort them; the command is named after the file). The key is the path below the folder.
 */
function commandEntries(dir: string, entry: Omit<SkillEntry, 'name' | 'description'>, sub = '', depth = 0): SkillEntry[] {
    let items: fs.Dirent[];
    try {
        items = fs.readdirSync(path.join(dir, sub), { withFileTypes: true });
    } catch {
        return [];
    }
    return items.flatMap((e) => {
        const rel = sub ? `${sub}/${e.name}` : e.name;
        if (e.isDirectory()) return depth < 3 ? commandEntries(dir, entry, rel, depth + 1) : [];
        if (!e.isFile() || !e.name.toLowerCase().endsWith('.md')) return [];
        const name = e.name.slice(0, -3);
        return [{ name, description: commandHead(path.join(dir, rel)), ...entry, kind: 'command' as const, ...(entry.source === 'plugin' ? {} : { key: rel }) }];
    });
}

/**
 * The folders above the bot's whose .claude/skills Claude Code reads too: up to the root of the git repository the
 * folder lies in, without one up to the top, never the home folder (as Claude Code walks them).
 */
function skillParents(folder: string): string[] {
    const home = path.resolve(os.homedir()).toLowerCase();
    const out: string[] = [];
    let dir = path.resolve(folder);
    if (fs.existsSync(path.join(dir, '.git'))) return out;
    for (;;) {
        const up = path.dirname(dir);
        if (up === dir || up.toLowerCase() === home) return out;
        dir = up;
        out.push(dir);
        if (fs.existsSync(path.join(dir, '.git'))) return out;
    }
}

/** The plugins of Claude Code that hold for the folder: installed for the user, or for this project. */
function pluginSkills(folder: string): SkillEntry[] {
    try {
        const file = path.join(claudeConfigDir(), 'plugins', 'installed_plugins.json');
        const json = JSON.parse(fs.readFileSync(file, 'utf8')) as { plugins?: Record<string, { scope?: string; installPath?: string; projectPath?: string }[]> };
        const here = path.resolve(folder).toLowerCase();
        return Object.entries(json.plugins ?? {}).flatMap(([id, installs]) => {
            const fit = installs.find((x) => x.installPath && (x.scope === 'user' || (x.projectPath && path.resolve(x.projectPath).toLowerCase() === here)));
            if (!fit) return [];
            const entry = { source: 'plugin' as const, from: id.split('@')[0], engine: 'claude' as const };
            return [...skillEntries(path.join(fit.installPath!, 'skills'), entry), ...commandEntries(path.join(fit.installPath!, 'commands'), entry)];
        });
    } catch {
        return [];
    }
}

/**
 * The bot's skills one by one with where they come from (wish of the user, 2026-12-10): its folder, the folders above
 * it that Claude Code reads, and those of the engine it runs on: Claude's user folder and plugins, Codex's user folder.
 */
/** SkillEntry.from of a skill in ~/.agents/skills, which Codex reads besides its own folder, whatever CODEX_HOME says. */
const AGENTS = '~/.agents/skills';
const agentsSkills = (): string => path.join(os.homedir(), '.agents', 'skills');

/** The skills folder a skill of the list lies in, or null for one the bot does not see (or a plugin's). */
function skillsDirOf(folder: string, engine: Engine, source: SkillEntry['source'], from?: string): string | null {
    if (source === 'folder') return path.join(folder, '.claude', 'skills');
    if (source === 'parent') {
        const dir = skillParents(folder).find((d) => d.split(path.sep).join('/') === from);
        return dir ? path.join(dir, '.claude', 'skills') : null;
    }
    if (source === 'user' && engine === 'claude') return path.join(claudeConfigDir(), 'skills');
    if (source === 'user' && engine === 'codex' && from === AGENTS) return engineHome('codex') ? null : agentsSkills();
    if (source === 'user' && engine === 'codex') return path.join(engineHome('codex') ?? (process.env.CODEX_HOME || path.join(os.homedir(), '.codex')), 'skills');
    return null;
}

/**
 * Deletes one skill of the bot's list, its whole folder (wish of the user, 2026-12-10), or one command, its file: only
 * one the list names (the bot's folder, a folder above it, the engine's user folder), never a plugin's, and only a
 * folder that holds a SKILL.md or a .md file below the commands folder.
 */
export function deleteSkill(folder: string, engine: Engine, source: SkillEntry['source'], from: string | undefined, key: string, kind: 'skill' | 'command' = 'skill'): void {
    const skills = skillsDirOf(folder, engine, source, from);
    if (!skills || !key) throw new Error(t('files.skillUnknown'));
    if (kind === 'command') {
        if (engine !== 'claude' && source === 'user') throw new Error(t('files.skillUnknown'));
        const base = path.join(path.dirname(skills), 'commands');
        const file = path.resolve(base, key);
        const inside = file.toLowerCase().startsWith(path.resolve(base).toLowerCase() + path.sep);
        if (!inside || !file.toLowerCase().endsWith('.md') || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error(t('files.skillUnknown'));
        fs.rmSync(file);
        return;
    }
    if (key !== path.basename(key) || key === '.' || key === '..') throw new Error(t('files.skillUnknown'));
    const dir = path.join(skills, key);
    if (!fs.existsSync(path.join(dir, 'SKILL.md'))) throw new Error(t('files.skillUnknown'));
    fs.rmSync(dir, { recursive: true, force: true });
}

export function skillsOf(folder: string, engine: Engine): SkillEntry[] {
    const list = [
        ...skillEntries(path.join(folder, '.claude', 'skills'), { source: 'folder' }),
        ...skillParents(folder).flatMap((dir) => skillEntries(path.join(dir, '.claude', 'skills'), { source: 'parent', from: dir.split(path.sep).join('/') })),
    ];
    // Claude Code's slash commands (.claude/commands) beside the skills (wish of the user, 2026-12-10); Codex has none
    if (engine === 'claude') {
        list.push(
            ...skillEntries(path.join(claudeConfigDir(), 'skills'), { source: 'user', engine: 'claude' }), ...pluginSkills(folder),
            ...commandEntries(path.join(folder, '.claude', 'commands'), { source: 'folder' }),
            ...skillParents(folder).flatMap((dir) => commandEntries(path.join(dir, '.claude', 'commands'), { source: 'parent', from: dir.split(path.sep).join('/') })),
            ...commandEntries(path.join(claudeConfigDir(), 'commands'), { source: 'user', engine: 'claude' }),
        );
    }
    if (engine === 'codex') {
        const codex = engineHome('codex') ?? (process.env.CODEX_HOME || path.join(os.homedir(), '.codex'));
        list.push(...skillEntries(path.join(codex, 'skills'), { source: 'user', engine: 'codex' }));
        // the machine owner's folder: another account's bots see its skills too, but do not delete them
        const shared = skillEntries(agentsSkills(), { source: 'user', engine: 'codex', from: AGENTS });
        list.push(...(engineHome('codex') ? shared.map((s) => ({ ...s, key: undefined })) : shared));
    }
    return list.map((s) => ({ ...s, run: runText(s, engine), ...(engine === 'claude' ? { option: skillOption(s) } : {}) }));
}

/**
 * The skill list's lines in tokens from getContextUsage (skills.skillFrontmatter), by SkillEntry.option: a plugin's as
 * "plugin:name" unless its name already says so; two of one name add up.
 */
export function skillTokens(list: readonly { name: string; pluginName?: string; tokens: number }[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const s of list) {
        if (!s.name || !(s.tokens >= 0)) continue;
        const key = s.pluginName && !s.name.includes(':') ? `${s.pluginName}:${s.name}` : s.name;
        out[key] = (out[key] ?? 0) + s.tokens;
    }
    return out;
}

/** A skill's name in Claude Code's `skills` option and in Bot.skillsOff: the name, a plugin's as "plugin:name". */
export function skillOption(s: Pick<SkillEntry, 'name' | 'source' | 'from'>): string {
    return s.source === 'plugin' && s.from ? `${s.from}:${s.name}` : s.name;
}

/**
 * The skills a Claude session of the bot lists unless it gets all (Bot.allSkills; decision of the user, 2026-12-15):
 * its own, the ones its page shows (skillsOf: its folder, the folders above, the user's folder, plugins, with their
 * slash commands), by the names Claude Code's `skills` option takes (a plugin's as "plugin:skill"). Left out: the
 * skills Claude Code brings along and the ones synced from the user's claude.ai account, whose list weighed some
 * 7,000 tokens on every fresh session. Only together with UNUSED_TOOLS (session.ts): the Workflow tool's description
 * grows by the whole text of its skill (some 6,500 tokens, measured 2026-12-15) once that skill is hidden.
 * `off`: the ones switched off for the bot (Bot.skillsOff, 2026-12-19), left out.
 */
export function ownSkillNames(folder: string, off: readonly string[] = []): string[] {
    let own: SkillEntry[] = [];
    try {
        own = skillsOf(folder, 'claude');
    } catch {
        own = [];
    }
    const skip = new Set(off);
    return [...new Set(own.map(skillOption))].filter((n) => !skip.has(n));
}

/** The names of the MCP servers in a config's "mcpServers" (never their settings: those may hold keys). */
function serverNames(file: string, project?: string): { all: string[]; project: string[] } {
    try {
        const json = JSON.parse(fs.readFileSync(file, 'utf8')) as { mcpServers?: object; projects?: Record<string, { mcpServers?: object }> };
        const all = Object.keys(json.mcpServers ?? {});
        const key = project && Object.keys(json.projects ?? {}).find((k) => path.resolve(k).toLowerCase() === path.resolve(project).toLowerCase());
        return { all, project: key ? Object.keys(json.projects![key].mcpServers ?? {}) : [] };
    } catch {
        return { all: [], project: [] };
    }
}

/**
 * The connectors (MCP servers) a Claude session of the bot gets, by name (wish of the user, 2026-12-10): those of its
 * folder (.mcp.json), those of Claude Code's user config for this folder and for all, OpenFolk's own (the app's tools,
 * the browser when on) and the claude.ai connectors of the signed-in account it has (Bot.connectors). Each name once.
 */
export function connectorsFor(folder: string, o: { browser: boolean; claudeAi: ConnectorEntry[] }): string[] {
    return connectorListFor(folder, o).filter((c) => c.source !== 'claudeAi' || (c.on && !c.waiting)).map((c) => (c.source === 'folder' ? t('files.projectSkill', { name: c.name }) : c.name));
}

/** The same with where each comes from (the block "Connectors" of the bot's page, 2026-12-16); each name once, the first wins. */
export function connectorListFor(folder: string, o: { browser: boolean; claudeAi: ConnectorEntry[] }): ConnectorEntry[] {
    const own = serverNames(path.join(folder, '.mcp.json')).all;
    const user = serverNames(claudeUserFile(), folder);
    const seen = new Set<string>();
    const out: ConnectorEntry[] = [];
    const add = (name: string, source: ConnectorEntry['source']) => { if (!seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); out.push({ name, source }); } };
    add('OpenFolk', 'openfolk');
    if (o.browser) add(t('files.connectorBrowser'), 'browser');
    for (const n of own) add(n, 'folder');
    for (const n of user.project) add(n, 'userProject');
    for (const n of user.all) add(n, 'user');
    // under a name of their own in Claude ("claude.ai Gmail"), so one next to a server of the same name stays
    return [...out, ...o.claudeAi];
}

/**
 * The claude.ai connectors for a bot's page: the ones its login knows and the ones it has, each with whether it is on.
 * `machineOn`: the machine's switch; off, a choice waits for it.
 */
export function claudeAiConnectorList(allowed: readonly string[] = [], machineOn = machineSettings().claudeAiConnectors): ConnectorEntry[] {
    const known = connectorsIn(claudeUserFile());
    const off = new Set(deniedConnectors(known, allowed));
    return cleanConnectors([...known, ...allowed]).map((name) => ({ name, source: 'claudeAi' as const, on: !off.has(name), ...(machineOn ? {} : { waiting: true as const }) }));
}

/** Skills of the bot folder (project) and of the user. */
export function skillsFor(folder: string): string[] {
    const project = skillsIn(path.join(folder, '.claude', 'skills')).map((s) => t('files.projectSkill', { name: s }));
    const user = skillsIn(path.join(claudeConfigDir(), 'skills'));
    return [...project, ...user];
}

export function claudeMdExcerpt(folder: string): string {
    for (const name of ['CLAUDE.md', '.claude/CLAUDE.md']) {
        try {
            const text = fs.readFileSync(path.join(folder, name), 'utf8');
            return text.length > 2500 ? text.slice(0, 2500) + '\n…' : text;
        } catch {
            // next candidate
        }
    }
    return '';
}
