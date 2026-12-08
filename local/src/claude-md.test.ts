// The bridge from CLAUDE.md to AGENTS.md for Claude sessions
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureClaudeBridge } from './claude-md.ts';
import { removeTree } from './remove-tree.ts';

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
    console.log(`${ok ? 'ok' : 'FAILED'} ${name}${ok || detail === undefined ? '' : ` ${JSON.stringify(detail)}`}`);
    if (!ok) failed++;
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-md-'));
const dir = (name: string) => {
    const d = path.join(root, name);
    fs.mkdirSync(d, { recursive: true });
    return d;
};
const read = (d: string, f = 'CLAUDE.md') => (fs.existsSync(path.join(d, f)) ? fs.readFileSync(path.join(d, f), 'utf8') : null);

const empty = dir('empty');
ensureClaudeBridge(empty);
check('fresh folder: nothing written', fs.readdirSync(empty).length === 0);

const agentsOnly = dir('agents-only');
fs.writeFileSync(path.join(agentsOnly, 'AGENTS.md'), '# Rules\n');
ensureClaudeBridge(agentsOnly);
check('only AGENTS.md: CLAUDE.md imports it', read(agentsOnly) === '@AGENTS.md\n', read(agentsOnly));
ensureClaudeBridge(agentsOnly);
check('… a second time changes nothing', read(agentsOnly) === '@AGENTS.md\n');
check('… AGENTS.md as it was', read(agentsOnly, 'AGENTS.md') === '# Rules\n');

const own = dir('own');
fs.writeFileSync(path.join(own, 'AGENTS.md'), '# Rules\n');
fs.writeFileSync(path.join(own, 'CLAUDE.md'), 'Claude rules.\n');
ensureClaudeBridge(own);
check('CLAUDE.md of its own: untouched', read(own) === 'Claude rules.\n');

const dotClaude = dir('dot-claude');
fs.writeFileSync(path.join(dotClaude, 'AGENTS.md'), '# Rules\n');
fs.mkdirSync(path.join(dotClaude, '.claude'));
fs.writeFileSync(path.join(dotClaude, '.claude', 'CLAUDE.md'), 'Inside .claude.\n');
ensureClaudeBridge(dotClaude);
check('.claude/CLAUDE.md of its own: no second one', read(dotClaude) === null);

fs.rmSync(path.join(agentsOnly, 'AGENTS.md'));
ensureClaudeBridge(agentsOnly);
check('AGENTS.md gone: the bridge goes with it', read(agentsOnly) === null);

fs.rmSync(path.join(own, 'AGENTS.md'));
ensureClaudeBridge(own);
check('AGENTS.md gone: a CLAUDE.md of its own stays', read(own) === 'Claude rules.\n');

ensureClaudeBridge(path.join(root, 'missing'));
check('folder missing: no error, nothing made', !fs.existsSync(path.join(root, 'missing')));

removeTree(root);
if (failed) process.exitCode = 1;
