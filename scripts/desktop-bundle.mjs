// Puts what "on this computer" runs into desktop/build/openfolk, which electron-builder ships as resources/openfolk:
// backend, relay, shared protocol and web app as sources (Electron's Node runs the TypeScript itself) and their
// production dependencies. Codex and Copilot stay out (about 600 MB); the app offers Claude Code. npm installs the
// optional dependencies (the Claude Code binary) of the system it runs on, so each app is bundled on its own system.
//   node scripts/desktop-bundle.mjs            reuses the dependencies of the last bundle when nothing changed
//   node scripts/desktop-bundle.mjs --clean    installs them afresh
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
const out = path.join(repo, 'desktop', 'build', 'openfolk');
const skip = (name) => name.endsWith('.test.ts') || name === 'testdata' || name === 'data' || name === 'dist' || name === '__pycache__' || name === '.venv';

const copy = (rel) => fs.cpSync(path.join(repo, rel), path.join(out, rel), { recursive: true, filter: (src) => !skip(path.basename(src)) });
// The workspace manifests and the lockfile, so npm installs exactly the versions the repository pins
const manifests = ['package.json', 'package-lock.json', 'local/package.json', 'relay/package.json'];

// The dependencies of the last bundle stay while the manifests, the lockfile and this script are unchanged (saves the
// npm ci on every local build); --clean or any change installs them afresh. The sources are copied anew every time.
const stampFile = path.join(out, 'node_modules', '.openfolk-bundle');
const stamp = createHash('sha256').update([process.platform, process.arch, process.version, ...[...manifests, 'scripts/desktop-bundle.mjs'].map((f) => fs.readFileSync(path.join(repo, f), 'utf8'))].join('\0')).digest('hex');
const reuse = !process.argv.includes('--clean') && fs.existsSync(stampFile) && fs.readFileSync(stampFile, 'utf8') === stamp;
if (reuse) {
    for (const name of fs.readdirSync(out)) if (name !== 'node_modules') fs.rmSync(path.join(out, name), { recursive: true, force: true });
    console.log('Dependencies unchanged since the last bundle: kept (--clean installs them afresh).');
} else {
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
}
for (const f of manifests) copy(f);
if (!reuse) bundleDependencies();
fs.writeFileSync(stampFile, stamp);

function bundleDependencies() {
    execSync('npm ci -w local -w relay --omit=dev --no-audit --no-fund', { cwd: out, stdio: 'inherit' });
    // npm links the workspaces into node_modules; nothing imports them by name, and a link has no place in an installer.
    // Removed as links: fs.rmSync would follow them on Windows under Node 24.
    for (const name of fs.readdirSync(path.join(out, 'node_modules'))) {
        const p = path.join(out, 'node_modules', name);
        if (!fs.lstatSync(p).isSymbolicLink()) continue;
        try {
            fs.unlinkSync(p);
        } catch {
            fs.rmdirSync(p);
        }
    }
    // Optional engines with CLIs of their own; the Claude Code binary (also an optional dependency) stays
    for (const scope of ['@openai', '@github']) {
        const dir = path.join(out, 'node_modules', scope);
        if (!fs.existsSync(dir)) continue;
        for (const name of fs.readdirSync(dir)) if (/^(codex|copilot)/.test(name)) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
    }
    // On Linux and macOS their commands in .bin are symbolic links, now pointing nowhere
    const bin = path.join(out, 'node_modules', '.bin');
    for (const name of fs.existsSync(bin) ? fs.readdirSync(bin) : []) if (/^(codex|copilot)/.test(name)) fs.rmSync(path.join(bin, name), { force: true });
    // OpenCode comes as one binary of about 180 MB per variant, and npm installs several: the platform package, its
    // baseline (CPUs without AVX2) and on Linux musl builds, plus a copy in opencode-ai/bin made by its postinstall. The
    // backend (opencodeBinary in local/src/acp.ts) takes the first variant present in this order, so only that one stays.
    {
        const nm = path.join(out, 'node_modules');
        const base = `opencode-${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`;
        const used = ['', '-baseline', '-musl', '-baseline-musl'].map((v) => base + v).find((name) => fs.existsSync(path.join(nm, name)));
        for (const name of fs.readdirSync(nm)) if (name.startsWith(`${base}-`) && name !== used) fs.rmSync(path.join(nm, name), { recursive: true, force: true });
        if (used) {
            fs.rmSync(path.join(nm, 'opencode-ai', 'bin'), { recursive: true, force: true });
            for (const name of fs.existsSync(bin) ? fs.readdirSync(bin) : []) if (/^opencode(\.|$)/.test(name)) fs.rmSync(path.join(bin, name), { force: true });
        }
    }
    // npm installs the musl build of the Claude Code binary next to the glibc one; a desktop Linux has glibc
    if (process.platform === 'linux' && process.report.getReport().header.glibcVersionRuntime) {
        for (const name of fs.readdirSync(path.join(out, 'node_modules', '@anthropic-ai'))) if (name.endsWith('-musl')) fs.rmSync(path.join(out, 'node_modules', '@anthropic-ai', name), { recursive: true, force: true });
    }
}

for (const rel of ['local/src', 'local/tools', 'local/tsconfig.json', 'shared', 'relay/src', 'webapp', 'LICENSE']) copy(rel);
// The Windows task that runs a checkout's backend at system start; the app starts its backend itself
fs.rmSync(path.join(out, 'local', 'tools', 'install-task.ps1'), { force: true });

const size = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(dir, e.name)) : fs.lstatSync(path.join(dir, e.name)).size), 0);
console.log(`${path.relative(repo, out)}: ${(size(out) / 1024 / 1024).toFixed(0)} MB`);
