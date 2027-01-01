// Tests for the documents folder and the bots' rights in it (documents.ts):  node local/src/documents.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-docs-'));
const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-docs-tree-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
const work = path.join(tree, 'work');
process.env.ALLOWED_ROOTS = work;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const { saveMachineSettings } = await import('./machine-settings.ts');
const d = await import('./documents.ts');
const { folderFence } = await import('./folder-only.ts');
const { needsApproval } = await import('./policy.ts');
const { saveBot } = await import('./bots.ts');
const { persona } = await import('./session.ts');

// a blank in the name: cloud services call their folders like that
const docs = path.join(tree, 'My Cloud', 'Documents');
const shop = path.join(work, 'shop');
fs.mkdirSync(path.join(docs, 'invoices'), { recursive: true });
fs.mkdirSync(path.join(tree, 'My Cloud', 'Documents 2'), { recursive: true });
fs.mkdirSync(shop, { recursive: true });
fs.writeFileSync(path.join(docs, 'a.txt'), 'a');
const file = path.join(docs, 'a.txt');
const slash = docs.replace(/\\/g, '/');

// ---- which folder it can be
check('an existing folder outside the allowed ones: taken', d.documentsProblem(docs) === null, d.documentsProblem(docs));
check('a missing folder: refused, naming it', (d.documentsProblem(path.join(tree, 'nope')) ?? '').includes('nope'));
check('a network path: refused', d.documentsProblem('\\\\server\\share') !== null && d.documentsProblem('//server/share') !== null);
check('a relative path: refused', d.documentsProblem('Documents') !== null);
check('the home folder, a whole drive: refused', d.documentsProblem(os.homedir()) !== null && d.documentsProblem(path.parse(docs).root) !== null);
check('a folder holding the bots\' or OpenFolk\'s data: refused', d.documentsProblem(tree) !== null && d.documentsProblem(work) !== null && d.documentsProblem(dir) !== null);

type Access = 'read' | 'write' | undefined;
const bot = (documents: Access, more = {}) => ({ folder: shop, documents, ...more });
const ask = (documents: Access, tool: string, input: Record<string, unknown>) => {
    const r = d.documentsCheck(bot(documents), tool, input);
    return r?.deny ? 'deny' : r?.ask ? 'ask' : 'free';
};
const sh = (documents: Access, command: string) => ask(documents, 'Bash', { command });
const ps = (documents: Access, command: string) => ask(documents, 'PowerShell', { command });

// ---- no folder set: nothing changes
check('without a folder: every call free, no variable, no paragraph', ask(undefined, 'Read', { file_path: file }) === 'free' && !Object.keys(d.documentsEnv(bot('write'))).length && d.documentsPrompt(bot('write')) === '');

saveMachineSettings({ documentsFolder: slash });
check('the state: ready', d.documentsState() === 'ready');

// ---- no right
check('no right: reading, writing, searching refused', ['Read', 'Write', 'Edit'].every((x) => ask(undefined, x, { file_path: file }) === 'deny') && ask(undefined, 'Grep', { pattern: 'x', path: docs }) === 'deny');
check('no right: a search from above refused, a listing not', ask(undefined, 'Grep', { pattern: 'x', path: tree }) === 'deny' && ask(undefined, 'Glob', { pattern: `${tree.replace(/\\/g, '/')}/**/*.pdf` }) === 'deny' && ask(undefined, 'LS', { path: tree }) === 'free');
check('no right: shell commands refused', sh(undefined, `cat "${slash}/a.txt"`) === 'deny' && sh(undefined, `cd "${slash}" && ls`) === 'deny' && ps(undefined, `Get-Content '${file}'`) === 'deny');
check('no right: a script line naming it refused', sh(undefined, `node -e "require('fs').readFileSync('${slash}/a.txt')"`) === 'deny');
check('no right: a file for a foreign tool refused', ask(undefined, 'mcp__playwright__browser_file_upload', { paths: [file] }) === 'deny');
check('no right: its own folder and a folder with a similar name stay free', ask(undefined, 'Read', { file_path: 'x.md' }) === 'free' && ask(undefined, 'Grep', { pattern: 'x' }) === 'free'
    && sh(undefined, 'rm -rf dist && npm test') === 'free' && sh(undefined, `ls "${slash} 2"`) === 'free');
check('no right: no variable, no paragraph', !Object.keys(d.documentsEnv(bot(undefined))).length && d.documentsPrompt(bot(undefined)) === '');

// ---- read
check('read: reading and searching free', ask('read', 'Read', { file_path: file }) === 'free' && ask('read', 'Grep', { pattern: 'x', path: docs }) === 'free' && ask('read', 'Grep', { pattern: 'x', path: tree }) === 'free'
    && sh('read', `cat "$OPENFOLK_DOCUMENTS/a.txt"`) === 'free' && sh('read', `cp "$OPENFOLK_DOCUMENTS/a.txt" .`) === 'free' && ps('read', 'Get-ChildItem $env:OPENFOLK_DOCUMENTS') === 'free');
check('read: writing refused', ask('read', 'Write', { file_path: file }) === 'deny' && sh('read', 'echo x > "$OPENFOLK_DOCUMENTS/b.txt"') === 'deny' && sh('read', `cp x.txt "${slash}/"`) === 'deny'
    && ps('read', 'Set-Content -Path $env:OPENFOLK_DOCUMENTS\\b.txt -Value x') === 'deny' && sh('read', `sed -i s/a/b/ "${slash}/a.txt"`) === 'deny');
check('read: deleting and moving refused', sh('read', `rm "${slash}/a.txt"`) === 'deny' && sh('read', `mv "${slash}/a.txt" .`) === 'deny' && sh('read', `mv "${slash}/a.txt" "${slash}/b.txt"`) === 'deny');

// ---- write
check('write: writing free', ask('write', 'Write', { file_path: file }) === 'free' && sh('write', 'echo x > "$OPENFOLK_DOCUMENTS/b.txt"') === 'free' && sh('write', `mkdir -p "${slash}/2027"`) === 'free');
check('write: a new name inside free', sh('write', `mv "${slash}/a.txt" "${slash}/invoices/a.txt"`) === 'free');
const deletes: [string, string][] = [
    ['Bash', `rm "${slash}/a.txt"`], ['Bash', 'rm -rf "$OPENFOLK_DOCUMENTS/invoices"'], ['Bash', 'rm ${OPENFOLK_DOCUMENTS}/a.txt'], ['Bash', `cd "${slash}" && rm a.txt`], ['Bash', `(cd "${slash}"; rm *)`],
    ['Bash', `rm -rf "${tree.replace(/\\/g, '/')}/My Cloud"`], ['Bash', `find "${slash}" -name '*.txt' -delete`], ['Bash', `find "${slash}" -type f | xargs rm`],
    ['Bash', `for f in "${slash}"/*; do rm "$f"; done`], ['Bash', 'D="$OPENFOLK_DOCUMENTS"; rm "$D/a.txt"'], ['Bash', `mv "${slash}/a.txt" .`], ['Bash', `bash -c "rm '${slash}/a.txt'"`],
    ['Bash', `python -c "import os; os.remove(os.environ['OPENFOLK_DOCUMENTS'] + '/a.txt')"`], ['Bash', `node -e "fs.rmSync('${slash}/a.txt')"`], ['Bash', `git -C "${slash}" clean -fd`],
    ['PowerShell', 'Remove-Item $env:OPENFOLK_DOCUMENTS\\a.txt'], ['PowerShell', `Remove-Item -LiteralPath '${file}'`], ['PowerShell', 'Get-ChildItem $env:OPENFOLK_DOCUMENTS | Remove-Item'],
    ['PowerShell', 'Get-ChildItem $env:OPENFOLK_DOCUMENTS | ForEach-Object { Remove-Item $_.FullName }'], ['PowerShell', `[IO.File]::Delete('${file}')`], ['PowerShell', `Move-Item -Path '${file}' -Destination .`],
];
for (const [tool, command] of deletes) check(`write: asks: ${command.replaceAll(slash, '<docs>').replaceAll(docs, '<docs>').slice(0, 70)}`, ask('write', tool, { command }) === 'ask', ask('write', tool, { command }));
check('write: a patch deleting a file (Codex) asks', ask('write', 'Write', { files: [file], deleted: [file] }) === 'ask');
check('write: deleting elsewhere does not ask here', sh('write', 'rm -rf dist') === 'free' && sh('write', `cat "${slash}/a.txt" > copy.txt && rm old.txt`) === 'free');

// ---- together with the level
const level = (l: 'never' | 'risky' | 'write' | 'read', tool: string, input: Record<string, unknown>, documents: Access = 'write') => {
    const b = bot(documents);
    const r = d.withDocuments(d.documentsCheck(b, tool, input), needsApproval(l, tool, input, shop, [], [], [], d.documentsRoots(b, 'write')));
    return r.deny ? 'deny' : r.ask ? 'ask' : 'free';
};
const write = { command: `echo x > "${slash}/b.txt"` };
check('level risky: writing there without a card, elsewhere with one', level('risky', 'Write', { file_path: file }) === 'free' && level('risky', 'Bash', write) === 'free' && level('risky', 'Write', { file_path: path.join(tree, 'x.txt') }) === 'ask');
check('level write: every write still asks', level('write', 'Write', { file_path: file }) === 'ask');
check('level never: deleting asks, writing does not', level('never', 'Bash', { command: `rm "${slash}/a.txt"` }) === 'ask' && level('never', 'Write', { file_path: file }) === 'free');
check('level read: stays refused, deleting too', level('read', 'Write', { file_path: file }) === 'deny' && level('read', 'Bash', { command: `rm "${slash}/a.txt"` }) === 'deny');

// ---- "only in its own folder"
check('own folder only: the documents with a right, nothing else outside', folderFence(bot('read', { ownFolderOnly: true }), 'Read', { file_path: file }) === null
    && folderFence(bot(undefined, { ownFolderOnly: true }), 'Read', { file_path: file }) !== null && folderFence(bot('write', { ownFolderOnly: true }), 'Read', { file_path: path.join(tree, 'x') }) !== null);

// ---- a bot living inside the documents folder
const inside = { folder: path.join(docs, 'invoices'), documents: undefined };
check('a bot inside: its own folder free, the rest not', d.documentsCheck(inside, 'Write', { file_path: 'x.md' }) === null && d.documentsCheck(inside, 'Read', { file_path: file })?.deny === true);

// ---- what the bot is told
check('variable for a bot with the right', d.documentsEnv(bot('read')).OPENFOLK_DOCUMENTS === slash);
const saved = saveBot({ id: '', name: 'Docs', role: '', model: 'default', tone: '', avatar: '', approval: 'risky', machine: '', folder: shop, documents: 'read' });
check('the right is stored; an app without the field keeps it, "" takes it', saved.documents === 'read' && saveBot({ ...saved, documents: undefined }).documents === 'read' && saveBot({ ...saved, documents: '' }).documents === undefined);
check('the prompt names folder, variable and the AI provider', persona(saved, '').includes(slash) && persona(saved, '').includes('$OPENFOLK_DOCUMENTS') && !persona({ ...saved, documents: undefined }, '').includes(slash));

// ---- the folder is gone
fs.renameSync(docs, `${docs}-away`);
check('gone: the state, a refusal that says why, no variable', d.documentsState() === 'missing' && (d.documentsCheck(bot('read'), 'Read', { file_path: file })?.reason ?? '').includes(path.basename(docs))
    && ask('read', 'Read', { file_path: file }) === 'deny' && !Object.keys(d.documentsEnv(bot('read'))).length);
check('gone: the prompt says so', d.documentsPrompt(bot('write')) !== '' && !d.documentsPrompt(bot('write')).includes('OPENFOLK_DOCUMENTS'));

fs.rmSync(dir, { recursive: true, force: true });
fs.rmSync(tree, { recursive: true, force: true });
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);
