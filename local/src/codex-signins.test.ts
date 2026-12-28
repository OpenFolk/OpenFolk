// Several ChatGPT sign-ins of one account for Codex (wish of the user, 2026-12-21):
//   node local/src/codex-signins.test.ts
// A further sign-in lives in a folder of its own, signed in there by Codex's device code; its `sessions`, `skills` and
// `rules` are links into the own folder, so a thread goes on after a switch, and config.toml comes along as a copy.
// With "rotate" on (off by default) the sessions move to the next free sign-in at a limit and the chat says so.
// Removing a sign-in removes its folder, never what its links point to. Another account never sees them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-codex-signins-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-codex-signins-claude-'));
const ownHome = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-codex-signins-home-'));
process.env.CODEX_HOME = ownHome;
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = '';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-codex-signins-folder-'));
process.env.ALLOWED_ROOTS = folder;

const { inAccount } = await import('./store.ts');
const cs = await import('./codex-signins.ts');
const { codexEnv, codexHome, codexSignInNow } = await import('./codex.ts');
const { startCodexHomeLogin } = await import('./engine-login.ts');
const machine = await import('./machine-settings.ts');
const { checkClientFrame } = await import('./frames.ts');
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { BotManager } = await import('./agent.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const nowS = () => Math.floor(Date.now() / 1000);

// the own folder as Codex leaves it: a thread, a default model, the user's instructions
fs.mkdirSync(path.join(ownHome, 'sessions', '2026', '12'), { recursive: true });
fs.writeFileSync(path.join(ownHome, 'sessions', '2026', '12', 'rollout-thread-1.jsonl'), '{}\n');
fs.writeFileSync(path.join(ownHome, 'config.toml'), 'model = "gpt-test"\n');
fs.writeFileSync(path.join(ownHome, 'AGENTS.md'), 'Be brief.\n');

// ---- a further sign-in's folder
let second = '';
inAccount('main', () => {
    check('one sign-in to start with, rotate off', cs.codexSignInList().length === 1 && !cs.codexRotateOn() && cs.activeCodexSignIn() === cs.OWN_LOGIN);
    check('the own folder is the machine\'s', cs.ownCodexHome() === ownHome);
    const pending = cs.pendingHome();
    check('a pending folder sees the own threads through its link', fs.existsSync(path.join(pending, 'sessions', '2026', '12', 'rollout-thread-1.jsonl')));
    check('… and has the default model and the instructions as copies', fs.readFileSync(path.join(pending, 'config.toml'), 'utf8').includes('gpt-test')
        && fs.readFileSync(path.join(pending, 'AGENTS.md'), 'utf8') === 'Be brief.\n' && !fs.lstatSync(path.join(pending, 'config.toml')).isSymbolicLink());
    check('skills and rules are links too', fs.lstatSync(path.join(pending, 'skills')).isSymbolicLink() && fs.lstatSync(path.join(pending, 'rules')).isSymbolicLink());
    second = cs.addCodexSignIn('Team seat', pending, { who: 'someone@example.test · Team', plan: 'team' });
    check('signed in: added after the own login, the folder moved to its place', cs.codexSignInList().map((x) => x.label).join() === ',Team seat'
        && !fs.existsSync(pending) && fs.existsSync(path.join(cs.signInHome(second), 'sessions', '2026')));
    check('whose it is, as Codex said', cs.codexSignInInfo(second).plan === 'team' && cs.codexSignInKnown('someone@example.test · Team'));
    check('rotate off: Codex starts in the own folder', !('CODEX_HOME' in codexEnv()) || codexEnv().CODEX_HOME === ownHome, codexEnv().CODEX_HOME);

    // ---- the switch at the limit
    cs.setCodexRotate(true);
    check('rotate on: still the own login first', cs.activeCodexSignIn() === cs.OWN_LOGIN);
    check('the own login at its limit: on to the further one', cs.codexSignInLimit(cs.OWN_LOGIN, nowS() + 3600) && cs.activeCodexSignIn() === second);
    check('Codex starts in the further sign-in\'s folder now', codexEnv().CODEX_HOME === cs.signInHome(second) && codexSignInNow() === second, codexEnv().CODEX_HOME);
    check('the settings keep reading and writing the own config.toml', codexHome() === ownHome, codexHome());
    fs.writeFileSync(path.join(ownHome, 'config.toml'), 'model = "gpt-newer"\n');
    codexEnv();
    check('a changed default model reaches the further sign-in at its next start', fs.readFileSync(path.join(cs.signInHome(second), 'config.toml'), 'utf8').includes('gpt-newer'));
    machine.saveEngineKey('codex', 'sk-openai-test');
    machine.saveMachineSettings({ engineAuth: { codex: 'apikey' } });
    check('on the API key: the key\'s own folder, no further sign-in', codexEnv().CODEX_HOME === path.join(dir, 'codex-apikey') && codexSignInNow() === cs.OWN_LOGIN, codexEnv().CODEX_HOME);
    machine.saveMachineSettings({ engineAuth: { codex: 'subscription' } });
    machine.saveEngineKey('codex', '');
});

inAccount('work', () => {
    check('another account sees none of them', cs.codexSignInList().length === 1 && cs.activeCodexSignIn() === cs.OWN_LOGIN && !cs.codexSignInKnown('someone@example.test · Team'));
});

// ---- the bot manager: a limit report of the own login moves the account on, the chat says so
type Limits = { primary: { usedPercent: number; windowDurationMins?: number; resetsAt: number | null } | null; secondary: null; rateLimitReachedType: string | null };
type Inner = {
    codexLimits: (l: Limits, signIn: string) => void; usageCodex?: { status: string; fiveHour?: unknown; sevenDay?: { utilization: number }; signIn?: string; signIns?: { id: string; active: boolean; limitedUntil?: number; who?: string }[] };
    noteCodexSignIn: (bot: unknown, chatId: string) => void; handle: (f: unknown, cid: string) => void; updateAgents: (o: string[]) => void; runRoutine: (r: unknown) => void;
    codexSignInSwitch: (chatId: string, from: string, to: string) => void;
};
const sent: { type: string; state?: unknown; usage?: unknown; engine?: string }[] = [];
inAccount('main', () => {
    cs.setCodexRotate(false);
    bots.saveBot({ id: 'cody', name: 'Cody', role: '', folder, tone: '', avatar: '', approval: 'never', machine: 'workstation', model: 'codex' });
    const m = new BotManager((f: { type: string }) => { sent.push(f); }) as unknown as Inner;
    m.updateAgents(['workstation']);
    m.runRoutine = () => undefined;
    m.noteCodexSignIn(bots.findBot('cody'), 'cody');
    m.handle({ type: 'codex_signins_save', change: { rotate: true } }, 'c1');
    const state = sent.findLast((f) => f.type === 'codex_signins')?.state as { rotate: boolean; signIns: { id: string; who?: string }[] };
    check('the setup gets the list with whose each is, and the switch', state?.rotate === true && state.signIns.length === 2 && state.signIns[1].who === 'someone@example.test · Team', state);
    m.codexLimits({ primary: { usedPercent: 100, resetsAt: nowS() + 3600 }, secondary: null, rateLimitReachedType: 'rate_limit_reached' }, cs.OWN_LOGIN);
    check('the own login at its limit: the further sign-in runs now', cs.activeCodexSignIn() === second);
    const rows = m.usageCodex?.signIns ?? [];
    check('the usage lists both, the further one running', rows.length === 2 && rows[0].limitedUntil !== undefined && rows[1].active && m.usageCodex?.signIn === 'Team seat', m.usageCodex);
    const limitsFile = path.join(dir, 'accounts', 'main', 'limits.json');
    check('no limit of the plan counted: the bots go on', !fs.existsSync(limitsFile) || !fs.readFileSync(limitsFile, 'utf8').includes('"codex"'));
    m.noteCodexSignIn(bots.findBot('cody'), 'cody');
    const line = readHistory('cody').at(-1);
    check('the chat says so at its next turn, with the names', line?.role === 'event' && /Codex now runs on the sign-in "Team seat"/.test(line.text) && /own sign-in/.test(line.text), line);
    m.codexLimits({ primary: { usedPercent: 40, resetsAt: nowS() + 9000 }, secondary: null, rateLimitReachedType: null }, second);
    check('the further sign-in\'s report shows in the bars', m.usageCodex?.status === 'allowed' && m.usageCodex.signIn === 'Team seat');
    m.codexLimits({ primary: { usedPercent: 30, windowDurationMins: 10080, resetsAt: nowS() + 9000 }, secondary: null, rateLimitReachedType: null }, second);
    check('a plan with only a week: shown as the week, not as 5 hours', !m.usageCodex?.fiveHour && m.usageCodex?.sevenDay?.utilization === 0.3, m.usageCodex);
    m.handle({ type: 'codex_signins_save', change: { remove: second } }, 'c1');
    check('removed: back on the own login, its folder gone', cs.codexSignInList().length === 1 && cs.activeCodexSignIn() === cs.OWN_LOGIN && !fs.existsSync(cs.signInHome(second)));
    check('… and the own threads, skills and instructions are all still there', fs.existsSync(path.join(ownHome, 'sessions', '2026', '12', 'rollout-thread-1.jsonl'))
        && fs.existsSync(path.join(ownHome, 'skills')) && fs.existsSync(path.join(ownHome, 'AGENTS.md')));
    cs.stopCodexSignInTimers();
});

// ---- the session: a Codex turn at its sign-in's limit runs again once on the free one, in the same thread
{
    const { BotSession, newTurn } = await import('./session.ts');
    const { CodexRun } = await import('./codex.ts');
    await inAccount('main', async () => {
        const plus = cs.addCodexSignIn('Plus', cs.pendingHome(), {});
        cs.setCodexRotate(true);
        const bot = { id: 'cody', name: 'Cody', role: '', folder, model: 'codex', tone: '', avatar: '', approval: 'never', machine: 'workstation', sessionId: 'codex:t-1', createdAt: '', updatedAt: '' };
        const none = () => undefined;
        const switches: string[][] = [];
        const done: unknown[] = [];
        const hooks = { background: none, context: none, started: none, discarded: none, delta: none, tool: none, toolResult: none, done: (_s: unknown, _t: unknown, r: unknown) => done.push(r), state: none, error: none,
            account: none, usage: none, approval: none, tools: none, engineTools: () => [], codexLimits: none, codexSignInSwitch: (...a: string[]) => switches.push(a) };
        const s = new BotSession(bot as never, hooks as never);
        const resent: (string | undefined)[] = [];
        const run = new CodexRun({} as never);
        run.send = async (_c, st) => { resent.push(st.threadId); };
        run.close = () => undefined;
        const turn = newTurn({ chatId: 'cody', from: 'me', text: 'hi', content: 'hi' });
        Object.assign(s, { other: run, otherEngine: 'codex', active: turn, turnStart: Date.now() });
        const target = (s as unknown as { engineTarget(e: string): { done(error?: string): void } }).engineTarget('codex');
        target.done('You\'ve hit your usage limit. Try again later.');
        check('the turn at the limit: the account moves on, the turn runs again there in the same thread', cs.activeCodexSignIn() === plus && resent.join() === 't-1' && done.length === 0, { active: cs.activeCodexSignIn(), resent, done });
        check('… and the chat hears from whom to whom', switches.length === 1 && switches[0].join() === `cody,${cs.OWN_LOGIN},${plus}`, switches);
        run.signIn = plus;
        target.done('You\'ve hit your usage limit. Try again later.');
        check('a second limit in the same turn: no second round, the turn ends with the error', resent.length === 1 && done.length === 1, { resent, done: done.length });
        cs.setCodexRotate(false);
        cs.removeCodexSignIn(plus);
        cs.stopCodexSignInTimers();
    });
}

// ---- the device code runs in the folder it is given
const fakeCli = path.join(folder, 'fake-codex-login.mjs');
const seenHome = path.join(folder, 'seen-home.txt');
fs.writeFileSync(fakeCli, `import fs from 'node:fs'; fs.writeFileSync(process.argv[2], process.env.CODEX_HOME ?? 'none'); console.log('visit https://example.test/device and enter code AB12-CD34');`);
const home = path.join(folder, 'pending-home');
fs.mkdirSync(home);
const reports: { state: string; code?: string }[] = [];
await inAccount('main', () => new Promise<void>((resolve) => {
    startCodexHomeLogin(home, (r) => { reports.push(r); if (r.state === 'done' || r.state === 'failed') resolve(); }, () => [process.execPath, [fakeCli, seenHome]]);
}));
check('the sign-in runs with the further sign-in\'s CODEX_HOME', fs.readFileSync(seenHome, 'utf8') === home);
check('… and reports the code, then done', reports[0]?.state === 'code' && reports[0].code === 'AB12-CD34' && reports.at(-1)?.state === 'done', reports);

check('frames: the change passes, a bad one not', checkClientFrame({ type: 'codex_signins_save', change: { add: { label: 'x' } } }).ok
    && checkClientFrame({ type: 'codex_signins_save', change: { cancelAdd: true, rotate: false } }).ok
    && checkClientFrame({ type: 'codex_signins' }).ok
    && !checkClientFrame({ type: 'codex_signins_save', change: { rotate: 'yes' } }).ok);

cs.stopCodexSignInTimers();
for (const d of [dir, ownHome, folder, process.env.CLAUDE_CONFIG_DIR!]) try { removeTree(d); } catch { /* left for the system's temp cleanup */ }
if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
console.log('all ok');
process.exit(0);
