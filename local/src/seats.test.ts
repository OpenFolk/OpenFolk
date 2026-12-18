// Several Claude sign-ins (seats), 2026-12-17:  node local/src/seats.test.ts
// The usage credits of a sign-in (a Team seat's "extra usage"): read from Claude's rate limit reports into
// Usage.overage, a turn on them adds its cost to the month's sum, a limit says why the credits did not carry on, and
// get_usage tells it. The 5-hour windows' highest fill and the limits that stopped the bots are logged, so a month
// shows how often a smaller plan's 5-hour limit would have struck. All of it per account: every account signs in
// with a seat of its own.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-seats-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-seats-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = '';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-seats-folder-'));
process.env.ALLOWED_ROOTS = folder;

const { inAccount } = await import('./store.ts');
const overage = await import('./overage.ts');
const log = await import('./limit-log.ts');
const bots = await import('./bots.ts');
const { BotManager } = await import('./agent.ts');
const { usageReport } = await import('./usage-report.ts');
const { claudeEnv } = await import('./engine-home.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const nowS = () => Math.floor(Date.now() / 1000);

// ---- reading the reports
check('a report without credit fields: nothing', overage.overageOf({}) === undefined);
check('a personal plan (not provisioned): no reason to tell', overage.overageOf({ overageStatus: 'rejected', overageDisabledReason: 'overage_not_provisioned' })?.reason === undefined);
const on = overage.overageOf({ isUsingOverage: true, overageStatus: 'allowed', overageResetsAt: 123 });
check('on the credits', on?.active === true && on.status === 'allowed' && on.resetsAt === 123, on);
check('used up: reason empty', overage.overageOf({ overageStatus: 'rejected', overageDisabledReason: 'out_of_credits' })?.reason === 'empty');
check('not allowed for the member: reason off', overage.overageOf({ overageStatus: 'rejected', overageDisabledReason: 'member_zero_credit_limit' })?.reason === 'off');
check('a report silent on credits keeps the last state', overage.overageOf({}, on)?.active === true);

// ---- the month's sum, per account
inAccount('main', () => overage.noteOverageCost(1.25));
inAccount('main', () => overage.noteOverageCost(0.5));
inAccount('work', () => overage.noteOverageCost(3));
check('the month\'s sum per account', inAccount('main', () => overage.overageSpentThisMonth()) === 1.75 && inAccount('work', () => overage.overageSpentThisMonth()) === 3);
inAccount('main', () => overage.noteOverageCost(0));
check('nothing for a turn without cost', inAccount('main', () => overage.overageSpentThisMonth()) === 1.75);

// ---- the log of the windows, per account
const end = nowS() + 3 * 3600;
inAccount('main', () => {
    log.noteFiveHour('claude', { utilization: 0.3, resetsAt: end });
    log.noteFiveHour('claude', { utilization: 0.7, resetsAt: end + 20 });
    log.noteFiveHour('claude', { utilization: 0.5, resetsAt: end });
    log.noteFiveHour('claude', { utilization: 0.2, resetsAt: end - 5 * 3600 });
    log.noteFiveHour('claude', { utilization: 0.9 });
});
const month = new Date(end * 1000).toISOString().slice(0, 7);
const mainLog = inAccount('main', () => log.limitLogOf('claude', month));
check('one entry per window, its highest fill, a report without reset time ignored', mainLog.windows.length === 2 && mainLog.windows[0].peak === 0.7, mainLog);
check('the other account has none', inAccount('work', () => log.limitLogOf('claude', month)).windows.length === 0);
check('the window of a report', log.windowOf('five_hour') === 'five_hour' && log.windowOf('seven_day_opus') === 'seven_day' && log.windowOf(undefined) === 'other');

// ---- the bot manager: credits and limits from the turns' reports
inAccount('main', () => bots.saveBot({ id: 'ada', name: 'Ada', role: '', folder, tone: '', avatar: '', approval: 'never', machine: 'workstation', model: 'opus' }));
type Info = { status: string; resetsAt?: number; rateLimitType?: string; isUsingOverage?: boolean; overageStatus?: string; overageDisabledReason?: string; unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }> };
type Inner = {
    updateAgents: (o: string[]) => void; usage: (info: Info) => void; usageClaude?: { status: string; overage?: { active: boolean; reason?: string; spentMonthUsd?: number } };
    done: (s: unknown, turn: unknown, e: Record<string, unknown>) => void; runRoutine: (r: unknown) => void;
};
const sent: { type: string; usage?: unknown }[] = [];
const m = inAccount('main', () => new BotManager((f: { type: string }) => { sent.push(f); }) as unknown as Inner);
m.runRoutine = () => undefined;
inAccount('main', () => {
    m.updateAgents(['workstation']);
    m.usage({ status: 'allowed', unifiedWindows: { five_hour: { utilization: 0.97, resetsAt: end + 3600 } } });
    check('a plan without credits: no overage in the usage', m.usageClaude?.overage === undefined, m.usageClaude);
    m.usage({ status: 'allowed', isUsingOverage: true, overageStatus: 'allowed', unifiedWindows: { five_hour: { utilization: 1, resetsAt: end + 3600 } } });
    check('on the credits: the usage says so, with the month\'s sum', m.usageClaude?.overage?.active === true && m.usageClaude.overage.spentMonthUsd === 1.75, m.usageClaude);
    const s = { bot: bots.findBot('ada')!, model: 'opus', key: 'ada' };
    const turn = { chatId: 'ada', from: 'me', hop: 0, chain: [] };
    m.done(s, turn, { text: 'ok', tools: [], attachments: [], durationMs: 1, costUsd: 2, subscription: true });
    check('a turn on the credits adds its cost', overage.overageSpentThisMonth() === 3.75 && m.usageClaude?.overage?.spentMonthUsd === 3.75, m.usageClaude);
    m.done(s, turn, { text: 'ok', tools: [], attachments: [], durationMs: 1, costUsd: 2, subscription: false });
    check('a turn on the API key does not', overage.overageSpentThisMonth() === 3.75);
    m.usage({ status: 'rejected', resetsAt: end + 3600, rateLimitType: 'five_hour', isUsingOverage: false, overageStatus: 'rejected', overageDisabledReason: 'out_of_credits' });
    check('credits used up at the limit: the reason in the usage', m.usageClaude?.status === 'rejected' && m.usageClaude.overage?.reason === 'empty', m.usageClaude);
    const l = log.limitLogOf('claude', new Date((end + 3600) * 1000).toISOString().slice(0, 7));
    check('the limit that stopped the bots is logged with its window, once', l.hits.length === 1 && l.hits[0].window === 'five_hour', l.hits);
    check('the 5-hour window\'s peak from the turns\' reports', l.windows.some((w) => w.peak === 1), l.windows);
    m.usage({ status: 'rejected', resetsAt: end + 3600, rateLimitType: 'five_hour' });
    check('… not again while it lasts, and the credits\' state stays', log.limitLogOf('claude', new Date((end + 3600) * 1000).toISOString().slice(0, 7)).hits.length === 1 && m.usageClaude?.overage?.reason === 'empty');

    const report = usageReport({ botIds: null, month: new Date().toISOString().slice(0, 7), names: { bot: (id: string) => id, chat: (id: string) => id, routine: (id: string) => id } as never, quota: m.usageClaude as never });
    check('get_usage: the credits\' state and sum', /usage credits of this sign-in: not usable \(out_of_credits\); this month about \$3\.75/.test(report), report);
    check('get_usage: the 5-hour windows and the limits', /Claude 5-hour windows/.test(report) && /62\.5 %/.test(report) && /limits that stopped the bots: 1 \(5-hour 1, weekly 0\)/.test(report), report);
});

// ---- each account signs in with its own seat
const mainDir = inAccount('main', () => claudeEnv().CLAUDE_CONFIG_DIR);
const workDir = inAccount('work', () => claudeEnv().CLAUDE_CONFIG_DIR);
check('another account has a sign-in folder of its own', !!workDir && workDir !== mainDir && workDir.includes(path.join('accounts', 'work')), { mainDir, workDir });

if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
console.log('all ok');
process.exit(0);
