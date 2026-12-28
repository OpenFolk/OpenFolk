// The folders of this machine an account may use (#132): the machine's owner limits a further account to some of the
// allowed folders (ALLOWED_ROOTS); without a limit it may use all of them, as before. Kept on the machine itself, not on
// the relay: a limit names paths of the disk, and only the machine can enforce it. Bots then live and run only there
// (bots.ts underAllowedRoot, before every job), and their file tools, searches and shell commands are held inside
// (folder-only.ts). Best effort like there: a bot's own program runs as the user of this machine and reads where it likes.

import fs from 'node:fs';
import path from 'node:path';
import { isUnder } from './bots.ts';
import { config } from './config.ts';
import { t } from './i18n.ts';
import { currentAccount, dataPath, isAccountId, ownerAccount, readMachineJson, writeMachineJson } from './store.ts';

const FILE = 'account-folders.json';
const MAX_FOLDERS = 50;
const slashes = (p: string) => p.replace(/\\/g, '/');

type Limits = Record<string, string[]>;

/** Null when the file is there but not readable: then no further account gets in anywhere, instead of everywhere. */
function read(): Limits | null {
    const data = readMachineJson<Limits | null>(FILE, null);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
    return fs.existsSync(dataPath(FILE)) ? null : {};
}

/** The folders `account` is limited to; null without a limit. The machine's owner never has one. */
export function accountFolders(account: string = currentAccount()): string[] | null {
    if (account === ownerAccount()) return null;
    const limits = read();
    if (!limits) return [];
    if (!Object.hasOwn(limits, account)) return null;
    return Array.isArray(limits[account]) ? limits[account].filter((f) => typeof f === 'string') : [];
}

/** The folders the current account's bots may use: the machine's allowed ones, or its limits as far as they lie inside. */
export function allowedRoots(): string[] {
    const own = accountFolders();
    if (!own) return config.allowedRoots;
    return own.map((f) => path.resolve(f)).filter((f) => config.allowedRoots.some((r) => isUnder(f, r)));
}

/** The allowed folders in words, for a refusal. */
export const rootsText = (): string => allowedRoots().join(', ') || t('bots.noFolderAllowed');

/** Sets the folders of an account (null: every allowed one again) and returns them as stored. */
export function saveAccountFolders(account: string, folders: string[] | null): string[] | null {
    if (!isAccountId(account) || account === ownerAccount()) throw new Error(t('accountFolders.owner'));
    const limits = read();
    // never start over from a file that cannot be read: that would lift the limits of the other accounts
    if (!limits) throw new Error(t('accountFolders.unreadable', { file: FILE }));
    if (!folders) delete limits[account];
    else {
        const clean = [...new Set(folders.map((f) => slashes(path.resolve(f))))].slice(0, MAX_FOLDERS);
        for (const f of clean) {
            if (!fs.statSync(f, { throwIfNoEntry: false })?.isDirectory()) throw new Error(t('bots.folderMissing', { folder: f }));
            if (!config.allowedRoots.some((r) => isUnder(f, r))) throw new Error(t('bots.folderNotAllowed', { roots: config.allowedRoots.join(', '), folder: f }));
        }
        limits[account] = clean;
    }
    writeMachineJson(FILE, limits);
    return accountFolders(account);
}
