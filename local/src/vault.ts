// The vault: credentials for the bots' work (API tokens, passwords of services), kept per account and managed by
// admins only. An entry is a login as in a password manager: a title, a website with its logo and fields (a user name, a
// password, more as needed), each field an environment variable. Entries from before are one field, `name` and `value`;
// those two always mirror the entry's main secret field, so older apps and backends keep working with it. A bot sees the entries it may use as environment variables of its engine process; the system prompt
// names them. The values never go to a browser (write-only, like the API keys), and whatever a bot or a tool prints
// passes `redact()` before it reaches the history, the app, a push text or another machine.
//
// On disk the entries are encrypted (AES-256-GCM) with a key of this machine, data/vault-key, generated on the first
// write like the end-to-end key: a copy of an account's folder alone shows nothing. Between the machines the vault
// travels only inside the encrypted sync (E2E), as api-keys.json does; the receiving machine encrypts it with its own key.

import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { e2eEnabled, parseKey } from './e2e.ts';
import { vaultGitEnv } from './git.ts';
import { t } from './i18n.ts';
import { loadMissions, TERMINAL } from './missions.ts';
import { accountPath, currentAccount, dataPath, PRIVATE, readJson, secureDataDir, setTombstone, writeJson } from './store.ts';
import { folderEnv, folderSecrets, resetFolderVaultCache } from './vault-folder.ts';
import { knownRefValues, refsVersion, resolveRef, warmRefs } from './password-managers.ts';
import {
    VAULT_ENTRIES_MAX, VAULT_FIELDS_MAX, VAULT_LABEL_MAX, VAULT_NAME, VAULT_NOTE_MAX, VAULT_TITLE_MAX, VAULT_URL_MAX, VAULT_VALUE_MAX, VAULT_VALUE_MIN,
    gitHostOf, refManager, type Mission, type Snapshot, type VaultEntryInput, type VaultEntryView, type VaultFieldInput,
} from '../../shared/protocol.ts';

/** A field with its value, as stored. */
export interface VaultField {
    id: string;
    label: string;
    name: string;
    value: string;
    secret: boolean;
}
export type VaultEntry = Omit<VaultEntryView, 'fields'> & { value: string; fields?: VaultField[] };

/**
 * Every field of an entry; an entry from before is its one field, a secret. The main field's value lives in `value`
 * only, not in `fields`: an older backend that gets the vault by sync shows `fields` to the app as they are.
 */
export function fieldsOf(e: Pick<VaultEntry, 'name' | 'value' | 'fields'>): VaultField[] {
    if (!e.fields?.length) return [{ id: 'main', label: '', name: e.name, value: e.value, secret: true }];
    return e.fields.map((f) => (f.name === e.name && f.secret && !f.value ? { ...f, value: e.value } : f));
}

/** Whether a field's value is a reference into a password manager (password-managers.ts) instead of the value itself. */
export const isRef = (value: string): boolean => refManager(value) !== null;

/**
 * The fields with the values a bot works with: a reference replaced by what the password manager of this machine
 * holds for it ('' when it cannot be read, the field then counts as without a value). Never for storing.
 */
export function usableFields(e: Pick<VaultEntry, 'name' | 'value' | 'fields'>): VaultField[] {
    return fieldsOf(e).map((f) => (isRef(f.value) ? { ...f, value: resolveRef(f.value) } : f));
}

/** Every reference of the account's vault. */
const allRefs = (): string[] => vaultEntries().flatMap(fieldsOf).map((f) => f.value).filter(isRef);

/** Fetches the referenced values ahead, so a starting session does not wait for the password manager. */
export function warmVaultRefs(): void {
    const refs = allRefs();
    if (refs.length) void warmRefs(refs);
}

/** The environment variables of an entry. */
export function entryNames(e: Pick<VaultEntry, 'name' | 'value' | 'fields'>): string[] {
    return fieldsOf(e).map((f) => f.name);
}

/** The entry that has a field of this name. */
export function findByName(name: string): VaultEntry | undefined {
    return vaultEntries().find((e) => fieldsOf(e).some((f) => f.name === name));
}
type Stored = NonNullable<Snapshot['vault']>;
/** The file: the entries as one encrypted blob. */
interface VaultFile {
    v: 1;
    updatedAt: string;
    iv: string;
    data: string;
}

const FILE = 'vault.json';
const KEY_FILE = 'vault-key';

/**
 * Names the engines sign in or bill with, and those that steer a process: a vault entry must never change how an
 * engine runs (an OPENAI_API_KEY would let Codex and OpenCode bill through it, a GH_TOKEN would sign Copilot in).
 */
const RESERVED_PREFIXES = ['ANTHROPIC_', 'CLAUDE_', 'CODEX_', 'OPENAI_', 'CURSOR_', 'COPILOT_', 'OPENCODE_', 'OPENFOLK_', 'GEMINI_', 'QWEN_', 'GOOSE_', 'NODE_', 'ELECTRON_', 'LD_', 'DYLD_'];
const RESERVED_NAMES = new Set([
    'GH_TOKEN', 'GITHUB_TOKEN', 'GOOGLE_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS', 'PATH', 'PATHEXT', 'HOME', 'USERPROFILE', 'TEMP', 'TMP', 'TMPDIR', 'SHELL', 'COMSPEC',
    'SYSTEMROOT', 'WINDIR', 'DATA_DIR', 'E2E_KEY', 'AGENT_TOKEN', 'USER_PASSWORD', 'CLIENT_TOKEN', 'RELAY_URL', 'ALLOWED_ROOTS', 'MACHINE_NAME',
]);

/** Why a name is not allowed: reserved for the engines' sign-in or the system, or not shaped like a variable. */
export function nameProblem(name: string): 'shape' | 'reserved' | null {
    if (!VAULT_NAME.test(name)) return 'shape';
    if (RESERVED_NAMES.has(name) || RESERVED_PREFIXES.some((p) => name.startsWith(p))) return 'reserved';
    return null;
}

// ---- The key of this machine

let KEY: Buffer | null = null;

function key(): Buffer {
    if (KEY) return KEY;
    const file = dataPath(KEY_FILE);
    try {
        KEY = parseKey(fs.readFileSync(file, 'utf8'), file);
    } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        secureDataDir();
        const fresh = randomBytes(32);
        try {
            fs.writeFileSync(file, fresh.toString('base64url') + '\n', { mode: PRIVATE, flag: 'wx' });
            KEY = fresh;
        } catch (e2) {
            // a second process was faster: take its key
            if ((e2 as NodeJS.ErrnoException).code !== 'EEXIST') throw e2;
            KEY = parseKey(fs.readFileSync(file, 'utf8'), file);
        }
    }
    return KEY;
}

/** Binds the blob to the account: the file of one account does not open as another's. */
const aad = (account: string) => Buffer.from(`openfolk:vault:${account}`);

function seal(entries: VaultEntry[], updatedAt: string): VaultFile {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key(), iv);
    c.setAAD(aad(currentAccount()));
    const data = Buffer.concat([c.update(JSON.stringify(entries), 'utf8'), c.final(), c.getAuthTag()]);
    return { v: 1, updatedAt, iv: iv.toString('base64'), data: data.toString('base64') };
}

function open(f: VaultFile): VaultEntry[] {
    const data = Buffer.from(f.data, 'base64');
    const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(f.iv, 'base64'));
    d.setAAD(aad(currentAccount()));
    d.setAuthTag(data.subarray(data.length - 16));
    const plain = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
    return (JSON.parse(plain.toString('utf8')) as VaultEntry[]).filter(isEntry);
}

function isEntry(e: unknown): e is VaultEntry {
    const r = e as Partial<VaultEntry>;
    return typeof r?.id === 'string' && typeof r.name === 'string' && typeof r.value === 'string' && (r.bots === null || Array.isArray(r.bots));
}

/** A text encrypted with this machine's key, for other files of the account (env-sync.ts); `purpose` binds it to its use. */
export function sealLocal(text: string, purpose: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key(), iv);
    c.setAAD(Buffer.from(`openfolk:${purpose}:${currentAccount()}`));
    return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}

export function openLocal(sealed: string, purpose: string): string {
    const data = Buffer.from(sealed, 'base64');
    const d = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
    d.setAAD(Buffer.from(`openfolk:${purpose}:${currentAccount()}`));
    d.setAuthTag(data.subarray(data.length - 16));
    return Buffer.concat([d.update(data.subarray(12, data.length - 16)), d.final()]).toString('utf8');
}

// ---- Reading and writing

/** Per account, decrypted once; invalidated by every write. */
const cache = new Map<string, Stored>();
/** Counts the changes, so a redactor built earlier knows it is stale. */
let version = 0;

function stored(): Stored {
    const account = currentAccount();
    const hit = cache.get(account);
    if (hit) return hit;
    const f = readJson<Partial<VaultFile> | null>(FILE, null);
    let s: Stored = { entries: [], updatedAt: '' };
    if (f && f.v === 1 && typeof f.iv === 'string' && typeof f.data === 'string') {
        try {
            s = { entries: open(f as VaultFile), updatedAt: typeof f.updatedAt === 'string' ? f.updatedAt : '' };
        } catch (e) {
            // another machine's key, or a damaged file: the vault counts as empty until the sync brings it again
            console.log(`vault: ${accountPath(FILE)} does not open (${(e as Error).message})`);
        }
    }
    cache.set(account, s);
    return s;
}

function store(entries: VaultEntry[], updatedAt: string): void {
    if (!entries.length && !fs.existsSync(accountPath(FILE))) {
        cache.set(currentAccount(), { entries, updatedAt });
        return;
    }
    writeJson(FILE, seal(entries, updatedAt));
    cache.set(currentAccount(), { entries, updatedAt });
    version++;
}

/** The entries with their values, in the order they were made. */
export function vaultEntries(): VaultEntry[] {
    return stored().entries;
}

/** What a browser gets: everything but the secret values. */
export function vaultViews(): VaultEntryView[] {
    return vaultEntries().map((e) => {
        const { value: _v, fields, ...view } = e;
        // a reference into a password manager is no secret: the app shows where the value comes from
        if (!fields?.length) return isRef(e.value) ? { ...view, ref: e.value } : view;
        // `missing`: prepared by a bot (vault_add without a value), the user still has to type the value in
        return { ...view, fields: fieldsOf(e).map(({ value, ...f }) => ({ ...f, ...(isRef(value) ? { ref: value } : f.secret ? {} : { value }), ...(value ? {} : { missing: true as const }) })) };
    });
}

export class VaultError extends Error {
    readonly code: 'name' | 'reserved' | 'taken' | 'value' | 'note' | 'full' | 'missing' | 'url' | 'fields';
    constructor(code: VaultError['code']) {
        super(`vault: ${code}`);
        this.code = code;
    }
}

/** The reason for the app, in its language. */
export function vaultErrorText(e: VaultError): string {
    return e.code === 'value' ? t('vault.value', { min: String(VAULT_VALUE_MIN), max: String(VAULT_VALUE_MAX) }) : t(`vault.${e.code}`);
}

/** A website as typed: https added when missing; '' for none. Throws for anything that is no http(s) address. */
function cleanUrl(url: string | undefined): string {
    const u = (url ?? '').trim();
    if (!u) return '';
    try {
        const parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}`);
        if (!/^https?:$/.test(parsed.protocol) || !parsed.hostname.includes('.')) throw new Error('scheme');
        return parsed.toString().slice(0, VAULT_URL_MAX);
    } catch {
        throw new VaultError('url');
    }
}

/**
 * A field checked: its name a free variable, a secret long enough to be blacked out, any value within bounds. An empty
 * value (`prepared`) is a field a bot prepared for the user to fill in (vault_add without a value): no bot gets it
 * until it has one. Only a bot prepares; the app's form still asks for a value in a new field.
 */
function checkField(f: VaultField, prepared = false): VaultField {
    const name = f.name.trim().toUpperCase();
    const problem = nameProblem(name);
    if (problem) throw new VaultError(problem === 'shape' ? 'name' : 'reserved');
    const min = f.secret ? VAULT_VALUE_MIN : 1;
    if (typeof f.value !== 'string' || (!(prepared && f.value === '') && f.value.length < min) || f.value.length > VAULT_VALUE_MAX) throw new VaultError('value');
    return { id: f.id || randomUUID().slice(0, 8), label: f.label.trim().slice(0, VAULT_LABEL_MAX), name, value: f.value, secret: f.secret };
}

/**
 * Creates or changes an entry; throws a VaultError with the reason when the input is not acceptable. `origin`: the bot
 * and source of vault_add, set by the backend only; otherwise an entry keeps the origin it has.
 */
export function saveVaultEntry(input: VaultEntryInput, origin?: { by: string; source?: string }): VaultEntry {
    const note = input.note.trim();
    if (note.length > VAULT_NOTE_MAX) throw new VaultError('note');
    const entries = [...vaultEntries()];
    const at = input.id ? entries.findIndex((e) => e.id === input.id) : -1;
    if (input.id && at < 0) throw new VaultError('missing');
    const old = at < 0 ? undefined : entries[at];
    const before = old ? fieldsOf(old) : [];
    let fields: VaultField[];
    if (input.fields) {
        // the entry is these fields; a value left out keeps the field's stored one (same id)
        fields = input.fields.map((f: VaultFieldInput) => checkField({
            id: f.id, label: f.label, name: f.name, secret: f.secret,
            value: f.value ?? before.find((b) => b.id === f.id)?.value ?? '',
        }, Boolean(origin) || before.some((b) => b.id === f.id && b.value === '')));
    } else {
        // one field: the one of that name, else the main one (an older app, vault_add)
        const name = input.name.trim().toUpperCase();
        const main = before.find((f) => f.name === name) ?? before.find((f) => f.secret) ?? before[0];
        const value = input.value ?? main?.value;
        const changed = checkField({ id: main?.id ?? 'main', label: main?.label ?? '', name, secret: main?.secret ?? true, value: value ?? '' }, Boolean(origin) || main?.value === '');
        fields = main ? before.map((f) => (f === main ? changed : f)) : [changed];
    }
    if (!fields.length || fields.length > VAULT_FIELDS_MAX) throw new VaultError('fields');
    const names = fields.map((f) => f.name);
    if (new Set(names).size !== names.length) throw new VaultError('taken');
    if (entries.some((e, i) => i !== at && fieldsOf(e).some((f) => names.includes(f.name)))) throw new VaultError('taken');
    if (at < 0 && entries.length >= VAULT_ENTRIES_MAX) throw new VaultError('full');
    const url = input.url === undefined ? old?.url ?? '' : cleanUrl(input.url);
    const title = (input.title === undefined ? old?.title ?? '' : input.title.trim()).slice(0, VAULT_TITLE_MAX);
    // the logo belongs to the website: kept while it stays, fetched anew when it changes (fetchVaultIcon)
    const icon = url && url === old?.url ? old?.icon : undefined;
    const main = fields.find((f) => f.secret) ?? fields[0];
    const now = new Date().toISOString();
    const bots = input.bots === null ? null : [...new Set(input.bots.filter((b) => typeof b === 'string' && b))];
    const missions = input.missions === undefined ? old?.missions ?? [] : [...new Set(input.missions.filter((m) => typeof m === 'string' && m))];
    // An entry of one plain secret stays in the shape from before, which every backend and app reads
    // (a prepared one without a value is not: the app learns from its field that the value is missing)
    const plain = fields.length === 1 && fields[0].secret && !fields[0].label && !title && !url && fields[0].value !== '';
    const entry: VaultEntry = {
        id: old?.id ?? randomUUID().slice(0, 12), name: main.name, note, bots, ...(missions.length ? { missions } : {}),
        ...(title ? { title } : {}), ...(url ? { url } : {}), ...(icon ? { icon } : {}),
        ...originOf(origin ?? old),
        value: main.value,
        ...(plain ? {} : { fields: fields.map((f) => (f === main && f.secret ? { ...f, value: '' } : f)) }),
        ...(input.gate ?? old?.gate ? { gate: input.gate ?? old?.gate } : {}),
        createdAt: old?.createdAt ?? now, updatedAt: now,
    };
    if (at < 0) entries.push(entry);
    else entries[at] = entry;
    store(entries, now);
    return entry;
}

/** The logo of an entry's website, fetched after a save; kept only while the entry still has that website. */
export function setVaultIcon(id: string, url: string, icon: string): boolean {
    const entries = [...vaultEntries()];
    const at = entries.findIndex((e) => e.id === id);
    if (at < 0 || entries[at].url !== url || entries[at].icon === icon) return false;
    const now = new Date().toISOString();
    entries[at] = { ...entries[at], icon, updatedAt: now };
    store(entries, now);
    return true;
}

/** The origin fields of an entry, without empty ones. */
function originOf(o: { by?: string; source?: string } | undefined): Pick<VaultEntry, 'by' | 'source'> {
    return { ...(o?.by ? { by: o.by } : {}), ...(o?.source ? { source: o.source.slice(0, 200) } : {}) };
}

/** Deletes an entry; a tombstone keeps another machine from bringing it back. True = there was one. */
export function deleteVaultEntry(id: string): boolean {
    const entries = vaultEntries();
    if (!entries.some((e) => e.id === id)) return false;
    setTombstone(`vault:${id}`);
    store(entries.filter((e) => e.id !== id), new Date().toISOString());
    return true;
}

// ---- For the bots

/** Whether an entry belongs to a mission: named on the entry, or attached by the mission before that (Mission.vault). */
export function ofMission(e: Pick<VaultEntry, 'id' | 'missions'>, m: Pick<Mission, 'id' | 'vault'>): boolean {
    return !!e.missions?.includes(m.id) || !!m.vault?.includes(e.id);
}

/** The entries of a mission. */
export function missionEntries(m: Pick<Mission, 'id' | 'vault'>): VaultEntry[] {
    return vaultEntries().filter((e) => ofMission(e, m));
}

/**
 * The mission's settings set its entries: each entry named gets the mission, every other loses it, in one write.
 * True if something changed.
 */
export function setMissionEntries(missionId: string, ids: string[]): boolean {
    const wanted = new Set(ids);
    let changed = false;
    const now = new Date().toISOString();
    const entries = vaultEntries().map((e) => {
        const has = !!e.missions?.includes(missionId);
        if (has === wanted.has(e.id)) return e;
        changed = true;
        const missions = has ? (e.missions ?? []).filter((x) => x !== missionId) : [...(e.missions ?? []), missionId];
        const { missions: _old, ...rest } = e;
        return { ...rest, ...(missions.length ? { missions } : {}), updatedAt: now };
    });
    if (changed) store(entries, now);
    return changed;
}

/** The entries a bot may use: those for every bot, those naming it, and those of a mission it is in the team of. */
export function vaultFor(botId: string): VaultEntry[] {
    const mine = loadMissions().filter((m) => !TERMINAL.has(m.status) && (m.supervisor === botId || m.team.some((x) => x.botId === botId)));
    // the token of a hosting target goes to no bot, only the gate uses it
    return vaultEntries().filter((e) => !e.gate && (e.bots === null || e.bots.includes(botId) || mine.some((m) => ofMission(e, m))));
}

/**
 * The environment a bot's engine process gets on top of its own: every field of its entries and, with its folder, the
 * variables of the folder's .env, which win over an entry of the same name (they belong to the project). With
 * GIT_PUSH_HOST, GIT_PUSH_USER and GIT_PUSH_TOKEN among them, git push to that host signs in with them (vaultGitEnv).
 * `only`: no others than these names (a routine's check, Routine.checkVault).
 */
export function vaultEnv(botId: string, folder = '', only?: string[]): Record<string, string> {
    const all = { ...Object.fromEntries(vaultFor(botId).flatMap((e) => usableFields(e).filter((f) => f.value !== '').map((f) => [f.name, f.value]))), ...folderEnv(folder) };
    const vars = only ? Object.fromEntries(Object.entries(all).filter(([name]) => only.includes(name))) : all;
    return { ...vars, ...vaultGitEnv(vars) };
}

/**
 * The git sign-in of the account's vault for one host, for the backend's own git calls (cloning a new bot's repository,
 * which has no bot yet): GIT_PUSH_HOST, GIT_PUSH_USER and GIT_PUSH_TOKEN over all entries (one entry with three fields
 * or three entries; the first of each name counts) as an environment (vaultGitEnv), when the host is that one. Empty
 * otherwise. Hosting targets' entries do not count.
 */
export function vaultGitFor(host: string): Record<string, string> {
    const vars: Record<string, string> = {};
    for (const e of vaultEntries().filter((x) => !x.gate)) {
        for (const f of usableFields(e)) if (f.value !== '' && /^GIT_PUSH_(HOST|USER|TOKEN)$/.test(f.name)) vars[f.name] ??= f.value;
    }
    if (!vars.GIT_PUSH_HOST || gitHostOf(vars.GIT_PUSH_HOST) !== gitHostOf(host)) return {};
    const env = vaultGitEnv(vars);
    return Object.keys(env).length ? { ...env, GIT_PUSH_USER: vars.GIT_PUSH_USER, GIT_PUSH_TOKEN: vars.GIT_PUSH_TOKEN } : {};
}

/** The names for the system prompt, sorted, those of the folder's .env included; a field still without a value is none. */
export function vaultNames(botId: string, folder = ''): string[] {
    return [...new Set([...vaultFor(botId).flatMap((e) => fieldsOf(e).filter((f) => f.value !== '').map((f) => f.name)), ...Object.keys(folderEnv(folder))])].sort();
}

type Redactor = (text: string) => string;
const same: Redactor = (text) => text;
const redactors = new Map<string, { version: string; redact: Redactor }>();

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Replaces every secret value of the account's vault by `[vault:NAME]`, longest first so a value that contains another
 * is taken whole. Every entry counts, not only the bot's: a value must not appear in any chat, whoever leaked it. A
 * field that is no secret (a user name) stays readable. The secrets of the bots' .env files count as well.
 */
export function redact(text: string): string {
    return redactor()(text);
}

/** The redactor of the current account, rebuilt after a change. */
export function redactor(): Redactor {
    const account = currentAccount();
    const hit = redactors.get(account);
    const folders = folderSecrets();
    const now = `${version}/${folders.version}/${refsVersion()}`;
    if (hit && hit.version === now) return hit.redact;
    // a reference is no secret and stays readable; the value fetched for it is one, whatever the field says
    const names = new Map(vaultEntries().flatMap(fieldsOf).filter((f) => isRef(f.value)).map((f) => [f.value, f.name]));
    const fetched = [...knownRefValues()].filter(([value]) => value.length >= VAULT_VALUE_MIN).map(([value, ref]) => ({ value, name: names.get(ref) ?? 'PASSWORD_MANAGER' }));
    const secrets = [...vaultEntries().flatMap(fieldsOf).filter((f) => f.secret && !isRef(f.value) && f.value.length >= VAULT_VALUE_MIN), ...fetched, ...folders.secrets]
        .sort((a, b) => b.value.length - a.value.length);
    let fn = same;
    if (secrets.length) {
        const re = new RegExp(secrets.map((f) => escapeRegExp(f.value)).join('|'), 'g');
        const byValue = new Map(secrets.map((f) => [f.value, f.name]));
        fn = (text) => (text ? text.replace(re, (v) => `[vault:${byValue.get(v) ?? '?'}]`) : text);
    }
    redactors.set(account, { version: now, redact: fn });
    return fn;
}

// ---- Sync

/** The vault for the snapshot: only when the sync is encrypted, otherwise the relay could read it. */
export function vaultForSync(): Stored | undefined {
    if (!e2eEnabled) return undefined;
    const s = stored();
    return s.updatedAt ? s : undefined;
}

/**
 * Takes over another machine's vault entry by entry: the newer state of an entry wins, a tombstone at least as new
 * removes it (also without a vault in the snapshot: a deletion elsewhere must take effect here). Only in encrypted
 * sync. True = something changed here.
 */
export function mergeVault(other: Stored | undefined, dead: Record<string, string>): boolean {
    if (!e2eEnabled) return false;
    const own = stored();
    const map = new Map(own.entries.map((e) => [e.id, e]));
    let changed = false;
    for (const f of Array.isArray(other?.entries) ? other.entries : []) {
        if (!isEntry(f) || fieldsOf(f).some((x) => typeof x?.name !== 'string' || typeof x.value !== 'string' || nameProblem(x.name))) continue;
        const tomb = dead[`vault:${f.id}`];
        if (tomb && tomb >= (f.updatedAt ?? '')) continue;
        const mine = map.get(f.id);
        if (mine && (f.updatedAt ?? '') <= (mine.updatedAt ?? '')) continue;
        map.set(f.id, f);
        changed = true;
    }
    for (const [id, e] of map) {
        const tomb = dead[`vault:${id}`];
        if (tomb && tomb >= (e.updatedAt ?? '')) {
            map.delete(id);
            changed = true;
        }
    }
    if (!changed) return false;
    const updatedAt = [own.updatedAt, typeof other?.updatedAt === 'string' ? other.updatedAt : '', new Date().toISOString()].sort().at(-1) ?? '';
    store([...map.values()], updatedAt);
    return true;
}

/** Forget the cached state (tests that switch DATA_DIR). */
export function resetVaultCache(): void {
    cache.clear();
    redactors.clear();
    resetFolderVaultCache();
    KEY = null;
    version++;
}
