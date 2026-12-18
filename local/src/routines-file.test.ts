// Tests for the routines in the folder's routines.md:  node local/src/routines-file.test.ts
// The store's routines are written into the file of their folder; changes in the file come back, a new routine or a
// new check from it waits for approval; a section the file loses deletes its routine; a broken one is reported and
// keeps the file as it is; a file of the project's own by that name is left alone.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routines-file-'));
process.env.ROUTINES_FILE = 'on';
process.env.MACHINE_NAME = 'workstation';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routines-folders-'));
process.env.ALLOWED_ROOTS = root;
const shop = path.join(root, 'shop');
const blog = path.join(root, 'blog');
const away = path.join(root, 'away');
const repo = path.join(root, 'repo');
for (const f of [shop, blog, away, repo]) fs.mkdirSync(f);

const bots = await import('./bots.ts');
const { approveRoutine, loadRoutines, mayRun, saveRoutine, wakeSchedule } = await import('./routines.ts');
const { hookEntries } = await import('./hooks.ts');
const { parseRoutinesFile, renderRoutinesFile, syncRoutineFiles } = await import('./routines-file.ts');
const { tombstones } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: 'workstation' };
bots.saveBot({ ...base, id: 'ada', name: 'Ada', folder: shop });
bots.saveBot({ ...base, id: 'bob', name: 'Bob', folder: shop });
bots.saveBot({ ...base, id: 'cy', name: 'Cy', folder: blog });
bots.saveBot({ ...base, id: 'rex', name: 'Rex', folder: repo });
// a bot of another machine comes with the sync
bots.saveBots([...bots.loadBots(), { ...base, id: 'far', name: 'Far', folder: away.replace(/\\/g, '/'), machine: 'laptop' } as never]);

{
    // a nested comment marker cannot survive the stripping of the id comment (code scanning)
    const [r] = parseRoutinesFile('## Daily <!--<!-- x -->-- id: a1 --> report\n\nDo it.\n');
    check('a heading keeps no comment marker in its name', !!r && !r.name.includes('<!--') && !r.name.includes('-->'), r?.name);
    const [open] = parseRoutinesFile('## Weekly <!-- id: b2 --> plan <!-- note\n\nDo it.\n');
    check('… and an unclosed one takes the rest of the line', open?.name === 'Weekly plan', open?.name);
}

const file = (folder: string) => path.join(folder, 'routines.md');
const read = (folder: string) => fs.readFileSync(file(folder), 'utf8');
let tick = 0;
/** Writes the file as an editor would, with a time of its own, so a change of the same size is seen too. */
const edit = (folder: string, text: string) => {
    fs.writeFileSync(file(folder), text);
    const t = new Date(Date.now() + ++tick * 2000);
    fs.utimesSync(file(folder), t, t);
};
const routine = (name: string) => loadRoutines().find((r) => r.name === name);

// ------------------------------------------------------------------ render and parse
const sample = renderRoutinesFile([
    { id: 'r1', botId: 'ada', name: 'Report', cron: '0 8 * * 1-5', prompt: '# Not a heading\nSum up the `orders`.\n## Neither', enabled: true, model: 'sonnet', check: 'git log -1 `x`', hook: { token: 't', secret: 's', payload: true, signed: true }, updatedAt: '' },
], bots.loadBots().filter((b) => b.id === 'ada' || b.id === 'bob'), 'de');
const parsed = parseRoutinesFile(sample);
check('render: one section with its id', parsed.length === 1 && parsed[0].id === 'r1' && parsed[0].name === 'Report', parsed);
check('render: fields in German', /- Zeitplan: `0 8 \* \* 1-5`/.test(sample) && /- Webhook: mit Inhalt, signiert/.test(sample) && /- Bot: Ada/.test(sample), sample);
check('render: no secret of the webhook in the file', !sample.includes('secret') && !/\bt\b.*token/.test(sample));
check('parse: the instruction comes back whole, headings in it too', parsed[0].prompt === '# Not a heading\nSum up the `orders`.\n## Neither', parsed[0].prompt);
check('parse: a check with backticks comes back', parsed[0].fields.check !== undefined && parsed[0].fields.check.includes('git log -1 `x`'), parsed[0].fields);

// ------------------------------------------------------------------ the store into the files
saveRoutine({ id: '', botId: 'ada', name: 'Orders', cron: '0 9 * * *', prompt: 'Check the orders.', enabled: true });
saveRoutine({ id: '', botId: 'cy', name: 'Posts', cron: '0 7 * * 1', prompt: 'Plan the posts.', enabled: false });
saveRoutine({ id: '', botId: 'far', name: 'Far away', cron: '0 6 * * *', prompt: 'Elsewhere.', enabled: true });
check('a save writes the routines.md of its folder', fs.existsSync(file(shop)) && read(shop).includes('## Orders <!-- id: '), fs.existsSync(file(shop)));
check('each folder its own file', fs.existsSync(file(blog)) && read(blog).includes('Plan the posts.') && !read(blog).includes('Orders'));
check('a bot on another machine: no file here', !fs.existsSync(file(away)));
check('a folder without routines gets no file', !fs.existsSync(file(repo)));
const quiet = syncRoutineFiles();
check('nothing changed: nothing to report', !quiet.changed && !quiet.problems.length, quiet);

// ------------------------------------------------------------------ the file into the store
const orders = routine('Orders')!;
edit(shop, read(shop).replace('Check the orders.', 'Check the orders and the returns.').replace('`0 9 * * *`', '`30 9 * * *`'));
let r = syncRoutineFiles();
check('an edited file changes the routine', r.changed && routine('Orders')?.prompt === 'Check the orders and the returns.' && routine('Orders')?.cron === '30 9 * * *', routine('Orders'));
check('same id, nothing waits: no new command', routine('Orders')?.id === orders.id && !routine('Orders')?.pending);

edit(shop, `${read(shop)}\n## Stock\n\n- Bot: Bob\n- Zeitplan: \`0 12 * * *\`\n\nCount the stock.\n`);
r = syncRoutineFiles();
const stock = routine('Stock');
check('a new section is a new routine of the bot it names', r.changed && stock?.botId === 'bob' && stock.prompt === 'Count the stock.', stock);
check('… and waits for approval', stock?.pending === 'new' && !mayRun(stock), stock?.pending);
check('… and gets its id written into the file', read(shop).includes(`## Stock <!-- id: ${stock?.id} -->`), read(shop));
check('a waiting routine is not in the wake schedule', !wakeSchedule(bots.loadBots()).some((e) => e.routineId === stock?.id));

edit(shop, read(shop).replace(/(## Orders[^\n]*\n\n(?:- [^\n]*\n)*)/, '$1- Vorprüfung: `git status`\n'));
syncRoutineFiles();
check('a new check from the file waits for approval', routine('Orders')?.check === 'git status' && routine('Orders')?.pending === 'check', routine('Orders'));
saveRoutine({ id: orders.id, botId: 'ada', name: 'Orders', cron: '30 9 * * *', prompt: routine('Orders')!.prompt, enabled: true });
check('a save from the app or the bot does not approve it', routine('Orders')?.pending === 'check');
const before = read(shop);
check('the approval clears it', approveRoutine(orders.id) && !routine('Orders')?.pending && mayRun(routine('Orders')!));
check('… and leaves the file as it is', read(shop) === before);

// a webhook from the file: an address of its own, kept over later edits, never in the file
edit(shop, read(shop).replace(/(## Orders[^\n]*\n\n)/, '$1- Webhook: with content\n'));
syncRoutineFiles();
const token = routine('Orders')?.hook?.token;
check('a webhook from the file gets an address', Boolean(token) && routine('Orders')?.hook?.payload === true, routine('Orders')?.hook);
check('… that the relay is told only once approved', hookEntries(loadRoutines(), bots.loadBots()).some((e) => e.routineId === orders.id));
edit(shop, read(shop).replace('Count the stock.', 'Count the stock twice.'));
syncRoutineFiles();
check('another edit keeps the webhook address', routine('Orders')?.hook?.token === token && !read(shop).includes(token ?? '-'));

// ------------------------------------------------------------------ deleting, broken sections, the file gone
edit(shop, read(shop).replace(/\n## Stock[\s\S]*$/, '\n'));
r = syncRoutineFiles();
check('a section the file lost deletes its routine', r.changed && !routine('Stock') && Boolean(tombstones()[`routine:${stock?.id}`]));

const broken = `${read(shop)}\n## Broken\n\n- Bot: Nobody\n- Schedule: \`0 1 * * *\`\n\nNever.\n\n## Bad time\n\n- Bot: Ada\n- Schedule: \`every day\`\n\nNo.\n`;
edit(shop, broken);
r = syncRoutineFiles();
check('broken sections are reported, each with its line', r.problems.length === 1 && r.problems[0].texts.length === 2 && /Nobody/.test(r.problems[0].texts[0]) && /every day/.test(r.problems[0].texts[1]), r.problems);
check('… nothing of them is taken', !routine('Broken') && !routine('Bad time') && Boolean(routine('Orders')));
check('… and the file stays as written', read(shop) === broken);
check('the same file again: reported once only', !syncRoutineFiles().problems.length);

fs.rmSync(file(blog));
syncRoutineFiles();
check('a deleted file is written again, its routines stay', fs.existsSync(file(blog)) && read(blog).includes('Plan the posts.') && Boolean(routine('Posts')));

// German field names and values, by hand
edit(blog, read(blog).replace(/- Active: no|- Aktiv: nein/, '- Aktiv: ja'));
syncRoutineFiles();
check('"Aktiv: ja" switches a routine on', routine('Posts')?.enabled === true, routine('Posts'));
edit(blog, read(blog).replace(/(## Posts[^\n]*\n\n)/, '$1- Leermeldung: ja\n'));
syncRoutineFiles();
check('"Leermeldung: ja" switches the note on a skipped run on', routine('Posts')?.notifySkipped === true && !routine('Posts')?.pending, routine('Posts'));
saveRoutine({ id: routine('Posts')!.id, botId: 'cy', name: 'Posts', cron: '0 7 * * 1', prompt: 'Plan the posts and the stories.', enabled: true });
check('… is written back with the next save', routine('Posts')?.notifySkipped === true && /- (Leermeldung|Skip note): (ja|yes)/.test(read(blog)), read(blog));
edit(blog, read(blog).replace(/- (Leermeldung|Skip note): (ja|yes)\n/, ''));
syncRoutineFiles();
check('… and without the line it is off again', !routine('Posts')?.notifySkipped, routine('Posts'));

// ------------------------------------------------------------------ a file of the project's own
fs.writeFileSync(file(repo), '# Routines\n\n## Daily standup\n\nWe meet at nine.\n');
saveRoutine({ id: '', botId: 'rex', name: 'Lint', cron: '0 5 * * *', prompt: 'Run the linter.', enabled: true });
check('a routines.md that is not OpenFolk\'s is left alone', read(repo) === '# Routines\n\n## Daily standup\n\nWe meet at nine.\n' && Boolean(routine('Lint')) && !routine('Daily standup'));

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
