// Tests for @ mentions:  node local/src/mention.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Bot } from '../../shared/protocol.ts';

// Own data folder: the prompt language and the known bots would otherwise come from the machine's local/data.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-mention-'));
process.env.ROUTINES_FILE ??= 'off';
const { delegationContext, mentioned, peopleContext, quoteContext } = await import('./agent.ts');

let failures = 0;
const check = (name: string, actual: unknown, expected: unknown) => {
    const ok = actual === expected;
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok ? '' : ` (is ${String(actual)}, expected ${String(expected)})`}`);
    if (!ok) failures++;
};

const bots = [
    { id: 'cloud', name: 'Cloud', role: 'Infrastructure' },
    { id: 'mail', name: 'Mail-Agent', role: '' },
] as Bot[];
const ids = (b: Bot[]) => b.map((x) => x.id).join(',');

check('by id', ids(mentioned('can @cloud help?', bots)), 'cloud');
check('by name, case-insensitive', ids(mentioned('@Mail-Agent please', bots)), 'mail');
check('several, order of the list', ids(mentioned('@mail and @cloud', bots)), 'cloud,mail');
check('@all hits everyone', ids(mentioned('@all please', bots)), 'cloud,mail');
check('an e-mail address is no mention of a known bot', ids(mentioned('mail@example.com', bots)), '');
check('unknown bot', ids(mentioned('@nobody', bots)), '');
// First names whose ids differ (hub, cloud, bruno): the name hits, whatever its case
const team = [{ id: 'hub', name: 'Hugo', role: '' }, { id: 'cloud', name: 'Carlo', role: '' }, { id: 'bruno', name: 'Bea', role: '' }] as Bot[];
check('first names hit the bots with other ids, case-insensitive', ids(mentioned('@Hugo, @carlo and @BEA, please', team)), 'hub,cloud,bruno');
check('the id still hits', ids(mentioned('@hub', team)), 'hub');
check('a first name followed by punctuation', ids(mentioned('Frag @Hugo.', team)), 'hub');
check('no note without a mention', delegationContext([]), '');
check('note names id, name and role', delegationContext(bots.slice(0, 1)).includes('@cloud (Cloud, Infrastructure)'), true);
check('note names the tool', delegationContext(bots).includes('message_bot'), true);

// People: by id or by name without its spaces; @all means bots, never every person
const folk = [{ id: 'main', name: 'Marco' }, { id: 'kunde', name: 'Kunde Müller' }];
check('people by name, spaces left out, and by id', [mentioned('@KundeMüller', folk, false), mentioned('@kunde', folk, false)].map((x) => x.map((p) => p.id).join()).join('|'), 'kunde|kunde');
check('@all mentions no person', mentioned('@all', folk, false).length, 0);
check('the note names them as people and the tool', ['Kunde Müller (kunde)', 'message_person'].every((x) => peopleContext(folk).includes(x)) && !peopleContext(folk).includes('message_bot'), true);
check('no note without one', peopleContext([]), '');

// Reply to an earlier message (quote)
check('no note without a quote', quoteContext(undefined), '');
check('quote of an own message', quoteContext({ id: 'x', from: 'me', text: 'Please  check\nthe build' }), '[Reply to this earlier message of the user: "Please check the build"]\n\n');
check('quote of an unknown bot names the id', quoteContext({ id: 'x', from: 'doesnotexist', text: 'Done.' }).includes('from doesnotexist: "Done."'), true);

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
