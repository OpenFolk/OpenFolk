// Tests for hosting targets and the gate:  node local/src/hosting.test.ts
// Against a stand-in for the Hetzner API on 127.0.0.1 (nothing is ever ordered): rules, the token only in the gate,
// cards for orders and deletes, "never", budget, the order log and its reconciling, "check connection".
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hosting-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hosting-claude-'));
process.env.E2E_KEY = Buffer.alloc(32, 9).toString('base64');
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const { classify } = await import('./hosting-rules.ts');
const { saveTarget, loadOrders, runningCost, checkTarget, variableOf, findTarget, patchTarget, loadTargets } = await import('./hosting.ts');
const { HostingGate } = await import('./hosting-gate.ts');
const { vaultEnv, vaultEntries } = await import('./vault.ts');
const bots = await import('./bots.ts');
const { BotManager } = await import('./agent.ts');
const { merge, snapshot } = await import('./sync.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

// ---- rules
const c = (m: string, p: string) => classify('hetzner', m, p).cls;
check('Hetzner: reading, a server order, a volume order, an upgrade cost', c('GET', '/servers') === 'read' && c('POST', '/servers') === 'paid' && c('POST', '/volumes') === 'paid' && c('POST', '/servers/1/actions/change_type') === 'paid' && c('POST', '/servers/1/actions/enable_backup') === 'paid');
check('Hetzner: delete, rebuild and protection off are deletes', c('DELETE', '/servers/1') === 'delete' && c('POST', '/servers/1/actions/rebuild') === 'delete' && c('POST', '/servers/1/actions/change_protection') === 'delete');
check('Hetzner: power, ssh keys, firewalls change; an unknown path asks', c('POST', '/servers/1/actions/poweroff') === 'change' && c('POST', '/ssh_keys') === 'change' && c('POST', '/firewalls') === 'change' && c('POST', '/zzz') === 'unknown');
check('GitHub and Coolify: a DELETE deletes, the rest changes', classify('github', 'DELETE', '/repos/a/b').cls === 'delete' && classify('github', 'POST', '/repos/a/b/hooks').cls === 'change' && classify('coolify', 'POST', '/deploy').cls === 'change');
check('another provider: anything not GET or DELETE asks', classify('other', 'POST', '/x').cls === 'unknown');

// ---- a stand-in for the Hetzner API
const seen: { method: string; url: string; auth: string; body: string }[] = [];
const servers = new Set<string>(['77']);
const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
        seen.push({ method: req.method ?? '', url: req.url ?? '', auth: String(req.headers.authorization ?? ''), body });
        const send = (status: number, j: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(j));
        const u = req.url ?? '';
        if (u.startsWith('/v1/server_types')) return send(200, { server_types: [{ name: 'cx22', prices: [{ location: 'nbg1', price_monthly: { gross: '4.5100' } }] }, { name: 'cx52', prices: [{ location: 'nbg1', price_monthly: { gross: '38.0000' } }] }] });
        if (u === '/v1/locations') return send(200, { locations: [{}, {}, {}] });
        if (req.method === 'POST' && u === '/v1/servers') {
            const id = String(100 + servers.size);
            servers.add(id);
            return send(201, { server: { id: Number(id), public_net: { ipv4: { ip: '203.0.113.9' } }, root_password: 'secret-root-pw-123' } });
        }
        const m = /^\/v1\/servers\/(\d+)$/.exec(u);
        if (m && req.method === 'DELETE') { servers.delete(m[1]); return send(200, { action: { id: 1 } }); }
        if (m) return servers.has(m[1]) ? send(200, { server: { id: Number(m[1]) } }) : send(404, { error: { code: 'not_found' } });
        if (u === '/v1/servers') return send(200, { servers: [...servers].map((id) => ({ id })) });
        send(404, {});
    });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const api = `http://127.0.0.1:${(fake.address() as { port: number }).port}/v1`;

// ---- a target and its gate, with a host that answers cards as the test says
const target = saveTarget({ id: '', provider: 'hetzner', label: 'Hetzner privat', apiUrl: api, bots: ['deploy'], limits: { paidOrders: 'ask', monthlyBudgetEur: 20 } });
let decide = true;
const cards: { summary: string; detail: string }[] = [];
const notes: string[] = [];
const gate = new HostingGate({
    session: (key) => (key === 's-deploy' ? { botId: 'deploy', chatId: 'deploy' } : key === 's-other' ? { botId: 'other', chatId: 'other' } : key === 's-idle' ? { botId: 'deploy', chatId: null } : null),
    token: () => 'hz-token-abcdef',
    approve: async (_k, summary, detail) => { cards.push({ summary, detail }); return decide; },
    note: (_k, text) => notes.push(text),
    redact: (t) => t.replaceAll('secret-root-pw-123', '[vault:ROOT]'),
    ordersChanged: () => undefined,
});
await gate.start();
const base = gate.urlOf('s-deploy', target.id);
const call = (url: string, method = 'GET', body?: unknown) => fetch(url, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) });
check('the variable names the target', variableOf(target) === 'OPENFOLK_HOSTING_HETZNER_PRIVAT_URL');

let r = await call(`${base}/servers`);
check('a read goes through with the token put in by the gate', r.status === 200 && seen.at(-1)?.auth === 'Bearer hz-token-abcdef' && cards.length === 0);
check('a bot that may not use the target: refused', (await call(`${gate.urlOf('s-other', target.id)}/servers`)).status === 403);
check('an unknown session token: refused', (await call(`http://127.0.0.1:${gate.port}/s/nope/${target.id}/servers`)).status === 404);

r = await call(`${base}/servers`, 'POST', { name: 'srv-1', server_type: 'cx22', location: 'nbg1', image: 'ubuntu-24.04' });
const j = await r.json() as { server?: { root_password?: string } };
check('an order: a card with the price the gate worked out and the budget', r.status === 201 && cards.length === 1 && cards[0].summary.includes('cx22') && cards[0].detail.includes('4.51 €/month') && cards[0].detail.includes('budget 20.00'), cards);
check('… the answer redacted, a line in the chat', j.server?.root_password === '[vault:ROOT]' && notes.some((n) => n.includes('POST /servers (paid) → 201')));
const orders = loadOrders();
check('… in the order log with its id, type, place and price', orders.length === 1 && orders[0].resourceId === '101' && orders[0].type === 'cx22' && orders[0].location === 'nbg1' && orders[0].monthlyEur === 4.51 && orders[0].botId === 'deploy', orders);

decide = false;
r = await call(`${base}/servers`, 'POST', { server_type: 'cx22', location: 'nbg1' });
check('denied on the card: 403 to the bot, nothing ordered', r.status === 403 && !seen.some((s, i) => i > 0 && s.method === 'POST' && seen.filter((x) => x.method === 'POST').length > 1));
decide = true;

// free up to the budget: no card within it, a card over it
patchTarget(target.id, {});
saveTarget({ ...findTarget(target.id)!, limits: { paidOrders: 'allow', monthlyBudgetEur: 20 } });
cards.length = 0;
r = await call(`${base}/servers`, 'POST', { server_type: 'cx22', location: 'nbg1' });
check('"free up to the budget": within it no card', r.status === 201 && cards.length === 0 && runningCost(target.id).eur === 9.02);
r = await call(`${base}/servers`, 'POST', { server_type: 'cx52', location: 'nbg1' });
check('… over it a card that says so', r.status === 201 && cards.length === 1 && cards[0].detail.includes('OVER BUDGET'), cards);

// deletes: a card, the order ends; one deleted by hand ends at the next order
cards.length = 0;
r = await call(`${base}/servers/101`, 'DELETE');
check('a delete asks and ends the order', r.status === 200 && cards.length === 1 && loadOrders().find((o) => o.resourceId === '101')?.deletedAt !== undefined);
servers.delete('102');
await call(`${base}/servers`, 'POST', { server_type: 'cx22', location: 'nbg1' });
check('deleted by hand: gone from the budget at the next order', loadOrders().find((o) => o.resourceId === '102')?.deletedAt !== undefined, loadOrders());
check('an order without a running job: refused', (await call(`${gate.urlOf('s-idle', target.id)}/servers`, 'POST', {})).status === 409);
saveTarget({ ...findTarget(target.id)!, limits: { paidOrders: 'never' } });
check('"never": refused without a card', (await call(`${base}/servers`, 'POST', { server_type: 'cx22', location: 'nbg1' })).status === 403);

// ---- check connection
const ok = await checkTarget(findTarget(target.id)!, 'hz-token-abcdef');
check('check: Hetzner answers with its locations', ok.ok && ok.detail === '3 locations', ok);
check('check without a token: says so', (await checkTarget(findTarget(target.id)!, '')).detail === 'no token');

// ---- through the backend: the token only for the gate, the variable only for allowed bots
const base2 = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
bots.saveBot({ ...base2, id: 'deploy', name: 'Dora' });
type Inner = { handle: (f: unknown, cid: string) => void; hostingEnv: (s: unknown) => Record<string, string>; updateAgents: (o: string[]) => void };
const frames: { type: string; targets?: { id: string; vaultEntryId?: string }[]; created?: string }[] = [];
const mgr = new BotManager((f) => { frames.push(f as never); }) as unknown as Inner;
mgr.updateAgents(['workstation']);
check('frame hosting_save passes the check', checkClientFrame({ type: 'hosting_save', target: { id: '', provider: 'github', label: 'GitHub', bots: null }, token: 'ghp_x' }).ok);
mgr.handle({ type: 'hosting_save', target: { id: '', provider: 'github', label: 'GitHub', bots: null }, token: 'ghp-token-0123456' }, 'c1');
const gh = loadTargets().find((x) => x.provider === 'github')!;
const entry = vaultEntries().find((e) => e.id === gh.vaultEntryId);
check('the token is a vault entry marked for the gate, for no bot', !!entry && entry.gate === gh.id && JSON.stringify(entry.bots) === '[]', entry && { gate: entry.gate, bots: entry.bots });
check('… no bot gets it as a variable', !Object.values(vaultEnv('deploy')).includes('ghp-token-0123456'));
check('the browser that made it learns its id', frames.some((f) => f.type === 'hosting' && f.created === gh.id));
check('in the snapshot; another machine takes targets over', (snapshot(false).hosting ?? []).length === 2
    && merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], hosting: [{ ...gh, label: 'GitHub neu', updatedAt: new Date(Date.now() + 60_000).toISOString() }] }).hosting && findTarget(gh.id)?.label === 'GitHub neu');
mgr.handle({ type: 'hosting_delete', id: gh.id }, 'c1');
check('deleted: target and its token gone', !findTarget(gh.id) && !vaultEntries().some((e) => e.id === gh.vaultEntryId));

gate.close();
fake.close();
console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
