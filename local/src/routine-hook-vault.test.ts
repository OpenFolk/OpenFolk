// A routine's webhook into the vault (routine_hook_vault in agent.ts):  node local/src/routine-hook-vault.test.ts
// Fills the fields a bot prepared, keeps the other fields and the routine, refuses to write over a value unasked, and
// neither an answer nor the log holds the address or the key.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hook-vault-bot-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hook-vault-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-hook-vault-claude-'));
process.env.E2E_KEY = Buffer.alloc(32, 8).toString('base64');
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = path.dirname(folder);
const bots = await import('./bots.ts');
const { saveVaultEntry, vaultEntries, vaultEnv, vaultViews } = await import('./vault.ts');
const { loadRoutines, saveRoutine } = await import('./routines.ts');
const { checkClientFrame } = await import('./frames.ts');
const { BotManager } = await import('./agent.ts');
const { inAccount } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

type Answer = { type: string; ok?: boolean; entry?: string; message?: string };
const sent: Answer[] = [];
const logged: string[] = [];
const log = console.log;
inAccount('main', () => {
    const base = { role: '', folder, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
    for (const [id, name] of [['hanna', 'Hanna'], ['carlo', 'Carlo'], ['ben', 'Ben']]) bots.saveBot({ ...base, id, name });
    const routine = saveRoutine({ id: '', botId: 'hanna', name: 'Alarm', cron: '', prompt: 'Check.', enabled: true, hook: { payload: true, signed: true } });
    const entry = saveVaultEntry({ id: '', name: 'TRIP_WEBHOOK_URL', title: 'Alarm Webhook', note: 'prepared', bots: ['hanna'], fields: [
        { id: '', label: 'Address', name: 'TRIP_WEBHOOK_URL', secret: false, value: '' }, { id: '', label: 'Key', name: 'TRIP_WEBHOOK_KEY', secret: true, value: '' },
        { id: '', label: 'Later', name: 'TRIP_OTHER', secret: true, value: '' },
    ] }, { by: 'hanna' });
    const m = new BotManager((f) => { sent.push(f as never); }) as unknown as { handle(f: unknown, cid: string): void };
    const ask = (f: Record<string, unknown>): Answer => {
        const frame = { type: 'routine_hook_vault', id: 'q1', routineId: routine.id, entryId: entry.id, urlName: 'TRIP_WEBHOOK_URL', keyName: 'TRIP_WEBHOOK_KEY', bots: ['hanna', 'carlo'], ...f };
        if (!checkClientFrame(frame).ok) check('a valid frame', false, frame);
        console.log = (...a) => { logged.push(a.join(' ')); };
        try { m.handle(frame, 'c1'); } finally { console.log = log; }
        return sent.findLast((x) => x.type === 'routine_hook_vault')!;
    };
    const { token, secret } = routine.hook!;

    let a = ask({});
    const env = vaultEnv('carlo');
    check('the prepared fields are filled: address and key', a.ok === true && env.TRIP_WEBHOOK_URL?.endsWith(`/hook/${token}`) && env.TRIP_WEBHOOK_KEY === secret, a);
    check('… in the same entry, its title, note and the other field kept', vaultEntries().length === 1 && a.entry === 'Alarm Webhook' && vaultEntries()[0].note === 'prepared' && vaultViews()[0].fields?.find((f) => f.name === 'TRIP_OTHER')?.missing === true, vaultViews());
    check('… for the chosen bots alone', vaultEnv('hanna').TRIP_WEBHOOK_KEY === secret && vaultEnv('ben').TRIP_WEBHOOK_KEY === undefined);
    check('… the address counts as a secret', vaultViews()[0].fields?.every((f) => f.secret && f.value === undefined) === true);
    check('the routine keeps its address and key', JSON.stringify(loadRoutines()[0].hook) === JSON.stringify(routine.hook));
    check('the same values again are fine', ask({}).ok === true);

    saveRoutine({ id: routine.id, botId: 'hanna', name: 'Alarm', cron: '', prompt: 'Check.', enabled: true, hook: { payload: true, signed: true, renew: true } });
    const renewed = loadRoutines()[0].hook!;
    a = ask({});
    check('another value there: refused with the reason, nothing changed', a.ok === false && !!a.message?.includes('TRIP_WEBHOOK_URL') && vaultEnv('carlo').TRIP_WEBHOOK_KEY === secret, a);
    check('… and written over with "replace"', ask({ replace: true }).ok === true && vaultEnv('carlo').TRIP_WEBHOOK_KEY === renewed.secret);

    a = ask({ entryId: '', title: 'Second', urlName: 'SECOND_URL', keyName: 'SECOND_KEY', bots: null });
    check('a new entry', a.ok === true && a.entry === 'Second' && vaultEnv('ben').SECOND_KEY === renewed.secret, a);
    check('a name of another entry is refused', ask({ entryId: '', title: 'Third' }).ok === false && vaultEntries().length === 2);
    check('an entry and a routine that are gone are refused', ask({ entryId: 'gone' }).ok === false && ask({ routineId: 'gone' }).ok === false);
    const out = JSON.stringify(sent.filter((f) => f.type !== 'routines')) + logged.join('\n');
    check('neither the answers nor the log hold a value', ![token, secret, renewed.token, renewed.secret].some((v) => out.includes(v)) && logged.some((l) => l.includes('TRIP_WEBHOOK_KEY')));
});
if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all ok');
process.exit(0);
