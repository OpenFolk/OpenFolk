// Tests for the alerts (page "Alerts"):  node local/src/notifications.test.ts
// Only what belongs to no chat makes one (a mission's approval, the machine awake, the plan's limit), also when nobody
// gets the push; the pushes of chats (answers, requests, hand-overs) make none, a chat shows its own unread mark. A kind
// switched off makes none; limits of 200 and a week; read by id or all, through the frame; the newer read wins in sync.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-notifications-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-notifications-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.PUSH_SERVICE_URL = 'off';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const { loadNotifications, saveNotifications, NOTIFICATIONS_MAX } = await import('./notifications.ts');
const { savePushSettings } = await import('./push.ts');
const { BotManager } = await import('./agent.ts');
const { merge, snapshot } = await import('./sync.ts');
const { checkClientFrame } = await import('./frames.ts');
import type { AppNotification, PushKind } from '../../shared/protocol.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
bots.saveBot({ ...base, id: 'hub', name: 'Hugo' });
bots.saveBot({ ...base, id: 'quiet', name: 'Quiet' });
bots.setMuted('quiet', true);
const frames: { type: string; list?: AppNotification[] }[] = [];
type Msg = { title: string; body: string; url: string; tag?: string };
type MissionPush = (m: { id: string; name: string; chatId: string }, a: { id: string; title: string }) => void;
type Inner = {
    handle: (f: unknown, cid: string) => void; updateAgents: (o: string[]) => void; woken: () => void;
    push: (n: Msg, kind: PushKind, chatId: string) => void;
    pushRequest: (n: Msg, kind: 'approval' | 'handover', chatId: string) => void;
    missionHost: { approvalPush: MissionPush };
};
const m = new BotManager((f) => { frames.push(f as { type: string }); }) as unknown as Inner;
m.updateAgents(['workstation']);
const last = () => loadNotifications().at(-1);
const msg = (body: string, chatId = 'hub'): Msg => ({ title: 'Hugo', body, url: `/?chat=${chatId}`, tag: chatId });

// The pushes of chats make no alert: the chat's unread mark and the tab "Bots" show them
m.push(msg('Answer one'), 'done', 'hub');
m.pushRequest({ title: 'Hugo asks', body: 'Which branch?', url: '/?chat=hub', tag: 'approval-x' }, 'approval', 'hub');
m.pushRequest({ title: 'Anna needs you', body: 'Take over', url: '/?chat=p:anna', tag: 'p:anna' }, 'handover', 'p:anna');
check('an answer, a request in a chat and a hand-over make no alert', loadNotifications().length === 0, loadNotifications());

// A mission's approval: an alert that names the mission and the approval, also while someone watches or the chat is muted
m.handle({ type: 'presence', visible: true }, 'phone');
m.missionHost.approvalPush({ id: 'm1', name: 'Shop launch', chatId: 'quiet' }, { id: 'a1', title: 'Send the newsletter' });
const one = last();
check('a mission\'s approval makes an alert with the mission and the approval in its link', one?.kind === 'approval' && one.body === 'Send the newsletter' && one.url === '/?chat=quiet&mission=m1&approval=a1'
    && one.chatId === 'quiet' && !one.readAt && one.updatedAt === one.ts, one);
check('the browsers get the list', frames.some((f) => f.type === 'notifications' && f.list?.some((x) => x.id === one?.id)));
m.handle({ type: 'presence', visible: false }, 'phone');
m.woken();
check('the machine awake is one too, without a chat', last()?.kind === 'awake' && !last()?.chatId && last()?.url === '/');

// A kind switched off
const count = loadNotifications().length;
savePushSettings({ awake: 'off' });
m.woken();
check('a kind switched off makes none', loadNotifications().length === count);
savePushSettings({ awake: 'normal' });

// Read by id, through the frame
check('frame notification_read passes the check', checkClientFrame({ type: 'notification_read', ids: [one!.id] }).ok && checkClientFrame({ type: 'notification_read', all: true }).ok);
check('frame notification_read with a bad id is refused', !checkClientFrame({ type: 'notification_read', ids: [''] }).ok);
frames.length = 0;
m.handle({ type: 'notification_read', ids: [one!.id] }, 'c1');
const read = loadNotifications().find((x) => x.id === one!.id);
check('read by id: readAt set, updatedAt follows, the others unread', !!read?.readAt && read.updatedAt === read.readAt && loadNotifications().filter((x) => !x.readAt).length === loadNotifications().length - 1, read);
check('the browsers get the new list', frames.some((f) => f.type === 'notifications'));
frames.length = 0;
m.handle({ type: 'notification_read', ids: [one!.id] }, 'c1');
check('read again: nothing changes, no frame', frames.length === 0);
m.handle({ type: 'notification_read', all: true }, 'c1');
check('all read', loadNotifications().every((x) => !!x.readAt));

// Limits
const old = new Date(Date.now() - 8 * 24 * 3600_000).toISOString();
const many: AppNotification[] = Array.from({ length: NOTIFICATIONS_MAX + 20 }, (_, i) => {
    const ts = new Date(Date.now() - (NOTIFICATIONS_MAX + 20 - i) * 1000).toISOString();
    return { id: `n-many-${i}`, kind: 'done', title: 't', body: `b${i}`, url: '/', ts, updatedAt: ts };
});
saveNotifications([{ id: 'n-old', kind: 'done', title: 't', body: 'old', url: '/', ts: old, updatedAt: old }, ...many]);
const kept = loadNotifications();
check('older than a week: gone', !kept.some((x) => x.id === 'n-old'));
check(`at most ${NOTIFICATIONS_MAX}, the newest stay`, kept.length === NOTIFICATIONS_MAX && kept.at(-1)?.id === `n-many-${NOTIFICATIONS_MAX + 19}` && !kept.some((x) => x.id === 'n-many-0'));
m.missionHost.approvalPush({ id: 'm1', name: 'Shop launch', chatId: 'hub' }, { id: 'a2', title: 'Newest' });
check('a new one beyond the limit pushes out the oldest', loadNotifications().length === NOTIFICATIONS_MAX && last()?.body === 'Newest');

// Sync: in the snapshot, the newer read wins, an older state does not undo it
const mine = last()!;
check('in the snapshot', (snapshot(false).notifications ?? []).some((x) => x.id === mine.id));
const later = new Date(Date.now() + 60_000).toISOString();
let r = merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], notifications: [{ ...mine, readAt: later, updatedAt: later }] });
check('read on another machine: taken over', r.notifications && loadNotifications().find((x) => x.id === mine.id)?.readAt === later);
r = merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], notifications: [mine] });
check('the older unread state does not undo it', !r.notifications && loadNotifications().find((x) => x.id === mine.id)?.readAt === later);
const theirs: AppNotification = { id: 'n-there', kind: 'approval', title: 'Carlo asks', body: 'ok?', url: '/?chat=cloud', chatId: 'cloud', botId: 'cloud', ts: new Date().toISOString(), updatedAt: new Date().toISOString() };
r = merge({ bots: [], groups: [], routines: [], deleted: {}, push: [], notifications: [theirs] });
check('one made on another machine: taken over', r.notifications && loadNotifications().some((x) => x.id === 'n-there'));
r = merge({ bots: [], groups: [], routines: [], deleted: {}, push: [] });
check('a snapshot of an older backend without notifications changes nothing', !r.notifications);

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
