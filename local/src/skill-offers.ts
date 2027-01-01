// The skills of the catalog on this machine (skill-catalog.ts): installing, updating and removing them, and where each
// stands. Decided by the user on 2026-12-30.
//
// Where they go: the user's skill folders of the account's engines, so every bot on them has the skill. Claude Code reads
// <its folder>/skills. Codex reads ~/.agents/skills whatever CODEX_HOME says, and $CODEX_HOME/skills (asked of 0.180.0
// with skills/list, 2026-12-30): the machine's owner gets the first, which also holds for the sign-ins with a folder of
// their own (API key, further accounts); another account gets its own CODEX_HOME, so its skills stay its own.
//
// Nothing that is not ours is touched: a skill of the same name stays and that engine is left out, and a skill of ours
// somebody changed is neither updated nor deleted. What we wrote is known by the checksums in skills.json (data folder).

import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { claudeConfigDir, engineHome } from './engine-home.ts';
import { t } from './i18n.ts';
import { removeTree } from './remove-tree.ts';
import { SKILLS, type CatalogSkill } from './skill-catalog.ts';
import { NoPythonError, removeSkillPython, setupSkillPython, skillPython, skillPythonReady } from './skill-python.ts';
import { currentAccount, readMachineJson, writeMachineJson } from './store.ts';
import type { SkillOffer, SkillOfferAction } from '../../shared/protocol.ts';

type PlaceEngine = 'claude' | 'codex';
type PlaceState = SkillOffer['places'][number]['state'];
/** One folder we wrote: which state of the skill, and the checksum of every file as it was written. */
interface Installed { commit: string; revision: number; at: string; files: Record<string, string> }
/** skills.json: the folders by their path, with the account and the skill each belongs to. */
type Records = Record<string, Installed & { account: string; id: string }>;

const FILE = 'skills.json';
const FETCH_TIMEOUT_MS = 30_000;
const MAX_FILE = 1_000_000;

const sha = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');
const load = (): Records => readMachineJson<Records>(FILE, {});

/** The skills folders per engine: the first is ours to write to, the others only hold names that are taken. */
function folders(): Record<PlaceEngine, string[]> {
    const agents = path.join(os.homedir(), '.agents', 'skills');
    const own = engineHome('codex');
    return {
        claude: [path.join(claudeConfigDir(), 'skills')],
        codex: own ? [path.join(own, 'skills'), agents] : [agents, path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'skills')],
    };
}

/** What running the scripts or looking at the folder leaves behind: no change of the skill. */
const LEFT_BEHIND = new Set(['__pycache__', '.DS_Store', 'Thumbs.db', 'desktop.ini']);

/** Every file of a folder with its checksum; null when it holds something we never write (a link). */
function checksums(dir: string): Record<string, string> | null {
    const out: Record<string, string> = {};
    const walk = (at: string, rel: string): boolean => fs.readdirSync(at, { withFileTypes: true }).every((e) => {
        if (LEFT_BEHIND.has(e.name)) return true;
        const file = path.join(at, e.name);
        const name = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) return walk(file, name);
        if (!e.isFile()) return false;
        out[name] = sha(fs.readFileSync(file));
        return true;
    });
    try {
        return walk(dir, '') ? out : null;
    } catch {
        return null;
    }
}

const same = (a: Record<string, string>, b: Record<string, string>): boolean =>
    Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

const there = (p: string): boolean => fs.lstatSync(p, { throwIfNoEntry: false }) !== undefined;

function placeState(dir: string, record: Installed | undefined): PlaceState {
    const st = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!st) return 'free';
    if (!record || !st.isDirectory()) return 'other';
    const now = checksums(dir);
    return now && same(now, record.files) ? 'ours' : 'changed';
}

interface Place { engine: PlaceEngine; dir: string; state: PlaceState; record?: Installed }

function placesOf(skill: CatalogSkill): Place[] {
    const records = load();
    return (Object.entries(folders()) as [PlaceEngine, string[]][]).map(([engine, dirs]) => {
        const dir = path.join(dirs[0], skill.id);
        const record = records[dir];
        const state = placeState(dir, record);
        // the engine reads a second folder that has the name already: two of one name would confuse it
        const taken = state === 'free' ? dirs.slice(1).map((d) => path.join(d, skill.id)).find(there) : undefined;
        return taken ? { engine, dir: taken, state: 'other' } : { engine, dir, state, ...(record && state !== 'free' ? { record } : {}) };
    });
}

/** Running and failed jobs, by account and skill; a restart forgets them. */
const jobs = new Map<string, { step?: SkillOffer['step']; error?: string }>();
const jobKey = (id: string): string => `${currentAccount()}/${id}`;

/** Where a program of the skill is found: on the PATH, or where Tesseract's installer for Windows puts it. */
function programFound(name: CatalogSkill['programs'][number]): boolean {
    const file = (name === 'poppler' ? 'pdftoppm' : 'tesseract') + (process.platform === 'win32' ? '.exe' : '');
    const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
    if (process.platform === 'win32' && name === 'tesseract') dirs.push(path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Tesseract-OCR'));
    // an app from the Dock has no PATH to Homebrew
    if (process.platform === 'darwin') dirs.push('/opt/homebrew/bin', '/usr/local/bin');
    return dirs.some((d) => fs.existsSync(path.join(d, file)));
}

/** How the user gets a program, as a command for a terminal of this machine. */
function programCommand(name: CatalogSkill['programs'][number], platform: NodeJS.Platform = process.platform): string {
    if (platform === 'win32') return `winget install ${name === 'poppler' ? 'oschwartz10612.Poppler' : 'UB-Mannheim.TesseractOCR'}`;
    if (platform === 'darwin') return `brew install ${name === 'poppler' ? 'poppler' : 'tesseract tesseract-lang'}`;
    return `sudo apt install ${name === 'poppler' ? 'poppler-utils' : 'tesseract-ocr tesseract-ocr-deu'}`;
}

function offerOf(skill: CatalogSkill): SkillOffer {
    const places = placesOf(skill);
    const ours = places.filter((p) => p.state === 'ours');
    const job = jobs.get(jobKey(skill.id));
    const old = ours.some((p) => p.record!.commit !== skill.commit || p.record!.revision !== skill.revision);
    const python = skillPythonReady();
    const state: SkillOffer['state'] = job?.step ? 'working'
        : ours.length ? old ? 'update' : !python || places.some((p) => p.state === 'free') ? 'incomplete' : 'installed'
            : places.some((p) => p.state === 'free') ? 'available'
                : places.some((p) => p.state === 'changed') ? 'changed' : 'taken';
    return {
        id: skill.id, texts: skill.texts, license: skill.license, commit: skill.commit,
        source: `https://github.com/${skill.repo}/tree/${skill.commit}/${skill.path}`,
        state, ...(job?.step ? { step: job.step } : {}), ...(job?.error ? { error: job.error } : {}),
        places: places.map((p) => ({ engine: p.engine, state: p.state, path: p.dir.split(path.sep).join('/') })),
        python, programs: skill.programs.map((name) => ({ name, found: programFound(name), command: programCommand(name) })),
    };
}

/** Every skill of the catalog and where it stands for the current account on this machine. */
export const skillOffers = (): SkillOffer[] => SKILLS.map(offerOf);

/** What touches the network or runs programs; replaced in tests. */
export interface OfferDeps {
    fetchFile(url: string): Promise<Buffer>;
    setupPython(report: (step: 'python' | 'packages') => void): Promise<void>;
    removePython(): void;
}

const real: OfferDeps = {
    async fetchFile(url) {
        const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'error' });
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
    },
    setupPython: setupSkillPython,
    removePython: removeSkillPython,
};

/** The skill's files as they get written: fetched at the commit, checked one by one, then with our changes. */
export async function skillFiles(skill: CatalogSkill, fetchFile: OfferDeps['fetchFile'] = real.fetchFile, python = skillPython()): Promise<Map<string, string>> {
    const files = new Map(await Promise.all(Object.entries(skill.files).map(async ([name, sum]): Promise<[string, string]> => {
        const data = await fetchFile(`https://raw.githubusercontent.com/${skill.repo}/${skill.commit}/${skill.path}/${name}`);
        if (data.length > MAX_FILE || sha(data) !== sum) throw new Error(t('skillOffers.checksum', { file: name }));
        return [name, data.toString('utf8')];
    })));
    skill.adapt(files, python);
    return files;
}

function note(dir: string, id: string, record: Installed | null): void {
    const records = load();
    if (record) records[dir] = { ...record, account: currentAccount(), id };
    else delete records[dir];
    writeMachineJson(FILE, records);
}

/** Renames a folder; on Windows a virus scanner may hold the files just written for a moment. */
function rename(from: string, to: string): void {
    for (let attempt = 0; ; attempt++) {
        try {
            fs.renameSync(from, to);
            return;
        } catch (e) {
            if (attempt >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
        }
    }
}

/** Writes the skill into one place: complete beside it, then in one step under its name. */
function place(skill: CatalogSkill, files: Map<string, string>, p: Place): void {
    const temp = path.join(path.dirname(p.dir), `.openfolk-${skill.id}-${randomBytes(4).toString('hex')}`);
    const old = `${temp}-old`;
    try {
        for (const [name, text] of files) {
            const file = path.join(temp, ...name.split('/'));
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, text);
        }
        // looked at again right before: somebody may have changed or added one during the download
        const before = load()[p.dir];
        const now = placeState(p.dir, before);
        if (now !== 'free' && now !== 'ours') return;
        if (now === 'ours') rename(p.dir, old);
        try {
            // noted first: a crash in between leaves a note without a folder, never a folder nobody knows
            note(p.dir, skill.id, { commit: skill.commit, revision: skill.revision, at: new Date().toISOString(), files: checksums(temp)! });
            rename(temp, p.dir);
        } catch (e) {
            if (now === 'ours') rename(old, p.dir);
            note(p.dir, skill.id, before ?? null);
            throw e;
        }
    } finally {
        for (const dir of [temp, old]) if (there(dir)) removeTree(dir, 5);
    }
}

/** One job at a time: they share the environment. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Installs, updates, completes or removes a skill. `report` is called with every change of state. Resolves to whether
 * folders changed, so the caller has the sessions read their skills anew; a failure stands in the offer.
 */
export function skillOfferAction(id: string, action: SkillOfferAction, report: () => void, deps: OfferDeps = real): Promise<boolean> {
    const skill = SKILLS.find((s) => s.id === id);
    if (!skill) throw new Error(t('skillOffers.unknown'));
    const key = jobKey(id);
    if (jobs.get(key)?.step) return Promise.resolve(false);
    const at = (step: SkillOffer['step']) => { jobs.set(key, { step }); report(); };
    at(action === 'remove' ? 'remove' : 'python');
    const job = queue.then(async () => {
        try {
            if (action === 'remove') remove(skill, deps);
            else {
                await deps.setupPython(at);
                at('files');
                const files = await skillFiles(skill, deps.fetchFile);
                for (const p of placesOf(skill)) if (p.state === 'free' || p.state === 'ours') place(skill, files, p);
            }
            jobs.delete(key);
            return true;
        } catch (e) {
            const message = e instanceof NoPythonError ? t('skillOffers.noPython', { version: e.message }) : (e as Error).message.slice(0, 300);
            console.log(`skills: ${action} ${id} failed: ${message}`);
            jobs.set(key, { error: message });
            return false;
        } finally {
            report();
        }
    });
    queue = job;
    return job;
}

/** Deletes what is still as we wrote it. A changed one stays where it is and is the user's own from now on. */
function remove(skill: CatalogSkill, deps: OfferDeps): void {
    const places = placesOf(skill);
    for (const p of places) {
        if (p.state === 'ours') removeTree(p.dir, 5);
        if (p.record) note(p.dir, skill.id, null);
    }
    // the environment goes with the last skill that names it, whichever account's; a changed copy still uses it
    if (!places.some((p) => p.state === 'changed') && !Object.keys(load()).some(there)) deps.removePython();
}
