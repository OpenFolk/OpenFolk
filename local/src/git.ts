// Open changes of the git repos in a bot's folder: the repo the folder lives in and the repos in
// subfolders (up to MAX_DEPTH levels, without node_modules, vendor and hidden folders).

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { assignChats, canonical, maybeForeign, pathKey, repoOf } from './file-marks.ts';
import { t, type TextKey } from './i18n.ts';
import { REPO } from './restart.ts';
import { gitHostOf, type GitCommit, type GitRepo } from '../../shared/protocol.ts';

const MAX_DEPTH = 3;
const MAX_REPOS = 150;
/** This many files per repo go to the browser; the rest only counts in `more`. */
const MAX_FILES = 200;
/** This many unpushed commits per repo go to the browser. */
const MAX_COMMITS = 20;
/** Characters of a file's diff that go to the browser. */
const MAX_DIFF = 100_000;
const SKIP = new Set(['node_modules', 'vendor']);

export function git(cwd: string, args: string[], timeout = 15000, env?: NodeJS.ProcessEnv, maxBuffer = 16 * 1024 * 1024): Promise<string> {
    return new Promise((resolve, reject) => {
        execFile('git', args, { cwd, timeout, maxBuffer, windowsHide: true, ...(env ? { env } : {}) }, (e, out, err) => {
            if (e) reject(new Error(String(err).trim() || e.message));
            else resolve(out);
        });
    });
}

/**
 * The repos below a folder. Reads folder by folder without holding the backend: it runs for every bot whenever an app
 * connects, and on a busy disk the answer the user just tapped waited half a minute behind it (2026-12-27).
 */
export async function subRepos(start: string): Promise<string[]> {
    const r: string[] = [];
    const walk = async (dir: string, depth: number): Promise<void> => {
        if (depth > MAX_DEPTH || r.length >= MAX_REPOS) return;
        let entries: fs.Dirent[];
        try {
            entries = await fs.promises.readdir(dir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const e of entries) {
            if (r.length >= MAX_REPOS) return;
            if (!e.isDirectory() || e.name.startsWith('.') || SKIP.has(e.name)) continue;
            const p = path.join(dir, e.name);
            if (await fs.promises.access(path.join(p, '.git')).then(() => true, () => false)) r.push(p);
            await walk(p, depth + 1);
        }
    };
    await walk(start, 1);
    return r;
}

/** Parse the output of `git status --porcelain=v1 --branch -z`. */
export function parseStatus(raw: string, max = MAX_FILES): Omit<GitRepo, 'name' | 'path'> {
    const parts = raw.split('\0');
    const repo: Omit<GitRepo, 'name' | 'path'> = { branch: '', ahead: 0, behind: 0, files: [], more: 0 };
    for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (!p) continue;
        if (p.startsWith('## ')) {
            const head = p.slice(3);
            repo.branch = head.replace(/^No commits yet on /, '').split('...')[0].split(' ')[0];
            repo.ahead = Number(/ahead (\d+)/.exec(head)?.[1] ?? 0);
            repo.behind = Number(/behind (\d+)/.exec(head)?.[1] ?? 0);
            continue;
        }
        const status = p.slice(0, 2);
        // Renamed/copied: the old path follows as its own entry
        if (status[0] === 'R' || status[0] === 'C') i++;
        if (repo.files.length < max) repo.files.push({ status, path: p.slice(3) });
        else repo.more++;
    }
    return repo;
}

/** Repos in the folder; `path` is relative to the folder ('' = the folder itself or the repo it lives in). */
export async function findRepos(folder: string): Promise<{ root: string; name: string; path: string }[]> {
    const base = canonical(folder);
    if (!fs.existsSync(base)) throw new Error(t('git.folderMissing', { folder }));
    const roots: string[] = [];
    const own = await git(base, ['rev-parse', '--show-toplevel']).then((o) => canonical(o.trim()), () => null);
    if (own) roots.push(own);
    for (const p of await subRepos(base)) if (!roots.includes(p)) roots.push(p);
    return roots.map((root) => {
        const rel = path.relative(base, root);
        const relPath = rel.startsWith('..') ? '' : rel.split(path.sep).join('/');
        return { root, name: relPath || path.basename(root), path: relPath };
    });
}

/** git and Node may spell the same Windows path with a different drive letter case or slashes. */
function samePath(a: string, b: string): boolean {
    const norm = (p: string) => (process.platform === 'win32' ? canonical(p).toLowerCase() : canonical(p));
    return norm(a) === norm(b);
}

/**
 * Since when something is open in a repo: the newest modification time of the listed files (a deleted one has none),
 * otherwise, with commits not pushed yet, the time of the last commit.
 */
export async function openSince(root: string, state: Pick<GitRepo, 'files' | 'ahead'>): Promise<string | undefined> {
    let newest = 0;
    for (const f of state.files) {
        try {
            newest = Math.max(newest, (await fs.promises.stat(path.join(root, f.path))).mtimeMs);
        } catch {
            // deleted, or renamed away
        }
    }
    if (!newest && state.ahead) newest = Number(await git(root, ['log', '-1', '--format=%ct']).catch(() => '0')) * 1000;
    return newest ? new Date(Math.floor(newest / 1000) * 1000).toISOString() : undefined;
}

/** A merge counts with what it brought into the branch; a renamed file as a deleted and a new one. */
const COMMIT_FILES = ['--no-renames', '--diff-merges=first-parent'];

/** The commits a push would send, newest first. */
async function unpushedCommits(root: string): Promise<GitCommit[]> {
    const raw = await git(root, ['-c', 'core.quotepath=false', 'log', `-${MAX_COMMITS}`, '--name-only', ...COMMIT_FILES, '--format=%x1e%H%x1f%ct%x1f%s', '@{u}..HEAD']);
    return raw.split('\x1e').slice(1).map((c) => {
        const [head, ...files] = c.split('\n').filter(Boolean);
        const [hash, at, ...subject] = head.split('\x1f');
        return { hash, subject: subject.join(' '), at: new Date(Number(at) * 1000).toISOString(), files: files.length };
    });
}

/** The files of a commit, or the diff of one of them. A file with credentials keeps its content to itself. */
export async function showCommit(folder: string, repoPath: string, commit: string, file?: string): Promise<{ files: { status: string; path: string }[]; more: number } | { diff: string; cut: boolean }> {
    const repo = (await findRepos(folder)).find((r) => r.path === repoPath);
    if (!repo) throw new Error(t('git.repoNotFound', { repo: repoPath || folder }));
    if (file === undefined) {
        const parts = (await git(repo.root, ['show', '--format=', '--name-status', '-z', ...COMMIT_FILES, commit])).split('\0');
        const files: { status: string; path: string }[] = [];
        for (let i = 0; i + 1 < parts.length; i += 2) files.push({ status: `${parts[i].trim()} `, path: parts[i + 1] });
        return { files: files.slice(0, MAX_FILES), more: Math.max(0, files.length - MAX_FILES) };
    }
    if (isSecret(file)) throw new Error(t('git.secretDiff'));
    const raw = await git(repo.root, ['--literal-pathspecs', 'show', '--format=', '--no-color', '--no-ext-diff', '--no-textconv', ...COMMIT_FILES, commit, '--', file]);
    // the lines before the first hunk only repeat the file's name; without a hunk (binary, mode) they are all there is
    const hunk = raw.search(/^@@ /m);
    const diff = hunk < 0 ? raw : raw.slice(hunk);
    return { diff: diff.slice(0, MAX_DIFF), cut: diff.length > MAX_DIFF };
}

/** State of a repo; --no-optional-locks so the query creates no index.lock while a bot works there. */
async function repoState(root: string, name: string, relPath: string, max = MAX_FILES): Promise<GitRepo> {
    try {
        const asked = Date.now();
        const raw = await git(root, ['--no-optional-locks', '-c', 'core.quotepath=false', 'status', '--porcelain=v1', '--branch', '-z']);
        const { files, ...head } = parseStatus(raw, Infinity);
        assignChats(root, files, asked);
        const chats = [...new Set(files.flatMap((f) => f.chats ?? []))].sort();
        const state = { ...head, files: files.slice(0, max), more: Math.max(0, files.length - max) };
        const since = await openSince(root, state);
        const commits = state.ahead ? await unpushedCommits(root).catch(() => undefined) : undefined;
        return { name, path: relPath, ...state, ...(commits?.length ? { commits } : {}), ...(chats.length ? { chats } : {}), ...(since ? { since } : {}), ...(samePath(root, REPO) ? { backend: true } : {}) };
    } catch (e) {
        return { name, path: relPath, branch: '', ahead: 0, behind: 0, files: [], more: 0, error: (e as Error).message.split('\n')[0] };
    }
}

/**
 * The open files of the file's repo that other chats changed, the file itself first; empty when no other chat changed
 * this file or it is not open (committed meanwhile, ignored, outside of a repo).
 */
export async function foreignFiles(file: string, chat: string): Promise<{ root: string; path: string; chats: string[] }[]> {
    const at = repoOf(file);
    if (!at || !maybeForeign(at.root, at.rel, chat)) return [];
    const asked = Date.now();
    const { files } = parseStatus(await git(at.root, ['--no-optional-locks', '-c', 'core.quotepath=false', 'status', '--porcelain=v1', '-z', '--untracked-files=all']), Infinity);
    assignChats(at.root, files, asked);
    const foreign = files.map((f) => ({ root: at.root, path: f.path, chats: (f.chats ?? []).filter((c) => c !== chat) })).filter((f) => f.chats.length);
    const own = foreign.find((f) => samePath(path.join(at.root, f.path), path.join(at.root, at.rel)));
    return own ? [own, ...foreign.filter((f) => f !== own)] : [];
}

/**
 * All repos in the folder with their state. `branches`: the bot works with branches (Bot.branches), so each repo also
 * says its main branch and how far the checked-out branch is from it. The number of people committing to the main
 * branch lately comes always: it is what the hint "a branch of your own" rests on.
 */
export async function listChanges(folder: string, branches = false): Promise<GitRepo[]> {
    return Promise.all((await findRepos(folder)).map(async ({ root, name, path: p }) => {
        const r = await repoState(root, name, p);
        return r.error ? r : { ...r, ...(await branchState(root, r.branch, branches)) };
    }));
}

// ---- Branches by button (Bot.branches): a branch of one's own, catching up with the main branch, merging it back ----

/** Recent work counts this many days back for the hint that a second person commits to the repo. */
const PEOPLE_DAYS = 14;

/** Nobody can answer a prompt of git or the credential manager from the backend. */
const quietEnv = (): NodeJS.ProcessEnv => ({ ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' });

const refExists = (root: string, ref: string) => git(root, ['rev-parse', '--verify', '--quiet', ref]).then(() => true, () => false);

/**
 * The repo's main branch: the one origin's HEAD points to, else main or master where they exist, else the branch that
 * is checked out. `ref`: what to compare with and merge from, the remote's state where there is one.
 */
export async function mainBranch(root: string): Promise<{ name: string; ref: string }> {
    let name = await git(root, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']).then((o) => o.trim().replace(/^origin\//, ''), () => '');
    if (!name) for (const n of ['main', 'master']) if (await refExists(root, `refs/heads/${n}`) || await refExists(root, `refs/remotes/origin/${n}`)) { name = n; break; }
    if (!name) name = (await git(root, ['branch', '--show-current']).catch(() => '')).trim();
    return { name, ref: (await refExists(root, `refs/remotes/origin/${name}`)) ? `origin/${name}` : name };
}

/** How many different authors committed to `ref` in the last PEOPLE_DAYS days (the bots commit as their person). */
async function peopleOn(root: string, ref: string): Promise<number> {
    const out = await git(root, ['log', `--since=${PEOPLE_DAYS}.days`, '--format=%ae', ref]).catch(() => '');
    return new Set(out.split('\n').map((s) => s.trim().toLowerCase()).filter(Boolean)).size;
}

/**
 * The main branch and the people on it change rarely, but the list of open changes asks for them each time it is
 * shown, up to three git starts per repo (measured 2026-12-21): kept per repo this long. A branch action asks git
 * itself (mainBranch) and forgets what was kept (forgetBranchInfo).
 */
const BRANCH_INFO_MS = 10 * 60_000;
const branchInfo = new Map<string, { at: number; main: { name: string; ref: string } | null; people: number }>();

/** What branchAction changed: the next list asks git again. */
export function forgetBranchInfo(root?: string): void {
    if (root) branchInfo.delete(path.resolve(root).toLowerCase());
    else branchInfo.clear();
}

async function mainAndPeople(root: string): Promise<{ main: { name: string; ref: string } | null; people: number }> {
    const key = path.resolve(root).toLowerCase();
    const kept = branchInfo.get(key);
    if (kept && Date.now() - kept.at < BRANCH_INFO_MS) return kept;
    const main = await mainBranch(root).catch(() => null);
    const people = main?.name ? await peopleOn(root, main.ref) : 0;
    branchInfo.set(key, { at: Date.now(), main, people });
    return { main, people };
}

async function branchState(root: string, branch: string, branches: boolean): Promise<Pick<GitRepo, 'main' | 'behindMain' | 'aheadMain' | 'people'>> {
    if (!branch) return {};
    const { main, people } = await mainAndPeople(root);
    if (!main?.name) return {};
    if (!branches) return people > 1 ? { people } : {};
    const result: Pick<GitRepo, 'main' | 'behindMain' | 'aheadMain' | 'people'> = { main: main.name, ...(people > 1 ? { people } : {}) };
    if (branch !== main.name && await refExists(root, main.ref)) {
        const count = (range: string) => git(root, ['rev-list', '--count', range]).then((o) => Number(o.trim()) || 0, () => 0);
        result.behindMain = await count(`HEAD..${main.ref}`);
        result.aheadMain = await count(`${main.ref}..HEAD`);
    }
    return result;
}

export type BranchAction = 'create' | 'update' | 'merge' | 'leave' | 'discard';

/** What a branch action did: `conflict` when git could not merge on its own (the merge is undone, nothing half stays). */
export interface BranchOutcome {
    ok: boolean;
    message: string;
    conflict?: boolean;
}

/** A name git accepts for a branch: words of the topic joined by hyphens, the person's name in front unless given. */
async function branchName(root: string, topic: string): Promise<string> {
    const slug = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9/]+/g, '-').replace(/-*\/-*/g, '/').replace(/^[-/]+|[-/]+$/g, '').slice(0, 60);
    let name = slug(topic);
    if (!name) throw new Error(t('git.branch.nameMissing'));
    if (!name.includes('/')) {
        const person = slug((await git(root, ['config', 'user.name']).catch(() => '')).trim()).replace(/\//g, '-');
        if (person) name = `${person}/${name}`;
    }
    await git(root, ['check-ref-format', '--branch', name]).catch(() => { throw new Error(t('git.branch.nameInvalid', { name })); });
    return name;
}

/** Undo a merge git stopped in, so the repo is as before. */
async function abortMerge(root: string): Promise<void> {
    if (await refExists(root, 'MERGE_HEAD')) await git(root, ['merge', '--abort']).catch(() => undefined);
}

/**
 * One of the branch buttons on a repo of the bot's folder (`repoPath` as in GitRepo):
 * - create: a new branch from the fresh main branch, open changes go along; not tracking the main branch, so the first
 *   push makes the branch's own counterpart (commitAndPush)
 * - update: merge the main branch into the checked-out branch
 * - merge: the checked-out branch into the main branch (main brought up to date first), push it, delete the branch here
 *   and on the remote; stays on the main branch. Needs a clean working tree
 * - leave: back to the main branch, the branch stays
 * - discard: back to the main branch and delete the branch here and on the remote
 * A merge git cannot do on its own is undone and reported with `conflict`; nothing is forced, reset or rebased.
 */
export async function branchAction(folder: string, repoPath: string, action: BranchAction, topic = ''): Promise<BranchOutcome> {
    const repo = (await findRepos(folder)).find((r) => r.path === repoPath);
    if (!repo) throw new Error(t('git.repoNotFound', { repo: repoPath || folder }));
    const w = repo.root;
    forgetBranchInfo(w);
    const env = quietEnv();
    const state = parseStatus(await git(w, ['-c', 'core.quotepath=false', 'status', '--porcelain=v1', '--branch', '-z', '--untracked-files=no']), Infinity);
    if (state.files.some((f) => /U|AA|DD/.test(f.status))) throw new Error(t('git.conflicts'));
    // a fetch that fails (offline, no access) leaves the comparison with what is known; the push says it later
    const hasRemote = (await git(w, ['remote']).catch(() => '')).split('\n').includes('origin');
    if (hasRemote && action !== 'leave') await git(w, ['fetch', '--quiet', '--no-tags', 'origin'], 60000, env).catch(() => undefined);
    const main = await mainBranch(w);
    const current = state.branch;
    const onMain = current === main.name;
    const say = (key: TextKey, vars: Record<string, string | number> = {}) => `${repo.name}: ${t(key, { main: main.name, branch: current, ...vars })}`;
    switch (action) {
        case 'create': {
            const name = await branchName(w, topic);
            if (await refExists(w, `refs/heads/${name}`)) throw new Error(t('git.branch.exists', { name }));
            const base = (await refExists(w, main.ref)) ? main.ref : 'HEAD';
            await git(w, ['switch', '--quiet', '--no-track', '-c', name, base], 30000);
            return { ok: true, message: `${repo.name}: ${t('git.branch.created', { name, main: main.name })}` };
        }
        case 'update': {
            if (onMain) throw new Error(t('git.branch.onMain', { main: main.name }));
            // compared by commit, not read from git's message, whose text depends on its language
            const before = (await git(w, ['rev-parse', 'HEAD'])).trim();
            try {
                await git(w, ['merge', '--no-edit', main.ref], 60000, env);
                const after = (await git(w, ['rev-parse', 'HEAD'])).trim();
                return { ok: true, message: say(after === before ? 'git.branch.updateNone' : 'git.branch.updated') };
            } catch {
                await abortMerge(w);
                return { ok: false, conflict: true, message: say('git.branch.updateConflict') };
            }
        }
        case 'merge': {
            if (onMain) throw new Error(t('git.branch.onMain', { main: main.name }));
            if (state.files.length) throw new Error(t('git.branch.commitFirst'));
            await git(w, ['switch', '--quiet', main.name], 30000);
            // the local main branch first catches up with the remote; if it has commits of its own beside, nothing happens
            if (main.ref !== main.name) {
                try {
                    await git(w, ['merge', '--ff-only', '--quiet', main.ref], 60000, env);
                } catch {
                    await git(w, ['switch', '--quiet', current]).catch(() => undefined);
                    return { ok: false, message: say('git.branch.mainDiverged') };
                }
            }
            try {
                await git(w, ['merge', '--no-ff', '--no-edit', current], 60000, env);
            } catch {
                await abortMerge(w);
                await git(w, ['switch', '--quiet', current]).catch(() => undefined);
                return { ok: false, conflict: true, message: say('git.branch.mergeConflict') };
            }
            if (hasRemote) {
                try {
                    await git(w, ['push', '-q', 'origin', main.name], 120000, env);
                } catch (e) {
                    // merged here, not on the remote: the branch stays, the button "Push" of the main branch finishes it
                    return { ok: false, message: say('git.branch.mergedNotPushed', { reason: (e as Error).message.split('\n')[0] }) };
                }
            }
            await deleteBranch(w, current, hasRemote, env, false);
            return { ok: true, message: say(hasRemote ? 'git.branch.merged' : 'git.branch.mergedLocal') };
        }
        case 'leave': {
            if (onMain) return { ok: true, message: say('git.branch.alreadyMain') };
            await git(w, ['switch', '--quiet', main.name], 30000);
            return { ok: true, message: say('git.branch.left') };
        }
        case 'discard': {
            if (onMain) throw new Error(t('git.branch.onMain', { main: main.name }));
            if (state.files.length) throw new Error(t('git.branch.discardOpen'));
            await git(w, ['switch', '--quiet', main.name], 30000);
            await deleteBranch(w, current, hasRemote, env, true);
            return { ok: true, message: say('git.branch.discarded') };
        }
    }
}

/** Delete a branch here and, where it has one, its counterpart on the remote; a failure there leaves it standing. */
async function deleteBranch(root: string, name: string, hasRemote: boolean, env: NodeJS.ProcessEnv, force: boolean): Promise<void> {
    await git(root, ['branch', force ? '-D' : '-d', name]).catch(() => undefined);
    if (hasRemote && await refExists(root, `refs/remotes/origin/${name}`)) await git(root, ['push', '-q', 'origin', '--delete', name], 60000, env).catch(() => undefined);
}

/** Whether a repo has something open: files, unpushed or unpulled commits or an error. */
export function isOpen(r: GitRepo): boolean {
    return r.files.length > 0 || r.more > 0 || r.ahead > 0 || r.behind > 0 || !!r.error;
}

function isInside(p: string, folder: string): boolean {
    const rel = path.relative(folder, p);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Which bot gets a repo in the overview when several see it: one that works inside the repo (the one with the
 * shortest folder there), otherwise the one with the deepest folder containing the repo.
 */
export function owner(root: string, folders: { id: string; folder: string }[]): string | undefined {
    const r = canonical(root);
    const all = folders.map((o) => ({ id: o.id, f: canonical(o.folder) }));
    const inside = all.filter((o) => isInside(o.f, r)).sort((a, b) => a.f.length - b.f.length);
    if (inside.length) return inside[0].id;
    return all.filter((o) => isInside(r, o.f)).sort((a, b) => b.f.length - a.f.length)[0]?.id;
}

/** This many files per repo go into the overview; it goes to all browsers on every change. */
const OVERVIEW_FILES = 30;
const PARALLEL = 6;
/** Fetches at a time in a round of pulls: each starts git, its https helper and the credential helper. */
const PULL_PARALLEL = 2;

/** A repo of the overview: the bot it is listed under (owner()) and its name and path there. */
interface Listed { root: string; id: string; name: string; path: string }

async function listedRepos(bots: { id: string; folder: string }[]): Promise<Listed[]> {
    const found = new Map<string, { id: string; name: string; path: string }[]>();
    for (const b of bots) {
        const repos = await findRepos(b.folder).catch(() => []);
        for (const r of repos) found.set(r.root, [...(found.get(r.root) ?? []), { id: b.id, name: r.name, path: r.path }]);
    }
    return [...found].map(([root, views]) => {
        const id = owner(root, bots.filter((b) => views.some((s) => s.id === b.id)));
        const s = views.find((x) => x.id === id) ?? views[0];
        return { root, ...s };
    });
}

/**
 * The overview of open repos, kept between two rounds: all() asks every repo of every bot, some() only those a bot just
 * worked in and puts them into what is known. On Windows every git start costs a process and the virus scanner, and
 * with many bots a full round after each tool kept a machine busy (measured 2026-12-27: 176 git starts in 40 s).
 */
export class RepoOverview {
    /** By pathKey of the root; which bot a repo belongs to only a full round finds out. */
    private listed = new Map<string, Listed>();
    private open = new Map<string, GitRepo>();

    async all(bots: { id: string; folder: string }[]): Promise<Record<string, GitRepo[]>> {
        const repos = new Map((await listedRepos(bots)).map((r) => [pathKey(r.root), r]));
        const open = await this.ask([...repos]);
        this.listed = repos;
        this.open = new Map(open);
        return this.byBot();
    }

    /** `roots`: pathKeys; a repo no full round has seen yet waits for the next one. */
    async some(roots: Iterable<string>): Promise<Record<string, GitRepo[]>> {
        const repos = [...new Set(roots)].flatMap((k): [string, Listed][] => { const r = this.listed.get(k); return r ? [[k, r]] : []; });
        const open = await this.ask(repos.filter(([, r]) => fs.existsSync(path.join(r.root, '.git'))));
        for (const [k] of repos) this.open.delete(k);
        for (const [k, r] of open) this.open.set(k, r);
        return this.byBot();
    }

    /** The repos in this folder with something open, as last seen: a commit there may have settled them. */
    openIn(folder: string): string[] {
        const f = canonical(folder);
        return [...this.open.keys()].filter((k) => isInside(this.listed.get(k)?.root ?? k, f));
    }

    private async ask(repos: [string, Listed][]): Promise<[string, GitRepo][]> {
        const open: [string, GitRepo][] = [];
        let next = 0;
        const worker = async () => {
            while (next < repos.length) {
                const [k, a] = repos[next++];
                const r = await repoState(a.root, a.name, a.path, OVERVIEW_FILES);
                if (isOpen(r)) open.push([k, r]);
            }
        };
        await Promise.all(Array.from({ length: PARALLEL }, worker));
        return open;
    }

    /** In the order of the full round, so an unchanged state is the same text however it was put together. */
    private byBot(): Record<string, GitRepo[]> {
        const result: Record<string, GitRepo[]> = {};
        for (const [k, a] of this.listed) {
            const r = this.open.get(k);
            if (r) (result[a.id] ??= []).push(r);
        }
        for (const list of Object.values(result)) list.sort((x, y) => (x.path === '' ? -1 : y.path === '' ? 1 : x.name.localeCompare(y.name)));
        return result;
    }
}

/**
 * Open repos per bot for the overview: every repo queried once and assigned to exactly one bot (owner()),
 * `path` relative to that bot's folder as in listChanges(). Bots without an open repo are missing.
 */
export function openRepos(bots: { id: string; folder: string }[]): Promise<Record<string, GitRepo[]>> {
    return new RepoOverview().all(bots);
}

/** GIT_CONFIG_COUNT of each environment before the first call: entries of the user's own, which stay. */
const ownEntries = new WeakMap<NodeJS.ProcessEnv, number>();

/**
 * Credentials for git push from the machine settings (user, host, token): the backend may run as a task without an
 * interactive sign-in and then cannot reach the system's credential manager. The entries go into the environment
 * via GIT_CONFIG_COUNT so the bots' sessions inherit them; the token is only in the environment, not in .git/config
 * or on the command line. Called again after a change: what an earlier call added is replaced, the rest stays.
 */
export function gitPushCredentials(env: NodeJS.ProcessEnv, c: { user: string; token: string; host: string }): boolean {
    if (!ownEntries.has(env)) ownEntries.set(env, Number(env.GIT_CONFIG_COUNT) || 0);
    const own = ownEntries.get(env) ?? 0;
    for (let i = own; i < (Number(env.GIT_CONFIG_COUNT) || 0); i++) {
        delete env[`GIT_CONFIG_KEY_${i}`];
        delete env[`GIT_CONFIG_VALUE_${i}`];
    }
    if (own) env.GIT_CONFIG_COUNT = String(own);
    else delete env.GIT_CONFIG_COUNT;
    delete env.GIT_PUSH_USER;
    delete env.GIT_PUSH_TOKEN;
    const user = c.user.trim();
    const token = c.token.trim();
    const host = c.host.trim();
    if (!user || !token || !host) return false;
    env.GIT_PUSH_USER = user;
    env.GIT_PUSH_TOKEN = token;
    const key = `credential.https://${host}.helper`;
    const entries = [
        // an empty helper clears the list, otherwise the credential manager would ask first
        [key, ''],
        [key, '!f() { if [ "$1" = get ]; then echo "username=$GIT_PUSH_USER"; echo "password=$GIT_PUSH_TOKEN"; fi; }; f'],
    ];
    entries.forEach(([k, v], i) => {
        env[`GIT_CONFIG_KEY_${own + i}`] = k;
        env[`GIT_CONFIG_VALUE_${own + i}`] = v;
    });
    env.GIT_CONFIG_COUNT = String(own + entries.length);
    return true;
}

/**
 * The git credentials of a session from its vault (GIT_PUSH_HOST, GIT_PUSH_USER, GIT_PUSH_TOKEN): the helper entries
 * appended after those the backend's own environment already carries, so the machine's entries stay and the vault's
 * win for the same host. Empty while one of the three is missing. Since 2026-12-17 the vault is the only place to enter
 * them in the app; the machine setting still works where it was set before.
 */
export function vaultGitEnv(vars: Record<string, string>, base: NodeJS.ProcessEnv = process.env): Record<string, string> {
    const user = (vars.GIT_PUSH_USER || '').trim();
    const token = (vars.GIT_PUSH_TOKEN || '').trim();
    const host = gitHostOf(vars.GIT_PUSH_HOST || '');
    if (!user || !token || !host || !/^[a-z0-9.:-]+$/i.test(host)) return {};
    const own = Number(base.GIT_CONFIG_COUNT) || 0;
    const key = `credential.https://${host}.helper`;
    return {
        [`GIT_CONFIG_KEY_${own}`]: key,
        [`GIT_CONFIG_VALUE_${own}`]: '',
        [`GIT_CONFIG_KEY_${own + 1}`]: key,
        [`GIT_CONFIG_VALUE_${own + 1}`]: '!f() { if [ "$1" = get ]; then echo "username=$GIT_PUSH_USER"; echo "password=$GIT_PUSH_TOKEN"; fi; }; f',
        GIT_CONFIG_COUNT: String(own + 2),
    };
}

/**
 * Whether git on this machine can push to `remote` without asking anyone: a token in the address, the machine's git
 * token for its host or an entry of a credential helper (the credential manager on Windows and macOS). Asks the
 * helpers through `git credential fill` and keeps only whether a password came back; the secret itself never leaves this function.
 * null for addresses it cannot judge (SSH: the keys live in an agent). `cwd`: the repository, for its own settings.
 */
export function pushAccess(remote: string, cwd: string): Promise<boolean | null> {
    let u: URL;
    try {
        u = new URL(remote);
    } catch {
        return Promise.resolve(null);
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return Promise.resolve(null);
    if (u.password) return Promise.resolve(true);
    // Nobody can answer a prompt: no terminal, no dialog of the credential manager
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '' };
    return new Promise((resolve) => {
        const child = execFile('git', ['credential', 'fill'], { cwd, env, timeout: 15_000, windowsHide: true }, (e, out) => resolve(!e && /^password=./m.test(out)));
        const user = u.username ? `username=${decodeURIComponent(u.username)}\n` : '';
        child.stdin?.end(`protocol=${u.protocol.slice(0, -1)}\nhost=${u.host}\n${user}\n`);
    });
}

// ---- Bringing repos up to date: fetch, then only a fast-forward that cannot lose anything ----

/**
 * What fastForward() did. `pulled`: commits taken over (0 = already current). `skipped`: why it left the repo alone,
 * with `behind` the commits waiting upstream.
 */
export type PullOutcome =
    | { pulled: number }
    | { skipped: 'no_upstream' | 'local_changes' | 'diverged'; behind: number }
    | { error: string };

/**
 * Fetch the branch's upstream and fast-forward to it, but only when that is safe: no local commits of its own, and no
 * uncommitted change (or untracked file) on a path the incoming commits touch. Changes to other files stay as they are
 * and the pull goes through (wish of the user, 2026-12-07: a folder with open work otherwise never got pulled). Checked
 * here and not read from git's refusal, whose text depends on its language. Never merges, rebases or resets; whatever
 * needs a decision is reported. `fetchMs`: how long the fetch may take (short before a bot's turn).
 */
export async function fastForward(root: string, fetchMs = 120000, fetchAgeMs = 0): Promise<PullOutcome> {
    // Nobody can answer a prompt of git or the credential manager here
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
    try {
        const upstream = await git(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']).then((o) => o.trim(), () => '');
        if (!upstream) return { skipped: 'no_upstream', behind: 0 };
        // without arguments git fetches the remote the branch tracks; a fetch of this repo within `fetchAgeMs` (another
        // bot's turn in the same repo, the round) is new enough: each one starts git, its https helper and the
        // credential helper (measured 2026-12-21)
        const key = path.resolve(root).toLowerCase();
        if (!fetchAgeMs || Date.now() - (lastFetch.get(key) ?? 0) >= fetchAgeMs) {
            await git(root, ['fetch', '--quiet', '--no-tags'], fetchMs, env);
            lastFetch.set(key, Date.now());
        }
        const state = parseStatus(await git(root, ['-c', 'core.quotepath=false', 'status', '--porcelain=v1', '--branch', '-z', '--untracked-files=no']), Infinity);
        if (!state.behind) return { pulled: 0 };
        if (state.ahead) return { skipped: 'diverged', behind: state.behind };
        if (state.files.some((f) => /U|AA|DD/.test(f.status))) return { skipped: 'local_changes', behind: state.behind };
        const top = (await git(root, ['rev-parse', '--show-toplevel'])).trim();
        const incoming = (await git(root, ['-c', 'core.quotepath=false', 'diff', '--name-status', '--no-renames', '-z', 'HEAD', '@{u}'])).split('\0');
        const mine = new Set(state.files.map((f) => f.path));
        for (let i = 0; i + 1 < incoming.length; i += 2) {
            const [kind, file] = [incoming[i], incoming[i + 1]];
            // an untracked file where upstream adds one: git would refuse to overwrite it
            if (mine.has(file) || (kind === 'A' && fs.existsSync(path.join(top, file)))) return { skipped: 'local_changes', behind: state.behind };
        }
        await git(root, ['merge', '--ff-only', '--quiet', '@{u}'], 60000, env);
        return { pulled: state.behind };
    } catch (e) {
        return { error: (e as Error).message.split('\n')[0] };
    }
}

/** When each repo was last fetched by fastForward(), for its `fetchAgeMs`. */
const lastFetch = new Map<string, number>();

/** One line for the user about a fastForward() of a repo. */
export function pullText(repo: string, o: PullOutcome): string {
    if ('error' in o) return t('git.pullFailed', { repo, reason: o.error });
    if ('skipped' in o) return t(`git.pullSkipped.${o.skipped}`, { repo, n: o.behind });
    return o.pulled ? t('git.pulledCommits', { repo, n: o.pulled }) : t('git.upToDate', { repo });
}

/** Fast-forward one repo of a bot's folder (the button in "Open changes"); `repoPath` as in GitRepo. */
export async function pullRepo(folder: string, repoPath: string): Promise<{ ok: boolean; message: string }> {
    const repo = (await findRepos(folder)).find((r) => r.path === repoPath);
    if (!repo) throw new Error(t('git.repoNotFound', { repo: repoPath || folder }));
    const o = await fastForward(repo.root);
    return { ok: !('error' in o) && !('skipped' in o), message: pullText(repo.name, o) };
}

/**
 * Fast-forward every repo in the bots' folders (each repo once), at most PULL_PARALLEL at a time. `skip(root)` leaves a
 * repo alone, e.g. because a bot works in it right now. Returns what happened per repo root.
 */
export async function pullRepos(bots: { id: string; folder: string }[], skip: (root: string) => boolean = () => false, fetchAgeMs = 0): Promise<{ root: string; name: string; outcome: PullOutcome }[]> {
    const found = new Map<string, string>();
    for (const b of bots) for (const r of await findRepos(b.folder).catch(() => [])) if (!found.has(r.root) && !skip(r.root)) found.set(r.root, r.name);
    const jobs = [...found];
    const result: { root: string; name: string; outcome: PullOutcome }[] = [];
    let next = 0;
    const worker = async () => {
        while (next < jobs.length) {
            const [root, name] = jobs[next++];
            result.push({ root, name, outcome: await fastForward(root, undefined, fetchAgeMs) });
        }
    };
    await Promise.all(Array.from({ length: PULL_PARALLEL }, worker));
    return result;
}

/** Whether two folders overlap (one inside the other); a bot working in either may be disturbed by a pull. */
export function overlaps(a: string, b: string): boolean {
    const ra = canonical(a);
    const rb = canonical(b);
    return isInside(ra, rb) || isInside(rb, ra);
}

/** Files that must never get into a repo through the button (templates such as .env.sample excepted). */
export function isSecret(file: string): boolean {
    const n = path.posix.basename(file).toLowerCase();
    if (/^\.env\.(sample|example|tpl|template|dist)$/.test(n)) return false;
    // 'zugangsdaten.txt' (German for "credentials") is a common credentials file name of existing setups
    return /^\.env(\..*)?$/.test(n) || /\.(pem|key|pfx|p12)$/.test(n) || n.startsWith('id_rsa') || /^(secrets|credentials)\./.test(n) || n === 'zugangsdaten.txt';
}

/** Commits and pushes at work, by the repo's root. */
const commits = new Map<string, Promise<string>>();
let commitRequests = 0;
let lastCommitAt = 0;
/** "Commit & push all" sends the next repo only after the answer to the last one; a restart must not hit that gap. */
const COMMIT_GAP_MS = 3000;

/** Whether a commit or push is at work or one of a row is about to follow: a restart waits for it, also "Restart now". */
export function committing(): boolean {
    return commitRequests > 0 || Date.now() - lastCommitAt < COMMIT_GAP_MS;
}

/**
 * Commit everything in the repo (`git add -A`) and push; without open files only push. Only repos that
 * findRepos() knows in the bot's folder. New files that look like credentials prevent the commit. When the remote is
 * ahead, its commits are merged and the push goes again (mergeUpstream).
 * The app asks again when a lost connection may have cost it the answer: while the first request is still at work,
 * the second gets its result.
 */
export async function commitAndPush(folder: string, repoPath: string, message: string): Promise<string> {
    commitRequests++;
    try {
        const repo = (await findRepos(folder)).find((r) => r.path === repoPath);
        if (!repo) throw new Error(t('git.repoNotFound', { repo: repoPath || folder }));
        const running = commits.get(repo.root);
        if (running) return await running;
        const job = commitRepo(repo, message).finally(() => commits.delete(repo.root));
        commits.set(repo.root, job);
        return await job;
    } finally {
        commitRequests--;
        lastCommitAt = Date.now();
    }
}

/** The files a merge of the upstream would leave in conflict, worked out without touching the working tree. */
function conflictsWithUpstream(root: string): Promise<string[]> {
    return new Promise((resolve) => {
        execFile('git', ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', 'HEAD', '@{u}'], { cwd: root, timeout: 60000, windowsHide: true }, (e, out) => {
            // 1 means conflicts: the tree, then the files. Anything else (git before 2.38) leaves it to the merge itself
            resolve(e?.code === 1 ? out.split('\0').slice(1).filter(Boolean) : []);
        });
    });
}

/**
 * After a rejected push: take in what another machine pushed meanwhile (decision of the user, 2026-12-30). Two machines
 * with work in the same repo otherwise always end in a rejection for the second one of "Commit & push all". A merge and
 * no rebase, so the hashes the bots named in their chats stay. Returns the commits merged, 0 when the remote has nothing
 * new and the push failed for another reason; throws with the files when both sides changed the same place, and then
 * leaves the repo as it was. Only for a branch that tracks its own counterpart, never to bring main into another one.
 */
async function mergeUpstream(root: string): Promise<number> {
    const branch = await git(root, ['symbolic-ref', '--short', 'HEAD']).then((o) => o.trim(), () => '');
    const tracked = branch && await git(root, ['config', `branch.${branch}.merge`]).then((o) => o.trim(), () => '');
    if (!branch || tracked !== `refs/heads/${branch}`) return 0;
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
    // offline or without access: the error of the push says it already
    if (!(await git(root, ['fetch', '--quiet', '--no-tags'], 120000, env).then(() => true, () => false))) return 0;
    const behind = Number((await git(root, ['rev-list', '--count', 'HEAD..@{u}'])).trim());
    if (!behind) return 0;
    const files = await conflictsWithUpstream(root);
    if (files.length) throw new Error(t('git.mergeConflict', { n: behind, files: files.slice(0, 5).join(', ') + (files.length > 5 ? ', …' : '') }));
    try {
        await git(root, ['merge', '--no-edit', '--quiet', '@{u}'], 60000, env);
    } catch (e) {
        // only a merge that began; one git refused to start left nothing to undo
        if (await refExists(root, 'MERGE_HEAD')) await git(root, ['merge', '--abort']);
        throw new Error(t('git.mergeFailed', { n: behind, reason: (e as Error).message.split('\n')[0] }), { cause: e });
    }
    return behind;
}

async function commitRepo(repo: { root: string; name: string }, message: string): Promise<string> {
    const w = repo.root;
    const raw = await git(w, ['-c', 'core.quotepath=false', 'status', '--porcelain=v1', '--branch', '-z', '--untracked-files=all']);
    const state = parseStatus(raw, Infinity);
    const parts: string[] = [];
    if (state.files.length) {
        if (!message.trim()) throw new Error(t('git.messageMissing'));
        const secret = state.files.filter((d) => d.status === '??' && isSecret(d.path)).map((d) => d.path);
        if (secret.length) throw new Error(t('git.secretFiles', { files: secret.join(', ') }));
        if (state.files.some((d) => /U|AA|DD/.test(d.status) && d.status !== '??')) throw new Error(t('git.conflicts'));
        await git(w, ['add', '-A']);
        await git(w, ['commit', '-q', '-m', message.trim()], 60000);
        parts.push(t('git.commit', { hash: (await git(w, ['rev-parse', '--short', 'HEAD'])).trim() }));
    }
    const hasUpstream = await git(w, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']).then(() => true, () => false);
    const push = () => git(w, hasUpstream ? ['push', '-q'] : ['push', '-q', '-u', 'origin', 'HEAD'], 120000);
    try {
        await push().catch(async (e: Error) => {
            const merged = hasUpstream ? await mergeUpstream(w) : 0;
            if (!merged) throw e;
            parts.push(t('git.mergedFirst', { n: merged }));
            await push();
        });
    } catch (e) {
        const reason = (e as Error).message.split('\n').slice(0, 3).join(' ');
        throw new Error(t(parts.length ? 'git.pushFailedAfterCommit' : 'git.pushFailed', { repo: repo.name, commit: parts[0] ?? '', reason }), { cause: e });
    }
    parts.push(t('git.pushed'));
    return `${repo.name}: ${parts.join(', ')}`;
}
