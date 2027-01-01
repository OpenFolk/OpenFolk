// The marketplace (https://market.openfolk.app, another with MARKET_URL, none with MARKET_URL=off): agents an account
// may hire, by a code of its community or by a monthly booking. The account is known there only by a random key, made
// at the first step that needs one and kept in the account's market.json: it never goes into a frame, a log or a bot's
// environment. An agent comes as an archive, checked against the catalog's checksum and unpacked as plain files into a
// staging folder; from there on it is an agent package like any other (package-source.ts, package-install.ts).
//
// Access can end. Then the bots installed from it pause: no new jobs, no routines; folder, chats and knowledge stay,
// and with access again they go on. Only a clear answer of the service counts. While it cannot be reached the last
// answer holds for GRACE_MS.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { z } from 'zod';
import { semver } from './agent-package.ts';
import { BACKEND_VERSION, config } from './config.ts';
import { t } from './i18n.ts';
import { dropStaging, PackageError, quietGit, stageFiles, type StagedPackage } from './package-source.ts';
import { currentAccount, readJson, writeJson } from './store.ts';
import { OTHER_ENGINES, type Bot, type MarketAgent, type MarketView } from '../../shared/protocol.ts';

export const OFFICIAL_MARKET = 'https://market.openfolk.app';
export const MARKET_SOURCE = 'market:';
const FILE = 'market.json';
const CACHE_MS = 60 * 60_000;
const TIMEOUT_MS = 15_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const MAX_JSON_BYTES = 2_000_000;
const MAX_ARCHIVE_BYTES = 20_000_000;
const MAX_UNPACKED_BYTES = 80_000_000;
const MAX_FILES = 2000;
const MAX_AVATAR_BYTES = 300_000;
/** How long the last clear answer about access holds while the service cannot be reached. */
export const GRACE_MS = 14 * 24 * 3600_000;

export class MarketError extends Error {
    /** The service's status; 0 = it could not be reached or its answer could not be read. */
    readonly status: number;
    constructor(message: string, status = 0) {
        super(message);
        this.status = status;
    }
}

/** The service's address, '' = none. Only https (an http address of the machine itself for tests). */
export function marketUrl(env: NodeJS.ProcessEnv = process.env): string {
    const v = (env.MARKET_URL ?? '').trim().replace(/\/+$/, '');
    if (v === 'off') return '';
    if (!v) return OFFICIAL_MARKET;
    return /^https:\/\/[^\s@]+$/.test(v) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(v) ? v : '';
}

// ------------------------------------------------------------------ The answers

const sha = z.string().regex(/^[0-9a-f]{64}$/);
const line = (max: number) => z.string().trim().min(1).max(max);
const textSchema = z.object({
    category: line(80), role: line(200), headline: line(300), letter: z.array(line(3000)).max(20), tasks: z.array(line(400)).max(30),
    needs: z.array(z.tuple([line(200), line(400)])).max(20), tools: z.array(line(80)).max(30),
});
const accessSchema = z.object({
    granted: z.boolean(), source: z.enum(['code', 'subscription']).nullish(), group: z.string().max(100).nullish(),
    until: z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s))).nullish(), ending: z.boolean().nullish(),
});
const agentSchema = z.object({
    slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/), id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}\/[a-z0-9][a-z0-9._-]{0,63}$/), name: line(60),
    version: z.string().max(40).regex(/^\d+\.\d+\.\d+$/), sha256: sha, size: z.number().int().positive().max(MAX_ARCHIVE_BYTES), avatar: sha.nullable(),
    publisher: line(100), license: line(100), engines: z.array(z.enum(['claude', ...OTHER_ENGINES])).min(1).max(20),
    price: z.object({ amount: z.number().int().positive().max(100_000_000), currency: z.string().regex(/^[a-z]{3}$/i) }).nullable(),
    de: textSchema, en: textSchema, access: accessSchema.optional(),
});
type ListedAgent = z.infer<typeof agentSchema>;
const catalogSchema = z.object({
    ok: z.literal(true), schema: z.literal(2), state: z.enum(['open', 'closed']), minOpenFolk: z.string().max(40),
    can: z.object({ redeem: z.boolean(), buy: z.boolean() }), groups: z.array(z.string().max(100)).max(50), agents: z.array(z.unknown()).max(500),
});
type Catalog = Omit<z.infer<typeof catalogSchema>, 'agents'> & { agents: ListedAgent[] };

/** Reads a catalog; an agent that does not fit is left out, so one bad entry does not hide the others. */
export function parseMarket(json: unknown): Catalog {
    const top = catalogSchema.safeParse(json);
    if (!top.success) throw new MarketError(t('market.badAnswer'));
    const agents: ListedAgent[] = [];
    const skipped: string[] = [];
    for (const a of top.data.agents) {
        const r = agentSchema.safeParse(a);
        if (r.success && !agents.some((x) => x.slug === r.data.slug)) agents.push(r.data);
        else skipped.push(String((a as { slug?: unknown })?.slug ?? '?').slice(0, 64));
    }
    if (skipped.length) console.log(`market: ${skipped.length} agent(s) left out (${skipped.slice(0, 5).join(', ')})`);
    return { ...top.data, agents };
}

/** A body of at most `max` bytes: a larger one is broken off, whatever its header says. */
async function bodyOf(res: Response, max: number): Promise<Buffer> {
    const parts: Uint8Array[] = [];
    let size = 0;
    if (!res.body) return Buffer.alloc(0);
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
        size += part.length;
        if (size > max) throw new MarketError(t('market.tooLarge'));
        parts.push(part);
    }
    return Buffer.concat(parts);
}

/** One request. The key goes to the service only: a redirect is not followed. */
async function ask(way: string, o: { method?: 'GET' | 'POST'; key?: string; body?: unknown; max?: number; timeout?: number } = {}): Promise<Buffer> {
    const base = marketUrl();
    if (!base) throw new MarketError(t('market.off'));
    let res: Response;
    let body: Buffer;
    try {
        res = await fetch(base + way, {
            method: o.method ?? 'GET', redirect: 'error', signal: AbortSignal.timeout(o.timeout ?? TIMEOUT_MS),
            headers: { ...(o.key ? { authorization: `Bearer ${o.key}` } : {}), ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}) },
            ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
        });
        body = await bodyOf(res, res.ok ? o.max ?? MAX_JSON_BYTES : MAX_JSON_BYTES);
    } catch (e) {
        if (e instanceof MarketError) throw e;
        throw new MarketError(t('market.unreachable'));
    }
    if (res.ok) return body;
    let said = '';
    try {
        const j = JSON.parse(body.toString('utf8')) as { error?: unknown };
        if (typeof j.error === 'string') said = j.error.slice(0, 300);
    } catch { /* no JSON: a proxy's page */ }
    // without the service's own words it was not the service that answered
    throw said ? new MarketError(said, res.status) : new MarketError(t('market.unreachable'));
}

async function askJson(way: string, o: Parameters<typeof ask>[1] = {}): Promise<unknown> {
    const body = await ask(way, o);
    try {
        return JSON.parse(body.toString('utf8'));
    } catch {
        throw new MarketError(t('market.badAnswer'));
    }
}

// ------------------------------------------------------------------ The account's key and last answer

interface Stored {
    /** The service the key belongs to: another MARKET_URL gets another key. */
    url?: string;
    key?: string;
    /** The last clear answer about access: when, and the agents open to the account. */
    checkedAt?: string;
    granted?: string[];
}

function stored(): Stored {
    const s = readJson<Stored>(FILE, {});
    return s.url === marketUrl() ? s : {};
}
const keep = (s: Stored) => writeJson(FILE, { ...s, url: marketUrl() });

export const hasMarketKey = (): boolean => !!stored().key;

const making = new Map<string, Promise<string>>();

/** The account's key, made at the service the first time; two steps at once share the one being made. */
function ownKey(): Promise<string> {
    const have = stored().key;
    if (have) return Promise.resolve(have);
    const account = currentAccount();
    const running = making.get(account);
    if (running) return running;
    const p = (async () => {
        const r = z.object({ key: z.string().regex(/^ofm_[0-9a-f]{48}$/) }).safeParse(await askJson('/keys', { method: 'POST', body: {} }));
        if (!r.success) throw new MarketError(t('market.badAnswer'));
        keep({ key: r.data.key });
        return r.data.key;
    })().finally(() => making.delete(account));
    making.set(account, p);
    return p;
}

// ------------------------------------------------------------------ The catalog

const cache = new Map<string, { at: number; catalog: Catalog }>();
const cacheKey = () => `${currentAccount()} ${marketUrl()}`;

/** The catalog as this account sees it, from the cache of an hour unless `refresh`; with a key its access is noted. */
export async function loadMarket(refresh = false, now = Date.now()): Promise<Catalog> {
    const c = cache.get(cacheKey());
    if (!refresh && c && now - c.at < CACHE_MS) return c.catalog;
    const { key } = stored();
    const catalog = parseMarket(await askJson(key ? '/access' : '/catalog.json', { key }));
    if (key && stored().key === key) keep({ ...stored(), checkedAt: new Date(now).toISOString(), granted: catalog.agents.filter((a) => a.access?.granted).map((a) => a.slug) });
    cache.set(cacheKey(), { at: now, catalog });
    return catalog;
}

/** Pictures by checksum: they never change at the service. */
const pictures = new Map<string, string>();

async function picture(hash: string | null): Promise<string> {
    if (!hash) return '';
    const have = pictures.get(hash);
    if (have !== undefined) return have;
    try {
        const b = await ask(`/avatars/${hash}`, { max: MAX_AVATAR_BYTES });
        const type = b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG' ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpeg'
            : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : '';
        if (!type || sha256(b) !== hash) return '';
        const url = `data:image/${type};base64,${b.toString('base64')}`;
        pictures.set(hash, url);
        return url;
    } catch {
        return '';
    }
}

/** What the app shows; never the key. */
export async function marketView(refresh = false): Promise<MarketView> {
    const c = await loadMarket(refresh);
    const agents: MarketAgent[] = await Promise.all(c.agents.map(async ({ avatar, sha256: _s, size: _z, access, ...a }) => ({
        ...a, avatar: await picture(avatar),
        access: access?.granted
            ? { granted: true, ...(access.source ? { source: access.source } : {}), ...(access.group ? { group: access.group } : {}), ...(access.until ? { until: access.until } : {}), ...(access.ending ? { ending: true as const } : {}) }
            : { granted: false },
    })));
    const base = marketUrl();
    return {
        state: c.state, can: c.can, groups: c.groups, agents, ...(base.startsWith('https://') ? { web: base } : {}), ...(hasMarketKey() ? { member: true as const } : {}),
        ...(tooOld(c.minOpenFolk) ? { needsVersion: c.minOpenFolk } : {}),
    };
}

function tooOld(min: string): boolean {
    const [a, b] = [semver(BACKEND_VERSION ?? ''), semver(min)];
    if (!a || !b) return false;
    return a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] < b[1] : a[2] < b[2];
}

/** The service speaks German; what it refuses often is said in the user's language. */
const inOwnWords = (texts: Record<number, Parameters<typeof t>[0]>) => (e: unknown): never => {
    throw e instanceof MarketError && texts[e.status] ? new MarketError(t(texts[e.status]), e.status) : e;
};

/** Opens what the code's group may use; the group's name. */
export async function redeemCode(code: string): Promise<string> {
    const said = await askJson('/codes/redeem', { method: 'POST', key: await ownKey(), body: { code: code.trim() } })
        .catch(inOwnWords({ 404: 'market.codeUnknown', 409: 'market.codeTaken', 410: 'market.codeEnded', 429: 'market.tooMany' }));
    const r = z.object({ group: line(100) }).safeParse(said);
    cache.delete(cacheKey());
    if (!r.success) throw new MarketError(t('market.badAnswer'));
    return r.data.group;
}

/** The address of the checkout for an agent, https only. */
export async function checkoutUrl(agent: string, locale: 'de' | 'en'): Promise<string> {
    const said = await askJson('/checkout', { method: 'POST', key: await ownKey(), body: { agent, locale } })
        .catch(inOwnWords({ 403: 'market.notForSale', 409: 'market.hasAccess', 429: 'market.tooMany' }));
    const r = z.object({ url: z.string().max(4000).regex(/^https:\/\/[^\s@]+$/) }).safeParse(said);
    if (!r.success) throw new MarketError(t('market.badAnswer'));
    return r.data.url;
}

// ------------------------------------------------------------------ The archive

const sha256 = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');
const refuse = (why: string): never => { throw new PackageError(t('market.badArchive', { why })); };

/** A path of the archive as its parts, refused when it could end anywhere but in the package's folder. */
function safeParts(name: string): string[] {
    const parts = name.replace(/^(\.\/)+/, '').replace(/\/+$/, '').split('/');
    if (parts.length === 1 && (parts[0] === '' || parts[0] === '.')) return [];
    // no control characters, nothing Windows reads as a drive, a stream, a device or another name (trailing dot or space)
    const bad = (p: string) => !p || p === '.' || p === '..' || /[\\:*?"<>|\p{Cc}]/u.test(p) || /[. ]$/.test(p) || /^\.git$/i.test(p) || /^git~\d+$/i.test(p)
        || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p);
    if (parts.length > 20 || name.length > 300 || parts.some(bad)) refuse(`path ${JSON.stringify(name.slice(0, 80))}`);
    return parts;
}

/**
 * The files of a .tar.gz, read in memory before anything is written: plain files and folders only, no link, no device,
 * no path leading out, none twice. Long names come as PAX records or GNU's "L" entry.
 */
export function readArchive(gz: Buffer): Map<string, Buffer> {
    let tar: Buffer;
    try {
        tar = zlib.gunzipSync(gz, { maxOutputLength: MAX_UNPACKED_BYTES });
    } catch {
        return refuse('gzip');
    }
    const files = new Map<string, Buffer>();
    /** Lower case, as Windows and macOS compare them: two such files would be one there. */
    const seen = new Set<string>();
    let long = '';
    let ended = false;
    for (let at = 0; at + 512 <= tar.length;) {
        const h = tar.subarray(at, at + 512);
        if (h.every((b) => b === 0)) {
            ended = true;
            break;
        }
        const field = (from: number, len: number) => h.toString('utf8', from, from + len).replace(/\0[\s\S]*$/, '');
        const octal = (from: number, len: number) => (/^[0-7]+$/.test(field(from, len).trim()) ? parseInt(field(from, len).trim(), 8) : NaN);
        let sum = 0;
        for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
        const size = octal(124, 12);
        if (octal(148, 8) !== sum || !Number.isSafeInteger(size)) refuse('header');
        const start = at + 512;
        if (start + size > tar.length) refuse('cut off');
        const data = tar.subarray(start, start + size);
        at = start + Math.ceil(size / 512) * 512;
        const type = String.fromCharCode(h[156]);
        if (type === 'g') continue;
        if (type === 'L') {
            long = data.toString('utf8').replace(/\0[\s\S]*$/, '');
            continue;
        }
        if (type === 'x') {
            const p = paxPath(data);
            if (p) long = p;
            continue;
        }
        if (type !== '0' && type !== '\0' && type !== '5') refuse(`entry type ${JSON.stringify(type)}`);
        const prefix = field(257, 5) === 'ustar' ? field(345, 155) : '';
        const parts = safeParts(long || (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100)));
        long = '';
        if (type === '5' || !parts.length) continue;
        const name = parts.join('/');
        if (seen.has(name.toLowerCase())) refuse(`${name} twice`);
        seen.add(name.toLowerCase());
        files.set(name, Buffer.from(data));
        if (files.size > MAX_FILES) refuse('too many files');
    }
    if (!ended || !files.size) refuse('cut off');
    return files;
}

/** The path of a PAX header: records "<length> <key>=<value>\n", the length in bytes. */
function paxPath(data: Buffer): string {
    let out = '';
    for (let at = 0; at < data.length;) {
        const space = data.indexOf(0x20, at);
        const len = space < 0 ? NaN : Number(data.toString('latin1', at, space));
        if (!Number.isInteger(len) || len <= space - at || at + len > data.length) return refuse('header');
        const record = data.toString('utf8', space + 1, at + len - 1);
        if (record.startsWith('path=')) out = record.slice(5);
        // a size of its own would shift where the next entry is read
        if (record.startsWith('size=')) refuse('header');
        at += len;
    }
    return out;
}

/** Fetches an agent's current version into a staging folder, for the preview and package_install. */
export async function stageMarketAgent(slug: string): Promise<StagedPackage> {
    const c = await loadMarket(true);
    if (tooOld(c.minOpenFolk)) throw new MarketError(t('market.needsVersion', { version: c.minOpenFolk }));
    const a = c.agents.find((x) => x.slug === slug);
    const { key } = stored();
    if (!key || !a?.access?.granted) throw new MarketError(t('market.noAccess'), 403);
    const gz = await ask(`/agents/${a.slug}/${a.version}.tar.gz`, { key, max: a.size, timeout: DOWNLOAD_TIMEOUT_MS });
    if (sha256(gz) !== a.sha256) throw new PackageError(t('market.badChecksum'));
    const files = readArchive(gz);
    const staged = await stageFiles(MARKET_SOURCE + a.slug, async (folder) => {
        for (const [name, data] of files) {
            const file = path.join(folder, ...name.split('/'));
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, data, { flag: 'wx' });
        }
    });
    if (staged.manifest.id !== a.id) {
        dropStaging(staged.stagingId);
        throw new PackageError(t('market.badArchive', { why: staged.manifest.id }));
    }
    return { ...staged, ref: a.version };
}

export const fromMarket = (bot: Pick<Bot, 'package'>): boolean => !!bot.package?.source.startsWith(MARKET_SOURCE);
const slugOf = (bot: Pick<Bot, 'package'>) => bot.package!.source.slice(MARKET_SOURCE.length);

/** A version newer than the bot's, as the catalog of the last hour names it, or null. */
export async function marketUpdate(bot: Bot): Promise<string | null> {
    if (!bot.package || !hasMarketKey()) return null;
    const a = (await loadMarket()).agents.find((x) => x.slug === slugOf(bot));
    const [now, next] = [semver(bot.package.ref), semver(a?.version ?? '')];
    if (!a?.access?.granted || !now || !next) return null;
    const i = [0, 1, 2].find((n) => next[n] !== now[n]);
    return i !== undefined && next[i] > now[i] ? a.version : null;
}

/**
 * Puts the newer version into the bot's repository as a commit on top of the installed one, under a tag of its number:
 * from there planUpdate and applyUpdate take it like a version of any package, and the folder itself is not touched.
 */
export async function fetchMarketVersion(bot: Bot, version: string): Promise<string> {
    // fetched for the question already: what the user agreed to is what is taken over
    const parent = await quietGit(bot.folder, ['rev-parse', '--verify', '--quiet', `refs/tags/${version}^`]).catch(() => '');
    if (parent.trim() === bot.package!.commit) return version;
    const staged = await stageMarketAgent(slugOf(bot));
    try {
        const ref = `refs/tags/${staged.ref}`;
        await quietGit(bot.folder, ['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', staged.folder, '+HEAD:refs/openfolk/market']);
        const who = ['-c', 'user.name=OpenFolk', '-c', 'user.email=openfolk@localhost'];
        const commit = (await quietGit(bot.folder, ['commit-tree', '--no-gpg-sign', '-p', bot.package!.commit, '-m', `${bot.package!.id} ${staged.ref}`, 'refs/openfolk/market^{tree}'], who)).trim();
        await quietGit(bot.folder, ['update-ref', ref, commit]);
        await quietGit(bot.folder, ['update-ref', '-d', 'refs/openfolk/market']);
        return staged.ref;
    } finally {
        dropStaging(staged.stagingId);
    }
}

// ------------------------------------------------------------------ Access that ends

/**
 * The bots whose pause changes, by the last clear answer: paused without access or when that answer is older than
 * GRACE_MS, going on with it. Only bots this machine installed: another machine of the account has a key of its own.
 */
export function pauseChanges(bots: Bot[], now = Date.now()): { bot: Bot; paused: 'ended' | 'unchecked' | undefined }[] {
    const s = stored();
    // no answer of this service yet, or none any more (another MARKET_URL, off): nothing is known, nothing changes
    if (!s.key || !s.checkedAt || !s.granted) return [];
    const stale = now - Date.parse(s.checkedAt) > GRACE_MS;
    return bots.filter((b) => fromMarket(b) && b.package!.market?.machine === config.machine).flatMap((bot) => {
        const paused = !s.granted!.includes(slugOf(bot)) ? 'ended' as const : stale ? 'unchecked' as const : undefined;
        return paused === bot.package!.market!.paused ? [] : [{ bot, paused }];
    });
}

/** Asks the service about access, for the regular check; a service that cannot be reached leaves the last answer. */
export async function checkAccess(): Promise<void> {
    if (!hasMarketKey()) return;
    await loadMarket(true).catch((e: Error) => console.log(`market: access not checked: ${e.message}`));
}

/** Forget what is cached (tests). */
export function resetMarketCache(): void {
    cache.clear();
    pictures.clear();
}
