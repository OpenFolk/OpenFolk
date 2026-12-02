// Starts the installed desktop app with an empty profile of its own, to walk through the setup as after a fresh
// installation; the real profile stays untouched. The profile lives in %TEMP%\openfolk-fresh and is emptied first.
// Runs from any terminal, also OpenFolk's terminal tab (Windows session 0, without a desktop): there it starts the
// app through a one-off scheduled task in the signed-in user's session, so the window shows on the screen.
//   npm run desktop:fresh               the installed app (C:\Program Files\OpenFolk)
//   npm run desktop:fresh -- --keep     keep the test profile of the last run
import { execFileSync, execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (process.platform !== 'win32') {
    console.error('desktop:fresh runs on Windows; elsewhere start the app with OPENFOLK_USER_DATA=<empty folder>.');
    process.exit(1);
}

const exe = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'OpenFolk', 'OpenFolk.exe');
if (!fs.existsSync(exe)) {
    console.error(`${exe} is not installed: npm run desktop:install first.`);
    process.exit(1);
}
const profile = path.join(os.tmpdir(), 'openfolk-fresh');

// A test app still running on the profile would keep it locked; only processes of this profile end
const ps = (script) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' }).trim();
const quote = (s) => `'${s.replaceAll("'", "''")}'`;
// The main process gets the profile from the environment; its helpers carry it as --user-data-dir, so the main
// process is their parent
ps(`$all = @(Get-CimInstance Win32_Process -Filter "Name='OpenFolk.exe'"); $all | Where-Object { $_.CommandLine -like ${quote(`*${profile}*`)} } | ForEach-Object { $_.ParentProcessId } | Sort-Object -Unique | Where-Object { $id = $_; $all.ProcessId -contains $id } | ForEach-Object { taskkill.exe /F /T /PID $_ | Out-Null }`);
if (!process.argv.includes('--keep')) {
    fs.rmSync(profile, { recursive: true, force: true });
    console.log(`Empty test profile: ${profile}`);
}
fs.mkdirSync(profile, { recursive: true });

const session = ps(`(Get-Process -Id ${process.pid}).SessionId`);
if (session !== '0') {
    const env = { ...process.env, OPENFOLK_USER_DATA: profile };
    delete env.ELECTRON_RUN_AS_NODE;
    spawn(exe, [], { detached: true, stdio: 'ignore', env }).unref();
} else {
    // Session 0 has no desktop: an interactive task of the same user runs in the session the user is signed in to
    const name = 'openfolk-fresh-start';
    const command = `set OPENFOLK_USER_DATA=${profile}&& set ELECTRON_RUN_AS_NODE=&& start "" "${exe}"`;
    ps([
        `$a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument ${quote(`/c ${command}`)}`,
        `$p = New-ScheduledTaskPrincipal -UserId ${quote(`${process.env.USERDOMAIN}\\${process.env.USERNAME}`)} -LogonType Interactive`,
        `Register-ScheduledTask -TaskName ${quote(name)} -Action $a -Principal $p -Force | Out-Null`,
        `Start-ScheduledTask -TaskName ${quote(name)}`,
        'Start-Sleep -Seconds 3',
        `Unregister-ScheduledTask -TaskName ${quote(name)} -Confirm:$false`,
    ].join('; '));
}

// Started is the app whose main process uses this profile, in a session with a desktop
let started = '';
for (let i = 0; i < 20 && !started; i++) {
    execSync('powershell.exe -NoProfile -Command "Start-Sleep -Milliseconds 500"');
    started = ps(`Get-CimInstance Win32_Process -Filter "Name='OpenFolk.exe'" | Where-Object { $_.CommandLine -like ${quote(`*${profile}*`)} } | Select-Object -First 1 | ForEach-Object { (Get-Process -Id $_.ProcessId).SessionId }`);
}
if (!started) {
    console.error('The test app did not start (no one signed in to Windows?).');
    process.exit(1);
}
console.log(`OpenFolk started without a setup (session ${started}). Run again for a fresh start; --keep keeps the profile.`);
