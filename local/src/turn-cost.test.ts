// Tests for the cost of one Claude turn out of the CLI's running total:  node local/src/turn-cost.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cost-'));
process.env.ROUTINES_FILE ??= 'off';
const { turnCost } = await import('./session.ts');

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`);
    if (!ok) failures++;
};
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-9;

check('a new session: its first total is the turn', near(turnCost('s1', 0.4, false), 0.4));
check('the next turn of the process: only what it added', near(turnCost('s1', 0.7, false), 0.3));
// the process stopped after its idle time; the next one resumes and starts from the transcript's total
check('resumed: not the chat\'s whole cost again', near(turnCost('s1', 0.75, true), 0.05));
check('a /clear resets the total: the new total is the turn', near(turnCost('s1', 0.02, true), 0.02));
check('resumed without a total seen (another machine): no cost rather than a wrong one', turnCost('s2', 389.94, true) === undefined);
check('… the turn after it counts again', near(turnCost('s2', 390.1, true), 0.16));
check('no total reported: none', turnCost('s3', undefined, false) === undefined);
check('the totals stay on this machine', fs.existsSync(path.join(process.env.DATA_DIR!, 'session-costs.json')));

if (failures) process.exit(1);
