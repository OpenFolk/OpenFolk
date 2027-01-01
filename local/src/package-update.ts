// Updates of an installed agent package: a newer SemVer tag in the bot's repository is found by a fetch (at most daily),
// shown at the bot with what it changes in what the bot may do, and taken over only by the user, only as a
// fast-forward of a clean folder. The folder belongs to the user: a version that changes a file which would act on
// its own (hooks, .mcp.json) is not taken over in place; such a version is installed anew. Profile texts follow the
// package only where the user left them as the package had them; new routines come paused, new MCP servers are named
// but not written, new secrets go on the user's list.

import { latestTag, MANIFEST_FILE, parseManifest, semver, type Manifest } from './agent-package.ts';
import { git } from './git.ts';
import { readFact, saveFact } from './knowledge.ts';
import { fromMarket, marketUpdate } from './market.ts';
import { ACTIVE_CONFIG, PackageError } from './package-source.ts';
import { stricter } from './package-install.ts';
import { loadRoutines, saveRoutine } from './routines.ts';
import { addTodo } from './todos.ts';
import { findByName } from './vault.ts';
import type { Bot } from '../../shared/protocol.ts';

const quiet = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_LFS_SKIP_SMUDGE: '1' };
const gitq = (folder: string, args: string[], timeout = 60_000) => git(folder, args, timeout, quiet);

const newer = (a: string, b: string): boolean => {
    const x = semver(a);
    const y = semver(b);
    if (!x) return false;
    if (!y) return true;
    return x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] > y[2];
};

/** Fetches the tags and returns a tag newer than the installed one, or null. */
export async function findUpdate(bot: Bot): Promise<string | null> {
    // a test copy from the workshop has no repository to ask; the marketplace names its versions in the catalog
    if (!bot.package || bot.package.source.startsWith('workshop:')) return null;
    if (fromMarket(bot)) return marketUpdate(bot);
    await gitq(bot.folder, ['fetch', '--quiet', '--tags', '--no-recurse-submodules', 'origin'], 120_000);
    const tags = (await gitq(bot.folder, ['tag', '--list'])).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const top = latestTag(tags);
    return top && newer(top, bot.package.ref) ? top : null;
}

async function manifestAt(folder: string, rev: string): Promise<Manifest> {
    const text = await gitq(folder, ['show', `${rev}:${MANIFEST_FILE}`]);
    const r = parseManifest(text);
    if (!r.ok) throw new PackageError(`${MANIFEST_FILE} of ${rev} is not valid`, r.errors);
    return r.manifest;
}

/** What `to` changes against `from` in what the bot may do and what it brings, one line each. */
export function changesOf(from: Manifest, to: Manifest): string[] {
    const out: string[] = [];
    const names = <T,>(list: T[], key: (x: T) => string) => new Set(list.map(key));
    const added = (a: Set<string>, b: Set<string>) => [...b].filter((x) => !a.has(x));
    if (from.tone !== to.tone) out.push('working instructions (tone) change');
    if (from.role !== to.role || from.name !== to.name) out.push('name or role change');
    if (from.approval !== to.approval) out.push(`approval proposed: ${from.approval} → ${to.approval}`);
    for (const s of added(names(from.secrets, (x) => x.name), names(to.secrets, (x) => x.name))) out.push(`new secret: ${s}`);
    for (const [name, s] of Object.entries(to.mcp)) {
        if (!(name in from.mcp)) out.push(`new MCP server: ${name}`);
        else if (JSON.stringify(from.mcp[name]) !== JSON.stringify(s)) out.push(`MCP server changes: ${name}`);
    }
    for (const r of to.routines) {
        const old = from.routines.find((x) => x.name === r.name);
        if (!old) out.push(`new routine: ${r.name} (${r.cron})`);
        else if (old.prompt !== r.prompt || old.cron !== r.cron) out.push(`routine changes: ${r.name}`);
    }
    for (const s of added(new Set(from.skills), new Set(to.skills))) out.push(`new skill: ${s}`);
    for (const k of added(names(from.knowledge, (x) => x.name), names(to.knowledge, (x) => x.name))) out.push(`new knowledge: ${k}`);
    if (JSON.stringify(from.permissions) !== JSON.stringify(to.permissions)) out.push(`declared permissions: ${JSON.stringify(from.permissions)} → ${JSON.stringify(to.permissions)}`);
    if (from.license !== to.license) out.push(`license: ${from.license} → ${to.license}`);
    return out;
}

export interface UpdatePlan {
    from: string;
    to: string;
    changes: string[];
    /** Why it cannot be taken over here; missing = it can. */
    blocked?: string;
    manifest: Manifest;
    old: Manifest;
}

/** What taking over `tag` would change, and whether it can be done by fast-forward. */
export async function planUpdate(bot: Bot, tag: string): Promise<UpdatePlan> {
    if (!bot.package) throw new PackageError('the bot was not installed from a package');
    const folder = bot.folder;
    const old = await manifestAt(folder, 'HEAD');
    const manifest = await manifestAt(folder, `refs/tags/${tag}`);
    const plan: UpdatePlan = { from: bot.package.ref, to: tag, changes: changesOf(old, manifest), manifest, old };
    if (manifest.id !== bot.package.id) return { ...plan, blocked: `the tag holds another package (${manifest.id})` };
    // a tasks.md of the bot's own (its tasks, the points of ask_user) and its tasks-done.md are no change to the package
    const dirty = (await gitq(folder, ['status', '--porcelain'])).split(/\r?\n/).filter((l) => l.trim() && !/^\?\? tasks(-done)?\.md$/i.test(l.trim())).join('\n');
    if (dirty) return { ...plan, blocked: 'the folder has changes of its own; merge them in the chat with the bot' };
    const ancestor = await gitq(folder, ['merge-base', '--is-ancestor', 'HEAD', `refs/tags/${tag}`]).then(() => true, () => false);
    if (!ancestor) return { ...plan, blocked: 'the folder has commits the new version does not contain; merge them in the chat with the bot' };
    const touched = (await gitq(folder, ['diff', '--name-only', 'HEAD', `refs/tags/${tag}`])).split(/\r?\n/).filter(Boolean);
    const active = touched.filter((p) => ACTIVE_CONFIG.some((a) => p === a || p.startsWith(`${a}/`)));
    if (active.length) return { ...plan, blocked: `the new version changes files that would act on their own (${active.join(', ')}); install it anew to review them` };
    return plan;
}

/**
 * Takes over a planned update: fast-forward, then the parts of the bot that follow the package. Returns the bot as it
 * should be saved (with its new package version) and the secrets put on the user's list.
 */
export async function applyUpdate(bot: Bot, plan: UpdatePlan): Promise<{ bot: Bot; todo: string[] }> {
    if (plan.blocked) throw new PackageError(plan.blocked);
    const { manifest: m, old } = plan;
    await gitq(bot.folder, ['merge', '--ff-only', '--quiet', `refs/tags/${plan.to}`]);
    const commit = (await gitq(bot.folder, ['rev-parse', 'HEAD'])).trim();
    const location = { scope: 'bot' as const, key: bot.id };
    for (const k of m.knowledge) {
        if (readFact(location, k.name)) continue;
        const text = (await gitq(bot.folder, ['show', `HEAD:${k.file}`])).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
        if (text) saveFact(location, { name: k.name, description: k.description, type: k.type, text });
    }
    const have = new Set(loadRoutines().filter((r) => r.botId === bot.id).map((r) => r.name));
    for (const r of m.routines) if (!have.has(r.name)) saveRoutine({ id: '', botId: bot.id, name: r.name, cron: r.cron, prompt: r.prompt, enabled: false, ...(r.model ? { model: r.model } : {}) });
    const todo: string[] = [];
    for (const s of m.secrets) {
        if (!s.required || findByName(s.name) || old.secrets.some((x) => x.name === s.name)) continue;
        todo.push(s.name);
        addTodo({ botId: bot.id, chatId: bot.id, title: `${s.title ?? s.name}: ${s.label ?? s.name}`, steps: `- Setup › Vault: add **${s.name}** and allow it for ${bot.name}`, ...(s.url ? { link: s.url } : {}) });
    }
    // a text the user changed stays theirs
    const follow = <K extends 'name' | 'role' | 'tone' | 'area'>(k: K) => (bot[k] === old[k] ? m[k] : bot[k]);
    const next: Bot = {
        ...bot, name: follow('name') ?? bot.name, role: follow('role') ?? bot.role, tone: follow('tone') ?? bot.tone, area: follow('area'),
        approval: stricter(bot.approval, m.approval),
        package: { ...bot.package!, ref: plan.to, commit, publisher: m.publisher, license: m.license, ...(m.homepage ? { homepage: m.homepage } : {}), update: undefined },
    };
    return { bot: next, todo };
}
