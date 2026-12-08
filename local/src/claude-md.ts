// Claude Code reads CLAUDE.md but not AGENTS.md, which Codex and most other engines read and OpenFolk's knowledge
// points to. So before a Claude session starts, a folder with an AGENTS.md and no CLAUDE.md gets a CLAUDE.md that only
// imports it (wish of the user, 2026-12-07). A CLAUDE.md of the folder's own is never touched; the bridge goes again
// when its AGENTS.md is gone.
import fs from 'node:fs';
import path from 'node:path';

const BRIDGE = '@AGENTS.md';

export function ensureClaudeBridge(folder: string): void {
    const agents = path.join(folder, 'AGENTS.md');
    const claude = path.join(folder, 'CLAUDE.md');
    try {
        const own = fs.existsSync(claude) ? fs.readFileSync(claude, 'utf8') : null;
        if (fs.existsSync(agents)) {
            if (own === null && !fs.existsSync(path.join(folder, '.claude', 'CLAUDE.md'))) fs.writeFileSync(claude, `${BRIDGE}\n`);
        } else if (own !== null && own.trim() === BRIDGE) {
            fs.rmSync(claude);
        }
    } catch (e) {
        console.log(`claude-md: bridge in ${folder} not set: ${(e as Error).message}`);
    }
}
