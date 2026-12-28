// After a pull brought new backend code, the backend restarts by itself (wish of the user, 2026-12-28): machines that
// pull on a schedule ran old code until somebody pressed "Restart". Only for commits that came from the git server; code
// being edited or committed on this machine never restarts it. Gentle like the button, and never forced: it waits until
// no bot is working, however long that takes.

import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.ts';
import { t } from './i18n.ts';
import { changedSince, REPO, requested, requestRestart } from './restart.ts';

const CHECK_MS = 60_000;
/** Written by the loops that start the backend again (install-task.ps1, the desktop app's task), next to the log's data. */
const LOG = path.join(REPO, 'local', 'data', 'local.log');
/** The loop writes its line right before it starts node; a slow computer takes a while. */
const LOOP_START_MS = 2 * 60_000;
const TAIL_BYTES = 256 * 1024;

/**
 * Whether something starts this process again when it ends: the loop of the Windows task or a systemd service. A backend
 * started by hand in a terminal would just be gone.
 */
export function startedAgain(started: number, log = LOG, env = process.env, pid = process.pid): boolean {
    if (Number(env.SYSTEMD_EXEC_PID) === pid) return true;
    try {
        const size = fs.statSync(log).size;
        const fd = fs.openSync(log, 'r');
        try {
            const buf = Buffer.alloc(Math.min(size, TAIL_BYTES));
            fs.readSync(fd, buf, 0, buf.length, size - buf.length);
            const last = [...buf.toString('utf8').matchAll(/^\uFEFF?(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) {2}Start backend /gm)].at(-1);
            const at = last ? Date.parse(`${last[1]}T${last[2]}`) : NaN;
            // whole seconds in the log
            return started - at >= -1000 && started - at < LOOP_START_MS;
        } finally {
            fs.closeSync(fd);
        }
    } catch {
        return false;
    }
}

type Lock = Record<string, { version?: string; link?: boolean; dev?: boolean; optional?: boolean; devOptional?: boolean; peer?: boolean }>;

/** Packages the pulled code needs in another version than installed: a restart would end in a backend that does not start. */
export function missingPackages(root = REPO): string[] {
    const read = (file: string): Lock | null => {
        try {
            return (JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) as { packages?: Lock }).packages ?? {};
        } catch {
            return null;
        }
    };
    const wanted = read('package-lock.json');
    if (!wanted) return [];
    const installed = read('node_modules/.package-lock.json') ?? {};
    return Object.entries(wanted).filter(([name, p]) => name.includes('node_modules/') && !p.link && !p.dev && !p.optional && !p.devOptional && !p.peer
        && installed[name]?.version !== p.version).map(([name]) => name.slice(name.lastIndexOf('node_modules/') + 'node_modules/'.length));
}

/**
 * The backend files a pull since `started` (ms) brought, relative to the repo; [] when there was none, or while one of
 * them is being edited here. A merge of a branch of this machine is no pull: the commit has to be on the server.
 */
export async function pulledSince(started: number, root = REPO): Promise<string[]> {
    const changed = changedSince(started, root);
    if (!changed.length) return [];
    // newest first: "<commit>\tHEAD@{<unix time>}\t<what>"
    const log = (await git(root, ['reflog', 'show', 'HEAD', '--date=unix', '--format=%H%x09%gd%x09%gs', '-n', '100'])).trim().split('\n').map((l) => l.split('\t'));
    const files = new Set<string>();
    for (const [i, [commit, when, what = '']] of log.entries()) {
        const at = Number(/@\{(\d+)\}/.exec(when ?? '')?.[1] ?? 0) * 1000;
        // whole seconds in the reflog
        if (at < started - 1000) break;
        const before = log[i + 1]?.[0];
        if (!before || !/^(pull|merge)\b/.test(what)) continue;
        const onServer = await git(root, ['merge-base', '--is-ancestor', commit, '@{u}']).then(() => true, () => false);
        if (!onServer) continue;
        for (const f of (await git(root, ['diff', '--name-only', '--no-renames', before, commit])).split('\n')) if (changed.includes(f)) files.add(f);
    }
    if (!files.size) return [];
    // half-finished work of a bot in the same files: only with it done, or by hand
    const open = (await git(root, ['status', '--porcelain', '--', ...changed])).trim();
    return open ? [] : [...files].sort();
}

/** Looks every minute whether a pull brought backend code, and then asks for the restart (restart.ts watchRestart). */
export function watchPull(started = Date.now() - process.uptime() * 1000): NodeJS.Timeout | null {
    if (!fs.existsSync(path.join(REPO, '.git')) || !startedAgain(started)) return null;
    let running = false;
    let told = '';
    const timer = setInterval(() => {
        if (running || requested()) return;
        running = true;
        pulledSince(started).then((files) => {
            if (!files.length || requested()) return;
            const missing = missingPackages();
            if (missing.length) {
                const names = missing.slice(0, 5).join(', ');
                if (told !== names) console.log(`restart: a pull brought new code that needs other packages (${names}); run "npm install" and "npm run restart"`);
                told = names;
                return;
            }
            console.log(`restart: a pull brought new code (${files.slice(0, 5).join(', ')}${files.length > 5 ? ', …' : ''})`);
            requestRestart(t('restart.afterPull'), false, true);
        }).catch((e: Error) => { if (told !== e.message) console.log(`restart: could not look for a pull: ${told = e.message}`); }).finally(() => { running = false; });
    }, CHECK_MS);
    return timer;
}
