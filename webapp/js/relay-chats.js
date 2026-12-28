/* OpenFolk web app: Setup › App › "Chats with other relays": the own address and contact link, who may write from
   other relays (kept by the backend), and for an admin the relay's own settings (the frame `federation`, answered by
   the relay itself): the switch, its public name, a domain for the addresses, blocked relays. Everything applies at
   once. */
import { t } from './i18n.js';
import { el, node, state, toast } from './core.js';
import { send } from './e2e.js';
import { setContactPolicy } from './contacts.js';

/** What was last drawn, so a frame that changes nothing does not replace a field being typed into. */
let drawn = '';
/** The domain the relay just refused, kept in the field with the reason. @type {{ domain: string, error: string } | null} */
let refused = null;
/** The domain sent and not answered yet. */
let asked = '';

/** The relay's answer `federation`. @param {{ enabled: boolean, host: string | null, domain: string | null, blocked?: string[], error?: string }} f */
export function federationArrived(f) {
    state.federation = { enabled: f.enabled, host: f.host, domain: f.domain, blocked: f.blocked || [] };
    if (f.error === 'domain_unverified') refused = { domain: asked, error: f.error };
    else {
        refused = null;
        if (f.error) toast(t('contacts.relay.invalid'), 5000);
    }
    asked = '';
    // a refused entry goes back to what counts
    if (f.error) drawn = '';
    renderRelayChats();
}

/** The own contact link, to pass on. */
export function copyContactLink() {
    if (state.myAddress && navigator.clipboard) navigator.clipboard.writeText(state.myAddress.link).then(() => toast(t('contacts.linkCopied')), () => undefined);
}

/** A row with its label on the left; the body takes what is no single field. @param {string} label @param {...HTMLElement} parts */
function row(label, ...parts) {
    const r = node('div', 'field-row');
    const body = node('div', 'field-row-body');
    body.append(...parts);
    r.append(node('span', 'field-row-label', label), body);
    return r;
}

/** @param {string} label @param {HTMLElement} field */
function labelled(label, field) {
    const l = node('label');
    l.append(node('span', '', label), field);
    return l;
}

/** @param {string} value @param {string} placeholder @param {(v: string) => void} changed */
function hostField(value, placeholder, changed) {
    const i = /** @type {HTMLInputElement} */ (node('input'));
    Object.assign(i, { type: 'text', value, placeholder, autocomplete: 'off', autocapitalize: 'none', spellcheck: false, maxLength: 253 });
    i.addEventListener('change', () => changed(i.value.trim().toLowerCase()));
    i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); i.blur(); } });
    return i;
}

/** The own address with its link, and who may write. */
function ownParts() {
    const me = state.myAddress;
    if (!me) return [];
    const copy = node('button', 'btn small', t('contacts.copyLink'));
    copy.type = 'button';
    copy.dataset.el = 'copy-contact-link';
    copy.addEventListener('click', copyContactLink);
    const address = node('div', 'relay-chats-address');
    address.append(node('strong', '', me.address), copy);
    const policy = /** @type {HTMLSelectElement} */ (node('select'));
    policy.id = 'contact-policy';
    for (const v of ['requests', 'contacts', 'nobody']) {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', t(`contacts.policy.${v}`)));
        o.value = v;
        policy.append(o);
    }
    policy.value = me.policy;
    policy.addEventListener('change', () => setContactPolicy(policy.value));
    return [row(t('contacts.address'), address, node('p', 'hint explain', t('contacts.addressHint'))), labelled(t('contacts.policy.label'), policy)];
}

/** The relay's settings, for an admin. */
function relayParts() {
    const f = state.federation;
    if (!f || !state.account?.admin) return [];
    const check = /** @type {HTMLInputElement} */ (node('input'));
    check.type = 'checkbox';
    check.id = 'federation-enabled';
    check.checked = f.enabled;
    check.addEventListener('change', () => send({ type: 'federation_set', enabled: check.checked }));
    const on = node('label', 'check');
    on.append(check, ' ', node('span', '', t('contacts.relay.enabledText')));
    const host = hostField(f.host || '', '', () => undefined);
    host.readOnly = true;
    const parts = [node('h4', '', t('contacts.relay.title')), row(t('contacts.relay.enabled'), on),
        ...(f.host ? [labelled(t('contacts.relay.host'), host)] : [node('p', 'hint', t('contacts.relay.hostMissing'))])];
    if (!f.enabled) return parts;
    const domain = hostField(refused ? refused.domain : f.domain || '', t('contacts.relay.domainPlaceholder'), (v) => {
        if (v === (f.domain || '') && !refused) return;
        asked = v;
        send({ type: 'federation_set', domain: v || null });
    });
    domain.id = 'federation-domain';
    parts.push(labelled(t('contacts.relay.domain'), domain));
    if (refused) {
        const why = node('p', 'error', t('contacts.relay.domainUnverified', { domain: refused.domain }));
        why.append(node('code', 'relay-chats-file', JSON.stringify({ relay: f.host })));
        parts.push(why);
    } else parts.push(node('p', 'hint explain', t('contacts.relay.domainHint')));
    const list = node('ul', 'device-list');
    list.id = 'federation-blocked';
    for (const host of f.blocked) {
        const li = node('li');
        const text = node('div', 'd-text');
        text.append(node('strong', '', host));
        const off = node('button', 'btn small', t('contacts.relay.unblock'));
        off.type = 'button';
        off.addEventListener('click', () => send({ type: 'federation_set', blocked: f.blocked.filter((h) => h !== host) }));
        li.append(text, off);
        list.append(li);
    }
    const add = hostField('', t('contacts.relay.blockAdd'), (v) => {
        if (v && !f.blocked.includes(v)) send({ type: 'federation_set', blocked: [...f.blocked, v] });
    });
    add.id = 'federation-block-add';
    parts.push(labelled(t('contacts.relay.blocked'), add), ...(f.blocked.length ? [list] : []));
    return parts;
}

/** Draws the block anew when what it shows changed; hidden while this account has neither an address nor the relay's settings. */
export function renderRelayChats() {
    const parts = [...ownParts(), ...relayParts()];
    el.settingsRelayChats.hidden = !parts.length;
    const key = JSON.stringify([state.myAddress, state.federation, refused, state.account?.admin, t('contacts.setup.title')]);
    if (key === drawn) return;
    drawn = key;
    el.relayChatsCard.replaceChildren(...parts);
}
