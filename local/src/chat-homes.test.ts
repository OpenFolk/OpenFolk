// Tests for single conversations on another machine (step 1: the record and its sync, no effect yet):
//   node local/src/chat-homes.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-chat-homes-')));
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.MACHINE_NAME = 'laptop';
process.env.ALLOWED_ROOTS = tmp;
const { chatHomeOf, folderOfChat, loadChatHomes, setChatFolder, setChatHome } = await import('./chat-homes.ts');
const { machineOfChat } = await import('./agent.ts');
const { merge, snapshot } = await import('./sync.ts');
const bots = await import('./bots.ts');
const { removeTree } = await import('./remove-tree.ts');
type Snapshot = import('../../shared/protocol.ts').Snapshot;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const later = (s: number) => new Date(Date.now() + s * 1000).toISOString();
const peer = (part: Partial<Snapshot>): Snapshot => ({ bots: [], groups: [], routines: [], deleted: {}, push: [], ...part });

const folder = path.join(tmp, 'dev');
fs.mkdirSync(folder);
const base = { role: '', model: 'default', tone: '', avatar: '', approval: 'never' as const };
// The bot lives on DESK: saved here first (only the bot's machine may save its folder), then placed there
bots.saveBot({ ...base, id: 'dev', name: 'Dev', folder, machine: 'laptop' });
const chatId = bots.createConversation('dev');
bots.saveBots(bots.loadBots().map((b) => ({ ...b, machine: 'desk' })));
const dev = () => bots.findBot('dev')!;

// Without an entry everything follows the bot, as before
check('no entry: main chat and conversation follow the bot', machineOfChat(dev(), 'dev', ['desk', 'laptop']) === 'desk' && machineOfChat(dev(), chatId, ['desk', 'laptop']) === 'desk');
check('no entry: the bot\'s folder', folderOfChat(dev(), chatId) === dev().folder && !!dev().folder, [folderOfChat(dev(), chatId), dev().folder]);
check('no entry: the bot\'s machine asleep, nobody runs it', machineOfChat(dev(), chatId, ['laptop']) === null);

// A conversation on LAPTOP: it runs there, the main chat stays with the bot
setChatHome(chatId, 'laptop');
check('moved: the conversation runs on LAPTOP', machineOfChat(dev(), chatId, ['desk', 'laptop']) === 'laptop');
check('moved: the main chat stays on DESK', machineOfChat(dev(), 'dev', ['desk', 'laptop']) === 'desk');
check('moved: LAPTOP asleep, nobody runs it (not the bot\'s machine)', machineOfChat(dev(), chatId, ['desk']) === null);
check('moved here, folder unknown: none, so the run is refused', folderOfChat(dev(), chatId) === '');
setChatFolder(chatId, path.join(tmp, 'dev-laptop'));
check('moved here: the folder found for it', folderOfChat(dev(), chatId) === path.join(tmp, 'dev-laptop'));
check('an entry for the main chat or an unknown conversation counts for nothing', chatHomeOf(dev(), 'dev', [{ id: 'dev', machine: 'laptop', updatedAt: later(0) }]) === null
    && chatHomeOf(dev(), 'dev~nothere', [{ id: 'dev~nothere', machine: 'laptop', updatedAt: later(0) }]) === null);
check('an entry naming the bot\'s own machine counts for nothing', chatHomeOf(dev(), chatId, [{ id: chatId, machine: 'desk', updatedAt: later(0) }]) === null);
check('the snapshot carries it', snapshot(false).chatHomes?.some((h) => h.id === chatId && h.machine === 'laptop') === true);

// Sync: a concurrent edit of the bot on DESK (title of another conversation) does not undo the move
const deskEdit = { ...dev(), name: 'Dev renamed', updatedAt: later(30) };
let r = merge(peer({ bots: [deskEdit] }));
check('a newer bot record from DESK keeps the conversation on LAPTOP', machineOfChat(dev(), chatId, ['desk', 'laptop']) === 'laptop' && dev().name === 'Dev renamed' && r.chatsMoved.length === 0);

// Newest per chat wins; an older entry from another machine changes nothing
r = merge(peer({ chatHomes: [{ id: chatId, machine: 'office', updatedAt: '2020-01-01T00:00:00.000Z' }] }));
check('an older entry loses', loadChatHomes().find((h) => h.id === chatId)?.machine === 'laptop' && r.chatsMoved.length === 0);
r = merge(peer({ chatHomes: [{ id: chatId, machine: '', updatedAt: later(60) }] }));
check('a newer "back with the bot" wins and is reported with the machine it had', machineOfChat(dev(), chatId, ['desk', 'laptop']) === 'desk'
    && JSON.stringify(r.chatsMoved) === JSON.stringify([{ chatId, from: 'laptop' }]), r.chatsMoved);
r = merge(peer({ chatHomes: [{ id: chatId, machine: 'office', updatedAt: later(90) }] }));
check('moved on elsewhere: reported, from its bot', machineOfChat(dev(), chatId, ['desk', 'office']) === 'office' && JSON.stringify(r.chatsMoved) === JSON.stringify([{ chatId, from: '' }]), r.chatsMoved);

// Rubbish from another machine is dropped
merge(peer({ chatHomes: [null, { id: 3 }, { id: 'x~y' }] as unknown as Snapshot['chatHomes'] }));
check('malformed entries are dropped', loadChatHomes().every((h) => typeof h.id === 'string' && typeof h.machine === 'string'));

// The conversation deleted elsewhere: its entry goes
r = merge(peer({ deleted: { [`chat:${chatId}`]: later(120) } }));
check('chat deleted: its entry is gone', !loadChatHomes().some((h) => h.id === chatId), loadChatHomes());
setChatHome('dev~other', 'office');
merge(peer({ deleted: { 'bot:dev': later(150) } }));
check('bot deleted: the entries of its chats are gone', !loadChatHomes().some((h) => h.id.startsWith('dev~')), loadChatHomes());

removeTree(tmp);
console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
