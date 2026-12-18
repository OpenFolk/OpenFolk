// Tests for the knowledge index in the system prompt (knowledge.ts indexOrder, knowledgeIndex):
//   node local/src/knowledge-index.test.ts
// At most IN_PROMPT facts per scope, the user's preferences and ways of working always, new facts first, then the ones
// read most; long descriptions cut; the rest named in one line (plan 2026-12-10-token-management.md, B1).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-kindex-tree-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-kindex-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
process.env.ALLOWED_ROOTS = tree;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const k = await import('./knowledge.ts');
const bots = await import('./bots.ts');
const { recordUse } = await import('./knowledge-use.ts');
import type { KnowledgeFact, KnowledgeType } from '../../shared/protocol.ts';

const now = new Date('2026-12-10T12:00:00Z');
const old = '2026-10-01T00:00:00.000Z';
const fact = (name: string, type: KnowledgeType, updatedAt = old, description = name): KnowledgeFact => ({ name, type, description, text: name, updatedAt });
const o = { scope: 'bot' as const, key: 'ada' };
const key = (name: string) => k.factKey(o, name);
const use = (count: number, last: string) => ({ count, last, bots: {}, recent: [] });

check('25 facts per scope', k.IN_PROMPT === 25);

// ---- order
const facts = [
    fact('old-unread', 'project'), fact('old-read-once', 'reference'), fact('old-read-often', 'project'),
    fact('fresh', 'note', '2026-12-05T00:00:00.000Z'), fact('likes-short', 'user'), fact('commit-style', 'workstyle'),
];
const r = k.indexOrder(o, facts, { [key('old-read-once')]: use(1, '2026-12-01T00:00:00Z'), [key('old-read-often')]: use(9, '2026-11-01T00:00:00Z') }, now);
check('pinned first, then new, then read most, then read once, then unread', r.facts.map((f) => f.name).join(',') === 'likes-short,commit-style,fresh,old-read-often,old-read-once,old-unread' && r.left === 0, r.facts.map((f) => f.name));

const equal = k.indexOrder(o, [fact('a', 'project'), fact('b', 'project')], { [key('a')]: use(2, '2026-11-01T00:00:00Z'), [key('b')]: use(2, '2026-12-01T00:00:00Z') }, now);
check('the same count: the one read last first', equal.facts.map((f) => f.name).join(',') === 'b,a');

// ---- the limit
const many = Array.from({ length: 40 }, (_, i) => fact(`p${String(i).padStart(2, '0')}`, 'project'));
const pinned = Array.from({ length: 5 }, (_, i) => fact(`u${i}`, 'user'));
const cut = k.indexOrder(o, [...many, ...pinned], { [key('p39')]: use(3, '2026-12-01T00:00:00Z') }, now);
check('at most IN_PROMPT together, the pinned among them', cut.facts.length === k.IN_PROMPT && cut.facts.slice(0, 5).every((f) => f.type === 'user') && cut.left === 40 - (k.IN_PROMPT - 5), { n: cut.facts.length, left: cut.left });
check('a read fact gets in before unread ones', cut.facts[5].name === 'p39');
const lots = Array.from({ length: 30 }, (_, i) => fact(`w${i}`, 'workstyle'));
const onlyPinned = k.indexOrder(o, [...lots, fact('x', 'project')], {}, now);
check('pinned ones are never cut, even beyond the limit', onlyPinned.facts.length === 30 && onlyPinned.left === 1);

// ---- the index text
const folder = path.join(tree, 'ada');
fs.mkdirSync(folder, { recursive: true });
const ada = bots.saveBot({ id: '', name: 'Ada', role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never', machine: '' });
const loc = { scope: 'bot' as const, key: ada.id };
k.saveFact(loc, { name: 'long', type: 'project', description: 'x'.repeat(190), text: 'long' }, '2026-12-01T00:00:00.000Z');
for (let i = 0; i < 30; i++) k.saveFact(loc, { name: `f${i}`, type: 'note', description: `fact ${i}`, text: 't' }, old);
recordUse(loc, 'f7', ada.id, ada.id);
const idx = k.knowledgeIndex(bots.findBot(ada.id)!);
const lines = idx.split('\n').filter((l) => l.startsWith('- '));
check('the index holds IN_PROMPT lines and one for the rest', lines.length === k.IN_PROMPT + 1 && /6 more|6 weitere/.test(lines.at(-1)!), lines.at(-1));
check('a long description is cut', idx.includes(`${'x'.repeat(k.INDEX_DESCRIPTION - 1)}…`) && !idx.includes('x'.repeat(k.INDEX_DESCRIPTION)));
check('the read fact is in, from the counts kept', idx.includes('- f7 (note)'));

console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
