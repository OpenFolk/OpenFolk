// Tests for a bot fenced into its own folder (folder-only.ts):  node local/src/folder-only.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-fence-'));
const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-fence-tree-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
process.env.ALLOWED_ROOTS = tree;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const { folderOnlyCheck } = await import('./folder-only.ts');
const WINDOWS = process.platform === 'win32';

const vault = path.join(tree, 'vault');
const privat = path.join(tree, 'privat');
const memory = path.join(tree, 'claude-projects', 'vault');
fs.mkdirSync(path.join(vault, 'notes'), { recursive: true });
fs.mkdirSync(privat, { recursive: true });
fs.mkdirSync(memory, { recursive: true });
const fence = (tool: string, input: Record<string, unknown>) => folderOnlyCheck(tool, input, vault, [memory]);
const shell = (command: string) => fence('Bash', { command });

// ---- file tools
check('a file inside: free', fence('Read', { file_path: path.join(vault, 'notes', 'a.md') }) === null);
check('a relative file inside: free', fence('Write', { file_path: 'notes/b.md' }) === null);
check('a file outside: refused, naming it', (fence('Read', { file_path: path.join(privat, 'diary.md') }) ?? '').includes('diary.md'));
check('going up with ..: refused', fence('Edit', { file_path: '../privat/diary.md' }) !== null);
check('a patch with one file outside (Codex): refused', fence('Edit', { files: ['notes/a.md', path.join(privat, 'x.md')] }) !== null);
check('the bot\'s own Claude project folder (memory): free', fence('Write', { file_path: path.join(memory, 'memory', 'MEMORY.md') }) === null);

// ---- searches
check('a search without a path runs in the folder: free', fence('Grep', { pattern: 'todo' }) === null && fence('Glob', { pattern: '**/*.md' }) === null);
check('a search over a place outside: refused', fence('Grep', { pattern: 'x', path: privat }) !== null && fence('LS', { path: tree }) !== null);
check('a glob pattern going outside: refused', fence('Glob', { pattern: '../privat/**' }) !== null);

// ---- shell commands
check('commands with relative names: free', shell('cat notes/a.md | grep -n todo') === null && shell('git status --short') === null);
check('a redirect to /dev/null: free', shell('ls notes 2>/dev/null') === null);
check('an absolute path inside: free', shell(`cat "${path.join(vault, 'notes', 'a.md')}"`) === null);
check('an absolute path outside: refused', shell(`cat "${path.join(privat, 'diary.md')}"`) !== null);
check('going up with ..: refused', shell('cat ../privat/diary.md') !== null && shell('ls ..') !== null);
check('the home folder: refused', shell('ls ~/Documents') !== null && fence('PowerShell', { command: 'Get-ChildItem $env:USERPROFILE' }) !== null);
check('a flag after -- with a path outside: refused', shell(`rg todo --glob=${path.join(privat, '*')}`) !== null);
if (WINDOWS) {
    check('Windows: flags like /s are no paths', fence('PowerShell', { command: 'cmd /c dir /s /b notes' }) === null);
    check('Windows: Git Bash drive paths count', shell('cat /c/Windows/win.ini') !== null);
} else {
    check('a root path outside: refused', shell('cat /etc/passwd') !== null);
}

// ---- a link in the folder pointing outside counts as outside
const link = path.join(vault, 'linked');
let linked = false;
try {
    fs.symlinkSync(privat, link, 'junction');
    linked = true;
} catch {
    console.log('skip   no link could be made here');
}
if (linked) check('a junction to a place outside: refused', fence('Read', { file_path: path.join(link, 'diary.md') }) !== null);

// ---- other tools are no matter of the fence
check('tools without paths: free', fence('WebSearch', { query: 'x' }) === null && fence('mcp__openfolk__read_knowledge', { name: 'x' }) === null);

if (linked) fs.unlinkSync(link);
fs.rmSync(dir, { recursive: true, force: true });
fs.rmSync(tree, { recursive: true, force: true });
if (failures) process.exit(1);
