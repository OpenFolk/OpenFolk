/* OpenFolk web app: the skills of the catalog (local/src/skill-catalog.ts): checked skills that ship with OpenFolk, put
   in with a button for every bot of the machine. They stand in two places with the same cards: "Add skill" in the block
   "Skills & commands" of the bot's page, and the section "Skills" of the catalog in "Install from a package". */
import { closeDetail, detailShows, openDetail, refreshDetail } from './detail.js';
import { dangerDialog } from './dialogs.js';
import { $, el, node, state } from './core.js';
import { responsibleMachine, send, upper } from './e2e.js';
import { i18n, t } from './i18n.js';
import { mayManageVault } from './vault.js';

/** @typedef {import('../../shared/protocol.ts').SkillOffer} SkillOffer */

const ENGINES = { claude: 'Claude', codex: 'Codex' };
const PROGRAMS = { tesseract: 'Tesseract', poppler: 'Poppler' };

/** machine → its catalog as it last said. @type {Record<string, SkillOffer[]>} */
const offers = Object.create(null);

/** @param {string} label @param {string} action @param {boolean} primary @param {() => void} run */
function button(label, action, primary, run) {
    const b = /** @type {HTMLButtonElement} */ (node('button', primary ? 'primary' : 'btn', label));
    b.type = 'button';
    b.dataset.action = action;
    b.addEventListener('click', run);
    return b;
}

/** What the card says about the state. @param {SkillOffer} o */
function stateText(o) {
    if (o.state === 'working') return t(`skillOffers.step.${o.step || 'files'}`);
    return t(`skillOffers.state.${o.state}`);
}

/** @param {string} machine @param {SkillOffer} o */
function card(machine, o) {
    const text = o.texts[i18n.lang === 'de' ? 'de' : 'en'];
    const box = node('section', 'skill-offer');
    box.dataset.skill = o.id;
    box.dataset.state = o.state;
    const status = node('p', 'skill-offer-state', stateText(o));
    status.setAttribute('aria-live', 'polite');
    box.append(node('strong', '', text.title), node('p', '', text.summary), status);
    if (o.error) box.append(node('p', 'error', t('skillOffers.failed', { message: o.error })));
    // the engines it does not reach, and why
    for (const p of o.places) {
        if (p.state === 'other' || p.state === 'changed') box.append(node('p', 'hint', t(`skillOffers.place.${p.state}`, { engine: ENGINES[p.engine], name: o.id, path: p.path })));
    }
    const missing = o.programs.filter((p) => !p.found);
    if (missing.length && o.state !== 'taken') {
        box.append(node('p', 'hint', t('skillOffers.missing')));
        const list = node('ul', 'skill-offer-programs');
        for (const p of missing) {
            const li = node('li', '', t(`skillOffers.program.${p.name}`, { name: PROGRAMS[p.name] }) + ' ');
            li.append(node('code', '', p.command));
            list.append(li);
        }
        box.append(list);
    }
    const from = node('p', 'hint');
    const link = /** @type {HTMLAnchorElement} */ (node('a', '', t('skillOffers.source')));
    link.href = o.source;
    link.target = '_blank';
    link.rel = 'noreferrer';
    from.append(link, ` · ${t('skillOffers.checked', { commit: o.commit.slice(0, 7), license: o.license })}`);
    box.append(from);

    const act = (/** @type {'install' | 'update' | 'remove'} */ action) => send({ type: 'skill_offer', id: o.id, action }, machine);
    const actions = node('div', 'actions left');
    if (o.state === 'available') actions.append(button(t('skillOffers.install'), 'install', true, () => act('install')));
    if (o.state === 'incomplete') actions.append(button(t('skillOffers.complete'), 'install', true, () => act('install')));
    if (o.state === 'update') actions.append(button(t('skillOffers.update'), 'update', true, () => act('update')));
    if (['installed', 'incomplete', 'update'].includes(o.state)) {
        actions.append(button(t('skillOffers.remove'), 'remove', false, async () => {
            const ok = await dangerDialog({
                title: t('skillOffers.removeTitle', { name: text.title }),
                items: o.places.filter((p) => p.state === 'ours').map((p) => `${ENGINES[p.engine]}: ${p.path}`),
                notes: [t('skillOffers.removeNote', { machine: upper(machine) })], action: t('skillOffers.remove'),
            });
            if (ok) act('remove');
        }));
    }
    if (actions.childElementCount) box.append(actions);
    return box;
}

/** @param {string} machine */
const cards = (machine) => (offers[machine] || []).map((o) => card(machine, o));

/** @param {string} machine @returns {import('./detail.js').Detail} */
const page = (machine) => ({
    key: `skill-offers:${machine}`, title: t('skillOffers.add'), sub: t('skillOffers.where', { machine: upper(machine) }),
    fill: (body) => body.append(node('p', 'hint', t('skillOffers.hint')), ...cards(machine)),
});

/** The button on the bot's page: there once the bot's machine sent its catalog. @param {SkillOffer[] | undefined} list from bot_info */
export function showSkillAdd(list) {
    const machine = state.infoBot ? responsibleMachine(state.infoBot) : '';
    $('skill-add').hidden = !list?.length || !machine || !mayManageVault();
    if (list && machine) take(machine, list);
}

export function openSkillOffers() {
    const machine = state.infoBot ? responsibleMachine(state.infoBot) : '';
    if (machine) openDetail(page(machine));
}

/** The section of the package page. @param {string} machine @param {SkillOffer[] | undefined} list from catalog_listed */
export function showCatalogSkills(machine, list) {
    const section = $('package-skills');
    section.dataset.machine = machine;
    section.hidden = !list?.length || !mayManageVault();
    if (list) take(machine, list);
}

/** What a machine says after every step of an installation. @param {string} machine @param {SkillOffer[]} list */
export function receiveSkillOffers(machine, list) {
    const worked = (offers[machine] || []).some((o) => o.state === 'working');
    take(machine, list);
    // done: the list of the bot's skills follows
    if (worked && !list.some((o) => o.state === 'working') && state.infoBot && !el.info.hidden && responsibleMachine(state.infoBot) === machine) {
        send({ type: 'bot_info', botId: state.infoBot }, machine);
    }
}

/** @param {string} machine @param {SkillOffer[]} list */
function take(machine, list) {
    const same = JSON.stringify(offers[machine]) === JSON.stringify(list);
    offers[machine] = list;
    const section = $('package-skills');
    if (section.dataset.machine === machine) $('package-skill-list').replaceChildren(...cards(machine));
    const key = `skill-offers:${machine}`;
    if (!same && detailShows(key)) {
        if (list.length) refreshDetail(key, page(machine));
        else closeDetail();
    }
}
