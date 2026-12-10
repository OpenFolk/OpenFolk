// Claude's sign-in through a browser view (claude-view-login.ts): the CLI hands its link to the opener in BROWSER, the
// browser of the sign-in shows it, the outcome ends browser and profile; no link, a failing CLI, no browser.
// Needs Chrome, Edge or Chromium (skipped without one); headless here, which claude.ai would turn away.
//   node local/src/claude-view-login.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-view-login-'));
process.env.ROUTINES_FILE ??= 'off';
const { findBrowser, startBotBrowser, stopBotBrowser } = await import('./bot-browser.ts');
const { startViewLogin, viewLoginBrowser, viewLoginPossible } = await import('./claude-view-login.ts');
type Report = import('./claude-view-login.ts').ViewLoginReport;

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};

check('possible only on Linux with a display', viewLoginPossible({ DISPLAY: ':99' }) === (process.platform === 'linux' && findBrowser({}) !== null)
    && !viewLoginPossible({}));

// A stand-in CLI: hands the link to $BROWSER like `claude auth login` (on Windows, where the opener is a shell script,
// it writes the link file itself), notes what it got, then ends with the exit code given once the test says the view
// stands (the file `go`) or after the delay given: a slow machine must not see the CLI end before the view
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-view-cli-'));
const fake = path.join(dir, 'fake-claude.mjs');
const seen = path.join(dir, 'seen.json');
const go = path.join(dir, 'go');
fs.writeFileSync(fake, `
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const [exit, ms, link] = process.argv.slice(2);
fs.writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ browser: process.env.BROWSER ?? '', opener: fs.existsSync(process.env.BROWSER ?? '') }));
if (link === 'yes') {
    const url = 'https://claude.com/cai/oauth/authorize?code=true&redirect_uri=http%3A%2F%2Flocalhost%3A1%2Fcallback';
    if (process.platform === 'win32') fs.writeFileSync(process.env.OPENFOLK_SIGN_IN_LINK, url);
    else execFileSync(process.env.BROWSER, [url]);
}
const quit = () => { if (exit !== '0') console.error('Login failed: denied'); process.exit(Number(exit)); };
setTimeout(quit, Number(ms));
setInterval(() => { if (fs.existsSync(${JSON.stringify(go)})) quit(); }, 50);
`);
const cli = (exit: number, ms: number, link = true) => () => [process.execPath, [fake, String(exit), String(ms), link ? 'yes' : 'no']] as [string, string[]];
const sign = (cmd: () => [string, string[]], opts: { exe?: string | null; linkTimeoutMs?: number } = {}, onView?: () => void) => new Promise<Report[]>((resolve) => {
    const reports: Report[] = [];
    fs.rmSync(go, { force: true });
    startViewLogin((r) => {
        reports.push(r);
        if (r.state === 'view') {
            onView?.();
            fs.writeFileSync(go, '');
        } else resolve(reports);
    }, { headless: true, cmd, ...opts });
});

const none = await sign(cli(0, 100), { exe: null });
check('no browser: failed with the reason', none.length === 1 && none[0].state === 'failed', none);

// A browser that is there but cannot start here (a CI runner's sandbox, no user namespaces) is no browser either
const startable = async (exe: string | null) => {
    if (!exe) return false;
    const profile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-view-probe-')), 'profile');
    try {
        await startBotBrowser(profile, { exe, headless: true });
        await stopBotBrowser(profile);
        return true;
    } catch {
        return false;
    } finally {
        fs.rmSync(path.dirname(profile), { recursive: true, force: true });
    }
};
const exe = findBrowser(process.env);
if (!(await startable(exe))) console.log(`skip   ${exe ? 'the browser does not start on this machine' : 'no browser on this machine'}`);
else {
    let during: ReturnType<typeof viewLoginBrowser> = null;
    let profileDuring = '';
    const ok = await sign(cli(0, 30_000), {}, () => {
        during = viewLoginBrowser();
        profileDuring = during?.profile ?? '';
    });
    check('sign-in: view, then done', JSON.stringify(ok) === '[{"state":"view"},{"state":"done"}]', ok);
    check('the view finds the browser while it runs', Boolean(during && profileDuring), during);
    const got = JSON.parse(fs.readFileSync(seen, 'utf8')) as { browser: string; opener: boolean };
    check('the CLI got the opener in BROWSER', got.opener && got.browser.includes('openfolk-claude-sign-in-'), got);
    await new Promise((r) => setTimeout(r, 1500));
    check('done: no browser left, the throwaway profile gone', viewLoginBrowser() === null && !fs.existsSync(path.dirname(profileDuring)));

    const bad = await sign(cli(1, 30_000), {});
    check('failing CLI: view, then failed with its last line', bad[1]?.state === 'failed' && (bad[1] as { message: string }).message === 'Login failed: denied', bad);

    const silent = await sign(cli(0, 60_000, false), { linkTimeoutMs: 1500 });
    check('no link from the CLI: failed, nothing left', silent.length === 1 && silent[0].state === 'failed' && viewLoginBrowser() === null, silent);

    // a second tap starts over: the first ends without a word
    const first: Report[] = [];
    startViewLogin((r) => first.push(r), { headless: true, cmd: cli(0, 60_000) });
    await new Promise((r) => setTimeout(r, 300));
    const second = await sign(cli(0, 30_000));
    await new Promise((r) => setTimeout(r, 1500));
    check('second tap: the new one signs in, the first says nothing more', JSON.stringify(second) === '[{"state":"view"},{"state":"done"}]'
        && first.every((r) => r.state === 'view'), { first, second });
}

fs.rmSync(dir, { recursive: true, force: true });
if (failed) process.exit(1);
console.log('all tests passed');
