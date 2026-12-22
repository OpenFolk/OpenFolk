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
import { accountPath, PRIVATE } from './store.ts';
import { OWN_LOGIN, SignInRotation, type RotationStored, type SignInChange } from './signin-rotation.ts';
import { CLAUDE_FALLBACK, MACHINE_SETTINGS_MAX, type ClaudeFallback } from '../../shared/protocol.ts';

export { OWN_LOGIN, SIGN_INS_MAX, type SignInChange } from './signin-rotation.ts';

export interface AccountKeyRules {
    fallback: boolean;
    rule: ClaudeFallback;
    budgetDayUsd: number;
    budgetMonthUsd: number;
}

interface Stored extends RotationStored {
    key?: Partial<AccountKeyRules>;
}

const rotation = new SignInRotation<Stored>('claude-signins.json');

// ---- secrets: private files in the account's folder

function readSecret(name: string): string {
    try {
        return fs.readFileSync(accountPath(name), 'utf8').trim();
    } catch {
        return '';
    }
}

function writeSecret(name: string, value: string): void {
    const file = accountPath(name);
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
    return id === OWN_LOGIN || !rotation.has(id) ? '' : readSecret(tokenFile(id));
}

// ---- the list and the switch (signin-rotation.ts)

export const rotateOn = (): boolean => rotation.rotateOn();
export const setRotate = (on: boolean): void => rotation.setRotate(on);
/** The account's sign-ins in their order: its own login first. */
export const signInList = (): { id: string; label: string }[] => rotation.list();
/** Until when a sign-in is at its limit (Unix seconds); undefined = free. */
export const limitedUntil = (id: string): number | undefined => rotation.limitedUntil(id);
/** The sign-in the sessions run on now (signin-rotation.ts). */
export const activeSignIn = (): string => rotation.active();
/** The label to show for a sign-in: its own, or the own login's name in the user's words (`own`). */
export const signInLabel = (id: string, own: string): string => rotation.label(id, own);
/**
 * The sign-in `id` reached its limit (or went on its credits while another own one is free); true when the sessions
 * move to another sign-in by it.
 */
export const signInLimit = (id: string, resetsAt: number | undefined): boolean => rotation.limit(id, resetsAt);
/** Whether another own sign-in than `id` is free now (then credits are not worth spending). */
export const otherSignInFree = (id: string): boolean => rotation.otherFree(id);
export const onSignInChange = (fn: (c: SignInChange) => void): (() => void) => rotation.onChange(fn);
/** After a restart: the timers of the limits kept. */
export const resumeSignInTimers = (): void => rotation.resumeTimers();
/** Tests: no timers left. */
export const stopSignInTimers = (): void => rotation.stopTimers();

/** A token of `claude setup-token` looks like this (an OAuth token of Anthropic's). */
export const TOKEN_PATTERN = /^sk-ant-oat\d{2}-[\w-]{20,}$/;

export function addSignIn(label: string, token: string): string {
    const t = token.trim();
    if (!TOKEN_PATTERN.test(t)) throw new Error('not a token of `claude setup-token`');
    if (rotation.entries().some((x) => readSecret(tokenFile(x.id)) === t)) throw new Error('this sign-in is there already');
    const id = rotation.add(label);
    writeSecret(tokenFile(id), t);
    return id;
}

export function removeSignIn(id: string): void {
    if (!rotation.has(id)) return;
    writeSecret(tokenFile(id), '');
    rotation.remove(id);
}

export const renameSignIn = (id: string, label: string): void => rotation.rename(id, label);

// ---- the account's own key fallback (not the machine's owner)

export function accountKeyRules(): AccountKeyRules {
    const k = rotation.load().key ?? {};
    const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
    return {
        fallback: k.fallback === true,
        rule: (CLAUDE_FALLBACK as readonly unknown[]).includes(k.rule) ? k.rule! : 'limit',
        budgetDayUsd: num(k.budgetDayUsd, MACHINE_SETTINGS_MAX.claudeKeyBudgetUsd),
        budgetMonthUsd: num(k.budgetMonthUsd, MACHINE_SETTINGS_MAX.claudeKeyBudgetMonthUsd),
    };
}

export function saveAccountKeyRules(change: Partial<AccountKeyRules>): void {
    const s = rotation.load();
    rotation.save({ ...s, key: { ...accountKeyRules(), ...Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)) } });
}
