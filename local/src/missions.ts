// Missions: long-term goals a team of bots pursues on its own (Mission Control). This module keeps them: the list in
// the account's missions.json (synced like routines, newest wins), each mission's log in missions/<id>/events.jsonl
// (only on the mission's machine, like sessions), and the two files that connect a mission to its project:
// <folder>/.openfolk/mission.json, which the backend writes and the project reads (the guardrails, the kill switch),
// and <folder>/.openfolk/metrics.json, which the project writes and Mission Control shows. OpenFolk knows no field of
// work; everything a mission does in its field lies in its folder and its bots. The cycle is in mission-control.ts.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { nextRun, parseCron } from './cron.ts';
import { t } from './i18n.ts';
import { loadSettings } from './settings.ts';
import { accountPath, PRIVATE, readJson, setTombstone, writeJson } from './store.ts';
import {
    MISSION_AUTONOMY, MISSION_PRIORITIES, MISSION_RISK_LEVELS,
    type Mission, type MissionApprovalRule, type MissionAutonomy, type MissionEvent, type MissionInput, type MissionMcpServer, type MissionMetrics, type MissionStatus,
} from '../../shared/protocol.ts';

const FILE = 'missions.json';
/** Statuses a mission does not leave by itself; only deleting removes it. */
export const TERMINAL: ReadonlySet<MissionStatus> = new Set(['completed', 'failed', 'cancelled']);
/** Statuses in which cycles run. */
export const ACTIVE: ReadonlySet<MissionStatus> = new Set(['planning', 'running', 'waiting_approval']);
/** Size limits: everything here travels in the sync and into prompts. */
export const LIMITS = { text: 4000, short: 200, list: 30, tasks: 200, results: 50, guardrails: 60, events: 500, metricsBytes: 1_000_000 } as const;
/** The rules a mission starts with when the user names none: the backend enforces 'delegate' and 'status'. */
export const DEFAULT_RULES: MissionApprovalRule[] = [
    { kind: 'delegate', label: 'Delegating a task', upTo: 1 },
    // A free account at a provider is the team's way to data and APIs; only the assisted level asks for each one
    { kind: 'signup', label: 'Creating a free account elsewhere, without payment data', upTo: 1 },
    { kind: 'external', label: 'Anything with an effect outside the project (mail, posts, orders)', upTo: 2 },
    { kind: 'money', label: 'Spending or moving money', upTo: 3 },
    { kind: 'status', label: 'Completing, failing or cancelling the mission', upTo: 3 },
    { kind: 'team', label: 'Adding a bot to the team', upTo: 2 },
    { kind: 'tools', label: 'Adding an MCP tool server to the project', upTo: 2 },
    { kind: 'limit', label: 'Changing a guardrail or a budget', upTo: 4 },
];

export function loadMissions(): Mission[] {
    return readJson<Mission[]>(FILE, []).map(withDefaults);
}

export function saveMissions(list: Mission[]): void {
    // what the apps get for display only is never stored (withSchedule)
    writeJson(FILE, list.map((m) => {
        const c = { ...m };
        delete c.nextCycle;
        delete c.timeZone;
        return c;
    }));
}

/**
 * For the apps: a mission of this machine with the machine's time zone, in which its cadence runs (cron.ts reads the
 * local time), and the next cycle while it runs (#97). Missions of other machines stay as they are: only their own
 * machine knows its zone. Never stored.
 */
export function withSchedule(m: Mission, machine: string, now = new Date()): Mission {
    if (m.machine !== machine) return m;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let next: Date | null = null;
    if (m.cadence && ACTIVE.has(m.status) && !m.killSwitch) {
        try { next = nextRun(m.cadence, now); } catch { /* checked when saved */ }
    }
    return { ...m, timeZone, ...(next ? { nextCycle: next.toISOString() } : {}) };
}

export function findMission(id: string): Mission | undefined {
    return loadMissions().find((m) => m.id === id);
}

/** Missions from older files or another machine's newer code: every field the code reads is there. */
function withDefaults(m: Mission): Mission {
    return {
        ...m,
        successCriteria: m.successCriteria ?? [], abortCriteria: m.abortCriteria ?? [], risks: m.risks ?? [], approvalRules: m.approvalRules ?? [],
        budget: m.budget ?? {}, spent: { costUsd: m.spent?.costUsd ?? 0, turns: m.spent?.turns ?? 0, day: m.spent?.day ?? '', turnsToday: m.spent?.turnsToday ?? 0 },
        guardrails: m.guardrails ?? {}, team: m.team ?? [], milestones: m.milestones ?? [], tasks: m.tasks ?? [], approvals: m.approvals ?? [], results: m.results ?? [],
        loop: { ...m.loop, ticks: m.loop?.ticks ?? 0, errors: m.loop?.errors ?? 0, pending: m.loop?.pending ?? [] }, cadence: m.cadence ?? '', progress: m.progress ?? 0,
        killSwitch: !!m.killSwitch,
    };
}

/** Changes one mission and stores it with a new updatedAt; the mission as stored, undefined if there is none. */
export function changeMission(id: string, change: (m: Mission) => void): Mission | undefined {
    const list = loadMissions();
    const m = list.find((x) => x.id === id);
    if (!m) return undefined;
    change(m);
    m.updatedAt = new Date().toISOString();
    saveMissions(list);
    return m;
}

export function addMission(m: Mission): void {
    saveMissions([...loadMissions().filter((x) => x.id !== m.id), m]);
}

export function deleteMission(id: string): Mission | undefined {
    const list = loadMissions();
    const m = list.find((x) => x.id === id);
    if (!m) return undefined;
    saveMissions(list.filter((x) => x.id !== id));
    setTombstone(`mission:${id}`);
    fs.rmSync(accountPath('missions', id), { recursive: true, force: true });
    return m;
}

export const newId = (): string => randomUUID().slice(0, 8);

/** Today on the mission's machine, for the daily budget. */
export const today = (now = new Date()): string => now.toLocaleDateString('sv');

// ------------------------------------------------------------------ Log

function eventsFile(id: string): string {
    if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new Error(`invalid mission id ${id}`);
    return accountPath('missions', id, 'events.jsonl');
}

export function appendEvent(id: string, e: Omit<MissionEvent, 'id' | 'ts'> & { ts?: string }): MissionEvent {
    const event: MissionEvent = { id: newId(), ts: e.ts ?? new Date().toISOString(), ...e, text: e.text.slice(0, LIMITS.text) };
    const file = eventsFile(id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify(event) + '\n', { mode: PRIVATE });
    return event;
}

/** The newest events, oldest first. */
export function readEvents(id: string, limit: number = LIMITS.events): MissionEvent[] {
    let text = '';
    try {
        text = fs.readFileSync(eventsFile(id), 'utf8');
    } catch {
        return [];
    }
    const out: MissionEvent[] = [];
    for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        try { out.push(JSON.parse(line) as MissionEvent); } catch { /* a line cut by a crash */ }
    }
    return out.slice(-limit);
}

export function eventsSince(id: string, ts: string | undefined): MissionEvent[] {
    return readEvents(id).filter((e) => !ts || e.ts > ts);
}

// ------------------------------------------------------------------ Rules, budget, progress

/** Whether an action of this kind needs the user's approval at the mission's autonomy now. */
export function needsApproval(m: Pick<Mission, 'approvalRules' | 'autonomy'>, kind: string): boolean {
    return m.approvalRules.some((r) => r.kind === kind && m.autonomy <= r.upTo);
}

/** Which limit of the budget is used up; null while there is room. The daily one only holds cycles until tomorrow. */
export function budgetExceeded(m: Pick<Mission, 'budget' | 'spent'>, now = new Date()): 'costUsd' | 'turns' | 'turnsPerDay' | null {
    const b = m.budget;
    if (b.costUsd !== undefined && m.spent.costUsd >= b.costUsd) return 'costUsd';
    if (b.turns !== undefined && m.spent.turns >= b.turns) return 'turns';
    if (b.turnsPerDay !== undefined && m.spent.day === today(now) && m.spent.turnsToday >= b.turnsPerDay) return 'turnsPerDay';
    return null;
}

/** Counts a turn (a cycle or a delegated task) against the budget. */
export function countTurn(m: Mission, costUsd: number, now = new Date()): void {
    const day = today(now);
    if (m.spent.day !== day) {
        m.spent.day = day;
        m.spent.turnsToday = 0;
    }
    m.spent.turns++;
    m.spent.turnsToday++;
    if (Number.isFinite(costUsd) && costUsd > 0) m.spent.costUsd = Math.round((m.spent.costUsd + costUsd) * 10_000) / 10_000;
}

/** Progress from the milestones, unless the supervisor set a higher value itself. */
export function milestoneProgress(m: Pick<Mission, 'milestones'>): number {
    if (!m.milestones.length) return 0;
    return Math.round((m.milestones.filter((x) => x.status === 'done').length / m.milestones.length) * 100);
}

// ------------------------------------------------------------------ Input of the user

const clip = (s: unknown, max: number = LIMITS.short): string => (typeof s === 'string' ? s.trim().slice(0, max) : '');
const list = (l: unknown, max: number = LIMITS.list): string[] => (Array.isArray(l) ? l.map((x) => clip(x, 500)).filter(Boolean).slice(0, max) : []);
const amount = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);

/** A cron for scheduled cycles, '' for none; throws for an invalid one or one that runs more than every 15 minutes. */
export function checkCadence(cron: string): string {
    const c = cron.trim().replace(/\s+/g, ' ');
    if (!c) return '';
    parseCron(c);
    const minute = c.split(' ')[0];
    if (minute === '*' || /^\*\/([1-9]|1[0-4])$/.test(minute) || minute.split(',').length > 4) throw new Error(t('missions.cadenceTooOften'));
    return c;
}

/** The fields of MissionInput the user sets, cleaned; throws with a message for the user. */
/** The registration profile as the user typed it, cleaned; undefined = the app did not send it (keep the stored one). */
export function cleanProfile(input: unknown): Record<string, string> | undefined {
    if (input === undefined || input === null) return undefined;
    const out: Record<string, string> = {};
    if (typeof input !== 'object') return out;
    for (const [k, v] of Object.entries(input as Record<string, unknown>).slice(0, LIMITS.guardrails)) {
        const key = clip(k, 60);
        const value = clip(v, 500);
        if (key && value) out[key] = value;
    }
    return out;
}

export function cleanInput(input: MissionInput): Omit<MissionInput, 'team' | 'milestones' | 'folder' | 'id'> {
    const name = clip(input.name, 80);
    if (!name) throw new Error(t('missions.nameMissing'));
    const goal = clip(input.goal, LIMITS.text);
    if (!goal) throw new Error(t('missions.goalMissing'));
    const autonomy = (MISSION_AUTONOMY as readonly number[]).includes(input.autonomy) ? input.autonomy : 1;
    const guardrails: Mission['guardrails'] = {};
    for (const [k, v] of Object.entries(input.guardrails ?? {}).slice(0, LIMITS.guardrails)) {
        const key = clip(k, 60);
        if (key && (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean' || typeof v === 'string')) guardrails[key] = typeof v === 'string' ? v.slice(0, 500) : v;
    }
    const money = input.budget?.money && amount(input.budget.money.amount) !== undefined
        ? { amount: input.budget.money.amount, currency: clip(input.budget.money.currency, 8).toUpperCase() || 'EUR' } : undefined;
    const date = (d: unknown) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : undefined);
    return {
        name, goal, autonomy: autonomy as MissionAutonomy,
        description: clip(input.description, LIMITS.text), type: clip(input.type, 40),
        successCriteria: list(input.successCriteria), abortCriteria: list(input.abortCriteria),
        risks: (Array.isArray(input.risks) ? input.risks : []).slice(0, LIMITS.list).map((r) => ({
            text: clip(r?.text, 500), level: MISSION_RISK_LEVELS.includes(r?.level) ? r.level : 'medium', mitigation: clip(r?.mitigation, 500) || undefined,
        })).filter((r) => r.text),
        priority: MISSION_PRIORITIES.includes(input.priority) ? input.priority : 'normal',
        startAt: date(input.startAt), dueAt: date(input.dueAt),
        approvalRules: (Array.isArray(input.approvalRules) ? input.approvalRules : DEFAULT_RULES).slice(0, LIMITS.list).map((r) => ({
            kind: clip(r?.kind, 40).toLowerCase().replace(/[^a-z0-9_-]/g, ''), label: clip(r?.label, 200),
            upTo: ((MISSION_AUTONOMY as readonly number[]).includes(r?.upTo) ? r.upTo : 1) as MissionAutonomy,
        })).filter((r) => r.kind),
        budget: { costUsd: amount(input.budget?.costUsd), turns: amount(input.budget?.turns), turnsPerDay: amount(input.budget?.turnsPerDay), money },
        cadence: checkCadence(clip(input.cadence, 100)),
        guardrails,
    };
}

// ------------------------------------------------------------------ The project's two files

export const GUARDRAIL_FILE = '.openfolk/mission.json';
export const MCP_FILE = '.mcp.json';

/** The MCP servers of the project (`.mcp.json`), by name. */
export function mcpServers(folder: string): string[] {
    try {
        const f = JSON.parse(fs.readFileSync(path.join(folder, MCP_FILE), 'utf8')) as { mcpServers?: Record<string, unknown> } | null;
        return Object.keys(f?.mcpServers ?? {});
    } catch {
        return [];
    }
}

/**
 * Writes a server into the project's `.mcp.json` (or takes it out). The sessions of the team read that file as project
 * settings and need the project's servers approved (`enableAllProjectMcpServers` in `.claude/settings.json`), which is
 * set here once; the team's sessions start with the server after their current turn.
 */
export function writeMcpServer(folder: string, s: MissionMcpServer): void {
    const file = path.join(folder, MCP_FILE);
    let f: { mcpServers?: Record<string, unknown> } = {};
    try {
        const read = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
        if (read && typeof read === 'object') f = read as typeof f;
    } catch { /* none yet */ }
    const servers = { ...f.mcpServers };
    if (s.remove) delete servers[s.name];
    else servers[s.name] = s.url ? { type: s.type ?? 'http', url: s.url } : { command: s.command, ...(s.args?.length ? { args: s.args } : {}), ...(s.env ? { env: s.env } : {}) };
    fs.writeFileSync(file, JSON.stringify({ ...f, mcpServers: servers }, null, 2) + '\n');
    const settingsFile = path.join(folder, '.claude', 'settings.json');
    let settings: Record<string, unknown> = {};
    try {
        const read = JSON.parse(fs.readFileSync(settingsFile, 'utf8')) as unknown;
        if (read && typeof read === 'object') settings = read as Record<string, unknown>;
    } catch { /* none yet */ }
    if (settings.enableAllProjectMcpServers !== true) {
        fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
        fs.writeFileSync(settingsFile, JSON.stringify({ ...settings, enableAllProjectMcpServers: true }, null, 2) + '\n');
    }
}
export const METRICS_FILE = '.openfolk/metrics.json';

/**
 * The identity the team may use: the mission's own fields over the account's profile (Settings › Registration), so a
 * field the user adds there later reaches missions that kept their own copy. Empty when the mission does not allow it.
 */
export function missionProfile(m: Mission): Record<string, string> {
    return m.useProfile ? { ...loadSettings().registrationProfile, ...m.profile } : {};
}

/** What the project reads: everything that limits it, nothing of the log. */
export function guardrailContent(m: Mission): Record<string, unknown> {
    return {
        mission: m.id, name: m.name, status: m.status, killSwitch: m.killSwitch, autonomy: m.autonomy,
        guardrails: m.guardrails, approvalRules: m.approvalRules.map((r) => ({ kind: r.kind, needsApproval: m.autonomy <= r.upTo })),
        profile: missionProfile(m), useProfile: !!m.useProfile, profilePurpose: m.useProfile ? m.profilePurpose ?? '' : '',
        money: m.budget.money ?? null, note: 'Written by OpenFolk. Changes here are undone; the user changes these values in Mission Control.',
    };
}

export const TMP_DIR = '.openfolk/tmp';

/**
 * The mission's folder for scratch files, made on demand and kept out of git. A team bot's engine gets it as TEMP, TMP
 * and TMPDIR, so a script it writes for a one-off patch or a download lands inside the project instead of the system's
 * temp folder, which lies outside every bot folder and asks for approval on every write.
 */
export function missionTmp(m: Pick<Mission, 'folder'>): string | null {
    if (!m.folder || !fs.existsSync(m.folder)) return null;
    const dir = path.join(m.folder, TMP_DIR);
    try {
        fs.mkdirSync(dir, { recursive: true });
        const ignore = path.join(m.folder, '.openfolk', '.gitignore');
        if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, 'tmp/\n');
    } catch {
        return null;
    }
    return dir;
}

/**
 * TEMP, TMP and TMPDIR for a bot in a mission's team (none outside): its own folder's mission first, as that one's
 * writes need no approval; otherwise its first mission.
 */
export function missionTempEnv(botId: string, folder: string): Record<string, string> {
    const mine = loadMissions().filter((m) => !TERMINAL.has(m.status) && (m.supervisor === botId || m.team.some((x) => x.botId === botId)));
    const norm = (f: string) => path.resolve(f).toLowerCase();
    const m = mine.find((x) => x.folder && norm(x.folder) === norm(folder)) ?? mine[0];
    const dir = m ? missionTmp(m) : null;
    return dir ? { TEMP: dir, TMP: dir, TMPDIR: dir } : {};
}

/** Writes the guardrails into the project; false when the folder is not there (another machine, removed). */
export function writeGuardrails(m: Mission): boolean {
    if (!m.folder || !fs.existsSync(m.folder)) return false;
    const file = path.join(m.folder, GUARDRAIL_FILE);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(guardrailContent(m), null, 2) + '\n');
    fs.renameSync(tmp, file);
    return true;
}

/** Whether the file in the project still says what the backend wrote; a bot or program that changed it is caught here. */
export function guardrailsIntact(m: Mission): boolean {
    try {
        const now = JSON.parse(fs.readFileSync(path.join(m.folder, GUARDRAIL_FILE), 'utf8')) as unknown;
        return JSON.stringify(now) === JSON.stringify(guardrailContent(m));
    } catch {
        return false;
    }
}

/** The project's metrics; null without the file. Anything unexpected in it is dropped rather than shown. */
export function readMetrics(folder: string): { metrics: MissionMetrics | null; error?: string } {
    const file = path.join(folder, METRICS_FILE);
    let text: string;
    try {
        if (fs.statSync(file).size > LIMITS.metricsBytes) return { metrics: null, error: t('missions.metricsTooLarge') };
        text = fs.readFileSync(file, 'utf8');
    } catch {
        return { metrics: null };
    }
    let raw: Record<string, unknown>;
    try {
        raw = JSON.parse(text) as Record<string, unknown>;
        if (!raw || typeof raw !== 'object') throw new Error('no object');
    } catch (e) {
        return { metrics: null, error: t('missions.metricsInvalid', { error: (e as Error).message }) };
    }
    const obj = (v: unknown): Record<string, Record<string, unknown>> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, Record<string, unknown>> : {});
    const label = (v: unknown, key: string) => clip(v, 80) || key;
    const metrics: MissionMetrics = { updatedAt: clip(raw.updatedAt, 40) || undefined, kpis: {}, series: {}, tables: {} };
    for (const [k, v] of Object.entries(obj(raw.kpis)).slice(0, 40)) {
        const value = typeof v?.value === 'number' && Number.isFinite(v.value) ? v.value : clip(v?.value, 60);
        if (value === '') continue;
        metrics.kpis![k] = {
            label: label(v.label, k), value, unit: clip(v.unit, 12) || undefined,
            target: typeof v.target === 'number' && Number.isFinite(v.target) ? v.target : undefined, good: v.good === 'down' ? 'down' : v.good === 'up' ? 'up' : undefined,
        };
    }
    for (const [k, v] of Object.entries(obj(raw.series)).slice(0, 12)) {
        const points = (Array.isArray(v?.points) ? v.points : [])
            .filter((p): p is [string, number] => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'number' && Number.isFinite(p[1]))
            .slice(-2000).map((p) => [p[0].slice(0, 40), p[1]] as [string, number]);
        if (points.length) metrics.series![k] = { label: label(v.label, k), unit: clip(v.unit, 12) || undefined, points };
    }
    for (const [k, v] of Object.entries(obj(raw.tables)).slice(0, 12)) {
        const columns = list(v?.columns, 12);
        const rows = (Array.isArray(v?.rows) ? v.rows : []).filter(Array.isArray).slice(0, 200)
            .map((r: unknown[]) => r.slice(0, columns.length).map((c) => (typeof c === 'number' && Number.isFinite(c) ? c : clip(c, 200))));
        if (columns.length) metrics.tables![k] = { label: label(v.label, k), columns, rows };
    }
    return { metrics };
}

/** Another mission that is not over already works in this folder: one folder, one mission, one guardrail file. */
export function folderTaken(folder: string, except = ''): Mission | undefined {
    const norm = (f: string) => path.resolve(f).toLowerCase();
    return loadMissions().find((m) => m.id !== except && !TERMINAL.has(m.status) && m.folder && norm(m.folder) === norm(folder));
}
