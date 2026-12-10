// Builds the Windows desktop app from this checkout and installs it over the installed one, to try the current
// state before a release. A running app is quit first (--quit, as from the tray: a working bot finishes). The
// installation asks for admin rights once, keeps the app's profile and data, and starts the app when it is done. The
// build keeps the version of desktop/package.json, so the next published release still updates the app as usual.
// When the same version is installed already, only the app folder is built (electron-builder --dir, seconds instead of
// minutes for packing and unpacking an installer) and the changed files are copied over the installation; otherwise,
// or with --installer, the NSIS installer is built and run.
// Every step is announced with its number and the time so far; a step that stays quiet for a while says so, so a
// long one can be told from a hanging one.
//   npm run desktop:install                 build, then copy over the installation (or run the installer)
//   npm run desktop:install -- --installer  always build and run the NSIS installer
//   npm run desktop:install -- --no-build   install the last build again
//   npm run desktop:install -- --now        end a running app at once, working bots included
import { execSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

if (process.platform !== 'win32') {
    console.error('desktop:install builds the Windows installer and runs only on Windows (desktop/README.md for the others).');
    process.exit(1);
}

// Session 0 (the backend's scheduled task, so OpenFolk's terminal tab and its bots) has no desktop: --quit does not
// reach the app in the user's session, no admin prompt shows, and the app would start invisibly
const windowsSession = execSync(`powershell.exe -NoProfile -Command "(Get-Process -Id ${process.pid}).SessionId"`, { encoding: 'utf8' }).trim();
if (windowsSession === '0') {
    console.error('desktop:install needs your desktop: run it in a terminal of your own (Windows Terminal, VS Code), not in OpenFolk\'s terminal tab or from a bot.');
    process.exit(1);
}

const desktop = path.resolve(import.meta.dirname, '..', 'desktop');
const { version } = JSON.parse(fs.readFileSync(path.join(desktop, 'package.json'), 'utf8'));
const installer = path.join(desktop, 'dist', `OpenFolk-Setup-${version}.exe`);
const build = !process.argv.includes('--no-build');
const unpacked = path.join(desktop, 'dist', 'win-unpacked');
const installDir = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'OpenFolk');
const installed = path.join(installDir, 'OpenFolk.exe');
const quote = (s) => `'${s.replaceAll("'", "''")}'`;

/** major.minor.patch of the installed app, '' when none is installed. */
function installedVersion() {
    if (!fs.existsSync(installed)) return '';
    const v = execSync(`powershell.exe -NoProfile -Command "(Get-Item ${quote(installed)}).VersionInfo.ProductVersion"`, { encoding: 'utf8' });
    return v.trim().split('.').slice(0, 3).join('.');
}
// The installer also writes the uninstall entry with the version; copying keeps it, so only for the same version
const fast = !process.argv.includes('--installer') && installedVersion() === version.split('-')[0];

const begun = Date.now();
const clock = (ms) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const steps = build ? 4 : 2;
let stepNo = 0;
let stepName = '';
let stepStarted = 0;
let lastOutput = 0;
/** Announces the next step with its number and the time since the start. */
function step(name) {
    stepNo++;
    stepName = name;
    stepStarted = lastOutput = Date.now();
    console.log(`\n[${stepNo}/${steps}] ${name}  (${clock(stepStarted - begun)} so far)`);
}
/** While a step prints nothing for 15 s, a line every 15 s shows it is still running and since when. */
function heartbeat(hint = '') {
    const timer = setInterval(() => {
        if (Date.now() - lastOutput < 15_000) return;
        lastOutput = Date.now();
        console.log(`  ... still at [${stepNo}/${steps}] ${stepName}: ${clock(Date.now() - stepStarted)} in this step${hint ? `; ${hint}` : ''}`);
    }, 1000);
    return () => clearInterval(timer);
}
// A local build has no certificate, so electron-builder says so for every executable; releases are signed in CI
// (.github/workflows/desktop.yml), and an installer built on this disk has no mark of the web Windows would warn about
const unsignedNote = /no code signing certificate configured, signing is skipped/;
let unsigned = 0;
/** Passes a stream through line by line, without the unsigned notes, and counts it as a sign of life. */
function pass(stream, target) {
    let rest = '';
    const write = (line) => {
        if (unsignedNote.test(line)) unsigned++;
        else target.write(`${line}\n`);
    };
    stream.on('data', (d) => {
        lastOutput = Date.now();
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        lines.forEach(write);
    });
    stream.on('end', () => rest && write(rest));
}
/** Runs a command, passes its output through and counts it as a sign of life; rejects on a non-zero exit. */
function run(command, cwd, hint) {
    const stop = heartbeat(hint);
    return new Promise((resolve, reject) => {
        const child = spawn(command, { cwd, shell: true, stdio: ['inherit', 'pipe', 'pipe'], env: { ...process.env, FORCE_COLOR: '1' } });
        pass(child.stdout, process.stdout);
        pass(child.stderr, process.stderr);
        child.on('error', reject);
        child.on('close', (code) => {
            stop();
            if (code === 0) resolve();
            else reject(new Error(`${command} ended with exit code ${code}`));
        });
    });
}
function fail(message) {
    console.error(`\n${message}`);
    process.exit(1);
}

if (build) {
    step('Bundling backend, relay and web app (desktop/build/openfolk)');
    if (!fs.existsSync(path.join(desktop, 'node_modules'))) await run('npm install --no-audit --no-fund', desktop);
    // Installers of earlier builds (about 400 MB each) only fill the disk; releases come from CI
    for (const name of fs.existsSync(path.join(desktop, 'dist')) ? fs.readdirSync(path.join(desktop, 'dist')) : []) {
        if (/^OpenFolk-Setup-.+\.exe(\.blockmap)?$/.test(name) && !name.startsWith(`OpenFolk-Setup-${version}.exe`)) fs.rmSync(path.join(desktop, 'dist', name), { force: true });
    }
    const started = Date.now();
    await run('npm run bundle', desktop).catch((e) => fail(e.message));
    // The same as the second half of npm run build, as a step of its own
    if (fast) {
        step('Building the app folder with electron-builder --dir (this version is installed already, no installer needed)');
        await run('npx electron-builder --win --dir', desktop).catch((e) => fail(e.message));
    } else {
        step('Building the installer with electron-builder (usually 2 to 4 minutes, the last one quiet)');
        await run('npx electron-builder --win', desktop, 'packing about 1 GB into the installer').catch((e) => fail(e.message));
    }
    const built = fast ? path.join(unpacked, 'resources', 'app.asar') : installer;
    if (!fs.existsSync(built) || fs.statSync(built).mtimeMs < started) fail(`The build did not write ${built}.`);
    if (unsigned) console.log(`  unsigned (${unsigned} files): a local build; releases are signed in CI`);
} else if (!fs.existsSync(fast ? unpacked : installer)) {
    fail(`${fast ? unpacked : installer} does not exist; run without --no-build.`);
}

/**
 * The running app's main processes with their paths and profiles: OpenFolk.exe without Electron's `--type=` helpers
 * and without a script argument (the backend runs as OpenFolk.exe too, as Node, and stays when "Run without signing
 * in" is on). The profile comes from the helpers' --user-data-dir: an app started with a profile of its own
 * (OPENFOLK_USER_DATA, as npm run desktop:fresh does) holds a single-instance lock of its own and hears only a --quit
 * started with the same profile.
 */
function runningApps() {
    const script = "Get-CimInstance Win32_Process -Filter \"Name = 'OpenFolk.exe'\" | ForEach-Object { [string]$_.ProcessId + '|' + [string]$_.ParentProcessId + '|' + $_.ExecutablePath + '|' + $_.CommandLine }";
    const out = execSync(`powershell.exe -NoProfile -Command "${script.replaceAll('"', '\\"')}"`, { encoding: 'utf8' });
    const all = out.split(/\r?\n/).filter(Boolean).map((line) => {
        const [pid, parent, exe, ...rest] = line.split('|');
        return { pid, parent, exe, cmd: rest.join('|') };
    });
    return all.filter(({ cmd }) => !/--type=|\.(ts|mjs|js)\b/i.test(cmd)).map(({ pid, exe, cmd }) => {
        const helper = all.find((p) => p.parent === pid && /--user-data-dir=/.test(p.cmd));
        const profile = helper?.cmd.match(/--user-data-dir="([^"]+)"|--user-data-dir=(\S+)/);
        return { exe, cmd, profile: profile ? profile[1] || profile[2] : '' };
    });
}
const defaultProfile = path.join(process.env.APPDATA || '', 'OpenFolk').toLowerCase();

// Quit a running app the way its tray menu does, so a working bot can finish, and wait until it is gone. Without
// this the installer meets a running app and does not install.
// It waits as long as a bot works, however long that is: also the bot this was asked from, which therefore must not
// run it itself. --now ends the app at once like "Quit now" in its question, working bots included.
step('Quitting the running app');
const apps = runningApps();
if (!apps.length) {
    console.log('  not running');
} else {
    if (process.argv.includes('--now')) {
        console.log('  ending it now (--now), working bots included');
        try {
            execSync('taskkill.exe /F /T /IM OpenFolk.exe', { stdio: 'ignore' });
        } catch {
            // already gone
        }
    } else {
        console.log('  it waits until no bot is working and may ask on this screen. Ctrl+C stops waiting; --now ends it at once.');
        // One --quit per profile: an app with a profile of its own (desktop:fresh) does not hear the default one
        const profiles = [...new Set(apps.map((a) => a.profile))];
        for (const profile of profiles) {
            // ELECTRON_RUN_AS_NODE (set in VS Code's terminals) would start the app's Electron as plain Node
            const env = { ...process.env };
            delete env.ELECTRON_RUN_AS_NODE;
            delete env.OPENFOLK_USER_DATA;
            if (profile && profile.toLowerCase() !== defaultProfile) {
                env.OPENFOLK_USER_DATA = profile;
                console.log(`  also quitting the app with the profile ${profile}`);
            }
            spawn(apps[0].exe, ['--quit'], { detached: true, stdio: 'ignore', env }).unref();
        }
    }
    const stop = heartbeat("a bot is working, or the app's question waits for an answer");
    while (runningApps().length) await sleep(2000);
    stop();
    console.log(`  quit after ${clock(Date.now() - stepStarted)}`);
}

// Installed is the build whose app.asar (the app's code) matches the one in win-unpacked
const asar = (dir) => {
    const file = path.join(dir, 'resources', 'app.asar');
    return fs.existsSync(file) ? createHash('sha256').update(fs.readFileSync(file)).digest('hex') : '';
};
const same = () => {
    const built = asar(unpacked);
    return built !== '' && built === asar(installDir);
};
/** Runs a PowerShell command and resolves with what it prints, or null when it fails. */
function powershell(command, hint) {
    return new Promise((resolve) => {
        const stop = heartbeat(hint);
        const child = spawn('powershell.exe', ['-NoProfile', '-Command', command], { stdio: ['ignore', 'pipe', 'ignore'] });
        let out = '';
        child.stdout.on('data', (d) => { out += d; });
        child.on('close', (exit) => {
            stop();
            resolve(exit === 0 ? out.trim() : null);
        });
    });
}
const again = 'npm run desktop:install -- --no-build tries again.';
const uacHint = 'the admin prompt may sit behind other windows (taskbar)';

if (fast) {
    step(`Copying the changed files to ${installDir}: confirm the Windows prompt for admin rights`);
    // robocopy mirrors win-unpacked and copies only what changed. Excluded, so kept: the uninstaller and the two files
    // only the NSIS target adds (the update feed's settings and elevate.exe). Exit codes below 8 mean success.
    const copy = `robocopy ${quote(unpacked)} ${quote(installDir)} /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS /NP /XF 'Uninstall OpenFolk.exe' app-update.yml elevate.exe; exit $LASTEXITCODE`;
    // As an encoded command: an argument list with quotes and spaces does not survive Start-Process intact
    const encoded = Buffer.from(copy, 'utf16le').toString('base64');
    const code = await powershell(`(Start-Process -FilePath powershell.exe -ArgumentList '-NoProfile','-EncodedCommand','${encoded}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru).ExitCode`, uacHint);
    if (code === null) fail(`The copy did not run (admin rights refused?): ${again}`);
    if (!(Number(code) < 8) || !same()) fail(`Copying ended (robocopy exit code ${code}) without updating ${installDir}; --installer runs the installer instead.`);
    // The installer starts the app when it is done; here this does it, as the signed-in user
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    spawn(installed, [], { detached: true, stdio: 'ignore', env }).unref();
} else {
    step(`Installing ${path.basename(installer)}: confirm the Windows prompt for admin rights`);
    // The installer asks for admin rights, which a plain CreateProcess refuses (EACCES); the shell shows the UAC
    // prompt. Started detached, the prompt stayed in the background and nothing was installed: wait for it here.
    const code = await powershell(`(Start-Process -FilePath ${quote(installer)} -Wait -PassThru).ExitCode`, uacHint);
    if (code === null) fail(`The installer did not run (admin rights refused?): ${again}`);
    if (code !== '0' || !same()) fail(`The installer ended (exit code ${code}) without installing ${installed}.`);
}
console.log(`\nInstalled in ${clock(Date.now() - begun)}; OpenFolk starts by itself.`);
