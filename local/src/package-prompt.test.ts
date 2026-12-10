// Tests for what a package bot's system prompt says about its folder:  node local/src/package-prompt.test.ts
// Claude reads .claude/skills itself but is pointed to AGENTS.md; Codex and the ACP engines get the skills with the
// path of their SKILL.md; a bot that is not from a package gets neither.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pkgprompt-'));
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.ROUTINES_FILE ??= 'off';
const folder = path.join(tmp, 'support').replace(/\\/g, '/');
fs.mkdirSync(path.join(folder, '.claude', 'skills', 'triage'), { recursive: true });
fs.writeFileSync(path.join(folder, '.claude', 'skills', 'triage', 'SKILL.md'), '---\nname: triage\ndescription: Sorts new tickets\n---\n');
fs.writeFileSync(path.join(folder, 'AGENTS.md'), '# Support\n');
const { persona } = await import('./session.ts');
const { setLanguageSource } = await import('./i18n.ts');
setLanguageSource(() => 'en');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const bot = {
    id: 'susanne', name: 'Susanne', role: 'Support', folder, model: 'default', tone: '', avatar: '', approval: 'write' as const, machine: 'm', createdAt: '', updatedAt: '',
    package: { id: 'flowdesk/support', source: 'https://example.org/support.git', ref: 'v1.0.0', commit: 'x', installedAt: '', publisher: { name: 'Flowdesk GmbH' }, license: 'MIT' },
};
const claude = persona(bot, '', 'claude');
check('Claude is pointed to AGENTS.md', claude.includes('AGENTS.md of your folder'));
check('Claude gets no skill list (it reads .claude/skills itself)', !claude.includes('/SKILL.md'));
const codex = persona(bot, '', 'codex');
check('Codex gets the skills with the path of their SKILL.md', codex.includes(`- triage: Sorts new tickets (${folder}/.claude/skills/triage/SKILL.md)`), codex);
check('Codex is not told about AGENTS.md (it reads it itself)', !codex.includes('AGENTS.md of your folder'));
check('an ACP engine gets the skills too', persona(bot, '', 'opencode').includes('/.claude/skills/triage/SKILL.md'));
fs.writeFileSync(path.join(folder, 'CLAUDE.md'), 'Read AGENTS.md.\n');
check('with a CLAUDE.md of its own, Claude is not told again', !persona(bot, '', 'claude').includes('AGENTS.md of your folder'));
const plain = { ...bot, package: undefined };
check('a bot not from a package gets neither', !persona(plain, '', 'codex').includes('SKILL.md') && !persona(plain, '', 'claude').includes('agent package'));

fs.rmSync(tmp, { recursive: true, force: true });
if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
