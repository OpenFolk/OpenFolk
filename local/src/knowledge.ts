// Knowledge of the bots: single facts as Markdown files with front matter, stored per scope under
// data/accounts/<id>/knowledge/<scope>/<key>/<name>.md (for 'all' without key). Only the index (name, type, description) goes
// into the system prompt; the bot fetches the full text with read_knowledge.
// Scopes: bot (only this bot), folder (all bots with the same working folder), group (members of a group chat),
// all. Synced per fact; tombstones 'knowledge:<location>/<name>'.
// The scope 'folder' lives in the working folder itself, <folder>/knowledge/<name>.md plus INDEX.md, so every engine
// (also outside OpenFolk) can read it and git carries it between machines; it is not synced by the backends. The
// folder's AGENTS.md (else its CLAUDE.md) points to the index (wish of the user, 2026-12-06). Facts of the old place
// .openfolk/knowledge/ move over by themselves; a knowledge/ folder of the project's own keeps them there.

import fs from 'node:fs';
import path from 'node:path';
import { loadBots, loadGroups, underAllowedRoot } from './bots.ts';
import { guestBots } from './chat-homes.ts';
import { ensureClaudeBridge } from './claude-md.ts';
import { t } from './i18n.ts';
import { machineSettings } from './machine-settings.ts';
import { accountPath, currentAccount, DEFAULT_ACCOUNT, PRIVATE, readJson, setTombstone, slug } from './store.ts';
import {
    KNOWLEDGE_TYPES, type Bot, type Group, type KnowledgeFact, type KnowledgeLocation, type KnowledgeScope, type KnowledgeSection, type KnowledgeType, type KnowledgeUse,
} from '../../shared/protocol.ts';

/** The reads per fact, kept by knowledge-use.ts (which imports this module, hence only the file's name here). */
const USE_FILE = 'knowledge-use.json';

export const MAX_TEXT = 4000;
export const MAX_DESCRIPTION = 200;
export const MAX_FACTS = 200;
/**
 * This many facts per scope appear in the system prompt (decided by the user on 2026-12-10, before 60): the user's
 * preferences and ways of working always (PINNED_TYPES), the others ranked by indexOrder. The rest is one call away.
 */
export const IN_PROMPT = 25;
/** Types that always stand in the index, however many: a correction must not drop out for being read seldom. */
export const PINNED_TYPES: KnowledgeType[] = ['user', 'workstyle'];
/** A fact changed within this many days counts as new and comes before the ones read often. */
export const NEW_DAYS = 14;
/** A description longer than this is cut in the index (the whole one is in the fact). */
export const INDEX_DESCRIPTION = 140;

const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const KEY = /^[a-z0-9][a-z0-9-]{0,119}$/;
const SCOPES: KnowledgeScope[] = ['bot', 'folder', 'group', 'all'];

/** Folder key as in Claude Code (C:/www/x → c--www-x), lower case so the spelling does not matter. */
export function folderKey(folder: string): string {
    return folder.replace(/[\\/]+$/, '').replace(/[^a-zA-Z0-9]/g, '-').toLowerCase().slice(-120).replace(/^-+/, '') || 'folder';
}

export function isValidLocation(o: unknown): o is KnowledgeLocation {
    const x = o as KnowledgeLocation;
    if (!x || typeof x !== 'object' || !SCOPES.includes(x.scope)) return false;
    return x.scope === 'all' ? !x.key : typeof x.key === 'string' && KEY.test(x.key);
}

export function locationText(o: KnowledgeLocation): string {
    return o.scope === 'all' ? 'all' : `${o.scope}/${o.key}`;
}

export function sameLocation(a: KnowledgeLocation, b: KnowledgeLocation): boolean {
    return a.scope === b.scope && (a.key || '') === (b.key || '');
}

/** Fact key for sync and tombstones: '<location>/<name>'. */
export function factKey(o: KnowledgeLocation, name: string): string {
    return `${locationText(o)}/${name}`;
}

export function splitFactKey(k: string): { location: KnowledgeLocation; name: string } | null {
    const parts = k.split('/');
    const location: KnowledgeLocation = parts.length === 2 && parts[0] === 'all'
        ? { scope: 'all', key: '' }
        : { scope: parts[0] as KnowledgeScope, key: parts.length === 3 ? parts[1] : '\0' };
    const name = parts[parts.length - 1];
    return isValidLocation(location) && NAME.test(name) ? { location, name } : null;
}

/** Where a folder's facts live inside it; LEGACY_KNOWLEDGE until 2026-12-06 and where knowledge/ is the project's own. */
export const FOLDER_KNOWLEDGE = 'knowledge';
export const LEGACY_KNOWLEDGE = '.openfolk/knowledge';
const INDEX_FILE = 'INDEX.md';
/** First line of the index: marks knowledge/ as OpenFolk's. */
const INDEX_MARK = '<!-- openfolk:knowledge-index -->';
/** The block in AGENTS.md (or CLAUDE.md) that points to the index. */
const POINTER_START = '<!-- openfolk:knowledge -->';
const POINTER_END = '<!-- /openfolk:knowledge -->';
const POINTER = /<!-- openfolk:knowledge -->[\s\S]*?<!-- \/openfolk:knowledge -->/;

/**
 * The working folder of a folder key on this machine: the folder of a bot of the account with that key that exists
 * here and lies under the allowed folders; '' if there is none (the bot lives elsewhere, the folder is gone).
 */
export function folderOf(key: string): string {
    const all = loadBots();
    for (const b of [...all, ...guestBots(all)]) {
        if (!b.folder || folderKey(b.folder) !== key) continue;
        try {
            if (fs.statSync(b.folder).isDirectory() && underAllowedRoot(path.resolve(b.folder))) return b.folder;
        } catch {
            // not on this machine
        }
    }
    return '';
}

/**
 * knowledge/ is OpenFolk's when it is missing or empty, its index carries the mark, or every Markdown file in it is a
 * fact; a folder of the project's own (docs, notes) is never written into.
 */
function ownsKnowledgeDir(dir: string): boolean {
    let names: string[];
    try {
        names = fs.readdirSync(dir);
    } catch {
        return !fs.existsSync(dir);
    }
    if (!names.length) return true;
    try {
        if (fs.readFileSync(path.join(dir, INDEX_FILE), 'utf8').startsWith(INDEX_MARK)) return true;
    } catch {
        // no index
    }
    const md = names.filter((n) => n.endsWith('.md') && n !== INDEX_FILE);
    return md.length > 0 && md.every((n) => {
        try {
            return NAME.test(n.slice(0, -3)) && parseFrontMatter((/^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(path.join(dir, n), 'utf8')) ?? ['', ''])[1]).name === n.slice(0, -3);
        } catch {
            return false;
        }
    });
}

/**
 * Where the facts of a working folder lie: knowledge/, or the old .openfolk/knowledge/ where knowledge/ is the
 * project's own. Facts still at the old place move over first (the newer state wins). Returns the folder of the facts.
 */
export function knowledgeDir(project: string): string {
    const dir = path.join(project, FOLDER_KNOWLEDGE);
    const legacy = path.join(project, LEGACY_KNOWLEDGE);
    if (!ownsKnowledgeDir(dir)) return legacy;
    if (fs.existsSync(legacy)) moveLegacy(project, legacy, dir);
    return dir;
}

/** Moves the facts of .openfolk/knowledge/ into knowledge/; returns how many came over. */
function moveLegacy(project: string, legacy: string, dir: string): number {
    let n = 0;
    try {
        for (const d of fs.readdirSync(legacy)) {
            const file = path.join(legacy, d);
            if (d.endsWith('.md') && NAME.test(d.slice(0, -3))) {
                const old = parseFact(fs.readFileSync(file, 'utf8'), d.slice(0, -3));
                const there = old && readFactsIn(dir).find((f) => f.name === old.name);
                if (old && (!there || there.updatedAt < old.updatedAt)) {
                    fs.mkdirSync(dir, { recursive: true });
                    fs.copyFileSync(file, path.join(dir, d));
                    n++;
                }
                fs.rmSync(file);
            } else if (d === INDEX_FILE) fs.rmSync(file);
        }
        if (!fs.readdirSync(legacy).length) fs.rmdirSync(legacy);
        const dot = path.dirname(legacy);
        if (fs.existsSync(dot) && !fs.readdirSync(dot).length) fs.rmdirSync(dot);
        writeIndex(dir, project);
    } catch (e) {
        console.log(`knowledge: ${legacy} not moved: ${(e as Error).message}`);
    }
    return n;
}

/**
 * The folder whose knowledge/ holds the knowledge of all bots (MachineSettings.knowledgeFolder, decided by the user
 * on 2026-12-08): a repo of the user's, so the facts lie there as Markdown and git carries them too; the backends
 * still sync them like before, so bots outside it and machines without it keep them. Only for the main account, whose
 * machine settings these are; '' = the data folder, as before, also when the folder is gone or not allowed.
 */
export function allKnowledgeFolder(wanted = machineSettings().knowledgeFolder): string {
    if (!wanted || currentAccount() !== DEFAULT_ACCOUNT) return '';
    const abs = path.resolve(wanted);
    try {
        return fs.statSync(abs).isDirectory() && underAllowedRoot(abs) ? abs : '';
    } catch {
        return '';
    }
}

/**
 * The folder scope of the knowledge folder is the scope 'all': one place on disk, one scope, so a deletion there
 * leaves a tombstone for the sync and a bot working right in that folder does not see the same facts twice.
 */
function canonical(o: KnowledgeLocation): KnowledgeLocation {
    if (o.scope !== 'folder') return o;
    const root = allKnowledgeFolder();
    return root && folderKey(root) === o.key ? { scope: 'all', key: '' } : o;
}

/** Storage folder of a scope; '' for a folder scope whose working folder is not on this machine. */
function locationPath(o: KnowledgeLocation): string {
    if (o.scope === 'folder') {
        const folder = folderOf(o.key);
        return folder ? knowledgeDir(folder) : '';
    }
    if (o.scope === 'all') {
        const root = allKnowledgeFolder();
        return root ? knowledgeDir(root) : accountPath('knowledge', 'all');
    }
    return accountPath('knowledge', o.scope, o.key);
}

/** After a change of the facts at `o`: the index beside them, where they lie in a working folder. */
function indexAfterChange(o: KnowledgeLocation, folder: string): void {
    if (o.scope === 'folder') writeIndex(folder, folderOf(o.key));
    else if (o.scope === 'all' && allKnowledgeFolder()) writeIndex(folder, allKnowledgeFolder());
}

// ---- File format ----

function oneLine(s: string): string {
    return s.replace(/\s+/g, ' ').trim();
}

function serialize(f: KnowledgeFact): string {
    return `---\nname: ${f.name}\ndescription: ${oneLine(f.description)}\ntype: ${f.type}\nupdatedAt: ${f.updatedAt}\n---\n${f.text.trim()}\n`;
}

export function parseFact(content: string, fileName: string): KnowledgeFact | null {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content);
    if (!m) return null;
    const head = parseFrontMatter(m[1]);
    const type = (KNOWLEDGE_TYPES as readonly string[]).includes(head.type) ? head.type as KnowledgeType : 'note';
    return { name: fileName, description: head.description ?? '', type, text: m[2].trim(), updatedAt: head.updatedAt ?? '' };
}

export function parseFrontMatter(head: string): Record<string, string> {
    const r: Record<string, string> = {};
    for (const l of head.split(/\r?\n/)) {
        const i = l.indexOf(':');
        if (i > 0) r[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    }
    return r;
}

// ---- Reading and writing ----

/** All facts of a scope, most recently changed first. */
export function readFacts(location: KnowledgeLocation): KnowledgeFact[] {
    if (!isValidLocation(location)) return [];
    const o = canonical(location);
    const folder = locationPath(o);
    return folder ? readFactsIn(folder) : [];
}

/**
 * Facts read before, by file, while it is unchanged. Every sync between machines takes all of them (snapshot), and
 * opening some 180 files held up the backend for 5 s while the disk was busy (2026-12-27); looking at their time does not.
 */
const factFiles = new Map<string, { mtimeMs: number; size: number; fact: KnowledgeFact | null }>();

function readFactFile(file: string, name: string): KnowledgeFact | null {
    const st = fs.statSync(file);
    let known = factFiles.get(file);
    if (known?.mtimeMs !== st.mtimeMs || known.size !== st.size) {
        known = { mtimeMs: st.mtimeMs, size: st.size, fact: parseFact(fs.readFileSync(file, 'utf8'), name) };
        factFiles.set(file, known);
    }
    return known.fact && { ...known.fact };
}

function readFactsIn(folder: string): KnowledgeFact[] {
    let names: string[];
    try {
        names = fs.readdirSync(folder).filter((n) => n.endsWith('.md') && NAME.test(n.slice(0, -3)));
    } catch {
        return [];
    }
    const facts: KnowledgeFact[] = [];
    for (const n of names) {
        try {
            const f = readFactFile(path.join(folder, n), n.slice(0, -3));
            if (f) facts.push(f);
        } catch {
            // file just gone
            factFiles.delete(path.join(folder, n));
        }
    }
    return facts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name));
}

export function readFact(location: KnowledgeLocation, name: string): KnowledgeFact | null {
    if (!isValidLocation(location) || !NAME.test(name)) return null;
    const folder = locationPath(canonical(location));
    if (!folder) return null;
    try {
        return parseFact(fs.readFileSync(path.join(folder, `${name}.md`), 'utf8'), name);
    } catch {
        return null;
    }
}

/** Name from any text: slug, at most 40 characters, cut at a hyphen. */
export function factName(text: string): string {
    let s = slug(text);
    if (s.length > 40) s = s.slice(0, 40).replace(/-[^-]*$/, '') || s.slice(0, 40);
    return s.replace(/-+$/, '');
}

/** Checks and saves a fact (create or replace); throws with an understandable message. */
export function saveFact(location: KnowledgeLocation, input: Omit<KnowledgeFact, 'updatedAt'>, updatedAt = new Date().toISOString()): KnowledgeFact {
    if (!isValidLocation(location)) throw new Error(t('knowledge.unknownScope'));
    const o = canonical(location);
    const name = String(input.name ?? '').trim();
    if (!NAME.test(name)) throw new Error(t('knowledge.invalidName'));
    const text = String(input.text ?? '').trim();
    if (!text) throw new Error(t('knowledge.emptyText'));
    if (text.length > MAX_TEXT) throw new Error(t('knowledge.textTooLong', { max: MAX_TEXT }));
    const type: KnowledgeType = (KNOWLEDGE_TYPES as readonly string[]).includes(input.type) ? input.type : 'note';
    const description = oneLine(String(input.description ?? '')).slice(0, MAX_DESCRIPTION) || oneLine(text).slice(0, 120);
    const folder = locationPath(o);
    if (!folder) throw new Error(t('knowledge.folderMissing'));
    const file = path.join(folder, `${name}.md`);
    if (!fs.existsSync(file) && readFacts(o).length >= MAX_FACTS) {
        throw new Error(t('knowledge.tooMany', { max: MAX_FACTS }));
    }
    const fact: KnowledgeFact = { name, description, type, text, updatedAt };
    fs.mkdirSync(folder, { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, serialize(fact), { mode: PRIVATE });
    fs.renameSync(tmp, file);
    indexAfterChange(o, folder);
    return fact;
}

/**
 * The index of a folder's facts (INDEX.md beside them), rewritten on every change: what an engine outside OpenFolk
 * reads first, pointed to from the project's AGENTS.md. Not a fact itself (upper case does not pass NAME).
 */
function writeIndex(folder: string, project: string): void {
    const facts = readFactsIn(folder);
    const file = path.join(folder, INDEX_FILE);
    if (project) setPointer(project, path.relative(project, file).replace(/\\/g, '/'), facts.length > 0);
    if (!facts.length) {
        fs.rmSync(file, { force: true });
        return;
    }
    const lines = facts.map((f) => `- [${f.name}](${f.name}.md) (${f.type}): ${f.description}`);
    fs.writeFileSync(file, `${INDEX_MARK}\n# ${t('knowledge.indexTitle')}\n\n${t('knowledge.indexIntro')}\n\n${lines.join('\n')}\n`);
}

/**
 * The pointer to the index in the project's AGENTS.md, which the coding agents read (made if missing): set while there
 * are facts, taken out with the last. Only its own block changes. Since 2026-12-10 (wish of the user) it is always
 * AGENTS.md, and its CLAUDE.md imports that (claude-md.ts); a pointer of before in CLAUDE.md moves over.
 */
export function setPointer(project: string, index: string, on: boolean): void {
    writePointer(path.join(project, 'CLAUDE.md'), index, false);
    writePointer(path.join(project, 'AGENTS.md'), index, on);
    ensureClaudeBridge(project, on);
}

function writePointer(file: string, index: string, on: boolean): void {
    let text = '';
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch {
        if (!on) return;
    }
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const block = [POINTER_START, t('knowledge.pointer', { index }), POINTER_END].join(eol);
    let next: string;
    if (POINTER.test(text)) next = on ? text.replace(POINTER, block) : text.replace(POINTER, '').replace(/(\r?\n)+$/, '') + (text.trim() ? eol : '');
    else if (!on) return;
    else next = (text.trim() ? text.replace(/\s+$/, '') + eol + eol : '') + block + eol;
    if (next === text) return;
    try {
        if (!next.trim()) fs.rmSync(file);
        else fs.writeFileSync(file, next);
    } catch (e) {
        console.log(`knowledge: pointer in ${file} not written: ${(e as Error).message}`);
    }
}

/** Deletes a fact and sets a tombstone for syncing (not for a folder's, git carries those); false if it did not exist. */
export function deleteFact(location: KnowledgeLocation, name: string): boolean {
    if (!isValidLocation(location) || !NAME.test(name)) return false;
    const o = canonical(location);
    const folder = locationPath(o);
    if (!folder) return false;
    const file = path.join(folder, `${name}.md`);
    if (!fs.existsSync(file)) return false;
    fs.rmSync(file);
    indexAfterChange(o, folder);
    if (o.scope !== 'folder') setTombstone(`knowledge:${factKey(o, name)}`);
    return true;
}

// ---- Sync between machines ----

export function allFacts(): Record<string, KnowledgeFact> {
    const r: Record<string, KnowledgeFact> = {};
    const root = accountPath('knowledge');
    const locations: KnowledgeLocation[] = [{ scope: 'all', key: '' }];
    // Not 'folder': its facts lie in the working folder and travel with git
    for (const scope of ['bot', 'group'] as const) {
        try {
            for (const k of fs.readdirSync(path.join(root, scope))) locations.push({ scope, key: k });
        } catch {
            // scope still empty
        }
    }
    for (const o of locations) for (const f of readFacts(o)) r[factKey(o, f.name)] = f;
    return r;
}

/**
 * Takes over facts of another machine: the newer state wins, tombstones take precedence over older states;
 * facts here with a newer tombstone are deleted. Returns the changed scopes.
 */
export function mergeKnowledge(other: Record<string, KnowledgeFact>, dead: Record<string, string>): KnowledgeLocation[] {
    const changed: KnowledgeLocation[] = [];
    const note = (o: KnowledgeLocation) => { if (!changed.some((g) => sameLocation(g, o))) changed.push(o); };
    const own = allFacts();
    for (const [k, f] of Object.entries(other ?? {})) {
        const z = splitFactKey(k);
        // A backend before the move of folder knowledge still sends it; the folder has its own state in git
        if (!z || z.location.scope === 'folder' || !f || typeof f !== 'object' || f.name !== z.name || typeof f.updatedAt !== 'string') continue;
        const tomb = dead[`knowledge:${k}`];
        if (tomb && tomb >= f.updatedAt) continue;
        if ((own[k]?.updatedAt ?? '') >= f.updatedAt) continue;
        try {
            saveFact(z.location, f, f.updatedAt);
            note(z.location);
        } catch {
            // invalid fact from the other machine
        }
    }
    for (const [k, f] of Object.entries(own)) {
        const tomb = dead[`knowledge:${k}`];
        const z = splitFactKey(k);
        if (z && tomb && tomb >= f.updatedAt) {
            const folder = locationPath(z.location);
            fs.rmSync(path.join(folder, `${z.name}.md`), { force: true });
            indexAfterChange(z.location, folder);
            note(z.location);
        }
    }
    return changed;
}

// ---- What a bot sees ----

/** Scopes a bot sees: its own knowledge, its folder (unless it is the knowledge folder, then that is 'all'), its groups, all. */
export function locationsFor(bot: Bot, groups: Group[] = loadGroups()): KnowledgeLocation[] {
    const folder: KnowledgeLocation = { scope: 'folder', key: folderKey(bot.folder) };
    return [
        { scope: 'bot', key: bot.id },
        ...(canonical(folder).scope === 'folder' ? [folder] : []),
        ...groups.filter((g) => g.members.includes(bot.id)).map((g): KnowledgeLocation => ({ scope: 'group', key: g.id })),
        { scope: 'all', key: '' },
    ];
}

export function sees(bot: Bot, o: KnowledgeLocation, groups: Group[] = loadGroups()): boolean {
    const c = canonical(o);
    return locationsFor(bot, groups).some((x) => sameLocation(x, c));
}

/**
 * Moves the knowledge of all bots between the data folder and a knowledge folder (MachineSettings.knowledgeFolder),
 * when the setting changes and on every start. Into a folder: the facts of the data folder go over and leave it (the
 * newer state wins where both have one); back into the data folder: copies, since the folder's knowledge/ stays the
 * knowledge of the bots working there. Returns the number of facts that came over.
 */
export function moveAllKnowledge(from: string, to: string): number {
    const data = accountPath('knowledge', 'all');
    const fromDir = from ? knowledgeDir(from) : data;
    const toDir = to ? knowledgeDir(to) : data;
    if (path.resolve(fromDir) === path.resolve(toDir)) return 0;
    let n = 0;
    try {
        const there = new Map(readFactsIn(toDir).map((f) => [f.name, f.updatedAt]));
        for (const f of readFactsIn(fromDir)) {
            if ((there.get(f.name) ?? '') < f.updatedAt) {
                fs.mkdirSync(toDir, { recursive: true });
                fs.copyFileSync(path.join(fromDir, `${f.name}.md`), path.join(toDir, `${f.name}.md`));
                n++;
            }
            if (!from) fs.rmSync(path.join(fromDir, `${f.name}.md`));
        }
        if (to) writeIndex(toDir, to);
    } catch (e) {
        console.log(`knowledge: knowledge of all bots not moved from ${fromDir} to ${toDir}: ${(e as Error).message}`);
    }
    return n;
}

function groupName(o: KnowledgeLocation, groups: Group[]): string {
    return groups.find((g) => g.id === o.key)?.name ?? o.key;
}

function title(o: KnowledgeLocation, bot: Bot, groups: Group[]): string {
    switch (o.scope) {
        case 'bot': return t('knowledge.titleBot');
        case 'folder': return t('knowledge.titleFolder', { folder: bot.folder });
        case 'group': return t('knowledge.titleGroup', { name: groupName(o, groups) });
        default: return t('knowledge.titleAll');
    }
}

export function knowledgeSections(bot: Bot, groups: Group[] = loadGroups()): KnowledgeSection[] {
    return locationsFor(bot, groups).map((location) => ({ location, title: title(location, bot, groups), facts: readFacts(location) }));
}

function heading(o: KnowledgeLocation, groups: Group[]): string {
    switch (o.scope) {
        case 'bot': return t('knowledge.headingBot');
        case 'folder': return t('knowledge.headingFolder');
        case 'group': return t('knowledge.headingGroup', { name: groupName(o, groups), key: o.key });
        default: {
            const root = allKnowledgeFolder();
            return root ? t('knowledge.headingAllIn', { folder: root.replace(/\\/g, '/') }) : t('knowledge.headingAll');
        }
    }
}

/**
 * The facts of one scope that go into the index, in their order, and how many stay out (plan
 * 2026-12-10-token-management.md, B1): pinned types always; of the others, new ones first (changed within NEW_DAYS),
 * then the ones read most, then the ones read last, then the newest; together at most IN_PROMPT unless the pinned ones
 * alone are more. `use`: the reads by fact key (knowledge-use.ts).
 */
export function indexOrder(o: KnowledgeLocation, facts: KnowledgeFact[], use: Record<string, KnowledgeUse> = {}, now: Date = new Date()): { facts: KnowledgeFact[]; left: number } {
    const pinned = facts.filter((f) => PINNED_TYPES.includes(f.type));
    const since = new Date(now.getTime() - NEW_DAYS * 86_400_000).toISOString();
    const isNew = (f: KnowledgeFact) => f.updatedAt >= since;
    const u = (f: KnowledgeFact) => use[factKey(o, f.name)];
    const others = facts.filter((f) => !PINNED_TYPES.includes(f.type)).sort((a, b) =>
        Number(isNew(b)) - Number(isNew(a))
        || (isNew(a) && isNew(b) ? b.updatedAt.localeCompare(a.updatedAt) : 0)
        || (u(b)?.count ?? 0) - (u(a)?.count ?? 0)
        || (u(b)?.last ?? '').localeCompare(u(a)?.last ?? '')
        || b.updatedAt.localeCompare(a.updatedAt)
        || a.name.localeCompare(b.name));
    const room = Math.max(0, IN_PROMPT - pinned.length);
    return { facts: [...pinned, ...others.slice(0, room)], left: Math.max(0, others.length - room) };
}

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** Index for the system prompt; empty if the bot knows nothing yet. `use`: the reads by fact key (knowledge-use.ts). */
export function knowledgeIndex(bot: Bot, groups: Group[] = loadGroups(), use: Record<string, KnowledgeUse> = readJson<Record<string, KnowledgeUse>>(USE_FILE, {})): string {
    const blocks: string[] = [];
    for (const a of knowledgeSections(bot, groups)) {
        if (!a.facts.length) continue;
        const { facts, left } = indexOrder(a.location, a.facts, use);
        const lines = facts.map((f) => `- ${f.name} (${f.type}): ${cut(f.description, INDEX_DESCRIPTION)}`);
        if (left) lines.push(t('knowledge.indexMore', { count: left }));
        blocks.push(`${heading(a.location, groups)}:\n${lines.join('\n')}`);
    }
    return blocks.join('\n\n');
}

// ---- Transition from the old notes ----

/** Splits text at line boundaries into pieces of at most `max` characters. */
export function splitText(text: string, max: number): string[] {
    const parts: string[] = [];
    let current = '';
    for (const l of text.split('\n')) {
        for (let rest = l; ; rest = rest.slice(max)) {
            const piece = rest.slice(0, max);
            if (current && current.length + 1 + piece.length > max) {
                parts.push(current);
                current = '';
            }
            current = current ? `${current}\n${piece}` : piece;
            if (rest.length <= max) break;
        }
    }
    if (current.trim()) parts.push(current);
    return parts.map((p) => p.trim()).filter(Boolean);
}

/** Turns the account's notes/<botId>.md into a fact 'previous-notes' each and renames the old file. */
export function migrateNotes(): number {
    const folder = accountPath('notes');
    let n = 0;
    let files: string[];
    try {
        files = fs.readdirSync(folder).filter((x) => x.endsWith('.md'));
    } catch {
        return 0;
    }
    for (const d of files) {
        const botId = d.slice(0, -3);
        const old = path.join(folder, d);
        const location: KnowledgeLocation = { scope: 'bot', key: botId };
        try {
            const text = fs.readFileSync(old, 'utf8').trim();
            if (text && isValidLocation(location) && !readFact(location, 'previous-notes')) {
                const changed = fs.statSync(old).mtime.toISOString();
                const parts = splitText(text, MAX_TEXT);
                parts.forEach((p, i) => saveFact(location, {
                    name: i ? `previous-notes-${i + 1}` : 'previous-notes', type: 'note',
                    description: parts.length > 1 ? t('knowledge.previousNotesPart', { part: i + 1, parts: parts.length }) : t('knowledge.previousNotes'),
                    text: p,
                }, changed));
                n++;
            }
            fs.renameSync(old, `${old}.migrated`);
        } catch (e) {
            console.log(`knowledge: notes of ${botId} not taken over: ${(e as Error).message}`);
        }
    }
    return n;
}

/**
 * Moves the folder knowledge of the data folder (data/accounts/<id>/knowledge/folder/<key>/) and of the old place
 * <folder>/.openfolk/knowledge/ into the working folders' knowledge/; the newer state wins where both have a fact. A
 * key whose folder is not on this machine or outside the allowed folders stays where it is. Returns the number of
 * facts moved.
 */
export function migrateFolderKnowledge(): number {
    let n = 0;
    const done = new Set<string>();
    for (const b of loadBots()) {
        const folder = b.folder ? folderOf(folderKey(b.folder)) : '';
        if (!folder || done.has(folderKey(folder))) continue;
        done.add(folderKey(folder));
        const dir = path.join(folder, FOLDER_KNOWLEDGE);
        const legacy = path.join(folder, LEGACY_KNOWLEDGE);
        if (fs.existsSync(legacy) && ownsKnowledgeDir(dir)) n += moveLegacy(folder, legacy, dir);
    }
    const root = accountPath('knowledge', 'folder');
    let keys: string[];
    try {
        keys = fs.readdirSync(root).filter((k) => KEY.test(k));
    } catch {
        return n;
    }
    for (const key of keys) {
        const folder = folderOf(key);
        if (!folder) continue;
        const from = path.join(root, key);
        const to = knowledgeDir(folder);
        try {
            for (const d of fs.readdirSync(from).filter((x) => x.endsWith('.md') && NAME.test(x.slice(0, -3)))) {
                const name = d.slice(0, -3);
                const old = parseFact(fs.readFileSync(path.join(from, d), 'utf8'), name);
                if (!old) continue;
                const there = readFactsIn(to).find((f) => f.name === name);
                if (!there || there.updatedAt < old.updatedAt) {
                    fs.mkdirSync(to, { recursive: true });
                    fs.copyFileSync(path.join(from, d), path.join(to, d));
                    n++;
                }
                fs.rmSync(path.join(from, d));
            }
            writeIndex(to, folder);
            if (!fs.readdirSync(from).length) fs.rmdirSync(from);
        } catch (e) {
            console.log(`knowledge: folder knowledge ${key} not moved: ${(e as Error).message}`);
        }
    }
    return n;
}
