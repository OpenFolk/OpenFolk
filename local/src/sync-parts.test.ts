// Tests for the history a newly arrived machine gets:  node local/src/sync-parts.test.ts
// It goes in small bulk parts behind the configuration, not as one snapshot of tens of MB: over a home uplink such a
// frame kept the pongs back until the relay dropped the connection, and every new connection started it again.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-sync-parts-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-sync-parts-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = path.resolve(import.meta.dirname, '..', '..');
const { appendEntry, readHistory } = await import('./history.ts');
const { historyParts } = await import('./sync.ts');
const { inAccount } = await import('./store.ts');
const { BotManager } = await import('./agent.ts');
type PeerData = import('../../shared/protocol.ts').PeerData;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

inAccount('main', () => {
    // A large chat (about 1.2 MB in its last 300 entries) and a small one
    for (let i = 0; i < 400; i++) appendEntry('big', { role: i % 2 ? 'assistant' : 'user', text: `${i} ${'x'.repeat(4000)}`, ts: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString() });
    appendEntry('small', { role: 'user', text: 'hello', ts: '2026-01-02T00:00:00.000Z' });
    // One entry larger than a part stays whole
    appendEntry('huge', { role: 'assistant', text: 'y'.repeat(400 * 1024), ts: '2026-01-03T00:00:00.000Z' });
});

const parts = inAccount('main', () => historyParts());
const big = parts.filter((p) => p.chatId === 'big');
check('a large chat is split into several parts', big.length >= 4, big.length);
check('no part holds more than one entry beyond 256 KB', parts.every((p) => p.entries.length === 1 || Buffer.byteLength(JSON.stringify(p.entries)) <= 256 * 1024 + 4096));
const bigEntries = big.flatMap((p) => p.entries);
const expected = inAccount('main', () => readHistory('big', 300));
check('together the parts are the last 300 entries, in order', bigEntries.length === 300 && bigEntries.every((e, i) => e.id === expected[i]!.id));
check('a small chat is one part', parts.filter((p) => p.chatId === 'small').length === 1);
check('an entry larger than a part goes whole', parts.filter((p) => p.chatId === 'huge').length === 1 && parts.find((p) => p.chatId === 'huge')!.entries.length === 1);

// ---- A machine arrives: configuration first without history, then the parts as bulk
const sent: { d: PeerData; to?: string; bulk?: boolean }[] = [];
const m = inAccount('main', () => new BotManager(() => undefined, (d, to, bulk) => { sent.push({ d, to, bulk }); }));
inAccount('main', () => m.updateAgents(['workstation', 'office']));
const toOffice = sent.filter((s) => s.to === 'office');
const snap = toOffice.find((s) => s.d.kind === 'snapshot');
check('the configuration goes first, without history', toOffice[0]?.d.kind === 'snapshot' && !!snap && snap.d.kind === 'snapshot' && !snap.d.snapshot.history && !snap.bulk);
const hist = toOffice.filter((s) => s.d.kind === 'history');
check('the history follows in bulk parts', hist.length === parts.length && hist.every((s) => s.bulk === true), hist.length);

// Already known: nothing again
sent.length = 0;
inAccount('main', () => m.updateAgents(['workstation', 'office']));
check('a machine already there gets no second history', !sent.some((s) => s.d.kind === 'history' || s.d.kind === 'snapshot'));

process.exit(failures ? 1 : 0);
