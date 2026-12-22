// Tests for a question with no text before it:  node local/src/ask-text.test.ts
// The card alone does not explain a question ("the post above" with no post in the chat): it goes back with the
// request to explain first (2026-12-15); twice, since bots answered the first refusal with an explanation in their
// thinking, which the user does not see (2026-12-20). The third question without text goes through, so a bot never
// loops on it.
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

const first = askGate('', 0, 0);
check('no text in the turn: the question goes back', first.message !== null && first.refused === 1 && /write a normal reply text/.test(first.message ?? ''), first);
check('… without the note on thinking yet', !/thinking is not shown/.test(first.message ?? ''));
const second = askGate('', first.mark, first.refused);
check('asked again without text: goes back once more, saying thinking is not shown', second.message !== null && second.refused === 2 && /thinking is not shown/.test(second.message ?? ''), second);
const third = askGate('', second.mark, second.refused);
check('the third time without text: it goes through', third.message === null && third.refused === 0, third);
check('text after a refusal: the question goes out', askGate('Here is the draft: "Hi Alex, I can adjust the price for you."', first.mark, first.refused).message === null);

// An explanation the bot wrote into its thinking instead of the chat goes above the card (2026-12-21)
const thought = 'The comparison is built and tested; it stays switched off per bridge, so a push changes nothing yet.';
const promoted = askGate('', 0, 0, `  ${thought}\n`);
check('no text, but an explanation in the thinking: it goes out with that text above the card', promoted.message === null && promoted.promote === thought && promoted.refused === 0, promoted);
check('… text before it counts first, the thinking is not added', askGate('I put the announcement into the draft, here it is.', 0, 0, thought).promote === undefined);
check('… a few characters of thinking are no explanation', askGate('', 0, 0, 'Okay.').message !== null);
check('… a long train of thought is not shown: the question goes back', askGate('', 0, 0, 'x '.repeat(2000)).message !== null);

const explained = 'I put the announcement into the draft; here it is: "Self-employed with AI agents starts on 5 January."';
const ok = askGate(explained, 0, 0);
check('text before it: the question goes out', ok.message === null && ok.mark === explained.length, ok);
check('a second question right after, no new text: goes back', askGate(explained, ok.mark, 0).message !== null);
check('… after new text: goes out', askGate(`${explained}\n\nThe name is set; one more thing about the date.`, ok.mark, 0).message === null);
check('a few characters are no explanation', askGate('Okay.\n\n', 0, 0).message !== null);
check('a text started anew (mark past its end) counts from its start', askGate(explained, 9999, 0).message === null);

console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
