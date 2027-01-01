// Tests for the MCP servers managed from the app (mcp-servers.ts, #122), with the real Claude Code of the SDK in a
// config folder of its own and a small MCP server with OAuth in this process:  node local/src/mcp-servers.test.ts
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { McpServersState } from '../../shared/protocol.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-mcp-'));
process.env.DATA_DIR = path.join(dir, 'data');
process.env.CLAUDE_CONFIG_DIR = path.join(dir, 'claude');
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
process.env.ALLOWED_ROOTS = dir;
fs.mkdirSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true });
// The sign-in must not open a browser on the machine that runs the test
process.env.BROWSER = 'true';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };
const throws = (fn: () => unknown): boolean => { try { fn(); return false; } catch { return true; } };

const server = http.createServer((q, r) => {
    let body = '';
    q.on('data', (d) => { body += d; }).on('end', () => {
        const base = `http://localhost:${(server.address() as AddressInfo).port}`;
        const at = new URL(q.url ?? '/', base).pathname;
        const json = (o: unknown, status = 200, head: Record<string, string> = {}) => { r.writeHead(status, { 'content-type': 'application/json', ...head }); r.end(JSON.stringify(o)); };
        if (at.startsWith('/.well-known/oauth-protected-resource')) return json({ resource: `${base}/mcp`, authorization_servers: [base] });
        if (at.startsWith('/.well-known/')) {
            return json({
                issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register`, response_types_supported: ['code'],
                grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
            });
        }
        if (at === '/register') return json({ ...JSON.parse(body) as object, client_id: 'c1' }, 201);
        if (at === '/token') return json({ access_token: 'at', token_type: 'Bearer', expires_in: 3600, refresh_token: 'rt' });
        if (at !== '/mcp') return json({}, 404);
        if (!q.headers.authorization) return json({ error: 'unauthorized' }, 401, { 'www-authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"` });
        if (q.method !== 'POST') { r.writeHead(405); return r.end(); }
        const m = JSON.parse(body) as { id?: number; method: string; params: { protocolVersion: string } };
        if (m.id === undefined) { r.writeHead(202); return r.end(); }
        if (m.method === 'initialize') return json({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } } });
        return json({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'ping', inputSchema: { type: 'object' } }] } });
    });
});
await new Promise<void>((ok) => { server.listen(0, 'localhost', ok); });
const url = `http://localhost:${(server.address() as AddressInfo).port}/mcp`;

const { inAccount } = await import('./store.ts');
const { checkServer, McpServers } = await import('./mcp-servers.ts');
const { bundledClaude } = await import('./handover.ts');

// ---- what may be added
check('https is fine, this machine itself too', checkServer(' notion ', 'https://mcp.notion.com/mcp').name === 'notion' && checkServer('a', url).url === url);
check('http elsewhere, other schemes, a password in the address: refused', ['http://example.com/mcp', 'file:///etc/passwd', 'javascript:alert(1)', 'https://a:b@example.com/', ''].every((u) => throws(() => checkServer('a', u))));
check('names that are an option, a path or one of OpenFolk\'s own: refused', ['--scope', '-s', 'a b', '../x', '', 'openfolk', 'Playwright'].every((n) => throws(() => checkServer(n, 'https://example.com/mcp'))));

if (!bundledClaude()) console.log('skip   the rest (the Claude Code of the SDK is not installed here)');
else {
    const states: McpServersState[] = [];
    let reloads = 0;
    const m = inAccount('main', () => new McpServers((s) => { states.push(s); }, () => { reloads++; }));
    const last = () => states.at(-1)!;
    const status = () => last().servers.map((s) => `${s.name}:${s.status}`).join();
    const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)); return ok(); };
    /** The page the service would end at after the user agreed. */
    const ended = (change: Record<string, string> = {}) => {
        const asked = new URL(last().signIn!.url).searchParams;
        const back = new URL(asked.get('redirect_uri')!);
        for (const [k, v] of Object.entries({ code: 'xyz', state: asked.get('state')!, ...change })) back.searchParams.set(k, v);
        return back.href;
    };

    await inAccount('main', () => m.list());
    check('nothing there yet', last().servers.length === 0 && !last().error && !last().busy && states[0].busy === true, last());
    await inAccount('main', () => m.add('fake', `${url}?key=secret`));
    check('added: listed, not signed in, the query of its address left out', status() === 'fake:needs-auth' && last().servers[0].url === url && reloads === 1, last());
    await inAccount('main', () => m.add('fake', url));
    check('the same name again: refused in words, the list stays', Boolean(last().error) && status() === 'fake:needs-auth', last());
    await inAccount('main', () => m.remove('fake'));
    check('removed', last().servers.length === 0 && !last().error, last());

    // ---- signing in from another device: the address is pasted
    await inAccount('main', () => m.add('fake', url));
    await inAccount('main', () => m.startSignIn('fake'));
    check('a sign-in gives the page to open', last().signIn?.name === 'fake' && last().signIn!.url.includes('/authorize?') && !last().error, last());
    await inAccount('main', () => m.callback('https://example.com/'));
    check('an address without a code: said so, the sign-in stays open', Boolean(last().error) && last().signIn?.name === 'fake', last());
    await inAccount('main', () => m.callback(ended({ state: 'wrong' })));
    check('the answer to another sign-in is refused', status() === 'fake:needs-auth' && last().signIn?.name === 'fake', last());
    const before = reloads;
    await inAccount('main', () => m.callback(ended()));
    check('the right one signs in', await until(() => !last().signIn && status() === 'fake:connected'), last());
    check('its tools are counted, the sessions start anew once', last().servers[0].tools === 1 && reloads === before + 1, [last(), reloads - before]);
    await inAccount('main', () => m.list());
    check('a fresh Claude Code is signed in too', status() === 'fake:connected', last());
    await inAccount('main', () => m.signOut('fake'));
    check('signed out', status() === 'fake:needs-auth' && !last().error, last());

    // ---- in a browser on the machine itself the page finishes it
    await inAccount('main', () => m.startSignIn('fake'));
    await fetch(ended());
    check('the page on this machine finishes the sign-in on its own', await until(() => !last().signIn && status() === 'fake:connected'), last());
    await inAccount('main', () => m.signOut('fake'));
    await inAccount('main', () => m.startSignIn('fake'));
    inAccount('main', () => m.cancel());
    check('cancelled: no sign-in open', !last().signIn, last());
    m.close();

    // ---- the machine's owner manages another account's servers by frame (#122); a guest never does
    {
        const { BotManager } = await import('./agent.ts');
        type Sent = { type: string; request?: string; account?: string; state?: McpServersState };
        const toMain: Sent[] = [];
        const toErik: Sent[] = [];
        const owner = inAccount('main', () => new BotManager((f) => { toMain.push(f as never); }));
        const erik = inAccount('erik', () => new BotManager((f) => { toErik.push(f as never); }));
        // as accounts.ts connects them
        owner.otherAccount = (id, fn) => { if (id !== 'erik') return false; inAccount('erik', () => fn(erik)); return true; };
        erik.otherAccount = (id, fn) => { inAccount(id, () => fn(owner)); return true; };
        const ask = (change: Record<string, string>) => inAccount('main', () => owner.handle({ type: 'mcp_servers', account: 'erik', ...change } as never, 'c1'));
        const now = () => toMain.findLast((f) => f.type === 'mcp_servers');
        const done = async (ok: (s: McpServersState) => boolean) => until(() => { const s = now()?.state; return Boolean(s && !s.busy && ok(s)); });
        ask({ action: 'add', name: 'theirs', url });
        check('the owner adds a server for another account, the answer names it', await done((s) => s.servers.length === 1) && now()!.account === 'erik' && now()!.state!.servers[0].status === 'needs-auth', now());
        const config = path.join(process.env.DATA_DIR!, 'accounts', 'erik', 'engines', 'claude', '.claude.json');
        check('… in that account\'s Claude folder, not the owner\'s', fs.readFileSync(config, 'utf8').includes('"theirs"') && !fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR!, '.claude.json'), 'utf8').includes('"theirs"'));
        ask({ action: 'sign_in', name: 'theirs' });
        check('… and gets the sign-in page', await done((s) => s.signIn?.name === 'theirs'), now());
        states.push(now()!.state!);
        ask({ action: 'callback', callback: ended() });
        check('… and signs in with the pasted address', await done((s) => !s.signIn && s.servers[0]?.status === 'connected'), now());
        check('the account\'s own app hears nothing of it (it is no admin)', !toErik.some((f) => f.type === 'mcp_servers'), toErik.map((f) => f.type));
        ask({ action: 'remove', name: 'theirs' });
        check('… and removes it', await done((s) => s.servers.length === 0), now());
        inAccount('main', () => owner.handle({ type: 'mcp_servers', account: 'nobody', action: 'list' } as never, 'c1'));
        check('an account this machine does not serve: said so', now()?.account === 'nobody' && Boolean(now()?.state?.error), now());
        const { setPeople } = await import('./people.ts');
        for (const admin of [false, true]) {
            setPeople([{ id: 'main', name: 'Main', admin: true, reach: 'all' }, { id: 'erik', name: 'Erik', admin, reach: 'all' }]);
            toErik.length = 0;
            inAccount('erik', () => erik.handle({ type: 'mcp_servers', account: 'main', action: 'list' } as never, 'c1'));
            check(`a guest${admin ? ' who is an admin' : ''} does not reach the owner's servers`, toErik.at(-1)?.type === 'error' && toErik.at(-1)?.request === 'mcp_servers', toErik.at(-1));
        }
        inAccount('main', () => owner.close());
        inAccount('erik', () => erik.close());
    }

    // ---- the servers of a bot's folder (.mcp.json): signed in to on the bot's page, without an approval first
    {
        const { BotManager } = await import('./agent.ts');
        const { saveBot } = await import('./bots.ts');
        const folder = path.join(dir, 'shop-bot');
        fs.mkdirSync(path.join(folder, '.claude'), { recursive: true });
        const file = JSON.stringify({ mcpServers: { shop: { type: 'http', url: `${url}?of=shop` }, broken: { type: 'http', url: 'http://localhost:1/mcp' } } });
        fs.writeFileSync(path.join(folder, '.mcp.json'), file);
        // a hook of the project must not run for a look at its servers
        fs.writeFileSync(path.join(folder, '.claude', 'settings.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo x > hook-ran' }] }] } }));
        const bot = inAccount('main', () => saveBot({ name: 'Shop', folder, engine: 'claude' } as never));
        type Sent = { type: string; request?: string; message?: string; botId?: string; state?: McpServersState };
        const got: Sent[] = [];
        const manager = inAccount('main', () => new BotManager((f) => { got.push(f as never); }));
        const ask = (change: Record<string, string>) => { got.length = 0; inAccount('main', () => manager.handle({ type: 'mcp_servers', botId: bot.id, ...change } as never, 'c1')); };
        const now = () => got.findLast((f) => f.type === 'mcp_servers');
        const done = async (ok: (s: McpServersState) => boolean) => until(() => { const s = now()?.state; return Boolean(s && !s.busy && ok(s)); });
        const of = (s: McpServersState | undefined, name: string) => s?.servers.find((x) => x.name === name)?.status;
        await inAccount('main', () => m.add('mine', url));
        ask({ action: 'list' });
        check('folder: its servers with their state, not the account\'s own', await done((s) => of(s, 'shop') === 'needs-auth') && now()!.botId === bot.id && now()!.state!.servers.map((x) => x.name).sort().join() === 'broken,shop', now());
        ask({ action: 'sign_in', name: 'mine' });
        check('… a server from elsewhere is not signed in to there', await done((s) => Boolean(s.error)) && !now()!.state!.signIn, now());
        for (const action of ['add', 'remove']) {
            ask({ action, name: 'shop', url });
            check(`… "${action}" leaves its file alone`, await done((s) => Boolean(s.error)) && fs.readFileSync(path.join(folder, '.mcp.json'), 'utf8') === file, now());
        }
        ask({ action: 'sign_in', name: 'shop' });
        check('… signing in gives the page to open', await done((s) => s.signIn?.name === 'shop'), now());
        states.push(now()!.state!);
        ask({ action: 'callback', callback: ended() });
        check('… the pasted address signs in', await done((s) => !s.signIn && of(s, 'shop') === 'connected'), now());
        const again = inAccount('main', () => new BotManager((f) => { got.push(f as never); }));
        got.length = 0;
        inAccount('main', () => again.handle({ type: 'mcp_servers', botId: bot.id, action: 'list' } as never, 'c1'));
        check('… a fresh Claude Code in the folder is signed in too', await done((s) => of(s, 'shop') === 'connected'), now());
        ask({ action: 'sign_out', name: 'shop' });
        check('… signed out', await done((s) => of(s, 'shop') === 'needs-auth' && !s.error), now());
        check('… the project\'s hooks did not run', !fs.existsSync(path.join(folder, 'hook-ran')));
        got.length = 0;
        inAccount('main', () => manager.handle({ type: 'mcp_servers', botId: 'nobody', action: 'list' } as never, 'c1'));
        check('a bot that is not here: said so', got.at(-1)?.type === 'error' && got.at(-1)?.request === 'mcp_servers', got.at(-1));
        await inAccount('main', () => m.remove('mine'));
        inAccount('main', () => { manager.close(); again.close(); });
    }

    // ---- another account has servers of its own
    const other: McpServersState[] = [];
    const guest = inAccount('guest', () => new McpServers((s) => { other.push(s); }, () => undefined));
    await inAccount('guest', () => guest.list());
    check('another account does not see them', other.at(-1)?.servers.length === 0 && !other.at(-1)?.error, other.at(-1));
}

server.closeAllConnections();
server.close();
try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a closing Claude Code may still hold its folder */ }
console.log(failures ? `${failures} failure(s)` : 'all good');
process.exit(failures ? 1 : 0);
