import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { parseMachineConfig, type MachineConfig } from './machine-config.ts';
import { machineName } from './machine-name.ts';
import { machineSettings } from './machine-settings.ts';
import type { ClaudeAuth } from '../../shared/protocol.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(here, '..', '..');

/** The version of OpenFolk this backend is (local/package.json, raised with every release); '' if unreadable. */
export const BACKEND_VERSION: string = (() => {
    try {
        const v = (JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8')) as { version?: unknown }).version;
        return typeof v === 'string' ? v : '';
    } catch {
        return '';
    }
})();

// OPENFOLK_ENV_FILE: the desktop app keeps the settings of its backend in its profile, not in a checkout's .env
const envFile = process.env.OPENFOLK_ENV_FILE || path.join(projectRoot, '.env');
/** ALLOWED_ROOTS set outside the .env (a container's compose file, the system): it wins over the file at every start. */
const rootsFromOutside = process.env.ALLOWED_ROOTS !== undefined;
dotenv.config({ path: envFile, quiet: true });

/** Whether `file` is the backend's own .env (a bot whose folder is the OpenFolk checkout has it as its folder's). */
export function isBackendEnvFile(file: string): boolean {
    const norm = (p: string) => (process.platform === 'linux' ? path.resolve(p) : path.resolve(p).toLowerCase());
    return norm(file) === norm(envFile);
}

/**
 * The backend's own secrets, from its .env or the desktop app: its sign-in at the relay, the relay's password and
 * second factor, the end-to-end key, one-time codes and the push key. A bot's engine, its commands and the terminal
 * never get them (engine-home.ts withoutBackendSecrets, vault-folder.ts folderEnv): whoever reads them could sign in as
 * this machine or read every chat.
 */
export const BACKEND_SECRETS = ['AGENT_TOKEN', 'USER_PASSWORD', 'CLIENT_TOKEN', 'E2E_KEY', 'TOTP_SECRET', 'FIRST_DEVICE_CODE',
    'RELAY_SETUP_CODE', 'PUSH_VAPID_PRIVATE_KEY', 'JOIN_LINK'] as const;

/**
 * Writes KEY=value into the .env (replaces the line, otherwise appends), like local/tools/env.mjs. Lines only, never
 * comments: the .env holds KEY=value. `remove` takes the line out instead.
 */
export function setEnvValue(key: string, value: string, file = envFile, remove = false): void {
    let content = '';
    try {
        content = fs.readFileSync(file, 'utf8');
    } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    const line = new RegExp(`^${key}=.*$`, 'm');
    if (remove) content = content.replace(new RegExp(`^${key}=.*(\\r?\\n|$)`, 'm'), '');
    else content = line.test(content) ? content.replace(line, () => `${key}=${value}`) : `${content}${content && !content.endsWith('\n') ? '\n' : ''}${key}=${value}\n`;
    fs.writeFileSync(file, content);
}

/** Whether the allowed folders can be changed in the .env: not where the variable comes from outside of it. */
export const rootsChangeable = (): boolean => !rootsFromOutside;

/** Sets the folders bots may work in: into the .env for the next start and into this process, so no restart is needed. */
export function saveAllowedRoots(roots: string[]): void {
    const value = roots.map((r) => r.replace(/\\/g, '/')).join(';');
    setEnvValue('ALLOWED_ROOTS', value);
    process.env.ALLOWED_ROOTS = value;
    config.allowedRoots = roots.map((r) => path.resolve(r));
}

/** Variables that became settings in the app; a value in the .env is ignored. */
const MOVED = [
    'CLAUDE_AUTH', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'AVATAR_IMAGE_MODEL', 'AVATAR_BILDMODELL', 'WHISPER_MODEL',
    'WHISPER_DEVICE', 'WHISPER_LANGUAGE', 'WHISPER_PRELOAD', 'GIT_AUTO_PULL', 'PUSH_NATIVE_PREVIEW', 'PUSH_SUBJECT', 'SHUTDOWN_METHOD',
    'SHUTDOWN_DELAY_SECONDS', 'SHUTDOWN_AFTER_WAKE', 'SHUTDOWN_AFTER_WAKE_SECONDS', 'SHUTDOWN_AFTER_WAKE_WAIT_MINUTES', 'SHUTDOWN_IDLE_MINUTES',
    'GIT_PUSH_USER', 'GIT_PUSH_TOKEN', 'GIT_PUSH_HOST',
];

/**
 * Lines of the .env that no longer count, for the start log. Only the file: the same names in the environment of
 * the user (an API key for other tools) are none of OpenFolk's business.
 */
export function movedToSettings(): string[] {
    let lines: Record<string, string> = {};
    try {
        lines = dotenv.parse(fs.readFileSync(envFile));
    } catch {
        return [];
    }
    const moved = MOVED.filter((k) => lines[k]?.trim());
    for (const k of ['HANDOVER_IDE', 'HANDOVER_TERMINAL']) if (lines[k]?.trim().toLowerCase() === 'off') moved.push(`${k}=off`);
    return moved;
}

/** Value of an environment variable; `legacy` is the old (German) name, still read as a fallback. */
export function envVar(name: string, legacy?: string): string | undefined {
    return process.env[name] || (legacy ? process.env[legacy] : undefined) || undefined;
}

export { machineName };

const defaultDataDir = () => process.env.DATA_DIR ?? path.join(projectRoot, 'local', 'data');

/** The file in the data folder that keeps the name a machine was given by its host name (desktop/backend.js reads it too). */
export const PINNED_NAME_FILE = 'machine-name.json';

/** The computer's own name, normalized like a machine name. */
function computerName(): string {
    return machineName(process.env.COMPUTERNAME || os.hostname());
}

/** The name pinned in the data folder ('' = none). */
export function pinnedName(dir = defaultDataDir()): string {
    try {
        const name = (JSON.parse(fs.readFileSync(path.join(dir, PINNED_NAME_FILE), 'utf8')) as { name?: unknown }).name;
        return typeof name === 'string' && /^[a-z0-9-]{1,32}$/.test(name) ? name : '';
    } catch {
        return '';
    }
}

/**
 * A machine without a name of its own keeps the one from its host name, in the data folder. A Mac changes its host
 * name with the network it is in: a relay refused every sign-in of a machine that joined it (its token is bound to the
 * name), and with the embedded relay the bots, which live on a machine by its name, slept as if it were off
 * (2026-12-15). Not in the .env: copied to a second computer with the relay's address and token, it made that one sign
 * in under the first one's name, and the relay turned it away for good (2026-12-17). A name the pin had written into the
 * .env moves out of it, if it is this computer's own. Not for a relay without a token of this machine yet: the join
 * writes the name. 'pinned' when the name was pinned now, 'moved' when it moved out of the .env.
 */
export function pinMachineName(env: NodeJS.ProcessEnv = process.env, file = envFile, dir = defaultDataDir()): 'pinned' | 'moved' | null {
    try {
        if (env.MACHINE_NAME?.trim() || env.RECHNER?.trim()) {
            let lines: Record<string, string> = {};
            try {
                lines = dotenv.parse(fs.readFileSync(file));
            } catch {
                return null;
            }
            const own = lines.MACHINE_NAME?.trim() ?? '';
            if (!own || own !== env.MACHINE_NAME?.trim() || machineName(own) !== computerName() || pinnedName(dir)) return null;
            writePin(dir, machineName(own));
            setEnvValue('MACHINE_NAME', '', file, true);
            return 'moved';
        }
        if (pinnedName(dir) || (env.RELAY_URL?.trim() && !env.AGENT_TOKEN?.trim())) return null;
        writePin(dir, config.machine);
        return 'pinned';
    } catch {
        return null;
    }
}

function writePin(dir: string, name: string): void {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, PINNED_NAME_FILE), `${JSON.stringify({ name })}\n`);
}

/** Port of the relay embedded in this backend (no RELAY_URL). */
const embeddedPort = Number(process.env.RELAY_PORT) || 8787;
/** The relay embedded in this backend, as `config.relay` names it. */
export const embeddedRelay = () => ({ mode: 'embedded' as const, url: `ws://127.0.0.1:${embeddedPort}/ws/agent`, port: embeddedPort });

export const config = {
    dataDir: defaultDataDir(),
    /** Name of this machine as the relay and the wake service know it (e.g. 'workstation'). */
    machine: machineName(envVar('MACHINE_NAME', 'RECHNER') || pinnedName() || computerName()),
    /**
     * The computer's own name, whatever the machine is called: the relay names it when it turns this backend away under
     * the name of a machine already connected (relay-client.ts). None in a container, whose host name changes with every deploy.
     */
    host: process.env.OPENFOLK_CONTAINER === '1' ? '' : computerName(),
    /**
     * Whether the routines are mirrored into the folders' routines.md (routines-file.ts); ROUTINES_FILE=off turns it off,
     * as the test runs do, whose bots work in the repository itself. A getter, so a test can switch it.
     */
    get routinesFile(): boolean { return !/^(0|off|false|no)$/i.test(process.env.ROUTINES_FILE ?? ''); },
    /** Folders in which bots may be created; default is the user's home directory. */
    allowedRoots: (process.env.ALLOWED_ROOTS || os.homedir()).split(';').filter(Boolean).map((p) => path.resolve(p)),
    /** Sign-in of the sessions: the Claude Code login, or the API key stored on this machine (machine settings). */
    get auth(): ClaudeAuth { return machineSettings().claudeAuth; },
    /** Shutting down and automatic sign-in of this machine: the .env and the machine settings (machine-config.ts). */
    get power(): MachineConfig { return parseMachineConfig(process.env, process.platform, machineSettings()); },
    /**
     * The relay: with RELAY_URL the one there (a container, a server); without, one embedded in this process that
     * listens on 127.0.0.1 only (RELAY_LISTEN to open it, e.g. for a container).
     */
    relay: (process.env.RELAY_URL?.trim()
        ? { mode: 'remote', url: process.env.RELAY_URL.trim(), port: 0 }
        : embeddedRelay()) as { mode: 'remote' | 'embedded'; url: string; port: number },
    get relayUrl(): string { return this.relay.url; },
};
