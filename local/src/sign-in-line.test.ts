// Tests for the line on the Claude sign-in in the prompt (2026-12-10):  node local/src/sign-in-line.test.ts
// A bot asked about a sign-out guessed at causes; now it knows what it runs on: the machine's subscription (with its
// folder), an API key, Langdock, or an account's own sign-in. Each says it signs nobody in or out and where to look.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-signin-'));
process.env.ROUTINES_FILE ??= 'off';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-signin-claude-'));
process.env.CLAUDE_CONFIG_DIR = dir;
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
const { signInLine } = await import('./session.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const slashed = dir.split(String.fromCharCode(92)).join('/');
const sub = signInLine('subscription');
check('subscription: the machine\'s sign-in with its folder, shared with Claude Code', sub.includes('subscription') && sub.includes(slashed) && sub.includes('Claude Code'), sub);
check('… signs nobody out, points to the settings, no guessing', sub.includes('cannot sign anyone in or out') && sub.includes('Setup › AI providers') && sub.includes('do not guess'), sub);
check('API key: says so', signInLine('apikey').includes('API key') && !signInLine('apikey').includes(slashed));
check('Langdock: says so', signInLine('langdock').includes('Langdock'));

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
