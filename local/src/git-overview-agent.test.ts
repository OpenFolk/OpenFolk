// When the bot manager asks which repos (checkGitStatus):  node local/src/git-overview-agent.test.ts
// After a tool only the repo worked in, on the next look at the app all of them; a full round asked for while another
// run is on is not lost to a partial one. Real repos; a change nobody touched shows which of the two ran.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-git-overview-agent-')));
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'claude');
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = tmp;
const bots = await import('./bots.ts');
const { noteRun } = await import('./file-marks.ts');
const { BotManager } = await import('./agent.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, ms = 12_000) => {
    for (const end = Date.now() + ms; Date.now() < end && !ok();) await wait(50);
    return ok();
};

const make = (name: string) => {
    const dir = path.join(tmp, name);
    execFileSync('git', ['init', '-q', '-b', 'main', dir]);
    bots.saveBot({ id: name, name, role: '', folder: dir.replace(/\\/g, '/'), model: 'default', tone: '', avatar: '', approval: 'never', machine: 'workstation' });
    return dir;
};
const ada = make('ada');
const ben = make('ben');
const write = (dir: string, file: string) => fs.writeFileSync(path.join(dir, file), 'x');

type Status = Record<string, { files: { path: string }[] }[]>;
type Inner = {
    handle: (f: Record<string, unknown>, cid: string) => void;
    updateAgents: (o: string[]) => void;
    toolResult: (s: unknown, turn: unknown, call: unknown) => void;
    checkGitStatus: () => void;
    gitStatusSoon: (ms: number) => void;
    clients: Map<string, unknown>;
    gitRun: Promise<void> | null;
    gitTimer: NodeJS.Timeout | null;
    gitLast: number;
    gitFull: boolean;
};
const sent: { type: string; status?: Status }[] = [];
const m = new BotManager((f: { type: string }) => { sent.push(f); }, () => undefined, () => undefined, () => undefined) as unknown as Inner;
m.updateAgents(['workstation']);
const files = (bot: string) => (sent.findLast((f) => f.type === 'git_status')?.status?.[bot] ?? []).flatMap((r) => r.files.map((f) => f.path)).join();
const idle = async () => { await until(() => !m.gitRun && !m.gitTimer); m.gitLast = 0; };
const look = (visible: boolean) => m.handle({ type: 'presence', visible, desktop: true, active: true }, 'c1');
const tool = (name: string) => {
    noteRun(ada, 'ada', 50);
    m.toolResult({ bot: { id: 'ada', folder: ada } }, { chatId: 'ada' }, { id: 't', name, summary: '', ok: true });
};

try {
    write(ada, 'a1');
    write(ben, 'b1');
    look(true);
    check('the first look: every repo', await until(() => files('ada') === 'a1' && files('ben') === 'b1'), sent.at(-1));
    await idle();

    write(ada, 'a2');
    write(ben, 'b2');
    tool('Read');
    check('a tool that only reads starts nothing', !m.gitTimer);
    tool('Bash');
    check('a command: its repo within seconds', await until(() => files('ada') === 'a1,a2', 6000), files('ada'));
    check('… and no other repo asked', files('ben') === 'b1', files('ben'));
    await idle();

    look(false);
    look(true);
    check('the next look: every repo again', await until(() => files('ben') === 'b1,b2'), files('ben'));
    await idle();

    // a full round asked for while a partial run is on
    write(ada, 'a3');
    write(ben, 'b3');
    noteRun(ada, 'ada', 50);
    m.checkGitStatus();
    check('a partial run is on', !!m.gitRun && !m.gitFull);
    m.gitStatusSoon(0);
    await until(() => files('ada') === 'a1,a2,a3');
    check('… it asks its repo only', files('ada') === 'a1,a2,a3' && files('ben') === 'b1,b2', [files('ada'), files('ben')]);
    check('… and the full round follows', await until(() => files('ben') === 'b1,b2,b3', 15_000), files('ben'));
} finally {
    await idle();
    removeTree(tmp);
}

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
process.exit(0);
