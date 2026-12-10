// Tests for carrying the conversation over to a new engine:  node local/src/carry-over.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { HistoryEntry } from '../../shared/protocol.ts';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-carry-'));
process.env.ROUTINES_FILE ??= 'off';
const { carryOverText, CARRY_ENTRIES, markMovedSession, movedFrom, clearMoved, workTrail } = await import('./carry-over.ts');

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`);
    if (!ok) failures++;
};

const names = (from: string | undefined, botId: string | undefined, role: HistoryEntry['role']) => role === 'assistant' ? `bot ${botId}` : from === 'me' ? 'user' : String(from);
const entry = (id: string, role: HistoryEntry['role'], text: string, extra: Partial<HistoryEntry> = {}): HistoryEntry =>
    ({ id, role, text, ts: '2026-11-28T14:05:30.000Z', ...(role === 'assistant' ? { botId: 'fred' } : { from: 'me' }), ...extra });

const history = [
    entry('a', 'user', 'Please fix the header'),
    entry('b', 'event', 'Model: Claude Opus 5.5'),
    entry('c', 'assistant', 'Done, the header shows the short name'),
    entry('d', 'user', 'removed again', { deletedAt: '2026-11-28T14:06:00.000Z' }),
    entry('e', 'user', 'never read', { discardedAt: '2026-11-28T14:06:00.000Z' }),
    entry('f', 'user', 'Now the new message'),
    entry('g', 'user', 'queued behind it'),
];
const text = carryOverText(history, { current: 'f', from: 'Claude', names });
check('names the engine it ran on', text.includes('Claude'), text);
check('what the user and the bot said, with sender and time', text.includes('[2026-11-28 14:05] user: Please fix the header') && text.includes('bot fred: Done, the header shows the short name'), text);
check('no events, deleted or discarded messages', !text.includes('Model: Claude') && !text.includes('removed again') && !text.includes('never read'), text);
check('the job itself and what is queued behind it stay out', !text.includes('Now the new message') && !text.includes('queued behind it'), text);
check('nothing said yet: no preamble', carryOverText([entry('x', 'user', 'first')], { current: 'x', from: 'Codex', names }) === '');
check('without the job\'s entry the whole history counts', carryOverText(history, { from: 'Codex', names }).includes('queued behind it'));

const many = Array.from({ length: CARRY_ENTRIES + 10 }, (_, i) => entry(`m${i}`, 'user', `message ${i}`));
const last = carryOverText(many, { from: 'Codex', names });
check('only the newest messages', !last.includes('message 9\n') && last.includes(`message ${CARRY_ENTRIES + 9}`) && last.includes('message 10'), last.length);

const long = carryOverText([entry('l', 'assistant', 'x'.repeat(5000) + 'END')], { from: 'Codex', names });
check('a long message is shortened in the middle, its end kept', long.includes('[…]') && long.includes('END') && long.length < 3000, long.length);

const huge = carryOverText(Array.from({ length: 30 }, (_, i) => entry(`h${i}`, 'user', `${i} ` + 'y'.repeat(1900))), { from: 'Codex', names });
check('the whole stays within its budget, the newest kept', huge.length < 26_000 && huge.includes('] user: 29 ') && !huge.includes('] user: 0 '), huge.length);

// Moved to another machine without its session
const moved = carryOverText(history, { current: 'f', from: 'Codex', moved: true, names });
check('after a move: names the other machine, not a model switch', moved.includes('Codex') && /another machine|anderen Rechner/.test(moved) && moved.includes('Please fix the header'), moved);
markMovedSession('fred~abc', 'codex');
markMovedSession('anna', 'opencode');
check('the move is noted per chat', movedFrom('fred~abc') === 'codex' && movedFrom('anna') === 'opencode' && movedFrom('fred') === undefined);
clearMoved('fred~abc');
check('a new session clears only its own note', movedFrom('fred~abc') === undefined && movedFrom('anna') === 'opencode');

// Work trail: what the previous engine touched, without output
const tool = (id: string, name: string, summary: string, ok = true) => ({ id, name, summary, ok, result: 'SECRET OUTPUT' });
const worked = [
    entry('w1', 'user', 'Build the feature'),
    entry('w2', 'assistant', 'Reading first', { tools: [tool('t1', 'Read', 'C:/p/src/a.ts'), tool('t2', 'Read', 'C:/p/src/b.ts'), tool('t3', 'Bash', 'Run the tests', false)] }),
    entry('w3', 'assistant', 'Changed it', { tools: [tool('t4', 'Edit', 'C:/p/src/a.ts, C:/p/src/c.ts'), tool('t5', 'PowerShell', 'Typecheck'), tool('t6', 'Write', 'C:/p/x.ts', false), tool('t7', 'mcp__openfolk__send_file', 'report.pdf')] }),
    entry('w4', 'user', 'Now continue'),
];
const trail = workTrail(worked);
check('trail lists changed files, newest first, a failed write left out', trail.includes('- C:/p/src/a.ts') && trail.includes('- C:/p/src/c.ts') && !trail.includes('x.ts'), trail);
check('a file read and changed later counts as changed only', trail.indexOf('C:/p/src/a.ts') === trail.lastIndexOf('C:/p/src/a.ts') && trail.includes('- C:/p/src/b.ts'), trail);
check('commands with a failure marked, no output, no other tools', trail.includes('- Typecheck') && /- Run the tests \((failed|fehlgeschlagen)\)/.test(trail) && !trail.includes('SECRET OUTPUT') && !trail.includes('report.pdf'), trail);
const carried = carryOverText(worked, { current: 'w4', from: 'Claude', names });
check('the trail goes into the preamble before its end', carried.includes('- C:/p/src/c.ts') && carried.indexOf('C:/p/src/c.ts') < carried.lastIndexOf('['), carried);
check('no tools, no trail', workTrail(history) === '' && !carryOverText(history, { current: 'f', from: 'Claude', names }).includes('git status'));

console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
