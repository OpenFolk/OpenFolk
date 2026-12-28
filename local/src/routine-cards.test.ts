// Tests for the approval cards of waiting routines (wish of the user, 2026-12-28):  node local/src/routine-cards.test.ts
// A routine from the routines.md that waits shows a card in its bot's chat, word for word; it survives a restart, a change
// makes it void, the approval on the routine's page takes it away, and a "no" holds until the routine changes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-cards-'));
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-cards-claude-'));
process.env.MACHINE_NAME = 'desk';
delete process.env.ROUTINES_FILE;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-routine-cards-root-'));
process.env.ALLOWED_ROOTS = root;
const folder = path.join(root, 'shop');
fs.mkdirSync(folder);
const bots = await import('./bots.ts');
const { loadRoutines, mayRun, saveRoutine } = await import('./routines.ts');
const { syncRoutineFiles } = await import('./routines-file.ts');
const { BotManager } = await import('./agent.ts');
const { loadSettings, saveSettings } = await import('./settings.ts');
const { readVisible } = await import('./history.ts');
import type { Approval, ClientFrame } from '../../shared/protocol.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failures++;
};
saveSettings({ ...loadSettings(), language: 'en' } as never);
bots.saveBot({ role: '', folder, tone: '', avatar: '', approval: 'never' as const, machine: 'desk', id: 'ada', name: 'Ada', model: 'opus' });
saveRoutine({ id: '', botId: 'ada', name: 'Old', cron: '0 8 * * *', prompt: 'Old one.', enabled: true });
syncRoutineFiles();
const file = path.join(folder, 'routines.md');
let tick = 0;
const edit = (text: string) => {
    fs.writeFileSync(file, text);
    // a time of its own for each edit: the look at the file goes by time and size
    const at = new Date(Date.now() + ++tick * 1000);
    fs.utimesSync(file, at, at);
};
const read = () => fs.readFileSync(file, 'utf8');
const routine = (name: string) => loadRoutines().find((r) => r.name === name)!;

type Inner = {
    updateAgents: (o: string[]) => void; send: (f: Record<string, unknown>, cid?: string) => void; handle: (f: ClientFrame, cid: string) => void; sendBots: (cid?: string) => void;
    routineFilesChanged: (r: unknown) => void; refreshRoutineCards: () => void; tellRoutineCards: () => void; digestFrom: number;
    pushRequest: (n: { title: string; body: string; url: string }, kind: string, chatId: string, pending: () => boolean) => void;
};
let frames: Record<string, unknown>[] = [];
let pushes: { title: string; body: string; url: string; pending: () => boolean }[] = [];
const manager = () => {
    const m = new BotManager(() => undefined) as unknown as Inner;
    m.send = (f) => { frames.push(f); };
    m.pushRequest = (n, _kind, _chat, pending) => { pushes.push({ ...n, pending }); };
    m.updateAgents(['desk']);
    m.digestFrom = 0;
    m.refreshRoutineCards();
    return m;
};
const look = (m: Inner) => m.routineFilesChanged(syncRoutineFiles());
const sent = () => frames.filter((f) => f.type === 'approval').map((f) => f.approval as Approval);
const done = () => frames.filter((f) => f.type === 'approval_done');
const listed = (m: Inner) => {
    frames = [];
    m.sendBots();
    return (frames.find((f) => f.type === 'bots')?.approvals ?? []) as Approval[];
};

let m = manager();
frames = [];
edit(`${read()}\n## Stock\n\n- Bot: Ada\n- Zeitplan: \`15 6 * * 1\`\n- Vorprüfung: \`git status\`\n\nCount the stock.\nEvery shelf.\n`);
look(m);
let [card] = sent();
check('a new routine from the file: one card in the bot\'s chat', sent().length === 1 && card.chatId === 'ada' && card.kind === 'tool' && card.machine === 'desk', sent());
check('… with name, schedule, command and instruction word for word', card.summary.includes('Stock') && card.detail.includes('15 6 * * 1') && card.detail.includes('git status') && card.detail.includes('Count the stock.\nEvery shelf.'), card);
check('… nothing for a routine that does not wait', !sent().some((a) => a.summary.includes('Old')));
m.tellRoutineCards();
m.tellRoutineCards();
check('one push, to the bot\'s chat', pushes.length === 1 && pushes[0].url === '/?chat=ada' && pushes[0].pending(), pushes);

m = manager();
check('after a restart it is there again', listed(m).some((a) => a.id === card.id));
m.tellRoutineCards();
check('… without a second push', pushes.length === 1, pushes);

const old = card.id;
frames = [];
edit(read().replace('Every shelf.', 'Delete every shelf.'));
look(m);
[card] = sent();
check('a change: the old card goes, a new one shows the new text', done().some((f) => f.id === old) && card?.id !== old && card?.detail.includes('Delete every shelf.'), frames.map((f) => f.type));
frames = [];
m.handle({ type: 'approval_reply', id: old, allow: true }, 'c1');
check('the old card approves nothing', routine('Stock').pending === 'new' && frames.some((f) => f.type === 'error'), routine('Stock'));
// changed in the store a moment ago, the card not redrawn yet
const s = routine('Stock');
saveRoutine({ id: s.id, botId: 'ada', name: 'Stock', cron: s.cron, prompt: 'Something else.', enabled: true });
m.handle({ type: 'approval_reply', id: card.id, allow: true }, 'c1');
check('… nor one whose routine changed a moment ago', routine('Stock').pending === 'new');

card = listed(m)[0];
frames = [];
m.handle({ type: 'approval_reply', id: card.id, allow: false }, 'c1');
check('declined: stays, does not run, the card is gone', routine('Stock').pending === 'new' && !mayRun(routine('Stock')) && done().some((f) => f.id === card.id) && !listed(m).length);
frames = [];
m.handle({ type: 'routines' }, 'c1');
const shown = (frames.find((f) => f.type === 'routines')?.routines ?? []) as { name: string; declined?: string }[];
check('… the app says so', !!shown.find((r) => r.name === 'Stock')?.declined, shown);
m = manager();
check('… also after a restart', !listed(m).length);
saveRoutine({ id: s.id, botId: 'ada', name: 'Stock', cron: s.cron, prompt: 'Something else.', enabled: false });
m.refreshRoutineCards();
check('… switching it off or on does not ask again', !listed(m).length && routine('Stock').enabled === false);
saveRoutine({ id: s.id, botId: 'ada', name: 'Stock', cron: s.cron, prompt: 'Count again.', enabled: true });
m.refreshRoutineCards();
card = listed(m)[0];
check('… a change does', card?.detail.includes('Count again.'), card);

frames = [];
m.handle({ type: 'approval_reply', id: card.id, allow: true }, 'c1');
check('approved on the card: it may run, saved, the card is gone', mayRun(routine('Stock')) && !routine('Stock').declined && done().some((f) => f.id === card.id) && !listed(m).length);
check('… the chat keeps a line', readVisible('ada').some((x) => x.role === 'event' && x.text.includes('Stock') && x.text.startsWith('✓')), readVisible('ada'));
look(m);
check('… and the file does not make it wait again', mayRun(routine('Stock')));

edit(read().replace('`git status`', '`git fetch`'));
look(m);
card = listed(m)[0];
check('a new check: a card again', routine('Stock').pending === 'check' && card?.detail.includes('git fetch'), card);
frames = [];
m.handle({ type: 'routine_approve', id: routine('Stock').id }, 'c1');
check('approved on the routine\'s page: the card goes', mayRun(routine('Stock')) && done().some((f) => f.id === card.id) && !listed(m).length);

pushes = [];
edit(`${read()}\n## One\n\n- Bot: Ada\n- Zeitplan: \`0 7 * * *\`\n\nOne.\n\n## Two\n\n- Bot: Ada\n- Zeitplan: \`0 7 * * *\`\n- Aktiv: nein\n\nTwo.\n`);
look(m);
m.tellRoutineCards();
check('several at once: a card each, one push', listed(m).length === 2 && pushes.length === 1 && pushes[0].title.includes('2') && pushes[0].body.includes('One') && pushes[0].body.includes('Two'), pushes);
check('… a paused one says so', listed(m).some((a) => a.summary.includes('Two') && a.detail.includes('Switched off')));
edit(read().replace(/\n## One[\s\S]*?(?=\n## Two)/, ''));
look(m);
check('deleted: its card goes', listed(m).length === 1 && listed(m)[0].summary.includes('Two'));

// ---- several machines: the first one awake shows the cards of all bots
bots.saveBot({ ...bots.findBot('ada')!, machine: 'zeta' });
m = manager();
card = listed(m).find((a) => a.summary.includes('Two'))!;
check('the bot\'s machine sleeps: the card is there all the same, answered here', card?.machine === 'desk', card);
m.updateAgents(['desk', 'zeta']);
m.refreshRoutineCards();
check('… and with it awake there is still this one', listed(m).length === 1);
frames = [];
m.updateAgents(['alpha', 'desk', 'zeta']);
m.refreshRoutineCards();
check('a machine before this one shows them now: no word of an answer', !done().length && !listed(m).length, frames.map((f) => f.type));

for (const d of [process.env.DATA_DIR, process.env.CLAUDE_CONFIG_DIR, root]) fs.rmSync(d!, { recursive: true, force: true });
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);
