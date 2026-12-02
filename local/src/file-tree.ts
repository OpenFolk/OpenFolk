// The folder tree of a bot for the app (webapp/js/files.js): list, read, write, create, rename, delete and upload
// inside the bot's folder and never outside it. Paths from the app are relative to the folder with '/', '' is the
// root. What the tree hides (.git, node_modules, secrets) cannot be reached directly either.

import fs from 'node:fs';
import path from 'node:path';
import { t } from './i18n.ts';
import { isUnder, realPath } from './bots.ts';
import { fileBlocked, MAX_FILE, mimeOf, SECRET } from './files.ts';
import { removeTree } from './remove-tree.ts';
import type { Bot, FileEntry, FileHit, UploadInput } from '../../shared/protocol.ts';

/** Entries of one folder the app gets at most; the rest is counted. */
export const LIST_MAX = 500;
/** Text up to this size is edited in the app; a bigger text file is read up to here, read only. */
export const TEXT_MAX = 1024 * 1024;
export const UPLOADS_MAX = 20;
/** Never listed, never read or written: the repository's own data and the dependencies. */
const HIDDEN = new Set(['.git', 'node_modules']);
/** Bytes looked at to tell text from binary. */
const SAMPLE = 8000;

export interface Listed { entries: FileEntry[]; truncated?: number }
export interface Content { mime: string; size: number; mtime: number; kind: 'text' | 'binary'; text?: string; truncated?: boolean }
export interface Written { ok: boolean; mtime?: number; size?: number; conflict?: boolean }

const stamp = (st: fs.Stats) => Math.round(st.mtimeMs);

function statOrNull(p: string): fs.Stats | null {
    try {
        return fs.statSync(p);
    } catch {
        return null;
    }
}

const isDir = (p: string) => statOrNull(p)?.isDirectory() ?? false;
const clean = (rel: string) => rel.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

/** The folder a relative path lies in ('' for the root and for entries of the root). */
export function parentOf(rel: string): string {
    const c = clean(rel);
    const i = c.lastIndexOf('/');
    return i < 0 ? '' : c.slice(0, i);
}

/** Whether a name may be created: one segment, not . or .., not what the tree hides. Blocked names fail in resolveIn. */
export function validName(name: string): boolean {
    return name.length > 0 && name.length <= 255 && !/[\\/\0]/.test(name) && name !== '.' && name !== '..' && !HIDDEN.has(name);
}

/**
 * The absolute path of `rel` inside the bot's folder. Rejects absolute paths and `..`, hidden segments and blocked
 * names (secrets), and a link that leads out of the folder: the real path has to lie under it.
 */
export function resolveIn(bot: Bot, rel: string): string {
    const c = clean(rel);
    if (path.isAbsolute(c) || /^[a-z]:/i.test(c)) throw new Error(t('files.outsideAllowed'));
    const segments = c ? c.split('/') : [];
    if (segments.some((s) => s === '..' || s === '.' || s === '')) throw new Error(t('files.outsideAllowed'));
    if (segments.some((s) => HIDDEN.has(s))) throw new Error(t('files.blocked'));
    const abs = path.resolve(bot.folder, ...segments);
    if (!isUnder(abs, bot.folder)) throw new Error(t('files.outsideAllowed'));
    if (segments.length && fileBlocked(realPath(abs), bot.folder)) throw new Error(t('files.blocked'));
    return abs;
}

/** One level of the folder: folders first, names in natural order without case, cut at LIST_MAX. */
export function listDir(bot: Bot, rel: string): Listed {
    const abs = resolveIn(bot, rel);
    if (!isDir(abs)) throw new Error(t('files.notADir'));
    const all: FileEntry[] = [];
    for (const d of fs.readdirSync(abs, { withFileTypes: true })) {
        if (HIDDEN.has(d.name)) continue;
        const full = path.join(abs, d.name);
        // a .env or a key file shows by its name only (wish of the user, 2026-11-30): the app points to the vault
        if (d.isFile() && SECRET.test(d.name) && !fileBlocked(path.join(abs, '_'), bot.folder)) {
            all.push({ name: d.name, kind: 'file', secret: true });
            continue;
        }
        if (fileBlocked(full, bot.folder)) continue;
        let st: fs.Stats | null = null;
        if (d.isSymbolicLink()) {
            // a link counts only where it leads inside the folder (isUnder resolves it)
            if (!isUnder(full, bot.folder)) continue;
            st = statOrNull(full);
            if (!st) continue;
        }
        const dir = st ? st.isDirectory() : d.isDirectory();
        const file = st ? st.isFile() : d.isFile();
        if (dir) all.push({ name: d.name, kind: 'dir' });
        else if (file) {
            st ??= statOrNull(full);
            if (st) all.push({ name: d.name, kind: 'file', size: st.size, mtime: stamp(st) });
        }
    }
    all.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'dir' ? -1 : 1) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
    const entries = all.slice(0, LIST_MAX);
    return all.length > LIST_MAX ? { entries, truncated: all.length - LIST_MAX } : { entries };
}

/** Hits of a search the app gets at most. */
export const FIND_MAX = 200;
/** Entries looked at at most, and how long: a search in a huge folder stops instead of holding up the backend. */
const FIND_VISIT_MAX = 50_000;
const FIND_MS = 2000;

/**
 * Entries whose name holds every word of `text` (case ignored), level by level so the shallow ones come first; what
 * the tree hides is not searched, a secret file shows by its name as in the tree, a link leading out is not followed.
 */
export function findFiles(bot: Bot, text: string): { hits: FileHit[]; truncated?: boolean } {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const hits: FileHit[] = [];
    const queue = [''];
    const until = Date.now() + FIND_MS;
    let visited = 0;
    while (queue.length) {
        const rel = queue.shift()!;
        const abs = rel ? path.join(bot.folder, ...rel.split('/')) : bot.folder;
        let dirents: fs.Dirent[];
        try {
            dirents = fs.readdirSync(abs, { withFileTypes: true });
        } catch {
            continue;
        }
        dirents.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
        for (const d of dirents) {
            if (++visited > FIND_VISIT_MAX || Date.now() > until || hits.length >= FIND_MAX) return { hits, truncated: true };
            if (HIDDEN.has(d.name)) continue;
            const p = rel ? `${rel}/${d.name}` : d.name;
            const full = path.join(abs, d.name);
            const match = words.every((w) => d.name.toLowerCase().includes(w));
            if (d.isFile() && SECRET.test(d.name) && !fileBlocked(path.join(abs, '_'), bot.folder)) {
                if (match) hits.push({ path: p, kind: 'file', secret: true });
                continue;
            }
            if (fileBlocked(full, bot.folder)) continue;
            let dir = d.isDirectory();
            let file = d.isFile();
            if (d.isSymbolicLink()) {
                if (!isUnder(full, bot.folder)) continue;
                const st = statOrNull(full);
                if (!st) continue;
                dir = st.isDirectory();
                file = st.isFile();
                // a linked folder is listed but not walked into: it may lead back up and around
                if (dir && match) hits.push({ path: p, kind: 'dir' });
                if (dir) continue;
            }
            if (dir) {
                if (match) hits.push({ path: p, kind: 'dir' });
                queue.push(p);
            } else if (file && match) hits.push({ path: p, kind: 'file' });
        }
    }
    return { hits };
}

/** No NUL byte and valid UTF-8 in the first bytes; `stream` tolerates a character cut at the sample's end. */
function looksText(buf: Buffer): boolean {
    const head = buf.subarray(0, SAMPLE);
    if (head.includes(0)) return false;
    try {
        new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
        return true;
    } catch {
        return false;
    }
}

/** A file for the file page: its text (UTF-8, BOM removed, the first MiB of a bigger one) or just that it is binary. */
export function readText(bot: Bot, rel: string): Content {
    const abs = resolveIn(bot, rel);
    const st = statOrNull(abs);
    if (!st) throw new Error(t('files.notFound', { path: rel }));
    if (!st.isFile()) throw new Error(t('files.notAFile'));
    if (st.size > MAX_FILE) throw new Error(t('files.tooLarge'));
    const buf = fs.readFileSync(abs);
    const base = { mime: mimeOf(abs), size: st.size, mtime: stamp(st) };
    if (!looksText(buf)) return { ...base, kind: 'binary' };
    const truncated = buf.length > TEXT_MAX;
    const text = new TextDecoder('utf-8').decode(truncated ? buf.subarray(0, TEXT_MAX) : buf);
    return { ...base, kind: 'text', text, ...(truncated ? { truncated: true } : {}) };
}

/** `rel` inside the folder, never the folder itself: the root is not the target of a change. */
function targetIn(bot: Bot, rel: string): string {
    const abs = resolveIn(bot, rel);
    if (abs === path.resolve(bot.folder)) throw new Error(t('files.isRoot'));
    return abs;
}

/**
 * Writes the text of the file page. With `mtime` (what the app read) and without `force` a file changed meanwhile is
 * left alone (`conflict`). The text field delivers LF: a file with CRLF gets CRLF back, a file with a BOM keeps it;
 * a new file is LF without BOM.
 */
export function writeText(bot: Bot, rel: string, text: string, mtime?: number, force = false): Written {
    const abs = targetIn(bot, rel);
    if (Buffer.byteLength(text, 'utf8') > TEXT_MAX) throw new Error(t('files.textTooLarge'));
    const st = statOrNull(abs);
    if (st && !st.isFile()) throw new Error(t('files.notAFile'));
    if (st && !force && mtime !== undefined && stamp(st) !== mtime) return { ok: false, conflict: true, mtime: stamp(st) };
    const old = st ? fs.readFileSync(abs) : null;
    const bom = old !== null && old.length >= 3 && old[0] === 0xef && old[1] === 0xbb && old[2] === 0xbf;
    const crlf = old !== null && old.includes('\r\n');
    const body = crlf ? text.replace(/\r?\n/g, '\r\n') : text;
    fs.writeFileSync(abs, (bom ? '﻿' : '') + body, 'utf8');
    const now = fs.statSync(abs);
    return { ok: true, mtime: stamp(now), size: now.size };
}

/** Creates an empty file or a folder; returns the folder it lies in (for the files_listed that follows). */
export function createEntry(bot: Bot, rel: string, kind: 'file' | 'dir'): string {
    const abs = targetIn(bot, rel);
    if (!validName(path.basename(abs))) throw new Error(t('files.badName'));
    if (fs.existsSync(abs)) throw new Error(t('files.exists', { name: path.basename(abs) }));
    if (!isDir(path.dirname(abs))) throw new Error(t('files.notADir'));
    if (kind === 'dir') fs.mkdirSync(abs);
    else fs.writeFileSync(abs, '', { flag: 'wx' });
    return parentOf(rel);
}

/** Renames within the same folder; returns that folder and the new relative path. */
export function renameEntry(bot: Bot, rel: string, name: string): { parent: string; to: string } {
    const abs = targetIn(bot, rel);
    if (!validName(name)) throw new Error(t('files.badName'));
    const parent = parentOf(rel);
    const to = parent ? `${parent}/${name}` : name;
    const target = resolveIn(bot, to);
    if (!fs.existsSync(abs)) throw new Error(t('files.notFound', { path: rel }));
    // a change of case only is a rename of the same entry on Windows and macOS
    if (fs.existsSync(target) && target.toLowerCase() !== abs.toLowerCase()) throw new Error(t('files.exists', { name }));
    fs.renameSync(abs, target);
    return { parent, to };
}

/** Deletes a file, a folder with everything in it, or a link as a link (removeTree never follows one). */
export function deleteEntry(bot: Bot, rel: string): string {
    const abs = targetIn(bot, rel);
    try {
        fs.lstatSync(abs);
    } catch {
        throw new Error(t('files.notFound', { path: rel }));
    }
    removeTree(abs, 3);
    return parentOf(rel);
}

/** Stores uploads in the folder `rel`; every file is checked before the first one is written. */
export function uploadFiles(bot: Bot, rel: string, files: UploadInput[], overwrite = false): void {
    const dir = resolveIn(bot, rel);
    if (!isDir(dir)) throw new Error(t('files.notADir'));
    if (files.length > UPLOADS_MAX) throw new Error(t('files.tooManyUploads'));
    const base = clean(rel);
    const targets = files.map((u) => {
        if (!validName(u.name)) throw new Error(t('files.badName'));
        const abs = resolveIn(bot, base ? `${base}/${u.name}` : u.name);
        const data = Buffer.from(u.data, 'base64');
        if (data.length > MAX_FILE) throw new Error(t('files.uploadTooLarge', { name: u.name }));
        if (!overwrite && fs.existsSync(abs)) throw new Error(t('files.exists', { name: u.name }));
        return { abs, data };
    });
    for (const { abs, data } of targets) fs.writeFileSync(abs, data);
}
