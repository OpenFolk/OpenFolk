// Check of the routine "keep the Claude SDK, Codex and OpenCode current" (a routine's check, local/src/routine-check.ts):
// compares the installed versions with npm's latest and OpenCode's free models with OPENCODE_RANK in webapp/js/menus.js,
// without any model. Exit 1 = nothing to do; exit 0 = something new, the report on stdout goes into the routine's prompt.
// Model differences are reported once: the last report is kept in node_modules/.cache, so an unchanged difference does
// not start the routine every day until the ranking follows. Exit 2 = the check itself failed.
//
// Run from the repo root: node scripts/agent-updates-check.mjs

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const PACKAGES = ['@anthropic-ai/claude-agent-sdk', '@openai/codex', 'opencode-ai'];
const STATE = path.join(root, 'node_modules', '.cache', 'openfolk-agent-updates.json');

function installed(name) {
    try {
        return JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
    } catch {
        return null;
    }
}

function latest(name) {
    // npm is a .cmd on Windows: through the shell
    return execFileSync('npm', ['view', name, 'version'], { encoding: 'utf8', shell: true, timeout: 60_000 }).trim();
}

/** The free OpenCode models (opencode/…) the installed binary offers; null when there is none on this machine. */
function openCodeModels() {
    const dir = fs.readdirSync(path.join(root, 'node_modules')).filter((d) => /^opencode-(windows|linux|darwin)-/.test(d))
        .map((d) => path.join(root, 'node_modules', d, 'bin'))
        .find((d) => fs.existsSync(d));
    if (!dir) return null;
    const bin = fs.readdirSync(dir).find((f) => /^opencode(\.exe)?$/.test(f));
    if (!bin) return null;
    const out = execFileSync(path.join(dir, bin), ['models'], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
    return out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('opencode/'));
}

/** The families of OPENCODE_RANK as regular expressions. */
function rank() {
    const src = fs.readFileSync(path.join(root, 'webapp', 'js', 'menus.js'), 'utf8');
    const m = /const OPENCODE_RANK = \[(.*?)\];/s.exec(src);
    if (!m) throw new Error('OPENCODE_RANK not found in webapp/js/menus.js');
    return [...m[1].matchAll(/\/((?:\\\/|[^/])+)\//g)].map((x) => ({ source: x[1], re: new RegExp(x[1]) }));
}

try {
    const lines = [];
    for (const name of PACKAGES) {
        const have = installed(name);
        const want = latest(name);
        if (have !== want) lines.push(`Update: ${name} ${have ?? 'not installed'} -> ${want}`);
    }
    const models = openCodeModels();
    let fingerprint = '';
    if (models) {
        const families = rank();
        const unranked = models.filter((m) => !families.some((f) => f.re.test(m)));
        const gone = families.filter((f) => !models.some((m) => f.re.test(m))).map((f) => `/${f.source}/`);
        fingerprint = JSON.stringify({ unranked, gone });
        let last = '';
        try { last = JSON.parse(fs.readFileSync(STATE, 'utf8')).models ?? ''; } catch { /* first run */ }
        if ((unranked.length || gone.length) && fingerprint !== last) {
            if (unranked.length) lines.push(`OpenCode: models no family of OPENCODE_RANK matches: ${unranked.join(', ')}`);
            if (gone.length) lines.push(`OpenCode: families of OPENCODE_RANK no longer offered: ${gone.join(', ')}`);
        }
    }
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    fs.writeFileSync(STATE, JSON.stringify({ models: fingerprint, at: new Date().toISOString() }));
    if (!lines.length) {
        console.log('All three packages current, OpenCode models unchanged.');
        process.exit(1);
    }
    console.log(lines.join('\n'));
    process.exit(0);
} catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(2);
}
