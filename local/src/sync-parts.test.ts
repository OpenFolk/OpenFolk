// Tests for the history two machines exchange after one connected (history-sync.ts):  node local/src/sync-parts.test.ts
// Only what is missing goes, one part at a time on request: sent as a whole it piled up in the relay in front of a slow
// machine, which was dropped and started again with every connection. A backend from before that gets all of it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-sync-parts-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-sync-parts-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = path.resolve(import.meta.dirname, '..', '..');
const { appendEntry, markRead, mergeHistory, readHistory } = await import('./history.ts');
const { historyParts } = await import('./sync.ts');
const { historyOffer, historySync } = await import('./history-sync.ts');
const { checkPeerData } = await import('./frames.ts');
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

// ---- A machine arrives: configuration first without history, then the offer; one that does not answer gets the parts
const sent: { d: PeerData; to?: string; bulk?: boolean }[] = [];
historySync.oldBackendMs = 50;
const m = inAccount('main', () => new BotManager(() => undefined, (d, to, bulk) => { sent.push({ d, to, bulk }); }));
inAccount('main', () => m.updateAgents(['workstation', 'office']));
const toOffice = sent.filter((s) => s.to === 'office');
const snap = toOffice.find((s) => s.d.kind === 'snapshot');
check('the configuration goes first, without history', toOffice[0]?.d.kind === 'snapshot' && !!snap && snap.d.kind === 'snapshot' && !snap.d.snapshot.history && !snap.bulk);
check('then a digest, no history', toOffice.some((s) => s.d.kind === 'history_offer') && !sent.some((s) => s.d.kind === 'history'));
await new Promise((r) => setTimeout(r, 200));
const hist = sent.filter((s) => s.d.kind === 'history');
check('an old backend that does not answer gets the whole history in bulk parts', hist.length === parts.length && hist.every((s) => s.bulk === true && s.to === 'office'), hist.length);

// Already known: nothing again
sent.length = 0;
inAccount('main', () => m.updateAgents(['workstation', 'office']));
check('a machine already there gets no second history', !sent.some((s) => s.d.kind === 'history' || s.d.kind === 'snapshot'));

// ---- Two backends of today: 'main' stands for one machine, the account 'second' for the other
inAccount('main', () => m.updateAgents(['workstation']));
historySync.oldBackendMs = 60_000;
type Sent = { d: PeerData; bulk?: boolean };
const queue: { to: 'main' | 'second'; d: PeerData }[] = [];
const log: Sent[] = [];
const other = { main: 'second', second: 'main' } as const;
const link = (own: 'main' | 'second') => (d: PeerData, _to?: string, bulk?: boolean) => {
    if (!d.kind.startsWith('history')) return;
    const c = checkPeerData(JSON.parse(JSON.stringify(d)));
    check(`frame ${d.kind} passes the check`, c.ok, c.ok ? undefined : c.problem);
    log.push({ d, bulk });
    queue.push({ to: other[own], d: JSON.parse(JSON.stringify(d)) as PeerData });
};
const sides = {
    main: inAccount('main', () => new BotManager(() => undefined, link('main'))),
    second: inAccount('second', () => new BotManager(() => undefined, link('second'))),
};
let mostParts = 0;
const run = () => {
    for (let q = queue.shift(); q; q = queue.shift()) {
        const { to, d } = q;
        inAccount(to, () => sides[to].peerInbound('office', d));
        mostParts = Math.max(mostParts, queue.filter((x) => x.d.kind === 'history_part').length);
    }
};
const connect = () => {
    log.length = 0;
    for (const a of ['main', 'second'] as const) inAccount(a, () => { sides[a].updateAgents(['workstation']); sides[a].updateAgents(['workstation', 'office']); });
    run();
    return log.filter((s) => s.d.kind === 'history_part').flatMap((s) => (s.d.kind === 'history_part' ? s.d.entries : []));
};
const ids = (a: 'main' | 'second', chat: string) => inAccount(a, () => readHistory(chat, 300).map((e) => e.id).join());

inAccount('second', () => appendEntry('small', { id: 'only-there', role: 'assistant', text: 'hi', ts: '2026-01-02T00:00:01.000Z' }));
connect();
check('both have the same last entries afterwards', ['big', 'small', 'huge'].every((c) => ids('main', c) === ids('second', c)));
check('also what only the other one had', ids('main', 'small').includes('only-there'));
check('never more than one part under way per direction', mostParts <= 2, mostParts);
check('connecting again sends no entry', connect().length === 0);

inAccount('main', () => {
    appendEntry('big', { id: 'new', role: 'user', text: 'news', ts: '2026-01-05T00:00:00.000Z' });
    markRead('small', 'only-there', '2026-01-06T00:00:00.000Z');
});
const later = connect();
check('later only the new entry and the changed one go', later.map((e) => e.id).sort().join() === 'new,only-there', later.map((e) => e.id));
check('the mark arrived', inAccount('second', () => readHistory('small').find((e) => e.id === 'only-there')?.readAt) === '2026-01-06T00:00:00.000Z');

// Marks with different values on both sides are not taken over: they must not travel with every connection
inAccount('main', () => mergeHistory('small', [{ id: 'both', role: 'user', text: 'x', ts: '2026-01-04T00:00:00.000Z', readAt: 'a' }]));
inAccount('second', () => mergeHistory('small', [{ id: 'both', role: 'user', text: 'x', ts: '2026-01-04T00:00:00.000Z', readAt: 'b' }]));
check('different marks on both sides do not go round for ever', connect().length === 0);
check('the offer is small', JSON.stringify(inAccount('main', () => historyOffer())).length < 1000);

process.exit(failures ? 1 : 0);
