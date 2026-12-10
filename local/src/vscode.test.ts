// Tests for the VS Code sessions (list, transcript, following live):  node local/src/vscode.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { removeTree } from './remove-tree.ts';

process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vscode-'));
// The Claude folder depends on the current account; the real local/data may hold several
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-vscode-data-'));
process.env.ROUTINES_FILE ??= 'off';
const { Watcher, Transcript, workingFrom, lastTextFrom, clean, originFrom, projectDir, projectName, listMachineSessions, listVscodeSessions, showSessionToIde, transcriptStoreError, transcriptPath } = await import('./vscode.ts');
type HistoryPart = import('./vscode.ts').HistoryPart;

let failures = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}`); if (!ok) failures++; };

// Resolved like the SDK's listSessions does; a temp folder under an 8.3 short name (CI runners) would differ
const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-project-')));
const VS = { entrypoint: 'claude-vscode', promptSource: 'sdk', turnOrigin: 'human', cwd: folder };
let n = 0;
const ts = () => new Date(Date.UTC(2026, 9, 8, 10, 0, n++)).toISOString();
const user = (text: unknown, extra: Record<string, unknown> = {}) => ({ type: 'user', uuid: `u${n}`, timestamp: ts(), ...VS, message: { role: 'user', content: text }, ...extra });
const answer = (content: unknown[], stop: string | null, extra: Record<string, unknown> = {}) => ({ type: 'assistant', uuid: `a${n}`, timestamp: ts(), ...VS, message: { role: 'assistant', content, stop_reason: stop }, ...extra });
const result = (id: string, text: string, isError = false) => user([{ type: 'tool_result', tool_use_id: id, content: text, is_error: isError }]);

// ---- clean
check('clean: system-reminder and IDE additions removed', clean('<ide_opened_file>File a.ts</ide_opened_file>Hello<system-reminder>x</system-reminder>') === 'Hello');
check('clean: command as /name args', clean('<command-message>m</command-message>\n<command-name>/model</command-name>\n<command-args>opus</command-args>') === '/model opus');
check('clean: output of local commands empty', clean('<local-command-stdout>Set model</local-command-stdout>') === '');
check('clean: pasted text without markers', clean('<pasted_content id="1a">\nText\n</pasted_content> too') === 'Text\n too');
check('clean: shell input', clean('<bash-input>git status</bash-input>') === '! git status');

// ---- Origin
check('origin: VS Code', originFrom([{ type: 'attachment' }, user('hi')]) === 'vscode');
check('origin: bot with inherited claude-vscode', originFrom([user('hi', { turnOrigin: 'sdk', promptSource: 'sdk' })]) === null);
check('origin: terminal', originFrom([user('hi', { entrypoint: 'cli' })]) === 'terminal');
check('origin: older VS Code session without details', originFrom([user('hi', { promptSource: undefined, turnOrigin: undefined })]) === 'vscode');
check('origin: older bot without turnOrigin', originFrom([user('hi', { entrypoint: 'sdk-ts', turnOrigin: undefined })]) === null);
check('origin: meta message does not count', originFrom([user('x', { isMeta: true, turnOrigin: 'sdk' }), user('hi')]) === 'vscode');
check('origin: no message yet', originFrom([{ type: 'queue-operation' }]) === undefined);

// ---- Transcript
const lines = [
    { type: 'queue-operation', operation: 'enqueue' },
    user('<ide_opened_file>x</ide_opened_file>Count the files'),
    answer([{ type: 'thinking', thinking: '' }], null),
    answer([{ type: 'text', text: 'Counting.' }], null),
    answer([{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls | wc -l', description: 'Count files' } }], 'tool_use'),
    result('t1', '22'),
    answer([{ type: 'text', text: 'There are **22**.' }], 'end_turn'),
    user('An image', { isMeta: true }),
    user([{ type: 'text', text: 'And here?' }, { type: 'image', source: {} }]),
    answer([{ type: 'tool_use', id: 't2', name: 'Read', input: { file_path: 'C:/a.ts' } }], 'tool_use'),
    { type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'Subagent' }], stop_reason: 'end_turn' } },
];
const t = new Transcript();
for (const z of lines) t.line(z);
const e = t.entries;
check('transcript: 4 entries (question, answer, question, answer)', e.length === 4 && e.map((x) => x.role).join() === 'user,assistant,user,assistant');
check('transcript: IDE addition removed', e[0].text === 'Count the files' && e[0].from === 'me');
check('transcript: text and tool in one answer', e[1].text === 'Counting.\n\nThere are **22**.' && e[1].tools?.length === 1);
check('transcript: tool with result', e[1].tools?.[0].summary === 'Count files' && e[1].tools?.[0].ok === true && e[1].tools?.[0].result === '22');
check('transcript: image noted, meta skipped', e[2].text === 'And here?\n\n🖼 one image');
check('transcript: subagent skipped, tool running', e[3].text === '' && e[3].tools?.[0].ok === undefined && t.working);
check('transcript: result reports the answer\'s index', t.line(result('t2', 'content', true)) === 3 && e[3].tools?.[0].ok === false);
check('transcript: end of the turn', t.line(answer([{ type: 'text', text: 'Done.' }], 'end_turn')) === 3 && !t.working);
check('transcript: interruption as a note', t.line(user([{ type: 'text', text: '[Request interrupted by user]' }])) === 4 && e[4].role === 'event' && !t.working);

check('workingFrom: tool open', workingFrom([user('a'), answer([{ type: 'tool_use', id: 'x', name: 'Bash', input: {} }], 'tool_use')]));
check('workingFrom: done', !workingFrom([user('a'), answer([{ type: 'text', text: 'x' }], 'end_turn'), answer([], null)]));
check('lastTextFrom: the text of the answer, not an empty step after it', lastTextFrom([user('a'), answer([{ type: 'text', text: 'Done, all green' }], 'end_turn'), answer([], null)]) === 'Done, all green');
check('lastTextFrom: the message of the user when it is the last', lastTextFrom([answer([{ type: 'text', text: 'x' }], 'end_turn'), user('One more thing')]) === 'One more thing');
check('workingFrom: question asked', workingFrom([answer([{ type: 'text', text: 'x' }], 'end_turn'), user('new')]));

// ---- List
const project = projectDir(folder);
fs.mkdirSync(project, { recursive: true });
const jsonl = (zs: unknown[]) => zs.map((z) => JSON.stringify(z)).join('\n') + '\n';
const ID_VS = '11111111-1111-4111-8111-111111111111';
const ID_BOT = '22222222-2222-4222-8222-222222222222';
const ID_INHERITED = '33333333-3333-4333-8333-333333333333';
const withId = (id: string, zs: Record<string, unknown>[]) => zs.map((z) => ({ ...z, sessionId: id }));
fs.writeFileSync(transcriptPath(folder, ID_VS), jsonl(withId(ID_VS, [user('Build the list'), answer([{ type: 'text', text: 'Sure.' }], 'end_turn'), { type: 'ai-title', aiTitle: 'Build list', sessionId: ID_VS }])));
fs.writeFileSync(transcriptPath(folder, ID_BOT), jsonl(withId(ID_BOT, [user('Bot job', { entrypoint: 'sdk-ts', turnOrigin: 'sdk', promptSource: 'sdk' })])));
fs.writeFileSync(transcriptPath(folder, ID_INHERITED), jsonl(withId(ID_INHERITED, [user('Bot from VS Code terminal', { turnOrigin: 'sdk', promptSource: 'sdk' })])));
const list = await listVscodeSessions(folder, new Set());
check('list: only the real VS Code session', list.length === 1 && list[0].id === ID_VS);
check('list: title, first message, origin, done', list[0]?.title === 'Build list' && list[0]?.firstPrompt === 'Build the list' && list[0]?.origin === 'vscode' && !list[0]?.working);
check('list: bots\' sessions excluded', (await listVscodeSessions(folder, new Set([ID_VS]))).length === 0);
let invalid = false;
try { transcriptPath(folder, '../../secret'); } catch { invalid = true; }
check('transcriptPath: only UUIDs', invalid);

// ---- Subfolders: sessions from `claude` in a subfolder belong to it, unless another bot covers it more precisely
const sub = path.join(folder, 'backend');
const otherBot = path.join(folder, 'other');
const neighbour = folder + '-old'; // same beginning of the project name, but not a subfolder
const ID_SUB = '44444444-4444-4444-8444-444444444444';
const ID_OTHER = '55555555-5555-4555-8555-555555555555';
const ID_NEIGHBOUR = '66666666-6666-4666-8666-666666666666';
for (const [cwd, id, text] of [[sub, ID_SUB, 'In the backend'], [otherBot, ID_OTHER, 'With the other bot'], [neighbour, ID_NEIGHBOUR, 'Neighbour']] as const) {
    fs.mkdirSync(projectDir(cwd), { recursive: true });
    fs.writeFileSync(transcriptPath(cwd, id), jsonl(withId(id, [user(text, { entrypoint: 'cli', cwd }), answer([{ type: 'text', text: 'ok' }], 'end_turn', { cwd })])));
}
const withSub = await listVscodeSessions(folder, new Set(), [folder, otherBot]);
const subEntry = withSub.find((s) => s.id === ID_SUB);
check('subfolder: session from the subfolder included, with folder and origin terminal',
    subEntry?.folder === sub.replace(/\\/g, '/') && subEntry?.origin === 'terminal');
check('subfolder: session in the bot folder without folder', withSub.find((s) => s.id === ID_VS)?.folder === undefined);
check('subfolder: folder of another bot and neighbour folder not', !withSub.some((s) => s.id === ID_OTHER || s.id === ID_NEIGHBOUR));

// ---- Machine-wide: every folder, each session with its folder, the bots' sessions and the excluded ones not
const all = await listMachineSessions(new Set([ID_NEIGHBOUR]));
const slash = (p: string) => p.replace(/\\/g, '/');
check('machine-wide: sessions of every folder, newest first', [ID_VS, ID_SUB, ID_OTHER].every((id) => all.some((s) => s.id === id))
    && all.every((s, i) => i === 0 || all[i - 1].lastModified >= s.lastModified));
check('machine-wide: each with its folder', all.find((s) => s.id === ID_VS)?.folder === slash(folder) && all.find((s) => s.id === ID_SUB)?.folder === slash(sub)
    && all.find((s) => s.id === ID_OTHER)?.folder === slash(otherBot));
check('machine-wide: bots\' and excluded sessions missing', !all.some((s) => s.id === ID_BOT || s.id === ID_INHERITED || s.id === ID_NEIGHBOUR));

// ---- Bot folder behind a junction or symlink: Claude Code names the transcript folder after the resolved path
const link = folder + '-link';
fs.symlinkSync(folder, link, 'junction');
check('junction: same transcript folder as the real path', projectDir(link) === projectDir(folder));
const viaLink = await listVscodeSessions(link, new Set(), [link]);
check('junction: the sessions are found', viaLink.some((s) => s.id === ID_VS) && viaLink.find((s) => s.id === ID_VS)?.folder === undefined);
check('junction: subfolder sessions too, other bot given as real path still excluded',
    viaLink.some((s) => s.id === ID_SUB) && (await listVscodeSessions(link, new Set(), [link, otherBot])).every((s) => s.id !== ID_OTHER));

// ---- Long paths: cut at 200 characters plus a hash of the full path, as Claude Code does it
const long = path.join(folder, 'x'.repeat(120), 'y'.repeat(120));
const longName = projectName(long);
check('long path: 200 characters, then a hash', longName.length > 200 && longName.slice(0, 200) === path.resolve(long).replace(/[^a-zA-Z0-9]/g, '-').slice(0, 200)
    && /^-[0-9a-z]+$/.test(longName.slice(200)));
check('long path: the hash tells two paths apart', projectName(long + 'z') !== longName && projectName(long + 'z').slice(0, 200) === longName.slice(0, 200));
// The cross-check: the SDK's listSessions finds a session stored under our name for the long path
const ID_LONG = '77777777-7777-4777-8777-777777777777';
fs.mkdirSync(projectDir(long), { recursive: true });
fs.writeFileSync(transcriptPath(long, ID_LONG), jsonl(withId(ID_LONG, [user('Long path'), answer([{ type: 'text', text: 'ok' }], 'end_turn')])));
check('long path: the SDK finds the session under this name', (await listVscodeSessions(long, new Set())).some((s) => s.id === ID_LONG));

// ---- CLAUDE_CODE_PROJECT_DIR_NAME replaces the name (only a plain one, only with CLAUDE_CONFIG_DIR)
process.env.CLAUDE_CODE_PROJECT_DIR_NAME = 'fixed-name';
check('override: plain name taken', projectName(folder) === 'fixed-name');
process.env.CLAUDE_CODE_PROJECT_DIR_NAME = '../escape';
check('override: not a plain name, ignored', projectName(folder) === projectName(link) && projectName(folder) !== '../escape');
delete process.env.CLAUDE_CODE_PROJECT_DIR_NAME;

// ---- Following live
const parts: { part: HistoryPart; cid: string }[] = [];
const m = new Watcher((part, cid) => parts.push({ part, cid }));
const file = transcriptPath(folder, ID_VS);
m.openFor('c1', file, ID_VS);
check('watch: everything from 0 on open', parts.length === 1 && parts[0].part.from === 0 && parts[0].part.entries.length === 2);
m.openFor('c2', file, ID_VS);
check('watch: second browser gets the same state', parts.length === 2 && parts[1].cid === 'c2');
// half line: report nothing yet, only once it is complete
const newLine = JSON.stringify(user('One more question'));
fs.appendFileSync(file, newLine.slice(0, 20));
await new Promise((r) => setTimeout(r, 1600));
check('watch: cut line waits', parts.length === 2);
fs.appendFileSync(file, newLine.slice(20) + '\n');
await new Promise((r) => setTimeout(r, 1600));
const fresh = parts.slice(2);
check('watch: new message to both browsers', fresh.length === 2 && fresh.every((x) => x.part.from === 2 && x.part.entries.length === 1 && x.part.entries[0].text === 'One more question' && x.part.working));
m.close('c1');
fs.appendFileSync(file, JSON.stringify(answer([{ type: 'text', text: 'Answer' }], 'end_turn')) + '\n');
await new Promise((r) => setTimeout(r, 1600));
const after = parts.slice(4);
check('watch: closed browser gets nothing more', after.length === 1 && after[0].cid === 'c2' && after[0].part.from === 3 && !after[0].part.working);
m.close('c2', ID_VS);
check('last: entries from the file', Watcher.last(file, 2).map((x) => x.text).join('|') === 'One more question|Answer');

// ---- Branch off: new file with the history, the original stays unchanged
const { forkSession } = await import('@anthropic-ai/claude-agent-sdk');
const before = fs.readFileSync(file, 'utf8');
const { sessionId: branch } = await forkSession(ID_VS, { dir: folder, title: 'Test (OpenFolk)' });
const branchFile = transcriptPath(folder, branch);
check('branch: new session id with its own file', branch !== ID_VS && fs.existsSync(branchFile));
check('branch: history copied', Watcher.last(branchFile, 10).map((x) => x.text).join('|') === 'Build the list|Sure.|One more question|Answer');
check('branch: original unchanged', fs.readFileSync(file, 'utf8') === before);

// ---- Transcript store: link to a drive that is not mounted
const realStore = process.env.CLAUDE_CONFIG_DIR!;
check('store: normal folder is fine', transcriptStoreError() === null);
const home2 = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-store-'));
process.env.CLAUDE_CONFIG_DIR = home2;
check('store: missing folder is fine', transcriptStoreError() === null);
const target = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-drive-'));
fs.symlinkSync(target, path.join(home2, 'projects'), 'junction');
check('store: reachable link is fine', transcriptStoreError() === null);
removeTree(target);
check('store: dangling link is reported', transcriptStoreError()?.includes('not reachable') === true);
process.env.CLAUDE_CONFIG_DIR = realStore;
removeTree(home2);

// ---- A bot's session for the IDE: the extension lists none whose deciding `entrypoint` is one of the SDK's
const { listSessions } = await import('@anthropic-ai/claude-agent-sdk');
const listed = async (id: string) => (await listSessions({ dir: folder, includeWorktrees: false, includeProgrammatic: false })).some((x) => x.sessionId === id);
const ID_HAND = '88888888-8888-4888-8888-888888888888';
const botLines = withId(ID_HAND, [user('Bot job', { entrypoint: 'sdk-ts', turnOrigin: 'sdk', promptSource: 'sdk' }), answer([{ type: 'text', text: 'Done.' }], 'end_turn', { entrypoint: 'sdk-ts' })]);
fs.writeFileSync(transcriptPath(folder, ID_HAND), jsonl(botLines));
const sizeBefore = fs.statSync(transcriptPath(folder, ID_HAND)).size;
check('ide: a bot\'s session is not in the extension\'s list', !(await listed(ID_HAND)));
check('ide: made visible', showSessionToIde(folder, ID_HAND));
const marked = fs.readFileSync(transcriptPath(folder, ID_HAND), 'utf8');
check('ide: only the first entry changed, in place', marked.length === sizeBefore && marked.split('"entrypoint":"ide-ts"').length === 2 && marked.split('"entrypoint":"sdk-ts"').length === 2
    && marked.split('\n').filter(Boolean).every((l) => { try { JSON.parse(l); return true; } catch { return false; } }));
check('ide: now in the extension\'s list', await listed(ID_HAND));
check('ide: a second time changes nothing', !showSessionToIde(folder, ID_HAND) && fs.readFileSync(transcriptPath(folder, ID_HAND), 'utf8') === marked);
check('ide: a session from VS Code stays as it is', !showSessionToIde(folder, ID_VS));
check('ide: no transcript, no error', !showSessionToIde(folder, '55555555-5555-4555-8555-555555555555'));
// A head without any entry (one huge first line): the last entry of the tail decides
const ID_HEADLESS = '99999999-9999-4999-8999-999999999999';
fs.writeFileSync(transcriptPath(folder, ID_HEADLESS), jsonl(withId(ID_HEADLESS, [{ type: 'queue-operation', content: 'x'.repeat(70000) }, ...botLines.map((l) => ({ ...l, sessionId: ID_HEADLESS })), { type: 'last-prompt', lastPrompt: 'Bot job' }, { type: 'custom-title', customTitle: 'Bot job' }])));
const hiddenBefore = !(await listed(ID_HEADLESS));
check('ide: without an entry in the head the last one of the tail', hiddenBefore && showSessionToIde(folder, ID_HEADLESS)
    && /"entrypoint":"sdk-ts".*\n.*"entrypoint":"ide-ts"/.test(fs.readFileSync(transcriptPath(folder, ID_HEADLESS), 'utf8')) && await listed(ID_HEADLESS));

removeTree(process.env.CLAUDE_CONFIG_DIR!);
// A junction on Windows goes with rmdir, a symlink elsewhere only with unlink
try { fs.unlinkSync(link); } catch { fs.rmdirSync(link); }
removeTree(folder);
removeTree(neighbour);
console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
