/*
 * OpenFolk web app: the team map, the chat list's bots drawn as an organisation chart (plan 2026-12-06). The user on
 * top; below, side by side, the lead of all bots (SharedSettings.lead) with the sections of the list and every running
 * mission with its own lead (Mission.supervisor), because a mission is a closed area of its own. A section can have a
 * lead (Category.lead) drawn above its bots, and other sections inside it (Category.parent, #139) hanging below it. The ring around a picture is the bot's state; it changes without the map
 * being drawn anew, which happens only when what it shows changes. Over it, the jobs the bots gave each other: a curved
 * line per pair, thicker the more jobs (counted by each machine for its own bots, job-stats.ts), and a dot travelling
 * along it while a job runs.
 */
import { t, tn } from './i18n.js';
import { TEAM_JOBS_KEY, el, node, state, storage } from './core.js';
import { bot, fillAvatar, openApprovals, send, upper } from './e2e.js';
import { categoriesAbove, categoriesIn, categoryPath, conversationsOf, parentCategory, setCategory, setCategoryParent, sortedCategories } from './connection.js';
import { openChat } from './chat.js';
import { openInfo, openNewBotIn } from './editors.js';
import { ICONS, menuButton, newCategory, openMissionsPage, showPage } from './menus.js';
import { openMission } from './missions.js';
import { chooseShared } from './settings.js';
import { openCategoryMenu, rowHead, showRowMenu } from './list.js';
import { openRoutinesPage } from './routine-plan.js';
import { askCareers, levelDots, levelsShown } from './career.js';
import { openRecap, renderRecapButton } from './recap.js';
import { runTime } from './editors.js';

/** Missions in these states no longer have a team on the map. */
const OVER = ['completed', 'failed', 'cancelled'];
const SVG = 'http://www.w3.org/2000/svg';
/** The target of the settings' entry "Missions". */
const MISSION_ICON = '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>';
const ZOOM_MIN = 0.2;
const ZOOM_MAX = 1.6;

/** null = fit to the width when the page opens; set by the user's zoom until the page is left. */
let zoom = null;
let scale = 1;
/** What the map showed when it was drawn last: drawn anew only when this changes. */
let drawn = '';
/** A phone: the sections wrap two by two and the grids keep to three columns, so the fitted map stays readable. */
const narrow = () => window.innerWidth <= 760;

const isOpen = () => !el.gitPage.hidden && el.gitPage.dataset.page === 'team';

/** Days the job lines look back; 0 = no lines. Kept on this device. */
let span = Number(storage.get(TEAM_JOBS_KEY) || '30');
/** host -> 'from>to' -> jobs, for `span` days, as the machines reported them. */
let stats = {};

function askJobStats() {
    stats = {};
    if (span) for (const m of state.online) send({ type: 'job_stats', days: span }, m);
}

/** A machine's job counts; an answer for another span than the one chosen now is late and dropped. */
export function receiveJobStats(f) {
    if (f.days !== span || !f.machine) return;
    stats[f.machine] = f.counts || {};
    refreshJobLines();
}

/** The running jobs changed or counts came: only the layer of the job lines is drawn anew. */
export function refreshJobLines() {
    if (isOpen()) drawJobs();
}

function renderSpanChoice() {
    for (const b of /** @type {NodeListOf<HTMLElement>} */ (el.teamJobsSpan.querySelectorAll('[data-span]'))) b.setAttribute('aria-checked', String(Number(b.dataset.span) === span));
}

export function openTeamPage() {
    zoom = null;
    drawn = '';
    showPage('team', false);
    el.gitSub.textContent = '';
    renderSpanChoice();
    askJobStats();
    askCareers();
    renderRecapButton();
    renderTeamMap();
    el.teamViewport.scrollTo(0, 0);
}

/** Something the map shows may have changed (the bots, the sections, the missions, the settings, a bot's state). */
export function refreshTeamMap() {
    if (isOpen()) renderTeamMap();
}

// ---------------------------------------------------------------- The model

/** A bot's state for the ring: waiting for an approval in one of its chats, working, an error, or nothing. */
function botStatus(id) {
    const b = bot(id);
    if ([id, ...(b ? conversationsOf(b) : [])].some((c) => openApprovals(c).length)) return 'waiting';
    const s = state.states[id];
    if (s === 'thinking' || s === 'waiting') return 'thinking';
    return s === 'error' ? 'error' : '';
}

/**
 * The map as data: the lead of all bots with its sections, and the running missions with their leads and teams. A bot
 * of a mission's team is drawn there only; the lead of all bots only on top of its branch.
 */
function teamModel() {
    const known = (id) => (id && state.bots.some((b) => b.id === id) ? id : '');
    const missions = (state.missions || []).filter((m) => !OVER.includes(m.status)).map((m) => ({
        id: m.id, name: m.name, lead: known(m.supervisor),
        members: (m.team || []).map((x) => x.botId).filter((id) => known(id) && id !== m.supervisor),
    }));
    const inMission = new Set(missions.flatMap((m) => [m.lead, ...m.members]).filter(Boolean));
    const lead = inMission.has(state.settings?.lead) ? '' : known(state.settings?.lead);
    const rest = state.bots.filter((b) => b.id !== lead && !inMission.has(b.id));
    // a section whose bots are all drawn in a mission leaves no empty box behind (#107); one empty anyway stays, the
    // map is where bots are added to it
    const away = (c) => {
        const own = state.bots.filter((b) => b.category === c.id);
        return own.length > 0 && own.every((b) => inMission.has(b.id));
    };
    const sectionsIn = (parent) => categoriesIn(parent).flatMap((c) => {
        const members = rest.filter((b) => b.category === c.id).map((b) => b.id);
        const inside = sectionsIn(c.id);
        if (away(c) && !inside.length) return [];
        return [{ id: c.id, name: c.name, lead: members.includes(c.lead) ? c.lead : '', members: members.filter((id) => id !== c.lead), inside }];
    });
    const sections = sectionsIn('');
    const loose = rest.filter((b) => !b.category || !state.categories.some((c) => c.id === b.category)).map((b) => b.id);
    if (loose.length) sections.push({ id: '', name: t('team.noSection'), lead: '', members: loose, inside: [] });
    // every section of the list, also an empty one: the map is where bots are added to it
    return { lead, sections: sections.filter((s) => s.id || s.members.length), missions };
}

/** Everything a node shows besides its state: a change of it draws the map anew. */
function signature(model) {
    const bots = state.bots.map((b) => [b.id, b.name, b.area || '', (b.avatar || '').length, b.machine || '', state.online.includes(b.machine)]);
    // the clock at a bot: how many routines it has and when the next one runs
    const routines = state.routines.map((r) => [r.botId, r.enabled && !r.pending ? r.nextRun || '' : '']);
    return JSON.stringify([model, bots, routines, levelsShown(), state.account?.name || '', (state.account?.avatar || '').length, narrow()]);
}

// ---------------------------------------------------------------- Drawing

export function renderTeamMap() {
    const model = teamModel();
    const sig = signature(model);
    if (sig !== drawn) {
        drawn = sig;
        draw(model);
    }
    for (const n of /** @type {NodeListOf<HTMLElement>} */ (el.teamCanvas.querySelectorAll('.team-node[data-bot]'))) markStatus(n);
}

function markStatus(n) {
    const s = botStatus(n.dataset.bot);
    for (const c of ['thinking', 'waiting', 'error']) n.classList.toggle(c, s === c);
    const ring = n.querySelector('.team-ring');
    if (ring) ring.title = s ? t(`team.state.${s}`) : '';
    // waiting: the number of open questions on the ring, as on the tiles of the list (wish of the user, 2026-12-14)
    const b = bot(n.dataset.bot || '');
    const open = s === 'waiting' && b ? [b.id, ...conversationsOf(b)].reduce((k, c) => k + openApprovals(c).length, 0) : 0;
    let badge = ring?.querySelector(':scope > .badge');
    if (open && ring) {
        if (!badge) ring.append(badge = node('span', 'badge'));
        if (badge.textContent !== String(open)) badge.textContent = String(open);
    } else badge?.remove();
}

function draw(model) {
    el.teamCanvas.classList.toggle('narrow', narrow());
    const multi = new Set(state.bots.map((b) => b.machine).filter(Boolean)).size > 1;
    const top = node('div', 'team-row team-top');
    top.append(youNode());
    const heads = node('div', 'team-row team-heads');
    heads.append(branch(model.lead ? botNode(model.lead, 'head', t('team.leadAll'), multi) : leadPlaceholder(),
        [...model.sections.map((s) => sectionTree(s, multi)), addSectionBox()], 'all'));
    for (const m of model.missions) {
        const head = m.lead ? botNode(m.lead, 'head', t('team.leadMission'), multi) : node('div', 'team-node head empty', t('team.mission'));
        // the team in a box marked as a mission, also while it has no members besides its lead
        heads.append(branch(head, [sectionBox({ id: '', name: m.name, lead: '', members: m.members, mission: m.id }, multi, 'mission')], 'mission'));
    }
    const lines = document.createElementNS(SVG, 'svg');
    lines.classList.add('team-lines');
    lines.setAttribute('aria-hidden', 'true');
    const jobs = document.createElementNS(SVG, 'svg');
    jobs.classList.add('team-jobs');
    el.teamCanvas.replaceChildren(lines, top, heads, jobs);
    if (!state.bots.length) el.teamCanvas.append(node('p', 'empty-small', t('team.empty')));
    drawLines(lines, top.firstElementChild, heads);
    // With a mouse a bot moves into another section by dragging it onto the section's box; a mission's bots belong to
    // the mission, not to a section
    if (canDrag.matches) for (const n of /** @type {NodeListOf<HTMLElement>} */ (el.teamCanvas.querySelectorAll('.team-node[data-bot]'))) n.draggable = movable(n);
    drawJobs();
    applyZoom();
}

/** One lead with the boxes below it. */
function branch(head, boxes, kind) {
    const b = node('div', `team-branch ${kind}`);
    const groups = node('div', 'team-groups');
    groups.append(...boxes);
    b.append(head, groups);
    return b;
}

function youNode() {
    const n = node('div', 'team-node head you');
    const ring = node('div', 'team-ring');
    const avatar = node('div', 'avatar team-avatar');
    // the own picture like a bot's; without one the sign of a person
    if (state.account?.avatar) fillAvatar(avatar, state.account, state.account.id);
    else avatar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>';
    ring.append(avatar);
    n.append(ring, node('strong', '', t('team.you')));
    if (state.account?.name) n.append(node('span', 'sub', state.account.name));
    return n;
}

/** No lead of all bots yet: a dashed place that chooses one. */
function leadPlaceholder() {
    const n = node('button', 'team-node head empty');
    n.type = 'button';
    const ring = node('div', 'team-ring');
    ring.append(node('div', 'avatar team-avatar'));
    n.append(ring, node('strong', '', t('team.setLead')), node('span', 'sub', t('team.leadAll')));
    n.addEventListener('click', (ev) => { ev.stopPropagation(); pickLead('', ev.clientX, ev.clientY); });
    return n;
}

/** A bot: picture in its state ring, name and field of work; `sub` under it for a lead. */
function botNode(id, cls, sub, multi) {
    const b = bot(id);
    const n = node('button', `team-node ${cls}`);
    n.type = 'button';
    n.dataset.bot = id;
    const ring = node('div', 'team-ring');
    const avatar = node('div', 'avatar team-avatar');
    fillAvatar(avatar, b, id);
    ring.append(avatar);
    const clock = routineClock(id);
    if (clock) ring.append(clock);
    n.append(ring, node('strong', '', b.name));
    if (sub) n.append(node('span', 'sub lead', sub));
    if (b.area) n.append(node('span', 'sub', b.area));
    // how far it has come (career.js), once a machine said so
    const level = levelsShown()[id];
    if (level) n.append(levelDots(level));
    if (multi && b.machine) {
        const m = node('span', 'team-machine', upper(b.machine));
        if (!state.online.includes(b.machine)) {
            n.classList.add('asleep');
            m.title = t('team.asleep', { machine: upper(b.machine) });
        }
        n.append(m);
    }
    n.title = b.role || b.name;
    markStatus(n);
    return n;
}

/** A small clock with the number of the bot's routines; a tap opens them in the plan of all routines (routine-plan.js). */
function routineClock(id) {
    const own = state.routines.filter((r) => r.botId === id);
    if (!own.length) return null;
    const k = node('span', 'team-routines');
    k.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    k.append(String(own.length));
    const next = own.filter((r) => r.enabled && !r.pending && r.nextRun).map((r) => r.nextRun).sort()[0];
    k.title = tn('rplan.sum', own.length) + (next ? ` · ${t('routine.next', { time: runTime(next) })}` : '');
    return k;
}

/** A section with those inside it: hanging below it, on a phone in its box. */
function sectionTree(s, multi) {
    const box = sectionBox(s, multi);
    if (!s.inside.length) return box;
    const groups = node('div', 'team-groups');
    groups.append(...s.inside.map((x) => sectionTree(x, multi)));
    if (narrow()) {
        box.append(groups);
        return box;
    }
    const sub = node('div', 'team-sub');
    sub.append(box, groups);
    return sub;
}

/** A section (or a mission's team): its name, its lead above the others, the bots in a grid. */
function sectionBox(s, multi, kind = 'section') {
    const box = node('section', `team-group ${kind}`);
    if (!s.mission) box.dataset.category = s.id;
    const head = node(s.id || s.mission ? 'button' : 'div', 'team-group-name', s.mission ? '' : s.name);
    if (s.mission) {
        // "Mission" with its icon above the name; a tap opens it in Mission Control
        /** @type {HTMLButtonElement} */ (head).type = 'button';
        const tag = node('span', 'team-mission-tag');
        tag.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${MISSION_ICON}</svg>`;
        tag.append(t('team.mission'));
        head.append(tag, node('span', 'team-mission-name', s.name));
        head.title = t('team.openMission');
        head.addEventListener('click', (ev) => { ev.stopPropagation(); openMissionsPage(); openMission(s.mission); });
    } else if (s.id) {
        /** @type {HTMLButtonElement} */ (head).type = 'button';
        head.title = t('category.lead');
        head.addEventListener('click', (ev) => { ev.stopPropagation(); pickLead(s.id, ev.clientX, ev.clientY); });
    }
    box.append(head);
    if (s.lead) box.append(botNode(s.lead, 'lead', t('team.leadSection'), multi));
    // a section's lead is a place of its own (the department's head), dashed until one is chosen
    else if (s.id) box.append(sectionLeadPlace(s.id));
    // a section gets new bots right here; a mission's team comes from the mission
    const add = s.mission || !state.manageBots ? [] : [addBotNode(s.id)];
    const cells = s.members.length + add.length;
    const grid = node('div', 'team-members');
    grid.style.setProperty('--cols', String(Math.min(cells, cells > 8 && !narrow() ? 4 : 3) || 1));
    grid.append(...s.members.map((id) => botNode(id, '', '', multi)), ...add);
    if (cells) box.append(grid);
    return box;
}

/** The dashed place of a section's lead: a tap chooses one of its bots. */
function sectionLeadPlace(categoryId) {
    const n = node('button', 'team-node lead empty');
    n.type = 'button';
    const ring = node('div', 'team-ring');
    ring.append(node('div', 'avatar team-avatar'));
    n.append(ring, node('span', 'sub lead', t('team.setSectionLead')));
    n.addEventListener('click', (ev) => { ev.stopPropagation(); pickLead(categoryId, ev.clientX, ev.clientY); });
    return n;
}

/** "+" in a section: a new bot, already in that section ('' = none). */
function addBotNode(categoryId) {
    const n = node('button', 'team-node team-add');
    n.type = 'button';
    n.title = t('team.addBot');
    const ring = node('div', 'team-ring');
    const plus = node('div', 'avatar team-avatar');
    plus.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.add}</svg>`;
    ring.append(plus);
    n.append(ring, node('span', 'sub', t('team.addBot')));
    n.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openNewBotIn(categoryId);
    });
    return n;
}

/** "+ Section" beside the sections: a new heading of the list, empty, ready for bots. */
function addSectionBox() {
    const b = node('button', 'team-group team-add-section');
    b.type = 'button';
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.add}</svg>`;
    b.append(node('span', '', t('team.addSection')));
    b.addEventListener('click', (ev) => { ev.stopPropagation(); newCategory(); });
    return b;
}

/** Where an element sits in the canvas' own (unscaled) units. */
function at(e) {
    let x = 0, y = 0;
    for (let n = e; n && n !== el.teamCanvas; n = /** @type {HTMLElement} */ (n.offsetParent)) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: e.offsetWidth, h: e.offsetHeight };
}

/** Elbow lines from the user to the leads and from every lead to its boxes. */
function drawLines(svg, you, heads) {
    const canvas = el.teamCanvas;
    const ringOf = (n) => n.querySelector('.team-ring') || n;
    const paths = [];
    const elbow = (from, to) => {
        const a = at(from), b = at(to);
        const x1 = a.x + a.w / 2, y1 = a.y + a.h, x2 = b.x + b.w / 2, y2 = b.y;
        const mid = y2 - Math.min(24, (y2 - y1) / 2);
        paths.push(`M${x1} ${y1}V${mid}H${x2}V${y2}`);
    };
    const below = (from, groups) => {
        for (const x of groups.children) {
            if (x.classList.contains('team-add-section')) continue;
            const box = x.classList.contains('team-sub') ? x.firstElementChild : x;
            elbow(from, box);
            if (box !== x) below(box, x.lastElementChild);
        }
    };
    for (const br of heads.children) {
        const head = br.firstElementChild;
        elbow(you, ringOf(head));
        below(head, br.lastElementChild);
    }
    svg.setAttribute('width', String(canvas.offsetWidth));
    svg.setAttribute('height', String(canvas.offsetHeight));
    svg.innerHTML = paths.map((d) => `<path d="${d}"/>`).join('');
}

/**
 * The job lines: one curve per pair that gave jobs in the span, from the giver's ring to the taker's, with an arrow;
 * the jobs running now drawn solid with a dot on its way (an animation that ends with the job, as the line goes).
 * Bots not on the map (a pair across accounts) have no line.
 */
function drawJobs() {
    const svg = el.teamCanvas.querySelector('.team-jobs');
    if (!svg) return;
    const canvas = el.teamCanvas;
    svg.setAttribute('width', String(canvas.offsetWidth));
    svg.setAttribute('height', String(canvas.offsetHeight));
    const counts = {};
    if (span) for (const c of Object.values(stats)) for (const [pair, n] of Object.entries(c)) counts[pair] = (counts[pair] || 0) + n;
    const running = new Set(Object.values(state.jobs).flat().filter((j) => j.state === 'running' && j.from.botId !== j.to.botId).map((j) => `${j.from.botId}>${j.to.botId}`));
    const ring = (id) => /** @type {HTMLElement | null} */ (canvas.querySelector(`.team-node[data-bot="${CSS.escape(id)}"] .team-ring`));
    const name = (id) => bot(id)?.name || id;
    const parts = ['<defs><marker id="team-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="currentColor"/></marker></defs>'];
    for (const pair of new Set([...Object.keys(counts), ...running])) {
        const [from, to] = pair.split('>');
        const a = ring(from), b = ring(to);
        if (!a || !b || from === to) continue;
        const d = curve(at(a), at(b));
        const n = counts[pair] || 0;
        const live = running.has(pair);
        const width = (1 + Math.log2(1 + n) * 0.9).toFixed(2);
        const title = live ? t('team.jobRunning', { from: name(from), to: name(to) }) : tn('team.jobsLine', n, { from: name(from), to: name(to) });
        parts.push(`<path class="${live ? 'running' : ''}" d="${d}" stroke-width="${width}" marker-end="url(#team-arrow)" data-pair="${escapeAttr(pair)}"><title>${escapeAttr(title)}</title></path>`);
        if (live) parts.push(`<circle r="4"><animateMotion dur="1.6s" repeatCount="indefinite" path="${d}"/></circle>`);
    }
    svg.innerHTML = parts.join('');
}

const escapeAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * A curve between two rings, bent to the left of its way, so A → B and B → A run apart; it starts and ends at the
 * rings' edges, the arrow outside the picture.
 */
function curve(a, b) {
    const c1 = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, c2 = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const dx = c2.x - c1.x, dy = c2.y - c1.y;
    const len = Math.hypot(dx, dy) || 1;
    const bend = Math.min(80, len * 0.22);
    const q = { x: (c1.x + c2.x) / 2 + (dy / len) * bend, y: (c1.y + c2.y) / 2 - (dx / len) * bend };
    const edge = (c, r) => {
        const ex = q.x - c.x, ey = q.y - c.y, l = Math.hypot(ex, ey) || 1;
        return { x: c.x + (ex / l) * r, y: c.y + (ey / l) * r };
    };
    const s = edge(c1, a.w / 2 + 1), e = edge(c2, b.w / 2 + 3);
    const r = (v) => Math.round(v * 10) / 10;
    return `M${r(s.x)} ${r(s.y)}Q${r(q.x)} ${r(q.y)} ${r(e.x)} ${r(e.y)}`;
}

// ---------------------------------------------------------------- Leads

/** Head of the choice as a page on the phone: back, the section's (or the account's) name. */
function choiceHead(title) {
    const head = node('div', 'menu-head');
    const back = node('button', 'menu-back');
    back.type = 'button';
    back.title = back.ariaLabel = t('common.back');
    back.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.back}</svg>`;
    back.addEventListener('click', (ev) => { ev.stopPropagation(); const m = document.getElementById('row-menu'); if (m) m.hidden = true; });
    const avatar = node('div', 'avatar category-avatar');
    avatar.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.folder}</svg>`;
    const text = node('div', 'title');
    text.append(node('strong', '', title));
    head.append(back, avatar, text);
    return head;
}

/**
 * Chooses the lead of a section (`categoryId`) from its bots, or the lead of all bots ('') from every bot; "No lead"
 * takes it away. The list's menu (a page on the phone), shown at the finger.
 */
export function pickLead(categoryId, x, y) {
    const c = categoryId ? state.categories.find((k) => k.id === categoryId) : null;
    if (categoryId && !c) return;
    const current = c ? c.lead || '' : state.settings?.lead || '';
    const bots = state.bots.filter((b) => !c || b.category === c.id).sort((a, b) => a.name.localeCompare(b.name));
    const buttons = bots.map((b) => {
        const button = menuButton(b.id === current ? 'check' : 'bot', b.area ? `${b.name} – ${b.area}` : b.name, b.id === current ? 'on' : '');
        button.dataset.action = 'bot:' + b.id;
        return button;
    });
    const none = menuButton(current ? 'close' : 'check', t('team.noLead'), current ? '' : 'on');
    none.dataset.action = 'bot:';
    const title = c ? `${t('team.leadSection')}: ${c.name}` : t('team.leadAll');
    showRowMenu(() => choiceHead(title), x, y, [...buttons, none], (action) => setLead(categoryId, action.slice(4)));
}

/** Chooses the section this one is part of (#139): any but itself and those inside it; "Top level" takes it out. */
export function pickParent(id, x, y) {
    const c = state.categories.find((k) => k.id === id);
    if (!c) return;
    const current = parentCategory(c)?.id || '';
    const targets = sortedCategories().filter((k) => k.id !== id && !categoriesAbove(k).includes(c));
    const items = [{ id: '', label: t('category.top') }, ...targets.map((k) => ({ id: k.id, label: categoryPath(k) }))].map((k) => {
        const button = menuButton(k.id === current ? 'check' : 'folder', k.label, k.id === current ? 'on' : '');
        button.dataset.action = 'in:' + k.id;
        return button;
    });
    showRowMenu(() => choiceHead(`${t('category.parentTitle')}: ${c.name}`), x, y, items, (action) => setCategoryParent(id, action.slice(3)));
}

/** Sets a lead, shown at once; the backend confirms it with the next list of bots or the settings. */
export function setLead(categoryId, botId) {
    if (!categoryId) {
        state.settings = { ...state.settings, lead: botId };
        chooseShared('lead', botId);
    } else {
        const c = state.categories.find((k) => k.id === categoryId);
        if (!c) return;
        c.lead = botId || undefined;
        send({ type: 'category_save', category: { id: c.id, name: c.name, lead: botId } });
    }
    refreshTeamMap();
}

/** A bot's menu on the map: its chat, its page, and making it (or no longer) the lead of its section or of all bots. */
function nodeMenu(id, x, y) {
    const b = bot(id);
    if (!b) return;
    const items = [];
    const add = (icon, text, action, on = false) => {
        const button = menuButton(on ? 'check' : icon, text, on ? 'on' : '');
        button.dataset.action = action;
        items.push(button);
    };
    add('unread', t('team.openChat'), 'chat');
    add('info', t('team.botPage'), 'info');
    const c = state.categories.find((k) => k.id === b.category);
    if (c) add('person', t('team.makeLead', { name: c.name }), 'section', c.lead === id);
    add('person', t('team.leadAll'), 'all', state.settings?.lead === id);
    // without a mouse (the phone) the way into another section; a mission's bots stay where the mission put them
    const n = el.teamCanvas.querySelector(`.team-node[data-bot="${CSS.escape(id)}"]`);
    if (n && movable(n)) add('moveTo', t('team.moveTo'), 'move');
    showRowMenu(() => rowHead(id), x, y, items, (action) => {
        if (action === 'move') moveMenu(id, x, y);
        else if (action === 'chat') openChat(id);
        else if (action === 'info') openInfo(id);
        else if (action === 'section' && c) setLead(c.id, c.lead === id ? '' : id);
        else if (action === 'all') setLead('', state.settings?.lead === id ? '' : id);
    });
}

/** The sections to move a bot into, its own one ticked; "No section" takes it out. */
function moveMenu(id, x, y) {
    const current = bot(id)?.category || '';
    const items = [...sortedCategories(), { id: '', name: t('team.noSection') }].map((c) => {
        const button = menuButton(c.id === current ? 'check' : 'folder', c.id ? categoryPath(c) : c.name, c.id === current ? 'on' : '');
        button.dataset.action = 'to:' + c.id;
        return button;
    });
    showRowMenu(() => rowHead(id), x, y, items, (action) => moveBot(id, action.slice(3)));
}

/** Into a section ('' = none); the list and the map follow at once, the backend confirms it. */
function moveBot(id, categoryId) {
    if ((bot(id)?.category || '') === categoryId) return;
    setCategory(id, categoryId);
}

// ---------------------------------------------------------------- Zoom and gestures

function fitScale() {
    const w = el.teamCanvas.offsetWidth;
    const room = el.teamViewport.clientWidth - 16;
    return w && room > 0 ? Math.max(ZOOM_MIN, Math.min(1, room / w)) : 1;
}

function applyZoom() {
    scale = zoom ?? fitScale();
    el.teamCanvas.style.transform = `scale(${scale})`;
    el.teamSizer.style.width = `${el.teamCanvas.offsetWidth * scale}px`;
    el.teamSizer.style.height = `${el.teamCanvas.offsetHeight * scale}px`;
}

/** Zooms to `next`, keeping the point under (cx, cy) of the viewport where it is. */
function zoomTo(next, cx = el.teamViewport.clientWidth / 2, cy = el.teamViewport.clientHeight / 2) {
    const v = el.teamViewport;
    const before = scale;
    zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
    applyZoom();
    const k = scale / before;
    v.scrollLeft = (v.scrollLeft + cx) * k - cx;
    v.scrollTop = (v.scrollTop + cy) * k - cy;
}

const LONG_PRESS_MS = 500;
const TEAM_DRAG = 'application/x-openfolk-team-bot';
const canDrag = window.matchMedia('(pointer: fine)');
/** A bot of the map that can change its section: not a mission's lead or member. */
const movable = (n) => !n.closest('.team-branch.mission');

export function setupTeamMap() {
    el.teamRecap.addEventListener('click', openRecap);
    document.addEventListener('own-picture', refreshTeamMap);
    el.teamPage.querySelector('.team-zoom')?.addEventListener('click', (ev) => {
        const b = /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('[data-zoom]') : null);
        if (!b) return;
        if (b.dataset.zoom === 'fit') { zoom = null; applyZoom(); return; }
        zoomTo(scale * (b.dataset.zoom === 'in' ? 1.25 : 0.8));
    });
    el.teamJobsSpan.addEventListener('click', (ev) => {
        const b = /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('[data-span]') : null);
        if (!b || Number(b.dataset.span) === span) return;
        span = Number(b.dataset.span);
        storage.set(TEAM_JOBS_KEY, String(span));
        renderSpanChoice();
        askJobStats();
        drawJobs();
    });
    // a turned phone or a resized window: wrapped otherwise, fitted again unless the user zoomed
    window.addEventListener('resize', () => { if (!isOpen()) return; renderTeamMap(); applyZoom(); });
    const v = el.teamViewport;
    // Dragging a bot onto a section's box (a mouse; the phone uses the bot's menu)
    const boxOf = (ev) => /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('.team-group[data-category]') : null);
    const clearDrop = () => { for (const x of el.teamCanvas.querySelectorAll('.team-group.drop-target')) x.classList.remove('drop-target'); };
    v.addEventListener('dragstart', (ev) => {
        const n = nodeOf(ev);
        if (!n || !ev.dataTransfer) return;
        ev.dataTransfer.setData(TEAM_DRAG, n.dataset.bot);
        ev.dataTransfer.effectAllowed = 'move';
        n.classList.add('dragging');
    });
    v.addEventListener('dragend', () => { clearDrop(); for (const x of el.teamCanvas.querySelectorAll('.dragging')) x.classList.remove('dragging'); });
    v.addEventListener('dragover', (ev) => {
        const box = boxOf(ev);
        if (!box || !ev.dataTransfer?.types.includes(TEAM_DRAG)) return clearDrop();
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'move';
        if (!box.classList.contains('drop-target')) { clearDrop(); box.classList.add('drop-target'); }
    });
    v.addEventListener('dragleave', (ev) => { if (!v.contains(/** @type {Node} */ (ev.relatedTarget))) clearDrop(); });
    v.addEventListener('drop', (ev) => {
        const box = boxOf(ev);
        const id = ev.dataTransfer?.getData(TEAM_DRAG);
        clearDrop();
        if (!box || !id) return;
        ev.preventDefault();
        moveBot(id, box.dataset.category || '');
    });
    v.addEventListener('wheel', (ev) => {
        if (!ev.ctrlKey && !ev.metaKey) return;
        ev.preventDefault();
        const r = v.getBoundingClientRect();
        zoomTo(scale * (ev.deltaY < 0 ? 1.1 : 0.9), ev.clientX - r.left, ev.clientY - r.top);
    }, { passive: false });
    // A tap opens the bot's chat; a long press (or the right mouse button) its menu, elsewhere in a section's box the
    // section's, as in the list (#138); "No section" and a mission's box have none
    let press = null;
    let pinch = null;
    const nodeOf = (ev) => /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('.team-node[data-bot]') : null);
    const menuFor = (ev) => {
        const n = nodeOf(ev);
        if (n) return (x, y) => nodeMenu(n.dataset.bot, x, y);
        const id = boxOf(ev)?.dataset.category;
        return id ? (x, y) => openCategoryMenu(id, x, y) : null;
    };
    v.addEventListener('click', (ev) => {
        const n = nodeOf(ev);
        if (!n) return;
        if (press?.opened) { press = null; return; }
        if (ev.target instanceof Element && ev.target.closest('.team-routines')) return openRoutinesPage(n.dataset.bot);
        openChat(n.dataset.bot);
    });
    // a mouse after a finger (a device with both): the long press before is over, its click and menu count again
    v.addEventListener('pointerdown', (ev) => { if (ev.pointerType === 'mouse') press = null; }, true);
    v.addEventListener('contextmenu', (ev) => {
        const menu = menuFor(ev);
        if (!menu) return;
        ev.preventDefault();
        if (!press?.opened) menu(ev.clientX, ev.clientY);
    });
    v.addEventListener('touchstart', (ev) => {
        if (ev.touches.length === 2) {
            if (press) clearTimeout(press.timer);
            press = null;
            const [a, b] = ev.touches;
            const r = v.getBoundingClientRect();
            pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), s: scale, cx: (a.clientX + b.clientX) / 2 - r.left, cy: (a.clientY + b.clientY) / 2 - r.top };
            return;
        }
        const menu = menuFor(ev);
        if (!menu || ev.touches.length !== 1) return;
        const touch = ev.touches[0];
        press = { x: touch.clientX, y: touch.clientY, opened: false, timer: 0 };
        press.timer = setTimeout(() => {
            if (!press) return;
            press.opened = true;
            if (navigator.vibrate) navigator.vibrate(15);
            menu(press.x, press.y);
        }, LONG_PRESS_MS);
    }, { passive: true });
    v.addEventListener('touchmove', (ev) => {
        if (pinch && ev.touches.length === 2) {
            ev.preventDefault();
            const [a, b] = ev.touches;
            zoomTo(pinch.s * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.d, pinch.cx, pinch.cy);
            return;
        }
        if (!press || press.opened) return;
        const touch = ev.touches[0];
        if (Math.abs(touch.clientX - press.x) > 10 || Math.abs(touch.clientY - press.y) > 10) { clearTimeout(press.timer); press = null; }
    }, { passive: false });
    const end = (ev) => {
        if (ev.touches.length < 2) pinch = null;
        if (!press) return;
        clearTimeout(press.timer);
        // no click afterwards: it would open the chat under the menu
        if (press.opened && ev.cancelable) ev.preventDefault();
        if (!press.opened) press = null;
    };
    v.addEventListener('touchend', end);
    v.addEventListener('touchcancel', end);
}
