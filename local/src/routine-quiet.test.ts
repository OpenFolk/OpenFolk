// Tests for less noise from routines (wishes of the user, 2026-12-27):  node local/src/routine-quiet.test.ts
// A run its bot ends with nothing_new leaves one line and no push; a routine with `ownChat` reports in a chat of its own,
// whose session each run starts anew; routines that end in the quiet hours come in one message at their end.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-quiet-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-quiet-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { loadRoutines, saveRoutine, saveRoutines, copyRoutines, deleteRoutine } = await import('./routines.ts');
const { BotManager } = await import('./agent.ts');
const { BotSession, newTurn } = await import('./session.ts');
const { botTools } = await import('./bot-tools.ts');
const { checkClientFrame } = await import('./frames.ts');
const { renderRoutinesFile, takeRoutinesFile } = await import('./routines-file.ts');
const { digestOf, inQuietHours, quietHoursEnded } = await import('./routine-digest.ts');
const { routineNote } = await import('./todos.ts');
const { loadNotifications } = await import('./notifications.ts');
const { readVisible } = await import('./history.ts');
const { loadSettings, saveSettings } = await import('./settings.ts');
import type { Bot, Routine } from '../../shared/protocol.ts';
import type { Turn, TurnResult } from './session.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};

const ada = bots.saveBot({ role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'workstation', id: 'ada', name: 'Ada', model: 'opus' });
const input = { id: '', botId: 'ada', name: 'Report', cron: '0 8 * * *', prompt: 'Summarize the inbox.', enabled: true };
const routine = (id: string) => loadRoutines().find((r) => r.id === id)!;

type Inner = {
    toolHost: unknown; updateAgents: (o: string[]) => void; runRoutine: (r: Routine) => void; push: (n: { title: string; body: string }, kind: string, chatId: string) => void;
    session: (bot: Bot, chatId: string, key?: string) => InstanceType<typeof BotSession>; sessions: Map<string, InstanceType<typeof BotSession>>;
    freshenBeforeTurn: () => null; send: (f: Record<string, unknown>) => void; done: (s: unknown, turn: Turn, e: TurnResult) => void;
    digestTick: (now: Date) => void; digestFrom: number; approval: (...a: unknown[]) => Promise<unknown>;
};
const m = new BotManager(() => undefined) as unknown as Inner;
m.updateAgents(['workstation']);
m.freshenBeforeTurn = () => null;
const frames: Record<string, unknown>[] = [];
m.send = (f) => { frames.push(f); };
const pushes: { title: string; body: string; kind: string }[] = [];
m.push = (n, kind) => { pushes.push({ ...n, kind }); };

// A session without an engine: it takes the turn and holds it until the test ends it
const realSession = m.session.bind(m);
let running: { s: InstanceType<typeof BotSession>; turn: Turn } | undefined;
m.session = (bot, chatId, key) => {
    const s = realSession(bot, chatId, key);
    s.send = (turn) => {
        running = { s, turn };
        Object.defineProperty(s, 'currentTurn', { value: turn, configurable: true });
    };
    return s;
};
const start = (r: Routine) => {
    running = undefined;
    m.runRoutine(r);
    return running!;
};
const end = (x: { s: InstanceType<typeof BotSession>; turn: Turn }, e: Partial<TurnResult> = {}) => {
    const result = { text: 'All done.', tools: [], attachments: [], durationMs: 1, costUsd: 0, ...e } as TurnResult;
    Object.defineProperty(x.s, 'currentTurn', { value: null, configurable: true });
    m.done(x.s, x.turn, result);
    x.turn.onDone?.(result);
};
const toolOf = (s: unknown, name: string) => botTools(s as never, m.toolHost as never).find((x) => x.name === name);
const nothingNew = async (s: unknown, note?: string) => (await toolOf(s, 'nothing_new')!.handler({ note } as never, undefined)).isError !== true;

// ---- a run without news
const plain = saveRoutine(input);
let x = start(plain);
check('the prompt tells the bot how to end a run without news', String(x.turn.content).includes('nothing_new'));
check('… and to ask a decision as a card, not as text', String(x.turn.content).includes('AskUserQuestion'));
check('the tool is there in a routine\'s run', !!toolOf(x.s, 'nothing_new'));
check('… not in the main chat', !toolOf(realSession(ada, 'ada'), 'nothing_new'));
check('the bot ends it', await nothingNew(x.s, '12 mails, all newsletters'));
end(x, { text: 'I looked at 12 mails.', tools: [{ id: 't', name: 'Read', summary: 'x' }] });
let shown = readVisible('ada');
check('the chat has one line, no message and no answer', shown.length === 1 && shown[0].role === 'event' && shown[0].text === 'Report: 12 mails, all newsletters', shown);
check('no push', pushes.length === 0, pushes);
check('the run says so', routine(plain.id).runs?.[0].quiet === true && routine(plain.id).runs?.[0].note === '12 mails, all newsletters' && routine(plain.id).lastStatus === 'ok', routine(plain.id).runs?.[0]);
check('the app takes the routine\'s message away', frames.some((f) => f.type === 'deleted' && f.chatId === 'ada'));
x = start(routine(plain.id));
end(x);
shown = readVisible('ada');
check('a run with news: message, answer and push as before', shown.length === 3 && shown[2].text === 'All done.' && pushes.length === 1 && pushes[0].kind === 'routine', { shown, pushes });
x = start(routine(plain.id));
await nothingNew(x.s);
end(x, { text: '', error: 'overloaded' });
check('a run that fails after all is not quiet', routine(plain.id).runs?.[0].status === 'error' && !routine(plain.id).runs?.[0].quiet && pushes.length === 2, pushes);

// ---- a chat of its own
let own = saveRoutine({ ...input, name: 'Inbox', ownChat: true });
check('saved, kept by a save without it, copied', own.ownChat === true && saveRoutine({ ...input, id: own.id, name: 'Inbox' }).ownChat === true && checkClientFrame({ type: 'routine_save', routine: { ...input, ownChat: true } }).ok);
const file = renderRoutinesFile([routine(own.id)], [ada], 'de');
const back = takeRoutinesFile(file, [routine(own.id)], [ada]);
check('routines.md carries it', file.includes('- Eigener Chat: ja') && !back.problems.length && back.routines[0].ownChat === true, file);
own = routine(own.id);
pushes.length = 0;
const before = readVisible('ada').length;
x = start(own);
const chat = bots.findBot('ada')!.conversations?.find((c) => c.routine === own.id);
const chatId = `ada~${chat?.id}`;
check('the first run makes the chat, named after the routine', chat?.title === 'Inbox' && x.turn.chatId === chatId && x.s.key === chatId, { chat, key: x.s.key });
bots.setSessionId(chatId, 'first-run');
end(x);
check('message and answer are there, nothing in the main chat', readVisible(chatId).length === 2 && readVisible('ada').length === before, readVisible(chatId));
check('its session stays for a reply', m.sessions.has(chatId) && bots.readSessionId(chatId) === 'first-run');
check('the run leads to that chat', routine(own.id).runs?.[0].chatId === chatId, routine(own.id).runs?.[0]);
const first = x.s;
x = start(routine(own.id));
check('the next run: the same chat, an empty session', x.turn.chatId === chatId && x.s !== first && !bots.readSessionId(chatId) && bots.findBot('ada')!.conversations?.length === 1);
check('the tool is there as well', !!toolOf(x.s, 'nothing_new'));
bots.archiveConversation(chatId, true);
await nothingNew(x.s);
end(x);
const closed = () => !!bots.findBot('ada')!.conversations?.find((c) => c.routine === own.id)?.archived;
check('closed by the user, a run without news leaves it closed', closed());
x = start(routine(own.id));
end(x);
check('… a report opens it again', !closed());
// the user works in it when the next run is due
const busy = m.sessions.get(chatId)!;
busy.state = 'thinking';
x = start(routine(own.id));
check('the user\'s work there goes on, the run has a session beside it', m.sessions.get(chatId) === busy && x.s !== busy && x.turn.chatId === chatId && bots.isFreshKey(x.s.key), x.s.key);
end(x);
busy.state = 'idle';
// a question: a chat for that alone, so the next run cannot end its session
x = start(routine(own.id));
void m.approval(x.s, x.turn, 'AskUserQuestion', { questions: [{ question: 'Send?', header: 'S', multiSelect: false, options: [{ label: 'Yes', description: '' }, { label: 'No', description: '' }] }] }, new AbortController().signal);
check('a question moves the run into another chat', x.turn.chatId !== chatId && x.s.key === x.turn.chatId && !m.sessions.has(chatId), x.turn.chatId);
check('… and is news', !(await toolHostNothing(x)));
// ---- the model of the chat a run leaves behind: the bot's again, or the routine's with `keepModel`
const ask = (r: typeof x) => void m.approval(r.s, r.turn, 'AskUserQuestion', { questions: [{ question: 'Send?', header: 'S', multiSelect: false, options: [{ label: 'Yes', description: '' }, { label: 'No', description: '' }] }] }, new AbortController().signal);
const modelOfChat = (id: string) => bots.findBot('ada')!.conversations?.find((c) => `ada~${c.id}` === id)?.model;
const small = saveRoutine({ ...input, name: 'Small', model: 'sonnet' });
x = start(routine(small.id));
ask(x);
check('after a question: the run goes on with its model, the chat is on the bot\'s', x.turn.model === 'sonnet' && x.turn.chatId !== 'ada' && modelOfChat(x.turn.chatId) === undefined, modelOfChat(x.turn.chatId));
saveRoutine({ ...input, id: small.id, name: 'Small', keepModel: true });
check('keepModel: saved, kept by a save without it, copied', saveRoutine({ ...input, id: small.id, name: 'Small' }).keepModel === true && copyRoutines('ada', 'cleo').some((r) => r.name === 'Small' && r.keepModel)
    && checkClientFrame({ type: 'routine_save', routine: { ...input, keepModel: true } }).ok);
const keepFile = renderRoutinesFile([routine(small.id)], [ada], 'de');
check('… routines.md carries it', keepFile.includes('- Modell behalten: ja') && takeRoutinesFile(keepFile, [routine(small.id)], [ada]).routines[0].keepModel === true, keepFile);
x = start(routine(small.id));
ask(x);
check('… the chat stays on the routine\'s model', modelOfChat(x.turn.chatId) === 'sonnet', modelOfChat(x.turn.chatId));
saveRoutine({ ...input, id: small.id, name: 'Small', ownChat: true });
x = start(routine(small.id));
const smallChat = x.turn.chatId;
end(x);
check('… its own chat too', modelOfChat(smallChat) === 'sonnet' && bots.findBot('ada')!.model === 'opus', modelOfChat(smallChat));
saveRoutine({ ...input, id: small.id, name: 'Small', keepModel: false });
end(start(routine(small.id)));
check('switched off again: the chat is back on the bot\'s', modelOfChat(smallChat) === undefined, modelOfChat(smallChat));
bots.setModel(smallChat, 'haiku');
end(start(routine(small.id)));
check('a model the user chose there stays', modelOfChat(smallChat) === 'haiku', modelOfChat(smallChat));
async function toolHostNothing(r: typeof x) { return (m.toolHost as { nothingNew: (s: unknown, n: string) => { isError?: boolean } }).nothingNew(r.s, '').isError !== true; }
end(x);
bots.saveBot({ ...ada, id: 'bea', name: 'Bea' });
check('a copied routine keeps the setting', copyRoutines('ada', 'bea').some((r) => r.name === 'Inbox' && r.ownChat));

// ---- an existing chat of the user's
const talk = bots.createConversation('ada');
bots.renameConversation(talk, 'Applications');
bots.setSessionId(talk, 'users-session');
let linked = saveRoutine({ ...input, name: 'Linked', ownChat: true, chat: talk });
check('an existing chat: saved, kept by a save without it', linked.chat === talk && saveRoutine({ ...input, id: linked.id, name: 'Linked' }).chat === talk
    && checkClientFrame({ type: 'routine_save', routine: { ...input, ownChat: true, chat: talk } }).ok);
const refused = (chat: string) => { try { saveRoutine({ ...input, ownChat: true, chat }); return false; } catch { return true; } };
check('… another routine\'s chat, an unknown one and the main chat are refused', refused(chatId) && refused('ada~00000000') && refused('ada'));
const linkedFile = renderRoutinesFile([linked], [bots.findBot('ada')!], 'de');
const linkedBack = takeRoutinesFile(linkedFile, [linked], [bots.findBot('ada')!]);
check('… routines.md carries it', linkedFile.includes(talk) && !linkedBack.problems.length && linkedBack.routines[0].chat === talk, linkedFile);
const chats = bots.findBot('ada')!.conversations!.length;
x = start(linked);
check('… the run works beside the chat, whose session stays', x.turn.chatId === talk && bots.isFreshKey(x.s.key) && bots.readSessionId(talk) === 'users-session', x.s.key);
end(x, { text: 'Three new applications.' });
check('… the report is there and no further chat was made', readVisible(talk).at(-1)?.text === 'Three new applications.' && bots.findBot('ada')!.conversations!.length === chats, readVisible(talk));
const say = (text: string) => {
    const e = { id: `u-${text}`, role: 'user' as const, text, from: 'me', ts: new Date(Date.now() + 5).toISOString() };
    return routineNote([...readVisible(talk), e], e.id, [routine(linked.id)]);
};
check('… the next message there brings the report along', say('Invite the second').includes('Three new applications.'));
const asked = { id: 'u1', role: 'user' as const, text: 'a', from: 'me', ts: new Date(Date.now() + 1).toISOString() };
check('… but only once', routineNote([...readVisible(talk), asked, { ...asked, id: 'u2', ts: new Date(Date.now() + 9).toISOString() }], 'u2', [routine(linked.id)]) === '');
check('… a copy for another bot reports in a chat of its own', copyRoutines('ada', 'bea').some((r) => r.name === 'Linked' && r.ownChat && !r.chat));
check('… "" sets it back to its own', saveRoutine({ ...input, id: linked.id, name: 'Linked', ownChat: true, chat: '' }).chat === undefined);
linked = saveRoutine({ ...input, id: linked.id, name: 'Linked', ownChat: true, chat: talk });
bots.removeConversation(talk);
x = start(linked);
check('… the chat deleted: the routine makes its own', x.turn.chatId !== talk && bots.findBot('ada')!.conversations!.some((c) => c.routine === linked.id));
end(x);
deleteRoutine(linked.id);

// ---- the quiet hours
const at = (day: number, h: number, min = 0) => new Date(2026, 11, day, h, min);
const night = { from: '22:00', to: '07:00' };
check('inside the night', inQuietHours(night, at(26, 23)) && inQuietHours(night, at(27, 6, 59)) && !inQuietHours(night, at(27, 7)) && !inQuietHours(night, at(26, 21, 59)));
check('hours within a day, and the whole day', inQuietHours({ from: '09:00', to: '12:00' }, at(27, 10)) && !inQuietHours({ from: '09:00', to: '12:00' }, at(27, 12)) && inQuietHours({ from: '08:00', to: '08:00' }, at(27, 20)));
const ended = quietHoursEnded(night, at(27, 7, 5));
check('the night that ended', ended?.start.getTime() === at(26, 22).getTime() && ended.end.getTime() === at(27, 7).getTime() && quietHoursEnded(night, at(27, 6)) === null, ended);
const run = (status: 'ok' | 'error' | 'missed', when: Date, extra = {}) => ({ start: when.toISOString(), ...(status === 'missed' ? {} : { end: when.toISOString() }), status, ...extra });
const made = (id: string, name: string, runs: unknown[]): Routine => ({ ...input, id, name, updatedAt: '', runs } as Routine);
const list = [
    made('a', 'Backup', [run('ok', at(27, 3)), run('error', at(27, 2), { error: 'disk full' })]),
    made('b', 'Prices', [run('ok', at(27, 9)), run('error', at(27, 4), { error: 'timeout', entryId: 'e1' })]),
    made('c', 'Mails', [run('ok', at(27, 5), { quiet: true })]),
    made('d', 'Sync', [run('missed', at(27, 1))]),
    made('e', 'Yesterday', [run('ok', at(26, 12))]),
];
const digest = digestOf(list, at(26, 22), at(27, 7), (r) => r.botId);
check('one item per routine by its last run that night, failed ones first', digest?.items.map((i) => `${i.name} ${i.status}`).join() === 'Prices error,Sync missed,Backup ok' && digest.quiet === 1, digest);
check('nothing but runs without news: no message', digestOf([list[2], list[4]], at(26, 22), at(27, 7), (r) => r.botId) === null);

saveSettings({ routineDigest: night });
check('the hours are kept, null switches them off', loadSettings().routineDigest?.to === '07:00' && !saveSettings({ routineDigest: null }).routineDigest);
check('frame: valid times and null only', checkClientFrame({ type: 'settings_save', settings: { routineDigest: night } }).ok && checkClientFrame({ type: 'settings_save', settings: { routineDigest: null } }).ok
    && !checkClientFrame({ type: 'settings_save', settings: { routineDigest: { from: '25:00', to: '7' } } }).ok);
saveRoutines(list);
pushes.length = 0;
m.digestFrom = 0;
saveSettings({ routineDigest: night });
m.digestTick(at(27, 6, 50));
m.digestTick(at(27, 7, 1));
check('not before the end and its grace', pushes.length === 0 && loadNotifications().length === 0);
m.digestTick(at(27, 7, 3));
check('one push names them all', pushes.length === 1 && pushes[0].title === 'Routines: 1 ran, 1 failed, 1 missed' && /✗ Ada · Prices/.test(pushes[0].body) && /1 without news/.test(pushes[0].body), pushes);
check('the app gets it for its panel', loadNotifications().length === 1 && loadNotifications()[0].digest?.items.length === 3, loadNotifications());
m.digestTick(at(27, 7, 4));
(m as unknown as { digestSettled: null }).digestSettled = null; // as after a restart
m.digestTick(at(27, 7, 5));
check('only once, also after a restart', pushes.length === 1 && loadNotifications().length === 1);
saveSettings({ routineDigest: { from: '20:00', to: '06:00' } });
m.digestTick(at(27, 12));
check('hours changed later in the day report nothing afterwards', pushes.length === 1);
// a run that ends in the quiet hours makes no push of its own (the whole day here, whatever the clock says)
saveSettings({ routineDigest: { from: '08:00', to: '08:00' } });
pushes.length = 0;
x = start(routine('a'));
end(x);
check('a run in the quiet hours: no push of its own', pushes.length === 0, pushes);
m.done(realSession(ada, 'ada'), newTurn({ chatId: 'ada', from: 'me', text: 'x', content: 'x' }), { text: 'Hi', tools: [], attachments: [], durationMs: 1, costUsd: 0 } as TurnResult);
check('answers to the user still come at once', pushes.length === 1 && pushes[0].kind === 'done', pushes);

if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
}
console.log('all ok');
process.exit(0);
