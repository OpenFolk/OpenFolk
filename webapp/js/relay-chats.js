/* OpenFolk web app: Setup › App › "Chats with other relays": the own address and contact link, who may write from
   other relays (kept by the backend), and for an admin the relay's own settings (the frame `federation`, answered by
   the relay itself): the switch, its public name, a domain for the addresses, blocked relays. Everything applies at
   once. And the name at the mailbox, for an account whose relay nobody can reach from outside: `mailboxParts` is also
   what "+" → "Person" shows while there is no address (start.js). */
import { t } from './i18n.js';
import { el, node, state, toast } from './core.js';
import { send } from './e2e.js';
import { atMailbox, setContactPolicy, shortAddress } from './contacts.js';

/** What was last drawn, so a frame that changes nothing does not replace a field being typed into. */
let drawn = '';
/** The domain the relay just refused, kept in the field with the reason. @type {{ domain: string, error: string } | null} */
let refused = null;
/** The domain sent and not answered yet. */
let asked = '';
/** The name just asked for at the mailbox, with the relay's answer while it was refused. @type {{ name: string, recovery: string, busy: boolean, error: string } | null} */
let wanted = null;

/** @typedef {{ host: string, available: boolean, name?: string, recovery?: string, on: boolean, connected: boolean, error?: string }} MailboxState */

/** The relay's answer `federation`. @param {{ enabled: boolean, host: string | null, domain: string | null, blocked?: string[], error?: string, mailbox?: MailboxState }} f */
export function federationArrived(f) {
    state.federation = { enabled: f.enabled, host: f.host, domain: f.domain, blocked: f.blocked || [], mailbox: f.mailbox || null };
    if (f.error === 'domain_unverified') refused = { domain: asked, error: f.error };
    else {
        refused = null;
        if (f.error) toast(t('contacts.relay.invalid'), 5000);
    }
    asked = '';
    if (wanted?.busy) {
        if (f.mailbox?.error) wanted = { ...wanted, busy: false, error: f.mailbox.error };
        else {
            wanted = null;
            if (f.mailbox?.name) toast(t('contacts.mailbox.done', { name: f.mailbox.name }), 5000);
        }
        document.dispatchEvent(new CustomEvent('openfolk:mailbox'));
    }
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

/** Asks for a name at the mailbox. @param {string} name @param {string} recovery */
function takeName(name, recovery) {
    const n = name.trim().replace(/^@/, '').toLowerCase();
    if (!n || wanted?.busy) return;
    wanted = { name: n, recovery: recovery.trim(), busy: true, error: '' };
    send({ type: 'mailbox_set', name: n, ...(wanted.recovery ? { recovery: wanted.recovery } : {}) });
    renderRelayChats();
    document.dispatchEvent(new CustomEvent('openfolk:mailbox'));
}

/** Choosing the name this account goes by at the mailbox: what it is for, the field, and why a name was refused. Empty where none can be had. */
export function mailboxParts() {
    const box = state.federation?.mailbox;
    if (!box?.available || box.name) return [];
    const form = /** @type {HTMLFormElement} */ (node('form', 'mailbox-form'));
    form.dataset.el = 'mailbox-form';
    const line = node('div', 'mailbox-line');
    const name = hostField(wanted?.name || '', t('contacts.mailbox.placeholder'), () => undefined);
    name.maxLength = 33;
    name.dataset.el = 'mailbox-name';
    name.setAttribute('aria-label', t('contacts.mailbox.label'));
    const take = /** @type {HTMLButtonElement} */ (node('button', 'primary small', t(wanted?.busy ? 'contacts.mailbox.taking' : 'contacts.mailbox.take')));
    take.type = 'submit';
    take.disabled = !!wanted?.busy;
    line.append(node('span', 'mailbox-at', '@'), name, take);
    form.append(node('p', 'hint', t('contacts.mailbox.explain', { host: box.host })), line);
    // a name that is taken may be the own one from another computer
    const again = !!wanted && (!!wanted.recovery || wanted.error === 'taken' || wanted.error === 'recovery');
    const recovery = hostField(wanted?.recovery || '', t('contacts.mailbox.recovery'), () => undefined);
    recovery.dataset.el = 'mailbox-recovery';
    recovery.setAttribute('aria-label', t('contacts.mailbox.recovery'));
    if (wanted?.error) form.append(node('p', 'error', t(`contacts.mailbox.error.${wanted.error}`, { name: wanted.name })));
    if (again) form.append(recovery);
    form.append(node('p', 'hint', t('contacts.mailbox.privacy', { host: box.host })));
    form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        takeName(name.value, again ? recovery.value : '');
    });
    // Enter submits; the field's own handler would only leave the field
    for (const f of [name, recovery]) f.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); form.requestSubmit(); } });
    form.addEventListener('click', (ev) => ev.stopPropagation());
    return [form];
}

/** The name at the mailbox once there is one: the switch, the connection, the recovery code. */
function mailboxNameParts() {
    const box = state.federation?.mailbox;
    if (!box?.name) return [];
    const check = /** @type {HTMLInputElement} */ (node('input'));
    check.type = 'checkbox';
    check.id = 'mailbox-on';
    check.checked = box.on;
    check.addEventListener('change', () => send({ type: 'mailbox_set', on: check.checked }));
    const on = node('label', 'check');
    on.append(check, ' ', node('span', '', t('contacts.mailbox.onText', { address: `${box.name}@${box.host}` })));
    const parts = [row(t('contacts.mailbox.title'), on)];
    if (box.on && !box.connected) parts.push(node('p', 'hint', t('contacts.mailbox.offline', { host: box.host })));
    if (box.recovery) {
        const code = node('div', 'relay-chats-address');
        const copy = node('button', 'btn small', t('contacts.mailbox.copyCode'));
        copy.type = 'button';
        copy.addEventListener('click', () => { if (navigator.clipboard) navigator.clipboard.writeText(box.recovery || '').then(() => toast(t('contacts.mailbox.codeCopied')), () => undefined); });
        code.append(node('code', 'mailbox-code', box.recovery), copy);
        parts.push(row(t('contacts.mailbox.recovery'), node('p', 'hint', t('contacts.mailbox.recoveryHint')), code));
    }
    return parts;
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
    address.append(node('strong', '', atMailbox(me.address) ? `${shortAddress(me.address)} (${me.address})` : me.address), copy);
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
        ...(f.host ? [labelled(t('contacts.relay.host'), host)] : (f.mailbox?.available ? [] : [node('p', 'hint', t('contacts.relay.hostMissing'))]))];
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
    const parts = [...ownParts(), ...mailboxNameParts(), ...mailboxParts(), ...relayParts()];
    el.settingsRelayChats.hidden = !parts.length;
    const key = JSON.stringify([state.myAddress, state.federation, refused, wanted, state.account?.admin, t('contacts.setup.title')]);
    if (key === drawn) return;
    drawn = key;
    el.relayChatsCard.replaceChildren(...parts);
}
