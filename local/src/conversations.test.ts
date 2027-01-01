// Tests for several conversations per bot:  node local/src/conversations.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-conversations-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = path.resolve(import.meta.dirname, '..', '..');
const bots = await import('./bots.ts');
const { allChats, readHistory, appendEntry } = await import('./history.ts');
const { merge, mergeChatHistory } = await import('./sync.ts');
const { titleFrom } = await import('./agent.ts');
const { botIdOf, isConversation } = await import('../../shared/protocol.ts');

let failures = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}`); if (!ok) failures++; };

check('botIdOf: main chat', botIdOf('skool') === 'skool');
check('botIdOf: conversation', botIdOf('skool~a1b2c3d4') === 'skool');
check('isConversation', isConversation('skool~a1') && !isConversation('skool') && !isConversation('g:team'));

const bot = bots.saveBot({ id: 'test', name: 'Test', role: '', folder: path.resolve(import.meta.dirname, '..', '..'), model: 'default', tone: '', avatar: '', approval: 'never', machine: '' });
const chatId = bots.createConversation(bot.id);
check('create: chatId bot~hex', /^test~[0-9a-f]{8}$/.test(chatId));
check('create: stored without title', bots.findConversation(chatId)?.title === '');
const second = bots.createConversation(bot.id);
check('two conversations, different ids', second !== chatId && bots.findBot('test')!.conversations!.length === 2);

bots.renameConversation(chatId, '  Web store release  ');
check('rename: trimmed', bots.findConversation(chatId)?.title === 'Web store release');

// Editing in the editor must not lose the conversations
bots.saveBot({ ...bot, name: 'Test 2' });
check('editor save keeps conversations', bots.findBot('test')!.conversations!.length === 2);

// The voice for reading aloud: chosen, kept by an app without the field, back to guessing with ''
bots.saveBot({ ...bot, voice: 'male' });
check('voice chosen', bots.findBot('test')!.voice === 'male');
bots.saveBot({ ...bot, voice: undefined });
check('an app without the field leaves the voice', bots.findBot('test')!.voice === 'male');
bots.saveBot({ ...bot, voice: '' as never });
check('empty: no voice, the web app guesses', bots.findBot('test')!.voice === undefined);

// Session ids per conversation separate from the main chat
bots.setSessionId('test', 'main-1');
bots.setSessionId(chatId, 'side-1');
check('session ids separate', bots.readSessionId('test') === 'main-1' && bots.readSessionId(chatId) === 'side-1' && bots.findBot('test')!.sessionId === 'main-1');

// Model: the main chat switches the bot, a conversation only itself; the sessions stay
const { BotSession } = await import('./session.ts');
const sessionOf = (key: string) => new BotSession(bots.findBot('test')!, {} as never, key);
bots.setModel('test', 'fable');
check('model in the main chat sets the bot\'s', bots.findBot('test')!.model === 'fable');
check('conversation without its own model follows the bot', sessionOf(chatId).model === 'fable' && sessionOf('test').model === 'fable');
bots.setModel(chatId, 'haiku');
check('conversation with its own model', sessionOf(chatId).model === 'haiku' && bots.findBot('test')!.model === 'fable');
bots.setModel('test', 'default');
check('default means: no setting for the CLI', sessionOf('test').model === undefined && sessionOf(chatId).model === 'haiku');
// the Pro plan has no Fable (2026-12-30): a chat set to it starts on Opus, and so does a default of Claude's settings
{
    const { writeJson } = await import('./store.ts');
    const list = [{ value: 'opus', resolvedModel: 'claude-opus-5-6', displayName: 'Opus 5.6' }, { value: 'fable', resolvedModel: 'claude-fable-5-2', displayName: 'Fable 5.2' }];
    const claudeDir = process.env.CLAUDE_CONFIG_DIR;
    process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-pro-'));
    fs.writeFileSync(path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json'), JSON.stringify({ model: 'fable' }));
    writeJson('models.json', list.map((m) => (m.value === 'fable' ? { ...m, locked: 'pro' } : m)));
    check('Pro: a default of Claude\'s settings on Fable starts on Opus', sessionOf('test').model === 'opus');
    bots.setModel('test', 'fable');
    check('Pro: a bot set to Fable starts on Opus, another model stays', sessionOf('test').model === 'opus' && sessionOf(chatId).model === 'haiku');
    writeJson('models.json', list);
    check('after the upgrade it is Fable', sessionOf('test').model === 'fable');
    bots.setModel('test', 'default');
    if (claudeDir === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = claudeDir;
}
// Claude switched off on this machine (the desktop setup's "start for free"): a chat set to Claude runs on the engine that is on
const machine = await import('./machine-settings.ts');
machine.saveMachineSettings({ disabledEngines: ['claude', 'codex', 'cursor', 'copilot', 'antigravity'] });
check('Claude off: a chat on Claude runs on the engine that is on', sessionOf('test').engine === 'opencode' && sessionOf(chatId).engine === 'opencode');
machine.saveMachineSettings({ disabledEngines: ['codex'] });
check('Claude on: the chat keeps Claude', sessionOf('test').engine === 'claude' && sessionOf('test').model === undefined && sessionOf(chatId).model === 'haiku');
machine.saveMachineSettings({ disabledEngines: [] });
check('model switch keeps the sessions', bots.readSessionId('test') === 'main-1' && bots.readSessionId(chatId) === 'side-1');
bots.saveBot({ ...bot, name: 'Test 2', model: 'opus' });
check('changing the model in the editor keeps the sessions', bots.readSessionId('test') === 'main-1' && bots.readSessionId(chatId) === 'side-1');
check('editor save keeps the conversation\'s model', bots.findBot('test')!.conversations!.find((c) => chatId.endsWith(c.id))?.model === 'haiku');
let invalid = false;
try { bots.setModel('test', 'opus; rm -rf'); } catch { invalid = true; }
check('invalid model rejected', invalid && bots.findBot('test')!.model === 'opus');

// Each session knows which chat it is from its start (Claude's system prompt, the other engines' instructions)
type Inner = { bot: unknown; options(): { systemPrompt: { append: string; snapshot?: boolean } }; engineStart(e: string): { instructions: string }; renamedNote(): string; promptNote(): string };
const stub = { tools: () => undefined, engineTools: () => [] };
const inner = (key: string) => new BotSession(bots.findBot('test')!, stub as never, key) as unknown as Inner;
const side = inner(chatId);
check('a conversation knows its name and id', side.options().systemPrompt.append.includes(`This is your conversation "Web store release" (${chatId}), not your main chat`));
check('the main chat knows it is the main chat', inner('test').options().systemPrompt.append.includes('This is your main chat (test)'));
check('… on the other engines too', inner(chatId).engineStart('codex').instructions.includes(`"Web store release" (${chatId})`) && inner('test').engineStart('cursor').instructions.includes('This is your main chat (test)'));
// Claude keeps the prompt it recorded (snapshot): what changed since reaches it in front of the next message, once
check('Claude records its prompt, the chat\'s lines last', side.options().systemPrompt.snapshot === true && side.options().systemPrompt.append.trimEnd().endsWith('list_conversations shows the current name.'));
check('not renamed: nothing in front of the next message', side.promptNote() === '' && side.renamedNote() === '');
bots.renameConversation(chatId, 'Release 3.2');
side.bot = bots.findBot('test')!;
check('renamed: the next message says the new name, once', side.promptNote() === '[This conversation is now called "Release 3.2".]' && side.promptNote() === '');
check('a new start of the process keeps the record: nothing told twice', side.options().systemPrompt.append.includes('"Release 3.2"') && side.promptNote() === '' && side.renamedNote() === '');
bots.saveBot({ ...bots.findBot('test')!, tone: 'Always answer in rhymes.' });
side.bot = bots.findBot('test')!;
const changed = side.promptNote();
check('changed instructions: the new paragraph in front of the next message, once', changed.includes('Parts of your instructions changed') && changed.includes('Always answer in rhymes.') && !changed.includes('is now called') && side.promptNote() === '');
bots.saveBot({ ...bots.findBot('test')!, tone: '' });
side.bot = bots.findBot('test')!;
check('removed instructions: said without the old text', side.promptNote().includes('were removed'));
// another engine keeps the instructions of its first message: renamedNote as before
const other = inner(chatId);
other.engineStart('codex');
bots.renameConversation(chatId, 'Release 3.3');
other.bot = bots.findBot('test')!;
check('another engine: the rename note as before', other.renamedNote() === '[This conversation is now called "Release 3.3".]');
bots.renameConversation(chatId, 'Web store release');

// History: the file keeps the '~', allChats returns the chatId
appendEntry(chatId, { role: 'user', text: 'hello', ts: '2026-10-08T05:00:00Z', from: 'me' });
check('history of the conversation separate', readHistory(chatId).length === 1 && readHistory('test').length === 0);
check('allChats returns the conversation\'s chatId', allChats().includes(chatId));

const title = titleFrom('Please check the web store upload for version 3.2 and report back with the result');
check('titleFrom: cut at a word boundary', title.length <= 42 && title.endsWith(' …') && !title.includes('result'));
check('titleFrom: short text unchanged', titleFrom('Short and sweet') === 'Short and sweet');
check('titleFrom: first non-empty line', titleFrom('\n\nLine one\nLine two') === 'Line one');

const { titleFromKeywords, titlePrompt } = await import('./title.ts');
check('keywords: with separator', titleFromKeywords({ keywords: ['Web store', 'Version 3.2'] }) === 'Web store · Version 3.2');
check('keywords: one alone is a title', titleFromKeywords({ keywords: ['Relay login'] }) === 'Relay login');
check('keywords: at most two', titleFromKeywords({ keywords: ['Web', 'Upload', 'Store'] }) === 'Web · Upload');
check('keywords: quotes, period and duplicates removed', titleFromKeywords({ keywords: ['„Relay“', 'relay', 'Login.'] }) === 'Relay · Login');
const long = titleFromKeywords({ keywords: ['Conversationheadlines', 'Keywordassignment', 'Messenger-Frontend', 'Haiku'] });
check('keywords: cut at the end, at most 28 characters', long.length <= 28 && long.startsWith('Conversationheadlines'));
check('keywords: unusable answer gives empty', titleFromKeywords(undefined) === '' && titleFromKeywords({ keywords: [' ', 3] }) === '');
check('title prompt without voice message head', !titlePrompt('🎤 Voice message\nHello world').includes('🎤') && titlePrompt('Hello world').includes('Hello world'));

bots.setSessionId(second, 'sess-two');
bots.archiveConversation(second, true);
const archived = bots.findBot('test')!.conversations!.find((c) => second.endsWith(c.id))!;
check('archive: stays, with time', !!archived.archived && !!bots.findConversation(second));
check('archive: session id stays for restoring', bots.readSessionId(second) === 'sess-two');
bots.archiveConversation(second, false);
check('restore: no longer archived', bots.findBot('test')!.conversations!.find((c) => second.endsWith(c.id))!.archived === undefined);

bots.removeConversation(second);
check('delete: only this one removed', bots.findBot('test')!.conversations!.length === 1 && !bots.findConversation(second));
check('delete: session id dropped', bots.readSessionId(second) === undefined);

// Sync: deleted on the other machine → history gone here, and it does not come back
const result = merge({ bots: [], groups: [], routines: [], deleted: { [`chat:${chatId}`]: new Date().toISOString() }, push: [], history: {} });
check('sync reports the deleted conversation', result.chatsDeleted.includes(chatId));
check('sync deletes the history', readHistory(chatId).length === 0);
merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], history: { [chatId]: [{ id: 'x', role: 'user', text: 'old', ts: '2026-10-08T05:00:00Z' }] } });
check('deleted conversation does not come back', readHistory(chatId).length === 0);
const alive = bots.createConversation(bot.id);
merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], history: { [alive]: [{ id: 'y', role: 'user', text: 'new', ts: '2026-10-08T05:00:00Z' }] } });
check('history of a conversation is synced', readHistory(alive).length === 1);
// a single entry the other machine records comes without the rest of a snapshot (mergeChatHistory): the same rules
check('an entry for the deleted conversation does not bring it back either', !mergeChatHistory(chatId, [{ id: 'x2', role: 'user', text: 'old', ts: '2026-10-08T05:01:00Z' }]) && readHistory(chatId).length === 0);
check('an entry for a conversation arrives, once', mergeChatHistory(alive, [{ id: 'y2', role: 'user', text: 'newer', ts: '2026-10-08T05:01:00Z' }]) && !mergeChatHistory(alive, [{ id: 'y2', role: 'user', text: 'newer', ts: '2026-10-08T05:01:00Z' }])
    && readHistory(alive).map((e) => e.id).join() === 'y,y2');
check('an entry for something that is no chat is left out', !mergeChatHistory('../evil', [{ id: 'z', role: 'user', text: 'x', ts: '2026-10-08T05:01:00Z' }]) && !mergeChatHistory(alive, 'nonsense'));

// The app chooses the id to open the new chat at once; the machine takes it, a second request gives the same chat
const own = bots.saveBot({ id: 'own', name: 'Own', role: '', folder: path.resolve(import.meta.dirname, '..', '..'), model: 'default', tone: '', avatar: '', approval: 'never', machine: '' });
check('create: the id the app chose', bots.createConversation(own.id, 'c0ffee01') === 'own~c0ffee01');
check('create: same id again, no second chat', bots.createConversation(own.id, 'c0ffee01') === 'own~c0ffee01' && bots.findBot('own')!.conversations!.length === 1);
const odd = bots.createConversation(own.id, '../x');
check('create: an id of another form is not taken', /^own~[0-9a-f]{8}$/.test(odd) && odd !== 'own~c0ffee01');

if (failures) process.exit(1);
console.log('all tests passed');
