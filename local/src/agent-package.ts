// The manifest of an agent package (openfolk-agent.json): what a bot is beyond its folder. A package is a git
// repository holding an ordinary agent folder (AGENTS.md, .claude/skills/<name>/SKILL.md, scripts) plus this file and
// knowledge/*.md; its version is the git tag. The manifest only describes what no open standard covers: profile,
// knowledge, routines, the names of the secrets, declared MCP servers and permissions, the setup text.
// The format is published on its own (repository agent-package, Apache-2.0, src/manifest.ts there is this file), so
// this file does not depend on the rest of the backend: only zod and the engine and knowledge names. A change of the
// schema goes there first.

import { z } from 'zod';
import { KNOWLEDGE_TYPES, OTHER_ENGINES, TONE_MAX } from '../../shared/protocol.ts';

export const MANIFEST_FILE = 'openfolk-agent.json';
export const PACKAGE_SCHEMA = 1;
export const PACKAGE_ENGINES = ['claude', ...OTHER_ENGINES] as const;
/** What a package may propose; `never` (no questions at all) is not offered for code from elsewhere. */
export const PACKAGE_APPROVALS = ['risky', 'write', 'read'] as const;
export type PackageApproval = (typeof PACKAGE_APPROVALS)[number];

/** A path inside the package: relative, forward slashes, no way out of the folder, no dot folders but .claude. */
export function safeRelative(p: string): boolean {
    if (!p || p.length > 300 || p.includes('\\') || p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return false;
    return p.split('/').every((part) => part !== '' && part !== '.' && part !== '..' && !part.includes('\0'));
}

const relPath = z.string().refine(safeRelative, 'a relative path inside the package');
const httpsUrl = z.string().max(500).regex(/^https:\/\/[^\s]+$/, 'an https URL');
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'a-z, 0-9 and hyphens');
/** Environment variable as the vault knows them; the vault itself refuses the engines' names (nameProblem). */
const envName = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/, 'an environment variable name like SERVICE_API_KEY');
const party = z.strictObject({ name: z.string().trim().min(1).max(100), url: httpsUrl.optional() });

const mcpServer = z.union([
    z.strictObject({
        command: z.string().min(1).max(200),
        args: z.array(z.string().max(500)).max(40).optional(),
        env: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/), z.string().max(500)).optional(),
    }),
    z.strictObject({
        type: z.enum(['http', 'sse']),
        url: httpsUrl,
        headers: z.record(z.string().max(100), z.string().max(500)).optional(),
    }),
]);

export const manifestSchema = z.strictObject({
    $schema: z.string().max(300).optional(),
    schema: z.literal(PACKAGE_SCHEMA),
    /** publisher/name, stable over versions: updates and the measurement name the package by it. */
    id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,49}\/[a-z0-9][a-z0-9._-]{0,49}$/, 'publisher/name in lower case'),
    name: z.string().trim().min(1).max(60),
    area: z.string().max(60).optional(),
    role: z.string().max(200).default(''),
    /** OpenFolk's working instructions; what the job needs belongs into AGENTS.md and skills. */
    tone: z.string().max(TONE_MAX).default(''),
    /** Picture of the bot, a PNG/JPEG/WebP in the package (at most 300 KB). */
    avatar: relPath.optional(),
    /** Page of the agent (the brand's own page for a partner agent). */
    homepage: httpsUrl.optional(),
    /** Who publishes it and answers for it, under whose name it appears (a partner for a partner agent). */
    publisher: party,
    /** Who built it, if not the publisher. */
    author: party.optional(),
    /** SPDX identifier, or LicenseRef-… for terms of one's own. */
    license: z.string().regex(/^[A-Za-z0-9.+-]{1,100}$/, 'an SPDX identifier'),
    engines: z.strictObject({
        recommended: z.enum(PACKAGE_ENGINES).default('claude'),
        supported: z.array(z.enum(PACKAGE_ENGINES)).min(1).max(PACKAGE_ENGINES.length).default(['claude']),
        model: z.string().max(100).optional(),
    }).default({ recommended: 'claude', supported: ['claude'] }),
    approval: z.enum(PACKAGE_APPROVALS).default('risky'),
    knowledge: z.array(z.strictObject({
        name: slug,
        description: z.string().trim().min(1).max(200),
        type: z.enum(KNOWLEDGE_TYPES).default('note'),
        file: relPath,
    })).max(50).default([]),
    /** Always installed paused: the user switches each one on. */
    routines: z.array(z.strictObject({
        name: z.string().trim().min(1).max(60),
        cron: z.string().regex(/^\S+(\s+\S+){4}$/, 'cron with 5 fields'),
        prompt: z.string().trim().min(1).max(20000),
        model: z.string().max(100).optional(),
    })).max(20).default([]),
    /** Names only; the values are asked for at installation and go into the vault, for this bot alone. */
    secrets: z.array(z.strictObject({
        name: envName,
        title: z.string().max(80).optional(),
        label: z.string().max(40).optional(),
        url: httpsUrl.optional(),
        help: z.string().max(500).optional(),
        required: z.boolean().default(true),
        secret: z.boolean().default(true),
    })).max(30).default([]),
    /** Folders under .claude/skills/ with a SKILL.md (Agent Skills). */
    skills: z.array(slug).max(50).default([]),
    /** As in .mcp.json; ${NAME} in env, args or headers stands for a secret. Written only after the user confirmed each. */
    mcp: z.record(slug, mcpServer).default({}),
    /** Declared, shown before the installation; not enforced (no sandbox in stage 1). */
    permissions: z.strictObject({
        network: z.array(z.string().max(200)).max(50).optional(),
        shell: z.boolean().optional(),
        writesOutsideFolder: z.boolean().optional(),
    }).default({}),
    /** What the setup chat asks the user after the installation. */
    setup: z.string().max(4000).optional(),
    minOpenFolk: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
});

export type Manifest = z.infer<typeof manifestSchema>;
export type ManifestMcpServer = Manifest['mcp'][string];

export type ManifestResult = { ok: true; manifest: Manifest } | { ok: false; errors: string[] };

/** Reads and checks a manifest; the errors name the field (`routines.0.cron: cron with 5 fields`). */
export function parseManifest(text: string): ManifestResult {
    let raw: unknown;
    try {
        raw = JSON.parse(text.replace(/^﻿/, ''));
    } catch (e) {
        return { ok: false, errors: [`${MANIFEST_FILE}: not JSON (${(e as Error).message})`] };
    }
    const r = manifestSchema.safeParse(raw);
    if (!r.success) return { ok: false, errors: r.error.issues.slice(0, 20).map((i) => `${i.path.join('.') || MANIFEST_FILE}: ${i.message}`) };
    const m = r.data;
    const errors: string[] = [];
    if (!m.engines.supported.includes(m.engines.recommended)) errors.push('engines.recommended: not among engines.supported');
    const names = (list: string[], field: string) => {
        const seen = new Set<string>();
        for (const n of list) if (seen.has(n)) errors.push(`${field}: "${n}" twice`); else seen.add(n);
    };
    names(m.knowledge.map((k) => k.name), 'knowledge');
    names(m.routines.map((r) => r.name), 'routines');
    names(m.secrets.map((s) => s.name), 'secrets');
    names(m.skills, 'skills');
    const known = new Set(m.secrets.map((s) => s.name));
    for (const [name, s] of Object.entries(m.mcp)) {
        for (const ref of placeholders(s)) if (!known.has(ref)) errors.push(`mcp.${name}: \${${ref}} is not among secrets`);
    }
    return errors.length ? { ok: false, errors } : { ok: true, manifest: m };
}

/** The ${NAME} placeholders an MCP server uses. */
export function placeholders(s: ManifestMcpServer): string[] {
    const values = 'command' in s ? [s.command, ...(s.args ?? []), ...Object.values(s.env ?? {})] : [s.url, ...Object.values(s.headers ?? {})];
    return [...new Set(values.flatMap((v) => [...v.matchAll(/\$\{([A-Z][A-Z0-9_]*)\}/g)].map((x) => x[1])))];
}

/** The JSON Schema of the manifest, for editors and other tools (written to the format's repository). */
export function manifestJsonSchema(): Record<string, unknown> {
    return z.toJSONSchema(manifestSchema, { io: 'input' }) as Record<string, unknown>;
}

/** v1.2.0 or 1.2.0 → [1, 2, 0]; anything else null. */
export function semver(tag: string): [number, number, number] | null {
    const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag.trim());
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** The highest SemVer tag of a list, or null. */
export function latestTag(tags: string[]): string | null {
    let best: string | null = null;
    let bv = 0;
    for (const t of tags) {
        const v = semver(t);
        const n = v ? v[0] * 1e12 + v[1] * 1e6 + v[2] : -1;
        if (v && (best === null || n > bv)) {
            best = t;
            bv = n;
        }
    }
    return best;
}
