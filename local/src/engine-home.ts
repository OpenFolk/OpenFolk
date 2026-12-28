// Where the engines of an account keep their sign-in, sessions and settings. The machine's owner ('main', or the
// account a machine is bound to by a setup link, store.ts) uses the machine's own
// (~/.claude, ~/.codex, or what CLAUDE_CONFIG_DIR and CODEX_HOME say), so nothing changes for one person alone. Every
// other account gets folders of its own in its part of the data folder (accounts/<id>/engines/), which every setup
// keeps, the bots' file tools do not hand out, and which goes with the account when it is deleted.
//
// Only Claude Code (CLAUDE_CONFIG_DIR) and Codex (CODEX_HOME) are known to keep their login in such a folder. For
// Copilot, Cursor, Antigravity and OpenCode that is not certain (a system keychain, a fixed folder), and an account must never
// run on someone else's login without noticing, so these engines serve 'main' only.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connectorServer, connectorsIn, deniedConnectors } from './claude-connectors.ts';
import { cliEnv, cliSettings, type AuthMode } from './auth.ts';
import { BACKEND_SECRETS, config } from './config.ts';
import { claudeOnKey, fallbackKey } from './key-fallback.ts';
import { activeSignIn, OWN_LOGIN, signInToken } from './claude-signins.ts';
import { anthropicKey, engineKey, machineSettings } from './machine-settings.ts';
import { isDemoAccount } from './demo-limits.ts';
import { accountPath, currentAccount, ownerAccount } from './store.ts';
import type { Engine, KeyEngine } from '../../shared/protocol.ts';

/** Engines an account other than 'main' can sign in to with a folder of its own. */
export const ACCOUNT_ENGINES: readonly Engine[] = ['claude', 'codex'];

type HomeEngine = 'claude' | 'codex';

/** The current account's own folder for an engine; null for 'main', which uses the machine's. */
export function engineHome(engine: HomeEngine): string | null {
    return currentAccount() === ownerAccount() ? null : accountPath('engines', engine);
}

/** Whether the engine may run for the current account. */
export function engineAvailable(engine: Engine): boolean {
    return currentAccount() === ownerAccount() || ACCOUNT_ENGINES.includes(engine);
}

export { BACKEND_SECRETS };

/** A copy of `base` without the backend's secrets (config.ts BACKEND_SECRETS); a bot's vault reaches it as before. */
export function withoutBackendSecrets<T extends Record<string, string | undefined>>(base: T): T {
    const env = { ...base };
    for (const k of BACKEND_SECRETS) delete env[k];
    return env;
}

/**
 * The environment of a CLI with the account's folders, `base` without the backend's secrets; otherwise for 'main'
 * unchanged. `extra` (a bot's vault) comes after the stripping, so a vault entry of the same name still reaches it.
 */
export function engineEnv<T extends Record<string, string | undefined>>(given: T, extra: Record<string, string> = {}): T {
    const base = { ...withoutBackendSecrets(given), ...extra };
    const claude = engineHome('claude');
    const codex = engineHome('codex');
    if (!claude || !codex) return base;
    fs.mkdirSync(claude, { recursive: true });
    fs.mkdirSync(codex, { recursive: true });
    return { ...base, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex };
}

/** Claude Code's folder for the account: transcripts, global CLAUDE.md, skills. */
export function claudeConfigDir(): string {
    return engineHome('claude') ?? (process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'));
}

/**
 * Whether the current account is a demo account of the app stores' reviewers (DEMO_ACCOUNTS on the relay). Such an
 * account cannot sign in to anything itself, so it runs Claude on the owner's API key once the owner switched Claude
 * to the key (claudeAuth 'apikey' or 'both') and stored one. A capped key is meant for this; demo-limits.ts keeps
 * such an account on Haiku and to a number of messages a day.
 */
function demoOnOwnersKey(): boolean {
    return isDemoAccount() && config.auth !== 'subscription' && anthropicKey() !== '';
}

/**
 * How Claude signs in for the account right now. The API key of the machine settings is the machine owner's key:
 * another account runs on a subscription login of its own and, with its own fallback set up, on its own key, never on
 * the machine's; the one exception is a demo account of the stores' reviewers (demoOnOwnersKey). 'both' resolves by
 * the rules (key-fallback.ts).
 */
export function accountAuth(): AuthMode {
    if (currentAccount() !== ownerAccount()) return demoOnOwnersKey() ? 'apikey' : claudeOnKey() ? 'apikey' : 'subscription';
    const mode = config.auth;
    if (mode === 'both') return claudeOnKey() ? 'apikey' : 'subscription';
    return mode;
}

/** The key a Claude process of the current account runs on with 'apikey': the machine's for its owner and a demo account, else the account's own. */
function claudeKeyFor(): string {
    return currentAccount() === ownerAccount() || demoOnOwnersKey() ? anthropicKey() : fallbackKey();
}

/**
 * The key an engine besides Claude runs on for the account, '' = its subscription login. Like Claude's, the keys are
 * the machine owner's: another account never runs on them. The user's own endpoint has no subscription: a stored key
 * counts, whatever the mode.
 */
export function engineKeyFor(engine: KeyEngine): string {
    if (currentAccount() !== ownerAccount() || (engine !== 'endpoint' && machineSettings().engineAuth[engine] !== 'apikey')) return '';
    return engineKey(engine);
}

/**
 * Environment and settings for a Claude Code process of the current account. On the subscription a further sign-in
 * of the account's own (claude-signins.ts) comes as CLAUDE_CODE_OAUTH_TOKEN; `signIn` is the one the process starts
 * on, the active one by default.
 */
export function claudeEnv(auth = accountAuth(), signIn = activeSignIn()): Record<string, string | undefined> {
    const env = engineEnv(cliEnv(auth, auth === 'apikey' ? claudeKeyFor() : ''));
    const token = auth === 'subscription' && signIn !== OWN_LOGIN ? signInToken(signIn) : '';
    return token ? { ...env, CLAUDE_CODE_OAUTH_TOKEN: token } : env;
}

/** Claude Code's user config of the current account: next to its folder (~/.claude.json), inside it with CLAUDE_CONFIG_DIR. */
export function claudeUserFile(): string {
    const dir = claudeConfigDir();
    return process.env.CLAUDE_CONFIG_DIR || dir !== path.join(os.homedir(), '.claude') ? path.join(dir, '.claude.json') : path.join(os.homedir(), '.claude.json');
}

/**
 * The claude.ai connectors come with the login, even without any settings source; only disableClaudeAiConnectors keeps
 * them all out. It wins over a false in the user's own settings, so the machine settings decide for every account.
 * `connectors`: the ones the bot has (Bot.connectors); without any, and in every process that is no bot's session, all
 * stay out, else the other known ones (claude-connectors.ts).
 */
export function claudeSettings(auth = accountAuth(), connectors: readonly string[] = []): { apiKeyHelper?: string; disableClaudeAiConnectors?: boolean; deniedMcpServers?: { serverName: string }[] } {
    if (!machineSettings().claudeAiConnectors || !connectors.length) return { ...cliSettings(auth), disableClaudeAiConnectors: true };
    const denied = deniedConnectors(connectorsIn(claudeUserFile()), connectors);
    return { ...cliSettings(auth), ...(denied.length ? { deniedMcpServers: denied.map((n) => ({ serverName: connectorServer(n) })) } : {}) };
}

/** The command that signs the account in to Claude Code on this machine (the setup checklist shows it). */
export function claudeSignInCommand(): string | undefined {
    const dir = engineHome('claude');
    if (!dir) return undefined;
    if (process.env.OPENFOLK_CONTAINER === '1') return `docker compose -f docker-compose.server.yml exec -u node -e CLAUDE_CONFIG_DIR=${dir} local claude`;
    return process.platform === 'win32' ? `$env:CLAUDE_CONFIG_DIR = "${dir}"; claude` : `CLAUDE_CONFIG_DIR="${dir}" claude`;
}
