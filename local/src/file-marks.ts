// Which chat changed which open file. Several chats often work in one folder, and git only knows that a file is
// changed, not by whom. An edit tool names its file exactly (markFile); a shell command or another engine's tool only
// gives the span of time it ran in (noteRun), and an open file whose modification time falls into it counts as that
// chat's. That is settled when a git status is there anyway (assignChats), so it costs no git call of its own.
// A mark goes once its file is no longer open.
// The same calls say which repos the bots just worked in (takeTouched), so the overview asks git only about those.

import fs from 'node:fs';
import path from 'node:path';
import { currentAccount, readMachineJson, writeMachineJson } from './store.ts';
import { OTHER_ACCOUNT_CHAT } from '../../shared/protocol.ts';

const FILE = 'file-marks.json';
const SAVE_MS = 2000;
const KEEP_MS = 30 * 24 * 3600_000;
/** A longer run (tests, a build, a server) says too little: a file changed meanwhile is more likely someone else's. */
const MAX_RUN_MS = 2 * 60_000;
const RUN_KEEP_MS = 24 * 3600_000;
const MAX_RUNS = 2000;
/** File systems and the clock of the tool call do not agree to the millisecond. */
const SLACK_MS = 1000;
const MAX_STATS = 1000;

interface Mark { account: string; chat: string; at: number }
interface Run { account: string; chat: string; folder: string; from: number; to: number }
interface Stored { marks: Record<string, Record<string, Mark[]>>; runs: Run[] }

let kept: Stored | null = null;
let saveTimer: NodeJS.Timeout | null = null;

function data(): Stored {
    if (!kept) {
        const s = readMachineJson<Partial<Stored>>(FILE, {});
        kept = { marks: s.marks ?? {}, runs: s.runs ?? [] };
    }
    return kept;
}

function changed(): void {
    saveTimer ??= setTimeout(saveMarks, SAVE_MS);
    saveTimer.unref();
}

/** Writes what is still waiting (the timer's job; the tests call it). */
export function saveMarks(): void {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    if (kept) writeMachineJson(FILE, kept);
}

/**
 * The path as git reports it: Windows 8.3 short names, junctions and links resolved. Without this a bot folder given
 * as C:\Users\RUNNER~1\… or through a junction never matches the repo root git names. A missing tail is kept as
 * given below its deepest existing parent.
 */
export function canonical(p: string): string {
    const abs = path.resolve(p);
    try {
        return fs.realpathSync.native(abs);
    } catch {
        const parent = path.dirname(abs);
        return parent === abs ? abs : path.join(canonical(parent), path.basename(abs));
    }
}

/** One spelling per path, to compare and look up by. */
export const pathKey = (p: string) => {
    const s = p.replace(/\\/g, '/').replace(/\/+$/, '');
    return process.platform === 'win32' ? s.toLowerCase() : s;
};

/** The repo a file lives in and its path there; null outside of any. */
export function repoOf(file: string): { root: string; rel: string } | null {
    const abs = canonical(file);
    for (let dir = path.dirname(abs); ; dir = path.dirname(dir)) {
        if (fs.existsSync(path.join(dir, '.git'))) return { root: dir, rel: path.relative(dir, abs).replace(/\\/g, '/') };
        if (dir === path.dirname(dir)) return null;
    }
}

/** Repos (pathKey of the root) a tool may have changed since the overview last asked. */
let touched = new Set<string>();

function touchFolder(folder: string): void {
    const r = repoOf(path.join(folder, '_'));
    if (r) touched.add(pathKey(r.root));
}

/** Repos (pathKey of the root) to ask about again next time. */
export function touchRoots(roots: Iterable<string>): void {
    for (const r of roots) touched.add(r);
}

/** The repos worked in since the last call. */
export function takeTouched(): Set<string> {
    const r = touched;
    touched = new Set();
    return r;
}

const MAX_NAMED = 20;
const ABSOLUTE = process.platform === 'win32' ? /(?<![\w:/\\.])(?:[A-Za-z]:[\\/]|\/[A-Za-z]\/)[^\s"'`;|&<>()]*/g : /(?<![\w:/.])\/[^\s"'`;|&<>()]+/g;
const CHANGED_TO = /(?:\bcd|\bpushd|\bSet-Location|\s-C)\s+["']?([^\s"'`;|&<>()]+)/g;

/** The folders and files a shell command names: absolute paths, and what it changes to (cd, git -C) from `cwd`. */
export function namedPaths(command: string, cwd: string): string[] {
    const native = (p: string) => (process.platform === 'win32' ? p.replace(/^\/([A-Za-z])(?=\/|$)/, '$1:') : p);
    const all = [...[...command.matchAll(ABSOLUTE)].map((m) => native(m[0])), ...[...command.matchAll(CHANGED_TO)].map((m) => path.resolve(cwd, native(m[1])))];
    return [...new Set(all)].slice(0, MAX_NAMED);
}

function put(root: string, rel: string, m: Mark): void {
    const files = (data().marks[pathKey(root)] ??= {});
    const list = (files[pathKey(rel)] ??= []);
    const mine = list.find((x) => x.account === m.account && x.chat === m.chat);
    if (mine) mine.at = Math.max(mine.at, m.at);
    else list.push(m);
    changed();
}

/** An edit tool of this chat changed the file. */
export function markFile(file: string, chat: string): void {
    const r = repoOf(file);
    if (!r) return;
    touched.add(pathKey(r.root));
    put(r.root, r.rel, { account: currentAccount(), chat, at: Date.now() });
}

/**
 * A command or tool of this chat that may have changed files in its folder just ended. `cwd` and `command`: where a
 * shell command ran and what it said, for the repos it worked in outside of the folder's own.
 */
export function noteRun(folder: string, chat: string, durationMs: number, cwd?: string, command?: string): void {
    touchFolder(folder);
    if (cwd && pathKey(cwd) !== pathKey(folder)) touchFolder(cwd);
    if (command) for (const p of namedPaths(command, cwd ?? folder)) touchFolder(p);
    if (durationMs > MAX_RUN_MS) return;
    const now = Date.now();
    const d = data();
    d.runs = d.runs.filter((x) => now - x.to < RUN_KEEP_MS).slice(1 - MAX_RUNS);
    d.runs.push({ account: currentAccount(), chat, folder: pathKey(canonical(folder)), from: now - durationMs, to: now });
    changed();
}

const within = (p: string, folder: string) => p === folder || p.startsWith(folder.replace(/\/?$/, '/'));

/** The marks of an open entry; git names a new folder only as "folder/", which stands for all files in it. */
function marksAt(files: Record<string, Mark[]>, rel: string): Mark[] {
    const k = pathKey(rel);
    if (!rel.endsWith('/')) return files[k] ?? [];
    return Object.entries(files).filter(([f]) => within(f, k)).flatMap(([, m]) => m);
}

/**
 * Adds to every open file of a repo the chats that changed it, and forgets the marks of files that are not open any
 * more. `files`: all of them, not a shortened list. `asked`: when git was asked; a mark set since then stays.
 */
export function assignChats(root: string, files: { status: string; path: string; chats?: string[] }[], asked: number): void {
    const d = data();
    const rootKey = pathKey(root);
    const runs = d.runs.filter((x) => within(rootKey, x.folder) || within(x.folder, rootKey));
    if (runs.length) {
        for (const f of files.slice(0, MAX_STATS)) {
            let at: number;
            try {
                at = fs.statSync(path.join(root, f.path)).mtimeMs;
            } catch {
                continue; // deleted: nothing left to date
            }
            if (marksAt(d.marks[rootKey] ?? {}, f.path).some((m) => m.at >= at - SLACK_MS)) continue;
            const run = runs.filter((x) => at >= x.from - SLACK_MS && at <= x.to + SLACK_MS)
                .reduce<Run | null>((best, x) => (!best || x.to - x.from < best.to - best.from ? x : best), null);
            if (run) put(root, f.path, { account: run.account, chat: run.chat, at });
        }
    }
    const marks = d.marks[rootKey];
    if (!marks) return;
    const open = new Set(files.filter((f) => !f.path.endsWith('/')).map((f) => pathKey(f.path)));
    const folders = files.filter((f) => f.path.endsWith('/')).map((f) => pathKey(f.path));
    for (const [f, list] of Object.entries(marks)) {
        const stays = open.has(f) || folders.some((x) => within(f, x));
        const left = list.filter((m) => m.at >= asked || (stays && asked - m.at < KEEP_MS));
        if (left.length === list.length) continue;
        if (left.length) marks[f] = left;
        else delete marks[f];
        changed();
    }
    if (!Object.keys(marks).length) delete d.marks[rootKey];
    const account = currentAccount();
    for (const f of files) {
        const chats = [...new Set(marksAt(marks, f.path).map((m) => (m.account === account ? m.chat : OTHER_ACCOUNT_CHAT)))].sort();
        if (chats.length) f.chats = chats;
    }
}

/** Whether a chat other than this one may have changed the file: worth asking git whether it is still open. */
export function maybeForeign(root: string, rel: string, chat: string): boolean {
    const d = data();
    const account = currentAccount();
    const other = (x: { account: string; chat: string }) => x.chat !== chat || x.account !== account;
    if ((d.marks[pathKey(root)]?.[pathKey(rel)] ?? []).some(other)) return true;
    let at: number;
    try {
        at = fs.statSync(path.join(root, rel)).mtimeMs;
    } catch {
        return false;
    }
    return d.runs.some((x) => other(x) && at >= x.from - SLACK_MS && at <= x.to + SLACK_MS);
}
