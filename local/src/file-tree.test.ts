// Tests of the folder tree a bot's folder is shown as:  node local/src/file-tree.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { removeTree } from './remove-tree.ts';

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tree-'));
process.env.ALLOWED_ROOTS = sandbox;
process.env.DATA_DIR = path.join(sandbox, 'data');
process.env.ROUTINES_FILE ??= 'off';
const { findFiles, listDir, readText, writeText, createEntry, renameEntry, deleteEntry, uploadFiles, resolveIn, parentOf } = await import('./file-tree.ts');
const { saveBot } = await import('./bots.ts');

let failures = 0;
const check = (name: string, ok: boolean, actual?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || actual === undefined ? '' : ` (actual ${JSON.stringify(actual)})`}`); if (!ok) failures++; };
const error = (fn: () => unknown) => { try { fn(); return ''; } catch (e) { return (e as Error).message; } };
const isDirSync = (p: string) => fs.existsSync(p) && fs.statSync(p).isDirectory();

const folder = path.join(sandbox, 'work');
fs.mkdirSync(path.join(folder, 'docs'), { recursive: true });
fs.mkdirSync(path.join(folder, '.git'));
fs.mkdirSync(path.join(folder, 'node_modules', 'x'), { recursive: true });
fs.mkdirSync(path.join(folder, '.claude'));
fs.writeFileSync(path.join(folder, '.git', 'HEAD'), 'ref');
fs.writeFileSync(path.join(folder, '.env'), 'SECRET=1');
fs.writeFileSync(path.join(folder, 'README.md'), '# Hi\n');
fs.writeFileSync(path.join(folder, 'b.txt'), 'b');
fs.writeFileSync(path.join(folder, 'A.txt'), 'a');
fs.writeFileSync(path.join(folder, 'docs', 'plan.md'), 'plan');
fs.writeFileSync(path.join(folder, 'image.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]));
const bot = saveBot({ id: 'work', name: 'Work', role: '', folder, model: 'default', tone: '', avatar: '', approval: 'risky', machine: '' });
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-outside-'));

try {
    // ---- findFiles: by name, every word, shallow first, nothing of what the tree hides
    const found = (q: string) => findFiles(bot, q).hits.map((h) => `${h.kind}:${h.path}${h.secret ? '!' : ''}`).join(' ');
    check('a name in a subfolder', found('plan') === 'file:docs/plan.md', found('plan'));
    check('case ignored, every word', found('READ me') === 'file:README.md', found('READ me'));
    check('folders too, shallow ones first', found('doc') === 'dir:docs', found('doc'));
    check('.git and node_modules are not searched', !found('HEAD') && !found('modules'), [found('HEAD'), found('modules')]);
    check('a secret file by its name, marked', found('.env') === 'file:.env!', found('.env'));

    // ---- resolveIn: everything stays in the folder
    check('root resolves to the folder', resolveIn(bot, '') === path.resolve(folder));
    check('nested path', resolveIn(bot, 'docs/plan.md') === path.join(folder, 'docs', 'plan.md'));
    check('backslashes and leading slash accepted', resolveIn(bot, '/docs\\plan.md') === path.join(folder, 'docs', 'plan.md'));
    check('.. rejected', error(() => resolveIn(bot, '../other')).includes('outside'));
    check('.. in the middle rejected', error(() => resolveIn(bot, 'docs/../../x')).includes('outside'));
    // Windows refuses an absolute path; elsewhere its leading slash is dropped like any other, so it stays in the folder
    const absolute = path.join(sandbox, 'other', 'x');
    check('absolute path rejected or kept inside', process.platform === 'win32'
        ? error(() => resolveIn(bot, absolute)).includes('outside')
        : resolveIn(bot, absolute).startsWith(path.resolve(folder) + path.sep));
    check('drive letter rejected', error(() => resolveIn(bot, 'C:/Windows')).includes('outside'));
    check('.git rejected', error(() => resolveIn(bot, '.git/HEAD')).length > 0);
    check('node_modules rejected', error(() => resolveIn(bot, 'node_modules/x')).length > 0);
    check('.env rejected', error(() => resolveIn(bot, '.env')).length > 0);
    check('.claude allowed', resolveIn(bot, '.claude') === path.join(folder, '.claude'));
    check('parentOf', parentOf('docs/plan.md') === 'docs' && parentOf('README.md') === '' && parentOf('') === '');

    // ---- listDir: folders first, natural order, hidden entries left out
    const root = listDir(bot, '');
    check('root: folders first, then files, case-insensitive', JSON.stringify(root.entries.map((e) => e.name)) === JSON.stringify(['.claude', 'docs', '.env', 'A.txt', 'b.txt', 'image.png', 'README.md']), root.entries.map((e) => e.name));
    check('root: .git and node_modules hidden', !root.entries.some((e) => ['.git', 'node_modules'].includes(e.name)));
    const env = root.entries.find((e) => e.name === '.env');
    check('root: .env listed by its name only, marked secret, no size or time', env?.kind === 'file' && env.secret === true && env.size === undefined && env.mtime === undefined, env);
    check('root: kinds', root.entries.find((e) => e.name === 'docs')?.kind === 'dir' && root.entries.find((e) => e.name === 'b.txt')?.kind === 'file');
    const b = root.entries.find((e) => e.name === 'b.txt');
    check('root: files carry size and mtime, folders not', b?.size === 1 && typeof b?.mtime === 'number' && root.entries.find((e) => e.name === 'docs')?.size === undefined);
    check('root: not truncated', root.truncated === undefined);
    check('subfolder listed', listDir(bot, 'docs').entries.map((e) => e.name).join() === 'plan.md');
    check('a file is not a folder', error(() => listDir(bot, 'b.txt')).length > 0);
    check('a missing folder', error(() => listDir(bot, 'nope')).length > 0);

    // Links that lead out of the folder are left out; links inside are shown
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'x');
    fs.symlinkSync(outside, path.join(folder, 'out-link'), 'junction');
    fs.symlinkSync(path.join(folder, 'docs'), path.join(folder, 'docs-link'), 'junction');
    const withLinks = listDir(bot, '').entries.map((e) => e.name);
    check('link out of the folder hidden', !withLinks.includes('out-link'), withLinks);
    check('link inside the folder shown as folder', listDir(bot, '').entries.find((e) => e.name === 'docs-link')?.kind === 'dir');
    check('reading through the outward link refused', error(() => resolveIn(bot, 'out-link/secret.txt')).includes('outside'));

    // More than 500 entries: cut, the count of the rest reported
    fs.mkdirSync(path.join(folder, 'many'));
    for (let i = 0; i < 520; i++) fs.writeFileSync(path.join(folder, 'many', `f${String(i).padStart(4, '0')}.txt`), '');
    const many = listDir(bot, 'many');
    check('cut at 500 entries', many.entries.length === 500 && many.truncated === 20, many.truncated);

    // ---- readText: text or binary, size and mtime, the first MiB of a big text
    const readme = readText(bot, 'README.md');
    check('text file: kind text with the text', readme.kind === 'text' && readme.text === '# Hi\n' && readme.mime === 'text/markdown' && readme.size === 5 && typeof readme.mtime === 'number');
    check('binary file: kind binary, no text', readText(bot, 'image.png').kind === 'binary' && readText(bot, 'image.png').text === undefined);
    fs.writeFileSync(path.join(folder, 'bom.txt'), '\ufeffmit BOM\r\nzwei\r\n', 'utf8');
    check('BOM removed, CRLF kept in the text', readText(bot, 'bom.txt').text === 'mit BOM\r\nzwei\r\n');
    fs.writeFileSync(path.join(folder, 'umlaut.txt'), 'x' + 'ä'.repeat(9000), 'utf8');
    check('a multibyte character across the sample border still counts as text', readText(bot, 'umlaut.txt').kind === 'text');
    fs.writeFileSync(path.join(folder, 'big.txt'), 'x'.repeat(1024 * 1024 + 10));
    const big = readText(bot, 'big.txt');
    check('text over 1 MiB: truncated to 1 MiB', big.truncated === true && big.text?.length === 1024 * 1024 && big.size === 1024 * 1024 + 10);
    check('a folder is not a file', error(() => readText(bot, 'docs')).length > 0);
    check('missing file', error(() => readText(bot, 'nope.txt')).includes('nope.txt'));

    // ---- writeText: conflict by mtime, line endings and BOM kept, new files created
    const before = readText(bot, 'b.txt');
    const w1 = writeText(bot, 'b.txt', 'new b\n', before.mtime);
    check('write with the right mtime: ok with new mtime and size', w1.ok && w1.size === 6 && typeof w1.mtime === 'number' && fs.readFileSync(path.join(folder, 'b.txt'), 'utf8') === 'new b\n');
    const w2 = writeText(bot, 'b.txt', 'stale\n', before.mtime - 5000);
    check('write with an old mtime: conflict, nothing written', !w2.ok && w2.conflict === true && w2.mtime === w1.mtime && fs.readFileSync(path.join(folder, 'b.txt'), 'utf8') === 'new b\n');
    const w3 = writeText(bot, 'b.txt', 'forced\n', before.mtime - 5000, true);
    check('force writes anyway', w3.ok && fs.readFileSync(path.join(folder, 'b.txt'), 'utf8') === 'forced\n');
    check('without mtime: writes', writeText(bot, 'b.txt', 'free\n').ok && fs.readFileSync(path.join(folder, 'b.txt'), 'utf8') === 'free\n');
    writeText(bot, 'bom.txt', 'mit BOM\nneu\n');
    check('CRLF file stays CRLF with its BOM', fs.readFileSync(path.join(folder, 'bom.txt'), 'utf8') === '\ufeffmit BOM\r\nneu\r\n');
    writeText(bot, 'README.md', 'LF stays\nLF\n');
    check('LF file stays LF without BOM', fs.readFileSync(path.join(folder, 'README.md'), 'utf8') === 'LF stays\nLF\n');
    check('a new file is created', writeText(bot, 'docs/new.txt', 'hello').ok && fs.readFileSync(path.join(folder, 'docs', 'new.txt'), 'utf8') === 'hello');
    check('text over 1 MiB refused', error(() => writeText(bot, 'b.txt', 'y'.repeat(1024 * 1024 + 1))).length > 0);
    check('writing the root refused', error(() => writeText(bot, '', 'x')).length > 0);
    check('writing .env refused', error(() => writeText(bot, '.env', 'x')).length > 0 && fs.readFileSync(path.join(folder, '.env'), 'utf8') === 'SECRET=1');
    check('writing into .git refused', error(() => writeText(bot, '.git/HEAD', 'x')).length > 0);
    check('writing a folder refused', error(() => writeText(bot, 'docs', 'x')).length > 0);

    // ---- createEntry
    check('new folder: returns the parent', createEntry(bot, 'docs/sub', 'dir') === 'docs' && isDirSync(path.join(folder, 'docs', 'sub')));
    check('new file at the root: empty, parent is the root', createEntry(bot, 'empty.txt', 'file') === '' && fs.readFileSync(path.join(folder, 'empty.txt'), 'utf8') === '');
    check('existing name refused', error(() => createEntry(bot, 'empty.txt', 'file')).includes('empty.txt'));
    check('bad name refused', error(() => createEntry(bot, 'docs/node_modules', 'dir')).length > 0);
    check('.env refused', error(() => createEntry(bot, '.env.local', 'file')).length > 0);
    check('missing parent refused', error(() => createEntry(bot, 'nope/x.txt', 'file')).length > 0);

    // ---- renameEntry
    const renamed = renameEntry(bot, 'docs/new.txt', 'renamed.txt');
    check('rename: parent and new path', renamed.parent === 'docs' && renamed.to === 'docs/renamed.txt' && fs.existsSync(path.join(folder, 'docs', 'renamed.txt')) && !fs.existsSync(path.join(folder, 'docs', 'new.txt')));
    check('rename to a taken name refused', error(() => renameEntry(bot, 'docs/renamed.txt', 'plan.md')).includes('plan.md'));
    check('rename with a separator refused', error(() => renameEntry(bot, 'docs/renamed.txt', '../x')).length > 0);
    check('rename to .env refused', error(() => renameEntry(bot, 'docs/renamed.txt', '.env')).length > 0);
    check('rename of a folder', renameEntry(bot, 'docs/sub', 'sub2').to === 'docs/sub2' && isDirSync(path.join(folder, 'docs', 'sub2')));
    check('rename of the root refused', error(() => renameEntry(bot, '', 'x')).length > 0);
    check('rename of a missing entry', error(() => renameEntry(bot, 'docs/nope', 'x')).includes('nope'));

    // ---- deleteEntry: files, folders with content, links as links
    check('delete a file: returns the parent', deleteEntry(bot, 'empty.txt') === '' && !fs.existsSync(path.join(folder, 'empty.txt')));
    fs.writeFileSync(path.join(folder, 'docs', 'sub2', 'deep.txt'), 'x');
    check('delete a folder with content', deleteEntry(bot, 'docs/sub2') === 'docs' && !fs.existsSync(path.join(folder, 'docs', 'sub2')));
    check('delete the link inside: the target stays', deleteEntry(bot, 'docs-link') === '' && !fs.existsSync(path.join(folder, 'docs-link')) && fs.existsSync(path.join(folder, 'docs', 'plan.md')));
    check('delete the root refused', error(() => deleteEntry(bot, '')).length > 0);
    check('delete a missing entry', error(() => deleteEntry(bot, 'nope')).includes('nope'));
    check('delete .git refused', error(() => deleteEntry(bot, '.git')).length > 0 && fs.existsSync(path.join(folder, '.git', 'HEAD')));

    // ---- uploadFiles: into a folder, names checked, nothing written when one fails
    const b64 = (s: string) => Buffer.from(s).toString('base64');
    uploadFiles(bot, 'docs', [{ name: 'up1.txt', type: 'text/plain', data: b64('one') }, { name: 'up2.txt', type: 'text/plain', data: b64('two') }]);
    check('two files uploaded', fs.readFileSync(path.join(folder, 'docs', 'up1.txt'), 'utf8') === 'one' && fs.readFileSync(path.join(folder, 'docs', 'up2.txt'), 'utf8') === 'two');
    check('existing name without overwrite refused, the other not written either', error(() => uploadFiles(bot, 'docs', [{ name: 'up3.txt', type: 'text/plain', data: b64('3') }, { name: 'up1.txt', type: 'text/plain', data: b64('again') }])).includes('up1.txt') && !fs.existsSync(path.join(folder, 'docs', 'up3.txt')) && fs.readFileSync(path.join(folder, 'docs', 'up1.txt'), 'utf8') === 'one');
    uploadFiles(bot, 'docs', [{ name: 'up1.txt', type: 'text/plain', data: b64('again') }], true);
    check('overwrite replaces', fs.readFileSync(path.join(folder, 'docs', 'up1.txt'), 'utf8') === 'again');
    uploadFiles(bot, '', [{ name: 'root.txt', type: 'text/plain', data: b64('r') }]);
    check('upload to the root', fs.existsSync(path.join(folder, 'root.txt')));
    check('upload with a path in the name refused', error(() => uploadFiles(bot, '', [{ name: '../x.txt', type: 'text/plain', data: b64('r') }])).length > 0);
    check('upload of .env refused', error(() => uploadFiles(bot, '', [{ name: '.env', type: 'text/plain', data: b64('r') }])).length > 0);
    check('upload into a file refused', error(() => uploadFiles(bot, 'b.txt', [{ name: 'x.txt', type: 'text/plain', data: b64('r') }])).length > 0);
    check('more than 20 files refused', error(() => uploadFiles(bot, '', Array.from({ length: 21 }, (_, i) => ({ name: `m${i}.txt`, type: 'text/plain', data: b64('m') })))).length > 0);
    check('a file over 20 MB refused', error(() => uploadFiles(bot, '', [{ name: 'huge.bin', type: 'application/octet-stream', data: Buffer.alloc(20 * 1024 * 1024 + 1).toString('base64') }])).includes('huge.bin'));
} finally {
    removeTree(outside);
    removeTree(sandbox);
}

if (failures) process.exit(1);
console.log('all tests passed');
