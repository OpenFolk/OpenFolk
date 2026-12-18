// What a Claude conversation's recorded system prompt holds (2026-12-15). Claude Code records the system prompt on a
// conversation's first request and sends that record on every later request and resume, until a compaction or a new
// session (systemPrompt.snapshot, the SDK's default and advice): a prompt that changed between two starts of the
// process would otherwise invalidate the prompt cache of the whole conversation behind it. What changed since reaches
// the bot as a note in front of its next message instead. Kept per chat as hashes of the prompt's blocks and of the
// knowledge index's entries, never the text itself.

import { createHash } from 'node:crypto';
import { readJson, writeJson } from './store.ts';

const FILE = 'prompt-records.json';
/** Chats kept; the ones used longest ago go first. */
const KEEP = 500;

/** The parts of the prompt OpenFolk adds, as they stand now. */
export interface PromptState {
    /** Persona, rules, working instructions and the sign-in line: everything but the knowledge index and the chat lines. */
    base: string;
    /** The knowledge index (knowledge.ts knowledgeIndex). */
    knowledge: string;
    /** The further conversation's title; undefined for a main chat or a routine's run. */
    title?: string;
    thrifty: boolean;
}

export interface PromptRecord {
    blocks: string[];
    facts: string[];
    title?: string;
    thrifty: boolean;
    at: string;
}

const hash = (s: string) => createHash('sha256').update(s).digest('base64url').slice(0, 12);

/** The prompt's blocks: its paragraphs, split at blank lines. */
export function blocksOf(text: string): string[] {
    return text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
}

/** The knowledge index's entries ("- name (type): description"), without its headings and the "… and N more" line. */
export function factsOf(index: string): string[] {
    return index.split('\n').map((l) => l.trim()).filter((l) => /^- [a-z0-9][a-z0-9-]* \(/.test(l));
}

export function recordOf(state: PromptState, now: Date = new Date()): PromptRecord {
    return { blocks: blocksOf(state.base).map(hash), facts: factsOf(state.knowledge).map(hash), ...(state.title !== undefined ? { title: state.title } : {}), thrifty: state.thrifty, at: now.toISOString() };
}

export function readRecord(key: string): PromptRecord | undefined {
    return readJson<Record<string, PromptRecord>>(FILE, {})[key];
}

export function saveRecord(key: string, record: PromptRecord): void {
    const all = readJson<Record<string, PromptRecord>>(FILE, {});
    all[key] = record;
    const keys = Object.keys(all);
    if (keys.length > KEEP) for (const k of keys.sort((a, b) => all[a].at.localeCompare(all[b].at)).slice(0, keys.length - KEEP)) delete all[k];
    writeJson(FILE, all);
}

export function forgetRecord(key: string): void {
    const all = readJson<Record<string, PromptRecord>>(FILE, {});
    if (!all[key]) return;
    delete all[key];
    writeJson(FILE, all);
}

/** What the prompt holds now that the record does not: new or changed blocks, entries of the knowledge index. */
export interface PromptChange {
    blocks: string[];
    /** Blocks of the record that are gone (changed or removed). */
    gone: number;
    facts: string[];
    title?: string;
    thrifty?: boolean;
}

export function promptChange(record: PromptRecord, state: PromptState): PromptChange | null {
    const had = new Set(record.blocks);
    const now = blocksOf(state.base);
    const nowHashes = new Set(now.map(hash));
    const blocks = now.filter((b) => !had.has(hash(b)));
    const gone = record.blocks.filter((h) => !nowHashes.has(h)).length;
    const known = new Set(record.facts);
    const facts = factsOf(state.knowledge).filter((f) => !known.has(hash(f)));
    const title = state.title !== undefined && state.title !== record.title ? state.title : undefined;
    const thrifty = state.thrifty !== record.thrifty ? state.thrifty : undefined;
    if (!blocks.length && !gone && !facts.length && title === undefined && thrifty === undefined) return null;
    return { blocks, gone, facts, ...(title !== undefined ? { title } : {}), ...(thrifty !== undefined ? { thrifty } : {}) };
}
