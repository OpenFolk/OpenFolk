// The .env files of the projects, kept alike on the user's machines (wish of the user, 2026-12-28). Off until switched
// on, on each machine and for each machine it may exchange with. The files stay the only place of the values: what is
// kept here is, per other machine, the fingerprint of the value both had last. Compared with it a machine decides about
// its own file only: changed there and not here -> it asks for the value and writes it; changed on both sides, or
// different the first time -> a conflict for the user, nothing is written. A variable removed is never removed elsewhere.
//
// Between the machines go only fingerprints (HMAC with a key made from the end-to-end key) and, on request, single
// values, always inside the encrypted peer channel. A folder is named by its path from the allowed folder's name on
// ("www/shop"), so the drive may differ. A value written over is kept encrypted for 30 days, to take a sync back.

import { execFile } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND_SECRETS, config, isBackendEnvFile } from './config.ts';
import { e2eEnabled, e2eKeyForLink } from './e2e.ts';
import { readJson, writeJson } from './store.ts';
import { openLocal, sealLocal } from './vault.ts';
import { envFile, envStamp, readFolderVars, setFolderVar } from './vault-folder.ts';
import type { EnvSyncIssue, EnvSyncMode, EnvSyncView, PeerData } from '../../shared/protocol.ts';

const SETTINGS = 'env-sync.json';
const BASE = 'env-sync-base.json';
const UNDO = 'env-sync-undo.json';
/** Marks a variable the other machine has and this one deliberately lacks. */
const ABSENT = '-';
const UNDO_MS = 30 * 24 * 3600_000;
const UNDO_MAX = 200;
const DEPTH = 7;
const FOLDERS_MAX = 1000;
const SCAN_EVERY_MS = 10 * 60_000;
/** A conflict is reported once it stands this long: one of two quick edits resolves by itself with the next offer. */
const NOTIFY_AFTER_MS = 2 * 60_000;
const SKIP_DIRS = new Set(['node_modules', 'vendor', 'dist', 'build', 'target', 'worktrees', '__pycache__', 'AppData', 'Library']);
/** Different on every machine by nature: folders, paths, its address, its name. */
const MACHINE_NAMES = /(_DIR|_PATH)$|^(LOCAL_IP|MACHINE_NAME|RECHNER|PATH|HOME)$/i;
/** Settings of the backend in its own .env: which relay it trusts, what it may open, what it runs. Never from outside. */
const BACKEND_NAMES = /^(RELAY_|ALLOWED_|HANDOVER_|E2E_|DEMO_|PUSH_SERVICE_|APP_URL$|OPEN_BROWSER$|CATALOG_URL$)|_(COMMAND|BIN|SCRIPT|FILE|METHOD|PYTHON)$/;

export interface EnvSyncSettings {
    mode: EnvSyncMode;
    /** The machines this one exchanges with. */
    peers: string[];
    /** Folders left out. */
    off: string[];
}
type Prints = Record<string, Record<string, string>>;
interface Undo { id: string; folder: string; name: string; from: string; at: string; old: string | null }
type Offer = Extract<PeerData, { kind: 'env_offer' }>;

export function envSyncSettings(): EnvSyncSettings {
    const s = readJson<Partial<EnvSyncSettings>>(SETTINGS, {});
    const list = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);
    return { mode: s.mode === 'on' || s.mode === 'preview' ? s.mode : 'off', peers: list(s.peers), off: list(s.off) };
}

/** Whether a variable stays on its machine. */
export function staysHere(folder: string, name: string): boolean {
    if (MACHINE_NAMES.test(name)) return true;
    return isBackendEnvFile(envFile(folder)) && ((BACKEND_SECRETS as readonly string[]).includes(name) || BACKEND_NAMES.test(name));
}

/** The same value has the same fingerprint on every machine of the account, bound to its place. */
function print(key: string, name: string, value: string): string {
    return createHmac('sha256', `openfolk:env-sync:${e2eKeyForLink()}`).update(`${key}\0${name}\0${value}`).digest('base64url');
}

/** Whether git tracks the folder's .env: such a file travels with the repository. */
const tracked = (folder: string) => new Promise<boolean>((resolve) => {
    execFile('git', ['ls-files', '--error-unmatch', '.env'], { cwd: folder, windowsHide: true, timeout: 10_000 }, (e) => resolve(!e));
});

export class EnvSync {
    /** Folder on this machine by its key; only those with a .env. */
    private folders = new Map<string, string>();
    private trackedDirs = new Map<string, boolean>();
    private offers = new Map<string, Offer>();
    private issues = new Map<string, EnvSyncIssue & { since: number; notified?: boolean }>();
    /** What was asked for: the fingerprint expected and the one of the value here at that time. */
    private wanted = new Map<string, { print: string; here: string | undefined }>();
    private stamps = '';
    private scanned = 0;
    private scanning: Promise<void> | null = null;
    private syncedAt: Record<string, string> = {};
    private peer: (d: PeerData, to: string) => void;
    private online: () => string[];
    private wrote: (folder: string) => void;
    private changed: () => void;

    constructor(o: { peer: (d: PeerData, to: string) => void; online: () => string[]; wrote: (folder: string) => void; changed: () => void }) {
        this.peer = o.peer;
        this.online = o.online;
        this.wrote = o.wrote;
        this.changed = o.changed;
    }

    private get active(): boolean {
        return e2eEnabled && envSyncSettings().mode !== 'off';
    }

    private allowed(machine: string): boolean {
        return this.active && machine !== config.machine && envSyncSettings().peers.includes(machine);
    }

    // ---- The files

    /** Looks through the allowed folders for .env files; links and hidden folders are left alone. */
    scan(): Promise<void> {
        this.scanning ??= this.scanNow().finally(() => { this.scanning = null; });
        return this.scanning;
    }

    private async scanNow(): Promise<void> {
        const found = new Map<string, string>();
        const visit = async (dir: string, key: string, depth: number): Promise<void> => {
            let entries: fs.Dirent[];
            try {
                entries = await fs.promises.readdir(dir, { withFileTypes: true });
            } catch {
                return;
            }
            if (entries.some((e) => e.name === '.env' && e.isFile()) && !found.has(key) && found.size < FOLDERS_MAX) {
                if (!this.trackedDirs.has(dir)) this.trackedDirs.set(dir, await tracked(dir));
                if (!this.trackedDirs.get(dir)) found.set(key, dir);
            }
            if (depth >= DEPTH) return;
            // one after the other: a scan in the background must not keep the disk busy
            for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) await visit(path.join(dir, e.name), `${key}/${e.name.toLowerCase()}`, depth + 1);
        };
        for (const root of config.allowedRoots) await visit(root, path.basename(root).toLowerCase() || 'root', 0);
        this.folders = found;
        this.scanned = Date.now();
    }

    /** The folder a key names on this machine; also one without a .env yet. null = the project is not here. */
    private folderOf(key: string): string | null {
        const known = this.folders.get(key);
        if (known) return known;
        const [top, ...parts] = key.split('/');
        if (parts.length > DEPTH || parts.some((p) => !p || p.startsWith('.') || SKIP_DIRS.has(p) || /[\\:]/.test(p))) return null;
        for (const root of config.allowedRoots) {
            if ((path.basename(root).toLowerCase() || 'root') !== top) continue;
            let dir = root;
            for (const p of parts) {
                let next: fs.Dirent | undefined;
                try {
                    next = fs.readdirSync(dir, { withFileTypes: true }).find((e) => e.isDirectory() && e.name.toLowerCase() === p);
                } catch { /* gone */ }
                if (!next) { dir = ''; break; }
                dir = path.join(dir, next.name);
            }
            // a .env the scan left out (tracked by git, a link) is none to write
            if (dir && !fs.existsSync(envFile(dir))) return dir;
        }
        return null;
    }

    private values(key: string): Map<string, string> {
        const folder = this.folders.get(key);
        if (!folder) return new Map();
        return new Map(readFolderVars(folder).vars.filter((v) => !staysHere(folder, v.name)).map((v) => [v.name, v.value]));
    }

    private prints(): Prints {
        const off = new Set(envSyncSettings().off);
        const out: Prints = {};
        for (const key of this.folders.keys()) if (!off.has(key)) out[key] = Object.fromEntries([...this.values(key)].map(([n, v]) => [n, print(key, n, v)]));
        return out;
    }

    // ---- With the other machines

    /** Every half minute: a file changed -> the others hear of it; now and then the disk is looked through again. */
    async tick(): Promise<void> {
        if (!this.active) return;
        if (Date.now() - this.scanned > SCAN_EVERY_MS) await this.scan();
        const stamps = [...this.folders].map(([k, f]) => `${k}=${envStamp(f)}`).join('|');
        if (stamps === this.stamps) return;
        this.stamps = stamps;
        for (const m of this.online()) this.offer(m);
        for (const m of this.offers.keys()) this.compare(m);
    }

    /** Conflicts not yet reported that did not resolve by themselves; each is returned once. */
    dueIssues(): EnvSyncIssue[] {
        const due = [...this.issues.values()].filter((i) => i.kind === 'conflict' && !i.notified && Date.now() - i.since >= NOTIFY_AFTER_MS);
        for (const i of due) i.notified = true;
        return due;
    }

    offer(to: string): void {
        if (!this.allowed(to) || !this.online().includes(to)) return;
        this.peer({ kind: 'env_offer', folders: this.prints(), ...(this.offers.has(to) ? {} : { ask: true }) }, to);
    }

    async arrived(machine: string): Promise<void> {
        if (!this.allowed(machine)) return;
        if (!this.scanned) await this.scan();
        this.offer(machine);
    }

    left(machine: string): void {
        this.offers.delete(machine);
        for (const [id, i] of this.issues) if (i.machine === machine) this.issues.delete(id);
        for (const id of this.wanted.keys()) if (id.startsWith(`${machine}|`)) this.wanted.delete(id);
    }

    async receive(from: string, d: PeerData): Promise<void> {
        if (!this.allowed(from)) return;
        if (!this.scanned) await this.scan();
        if (d.kind === 'env_offer') {
            this.offers.set(from, d);
            this.compare(from);
            // it has none from here: it may have been switched on after this machine's went out
            if (d.ask) this.offer(from);
        } else if (d.kind === 'env_want') this.give(from, d.folders);
        else if (d.kind === 'env_values') this.take(from, d.folders);
    }

    /** Compares the other machine's offer with the files here and asks for what changed only there. */
    private compare(machine: string): void {
        const offer = this.offers.get(machine);
        if (!offer || !this.allowed(machine)) return;
        const { mode, off } = envSyncSettings();
        const all = readJson<Record<string, Prints>>(BASE, {});
        const bases = Object.assign(Object.create(null) as Prints, all[machine]);
        const before = JSON.stringify(bases);
        const want: Record<string, string[]> = {};
        const issues = new Map<string, EnvSyncIssue & { since: number; notified?: boolean }>();
        for (const [key, theirs] of Object.entries(offer.folders)) {
            if (off.includes(key)) continue;
            const folder = this.folderOf(key);
            if (!folder) continue;
            const here = this.values(key);
            const fresh = !this.folders.has(key);
            const base = bases[key];
            const next: Record<string, string> = { ...base };
            for (const [name, R] of Object.entries(theirs)) {
                if (staysHere(folder, name)) continue;
                const value = here.get(name);
                const L = value === undefined ? undefined : print(key, name, value);
                const B = base && Object.hasOwn(base, name) ? base[name] : undefined;
                if (L === R) { next[name] = R; continue; }
                const issue = (kind: EnvSyncIssue['kind']) => {
                    const id = `${machine}|${key}|${name}`;
                    const old = this.issues.get(id);
                    issues.set(id, old?.kind === kind ? old : { kind, machine, folder: key, name, since: Date.now() });
                };
                if (L === undefined && !fresh && (B === ABSENT || !base)) {
                    // missing here from the start: maybe on purpose, so it is shown and only taken when the user says so
                    next[name] = ABSENT;
                    issue('missing');
                    continue;
                }
                if (B === R) continue; // changed here only: the other machine asks for it
                if (L === undefined || L === B) {
                    if (mode === 'preview') issue('pending');
                    else {
                        (want[key] ??= []).push(name);
                        this.wanted.set(`${machine}|${key}|${name}`, { print: R, here: L });
                    }
                } else issue('conflict');
            }
            if (!fresh) bases[key] = next;
        }
        for (const [id, i] of this.issues) if (i.machine !== machine) issues.set(id, i);
        this.issues = issues;
        // a preview leaves no trace: switched on later, the first comparison counts as the first
        if (mode === 'on' && JSON.stringify(bases) !== before) writeJson(BASE, { ...all, [machine]: bases });
        if (Object.keys(want).length) this.peer({ kind: 'env_want', folders: want }, machine);
        this.syncedAt[machine] = new Date().toISOString();
        this.changed();
    }

    /** The other machine asks for values: only folders and variables that are exchanged, only while switched on. */
    private give(to: string, asked: Record<string, string[]>): void {
        const { mode, off } = envSyncSettings();
        if (mode !== 'on') return;
        const folders: Record<string, Record<string, string>> = {};
        for (const [key, names] of Object.entries(asked)) {
            if (off.includes(key)) continue;
            const here = this.values(key);
            const values = names.filter((n) => here.has(n)).map((n) => [n, here.get(n)!] as const);
            if (values.length) folders[key] = Object.fromEntries(values);
        }
        if (Object.keys(folders).length) this.peer({ kind: 'env_values', folders }, to);
    }

    /** Values asked for arrive: written when both sides are still as they were compared. */
    private take(from: string, folders: Record<string, Record<string, string>>): void {
        const { mode, off } = envSyncSettings();
        if (mode !== 'on') return;
        const undo: Undo[] = [];
        for (const [key, values] of Object.entries(folders)) {
            const folder = off.includes(key) ? null : this.folderOf(key);
            if (!folder) continue;
            const names: string[] = [];
            for (const [name, value] of Object.entries(values)) {
                const id = `${from}|${key}|${name}`;
                const w = this.wanted.get(id);
                this.wanted.delete(id);
                if (!w || staysHere(folder, name) || print(key, name, value) !== w.print) continue;
                const old = readFolderVars(folder).vars.find((v) => v.name === name)?.value;
                if ((old === undefined ? undefined : print(key, name, old)) !== w.here) continue;
                try {
                    setFolderVar(folder, name, value);
                } catch (e) {
                    console.log(`env sync: ${name} from ${from} not written into ${envFile(folder)} (${(e as Error).message})`);
                    this.issues.set(id, { kind: 'failed', machine: from, folder: key, name, since: Date.now() });
                    continue;
                }
                this.folders.set(key, folder);
                undo.push({ id: randomUUID().slice(0, 12), folder: key, name, from, at: new Date().toISOString(), old: old === undefined ? null : sealLocal(old, 'env-sync') });
                names.push(name);
            }
            if (names.length) {
                console.log(`env sync: ${names.join(', ')} from ${from} into ${envFile(folder)}`);
                this.wrote(folder);
            }
        }
        if (!undo.length) { this.changed(); return; }
        writeJson(UNDO, [...undo, ...this.undoList()].slice(0, UNDO_MAX));
        const failed = [...this.issues].filter(([, i]) => i.kind === 'failed');
        this.compare(from);
        for (const [id, i] of failed) this.issues.set(id, i);
        for (const m of this.online()) this.offer(m);
    }

    // ---- What the user does

    save(s: Partial<EnvSyncSettings>): void {
        const old = envSyncSettings();
        const next = { ...old, ...s };
        writeJson(SETTINGS, next);
        for (const m of old.peers) if (!next.peers.includes(m) || next.mode === 'off') this.left(m);
        this.issues.clear();
        this.stamps = '';
        console.log(`env sync: ${next.mode}, with ${next.peers.join(', ') || 'no machine'}${next.off.length ? `, ${next.off.length} folder(s) left out` : ''}`);
    }

    /** The user takes the other machine's value for a conflict or a variable missing here. */
    choose(machine: string, key: string, name: string): boolean {
        const folder = this.folderOf(key);
        const theirs = this.offers.get(machine)?.folders[key];
        const R = theirs && Object.hasOwn(theirs, name) ? theirs[name] : undefined;
        if (!folder || !R || !this.allowed(machine) || envSyncSettings().mode !== 'on' || staysHere(folder, name)) return false;
        const value = this.values(key).get(name);
        this.wanted.set(`${machine}|${key}|${name}`, { print: R, here: value === undefined ? undefined : print(key, name, value) });
        this.peer({ kind: 'env_want', folders: { [key]: [name] } }, machine);
        return true;
    }

    private undoList(): Undo[] {
        return readJson<Undo[]>(UNDO, []).filter((u) => Date.now() - Date.parse(u.at) < UNDO_MS);
    }

    /** Puts back the value a sync wrote over; the other machines then get it as a change made here. */
    undo(id: string): boolean {
        const list = this.undoList();
        const u = list.find((x) => x.id === id);
        const folder = u && this.folderOf(u.folder);
        if (!u || u.old === null || !folder) return false;
        setFolderVar(folder, u.name, openLocal(u.old, 'env-sync'));
        writeJson(UNDO, list.filter((x) => x.id !== id));
        console.log(`env sync: ${u.name} in ${envFile(folder)} is back to the value before ${u.from}'s`);
        this.wrote(folder);
        void this.tick();
        return true;
    }

    /** For the app: names and folders, never a value. */
    view(): EnvSyncView {
        const s = envSyncSettings();
        return {
            ...s, machine: config.machine, encrypted: e2eEnabled,
            folders: [...this.folders.keys()].sort(),
            issues: [...this.issues.values()].map(({ kind, machine, folder, name }) => ({ kind, machine, folder, name })),
            compared: { ...this.syncedAt },
            taken: this.undoList().slice(0, 30).map(({ id, folder, name, from, at, old }) => ({ id, folder, name, from, at, undo: old !== null })),
        };
    }

    // ---- The same value in several projects

    /** Other places in the files here that hold `value`, for a secret just replaced in one of them. */
    sameValue(value: string, folder: string, name: string): { folder: string; name: string }[] {
        if (value.length < 6) return [];
        return [...this.folders.values()].flatMap((f) => readFolderVars(f).vars
            .filter((v) => v.secret && v.value === value && !(path.resolve(f) === path.resolve(folder) && v.name === name))
            .map((v) => ({ folder: f, name: v.name })));
    }
}
