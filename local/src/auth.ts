// How the sessions sign in with Anthropic: through the Claude subscription (login of the Claude Code CLI)
// or with an own API key from the Console. Switched in the machine settings (machine-settings.ts), where the key
// is stored too; ANTHROPIC_API_KEY from the environment is never passed on.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EngineAuth } from '../../shared/protocol.ts';

/** The sign-in a Claude process runs on; 'both' in the settings resolves to one of them (key-fallback.ts). */
export type AuthMode = EngineAuth;

const helper = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'api-key.mjs');

/**
 * The variable the key reaches the helper in. Not ANTHROPIC_API_KEY: with that one set the CLI reports and
 * uses it as the source itself instead of the helper, and the sign-in check (checkSignIn) aborts every session.
 * OPENFOLK_ names are reserved in the vault (vault.ts), so no vault entry can replace it.
 */
export const KEY_VAR = 'OPENFOLK_CLAUDE_API_KEY';

/** Variables that would redirect the CLI to other sign-in methods or foreign endpoints. */
const FOREIGN_AUTH = ['ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY', 'ANTHROPIC_BASE_URL'];

/**
 * Environment for the CLI. In subscription mode without any API key, so nothing is billed through the
 * Console. In API key mode `key` (from the machine settings) goes in as KEY_VAR for the helper; if it is
 * missing, this fails right away instead of silently falling back to the subscription. A key in the backend's own
 * environment never counts.
 */
export function cliEnv(mode: AuthMode, key = '', base: NodeJS.ProcessEnv = process.env): Record<string, string | undefined> {
    const env: Record<string, string | undefined> = { ...base, CLAUDE_AGENT_SDK_CLIENT_APP: 'openfolk/1.0.0' };
    for (const k of FOREIGN_AUTH) delete env[k];
    delete env.ANTHROPIC_API_KEY;
    delete env[KEY_VAR];
    if (mode === 'apikey') {
        if (!key.trim()) throw new Error('Claude is set to the API key, but none is stored (settings of this machine)');
        env[KEY_VAR] = key.trim();
        // The key helper runs with process.execPath, which in the desktop app is Electron: only as Node with this
        if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';
    }
    return env;
}

/**
 * Settings for the CLI. The apiKeyHelper takes precedence over a subscription login. It reads the key from the
 * environment (KEY_VAR) so it does not appear on the CLI's command line.
 */
export function cliSettings(mode: AuthMode, node = process.execPath): { apiKeyHelper: string } | undefined {
    if (mode === 'subscription') return undefined;
    const quote = (p: string) => `"${p.replace(/\\/g, '/')}"`;
    return { apiKeyHelper: `${quote(node)} ${quote(helper)}` };
}

/**
 * Whether Claude Code is signed in, from the account the CLI reports. Without a login it reports no e-mail and no plan;
 * an unknown answer (older CLI) does not count as missing. A token in the environment (CLAUDE_CODE_OAUTH_TOKEN from
 * `claude setup-token`) brings no e-mail or plan either, only its source; other providers (Bedrock …) sign in elsewhere.
 */
export function claudeSignedIn(mode: AuthMode, account: { email?: string; subscriptionType?: string; tokenSource?: string; apiProvider?: string } | null): boolean {
    return mode === 'apikey' || !account || Boolean(account.email) || Boolean(account.subscriptionType)
        || (account.tokenSource !== undefined && account.tokenSource !== 'none')
        || (account.apiProvider !== undefined && account.apiProvider !== 'firstParty');
}

/** Checks the sign-in the CLI reports at start; returns the error message for a wrong method. */
export function checkSignIn(mode: AuthMode, apiKeySource: string): string | null {
    if (mode === 'subscription' && apiKeySource !== 'none') {
        return `Aborted: the session would run through "${apiKeySource}" instead of the Claude subscription.`;
    }
    if (mode === 'apikey' && apiKeySource !== 'apiKeyHelper') {
        return `Aborted: the session would run through "${apiKeySource === 'none' ? 'the Claude subscription' : apiKeySource}" instead of the API key.`;
    }
    return null;
}

/**
 * If the API rejects the key, the CLI retries the request for minutes. In API key mode this returns the
 * message with which the session aborts right away.
 */
export function keyRejected(mode: AuthMode, status: number | null, error: string | undefined): string | null {
    if (mode !== 'apikey' || (status !== 401 && error !== 'authentication_failed')) return null;
    return 'Aborted: Anthropic rejects the API key (401). Check the key in the settings of this machine.';
}
