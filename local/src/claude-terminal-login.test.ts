// The terminal of the Claude sign-in in the app (claude-terminal-login.ts): the CLI's output reaches the app without
// colors, the line typed goes into the CLI and never back into the output, the outcome follows; a second start ends
// the first, stop ends it silently.
//   node local/src/claude-terminal-login.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-terminal-login-'));
process.env.ROUTINES_FILE ??= 'off';
const { plainOutput, startTerminalLogin, stopTerminalLogin, terminalLoginInput, terminalLoginState } = await import('./claude-terminal-login.ts');
type Report = import('./claude-terminal-login.ts').TerminalReport;

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};

check('colors and carriage returns out', plainOutput('\x1b[1mBold\x1b[0m\r\nab\rcd\n\x1b]0;title\x07x') === 'Bold\ncd\nx', plainOutput('\x1b[1mBold\x1b[0m\r\nab\rcd\n\x1b]0;title\x07x'));

// A stand-in for `claude auth login`: prints the link and the prompt as the real one does, reads one line, accepts
// "GOOD" and turns everything else away
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-terminal-cli-'));
const fake = path.join(dir, 'fake-claude.mjs');
fs.writeFileSync(fake, `
process.stdout.write('\\x1b[2mOpening browser to sign in…\\x1b[0m\\nIf the browser did not open, visit:\\nhttps://claude.ai/oauth/authorize?x=1\\nPaste code here if prompted > ');
process.stdin.once('data', (d) => {
    const ok = String(d).trim() === 'GOOD';
    process.stdout.write(ok ? 'Login successful.\\n' : 'Couldn\\'t log in.\\n');
    process.exit(ok ? 0 : 1);
});
`);
const cmd = (): [string, string[]] => [process.execPath, [fake]];

function run(line: string): Promise<Report[]> {
    return new Promise((resolve) => {
        const reports: Report[] = [];
        startTerminalLogin((r) => {
            reports.push(r);
            if (r.state === 'running' && r.output.includes('prompted >') && !reports.some((x) => x.output.includes('typed'))) {
                reports.push({ state: 'running', output: 'typed' });
                check('input reaches a running sign-in', terminalLoginInput(line));
            }
            if (r.state !== 'running') resolve(reports);
        }, cmd);
    });
}

const good = await run('GOOD');
const last = good.at(-1)!;
check('a good code: done', last.state === 'done', last);
check('the output without colors, with the link', last.output.includes('https://claude.ai/oauth/authorize?x=1') && !last.output.includes('\x1b'), last.output);
check('the line typed is not in the output', good.every((r) => !r.output.includes('GOOD')), good);
check('nothing runs afterwards', terminalLoginState() === null && !terminalLoginInput('x'));

const bad = await run('WRONG');
check('a wrong code: failed, the CLI says why', bad.at(-1)!.state === 'failed' && bad.at(-1)!.output.includes("Couldn't log in"), bad.at(-1));

// a second start ends the first silently; stop ends without an outcome
const first: Report[] = [];
startTerminalLogin((r) => first.push(r), cmd);
const second: Report[] = [];
startTerminalLogin((r) => second.push(r), cmd);
await new Promise((r) => setTimeout(r, 1500));
check('the first started over ends without an outcome', first.every((r) => r.state === 'running'), first);
check('the running one is reported to a device asking', terminalLoginState()?.output.includes('prompted >') === true, terminalLoginState());
stopTerminalLogin();
await new Promise((r) => setTimeout(r, 500));
check('stopped: no outcome, nothing runs', second.every((r) => r.state === 'running') && terminalLoginState() === null, second);

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
