// The curated catalog of agent packages: one JSON file (schema 1, Apache-2.0 like the package format), by default the
// official one on openfolk.app (decision of the user, 2026-12-01: on by default, off in the settings, `catalog`),
// another with CATALOG_URL, none with CATALOG_URL=off. Fetched by the backend (the relay stays out of it), kept for an
// hour. Every entry names a package by its address
// and the tag and commit someone checked; installing from the catalog takes exactly that commit (package_preview with
// catalogId, checked in stagePackage), so a moved tag or a changed repository is refused instead of installed.
// A package by a free address stays possible and is shown as not checked.

import { z } from 'zod';
import { loadSettings } from './settings.ts';
import { OTHER_ENGINES, type CatalogEntry } from '../../shared/protocol.ts';

export const CATALOG_SCHEMA = 1;
/** The official catalog: only agents of OpenFolk itself, each checked at its commit. */
export const OFFICIAL_CATALOG = 'https://openfolk.app/catalog.json';
const CACHE_MS = 60 * 60_000;
const FETCH_TIMEOUT_MS = 15_000;
/** A catalog is a short list of texts: anything bigger is no catalog. */
const MAX_BYTES = 1_000_000;
const MAX_ENTRIES = 500;

const https = z.string().max(1000).regex(/^https:\/\/[^\s@]+$/);
const text = (max: number) => z.string().trim().min(1).max(max);

const entrySchema = z.object({
    id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}\/[a-z0-9][a-z0-9._-]{0,63}$/),
    url: https,
    ref: z.string().max(100).regex(/^[\w.+-]+$/),
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    name: text(60),
    area: text(60).optional(),
    role: text(200),
    summary: text(600),
    category: text(40).optional(),
    publisher: z.object({ name: text(100), url: https.optional() }),
    license: text(60),
    engines: z.array(z.enum(['claude', ...OTHER_ENGINES])).min(1).max(10),
});

const catalogSchema = z.object({
    schema: z.literal(CATALOG_SCHEMA),
    name: text(100).optional(),
    agents: z.array(z.unknown()).max(MAX_ENTRIES),
});

export class CatalogError extends Error {}

/**
 * The address of this machine's catalog, '' = none: switched off in the account's settings or with CATALOG_URL=off,
 * the official one without CATALOG_URL. Only https (an http address of the machine itself for tests).
 */
export function catalogUrl(env: NodeJS.ProcessEnv = process.env, on: boolean = loadSettings().catalog !== false): string {
    const v = (env.CATALOG_URL ?? '').trim();
    if (!on || v === 'off') return '';
    if (!v) return OFFICIAL_CATALOG;
    return /^https:\/\/\S+$/.test(v) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(v) ? v : '';
}

/**
 * The entries of a catalog file. An entry that does not fit the schema is left out (one bad entry must not hide the
 * others) and named in `skipped`; the same id twice keeps the first.
 */
export function parseCatalog(raw: string): { name?: string; entries: CatalogEntry[]; skipped: string[] } {
    let json: unknown;
    try {
        json = JSON.parse(raw);
    } catch {
        throw new CatalogError('the catalog is no JSON');
    }
    const top = catalogSchema.safeParse(json);
    if (!top.success) throw new CatalogError(`the catalog does not fit schema ${CATALOG_SCHEMA}: ${top.error.issues.map((i) => `${i.path.join('.') || '(top)'} ${i.message}`).slice(0, 3).join('; ')}`);
    const entries: CatalogEntry[] = [];
    const skipped: string[] = [];
    const seen = new Set<string>();
    top.data.agents.forEach((a, i) => {
        const r = entrySchema.safeParse(a);
        const id = r.success ? r.data.id : String((a as { id?: unknown })?.id ?? `#${i + 1}`);
        if (!r.success || seen.has(r.data.id)) {
            skipped.push(id);
            return;
        }
        seen.add(r.data.id);
        entries.push(r.data);
    });
    return { ...(top.data.name ? { name: top.data.name } : {}), entries, skipped };
}

let cache: { url: string; at: number; entries: CatalogEntry[] } | null = null;

/** The catalog of CATALOG_URL, from the cache of an hour unless `refresh`. Throws a CatalogError when it cannot be had. */
export async function loadCatalog(refresh = false, now = Date.now()): Promise<{ source: string; entries: CatalogEntry[] }> {
    const url = catalogUrl();
    if (!url) throw new CatalogError('the catalog is switched off (Settings, or CATALOG_URL=off)');
    if (!refresh && cache && cache.url === url && now - cache.at < CACHE_MS) return { source: url, entries: cache.entries };
    let res: Response;
    try {
        res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: 'application/json' }, redirect: 'follow' });
    } catch (e) {
        throw new CatalogError(`the catalog cannot be reached: ${(e as Error).message}`);
    }
    if (!res.ok) throw new CatalogError(`the catalog answered ${res.status}`);
    const body = await res.text();
    if (body.length > MAX_BYTES) throw new CatalogError('the catalog is too large');
    const { entries, skipped } = parseCatalog(body);
    if (skipped.length) console.log(`catalog: ${skipped.length} entr${skipped.length === 1 ? 'y' : 'ies'} left out (${skipped.slice(0, 5).join(', ')})`);
    cache = { url, at: now, entries };
    return { source: url, entries };
}

/** The entry of the catalog with this id (from the cache, fetched if needed); a CatalogError if there is none. */
export async function catalogEntry(id: string): Promise<{ source: string; entry: CatalogEntry }> {
    const { source, entries } = await loadCatalog();
    const entry = entries.find((e) => e.id === id);
    if (!entry) throw new CatalogError(`no agent ${id} in the catalog`);
    return { source, entry };
}

/** Forget the cached catalog (tests). */
export function resetCatalogCache(): void {
    cache = null;
}
