// Claude on "subscription and key": the sessions run on the subscription until it reports its limit (or, as set,
// Anthropic's warning before it), then on the API key until the limit window resets, and only up to the daily budget
// and the monthly one (e.g. a Team plan's monthly API credit). Per account (decided by the user, 2026-12-17): the
// machine's owner uses the machine settings (claudeAuth 'both', the machine's key); every other account its own key
// and rules (claude-signins.ts), never the machine's. It is the last of the ways on (claude-signins.ts): further own
// sign-ins and usage credits come first.
//
// While the sessions run on the key, the subscription reports nothing; so the way back is a timer at the reset time
// the subscription named, an hour without one. What the key cost is kept in the data folder (the owner's in the
// machine's part, as before; another account's in its own), so a restart does not reset the budget.

import { accountAnthropicKey, accountKeyRules } from './claude-signins.ts';
import { anthropicKey, machineSettings } from './machine-settings.ts';
import { bindAccount, currentAccount, ownerAccount, readJson, readMachineJson, writeJson, writeMachineJson } from './store.ts';
import type { ClaudeFallback, KeyFallbackState, Usage } from '../../shared/protocol.ts';

const SPENT_FILE = 'claude-key-spent.json';
/** Back to the subscription after this long when its limit named no reset time (seconds). */
const NO_RESET_S = 3600;

/** Per account: Unix seconds until which the sessions run on the key; missing = on the subscription. */
const until = new Map<string, number>();
const timers = new Map<string, NodeJS.Timeout>();
const listeners = new Set<(account: string) => void>();

const now = () => Date.now() / 1000;
/** The local day, so the budget starts anew at midnight where the machine is. */
const today = () => new Date().toLocaleDateString('sv-SE');
/** The local calendar month (YYYY-MM), for the monthly budget. */
const thisMonth = () => today().slice(0, 7);

type Spent = { day?: string; usd?: number; month?: string; monthUsd?: number };

interface Rules {
    on: boolean;
    rule: ClaudeFallback;
    day: number;
    month: number;
    key: string;
}

const isOwner = () => currentAccount() === ownerAccount();

/** The rules of the current account: the machine settings for the owner, its own for every other account. */
function rules(): Rules {
    if (isOwner()) {
        const s = machineSettings();
        return { on: s.claudeAuth === 'both', rule: s.claudeFallback, day: s.claudeKeyBudgetUsd, month: s.claudeKeyBudgetMonthUsd, key: anthropicKey() };
    }
    const k = accountKeyRules();
    return { on: k.fallback, rule: k.rule, day: k.budgetDayUsd, month: k.budgetMonthUsd, key: accountAnthropicKey() };
}

/** Whether the current account has a key fallback set up at all (the setup shows its state then). */
export function keyFallbackOn(): boolean {
    return rules().on;
}

const readSpent = (): Spent => (isOwner() ? readMachineJson<Spent>(SPENT_FILE, {}) : readJson<Spent>(SPENT_FILE, {}));
const writeSpent = (s: Spent) => (isOwner() ? writeMachineJson(SPENT_FILE, s) : writeJson(SPENT_FILE, s));

/** Called with the account whose sessions change sides (to the key, back, budget reached): reload them, tell the browsers. */
export function onKeyFallbackChange(fn: (account: string) => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

function changed(): void {
    const account = currentAccount();
    for (const fn of listeners) fn(account);
}

export function spentToday(): number {
    const s = readSpent();
    return s.day === today() && typeof s.usd === 'number' ? s.usd : 0;
}

/** What the key cost this calendar month; a file from before the monthly budget counts its day. */
export function spentThisMonth(): number {
    const s = readSpent();
    if (s.month === thisMonth() && typeof s.monthUsd === 'number') return s.monthUsd;
    return s.month === undefined && s.day?.startsWith(thisMonth()) && typeof s.usd === 'number' ? s.usd : 0;
}

function budgetReached(r = rules()): boolean {
    return (r.day > 0 && spentToday() >= r.day) || (r.month > 0 && spentThisMonth() >= r.month);
}

/** Whether Claude runs on the key right now instead of the subscription (the current account). */
export function claudeOnKey(): boolean {
    const r = rules();
    const end = until.get(currentAccount()) ?? 0;
    if (!r.on || !end) return false;
    if (now() >= end) {
        until.delete(currentAccount());
        return false;
    }
    return !budgetReached(r) && Boolean(r.key);
}

/** The key the current account's sessions run on while on the key: the machine's for its owner, else its own. */
export function fallbackKey(): string {
    return rules().key;
}

/**
 * The subscription's rate limit from a session of the current account: with the fallback on a full window, or the
 * warning if the rules say so, moves the sessions to the key until `resetsAt`.
 */
export function subscriptionLimit(status: Usage['status'], resetsAt?: number): void {
    const r = rules();
    if (!r.on) return;
    if (status !== 'rejected' && !(status === 'allowed_warning' && r.rule === 'warning')) return;
    const account = currentAccount();
    const before = claudeOnKey();
    const end = resetsAt && resetsAt > now() ? resetsAt : now() + NO_RESET_S;
    if (before && end <= (until.get(account) ?? 0)) return;
    until.set(account, end);
    const old = timers.get(account);
    if (old) clearTimeout(old);
    const timer = setTimeout(bindAccount(() => {
        timers.delete(account);
        const at = until.get(account);
        if (at && now() >= at) {
            until.delete(account);
            changed();
        }
    }), Math.max(0, (end - now()) * 1000) + 1000);
    timer.unref();
    timers.set(account, timer);
    if (!before && claudeOnKey()) changed();
}

/** Cost of a turn that ran on the key while the fallback is on; reaching the budget sends the sessions back. */
export function keyTurnCost(usd: number): void {
    const r = rules();
    if (!(usd > 0) || !r.on) return;
    const was = budgetReached(r);
    const spent: Spent = { day: today(), usd: spentToday() + usd, month: thisMonth(), monthUsd: spentThisMonth() + usd };
    writeSpent(spent);
    if (!was && budgetReached(r) && until.get(currentAccount())) changed();
}

export function keyFallbackState(): KeyFallbackState {
    const active = claudeOnKey();
    const end = until.get(currentAccount());
    return { active, ...(active && end ? { until: Math.round(end) } : {}), spentUsd: Math.round(spentToday() * 100) / 100,
        spentMonthUsd: Math.round(spentThisMonth() * 100) / 100, budgetReached: budgetReached() };
}

/** Back to the start for the current account: a changed mode in the settings, tests. */
export function resetKeyFallback(): void {
    const account = currentAccount();
    until.delete(account);
    const t = timers.get(account);
    if (t) clearTimeout(t);
    timers.delete(account);
}
