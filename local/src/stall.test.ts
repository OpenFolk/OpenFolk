// Tests for the report of a backend that stood still:  node local/src/stall.test.ts
import { spawnSync } from 'node:child_process';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
/** A process that watches itself, runs `body` and then works on for a moment. */
const run = (body: string) => {
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
        import { watchStalls } from ${JSON.stringify(new URL('./stall.ts', import.meta.url).href)};
        const later = (ms) => new Promise((r) => setTimeout(r, ms));
        const stop = watchStalls(1000);
        await later(1500);
        ${body}
        await later(1200);
        console.log('went on');
        stop();
    `], { encoding: 'utf8', timeout: 60_000, env: { ...process.env, NODE_NO_WARNINGS: '1' } });
    return `${r.stdout}${r.stderr}`;
};

const busy = run('function crunchNumbers() { const end = Date.now() + 3500; while (Date.now() < end) Math.sqrt(end); } crunchNumbers();');
check('computing: reported while it lasts', /stall: the backend has not answered for [1-9]/.test(busy), busy);
check('computing: names the function', /stall: at .*crunchNumbers/.test(busy), busy);
check('computing: with file and line', !/ (\?)?:\d/.test(busy.split('stall: at ')[1] ?? ' :0'), busy);
check('computing: how long and how much of it computing', /stall: over after [2-9]\.\d s, [1-9]\.\d s of it computing/.test(busy), busy);
check('the process goes on afterwards', busy.includes('went on'), busy);

const waiting = run('function waitForFile() { for (let i = 0; i < 7; i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500); } waitForFile();');
check('waiting: names the function, next to no computing', /stall: at .*waitForFile/.test(waiting) && /over after [2-9]\.\d s, 0\.\d s of it computing/.test(waiting), waiting);
check('waiting: the process goes on afterwards', waiting.includes('went on'), waiting);

const quiet = run('await later(2500);');
check('an idle backend reports nothing', !quiet.includes('stall:') && quiet.includes('went on'), quiet);

console.log(failures ? `${failures} failed` : 'all tests passed');
process.exit(failures ? 1 : 0);
