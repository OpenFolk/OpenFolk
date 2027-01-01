// The key store of the operating system for the vault's key (vault.ts): what lies in the data folder is then of no use
// on another computer. Windows: DPAPI bound to the machine, not to the user, because the backend also runs as a
// scheduled task without a sign-in (S4U), where the user's own DPAPI keys may not open after a restart. macOS: the
// login keychain. Linux and containers have none that is there without a desktop: the key stays a file.
//
// This protects copies of the data folder (a backup, a synced folder, a disk without its Windows). It does not protect
// from a program that runs on this machine as this user.

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { VaultKeyStore } from '../../shared/protocol.ts';

/** Runs a program with `input` on its stdin (a secret is never an argument, others could read it); its output, or an error. */
export type KeyStoreRunner = (command: string, args: string[], input: string) => string;

const run: KeyStoreRunner = (command, args, input) => {
    const r = spawnSync(command, args, { input, encoding: 'utf8', timeout: 20_000, windowsHide: true });
    if (r.error) throw r.error;
    if (r.status !== 0) throw new Error(`${path.basename(command)} ended with ${r.status ?? r.signal}`);
    return r.stdout.trim();
};

let runner = run;
let platform: string = process.platform;
/** For tests: another runner and platform; without arguments the real ones again. */
export function setKeyStoreRunner(r: KeyStoreRunner = run, on: string = process.platform): void {
    runner = r;
    platform = on;
}

/** What this machine has; null = the key stays a file. */
export const keyStoreHere = (): VaultKeyStore | null => (platform === 'win32' ? 'dpapi' : platform === 'darwin' ? 'keychain' : null);

const powershell = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const dpapi = (call: 'Protect' | 'Unprotect', base64: string) => runner(powershell(), ['-NoProfile', '-NonInteractive', '-Command',
    `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $e=[Text.Encoding]::UTF8.GetBytes('openfolk:vault-key'); `
    + `[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${call}([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()),$e,'LocalMachine'))`], base64);

const SERVICE = 'OpenFolk vault key';

/** Whether the key file holds a protected key instead of the key itself. */
export const isProtected = (text: string): boolean => /^(dpapi|keychain):/.test(text.trim());

/**
 * Puts the key into the store; the text for the key file. It never reads as a key (parseKey): a backend from before
 * this then refuses to write the vault instead of making a new key and writing over it.
 */
export function protectKey(key: Buffer): string {
    const store = keyStoreHere();
    if (store === 'dpapi') return `dpapi:${dpapi('Protect', key.toString('base64'))}`;
    if (store === 'keychain') {
        const id = randomUUID().slice(0, 8);
        runner('/usr/bin/security', ['-i'], `add-generic-password -U -a ${id} -s "${SERVICE}" -w ${key.toString('hex')}\n`);
        return `keychain:${id}`;
    }
    throw new Error('this machine has no key store');
}

export function unprotectKey(text: string): Buffer {
    const [store, rest] = text.trim().split(/:(.*)/s);
    if (store !== keyStoreHere()) throw new Error(`the key is in the ${store} of another machine`);
    if (store === 'keychain' && !/^[0-9a-f]{8}$/.test(rest)) throw new Error('the key file is damaged');
    const key = store === 'dpapi' ? Buffer.from(dpapi('Unprotect', rest), 'base64')
        : Buffer.from(runner('/usr/bin/security', ['find-generic-password', '-a', rest, '-s', SERVICE, '-w'], ''), 'hex');
    if (key.length !== 32) throw new Error('the key store returned no key');
    return key;
}

/** Takes the key out of the keychain once the file no longer points there. */
export function forgetProtected(text: string): void {
    const id = /^keychain:([0-9a-f]{8})$/.exec(text.trim())?.[1];
    if (!id || keyStoreHere() !== 'keychain') return;
    try { runner('/usr/bin/security', ['delete-generic-password', '-a', id, '-s', SERVICE], ''); } catch { /* an entry nobody uses any more */ }
}
