// Several ChatGPT sign-ins of one account for Codex (wish of the user, 2026-12-21), the counterpart of
// claude-signins.ts: its own login (the Codex folder of the account, ~/.codex for the machine's owner) and further
// plans of the same person, e.g. a personal Plus and a Team seat. The list and the switch at a limit are
// signin-rotation.ts; `rotate` is off by default.
//
// Codex keeps its login in CODEX_HOME/auth.json and has no token a client may hand it (the app-server's
// chatgptAuthTokens login is marked "OpenAI internal, do not use"). So every further sign-in gets a folder of its own
// in the account's data (engines/codex-<id>), signed in there by Codex's own device-code flow; OpenFolk never reads
// auth.json. What a session needs from the own folder comes along: `sessions` (threads are resumed by id and found
// there, tried with Codex 0.179 on 2026-12-21), `skills` and `rules` as links, config.toml and AGENTS.md copied before
// every start, so the default model and the user's instructions hold on every sign-in.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { engineHome } from './engine-home.ts';
import { removeTree } from './remove-tree.ts';
import { accountPath } from './store.ts';
import { OWN_LOGIN, SignInRotation, type RotationStored, type SignInChange, type SignInEntry } from './signin-rotation.ts';

export { OWN_LOGIN, type SignInChange } from './signin-rotation.ts';

/** A further sign-in remembers whose it is, as Codex reported it after the sign-in (never auth.json). */
interface CodexEntry extends SignInEntry {
    /** E-mail and workspace of the ChatGPT account, for the list and to refuse the same one twice. */
    who?: string;
    plan?: string;
}

const rotation = new SignInRotation<RotationStored & { signIns?: CodexEntry[] }>('codex-signins.json');

/** Folders that stay one for all sign-ins (links into the own folder) and files copied before every start. */
const SHARED_DIRS = ['sessions', 'skills', 'rules'];
const SHARED_FILES = ['config.toml', 'AGENTS.md'];

/** The account's own Codex folder: the machine's for its owner, else the account's (engine-home.ts). */
export function ownCodexHome(): string {
    return engineHome('codex') ?? (process.env.CODEX_HOME || path.join(os.homedir(), '.codex'));
}

/** The folder of a further sign-in. */
export function signInHome(id: string): string {
    return accountPath('engines', `codex-${id.replace(/[^\w-]/g, '')}`);
}

/** Whether a folder holds a Codex login (the file is there; its content is never read). */
export function hasLogin(home: string): boolean {
    return fs.existsSync(path.join(home, 'auth.json'));
}

/**
 * Makes a further sign-in's folder ready for a start: the shared folders as links (a junction on Windows, which needs
 * no rights), the shared files as copies of the own folder's. Returns the folder.
 */
export function prepareHome(home: string, own = ownCodexHome()): string {
    fs.mkdirSync(home, { recursive: true });
    for (const name of SHARED_DIRS) {
        const link = path.join(home, name);
        const target = path.join(own, name);
        fs.mkdirSync(target, { recursive: true });
        let st: fs.Stats | null = null;
        try {
            st = fs.lstatSync(link);
        } catch {
            // not there yet
        }
        if (st?.isSymbolicLink()) {
            if (path.resolve(fs.readlinkSync(link)) === path.resolve(target)) continue;
            removeTree(link);
        } else if (st) {
            // a real folder Codex made before the link: its content is the sign-in's own, kept aside rather than lost
            fs.renameSync(link, `${link}.own-${Date.now()}`);
        }
        fs.symlinkSync(target, link, 'junction');
    }
    for (const name of SHARED_FILES) {
        const from = path.join(own, name);
        const to = path.join(home, name);
        if (fs.existsSync(from)) fs.copyFileSync(from, to);
        else fs.rmSync(to, { force: true });
    }
    return home;
}

/** The folder the sessions start in now: null = the own folder (the own login, or rotate off). */
export function activeCodexHome(): string | null {
    const id = rotation.active();
    return id === OWN_LOGIN ? null : prepareHome(signInHome(id));
}

// ---- the list and the switch (signin-rotation.ts)

export const codexRotateOn = (): boolean => rotation.rotateOn();
export const setCodexRotate = (on: boolean): void => rotation.setRotate(on);
export const codexSignInList = (): { id: string; label: string }[] => rotation.list();
export const codexLimitedUntil = (id: string): number | undefined => rotation.limitedUntil(id);
export const activeCodexSignIn = (): string => rotation.active();
export const codexSignInLabel = (id: string, own: string): string => rotation.label(id, own);
export const codexSignInLimit = (id: string, resetsAt: number | undefined): boolean => rotation.limit(id, resetsAt);
export const onCodexSignInChange = (fn: (c: SignInChange) => void): (() => void) => rotation.onChange(fn);
export const resumeCodexSignInTimers = (): void => rotation.resumeTimers();
export const stopCodexSignInTimers = (): void => rotation.stopTimers();
export const renameCodexSignIn = (id: string, label: string): void => rotation.rename(id, label);

/** Whose a further sign-in is (e-mail, workspace) and its plan, as Codex reported them. */
export function codexSignInInfo(id: string): { who?: string; plan?: string } {
    const e = rotation.entries().find((x) => x.id === id) as CodexEntry | undefined;
    return e ? { ...(e.who ? { who: e.who } : {}), ...(e.plan ? { plan: e.plan } : {}) } : {};
}

/** Whether a ChatGPT account (`who`) is in the list already, among the further sign-ins. */
export function codexSignInKnown(who: string): boolean {
    return rotation.entries().some((x) => (x as CodexEntry).who === who);
}

/** A folder signed in by the device code becomes a further sign-in: the entry takes the folder's place in the list. */
export function addCodexSignIn(label: string, pendingHome: string, account: { who?: string; plan?: string }): string {
    const id = rotation.add(label);
    try {
        fs.renameSync(pendingHome, signInHome(id));
    } catch (e) {
        rotation.remove(id);
        throw e;
    }
    const s = rotation.load();
    rotation.save({ ...s, signIns: (s.signIns ?? []).map((x) => (x.id === id ? { ...x, ...account } : x)) });
    return id;
}

/** Removes a further sign-in with its folder: the links first, never what they point to (removeTree). */
export function removeCodexSignIn(id: string): void {
    if (!rotation.has(id)) return;
    rotation.remove(id);
    try {
        removeTree(signInHome(id), 5);
    } catch (e) {
        console.log(`codex sign-in ${id}: folder not removed: ${(e as Error).message}`);
    }
}

/** A fresh folder for a sign-in by device code, before it is one of the list (gone again if it fails). */
export function pendingHome(): string {
    const home = accountPath('engines', `codex-pending-${Date.now().toString(36)}`);
    return prepareHome(home);
}

/** After a restart: pending folders of sign-ins that never finished. */
export function removeStalePending(): void {
    const dir = accountPath('engines');
    let names: string[] = [];
    try {
        names = fs.readdirSync(dir);
    } catch {
        return;
    }
    for (const n of names) if (n.startsWith('codex-pending-')) try { removeTree(path.join(dir, n), 2); } catch { /* next start */ }
}
