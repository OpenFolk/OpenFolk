// Cards in a chat between two people (ask_person): a bot's question with options to a connected person, an option with
// an instruction for one of that person's bots if they choose it. Here only what a card is: its content rebuilt from
// what came in, and as text. Sending, answering and running are the BotManager's (agent.ts).
//
// A card from someone else is their text, never a command: the instruction runs only after this account chose the
// option and one of its own bots, and nothing but the content of a card is taken over from outside.

import { PERSON_ASK_LIMITS as MAX, type HistoryEntry, type PersonAsk, type PersonAskOption } from '../../shared/protocol.ts';
import { t } from './i18n.ts';

/** A card as a bot writes it (ask_person). */
export interface AskInput { title: string; text?: string; info?: string; options: { label: string; hint?: string; instruction?: string; bot?: string }[] }

/** Without control characters or ones that turn the reading direction around; `lines` keeps line breaks and tabs. */
function clean(v: unknown, max: number, lines = false): string {
    if (typeof v !== 'string') return '';
    const s = v.slice(0, max * 2).replace(/\r\n?/g, '\n').replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
        .replace(/\p{Cc}/gu, (c) => (lines && (c === '\n' || c === '\t') ? c : ' '));
    return (lines ? s : s.replace(/\s+/g, ' ')).trim().slice(0, max);
}

/** The content of a card, field by field; undefined if it is none (no title, fewer than two options). */
export function cleanAsk(v: unknown): PersonAsk | undefined {
    const a = v as Partial<PersonAsk> | undefined;
    if (!a || typeof a !== 'object' || !Array.isArray(a.options)) return undefined;
    const title = clean(a.title, MAX.title);
    const options: PersonAskOption[] = [];
    for (const o of a.options.slice(0, MAX.options)) {
        const label = clean(o?.label, MAX.label);
        if (!label) continue;
        const hint = clean(o.hint, MAX.hint);
        const instruction = clean(o.instruction, MAX.instruction, true);
        const bot = instruction ? clean(o.bot, MAX.bot) : '';
        // lettered here, so two options never share an id
        options.push({ id: String.fromCharCode(65 + options.length), label, ...(hint ? { hint } : {}), ...(instruction ? { instruction } : {}), ...(bot ? { bot } : {}) });
    }
    if (!title || options.length < 2) return undefined;
    const text = clean(a.text, MAX.text, true);
    const info = clean(a.info, MAX.info, true);
    return { title, ...(text ? { text } : {}), ...(info ? { info } : {}), options };
}

/** Why a card a bot wrote is refused (for the bot), before anything is cut off in silence. */
export function askProblem(a: AskInput): string {
    const long = (v: string | undefined, max: number) => (v?.trim().length ?? 0) > max;
    if (!a.title?.trim()) return 'The card needs a title.';
    if (long(a.title, MAX.title)) return `The title is longer than ${MAX.title} characters.`;
    if (long(a.text, MAX.text)) return `The text is longer than ${MAX.text} characters.`;
    if (long(a.info, MAX.info)) return `The info is longer than ${MAX.info} characters.`;
    const options = a.options ?? [];
    if (options.length < 2 || options.length > MAX.options) return `The card needs 2 to ${MAX.options} options.`;
    for (const o of options) {
        if (!o.label?.trim()) return 'Every option needs a label.';
        if (long(o.label, MAX.label) || long(o.hint, MAX.hint) || long(o.instruction, MAX.instruction) || long(o.bot, MAX.bot)) {
            return `Option "${o.label.slice(0, 40)}" is too long (label ${MAX.label}, hint ${MAX.hint}, instruction ${MAX.instruction}, bot ${MAX.bot} characters).`;
        }
        if (o.bot?.trim() && !o.instruction?.trim()) return `Option "${o.label.slice(0, 40)}" names a bot but has no instruction for it.`;
    }
    return '';
}

/** The whole card as text: on the sender's approval card, where nothing of it may be missing. */
export function askDetail(a: PersonAsk): string {
    return [
        a.title, ...(a.text ? ['', a.text] : []), ...(a.info ? ['', a.info] : []),
        ...a.options.flatMap((o) => [
            '', `${o.id}) ${o.label}`, ...(o.hint ? [o.hint] : []),
            ...(o.instruction ? [o.bot ? t('ask.instructionFor', { bot: o.bot }) : t('ask.instruction'), o.instruction] : []),
        ]),
    ].join('\n');
}

/** The entry's text: what an app or a backend that does not know cards shows instead of it. */
export function askText(a: PersonAsk): string {
    return [
        `**${a.title}**`, ...(a.text ? ['', a.text] : []), '',
        ...a.options.map((o) => `- ${o.id}: ${o.label}${o.hint ? ` (${o.hint})` : ''}`),
        '', `_${t('ask.updateNeeded')}_`,
    ].join('\n');
}

/** What of an entry's card and result mark goes to the other person; the rest is this side's own business. */
export function askFields(e: HistoryEntry): Pick<HistoryEntry, 'ask' | 'askResult'> {
    const ask = cleanAsk(e.ask);
    return { ...(ask ? { ask } : {}), ...(typeof e.askResult === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(e.askResult) ? { askResult: e.askResult } : {}) };
}
