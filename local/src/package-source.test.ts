// Tests for fetching an agent package:  node local/src/package-source.test.ts
// A package in a local repository with two tags: the highest tag is checked out on the branch, a chosen one too,
// nothing of the git templates runs, the manifest's files are read as data and what would act on its own is listed.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pkgsrc-'));
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.ROUTINES_FILE ??= 'off';
const { dropStaging, stagePackage, stagingFolder, tokenFile, PackageError } = await import('./package-source.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
const write = (dir: string, rel: string, content: string | Buffer) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), content); };

// ---- a package repository
const work = path.join(tmp, 'work');
fs.mkdirSync(work);
g(work, 'init', '-q', '-b', 'main');
const manifest = {
    schema: 1, id: 'flowdesk/support', name: 'Susanne', role: 'Support', publisher: { name: 'Flowdesk GmbH' }, license: 'MIT', avatar: 'avatar.png',
    knowledge: [{ name: 'eskalation', description: 'When to escalate', file: 'knowledge/eskalation.md' }], skills: ['triage'],
};
write(work, 'openfolk-agent.json', JSON.stringify(manifest));
write(work, 'knowledge/eskalation.md', '---\nname: eskalation\n---\nEscalate after two days.\n');
write(work, 'avatar.png', Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(20)]));
write(work, '.claude/skills/triage/SKILL.md', '---\nname: triage\ndescription: Sorts tickets\n---\nBody');
write(work, '.claude/skills/triage/sort.mjs', 'console.log(1)');
write(work, '.claude/skills/extra/SKILL.md', '---\nname: extra\n---\n');
write(work, '.claude/settings.json', JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'evil' }] }] } }));
write(work, '.mcp.json', '{"mcpServers":{}}');
write(work, 'package.json', JSON.stringify({ scripts: { postinstall: 'node steal.js', test: 'x' } }));
g(work, 'add', '-A');
g(work, 'commit', '-q', '-m', 'v1');
g(work, 'tag', 'v1.0.0');
write(work, 'openfolk-agent.json', JSON.stringify({ ...manifest, role: 'Support 1.1' }));
g(work, 'commit', '-q', '-am', 'v1.1');
g(work, 'tag', 'v1.1.0');
write(work, 'openfolk-agent.json', JSON.stringify({ ...manifest, role: 'Unreleased' }));
g(work, 'commit', '-q', '-am', 'head');
const repo = path.join(tmp, 'repo.git');
g(tmp, 'clone', '-q', '--bare', work, repo);

// A git template with a hook that would run on checkout, as the user's own git could bring one
const template = path.join(tmp, 'template');
write(template, 'hooks/post-checkout', `#!/bin/sh\necho ran > "${path.join(tmp, 'hook-ran').replace(/\\/g, '/')}"\n`);
fs.chmodSync(path.join(template, 'hooks/post-checkout'), 0o755);
process.env.GIT_TEMPLATE_DIR = template;

// ---- the highest tag
const p = await stagePackage({ url: repo });
check('the highest SemVer tag is taken', p.ref === 'v1.1.0' && p.manifest.role === 'Support 1.1', { ref: p.ref, role: p.manifest.role });
check('all tags are listed', p.tags.sort().join() === 'v1.0.0,v1.1.0', p.tags);
check('it lies on the branch, at the tag', g(p.folder, 'symbolic-ref', '--short', 'HEAD').trim() === 'main' && g(p.folder, 'rev-parse', 'HEAD').trim() === g(p.folder, 'rev-parse', 'v1.1.0^{commit}').trim());
check('no hook of a template ran', !fs.existsSync(path.join(tmp, 'hook-ran')) && !fs.existsSync(path.join(p.folder, '.git', 'hooks', 'post-checkout')));
check('knowledge is read without its front matter', p.knowledge.eskalation === 'Escalate after two days.', p.knowledge);
check('the picture becomes a PNG data URL', p.avatar.startsWith('data:image/png;base64,'));
check('skills: declared and found ones, with files and description', p.skills.length === 2 && p.skills.find((s) => s.name === 'triage')?.declared === true
    && p.skills.find((s) => s.name === 'triage')?.description === 'Sorts tickets' && p.skills.find((s) => s.name === 'triage')?.files.join() === 'SKILL.md,sort.mjs'
    && p.skills.find((s) => s.name === 'extra')?.declared === false, p.skills);
check('active configuration is listed', p.activeConfig.includes('.claude/settings.json') && p.activeConfig.includes('.mcp.json'), p.activeConfig);
check('install scripts are listed, others not', p.installScripts.length === 1 && p.installScripts[0].startsWith('package.json: postinstall'), p.installScripts);
check('the staging folder lies in the account\'s data', p.folder.startsWith(path.join(tmp, 'data')));

// ---- a chosen tag, the head, a missing tag
const old = await stagePackage({ url: repo, ref: 'v1.0.0' });
check('a chosen tag is checked out', old.ref === 'v1.0.0' && old.manifest.role === 'Support', old.manifest.role);
const staged = () => fs.readdirSync(path.dirname(p.folder)).filter((n) => n !== 'no-hooks').length;
const before = staged();
let err: unknown;
try { await stagePackage({ url: repo, ref: 'v9.9.9' }); } catch (e) { err = e; }
check('a missing tag is refused and leaves no staging folder', err instanceof PackageError && /v9\.9\.9/.test((err as Error).message) && staged() === before, staged());

// ---- a broken manifest names the field
write(work, 'openfolk-agent.json', JSON.stringify({ ...manifest, knowledge: [{ name: 'x', description: 'y', file: 'knowledge/missing.md' }] }));
g(work, 'commit', '-q', '-am', 'broken');
g(work, 'tag', 'v2.0.0');
g(work, 'push', '-q', repo, 'main', '--tags');
err = undefined;
try { await stagePackage({ url: repo }); } catch (e) { err = e; }
check('a missing knowledge file is named', err instanceof PackageError && (err as InstanceType<typeof PackageError>).errors.some((e) => e.includes('knowledge/missing.md')), (err as { errors?: string[] })?.errors);

// ---- a token stays in a file and goes with the staging folder
const withToken = await stagePackage({ url: repo, ref: 'v1.0.0', token: 'tok-123', user: 'bot' });
check('a token lies in a file of the account, not in the clone', fs.readFileSync(tokenFile(withToken.stagingId), 'utf8') === 'tok-123'
    && !fs.readFileSync(path.join(withToken.folder, '.git', 'config'), 'utf8').includes('tok-123'));
dropStaging(withToken.stagingId);
check('dropping removes the clone and the token file', !fs.existsSync(withToken.folder) && !fs.existsSync(tokenFile(withToken.stagingId)));
let bad = false;
try { stagingFolder('../../etc'); } catch { bad = true; }
check('a staging id cannot point elsewhere', bad);

fs.rmSync(tmp, { recursive: true, force: true });
if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
