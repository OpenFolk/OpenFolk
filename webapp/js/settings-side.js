/* OpenFolk web app: the column next to the settings (wish of the user, 2026-12-01), laid out like the chat menu next to a
   chat. Pinned and with room it is a column of its own and shows by itself; narrower it lies over the settings and
   opens with the "i" in their head. For now it has one tab: what each block of the settings means, the block in view
   marked. Pin and fold stay on this device. */
import { t } from './i18n.js';
import { el, node, storage } from './core.js';

const KEY = 'openfolk-settings-side';
/** The settings at least this wide take the column beside them; narrower it would squeeze the fields. */
const ROOM_PX = 900;
/** The headings of the settings that have an explanation, by their text's key (settingsSide.about.<key>). */
const EXPLAINED = new Set(['ai.title', 'tabs.missions', 'settings.appearance', 'keys.title', 'settings.bots', 'settings.registration', 'settings.machines',
    'push.title', 'devices.title', 'usage.title', 'hosting.title', 'vault.title', 'accounts.title', 'about.title', 'privacy.title']);

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

function load() {
    try {
        const v = JSON.parse(storage.get(KEY) || '{}');
        return { pinned: v.pinned !== false, folded: v.folded === true };
    } catch {
        return { pinned: true, folded: false };
    }
}

const side = load();
/** Opened over the settings for now (no room or not pinned); not kept. */
let over = false;
const save = () => storage.set(KEY, JSON.stringify(side));
const room = () => !el.settings.hidden && el.settings.clientWidth >= ROOM_PX;

/** The explanations of the blocks shown right now, each under the block's own heading. */
function renderInfo() {
    const parts = [];
    for (const h of /** @type {NodeListOf<HTMLElement>} */ (el.settings.querySelectorAll('.dialog h3[data-i18n]'))) {
        const key = h.dataset.i18n || '';
        if (!EXPLAINED.has(key) || h.parentElement?.closest('[hidden]:not(#settings)')) continue;
        const sec = node('section', 'settings-info-block');
        sec.dataset.block = key;
        sec.append(node('h4', '', h.textContent || ''), node('p', '', t(`settingsSide.about.${key}`)));
        // a tap leads to the block
        sec.addEventListener('click', () => {
            h.scrollIntoView({ block: 'start' });
            if (!docked()) close();
        });
        parts.push(sec);
    }
    $('settings-info').replaceChildren(...parts);
}

const docked = () => side.pinned && !side.folded && room();

/** Shows the column as the state says: a column of its own, over the settings, or not at all. */
export function layoutSettingsSide() {
    const aside = $('settings-side');
    const asColumn = docked();
    const shown = asColumn || over;
    el.settings.classList.toggle('side-docked', asColumn);
    el.settings.classList.toggle('side-over', !asColumn && over);
    if (aside.hidden === !shown) {
        if (shown) markInfo();
    } else {
        aside.hidden = !shown;
        if (shown) renderInfo();
    }
    const pin = $('settings-side-pin');
    pin.hidden = !room();
    pin.classList.toggle('on', side.pinned);
    pin.setAttribute('aria-pressed', String(side.pinned));
    $('settings-side-toggle').setAttribute('aria-pressed', String(shown));
}

function close() {
    over = false;
    layoutSettingsSide();
}

/** The "i" in the head: folds the docked column away or brings it back; without room it opens or closes it over them. */
function toggle() {
    if (docked()) { side.folded = true; save(); }
    else if (side.pinned && room() && side.folded) { side.folded = false; save(); }
    else over = !over;
    layoutSettingsSide();
}

function togglePin() {
    side.pinned = !side.pinned;
    side.folded = false;
    over = false;
    save();
    layoutSettingsSide();
}

/** settings.js: the key of the heading whose tab is marked; its explanation is marked too. @param {string} [blockId] */
let current = '';
export function markInfo(blockId = current) {
    current = blockId;
    for (const s of /** @type {NodeListOf<HTMLElement>} */ ($('settings-info').querySelectorAll('.settings-info-block'))) s.classList.toggle('on', s.dataset.block === current);
}

/** The settings opened or a language chosen: the texts anew. */
export function refreshSettingsSide() {
    over = false;
    if (!$('settings-side').hidden) renderInfo();
    layoutSettingsSide();
}

export function setupSettingsSide() {
    $('settings-side-toggle').addEventListener('click', toggle);
    $('settings-side-pin').addEventListener('click', togglePin);
    $('settings-side-close').addEventListener('click', () => {
        if (docked()) { side.folded = true; save(); }
        over = false;
        layoutSettingsSide();
    });
    // over the settings, a tap on them closes it, as with the panels over a chat
    el.settings.querySelector('.dialog')?.addEventListener('pointerdown', () => { if (over && !docked()) close(); });
    new ResizeObserver(() => layoutSettingsSide()).observe(el.settings);
}
