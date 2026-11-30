// What local Whisper should spell as written (initial_prompt, local/tools/transcribe.py): the bots of the chat first,
// then the account's own terms (a shared setting, Settings › "Words for voice messages"), then the names of the other
// bots. Kept short: Whisper takes about 224 tokens of prompt, and a long list of names makes it hear them in ordinary
// words. A sentence rather than a bare list, so Whisper reads it as spelling and does not continue it as text.

/** The start list until the user keeps one of their own. */
export const DEFAULT_SPEECH_TERMS = ['OpenFolk', 'Claude Code', 'Codex', 'Cursor', 'Copilot', 'GitHub', 'Coolify', 'Whisper'];
export const SPEECH_TERMS_MAX = 40;
export const SPEECH_PROMPT_MAX = 400;

/** A user's list as typed: comma or line separated, trimmed, without doubles, each at most 40 characters. */
export function cleanTerms(input: unknown): string[] {
    const list = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[,\n;]/) : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of list) {
        const term = String(raw).replace(/\s+/g, ' ').trim().slice(0, 40);
        if (!term || seen.has(term.toLowerCase())) continue;
        seen.add(term.toLowerCase());
        out.push(term);
        if (out.length >= SPEECH_TERMS_MAX) break;
    }
    return out;
}

/** The prompt: chat words, terms, other names, each once, cut at a whole word within the limit; '' without any. */
export function speechPrompt(chatWords: string[], terms: string[], otherNames: string[]): string {
    const seen = new Set<string>();
    const words: string[] = [];
    let length = 0;
    // a folder named "openfolk" is the term "OpenFolk": the spelling of the list wins
    const spelling = new Map(terms.map((x) => [x.trim().toLowerCase(), x.trim()]));
    for (const w of [...chatWords, ...terms, ...otherNames]) {
        const word = spelling.get(w.trim().toLowerCase()) ?? w.trim();
        if (!word || seen.has(word.toLowerCase())) continue;
        if (length + word.length + 2 > SPEECH_PROMPT_MAX) break;
        seen.add(word.toLowerCase());
        words.push(word);
        length += word.length + 2;
    }
    return words.length ? `Names and terms: ${words.join(', ')}.` : '';
}
