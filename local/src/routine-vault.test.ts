// The credentials of a routine's check:  node local/src/routine-vault.test.ts
// Without a choice the check gets all the bot's (vault and the folder's .env), with one only those named, also when the
// backend itself runs with a variable of that name. Kept through saves, in routines.md, on the approval card; more
// credentials from the file wait for the user, fewer do not.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-vault-'));
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-vault-claude-'));
process.env.ROUTINES_FILE = 'off';
process.env.MACHINE_NAME = 'desk';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-vault-bot-'));
process.env.ALLOWED_ROOTS = folder;
process.env.MAIL_KEY = 'from-the-backend';
fs.writeFileSync(path.join(folder, '.env'), 'DB_PASSWORD=folder-value-1\n');
fs.writeFileSync(path.join(folder, 'check.mjs'), "console.log(['SHOP_KEY', 'MAIL_KEY', 'DB_PASSWORD'].filter((n) => process.env[n]).join() || 'none');\n");
const bots = await import('./bots.ts');
const { saveVaultEntry } = await import('./vault.ts');
const { copyRoutines, loadRoutines, saveRoutine } = await import('./routines.ts');
const { BotManager } = await import('./agent.ts');
const { checkClientFrame } = await import('./frames.ts');
const { renderRoutinesFile, takeRoutinesFile } = await import('./routines-file.ts');
const { routineCard } = await import('./routine-cards.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', folder, tone: '', avatar: '', approval: 'never' as const, model: 'opus', machine: 'desk' };
const ada = bots.saveBot({ ...base, id: 'ada', name: 'Ada' });
bots.saveBot({ ...base, id: 'bea', name: 'Bea' });
for (const name of ['SHOP_KEY', 'MAIL_KEY']) saveVaultEntry({ id: '', name, note: '', bots: null, value: `${name}-value` });

const m = new BotManager(() => undefined) as unknown as { updateAgents: (o: string[]) => void; runRoutine: (r: unknown) => void };
m.updateAgents(['desk']);
const input = { id: '', botId: 'ada', name: 'Sync', cron: '0 6 * * *', prompt: '', enabled: true, commandOnly: true, check: 'node check.mjs' };
let r = saveRoutine(input);
const saw = async (checkVault: string[] | null | undefined) => {
    r = saveRoutine({ ...input, id: r.id, ...(checkVault === undefined ? {} : { checkVault }) });
    const runs = loadRoutines().find((x) => x.id === r.id)!.runs?.length ?? 0;
    m.runRoutine(r);
    const now = () => loadRoutines().find((x) => x.id === r.id)!.runs ?? [];
    for (let i = 0; i < 200 && now().length === runs; i++) await new Promise((ok) => setTimeout(ok, 50));
    return now()[0]?.note ?? now()[0]?.error;
};
let got = await saw(undefined);
check('no choice: all the bot has', got === 'SHOP_KEY,MAIL_KEY,DB_PASSWORD', got);
got = await saw(['SHOP_KEY']);
check('one chosen: only that, also not the backend\'s own variable of a name left out', got === 'SHOP_KEY', got);
got = await saw(undefined);
check('a save without the field keeps the choice', got === 'SHOP_KEY', got);
got = await saw(['DB_PASSWORD']);
check('a variable of the folder\'s .env can be chosen', got === 'DB_PASSWORD', got);
got = await saw([]);
check('none chosen: none', got === 'none', got);
got = await saw(null);
check('null: all again', got === 'SHOP_KEY,MAIL_KEY,DB_PASSWORD', got);

const frame = (checkVault: unknown) => checkClientFrame({ type: 'routine_save', routine: { ...input, checkVault } }).ok;
check('the frame takes names and null, nothing else', frame(['A']) && frame(null) && frame([]) && !frame('A'));

// ---- routines.md
r = saveRoutine({ ...input, id: r.id, checkVault: ['SHOP_KEY'] });
check('a copy keeps the choice', copyRoutines('ada', 'bea')[0]?.checkVault?.join() === 'SHOP_KEY');
for (const lang of ['de', 'en'] as const) {
    const text = renderRoutinesFile([r], [ada], lang);
    const line = lang === 'de' ? '- Vorprüfung-Tresor: ' : '- Check vault: ';
    const take = (to: string) => takeRoutinesFile(text.replace(`${line}SHOP_KEY\n`, to), [r], [ada]).routines[0];
    const same = take(`${line}SHOP_KEY\n`);
    check(`${lang}: written and read back unchanged`, text.includes(`${line}SHOP_KEY\n`) && same.checkVault?.join() === 'SHOP_KEY' && same.updatedAt === r.updatedAt && !same.pending, text);
    const none = take(`${line}${lang === 'de' ? 'keiner' : 'none'}\n`);
    check(`${lang}: fewer needs no approval`, none.checkVault?.length === 0 && !none.pending, none);
    const more = take(`${line}SHOP_KEY, MAIL_KEY\n`);
    check(`${lang}: one more waits for the user`, more.checkVault?.join() === 'SHOP_KEY,MAIL_KEY' && more.pending === 'check', more);
    const all = take('');
    check(`${lang}: the line gone means all, and waits too`, all.checkVault === undefined && all.pending === 'check', all);
    const card = routineCard(more, ada, 'desk', 'desk', (x) => x);
    check(`${lang}: the card names the credentials`, !!card?.detail.includes('SHOP_KEY, MAIL_KEY'), card?.detail);
}
check('without a check there is no choice', saveRoutine({ ...input, id: r.id, prompt: 'x', commandOnly: false, check: '' }).checkVault === undefined);

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
