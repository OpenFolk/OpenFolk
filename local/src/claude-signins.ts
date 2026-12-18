// The Claude sign-ins of one account on this machine (decided by the user, 2026-12-17): its own login (the CLI's,
// 'main') and, if the person has more than one plan of their own (e.g. a personal plan and a Team seat), further
// sign-ins by a token of `claude setup-token`. Every sign-in belongs to the account's person: a sign-in of another
// account is never used, not even by a setting (Anthropic: a Team seat is for its named person only). Kept in the
// account's part of the data folder, per machine, never synced; the tokens and the account's own API key in files
// only the user can read, never in a log, a frame or the snapshot.
//
// The ways on when the active sign-in reaches a limit, in this order (README, "Several Claude sign-ins"):
//   1. the next own sign-in that is free (only with `rotate` on, off by default): the turn runs again there, the chat
//      says so; back to the first free one in the list once its limit is reset, said in the chat as well;
//   2. the sign-in's usage credits (a Team seat's "extra usage"): Claude Code goes on on them by itself once no own
//      sign-in is free; with `rotate` on, a sign-in that starts on its credits counts as at its limit while another
//      own one is free, so the credits are used last;
//   3. the API key (key-fallback.ts): the machine's for its owner, the account's own for any other account.
//
// Not yet seen live: that a token of `claude setup-token` in CLAUDE_CODE_OAUTH_TOKEN wins over the stored login of the
// account's folder, and the limits a second plan reports. A second sign-in of one's own is needed to try it.

import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { accountPath, bindAccount, currentAccount, PRIVATE, readJson, writeJson } from './store.ts';
import { CLAUDE_FALLBACK, MACHINE_SETTINGS_MAX, type ClaudeFallback } from '../../shared/protocol.ts';

const FILE = 'claude-signins.json';
/** The account's own login, always first. */
export const OWN_LOGIN = 'main';
/** Further sign-ins per account. */
export const SIGN_INS_MAX = 5;
/** Without a reset time from Claude: try the sign-in again after this long. */
const NO_RESET_S = 3600;

export interface AccountKeyRules {
    fallback: boolean;
    rule: ClaudeFallback;
    budgetDayUsd: number;
    budgetMonthUsd: number;
}

interface Stored {
    rotate?: boolean;
    signIns?: { id: string; label: string; addedAt: string }[];
    /** Sign-in id → at its limit until (Unix seconds). */
    limited?: Record<string, number>;
    /** The sign-in last active: with all at their limits the sessions stay on it (its credits, then the key). */
    current?: string;
    key?: Partial<AccountKeyRules>;
}

const nowS = () => Date.now() / 1000;
const load = (): Stored => readJson<Stored>(FILE, {});
const save = (s: Stored) => writeJson(FILE, s);

// ---- secrets: private files in the account's folder

function secretPath(name: string): string {
    return accountPath(name);
}

function readSecret(name: string): string {
    try {
        return fs.readFileSync(secretPath(name), 'utf8').trim();
    } catch {
        return '';
    }
}

function writeSecret(name: string, value: string): void {
    const file = secretPath(name);
    if (!value.trim()) {
        fs.rmSync(file, { force: true });
        return;
    }
    fs.mkdirSync(accountPath(), { recursive: true });
    fs.writeFileSync(file, value.trim(), { mode: PRIVATE });
    // an existing file keeps its mode with writeFileSync: set it again
    fs.chmodSync(file, PRIVATE);
}

const tokenFile = (id: string) => `claude-signin-${id}.token`;
const KEY_FILE = 'anthropic-key';

/** The account's own Anthropic key ('' = none); the machine's owner uses the machine settings' key instead. */
export const accountAnthropicKey = (): string => readSecret(KEY_FILE);
export const saveAccountAnthropicKey = (key: string): void => writeSecret(KEY_FILE, key);

/** The token of a further sign-in; '' for the own login or an unknown id. */
export function signInToken(id: string): string {
    return id === OWN_LOGIN || !load().signIns?.some((x) => x.id === id) ? '' : readSecret(tokenFile(id));
}

// ---- the list and the switch

export function rotateOn(): boolean {
    return load().rotate === true && (load().signIns?.length ?? 0) > 0;
}

export function setRotate(on: boolean): void {
    const s = load();
    if ((s.rotate === true) === on) return;
    save({ ...s, rotate: on, ...(on ? {} : { limited: {} }) });
    changed(on ? 'rotate_on' : 'rotate_off');
}

/** The account's sign-ins in their order: its own login first. */
export function signInList(): { id: string; label: string }[] {
    return [{ id: OWN_LOGIN, label: '' }, ...(load().signIns ?? []).map(({ id, label }) => ({ id, label }))];
}

/** A token of `claude setup-token` looks like this (an OAuth token of Anthropic's). */
export const TOKEN_PATTERN = /^sk-ant-oat\d{2}-[\w-]{20,}$/;

export function addSignIn(label: string, token: string): string {
    const t = token.trim();
    if (!TOKEN_PATTERN.test(t)) throw new Error('not a token of `claude setup-token`');
    const s = load();
    const list = s.signIns ?? [];
    if (list.length >= SIGN_INS_MAX) throw new Error(`at most ${SIGN_INS_MAX} further sign-ins`);
    if (list.some((x) => readSecret(tokenFile(x.id)) === t)) throw new Error('this sign-in is there already');
    const id = randomUUID().slice(0, 8);
    writeSecret(tokenFile(id), t);
    save({ ...s, signIns: [...list, { id, label: label.trim().slice(0, 80) || `#${list.length + 2}`, addedAt: new Date().toISOString() }] });
    return id;
}

export function removeSignIn(id: string): void {
    const s = load();
    if (!s.signIns?.some((x) => x.id === id)) return;
    const wasActive = activeSignIn() === id;
    writeSecret(tokenFile(id), '');
    const { [id]: _gone, ...limited } = s.limited ?? {};
    const signIns = s.signIns.filter((x) => x.id !== id);
    save({ ...s, signIns, limited, ...(signIns.length ? {} : { rotate: false }) });
    if (wasActive) changed('removed');
}

export function renameSignIn(id: string, label: string): void {
    const s = load();
    if (!s.signIns?.some((x) => x.id === id)) return;
    save({ ...s, signIns: s.signIns.map((x) => (x.id === id ? { ...x, label: label.trim().slice(0, 80) || x.label } : x)) });
}

/** Until when a sign-in is at its limit (Unix seconds); undefined = free. */
export function limitedUntil(id: string): number | undefined {
    const at = load().limited?.[id];
    return at && at > nowS() ? at : undefined;
}

/**
 * The sign-in the sessions run on now: the own login unless `rotate` is on; then the first in the list that is free,
 * or, all at their limits, the one last active: it goes on on its credits or the key, a switch would win nothing.
 */
export function activeSignIn(): string {
    if (!rotateOn()) return OWN_LOGIN;
    const list = signInList();
    const free = list.find((x) => !limitedUntil(x.id));
    if (free) return free.id;
    const current = load().current;
    return list.some((x) => x.id === current) ? current! : OWN_LOGIN;
}

/** The label to show for a sign-in: its own, or the own login's name in the user's words (`own`). */
export function signInLabel(id: string, own: string): string {
    return id === OWN_LOGIN ? own : (signInList().find((x) => x.id === id)?.label ?? id);
}

/**
 * The sign-in `id` reached its limit (or went on its credits while another own one is free). With `rotate` on it
 * counts as at its limit until `resetsAt`; true when the sessions move to another sign-in by it.
 */
export function signInLimit(id: string, resetsAt: number | undefined): boolean {
    if (!rotateOn()) return false;
    const before = activeSignIn();
    const s = load();
    const until = resetsAt && resetsAt > nowS() ? resetsAt : nowS() + NO_RESET_S;
    if ((s.limited?.[id] ?? 0) >= until) return false;
    save({ ...s, limited: { ...s.limited, [id]: until }, current: before });
    schedule();
    const after = activeSignIn();
    if (after === before) return false;
    changed('limit', before, after);
    return true;
}

/** Whether another own sign-in than `id` is free now (then credits are not worth spending). */
export function otherSignInFree(id: string): boolean {
    return rotateOn() && signInList().some((x) => x.id !== id && !limitedUntil(x.id));
}

// ---- news for the bot managers, per account

export type SignInChange = { account: string; reason: 'limit' | 'reset' | 'rotate_on' | 'rotate_off' | 'removed'; from?: string; to: string };
const listeners = new Set<(c: SignInChange) => void>();

export function onSignInChange(fn: (c: SignInChange) => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

function changed(reason: SignInChange['reason'], from?: string, to = activeSignIn()): void {
    const c: SignInChange = { account: currentAccount(), reason, ...(from ? { from } : {}), to };
    for (const fn of listeners) fn(c);
}

/** The reset of a sign-in's limit, per account: back to the first free sign-in in the list. */
const timers = new Map<string, NodeJS.Timeout>();

function schedule(): void {
    const account = currentAccount();
    const old = timers.get(account);
    if (old) clearTimeout(old);
    const next = Object.values(load().limited ?? {}).filter((at) => at > nowS()).sort((a, b) => a - b)[0];
    if (!next) return;
    const before = activeSignIn();
    const t = setTimeout(bindAccount(() => {
        timers.delete(account);
        const after = activeSignIn();
        if (after !== before) changed('reset', before, after);
        schedule();
    }), Math.max(0, (next - nowS()) * 1000) + 1000);
    t.unref();
    timers.set(account, t);
}

/** After a restart: the timers of the limits kept. */
export function resumeSignInTimers(): void {
    if (rotateOn()) schedule();
}

/** Tests: no timers left. */
export function stopSignInTimers(): void {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
}

// ---- the account's own key fallback (not the machine's owner)

export function accountKeyRules(): AccountKeyRules {
    const k = load().key ?? {};
    const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
    return {
        fallback: k.fallback === true,
        rule: (CLAUDE_FALLBACK as readonly unknown[]).includes(k.rule) ? k.rule! : 'limit',
        budgetDayUsd: num(k.budgetDayUsd, MACHINE_SETTINGS_MAX.claudeKeyBudgetUsd),
        budgetMonthUsd: num(k.budgetMonthUsd, MACHINE_SETTINGS_MAX.claudeKeyBudgetMonthUsd),
    };
}

export function saveAccountKeyRules(change: Partial<AccountKeyRules>): void {
    const s = load();
    save({ ...s, key: { ...accountKeyRules(), ...Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)) } });
}
