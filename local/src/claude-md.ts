// Claude Code reads CLAUDE.md but not AGENTS.md, which Codex and most other engines read and OpenFolk's knowledge
// points to. So a folder with an AGENTS.md gets a CLAUDE.md that imports it (wish of the user, 2026-12-07), before a
// Claude session starts. Since 2026-12-10 (wish of the user) the knowledge calls it too when it writes its pointer into
// AGENTS.md, and then (withOwn) a CLAUDE.md of the folder's own gets the import as well, as a marked block at its end,
// unless it names AGENTS.md already. Without AGENTS.md the bridge goes again: a CLAUDE.md of nothing but the import is
// removed, the marked block taken out of one of its own.
import fs from 'node:fs';
import path from 'node:path';

const BRIDGE = '@AGENTS.md';
const START = '<!-- openfolk:agents -->';
const END = '<!-- /openfolk:agents -->';
const BLOCK = /\r?\n*<!-- openfolk:agents -->[\s\S]*?<!-- \/openfolk:agents -->\r?\n?/;

/** Whether a CLAUDE.md leads to AGENTS.md already: an import or any mention of it. */
const namesAgents = (text: string) => /AGENTS\.md/.test(text);

export function ensureClaudeBridge(folder: string, withOwn = false): void {
    const agents = path.join(folder, 'AGENTS.md');
    const root = path.join(folder, 'CLAUDE.md');
    const inner = path.join(folder, '.claude', 'CLAUDE.md');
    // the CLAUDE.md of the folder: at its root, else the one in .claude (which imports with a path one up)
    const claude = fs.existsSync(root) || !fs.existsSync(inner) ? root : inner;
    const target = claude === inner ? '@../AGENTS.md' : BRIDGE;
    try {
        const own = fs.existsSync(claude) ? fs.readFileSync(claude, 'utf8') : null;
        if (fs.existsSync(agents)) {
            if (own === null) fs.writeFileSync(claude, `${BRIDGE}\n`);
            else if (withOwn && !namesAgents(own)) {
                const eol = own.includes('\r\n') ? '\r\n' : '\n';
                fs.writeFileSync(claude, `${own.replace(/\s+$/, '')}${eol}${eol}${[START, target, END].join(eol)}${eol}`);
            }
        } else if (own !== null) {
            if (own.trim() === BRIDGE) fs.rmSync(claude);
            else if (BLOCK.test(own)) {
                const rest = own.replace(BLOCK, '\n').replace(/\s+$/, '');
                if (rest.trim()) fs.writeFileSync(claude, `${rest}${own.includes('\r\n') ? '\r\n' : '\n'}`);
                else fs.rmSync(claude);
            }
        }
    } catch (e) {
        console.log(`claude-md: bridge in ${folder} not set: ${(e as Error).message}`);
    }
}
