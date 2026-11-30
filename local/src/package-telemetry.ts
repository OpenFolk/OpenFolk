// The anonymous measurement of agent packages (plan 2026-11-29-agenten-paket-stufe1 §8): only with the user's
// consent, off by default. Three kinds of events: a package was installed, its bot was used in week n after the
// installation (weeks 1–8), and how many people joined the account in that week (in classes). Per installation one
// random id, used for nothing else. Stage 1 only keeps the events on this machine for the user to see; SEND stays
// false until the catalog service exists. Without consent nothing is recorded, not even here, and withdrawing it
// deletes the ids and the events.

import crypto from 'node:crypto';
import { readJson, writeJson } from './store.ts';

const FILE = 'package-telemetry.json';
/** Nothing leaves the machine in stage 1. */
export const SEND = false;
export const WEEKS = 8;
const WEEK_MS = 7 * 24 * 3600_000;
const MAX_EVENTS = 500;

export type PackageEvent =
    | { kind: 'install'; installation: string; package: string; version: string; engine: string; openfolk: string; platform: string; day: string }
    | { kind: 'active'; installation: string; package: string; week: number; active: boolean }
    | { kind: 'invite'; installation: string; package: string; week: number; people: '0' | '1' | '2-5' | '>5' };

interface Installation {
    installation: string;
    package: string;
    installedAt: string;
    /** Weeks after the installation with at least one turn of the bot */
    activeWeeks: number[];
    /** Weeks reported already */
    reported: number[];
    /** People on the relay when last reported: the next week counts who came since. */
    people: number;
}

interface Stored {
    consent: boolean;
    consentAt?: string;
    installs: Record<string, Installation>;
    events: PackageEvent[];
}

const load = (): Stored => readJson<Stored>(FILE, { consent: false, installs: {}, events: [] });
const save = (s: Stored) => writeJson(FILE, { ...s, events: s.events.slice(-MAX_EVENTS) });
const weekOf = (since: string, now: number) => Math.floor((now - new Date(since).getTime()) / WEEK_MS) + 1;

export function consent(): boolean {
    return load().consent;
}

/** On: from now on events are kept. Off: every id and event is deleted. */
export function setConsent(on: boolean, now = new Date()): void {
    save(on ? { ...load(), consent: true, consentAt: now.toISOString() } : { consent: false, installs: {}, events: [] });
}

/** What would be sent, for the settings: the events kept, newest last. */
export function pendingEvents(): PackageEvent[] {
    return load().events;
}

export function recordInstall(e: { botId: string; packageId: string; version: string; engine: string; openfolk: string; people: number }, now = new Date()): void {
    const s = load();
    if (!s.consent) return;
    const installation = crypto.randomBytes(12).toString('hex');
    s.installs[e.botId] = { installation, package: e.packageId, installedAt: now.toISOString(), activeWeeks: [], reported: [], people: e.people };
    s.events.push({ kind: 'install', installation, package: e.packageId, version: e.version, engine: e.engine, openfolk: e.openfolk, platform: process.platform, day: now.toISOString().slice(0, 10) });
    save(s);
}

/** A turn of a bot: marks its week as active (written once per week, not per turn). */
export function noteTurn(botId: string, now = Date.now()): void {
    const s = load();
    const i = s.installs[botId];
    if (!s.consent || !i) return;
    const week = weekOf(i.installedAt, now);
    if (week > WEEKS || i.activeWeeks.includes(week)) return;
    i.activeWeeks.push(week);
    save(s);
}

const peopleClass = (n: number): '0' | '1' | '2-5' | '>5' => (n <= 0 ? '0' : n === 1 ? '1' : n <= 5 ? '2-5' : '>5');

/**
 * The weekly events of every installation whose week is over and not reported yet (run daily, so a week is reported
 * the day after it ends); `people`: the people on the relay now, the growth since the last report goes to the week
 * reported last. Installations past week 8 are forgotten.
 */
export function weekly(people: number, now = Date.now()): number {
    const s = load();
    if (!s.consent) return 0;
    let added = 0;
    for (const [botId, i] of Object.entries(s.installs)) {
        const done = Math.min(weekOf(i.installedAt, now) - 1, WEEKS);
        for (let week = 1; week <= done; week++) {
            if (i.reported.includes(week)) continue;
            const joined = week === done ? Math.max(0, people - i.people) : 0;
            s.events.push({ kind: 'active', installation: i.installation, package: i.package, week, active: i.activeWeeks.includes(week) });
            s.events.push({ kind: 'invite', installation: i.installation, package: i.package, week, people: peopleClass(joined) });
            i.reported.push(week);
            added += 2;
        }
        i.people = Math.max(i.people, people);
        if (i.reported.length >= WEEKS) delete s.installs[botId];
    }
    save(s);
    return added;
}

/** A bot deleted: its installation id goes too. */
export function forgetBot(botId: string): void {
    const s = load();
    if (!s.installs[botId]) return;
    delete s.installs[botId];
    save(s);
}
