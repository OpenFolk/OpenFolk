// Tests for the folders an account is limited to on this machine (account-folders.ts, #132):  node local/src/account-folders.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-limits-'));
const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-limits-tree-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
process.env.ALLOWED_ROOTS = tree;
process.env.MACHINE_NAME = 'desk';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };
const throws = (fn: () => unknown): string => { try { fn(); return ''; } catch (e) { return (e as Error).message; } };

const { inAccount } = await import('./store.ts');
const { accountFolders, allowedRoots, saveAccountFolders } = await import('./account-folders.ts');
const { checkFolder, underAllowedRoot } = await import('./bots.ts');
const { botRoot, listFolder } = await import('./folders.ts');
const { folderFence } = await import('./folder-only.ts');
const { BotManager } = await import('./agent.ts');

const team = path.join(tree, 'team');
const shop = path.join(team, 'shop');
const privat = path.join(tree, 'privat');
for (const d of [shop, privat]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(privat, 'diary.md'), 'x');
const slashes = (p: string) => p.replace(/\\/g, '/');
const erik = <T>(fn: () => T) => inAccount('erik', fn);
const main = <T>(fn: () => T) => inAccount('main', fn);
const bot = { folder: shop };

// ---- without a limit everything is as before
check('no limit: every allowed folder', erik(() => accountFolders()) === null && erik(allowedRoots).join() === path.resolve(tree) && erik(() => underAllowedRoot(privat)));
check('no limit: no fence', erik(() => folderFence(bot, 'Read', { file_path: path.join(privat, 'diary.md') })) === null);

// ---- the owner sets it by frame, the account itself may not
type Sent = { type: string; request?: string; account?: string; folders?: string[] | null; message?: string };
const sentMain: Sent[] = [];
const sentErik: Sent[] = [];
const owner = main(() => new BotManager((f) => { sentMain.push(f as never); }));
const other = erik(() => new BotManager((f) => { sentErik.push(f as never); }));
erik(() => other.handle({ type: 'account_folders_save', account: 'erik', folders: null } as never, 'c1'));
check('the account cannot lift its own limit', sentErik.at(-1)?.type === 'error' && sentErik.at(-1)?.request === 'account_folders_save', sentErik.at(-1));
main(() => owner.handle({ type: 'account_folders_save', account: 'erik', folders: [team, team] } as never, 'c1'));
check('the owner limits it; stored once, with slashes', JSON.stringify(sentMain.at(-1)) === JSON.stringify({ type: 'account_folders', account: 'erik', folders: [slashes(team)] }), sentMain.at(-1));
main(() => owner.handle({ type: 'account_folders_save', account: 'erik', folders: [os.homedir()] } as never, 'c1'));
check('a folder outside the machine\'s allowed ones is refused, the limit stays', sentMain.at(-2)?.type === 'error' && sentMain.at(-1)?.folders?.join() === slashes(team), sentMain.slice(-2));
check('the owner itself cannot be limited', throws(() => main(() => saveAccountFolders('main', [team]))) !== '');
check('a missing folder is refused', throws(() => main(() => saveAccountFolders('erik', [path.join(tree, 'nope')]))) !== '');

// ---- what the limit does
check('folders: inside free, outside not, the owner as before', erik(() => underAllowedRoot(shop)) && !erik(() => underAllowedRoot(privat)) && !erik(() => underAllowedRoot(tree)) && main(() => underAllowedRoot(privat)));
check('a bot cannot be saved outside; the refusal names the account\'s folders only', erik(() => throws(() => checkFolder(privat))).includes('team') && erik(() => throws(() => checkFolder(shop))) === '');
check('the folder picker starts at the limit and shows nothing above', erik(() => listFolder(tree)).folder === slashes(team) && erik(() => listFolder('')).parent === undefined, erik(() => listFolder(tree)));
check('new bots go below it', erik(botRoot) === path.resolve(team));
const fence = (tool: string, input: Record<string, unknown>) => erik(() => folderFence(bot, tool, input));
check('tools: another folder inside the limit is free', fence('Read', { file_path: path.join(team, 'a.md') }) === null && fence('Bash', { command: 'ls ../' }) === null);
check('tools: outside is refused, file, search and shell', [['Read', { file_path: path.join(privat, 'diary.md') }], ['Grep', { pattern: 'x', path: privat }], ['Bash', { command: `cat "${path.join(privat, 'diary.md')}"` }], ['Bash', { command: 'cat ../../privat/diary.md' }]]
    .every(([tool, input]) => fence(tool as string, input as Record<string, unknown>) !== null));
check('tools: the account\'s uploads stay readable', fence('Read', { file_path: path.join(dir, 'accounts', 'erik', 'uploads', 'erik', 'a.png') }) === null);
check('tools: another account\'s data is outside', fence('Read', { file_path: path.join(dir, 'accounts', 'main', 'bots.json') }) !== null);
check('a bot fenced into its own folder stays there', erik(() => folderFence({ ...bot, ownFolderOnly: true }, 'Read', { file_path: path.join(team, 'a.md') })) !== null);
check('the owner\'s bots have no fence', main(() => folderFence(bot, 'Read', { file_path: path.join(privat, 'diary.md') })) === null);

// ---- a link inside the limit pointing out counts as outside
let linked = false;
try { fs.symlinkSync(privat, path.join(team, 'link'), 'junction'); linked = true; } catch { console.log('skip   a link pointing outside (no right to create one)'); }
if (linked) check('a link pointing out of the limit is outside', !erik(() => underAllowedRoot(path.join(team, 'link'))));

// ---- a bot whose folder is outside does not run any more, and its files are not handed out
const { saveBots } = await import('./bots.ts');
const { readFile } = await import('./files.ts');
erik(() => saveBots([{ id: 'old', name: 'Old', folder: slashes(privat), machine: 'desk', role: '', approval: 'risky', createdAt: '', updatedAt: '' } as never]));
check('its files are not handed out', erik(() => throws(() => readFile(path.join(privat, 'diary.md')))) !== '');
erik(() => other.handle({ type: 'send', botId: 'old', chatId: 'old', text: 'hello', cid: 'x1' } as never, 'c1'));
await new Promise((r) => setTimeout(r, 300));
check('a message to it is answered with why it does not run', sentErik.some((f) => f.type === 'error' && f.message?.includes('team')), sentErik.map((f) => `${f.type} ${f.message ?? ''}`).slice(-8));

// ---- none, all again, and an unreadable file
main(() => saveAccountFolders('erik', []));
check('no folder chosen: nowhere', !erik(() => underAllowedRoot(shop)) && erik(botRoot) === '');
main(() => saveAccountFolders('erik', null));
check('lifted: every allowed folder again', erik(() => accountFolders()) === null && erik(() => underAllowedRoot(privat)));
main(() => saveAccountFolders('erik', [team]));
fs.writeFileSync(path.join(dir, 'account-folders.json'), '{ broken');
check('an unreadable file closes, it does not open', !erik(() => underAllowedRoot(shop)) && main(() => underAllowedRoot(privat)) && throws(() => main(() => saveAccountFolders('erik', null))) !== '');

main(() => owner.close());
erik(() => other.close());
for (const d of [dir, tree]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(failures ? `${failures} failure(s)` : 'all good');
process.exit(failures ? 1 : 0);
