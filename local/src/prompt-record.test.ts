// Tests for the record of a Claude conversation's prompt (prompt-record.ts):  node local/src/prompt-record.test.ts
// Blocks and knowledge entries kept as hashes, what changed since, the order of the knowledge index not counting as a
// change, and the oldest records going once there are too many.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-prompt-record-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = '';
const r = await import('./prompt-record.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const index = 'Knowledge of the folder:\n- deploy-steps (workstyle): How to deploy\n- old-name (note): Something\n- … and 12 more, read_knowledge lists them all.';
const state = { base: 'You are Ada.\n\nAnswer briefly.\n\nRules:\n- no secrets', knowledge: index, title: 'Release', thrifty: false };
const rec = r.recordOf(state, new Date('2026-12-15T10:00:00Z'));
check('blocks and entries as hashes, not text', rec.blocks.length === 3 && rec.facts.length === 2 && !JSON.stringify(rec).includes('Ada') && !JSON.stringify(rec).includes('deploy'), rec);
check('the "… and N more" line is no entry', r.factsOf(index).length === 2);
check('nothing changed: no change', r.promptChange(rec, state) === null);

const reordered = { ...state, knowledge: 'Knowledge of the folder:\n- old-name (note): Something\n- deploy-steps (workstyle): How to deploy\n- … and 13 more, read_knowledge lists them all.' };
check('another order of the knowledge index and another count: no change', r.promptChange(rec, reordered) === null);

const added = r.promptChange(rec, { ...state, knowledge: `${index}\n- new-fact (project): Fresh` });
check('a new entry of the knowledge index', added?.facts.join() === '- new-fact (project): Fresh' && !added.blocks.length && added.title === undefined, added);

const tone = r.promptChange(rec, { ...state, base: 'You are Ada.\n\nAnswer in rhymes.\n\nRules:\n- no secrets' });
check('a changed paragraph: the new one, and that one is gone', tone?.blocks.join() === 'Answer in rhymes.' && tone.gone === 1, tone);

const renamed = r.promptChange(rec, { ...state, title: 'Release 2', thrifty: true });
check('title and thrifty mode', renamed?.title === 'Release 2' && renamed.thrifty === true && !renamed.blocks.length, renamed);

r.saveRecord('ada~c1', rec);
check('kept per chat', JSON.stringify(r.readRecord('ada~c1')) === JSON.stringify(rec));
r.forgetRecord('ada~c1');
check('forgotten', r.readRecord('ada~c1') === undefined);

for (let i = 0; i < 502; i++) r.saveRecord(`bot~${i}`, { ...rec, at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString() });
check('at most 500, the oldest go', r.readRecord('bot~0') === undefined && r.readRecord('bot~1') === undefined && r.readRecord('bot~2') !== undefined && r.readRecord('bot~501') !== undefined);

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
