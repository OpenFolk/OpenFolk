// Tests for chats closing by themselves after quiet days (quiet-chats.ts, closeQuietChats):  node local/src/quiet-chats.test.ts
// Off by default; what is flagged, unread, working, waiting or lives on another machine stays, one opened again too.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-quiet-chats-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = path.resolve(import.meta.dirname, '..', '..');
process.env.MACHINE_NAME = 'desk';
const bots = await import('./bots.ts');
const { appendEntry } = await import('./history.ts');
const { applySeen } = await import('./seen.ts');
const { addJob, closeJob } = await import('./jobs.ts');
const { loadSettings, saveSettings } = await import('./settings.ts');
const { checkClientFrame } = await import('./frames.ts');
const { BotManager } = await import('./agent.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

const folder = path.resolve(import.meta.dirname, '..', '..');
const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const };
bots.saveBot({ ...base, id: 'anna', name: 'Anna', machine: 'desk' });
bots.saveBot({ ...base, id: 'otto', name: 'Otto', machine: 'desk' });
// a folder of another machine cannot be checked here: moved there afterwards, as the sync would bring it
bots.saveBots(bots.loadBots().map((b) => (b.id === 'otto' ? { ...b, machine: 'laptop' } : b)));

/** A chat whose last answer is `days` old, read afterwards unless told otherwise. */
const chat = (botId: string, days: number, read = true) => {
    const id = bots.createConversation(botId);
    bots.saveBots(bots.loadBots().map((b) => ({ ...b, conversations: b.conversations?.map((c) => (`${b.id}~${c.id}` === id ? { ...c, createdAt: ago(days + 1) } : c)) })));
    appendEntry(id, { id: `q-${id}`, role: 'user', text: 'Question', ts: ago(days + 0.5), from: 'me' });
    appendEntry(id, { id: `a-${id}`, role: 'assistant', text: 'Answer', ts: ago(days) });
    if (read) applySeen({ [id]: { until: ago(days - 0.1), updatedAt: ago(days - 0.1) } });
    return id;
};
appendEntry('anna', { id: 'main', role: 'assistant', text: 'Old', ts: ago(90) });
const old = chat('anna', 20), fresh = chat('anna', 3), unread = chat('anna', 20, false), flagged = chat('anna', 20), working = chat('anna', 20), waiting = chat('anna', 20), elsewhere = chat('otto', 20);
applySeen({ [flagged]: { until: ago(1), flagged: true, updatedAt: ago(1) } });

type Inner = { sessions: Map<string, unknown>; closeQuietChats: (now?: number) => void };
const m = new BotManager(() => undefined, () => undefined) as unknown as Inner;
m.sessions.set(working, { state: 'thinking', currentTurn: { chatId: working }, waiting: () => 0, waitingPerChat: () => ({}), backgroundTasks: [], close: () => undefined });
addJob({ id: 'j1', from: { id: 'j1', machine: 'desk', botId: 'anna', chatId: waiting, chain: [], chats: [] }, to: { machine: 'laptop', botId: 'otto', chatId: 'otto' }, text: 'x', ts: ago(20), state: 'queued', content: 'x', full: 'x' });
const closed = () => bots.loadBots().flatMap((b) => (b.conversations ?? []).filter((c) => c.archived).map((c) => `${b.id}~${c.id}`)).sort();

m.closeQuietChats();
check('off by default: nothing closes', !loadSettings().closeQuietDays && closed().length === 0, closed());
saveSettings({ closeQuietDays: 30 });
m.closeQuietChats();
check('30 days: a chat quiet for 20 stays', closed().length === 0, closed());
saveSettings({ closeQuietDays: 14 });
m.closeQuietChats();
check('14 days: only the quiet one closes, not the fresh, unread, flagged, working, waiting one or one of another machine',
    closed().join() === old, { closed: closed(), old, fresh, unread, flagged, working, waiting, elsewhere });
closeJob('j1');
m.closeQuietChats();
check('what waited closes once nothing is open', closed().includes(waiting) && closed().length === 2, closed());

bots.archiveConversation(old, false);
m.closeQuietChats();
check('opened again: it stays', !closed().includes(old), closed());
m.closeQuietChats(Date.now() + 15 * 86_400_000);
check('… and closes after as many quiet days again', closed().includes(old), closed());

const frame = (closeQuietDays: unknown) => checkClientFrame({ type: 'settings_save', settings: { closeQuietDays } }).ok;
check('frame: whole days from 0', frame(0) && frame(14) && !frame(-1) && !frame(1.5) && !frame('14'));
check('0 switches it off', saveSettings({ closeQuietDays: 0 }).closeQuietDays === 0);

if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
