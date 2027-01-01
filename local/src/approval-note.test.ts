// Tests for the note the user writes with an approval (#140):  node local/src/approval-note.test.ts
// A running Claude turn reads it as a message of the user right after the step, whatever started the turn; on the other
// engines it waits as the next message of the same session. The line in the chat names it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-approval-note-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-approval-note-data-'));
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-approval-note-claude-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = root;
const { BotSession, newTurn } = await import('./session.ts');
const { BotManager } = await import('./agent.ts');
const { findBot, freshKey, loadBots, saveBots } = await import('./bots.ts');
const { saveRoutine } = await import('./routines.ts');
const { removeTree } = await import('./remove-tree.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

saveBots([{ id: 'fred', name: 'Fred', role: '', folder: root.replace(/\\/g, '/'), model: 'default', tone: '', avatar: '', approval: 'risky', machine: 'workstation', createdAt: '', updatedAt: '' } as never]);
type Result = { behavior: string; message?: string };
type Msg = { priority?: string; message: { role: string; content: string } };
type Inner = { active: unknown; running: unknown; inbox: Msg[]; pending: { chatId: string; text: string; content: string; entryId?: string }[]; finishTurn: (e: { error?: string }) => void; next: () => void };
const frames: { type: string; [k: string]: unknown }[] = [];
const m = new BotManager((f) => { frames.push(f as { type: string }); });
const manager = m as unknown as { handle: (f: unknown, cid: string) => void; sessions: Map<string, unknown> };

const working = (claude: boolean, more: Record<string, unknown> = {}, key = 'fred') => {
    const s = new BotSession(findBot('fred')!, m, key);
    const i = s as unknown as Inner;
    const turn = newTurn({ chatId: 'fred', from: 'me', text: 'Send it', content: 'Send it', ...more });
    i.active = turn;
    i.running = claude ? {} : null;
    manager.sessions.set(key, s);
    return { s, i, turn };
};
const answer = async (w: ReturnType<typeof working>, tool: string, reply: Record<string, unknown>) => {
    frames.length = 0;
    const p = m.approval(w.s, w.turn, tool, tool === 'Bash' ? { command: 'git push origin main' } : { text: 'hi' }, new AbortController().signal) as Promise<Result>;
    manager.handle({ type: 'approval_reply', id: (frames.find((f) => f.type === 'approval')?.approval as { id: string } | undefined)?.id, ...reply }, 'c1');
    return { r: await p, line: String(frames.find((f) => f.type === 'approval_done')?.result) };
};
const NOTE = 'please in German and English';

{
    const w = working(true);
    const a = await answer(w, 'Bash', { allow: true, message: ` ${NOTE} ` });
    const sent = w.i.inbox[0];
    check('Claude: allowed, the note goes into the running turn as a message of the user', a.r.behavior === 'allow' && w.i.inbox.length === 1 && sent.priority === 'next' && sent.message.role === 'user' && sent.message.content.includes(NOTE), { a, inbox: w.i.inbox });
    check('… saying that the step ran without it', /does not contain the note/.test(sent?.message.content), sent?.message.content);
    check('… nothing queued behind the turn', w.i.pending.length === 0);
    check('the line in the chat names the note', a.line.includes(NOTE), a.line);
}
for (const [name, tool, reply] of [['"always allow"', 'Bash', { always: true }], ['"always for this bot"', 'mcp__other__post', { remember: true }]] as const) {
    const w = working(true);
    await answer(w, tool, { allow: true, message: NOTE, ...reply });
    check(`${name} passes the note on`, w.i.inbox.length === 1 && w.i.inbox[0].message.content.includes(NOTE), w.i.inbox);
}
{
    const w = working(true, { from: 'cloud', job: { id: 'j1' }, onDone: () => undefined });
    await answer(w, 'Bash', { allow: true, message: NOTE });
    check('a job of another bot: into that job, not after it', w.i.inbox.length === 1 && w.i.pending.length === 0);
}
{
    // the card names the chats waiting for the job, the notification leads to the one that gathers (Bot.gatherAsks)
    const pushes: { url: string }[] = [];
    (m as unknown as { pushRequest: (x: { url: string }) => void }).pushRequest = (x) => { pushes.push(x); };
    const chats = ['boss', 'boss~aa11', 'dev'];
    const old = loadBots();
    for (const on of [false, true]) {
        saveBots([...old, { ...old[0], id: 'boss', name: 'Boss', ...(on ? { gatherAsks: true } : {}) }, { ...old[0], id: 'dev', name: 'Dev' }] as never);
        await answer(working(true, { from: 'dev', job: { id: 'j2', chats }, onDone: () => undefined }), 'Bash', { allow: true });
        const card = frames.find((f) => f.type === 'approval')?.approval as { jobChats?: string[]; chatId: string };
        check(`a job's card names the waiting chats, gathering ${on ? 'on' : 'off'}`, card.chatId === 'fred' && JSON.stringify(card.jobChats) === JSON.stringify(chats), card);
        check('… the notification leads to the nearest chat that gathers, else to its own', pushes.at(-1)?.url === `/?chat=${encodeURIComponent(on ? 'boss~aa11' : 'fred')}`, pushes.at(-1));
    }
    saveBots(old);
    await answer(working(true), 'Bash', { allow: true });
    check('no job, no chats on the card', !('jobChats' in JSON.parse(JSON.stringify(frames.find((f) => f.type === 'approval')?.approval))));
}
{
    const w = working(true);
    const plain = await answer(w, 'Bash', { allow: true, message: '  ' });
    check('no text: nothing sent, the line as before', w.i.inbox.length === 0 && w.i.pending.length === 0 && plain.line === 'approved', plain);
    const no = await answer(w, 'Bash', { allow: false, message: 'not now' });
    check('denied: the reason goes with the denial only', no.r.behavior === 'deny' && /not now/.test(no.r.message ?? '') && w.i.inbox.length === 0, no);
}
{
    const w = working(false);
    await answer(w, 'Bash', { allow: true, message: NOTE });
    const next = w.i.pending[0];
    check('another engine: the next message of the same session', w.i.inbox.length === 0 && w.i.pending.length === 1 && next.chatId === 'fred' && next.content.includes(NOTE), w.i.pending);
    check('… seen in the chat', !!next?.entryId && JSON.stringify(frames).includes('Note on my approval'), frames.map((f) => f.type));
}
{
    // a routine's empty session would end with the run and take the note with it
    const r = saveRoutine({ id: '', botId: 'fred', name: 'Morning', cron: '0 8 * * *', prompt: 'Look', enabled: true });
    const w = working(false, { from: 'routine:Morning', routineId: r.id }, freshKey('fred', r.id));
    await answer(w, 'Bash', { allow: true, message: NOTE });
    check('a routine on another engine: goes on as a conversation of its own that keeps the note', w.s.key.startsWith('fred~') && w.i.pending[0]?.chatId === w.s.key && w.turn.chatId === w.s.key, { key: w.s.key, pending: w.i.pending });
}

for (const d of [root, process.env.DATA_DIR!, process.env.CLAUDE_CONFIG_DIR!]) try { removeTree(d); } catch { /* still held open */ }
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
