// The parts of a bot's base load in tokens (wish of the user, 2026-12-15): the engines measure only the whole, so each
// part is estimated from its characters, and what is left of the measured whole is the engine's own prompt and tools
// with the first message. Used by the chat's line of a new session and by Setup › Usage.

/** Characters per token for the estimate of a part (Claude and GPT, German and English text with Markdown). */
export const CHARS_PER_TOKEN = 3.5;

/** The parts OpenFolk knows the size of, in their usual order. */
export const BASE_PARTS = ['openfolk', 'rules', 'tone', 'knowledge', 'instructions', 'memory'];

/**
 * The parts in tokens, the biggest first, with the rest of the measured total as the part 'engine' (only with a
 * measurement); an estimate never beyond what was measured.
 * @param {Record<string, number>} parts characters per part
 * @param {number} [total] measured tokens of the first request
 * @returns {{ part: string, tokens: number }[]}
 */
export function baseTokens(parts, total) {
    const keys = BASE_PARTS.filter((p) => parts && parts[p]);
    let rows = keys.map((p) => ({ part: p, tokens: Math.round(parts[p] / CHARS_PER_TOKEN) }));
    const known = rows.reduce((s, r) => s + r.tokens, 0);
    if (total && known > total) rows = rows.map((r) => ({ ...r, tokens: Math.round((r.tokens * total) / known) }));
    if (total) {
        const rest = total - rows.reduce((s, r) => s + r.tokens, 0);
        if (rest > 0) rows.push({ part: 'engine', tokens: rest });
    }
    return rows.sort((a, b) => b.tokens - a.tokens);
}
