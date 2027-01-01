/* OpenFolk web app: the approval card, built like the question card (ask-card.js; wish of the user, 2026-12-30): the answers
   are a list, each with what it leads to, the same in the chat, on the tab "Tasks" and on a mission's page. An approval stays a security prompt:
   the step and its warning are always in sight, nothing is recommended, and it cannot be put off or passed on. */
import { node, state } from './core.js';
import { t } from './i18n.js';
import { fillAvatar, isGroup, senderName } from './e2e.js';
import { answerApproval, isAnswering, showAnswer } from './answers.js';
import { applyAccountCard, applyAccountChange } from './accounts.js';
import { browserAllowed, showBrowserOf } from './browser-view.js';
import { button, headOf, optionButton, speakable } from './ask-card.js';
import { canRecord } from './voice.js';
import { cronText } from './editors.js';
import { markAccent } from './bot-accent.js';

/** Notes typed on approvals not answered yet, by approval: a card can be on screen more than once. @type {Map<string, string>} */
const notes = new Map();

/** The approval is answered or gone. @param {string} id */
export const dropNote = (id) => { notes.delete(id); };

/** A bot proposing working instructions (#62), settings, an account or a change of one's own: taken over or not, nothing to remember. */
const PROPOSALS = ['openfolk_profile_proposal', 'openfolk_settings_proposal', 'openfolk_account_proposal', 'openfolk_account_change'];

/** When the routine of an approval runs, in words ('' = none or not known yet). @param {any} a */
function scheduleOf(a) {
    const cron = a.routineId && state.routines.find((r) => r.id === a.routineId)?.cron;
    return cron && cronText(cron) !== cron ? cronText(cron) : '';
}

/** What a card shows of its approval: the same again leaves the card alone. @param {any} a */
export const approvalLooks = (a) => JSON.stringify([a.summary, a.detail, a.risk, a.from, a.mission, a.rememberable, scheduleOf(a)]);

/** The answers in their order: words, what it leads to, the fields of the reply. @param {any} a @returns {{ label: string, hint: string, cls?: string, frame: any }[]} */
function answersOf(a) {
    const name = senderName(a.botId);
    if (PROPOSALS.includes(a.tool)) return [
        { label: t('approval.apply'), hint: t('approval.hint.apply'), frame: { allow: true } },
        { label: t('approval.notNow'), hint: t('approval.hint.notNow'), frame: { allow: false } },
    ];
    if (a.routineId) return [
        { label: t('approval.allow'), hint: t('approval.hint.allowRoutine'), frame: { allow: true } },
        { label: t('approval.deny'), hint: t('approval.hint.denyRoutine'), cls: 'danger', frame: { allow: false } },
    ];
    // A foreign MCP tool asks through the backend's policy, which only Bot.allowedTools satisfies: a rule of Claude Code
    // ("Always allow") would not stop the next card, so the choices are the tool or its whole server for this bot
    const server = a.rememberable ? (a.tool.split('__')[1] || '') : '';
    // OpenFolk's own cards (hosting, a routine's check), a mission's and a plan's ask every time: nothing to allow for good
    const everyTime = a.missionId || a.tool.startsWith('openfolk_') || a.tool === 'ExitPlanMode';
    return [
        { label: t('approval.allow'), hint: t('approval.hint.allow'), frame: { allow: true } },
        ...(a.rememberable ? [
            { label: t('approval.alwaysBot'), hint: t('approval.hint.alwaysBot', { name }), frame: { allow: true, remember: true } },
            { label: t('approval.alwaysServer', { server }), hint: t('approval.hint.alwaysServer', { name, server }), frame: { allow: true, remember: true, server: true } },
        ] : everyTime ? [] : [{ label: t('approval.alwaysAllow'), hint: t('approval.hint.alwaysAllow'), frame: { allow: true, always: true } }]),
        { label: t('approval.deny'), hint: t(a.missionId ? 'approval.hint.denyMission' : 'approval.hint.deny', { name }), cls: 'danger', frame: { allow: false } },
    ];
}

/**
 * The card of an approval. `toChat` (outside its chat): the way there or to its mission, `label` names it.
 * @param {any} a @param {{ toChat?: () => void, label?: string, inChat?: boolean, toBot?: (id: string) => void }} [how]
 */
export function approvalCard(a, { toChat, label = a.missionId ? t('missions.open') : undefined, inChat = !toChat, toBot } = {}) {
    const k = node('div', 'approval');
    k.dataset.approval = a.id;
    markAccent(k, a.botId);
    k.appendChild(headOf(a.botId, toChat, { label, toBot, ts: inChat ? undefined : a.ts, ...(a.missionId ? {} : { asks: 'approval.wants' }) }));
    // outside the mission's own chat: which mission it is about, on the mission's page since when it waits
    if (a.mission) k.appendChild(node('p', 'approval-late', a.mission));
    k.appendChild(node('p', 'approval-what', a.summary));
    // a routine that waits (routine-cards.ts): when it runs, in words
    const schedule = scheduleOf(a);
    if (schedule) k.appendChild(node('p', 'approval-late', schedule));
    if (a.from) k.appendChild(node('p', 'approval-late', t('approval.askedBy', { name: senderName(a.from) })));
    // one warning line for the kind of risk (#58): cannot be undone, leaves this machine, changes sign-in or security
    if (a.risk === 'irreversible' || a.risk === 'leaves' || a.risk === 'security') {
        const warn = node('p', `approval-risk ${a.risk}`);
        warn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/></svg>';
        warn.append(node('span', '', t(`approval.risk.${a.risk}`)));
        k.appendChild(warn);
    }
    // a message or a card to a person: prose to read to the end, not a command line
    if (a.tool === 'openfolk_person_message') k.classList.add('prose');
    const proposal = PROPOSALS.includes(a.tool);
    // a mission's detail and a routine's text are prose too
    if (proposal || a.missionId || a.routineId) k.classList.add('proposal');
    if (a.detail) k.appendChild(node('pre', '', a.detail));
    // the new picture of the account, as others will see it
    if (a.accountChange?.avatar) {
        const picture = node('div', 'avatar large approval-picture');
        fillAvatar(picture, a.accountChange, a.accountChange.id, true);
        k.appendChild(picture);
    }
    // the bot's browser tool waits: a look at the page before deciding, or the step done by hand (wish of the user, 2026-12-06)
    if (typeof a.tool === 'string' && a.tool.startsWith('mcp__playwright__') && browserAllowed()) {
        k.appendChild(button(t('browser.look'), 'btn approval-browser', () => showBrowserOf(isGroup(a.chatId) ? a.botId : a.chatId || a.botId)));
    }

    const noted = !proposal && !a.routineId;
    const reply = (/** @type {any} */ frame) => {
        const message = (noted && notes.get(a.id)?.trim()) || undefined;
        notes.delete(a.id);
        const out = (/** @type {any} */ f) => answerApproval(f, a.machine, inChat ? k : null);
        if (a.account && frame.allow) {
            k.classList.add('sent');
            applyAccountCard(a, out);
            return;
        }
        if (a.accountChange && frame.allow) {
            k.classList.add('sent');
            applyAccountChange(a, out);
            return;
        }
        out({ ...(a.missionId ? { type: 'mission_approval_reply', missionId: a.missionId } : { type: 'approval_reply' }), id: a.id, message, ...frame });
    };
    const options = node('div', 'options');
    answersOf(a).forEach((x, i) => {
        options.appendChild(optionButton({ id: String.fromCharCode(65 + i), label: x.label, hint: x.hint }, x.cls || '', () => reply(x.frame)));
    });
    k.appendChild(options);

    if (noted) {
        const field = /** @type {HTMLInputElement} */ (node('input', 'free'));
        field.placeholder = t(a.missionId ? 'missions.approvalNote' : 'approval.reason');
        if (a.missionId) field.maxLength = 1000;
        field.value = notes.get(a.id) || '';
        k.appendChild(inChat && canRecord() ? speakable(field) : field);
        // an approval cannot carry the note into the step itself (#140): said once something is typed
        const after = a.missionId ? null : node('p', 'approval-late approval-note', t('approval.noteAfter', { name: senderName(a.botId) }));
        const follow = () => { if (after) after.hidden = !field.value.trim(); };
        follow();
        if (after) k.appendChild(after);
        // the machine's transcript comes as an input event too
        field.addEventListener('input', () => {
            notes.set(a.id, field.value);
            follow();
            for (const other of document.querySelectorAll(`.approval[data-approval="${CSS.escape(a.id)}"] input.free`)) {
                const f = /** @type {HTMLInputElement} */ (other);
                // each copy follows with its own line; equal text ends the round
                if (f !== field && f.value !== field.value) {
                    f.value = field.value;
                    f.dispatchEvent(new Event('input'));
                }
            }
        });
    }
    if (isAnswering(a.id)) showAnswer(a.id, k);
    return k;
}
