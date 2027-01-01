// The approval cards of routines that wait for the user (wish of the user, 2026-12-28): a routine that came from a
// folder's routines.md as new or with a new check (Routine.pending) shows a card in its bot's chat. The cards are not
// stored: they are worked out from the waiting routines, so they are there again after a restart. A card's id holds the
// fingerprint of what it shows; when the routine changes, the old card's id no longer exists and cannot approve the new text.
import { createHash } from 'node:crypto';
import { locale, t } from './i18n.ts';
import { nextRun } from './cron.ts';
import { readJson, writeJson } from './store.ts';
import type { Approval, Bot, Routine } from '../../shared/protocol.ts';

/** `tool` of these cards; the prefix keeps "always allow" away (webapp queue.js). */
export const ROUTINE_APPROVAL_TOOL = 'openfolk_routine_approval';
/** Cards already told by push, by their id, so a restart does not tell them again. */
const TOLD_FILE = 'routine-cards.json';

/** What the user approves: everything of the routine but its switch, which they may set before and after. */
export function approvalVersion(r: Routine): string {
    const what = [
        r.pending ?? '', r.botId, r.name, r.cron, r.prompt, r.check ?? '', !!r.commandOnly, r.model ?? '', !!r.wake, !!r.notifySkipped, !!r.catchUp, !!r.retry,
        !!r.ownChat, r.resultUrl ?? '', r.trigger ? `${r.trigger.engine}-${r.trigger.event}` : '', r.hook ? `hook:${!!r.hook.payload}:${!!r.hook.signed}` : '',
        // only where set, so the cards that wait already keep their id
        ...(r.checkVault ? [`vault:${r.checkVault.join()}`] : []),
        ...(r.keepModel ? ['keepModel'] : []),
        ...(r.chat ? [`chat:${r.chat}`] : []),
    ];
    return createHash('sha256').update(JSON.stringify(what)).digest('hex').slice(0, 16);
}

/** The user said no to exactly this version; a change asks again. */
export const isDeclined = (r: Routine): boolean => !!r.pending && !!r.declined && r.declined === approvalVersion(r);

export const cardId = (r: Routine): string => `routine:${r.id}:${approvalVersion(r)}`;

function next(r: Routine): string {
    try {
        const at = r.cron ? nextRun(r.cron, new Date()) : null;
        return at ? at.toLocaleString(locale(), { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    } catch {
        return '';
    }
}

/** The card of a waiting routine, everything word for word; null when none is due. `machine` takes the answer, `runsOn` runs the routine. */
export function routineCard(r: Routine, bot: Pick<Bot, 'id'>, machine: string, runsOn: string, redact: (text: string) => string): Approval | null {
    if (!r.pending || isDeclined(r)) return null;
    const at = next(r);
    const lines = [
        t(r.pending === 'check' ? 'routineCard.newCheck' : 'routineCard.new'),
        ...(r.cron ? [t('routineCard.schedule', { cron: r.cron }) + (at ? ` · ${t('routineCard.next', { time: at })}` : '')] : []),
        ...(r.trigger ? [t('routineCard.trigger', { trigger: `${r.trigger.engine}-${r.trigger.event}` })] : []),
        ...(r.hook ? [t('routineCard.hook')] : []),
        ...(r.enabled ? [] : [t('routineCard.paused')]),
        ...(r.wake ? [t('routineCard.wake')] : []),
        ...(r.model ? [t('routineCard.model', { model: r.model })] : []),
        ...(r.resultUrl ? [t('routineCard.result', { url: r.resultUrl })] : []),
    ];
    const check = r.check ? `\n\n${t(r.commandOnly ? 'routineCard.command' : 'routineCard.check', { machine: runsOn.toUpperCase() })}\n${r.check}${r.checkVault ? `\n${t('routineCard.checkVault', { names: r.checkVault.join(', ') || t('routineCard.checkVaultNone') })}` : ''}` : '';
    const prompt = r.prompt ? `\n\n${t(r.commandOnly ? 'routineCard.promptOnFailure' : 'routineCard.prompt')}\n${r.prompt}` : '';
    return {
        id: cardId(r), chatId: bot.id, botId: bot.id, kind: 'tool', tool: ROUTINE_APPROVAL_TOOL,
        summary: redact(t('routineCard.title', { name: r.name })), detail: redact(`${lines.join('\n')}${check}${prompt}`), ts: r.updatedAt, machine, routineId: r.id,
    };
}

/** The cards not told yet; they count as told from now on, and those that are gone are forgotten. */
export function untold(cards: Approval[]): Approval[] {
    const told = readJson<string[]>(TOLD_FILE, []);
    const fresh = cards.filter((c) => !told.includes(c.id));
    const ids = cards.map((c) => c.id);
    if (fresh.length || told.some((id) => !ids.includes(id))) writeJson(TOLD_FILE, ids);
    return fresh;
}
