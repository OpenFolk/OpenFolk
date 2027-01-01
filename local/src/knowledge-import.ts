// "Import memory" on the bot's page: the user asks another assistant (ChatGPT, Claude) with a ready prompt for what it
// knows about them and pastes the answer here. The prompt asks for a JSON array of facts; this module reads it without a
// model (no turn, no tokens, and a pasted text never reaches a session with tools) and stores each fact in the bot's
// own scope. The text is untrusted: only parsed as JSON, never run; a fact that looks like a key is left out.

import { KEY_PATTERNS } from './package-export.ts';
import { factName, MAX_TEXT, readFact, saveFact } from './knowledge.ts';
import { oldSecrets, usableFields, vaultEntries } from './vault.ts';
import { KNOWLEDGE_TYPES, type KnowledgeFact, type KnowledgeImportSkip, type KnowledgeLocation, type KnowledgeType } from '../../shared/protocol.ts';

export interface ImportResult {
    saved: string[];
    skipped: { name: string; reason: KnowledgeImportSkip }[];
}

type Entry = Omit<KnowledgeFact, 'updatedAt'> | { name: string; invalid: true };

/**
 * The array of facts in an answer: the JSON between the first '[' and the last ']' (assistants like to wrap it in a
 * code fence or a sentence), or an object with `facts`. [] when there is none.
 */
function jsonFacts(text: string): unknown[] {
    const objects = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    // the last: objects without their brackets, when a '[' before them (a footnote) spoils the first
    const tries = [text.slice(text.indexOf('['), text.lastIndexOf(']') + 1), objects, objects && `[${objects}]`];
    for (const s of tries) {
        if (!s) continue;
        try {
            const v = JSON.parse(s) as unknown;
            // "[1]" of a footnote is an array too, but not of facts
            if (Array.isArray(v) && v.some((x) => x && typeof x === 'object')) return v;
            if (v && typeof v === 'object' && Array.isArray((v as { facts?: unknown }).facts)) return (v as { facts: unknown[] }).facts;
        } catch {
            // not this one
        }
    }
    return [];
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** The facts of a pasted answer, each checked for shape; the name made a valid one from whatever came. */
export function parseImport(text: string): Entry[] {
    return jsonFacts(text).map((o): Entry => {
        const x = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
        const description = str(x.description);
        const body = str(x.text) || str(x.content) || str(x.fact);
        const source = str(x.name) || description || body;
        const name = /[a-z0-9]/i.test(source) ? factName(source) : '';
        if (!name || !body || body.length > MAX_TEXT) return { name: name || source.slice(0, 40), invalid: true };
        const type = (KNOWLEDGE_TYPES as readonly string[]).includes(str(x.type)) ? str(x.type) as KnowledgeType : 'note';
        return { name, description, type, text: body };
    });
}

/** Whether a fact carries what looks like a key, or a value of the account's vault. */
function looksSecret(f: Omit<KnowledgeFact, 'updatedAt'>, values: string[]): boolean {
    const all = `${f.name}\n${f.description}\n${f.text}`;
    return KEY_PATTERNS.some(([, re]) => re.test(all)) || values.some((v) => all.includes(v));
}

/**
 * Stores the facts of a pasted answer at `location` (the bot's own scope). A name already there is left alone: an
 * import never overwrites what the user or the bot keeps; importing the same answer twice changes nothing.
 */
export function importFacts(location: KnowledgeLocation, text: string): ImportResult {
    const result: ImportResult = { saved: [], skipped: [] };
    const values = vaultEntries().flatMap((e) => usableFields(e).filter((f) => f.secret && f.value.length >= 8).map((f) => f.value)).concat(oldSecrets().map((f) => f.value).filter((v) => v.length >= 8));
    for (const f of parseImport(text)) {
        if ('invalid' in f) result.skipped.push({ name: f.name, reason: 'invalid' });
        else if (looksSecret(f, values)) result.skipped.push({ name: f.name, reason: 'secret' });
        else if (result.saved.includes(f.name) || readFact(location, f.name)) result.skipped.push({ name: f.name, reason: 'exists' });
        else {
            try {
                saveFact(location, f);
                result.saved.push(f.name);
            } catch {
                // the scope holds MAX_FACTS already
                result.skipped.push({ name: f.name, reason: 'full' });
            }
        }
    }
    return result;
}
