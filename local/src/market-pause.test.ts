// A bot whose access in the marketplace ended (agent.ts applyMarketAccess): no job, no routine, not by hand either; the
// chat says why, the routine stays switched on, and with access again both go on.
//   node local/src/market-pause.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-market-pause-'));
const folder = path.join(tmp, 'bots', 'research');
fs.mkdirSync(folder, { recursive: true });
// nothing listens there: this test never asks a service
Object.assign(process.env, { DATA_DIR: path.join(tmp, 'data'), CLAUDE_CONFIG_DIR: path.join(tmp, 'claude'), ALLOWED_ROOTS: path.join(tmp, 'bots'), MACHINE_NAME: 'desk', MARKET_URL: 'http://127.0.0.1:1', ROUTINES_FILE: 'off' });

const bots = await import('./bots.ts');
const { writeJson } = await import('./store.ts');
const { readHistory } = await import('./history.ts');
const { loadRoutines, saveRoutine } = await import('./routines.ts');
const { BotManager } = await import('./agent.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

bots.saveBot({
    id: 'rudolf', name: 'Rudolf', role: '', folder, tone: '', avatar: '', approval: 'write', model: 'opus', machine: 'desk',
    package: { id: 'openfolk/research', source: 'market:research', ref: '1.0.0', commit: 'a'.repeat(40), installedAt: '', publisher: { name: 'OpenFolk' }, license: 'X', market: { machine: 'desk' } },
});
saveRoutine({ id: 'daily', botId: 'rudolf', name: 'Daily', cron: '0 3 1 1 *', prompt: 'x', enabled: true });
const answer = (granted: string[]) => writeJson('market.json', { url: process.env.MARKET_URL, key: `ofm_${'0'.repeat(48)}`, checkedAt: new Date().toISOString(), granted });

type Inner = {
    applyMarketAccess: () => void; runRoutine: (r: unknown) => void; runHere: (bot: unknown, turn: unknown, onDone?: (e: { error?: string }) => void) => void;
    session: (bot: unknown, chatId: string) => unknown; runningRoutines: Set<string>;
};
const m = new BotManager(() => undefined) as unknown as Inner;
const started: string[] = [];
m.session = (_b, chatId) => ({ send: () => { started.push(chatId); }, waiting: () => 0 });
const turn = { chatId: 'rudolf', from: 'me', text: 'Hi', content: 'Hi', chain: [], hop: 0 };
const events = () => readHistory('rudolf').filter((e) => e.role === 'event').length;

answer(['research']);
m.applyMarketAccess();
m.runHere(bots.findBot('rudolf'), turn);
check('with access: it works, nothing is said', started.length === 1 && events() === 0, { started, events: events() });

answer([]);
m.applyMarketAccess();
m.applyMarketAccess();
check('access ended: paused, said once', bots.findBot('rudolf')?.package?.market?.paused === 'ended' && events() === 1, bots.findBot('rudolf')?.package);
let result: { error?: string } | undefined;
m.runHere(bots.findBot('rudolf'), turn, (e) => { result = e; });
check('no job: the chat and whoever gave it learn why', started.length === 1 && !!result?.error && readHistory('rudolf').at(-1)?.text === result.error, result);
m.runRoutine(loadRoutines()[0]);
check('no routine, and it stays switched on', started.length === 1 && !m.runningRoutines.size && loadRoutines()[0].enabled && !loadRoutines()[0].lastRun);
check('folder and chat stay', fs.existsSync(folder) && readHistory('rudolf').length > 0);

answer(['research']);
m.applyMarketAccess();
m.runHere(bots.findBot('rudolf'), turn);
check('access again: it goes on', !bots.findBot('rudolf')?.package?.market?.paused && started.length === 2);
m.runRoutine(loadRoutines()[0]);
check('… the routine too', m.runningRoutines.size === 1);

process.exit(failures ? 1 : 0);
