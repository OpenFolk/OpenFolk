// Tests for a question with no text before it:  node local/src/ask-text.test.ts
// The card alone does not explain a question ("the post above" with no post in the chat): it goes back once with the
// request to explain first; asked again without text it goes through, so a bot never loops on it (2026-12-15).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-ask-text-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-ask-text-claude-'));
process.env.MACHINE_NAME = 'workstation';
const { askGate } = await import('./session.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const first = askGate('', 0, false);
check('no text in the turn: the question goes back', first.message !== null && first.refused && /write in the chat/.test(first.message ?? ''), first);
const again = askGate('', first.mark, first.refused);
check('asked again without text: it goes through', again.message === null && !again.refused, again);

const explained = 'I put the announcement into the draft; here it is: "Self-employed with AI agents starts on 5 January."';
const ok = askGate(explained, 0, false);
check('text before it: the question goes out', ok.message === null && ok.mark === explained.length, ok);
check('a second question right after, no new text: goes back', askGate(explained, ok.mark, false).message !== null);
check('… after new text: goes out', askGate(`${explained}\n\nThe name is set; one more thing about the date.`, ok.mark, false).message === null);
check('a few characters are no explanation', askGate('Okay.\n\n', 0, false).message !== null);
check('a text started anew (mark past its end) counts from its start', askGate(explained, 9999, false).message === null);

console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
