// The goals of a bot's folder, goals.md (wish of the user, 2026-12-30): the level above the board of the tab "Tasks". A
// file, so bots read and write it like the tasks.md; the app only reads it. Each `## ` heading with a field "Key" is a
// goal, other headings are left alone, so a goals.md that is something else shows nothing:
//
//   # Goals 2027
//   ## AI projects
//   - Key: Projects        one word; a task names it with "🎯 Projects" (tasks-file.ts)
//   - Unit: €
//   - Target: 120,000      the year; without it from the quarters
//   - Target Q1: 20,000    the quarter alone, not added up
//   - Actual Q1: 9,200     the year follows from the quarters; "Actual:" outvotes that
//   - Counting: latest     for a level (agents, members): the year is the latest quarter, not their sum
//   - Direction: at most   less is better
//   - As of: 2027-01-31
//   - Note: free text
//
// The field names in German too: Kürzel, Einheit, Soll, Ist, Zählweise: Stand, Richtung: höchstens, Stand, Notiz, Jahr.
// A value that cannot be read is reported (GoalItem.problems), never taken for 0.

import fs from 'node:fs';
import path from 'node:path';
import type { Bot, GoalItem, GoalValue } from '../../shared/protocol.ts';

export const GOALS_FILE = 'goals.md';
const MAX_BYTES = 256 * 1024;
const MAX_GOALS = 60;

const KEY = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,23}$/u;
const FIELD = /^\s*[-*+]\s+\**([^:*]+?)\**\s*:\s*\**\s*(.*?)\s*$/;
const EMPTY = /^[-–—?]?$/;

type Field = 'key' | 'unit' | 'year' | 'counting' | 'direction' | 'asOf' | 'note';
const FIELDS: Record<string, Field> = {
    key: 'key', kürzel: 'key', kuerzel: 'key', unit: 'unit', einheit: 'unit', year: 'year', jahr: 'year',
    counting: 'counting', zählweise: 'counting', zaehlweise: 'counting', direction: 'direction', richtung: 'direction',
    'as of': 'asOf', stand: 'asOf', note: 'note', notiz: 'note',
};
const VALUE = /^(target|soll|actual|ist)(?:\s+q([1-4]))?$/;

/**
 * A number as people write it in either language: "180.000 €", "1,234.5", "12,5 %". Three digits after a single
 * separator are thousands (unless it starts with 0). Null for anything else, a range too.
 */
export function readNumber(v: string): { n: number; unit: string } | null {
    const m = v.match(/^([-−]?)(\d[\d.,'\u00a0\u202f ]*)(.*)$/);
    if (!m) return null;
    const unit = m[3].trim();
    if (/\d/.test(unit) || /^[-–—]/.test(unit)) return null;
    let s = m[2].replace(/['\s]/g, '').replace(/[.,]$/, '');
    const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    if (last >= 0) {
        const sep = s[last];
        const other = sep === '.' ? ',' : '.';
        const grouped = new RegExp(`^[1-9]\\d{0,2}(?:\\${sep}\\d{3})+$`).test(s);
        if (grouped) s = s.replaceAll(sep, '');
        else {
            const whole = s.slice(0, last);
            if (whole.includes(sep) || (whole.includes(other) && !new RegExp(`^\\d{1,3}(?:\\${other}\\d{3})+$`).test(whole))) return null;
            s = `${whole.replaceAll(other, '')}.${s.slice(last + 1)}`;
        }
    }
    const n = Number(s);
    return Number.isFinite(n) ? { n: m[1] ? -n : n, unit } : null;
}

/** `YYYY-MM-DD` from that or a dotted date; undefined for one that does not exist. */
function readDate(v: string): string | undefined {
    const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dot = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    const date = iso ? v : dot ? `${dot[3]}-${dot[2].padStart(2, '0')}-${dot[1].padStart(2, '0')}` : '';
    const d = new Date(`${date}T00:00:00Z`);
    return date && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date ? date : undefined;
}

/** The year's value from its quarters: their sum, or for a level the latest one there is. */
function ofQuarters(quarters: GoalValue[], what: 'target' | 'actual', latest: boolean): number | undefined {
    const have = quarters.map((q) => q[what]).filter((n) => n !== undefined);
    if (!have.length) return undefined;
    // rounded, so 0.1 + 0.2 stays 0.3
    return latest ? have[have.length - 1] : Math.round(have.reduce((a, b) => a + b, 0) * 1e6) / 1e6;
}

export function parseGoals(text: string): GoalItem[] {
    const out: GoalItem[] = [];
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    const titleYear = lines.find((l) => /^#\s/.test(l))?.match(/\b(20\d{2})\b/)?.[1];
    let name = '';
    let fields: [string, string][] = [];
    const finish = () => {
        const goal = name ? goalOf(name, fields, titleYear ? Number(titleYear) : undefined) : null;
        if (goal && out.length < MAX_GOALS) out.push(goal);
        fields = [];
    };
    let fence = false;
    for (const line of lines) {
        if (/^\s*```/.test(line)) fence = !fence;
        if (fence) continue;
        const h = line.match(/^(#{1,2})\s+(.*?)\s*#*\s*$/);
        if (h) {
            finish();
            name = h[1] === '##' ? h[2].replace(/\*\*|__|`/g, '').trim().slice(0, 120) : '';
            continue;
        }
        const f = name && line.match(FIELD);
        if (f) fields.push([f[1].trim(), f[2].replace(/^`|`$/g, '').trim()]);
    }
    finish();
    return out;
}

function goalOf(name: string, fields: [string, string][], titleYear?: number): GoalItem | null {
    const problems: string[] = [];
    const goal: GoalItem = { key: '', name, quarters: [{}, {}, {}, {}] };
    const year: GoalValue = {};
    let unit = '';
    let latest = false;
    if (titleYear) goal.year = titleYear;
    for (const [label, value] of fields) {
        const low = label.toLowerCase().replace(/\s+/g, ' ');
        if (EMPTY.test(value)) continue;
        const v = low.match(VALUE);
        if (v) {
            const read = readNumber(value);
            if (!read) {
                problems.push(label);
                continue;
            }
            (v[2] ? goal.quarters[Number(v[2]) - 1] : year)[v[1] === 'target' || v[1] === 'soll' ? 'target' : 'actual'] = read.n;
            unit ||= read.unit;
            continue;
        }
        const field = FIELDS[low];
        if (field === 'key') {
            if (KEY.test(value)) goal.key = value;
        } else if (field === 'unit') goal.unit = value.slice(0, 20);
        else if (field === 'year') {
            if (/^20\d{2}$/.test(value)) goal.year = Number(value);
            else problems.push(label);
        } else if (field === 'counting') {
            if (/^(latest|level|stand)$/i.test(value)) latest = true;
            else if (!/^(sum|summe)$/i.test(value)) problems.push(label);
        } else if (field === 'direction') {
            if (/^(at most|max|höchstens|hoechstens)$/i.test(value)) goal.atMost = true;
            else if (!/^(at least|min|mindestens)$/i.test(value)) problems.push(label);
        } else if (field === 'asOf') {
            const date = readDate(value);
            if (date) goal.asOf = date;
            else problems.push(label);
        } else if (field === 'note') goal.note = value.slice(0, 1000);
    }
    if (!goal.key) return null;
    if (!goal.unit && unit) goal.unit = unit.slice(0, 20);
    const target = year.target ?? ofQuarters(goal.quarters, 'target', latest);
    const actual = year.actual ?? ofQuarters(goal.quarters, 'actual', latest);
    if (target !== undefined) goal.target = target;
    if (actual !== undefined) goal.actual = actual;
    if (problems.length) goal.problems = problems.slice(0, 20).map((p) => p.slice(0, 60));
    return goal;
}

/** The file's name in the folder in any case; null without one. */
function findGoalsFile(folder: string): string | null {
    try {
        return fs.readdirSync(folder).find((n) => n.toLowerCase() === GOALS_FILE) ?? null;
    } catch {
        return null;
    }
}

/** The goals of the bot's folder with the file's name; none without the file or when it is too big. */
export function readGoals(bot: Bot): { file?: string; goals: GoalItem[] } {
    const name = findGoalsFile(bot.folder);
    if (!name) return { goals: [] };
    const abs = path.join(bot.folder, name);
    try {
        const st = fs.statSync(abs);
        if (!st.isFile() || st.size > MAX_BYTES) return { goals: [] };
        return { file: name, goals: parseGoals(fs.readFileSync(abs, 'utf8')) };
    } catch {
        // replaced or gone between the look and the read
        return { goals: [] };
    }
}

/** When the file changed last; '' without one. */
export function goalsMtime(bot: Bot): string {
    const name = findGoalsFile(bot.folder);
    return (name && fs.statSync(path.join(bot.folder, name), { throwIfNoEntry: false })?.mtime.toISOString()) || '';
}
