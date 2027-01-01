// A bot adds an allowed folder (set_settings allowed_folders) and proposes an account (create_account) or a new name and
// picture of its own (set_account), each behind a card:  node local/src/account-folder-tool.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const real = (p: string) => fs.realpathSync.native(p);
const tmp = real(fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-account-folder-')));
const dir = (n: string) => { const d = path.join(tmp, n); fs.mkdirSync(d); return d; };
const [data, work, extra, other] = ['data', 'work', 'extra', 'other'].map(dir);
const envFile = path.join(tmp, 'backend.env');
fs.writeFileSync(envFile, `FIRST=1\nALLOWED_ROOTS=${work}\nLAST=2\n`);
process.env.OPENFOLK_ENV_FILE = envFile; // never the checkout's own .env
delete process.env.ALLOWED_ROOTS;
process.env.DATA_DIR = data;
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = dir('claude');
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = '';
const bots = await import('./bots.ts');
const { config } = await import('./config.ts');
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { checkClientFrame } = await import('./frames.ts');
const { readHistory } = await import('./history.ts');
const { setPeople } = await import('./people.ts');
const { accountPath } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const slash = (p: string) => p.replace(/\\/g, '/');

const me = bots.saveBot({ id: 'ada', name: 'Ada', role: '', folder: work, model: 'default', tone: '', avatar: '', approval: 'never', machine: 'workstation' });
type Card = { id: string; tool: string; detail: string; account?: { name: string; reach?: string; machines?: string[] }; accountChange?: { id: string; name?: string; avatar?: string } };
const cards: Card[] = [];
/** What the user's device answers to the next card. */
let answer: Record<string, unknown> = { allow: false };
type Inner = { toolHost: unknown; updateAgents: (o: string[]) => void; handle: (f: unknown, cid: string) => void };
const m = new BotManager((f) => {
    const frame = f as unknown as { type: string; approval: Card };
    if (frame.type !== 'approval') return;
    cards.push(frame.approval);
    const reply = { type: 'approval_reply', id: frame.approval.id, ...answer };
    const ok = checkClientFrame(reply);
    if (!ok.ok) check('the answer passes the frame check', false, ok);
    setTimeout(() => m.handle(reply, 'browser'), 0);
}, () => undefined) as unknown as Inner;
m.updateAgents(['workstation']);
const session = (chatId: string) => ({ bot: me, currentTurn: { chatId, from: 'me' }, state: 'thinking', setState() { /* not shown here */ } });
const run = async (name: string, args: Record<string, unknown>, chatId = 'ada') => {
    const r = await botTools(session(chatId) as never, m.toolHost as never).find((x) => x.name === name)!.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};
const env = () => fs.readFileSync(envFile, 'utf8');
const before = env();

// ---- allowed folders
let r = await run('set_settings', { allowed_folders: { add: [extra] } });
check('"Not now": a card although the bot never asks, nothing written', r.error && cards.length === 1 && env() === before && !bots.underAllowedRoot(extra), r);
check('… the card names the folder', cards[0].detail.includes(`+ ${slash(extra)}`), cards[0]);
answer = { allow: true };
r = await run('set_settings', { allowed_folders: { add: [extra] } });
check('"Apply": in the .env, the other lines stay', !r.error && env() === `FIRST=1\nALLOWED_ROOTS=${slash(work)};${slash(extra)}\nLAST=2\n`, { r, env: env() });
check('… and in force without a restart', bots.underAllowedRoot(extra) && !bots.underAllowedRoot(other), config.allowedRoots);
check('get_settings names it', (await run('get_settings', {})).text.includes(extra));

cards.length = 0;
const stand = env();
fs.writeFileSync(path.join(tmp, 'file.txt'), '');
fs.mkdirSync(path.join(tmp, 'a;b'));
for (const [what, change] of [
    ['a folder that is not there', { add: [path.join(tmp, 'missing')] }],
    ['a file', { add: [path.join(tmp, 'file.txt')] }],
    ['a relative path', { add: ['extra'] }],
    ['a folder with ";"', { add: [path.join(tmp, 'a;b')] }],
    ['a folder allowed already', { add: [extra] }],
    ['removing one that is not on the list', { remove: [other] }],
    ['removing the last ones', { remove: [work, extra] }],
    ['removing the folder a bot works in', { remove: [work] }],
    ['an unknown field', { set: [other] }],
] as const) {
    r = await run('set_settings', { allowed_folders: change });
    check(`refused without a card: ${what}`, r.error && cards.length === 0 && env() === stand, r);
}
const link = path.join(work, 'link');
fs.symlinkSync(other, link, 'junction');
r = await run('set_settings', { allowed_folders: { add: [link] } });
check('a link: the card and the .env name where it leads', !r.error && cards[0]?.detail.includes(slash(other)) && env().includes(slash(other)), { r, cards });
r = await run('set_settings', { allowed_folders: { remove: [extra, other] } });
check('remove: off the list again', !r.error && !bots.underAllowedRoot(extra) && env().includes(`ALLOWED_ROOTS=${slash(work)}\n`), { r, env: env() });
r = await run('set_settings', { allowed_folders: { add: [extra] } }, 'p:someone');
check('chat with a person: refused', r.error && !bots.underAllowedRoot(extra), r);

// ---- accounts
cards.length = 0;
answer = { allow: true, answers: { account: 'workshop' } };
r = await run('create_account', { name: ' Workshop ', admins_only: true, machines: ['WORKSTATION'] });
check('create_account: the card carries what the device has to create', cards[0]?.tool === 'openfolk_account_proposal'
    && JSON.stringify(cards[0].account) === JSON.stringify({ name: 'Workshop', reach: 'admins', machines: ['workstation'] }), cards[0]);
check('… the bot gets the id, the chat a line', !r.error && r.text.includes('(workshop)') && readHistory('ada').some((e) => e.role === 'event' && e.text.includes('Workshop') && e.text.includes('Setup')), r);
answer = { allow: true };
r = await run('create_account', { name: 'Second' });
check('allowed by an older app, which made nothing: said so', r.error && /older/.test(r.text), r);
answer = { allow: false, message: 'An account with this name exists already.' };
r = await run('create_account', { name: 'Second' });
check('refused by the relay: its reason reaches the bot', r.error && r.text.includes('exists already'), r);
cards.length = 0;
check('chat with a person: refused without a card', (await run('create_account', { name: 'Third' }, 'p:someone')).error && cards.length === 0);
check('no name: refused without a card', (await run('create_account', { name: '  ' })).error && cards.length === 0);

// ---- the account's own name and picture
setPeople([{ id: 'main', name: 'Main', admin: true }, { id: 'kim', name: 'Kim', admin: false }] as never);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);
// a picture the user sent in the chat; the bot's folder lies in the temp folder here, whose files are not handed out (avatar-tool.test.ts)
const uploads = accountPath('uploads', 'ada');
fs.mkdirSync(uploads, { recursive: true });
const pic = (n: string) => path.join(uploads, n);
fs.writeFileSync(pic('me.png'), png);
fs.writeFileSync(pic('big.png'), Buffer.concat([png, Buffer.alloc(120_000)]));
fs.writeFileSync(pic('me.gif'), 'GIF89a.......');
const url = `data:image/png;base64,${png.toString('base64')}`;
cards.length = 0;
answer = { allow: true, answers: { account: 'main' } };
r = await run('set_account', { name: ' Rudolf ', picture: pic('me.png') });
check('set_account: the card carries name and picture of the own account', cards[0]?.tool === 'openfolk_account_change' && !cards[0].account
    && JSON.stringify(cards[0].accountChange) === JSON.stringify({ id: 'main', name: 'Rudolf', avatar: url }) && cards[0].detail.includes('Main → Rudolf'), cards[0]);
check('… the bot hears it is changed, the chat gets a line', !r.error && readHistory('ada').some((e) => e.role === 'event' && e.text.includes('Main → Rudolf') && e.text.includes('Setup')), r);
answer = { allow: true };
r = await run('set_account', { name: 'Rudolf' });
check('allowed by an older app, which changed nothing: said so', r.error && /older/.test(r.text), r);
answer = { allow: false, message: 'taken' };
r = await run('set_account', { name: 'Rudolf' });
check('refused: the reason reaches the bot', r.error && r.text.includes('taken'), r);
cards.length = 0;
for (const [what, args, says, chat] of [
    ['a chat with a person', { name: 'Rudolf' }, /chat with the user/, 'p:someone'],
    ['nothing given', {}, /Nothing to change/, 'ada'],
    ['the name it has', { name: 'Main' }, /Nothing to change/, 'ada'],
    ['no picture to remove', { picture: '' }, /Nothing to change/, 'ada'],
    ['the name of another account', { name: 'kim' }, /another account/, 'ada'],
    ['a GIF', { picture: pic('me.gif') }, /PNG, JPEG or WebP/, 'ada'],
    ['a picture that is too large', { picture: pic('big.png') }, /at most 112 KB/, 'ada'],
    ['a secret file', { picture: path.join(work, '.env') }, /not handed out/, 'ada'],
] as const) {
    r = await run('set_account', args, chat);
    check(`set_account refused without a card: ${what}`, r.error && says.test(r.text) && cards.length === 0, r);
}

if (failures) process.exit(1);
console.log('all tests passed');
process.exit(0);
