// Tests for the user's own OpenAI-compatible endpoint as an engine: the address, the model list, OpenCode's config, and
// saving it through the machine settings (a key never goes to another server):  node local/src/endpoint.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-endpoint-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-endpoint-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.OPENCODE_BIN = 'opencode';
const { cleanEndpointUrl, sameServer } = await import('./endpoint-url.ts');
const { EndpointKeyError, KEY_VAR, endpointModels, fetchEndpoint, namedModels, resetEndpointCache } = await import('./endpoint.ts');
const { ENDPOINT } = await import('./acp.ts');
const { BotManager } = await import('./agent.ts');
const { botSettingsChange } = await import('./settings-bot.ts');
const machine = await import('./machine-settings.ts');
const { engineModelId, engineOf, runtimeOf } = await import('../../shared/protocol.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

function fakeFetch(answers: Record<string, { status: number; body?: unknown }>) {
    const asked: { url: string; auth: string }[] = [];
    const get = (async (url: string | URL, init?: RequestInit) => {
        asked.push({ url: String(url), auth: String((init?.headers as Record<string, string>)?.authorization ?? '') });
        const a = answers[String(url)] ?? { status: 404 };
        return new Response(typeof a.body === 'string' ? a.body : JSON.stringify(a.body ?? {}), { status: a.status });
    }) as typeof fetch;
    return { get, asked };
}
const failure = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e);

// The address
check('address: trailing slash and the path of one call go', cleanEndpointUrl(' https://api.deepseek.com/ ') === 'https://api.deepseek.com' && cleanEndpointUrl('https://x.example/api/v1/chat/completions') === 'https://x.example/api/v1');
const http = ['http://localhost:11434', 'http://127.0.0.1:1234/v1', 'http://192.168.1.5:8000', 'http://100.100.1.2', 'http://ollama:11434', 'http://box.local', 'http://[::1]:8080'];
check('plain http inside the own network', http.every((u) => cleanEndpointUrl(u) !== ''), http.filter((u) => !cleanEndpointUrl(u)));
const bad = ['http://api.example.com/v1', 'http://8.8.8.8', 'http://169.254.169.254', 'http://172.32.0.1', 'https://user:pw@x.example', 'https://x.example/v1?key=1', 'ftp://localhost', 'localhost:11434', 'http://10.evil.example', 'x'];
check('anything else is refused', bad.every((u) => cleanEndpointUrl(u) === ''), bad.filter((u) => cleanEndpointUrl(u)));
check('same server: by origin', sameServer('https://a.example/v1', 'https://a.example') && !sameServer('https://a.example', 'https://b.example') && !sameServer('http://a:1', 'http://a:2'));

// The models
check('an engine of its own, a model with a tag keeps it', engineOf('endpoint:qwen3:8b') === 'endpoint' && engineModelId('endpoint:qwen3:8b') === 'qwen3:8b' && runtimeOf('endpoint:claude-x') === 'endpoint');
{
    const f = fakeFetch({ 'http://localhost:11434/v1/models': { status: 200, body: { object: 'list', data: [{ id: 'qwen3:8b' }, { id: 'nomic-embed-text' }, { id: 'has space' }] } } });
    const m = await fetchEndpoint('http://localhost:11434', '', [], f.get);
    check('Ollama: found under /v1, without a key; no embeddings, no unusable names', m.base === 'http://localhost:11434/v1' && m.models.map((x) => x.id).join() === 'qwen3:8b' && f.asked.every((a) => !a.auth), m);
}
{
    const f = fakeFetch({ 'https://api.example.com/models': { status: 200, body: '<html>' }, 'https://api.example.com/v1/models': { status: 200, body: { data: [{ id: 'a' }, { id: 'b' }] } } });
    const m = await fetchEndpoint('https://api.example.com', 'k', ['b', 'c'], f.get);
    check('a web page is no list; the models named count', m.base === 'https://api.example.com/v1' && m.models.map((x) => x.id).join() === 'b,c' && f.asked[0].auth === 'Bearer k', m);
}
{
    const m = await fetchEndpoint('https://x.example/api/v3', '', ['m'], fakeFetch({}).get);
    check('without a list the models named do, at the address given', m.base === 'https://x.example/api/v3' && m.models[0].id === 'm', m);
    check('… and at a bare address under /v1', (await fetchEndpoint('https://x.example', '', ['m'], fakeFetch({}).get)).base === 'https://x.example/v1');
    const none = await failure(fetchEndpoint('https://x.example', '', [], fakeFetch({}).get));
    check('neither: an error, but not about the key', none !== null && !(none instanceof EndpointKeyError));
    check('refused: EndpointKeyError', await failure(fetchEndpoint('https://x.example/v1', 'bad', ['m'], fakeFetch({ 'https://x.example/v1/models': { status: 401 } }).get)) instanceof EndpointKeyError);
    const off = await failure(fetchEndpoint('http://localhost:1', '', ['m'], (async () => { throw new TypeError('fetch failed'); }) as typeof fetch));
    check('not reachable: an error with the address', off !== null && off.message.includes('http://localhost:1'), off?.message);
}
check('names separated by commas or lines, once each', namedModels(' a, b\nc,,a ').join() === 'a,b,c');

// OpenCode on it
check('without an address nothing starts', !(await ENDPOINT.signedIn!()));
machine.saveMachineSettings({ endpointUrl: 'http://localhost:11434/', endpointModels: '' });
{
    resetEndpointCache();
    const f = fakeFetch({ 'http://localhost:11434/v1/models': { status: 200, body: { data: [{ id: 'qwen3:8b' }] } } });
    await endpointModels(true, f.get);
    process.env.OPENAI_API_KEY = 'foreign';
    const env = ENDPOINT.command().env;
    const c = JSON.parse(env.OPENCODE_CONFIG_CONTENT ?? '{}');
    check('the only provider, its models, every tool asks', c.enabled_providers.join() === 'endpoint' && c.model === 'endpoint/qwen3:8b' && c.provider.endpoint.options.baseURL === 'http://localhost:11434/v1'
        && c.permission.bash === 'ask' && ENDPOINT.modelValue!('qwen3:8b') === 'endpoint/qwen3:8b', c);
    check('no key stored: none in the config, none of the environment', !('apiKey' in c.provider.endpoint.options) && !(KEY_VAR in env) && !env.OPENAI_API_KEY);
    machine.saveEngineKey('endpoint', 'sk-own');
    await endpointModels(false, f.get);
    const withKey = ENDPOINT.command().env;
    check('a stored key: in its own variable, not in the config; the list asked anew with it', withKey[KEY_VAR] === 'sk-own' && !withKey.OPENCODE_CONFIG_CONTENT!.includes('sk-own') && f.asked.at(-1)!.auth === 'Bearer sk-own');
}

// Saving it: through the frame the app sends
{
    globalThis.fetch = fakeFetch({}).get;
    const sent: { type: string; message?: string }[] = [];
    const m = new BotManager((f: unknown) => { sent.push(f as { type: string }); }) as unknown as { handle: (f: unknown, cid: string) => void; refreshModels: () => void; updateAgents: (o: string[]) => void };
    m.refreshModels = () => undefined;
    m.updateAgents(['workstation']);
    const save = (settings: object, more: object = {}) => m.handle({ type: 'machine_settings_save', settings, ...more }, 'c');
    save({ endpointUrl: 'http://localhost:11434/v1' });
    check('another path on the same server keeps the key', machine.engineKey('endpoint') === 'sk-own' && machine.machineSettings().endpointUrl === 'http://localhost:11434/v1');
    save({ endpointUrl: 'http://api.example.com' });
    check('an address that cannot be used: said, nothing changed', sent.some((f) => f.type === 'error') && machine.machineSettings().endpointUrl === 'http://localhost:11434/v1' && machine.engineKey('endpoint') === 'sk-own');
    save({ endpointUrl: 'https://elsewhere.example/v1' });
    check('another server: the old key is gone', machine.engineKey('endpoint') === '' && machine.machineSettings().endpointUrl === 'https://elsewhere.example/v1');
    save({ endpointUrl: 'https://third.example/v1' }, { engineKeys: { endpoint: 'sk-new' } });
    check('… with a new key in the same frame that one counts', machine.engineKey('endpoint') === 'sk-new');
}
{
    const c = botSettingsChange({ machine: { endpointUrl: 'https://x.example/v1' } });
    check('a bot sets the address only on a card that shows it', typeof c !== 'string' && c.card && c.lines.join().includes('https://x.example/v1'), c);
    check('… not one that cannot be used', typeof botSettingsChange({ machine: { endpointUrl: 'http://x.example' } }) === 'string');
}

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true });
console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
