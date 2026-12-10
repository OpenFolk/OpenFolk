// Tests for the check of model values (#88):  node local/src/valid-model.test.ts
// Cursor offers ids with parameters in brackets; they must pass, strings with spaces, quotes or shell characters not.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-model-'));
process.env.ROUTINES_FILE ??= 'off';
const { validModel } = await import('./bots.ts');

let failed = 0;
const check = (name: string, ok: boolean): void => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
    if (!ok) failed++;
};

for (const m of ['sonnet', 'claude-opus-5-5[1m]', 'codex:gpt-x', 'cursor:auto',
    'cursor:gpt-6.2-sol[context=272k,reasoning=high,fast=false]',
    'cursor:gemini-4-neon[context=300k,reasoning_effort=high]',
    'cursor:grok-4.7[context=256k,reasoning_effort=high,fast=true]']) check(`accepted: ${m}`, validModel(m));

for (const m of ['', 'a b', 'x"y', "x'y", 'x;rm', 'x&y', 'x|y', 'x$(y)', '`x`', '-x', 'a'.repeat(81)]) check(`refused: ${JSON.stringify(m)}`, !validModel(m));

if (failed) {
    console.log(`${failed} failed`);
    process.exit(1);
}
console.log('all passed');
