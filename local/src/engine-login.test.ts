// Sign-in with a device code: the link and the code from the CLIs' real output, the outcome, one sign-in at a time.
// Claude's sign-in in the browser: started, the outcome, a second tap starting over.
//   node local/src/engine-login.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
type LoginReport = import('./engine-login.ts').LoginReport | import('./engine-login.ts').ClaudeLoginReport;

// The sign-in runs in the current account; the real local/data may hold several, so a data folder of its own
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-engine-login-'));
process.env.ROUTINES_FILE ??= 'off';
const { claudeLoginStatus, expiryNotice, parseDeviceCode, startClaudeLogin, startDeviceLogin } = await import('./engine-login.ts');

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};

// Output of `codex login --device-auth` 0.162 (colors included) and `copilot login --device-code`
const CODEX = '\nWelcome to Codex [v\x1b[90m0.162.1\x1b[0m]\n\nFollow these steps to sign in with ChatGPT using device code authorization:\n\n'
    + '1. Open this link in your browser and sign in to your account\n   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m\n\n'
    + '2. Enter this one-time code \x1b[90m(expires in 15 minutes)\x1b[0m\n   \x1b[94mAB12-CD34E\x1b[0m\n';
const COPILOT = 'To authenticate, visit https://github.com/login/device and enter code 1A2B-3C4D\nWaiting for authorization...\n';

check('codex: link and code without colors', JSON.stringify(parseDeviceCode(CODEX)) === '{"url":"https://auth.openai.com/codex/device","code":"AB12-CD34E"}', parseDeviceCode(CODEX));
check('copilot: link and code from one line', JSON.stringify(parseDeviceCode(COPILOT)) === '{"url":"https://github.com/login/device","code":"1A2B-3C4D"}', parseDeviceCode(COPILOT));
check('only the link so far: nothing yet', parseDeviceCode(CODEX.slice(0, CODEX.indexOf('2. Enter'))) === null);

// A stand-in CLI: prints the copilot text, then ends with the exit code given
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-login-'));
const fake = path.join(dir, 'fake-cli.mjs');
fs.writeFileSync(fake, `process.stdout.write(${JSON.stringify(COPILOT)}); setTimeout(() => { console.error('Authorization failed: expired'); process.exit(Number(process.argv[2])); }, 300);`);
const run = (exit: number) => new Promise<LoginReport[]>((resolve) => {
    const reports: LoginReport[] = [];
    startDeviceLogin('copilot', (r) => {
        reports.push(r);
        if (r.state !== 'code') resolve(reports);
    }, () => [process.execPath, [fake, String(exit)]]);
});

const ok = await run(0);
check('sign-in: first the code, then done', ok.length === 2 && ok[0].state === 'code' && (ok[0] as { code: string }).code === '1A2B-3C4D' && ok[1].state === 'done', ok);
const bad = await run(1);
check('failed sign-in: the last line of the CLI as the reason', bad[1]?.state === 'failed' && (bad[1] as { message: string }).message === 'Authorization failed: expired', bad);

// A second request while one runs gets the same code instead of a second process
const first: LoginReport[] = [];
const second: LoginReport[] = [];
let starts = 0;
const cmd = () => { starts++; return [process.execPath, [fake, '0']] as [string, string[]]; };
await new Promise<void>((resolve) => {
    startDeviceLogin('copilot', (r) => {
        first.push(r);
        if (r.state === 'code') startDeviceLogin('copilot', (r2) => second.push(r2), cmd);
        if (r.state === 'done') resolve();
    }, cmd);
});
check('second request while running: same code, one process', starts === 1 && second.length === 1 && second[0].state === 'code' && (second[0] as { code: string }).code === '1A2B-3C4D', { starts, second });

// Claude: `claude auth login` opens the browser itself and ends once the redirect came back; output of 2.1.306
const CLAUDE = "Opening browser to sign in…\nIf the browser didn't open, visit: https://claude.com/cai/oauth/authorize?code=true\nPaste code here if prompted > ";
const claudeFake = path.join(dir, 'fake-claude.mjs');
fs.writeFileSync(claudeFake, `process.stdout.write(${JSON.stringify(CLAUDE)}); setTimeout(() => process.exit(Number(process.argv[2])), Number(process.argv[3]));`);
const claude = (exit: number, ms = 300) => () => [process.execPath, [claudeFake, String(exit), String(ms)]] as [string, string[]];
const claudeRun = (exit: number) => new Promise<LoginReport[]>((resolve) => {
    const reports: LoginReport[] = [];
    startClaudeLogin((r) => {
        reports.push(r);
        if (r.state !== 'browser') resolve(reports);
    }, claude(exit));
});
const signedIn = await claudeRun(0);
check('claude: browser, then done, and nothing of the link passed on', JSON.stringify(signedIn) === '[{"state":"browser"},{"state":"done"}]', signedIn);
const notSignedIn = await claudeRun(1);
check('claude failed: no prompt as the reason', notSignedIn[1]?.state === 'failed' && !(notSignedIn[1] as { message: string }).message.includes('Paste code'), notSignedIn);

// A second tap starts over (a browser tab closed too early); the replaced process ends without a word
const replaced: LoginReport[] = [];
startClaudeLogin((r) => replaced.push(r), claude(1, 60_000));
await new Promise((r) => setTimeout(r, 200));
const again = await new Promise<LoginReport[]>((resolve) => {
    const reports: LoginReport[] = [];
    startClaudeLogin((r) => {
        reports.push(r);
        if (r.state !== 'browser') resolve(reports);
    }, claude(0));
});
await new Promise((r) => setTimeout(r, 200));
check('claude, second tap: the new one signs in, the first says only "browser"', JSON.stringify(again) === '[{"state":"browser"},{"state":"done"}]'
    && JSON.stringify(replaced) === '[{"state":"browser"}]', { again, replaced });

const missing: LoginReport[] = [];
startDeviceLogin('codex', (r) => missing.push(r), () => { throw new Error('The Codex CLI is not installed'); }, null);
check('CLI not installed and nothing to fetch: failed with the reason', missing[0]?.state === 'failed' && (missing[0] as { message: string }).message.includes('not installed'), missing);

// An engine that is not on the machine yet (the desktop app): fetched first, then the code as usual
let there = false;
let fetches = 0;
const later = () => {
    if (!there) throw new Error('not installed');
    return [process.execPath, [fake, '0']] as [string, string[]];
};
const fetchIt = async (_engine: string, progress: (percent: number) => void) => {
    fetches++;
    progress(0);
    await new Promise((r) => setTimeout(r, 100));
    progress(50);
    there = true;
};
const fetched = await new Promise<LoginReport[]>((resolve) => {
    const reports: LoginReport[] = [];
    startDeviceLogin('copilot', (r) => {
        reports.push(r);
        if (r.state === 'done' || r.state === 'failed') resolve(reports);
    }, later, fetchIt);
    // a second tap while it downloads
    startDeviceLogin('copilot', (r) => reports.push(r), later, fetchIt);
});
check('engine missing: the download with its progress, then the code, then done; a second tap starts no second download',
    fetches === 1 && fetched.map((r) => r.state).join() === 'fetching,fetching,code,done' && (fetched[1] as { percent: number }).percent === 50, { fetches, fetched });

const noNet: LoginReport[] = [];
await new Promise<void>((resolve) => startDeviceLogin('copilot', (r) => { noNet.push(r); resolve(); }, () => { throw new Error('not installed'); }, () => Promise.reject(new Error('The download did not work'))));
check('download failed: the sign-in fails with that reason', noNet.length === 1 && noNet[0].state === 'failed' && (noNet[0] as { message: string }).message === 'The download did not work', noNet);

// Codex finds its login already there after the download: no code asked for. Node as the stand-in runs the file
// "login" of the current folder for `login status`, which ends with exit 0
fs.writeFileSync(path.join(dir, 'login'), 'process.exit(0);');
process.chdir(dir);
let statusThere = false;
const known = await new Promise<LoginReport[]>((resolve) => {
    const reports: LoginReport[] = [];
    startDeviceLogin('codex', (r) => {
        reports.push(r);
        if (r.state === 'done' || r.state === 'failed') resolve(reports);
    }, () => {
        if (!statusThere) throw new Error('not installed');
        return [process.execPath, [fake, '1']] as [string, string[]];
    }, async () => { statusThere = true; });
});
check('codex fetched and signed in before: done without a code', known.map((r) => r.state).join() === 'done', known);

// Whether Claude Code holds a login, from `claude auth status`: Node as the stand-in runs the file "auth" of the folder
const authStatus = async (text: string) => {
    fs.writeFileSync(path.join(dir, 'auth'), `process.stdout.write(${JSON.stringify(text)});`);
    return claudeLoginStatus(process.execPath);
};
const inSub = await authStatus('{"loggedIn":true,"authMethod":"claude.ai","email":"someone@example.test"}');
check('claude status: a claude.ai login counts, with its account', inSub.signedIn && inSub.email === 'someone@example.test', inSub);
check('claude status: no end where the CLI names none', !('expiresAt' in inSub), inSub);
const ending = await authStatus('{"loggedIn":true,"authMethod":"claude.ai","email":"a@example.test","loginExpiresAt":"2027-01-14T10:40:08.707Z"}');
check('claude status: when the login ends (#131)', ending.expiresAt === '2027-01-14T10:40:08.707Z', ending);
check('claude status: an end that is no date is left out', !('expiresAt' in await authStatus('{"loggedIn":true,"authMethod":"claude.ai","loginExpiresAt":"soon"}')));
const end = '2027-01-14T12:00:00.000Z';
const before = (days: number) => Date.parse(end) - days * 86_400_000;
const told = (stage: number) => ({ expiresAt: end, stage });
check('expiry: nothing two weeks before', expiryNotice(end, null, before(14)) === null);
check('expiry: told 7, 3 and 1 day before, each once', expiryNotice(end, null, before(7))?.days === 7 && expiryNotice(end, told(7), before(5)) === null
    && expiryNotice(end, told(7), before(3))?.stage === 3 && expiryNotice(end, told(3), before(2)) === null && expiryNotice(end, told(3), before(0.5))?.days === 1 && expiryNotice(end, told(1), before(0.2)) === null);
check('expiry: the machine was off for days: told once, with the days left', expiryNotice(end, null, before(2))?.days === 2);
check('expiry: over: the failed message says it', expiryNotice(end, told(3), before(-1)) === null);
check('expiry: a new sign-in starts over', expiryNotice(end, { expiresAt: '2026-12-01T00:00:00.000Z', stage: 1 }, before(6))?.stage === 7);
check('claude status: no login', !(await authStatus('{"loggedIn":false}')).signedIn);
check('claude status: a login with an API key is not the subscription', !(await authStatus('{"loggedIn":true,"authMethod":"api_key"}')).signedIn);
check('claude status: an answer that is no JSON counts as not signed in', !(await authStatus('error: unknown command')).signedIn);

process.chdir(os.tmpdir());
fs.rmSync(dir, { recursive: true, force: true });
if (failed) process.exit(1);
console.log('all tests passed');
