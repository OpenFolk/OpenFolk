// The workshop: a folder in which agents for the marketplace are built, one subfolder per agent, shown to the
// machine's owner under Agents › Marketplace. An allowed folder is one when it holds a workshop.json: the stage, steps
// and tests the building bot writes for each agent. The bot may work in another account; the folder is all they share.
//
// The approval is not taken from that file, which the building bot writes: it is kept in the owner's account together
// with a fingerprint of the files, so it counts for exactly what was tested and lapses with the next change.

import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config } from './config.ts';
import { t } from './i18n.ts';
import { scanPackage } from './package-export.ts';
import { PackageError, quietGit, readPackage, stageFiles, type StagedPackage } from './package-source.ts';
import { accountPath, readJson, writeJson } from './store.ts';
import type { WorkshopAgent } from '../../shared/protocol.ts';

export const WORKSHOP_FILE = 'workshop.json';
/** Where the user's test bots get their folders: beside the agents, not among them. */
const TEST_FOLDER = '.test';
export const WORKSHOP_SOURCE = 'workshop:';
const APPROVALS = 'workshop-approvals.json';
const MAX_AGENTS = 100;
const MAX_SCAN_BYTES = 1_000_000;

const AGENT_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const text = (max: number) => z.string().transform((s) => s.trim().slice(0, max));
const entrySchema = z.object({
    stage: z.enum(['planned', 'building', 'review']).optional().catch(undefined),
    name: text(100).optional().catch(undefined),
    role: text(300).optional().catch(undefined),
    note: text(2000).optional().catch(undefined),
    steps: z.array(z.object({ title: text(200), done: z.boolean().catch(false) })).max(50).optional().catch(undefined),
    tests: z.array(text(1000)).max(20).optional().catch(undefined),
    feedback: z.object({ text: text(4000), at: z.string().max(40) }).optional().catch(undefined),
});
type Entry = z.infer<typeof entrySchema>;
type Raw = { agents?: Record<string, Record<string, unknown>> } & Record<string, unknown>;
type Approvals = Record<string, { fingerprint: string; at: string }>;

const slashes = (p: string) => p.replace(/\\/g, '/');

export function workshopFolder(): string | null {
    return config.allowedRoots.find((r) => fs.existsSync(path.join(r, WORKSHOP_FILE))) ?? null;
}

function need(): string {
    const root = workshopFolder();
    if (!root) throw new Error(t('workshop.none'));
    return root;
}

function readFile(root: string): Raw {
    let data: unknown;
    try {
        data = JSON.parse(fs.readFileSync(path.join(root, WORKSHOP_FILE), 'utf8').replace(/^\uFEFF/, ''));
    } catch (e) {
        throw new Error(t('workshop.unreadable', { file: WORKSHOP_FILE, error: (e as Error).message }), { cause: e });
    }
    const agents = (data as Raw | null)?.agents;
    if (!data || typeof data !== 'object' || (agents !== undefined && (!agents || typeof agents !== 'object' || Array.isArray(agents)))) {
        throw new Error(t('workshop.unreadable', { file: WORKSHOP_FILE, error: '"agents"' }));
    }
    return data as Raw;
}

/** Changes one agent's entry and leaves the rest of the file, unknown fields included, as the bot wrote it. */
function changeEntry(root: string, id: string, change: Record<string, unknown>): void {
    const data = readFile(root);
    const agents = data.agents ?? {};
    agents[id] = { ...(Object.hasOwn(agents, id) ? agents[id] : {}), ...change };
    const file = path.join(root, WORKSHOP_FILE);
    fs.writeFileSync(`${file}.tmp`, `${JSON.stringify({ ...data, agents }, null, 2)}\n`);
    fs.renameSync(`${file}.tmp`, file);
}

/** The agent's folder, a real one directly in the workshop; null while there is none (a planned agent). */
function folderOf(root: string, id: string): string | null {
    if (!AGENT_ID.test(id)) throw new Error(t('workshop.unknown', { agent: id }));
    const dir = path.join(root, id);
    return fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() ? dir : null;
}

/** One git run after the other: they share an index per agent. */
let queue: Promise<unknown> = Promise.resolve();
function queued<T>(work: () => Promise<T>): Promise<T> {
    const run = queue.then(work, work);
    queue = run.catch(() => undefined);
    return run;
}

/**
 * The agent's files as git would take them (its .gitignore counts), read into an index of OpenFolk's own: the agent's
 * folder may have no repository yet, and one it has stays untouched. The tree's hash is the fingerprint.
 */
async function snapshot(id: string, folder: string): Promise<{ fingerprint: string; files: string[]; git: (...args: string[]) => Promise<string> }> {
    const dir = accountPath('workshop-git', id);
    if (!fs.existsSync(path.join(dir, 'HEAD'))) {
        fs.mkdirSync(dir, { recursive: true });
        await quietGit(dir, ['init', '--quiet', '--bare', '--template=', '.']);
    }
    const run = (...args: string[]) => quietGit(folder, [`--git-dir=${dir}`, `--work-tree=${folder}`, '-c', 'core.bare=false', '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', ...args]);
    await run('read-tree', '--empty');
    await run('add', '-A', '--', '.');
    const fingerprint = (await run('write-tree')).trim();
    return { fingerprint, files: (await run('ls-files', '-z')).split('\0').filter(Boolean), git: run };
}

async function viewOf(root: string, id: string, entry: Entry, approvals: Approvals): Promise<WorkshopAgent> {
    const folder = folderOf(root, id);
    const base = {
        id, name: entry.name || id, role: entry.role ?? '', steps: entry.steps ?? [], tests: entry.tests ?? [], errors: [], findings: [],
        ...(entry.note ? { note: entry.note } : {}), ...(entry.feedback ? { feedback: entry.feedback } : {}),
    };
    if (!folder) return { ...base, stage: 'planned' };
    const { fingerprint, files } = await snapshot(id, folder);
    const view: WorkshopAgent = { ...base, stage: entry.stage ?? 'building', fingerprint };
    let newest = 0;
    const texts: Record<string, Buffer> = {};
    for (const rel of files) {
        const st = fs.lstatSync(path.join(folder, rel), { throwIfNoEntry: false });
        if (!st?.isFile()) continue;
        newest = Math.max(newest, st.mtimeMs);
        if (st.size <= MAX_SCAN_BYTES) texts[rel] = fs.readFileSync(path.join(folder, rel));
    }
    if (newest) view.updatedAt = new Date(newest).toISOString();
    try {
        const p = readPackage(folder);
        const m = p.manifest;
        Object.assign(view, {
            name: m.name, role: m.role, license: m.license, engines: m.engines.supported, skills: p.skills.map((s) => s.name),
            ...(m.area ? { area: m.area } : {}), ...(p.avatar ? { avatar: p.avatar } : {}), ...(m.setup ? { setup: m.setup } : {}),
        });
    } catch (e) {
        view.errors = e instanceof PackageError && e.errors.length ? e.errors : [(e as Error).message];
    }
    view.findings = await scanPackage(folder, texts);
    const ok = Object.hasOwn(approvals, id) ? approvals[id] : undefined;
    if (ok && ok.fingerprint === fingerprint) Object.assign(view, { stage: 'approved', approvedAt: ok.at });
    else if (ok) view.changed = true;
    return view;
}

export async function listWorkshop(): Promise<{ folder: string; agents: WorkshopAgent[] }> {
    const root = need();
    return queued(async () => {
        const entries = readFile(root).agents ?? {};
        const folders = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== 'node_modules').map((e) => e.name);
        const ids = [...new Set([...Object.keys(entries), ...folders])].filter((id) => AGENT_ID.test(id)).sort().slice(0, MAX_AGENTS);
        const approvals = readJson<Approvals>(APPROVALS, {});
        const agents: WorkshopAgent[] = [];
        for (const id of ids) agents.push(await viewOf(root, id, entrySchema.catch({}).parse(entries[id] ?? {}), approvals));
        return { folder: slashes(root), agents };
    });
}

/** Stages a copy of the agent for a test bot of the user's, by the same way as a package from an address. */
export async function stageWorkshopAgent(id: string): Promise<{ staged: StagedPackage; folder: string }> {
    const root = need();
    const from = folderOf(root, id);
    if (!from) throw new PackageError(t('workshop.unknown', { agent: id }));
    const staged = await queued(async () => {
        const { git } = await snapshot(id, from);
        return stageFiles(WORKSHOP_SOURCE + id, async (to) => { await git('checkout-index', '--all', `--prefix=${slashes(to)}/`); });
    });
    let folder = '';
    for (let i = 1; !folder || fs.existsSync(folder); i++) folder = path.join(root, TEST_FOLDER, i === 1 ? id : `${id}-${i}`);
    return { staged, folder: slashes(folder) };
}

/**
 * The user's decision. `approve` names the fingerprint the app showed and is refused when the files have changed
 * since; `return` sends the agent back to the building bot with a note; `withdraw` takes an approval back.
 */
export async function decideWorkshop(id: string, decision: 'approve' | 'return' | 'withdraw', o: { fingerprint?: string; note?: string }): Promise<void> {
    const root = need();
    const agent = (await listWorkshop()).agents.find((a) => a.id === id);
    if (!agent) throw new Error(t('workshop.unknown', { agent: id }));
    const approvals = readJson<Approvals>(APPROVALS, {});
    const at = new Date().toISOString();
    if (decision === 'approve') {
        if (!agent.fingerprint || agent.fingerprint !== o.fingerprint) throw new Error(t('workshop.changed', { name: agent.name }));
        if (agent.stage !== 'review' || agent.errors.length || agent.findings.length) throw new Error(t('workshop.notReady', { name: agent.name }));
        approvals[id] = { fingerprint: agent.fingerprint, at };
        writeJson(APPROVALS, approvals);
        // for the building bot to read; it decides nothing here
        changeEntry(root, id, { approved: { at, fingerprint: agent.fingerprint }, feedback: undefined });
        return;
    }
    delete approvals[id];
    writeJson(APPROVALS, approvals);
    if (decision === 'withdraw') return changeEntry(root, id, { approved: undefined });
    const note = o.note?.trim();
    if (!note) throw new Error(t('workshop.noteMissing'));
    changeEntry(root, id, { stage: 'building', approved: undefined, feedback: { text: note, at } });
}
