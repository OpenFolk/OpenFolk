/* OpenFolk web app: push notifications. */
import { t } from './i18n.js';
import { el, node, state, storage } from './core.js';
import { isMuted, personChatIds, toggleMuted } from './connection.js';
import { send } from './e2e.js';
import { chatTitle } from './list.js';
import { deviceForm, pushChannel, pushPermission, pushSubscription } from './platform.js';

// ================================================================ Push

/** Last known permission of this device; in the apps asking is asynchronous, so it is kept here for rendering. */
let permission = /** @type {'granted' | 'denied' | 'default' | 'impossible'} */ ('default');

/** This device wants every notification at once, also while a desktop is in use ('on'). */
const ALWAYS_KEY = 'openfolk-push-always';

export async function subscribePush() {
    const subscription = await pushSubscription(pushKey());
    // What the device is travels with its subscription: the backends hold a phone's notifications while a desktop is in use
    if (subscription) send({ type: 'push_subscribe', subscription, form: deviceForm(), always: storage.get(ALWAYS_KEY) === 'on' });
}

/**
 * The checkbox "Always notify" (start.js wires it): stored on this device, told to the backends with the subscription.
 * @param {boolean} on
 */
export function setPushAlways(on) {
    storage.set(ALWAYS_KEY, on ? 'on' : 'off');
    if (permission === 'granted' && pushReady()) subscribePush().catch((e) => console.warn('Push:', e));
}

/**
 * The backends can deliver to this device: Web Push needs their VAPID key, the apps need a backend with APNs (iOS)
 * or FCM (Android) set up.
 */
function pushReady() {
    const channel = pushChannel();
    if (channel === 'web') return !!pushKey();
    return !!channel && Object.values(state.pushChannels).some((list) => list.includes(channel));
}

/** All machines should have the same key (PUSH_VAPID_* in .env); otherwise the one of the first awake applies. */
function pushKey() {
    const r = [...state.online].sort()[0];
    return (r && state.pushKeys[r]) || Object.values(state.pushKeys)[0] || '';
}

export function checkPush() {
    pushPermission().then((p) => {
        permission = p;
        if (p === 'granted' && pushReady()) subscribePush().catch((e) => console.warn('Push:', e));
        if (!el.settings.hidden) renderPushSettings();
    }, (e) => console.warn('Push:', e));
}

/**
 * The rows of the settings: who or what reports, and the kinds of the backend behind each row. A row with several kinds
 * sets them all; a kind no backend reports (older ones know neither persons nor hand-overs) is left out.
 * @type {[string, [string, string[]][]][]}
 */
const PUSH_GROUPS = [
    ['push.group.people', [['message', ['message']]]],
    ['push.group.bots', [['approval', ['approval', 'handover']], ['done', ['done']], ['routine', ['routine']]]],
    ['push.group.machines', [['awake', ['awake']], ['limit', ['limit']]]],
];
const NEWER_KINDS = new Set(['message', 'handover']);
/** What "On" means for a kind: the backend's own default (local/src/push.ts), so requests stay urgent. */
const ON = { approval: 'high', handover: 'high' };
const PUSH_LEVELS = [['off', 'push.level.off'], ['quiet', 'push.level.quiet'], ['on', 'push.level.on']];
/** @param {string | undefined} priority 'normal' and 'high' are both "On" */
const levelOf = (priority) => (priority === 'off' || priority === 'quiet' ? priority : 'on');
const PUSH_STATUS = {
    granted: 'push.status.granted',
    denied: 'push.status.denied',
    default: 'push.status.default',
    impossible: 'push.status.impossible',
    noBackend: 'push.status.noBackend',
};

export function renderPushSettings() {
    const status = permission !== 'impossible' && pushChannel() !== 'web' && Object.keys(state.pushChannels).length && !pushReady()
        ? 'noBackend' : permission;
    el.pushStatus.textContent = PUSH_STATUS[status] ? t(PUSH_STATUS[status]) : '';
    el.pushEnable.hidden = permission !== 'default' || !pushReady();
    // Only a phone is held back for a desktop; the setting needs a subscription to travel with
    el.pushAlwaysRow.hidden = deviceForm() !== 'phone' || permission !== 'granted' || !pushReady();
    el.pushAlways.checked = storage.get(ALWAYS_KEY) === 'on';
    el.pushAlways.disabled = !state.agentOnline;

    const kinds = (state.pushSettings && state.pushSettings.kinds) || {};
    const rows = [];
    for (const [title, entries] of PUSH_GROUPS) {
        const shown = entries.map(([id, all]) => [id, all.filter((k) => !NEWER_KINDS.has(k) || k in kinds)]).filter(([, all]) => all.length);
        if (!shown.length) continue;
        rows.push(node('div', 'push-group', t(title)));
        for (const [id, all] of shown) rows.push(...kindRow(id, all, kinds));
    }
    el.pushKinds.replaceChildren(...rows);
    renderMutedChats();
}

/** One row: its label and the choice, which goes to every kind behind it. */
function kindRow(id, all, kinds) {
    const label = node('label', '', t(`push.kind.${id}`));
    const select = document.createElement('select');
    select.id = 'push-kind-' + id;
    label.htmlFor = select.id;
    for (const [value, name] of PUSH_LEVELS) select.appendChild(new Option(t(name), value));
    // Kinds set apart by an earlier version: the row shows the louder one
    const levels = all.map((k) => levelOf(kinds[k]));
    select.value = levels.includes('on') ? 'on' : levels.includes('quiet') ? 'quiet' : 'off';
    select.disabled = !state.pushSettings || !state.agentOnline;
    select.addEventListener('change', () => {
        const next = Object.fromEntries(all.map((k) => [k, select.value === 'on' ? ON[k] || 'normal' : select.value]));
        if (state.pushSettings) Object.assign(state.pushSettings.kinds, next);
        send({ type: 'push_settings', kinds: next });
    });
    return [label, select];
}

/** The muted chats with people, bots and groups, each with the way back. */
function renderMutedChats() {
    const ids = [...personChatIds(), ...state.groups.map((g) => 'g:' + g.id), ...state.bots.map((b) => b.id)].filter(isMuted);
    el.pushMutedRow.hidden = !ids.length;
    el.pushMuted.replaceChildren(...ids.map((id) => {
        const li = node('li', '');
        const button = node('button', 'btn', t('menu.unmute'));
        button.type = 'button';
        button.dataset.chat = id;
        button.disabled = !state.agentOnline;
        button.addEventListener('click', () => { toggleMuted(id); renderMutedChats(); });
        li.append(node('span', '', chatTitle(id)), button);
        return li;
    }));
}

export function loadPushSettings() {
    renderPushSettings();
    // The permission may have changed in the system settings meanwhile
    pushPermission().then((p) => {
        permission = p;
        if (!el.settings.hidden) renderPushSettings();
    }, () => undefined);
}
