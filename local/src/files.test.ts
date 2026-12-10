// Tests for the download locks:  node local/src/files.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeTree } from './remove-tree.ts';

// Allowed root for this test: the folder containing this repo (set before the config is loaded)
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.env.ALLOWED_ROOTS = `${path.dirname(repo)};${os.homedir()}`;
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-files-'));
process.env.ROUTINES_FILE ??= 'off';
const { fileBlocked, readFile, botFile, previewOf, splitBase64 } = await import('./files.ts');
const { config } = await import('./config.ts');
const { isUnder, saveBot } = await import('./bots.ts');

let failures = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}`); if (!ok) failures++; };
const error = (fn: () => unknown) => { try { fn(); return ''; } catch (e) { return (e as Error).message; } };

const blocked = ['C:/work/.env', 'C:/work/tools/install.env', 'C:/work/x/.env.local', 'C:/work/x/.env.tpl', 'C:/work/x/server.key',
    'C:/work/tools/zugangsdaten.txt', 'C:/work/x/credentials.json', path.join(config.dataDir, 'vapid.json'), path.join(config.dataDir, 'accounts', 'main', 'push.json'),
    path.join(config.dataDir, 'accounts', 'other', 'uploads', 'chat', 'a.txt'),
    path.join(os.homedir(), '.codex', 'auth.json'), path.join(os.homedir(), '.claude', 'projects', 'x', 'session.jsonl'),
    path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'User Data', 'Default', 'Cookies')];
for (const p of blocked) check(`blocked: ${p}`, fileBlocked(path.resolve(p)));
const free = [path.join(repo, 'README.md'), 'C:/work/x/environment.md', path.join(config.dataDir, 'accounts', 'main', 'uploads', 'a', 'image.png'),
    path.join(os.homedir(), 'projects', '.github', 'ci.yml')];
for (const p of free) check(`free: ${p}`, !fileBlocked(path.resolve(p)));
// A bot working inside a dot folder under home may see its own files (owner given), everyone else may not
const skills = path.join(os.homedir(), '.claude', 'skills', 'x', 'SKILL.md');
check('owner in ~/.claude: SKILL.md free for it', !fileBlocked(skills, path.join(os.homedir(), '.claude', 'skills')));
check('no owner: SKILL.md under ~/.claude blocked', fileBlocked(skills));
check('owner elsewhere: ~/.codex/auth.json stays blocked', fileBlocked(path.join(os.homedir(), '.codex', 'auth.json'), 'C:/work/x'));
check('owner in ~/.claude: .env there still blocked', fileBlocked(path.join(os.homedir(), '.claude', 'skills', '.env'), path.join(os.homedir(), '.claude', 'skills')));

// Only bot folders and uploads are handed out, not everything under ALLOWED_ROOTS
check('no bot yet: README outside every bot folder', error(() => readFile(path.join(repo, 'README.md'))).includes('outside'));
saveBot({ id: 'docs', name: 'Docs', role: '', folder: path.join(repo, 'docs'), model: 'default', tone: '', avatar: '', approval: 'risky', machine: '' });
check('file in a bot folder readable', readFile(path.join(repo, 'docs', 'README.de.md')).data.length > 0);
check('file next to the bot folder rejected', error(() => readFile(path.join(repo, 'README.md'))).includes('outside'));
check('outside ALLOWED_ROOTS rejected', error(() => readFile(process.platform === 'win32' ? 'C:/Windows/win.ini' : '/etc/hostname')).includes('outside'));
check('send_file: relative path in the bot folder', botFile(path.join(repo, 'docs'), 'README.de.md').name === 'README.de.md');
check('send_file: ../ out of the bot folder rejected', error(() => botFile(path.join(repo, 'docs'), '../README.md')).includes('outside'));
// send_file copies into the chat's uploads: the bot may delete its temporary file, the attachment stays readable
const temp = path.join(repo, 'docs', '.send-file-test.txt');
fs.writeFileSync(temp, 'shot');
const sent = botFile(path.join(repo, 'docs'), '.send-file-test.txt', 'c-1');
fs.rmSync(temp);
check('send_file: copy in the uploads', sent.path.includes('/uploads/c-1/') && sent.name === '.send-file-test.txt');
check('send_file: readable after the original is gone', readFile(sent.path).data === Buffer.from('shot').toString('base64'));
check('download of a deleted file: said in words', error(() => readFile(temp)).length > 0 && !error(() => readFile(temp)).includes('ENOENT'));
const upload = path.join(config.dataDir, 'accounts', 'main', 'uploads', 'chat', 'a.txt');
fs.mkdirSync(path.dirname(upload), { recursive: true });
fs.writeFileSync(upload, 'x');
check('upload readable', readFile(upload).data === Buffer.from('x').toString('base64'));

// A bot whose folder is home itself still cannot hand out the CLIs' logins
const homeBot = saveBot({ id: 'home', name: 'Home', role: '', folder: os.homedir(), model: 'default', tone: '', avatar: '', approval: 'risky', machine: '' });
check('home bot: ~/.codex blocked', error(() => botFile(homeBot.folder, '.codex/auth.json')).length > 0 && fileBlocked(path.join(os.homedir(), '.codex', 'auth.json')));

// A junction (Windows) or symbolic link inside an allowed folder must not lead out of it
const sandbox = fs.mkdtempSync(path.join(path.dirname(repo), '.openfolk-link-test-'));
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-outside-'));
fs.writeFileSync(path.join(outside, 'secret.txt'), 'x');
try {
    fs.symlinkSync(outside, path.join(sandbox, 'link'), 'junction');
    const linkBot = saveBot({ id: 'link', name: 'Link', role: '', folder: sandbox, model: 'default', tone: '', avatar: '', approval: 'risky', machine: '' });
    check('link out of the bot folder: download rejected', error(() => botFile(linkBot.folder, 'link/secret.txt')).length > 0);
    check('link out of a folder: not under it', !isUnder(path.join(sandbox, 'link', 'secret.txt'), sandbox));
} finally {
    removeTree(sandbox);
    removeTree(outside);
}

// A preview is a picture's own data, never an address the apps would load from elsewhere (code scanning)
check('preview: a JPEG data URL stays', previewOf('data:image/jpeg;base64,/9j/4AAQ+x=') === 'data:image/jpeg;base64,/9j/4AAQ+x=');
check('preview: an address, SVG, script or other text is dropped', ['https://tracker.example/p.png', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,abc"onerror=x', 42, undefined].every((x) => previewOf(x) === undefined));

// a download in pieces: slices at multiples of 4 that join to the whole and each decode on their own
const b64 = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256)).toString('base64');
const slices = splitBase64(b64, 102);
check('pieces: join to the whole, cut at multiples of 4, each at most the size', slices.join('') === b64 && slices.slice(0, -1).every((x) => x.length === 100) && slices.length === Math.ceil(b64.length / 100));
check('pieces: each decodes on its own', Buffer.concat(slices.map((x) => Buffer.from(x, 'base64'))).equals(Buffer.from(b64, 'base64')));
check('pieces: an empty file is one empty piece', JSON.stringify(splitBase64('', 100)) === '[""]');

if (failures) process.exit(1);
console.log('all tests passed');
