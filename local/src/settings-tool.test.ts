// Tests for a bot changing shared settings:  node local/src/settings-tool.test.ts
// set_settings takes only the registration profile and the speech terms, saves them like settings_save (to the
// browsers, with a line in the chat, to the other machines) and refuses keys and approval levels.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-settings-tool-'));
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-settings-tool-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = 'off';
const folder = path.resolve(import.meta.dirname, '..', '..');
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const settings = await import('./settings.ts');
const { readHistory } = await import('./history.ts');
const { BotManager } = await import('./agent.ts');
const { botTools, engineToolsFor } = await import('./bot-tools.ts');
const { writeJson } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const me = bots.saveBot({ id: 'ada', name: 'Ada', role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never', machine: 'workstation' });
type Inner = { toolHost: unknown; updateAgents: (o: string[]) => void; peerInbound: (from: string, d: unknown) => void };
const sent: { frame: { type: string; settings?: Record<string, unknown> }; cid?: string }[] = [];
const peered: { kind: string; snapshot?: { settings?: Record<string, unknown> } }[] = [];
const m = new BotManager((frame, cid) => { sent.push({ frame: frame as never, cid }); }, (d) => { peered.push(d as never); }) as unknown as Inner;
m.updateAgents(['workstation', 'laptop']);
peered.length = 0;

const s = { bot: me, currentTurn: { chatId: 'ada' } };
const setSettings = botTools(s as never, m.toolHost as never).find((x) => x.name === 'set_settings')!;
const call = async (args: Record<string, unknown>) => {
    const r = await setSettings.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};

settings.saveSettings({ botApproval: 'write', pushPreview: 'none' });
const before = settings.loadSettings().updatedAt;
await new Promise((r) => setTimeout(r, 5));
const r1 = await call({ registration_profile: { company: ' Example GmbH ', contact: 'Ada Lovelace', email: '', street: 'Musterstr. 1', postcode: '10115', city: 'Berlin', country: 'Deutschland', vat_id: 'DE123456789', website: 'https://example.com' } });
const p = settings.loadSettings().registrationProfile;
check('profile set, trimmed, empty fields left out', !r1.error && p?.company === 'Example GmbH' && p.city === 'Berlin' && p.vat_id === 'DE123456789' && !('email' in p) && !('phone' in p), { r1, p });
check('a new updatedAt', settings.loadSettings().updatedAt > before);
check('the other settings stay', settings.botApproval() === 'write' && settings.pushPreview() === 'none');
check('the result names the profile', r1.text.includes('company: Example GmbH') && r1.text.includes('city: Berlin'), r1.text);
const toBrowsers = sent.findLast((x) => x.frame.type === 'settings' && !x.cid)?.frame.settings as { registrationProfile?: Record<string, string> } | undefined;
check('the browsers get the new settings', toBrowsers?.registrationProfile?.company === 'Example GmbH', toBrowsers);
check('the chat says what was set', readHistory('ada').some((e) => e.role === 'event' && e.text.includes('Ada set the registration profile') && e.text.includes('Example GmbH, Ada Lovelace')));
const shared = peered.findLast((d) => d.kind === 'snapshot')?.snapshot?.settings as { registrationProfile?: Record<string, string>; updatedAt?: string } | undefined;
check('the other machines get it in the snapshot', shared?.registrationProfile?.company === 'Example GmbH' && shared.updatedAt === settings.loadSettings().updatedAt, shared);

const r2 = await call({ registration_profile: { phone: '030 123', website: '' } });
const p2 = settings.loadSettings().registrationProfile;
check('fields merge, "" clears one', !r2.error && p2?.phone === '030 123' && !('website' in p2) && p2.company === 'Example GmbH', p2);

const r3 = await call({ speech_terms: ['OpenFolk', 'Coolify', 'openfolk'] });
check('speech terms replace the list, without doubles', !r3.error && JSON.stringify(settings.speechTerms()) === '["OpenFolk","Coolify"]', settings.speechTerms());

// Refused: nothing changes. The other engines hand the arguments over unparsed, so the host checks itself.
const stamp = settings.loadSettings().updatedAt;
const engine = engineToolsFor(s as never, m.toolHost as never).find((x) => x.name === 'set_settings')!;
for (const [what, args] of [
    ['approval level', { botApproval: 'never' }],
    ['API keys', { apiKeys: { openai: 'sk-x' } }],
    ['push preview next to an allowed field', { speech_terms: ['x'], pushPreview: 'full' }],
    ['an unknown profile field', { registration_profile: { password: 'x' } }],
    ['nothing at all', {}],
] as const) {
    const r = await engine.run(args as never);
    check(`refused: ${what}`, r.error === true && settings.loadSettings().updatedAt === stamp, r);
}
check('approval level untouched after all', settings.botApproval() === 'write');

// A vault value never lands in the settings, which travel unencrypted
const vault = await import('./vault.ts');
vault.saveVaultEntry({ id: '', name: 'SHOP_PASSWORD', note: '', bots: [], value: 'hunter2-very-secret' });
await call({ registration_profile: { contact: 'Ada hunter2-very-secret' } });
check('a vault value is blacked out', settings.loadSettings().registrationProfile?.contact === 'Ada [vault:SHOP_PASSWORD]', settings.loadSettings().registrationProfile);

// The second machine: older settings, the snapshot of this one arrives
const snap = peered.findLast((d) => d.kind === 'snapshot')!.snapshot!;
writeJson('settings.json', { language: 'en', updatedAt: '2000-01-01T00:00:00.000Z' });
settings.resetSettingsCache();
sent.length = 0;
m.peerInbound('laptop', { kind: 'snapshot', snapshot: snap });
check('the other machine takes it over', settings.loadSettings().registrationProfile?.company === 'Example GmbH' && settings.speechTerms().includes('Coolify'), settings.loadSettings());
check('… and tells its browsers', sent.some((x) => x.frame.type === 'settings' && (x.frame.settings as { registrationProfile?: Record<string, string> }).registrationProfile?.city === 'Berlin'));

for (const d of [process.env.DATA_DIR!, process.env.CLAUDE_CONFIG_DIR!]) fs.rmSync(d, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
