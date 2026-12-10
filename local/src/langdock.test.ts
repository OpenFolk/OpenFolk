// Tests for Langdock as an engine: the model list and the way in, the routing of its models, the environment of
// Claude Code and the config of OpenCode on it:  node local/src/langdock.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-langdock-'));
process.env.ROUTINES_FILE ??= 'off';
const { CLASSIC, GATEWAY, KEY_VAR, LangdockKeyError, claudeEnvFor, defaultModel, fetchModels, knownModels, langdockModels, modelsOf, opencodeConfig, resetLangdockCache } = await import('./langdock.ts');
const { LANGDOCK } = await import('./acp.ts');
const machine = await import('./machine-settings.ts');
const { engineOf, engineModelId, langdockOnClaude, runtimeOf } = await import('../../shared/protocol.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

/** A fetch that answers per URL; records the URLs and the auth headers asked with. */
function fakeFetch(answers: Record<string, { status: number; body?: unknown }>) {
    const asked: { url: string; auth: string }[] = [];
    const get = (async (url: string | URL, init?: RequestInit) => {
        const u = String(url);
        asked.push({ url: u, auth: String((init?.headers as Record<string, string>)?.authorization ?? '') });
        const a = answers[u] ?? { status: 404 };
        return new Response(JSON.stringify(a.body ?? {}), { status: a.status, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    return { get, asked };
}

// Engine and runtime of a model
check('langdock is an engine', engineOf('langdock') === 'langdock' && engineOf('langdock:gpt-5.2') === 'langdock' && engineModelId('langdock:gpt-5.2') === 'gpt-5.2');
check('a Claude model of Langdock runs on Claude Code', langdockOnClaude('langdock:claude-sonnet-4-6-default') && runtimeOf('langdock:claude-sonnet-4-6-default') === 'claude'
    && runtimeOf('langdock:anthropic/claude-opus-5-5') === 'claude');
check('the others on Langdock (OpenCode)', runtimeOf('langdock:gpt-5.2') === 'langdock' && runtimeOf('langdock:gemini-2.5-pro') === 'langdock' && !langdockOnClaude('claude-opus-5-5'));
check('Claude and the other engines unchanged', runtimeOf('opus') === 'claude' && runtimeOf('default') === 'claude' && runtimeOf('opencode:x') === 'opencode');

// The model list
const list = modelsOf({ data: [
    { id: 'claude-sonnet-4-6-default', display_name: 'Claude Sonnet 4.6' }, { id: 'gpt-5.2' }, { id: 'text-embedding-3-large' },
    { id: 'gemini-2.5-pro', operations: ['chat', 'responses'] }, { id: 'imagen', operations: ['images'] }, { id: 'gpt-5.2' }, { id: '' },
] });
check('chat models once each, with their names', JSON.stringify(list) === JSON.stringify([
    { id: 'claude-sonnet-4-6-default', name: 'Claude Sonnet 4.6' }, { id: 'gpt-5.2', name: 'gpt-5.2' }, { id: 'gemini-2.5-pro', name: 'gemini-2.5-pro' },
]), list);
check('no list, no models', modelsOf(null).length === 0 && modelsOf({ data: 'x' }).length === 0);

// The way in
{
    const f = fakeFetch({ [`${GATEWAY}/v1/models`]: { status: 200, body: { data: [{ id: 'claude-opus-5-5' }, { id: 'gpt-5.2' }] } } });
    const m = await fetchModels('ld-key', f.get);
    check('gateway: all models', m.route === 'gateway' && m.models.length === 2, m);
    check('… asked with the key as bearer token', f.asked.length === 1 && f.asked[0].auth === 'Bearer ld-key', f.asked);
}
{
    const f = fakeFetch({
        [`${GATEWAY}/v1/models`]: { status: 403, body: { error: 'model_gateway_not_enabled' } },
        [`${CLASSIC}/anthropic/eu/v1/models`]: { status: 200, body: { data: [{ id: 'claude-sonnet-4-6-default', display_name: 'Claude Sonnet 4.6', type: 'model' }] } },
        [`${CLASSIC}/openai/eu/v1/models`]: { status: 200, body: { data: [{ id: 'gpt-5.2' }, { id: 'claude-ignored' }] } },
    });
    const m = await fetchModels('ld-key', f.get);
    check('without the gateway: the classic API, Claude from /anthropic, the rest from /openai', m.route === 'classic'
        && m.models.map((x) => x.id).join() === 'claude-sonnet-4-6-default,gpt-5.2', m);
}
{
    const f = fakeFetch({ [`${GATEWAY}/v1/models`]: { status: 401 }, [`${CLASSIC}/anthropic/eu/v1/models`]: { status: 401 }, [`${CLASSIC}/openai/eu/v1/models`]: { status: 401 } });
    const e = await fetchModels('bad', f.get).catch((x: unknown) => x);
    check('a key refused everywhere: LangdockKeyError', e instanceof LangdockKeyError);
}
{
    const f = fakeFetch({ [`${GATEWAY}/v1/models`]: { status: 502 } });
    const e = await fetchModels('ld-key', f.get).catch((x: unknown) => x);
    check('gateway down: an error, but not about the key', e instanceof Error && !(e instanceof LangdockKeyError));
}

// The key of the machine settings, and what runs on it
{
    resetLangdockCache();
    const none = await langdockModels(true).catch((x: unknown) => x);
    check('without a key: LangdockKeyError, and OpenCode does not start', none instanceof LangdockKeyError && !(await LANGDOCK.signedIn!()));
    machine.saveEngineKey('langdock', 'ld-secret');
    check('a stored key counts only in key mode', (await langdockModels(true).catch((x: unknown) => x)) instanceof LangdockKeyError);
    machine.saveMachineSettings({ engineAuth: { langdock: 'apikey' } });
    const f = fakeFetch({ [`${GATEWAY}/v1/models`]: { status: 200, body: { data: [{ id: 'gpt-5.2' }, { id: 'claude-opus-5-5' }] } } });
    const m = await langdockModels(true, f.get);
    check('the list of the stored key is kept', knownModels() === m && defaultModel() === 'claude-opus-5-5');
    check('plain "Langdock" without a Claude model: the first one', defaultModel({ route: 'gateway', models: [{ id: 'gpt-5.2', name: 'gpt-5.2' }] }) === 'gpt-5.2');

    const env = claudeEnvFor('claude-opus-5-5');
    check('Claude Code on Langdock: the gateway, the key as bearer token', env.ANTHROPIC_BASE_URL === GATEWAY && env.ANTHROPIC_AUTH_TOKEN === 'ld-secret');
    check('… no Anthropic key, no key helper variable', !('ANTHROPIC_API_KEY' in env) && !env.OPENFOLK_CLAUDE_API_KEY);
    check('… background calls on the bot\'s model', env.ANTHROPIC_DEFAULT_HAIKU_MODEL === 'claude-opus-5-5' && env.ANTHROPIC_DEFAULT_SONNET_MODEL === 'claude-opus-5-5');
    check('… on the classic API: its Anthropic endpoint', claudeEnvFor('claude-opus-5-5', 'classic').ANTHROPIC_BASE_URL === `${CLASSIC}/anthropic/eu`);

    process.env.OPENCODE_BIN = 'opencode';
    process.env.OPENAI_API_KEY = 'foreign';
    const cmd = LANGDOCK.command();
    const config = JSON.parse(cmd.env.OPENCODE_CONFIG_CONTENT ?? '{}');
    check('OpenCode: Langdock its only provider, the key in a variable of its own', config.enabled_providers?.join() === 'langdock' && cmd.env[KEY_VAR] === 'ld-secret'
        && config.provider.langdock.options.apiKey === `{env:${KEY_VAR}}` && !cmd.env.OPENAI_API_KEY, config);
    check('… every tool asks', config.permission?.bash === 'ask' && config.permission?.edit === 'ask');
    check('… the gateway over Chat Completions, all models, a model besides Claude first', config.provider.langdock.options.baseURL === `${GATEWAY}/v1`
        && Object.keys(config.provider.langdock.models).join() === 'gpt-5.2,claude-opus-5-5' && config.model === 'langdock/gpt-5.2');
    check('… the model value OpenCode knows', LANGDOCK.modelValue!('gpt-5.2') === 'langdock/gpt-5.2');
    const classic = JSON.parse(opencodeConfig({ route: 'classic', models: [{ id: 'claude-opus-5-5', name: 'c' }, { id: 'gpt-5.2', name: 'g' }] }, {}));
    check('… on the classic API: its OpenAI endpoint, without Claude', classic.provider.langdock.options.baseURL === `${CLASSIC}/openai/eu/v1`
        && Object.keys(classic.provider.langdock.models).join() === 'gpt-5.2');
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENCODE_BIN;
    machine.saveMachineSettings({ engineAuth: {} });
    machine.saveEngineKey('langdock', '');
}

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
