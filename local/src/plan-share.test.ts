// Tests for the share of the weekly quota on a plan:  node local/src/plan-share.test.ts
// The reported fill of a window is spread over the turns by weight: the bots' shares add up to it, a turn gets its
// share of the moment, an unknown window gives none, a new window starts from nothing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-plan-share-'));
const { noteWeek, planTurn, weekShares } = await import('./plan-share.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const week = (utilization: number, resetsAt = 2_000_000_000) => ({ utilization, resetsAt });

check('no window known: no share', planTurn('claude', 'ada', 1000, undefined) === undefined);
check('the first turn of a window carries the whole fill', planTurn('claude', 'ada', 1000, week(0.1)) === 10);
check('the next one its part of the fill of then', planTurn('claude', 'ben', 3000, week(0.2)) === 15);
noteWeek('claude', week(0.4));
let shares = weekShares({ claude: week(0.4) });
check('the bots add up to the reported fill, by weight', shares.ada?.claude === 10 && shares.ben?.claude === 30, shares);
check('Codex apart', weekShares({ codex: week(0.4) }).ada === undefined);
planTurn('codex', 'ada', 500, week(0.05));
shares = weekShares({ claude: week(0.4), codex: week(0.05) });
check('a bot on both plans: a share each', shares.ada?.claude === 10 && shares.ada?.codex === 5, shares);
check('a new window starts from nothing', Object.keys(weekShares({ claude: week(0.01, 2_000_604_800) })).length === 0);
check('nothing for no weight', planTurn('claude', 'ada', 0, week(0.4)) === undefined);

if (failures) {
    console.log(`\n${failures} FAILED`);
    process.exit(1);
}
console.log('\nall ok');
