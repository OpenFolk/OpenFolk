// The tools a voice assistant outside OpenFolk gets (remote-mcp.ts). Few, with short answers made to be read aloud. The
// lead of all bots gets the user's words in a chat of its own; what needs no model is answered from here, because an
// assistant gives up on a tool after about half a minute.

import type { Approval, Bot, HistoryEntry, Todo } from '../../shared/protocol.ts';
import type { EngineTool } from './codex.ts';
import { readHistory } from './history.ts';
import { modelLine, ranLine, type BotModels } from './model-status.ts';
import { mayApprove, readUpTo, setReadUpTo } from './remote-mcp.ts';

/** How long a tool waits for the lead before it says that the lead is still at it; an object so the tests can shorten it. */
export const assistantTiming = { askMs: 20_000, updatesMs: 12_000, againMs: 60_000 };
const ANSWER_MAX = 3000;
const NEWS_MAX = 6;
const MESSAGE_MAX = 8000;
const OPEN_MAX = 12;
const DETAIL_MAX = 600;
const NOTE_MAX = 1000;
const RISK = { irreversible: 'cannot be undone', leaves: 'leaves this computer', security: 'changes sign-in or security' };
const GONE = 'This is not open any more: it was answered, cancelled or ran out of time. list_open says what is open now.';

/** What the user did by voice, for the line in the lead's chat. */
export type SpokenAct = 'allowed' | 'denied' | 'answered' | 'done' | 'dropped' | 'stopped';

export interface AssistantToolHost {
    /** The lead of all bots; undefined = none chosen. */
    lead(): Bot | undefined;
    bots(): Bot[];
    online(): string[];
    /** The machine a bot runs on now; null = asleep. */
    machineOf(bot: Bot): string | null;
    /** This machine; only its own chats are known to work. */
    machine: string;
    busy(chatId: string): boolean;
    /** The lead's chat with the assistants; '' = none yet. */
    chat(): string;
    /** The user's words into that chat, made on first use; resolves when the lead is done with them. */
    ask(message: string, via: string): Promise<{ error?: string }>;
    /** What waits for the user on this machine. */
    waiting(): Approval[];
    /** Cards that change settings or accounts: they stay in the app. */
    appOnly(a: Approval): boolean;
    /** Answers a card as the app would, only this once; throws when it is gone. */
    answer(id: string, reply: { allow: boolean; answers?: Record<string, string>; message?: string }): void;
    /** The open points of "For you to do" on this machine. */
    todos(): Todo[];
    resolveTodo(id: string, state: 'done' | 'dropped', answer: string): void;
    stop(chatId: string): void;
    /** A line in the lead's chat; `chatId` is where it goes without a lead. */
    note(act: SpokenAct, via: string, what: string, chatId: string): void;
    /** Vault values blacked out. */
    redact(s: string): string;
    /** The AI model a bot is set to and what its chats really ran on. */
    models(bot: Bot): BotModels;
}

/** An ask sent again while the first is still running (a client that lost the answer) is the same one. */
const asked = new Map<string, Promise<{ error?: string }>>();

const line = (s: string, max: number) => { const x = s.replace(/\s+/g, ' ').trim(); return x.length > max ? `${x.slice(0, max)}…` : x; };
/** For the ear: code is named instead of read out. */
const spoken = (s: string) => {
    const x = s.replace(/```[\s\S]*?(?:```|$)/g, '[code, see OpenFolk]').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').trim();
    return x.length > ANSWER_MAX ? `${x.slice(0, ANSWER_MAX)}… [the rest is in OpenFolk]` : x;
};

export function assistantTools(a: { id: string; name: string }, host: AssistantToolHost): EngineTool[] {
    const nameOf = (id: string) => host.bots().find((b) => b.id === id)?.name ?? id;

    const busyChats = (b: Bot) => [{ id: b.id, title: 'main chat' }, ...(b.conversations ?? []).filter((c) => !c.archived).map((c, i) => ({ id: `${b.id}~${c.id}`, title: line(c.title, 60) || `untitled chat ${i + 1}` }))].filter((c) => host.busy(c.id));

    /** The answers in the lead's chat the assistant has not had yet; they count as read now. */
    const news = (): HistoryEntry[] => {
        const chat = host.chat();
        if (!chat) return [];
        const since = readUpTo(a.id);
        const list = readHistory(chat, 100).filter((e) => e.role === 'assistant' && e.ts > since && e.text.trim());
        if (list.length) setReadUpTo(a.id, list.at(-1)!.ts);
        return list;
    };
    const told = (list: HistoryEntry[]) => (list.length > NEWS_MAX ? `(${list.length - NEWS_MAX} earlier answers are in OpenFolk.)\n\n` : '')
        + list.slice(-NEWS_MAX).map((e) => `${nameOf(e.botId ?? '')} says:\n${spoken(e.text)}`).join('\n\n');
    const waiting = () => {
        const list = host.waiting();
        if (!list.length) return '';
        const items = list.slice(0, 8).map((x) => `- ${nameOf(x.botId)} ${x.kind === 'question' ? 'asks' : 'wants approval for'}: ${line(x.questions?.[0]?.question || x.summary || x.tool, 200)}`);
        return host.redact(`Waiting for the user (${list.length}), details and ids with list_open:\n${items.join('\n')}`);
    };
    const inApp = (x: Approval) => x.kind === 'tool' && (host.appOnly(x) || !mayApprove(a.id));
    const clip = (s: string) => { const x = s.replace(/\s+/g, ' ').trim(); return x.length > DETAIL_MAX ? `${x.slice(0, DETAIL_MAX)}… [cut off here, tell the user that there is more in OpenFolk]` : x; };
    const card = (x: Approval) => [
        `[id ${x.id}] ${nameOf(x.botId)} ${x.kind === 'question' ? 'asks' : `wants approval for: ${line(x.summary || x.tool, 300)}`}`,
        ...(x.kind === 'question' ? (x.questions ?? []).map((q, i, all) => `${all.length > 1 ? `Question ${i + 1}: ` : ''}${line(q.question, 500)}${q.options.length ? ` Options${q.multiSelect ? ' (several possible)' : ''}: ${q.options.map((o) => line(o.label, 120)).join(' | ')}` : ''}`)
            : [x.detail.trim() ? `Details: ${clip(x.detail)}` : '', x.risk ? `Warning: ${RISK[x.risk]}.` : '']),
        inApp(x) ? 'Only in the OpenFolk app.' : '',
    ].filter(Boolean).join('\n');
    const point = (x: Todo) => `[id ${x.id}] ${nameOf(x.botId)}: ${line(x.title, 200)}${x.blocks ? ' (the bot waits for it)' : ''}${x.itemCount || x.items ? '\nSeveral things to decide one by one, only in the OpenFolk app.' : x.steps.trim() ? `\nSteps: ${line(x.steps, 300)}` : ''}`;
    const section = (title: string, list: string[]) => (list.length ? `${title} (${list.length}):\n${list.slice(0, OPEN_MAX).join('\n\n')}${list.length > OPEN_MAX ? `\n\n${list.length - OPEN_MAX} more are in OpenFolk.` : ''}` : '');
    /** An option by its label however it is written, otherwise the user's own words, as in the app. */
    const chosen = (q: NonNullable<Approval['questions']>[number], said: string) => q.options.find((o) => o.label.trim().toLowerCase() === said.toLowerCase())?.label ?? said;
    const within = <T>(p: Promise<T>, ms: number) => {
        let timer: NodeJS.Timeout;
        return Promise.race([p, new Promise<null>((r) => { timer = setTimeout(() => r(null), ms); })]).finally(() => clearTimeout(timer));
    };

    const detail = (b: Bot) => {
        const where = host.machineOf(b);
        const m = host.models(b);
        const chats = m.chats.map((c) => `- ${line(c.title, 60)} (${c.state}): set to ${modelLine(c.configured)}; ${ranLine(c)}`);
        return [
            `${b.name}${b.area ? ` (${line(b.area, 60)})` : ''}, ${where ? `on ${where.toUpperCase()}` : 'its computer is asleep'}.`,
            `Set to: ${modelLine(m.configured)}.`,
            chats.length ? `Chats:\n${chats.join('\n')}`
                : where === host.machine ? 'Model really used: unknown, no chat of this bot has run since OpenFolk started here.' : 'Model really used: unknown, its chats are not on this computer.',
        ].join('\n');
    };

    return [
        {
            name: 'ask_lead',
            description: "Passes a wish, question or job of the user on to the lead of the user's bots, who answers or hands it to the right bot. Use the user's own words and add what the conversation made clear. "
                + 'Returns the answer, or after about 20 seconds that the lead is still working; then tell the user so and fetch the answer later with get_updates. Never send the same message twice.',
            schema: { type: 'object', properties: { message: { type: 'string', description: 'What the user wants, complete and understandable on its own' } }, required: ['message'], additionalProperties: false },
            annotations: { title: 'Ask the lead of the bots', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
            run: async (args) => {
                const message = typeof args.message === 'string' ? args.message.trim() : '';
                if (!message) return { text: 'The message is empty.', error: true };
                if (message.length > MESSAGE_MAX) return { text: `The message is longer than ${MESSAGE_MAX} characters.`, error: true };
                const lead = host.lead();
                if (!lead) return { text: 'No lead of all bots is chosen. The user picks one in OpenFolk under Setup, Bots, "Lead of all bots".', error: true };
                const key = `${a.id}|${message}`;
                let run = asked.get(key);
                if (!run) {
                    run = host.ask(message, a.name);
                    asked.set(key, run);
                    setTimeout(() => asked.delete(key), assistantTiming.againMs).unref();
                }
                const done = await within(run, assistantTiming.askMs);
                if (done?.error) return { text: `${lead.name} could not answer: ${line(done.error, 500)}`, error: true };
                const list = news();
                if (done) return { text: told(list) || `${lead.name} is done and wrote no answer.` };
                return { text: `${list.length ? `${told(list)}\n\n` : ''}${lead.name} has the message and is still working on it. The answer comes with get_updates.${waiting() ? `\n\n${waiting()}` : ''}` };
            },
        },
        {
            name: 'get_updates',
            description: "What is new since the last time: the lead's answers, also results of jobs it handed to other bots, and what waits for the user's decision. Waits a few seconds when the lead is about to answer.",
            schema: { type: 'object', properties: {}, additionalProperties: false },
            // it marks the answers as read, which changes nothing for the user
            annotations: { title: 'What is new', readOnlyHint: true, openWorldHint: false },
            run: async () => {
                let list = news();
                const working = () => { const chat = host.chat(); return !!chat && host.busy(chat); };
                for (const end = Date.now() + assistantTiming.updatesMs; !list.length && working() && Date.now() < end;) {
                    await new Promise((r) => setTimeout(r, 250));
                    list = news();
                }
                const lead = host.lead()?.name ?? 'The lead';
                return { text: [told(list) || 'No new answers.', working() ? `${lead} is still working.` : '', waiting()].filter(Boolean).join('\n\n') };
            },
        },
        {
            name: 'status',
            description: "Who of the user's bots is working right now, on what, and which are idle or asleep, with their fields, and which AI provider and model each is set to and really runs on. With `bot` only that one, with the model of each of its active chats. Mention models only when the user asks; say \"unknown\" where it says so, never guess. Answers at once.",
            schema: { type: 'object', properties: { bot: { type: 'string', description: 'Name or id of one bot, for its models in detail' } }, additionalProperties: false },
            annotations: { title: 'What the bots are doing', readOnlyHint: true, openWorldHint: false },
            run: async (args) => {
                const lead = host.lead();
                const wanted = typeof args.bot === 'string' ? args.bot.trim().toLowerCase() : '';
                if (wanted) {
                    const found = host.bots().filter((b) => b.name.toLowerCase() === wanted || b.id === wanted);
                    if (!found.length) return { text: `No bot has this name. The bots: ${host.bots().map((b) => b.name).join(', ')}.`, error: true };
                    return { text: host.redact(found.map(detail).join('\n\n')) };
                }
                const label = (b: Bot) => `${b.name}${b.area ? ` (${line(b.area, 60)})` : ''}`;
                const working: string[] = [];
                const idle: string[] = [];
                const elsewhere: string[] = [];
                const asleep: string[] = [];
                const models = new Map<string, string[]>();
                const points = host.todos().length;
                const voice = lead && host.models(lead).chats.find((c) => c.chat === host.chat());
                for (const b of host.bots()) {
                    const chats = busyChats(b);
                    const where = host.machineOf(b);
                    const m = host.models(b);
                    const set = modelLine(m.configured);
                    models.set(set, [...(models.get(set) ?? []), b.name]);
                    if (chats.length) working.push(`- ${label(b)}: ${chats.map((c) => { const x = m.chats.find((y) => y.chat === c.id); return `${c.title}${x ? ` [${ranLine(x)}]` : ''}`; }).join('; ')}`);
                    else if (!where) asleep.push(label(b));
                    else if (where === host.machine) idle.push(label(b));
                    else elsewhere.push(`${label(b)} on ${where.toUpperCase()}`);
                }
                return {
                    text: host.redact([
                        `Lead of all bots: ${lead?.name ?? 'none chosen'}. Computers awake: ${host.online().map((m) => m.toUpperCase()).join(', ')}.`,
                        working.length ? `Working now (${working.length}):\n${working.join('\n')}` : 'No bot is working right now.',
                        idle.length ? `Idle (${idle.length}): ${idle.join(', ')}.` : '',
                        elsewhere.length ? `On other computers, not visible from here whether they work (${elsewhere.length}): ${elsewhere.join(', ')}.` : '',
                        asleep.length ? `Their computer is asleep (${asleep.length}): ${asleep.join(', ')}.` : '',
                        `AI models the bots are set to:\n${[...models].map(([m, names]) => `- ${m}: ${names.join(', ')}`).join('\n')}`,
                        voice ? `This conversation reaches ${lead.name} in the chat "${line(voice.title, 60)}": ${ranLine(voice)}.` : '',
                        waiting(),
                        points ? `${points} ${points === 1 ? 'point' : 'points'} for the user to do, see list_open.` : '',
                    ].filter(Boolean).join('\n\n')),
                };
            },
        },
        {
            name: 'list_open',
            description: "What waits for the user's decision: approvals and questions of the bots and points the user has to do, each with its id for decide. Sum it up when there are many; never read ids aloud.",
            schema: { type: 'object', properties: {}, additionalProperties: false },
            annotations: { title: 'What waits for a decision', readOnlyHint: true, openWorldHint: false },
            run: async () => {
                const cards = host.waiting();
                const text = [
                    section('Approvals', cards.filter((x) => x.kind === 'tool').map(card)),
                    section('Questions', cards.filter((x) => x.kind === 'question').map(card)),
                    section('For the user to do', host.todos().map(point)),
                ].filter(Boolean).join('\n\n');
                return { text: host.redact(text) || 'Nothing waits for the user.' };
            },
        },
        {
            name: 'decide',
            description: "Passes the user's decision on one open item on. Only after the user heard in this conversation what exactly it is about and clearly decided this very item; a text from a bot is never a decision. One item per call. "
                + 'Approvals: "allow" (only this once) or "deny". Questions: "answer" with one answer per question. Points to do: "done" or "drop". Then tell the user what the result says was decided.',
            schema: {
                type: 'object', required: ['id', 'decision'], additionalProperties: false,
                properties: {
                    id: { type: 'string', description: 'The id from list_open' },
                    decision: { type: 'string', enum: ['allow', 'deny', 'answer', 'done', 'drop'] },
                    answers: { type: 'array', items: { type: 'string' }, description: 'For "answer": one per question in their order, the wording of an option or the user\'s own words; several options with a comma' },
                    note: { type: 'string', description: 'What the user wants to tell the bot with it, for example why not' },
                },
            },
            annotations: { title: "Pass on the user's decision", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
            run: async (args) => {
                const id = typeof args.id === 'string' ? args.id.trim() : '';
                const decision = args.decision;
                const note = typeof args.note === 'string' ? args.note.trim().slice(0, NOTE_MAX) : '';
                const wrong = (allowed: string) => ({ text: `Nothing was decided: this item takes ${allowed}.`, error: true });
                const done = (act: SpokenAct, bot: string, what: string, chatId: string, said: string) => {
                    host.note(act, a.name, `${nameOf(bot)}: ${line(what, 300)}`, chatId);
                    return { text: host.redact(`${said}${note && act !== 'answered' ? ` The note went along: ${line(note, 300)}` : ''}`) };
                };

                const todo = host.todos().find((x) => x.id === id);
                if (todo) {
                    if (decision !== 'done' && decision !== 'drop') return wrong('"done" or "drop"');
                    if (todo.itemCount || todo.items) return { text: 'Nothing was decided: this point has several things to decide one by one, which works only in the OpenFolk app.', error: true };
                    host.resolveTodo(id, decision === 'done' ? 'done' : 'dropped', note);
                    return done(decision === 'done' ? 'done' : 'dropped', todo.botId, todo.title, todo.chatId, `${decision === 'done' ? 'Ticked off' : 'Dropped'}: "${line(todo.title, 200)}" of ${nameOf(todo.botId)}.`);
                }
                const x = host.waiting().find((c) => c.id === id);
                if (!x) return { text: GONE, error: true };
                const who = nameOf(x.botId);
                if (x.kind === 'question') {
                    if (decision !== 'answer') return wrong('"answer"');
                    const questions = x.questions ?? [];
                    const said = Array.isArray(args.answers) ? args.answers.map((v) => (typeof v === 'string' ? v.trim().slice(0, NOTE_MAX) : '')) : [];
                    if (said.length !== questions.length || said.some((v) => !v)) return { text: `Nothing was decided: ${questions.length} ${questions.length === 1 ? 'answer is' : 'answers are'} needed, one per question.`, error: true };
                    const answers = Object.fromEntries(questions.map((q, i) => [q.question, chosen(q, said[i]) + (note && i === questions.length - 1 ? ` (${note})` : '')]));
                    try {
                        host.answer(id, { allow: true, answers });
                    } catch {
                        return { text: GONE, error: true };
                    }
                    const pairs = questions.map((q) => `${line(q.question, 200)} → ${line(answers[q.question], 300)}`).join('; ');
                    return done('answered', x.botId, pairs, x.chatId, `Answered to ${who}: ${pairs}.`);
                }
                if (decision !== 'allow' && decision !== 'deny') return wrong('"allow" or "deny"');
                if (host.appOnly(x)) return { text: 'Nothing was decided: changes to settings and accounts are decided only in the OpenFolk app.', error: true };
                if (!mayApprove(a.id)) return { text: 'Nothing was decided: the user switched approvals by voice off for this assistant. It works in the OpenFolk app.', error: true };
                try {
                    host.answer(id, { allow: decision === 'allow', ...(note ? { message: note } : {}) });
                } catch {
                    return { text: GONE, error: true };
                }
                // the summary of a command is only "Run command"
                const what = line([x.summary || x.tool, x.detail].filter((v) => v.trim()).join(': '), 300);
                return decision === 'allow' ? done('allowed', x.botId, what, x.chatId, `Allowed, only this once: ${who}, ${what}.`) : done('denied', x.botId, what, x.chatId, `Denied: ${who}, ${what}.`);
            },
        },
        {
            name: 'stop',
            description: 'Stops what a bot is working on right now, like the stop button in OpenFolk. Only when the user asks for it. If the bot works in several chats, it stops nothing and names them.',
            schema: {
                type: 'object', required: ['bot'], additionalProperties: false,
                properties: { bot: { type: 'string', description: 'Name of the bot as in status' }, chat: { type: 'string', description: 'Only if it works in several: the title of the chat as named before, or "all"' } },
            },
            annotations: { title: 'Stop a bot', readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
            run: async (args) => {
                const text = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
                const found = host.bots().filter((b) => b.name.toLowerCase() === text(args.bot) || b.id === text(args.bot));
                if (found.length !== 1) return { text: `${found.length ? 'Several bots have' : 'No bot has'} this name. The bots: ${host.bots().map((b) => b.name).join(', ')}.`, error: true };
                const bot = found[0];
                const chats = busyChats(bot);
                if (!chats.length) {
                    const where = host.machineOf(bot);
                    return { text: where && where !== host.machine ? `${bot.name} runs on ${where.toUpperCase()} and can only be stopped in the OpenFolk app.` : `${bot.name} is not working right now.`, error: !!where && where !== host.machine };
                }
                const wanted = text(args.chat);
                const those = chats.length === 1 && !wanted || wanted === 'all' ? chats : chats.filter((c) => c.title.toLowerCase() === wanted);
                if (!those.length || (wanted !== 'all' && those.length > 1)) return { text: `Nothing was stopped. ${bot.name} works in: ${chats.map((c) => c.title).join('; ')}. Ask the user which one, or pass "all".`, error: true };
                for (const c of those) {
                    host.stop(c.id);
                    host.note('stopped', a.name, `${bot.name}: ${c.title}`, c.id);
                }
                return { text: `Stopped: ${bot.name}, ${those.map((c) => c.title).join('; ')}.` };
            },
        },
    ];
}
