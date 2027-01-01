// A bot asks for its routine's webhook in the vault (webhook_to_vault in agent.ts):  node local/src/webhook-to-vault.test.ts
// Nothing is saved before the user approves the card, whatever the bot's level; neither card, answer nor log holds a value.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hook-tool-bot-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hook-tool-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hook-tool-claude-'));
process.env.E2E_KEY = Buffer.alloc(32, 8).toString('base64');
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = path.dirname(folder);
const bots = await import('./bots.ts');
const { saveVaultEntry, vaultEntries, vaultEnv } = await import('./vault.ts');
const { saveRoutine } = await import('./routines.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { inAccount } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

type Card = { id: string; tool: string; summary: string; detail: string; kind: string; rememberable?: boolean };
type Sent = { type: string; approval?: Card };
const sent: Sent[] = [];
const logged: string[] = [];
const log = console.log;

await inAccount('main', async () => {
    const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
    for (const [id, name] of [['hanna', 'Hanna'], ['carlo', 'Carlo'], ['ben', 'Ben']]) bots.saveBot({ ...base, id, name });
    const routine = saveRoutine({ id: '', botId: 'hanna', name: 'Alarm', cron: '', prompt: 'Check.', enabled: true, hook: { payload: true, signed: true } });
    saveRoutine({ id: '', botId: 'ben', name: 'Bens', cron: '', prompt: 'Check.', enabled: true, hook: { payload: true, signed: true } });
    const { token, secret } = routine.hook!;
    const prepared = saveVaultEntry({ id: '', name: 'TRIP_WEBHOOK_URL', title: 'Alarm Webhook', note: 'prepared', bots: ['hanna', 'ben'], fields: [
        { id: '', label: 'Address', name: 'TRIP_WEBHOOK_URL', secret: false, value: '' }, { id: '', label: 'Key', name: 'TRIP_WEBHOOK_KEY', secret: true, value: '' },
        { id: '', label: 'Later', name: 'TRIP_OTHER', secret: true, value: 'another-secret' },
    ] }, { by: 'hanna' });
    saveVaultEntry({ id: '', name: 'BEN_SECRET', title: 'Bens entry', note: '', bots: ['ben'], value: 'bens-secret-value' });

    type Settle = (r: { behavior: string; message?: string }, text: string) => void;
    const m = new BotManager((f) => { sent.push(f as never); }) as unknown as { toolHost: never; approvals: Map<string, { settle: Settle }> };
    const session = { bot: bots.findBot('hanna')!, key: 'hanna', currentTurn: { chatId: 'hanna' }, state: 'thinking', setState() { /* a bare session */ }, reload() { /* none */ } };
    const args = { routine: 'alarm', entry: 'Alarm Webhook', url_name: 'TRIP_WEBHOOK_URL', key_name: 'TRIP_WEBHOOK_KEY', bots: ['Carlo'] };
    /** Calls the tool; `answer` settles the card, called with what the vault held while it was open. */
    const call = async (a: Record<string, unknown>, answer?: 'allow' | 'deny', meanwhile?: () => void) => {
        const from = sent.length;
        console.log = (...x) => { logged.push(x.join(' ')); };
        try {
            const running = botTools(session as never, m.toolHost).find((t) => t.name === 'webhook_to_vault')!.handler({ ...args, ...a } as never, undefined);
            await new Promise((r) => setTimeout(r, 20));
            const card = sent.slice(from).find((f) => f.type === 'approval')?.approval;
            const open = { hanna: vaultEnv('hanna'), carlo: vaultEnv('carlo') };
            meanwhile?.();
            if (card && answer) m.approvals.get(card.id)!.settle({ behavior: answer }, answer);
            const r = await running;
            return { card, open, error: !!r.isError, text: r.content.map((c) => (c.type === 'text' ? c.text : '')).join('') };
        } finally { console.log = log; }
    };

    let r = await call({}, 'deny');
    check('a card comes although the bot runs without approvals', r.card?.tool === 'openfolk_hook_vault' && r.card.kind === 'tool' && !r.card.rememberable, r.card);
    check('… it names routine, entry, variables and bots', ['Alarm Webhook', 'TRIP_WEBHOOK_URL', 'TRIP_WEBHOOK_KEY', 'Hanna, Carlo'].every((x) => r.card!.detail.includes(x)) && r.card!.summary.includes('Alarm'), r.card);
    check('… who loses the entry, and what else is in it', r.card!.detail.includes('Ben') && r.card!.detail.includes('TRIP_OTHER'), r.card);
    check('declined: an error, nothing saved', r.error && !vaultEnv('hanna').TRIP_WEBHOOK_KEY && !vaultEnv('carlo').TRIP_OTHER, r.text);

    r = await call({}, 'allow', () => { saveVaultEntry({ id: prepared.id, name: 'TRIP_WEBHOOK_URL', title: 'Alarm Webhook', note: 'changed', bots: null, fields: vaultEntries().find((e) => e.id === prepared.id)!.fields!.map(({ value: _v, ...f }) => f) }); });
    check('an entry changed while the card is open: not saved', r.error && !vaultEnv('hanna').TRIP_WEBHOOK_KEY, r.text);

    r = await call({}, 'allow');
    check('while the card is open nothing is saved', !!r.card && !r.open.hanna.TRIP_WEBHOOK_KEY && !r.open.carlo.TRIP_WEBHOOK_KEY);
    check('approved: address and key in the prepared entry', !r.error && vaultEnv('carlo').TRIP_WEBHOOK_URL?.endsWith(`/hook/${token}`) && vaultEnv('carlo').TRIP_WEBHOOK_KEY === secret && vaultEntries().length === 2, r.text);
    check('… for these bots alone, the other field kept', vaultEnv('hanna').TRIP_OTHER === 'another-secret' && vaultEnv('ben').TRIP_WEBHOOK_KEY === undefined);

    saveRoutine({ id: routine.id, botId: 'hanna', name: 'Alarm', cron: '', prompt: 'Check.', enabled: true, hook: { payload: true, signed: true, renew: true } });
    r = await call({});
    check('another value there: refused without a card', r.error && !r.card && r.text.includes('TRIP_WEBHOOK_URL'), r);
    r = await call({ replace: true }, 'allow');
    check('… with replace it asks and overwrites', !r.error && !!r.card && vaultEnv('carlo').TRIP_WEBHOOK_KEY !== secret, r.text);

    for (const [name, a] of [
        ['another bot\'s routine', { routine: 'Bens' }], ['an unknown bot', { bots: ['Nobody'] }], ['a reserved name', { url_name: 'NODE_OPTIONS' }],
        ['the same name twice', { key_name: 'TRIP_WEBHOOK_URL' }], ['a name of an entry the bot does not have', { entry: 'Bens entry', url_name: 'BEN_SECRET' }],
    ] as [string, Record<string, unknown>][]) {
        r = await call(a);
        check(`${name}: refused without a card`, r.error && !r.card, r);
    }
    r = await call({ entry: 'Fresh', url_name: 'FRESH_URL', key_name: undefined, bots: undefined }, 'allow');
    check('a new entry, for the bot itself, without a key', !r.error && !!vaultEnv('hanna').FRESH_URL && !vaultEnv('carlo').FRESH_URL && vaultEntries().length === 3, r.text);

    const out = JSON.stringify(sent.filter((f) => f.type !== 'routines')) + logged.join('\n') + r.text;
    const secrets = [token, secret, vaultEnv('carlo').TRIP_WEBHOOK_KEY, vaultEnv('carlo').TRIP_WEBHOOK_URL, 'another-secret'];
    check('no card, answer or log line holds a value', !secrets.some((v) => out.includes(v)));
});
if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all ok');
process.exit(0);
