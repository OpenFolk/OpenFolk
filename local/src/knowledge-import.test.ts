// Tests for "Import memory" (the pasted answer of another assistant as facts):  node local/src/knowledge-import.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-knowledge-import-'));
process.env.ROUTINES_FILE ??= 'off';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-knowledge-import-folder-'));
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const k = await import('./knowledge.ts');
const { parseImport } = await import('./knowledge-import.ts');
const { checkClientFrame: checkFrame } = await import('./frames.ts');
const { BotManager } = await import('./agent.ts');
const { removeTree } = await import('./remove-tree.ts');
import type { AgentFrame } from '../../shared/protocol.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

bots.saveBot({ id: 'anna', name: 'Anna', role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never', machine: '' });
const own = { scope: 'bot' as const, key: 'anna' };
const sent: AgentFrame[] = [];
const m = new BotManager((f) => { sent.push(f); }) as unknown as { handle: (f: unknown, cid: string) => void };
const imported = () => sent.findLast((f) => f.type === 'knowledge_imported') as Extract<AgentFrame, { type: 'knowledge_imported' }> | undefined;

// The answer as assistants give it: a sentence, a code fence, the JSON
const answer = `Sure! Here is what I know about you:

\`\`\`json
[
  { "name": "Short Answers", "type": "workstyle", "description": "Prefers short answers", "text": "Keep answers short, no filler." },
  { "name": "tea", "type": "user", "description": "Drinks green tea", "text": "Green tea, no sugar." },
  { "name": "openfolk", "type": "project", "description": "Builds OpenFolk", "text": "A messenger for coding agents, see [[tea]]." },
  { "name": "weird", "type": "magic", "text": "Unknown kind becomes a note." },
  { "name": "github", "type": "reference", "description": "Token", "text": "My token is ghp_${'a'.repeat(36)}" },
  { "name": "empty", "type": "note", "description": "No text" },
  { "name": "tea", "type": "user", "description": "Twice", "text": "Again." }
]
\`\`\`

Let me know if you want more.`;

const parsed = parseImport(answer);
check('parse: every entry of the array', parsed.length === 7, parsed.length);
check('parse: the name becomes a slug', parsed[0].name === 'short-answers', parsed[0]);
check('parse: an unknown kind becomes a note', 'type' in parsed[3] && parsed[3].type === 'note', parsed[3]);
check('parse: no text is malformed', 'invalid' in parsed[5], parsed[5]);
check('parse: no JSON, no facts', parseImport('I do not remember anything about you.').length === 0);
check('parse: an object with facts', parseImport('{"facts":[{"name":"a","text":"b"}]}').length === 1);
check('parse: objects without brackets after a footnote [1]', parseImport('See [1]. {"name":"a","text":"b"}, {"name":"c","text":"d"}').length === 2);

// The frame: checked and capped, then answered with what was kept
check('frame: accepted', checkFrame({ type: 'knowledge_import', botId: 'anna', text: answer }).ok);
check('frame: too long refused', !checkFrame({ type: 'knowledge_import', botId: 'anna', text: 'x'.repeat(100_001) }).ok);
check('frame: empty refused', !checkFrame({ type: 'knowledge_import', botId: 'anna', text: '   ' }).ok);

k.saveFact(own, { name: 'openfolk', description: 'Mine', type: 'project', text: 'Kept as it is.' });
m.handle({ type: 'knowledge_import', botId: 'anna', text: answer }, 'c1');
const r = imported();
check('import: the good ones saved', r?.saved.join() === 'short-answers,tea,weird', r);
check('import: the rest skipped with a reason', JSON.stringify(r?.skipped) === JSON.stringify([
    { name: 'openfolk', reason: 'exists' }, { name: 'github', reason: 'secret' }, { name: 'empty', reason: 'invalid' }, { name: 'tea', reason: 'exists' },
]), r?.skipped);
check('import: stored in the bot\'s own scope with kind and description', k.readFact(own, 'tea')?.type === 'user' && k.readFact(own, 'short-answers')?.description === 'Prefers short answers');
check('import: an existing fact is not overwritten', k.readFact(own, 'openfolk')?.text === 'Kept as it is.');
check('import: no key stored', !k.readFact(own, 'github'));
const info = sent.findLast((f) => f.type === 'bot_info');
check('import: new bot_info with the facts', info?.type === 'bot_info' && info.info.knowledge[0].facts.some((f) => f.name === 'short-answers'));

sent.length = 0;
m.handle({ type: 'knowledge_import', botId: 'anna', text: answer }, 'c1');
check('import twice: nothing new, no bot_info', imported()?.saved.length === 0 && !sent.some((f) => f.type === 'bot_info'), imported());
m.handle({ type: 'knowledge_import', botId: 'anna', text: 'No idea.' }, 'c1');
check('import without facts: both lists empty', imported()?.saved.length === 0 && imported()?.skipped.length === 0, imported());

removeTree(process.env.DATA_DIR!);
removeTree(folder);
if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
