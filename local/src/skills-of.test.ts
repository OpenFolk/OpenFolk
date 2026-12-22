// Tests for the skills with their source on the bot's page (wish of the user, 2026-12-10):  node local/src/skills-of.test.ts
// The bot's folder, the folders above it up to the repository's root (as Claude Code reads them), the engine's user
// folder (Claude or Codex), Claude's plugins for the user or this project; name and description from SKILL.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-skills-'));
const claude = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-skills-claude-'));
const codex = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-skills-codex-'));
process.env.CLAUDE_CONFIG_DIR = claude;
process.env.CODEX_HOME = codex;
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
const { deleteSkill, ownSkillNames, skillsOf, skillTokens } = await import('./files.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const skill = (dir: string, name: string, description = '') => {
    fs.mkdirSync(path.join(dir, name), { recursive: true });
    fs.writeFileSync(path.join(dir, name, 'SKILL.md'), `---\nname: ${name}\n${description ? `description: ${description}\n` : ''}---\nText.\n`);
};

// outside/repo/(.git) > apps > bot
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-skills-tree-'));
const repo = path.join(outside, 'repo');
const apps = path.join(repo, 'apps');
const folder = path.join(apps, 'bot');
fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
fs.mkdirSync(folder, { recursive: true });
skill(path.join(folder, '.claude', 'skills'), 'deploy', 'Puts it online');
skill(path.join(apps, '.claude', 'skills'), 'review');
skill(path.join(repo, '.claude', 'skills'), 'release', '"Makes a release"');
skill(path.join(outside, '.claude', 'skills'), 'beyond');
skill(path.join(claude, 'skills'), 'brainstorming', 'Ideas first');
skill(path.join(codex, 'skills'), 'codex-only');
const plugin = path.join(claude, 'plugins', 'cache', 'stripe');
skill(path.join(plugin, 'skills'), 'stripe-docs');
const other = path.join(claude, 'plugins', 'cache', 'other');
skill(path.join(other, 'skills'), 'not-here');
fs.writeFileSync(path.join(claude, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: {
    'stripe@official': [{ scope: 'local', installPath: plugin, projectPath: folder }],
    'other@official': [{ scope: 'local', installPath: other, projectPath: path.join(outside, 'elsewhere') }],
} }));

const list = skillsOf(folder, 'claude');
const by = (n: string) => list.find((s) => s.name === n);
const slash = (p: string) => p.split(path.sep).join('/');
check('the folder\'s own, with its description', by('deploy')?.source === 'folder' && by('deploy')?.description === 'Puts it online', by('deploy'));
check('the folders above up to the repository\'s root, naming the folder', by('review')?.source === 'parent' && by('review')?.from === slash(apps) && by('release')?.from === slash(repo) && by('release')?.description === 'Makes a release', list);
check('nothing above the repository\'s root', !by('beyond'));
check('Claude\'s user skills', by('brainstorming')?.source === 'user' && by('brainstorming')?.engine === 'claude');
check('a plugin of this project, not one of another', by('stripe-docs')?.source === 'plugin' && by('stripe-docs')?.from === 'stripe' && !by('not-here'), list);
check('Codex\'s user skills not with Claude', !by('codex-only'));
const cx = skillsOf(folder, 'codex');
check('on Codex: its user skills, not Claude\'s', cx.some((s) => s.name === 'codex-only' && s.engine === 'codex') && !cx.some((s) => s.name === 'brainstorming'), cx);
check('another engine: folder and folders above only', skillsOf(folder, 'cursor').every((s) => s.source === 'folder' || s.source === 'parent'));

// ---- the skills a Claude session lists unless the bot gets all (Bot.allSkills): its own, by Claude Code's names
const own = ownSkillNames(folder);
check('its own skills: folder, folders above, user', ['deploy', 'review', 'release', 'brainstorming'].every((n) => own.includes(n)), own);
check('a plugin\'s skill under the plugin\'s name', own.includes('stripe:stripe-docs') && !own.includes('stripe-docs'), own);
check('none from outside the repository, another project\'s plugin or Codex', !own.some((n) => /beyond|not-here|codex-only/.test(n)), own);
check('each name once, none of Claude Code\'s own', new Set(own).size === own.length && !own.includes('workflow-authoring'), own);
check('another folder: its own and the user\'s, not this bot\'s', ownSkillNames(outside).toSorted().join() === 'beyond,brainstorming', ownSkillNames(outside));

// ---- switched off for the bot (Bot.skillsOff, 2026-12-19): left out of the list, by the option name
const lessOwn = ownSkillNames(folder, ['review', 'stripe:stripe-docs']);
check('switched off: not in the list, the others stay', !lessOwn.includes('review') && !lessOwn.includes('stripe:stripe-docs') && lessOwn.includes('deploy') && lessOwn.length === own.length - 2, lessOwn);
check('all off: an empty list (the SDK hides every skill then)', ownSkillNames(folder, own).length === 0);
const opts = skillsOf(folder, 'claude');
check('each Claude skill names its option, a plugin\'s with the plugin', opts.find((s) => s.name === 'stripe-docs')?.option === 'stripe:stripe-docs' && opts.find((s) => s.name === 'deploy')?.option === 'deploy', opts.map((s) => s.option));
check('no option on Codex (no switch there)', skillsOf(folder, 'codex').every((s) => s.option === undefined));
// ---- what each line weighs, from getContextUsage
const tk = skillTokens([{ name: 'deploy', tokens: 40 }, { name: 'stripe-docs', pluginName: 'stripe', tokens: 55 }, { name: 'stripe:other', pluginName: 'stripe', tokens: 7 }, { name: 'deploy', tokens: 2 }]);
check('tokens by option name: a plugin\'s prefixed once, doubles add up', tk.deploy === 42 && tk['stripe:stripe-docs'] === 55 && tk['stripe:other'] === 7 && Object.keys(tk).length === 3, tk);

// deleting one (wish of the user, 2026-12-10): the skill's folder goes; a plugin's, an unknown one or a path never
const keys = skillsOf(folder, 'claude');
check("every skill but a plugin's has its key", keys.filter((s) => s.source !== 'plugin').every((s) => s.key) && keys.filter((s) => s.source === 'plugin').every((s) => !s.key), keys);
const review = keys.find((s) => s.name === 'review')!;
deleteSkill(folder, 'claude', 'parent', review.from, review.key!);
check("a parent folder's skill deleted: its folder gone, the others stay", !fs.existsSync(path.join(apps, '.claude', 'skills', 'review')) && fs.existsSync(path.join(folder, '.claude', 'skills', 'deploy')));
const throws = (f: () => void) => { try { f(); return false; } catch { return true; } };
check('a key with a path, an unknown one or a folder the bot does not see: refused', throws(() => deleteSkill(folder, 'claude', 'folder', undefined, '../bot'))
    && throws(() => deleteSkill(folder, 'claude', 'folder', undefined, 'nope')) && throws(() => deleteSkill(folder, 'claude', 'parent', outside.split(path.sep).join('/'), 'beyond'))
    && fs.existsSync(path.join(outside, '.claude', 'skills', 'beyond')));
deleteSkill(folder, 'claude', 'folder', undefined, 'deploy');
check("the bot's own skill deleted", !skillsOf(folder, 'claude').some((s) => s.name === 'deploy'));

// Claude Code's commands beside the skills, each with what runs it in a new chat (wish of the user, 2026-12-10)
const cmd = (dir: string, rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
};
cmd(path.join(folder, '.claude', 'commands'), 'git/ship.md', '---\r\ndescription: Ships it\r\n---\r\nDo it.\r\n');
cmd(path.join(repo, '.claude', 'commands'), 'tidy.md', '# Tidies the folder\n\nMore.\n');
cmd(path.join(claude, 'commands'), 'standup.md', 'Write the standup.\n');
cmd(path.join(plugin, 'commands'), 'charge.md', 'Charges.\n');
fs.writeFileSync(path.join(folder, '.claude', 'commands', 'notes.txt'), 'no command');
const withCmds = skillsOf(folder, 'claude');
const c = (n: string) => withCmds.find((s) => s.name === n && s.kind === 'command');
check('a command of the folder, from a subfolder, with its description and key', c('ship')?.source === 'folder' && c('ship')?.description === 'Ships it' && c('ship')?.key === 'git/ship.md', c('ship'));
check('… of a folder above, its first line as the description', c('tidy')?.source === 'parent' && c('tidy')?.description === 'Tidies the folder', c('tidy'));
check("… of Claude's user folder and of a plugin (without key)", c('standup')?.source === 'user' && c('charge')?.source === 'plugin' && !c('charge')?.key, withCmds);
check('only .md files', !withCmds.some((s) => s.name.startsWith('notes')));
check('run text: the slash command, a plugin\'s with its name', c('ship')?.run === '/ship' && c('charge')?.run === '/stripe:charge' && withCmds.find((s) => s.name === 'brainstorming')?.run === '/brainstorming', withCmds);
check('no commands on Codex, its skills run by a sentence', !skillsOf(folder, 'codex').some((s) => s.kind === 'command') && /codex-only/.test(skillsOf(folder, 'codex').find((s) => s.name === 'codex-only')?.run ?? '') && !skillsOf(folder, 'codex').find((s) => s.name === 'codex-only')?.run?.startsWith('/'));
check('a command key leading out of its folder: refused', throws(() => deleteSkill(folder, 'claude', 'folder', undefined, '../skills/deploy/SKILL.md', 'command'))
    && throws(() => deleteSkill(folder, 'claude', 'folder', undefined, 'git/missing.md', 'command')));
deleteSkill(folder, 'claude', 'folder', undefined, 'git/ship.md', 'command');
check('a command deleted: its file gone', !fs.existsSync(path.join(folder, '.claude', 'commands', 'git', 'ship.md')) && !skillsOf(folder, 'claude').some((s) => s.name === 'ship'));

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
