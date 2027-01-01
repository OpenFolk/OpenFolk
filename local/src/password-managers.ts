// Password managers behind the vault (wish of the user, 2026-12-15): a field of a vault entry may hold a reference
// instead of a value, and this machine fetches the value from the password manager when a bot needs it:
//   1Password                  op://<vault>/<item>/<field>        CLI `op`, a service account token
//   Bitwarden Secrets Manager  bws://<secret id>                  CLI `bws`, an access token
//   KeePassXC                  keepass://<group>/<entry>/<attribute>   CLI `keepassxc-cli`, a database file on this machine
// The value then lives in the password manager only: vault.json and the sync carry the reference, every machine
// resolves it with its own access. The access (a token, the database's password) is kept on this machine like the
// engines' keys and never leaves it; a token in the backend's environment (OP_SERVICE_ACCOUNT_TOKEN, BWS_ACCESS_TOKEN)
// counts as well. A value fetched is kept in memory only, for a while; for the redaction it stays known as long as the
// process runs, so it is blacked out of the chats like a value typed into the vault.

import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dataPath, PRIVATE, readMachineJson, secureDataDir, writeMachineJson } from './store.ts';
import { PASSWORD_MANAGERS, refManager, type PasswordManager, type PasswordManagerItem, type PasswordManagerStatus } from '../../shared/protocol.ts';

const FILE = 'password-managers.json';
/** A value fetched is used this long before it is fetched again (a session keeps its environment anyway). */
const FRESH_MS = 10 * 60_000;
/** A reference that failed is not tried again at once: every try blocks a starting session. */
const RETRY_MS = 60_000;
const TIMEOUT_MS = 15_000;

/** What this machine keeps per manager besides the secret: where KeePassXC's database and key file are. */
interface Stored { keepassxc?: { database?: string; keyFile?: string } }
const stored = (): Stored => readMachineJson<Stored>(FILE, {});

const secretFile = (m: PasswordManager) => dataPath(`password-manager-${m}`);
const ENV_TOKEN: Partial<Record<PasswordManager, string>> = { '1password': 'OP_SERVICE_ACCOUNT_TOKEN', bitwarden: 'BWS_ACCESS_TOKEN' };

/** The access stored here, else the one of the backend's environment; '' = none. */
function secret(m: PasswordManager): string {
    try {
        const own = fs.readFileSync(secretFile(m), 'utf8').trim();
        if (own) return own;
    } catch { /* none stored */ }
    const name = ENV_TOKEN[m];
    return name ? (process.env[name] ?? '').trim() : '';
}

/** Stores what the app sent: `secret` '' removes it, undefined leaves it; the paths of KeePassXC likewise. */
export function savePasswordManager(m: PasswordManager, input: { secret?: string; database?: string; keyFile?: string }): void {
    if (input.secret !== undefined) {
        const v = input.secret.trim();
        if (v) {
            secureDataDir();
            fs.writeFileSync(secretFile(m), v, { mode: PRIVATE });
        } else fs.rmSync(secretFile(m), { force: true });
    }
    if (m === 'keepassxc' && (input.database !== undefined || input.keyFile !== undefined)) {
        const s = stored();
        const k = { ...s.keepassxc };
        if (input.database !== undefined) k.database = input.database.trim();
        if (input.keyFile !== undefined) k.keyFile = input.keyFile.trim();
        writeMachineJson(FILE, { ...s, keepassxc: k });
    }
    // another access: what failed may work now, what was fetched may be another account's
    cache.clear();
}

// ---- The command lines

interface Call { cmd: string; args: string[]; env?: Record<string, string>; input?: string }
export const CLI: Record<PasswordManager, string> = { '1password': 'op', bitwarden: 'bws', keepassxc: 'keepassxc-cli' };

/** KeePassXC's options for opening the database: its key file, and no password prompt when there is none. */
function keepassOpen(): { args: string[]; input?: string; database: string } {
    const k = stored().keepassxc ?? {};
    const password = secret('keepassxc');
    return { database: k.database ?? '', args: [...(k.keyFile ? ['-k', k.keyFile] : []), ...(password ? [] : ['--no-password'])], ...(password ? { input: `${password}\n` } : {}) };
}

/** The call that prints the value a reference names; null for a reference that is not well-formed. */
export function readCall(ref: string): Call | null {
    const m = refManager(ref);
    if (!m) return null;
    if (m === '1password') return { cmd: CLI[m], args: ['read', '--no-newline', ref], env: { OP_SERVICE_ACCOUNT_TOKEN: secret(m) } };
    if (m === 'bitwarden') return { cmd: CLI[m], args: ['secret', 'get', ref.slice('bws://'.length), '--output', 'json'], env: { BWS_ACCESS_TOKEN: secret(m) } };
    const parts = ref.slice('keepass://'.length).split('/').filter(Boolean);
    const attribute = parts.pop() ?? '';
    const open = keepassOpen();
    if (!parts.length || !attribute || !open.database) return null;
    return { cmd: CLI[m], args: ['show', '-q', '-s', ...open.args, '-a', attribute, open.database, parts.join('/')], input: open.input };
}

/** The value in what the command printed. */
export function valueOf(m: PasswordManager, out: string): string {
    if (m !== 'bitwarden') return out.replace(/\r?\n$/, '');
    const v = (JSON.parse(out) as { value?: unknown }).value;
    if (typeof v !== 'string') throw new Error('no value in the answer');
    return v;
}

/**
 * Where the command lines are looked for. An app started from the Dock or a desktop file gets a bare PATH
 * (/usr/bin:/bin:/usr/sbin:/sbin on macOS), without the places package managers put them: Homebrew on Apple silicon
 * and on Intel, ~/.local/bin, snap. Those are added after the PATH the process has (support mail of 2026-12-18:
 * `op` from Homebrew was not found). Windows finds them through its own PATH, which is left as it is.
 */
export function searchPath(base = process.env.PATH ?? '', platform: NodeJS.Platform = process.platform, home = os.homedir()): string {
    if (platform === 'win32') return base;
    const have = base.split(':').filter(Boolean);
    const extra = ['/opt/homebrew/bin', '/usr/local/bin', path.posix.join(home, '.local/bin'), '/snap/bin'];
    return [...have, ...extra.filter((d) => !have.includes(d))].join(':');
}

/** Without a console window on Windows; the access only in this child's environment. */
const options = (c: Call) => ({
    env: { ...process.env, ...(process.platform === 'win32' ? {} : { PATH: searchPath() }), ...c.env },
    timeout: TIMEOUT_MS, windowsHide: true, encoding: 'utf8' as const, maxBuffer: 1024 * 1024,
});

/** What went wrong, without anything a command printed besides its first line (it never holds the value). */
const reason = (stderr: string, fallback: string) => (stderr.trim().split(/\r?\n/)[0] || fallback).slice(0, 200);

// ---- Resolving

interface Hit { value: string; at: number; error?: string }
const cache = new Map<string, Hit>();
/** Every value ever fetched by this process, with the reference it came from: the redaction keeps knowing them. */
const known = new Map<string, string>();
/** Counts new values, so a redactor built earlier knows it is stale (vault.ts). */
let version = 0;
export const refsVersion = (): number => version;
export const knownRefValues = (): ReadonlyMap<string, string> => known;

function keep(ref: string, value: string): string {
    cache.set(ref, { value, at: Date.now() });
    if (value && known.get(value) !== ref) {
        known.set(value, ref);
        version++;
    }
    return value;
}

function failed(ref: string, error: string): string {
    cache.set(ref, { value: '', at: Date.now(), error });
    console.log(`password manager: ${ref} could not be read (${error})`);
    return '';
}

const fresh = (ref: string): Hit | undefined => {
    const hit = cache.get(ref);
    return hit && Date.now() - hit.at < (hit.error ? RETRY_MS : FRESH_MS) ? hit : undefined;
};

/** For tests: the command runner in place of the real one. */
type Runner = (c: Call) => { ok: boolean; stdout: string; stderr: string };
let runner: Runner | null = null;
export function setPasswordManagerRunner(r: Runner | null): void {
    runner = r;
    cache.clear();
}

/**
 * The value a reference names, '' when it cannot be read (the bot then lacks that variable; the log says why). From
 * memory while fresh, else fetched now: that blocks for the time the command takes, so `warmRefs` fetches ahead.
 */
export function resolveRef(ref: string): string {
    const hit = fresh(ref);
    if (hit) return hit.value;
    const m = refManager(ref);
    const call = readCall(ref);
    if (!m || !call) return failed(ref, 'not set up on this machine');
    try {
        const r = runner ? runner(call) : (() => {
            const p = spawnSync(call.cmd, call.args, { ...options(call), input: call.input ?? '' });
            return { ok: p.status === 0 && !p.error, stdout: p.stdout ?? '', stderr: p.error ? p.error.message : p.stderr ?? '' };
        })();
        if (!r.ok) return failed(ref, reason(r.stderr, 'the command failed'));
        return keep(ref, valueOf(m, r.stdout));
    } catch (e) {
        return failed(ref, (e as Error).message.slice(0, 200));
    }
}

function run(c: Call): Promise<{ ok: boolean; stdout: string; stderr: string }> {
    if (runner) return Promise.resolve(runner(c));
    return new Promise((resolve) => {
        const child = execFile(c.cmd, c.args, options(c), (error, stdout, stderr) => resolve({ ok: !error, stdout, stderr: error && !stderr ? error.message : stderr }));
        child.stdin?.end(c.input ?? '');
    });
}

/** Fetches the references not fresh in memory without blocking, at the start and after the vault changed. */
export async function warmRefs(refs: readonly string[]): Promise<void> {
    await Promise.all([...new Set(refs)].filter((ref) => !fresh(ref)).map(async (ref) => {
        const m = refManager(ref);
        const call = readCall(ref);
        if (!m || !call) { failed(ref, 'not set up on this machine'); return; }
        const r = await run(call);
        try {
            if (r.ok) keep(ref, valueOf(m, r.stdout));
            else failed(ref, reason(r.stderr, 'the command failed'));
        } catch (e) {
            failed(ref, (e as Error).message.slice(0, 200));
        }
    }));
}

// ---- One-time codes

/** The call that prints the current one-time code of the item a reference points into; null where there is none to ask for. */
export function codeCall(ref: string): Call | null {
    const m = refManager(ref);
    if (m === '1password') {
        const [vault, item] = ref.slice('op://'.length).split('/');
        return { cmd: CLI[m], args: ['item', 'get', '--otp', '--vault', vault, '--', item], env: { OP_SERVICE_ACCOUNT_TOKEN: secret(m) } };
    }
    if (m !== 'keepassxc') return null;
    const parts = ref.slice('keepass://'.length).split('/').filter(Boolean).slice(0, -1);
    const open = keepassOpen();
    return parts.length && open.database ? { cmd: CLI[m], args: ['show', '-q', '-t', ...open.args, open.database, parts.join('/')], input: open.input } : null;
}

/**
 * The current one-time code of the first of these references whose item has one, '' without any. Never kept: it is
 * over after seconds, and as a known value six digits would black out harmless numbers in the chats.
 */
export async function oneTimeCode(refs: readonly string[]): Promise<string> {
    const asked = new Set<string>();
    for (const call of refs.map(codeCall)) {
        if (!call || asked.has(call.args.join('\n'))) continue;
        asked.add(call.args.join('\n'));
        const r = await run(call);
        const code = r.stdout.trim();
        if (r.ok && /^[A-Za-z0-9]{5,10}$/.test(code)) return code;
    }
    return '';
}

// ---- The logins of 1Password, to take over into the vault

/**
 * The logins the access of this machine may read: title, website and user name, never a password (the list of `op`
 * holds none). By ids, so a renamed item or one with a slash in its name keeps working.
 */
export async function listItems(): Promise<PasswordManagerItem[]> {
    const r = await run({ cmd: CLI['1password'], args: ['item', 'list', '--categories', 'Login', '--format', 'json'], env: { OP_SERVICE_ACCOUNT_TOKEN: secret('1password') } });
    if (!r.ok) throw new Error(reason(r.stderr, 'the command failed'));
    const list = JSON.parse(r.stdout || '[]') as { id: string; title?: string; vault?: { id?: string; name?: string }; additional_information?: string; urls?: { primary?: boolean; href?: string }[] }[];
    return list.filter((x) => x.id && x.vault?.id).map((x) => {
        const user = (x.additional_information ?? '').trim();
        return {
            id: x.id, vaultId: x.vault!.id!, vault: x.vault!.name ?? '', title: (x.title ?? '').trim() || x.id,
            url: (x.urls?.find((u) => u.primary) ?? x.urls?.[0])?.href ?? '',
            // the list shows a dash for a login without a user name
            user: user === '\u2014' ? '' : user,
        };
    }).sort((a, b) => a.title.localeCompare(b.title));
}

/** What a login holds, to copy it into the vault: password and one-time password ('' = none). Only for the vault, never logged. */
export async function readItem(i: Pick<PasswordManagerItem, 'id' | 'vaultId'>): Promise<{ password: string; otp: string }> {
    const r = await run({ cmd: CLI['1password'], args: ['item', 'get', '--vault', i.vaultId, '--format', 'json', '--reveal', '--', i.id], env: { OP_SERVICE_ACCOUNT_TOKEN: secret('1password') } });
    if (!r.ok) throw new Error(reason(r.stderr, 'the command failed'));
    const fields = (JSON.parse(r.stdout) as { fields?: { id?: string; type?: string; purpose?: string; value?: string }[] }).fields ?? [];
    return {
        password: (fields.find((f) => f.purpose === 'PASSWORD') ?? fields.find((f) => f.id === 'password'))?.value ?? '',
        otp: fields.find((f) => f.type === 'OTP' && f.value)?.value ?? '',
    };
}

/** The reference to an item's password. */
export const itemRef = (i: Pick<PasswordManagerItem, 'id' | 'vaultId'>): string => `op://${i.vaultId}/${i.id}/password`;

// ---- What the app shows

/** A call that only works with a valid access, and prints no secret. */
function checkCall(m: PasswordManager): Call | null {
    if (m === '1password') return { cmd: CLI[m], args: ['whoami'], env: { OP_SERVICE_ACCOUNT_TOKEN: secret(m) } };
    if (m === 'bitwarden') return { cmd: CLI[m], args: ['project', 'list'], env: { BWS_ACCESS_TOKEN: secret(m) } };
    const open = keepassOpen();
    return open.database ? { cmd: CLI[m], args: ['db-info', '-q', ...open.args, open.database], input: open.input } : null;
}

/** Each manager on this machine: its command line installed, an access stored, and whether that access works. */
export async function passwordManagerStatus(): Promise<PasswordManagerStatus[]> {
    return Promise.all(PASSWORD_MANAGERS.map(async (id): Promise<PasswordManagerStatus> => {
        const v = await run({ cmd: CLI[id], args: ['--version'] });
        const k = id === 'keepassxc' ? stored().keepassxc ?? {} : {};
        const base = { id, installed: v.ok, hasSecret: secret(id) !== '', ...(k.database ? { database: k.database } : {}), ...(k.keyFile ? { keyFile: k.keyFile } : {}) };
        // not found: where it was looked for, so the user sees whether the folder of the command line was among them
        if (!v.ok) return { ...base, connected: false, error: `${CLI[id]} not found in ${searchPath()}`.slice(0, 400) };
        const version = (v.stdout.trim().split(/\r?\n/)[0] ?? '').slice(0, 40);
        const check = (id === 'keepassxc' || base.hasSecret) ? checkCall(id) : null;
        if (!check) return { ...base, version, connected: false };
        const c = await run(check);
        return { ...base, version, connected: c.ok, ...(c.ok ? {} : { error: reason(c.stderr, 'the check failed') }) };
    }));
}
