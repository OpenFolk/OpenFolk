// Writing a bot as an agent package into its own folder: openfolk-agent.json and knowledge/*.md, the picture under
// assets/. The folder's code, AGENTS.md and skills stay as they are; publishing is a commit and a tag the user (or the
// bot, on request) makes. Never a secret value: the vault gives only names, MCP servers get their values back as
// ${NAME} placeholders, and before anything is written every file of the package is searched for the account's
// vault values and for what looks like a key. A fact that looks personal (mail address, phone number, IBAN) goes in
// only when the user picked it.

import fs from 'node:fs';
import path from 'node:path';
import { MANIFEST_FILE, parseManifest, placeholders, type Manifest } from './agent-package.ts';
import { git } from './git.ts';
import { readFacts } from './knowledge.ts';
import { loadRoutines } from './routines.ts';
import { slug } from './store.ts';
import { isOtp } from './otp.ts';
import { fieldsOf, oldSecrets, usableFields, vaultEntries } from './vault.ts';
import { engineOf, type Bot, type KnowledgeFact } from '../../shared/protocol.ts';

const MAX_SCAN_BYTES = 1_000_000;
const MAX_SCAN_FILES = 2000;

/** What looks like a key or a password, after the rules of secret scanners (gitleaks), kept short and specific. */
export const KEY_PATTERNS: [string, RegExp][] = [
    ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
    ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
    ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}\b/],
    ['Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
    ['OpenAI key', /\bsk-(proj-)?[A-Za-z0-9_-]{32,}/],
    ['Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
    ['Stripe key', /\b[rs]k_live_[A-Za-z0-9]{20,}/],
    ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
    ['password in an address', /[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s:/@]{6,}@/i],
];

/** Whether a fact looks personal: a mail address, a phone number, an IBAN. */
export function looksPersonal(text: string): boolean {
    return /[\w.+-]+@[\w-]+\.[\w.-]+/.test(text) || /(\+|00)\d[\d ()/-]{7,}\d/.test(text) || /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}/.test(text);
}

export interface ExportPlan {
    manifest: Manifest;
    /** relative path → content */
    files: Record<string, string | Buffer>;
    facts: { name: string; description: string; personal: boolean }[];
    secrets: string[];
}

/** The vault entries made for this bot (not those for every bot): their fields become the package's secrets. */
function secretsOf(bot: Bot): Manifest['secrets'] {
    return vaultEntries().filter((e) => !e.gate && e.bots !== null && e.bots.includes(bot.id)).flatMap((e) => fieldsOf(e).filter((f) => !isOtp(f.value)).map((f) => ({
        name: f.name, ...(e.title ? { title: e.title } : {}), ...(f.label ? { label: f.label } : {}), ...(e.url?.startsWith('https://') ? { url: e.url } : {}),
        required: true, secret: f.secret,
    })));
}

/** The folder's .mcp.json, with every vault value put back as its ${NAME}. */
function mcpOf(folder: string): Manifest['mcp'] {
    let servers: Record<string, unknown> = {};
    try {
        servers = (JSON.parse(fs.readFileSync(path.join(folder, '.mcp.json'), 'utf8')) as { mcpServers?: Record<string, unknown> }).mcpServers ?? {};
    } catch { /* none */ }
    const values = vaultEntries().flatMap((e) => usableFields(e).filter((f) => f.secret && f.value.length >= 8).map((f) => [f.value, f.name] as const)).sort((a, b) => b[0].length - a[0].length);
    const back = (v: string) => values.reduce((s, [value, name]) => s.split(value).join(`\${${name}}`), v);
    const out: Manifest['mcp'] = {};
    for (const [name, raw] of Object.entries(servers)) {
        const s = raw as { command?: string; args?: string[]; env?: Record<string, string>; type?: string; url?: string; headers?: Record<string, string> };
        const key = slug(name);
        if (!key) continue;
        if (s.command) out[key] = { command: back(s.command), ...(s.args ? { args: s.args.map(back) } : {}), ...(s.env ? { env: Object.fromEntries(Object.entries(s.env).map(([k, v]) => [k, back(v)])) } : {}) };
        else if (s.url?.startsWith('https://') && (s.type === 'http' || s.type === 'sse')) out[key] = { type: s.type, url: back(s.url), ...(s.headers ? { headers: Object.fromEntries(Object.entries(s.headers).map(([k, v]) => [k, back(v)])) } : {}) };
    }
    return out;
}

function skillsIn(folder: string): string[] {
    const dir = path.join(folder, '.claude', 'skills');
    try {
        return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && /^[a-z0-9][a-z0-9-]{0,63}$/.test(e.name) && fs.existsSync(path.join(dir, e.name, 'SKILL.md'))).map((e) => e.name).sort();
    } catch {
        return [];
    }
}

function avatarFile(avatar: string): { file: string; data: Buffer } | null {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(avatar);
    if (!m) return null;
    const data = Buffer.from(m[2], 'base64');
    return data.length <= 300_000 ? { file: `assets/avatar.${m[1] === 'jpeg' ? 'jpg' : m[1]}`, data } : null;
}

const frontMatter = (f: KnowledgeFact) => `---\nname: ${f.name}\ndescription: ${f.description.replace(/\n/g, ' ')}\ntype: ${f.type}\n---\n\n${f.text.trim()}\n`;

/**
 * What the export would write. An openfolk-agent.json in the folder keeps its id, publisher, license and the other
 * fields the bot does not know; profile, knowledge, routines, secrets, MCP servers and skills come from the bot.
 * `facts`: the facts to take; missing = every one that does not look personal.
 */
export function planExport(bot: Bot, facts?: string[]): ExportPlan {
    const folder = bot.folder;
    let old: Partial<Manifest> = {};
    try {
        const r = parseManifest(fs.readFileSync(path.join(folder, MANIFEST_FILE), 'utf8'));
        if (r.ok) old = r.manifest;
    } catch { /* a first export */ }
    const all = readFacts({ scope: 'bot', key: bot.id });
    const listed = all.map((f) => ({ name: f.name, description: f.description, personal: looksPersonal(`${f.description}\n${f.text}`) }));
    const chosen = all.filter((f) => (facts ? facts.includes(f.name) : !listed.find((x) => x.name === f.name)!.personal));
    const engine = engineOf(bot.model);
    const avatar = avatarFile(bot.avatar);
    const files: Record<string, string | Buffer> = {};
    for (const f of chosen) files[`knowledge/${f.name}.md`] = frontMatter(f);
    if (avatar) files[avatar.file] = avatar.data;
    const manifest: Manifest = {
        $schema: old.$schema ?? 'https://openfolk.app/schema/agent-package-1.json',
        schema: 1,
        id: old.id ?? `local/${slug(bot.name) || 'agent'}`,
        name: bot.name, ...(bot.area ? { area: bot.area } : {}), role: bot.role, tone: bot.tone,
        ...(avatar ? { avatar: avatar.file } : {}),
        ...(old.homepage ? { homepage: old.homepage } : {}),
        publisher: old.publisher ?? { name: bot.name },
        ...(old.author ? { author: old.author } : {}),
        license: old.license ?? 'LicenseRef-all-rights-reserved',
        engines: {
            recommended: engine,
            supported: [...new Set([engine, ...(old.engines?.supported ?? [])])],
            ...(engine === 'claude' && bot.model !== 'default' ? { model: bot.model } : engine !== 'claude' && bot.model.includes(':') ? { model: bot.model.slice(engine.length + 1) } : {}),
        },
        approval: bot.approval === 'never' ? 'risky' : bot.approval,
        knowledge: chosen.map((f) => ({ name: f.name, description: f.description.slice(0, 200) || f.name, type: f.type, file: `knowledge/${f.name}.md` })),
        // a routine only a webhook starts has no schedule the package format could carry; its address is the user's
        routines: loadRoutines().filter((r) => r.botId === bot.id && r.cron.trim()).map((r) => ({ name: r.name.slice(0, 60), cron: r.cron, prompt: r.prompt, ...(r.model ? { model: r.model } : {}) })),
        secrets: secretsOf(bot),
        skills: skillsIn(folder),
        mcp: mcpOf(folder),
        permissions: old.permissions ?? {},
        ...(old.setup ? { setup: old.setup } : {}),
        ...(old.minOpenFolk ? { minOpenFolk: old.minOpenFolk } : {}),
    };
    // a server may use an entry for every bot: the package names it too, or the manifest would not be valid
    for (const s of Object.values(manifest.mcp)) for (const name of placeholders(s)) {
        if (!manifest.secrets.some((x) => x.name === name)) manifest.secrets.push({ name, required: true, secret: true });
    }
    files[MANIFEST_FILE] = JSON.stringify(manifest, null, 2) + '\n';
    return { manifest, files, facts: listed, secrets: manifest.secrets.map((s) => s.name) };
}

/** Findings of the secret search, one line each (`file: what`); never the value itself. */
export async function scanPackage(folder: string, files: Record<string, string | Buffer>): Promise<string[]> {
    const values = vaultEntries().flatMap((e) => usableFields(e).filter((f) => f.secret && f.value.length >= 8).map((f) => [f.name, f.value] as const))
        .concat(oldSecrets().filter((f) => f.value.length >= 8).map((f) => [f.name, f.value] as const));
    const tracked = (await git(folder, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).catch(() => '')).split('\0').filter(Boolean).slice(0, MAX_SCAN_FILES);
    const texts = new Map<string, string>();
    for (const rel of tracked) {
        if (rel in files) continue;
        try {
            const st = fs.statSync(path.join(folder, rel));
            if (st.isFile() && st.size <= MAX_SCAN_BYTES) texts.set(rel, fs.readFileSync(path.join(folder, rel), 'latin1'));
        } catch { /* gone */ }
    }
    for (const [rel, c] of Object.entries(files)) texts.set(rel, typeof c === 'string' ? c : c.toString('latin1'));
    const findings: string[] = [];
    for (const [rel, text] of texts) {
        for (const [name, value] of values) if (text.includes(value)) findings.push(`${rel}: value of ${name} from the vault`);
        for (const [what, re] of KEY_PATTERNS) if (re.test(text)) findings.push(`${rel}: looks like a ${what}`);
    }
    return findings;
}

/** Writes the plan into the bot's folder; returns the files written. */
export function writeExport(folder: string, plan: ExportPlan): string[] {
    const written: string[] = [];
    for (const [rel, content] of Object.entries(plan.files)) {
        const abs = path.join(folder, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content);
        written.push(rel);
    }
    return written.sort();
}
