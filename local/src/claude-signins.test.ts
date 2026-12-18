// Several Claude sign-ins of one account and the key fallback per account (decided by the user, 2026-12-17):
//   node local/src/claude-signins.test.ts
// A further sign-in of the same person comes as a token of `claude setup-token`, kept in a private file of the account,
// never sent back. With "rotate" on (off by default) the sessions go on on the next free own sign-in at a limit, the
// chat says so, and come back once the limit is reset; with all at their limits they stay on the last (its credits,
// then the key). Another account never sees or uses them. Every account has its own key fallback: the owner on the
// machine's key and rules, any other on its own key with its own daily and monthly cap.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-signins-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-signins-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = '';
delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-signins-folder-'));
process.env.ALLOWED_ROOTS = folder;

const { inAccount } = await import('./store.ts');
const si = await import('./claude-signins.ts');
const fallback = await import('./key-fallback.ts');
const machine = await import('./machine-settings.ts');
const { accountAuth, claudeEnv } = await import('./engine-home.ts');
const { KEY_VAR } = await import('./auth.ts');
const { checkClientFrame } = await import('./frames.ts');
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { BotManager } = await import('./agent.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const nowS = () => Math.floor(Date.now() / 1000);
const throws = (fn: () => unknown) => { try { fn(); return ''; } catch (e) { return (e as Error).message; } };

// placeholders in the token's shape, no real credentials
const TOKEN_B = 'sk-ant-oat01-test-only-not-a-real-token-bbbbbbbb';
const TOKEN_C = 'sk-ant-oat01-test-only-not-a-real-token-cccccccc';
const changes: { account: string; reason: string; from?: string; to: string }[] = [];
si.onSignInChange((c) => changes.push(c));

// ---- adding, per account
let second = '';
inAccount('main', () => {
    check('one sign-in to start with: the own login, rotate off', si.signInList().length === 1 && !si.rotateOn() && si.activeSignIn() === si.OWN_LOGIN);
    check('not a token: refused', throws(() => si.addSignIn('Team', 'hello')).includes('setup-token'));
    second = si.addSignIn('Team seat', TOKEN_B);
    check('a token of setup-token: added after the own login', si.signInList().map((x) => x.label).join() === ',Team seat');
    check('the same one again: refused', throws(() => si.addSignIn('Again', TOKEN_B)).includes('there already'));
    const stored = fs.readFileSync(path.join(dir, 'accounts', 'main', 'claude-signins.json'), 'utf8');
    check('the token is not in the list file', !stored.includes(TOKEN_B));
    check('… but in a file of its own', si.signInToken(second) === TOKEN_B);
    check('added, rotate still off: the own login runs', si.activeSignIn() === si.OWN_LOGIN && !('CLAUDE_CODE_OAUTH_TOKEN' in claudeEnv()));
});
inAccount('work', () => {
    check('another account sees none of them', si.signInList().length === 1 && si.signInToken(second) === '');
    check('… and cannot switch to them', si.activeSignIn() === si.OWN_LOGIN);
});

// ---- the switch at the limit and back
inAccount('main', () => {
    si.setRotate(true);
    check('rotate on: still the own login first', si.activeSignIn() === si.OWN_LOGIN && changes.at(-1)?.reason === 'rotate_on');
    const moved = si.signInLimit(si.OWN_LOGIN, nowS() + 1);
    check('the own login at its limit: on to the further one', moved && si.activeSignIn() === second && changes.at(-1)?.reason === 'limit' && changes.at(-1)?.from === si.OWN_LOGIN, changes.at(-1));
    const env = claudeEnv();
    check('the process gets its token, nothing else changes', env.CLAUDE_CODE_OAUTH_TOKEN === TOKEN_B && !(KEY_VAR in env) && accountAuth() === 'subscription');
    check('on the API key no token goes along', !('CLAUDE_CODE_OAUTH_TOKEN' in (machine.saveAnthropicKey('sk-ant-machine-test'), claudeEnv('apikey'))));
    check('the other own sign-in counts as free', si.otherSignInFree(second) === false && si.otherSignInFree(si.OWN_LOGIN) === true);
});
await new Promise((r) => setTimeout(r, 2300));
inAccount('main', () => {
    check('its limit is reset: back on the own login, told', si.activeSignIn() === si.OWN_LOGIN && changes.at(-1)?.reason === 'reset' && changes.at(-1)?.to === si.OWN_LOGIN, changes.at(-1));
    si.signInLimit(si.OWN_LOGIN, nowS() + 3600);
    si.signInLimit(second, nowS() + 1800);
    check('all at their limits: stays on the last active (its credits, then the key)', si.activeSignIn() === second, si.activeSignIn());
    si.setRotate(false);
    check('rotate off: the own login again, the limits forgotten', si.activeSignIn() === si.OWN_LOGIN && si.limitedUntil(second) === undefined);
});

// ---- the key fallback per account
machine.saveMachineSettings({ claudeAuth: 'both', claudeKeyBudgetUsd: 0 });
inAccount('work', () => {
    fallback.subscriptionLimit('rejected', nowS() + 600);
    check('another account without its own key fallback: stays on its subscription', !fallback.claudeOnKey() && accountAuth() === 'subscription');
    si.saveAccountAnthropicKey('sk-ant-work-test');
    si.saveAccountKeyRules({ fallback: true, budgetDayUsd: 2, budgetMonthUsd: 3 });
    fallback.subscriptionLimit('rejected', nowS() + 600);
    const env = claudeEnv();
    check('with its own: on its own key, never the machine\'s', fallback.claudeOnKey() && accountAuth() === 'apikey' && env[KEY_VAR] === 'sk-ant-work-test', env[KEY_VAR]);
    fallback.keyTurnCost(1.5);
    check('its spending counts in its own part', fallback.spentToday() === 1.5 && fs.existsSync(path.join(dir, 'accounts', 'work', 'claude-key-spent.json')));
    fallback.keyTurnCost(0.75);
    check('its daily cap: back to its subscription', !fallback.claudeOnKey() && fallback.keyFallbackState().budgetReached);
});
inAccount('main', () => {
    check('the owner is not moved by it', !fallback.claudeOnKey() && fallback.spentToday() === 0 && accountAuth() === 'subscription');
    fallback.subscriptionLimit('rejected', nowS() + 600);
    check('the owner on the machine\'s key by the machine settings', fallback.claudeOnKey() && claudeEnv()[KEY_VAR] === 'sk-ant-machine-test');
    fallback.resetKeyFallback();
});

// ---- the bot manager: a limit moves the account on, the chat says so, the setup gets no secret
type Info = { status: string; resetsAt?: number; rateLimitType?: string; signIn?: string; chatId?: string; isUsingOverage?: boolean; unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }> };
type Inner = {
    usage: (info: Info) => void; usageClaude?: { status: string; signIns?: { id: string; active: boolean; limitedUntil?: number; usage?: { status: string } }[] };
    noteSignIn: (bot: unknown, chatId: string) => void; handle: (f: unknown, cid: string) => void; updateAgents: (o: string[]) => void; runRoutine: (r: unknown) => void;
};
const sent: { type: string; state?: unknown; usage?: unknown }[] = [];
inAccount('main', () => {
    bots.saveBot({ id: 'ada', name: 'Ada', role: '', folder, tone: '', avatar: '', approval: 'never', machine: 'workstation', model: 'opus' });
    const m = new BotManager((f: { type: string }) => { sent.push(f); }) as unknown as Inner;
    m.updateAgents(['workstation']);
    m.runRoutine = () => undefined;
    m.handle({ type: 'claude_signins_save', change: { rotate: true } }, 'c1');
    const state = sent.findLast((f) => f.type === 'claude_signins')?.state as { rotate: boolean; signIns: unknown[]; ownKey?: unknown };
    check('the setup gets the list and the switch, the owner no key part', state?.rotate === true && state.signIns.length === 2 && state.ownKey === undefined, state);
    m.usage({ status: 'rejected', resetsAt: nowS() + 3600, rateLimitType: 'five_hour', chatId: 'ada' });
    check('the own login at its limit: the further sign-in runs now', si.activeSignIn() === second);
    const line = readHistory('ada').at(-1);
    check('… and the chat says so, with the names', line?.role === 'event' && /Team seat/.test(line.text) && /own sign-in/.test(line.text) && /reached its limit/.test(line.text), line);
    const rows = m.usageClaude?.signIns ?? [];
    check('the usage lists both, each with its own state', rows.length === 2 && rows[0].limitedUntil !== undefined && rows[0].usage?.status === 'rejected' && rows[1].active, rows);
    const limitsFile = path.join(dir, 'accounts', 'main', 'limits.json');
    check('no limit of the plan counted: the bots go on', !fs.existsSync(limitsFile) || !fs.readFileSync(limitsFile, 'utf8').includes('"claude"'));
    m.usage({ status: 'allowed', signIn: second, unifiedWindows: { five_hour: { utilization: 0.2, resetsAt: nowS() + 9000 } } });
    check('the further sign-in\'s report shows in the bars', m.usageClaude?.status === 'allowed' && m.usageClaude.signIns?.[1].usage?.status === 'allowed');
    // a chat whose last turn ran on the own login hears it at its next turn
    bots.saveBot({ id: 'bea', name: 'Bea', role: '', folder, tone: '', avatar: '', approval: 'never', machine: 'workstation', model: 'opus' });
    si.setRotate(false);
    m.noteSignIn(bots.findBot('bea'), 'bea');
    si.setRotate(true);
    si.signInLimit(si.OWN_LOGIN, nowS() + 3600);
    m.noteSignIn(bots.findBot('bea'), 'bea');
    check('another chat says it at its next turn', /now runs on the sign-in "Team seat"/.test(readHistory('bea').at(-1)?.text ?? ''), readHistory('bea').at(-1));

    // on paid credits while another own sign-in is free: that one first (credits come after the own sign-ins)
    si.setRotate(false);
    si.setRotate(true);
    m.usage({ status: 'allowed', isUsingOverage: true, chatId: 'ada', unifiedWindows: { five_hour: { utilization: 1, resetsAt: nowS() + 3600 } } });
    check('the own login on its credits, another free: on to that one, said so', si.activeSignIn() === second && /paid usage credits/.test(readHistory('ada').at(-1)?.text ?? ''), readHistory('ada').at(-1));
    m.usage({ status: 'allowed', isUsingOverage: true, signIn: second, chatId: 'ada', unifiedWindows: { five_hour: { utilization: 1, resetsAt: nowS() + 1800 } } });
    check('the last free one on its credits: stays there, the credits carry on', si.activeSignIn() === second, si.activeSignIn());
    m.handle({ type: 'claude_signins_save', change: { add: { label: 'Third', token: TOKEN_C } } }, 'c1');
    check('a token from the setup: added', si.signInList().length === 3);
    check('no token in anything sent', !JSON.stringify(sent).includes(TOKEN_B) && !JSON.stringify(sent).includes(TOKEN_C));
    const errors: unknown[] = [];
    try { m.handle({ type: 'claude_signins_save', change: { key: { fallback: true } } }, 'c1'); } catch (e) { errors.push((e as Error).message); }
    check('the owner cannot set an account key: the machine settings are his', errors.length === 1 || sent.some((f) => f.type === 'error'), errors);
    si.stopSignInTimers();
});
inAccount('work', () => {
    const m = new BotManager((f: { type: string }) => { sent.push(f); }) as unknown as Inner;
    m.handle({ type: 'claude_signins' }, 'c2');
    const state = sent.findLast((f) => f.type === 'claude_signins')?.state as { signIns: unknown[]; ownKey?: { stored: boolean; fallback: boolean; budgetDayUsd: number; budgetMonthUsd: number } };
    check('another account: its own list and its own key part, the key not sent', state.signIns.length === 1 && state.ownKey?.stored === true && state.ownKey.fallback && state.ownKey.budgetMonthUsd === 3
        && !JSON.stringify(state).includes('sk-ant-work-test'), state);
});

check('frames: the change passes, a bad one not', checkClientFrame({ type: 'claude_signins_save', change: { add: { label: 'x', token: TOKEN_B } } }).ok
    && checkClientFrame({ type: 'claude_signins_save', change: { key: { budgetMonthUsd: 120, rule: 'warning' } } }).ok
    && !checkClientFrame({ type: 'claude_signins_save', change: { key: { rule: 'never' } } }).ok);

si.stopSignInTimers();
if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
console.log('all ok');
process.exit(0);
