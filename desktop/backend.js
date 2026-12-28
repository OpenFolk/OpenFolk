// The backend inside the desktop app ("on this computer"): the same local/ that `npm start` runs, started with
// Electron's own Node (ELECTRON_RUN_AS_NODE), with its data and its .env in the app's profile. Without RELAY_URL there
// the relay is embedded on 127.0.0.1; with it (joined by invitation, or a relay claimed from the app) the backend talks
// to that relay and the window loads the web app from there. The app restarts the backend when it ends (a restart
// request from a bot, a crash) and stops it gently on quit.
'use strict';

const { app } = require('electron');
const { runningBackend } = require('./task.js');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

/** local/, relay/, shared/, webapp/ and their node_modules: bundled in the installed app, the repository in development. */
const root = () => (app.isPackaged ? path.join(process.resourcesPath, 'openfolk') : path.resolve(__dirname, '..'));
const dataDir = () => path.join(app.getPath('userData'), 'data');
const envFile = () => path.join(app.getPath('userData'), '.env');
const LOG_MAX = 10 * 1024 * 1024;

/** The profile's .env as KEY=value pairs; the backend reads the same file (OPENFOLK_ENV_FILE). */
function profileEnv() {
    const values = {};
    let text = '';
    try { text = fs.readFileSync(envFile(), 'utf8'); } catch { return values; }
    for (const line of text.split(/\r?\n/)) {
        const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
        if (m) values[m[1]] = m[2].replace(/^(['"`])(.*)\1$/, '$2');
    }
    return values;
}

/**
 * The value as dotenv reads it back unchanged. It cuts an unquoted value at any "#", drops outer spaces and turns "\n"
 * into a line break inside double quotes, which would ruin C:\Team #1\new; inside single quotes it changes nothing
 * (backticks when the value has a single quote itself).
 */
function envValue(value) {
    if (!/#|^\s|\s$|^['"`]|['"`]$/.test(value)) return value;
    if (!value.includes("'")) return `'${value}'`;
    if (!value.includes('`')) return `\`${value}\``;
    throw new Error(`A value with both ' and \` cannot be stored in a .env: ${value}`);
}

/**
 * Writes KEY=value into the profile's .env (replaces the line, appends otherwise, like local/tools/env.mjs); an empty
 * value removes the line, so the backend's default applies again.
 */
function setProfileEnv(key, value) {
    let text = '';
    try { text = fs.readFileSync(envFile(), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const line = new RegExp('^' + key + '=.*$', 'm');
    const shown = envValue(value);
    if (!value) text = text.replace(new RegExp('^' + key + '=.*(\r?\n|$)', 'm'), '');
    else if (line.test(text)) text = text.replace(line, () => key + '=' + shown);
    else text += (text && !text.endsWith('\n') ? '\n' : '') + key + '=' + shown + '\n';
    fs.mkdirSync(path.dirname(envFile()), { recursive: true });
    fs.writeFileSync(envFile(), text);
}

/**
 * The names this computer may have at a relay, normalized as local/src/machine-name.ts does: the one of the app's own
 * backend (its .env, otherwise the name it keeps in its data folder, local/src/config.ts PINNED_NAME_FILE), the one of
 * a backend started outside the app (MACHINE_NAME in the user's environment, e.g. the scheduled task of a working copy)
 * and the host name. The web app takes the first one its relay knows.
 */
function machineNames() {
    const v = profileEnv();
    let pinned = '';
    try {
        pinned = String(JSON.parse(fs.readFileSync(path.join(dataDir(), 'machine-name.json'), 'utf8')).name || '');
    } catch {
        // no name kept yet
    }
    const raw = [v.MACHINE_NAME, v.RECHNER, pinned, process.env.MACHINE_NAME, process.env.RECHNER, process.env.COMPUTERNAME, os.hostname()];
    const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 32).replace(/-+$/, '');
    return [...new Set(raw.filter((s) => s && String(s).trim()).map(norm).filter(Boolean))];
}

/**
 * Whether a backend not started by this app runs on this computer already (Windows): the scheduled task of a working
 * copy ("openfolk local", local/tools/install-task.ps1) running, or a node process of local/src/index.ts other than the
 * app's own backend. Setting this computer up as well would put a second backend under the same name at the relay;
 * the setup page then offers the window alone. False when unsure (other systems, PowerShell failing).
 * @returns {Promise<boolean>}
 */
function otherBackendHere() {
    if (process.platform !== 'win32') return Promise.resolve(false);
    const own = runningBackend(dataDir());
    const script = [
        "$t = Get-ScheduledTask -TaskName 'openfolk local' -ErrorAction SilentlyContinue",
        "if ($t -and $t.State -eq 'Running') { 'task'; exit }",
        // PowerShell's -match: a regex; [\/] takes either slash, \. a dot
        String.raw`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'local[\/]src[\/]index\.ts' } | ForEach-Object { $_.ProcessId }`,
    ].join('; ');
    return new Promise((resolve) => {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 10_000, windowsHide: true }, (err, out) => {
            if (err) return resolve(false);
            const lines = String(out).split('\n').map((l) => l.trim()).filter(Boolean);
            resolve(lines.includes('task') || lines.some((l) => /^\d+$/.test(l) && Number(l) !== own));
        });
    });
}

/** The folders of ALLOWED_ROOTS in the profile's .env (";" between them); empty when the backend's default applies. */
const profileRoots = () => (profileEnv().ALLOWED_ROOTS || '').split(';').map((p) => p.trim()).filter(Boolean);

/** The relay of RELAY_URL in the profile's .env as an http(s) address ending with "/"; '' for the embedded one. */
function remoteUrl() {
    const raw = (profileEnv().RELAY_URL || '').trim();
    if (!raw) return '';
    try {
        const u = new URL(raw);
        u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
        return `${u.origin}/`;
    } catch { return ''; }
}

/**
 * Joins this computer to a relay with the invitation from "Add machine" (local/tools/join.mjs into the profile's .env
 * and data folder). Resolves with {ok, machine} or {ok: false, error, message}.
 */
function joinServer(link) {
    return new Promise((resolve) => {
        const child = spawn(process.execPath, [path.join(root(), 'local', 'tools', 'join.mjs'), String(link || '')], {
            cwd: root(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
            env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', OPENFOLK_ENV_FILE: envFile(), DATA_DIR: dataDir(), OPENFOLK_JSON: '1' },
        });
        let out = '';
        child.stdout.on('data', (c) => { out += c; });
        child.stderr.on('data', (c) => { out += c; });
        child.on('error', (e) => resolve({ ok: false, error: 'start', message: e.message }));
        child.on('close', () => {
            const line = out.split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{'));
            try { resolve(JSON.parse(line)); } catch { resolve({ ok: false, error: 'start', message: out.trim().split(/\r?\n/).pop() || 'no answer' }); }
        });
    });
}

/**
 * The third setup step for the backend on this computer (local/tools/ai-setup.mjs): `status`, `claude` (the sign-in
 * with the subscription, in the browser), `key` (the API key, given as `input` on stdin) or `on <engine>`. Every
 * line of JSON goes to `onLine`; `done` resolves with the last one. `stop` ends a sign-in still running together with
 * the CLI it started (on Windows the whole process tree: the CLI would outlive the tool otherwise).
 */
function aiSetup(command, { input = '', onLine = () => undefined } = {}) {
    const child = spawn(process.execPath, [path.join(root(), 'local', 'tools', 'ai-setup.mjs'), ...command.split(' ')], {
        cwd: root(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', OPENFOLK_ENV_FILE: envFile(), DATA_DIR: dataDir() },
    });
    let last = null;
    let rest = '';
    let err = '';
    child.stdout.on('data', (c) => {
        const lines = (rest + c).split(/\r?\n/);
        rest = lines.pop() ?? '';
        for (const l of lines) {
            try { last = JSON.parse(l); onLine(last); } catch { /* not ours */ }
        }
    });
    child.stderr.on('data', (c) => { err = (err + c).slice(-2000); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
    const done = new Promise((resolve) => {
        child.on('error', (e) => resolve({ ok: false, state: 'failed', message: e.message }));
        child.on('close', () => resolve(last ?? { ok: false, state: 'failed', message: err.trim().split(/\r?\n/).pop() || 'no answer' }));
    });
    const stop = () => {
        if (child.exitCode !== null) return;
        if (process.platform === 'win32' && child.pid) execFile('taskkill.exe', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true }, () => undefined);
        else child.kill();
    };
    return { child, done, stop };
}

/** Folders skipped looking for repos: dependencies and build output, never a project of its own. */
const SKIP_REPOS = new Set(['node_modules', 'vendor', 'dist', 'build', 'target', 'venv', '__pycache__']);
/** The step 4 of the setup page lists at most this many. */
const MAX_REPOS = 100;

/**
 * The Git repos in `folders` (step 4 of the setup page): a folder that is one itself, and its subfolders down to two
 * levels that are one, without hidden folders and dependencies; sorted by name. `{ folder, name, outer? }` each,
 * `outer` for a chosen folder that is a repo and holds repos as well.
 */
function findRepos(folders) {
    const found = [];
    const seen = new Set();
    const add = (p) => {
        const key = process.platform === 'linux' ? p : p.toLowerCase();
        if (seen.has(key) || found.length >= MAX_REPOS) return;
        seen.add(key);
        found.push({ folder: p, name: path.basename(p) });
    };
    const walk = (dir, depth) => {
        let entries = [];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const e of entries) {
            if (found.length >= MAX_REPOS) return;
            if (!e.isDirectory() || e.name.startsWith('.') || SKIP_REPOS.has(e.name)) continue;
            const p = path.join(dir, e.name);
            if (fs.existsSync(path.join(p, '.git'))) add(p);
            else if (depth < 2) walk(p, depth + 1);
        }
    };
    for (const f of folders) {
        if (typeof f !== 'string' || !path.isAbsolute(f)) continue;
        const own = fs.existsSync(path.join(f, '.git'));
        const before = found.length;
        // The chosen folder may be a repo and hold repos too (C:/www with its projects, 2026-12-08): both are looked for
        walk(path.resolve(f), 1);
        // … and itself comes first, unticked when it holds repos of its own (a bot for the whole folder is rarely meant)
        if (own) {
            const outer = { folder: path.resolve(f), name: path.basename(path.resolve(f)), outer: found.length > before };
            const key = process.platform === 'linux' ? outer.folder : outer.folder.toLowerCase();
            if (!seen.has(key)) { seen.add(key); found.splice(before, 0, outer); }
        }
    }
    return found.sort((a, b) => Number(Boolean(b.outer)) - Number(Boolean(a.outer)) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
}

/** A free port on 127.0.0.1. Chosen once and kept: the web app's sign-in belongs to its origin. */
function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer();
        s.unref();
        s.on('error', reject);
        s.listen(0, '127.0.0.1', () => {
            const { port } = s.address();
            s.close(() => resolve(port));
        });
    });
}

class Backend {
    constructor(port) {
        this.port = port;
        this.child = null;
        this.stopping = false;
        this.starts = [];
        /** Why the backend does not run, for the setup page; '' while it runs. */
        this.failure = '';
        this.exited = null;
        /** The scheduled task runs the backend ("Run without signing in", task.js): never start one of our own. */
        this.useTask = false;
    }

    /** Where the web app comes from: the relay of RELAY_URL, or the embedded one. Read anew, a claim changes it. */
    get url() {
        return remoteUrl() || `http://127.0.0.1:${this.port}/`;
    }

    get log() {
        return path.join(dataDir(), 'local.log');
    }

    start() {
        if (this.useTask) return;
        const data = dataDir();
        fs.mkdirSync(data, { recursive: true });
        try {
            if (fs.statSync(this.log).size > LOG_MAX) fs.renameSync(this.log, `${this.log}.1`);
        } catch { /* no log yet */ }
        const log = fs.openSync(this.log, 'a');
        fs.writeSync(log, `\n${new Date().toISOString()} Start backend (desktop app ${app.getVersion()})\n`);
        // Settings in the profile's .env (OPENFOLK_ENV_FILE), never a checkout's: RELAY_URL there decides the relay, not
        // one from the user's environment
        const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', OPENFOLK_ENV_FILE: envFile(), DATA_DIR: data, RELAY_PORT: String(this.port), RELAY_LISTEN: '', OPEN_BROWSER: '0', OPENFOLK_LANGUAGE: app.getLocale() };
        delete env.RELAY_URL;
        this.child = spawn(process.execPath, [path.join(root(), 'local', 'src', 'index.ts')], {
            cwd: root(),
            windowsHide: true,
            stdio: ['ignore', log, log],
            env,
        });
        fs.closeSync(log);
        this.failure = '';
        this.starts = [...this.starts.filter((t) => Date.now() - t < 60_000), Date.now()];
        const child = this.child;
        this.exited = new Promise((resolve) => child.once('exit', resolve));
        child.once('exit', (code) => {
            this.child = null;
            if (this.stopping) return;
            // Five starts in a minute: something is broken, the setup page shows the log instead of a loop
            if (this.starts.length >= 5) {
                this.failure = `exit code ${code}`;
                return;
            }
            setTimeout(() => this.start(), code === 0 ? 500 : 3000);
        });
    }

    /**
     * Resolves once the backend started by this app has passed its first start, where a new data folder gets its
     * machine settings (local/src/index.ts writes backend.pid after that); false after `ms`.
     */
    async settled(ms = 40_000) {
        for (const until = Date.now() + ms; Date.now() < until && !this.failure; ) {
            const pid = this.child && this.child.pid;
            if (this.useTask && runningBackend(dataDir())) return true;
            try { if (pid && fs.readFileSync(path.join(dataDir(), 'backend.pid'), 'utf8').trim() === String(pid)) return true; } catch { /* not yet */ }
            await new Promise((r) => setTimeout(r, 300));
        }
        return false;
    }

    /** Resolves once the relay answers (the embedded one, or the one of RELAY_URL); false after `ms` or when the backend gave up. */
    async ready(ms = 60_000) {
        // The task's backend starts 30 s after boot and again 30 s after it ended: wait for its PID first
        if (this.useTask) {
            const until = Date.now() + 90_000;
            while (!runningBackend(dataDir()) && Date.now() < until) await new Promise((r) => setTimeout(r, 1000));
            if (!runningBackend(dataDir())) {
                this.failure = 'the scheduled task does not run the backend';
                return false;
            }
        }
        for (const until = Date.now() + ms; Date.now() < until && !this.failure; ) {
            try {
                const r = await fetch(`${this.url}health`, { signal: AbortSignal.timeout(2000) });
                if (r.ok) return true;
            } catch { /* not up yet */ }
            await new Promise((r) => setTimeout(r, 300));
        }
        return false;
    }

    /**
     * A pairing link for this window: one-time sign-in from the relay plus the end-to-end key (local/src/pairing.ts).
     * Token and key as the backend uses them: from the profile's .env (joined machines), else generated in its data.
     */
    async pairingUrl() {
        const read = (name) => { try { return fs.readFileSync(path.join(dataDir(), name), 'utf8').trim(); } catch { return ''; } };
        const env = profileEnv();
        const token = env.AGENT_TOKEN || read('agent-token');
        // E2E_KEY=off from before is ignored like in the backend (local/src/e2e.ts): the key of this machine
        const own = (env.E2E_KEY || '').trim().toLowerCase() === 'off' ? '' : (env.E2E_KEY || '').trim();
        const key = (own || read('e2e-key')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const base = this.url;
        const r = await fetch(`${base}pair`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
        if (!r.ok) throw new Error(`relay answered ${r.status}`);
        const { token: pair } = await r.json();
        return `${base}#pair=${pair}${key ? `&e2e=${key}` : ''}`;
    }

    /**
     * Asks the backend to end once no bot is working (local/src/restart.ts, the same request as `npm run restart`);
     * resolves when it has ended.
     */
    stop() {
        this.stopping = true;
        if (!this.child) return Promise.resolve();
        fs.writeFileSync(path.join(dataDir(), 'restart.request'), JSON.stringify({ reason: 'desktop app quits', since: new Date().toISOString() }));
        return this.exited;
    }

    /**
     * Asks the backend to end once no bot is working (like stop()) but lets the app start it again, so it reads the
     * profile's .env anew. Resolves 'restarted' when it ended within `ms`, otherwise 'waiting': a bot is still working
     * (or the scheduled task runs the backend) and the restart follows by itself as soon as nothing works.
     */
    restartWhenIdle(ms = 12_000, reason = 'desktop app: allowed folders changed') {
        if (!this.child && !this.useTask) {
            this.start();
            return Promise.resolve('restarted');
        }
        fs.writeFileSync(path.join(dataDir(), 'restart.request'), JSON.stringify({ reason, since: new Date().toISOString() }));
        if (this.useTask || !this.exited) return Promise.resolve('waiting');
        return Promise.race([this.exited.then(() => 'restarted'), new Promise((resolve) => setTimeout(() => resolve('waiting'), ms))]);
    }

    /**
     * Takes back stop() while the backend still waits for its bots: without the request it keeps running
     * (restart.ts checks for the file every two seconds); should it end anyway, `stopping` lets the app start it again.
     */
    cancelStop() {
        this.stopping = false;
        try {
            fs.rmSync(path.join(dataDir(), 'restart.request'), { force: true });
        } catch {
            // ends then, and is started again
        }
    }

    /** Ends the backend and the sessions it started at once. */
    kill() {
        this.stopping = true;
        const child = this.child;
        if (!child) return Promise.resolve();
        if (process.platform === 'win32') execFile('taskkill.exe', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true }, () => undefined);
        else child.kill('SIGTERM');
        return this.exited;
    }
}

/**
 * Quitting the app ends the backend first. The backend waits until no bot is working; when that takes longer than a
 * moment, `ask` answers 'wait' (the app quits by itself afterwards), 'now' (quit at once) or 'cancel' (called off:
 * the backend keeps running and `cancelled` is called; `ask` offers it only while there is something to take back).
 */
function guardQuit(getBackend, ask, cancelled = () => undefined) {
    let done = false;
    let pending = false;
    /** A quit that was called off must not be finished by the backend ending later. */
    let attempt = 0;
    app.on('before-quit', (e) => {
        const backend = getBackend();
        if (done || !backend?.child) return;
        e.preventDefault();
        if (pending) return;
        pending = true;
        const mine = ++attempt;
        const quit = () => {
            if (mine !== attempt) return;
            done = true;
            app.quit();
        };
        backend.stop().then(quit);
        // An idle backend needs up to about eight seconds (restart.ts checks every 2 s, then waits for five quiet ones)
        // plus closing down; asking earlier showed "bots still working" on a slower machine where none was
        setTimeout(async () => {
            if (done || mine !== attempt) return;
            const answer = await ask();
            if (done || mine !== attempt) return;
            if (answer === 'now') backend.kill().then(quit);
            else if (answer === 'cancel') {
                attempt++;
                pending = false;
                backend.cancelStop();
                cancelled();
            }
        }, 12_000);
    });
}

module.exports = { Backend, aiSetup, findRepos, freePort, guardQuit, dataDir, joinServer, machineNames, otherBackendHere, profileRoots, remoteUrl, root, setProfileEnv };
