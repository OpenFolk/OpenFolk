// The terminal of the column next to the chat: output, exit code, a cd that carries over, stop, blacked-out values.
//   node local/src/terminal.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanCommands, runTerminal, type TerminalDone } from './terminal.ts';
import { removeTree } from './remove-tree.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || !detail ? '' : `: ${detail}`}`); if (!ok) failed++; };

// .native expands Windows short names (RUNNER~1 on the CI) the way the shell reports its folder
const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-terminal-')));
fs.mkdirSync(path.join(folder, 'sub'));

function run(command: string, cwd = folder, opts: { redact?: (s: string) => string; stopAfter?: number } = {}): Promise<{ out: string; done: TerminalDone; ms: number }> {
    const began = Date.now();
    return new Promise((resolve) => {
        let out = '';
        const r = runTerminal({
            command, cwd, folder, env: { ...process.env, OPENFOLK_TEST_SECRET: 'abc-secret-123' }, redact: opts.redact,
            onOutput: (text) => { out += text; },
            onDone: (done) => resolve({ out, done, ms: Date.now() - began }),
        });
        if (opts.stopAfter) setTimeout(() => r.stop(), opts.stopAfter);
    });
}

const win = process.platform === 'win32';

const hello = await run('echo hello-terminal');
check('the output comes back', hello.out.includes('hello-terminal'), JSON.stringify(hello.out));
check('exit code 0', hello.done.code === 0, String(hello.done.code));
check('it ran in the bot folder', hello.done.cwd === folder, hello.done.cwd);

const umlauts = await run("echo 'Größe €'");
check('umlauts arrive as typed', umlauts.out.includes('Größe €'), JSON.stringify(umlauts.out));

const color = await run('node -e "process.stdout.write(String(process.env.FORCE_COLOR))"');
check('programs are asked for colors', color.out.trim() === '1', JSON.stringify(color.out));

const failing = await run(win ? 'cmd /c exit 3' : 'exit 3');
check('a failing command reports its code', failing.done.code === 3, String(failing.done.code));

const cd = await run('cd sub');
check('a cd carries over', cd.done.cwd === path.join(folder, 'sub'), cd.done.cwd);
const where = await run(win ? '(Get-Location).ProviderPath' : 'pwd', cd.done.cwd);
check('the next command starts there', where.out.trim() === path.join(folder, 'sub'), where.out);

const gone = await run('echo x', path.join(folder, 'missing'));
check('a folder that is gone falls back to the bot folder', gone.done.cwd === folder, gone.done.cwd);

const secret = await run(win ? 'echo $env:OPENFOLK_TEST_SECRET' : 'echo "$OPENFOLK_TEST_SECRET"', folder, { redact: (s) => s.replaceAll('abc-secret-123', '[vault:X]') });
check('values are blacked out', secret.out.includes('[vault:X]') && !secret.out.includes('abc-secret-123'), secret.out);

const long = await run(win ? 'Start-Sleep -Seconds 30' : 'sleep 30', folder, { stopAfter: 500 });
check('stop ends a running command', long.done.stopped === true && long.done.code === null && long.ms < 15_000, JSON.stringify(long.done) + ` ${long.ms} ms`);

check('saved commands: trimmed, no doubles, capped', JSON.stringify(cleanCommands([' git status ', 'git status', '', 3, 'npm test', 'x'], 2, 100)) === '["git status","npm test"]');

removeTree(folder);
if (failed) process.exit(1);
