// Checks the frame check (frames.ts): what the web app and the mobile apps send passes, malformed frames are rejected
// with the field, unknown types are left to the backend's own answer.
//   node local/src/frames.test.ts
// The browser tests additionally run every frame the web app sends there through the same check.
import { checkClientFrame, checkPeerData } from './frames.ts';
import { gitHostOf } from '../../shared/protocol.ts';

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`);
    if (!ok) failures++;
};
const accepted = (name: string, frame: unknown) => {
    const r = checkClientFrame(frame);
    check(name, r.ok, r.ok ? undefined : r.problem);
};
const rejected = (name: string, frame: unknown, field: string) => {
    const r = checkClientFrame(frame);
    check(name, !r.ok && !r.unknown && r.problem.startsWith(field), r);
};

// ---- chats with people on other relays: the address in place of an account id
accepted('send to someone on another relay', { type: 'send', chatId: 'p:felix@example.org', text: 'hi' });
accepted('person_block takes an address', { type: 'person_block', account: 'felix@relay-with-a-really-long-name.department.example.com:8443', on: true });
accepted('person_chat_delete takes an address', { type: 'person_chat_delete', account: 'felix@relay-with-a-really-long-name.department.example.com:8443' });

// ---- as the web app builds them (start.js, menus.js, queue.js, chat-features.js)
accepted('new bot (empty id)', { type: 'bot_save', bot: { id: '', name: 'Lena', role: 'Landing pages', folder: 'C:/www/landing', model: 'default', tone: '', avatar: '', approval: 'risky', machine: '' } });
accepted('new bot that sets itself up in the chat', { type: 'bot_save', setup: true, bot: { id: '', name: 'Lena', role: '', folder: 'C:/www/landing', model: 'default', tone: '', avatar: '', approval: 'risky', machine: '' } });
accepted('new group (empty id, no picture yet)', { type: 'group_save', group: { id: '', name: 'Team', avatar: null, members: ['a', 'b'] } });
accepted('new routine (empty id)', { type: 'routine_save', routine: { id: '', botId: 'cloud', name: 'Backup', cron: '0 3 * * *', prompt: 'Check the backup', enabled: true, wake: false } });
accepted('rules from templates', { type: 'rules_create', botId: 'cloud', folder: 'C:/www', blocks: ['security', 'privacy'] });
rejected('rules: an unknown template', { type: 'rules_create', botId: 'cloud', folder: 'C:/www', blocks: ['law'] }, 'blocks');
rejected('rules: no template at all', { type: 'rules_create', botId: 'cloud', folder: 'C:/www', blocks: [] }, 'blocks');
accepted('fact', { type: 'knowledge_save', botId: 'cloud', location: { scope: 'all', key: '' }, fact: { name: 'servers', type: 'reference', description: 'Hosts', text: '...' }, oldName: undefined });
accepted('answer to a question', { type: 'approval_reply', id: 'q1', allow: true, answers: { 'Which?': 'A, B' } });
accepted('check a folder', { type: 'folder_check', folder: '/work/website' });
accepted('list the allowed roots', { type: 'folder_list', folder: '' });
accepted('create a folder in the folder for bots', { type: 'folder_create', name: 'Research', nextFree: true });
accepted('create a folder below another', { type: 'folder_create', name: 'notes', parent: '/work' });
accepted('clone a repository', { type: 'folder_clone', url: 'https://git.example.com/team/website.git' });
accepted('ask where a moving bot would go', { type: 'bot_move', botId: 'skool', dryRun: true, machine: 'workstation' });
rejected('move without a bot', { type: 'bot_move', botId: '' }, 'botId');
accepted('a bot\'s dashboard for the frame', { type: 'dashboard_open', botId: 'nick' });
accepted('… and for the device\'s own browser', { type: 'dashboard_open', botId: 'nick', external: true });
rejected('a dashboard of no bot', { type: 'dashboard_open', botId: '' }, 'botId');
accepted('the documents folder', { type: 'machine_settings_save', settings: { documentsFolder: 'D:/Cloud/Documents' } });
accepted('folder for bots', { type: 'machine_settings_save', settings: { botFolder: 'D:/OpenFolk' } });
accepted('denial with a reason', { type: 'approval_reply', id: 'a1', message: 'not now', allow: false });
accepted('read state', { type: 'seen', state: { cloud: { until: '2026-10-13T08:00:00Z', updatedAt: '2026-10-13T08:00:00Z' }, pdf: { until: undefined, unread: true, updatedAt: '2026-10-13T08:00:00Z' } } });
accepted('message with attachment and quote', { type: 'send', chatId: 'cloud', text: 'see file', attachments: [{ name: 'a.png', type: 'image/png', data: 'AAAA' }], replyTo: { id: 'e1', from: 'me', text: 'earlier' } });
accepted('target machine and unknown extra fields are kept', { type: 'ping', machine: 'desk', future: 1 });
accepted('push settings', { type: 'push_settings', kinds: { done: 'quiet' } });
accepted('sign-in to Codex with a device code', { type: 'engine_login', engine: 'codex', machine: 'cloud' });
rejected('sign-in to Claude: no device code flow', { type: 'engine_login', engine: 'claude' }, 'engine');
accepted('sign-in to Claude in a terminal on the machine', { type: 'claude_sign_in', machine: 'desk' });
accepted('the code typed into the terminal of the sign-in', { type: 'claude_terminal', machine: 'desk', action: 'input', text: 'abc#def' });
rejected('the terminal of the sign-in only knows its actions', { type: 'claude_terminal', machine: 'desk', action: 'exec', text: 'ls' }, 'action');

// ---- the browser view of a bot (browser-view.js)
accepted('open the view with the panel\'s size', { type: 'browser_view_open', botId: 'b', id: 'v1', width: 390, height: 700 });
rejected('… a size of zero is refused', { type: 'browser_view_open', botId: 'b', id: 'v1', width: 0, height: 700 }, 'width');
accepted('the browser as a window in front', { type: 'browser_show', botId: 'b' });
accepted('a click between 0 and 1', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'mouse', action: 'down', x: 0.5, y: 1, button: 'left' } });
rejected('… outside the picture is refused', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'mouse', action: 'down', x: 1.2, y: 0 } }, 'input');
accepted('the wheel', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'wheel', x: 0.1, y: 0.2, dx: 0, dy: -240 } });
accepted('a key with modifiers', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'key', action: 'down', key: 'a', code: 'KeyA', modifiers: 2 } });
accepted('text up to its limit', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'text', text: 'x'.repeat(4000) } });
rejected('… not longer', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'text', text: 'x'.repeat(4001) } }, 'input');
accepted('an address, back, a tab', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'goto', url: 'example.com' } });
accepted('… back', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'nav', action: 'back' } });
accepted('… a tab', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'tab', tabId: 'T1' } });
rejected('an unknown kind of input is refused', { type: 'browser_view_input', botId: 'b', id: 'v1', input: { kind: 'script', code: 'alert(1)' } }, 'input');
accepted('ack', { type: 'browser_view_ack', botId: 'b', id: 'v1', seq: 3 });
accepted('close', { type: 'browser_view_close', botId: 'b', id: 'v1' });
accepted('the bots\' browser off for a machine', { type: 'machine_settings_save', settings: { botBrowser: false } });
accepted('… or without a window (#120)', { type: 'machine_settings_save', settings: { botBrowserHidden: true } });
rejected('… only as a switch', { type: 'machine_settings_save', settings: { botBrowserHidden: 'yes' } }, 'settings');

// ---- push subscriptions: browser and apps
accepted('Web Push subscription', { type: 'push_subscribe', subscription: { endpoint: 'https://push.example/x', expirationTime: null, keys: { p256dh: 'BP', auth: 'au' } } });
accepted('iOS device token', { type: 'push_subscribe', subscription: { channel: 'apns', token: 'a1b2c3d4e5f6', app: 'io.openfolk.app' } }); // gitleaks:allow
rejected('clone without an address', { type: 'folder_clone', url: '' }, 'url');
rejected('create a folder without a name', { type: 'folder_create', name: '' }, 'name');
accepted('Android FCM token', { type: 'push_subscribe', subscription: { channel: 'fcm', token: 'fcm-token-123456' } });
rejected('unknown push channel', { type: 'push_subscribe', subscription: { channel: 'pigeon', token: 'x'.repeat(20) } }, 'subscription');
accepted('subscription of a phone set to always notify', { type: 'push_subscribe', subscription: { channel: 'fcm', token: 'fcm-token-123456' }, form: 'phone', always: true });
rejected('unknown device form', { type: 'push_subscribe', subscription: { channel: 'fcm', token: 'fcm-token-123456' }, form: 'tablet' }, 'form');
accepted('presence of an old client', { type: 'presence', visible: true });
accepted('presence of a desktop in use', { type: 'presence', visible: true, desktop: true, active: true, machine: 'desk' });
rejected('activity that is no flag', { type: 'presence', visible: true, desktop: true, active: 'yes' }, 'active');

// ---- malformed
rejected('message without text', { type: 'send', chatId: 'cloud' }, 'text');
rejected('empty chat id', { type: 'interrupt', chatId: '' }, 'chatId');
rejected('wrong type of a flag', { type: 'favorite', chatId: 'cloud', on: 'yes' }, 'on');
rejected('unknown approval level', { type: 'bot_save', bot: { id: 'x', name: 'X', folder: 'C:/x', approval: 'sometimes' } }, 'bot.approval');
rejected('unknown language', { type: 'language', language: 'fr' }, 'language');
rejected('unknown push priority', { type: 'push_settings', kinds: { done: 'loud' } }, 'kinds');

// ---- unknown types: the backend answers with "does not know the request"
// ---- the git host of the push credentials: an address is cut down to its host (it was refused as "invalid string")
for (const [typed, host] of [
    ['git.example.com', 'git.example.com'], ['https://git.example.com', 'git.example.com'], ['https://git.example.com/', 'git.example.com'],
    ['  HTTPS://Git.Example.com/team/repo.git ', 'git.example.com'], ['https://user@git.example.com:8443/team/repo', 'git.example.com:8443'],
    ['git@git.example.com:team/repo.git', 'git.example.com'], ['ssh://git@git.example.com:2222/team/repo.git', 'git.example.com:2222'], ['', ''],
]) check(`git host of ${JSON.stringify(typed)}`, gitHostOf(typed) === host, gitHostOf(typed));
accepted('machine settings: git host typed as an address', { type: 'machine_settings_save', settings: { gitPushHost: 'https://git.example.com/' } });
rejected('machine settings: git host with a space', { type: 'machine_settings_save', settings: { gitPushHost: 'git example.com' } }, 'settings.gitPushHost');

const unknown = checkClientFrame({ type: 'teleport' });
check('unknown type is reported as unknown', !unknown.ok && unknown.unknown && unknown.type === 'teleport');
const none = checkClientFrame('ping');
check('no object: no type', !none.ok && none.unknown && none.type === '');
const proto = checkClientFrame({ type: 'toString' });
check('prototype names are no frame types', !proto.ok && proto.unknown);

// ---- peer data between backends
const peerOk = (name: string, data: unknown) => { const r = checkPeerData(data); check(name, r.ok, r.ok ? undefined : r.problem); };
const peerBad = (name: string, data: unknown, field: string) => { const r = checkPeerData(data); check(name, !r.ok && r.problem.startsWith(field), r.ok ? 'accepted' : r.problem); };
const turn = { chatId: 'cloud', content: 'hi', text: 'hi', from: 'me', chain: [], hop: 0 };
peerOk('job', { kind: 'job', id: 'j1', botId: 'cloud', turn, reply: true });
peerOk('job with content blocks', { kind: 'job', id: 'j1', botId: 'cloud', turn: { ...turn, content: [{ type: 'text', text: 'hi' }] }, reply: false });
peerOk('job_done', { kind: 'job_done', id: 'j1', result: { text: 'ok', tools: [], attachments: [], durationMs: 5, costUsd: 0 } });
peerOk('snapshot', { kind: 'snapshot', snapshot: { bots: [{ id: 'cloud', name: 'Cloud', folder: 'C:/www/cloud' }], groups: [], routines: [], deleted: {}, push: [] } });
peerOk('history', { kind: 'history', chatId: 'cloud', entries: [{ id: 'a', role: 'user', text: 'x', ts: '2026-10-15T08:00:00Z', extra: 1 }] });
peerOk('seen', { kind: 'seen', state: { cloud: { until: '2026-10-15T08:00:00Z', updatedAt: '2026-10-15T08:00:00Z' } } });
peerBad('job without a turn', { kind: 'job', id: 'j1', botId: 'cloud', reply: true }, 'turn');
peerBad('job with a negative hop', { kind: 'job', id: 'j1', botId: 'cloud', turn: { ...turn, hop: -1 }, reply: true }, 'turn.hop');
peerBad('bot in a snapshot without a folder', { kind: 'snapshot', snapshot: { bots: [{ id: 'x', name: 'X' }], groups: [], routines: [], deleted: {}, push: [] } }, 'snapshot.bots.0.folder');
peerBad('history entry with an unknown role', { kind: 'history', chatId: 'cloud', entries: [{ role: 'system', text: 'x', ts: '' }] }, 'entries.0.role');
peerBad('session transfer with zero parts', { kind: 'session_transfer', botId: 'b', folder: 'C:/x', key: 'b', sessionId: 's', part: 0, parts: 0, data: '' }, 'parts');
const kindless = checkPeerData({ kind: 'teleport' });
check('unknown peer kind rejected', !kindless.ok && kindless.problem === 'unknown kind');
check('prototype names are no peer kinds', !checkPeerData({ kind: 'constructor' }).ok);

if (failures) process.exit(1);
console.log('all frame tests passed');
accepted('contacts', { type: 'contacts' });
accepted('contact_add with a fingerprint', { type: 'contact_add', address: 'felix@example.org', fingerprint: 'AbCdEfGhIjKlMnOp' });
accepted('contact_reply', { type: 'contact_reply', address: 'felix@example.org', action: 'accept' });
accepted('contact_policy', { type: 'contact_policy', policy: 'contacts' });
check('contact_reply with an unknown action is refused', !checkClientFrame({ type: 'contact_reply', address: 'a@b.de', action: 'explode' }).ok);
check('contact_add without an address is refused', !checkClientFrame({ type: 'contact_add' }).ok);
check('peer data: contact_accept', checkPeerData({ kind: 'contact_accept' }).ok);

