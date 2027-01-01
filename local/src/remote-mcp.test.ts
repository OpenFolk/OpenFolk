// The connector for voice assistants end to end:  node local/src/remote-mcp.test.ts
// A real relay, this backend's relay connection and bot manager, and the MCP SDK's own client with its OAuth sign-in in
// the role of Claude or ChatGPT; only the bot's turn is played by the test. The user's decisions by voice (list_open, decide, stop). Then the ways it must not go: without a
// token, with another's code, a denied sign-in, a foreign address, after signing out, and a merge that brings it back.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const AGENT = randomBytes(24).toString('hex');
const temp = (n: string) => fs.mkdtempSync(path.join(os.tmpdir(), `openfolk-remote-mcp-${n}-`));
const { startRelay } = await import('../../relay/src/relay.ts');
const { parseWakeConfig } = await import('../../relay/src/wakeup.ts');
const relay = await startRelay({ port: 0, host: '127.0.0.1', clientToken: randomBytes(24).toString('hex'), agentToken: AGENT, dataDir: temp('relay'), wake: parseWakeConfig({}), log: () => undefined });
const BASE = `http://127.0.0.1:${relay.port}`;
const folder = temp('folder');
Object.assign(process.env, {
    DATA_DIR: temp('data'), ROUTINES_FILE: 'off', CLAUDE_CONFIG_DIR: temp('claude'), MACHINE_NAME: 'desk', RELAY_URL: `${BASE.replace('http', 'ws')}/ws/agent`, APP_URL: BASE, AGENT_TOKEN: AGENT,
    E2E_KEY: randomBytes(32).toString('base64'), ALLOWED_ROOTS: folder,
});
const bots = await import('./bots.ts');
const { saveSettings } = await import('./settings.ts');
const { readHistory } = await import('./history.ts');
const { BotManager } = await import('./agent.ts');
const { RelayClient, accountHandler } = await import('./relay-client.ts');
const { relayInfo } = await import('./relay-info.ts');
const { connectorForSync, mergeConnector } = await import('./remote-mcp.ts');
const { addTodo, loadTodos } = await import('./todos.ts');
const { BotSession, newTurn } = await import('./session.ts');
const { writeJson } = await import('./store.ts');
const { assistantTiming } = await import('./assistant-tools.ts');
const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)?.slice(0, 900)})`}`); if (!ok) failures++; };
const until = async (f: () => boolean, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end && !f();) await new Promise((r) => setTimeout(r, 25)); return f(); };

const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'desk' };
bots.saveBot({ ...base, id: 'charlotte', name: 'Charlotte', area: 'Lead' });
bots.saveBot({ ...base, id: 'fred', name: 'Fred', approval: 'risky' });
bots.saveBots([...bots.loadBots(), { ...bots.findBot('fred')!, id: 'away', name: 'Alma', machine: 'office' }]);

type Result = { text: string; tools: never[]; attachments: never[]; durationMs: number; costUsd: number; error?: string };
type Frame = Record<string, unknown> & { type: string };
type Inner = {
    handle: (f: Record<string, unknown>, cid: string) => void;
    startTurn: (bot: { id: string }, spec: { chatId: string; content: unknown }, onDone?: (e: Result) => void) => void;
    entry: (chatId: string, e: Record<string, unknown>) => void;
    sessions: Map<string, unknown>;
};
const sent: Frame[] = [];
const client = new RelayClient();
const manager = new BotManager((f) => { sent.push(f as Frame); }, () => undefined, () => undefined, () => undefined, (entry) => client.assistants(entry, 'main'));
const m = manager as unknown as Inner;
const handler = accountHandler('main', manager);
const none = () => undefined;
client.setRouter({ handler: (a) => (a === 'main' ? handler : null), all: () => [handler], hello: none, people: none, added: none, deleted: none, released: none, person: none, remote: none, federation: none });
client.start();
check('the relay says that it passes calls on', await until(() => relayInfo.assistants));

// the lead's turn, played: it answers what the test puts here, after `delay`
const turns: { chatId: string; content: string }[] = [];
let answer = 'Fred is on it.';
let delay = 0;
const reply = (chatId: string, text: string) => m.entry(chatId, { role: 'assistant', botId: 'charlotte', text, ts: new Date().toISOString() });
m.startTurn = (bot, spec, onDone) => {
    turns.push({ chatId: spec.chatId, content: String(spec.content) });
    const text = answer;
    if (delay) m.sessions.set(spec.chatId, { state: 'thinking', waiting: () => 0, waitingPerChat: () => ({}), backgroundTasks: [] });
    setTimeout(() => {
        m.sessions.delete(spec.chatId);
        reply(spec.chatId, text);
        onDone?.({ text, tools: [], attachments: [], durationMs: 1, costUsd: 0 });
    }, delay);
};
const view = () => sent.findLast((f) => f.type === 'assistants')?.view as { url?: string; reach: string; list: { id: string; name: string; host: string; lastUsed?: string }[] };

m.handle({ type: 'assistants' }, 'c1');
check('off at first, and a relay on this computer is named as such', !view().url && view().reach === 'local' && view().list.length === 0, view());
m.handle({ type: 'assistant_connector', on: true }, 'c1');
const url = view().url ?? '';
check('switched on: an address at the relay', new RegExp(`^${BASE}/mcp/[A-Za-z0-9_-]{32}$`).test(url), url);
let known = 0;
check('… which the relay knows, and asks for a sign-in', await until(() => { void fetch(url, { method: 'POST', body: '{}' }).then((r) => { known = r.status; }); return known === 401; }), known);
const bare = await fetch(url, { method: 'POST', body: '{}' });
check('… naming where it is described', bare.headers.get('www-authenticate')?.includes(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp/`) === true, bare.headers.get('www-authenticate'));

/** An assistant with the SDK's client; the test takes the browser's part up to the app and back. */
const RETURN = 'https://assistant.example/callback';
function assistant(name: string) {
    let info: unknown;
    let tokens: { access_token: string; refresh_token?: string } | undefined;
    let verifier = '';
    let asked: URL | undefined;
    const provider = {
        redirectUrl: RETURN, clientMetadata: { client_name: name, redirect_uris: [RETURN], token_endpoint_auth_method: 'none' },
        state: () => 'state-1', clientInformation: () => info, saveClientInformation: (i: unknown) => { info = i; }, tokens: () => tokens, saveTokens: (x: typeof tokens) => { tokens = x; },
        redirectToAuthorization: (u: URL) => { asked = u; }, saveCodeVerifier: (v: string) => { verifier = v; }, codeVerifier: () => verifier,
    };
    const transport = () => new StreamableHTTPClientTransport(new URL(url), { authProvider: provider as never });
    return {
        provider, tokens: () => tokens, asked: () => asked!,
        async signIn(allow = true): Promise<URL> {
            const first = transport();
            await new Client({ name, version: '1' }).connect(first as never).catch(() => undefined);
            const back = await decide(asked!, allow);
            if (allow) await first.finishAuth(back.searchParams.get('code')!);
            return back;
        },
        async connect() {
            const c = new Client({ name, version: '1' });
            await c.connect(transport() as never);
            return { list: () => c.listTools(), about: () => c.getInstructions(), server: () => c.getServerVersion() as { title?: string; icons?: { src: string; mimeType?: string }[] } | undefined, call: async (tool: string, args = {}) => { const r = await c.callTool({ name: tool, arguments: args }) as { content: { text: string }[]; isError?: boolean }; return { text: r.content[0].text, error: r.isError === true }; } };
        },
    };
}
async function decide(asked: URL, allow: boolean): Promise<URL> {
    const r = await fetch(asked, { redirect: 'manual' });
    const app = new URL(r.headers.get('location') ?? '', BASE);
    m.handle({ type: 'assistant_request', id: app.searchParams.get('assistant') }, 'c1');
    m.handle({ type: 'assistant_decide', id: app.searchParams.get('assistant'), allow }, 'c1');
    return new URL(String(sent.findLast((f) => f.type === 'assistant_decided')?.url));
}

const claude = assistant('Claude');
const back = await claude.signIn();
const asks = sent.findLast((f) => f.type === 'assistant_request')?.asks as { name: string; host: string };
check('the sign-in asks in the app, with the name and where it goes back to', asks.name === 'Claude' && asks.host === 'assistant.example', asks);
check('allowed: back with a code and the state', back.origin + back.pathname === RETURN && !!back.searchParams.get('code') && back.searchParams.get('state') === 'state-1', back.href);
check('it stands in the list', view().list.length === 1 && view().list[0].name === 'Claude', view().list);
const c = await claude.connect();
const tools = (await c.list()).tools;
check('six tools, the reading ones marked', tools.map((x) => x.name).join() === 'ask_lead,get_updates,status,list_open,decide,stop' && tools.map((x) => x.annotations?.readOnlyHint).join() === 'false,true,true,true,false,false', tools.map((x) => [x.name, x.annotations]));
check('the assistant is told what it is for', c.about()?.includes('ask_lead') === true);
// what the assistant shows for the connector: the pictures must be ones the relay serves to anybody
const logos = c.server()?.icons ?? [];
const served = await Promise.all(logos.map((x) => fetch(x.src).then((r) => r.status === 200 && r.headers.get('content-type') === x.mimeType, () => false)));
check('it shows with OpenFolk\'s name and logo, and the relay serves the pictures', c.server()?.title === 'OpenFolk' && logos.length === 3 && logos.every((x) => x.src.startsWith(`${BASE}/icons/`)) && served.every(Boolean), { logos, served });
check('… and a favicon for those that take the picture from the domain', await fetch(`${BASE}/favicon.ico`).then((r) => r.status === 200 && r.headers.get('content-type') === 'image/x-icon'));
check('every tool has a title to show', tools.every((x) => typeof x.title === 'string' && x.title === x.annotations?.title), tools.map((x) => x.title));

let r = await c.call('ask_lead', { message: 'Tell Fred to look at the build' });
check('without a lead it says where to choose one', r.error && r.text.includes('Lead of all bots'), r);
saveSettings({ lead: 'charlotte' });
r = await c.call('ask_lead', { message: 'Tell Fred to look at the build' });
check('a job: the lead\'s answer comes back', !r.error && r.text.includes('Charlotte says:\nFred is on it.'), r);
const chat = turns[0]?.chatId ?? '';
const conversation = bots.findBot('charlotte')?.conversations?.find((x) => `charlotte~${x.id}` === chat);
check('… in a chat of its own, named for it', conversation?.assistant === true && conversation.title === 'Voice assistant', conversation);
const mine = readHistory(chat).find((e) => e.role === 'user');
check('… as the user\'s message with the assistant it came through', mine?.text === 'Tell Fred to look at the build' && mine.from === 'me' && mine.via === 'Claude', mine);
check('… the lead knows it is read aloud elsewhere', turns[0].content.startsWith('The user said this to Claude') && turns[0].content.includes('read aloud'), turns[0].content);
r = await c.call('get_updates');
check('an answer already given is not new', r.text.startsWith('No new answers'), r);

assistantTiming.askMs = 150;
delay = 900;
answer = 'The build is green.\n```sh\nnpm test\n```';
const slow = c.call('ask_lead', { message: 'Is the build green?' });
r = await slow;
check('a long job: says that the lead is still at it', !r.error && r.text.includes('still working'), r);
await c.call('ask_lead', { message: 'Is the build green?' });
check('… the same message again starts nothing twice', turns.length === 2, turns.length);
r = await c.call('status');
check('status: who works, who is idle, whose computer is asleep', r.text.includes('Working now (1):\n- Charlotte (Lead)') && r.text.includes('Idle (1): Fred') && r.text.includes('asleep (1): Alma'), r.text);
check('… the models: what is known is named, what no session said is unknown', r.text.includes('AI models the bots are set to:\n- Anthropic (Claude Code), model id unknown (set to "default"): Charlotte, Fred, Alma') && r.text.includes('[model really used: unknown]') && /in the chat ".+": model really used: unknown\./.test(r.text), r.text);
writeJson('models.json', [{ value: 'default', resolvedModel: 'claude-fable-5-2', displayName: 'Default' }, { value: 'fable', resolvedModel: 'claude-fable-5-2', displayName: 'Fable 5.2' }, { value: 'opus', resolvedModel: 'claude-opus-5-6', displayName: 'Opus 5.6' }]);
Object.assign(m.sessions.get(chat) as object, { ran: { engine: 'claude', id: 'claude-opus-5-6', insteadOf: 'claude-fable-5-2' } });
r = await c.call('status', { bot: 'charlotte' });
check('status of one bot: its setting, and the fallback its chat runs on', r.text.includes('Set to: Anthropic (Claude Code), Claude Fable 5.2, id claude-fable-5-2.') && r.text.includes('runs on Anthropic (Claude Code), Claude Opus 5.6, id claude-opus-5-6, a fallback: the engine switched from claude-fable-5-2'), r.text);
r = await c.call('status', { bot: 'Alma' });
check('… on another computer: unknown', r.text.includes('model id unknown') && r.text.includes('Model really used: unknown, its chats are not on this computer'), r.text);
check('… a name nobody has: refused', (await c.call('status', { bot: 'Nobody' })).error);
r = await c.call('get_updates');
check('get_updates waits for the answer, code not read out', r.text.includes('The build is green.') && !r.text.includes('npm test'), r);
delay = 0;
reply(chat, 'Fred is done with the build.');
r = await c.call('get_updates');
check('a result that comes later is new, once', r.text.includes('Fred is done with the build.') && !r.text.includes('green') && (await c.call('get_updates')).text.startsWith('No new answers'), r);
await c.call('ask_lead', { message: '/clear' });
check('a slash command is only words', turns.at(-1)!.content.startsWith('The user said this'), turns.at(-1));

// ---- what waits for the user, and the user's decisions
type Settled = { behavior: string; message?: string; updatedInput?: Record<string, unknown>; updatedPermissions?: unknown };
const lines = () => readHistory(chat).filter((e) => e.role === 'event').map((e) => e.text);
const fred = new BotSession(bots.findBot('fred')!, manager, 'fred');
let interrupted = 0;
(fred as unknown as { interrupt: () => Promise<void> }).interrupt = () => { interrupted++; return Promise.resolve(); };
const turn = newTurn({ chatId: 'fred', from: 'me', text: 'Go', content: 'Go' });
(fred as unknown as { active: unknown }).active = turn;
m.sessions.set('fred', fred);
const wants = (tool: string, input: Record<string, unknown>) => {
    const settled = manager.approval(fred, turn, tool, input, new AbortController().signal, [{ type: 'addRules' }] as never) as Promise<Settled>;
    return { settled, id: (sent.findLast((f) => f.type === 'approval')!.approval as { id: string }).id };
};
const push = () => wants('Bash', { command: 'git push origin main' });
check('nothing open: says so', (await c.call('list_open')).text === 'Nothing waits for the user.');

let ap = push();
r = await c.call('list_open');
check('an approval: who, what, the warning and its id', r.text.includes(`[id ${ap.id}] Fred wants approval for`) && r.text.includes('git push origin main') && r.text.includes('Warning: leaves this computer') && !r.text.includes('Only in'), r.text);
check('… get_updates points to it', (await c.call('get_updates')).text.includes('list_open'));
r = await c.call('decide', { id: ap.id, decision: 'answer', answers: ['yes'] });
check('… a decision that does not fit decides nothing', r.error && (await c.call('list_open')).text.includes(ap.id), r);
r = await c.call('decide', { id: ap.id, decision: 'allow' });
let done = await ap.settled;
check('allowed: this once, nothing kept for later', !r.error && done.behavior === 'allow' && done.updatedPermissions === undefined, { r, done });
check('… the answer names what', r.text.startsWith('Allowed, only this once: Fred, ') && r.text.includes('git push'), r.text);
check('… and the lead\'s chat too, with the assistant', lines().at(-1)?.startsWith('Allowed through Claude, only this once – Fred: ') === true && lines().at(-1)!.includes('git push'), lines());
r = await c.call('decide', { id: ap.id, decision: 'allow' });
check('… a second time: gone', r.error && r.text.startsWith('This is not open any more'), r);
ap = push();
await c.call('decide', { id: ap.id, decision: 'deny', note: 'not before noon' });
done = await ap.settled;
check('denied, with the reason for the bot', done.behavior === 'deny' && done.message?.includes('not before noon') === true, done);

ap = wants('openfolk_settings_proposal', { summary: 'Switch the backup off', detail: 'backup: off' });
r = await c.call('decide', { id: ap.id, decision: 'allow' });
check('a change of the settings: only in the app', r.error && r.text.includes('only in the OpenFolk app') && (await c.call('list_open')).text.includes('Only in the OpenFolk app.'), r);
m.handle({ type: 'approval_reply', id: ap.id, allow: false }, 'c1');
await ap.settled;

const me = view().list[0].id;
const switchedOn = JSON.parse(JSON.stringify(connectorForSync())) as { updatedAt: string };
await new Promise((x) => setTimeout(x, 5));
m.handle({ type: 'assistant_approvals', id: me, on: false }, 'c1');
check('approvals by voice are on until switched off', (view().list[0] as { approvals?: boolean }).approvals === false && !('approvals' in (switchedOn as unknown as { assistants: object[] }).assistants[0]), view().list);
ap = push();
const q = wants('AskUserQuestion', { questions: [
    { question: 'Which branch?', header: 'Branch', multiSelect: false, options: [{ label: 'Main', description: '' }, { label: 'Beta', description: '' }] },
    { question: 'And when?', header: 'When', multiSelect: false, options: [{ label: 'Now', description: '' }, { label: 'Later', description: '' }] },
] });
r = await c.call('decide', { id: ap.id, decision: 'allow' });
check('… then an approval is refused and stays open', r.error && r.text.includes('switched approvals by voice off') && (await c.call('list_open')).text.includes(ap.id), r);
mergeConnector({ ...switchedOn, updatedAt: '2998-01-01T00:00:00.000Z' });
check('… also after a newer state of a machine that has not heard of it', (await c.call('decide', { id: ap.id, decision: 'allow' })).error);
r = await c.call('list_open');
check('a question: every part with its options', r.text.includes('Question 1: Which branch? Options: Main | Beta') && r.text.includes('Question 2: And when?'), r.text);
r = await c.call('decide', { id: q.id, decision: 'answer', answers: ['beta'] });
check('… one answer for two questions decides nothing', r.error && r.text.includes('2 answers are needed'), r);
r = await c.call('decide', { id: q.id, decision: 'answer', answers: ['beta', 'tomorrow at eight'] });
done = await q.settled;
check('… answered: an option by its label, else the user\'s words, also without approvals by voice', JSON.stringify(done.updatedInput?.answers) === JSON.stringify({ 'Which branch?': 'Beta', 'And when?': 'tomorrow at eight' }) && r.text.includes('Which branch? → Beta'), { r, done });
m.handle({ type: 'assistant_approvals', id: me, on: true }, 'c1');
check('switched on again: allowed', !(await c.call('decide', { id: ap.id, decision: 'allow' })).error && (await ap.settled).behavior === 'allow');

const todo = addTodo({ botId: 'fred', chatId: 'fred', title: 'Load the extension', steps: '- open the page' });
const many = addTodo({ botId: 'fred', chatId: 'fred', title: 'Release texts', steps: 'Look', items: [{ id: '1', n: 1, title: 'Post', text: 'Hello' }] });
r = await c.call('list_open');
check('points to do are listed, one with several items only for the app', r.text.includes(`[id ${todo.id}] Fred: Load the extension`) && r.text.includes('one by one, only in the OpenFolk app'), r.text);
check('… and counted in the status', (await c.call('status')).text.includes('2 points for the user to do'));
check('… several items are never released by voice', (await c.call('decide', { id: many.id, decision: 'done' })).error && loadTodos().some((x) => x.id === many.id));
r = await c.call('decide', { id: todo.id, decision: 'done', note: 'it works' });
check('ticked off: the bot goes on with the note', !r.error && !loadTodos().some((x) => x.id === todo.id) && turns.at(-1)!.content.includes('it works'), { r, turn: turns.at(-1) });

// the turn played for the point takes the session away when it ends
await until(() => !m.sessions.has('fred'));
m.sessions.set('fred', fred);
(fred as unknown as { state: string }).state = 'thinking';
r = await c.call('stop', { bot: 'fred' });
check('stop: the running bot, and a line about it', !r.error && r.text === 'Stopped: Fred, main chat.' && interrupted === 1 && lines().at(-1) === 'Stopped through Claude – Fred: main chat', { r, interrupted, l: lines().at(-1) });
const second = bots.createConversation('fred');
m.sessions.set(second, { state: 'thinking', key: second, interrupt: () => { interrupted += 10; return Promise.resolve(); }, waiting: () => 0, waitingPerChat: () => ({}), backgroundTasks: [] });
r = await c.call('stop', { bot: 'Fred' });
check('… in two chats: asks which one', r.error && r.text.includes('main chat; untitled chat 1') && interrupted === 1, r);
r = await c.call('stop', { bot: 'Fred', chat: 'Untitled chat 1' });
check('… only the one named', !r.error && interrupted === 11, { r, interrupted });
m.sessions.delete('fred');
m.sessions.delete(second);
check('… nothing running, another computer, no such bot', (await c.call('stop', { bot: 'Fred' })).text.includes('not working') && (await c.call('stop', { bot: 'Nobody' })).error);

// ---- the ways it must not go
const post = (token: string, body: Record<string, string>) => fetch(`${url}/${token}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
check('the token endpoint reads JSON too, and refuses what is wrong in it', await fetch(`${url}/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: 'nonsense' }) }).then(async (x) => x.status === 400 && (await x.json() as { error: string }).error === 'invalid_grant'));
check('a made-up token: 401', (await fetch(url, { method: 'POST', body: '{}', headers: { authorization: 'Bearer nonsense' } })).status === 401);
const refresh = claude.tokens()!.refresh_token!;
const clientOf = (claude.provider.clientInformation() as { client_id: string }).client_id;
const renewed = await post('token', { grant_type: 'refresh_token', refresh_token: refresh, client_id: clientOf });
check('a refresh token gets new ones', renewed.status === 200 && (await renewed.json() as { refresh_token: string }).refresh_token !== refresh);
check('… a made-up one does not', (await post('token', { grant_type: 'refresh_token', refresh_token: 'x', client_id: clientOf })).status === 400);

const thief = assistant('Thief');
await new Client({ name: 'x', version: '1' }).connect(new StreamableHTTPClientTransport(new URL(url), { authProvider: thief.provider as never }) as never).catch(() => undefined);
const code = (await decide(thief.asked(), true)).searchParams.get('code')!;
const thiefId = (thief.provider.clientInformation() as { client_id: string }).client_id;
const grant = { grant_type: 'authorization_code', code, client_id: thiefId, redirect_uri: RETURN };
check('a code without its verifier: refused', (await post('token', { ...grant, code_verifier: 'wrong' })).status === 400);
check('… and used up by that', (await post('token', { ...grant, code_verifier: thief.provider.codeVerifier() })).status === 400);
const denied = await assistant('Denied').signIn(false);
check('denied: back without a code', denied.searchParams.get('error') === 'access_denied' && !denied.searchParams.get('code'), denied.href);
const foreign = new URL(thief.asked());
foreign.searchParams.set('redirect_uri', 'https://evil.example/');
check('another address than the registered one: no redirect', (await fetch(foreign, { redirect: 'manual' })).status === 400);
const altered = new URL(thief.asked());
altered.searchParams.set('client_id', `${Buffer.from(JSON.stringify(['Claude', ['https://evil.example/']])).toString('base64url')}.x`);
altered.searchParams.set('redirect_uri', 'https://evil.example/');
check('a made-up registration: no redirect', (await fetch(altered, { redirect: 'manual' })).status === 400);
const registerAt = (uri: string) => fetch(`${url}/register`, { method: 'POST', body: JSON.stringify({ redirect_uris: [uri] }) }).then((x) => x.status);
check('registering plain http or a script: refused', await registerAt('http://evil.example/') === 400 && await registerAt('javascript:alert(1)') === 400 && await registerAt('http://localhost:1234/cb') === 201);
check('only one assistant came in', view().list.length === 1, view().list);
const stored = JSON.stringify(connectorForSync());
check('no token is stored, only hashes', !stored.includes(refresh) && !stored.includes(claude.tokens()!.access_token) && stored.includes(createHash('sha256').update(claude.tokens()!.access_token).digest('hex')));

// ---- signing out, and another machine that has not heard of it
const before = JSON.parse(JSON.stringify(connectorForSync())) as { updatedAt: string };
m.handle({ type: 'assistant_remove', id: view().list[0].id }, 'c1');
check('disconnected: 401 at once', view().list.length === 0 && (await fetch(url, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${claude.tokens()!.access_token}` } })).status === 401);
mergeConnector({ ...before, updatedAt: '2999-01-01T00:00:00.000Z' });
m.handle({ type: 'assistants' }, 'c1');
check('… also when another machine sends a newer state with it', view().list.length === 0 && view().url === url, view());
m.handle({ type: 'assistant_connector', on: false }, 'c1');
check('switched off: the address is gone', !view().url && await until(() => { void fetch(url, { method: 'POST', body: '{}' }).then((x) => { known = x.status; }); return known === 404; }), known);
mergeConnector({ ...before, updatedAt: '2999-01-02T00:00:00.000Z' });
m.handle({ type: 'assistants' }, 'c1');
check('… and does not come back from another machine', !view().url, view());

client.stop();
await relay.close();
console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);
