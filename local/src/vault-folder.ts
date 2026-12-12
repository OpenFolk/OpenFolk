// The vault of a folder: the .env in a bot's folder, read and written as it is (wish of the user, 2026-11-30). There is
// no copy anywhere else, so the vault and the file cannot differ: a pull from a password manager, an editor or a script
// changes what the vault shows, and what the vault saves is in the file at once. A new .env is put into the .gitignore
// before it is written, so a commit does not take the credentials along.
//
// The file is written line by line: other lines, their order, the line ends and a BOM stay as they are. A value is
// written in a form the common .env readers (dotenv, phpdotenv) read alike, and read back before the file is replaced.
// Whether a value counts as a secret (write-only in the app, blacked out of the chats) follows its name unless the
// user switched it; that choice is kept per account in vault-folders.json, without values.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { loadBots } from './bots.ts';
import { BACKEND_SECRETS, isBackendEnvFile } from './config.ts';
import { currentAccount, readJson, writeJson } from './store.ts';
import { nameProblem } from './vault.ts';
import { VAULT_VALUE_MAX, VAULT_VALUE_MIN } from '../../shared/protocol.ts';

const FILE = '.env';
const META = 'vault-folders.json';
/** A variable of a .env: what dotenv reads as a key. Lower case and dots occur in the wild and are kept. */
export const FOLDER_VAR = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/;
/** Names that hold a credential by their look; every other value (a host, a port) stays readable. */
const SECRET_NAME = /PASS|PWD|SECRET|TOKEN|KEY|PRIVATE|CREDENTIAL|AUTH|SALT|DSN|COOKIE/i;
/** `NAME=` at the start of a line, with what comes before it (spaces, `export`, a BOM). */
const KEY_LINE = /^(\s*(?:export\s+)?)([\w.-]+)\s*=(.*)$/;

export class FolderVaultError extends Error {
    readonly code: 'name' | 'value' | 'link';
    constructor(code: FolderVaultError['code']) {
        super(`vault folder: ${code}`);
        this.code = code;
    }
}

export const envFile = (folder: string) => path.join(folder, FILE);

/** The user's choice of secret or not, per folder and name; missing = by the name. */
type Meta = Record<string, Record<string, boolean>>;
const meta = (): Meta => readJson<Meta>(META, {});

export const secretByName = (name: string) => SECRET_NAME.test(name);

/** A variable of a .env with its value. */
export interface FolderVar { name: string; value: string; secret: boolean; reserved: boolean }
interface Parsed { stamp: string; vars: FolderVar[] }
const parsed = new Map<string, Parsed>();

function stampOf(file: string): string {
    try {
        const st = fs.statSync(file);
        return `${Math.round(st.mtimeMs)}:${st.size}`;
    } catch {
        return '';
    }
}

/** The variables of the folder's .env in the file's order; `exists` false when there is none. */
export function readFolderVars(folder: string): { exists: boolean; vars: FolderVar[] } {
    const file = envFile(folder);
    const stamp = stampOf(file);
    if (!stamp) return { exists: false, vars: [] };
    const key = `${currentAccount()}|${folder}`;
    const chosen = meta()[folder] ?? {};
    let hit = parsed.get(key);
    if (!hit || hit.stamp !== stamp) {
        let values: Record<string, string> = {};
        try {
            values = dotenv.parse(fs.readFileSync(file));
        } catch {
            // unreadable (a folder named .env, no rights): shown as empty
        }
        hit = { stamp, vars: Object.entries(values).map(([name, value]) => ({ name, value, secret: false, reserved: nameProblem(name) !== null })) };
        parsed.set(key, hit);
    }
    return { exists: true, vars: hit.vars.map((v) => ({ ...v, secret: chosen[v.name] ?? secretByName(v.name) })) };
}

/**
 * The environment a bot in this folder gets from its .env: every variable but the reserved ones, and when the .env is
 * the backend's own (a bot in the OpenFolk checkout) not its secrets either.
 */
export function folderEnv(folder: string): Record<string, string> {
    if (!folder) return {};
    const backend = isBackendEnvFile(envFile(folder));
    const skip = (name: string) => backend && (BACKEND_SECRETS as readonly string[]).includes(name);
    return Object.fromEntries(readFolderVars(folder).vars.filter((v) => !v.reserved && !skip(v.name)).map((v) => [v.name, v.value]));
}

/**
 * A value as a line of a .env writes it: bare when plain, else in single quotes (taken literally by every reader),
 * else in double quotes; a value that needs escapes (a line break, both quotes) is refused rather than read back
 * differently by PHP than by Node.
 */
function written(value: string): string {
    if (/^[A-Za-z0-9_\-.:/@+,~%^]*$/.test(value)) return value;
    if (!/[\r\n']/.test(value)) return `'${value}'`;
    if (!/[\r\n"\\$`]/.test(value)) return `"${value}"`;
    throw new FolderVaultError('value');
}

/** The lines a variable takes: its own and, for a quoted value over several lines, those up to the closing quote. */
function spanOf(lines: string[], at: number): number {
    const rest = (KEY_LINE.exec(lines[at])?.[3] ?? '').trimStart();
    const q = rest[0];
    if (q !== '"' && q !== "'" && q !== '`') return 1;
    if (rest.indexOf(q, 1) > 0) return 1;
    for (let i = at + 1; i < lines.length; i++) if (lines[i].includes(q)) return i - at + 1;
    return 1;
}

/** Sets (value a string) or removes (null) a variable in the text of a .env; the other lines stay as they are. */
export function changeEnvText(text: string, name: string, value: string | null): string {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text ? text.split(/\r?\n/) : [];
    // a final line break leaves an empty last element: dropped, the text ends with one line break again below
    if (lines.at(-1) === '') lines.pop();
    const out: string[] = [];
    let done = false;
    for (let i = 0; i < lines.length; i++) {
        const m = KEY_LINE.exec(lines[i]);
        if (!m || m[2] !== name) {
            out.push(lines[i]);
            continue;
        }
        i += spanOf(lines, i) - 1;
        // the first line of the name gets the value, a second one of the same name goes
        if (value !== null && !done) out.push(`${m[1]}${name}=${written(value)}`);
        done = true;
    }
    if (value !== null && !done) out.push(`${name}=${written(value)}`);
    return out.length ? out.join(eol) + eol : '';
}

/** Whether git would take the file along: the folder is in a repository and the name is not ignored there. */
function gitWouldTrack(folder: string): boolean {
    const r = spawnSync('git', ['check-ignore', '-q', FILE], { cwd: folder, windowsHide: true, timeout: 10_000 });
    // 0 ignored, 1 not ignored, 128 no repository (or no git)
    return r.status === 1;
}

/** Adds `.env` to the folder's .gitignore, in the file's line ends. */
function ignoreInGit(folder: string): void {
    const file = path.join(folder, '.gitignore');
    let text = '';
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch {
        // none yet
    }
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    fs.writeFileSync(file, `${text}${text && !text.endsWith('\n') ? eol : ''}${FILE}${eol}`);
}

/** Writes the .env through a file beside it, so a reader never sees half of it; the rights stay. */
function writeEnv(file: string, text: string, mode: number): void {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, text, { mode });
    try {
        fs.renameSync(tmp, file);
    } catch (e) {
        fs.rmSync(tmp, { force: true });
        throw e;
    }
}

export interface Changed { created: boolean; ignored: boolean }

/**
 * Sets a variable of the folder's .env; creates the file (after putting it into the .gitignore) when there is none.
 * Throws a FolderVaultError for a name or value the file cannot take.
 */
export function setFolderVar(folder: string, name: string, value: string): Changed {
    if (!FOLDER_VAR.test(name)) throw new FolderVaultError('name');
    if (value.length > VAULT_VALUE_MAX) throw new FolderVaultError('value');
    const file = envFile(folder);
    let st: fs.Stats | null = null;
    try {
        st = fs.lstatSync(file);
    } catch {
        // none yet
    }
    if (st && !st.isFile()) throw new FolderVaultError('link');
    const before = st ? fs.readFileSync(file, 'utf8') : '';
    const text = changeEnvText(before, name, value);
    // read back as the bots' tools will: what does not come back the same is not written
    if (dotenv.parse(text)[name] !== value) throw new FolderVaultError('value');
    let ignored = false;
    if (!st && gitWouldTrack(folder)) {
        ignoreInGit(folder);
        ignored = true;
    }
    writeEnv(file, text, st ? st.mode & 0o777 : 0o600);
    changed();
    return { created: !st, ignored };
}

/** Removes a variable from the folder's .env; the file stays, also when it is empty then. */
export function deleteFolderVar(folder: string, name: string): boolean {
    const file = envFile(folder);
    let st: fs.Stats;
    try {
        st = fs.lstatSync(file);
    } catch {
        return false;
    }
    if (!st.isFile()) throw new FolderVaultError('link');
    const before = fs.readFileSync(file, 'utf8');
    const text = changeEnvText(before, name, null);
    if (text === before) return false;
    writeEnv(file, text, st.mode & 0o777);
    const all = meta();
    if (all[folder] && name in all[folder]) {
        delete all[folder][name];
        if (!Object.keys(all[folder]).length) delete all[folder];
        writeJson(META, all);
    }
    changed();
    return true;
}

/** The user's choice: this variable is a secret (write-only, blacked out) or not; the same as by its name forgets it. */
export function setFolderSecret(folder: string, name: string, secret: boolean): void {
    const all = meta();
    const own = { ...all[folder] };
    if (secret === secretByName(name)) delete own[name];
    else own[name] = secret;
    if (Object.keys(own).length) all[folder] = own;
    else delete all[folder];
    writeJson(META, all);
    changed();
}

// ---- For the redaction: the secrets of every bot's folder, checked again every few seconds

interface Seen { checked: number; stamps: string; version: number; secrets: { name: string; value: string }[] }
const seen = new Map<string, Seen>();
const RECHECK_MS = 2000;
let bump = 0;

function changed(): void {
    bump++;
}

/** The folders of the account's bots (each folder once). */
export function botFolders(): string[] {
    return [...new Set(loadBots().map((b) => b.folder).filter(Boolean))];
}

/**
 * The secret values in the .env of every bot's folder on this machine and a number that changes with them. A file is
 * looked at again at most every two seconds; a change made here counts at once.
 */
export function folderSecrets(): { version: string; secrets: { name: string; value: string }[] } {
    const account = currentAccount();
    const old = seen.get(account);
    const now = Date.now();
    if (old && now - old.checked <= RECHECK_MS && old.version === bump) return { version: `${old.version}:${old.stamps}`, secrets: old.secrets };
    const folders = botFolders();
    const stamps = folders.map((f) => `${f}=${stampOf(envFile(f))}`).join('|');
    const s: Seen = old && old.stamps === stamps && old.version === bump
        ? { ...old, checked: now }
        : { checked: now, stamps, version: bump, secrets: folders.flatMap((f) => readFolderVars(f).vars.filter((v) => v.secret && v.value.length >= VAULT_VALUE_MIN).map(({ name, value }) => ({ name, value }))) };
    seen.set(account, s);
    return { version: `${s.version}:${s.stamps}`, secrets: s.secrets };
}

/** The stamp of a folder's .env, to notice a change made outside (an editor, a pull from a password manager). */
export const envStamp = (folder: string) => stampOf(envFile(folder));

/** Forget the cached state (tests that switch DATA_DIR). */
export function resetFolderVaultCache(): void {
    parsed.clear();
    seen.clear();
    bump++;
}
