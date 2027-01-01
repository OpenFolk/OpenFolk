/* OpenFolk web app: answering a bot's question from its notification (wish of the user, 2026-12-30). A button of the
   notification (sw.js) opens the app with the question's id and the option; the answer goes out as soon as the machine
   lists the question as open. Only a single question with a single choice is answered this way, never an approval. */
import { state, toast } from './core.js';
import { t } from './i18n.js';
import { answerApproval } from './answers.js';
import { ADVICE } from './ask-tools.js';

/** Not found among the open questions this long after the tap: answered elsewhere, or its machine sleeps. */
const WAIT_MS = 60_000;

/** @type {{ id: string, option: number, until: number } | null} */
let wanted = null;

/** The answer in the address of a tapped notification. @param {string} url */
export function takePushAnswer(url) {
    const at = new URL(url, location.href);
    const id = at.searchParams.get('answer');
    const option = Number(at.searchParams.get('option') ?? NaN);
    if (!id || !Number.isInteger(option) || option < 0) return;
    wanted = { id, option, until: Date.now() + WAIT_MS };
    // a reload must not answer again
    const here = new URL(location.href);
    if (here.searchParams.has('answer')) {
        here.searchParams.delete('answer');
        here.searchParams.delete('option');
        history.replaceState(history.state, '', here);
    }
    answerFromPush();
}

/** A machine sent its open questions. */
export function answerFromPush() {
    if (!wanted) return;
    if (Date.now() > wanted.until) { wanted = null; return; }
    const a = state.approvals[wanted.id];
    if (!a) return;
    const q = a.kind === 'question' && a.questions?.length === 1 ? a.questions[0] : null;
    const o = q && !q.multiSelect ? q.options[wanted.option] : null;
    wanted = null;
    if (!q || !o) return;
    answerApproval({ type: 'approval_reply', id: a.id, allow: true, answers: { [q.question]: o.label } }, a.machine);
    toast(t('question.pushAnswered', { answer: o.label.replace(ADVICE, '') }), 4000);
}
