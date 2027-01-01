/* OpenFolk web app: the questions of the first steps after the sign-in to an AI provider: Node.js with npm, voice
   messages and the bots' browser automation, each with what it is good for, a button to set it up and "Later"
   (wish of the user, 2026-12-30). The backend of a new installation says which are open (MachineSettings.setupQuestions);
   the same three stay in the settings of the machine. */
import { t } from './i18n.js';
import { node, state } from './core.js';
import { send, upper } from './e2e.js';
import { automationText, nodeText, voiceText } from './settings.js';

/**
 * Per question: its state on the machine (null = not possible there), the line about it and the frame that sets it up.
 * The texts as calls: settings.js is not loaded yet when this module is (they import each other in a circle).
 */
const QUESTIONS = {
    node: { of: (ms) => ms.node, text: (s) => nodeText(s), frame: 'node_setup' },
    voice: { of: (ms) => (ms.voice?.state === 'unavailable' ? null : ms.voice), text: (s) => voiceText(s), frame: 'voice_setup' },
    browser: { of: (ms) => (ms.offers?.browser === false ? null : ms.browserAutomation), text: (s) => automationText(s), frame: 'browser_automation_setup' },
};

/** The open questions of a machine with their states; ready ones stay listed, ticked, while another is open. */
function questionsOf(machine) {
    const ms = state.machineSettings[machine];
    const asked = ms?.settings?.setupQuestions;
    if (!Array.isArray(asked)) return [];
    return Object.keys(QUESTIONS).filter((q) => asked.includes(q)).map((q) => ({ q, setup: QUESTIONS[q].of(ms) })).filter((x) => x.setup);
}

/**
 * The card with the questions of the first connected machine that has open ones; null when nothing is left to ask. Also
 * with bots there: whoever creates the first one while something installs keeps the progress in sight.
 * @returns {HTMLElement | null}
 */
export function setupQuestionsCard() {
    const machine = state.online.find((m) => questionsOf(m).some((x) => x.setup.state !== 'ready'));
    if (!machine) return null;
    const card = node('div', 'welcome-body setup-questions');
    card.append(node('strong', '', t('setupQuestions.title')), node('span', '', t('setupQuestions.intro', { machine: upper(machine) })));
    const list = node('ul', 'welcome-steps');
    for (const { q, setup } of questionsOf(machine)) list.append(questionRow(machine, q, setup));
    card.append(list);
    return card;
}

/** @param {string} machine @param {string} q @param {{ state: string, detail?: string }} setup */
function questionRow(machine, q, setup) {
    const done = setup.state === 'ready';
    const row = node('li', done ? 'done' : '');
    row.dataset.question = q;
    const mark = node('span', 'welcome-mark', done ? '✓' : '');
    mark.setAttribute('aria-hidden', 'true');
    const body = node('div', 'welcome-body');
    body.append(node('strong', '', t(`setupQuestions.${q}`)));
    row.append(mark, body);
    if (done) {
        body.append(node('span', '', t('setupQuestions.done')));
        return row;
    }
    body.append(node('span', '', t(`setupQuestions.${q}Why`)));
    if (setup.state === 'installing' || setup.state === 'failed') {
        const line = node('span', setup.state === 'failed' ? 'error' : 'setup-question-state', QUESTIONS[q].text(setup));
        line.setAttribute('role', 'status');
        body.append(line);
    }
    if (setup.state === 'installing') return row;
    const actions = node('div', 'setup-question-actions');
    const button = (cls, key, run) => {
        const b = /** @type {HTMLButtonElement} */ (node('button', cls, t(key)));
        b.type = 'button';
        // the names of the three pairs differ for a screen reader
        b.setAttribute('aria-label', `${t(key)}: ${t(`setupQuestions.${q}`)}`);
        b.addEventListener('click', () => {
            for (const x of actions.querySelectorAll('button')) x.disabled = true;
            run();
        });
        actions.append(b);
    };
    button('primary small', setup.state === 'failed' ? 'settings.voiceRetry' : 'setupQuestions.setUp', () => send({ type: QUESTIONS[q].frame }, machine));
    button('btn small', 'setupQuestions.later', () => {
        // from the state at the tap: another device may have answered one meanwhile
        const open = state.machineSettings[machine]?.settings?.setupQuestions || [];
        send({ type: 'machine_settings_save', settings: { setupQuestions: open.filter((x) => x !== q) } }, machine);
    });
    body.append(actions);
    return row;
}
