// Codex, Copilot and OpenCode when they are not among the dependencies: the desktop app leaves them out of its
// installer (about 800 MB unpacked, scripts/desktop-bundle.mjs), `npm install --omit=optional` out of a checkout.
// Codex and Copilot are fetched by their sign-in with a device code (engine-login.ts), OpenCode, which needs none, as
// soon as it is switched on (session.ts, the app's setup step): the platform package in exactly the version the
// lockfile pins, from the npm registry, checked against the lockfile's integrity hash. It goes into a folder of the user, not
// the data folder: a program, the same for every account and every data folder of this user.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { finished } from 'node:stream/promises';
import { t } from './i18n.ts';
import { removeTree } from './remove-tree.ts';

export type FetchedEngine = 'codex' | 'copilot' | 'opencode';
/** A package as the lockfile pins it. */
export interface Pinned { name: string; version: string; url: string; integrity: string }

const REGISTRY = 'https://registry.npmjs.org/';
const LOCKFILE = path.resolve(import.meta.dirname, '..', '..', 'package-lock.json');
/** A work folder this old was left by a fetch that was cut off (the app closed, the setup step given up). */
const STALE_MS = 60 * 60_000;

/**
 * Whether this is a Linux with musl (Alpine). The report is asked for on Linux only and without the network: with it,
 * Node looks up the host name of every open connection and blocks the process for that (about 35 seconds on a Mac).
 */
function isMusl(): boolean {
    if (process.platform !== 'linux') return false;
    const report = process.report as typeof process.report & { excludeNetwork?: boolean };
    const before = report.excludeNetwork;
    report.excludeNetwork = true;
    try {
        return !(report.getReport() as unknown as { header: { glibcVersionRuntime?: string } }).header.glibcVersionRuntime;
    } finally {
        report.excludeNetwork = before;
    }
}

/** The platform package that holds the engine's binary on this system. */
export function enginePackage(engine: FetchedEngine): string {
    if (engine === 'codex') return `@openai/codex-${process.platform}-${process.arch}`;
    const musl = isMusl();
    // the plain build, as the installer carried it before (not the baseline one for CPUs without AVX2)
    if (engine === 'opencode') return `opencode-${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}${musl ? '-musl' : ''}`;
    return `@github/copilot-${process.platform}${musl ? 'musl' : ''}-${process.arch}`;
}

export function enginesDir(): string {
    return process.platform === 'win32'
        ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'OpenFolk', 'engines')
        : path.join(os.homedir(), '.local', 'share', 'openfolk', 'engines');
}

let lock: Record<string, { version?: string; resolved?: string; integrity?: string }> | undefined;

/** Version, address and hash of a package from the lockfile; null when it does not pin it or not from the npm registry. */
export function pinned(name: string): Pinned | null {
    if (!lock) {
        try {
            lock = (JSON.parse(fs.readFileSync(LOCKFILE, 'utf8')) as { packages?: typeof lock }).packages ?? {};
        } catch {
            lock = {};
        }
    }
    const e = lock[`node_modules/${name}`];
    if (!e?.version || !e.resolved?.startsWith(REGISTRY) || !e.integrity?.startsWith('sha512-')) return null;
    return { name, version: e.version, url: e.resolved, integrity: e.integrity };
}

/** Whether the engine can be fetched on this system. */
export function fetchable(engine: FetchedEngine): boolean {
    return pinned(enginePackage(engine)) !== null;
}

const folderOf = (name: string) => name.replace('/', '+');

/**
 * The folder of a fetched package: the pinned version, else the one fetched before (it runs until the pinned one is
 * there, refreshFetchedEngines); null = never fetched.
 */
export function fetchedPackage(name: string, dir = enginesDir(), version = pinned(name)?.version): string | null {
    const base = path.join(dir, folderOf(name));
    let versions: string[];
    try {
        versions = fs.readdirSync(base).filter((v) => !v.startsWith('.'));
    } catch {
        return null;
    }
    const v = version && versions.includes(version) ? version : versions.sort().at(-1);
    return v ? path.join(base, v) : null;
}

function unpack(archive: string, into: string): Promise<void> {
    // Windows' bsdtar, fixed from System32: a GNU tar from Git Bash would take "C:" for a host name
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    // an npm archive holds everything under "package/"
    return new Promise((ok, fail) => execFile(tar, ['-xf', archive, '-C', into, '--strip-components=1'], { windowsHide: true },
        (e, _out, err) => (e ? fail(new Error(err.trim().split(/\r?\n/).pop() || e.message)) : ok())));
}

/**
 * Downloads a package, checks it against its hash and unpacks it to `<dir>/<name>/<version>`, where it appears only
 * complete; other versions of it are removed. `onProgress` gets the percent downloaded, in steps of ten.
 */
export async function fetchPackage(p: Pinned, dir = enginesDir(), onProgress: (percent: number) => void = () => undefined): Promise<string> {
    const base = path.join(dir, folderOf(p.name));
    const target = path.join(base, p.version);
    if (fs.existsSync(target)) return target;
    fs.mkdirSync(base, { recursive: true });
    for (const name of fs.readdirSync(base)) {
        const old = path.join(base, name);
        if (!name.startsWith('.tmp-') || Date.now() - fs.statSync(old).mtimeMs < STALE_MS) continue;
        try { removeTree(old); } catch { /* next time */ }
    }
    const work = fs.mkdtempSync(path.join(base, '.tmp-'));
    try {
        const response = await fetch(p.url);
        if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
        const total = Number(response.headers.get('content-length')) || 0;
        const archive = path.join(work, 'package.tgz');
        const file = fs.createWriteStream(archive);
        const hash = createHash('sha512');
        let got = 0;
        let said = 0;
        onProgress(0);
        for await (const chunk of response.body) {
            hash.update(chunk);
            if (!file.write(chunk)) await new Promise<void>((r) => file.once('drain', r));
            got += chunk.length;
            const percent = total ? Math.floor(got / total * 100) : 0;
            if (percent >= said + 10) {
                said = percent - percent % 10;
                onProgress(said);
            }
        }
        file.end();
        await finished(file);
        if (`sha512-${hash.digest('base64')}` !== p.integrity) throw new Error(t('engine.fetchIntegrity'));
        const content = path.join(work, 'content');
        fs.mkdirSync(content);
        await unpack(archive, content);
        // another process of this user (the app's setup step next to the backend) may have been faster
        if (!fs.existsSync(target)) fs.renameSync(content, target);
    } finally {
        try { removeTree(work, 2); } catch { /* removed as stale by a later fetch */ }
    }
    for (const name of fs.readdirSync(base)) {
        if (name === p.version || name.startsWith('.')) continue;
        // a version still running keeps its files on Windows; it goes with the next fetch
        try { removeTree(path.join(base, name)); } catch { /* still in use */ }
    }
    return target;
}

const fetching = new Map<string, Promise<string>>();
const listeners = new Set<() => void>();

/** Whether the engine is being downloaded right now. */
export function fetchingNow(engine: FetchedEngine): boolean {
    return fetching.has(enginePackage(engine));
}

/** Calls `fn` whenever a download ended, fetched or failed; returns the way to stop that. */
export function onEngineFetched(fn: () => void): () => void {
    listeners.add(fn);
    return () => void listeners.delete(fn);
}

/** Fetches the engine in its pinned version; a second call while one runs waits for the same download. */
export function fetchEngine(engine: FetchedEngine, onProgress: (percent: number) => void = () => undefined): Promise<void> {
    const p = pinned(enginePackage(engine));
    if (!p) return Promise.reject(new Error(t('engine.fetchUnknown', { platform: `${process.platform}-${process.arch}` })));
    let run = fetching.get(p.name);
    if (!run) {
        run = fetchPackage(p, enginesDir(), onProgress).finally(() => {
            fetching.delete(p.name);
            for (const fn of listeners) fn();
        });
        fetching.set(p.name, run);
    }
    return run.then(() => undefined, (e: Error) => { throw new Error(t('engine.fetchFailed', { error: e.message })); });
}

/**
 * After an update of OpenFolk the lockfile pins a newer version than the one fetched: fetches it in the background,
 * for each engine whose binary in use (`binaries`) is a fetched one. Until then the older one runs.
 */
export function refreshFetchedEngines(binaries: Record<FetchedEngine, () => string>): void {
    for (const engine of Object.keys(binaries) as FetchedEngine[]) {
        const p = pinned(enginePackage(engine));
        let binary: string;
        try {
            binary = binaries[engine]();
        } catch {
            continue;
        }
        if (!p || !binary.startsWith(enginesDir() + path.sep) || binary.startsWith(path.join(enginesDir(), folderOf(p.name), p.version) + path.sep)) continue;
        fetchEngine(engine).then(
            () => console.log(`${engine}: ${p.version} fetched, in use from the next session on`),
            (e: Error) => console.log(`${engine}: ${e.message}`),
        );
    }
}
