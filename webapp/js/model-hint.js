/* OpenFolk web app: "a smaller model would likely do" (plan 2026-11-28-modellvorschlag-token-sparen.md). Only a
   suggestion with "Switch" and "Do not suggest again", never a switch by itself. Worked out from what the backends
   counted (usage.ts: light turns per model, a routine's last runs); the figures are the engines' own, never estimated. */
import { node, state } from './core.js';
import { t } from './i18n.js';
import { modelsOf, responsibleMachine, send } from './e2e.js';
import { engineOfModel, modelDisplay, smallerModel } from './menus.js';

/** A bot: this many turns this month on its model, this share of them light. */
export const BOT_MIN_TURNS = 20;
export const BOT_LIGHT_SHARE = 0.8;
/** A routine: its last runs on the same model, all fine and with less output than this. */
export const ROUTINE_RUNS = 5;
export const ROUTINE_OUTPUT_TOKENS = 1500;

/**
 * The bot's hint from its usage of the month: { from, to } or null.
 * @param {{ id: string, model: string, machine?: string, modelHintOff?: string }} b
 * @param {{ models?: Record<string, { turns: number, light: number }> } | undefined} usage
 */
export function botHint(b, usage) {
    const x = usage && usage.models && usage.models[b.model];
    if (!x || x.turns < BOT_MIN_TURNS || x.light < x.turns * BOT_LIGHT_SHARE || b.modelHintOff === b.model) return null;
    const to = smallerModel(b.model, modelsOf(responsibleMachine(b)));
    return to ? { from: b.model, to } : null;
}

/** The model a routine runs on: its own within the bot's engine, else the bot's (runModel in local/src/routines.ts). */
export function routineRunModel(r, b) {
    return r.model && engineOfModel(r.model) === engineOfModel(b.model) ? r.model : b.model;
}

/** A routine's hint from its last runs: { from, to, costUsd } or null. */
export function routineHint(r, b) {
    const from = routineRunModel(r, b);
    if (r.modelHintOff === from) return null;
    const runs = (r.runs || []).filter((x) => x.status !== 'running' && x.status !== 'missed').slice(0, ROUTINE_RUNS);
    const short = (x) => x.model === from && x.status === 'ok' && x.usage && x.usage.outputTokens !== undefined && x.usage.outputTokens < ROUTINE_OUTPUT_TOKENS;
    if (runs.length < ROUTINE_RUNS || !runs.every(short)) return null;
    const to = smallerModel(from, modelsOf(responsibleMachine(b)));
    return to ? { from, to, costUsd: runs.reduce((sum, x) => sum + (x.usage.costUsd || 0), 0) } : null;
}

/** Whether the engine runs on a plan (Claude or ChatGPT subscription): a smaller model spares its limits, not money. */
function onPlan(model) {
    const a = state.accounts || {};
    const engine = engineOfModel(model);
    if (engine === 'claude') return !!a.claude && a.claude.apiKeySource === 'none';
    if (engine === 'codex') return !!a.codex && !!a.codex.subscription;
    return false;
}

/**
 * The hint as a block: why, what it spares, "Switch to …" and "Do not suggest again".
 * @param {'bot' | 'routine'} kind
 * @param {{ from: string, to: string }} hint
 * @param {number | undefined} costUsd what the work on `from` cost so far (month or last runs), as reported
 * @param {{ switchTo: () => void, off: () => void }} act
 */
export function hintBlock(kind, hint, costUsd, act) {
    const to = modelDisplay(hint.to, state.models);
    const from = modelDisplay(hint.from, state.models);
    const box = node('div', 'model-hint');
    box.dataset.to = hint.to;
    const why = t(kind === 'bot' ? 'modelHint.bot' : 'modelHint.routine', { to, runs: ROUTINE_RUNS });
    const spare = onPlan(hint.from) ? t('modelHint.plan')
        : costUsd ? t(kind === 'bot' ? 'modelHint.costMonth' : 'modelHint.costRuns', { cost: costUsd.toFixed(2), from, runs: ROUTINE_RUNS }) : '';
    box.append(node('p', '', spare ? `${why} ${spare}` : why));
    const actions = node('div', 'r-actions');
    const button = (text, action, run) => {
        const k = node('button', 'btn small', text);
        k.type = 'button';
        k.dataset.action = action;
        k.addEventListener('click', (ev) => {
            ev.stopPropagation();
            run();
        });
        actions.append(k);
    };
    button(t('modelHint.switch', { to }), 'switch', act.switchTo);
    button(t('modelHint.off'), 'off', act.off);
    box.append(actions);
    return box;
}

/** The bot's hint with its actions: the model as in the chat menu (a line in the chat), or declined for this model. */
export function botHintBlock(b, usage) {
    const hint = botHint(b, usage);
    if (!hint) return null;
    const machine = responsibleMachine(b) || undefined;
    return hintBlock('bot', hint, usage.costUsd, {
        switchTo: () => send({ type: 'model', chatId: b.id, model: hint.to }, machine),
        off: () => send({ type: 'model_hint_off', botId: b.id, model: hint.from }, machine),
    });
}

/** The routine's hint with its actions: its own model, or declined for the model it runs on. */
export function routineHintBlock(r, b) {
    const hint = routineHint(r, b);
    if (!hint) return null;
    const machine = responsibleMachine(b) || undefined;
    return hintBlock('routine', hint, hint.costUsd, {
        switchTo: () => send({ type: 'routine_save', routine: { id: r.id, botId: r.botId, name: r.name, cron: r.cron, prompt: r.prompt, enabled: r.enabled, wake: !!r.wake, model: hint.to } }, machine),
        off: () => send({ type: 'model_hint_off', botId: b.id, routineId: r.id, model: hint.from }, machine),
    });
}
