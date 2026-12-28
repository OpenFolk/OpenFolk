// An OpenAI-compatible endpoint of the user's own as an engine: Ollama, LM Studio, vLLM, LiteLLM, DeepSeek, Qwen,
// OpenRouter … The machine settings hold its address and, where its list is missing or too long, the models; the key
// (engine-key-endpoint) is optional. Its models run on OpenCode with this endpoint as the only provider (acp.ts,
// ENDPOINT), like Langdock's.

import { engineKeyFor } from './engine-home.ts';
import { validModel } from './bots.ts';
import { t } from './i18n.ts';
import { modelsOf } from './langdock.ts';
import { machineSettings } from './machine-settings.ts';
import { currentAccount, ownerAccount } from './store.ts';

/** The variable the key reaches OpenCode in; OPENFOLK_ names are reserved in the vault, so no entry can replace it. */
export const KEY_VAR = 'OPENFOLK_ENDPOINT_KEY';

export interface EndpointModel {
    id: string;
    name: string;
}

export interface EndpointModels {
    /** Where the calls go: the address of the settings, with /v1 where only that answers. */
    base: string;
    models: EndpointModel[];
}

/** The endpoint asks for a key or refuses the stored one. */
export class EndpointKeyError extends Error {}

type Fetch = typeof fetch;

/** A gateway's list can have hundreds; more than this nobody picks from. The setting names the ones wanted. */
const MODELS_MAX = 200;

/** The address for the current account; '' = none. Like the machine's keys it is its owner's. */
export const endpointUrl = (): string => (currentAccount() === ownerAccount() ? machineSettings().endpointUrl : '');

/** The models named in the settings, separated by commas or line breaks. */
export const namedModels = (text: string): string[] => [...new Set(text.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))];

const usable = (m: EndpointModel) => validModel(`endpoint:${m.id}`);

/** One address's model list; null when what answers there is no list (a web page, another API). */
async function list(base: string, key: string, get: Fetch): Promise<{ status: number; models: EndpointModel[] | null }> {
    const r = await get(`${base}/models`, { headers: { accept: 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { status: r.status, models: null };
    const body = await r.json().catch(() => null) as { object?: unknown; data?: unknown } | null;
    const isList = Array.isArray(body?.data) || body?.object === 'list';
    return { status: r.status, models: isList ? modelsOf(body) : null };
}

/**
 * The endpoint's models and its base address: the one given, else with /v1 (Ollama, vLLM and LM Studio answer only
 * there). With models named in the settings those count, and a missing list is no error. Throws EndpointKeyError when
 * the key is refused or missing, another Error when nothing usable answers.
 */
export async function fetchEndpoint(url: string, key: string, named: readonly string[] = [], get: Fetch = fetch): Promise<EndpointModels> {
    const versioned = /\/v\d[^/]*$/i.test(url);
    const own = named.map((id) => ({ id, name: id })).filter(usable);
    let status = 0;
    let refused = false;
    for (const base of versioned ? [url] : [url, `${url}/v1`]) {
        const r = await list(base, key, get).catch((e: Error) => { throw new Error(t('endpoint.unreachable', { url, error: e.name === 'TimeoutError' ? 'timeout' : (e.cause as Error | undefined)?.message || e.message })); });
        if (r.models) return { base, models: own.length ? own : r.models.filter(usable).slice(0, MODELS_MAX) };
        status = r.status;
        refused ||= status === 401 || status === 403;
    }
    if (refused) throw new EndpointKeyError(t('endpoint.keyRefused'));
    if (own.length) return { base: versioned || new URL(url).pathname !== '/' ? url : `${url}/v1`, models: own };
    throw new Error(t('endpoint.noList', { url, status }));
}

let cache: { id: string; at: number; value: EndpointModels } | null = null;
/** As Langdock's list: the app's model list asks anew on every check of the engines. */
const CACHE_MS = 10 * 60_000;

/** What the list depends on: another address, key or choice of models is another list. */
const cacheId = () => JSON.stringify([endpointUrl(), engineKeyFor('endpoint'), machineSettings().endpointModels]);

/** The models of the endpoint in the settings, from the cache unless `fresh`; throws like fetchEndpoint. */
export async function endpointModels(fresh = false, get: Fetch = fetch): Promise<EndpointModels> {
    const url = endpointUrl();
    if (!url) throw new Error(t('acp.endpointNotSet'));
    const id = cacheId();
    if (!fresh && cache?.id === id && Date.now() - cache.at < CACHE_MS) return cache.value;
    const value = await fetchEndpoint(url, engineKeyFor('endpoint'), namedModels(machineSettings().endpointModels), get);
    cache = { id, at: Date.now(), value };
    return value;
}

/** The list last fetched for these settings, without asking; null before the first. */
export const knownEndpoint = (): EndpointModels | null => (cache?.id === cacheId() ? cache.value : null);

/** OpenCode's config: the permissions of every OpenCode session (each tool asks) and the endpoint as its only provider. */
export function endpointConfig(m: EndpointModels | null, hasKey: boolean, permission: object): string {
    const models = m?.models ?? [];
    return JSON.stringify({
        ...permission,
        enabled_providers: ['endpoint'],
        ...(models[0] ? { model: `endpoint/${models[0].id}` } : {}),
        provider: {
            endpoint: {
                npm: '@ai-sdk/openai-compatible',
                name: 'Endpoint',
                options: { baseURL: m?.base ?? '', ...(hasKey ? { apiKey: `{env:${KEY_VAR}}` } : {}) },
                models: Object.fromEntries(models.map((x) => [x.id, { name: x.name }])),
            },
        },
    });
}

/** Only for tests: forget the list. */
export function resetEndpointCache(): void {
    cache = null;
}
