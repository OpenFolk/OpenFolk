// Tests for a bot changing settings:  node local/src/settings-tool.test.ts
// set_settings saves harmless account and machine settings at once, like settings_save and machine_settings_save from
// the app (to the browsers, with a line in the chat, to the other machines); approval levels, sign-ins, keys and the
// relay only after "Apply" on a card. Keys come from the vault or a file and never show on the card or in the chat.
// get_settings shows the settings, of keys only whether one is stored.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-settings-tool-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-settings-tool-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-settings-tool-bot-'));
process.env.ALLOWED_ROOTS = folder;
const bots = await import('./bots.ts');
const settings = await import('./settings.ts');
const machine = await import('./machine-settings.ts');
const vault = await import('./vault.ts');
const { readHistory } = await import('./history.ts');
const { BotManager } = await import('./agent.ts');
const { botTools, engineToolsFor } = await import('./bot-tools.ts');
const { writeJson } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const me = bots.saveBot({ id: 'ada', name: 'Ada', role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never', machine: 'workstation' });
type Inner = { toolHost: unknown; updateAgents: (o: string[]) => void; peerInbound: (from: string, d: unknown) => void; approval: unknown };
const sent: { frame: { type: string; settings?: Record<string, unknown>; url?: string }; cid?: string }[] = [];
const peered: { kind: string; snapshot?: { settings?: Record<string, unknown> } }[] = [];
const m = new BotManager((frame, cid) => { sent.push({ frame: frame as never, cid }); }, (d) => { peered.push(d as never); }) as unknown as Inner;
m.updateAgents(['workstation', 'laptop']);
peered.length = 0;

// The card: answered by the test
const asked: { tool: string; input: Record<string, unknown> }[] = [];
let answer: { behavior: string; message?: string } = { behavior: 'deny', message: 'not now' };
m.approval = async (_s: unknown, _turn: unknown, tool: string, input: Record<string, unknown>) => { asked.push({ tool, input }); return answer; };

const s = { bot: me, currentTurn: { chatId: 'ada' } };
const tools = botTools(s as never, m.toolHost as never);
const run = async (name: string, args: Record<string, unknown>) => {
    const r = await tools.find((x) => x.name === name)!.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};
const call = (args: Record<string, unknown>) => run('set_settings', args);

// ---- the registration profile and the speech terms, as before: at once
settings.saveSettings({ botApproval: 'write', pushPreview: 'none' });
const before = settings.loadSettings().updatedAt;
await new Promise((r) => setTimeout(r, 5));
const r1 = await call({ registration_profile: { company: ' Example GmbH ', contact: 'Ada Lovelace', email: '', street: 'Musterstr. 1', postcode: '10115', city: 'Berlin', country: 'Deutschland', vat_id: 'DE123456789', website: 'https://example.com' } });
const p = settings.loadSettings().registrationProfile;
check('profile set, trimmed, empty fields left out', !r1.error && p?.company === 'Example GmbH' && p.city === 'Berlin' && p.vat_id === 'DE123456789' && !('email' in p) && !('phone' in p), { r1, p });
check('… without a card', asked.length === 0);
check('a new updatedAt', settings.loadSettings().updatedAt > before);
check('the other settings stay', settings.botApproval() === 'write' && settings.pushPreview() === 'none');
check('the result names the profile', r1.text.includes('company: Example GmbH') && r1.text.includes('city: Berlin'), r1.text);
const toBrowsers = sent.findLast((x) => x.frame.type === 'settings' && !x.cid)?.frame.settings as { registrationProfile?: Record<string, string> } | undefined;
check('the browsers get the new settings', toBrowsers?.registrationProfile?.company === 'Example GmbH', toBrowsers);
check('the chat says what was set', readHistory('ada').some((e) => e.role === 'event' && e.text.includes('Ada changed settings') && e.text.includes('company Example GmbH')));
const shared = peered.findLast((d) => d.kind === 'snapshot')?.snapshot?.settings as { registrationProfile?: Record<string, string>; updatedAt?: string } | undefined;
check('the other machines get it in the snapshot', shared?.registrationProfile?.company === 'Example GmbH' && shared.updatedAt === settings.loadSettings().updatedAt, shared);

const r2 = await call({ registration_profile: { phone: '030 123', website: '' } });
const p2 = settings.loadSettings().registrationProfile;
check('fields merge, "" clears one', !r2.error && p2?.phone === '030 123' && !('website' in p2) && p2.company === 'Example GmbH', p2);
const r3 = await call({ speech_terms: ['OpenFolk', 'Coolify', 'openfolk'] });
check('speech terms replace the list, without doubles', !r3.error && JSON.stringify(settings.speechTerms()) === '["OpenFolk","Coolify"]', settings.speechTerms());

// ---- harmless account and machine settings: at once
const r4 = await call({ account: { explain: true, readAloud: 'device' }, machine: { idleMinutes: 20, voicePreload: false, botBrowserHidden: true } });
check('harmless settings: saved at once', !r4.error && asked.length === 0 && settings.explainMode() && settings.readAloudVoice() === 'device'
    && machine.machineSettings().idleMinutes === 20 && machine.machineSettings().botBrowserHidden, { r4, idle: machine.machineSettings().idleMinutes, hidden: machine.machineSettings().botBrowserHidden });
check('… the browsers get the machine settings', sent.some((x) => x.frame.type === 'machine_settings' && !x.cid));
check('… the answer says where', r4.text.includes('account') && r4.text.includes('machine WORKSTATION'), r4.text);

// ---- an approval level: a card; "Not now" saves nothing of the call
const r5 = await call({ account: { botApproval: 'never', language: 'de' } });
check('approval level: a card with what changes', asked.length === 1 && asked[0].tool === 'openfolk_settings_proposal' && String(asked[0].input.detail).includes('botApproval: never')
    && /wants to change settings/.test(String(asked[0].input.summary)), asked);
check('"Not now": nothing saved, the bot is told so', r5.error && /did not apply/.test(r5.text) && settings.botApproval() === 'write' && settings.loadSettings().language === 'en', r5);
answer = { behavior: 'allow' };
const r6 = await call({ account: { botApproval: 'never' }, machine: { gitPushUser: 'bot', gitPushHost: 'https://git.example.com/x' } });
check('"Apply": account and machine saved', !r6.error && settings.botApproval() === 'never' && machine.machineSettings().gitPushUser === 'bot'
    && machine.machineSettings().gitPushHost === 'git.example.com', { r6, m: machine.machineSettings() });

// ---- keys: from the vault or a file in the folder, never on the card
vault.saveVaultEntry({ id: '', name: 'PICTURE_KEY_TEST', note: '', bots: ['ada'], value: 'gm-secret-value-123' });
vault.saveVaultEntry({ id: '', name: 'NOT_FOR_ADA', note: '', bots: ['someone'], value: 'other-secret-456' });
fs.writeFileSync(path.join(folder, 'push.token'), 'push-token-789\n');
asked.length = 0;
const r7 = await call({ secrets: { gemini: { vault: 'PICTURE_KEY_TEST' }, git_push: { from_file: 'push.token' } } });
check('keys: stored from the vault and the file', !r7.error && settings.apiKey('gemini') === 'gm-secret-value-123' && machine.gitPushToken() === 'push-token-789', r7);
check('… after a card that names the source, not the value', asked.length === 1 && String(asked[0].input.detail).includes('PICTURE_KEY_TEST')
    && !String(asked[0].input.detail).includes('gm-secret') && !String(asked[0].input.detail).includes('push-token'), asked);
check('… neither in the answer nor in the chat', !r7.text.includes('gm-secret') && !readHistory('ada').some((e) => e.text.includes('gm-secret') || e.text.includes('push-token')));
asked.length = 0;
const r8 = await call({ secrets: { openai: { vault: 'NOT_FOR_ADA' } } });
check('a vault value the bot may not use: refused before any card', r8.error && asked.length === 0 && settings.apiKey('openai') === '', r8);
const r9 = await call({ secrets: { gemini: { remove: true } } });
check('remove: the key is gone', !r9.error && settings.apiKey('gemini') === '', r9);

// ---- refused: nothing changes; the other engines hand the arguments over unparsed
const stamp = settings.loadSettings().updatedAt;
const engine = engineToolsFor(s as never, m.toolHost as never).find((x) => x.name === 'set_settings')!;
asked.length = 0;
for (const [what, args] of [
    ['an unknown setting', { account: { gitHook: 'x' } }],
    ['a top-level setting', { botApproval: 'never' }],
    ['a wrong value', { account: { language: 'xx' } }],
    ['an unknown machine setting', { machine: { allowedRoots: ['C:/'] } }],
    ['an unknown key', { secrets: { stripe: { vault: 'X' } } }],
    ['two sources for a key', { secrets: { gemini: { vault: 'A', from_file: 'b' } } }],
    ['claim without a code', { relay: { action: 'claim', address: 'https://relay.example.com' } }],
    ['an unknown profile field', { registration_profile: { password: 'x' } }],
    ['nothing at all', {}],
] as const) {
    const r = await engine.run(args as never);
    check(`refused: ${what}`, r.error === true && settings.loadSettings().updatedAt === stamp && asked.length === 0, r);
}

// ---- in a chat with a person outside the account no card can be shown
const person = botTools({ bot: me, currentTurn: { chatId: 'p:someone' } } as never, m.toolHost as never).find((x) => x.name === 'set_settings')!;
const rp = await person.handler({ account: { pushPreview: 'full' } } as never, undefined);
check('person chat: refused without a card', rp.isError === true && asked.length === 0 && settings.pushPreview() === 'none', rp);

// ---- the relay: behind the card, its error comes back
const rr = await call({ relay: { action: 'claim', address: 'http://127.0.0.1:9', code: 'ABCD-EFGH' } });
check('relay claim: card, then the error of the claim', asked.length === 1 && String(asked[0].input.detail).includes('127.0.0.1:9') && rr.error && /relay:/.test(rr.text), rr);

// ---- get_settings
const g = await run('get_settings', {});
check('get_settings: account, machine and which keys are stored', g.text.includes('"explain":true') && g.text.includes('"idleMinutes":20') && g.text.includes('git_push stored')
    && g.text.includes('gemini none') && !g.text.includes('push-token'), g.text);

// A vault value never lands in the settings, which travel unencrypted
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

// the bot's folder stays watched by the bot manager, which Windows answers with EBUSY: a leftover temp folder is fine
for (const d of [process.env.DATA_DIR!, process.env.CLAUDE_CONFIG_DIR!, folder]) {
    try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch { /* still in use */ }
}
if (failures) process.exit(1);
console.log('all tests passed');
// the bot manager's timers and watchers keep the process alive
process.exit(0);
