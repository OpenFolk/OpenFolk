// Usage credits of a Claude sign-in (Anthropic's "extra usage" of Team and Enterprise seats, 2026-12-17): once the
// seat's own limit is reached, Claude Code goes on on the credits by itself, in the same session, if the organisation
// allows it. Claude reports that with every rate_limit_event (isUsingOverage, overageStatus, overageDisabledReason);
// here those fields become Usage.overage, a turn on the credits adds its cost to the account's monthly sum, and a limit
// that stops the bots says why when the credits are the reason (used up, not allowed for the seat).
//
// Kept per account (overage-spent.json in the account's data), since every account signs in with a seat of its own
// (engine-home.ts). Not yet seen live: the fields come from the SDK's types, a Team account will show what it sends.

import { readJson, writeJson } from './store.ts';
import type { UsageOverage } from '../../shared/protocol.ts';

const FILE = 'overage-spent.json';

/** The fields of the SDK's rate limit info this reads (SDKRateLimitInfo). */
export interface OverageFields {
    overageStatus?: 'allowed' | 'allowed_warning' | 'rejected';
    overageResetsAt?: number;
    overageDisabledReason?: string;
    isUsingOverage?: boolean;
    overageInUse?: boolean;
    overageEnabled?: boolean;
}

/**
 * Reasons that mean "this sign-in could use credits, but cannot now": worth telling the user. The others
 * (overage_not_provisioned, no_limits_configured, org_level_disabled …) are the normal state of a plan without
 * credits, e.g. a personal Max or Ultra plan, and say nothing new.
 */
const EMPTY = new Set(['out_of_credits']);
const OFF = new Set(['seat_tier_level_disabled', 'member_level_disabled', 'seat_tier_zero_credit_limit', 'group_zero_credit_limit', 'member_zero_credit_limit', 'org_level_disabled_until']);

const thisMonth = () => new Date().toLocaleDateString('sv-SE').slice(0, 7);

/** What the turns on the credits cost this calendar month (US dollars). */
export function overageSpentThisMonth(): number {
    const s = readJson<{ month?: string; usd?: number }>(FILE, {});
    return s.month === thisMonth() && typeof s.usd === 'number' ? s.usd : 0;
}

/** A turn that ran on the credits: its cost at API prices goes into the month's sum. */
export function noteOverageCost(usd: number): void {
    if (!(usd > 0)) return;
    writeJson(FILE, { month: thisMonth(), usd: Math.round((overageSpentThisMonth() + usd) * 1e6) / 1e6 });
}

/**
 * Usage.overage from a rate limit report; `old` stays when the report says nothing about credits. Null fields are
 * left out, the month's sum is added.
 */
export function overageOf(info: OverageFields, old?: UsageOverage): UsageOverage | undefined {
    const said = info.isUsingOverage !== undefined || info.overageInUse !== undefined || info.overageStatus !== undefined || info.overageDisabledReason !== undefined;
    if (!said) return old && { ...old, spentMonthUsd: round(overageSpentThisMonth()) };
    const spent = overageSpentThisMonth();
    return {
        active: info.isUsingOverage === true || info.overageInUse === true,
        ...(info.overageStatus ? { status: info.overageStatus } : {}),
        ...(info.overageDisabledReason ? { disabledReason: info.overageDisabledReason } : {}),
        ...(reasonOf(info.overageDisabledReason) ? { reason: reasonOf(info.overageDisabledReason) } : {}),
        ...(info.overageResetsAt ? { resetsAt: info.overageResetsAt } : {}),
        ...(spent > 0 ? { spentMonthUsd: round(spent) } : {}),
    };
}

const round = (usd: number) => Math.round(usd * 100) / 100;

/**
 * Why the credits did not carry the bots past the limit, when that is worth saying: 'empty' (used up), 'off' (not
 * allowed for this seat or member); undefined for a plan without credits.
 */
export function overageReason(o: UsageOverage | undefined): 'empty' | 'off' | undefined {
    return reasonOf(o?.disabledReason);
}

function reasonOf(r: string | undefined): 'empty' | 'off' | undefined {
    return !r ? undefined : EMPTY.has(r) ? 'empty' : OFF.has(r) ? 'off' : undefined;
}
