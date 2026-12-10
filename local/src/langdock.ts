// Langdock as an engine: the models of a Langdock workspace through its API, with the key stored on this machine
// (engine-key-langdock). Claude models run on Claude Code with Langdock's address and the key as bearer token; the
// others run on OpenCode with Langdock as its only provider (acp.ts, LANGDOCK). Both get their models from here.
//
// Two ways in, found out with the key: Langdock's Model Gateway (gateway.langdock.com, every enabled model in every
// format, so OpenCode reaches all models through Chat Completions) and, where the workspace does not have it yet
// (403), the classic API (api.langdock.com), whose endpoints do not convert formats: Claude only through
// /anthropic, OpenAI's models only through /openai. Both in the EU region, where Langdock keeps the data.

import { cliEnv } from './auth.ts';
import { engineEnv, engineKeyFor } from './engine-home.ts';
import { t } from './i18n.ts';

export const GATEWAY = 'https://gateway.langdock.com';
export const CLASSIC = 'https://api.langdock.com';

/** The variable the key reaches OpenCode in; OPENFOLK_ names are reserved in the vault, so no entry can replace it. */
export const KEY_VAR = 'OPENFOLK_LANGDOCK_KEY';

export type Route = 'gateway' | 'classic';

export interface LangdockModel {
    id: string;
    name: string;
}

export interface LangdockModels {
    route: Route;
    models: LangdockModel[];
}

/** A model of Anthropic's: runs on Claude Code. */
export const onClaude = (id: string): boolean => /^(anthropic\/)?claude/i.test(id);

/** Embeddings, images, speech: no chat model for a bot. */
const NOT_CHAT = /embed|dall-?e|image|whisper|tts|transcri|rerank|moderation/i;

/** Model ids from a list in OpenAI's or Anthropic's shape (`data: [{ id, display_name?, operations? }]`). */
export function modelsOf(body: unknown): LangdockModel[] {
    const data = (body as { data?: unknown } | null)?.data;
    if (!Array.isArray(data)) return [];
    const out: LangdockModel[] = [];
    for (const m of data as Record<string, unknown>[]) {
        const id = typeof m?.id === 'string' ? m.id.trim() : '';
        if (!id || NOT_CHAT.test(id)) continue;
        // the gateway names what a model can do; a list of operations without chat is no chat model
        const ops = Array.isArray(m.operations) ? m.operations.map(String) : null;
        if (ops && ops.length && !ops.some((o) => /chat|message|respons|complet/i.test(o))) continue;
        if (out.some((x) => x.id === id)) continue;
        out.push({ id, name: typeof m.display_name === 'string' && m.display_name.trim() ? m.display_name.trim() : id });
    }
    return out;
}

/** The key failed or the workspace has no API access: shown at the engine as "sign in". */
export class LangdockKeyError extends Error {}

type Fetch = typeof fetch;

async function list(url: string, key: string, get: Fetch): Promise<{ status: number; models: LangdockModel[] }> {
    const r = await get(url, { headers: { authorization: `Bearer ${key}`, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) return { status: r.status, models: [] };
    return { status: r.status, models: modelsOf(await r.json()) };
}

/**
 * The workspace's models and the way in: the gateway, else the classic API. Throws LangdockKeyError when Langdock
 * refuses the key, another Error when it cannot be reached.
 */
export async function fetchModels(key: string, get: Fetch = fetch): Promise<LangdockModels> {
    const g = await list(`${GATEWAY}/v1/models`, key, get);
    if (g.status === 200) return { route: 'gateway', models: g.models };
    // 403: the gateway is not enabled for the workspace yet, or the key is a workspace key it does not take
    if (g.status !== 403 && g.status !== 401) throw new Error(t('langdock.unreachable', { status: g.status }));
    const [anthropic, openai] = await Promise.all([
        list(`${CLASSIC}/anthropic/eu/v1/models`, key, get),
        list(`${CLASSIC}/openai/eu/v1/models`, key, get),
    ]);
    if (anthropic.status === 401 || openai.status === 401 || (anthropic.status === 403 && openai.status === 403)) throw new LangdockKeyError(t('langdock.keyRefused'));
    if (anthropic.status !== 200 && openai.status !== 200) throw new Error(t('langdock.unreachable', { status: anthropic.status }));
    return { route: 'classic', models: [...anthropic.models, ...openai.models.filter((m) => !onClaude(m.id))] };
}

let cache: { key: string; at: number; value: LangdockModels } | null = null;
/** The model list stays this long; the model list of the app asks again on every check of the engines. */
const CACHE_MS = 10 * 60_000;

/** The key of this machine for the current account; '' = none (another account never runs on the owner's key). */
export const langdockKey = (): string => engineKeyFor('langdock');

/** The models of the stored key, from the cache unless `fresh`. Throws like fetchModels; without a key LangdockKeyError. */
export async function langdockModels(fresh = false, get: Fetch = fetch): Promise<LangdockModels> {
    const key = langdockKey();
    if (!key) throw new LangdockKeyError(t('langdock.noKey'));
    if (!fresh && cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.value;
    const value = await fetchModels(key, get);
    cache = { key, at: Date.now(), value };
    return value;
}

/** The list last fetched for the stored key, without asking Langdock; null before the first. */
export function knownModels(): LangdockModels | null {
    return cache && cache.key === langdockKey() ? cache.value : null;
}

/** The model a bot set to plain "Langdock" runs on: the first Claude model, else the first of the list. */
export function defaultModel(m: LangdockModels | null = knownModels()): string | undefined {
    return (m?.models.find((x) => onClaude(x.id)) ?? m?.models[0])?.id;
}

/** Only for tests: forget the list. */
export function resetLangdockCache(): void {
    cache = null;
}

/**
 * Environment of a Claude Code process on a Langdock model: no Anthropic key or subscription (cliEnv 'subscription'
 * removes every other sign-in from the environment, and ANTHROPIC_AUTH_TOKEN wins over the stored login), Langdock's
 * address and the key as bearer token: the gateway refuses a request with x-api-key and bearer at once, which an
 * apiKeyHelper would send. Claude Code's own background calls (titles, subagents) name Haiku or Sonnet, which the
 * workspace may not have: they go to the bot's model.
 */
export function claudeEnvFor(model: string, route: Route = knownModels()?.route ?? 'gateway'): Record<string, string | undefined> {
    const key = langdockKey();
    if (!key) throw new Error(t('langdock.noKey'));
    return {
        ...engineEnv(cliEnv('subscription')),
        ANTHROPIC_BASE_URL: route === 'gateway' ? GATEWAY : `${CLASSIC}/anthropic/eu`,
        ANTHROPIC_AUTH_TOKEN: key,
        ANTHROPIC_DEFAULT_OPUS_MODEL: model,
        ANTHROPIC_DEFAULT_SONNET_MODEL: model,
        ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
        CLAUDE_CODE_SUBAGENT_MODEL: model,
    };
}

/**
 * OpenCode's config for Langdock: the permissions of every OpenCode session (each tool asks) and Langdock as its only
 * provider, over Chat Completions, with the models of the list. On the classic API only OpenAI's models speak that
 * format; Claude's run on Claude Code anyway.
 */
export function opencodeConfig(m: LangdockModels | null, permission: object): string {
    const models = (m?.models ?? []).filter((x) => m?.route === 'gateway' || !onClaude(x.id));
    const first = models.find((x) => !onClaude(x.id)) ?? models[0];
    return JSON.stringify({
        ...permission,
        enabled_providers: ['langdock'],
        ...(first ? { model: `langdock/${first.id}` } : {}),
        provider: {
            langdock: {
                npm: '@ai-sdk/openai-compatible',
                name: 'Langdock',
                options: { baseURL: m?.route === 'classic' ? `${CLASSIC}/openai/eu/v1` : `${GATEWAY}/v1`, apiKey: `{env:${KEY_VAR}}` },
                models: Object.fromEntries(models.map((x) => [x.id, { name: x.name }])),
            },
        },
    });
}
