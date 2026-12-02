// Checks an agent package for the catalog and prints its entry for catalog.json:
//   node scripts/catalog-entry.mjs <repository address> <tag> [category]
// Clones the repository into a temporary folder (no hooks, nothing of it runs), checks out the tag, validates the
// manifest with OpenFolk's own parser, and refuses what the catalog must not carry: files that would act on their own
// (hooks, .mcp.json, other engines' configuration), npm install scripts. The entry names the tag's commit, so the
// app installs exactly what was checked. Reading the instructions, knowledge and skills stays a person's job: the
// checklist is in docs/internals/agent-packages.md ("The catalog").
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const { parseManifest, MANIFEST_FILE } = await import(pathToFileURL(path.join(root, 'local/src/agent-package.ts')).href);
const { ACTIVE_CONFIG } = await import(pathToFileURL(path.join(root, 'local/src/package-source.ts')).href);

const [url, tag, category] = process.argv.slice(2);
if (!url || !tag) {
    console.error('Usage: node scripts/catalog-entry.mjs <repository address> <tag> [category]');
    process.exit(2);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-catalog-entry-'));
const git = (cwd, ...args) => execFileSync('git', ['-c', 'core.hooksPath=' + path.join(tmp, 'no-hooks'), '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const problems = [];
try {
    git(tmp, 'clone', '-q', '--no-checkout', '--template=', '--', url, 'pkg');
    const dir = path.join(tmp, 'pkg');
    git(dir, 'checkout', '-q', `refs/tags/${tag}`);
    const commit = git(dir, 'rev-parse', 'HEAD');
    const file = path.join(dir, MANIFEST_FILE);
    if (!fs.existsSync(file)) throw new Error(`no ${MANIFEST_FILE} at ${tag}`);
    const r = parseManifest(fs.readFileSync(file, 'utf8'));
    if (!r.ok) throw new Error(`the manifest is not valid:\n  ${r.errors.join('\n  ')}`);
    const m = r.manifest;
    for (const p of ACTIVE_CONFIG) if (fs.existsSync(path.join(dir, p))) problems.push(`${p} would act on its own`);
    const pkgJson = path.join(dir, 'package.json');
    if (fs.existsSync(pkgJson)) {
        const scripts = JSON.parse(fs.readFileSync(pkgJson, 'utf8')).scripts ?? {};
        for (const s of ['preinstall', 'install', 'postinstall', 'prepare']) if (scripts[s]) problems.push(`package.json runs "${s}" on npm install`);
    }
    for (const s of m.skills) if (!fs.existsSync(path.join(dir, '.claude', 'skills', s, 'SKILL.md'))) problems.push(`skill ${s} has no SKILL.md`);
    if (!url.startsWith('https://')) problems.push('the address is no https address: fine for a test, not for the catalog');
    if (problems.length) {
        console.error(`Not for the catalog:\n  ${problems.join('\n  ')}`);
        process.exitCode = 1;
    }
    const entry = {
        id: m.id, url, ref: tag, commit, name: m.name, ...(m.area ? { area: m.area } : {}), role: m.role,
        summary: m.role, ...(category ? { category } : {}), publisher: m.publisher, license: m.license,
        engines: [...new Set([m.engines.recommended, ...m.engines.supported])],
    };
    console.log(JSON.stringify(entry, null, 2));
    console.error('Write a summary of your own for "summary", then read AGENTS.md, the knowledge and the skills (docs/internals/agent-packages.md).');
} catch (e) {
    console.error(e.message.replace(/\/\/[^@/\s]*@/g, '//…@'));
    process.exitCode = 1;
} finally {
    fs.rmSync(tmp, { recursive: true, force: true });
}
