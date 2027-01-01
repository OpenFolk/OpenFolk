// Which model a bot is set to and which one its chats really ran on, for the assistants' `status` and the bots'
// get_settings. What a session reported (RanModel) stays apart from the setting, and what nobody knows is "unknown":
// an alias like "opus" of a bot on another machine is not resolved with this machine's list.

import { ENGINE_NAMES, engineModelId, engineOf, langdockOnClaude, modelFullName, modelInPlan, type Bot, type Engine, type ModelInfo } from '../../shared/protocol.ts';
import { claudeDefaultModel, withoutWindow } from './engine-default.ts';

/** What the engine itself said a session runs on. */
export interface RanModel {
    engine: Engine;
    /** The engine's own id, without OpenFolk's prefix */
    id: string;
    /** The engine fell back to `id` from this model, as it reported */
    insteadOf?: string;
}

/** A model as shown; a missing id or name is unknown. */
export interface ModelView { provider: string; setting?: string; id?: string; name?: string }

export interface ChatModelView {
    chat: string;
    title: string;
    state: 'working' | 'idle';
    configured: ModelView;
    /** null = unknown: no answer since the backend started, or none since a change of model */
    ran: (ModelView & { insteadOf?: string; differs?: true }) | null;
}

export interface BotModels { configured: ModelView; chats: ChatModelView[] }

/** What BotSession gives for it. */
export interface SessionModel { ran: RanModel | null }

const MAKER: Partial<Record<Engine, string>> = { claude: 'Anthropic', codex: 'OpenAI', copilot: 'GitHub', antigravity: 'Google' };
const provider = (e: Engine) => (MAKER[e] ? `${MAKER[e]} (${ENGINE_NAMES[e]})` : ENGINE_NAMES[e]);
const ALIAS = /^(default|best|fable|opus|sonnet|haiku|opusplan)$/i;
/** The agent picks the model itself and does not say which. */
const PICKS = /^(auto|default)$/i;
const plainId = (id: string) => withoutWindow(id).replace(/-\d{8}$/, '');

function nameOf(key: string, list: ModelInfo[]): string | undefined {
    const known = list.some((m) => m.value === key || m.resolvedModel === key);
    return known ? modelFullName(key, list) : undefined;
}

/** The model a setting stands for. `here`: the bot runs on this machine, whose list and Claude settings `list` and `folder` are. */
export function configuredModel(setting: string, folder: string, list: ModelInfo[], here: boolean, subscription: boolean): ModelView {
    const engine = engineOf(setting);
    const base = { provider: provider(engine), setting };
    let target: string | undefined = setting;
    if (here) {
        const wanted = setting === 'default' ? claudeDefaultModel(folder) ?? setting : setting;
        const allowed = engine === 'claude' && subscription ? modelInPlan(wanted, list) : wanted;
        target = (list.find((m) => m.value === allowed) ?? list.find((m) => m.value === withoutWindow(allowed)))?.resolvedModel ?? withoutWindow(allowed);
    }
    const id = engine === 'claude' ? target : engineModelId(target);
    if (!id || (engine === 'claude' && ALIAS.test(withoutWindow(id)))) return base;
    const name = nameOf(target, list);
    return { ...base, id, ...(name ? { name } : {}) };
}

export function ranView(ran: RanModel | null, configured: ModelView, list: ModelInfo[]): ChatModelView['ran'] {
    if (!ran || !ran.id || PICKS.test(ran.id)) return null;
    const plain = plainId(ran.id);
    const name = nameOf(ran.engine === 'claude' ? plain : `${ran.engine}:${ran.id}`, list);
    const differs = !!configured.id && (plainId(configured.id) !== plain || provider(ran.engine) !== configured.provider);
    return { provider: provider(ran.engine), id: ran.id, ...(name ? { name } : {}), ...(ran.insteadOf ? { insteadOf: ran.insteadOf } : {}), ...(differs ? { differs } : {}) };
}

/**
 * A bot's models. Chats: those working, those with a model reported since the backend started, and `always` (the lead's
 * chat with the assistants). Nothing is known here about the chats of another machine.
 */
export function botModels(bot: Bot, o: {
    list: ModelInfo[]; here: boolean; subscription: boolean; always?: string;
    session: (chatId: string) => SessionModel | undefined; busy: (chatId: string) => boolean;
}): BotModels {
    const configured = configuredModel(bot.model || 'default', bot.folder, o.list, o.here, o.subscription);
    const all = [{ id: bot.id, title: 'main chat', model: undefined as string | undefined }, ...(bot.conversations ?? []).filter((c) => !c.archived).map((c, i) => ({ id: `${bot.id}~${c.id}`, title: c.title || `untitled chat ${i + 1}`, model: c.model }))];
    const chats = all.flatMap((c) => {
        const ran = o.session(c.id)?.ran ?? null;
        const busy = o.busy(c.id);
        if (!ran && !busy && c.id !== o.always) return [];
        const own = c.model ? configuredModel(c.model, bot.folder, o.list, o.here, o.subscription) : configured;
        return [{ chat: c.id, title: c.title, state: busy ? 'working' as const : 'idle' as const, configured: own, ran: ranView(ran, own, o.list) }];
    });
    return { configured, chats };
}

/** "Anthropic (Claude Code), Claude Fable 5.2, id claude-fable-5-2"; for a Langdock model of Anthropic's the same with Langdock. */
export function modelLine(v: ModelView): string {
    return `${v.provider}, ${v.id ? `${v.name ? `${v.name}, ` : 'model name unknown, '}id ${v.id}` : `model id unknown${v.setting ? ` (set to "${v.setting}")` : ''}`}`;
}

export function ranLine(c: ChatModelView): string {
    if (!c.ran) return 'model really used: unknown';
    const why = c.ran.insteadOf ? `, a fallback: the engine switched from ${c.ran.insteadOf}` : c.ran.differs ? ', not the configured model' : '';
    return `${c.state === 'working' ? 'runs on' : 'last ran on'} ${modelLine(c.ran)}${why}`;
}

/** The same for a bot's get_settings, as JSON with "unknown" written out. */
export function modelsJson(m: BotModels): string {
    const view = (v: ModelView) => ({ provider: v.provider, ...(v.setting ? { setting: v.setting } : {}), name: v.name ?? 'unknown', id: v.id ?? 'unknown' });
    return JSON.stringify({
        configured: view(m.configured),
        chats: m.chats.map((c) => ({
            chat: c.chat, title: c.title, state: c.state, configured: view(c.configured),
            really_used: c.ran ? { ...view(c.ran), ...(c.ran.insteadOf ? { fallback_from: c.ran.insteadOf } : {}), ...(c.ran.differs ? { differs_from_configured: true } : {}) } : 'unknown',
        })),
    });
}

/** The engine a Claude process answers for: Langdock's Claude models run on Claude Code too. */
export const claudeEngineOf = (choice: string): Engine => (langdockOnClaude(choice) ? 'langdock' : 'claude');
