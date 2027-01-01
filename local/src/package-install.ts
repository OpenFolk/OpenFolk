// Installing an agent package that package-source.ts has staged: the preview the app shows first, then the bot made
// from it. The staging clone becomes the bot's folder; what would act on its own is put aside (renamed to
// *.package-disabled, hidden from git), routines come paused, secrets go into the vault for this bot alone, MCP
// servers only those the user confirmed one by one. Nothing of the package runs here; the setup chat comes afterwards
// (agent.ts), with the bot's normal approvals.

import fs from 'node:fs';
import path from 'node:path';
import { placeholders, type Manifest, type ManifestMcpServer } from './agent-package.ts';
import { checkFolder, FolderNotAllowed, findBot, loadBots, saveBot, underAllowedRoot } from './bots.ts';
import { config } from './config.ts';
import { botRoot } from './folders.ts';
import { git } from './git.ts';
import { saveFact } from './knowledge.ts';
import { writeMcpServer } from './missions.ts';
import { dropStaging, PackageError, tokenFile, type StagedPackage } from './package-source.ts';
import { removeTree } from './remove-tree.ts';
import { saveRoutine } from './routines.ts';
import { fileHelper } from './setups.ts';
import { addTodo } from './todos.ts';
import { findByName, saveVaultEntry } from './vault.ts';
import { engineOf, type ApprovalPolicy, type Bot, type Engine, type PackageInstallInput, type PackagePreview } from '../../shared/protocol.ts';

export const DISABLED_SUFFIX = '.package-disabled';

/** Stricter is higher; `never` (asks nothing) is below every level a package may get. */
const RANK: Record<ApprovalPolicy, number> = { never: 0, risky: 1, write: 2, read: 3 };
export const stricter = (a: ApprovalPolicy, b: ApprovalPolicy): ApprovalPolicy => (RANK[a] >= RANK[b] ? a : b);

/** host/owner of a repository address, lower case ('' when it has none): what makes a source the account's own. */
export function ownerOf(url: string): string {
    const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/]*@)?([^/:]+)[/:]([^/]+)\//i.exec(url.trim());
    return m ? `${m[1]}/${m[2]}`.toLowerCase() : '';
}

/** Whether no bot of the account has its folder in a repository of the same host and owner. */
export function isForeign(url: string, bots: Pick<Bot, 'place'>[] = loadBots()): boolean {
    const owner = ownerOf(url);
    return !owner || !bots.some((b) => b.place?.repo && ownerOf(b.place.repo) === owner);
}

const mcpSummary = (s: ManifestMcpServer) => ('command' in s ? [s.command, ...(s.args ?? [])].join(' ') : `${s.type} ${s.url}`);

/** The model a bot of the package gets without a choice: the recommended engine, with the package's model for Claude. */
export function defaultModel(m: Manifest): string {
    const e: Engine = m.engines.recommended;
    if (e === 'claude') return m.engines.model || 'default';
    return m.engines.model ? `${e}:${m.engines.model}` : e;
}

/** A new or empty folder for the bot: the one asked for, else <folder for bots>/<repository>, the next free one. */
export function targetFolder(url: string, asked?: string): string {
    if (asked?.trim()) {
        const abs = path.resolve(asked.trim());
        if (!underAllowedRoot(abs)) throw new FolderNotAllowed(abs);
        if (fs.existsSync(abs) && fs.readdirSync(abs).length) throw new PackageError(`${abs.replace(/\\/g, '/')} is not empty`);
        return abs;
    }
    const root = botRoot();
    if (!root) throw new PackageError('no folder for bots on this machine');
    const name = url.trim().replace(/[/\\]+$/, '').split(/[/\\:]/).pop()!.replace(/\.git$/, '').replace(/[^\w.-]/g, '') || 'agent';
    for (let i = 1; i <= 20; i++) {
        const p = path.join(root, i === 1 ? name : `${name}-${i}`);
        if (!fs.existsSync(p) || !fs.readdirSync(p).length) return p;
    }
    throw new PackageError(`no free folder for ${name}`);
}

export function previewOf(p: StagedPackage): PackagePreview {
    const m = p.manifest;
    const foreign = isForeign(p.url);
    let folder = '';
    try {
        folder = targetFolder(p.url).replace(/\\/g, '/');
    } catch { /* the app asks for one */ }
    return {
        stagingId: p.stagingId, id: m.id, url: p.url, ref: p.ref, commit: p.commit, tags: p.tags,
        name: m.name, area: m.area, role: m.role, tone: m.tone, avatar: p.avatar, homepage: m.homepage, publisher: m.publisher, author: m.author, license: m.license,
        engines: { recommended: m.engines.recommended, supported: m.engines.supported, ...(m.engines.model ? { model: m.engines.model } : {}) },
        approval: m.approval, approvalDefault: foreign ? stricter(m.approval, 'write') : m.approval, foreign,
        knowledge: m.knowledge.map((k) => ({ name: k.name, description: k.description, type: k.type, text: p.knowledge[k.name] ?? '' })),
        routines: m.routines.map((r) => ({ name: r.name, cron: r.cron, prompt: r.prompt })),
        secrets: m.secrets.map((s) => ({ ...s, ...(findByName(s.name) ? { exists: true } : {}) })),
        skills: p.skills, mcp: Object.entries(m.mcp).map(([name, s]) => ({ name, summary: mcpSummary(s), secrets: placeholders(s) })),
        permissions: m.permissions, activeConfig: p.activeConfig, installScripts: p.installScripts, setup: m.setup, folder,
        ...(p.curated ? { curated: p.curated } : {}),
    };
}

/** Moves the staging clone to its folder: a rename on the same drive, otherwise a copy. */
function moveInto(from: string, to: string): void {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (fs.existsSync(to)) fs.rmdirSync(to);
    try {
        fs.renameSync(from, to);
    } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
        fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true });
        removeTree(from);
    }
}

/**
 * Puts aside what would act on its own (hooks and permissions in .claude/settings.json, .mcp.json, other engines'
 * configuration): renamed with DISABLED_SUFFIX, and git told to ignore that the tracked file is gone, so the folder
 * stays clean for updates. Returns the paths put aside.
 */
export async function disarm(folder: string, paths: string[]): Promise<string[]> {
    const done: string[] = [];
    for (const rel of paths) {
        const abs = path.join(folder, rel);
        if (!fs.existsSync(abs)) continue;
        const tracked = (await git(folder, ['ls-files', '-z', '--', rel]).catch(() => '')).split('\0').filter(Boolean);
        if (tracked.length) await git(folder, ['update-index', '--skip-worktree', '--', ...tracked]);
        fs.renameSync(abs, abs + DISABLED_SUFFIX);
        done.push(rel);
    }
    // The files OpenFolk writes itself on this machine (confirmed MCP servers, their approval) are not the package's
    // either: git leaves them out, so the folder stays clean for a fast-forward update
    const exclude = path.join(folder, '.git', 'info', 'exclude');
    fs.mkdirSync(path.dirname(exclude), { recursive: true });
    const now = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
    if (!now.includes(`*${DISABLED_SUFFIX}`)) {
        fs.appendFileSync(exclude, `${now && !now.endsWith('\n') ? '\n' : ''}# OpenFolk: put aside or written at the package installation\n*${DISABLED_SUFFIX}\n/.mcp.json\n/.claude/settings.json\n/tasks.md\n/tasks-done.md\n`);
    }
    return done;
}

export interface Installed {
    bot: Bot;
    /** Secrets left empty: on the user's list now. */
    todo: string[];
    disabled: string[];
    mcp: string[];
}

/**
 * Makes the bot of a staged package. Checks everything before the first write (approval, model, folder, secrets), so
 * a refusal leaves nothing behind but the staging clone, which the app can still install or cancel.
 */
export async function installPackage(p: StagedPackage, input: PackageInstallInput): Promise<Installed> {
    const m = p.manifest;
    const floor = m.approval;
    if (!(input.approval in RANK) || RANK[input.approval] < RANK[floor]) throw new PackageError(`approval: at least "${floor}", as the package asks`);
    const model = input.model?.trim() || defaultModel(m);
    if (!m.engines.supported.includes(engineOf(model))) throw new PackageError(`model: the package supports ${m.engines.supported.join(', ')}`);
    const confirmed = (input.mcp ?? []).filter((n) => n in m.mcp);
    const values = input.secrets ?? {};
    const declared = new Set(m.secrets.map((s) => s.name));
    for (const name of Object.keys(values)) if (!declared.has(name)) throw new PackageError(`secrets: ${name} is not one of the package`);
    for (const s of m.secrets) {
        const v = values[s.name];
        if (v && findByName(s.name)) throw new PackageError(`secrets: ${s.name} is in the vault already; share it instead`);
    }
    const target = targetFolder(p.url, input.folder);

    moveInto(p.folder, target);
    const folder = checkFolder(target);
    const disabled = await disarm(target, p.activeConfig);
    const bot = saveBot({
        id: '', name: uniqueName(m.name), area: m.area, role: m.role, tone: m.tone, folder, model, avatar: p.avatar, approval: input.approval, machine: config.machine,
        package: {
            id: m.id, source: p.url.replace(/\/\/[^@/]*@/, '//'), ref: p.ref, commit: p.commit, installedAt: new Date().toISOString(),
            publisher: m.publisher, ...(m.homepage ? { homepage: m.homepage } : {}), license: m.license,
            ...(p.url.startsWith('market:') ? { market: { machine: config.machine } } : {}),
        },
    });
    if (p.token) await keepToken(p.stagingId, bot.id, target, p.user);
    dropStaging(p.stagingId);

    for (const k of m.knowledge) saveFact({ scope: 'bot', key: bot.id }, { name: k.name, description: k.description, type: k.type, text: p.knowledge[k.name] });
    for (const r of m.routines) saveRoutine({ id: '', botId: bot.id, name: r.name, cron: r.cron, prompt: r.prompt, enabled: false, ...(r.model ? { model: r.model } : {}) });

    const todo: string[] = [];
    const origin = { by: bot.id, source: `package ${m.id}` };
    for (const s of m.secrets) {
        const v = values[s.name];
        const shared = !v && input.share?.includes(s.name) ? findByName(s.name) : undefined;
        if (v) {
            saveVaultEntry({ id: '', name: s.name, title: s.title, url: s.url, note: `${m.name} (${m.id})`, bots: [bot.id], value: v,
                ...(s.label || !s.secret ? { fields: [{ id: '', label: s.label ?? '', name: s.name, secret: s.secret, value: v }] } : {}) }, origin);
        } else if (shared) {
            if (shared.bots !== null && !shared.bots.includes(bot.id)) saveVaultEntry({ id: shared.id, name: shared.name, note: shared.note, bots: [...shared.bots, bot.id] });
        } else if (s.required) {
            todo.push(s.name);
            addTodo({
                botId: bot.id, chatId: bot.id, title: `${s.title ?? s.name}: ${s.label ?? s.name}`,
                steps: [`- Setup › Vault: add **${s.name}** and allow it for ${bot.name}`, ...(s.help ? [`- ${s.help}`] : [])].join('\n'), ...(s.url ? { link: s.url } : {}),
            });
        }
    }
    for (const name of confirmed) {
        const s = m.mcp[name];
        writeMcpServer(target, 'command' in s ? { name, command: s.command, args: s.args, env: s.env } : { name, type: s.type, url: s.url });
    }
    return { bot: findBot(bot.id) ?? bot, todo, disabled, mcp: confirmed };
}

/** The token of a private package moves to the bot and the clone's git asks that file, as setups.ts does. */
async function keepToken(stagingId: string, botId: string, folder: string, user: string): Promise<void> {
    const to = tokenFile(`bot-${botId}`);
    fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
    fs.renameSync(tokenFile(stagingId), to);
    await git(folder, ['config', '--local', '--add', 'credential.helper', '']);
    await git(folder, ['config', '--local', '--add', 'credential.helper', fileHelper(to, user)]);
}

/** The package's name, or "Name 2" when the account has a bot of that name. */
function uniqueName(name: string): string {
    const taken = new Set(loadBots().map((b) => b.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`.toLowerCase())) return `${name} ${i}`;
}
