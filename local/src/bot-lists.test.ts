// Tests for the bots' pictures sent once per browser and changed bots only to other machines:  node local/src/bot-lists.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Bot, PeerData } from '../../shared/protocol.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-lists-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-lists-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = root;
const bots = await import('./bots.ts');
const { BotManager } = await import('./agent.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const picture = (c: string) => `data:image/png;base64,${c.repeat(4000)}`;
const base = { role: '', model: 'default', tone: '', approval: 'never' as const, folder: root, machine: 'workstation', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' };
bots.saveBots([{ ...base, id: 'anna', name: 'Anna', avatar: picture('A') }, { ...base, id: 'bert', name: 'Bert', avatar: picture('B') }, { ...base, id: 'carl', name: 'Carl', avatar: '' }] as Bot[]);

const sent: { bots: Bot[]; cid?: string }[] = [];
const peers: { d: PeerData; to?: string }[] = [];
type Inner = { handle: (f: unknown, cid: string) => void; greet: (cid: string) => void; leave: (cid: string) => void; updateAgents: (o: string[]) => void; sendBots: () => void; shareConfig: () => void };
const m = new BotManager((f, cid) => { if (f.type === 'bots') sent.push({ bots: f.bots, cid }); }, (d, to) => { peers.push({ d, to }); }) as unknown as Inner;
m.updateAgents(['workstation']);
const list = (cid?: string) => sent.findLast((s) => s.cid === cid)?.bots.map((b) => (b.avatarKept ? 'kept' : b.avatar.slice(-1)));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- Browsers
m.greet('old');
m.greet('new');
check('a browser that connects gets every picture', same(list('new'), ['A', 'B', '']), list('new'));
sent.length = 0;
m.sendBots();
check('none keeps pictures (apps from before): one list for all, whole', sent.length === 1 && same(list(), ['A', 'B', '']), sent.length);
m.handle({ type: 'presence', visible: true, pictures: true }, 'new');
m.handle({ type: 'presence', visible: true }, 'old');
sent.length = 0;
m.sendBots();
check('one that keeps them: only named', same(list('new'), ['kept', 'kept', '']), list('new'));
check('one that does not: whole as before', same(list('old'), ['A', 'B', '']), list('old'));
check('nothing to all at once then', !sent.some((s) => !s.cid));
bots.saveBots(bots.loadBots().map((b) => (b.id === 'bert' ? { ...b, avatar: picture('C') } : b.id === 'anna' ? { ...b, avatar: '' } : b)));
m.sendBots();
check('a new picture is sent, a removed one is gone', same(list('new'), ['', 'C', '']), list('new'));
m.sendBots();
check('and only once', same(list('new'), ['', 'kept', '']), list('new'));
m.leave('new');
m.greet('again');
check('a new connection starts over', same(list('again'), ['', 'C', '']), list('again'));

// ---- Other machines
const shared = () => peers.filter((p) => p.d.kind === 'snapshot').map((p) => ({ to: p.to, bots: (p.d as Extract<PeerData, { kind: 'snapshot' }>).snapshot.bots.map((b) => b.id) }));
m.updateAgents(['workstation', 'office']);
check('a machine that comes gets all bots', shared().some((s) => s.to === 'office' && s.bots.length === 3), shared());
m.shareConfig();
peers.length = 0;
m.shareConfig();
check('nothing changed: no bot goes along', same(shared(), [{ bots: [] }]), shared());
bots.saveBots(bots.loadBots().map((b) => (b.id === 'carl' ? { ...b, role: 'Tester', updatedAt: '2026-12-27T00:00:00Z' } : b)));
peers.length = 0;
m.shareConfig();
check('only the changed one', same(shared(), [{ bots: ['carl'] }]), shared());

const { merge } = await import('./sync.ts');
const before = bots.loadBots().length;
merge({ bots: [], groups: [], routines: [], deleted: {}, push: [] } as never);
check('the receiver keeps the bots a part leaves out', bots.loadBots().length === before);

console.log(failures ? `${failures} failed` : 'all tests passed');
process.exit(failures ? 1 : 0);
