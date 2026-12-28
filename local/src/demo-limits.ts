// Guards for the demo accounts of the app stores' reviewers (DEMO_ACCOUNTS on the relay). They run Claude on the
// machine owner's API key (engine-home.ts), so they must not empty its budget: every chat of a demo account runs on
// Haiku whatever the bot is set to, and a demo account gets at most DEMO_DAILY_MESSAGES turns a day (UTC): every turn
// counts, the user's messages as well as routines and jobs of other bots. Past that the chat says so instead of
// starting a turn (agent.ts, runHere).

import { allPeople } from './people.ts';
import { currentAccount, DEFAULT_ACCOUNT, readJson, writeJson } from './store.ts';

/** The model every chat of a demo account runs on. */
export const DEMO_MODEL = 'haiku';
/** Turns a demo account may start a day when DEMO_DAILY_MESSAGES is not set. */
export const DEMO_DAILY_DEFAULT = 50;

const FILE = 'demo-usage.json';

/** Whether the account (by default the current one) is a demo account of the stores' reviewers. */
export function isDemoAccount(account = currentAccount()): boolean {
    return allPeople().some((p) => p.id === account && p.demo === true);
}

/**
 * Whether this backend talks to the account's devices without the end-to-end key: a demo account on the demo relay's own
 * backend (DEMO_BOT). A reviewer signs in with name and password, has no key and cannot be asked for one, and the key
 * must not go through the relay: it is the whole backend's. The relay alone cannot bring this about by calling an
 * account a demo: without DEMO_BOT in this machine's own .env, and for the main account, the encryption always holds.
 */
export function withoutKey(account = currentAccount()): boolean {
    return account !== DEFAULT_ACCOUNT && (process.env.DEMO_BOT ?? '').trim() !== '' && isDemoAccount(account);
}

/** Turns a demo account may start a day; 0 = no limit. A value that is no whole number keeps the default. */
export function demoDailyLimit(value = process.env.DEMO_DAILY_MESSAGES): number {
    const n = Number((value ?? '').trim() || NaN);
    return Number.isInteger(n) && n >= 0 ? n : DEMO_DAILY_DEFAULT;
}

/**
 * Counts a turn of the current account: true when it may start. Accounts that are no demo always may; a demo account
 * may until its limit for the day (UTC) is used up, and turns past it do not count.
 */
export function demoMessageAllowed(now = new Date()): boolean {
    if (!isDemoAccount()) return true;
    const limit = demoDailyLimit();
    if (limit === 0) return true;
    const day = now.toISOString().slice(0, 10);
    const used = readJson<{ day?: string; count?: number }>(FILE, {});
    const count = used.day === day && typeof used.count === 'number' ? used.count : 0;
    if (count >= limit) return false;
    writeJson(FILE, { day, count: count + 1 });
    return true;
}
