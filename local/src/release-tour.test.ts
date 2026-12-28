// "Try what is new" (release_tour): what the lead of all bots is asked to do, and when it asks about the relay first.
//   node local/src/release-tour.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tour-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-tour-claude-'));
process.env.E2E_KEY = Buffer.alloc(32, 4).toString('base64');
process.env.MACHINE_NAME = 'workstation';
fs.mkdirSync(path.resolve(import.meta.dirname, '..', 'tmp'), { recursive: true });
const root = fs.mkdtempSync(path.resolve(import.meta.dirname, '..', 'tmp', 'tour-'));
process.env.ALLOWED_ROOTS = root;
const bots = await import('./bots.ts');
const { config } = await import('./config.ts');
const { relayInfo } = await import('./relay-info.ts');
const { saveSettings } = await import('./settings.ts');
const { BotManager } = await import('./agent.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation', folder: root };
bots.saveBot({ ...base, id: 'lead', name: 'Ada' });
bots.saveBot({ ...base, id: 'cloud', name: 'Carlo' });
saveSettings({ lead: 'lead' });

const turns: { chatId: string; text: string }[] = [];
const m = new BotManager(() => {}) as unknown as { handle: (f: unknown, cid: string) => void; startTurn: unknown };
m.startTurn = (_bot: unknown, spec: { chatId: string; text: string }) => { turns.push(spec); };
const tour = (relay: { mode: 'remote' | 'embedded'; url: string; port: number }, version: string) => {
    config.relay = relay;
    relayInfo.version = version;
    turns.length = 0;
    m.handle({ type: 'release_tour', version: '99.2.0', notes: '### Added\n- Something {relay}' }, 'c1');
    return turns[0]?.text ?? '';
};
const own = { mode: 'remote' as const, url: 'wss://bots.example.com/ws/agent', port: 0 };

const old = tour(own, '1.2.0');
check('the turn runs in the chat of the lead, with the notes at the end', turns[0]?.chatId === 'lead' && old.endsWith('- Something {relay}'), old.slice(-80));
check('an older relay on a server of its own: asked about first, with address and both versions', old.includes('bots.example.com') && old.includes('1.2.0') && old.includes('99.2.0') && old.indexOf('bots.example.com') < old.indexOf('highlights'), old);
check('without a cloud agent: a bot with access', old.includes('list_bots, message_bot') && !old.includes('Carlo'));
bots.saveBot({ ...bots.findBot('cloud')!, cloudAgent: true });
check('with a cloud agent: it gets the job', tour(own, '1.2.0').includes('Carlo, the cloud agent'));
check('a relay that tells no version is asked about too', tour(own, '').includes('< 1.1.0'));
check('no placeholder is left open', !/\{(who|host|current|target|version)\}/.test(tour(own, '1.2.0')));
const none = (text: string) => text !== '' && !text.includes('/health') && !text.slice(0, -20).includes('{relay}');
check('a relay as new as the news: no question', none(tour(own, '99.2.0')));
check('the embedded relay: no question', none(tour({ mode: 'embedded', url: 'ws://127.0.0.1:8787/ws/agent', port: 8787 }, '1.2.0')));
process.env.RELAY_CLAIMED = '1';
process.env.RELAY_SHOP_URL = 'https://relay.example.org';
check('a booked relay: no question', none(tour({ mode: 'remote', url: 'wss://ada.relay.example.org/ws/agent', port: 0 }, '1.2.0')));

process.exit(failures ? 1 : 0);
