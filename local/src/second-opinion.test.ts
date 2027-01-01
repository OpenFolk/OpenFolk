// Second opinion on a bot's answer (message menu): a new conversation of the bot on the chosen model gets the
// conversation, the work trail and the answer as a job, reads only, and its result comes back into the chat.
//   node local/src/second-opinion.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-second-opinion-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = dir;
const bots = await import('./bots.ts');
const { appendEntry, readVisible } = await import('./history.ts');
const { t } = await import('./i18n.ts');
const { BotManager } = await import('./agent.ts');
import type { AgentFrame, ClientFrame } from '../../shared/protocol.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const base = { role: '', folder: dir, model: 'opus', tone: '', avatar: '', approval: 'never' as const, machine: '' };
bots.saveBot({ ...base, id: 'dev', name: 'Dev' });
bots.saveBot({ ...base, id: 'ops', name: 'Ops' });
const group = bots.saveGroup({ id: '', name: 'Team', avatar: '', members: ['dev', 'ops'] });

type Inner = {
    startTurn: (bot: { id: string }, spec: { chatId: string; content: unknown }) => void;
    runHere: (bot: { id: string }, spec: { chatId: string; content: unknown }, done: (e: object) => void) => void;
    handle: (frame: ClientFrame, cid: string) => void;
};
const frames: AgentFrame[] = [];
const m = new BotManager((f) => { frames.push(f); }) as unknown as Inner;
const started: { chatId: string; content: string }[] = [];
m.startTurn = (_bot, spec) => { started.push({ chatId: spec.chatId, content: String(spec.content) }); };
const finish: ((e: object) => void)[] = [];
m.runHere = (bot, spec, done) => { m.startTurn(bot, spec); finish.push(done); };
const errors = () => frames.filter((f) => f.type === 'error').length;

appendEntry('dev', { role: 'user', from: 'me', text: 'Add a cache to the loader', ts: '2026-11-29T10:00:00Z' });
const answer = appendEntry('dev', {
    role: 'assistant', botId: 'dev', text: 'Done: the loader keeps results for 5 minutes.', ts: '2026-11-29T10:01:00Z',
    tools: [{ id: 't1', name: 'Edit', summary: 'C:/p/src/loader.ts', ok: true, result: 'DIFF OUTPUT' }],
});
const mine = appendEntry('dev', { role: 'user', from: 'me', text: 'Thanks', ts: '2026-11-29T10:02:00Z' });

m.handle({ type: 'second_opinion', chatId: 'dev', entryId: answer.id!, model: 'codex:gpt-6.2-astra' }, 'c1');
const conv = bots.findBot('dev')?.conversations?.at(-1);
const chatId = `dev~${conv?.id}`;
check('a new conversation on the chosen model, marked as review', conv?.model === 'codex:gpt-6.2-astra' && conv?.review?.chatId === 'dev' && conv?.review?.entryId === answer.id, conv);
check('… named as a second opinion', (conv?.title ?? '').startsWith(t('secondOpinion.title', { model: '' }).trim().split(' ')[0]), conv?.title);
check('it only reads', bots.isReviewConversation(chatId) && !bots.isReviewConversation('dev'));
const job = started.find((s) => s.chatId === chatId)?.content ?? '';
check('the job goes into that conversation', job !== '', started);
check('… with the review task, the conversation, the trail and the answer', job.includes(t('prompt.secondOpinion')) && job.includes('Add a cache to the loader')
    && job.includes('- C:/p/src/loader.ts') && job.includes('Done: the loader keeps results for 5 minutes.'), job);
check('… without the tools\' output', !job.includes('DIFF OUTPUT'));
check('the chat says a second opinion was requested', readVisible('dev').some((e) => e.role === 'event' && e.text === t('events.secondOpinion', { model: 'gpt-6.2-astra' }))
    || readVisible('dev').some((e) => e.role === 'event' && e.text.includes('astra')), readVisible('dev').at(-1));

const before = errors();
m.handle({ type: 'second_opinion', chatId: 'dev', entryId: mine.id!, model: 'sonnet' }, 'c1');
check('not for the user\'s own message', errors() === before + 1);
const g1 = appendEntry(`g:${group.id}`, { role: 'assistant', botId: 'dev', text: 'In the group', ts: '2026-11-29T10:03:00Z' });
m.handle({ type: 'second_opinion', chatId: `g:${group.id}`, entryId: g1.id!, model: 'sonnet' }, 'c1');
check('not in a team chat', errors() === before + 2);
const r1 = appendEntry(chatId, { role: 'assistant', botId: 'dev', text: 'The cache never expires on errors.', ts: '2026-11-29T10:04:00Z' });
m.handle({ type: 'second_opinion', chatId, entryId: r1.id!, model: 'sonnet' }, 'c1');
check('not on a second opinion itself', errors() === before + 3);

// Its result is back: the conversation closes by itself, unless the user wrote in it
const archived = (id: string) => bots.findBot('dev')!.conversations!.find((c) => `dev~${c.id}` === id)!.archived;
m.handle({ type: 'second_opinion', chatId: 'dev', entryId: answer.id!, model: 'sonnet' }, 'c1');
const used = `dev~${bots.findBot('dev')!.conversations!.at(-1)!.id}`;
appendEntry(used, { role: 'user', from: 'me', text: 'Look at the errors too', ts: new Date().toISOString() });
check('open while it is reviewed', !archived(chatId) && finish.length === 2, finish.length);
for (const done of finish) done({ text: 'It never expires on errors.', tools: [], attachments: [], durationMs: 1, costUsd: 0 });
check('the result comes into the chat', readVisible('dev').some((e) => e.text.includes('It never expires on errors.')));
await new Promise((ok) => setTimeout(ok, 1200));
check('done: the conversation is archived by itself', !!archived(chatId));
check('… not one the user wrote in', !archived(used), archived(used));

fs.rmSync(dir, { recursive: true, force: true });
console.log(failures ? `\n${failures} failures` : '\nall ok');
process.exit(failures ? 1 : 0);
