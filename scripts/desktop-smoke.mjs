// The desktop app end to end, from source (desktop/) or as a built app, each run with a profile of its own:
// 1. "On this computer": the app starts its backend with the embedded relay, signs its window (the app's own copy of
//    the web app, openfolk://app) in with a pairing link, and the web app shows the connected machine. Then the first
//    steps move it to a relay on a server (claimed with the setup code from that relay's log): the window follows,
//    signed in there, and the backend connects there.
// 2. "Connect this computer to my server": the link from "Add machine" on the setup page joins the computer to a relay;
//    the backend runs in the app and the window is pointed at that relay.
// 2b. A setup link handed over by the system (openfolk://setup?link=…, as a second start): asked once, the computer
//    joins bound to the account the link is for; "Disconnect from …" in the menu goes back to "on this computer".
// The relays are real relay processes on 127.0.0.1. The app is quit gently each time.
//   node scripts/desktop-smoke.mjs [--exe <packaged app>]   (--exe: the built app, e.g. win-unpacked/OpenFolk.exe)
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const args = process.argv.slice(2);
const exeAt = args.indexOf('--exe');
const packaged = exeAt >= 0 ? path.resolve(args[exeAt + 1]) : '';
const repo = path.resolve(import.meta.dirname, '..');
const appDir = path.join(repo, 'desktop');

// A clean start like the CI's: run from a bot's command, the environment holds that machine's backend (its tokens,
// name, relay, voice and shutdown scripts) and its signed-in Claude and Codex. The app's backends would take them over:
// the machine's token is refused by the test relays, and a signed-in engine starts the first bot working, which holds
// up every quit. So none of it reaches the apps, and the engines look at empty configs.
for (const name of ['AGENT_TOKEN', 'CLIENT_TOKEN', 'MACHINE_NAME', 'RELAY_URL', 'RELAY_PORT', 'E2E_KEY', 'TOTP_SECRET',
    'WHISPER_PYTHON', 'AUTOLOGON_SCRIPT', 'SHUTDOWN_SCRIPT', 'OPENFOLK_ENV_FILE', 'DATA_DIR', 'ANTHROPIC_API_KEY',
    'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'ELECTRON_RUN_AS_NODE']) delete process.env[name];
for (const name of Object.keys(process.env)) if (/^CLAUDE_?CODE|^CLAUDE_AGENT_SDK/.test(name)) delete process.env[name];
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-smoke-claude-'));
process.env.CODEX_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-smoke-codex-'));

let failures = 0;
const check = (name, ok, info) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
const until = async (f, ms = 60_000) => {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if (await f()) return true;
    return false;
};

/** A relay process on a free port; `env` gives it tokens or a setup code. */
async function startRelay(env) {
    const port = 20000 + Math.floor(Math.random() * 20000);
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-smoke-relay-'));
    const blank = { USER_PASSWORD: '', CLIENT_TOKEN: '', AGENT_TOKEN: '', RELAY_SETUP_CODE: '', TOTP_SECRET: '', WAKE_METHOD: 'none', WAKEUP_URL: '', WAKE_COMMAND: '', AGENT_ALLOWED_FROM: '' };
    const child = spawn(process.execPath, [path.join(repo, 'relay', 'src', 'server.ts')], {
        env: { ...process.env, ...blank, RELAY_PORT: String(port), RELAY_DATA: data, ...env }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { out += c; });
    await until(() => out.includes('Relay listening'), 20_000);
    return {
        origin: `http://127.0.0.1:${port}`, log: () => out,
        stop: () => { child.kill(); try { fs.rmSync(data, { recursive: true, force: true }); } catch { /* still held */ } },
    };
}

/** The app with a fresh profile holding `config`. */
async function launch(config) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-desktop-'));
    fs.writeFileSync(path.join(profile, 'config.json'), JSON.stringify(config));
    // Bots of the test work in the profile; without a choice the app would create its folder in the real user folder
    fs.writeFileSync(path.join(profile, '.env'), `ALLOWED_ROOTS=${profile}\n`);
    // Started from an editor the variable may be set, and Electron would run as plain Node. A tested build never
    // downloads a real update (desktop/updater.js).
    const env = { ...process.env, OPENFOLK_USER_DATA: profile, OPENFOLK_NO_UPDATE: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    const executablePath = packaged || (await import(`file://${path.join(appDir, 'node_modules', 'electron', 'index.js').replace(/\\/g, '/')}`)).default;
    const app = await electron.launch({ executablePath, args: packaged ? [] : [appDir], env });
    return { app, profile, config: () => readJson(path.join(profile, 'config.json')), env: () => { try { return fs.readFileSync(path.join(profile, '.env'), 'utf8'); } catch { return ''; } } };
}

/** `p`, or undefined once it fails or takes longer than `ms`. */
const within = (p, ms) => Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(() => r(undefined), ms))]);

/** Quits like the user: the app asks its backend to end and waits for it. */
async function quit(run) {
    const started = Date.now();
    // A backend slow to stop makes the app ask "wait or quit now" after 12 s; nobody answers a native dialog here, so
    // the question is answered with "wait", as a patient user would, and noted: the app must still quit by itself
    // An app without a backend of its own (the task's) is gone at once, and a question to an app just ending may never be
    // answered: the quit comes after this call has returned, and none of them waits without a limit
    await within(run.app.evaluate(({ app: a, dialog }) => {
        globalThis.smokeAsked = 0;
        dialog.showMessageBox = async () => { globalThis.smokeAsked = Date.now(); return { response: 0, checkboxChecked: false }; };
        setTimeout(() => a.quit(), 100);
    }), 10_000);
    await new Promise((r) => setTimeout(r, 15_000));
    const asked = await within(run.app.evaluate(() => globalThis.smokeAsked), 5_000);
    const closed = await Promise.race([run.app.close().then(() => true, () => true), new Promise((r) => setTimeout(() => r(false), 30_000))]);
    if (!closed) {
        check(`the app quits by itself (${asked ? `asked to wait after ${Math.round((asked - started) / 1000)} s, ` : ''}still open after ${Math.round((Date.now() - started) / 1000)} s; the backend's log follows)`, false);
        showLog(run);
        run.app.process().kill('SIGKILL');
    }
}

/**
 * The web app's status line says a machine is connected. Its state, not whether it is on screen: a window the app has
 * not shown yet (the task's start) lays the line out without a size, and Playwright counts that as not visible.
 */
const machineConnected = (win) => win.waitForSelector('#agent-status.online', { state: 'attached', timeout: 60_000 }).then(() => true, () => false);

/**
 * Step 1 of the setup page: OpenCode's free models instead of a sign-in to an AI provider (needs no backend yet); the
 * fork of step 2 shows after it. An engine connected before counts as done, then step 1 is over already. The app
 * downloads OpenCode first (80 MB, once per user of the machine).
 */
async function engineFree(win) {
    await win.waitForSelector('#ai-provider', { state: 'attached', timeout: 60_000 });
    try {
        await win.selectOption('#ai-provider', 'free', { timeout: 10_000 });
        await win.click('#ai-try', { timeout: 10_000 });
    } catch { /* an engine was ready */ }
    await win.waitForSelector('#fork-new', { timeout: 300_000 });
}

/** Step 3 of the setup page after a way in: "Set up this computer" with the folders as they are. */
async function setUpHere(win) {
    await win.click('#local', { timeout: 60_000 });
}

/** The window is the app's own page (openfolk://app), pointed at the relay `origin`; waits through a reload. */
const relayShown = (win, origin, ms = 90_000) => until(async () => {
    if (!win.url().startsWith('openfolk://app/')) return false;
    return win.evaluate(() => localStorage.getItem('openfolk-relay')).then((v) => v === origin, () => false);
}, ms);

function showLog(run) {
    try { console.log(fs.readFileSync(path.join(run.profile, 'data', 'local.log'), 'utf8').slice(-2500)); } catch { /* no log */ }
}

// ---- 1. On this computer, then moved to a relay on a server
{
    const run = await launch({ mode: 'local' });
    const server = await startRelay({ RELAY_SETUP_CODE: 'MNPQR-STUVW' });
    let port = 0;
    try {
        const win = await run.app.firstWindow();
        await win.waitForURL(/^openfolk:\/\/app\//, { timeout: 90_000 });
        await until(() => run.config().localPort, 30_000);
        port = run.config().localPort;
        check('a port of its own, kept in the profile', Number.isInteger(port) && port > 0, run.config());
        check('the window is the app\'s own page, pointed at the embedded relay', await relayShown(win, `http://127.0.0.1:${port}`), win.url());
        check('signed in without a password, the machine is connected', await machineConnected(win));
        check('the pairing link is gone from the address bar', !win.url().includes('e2e='), win.url());
        check('remembered as signed in at the embedded relay', run.config().paired === `http://127.0.0.1:${port}/`, run.config());
        const data = path.join(run.profile, 'data');
        check('backend data in the profile', ['agent-token', 'client-token', 'e2e-key'].every((f) => fs.existsSync(path.join(data, f))));
        check('backend log in the profile', fs.readFileSync(path.join(data, 'local.log'), 'utf8').includes('Start backend (desktop app'));

        // Move to the relay on a server from the settings (devices block)
        // A signed-in profile without a version seen counts as updated: the release notes open by themselves, over the
        // tab bar too; close them before and, should they come late, after opening Setup
        const closeNotes = async (wait) => {
            if (await win.waitForSelector('#settings-dialog', { state: 'visible', timeout: wait }).then(() => true, () => false)) await win.keyboard.press('Escape');
            return win.waitForSelector('#settings-dialog', { state: 'hidden', timeout: 10_000 }).then(() => true, () => false);
        };
        const closedBefore = await closeNotes(10_000);
        await win.click('.tab[data-tab="settings"]');
        check('the release notes, opened after the update, close', closedBefore && await closeNotes(2_000));
        // The form (address and setup code) opens in the settings dialog from its button
        await win.click('#relay-claim-open', { timeout: 30_000 });
        const form = '#relay-claim-form .relay-claim';
        await win.waitForSelector(form, { timeout: 30_000 });
        await win.fill(`${form} input[name="address"]`, server.origin);
        await win.fill(`${form} input[name="code"]`, 'MNPQR-STUVW');
        await win.click(`${form} button`);
        const moved = await relayShown(win, server.origin, 30_000);
        check('claimed from the app: the window follows to the relay on the server', moved, win.url());
        // The app's page is openfolk://app, the message names the relay's host, not the page's
        const host = new URL(server.origin).host;
        const said = moved && await win.waitForFunction((h) => /^(Moved to|Umgezogen auf) /.test(document.getElementById('toast')?.textContent || '')
            && document.getElementById('toast').textContent.includes(` ${h}.`), host, { timeout: 30_000 }).then(() => true, () => false);
        check('claimed: once signed in there it says "Moved to <relay>"', said, await win.textContent('#toast').catch(() => ''));
        check('there signed in again and the machine is connected', moved && await machineConnected(win));
        check('the backend connected to that relay', await until(() => / connected from /.test(server.log()), 20_000), server.log().slice(-800));
        check('RELAY_URL in the profile\'s .env', run.env().includes(`RELAY_URL=${server.origin.replace('http', 'ws')}/ws/agent`), run.env());
        check('remembered as signed in at that relay', run.config().paired === `${server.origin}/`, run.config());
        check('the embedded relay is closed', !(await fetch(`http://127.0.0.1:${port}/health`).then(() => true, () => false)));
    } catch (e) {
        check(`desktop app ran (${e.message})`, false);
        showLog(run);
    } finally {
        await quit(run);
        check('quitting the app ends its backend', / disconnected/.test(server.log().split('connected from').pop() ?? ''), server.log().slice(-400));
        server.stop();
        try { fs.rmSync(run.profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* a file still held */ }
    }
}

// ---- 1b. Updated from 0.1.x: the profile says "signed in", but the page's storage is empty (until 0.1.2 the page ran at
// the relay's address, since 0.2.0 at openfolk://app). The app pairs itself again instead of showing the sign-in page.
{
    const port = 20000 + Math.floor(Math.random() * 20000);
    const run = await launch({ mode: 'local', localPort: port, paired: `http://127.0.0.1:${port}/` });
    try {
        const win = await run.app.firstWindow();
        await win.waitForURL(/^openfolk:\/\/app\//, { timeout: 90_000 });
        check('after an update: the window is the own page of the app, at the embedded relay', await relayShown(win, `http://127.0.0.1:${port}`), win.url());
        check('after an update: signed in again by itself, no sign-in page, the machine is connected', await machineConnected(win) && !(await win.isVisible('#login')));
        check('after an update: still remembered as signed in there', run.config().paired === `http://127.0.0.1:${port}/`, run.config());
    } catch (e) {
        check(`desktop app ran after an update (${e.message})`, false);
        showLog(run);
    } finally {
        await quit(run);
        try { fs.rmSync(run.profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* a file still held */ }
    }
}

// ---- 1c. A relay before 0.2.0 refuses the app's own page (origin openfolk://app) with 403: the window shows the web app
// that relay serves, as up to 0.1.2, instead of a page that cannot connect. Stand-in: refuses every upgrade, serves a page.
{
    const old = http.createServer((req, res) => {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<!doctype html><title>old relay</title><p id="old">web app of the relay</p>');
    });
    old.on('upgrade', (req, socket) => {
        socket.write(req.headers.origin === 'openfolk://app' ? 'HTTP/1.1 403 Forbidden\r\n\r\n' : 'HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
    });
    await new Promise((r) => old.listen(0, '127.0.0.1', () => r(undefined)));
    const origin = `http://127.0.0.1:${old.address().port}`;
    const run = await launch({ mode: 'relay', url: `${origin}/` });
    try {
        const win = await run.app.firstWindow();
        const shown = await until(() => win.url().startsWith(origin), 30_000);
        check('a relay before 0.2.0: the window shows the web app it serves', shown && await win.isVisible('#old'), win.url());
    } catch (e) {
        check(`desktop app ran against an old relay (${e.message})`, false);
    } finally {
        await run.app.close().catch(() => undefined);
        old.close();
        try { fs.rmSync(run.profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* a file still held */ }
    }
}

// ---- 2. Connect this computer to my server, with the link from "Add machine"
{
    const AGENT_TOKEN = crypto.randomBytes(24).toString('hex');
    const server = await startRelay({ AGENT_TOKEN, USER_PASSWORD: crypto.randomBytes(24).toString('hex') });
    const run = await launch({});
    try {
        const invite = await fetch(`${server.origin}/machine-invite`, { method: 'POST', headers: { authorization: `Bearer ${AGENT_TOKEN}` } }).then((r) => r.json());
        const key = crypto.randomBytes(32).toString('base64url');
        const win = await run.app.firstWindow();
        // Step 1: an engine; step 2: "Bring OpenFolk to this computer" with the invitation link as the way
        await engineFree(win);
        await win.click('#fork-join');
        await win.waitForSelector('#method');
        await win.selectOption('#method', 'invite');
        await win.fill('#join', 'not a link');
        await win.click('#join-form button');
        check('setup page: a broken link is refused with a reason', (await win.waitForFunction(() => document.getElementById('join-error').textContent, null, { timeout: 15_000 }).then(() => true, () => false)));
        await win.fill('#join', `${server.origin}/#join=${invite.token}&e2e=${key}`);
        await win.click('#join-form button');
        await setUpHere(win);
        const loaded = await relayShown(win, server.origin);
        check('joined: the window is pointed at the relay on the server', loaded, win.url());
        check('signed in there, the machine of this computer is connected', loaded && await machineConnected(win));
        check('the profile\'s .env has the relay, a token of its own and the key', /RELAY_URL=ws:\/\/127\.0\.0\.1/.test(run.env()) && /AGENT_TOKEN=\S+/.test(run.env())
            && run.env().includes(`E2E_KEY=${key}`) && !run.env().includes(AGENT_TOKEN));
        check('mode "on this computer", signed in at that relay', run.config().mode === 'local' && run.config().paired === `${server.origin}/`, run.config());
    } catch (e) {
        check(`desktop app joined (${e.message})`, false);
        showLog(run);
    } finally {
        await quit(run);
        server.stop();
        try { fs.rmSync(run.profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* a file still held */ }
    }
}

// ---- 2b. A setup link from the browser, while the app runs: the system hands it over as a second start
{
    const AGENT_TOKEN = crypto.randomBytes(24).toString('hex');
    const USER_PASSWORD = crypto.randomBytes(24).toString('hex');
    const server = await startRelay({ AGENT_TOKEN, USER_PASSWORD });
    const run = await launch({});
    try {
        // The admin's side, as its browser and backend do it: an account, then the setup link for it
        const account = await new Promise((resolve, reject) => {
            const ws = new WebSocket(`${server.origin.replace('http', 'ws')}/ws/client`);
            ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token: USER_PASSWORD }));
            ws.onmessage = (m) => {
                const f = JSON.parse(String(m.data));
                if (f.type === 'auth' && f.ok) ws.send(JSON.stringify({ type: 'account_create', name: 'Kunde' }));
                if (f.type === 'account_created') {
                    resolve(f.account.id);
                    ws.close();
                }
            };
            ws.onerror = () => reject(new Error('relay socket'));
        });
        const invite = await fetch(`${server.origin}/setup-invite`, {
            method: 'POST', headers: { authorization: `Bearer ${AGENT_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ account, by: 'main' }),
        }).then((r) => r.json());
        const link = `${server.origin}/#setup=${invite.token}&e2e=${crypto.randomBytes(32).toString('base64url')}`;
        const win = await run.app.firstWindow();
        await win.waitForSelector('#ai-provider', { state: 'attached', timeout: 60_000 });
        // Native dialogs answered by the test: "Set up" and "Disconnect" are the first button each
        await run.app.evaluate(({ dialog }) => {
            globalThis.asked = [];
            dialog.showMessageBox = async (_w, o) => {
                globalThis.asked.push(o.message);
                return { response: 0 };
            };
        });
        await run.app.evaluate(({ app: a }, url) => a.emit('second-instance', {}, ['OpenFolk.exe', `openfolk://setup?link=${encodeURIComponent(url)}`], ''), link);
        const host = new URL(server.origin).host;
        check('setup link: asked once, naming the relay', await until(() => run.app.evaluate(() => globalThis.asked.length === 1), 15_000)
            && (await run.app.evaluate(() => globalThis.asked[0])).includes(host), await run.app.evaluate(() => globalThis.asked));
        const loaded = await relayShown(win, server.origin);
        check('setup link: the window is pointed at the relay', loaded, win.url());
        check('setup link: the machine joined bound to the account', await until(() => server.log().includes(`(bound to account ${account})`), 60_000), server.log().slice(-800));
        check('setup link: the binding is kept in the profile', await until(() => readJson(path.join(run.profile, 'data', 'binding.json')).account === account, 20_000));
        // Signed in as the account, which has no bots until its admin's setup arrives (no admin machine here): its list
        // holds the people it can write to
        const start = loaded && await win.waitForFunction(() => [...document.querySelectorAll('#chat-list li.person .name')].some((n) => n.firstChild?.textContent === 'Main'), null, { timeout: 60_000 })
            .then(() => true, () => false);
        check('setup link: signed in there as the account, its contacts to write to', start, await win.evaluate(() => document.body.innerText.slice(0, 400)).catch((e) => e.message));
        check('setup link: the link works once', (await fetch(`${server.origin}/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: invite.token, machine: 'x' }) })).status === 403);

        // The way back: "Disconnect from <relay>" in the app's menu
        const clicked = await run.app.evaluate(({ Menu }, h) => {
            const find = (items) => {
                for (const i of items) {
                    if (i.label && i.label.includes(h) && typeof i.click === 'function') return i;
                    const sub = i.submenu && find(i.submenu.items);
                    if (sub) return sub;
                }
                return null;
            };
            const item = find(Menu.getApplicationMenu()?.items ?? []);
            if (item) item.click();
            return Boolean(item);
        }, host);
        check('disconnect: the menu has the entry', clicked);
        check('disconnect: the profile\'s .env no longer points at the relay', await until(() => !/RELAY_URL=|AGENT_TOKEN=/.test(run.env()), 30_000), run.env());
        check('disconnect: the backend left that relay', await until(() => / disconnected/.test(server.log().split('connected from').pop() ?? ''), 30_000), server.log().slice(-400));
        // The window pairs with the embedded relay again right away (pairAgain), so `paired` is empty only for a moment
        const back = (c) => c.mode === 'local' && (!c.paired || !String(c.paired).startsWith(`${server.origin}/`));
        check('disconnect: back to "on this computer"', await until(() => back(run.config()), 30_000), run.config());
    } catch (e) {
        check(`desktop app took a setup link (${e.message})`, false);
        showLog(run);
    } finally {
        await quit(run);
        server.stop();
        try { fs.rmSync(run.profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* a file still held */ }
    }
}

// ---- 3. Run without signing in (Windows): the task's loop runs the app's backend; the app then starts none of its own
if (process.platform === 'win32') {
    const AGENT_TOKEN = crypto.randomBytes(24).toString('hex');
    const server = await startRelay({ AGENT_TOKEN, USER_PASSWORD: crypto.randomBytes(24).toString('hex') });
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-desktop-task-'));
    const lines = [`RELAY_URL=${server.origin.replace('http', 'ws')}/ws/agent`, `AGENT_TOKEN=${AGENT_TOKEN}`, `E2E_KEY=${crypto.randomBytes(32).toString('base64url')}`, 'MACHINE_NAME=task-smoke'];
    fs.writeFileSync(path.join(profile, '.env'), lines.map((l) => `${l}\n`).join(''));
    const exe = packaged || (await import(`file://${path.join(appDir, 'node_modules', 'electron', 'index.js').replace(/\\/g, '/')}`)).default;
    const root = packaged ? path.join(path.dirname(packaged), 'resources', 'openfolk') : repo;
    const script = packaged ? path.join(path.dirname(packaged), 'resources', 'task.ps1') : path.join(appDir, 'task.ps1');
    // As the task runs it (desktop/task.ps1 -Run), only started here by hand instead of by the task scheduler
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const loop = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Run', '-Exe', exe, '-Root', root, '-UserData', profile],
        { env, stdio: 'ignore', windowsHide: true });
    const log = () => { try { return fs.readFileSync(path.join(profile, 'data', 'local.log'), 'utf8'); } catch { return ''; } };
    let run = null;
    try {
        check('task loop: the backend starts and connects to the relay', await until(() => / task-smoke connected/.test(server.log()), 90_000), log().slice(-1500));
        check('task loop: its start in the log of the profile', log().includes('Start backend (task, without sign-in)'));
        // The app on the task's profile, with the task switched on
        const env2 = { ...process.env, OPENFOLK_USER_DATA: profile, OPENFOLK_NO_UPDATE: '1' };
        delete env2.ELECTRON_RUN_AS_NODE;
        fs.writeFileSync(path.join(profile, 'config.json'), JSON.stringify({ mode: 'local', task: true, localPort: 1 }));
        const app = await electron.launch({ executablePath: exe, args: packaged ? [] : [appDir], env: env2 });
        run = { app, profile, config: () => readJson(path.join(profile, 'config.json')), env: () => '' };
        const win = await app.firstWindow();
        const loaded = await relayShown(win, server.origin);
        check('with the task on: the window is pointed at the relay', loaded, win.url());
        check('with the task on: signed in there, the machine of the task is connected', loaded && await machineConnected(win),
            { page: await win.evaluate(() => document.body.innerText.slice(0, 300)).catch((e) => e.message), relay: server.log().slice(-1200), backend: log().slice(-1200) });
        check('with the task on: the app started no backend of its own', !log().includes('Start backend (desktop app'));
        await quit(run);
        run = null;
        check('quitting the app leaves the backend of the task running', !/ task-smoke disconnected/.test(server.log()));
    } catch (e) {
        check(`task loop ran (${e.message})`, false);
        console.log(log().slice(-2000));
    } finally {
        if (run) await quit(run);
        // End the loop first, then the backend it started (its PID file)
        spawn('taskkill.exe', ['/T', '/F', '/PID', String(loop.pid)], { stdio: 'ignore', windowsHide: true });
        try { spawn('taskkill.exe', ['/T', '/F', '/PID', fs.readFileSync(path.join(profile, 'data', 'backend.pid'), 'utf8').trim()], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ }
        await new Promise((r) => setTimeout(r, 3000));
        server.stop();
        try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* a file still held */ }
    }
}

if (failures) process.exit(1);
console.log('desktop app ok');
process.exit(0);
