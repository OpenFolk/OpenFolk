// Tests for the vault of a folder (vault-folder.ts):  node local/src/vault-folder.test.ts
// The folder's .env is the vault: what is saved is in the file at once, a change of the file shows at once, the other
// lines stay as they are, a new .env goes into the .gitignore first, and the bots get its variables and have its
// secrets blacked out.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vault-folder-'));
process.env.DATA_DIR = path.join(root, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = root;
const { changeEnvText, deleteFolderVar, envFile, FolderVaultError, readFolderVars, setFolderSecret, setFolderVar } = await import('./vault-folder.ts');
const { redact, resetVaultCache, saveVaultEntry, vaultEnv, vaultNames } = await import('./vault.ts');
const { inAccount } = await import('./store.ts');
const { saveBots } = await import('./bots.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const fails = (f: () => unknown): string => { try { f(); return ''; } catch (e) { return e instanceof FolderVaultError ? e.code : (e as Error).message; } };

const project = path.join(root, 'project').replace(/\\/g, '/');
const repo = path.join(root, 'repo').replace(/\\/g, '/');
fs.mkdirSync(project);
fs.mkdirSync(repo);
const git = spawnSync('git', ['init', '-q'], { cwd: repo });
const read = (f: string) => fs.readFileSync(envFile(f), 'utf8');

const bot = (id: string, folder: string) => ({ id, name: id, role: '', folder, model: 'default', tone: '', avatar: '', approval: 'risky' as const, machine: 'x', createdAt: '', updatedAt: '' });

inAccount('main', () => {
    saveBots([bot('web', project), bot('ops', repo), bot('other', path.join(root, 'nowhere'))]);

    // ---- the text of a .env
    const text = '﻿# keep me\r\nAPP_ENV=local\r\n\r\nexport DB_PASSWORD="old pw"\r\nKEY="line one\r\nline two"\r\nAPP_ENV=twice\r\n';
    const set = changeEnvText(text, 'DB_PASSWORD', 'n3w-Secret!');
    check('set: only that line changes, export, BOM, comment and CRLF stay',
        set === '﻿# keep me\r\nAPP_ENV=local\r\n\r\nexport DB_PASSWORD=\'n3w-Secret!\'\r\nKEY="line one\r\nline two"\r\nAPP_ENV=twice\r\n', set);
    const multi = changeEnvText(text, 'KEY', 'short');
    check('set: a quoted value over two lines is replaced whole', multi.includes('KEY=short\r\nAPP_ENV=twice') && !multi.includes('line two'), multi);
    check('set: a name twice keeps the first line, drops the second', changeEnvText(text, 'APP_ENV', 'prod').split('APP_ENV').length === 2 && changeEnvText(text, 'APP_ENV', 'prod').includes('APP_ENV=prod\r\n\r\n'));
    check('set: a new name goes to the end, in the file\'s line ends', changeEnvText('A=1\n', 'B', 'two') === 'A=1\nB=two\n' && changeEnvText('', 'B', 'x') === 'B=x\n');
    check('removed: the line goes, the rest stays', changeEnvText('A=1\nB=2\nC=3', 'B', null) === 'A=1\nC=3\n');
    for (const v of ['plain', 'with space', 'has#hash', "it's", 'a"b', '$HOME', 'x=y', '']) {
        check(`written so dotenv reads it back: ${JSON.stringify(v)}`, dotenv.parse(changeEnvText('', 'V', v)).V === v, changeEnvText('', 'V', v));
    }
    check('a value with a line break or both quotes is refused', fails(() => changeEnvText('', 'V', 'a\nb')) === 'value' && fails(() => changeEnvText('', 'V', `a'b"c`)) === 'value');

    // ---- the file is the vault
    check('no .env: an empty vault', readFolderVars(project).exists === false && readFolderVars(project).vars.length === 0);
    const first = setFolderVar(project, 'API_TOKEN', 'tok-0123456789'); // gitleaks:allow
    check('the first value creates the .env', first.created && read(project) === 'API_TOKEN=tok-0123456789\n'); // gitleaks:allow
    check('outside a git repository no .gitignore appears', !first.ignored && !fs.existsSync(path.join(project, '.gitignore')));
    setFolderVar(project, 'DB_HOST', 'localhost');
    const vars = readFolderVars(project).vars;
    check('read back: both, the token a secret by its name, the host not', vars.length === 2 && vars[0].secret && !vars[1].secret && vars[1].value === 'localhost', vars);
    fs.writeFileSync(envFile(project), read(project) + 'ANTHROPIC_API_KEY=sk-ant-0123456789\nFROM_OUTSIDE=yes-it-is\n');
    // the stamp of a file written twice within the same millisecond can be equal; the size differs here
    check('a change from outside shows at once', readFolderVars(project).vars.some((v) => v.name === 'FROM_OUTSIDE'));
    check('a reserved name is listed but marked', readFolderVars(project).vars.find((v) => v.name === 'ANTHROPIC_API_KEY')?.reserved === true);

    if (git.status === 0) {
        const r = setFolderVar(repo, 'DEPLOY_KEY', 'dk-abcdefghij');
        check('in a git repository: .env goes into the .gitignore before it is written', r.created && r.ignored && fs.readFileSync(path.join(repo, '.gitignore'), 'utf8') === '.env\n');
        fs.rmSync(envFile(repo));
        check('… and only once', !setFolderVar(repo, 'DEPLOY_KEY', 'dk-abcdefghij').ignored && fs.readFileSync(path.join(repo, '.gitignore'), 'utf8') === '.env\n');
    } else check('git is there for the test', false, git.error?.message);

    // ---- secret or not
    setFolderSecret(project, 'FROM_OUTSIDE', true);
    setFolderSecret(project, 'API_TOKEN', false);
    let now = readFolderVars(project).vars;
    check('switched by the user: one becomes a secret, one stops being one', now.find((v) => v.name === 'FROM_OUTSIDE')?.secret === true && now.find((v) => v.name === 'API_TOKEN')?.secret === false);
    setFolderSecret(project, 'API_TOKEN', true);
    check('switched back to what the name says: the choice is forgotten', !fs.readFileSync(path.join(process.env.DATA_DIR!, 'accounts', 'main', 'vault-folders.json'), 'utf8').includes('API_TOKEN'));

    // ---- for the bots
    saveVaultEntry({ id: '', name: 'DB_HOST', note: '', bots: null, value: 'account-host' });
    saveVaultEntry({ id: '', name: 'SHARED_TOKEN', note: '', bots: null, value: 'shared-0123456789' });
    const env = vaultEnv('web', project);
    check('a bot gets its folder\'s variables and the account\'s', env.API_TOKEN === 'tok-0123456789' && env.SHARED_TOKEN === 'shared-0123456789' && env.FROM_OUTSIDE === 'yes-it-is', Object.keys(env)); // gitleaks:allow
    check('the folder wins over an account entry of the same name', env.DB_HOST === 'localhost');
    check('a reserved name of the .env does not reach the engine', !('ANTHROPIC_API_KEY' in env));
    check('another folder\'s variables do not reach it', !('DEPLOY_KEY' in env) && vaultEnv('ops', repo).DEPLOY_KEY === 'dk-abcdefghij');
    check('the prompt names them once each', vaultNames('web', project).join() === 'API_TOKEN,DB_HOST,FROM_OUTSIDE,SHARED_TOKEN', vaultNames('web', project));

    // ---- redaction
    const said = 'token tok-0123456789, deploy dk-abcdefghij, host localhost, outside yes-it-is';
    check('the secrets of every bot\'s .env are blacked out, a host is not', redact(said) === 'token [vault:API_TOKEN], deploy [vault:DEPLOY_KEY], host localhost, outside [vault:FROM_OUTSIDE]', redact(said));
    setFolderVar(project, 'API_TOKEN', 'tok-new-9876543210');
    check('a value saved here is blacked out at once', redact('tok-new-9876543210') === '[vault:API_TOKEN]' && redact('tok-0123456789') === 'tok-0123456789');

    // ---- removing
    check('removed: gone from the file and from the bot', deleteFolderVar(project, 'FROM_OUTSIDE') && !read(project).includes('FROM_OUTSIDE') && !('FROM_OUTSIDE' in vaultEnv('web', project)));
    check('removing what is not there changes nothing', !deleteFolderVar(project, 'NOPE') && !deleteFolderVar(path.join(root, 'nowhere'), 'X'));
    check('a name the file cannot take is refused', fails(() => setFolderVar(project, '1BAD', 'x')) === 'name' && fails(() => setFolderVar(project, 'A B', 'x')) === 'name');
    fs.rmSync(envFile(project));
    fs.mkdirSync(envFile(project));
    check('a .env that is no file is not written over', fails(() => setFolderVar(project, 'A', 'b')) === 'link');
    fs.rmdirSync(envFile(project));
    resetVaultCache();

    // ---- frames
    check('frames: read, save and delete are checked', checkClientFrame({ type: 'vault_folder', botId: 'web' }).ok
        && checkClientFrame({ type: 'vault_folder_save', botId: 'web', name: 'A', value: 'b', secret: true }).ok
        && checkClientFrame({ type: 'vault_folder_delete', botId: 'web', name: 'A' }).ok
        && !checkClientFrame({ type: 'vault_folder_save', botId: 'web', name: '', value: 'b' }).ok);
});

fs.rmSync(root, { recursive: true, force: true });
console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks ok');
process.exit(failures ? 1 : 0);
