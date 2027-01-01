// What a bot may set with set_settings (decided by the user on 2026-12-09: every setting of the account, of the
// machine it runs on and of its relay, so a bot that sets up a relay also enters it; since 2026-12-23 also the machine's
// allowed folders, always on a card, and new accounts with create_account; people and devices stay the user's). Harmless values are saved at once. What decides who may do what, what reaches Apple and Google, how
// engines sign in, where folders lie, keys and the relay itself waits for the user's "Apply" on a card. A key comes
// from the vault or a file in the bot's folder, read by the backend, so its value never passes the model.
// Checked here and not only by the tool's schema: the other engines hand the arguments over unparsed.

import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { cleanEndpointUrl } from './endpoint-url.ts';
import { checkClientFrame } from './frames.ts';
import { isUnder } from './bots.ts';
import { config } from './config.ts';
import { cleanTerms } from './speech-terms.ts';
import { loadSettings } from './settings.ts';
import { KEY_ENGINES, REGISTRATION_FIELDS, SHARED_API_KEYS, type KeyEngine, type MachineSettings, type SharedApiKey,
    type SharedSettingsInput } from '../../shared/protocol.ts';

/** Account settings saved at once. */
const ACCOUNT_DIRECT = ['language', 'avatarModel', 'voiceLanguage', 'speechTerms', 'tasksAutoTick', 'routineDigest', 'celebrate', 'jobQueue', 'closeQuietDays', 'restStay', 'pauseHintTokens', 'readAloud', 'talkMode', 'explain', 'rulesOff', 'catalog',
    'registrationProfile', 'machineOrder', 'machineLabels', 'lead'] as const;
/** Account settings behind the card: approval levels, push content, pulls into every repo, commands for the terminal. */
const ACCOUNT_CARD = ['botApproval', 'pushPreview', 'gitAutoPull', 'terminalCommands', 'terminalCommandsByBot'] as const;
export const ACCOUNT_FIELDS: readonly string[] = [...ACCOUNT_DIRECT, ...ACCOUNT_CARD];

/** Settings of the bot's machine saved at once. */
const MACHINE_DIRECT = ['idleMinutes', 'handoverIde', 'handoverTerminal', 'handoverDesktop', 'handoverIdeApp', 'voiceModel', 'voiceDevice', 'voicePreload', 'voiceElsewhere',
    'shutdownDelaySeconds', 'afterWakeSeconds', 'afterWakeWaitMinutes', 'botBrowser', 'botBrowserHidden'] as const;
/** Behind the card: sign-ins, engines, shutting the machine down, the claude.ai connectors, git pushes and folders. */
const MACHINE_CARD = ['claudeAuth', 'claudeFallback', 'claudeKeyBudgetUsd', 'claudeKeyBudgetMonthUsd', 'engineAuth', 'disabledEngines', 'shutdown', 'afterWake',
    'gitPushUser', 'gitPushHost', 'claudeAiConnectors', 'botFolder', 'knowledgeFolder', 'documentsFolder', 'endpointUrl', 'endpointModels'] as const;
export const MACHINE_FIELDS: readonly string[] = [...MACHINE_DIRECT, ...MACHINE_CARD];

/** The keys a bot may store, always behind the card: the machine's sign-ins and the account's keys for pictures and voices. */
export const SECRET_NAMES = ['anthropic', 'git_push', ...KEY_ENGINES, ...SHARED_API_KEYS] as const;
export type SecretName = (typeof SECRET_NAMES)[number];
/** Where a key comes from: a value of the bot's vault, a key of a .env file or a whole file in its folder; remove = delete it. */
export interface SecretRef { vault?: string; from_env?: { file: string; key: string }; from_file?: string; remove?: boolean }

export type RelayAction = { action: 'claim'; address: string; code: string } | { action: 'leave' } | { action: 'order' } | { action: 'cancel_order' };
const RELAY_ACTIONS = ['claim', 'leave', 'order', 'cancel_order'] as const;

export interface BotSettingsChange {
    account: SharedSettingsInput;
    machine: Partial<MachineSettings>;
    secrets: Partial<Record<SecretName, SecretRef>>;
    relay?: RelayAction;
    /** The machine's allowed folders (ALLOWED_ROOTS) after the change, the whole list. */
    roots?: string[];
    /** Whether the user has to apply it on a card first. */
    card: boolean;
    /** One line per change for the card and the chat; values of keys never, only where they come from. */
    lines: string[];
    /** The old fields, for the old answers (registration profile, speech terms). */
    fields: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const show = (v: unknown): string => (typeof v === 'string' ? (v === '' ? '""' : v) : JSON.stringify(v));

const same = (a: string, b: string) => isUnder(a, b) && isUnder(b, a);

/** allowed_folders { add, remove } as the new list of allowed folders with the card's lines, or what is wrong. */
export function rootsChange(arg: unknown, current: readonly string[]): { roots: string[]; lines: string[] } | string {
    const isList = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 20 && v.every((x) => typeof x === 'string' && x.trim() !== '');
    if (!isObject(arg) || Object.keys(arg).some((k) => k !== 'add' && k !== 'remove')
        || [arg.add, arg.remove].some((v) => v !== undefined && !isList(v))) return 'allowed_folders must be { add: [folders], remove: [folders] }.';
    let roots = [...current];
    const lines: string[] = [];
    for (const raw of (arg.remove ?? []) as string[]) {
        const hit = roots.find((r) => path.resolve(raw.trim()) === path.resolve(r) || same(raw.trim(), r));
        if (!hit) return `${raw} is not among the allowed folders: ${current.join(', ')}.`;
        roots = roots.filter((r) => r !== hit);
        lines.push(`allowed folders: - ${hit.replace(/\\/g, '/')}`);
    }
    for (const raw of (arg.add ?? []) as string[]) {
        const folder = raw.trim();
        if (!path.isAbsolute(folder)) return `${raw} is not an absolute path.`;
        let real = '';
        // where a link leads is what gets allowed, so that is what the card shows
        try { real = fs.realpathSync.native(folder); } catch { /* not there */ }
        if (!real || !fs.statSync(real).isDirectory()) return `${raw} is not a folder on this machine; create it first.`;
        // ";" separates the folders, the rest would need quoting in the .env
        if (/[;#'"`\r\n]/.test(real)) return `${real} has a character an allowed folder cannot have (; # ' " \`).`;
        if (roots.some((r) => isUnder(real, r))) continue;
        roots.push(real);
        lines.push(`allowed folders: + ${real.replace(/\\/g, '/')}`);
    }
    if (!lines.length) return `Nothing to change: allowed already (${current.join(', ')}).`;
    if (!roots.length) return 'At least one allowed folder must stay.';
    return { roots, lines };
}

/** The tool's arguments as one change, or a string saying what is wrong (nothing is saved then). */
export function botSettingsChange(args: Record<string, unknown>): BotSettingsChange | string {
    const top = ['registration_profile', 'speech_terms', 'account', 'machine', 'secrets', 'relay', 'allowed_folders'];
    const unknown = Object.keys(args).filter((k) => args[k] !== undefined && !top.includes(k));
    if (unknown.length) return `Unknown: ${unknown.join(', ')}. Give account, machine, secrets, relay or allowed_folders (get_settings shows what there is).`;
    const c: BotSettingsChange = { account: {}, machine: {}, secrets: {}, card: false, lines: [], fields: [] };

    // ------------------------------------------------------------ account
    const account: Record<string, unknown> = {};
    if (args.account !== undefined) {
        if (!isObject(args.account)) return 'account must be an object of settings.';
        Object.assign(account, args.account);
    }
    if (args.registration_profile !== undefined) account.registrationProfile = args.registration_profile;
    if (args.speech_terms !== undefined) account.speechTerms = args.speech_terms;
    const wrongAccount = Object.keys(account).filter((k) => account[k] !== undefined && !ACCOUNT_FIELDS.includes(k));
    if (wrongAccount.length) return `Not an account setting a bot can set: ${wrongAccount.join(', ')}. Account settings: ${ACCOUNT_FIELDS.join(', ')}.`;
    if (account.registrationProfile !== undefined) {
        const profile = account.registrationProfile;
        if (!isObject(profile)) return 'registration_profile must be an object of fields.';
        const wrong = Object.keys(profile).filter((k) => !(REGISTRATION_FIELDS as readonly string[]).includes(k) || typeof profile[k] !== 'string');
        if (wrong.length) return `Not a field of the registration profile, or not text: ${wrong.join(', ')}. Fields: ${REGISTRATION_FIELDS.join(', ')}.`;
        // the fields given merge into the current profile, '' clears one
        const p: Record<string, string> = { ...loadSettings().registrationProfile };
        for (const k of REGISTRATION_FIELDS) {
            if (!(k in profile)) continue;
            const v = (profile[k] as string).trim();
            if (v) p[k] = v.slice(0, 500);
            else delete p[k];
        }
        account.registrationProfile = p;
        c.fields.push('registration_profile');
    }
    if (account.speechTerms !== undefined) {
        if (!Array.isArray(account.speechTerms) || account.speechTerms.some((x) => typeof x !== 'string')) return 'speech_terms must be a list of words.';
        account.speechTerms = cleanTerms(account.speechTerms as string[]).slice(0, 40);
        c.fields.push('speech_terms');
    }
    for (const k of Object.keys(account)) if (account[k] === undefined) delete account[k];
    if (Object.keys(account).length) {
        const checked = checkClientFrame({ type: 'settings_save', settings: account });
        if (!checked.ok) return `account: ${checked.problem.replace(/^settings\./, '')}`;
        c.account = account as SharedSettingsInput;
        for (const k of Object.keys(account)) {
            if ((ACCOUNT_CARD as readonly string[]).includes(k)) c.card = true;
            if (k !== 'registrationProfile' && k !== 'speechTerms') c.lines.push(`${k}: ${show(account[k])}`);
        }
    }

    // ------------------------------------------------------------ machine
    if (args.machine !== undefined) {
        if (!isObject(args.machine)) return 'machine must be an object of settings.';
        const machine = Object.fromEntries(Object.entries(args.machine).filter(([, v]) => v !== undefined));
        const wrong = Object.keys(machine).filter((k) => !MACHINE_FIELDS.includes(k));
        if (wrong.length) return `Not a machine setting a bot can set: ${wrong.join(', ')}. Machine settings: ${MACHINE_FIELDS.join(', ')}.`;
        if (Object.keys(machine).length) {
            const checked = checkClientFrame({ type: 'machine_settings_save', settings: machine });
            if (!checked.ok) return `machine: ${checked.problem.replace(/^settings\./, '')}`;
            if (machine.endpointUrl && !cleanEndpointUrl(machine.endpointUrl as string)) return 'machine: endpointUrl must be an https address without credentials or parameters; http only for a private host.';
            c.machine = machine as Partial<MachineSettings>;
            for (const k of Object.keys(machine)) {
                if ((MACHINE_CARD as readonly string[]).includes(k)) c.card = true;
                c.lines.push(`${k}: ${show(machine[k])}`);
            }
        }
    }

    // ------------------------------------------------------------ keys
    if (args.secrets !== undefined) {
        if (!isObject(args.secrets)) return 'secrets must be an object, e.g. { "anthropic": { "vault": "ANTHROPIC_KEY" } }.';
        for (const [name, ref] of Object.entries(args.secrets)) {
            if (ref === undefined) continue;
            if (!(SECRET_NAMES as readonly string[]).includes(name)) return `Not a key a bot can set: ${name}. Keys: ${SECRET_NAMES.join(', ')}.`;
            if (!isObject(ref)) return `secrets.${name} must be { vault }, { from_env: { file, key } }, { from_file } or { remove: true }.`;
            const r = ref as SecretRef;
            const given = [r.vault, r.from_env, r.from_file, r.remove || undefined].filter((x) => x !== undefined).length;
            if (given !== 1) return `secrets.${name}: give exactly one of vault, from_env, from_file or remove.`;
            if (r.vault !== undefined && (typeof r.vault !== 'string' || !r.vault.trim())) return `secrets.${name}.vault must be the name of a vault variable.`;
            if (r.from_file !== undefined && (typeof r.from_file !== 'string' || !r.from_file.trim())) return `secrets.${name}.from_file must be a path.`;
            if (r.from_env !== undefined && (!isObject(r.from_env) || typeof r.from_env.file !== 'string' || typeof r.from_env.key !== 'string')) return `secrets.${name}.from_env must be { file, key }.`;
            c.secrets[name as SecretName] = r;
            c.card = true;
            c.lines.push(`${name} key: ${r.remove ? 'remove' : r.vault ? `from the vault (${r.vault.trim()})` : r.from_env ? `from ${r.from_env.file} ${r.from_env.key}` : `from ${r.from_file}`}`);
        }
    }

    // ------------------------------------------------------------ relay
    if (args.relay !== undefined) {
        const r = args.relay;
        if (!isObject(r) || !(RELAY_ACTIONS as readonly unknown[]).includes(r.action)) return `relay must be { action: ${RELAY_ACTIONS.map((a) => `"${a}"`).join(' | ')} } (claim with address and code).`;
        if (r.action === 'claim') {
            if (typeof r.address !== 'string' || !r.address.trim() || typeof r.code !== 'string' || !r.code.trim()) return 'relay claim needs address (e.g. https://relay.example.com) and code (the setup code from the relay\'s log).';
            c.relay = { action: 'claim', address: r.address.trim(), code: r.code.trim() };
            c.lines.push(`relay: move this machine to ${r.address.trim()}`);
        } else {
            c.relay = { action: r.action as 'leave' | 'order' | 'cancel_order' };
            c.lines.push(r.action === 'leave' ? 'relay: back to the relay inside the backend' : r.action === 'order' ? 'relay: book a relay (the user pays in the checkout)' : 'relay: cancel the unpaid booking');
        }
        c.card = true;
    }

    // ------------------------------------------------------------ allowed folders
    if (args.allowed_folders !== undefined) {
        const r = rootsChange(args.allowed_folders, config.allowedRoots);
        if (typeof r === 'string') return r;
        c.roots = r.roots;
        c.card = true;
        c.lines.push(...r.lines);
    }

    if (!Object.keys(c.account).length && !Object.keys(c.machine).length && !Object.keys(c.secrets).length && !c.relay && !c.roots) {
        return 'Nothing to set: give account, machine, secrets, relay or allowed_folders (get_settings shows what there is).';
    }
    return c;
}

/**
 * The value of a key from where the bot points: its vault (only the values it may use, `vault`), a .env file or a
 * file inside its folder. '' for remove; a string error otherwise.
 */
export function secretValue(ref: SecretRef, folder: string, vault: Record<string, string>): { value: string } | { error: string } {
    if (ref.remove) return { value: '' };
    if (ref.vault) {
        const name = ref.vault.trim();
        const v = vault[name] ?? vault[name.toUpperCase()];
        return v ? { value: v.trim() } : { error: `${name} is not a value of your vault (vault_add puts one there, the user shares others with you).` };
    }
    const inFolder = (p: string) => {
        const abs = path.resolve(folder, p);
        if (!isUnder(abs, folder)) throw new Error(`${p} is not inside your folder ${folder}.`);
        return abs;
    };
    try {
        if (ref.from_env) {
            const env = dotenv.parse(fs.readFileSync(inFolder(ref.from_env.file)));
            if (!Object.hasOwn(env, ref.from_env.key) || !env[ref.from_env.key].trim()) return { error: `${ref.from_env.key} is not set in ${ref.from_env.file}.` };
            return { value: env[ref.from_env.key].trim() };
        }
        const v = fs.readFileSync(inFolder(ref.from_file ?? ''), 'utf8').trim();
        return v ? { value: v } : { error: `${ref.from_file} is empty.` };
    } catch (e) {
        return { error: (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'That file does not exist.' : (e as Error).message };
    }
}

export const isEngineKey = (n: SecretName): n is KeyEngine => (KEY_ENGINES as readonly string[]).includes(n);
export const isSharedKey = (n: SecretName): n is SharedApiKey => (SHARED_API_KEYS as readonly string[]).includes(n);
