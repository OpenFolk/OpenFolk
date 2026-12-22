// The parts of a bot's base load in tokens (wish of the user, 2026-12-15): the engines measure only the whole, so each
// part is estimated from its characters, and what is left of the measured whole is the engine's own prompt and tools
// with the first message. Used by the chat's line of a new session and by Setup › Usage.

/** Characters per token for the estimate of a part (Claude and GPT, German and English text with Markdown). */
export const CHARS_PER_TOKEN = 3.5;

/** The parts OpenFolk knows the size of, in their usual order. */
export const BASE_PARTS = ['openfolk', 'rules', 'tone', 'knowledge', 'instructions', 'memory'];

/** Types of Claude Code's memory files that are its notes (MEMORY.md), not instructions. */
const NOTE_TYPES = new Set(['AutoMem', 'TeamMem']);

/**
 * The instruction files Claude Code loaded, summed into the parts 'instructions' and 'memory' (its notes).
 * @param {{ path: string, type: string, tokens: number }[]} [files]
 * @returns {{ instructions: number, memory: number } | null} null without a measurement
 */
export function memoryParts(files) {
    if (!files || !files.length) return null;
    const out = { instructions: 0, memory: 0 };
    for (const f of files) out[NOTE_TYPES.has(f.type) ? 'memory' : 'instructions'] += f.tokens || 0;
    return out.instructions + out.memory > 0 ? out : null;
}

/**
 * The parts in tokens, the biggest first, with the rest of the measured total as the part 'engine' (only with a
 * measurement); an estimate never beyond what was measured.
 * @param {Record<string, number>} parts characters per part
 * @param {number} [total] measured tokens of the first request
 * @param {Record<string, number>} [skills] Claude's own count of each line of the skill list (measured.skills): the
 *   part 'skills', counted, not estimated; it comes out of the engine's rest
 * @param {{ path: string, type: string, tokens: number }[]} [files] the instruction files Claude Code loaded
 *   (measured.memoryFiles): the parts 'instructions' and 'memory' counted instead of estimated from characters, which
 *   follow imports Claude Code leaves out (plan 2026-12-21-grundlast-verschlanken.md, 4)
 * @returns {{ part: string, tokens: number, counted?: boolean }[]}
 */
export function baseTokens(parts, total, skills, files) {
    const counted = memoryParts(files);
    const keys = BASE_PARTS.filter((p) => parts && parts[p] && !(counted && (p === 'instructions' || p === 'memory')));
    let rows = keys.map((p) => ({ part: p, tokens: Math.round(parts[p] / CHARS_PER_TOKEN) }));
    const fixed = [];
    if (counted) for (const p of /** @type {const} */ (['instructions', 'memory'])) if (counted[p] > 0) fixed.push({ part: p, tokens: counted[p], counted: true });
    const skillSum = Object.values(skills || {}).reduce((s, n) => s + n, 0);
    if (skillSum > 0) fixed.push({ part: 'skills', tokens: skillSum, counted: true });
    // the estimates give way to what was counted, never the other way round
    const fixedSum = fixed.reduce((s, r) => s + r.tokens, 0);
    const known = rows.reduce((s, r) => s + r.tokens, 0);
    if (total && known + fixedSum > total) {
        const room = Math.max(0, total - fixedSum);
        rows = rows.map((r) => ({ ...r, tokens: known ? Math.round((r.tokens * room) / known) : 0 }));
    }
    rows = [...rows, ...fixed];
    if (total) {
        const rest = total - rows.reduce((s, r) => s + r.tokens, 0);
        if (rest > 0) rows.push({ part: 'engine', tokens: rest });
    }
    return rows.sort((a, b) => b.tokens - a.tokens);
}
