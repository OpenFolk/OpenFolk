// What a bot may change of a bot's settings with set_bot_settings (decided by the user on 2026-12-12: every setting
// of the bot editor, for itself and for the bots it may give jobs, harmless ones at once and the rest behind a card).
// At once: profile fields, model, effort, thrifty mode, browser tools, voice, favorite and mute. Behind "Apply": the
// approval level, the tools allowed for good, whom the bot may give jobs, the hand-over contact, working instructions
// that replace others, the folder, a further claude.ai connector and more rights in the documents folder (taking away is at once) and switching "own folder
// only" off (switching it on is at once). Saved through the frames the app sends (agent.ts), so nothing has a way of its own.
// Checked here and not only by the tool's schema: the other engines hand the arguments over unparsed.

import { cleanDashboard } from './bot-dashboard.ts';
import { cleanConnectors } from './claude-connectors.ts';
import { APPROVALS, BOT_BROWSER_TOOLS, BOT_VOICES, DOCUMENTS_ACCESS, EFFORT_LEVELS, TONE_MAX, type Bot, type BotInput, type EffortLevel } from '../../shared/protocol.ts';

/** Fields saved with bot_save, at once. */
const DIRECT = ['name', 'area', 'role', 'website', 'dashboard', 'model', 'browser_tools', 'voice', 'voices', 'talk_fast', 'branches', 'gather_asks', 'all_skills', 'skills_off'] as const;
/** Fields saved with frames of their own (main chat), at once. */
const OWN_FRAME = ['effort', 'thrifty', 'favorite', 'muted'] as const;
/** Fields behind the card. tone only when it replaces instructions the bot has. */
const CARD = ['approval', 'allowed_tools', 'can_message', 'contact', 'tone', 'folder'] as const;
/** At once when switched on, behind the card when switched off. */
const NARROWING = ['own_folder_only'] as const;
/** At once when it only takes some away, behind the card when it adds one. */
const WIDENING = ['connectors', 'documents'] as const;
export const BOT_EDIT_FIELDS: readonly string[] = ['bot', ...DIRECT, ...OWN_FRAME, ...CARD, ...NARROWING, ...WIDENING];

const VOICE_PROVIDERS = ['openai', 'gemini', 'elevenlabs', 'inworld', 'local'] as const;

export interface BotEdit {
    /** What goes into bot_save on top of the bot as it is; empty = no bot_save. */
    input: Partial<BotInput>;
    effort?: EffortLevel | '';
    thrifty?: boolean;
    favorite?: boolean;
    muted?: boolean;
    /** The claude.ai connectors it has, the whole list (Bot.connectors), saved with a frame of its own. */
    connectors?: string[];
    card: boolean;
    /** One line per change for the card and the chat. */
    lines: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length <= max ? v.trim() : undefined);
/** A model as the editor stores it: 'default', 'opus', an engine, or engine:model. */
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/@[\]-]{0,99}$/;

/**
 * The tool's arguments as one change of `target` (resolve names of bots with `findBot`), or a string saying what is
 * wrong; nothing is saved then.
 */
export function botEdit(args: Record<string, unknown>, target: Bot, findBot: (idOrName: string) => Bot | undefined): BotEdit | string {
    const unknown = Object.keys(args).filter((k) => args[k] !== undefined && !BOT_EDIT_FIELDS.includes(k));
    if (unknown.length) return `Unknown: ${unknown.join(', ')}. Fields: ${BOT_EDIT_FIELDS.join(', ')}.`;
    const e: BotEdit = { input: {}, card: false, lines: [] };
    const has = (k: string) => args[k] !== undefined;

    for (const k of ['name', 'area', 'role'] as const) {
        if (!has(k)) continue;
        const v = text(args[k], k === 'role' ? 200 : 60);
        if (v === undefined || (k === 'name' && !v)) return `${k} must be a text of at most ${k === 'role' ? 200 : 60} characters${k === 'name' ? ', not empty' : ''}.`;
        if (v !== (target[k] ?? '')) { e.input[k] = v; e.lines.push(`${k}: ${v || '""'}`); }
    }
    if (has('website')) {
        const v = text(args.website, 2000);
        if (v === undefined) return 'website must be an http(s) address or a folder relative to the bot\'s folder ("" = found by itself).';
        if (v !== (target.website ?? '')) { e.input.website = v; e.lines.push(`website: ${v || 'found by itself'}`); }
    }
    if (has('dashboard')) {
        const v = text(args.dashboard, 2000);
        const clean = v ? cleanDashboard(v) : '';
        if (v === undefined || (v && !clean)) return 'dashboard must be an https address ("" = none).';
        if (clean !== (target.dashboard ?? '')) { e.input.dashboard = clean; e.lines.push(`dashboard: ${clean || 'none'}`); }
    }
    if (has('model')) {
        const v = text(args.model, 100);
        if (!v || !MODEL.test(v)) return 'model must be "default", "opus", "sonnet", "haiku", an engine ("codex", "cursor" …) or engine:model.';
        if (v !== target.model) { e.input.model = v; e.lines.push(`model: ${v}`); }
    }
    if (has('browser_tools')) {
        const v = args.browser_tools;
        if (v !== '' && !(BOT_BROWSER_TOOLS as readonly unknown[]).includes(v)) return `browser_tools must be ${BOT_BROWSER_TOOLS.map((x) => `"${x}"`).join(', ')} or "" (what the machine has).`;
        if (v !== (target.browserTools ?? '')) { e.input.browserTools = v as BotInput['browserTools']; e.lines.push(`browser tools: ${v || 'as the machine has'}`); }
    }
    if (has('voice')) {
        const v = args.voice;
        if (v !== '' && !(BOT_VOICES as readonly unknown[]).includes(v)) return `voice must be ${BOT_VOICES.map((x) => `"${x}"`).join(', ')} or "" (guessed from the name).`;
        if (v !== (target.voice ?? '')) { e.input.voice = v as BotInput['voice']; e.lines.push(`voice: ${v || 'guessed from the name'}`); }
    }
    if (has('voices')) {
        const v = args.voices;
        if (!isObject(v) || Object.entries(v).some(([p, id]) => !(VOICE_PROVIDERS as readonly string[]).includes(p) || typeof id !== 'string' || !/^[A-Za-z0-9_-]{0,60}$/.test(id))) {
            return `voices must be { provider: voice id } with providers ${VOICE_PROVIDERS.join(', ')}; "" takes one off.`;
        }
        const voices = { ...target.voices } as Record<string, string>;
        for (const [p, id] of Object.entries(v) as [string, string][]) {
            if (id) voices[p] = id;
            else delete voices[p];
        }
        e.input.voices = voices;
        e.lines.push(`voices: ${Object.entries(voices).map(([p, id]) => `${p} ${id}`).join(', ') || 'none'}`);
    }
    if (has('talk_fast')) {
        if (typeof args.talk_fast !== 'boolean') return 'talk_fast must be true or false.';
        if (args.talk_fast !== (target.talkFast !== false)) { e.input.talkFast = args.talk_fast; e.lines.push(`voice conversation: ${args.talk_fast ? 'fast conversation of its own' : 'in the chat on its model'}`); }
    }
    if (has('branches')) {
        if (typeof args.branches !== 'boolean') return 'branches must be true or false.';
        if (args.branches !== (target.branches === true)) { e.input.branches = args.branches; e.lines.push(`works with branches: ${args.branches ? 'on' : 'off'}`); }
    }
    if (has('gather_asks')) {
        if (typeof args.gather_asks !== 'boolean') return 'gather_asks must be true or false.';
        if (args.gather_asks !== (target.gatherAsks === true)) { e.input.gatherAsks = args.gather_asks; e.lines.push(`approvals and questions from its jobs in its chat: ${args.gather_asks ? 'on' : 'off'}`); }
    }
    if (has('all_skills')) {
        if (typeof args.all_skills !== 'boolean') return 'all_skills must be true or false.';
        if (args.all_skills !== (target.allSkills === true)) { e.input.allSkills = args.all_skills; e.lines.push(`skills: ${args.all_skills ? 'all Claude Code finds' : 'its own only'}`); }
    }
    if (has('skills_off')) {
        const list = args.skills_off;
        if (!Array.isArray(list) || list.some((x) => typeof x !== 'string' || !x.trim())) return 'skills_off must be a list of skill names.';
        const next = [...new Set(list.map((x) => String(x).trim()))].sort();
        if (next.join() !== (target.skillsOff ?? []).join()) { e.input.skillsOff = next; e.lines.push(`skills switched off: ${next.join(', ') || 'none'}`); }
    }
    if (has('own_folder_only')) {
        if (typeof args.own_folder_only !== 'boolean') return 'own_folder_only must be true or false.';
        if (args.own_folder_only !== (target.ownFolderOnly === true)) {
            e.input.ownFolderOnly = args.own_folder_only;
            // narrowing a bot is harmless; widening it again is the user's (a bot must not lift its own fence)
            if (!args.own_folder_only) e.card = true;
            e.lines.push(`works in its own folder only: ${args.own_folder_only ? 'on' : 'off'}`);
        }
    }

    if (has('documents')) {
        const v = args.documents;
        if (v !== '' && !(DOCUMENTS_ACCESS as readonly unknown[]).includes(v)) return `documents must be one of ${DOCUMENTS_ACCESS.join(', ')} or "" (none).`;
        const now = target.documents ?? '';
        if (v !== now) {
            e.input.documents = v as BotInput['documents'];
            // a bot must not open the user's documents to itself
            if (v === 'write' || (v === 'read' && !now)) e.card = true;
            e.lines.push(`documents folder: ${v || 'no access'}`);
        }
    }

    if (has('connectors')) {
        const list = args.connectors;
        if (!Array.isArray(list) || list.some((x) => typeof x !== 'string' || !x.trim() || x.length > 200)) return 'connectors must be a list of names of claude.ai connectors ([] = none).';
        const next = cleanConnectors(list as string[]);
        const now = target.connectors ?? [];
        if (next.join('\n') !== now.join('\n')) {
            e.connectors = next;
            if (next.some((x) => !now.includes(x))) e.card = true;
            e.lines.push(`claude.ai connectors: ${next.join(', ') || 'none'}`);
        }
    }

    // ------------------------------------------------------------ own frames
    if (has('effort')) {
        const v = args.effort;
        if (v !== '' && !(EFFORT_LEVELS as readonly unknown[]).includes(v)) return `effort must be one of ${EFFORT_LEVELS.join(', ')} or "" (the engine's own).`;
        if (v !== (target.effort ?? '')) { e.effort = v as EffortLevel | ''; e.lines.push(`effort: ${v || 'the engine\'s own'}`); }
    }
    for (const k of ['thrifty', 'favorite', 'muted'] as const) {
        if (!has(k)) continue;
        if (typeof args[k] !== 'boolean') return `${k} must be true or false.`;
        if (args[k] !== (target[k] === true)) { e[k] = args[k] as boolean; e.lines.push(`${k === 'thrifty' ? 'thrifty mode' : k}: ${args[k] ? 'on' : 'off'}`); }
    }

    // ------------------------------------------------------------ behind the card
    if (has('approval')) {
        if (!(APPROVALS as readonly unknown[]).includes(args.approval)) return `approval must be one of ${APPROVALS.join(', ')}.`;
        if (args.approval !== target.approval) { e.input.approval = args.approval as Bot['approval']; e.card = true; e.lines.push(`approval: ${args.approval}`); }
    }
    if (has('allowed_tools')) {
        // Tools only come off the list here; they come onto it from an approval card (saveBot keeps it that way)
        const v = args.allowed_tools;
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) return 'allowed_tools must be the list of tools allowed for good that stays (tools only come off it).';
        const keep = (target.allowedTools ?? []).filter((x) => v.includes(x));
        const off = (target.allowedTools ?? []).filter((x) => !keep.includes(x));
        if (off.length) { e.input.allowedTools = keep; e.card = true; e.lines.push(`tools no longer allowed for good: ${off.join(', ')}`); }
    }
    if (has('can_message')) {
        const v = args.can_message;
        if (v === null) {
            if (target.canMessage !== undefined) { e.input.canMessage = null; e.card = true; e.lines.push('may give jobs to: every bot'); }
        } else {
            if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) return 'can_message must be a list of bots (ids or names), [] for none or null for every bot.';
            const ids: string[] = [];
            for (const x of v as string[]) {
                const b = findBot(x);
                if (!b) return `can_message: there is no bot "${x}" (list_bots shows them).`;
                if (b.id !== target.id && !ids.includes(b.id)) ids.push(b.id);
            }
            const same = target.canMessage && target.canMessage.length === ids.length && ids.every((x) => target.canMessage!.includes(x));
            if (!same) { e.input.canMessage = ids; e.card = true; e.lines.push(`may give jobs to: ${ids.map((x) => findBot(x)?.name ?? x).join(', ') || 'no bot'}`); }
        }
    }
    if (has('contact')) {
        const v = text(args.contact, 64);
        if (v === undefined) return 'contact must be an account id ("" = it cannot hand over).';
        if (v.toLowerCase() !== (target.contact ?? '')) { e.input.contact = v; e.card = true; e.lines.push(`hands over to: ${v || 'nobody'}`); }
    }
    if (has('tone')) {
        const v = text(args.tone, TONE_MAX);
        if (v === undefined) return `tone must be a text of at most ${TONE_MAX} characters.`;
        if (v !== target.tone.trim()) {
            e.input.tone = v;
            // filling in empty instructions is harmless, replacing or clearing them is the user's
            if (target.tone.trim()) e.card = true;
            e.lines.push(`working instructions: ${v || '(none)'}`);
        }
    }
    if (has('folder')) {
        const v = text(args.folder, 1000);
        if (!v) return 'folder must be an absolute path on this machine, inside the allowed folders.';
        if (v.replace(/\\/g, '/').replace(/\/+$/, '') !== target.folder.replace(/\/+$/, '')) { e.input.folder = v; e.card = true; e.lines.push(`folder: ${v} (its sessions start anew there)`); }
    }

    if (!Object.keys(e.input).length && !e.connectors && e.effort === undefined && e.thrifty === undefined && e.favorite === undefined && e.muted === undefined) {
        return 'Nothing to change: every field was left out or is set like that already (get_settings with bot shows the bot\'s settings).';
    }
    return e;
}

/** A bot's settings as set_bot_settings names them, for get_settings. */
export function botSettingsLine(b: Bot, nameOf: (id: string) => string): string {
    return JSON.stringify({
        bot: b.id, name: b.name, area: b.area ?? '', role: b.role, folder: b.folder, machine: b.machine, model: b.model,
        effort: b.effort ?? '', thrifty: b.thrifty === true, browser_tools: b.browserTools ?? '', voice: b.voice ?? '', voices: b.voices ?? {},
        talk_fast: b.talkFast !== false, branches: b.branches === true, gather_asks: b.gatherAsks === true, all_skills: b.allSkills === true, skills_off: b.skillsOff ?? [], connectors: b.connectors ?? [], own_folder_only: b.ownFolderOnly === true, documents: b.documents ?? '', favorite: b.favorite === true, muted: b.muted === true, website: b.website ?? '', dashboard: b.dashboard ?? '',
        approval: b.approval, allowed_tools: b.allowedTools ?? [], can_message: b.canMessage ? b.canMessage.map(nameOf) : null,
        contact: b.contact ?? '', tone: b.tone, ...(b.managed ? { managed: true } : {}),
    });
}
