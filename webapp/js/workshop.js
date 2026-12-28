// @ts-check
/**
 * The workshop in the marketplace tab: the agents being built on a machine of the user's (local/src/workshop.ts), above
 * the examples. Only the machine's owner has it; the backend says so in backend_status. An agent's page shows how far
 * it is and holds the user's three moves: test it, approve it, send it back.
 */
import { $, node, state } from './core.js';
import { i18n, t } from './i18n.js';
import { send } from './e2e.js';
import { alertDialog } from './dialogs.js';
import { openChat } from './chat.js';
import { renderMarketPage } from './market.js';
import { showWorkshopPreview } from './packages.js';

/** @typedef {import('../../shared/protocol.ts').WorkshopAgent} WorkshopAgent */
/** @typedef {WorkshopAgent & { machine: string, folder: string }} Built */

/** The last answer per machine. @type {Map<string, { folder: string, agents: WorkshopAgent[], message: string }>} */
const lists = new Map();
/** The agent whose page is open: machine and id. @type {{ machine: string, id: string } | null} */
let open = null;
/** The note being written, kept over a redraw. */
let note = '';
/** The agent being prepared for a test, '' = none. */
let preparing = '';

const ORDER = { review: 0, building: 1, planned: 2, approved: 3 };
const machines = () => state.online.filter((m) => state.backendPerMachine[m]?.workshop);
/** @returns {Built[]} */
const all = () => machines().flatMap((m) => (lists.get(m)?.agents ?? []).map((a) => ({ ...a, machine: m, folder: lists.get(m)?.folder ?? '' })))
    .sort((a, b) => ORDER[a.stage] - ORDER[b.stage] || a.name.localeCompare(b.name));

export function askWorkshop() {
    for (const m of machines()) send({ type: 'workshop' }, m);
}

export const openWorkshopAgent = () => (open && all().find((a) => a.machine === open?.machine && a.id === open?.id)) || null;

export function closeWorkshopAgent() {
    open = null;
    note = '';
}

function redraw() {
    const page = $('git-page');
    if (!page.hidden && page.dataset.page === 'market') renderMarketPage();
}

export function receiveWorkshop(f) {
    const before = lists.get(f.machine);
    lists.set(f.machine, { folder: f.folder ?? before?.folder ?? '', agents: f.agents ?? before?.agents ?? [], message: f.agents ? '' : f.message || '' });
    // a decision that was not taken comes with the list as it is now
    if (!f.ok && f.agents) void alertDialog(f.message);
    redraw();
}

export function receiveWorkshopStaged(f) {
    if (preparing !== f.agent) return;
    preparing = '';
    redraw();
    if (f.ok) showWorkshopPreview(f.preview, f.machine);
    else void alertDialog([f.message, ...(f.errors || [])].join('\n'));
}

const date = (iso) => new Date(iso).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
const stageBadge = (a) => node('span', `workshop-stage ${a.stage}`, t(`workshop.stage.${a.stage}`));

function face(a, cls) {
    if (!a.avatar) return node('span', `${cls} workshop-face`, (a.name[0] || '?').toUpperCase());
    const img = /** @type {HTMLImageElement} */ (node('img', cls));
    img.src = a.avatar;
    img.alt = '';
    return img;
}

/** The block above the examples; nothing on an account without a workshop. */
export function workshopSection() {
    const from = machines();
    if (!from.length) return [];
    const box = node('section', 'workshop');
    const line = node('div', 'market-intro-line');
    line.append(node('strong', '', t('workshop.title')));
    box.append(line, node('p', 'hint', t('workshop.hint')));
    const agents = all();
    for (const m of from) if (lists.get(m)?.message) box.append(node('p', 'error', lists.get(m)?.message));
    if (!agents.length) {
        if (from.some((m) => !lists.has(m))) box.append(node('p', 'hint', t('workshop.loading')));
        else if (!from.some((m) => lists.get(m)?.message)) box.append(node('p', 'hint', t('workshop.empty')));
        return [box];
    }
    const count = (s) => agents.filter((a) => a.stage === s).length;
    box.append(node('p', 'workshop-summary', t('workshop.summary', { review: count('review'), building: count('building'), approved: count('approved') })));
    const grid = node('div', 'market-grid');
    for (const a of agents) {
        const card = /** @type {HTMLButtonElement} */ (node('button', 'market-card'));
        card.type = 'button';
        card.dataset.workshop = a.id;
        const body = node('div', 'market-card-body');
        body.append(node('strong', 'market-name', a.name), node('span', 'market-role', a.role));
        if (a.steps.length) body.append(node('span', 'market-headline', t('workshop.progress', { done: a.steps.filter((s) => s.done).length, total: a.steps.length })));
        body.append(stageBadge(a));
        card.append(face(a, 'market-photo'), body);
        card.addEventListener('click', () => {
            open = { machine: a.machine, id: a.id };
            note = '';
            renderMarketPage();
            $('market-page').scrollTop = 0;
            send({ type: 'workshop' }, a.machine);
        });
        grid.append(card);
    }
    box.append(grid);
    return [box];
}

function section(title, ...content) {
    const s = node('section', 'market-section');
    s.append(node('h3', '', title), ...content);
    return s;
}

function list(tag, items) {
    const l = node(tag);
    for (const x of items) l.append(node('li', '', x));
    return l;
}

function button(cls, label, onClick) {
    const b = /** @type {HTMLButtonElement} */ (node('button', cls, label));
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
}

/** @param {Built} a */
export function renderWorkshopAgent(a) {
    const cv = node('div', 'market-cv workshop-detail');
    const side = node('aside', 'market-cv-side');
    side.append(face(a, 'market-cv-photo'), node('div', 'market-cv-name', a.name), node('div', 'market-cv-role', a.role), stageBadge(a));
    const facts = node('dl', 'market-facts');
    for (const [k, v] of [['license', a.license], ['engines', a.engines?.join(', ')], ['skills', a.skills?.join(', ')], ['updated', a.updatedAt && date(a.updatedAt)], ['folder', `${a.folder}/${a.id}`]]) {
        if (v) facts.append(node('dt', '', t(`workshop.${k}`)), node('dd', '', v));
    }
    side.append(facts);

    const main = node('div', 'market-cv-main');
    const actions = node('div', 'market-actions');
    if (a.fingerprint) {
        const tested = state.bots.filter((b) => b.package?.source === `workshop:${a.id}`);
        for (const b of tested) actions.append(button('btn', t('workshop.openTest', { name: b.name }), () => openChat(b.id)));
        const test = button('btn', t(preparing === a.id ? 'workshop.preparing' : tested.length ? 'workshop.testAgain' : 'workshop.test'), () => {
            preparing = a.id;
            send({ type: 'workshop_test', agent: a.id }, a.machine);
            redraw();
        });
        test.dataset.act = 'test';
        test.disabled = preparing === a.id || a.errors.length > 0;
        actions.append(test, node('p', 'hint', t('workshop.testHint')));
    }
    const decide = (decision, more = {}) => send({ type: 'workshop_decide', agent: a.id, decision, ...more }, a.machine);
    if (a.stage === 'approved') {
        actions.append(node('p', '', t('workshop.approved', { date: date(a.approvedAt) })), button('btn', t('workshop.withdraw'), () => decide('withdraw')));
    } else if (a.fingerprint) {
        const blocked = a.errors.length + a.findings.length > 0;
        const approve = button('primary', t('workshop.approve'), () => decide('approve', { fingerprint: a.fingerprint }));
        approve.dataset.act = 'approve';
        approve.disabled = a.stage !== 'review' || blocked;
        actions.append(approve, node('p', 'hint', t(blocked ? 'workshop.blocked' : a.stage === 'review' ? 'workshop.approveHint' : 'workshop.notReview')));
    }
    main.append(actions);
    if (a.changed) main.append(node('p', 'error', t('workshop.changed')));
    if (a.errors.length) main.append(section(t('workshop.errors'), list('ul', a.errors)));
    if (a.findings.length) main.append(section(t('workshop.findings'), list('ul', a.findings)));
    if (a.tests.length) main.append(section(t('workshop.tests'), list('ol', a.tests)));
    if (a.steps.length) {
        const steps = node('ul', 'workshop-steps');
        for (const s of a.steps) steps.append(node('li', s.done ? 'done' : '', s.title));
        main.append(section(t('workshop.steps'), steps));
    }
    if (a.note) main.append(section(t('workshop.note'), node('p', '', a.note)));
    if (a.setup) main.append(section(t('workshop.setup'), node('p', '', a.setup)));
    if (a.feedback) main.append(section(t('workshop.feedback', { date: date(a.feedback.at) }), node('p', '', a.feedback.text)));
    if (a.stage === 'review' || a.stage === 'approved') {
        const box = node('div', 'workshop-return');
        const field = /** @type {HTMLTextAreaElement} */ (node('textarea'));
        field.maxLength = 4000;
        field.placeholder = t('workshop.returnPlaceholder');
        field.setAttribute('aria-label', t('workshop.returnLabel'));
        field.value = note;
        const back = button('btn', t('workshop.return'), () => {
            decide('return', { note: note.trim() });
            note = '';
        });
        back.dataset.act = 'return';
        back.disabled = !note.trim();
        field.addEventListener('input', () => {
            note = field.value;
            back.disabled = !note.trim();
        });
        box.append(field, back);
        main.append(section(t('workshop.returnLabel'), box));
    }
    cv.append(side, main);
    return [cv];
}
