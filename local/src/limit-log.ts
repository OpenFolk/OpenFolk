// What the plans' windows did, kept so a month can be read back (2026-12-17, ahead of a move from one Claude plan to
// another): how full each 5-hour window got at its highest, and when a limit really stopped the bots, which window.
// get_usage reports both, e.g. how often a smaller plan's 5-hour limit would have struck. Per account
// (limit-log.json in the account's data), since every account signs in with a plan of its own (engine-home.ts).

import { readJson, writeJson } from './store.ts';
import { OWN_LOGIN } from './claude-signins.ts';
import type { UsageWindow } from '../../shared/protocol.ts';

const FILE = 'limit-log.json';
/** Windows and hits kept: about two months of 5-hour windows around the clock. */
const KEEP = 400;
/** Reports whose reset times lie closer than this belong to the same window. */
const SAME_WINDOW_S = 30 * 60;

export type LimitWindow = 'five_hour' | 'seven_day' | 'other';

interface Stored {
    /** Per engine (or Claude sign-in, limitLogKey): the highest fill of each 5-hour window, by its reset (Unix seconds). */
    peaks?: Record<string, Record<string, number>>;
    /** Limits that stopped the bots: engine (or sign-in), window, when (Unix seconds). */
    hits?: { engine: string; window: LimitWindow; at: number }[];
}

/** A report of a 5-hour window: its highest fill so far is kept. */
export function noteFiveHour(engine: string, w: UsageWindow | undefined): void {
    if (!w?.resetsAt || typeof w.utilization !== 'number') return;
    const s = readJson<Stored>(FILE, {});
    const peaks = { ...s.peaks?.[engine] };
    // the same window comes with a reset time a few seconds apart; windows themselves lie hours apart
    const key = Object.keys(peaks).find((k) => Math.abs(Number(k) - w.resetsAt!) < SAME_WINDOW_S) ?? String(Math.round(w.resetsAt));
    if ((peaks[key] ?? -1) >= w.utilization) return;
    peaks[key] = w.utilization;
    const kept = Object.fromEntries(Object.entries(peaks).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, KEEP));
    writeJson(FILE, { ...s, peaks: { ...s.peaks, [engine]: kept } });
}

/** A limit stopped the bots (news only: limits.ts limitReached). */
export function noteLimitHit(engine: string, window: LimitWindow, at = Math.floor(Date.now() / 1000)): void {
    const s = readJson<Stored>(FILE, {});
    writeJson(FILE, { ...s, hits: [...(s.hits ?? []), { engine, window, at }].slice(-KEEP) });
}

/** The key of a Claude sign-in in the log: 'claude' for the account's own login, apart for every further one. */
export function limitLogKey(signIn: string): string {
    return signIn === OWN_LOGIN ? 'claude' : `claude:${signIn}`;
}

/** The keys with entries: the engines, and Claude's further sign-ins apart. */
export function limitLogKeys(): string[] {
    const s = readJson<Stored>(FILE, {});
    return [...new Set([...Object.keys(s.peaks ?? {}), ...(s.hits ?? []).map((h) => h.engine)])].sort();
}

/** The window a Claude rate limit report names, for the log. */
export function windowOf(type: string | undefined): LimitWindow {
    return type === 'five_hour' ? 'five_hour' : type?.startsWith('seven_day') ? 'seven_day' : 'other';
}

/** Months as YYYY-MM in UTC, as usage.ts counts them. */
const monthOfS = (s: number) => new Date(s * 1000).toISOString().slice(0, 7);

export interface LimitMonth {
    /** 5-hour windows that ended in the month, with their highest fill (0..1+), the highest first. */
    windows: { endsAt: number; peak: number }[];
    hits: { window: LimitWindow; at: number }[];
}

export function limitLogOf(engine: string, month: string): LimitMonth {
    const s = readJson<Stored>(FILE, {});
    const windows = Object.entries(s.peaks?.[engine] ?? {})
        .map(([k, peak]) => ({ endsAt: Number(k), peak }))
        .filter((w) => monthOfS(w.endsAt) === month)
        .sort((a, b) => b.peak - a.peak);
    const hits = (s.hits ?? []).filter((h) => h.engine === engine && monthOfS(h.at) === month).map(({ window, at }) => ({ window, at }));
    return { windows, hits };
}

/**
 * The month as a few lines for get_usage: how many 5-hour windows, how full the fullest got (the bands tell how often
 * a smaller plan's 5-hour limit would have struck, e.g. 62.5 % for 6.25× of a 10× plan), how often a limit stopped the
 * bots and which.
 */
export function limitLogText(engine: string, month: string, name: string): string[] {
    const m = limitLogOf(engine, month);
    if (!m.windows.length && !m.hits.length) return [];
    const pct = (x: number) => `${Math.round(x * 100)} %`;
    const at = (s: number) => new Date(s * 1000).toISOString().slice(0, 16) + 'Z';
    const out = [`${name} 5-hour windows ${month} (since this was logged): ${m.windows.length}`];
    if (m.windows.length) {
        const band = (lo: number) => m.windows.filter((w) => w.peak >= lo).length;
        out.push(`  highest fill: ${m.windows.slice(0, 5).map((w) => `${pct(w.peak)} (ending ${at(w.endsAt)})`).join(', ')}`);
        out.push(`  windows at or above 25 %: ${band(0.25)}, 50 %: ${band(0.5)}, 62.5 %: ${band(0.625)}, 75 %: ${band(0.75)}, 100 %: ${band(1)}`);
    }
    const five = m.hits.filter((h) => h.window === 'five_hour').length;
    const week = m.hits.filter((h) => h.window === 'seven_day').length;
    const other = m.hits.length - five - week;
    out.push(`  limits that stopped the bots: ${m.hits.length} (5-hour ${five}, weekly ${week}${other ? `, other ${other}` : ''})`);
    return out;
}
