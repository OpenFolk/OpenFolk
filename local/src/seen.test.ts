// Tests for the shared read state:  node local/src/seen.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-seen-'));
process.env.ROUTINES_FILE ??= 'off';
const { applySeen, loadSeen } = await import('./seen.ts');
const { snapshot, merge } = await import('./sync.ts');

let failures = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}`); if (!ok) failures++; };
const T1 = '2026-10-10T08:00:00.000Z';
const T2 = '2026-10-10T09:00:00.000Z';
const T3 = '2026-10-10T10:00:00.000Z';

let g = applySeen({ skool: { until: T1, updatedAt: T1 }, 'skool~ab12': { until: T1, updatedAt: T1 } });
check('new: both taken over and reported', Object.keys(g).length === 2 && loadSeen().skool.until === T1);
g = applySeen({ skool: { until: T2, updatedAt: T2 }, 'skool~ab12': { until: T1, updatedAt: T1 } });
check('newer state wins, equal one is not reported again', Object.keys(g).join() === 'skool' && loadSeen().skool.until === T2);
g = applySeen({ skool: { until: T1, updatedAt: T1 } });
check('older state changes nothing', Object.keys(g).length === 0 && loadSeen().skool.until === T2);
applySeen({ skool: { until: T2, unread: true, updatedAt: T3 } });
check('marked unread by hand stays with until', loadSeen().skool.unread === true && loadSeen().skool.until === T2);
g = applySeen({ '../x': { updatedAt: T3 }, anna: { until: 'yesterday', updatedAt: T3 }, bert: { updatedAt: 5 }, carl: null });
check('invalid chat ids and values dropped', Object.keys(g).length === 0);
applySeen({ bert: { until: T3, updatedAt: T3, foreign: 'x' } as never });
check('only known fields stored', JSON.stringify(loadSeen().bert) === JSON.stringify({ updatedAt: T3, until: T3 }));

// A phone's delayed request is moot once a device opened the chat after it came (a few seconds of clock skew allowed)
const { seenSince } = await import('./seen.ts');
applySeen({ dora: { until: '2026-10-10T10:00:05.000Z', updatedAt: '2026-10-10T10:00:05.000Z' } });
check('chat opened after the request: seen since', seenSince('dora', T3));
check('chat opened long before the request: not seen since', !seenSince('dora', '2026-10-10T10:05:00.000Z'));
check('a device clock a few seconds behind still counts', seenSince('dora', '2026-10-10T10:00:12.000Z'));
check('chat never opened: not seen since', !seenSince('emil', T1));
check('marked unread by hand: not seen since', !seenSince('skool', T1));

// A flag set by hand is kept and passed on; a newer state without it takes it away
applySeen({ fritz: { until: T1, flagged: true, updatedAt: '2026-10-10T11:00:00.000Z' } });
check('a flagged chat keeps its flag', loadSeen().fritz?.flagged === true);
applySeen({ fritz: { until: T3, updatedAt: '2026-10-10T11:00:01.000Z' } });
check('a newer state without the flag takes it away', loadSeen().fritz?.flagged === undefined);
applySeen({ fritz: { flagged: 'yes', updatedAt: '2026-10-10T11:00:02.000Z' } });
check('only true counts as a flag', loadSeen().fritz?.flagged === undefined);

// Single messages marked open or done (#117): kept and passed on, malformed ones dropped, done ones bounded
applySeen({ gina: { until: T1, marks: { a1: { state: 'open', ts: T1, text: 'x'.repeat(500) }, a2: { state: 'done', ts: T2, text: 'gone' }, a3: { state: 'later', ts: T1 }, a4: { state: 'open', ts: 'now' } }, updatedAt: '2026-10-10T12:00:00.000Z' } as never });
const gm = loadSeen().gina?.marks || {};
check('open and done marks kept, malformed ones dropped', Object.keys(gm).sort().join() === 'a1,a2' && gm.a1.state === 'open' && gm.a2.state === 'done');
check('an open mark keeps a bounded excerpt, a done one none', gm.a1.text?.length === 200 && gm.a2.text === undefined);
const many: Record<string, unknown> = { o1: { state: 'open', ts: T1 } };
for (let i = 0; i < 400; i++) many['d' + i] = { state: 'done', ts: new Date(Date.parse(T1) + i * 1000).toISOString() };
applySeen({ gina: { marks: many, updatedAt: '2026-10-10T12:00:01.000Z' } as never });
const gm2 = loadSeen().gina?.marks || {};
check('done marks bounded, the open one and the newest done ones stay', Object.keys(gm2).length === 300 && !!gm2.o1 && !!gm2.d399 && !gm2.d0);
applySeen({ gina: { updatedAt: '2026-10-10T12:00:02.000Z' } });
check('a newer state without marks takes them away', loadSeen().gina?.marks === undefined);

// Sync between machines via the snapshot
check('snapshot contains the read state', snapshot(false).seen?.skool?.updatedAt === T3);
const result = merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], seen: { anna: { until: T3, updatedAt: T3 } } });
check('snapshot of another machine: taken over and reported', result.seen && loadSeen().anna?.until === T3);

fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
