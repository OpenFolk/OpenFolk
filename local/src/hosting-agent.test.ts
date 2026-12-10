// Tests for the cloud agent and the hosting tools:  node local/src/hosting-agent.test.ts
// A bot becomes the account's cloud agent by its mark, not its name: the previous one loses it, it may use every target
// with a bot list, the skills land in its folder, its prompt names them; hosting_targets lists with the variable,
// hosting_target_add takes a token from a file into the vault; the gate answers /_openfolk/target itself.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cloud-agent-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cloud-agent-claude-'));
process.env.E2E_KEY = Buffer.alloc(32, 4).toString('base64');
process.env.MACHINE_NAME = 'workstation';
fs.mkdirSync(path.resolve(import.meta.dirname, '..', 'tmp'), { recursive: true });
const root = fs.mkdtempSync(path.resolve(import.meta.dirname, '..', 'tmp', 'cloud-agent-'));
process.env.ALLOWED_ROOTS = root;
const bots = await import('./bots.ts');
const { readHistory } = await import('./history.ts');
const { saveTarget, loadTargets, findTarget } = await import('./hosting.ts');
const { shippedSkills, installHostingSkills } = await import('./hosting-skills.ts');
const { HostingGate } = await import('./hosting-gate.ts');
const { vaultEntries, vaultEnv } = await import('./vault.ts');
const { persona } = await import('./session.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const carloFolder = path.join(root, 'cloud');
const hugoFolder = path.join(root, 'hub');
fs.mkdirSync(carloFolder);
fs.mkdirSync(hugoFolder);
const base = { role: '', model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
bots.saveBot({ ...base, id: 'cloud', name: 'Carlo', folder: carloFolder });
bots.saveBot({ ...base, id: 'hub', name: 'Hugo', folder: hugoFolder });
const hz = saveTarget({ id: '', provider: 'hetzner', label: 'Hetzner', bots: ['hub'], limits: { paidOrders: 'ask' } });
saveTarget({ id: '', provider: 'github', label: 'GitHub', bots: null, limits: {} });

const frames: { type: string }[] = [];
type Inner = { handle: (f: unknown, cid: string) => void; toolHost: unknown; updateAgents: (o: string[]) => void; sessions: Map<string, unknown> };
const m = new BotManager((f) => { frames.push(f as { type: string }); }) as unknown as Inner;
m.updateAgents(['workstation']);

check('skills shipped: the four of the first flow', shippedSkills().join() === 'coolify-app-from-git,dns-record,health-check,hetzner-server-coolify', shippedSkills());
check('frame hosting_agent passes', checkClientFrame({ type: 'hosting_agent', botId: 'cloud' }).ok && checkClientFrame({ type: 'hosting_agent', create: true }).ok);

// set_cloud_agent: a bot names the cloud agent while the account has none (the setup of a new bot asks for it)
const early = async (name: string, args: Record<string, unknown> = {}) => {
    const hugo = bots.findBot('hub')!;
    const tool = botTools({ bot: hugo, key: hugo.id, currentTurn: { chatId: hugo.id } } as never, m.toolHost as never).find((x) => x.name === name);
    if (!tool) return { text: 'no such tool', error: true };
    const r = await tool.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};
check('set_cloud_agent: an unknown bot or nothing named is refused', (await early('set_cloud_agent', { bot: 'nobody' })).error && (await early('set_cloud_agent', {})).error && !bots.loadBots().some((x) => x.cloudAgent));
const named = await early('set_cloud_agent', { bot: 'carlo' });
check('set_cloud_agent: an existing bot by name, with the skills', !named.error && bots.findBot('cloud')?.cloudAgent === true && fs.existsSync(path.join(carloFolder, '.claude', 'skills', 'dns-record', 'SKILL.md')) && named.text.includes('Setup > Hosting'), named.text);
check('set_cloud_agent: gone once there is one', (await early('set_cloud_agent', { bot: 'hub' })).text === 'no such tool' && !bots.findBot('hub')?.cloudAgent);

m.handle({ type: 'hosting_agent', botId: 'hub' }, 'c1');
check('Hugo is the cloud agent by his mark', bots.findBot('hub')?.cloudAgent === true && !bots.findBot('cloud')?.cloudAgent);
m.handle({ type: 'hosting_agent', botId: 'cloud' }, 'c1');
check('Carlo instead: the mark moves, only one', bots.findBot('cloud')?.cloudAgent === true && bots.findBot('hub')?.cloudAgent === undefined);
check('the cloud agent may use the target with a bot list, the open one stays open', JSON.stringify(findTarget(hz.id)?.bots) === '["hub","cloud"]' && loadTargets().find((x) => x.provider === 'github')?.bots === null);
check('the skills are in his folder', fs.existsSync(path.join(carloFolder, '.claude', 'skills', 'hetzner-server-coolify', 'SKILL.md')) && fs.existsSync(path.join(carloFolder, '.claude', 'skills', 'health-check', 'check.mjs')));
check('his chat says so', readHistory('cloud').some((e) => e.role === 'event' && e.text.includes('hetzner-server-coolify')));
check('the browsers get bots and hosting', frames.some((f) => f.type === 'bots') && frames.some((f) => f.type === 'hosting'));
const carlo = bots.findBot('cloud')!;
// a folder that lost its skills (moved, another machine): the next session start puts back what is missing, a skill
// the bot changed stays as it is (2026-12-10)
fs.rmSync(path.join(carloFolder, '.claude', 'skills', 'dns-record'), { recursive: true });
fs.writeFileSync(path.join(carloFolder, '.claude', 'skills', 'health-check', 'SKILL.md'), 'changed by the bot');
const p = persona(carlo, '');
check('session start: a missing skill is put back, a changed one stays', fs.existsSync(path.join(carloFolder, '.claude', 'skills', 'dns-record', 'SKILL.md'))
    && fs.readFileSync(path.join(carloFolder, '.claude', 'skills', 'health-check', 'SKILL.md'), 'utf8') === 'changed by the bot');
check('the prompt names the skills folder and the tools', p.includes('cloud agent') && p.includes(`${carloFolder.replace(/\\/g, '/')}/.claude/skills`) && p.includes('hosting_targets'));
check('Hugo\'s prompt does not', !persona(bots.findBot('hub')!, '').includes('cloud agent'));
check('with the bot\'s own browser the prompt names the link that opens it, without not', persona(carlo, '', 'claude', [], '', true).includes('(#browser)') && !p.includes('#browser'));
// skills copied anew: a changed file is replaced, a file of the bot kept
fs.writeFileSync(path.join(carloFolder, '.claude', 'skills', 'health-check', 'check.mjs'), 'old');
fs.writeFileSync(path.join(carloFolder, '.claude', 'skills', 'health-check', 'mine.txt'), 'keep');
installHostingSkills(carloFolder);
check('giving the skills again replaces them and keeps the bot\'s own files', fs.readFileSync(path.join(carloFolder, '.claude', 'skills', 'health-check', 'check.mjs'), 'utf8') !== 'old' && fs.existsSync(path.join(carloFolder, '.claude', 'skills', 'health-check', 'mine.txt')));

// a new bot for the role
m.handle({ type: 'hosting_agent', create: true }, 'c1');
const made = bots.loadBots().find((b) => b.name === 'Cloud-Agent');
check('"new": a bot Cloud-Agent in the machine\'s folder for bots, now the cloud agent', !!made && made.cloudAgent === true && made.folder.endsWith('cloud-agent') && fs.existsSync(path.join(made.folder, '.claude', 'skills', 'dns-record', 'record.mjs')) && !bots.findBot('cloud')?.cloudAgent, made && { folder: made.folder, area: made.area });
m.handle({ type: 'hosting_agent', botId: 'cloud' }, 'c1');

// the tools
const run = async (bot: typeof carlo, name: string, args: Record<string, unknown> = {}) => {
    const tool = botTools({ bot, key: bot.id, currentTurn: { chatId: bot.id } } as never, m.toolHost as never).find((x) => x.name === name);
    if (!tool) return { text: 'no such tool', error: true };
    const r = await tool.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};
const list = await run(bots.findBot('cloud')!, 'hosting_targets');
check('hosting_targets: the targets he may use, with limits and variable', !list.error && list.text.includes('"Hetzner"') && list.text.includes('OPENFOLK_HOSTING_HETZNER_URL') && list.text.includes('"GitHub"') && list.text.includes('orders that cost: ask'), list.text);
check('hosting_target_add only for the cloud agent', (await run(bots.findBot('hub')!, 'hosting_target_add', {})).text === 'no such tool');
fs.writeFileSync(path.join(carloFolder, 'coolify-token'), 'cool-token-0123456789\n');
const added = await run(bots.findBot('cloud')!, 'hosting_target_add', { label: 'Coolify on srv-1', provider: 'coolify', api_url: 'https://coolify.203-0-113-9.sslip.io/api/v1', token_from_file: 'coolify-token', parent: hz.id });
const coolify = loadTargets().find((x) => x.provider === 'coolify');
check('hosting_target_add: the target with parent, for the agent, token in the vault for the gate, file gone', !added.error && !!coolify && coolify.parentId === hz.id && JSON.stringify(coolify.bots) === '["cloud"]'
    && vaultEntries().some((e) => e.id === coolify.vaultEntryId && e.gate === coolify.id) && !fs.existsSync(path.join(carloFolder, 'coolify-token')) && !added.text.includes('cool-token'), added.text);
check('… no bot gets that token as a variable', !Object.values(vaultEnv('cloud')).includes('cool-token-0123456789'));
check('a file outside the folder: refused', (await run(bots.findBot('cloud')!, 'hosting_target_add', { label: 'x', provider: 'coolify', api_url: 'https://x.example/api/v1', token_from_file: '../elsewhere' })).error);

// the gate's own answer for the scripts
const gate = new HostingGate({ session: () => ({ botId: 'cloud', chatId: 'cloud' }), token: () => 'tok', approve: async () => true, note: () => undefined, redact: (x) => x, ordersChanged: () => undefined });
await gate.start();
const meta = await (await fetch(`${gate.urlOf('s', hz.id)}/_openfolk/target`)).json() as Record<string, unknown>;
check('the gate names the target to the scripts, without token', meta.provider === 'hetzner' && meta.kind === 'server' && meta.variable === 'OPENFOLK_HOSTING_HETZNER_URL' && !JSON.stringify(meta).includes('tok'), meta);
gate.close();

// ---- the scripts against stand-ins (nothing real is ordered)
const seen: { method: string; url: string; body: string }[] = [];
const servers: Record<string, unknown>[] = [];
/** What the stand-in says it is: set before each script, as the test plays one provider at a time */
let fakeMeta = { provider: 'hetzner', kind: 'server' };
const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
        seen.push({ method: req.method ?? '', url: req.url ?? '', body });
        const send = (status: number, j: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(j));
        const u = req.url ?? '';
        const p = u.split('?')[0];
        if (p === '/_openfolk/target') return send(200, { id: 'hz', label: 'Hetzner', ...fakeMeta, limits: { paidOrders: 'ask', monthlyBudgetEur: 20 } });
        // Hetzner
        if (p === '/server_types') return send(200, { server_types: [{ name: 'cx22', architecture: 'x86', cores: 2, memory: 4, disk: 40, prices: [{ location: 'nbg1', price_monthly: { gross: '4.5100' } }] }, { name: 'cax11', architecture: 'arm', cores: 2, memory: 4, disk: 40, prices: [{ location: 'nbg1', price_monthly: { gross: '3.9900' } }] }, { name: 'old', deprecated: true, prices: [] }] });
        if (p === '/locations') return send(200, { locations: [{ name: 'nbg1', city: 'Nuremberg' }] });
        if (p === '/ssh_keys' && req.method === 'GET') return send(200, { ssh_keys: [] });
        if (p === '/ssh_keys') return send(201, { ssh_key: { id: 5 } });
        if (p === '/firewalls' && req.method === 'GET') return send(200, { firewalls: [] });
        if (p === '/firewalls') return send(201, { firewall: { id: 7 } });
        if (p === '/servers' && req.method === 'GET') return fakeMeta.provider === 'coolify' ? send(200, [{ uuid: 'srv' }]) : send(200, { servers });
        if (p === '/servers') { const s = { id: 101, name: JSON.parse(body).name, public_net: { ipv4: { ip: '203.0.113.9' } } }; servers.push(s); return send(201, { server: s, action: { id: 9 } }); }
        if (p === '/actions/9') return send(200, { action: { id: 9, status: 'success' } });
        // Hetzner DNS
        if (p === '/zones') return send(200, { zones: [{ id: 'z1', name: 'example.org' }] });
        if (p === '/records' && req.method === 'GET') return send(200, { records: [] });
        if (p === '/records') return send(201, { record: { id: 'r1' } });
        // Coolify
        if (p === '/projects' && req.method === 'GET') return send(200, []);
        if (p === '/projects') return send(201, { uuid: 'prj' });
        if (p === '/applications' && req.method === 'GET') return send(200, []);
        if (p === '/applications/public') return send(201, { uuid: 'app1' });
        if (p === '/applications/app1' && req.method === 'PATCH') return send(200, { uuid: 'app1' });
        if (p === '/deploy') return send(200, { deployments: [{ deployment_uuid: 'dep1' }] });
        if (p === '/deployments/dep1') return send(200, { status: 'finished' });
        if (p === '/health') return send(200, { ok: true });
        send(404, { error: { message: 'not found' } });
    });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const fakeBase = `http://127.0.0.1:${(fake.address() as { port: number }).port}`;
const { execFile, execFileSync } = await import('node:child_process');
const skills = path.join(carloFolder, '.claude', 'skills');
// asynchronous: the stand-in server lives in this process and must answer while a script runs
const runScript = (file: string, args: string[], env: Record<string, string> = {}) => new Promise<{ ok: boolean; out: string }>((resolve) => {
    execFile(process.execPath, [file, ...args], { cwd: carloFolder, env: { ...process.env, OPENFOLK_HOSTING_HETZNER_URL: fakeBase, ...env }, encoding: 'utf8', timeout: 60_000 }, (e, stdout, stderr) => {
        resolve({ ok: !e, out: `${stdout}${stderr}` });
    });
});
const offer = await runScript(path.join(skills, 'hetzner-server-coolify', 'offer.mjs'), ['--location', 'nbg1']);
check('offer.mjs: the types with prices, the deprecated one not, cx22 recommended', offer.ok && offer.out.includes('| cx22 * |') && offer.out.includes('4.51') && !offer.out.includes('old') && offer.out.includes('"recommended":"cx22"'), offer.out.slice(-300));
const sshKeygen = (() => { try { execFileSync('ssh-keygen', ['-?'], { stdio: 'ignore' }); return true; } catch (e) { return (e as { status?: number }).status !== undefined; } })();
if (sshKeygen) {
    const order = await runScript(path.join(skills, 'hetzner-server-coolify', 'order.mjs'), ['--name', 'srv-1', '--type', 'cx22', '--location', 'nbg1']);
    const made = seen.find((x) => x.method === 'POST' && x.url === '/servers');
    const body = made ? JSON.parse(made.body) as Record<string, unknown> : {};
    check('order.mjs: key, firewall with 80/443/icmp, server with cloud-init that installs Coolify, waited for', order.ok && order.out.includes('"ip":"203.0.113.9"')
        && seen.some((x) => x.method === 'POST' && x.url === '/ssh_keys') && seen.some((x) => x.method === 'POST' && x.url === '/firewalls' && x.body.includes('"port":"443"') && !x.body.includes('"8000"'))
        && body.server_type === 'cx22' && body.image === 'ubuntu-24.04' && String(body.user_data).includes('coolify/install.sh') && String(body.user_data).includes('PermitRootLogin prohibit-password') && seen.some((x) => x.url === '/actions/9'), order.out.slice(-400));
    check('… the key stays in the bot folder, the server noted', fs.existsSync(path.join(carloFolder, '.openfolk-hosting', 'srv-1', 'id_ed25519')) && fs.existsSync(path.join(carloFolder, '.openfolk-hosting', 'srv-1', 'server.json')));
    const again = await runScript(path.join(skills, 'hetzner-server-coolify', 'order.mjs'), ['--name', 'srv-1', '--type', 'cx22', '--location', 'nbg1']);
    check('order.mjs twice: nothing ordered again', again.ok && seen.filter((x) => x.method === 'POST' && x.url === '/servers').length === 1);
} else {
    console.log('skip  order.mjs (no ssh-keygen on this machine)');
}
const dnsFallback = await runScript(path.join(skills, 'dns-record', 'record.mjs'), ['--name', 'app.example.org', '--ip', '203.0.113.9']);
check('record.mjs without a DNS target: the sslip.io fallback', dnsFallback.ok && dnsFallback.out.includes('"host":"app.203-0-113-9.sslip.io"'), dnsFallback.out);
fakeMeta = { provider: 'hetzner-dns', kind: 'dns' };
const dns = await runScript(path.join(skills, 'dns-record', 'record.mjs'), ['--name', 'app.example.org', '--ip', '203.0.113.9'], { OPENFOLK_HOSTING_HETZNER_URL: '', OPENFOLK_HOSTING_DNS_URL: fakeBase });
check('record.mjs with Hetzner DNS: the A record in the zone', dns.ok && dns.out.includes('"zone":"example.org"') && seen.some((x) => x.method === 'POST' && x.url === '/records' && x.body.includes('"name":"app"')), dns.out);
fakeMeta = { provider: 'coolify', kind: 'paas' };
const app = await runScript(path.join(skills, 'coolify-app-from-git', 'app.mjs'), ['--repo', 'https://github.com/x/y', '--name', 'y', '--domain', 'y.203-0-113-9.sslip.io', '--port', '3000'], { OPENFOLK_HOSTING_HETZNER_URL: '', OPENFOLK_HOSTING_COOLIFY_URL: fakeBase });
const created = seen.find((x) => x.url === '/applications/public');
check('app.mjs: project, application with domain and port, health path, deployment waited for', app.ok && app.out.includes('"status":"finished"') && !!created && created.body.includes('https://y.203-0-113-9.sslip.io') && created.body.includes('"ports_exposes":"3000"') && seen.some((x) => x.method === 'PATCH' && x.url === '/applications/app1'), app.out.slice(-300));
const health = await runScript(path.join(skills, 'health-check', 'check.mjs'), [`${fakeBase}/health`, '--timeout', '5']);
check('check.mjs: 200 as proof', health.ok && health.out.includes('"ok":true') && health.out.includes('"status":200'), health.out);
const unhealthy = await runScript(path.join(skills, 'health-check', 'check.mjs'), [`${fakeBase}/nope`, '--timeout', '1', '--every', '1']);
check('check.mjs: a 404 fails with the last status', !unhealthy.ok && unhealthy.out.includes('"ok":false'), unhealthy.out);

fake.close();
fs.rmSync(root, { recursive: true, force: true });
console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
